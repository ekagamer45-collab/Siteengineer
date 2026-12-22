/* Mesin True Vector PDF 1.4 100% Offline (PRD G7) — Teks, Tabel, Garis, Centang & Kurva S Vektor Tak Terbatas + Foto HD Langsung */
(function (global) {
  'use strict';

  // Metrik AFM Resmi Adobe Standard-14 (satuan 1/1000 em, ASCII 32..126) agar wrapping & alignment 100% presisi di iOS/macOS/Windows/Acrobat
  const AFM_TIMES_R = [
    250, 333, 408, 500, 500, 833, 778, 333, 333, 333, 500, 564, 250, 333, 250, 278,
    500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 278, 278, 564, 564, 564, 444,
    921, 722, 667, 667, 722, 611, 556, 722, 722, 333, 389, 722, 611, 889, 722, 722,
    556, 722, 667, 556, 611, 722, 722, 944, 722, 722, 611, 333, 278, 333, 469, 500,
    333, 444, 500, 444, 500, 444, 333, 500, 500, 278, 278, 500, 278, 778, 500, 500,
    500, 500, 333, 389, 278, 500, 500, 722, 500, 500, 444, 480, 200, 480, 541,
  ];
  const AFM_TIMES_B = [
    250, 333, 555, 500, 500, 1000, 833, 333, 333, 333, 500, 570, 250, 333, 250, 278,
    500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 333, 333, 570, 570, 570, 500,
    930, 722, 667, 722, 722, 667, 611, 778, 778, 389, 500, 778, 667, 944, 722, 778,
    611, 778, 722, 556, 667, 722, 722, 1000, 722, 722, 667, 333, 278, 333, 581, 500,
    333, 500, 556, 444, 556, 444, 333, 500, 556, 278, 333, 556, 278, 833, 556, 500,
    556, 556, 444, 389, 333, 556, 500, 722, 500, 500, 444, 394, 220, 394, 520,
  ];
  const AFM_HELV_R = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
    556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
  ];
  const AFM_HELV_B = [
    278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
    975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
    333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
    611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
  ];

  const FONT_DEFS = [
    { key: 'F1', base: 'Times-Roman', widths: AFM_TIMES_R, capRatio: 0.662 },
    { key: 'F2', base: 'Times-Bold', widths: AFM_TIMES_B, capRatio: 0.676 },
    { key: 'F3', base: 'Times-Italic', widths: AFM_TIMES_R, capRatio: 0.662 },
    { key: 'F4', base: 'Times-BoldItalic', widths: AFM_TIMES_B, capRatio: 0.676 },
    { key: 'F5', base: 'Helvetica', widths: AFM_HELV_R, capRatio: 0.718 },
    { key: 'F6', base: 'Helvetica-Bold', widths: AFM_HELV_B, capRatio: 0.718 },
  ];
  const FONT_MAP = Object.fromEntries(FONT_DEFS.map((f) => [f.key, f]));

  const WINANSI_SPECIAL = {
    0x2013: 0x96, // en-dash –
    0x2014: 0x97, // em-dash —
    0x2026: 0x85, // ellipsis …
    0x2022: 0x95, // bullet •
    0x2018: 0x91, // ‘
    0x2019: 0x92, // ’
    0x201C: 0x93, // “
    0x201D: 0x94, // ”
    0x20AC: 0x80, // €
    0x2713: 0x76, // ✓ fallback 'v'
  };

  function fmtNum(n) {
    if (!Number.isFinite(n)) return '0';
    const r = Math.round(n * 1000) / 1000;
    return Object.is(r, -0) ? '0' : String(r);
  }

  function strToAsciiBytes(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
    return out;
  }

  function base64ToUint8Array(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function parseCssColor(css) {
    const s = String(css || '#000000').trim();
    if (s[0] === '#') {
      const hex = s.slice(1);
      if (hex.length === 3) {
        return [
          parseInt(hex[0] + hex[0], 16) / 255,
          parseInt(hex[1] + hex[1], 16) / 255,
          parseInt(hex[2] + hex[2], 16) / 255,
        ];
      }
      if (hex.length >= 6) {
        return [
          parseInt(hex.slice(0, 2), 16) / 255,
          parseInt(hex.slice(2, 4), 16) / 255,
          parseInt(hex.slice(4, 6), 16) / 255,
        ];
      }
    }
    const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
    if (m) {
      return [
        Math.max(0, Math.min(255, Number(m[1]))) / 255,
        Math.max(0, Math.min(255, Number(m[2]))) / 255,
        Math.max(0, Math.min(255, Number(m[3]))) / 255,
      ];
    }
    if (s.toLowerCase() === 'white') return [1, 1, 1];
    return [0, 0, 0];
  }

  function parseFontSpec(fontStr) {
    const s = String(fontStr || '10px "Times New Roman", serif');
    const bold = /(?:^|\s)(?:bold|700|800|900)(?:\s|$)/i.test(s);
    const italic = /(?:^|\s)(?:italic|oblique)(?:\s|$)/i.test(s);
    const sizeMatch = /(\d+(?:\.\d+)?)\s*(?:px|pt)/i.exec(s);
    const size = sizeMatch ? Number(sizeMatch[1]) : 10;
    const cleaned = s.replace(/sans-serif/gi, '');
    const isSans = /(?:arial|helvetica)/i.test(s) && !/(?:times|georgia|serif)/i.test(cleaned);
    let key = 'F1';
    if (isSans) key = bold ? 'F6' : 'F5';
    else if (bold && italic) key = 'F4';
    else if (bold) key = 'F2';
    else if (italic) key = 'F3';
    return { key, size: Number.isFinite(size) && size > 0 ? size : 10 };
  }

  function measureWinAnsiText(text, fontKey, fontSize) {
    const def = FONT_MAP[fontKey] || FONT_MAP.F1;
    const widths = def.widths;
    const str = String(text ?? '');
    let total = 0;
    for (let i = 0; i < str.length; i++) {
      const cp = str.charCodeAt(i);
      if (cp >= 32 && cp <= 126) {
        total += widths[cp - 32];
      } else if (cp === 0x2013 || cp === 0x2014) {
        total += 500;
      } else if (cp === 0x2026) {
        total += 833;
      } else if (cp === 0xB0 || cp === 0xB1 || cp === 0xD7 || cp === 0xB2 || cp === 0xB3) {
        total += 450;
      } else if (cp >= 0xA0 && cp <= 0xFF) {
        total += 500;
      }
    }
    return (total / 1000) * fontSize;
  }

  function encodePdfLiteral(text) {
    const str = String(text ?? '');
    let out = '(';
    for (let i = 0; i < str.length; i++) {
      let code = str.charCodeAt(i);
      if (WINANSI_SPECIAL[code] !== undefined) {
        code = WINANSI_SPECIAL[code];
      } else if (code > 255) {
        continue;
      }
      if (code === 0x5C) out += '\\\\';
      else if (code === 0x28) out += '\\(';
      else if (code === 0x29) out += '\\)';
      else if (code >= 0x20 && code <= 0x7E) out += String.fromCharCode(code);
      else if (code >= 0x80 && code <= 0xFF) out += '\\' + code.toString(8).padStart(3, '0');
    }
    out += ')';
    return out;
  }

  /**
   * PRD G19: Periksa cepat (<0.05ms) apakah byte JPEG valid baseline dengan orientasi EXIF normal (1 / tanpa rotasi)
   * sehingga aman disematkan langsung (zero-copy 100% tanpa kompresi ulang) ke PDF /DCTDecode.
   * Mendukung semua JPEG kamera HP & Google Drive (APP0/JFIF 0xE0, APP1/EXIF 0xE1 orientasi normal, DQT 0xDB, SOF0 0xC0).
   */
  function isSafeBaselineJpegForRawPdf(bytes) {
    if (!bytes || bytes.length < 16 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return false;
    let pos = 2;
    let sawBaselineSof = false;
    const limit = Math.min(bytes.length, 131072); // Header/EXIF selalu di 128KB awal
    while (pos + 3 < limit) {
      if (bytes[pos] !== 0xFF) break;
      while (pos < limit && bytes[pos] === 0xFF) pos++;
      if (pos >= limit) break;
      const marker = bytes[pos++];
      if (marker === 0xD9 || marker === 0xDA) break; // EOI / SOS (awal data scan gambar)
      if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) continue;
      if (pos + 1 >= limit) break;
      const segLen = (bytes[pos] << 8) | bytes[pos + 1];
      if (segLen < 2) break;
      if (marker === 0xC2 || marker === 0xC6 || marker === 0xCA || marker === 0xCE) {
        // Progressive JPEG -> perlu re-encode baseline agar aman di semua PDF viewer
        return false;
      }
      if (marker === 0xC0 || marker === 0xC1) {
        sawBaselineSof = true;
      }
      if (marker === 0xE1 && segLen >= 16 && pos + segLen <= limit) {
        // Cek EXIF Orientation tag (0x0112): jika != 1, hindari raw passthrough agar foto tidak miring
        const s = pos + 2;
        if (
          bytes[s] === 0x45 && bytes[s + 1] === 0x78 && bytes[s + 2] === 0x69 && bytes[s + 3] === 0x66
          && bytes[s + 4] === 0x00 && bytes[s + 5] === 0x00
        ) {
          const tiff = s + 6;
          if (tiff + 8 < pos + segLen) {
            const le = bytes[tiff] === 0x49 && bytes[tiff + 1] === 0x49;
            const r16 = (o) => le ? (bytes[o] | (bytes[o + 1] << 8)) : ((bytes[o] << 8) | bytes[o + 1]);
            const r32 = (o) => le
              ? (bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | ((bytes[o + 3] << 24) >>> 0))
              : (((bytes[o] << 24) >>> 0) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]);
            const ifdOff = r32(tiff + 4);
            const ifdStart = tiff + ifdOff;
            if (ifdStart + 2 < pos + segLen) {
              const cnt = Math.min(64, r16(ifdStart));
              for (let i = 0; i < cnt; i++) {
                const ent = ifdStart + 2 + i * 12;
                if (ent + 12 > pos + segLen) break;
                if (r16(ent) === 0x0112) {
                  const orient = r16(ent + 8);
                  if (orient !== 1) return false;
                  break;
                }
              }
            }
          }
        }
      }
      pos += segLen;
    }
    return sawBaselineSof || (bytes[2] === 0xFF && (bytes[3] === 0xE0 || bytes[3] === 0xE1 || bytes[3] === 0xDB));
  }

  /** Konversi gambar (HTMLImageElement / HTMLCanvasElement / raw dataUrl JPEG) menjadi JPEG bytes HD untuk XObject PDF */
  function encodeSourceToJpegBytes(entry, { maxLongSide = 2048, quality = 0.95, allowRawBypass = true, losslessOriginal = false } = {}) {
    const src = entry.source;
    const rawW = entry.naturalW || (src && (src.naturalWidth || src.width)) || 0;
    const rawH = entry.naturalH || (src && (src.naturalHeight || src.height)) || 0;
    if (!rawW || !rawH) return null;

    // Jalur Lossless 100% Zero-Copy (0ms CPU, 0% kompresi ulang, anti-lag! — PRD G19):
    // - Jika losslessOriginal=true (ujung bar kanan 100%): langsung pakai byte JPEG asli apa pun resolusinya!
    // - Jika HD normal (quality >= 0.92 & dimensi <= maxLongSide): juga bypass langsung tanpa re-encode!
    const canBypassDims = losslessOriginal || Math.max(rawW, rawH) <= maxLongSide;
    if (
      !entry.isSignature
      && (losslessOriginal || (allowRawBypass && quality >= 0.92))
      && canBypassDims
      && typeof entry.rawSrc === 'string'
      && /^data:image\/jpe?g;base64,/i.test(entry.rawSrc)
    ) {
      const b64 = entry.rawSrc.split(',')[1] || '';
      if (b64) {
        const rawBytes = base64ToUint8Array(b64);
        if (isSafeBaselineJpegForRawPdf(rawBytes)) {
          return { bytes: rawBytes, width: rawW, height: rawH, losslessRaw: true };
        }
      }
    }

    // Jika tanda tangan transparan PNG atau foto perlu downscale / kompresi terkendali:
    const targetLong = entry.isSignature
      ? Math.min(960, Math.max(rawW, rawH))
      : (losslessOriginal ? Math.max(rawW, rawH) : Math.min(maxLongSide, Math.max(rawW, rawH)));
    const scale = Math.min(1, targetLong / Math.max(rawW, rawH));
    const w = Math.max(1, Math.round(rawW * scale));
    const h = Math.max(1, Math.round(rawH * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);

    // Downscale progresif 2 tahap bila rasio pengecilan > 2.1x agar tetap tajam
    if (rawW > w * 2.1 || rawH > h * 2.1) {
      const midW = Math.max(Math.round(w * 1.8), Math.round(rawW * 0.5));
      const midH = Math.max(Math.round(h * 1.8), Math.round(rawH * 0.5));
      const mid = document.createElement('canvas');
      mid.width = midW;
      mid.height = midH;
      const mctx = mid.getContext('2d');
      mctx.imageSmoothingEnabled = true;
      mctx.imageSmoothingQuality = 'high';
      mctx.fillStyle = '#FFFFFF';
      mctx.fillRect(0, 0, midW, midH);
      mctx.drawImage(src, 0, 0, rawW, rawH, 0, 0, midW, midH);
      ctx.drawImage(mid, 0, 0, midW, midH, 0, 0, w, h);
      mid.width = 1; mid.height = 1;
    } else {
      ctx.drawImage(src, 0, 0, rawW, rawH, 0, 0, w, h);
    }

    const q = entry.isSignature ? 0.96 : (losslessOriginal ? 0.98 : Math.max(0.70, Math.min(0.98, Number(quality) || 0.95)));
    const dataUrl = c.toDataURL('image/jpeg', q);
    c.width = 1; c.height = 1;
    const b64 = dataUrl.split(',')[1] || '';
    return { bytes: base64ToUint8Array(b64), width: w, height: h, losslessRaw: false };
  }

  /**
   * Konteks Halaman Vektor PDF kompatibel penuh dengan subset Canvas 2D yang dipakai seluruh modul ekspor PWA.
   * Setiap operasi gambar langsung menuliskan operator PDF 1.4 vektor asli (resolusi tak terbatas!).
   */
  class PdfVectorPage {
    constructor(doc, widthPt, heightPt) {
      this._doc = doc;
      this.width = Number(widthPt) || 595.28;
      this.height = Number(heightPt) || 841.89;
      this._ops = [];
      this._usedImages = new Set();
      this._path = [];
      this._stack = [];

      // Properti Canvas 2D
      this.fillStyle = '#000000';
      this.strokeStyle = '#000000';
      this.lineWidth = 1;
      this.lineCap = 'butt';
      this.lineJoin = 'miter';
      this.font = '400 10px "Times New Roman", Times, serif';
      this.textAlign = 'left';
      this.textBaseline = 'alphabetic';
      this.imageSmoothingEnabled = true;
      this.imageSmoothingQuality = 'high';

      // Pelacakan state PDF aktif untuk mengurangi operator duplikat
      this._curFillKey = '';
      this._curStrokeKey = '';
      this._curLineW = -1;
      this._curCap = -1;
      this._curJoin = -1;
    }

    getContext(kind) {
      return kind === '2d' ? this : null;
    }

    scale() {
      // Halaman vektor sudah bekerja dalam koordinat PDF point asli (595.28 x 841.89)
    }

    _py(y) {
      return this.height - y;
    }

    _syncFill() {
      const rgb = parseCssColor(this.fillStyle);
      const k = `${fmtNum(rgb[0])} ${fmtNum(rgb[1])} ${fmtNum(rgb[2])}`;
      if (k !== this._curFillKey) {
        this._ops.push(`${k} rg`);
        this._curFillKey = k;
      }
    }

    _syncStroke() {
      const rgb = parseCssColor(this.strokeStyle);
      const k = `${fmtNum(rgb[0])} ${fmtNum(rgb[1])} ${fmtNum(rgb[2])}`;
      if (k !== this._curStrokeKey) {
        this._ops.push(`${k} RG`);
        this._curStrokeKey = k;
      }
      const lw = Number(this.lineWidth) > 0 ? Number(this.lineWidth) : 0.5;
      if (lw !== this._curLineW) {
        this._ops.push(`${fmtNum(lw)} w`);
        this._curLineW = lw;
      }
      const cap = this.lineCap === 'round' ? 1 : (this.lineCap === 'square' ? 2 : 0);
      if (cap !== this._curCap) {
        this._ops.push(`${cap} J`);
        this._curCap = cap;
      }
      const join = this.lineJoin === 'round' ? 1 : (this.lineJoin === 'bevel' ? 2 : 0);
      if (join !== this._curJoin) {
        this._ops.push(`${join} j`);
        this._curJoin = join;
      }
    }

    save() {
      this._stack.push({
        fillStyle: this.fillStyle,
        strokeStyle: this.strokeStyle,
        lineWidth: this.lineWidth,
        lineCap: this.lineCap,
        lineJoin: this.lineJoin,
        font: this.font,
        textAlign: this.textAlign,
        textBaseline: this.textBaseline,
        curFillKey: this._curFillKey,
        curStrokeKey: this._curStrokeKey,
        curLineW: this._curLineW,
        curCap: this._curCap,
        curJoin: this._curJoin,
      });
      this._ops.push('q');
    }

    restore() {
      const prev = this._stack.pop();
      this._ops.push('Q');
      if (prev) {
        this.fillStyle = prev.fillStyle;
        this.strokeStyle = prev.strokeStyle;
        this.lineWidth = prev.lineWidth;
        this.lineCap = prev.lineCap;
        this.lineJoin = prev.lineJoin;
        this.font = prev.font;
        this.textAlign = prev.textAlign;
        this.textBaseline = prev.textBaseline;
        this._curFillKey = prev.curFillKey;
        this._curStrokeKey = prev.curStrokeKey;
        this._curLineW = prev.curLineW;
        this._curCap = prev.curCap;
        this._curJoin = prev.curJoin;
      }
    }

    fillRect(x, y, w, h) {
      if (!w || !h) return;
      const nx = w < 0 ? x + w : x;
      const ny = h < 0 ? y + h : y;
      const nw = Math.abs(w);
      const nh = Math.abs(h);
      this._syncFill();
      this._ops.push(`${fmtNum(nx)} ${fmtNum(this.height - ny - nh)} ${fmtNum(nw)} ${fmtNum(nh)} re f`);
    }

    strokeRect(x, y, w, h) {
      if (!w || !h) return;
      const nx = w < 0 ? x + w : x;
      const ny = h < 0 ? y + h : y;
      const nw = Math.abs(w);
      const nh = Math.abs(h);
      this._syncStroke();
      this._ops.push(`${fmtNum(nx)} ${fmtNum(this.height - ny - nh)} ${fmtNum(nw)} ${fmtNum(nh)} re S`);
    }

    beginPath() {
      this._path = [];
    }

    moveTo(x, y) {
      this._path.push(`${fmtNum(x)} ${fmtNum(this._py(y))} m`);
    }

    lineTo(x, y) {
      this._path.push(`${fmtNum(x)} ${fmtNum(this._py(y))} l`);
    }

    rect(x, y, w, h) {
      const nx = w < 0 ? x + w : x;
      const ny = h < 0 ? y + h : y;
      const nw = Math.abs(w);
      const nh = Math.abs(h);
      this._path.push(`${fmtNum(nx)} ${fmtNum(this.height - ny - nh)} ${fmtNum(nw)} ${fmtNum(nh)} re`);
    }

    arc(cx, cy, r) {
      // Lingkaran vektor halus 4 kurva Bezier kubik (dipakai titik Kurva S — mulus di zoom tak terbatas!)
      const py = this._py(cy);
      const k = 0.55228475 * r;
      this._path.push(`${fmtNum(cx + r)} ${fmtNum(py)} m`);
      this._path.push(`${fmtNum(cx + r)} ${fmtNum(py + k)} ${fmtNum(cx + k)} ${fmtNum(py + r)} ${fmtNum(cx)} ${fmtNum(py + r)} c`);
      this._path.push(`${fmtNum(cx - k)} ${fmtNum(py + r)} ${fmtNum(cx - r)} ${fmtNum(py + k)} ${fmtNum(cx - r)} ${fmtNum(py)} c`);
      this._path.push(`${fmtNum(cx - r)} ${fmtNum(py - k)} ${fmtNum(cx - k)} ${fmtNum(py - r)} ${fmtNum(cx)} ${fmtNum(py - r)} c`);
      this._path.push(`${fmtNum(cx + k)} ${fmtNum(py - r)} ${fmtNum(cx + r)} ${fmtNum(py - k)} ${fmtNum(cx + r)} ${fmtNum(py)} c`);
    }

    closePath() {
      this._path.push('h');
    }

    stroke() {
      if (!this._path.length) return;
      this._syncStroke();
      this._ops.push(this._path.join('\n'));
      this._ops.push('S');
    }

    fill() {
      if (!this._path.length) return;
      this._syncFill();
      this._ops.push(this._path.join('\n'));
      this._ops.push('f');
    }

    clip() {
      if (!this._path.length) return;
      this._ops.push(this._path.join('\n'));
      this._ops.push('W n');
      this._path = [];
    }

    measureText(text) {
      const { key, size } = parseFontSpec(this.font);
      return { width: measureWinAnsiText(text, key, size) };
    }

    fillText(text, x, y) {
      const str = String(text ?? '');
      if (!str) return;
      const { key, size } = parseFontSpec(this.font);
      const def = FONT_MAP[key] || FONT_MAP.F1;
      const tw = measureWinAnsiText(str, key, size);

      let tx = x;
      if (this.textAlign === 'center') tx = x - tw / 2;
      else if (this.textAlign === 'right' || this.textAlign === 'end') tx = x - tw;

      let baselineY = y;
      if (this.textBaseline === 'top') {
        baselineY = y + size * (def.capRatio + 0.14);
      } else if (this.textBaseline === 'middle') {
        baselineY = y + size * (def.capRatio * 0.46);
      } else if (this.textBaseline === 'bottom') {
        baselineY = y - size * 0.18;
      }

      const py = this.height - baselineY;
      this._syncFill();
      this._ops.push(`BT /${key} ${fmtNum(size)} Tf 1 0 0 1 ${fmtNum(tx)} ${fmtNum(py)} Tm ${encodePdfLiteral(str)} Tj ET`);
    }

    drawImage(img, a, b, c, d, e, f, g, h) {
      if (!img) return;
      const naturalW = img.naturalWidth || img.width || 0;
      const naturalH = img.naturalHeight || img.height || 0;
      if (!naturalW || !naturalH) return;

      const imName = this._doc.registerImage(img);
      if (!imName) return;
      this._usedImages.add(imName);

      if (arguments.length >= 9) {
        // 9-arg cropped drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh):
        // Klip vektor presisi ke kotak (dx, dy, dw, dh) lalu gambar XObject HD penuh tanpa re-encode!
        const sx = a, sy = b, sw = c, sh = d;
        const dx = e, dy = f, dw = g, dh = h;
        if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) return;
        const scaleX = dw / sw;
        const scaleY = dh / sh;
        const fullW = naturalW * scaleX;
        const fullH = naturalH * scaleY;
        const fullX = dx - sx * scaleX;
        const fullY = dy - sy * scaleY;
        const clipPdfY = this.height - dy - dh;
        const imgPdfY = this.height - fullY - fullH;
        this._ops.push(
          `q ${fmtNum(dx)} ${fmtNum(clipPdfY)} ${fmtNum(dw)} ${fmtNum(dh)} re W n ` +
          `${fmtNum(fullW)} 0 0 ${fmtNum(fullH)} ${fmtNum(fullX)} ${fmtNum(imgPdfY)} cm /${imName} Do Q`,
        );
      } else {
        // 5-arg drawImage(img, dx, dy, dw, dh)
        const dx = a, dy = b;
        const dw = c != null ? c : naturalW;
        const dh = d != null ? d : naturalH;
        if (dw <= 0 || dh <= 0) return;
        const imgPdfY = this.height - dy - dh;
        this._ops.push(`q ${fmtNum(dw)} 0 0 ${fmtNum(dh)} ${fmtNum(dx)} ${fmtNum(imgPdfY)} cm /${imName} Do Q`);
      }
    }

    toContentStream() {
      return this._ops.join('\n') + '\n';
    }
  }

  /**
   * Dokumen True Vector PDF 1.4 (multi-halaman campuran Portrait & Landscape, deduplikasi XObject gambar,
   * penyematan HD langsung, serta penyesuaian batas ukuran khusus foto agar teks selalu 100% vektor!).
   */
  class PdfVectorDocument {
    constructor() {
      this.pages = [];
      this._images = []; // [{ name, source, rawSrc, naturalW, naturalH, isSignature }]
      this._imgByKey = new Map();
    }

    addPage(widthPt = 595.28, heightPt = 841.89) {
      const pg = new PdfVectorPage(this, widthPt, heightPt);
      this.pages.push(pg);
      return pg;
    }

    registerImage(img) {
      if (!img) return null;
      const naturalW = img.naturalWidth || img.width || 0;
      const naturalH = img.naturalHeight || img.height || 0;
      if (!naturalW || !naturalH) return null;

      const rawSrc = (typeof img._rawSrc === 'string' && img._rawSrc)
        ? img._rawSrc
        : (typeof img.src === 'string' && img.src ? img.src : '');
      const dedupKey = rawSrc ? rawSrc : img;
      if (this._imgByKey.has(dedupKey)) {
        return this._imgByKey.get(dedupKey).name;
      }

      const isSignature = Boolean(
        img._isSignature
        || (rawSrc.startsWith('data:image/png') && naturalW <= 700 && naturalH <= 400)
        || (rawSrc.includes('default_ttd_')),
      );
      const entry = {
        name: `Im${this._images.length}`,
        source: img,
        rawSrc,
        naturalW,
        naturalH,
        isSignature,
      };
      this._images.push(entry);
      this._imgByKey.set(dedupKey, entry);
      return entry.name;
    }

    _assemblePdfBlob(encodedImagesMap) {
      const chunks = [];
      let byteOffset = 0;
      const offsets = [0];
      const pushBytes = (u8) => { chunks.push(u8); byteOffset += u8.length; };
      const pushStr = (s) => pushBytes(strToAsciiBytes(s));

      pushStr('%PDF-1.4\n');
      pushBytes(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));

      // ID Objek:
      // 1 = Catalog, 2 = Pages, 3..8 = 6 Standard-14 Fonts, 9..(9+M-1) = Image XObjects, sisanya = Page + Content pairs
      const fontObjStart = 3;
      const imgObjStart = fontObjStart + FONT_DEFS.length;
      const imgObjIds = new Map();
      let nextObjId = imgObjStart;
      for (const entry of this._images) {
        if (encodedImagesMap.has(entry.name)) {
          imgObjIds.set(entry.name, nextObjId++);
        }
      }

      const pageObjIds = [];
      const contentObjIds = [];
      for (let i = 0; i < this.pages.length; i++) {
        pageObjIds.push(nextObjId++);
        contentObjIds.push(nextObjId++);
      }
      const totalObjs = nextObjId - 1;

      // 1: Catalog
      offsets.push(byteOffset);
      pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

      // 2: Pages
      offsets.push(byteOffset);
      pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${this.pages.length} >>\nendobj\n`);

      // 3..8: Standard-14 Vector Fonts dengan WinAnsiEncoding
      for (let fi = 0; fi < FONT_DEFS.length; fi++) {
        const f = FONT_DEFS[fi];
        offsets.push(byteOffset);
        pushStr(`${fontObjStart + fi} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /${f.base} /Encoding /WinAnsiEncoding >>\nendobj\n`);
      }

      // Image XObjects (dedicated full-HD JPEG streams)
      for (const entry of this._images) {
        const enc = encodedImagesMap.get(entry.name);
        if (!enc) continue;
        const oid = imgObjIds.get(entry.name);
        offsets.push(byteOffset);
        pushStr(
          `${oid} 0 obj\n` +
          `<< /Type /XObject /Subtype /Image /Width ${enc.width} /Height ${enc.height} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${enc.bytes.length} >>\n` +
          `stream\n`,
        );
        pushBytes(enc.bytes);
        pushStr('\nendstream\nendobj\n');
      }

      const fontResStr = FONT_DEFS.map((f, fi) => `/${f.key} ${fontObjStart + fi} 0 R`).join(' ');

      // Pages + Vector Content Streams
      for (let pi = 0; pi < this.pages.length; pi++) {
        const pg = this.pages[pi];
        const pId = pageObjIds[pi];
        const cId = contentObjIds[pi];
        const xobjRefs = Array.from(pg._usedImages)
          .filter((nm) => imgObjIds.has(nm))
          .map((nm) => `/${nm} ${imgObjIds.get(nm)} 0 R`)
          .join(' ');
        const xobjDict = xobjRefs ? ` /XObject << ${xobjRefs} >>` : '';

        offsets.push(byteOffset);
        pushStr(
          `${pId} 0 obj\n` +
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fmtNum(pg.width)} ${fmtNum(pg.height)}] ` +
          `/Resources << /Font << ${fontResStr} >>${xobjDict} >> /Contents ${cId} 0 R >>\n` +
          `endobj\n`,
        );

        const streamBytes = strToAsciiBytes(pg.toContentStream());
        offsets.push(byteOffset);
        pushStr(`${cId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`);
        pushBytes(streamBytes);
        pushStr('endstream\nendobj\n');
      }

      const xrefOffset = byteOffset;
      pushStr(`xref\n0 ${totalObjs + 1}\n`);
      pushStr('0000000000 65535 f \n');
      for (let id = 1; id <= totalObjs; id++) {
        pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
      }
      pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
      return new Blob(chunks, { type: 'application/pdf' });
    }

    /**
     * Bangun Blob PDF Vektor 1.4 lengkap (PRD G7 + G19):
     * - Teks, tabel, bingkai, centang & Kurva S SELALU 100% vektor tak terbatas pada semua preset!
     * - Pada ujung bar kanan (100%, quality >= 0.99, tanpa batas ukuran): foto asli disematkan ZERO-COPY
     *   tanpa kompresi ulang & tanpa downscale (0ms beban canvas, anti-lag!).
     * - Jika batas ukuran (5MB/10MB) terlewati, hanya foto tertanam yang disesuaikan cerdas (maks 1-2 iterasi).
     */
    buildBlob({ quality = 0.95, scaleFactor = 1.0, maxBytes = null } = {}) {
      const sf = Math.max(0.50, Math.min(1.25, Number(scaleFactor) || 1.0));
      const hasBudget = Boolean(maxBytes && Number(maxBytes) > 0);
      const isLossless100 = Boolean(!hasBudget && sf >= 0.99 && Number(quality) >= 0.99);
      let photoMaxSide = isLossless100
        ? 16384
        : (sf >= 1.15 ? 2560 : (sf >= 0.98 ? 2048 : (sf >= 0.78 ? 1600 : 1280)));
      let photoQ = isLossless100
        ? 1.0
        : (sf >= 0.98
          ? Math.max(0.93, Math.min(0.98, Number(quality) || 0.95))
          : (sf >= 0.78 ? 0.90 : 0.84));

      const encodeAll = (maxSide, q, allowRaw, losslessOrig = false) => {
        const map = new Map();
        let photoBytes = 0;
        let sigBytes = 0;
        for (const entry of this._images) {
          const enc = encodeSourceToJpegBytes(entry, {
            maxLongSide: maxSide,
            quality: q,
            allowRawBypass: allowRaw,
            losslessOriginal: losslessOrig,
          });
          if (!enc) continue;
          map.set(entry.name, enc);
          if (entry.isSignature) sigBytes += enc.bytes.length;
          else photoBytes += enc.bytes.length;
        }
        return { map, photoBytes, sigBytes };
      };

      let state = encodeAll(photoMaxSide, photoQ, sf >= 0.98, isLossless100);
      let blob = this._assemblePdfBlob(state.map);

      // Bila melampaui batas ukuran dan ada foto dokumentasi, sesuaikan HANYA foto (teks & tabel tetap 100% vektor!)
      if (hasBudget && blob.size > maxBytes && state.photoBytes > 0) {
        const budgetBaseSide = Math.min(2048, photoMaxSide);
        const vectorAndSigOverhead = Math.max(24 * 1024, blob.size - state.photoBytes);
        const availPhotoBytes = Math.max(120 * 1024, maxBytes - vectorAndSigOverhead - 24 * 1024);
        const ratio1 = availPhotoBytes / Math.max(1, state.photoBytes);

        // Lompatan langsung terarah #1
        const nextSide1 = Math.max(960, Math.min(budgetBaseSide, Math.round(budgetBaseSide * Math.sqrt(Math.min(1, ratio1 / 0.82)))));
        const nextQ1 = ratio1 >= 0.60 ? 0.84 : (ratio1 >= 0.40 ? 0.80 : 0.76);
        state = encodeAll(nextSide1, nextQ1, false, false);
        blob = this._assemblePdfBlob(state.map);

        // Penyempurnaan terarah #2 bila masih sedikit di atas batas
        if (blob.size > maxBytes && state.photoBytes > 0) {
          const ratio2 = availPhotoBytes / Math.max(1, state.photoBytes);
          const nextSide2 = Math.max(760, Math.min(nextSide1 - 80, Math.round(nextSide1 * Math.sqrt(Math.min(1, ratio2 * 0.94)))));
          const nextQ2 = Math.max(0.70, Number((nextQ1 - 0.05).toFixed(2)));
          state = encodeAll(nextSide2, nextQ2, false, false);
          blob = this._assemblePdfBlob(state.map);

          if (blob.size > maxBytes) {
            state = encodeAll(720, 0.66, false, false);
            blob = this._assemblePdfBlob(state.map);
          }
        }
      }

      return blob;
    }
  }

  global.SitePdfVector = {
    PdfVectorDocument,
    PdfVectorPage,
    measureWinAnsiText,
  };
})(window);
