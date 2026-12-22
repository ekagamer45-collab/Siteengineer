/* Modul Ekspor Laporan Asli (.pdf Binary A4 + .xls Excel + iOS Share Sheet + In-Page Print) — Semua Modul + TTD + Admin */
(function (global) {
  'use strict';

  const A4_W = 1654;
  const A4_H = 2339;
  const EXPORT_BASE_SHORT_PX = 2000; // ~242 DPI pada A4 skala 100% (hingga ~302 DPI pada 125%) — PRD G3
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

  function scaleCanvasesClean(srcPages, ratio) {
    return srcPages.map((c) => {
      const shortSide = Math.min(c.width, c.height);
      const effRatio = Math.max(1050 / Math.max(1, shortSide), ratio);
      if (effRatio >= 0.99) return c;
      const out = document.createElement('canvas');
      out.width = Math.max(1, Math.round(c.width * effRatio));
      out.height = Math.max(1, Math.round(c.height * effRatio));
      const ctx = out.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(c, 0, 0, out.width, out.height);
      return out;
    });
  }

  /**
   * Bangun file PDF 1.4 biner asli dari daftar kanvas halaman A4 (tanpa CDN, 100% offline di iPhone Safari).
   * Anti-buram (PRD G3): menjaga kualitas JPEG teks tetap tinggi (>=0.72) dan bila batas ukuran terlewati,
   * memadukan penyesuaian kualitas halus + downscale berkualitas tinggi tanpa merusak ketajaman huruf.
   */
  function buildPdfBlobFromCanvases(canvases, { quality = 0.92, maxBytes = null } = {}) {
    const pages = (canvases && canvases.length) ? canvases : [];

    const encodePagesAtQuality = (pageList, q) => {
      const chunks = [];
      let byteOffset = 0;
      const offsets = [0];
      const pushBytes = (u8) => { chunks.push(u8); byteOffset += u8.length; };
      const pushStr = (s) => pushBytes(strToBytes(s));

      pushStr('%PDF-1.4\n');
      pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

      const n = pageList.length;
      const totalObjs = 2 + n * 3;
      const pageObjIds = [];
      for (let i = 0; i < n; i++) pageObjIds.push(3 + i * 3);

      offsets.push(byteOffset);
      pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
      offsets.push(byteOffset);
      pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${n} >>\nendobj\n`);

      for (let i = 0; i < n; i++) {
        const c = pageList[i];
        const pageId = 3 + i * 3;
        const imgId = pageId + 1;
        const contentId = pageId + 2;
        const isLandscape = c.width > c.height;
        const pw = isLandscape ? '841.89' : '595.28';
        const ph = isLandscape ? '595.28' : '841.89';

        const dataUrl = c.toDataURL('image/jpeg', q);
        const jpegBytes = base64ToUint8Array((dataUrl.split(',')[1]) || '');
        const contentStr = `q\n${pw} 0 0 ${ph} 0 0 cm\n/Im0 Do\nQ\n`;

        offsets.push(byteOffset);
        pushStr(
          `${pageId} 0 obj\n` +
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] ` +
          `/Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\n` +
          `endobj\n`,
        );

        offsets.push(byteOffset);
        pushStr(
          `${imgId} 0 obj\n` +
          `<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\n` +
          `stream\n`,
        );
        pushBytes(jpegBytes);
        pushStr('\nendstream\nendobj\n');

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
    };

    const startQ = Math.max(0.70, Math.min(0.96, Number(quality) || 0.92));
    let blob = encodePagesAtQuality(pages, startQ);
    if (maxBytes && Number(maxBytes) > 0 && blob.size > maxBytes) {
      // Estimasi lompatan langsung (PRD G6): 1-3 iterasi terarah (5x lebih cepat dari 10-12 iterasi berurutan)
      // sambil menjaga ketajaman huruf tetap crisp (q >= 0.72)
      const ratio1 = maxBytes / Math.max(1, blob.size);
      let activePages = pages;
      let activeScale = 1.0;

      if (ratio1 >= 0.62) {
        const estQ = Math.max(0.74, Math.min(startQ - 0.04, Number((0.72 + (ratio1 - 0.52) * 0.45).toFixed(2))));
        blob = encodePagesAtQuality(pages, estQ);
        if (blob.size <= maxBytes) return blob;
      }
      if (ratio1 >= 0.48 && blob.size > maxBytes) {
        blob = encodePagesAtQuality(pages, 0.72);
        if (blob.size <= maxBytes) return blob;
      }

      // Jika masih melampaui batas ukuran, langsung lompat ke skala kanvas proporsional yang tepat
      if (blob.size > maxBytes) {
        const curRatio = maxBytes / Math.max(1, blob.size);
        const estScale = Math.max(0.58, Math.min(0.88, Number((Math.sqrt(curRatio / 0.78)).toFixed(2))));
        activeScale = estScale;
        activePages = scaleCanvasesClean(pages, activeScale);
        const jumpQ = curRatio < 0.35 ? 0.74 : 0.78;
        blob = encodePagesAtQuality(activePages, jumpQ);
        if (blob.size <= maxBytes) return blob;
      }

      // Penyempurnaan maksimal 1-2 langkah terarah jika masih sedikit di atas target
      if (blob.size > maxBytes) {
        const r2 = maxBytes / Math.max(1, blob.size);
        if (r2 >= 0.80) {
          blob = encodePagesAtQuality(activePages, 0.72);
          if (blob.size <= maxBytes) return blob;
        }
        const nextScale = Math.max(0.55, Math.min(activeScale - 0.08, Number((activeScale * Math.sqrt(r2 * 0.92)).toFixed(2))));
        if (nextScale < activeScale - 0.02) {
          activePages = scaleCanvasesClean(pages, nextScale);
        }
        blob = encodePagesAtQuality(activePages, 0.72);
        if (blob.size <= maxBytes) return blob;
        blob = encodePagesAtQuality(activePages, 0.64);
      }
    }
    return blob;
  }

  function formatFileSizeHuman(bytes) {
    const b = Math.max(0, Number(bytes || 0));
    if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
    return `${Math.max(1, Math.round(b / 1024))} KB`;
  }

  /**
   * Pratinjau Interaktif File Excel (.xlsx) 100% Offline (PRD G4):
   * Mem-parsing langsung ZIP/XML + Drawings dari Blob .xlsx yang dihasilkan,
   * lengkap Tab Sheet, Zoom (- / Fit / + / 100%), Tabel Terformat, dan Foto Tertanam Klik-Zoom.
   */
  async function openXlsxPreviewModal({ modalRoot, blob, filename, title = '', summary = '', onBack = null }) {
    if (!modalRoot || !blob) return;

    const host = document.createElement('div');
    host.className = 'xlsx-prev-overlay';
    host.innerHTML = `
      <div class="xlsx-prev-topbar">
        <button id="xp-back" class="cam-pill-btn" style="padding:6px 10px;font-size:12px">← Kembali</button>
        <div class="xlsx-prev-title-wrap">
          <div class="xlsx-prev-title">${esc(filename || 'Laporan.xlsx')}</div>
          <div class="xlsx-prev-sub">Memuat pratinjau Excel (.xlsx)...</div>
        </div>
        <button id="xp-close" class="cam-pill-btn" style="padding:6px 10px;font-size:12px">✕</button>
      </div>
      <div class="xlsx-prev-stage" style="display:flex;align-items:center;justify-content:center">
        <div class="row"><span class="spinner"></span><span>Membaca sheet &amp; foto tertanam dari berkas Excel...</span></div>
      </div>`;
    document.body.appendChild(host);

    const destroy = () => {
      if (host.parentNode) host.parentNode.removeChild(host);
    };
    host.querySelector('#xp-close').onclick = destroy;
    host.querySelector('#xp-back').onclick = () => {
      destroy();
      if (typeof onBack === 'function') onBack();
    };

    try {
      const buf = new Uint8Array(await blob.arrayBuffer());
      const entryMap = await global.SiteZip.readZipBytes(buf);
      const entries = Array.from(entryMap.values());
      const byName = new Map(entries.map((e) => [e.name, e]));
      const parser = new DOMParser();
      const parseXml = (name) => {
        const e = byName.get(name);
        return e ? parser.parseFromString(global.SiteZip.utf8ToStr(e.data), 'application/xml') : null;
      };

      const colToIdx = (s) => {
        let n = 0;
        for (let i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
        return n - 1;
      };
      const parseRef = (ref) => {
        const m = /^([A-Z]+)(\d+)$/.exec(ref || '');
        return m ? { c: colToIdx(m[1]), r: Number(m[2]) } : null;
      };

      const stDoc = parseXml('xl/styles.xml');
      const fonts = stDoc ? Array.from(stDoc.querySelectorAll('fonts > font')).map((f) => ({
        bold: f.getElementsByTagName('b').length > 0,
        underline: f.getElementsByTagName('u').length > 0,
        size: Number(f.querySelector('sz')?.getAttribute('val') || 10),
        name: f.querySelector('name')?.getAttribute('val') || 'Arial',
        color: f.querySelector('color')?.getAttribute('rgb')?.slice(2) || '000000',
      })) : [{ bold: false, underline: false, size: 10, name: 'Arial', color: '000000' }];
      const fills = stDoc ? Array.from(stDoc.querySelectorAll('fills > fill')).map((f) => {
        const pf = f.querySelector('patternFill');
        if (!pf || pf.getAttribute('patternType') !== 'solid') return 'transparent';
        const rgb = pf.querySelector('fgColor')?.getAttribute('rgb');
        return rgb ? `#${rgb.slice(2)}` : 'transparent';
      }) : ['transparent'];
      const borders = stDoc ? Array.from(stDoc.querySelectorAll('borders > border')).map((b) => {
        const st = b.querySelector('left')?.getAttribute('style') || '';
        if (st === 'medium') return '2px solid #000000';
        if (st === 'thin') return '1px solid #000000';
        return '1px dotted #E2E8F0';
      }) : ['1px dotted #E2E8F0'];
      const xfs = stDoc ? Array.from(stDoc.querySelectorAll('cellXfs > xf')).map((x) => {
        const al = x.querySelector('alignment');
        return {
          font: fonts[Number(x.getAttribute('fontId') || 0)] || fonts[0],
          fill: fills[Number(x.getAttribute('fillId') || 0)] || 'transparent',
          border: borders[Number(x.getAttribute('borderId') || 0)] || 'none',
          align: al?.getAttribute('horizontal') || 'left',
        };
      }) : [{ font: fonts[0], fill: 'transparent', border: 'none', align: 'left' }];

      const wbDoc = parseXml('xl/workbook.xml');
      const sheetNodes = wbDoc ? Array.from(wbDoc.getElementsByTagName('sheet')) : [];
      const sheetNames = sheetNodes.map((n, i) => n.getAttribute('name') || `Sheet ${i + 1}`);
      if (!sheetNames.length) throw new Error('Workbook tidak memiliki sheet.');

      let activeIdx = 0;
      let zoom = 1.0;
      let autoFitDone = false;

      host.innerHTML = `
        <div class="xlsx-prev-topbar">
          <button id="xp-back" class="cam-pill-btn" style="min-height:32px;padding:5px 9px;font-size:11.5px;flex-shrink:0">← Kembali</button>
          <div class="xlsx-prev-title-wrap">
            <div class="xlsx-prev-title">${esc(filename || 'Laporan.xlsx')}</div>
            <div class="xlsx-prev-sub">${sheetNames.length} sheet • ${formatFileSizeHuman(blob.size)}</div>
          </div>
          <button id="xp-dl" class="cam-pill-btn" style="min-height:32px;padding:5px 9px;font-size:11.5px;flex-shrink:0;background:rgba(34,197,94,0.28);border-color:#4ADE80">⬇️ Unduh</button>
          <button id="xp-close" class="cam-pill-btn" style="min-height:32px;padding:5px 9px;font-size:11.5px;flex-shrink:0">✕</button>
        </div>
        <div class="xlsx-sheet-tabs" id="xp-tabs">
          ${sheetNames.map((sn, i) => `<button type="button" class="xlsx-sheet-tab ${i === 0 ? 'active' : ''}" data-sidx="${i}">${esc(sn)}</button>`).join('')}
        </div>
        <div class="xlsx-prev-toolbar">
          <div id="xp-meta" style="color:#CBD5E1;font-weight:600">Memuat sheet...</div>
          <div class="row" style="gap:6px">
            <button id="xp-zout" class="cam-pill-btn" style="min-height:30px;padding:4px 10px">−</button>
            <span id="xp-zval" style="min-width:44px;text-align:center;font-weight:700">100%</span>
            <button id="xp-zin" class="cam-pill-btn" style="min-height:30px;padding:4px 10px">+</button>
            <button id="xp-fit" class="cam-pill-btn" style="min-height:30px;padding:4px 10px">Fit</button>
            <button id="xp-100" class="cam-pill-btn" style="min-height:30px;padding:4px 10px">100%</button>
          </div>
        </div>
        <div class="xlsx-prev-stage" id="xp-stage">
          <div class="xlsx-prev-scale-host" id="xp-scale-host"></div>
        </div>`;

      host.querySelector('#xp-close').onclick = destroy;
      host.querySelector('#xp-back').onclick = () => { destroy(); if (typeof onBack === 'function') onBack(); };
      host.querySelector('#xp-dl').onclick = () => downloadBlob(blob, filename);

      const stageEl = host.querySelector('#xp-stage');
      const scaleHost = host.querySelector('#xp-scale-host');
      const metaEl = host.querySelector('#xp-meta');
      const zValEl = host.querySelector('#xp-zval');
      let curSheetBox = null;
      let naturalW = 600;
      let naturalH = 400;

      const applyZoom = (nextZ) => {
        zoom = Math.max(0.35, Math.min(2.2, Number(nextZ) || 1.0));
        if (curSheetBox) {
          curSheetBox.style.transform = `scale(${zoom})`;
          scaleHost.style.width = `${Math.ceil(naturalW * zoom)}px`;
          scaleHost.style.height = `${Math.ceil(naturalH * zoom)}px`;
        }
        zValEl.textContent = `${Math.round(zoom * 100)}%`;
      };

      const fitToViewport = () => {
        const availW = Math.max(280, stageEl.clientWidth - 28);
        const fitZ = Math.min(1.0, availW / Math.max(1, naturalW));
        applyZoom(Math.max(0.38, Number(fitZ.toFixed(2))));
      };

      const renderActiveSheet = () => {
        const si = activeIdx;
        host.querySelectorAll('[data-sidx]').forEach((b) => b.classList.toggle('active', Number(b.getAttribute('data-sidx')) === si));
        const wsDoc = parseXml(`xl/worksheets/sheet${si + 1}.xml`);
        if (!wsDoc) {
          scaleHost.innerHTML = '<div style="padding:24px;color:#FCA5A5">Sheet tidak ditemukan.</div>';
          return;
        }

        const colEls = Array.from(wsDoc.getElementsByTagName('col'));
        const colWidthsPx = colEls.map((c) => Math.max(26, Math.round(Number(c.getAttribute('width') || 12) * 6.8)));
        let numCols = colWidthsPx.length;

        const rowHeightsPx = new Map();
        const cells = new Map();
        let maxRow = 1;
        for (const rEl of Array.from(wsDoc.getElementsByTagName('row'))) {
          const rn = Number(rEl.getAttribute('r'));
          if (rn > maxRow) maxRow = rn;
          const ht = Number(rEl.getAttribute('ht') || 15);
          rowHeightsPx.set(rn, Math.max(11, Math.round(ht * 1.25)));
          for (const cEl of Array.from(rEl.getElementsByTagName('c'))) {
            const p = parseRef(cEl.getAttribute('r'));
            if (!p) continue;
            if (p.c + 1 > numCols) numCols = p.c + 1;
            const tEl = cEl.querySelector('is > t');
            const vEl = cEl.querySelector('v');
            const val = tEl ? tEl.textContent : (vEl ? vEl.textContent : '');
            const s = Number(cEl.getAttribute('s') || 0);
            cells.set(`${p.r}:${p.c}`, { val, s, isNum: Boolean(vEl && !tEl) });
          }
        }
        while (colWidthsPx.length < Math.max(1, numCols)) colWidthsPx.push(84);
        numCols = colWidthsPx.length;

        // Parse embedded drawing anchors & JPEG/PNG media
        const anchors = [];
        const wsRelsDoc = parseXml(`xl/worksheets/_rels/sheet${si + 1}.xml.rels`);
        if (wsRelsDoc) {
          const drawRel = Array.from(wsRelsDoc.getElementsByTagName('Relationship')).find((r) => (r.getAttribute('Type') || '').includes('drawing'));
          if (drawRel) {
            const dPath = `xl/${drawRel.getAttribute('Target').replace(/^\.\.\//, '')}`;
            const dFile = dPath.split('/').pop();
            const dDoc = parseXml(dPath);
            const dRels = parseXml(`xl/drawings/_rels/${dFile}.rels`);
            const relMap = new Map();
            if (dRels) {
              for (const rel of Array.from(dRels.getElementsByTagName('Relationship'))) {
                relMap.set(rel.getAttribute('Id'), `xl/${rel.getAttribute('Target').replace(/^\.\.\//, '')}`);
              }
            }
            if (dDoc) {
              for (const an of Array.from(dDoc.getElementsByTagNameNS('*', 'twoCellAnchor'))) {
                const fromEl = an.getElementsByTagNameNS('*', 'from')[0];
                const toEl = an.getElementsByTagNameNS('*', 'to')[0];
                const fc = Number(fromEl.getElementsByTagNameNS('*', 'col')[0].textContent);
                const fr = Number(fromEl.getElementsByTagNameNS('*', 'row')[0].textContent);
                const tc = Number(toEl.getElementsByTagNameNS('*', 'col')[0].textContent);
                const tr = Number(toEl.getElementsByTagNameNS('*', 'row')[0].textContent);
                if (tr > maxRow) maxRow = tr;
                const blip = an.getElementsByTagNameNS('*', 'blip')[0];
                const emb = blip?.getAttribute('r:embed') || blip?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
                const mPath = relMap.get(emb);
                const mEntry = byName.get(mPath);
                const hasLn = an.getElementsByTagNameNS('*', 'ln').length > 0;
                const cNvPr = an.getElementsByTagNameNS('*', 'cNvPr')[0];
                const picName = (cNvPr && cNvPr.getAttribute('name')) || `Foto ${anchors.length + 1}`;
                if (mEntry) {
                  const isPng = mPath && mPath.toLowerCase().endsWith('.png');
                  const b64 = global.SiteZip.uint8ArrayToBase64(mEntry.data);
                  anchors.push({ fc, fr, tc, tr, src: `data:image/${isPng ? 'png' : 'jpeg'};base64,${b64}`, hasLn, name: picName });
                }
              }
            }
          }
        }

        const mergeTopLeft = new Map();
        const mergeCovered = new Set();
        for (const mEl of Array.from(wsDoc.getElementsByTagName('mergeCell'))) {
          const [a, b] = (mEl.getAttribute('ref') || '').split(':');
          const p1 = parseRef(a), p2 = parseRef(b);
          if (!p1 || !p2) continue;
          if (p2.r > maxRow) maxRow = p2.r;
          mergeTopLeft.set(`${p1.r}:${p1.c}`, { rs: p2.r - p1.r + 1, cs: p2.c - p1.c + 1 });
          for (let r = p1.r; r <= p2.r; r++) {
            for (let c = p1.c; c <= p2.c; c++) {
              if (r !== p1.r || c !== p1.c) mergeCovered.add(`${r}:${c}`);
            }
          }
        }

        const box = document.createElement('div');
        box.className = 'xlsx-prev-sheet-box';
        const tbl = document.createElement('table');
        tbl.className = 'xl-prev';

        const colLefts = [0];
        for (let c = 0; c < numCols; c++) colLefts.push(colLefts[c] + colWidthsPx[c]);

        const cg = document.createElement('colgroup');
        for (let c = 0; c < numCols; c++) {
          const col = document.createElement('col');
          col.style.width = `${colWidthsPx[c]}px`;
          cg.appendChild(col);
        }
        tbl.appendChild(cg);

        const tb = document.createElement('tbody');
        for (let r = 1; r <= maxRow; r++) {
          const tr = document.createElement('tr');
          tr.style.height = `${rowHeightsPx.get(r) || 19}px`;
          for (let c = 0; c < numCols; c++) {
            const key = `${r}:${c}`;
            if (mergeCovered.has(key)) continue;
            const td = document.createElement('td');
            const m = mergeTopLeft.get(key);
            if (m) {
              if (m.rs > 1) td.rowSpan = m.rs;
              if (m.cs > 1) td.colSpan = m.cs;
            }
            const cell = cells.get(key);
            if (cell) {
              const xf = xfs[cell.s] || xfs[0];
              td.textContent = cell.val;
              td.style.fontFamily = xf.font.name;
              td.style.fontSize = `${Math.max(9, Math.round(xf.font.size * 1.05))}px`;
              td.style.fontWeight = xf.font.bold ? '700' : '400';
              if (xf.font.underline) td.style.textDecoration = 'underline';
              td.style.color = `#${xf.font.color}`;
              td.style.background = xf.fill;
              td.style.border = xf.border;
              td.style.textAlign = cell.isNum && xf.align === 'left' ? 'right' : xf.align;
            } else {
              td.style.border = '1px dotted #F1F5F9';
            }
            tr.appendChild(td);
          }
          tb.appendChild(tr);
        }
        tbl.appendChild(tb);
        const exactTableW = colLefts[colLefts.length - 1];
        tbl.style.width = `${exactTableW}px`;
        box.style.width = `${exactTableW + 12}px`;
        box.appendChild(tbl);

        scaleHost.innerHTML = '';
        scaleHost.style.width = `${exactTableW + 12}px`;
        scaleHost.appendChild(box);
        curSheetBox = box;

        // Ukur posisi baris & kolom aktual pada DOM agar foto tertanam menempel tepat 100% di sel anchor!
        const trEls = Array.from(tb.children);
        const realRowTops = [0];
        for (let r = 0; r < trEls.length; r++) {
          realRowTops.push(trEls[r].offsetTop + trEls[r].offsetHeight);
        }
        const pad = 6;
        for (let ai = 0; ai < anchors.length; ai++) {
          const a = anchors[ai];
          const img = document.createElement('img');
          img.className = 'xl-prev-img';
          img.src = a.src;
          img.alt = a.name;
          img.title = `${a.name} (ketuk untuk perbesar)`;
          const left = pad + (colLefts[a.fc] || 0);
          const top = pad + (realRowTops[a.fr] != null ? realRowTops[a.fr] : 0);
          const right = pad + (colLefts[a.tc] || colLefts[colLefts.length - 1]);
          const bottom = pad + (realRowTops[a.tr] != null ? realRowTops[a.tr] : realRowTops[realRowTops.length - 1]);
          img.style.left = `${left}px`;
          img.style.top = `${top}px`;
          img.style.width = `${Math.max(8, right - left)}px`;
          img.style.height = `${Math.max(8, bottom - top)}px`;
          if (a.hasLn) img.style.border = '1.5px solid #000000';
          img.onclick = () => {
            if (global.SiteSend && global.SiteSend.openFullscreenPhotoModal) {
              global.SiteSend.openFullscreenPhotoModal({
                modalRoot,
                items: anchors.map((x) => ({ src: x.src, title: x.name, _hdLoaded: true })),
                startIndex: ai,
              });
            }
          };
          box.appendChild(img);
        }

        naturalW = Math.max(exactTableW + 12, box.scrollWidth || 0);
        naturalH = Math.max(realRowTops[realRowTops.length - 1] + 12, box.scrollHeight || 0);
        const ps = wsDoc.getElementsByTagName('pageSetup')[0];
        const ori = (ps && ps.getAttribute('orientation') === 'landscape') ? 'Landscape' : 'Portrait';
        metaEl.textContent = `Sheet "${sheetNames[si]}" • ${ori} • ${numCols} kolom • ${maxRow} baris • ${anchors.length} foto`;
        if (!autoFitDone) {
          autoFitDone = true;
          fitToViewport();
        } else {
          applyZoom(zoom);
        }
      };

      host.querySelectorAll('[data-sidx]').forEach((b) => {
        b.onclick = () => {
          activeIdx = Number(b.getAttribute('data-sidx'));
          autoFitDone = false;
          renderActiveSheet();
        };
      });
      host.querySelector('#xp-zout').onclick = () => applyZoom(zoom - 0.15);
      host.querySelector('#xp-zin').onclick = () => applyZoom(zoom + 0.15);
      host.querySelector('#xp-fit').onclick = fitToViewport;
      host.querySelector('#xp-100').onclick = () => applyZoom(1.0);

      renderActiveSheet();
    } catch (err) {
      host.querySelector('.xlsx-prev-stage').innerHTML = `<div class="alert-box alert-err" style="max-width:460px;margin:20px auto">Gagal menampilkan pratinjau Excel: ${esc(err && err.message ? err.message : err)}</div>`;
    }
  }

  /**
   * PRD G10 + G18: Deteksi apakah browser/OS mendukung Web Share API lampiran file langsung untuk berkas ini.
   * iPhone Safari mendukung .xlsx & .pdf; Android Chrome mengizinkan .pdf & gambar namun memblokir .xlsx di canShare({ files }).
   */
  function detectNativeFileShareSupport(filename, mimeType) {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof File === 'undefined') {
      return { supported: false, mime: '' };
    }
    const candidates = [mimeType];
    if (mimeType && mimeType !== 'application/octet-stream') {
      candidates.push('application/octet-stream');
    }
    if (typeof navigator.canShare !== 'function') {
      return { supported: true, mime: mimeType || 'application/octet-stream' };
    }
    for (const mt of candidates) {
      try {
        const probe = new File([new Uint8Array([0x50, 0x4b])], filename || 'file.bin', { type: mt || 'application/octet-stream' });
        if (navigator.canShare({ files: [probe] })) {
          return { supported: true, mime: mt || 'application/octet-stream' };
        }
      } catch (_) {}
    }
    return { supported: false, mime: '' };
  }

  /**
   * PRD G10 + G18: Berbagi file ekspor (.xlsx & .pdf) lintas platform (Android Chrome & iPhone Safari).
   * 1. Jika OS/browser mendukung lampiran file langsung (iPhone Safari / PDF di Android), lampirkan file asli via navigator.share({ files }).
   * 2. Jika browser memblokir lampiran .xlsx (Android Chrome Web Share allowlist) & tautan Drive resmi tersedia,
   *    buka Android Share Sheet asli (WhatsApp, Telegram, Gmail, Drive, dll.) dengan navigator.share({ title, text, url })!
   * 3. Jika gesture kedaluwarsa saat menunggu upload (NotAllowedError), kembalikan { needsFreshTap: true } agar UI menampilkan tombol 1-ketuk segar.
   */
  async function shareExportFileCrossPlatform({ blob, filename, mimeType, title, driveLink = null, allowDownloadFallback = true }) {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const candidates = [mimeType];
      if (mimeType && mimeType !== 'application/octet-stream') {
        candidates.push('application/octet-stream');
      }
      for (const mt of candidates) {
        try {
          const file = new File([blob], filename, { type: mt || 'application/octet-stream' });
          if (typeof navigator.canShare === 'function') {
            let ok = false;
            try { ok = navigator.canShare({ files: [file] }); } catch (_) { ok = false; }
            if (!ok) continue;
          }
          await navigator.share({
            files: [file],
            title: title || filename,
            text: `Laporan ${title || filename}`,
          });
          return { shared: true, mode: 'file', mimeUsed: mt };
        } catch (err) {
          if (err && err.name === 'AbortError') return { shared: false, cancelled: true };
        }
      }

      // Jalur Android Chrome untuk .xlsx: buka Share Sheet asli (WhatsApp, Telegram, Gmail, dll.) dengan tautan resmi Google Drive!
      const shareUrl = driveLink && (driveLink.downloadUrl || driveLink.fileUrl);
      if (shareUrl) {
        const shareText = `Laporan Excel (${filename})\nUnduh langsung berkas .xlsx:`;
        try {
          await navigator.share({
            title: title || filename,
            text: shareText,
            url: shareUrl,
          });
          return { shared: true, mode: 'drive_link', url: shareUrl };
        } catch (err) {
          if (err && err.name === 'AbortError') return { shared: false, cancelled: true };
          if (err && err.name === 'NotAllowedError') {
            return { shared: false, needsFreshTap: true, url: shareUrl };
          }
        }
      }
    }
    if (allowDownloadFallback) {
      downloadBlob(blob, filename);
      return { shared: false, fallbackDownloaded: true };
    }
    return { shared: false, fallbackDownloaded: false };
  }

  /**
   * Tampilkan sheet "Berkas Siap Disimpan" (PRD G4 + G10 + G18):
   * - iPhone Safari: Share Sheet langsung dengan file .xlsx / .pdf terlampir.
   * - Android Chrome (.xlsx): Pra-unggah otomatis ke Google Drive di latar belakang agar tombol
   *   "Bagikan ke WhatsApp / Aplikasi Lain" & "Kirim Langsung ke WhatsApp" langsung membuka Share Sheet / WhatsApp!
   */
  function showDownloadReadyModal(modalRoot, { blob, filename, mimeType, title, summary, client = null }) {
    const url = URL.createObjectURL(blob);
    const sizeText = formatFileSizeHuman(blob.size);
    const isPdf = filename.toLowerCase().endsWith('.pdf');
    const isXlsx = filename.toLowerCase().endsWith('.xlsx');
    const apiClient = client || (global.SiteApp && global.SiteApp.client) || null;
    const hasWebShare = Boolean(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
    const nativeCheck = detectNativeFileShareSupport(filename, mimeType);
    const needsDriveLinkShare = Boolean(isXlsx && !nativeCheck.supported);
    const canUploadToDrive = Boolean(apiClient && typeof apiClient.uploadDocumentToDrive === 'function' && (typeof navigator === 'undefined' || navigator.onLine !== false));

    if (!modalRoot) {
      downloadBlob(blob, filename);
      return;
    }

    let driveLink = null;
    let driveLinkPromise = null;
    let driveErrMsg = '';
    let destroyed = false;

    const setShareStatus = (html, cls = 'muted') => {
      if (destroyed) return;
      const el = modalRoot.querySelector('#dr-share-status');
      if (!el) return;
      el.className = cls;
      el.innerHTML = html;
      el.classList.remove('hidden');
    };

    const ensureDriveShareLink = () => {
      if (driveLink) return Promise.resolve(driveLink);
      if (driveLinkPromise) return driveLinkPromise;
      if (!canUploadToDrive || !global.SiteZip || typeof global.SiteZip.uint8ArrayToBase64 !== 'function') {
        driveErrMsg = 'Perangkat sedang offline atau layanan Cloud tidak aktif.';
        return Promise.resolve(null);
      }
      setShareStatus('⏳ Menyiapkan tautan bagikan WhatsApp &amp; aplikasi lain (Google Drive)...', 'alert-box alert-warn');
      driveLinkPromise = (async () => {
        try {
          const u = apiClient.currentUser || {};
          const userSeg = safeFilename(u.username || u.displayName || 'User');
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const b64 = global.SiteZip.uint8ArrayToBase64(bytes);
          const up = await apiClient.uploadDocumentToDrive({
            fileName: filename,
            base64: b64,
            mimeType: mimeType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            dayFolder: `Exports_Share/${userSeg}`,
            clientUuid: `exp_${safeFilename(filename)}_${bytes.length}_${Math.floor(Date.now() / 60000)}`,
          });
          if (up && (up.downloadUrl || up.fileUrl)) {
            driveLink = {
              fileId: up.fileId || '',
              fileUrl: up.fileUrl || `https://drive.google.com/file/d/${up.fileId}/view`,
              downloadUrl: up.downloadUrl || (up.fileId ? `https://drive.google.com/uc?export=download&id=${up.fileId}` : up.fileUrl),
            };
            setShareStatus('✅ Siap dibagikan ke WhatsApp, Telegram, Gmail &amp; semua aplikasi!', 'alert-box alert-ok');
            return driveLink;
          }
          driveErrMsg = 'Gagal memperoleh tautan Google Drive.';
        } catch (err) {
          driveErrMsg = String(err && err.message ? err.message : err);
        }
        if (needsDriveLinkShare) {
          setShareStatus('ℹ️ Tautan Drive belum tersedia (offline/server sibuk). Ketuk <strong>Unduh Langsung</strong> lalu lampirkan file .xlsx lewat 📎 Dokumen di WhatsApp.', 'alert-box alert-warn');
        }
        return null;
      })();
      return driveLinkPromise;
    };

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="row-between">
            <strong style="font-size:16px">✅ File Ekspor Siap</strong>
            <button id="dr-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="card" style="background:#F8FAFC;padding:12px">
            <div style="font-weight:700;font-size:14px;word-break:break-all">${esc(filename)}</div>
            <div class="muted" style="margin-top:4px">${esc(summary || title)} • <strong>${sizeText}</strong></div>
          </div>
          <div id="dr-share-status" class="hidden" style="font-size:12px"></div>
          <div class="stack">
            <button id="dr-share" type="button" class="btn btn-primary btn-block">📤 Bagikan ke WhatsApp / Aplikasi Lain (${isXlsx ? '.xlsx' : 'File'})</button>
            ${isXlsx ? `<button id="dr-wa" type="button" class="btn btn-success btn-block">💬 Kirim Langsung ke WhatsApp</button>` : ''}
            <a id="dr-dl" href="${url}" download="${esc(filename)}" class="btn btn-outline btn-block" style="text-decoration:none">⬇️ Unduh Langsung (${isPdf ? 'PDF' : 'Excel'})</a>
            ${isPdf ? `<a href="${url}" target="_blank" rel="noopener" class="btn btn-soft btn-block" style="text-decoration:none">👁️ Buka Pratinjau PDF</a>` : ''}
            ${isXlsx ? `<button id="dr-xlsx-prev" type="button" class="btn btn-soft btn-block">👁️ Buka Pratinjau Excel (.xlsx)</button>` : ''}
          </div>
          <div class="muted" style="font-size:12px">${nativeCheck.supported
            ? 'Ketuk <strong>Bagikan ke WhatsApp / Aplikasi Lain</strong> untuk melampirkan berkas langsung ke WhatsApp, Telegram, Email, Drive, atau Simpan ke File.'
            : (isXlsx
              ? 'Di Chrome Android, sistem otomatis menyiapkan tautan unduh resmi Drive agar <strong>Bagikan</strong> &amp; <strong>Kirim Langsung ke WhatsApp</strong> langsung membuka WhatsApp/aplikasi lain (tanpa hanya terunduh lokal).'
              : (hasWebShare
                ? 'Ketuk <strong>Bagikan ke WhatsApp / Aplikasi Lain</strong> untuk mengirim lewat WhatsApp, Telegram, Email, atau Google Drive.'
                : 'Perangkat desktop: ketuk <strong>Unduh Langsung</strong> atau <strong>Kirim Langsung ke WhatsApp</strong>.'))}</div>
        </div>
      </div>`;

    // PRD G18: Pra-unggah otomatis .xlsx di latar belakang pada Chrome Android agar Share Sheet terbuka dengan 1 ketuk segar!
    if (needsDriveLinkShare && canUploadToDrive) {
      ensureDriveShareLink();
    }

    const cleanup = () => {
      destroyed = true;
      modalRoot.innerHTML = '';
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    };
    modalRoot.querySelector('#dr-close').onclick = cleanup;
    const prevXlsxBtn = modalRoot.querySelector('#dr-xlsx-prev');
    if (prevXlsxBtn) {
      prevXlsxBtn.onclick = () => {
        openXlsxPreviewModal({
          modalRoot,
          blob,
          filename,
          title,
          summary,
          onBack: () => showDownloadReadyModal(modalRoot, { blob, filename, mimeType, title, summary, client: apiClient }),
        });
      };
    }

    const shareBtn = modalRoot.querySelector('#dr-share');
    if (shareBtn) {
      shareBtn.onclick = async () => {
        // Jalur 1: Jika OS mendukung lampiran file langsung (iPhone Safari / PDF Android), langsung bagikan file!
        if (nativeCheck.supported) {
          return shareExportFileCrossPlatform({ blob, filename, mimeType, title });
        }
        // Jalur 2 (Android Chrome untuk .xlsx): Pastikan tautan resmi Drive siap, lalu buka Android Share Sheet!
        if (isXlsx) {
          let link = driveLink;
          if (!link && canUploadToDrive) {
            shareBtn.disabled = true;
            shareBtn.textContent = '⏳ Menyiapkan tautan bagikan...';
            link = await ensureDriveShareLink();
            shareBtn.disabled = false;
            shareBtn.textContent = '📤 Bagikan ke WhatsApp / Aplikasi Lain (.xlsx)';
          }
          if (link) {
            const res = await shareExportFileCrossPlatform({
              blob,
              filename,
              mimeType,
              title,
              driveLink: link,
              allowDownloadFallback: false,
            });
            if (res && res.needsFreshTap) {
              shareBtn.textContent = '✅ Tautan Siap — Ketuk Lagi untuk Buka Menu Bagikan';
              setShareStatus('✅ Tautan file .xlsx sudah siap! Ketuk tombol <strong>Bagikan</strong> di bawah sekali lagi untuk membuka WhatsApp / aplikasi lain.', 'alert-box alert-ok');
              return res;
            }
            if (res && (res.shared || res.cancelled)) return res;
            // Fallback desktop tanpa navigator.share -> salin link & tampilkan info
            try {
              if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(link.downloadUrl || link.fileUrl);
                setShareStatus(`✅ Tautan unduh .xlsx disalin ke clipboard! Tempel di WhatsApp/Telegram atau klik <strong>Kirim Langsung ke WhatsApp</strong>.`, 'alert-box alert-ok');
                return { shared: true, mode: 'clipboard', url: link.downloadUrl || link.fileUrl };
              }
            } catch (_) {}
            return res;
          }
          // Offline / gagal upload di Android Chrome: unduh bersih + panduan jujur
          downloadBlob(blob, filename);
          setShareStatus('📥 Mode offline: file <strong>.xlsx</strong> disimpan ke folder <strong>Download</strong>. Buka WhatsApp → ketuk 📎 <strong>Dokumen</strong> untuk melampirkan, atau aktifkan internet agar bisa bagikan langsung 1-ketuk.', 'alert-box alert-warn');
          return { shared: false, fallbackDownloaded: true, offline: true };
        }
        return shareExportFileCrossPlatform({ blob, filename, mimeType, title });
      };
    }

    const waBtn = modalRoot.querySelector('#dr-wa');
    if (waBtn) {
      waBtn.onclick = async () => {
        let link = driveLink;
        if (!link && canUploadToDrive) {
          waBtn.disabled = true;
          waBtn.textContent = '⏳ Menyiapkan tautan WhatsApp...';
          link = await ensureDriveShareLink();
          waBtn.disabled = false;
          waBtn.textContent = '💬 Kirim Langsung ke WhatsApp';
        }
        if (link) {
          const dlLink = link.downloadUrl || link.fileUrl;
          const msg = `📊 *Laporan Excel (.xlsx)*\n📄 ${filename}\n${summary ? `📝 ${summary}\n` : ''}🔗 Unduh file langsung:\n${dlLink}`;
          const waUrl = `https://wa.me/?text=${encodeURIComponent(msg)}`;
          try { window.open(waUrl, '_blank', 'noopener'); } catch (_) { window.location.href = waUrl; }
          return { shared: true, mode: 'whatsapp', url: waUrl };
        }
        downloadBlob(blob, filename);
        setShareStatus('📥 Mode offline: file <strong>.xlsx</strong> sudah diunduh ke folder <strong>Download</strong>. Buka WhatsApp lalu lampirkan lewat 📎 <strong>Dokumen</strong>.', 'alert-box alert-warn');
        return { shared: false, fallbackDownloaded: true };
      };
    }
  }

  function loadImgSafe(src) {
    if (!src) return Promise.resolve(null);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth > 0) {
          img._rawSrc = src;
          resolve(img);
        } else {
          resolve(null);
        }
      };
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

  function photoSrcOf(client, scope, slotId, { preferPng = false } = {}) {
    const entry = client && client.workspace && client.workspace.photos
      ? (client.workspace.photos[global.SiteApi.photoManifestKey(scope, `${slotId}.jpg`)]
        || client.workspace.photos[global.SiteApi.photoManifestKey(scope, `${slotId}.png`)])
      : null;
    if (!entry || entry.deleted) return '';
    if (preferPng && entry.pngDataUrl) return entry.pngDataUrl;
    if (entry.hdDataUrl) return entry.hdDataUrl;
    if (entry.thumbBase64) return `data:image/jpeg;base64,${entry.thumbBase64}`;
    return '';
  }

  /** PRD G1: Pastikan semua foto aktif pada scope sudah diunduh HD dari Google Drive sebelum ekspor */
  async function ensureScopePhotosHd(client, scope, modalRoot = null) {
    if (!client || typeof client.hydrateMissingHdPhotos !== 'function') return;
    const busyTxt = modalRoot ? modalRoot.querySelector('#exp-busy-txt') : null;
    try {
      await client.hydrateMissingHdPhotos({
        scope,
        concurrency: 2,
        onProgress: (p) => {
          if (busyTxt && p && p.message) busyTxt.textContent = p.message;
        },
      });
    } catch (_) {}
  }

  /**
   * PRD G3 + G6: Siapkan resolver foto untuk ekspor Excel (.xlsx) yang 100% patuh pada preset kualitas
   * (HD Cetak = hingga 2048px lossless, Sedang = 1440px, Kecil = 1080px) dan batas ukuran (5 MB / 10 MB / Bebas),
   * diproses paralel per batch 4 foto dengan estimasi target langsung agar ekspor 4-6x lebih cepat.
   */
  async function prepareXlsxPhotoResolver(resolvePhoto, slotKeys, { quality = 0.92, scaleFactor = 1.0, maxBytes = null } = {}) {
    const uniqueRaw = new Map();
    for (const item of slotKeys) {
      const sid = Array.isArray(item) ? item[0] : item;
      const fb = Array.isArray(item) ? (item[1] || '') : '';
      if (!sid) continue;
      const cacheKey = `${sid}|${fb}`;
      if (uniqueRaw.has(cacheKey)) continue;
      const src = resolvePhoto(sid, fb);
      if (src) uniqueRaw.set(cacheKey, src);
    }

    const totalPhotos = uniqueRaw.size;
    if (!totalPhotos || !global.SitePhoto || !global.SitePhoto.reencodeDataUrlForExport) {
      return resolvePhoto;
    }

    const sf = Math.max(0.50, Math.min(1.25, Number(scaleFactor) || 1.0));
    const hasBudget = Boolean(maxBytes && Number(maxBytes) > 0);
    const isLossless100 = Boolean(!hasBudget && (sf >= 0.99 || Number(quality) >= 0.99));

    // PRD G19: Pada mode 100% Asli (ujung bar kanan, tanpa batas ukuran), langsung zero-copy passthrough (0ms, tanpa kompres!)
    if (isLossless100) {
      return resolvePhoto;
    }

    let targetLong = sf >= 0.98 ? 2048 : (sf >= 0.78 ? 1440 : 1080);
    let targetQ = Math.max(0.76, Math.min(0.95, Number(quality) || 0.92));

    // Jika HD Cetak & ukuran mentah sudah di bawah batas, langsung pakai HD asli (0ms overhead!)
    const entries = Array.from(uniqueRaw.entries());
    const estRawBytes = entries.reduce((sum, [, u]) => sum + Math.round(((u.split(',')[1] || '').length * 3) / 4), 0);
    if (sf >= 0.98 && (!hasBudget || estRawBytes + 180 * 1024 <= maxBytes)) {
      return resolvePhoto;
    }

    // Estimasi langsung dimensi & kualitas awal berdasarkan budget per foto (maks 1-2 pass)
    const availBytes = hasBudget ? Math.max(220 * 1024, maxBytes - 180 * 1024) : Infinity;
    if (hasBudget && estRawBytes > availBytes) {
      const perPhoto = availBytes / totalPhotos;
      if (perPhoto < 110 * 1024) {
        targetLong = Math.min(targetLong, 1080);
        targetQ = Math.min(targetQ, 0.76);
      } else if (perPhoto < 190 * 1024) {
        targetLong = Math.min(targetLong, 1280);
        targetQ = Math.min(targetQ, 0.80);
      } else if (perPhoto < 320 * 1024) {
        targetLong = Math.min(targetLong, 1520);
        targetQ = Math.min(targetQ, 0.85);
      }
    }

    const encodeMapParallel = async (maxSide, q) => {
      const out = new Map();
      let bytes = 0;
      const BATCH = 4;
      for (let i = 0; i < entries.length; i += BATCH) {
        const slice = entries.slice(i, i + BATCH);
        const results = await Promise.all(
          slice.map(async ([k, src]) => {
            const re = await global.SitePhoto.reencodeDataUrlForExport(src, { maxLongSide: maxSide, quality: q });
            return [k, re];
          }),
        );
        for (const [k, re] of results) {
          out.set(k, re);
          bytes += Math.round(((re.split(',')[1] || '').length * 3) / 4);
        }
        // PRD G19: Yield ke event loop tiap batch agar UI HP tetap mulus tanpa nge-lag saat kompresi
        if (i + BATCH < entries.length) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      return { out, bytes };
    };

    let curSide = targetLong;
    let curQ = targetQ;
    let res = await encodeMapParallel(curSide, curQ);
    if (hasBudget && res.bytes > availBytes) {
      const adj = Math.sqrt(availBytes / Math.max(1, res.bytes));
      curSide = Math.max(760, Math.min(curSide - 80, Math.round(curSide * adj * 0.94)));
      curQ = Math.max(0.72, Number((curQ - 0.05).toFixed(2)));
      res = await encodeMapParallel(curSide, curQ);
      if (res.bytes > availBytes) {
        res = await encodeMapParallel(760, 0.68);
      }
    }

    return (sid, fb = '') => res.out.get(`${sid}|${fb}`) || resolvePhoto(sid, fb);
  }

  function resolveRevitSignatures(rev, resolveCustomFn) {
    const Ico = global.SiteIcons || {};
    const km = (rev && rev.sigKetuaMode) || 'default';
    const pm = (rev && rev.sigPengawasMode) || 'default';
    let ttdK = '';
    if (km === 'custom') ttdK = resolveCustomFn('ttd_ketua') || Ico.DEFAULT_KETUA_SIG_DATA_URL || '';
    else if (km !== 'none') ttdK = Ico.DEFAULT_KETUA_SIG_DATA_URL || '';

    let ttdP = '';
    if (pm === 'custom') ttdP = resolveCustomFn('ttd_pengawas') || Ico.DEFAULT_PENGAWAS_SIG_URL || '';
    else if (pm !== 'none') ttdP = Ico.DEFAULT_PENGAWAS_SIG_URL || '';
    return { ttdK, ttdP };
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
    const mulai = mondayOf((rev && rev.mulai) || new Date());
    if (dayIndex != null) {
      const dt = addDays(mulai, dayIndex);
      const hariUpper = String(HARI_NAMA[dayIndex] || `H${dayIndex + 1}`).toUpperCase();
      const dd = String(dt.getDate()).padStart(2, '0');
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      const yyyy = dt.getFullYear();
      return safeFilename(`REVITALISASI_MINGGU_${minggu}_H${dayIndex + 1}_${hariUpper}_${dd}_${mm}_${yyyy}`);
    }
    const dd = String(mulai.getDate()).padStart(2, '0');
    const mm = String(mulai.getMonth() + 1).padStart(2, '0');
    const yyyy = mulai.getFullYear();
    return safeFilename(`REVITALISASI_MINGGU_${minggu}_LENGKAP_${dd}_${mm}_${yyyy}`);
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

  function createRevitPageCanvas(scaleFactor = 1.0, vectorDoc = null) {
    if (vectorDoc) {
      const pg = vectorDoc.addPage(REVIT_PT_W, REVIT_PT_H);
      return { canvas: pg, ctx: pg };
    }
    const clampedScale = Math.max(0.65, Math.min(1.25, Number(scaleFactor) || 1.0));
    const dpiScale = (EXPORT_BASE_SHORT_PX / REVIT_PT_W) * clampedScale;
    const c = document.createElement('canvas');
    c.width = Math.round(REVIT_PT_W * dpiScale);
    c.height = Math.round(REVIT_PT_H * dpiScale);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.scale(c.width / REVIT_PT_W, c.height / REVIT_PT_H);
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

  async function buildRevitalisasiPdfBlobFromData(rev, indices, getSlots, resolvePhoto, ttdKSrc, ttdPSrc, pdfOpts = null) {
    const { HARI_NAMA, mondayOf, addDays } = global.SiteApi;
    const mulai = mondayOf((rev && rev.mulai) || new Date());
    const scaleFactor = (pdfOpts && pdfOpts.scaleFactor != null) ? Number(pdfOpts.scaleFactor) : 1.0;
    const vectorDoc = global.SitePdfVector ? new global.SitePdfVector.PdfVectorDocument() : null;
    const [ketuaImg, pengawasImg] = await Promise.all([loadImgSafe(ttdKSrc), loadImgSafe(ttdPSrc)]);
    if (ketuaImg) ketuaImg._isSignature = true;
    if (pengawasImg) pengawasImg._isSignature = true;
    const headerBg = '#DCE6F2';
    const pages = [];

    for (const i of indices) {
      if (pages.length > 0) await new Promise((r) => setTimeout(r, 0));
      const day = (rev && rev.days && rev.days[i]) || {};
      const dt = addDays(mulai, i);
      const dayName = HARI_NAMA[i] || `H${i + 1}`;
      const dateStr = revitFmtDateLong(dt);

      // 1. Halaman Data Harian
      const dataPg = createRevitPageCanvas(scaleFactor, vectorDoc);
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
        const sigPg = createRevitPageCanvas(scaleFactor, vectorDoc);
        const sy = drawRevitHeader(sigPg.ctx, rev, dayName, dt) + 24;
        drawRevitSignatures(sigPg.ctx, sy, rev, ketuaImg, pengawasImg);
        pages.push({ canvas: sigPg.canvas, footerPrefix: `Laporan Harian ${dayName} (${dateStr})` });
      }

      // 2. Halaman Dokumentasi Foto (maksimal 8 foto per halaman = 4 baris x 2 kolom)
      const slots = getSlots(i) || [];
      for (let start = 0; start < slots.length; start += REVIT_PHOTOS_PER_PAGE) {
        const chunk = slots.slice(start, start + REVIT_PHOTOS_PER_PAGE);
        const imgs = await Promise.all(chunk.map((s) => loadImgSafe(resolvePhoto(s.id))));
        const pg = createRevitPageCanvas(scaleFactor, vectorDoc);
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

    if (vectorDoc) {
      return vectorDoc.buildBlob({
        quality: (pdfOpts && pdfOpts.quality) || 0.94,
        scaleFactor,
        maxBytes: pdfOpts && pdfOpts.maxBytes,
      });
    }
    return buildPdfBlobFromCanvases(pages.map((p) => p.canvas), { quality: (pdfOpts && pdfOpts.quality) || 0.90, maxBytes: pdfOpts && pdfOpts.maxBytes });
  }

  /** Bangun Workbook Excel .xlsx Asli Multi-Sheet (H1..H7) untuk Revitalisasi lengkap foto JPEG tertanam */
  function buildRevitXlsxBlob(rev, indices, getSlots, resolvePhoto) {
    const { HARI_NAMA, mondayOf, addDays } = global.SiteApi;
    const wb = new global.SiteZip.XlsxWorkbookBuilder();
    const mulai = mondayOf((rev && rev.mulai) || new Date());

    for (const i of indices) {
      const day = (rev && rev.days && rev.days[i]) || {};
      const dt = addDays(mulai, i);
      const dayName = HARI_NAMA[i] || `H${i + 1}`;
      const sh = wb.addSheet(`H${i + 1}`, {
        landscape: false,
        colWidths: [4.5, 16, 5.5, 1.4, 4.5, 15, 4.5, 1.4, 4.5, 15, 4.5, 1.4, 11, 5.5, 6, 5.5],
      });
      let r = 1;
      sh.merge(r, 0, r, 15, REVIT_TITLE, 1); sh.setRowHeight(r++, 22);
      sh.merge(r, 0, r, 15, REVIT_SUBTITLE, 2); sh.setRowHeight(r++, 17);
      const metaRows = [
        ['Nama Sekolah', revitSafeText((rev && rev.school) || ''), 'Hari', dayName],
        ['NPSN', revitSafeText((rev && rev.npsn) || ''), 'Tanggal', revitFmtDateLong(dt)],
        ['Kabupaten / Kota', revitSafeText((rev && rev.kab) || ''), 'Minggu Ke-', revitAngkaTerbilang(rev && rev.minggu)],
        ['Provinsi', revitSafeText((rev && rev.prov) || ''), 'Bulan', revitAngkaTerbilang(rev && rev.bulan)],
      ];
      for (const mr of metaRows) {
        sh.merge(r, 0, r, 1, mr[0], 3);
        sh.merge(r, 2, r, 8, `: ${mr[1]}`, 4);
        sh.merge(r, 9, r, 11, mr[2], 3);
        sh.merge(r, 12, r, 15, `: ${mr[3]}`, 4);
        sh.setRowHeight(r++, 16);
      }
      r++;
      // 4 tabel sejajar
      sh.setCell(r, 0, 'No', 5); sh.setCell(r, 1, 'Tenaga Kerja', 5); sh.setCell(r, 2, 'Jml', 5);
      sh.setCell(r, 4, 'No', 5); sh.setCell(r, 5, 'Alat Digunakan', 5); sh.setCell(r, 6, 'Ada', 5);
      sh.setCell(r, 8, 'No', 5); sh.setCell(r, 9, 'Material Onsite', 5); sh.setCell(r, 10, 'Ada', 5);
      sh.setCell(r, 12, 'No', 5); sh.merge(r, 13, r, 14, 'Material Onsite', 5); sh.setCell(r, 15, 'Ada', 5);
      sh.setRowHeight(r++, 18);

      const workers = Array.isArray(day.workers) ? day.workers : [];
      const tools = Array.isArray(day.tools) ? day.tools : [];
      const materials = Array.isArray(day.materials) ? day.materials : [];
      const periods = revitGetWeatherPeriods(day);
      const topRows = Math.max(10, 5 + periods.length);
      for (let k = 0; k < topRows; k++) {
        if (k < 10) {
          const w = workers[k];
          const t = tools[k] || '';
          const m = materials[k] || '';
          sh.setCell(r, 0, k + 1, 7);
          sh.setCell(r, 1, revitSafeText(w ? w.name : ''), 6);
          sh.setCell(r, 2, w && Number(w.count) > 0 ? Number(w.count) : '', 7);
          sh.setCell(r, 4, k + 1, 7);
          sh.setCell(r, 5, revitSafeText(t), 6);
          sh.setCell(r, 6, String(t).trim() ? '✓' : '', 7);
          sh.setCell(r, 8, k + 1, 7);
          sh.setCell(r, 9, revitSafeText(m), 6);
          sh.setCell(r, 10, String(m).trim() ? '✓' : '', 7);
        }
        if (k < 4) {
          const mr = materials[10 + k] || '';
          sh.setCell(r, 12, 11 + k, 7);
          sh.merge(r, 13, r, 14, revitSafeText(mr), 6);
          sh.setCell(r, 15, String(mr).trim() ? '✓' : '', 7);
        } else if (k === 4) {
          sh.setCell(r, 12, 'Cuaca', 5); sh.setCell(r, 13, 'Cerah', 5); sh.setCell(r, 14, 'Gerimis', 5); sh.setCell(r, 15, 'Hujan', 5);
        } else {
          const p = periods[k - 5];
          if (p) {
            sh.setCell(r, 12, `${p.start} - ${p.end}`, 22);
            sh.setCell(r, 13, p.condition === 0 ? '✓' : '', 7);
            sh.setCell(r, 14, p.condition === 1 ? '✓' : '', 7);
            sh.setCell(r, 15, p.condition === 2 ? '✓' : '', 7);
          }
        }
        sh.setRowHeight(r++, 16);
      }
      r++;
      sh.setCell(r, 0, 'No', 5);
      sh.merge(r, 1, r, 6, 'Kegiatan Pelaksanaan Hari Ini', 5);
      sh.merge(r, 7, r, 8, 'Volume', 5);
      sh.merge(r, 9, r, 10, 'Satuan', 5);
      sh.merge(r, 11, r, 15, 'Kendala / Solusi Saat Pelaksanaan', 5);
      sh.setRowHeight(r++, 18);
      const acts = Array.isArray(day.acts) ? day.acts : [];
      for (let k = 0; k < REVIT_MAX_ACTS; k++) {
        const a = acts[k] || {};
        sh.setCell(r, 0, k + 1, 7);
        sh.merge(r, 1, r, 6, revitSafeText(a.text || ''), 6);
        sh.merge(r, 7, r, 8, revitSafeText(a.volume || ''), 7);
        sh.merge(r, 9, r, 10, revitSafeText(a.unit || ''), 7);
        sh.merge(r, 11, r, 15, revitSafeText(revitFormatKendala(k, a.note || '')), 6);
        sh.setRowHeight(r++, 18);
      }
      r += 2;
      sh.merge(r, 0, r, 6, 'Mengetahui / Menyetujui,', 11);
      sh.merge(r, 8, r, 15, 'Dibuat / Diperiksa Oleh,', 11); r++;
      sh.merge(r, 0, r, 6, 'Ketua P2SP', 12);
      sh.merge(r, 8, r, 15, 'Pengawas Lapangan', 12); r++;
      const sigTop = r;
      r += 3;
      const ttdK = rev && rev.sigKetuaMode === 'custom' ? resolvePhoto('ttd_ketua') : '';
      const ttdP = rev && rev.sigPengawasMode === 'custom' ? resolvePhoto('ttd_pengawas') : '';
      if (ttdK) sh.addImage(2, sigTop - 1, 5, sigTop + 2, ttdK);
      if (ttdP) sh.addImage(10, sigTop - 1, 13, sigTop + 2, ttdP);
      sh.merge(r, 0, r, 6, revitSafeText((rev && rev.ketua) || ''), 13);
      sh.merge(r, 8, r, 15, revitSafeText((rev && rev.pengawas) || ''), 13);
      r += 2;

      // Foto dokumentasi 2 kolom tertanam langsung di sheet
      const slots = getSlots(i) || [];
      for (let k = 0; k < slots.length; k += 2) {
        const sl = slots[k], sr = slots[k + 1];
        sh.merge(r, 0, r, 6, revitSafeText(sl.label || ''), 9);
        if (sr) sh.merge(r, 8, r, 15, revitSafeText(sr.label || ''), 9);
        sh.setRowHeight(r++, 18);
        const top = r;
        for (let rr = 0; rr < 8; rr++) sh.setRowHeight(r + rr, 17);
        const sL = resolvePhoto(sl.id);
        sh.merge(top, 0, top + 7, 6, sL ? '' : '(Belum ada foto)', 10);
        if (sL) sh.addImage(0, top - 1, 7, top + 7, sL);
        if (sr) {
          const sR = resolvePhoto(sr.id);
          sh.merge(top, 8, top + 7, 15, sR ? '' : '(Belum ada foto)', 10);
          if (sR) sh.addImage(8, top - 1, 16, top + 7, sR);
        }
        r += 9;
      }
    }
    return wb.buildBlob();
  }

  async function buildRevitalisasiPdfBlob(client, activeSlotsFn, { dayIndex = null, revOverride = null, scope = 'revit', quality = 0.90, maxBytes = null } = {}) {
    const rev = revOverride || client.workspace.revitalisasi;
    const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
    const { ttdK, ttdP } = resolveRevitSignatures(rev, (sid) => photoSrcOf(client, scope, sid, { preferPng: true }));
    const getSlots = typeof activeSlotsFn === 'function'
      ? (i) => activeSlotsFn(i)
      : (i) => resolveRevitSlotsFromData(rev, client && client.revitConfig, i);
    return buildRevitalisasiPdfBlobFromData(
      rev,
      indices,
      getSlots,
      (slotId) => photoSrcOf(client, scope, slotId),
      ttdK,
      ttdP,
      { quality, maxBytes },
    );
  }

  function showXlsxReadyModal(modalRoot, blob, filename, title, summary, client = null) {
    const mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (modalRoot) {
      showDownloadReadyModal(modalRoot, { blob, filename, mimeType, title, summary, client });
    } else {
      downloadBlob(blob, filename);
    }
    return blob;
  }

  async function exportRevitalisasiData(rev, getSlots, resolvePhoto, ttdK, ttdP, { dayIndex = null, format = 'pdf', modalRoot = null, quality = 0.95, maxBytes = null, scaleFactor = 1.0, silent = false, client = null } = {}) {
    const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
    const label = revitExportFilename(rev, dayIndex);
    if (format === 'xls' || format === 'xlsx') {
      if (global.SiteZip && global.SiteZip.XlsxWorkbookBuilder) {
        const slotKeys = ['ttd_ketua', 'ttd_pengawas'];
        for (const i of indices) for (const sl of (getSlots(i) || [])) slotKeys.push(sl.id);
        const optResolve = await prepareXlsxPhotoResolver(resolvePhoto, slotKeys, { quality, scaleFactor, maxBytes });
        const blob = buildRevitXlsxBlob(rev, indices, getSlots, optResolve);
        if (silent) return { blob, filename: `${label}.xlsx`, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
        return showXlsxReadyModal(modalRoot, blob, `${label}.xlsx`, label, `Excel Resmi (.xlsx) Revitalisasi (${dayIndex != null ? '1 Hari' : '7 Hari'}) + Foto Tertanam`, client);
      }
      const rawHtml = buildRevitExcelHtml(label, rev, indices, getSlots, resolvePhoto);
      return downloadExcelHtml(`${label}.xls`, label, '', modalRoot, { rawHtml });
    }
    if (format === 'print') {
      const html = buildRevitPrintHtml(rev, indices, getSlots, resolvePhoto, ttdK, ttdP);
      printInPage(label, html);
      return null;
    }
    const pdfBlob = await buildRevitalisasiPdfBlobFromData(rev, indices, getSlots, resolvePhoto, ttdK, ttdP, { quality, maxBytes, scaleFactor });
    if (silent) return { blob: pdfBlob, filename: `${label}.pdf`, mimeType: 'application/pdf' };
    showDownloadReadyModal(modalRoot, {
      blob: pdfBlob,
      filename: `${label}.pdf`,
      mimeType: 'application/pdf',
      title: label,
      summary: `PDF Laporan Revitalisasi (${dayIndex != null ? '1 Hari' : '7 Hari'}) lengkap foto & TTD`,
      client,
    });
    return pdfBlob;
  }

  async function exportRevitalisasi(client, activeSlotsFn, { dayIndex = null, format = 'pdf', modalRoot = null, revOverride = null, scope = 'revit', quality = 0.95, maxBytes = null, scaleFactor = 1.0, silent = false } = {}) {
    await ensureScopePhotosHd(client, scope, modalRoot);
    const rev = revOverride || client.workspace.revitalisasi;
    const { ttdK, ttdP } = resolveRevitSignatures(rev, (sid) => photoSrcOf(client, scope, sid, { preferPng: true }));
    const getSlots = typeof activeSlotsFn === 'function'
      ? (i) => activeSlotsFn(i)
      : (i) => resolveRevitSlotsFromData(rev, client && client.revitConfig, i);
    return exportRevitalisasiData(
      rev,
      getSlots,
      (slotId) => photoSrcOf(client, scope, slotId),
      ttdK,
      ttdP,
      { dayIndex, format, modalRoot, quality, maxBytes, scaleFactor, silent, client },
    );
  }

  /* ====== Modul 2: Rehabilitasi (Delegasi ke SiteRehabExport — 7 cakupan dokumen penuh!) ====== */
  async function exportRehabData(reh, resolvePhoto, { mode = 'weekly', dayIndex = null, stagePct = 0, format = 'pdf', modalRoot = null, quality = 0.95, maxBytes = null, scaleFactor = 1.0, silent = false, client = null } = {}) {
    const R = global.SiteRehabExport;
    const fname = R.rehabFilename(reh, { mode, dayIndex, stagePct });
    if (format === 'xls' || format === 'xlsx') {
      const slotKeys = [];
      const dIdx = Math.max(0, Math.min(6, Number(dayIndex != null ? dayIndex : 0)));
      if (mode === '0_50_100') {
        for (let t = 1; t <= 30; t++) {
          slotKeys.push([`rehab_0pct_${t}`, `rehab_H${dIdx + 1}_${t}`], [`rehab_50pct_${t}`, ''], [`rehab_100pct_${t}`, '']);
        }
      } else if (mode === 'stage') {
        const pct = Math.trunc(Number(stagePct));
        for (let s = 1; s <= 30; s++) slotKeys.push([`rehab_${pct}pct_${s}`, `rehab_H${dIdx + 1}_${s}`]);
      } else {
        const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
        const maxSlots = Math.max(6, (reh.photoLabels || []).length);
        for (const i of indices) for (let s = 1; s <= maxSlots; s++) slotKeys.push([`rehab_H${i + 1}_${s}`, '']);
      }
      const optResolve = await prepareXlsxPhotoResolver(resolvePhoto, slotKeys, { quality, scaleFactor, maxBytes });
      const blob = R.buildRehabXlsxBlob(reh, { mode, dayIndex, stagePct, resolvePhoto: optResolve });
      if (silent) return { blob, filename: `${fname}.xlsx`, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
      return showXlsxReadyModal(modalRoot, blob, `${fname}.xlsx`, fname, `Excel Resmi (.xlsx) Rehabilitasi — ${mode}`, client);
    }
    if (format === 'print') {
      const canvases = await R.buildRehabPdfCanvases(reh, { mode, dayIndex, stagePct, resolvePhoto, scaleFactor });
      printInPage(fname, R.buildPrintHtmlFromCanvases(canvases));
      return null;
    }
    let pdfBlob;
    let pageCount = 0;
    if (global.SitePdfVector && R.buildRehabPdfVectorBlob) {
      const vec = await R.buildRehabPdfVectorBlob(reh, { mode, dayIndex, stagePct, resolvePhoto, quality, scaleFactor, maxBytes });
      pdfBlob = vec.blob;
      pageCount = vec.pageCount;
    } else {
      const canvases = await R.buildRehabPdfCanvases(reh, { mode, dayIndex, stagePct, resolvePhoto, scaleFactor });
      pdfBlob = buildPdfBlobFromCanvases(canvases, { quality, maxBytes });
      pageCount = canvases.length;
    }
    if (silent) return { blob: pdfBlob, filename: `${fname}.pdf`, mimeType: 'application/pdf' };
    showDownloadReadyModal(modalRoot, {
      blob: pdfBlob,
      filename: `${fname}.pdf`,
      mimeType: 'application/pdf',
      title: fname,
      summary: `PDF Vektor HD Rehabilitasi (${pageCount} halaman — Cover/Rekap/Kurva S/Harian/Foto)`,
    });
    return pdfBlob;
  }

  async function exportRehab(client, { mode = 'weekly', dayIndex = null, stagePct = 0, format = 'pdf', modalRoot = null, rehOverride = null, scope = 'rehab', quality = 0.95, maxBytes = null, scaleFactor = 1.0, silent = false } = {}) {
    await ensureScopePhotosHd(client, scope, modalRoot);
    const reh = rehOverride || client.workspace.rehabilitasi;
    const resolvePhoto = (slotId, fallbackId = '') => photoSrcOf(client, scope, slotId) || (fallbackId ? photoSrcOf(client, scope, fallbackId) : '');
    if (mode === 'batch_3_docs') {
      const files = [];
      for (const pct of [0, 50, 100]) {
        const res = await exportRehabData(reh, resolvePhoto, { mode: 'stage', dayIndex, stagePct: pct, format, modalRoot: null, quality, maxBytes, scaleFactor, silent: true, client });
        if (res && res.blob) {
          downloadBlob(res.blob, res.filename);
          files.push(res);
        }
      }
      if (modalRoot && files.length) {
        showDownloadReadyModal(modalRoot, {
          blob: files[files.length - 1].blob,
          filename: files[files.length - 1].filename,
          mimeType: files[files.length - 1].mimeType,
          title: 'Batch 3 Dokumen (0%, 50%, 100%)',
          summary: `3 dokumen (${files.map((f) => f.filename).join(', ')}) selesai disusun`,
          client,
        });
      }
      return files;
    }
    return exportRehabData(reh, resolvePhoto, { mode, dayIndex, stagePct, format, modalRoot, quality, maxBytes, scaleFactor, silent, client });
  }

  /* ====== Helper Gambar Cover bottomCenter (menjaga stampel GPS di bawah tetap utuh — persis Android!) ====== */
  function drawCoverBottomCenter(ctx, img, x, y, w, h) {
    const sw0 = img.naturalWidth || img.width;
    const sh0 = img.naturalHeight || img.height;
    if (!sw0 || !sh0) return;
    const sr = sw0 / sh0;
    const tr = w / h;
    let sx = 0, sy = 0, sw = sw0, sh = sh0;
    if (sr > tr) {
      sw = Math.round(sh0 * tr);
      sx = Math.round((sw0 - sw) / 2);
    } else if (sr < tr) {
      sh = Math.round(sw0 / tr);
      sy = Math.max(0, sh0 - sh); // bottomCenter!
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  function createLandscapeCanvas(scaleFactor = 1.0, vectorDoc = null) {
    const ptW = 841.89, ptH = 595.28;
    if (vectorDoc) {
      const pg = vectorDoc.addPage(ptW, ptH);
      return { canvas: pg, ctx: pg, w: ptW, h: ptH };
    }
    const clampedScale = Math.max(0.65, Math.min(1.25, Number(scaleFactor) || 1.0));
    const s = (EXPORT_BASE_SHORT_PX / 595.28) * clampedScale;
    const c = document.createElement('canvas');
    c.width = Math.round(ptW * s);
    c.height = Math.round(ptH * s);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.scale(c.width / ptW, c.height / ptH);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, ptW, ptH);
    return { canvas: c, ctx, w: ptW, h: ptH };
  }

  function createPortraitCanvas(scaleFactor = 1.0, vectorDoc = null) {
    const ptW = 595.28, ptH = 841.89;
    if (vectorDoc) {
      const pg = vectorDoc.addPage(ptW, ptH);
      return { canvas: pg, ctx: pg, w: ptW, h: ptH };
    }
    const clampedScale = Math.max(0.65, Math.min(1.25, Number(scaleFactor) || 1.0));
    const s = (EXPORT_BASE_SHORT_PX / 595.28) * clampedScale;
    const c = document.createElement('canvas');
    c.width = Math.round(ptW * s);
    c.height = Math.round(ptH * s);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.scale(c.width / ptW, c.height / ptH);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, ptW, ptH);
    return { canvas: c, ctx, w: ptW, h: ptH };
  }

  function fmtDateShortNums(raw) {
    const dt = global.SiteApi.parseLocalDate(raw);
    return `${String(dt.getDate()).padStart(2, '0')}_${String(dt.getMonth() + 1).padStart(2, '0')}_${dt.getFullYear()}`;
  }

  const ANDROID_DOC_MARGINS = { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 };

  /** Helper menggambar baris header info (PEKERJAAN / LOKASI / TAHUN) 100% persis Android DailyDoc & 0/50/100% */
  function drawDocMetaHeaderPdf(ctx, M, startY, W, { pekerjaan, lokasi, tahun }) {
    let y = startY;
    const rows = [
      { k: 'PEKERJAAN', v: String(pekerjaan || ''), maxLines: 2 },
      { k: 'LOKASI', v: String(lokasi || ''), maxLines: 1 },
      { k: 'TAHUN', v: String(tahun || ''), maxLines: 1 },
    ];
    const lblW = 110;
    const colW = 14;
    const valX = M + lblW + colW;
    const valW = W - lblW - colW;
    const lh = 12.2;
    ctx.fillStyle = '#000000';
    revitSetFont(ctx, 10, false); // Android: 10pt regular untuk label maupun nilai
    for (const row of rows) {
      const lines = wrapRevitLines(ctx, row.v, valW).slice(0, row.maxLines);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(row.k, M, y);
      ctx.textAlign = 'center';
      ctx.fillText(':', M + lblW + colW / 2, y);
      ctx.textAlign = 'left';
      for (let li = 0; li < lines.length; li++) {
        ctx.fillText(lines[li], valX, y + li * lh);
      }
      y += Math.max(1, lines.length) * lh + 3;
    }
    return y + 5; // total jeda 8pt sebelum tabel/bar
  }

  /* ====== Modul 3: Dokumentasi Harian (100% Selaras lib/daily_doc_pdf_filler.dart & daily_doc_xlsx_filler.dart) ====== */
  async function exportDailyDocData(dd, resolvePhoto, { format = 'pdf', modalRoot = null, quality = 0.95, maxBytes = null, scaleFactor = 1.0, silent = false, client = null } = {}) {
    const safePek = safeFilename(String(dd.pekerjaan || 'PEKERJAAN').toUpperCase()).slice(0, 48);
    const fname = `DOK_HARIAN_${safePek}_${fmtDateShortNums(dd.tanggal || new Date())}`;

    // Pastikan setiap halaman maksimal 6 foto (3x2) tanpa pernah menjatuhkan slot berlebih
    const flatPages = [];
    for (const pg of (dd.pages || [])) {
      const allSlots = Array.isArray(pg.slots) ? pg.slots : [];
      if (allSlots.length <= 6) {
        flatPages.push({ sectionTitle: pg.sectionTitle || `Halaman ${pg.pageIndex || flatPages.length + 1}`, slots: allSlots });
      } else {
        for (let s = 0; s < allSlots.length; s += 6) {
          const part = Math.floor(s / 6) + 1;
          const totalParts = Math.ceil(allSlots.length / 6);
          flatPages.push({
            sectionTitle: `${pg.sectionTitle || `Halaman ${pg.pageIndex || 1}`} (${part}/${totalParts})`,
            slots: allSlots.slice(s, s + 6),
          });
        }
      }
    }
    if (!flatPages.length) flatPages.push({ sectionTitle: 'Halaman 1', slots: [] });

    if (format === 'xls' || format === 'xlsx') {
      const slotKeys = [];
      for (const pg of flatPages) for (const s of (pg.slots || [])) if (s && s.slotId) slotKeys.push(s.slotId);
      const optResolve = await prepareXlsxPhotoResolver(resolvePhoto, slotKeys, { quality, scaleFactor, maxBytes });
      const wb = new global.SiteZip.XlsxWorkbookBuilder();
      const sh = wb.addSheet('HARIAN', {
        landscape: true,
        colWidths: Array(9).fill(15.66),
        margins: ANDROID_DOC_MARGINS,
        fitToPage: false,
      });
      const rowsPerPage = 36; // Persis Android DailyDocXlsxFiller (36 baris/halaman)
      const pekLines = String(dd.pekerjaan || '').split(/\r?\n/);

      flatPages.forEach((pg, pageIdx) => {
        const baseRow = pageIdx * rowsPerPage;
        // Baris 1: Judul Utama (A..I, Arial 12pt bold center, ht 24)
        sh.merge(baseRow + 1, 0, baseRow + 1, 8, 'DOKUMENTASI PEKERJAAN HARIAN', 32);
        sh.setRowHeight(baseRow + 1, 24);
        // Baris 2: Kosong (pemisah)
        // Baris 3..6: Info Proyek (A..C label bold, D..I nilai regular, thin border, ht 18)
        let infoRow = baseRow + 3;
        sh.merge(infoRow, 0, infoRow, 2, 'PEKERJAAN', 33);
        sh.merge(infoRow, 3, infoRow, 8, pekLines[0] || '', 34);
        sh.setRowHeight(infoRow, 18);
        infoRow++;
        if (pekLines.length > 1) {
          sh.merge(infoRow, 0, infoRow, 2, '', 33);
          sh.merge(infoRow, 3, infoRow, 8, pekLines.slice(1).join(' '), 34);
          sh.setRowHeight(infoRow, 18);
          infoRow++;
        }
        sh.merge(infoRow, 0, infoRow, 2, 'LOKASI', 33);
        sh.merge(infoRow, 3, infoRow, 8, dd.lokasi || '', 34);
        sh.setRowHeight(infoRow, 18);
        infoRow++;
        sh.merge(infoRow, 0, infoRow, 2, 'TAHUN', 33);
        sh.merge(infoRow, 3, infoRow, 8, dd.tahun || '', 34);
        sh.setRowHeight(infoRow, 18);

        // Baris 8: Section Title Bar (A..I, Arial 11pt bold LEFT, MEDIUM border, putih polos, ht 22)
        sh.merge(baseRow + 8, 0, baseRow + 8, 8, pg.sectionTitle || `Halaman ${pageIdx + 1}`, 35);
        sh.setRowHeight(baseRow + 8, 22);

        // Grid Foto 2 Baris × 3 Kolom (Row 1: 9..19 + Caption 20 + Spasi 21; Row 2: 22..32 + Caption 33)
        const slots = pg.slots || [];
        for (let rowGrid = 0; rowGrid < 2; rowGrid++) {
          const photoTopRow = rowGrid === 0 ? (baseRow + 9) : (baseRow + 22);
          const photoBottomRow = photoTopRow + 10; // 11 baris × ht 15
          const captionRow = photoBottomRow + 1;

          for (let r = photoTopRow; r <= photoBottomRow; r++) {
            sh.setRowHeight(r, 15);
            for (let c = 0; c < 9; c++) sh.setCell(r, c, '', 37);
          }

          for (let colGrid = 0; colGrid < 3; colGrid++) {
            const idx = rowGrid * 3 + colGrid;
            const s = slots[idx];
            const c0 = colGrid * 3;
            const src = s ? optResolve(s.slotId) : '';
            if (src) {
              sh.addImage(c0, photoTopRow - 1, c0 + 3, photoBottomRow, src, {
                lockAspect: true,
                border: true,
                name: `DailyDoc_P${pageIdx + 1}_Foto_${idx + 1}`,
              });
            }
            const cap = (s && String(s.caption || '').trim()) ? String(s.caption).trim() : `Foto ${idx + 1}`;
            sh.merge(captionRow, c0, captionRow, c0 + 2, cap, 37);
          }
          sh.setRowHeight(captionRow, 20);
          if (rowGrid === 0) sh.setRowHeight(captionRow + 1, 8);
        }
      });

      const blob = wb.buildBlob();
      if (silent) return { blob, filename: `${fname}.xlsx`, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
      return showXlsxReadyModal(modalRoot, blob, `${fname}.xlsx`, fname, `Excel Resmi (.xlsx) Dokumentasi Harian (${flatPages.length} hal)`, client);
    }

    const vectorDoc = (format === 'pdf' && global.SitePdfVector) ? new global.SitePdfVector.PdfVectorDocument() : null;
    const canvases = [];
    for (const pg of flatPages) {
      const p = createLandscapeCanvas(scaleFactor, vectorDoc);
      const ctx = p.ctx;
      const M = 22;
      const W = p.w - M * 2;
      let y = M;
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      revitSetFont(ctx, 12.5, true);
      ctx.fillText('DOKUMENTASI PEKERJAAN HARIAN', p.w / 2, y);
      y += 24;

      y = drawDocMetaHeaderPdf(ctx, M, y, W, {
        pekerjaan: dd.pekerjaan || '',
        lokasi: dd.lokasi || '',
        tahun: dd.tahun || '',
      });

      // Bar Section Title (putih polos, border 0.8pt hitam, Times 10pt regular — persis Android)
      const secH = 19;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(M, y, W, secH);
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(M, y, W, secH);
      revitSetFont(ctx, 10, false);
      ctx.fillStyle = '#000000';
      drawClippedSingleLine(ctx, pg.sectionTitle || 'Halaman 1', M + 6, y + secH / 2, W - 12, 'left');
      y += secH;

      const slots = (pg.slots || []).slice(0, 6);
      const imgs = await Promise.all(slots.map((s) => loadImgSafe(resolvePhoto(s.slotId))));
      const colW = W / 3;
      const photoH = colW / (16 / 9);
      for (let idx = 0; idx < 6; idx++) {
        const row = Math.floor(idx / 3);
        const col = idx % 3;
        const cx = M + col * colW;
        const cy = y + row * photoH;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(cx, cy, colW, photoH);
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(cx, cy, colW, photoH);
        if (imgs[idx]) {
          drawCoverBottomCenter(ctx, imgs[idx], cx + 1, cy + 1, colW - 2, photoH - 2);
        } else {
          ctx.fillStyle = '#757575';
          revitSetFont(ctx, 9, false);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const cap = (slots[idx] && String(slots[idx].caption || '').trim()) ? slots[idx].caption : `Foto ${idx + 1}`;
          ctx.fillText(revitSafeText(cap), cx + colW / 2, cy + photoH / 2);
        }
      }
      canvases.push(p.canvas);
    }

    if (format === 'print') {
      printInPage(fname, global.SiteRehabExport.buildPrintHtmlFromCanvases(canvases));
      return null;
    }
    const pdfBlob = vectorDoc
      ? vectorDoc.buildBlob({ quality, scaleFactor, maxBytes })
      : buildPdfBlobFromCanvases(canvases, { quality, maxBytes });
    if (silent) return { blob: pdfBlob, filename: `${fname}.pdf`, mimeType: 'application/pdf' };
    showDownloadReadyModal(modalRoot, {
      blob: pdfBlob,
      filename: `${fname}.pdf`,
      mimeType: 'application/pdf',
      title: fname,
      summary: `PDF Vektor HD Dokumentasi Harian Landscape 3×2 (${canvases.length} halaman)`,
    });
    return pdfBlob;
  }

  async function exportDailyDoc(client, { format = 'pdf', modalRoot = null, quality = 0.95, maxBytes = null, scaleFactor = 1.0, silent = false } = {}) {
    await ensureScopePhotosHd(client, 'daily_doc', modalRoot);
    return exportDailyDocData(
      client.workspace.dailyDoc,
      (slotId) => photoSrcOf(client, 'daily_doc', slotId),
      { format, modalRoot, quality, maxBytes, scaleFactor, silent, client },
    );
  }

  /* ====== Modul 4: Dokumentasi 0% 50% 100% (100% Selaras lib/progress_050100_pdf_filler.dart & progress_050100_xlsx_filler.dart) ====== */
  async function exportP050100Data(p0, resolvePhoto, { format = 'pdf', modalRoot = null, quality = 0.95, maxBytes = null, scaleFactor = 1.0, silent = false, client = null } = {}) {
    const hdr = (Array.isArray(p0.colHeaders) && p0.colHeaders.length === 3) ? p0.colHeaders : ['DOKUMENTASI 0%', 'DOKUMENTASI 50%', 'DOKUMENTASI 100%'];
    const safePek = safeFilename(String(p0.pekerjaan || 'PEKERJAAN').toUpperCase()).slice(0, 48);
    const fname = `DOK_0_50_100_${safePek}_${fmtDateShortNums(p0.tanggal || new Date())}`;

    // Ratakan halaman menjadi chunk 2 titik per halaman Landscape (mencegah tumpang tindih jika >2 titik)
    const pageChunks = [];
    for (const pg of (p0.pages || [])) {
      const titiks = Array.isArray(pg.titiks) ? pg.titiks : [];
      if (!titiks.length) {
        pageChunks.push([]);
      } else {
        for (let s = 0; s < titiks.length; s += 2) {
          pageChunks.push(titiks.slice(s, s + 2));
        }
      }
    }
    if (!pageChunks.length) pageChunks.push([]);

    if (format === 'xls' || format === 'xlsx') {
      const slotKeys = [];
      for (const chunk of pageChunks) {
        for (const t of chunk) {
          if (t && t.slotCol1) slotKeys.push(t.slotCol1);
          if (t && t.slotCol2) slotKeys.push(t.slotCol2);
          if (t && t.slotCol3) slotKeys.push(t.slotCol3);
        }
      }
      const optResolve = await prepareXlsxPhotoResolver(resolvePhoto, slotKeys, { quality, scaleFactor, maxBytes });
      const wb = new global.SiteZip.XlsxWorkbookBuilder();
      const sh = wb.addSheet('0 50 100', {
        landscape: true,
        colWidths: Array(9).fill(15.66),
        margins: ANDROID_DOC_MARGINS,
        fitToPage: false,
      });
      const rowsPerPage = 35; // Persis Android Progress050100XlsxFiller (35 baris/halaman)
      const pekLines = String(p0.pekerjaan || '').split(/\r?\n/);

      pageChunks.forEach((chunk, pageIdx) => {
        const baseRow = pageIdx * rowsPerPage;
        // Baris 1: Judul Utama (A..I, Arial 12pt bold center, ht 24)
        sh.merge(baseRow + 1, 0, baseRow + 1, 8, 'DOKUMENTASI PEKERJAAN 0% 50% 100%', 32);
        sh.setRowHeight(baseRow + 1, 24);
        // Baris 2: Kosong (pemisah)
        // Baris 3..6: Info Proyek (A..C label bold, D..I nilai regular, thin border, ht 18)
        let infoRow = baseRow + 3;
        sh.merge(infoRow, 0, infoRow, 2, 'PEKERJAAN', 33);
        sh.merge(infoRow, 3, infoRow, 8, pekLines[0] || '', 34);
        sh.setRowHeight(infoRow, 18);
        infoRow++;
        if (pekLines.length > 1) {
          sh.merge(infoRow, 0, infoRow, 2, '', 33);
          sh.merge(infoRow, 3, infoRow, 8, pekLines.slice(1).join(' '), 34);
          sh.setRowHeight(infoRow, 18);
          infoRow++;
        }
        sh.merge(infoRow, 0, infoRow, 2, 'LOKASI', 33);
        sh.merge(infoRow, 3, infoRow, 8, p0.lokasi || '', 34);
        sh.setRowHeight(infoRow, 18);
        infoRow++;
        sh.merge(infoRow, 0, infoRow, 2, 'TAHUN', 33);
        sh.merge(infoRow, 3, infoRow, 8, p0.tahun || '', 34);
        sh.setRowHeight(infoRow, 18);

        // Baris 7: 3 Header Kolom (A..C, D..F, G..I, Arial 11pt bold CENTERED, MEDIUM border, putih polos, ht 22)
        sh.merge(baseRow + 7, 0, baseRow + 7, 2, hdr[0], 36);
        sh.merge(baseRow + 7, 3, baseRow + 7, 5, hdr[1], 36);
        sh.merge(baseRow + 7, 6, baseRow + 7, 8, hdr[2], 36);
        sh.setRowHeight(baseRow + 7, 22);

        const pcts = ['0%', '50%', '100%'];
        const drawTitikXlsx = (t, tIdx, photoTopRow, captionRow) => {
          const photoBottomRow = photoTopRow + 10; // 11 baris × ht 15
          for (let r = photoTopRow; r <= photoBottomRow; r++) {
            sh.setRowHeight(r, 15);
            for (let c = 0; c < 9; c++) sh.setCell(r, c, '', 37);
          }
          const sids = [t.slotCol1, t.slotCol2, t.slotCol3];
          const baseLbl = (t.label && String(t.label).trim()) ? String(t.label).trim() : `Titik ${tIdx}`;
          sids.forEach((sid, ci) => {
            const c0 = ci * 3;
            const src = sid ? optResolve(sid) : '';
            if (src) {
              sh.addImage(c0, photoTopRow - 1, c0 + 3, photoBottomRow, src, {
                lockAspect: true,
                border: true,
                name: `P050100_P${pageIdx + 1}_T${tIdx}_${pcts[ci]}`,
              });
            }
            sh.merge(captionRow, c0, captionRow, c0 + 2, `${baseLbl} (${pcts[ci]})`, 37);
          });
          sh.setRowHeight(captionRow, 20);
        };

        // Titik 1: Box rows baseRow+8..18, Caption baseRow+19
        if (chunk[0]) drawTitikXlsx(chunk[0], 1, baseRow + 8, baseRow + 19);
        // Spasi antar baris titik: baseRow+20 (ht 8)
        sh.setRowHeight(baseRow + 20, 8);
        // Titik 2: Box rows baseRow+21..31, Caption baseRow+32
        if (chunk[1]) drawTitikXlsx(chunk[1], 2, baseRow + 21, baseRow + 32);
      });

      const blob = wb.buildBlob();
      if (silent) return { blob, filename: `${fname}.xlsx`, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
      return showXlsxReadyModal(modalRoot, blob, `${fname}.xlsx`, fname, `Excel Resmi (.xlsx) Dokumentasi 0% 50% 100% (${pageChunks.length} hal)`, client);
    }

    const vectorDoc = (format === 'pdf' && global.SitePdfVector) ? new global.SitePdfVector.PdfVectorDocument() : null;
    const canvases = [];
    for (const chunk of pageChunks) {
      const p = createLandscapeCanvas(scaleFactor, vectorDoc);
      const ctx = p.ctx;
      const M = 22;
      const W = p.w - M * 2;
      let y = M;
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      revitSetFont(ctx, 12.5, true);
      ctx.fillText('DOKUMENTASI PEKERJAAN 0% 50% 100%', p.w / 2, y);
      y += 24;

      y = drawDocMetaHeaderPdf(ctx, M, y, W, {
        pekerjaan: p0.pekerjaan || '',
        lokasi: p0.lokasi || '',
        tahun: p0.tahun || '',
      });

      // 3 Header Kolom (putih polos, border 0.8pt hitam, Times 10pt bold LEFT — persis Android)
      const colW = W / 3;
      const hdrH = 20;
      for (let c = 0; c < 3; c++) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(M + c * colW, y, colW, hdrH);
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(M + c * colW, y, colW, hdrH);
        ctx.fillStyle = '#000000';
        revitSetFont(ctx, 10, true);
        drawClippedSingleLine(ctx, hdr[c], M + c * colW + 4, y + hdrH / 2, colW - 8, 'left');
      }
      y += hdrH;

      const photoH = colW / (16 / 9);
      const pctLabels = ['0%', '50%', '100%'];
      const rowCount = Math.max(1, Math.min(2, chunk.length));
      for (let r = 0; r < rowCount; r++) {
        const t = chunk[r];
        const sids = t ? [t.slotCol1, t.slotCol2, t.slotCol3] : ['', '', ''];
        const imgs = await Promise.all(sids.map((sid) => loadImgSafe(sid ? resolvePhoto(sid) : '')));
        for (let c = 0; c < 3; c++) {
          const cx = M + c * colW;
          const cy = y + r * photoH;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(cx, cy, colW, photoH);
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = 0.8;
          ctx.strokeRect(cx, cy, colW, photoH);
          if (imgs[c]) {
            drawCoverBottomCenter(ctx, imgs[c], cx + 1, cy + 1, colW - 2, photoH - 2);
          } else {
            ctx.fillStyle = '#757575';
            revitSetFont(ctx, 9, false);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(pctLabels[c], cx + colW / 2, cy + photoH / 2);
          }
        }
      }
      canvases.push(p.canvas);
    }

    if (format === 'print') {
      printInPage(fname, global.SiteRehabExport.buildPrintHtmlFromCanvases(canvases));
      return null;
    }
    const pdfBlob = vectorDoc
      ? vectorDoc.buildBlob({ quality, scaleFactor, maxBytes })
      : buildPdfBlobFromCanvases(canvases, { quality, maxBytes });
    if (silent) return { blob: pdfBlob, filename: `${fname}.pdf`, mimeType: 'application/pdf' };
    showDownloadReadyModal(modalRoot, {
      blob: pdfBlob,
      filename: `${fname}.pdf`,
      mimeType: 'application/pdf',
      title: fname,
      summary: `PDF Vektor HD Dokumentasi 0% 50% 100% Landscape 3×2 (${canvases.length} halaman)`,
    });
    return pdfBlob;
  }

  async function exportP050100(client, { format = 'pdf', modalRoot = null, quality = 0.95, maxBytes = null, scaleFactor = 1.0, silent = false } = {}) {
    await ensureScopePhotosHd(client, 'p050100', modalRoot);
    return exportP050100Data(
      client.workspace.progress050100,
      (slotId) => photoSrcOf(client, 'p050100', slotId),
      { format, modalRoot, quality, maxBytes, scaleFactor, silent, client },
    );
  }

  /* ====== Modul 5: Program Custom (Campuran Landscape Hal 1 + Portrait Foto + XLSX Asli) ====== */
  async function exportCustomFreeData(cp, resolvePhoto, { format = 'pdf', modalRoot = null, quality = 0.95, maxBytes = null, scaleFactor = 1.0, silent = false, client = null } = {}) {
    const data = cp.customData || {};
    const cols = Array.isArray(data.columns) && data.columns.length ? data.columns : ['Uraian'];
    const rows = Array.isArray(data.rows) ? data.rows : [];
    const labels = Array.isArray(data.photoLabels) ? data.photoLabels : [];
    const safeNm = safeFilename(String(cp.name || 'CUSTOM').toUpperCase()).slice(0, 32);
    const fname = `CUSTOM_${safeNm}_${fmtDateShortNums(new Date())}`;

    if (format === 'xls' || format === 'xlsx') {
      const slotKeys = labels.map((_, k) => `custom_${cp.id}_${k + 1}`);
      const optResolve = await prepareXlsxPhotoResolver(resolvePhoto, slotKeys, { quality, scaleFactor, maxBytes });
      const wb = new global.SiteZip.XlsxWorkbookBuilder();
      const totalCols = cols.length + 1;
      const sh = wb.addSheet('LaporanCustom', { landscape: true, colWidths: [6, ...cols.map(() => 20)] });
      let r = 1;
      sh.merge(r, 0, r, totalCols - 1, String(cp.name || 'LAPORAN CUSTOM').toUpperCase(), 1); sh.setRowHeight(r++, 24);
      sh.merge(r, 0, r, totalCols - 1, `${cp.institution || 'Program Custom'} — Minggu ke-${data.weekNumber || 1}`, 2); r++;
      if (cp.subtitle) { sh.merge(r, 0, r, totalCols - 1, cp.subtitle, 11); r++; }
      r++;
      sh.setCell(r, 0, 'NO', 5);
      cols.forEach((c, ci) => sh.setCell(r, ci + 1, c, 5));
      sh.setRowHeight(r++, 20);
      rows.forEach((row, ri) => {
        sh.setCell(r, 0, ri + 1, 7);
        cols.forEach((_, ci) => sh.setCell(r, ci + 1, (row && row[ci]) || '', 6));
        r++;
      });
      if (data.notes && String(data.notes).trim()) {
        r++;
        sh.merge(r, 0, r, totalCols - 1, `Catatan: ${data.notes}`, 4); r++;
      }
      r += 2;
      const half = Math.max(1, Math.floor(totalCols / 2));
      sh.merge(r, 0, r, half - 1, 'Pelaksana Lapangan,', 11);
      sh.merge(r, half, r, totalCols - 1, 'Mengetahui / Pengawas,', 11);
      r += 4;
      sh.merge(r, 0, r, half - 1, data.leaderName || '( ...................... )', 13);
      sh.merge(r, half, r, totalCols - 1, data.supervisorName || '( ...................... )', 13);
      r += 2;

      if (labels.length) {
        sh.merge(r, 0, r, totalCols - 1, `DOKUMENTASI FOTO LAPANGAN — ${String(cp.name || '').toUpperCase()}`, 1); sh.setRowHeight(r++, 22);
        for (let k = 0; k < labels.length; k += 2) {
          sh.merge(r, 0, r, half - 1, labels[k], 9);
          if (k + 1 < labels.length) sh.merge(r, half, r, totalCols - 1, labels[k + 1], 9);
          sh.setRowHeight(r++, 18);
          const top = r;
          for (let rr = 0; rr < 9; rr++) sh.setRowHeight(r + rr, 17);
          const sL = optResolve(`custom_${cp.id}_${k + 1}`);
          sh.merge(top, 0, top + 8, half - 1, sL ? '' : '(Belum ada foto)', 10);
          if (sL) sh.addImage(0, top - 1, half, top + 8, sL);
          if (k + 1 < labels.length) {
            const sR = optResolve(`custom_${cp.id}_${k + 2}`);
            sh.merge(top, half, top + 8, totalCols - 1, sR ? '' : '(Belum ada foto)', 10);
            if (sR) sh.addImage(half, top - 1, totalCols, top + 8, sR);
          }
          r += 10;
        }
      }
      const blob = wb.buildBlob();
      if (silent) return { blob, filename: `${fname}.xlsx`, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
      return showXlsxReadyModal(modalRoot, blob, `${fname}.xlsx`, fname, `Excel Resmi (.xlsx) Program Custom ${cp.name}`, client);
    }

    const vectorDoc = (format === 'pdf' && global.SitePdfVector) ? new global.SitePdfVector.PdfVectorDocument() : null;
    const canvases = [];
    // Halaman 1: A4 Landscape (Tabel dengan kolom NO + Catatan bawah + 2 TTD)
    const p1 = createLandscapeCanvas(scaleFactor, vectorDoc);
    const ctx = p1.ctx;
    const M = 20;
    const W = p1.w - M * 2;
    let y = M;
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    revitSetFont(ctx, 13, true);
    ctx.fillText(revitSafeText(String(cp.name || 'LAPORAN CUSTOM').toUpperCase()), p1.w / 2, y);
    y += 18;
    revitSetFont(ctx, 9, false);
    ctx.fillText(revitSafeText(`${cp.institution || 'Program Custom'} - Minggu ke-${data.weekNumber || 1}`), p1.w / 2, y);
    y += 16;

    const specs = [{ fixed: 28 }, ...cols.map(() => ({ flex: 1 }))];
    const tRows = [
      { bg: '#D9E1F2', minHeight: 20, cells: [{ text: 'NO', bold: true, align: 'center', fontSize: 8 }, ...cols.map((c) => ({ text: c, bold: true, align: 'center', fontSize: 8 }))] },
      ...(rows.length ? rows : [cols.map(() => '')]).map((r, ri) => ({
        minHeight: 18,
        cells: [{ text: String(ri + 1), align: 'center', fontSize: 8 }, ...cols.map((_, ci) => ({ text: (r && r[ci]) || '', fontSize: 8 }))],
      })),
    ];
    y = drawRevitTable(ctx, M, y, W, specs, tRows, { borderWidth: 0.5 });

    if (data.notes && String(data.notes).trim()) {
      y += 10;
      revitSetFont(ctx, 8.5, false);
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      for (const ln of wrapRevitLines(ctx, `Catatan: ${data.notes}`, W).slice(0, 4)) {
        ctx.fillText(ln, M, y);
        y += 11;
      }
    }

    // 2 TTD di bagian bawah halaman 1
    const sigY = Math.max(y + 18, p1.h - M - 88);
    const half = W / 2;
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    revitSetFont(ctx, 8.5, false);
    ctx.fillText('Pelaksana Lapangan,', M + half * 0.5, sigY);
    ctx.fillText('Mengetahui / Pengawas,', M + half * 1.5, sigY);
    const drawU = (txt, cx, uy) => {
      const s = revitSafeText(txt || '( ...................... )');
      revitSetFont(ctx, 8.5, true);
      ctx.fillText(s, cx, uy);
      const tw = ctx.measureText(s).width;
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(cx - tw / 2, uy + 9.2); ctx.lineTo(cx + tw / 2, uy + 9.2); ctx.stroke();
    };
    drawU(data.leaderName, M + half * 0.5, sigY + 56);
    drawU(data.supervisorName, M + half * 1.5, sigY + 56);
    canvases.push(p1.canvas);

    // Halaman 2+: A4 Portrait (6 slot foto per halaman = 2x3, contain, #D9E1F2 label atas)
    if (labels.length) {
      const PER = 6;
      for (let start = 0; start < labels.length; start += PER) {
        const chunk = labels.slice(start, start + PER);
        const imgs = await Promise.all(chunk.map((_, idx) => loadImgSafe(resolvePhoto(`custom_${cp.id}_${start + idx + 1}`))));
        const pg = createPortraitCanvas(scaleFactor, vectorDoc);
        const pctx = pg.ctx;
        let py = M;
        pctx.fillStyle = '#000000';
        pctx.textAlign = 'center';
        pctx.textBaseline = 'top';
        revitSetFont(pctx, 11, true);
        pctx.fillText(revitSafeText(`DOKUMENTASI FOTO - ${String(cp.name || '').toUpperCase()}`), pg.w / 2, py);
        py += 20;
        const pW = pg.w - M * 2;
        const gap = 10;
        const cardW = (pW - gap) / 2;
        const barH = 18;
        const photoH = cardW / 1.5;

        for (let i = 0; i < chunk.length; i++) {
          const row = Math.floor(i / 2);
          const col = i % 2;
          const cx = M + col * (cardW + gap);
          const cy = py + row * (barH + photoH + 10);
          pctx.fillStyle = '#D9E1F2';
          pctx.fillRect(cx, cy, cardW, barH);
          pctx.strokeStyle = '#000000';
          pctx.lineWidth = 0.6;
          pctx.strokeRect(cx, cy, cardW, barH);
          pctx.fillStyle = '#000000';
          revitSetFont(pctx, 7.5, true);
          drawClippedSingleLine(pctx, chunk[i], cx + 5, cy + barH / 2, cardW - 10, 'left');
          const imgY = cy + barH;
          pctx.fillStyle = '#FFFFFF';
          pctx.fillRect(cx, imgY, cardW, photoH);
          pctx.strokeRect(cx, imgY, cardW, photoH);
          if (imgs[i]) {
            const rFit = Math.min((cardW - 4) / imgs[i].naturalWidth, (photoH - 4) / imgs[i].naturalHeight);
            const dw = imgs[i].naturalWidth * rFit;
            const dh = imgs[i].naturalHeight * rFit;
            pctx.drawImage(imgs[i], cx + (cardW - dw) / 2, imgY + (photoH - dh) / 2, dw, dh);
          } else {
            pctx.fillStyle = '#9E9E9E';
            revitSetFont(pctx, 8, false);
            pctx.textAlign = 'center';
            pctx.textBaseline = 'middle';
            pctx.fillText('(Belum ada foto)', cx + cardW / 2, imgY + photoH / 2);
          }
        }
        canvases.push(pg.canvas);
      }
    }

    if (format === 'print') {
      printInPage(fname, global.SiteRehabExport.buildPrintHtmlFromCanvases(canvases));
      return null;
    }
    const pdfBlob = vectorDoc
      ? vectorDoc.buildBlob({ quality, scaleFactor, maxBytes })
      : buildPdfBlobFromCanvases(canvases, { quality, maxBytes });
    if (silent) return { blob: pdfBlob, filename: `${fname}.pdf`, mimeType: 'application/pdf' };
    showDownloadReadyModal(modalRoot, {
      blob: pdfBlob,
      filename: `${fname}.pdf`,
      mimeType: 'application/pdf',
      title: fname,
      summary: `PDF Vektor HD Program Custom ${cp.name} (${canvases.length} halaman)`,
    });
    return pdfBlob;
  }

  async function exportCustomFree(client, cp, opts = {}) {
    const scope = `custom/${cp.id}`;
    await ensureScopePhotosHd(client, scope, opts && opts.modalRoot);
    if (cp.templateType === 'revitalisasi' && cp.revitalisasiData) {
      return exportRevitalisasi(client, null, { ...opts, revOverride: cp.revitalisasiData, scope });
    }
    if (cp.templateType === 'rehabilitasi' && cp.rehabilitasiData) {
      return exportRehab(client, { ...opts, rehOverride: cp.rehabilitasiData, scope });
    }
    return exportCustomFreeData(cp, (slotId) => photoSrcOf(client, scope, slotId), { ...opts, client });
  }

  /* ====== Headless Builder untuk Auto-Upload XLSX + PDF saat Kirim ke Admin (reportFileUrls) ====== */
  async function buildSubmissionDocumentBlobs(client, { programType, customProgramId = null, singleDayIndex = null, isRehabProgress = false } = {}) {
    const out = [];
    const common = { silent: true, quality: 0.88, maxBytes: 6 * 1024 * 1024, scaleFactor: 0.85 };
    try {
      if (programType === 'dok_harian') {
        out.push(await exportDailyDoc(client, { ...common, format: 'xlsx' }));
        out.push(await exportDailyDoc(client, { ...common, format: 'pdf' }));
      } else if (programType === '0_50_100') {
        out.push(await exportP050100(client, { ...common, format: 'xlsx' }));
        out.push(await exportP050100(client, { ...common, format: 'pdf' }));
      } else if (programType === 'rehabilitasi') {
        const mode = isRehabProgress ? '0_50_100' : (singleDayIndex != null ? 'day' : 'weekly');
        out.push(await exportRehab(client, { ...common, mode, dayIndex: singleDayIndex, format: 'xlsx' }));
        out.push(await exportRehab(client, { ...common, mode, dayIndex: singleDayIndex, format: 'pdf' }));
      } else if (programType === 'custom' && customProgramId) {
        const cp = ((client.workspace.extras && client.workspace.extras.customPrograms) || []).find((x) => x.id === customProgramId);
        if (cp) {
          out.push(await exportCustomFree(client, cp, { ...common, dayIndex: singleDayIndex, format: 'xlsx' }));
          out.push(await exportCustomFree(client, cp, { ...common, dayIndex: singleDayIndex, format: 'pdf' }));
        }
      } else {
        out.push(await exportRevitalisasi(client, null, { ...common, dayIndex: singleDayIndex, format: 'xlsx' }));
        out.push(await exportRevitalisasi(client, null, { ...common, dayIndex: singleDayIndex, format: 'pdf' }));
      }
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) console.error('buildSubmissionDocumentBlobs error:', err);
      out._lastError = String(err && err.stack ? err.stack : err);
    }
    const filtered = out.filter((x) => x && x.blob && x.filename);
    if (out._lastError) filtered._lastError = out._lastError;
    return filtered;
  }

  /* ====== Ekspor Kiriman Admin — Dispatch SEMUA 5 Modul + Auto-Download Foto HD Drive ====== */
  async function exportAdminSubmission(sub, { format = 'pdf', modalRoot = null, client = null, onStatus = null, quality = 0.94, maxBytes = null, scaleFactor = 1.0 } = {}) {
    const thumbs = (sub && sub.payloadJson && sub.payloadJson.photoThumbnails) || {};
    const driveMap = (sub && sub.photoDriveMap) || {};
    const hdMap = {};

    // Unduh foto HD yang ada di Drive sebelum menyusun PDF/XLSX (persis Android downloadSubmissionPhotosToTemp)
    if (client && typeof client.downloadPhotoFromDrive === 'function') {
      const driveEntries = Object.entries(driveMap).filter(([k, fid]) => fid && !global.SiteApi.isSidecarPhotoKey(k));
      for (let i = 0; i < driveEntries.length; i++) {
        const [k, fid] = driveEntries[i];
        const sid = k.replace(/\.(jpe?g|png)$/i, '');
        if (onStatus) onStatus(`Mengunduh foto HD ${i + 1}/${driveEntries.length} dari Google Drive...`);
        try {
          const dataUrl = await client.downloadPhotoFromDrive(fid);
          if (dataUrl) hdMap[sid] = dataUrl;
        } catch (_) {}
      }
    }

    const toSrc = (raw) => {
      if (!raw || typeof raw !== 'string') return '';
      return raw.startsWith('data:') ? raw : `data:image/jpeg;base64,${raw}`;
    };
    const resolvePhoto = (slotId) => hdMap[slotId] || toSrc(thumbs[slotId] || thumbs[`${slotId}.jpg`] || thumbs[`${slotId}.png`] || '');
    const p = sub && sub.payloadJson;
    const pType = String((sub && sub.programType) || '').toLowerCase();

    if (p && typeof p === 'object') {
      if (pType === 'dok_harian' && Array.isArray(p.pages)) {
        return exportDailyDocData(p, resolvePhoto, { format, modalRoot, quality, maxBytes, scaleFactor });
      }
      if (pType === '0_50_100' && Array.isArray(p.pages)) {
        return exportP050100Data(p, resolvePhoto, { format, modalRoot, quality, maxBytes, scaleFactor });
      }
      if (pType === 'rehabilitasi' && (Array.isArray(p.days) || Array.isArray(p.sections))) {
        const isProg = /progres_0_50_100/i.test(String(sub.id || '')) || /progres fisik 0%/i.test(String(sub.programName || ''));
        const idMatch = /_H([1-7])(?:$|_)/i.exec(String(sub.id || ''));
        const dayIndex = idMatch ? Number(idMatch[1]) - 1 : null;
        const mode = isProg ? '0_50_100' : (dayIndex != null ? 'day' : 'weekly');
        return exportRehabData(p, resolvePhoto, { mode, dayIndex, format, modalRoot, quality, maxBytes, scaleFactor });
      }
      if (pType === 'custom') {
        if (p.templateType === 'revitalisasi' && p.revitalisasiData) {
          const rev = p.revitalisasiData;
          const { ttdK, ttdP } = resolveRevitSignatures(rev, resolvePhoto);
          return exportRevitalisasiData(rev, (i) => resolveRevitSlotsFromData(rev, client && client.revitConfig, i), resolvePhoto, ttdK, ttdP, { format, modalRoot, quality, maxBytes, scaleFactor });
        }
        if (p.templateType === 'rehabilitasi' && p.rehabilitasiData) {
          return exportRehabData(p.rehabilitasiData, resolvePhoto, { mode: 'weekly', format, modalRoot, quality, maxBytes, scaleFactor });
        }
        if (p.customData) {
          return exportCustomFreeData(p, resolvePhoto, { format, modalRoot, quality, maxBytes, scaleFactor });
        }
      }
      if ((pType === 'revitalisasi' || String(sub.programName || '').toLowerCase() === 'revitalisasi') && Array.isArray(p.days)) {
        const rev = { ...p, minggu: p.minggu != null ? p.minggu : (sub.weekNumber || 1) };
        const idMatch = /_H([1-7])(?:$|_)/i.exec(String(sub.id || ''));
        const dayIndex = idMatch ? Number(idMatch[1]) - 1 : null;
        const { ttdK, ttdP } = resolveRevitSignatures(rev, resolvePhoto);
        return exportRevitalisasiData(rev, (i) => resolveRevitSlotsFromData(rev, client && client.revitConfig, i), resolvePhoto, ttdK, ttdP, { dayIndex, format, modalRoot, quality, maxBytes, scaleFactor });
      }
    }

    // Fallback untuk kiriman lama tanpa payload lengkap
    const title = safeFilename(`Laporan_${sub.username || 'user'}_${sub.programType || 'proyek'}_M${sub.weekNumber || 1}`);
    const keys = Array.from(new Set([...Object.keys(hdMap), ...Object.keys(thumbs)])).filter((k) => !global.SiteApi.isSidecarPhotoKey(k));
    if (format === 'xls' || format === 'xlsx') {
      const wb = new global.SiteZip.XlsxWorkbookBuilder();
      const sh = wb.addSheet('Laporan', { colWidths: [20, 46] });
      sh.merge(1, 0, 1, 1, sub.title || sub.programName || 'Laporan', 1);
      [['Pelaksana', `${sub.displayName || sub.username} (@${sub.username})`], ['Program', sub.programName || sub.programType], ['Minggu', String(sub.weekNumber || 1)], ['Perangkat', sub.deviceName || '-'], ['Ringkasan', sub.summary || '-']].forEach(([k, v], idx) => {
        sh.setCell(3 + idx, 0, k, 3); sh.setCell(3 + idx, 1, v, 4);
      });
      return showXlsxReadyModal(modalRoot, wb.buildBlob(), `${title}.xlsx`, title, `Excel Kiriman Admin (${keys.length} foto)`, client);
    }
    const composer = new A4PageComposer(`Admin — ${sub.title || sub.programName}`);
    composer.addBanner(sub.title || sub.programName || 'Laporan Masuk', `${sub.displayName || sub.username} (@${sub.username}) • Minggu ${sub.weekNumber || 1}`, [
      ['Program', sub.programName || sub.programType || '-'],
      ['Perangkat', sub.deviceName || sub.deviceId || '-'],
      ['Ringkasan', sub.summary || '-'],
      ['Diperbarui', String(sub.updatedAt || '').slice(0, 16).replace('T', ' ')],
    ]);
    if (keys.length) {
      composer.addSectionTitle(`Lampiran Foto (${keys.length})`);
      await composer.addPhotoGrid(keys.map((k) => ({ label: k, src: resolvePhoto(k) })), 2);
    }
    const pdfBlob = composer.finalizePdfBlob();
    if (format === 'print') {
      printInPage(title, global.SiteRehabExport.buildPrintHtmlFromCanvases(composer.canvases));
      return null;
    }
    showDownloadReadyModal(modalRoot, { blob: pdfBlob, filename: `${title}.pdf`, mimeType: 'application/pdf', title, summary: `PDF Kiriman Admin (${keys.length} foto)` });
    return pdfBlob;
  }

  /**
   * Gerbang Konfirmasi Kelengkapan Revitalisasi sebelum ekspor (persis `_confirmIncomplete` di lib/main.dart:289-360).
   */
  function confirmRevitIncompleteModal({ modalRoot, rev, getDaySummary, dayIndex = null, onProceed }) {
    const { HARI_NAMA, mondayOf, addDays } = global.SiteApi;
    const mulai = mondayOf((rev && rev.mulai) || new Date());
    const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
    const incomplete = [];
    for (const i of indices) {
      const s = getDaySummary(i);
      if (s && s.warnings && s.warnings.length) {
        incomplete.push({ dayIdx: i, date: addDays(mulai, i), warnings: s.warnings });
      }
    }
    if (!incomplete.length || !modalRoot) {
      onProceed();
      return;
    }
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="row">
            <span style="color:#D97706">${global.SiteIcons ? global.SiteIcons.svg('warn', 24) : '⚠️'}</span>
            <strong style="font-size:16px">Ringkasan Kelengkapan</strong>
          </div>
          <div style="font-size:13px;font-weight:600">Beberapa hari memiliki data yang belum lengkap:</div>
          <div class="stack" style="gap:6px;max-height:42dvh;overflow-y:auto">
            ${incomplete.map((it) => `
              <div class="list-item" style="flex-direction:column;align-items:flex-start;gap:2px;background:#FFFBEB;border-color:#FDE68A">
                <strong style="font-size:13px">• ${esc(HARI_NAMA[it.dayIdx])} (${esc(revitFmtDateLong(it.date))})</strong>
                <div style="font-size:12px;color:#92400E">${esc(it.warnings.join(', '))}</div>
              </div>`).join('')}
          </div>
          <div class="row">
            <button id="inc-cancel" class="btn btn-outline" style="flex:1">Batal</button>
            <button id="inc-go" class="btn btn-primary" style="flex:1">Tetap Lanjut</button>
          </div>
        </div>
      </div>`;
    modalRoot.querySelector('#inc-cancel').onclick = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#inc-go').onclick = () => { modalRoot.innerHTML = ''; onProceed(); };
  }

  /**
   * Modal Pilihan Ekspor Mode Canva (persis Android lib/export_ui.dart):
   * - Chip Cakupan / Halaman (`scopeOptions` fleksibel atau `showDayOption` lama)
   * - Preset Kualitas: Kecil (50%, maks 5 MB), Sedang (75%, maks 5 MB), HD Cetak (100%, bebas)
   * - Batas Ukuran Berkas: Maks 5 MB / Maks 10 MB / Bebas
   * - Slider Skala 40%–100% + estimasi ukuran & jumlah foto
   */
  function openExportModal({ modalRoot, title, subtitle = '', photoCount = 0, showDayOption = false, dayLabel = 'Hari Ini', scopeOptions = null, scopes: scopesAlias = null, initialScope = null, onRun }) {
    const optList = Array.isArray(scopeOptions) && scopeOptions.length ? scopeOptions : scopesAlias;
    const scopes = Array.isArray(optList) && optList.length
      ? optList
      : (showDayOption
          ? [{ id: 'day', label: `${dayLabel} Saja`, photoCount }, { id: 'all', label: '1 Minggu Penuh (H1–H7)', photoCount }]
          : [{ id: 'all', label: 'Semua Halaman', photoCount }]);
    let scopeMode = initialScope || scopes[0].id;
    // PRD G3 + G19: Default langsung ujung kanan bar = Asli 100% (Tanpa Kompres, Bebas — zero-copy anti-lag!)
    let preset = 'hd'; // 'kecil' | 'sedang' | 'hd'
    let scalePct = 100;
    let maxMb = 0; // 5 | 10 | 0 (bebas)

    const calcQuality = () => {
      if (scalePct >= 100) return 1.0; // 100% Asli tanpa kompresi ulang (ujung kanan bar!)
      if (scalePct >= 78) return 0.90;
      return 0.82;
    };
    const activePhotoCount = () => {
      const s = scopes.find((x) => x.id === scopeMode);
      return (s && typeof s.photoCount === 'number') ? s.photoCount : photoCount;
    };

    function renderReadout() {
      const q = Math.round(calcQuality() * 100);
      const pc = activePhotoCount();
      const isOrig100 = scalePct >= 100 && maxMb === 0;
      const estPdfMb = Math.max(0.3, ((pc * 0.28 + 0.40) * (scalePct / 100))).toFixed(1);
      const estXlsMb = Math.max(0.1, ((pc * 0.25 + 0.12) * (scalePct / 100))).toFixed(1);
      const ro = modalRoot.querySelector('#exp-readout');
      if (ro) {
        const photoDesc = isOrig100
          ? 'Foto <strong>100% Asli (Tanpa Kompres)</strong> — ukuran &amp; piksel asli utuh'
          : `Foto HD <strong>${scalePct >= 98 ? '2048px' : (scalePct >= 78 ? '1600px' : '1280px')}</strong> (Kualitas ${q}%)`;
        ro.innerHTML = `<strong>PDF Vektor Asli</strong> (teks, tabel &amp; grafik tajam di zoom berapa pun) • ${photoDesc} • <strong>${pc} foto</strong><br/>Skala: <strong>${scalePct}%</strong> | Est. Excel ~${estXlsMb} MB | PDF ~${estPdfMb} MB${maxMb ? ` (batas maks ${maxMb} MB)` : ' (tanpa batas — tanpa kompresi ulang)'}`;
      }
      const sl = modalRoot.querySelector('#exp-scale');
      if (sl) sl.value = String(scalePct);
      modalRoot.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('active', b.getAttribute('data-preset') === preset));
      modalRoot.querySelectorAll('[data-cap]').forEach((b) => b.classList.toggle('active', Number(b.getAttribute('data-cap')) === maxMb));
    }

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:520px">
          <div class="row-between">
            <strong style="font-size:16px">Ekspor Excel (.xlsx) &amp; PDF</strong>
            <button id="exp-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="muted">${esc(title)}${subtitle ? ` • ${esc(subtitle)}` : ''}</div>

          ${scopes.length > 1 ? `
            <div class="field">
              <label>Pilih Bagian / Halaman</label>
              <div class="period-strip">
                ${scopes.map((sc) => `
                  <button type="button" class="period-pill ${sc.id === scopeMode ? 'active' : ''}" data-escp="${esc(sc.id)}">
                    ${esc(sc.label)}${typeof sc.photoCount === 'number' ? ` (${sc.photoCount} foto)` : ''}
                  </button>`).join('')}
              </div>
            </div>` : ''}

          <div class="field">
            <label>Preset Kualitas (PDF &amp; Excel — Ujung Kanan = 100% Asli)</label>
            <div class="tabs">
              <button type="button" class="tab-btn" data-preset="kecil">Kecil (60%)</button>
              <button type="button" class="tab-btn" data-preset="sedang">Sedang (80%)</button>
              <button type="button" class="tab-btn active" data-preset="hd">Asli 100%</button>
            </div>
          </div>

          <div class="field">
            <label>Batas Ukuran File (PDF &amp; Excel)</label>
            <div class="tabs">
              <button type="button" class="tab-btn" data-cap="5">Maks 5 MB</button>
              <button type="button" class="tab-btn" data-cap="10">Maks 10 MB</button>
              <button type="button" class="tab-btn active" data-cap="0">Bebas</button>
            </div>
          </div>

          <div class="card" style="background:#F8FAFC;padding:10px">
            <div class="row-between" style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:2px">
              <span>50% Hemat</span>
              <span>80% Standar</span>
              <span style="color:var(--primary)">100% Asli (Tanpa Kompres)</span>
            </div>
            <input id="exp-scale" type="range" min="50" max="100" step="5" value="100" style="width:100%" />
            <div id="exp-readout" class="muted" style="font-size:12px;margin-top:4px"></div>
          </div>

          <div class="stack">
            <button id="exp-pdf" class="btn btn-primary btn-block">Unduh PDF Vektor HD (.pdf — Tajam di Zoom Berapa Pun)</button>
            <button id="exp-xls" class="btn btn-success btn-block">Unduh Excel Asli (.xlsx — Multi-Sheet + Pratinjau)</button>
            <button id="exp-print" class="btn btn-outline btn-block">Cetak Langsung / AirPrint Safari</button>
          </div>
          <div id="exp-busy" class="row hidden"><span class="spinner spinner-dark"></span><span id="exp-busy-txt">Menyusun berkas laporan...</span></div>
        </div>
      </div>`;

    renderReadout();
    modalRoot.querySelector('#exp-close').onclick = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelectorAll('[data-escp]').forEach((b) => {
      b.onclick = () => {
        scopeMode = b.getAttribute('data-escp');
        modalRoot.querySelectorAll('[data-escp]').forEach((x) => x.classList.toggle('active', x === b));
        renderReadout();
      };
    });
    modalRoot.querySelectorAll('[data-preset]').forEach((b) => {
      b.onclick = () => {
        preset = b.getAttribute('data-preset');
        if (preset === 'kecil') { scalePct = 60; maxMb = 5; }
        else if (preset === 'sedang') { scalePct = 80; maxMb = 10; }
        else { scalePct = 100; maxMb = 0; }
        renderReadout();
      };
    });
    modalRoot.querySelectorAll('[data-cap]').forEach((b) => {
      b.onclick = () => { maxMb = Number(b.getAttribute('data-cap')); renderReadout(); };
    });
    modalRoot.querySelector('#exp-scale').oninput = (e) => {
      scalePct = Number(e.target.value || 100);
      if (scalePct <= 70) preset = 'kecil';
      else if (scalePct < 100) preset = 'sedang';
      else preset = 'hd';
      renderReadout();
    };

    const trigger = async (format) => {
      const busy = modalRoot.querySelector('#exp-busy');
      if (busy) busy.classList.remove('hidden');
      // Beri 1 frame agar animasi spinner langsung terlihat mulus (anti UI freeze)
      await new Promise((r) => setTimeout(r, 16));
      try {
        if (format === 'print') modalRoot.innerHTML = '';
        await onRun({
          format,
          scopeMode,
          quality: calcQuality(),
          scaleFactor: Math.max(0.50, Math.min(1.0, scalePct / 100)),
          maxBytes: maxMb > 0 ? maxMb * 1024 * 1024 : null,
        });
      } catch (e) {
        if (busy) busy.classList.add('hidden');
        alert(`Gagal mengekspor laporan: ${e && e.message ? e.message : e}`);
      }
    };

    modalRoot.querySelector('#exp-pdf').onclick = () => trigger('pdf');
    modalRoot.querySelector('#exp-xls').onclick = () => trigger('xlsx');
    modalRoot.querySelector('#exp-print').onclick = () => trigger('print');
  }

  global.SiteExport = {
    A4PageComposer,
    buildPdfBlobFromCanvases,
    prepareXlsxPhotoResolver,
    detectNativeFileShareSupport,
    shareExportFileCrossPlatform,
    showDownloadReadyModal,
    openXlsxPreviewModal,
    printInPage,
    downloadExcelHtml,
    downloadBlob,
    openExportModal,
    confirmRevitIncompleteModal,
    exportRevitalisasi,
    exportRehab,
    exportRehabData,
    exportDailyDoc,
    exportDailyDocData,
    exportP050100,
    exportP050100Data,
    exportCustomFree,
    exportAdminSubmission,
    buildSubmissionDocumentBlobs,
    resolveRevitSlotsFromData,
    resolveRevitSignatures,
    revitExportFilename,
  };
})(window);
