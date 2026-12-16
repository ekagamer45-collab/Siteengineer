/* GPS Map Camera, Watermark, Signature & Avatar helper untuk Safari iPhone PWA */
(function (global) {
  'use strict';

  const ID_DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const ID_MONTHS = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatStampDateTime(date) {
    const d = date instanceof Date ? date : new Date();
    return `${ID_DAYS[d.getDay()]}, ${pad2(d.getDate())} ${ID_MONTHS[d.getMonth()]} ${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())} WIB`;
  }

  function getCurrentGpsPosition(timeoutMs = 9000) {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve(null);
        return;
      }
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }, timeoutMs);

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          });
        },
        () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 },
      );
    });
  }

  async function reverseGeocodeAddress(lat, lng) {
    if (lat == null || lng == null) return '';
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=17&addressdetails=1`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      const resp = await fetch(url, {
        signal: ctrl.signal,
        headers: { 'Accept-Language': 'id' },
      });
      clearTimeout(timer);
      if (!resp.ok) return '';
      const j = await resp.json();
      const addr = j && j.address ? j.address : null;
      if (addr) {
        const parts = [
          addr.road || addr.pedestrian || addr.residential || '',
          addr.village || addr.suburb || addr.hamlet || '',
          addr.city_district || addr.subdistrict || '',
          addr.city || addr.town || addr.county || '',
          addr.state || '',
        ].filter(Boolean);
        if (parts.length > 0) return parts.join(', ');
      }
      return (j && j.display_name) ? String(j.display_name).split(',').slice(0, 4).join(', ') : '';
    } catch (_) {
      return '';
    }
  }

  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
      reader.onload = () => {
        const img = new Image();
        img.onload = () => resolve({ img, dataUrl: reader.result });
        img.onerror = () => reject(new Error('Format gambar tidak didukung browser.'));
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function loadImageFromDataUrl(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Gagal decode gambar.'));
      img.src = dataUrl;
    });
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const next = `${current} ${words[i]}`;
      if (ctx.measureText(next).width <= maxWidth) {
        current = next;
      } else {
        lines.push(current);
        current = words[i];
        if (lines.length >= maxLines - 1) {
          const rest = words.slice(i + 1).join(' ');
          current = rest ? `${current} ${rest}` : current;
          break;
        }
      }
    }
    if (lines.length < maxLines) {
      let clipped = current;
      while (clipped.length > 3 && ctx.measureText(`${clipped}...`).width > maxWidth) {
        clipped = clipped.slice(0, -1);
      }
      lines.push(clipped !== current ? `${clipped}...` : clipped);
    }
    return lines.slice(0, maxLines);
  }

  function computeTargetDimensions(aspect, longSide = 1600) {
    const safeAspect = Number(aspect) > 0.2 ? Number(aspect) : 1.5;
    if (safeAspect >= 1) {
      return { w: longSide, h: Math.round(longSide / safeAspect) };
    }
    return { w: Math.round(longSide * safeAspect), h: longSide };
  }

  function drawCenteredCroppedImage(ctx, img, targetW, targetH) {
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const targetRatio = targetW / targetH;
    const srcRatio = srcW / srcH;

    let sx = 0, sy = 0, sw = srcW, sh = srcH;
    if (srcRatio > targetRatio) {
      sw = Math.round(srcH * targetRatio);
      sx = Math.round((srcW - sw) / 2);
    } else if (srcRatio < targetRatio) {
      sh = Math.round(srcW / targetRatio);
      sy = Math.round((srcH - sh) / 2);
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
  }

  function drawGpsWatermark(ctx, targetW, targetH, wm) {
    if (!wm) return;
    const pad = Math.round(targetW * 0.022);
    const boxW = targetW - pad * 2;
    const fontScale = Math.max(14, Math.round(targetW * 0.021));
    const smallScale = Math.max(12, Math.round(targetW * 0.017));

    ctx.save();
    ctx.font = `700 ${fontScale}px -apple-system, BlinkMacSystemFont, sans-serif`;
    const titleText = wm.projectTitle ? String(wm.projectTitle).trim() : 'Laporan Proyek';
    const areaText = wm.address ? String(wm.address).trim() : 'Lokasi GPS Tercatat';

    const innerPad = Math.round(fontScale * 0.8);
    const textMaxW = boxW - innerPad * 2;
    const addrLines = wrapLines(ctx, areaText, textMaxW, 2);

    const coordLine = (wm.lat != null && wm.lng != null)
      ? `Lat ${Number(wm.lat).toFixed(6)}, Long ${Number(wm.lng).toFixed(6)}${wm.accuracy ? ` (±${Math.round(wm.accuracy)}m)` : ''}`
      : 'Koordinat GPS aktif';
    const timeLine = formatStampDateTime(wm.time || new Date());

    const lineGap = Math.round(fontScale * 0.35);
    const totalTextHeight =
      fontScale +
      lineGap +
      addrLines.length * (smallScale + lineGap) +
      (smallScale + lineGap) * 2 +
      (wm.slotLabel ? (smallScale + lineGap) : 0);

    const boxH = innerPad * 2 + totalTextHeight;
    const boxY = targetH - pad - boxH;

    drawRoundedRect(ctx, pad, boxY, boxW, boxH, Math.round(fontScale * 0.65));
    ctx.fillStyle = 'rgba(11, 22, 39, 0.72)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.stroke();

    let curY = boxY + innerPad + fontScale * 0.85;
    ctx.fillStyle = '#FACC15';
    ctx.font = `700 ${fontScale}px -apple-system, BlinkMacSystemFont, sans-serif`;
    const headLines = wrapLines(ctx, titleText, textMaxW, 1);
    ctx.fillText(headLines[0] || titleText, pad + innerPad, curY);
    curY += lineGap + smallScale;

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `500 ${smallScale}px -apple-system, BlinkMacSystemFont, sans-serif`;
    for (const line of addrLines) {
      ctx.fillText(line, pad + innerPad, curY);
      curY += smallScale + lineGap;
    }

    ctx.fillStyle = '#CBD5E1';
    ctx.fillText(coordLine, pad + innerPad, curY);
    curY += smallScale + lineGap;
    ctx.fillText(timeLine, pad + innerPad, curY);
    if (wm.slotLabel) {
      curY += smallScale + lineGap;
      ctx.fillStyle = '#93C5FD';
      const slotLines = wrapLines(ctx, String(wm.slotLabel), textMaxW, 1);
      ctx.fillText(slotLines[0] || String(wm.slotLabel), pad + innerPad, curY);
    }
    ctx.restore();
  }

  async function encodeProcessedSlotPhoto(file, aspect, options = {}) {
    const { withGps = true, wm = null } = options;
    const { img } = await loadImageFromFile(file);
    const dims = computeTargetDimensions(aspect, 1600);

    const canvas = document.createElement('canvas');
    canvas.width = dims.w;
    canvas.height = dims.h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, dims.w, dims.h);
    drawCenteredCroppedImage(ctx, img, dims.w, dims.h);
    if (withGps && wm) {
      drawGpsWatermark(ctx, dims.w, dims.h, wm);
    }

    const hdDataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const hdBase64 = hdDataUrl.split(',')[1] || '';

    const tScale = Math.min(1, 220 / Math.max(dims.w, dims.h));
    const tCanvas = document.createElement('canvas');
    tCanvas.width = Math.max(1, Math.round(dims.w * tScale));
    tCanvas.height = Math.max(1, Math.round(dims.h * tScale));
    tCanvas.getContext('2d').drawImage(canvas, 0, 0, tCanvas.width, tCanvas.height);
    const thumbBase64 = (tCanvas.toDataURL('image/jpeg', 0.44).split(',')[1]) || '';

    return {
      hdDataUrl,
      hdBase64,
      thumbBase64,
      byteLength: Math.round((hdBase64.length * 3) / 4),
    };
  }

  async function encodeThumbnailFromDataUrl(dataUrl) {
    const img = await loadImageFromDataUrl(dataUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const scale = Math.min(1, 220 / Math.max(srcW, srcH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(srcW * scale));
    canvas.height = Math.max(1, Math.round(srcH * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return (canvas.toDataURL('image/jpeg', 0.44).split(',')[1]) || '';
  }

  /** Normalisasi gambar TTD (dari kanvas goresan atau upload file) ke 480x240 latar putih bersih (persis Android store.dart). */
  async function encodeSignatureFromCanvasOrFile(source) {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, 480, 240);

    if (source instanceof HTMLCanvasElement) {
      ctx.drawImage(source, 0, 0, 480, 240);
    } else {
      const { img } = await loadImageFromFile(source);
      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      const ratio = Math.min(460 / srcW, 220 / srcH);
      const dw = Math.round(srcW * ratio);
      const dh = Math.round(srcH * ratio);
      const dx = Math.round((480 - dw) / 2);
      const dy = Math.round((240 - dh) / 2);
      ctx.drawImage(img, dx, dy, dw, dh);
    }

    const hdDataUrl = canvas.toDataURL('image/jpeg', 0.92);
    const hdBase64 = hdDataUrl.split(',')[1] || '';
    const thumbBase64 = await encodeThumbnailFromDataUrl(hdDataUrl);
    return { hdDataUrl, hdBase64, thumbBase64, byteLength: Math.round((hdBase64.length * 3) / 4) };
  }

  /** Kompres avatar pengguna agar muat limit Google Sheets cell (<32KB base64). */
  async function encodeAvatarFile(file) {
    const { img } = await loadImageFromFile(file);
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, 240, 240);
    drawCenteredCroppedImage(ctx, img, 240, 240);
    let q = 0.78;
    let b64 = (canvas.toDataURL('image/jpeg', q).split(',')[1]) || '';
    while (b64.length > 34000 && q > 0.35) {
      q -= 0.1;
      b64 = (canvas.toDataURL('image/jpeg', q).split(',')[1]) || '';
    }
    return b64;
  }

  global.SitePhoto = {
    getCurrentGpsPosition,
    reverseGeocodeAddress,
    encodeProcessedSlotPhoto,
    encodeThumbnailFromDataUrl,
    encodeSignatureFromCanvasOrFile,
    encodeAvatarFile,
    formatStampDateTime,
  };
})(window);
