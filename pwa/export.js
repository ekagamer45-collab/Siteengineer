/* Modul Ekspor Laporan (Cetak / Simpan PDF via Safari & Unduh Excel .xls) — Semua Modul + TTD */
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
    }, 1200);
  }

  function openPrintWindow(title, bodyHtml) {
    const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111827; font-size: 11px; margin: 0; padding: 14px; }
    .toolbar { display: flex; gap: 8px; margin-bottom: 14px; padding: 10px; background: #0B3C7D; color: #fff; border-radius: 10px; align-items: center; justify-content: space-between; }
    .toolbar button { background: #fff; color: #0B3C7D; border: none; padding: 8px 14px; border-radius: 8px; font-weight: 700; cursor: pointer; }
    @media print { .toolbar { display: none !important; } body { padding: 0; } .page-break { page-break-before: always; } }
    h1 { font-size: 15px; margin: 0 0 4px; text-transform: uppercase; text-align: center; }
    h2 { font-size: 12px; margin: 12px 0 6px; padding: 4px 8px; background: #EBF3FC; color: #0B3C7D; border-left: 3px solid #0B3C7D; }
    .meta { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    .meta td { padding: 3px 6px; vertical-align: top; }
    table.grid { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    table.grid th, table.grid td { border: 1px solid #94A3B8; padding: 5px 6px; text-align: left; vertical-align: top; }
    table.grid th { background: #F1F5F9; font-weight: 700; }
    .photo-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-bottom: 12px; }
    .photo-grid.cols3 { grid-template-columns: repeat(3, 1fr); }
    .pbox { border: 1px solid #CBD5E1; border-radius: 6px; padding: 5px; break-inside: avoid; }
    .pbox img { width: 100%; aspect-ratio: 16 / 10; object-fit: cover; display: block; border-radius: 4px; }
    .pcap { font-size: 10px; font-weight: 700; margin-top: 4px; }
    .pnote { font-size: 9px; color: #475569; margin-top: 2px; }
    .sig-row { display: flex; justify-content: space-between; gap: 24px; margin-top: 18px; break-inside: avoid; }
    .sig-col { flex: 1; text-align: center; }
    .sig-box { height: 74px; display: flex; align-items: center; justify-content: center; margin: 6px 0; }
    .sig-box img { max-height: 70px; max-width: 170px; object-fit: contain; }
  </style>
</head>
<body>
  <div class="toolbar">
    <span><strong>Pratinjau Cetak / PDF</strong> — di iPhone tekan Cetak lalu Share / Simpan ke File (PDF)</span>
    <button onclick="window.print()">🖨️ Cetak / Simpan PDF</button>
  </div>
  ${bodyHtml}
</body>
</html>`;
    const win = window.open('', '_blank');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
    } else {
      downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), `${title.replace(/[^\w-]+/g, '_')}.html`);
    }
  }

  function downloadExcelHtml(filename, title, tableHtml) {
    const xls = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="UTF-8" /><title>${esc(title)}</title>
<style>table { border-collapse: collapse; } th, td { border: 1px solid #333; padding: 5px; font-family: Calibri, Arial; font-size: 11pt; } th { background: #D9E2EC; font-weight: bold; }</style>
</head><body>${tableHtml}</body></html>`;
    downloadBlob(new Blob(['\ufeff', xls], { type: 'application/vnd.ms-excel;charset=utf-8' }), filename);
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

    const cuacaStr = (day.weatherPeriods || []).map((w) =>
      `${w.start || '07:00'}–${w.end || '16:00'}: ${CUACA_NAMA[w.condition] || '-'}`
    ).join('; ') || '-';

    const workersRows = (day.workers || []).map((w, i) =>
      `<tr><td>${i + 1}</td><td>${esc(w.name)}</td><td>${esc(w.count)} orang</td></tr>`
    ).join('');

    const actsRows = (day.acts || []).length
      ? (day.acts || []).map((a, i) =>
          `<tr><td>${i + 1}</td><td>${esc(a.text)}</td><td>${esc(`${a.volume || ''} ${a.unit || ''}`.trim())}</td><td>${esc(a.note || '')}</td></tr>`
        ).join('')
      : '<tr><td colspan="4">Belum ada kegiatan dicatat</td></tr>';

    const filledPhotos = includePhotos
      ? slots.map((s) => ({ ...s, src: photoSrcOf(client, 'revit', s.id) })).filter((s) => s.src)
      : [];

    return `
      <h1>LAPORAN HARIAN REVITALISASI — ${esc(HARI_NAMA[dayIdx])} (H${dayIdx + 1})</h1>
      <table class="meta">
        <tr><td><strong>Sekolah</strong></td><td>: ${esc(rev.school)} (NPSN: ${esc(rev.npsn)})</td><td><strong>Hari / Tgl</strong></td><td>: ${esc(formatDisplayDateId(dt))}</td></tr>
        <tr><td><strong>Wilayah</strong></td><td>: ${esc(rev.kab)}, ${esc(rev.prov)}</td><td><strong>Minggu / Bulan</strong></td><td>: Minggu ${esc(rev.minggu)} / Bulan ${esc(rev.bulan)}</td></tr>
        <tr><td><strong>Cuaca</strong></td><td colspan="3">: ${esc(cuacaStr)}</td></tr>
      </table>
      <h2>1. Tenaga Kerja, Alat &amp; Bahan</h2>
      <table class="grid">
        <thead><tr><th style="width:36px">No</th><th>Jenis Tenaga</th><th style="width:120px">Jumlah</th></tr></thead>
        <tbody>${workersRows}</tbody>
      </table>
      <table class="grid">
        <tr><th style="width:150px">Alat Digunakan</th><td>${esc((day.tools || []).join(', ') || '-')}</td></tr>
        <tr><th>Bahan Digunakan</th><td>${esc((day.materials || []).join(', ') || '-')}</td></tr>
      </table>
      <h2>2. Uraian Kegiatan Harian</h2>
      <table class="grid">
        <thead><tr><th style="width:36px">No</th><th>Uraian Pekerjaan</th><th style="width:110px">Volume</th><th style="width:140px">Keterangan</th></tr></thead>
        <tbody>${actsRows}</tbody>
      </table>
      ${filledPhotos.length ? `
        <h2>3. Dokumentasi Foto Lapangan (${filledPhotos.length} Foto)</h2>
        <div class="photo-grid">
          ${filledPhotos.map((p) => `<div class="pbox"><img src="${p.src}" /><div class="pcap">${esc(p.label)}</div></div>`).join('')}
        </div>` : ''}
      <div class="sig-row">
        <div class="sig-col">
          <div>Mengetahui,<br/><strong>Ketua P2SP</strong></div>
          <div class="sig-box">${ttdK ? `<img src="${ttdK}" alt="TTD Ketua" />` : (rev.sigKetuaMode === 'none' ? '' : '<span style="color:#94A3B8;font-style:italic">[TTD Bawaan Template]</span>')}</div>
          <div><strong>${esc(rev.ketua || '( .............................. )')}</strong></div>
        </div>
        <div class="sig-col">
          <div>Diperiksa Oleh,<br/><strong>Pengawas Lapangan</strong></div>
          <div class="sig-box">${ttdP ? `<img src="${ttdP}" alt="TTD Pengawas" />` : (rev.sigPengawasMode === 'none' ? '' : '<span style="color:#94A3B8;font-style:italic">[TTD Bawaan Template]</span>')}</div>
          <div><strong>${esc(rev.pengawas || '( .............................. )')}</strong></div>
        </div>
      </div>`;
  }

  function exportRevitalisasi(client, activeSlotsFn, { dayIndex = null, format = 'pdf' } = {}) {
    const rev = client.workspace.revitalisasi;
    const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
    const htmlParts = indices.map((i, idx) =>
      `${idx > 0 ? '<div class="page-break"></div>' : ''}${buildRevitDayHtml(client, rev, i, activeSlotsFn(i), { includePhotos: format === 'pdf' })}`
    ).join('');
    const label = dayIndex != null ? `Revitalisasi_M${rev.minggu}_H${dayIndex + 1}` : `Revitalisasi_M${rev.minggu}_Lengkap`;
    if (format === 'xls') {
      downloadExcelHtml(`${label}.xls`, label, htmlParts);
    } else {
      openPrintWindow(label, htmlParts);
    }
  }

  function exportRehab(client, { dayIndex = null, format = 'pdf' } = {}) {
    const { HARI_NAMA, mondayOf, addDays, formatDisplayDateId } = global.SiteApi;
    const reh = client.workspace.rehabilitasi;
    const headerHtml = `
      <h1>LAPORAN REHABILITASI / PEMELIHARAAN — MINGGU ${esc(reh.minggu)}</h1>
      <table class="meta">
        <tr><td><strong>Instansi</strong></td><td>: ${esc(reh.instansi)}</td><td><strong>No. SPK</strong></td><td>: ${esc(reh.nomorSpk)}</td></tr>
        <tr><td><strong>Pekerjaan</strong></td><td>: ${esc(reh.namaPekerjaan)}</td><td><strong>Nilai Kontrak</strong></td><td>: ${esc(reh.nilaiKontrak)}</td></tr>
        <tr><td><strong>Lokasi</strong></td><td>: ${esc(reh.lokasi)} (${esc(reh.tahun)})</td><td><strong>Pelaksana</strong></td><td>: ${esc(reh.pelaksana)}</td></tr>
      </table>`;

    const indices = dayIndex != null ? [dayIndex] : [0, 1, 2, 3, 4, 5, 6];
    const daysHtml = indices.map((i) => {
      const d = reh.days[i] || {};
      const dt = addDays(mondayOf(reh.mulai), i);
      const photos = format === 'pdf'
        ? (reh.photoLabels || []).map((lbl, si) => ({ lbl, src: photoSrcOf(client, 'rehab', `rehab_H${i + 1}_${si + 1}`) })).filter((x) => x.src)
        : [];
      return `
        <h2>${esc(HARI_NAMA[i])} (${esc(formatDisplayDateId(dt))}) ${d.isLibur ? '— HARI LIBUR' : ''}</h2>
        <table class="grid">
          <tr><th style="width:140px">Tenaga Kerja</th><td>${esc((d.workers || []).map((w) => `${w.name}: ${w.count}`).join(', ') || '-')}</td></tr>
          <tr><th>Cuaca</th><td>Baik: ${esc(d.cuacaBaik || '-')} | Hujan: ${esc(d.cuacaHujan || '-')}</td></tr>
          <tr><th>Kegiatan</th><td>${esc((d.activities || []).join('; ') || '-')}</td></tr>
          <tr><th>Bahan &amp; Alat</th><td>Bahan: ${esc((d.materials || []).map((m) => `${m.jenis} (${m.diterima} ${m.satuan})`).join(', ') || '-')} | Alat: ${esc((d.tools || []).join(', ') || '-')}</td></tr>
          <tr><th>Catatan</th><td>${esc(d.catatan || '-')}</td></tr>
        </table>
        ${photos.length ? `<div class="photo-grid">${photos.map((p) => `<div class="pbox"><img src="${p.src}" /><div class="pcap">${esc(p.lbl)}</div></div>`).join('')}</div>` : ''}`;
    }).join('');

    const title = `Rehabilitasi_M${reh.minggu}${dayIndex != null ? `_H${dayIndex + 1}` : ''}`;
    if (format === 'xls') downloadExcelHtml(`${title}.xls`, title, headerHtml + daysHtml);
    else openPrintWindow(title, headerHtml + daysHtml);
  }

  function exportDailyDoc(client, { format = 'pdf' } = {}) {
    const dd = client.workspace.dailyDoc;
    const { formatDisplayDateId } = global.SiteApi;
    const pagesHtml = (dd.pages || []).map((pg, idx) => `
      ${idx > 0 ? '<div class="page-break"></div>' : ''}
      <h1>DOKUMENTASI KEGIATAN HARIAN</h1>
      <table class="meta">
        <tr><td><strong>Pekerjaan</strong></td><td>: ${esc(dd.pekerjaan)}</td><td><strong>Tanggal</strong></td><td>: ${esc(formatDisplayDateId(dd.tanggal))}</td></tr>
        <tr><td><strong>Lokasi</strong></td><td>: ${esc(dd.lokasi)} (${esc(dd.tahun)})</td><td><strong>Halaman</strong></td><td>: ${esc(pg.pageIndex)} — ${esc(pg.sectionTitle)}</td></tr>
      </table>
      ${format === 'pdf'
        ? `<div class="photo-grid cols3">${pg.slots.map((s, si) => {
            const src = photoSrcOf(client, 'daily_doc', s.slotId);
            return `<div class="pbox">${src ? `<img src="${src}" />` : '<div style="height:100px;background:#F1F5F9;display:flex;align-items:center;justify-content:center;color:#94A3B8">Kosong</div>'}<div class="pcap">${esc(s.caption || `Foto ${si + 1}`)}</div>${s.note ? `<div class="pnote">${esc(s.note)}</div>` : ''}</div>`;
          }).join('')}</div>`
        : `<table class="grid"><thead><tr><th>No</th><th>Slot</th><th>Keterangan</th><th>Catatan</th></tr></thead><tbody>${pg.slots.map((s, si) => `<tr><td>${si + 1}</td><td>${esc(s.slotId)}</td><td>${esc(s.caption)}</td><td>${esc(s.note)}</td></tr>`).join('')}</tbody></table>`
      }`).join('');
    const title = `Dokumentasi_Harian_${dd.tanggal}`;
    if (format === 'xls') downloadExcelHtml(`${title}.xls`, title, pagesHtml);
    else openPrintWindow(title, pagesHtml);
  }

  function exportP050100(client, { format = 'pdf' } = {}) {
    const p0 = client.workspace.progress050100;
    const { formatDisplayDateId } = global.SiteApi;
    const hdr = p0.colHeaders || ['0%', '50%', '100%'];
    const pagesHtml = (p0.pages || []).map((pg, idx) => `
      ${idx > 0 ? '<div class="page-break"></div>' : ''}
      <h1>DOKUMENTASI PROGRES FISIK 0% 50% 100%</h1>
      <table class="meta">
        <tr><td><strong>Pekerjaan</strong></td><td>: ${esc(p0.pekerjaan)}</td><td><strong>Tanggal</strong></td><td>: ${esc(formatDisplayDateId(p0.tanggal))}</td></tr>
        <tr><td><strong>Lokasi</strong></td><td>: ${esc(p0.lokasi)} (${esc(p0.tahun)})</td><td><strong>Halaman</strong></td><td>: ${esc(pg.pageIndex)}</td></tr>
      </table>
      <table class="grid">
        <thead><tr><th style="width:110px">Titik</th><th>${esc(hdr[0])}</th><th>${esc(hdr[1])}</th><th>${esc(hdr[2])}</th></tr></thead>
        <tbody>
          ${(pg.titiks || []).map((t) => `
            <tr>
              <td><strong>${esc(t.label)}</strong></td>
              ${[t.slotCol1, t.slotCol2, t.slotCol3].map((sid) => {
                const src = format === 'pdf' ? photoSrcOf(client, 'p050100', sid) : '';
                return `<td>${src ? `<img src="${src}" style="width:100%;max-height:130px;object-fit:cover;border-radius:4px" />` : esc(sid)}</td>`;
              }).join('')}
            </tr>`).join('')}
        </tbody>
      </table>`).join('');
    const title = `Dokumentasi_0_50_100_${p0.tanggal}`;
    if (format === 'xls') downloadExcelHtml(`${title}.xls`, title, pagesHtml);
    else openPrintWindow(title, pagesHtml);
  }

  function exportCustomFree(client, cp, { format = 'pdf' } = {}) {
    const data = cp.customData || {};
    const cols = data.columns || [];
    const rows = data.rows || [];
    const scope = `custom/${cp.id}`;
    const photos = format === 'pdf'
      ? (data.photoLabels || []).map((lbl, i) => ({ lbl, src: photoSrcOf(client, scope, `custom_${cp.id}_${i + 1}`) })).filter((x) => x.src)
      : [];
    const html = `
      <h1>${esc(cp.name)}</h1>
      <table class="meta">
        <tr><td><strong>Instansi</strong></td><td>: ${esc(cp.institution || '-')}</td><td><strong>Minggu Ke</strong></td><td>: ${esc(data.weekNumber || 1)}</td></tr>
        <tr><td><strong>Catatan</strong></td><td colspan="3">: ${esc(data.notes || '-')}</td></tr>
      </table>
      <table class="grid">
        <thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((r) => `<tr>${cols.map((_, ci) => `<td>${esc(r[ci] || '')}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
      ${photos.length ? `<h2>Dokumentasi Foto</h2><div class="photo-grid">${photos.map((p) => `<div class="pbox"><img src="${p.src}" /><div class="pcap">${esc(p.lbl)}</div></div>`).join('')}</div>` : ''}
      <div class="sig-row">
        <div class="sig-col"><strong>Ketua / Pelaksana</strong><div class="sig-box"></div><div>${esc(data.leaderName || '( ...................... )')}</div></div>
        <div class="sig-col"><strong>Pengawas</strong><div class="sig-box"></div><div>${esc(data.supervisorName || '( ...................... )')}</div></div>
      </div>`;
    const title = `Custom_${cp.name.replace(/[^\w-]+/g, '_')}`;
    if (format === 'xls') downloadExcelHtml(`${title}.xls`, title, html);
    else openPrintWindow(title, html);
  }

  global.SiteExport = {
    openPrintWindow,
    downloadExcelHtml,
    downloadBlob,
    exportRevitalisasi,
    exportRehab,
    exportDailyDoc,
    exportP050100,
    exportCustomFree,
  };
})(window);
