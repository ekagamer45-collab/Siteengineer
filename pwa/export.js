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
  function buildPdfBlobFromCanvases(canvases) {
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

      const dataUrl = c.toDataURL('image/jpeg', 0.86);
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

  function downloadExcelHtml(filename, title, tableHtml, modalRoot = null) {
    const blob = buildExcelBlob(title, tableHtml);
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
    const entry = client.workspace.photos[global.SiteApi.photoManifestKey(scope, `${slotId}.jpg`)];
    if (!entry || entry.deleted) return '';
    if (entry.hdDataUrl) return entry.hdDataUrl;
    if (entry.thumbBase64) return `data:image/jpeg;base64,${entry.thumbBase64}`;
    return '';
  }

  function buildRevitDayHtml(client, rev, dayIdx, slots, { includePhotos = true } = {}) {
    const { HARI_NAMA, CUACA_NAMA, mondayOf, addDays, formatDisplayDateId } = global.SiteApi;
    const day = rev.days[dayIdx] || {};
    const dt = addDays(mondayOf(rev.mulai), dayIdx);
    const ttdK = rev.sigKetuaMode === 'custom' ? photoSrcOf(client, 'revit', 'ttd_ketua') : '';
    const ttdP = rev.sigPengawasMode === 'custom' ? photoSrcOf(client, 'revit', 'ttd_pengawas') : '';
    const cuacaStr = (day.weatherPeriods || []).map((w) => `${w.start || '07:00'}–${w.end || '16:00'}: ${CUACA_NAMA[w.condition] || '-'}`).join('; ') || '-';
    const workersRows = (day.workers || []).map((w, i) => `<tr><td>${i + 1}</td><td>${esc(w.name)}</td><td>${esc(w.count)} orang</td></tr>`).join('');
    const actsRows = (day.acts || []).length
      ? (day.acts || []).map((a, i) => `<tr><td>${i + 1}</td><td>${esc(a.text)}</td><td>${esc(`${a.volume || ''} ${a.unit || ''}`.trim())}</td><td>${esc(a.note || '')}</td></tr>`).join('')
      : '<tr><td colspan="4">Belum ada kegiatan dicatat</td></tr>';
    const filledPhotos = includePhotos ? slots.map((s) => ({ ...s, src: photoSrcOf(client, 'revit', s.id) })).filter((s) => s.src) : [];

    return `
      <h1>LAPORAN HARIAN REVITALISASI — ${esc(HARI_NAMA[dayIdx])} (H${dayIdx + 1})</h1>
      <table class="meta">
        <tr><td><strong>Sekolah</strong></td><td>: ${esc(rev.school)} (NPSN: ${esc(rev.npsn)})</td><td><strong>Hari / Tgl</strong></td><td>: ${esc(formatDisplayDateId(dt))}</td></tr>
        <tr><td><strong>Wilayah</strong></td><td>: ${esc(rev.kab)}, ${esc(rev.prov)}</td><td><strong>Minggu / Bulan</strong></td><td>: Minggu ${esc(rev.minggu)} / Bulan ${esc(rev.bulan)}</td></tr>
        <tr><td><strong>Cuaca</strong></td><td colspan="3">: ${esc(cuacaStr)}</td></tr>
      </table>
      <h2>1. Tenaga Kerja, Alat &amp; Bahan</h2>
      <table class="grid"><thead><tr><th>No</th><th>Jenis Tenaga</th><th>Jumlah</th></tr></thead><tbody>${workersRows}</tbody></table>
      <table class="grid"><tr><th>Alat Digunakan</th><td>${esc((day.tools || []).join(', ') || '-')}</td></tr><tr><th>Bahan Digunakan</th><td>${esc((day.materials || []).join(', ') || '-')}</td></tr></table>
      <h2>2. Uraian Kegiatan Harian</h2>
      <table class="grid"><thead><tr><th>No</th><th>Uraian Pekerjaan</th><th>Volume</th><th>Keterangan</th></tr></thead><tbody>${actsRows}</tbody></table>
      ${filledPhotos.length ? `<h2>3. Dokumentasi Foto Lapangan (${filledPhotos.length} Foto)</h2><div class="photo-grid">${filledPhotos.map((p) => `<div class="pbox"><img src="${p.src}" /><div class="pcap">${esc(p.label)}</div></div>`).join('')}</div>` : ''}
      <div class="sig-row">
        <div class="sig-col"><div>Mengetahui, <strong>Ketua P2SP</strong></div><div class="sig-box">${ttdK ? `<img src="${ttdK}" />` : ''}</div><div><strong>${esc(rev.ketua || '( ...................... )')}</strong></div></div>
        <div class="sig-col"><div>Diperiksa, <strong>Pengawas Lapangan</strong></div><div class="sig-box">${ttdP ? `<img src="${ttdP}" />` : ''}</div><div><strong>${esc(rev.pengawas || '( ...................... )')}</strong></div></div>
      </div>`;
  }

  async function buildRevitalisasiPdfBlob(client, activeSlotsFn, { dayIndex = null } = {}) {
    const { HARI_NAMA, CUACA_NAMA, mondayOf, addDays, formatDisplayDateId } = global.SiteApi;
    const rev = client.workspace.revitalisasi;
    const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
    const composer = new A4PageComposer(`Revitalisasi — ${rev.school} (Minggu ${rev.minggu})`);
    const ttdK = rev.sigKetuaMode === 'custom' ? photoSrcOf(client, 'revit', 'ttd_ketua') : '';
    const ttdP = rev.sigPengawasMode === 'custom' ? photoSrcOf(client, 'revit', 'ttd_pengawas') : '';

    for (let idx = 0; idx < indices.length; idx++) {
      const i = indices[idx];
      if (idx > 0) composer.newPage();
      const day = rev.days[i] || {};
      const dt = addDays(mondayOf(rev.mulai), i);
      const cuacaStr = (day.weatherPeriods || []).map((w) => `${w.start || '07:00'}-${w.end || '16:00'}: ${CUACA_NAMA[w.condition] || '-'}`).join('; ') || '-';

      composer.addBanner(
        `LAPORAN HARIAN REVITALISASI — ${HARI_NAMA[i]} (H${i + 1})`,
        `${rev.school || 'Sekolah'} • ${formatDisplayDateId(dt)}`,
        [
          ['Sekolah', `${rev.school || '-'} (NPSN: ${rev.npsn || '-'})`],
          ['Tanggal', formatDisplayDateId(dt)],
          ['Wilayah', `${rev.kab || '-'}, ${rev.prov || '-'}`],
          ['Periode', `Minggu ${rev.minggu} / Bulan ${rev.bulan}`],
          ['Cuaca', cuacaStr],
          ['Ketua / Pengawas', `${rev.ketua || '-'} / ${rev.pengawas || '-'}`],
        ],
      );

      composer.addSectionTitle('1. Tenaga Kerja, Alat & Bahan');
      composer.addTable(
        ['No', 'Jenis Tenaga Kerja', 'Jumlah'],
        (day.workers || []).map((w, wi) => [String(wi + 1), w.name || '-', `${w.count || 0} orang`]),
        [1, 6, 3],
      );
      composer.addTable(
        ['Kategori', 'Daftar Digunakan'],
        [
          ['Alat Kerja', (day.tools || []).join(', ') || '-'],
          ['Bahan Material', (day.materials || []).join(', ') || '-'],
        ],
        [2.5, 7.5],
      );

      composer.addSectionTitle('2. Uraian Kegiatan Harian');
      composer.addTable(
        ['No', 'Uraian Pekerjaan', 'Volume', 'Keterangan'],
        (day.acts || []).length
          ? (day.acts || []).map((a, ai) => [String(ai + 1), a.text || '-', `${a.volume || ''} ${a.unit || ''}`.trim() || '-', a.note || '-'])
          : [['-', 'Belum ada kegiatan dicatat', '-', '-']],
        [0.9, 5.2, 1.8, 2.1],
      );

      const slots = activeSlotsFn(i) || [];
      const filled = slots
        .map((s) => ({ label: s.label, src: photoSrcOf(client, 'revit', s.id) }))
        .filter((x) => x.src);
      if (filled.length) {
        composer.addSectionTitle(`3. Dokumentasi Foto Lapangan (${filled.length} Foto)`);
        await composer.addPhotoGrid(filled, 2);
      }

      await composer.addSignatures(
        'Mengetahui, Ketua P2SP',
        rev.ketua,
        ttdK,
        'Diperiksa, Pengawas Lapangan',
        rev.pengawas,
        ttdP,
      );
    }

    return composer.finalizePdfBlob();
  }

  async function exportRevitalisasi(client, activeSlotsFn, { dayIndex = null, format = 'pdf', modalRoot = null } = {}) {
    const rev = client.workspace.revitalisasi;
    const label = safeFilename(dayIndex != null ? `Revitalisasi_M${rev.minggu}_H${dayIndex + 1}` : `Revitalisasi_M${rev.minggu}_Lengkap`);
    if (format === 'xls') {
      const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
      const htmlParts = indices.map((i) => buildRevitDayHtml(client, rev, i, activeSlotsFn(i), { includePhotos: false })).join('<br/>');
      return downloadExcelHtml(`${label}.xls`, label, htmlParts, modalRoot);
    }
    if (format === 'print') {
      const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
      const htmlParts = indices.map((i, idx) => `${idx > 0 ? '<div class="page-break"></div>' : ''}${buildRevitDayHtml(client, rev, i, activeSlotsFn(i), { includePhotos: true })}`).join('');
      printInPage(label, htmlParts);
      return null;
    }
    const pdfBlob = await buildRevitalisasiPdfBlob(client, activeSlotsFn, { dayIndex });
    showDownloadReadyModal(modalRoot, {
      blob: pdfBlob,
      filename: `${label}.pdf`,
      mimeType: 'application/pdf',
      title: label,
      summary: `PDF Laporan Revitalisasi (${dayIndex != null ? '1 Hari' : '7 Hari'}) lengkap foto & TTD`,
    });
    return pdfBlob;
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
  async function exportAdminSubmission(sub, { format = 'pdf', modalRoot = null } = {}) {
    const title = safeFilename(`Laporan_${sub.username || 'user'}_${sub.programType || 'proyek'}_M${sub.weekNumber || 1}`);
    const thumbs = (sub.payloadJson && sub.payloadJson.photoThumbnails) || {};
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
