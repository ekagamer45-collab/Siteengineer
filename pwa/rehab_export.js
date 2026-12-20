/* Modul Ekspor Rehabilitasi 100% Selaras Android (lib/rehab_pdf_filler.dart & lib/rehab_xlsx_filler.dart):
   Cover (Landscape), Rekapitulasi (Portrait + 3 TTD), Time Schedule & Kurva S (Landscape + Grafik Canvas),
   Kemajuan Fisik (Landscape 16/hal + 2 TTD), Laporan Harian (Landscape 4-kolom + 2 TTD),
   Dokumentasi Harian (Portrait 2x3), Progres Satuan 0%/50%/100% (Portrait 2x3), Gabungan 0_50_100-Pengawas (Landscape 3x2),
   + Workbook .xlsx Multi-Sheet Asli dengan Foto JPEG Tertanam */
(function (global) {
  'use strict';

  const PT_P_W = 595.28, PT_P_H = 841.89;
  const PT_L_W = 841.89, PT_L_H = 595.28;
  const FONT = '"Times New Roman", Times, Georgia, serif';
  const BULAN = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];

  function safe(input) {
    return String(input ?? '')
      .replace(/–/g, '-')
      .replace(/—/g, '-')
      .replace(/…/g, '...')
      .replace(/•/g, '-')
      .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtDateLong(d) {
    const dt = d instanceof Date ? d : global.SiteApi.parseLocalDate(d);
    return `${dt.getDate()} ${BULAN[dt.getMonth()]} ${dt.getFullYear()}`;
  }

  function fmtNum(v, dec = 2) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '0.00';
    return n.toFixed(dec);
  }

  function setFont(ctx, pt, bold = false) {
    ctx.font = `${bold ? '700' : '400'} ${pt}px ${FONT}`;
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

  function createPage(landscape = false, scaleFactor = 1.0) {
    const ptW = landscape ? PT_L_W : PT_P_W;
    const ptH = landscape ? PT_L_H : PT_P_H;
    const dpiScale = (1240 / PT_P_W) * Math.max(0.55, Math.min(1.15, Number(scaleFactor) || 1.0));
    const c = document.createElement('canvas');
    c.width = Math.round(ptW * dpiScale);
    c.height = Math.round(ptH * dpiScale);
    const ctx = c.getContext('2d');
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

  function drawTable(ctx, x, startY, width, colSpecs, rows, { borderW = 0.6 } = {}) {
    const colW = resolveWidths(width, colSpecs);
    let y = startY;
    for (const row of rows) {
      const cells = row.cells.map((c, ci) => {
        const fs = c.fontSize != null ? c.fontSize : 7.2;
        const bold = Boolean(c.bold);
        const padX = c.padX != null ? c.padX : 3;
        const padY = c.padY != null ? c.padY : 3;
        const lh = fs * 1.16;
        setFont(ctx, fs, bold);
        const lines = wrapLines(ctx, c.text || '', colW[ci] - padX * 2);
        return { ...c, fs, bold, padX, padY, lh, lines, needed: padY * 2 + lines.length * lh };
      });
      const rh = Math.max(row.minHeight || 15, ...cells.map((c) => c.needed));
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

  function drawUnderlinedText(ctx, text, cx, y, fs = 8, bold = true) {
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
    ctx.moveTo(cx - w / 2, y + fs * 1.06);
    ctx.lineTo(cx + w / 2, y + fs * 1.06);
    ctx.stroke();
  }

  /* ====== 1. Cover Page (A4 Landscape) ====== */
  function buildCoverCanvas(reh, scaleFactor) {
    const pg = createPage(true, scaleFactor);
    const ctx = pg.ctx;
    const M = 20;
    const W = pg.w - M * 2;
    const H = pg.h - M * 2;
    const mulai = global.SiteApi.mondayOf(reh.mulai);
    const akhir = global.SiteApi.addDays(mulai, 6);

    ctx.strokeStyle = '#1E3A5F';
    ctx.lineWidth = 2.0;
    ctx.strokeRect(M, M, W, H);

    // Banner #1E3A5F
    const banX = M + 16, banY = M + 16, banW = W - 32;
    const instLines = safe(reh.instansi || 'PEMERINTAH DAERAH').toUpperCase().split(/\r?\n/).filter(Boolean);
    const banH = 26 + instLines.length * 18 + 26;
    ctx.fillStyle = '#1E3A5F';
    ctx.fillRect(banX, banY, banW, banH);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    let y = banY + 14;
    setFont(ctx, 14, true);
    for (const ln of instLines) {
      ctx.fillText(ln, pg.w / 2, y);
      y += 18;
    }
    y += 4;
    setFont(ctx, 11.5, true);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText('LAPORAN MINGGUAN & HARIAN PELAKSANAAN PEKERJAAN', pg.w / 2, y);

    // Badge Minggu Ke-X (Bulan Ke-Y)
    y = banY + banH + 22;
    const badgeTxt = `MINGGU KE - ${reh.minggu || 1}   (BULAN KE - ${reh.bulan || 1})`;
    setFont(ctx, 13, true);
    const bw = Math.max(290, ctx.measureText(badgeTxt).width + 44);
    ctx.fillStyle = '#D9E1F2';
    ctx.fillRect((pg.w - bw) / 2, y, bw, 28);
    ctx.strokeStyle = '#1E3A5F';
    ctx.lineWidth = 1.2;
    ctx.strokeRect((pg.w - bw) / 2, y, bw, 28);
    ctx.fillStyle = '#1E3A5F';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeTxt, pg.w / 2, y + 14);

    y += 38;
    setFont(ctx, 10, true);
    ctx.fillStyle = '#334155';
    ctx.textBaseline = 'top';
    ctx.fillText(`Periode: ${fmtDateLong(mulai)} s/d ${fmtDateLong(akhir)}`, pg.w / 2, y);

    // Kotak Info SPK 7 baris (#F9FAFC)
    y += 24;
    const boxX = M + 42, boxW = W - 84;
    const spkRows = [
      ['NAMA PEKERJAAN', reh.namaPekerjaan || '-'],
      ['LOKASI', reh.lokasi || '-'],
      ['TAHUN ANGGARAN', reh.tahun || '2026'],
      ['NOMOR SPK', reh.nomorSpk || '-'],
      ['TANGGAL SPK', reh.tanggalSpk || '-'],
      ['NILAI KONTRAK', reh.nilaiKontrak || '-'],
      ['WAKTU PELAKSANAAN', reh.waktuPelaksanaan || '-'],
    ];
    y = drawTable(ctx, boxX, y, boxW, [{ fixed: 145 }, { fixed: 14 }, { flex: 1 }], spkRows.map(([k, v]) => ({
      bg: '#F9FAFC',
      minHeight: 22,
      cells: [
        { text: k, bold: true, fontSize: 9, padX: 8 },
        { text: ':', bold: true, fontSize: 9, align: 'center', padX: 2 },
        { text: v, fontSize: 9, padX: 8 },
      ],
    })), { borderW: 0.7 });

    // 2 Kotak Bawah: Konsultan Pengawas & Kontraktor Pelaksana
    const botY = Math.min(pg.h - M - 88, y + 26);
    const halfW = (boxW - 20) / 2;
    const drawPartyBox = (bx, heading, orgName, dirName) => {
      ctx.fillStyle = '#F9FAFC';
      ctx.fillRect(bx, botY, halfW, 70);
      ctx.strokeStyle = '#1E3A5F';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(bx, botY, halfW, 70);
      ctx.fillStyle = '#1E3A5F';
      ctx.fillRect(bx, botY, halfW, 20);
      ctx.fillStyle = '#FFFFFF';
      setFont(ctx, 8.5, true);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(heading, bx + halfW / 2, botY + 10);
      ctx.fillStyle = '#000000';
      setFont(ctx, 10, true);
      drawClippedLine(ctx, orgName || '-', bx + 8, botY + 38, halfW - 16, 'center');
      setFont(ctx, 8.5, false);
      ctx.fillStyle = '#334155';
      drawClippedLine(ctx, dirName ? `Direktur: ${dirName}` : '', bx + 8, botY + 56, halfW - 16, 'center');
    };
    drawPartyBox(boxX, 'KONSULTAN PENGAWAS', reh.konsultanPengawas || reh.pelaksana, reh.pengawasDirektur);
    drawPartyBox(boxX + halfW + 20, 'KONTRAKTOR PELAKSANA', reh.kontraktorPelaksana, reh.pelaksanaDirektur);
    return pg.canvas;
  }

  /* ====== 2. Rekapitulasi Kemajuan Pekerjaan (A4 Portrait + 3-Col TTD) ====== */
  function buildRekapCanvas(reh, metrics, scaleFactor) {
    const pg = createPage(false, scaleFactor);
    const ctx = pg.ctx;
    const M = 20;
    const W = pg.w - M * 2;
    const mulai = global.SiteApi.mondayOf(reh.mulai);
    const akhir = global.SiteApi.addDays(mulai, 6);

    let y = M;
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    setFont(ctx, 12, true);
    ctx.fillText(`REKAPITULASI KEMAJUAN PEKERJAAN (MINGGU KE-${reh.minggu || 1})`, pg.w / 2, y);
    y += 16;
    setFont(ctx, 7.8, true);
    const subLines = wrapLines(ctx, safe(`${reh.namaPekerjaan || ''} - ${reh.lokasi || ''} | NO. SPK: ${reh.nomorSpk || '-'}`), W).slice(0, 2);
    for (const ln of subLines) {
      ctx.fillText(ln, pg.w / 2, y);
      y += 10.5;
    }
    y += 2;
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
          { text: 'BOBOT (%)', bold: true, align: 'center', fontSize: 7 },
          { text: 'S/D MINGGU LALU (%)', bold: true, align: 'center', fontSize: 6.8 },
          { text: 'MINGGU INI (%)', bold: true, align: 'center', fontSize: 6.8 },
          { text: 'S/D MINGGU INI (%)', bold: true, align: 'center', fontSize: 6.8 },
          { text: 'KETERANGAN', bold: true, align: 'center', fontSize: 7 },
        ],
      },
    ];

    (reh.sections || []).forEach((sec, si) => {
      const st = metrics.sectionStats[si] || { bobotTotal: 0, sdMingguLalu: 0, mingguIni: 0, sdMingguIni: 0 };
      const status = st.bobotTotal > 0 && st.sdMingguIni >= st.bobotTotal - 0.01
        ? 'Selesai 100%'
        : (st.sdMingguIni > 0 ? 'Berjalan' : 'Belum Mulai');
      rows.push({
        bg: '#F2F4F8',
        minHeight: 17,
        cells: [
          { text: sec.code || String(si + 1), bold: true, align: 'center', fontSize: 7.5 },
          { text: sec.title || '', bold: true, fontSize: 7.5 },
          { text: fmtNum(st.bobotTotal), bold: true, align: 'right', fontSize: 7.5 },
          { text: fmtNum(st.sdMingguLalu), bold: true, align: 'right', fontSize: 7.5 },
          { text: fmtNum(st.mingguIni), bold: true, align: 'right', fontSize: 7.5 },
          { text: fmtNum(st.sdMingguIni), bold: true, align: 'right', fontSize: 7.5 },
          { text: status, bold: true, align: 'center', fontSize: 7 },
        ],
      });
      const subs = sec.subSections || [];
      for (const sub of subs) {
        if (subs.length === 1 && String(sub.title || '').trim().toLowerCase() === String(sec.title || '').trim().toLowerCase()) continue;
        const items = sub.items || [];
        const subBobot = Number(sub.bobotRencana || 0) || items.reduce((a, b) => a + Number(b.bobotKontrak || 0), 0);
        const subLalu = items.reduce((a, b) => a + Number(b.bobotLalu || 0), 0);
        const subIni = items.reduce((a, b) => a + Number(b.bobotIni || 0), 0);
        const subSd = subLalu + subIni;
        const subStat = subBobot > 0 && subSd >= subBobot - 0.01 ? 'Selesai 100%' : (subSd > 0 ? 'Berjalan' : 'Belum Mulai');
        rows.push({
          minHeight: 15,
          cells: [
            { text: sub.code || '-', align: 'center', fontSize: 7.2 },
            { text: sub.title || '', fontSize: 7.2, padX: 6 },
            { text: fmtNum(subBobot), align: 'right', fontSize: 7.2 },
            { text: fmtNum(subLalu), align: 'right', fontSize: 7.2 },
            { text: fmtNum(subIni), align: 'right', fontSize: 7.2 },
            { text: fmtNum(subSd), align: 'right', fontSize: 7.2 },
            { text: subStat, align: 'center', fontSize: 6.8 },
          ],
        });
      }
    });

    rows.push({
      bg: '#D9E1F2',
      minHeight: 19,
      cells: [
        { text: '', bold: true },
        { text: 'JUMLAH TOTAL BOBOT KEMAJUAN FISIK', bold: true, fontSize: 7.5 },
        { text: fmtNum(metrics.totalBobotKontrak), bold: true, align: 'right', fontSize: 7.5 },
        { text: fmtNum(metrics.totalSdMingguLalu), bold: true, align: 'right', fontSize: 7.5 },
        { text: fmtNum(metrics.totalMingguIni), bold: true, align: 'right', fontSize: 7.5 },
        { text: fmtNum(metrics.totalSdMingguIni), bold: true, align: 'right', fontSize: 7.5 },
        { text: '', bold: true },
      ],
    });

    y = drawTable(ctx, M, y, W, [
      { fixed: 28 }, { flex: 1 }, { fixed: 56 }, { fixed: 64 }, { fixed: 58 }, { fixed: 64 }, { fixed: 66 },
    ], rows);

    // 3-row Summary Box (Prestasi, Rencana, Deviasi)
    y += 12;
    const devPos = metrics.deviasi >= 0;
    y = drawTable(ctx, M, y, W, [{ flex: 1 }, { fixed: 90 }], [
      { bg: '#F9FAFC', minHeight: 18, cells: [{ text: 'PRESTASI FISIK YANG DICAPAI', bold: true, fontSize: 8 }, { text: `${fmtNum(metrics.totalSdMingguIni)} %`, bold: true, align: 'right', fontSize: 8 }] },
      { bg: '#F9FAFC', minHeight: 18, cells: [{ text: 'RENCANA FISIK MENURUT TIME SCHEDULE', bold: true, fontSize: 8 }, { text: `${fmtNum(metrics.rencanaActive)} %`, bold: true, align: 'right', fontSize: 8 }] },
      { bg: '#F9FAFC', minHeight: 18, cells: [{ text: 'DEVIASI (MAJU / LAMBAT)', bold: true, fontSize: 8 }, { text: `${devPos ? '+' : ''}${fmtNum(metrics.deviasi)} %`, bold: true, align: 'right', fontSize: 8, color: devPos ? '#1565C0' : '#C62828' }] },
    ]);

    // 3-Column Signatures (PPK | Konsultan Pengawas | Kontraktor Pelaksana)
    const sigY = Math.min(pg.h - M - 110, y + 30);
    const colW = W / 3;
    const drawCol = (idx, top1, top2, org, name, sub) => {
      const cx = M + colW * (idx + 0.5);
      let sy = sigY;
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      setFont(ctx, 7.5, false);
      if (top1) { ctx.fillText(safe(top1), cx, sy); sy += 10; }
      setFont(ctx, 7.5, true);
      if (top2) {
        for (const ln of wrapLines(ctx, top2, colW - 12).slice(0, 2)) { ctx.fillText(ln, cx, sy); sy += 9.5; }
      }
      if (org) {
        setFont(ctx, 7.2, false);
        for (const ln of wrapLines(ctx, org, colW - 12).slice(0, 2)) { ctx.fillText(ln, cx, sy); sy += 9; }
      }
      const nameY = sigY + 78;
      drawUnderlinedText(ctx, name || '( ........................ )', cx, nameY, 7.8, true);
      if (sub) {
        setFont(ctx, 7, false);
        ctx.fillText(safe(sub), cx, nameY + 11);
      }
    };
    drawCol(0, 'Mengetahui / Menyetujui,', reh.ppkJabatan || 'Pejabat Pembuat Komitmen (PPK)', '', reh.ppkNama, reh.ppkNip ? `NIP. ${reh.ppkNip}` : '');
    drawCol(1, 'Diperiksa Oleh,', 'Konsultan Pengawas', reh.konsultanPengawas, reh.pengawasDirektur, '');
    drawCol(2, `${reh.lokasi || ''}, ${fmtDateLong(akhir)}`, 'Dibuat Oleh, Kontraktor Pelaksana', reh.kontraktorPelaksana, reh.pelaksanaDirektur, '');
    return pg.canvas;
  }

  /* ====== 3. Time Schedule & Kurva S (A4 Landscape + Canvas Kurva S Overlay) ====== */
  function buildKurvaSCanvas(reh, metrics, scaleFactor) {
    const pg = createPage(true, scaleFactor);
    const ctx = pg.ctx;
    const M = 18;
    const W = pg.w - M * 2;
    const totalW = Math.min(20, Math.max(1, metrics.totalW));

    let y = M;
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    setFont(ctx, 11.5, true);
    ctx.fillText('TIME SCHEDULE DAN KURVA S KEMAJUAN PEKERJAAN', M, y);
    ctx.textAlign = 'right';
    setFont(ctx, 8.5, true);
    ctx.fillStyle = '#1E3A5F';
    ctx.fillText(`MINGGU KE-${reh.minggu || 1} / ${totalW}`, pg.w - M, y + 2);
    y += 15;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#334155';
    setFont(ctx, 7.5, false);
    ctx.fillText(safe(`${reh.namaPekerjaan || ''} • ${reh.lokasi || ''} • SPK: ${reh.nomorSpk || '-'}`).slice(0, 140), M, y);
    y += 13;

    const noW = 24, uraianW = 190, bobotW = 42, ketW = 36;
    const wkAreaW = W - noW - uraianW - bobotW - ketW;
    const wkColW = wkAreaW / totalW;
    const specs = [
      { fixed: noW }, { fixed: uraianW }, { fixed: bobotW },
      ...Array.from({ length: totalW }, () => ({ fixed: wkColW })),
      { fixed: ketW },
    ];

    const headerCells = [
      { text: 'NO', bold: true, align: 'center', fontSize: 6.8 },
      { text: 'URAIAN PEKERJAAN', bold: true, align: 'center', fontSize: 6.8 },
      { text: 'BOBOT (%)', bold: true, align: 'center', fontSize: 6.5 },
      ...Array.from({ length: totalW }, (_, wi) => ({ text: `M${wi + 1}`, bold: true, align: 'center', fontSize: 6.4 })),
      { text: 'KET.', bold: true, align: 'center', fontSize: 6.5 },
    ];

    const bodyRows = [];
    (reh.sections || []).forEach((sec, si) => {
      const subs = sec.subSections || [];
      if (!subs.length) return;
      for (const sub of subs) {
        const subBobot = Number(sub.bobotRencana || 0) || (sub.items || []).reduce((a, b) => a + Number(b.bobotKontrak || 0), 0);
        const wp = Array.isArray(sub.weeklyPlan) ? sub.weeklyPlan : [];
        bodyRows.push({
          minHeight: 17,
          cells: [
            { text: sub.code ? `${sec.code}.${sub.code}` : (sec.code || String(si + 1)), align: 'center', fontSize: 6.6 },
            { text: sub.title || sec.title || '', fontSize: 6.6 },
            { text: fmtNum(subBobot), align: 'right', fontSize: 6.6 },
            ...Array.from({ length: totalW }, (_, wi) => {
              const v = Number(wp[wi] || 0);
              return { text: v > 0 ? fmtNum(v, 1) : '', align: 'center', fontSize: 6, bg: v > 0 ? '#FFF9C4' : null };
            }),
            { text: '', align: 'center', fontSize: 6 },
          ],
        });
      }
    });
    // Minimal 6 baris body agar grafik Kurva S punya tinggi cukup jelas
    while (bodyRows.length < 6) {
      bodyRows.push({
        minHeight: 20,
        cells: Array.from({ length: 4 + totalW }, () => ({ text: '', fontSize: 6 })),
      });
    }

    const headBottomY = drawTable(ctx, M, y, W, specs, [{ bg: '#D9E1F2', minHeight: 19, cells: headerCells }]);
    const bodyBottomY = drawTable(ctx, M, headBottomY, W, specs, bodyRows);

    // Overlay Grafik Kurva S langsung di atas kolom M1..M_total (persis lib/rehab_pdf_filler.dart:659-709)
    const chartX = M + noW + uraianW + bobotW;
    const chartY = headBottomY;
    const chartW = wkAreaW;
    const chartH = bodyBottomY - headBottomY;
    if (chartH > 20 && chartW > 20) {
      ctx.save();
      // Garis panduan horizontal 25%, 50%, 75% + label skala di kolom KET.
      const guides = [100, 75, 50, 25, 0];
      for (const pct of guides) {
        const gy = chartY + chartH * (1 - pct / 100);
        if (pct > 0 && pct < 100) {
          ctx.strokeStyle = '#B0BEC5';
          ctx.lineWidth = 0.6;
          ctx.setLineDash([3, 2]);
          ctx.beginPath();
          ctx.moveTo(chartX, gy);
          ctx.lineTo(chartX + chartW, gy);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.fillStyle = '#475569';
        setFont(ctx, 5.8, false);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${pct}%`, chartX + chartW + ketW / 2, Math.max(chartY + 5, Math.min(bodyBottomY - 5, gy)));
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
        for (let i = 1; i < pts.length; i++) {
          ctx.beginPath();
          ctx.arc(pts[i].x, pts[i].y, 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      drawCurve(metrics.planSeries, '#0D47A1', 1.8);
      drawCurve(metrics.realSeries, '#D32F2F', 2.1);
      ctx.restore();
    }

    // 4 Baris Ringkasan Bawah
    const planWk = Array.from({ length: totalW }, (_, wi) => metrics.rencanaMingguanKe(wi + 1));
    const planCum = metrics.planSeries.slice(0, totalW);
    const realCum = metrics.realSeries.slice(0, totalW);
    const summaryRows = [
      {
        bg: '#F2F4F8',
        minHeight: 16,
        cells: [
          { text: '', fontSize: 6.2 }, { text: 'RENCANA MINGGUAN (%)', bold: true, fontSize: 6.5 },
          { text: fmtNum(metrics.totalBobotKontrak), bold: true, align: 'right', fontSize: 6.5 },
          ...planWk.map((v) => ({ text: fmtNum(v, 1), align: 'center', fontSize: 6 })),
          { text: '', fontSize: 6 },
        ],
      },
      {
        bg: '#D9E1F2',
        minHeight: 16,
        cells: [
          { text: '', fontSize: 6.2 }, { text: 'RENCANA KOMULATIF MINGGUAN (%)', bold: true, fontSize: 6.5 },
          { text: fmtNum(metrics.rencanaActive), bold: true, align: 'right', fontSize: 6.5 },
          ...planCum.map((v) => ({ text: fmtNum(v, 1), bold: true, align: 'center', fontSize: 6, color: '#0D47A1' })),
          { text: 'Biru', bold: true, align: 'center', fontSize: 6, color: '#0D47A1' },
        ],
      },
      {
        bg: '#FFF3E0',
        minHeight: 16,
        cells: [
          { text: '', fontSize: 6.2 }, { text: 'REALISASI KOMULATIF MINGGUAN (%)', bold: true, fontSize: 6.5 },
          { text: fmtNum(metrics.totalSdMingguIni), bold: true, align: 'right', fontSize: 6.5 },
          ...Array.from({ length: totalW }, (_, wi) => ({
            text: wi < realCum.length ? fmtNum(realCum[wi], 1) : '',
            bold: true,
            align: 'center',
            fontSize: 6,
            color: '#D32F2F',
          })),
          { text: 'Merah', bold: true, align: 'center', fontSize: 6, color: '#D32F2F' },
        ],
      },
      {
        bg: '#F9FAFC',
        minHeight: 16,
        cells: [
          { text: '', fontSize: 6.2 }, { text: 'MAJU / LAMBAT (+/- %)', bold: true, fontSize: 6.5 },
          { text: `${metrics.deviasi >= 0 ? '+' : ''}${fmtNum(metrics.deviasi)}`, bold: true, align: 'right', fontSize: 6.5, color: metrics.deviasi >= 0 ? '#1565C0' : '#C62828' },
          ...Array.from({ length: totalW }, (_, wi) => {
            if (wi >= realCum.length) return { text: '', fontSize: 6 };
            const dv = realCum[wi] - (planCum[wi] || 0);
            return { text: `${dv >= 0 ? '+' : ''}${fmtNum(dv, 1)}`, bold: true, align: 'center', fontSize: 5.8, color: dv >= 0 ? '#1565C0' : '#C62828' };
          }),
          { text: 'Deviasi', align: 'center', fontSize: 6 },
        ],
      },
    ];
    const sumBottomY = drawTable(ctx, M, bodyBottomY, W, specs, summaryRows);

    // Legenda Bawah
    const legY = sumBottomY + 8;
    ctx.fillStyle = '#0D47A1';
    ctx.fillRect(M, legY + 2, 16, 3);
    setFont(ctx, 7.2, true);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('Garis Biru: Kurva S Rencana Komulatif', M + 22, legY);
    ctx.fillStyle = '#D32F2F';
    ctx.fillRect(M + 205, legY + 2, 16, 3);
    ctx.fillText('Garis Merah: Kurva S Realisasi Komulatif', M + 227, legY);
    return pg.canvas;
  }

  /* ====== 4. Kemajuan Pekerjaan Fisik (A4 Landscape, 16 baris/hal + 2-Col TTD) ====== */
  function buildKemajuanCanvases(reh, metrics, scaleFactor) {
    const flatRows = [];
    (reh.sections || []).forEach((sec, si) => {
      flatRows.push({ isHeader: true, code: sec.code || String(si + 1), title: sec.title || '' });
      for (const sub of (sec.subSections || [])) {
        for (const it of (sub.items || [])) {
          flatRows.push({ isHeader: false, item: it });
        }
      }
    });
    if (!flatRows.length) flatRows.push({ isHeader: true, code: 'I', title: 'BELUM ADA ITEM PEKERJAAN' });

    const PER_PAGE = 16;
    const totalPages = Math.ceil(flatRows.length / PER_PAGE);
    const out = [];
    for (let p = 0; p < totalPages; p++) {
      const pg = createPage(true, scaleFactor);
      const ctx = pg.ctx;
      const M = 18;
      const W = pg.w - M * 2;
      let y = M;
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      setFont(ctx, 11.5, true);
      ctx.fillText(`LAPORAN MINGGUAN KEMAJUAN PEKERJAAN FISIK (MINGGU KE-${reh.minggu || 1})${totalPages > 1 ? ` — HAL. ${p + 1}/${totalPages}` : ''}`, pg.w / 2, y);
      y += 15;
      setFont(ctx, 7.8, false);
      ctx.fillText(safe(`${reh.namaPekerjaan || ''} • ${reh.lokasi || ''} • SPK: ${reh.nomorSpk || '-'}`).slice(0, 140), pg.w / 2, y);
      y += 14;

      const specs = [
        { fixed: 28 }, { flex: 1 },
        { fixed: 56 }, { fixed: 60 },
        { fixed: 56 }, { fixed: 60 },
        { fixed: 56 }, { fixed: 60 },
        { fixed: 66 },
      ];
      const slice = flatRows.slice(p * PER_PAGE, (p + 1) * PER_PAGE);
      const tRows = [
        {
          bg: '#D9E1F2',
          minHeight: 22,
          cells: [
            { text: 'NO', bold: true, align: 'center', fontSize: 7 },
            { text: 'URAIAN ITEM PEKERJAAN', bold: true, align: 'center', fontSize: 7 },
            { text: 'VOL LALU', bold: true, align: 'center', fontSize: 6.6 },
            { text: 'BOBOT LALU (%)', bold: true, align: 'center', fontSize: 6.5 },
            { text: 'VOL INI', bold: true, align: 'center', fontSize: 6.6 },
            { text: 'BOBOT INI (%)', bold: true, align: 'center', fontSize: 6.5 },
            { text: 'VOL KOM.', bold: true, align: 'center', fontSize: 6.6 },
            { text: 'BOBOT KOM. (%)', bold: true, align: 'center', fontSize: 6.5 },
            { text: 'PROGRES IND. (%)', bold: true, align: 'center', fontSize: 6.5 },
          ],
        },
      ];
      for (const r of slice) {
        if (r.isHeader) {
          tRows.push({
            bg: '#F2F4F8',
            minHeight: 16,
            cells: [
              { text: r.code, bold: true, align: 'center', fontSize: 7.2 },
              { text: r.title, bold: true, fontSize: 7.2 },
              { text: '' }, { text: '' }, { text: '' }, { text: '' }, { text: '' }, { text: '' }, { text: '' },
            ],
          });
        } else {
          const it = r.item || {};
          const vLalu = Number(it.volLalu || 0);
          const vIni = Number(it.volIni || 0);
          const bLalu = Number(it.bobotLalu || 0);
          const bIni = Number(it.bobotIni || 0);
          tRows.push({
            minHeight: 16,
            cells: [
              { text: it.no || '-', align: 'center', fontSize: 7 },
              { text: it.uraian || '', fontSize: 7 },
              { text: fmtNum(vLalu), align: 'right', fontSize: 7 },
              { text: fmtNum(bLalu), align: 'right', fontSize: 7 },
              { text: fmtNum(vIni), align: 'right', fontSize: 7 },
              { text: fmtNum(bIni), align: 'right', fontSize: 7 },
              { text: fmtNum(vLalu + vIni), align: 'right', fontSize: 7 },
              { text: fmtNum(bLalu + bIni), align: 'right', fontSize: 7 },
              { text: `${fmtNum(it.progressIndividu || 0, 1)}%`, align: 'center', fontSize: 7 },
            ],
          });
        }
      }
      if (p === totalPages - 1) {
        tRows.push({
          bg: '#D9E1F2',
          minHeight: 19,
          cells: [
            { text: '', bold: true },
            { text: 'TOTAL BOBOT KEMAJUAN FISIK', bold: true, fontSize: 7.5 },
            { text: '', bold: true },
            { text: fmtNum(metrics.totalSdMingguLalu), bold: true, align: 'right', fontSize: 7.5 },
            { text: '', bold: true },
            { text: fmtNum(metrics.totalMingguIni), bold: true, align: 'right', fontSize: 7.5 },
            { text: '', bold: true },
            { text: fmtNum(metrics.totalSdMingguIni), bold: true, align: 'right', fontSize: 7.5 },
            { text: '', bold: true },
          ],
        });
      }
      y = drawTable(ctx, M, y, W, specs, tRows);

      if (p === totalPages - 1) {
        const sy = Math.min(pg.h - M - 84, y + 18);
        const half = W / 2;
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        setFont(ctx, 7.5, true);
        ctx.fillText(safe(reh.pptkJabatan || 'Pejabat Pelaksana Teknis Kegiatan (PPTK)'), M + half * 0.5, sy);
        ctx.fillText('Pelaksana Lapangan,', M + half * 1.5, sy);
        drawUnderlinedText(ctx, reh.pptkNama || '( ........................ )', M + half * 0.5, sy + 52, 8, true);
        if (reh.pptkNip) {
          setFont(ctx, 7.2, false);
          ctx.fillText(safe(`NIP. ${reh.pptkNip}`), M + half * 0.5, sy + 63);
        }
        drawUnderlinedText(ctx, reh.pelaksanaLapangan || '( ........................ )', M + half * 1.5, sy + 52, 8, true);
      }
      out.push(pg.canvas);
    }
    return out;
  }

  /* ====== 5. Laporan Harian per Hari (A4 Landscape 4-Kolom + 2-Party TTD) ====== */
  function buildDailyCanvas(reh, dayIdx, scaleFactor) {
    const pg = createPage(true, scaleFactor);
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
    setFont(ctx, 12.5, true);
    ctx.fillText('LAPORAN HARIAN', pg.w / 2, y);
    y += 17;

    // 2-Col Contract Info Box (#F9FAFB)
    const leftW = W * 0.55;
    const rightW = W - leftW;
    const infoLeft = [
      ['HARI, TANGGAL', `${dayName}, ${fmtDateLong(dt)}`],
      ['MINGGU / BULAN', `Minggu Ke-${reh.minggu || 1} / Bulan Ke-${reh.bulan || 1}`],
      ['NAMA PEKERJAAN', reh.namaPekerjaan || '-'],
      ['LOKASI', reh.lokasi || '-'],
      ['TAHUN', reh.tahun || '2026'],
      ['PELAKSANA', reh.pelaksana || reh.kontraktorPelaksana || '-'],
    ];
    const infoRight = [
      ['NOMOR KONTRAK', reh.nomorSpk || '-'],
      ['TANGGAL KONTRAK', reh.tanggalSpk || '-'],
      ['NILAI KONTRAK', reh.nilaiKontrak || '-'],
      ['KONSULTAN', reh.konsultanPengawas || '-'],
      ['KONTRAKTOR', reh.kontraktorPelaksana || '-'],
      ['WAKTU', reh.waktuPelaksanaan || '-'],
    ];
    const boxH = 82;
    ctx.fillStyle = '#F9FAFB';
    ctx.fillRect(MH, y, W, boxH);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.7;
    ctx.strokeRect(MH, y, W, boxH);
    const rStep = (boxH - 8) / 6;
    for (let i = 0; i < 6; i++) {
      const cy = y + 4 + i * rStep + rStep / 2;
      ctx.fillStyle = '#000000';
      setFont(ctx, 7.2, true);
      drawClippedLine(ctx, infoLeft[i][0], MH + 6, cy, 86, 'left');
      drawClippedLine(ctx, ':', MH + 92, cy, 8, 'center');
      setFont(ctx, 7.2, false);
      drawClippedLine(ctx, infoLeft[i][1], MH + 102, cy, leftW - 110, 'left');

      setFont(ctx, 7.2, true);
      drawClippedLine(ctx, infoRight[i][0], MH + leftW + 6, cy, 84, 'left');
      drawClippedLine(ctx, ':', MH + leftW + 90, cy, 8, 'center');
      setFont(ctx, 7.2, false);
      drawClippedLine(ctx, infoRight[i][1], MH + leftW + 100, cy, rightW - 106, 'left');
    }
    y += boxH + 8;

    if (day.isLibur) {
      ctx.fillStyle = '#FFF8E1';
      ctx.fillRect(MH, y, W, 190);
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(MH, y, W, 190);
      ctx.fillStyle = '#92400E';
      setFont(ctx, 13, true);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('HARI LIBUR / TIDAK ADA AKTIVITAS LAPANGAN', pg.w / 2, y + 85);
      if (day.catatan) {
        setFont(ctx, 9, false);
        ctx.fillText(safe(day.catatan).slice(0, 120), pg.w / 2, y + 112);
      }
      y += 200;
    } else {
      // 4-Column Grid (22:30:18:30, gap 5pt, 10 fixed rows 18pt)
      const gap = 5;
      const avail = W - gap * 3;
      const w1 = avail * 0.22, w2 = avail * 0.30, w3 = avail * 0.18, w4 = avail * 0.30;
      const x1 = MH, x2 = x1 + w1 + gap, x3 = x2 + w2 + gap, x4 = x3 + w3 + gap;
      const workers = Array.isArray(day.workers) ? day.workers : [];
      const mats = Array.isArray(day.materials) ? day.materials : [];
      const tools = Array.isArray(day.tools) ? day.tools : [];
      const acts = Array.isArray(day.activities) ? day.activities : [];

      // Col 1: Tenaga Kerja (5 rows) + Cuaca + Catatan
      let y1 = drawTable(ctx, x1, y, w1, [{ flex: 1 }, { fixed: 32 }], [
        { bg: '#D9E1F2', minHeight: 18, cells: [{ text: 'TENAGA KERJA', bold: true, align: 'center', fontSize: 6.8 }, { text: 'JML', bold: true, align: 'center', fontSize: 6.8 }] },
        ...Array.from({ length: 5 }, (_, i) => {
          const wk = workers[i];
          return { minHeight: 16.5, cells: [{ text: wk ? wk.name : '', fontSize: 6.8 }, { text: wk && Number(wk.count) > 0 ? String(wk.count) : '', align: 'center', fontSize: 6.8 }] };
        }),
      ]);
      y1 = drawTable(ctx, x1, y1 + 4, w1, [{ fixed: 40 }, { flex: 1 }], [
        { bg: '#D9E1F2', minHeight: 16, cells: [{ text: 'CUACA', bold: true, align: 'center', fontSize: 6.8 }, { text: 'KETERANGAN JAM', bold: true, align: 'center', fontSize: 6.5 }] },
        { minHeight: 16, cells: [{ text: 'Baik', bold: true, fontSize: 6.6 }, { text: day.cuacaBaik || '-', fontSize: 6.5 }] },
        { minHeight: 16, cells: [{ text: 'Hujan', bold: true, fontSize: 6.6 }, { text: day.cuacaHujan || '-', fontSize: 6.5 }] },
      ]);
      y1 = drawTable(ctx, x1, y1 + 4, w1, [{ flex: 1 }], [
        { bg: '#D9E1F2', minHeight: 15, cells: [{ text: 'CATATAN HAL-HAL PENTING:', bold: true, fontSize: 6.4 }] },
        { minHeight: 40, cells: [{ text: day.catatan || '-', fontSize: 6.5 }] },
      ]);

      // Col 2: Bahan Yang Digunakan (10 rows)
      const y2 = drawTable(ctx, x2, y, w2, [{ flex: 1 }, { fixed: 56 }, { fixed: 44 }], [
        { bg: '#D9E1F2', minHeight: 18, cells: [{ text: 'BAHAN YANG DIGUNAKAN', bold: true, align: 'center', fontSize: 6.8 }, { text: 'DITERIMA', bold: true, align: 'center', fontSize: 6.5 }, { text: 'DITOLAK', bold: true, align: 'center', fontSize: 6.5 }] },
        ...Array.from({ length: 10 }, (_, i) => {
          const m = mats[i];
          const dit = m ? `${m.diterima || ''} ${m.satuan || ''}`.trim() : '';
          return { minHeight: 18, cells: [{ text: m ? m.jenis : '', fontSize: 6.8 }, { text: dit, align: 'center', fontSize: 6.6 }, { text: m ? (m.ditolak || '') : '', align: 'center', fontSize: 6.6 }] };
        }),
      ]);

      // Col 3: Alat Yang Digunakan (10 rows)
      const y3 = drawTable(ctx, x3, y, w3, [{ fixed: 18 }, { flex: 1 }], [
        { bg: '#D9E1F2', minHeight: 18, cells: [{ text: 'NO', bold: true, align: 'center', fontSize: 6.8 }, { text: 'ALAT DIGUNAKAN', bold: true, align: 'center', fontSize: 6.6 }] },
        ...Array.from({ length: 10 }, (_, i) => ({
          minHeight: 18,
          cells: [{ text: String(i + 1), align: 'center', fontSize: 6.8 }, { text: tools[i] || '', fontSize: 6.8 }],
        })),
      ]);

      // Col 4: Uraian Kegiatan Pekerjaan (10 rows)
      const y4 = drawTable(ctx, x4, y, w4, [{ fixed: 18 }, { flex: 1 }], [
        { bg: '#D9E1F2', minHeight: 18, cells: [{ text: 'NO', bold: true, align: 'center', fontSize: 6.8 }, { text: 'URAIAN KEGIATAN PEKERJAAN', bold: true, align: 'center', fontSize: 6.8 }] },
        ...Array.from({ length: 10 }, (_, i) => ({
          minHeight: 18,
          cells: [{ text: String(i + 1), align: 'center', fontSize: 6.8 }, { text: acts[i] || '', fontSize: 6.8 }],
        })),
      ]);

      y = Math.max(y1, y2, y3, y4) + 12;
    }

    // 2-Party Signatures
    const sigY = Math.min(pg.h - MV - 102, y);
    const half = W / 2;
    const drawSig = (cx, top, role, org, name, roleBottom) => {
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      setFont(ctx, 7.5, false);
      ctx.fillText(top, cx, sigY);
      setFont(ctx, 7.8, true);
      ctx.fillText(role, cx, sigY + 10);
      setFont(ctx, 7.5, false);
      ctx.fillText(safe(org || '-'), cx, sigY + 20);
      drawUnderlinedText(ctx, name || '( ........................ )', cx, sigY + 78, 8, true);
      setFont(ctx, 7.2, false);
      ctx.fillText(roleBottom, cx, sigY + 89);
    };
    drawSig(MH + half * 0.5, 'Disetujui Oleh :', 'Kontraktor Pelaksana', reh.kontraktorPelaksana, reh.pelaksanaLapangan, 'Pelaksana Lapangan');
    drawSig(MH + half * 1.5, 'Dibuat Oleh :', 'Konsultan Pengawas', reh.konsultanPengawas, reh.pengawasLapangan, 'Pengawas Lapangan');
    return pg.canvas;
  }

  /* ====== 6 & 7. Dokumentasi Portrait 2x3 (Harian & Single Progress Stage 0/50/100%) ====== */
  async function buildPortraitPhotoPages(reh, { title, progressPctText, slots, resolvePhoto, scaleFactor }) {
    const PER_PAGE = 6;
    const totalPages = Math.max(1, Math.ceil(slots.length / PER_PAGE));
    const canvases = [];
    for (let p = 0; p < totalPages; p++) {
      const pg = createPage(false, scaleFactor);
      const ctx = pg.ctx;
      const M = 20;
      const W = pg.w - M * 2;
      let y = M;
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      setFont(ctx, 12.5, true);
      ctx.fillText(`${title}${totalPages > 1 ? ` (HAL ${p + 1}/${totalPages})` : ''}`, pg.w / 2, y);
      y += 18;

      y = drawTable(ctx, M, y, W, [{ fixed: 86 }, { fixed: 10 }, { flex: 1 }], [
        { bg: '#F9FAFB', minHeight: 17, cells: [{ text: 'KEGIATAN', bold: true, fontSize: 8 }, { text: ':', bold: true, align: 'center', fontSize: 8 }, { text: reh.kegiatanDokumentasi || reh.namaPekerjaan || '-', fontSize: 8 }] },
        { bg: '#F9FAFB', minHeight: 17, cells: [{ text: 'LOKASI', bold: true, fontSize: 8 }, { text: ':', bold: true, align: 'center', fontSize: 8 }, { text: reh.lokasi || '-', fontSize: 8 }] },
        { bg: '#F9FAFB', minHeight: 17, cells: [{ text: 'PROGRES (%)', bold: true, fontSize: 8 }, { text: ':', bold: true, align: 'center', fontSize: 8 }, { text: progressPctText, bold: true, fontSize: 8 }] },
      ]);
      y += 10;

      const chunk = slots.slice(p * PER_PAGE, (p + 1) * PER_PAGE);
      const imgs = await Promise.all(chunk.map((s) => loadImgSafe(resolvePhoto(s.slotId, s.fallbackId))));
      const gap = 10;
      const cardW = (W - gap) / 2;
      const barH = 17;
      const photoH = Math.min(cardW / 1.55, (pg.h - M - y - 20 - barH * 3 - 20) / 3);

      for (let i = 0; i < chunk.length; i++) {
        const row = Math.floor(i / 2);
        const col = i % 2;
        const cx = M + col * (cardW + gap);
        const cy = y + row * (barH + photoH + 10);

        ctx.fillStyle = '#D9E1F2';
        ctx.fillRect(cx, cy, cardW, barH);
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 0.6;
        ctx.strokeRect(cx, cy, cardW, barH);
        ctx.fillStyle = '#000000';
        setFont(ctx, 7.5, true);
        drawClippedLine(ctx, chunk[i].label || `Foto ${p * PER_PAGE + i + 1}`, cx + 5, cy + barH / 2, cardW - 10, 'left');

        const py = cy + barH;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(cx, py, cardW, photoH);
        ctx.strokeRect(cx, py, cardW, photoH);
        if (imgs[i]) {
          ctx.drawImage(imgs[i], cx + 1.5, py + 1.5, cardW - 3, photoH - 3);
        } else {
          ctx.fillStyle = '#9E9E9E';
          setFont(ctx, 8, false);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('(Belum ada foto)', cx + cardW / 2, py + photoH / 2);
        }
      }
      canvases.push(pg.canvas);
    }
    return canvases;
  }

  /* ====== 8. Gabungan 0_50_100-Pengawas (A4 Landscape, 3 kolom x 2 baris per halaman) ====== */
  async function buildProgress050100Canvases(reh, resolvePhoto, scaleFactor) {
    const l0 = reh.photoLabels0 || [];
    const l50 = reh.photoLabels50 || [];
    const l100 = reh.photoLabels100 || [];
    const st0 = (reh.progressStages || []).find((s) => Math.trunc(Number(s.percentage)) === 0);
    const st50 = (reh.progressStages || []).find((s) => Math.trunc(Number(s.percentage)) === 50);
    const st100 = (reh.progressStages || []).find((s) => Math.trunc(Number(s.percentage)) === 100);
    const totalTitik = Math.max(6, l0.length, l50.length, l100.length, st0 ? (st0.photoLabels || []).length : 0, st50 ? (st50.photoLabels || []).length : 0, st100 ? (st100.photoLabels || []).length : 0);

    const canvases = [];
    for (let start = 0; start < totalTitik; start += 2) {
      const pg = createPage(true, scaleFactor);
      const ctx = pg.ctx;
      const M = 20;
      const W = pg.w - M * 2;
      let y = M;
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      setFont(ctx, 12.5, true);
      ctx.fillText('DOKUMENTASI PEKERJAAN 0% 50% 100%', pg.w / 2, y);
      y += 18;

      // 2-Col Info Box
      const half = W / 2;
      const boxH = 44;
      ctx.fillStyle = '#F9FAFB';
      ctx.fillRect(M, y, W, boxH);
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(M, y, W, boxH);
      const leftInfo = [['PEKERJAAN', reh.namaPekerjaan || '-'], ['LOKASI', reh.lokasi || '-'], ['TAHUN', reh.tahun || '2026']];
      const rightInfo = [['KONTRAKTOR PELAKSANA', reh.kontraktorPelaksana || '-'], ['KONSULTAN PENGAWAS', reh.konsultanPengawas || '-'], ['NO. SPK', reh.nomorSpk || '-']];
      for (let r = 0; r < 3; r++) {
        const cy = y + 7 + r * 14;
        ctx.fillStyle = '#000000';
        setFont(ctx, 7.5, true);
        drawClippedLine(ctx, leftInfo[r][0], M + 6, cy, 62, 'left');
        drawClippedLine(ctx, ':', M + 68, cy, 8, 'center');
        setFont(ctx, 7.5, false);
        drawClippedLine(ctx, leftInfo[r][1], M + 78, cy, half - 84, 'left');
        setFont(ctx, 7.5, true);
        drawClippedLine(ctx, rightInfo[r][0], M + half + 6, cy, 108, 'left');
        drawClippedLine(ctx, ':', M + half + 114, cy, 8, 'center');
        setFont(ctx, 7.5, false);
        drawClippedLine(ctx, rightInfo[r][1], M + half + 124, cy, half - 130, 'left');
      }
      y += boxH + 8;

      const colW = W / 3;
      const hdrH = 20;
      const headers = ['DOKUMENTASI 0%', 'DOKUMENTASI 50%', 'DOKUMENTASI 100%'];
      for (let c = 0; c < 3; c++) {
        ctx.fillStyle = '#D9E1F2';
        ctx.fillRect(M + c * colW, y, colW, hdrH);
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 0.7;
        ctx.strokeRect(M + c * colW, y, colW, hdrH);
        ctx.fillStyle = '#000000';
        setFont(ctx, 8.5, true);
        drawClippedLine(ctx, headers[c], M + c * colW + 4, y + hdrH / 2, colW - 8, 'center');
      }
      y += hdrH;

      const rowCount = Math.min(2, totalTitik - start);
      const capH = 14;
      const photoH = Math.min(195, (pg.h - M - y - capH * 2 - 8) / 2);

      for (let r = 0; r < rowCount; r++) {
        const ti = start + r;
        const pcts = [0, 50, 100];
        const lbls = [
          (st0 && st0.photoLabels && st0.photoLabels[ti]) || l0[ti] || `Titik ${ti + 1} (0%)`,
          (st50 && st50.photoLabels && st50.photoLabels[ti]) || l50[ti] || `Titik ${ti + 1} (50%)`,
          (st100 && st100.photoLabels && st100.photoLabels[ti]) || l100[ti] || `Titik ${ti + 1} (100%)`,
        ];
        const imgs = await Promise.all(pcts.map((pct) => loadImgSafe(resolvePhoto(`rehab_${pct}pct_${ti + 1}`))));
        for (let c = 0; c < 3; c++) {
          const cx = M + c * colW;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(cx, y, colW, photoH);
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = 0.7;
          ctx.strokeRect(cx, y, colW, photoH);
          if (imgs[c]) {
            ctx.drawImage(imgs[c], cx + 1.5, y + 1.5, colW - 3, photoH - 3);
          } else {
            ctx.fillStyle = '#9E9E9E';
            setFont(ctx, 8, false);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('(Belum ada foto)', cx + colW / 2, y + photoH / 2);
          }
          ctx.fillStyle = '#F7F9FC';
          ctx.fillRect(cx, y + photoH, colW, capH);
          ctx.strokeRect(cx, y + photoH, colW, capH);
          ctx.fillStyle = '#000000';
          setFont(ctx, 6.8, true);
          drawClippedLine(ctx, lbls[c], cx + 4, y + photoH + capH / 2, colW - 8, 'left');
        }
        y += photoH + capH;
      }
      canvases.push(pg.canvas);
    }
    return canvases;
  }

  /* ====== Builder XLSX Asli Multi-Sheet Rehabilitasi ====== */
  function buildRehabXlsxBlob(reh, { mode = 'weekly', dayIndex = null, stagePct = 0, resolvePhoto }) {
    const wb = new global.SiteZip.XlsxWorkbookBuilder();
    const metrics = global.SiteApi.calcRehabMetrics(reh);
    const mulai = global.SiteApi.mondayOf(reh.mulai);
    const akhir = global.SiteApi.addDays(mulai, 6);

    if (mode === '0_50_100') {
      const sh = wb.addSheet('DOKUMENTASI 0 50 100', { landscape: true, colWidths: Array(9).fill(15.6) });
      const l0 = reh.photoLabels0 || [], l50 = reh.photoLabels50 || [], l100 = reh.photoLabels100 || [];
      const totalTitik = Math.max(6, l0.length, l50.length, l100.length);
      let r = 1;
      sh.merge(r, 0, r, 8, 'DOKUMENTASI PEKERJAAN 0% 50% 100%', 1); sh.setRowHeight(r++, 24);
      sh.merge(r, 0, r, 1, 'PEKERJAAN', 3); sh.merge(r, 2, r, 4, reh.namaPekerjaan || '-', 4); sh.merge(r, 5, r, 6, 'KONTRAKTOR', 3); sh.merge(r, 7, r, 8, reh.kontraktorPelaksana || '-', 4); r++;
      sh.merge(r, 0, r, 1, 'LOKASI', 3); sh.merge(r, 2, r, 4, reh.lokasi || '-', 4); sh.merge(r, 5, r, 6, 'PENGAWAS', 3); sh.merge(r, 7, r, 8, reh.konsultanPengawas || '-', 4); r++;
      sh.merge(r, 0, r, 1, 'TAHUN', 3); sh.merge(r, 2, r, 8, reh.tahun || '2026', 4); r += 2;
      sh.merge(r, 0, r, 2, 'DOKUMENTASI 0%', 5); sh.merge(r, 3, r, 5, 'DOKUMENTASI 50%', 5); sh.merge(r, 6, r, 8, 'DOKUMENTASI 100%', 5); sh.setRowHeight(r++, 22);
      for (let ti = 0; ti < totalTitik; ti++) {
        const imgTop = r;
        for (let k = 0; k < 10; k++) sh.setRowHeight(r + k, 18);
        [0, 50, 100].forEach((pct, ci) => {
          const c0 = ci * 3;
          const src = resolvePhoto(`rehab_${pct}pct_${ti + 1}`);
          sh.merge(imgTop, c0, imgTop + 9, c0 + 2, src ? '' : '(Belum ada foto)', 10);
          if (src) sh.addImage(c0, imgTop - 1, c0 + 3, imgTop + 9, src);
        });
        r += 10;
        sh.merge(r, 0, r, 2, l0[ti] || `Titik ${ti + 1} (0%)`, 9);
        sh.merge(r, 3, r, 5, l50[ti] || `Titik ${ti + 1} (50%)`, 9);
        sh.merge(r, 6, r, 8, l100[ti] || `Titik ${ti + 1} (100%)`, 9);
        sh.setRowHeight(r++, 20);
      }
      return wb.buildBlob();
    }

    if (mode === 'stage') {
      const st = (reh.progressStages || []).find((s) => Math.trunc(Number(s.percentage)) === Math.trunc(Number(stagePct)));
      const labels = (st && st.photoLabels && st.photoLabels.length)
        ? st.photoLabels
        : (stagePct === 0 ? (reh.photoLabels0 || []) : stagePct === 50 ? (reh.photoLabels50 || []) : (reh.photoLabels100 || []));
      const sh = wb.addSheet(`Progres ${stagePct}%`, { landscape: false, colWidths: [20, 20, 2, 20, 20] });
      let r = 1;
      sh.merge(r, 0, r, 4, `DOKUMENTASI PEKERJAAN - PROGRES ${stagePct}%`, 1); sh.setRowHeight(r++, 24);
      sh.setCell(r, 0, 'KEGIATAN', 3); sh.merge(r, 1, r, 4, reh.kegiatanDokumentasi || reh.namaPekerjaan || '-', 4); r++;
      sh.setCell(r, 0, 'LOKASI', 3); sh.merge(r, 1, r, 4, reh.lokasi || '-', 4); r++;
      sh.setCell(r, 0, 'PROGRES (%)', 3); sh.merge(r, 1, r, 4, `${fmtNum(stagePct)}%`, 4); r += 2;
      for (let i = 0; i < labels.length; i += 2) {
        sh.merge(r, 0, r, 1, labels[i], 9);
        if (i + 1 < labels.length) sh.merge(r, 3, r, 4, labels[i + 1], 9);
        sh.setRowHeight(r++, 20);
        const top = r;
        for (let k = 0; k < 10; k++) sh.setRowHeight(r + k, 17);
        const sL = resolvePhoto(`rehab_${stagePct}pct_${i + 1}`);
        sh.merge(top, 0, top + 9, 1, sL ? '' : '(Belum ada foto)', 10);
        if (sL) sh.addImage(0, top - 1, 2, top + 9, sL);
        if (i + 1 < labels.length) {
          const sR = resolvePhoto(`rehab_${stagePct}pct_${i + 2}`);
          sh.merge(top, 3, top + 9, 4, sR ? '' : '(Belum ada foto)', 10);
          if (sR) sh.addImage(3, top - 1, 5, top + 9, sR);
        }
        r += 11;
      }
      return wb.buildBlob();
    }

    // Weekly / Daily
    if (dayIndex == null) {
      // Sheet 1: Rekapitulasi
      const shR = wb.addSheet('Rekapitulasi', { landscape: false, colWidths: [6, 36, 12, 14, 12, 14, 14] });
      let r = 1;
      shR.merge(r, 0, r, 6, `REKAPITULASI KEMAJUAN PEKERJAAN (MINGGU KE-${reh.minggu || 1})`, 1); shR.setRowHeight(r++, 24);
      shR.merge(r, 0, r, 6, `${reh.namaPekerjaan || ''} • ${reh.lokasi || ''} • SPK: ${reh.nomorSpk || '-'}`, 2); r++;
      shR.merge(r, 0, r, 6, `Periode: ${fmtDateLong(mulai)} s/d ${fmtDateLong(akhir)}`, 11); r += 2;
      ['NO', 'URAIAN PEKERJAAN', 'BOBOT (%)', 'S/D LALU (%)', 'MINGGU INI (%)', 'S/D INI (%)', 'KETERANGAN'].forEach((h, ci) => shR.setCell(r, ci, h, 5));
      shR.setRowHeight(r++, 22);
      (reh.sections || []).forEach((sec, si) => {
        const st = metrics.sectionStats[si] || { bobotTotal: 0, sdMingguLalu: 0, mingguIni: 0, sdMingguIni: 0 };
        shR.setCell(r, 0, sec.code || String(si + 1), 14);
        shR.setCell(r, 1, sec.title || '', 14);
        shR.setCell(r, 2, Number(st.bobotTotal.toFixed(2)), 14);
        shR.setCell(r, 3, Number(st.sdMingguLalu.toFixed(2)), 14);
        shR.setCell(r, 4, Number(st.mingguIni.toFixed(2)), 14);
        shR.setCell(r, 5, Number(st.sdMingguIni.toFixed(2)), 14);
        shR.setCell(r, 6, st.bobotTotal > 0 && st.sdMingguIni >= st.bobotTotal - 0.01 ? 'Selesai 100%' : 'Berjalan', 14);
        r++;
      });
      shR.setCell(r, 0, '', 17); shR.setCell(r, 1, 'JUMLAH TOTAL BOBOT KEMAJUAN FISIK', 18);
      shR.setCell(r, 2, Number(metrics.totalBobotKontrak.toFixed(2)), 19);
      shR.setCell(r, 3, Number(metrics.totalSdMingguLalu.toFixed(2)), 19);
      shR.setCell(r, 4, Number(metrics.totalMingguIni.toFixed(2)), 19);
      shR.setCell(r, 5, Number(metrics.totalSdMingguIni.toFixed(2)), 19);
      shR.setCell(r, 6, `Dev: ${metrics.deviasi >= 0 ? '+' : ''}${fmtNum(metrics.deviasi)}%`, 17);

      // Sheet 2: TimeSchedule
      const totalW = Math.min(20, metrics.totalW);
      const shT = wb.addSheet('TimeSchedule', { landscape: true, colWidths: [7, 32, 10, ...Array(totalW).fill(7)] });
      let tr = 1;
      shT.merge(tr, 0, tr, 2 + totalW, `TIME SCHEDULE & KURVA S — MINGGU ${reh.minggu || 1}/${totalW}`, 1); shT.setRowHeight(tr++, 24);
      shT.setCell(tr, 0, 'NO', 5); shT.setCell(tr, 1, 'URAIAN', 5); shT.setCell(tr, 2, 'BOBOT', 5);
      for (let wi = 0; wi < totalW; wi++) shT.setCell(tr, 3 + wi, `M${wi + 1}`, 5);
      tr++;
      for (const sec of (reh.sections || [])) {
        for (const sub of (sec.subSections || [])) {
          shT.setCell(tr, 0, sub.code ? `${sec.code}.${sub.code}` : sec.code, 7);
          shT.setCell(tr, 1, sub.title || sec.title, 6);
          shT.setCell(tr, 2, Number((sub.bobotRencana || 0).toFixed(2)), 8);
          for (let wi = 0; wi < totalW; wi++) {
            const v = Number((sub.weeklyPlan && sub.weeklyPlan[wi]) || 0);
            shT.setCell(tr, 3 + wi, v > 0 ? Number(v.toFixed(2)) : '', v > 0 ? 15 : 7);
          }
          tr++;
        }
      }
      shT.setCell(tr, 1, 'RENCANA KOMULATIF (%)', 18);
      for (let wi = 0; wi < totalW; wi++) shT.setCell(tr, 3 + wi, Number((metrics.planSeries[wi] || 0).toFixed(2)), 17);
      tr++;
      shT.setCell(tr, 1, 'REALISASI KOMULATIF (%)', 18);
      for (let wi = 0; wi < metrics.realSeries.length && wi < totalW; wi++) shT.setCell(tr, 3 + wi, Number((metrics.realSeries[wi] || 0).toFixed(2)), 21);

      // Sheet 3: KemajuanFisik
      const shK = wb.addSheet('KemajuanFisik', { landscape: true, colWidths: [6, 36, 10, 11, 10, 11, 10, 11, 11] });
      let kr = 1;
      shK.merge(kr, 0, kr, 8, `LAPORAN MINGGUAN KEMAJUAN PEKERJAAN FISIK (MINGGU KE-${reh.minggu || 1})`, 1); shK.setRowHeight(kr++, 24);
      ['NO', 'URAIAN ITEM PEKERJAAN', 'VOL LALU', 'BOBOT LALU', 'VOL INI', 'BOBOT INI', 'VOL KOM', 'BOBOT KOM', 'PROGRES (%)'].forEach((h, ci) => shK.setCell(kr, ci, h, 5));
      kr++;
      for (const sec of (reh.sections || [])) {
        shK.merge(kr, 0, kr, 8, `${sec.code}. ${sec.title}`, 14); kr++;
        for (const sub of (sec.subSections || [])) {
          for (const it of (sub.items || [])) {
            const vL = Number(it.volLalu || 0), vI = Number(it.volIni || 0);
            const bL = Number(it.bobotLalu || 0), bI = Number(it.bobotIni || 0);
            shK.setCell(kr, 0, it.no || '-', 7);
            shK.setCell(kr, 1, it.uraian || '', 6);
            shK.setCell(kr, 2, vL, 8); shK.setCell(kr, 3, bL, 8);
            shK.setCell(kr, 4, vI, 8); shK.setCell(kr, 5, bI, 8);
            shK.setCell(kr, 6, vL + vI, 8); shK.setCell(kr, 7, bL + bI, 8);
            shK.setCell(kr, 8, Number(it.progressIndividu || 0), 7);
            kr++;
          }
        }
      }
    }

    const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
    for (const i of indices) {
      const day = (reh.days && reh.days[i]) || {};
      const dt = global.SiteApi.addDays(mulai, i);
      const dayName = global.SiteApi.HARI_NAMA[i] || `H${i + 1}`;
      // Hx sheet (Landscape)
      const shH = wb.addSheet(`H${i + 1}`, { landscape: true, colWidths: [14, 7, 2, 22, 10, 10, 2, 18, 2, 5, 30] });
      let r = 1;
      shH.merge(r, 0, r, 10, `LAPORAN HARIAN — ${dayName.toUpperCase()} (${fmtDateLong(dt)})`, 1); shH.setRowHeight(r++, 24);
      shH.merge(r, 0, r, 1, 'PEKERJAAN', 3); shH.merge(r, 2, r, 5, reh.namaPekerjaan || '-', 4);
      shH.merge(r, 7, r, 8, 'NO. SPK', 3); shH.merge(r, 9, r, 10, reh.nomorSpk || '-', 4); r++;
      shH.merge(r, 0, r, 1, 'LOKASI', 3); shH.merge(r, 2, r, 5, reh.lokasi || '-', 4);
      shH.merge(r, 7, r, 8, 'NILAI KONTRAK', 3); shH.merge(r, 9, r, 10, reh.nilaiKontrak || '-', 4); r += 2;

      if (day.isLibur) {
        shH.merge(r, 0, r + 2, 10, 'HARI LIBUR / TIDAK ADA AKTIVITAS LAPANGAN', 15);
        r += 4;
      } else {
        shH.setCell(r, 0, 'TENAGA KERJA', 5); shH.setCell(r, 1, 'JML', 5);
        shH.setCell(r, 3, 'BAHAN', 5); shH.setCell(r, 4, 'DITERIMA', 5); shH.setCell(r, 5, 'DITOLAK', 5);
        shH.setCell(r, 7, 'ALAT DIGUNAKAN', 5);
        shH.setCell(r, 9, 'NO', 5); shH.setCell(r, 10, 'URAIAN KEGIATAN', 5);
        r++;
        const workers = day.workers || [], mats = day.materials || [], tools = day.tools || [], acts = day.activities || [];
        for (let k = 0; k < 10; k++) {
          const wk = workers[k];
          if (k < 5) {
            shH.setCell(r, 0, wk ? wk.name : '', 6);
            shH.setCell(r, 1, wk && Number(wk.count) > 0 ? Number(wk.count) : '', 7);
          } else if (k === 5) {
            shH.merge(r, 0, r, 1, 'CUACA', 5);
          } else if (k === 6) {
            shH.setCell(r, 0, 'Baik', 3); shH.setCell(r, 1, day.cuacaBaik || '-', 6);
          } else if (k === 7) {
            shH.setCell(r, 0, 'Hujan', 3); shH.setCell(r, 1, day.cuacaHujan || '-', 6);
          } else if (k === 8) {
            shH.merge(r, 0, r, 1, 'CATATAN', 5);
          } else {
            shH.merge(r, 0, r, 1, day.catatan || '-', 6);
          }
          const m = mats[k];
          shH.setCell(r, 3, m ? m.jenis : '', 6);
          shH.setCell(r, 4, m ? `${m.diterima || ''} ${m.satuan || ''}`.trim() : '', 7);
          shH.setCell(r, 5, m ? (m.ditolak || '') : '', 7);
          shH.setCell(r, 7, tools[k] || '', 6);
          shH.setCell(r, 9, k + 1, 7);
          shH.setCell(r, 10, acts[k] || '', 6);
          r++;
        }
      }
      r += 2;
      shH.merge(r, 0, r, 4, 'Disetujui Oleh : Kontraktor Pelaksana', 11);
      shH.merge(r, 6, r, 10, 'Dibuat Oleh : Konsultan Pengawas', 11);
      r += 4;
      shH.merge(r, 0, r, 4, reh.pelaksanaLapangan || '', 13);
      shH.merge(r, 6, r, 10, reh.pengawasLapangan || '', 13);

      // Dx sheet (Portrait 2x3 embedded photos)
      const shD = wb.addSheet(`D${i + 1}`, { landscape: false, colWidths: [20, 20, 2, 20, 20] });
      let dr = 1;
      shD.merge(dr, 0, dr, 4, `DOKUMENTASI PEKERJAAN — ${dayName.toUpperCase()} (${fmtDateLong(dt)})`, 1); shD.setRowHeight(dr++, 24);
      shD.setCell(dr, 0, 'KEGIATAN', 3); shD.merge(dr, 1, dr, 4, reh.kegiatanDokumentasi || reh.namaPekerjaan || '-', 4); dr++;
      shD.setCell(dr, 0, 'LOKASI', 3); shD.merge(dr, 1, dr, 4, reh.lokasi || '-', 4); dr++;
      shD.setCell(dr, 0, 'PROGRES (%)', 3); shD.merge(dr, 1, dr, 4, `${fmtNum(metrics.totalSdMingguIni)}%`, 4); dr += 2;
      const labels = (reh.photoLabels && reh.photoLabels.length) ? reh.photoLabels : Array.from({ length: 6 }, (_, k) => `Dokumentasi Foto ${k + 1}`);
      for (let k = 0; k < labels.length; k += 2) {
        shD.merge(dr, 0, dr, 1, labels[k], 9);
        if (k + 1 < labels.length) shD.merge(dr, 3, dr, 4, labels[k + 1], 9);
        shD.setRowHeight(dr++, 20);
        const top = dr;
        for (let rr = 0; rr < 10; rr++) shD.setRowHeight(dr + rr, 17);
        const sL = resolvePhoto(`rehab_H${i + 1}_${k + 1}`);
        shD.merge(top, 0, top + 9, 1, sL ? '' : '(Belum ada foto)', 10);
        if (sL) shD.addImage(0, top - 1, 2, top + 9, sL);
        if (k + 1 < labels.length) {
          const sR = resolvePhoto(`rehab_H${i + 1}_${k + 2}`);
          shD.merge(top, 3, top + 9, 4, sR ? '' : '(Belum ada foto)', 10);
          if (sR) shD.addImage(3, top - 1, 5, top + 9, sR);
        }
        dr += 11;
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

  async function buildRehabPdfCanvases(reh, { mode = 'weekly', dayIndex = null, stagePct = 0, resolvePhoto, scaleFactor = 1.0 }) {
    const metrics = global.SiteApi.calcRehabMetrics(reh);
    if (mode === '0_50_100') {
      return buildProgress050100Canvases(reh, resolvePhoto, scaleFactor);
    }
    if (mode === 'stage') {
      const pct = Math.trunc(Number(stagePct));
      const st = (reh.progressStages || []).find((s) => Math.trunc(Number(s.percentage)) === pct);
      const labels = (st && st.photoLabels && st.photoLabels.length)
        ? st.photoLabels
        : (pct === 0 ? (reh.photoLabels0 || []) : pct === 50 ? (reh.photoLabels50 || []) : (reh.photoLabels100 || []));
      const slots = labels.map((lbl, idx) => ({
        label: lbl,
        slotId: `rehab_${pct}pct_${idx + 1}`,
        fallbackId: dayIndex != null ? `rehab_H${dayIndex + 1}_${idx + 1}` : '',
      }));
      return buildPortraitPhotoPages(reh, {
        title: `DOKUMENTASI PEKERJAAN - PROGRES ${pct}%`,
        progressPctText: `${fmtNum(pct)}%`,
        slots,
        resolvePhoto,
        scaleFactor,
      });
    }

    const canvases = [];
    if (dayIndex == null) {
      canvases.push(buildCoverCanvas(reh, scaleFactor));
      canvases.push(buildRekapCanvas(reh, metrics, scaleFactor));
      canvases.push(buildKurvaSCanvas(reh, metrics, scaleFactor));
      canvases.push(...buildKemajuanCanvases(reh, metrics, scaleFactor));
    }
    const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
    const baseLabels = (reh.photoLabels && reh.photoLabels.length) ? reh.photoLabels : Array.from({ length: 6 }, (_, k) => `Dokumentasi Foto ${k + 1}`);
    for (const i of indices) {
      canvases.push(buildDailyCanvas(reh, i, scaleFactor));
      const slots = baseLabels.map((lbl, idx) => ({ label: lbl, slotId: `rehab_H${i + 1}_${idx + 1}` }));
      const docPages = await buildPortraitPhotoPages(reh, {
        title: 'DOKUMENTASI PEKERJAAN',
        progressPctText: `${fmtNum(metrics.totalSdMingguIni)}%`,
        slots,
        resolvePhoto,
        scaleFactor,
      });
      canvases.push(...docPages);
    }
    return canvases;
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
    buildRehabXlsxBlob,
    buildPrintHtmlFromCanvases,
    buildKurvaSSvgHtml,
  };
})(window);
