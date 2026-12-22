/* Kamera Live (Rasio Slot/16:9/9:16, Bingkai 4:3 + Grid 3x3, Torch, GPS Lock Gate, Anti-Leak) & Crop Manual Interaktif (Pan/Zoom/Fit) */
(function (global) {
  'use strict';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function buildWatermarkObj(gps, addr, projectTitle, slotLabel, time) {
    return {
      projectTitle: projectTitle || 'Laporan Proyek',
      fallbackArea: projectTitle || 'Lokasi Proyek Lapangan',
      slotLabel: slotLabel || '',
      lat: gps ? gps.lat : null,
      lng: gps ? gps.lng : null,
      accuracy: gps ? gps.accuracy : null,
      address: addr || '',
      time: time || new Date(),
      note: 'Captured by GPS Map Camera',
    };
  }

  /**
   * Jendela Crop & Pratinjau Interaktif (selaras lib/crop_screen.dart):
   * - Mendukung Pan (geser jari/mouse), Zoom 1x..5x, Reset posisi, Grid 3x3
   * - Mode "Pangkas (Isi Penuh)" vs "Muat Penuh (Fit Asli)" (letterbox #181A1F)
   * - Putar -90° / +90° & Hormati rasio slot (1.92, 16:9, 4:3, 3:2, 1:1, 9:16)
   */
  function openPhotoReviewModal({
    modalRoot,
    sourceCanvasOrImg,
    slotLabel,
    projectTitle,
    withGps = true,
    initialAspect = 16 / 9,
    allowAspectToggle = true,
    initialRotation = 0,
    gps = null,
    gpsPromise = null,
    address = '',
    mapTile = null,
    captureTime = new Date(),
    longSide = 2048,
    jpegQuality = 0.95,
    confirmLabel = 'Pakai Foto Ini',
    onConfirm,
    onRetake = null,
    onCancel = null,
  }) {
    const slotAsp = Number(initialAspect) > 0.2 ? Number(initialAspect) : (16 / 9);
    let rotationDeg = ((initialRotation % 360) + 360) % 360;
    let aspectMode = slotAsp < 1 ? 'vertical' : 'slot'; // 'slot' | '16:9' | 'vertical'
    let isFit = false;
    let zoom = 1.0;
    let panX = 0; // normalized offset [-0.5 .. 0.5]
    let panY = 0;
    let showGrid = !withGps;
    let curGps = gps || (withGps && global.SitePhoto.getCachedGpsPosition ? global.SitePhoto.getCachedGpsPosition(180000) : null);
    let curAddr = address || '';
    let curTile = mapTile || null;
    let gpsPendingPromise = null;
    let redrawRaf = 0;
    let dragging = false;
    let busy = false;
    let destroyed = false;

    const getAspect = () => {
      if (!allowAspectToggle) return slotAsp;
      if (aspectMode === 'vertical') return 9 / 16;
      if (aspectMode === '16:9') return 16 / 9;
      return slotAsp;
    };

    const getAspectLabel = () => {
      if (!allowAspectToggle) return `${slotAsp.toFixed(2)}:1`;
      if (aspectMode === 'vertical') return '9:16 Vertikal';
      if (aspectMode === '16:9') return '16:9';
      return Math.abs(slotAsp - 16 / 9) < 0.05 ? '16:9 Horizontal' : `Rasio Slot (${slotAsp.toFixed(2)}:1)`;
    };

    function computeCropRect() {
      if (isFit) return { left: 0, top: 0, width: 1, height: 1, isFit: true };
      const rawW = sourceCanvasOrImg.videoWidth || sourceCanvasOrImg.naturalWidth || sourceCanvasOrImg.width || 1;
      const rawH = sourceCanvasOrImg.videoHeight || sourceCanvasOrImg.naturalHeight || sourceCanvasOrImg.height || 1;
      const swap = rotationDeg === 90 || rotationDeg === 270;
      const effW = swap ? rawH : rawW;
      const effH = swap ? rawW : rawH;
      const srcRatio = effW / effH;
      const targetRatio = getAspect();

      let baseW = 1;
      let baseH = 1;
      if (srcRatio > targetRatio) {
        baseW = targetRatio / srcRatio;
      } else if (srcRatio < targetRatio) {
        baseH = srcRatio / targetRatio;
      }
      const cw = Math.max(0.05, Math.min(1, baseW / zoom));
      const ch = Math.max(0.05, Math.min(1, baseH / zoom));
      const maxDx = (1 - cw) / 2;
      const maxDy = (1 - ch) / 2;
      const clampedPanX = Math.max(-maxDx, Math.min(maxDx, panX));
      const clampedPanY = Math.max(-maxDy, Math.min(maxDy, panY));
      panX = clampedPanX;
      panY = clampedPanY;
      return {
        left: 0.5 - cw / 2 + clampedPanX,
        top: 0.5 - ch / 2 + clampedPanY,
        width: cw,
        height: ch,
        isFit: false,
      };
    }

    modalRoot.innerHTML = `
      <div class="cam-overlay">
        <div class="cam-topbar">
          <button id="rev-close" class="cam-pill-btn">✕ Batal</button>
          <div class="cam-title-wrap">
            <div class="cam-title">${esc(slotLabel || 'Pratinjau & Pangkas Foto')}</div>
            <div class="cam-sub" id="rev-sub">${getAspectLabel()} • Rotasi ${rotationDeg}°</div>
          </div>
          <span class="cam-gps-chip" id="rev-gps-chip">${withGps ? (curGps ? `GPS ±${Math.round(curGps.accuracy || 0)}m` : 'Mencari GPS...') : 'Tanpa GPS'}</span>
        </div>

        <div class="cam-stage-wrap">
          <div class="cam-frame-box" style="touch-action:none">
            <canvas id="rev-canvas" class="cam-stage-canvas" style="cursor:${isFit ? 'default' : 'grab'}"></canvas>
          </div>
        </div>

        <div class="cam-controls">
          <div class="cam-tool-row">
            <button id="rev-mode-crop" class="cam-pill-btn cam-pill-accent">Pangkas (Isi Penuh)</button>
            <button id="rev-mode-fit" class="cam-pill-btn">Muat Penuh (Fit Asli)</button>
            <button id="rev-grid-btn" class="cam-pill-btn ${showGrid ? 'cam-pill-accent' : ''}">Grid 3×3</button>
          </div>
          <div class="cam-tool-row" id="rev-zoom-row" style="align-items:center">
            <span style="font-size:12px;color:#CBD5E1">Zoom <strong id="rev-zoom-val">1.0×</strong></span>
            <input id="rev-zoom" type="range" min="1" max="5" step="0.1" value="1" style="flex:1;max-width:210px" />
            <button id="rev-reset-pos" class="cam-pill-btn" style="font-size:11.5px;padding:5px 10px">Reset</button>
          </div>
          <div class="cam-tool-row">
            <button id="rev-rot-l" class="cam-pill-btn">↺ Putar -90°</button>
            <button id="rev-rot-r" class="cam-pill-btn">↻ Putar +90°</button>
            ${allowAspectToggle ? `<button id="rev-frame" class="cam-pill-btn">Rasio: ${getAspectLabel()}</button>` : ''}
          </div>
          <div class="cam-action-row">
            ${onRetake ? `<button id="rev-retake" class="btn btn-outline" style="flex:1">Foto Ulang</button>` : ''}
            <button id="rev-save" class="btn btn-success" style="flex:2">✓ ${esc(confirmLabel)}</button>
          </div>
        </div>
      </div>`;

    const canvas = modalRoot.querySelector('#rev-canvas');
    const subEl = modalRoot.querySelector('#rev-sub');
    const frameBtn = modalRoot.querySelector('#rev-frame');
    const gpsChip = modalRoot.querySelector('#rev-gps-chip');
    const saveBtn = modalRoot.querySelector('#rev-save');
    const zoomInp = modalRoot.querySelector('#rev-zoom');
    const zoomVal = modalRoot.querySelector('#rev-zoom-val');
    const zoomRow = modalRoot.querySelector('#rev-zoom-row');
    const modeCropBtn = modalRoot.querySelector('#rev-mode-crop');
    const modeFitBtn = modalRoot.querySelector('#rev-mode-fit');
    const gridBtn = modalRoot.querySelector('#rev-grid-btn');

    function redrawPreview() {
      if (destroyed) return;
      const asp = getAspect();
      // PRD G15: Gunakan resolusi ringan saat drag aktif & hindari realokasi GPU buffer canvas tiap frame
      const baseW = dragging ? 640 : 960;
      const pw = asp >= 1 ? baseW : Math.round(baseW * asp);
      const ph = Math.round(pw / asp);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = isFit ? '#181A1F' : '#0B1120';
      ctx.fillRect(0, 0, pw, ph);
      const cropRect = computeCropRect();
      global.SitePhoto.drawRotatedCroppedSource(ctx, sourceCanvasOrImg, pw, ph, rotationDeg, false, cropRect);
      if (withGps && curGps) {
        const wm = buildWatermarkObj(curGps, curAddr, projectTitle, slotLabel, captureTime);
        global.SitePhoto.drawGpsMapStamp(ctx, pw, ph, wm, curTile);
      }
      if (showGrid && !isFit) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 1.2;
        for (let k = 1; k <= 2; k++) {
          ctx.beginPath(); ctx.moveTo((pw * k) / 3, 0); ctx.lineTo((pw * k) / 3, ph); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, (ph * k) / 3); ctx.lineTo(pw, (ph * k) / 3); ctx.stroke();
        }
        ctx.restore();
      }
      subEl.textContent = `${getAspectLabel()} • ${isFit ? 'Fit Asli' : `Zoom ${zoom.toFixed(1)}×`} • Rotasi ${rotationDeg}°`;
      if (frameBtn) frameBtn.textContent = `Rasio: ${getAspectLabel()}`;
      modeCropBtn.classList.toggle('cam-pill-accent', !isFit);
      modeFitBtn.classList.toggle('cam-pill-accent', isFit);
      gridBtn.classList.toggle('cam-pill-accent', showGrid);
      zoomRow.classList.toggle('hidden', isFit);
      zoomVal.textContent = `${zoom.toFixed(1)}×`;
      canvas.style.cursor = isFit ? 'default' : (dragging ? 'grabbing' : 'grab');
    }

    function scheduleRedraw() {
      if (redrawRaf || destroyed) return;
      redrawRaf = requestAnimationFrame(() => {
        redrawRaf = 0;
        redrawPreview();
      });
    }

    redrawPreview();

    // Drag / Pan interaktif 60fps di atas kanvas crop (di-throttle dengan requestAnimationFrame)
    let lastPt = null;
    canvas.addEventListener('pointerdown', (ev) => {
      if (isFit) return;
      dragging = true;
      lastPt = { x: ev.clientX, y: ev.clientY };
      try { canvas.setPointerCapture(ev.pointerId); } catch (_) {}
      canvas.style.cursor = 'grabbing';
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (!dragging || isFit || !lastPt) return;
      const rect = canvas.getBoundingClientRect();
      const dx = (ev.clientX - lastPt.x) / Math.max(1, rect.width);
      const dy = (ev.clientY - lastPt.y) / Math.max(1, rect.height);
      lastPt = { x: ev.clientX, y: ev.clientY };
      panX -= dx / zoom;
      panY -= dy / zoom;
      scheduleRedraw();
    });
    const endDrag = () => {
      const wasDragging = dragging;
      dragging = false;
      lastPt = null;
      canvas.style.cursor = isFit ? 'default' : 'grab';
      if (wasDragging) scheduleRedraw();
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    const refreshGpsAndOverlay = (timeoutMs = 8000) => {
      if (!withGps) return Promise.resolve(null);
      gpsPendingPromise = (async () => {
        if (!curGps && gpsPromise) {
          try { curGps = await gpsPromise; } catch (_) {}
        }
        if (!curGps) curGps = await global.SitePhoto.getCurrentGpsPosition(timeoutMs);
        if (destroyed) return curGps;
        if (curGps) {
          const acc = Math.round(curGps.accuracy || 0);
          gpsChip.textContent = `GPS ${curGps.lat.toFixed(4)}, ${curGps.lng.toFixed(4)} (±${acc}m)`;
          gpsChip.style.background = 'rgba(21, 128, 61, 0.88)';
          const [a, t] = await Promise.all([
            curAddr ? Promise.resolve(curAddr) : global.SitePhoto.reverseGeocodeAddress(curGps.lat, curGps.lng),
            curTile ? Promise.resolve(curTile) : global.SitePhoto.fetchSatelliteMapTile(curGps.lat, curGps.lng, 2400),
          ]);
          if (destroyed) return curGps;
          if (a) curAddr = a;
          if (t) curTile = t;
          redrawPreview();
        } else {
          gpsChip.textContent = 'GPS menunggu izin/sinyal';
          gpsChip.style.background = 'rgba(180, 83, 9, 0.88)';
        }
        return curGps;
      })();
      return gpsPendingPromise;
    };

    if (withGps && (!curGps || !curTile || !curAddr)) {
      refreshGpsAndOverlay(8000);
    }

    modeCropBtn.onclick = () => { isFit = false; scheduleRedraw(); };
    modeFitBtn.onclick = () => { isFit = true; scheduleRedraw(); };
    gridBtn.onclick = () => { showGrid = !showGrid; scheduleRedraw(); };
    zoomInp.oninput = (e) => { zoom = Number(e.target.value || 1); scheduleRedraw(); };
    modalRoot.querySelector('#rev-reset-pos').onclick = () => { zoom = 1; panX = 0; panY = 0; zoomInp.value = '1'; scheduleRedraw(); };
    modalRoot.querySelector('#rev-rot-l').onclick = () => { rotationDeg = (rotationDeg + 270) % 360; panX = 0; panY = 0; scheduleRedraw(); };
    modalRoot.querySelector('#rev-rot-r').onclick = () => { rotationDeg = (rotationDeg + 90) % 360; panX = 0; panY = 0; scheduleRedraw(); };
    if (frameBtn) {
      frameBtn.onclick = () => {
        aspectMode = aspectMode === 'slot' ? '16:9' : (aspectMode === '16:9' ? 'vertical' : 'slot');
        panX = 0; panY = 0;
        scheduleRedraw();
      };
    }
    modalRoot.querySelector('#rev-close').onclick = () => {
      destroyed = true;
      if (redrawRaf) { cancelAnimationFrame(redrawRaf); redrawRaf = 0; }
      modalRoot.innerHTML = '';
      if (onCancel) onCancel();
    };
    const retakeBtn = modalRoot.querySelector('#rev-retake');
    if (retakeBtn) {
      retakeBtn.onclick = () => {
        destroyed = true;
        if (redrawRaf) { cancelAnimationFrame(redrawRaf); redrawRaf = 0; }
        onRetake();
      };
    }
    saveBtn.onclick = async () => {
      if (busy) return;
      busy = true;
      saveBtn.disabled = true;
      try {
        // PRD G11 + G15: Jika mode GPS dipilih & sinyal belum selesai mengunci saat tombol Simpan diketuk,
        // tunggu kunci GPS aktif dengan total batas ketat 3 detik (tanpa timeout ganda!) agar responsif & akurat.
        if (withGps && !curGps) {
          saveBtn.textContent = 'Mengunci sinyal GPS...';
          const deadline = Date.now() + 3000;
          if (gpsPendingPromise) {
            await Promise.race([gpsPendingPromise, new Promise((r) => setTimeout(r, 3000))]);
          }
          const remMs = deadline - Date.now();
          if (!curGps && remMs > 250) {
            curGps = await global.SitePhoto.getCurrentGpsPosition(remMs);
          }
          if (curGps) {
            const acc = Math.round(curGps.accuracy || 0);
            gpsChip.textContent = `GPS ${curGps.lat.toFixed(4)}, ${curGps.lng.toFixed(4)} (±${acc}m)`;
            const [a, t] = await Promise.all([
              curAddr
                ? Promise.resolve(curAddr)
                : Promise.race([global.SitePhoto.reverseGeocodeAddress(curGps.lat, curGps.lng), new Promise((r) => setTimeout(() => r(''), 1800))]),
              curTile ? Promise.resolve(curTile) : global.SitePhoto.fetchSatelliteMapTile(curGps.lat, curGps.lng, 1800),
            ]);
            if (a) curAddr = a;
            if (t) curTile = t;
          } else {
            const proceedWithoutGps = confirm(
              'Sinyal GPS belum didapat dari perangkat (pastikan GPS & izin Lokasi browser aktif).\n\n' +
              'Ketuk OK untuk tetap menyimpan foto TANPA GPS, atau Batal untuk mencoba mengunci GPS lagi.',
            );
            if (!proceedWithoutGps) {
              busy = false;
              saveBtn.disabled = false;
              saveBtn.textContent = `✓ ${confirmLabel}`;
              refreshGpsAndOverlay(8000);
              return;
            }
          }
        }
        saveBtn.textContent = 'Menyimpan HD...';
        const cropRect = computeCropRect();
        const useGpsStamp = Boolean(withGps && curGps);
        const wm = useGpsStamp ? buildWatermarkObj(curGps, curAddr, projectTitle, slotLabel, captureTime) : null;
        const out = await global.SitePhoto.encodeProcessedCanvasOrImage(sourceCanvasOrImg, getAspect(), {
          withGps: useGpsStamp,
          wm,
          rotationDeg,
          cropRect,
          mapTileImg: curTile,
          longSide,
          jpegQuality,
        });
        destroyed = true;
        if (redrawRaf) { cancelAnimationFrame(redrawRaf); redrawRaf = 0; }
        modalRoot.innerHTML = '';
        if (onConfirm) onConfirm({ out, cropRect, gps: useGpsStamp ? curGps : null, address: curAddr, captureTime });
      } catch (e) {
        busy = false;
        saveBtn.disabled = false;
        saveBtn.textContent = `✓ ${confirmLabel}`;
        alert(`Gagal memproses foto: ${e && e.message ? e.message : e}`);
      }
    };
  }

  /**
   * Kamera Live WebRTC (selaras lib/camera_screen.dart):
   * - Mendukung mode Dengan GPS & Tanpa GPS
   * - Bingkai 4:3 + Grid 3x3 (toggle) + Flash/Torch (jika didukung) + Pintasan Galeri
   * - Indikator akurasi GPS (±Xm, hijau <=25m, amber >25m) + Shutter Lock Gate (maks tunggu 5 detik)
   * - Efek kilatan shutter + rilis stream aman saat pindah tab (visibilitychange)
   */
  function openLiveCamera({
    modalRoot,
    slotLabel = 'Ambil Foto GPS',
    projectTitle = 'Laporan Proyek',
    withGps = true,
    initialAspect = 16 / 9,
    onCaptured,
    onFallbackFile,
    onPickGallery = null,
    onCancel = null,
  }) {
    const slotAsp = Number(initialAspect) > 0.2 ? Number(initialAspect) : (16 / 9);
    let facingMode = 'environment';
    let rotationDeg = 0;
    let isVertical = slotAsp < 1;
    let use43Guide = false;
    let torchOn = false;
    let torchSupported = false;
    let stream = null;
    let rafId = 0;
    let watchId = null;
    let gpsGateTimer = null;
    let gpsGateReleased = !withGps;
    let destroyed = false;
    let gps = null;
    let address = '';
    let tileImg = null;
    let lastGeocodeKey = '';
    let cameraReady = false;

    const getAspect = () => (isVertical ? (9 / 16) : slotAsp);

    modalRoot.innerHTML = `
      <div class="cam-overlay">
        <video id="cam-hidden-video" autoplay playsinline muted class="cam-hidden-video"></video>
        <div class="cam-topbar">
          <button id="cam-close" class="cam-pill-btn">✕ Tutup</button>
          <div class="cam-title-wrap">
            <div class="cam-title">${esc(slotLabel)}</div>
            <div class="cam-sub" id="cam-sub">Frame • Rotasi 0°</div>
          </div>
          <span class="cam-gps-chip" id="cam-gps-chip">${withGps ? 'Mencari GPS...' : 'Tanpa GPS'}</span>
        </div>

        <div class="cam-stage-wrap">
          <div id="cam-frame-box" class="cam-frame-box">
            <canvas id="cam-live-canvas" class="cam-stage-canvas"></canvas>
            <div id="cam-flash-fx" class="cam-flash-fx"></div>
            <div class="cam-frame-guides" aria-hidden="true">
              <span class="g-tl"></span><span class="g-tr"></span>
              <span class="g-bl"></span><span class="g-br"></span>
            </div>
            <div id="cam-status-overlay" class="cam-status-overlay">
              <div id="cam-status-loading" style="display:flex;flex-direction:column;align-items:center;gap:10px">
                <span class="spinner"></span>
                <span id="cam-status-text">Membuka lensa kamera...</span>
              </div>
              <div id="cam-status-error" class="hidden" style="text-align:center;padding:14px;max-width:320px">
                <div id="cam-err-title" style="font-weight:700;margin-bottom:6px">Kamera tidak tersedia</div>
                <div id="cam-err-desc" style="font-size:12px;opacity:0.85;margin-bottom:10px"></div>
                <div class="row-wrap" style="justify-content:center">
                  <button id="cam-fb-inline" class="btn btn-amber btn-sm">Gunakan Kamera Bawaan HP</button>
                  ${onPickGallery ? `<button id="cam-gal-inline" class="btn btn-soft btn-sm">Pilih Galeri</button>` : ''}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="cam-controls">
          <div class="cam-tool-row">
            <button id="cam-rotate-btn" class="cam-pill-btn cam-pill-accent">Rotasi: 0°</button>
            <button id="cam-frame-btn" class="cam-pill-btn">Horizontal</button>
            <button id="cam-guide-btn" class="cam-pill-btn">Bingkai 4:3</button>
            <button id="cam-torch-btn" class="cam-pill-btn hidden">Flash: Off</button>
            <button id="cam-switch-btn" class="cam-pill-btn">Balik</button>
          </div>
          <div class="cam-shutter-row">
            <div class="row" style="gap:6px">
              <button id="cam-native-btn" class="cam-pill-btn" style="font-size:11.5px;padding:6px 9px">Kamera HP</button>
              ${onPickGallery ? `<button id="cam-gal-btn" class="cam-pill-btn" style="font-size:11.5px;padding:6px 9px">Galeri</button>` : ''}
            </div>
            <button id="cam-shutter-btn" class="cam-shutter-btn" title="Jepret Foto" disabled>
              <span class="cam-shutter-inner"></span>
            </button>
            <button id="cam-reset-rot-btn" class="cam-pill-btn" style="font-size:11.5px;padding:6px 9px">↺ Normal</button>
          </div>
        </div>
      </div>`;

    const videoEl = modalRoot.querySelector('#cam-hidden-video');
    const canvasEl = modalRoot.querySelector('#cam-live-canvas');
    const flashFx = modalRoot.querySelector('#cam-flash-fx');
    const subEl = modalRoot.querySelector('#cam-sub');
    const gpsChip = modalRoot.querySelector('#cam-gps-chip');
    const statusOverlay = modalRoot.querySelector('#cam-status-overlay');
    const statusLoading = modalRoot.querySelector('#cam-status-loading');
    const statusText = modalRoot.querySelector('#cam-status-text');
    const statusError = modalRoot.querySelector('#cam-status-error');
    const errTitle = modalRoot.querySelector('#cam-err-title');
    const errDesc = modalRoot.querySelector('#cam-err-desc');
    const rotateBtn = modalRoot.querySelector('#cam-rotate-btn');
    const frameBtn = modalRoot.querySelector('#cam-frame-btn');
    const guideBtn = modalRoot.querySelector('#cam-guide-btn');
    const torchBtn = modalRoot.querySelector('#cam-torch-btn');
    const switchBtn = modalRoot.querySelector('#cam-switch-btn');
    const shutterBtn = modalRoot.querySelector('#cam-shutter-btn');
    const nativeBtn = modalRoot.querySelector('#cam-native-btn');
    const galBtn = modalRoot.querySelector('#cam-gal-btn');
    const resetRotBtn = modalRoot.querySelector('#cam-reset-rot-btn');

    function syncShutterGate() {
      if (!cameraReady) { shutterBtn.disabled = true; return; }
      if (!withGps) { shutterBtn.disabled = false; return; }
      const goodGps = Boolean(gps && (gps.accuracy == null || gps.accuracy <= 25));
      shutterBtn.disabled = !(goodGps || gpsGateReleased);
    }

    function onVisChange() {
      if (destroyed) return;
      if (document.visibilityState === 'hidden') {
        if (stream) {
          try { stream.getTracks().forEach((t) => t.stop()); } catch (_) {}
          stream = null;
        }
        cameraReady = false;
      } else if (document.visibilityState === 'visible' && !stream) {
        startStream();
      }
    }
    document.addEventListener('visibilitychange', onVisChange);

    function cleanupHardware() {
      document.removeEventListener('visibilitychange', onVisChange);
      if (gpsGateTimer) { clearTimeout(gpsGateTimer); gpsGateTimer = null; }
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (watchId != null && navigator.geolocation) {
        try { navigator.geolocation.clearWatch(watchId); } catch (_) {}
        watchId = null;
      }
      if (stream) {
        try { stream.getTracks().forEach((t) => t.stop()); } catch (_) {}
        stream = null;
      }
      if (videoEl) {
        try { videoEl.srcObject = null; } catch (_) {}
      }
    }

    function updateToolbarLabels() {
      const ratioTxt = isVertical ? '9:16 Vertikal' : (Math.abs(slotAsp - 16 / 9) < 0.05 ? '16:9' : `${slotAsp.toFixed(2)}:1`);
      subEl.textContent = `Frame ${ratioTxt} • Rotasi ${rotationDeg}° • ${facingMode === 'user' ? 'Depan' : 'Belakang'}`;
      rotateBtn.textContent = `Rotasi: ${rotationDeg}°`;
      frameBtn.textContent = isVertical ? 'Vertikal 9:16' : 'Horizontal';
      guideBtn.classList.toggle('cam-pill-accent', use43Guide);
      torchBtn.textContent = torchOn ? 'Flash: On' : 'Flash: Off';
      torchBtn.classList.toggle('cam-pill-accent', torchOn);
    }

    async function updateGpsDetails(posObj) {
      if (!posObj || destroyed) return;
      gps = posObj;
      const acc = posObj.accuracy != null ? Math.round(posObj.accuracy) : null;
      const isGood = acc == null || acc <= 25;
      gpsChip.textContent = acc != null
        ? `${isGood ? 'GPS' : 'Akurasi rendah'} ±${acc}m`
        : `${gps.lat.toFixed(4)}, ${gps.lng.toFixed(4)}`;
      gpsChip.style.background = isGood ? 'rgba(22, 163, 74, 0.35)' : 'rgba(245, 158, 11, 0.35)';
      gpsChip.style.borderColor = isGood ? 'rgba(134, 239, 172, 0.6)' : 'rgba(253, 224, 71, 0.7)';
      syncShutterGate();

      const key = `${gps.lat.toFixed(4)},${gps.lng.toFixed(4)}`;
      if (key === lastGeocodeKey) return;
      lastGeocodeKey = key;
      const [addr, tile] = await Promise.all([
        global.SitePhoto.reverseGeocodeAddress(gps.lat, gps.lng),
        global.SitePhoto.fetchSatelliteMapTile(gps.lat, gps.lng, 2400),
      ]);
      if (destroyed) return;
      if (addr) address = addr;
      if (tile) tileImg = tile;
    }

    function startGpsWatch() {
      if (!withGps || !navigator.geolocation) {
        if (withGps) {
          gpsChip.textContent = 'GPS tidak tersedia';
          gpsGateReleased = true;
          syncShutterGate();
        }
        return;
      }
      // Kunci shutter maks 5 detik untuk menunggu sinyal GPS akurat (persis lib/camera_screen.dart)
      gpsGateTimer = setTimeout(() => {
        if (!destroyed) {
          gpsGateReleased = true;
          if (!gps) gpsChip.textContent = 'GPS lambat (siap jepret)';
          syncShutterGate();
        }
      }, 5000);

      global.SitePhoto.getCurrentGpsPosition(7000).then((pos) => {
        if (pos) updateGpsDetails(pos);
      });
      try {
        watchId = navigator.geolocation.watchPosition(
          (p) => updateGpsDetails({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
          () => {
            if (!gps && !destroyed) {
              gpsChip.textContent = 'Aktifkan Izin Lokasi';
              gpsGateReleased = true;
              syncShutterGate();
            }
          },
          { enableHighAccuracy: true, maximumAge: 15000, timeout: 12000 },
        );
      } catch (_) {}
    }

    function drawFrameLoop() {
      if (destroyed) return;
      const asp = getAspect();
      const cw = asp >= 1 ? 960 : 540;
      const ch = Math.round(cw / asp);
      if (canvasEl.width !== cw || canvasEl.height !== ch) {
        canvasEl.width = cw;
        canvasEl.height = ch;
      }
      const ctx = canvasEl.getContext('2d');
      ctx.fillStyle = '#090D16';
      ctx.fillRect(0, 0, cw, ch);

      if (cameraReady && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        global.SitePhoto.drawRotatedCroppedSource(ctx, videoEl, cw, ch, rotationDeg, facingMode === 'user');
      }

      // Bingkai 4:3 + Grid 3x3 Rule-of-Thirds (persis lib/camera_screen.dart)
      if (use43Guide) {
        const gRatio = 4 / 3;
        let gw = cw, gh = ch;
        if (cw / ch > gRatio) gw = Math.round(ch * gRatio);
        else gh = Math.round(cw / gRatio);
        const gx = Math.round((cw - gw) / 2);
        const gy = Math.round((ch - gh) / 2);
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(0, 0, cw, gy);
        ctx.fillRect(0, gy + gh, cw, ch - (gy + gh));
        ctx.fillRect(0, gy, gx, gh);
        ctx.fillRect(gx + gw, gy, cw - (gx + gw), gh);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.9)';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(gx, gy, gw, gh);
        ctx.strokeStyle = 'rgba(255,255,255,0.42)';
        ctx.lineWidth = 1.2;
        for (let k = 1; k <= 2; k++) {
          ctx.beginPath(); ctx.moveTo(gx + (gw * k) / 3, gy); ctx.lineTo(gx + (gw * k) / 3, gy + gh); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(gx, gy + (gh * k) / 3); ctx.lineTo(gx + gw, gy + (gh * k) / 3); ctx.stroke();
        }
        ctx.fillStyle = 'rgba(245, 158, 11, 0.92)';
        ctx.fillRect(gx + 10, gy + 10, 236, 22);
        ctx.fillStyle = '#0F172A';
        ctx.font = '700 12px Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('BINGKAI 4:3 • HASIL EXCEL FULL', gx + 18, gy + 21);
        ctx.restore();
      }

      if (withGps) {
        const wm = buildWatermarkObj(gps, address, projectTitle, slotLabel, new Date());
        global.SitePhoto.drawGpsMapStamp(ctx, cw, ch, wm, tileImg);
      }
      rafId = requestAnimationFrame(drawFrameLoop);
    }

    function showStreamError(title, desc) {
      statusOverlay.classList.remove('hidden');
      statusLoading.classList.add('hidden');
      statusError.classList.remove('hidden');
      errTitle.textContent = title;
      errDesc.textContent = desc;
    }

    async function startStream() {
      cameraReady = false;
      torchOn = false;
      torchSupported = false;
      torchBtn.classList.add('hidden');
      syncShutterGate();
      statusOverlay.classList.remove('hidden');
      statusError.classList.add('hidden');
      statusLoading.classList.remove('hidden');
      statusText.textContent = 'Membuka lensa kamera...';

      if (stream) {
        try { stream.getTracks().forEach((t) => t.stop()); } catch (_) {}
        stream = null;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showStreamError('Kamera live butuh HTTPS & izin Browser', 'Gunakan Kamera Bawaan HP atau Galeri di bawah ini.');
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (destroyed) { cleanupHardware(); return; }
        videoEl.srcObject = stream;
        await videoEl.play();
        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === 'function') {
          try {
            const caps = track.getCapabilities();
            if (caps && caps.torch) {
              torchSupported = true;
              torchBtn.classList.remove('hidden');
            }
          } catch (_) {}
        }
        cameraReady = true;
        statusOverlay.classList.add('hidden');
        syncShutterGate();
      } catch (err) {
        if (destroyed) return;
        showStreamError(
          'Izin Kamera Browser Ditolak / Tidak Tersedia',
          err && err.message ? err.message : 'Pastikan izin Kamera & Lokasi aktif di Pengaturan Safari/Browser',
        );
      }
    }

    const fbInline = modalRoot.querySelector('#cam-fb-inline');
    if (fbInline) {
      fbInline.onclick = () => {
        destroyed = true; cleanupHardware(); modalRoot.innerHTML = '';
        if (onFallbackFile) onFallbackFile({ aspect: getAspect(), rotationDeg });
      };
    }
    const galInline = modalRoot.querySelector('#cam-gal-inline');
    if (galInline && onPickGallery) {
      galInline.onclick = () => {
        destroyed = true; cleanupHardware(); modalRoot.innerHTML = '';
        onPickGallery({ aspect: getAspect() });
      };
    }

    updateToolbarLabels();
    startGpsWatch();
    startStream();
    rafId = requestAnimationFrame(drawFrameLoop);

    rotateBtn.onclick = () => { rotationDeg = (rotationDeg + 90) % 360; updateToolbarLabels(); };
    resetRotBtn.onclick = () => { rotationDeg = 0; isVertical = false; use43Guide = false; updateToolbarLabels(); };
    frameBtn.onclick = () => { isVertical = !isVertical; updateToolbarLabels(); };
    guideBtn.onclick = () => { use43Guide = !use43Guide; updateToolbarLabels(); };
    torchBtn.onclick = async () => {
      if (!torchSupported || !stream) return;
      const track = stream.getVideoTracks()[0];
      if (!track || typeof track.applyConstraints !== 'function') return;
      try {
        torchOn = !torchOn;
        await track.applyConstraints({ advanced: [{ torch: torchOn }] });
        updateToolbarLabels();
      } catch (_) {
        torchOn = false;
        updateToolbarLabels();
      }
    };
    switchBtn.onclick = () => { facingMode = facingMode === 'environment' ? 'user' : 'environment'; updateToolbarLabels(); startStream(); };
    nativeBtn.onclick = () => {
      destroyed = true; cleanupHardware(); modalRoot.innerHTML = '';
      if (onFallbackFile) onFallbackFile({ aspect: getAspect(), rotationDeg });
    };
    if (galBtn && onPickGallery) {
      galBtn.onclick = () => {
        destroyed = true; cleanupHardware(); modalRoot.innerHTML = '';
        onPickGallery({ aspect: getAspect() });
      };
    }
    modalRoot.querySelector('#cam-close').onclick = () => {
      destroyed = true; cleanupHardware(); modalRoot.innerHTML = '';
      if (onCancel) onCancel();
    };

    shutterBtn.onclick = () => {
      if (!cameraReady || !videoEl.videoWidth || !videoEl.videoHeight) return;
      if (flashFx) {
        flashFx.classList.add('active');
        setTimeout(() => flashFx.classList.remove('active'), 160);
      }
      if (navigator.vibrate) { try { navigator.vibrate(25); } catch (_) {} }

      const captureTime = new Date();
      // Tangkap frame mentah HD persis orientasi preview (mirror di koordinat video sebelum rotasi -> cocok dengan drawRotatedCroppedSource)
      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = videoEl.videoWidth;
      rawCanvas.height = videoEl.videoHeight;
      const rctx = rawCanvas.getContext('2d');
      if (facingMode === 'user') {
        rctx.translate(rawCanvas.width, 0);
        rctx.scale(-1, 1);
      }
      rctx.drawImage(videoEl, 0, 0, rawCanvas.width, rawCanvas.height);

      const snapRot = rotationDeg;
      const snapAspect = getAspect();
      const snapGps = gps;
      const snapAddr = address;
      const snapTile = tileImg;

      destroyed = true;
      cleanupHardware();

      openPhotoReviewModal({
        modalRoot,
        sourceCanvasOrImg: rawCanvas,
        slotLabel,
        projectTitle,
        withGps,
        initialAspect: snapAspect,
        initialRotation: snapRot,
        gps: snapGps,
        address: snapAddr,
        mapTile: snapTile,
        captureTime,
        onConfirm: (res) => { if (onCaptured) onCaptured(res); },
        onRetake: () => {
          openLiveCamera({
            modalRoot,
            slotLabel,
            projectTitle,
            withGps,
            initialAspect: snapAspect,
            onCaptured,
            onFallbackFile,
            onPickGallery,
            onCancel,
          });
        },
        onCancel,
      });
    };
  }

  global.SiteCamera = {
    openLiveCamera,
    openPhotoReviewModal,
  };
})(window);
