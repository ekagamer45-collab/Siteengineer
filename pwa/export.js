/* Modul Ekspor Laporan Asli (.pdf Binary A4 + .xls Excel + iOS Share Sheet + In-Page Print) — Semua Modul + TTD + Admin */
(function (global) {
  'use strict';

  const A4_W = 1240;
  const A4_H = 1754;
  const MARGIN = 56;
  const CONTENT_W = A4_W - MARGIN * 2;
  const BOTTOM_LIMIT = A4_H - 64;

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeFilename(base) {
    return String(base || 'Laporan').replace(/[^\w.-]+/g, '_').replace(/_+/g, '_');
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 2500);
  }

  function base64ToUint8Array(b64) {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      arr[i] = bin.charCodeAt(i);
    }
    return arr;
  }

  function strToBytes(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
      out[i] = str.charCodeAt(i) & 0xff;
    }
    return out;
  }

  /**
   * Bangun file PDF 1.4 biner asli dari daftar kanvas halaman A4 (tanpa CDN, 100% offline di iPhone Safari).
   * Setiap halaman disematkan sebagai /XObject /Subtype /Image /Filter /DCTDecode (JPEG).
   */
  function buildPdfBlobFromCanvases(canvases, { quality = 0.86 } = {}) {
    const pages = (canvases && canvases.length) ? canvases : [];
    const chunks = [];
    let byteOffset = 0;
    const offsets = [0]; // index 0 = free object

    const pushBytes = (u8) => {
      chunks.push(u8);
      byteOffset += u8.length;
    };
    const pushStr = (s) => pushBytes(strToBytes(s));

    // Header PDF 1.4 + penanda biner
    pushStr('%PDF-1.4\n');
    pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    const n = pages.length;
    const totalObjs = 2 + n * 3;
    const pageObjIds = [];
    for (let i = 0; i < n; i++) pageObjIds.push(3 + i * 3);

    // Obj 1: Catalog
    offsets.push(byteOffset);
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    // Obj 2: Pages tree
    offsets.push(byteOffset);
    pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${n} >>\nendobj\n`);

    for (let i = 0; i < n; i++) {
      const c = pages[i];
      const pageId = 3 + i * 3;
      const imgId = pageId + 1;
      const contentId = pageId + 2;

      const dataUrl = c.toDataURL('image/jpeg', quality);
      const jpegBytes = base64ToUint8Array((dataUrl.split(',')[1]) || '');
      const contentStr = 'q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n';

      // Page object
      offsets.push(byteOffset);
      pushStr(
        `${pageId} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] ` +
        `/Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\n` +
        `endobj\n`,
      );

      // Image XObject (DCTDecode)
      offsets.push(byteOffset);
      pushStr(
        `${imgId} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\n` +
        `stream\n`,
      );
      pushBytes(jpegBytes);
      pushStr('\nendstream\nendobj\n');

      // Content stream
      offsets.push(byteOffset);
      pushStr(`${contentId} 0 obj\n<< /Length ${contentStr.length} >>\nstream\n${contentStr}endstream\nendobj\n`);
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
   * Tampilkan sheet "Berkas Siap Disimpan" (andal di iPhone Standalone PWA untuk tombol Share Sheet
   * dengan gestur klik segar, sekaligus menyediakan tombol Unduh Langsung).
   */
  function showDownloadReadyModal(modalRoot, { blob, filename, mimeType, title, summary }) {
    const url = URL.createObjectURL(blob);
    const sizeKb = Math.max(1, Math.round(blob.size / 1024));
    const canNativeShare = Boolean(
      navigator.share &&
      navigator.canShare &&
      (() => {
        try {
          return navigator.canShare({ files: [new File([blob], filename, { type: mimeType })] });
        } catch (_) {
          return false;
        }
      })(),
    );

    if (!modalRoot) {
      downloadBlob(blob, filename);
      return;
    }

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="row-between">
            <strong style="font-size:16px">✅ File Ekspor Siap</strong>
            <button id="dr-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="card" style="background:#F8FAFC;padding:12px">
            <div style="font-weight:700;font-size:14px;word-break:break-all">${esc(filename)}</div>
            <div class="muted" style="margin-top:4px">${esc(summary || title)} • ${sizeKb} KB</div>
          </div>
          <div class="stack">
            ${canNativeShare ? `<button id="dr-share" class="btn btn-primary btn-block">📤 Bagikan / Simpan ke File iPhone</button>` : ''}
            <a id="dr-dl" href="${url}" download="${esc(filename)}" class="btn ${canNativeShare ? 'btn-outline' : 'btn-primary'} btn-block" style="text-decoration:none">⬇️ Unduh Langsung (${filename.endsWith('.pdf') ? 'PDF' : 'Excel'})</a>
            ${filename.endsWith('.pdf') ? `<a href="${url}" target="_blank" rel="noopener" class="btn btn-soft btn-block" style="text-decoration:none">👁️ Buka Pratinjau PDF</a>` : ''}
          </div>
          <div class="muted" style="font-size:12px">Tip iPhone: ketuk <strong>Bagikan / Simpan ke File iPhone</strong> untuk menyimpan ke aplikasi Files atau mengirim langsung lewat WhatsApp.</div>
        </div>
      </div>`;

    const cleanup = () => {
      modalRoot.innerHTML = '';
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    };
    modalRoot.querySelector('#dr-close').onclick = cleanup;
    const shareBtn = modalRoot.querySelector('#dr-share');
    if (shareBtn) {
      shareBtn.onclick = async () => {
        try {
          const file = new File([blob], filename, { type: mimeType });
          await navigator.share({ files: [file], title: title || filename });
        } catch (err) {
          if (err && err.name !== 'AbortError') {
            downloadBlob(blob, filename);
          }
        }
      };
    }
  }

  function loadImgSafe(src) {
    if (!src) return Promise.resolve(null);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img.naturalWidth > 0 ? img : null);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function wrapCanvasText(ctx, text, maxW) {
    const raw = String(text ?? '');
    if (!raw.trim()) return ['-'];
    const paragraphs = raw.split(/\r?\n/);
    const lines = [];
    for (const para of paragraphs) {
      const words = para.trim().split(/\s+/).filter(Boolean);
      if (!words.length) {
        lines.push('');
        continue;
      }
      let cur = words[0];
      for (let i = 1; i < words.length; i++) {
        const next = `${cur} ${words[i]}`;
        if (ctx.measureText(next).width <= maxW) {
          cur = next;
        } else {
          lines.push(cur);
          cur = words[i];
        }
      }
      lines.push(cur);
    }
    return lines.length ? lines : ['-'];
  }

  /** Composer halaman A4 bertumpuk untuk membuat laporan PDF bersih dengan foto & TTD. */
  class A4PageComposer {
    constructor(footerLabel) {
      this.footerLabel = footerLabel || 'SiteReport Pro';
      this.canvases = [];
      this.ctx = null;
      this.y = MARGIN;
      this.newPage();
    }

    newPage() {
      const c = document.createElement('canvas');
      c.width = A4_W;
      c.height = A4_H;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, A4_W, A4_H);
      this.canvases.push(c);
      this.ctx = ctx;
      this.y = MARGIN;
    }

    ensureSpace(neededH) {
      if (this.y + neededH > BOTTOM_LIMIT) {
        this.newPage();
      }
    }

    addBanner(title, subtitle, metaPairs = []) {
      const ctx = this.ctx;
      const barH = subtitle ? 92 : 68;
      this.ensureSpace(barH + 40);
      ctx.fillStyle = '#0B3C7D';
      ctx.fillRect(MARGIN, this.y, CONTENT_W, barH);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 26px Arial, Helvetica, sans-serif';
      ctx.fillText(String(title || '').toUpperCase().slice(0, 72), A4_W / 2, this.y + (subtitle ? 34 : 35));
      if (subtitle) {
        ctx.font = '400 17px Arial, Helvetica, sans-serif';
        ctx.fillStyle = '#DBEAFE';
        ctx.fillText(String(subtitle).slice(0, 96), A4_W / 2, this.y + 66);
      }
      this.y += barH + 14;

      if (metaPairs.length) {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        const colW = CONTENT_W / 2;
        for (let i = 0; i < metaPairs.length; i += 2) {
          const left = metaPairs[i];
          const right = metaPairs[i + 1];
          this.ensureSpace(28);
          ctx.font = '700 15px Arial, Helvetica, sans-serif';
          ctx.fillStyle = '#0F172A';
          ctx.fillText(`${left[0]}:`, MARGIN, this.y);
          ctx.font = '400 15px Arial, Helvetica, sans-serif';
          ctx.fillStyle = '#334155';
          ctx.fillText(String(left[1] ?? '-').slice(0, 56), MARGIN + 130, this.y);

          if (right) {
            ctx.font = '700 15px Arial, Helvetica, sans-serif';
            ctx.fillStyle = '#0F172A';
            ctx.fillText(`${right[0]}:`, MARGIN + colW, this.y);
            ctx.font = '400 15px Arial, Helvetica, sans-serif';
            ctx.fillStyle = '#334155';
            ctx.fillText(String(right[1] ?? '-').slice(0, 56), MARGIN + colW + 130, this.y);
          }
          this.y += 24;
        }
        this.y += 8;
      }
    }

    addSectionTitle(text) {
      this.ensureSpace(44);
      const ctx = this.ctx;
      ctx.fillStyle = '#EBF3FC';
      ctx.fillRect(MARGIN, this.y, CONTENT_W, 34);
      ctx.fillStyle = '#0B3C7D';
      ctx.fillRect(MARGIN, this.y, 7, 34);
      ctx.font = '700 17px Arial, Helvetica, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(text || ''), MARGIN + 18, this.y + 17);
      this.y += 42;
    }

    addTable(headers, rows, weights = null) {
      const cols = headers.length;
      const wArr = (weights && weights.length === cols) ? weights : Array(cols).fill(1);
      const wSum = wArr.reduce((a, b) => a + b, 0);
      const colWidths = wArr.map((w) => (CONTENT_W * w) / wSum);
      const lineH = 21;
      const padX = 10;
      const padY = 8;

      const drawHeaderRow = () => {
        const ctx = this.ctx;
        const h = 34;
        this.ensureSpace(h + 24);
        let x = MARGIN;
        ctx.font = '700 15px Arial, Helvetica, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (let ci = 0; ci < cols; ci++) {
          ctx.fillStyle = '#F1F5F9';
          ctx.fillRect(x, this.y, colWidths[ci], h);
          ctx.strokeStyle = '#94A3B8';
          ctx.lineWidth = 1;
          ctx.strokeRect(x, this.y, colWidths[ci], h);
          ctx.fillStyle = '#0F172A';
          ctx.fillText(String(headers[ci] || '').slice(0, 32), x + padX, this.y + h / 2);
          x += colWidths[ci];
        }
        this.y += h;
      };

      drawHeaderRow();
      const safeRows = rows.length ? rows : [Array(cols).fill('-')];
      for (const r of safeRows) {
        const ctx = this.ctx;
        ctx.font = '400 14.5px Arial, Helvetica, sans-serif';
        const wrappedCols = r.map((cell, ci) => wrapCanvasText(ctx, cell, Math.max(40, colWidths[ci] - padX * 2)));
        const maxLines = Math.max(1, ...wrappedCols.map((arr) => arr.length));
        const rowH = padY * 2 + maxLines * lineH;
        if (this.y + rowH > BOTTOM_LIMIT) {
          this.newPage();
          drawHeaderRow();
        }
        const ctxNow = this.ctx;
        ctxNow.font = '400 14.5px Arial, Helvetica, sans-serif';
        ctxNow.textAlign = 'left';
        ctxNow.textBaseline = 'top';
        let x = MARGIN;
        for (let ci = 0; ci < cols; ci++) {
          ctxNow.strokeStyle = '#CBD5E1';
          ctxNow.lineWidth = 1;
          ctxNow.strokeRect(x, this.y, colWidths[ci], rowH);
          ctxNow.fillStyle = '#1E293B';
          let ty = this.y + padY;
          for (const ln of wrappedCols[ci]) {
            ctxNow.fillText(ln, x + padX, ty);
            ty += lineH;
          }
          x += colWidths[ci];
        }
        this.y += rowH;
      }
      this.y += 14;
    }

    async addPhotoGrid(items, cols = 2) {
      if (!items || !items.length) return;
      const gap = 16;
      const cardW = (CONTENT_W - gap * (cols - 1)) / cols;
      const imgH = Math.round(cardW * (9 / 16));
      const cardH = imgH + 54;

      for (let i = 0; i < items.length; i += cols) {
        this.ensureSpace(cardH + 14);
        const slice = items.slice(i, i + cols);
        const imgs = await Promise.all(slice.map((it) => loadImgSafe(it.src)));
        const ctx = this.ctx;
        for (let j = 0; j < slice.length; j++) {
          const it = slice[j];
          const img = imgs[j];
          const x = MARGIN + j * (cardW + gap);
          const y = this.y;

          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(x, y, cardW, cardH);
          ctx.strokeStyle = '#CBD5E1';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x, y, cardW, cardH);

          const ix = x + 6;
          const iy = y + 6;
          const iw = cardW - 12;
          const ih = imgH - 6;
          ctx.fillStyle = '#EEF2F7';
          ctx.fillRect(ix, iy, iw, ih);
          if (img) {
            const sr = img.naturalWidth / img.naturalHeight;
            const tr = iw / ih;
            let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
            if (sr > tr) { sw = Math.round(img.naturalHeight * tr); sx = Math.round((img.naturalWidth - sw) / 2); }
            else { sh = Math.round(img.naturalWidth / tr); sy = Math.round((img.naturalHeight - sh) / 2); }
            ctx.drawImage(img, sx, sy, sw, sh, ix, iy, iw, ih);
          } else {
            ctx.fillStyle = '#94A3B8';
            ctx.font = '600 14px Arial, Helvetica, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('Foto belum tersedia', ix + iw / 2, iy + ih / 2);
          }

          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = '#0F172A';
          ctx.font = '700 14px Arial, Helvetica, sans-serif';
          const capLines = wrapCanvasText(ctx, it.label || '', iw).slice(0, 2);
          ctx.fillText(capLines[0] || '', ix, iy + ih + 8);
          if (capLines[1]) {
            ctx.font = '400 12.5px Arial, Helvetica, sans-serif';
            ctx.fillStyle = '#475569';
            ctx.fillText(capLines[1], ix, iy + ih + 26);
          } else if (it.note) {
            ctx.font = '400 12.5px Arial, Helvetica, sans-serif';
            ctx.fillStyle = '#475569';
            ctx.fillText(String(it.note).slice(0, 56), ix, iy + ih + 26);
          }
        }
        this.y += cardH + 14;
      }
    }

    async addSignatures(leftRole, leftName, leftSrc, rightRole, rightName, rightSrc) {
      this.ensureSpace(190);
      const [lImg, rImg] = await Promise.all([loadImgSafe(leftSrc), loadImgSafe(rightSrc)]);
      const ctx = this.ctx;
      const colW = CONTENT_W / 2;
      const cols = [
        { cx: MARGIN + colW * 0.5, role: leftRole, name: leftName, img: lImg },
        { cx: MARGIN + colW * 1.5, role: rightRole, name: rightName, img: rImg },
      ];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (const c of cols) {
        ctx.fillStyle = '#334155';
        ctx.font = '600 15px Arial, Helvetica, sans-serif';
        ctx.fillText(c.role, c.cx, this.y);
        if (c.img) {
          const maxW = 210;
          const maxH = 92;
          const r = Math.min(maxW / c.img.naturalWidth, maxH / c.img.naturalHeight);
          const dw = c.img.naturalWidth * r;
          const dh = c.img.naturalHeight * r;
          ctx.drawImage(c.img, c.cx - dw / 2, this.y + 28 + (maxH - dh) / 2, dw, dh);
        }
        ctx.strokeStyle = '#94A3B8';
        ctx.beginPath();
        ctx.moveTo(c.cx - 120, this.y + 132);
        ctx.lineTo(c.cx + 120, this.y + 132);
        ctx.stroke();
        ctx.fillStyle = '#0F172A';
        ctx.font = '700 15px Arial, Helvetica, sans-serif';
        ctx.fillText(c.name || '( .............................. )', c.cx, this.y + 140);
      }
      this.y += 175;
    }

    finalizePdfBlob() {
      const total = this.canvases.length;
      for (let i = 0; i < total; i++) {
        const ctx = this.canvases[i].getContext('2d');
        ctx.fillStyle = '#64748B';
        ctx.font = '400 12.5px Arial, Helvetica, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(this.footerLabel, MARGIN, A4_H - 22);
        ctx.textAlign = 'right';
        ctx.fillText(`Halaman ${i + 1} / ${total}`, A4_W - MARGIN, A4_H - 22);
      }
      return buildPdfBlobFromCanvases(this.canvases);
    }
  }

  /** Cetak langsung di halaman ini (aman di iPhone Standalone PWA tanpa window.open yang diblokir). */
  function printInPage(title, bodyHtml) {
    const printRoot = document.getElementById('print-root');
    if (printRoot) {
      printRoot.innerHTML = `<div class="print-doc">${bodyHtml}</div>`;
      const prevTitle = document.title;
      document.title = title || prevTitle;
      setTimeout(() => {
        window.print();
        setTimeout(() => {
          document.title = prevTitle;
          printRoot.innerHTML = '';
        }, 1200);
      }, 120);
      return;
    }
    const win = window.open('', '_blank');
    if (win) {
      win.document.open();
      win.document.write(`<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>${esc(title)}</title></head><body>${bodyHtml}</body></html>`);
      win.document.close();
      win.print();
    }
  }

  function buildExcelBlob(title, tableHtml) {
    const xls = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="UTF-8" /><title>${esc(title)}</title>
<style>table { border-collapse: collapse; margin-bottom: 12px; } th, td { border: 1px solid #333; padding: 5px; font-family: Calibri, Arial; font-size: 11pt; } th { background: #D9E2EC; font-weight: bold; } h1 { font-size: 14pt; } h2 { font-size: 12pt; color: #0B3C7D; }</style>
</head><body>${tableHtml}</body></html>`;
    return new Blob(['\ufeff', xls], { type: 'application/vnd.ms-excel;charset=utf-8' });
  }

  function downloadExcelHtml(filename, title, tableHtml, modalRoot = null, { rawHtml = null } = {}) {
    const blob = rawHtml != null
      ? new Blob(['\ufeff', rawHtml], { type: 'application/vnd.ms-excel;charset=utf-8' })
      : buildExcelBlob(title, tableHtml);
    if (modalRoot) {
      showDownloadReadyModal(modalRoot, {
        blob,
        filename,
        mimeType: 'application/vnd.ms-excel',
        title,
        summary: 'Format Excel (.xls) siap dibuka di Microsoft Excel / Numbers / Google Sheets',
      });
    } else {
      downloadBlob(blob, filename);
    }
    return blob;
  }

  function photoSrcOf(client, scope, slotId) {
    const entry = client && client.workspace && client.workspace.photos
      ? (client.workspace.photos[global.SiteApi.photoManifestKey(scope, `${slotId}.jpg`)]
        || client.workspace.photos[global.SiteApi.photoManifestKey(scope, `${slotId}.png`)])
      : null;
    if (!entry || entry.deleted) return '';
    if (entry.hdDataUrl) return entry.hdDataUrl;
    if (entry.thumbBase64) return `data:image/jpeg;base64,${entry.thumbBase64}`;
    return '';
  }

  /* ====== Struktur Resmi Laporan Harian Revitalisasi (selaras lib/pdf_filler.dart) ====== */
  const REVIT_PT_W = 595.28;
  const REVIT_PT_H = 841.89;
  const REVIT_MARGIN = 20.0;
  const REVIT_USABLE_W = REVIT_PT_W - REVIT_MARGIN * 2;
  const REVIT_SLOT_GAP = 10.0;
  const REVIT_SLOT_W = (REVIT_USABLE_W - REVIT_SLOT_GAP) / 2;
  const REVIT_DEFAULT_ASPECT = 1.9246;
  const REVIT_MAX_WORKERS = 10;
  const REVIT_MAX_TOOLS = 10;
  const REVIT_MAX_MATERIALS = 14;
  const REVIT_MAX_ACTS = 10;
  const REVIT_MAX_WEATHER = 10;
  const REVIT_PHOTOS_PER_PAGE = 8;
  const REVIT_FONT = '"Times New Roman", Times, Georgia, serif';
  const REVIT_TITLE = 'DOKUMENTASI PEKERJAAN HARIAN';
  const REVIT_SUBTITLE = 'PROGRAM REVITALISASI SATUAN PENDIDIKAN SEKOLAH DASAR TAHUN 2026';
  const REVIT_BULAN_NAMA = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const REVIT_SATUAN = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan'];
  const REVIT_CHECK_SVG =
    '<svg viewBox="0 0 12 12" width="11" height="11" xmlns="http://www.w3.org/2000/svg" style="display:inline-block;vertical-align:middle">' +
    '<path d="M2.2 6.4 L4.8 9.0 L9.8 3.0" stroke="#000000" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  function revitSafeText(input) {
    return String(input ?? '')
      .replace(/–/g, '-')
      .replace(/—/g, '-')
      .replace(/…/g, '...')
      .replace(/•/g, '-')
      .replace(/°/g, ' ')
      .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');
  }

  function revitTerbilang(n) {
    const v = Math.trunc(Number(n));
    if (!Number.isFinite(v) || v < 0) return String(n ?? '');
    if (v < 10) return v === 0 ? 'Nol' : REVIT_SATUAN[v];
    if (v === 10) return 'Sepuluh';
    if (v === 11) return 'Sebelas';
    if (v < 20) return `${REVIT_SATUAN[v - 10]} Belas`;
    if (v < 100) {
      const p = Math.floor(v / 10);
      const s = v % 10;
      return `${REVIT_SATUAN[p]} Puluh${s === 0 ? '' : ` ${REVIT_SATUAN[s]}`}`;
    }
    return String(v);
  }

  function revitAngkaTerbilang(n) {
    const num = Number(n);
    const v = Number.isFinite(num) && num > 0 ? Math.trunc(num) : 1;
    return `${v} (${revitTerbilang(v)})`;
  }

  function revitFmtDateLong(d) {
    const dt = d instanceof Date ? d : new Date(d || Date.now());
    return `${dt.getDate()} ${REVIT_BULAN_NAMA[dt.getMonth()]} ${dt.getFullYear()}`;
  }

  function revitFormatKendala(i, note) {
    const t = String(note ?? '').trim();
    if (!t) return '';
    if (/^\d+[\.\)]/.test(t)) return t;
    return `${i + 1}. ${t}`;
  }

  function revitGetWeatherPeriods(day) {
    const parseCond = (v) => {
      if (typeof v === 'number' && Number.isFinite(v)) return v;
      if (v === null || v === undefined || v === '') return -1;
      const n = Number(v);
      return Number.isFinite(n) ? n : -1;
    };
    if (day && Array.isArray(day.weatherPeriods) && day.weatherPeriods.length) {
      return day.weatherPeriods.slice(0, REVIT_MAX_WEATHER).map((p) => ({
        start: String((p && p.start) || '07:00'),
        end: String((p && p.end) || '16:00'),
        condition: parseCond(p && p.condition),
      }));
    }
    if (day && (typeof day.weatherCondition === 'number' || day.weatherStart || day.weatherEnd)) {
      return [{
        start: String(day.weatherStart || '07:00'),
        end: String(day.weatherEnd || '16:00'),
        condition: parseCond(day.weatherCondition),
      }];
    }
    return [];
  }

  function revitExportFilename(rev, dayIndex) {
    const { HARI_NAMA, mondayOf, addDays } = global.SiteApi;
    const minggu = Math.max(1, Math.trunc(Number((rev && rev.minggu) || 1)));
    if (dayIndex != null) {
      const dt = addDays(mondayOf((rev && rev.mulai) || new Date()), dayIndex);
      const hariUpper = String(HARI_NAMA[dayIndex] || `H${dayIndex + 1}`).toUpperCase();
      const dd = String(dt.getDate()).padStart(2, '0');
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      const yyyy = dt.getFullYear();
      return safeFilename(`REVITALISASI_MINGGU_${minggu}_H${dayIndex + 1}_${hariUpper}_${dd}_${mm}_${yyyy}`);
    }
    return safeFilename(`REVITALISASI_MINGGU_${minggu}_LENGKAP`);
  }

  function resolveRevitSlotsFromData(rev, revitConfig, dayIndex) {
    const sheets = (revitConfig && Array.isArray(revitConfig.sheets)) ? revitConfig.sheets : [];
    const sheet = sheets[dayIndex] || null;
    const baseSlots = sheet && Array.isArray(sheet.slots) ? sheet.slots : [];
    const prefix = (sheet && sheet.name) ? sheet.name : `H${dayIndex + 1}`;
    const rawRooms = (rev && Array.isArray(rev.rooms)) ? rev.rooms : [];

    const roomItems = [];
    for (const r of rawRooms) {
      if (!r || typeof r !== 'object') continue;
      const name = String(r.name || '');
      const views = Array.isArray(r.views) ? r.views : [];
      for (const v of views) {
        roomItems.push(`${name} ${v}`.trim());
      }
    }
    if (!roomItems.length) {
      return baseSlots.map((s) => ({
        id: s.id,
        label: s.label || s.id,
        aspect: Number(s.aspect || REVIT_DEFAULT_ASPECT),
      }));
    }
    const res = [];
    for (let k = 0; k < roomItems.length; k++) {
      if (k < baseSlots.length) {
        res.push({
          id: baseSlots[k].id,
          label: roomItems[k],
          aspect: Number(baseSlots[k].aspect || REVIT_DEFAULT_ASPECT),
        });
      } else {
        const num = String(k + 1).padStart(2, '0');
        res.push({
          id: `${prefix}_${num}`,
          label: roomItems[k],
          aspect: REVIT_DEFAULT_ASPECT,
        });
      }
    }
    return res;
  }

  function revitSetFont(ctx, sizePt, bold = false) {
    ctx.font = `${bold ? '700' : '400'} ${sizePt}px ${REVIT_FONT}`;
  }

  function wrapRevitLines(ctx, text, maxW) {
    const raw = String(text ?? '');
    if (!raw) return [''];
    const limit = Math.max(8, maxW);
    const paragraphs = raw.split(/\r?\n/);
    const lines = [];
    for (const para of paragraphs) {
      if (!para.trim()) {
        lines.push('');
        continue;
      }
      const words = para.trim().split(/\s+/);
      let cur = '';
      for (const word of words) {
        const candidate = cur ? `${cur} ${word}` : word;
        if (ctx.measureText(candidate).width <= limit) {
          cur = candidate;
        } else {
          if (cur) lines.push(cur);
          if (ctx.measureText(word).width <= limit) {
            cur = word;
          } else {
            let chunk = '';
            for (const ch of word) {
              if (chunk && ctx.measureText(chunk + ch).width > limit) {
                lines.push(chunk);
                chunk = ch;
              } else {
                chunk += ch;
              }
            }
            cur = chunk;
          }
        }
      }
      if (cur || !lines.length) lines.push(cur);
    }
    return lines.length ? lines : [''];
  }

  function resolveColWidths(totalW, specs) {
    let fixedSum = 0;
    let flexSum = 0;
    for (const sp of specs) {
      if (sp.fixed != null) fixedSum += sp.fixed;
      else flexSum += (sp.flex != null ? sp.flex : 1);
    }
    const rem = Math.max(0, totalW - fixedSum);
    return specs.map((sp) => (sp.fixed != null ? sp.fixed : (flexSum > 0 ? (rem * (sp.flex != null ? sp.flex : 1)) / flexSum : 0)));
  }

  function drawClippedSingleLine(ctx, text, x, cy, maxW, align = 'left') {
    const s = revitSafeText(text).replace(/\r?\n/g, ' ');
    if (!s) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, cy - 12, Math.max(0, maxW), 24);
    ctx.clip();
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    const tx = align === 'center' ? x + maxW / 2 : (align === 'right' ? x + maxW : x);
    ctx.fillText(s, tx, cy);
    ctx.restore();
  }

  function drawRevitCheckmark(ctx, cx, cy, size = 9) {
    const s = size / 12;
    const ox = cx - size / 2;
    const oy = cy - size / 2;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ox + 2.2 * s, oy + 6.4 * s);
    ctx.lineTo(ox + 4.8 * s, oy + 9.0 * s);
    ctx.lineTo(ox + 9.8 * s, oy + 3.0 * s);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.6 * s;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  function createRevitPageCanvas() {
    const c = document.createElement('canvas');
    c.width = A4_W;
    c.height = A4_H;
    const ctx = c.getContext('2d');
    ctx.scale(A4_W / REVIT_PT_W, A4_H / REVIT_PT_H);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, REVIT_PT_W, REVIT_PT_H);
    return { canvas: c, ctx };
  }

  function drawRevitHeader(ctx, rev, dayName, dt) {
    let y = REVIT_MARGIN;
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    revitSetFont(ctx, 13, true);
    ctx.fillText(REVIT_TITLE, REVIT_PT_W / 2, y);
    y += 13 * 1.15 + 2;

    revitSetFont(ctx, 8.5, true);
    ctx.fillText(REVIT_SUBTITLE, REVIT_PT_W / 2, y);
    y += 8.5 * 1.15 + 6;

    const padX = 8;
    const padY = 4;
    const rowPadV = 2.2;
    const fontSize = 7.5;
    const rowH = fontSize * 1.15 + rowPadV * 2;
    const boxH = padY * 2 + rowH * 4;

    ctx.fillStyle = '#F7F9FC';
    ctx.fillRect(REVIT_MARGIN, y, REVIT_USABLE_W, boxH);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(REVIT_MARGIN, y, REVIT_USABLE_W, boxH);

    const colW = resolveColWidths(REVIT_USABLE_W - padX * 2, [
      { fixed: 85 }, { fixed: 10 }, { flex: 3 },
      { fixed: 16 },
      { fixed: 70 }, { fixed: 10 }, { flex: 2 },
    ]);
    const metaRows = [
      ['Nama Sekolah', revitSafeText((rev && rev.school) || ''), 'Hari', dayName],
      ['NPSN', revitSafeText((rev && rev.npsn) || ''), 'Tanggal', revitFmtDateLong(dt)],
      ['Kabupaten / Kota', revitSafeText((rev && rev.kab) || ''), 'Minggu Ke-', revitAngkaTerbilang(rev && rev.minggu)],
      ['Provinsi', revitSafeText((rev && rev.prov) || ''), 'Bulan', revitAngkaTerbilang(rev && rev.bulan)],
    ];

    ctx.fillStyle = '#000000';
    for (let ri = 0; ri < metaRows.length; ri++) {
      const mr = metaRows[ri];
      const cy = y + padY + ri * rowH + rowH / 2;
      let cx = REVIT_MARGIN + padX;
      revitSetFont(ctx, fontSize, true);
      drawClippedSingleLine(ctx, mr[0], cx, cy, colW[0], 'left');
      cx += colW[0];
      drawClippedSingleLine(ctx, ':', cx, cy, colW[1], 'left');
      cx += colW[1];
      revitSetFont(ctx, fontSize, false);
      drawClippedSingleLine(ctx, mr[1], cx, cy, colW[2], 'left');
      cx += colW[2] + colW[3];
      revitSetFont(ctx, fontSize, true);
      drawClippedSingleLine(ctx, mr[2], cx, cy, colW[4], 'left');
      cx += colW[4];
      drawClippedSingleLine(ctx, ':', cx, cy, colW[5], 'left');
      cx += colW[5];
      revitSetFont(ctx, fontSize, false);
      drawClippedSingleLine(ctx, mr[3], cx, cy, colW[6], 'left');
    }
    return y + boxH;
  }

  function drawRevitTable(ctx, x, startY, width, colSpecs, rows, { borderWidth = 0.6 } = {}) {
    const colW = resolveColWidths(width, colSpecs);
    let y = startY;
    for (const row of rows) {
      const prepared = row.cells.map((cell, ci) => {
        const fs = cell.fontSize != null ? cell.fontSize : 7.0;
        const bold = Boolean(cell.bold);
        const padX = cell.padX != null ? cell.padX : (row.padX != null ? row.padX : 3);
        const padY = cell.padY != null ? cell.padY : (row.padY != null ? row.padY : (cell.check !== undefined ? 2.0 : 3.5));
        const lineH = fs * 1.16;
        if (cell.check !== undefined) {
          return { ...cell, fs, bold, padX, padY, lineH, lines: [''], neededH: padY * 2 + 9 };
        }
        revitSetFont(ctx, fs, bold);
        const clean = revitSafeText(cell.text || '');
        const lines = clean ? wrapRevitLines(ctx, clean, colW[ci] - padX * 2) : [''];
        return { ...cell, fs, bold, padX, padY, lineH, lines, neededH: padY * 2 + lines.length * lineH };
      });

      const rowH = Math.max(row.minHeight || 0, ...prepared.map((c) => c.neededH));
      let cx = x;
      for (let ci = 0; ci < prepared.length; ci++) {
        const c = prepared[ci];
        const cw = colW[ci];
        if (row.bg) {
          ctx.fillStyle = row.bg;
          ctx.fillRect(cx, y, cw, rowH);
        }
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = borderWidth;
        ctx.strokeRect(cx, y, cw, rowH);

        if (c.check !== undefined) {
          if (c.check) drawRevitCheckmark(ctx, cx + cw / 2, y + rowH / 2, 9);
        } else if (c.lines.some((ln) => ln.length > 0)) {
          revitSetFont(ctx, c.fs, c.bold);
          ctx.fillStyle = '#000000';
          const align = c.align || 'left';
          ctx.textAlign = align;
          ctx.textBaseline = 'middle';
          const totalTextH = c.lines.length * c.lineH;
          let ty = y + (rowH - totalTextH) / 2 + c.lineH / 2;
          const tx = align === 'center' ? cx + cw / 2 : (align === 'right' ? cx + cw - c.padX : cx + c.padX);
          ctx.save();
          ctx.beginPath();
          ctx.rect(cx + 0.5, y + 0.5, Math.max(0, cw - 1), Math.max(0, rowH - 1));
          ctx.clip();
          for (const ln of c.lines) {
            if (ln) ctx.fillText(ln, tx, ty);
            ty += c.lineH;
          }
          ctx.restore();
        }
        cx += cw;
      }
      y += rowH;
    }
    return y;
  }

  function drawRevitSignatures(ctx, startY, rev, ketuaImg, pengawasImg) {
    const halfW = REVIT_USABLE_W / 2;
    const cols = [
      { cx: REVIT_MARGIN + halfW * 0.5, top: 'Mengetahui / Menyetujui,', role: 'Ketua P2SP', name: revitSafeText((rev && rev.ketua) || ''), img: ketuaImg },
      { cx: REVIT_MARGIN + halfW * 1.5, top: 'Dibuat / Diperiksa Oleh,', role: 'Pengawas Lapangan', name: revitSafeText((rev && rev.pengawas) || ''), img: pengawasImg },
    ];
    for (const c of cols) {
      let y = startY;
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      revitSetFont(ctx, 7.5, false);
      ctx.fillText(c.top, c.cx, y);
      y += 7.5 * 1.15 + 2;

      revitSetFont(ctx, 8.5, true);
      ctx.fillText(c.role, c.cx, y);
      y += 8.5 * 1.15 + 4;

      if (c.img) {
        const maxW = 140;
        const maxH = 48;
        const ratio = Math.min(maxW / c.img.naturalWidth, maxH / c.img.naturalHeight);
        const dw = c.img.naturalWidth * ratio;
        const dh = c.img.naturalHeight * ratio;
        ctx.drawImage(c.img, c.cx - dw / 2, y + (maxH - dh) / 2, dw, dh);
      }
      y += 48 + 4;

      if (c.name) {
        revitSetFont(ctx, 8.5, true);
        ctx.fillText(c.name, c.cx, y);
        const tw = ctx.measureText(c.name).width;
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.moveTo(c.cx - tw / 2, y + 8.5 * 1.06);
        ctx.lineTo(c.cx + tw / 2, y + 8.5 * 1.06);
        ctx.stroke();
      }
    }
  }

  function drawRevitPhotoCard(ctx, x, y, slot, img) {
    const aspect = (slot && Number(slot.aspect) > 0) ? Number(slot.aspect) : REVIT_DEFAULT_ASPECT;
    const photoH = REVIT_SLOT_W / aspect;
    const barFs = 7.2;
    const barH = barFs * 1.18 + 6; // vertical padding 3pt top + 3pt bottom

    ctx.fillStyle = '#E8EEF5';
    ctx.fillRect(x, y, REVIT_SLOT_W, barH);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.6;
    ctx.strokeRect(x, y, REVIT_SLOT_W, barH);

    ctx.fillStyle = '#000000';
    revitSetFont(ctx, barFs, true);
    drawClippedSingleLine(ctx, revitSafeText((slot && slot.label) || ''), x + 5, y + barH / 2, REVIT_SLOT_W - 10, 'left');

    const py = y + barH;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x, py, REVIT_SLOT_W, photoH);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(x, py);
    ctx.lineTo(x, py + photoH);
    ctx.lineTo(x + REVIT_SLOT_W, py + photoH);
    ctx.lineTo(x + REVIT_SLOT_W, py);
    ctx.stroke();

    const inset = 1.5;
    if (img) {
      ctx.drawImage(img, x + inset, py + inset, REVIT_SLOT_W - inset * 2, photoH - inset * 2);
    } else {
      ctx.fillStyle = '#9E9E9E';
      revitSetFont(ctx, 8, false);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('(Belum ada foto)', x + REVIT_SLOT_W / 2, py + photoH / 2);
    }
    return barH + photoH;
  }

  function buildRevitPrintHtml(rev, indices, getSlots, resolvePhoto, ttdK, ttdP) {
    const { HARI_NAMA, mondayOf, addDays } = global.SiteApi;
    const mulai = mondayOf((rev && rev.mulai) || new Date());
    const headerBg = '#DCE6F2';

    const renderHeader = (dayName, dt) => `
      <div class="revit-hdr">
        <div class="revit-title">${REVIT_TITLE}</div>
        <div class="revit-subtitle">${REVIT_SUBTITLE}</div>
        <div class="revit-meta-box">
          <table class="revit-meta-tbl">
            <colgroup>
              <col style="width:85pt" /><col style="width:10pt" /><col />
              <col style="width:16pt" />
              <col style="width:70pt" /><col style="width:10pt" /><col style="width:26%" />
            </colgroup>
            <tr>
              <td class="rl">Nama Sekolah</td><td class="rl">:</td><td class="rv">${esc(revitSafeText((rev && rev.school) || ''))}</td><td></td>
              <td class="rl">Hari</td><td class="rl">:</td><td class="rv">${esc(dayName)}</td>
            </tr>
            <tr>
              <td class="rl">NPSN</td><td class="rl">:</td><td class="rv">${esc(revitSafeText((rev && rev.npsn) || ''))}</td><td></td>
              <td class="rl">Tanggal</td><td class="rl">:</td><td class="rv">${esc(revitFmtDateLong(dt))}</td>
            </tr>
            <tr>
              <td class="rl">Kabupaten / Kota</td><td class="rl">:</td><td class="rv">${esc(revitSafeText((rev && rev.kab) || ''))}</td><td></td>
              <td class="rl">Minggu Ke-</td><td class="rl">:</td><td class="rv">${esc(revitAngkaTerbilang(rev && rev.minggu))}</td>
            </tr>
            <tr>
              <td class="rl">Provinsi</td><td class="rl">:</td><td class="rv">${esc(revitSafeText((rev && rev.prov) || ''))}</td><td></td>
              <td class="rl">Bulan</td><td class="rl">:</td><td class="rv">${esc(revitAngkaTerbilang(rev && rev.bulan))}</td>
            </tr>
          </table>
        </div>
      </div>`;

    const pages = [];
    for (const i of indices) {
      const day = (rev && rev.days && rev.days[i]) || {};
      const dt = addDays(mulai, i);
      const dayName = HARI_NAMA[i] || `H${i + 1}`;
      const dateStr = revitFmtDateLong(dt);
      const workers = Array.isArray(day.workers) ? day.workers : [];
      const tools = Array.isArray(day.tools) ? day.tools : [];
      const materials = Array.isArray(day.materials) ? day.materials : [];
      const acts = Array.isArray(day.acts) ? day.acts : [];
      const periods = revitGetWeatherPeriods(day);
      const weatherCount = Math.max(1, Math.min(REVIT_MAX_WEATHER, periods.length));
      const isCompact = weatherCount > 5;
      const weatherRowH = isCompact ? 11.6 : 14.0;
      const matRightRowH = isCompact ? 13.0 : 16.5;
      const headerH = 18.0;
      const col123RowH = ((headerH + 4 * matRightRowH + headerH + weatherCount * weatherRowH) - headerH) / 10.0;

      const workerRows = Array.from({ length: REVIT_MAX_WORKERS }, (_, ri) => {
        const w = workers[ri];
        const cnt = w && Number(w.count) > 0 ? String(Number(w.count)) : '';
        return `<tr style="height:${col123RowH.toFixed(1)}pt"><td class="rc">${ri + 1}</td><td>${esc(revitSafeText(w ? w.name : ''))}</td><td class="rc">${esc(cnt)}</td></tr>`;
      }).join('');

      const toolRows = Array.from({ length: REVIT_MAX_TOOLS }, (_, ri) => {
        const t = tools[ri] || '';
        const has = String(t).trim().length > 0;
        return `<tr style="height:${col123RowH.toFixed(1)}pt"><td class="rc">${ri + 1}</td><td>${esc(revitSafeText(t))}</td><td class="rchk">${has ? REVIT_CHECK_SVG : ''}</td></tr>`;
      }).join('');

      const matLeftRows = Array.from({ length: 10 }, (_, ri) => {
        const m = materials[ri] || '';
        const has = String(m).trim().length > 0;
        return `<tr style="height:${col123RowH.toFixed(1)}pt"><td class="rc">${ri + 1}</td><td>${esc(revitSafeText(m))}</td><td class="rchk">${has ? REVIT_CHECK_SVG : ''}</td></tr>`;
      }).join('');

      const matRightRows = Array.from({ length: REVIT_MAX_MATERIALS - 10 }, (_, k) => {
        const ri = 10 + k;
        const m = materials[ri] || '';
        const has = String(m).trim().length > 0;
        return `<tr style="height:${matRightRowH.toFixed(1)}pt"><td class="rc">${ri + 1}</td><td>${esc(revitSafeText(m))}</td><td class="rchk">${has ? REVIT_CHECK_SVG : ''}</td></tr>`;
      }).join('');

      const weatherRows = periods.map((p) => `
        <tr style="height:${weatherRowH.toFixed(1)}pt">
          <td style="font-size:${isCompact ? 5.6 : 6.2}pt;padding:${isCompact ? '1.6pt' : '2.5pt'} 2pt">${esc(`${p.start} - ${p.end}`)}</td>
          <td class="rchk">${p.condition === 0 ? REVIT_CHECK_SVG : ''}</td>
          <td class="rchk">${p.condition === 1 ? REVIT_CHECK_SVG : ''}</td>
          <td class="rchk">${p.condition === 2 ? REVIT_CHECK_SVG : ''}</td>
        </tr>`).join('');

      const actRows = Array.from({ length: REVIT_MAX_ACTS }, (_, ri) => {
        const a = acts[ri] || {};
        return `
          <tr style="height:18pt">
            <td class="rc">${ri + 1}</td>
            <td style="padding:3.5pt 4pt">${esc(revitSafeText(a.text || ''))}</td>
            <td class="rc">${esc(revitSafeText(a.volume || ''))}</td>
            <td class="rc">${esc(revitSafeText(a.unit || ''))}</td>
            <td style="padding:3.5pt 4pt">${esc(revitSafeText(revitFormatKendala(ri, a.note || '')))}</td>
          </tr>`;
      }).join('');

      const dataBody = `
        ${renderHeader(dayName, dt)}
        <div class="revit-top-grid">
          <table class="revit-tbl">
            <colgroup><col style="width:18pt" /><col /><col style="width:28pt" /></colgroup>
            <thead><tr style="background:${headerBg};height:18pt"><th>No</th><th>Tenaga Kerja</th><th>Jml</th></tr></thead>
            <tbody>${workerRows}</tbody>
          </table>
          <table class="revit-tbl">
            <colgroup><col style="width:18pt" /><col /><col style="width:20pt" /></colgroup>
            <thead><tr style="background:${headerBg};height:18pt"><th>No</th><th>Alat Digunakan</th><th>Ada</th></tr></thead>
            <tbody>${toolRows}</tbody>
          </table>
          <table class="revit-tbl">
            <colgroup><col style="width:18pt" /><col /><col style="width:20pt" /></colgroup>
            <thead><tr style="background:${headerBg};height:18pt"><th>No</th><th>Material Onsite</th><th>Ada</th></tr></thead>
            <tbody>${matLeftRows}</tbody>
          </table>
          <div class="revit-col4">
            <table class="revit-tbl">
              <colgroup><col style="width:18pt" /><col /><col style="width:20pt" /></colgroup>
              <thead><tr style="background:${headerBg};height:18pt"><th>No</th><th>Material Onsite</th><th>Ada</th></tr></thead>
              <tbody>${matRightRows}</tbody>
            </table>
            <table class="revit-tbl revit-weather-tbl">
              <colgroup><col /><col style="width:24pt" /><col style="width:28pt" /><col style="width:24pt" /></colgroup>
              <thead><tr style="background:${headerBg};height:18pt">
                <th style="font-size:6.5pt;padding:2pt">Cuaca</th>
                <th style="font-size:6pt;padding:2pt 1pt">Cerah</th>
                <th style="font-size:6pt;padding:2pt 1pt">Gerimis</th>
                <th style="font-size:6pt;padding:2pt 1pt">Hujan</th>
              </tr></thead>
              <tbody>${weatherRows}</tbody>
            </table>
          </div>
        </div>
        <table class="revit-tbl revit-acts-tbl">
          <colgroup><col style="width:22pt" /><col /><col style="width:46pt" /><col style="width:46pt" /><col style="width:34%" /></colgroup>
          <thead><tr style="background:${headerBg};height:18pt">
            <th>No</th><th>Kegiatan Pelaksanaan Hari Ini</th><th>Volume</th><th>Satuan</th><th>Kendala / Solusi Saat Pelaksanaan</th>
          </tr></thead>
          <tbody>${actRows}</tbody>
        </table>
        <div class="revit-sig-row">
          <div class="revit-sig-col">
            <div class="revit-sig-top">Mengetahui / Menyetujui,</div>
            <div class="revit-sig-role">Ketua P2SP</div>
            <div class="revit-sig-box">${ttdK ? `<img src="${ttdK}" alt="TTD Ketua" />` : ''}</div>
            <div class="revit-sig-name">${esc(revitSafeText((rev && rev.ketua) || ''))}</div>
          </div>
          <div class="revit-sig-col">
            <div class="revit-sig-top">Dibuat / Diperiksa Oleh,</div>
            <div class="revit-sig-role">Pengawas Lapangan</div>
            <div class="revit-sig-box">${ttdP ? `<img src="${ttdP}" alt="TTD Pengawas" />` : ''}</div>
            <div class="revit-sig-name">${esc(revitSafeText((rev && rev.pengawas) || ''))}</div>
          </div>
        </div>`;
      pages.push({ body: dataBody, footerPrefix: `Laporan Harian ${dayName} (${dateStr})` });

      const slots = getSlots(i) || [];
      for (let start = 0; start < slots.length; start += REVIT_PHOTOS_PER_PAGE) {
        const chunk = slots.slice(start, start + REVIT_PHOTOS_PER_PAGE);
        const cards = chunk.map((s) => {
          const src = resolvePhoto(s.id);
          const aspect = (Number(s.aspect) > 0) ? Number(s.aspect) : REVIT_DEFAULT_ASPECT;
          return `
            <div class="revit-photo-card">
              <div class="revit-photo-label">${esc(revitSafeText(s.label || ''))}</div>
              <div class="revit-photo-box" style="aspect-ratio:${aspect}">
                ${src ? `<img src="${src}" alt="${esc(revitSafeText(s.label || ''))}" />` : '<span class="revit-photo-empty">(Belum ada foto)</span>'}
              </div>
            </div>`;
        }).join('');
        pages.push({
          body: `${renderHeader(dayName, dt)}<div class="revit-photo-grid">${cards}</div>`,
          footerPrefix: `Dokumentasi ${dayName} (${dateStr})`,
        });
      }
    }

    const total = pages.length;
    return pages.map((pg, idx) => `
      <div class="revit-page${idx > 0 ? ' page-break' : ''}">
        <div class="revit-page-body">${pg.body}</div>
        <div class="revit-footer">${esc(`${pg.footerPrefix} - Hal. ${idx + 1}/${total}`)}</div>
      </div>`).join('');
  }

  function buildRevitExcelHtml(title, rev, indices, getSlots, resolvePhoto) {
    const { HARI_NAMA, mondayOf, addDays } = global.SiteApi;
    const mulai = mondayOf((rev && rev.mulai) || new Date());
    const B = '1px solid #000000';
    const NB = 'none';
    const thStyle = `background:#DCE6F2;border:${B};font-weight:bold;text-align:center;vertical-align:middle;font-size:8pt;padding:3px;`;
    const tdC = `border:${B};text-align:center;vertical-align:middle;font-size:8pt;padding:2px 3px;`;
    const tdL = `border:${B};text-align:left;vertical-align:middle;font-size:8pt;padding:2px 4px;`;
    const sp = `border:${NB};width:6pt;`;
    const colgroup = `
      <colgroup>
        <col style="width:22pt" /><col style="width:98pt" /><col style="width:28pt" />
        <col style="width:6pt" />
        <col style="width:22pt" /><col style="width:86pt" /><col style="width:22pt" />
        <col style="width:6pt" />
        <col style="width:22pt" /><col style="width:45pt" /><col style="width:45pt" /><col style="width:22pt" />
        <col style="width:6pt" />
        <col style="width:62pt" /><col style="width:26pt" /><col style="width:30pt" /><col style="width:26pt" />
      </colgroup>`;

    const sections = indices.map((i, dPos) => {
      const day = (rev && rev.days && rev.days[i]) || {};
      const dt = addDays(mulai, i);
      const dayName = HARI_NAMA[i] || `H${i + 1}`;
      const workers = Array.isArray(day.workers) ? day.workers : [];
      const tools = Array.isArray(day.tools) ? day.tools : [];
      const materials = Array.isArray(day.materials) ? day.materials : [];
      const acts = Array.isArray(day.acts) ? day.acts : [];
      const periods = revitGetWeatherPeriods(day);
      const totalTopRows = Math.max(10, 5 + periods.length);

      let topRowsHtml = '';
      for (let r = 0; r < totalTopRows; r++) {
        const w = workers[r];
        const t = tools[r] || '';
        const m = materials[r] || '';
        const left3 = r < 10
          ? `<td style="${tdC}">${r + 1}</td><td style="${tdL}">${esc(revitSafeText(w ? w.name : ''))}</td><td style="${tdC}">${w && Number(w.count) > 0 ? Number(w.count) : ''}</td>` +
            `<td style="${sp}"></td>` +
            `<td style="${tdC}">${r + 1}</td><td style="${tdL}">${esc(revitSafeText(t))}</td><td style="${tdC}">${String(t).trim() ? '✓' : ''}</td>` +
            `<td style="${sp}"></td>` +
            `<td style="${tdC}">${r + 1}</td><td colspan="2" style="${tdL}">${esc(revitSafeText(m))}</td><td style="${tdC}">${String(m).trim() ? '✓' : ''}</td>`
          : `<td colspan="12" style="border:${NB}"></td>`;

        let right4 = '';
        if (r < 4) {
          const mr = materials[10 + r] || '';
          right4 = `<td style="${tdC}">${11 + r}</td><td colspan="2" style="${tdL}">${esc(revitSafeText(mr))}</td><td style="${tdC}">${String(mr).trim() ? '✓' : ''}</td>`;
        } else if (r === 4) {
          right4 = `<th style="${thStyle}">Cuaca</th><th style="${thStyle}font-size:7pt">Cerah</th><th style="${thStyle}font-size:7pt">Gerimis</th><th style="${thStyle}font-size:7pt">Hujan</th>`;
        } else {
          const p = periods[r - 5];
          if (p) {
            right4 = `<td style="${tdL}font-size:7pt">${esc(`${p.start} - ${p.end}`)}</td>` +
              `<td style="${tdC}">${p.condition === 0 ? '✓' : ''}</td>` +
              `<td style="${tdC}">${p.condition === 1 ? '✓' : ''}</td>` +
              `<td style="${tdC}">${p.condition === 2 ? '✓' : ''}</td>`;
          } else {
            right4 = `<td colspan="4" style="border:${NB}"></td>`;
          }
        }
        topRowsHtml += `<tr>${left3}<td style="${sp}"></td>${right4}</tr>`;
      }

      const actRowsHtml = Array.from({ length: REVIT_MAX_ACTS }, (_, r) => {
        const a = acts[r] || {};
        return `<tr>
          <td style="${tdC}">${r + 1}</td>
          <td colspan="5" style="${tdL}">${esc(revitSafeText(a.text || ''))}</td>
          <td colspan="3" style="${tdC}">${esc(revitSafeText(a.volume || ''))}</td>
          <td style="${tdC}">${esc(revitSafeText(a.unit || ''))}</td>
          <td colspan="7" style="${tdL}">${esc(revitSafeText(revitFormatKendala(r, a.note || '')))}</td>
        </tr>`;
      }).join('');

      const slots = getSlots(i) || [];
      let photoRowsHtml = '';
      if (slots.length) {
        photoRowsHtml += `<tr><td colspan="17" style="border:${NB};height:12pt"></td></tr>`;
        photoRowsHtml += `<tr><th colspan="7" style="background:#E8EEF5;border:${B};text-align:left;font-size:8pt;padding:3px 5px">Dokumentasi Foto — Kolom Kiri</th><td style="${sp}"></td><th colspan="9" style="background:#E8EEF5;border:${B};text-align:left;font-size:8pt;padding:3px 5px">Dokumentasi Foto — Kolom Kanan</th></tr>`;
        for (let k = 0; k < slots.length; k += 2) {
          const sl = slots[k];
          const sr = slots[k + 1];
          const lOk = sl && Boolean(resolvePhoto(sl.id));
          const rOk = sr && Boolean(resolvePhoto(sr.id));
          photoRowsHtml += `<tr>
            <td colspan="5" style="background:#F7F9FC;border:${B};font-weight:bold;font-size:7.5pt;padding:3px 5px">${esc(revitSafeText(sl ? sl.label : ''))}</td>
            <td colspan="2" style="${tdC}color:${lOk ? '#111111' : '#777777'}">${sl ? (lOk ? 'Foto terisi (lihat PDF)' : '(Belum ada foto)') : ''}</td>
            <td style="${sp}"></td>
            ${sr
              ? `<td colspan="6" style="background:#F7F9FC;border:${B};font-weight:bold;font-size:7.5pt;padding:3px 5px">${esc(revitSafeText(sr.label || ''))}</td><td colspan="3" style="${tdC}color:${rOk ? '#111111' : '#777777'}">${rOk ? 'Foto terisi (lihat PDF)' : '(Belum ada foto)'}</td>`
              : `<td colspan="9" style="border:${NB}"></td>`}
          </tr>`;
        }
      }

      const mb = (top, bottom) => `background:#F7F9FC;font-size:8pt;padding:2px 4px;border-left:${NB};border-right:${NB};border-top:${top ? B : NB};border-bottom:${bottom ? B : NB};`;
      const metaRows = [
        ['Nama Sekolah', revitSafeText((rev && rev.school) || ''), 'Hari', dayName],
        ['NPSN', revitSafeText((rev && rev.npsn) || ''), 'Tanggal', revitFmtDateLong(dt)],
        ['Kabupaten / Kota', revitSafeText((rev && rev.kab) || ''), 'Minggu Ke-', revitAngkaTerbilang(rev && rev.minggu)],
        ['Provinsi', revitSafeText((rev && rev.prov) || ''), 'Bulan', revitAngkaTerbilang(rev && rev.bulan)],
      ].map((mr, ri) => {
        const t = ri === 0;
        const b = ri === 3;
        return `<tr>
          <td colspan="2" style="${mb(t, b)}border-left:${B};font-weight:bold">${mr[0]}</td>
          <td style="${mb(t, b)}font-weight:bold;text-align:center">:</td>
          <td colspan="6" style="${mb(t, b)}">${esc(mr[1])}</td>
          <td colspan="2" style="${mb(t, b)}font-weight:bold">${mr[2]}</td>
          <td style="${mb(t, b)}font-weight:bold;text-align:center">:</td>
          <td colspan="5" style="${mb(t, b)}border-right:${B}">${esc(mr[3])}</td>
        </tr>`;
      }).join('');

      return `
        ${dPos > 0 ? '<br style="page-break-before:always" />' : ''}
        <table style="border-collapse:collapse;font-family:'Times New Roman',Times,serif;width:574pt">
          ${colgroup}
          <tr><td colspan="17" style="border:${NB};text-align:center;font-size:13pt;font-weight:bold;padding:2px">${REVIT_TITLE}</td></tr>
          <tr><td colspan="17" style="border:${NB};text-align:center;font-size:8.5pt;font-weight:bold;padding:2px 2px 6px">${REVIT_SUBTITLE}</td></tr>
          ${metaRows}
          <tr><td colspan="17" style="border:${NB};height:8pt"></td></tr>
          <tr>
            <th style="${thStyle}">No</th><th style="${thStyle}">Tenaga Kerja</th><th style="${thStyle}">Jml</th>
            <td style="${sp}"></td>
            <th style="${thStyle}">No</th><th style="${thStyle}">Alat Digunakan</th><th style="${thStyle}">Ada</th>
            <td style="${sp}"></td>
            <th style="${thStyle}">No</th><th colspan="2" style="${thStyle}">Material Onsite</th><th style="${thStyle}">Ada</th>
            <td style="${sp}"></td>
            <th style="${thStyle}">No</th><th colspan="2" style="${thStyle}">Material Onsite</th><th style="${thStyle}">Ada</th>
          </tr>
          ${topRowsHtml}
          <tr><td colspan="17" style="border:${NB};height:10pt"></td></tr>
          <tr>
            <th style="${thStyle}">No</th>
            <th colspan="5" style="${thStyle}">Kegiatan Pelaksanaan Hari Ini</th>
            <th colspan="3" style="${thStyle}">Volume</th>
            <th style="${thStyle}">Satuan</th>
            <th colspan="7" style="${thStyle}">Kendala / Solusi Saat Pelaksanaan</th>
          </tr>
          ${actRowsHtml}
          <tr><td colspan="17" style="border:${NB};height:24pt"></td></tr>
          <tr>
            <td colspan="7" style="border:${NB};text-align:center;font-size:8pt">Mengetahui / Menyetujui,</td>
            <td style="${sp}"></td>
            <td colspan="9" style="border:${NB};text-align:center;font-size:8pt">Dibuat / Diperiksa Oleh,</td>
          </tr>
          <tr>
            <td colspan="7" style="border:${NB};text-align:center;font-size:8.5pt;font-weight:bold">Ketua P2SP</td>
            <td style="${sp}"></td>
            <td colspan="9" style="border:${NB};text-align:center;font-size:8.5pt;font-weight:bold">Pengawas Lapangan</td>
          </tr>
          <tr><td colspan="17" style="border:${NB};height:42pt"></td></tr>
          <tr>
            <td colspan="7" style="border:${NB};text-align:center;font-size:8.5pt;font-weight:bold;text-decoration:underline">${esc(revitSafeText((rev && rev.ketua) || ''))}</td>
            <td style="${sp}"></td>
            <td colspan="9" style="border:${NB};text-align:center;font-size:8.5pt;font-weight:bold;text-decoration:underline">${esc(revitSafeText((rev && rev.pengawas) || ''))}</td>
          </tr>
          ${photoRowsHtml}
        </table>`;
    }).join('');

    return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="UTF-8" /><title>${esc(title)}</title>
<style>body{font-family:'Times New Roman',Times,serif;color:#000;} table{border-collapse:collapse;}</style>
</head><body>${sections}</body></html>`;
  }

  async function buildRevitalisasiPdfBlobFromData(rev, indices, getSlots, resolvePhoto, ttdKSrc, ttdPSrc) {
    const { HARI_NAMA, mondayOf, addDays } = global.SiteApi;
    const mulai = mondayOf((rev && rev.mulai) || new Date());
    const [ketuaImg, pengawasImg] = await Promise.all([loadImgSafe(ttdKSrc), loadImgSafe(ttdPSrc)]);
    const headerBg = '#DCE6F2';
    const pages = [];

    for (const i of indices) {
      const day = (rev && rev.days && rev.days[i]) || {};
      const dt = addDays(mulai, i);
      const dayName = HARI_NAMA[i] || `H${i + 1}`;
      const dateStr = revitFmtDateLong(dt);

      // 1. Halaman Data Harian
      const dataPg = createRevitPageCanvas();
      const ctx = dataPg.ctx;
      let y = drawRevitHeader(ctx, rev, dayName, dt) + 8;

      const workers = Array.isArray(day.workers) ? day.workers : [];
      const tools = Array.isArray(day.tools) ? day.tools : [];
      const materials = Array.isArray(day.materials) ? day.materials : [];
      const acts = Array.isArray(day.acts) ? day.acts : [];
      const periods = revitGetWeatherPeriods(day);

      const weatherCount = Math.max(1, Math.min(REVIT_MAX_WEATHER, periods.length));
      const isCompact = weatherCount > 5;
      const weatherRowH = isCompact ? 11.6 : 14.0;
      const matRightRowH = isCompact ? 13.0 : 16.5;
      const headerH = 18.0;
      const totalCol4H = headerH + 4 * matRightRowH + headerH + weatherCount * weatherRowH;
      const col123RowH = (totalCol4H - headerH) / 10.0;

      const gap = 4.0;
      const avail = REVIT_USABLE_W - gap * 3;
      const w1 = avail * 0.27;
      const w2 = avail * 0.23;
      const w3 = avail * 0.24;
      const w4 = avail * 0.26;

      const x1 = REVIT_MARGIN;
      const x2 = x1 + w1 + gap;
      const x3 = x2 + w2 + gap;
      const x4 = x3 + w3 + gap;

      const y1 = drawRevitTable(ctx, x1, y, w1, [{ fixed: 18 }, { flex: 1 }, { fixed: 28 }], [
        { bg: headerBg, minHeight: headerH, cells: [{ text: 'No', bold: true, align: 'center' }, { text: 'Tenaga Kerja', bold: true, align: 'center' }, { text: 'Jml', bold: true, align: 'center' }] },
        ...Array.from({ length: REVIT_MAX_WORKERS }, (_, ri) => {
          const w = workers[ri];
          const cnt = w && Number(w.count) > 0 ? String(Number(w.count)) : '';
          return {
            minHeight: col123RowH,
            cells: [{ text: String(ri + 1), align: 'center' }, { text: w ? w.name : '' }, { text: cnt, align: 'center' }],
          };
        }),
      ]);

      const y2 = drawRevitTable(ctx, x2, y, w2, [{ fixed: 18 }, { flex: 1 }, { fixed: 20 }], [
        { bg: headerBg, minHeight: headerH, cells: [{ text: 'No', bold: true, align: 'center' }, { text: 'Alat Digunakan', bold: true, align: 'center' }, { text: 'Ada', bold: true, align: 'center' }] },
        ...Array.from({ length: REVIT_MAX_TOOLS }, (_, ri) => {
          const t = tools[ri] || '';
          return {
            minHeight: col123RowH,
            cells: [{ text: String(ri + 1), align: 'center' }, { text: t }, { check: String(t).trim().length > 0 }],
          };
        }),
      ]);

      const y3 = drawRevitTable(ctx, x3, y, w3, [{ fixed: 18 }, { flex: 1 }, { fixed: 20 }], [
        { bg: headerBg, minHeight: headerH, cells: [{ text: 'No', bold: true, align: 'center' }, { text: 'Material Onsite', bold: true, align: 'center' }, { text: 'Ada', bold: true, align: 'center' }] },
        ...Array.from({ length: 10 }, (_, ri) => {
          const m = materials[ri] || '';
          return {
            minHeight: col123RowH,
            cells: [{ text: String(ri + 1), align: 'center' }, { text: m }, { check: String(m).trim().length > 0 }],
          };
        }),
      ]);

      const y4Mid = drawRevitTable(ctx, x4, y, w4, [{ fixed: 18 }, { flex: 1 }, { fixed: 20 }], [
        { bg: headerBg, minHeight: headerH, cells: [{ text: 'No', bold: true, align: 'center' }, { text: 'Material Onsite', bold: true, align: 'center' }, { text: 'Ada', bold: true, align: 'center' }] },
        ...Array.from({ length: REVIT_MAX_MATERIALS - 10 }, (_, k) => {
          const ri = 10 + k;
          const m = materials[ri] || '';
          return {
            minHeight: matRightRowH,
            cells: [{ text: String(ri + 1), align: 'center' }, { text: m }, { check: String(m).trim().length > 0 }],
          };
        }),
      ]);

      const y4 = drawRevitTable(ctx, x4, y4Mid, w4, [{ flex: 1 }, { fixed: 24 }, { fixed: 28 }, { fixed: 24 }], [
        {
          bg: headerBg,
          minHeight: headerH,
          cells: [
            { text: 'Cuaca', bold: true, align: 'center', fontSize: 6.5, padX: 2, padY: 2 },
            { text: 'Cerah', bold: true, align: 'center', fontSize: 6.0, padX: 1, padY: 2 },
            { text: 'Gerimis', bold: true, align: 'center', fontSize: 6.0, padX: 1, padY: 2 },
            { text: 'Hujan', bold: true, align: 'center', fontSize: 6.0, padX: 1, padY: 2 },
          ],
        },
        ...periods.map((p) => ({
          minHeight: weatherRowH,
          cells: [
            { text: `${p.start} - ${p.end}`, fontSize: isCompact ? 5.6 : 6.2, padX: 2, padY: isCompact ? 1.6 : 2.5 },
            { check: p.condition === 0 },
            { check: p.condition === 1 },
            { check: p.condition === 2 },
          ],
        })),
      ]);

      y = Math.max(y1, y2, y3, y4) + 10;

      // Tabel Kegiatan Pelaksanaan Hari Ini (10 baris)
      y = drawRevitTable(ctx, REVIT_MARGIN, y, REVIT_USABLE_W, [
        { fixed: 22 }, { flex: 4 }, { fixed: 46 }, { fixed: 46 }, { flex: 3 },
      ], [
        {
          bg: headerBg,
          minHeight: 18.0,
          cells: [
            { text: 'No', bold: true, align: 'center' },
            { text: 'Kegiatan Pelaksanaan Hari Ini', bold: true, align: 'center' },
            { text: 'Volume', bold: true, align: 'center' },
            { text: 'Satuan', bold: true, align: 'center' },
            { text: 'Kendala / Solusi Saat Pelaksanaan', bold: true, align: 'center' },
          ],
        },
        ...Array.from({ length: REVIT_MAX_ACTS }, (_, ri) => {
          const a = acts[ri] || {};
          return {
            minHeight: 18.0,
            cells: [
              { text: String(ri + 1), align: 'center' },
              { text: a.text || '', padX: 4, padY: 3.5 },
              { text: a.volume || '', align: 'center' },
              { text: a.unit || '', align: 'center' },
              { text: revitFormatKendala(ri, a.note || ''), padX: 4, padY: 3.5 },
            ],
          };
        }),
      ]);

      // Tanda tangan (selisih 2 cm + 12pt padding atas sesuai lib/pdf_filler.dart, jaga agar tidak menabrak footer)
      const sigBlockH = 92;
      const footerTop = REVIT_PT_H - REVIT_MARGIN - 12;
      const preferredSigY = y + 56.7 + 12;
      if (preferredSigY + sigBlockH <= footerTop) {
        drawRevitSignatures(ctx, preferredSigY, rev, ketuaImg, pengawasImg);
        pages.push({ canvas: dataPg.canvas, footerPrefix: `Laporan Harian ${dayName} (${dateStr})` });
      } else if (y + 12 + sigBlockH <= footerTop) {
        drawRevitSignatures(ctx, footerTop - sigBlockH, rev, ketuaImg, pengawasImg);
        pages.push({ canvas: dataPg.canvas, footerPrefix: `Laporan Harian ${dayName} (${dateStr})` });
      } else {
        pages.push({ canvas: dataPg.canvas, footerPrefix: `Laporan Harian ${dayName} (${dateStr})` });
        const sigPg = createRevitPageCanvas();
        const sy = drawRevitHeader(sigPg.ctx, rev, dayName, dt) + 24;
        drawRevitSignatures(sigPg.ctx, sy, rev, ketuaImg, pengawasImg);
        pages.push({ canvas: sigPg.canvas, footerPrefix: `Laporan Harian ${dayName} (${dateStr})` });
      }

      // 2. Halaman Dokumentasi Foto (maksimal 8 foto per halaman = 4 baris x 2 kolom)
      const slots = getSlots(i) || [];
      for (let start = 0; start < slots.length; start += REVIT_PHOTOS_PER_PAGE) {
        const chunk = slots.slice(start, start + REVIT_PHOTOS_PER_PAGE);
        const imgs = await Promise.all(chunk.map((s) => loadImgSafe(resolvePhoto(s.id))));
        const pg = createRevitPageCanvas();
        const pctx = pg.ctx;
        let py = drawRevitHeader(pctx, rev, dayName, dt) + 6;

        for (let k = 0; k < chunk.length; k += 2) {
          const lh = drawRevitPhotoCard(pctx, REVIT_MARGIN, py, chunk[k], imgs[k]);
          let rh = 0;
          if (k + 1 < chunk.length) {
            rh = drawRevitPhotoCard(pctx, REVIT_MARGIN + REVIT_SLOT_W + REVIT_SLOT_GAP, py, chunk[k + 1], imgs[k + 1]);
          }
          py += Math.max(lh, rh) + 4;
        }
        pages.push({ canvas: pg.canvas, footerPrefix: `Dokumentasi ${dayName} (${dateStr})` });
      }
    }

    const total = pages.length;
    for (let pi = 0; pi < total; pi++) {
      const fctx = pages[pi].canvas.getContext('2d');
      fctx.fillStyle = '#757575';
      revitSetFont(fctx, 7, false);
      fctx.textAlign = 'right';
      fctx.textBaseline = 'bottom';
      fctx.fillText(`${pages[pi].footerPrefix} - Hal. ${pi + 1}/${total}`, REVIT_PT_W - REVIT_MARGIN, REVIT_PT_H - REVIT_MARGIN);
    }

    return buildPdfBlobFromCanvases(pages.map((p) => p.canvas), { quality: 0.90 });
  }

  async function buildRevitalisasiPdfBlob(client, activeSlotsFn, { dayIndex = null } = {}) {
    const rev = client.workspace.revitalisasi;
    const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
    const ttdK = rev.sigKetuaMode === 'custom' ? photoSrcOf(client, 'revit', 'ttd_ketua') : '';
    const ttdP = rev.sigPengawasMode === 'custom' ? photoSrcOf(client, 'revit', 'ttd_pengawas') : '';
    const getSlots = typeof activeSlotsFn === 'function'
      ? (i) => activeSlotsFn(i)
      : (i) => resolveRevitSlotsFromData(rev, client && client.revitConfig, i);
    return buildRevitalisasiPdfBlobFromData(
      rev,
      indices,
      getSlots,
      (slotId) => photoSrcOf(client, 'revit', slotId),
      ttdK,
      ttdP,
    );
  }

  async function exportRevitalisasiData(rev, getSlots, resolvePhoto, ttdK, ttdP, { dayIndex = null, format = 'pdf', modalRoot = null } = {}) {
    const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
    const label = revitExportFilename(rev, dayIndex);
    if (format === 'xls') {
      const rawHtml = buildRevitExcelHtml(label, rev, indices, getSlots, resolvePhoto);
      return downloadExcelHtml(`${label}.xls`, label, '', modalRoot, { rawHtml });
    }
    if (format === 'print') {
      const html = buildRevitPrintHtml(rev, indices, getSlots, resolvePhoto, ttdK, ttdP);
      printInPage(label, html);
      return null;
    }
    const pdfBlob = await buildRevitalisasiPdfBlobFromData(rev, indices, getSlots, resolvePhoto, ttdK, ttdP);
    showDownloadReadyModal(modalRoot, {
      blob: pdfBlob,
      filename: `${label}.pdf`,
      mimeType: 'application/pdf',
      title: label,
      summary: `PDF Laporan Revitalisasi (${dayIndex != null ? '1 Hari' : '7 Hari'}) lengkap foto & TTD`,
    });
    return pdfBlob;
  }

  async function exportRevitalisasi(client, activeSlotsFn, { dayIndex = null, format = 'pdf', modalRoot = null } = {}) {
    const rev = client.workspace.revitalisasi;
    const ttdK = rev.sigKetuaMode === 'custom' ? photoSrcOf(client, 'revit', 'ttd_ketua') : '';
    const ttdP = rev.sigPengawasMode === 'custom' ? photoSrcOf(client, 'revit', 'ttd_pengawas') : '';
    const getSlots = typeof activeSlotsFn === 'function'
      ? (i) => activeSlotsFn(i)
      : (i) => resolveRevitSlotsFromData(rev, client && client.revitConfig, i);
    return exportRevitalisasiData(
      rev,
      getSlots,
      (slotId) => photoSrcOf(client, 'revit', slotId),
      ttdK,
      ttdP,
      { dayIndex, format, modalRoot },
    );
  }

  async function exportRehab(client, { dayIndex = null, format = 'pdf', modalRoot = null } = {}) {
    const { HARI_NAMA, mondayOf, addDays, formatDisplayDateId } = global.SiteApi;
    const reh = client.workspace.rehabilitasi;
    const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
    const title = safeFilename(`Rehabilitasi_M${reh.minggu}${dayIndex != null ? `_H${dayIndex + 1}` : '_Lengkap'}`);

    if (format === 'xls' || format === 'print') {
      const headerHtml = `<h1>LAPORAN REHABILITASI — MINGGU ${esc(reh.minggu)}</h1>
        <table class="meta"><tr><td><strong>Instansi</strong></td><td>: ${esc(reh.instansi)}</td><td><strong>No. SPK</strong></td><td>: ${esc(reh.nomorSpk)}</td></tr>
        <tr><td><strong>Pekerjaan</strong></td><td>: ${esc(reh.namaPekerjaan)}</td><td><strong>Nilai Kontrak</strong></td><td>: ${esc(reh.nilaiKontrak)}</td></tr></table>`;
      const daysHtml = indices.map((i) => {
        const d = reh.days[i] || {};
        const dt = addDays(mondayOf(reh.mulai), i);
        const photos = format === 'print'
          ? (reh.photoLabels || []).map((lbl, si) => ({ lbl, src: photoSrcOf(client, 'rehab', `rehab_H${i + 1}_${si + 1}`) })).filter((x) => x.src)
          : [];
        return `<h2>${esc(HARI_NAMA[i])} (${esc(formatDisplayDateId(dt))}) ${d.isLibur ? '— LIBUR' : ''}</h2>
          <table class="grid">
            <tr><th>Tenaga Kerja</th><td>${esc((d.workers || []).map((w) => `${w.name}: ${w.count}`).join(', ') || '-')}</td></tr>
            <tr><th>Cuaca</th><td>Baik: ${esc(d.cuacaBaik || '-')} | Hujan: ${esc(d.cuacaHujan || '-')}</td></tr>
            <tr><th>Kegiatan</th><td>${esc((d.activities || []).join('; ') || '-')}</td></tr>
            <tr><th>Alat &amp; Bahan</th><td>${esc((d.tools || []).join(', ') || '-')} | ${esc((d.materials || []).map((m) => `${m.jenis} (${m.diterima} ${m.satuan})`).join(', ') || '-')}</td></tr>
            <tr><th>Catatan</th><td>${esc(d.catatan || '-')}</td></tr>
          </table>
          ${photos.length ? `<div class="photo-grid">${photos.map((p) => `<div class="pbox"><img src="${p.src}" /><div class="pcap">${esc(p.lbl)}</div></div>`).join('')}</div>` : ''}`;
      }).join('');
      if (format === 'xls') return downloadExcelHtml(`${title}.xls`, title, headerHtml + daysHtml, modalRoot);
      printInPage(title, headerHtml + daysHtml);
      return null;
    }

    const composer = new A4PageComposer(`Rehabilitasi — Minggu ${reh.minggu}`);
    for (let idx = 0; idx < indices.length; idx++) {
      const i = indices[idx];
      if (idx > 0) composer.newPage();
      const d = reh.days[i] || {};
      const dt = addDays(mondayOf(reh.mulai), i);
      composer.addBanner(
        `LAPORAN REHABILITASI — ${HARI_NAMA[i]} (MINGGU ${reh.minggu})`,
        `${reh.namaPekerjaan || 'Rehabilitasi'} • ${formatDisplayDateId(dt)}`,
        [
          ['Instansi', reh.instansi || '-'],
          ['No. SPK', reh.nomorSpk || '-'],
          ['Lokasi', `${reh.lokasi || '-'} (${reh.tahun || ''})`],
          ['Nilai Kontrak', reh.nilaiKontrak || '-'],
          ['Pengawas', reh.pengawasLapangan || reh.konsultanPengawas || '-'],
          ['Pelaksana', reh.pelaksanaLapangan || reh.kontraktorPelaksana || '-'],
        ],
      );
      composer.addSectionTitle(`Ringkasan Harian ${HARI_NAMA[i]} ${d.isLibur ? '(HARI LIBUR)' : ''}`);
      composer.addTable(
        ['Bagian', 'Uraian'],
        [
          ['Tenaga Kerja', (d.workers || []).map((w) => `${w.name}: ${w.count} org`).join(', ') || '-'],
          ['Cuaca', `Baik: ${d.cuacaBaik || '-'} | Hujan: ${d.cuacaHujan || '-'}`],
          ['Kegiatan', (d.activities || []).join('\n') || '-'],
          ['Bahan', (d.materials || []).map((m) => `${m.jenis} (${m.diterima} ${m.satuan})`).join(', ') || '-'],
          ['Alat Kerja', (d.tools || []).join(', ') || '-'],
          ['Catatan', d.catatan || '-'],
        ],
        [2.4, 7.6],
      );
      const photos = (reh.photoLabels || [])
        .map((lbl, si) => ({ label: lbl, src: photoSrcOf(client, 'rehab', `rehab_H${i + 1}_${si + 1}`) }))
        .filter((x) => x.src);
      if (photos.length) {
        composer.addSectionTitle(`Dokumentasi Foto (${photos.length} Foto)`);
        await composer.addPhotoGrid(photos, 2);
      }
    }
    const pdfBlob = composer.finalizePdfBlob();
    showDownloadReadyModal(modalRoot, {
      blob: pdfBlob,
      filename: `${title}.pdf`,
      mimeType: 'application/pdf',
      title,
      summary: 'PDF Laporan Rehabilitasi lengkap foto lapangan',
    });
    return pdfBlob;
  }

  async function exportDailyDoc(client, { format = 'pdf', modalRoot = null } = {}) {
    const dd = client.workspace.dailyDoc;
    const { formatDisplayDateId } = global.SiteApi;
    const title = safeFilename(`Dokumentasi_Harian_${dd.tanggal}`);

    if (format === 'xls' || format === 'print') {
      const html = (dd.pages || []).map((pg, idx) => `
        ${idx > 0 ? '<div class="page-break"></div>' : ''}
        <h1>DOKUMENTASI KEGIATAN HARIAN — HALAMAN ${pg.pageIndex}</h1>
        <table class="meta"><tr><td><strong>Pekerjaan</strong></td><td>: ${esc(dd.pekerjaan)}</td><td><strong>Tanggal</strong></td><td>: ${esc(formatDisplayDateId(dd.tanggal))}</td></tr></table>
        ${format === 'print'
          ? `<div class="photo-grid cols3">${pg.slots.map((s, si) => {
              const src = photoSrcOf(client, 'daily_doc', s.slotId);
              return `<div class="pbox">${src ? `<img src="${src}" />` : '<div style="height:90px;background:#F1F5F9"></div>'}<div class="pcap">${esc(s.caption || `Foto ${si + 1}`)}</div></div>`;
            }).join('')}</div>`
          : `<table class="grid"><thead><tr><th>No</th><th>Slot</th><th>Keterangan</th><th>Catatan</th></tr></thead><tbody>${pg.slots.map((s, si) => `<tr><td>${si + 1}</td><td>${esc(s.slotId)}</td><td>${esc(s.caption)}</td><td>${esc(s.note)}</td></tr>`).join('')}</tbody></table>`
        }`).join('');
      if (format === 'xls') return downloadExcelHtml(`${title}.xls`, title, html, modalRoot);
      printInPage(title, html);
      return null;
    }

    const composer = new A4PageComposer(`Dokumentasi Harian — ${formatDisplayDateId(dd.tanggal)}`);
    for (let idx = 0; idx < (dd.pages || []).length; idx++) {
      const pg = dd.pages[idx];
      if (idx > 0) composer.newPage();
      composer.addBanner(
        `DOKUMENTASI KEGIATAN HARIAN (HAL ${pg.pageIndex})`,
        `${dd.pekerjaan || '-'} • ${formatDisplayDateId(dd.tanggal)}`,
        [
          ['Lokasi', `${dd.lokasi || '-'} (${dd.tahun || ''})`],
          ['Bagian', pg.sectionTitle || '-'],
        ],
      );
      const items = (pg.slots || []).map((s, si) => ({
        label: s.caption || `Foto ${si + 1}`,
        note: s.note || '',
        src: photoSrcOf(client, 'daily_doc', s.slotId),
      }));
      await composer.addPhotoGrid(items, 2);
    }
    const pdfBlob = composer.finalizePdfBlob();
    showDownloadReadyModal(modalRoot, {
      blob: pdfBlob,
      filename: `${title}.pdf`,
      mimeType: 'application/pdf',
      title,
      summary: `PDF Dokumentasi Harian (${(dd.pages || []).length} halaman)`,
    });
    return pdfBlob;
  }

  async function exportP050100(client, { format = 'pdf', modalRoot = null } = {}) {
    const p0 = client.workspace.progress050100;
    const { formatDisplayDateId } = global.SiteApi;
    const hdr = p0.colHeaders || ['0%', '50%', '100%'];
    const title = safeFilename(`Dokumentasi_0_50_100_${p0.tanggal}`);

    if (format === 'xls' || format === 'print') {
      const html = (p0.pages || []).map((pg, idx) => `
        ${idx > 0 ? '<div class="page-break"></div>' : ''}
        <h1>DOKUMENTASI PROGRES 0% 50% 100% — HAL ${pg.pageIndex}</h1>
        <table class="grid"><thead><tr><th>Titik</th><th>${esc(hdr[0])}</th><th>${esc(hdr[1])}</th><th>${esc(hdr[2])}</th></tr></thead>
        <tbody>${(pg.titiks || []).map((t) => `<tr><td>${esc(t.label)}</td>${[t.slotCol1, t.slotCol2, t.slotCol3].map((sid) => {
          const src = format === 'print' ? photoSrcOf(client, 'p050100', sid) : '';
          return `<td>${src ? `<img src="${src}" style="width:100%;max-height:130px;object-fit:cover" />` : esc(sid)}</td>`;
        }).join('')}</tr>`).join('')}</tbody></table>`).join('');
      if (format === 'xls') return downloadExcelHtml(`${title}.xls`, title, html, modalRoot);
      printInPage(title, html);
      return null;
    }

    const composer = new A4PageComposer(`Dokumentasi 0% 50% 100% — ${formatDisplayDateId(p0.tanggal)}`);
    for (let idx = 0; idx < (p0.pages || []).length; idx++) {
      const pg = p0.pages[idx];
      if (idx > 0) composer.newPage();
      composer.addBanner(
        `DOKUMENTASI PROGRES 0% 50% 100% (HAL ${pg.pageIndex})`,
        `${p0.pekerjaan || '-'} • ${formatDisplayDateId(p0.tanggal)}`,
        [['Lokasi', `${p0.lokasi || '-'} (${p0.tahun || ''})`]],
      );
      for (const t of (pg.titiks || [])) {
        composer.addSectionTitle(t.label || 'Titik Pengamatan');
        await composer.addPhotoGrid([
          { label: hdr[0] || '0%', src: photoSrcOf(client, 'p050100', t.slotCol1) },
          { label: hdr[1] || '50%', src: photoSrcOf(client, 'p050100', t.slotCol2) },
          { label: hdr[2] || '100%', src: photoSrcOf(client, 'p050100', t.slotCol3) },
        ], 3);
      }
    }
    const pdfBlob = composer.finalizePdfBlob();
    showDownloadReadyModal(modalRoot, {
      blob: pdfBlob,
      filename: `${title}.pdf`,
      mimeType: 'application/pdf',
      title,
      summary: 'PDF Dokumentasi 0% 50% 100%',
    });
    return pdfBlob;
  }

  async function exportCustomFree(client, cp, { format = 'pdf', modalRoot = null } = {}) {
    const data = cp.customData || {};
    const cols = data.columns || [];
    const rows = data.rows || [];
    const scope = `custom/${cp.id}`;
    const title = safeFilename(`Custom_${cp.name}`);

    if (format === 'xls' || format === 'print') {
      const photos = format === 'print'
        ? (data.photoLabels || []).map((lbl, i) => ({ lbl, src: photoSrcOf(client, scope, `custom_${cp.id}_${i + 1}`) })).filter((x) => x.src)
        : [];
      const html = `<h1>${esc(cp.name)}</h1>
        <table class="grid"><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((r) => `<tr>${cols.map((_, ci) => `<td>${esc(r[ci] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table>
        ${photos.length ? `<div class="photo-grid">${photos.map((p) => `<div class="pbox"><img src="${p.src}" /><div class="pcap">${esc(p.lbl)}</div></div>`).join('')}</div>` : ''}`;
      if (format === 'xls') return downloadExcelHtml(`${title}.xls`, title, html, modalRoot);
      printInPage(title, html);
      return null;
    }

    const composer = new A4PageComposer(cp.name);
    composer.addBanner(cp.name, cp.institution || 'Program Custom', [
      ['Minggu Ke', String(data.weekNumber || 1)],
      ['Catatan', data.notes || '-'],
    ]);
    if (cols.length) composer.addTable(cols, rows.map((r) => cols.map((_, ci) => r[ci] || '')));
    const photos = (data.photoLabels || [])
      .map((lbl, i) => ({ label: lbl, src: photoSrcOf(client, scope, `custom_${cp.id}_${i + 1}`) }))
      .filter((x) => x.src);
    if (photos.length) {
      composer.addSectionTitle(`Dokumentasi Foto (${photos.length})`);
      await composer.addPhotoGrid(photos, 2);
    }
    await composer.addSignatures('Ketua / Pelaksana', data.leaderName, '', 'Pengawas', data.supervisorName, '');
    const pdfBlob = composer.finalizePdfBlob();
    showDownloadReadyModal(modalRoot, {
      blob: pdfBlob,
      filename: `${title}.pdf`,
      mimeType: 'application/pdf',
      title,
      summary: `PDF Program Custom ${cp.name}`,
    });
    return pdfBlob;
  }

  /** Ekspor laporan kiriman dari Panel Admin ke PDF asli / Excel. */
  async function exportAdminSubmission(sub, { format = 'pdf', modalRoot = null, client = null } = {}) {
    const thumbs = (sub && sub.payloadJson && sub.payloadJson.photoThumbnails) || {};
    const isRevit = sub &&
      (sub.programType === 'revitalisasi' || String(sub.programName || '').toLowerCase() === 'revitalisasi') &&
      sub.payloadJson &&
      Array.isArray(sub.payloadJson.days);

    if (isRevit) {
      const rev = {
        ...sub.payloadJson,
        minggu: sub.payloadJson.minggu != null ? sub.payloadJson.minggu : (sub.weekNumber || 1),
      };
      const idMatch = /_H([1-7])(?:$|_)/i.exec(String(sub.id || ''));
      const dayIndex = idMatch ? Number(idMatch[1]) - 1 : null;
      const toSrc = (raw) => {
        if (!raw || typeof raw !== 'string') return '';
        return raw.startsWith('data:') ? raw : `data:image/jpeg;base64,${raw}`;
      };
      const resolvePhoto = (slotId) => toSrc(
        thumbs[slotId] || thumbs[`${slotId}.jpg`] || thumbs[`${slotId}.png`] || '',
      );
      const ttdK = rev.sigKetuaMode === 'custom' ? resolvePhoto('ttd_ketua') : '';
      const ttdP = rev.sigPengawasMode === 'custom' ? resolvePhoto('ttd_pengawas') : '';
      const cfg = client && client.revitConfig ? client.revitConfig : null;
      return exportRevitalisasiData(
        rev,
        (i) => resolveRevitSlotsFromData(rev, cfg, i),
        resolvePhoto,
        ttdK,
        ttdP,
        { dayIndex, format, modalRoot },
      );
    }

    const title = safeFilename(`Laporan_${sub.username || 'user'}_${sub.programType || 'proyek'}_M${sub.weekNumber || 1}`);
    const keys = Object.keys(thumbs);
    if (format === 'xls') {
      const html = `<h1>${esc(sub.title || sub.programName)}</h1>
        <table class="grid">
          <tr><th>Pelaksana</th><td>${esc(sub.displayName || sub.username)} (@${esc(sub.username)})</td></tr>
          <tr><th>Program</th><td>${esc(sub.programName || sub.programType)}</td></tr>
          <tr><th>Minggu</th><td>${esc(sub.weekNumber || 1)}</td></tr>
          <tr><th>Perangkat</th><td>${esc(sub.deviceName || sub.deviceId || '-')}</td></tr>
          <tr><th>Ringkasan</th><td>${esc(sub.summary || '-')}</td></tr>
          <tr><th>Jumlah Foto</th><td>${keys.length}</td></tr>
        </table>`;
      return downloadExcelHtml(`${title}.xls`, title, html, modalRoot);
    }
    const composer = new A4PageComposer(`Admin — ${sub.title || sub.programName}`);
    composer.addBanner(
      sub.title || sub.programName || 'Laporan Masuk',
      `${sub.displayName || sub.username} (@${sub.username}) • Minggu ${sub.weekNumber || 1}`,
      [
        ['Program', sub.programName || sub.programType || '-'],
        ['Perangkat', sub.deviceName || sub.deviceId || '-'],
        ['Ringkasan', sub.summary || '-'],
        ['Diperbarui', String(sub.updatedAt || '').slice(0, 16).replace('T', ' ')],
      ],
    );
    if (keys.length) {
      composer.addSectionTitle(`Lampiran Foto (${keys.length})`);
      await composer.addPhotoGrid(
        keys.map((k) => ({ label: k, src: `data:image/jpeg;base64,${thumbs[k]}` })),
        2,
      );
    }
    const pdfBlob = composer.finalizePdfBlob();
    showDownloadReadyModal(modalRoot, {
      blob: pdfBlob,
      filename: `${title}.pdf`,
      mimeType: 'application/pdf',
      title,
      summary: `PDF Kiriman Admin (${keys.length} foto)`,
    });
    return pdfBlob;
  }

  /**
   * Modal pilihan Ekspor Excel / PDF yang seragam di seluruh modul (persis Android export_ui.dart).
   */
  function openExportModal({ modalRoot, title, showDayOption = false, dayLabel = 'Hari Ini', onRun }) {
    let scopeMode = showDayOption ? 'day' : 'all';

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="row-between">
            <strong style="font-size:16px">📥 Ekspor Excel / PDF</strong>
            <button id="exp-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="muted">${esc(title)}</div>
          ${showDayOption ? `
            <div class="tabs">
              <button class="tab-btn active" data-escp="day">${esc(dayLabel)} Saja</button>
              <button class="tab-btn" data-escp="all">1 Minggu Penuh (H1–H7)</button>
            </div>` : ''}
          <div class="stack">
            <button id="exp-pdf" class="btn btn-primary btn-block">📄 Unduh PDF Asli (.pdf — Foto + TTD)</button>
            <button id="exp-xls" class="btn btn-success btn-block">📊 Unduh Excel (.xls)</button>
            <button id="exp-print" class="btn btn-outline btn-block">🖨️ Cetak Langsung / AirPrint Safari</button>
          </div>
          <div id="exp-busy" class="row hidden"><span class="spinner spinner-dark"></span><span>Menyusun berkas laporan...</span></div>
        </div>
      </div>`;

    modalRoot.querySelector('#exp-close').onclick = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelectorAll('[data-escp]').forEach((b) => {
      b.onclick = () => {
        scopeMode = b.getAttribute('data-escp');
        modalRoot.querySelectorAll('[data-escp]').forEach((x) => x.classList.toggle('active', x === b));
      };
    });

    const trigger = async (format) => {
      const busy = modalRoot.querySelector('#exp-busy');
      if (busy) busy.classList.remove('hidden');
      try {
        if (format === 'print') modalRoot.innerHTML = '';
        await onRun({ format, scopeMode });
      } catch (e) {
        if (busy) busy.classList.add('hidden');
        alert(`Gagal mengekspor laporan: ${e && e.message ? e.message : e}`);
      }
    };

    modalRoot.querySelector('#exp-pdf').onclick = () => trigger('pdf');
    modalRoot.querySelector('#exp-xls').onclick = () => trigger('xls');
    modalRoot.querySelector('#exp-print').onclick = () => trigger('print');
  }

  global.SiteExport = {
    A4PageComposer,
    buildPdfBlobFromCanvases,
    showDownloadReadyModal,
    printInPage,
    downloadExcelHtml,
    downloadBlob,
    openExportModal,
    exportRevitalisasi,
    exportRehab,
    exportDailyDoc,
    exportP050100,
    exportCustomFree,
    exportAdminSubmission,
  };
})(window);
