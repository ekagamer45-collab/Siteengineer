/* Kamera Langsung 16:9 / 9:16 + Rotasi Layar Manual (0°/90°/180°/270°) + Pratinjau GPS Map Camera Live */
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
      address: addr || (gps ? '' : ''),
      time: time || new Date(),
      note: 'Captured by GPS Map Camera',
    };
  }

  /**
   * Buka jendela pratinjau/edit rotasi & frame (16:9 / 9:16) untuk foto dari Galeri atau Kamera Bawaan HP.
   */
  function openPhotoReviewModal({
    modalRoot,
    sourceCanvasOrImg,
    slotLabel,
    projectTitle,
    withGps = true,
    initialAspect = 16 / 9,
    initialRotation = 0,
    gps = null,
    address = '',
    mapTile = null,
    captureTime = new Date(),
    onConfirm,
    onRetake = null,
    onCancel = null,
  }) {
    let rotationDeg = ((initialRotation % 360) + 360) % 360;
    let isVertical = initialAspect < 1;
    let curGps = gps;
    let curAddr = address;
    let curTile = mapTile;
    let busy = false;
    let destroyed = false;

    const getAspect = () => (isVertical ? (9 / 16) : (16 / 9));

    modalRoot.innerHTML = `
      <div class="cam-overlay">
        <div class="cam-topbar">
          <button id="rev-close" class="cam-pill-btn">✕ Batal</button>
          <div class="cam-title-wrap">
            <div class="cam-title">${esc(slotLabel || 'Pratinjau Foto')}</div>
            <div class="cam-sub" id="rev-sub">${isVertical ? '9:16 Vertikal' : '16:9 Horizontal'} • Rotasi ${rotationDeg}°</div>
          </div>
          <span class="cam-gps-chip" id="rev-gps-chip">${withGps ? (curGps ? '📍 GPS OK' : '📍 Mencari GPS...') : 'Tanpa GPS'}</span>
        </div>

        <div class="cam-stage-wrap">
          <canvas id="rev-canvas" class="cam-stage-canvas"></canvas>
        </div>

        <div class="cam-controls">
          <div class="cam-tool-row">
            <button id="rev-rot-l" class="cam-pill-btn">↺ Putar -90°</button>
            <button id="rev-rot-r" class="cam-pill-btn">↻ Putar +90°</button>
            <button id="rev-frame" class="cam-pill-btn">${isVertical ? '📐 Ubah ke 16:9' : '📱 Ubah ke 9:16'}</button>
          </div>
          <div class="cam-action-row">
            ${onRetake ? `<button id="rev-retake" class="btn btn-outline" style="flex:1">↩️ Foto Ulang</button>` : ''}
            <button id="rev-save" class="btn btn-success" style="flex:2">✅ Pakai Foto Ini</button>
          </div>
        </div>
      </div>`;

    const canvas = modalRoot.querySelector('#rev-canvas');
    const subEl = modalRoot.querySelector('#rev-sub');
    const frameBtn = modalRoot.querySelector('#rev-frame');
    const gpsChip = modalRoot.querySelector('#rev-gps-chip');
    const saveBtn = modalRoot.querySelector('#rev-save');

    function redrawPreview() {
      if (destroyed) return;
      const asp = getAspect();
      const pw = asp >= 1 ? 960 : 540;
      const ph = Math.round(pw / asp);
      canvas.width = pw;
      canvas.height = ph;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#0B1120';
      ctx.fillRect(0, 0, pw, ph);
      global.SitePhoto.drawRotatedCroppedSource(ctx, sourceCanvasOrImg, pw, ph, rotationDeg, false);
      if (withGps) {
        const wm = buildWatermarkObj(curGps, curAddr, projectTitle, slotLabel, captureTime);
        global.SitePhoto.drawGpsMapStamp(ctx, pw, ph, wm, curTile);
      }
      subEl.textContent = `${isVertical ? '9:16 Vertikal' : '16:9 Horizontal'} • Rotasi ${rotationDeg}°`;
      frameBtn.textContent = isVertical ? '📐 Ubah ke 16:9' : '📱 Ubah ke 9:16';
    }

    redrawPreview();

    if (withGps && (!curGps || !curTile)) {
      (async () => {
        if (!curGps) {
          curGps = await global.SitePhoto.getCurrentGpsPosition(8000);
        }
        if (destroyed) return;
        if (curGps) {
          gpsChip.textContent = `📍 ${curGps.lat.toFixed(5)}, ${curGps.lng.toFixed(5)}`;
          const [a, t] = await Promise.all([
            curAddr ? Promise.resolve(curAddr) : global.SitePhoto.reverseGeocodeAddress(curGps.lat, curGps.lng),
            curTile ? Promise.resolve(curTile) : global.SitePhoto.fetchSatelliteMapTile(curGps.lat, curGps.lng, 2400),
          ]);
          if (destroyed) return;
          if (a) curAddr = a;
          if (t) curTile = t;
          redrawPreview();
        } else {
          gpsChip.textContent = '⚠️ GPS tidak aktif';
        }
      })();
    }

    modalRoot.querySelector('#rev-rot-l').onclick = () => {
      rotationDeg = (rotationDeg + 270) % 360;
      redrawPreview();
    };
    modalRoot.querySelector('#rev-rot-r').onclick = () => {
      rotationDeg = (rotationDeg + 90) % 360;
      redrawPreview();
    };
    frameBtn.onclick = () => {
      isVertical = !isVertical;
      redrawPreview();
    };
    modalRoot.querySelector('#rev-close').onclick = () => {
      destroyed = true;
      modalRoot.innerHTML = '';
      if (onCancel) onCancel();
    };
    const retakeBtn = modalRoot.querySelector('#rev-retake');
    if (retakeBtn) {
      retakeBtn.onclick = () => {
        destroyed = true;
        onRetake();
      };
    }
    saveBtn.onclick = async () => {
      if (busy) return;
      busy = true;
      saveBtn.disabled = true;
      saveBtn.textContent = 'Menyimpan HD...';
      try {
        const wm = withGps ? buildWatermarkObj(curGps, curAddr, projectTitle, slotLabel, captureTime) : null;
        const out = await global.SitePhoto.encodeProcessedCanvasOrImage(sourceCanvasOrImg, getAspect(), {
          withGps,
          wm,
          rotationDeg,
          mapTileImg: curTile,
          longSide: 1600,
        });
        destroyed = true;
        modalRoot.innerHTML = '';
        if (onConfirm) onConfirm({ out, gps: curGps, address: curAddr, captureTime });
      } catch (e) {
        busy = false;
        saveBtn.disabled = false;
        saveBtn.textContent = '✅ Pakai Foto Ini';
        alert(`Gagal memproses foto: ${e && e.message ? e.message : e}`);
      }
    };
  }

  /**
   * Buka Kamera Live WebRTC penuh-layar dengan frame 16:9 (bisa switch 9:16),
   * tombol putar kamera manual (0°/90°/180°/270°) tanpa harus memiringkan iPhone,
   * pratinjau langsung GPS Map Camera (peta satelit + pin merah + bendera + jam),
   * dan fallback 1-klik ke Kamera Bawaan iPhone bila izin WebRTC tidak tersedia.
   */
  function openLiveCamera({
    modalRoot,
    slotLabel = 'Ambil Foto GPS',
    projectTitle = 'Laporan Proyek',
    withGps = true,
    initialAspect = 16 / 9,
    onCaptured,
    onFallbackFile,
    onCancel = null,
  }) {
    let facingMode = 'environment';
    let rotationDeg = 0; // 0, 90, 180, 270 — putar langsung tanpa memutar HP!
    let isVertical = initialAspect < 1; // default false => 16:9 landscape
    let stream = null;
    let rafId = 0;
    let watchId = null;
    let destroyed = false;
    let gps = null;
    let address = '';
    let tileImg = null;
    let lastGeocodeKey = '';
    let cameraReady = false;

    const getAspect = () => (isVertical ? (9 / 16) : (16 / 9));

    modalRoot.innerHTML = `
      <div class="cam-overlay">
        <video id="cam-hidden-video" autoplay playsinline muted class="cam-hidden-video"></video>
        <div class="cam-topbar">
          <button id="cam-close" class="cam-pill-btn">✕ Tutup</button>
          <div class="cam-title-wrap">
            <div class="cam-title">${esc(slotLabel)}</div>
            <div class="cam-sub" id="cam-sub">Frame 16:9 • Rotasi 0°</div>
          </div>
          <span class="cam-gps-chip" id="cam-gps-chip">${withGps ? '📍 GPS...' : 'Tanpa GPS'}</span>
        </div>

        <div class="cam-stage-wrap">
          <div id="cam-frame-box" class="cam-frame-box">
            <canvas id="cam-live-canvas" class="cam-stage-canvas"></canvas>
            <div class="cam-frame-guides" aria-hidden="true">
              <span class="g-tl"></span><span class="g-tr"></span>
              <span class="g-bl"></span><span class="g-br"></span>
            </div>
            <div id="cam-status-overlay" class="cam-status-overlay">
              <span class="spinner"></span>
              <span id="cam-status-text">Membuka kamera iPhone...</span>
            </div>
          </div>
        </div>

        <div class="cam-controls">
          <div class="cam-tool-row">
            <button id="cam-rotate-btn" class="cam-pill-btn cam-pill-accent">🔄 Rotasi: 0°</button>
            <button id="cam-frame-btn" class="cam-pill-btn">📐 Frame: 16:9</button>
            <button id="cam-switch-btn" class="cam-pill-btn">🔁 Kamera</button>
          </div>
          <div class="cam-shutter-row">
            <button id="cam-native-btn" class="cam-pill-btn" style="font-size:12px">📁 Kamera HP</button>
            <button id="cam-shutter-btn" class="cam-shutter-btn" title="Jepret Foto" disabled>
              <span class="cam-shutter-inner"></span>
            </button>
            <button id="cam-reset-rot-btn" class="cam-pill-btn" style="font-size:12px">↺ Normal</button>
          </div>
        </div>
      </div>`;

    const videoEl = modalRoot.querySelector('#cam-hidden-video');
    const canvasEl = modalRoot.querySelector('#cam-live-canvas');
    const subEl = modalRoot.querySelector('#cam-sub');
    const gpsChip = modalRoot.querySelector('#cam-gps-chip');
    const statusOverlay = modalRoot.querySelector('#cam-status-overlay');
    const statusText = modalRoot.querySelector('#cam-status-text');
    const rotateBtn = modalRoot.querySelector('#cam-rotate-btn');
    const frameBtn = modalRoot.querySelector('#cam-frame-btn');
    const switchBtn = modalRoot.querySelector('#cam-switch-btn');
    const shutterBtn = modalRoot.querySelector('#cam-shutter-btn');
    const nativeBtn = modalRoot.querySelector('#cam-native-btn');
    const resetRotBtn = modalRoot.querySelector('#cam-reset-rot-btn');

    function cleanupHardware() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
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
      const ratioTxt = isVertical ? '9:16' : '16:9';
      subEl.textContent = `Frame ${ratioTxt} • Rotasi ${rotationDeg}° • ${facingMode === 'user' ? 'Depan' : 'Belakang'}`;
      rotateBtn.textContent = `🔄 Rotasi: ${rotationDeg}°`;
      frameBtn.textContent = isVertical ? '📱 Frame: 9:16' : '📐 Frame: 16:9';
    }

    async function updateGpsDetails(posObj) {
      if (!posObj || destroyed) return;
      gps = posObj;
      gpsChip.textContent = `📍 ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}`;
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
        if (withGps) gpsChip.textContent = '⚠️ GPS tidak tersedia';
        return;
      }
      global.SitePhoto.getCurrentGpsPosition(7000).then((pos) => {
        if (pos) updateGpsDetails(pos);
      });
      try {
        watchId = navigator.geolocation.watchPosition(
          (p) => {
            updateGpsDetails({
              lat: p.coords.latitude,
              lng: p.coords.longitude,
              accuracy: p.coords.accuracy,
            });
          },
          () => {
            if (!gps && !destroyed) gpsChip.textContent = '⚠️ Aktifkan Izin Lokasi';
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
      if (withGps) {
        const wm = buildWatermarkObj(gps, address, projectTitle, slotLabel, new Date());
        global.SitePhoto.drawGpsMapStamp(ctx, cw, ch, wm, tileImg);
      }
      rafId = requestAnimationFrame(drawFrameLoop);
    }

    async function startStream() {
      cameraReady = false;
      shutterBtn.disabled = true;
      statusOverlay.classList.remove('hidden');
      statusText.textContent = 'Membuka lensa kamera...';
      if (stream) {
        try { stream.getTracks().forEach((t) => t.stop()); } catch (_) {}
        stream = null;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        statusOverlay.innerHTML = `
          <div style="text-align:center;padding:14px;max-width:300px">
            <div style="font-weight:700;margin-bottom:8px">Kamera live butuh HTTPS &amp; izin Safari</div>
            <button id="cam-fb-inline" class="btn btn-amber btn-sm">📷 Buka Kamera Bawaan iPhone</button>
          </div>`;
        const fb = statusOverlay.querySelector('#cam-fb-inline');
        if (fb) {
          fb.onclick = () => {
            destroyed = true;
            cleanupHardware();
            modalRoot.innerHTML = '';
            if (onFallbackFile) onFallbackFile({ aspect: getAspect(), rotationDeg });
          };
        }
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (destroyed) {
          cleanupHardware();
          return;
        }
        videoEl.srcObject = stream;
        await videoEl.play();
        cameraReady = true;
        statusOverlay.classList.add('hidden');
        shutterBtn.disabled = false;
      } catch (err) {
        if (destroyed) return;
        statusOverlay.innerHTML = `
          <div style="text-align:center;padding:14px;max-width:320px">
            <div style="font-weight:700;margin-bottom:6px">Izin Kamera Browser Ditolak / Tidak Tersedia</div>
            <div style="font-size:12px;opacity:0.85;margin-bottom:10px">${esc(err && err.message ? err.message : 'Pastikan izin Kamera & Lokasi aktif di Pengaturan Safari')}</div>
            <button id="cam-fb-inline" class="btn btn-amber btn-sm">📷 Gunakan Kamera Bawaan HP</button>
          </div>`;
        const fb = statusOverlay.querySelector('#cam-fb-inline');
        if (fb) {
          fb.onclick = () => {
            destroyed = true;
            cleanupHardware();
            modalRoot.innerHTML = '';
            if (onFallbackFile) onFallbackFile({ aspect: getAspect(), rotationDeg });
          };
        }
      }
    }

    updateToolbarLabels();
    startGpsWatch();
    startStream();
    rafId = requestAnimationFrame(drawFrameLoop);

    rotateBtn.onclick = () => {
      rotationDeg = (rotationDeg + 90) % 360;
      updateToolbarLabels();
    };
    resetRotBtn.onclick = () => {
      rotationDeg = 0;
      isVertical = false;
      updateToolbarLabels();
    };
    frameBtn.onclick = () => {
      isVertical = !isVertical;
      updateToolbarLabels();
    };
    switchBtn.onclick = () => {
      facingMode = facingMode === 'environment' ? 'user' : 'environment';
      updateToolbarLabels();
      startStream();
    };
    nativeBtn.onclick = () => {
      destroyed = true;
      cleanupHardware();
      modalRoot.innerHTML = '';
      if (onFallbackFile) onFallbackFile({ aspect: getAspect(), rotationDeg });
    };
    modalRoot.querySelector('#cam-close').onclick = () => {
      destroyed = true;
      cleanupHardware();
      modalRoot.innerHTML = '';
      if (onCancel) onCancel();
    };

    shutterBtn.onclick = () => {
      if (!cameraReady || !videoEl.videoWidth || !videoEl.videoHeight) return;
      const captureTime = new Date();
      // Tangkap frame mentah HD dari sensor video (sebelum rotasi & stampel agar di layar pratinjau bisa diputar ulang bersih!)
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
        onConfirm: (res) => {
          if (onCaptured) onCaptured(res);
        },
        onRetake: () => {
          openLiveCamera({
            modalRoot,
            slotLabel,
            projectTitle,
            withGps,
            initialAspect: snapAspect,
            onCaptured,
            onFallbackFile,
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
