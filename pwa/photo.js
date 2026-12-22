/* GPS Map Camera (persis Android lib/gps_stamp.dart), Rotasi 16:9, TTD & Avatar helper untuk Safari iPhone PWA */
(function (global) {
  'use strict';

  const ID_DAYS_MON = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  const ID_DAYS_SUN = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const ID_MONTHS = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];

  const _tileCache = new Map();

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  /** Format waktu persis GPS Map Camera: `Senin, 23/11/2026 05:14 PM GMT +07:00`. */
  function formatGpsMapTimestamp(date) {
    const d = date instanceof Date ? date : new Date(date || Date.now());
    const jsDay = d.getDay(); // 0=Min .. 6=Sab
    const dayName = jsDay === 0 ? ID_DAYS_MON[6] : ID_DAYS_MON[jsDay - 1];
    const h = d.getHours();
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    const amPm = h < 12 ? 'AM' : 'PM';

    const offsetMins = -d.getTimezoneOffset(); // +420 untuk WIB (+07:00)
    const sign = offsetMins < 0 ? '-' : '+';
    const absMins = Math.abs(offsetMins);
    const oh = pad2(Math.floor(absMins / 60));
    const om = pad2(absMins % 60);

    return `${dayName}, ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(hour12)}:${pad2(d.getMinutes())} ${amPm} GMT ${sign}${oh}:${om}`;
  }

  function formatStampDateTime(date) {
    const d = date instanceof Date ? date : new Date(date || Date.now());
    return `${ID_DAYS_SUN[d.getDay()]}, ${pad2(d.getDate())} ${ID_MONTHS[d.getMonth()]} ${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())} WIB`;
  }

  /**
   * Port persis `parseGpsAddress` dari lib/gps_stamp.dart:
   * - headline: `Kecamatan ..., Jawa Timur, Indonesia`
   * - fullAddress: alamat lengkap jalan/desa/kecamatan/kabupaten/provinsi/kodepos/Indonesia
   */
  function parseGpsAddress(rawAddress, fallbackArea = '') {
    const raw = String(rawAddress || '').trim();
    const parts = raw
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean);

    if (!parts.length) {
      const area = String(fallbackArea || '').trim() || 'Lokasi Proyek Lapangan';
      const headline = `${area}, Indonesia`;
      return { headline, fullAddress: headline };
    }

    let kec = null;
    for (const p of parts) {
      const low = p.toLowerCase();
      if (low.includes('kec.') || low.includes('kecamatan')) {
        kec = p.replace(/^(?:kecamatan|kec\.?)\s*/i, 'Kecamatan ');
        break;
      }
    }
    if (!kec) {
      kec = parts.find((p) => {
        const low = p.toLowerCase();
        return !low.startsWith('jl.') && !low.startsWith('jalan') && !low.includes('indonesia');
      }) || parts[0];
    }

    let prov = null;
    const provHints = [
      'jawa', 'sumatera', 'kalimantan', 'sulawesi', 'bali', 'papua',
      'banten', 'jakarta', 'yogyakarta', 'nusa tenggara', 'maluku',
      'timur', 'barat', 'tengah', 'utara', 'selatan',
    ];
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      const low = p.toLowerCase();
      if (low === 'indonesia') continue;
      const cleaned = p.replace(/\b\d{5}\b/g, '').trim();
      if (!cleaned) continue;
      if (provHints.some((h) => low.includes(h))) {
        prov = cleaned;
        break;
      }
    }
    if (!prov) {
      prov = parts.length >= 2
        ? parts[parts.length - 2].replace(/\b\d{5}\b/g, '').trim()
        : 'Jawa Timur';
    }
    if (!prov) prov = 'Indonesia';

    const headline = (prov.toLowerCase() === 'indonesia' || prov === kec)
      ? `${kec}, Indonesia`
      : `${kec}, ${prov}, Indonesia`;

    const hasIndonesia = parts.some((p) => p.toLowerCase() === 'indonesia');
    const fullAddress = hasIndonesia ? parts.join(', ') : `${parts.join(', ')}, Indonesia`;

    return { headline, fullAddress };
  }

  let _lastKnownGps = null;

  function getCachedGpsPosition(maxAgeMs = 300000) {
    if (!_lastKnownGps) return null;
    if (Date.now() - _lastKnownGps.savedAt > maxAgeMs) return null;
    return { lat: _lastKnownGps.lat, lng: _lastKnownGps.lng, accuracy: _lastKnownGps.accuracy };
  }

  function getCurrentGpsPosition(timeoutMs = 9000) {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve(getCachedGpsPosition());
        return;
      }
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(getCachedGpsPosition());
        }
      }, timeoutMs);

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          const fix = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          };
          _lastKnownGps = { ...fix, savedAt: Date.now() };
          resolve(fix);
        },
        () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(getCachedGpsPosition());
        },
        { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60000 },
      );
    });
  }

  async function reverseGeocodeAddress(lat, lng) {
    if (lat == null || lng == null) return '';
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`;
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
        const roadBase = addr.road || addr.pedestrian || addr.residential || addr.footway || '';
        const roadPart = roadBase
          ? (addr.house_number ? `${roadBase} No.${addr.house_number}` : roadBase)
          : '';
        const villagePart = addr.village || addr.hamlet || addr.neighbourhood || addr.suburb || '';
        let kecPart = addr.city_district || addr.subdistrict || addr.municipality || '';
        if (kecPart && !/^kec/i.test(kecPart)) {
          kecPart = `Kecamatan ${kecPart}`;
        }
        let kabPart = addr.county || addr.city || addr.town || '';
        if (kabPart && !/^(kabupaten|kab\.?|kota)\s/i.test(kabPart) && addr.county && !addr.city) {
          kabPart = `Kabupaten ${kabPart}`;
        }
        const statePart = addr.state || '';
        const postPart = addr.postcode || '';
        const stateWithPost = [statePart, postPart].filter(Boolean).join(' ');

        const parts = [roadPart, villagePart, kecPart, kabPart, stateWithPost, 'Indonesia']
          .map((s) => String(s || '').trim())
          .filter(Boolean);

        // Deduplikasi urutan agar tidak berulang
        const dedup = [];
        for (const p of parts) {
          if (!dedup.some((x) => x.toLowerCase() === p.toLowerCase())) {
            dedup.push(p);
          }
        }
        if (dedup.length >= 2) return dedup.join(', ');
      }
      return (j && j.display_name) ? String(j.display_name).split(',').slice(0, 6).join(', ') : '';
    } catch (_) {
      return '';
    }
  }

  function latLngToTile(lat, lng, zoom = 17) {
    const n = 1 << zoom;
    const xFloat = ((lng + 180.0) / 360.0) * n;
    const latRad = clamp(lat, -85.0, 85.0) * Math.PI / 180.0;
    const yFloat = (1.0 - Math.log(Math.tan(latRad) + 1.0 / Math.cos(latRad)) / Math.PI) / 2.0 * n;
    const tx = clamp(Math.floor(xFloat), 0, n - 1);
    const ty = clamp(Math.floor(yFloat), 0, n - 1);
    return {
      z: zoom,
      tx,
      ty,
      fracX: clamp(xFloat - tx, 0, 1),
      fracY: clamp(yFloat - ty, 0, 1),
    };
  }

  function loadCorsImage(url, timeoutMs = 2200) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          resolve(null);
        }
      }, timeoutMs);
      img.onload = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(img.naturalWidth > 0 ? img : null);
      };
      img.onerror = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(null);
      };
      img.src = url;
    });
  }

  /**
   * Ambil ubin satelit + label jalan ArcGIS (CORS `*` sehingga kanvas tetap bersih untuk toDataURL!).
   * Hasil dikomposit ke offscreen canvas 256x256 dan di-cache. Mengembalikan null jika offline.
   */
  async function fetchSatelliteMapTile(lat, lng, timeoutMs = 2200) {
    if (lat == null || lng == null || Number.isNaN(Number(lat)) || Number.isNaN(Number(lng))) {
      return null;
    }
    const info = latLngToTile(Number(lat), Number(lng), 17);
    const key = `${info.z}/${info.tx}/${info.ty}`;
    if (_tileCache.has(key)) return _tileCache.get(key);

    const satUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${info.z}/${info.ty}/${info.tx}`;
    const roadUrl = `https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/${info.z}/${info.ty}/${info.tx}`;
    const lblUrl = `https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${info.z}/${info.ty}/${info.tx}`;

    const [satImg, roadImg, lblImg] = await Promise.all([
      loadCorsImage(satUrl, timeoutMs),
      loadCorsImage(roadUrl, timeoutMs),
      loadCorsImage(lblUrl, timeoutMs),
    ]);

    if (!satImg) return null;

    try {
      const c = document.createElement('canvas');
      c.width = satImg.naturalWidth || 256;
      c.height = satImg.naturalHeight || 256;
      const ctx = c.getContext('2d');
      ctx.drawImage(satImg, 0, 0, c.width, c.height);
      if (roadImg) ctx.drawImage(roadImg, 0, 0, c.width, c.height);
      if (lblImg) ctx.drawImage(lblImg, 0, 0, c.width, c.height);
      // Pastikan kanvas tidak tainted sebelum dimasukkan ke cache
      c.toDataURL('image/png');
      if (_tileCache.size > 24) {
        const firstKey = _tileCache.keys().next().value;
        _tileCache.delete(firstKey);
      }
      _tileCache.set(key, c);
      return c;
    } catch (_) {
      return null;
    }
  }

  const ALLOWED_IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'bmp', 'gif', 'avif']);

  /** Validasi ketat khusus berkas foto/gambar saja (menolak video, PDF, dokumen, audio, arsip) — PRD G2 */
  function validateImageFileOnly(file) {
    if (!file || typeof file !== 'object') {
      return { ok: false, reason: 'Berkas tidak ditemukan.' };
    }
    const name = String(file.name || '').trim();
    const mime = String(file.type || '').trim().toLowerCase();
    const extMatch = /\.([a-z0-9]+)$/i.exec(name);
    const ext = extMatch ? extMatch[1].toLowerCase() : '';

    // Tolak tegas MIME non-gambar (video/*, application/*, audio/*, text/*)
    if (mime && !mime.startsWith('image/')) {
      return {
        ok: false,
        reason: `Berkas "${name || mime}" bukan file foto. Hanya file foto (JPG, PNG, WEBP, HEIC) yang dapat diinput.`,
      };
    }
    // Jika MIME kosong (sering terjadi di File Picker iOS/Media Lainnya), wajib cocok ekstensi gambar!
    if (!mime) {
      if (!ext || !ALLOWED_IMAGE_EXTS.has(ext)) {
        return {
          ok: false,
          reason: `Format berkas "${name || 'tidak dikenal'}" bukan file foto. Hanya file foto (JPG, PNG, WEBP, HEIC) yang diperbolehkan.`,
        };
      }
    } else if (ext && !ALLOWED_IMAGE_EXTS.has(ext) && mime === 'image/svg+xml') {
      return {
        ok: false,
        reason: 'Berkas vektor SVG tidak didukung sebagai foto lapangan. Pilih file foto JPG, PNG, WEBP, atau HEIC.',
      };
    }
    return { ok: true, reason: '' };
  }

  function loadImageFromFile(file) {
    if (typeof file === 'string') {
      return loadImageFromDataUrl(file).then((img) => ({ img, dataUrl: file }));
    }
    if (file && typeof HTMLCanvasElement !== 'undefined' && file instanceof HTMLCanvasElement) {
      const dataUrl = file.toDataURL('image/jpeg', 0.93);
      return loadImageFromDataUrl(dataUrl).then((img) => ({ img, dataUrl }));
    }
    if (file && typeof HTMLImageElement !== 'undefined' && file instanceof HTMLImageElement) {
      return Promise.resolve({ img: file, dataUrl: file.src || '' });
    }
    const check = validateImageFileOnly(file);
    if (!check.ok) {
      return Promise.reject(new Error(check.reason));
    }
    const readViaFileReader = () => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          if (!img.naturalWidth || !img.naturalHeight) {
            reject(new Error('Berkas bukan foto yang valid atau gambar rusak.'));
            return;
          }
          resolve({ img, dataUrl: reader.result });
        };
        img.onerror = () => reject(new Error('Berkas tidak dapat dibuka sebagai foto. Pastikan yang dipilih adalah file foto (JPG/PNG/WEBP/HEIC).'));
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

    // Jalur cepat & hemat RAM Safari iOS: URL.createObjectURL (tanpa encode base64 multi-MB), fallback ke FileReader
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      return new Promise((resolve, reject) => {
        let objUrl = '';
        try {
          objUrl = URL.createObjectURL(file);
        } catch (_) {
          readViaFileReader().then(resolve, reject);
          return;
        }
        const img = new Image();
        img.onload = () => {
          try { URL.revokeObjectURL(objUrl); } catch (_) {}
          if (!img.naturalWidth || !img.naturalHeight) {
            reject(new Error('Berkas bukan foto yang valid atau gambar rusak.'));
            return;
          }
          resolve({ img, dataUrl: '' });
        };
        img.onerror = () => {
          try { URL.revokeObjectURL(objUrl); } catch (_) {}
          readViaFileReader().then(resolve, reject);
        };
        img.src = objUrl;
      });
    }
    return readViaFileReader();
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
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function truncateSingleLine(ctx, text, maxWidth) {
    const raw = String(text || '').trim();
    if (!raw) return '';
    if (ctx.measureText(raw).width <= maxWidth) return raw;
    let lo = 0;
    let hi = raw.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(`${raw.slice(0, mid)}…`).width <= maxWidth) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return lo > 0 ? `${raw.slice(0, lo)}…` : '…';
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
      lines.push(truncateSingleLine(ctx, current, maxWidth));
    }
    return lines.slice(0, maxLines);
  }

  /** Port persis `_computeStampMetrics` dari lib/gps_stamp.dart */
  function computeStampMetrics(targetW, targetH) {
    const isVertical = targetW < targetH;
    const scaleByW = (isVertical ? (targetW / 780.0) : (targetW / 1150.0)) * 0.90;
    const maxOverlayRatio = targetH * 0.25;
    const estOverlay = 165.0 * scaleByW;
    const scale = (estOverlay > maxOverlayRatio && maxOverlayRatio > 40)
      ? scaleByW * (maxOverlayRatio / estOverlay)
      : scaleByW;

    const marginX = isVertical
      ? Math.max(20.0 * scale, targetW * 0.05)
      : Math.max(52.0 * scale, targetW * 0.08);
    const marginBottom = 48.0 * scale;
    const mapSize = 118.0 * scale;
    const gap = 8.5 * scale;
    const cardW = Math.max(120.0, targetW - marginX * 2 - mapSize - gap);
    const cardH = mapSize;
    const pillW = Math.min(cardW * 0.65, 172.0 * scale);
    const pillH = 24.0 * scale;
    const pillGap = 4.0 * scale;
    const overlayH = cardH + pillH + pillGap + marginBottom + 8.0 * scale;

    return { marginX, marginBottom, mapSize, gap, cardW, cardH, pillW, pillH, pillGap, overlayH, scale };
  }

  /** Port persis `_drawGoogleMapsPin` dari lib/gps_stamp.dart */
  function drawGoogleMapsPin(ctx, cx, cy, scale) {
    const r = 11.0 * scale;
    const hx = cx;
    const hy = cy - 14.0 * scale;

    // Bayangan oval
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.40)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2.0 * scale, r * 0.55, r * 0.21, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bentuk teardrop merah Google Maps (#EA4335)
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.bezierCurveTo(
      cx - r * 0.55, cy - r * 0.6,
      hx - r, hy + r * 0.35,
      hx - r, hy,
    );
    ctx.arc(hx, hy, r, Math.PI, Math.PI * 2, false);
    ctx.bezierCurveTo(
      hx + r, hy + r * 0.35,
      cx + r * 0.55, cy - r * 0.6,
      cx, cy,
    );
    ctx.closePath();

    ctx.fillStyle = '#EA4335';
    ctx.fill();
    ctx.strokeStyle = '#B31412';
    ctx.lineWidth = clamp(1.2 * scale, 1.0, 3.0);
    ctx.stroke();

    // Lubang bulat gelap khas pin Google Maps
    ctx.beginPath();
    ctx.arc(hx, hy, r * 0.36, 0, Math.PI * 2);
    ctx.fillStyle = '#6B0F0E';
    ctx.fill();
    ctx.restore();
  }

  /** Port persis `_drawFallbackSatelliteMap` dari lib/gps_stamp.dart */
  function drawFallbackSatelliteMap(ctx, mapRect, lat, lng, scale) {
    const { x, y, w, h } = mapRect;
    ctx.fillStyle = '#4A5448';
    ctx.fillRect(x, y, w, h);

    const safeLat = Number.isFinite(Number(lat)) ? Number(lat) : -7.5125;
    const safeLng = Number.isFinite(Number(lng)) ? Number(lng) : 112.5529;
    let seed = (Math.abs(Math.round(safeLat * 10000)) ^ Math.abs(Math.round(safeLng * 10000))) + 7;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const colors = [
      'rgba(106, 112, 104, 0.78)',
      'rgba(140, 122, 107, 0.78)',
      'rgba(83, 107, 76, 0.78)',
      'rgba(158, 165, 172, 0.78)',
      'rgba(110, 92, 80, 0.78)',
      'rgba(62, 75, 60, 0.78)',
    ];
    for (let i = 0; i < 36; i++) {
      const bw = (10.0 + nextRand() * 24.0) * scale;
      const bh = (8.0 + nextRand() * 20.0) * scale;
      const bx = x + nextRand() * Math.max(1, w - bw);
      const by = y + nextRand() * Math.max(1, h - bh);
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(bx, by, bw, bh);
    }

    // Jalan besar & gang kecil
    ctx.strokeStyle = '#D6D2C9';
    ctx.lineWidth = 6.0 * scale;
    ctx.beginPath();
    ctx.moveTo(x, y + h * 0.48);
    ctx.lineTo(x + w, y + h * 0.44);
    ctx.moveTo(x + w * 0.45, y);
    ctx.lineTo(x + w * 0.52, y + h);
    ctx.stroke();

    ctx.strokeStyle = '#B8B4AB';
    ctx.lineWidth = 3.0 * scale;
    ctx.beginPath();
    ctx.moveTo(x, y + h * 0.22);
    ctx.lineTo(x + w, y + h * 0.25);
    ctx.moveTo(x + w * 0.22, y);
    ctx.lineTo(x + w * 0.18, y + h);
    ctx.stroke();
  }

  /** Port persis `_drawMapSquareContent` dari lib/gps_stamp.dart */
  function drawMapSquareContent(ctx, mapRect, wm, tileImg, scale) {
    const { x, y, w, h } = mapRect;
    const radius = 6.0 * scale;
    const lat = wm && wm.lat != null ? Number(wm.lat) : null;
    const lng = wm && wm.lng != null ? Number(wm.lng) : null;

    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, radius);
    ctx.clip();

    if (tileImg && lat != null && lng != null) {
      const info = latLngToTile(lat, lng, 17);
      const tw = tileImg.naturalWidth || tileImg.width || 256;
      const th = tileImg.naturalHeight || tileImg.height || 256;
      const cropW = tw * 0.65;
      const cropH = th * 0.65;
      const sx = clamp(info.fracX * tw - cropW / 2, 0, tw - cropW);
      const sy = clamp(info.fracY * th - cropH / 2, 0, th - cropH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tileImg, sx, sy, cropW, cropH, x, y, w, h);
    } else {
      drawFallbackSatelliteMap(ctx, mapRect, lat, lng, scale);
    }

    // Vignette lembut di bagian bawah agar tulisan Google jelas
    const grad = ctx.createLinearGradient(0, y + h - 34.0 * scale, 0, y + h);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.53)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y + h - 34.0 * scale, w, 34.0 * scale);

    // Pin merah tepat di tengah kotak peta
    drawGoogleMapsPin(ctx, x + w / 2, y + h / 2 + 2.0 * scale, scale);

    // Teks "Google" putih dengan outline gelap bersih (persis gambar ke-3)
    const gFont = 19.5 * scale;
    ctx.font = `600 ${gFont}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineJoin = 'round';
    ctx.lineWidth = clamp(3.2 * scale, 1.6, 6.0);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.strokeText('Google', x + w / 2, y + h - 4.0 * scale);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('Google', x + w / 2, y + h - 4.0 * scale);

    ctx.restore();

    // Garis tepi putih halus
    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, radius);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.40)';
    ctx.lineWidth = clamp(1.0 * scale, 1.0, 2.5);
    ctx.stroke();
    ctx.restore();
  }

  /** Port persis `_drawIndonesiaFlag` dari lib/gps_stamp.dart */
  function drawIndonesiaFlag(ctx, x, y, w, h, scale) {
    const r = 2.5 * scale;
    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, r);
    ctx.clip();
    ctx.fillStyle = '#E51C23';
    ctx.fillRect(x, y, w, h / 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x, y + h / 2, w, h / 2);
    ctx.restore();

    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, r);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.33)';
    ctx.lineWidth = clamp(0.8 * scale, 0.8, 1.8);
    ctx.stroke();
    ctx.restore();
  }

  /** Port persis `_drawBadgePill` dari lib/gps_stamp.dart */
  function drawBadgePill(ctx, pillRect, scale) {
    const { x, y, w, h } = pillRect;
    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, 5.0 * scale);
    ctx.fillStyle = 'rgba(16, 18, 22, 0.53)';
    ctx.fill();

    // Mini ikon aplikasi GPS Map Camera (biru-hijau + pin kuning)
    const iconSize = h * 0.68;
    const ix = x + 6.0 * scale;
    const iy = y + (h - iconSize) / 2;
    ctx.save();
    drawRoundedRect(ctx, ix, iy, iconSize, iconSize, 3.0 * scale);
    ctx.clip();
    ctx.fillStyle = '#1E88E5';
    ctx.fillRect(ix, iy, iconSize, iconSize);
    ctx.fillStyle = '#43A047';
    ctx.fillRect(ix, iy + iconSize * 0.52, iconSize, iconSize * 0.48);
    ctx.fillStyle = '#FFD54F';
    ctx.beginPath();
    ctx.arc(ix + iconSize / 2, iy + iconSize * 0.42, iconSize * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Teks "GPS Map Camera" adaptif muat di pill
    const maxTextW = Math.max(20.0, w - iconSize - 14.0 * scale);
    let pillFont = 10.2 * scale;
    for (let step = 0; step < 5; step++) {
      ctx.font = `600 ${pillFont}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      const tw = ctx.measureText('GPS Map Camera').width;
      if (tw <= maxTextW) break;
      pillFont *= clamp(maxTextW / tw, 0.75, 0.96);
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('GPS Map Camera', ix + iconSize + 5.0 * scale, y + h / 2 + 0.5 * scale);
    ctx.restore();
  }

  /**
   * Gambar stampel GPS Map Camera persis foto referensi ke-3 (lib/gps_stamp.dart)
   * ke atas kanvas (dipakai saat pratinjau kamera live maupun hasil jepretan final).
   */
  function drawGpsMapStamp(ctx, targetW, targetH, wm, tileImg = null) {
    if (!wm) return;
    const m = computeStampMetrics(targetW, targetH);
    const scale = m.scale;

    const cardBottom = targetH - m.marginBottom;
    const cardTop = cardBottom - m.cardH;
    const mapRect = { x: m.marginX, y: cardTop, w: m.mapSize, h: m.mapSize };
    const cardRect = { x: mapRect.x + mapRect.w + m.gap, y: cardTop, w: m.cardW, h: m.cardH };

    // 1. Kotak peta geografis satelit + pin Google Maps merah + teks "Google" di kiri
    drawMapSquareContent(ctx, mapRect, wm, tileImg, scale);

    // 2. Pill "GPS Map Camera" di atas pojok kanan kartu
    const pillRect = {
      x: cardRect.x + cardRect.w - m.pillW,
      y: cardRect.y - m.pillH - m.pillGap,
      w: m.pillW,
      h: m.pillH,
    };
    drawBadgePill(ctx, pillRect, scale);

    // 3. Kartu hitam transparan membulat (~42% opacity persis Android)
    ctx.save();
    drawRoundedRect(ctx, cardRect.x, cardRect.y, cardRect.w, cardRect.h, 11.0 * scale);
    ctx.fillStyle = 'rgba(12, 14, 18, 0.42)';
    ctx.fill();

    const parsed = parseGpsAddress(wm.address || '', wm.fallbackArea || wm.projectTitle || '');
    const padX = 14.0 * scale;
    const padY = 10.0 * scale;
    const textMaxW = clamp(cardRect.w - padX * 2, 80.0, 2000.0);
    const flagW = 20.0 * scale;
    const flagH = 13.0 * scale;
    const textLeft = cardRect.x + padX;
    const gapTiny = 4.0 * scale;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    let curY = cardRect.y + padY;

    // Baris 1: Headline + Bendera Indonesia
    const headFont = 17.5 * scale;
    const headLineH = headFont * 1.15;
    ctx.font = `600 ${headFont}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    const headStr = truncateSingleLine(ctx, parsed.headline, clamp(textMaxW - flagW - 8.0 * scale, 50.0, textMaxW));
    ctx.fillText(headStr, textLeft, curY);
    const headW = ctx.measureText(headStr).width;
    drawIndonesiaFlag(
      ctx,
      textLeft + headW + 7.0 * scale,
      curY + (headLineH - flagH) / 2 - 0.5 * scale,
      flagW,
      flagH,
      scale,
    );
    curY += headLineH + gapTiny;

    // Baris 2-3: Alamat lengkap (maks 2 baris)
    const bodyFont = 11.2 * scale;
    const bodyLineH = bodyFont * 1.24;
    ctx.font = `400 ${bodyFont}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    const addrLines = wrapLines(ctx, parsed.fullAddress, textMaxW, 2);
    for (const ln of addrLines) {
      ctx.fillText(ln, textLeft, curY);
      curY += bodyLineH;
    }
    curY += gapTiny * 0.7;

    // Baris 4: Koordinat Lat & Long
    ctx.fillStyle = 'rgba(255, 255, 255, 0.93)';
    const coordStr = (wm.lat != null && wm.lng != null)
      ? `Lat ${Number(wm.lat).toFixed(6)}° Long ${Number(wm.lng).toFixed(6)}°`
      : 'Lat --.------° Long ---.------° (GPS menunggu sinyal)';
    ctx.fillText(truncateSingleLine(ctx, coordStr, textMaxW), textLeft, curY);
    curY += bodyLineH + gapTiny * 0.6;

    // Baris 5: Tanggal & Jam format AM/PM GMT
    const timeStr = formatGpsMapTimestamp(wm.time || new Date());
    ctx.fillText(truncateSingleLine(ctx, timeStr, textMaxW), textLeft, curY);
    curY += bodyLineH + gapTiny * 0.6;

    // Baris 6: Note : Captured by GPS Map Camera
    const noteBody = (wm.note && String(wm.note).trim()) ? String(wm.note).trim() : 'Captured by GPS Map Camera';
    if (curY + bodyLineH <= cardRect.y + cardRect.h - 2.0 * scale) {
      ctx.fillText(truncateSingleLine(ctx, `Note : ${noteBody}`, textMaxW), textLeft, curY);
    }
    ctx.restore();
  }

  function computeTargetDimensions(aspect, longSide = 1600) {
    const safeAspect = Number(aspect) > 0.2 ? Number(aspect) : (16 / 9);
    if (safeAspect >= 1) {
      return { w: longSide, h: Math.round(longSide / safeAspect) };
    }
    return { w: Math.round(longSide * safeAspect), h: longSide };
  }

  let _reuseRotCanvas = null;
  let _reuseStepCanvas = null;

  /** PRD G15: Bebaskan memori GPU kanvas sementara berukuran besar (12MP-48MP) begitu pemrosesan selesai */
  function releaseTempCanvases() {
    if (_reuseRotCanvas) {
      _reuseRotCanvas.width = 1;
      _reuseRotCanvas.height = 1;
      _reuseRotCanvas = null;
    }
    if (_reuseStepCanvas) {
      _reuseStepCanvas.width = 1;
      _reuseStepCanvas.height = 1;
      _reuseStepCanvas = null;
    }
  }

  /**
   * Downscale progresif 2 tahap berkualitas tinggi (PRD G6):
   * Mencegah foto galeri resolusi tinggi (12MP-48MP dari iPhone/HP) terlihat agak lunak/buram
   * saat diperkecil langsung dalam satu langkah pada kanvas WebKit/Safari.
   */
  function drawSharpResized(ctx, source, sx, sy, sw, sh, dx, dy, dw, dh) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (sw <= dw * 2.1 && sh <= dh * 2.1) {
      ctx.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh);
      return;
    }
    const midW = Math.max(Math.round(dw * 1.85), Math.round(sw * 0.5));
    const midH = Math.max(Math.round(dh * 1.85), Math.round(sh * 0.5));
    if (!_reuseStepCanvas) _reuseStepCanvas = document.createElement('canvas');
    if (_reuseStepCanvas.width !== midW || _reuseStepCanvas.height !== midH) {
      _reuseStepCanvas.width = midW;
      _reuseStepCanvas.height = midH;
    }
    const sctx = _reuseStepCanvas.getContext('2d');
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, midW, midH);
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(source, sx, sy, sw, sh, 0, 0, midW, midH);

    // Jika rasio masih sangat besar (misal 48MP 8064px -> 1440px), haluskan satu langkah tambahan
    if (midW > dw * 2.1 || midH > dh * 2.1) {
      const mid2W = Math.max(Math.round(dw * 1.5), Math.round(midW * 0.5));
      const mid2H = Math.max(Math.round(dh * 1.5), Math.round(midH * 0.5));
      const c2 = document.createElement('canvas');
      c2.width = mid2W;
      c2.height = mid2H;
      const c2ctx = c2.getContext('2d');
      c2ctx.imageSmoothingEnabled = true;
      c2ctx.imageSmoothingQuality = 'high';
      c2ctx.drawImage(_reuseStepCanvas, 0, 0, midW, midH, 0, 0, mid2W, mid2H);
      ctx.drawImage(c2, 0, 0, mid2W, mid2H, dx, dy, dw, dh);
      return;
    }
    ctx.drawImage(_reuseStepCanvas, 0, 0, midW, midH, dx, dy, dw, dh);
  }

  function drawCenteredCroppedImage(ctx, source, targetW, targetH, cropRect = null) {
    const srcW = source.videoWidth || source.naturalWidth || source.width;
    const srcH = source.videoHeight || source.naturalHeight || source.height;
    if (!srcW || !srcH) return;

    if (cropRect && cropRect.isFit) {
      ctx.fillStyle = '#181A1F';
      ctx.fillRect(0, 0, targetW, targetH);
      const ratio = Math.min(targetW / srcW, targetH / srcH);
      const dw = Math.round(srcW * ratio);
      const dh = Math.round(srcH * ratio);
      const dx = Math.round((targetW - dw) / 2);
      const dy = Math.round((targetH - dh) / 2);
      drawSharpResized(ctx, source, 0, 0, srcW, srcH, dx, dy, dw, dh);
      return;
    }

    if (cropRect && Number(cropRect.width) > 0 && Number(cropRect.height) > 0) {
      const sx = Math.max(0, Math.min(srcW - 1, Math.round(cropRect.left * srcW)));
      const sy = Math.max(0, Math.min(srcH - 1, Math.round(cropRect.top * srcH)));
      const sw = Math.max(1, Math.min(srcW - sx, Math.round(cropRect.width * srcW)));
      const sh = Math.max(1, Math.min(srcH - sy, Math.round(cropRect.height * srcH)));
      drawSharpResized(ctx, source, sx, sy, sw, sh, 0, 0, targetW, targetH);
      return;
    }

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
    drawSharpResized(ctx, source, sx, sy, sw, sh, 0, 0, targetW, targetH);
  }

  /**
   * Putar sumber gambar/video berdasarkan `rotationDeg` (0/90/180/270) menggunakan kanvas
   * offscreen yang dipakai ulang (anti memory-leak Safari iOS 60fps!), lalu potong sesuai rasio / cropRect.
   */
  function drawRotatedCroppedSource(ctx, source, targetW, targetH, rotationDeg = 0, mirror = false, cropRect = null) {
    const rot = ((Number(rotationDeg) || 0) % 360 + 360) % 360;
    const rawW = source.videoWidth || source.naturalWidth || source.width;
    const rawH = source.videoHeight || source.naturalHeight || source.height;
    if (!rawW || !rawH) return;

    if (rot === 0 && !mirror) {
      drawCenteredCroppedImage(ctx, source, targetW, targetH, cropRect);
      return;
    }

    const swap = rot === 90 || rot === 270;
    const tw = swap ? rawH : rawW;
    const th = swap ? rawW : rawH;
    if (!_reuseRotCanvas) _reuseRotCanvas = document.createElement('canvas');
    if (_reuseRotCanvas.width !== tw || _reuseRotCanvas.height !== th) {
      _reuseRotCanvas.width = tw;
      _reuseRotCanvas.height = th;
    }
    const tctx = _reuseRotCanvas.getContext('2d');
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.clearRect(0, 0, tw, th);
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = 'high';
    tctx.translate(tw / 2, th / 2);
    if (rot !== 0) tctx.rotate((rot * Math.PI) / 180);
    if (mirror) tctx.scale(-1, 1);
    tctx.drawImage(source, -rawW / 2, -rawH / 2, rawW, rawH);

    drawCenteredCroppedImage(ctx, _reuseRotCanvas, targetW, targetH, cropRect);
  }

  async function encodeProcessedCanvasOrImage(source, aspect = 16 / 9, options = {}) {
    const {
      withGps = true,
      wm = null,
      rotationDeg = 0,
      mirror = false,
      cropRect = null,
      mapTileImg = null,
      longSide = 2048,
      jpegQuality = 0.95,
      forceLongSide = false,
    } = options;

    // Pertahankan ketajaman piksel asli foto galeri/HP: tidak memaksa upscale foto HD < 2048px (PRD G6)
    const rawW = source.videoWidth || source.naturalWidth || source.width || 0;
    const rawH = source.videoHeight || source.naturalHeight || source.height || 0;
    const rot = ((Number(rotationDeg) || 0) % 360 + 360) % 360;
    const effSrcW = (rot === 90 || rot === 270) ? rawH : rawW;
    const effSrcH = (rot === 90 || rot === 270) ? rawW : rawH;
    let srcCropLong = Math.max(effSrcW, effSrcH);
    if (effSrcW > 0 && effSrcH > 0) {
      if (cropRect && !cropRect.isFit && Number(cropRect.width) > 0 && Number(cropRect.height) > 0) {
        srcCropLong = Math.max(
          Math.round(effSrcW * Number(cropRect.width)),
          Math.round(effSrcH * Number(cropRect.height)),
        );
      } else if (!cropRect) {
        const safeAsp = Number(aspect) > 0.2 ? Number(aspect) : (16 / 9);
        const srcAsp = effSrcW / effSrcH;
        srcCropLong = srcAsp > safeAsp
          ? Math.max(Math.round(effSrcH * safeAsp), effSrcH)
          : Math.max(effSrcW, Math.round(effSrcW / safeAsp));
      }
    }
    const effectiveLong = (!forceLongSide && srcCropLong > 0)
      ? Math.min(longSide, Math.max(srcCropLong, 1280))
      : longSide;

    const dims = computeTargetDimensions(aspect, effectiveLong);
    const hasValidGps = Boolean(withGps && wm && wm.lat != null && wm.lng != null);
    let tile = mapTileImg;
    if (hasValidGps && !tile) {
      tile = await fetchSatelliteMapTile(wm.lat, wm.lng, 2200);
    }

    const canvas = document.createElement('canvas');
    canvas.width = dims.w;
    canvas.height = dims.h;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = cropRect && cropRect.isFit ? '#181A1F' : '#0F172A';
    ctx.fillRect(0, 0, dims.w, dims.h);
    drawRotatedCroppedSource(ctx, source, dims.w, dims.h, rotationDeg, mirror, cropRect);
    // Jangan pernah membakar teks placeholder "Lat --.------°" ke foto final jika GPS belum terkunci!
    if (hasValidGps) {
      drawGpsMapStamp(ctx, dims.w, dims.h, wm, tile);
    }

    const hdDataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
    const hdBase64 = hdDataUrl.split(',')[1] || '';

    // Thumbnail tajam 480px q=0.72 (masih hemat ~15-24KB untuk sinkron cepat, jauh lebih jelas dari 240px!)
    const tScale = Math.min(1, 480 / Math.max(dims.w, dims.h));
    const tCanvas = document.createElement('canvas');
    tCanvas.width = Math.max(1, Math.round(dims.w * tScale));
    tCanvas.height = Math.max(1, Math.round(dims.h * tScale));
    const tctx = tCanvas.getContext('2d');
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = 'high';
    tctx.drawImage(canvas, 0, 0, tCanvas.width, tCanvas.height);
    const thumbBase64 = (tCanvas.toDataURL('image/jpeg', 0.72).split(',')[1]) || '';
    // Bebaskan buffer kanvas besar agar RAM Safari iOS & Android tetap lega
    canvas.width = 1; canvas.height = 1;
    tCanvas.width = 1; tCanvas.height = 1;
    releaseTempCanvases();

    return {
      width: dims.w,
      height: dims.h,
      hdDataUrl,
      hdBase64,
      thumbBase64,
      byteLength: Math.round((hdBase64.length * 3) / 4),
    };
  }

  async function encodeProcessedSlotPhoto(file, aspect = 16 / 9, options = {}) {
    const { img } = await loadImageFromFile(file);
    return encodeProcessedCanvasOrImage(img, aspect, options);
  }

  async function encodeThumbnailFromDataUrl(dataUrl) {
    const img = await loadImageFromDataUrl(dataUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const scale = Math.min(1, 480 / Math.max(srcW, srcH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(srcW * scale));
    canvas.height = Math.max(1, Math.round(srcH * scale));
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return (canvas.toDataURL('image/jpeg', 0.72).split(',')[1]) || '';
  }

  /** Optimasi ulang dataUrl foto untuk ekspor Excel/PDF sesuai preset kualitas & batas ukuran tanpa buram (PRD G3+G6+G19) */
  async function reencodeDataUrlForExport(dataUrl, { maxLongSide = 2048, quality = 0.95 } = {}) {
    if (!dataUrl || typeof dataUrl !== 'string') return '';
    // PRD G19: Pada mode 100% Asli (quality >= 0.99), bypass langsung tanpa kompresi ulang (0ms!)
    if (Number(quality) >= 0.99) return dataUrl;
    try {
      const img = await loadImageFromDataUrl(dataUrl);
      const sw = img.naturalWidth || img.width;
      const sh = img.naturalHeight || img.height;
      if (!sw || !sh) return dataUrl;
      const maxDim = Math.max(sw, sh);
      // Jika sudah sesuai batas dan kualitas tinggi (>=0.92), pertahankan dataUrl HD asli tanpa re-kompresi!
      if (maxDim <= maxLongSide && quality >= 0.92 && dataUrl.startsWith('data:image/jpeg')) {
        return dataUrl;
      }
      const scale = Math.min(1, maxLongSide / maxDim);
      const w = Math.max(1, Math.round(sw * scale));
      const h = Math.max(1, Math.round(sh * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      drawSharpResized(ctx, img, 0, 0, sw, sh, 0, 0, w, h);
      const outUrl = c.toDataURL('image/jpeg', Math.max(0.68, Math.min(0.96, Number(quality) || 0.92)));
      c.width = 1; c.height = 1;
      releaseTempCanvases();
      return outUrl;
    } catch (_) {
      return dataUrl;
    }
  }

  /**
   * Port `removeSignatureBackground` dari lib/store.dart:
   * Deteksi warna kertas di tepi, hapus latar belakang putih/abu-abu dengan anti-aliasing halus,
   * gelapkan goresan tinta (*0.85), lalu keluarkan PNG transparan + JPEG putih 480x240.
   */
  async function encodeSignatureFromCanvasOrFile(source) {
    const W = 480;
    const H = 240;
    const work = document.createElement('canvas');
    work.width = W;
    work.height = H;
    const wctx = work.getContext('2d');
    wctx.fillStyle = '#FFFFFF';
    wctx.fillRect(0, 0, W, H);

    if (source instanceof HTMLCanvasElement) {
      wctx.drawImage(source, 0, 0, W, H);
    } else {
      const { img } = await loadImageFromFile(source);
      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      const ratio = Math.min(460 / srcW, 220 / srcH);
      const dw = Math.round(srcW * ratio);
      const dh = Math.round(srcH * ratio);
      const dx = Math.round((W - dw) / 2);
      const dy = Math.round((H - dh) / 2);
      wctx.drawImage(img, dx, dy, dw, dh);
    }

    // Hapus latar kertas ke PNG transparan + bersihkan JPEG putih
    const imgData = wctx.getImageData(0, 0, W, H);
    const d = imgData.data;
    // Sampel warna latar dari 4 sudut
    let bgR = 255, bgG = 255, bgB = 255;
    const sampleCoords = [[2, 2], [W - 3, 2], [2, H - 3], [W - 3, H - 3], [Math.floor(W / 2), 2]];
    let sR = 0, sG = 0, sB = 0;
    for (const [sx, sy] of sampleCoords) {
      const idx = (sy * W + sx) * 4;
      sR += d[idx]; sG += d[idx + 1]; sB += d[idx + 2];
    }
    bgR = sR / sampleCoords.length;
    bgG = sG / sampleCoords.length;
    bgB = sB / sampleCoords.length;
    const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;

    const pngCanvas = document.createElement('canvas');
    pngCanvas.width = W;
    pngCanvas.height = H;
    const pctx = pngCanvas.getContext('2d');
    const pData = pctx.createImageData(W, H);
    const pd = pData.data;

    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const dist = Math.sqrt((r - bgR) ** 2 + (g - bgG) ** 2 + (b - bgB) ** 2);
      const isPaper = (lum > Math.min(238, bgLum - 12) && dist < 42) || lum > 246;
      if (isPaper) {
        pd[i] = 255; pd[i + 1] = 255; pd[i + 2] = 255; pd[i + 3] = 0;
      } else {
        // Transisi anti-aliasing lembut di tepi tinta
        const softEdge = Math.max(0, Math.min(1, (Math.min(242, bgLum - 6) - lum) / 48 + dist / 95));
        const alpha = Math.round(Math.min(1, softEdge) * 255);
        pd[i] = Math.round(r * 0.85);
        pd[i + 1] = Math.round(g * 0.85);
        pd[i + 2] = Math.round(b * 0.85);
        pd[i + 3] = alpha;
      }
    }
    pctx.putImageData(pData, 0, 0);
    const pngDataUrl = pngCanvas.toDataURL('image/png');

    // Komposit hasil bersih ke latar putih murni untuk JPEG sinkron Android
    const jpgCanvas = document.createElement('canvas');
    jpgCanvas.width = W;
    jpgCanvas.height = H;
    const jctx = jpgCanvas.getContext('2d');
    jctx.fillStyle = '#FFFFFF';
    jctx.fillRect(0, 0, W, H);
    jctx.drawImage(pngCanvas, 0, 0);

    const hdDataUrl = jpgCanvas.toDataURL('image/jpeg', 0.92);
    const hdBase64 = hdDataUrl.split(',')[1] || '';
    const thumbBase64 = await encodeThumbnailFromDataUrl(hdDataUrl);
    return { hdDataUrl, pngDataUrl, hdBase64, thumbBase64, byteLength: Math.round((hdBase64.length * 3) / 4) };
  }

  /** Kompres avatar pengguna 360x360 adaptif agar tajam & muat batas sel Google Sheets (<=36KB base64, persis Android). */
  async function encodeAvatarFile(fileOrImg, cropRect = null) {
    const img = (fileOrImg instanceof HTMLImageElement || fileOrImg instanceof HTMLCanvasElement)
      ? fileOrImg
      : (await loadImageFromFile(fileOrImg)).img;
    let size = 360;
    let b64 = '';
    while (size >= 180) {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, size);
      drawCenteredCroppedImage(ctx, img, size, size, cropRect);
      let q = 0.82;
      while (q >= 0.38) {
        b64 = (canvas.toDataURL('image/jpeg', q).split(',')[1]) || '';
        if (b64.length <= 36000) return b64;
        q -= 0.1;
      }
      size -= 60;
    }
    return b64;
  }

  /**
   * PRD G16 + G17: Peningkatan ketajaman & upscale progresif foto lama dari APK Android
   * (bila foto lama benar-benar belum memiliki file asli di Google Drive / RTDB HD):
   * - Upscale progresif multi-tahap (maks 1.6x per tahap agar bebas kotak piksel kasar) hingga `minLongSide`
   * - Unsharp Mask terkalibrasi (menajamkan tepi objek & teks stempel GPS tanpa noise/halo berlebihan)
   * - Encode JPEG kualitas 92%–95% sehingga foto lama tampak jelas & layak baca di preview maupun ekspor.
   */
  async function enhanceLegacyPhotoToHd(dataUrlOrImg, { minLongSide = 1280, maxLongSide = 1600, quality = 0.92, sharpenAmount = 0.42 } = {}) {
    if (!dataUrlOrImg) return '';
    try {
      const img = (dataUrlOrImg instanceof HTMLImageElement || dataUrlOrImg instanceof HTMLCanvasElement)
        ? dataUrlOrImg
        : await loadImageFromDataUrl(dataUrlOrImg);
      const sw = img.naturalWidth || img.width || 0;
      const sh = img.naturalHeight || img.height || 0;
      if (!sw || !sh) return typeof dataUrlOrImg === 'string' ? dataUrlOrImg : '';

      const curLong = Math.max(sw, sh);
      const targetLong = curLong >= minLongSide
        ? Math.min(curLong, maxLongSide)
        : Math.min(maxLongSide, minLongSide);
      const scale = targetLong / curLong;
      const tw = Math.max(1, Math.round(sw * scale));
      const th = Math.max(1, Math.round(sh * scale));

      // Progressive upscale (maks 1.6x per langkah) agar tidak pecah/blocky di WebKit/Chromium
      let curCanvas = document.createElement('canvas');
      curCanvas.width = sw;
      curCanvas.height = sh;
      let cctx = curCanvas.getContext('2d');
      cctx.imageSmoothingEnabled = true;
      cctx.imageSmoothingQuality = 'high';
      cctx.drawImage(img, 0, 0, sw, sh);

      let cw = sw;
      let ch = sh;
      while (cw < tw || ch < th) {
        const nextW = cw < tw ? Math.min(tw, Math.round(cw * 1.55)) : tw;
        const nextH = ch < th ? Math.min(th, Math.round(ch * 1.55)) : th;
        const step = document.createElement('canvas');
        step.width = nextW;
        step.height = nextH;
        const sctx = step.getContext('2d');
        sctx.imageSmoothingEnabled = true;
        sctx.imageSmoothingQuality = 'high';
        sctx.drawImage(curCanvas, 0, 0, cw, ch, 0, 0, nextW, nextH);
        curCanvas.width = 1;
        curCanvas.height = 1;
        curCanvas = step;
        cw = nextW;
        ch = nextH;
      }

      // Terapkan Unsharp Mask 3x3 ringan + penyeimbangan kontras mikro (khusus jika sumber asli resolusi rendah)
      const amt = Math.max(0, Math.min(0.75, Number(sharpenAmount) || 0));
      if (amt > 0.01 && cw <= 1800 && ch <= 1800) {
        const ctx = curCanvas.getContext('2d');
        const imgData = ctx.getImageData(0, 0, cw, ch);
        const src = imgData.data;
        const copy = new Uint8ClampedArray(src);
        const stride = cw * 4;
        for (let y = 1; y < ch - 1; y++) {
          const rowOff = y * stride;
          for (let x = 1; x < cw - 1; x++) {
            const idx = rowOff + x * 4;
            for (let c = 0; c < 3; c++) {
              const p = idx + c;
              const center = copy[p];
              const blur = (
                copy[p - stride - 4] + copy[p - stride] * 2 + copy[p - stride + 4] +
                copy[p - 4] * 2 + center * 4 + copy[p + 4] * 2 +
                copy[p + stride - 4] + copy[p + stride] * 2 + copy[p + stride + 4]
              ) >> 4;
              const diff = center - blur;
              // Threshold kecil (3) agar area langit/dinding polos tidak berbintik (anti-noise)
              if (diff > 3 || diff < -3) {
                const v = center + diff * amt * 1.65;
                src[p] = v < 0 ? 0 : (v > 255 ? 255 : v);
              }
            }
          }
        }
        ctx.putImageData(imgData, 0, 0);
      }

      const outUrl = curCanvas.toDataURL('image/jpeg', Math.max(0.85, Math.min(0.98, Number(quality) || 0.92)));
      curCanvas.width = 1;
      curCanvas.height = 1;
      return outUrl;
    } catch (_) {
      return typeof dataUrlOrImg === 'string' ? dataUrlOrImg : '';
    }
  }

  /**
   * PRD G8 + G17: Hasilkan DUA versi foto profil sekaligus:
   * - thumbBase64: 360x360 (<=36KB) kompatibel penuh Google Sheets & Android
   * - hdDataUrl / hdBase64: hingga 1440x1440 JPEG kualitas 95% (q=0.95) tajam untuk pratinjau penuh & ekspor!
   */
  async function encodeAvatarWithHd(fileOrImg, cropRect = null, { preserveDataUrl = '' } = {}) {
    const img = (fileOrImg instanceof HTMLImageElement || fileOrImg instanceof HTMLCanvasElement)
      ? fileOrImg
      : (await loadImageFromFile(fileOrImg)).img;
    const rawW = img.naturalWidth || img.width || 1080;
    const rawH = img.naturalHeight || img.height || 1080;
    const minSide = Math.min(rawW, rawH);
    const hdSize = Math.min(1440, Math.max(minSide, 1080));

    let hdDataUrl = '';
    if (preserveDataUrl && typeof preserveDataUrl === 'string' && preserveDataUrl.startsWith('data:image/jpeg') && rawW === rawH && rawW >= 720 && !cropRect) {
      // Single-pass anti double-compression: langsung pakai hasil crop 95% dari modal crop!
      hdDataUrl = preserveDataUrl;
    } else {
      const hdCanvas = document.createElement('canvas');
      hdCanvas.width = hdSize;
      hdCanvas.height = hdSize;
      const hctx = hdCanvas.getContext('2d');
      hctx.imageSmoothingEnabled = true;
      hctx.imageSmoothingQuality = 'high';
      hctx.fillStyle = '#FFFFFF';
      hctx.fillRect(0, 0, hdSize, hdSize);
      drawCenteredCroppedImage(hctx, img, hdSize, hdSize, cropRect);
      hdDataUrl = hdCanvas.toDataURL('image/jpeg', 0.95);
      hdCanvas.width = 1;
      hdCanvas.height = 1;
      releaseTempCanvases();
    }
    const hdBase64 = hdDataUrl.split(',')[1] || '';
    const thumbBase64 = await encodeAvatarFile(img, cropRect);
    return { width: hdSize, height: hdSize, hdDataUrl, hdBase64, thumbBase64 };
  }

  global.SitePhoto = {
    getCurrentGpsPosition,
    getCachedGpsPosition,
    reverseGeocodeAddress,
    fetchSatelliteMapTile,
    parseGpsAddress,
    formatGpsMapTimestamp,
    formatStampDateTime,
    latLngToTile,
    computeStampMetrics,
    drawGpsMapStamp,
    drawCenteredCroppedImage,
    drawRotatedCroppedSource,
    loadImageFromFile,
    loadImageFromDataUrl,
    validateImageFileOnly,
    reencodeDataUrlForExport,
    enhanceLegacyPhotoToHd,
    encodeProcessedCanvasOrImage,
    encodeProcessedSlotPhoto,
    encodeThumbnailFromDataUrl,
    encodeSignatureFromCanvasOrFile,
    encodeAvatarFile,
    encodeAvatarWithHd,
    releaseTempCanvases,
  };
})(window);
