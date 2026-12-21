/* Modul Ekspor Rehabilitasi 100% Selaras Android (lib/rehab_pdf_filler.dart & lib/rehab_xlsx_filler.dart):
   PDF: Cover (Landscape), Rekapitulasi (Portrait + 3 TTD), Time Schedule & Kurva S (Landscape + Grafik Canvas),
        Kemajuan Fisik (Landscape 2-baris header + subtotal seksi + 16/hal + 2 TTD),
        Laporan Harian (Landscape 4-kolom + 2 TTD), Dokumentasi Harian (Portrait 2x3),
        Progres Satuan 0%/50%/100% (Portrait 2x3), Gabungan 0_50_100-Pengawas (Landscape 3x2).
   XLSX: Rekapitulasi, TimeSchedule, KemajuanFisik, H1..H7 (8 kolom), D1..D7 (8 kolom + foto tertanam),
         Progres X% (8 kolom + foto tertanam), DOKUMENTASI 0 50 100 (9 kolom, 39 baris/halaman, foto tertanam). */
(function (global) {
  'use strict';

  const PT_P_W = 595.28, PT_P_H = 841.89;
  const PT_L_W = 841.89, PT_L_H = 595.28;
  const FONT = '"Times New Roman", Times, Georgia, serif';
  const MAX_DAILY_ROWS = 10;
  const ANDROID_MARGINS = { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 };
  const BULAN = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];

  // Indeks gaya sel resmi Rehabilitasi pada pwa/zip.js (persis Android RehabXlsxFiller styles 0..5 + TTD)
  const S_NORMAL = 23;       // Times 10pt regular wrap no border
  const S_TITLE = 24;        // Times 12pt bold center wrap no border
  const S_BOLD = 25;         // Times 10pt bold left wrap no border
  const S_HDR_BLUE = 26;     // Times 10pt bold center #D9E1F2 thin border
  const S_SUBHEAD = 27;      // Times 10pt bold center #F2F4F8 thin border
  const S_BORDER = 28;       // Times 10pt regular wrap thin border
  const S_BOLD_CENTER = 29;  // Times 10pt bold center no border
  const S_NORM_CENTER = 30;  // Times 10pt regular center no border

  function safe(input) {
    return String(input ?? '')
      .replace(/–/g, '-')
      .replace(/—/g, '-')
      .replace(/…/g, '...')
      .replace(/•/g, '-')
      .replace(/°/g, ' ')
      .replace(/✓/g, 'v')
      .replace(/[^\x0A\x20-\x7E\xA0-\xFF]/g, '');
  }

  function fmtDateLong(d) {
    const dt = d instanceof Date ? d : global.SiteApi.parseLocalDate(d);
    return `${String(dt.getDate()).padStart(2, '0')} ${BULAN[dt.getMonth()]} ${dt.getFullYear()}`;
  }

  function fmtNum(v, dec = 2) {
    const n = Number(v);
    if (!Number.isFinite(n)) return (0).toFixed(dec);
    return n.toFixed(dec);
  }

  function num2(v, dec = 2) {
    const n = Number(v);
    return Number.isFinite(n) ? Number(n.toFixed(dec)) : 0;
  }

  function setFont(ctx, pt, bold = false) {
    ctx.font = `${bold ? '700' : '400'} ${pt}px ${FONT}`;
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

  /** Gambar cover bottomCenter agar foto mengisi bingkai penuh tanpa gepeng & stempel GPS bawah tetap utuh */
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
      sy = Math.max(0, sh0 - sh);
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  /** Gambar foto Rehabilitasi: cocok 100% Android (BoxFit.fill untuk foto landscape/4:3/16:9 agar teks GPS kiri-kanan tidak terpotong,
      dan cover bottomCenter hanya jika foto potret sangat tinggi agar tidak gepeng) */
  function drawRehabPhoto(ctx, img, x, y, w, h) {
    const sw0 = img.naturalWidth || img.width;
    const sh0 = img.naturalHeight || img.height;
    if (!sw0 || !sh0) return;
    if (sh0 > sw0 * 1.15) {
      drawCoverBottomCenter(ctx, img, x, y, w, h);
    } else {
      ctx.drawImage(img, x, y, w, h);
    }
  }

  function createPage(landscape = false, scaleFactor = 1.0, vectorDoc = null) {
    const ptW = landscape ? PT_L_W : PT_P_W;
    const ptH = landscape ? PT_L_H : PT_P_H;
    if (vectorDoc) {
      const pg = vectorDoc.addPage(ptW, ptH);
      return { canvas: pg, ctx: pg, w: ptW, h: ptH, landscape };
    }
    // Basis resolusi HD Cetak: 2000px sisi pendek (~242 DPI pada 100%, 1400px pada 70%, hingga 2500px / ~302 DPI pada 125%) — PRD G3
    const clampedScale = Math.max(0.65, Math.min(1.25, Number(scaleFactor) || 1.0));
    const dpiScale = (2000 / PT_P_W) * clampedScale;
    const c = document.createElement('canvas');
    c.width = Math.round(ptW * dpiScale);
    c.height = Math.round(ptH * dpiScale);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.scale(c.width / ptW, c.height / ptH);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, ptW, ptH);
    return { canvas: c, ctx, w: ptW, h: ptH, landscape };
  }

  function wrapLines(ctx, text, maxW) {
    const raw = safe(text);
    if (!raw.trim()) return [''];
    const limit = Math.max(8, maxW);
    const out = [];
    for (const para of raw.split(/\r?\n/)) {
      const words = para.trim().split(/\s+/).filter(Boolean);
      if (!words.length) { out.push(''); continue; }
      let cur = '';
      for (const word of words) {
        const cand = cur ? `${cur} ${word}` : word;
        if (ctx.measureText(cand).width <= limit) {
          cur = cand;
        } else {
          if (cur) out.push(cur);
          if (ctx.measureText(word).width <= limit) {
            cur = word;
          } else {
            let chunk = '';
            for (const ch of word) {
              if (chunk && ctx.measureText(chunk + ch).width > limit) { out.push(chunk); chunk = ch; }
              else chunk += ch;
            }
            cur = chunk;
          }
        }
      }
      if (cur) out.push(cur);
    }
    return out.length ? out : [''];
  }

  function drawClippedLine(ctx, text, x, cy, maxW, align = 'left') {
    const s = safe(text).replace(/\r?\n/g, ' ');
    if (!s) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, cy - 14, Math.max(0, maxW), 28);
    ctx.clip();
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    const tx = align === 'center' ? x + maxW / 2 : (align === 'right' ? x + maxW : x);
    ctx.fillText(s, tx, cy);
    ctx.restore();
  }

  function resolveWidths(totalW, specs) {
    let fixed = 0, flex = 0;
    for (const s of specs) {
      if (s.fixed != null) fixed += s.fixed;
      else flex += (s.flex != null ? s.flex : 1);
    }
    const rem = Math.max(0, totalW - fixed);
    return specs.map((s) => (s.fixed != null ? s.fixed : (flex > 0 ? (rem * (s.flex != null ? s.flex : 1)) / flex : 0)));
  }

  function drawTable(ctx, x, startY, width, colSpecs, rows, { borderW = 0.5 } = {}) {
    const colW = resolveWidths(width, colSpecs);
    let y = startY;
    for (const row of rows) {
      const cells = row.cells.map((c, ci) => {
        const fs = c.fontSize != null ? c.fontSize : 7.2;
        const bold = Boolean(c.bold);
        const padX = c.padX != null ? c.padX : 3.5;
        const padY = c.padY != null ? c.padY : 2.5;
        const lh = fs * 1.18;
        setFont(ctx, fs, bold);
        let lines = wrapLines(ctx, c.text || '', colW[ci] - padX * 2);
        if (c.maxLines && lines.length > c.maxLines) lines = lines.slice(0, c.maxLines);
        return { ...c, fs, bold, padX, padY, lh, lines, needed: padY * 2 + lines.length * lh };
      });
      const rh = row.fixedHeight != null
        ? row.fixedHeight
        : Math.max(row.minHeight || 14, ...cells.map((c) => c.needed));
      let cx = x;
      for (let ci = 0; ci < cells.length; ci++) {
        const c = cells[ci];
        const cw = colW[ci];
        const bg = c.bg || row.bg;
        if (bg) {
          ctx.fillStyle = bg;
          ctx.fillRect(cx, y, cw, rh);
        }
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = borderW;
        ctx.strokeRect(cx, y, cw, rh);
        if (c.lines.some((l) => l.length > 0)) {
          setFont(ctx, c.fs, c.bold);
          ctx.fillStyle = c.color || '#000000';
          const align = c.align || 'left';
          ctx.textAlign = align;
          ctx.textBaseline = 'middle';
          const totalH = c.lines.length * c.lh;
          let ty = y + (rh - totalH) / 2 + c.lh / 2;
          const tx = align === 'center' ? cx + cw / 2 : (align === 'right' ? cx + cw - c.padX : cx + c.padX);
          ctx.save();
          ctx.beginPath();
          ctx.rect(cx + 0.5, y + 0.5, Math.max(0, cw - 1), Math.max(0, rh - 1));
          ctx.clip();
          for (const ln of c.lines) {
            if (ln) ctx.fillText(ln, tx, ty);
            ty += c.lh;
          }
          ctx.restore();
        }
        cx += cw;
      }
      y += rh;
    }
    return y;
  }

  function drawUnderlinedText(ctx, text, cx, y, fs = 7.5, bold = true) {
    const s = safe(text);
    if (!s) return;
    setFont(ctx, fs, bold);
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(s, cx, y);
    const w = ctx.measureText(s).width;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, y + fs * 1.08);
    ctx.lineTo(cx + w / 2, y + fs * 1.08);
    ctx.stroke();
  }

  function statusTextOf(bobotKontrak, realisasi) {
    if (bobotKontrak <= 0) return '-';
    if (realisasi >= bobotKontrak - 0.01) return 'Selesai 100%';
    if (realisasi > 0) return 'Berjalan';
    return 'Belum Mulai';
  }

  function subStatsOf(sub) {
    const items = Array.isArray(sub && sub.items) ? sub.items : [];
    const bobotRencana = Number(sub && sub.bobotRencana || 0) || items.reduce((a, b) => a + Number(b.bobotKontrak || 0), 0);
    const sdMingguLalu = items.reduce((a, b) => a + Number(b.bobotLalu || 0), 0);
    const mingguIni = items.reduce((a, b) => a + Number(b.bobotIni || 0), 0);
    return { bobotRencana, sdMingguLalu, mingguIni, sdMingguIni: sdMingguLalu + mingguIni };
  }

  function resolveStageLabels(reh, stagePct) {
    const pct = Math.trunc(Number(stagePct));
    const st = (reh.progressStages || []).find((s) => Math.trunc(Number(s.percentage)) === pct);
    if (st && Array.isArray(st.photoLabels) && st.photoLabels.length) return st.photoLabels;
    if (pct === 0 && Array.isArray(reh.photoLabels0) && reh.photoLabels0.length) return reh.photoLabels0;
    if (pct === 50 && Array.isArray(reh.photoLabels50) && reh.photoLabels50.length) return reh.photoLabels50;
    if (pct === 100 && Array.isArray(reh.photoLabels100) && reh.photoLabels100.length) return reh.photoLabels100;
    return Array.from({ length: 6 }, (_, i) => `Dokumentasi Foto ${i + 1}`);
  }

  function calcTotalTitik050100(reh) {
    let total = Math.max(
      (reh.photoLabels0 || []).length,
      (reh.photoLabels50 || []).length,
      (reh.photoLabels100 || []).length,
      6,
    );
    for (const st of (reh.progressStages || [])) {
      total = Math.max(total, (st.photoLabels || []).length);
    }
    return total;
  }

  /* ====== 1. Cover Page (A4 Landscape — 100% persis lib/rehab_pdf_filler.dart:73-212) ====== */
  function buildCoverCanvas(reh, scaleFactor, vectorDoc = null) {
    const pg = createPage(true, scaleFactor, vectorDoc);
    const ctx = pg.ctx;
    const M = 20;
    const W = pg.w - M * 2;
    const H = pg.h - M * 2;
    const mulai = global.SiteApi.mondayOf(reh.mulai);
    const akhir = global.SiteApi.addDays(mulai, 6);

    ctx.strokeStyle = '#1E3A5F';
    ctx.lineWidth = 2.0;
    ctx.strokeRect(M, M, W, H);

    const padX = 20, padY = 14;
    const innerX = M + padX;
    const innerW = W - padX * 2;
    let y = M + padY;

    // Navy Banner (#1E3A5F)
    const instLines = wrapLines(ctx, safe(reh.instansi || 'PEMERINTAH DAERAH').toUpperCase(), innerW - 28).slice(0, 3);
    setFont(ctx, 11.5, true);
    const banH = 20 + instLines.length * 15 + 16;
    ctx.fillStyle = '#1E3A5F';
    ctx.fillRect(innerX, y, innerW, banH);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    let by = y + 10;
    setFont(ctx, 11.5, true);
    for (const ln of instLines) {
      ctx.fillText(ln, pg.w / 2, by);
      by += 15;
    }
    by += 4;
    setFont(ctx, 9, false);
    ctx.fillText('LAPORAN MINGGUAN & HARIAN PELAKSANAAN', pg.w / 2, by);
    y += banH + 16;

    // Badge Minggu Ke-X (Bulan Ke-Y) (#E8EEF5, border #1E3A5F 1.2pt)
    const badgeTxt = `MINGGU KE - ${reh.minggu || 1} (BULAN KE - ${reh.bulan || 1})`;
    setFont(ctx, 13, true);
    const bw = Math.max(280, ctx.measureText(badgeTxt).width + 48);
    const bh = 28;
    ctx.fillStyle = '#E8EEF5';
    ctx.fillRect((pg.w - bw) / 2, y, bw, bh);
    ctx.strokeStyle = '#1E3A5F';
    ctx.lineWidth = 1.2;
    ctx.strokeRect((pg.w - bw) / 2, y, bw, bh);
    ctx.fillStyle = '#1E3A5F';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeTxt, pg.w / 2, y + bh / 2);
    y += bh + 6;

    setFont(ctx, 8.5, false);
    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'top';
    ctx.fillText(`Periode: ${fmtDateLong(mulai)} s/d ${fmtDateLong(akhir)}`, pg.w / 2, y);
    y += 22;

    // Kotak Info SPK 7 baris (#F9FAFC, border grey600 0.8pt — tanpa garis grid internal persis Android)
    const spkRows = [
      ['NAMA PEKERJAAN', reh.namaPekerjaan || '-'],
      ['LOKASI', reh.lokasi || '-'],
      ['TAHUN ANGGARAN', reh.tahun || '2026'],
      ['NOMOR SPK', reh.nomorSpk || '-'],
      ['TANGGAL SPK', reh.tanggalSpk || '-'],
      ['NILAI KONTRAK', reh.nilaiKontrak || '-'],
      ['WAKTU PELAKSANAAN', reh.waktuPelaksanaan || '-'],
    ];
    setFont(ctx, 8.5, true);
    const lblW = 140;
    const valW = innerW - 28 - lblW - 18;
    const measuredRows = spkRows.map(([k, v]) => {
      const lines = wrapLines(ctx, v, valW).slice(0, 2);
      return { k, lines, h: Math.max(15, lines.length * 11.5 + 5) };
    });
    const infoBoxH = 20 + measuredRows.reduce((s, r) => s + r.h, 0);
    ctx.fillStyle = '#F9FAFC';
    ctx.fillRect(innerX, y, innerW, infoBoxH);
    ctx.strokeStyle = '#757575';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(innerX, y, innerW, infoBoxH);

    let ry = y + 10;
    ctx.fillStyle = '#000000';
    setFont(ctx, 8.5, true);
    ctx.textBaseline = 'top';
    for (const r of measuredRows) {
      ctx.textAlign = 'left';
      ctx.fillText(r.k, innerX + 14, ry + 2);
      ctx.fillText(' :  ', innerX + 14 + lblW, ry + 2);
      for (let li = 0; li < r.lines.length; li++) {
        ctx.fillText(r.lines[li], innerX + 14 + lblW + 18, ry + 2 + li * 11.5);
      }
      ry += r.h;
    }
    y += infoBoxH + 16;

    // 2 Kotak Bawah: Konsultan Pengawas & Kontraktor Pelaksana (putih, border hitam 0.8pt — persis Android)
    const boxGap = 14;
    const halfW = (innerW - boxGap) / 2;
    const partyH = 54;
    const drawPartyBox = (bx, heading, orgName) => {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(bx, y, halfW, partyH);
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(bx, y, halfW, partyH);
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      setFont(ctx, 8.5, false);
      ctx.fillText(heading, bx + halfW / 2, y + 10);
      setFont(ctx, 10, true);
      const lines = wrapLines(ctx, orgName || '-', halfW - 18).slice(0, 2);
      lines.forEach((ln, idx) => ctx.fillText(ln, bx + halfW / 2, y + 25 + idx * 12));
    };
    drawPartyBox(innerX, 'KONSULTAN PENGAWAS', reh.konsultanPengawas || reh.pelaksana);
    drawPartyBox(innerX + halfW + boxGap, 'KONTRAKTOR PELAKSANA', reh.kontraktorPelaksana);
    return pg.canvas;
  }

  /* ====== 2. Rekapitulasi Kemajuan Pekerjaan (A4 Portrait + 3-Col TTD — persis lib/rehab_pdf_filler.dart:214-411) ====== */
  function buildRekapCanvas(reh, metrics, scaleFactor, vectorDoc = null) {
    const pg = createPage(false, scaleFactor, vectorDoc);
    const ctx = pg.ctx;
    const M = 20;
    const W = pg.w - M * 2;
    const mulai = global.SiteApi.mondayOf(reh.mulai);
    const akhir = global.SiteApi.addDays(mulai, 6);

    let y = M;
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    setFont(ctx, 11, true);
    ctx.fillText(`REKAPITULASI KEMAJUAN PEKERJAAN (MINGGU KE-${reh.minggu || 1})`, pg.w / 2, y);
    y += 14;
    setFont(ctx, 8.5, true);
    const subLines = wrapLines(ctx, safe(`${reh.namaPekerjaan || ''} - ${reh.lokasi || ''} | NO. SPK: ${reh.nomorSpk || '-'}`), W).slice(0, 2);
    for (const ln of subLines) {
      ctx.fillText(ln, pg.w / 2, y);
      y += 10.5;
    }
    setFont(ctx, 8, false);
    ctx.fillText(`Periode: ${fmtDateLong(mulai)} s/d ${fmtDateLong(akhir)}`, pg.w / 2, y);
    y += 14;

    const rows = [
      {
        bg: '#D9E1F2',
        minHeight: 22,
        cells: [
          { text: 'NO', bold: true, align: 'center', fontSize: 7.5 },
          { text: 'URAIAN PEKERJAAN', bold: true, align: 'center', fontSize: 7.5 },
          { text: 'BOBOT\nPEKERJAAN (%)', bold: true, align: 'center', fontSize: 7.2 },
          { text: 'S/D MINGGU\nLALU (%)', bold: true, align: 'center', fontSize: 7.2 },
          { text: 'MINGGU INI\n(%)', bold: true, align: 'center', fontSize: 7.2 },
          { text: 'S/D MINGGU\nINI (%)', bold: true, align: 'center', fontSize: 7.2 },
          { text: 'KETERANGAN', bold: true, align: 'center', fontSize: 7.2 },
        ],
      },
    ];

    (reh.sections || []).forEach((sec, si) => {
      const st = metrics.sectionStats[si] || { bobotTotal: 0, sdMingguLalu: 0, mingguIni: 0, sdMingguIni: 0 };
      rows.push({
        bg: '#F2F4F8',
        minHeight: 16,
        cells: [
          { text: sec.code || String(si + 1), bold: true, align: 'center', fontSize: 7.5 },
          { text: sec.title || '', bold: true, fontSize: 7.5 },
          { text: fmtNum(st.bobotTotal), bold: true, align: 'right', fontSize: 7.5 },
          { text: fmtNum(st.sdMingguLalu), bold: true, align: 'right', fontSize: 7.5 },
          { text: fmtNum(st.mingguIni), bold: true, align: 'right', fontSize: 7.5 },
          { text: fmtNum(st.sdMingguIni), bold: true, align: 'right', fontSize: 7.5 },
          { text: statusTextOf(st.bobotTotal, st.sdMingguIni), bold: true, align: 'center', fontSize: 7.0 },
        ],
      });
      const subs = sec.subSections || [];
      for (const sub of subs) {
        if (subs.length === 1 && String(sub.title || '').trim() === String(sec.title || '').trim()) continue;
        const ss = subStatsOf(sub);
        rows.push({
          minHeight: 14.5,
          cells: [
            { text: sub.code || '-', align: 'center', fontSize: 7.2 },
            { text: sub.title || '', fontSize: 7.2 },
            { text: fmtNum(ss.bobotRencana), align: 'right', fontSize: 7.2 },
            { text: fmtNum(ss.sdMingguLalu), align: 'right', fontSize: 7.2 },
            { text: fmtNum(ss.mingguIni), align: 'right', fontSize: 7.2 },
            { text: fmtNum(ss.sdMingguIni), align: 'right', fontSize: 7.2 },
            { text: statusTextOf(ss.bobotRencana, ss.sdMingguIni), align: 'center', fontSize: 6.8 },
          ],
        });
      }
    });

    rows.push({
      bg: '#D9E1F2',
      minHeight: 18,
      cells: [
        { text: '', bold: true },
        { text: 'JUMLAH TOTAL BOBOT KEMAJUAN FISIK', bold: true, fontSize: 7.8 },
        { text: fmtNum(metrics.totalBobotKontrak), bold: true, align: 'right', fontSize: 7.8 },
        { text: fmtNum(metrics.totalSdMingguLalu), bold: true, align: 'right', fontSize: 7.8 },
        { text: fmtNum(metrics.totalMingguIni), bold: true, align: 'right', fontSize: 7.8 },
        { text: fmtNum(metrics.totalSdMingguIni), bold: true, align: 'right', fontSize: 7.8 },
        { text: '', bold: true },
      ],
    });

    y = drawTable(ctx, M, y, W, [
      { fixed: 26 }, { flex: 4 }, { fixed: 54 }, { fixed: 54 }, { fixed: 52 }, { fixed: 54 }, { fixed: 62 },
    ], rows, { borderW: 0.5 });

    // 3-Row Summary Table (3 Kolom: Label | : | Nilai — persis Android)
    y += 8;
    const devPos = metrics.deviasi >= 0;
    y = drawTable(ctx, M, y, W, [{ flex: 3 }, { fixed: 16 }, { fixed: 90 }], [
      {
        bg: '#F2F4F8',
        minHeight: 17,
        cells: [
          { text: 'PRESTASI FISIK YANG DICAPAI', bold: true, fontSize: 8 },
          { text: ':', bold: true, align: 'center', fontSize: 8, padX: 2 },
          { text: `${fmtNum(metrics.totalSdMingguIni)} %`, bold: true, align: 'right', fontSize: 8.5 },
        ],
      },
      {
        minHeight: 17,
        cells: [
          { text: 'RENCANA FISIK MENURUT TIME SCHEDULE', bold: true, fontSize: 8 },
          { text: ':', bold: true, align: 'center', fontSize: 8, padX: 2 },
          { text: `${fmtNum(metrics.rencanaActive)} %`, bold: true, align: 'right', fontSize: 8.5 },
        ],
      },
      {
        bg: '#D9E1F2',
        minHeight: 17,
        cells: [
          { text: 'DEVIASI', bold: true, fontSize: 8 },
          { text: ':', bold: true, align: 'center', fontSize: 8, padX: 2 },
          { text: `${devPos ? '+' : ''}${fmtNum(metrics.deviasi)} %`, bold: true, align: 'right', fontSize: 8.5, color: devPos ? '#1565C0' : '#C62828' },
        ],
      },
    ], { borderW: 0.5 });

    // 3-Column Signatures (PPK | Konsultan Pengawas | Kontraktor Pelaksana)
    const sigY = Math.min(pg.h - M - 95, y + 16);
    const colW = W / 3;
    const drawCol = (idx, linesTop, gapBeforeName, name, nipLine) => {
      const cx = M + colW * (idx + 0.5);
      let sy = sigY;
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (const ln of linesTop) {
        setFont(ctx, ln.size || 7.5, Boolean(ln.bold));
        for (const wln of wrapLines(ctx, ln.text || '', colW - 10).slice(0, 2)) {
          ctx.fillText(wln, cx, sy);
          sy += (ln.size || 7.5) * 1.25;
        }
      }
      const nameY = Math.min(pg.h - M - 22, sy + gapBeforeName);
      drawUnderlinedText(ctx, name || '( ........................ )', cx, nameY, 7.5, true);
      if (nipLine) {
        setFont(ctx, 7, false);
        ctx.fillText(safe(nipLine), cx, nameY + 10);
      }
    };
    drawCol(0, [
      { text: 'Mengetahui / Menyetujui,', bold: false },
      { text: reh.ppkJabatan || 'Pejabat Pembuat Komitmen (PPK)', bold: true },
    ], 36, reh.ppkNama, reh.ppkNip ? `NIP. ${reh.ppkNip}` : '');
    drawCol(1, [
      { text: 'Diperiksa Oleh,', bold: false },
      { text: 'Konsultan Pengawas', bold: true },
      { text: reh.konsultanPengawas || '-', bold: true },
    ], 30, reh.pengawasDirektur, '');
    drawCol(2, [
      { text: `${reh.lokasi || ''}, ${fmtDateLong(akhir)}`, bold: false },
      { text: 'Dibuat Oleh,', bold: false },
      { text: 'Kontraktor Pelaksana', bold: true },
      { text: reh.kontraktorPelaksana || '-', bold: true },
    ], 24, reh.pelaksanaDirektur, '');
    return pg.canvas;
  }

  /* ====== 3. Time Schedule & Kurva S (A4 Landscape — persis lib/rehab_pdf_filler.dart:413-737) ====== */
  function buildKurvaSCanvas(reh, metrics, scaleFactor, vectorDoc = null) {
    const pg = createPage(true, scaleFactor, vectorDoc);
    const ctx = pg.ctx;
    const M = 18;
    const W = pg.w - M * 2;
    const totalW = Math.min(20, Math.max(1, metrics.totalW));

    let y = M;
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    setFont(ctx, 10.5, true);
    ctx.fillText('TIME SCHEDULE DAN KURVA S KEMAJUAN PEKERJAAN', M, y);
    setFont(ctx, 7.5, false);
    ctx.fillText(safe(`${reh.namaPekerjaan || ''} - ${reh.lokasi || ''} - No. SPK: ${reh.nomorSpk || '-'}`).slice(0, 128), M, y + 13);

    // Badge kanan atas (#D9E1F2 + border 0.6pt hitam)
    const badgeStr = `MINGGU KE-${reh.minggu || 1} / ${totalW}`;
    setFont(ctx, 8, true);
    const badgeW = Math.max(96, ctx.measureText(badgeStr).width + 20);
    const badgeH = 19;
    ctx.fillStyle = '#D9E1F2';
    ctx.fillRect(pg.w - M - badgeW, y, badgeW, badgeH);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.6;
    ctx.strokeRect(pg.w - M - badgeW, y, badgeW, badgeH);
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeStr, pg.w - M - badgeW / 2, y + badgeH / 2);
    y += 28;

    const flatSubs = [];
    for (const sec of (reh.sections || [])) {
      for (const sub of (sec.subSections || [])) {
        flatSubs.push({ code: (sub.code && String(sub.code).trim()) ? sub.code : (sec.code || ''), sub });
      }
    }

    const noW = 24, bobotW = 40, ketW = 40;
    const weekGridW = Math.min(W - noW - bobotW - ketW - 140, totalW >= 10 ? 430 : totalW * 42);
    const uraianW = W - noW - bobotW - ketW - weekGridW;
    const weekColW = weekGridW / totalW;
    const headerH = 18;
    const rowCount = Math.max(1, flatSubs.length);
    const rowH = Math.max(13.5, Math.min(22.0, 260.0 / rowCount));

    const specs = [
      { fixed: noW }, { fixed: uraianW }, { fixed: bobotW },
      ...Array.from({ length: totalW }, () => ({ fixed: weekColW })),
      { fixed: ketW },
    ];

    const scaleMarkForRow = (idx) => {
      if (rowCount <= 1) return '100%\n0%';
      if (idx === 0) return '100%';
      if (idx === rowCount - 1) return '0%';
      const mid = Math.floor(rowCount / 2);
      if (idx === mid) return '50%';
      if (rowCount >= 8 && idx === Math.floor(rowCount / 4)) return '75%';
      if (rowCount >= 8 && idx === Math.floor((rowCount * 3) / 4)) return '25%';
      return '';
    };

    const headerCells = [
      { text: 'NO', bold: true, align: 'center', fontSize: 6.5, padX: 2 },
      { text: 'URAIAN PEKERJAAN', bold: true, align: 'left', fontSize: 6.5, padX: 3 },
      { text: 'BOBOT (%)', bold: true, align: 'center', fontSize: 6.2, padX: 2 },
      ...Array.from({ length: totalW }, (_, wi) => ({ text: `M${wi + 1}`, bold: true, align: 'center', fontSize: 6.2, padX: 1 })),
      { text: 'KET.', bold: true, align: 'center', fontSize: 6.2, padX: 2 },
    ];

    const bodyRows = [];
    if (!flatSubs.length) {
      bodyRows.push({
        fixedHeight: rowH,
        cells: [
          { text: '-', align: 'center', fontSize: 6.0, padX: 2 },
          { text: 'Belum ada rincian sub-pekerjaan', fontSize: 6.0, padX: 3 },
          { text: '0.00', align: 'right', fontSize: 6.0, padX: 3 },
          ...Array.from({ length: totalW }, () => ({ text: '-', align: 'center', fontSize: 5.6, padX: 1 })),
          { text: '100%', bold: true, align: 'center', fontSize: 5.8, padX: 2 },
        ],
      });
    } else {
      flatSubs.forEach((entry, idx) => {
        const sub = entry.sub;
        const ss = subStatsOf(sub);
        const wp = Array.isArray(sub.weeklyPlan) ? sub.weeklyPlan : [];
        bodyRows.push({
          fixedHeight: rowH,
          cells: [
            { text: entry.code, align: 'center', fontSize: 6.0, padX: 2, maxLines: 1 },
            { text: sub.title || '', fontSize: 6.0, padX: 3, maxLines: 2 },
            { text: fmtNum(ss.bobotRencana), bold: true, align: 'right', fontSize: 6.0, padX: 3, maxLines: 1 },
            ...Array.from({ length: totalW }, (_, wi) => {
              const v = Number(wp[wi] || 0);
              return { text: v > 0 ? v.toFixed(1) : '', align: 'center', fontSize: 5.6, padX: 1, bg: v > 0 ? '#FFF9C4' : null, maxLines: 1 };
            }),
            { text: scaleMarkForRow(idx), bold: true, align: 'center', fontSize: 5.8, padX: 2 },
          ],
        });
      });
    }

    const headBottomY = drawTable(ctx, M, y, W, specs, [{ bg: '#D9E1F2', fixedHeight: headerH, cells: headerCells }], { borderW: 0.4 });
    const bodyBottomY = drawTable(ctx, M, headBottomY, W, specs, bodyRows, { borderW: 0.4 });

    // Overlay Grafik Kurva S presisi di atas kolom M1..M_total dari 0%..100%
    const chartX = M + noW + uraianW + bobotW;
    const chartY = headBottomY;
    const chartW = weekGridW;
    const chartH = bodyBottomY - headBottomY;
    if (chartH > 10 && chartW > 10) {
      ctx.save();
      ctx.strokeStyle = '#B0BEC5';
      ctx.lineWidth = 0.5;
      for (const frac of [0.25, 0.50, 0.75]) {
        const gy = chartY + chartH * (1 - frac);
        ctx.beginPath();
        ctx.moveTo(chartX, gy);
        ctx.lineTo(chartX + chartW, gy);
        ctx.stroke();
      }

      const drawCurve = (series, strokeColor, lineWidth) => {
        if (!series.length) return;
        const pts = [{ x: chartX, y: chartY + chartH }];
        for (let i = 0; i < series.length && i < totalW; i++) {
          const px = chartX + ((i + 1) / totalW) * chartW;
          const py = chartY + chartH * (1 - Math.max(0, Math.min(100, series[i])) / 100);
          pts.push({ x: px, y: py });
        }
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();

        ctx.fillStyle = strokeColor;
        for (let i = 0; i < pts.length; i++) {
          ctx.beginPath();
          ctx.arc(pts[i].x, pts[i].y, i === 0 ? 2.0 : 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      drawCurve(metrics.planSeries, '#0D47A1', 1.8);
      drawCurve(metrics.realSeries, '#D32F2F', 2.1);
      ctx.restore();
    }

    // 4 Baris Ringkasan Bawah (100% persis Android)
    const planWk = Array.from({ length: totalW }, (_, wi) => metrics.rencanaMingguanKe(wi + 1));
    const planCum = metrics.planSeries.slice(0, totalW);
    const realCum = metrics.realSeries.slice(0, totalW);
    const summaryRows = [
      {
        bg: '#F2F4F8',
        fixedHeight: 15,
        cells: [
          { text: '', bold: true },
          { text: 'RENCANA MINGGUAN (%)', bold: true, fontSize: 6.0, padX: 3 },
          { text: fmtNum(metrics.totalBobotKontrak), bold: true, align: 'right', fontSize: 6.0, padX: 3 },
          ...planWk.map((v) => ({ text: v.toFixed(1), bold: true, align: 'center', fontSize: 5.8, padX: 1 })),
          { text: 'Rencana', align: 'center', fontSize: 5.6, padX: 2 },
        ],
      },
      {
        bg: '#D9E1F2',
        fixedHeight: 15,
        cells: [
          { text: '', bold: true },
          { text: 'RENCANA KOMULATIF MINGGUAN (%)', bold: true, fontSize: 6.0, padX: 3 },
          { text: '100.00', bold: true, align: 'right', fontSize: 6.0, padX: 3 },
          ...planCum.map((v) => ({ text: v.toFixed(1), bold: true, align: 'center', fontSize: 5.8, padX: 1 })),
          { text: 'Biru', bold: true, align: 'center', fontSize: 5.6, color: '#0D47A1', padX: 2 },
        ],
      },
      {
        bg: '#FFF3E0',
        fixedHeight: 15,
        cells: [
          { text: '', bold: true },
          { text: 'REALISASI KOMULATIF MINGGUAN (%)', bold: true, fontSize: 6.0, padX: 3 },
          { text: fmtNum(metrics.totalSdMingguIni), bold: true, align: 'right', fontSize: 6.0, padX: 3 },
          ...Array.from({ length: totalW }, (_, wi) => ({
            text: wi < realCum.length ? realCum[wi].toFixed(1) : '-',
            bold: true,
            align: 'center',
            fontSize: 5.8,
            padX: 1,
          })),
          { text: 'Merah', bold: true, align: 'center', fontSize: 5.6, color: '#C62828', padX: 2 },
        ],
      },
      {
        bg: '#F9FAFC',
        fixedHeight: 15,
        cells: [
          { text: '', bold: true },
          { text: 'MAJU / LAMBAT (+/- %)', bold: true, fontSize: 6.0, padX: 3 },
          {
            text: `${metrics.deviasi >= 0 ? '+' : ''}${fmtNum(metrics.deviasi)}`,
            bold: true,
            align: 'right',
            fontSize: 6.0,
            color: metrics.deviasi >= 0 ? '#1565C0' : '#C62828',
            padX: 3,
          },
          ...Array.from({ length: totalW }, (_, wi) => {
            if (wi >= realCum.length) return { text: '-', align: 'center', fontSize: 5.6, padX: 1 };
            const dv = realCum[wi] - (planCum[wi] || 0);
            return {
              text: `${dv >= 0 ? '+' : ''}${dv.toFixed(1)}`,
              bold: true,
              align: 'center',
              fontSize: 5.5,
              color: dv >= 0 ? '#1565C0' : '#C62828',
              padX: 1,
            };
          }),
          { text: 'Deviasi', align: 'center', fontSize: 5.6, padX: 2 },
        ],
      },
    ];
    const sumBottomY = drawTable(ctx, M, bodyBottomY, W, specs, summaryRows, { borderW: 0.4 });

    // Legenda Bawah (persis Android)
    const legY = sumBottomY + 7;
    ctx.fillStyle = '#0D47A1';
    ctx.fillRect(M, legY + 3, 16, 2.5);
    ctx.fillStyle = '#000000';
    setFont(ctx, 7.2, true);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const leg1 = 'Kurva S Rencana (0% -> 100%)';
    ctx.fillText(leg1, M + 20, legY);
    const leg2X = M + 20 + ctx.measureText(leg1).width + 18;
    ctx.fillStyle = '#D32F2F';
    ctx.fillRect(leg2X, legY + 3, 16, 2.5);
    ctx.fillStyle = '#000000';
    ctx.fillText(`Kurva S Realisasi (s/d Minggu Ke-${reh.minggu || 1}: ${fmtNum(metrics.totalSdMingguIni)}%)`, leg2X + 20, legY);
    return pg.canvas;
  }

  /* ====== 4. Kemajuan Pekerjaan Fisik (A4 Landscape, 2-row header + subtotal seksi + 16/hal + 2-Col TTD) ====== */
  function buildKemajuanCanvases(reh, metrics, scaleFactor, vectorDoc = null) {
    const flatRows = [];
    (reh.sections || []).forEach((sec, si) => {
      const st = metrics.sectionStats[si] || { sdMingguLalu: 0, mingguIni: 0, sdMingguIni: 0 };
      flatRows.push({
        isHeader: true,
        code: sec.code || String(si + 1),
        title: sec.title || '',
        sdMingguLalu: st.sdMingguLalu,
        mingguIni: st.mingguIni,
        sdMingguIni: st.sdMingguIni,
      });
      for (const sub of (sec.subSections || [])) {
        for (const it of (sub.items || [])) {
          flatRows.push({ isHeader: false, item: it });
        }
      }
    });
    if (!flatRows.length) {
      flatRows.push({ isHeader: true, code: 'I', title: 'BELUM ADA ITEM PEKERJAAN', sdMingguLalu: 0, mingguIni: 0, sdMingguIni: 0 });
    }

    const PER_PAGE = 16;
    const totalPages = Math.ceil(flatRows.length / PER_PAGE);
    const out = [];
    for (let p = 0; p < totalPages; p++) {
      const pg = createPage(true, scaleFactor, vectorDoc);
      const ctx = pg.ctx;
      const M = 18;
      const W = pg.w - M * 2;
      let y = M;
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      setFont(ctx, 10, true);
      ctx.fillText(`LAPORAN MINGGUAN KEMAJUAN PEKERJAAN FISIK (MINGGU KE-${reh.minggu || 1})`, pg.w / 2, y);
      y += 16;

      const specs = [
        { fixed: 28 }, { flex: 4.5 },
        { fixed: 52 }, { fixed: 56 },
        { fixed: 52 }, { fixed: 56 },
        { fixed: 54 }, { fixed: 58 },
        { fixed: 52 },
      ];
      const slice = flatRows.slice(p * PER_PAGE, (p + 1) * PER_PAGE);
      // 2-baris Header persis Android (lib/rehab_pdf_filler.dart:748-774)
      const tRows = [
        {
          bg: '#D9E1F2',
          minHeight: 15,
          cells: [
            { text: 'NO', bold: true, align: 'center', fontSize: 7 },
            { text: 'URAIAN ITEM PEKERJAAN', bold: true, align: 'left', fontSize: 7 },
            { text: 'S/D MINGGU LALU', bold: true, align: 'center', fontSize: 6.5 },
            { text: 'S/D LALU', bold: true, align: 'center', fontSize: 6.5 },
            { text: 'MINGGU INI', bold: true, align: 'center', fontSize: 6.5 },
            { text: 'MINGGU INI', bold: true, align: 'center', fontSize: 6.5 },
            { text: 'KOMULATIF', bold: true, align: 'center', fontSize: 6.5 },
            { text: 'KOMULATIF', bold: true, align: 'center', fontSize: 6.5 },
            { text: 'BOBOT', bold: true, align: 'center', fontSize: 6.5 },
          ],
        },
        {
          bg: '#D9E1F2',
          minHeight: 15,
          cells: [
            { text: '', bold: true, align: 'center', fontSize: 6.5 },
            { text: '', bold: true, fontSize: 6.5 },
            { text: 'Volume', bold: true, align: 'center', fontSize: 6.5 },
            { text: 'Bobot (%)', bold: true, align: 'center', fontSize: 6.5 },
            { text: 'Volume', bold: true, align: 'center', fontSize: 6.5 },
            { text: 'Bobot (%)', bold: true, align: 'center', fontSize: 6.5 },
            { text: 'Volume', bold: true, align: 'center', fontSize: 6.5 },
            { text: 'Bobot (%)', bold: true, align: 'center', fontSize: 6.5 },
            { text: 'Individu (%)', bold: true, align: 'center', fontSize: 6.5 },
          ],
        },
      ];
      for (const r of slice) {
        if (r.isHeader) {
          tRows.push({
            bg: '#F2F4F8',
            minHeight: 15,
            cells: [
              { text: r.code, bold: true, align: 'center', fontSize: 7 },
              { text: r.title, bold: true, fontSize: 7 },
              { text: '', bold: true },
              { text: fmtNum(r.sdMingguLalu), bold: true, align: 'right', fontSize: 7 },
              { text: '', bold: true },
              { text: fmtNum(r.mingguIni), bold: true, align: 'right', fontSize: 7 },
              { text: '', bold: true },
              { text: fmtNum(r.sdMingguIni), bold: true, align: 'right', fontSize: 7 },
              { text: '', bold: true },
            ],
          });
        } else {
          const it = r.item || {};
          const vLalu = Number(it.volLalu || 0);
          const vIni = Number(it.volIni || 0);
          const bLalu = Number(it.bobotLalu || 0);
          const bIni = Number(it.bobotIni || 0);
          tRows.push({
            minHeight: 15,
            cells: [
              { text: it.no || '-', align: 'center', fontSize: 6.8 },
              { text: it.uraian || '', fontSize: 6.8, maxLines: 2 },
              { text: fmtNum(vLalu), align: 'right', fontSize: 6.8 },
              { text: fmtNum(bLalu), align: 'right', fontSize: 6.8 },
              { text: fmtNum(vIni), align: 'right', fontSize: 6.8 },
              { text: fmtNum(bIni), align: 'right', fontSize: 6.8 },
              { text: fmtNum(vLalu + vIni), align: 'right', fontSize: 6.8 },
              { text: fmtNum(bLalu + bIni), bold: true, align: 'right', fontSize: 6.8 },
              { text: `${Number(it.progressIndividu || 0).toFixed(0)}%`, align: 'right', fontSize: 6.8 },
            ],
          });
        }
      }
      if (p === totalPages - 1) {
        tRows.push({
          bg: '#D9E1F2',
          minHeight: 17,
          cells: [
            { text: '', bold: true },
            { text: 'TOTAL BOBOT KEMAJUAN FISIK', bold: true, fontSize: 7.2 },
            { text: '', bold: true },
            { text: fmtNum(metrics.totalSdMingguLalu), bold: true, align: 'right', fontSize: 7.2 },
            { text: '', bold: true },
            { text: fmtNum(metrics.totalMingguIni), bold: true, align: 'right', fontSize: 7.2 },
            { text: '', bold: true },
            { text: fmtNum(metrics.totalSdMingguIni), bold: true, align: 'right', fontSize: 7.2 },
            { text: '', bold: true },
          ],
        });
      }
      y = drawTable(ctx, M, y, W, specs, tRows, { borderW: 0.4 });

      if (p === totalPages - 1) {
        const sy = Math.min(pg.h - M - 68, y + 14);
        const half = W / 2;
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        setFont(ctx, 7.5, true);
        ctx.fillText(safe(reh.pptkJabatan || 'Pejabat Pelaksana Teknis Kegiatan (PPTK)'), M + half * 0.5, sy);
        ctx.fillText('Pelaksana Lapangan,', M + half * 1.5, sy);
        drawUnderlinedText(ctx, reh.pptkNama || '( ........................ )', M + half * 0.5, sy + 40, 7.5, true);
        if (reh.pptkNip) {
          setFont(ctx, 7, false);
          ctx.fillText(safe(`NIP. ${reh.pptkNip}`), M + half * 0.5, sy + 50);
        }
        drawUnderlinedText(ctx, reh.pelaksanaLapangan || '( ........................ )', M + half * 1.5, sy + 40, 7.5, true);
      }
      out.push(pg.canvas);
    }
    return out;
  }

  /* ====== 5. Laporan Harian per Hari (A4 Landscape 4-Kolom + 2-Party TTD — persis lib/rehab_pdf_filler.dart:891-1196) ====== */
  function buildDailyCanvas(reh, dayIdx, scaleFactor, vectorDoc = null) {
    const pg = createPage(true, scaleFactor, vectorDoc);
    const ctx = pg.ctx;
    const MH = 16, MV = 10;
    const W = pg.w - MH * 2;
    const mulai = global.SiteApi.mondayOf(reh.mulai);
    const dt = global.SiteApi.addDays(mulai, dayIdx);
    const dayName = global.SiteApi.HARI_NAMA[dayIdx] || `H${dayIdx + 1}`;
    const day = (reh.days && reh.days[dayIdx]) || {};

    let y = MV;
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    setFont(ctx, 11, true);
    ctx.fillText('LAPORAN HARIAN', pg.w / 2, y);
    y += 16;

    // Grid Informasi Kontrak (Kiri 55% = 6 baris, Kanan 45% = 3 baris — persis Android)
    const leftW = (W - 14) * 0.55;
    const rightX = MH + leftW + 14;
    const rightW = (W - 14) * 0.45;
    const infoLeft = [
      ['HARI, TANGGAL', `${dayName}, ${fmtDateLong(dt)}`],
      ['MINGGU / BULAN', `Minggu ke-${reh.minggu || 1} (Bulan ke-${reh.bulan || 1})`],
      ['NAMA PEKERJAAN', reh.namaPekerjaan || '-'],
      ['LOKASI', reh.lokasi || '-'],
      ['TAHUN', reh.tahun || '2026'],
      ['PELAKSANA', reh.pelaksana || reh.kontraktorPelaksana || '-'],
    ];
    const infoRight = [
      ['NOMOR KONTRAK', reh.nomorSpk || '-'],
      ['TANGGAL KONTRAK', reh.tanggalSpk || '-'],
      ['NILAI KONTRAK', reh.nilaiKontrak || '-'],
    ];
    const rowStep = 10.5;
    const boxH = 8 + infoLeft.length * rowStep;
    ctx.fillStyle = '#F9FAFB';
    ctx.fillRect(MH, y, W, boxH);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(MH, y, W, boxH);
    for (let i = 0; i < infoLeft.length; i++) {
      const cy = y + 4 + i * rowStep + rowStep / 2;
      ctx.fillStyle = '#000000';
      setFont(ctx, 7, true);
      drawClippedLine(ctx, infoLeft[i][0], MH + 8, cy, 95, 'left');
      drawClippedLine(ctx, ':', MH + 103, cy, 10, 'center');
      setFont(ctx, 7, false);
      drawClippedLine(ctx, infoLeft[i][1], MH + 114, cy, leftW - 118, 'left');

      if (i < infoRight.length) {
        setFont(ctx, 7, true);
        drawClippedLine(ctx, infoRight[i][0], rightX, cy, 95, 'left');
        drawClippedLine(ctx, ':', rightX + 95, cy, 10, 'center');
        setFont(ctx, 7, false);
        drawClippedLine(ctx, infoRight[i][1], rightX + 106, cy, rightW - 114, 'left');
      }
    }
    y += boxH + 6;

    if (day.isLibur) {
      const lbW = 360, lbH = 66;
      const lbX = (pg.w - lbW) / 2;
      const lbY = y + 18;
      ctx.fillStyle = '#FFF8E1';
      ctx.fillRect(lbX, lbY, lbW, lbH);
      ctx.strokeStyle = '#757575';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(lbX, lbY, lbW, lbH);
      ctx.fillStyle = '#000000';
      setFont(ctx, 13, true);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('HARI LIBUR / TIDAK ADA AKTIVITAS LAPANGAN', pg.w / 2, lbY + lbH / 2);
      y = lbY + lbH + 18;
    } else {
      // 4-Column Grid (22:30:18:30, gap 5pt, header 20pt, 10 fixed rows 18pt — persis Android)
      const gap = 5;
      const avail = W - gap * 3;
      const w1 = avail * 0.22, w2 = avail * 0.30, w3 = avail * 0.18, w4 = avail * 0.30;
      const x1 = MH, x2 = x1 + w1 + gap, x3 = x2 + w2 + gap, x4 = x3 + w3 + gap;
      const workers = Array.isArray(day.workers) ? day.workers : [];
      const mats = Array.isArray(day.materials) ? day.materials : [];
      const tools = Array.isArray(day.tools) ? day.tools : [];
      const acts = Array.isArray(day.activities) ? day.activities : [];

      // Col 1: Semua Tenaga Kerja + Cuaca + Kotak Catatan (persis Android)
      const wkRows = [
        { bg: '#D9E1F2', minHeight: 16, cells: [{ text: 'TENAGA KERJA', bold: true, align: 'left', fontSize: 7 }, { text: 'JML', bold: true, align: 'center', fontSize: 7, padX: 2 }] },
      ];
      for (const wk of workers) {
        wkRows.push({
          minHeight: 14,
          cells: [
            { text: wk ? wk.name : '', fontSize: 6.8 },
            { text: `${Number(wk && wk.count || 0)}`, bold: true, align: 'center', fontSize: 6.8, padX: 2 },
          ],
        });
      }
      let y1 = drawTable(ctx, x1, y, w1, [{ flex: 1 }, { fixed: 24 }], wkRows, { borderW: 0.4 });
      y1 = drawTable(ctx, x1, y1 + 4, w1, [{ fixed: 38 }, { flex: 1 }], [
        { bg: '#D9E1F2', minHeight: 15, cells: [{ text: 'CUACA', bold: true, fontSize: 7 }, { text: 'KETERANGAN WAKTU', bold: true, fontSize: 7 }] },
        { minHeight: 14, cells: [{ text: 'Baik', fontSize: 6.8 }, { text: day.cuacaBaik || '-', fontSize: 6.8 }] },
        { minHeight: 14, cells: [{ text: 'Hujan', fontSize: 6.8 }, { text: (day.cuacaHujan && String(day.cuacaHujan).trim()) ? day.cuacaHujan : '-', fontSize: 6.8 }] },
      ], { borderW: 0.4 });

      // Kotak Catatan (1 kotak berbingkai putih, judul bold + teks — persis Android)
      y1 += 4;
      setFont(ctx, 6.5, false);
      const noteText = (day.catatan && String(day.catatan).trim()) ? day.catatan : '-';
      const noteLines = wrapLines(ctx, noteText, w1 - 8).slice(0, 5);
      const noteH = Math.max(28, 16 + noteLines.length * 8.2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x1, y1, w1, noteH);
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 0.4;
      ctx.strokeRect(x1, y1, w1, noteH);
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      setFont(ctx, 6.8, true);
      ctx.fillText('CATATAN HAL-HAL PENTING:', x1 + 4, y1 + 4);
      setFont(ctx, 6.5, false);
      noteLines.forEach((ln, idx) => ctx.fillText(ln, x1 + 4, y1 + 14 + idx * 8.2));
      y1 += noteH;

      // Col 2: Bahan Yang Digunakan (10 baris seragam 18pt)
      const y2 = drawTable(ctx, x2, y, w2, [{ flex: 1.2 }, { fixed: 48 }, { fixed: 40 }], [
        { bg: '#D9E1F2', fixedHeight: 20, cells: [
          { text: 'BAHAN YANG DIGUNAKAN', bold: true, fontSize: 7, padX: 3 },
          { text: 'DITERIMA', bold: true, align: 'center', fontSize: 6.2, padX: 2 },
          { text: 'DITOLAK', bold: true, align: 'center', fontSize: 6.2, padX: 2 },
        ] },
        ...Array.from({ length: MAX_DAILY_ROWS }, (_, i) => {
          const m = i < mats.length ? mats[i] : null;
          const dit = m ? `${m.diterima || ''} ${m.satuan || ''}`.trim() : '';
          const tol = m ? (String(m.ditolak || '').trim() || '-') : '';
          return {
            fixedHeight: 18,
            cells: [
              { text: m ? (m.jenis || '') : '', fontSize: 6.5, padX: 3, maxLines: 2 },
              { text: dit, align: 'center', fontSize: 6.5, padX: 2, maxLines: 1 },
              { text: tol, align: 'center', fontSize: 6.5, padX: 2, maxLines: 1 },
            ],
          };
        }),
      ], { borderW: 0.4 });

      // Col 3: Alat Yang Digunakan — 1 KOLOM SAJA tanpa kolom NO (persis Android!)
      const y3 = drawTable(ctx, x3, y, w3, [{ flex: 1 }], [
        { bg: '#D9E1F2', fixedHeight: 20, cells: [{ text: 'ALAT YANG DIGUNAKAN', bold: true, fontSize: 7, padX: 3 }] },
        ...Array.from({ length: MAX_DAILY_ROWS }, (_, i) => ({
          fixedHeight: 18,
          cells: [{ text: i < tools.length ? (tools[i] || '') : '', fontSize: 6.5, padX: 3, maxLines: 2 }],
        })),
      ], { borderW: 0.4 });

      // Col 4: Uraian Kegiatan Pekerjaan — nomor baris hanya muncul untuk baris yang ada kegiatan!
      const y4 = drawTable(ctx, x4, y, w4, [{ fixed: 24 }, { flex: 1 }], [
        { bg: '#D9E1F2', fixedHeight: 20, cells: [
          { text: 'NO', bold: true, align: 'center', fontSize: 6.5, padX: 2 },
          { text: 'URAIAN KEGIATAN PEKERJAAN', bold: true, fontSize: 7, padX: 3 },
        ] },
        ...Array.from({ length: MAX_DAILY_ROWS }, (_, i) => ({
          fixedHeight: 18,
          cells: [
            { text: i < acts.length ? String(i + 1) : '', align: 'center', fontSize: 6.5, padX: 2 },
            { text: i < acts.length ? (acts[i] || '') : '', fontSize: 6.5, padX: 3, maxLines: 2 },
          ],
        })),
      ], { borderW: 0.4 });

      y = Math.max(y1, y2, y3, y4) + 8;
    }

    // Tanda Tangan Resmi 2 Pihak (spasi 58pt lega untuk stempel — persis Android)
    const sigY = Math.min(pg.h - MV - 105, y);
    const half = W / 2;
    const drawSig = (cx, top, role, org, name, roleBottom) => {
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      setFont(ctx, 7, false);
      ctx.fillText(top, cx, sigY);
      setFont(ctx, 7.5, true);
      ctx.fillText(role, cx, sigY + 9);
      setFont(ctx, 7, true);
      ctx.fillText(safe(org || '-'), cx, sigY + 19);
      drawUnderlinedText(ctx, name || '( ........................ )', cx, sigY + 84, 7.5, true);
      setFont(ctx, 6.5, false);
      ctx.fillText(roleBottom, cx, sigY + 94);
    };
    drawSig(MH + half * 0.5, 'Disetujui Oleh :', 'Kontraktor Pelaksana', reh.kontraktorPelaksana, reh.pelaksanaLapangan, 'Pelaksana Lapangan');
    drawSig(MH + half * 1.5, 'Dibuat Oleh :', 'Konsultan Pengawas', reh.konsultanPengawas, reh.pengawasLapangan, 'Pengawas Lapangan');
    return pg.canvas;
  }

  /* ====== 6 & 7. Dokumentasi Portrait 2x3 (Harian & Single Progress Stage 0/50/100% — persis Android) ====== */
  async function buildPortraitPhotoPages(reh, { title, progressPctText, slots, resolvePhoto, scaleFactor, isStage = false, vectorDoc = null }) {
    const PER_PAGE = 6;
    const totalPages = Math.max(1, Math.ceil(slots.length / PER_PAGE));
    const canvases = [];
    for (let p = 0; p < totalPages; p++) {
      const pg = createPage(false, scaleFactor, vectorDoc);
      const ctx = pg.ctx;
      const M = 20;
      const W = pg.w - M * 2;
      let y = M;
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      setFont(ctx, 11, true);
      ctx.fillText(`${title}${totalPages > 1 ? ` (HAL ${p + 1}/${totalPages})` : ''}`, pg.w / 2, y);
      y += 17;

      // 1 kotak header #F9FAFB border 0.5pt tanpa garis horizontal internal (persis Android)
      const infoRows = [
        { k: 'KEGIATAN', v: reh.kegiatanDokumentasi || reh.namaPekerjaan || '-', boldVal: false },
        { k: 'LOKASI', v: reh.lokasi || '-', boldVal: false },
        { k: 'PROGRES (%)', v: progressPctText, boldVal: true },
      ];
      const boxH = 44;
      ctx.fillStyle = '#F9FAFB';
      ctx.fillRect(M, y, W, boxH);
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(M, y, W, boxH);
      infoRows.forEach((ir, idx) => {
        const cy = y + 9 + idx * 13;
        ctx.fillStyle = '#000000';
        setFont(ctx, 7.5, true);
        drawClippedLine(ctx, ir.k, M + 8, cy, 90, 'left');
        drawClippedLine(ctx, ':', M + 98, cy, 10, 'center');
        setFont(ctx, 7.5, ir.boldVal);
        drawClippedLine(ctx, ir.v, M + 110, cy, W - 118, 'left');
      });
      y += boxH + 10;

      const chunk = slots.slice(p * PER_PAGE, (p + 1) * PER_PAGE);
      const imgs = await Promise.all(chunk.map((s) => loadImgSafe(resolvePhoto(s.slotId, s.fallbackId))));
      const gap = 10;
      const cardW = (W - gap) / 2;
      const barH = 16;
      const cardH = isStage
        ? Math.min((PT_P_H - 2 * M - 150) / 3, (pg.h - M - y - barH * 3 - 24) / 3)
        : Math.min(cardW / 1.6, (pg.h - M - y - barH * 3 - 24) / 3);

      for (let i = 0; i < chunk.length; i++) {
        const row = Math.floor(i / 2);
        const col = i % 2;
        const cx = M + col * (cardW + gap);
        const cy = y + row * (barH + cardH + 8);

        ctx.fillStyle = '#D9E1F2';
        ctx.fillRect(cx, cy, cardW, barH);
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 0.6;
        ctx.strokeRect(cx, cy, cardW, barH);
        ctx.fillStyle = '#000000';
        setFont(ctx, 7.5, true);
        drawClippedLine(ctx, chunk[i].label || `Dokumentasi Foto ${p * PER_PAGE + i + 1}`, cx + 6, cy + barH / 2, cardW - 12, 'left');

        const py = cy + barH;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(cx, py, cardW, cardH);
        ctx.strokeRect(cx, py, cardW, cardH);
        if (imgs[i]) {
          drawRehabPhoto(ctx, imgs[i], cx + 1.5, py + 1.5, cardW - 3, cardH - 3);
        } else {
          ctx.fillStyle = '#9E9E9E';
          setFont(ctx, 8, false);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('(Belum ada foto)', cx + cardW / 2, py + cardH / 2);
        }
      }
      canvases.push(pg.canvas);
    }
    return canvases;
  }

  /* ====== 8. Gabungan 0_50_100-Pengawas (A4 Landscape 3x2 — persis lib/rehab_pdf_filler.dart:1585-1910) ====== */
  async function buildProgress050100Canvases(reh, resolvePhoto, scaleFactor, dayIndex = 0, vectorDoc = null) {
    const totalTitik = calcTotalTitik050100(reh);
    const dIdx = Math.max(0, Math.min(6, Number(dayIndex || 0)));
    const namaPek = (reh.namaPekerjaan && String(reh.namaPekerjaan).trim()) ? reh.namaPekerjaan : (reh.kegiatanDokumentasi || '-');

    const canvases = [];
    for (let start = 0; start < totalTitik; start += 2) {
      const pg = createPage(true, scaleFactor, vectorDoc);
      const ctx = pg.ctx;
      const M = 20;
      const W = pg.w - M * 2;
      let y = M;
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      setFont(ctx, 13, true);
      ctx.fillText('DOKUMENTASI PEKERJAAN 0% 50% 100%', pg.w / 2, y);
      y += 20;

      // Info Box 2 Kolom (Kiri 3 baris: PEKERJAAN/LOKASI/TAHUN; Kanan 2 baris: KONTRAKTOR/PENGAWAS — persis Android)
      const half = (W - 14) / 2;
      const rightX = M + half + 14;
      const boxH = 44;
      ctx.fillStyle = '#F9FAFB';
      ctx.fillRect(M, y, W, boxH);
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 0.6;
      ctx.strokeRect(M, y, W, boxH);
      const leftInfo = [
        ['PEKERJAAN', namaPek],
        ['LOKASI', reh.lokasi || '-'],
        ['TAHUN', reh.tahun || '2026'],
      ];
      const rightInfo = [
        ['KONTRAKTOR PELAKSANA', reh.kontraktorPelaksana || '-'],
        ['KONSULTAN PENGAWAS', reh.konsultanPengawas || '-'],
      ];
      for (let r = 0; r < 3; r++) {
        const cy = y + 9 + r * 13;
        ctx.fillStyle = '#000000';
        setFont(ctx, 7.5, true);
        drawClippedLine(ctx, leftInfo[r][0], M + 8, cy, 115, 'left');
        drawClippedLine(ctx, ':', M + 123, cy, 10, 'center');
        setFont(ctx, 7.5, false);
        drawClippedLine(ctx, leftInfo[r][1], M + 135, cy, half - 140, 'left');
        if (r < rightInfo.length) {
          setFont(ctx, 7.5, true);
          drawClippedLine(ctx, rightInfo[r][0], rightX, cy, 122, 'left');
          drawClippedLine(ctx, ':', rightX + 122, cy, 10, 'center');
          setFont(ctx, 7.5, false);
          drawClippedLine(ctx, rightInfo[r][1], rightX + 134, cy, half - 142, 'left');
        }
      }
      y += boxH + 6;

      // Header 3 Kolom Perbandingan (#D9E1F2, 9.5pt bold centered)
      const colW = W / 3;
      const hdrH = 20;
      const headers = ['DOKUMENTASI 0%', 'DOKUMENTASI 50%', 'DOKUMENTASI 100%'];
      for (let c = 0; c < 3; c++) {
        ctx.fillStyle = '#D9E1F2';
        ctx.fillRect(M + c * colW, y, colW, hdrH);
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 0.6;
        ctx.strokeRect(M + c * colW, y, colW, hdrH);
        ctx.fillStyle = '#000000';
        setFont(ctx, 9.5, true);
        drawClippedLine(ctx, headers[c], M + c * colW + 4, y + hdrH / 2, colW - 8, 'center');
      }
      y += hdrH;

      // 2 Baris × 3 Kotak Foto Besar (tanpa bar caption tambahan — persis Android photoH = 195pt)
      const rowCount = Math.min(2, totalTitik - start);
      const photoH = Math.min(195, (pg.h - M - y) / 2);

      for (let r = 0; r < rowCount; r++) {
        const ti = start + r;
        const srcs = [
          resolvePhoto(`rehab_0pct_${ti + 1}`, `rehab_H${dIdx + 1}_${ti + 1}`),
          resolvePhoto(`rehab_50pct_${ti + 1}`),
          resolvePhoto(`rehab_100pct_${ti + 1}`),
        ];
        const imgs = await Promise.all(srcs.map((s) => loadImgSafe(s)));
        for (let c = 0; c < 3; c++) {
          const cx = M + c * colW;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(cx, y, colW, photoH);
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = 0.6;
          ctx.strokeRect(cx, y, colW, photoH);
          if (imgs[c]) {
            drawRehabPhoto(ctx, imgs[c], cx + 1.5, y + 1.5, colW - 3, photoH - 3);
          } else {
            ctx.fillStyle = '#9E9E9E';
            setFont(ctx, 8, false);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('(Belum ada foto)', cx + colW / 2, y + photoH / 2);
          }
        }
        y += photoH;
      }
      canvases.push(pg.canvas);
    }
    return canvases;
  }

  /* ====== Builder XLSX Asli Multi-Sheet Rehabilitasi (100% persis lib/rehab_xlsx_filler.dart) ====== */
  function buildRehabXlsxBlob(reh, { mode = 'weekly', dayIndex = null, stagePct = 0, resolvePhoto }) {
    const wb = new global.SiteZip.XlsxWorkbookBuilder();
    const metrics = global.SiteApi.calcRehabMetrics(reh);
    const mulai = global.SiteApi.mondayOf(reh.mulai);
    const dIdx = Math.max(0, Math.min(6, Number(dayIndex != null ? dayIndex : 0)));

    /* --- Mode A: Gabungan 0% 50% 100% Pengawas (lib/rehab_xlsx_filler.dart:716-914) --- */
    if (mode === '0_50_100') {
      const totalTitik = calcTotalTitik050100(reh);
      const sh = wb.addSheet('DOKUMENTASI 0 50 100', {
        landscape: true,
        colWidths: Array(9).fill(15.6),
        margins: ANDROID_MARGINS,
        fitToPage: false,
      });
      const totalPages = Math.ceil(totalTitik / 2);
      const namaPek = (reh.namaPekerjaan && String(reh.namaPekerjaan).trim()) ? reh.namaPekerjaan : (reh.kegiatanDokumentasi || '');

      for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
        const baseRow = pageIdx * 39;

        // Baris 1: Judul
        sh.merge(baseRow + 1, 0, baseRow + 1, 8, 'DOKUMENTASI PEKERJAAN 0% 50% 100%', S_TITLE);
        sh.setRowHeight(baseRow + 1, 24);

        // Baris 3..7: Data Proyek (persis Android: A label, C ':', D..I value)
        const metaRows = [
          [3, 'PEKERJAAN', namaPek],
          [4, 'LOKASI', reh.lokasi || ''],
          [5, 'TAHUN', reh.tahun || ''],
          [6, 'KONTRAKTOR PELAKSANA', reh.kontraktorPelaksana || ''],
          [7, 'KONSULTAN PENGAWAS', reh.konsultanPengawas || ''],
        ];
        for (const [off, k, v] of metaRows) {
          sh.merge(baseRow + off, 0, baseRow + off, 1, k, S_BOLD);
          sh.setCell(baseRow + off, 2, ':', S_BOLD_CENTER);
          sh.merge(baseRow + off, 3, baseRow + off, 8, v, S_NORMAL);
          sh.setRowHeight(baseRow + off, 18);
        }

        // Baris 9: Header 3 Kolom Perbandingan (#D9E1F2)
        sh.merge(baseRow + 9, 0, baseRow + 9, 2, 'DOKUMENTASI 0%', S_HDR_BLUE);
        sh.merge(baseRow + 9, 3, baseRow + 9, 5, 'DOKUMENTASI 50%', S_HDR_BLUE);
        sh.merge(baseRow + 9, 6, baseRow + 9, 8, 'DOKUMENTASI 100%', S_HDR_BLUE);
        sh.setRowHeight(baseRow + 9, 22);

        // Titik 1 (rows baseRow+10..22, img anchor fromRow baseRow+9 -> toRow baseRow+22)
        const t1 = pageIdx * 2;
        if (t1 < totalTitik) {
          const srcs = [
            resolvePhoto(`rehab_0pct_${t1 + 1}`, `rehab_H${dIdx + 1}_${t1 + 1}`),
            resolvePhoto(`rehab_50pct_${t1 + 1}`),
            resolvePhoto(`rehab_100pct_${t1 + 1}`),
          ];
          const names = [`0pct_Titik_${t1 + 1}`, `50pct_Titik_${t1 + 1}`, `100pct_Titik_${t1 + 1}`];
          srcs.forEach((src, ci) => {
            if (src) sh.addImage(ci * 3, baseRow + 9, ci * 3 + 3, baseRow + 22, src, { lockAspect: true, name: names[ci] });
          });
          for (let r = baseRow + 10; r <= baseRow + 22; r++) {
            sh.setRowHeight(r, 16);
            for (let c = 0; c < 9; c++) sh.setCell(r, c, '', S_BORDER);
          }
        }

        // Titik 2 (rows baseRow+23..35, img anchor fromRow baseRow+22 -> toRow baseRow+35)
        const t2 = pageIdx * 2 + 1;
        if (t2 < totalTitik) {
          const srcs = [
            resolvePhoto(`rehab_0pct_${t2 + 1}`),
            resolvePhoto(`rehab_50pct_${t2 + 1}`),
            resolvePhoto(`rehab_100pct_${t2 + 1}`),
          ];
          const names = [`0pct_Titik_${t2 + 1}`, `50pct_Titik_${t2 + 1}`, `100pct_Titik_${t2 + 1}`];
          srcs.forEach((src, ci) => {
            if (src) sh.addImage(ci * 3, baseRow + 22, ci * 3 + 3, baseRow + 35, src, { lockAspect: true, name: names[ci] });
          });
          for (let r = baseRow + 23; r <= baseRow + 35; r++) {
            sh.setRowHeight(r, 16);
            for (let c = 0; c < 9; c++) sh.setCell(r, c, '', S_BORDER);
          }
        }
      }
      return wb.buildBlob();
    }

    /* --- Mode B: Single Progress Stage 0%/50%/100% (lib/rehab_xlsx_filler.dart:611-713) --- */
    if (mode === 'stage') {
      const pct = Math.trunc(Number(stagePct));
      const labels = resolveStageLabels(reh, pct);
      const sh = wb.addSheet(`Progres ${pct}%`, {
        landscape: false,
        colWidths: Array(8).fill(12),
        margins: ANDROID_MARGINS,
        fitToPage: false,
      });

      sh.merge(2, 0, 2, 7, `DOKUMENTASI PEKERJAAN - PROGRES ${pct}%`, S_TITLE);
      sh.setRowHeight(2, 24);

      sh.setCell(4, 0, 'KEGIATAN', S_BOLD);
      sh.setCell(4, 1, ':', S_BOLD);
      sh.merge(4, 2, 4, 7, reh.kegiatanDokumentasi || reh.namaPekerjaan || '', S_NORMAL);

      sh.setCell(5, 0, 'LOKASI', S_BOLD);
      sh.setCell(5, 1, ':', S_BOLD);
      sh.merge(5, 2, 5, 7, reh.lokasi || '', S_NORMAL);

      sh.setCell(6, 0, 'PROGRES (%)', S_BOLD);
      sh.setCell(6, 1, ':', S_BOLD);
      sh.merge(6, 2, 6, 7, `${pct}.00%`, S_BOLD);

      for (let s = 0; s < labels.length; s++) {
        const isRight = s % 2 === 1;
        const rowIdx = 8 + Math.floor(s / 2) * 16;
        if (isRight) {
          sh.merge(rowIdx, 4, rowIdx, 7, labels[s], S_SUBHEAD);
        } else {
          sh.merge(rowIdx, 0, rowIdx, 3, labels[s], S_SUBHEAD);
        }
        sh.setRowHeight(rowIdx, 20);
        const src = resolvePhoto(`rehab_${pct}pct_${s + 1}`, `rehab_H${dIdx + 1}_${s + 1}`);
        if (src) {
          sh.addImage(isRight ? 4 : 0, rowIdx + 1, isRight ? 8 : 4, rowIdx + 15, src, {
            lockAspect: true,
            name: `Progres_${pct}_rehab_${pct}pct_${s + 1}`,
          });
        }
      }
      return wb.buildBlob();
    }

    /* --- Mode C: Mingguan Lengkap / Harian (lib/rehab_xlsx_filler.dart:87-608) --- */
    if (dayIndex == null) {
      // Sheet 1: Rekapitulasi (Portrait, 7 kolom, persis Android)
      const shR = wb.addSheet('Rekapitulasi', {
        landscape: false,
        colWidths: [8, 46, 16, 16, 16, 16, 18],
        margins: ANDROID_MARGINS,
        fitToPage: false,
      });
      shR.setCell(1, 0, `REKAPITULASI KEMAJUAN FISIK PEKERJAAN - MINGGU KE-${reh.minggu || 1}`, S_TITLE);
      shR.merge(1, 0, 1, 6, `REKAPITULASI KEMAJUAN FISIK PEKERJAAN - MINGGU KE-${reh.minggu || 1}`, S_TITLE);
      shR.setRowHeight(1, 24);
      shR.merge(2, 0, 2, 6, `Pekerjaan: ${reh.namaPekerjaan || ''}`, S_BOLD);
      shR.merge(3, 0, 3, 6, `Lokasi: ${reh.lokasi || ''} | No. SPK: ${reh.nomorSpk || ''} | Kontrak: ${reh.nilaiKontrak || ''}`, S_NORMAL);

      ['NO', 'URAIAN PEKERJAAN', 'BOBOT (%)', 'S/D M. LALU (%)', 'MINGGU INI (%)', 'S/D M. INI (%)', 'KETERANGAN']
        .forEach((h, ci) => shR.setCell(5, ci, h, S_HDR_BLUE));
      shR.setRowHeight(5, 22);

      let r = 6;
      (reh.sections || []).forEach((sec, si) => {
        const st = metrics.sectionStats[si] || { bobotTotal: 0, sdMingguLalu: 0, mingguIni: 0, sdMingguIni: 0 };
        shR.setCell(r, 0, sec.code || String(si + 1), S_SUBHEAD);
        shR.setCell(r, 1, sec.title || '', S_SUBHEAD);
        shR.setCell(r, 2, num2(st.bobotTotal), S_SUBHEAD);
        shR.setCell(r, 3, num2(st.sdMingguLalu), S_SUBHEAD);
        shR.setCell(r, 4, num2(st.mingguIni), S_SUBHEAD);
        shR.setCell(r, 5, num2(st.sdMingguIni), S_SUBHEAD);
        shR.setCell(r, 6, statusTextOf(st.bobotTotal, st.sdMingguIni), S_SUBHEAD);
        r++;

        const subs = sec.subSections || [];
        for (const sub of subs) {
          if (subs.length === 1 && String(sub.title || '').trim() === String(sec.title || '').trim()) continue;
          const ss = subStatsOf(sub);
          shR.setCell(r, 0, sub.code || '', S_BORDER);
          shR.setCell(r, 1, sub.title || '', S_BORDER);
          shR.setCell(r, 2, num2(ss.bobotRencana), S_BORDER);
          shR.setCell(r, 3, num2(ss.sdMingguLalu), S_BORDER);
          shR.setCell(r, 4, num2(ss.mingguIni), S_BORDER);
          shR.setCell(r, 5, num2(ss.sdMingguIni), S_BORDER);
          shR.setCell(r, 6, statusTextOf(ss.bobotRencana, ss.sdMingguIni), S_BORDER);
          r++;
        }
      });

      shR.setCell(r, 0, '', S_HDR_BLUE);
      shR.setCell(r, 1, 'TOTAL KEMAJUAN FISIK', S_HDR_BLUE);
      shR.setCell(r, 2, num2(metrics.totalBobotKontrak), S_HDR_BLUE);
      shR.setCell(r, 3, num2(metrics.totalSdMingguLalu), S_HDR_BLUE);
      shR.setCell(r, 4, num2(metrics.totalMingguIni), S_HDR_BLUE);
      shR.setCell(r, 5, num2(metrics.totalSdMingguIni), S_HDR_BLUE);
      shR.setCell(r, 6, '', S_HDR_BLUE);
      r += 2;
      shR.setCell(r, 1, 'Prestasi Fisik yang Dicapai (%)', S_BOLD);
      shR.setCell(r, 2, num2(metrics.totalSdMingguIni), S_BOLD);
      r++;
      shR.setCell(r, 1, 'Rencana Fisik Menurut Time Schedule (%)', S_BOLD);
      shR.setCell(r, 2, num2(metrics.rencanaActive), S_BOLD);
      r++;
      shR.setCell(r, 1, 'Deviasi (+/- %)', S_BOLD);
      shR.setCell(r, 2, num2(metrics.deviasi), S_BOLD);

      // Sheet 2: TimeSchedule (Landscape, 4+totalW kolom lengkap KETERANGAN & 4 baris ringkasan — persis Android)
      const totalW = Math.min(20, Math.max(1, metrics.totalW));
      const cumPlan = metrics.planSeries.slice(0, totalW);
      const cumReal = metrics.realSeries.slice(0, totalW);
      const shT = wb.addSheet('TimeSchedule', {
        landscape: true,
        colWidths: [8, 42, 12, ...Array(totalW).fill(9), 14],
        margins: ANDROID_MARGINS,
        fitToPage: false,
      });
      shT.merge(1, 0, 1, 3 + totalW, `TIME SCHEDULE & KURVA S - ${reh.namaPekerjaan || ''}`, S_TITLE);
      shT.setRowHeight(1, 24);
      shT.setCell(3, 0, 'NO', S_HDR_BLUE);
      shT.setCell(3, 1, 'URAIAN PEKERJAAN', S_HDR_BLUE);
      shT.setCell(3, 2, 'BOBOT', S_HDR_BLUE);
      for (let w = 0; w < totalW; w++) shT.setCell(3, 3 + w, `M${w + 1}`, S_HDR_BLUE);
      shT.setCell(3, 3 + totalW, 'KETERANGAN', S_HDR_BLUE);
      shT.setRowHeight(3, 22);

      let tr = 4;
      for (const sec of (reh.sections || [])) {
        for (const sub of (sec.subSections || [])) {
          const ss = subStatsOf(sub);
          const wp = Array.isArray(sub.weeklyPlan) ? sub.weeklyPlan : [];
          shT.setCell(tr, 0, (sub.code && String(sub.code).trim()) ? sub.code : (sec.code || ''), S_BORDER);
          shT.setCell(tr, 1, sub.title || '', S_BORDER);
          shT.setCell(tr, 2, num2(ss.bobotRencana), S_BORDER);
          for (let w = 0; w < totalW; w++) {
            const v = Number(wp[w] || 0);
            if (v > 0) shT.setCell(tr, 3 + w, num2(v), S_BORDER);
            else shT.setCell(tr, 3 + w, '-', S_BORDER);
          }
          shT.setCell(tr, 3 + totalW, tr === 4 ? '100%' : '', S_BORDER);
          tr++;
        }
      }

      // 4 Baris Ringkasan Time Schedule (persis Android)
      shT.setCell(tr, 0, '', S_SUBHEAD);
      shT.setCell(tr, 1, 'RENCANA MINGGUAN (%)', S_SUBHEAD);
      shT.setCell(tr, 2, num2(metrics.totalBobotKontrak), S_SUBHEAD);
      for (let w = 0; w < totalW; w++) shT.setCell(tr, 3 + w, num2(metrics.rencanaMingguanKe(w + 1)), S_SUBHEAD);
      shT.setCell(tr, 3 + totalW, 'Mingguan', S_SUBHEAD);
      tr++;

      shT.setCell(tr, 0, '', S_HDR_BLUE);
      shT.setCell(tr, 1, 'RENCANA KOMULATIF MINGGUAN (%)', S_HDR_BLUE);
      shT.setCell(tr, 2, 100.0, S_HDR_BLUE);
      for (let w = 0; w < totalW; w++) shT.setCell(tr, 3 + w, num2(cumPlan[w] || 0), S_HDR_BLUE);
      shT.setCell(tr, 3 + totalW, 'Kurva Plan', S_HDR_BLUE);
      tr++;

      shT.setCell(tr, 0, '', S_SUBHEAD);
      shT.setCell(tr, 1, 'REALISASI KOMULATIF MINGGUAN (%)', S_SUBHEAD);
      shT.setCell(tr, 2, num2(metrics.totalSdMingguIni), S_SUBHEAD);
      for (let w = 0; w < totalW; w++) {
        if (w < cumReal.length) shT.setCell(tr, 3 + w, num2(cumReal[w]), S_SUBHEAD);
        else shT.setCell(tr, 3 + w, '-', S_SUBHEAD);
      }
      shT.setCell(tr, 3 + totalW, 'Kurva Real', S_SUBHEAD);
      tr++;

      shT.setCell(tr, 0, '', S_SUBHEAD);
      shT.setCell(tr, 1, 'MAJU / LAMBAT (+/- %)', S_SUBHEAD);
      shT.setCell(tr, 2, num2(metrics.deviasi), S_SUBHEAD);
      for (let w = 0; w < totalW; w++) {
        if (w < cumReal.length) shT.setCell(tr, 3 + w, num2(cumReal[w] - (cumPlan[w] || 0)), S_SUBHEAD);
        else shT.setCell(tr, 3 + w, '-', S_SUBHEAD);
      }
      shT.setCell(tr, 3 + totalW, 'Deviasi', S_SUBHEAD);

      // Sheet 3: KemajuanFisik (Landscape, 9 kolom, subtotal seksi lengkap — persis Android)
      const shK = wb.addSheet('KemajuanFisik', {
        landscape: true,
        colWidths: [8, 46, 12, 12, 12, 12, 12, 12, 12],
        margins: ANDROID_MARGINS,
        fitToPage: false,
      });
      shK.merge(1, 0, 1, 8, `LAPORAN MINGGUAN KEMAJUAN PEKERJAAN FISIK (MINGGU KE-${reh.minggu || 1})`, S_TITLE);
      shK.setRowHeight(1, 24);
      ['NO', 'ITEM PEKERJAAN', 'VOL LALU', 'BOBOT LALU', 'VOL INI', 'BOBOT INI', 'VOL KUM', 'BOBOT KUM', 'PROG (%)']
        .forEach((h, ci) => shK.setCell(3, ci, h, S_HDR_BLUE));
      shK.setRowHeight(3, 22);

      let kr = 4;
      (reh.sections || []).forEach((sec, si) => {
        const st = metrics.sectionStats[si] || { sdMingguLalu: 0, mingguIni: 0, sdMingguIni: 0 };
        shK.setCell(kr, 0, sec.code || String(si + 1), S_SUBHEAD);
        shK.setCell(kr, 1, sec.title || '', S_SUBHEAD);
        shK.setCell(kr, 2, '', S_SUBHEAD);
        shK.setCell(kr, 3, num2(st.sdMingguLalu), S_SUBHEAD);
        shK.setCell(kr, 4, '', S_SUBHEAD);
        shK.setCell(kr, 5, num2(st.mingguIni), S_SUBHEAD);
        shK.setCell(kr, 6, '', S_SUBHEAD);
        shK.setCell(kr, 7, num2(st.sdMingguIni), S_SUBHEAD);
        shK.setCell(kr, 8, '', S_SUBHEAD);
        kr++;
        for (const sub of (sec.subSections || [])) {
          for (const it of (sub.items || [])) {
            const vL = Number(it.volLalu || 0), vI = Number(it.volIni || 0);
            const bL = Number(it.bobotLalu || 0), bI = Number(it.bobotIni || 0);
            shK.setCell(kr, 0, it.no || '', S_BORDER);
            shK.setCell(kr, 1, it.uraian || '', S_BORDER);
            shK.setCell(kr, 2, num2(vL), S_BORDER);
            shK.setCell(kr, 3, num2(bL), S_BORDER);
            shK.setCell(kr, 4, num2(vI), S_BORDER);
            shK.setCell(kr, 5, num2(bI), S_BORDER);
            shK.setCell(kr, 6, num2(vL + vI), S_BORDER);
            shK.setCell(kr, 7, num2(bL + bI), S_BORDER);
            shK.setCell(kr, 8, num2(it.progressIndividu || 0, 1), S_BORDER);
            kr++;
          }
        }
      });
    }

    // Sheet H1..H7 & D1..D7 (persis Android lib/rehab_xlsx_filler.dart:362-608)
    const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
    const baseLabels = (reh.photoLabels && reh.photoLabels.length)
      ? reh.photoLabels
      : Array.from({ length: 6 }, (_, k) => `Dokumentasi Foto ${k + 1}`);

    for (const i of indices) {
      const day = (reh.days && reh.days[i]) || {};
      const dt = global.SiteApi.addDays(mulai, i);
      const dayName = global.SiteApi.HARI_NAMA[i] || `H${i + 1}`;

      // Hx sheet (Landscape, 8 kolom [18, 12, 28, 14, 14, 22, 6, 44])
      const shH = wb.addSheet(`H${i + 1}`, {
        landscape: true,
        colWidths: [18, 12, 28, 14, 14, 22, 6, 44],
        margins: ANDROID_MARGINS,
        fitToPage: false,
      });

      shH.merge(2, 0, 2, 7, 'LAPORAN HARIAN', S_TITLE);
      shH.setRowHeight(2, 24);

      // Baris 4..9: Header Informasi Kontrak (persis Android)
      shH.setCell(4, 0, 'HARI, TANGGAL :', S_BOLD);
      shH.merge(4, 1, 4, 4, `${dayName}, ${dt.getDate()}-${dt.getMonth() + 1}-${dt.getFullYear()}`, S_NORMAL);
      shH.setCell(4, 5, 'NOMOR KONTRAK :', S_BOLD);
      shH.merge(4, 6, 4, 7, reh.nomorSpk || '', S_NORMAL);

      shH.setCell(5, 0, 'MINGGU KE :', S_BOLD);
      shH.merge(5, 1, 5, 4, `Minggu ke-${reh.minggu || 1} (Bulan ke-${reh.bulan || 1})`, S_NORMAL);
      shH.setCell(5, 5, 'TANGGAL KONTRAK :', S_BOLD);
      shH.merge(5, 6, 5, 7, reh.tanggalSpk || '', S_NORMAL);

      shH.setCell(6, 0, 'NAMA PEKERJAAN :', S_BOLD);
      shH.merge(6, 1, 6, 4, reh.namaPekerjaan || '', S_NORMAL);
      shH.setCell(6, 5, 'NILAI KONTRAK :', S_BOLD);
      shH.merge(6, 6, 6, 7, reh.nilaiKontrak || '', S_NORMAL);

      shH.setCell(7, 0, 'LOKASI :', S_BOLD);
      shH.merge(7, 1, 7, 4, reh.lokasi || '', S_NORMAL);

      shH.setCell(8, 0, 'TAHUN :', S_BOLD);
      shH.merge(8, 1, 8, 4, reh.tahun || '', S_NORMAL);

      shH.setCell(9, 0, 'PELAKSANA :', S_BOLD);
      shH.merge(9, 1, 9, 4, reh.pelaksana || reh.kontraktorPelaksana || '', S_NORMAL);

      // Baris 11: Main Group Headers
      shH.merge(11, 0, 11, 1, 'TENAGA KERJA', S_HDR_BLUE);
      shH.merge(11, 2, 11, 4, 'BAHAN YANG DIGUNAKAN', S_HDR_BLUE);
      shH.setCell(11, 5, 'ALAT YANG DIGUNAKAN', S_HDR_BLUE);
      shH.merge(11, 6, 11, 7, 'URAIAN KEGIATAN', S_HDR_BLUE);
      shH.setRowHeight(11, 20);

      // Baris 12: Subheaders
      ['Keahlian', 'Jumlah', 'Jenis Bahan yang Didatangkan', 'Jumlah Diterima', 'Jumlah Ditolak', 'Nama Peralatan', 'No', 'Uraian Pekerjaan']
        .forEach((lbl, ci) => shH.setCell(12, ci, lbl, S_SUBHEAD));
      shH.setRowHeight(12, 20);

      if (day.isLibur) {
        shH.setCell(13, 0, 'LIBUR / TIDAK ADA PEKERJAAN', S_BORDER);
        for (let c = 1; c < 8; c++) shH.setCell(13, c, '-', S_BORDER);
        shH.setRowHeight(13, 22);
      } else {
        const workers = (day.workers || []).filter((w) => String(w && w.name || '').trim() || Number(w && w.count || 0) !== 0);
        const mats = (day.materials || []).filter((m) => String(m && m.jenis || '').trim() || String(m && m.diterima || '').trim() || String(m && m.satuan || '').trim() || String(m && m.ditolak || '').trim());
        const tools = (day.tools || []).filter((t) => String(t || '').trim());
        const acts = (day.activities || []).filter((a) => String(a || '').trim());

        for (let k = 0; k < MAX_DAILY_ROWS; k++) {
          const r = 13 + k;
          shH.setRowHeight(r, 20.0);
          if (k < workers.length) {
            shH.setCell(r, 0, workers[k].name || '', S_BORDER);
            const cnt = Number(workers[k].count || 0);
            shH.setCell(r, 1, cnt === 0 ? '' : cnt, S_BORDER);
          } else {
            shH.setCell(r, 0, '', S_BORDER);
            shH.setCell(r, 1, '', S_BORDER);
          }

          if (k < mats.length) {
            shH.setCell(r, 2, mats[k].jenis || '', S_BORDER);
            shH.setCell(r, 3, `${mats[k].diterima || ''} ${mats[k].satuan || ''}`.trim(), S_BORDER);
            shH.setCell(r, 4, mats[k].ditolak || '', S_BORDER);
          } else {
            shH.setCell(r, 2, '', S_BORDER);
            shH.setCell(r, 3, '', S_BORDER);
            shH.setCell(r, 4, '', S_BORDER);
          }

          shH.setCell(r, 5, k < tools.length ? tools[k] : '', S_BORDER);

          if (k < acts.length) {
            shH.setCell(r, 6, String(k + 1), S_BORDER);
            shH.setCell(r, 7, acts[k], S_BORDER);
          } else {
            shH.setCell(r, 6, '', S_BORDER);
            shH.setCell(r, 7, '', S_BORDER);
          }
        }

        // Baris 24: Cuaca, Baris 25: Catatan
        const rWeather = 14 + MAX_DAILY_ROWS;
        shH.merge(rWeather, 0, rWeather, 1, 'CUACA', S_SUBHEAD);
        shH.merge(rWeather, 2, rWeather, 7, `Baik: ${day.cuacaBaik || '-'} | Hujan: ${(day.cuacaHujan && String(day.cuacaHujan).trim()) ? day.cuacaHujan : '-'}`, S_BORDER);
        shH.setRowHeight(rWeather, 20);

        shH.merge(rWeather + 1, 0, rWeather + 1, 1, 'CATATAN HAL-HAL PENTING', S_SUBHEAD);
        shH.merge(rWeather + 1, 2, rWeather + 1, 7, (day.catatan && String(day.catatan).trim()) ? day.catatan : '-', S_BORDER);
        shH.setRowHeight(rWeather + 1, 22);

        // Baris 27..36: Tanda Tangan Resmi 2 Pihak (A..D & E..H — persis Android)
        const rSign = rWeather + 3;
        shH.merge(rSign, 0, rSign, 3, 'Disetujui Oleh :', S_NORM_CENTER);
        shH.merge(rSign, 4, rSign, 7, 'Dibuat Oleh :', S_NORM_CENTER);

        shH.merge(rSign + 1, 0, rSign + 1, 3, 'Kontraktor Pelaksana', S_BOLD_CENTER);
        shH.merge(rSign + 1, 4, rSign + 1, 7, 'Konsultan Pengawas', S_BOLD_CENTER);

        shH.merge(rSign + 2, 0, rSign + 2, 3, reh.kontraktorPelaksana || '', S_BOLD_CENTER);
        shH.merge(rSign + 2, 4, rSign + 2, 7, reh.konsultanPengawas || '', S_BOLD_CENTER);

        shH.merge(rSign + 8, 0, rSign + 8, 3, reh.pelaksanaLapangan || '', S_BOLD_CENTER);
        shH.merge(rSign + 8, 4, rSign + 8, 7, reh.pengawasLapangan || '', S_BOLD_CENTER);

        shH.merge(rSign + 9, 0, rSign + 9, 3, 'Pelaksana Lapangan', S_NORM_CENTER);
        shH.merge(rSign + 9, 4, rSign + 9, 7, 'Pengawas Lapangan', S_NORM_CENTER);
      }

      // Dx sheet (Portrait, 8 kolom width 12 — persis Android)
      const shD = wb.addSheet(`D${i + 1}`, {
        landscape: false,
        colWidths: Array(8).fill(12),
        margins: ANDROID_MARGINS,
        fitToPage: false,
      });
      shD.merge(2, 0, 2, 7, 'DOKUMENTASI PEKERJAAN', S_TITLE);
      shD.setRowHeight(2, 24);

      shD.setCell(4, 0, 'KEGIATAN', S_BOLD);
      shD.setCell(4, 1, ':', S_BOLD);
      shD.merge(4, 2, 4, 7, reh.kegiatanDokumentasi || reh.namaPekerjaan || '', S_NORMAL);

      shD.setCell(5, 0, 'LOKASI', S_BOLD);
      shD.setCell(5, 1, ':', S_BOLD);
      shD.merge(5, 2, 5, 7, reh.lokasi || '', S_NORMAL);

      shD.setCell(6, 0, 'PROGRES (%)', S_BOLD);
      shD.setCell(6, 1, ':', S_BOLD);
      shD.merge(6, 2, 6, 7, `${fmtNum(metrics.totalSdMingguIni)}%`, S_NORMAL);

      for (let s = 0; s < baseLabels.length; s++) {
        const isRight = s % 2 === 1;
        const rowIdx = 8 + Math.floor(s / 2) * 16;
        const label = baseLabels[s] || `Dokumentasi Foto ${s + 1}`;
        if (isRight) {
          shD.merge(rowIdx, 4, rowIdx, 7, label, S_SUBHEAD);
        } else {
          shD.merge(rowIdx, 0, rowIdx, 3, label, S_SUBHEAD);
        }
        shD.setRowHeight(rowIdx, 20);
        const slotId = `rehab_H${i + 1}_${s + 1}`;
        const src = resolvePhoto(slotId);
        if (src) {
          shD.addImage(isRight ? 4 : 0, rowIdx + 1, isRight ? 8 : 4, rowIdx + 15, src, {
            lockAspect: true,
            name: slotId,
          });
        }
      }
    }
    return wb.buildBlob();
  }

  /* ====== Nama File Persis Android (lib/store.dart:4037-4227) ====== */
  function rehabFilename(reh, { mode = 'weekly', dayIndex = null, stagePct = 0 }) {
    const { HARI_NAMA, mondayOf, addDays } = global.SiteApi;
    const mulai = mondayOf((reh && reh.mulai) || new Date());
    const dIdx = dayIndex != null ? dayIndex : 0;
    const dt = addDays(mulai, dIdx);
    const hari = String(HARI_NAMA[dIdx] || 'senin').toLowerCase();
    const dd = String(dt.getDate()).padStart(2, '0');
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const yyyy = dt.getFullYear();
    const clean = (s) => String(s).replace(/[^\w%\-. ]+/g, '_').replace(/\s+/g, '_');

    if (mode === '0_50_100') return clean(`0_50_100-Pengawas_${hari}_${dd}_${mm}_${yyyy}`);
    if (mode === 'stage') return clean(`${Math.trunc(Number(stagePct))}%-Pengawas_${hari}_${dd}_${mm}_${yyyy}`);
    if (dayIndex != null) return clean(`rehabilitasi_harian_${hari}_${dd}_${mm}_${yyyy}`);
    return clean(`rehabilitasi_harian_minggu_${reh.minggu || 1}_lengkap_${dd}_${mm}_${yyyy}`);
  }

  async function buildRehabPdfCanvases(reh, { mode = 'weekly', dayIndex = null, stagePct = 0, resolvePhoto, scaleFactor = 1.0, vectorDoc = null }) {
    const metrics = global.SiteApi.calcRehabMetrics(reh);
    const dIdx = dayIndex != null ? Math.max(0, Math.min(6, Number(dayIndex))) : 0;

    if (mode === '0_50_100') {
      return buildProgress050100Canvases(reh, resolvePhoto, scaleFactor, dIdx, vectorDoc);
    }
    if (mode === 'stage') {
      const pct = Math.trunc(Number(stagePct));
      const labels = resolveStageLabels(reh, pct);
      const slots = labels.map((lbl, idx) => ({
        label: lbl,
        slotId: `rehab_${pct}pct_${idx + 1}`,
        fallbackId: `rehab_H${dIdx + 1}_${idx + 1}`,
      }));
      return buildPortraitPhotoPages(reh, {
        title: `DOKUMENTASI PEKERJAAN - PROGRES ${pct}%`,
        progressPctText: `${pct}.00%`,
        slots,
        resolvePhoto,
        scaleFactor,
        isStage: true,
        vectorDoc,
      });
    }

    const canvases = [];
    if (dayIndex == null) {
      canvases.push(buildCoverCanvas(reh, scaleFactor, vectorDoc));
      canvases.push(buildRekapCanvas(reh, metrics, scaleFactor, vectorDoc));
      canvases.push(buildKurvaSCanvas(reh, metrics, scaleFactor, vectorDoc));
      canvases.push(...buildKemajuanCanvases(reh, metrics, scaleFactor, vectorDoc));
    }
    const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
    const baseLabels = (reh.photoLabels && reh.photoLabels.length) ? reh.photoLabels : Array.from({ length: 6 }, (_, k) => `Dokumentasi Foto ${k + 1}`);
    for (const i of indices) {
      canvases.push(buildDailyCanvas(reh, i, scaleFactor, vectorDoc));
      const slots = baseLabels.map((lbl, idx) => ({ label: lbl, slotId: `rehab_H${i + 1}_${idx + 1}` }));
      const docPages = await buildPortraitPhotoPages(reh, {
        title: 'DOKUMENTASI PEKERJAAN',
        progressPctText: `${fmtNum(metrics.totalSdMingguIni)}%`,
        slots,
        resolvePhoto,
        scaleFactor,
        isStage: false,
        vectorDoc,
      });
      canvases.push(...docPages);
    }
    return canvases;
  }

  /** Bangun Blob True Vector PDF 1.4 Rehabilitasi (semua teks/tabel/Kurva S vektor + foto HD langsung) — PRD G7 */
  async function buildRehabPdfVectorBlob(reh, { mode = 'weekly', dayIndex = null, stagePct = 0, resolvePhoto, quality = 0.94, scaleFactor = 1.0, maxBytes = null }) {
    const vectorDoc = new global.SitePdfVector.PdfVectorDocument();
    await buildRehabPdfCanvases(reh, { mode, dayIndex, stagePct, resolvePhoto, scaleFactor, vectorDoc });
    const blob = vectorDoc.buildBlob({ quality, scaleFactor, maxBytes });
    return { blob, pageCount: vectorDoc.pages.length };
  }

  /** Render HTML cetak langsung dari kanvas halaman (100% persis PDF, otomatis hormati Landscape & Portrait!) */
  function buildPrintHtmlFromCanvases(canvases) {
    return canvases.map((c, idx) => {
      const isLand = c.width > c.height;
      const src = c.toDataURL('image/jpeg', 0.90);
      return `<div class="canvas-print-page ${isLand ? 'is-land' : 'is-port'}${idx > 0 ? ' page-break' : ''}"><img src="${src}" alt="Halaman ${idx + 1}" /></div>`;
    }).join('');
  }

  /** Grafik Kurva S SVG interaktif untuk Pratinjau Laporan & Tab Bobot Rehabilitasi */
  function buildKurvaSSvgHtml(reh, { width = 560, height = 220 } = {}) {
    const m = global.SiteApi.calcRehabMetrics(reh);
    const totalW = Math.max(1, m.totalW);
    const padL = 38, padR = 14, padT = 14, padB = 28;
    const cw = width - padL - padR;
    const ch = height - padT - padB;
    const xOf = (i) => padL + (i / totalW) * cw;
    const yOf = (pct) => padT + ch * (1 - Math.max(0, Math.min(100, pct)) / 100);

    const gridLines = [0, 25, 50, 75, 100].map((pct) => {
      const y = yOf(pct);
      return `<line x1="${padL}" y1="${y}" x2="${padL + cw}" y2="${y}" stroke="#E2E8F0" stroke-width="1"/>
        <text x="${padL - 5}" y="${y + 3}" text-anchor="end" font-size="10" fill="#64748B">${pct}%</text>`;
    }).join('');

    const xTicks = Array.from({ length: totalW }, (_, i) => {
      const x = xOf(i + 1);
      return `<line x1="${x}" y1="${padT}" x2="${x}" y2="${padT + ch}" stroke="#F1F5F9" stroke-width="1"/>
        <text x="${x}" y="${padT + ch + 14}" text-anchor="middle" font-size="9.5" fill="#475569">M${i + 1}</text>`;
    }).join('');

    const polyPoints = (series) => {
      const pts = [`${xOf(0).toFixed(1)},${yOf(0).toFixed(1)}`];
      series.forEach((v, i) => pts.push(`${xOf(i + 1).toFixed(1)},${yOf(v).toFixed(1)}`));
      return pts.join(' ');
    };
    const dots = (series, color) => series.map((v, i) =>
      `<circle cx="${xOf(i + 1).toFixed(1)}" cy="${yOf(v).toFixed(1)}" r="3.4" fill="${color}" stroke="#fff" stroke-width="1.2"/>`
    ).join('');

    return `
      <div class="kurva-s-wrap">
        <svg viewBox="0 0 ${width} ${height}" width="100%" style="display:block;max-height:240px" xmlns="http://www.w3.org/2000/svg">
          <rect x="0" y="0" width="${width}" height="${height}" fill="#FFFFFF" rx="10"/>
          ${gridLines}
          ${xTicks}
          <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + ch}" stroke="#94A3B8" stroke-width="1.2"/>
          <line x1="${padL}" y1="${padT + ch}" x2="${padL + cw}" y2="${padT + ch}" stroke="#94A3B8" stroke-width="1.2"/>
          <polyline fill="none" stroke="#0B3C7D" stroke-width="2.4" points="${polyPoints(m.planSeries)}"/>
          ${dots(m.planSeries, '#0B3C7D')}
          <polyline fill="none" stroke="#E65100" stroke-width="2.6" points="${polyPoints(m.realSeries)}"/>
          ${dots(m.realSeries, '#E65100')}
        </svg>
        <div class="row-wrap" style="justify-content:center;font-size:11.5px;margin-top:6px">
          <span style="display:inline-flex;align-items:center;gap:5px"><span style="width:14px;height:3px;background:#0B3C7D;display:inline-block"></span> Rencana (${fmtNum(m.rencanaActive)}%)</span>
          <span style="display:inline-flex;align-items:center;gap:5px"><span style="width:14px;height:3px;background:#E65100;display:inline-block"></span> Realisasi (${fmtNum(m.totalSdMingguIni)}%)</span>
          <span class="badge ${m.deviasi >= 0 ? 'badge-ok' : 'badge-err'}">Deviasi ${m.deviasi >= 0 ? '+' : ''}${fmtNum(m.deviasi)}%</span>
        </div>
      </div>`;
  }

  global.SiteRehabExport = {
    rehabFilename,
    buildRehabPdfCanvases,
    buildRehabPdfVectorBlob,
    buildRehabXlsxBlob,
    buildPrintHtmlFromCanvases,
    buildKurvaSSvgHtml,
  };
})(window);
