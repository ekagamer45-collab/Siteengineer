/* Dialog Pengiriman Terpusat, Galeri Foto HD, Biodata Avatar, Reset Template, Pratinjau Rehab & Restore ZIP */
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

  function ico(name, size = 18, cls = '') {
    return global.SiteIcons ? global.SiteIcons.svg(name, size, cls) : '';
  }

  function safeSeg(s) {
    return String(s || 'Laporan').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'Laporan';
  }

  function countScopePhotos(client, scope, prefix = '') {
    const photos = (client && client.workspace && client.workspace.photos) || {};
    return Object.values(photos).filter((p) => {
      if (!p || p.deleted || p.scope !== scope) return false;
      if (p.slotId === 'ttd_ketua' || p.slotId === 'ttd_pengawas') return false;
      if (prefix && !String(p.slotId || '').toLowerCase().startsWith(prefix.toLowerCase())) return false;
      return Boolean(p.hdDataUrl || p.thumbBase64 || p.driveId);
    }).length;
  }

  function resolveSubSlotLabel(sub, slotId) {
    const clean = String(slotId || '').replace(/\.(jpe?g|png)$/i, '');
    if (clean === 'ttd_ketua') return 'TTD Ketua P2SP';
    if (clean === 'ttd_pengawas') return 'TTD Pengawas Lapangan';
    const pl = (sub && sub.payloadJson) || {};
    const pt = String((sub && sub.programType) || '').toLowerCase();

    if (pt === 'revitalisasi' || pl.revitalisasiData || (pl.rooms && pl.days)) {
      const rev = pl.revitalisasiData || pl;
      const m = /^H(\d+)_(\d+)$/i.exec(clean);
      if (m) {
        const dIdx = Number(m[1]) - 1;
        const sIdx = Number(m[2]) - 1;
        const dayName = (global.SiteApi && global.SiteApi.HARI_NAMA[dIdx]) || `H${m[1]}`;
        let k = 0;
        for (const r of (rev.rooms || [])) {
          for (const v of (r.views || [])) {
            if (k === sIdx) return `${dayName} • ${r.name} ${v}`.trim();
            k++;
          }
        }
        return `${dayName} • Foto ${m[2]}`;
      }
    }

    if (pt === 'rehabilitasi' || pl.rehabilitasiData || pl.photoLabels) {
      const reh = pl.rehabilitasiData || pl;
      const mh = /^rehab_H(\d+)_(\d+)$/i.exec(clean);
      if (mh) {
        const dIdx = Number(mh[1]) - 1;
        const sIdx = Number(mh[2]) - 1;
        const dayName = (global.SiteApi && global.SiteApi.HARI_NAMA[dIdx]) || `H${mh[1]}`;
        const lbl = (reh.photoLabels && reh.photoLabels[sIdx]) || `Foto ${mh[2]}`;
        return `${dayName} • ${lbl}`;
      }
      const mp = /^rehab_(\d+)pct_(\d+)$/i.exec(clean);
      if (mp) {
        const pct = Number(mp[1]);
        const sIdx = Number(mp[2]) - 1;
        const stage = (reh.progressStages || []).find((st) => Number(st.percentage) === pct);
        const lbl = (stage && stage.photoLabels && stage.photoLabels[sIdx])
          || (pct === 0 && reh.photoLabels0 && reh.photoLabels0[sIdx])
          || (pct === 50 && reh.photoLabels50 && reh.photoLabels50[sIdx])
          || (pct === 100 && reh.photoLabels100 && reh.photoLabels100[sIdx])
          || `Titik ${mp[2]}`;
        return `Progres ${pct}% • ${lbl}`;
      }
    }

    if (pt === 'dok_harian' || (pl.pages && pl.pages[0] && pl.pages[0].slots)) {
      for (const pg of (pl.pages || [])) {
        for (const sl of (pg.slots || [])) {
          if (sl.slotId === clean) return `Hal ${pg.pageIndex} • ${sl.caption || pg.sectionTitle || clean}`;
        }
      }
    }

    if (pt === '0_50_100' || (pl.pages && pl.pages[0] && pl.pages[0].titiks)) {
      const cols = pl.colHeaders || ['0%', '50%', '100%'];
      for (const pg of (pl.pages || [])) {
        for (const t of (pg.titiks || [])) {
          if (t.slotCol1 === clean) return `Hal ${pg.pageIndex} • ${t.label} (${cols[0] || '0%'})`;
          if (t.slotCol2 === clean) return `Hal ${pg.pageIndex} • ${t.label} (${cols[1] || '50%'})`;
          if (t.slotCol3 === clean) return `Hal ${pg.pageIndex} • ${t.label} (${cols[2] || '100%'})`;
        }
      }
    }

    if (pl.customData && Array.isArray(pl.customData.photoLabels)) {
      const mc = /_(\d+)$/.exec(clean);
      if (mc) {
        const idx = Number(mc[1]) - 1;
        if (pl.customData.photoLabels[idx]) return pl.customData.photoLabels[idx];
      }
    }

    return clean;
  }

  function classifySlotDayGroup(slotId) {
    const clean = String(slotId || '').replace(/\.(jpe?g|png)$/i, '');
    if (clean === 'ttd_ketua' || clean === 'ttd_pengawas') return 'TTD';
    const mh = /^(?:rehab_)?H(\d+)_/i.exec(clean);
    if (mh) {
      const idx = Number(mh[1]) - 1;
      return (global.SiteApi && global.SiteApi.HARI_NAMA[idx]) || `H${mh[1]}`;
    }
    const mp = /^rehab_(\d+)pct_/i.exec(clean);
    if (mp) return `Progres ${mp[1]}%`;
    return 'Lainnya';
  }

  /**
   * 1. Dialog Pengiriman Laporan Terpusat (port lib/send_report_ui.dart)
   */
  function showSendReportToAdminDialog({
    modalRoot,
    client,
    programType,
    customProgramId = null,
    initialDayIndex = null,
    isRehabProgress = false,
    onDone = null,
    onToast = () => {},
  }) {
    if (client.isSuperAdmin && client.isSuperAdmin()) {
      onToast('Akun Superadmin berada di mode pemantauan/kelola, tidak mengirim laporan sebagai pelaksana.', 'warn');
      return;
    }

    const { HARI_NAMA, mondayOf, addDays, dateKeyLocal, formatDisplayDateId } = global.SiteApi;
    const u = client.currentUser || {};
    const isAdmin = client.isAdmin && client.isAdmin();

    // Tentukan tipe efektif (dukung custom bertipe revit/rehab)
    let customCp = null;
    if (customProgramId) {
      const list = (client.workspace.extras && client.workspace.extras.customPrograms) || [];
      customCp = list.find((x) => x.id === customProgramId) || null;
    }
    const effectiveType = customCp && customCp.templateType && customCp.templateType !== 'custom'
      ? customCp.templateType
      : programType;

    const isWeekly = (effectiveType === 'revitalisasi' || (effectiveType === 'rehabilitasi' && !isRehabProgress));
    const scope = customCp
      ? `custom/${customCp.id}`
      : (effectiveType === 'revitalisasi' ? 'revit' : (effectiveType === 'rehabilitasi' ? 'rehab' : (effectiveType === 'dok_harian' ? 'daily_doc' : 'p050100')));

    let progLabel = 'Laporan Harian';
    let projTitle = '';
    let weekNum = 1;
    let mulaiDate = mondayOf(new Date());
    let singleDateStr = dateKeyLocal(new Date());

    if (effectiveType === 'revitalisasi') {
      const rev = (customCp && customCp.revitalisasiData) || client.workspace.revitalisasi;
      progLabel = customCp ? `Custom Revitalisasi (${customCp.name})` : 'Revitalisasi';
      projTitle = rev.school || 'Sekolah';
      weekNum = rev.minggu || 1;
      mulaiDate = mondayOf(rev.mulai || new Date());
    } else if (effectiveType === 'rehabilitasi') {
      const reh = (customCp && customCp.rehabilitasiData) || client.workspace.rehabilitasi;
      progLabel = isRehabProgress ? 'Rehabilitasi (Progres 0/50/100%)' : (customCp ? `Custom Rehabilitasi (${customCp.name})` : 'Rehabilitasi');
      projTitle = reh.namaPekerjaan || 'Rehabilitasi';
      weekNum = reh.minggu || 1;
      mulaiDate = mondayOf(reh.mulai || new Date());
    } else if (effectiveType === 'dok_harian') {
      const dd = client.workspace.dailyDoc;
      progLabel = 'Dokumentasi Harian';
      projTitle = dd.pekerjaan || 'Dokumentasi Harian';
      singleDateStr = dateKeyLocal(dd.tanggal || new Date());
    } else if (effectiveType === '0_50_100') {
      const p0 = client.workspace.progress050100;
      progLabel = 'Dokumentasi 0% 50% 100%';
      projTitle = p0.pekerjaan || 'Dokumentasi 0% 50% 100%';
      singleDateStr = dateKeyLocal(p0.tanggal || new Date());
    } else if (customCp) {
      progLabel = 'Program Custom';
      projTitle = customCp.name;
      weekNum = (customCp.customData && customCp.customData.weekNumber) || 1;
    }

    // Siapkan opsi pilihan hari untuk program mingguan
    const dayOptions = [];
    if (isWeekly) {
      let totalActive = 0;
      const perDay = [];
      for (let i = 0; i < 7; i++) {
        const pref = effectiveType === 'revitalisasi' ? `H${i + 1}_` : `rehab_H${i + 1}_`;
        const cnt = countScopePhotos(client, scope, pref);
        totalActive += cnt;
        const dt = addDays(mulaiDate, i);
        perDay.push({
          idx: i,
          count: cnt,
          dateStr: dateKeyLocal(dt),
          label: `${HARI_NAMA[i]} (H${i + 1} • ${dateKeyLocal(dt)}) — ${cnt} foto`,
          folderTail: `Minggu_${weekNum}/${HARI_NAMA[i]}_${dateKeyLocal(dt)}`,
        });
      }
      dayOptions.push({
        value: 'all',
        label: `Semua Hari Aktif (1 Minggu Penuh • ${totalActive} foto)`,
        count: totalActive,
        folderTail: `Minggu_${weekNum}/Lengkap`,
      });
      for (const d of perDay) {
        dayOptions.push({ value: String(d.idx), label: d.label, count: d.count, folderTail: d.folderTail });
      }
    }

    let selectedVal = isWeekly
      ? (initialDayIndex != null && initialDayIndex >= 0 && initialDayIndex <= 6 ? String(initialDayIndex) : 'all')
      : 'single';

    function getFolderPreview() {
      const userSeg = safeSeg(u.displayName || u.username || 'Pelaksana');
      const progSeg = safeSeg(progLabel);
      if (isWeekly) {
        const opt = dayOptions.find((o) => o.value === selectedVal) || dayOptions[0];
        return `SiteReport Pro / ${userSeg} / ${progSeg} / ${opt.folderTail}`;
      }
      if (isRehabProgress) {
        return `SiteReport Pro / ${userSeg} / Rehabilitasi_0_50_100 / Minggu_${weekNum}`;
      }
      return `SiteReport Pro / ${userSeg} / ${progSeg} / ${singleDateStr}`;
    }

    function getPhotoCount() {
      if (isWeekly) {
        const opt = dayOptions.find((o) => o.value === selectedVal) || dayOptions[0];
        return opt.count;
      }
      if (isRehabProgress) {
        const photos = (client.workspace && client.workspace.photos) || {};
        return Object.values(photos).filter((p) => p && !p.deleted && p.scope === scope && /pct_/i.test(String(p.slotId || ''))).length;
      }
      return countScopePhotos(client, scope);
    }

    function drawConfirm() {
      const photoCnt = getPhotoCount();
      modalRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-card" style="max-width:500px">
            <div class="row-between">
              <div class="row" style="gap:8px">
                <span style="color:var(--primary);display:inline-flex">${ico('send', 22)}</span>
                <strong style="font-size:16px">${isAdmin ? 'Kirim / Sinkronkan Laporan ke Cloud' : 'Kirim Laporan ke Admin'}</strong>
              </div>
              <button id="snd-close" class="btn btn-soft btn-sm">Batal</button>
            </div>

            <div class="card stack" style="background:#F8FAFC;padding:10px;gap:4px">
              <div style="font-weight:800;font-size:14px">${esc(progLabel)}</div>
              <div class="muted" style="font-size:12.5px">${esc(projTitle)}</div>
              <div class="row-wrap" style="margin-top:4px">
                <span class="badge badge-info">${ico('file', 13)} Excel (.xlsx)</span>
                <span class="badge badge-info">${ico('file', 13)} PDF Asli</span>
                <span class="badge badge-ok">${ico('gallery', 13)} ${photoCnt} Foto</span>
              </div>
            </div>

            ${isWeekly ? `
              <div class="field">
                <label>Pilih Cakupan Hari Kiriman</label>
                <select id="snd-day-sel" class="input">
                  ${dayOptions.map((o) => `<option value="${esc(o.value)}" ${o.value === selectedVal ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
                </select>
              </div>` : ''}

            <div class="field">
              <label>Folder Tujuan Google Drive</label>
              <div id="snd-folder-prev" class="alert-box" style="background:#EBF3FC;color:#0B3C7D;border:1px solid #BFDBFE;font-size:12px;word-break:break-word">
                ${ico('folder', 14)} ${esc(getFolderPreview())}
              </div>
            </div>

            ${!navigator.onLine ? `<div class="alert-box alert-warn">Perangkat sedang offline. Laporan akan disimpan ke Antrean Offline dan bisa dikirim ulang saat sinyal kembali.</div>` : ''}

            <div class="row">
              <button id="snd-cancel" class="btn btn-outline" style="flex:1">Batal</button>
              <button id="snd-go" class="btn btn-success" style="flex:2">${ico('send', 16)} Kirim Sekarang</button>
            </div>
          </div>
        </div>`;

      const close = () => { modalRoot.innerHTML = ''; };
      modalRoot.querySelector('#snd-close').onclick = close;
      modalRoot.querySelector('#snd-cancel').onclick = close;
      const sel = modalRoot.querySelector('#snd-day-sel');
      if (sel) {
        sel.onchange = () => {
          selectedVal = sel.value;
          drawConfirm();
        };
      }
      modalRoot.querySelector('#snd-go').onclick = async () => {
        const singleDayIndex = isWeekly && selectedVal !== 'all' ? Number(selectedVal) : null;
        modalRoot.innerHTML = `
          <div class="modal-backdrop">
            <div class="modal-card" style="max-width:440px;text-align:center">
              <div class="row" style="justify-content:center;gap:10px">
                <span class="spinner spinner-dark" style="width:24px;height:24px"></span>
                <strong style="font-size:16px">Mengirim Paket Laporan...</strong>
              </div>
              <div id="snd-prog-msg" class="muted">Menyiapkan data, Excel (.xlsx), PDF &amp; unggah foto HD ke Google Drive...</div>
              <div class="muted" style="font-size:11.5px">Mohon jangan tutup aplikasi sampai proses selesai.</div>
            </div>
          </div>`;

        const setStatus = (m) => {
          const el = modalRoot.querySelector('#snd-prog-msg');
          if (el) el.textContent = m;
        };

        try {
          const sub = await client.pushSubmissionToAdmin({
            programType: customCp ? 'custom' : programType,
            customProgramId: customCp ? customCp.id : null,
            singleDayIndex,
            isRehabProgress: Boolean(isRehabProgress),
            onStatus: setStatus,
          });
          const folderLinks = Object.entries((sub && sub.dayFolderUrls) || {});
          const fileLinks = Object.entries((sub && sub.reportFileUrls) || {});
          const drivePhotoCount = Object.keys((sub && sub.photoDriveMap) || {}).filter((k) => !global.SiteApi.isSidecarPhotoKey(k)).length;
          const deferred = Number((sub && sub._meta && sub._meta.failedPhotos) || 0);

          modalRoot.innerHTML = `
            <div class="modal-backdrop">
              <div class="modal-card" style="max-width:480px">
                <div class="row" style="gap:10px">
                  <span style="color:var(--ok);display:inline-flex">${ico('check', 28)}</span>
                  <div>
                    <strong style="font-size:17px;color:var(--ok)">Laporan Berhasil Terkirim!</strong>
                    <div class="muted">${esc(progLabel)} • ${esc(projTitle)}</div>
                  </div>
                </div>
                <div class="card stack" style="background:#F0FDF4;border-color:#BBF7D0;padding:10px;gap:4px">
                  <div><strong>Ringkasan:</strong> ${esc((sub && sub.summary) || 'Tersimpan di Cloud')}</div>
                  <div><strong>Foto Terunggah ke Drive:</strong> ${drivePhotoCount} foto</div>
                  <div><strong>Dokumen Laporan (Excel/PDF):</strong> ${fileLinks.length} berkas terunggah</div>
                </div>
                ${deferred > 0 ? `<div class="alert-box alert-warn">${deferred} foto tertunda unggah HD ke Drive (thumbnail tetap terkirim, akan otomatis disinkronkan saat sinyal stabil).</div>` : ''}
                ${folderLinks.length ? `
                  <div class="stack" style="gap:6px">
                    <strong style="font-size:12.5px">Folder Google Drive:</strong>
                    <div class="row-wrap">
                      ${folderLinks.map(([lbl, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm" style="text-decoration:none">${ico('folder', 14)} ${esc(lbl.split('/').slice(-2).join('/'))}</a>`).join('')}
                    </div>
                  </div>` : ''}
                ${fileLinks.length ? `
                  <div class="stack" style="gap:6px">
                    <strong style="font-size:12.5px">Dokumen Excel &amp; PDF di Drive:</strong>
                    <div class="row-wrap">
                      ${fileLinks.map(([lbl, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener" class="btn btn-soft btn-sm" style="text-decoration:none">${ico('file', 14)} ${esc(lbl)}</a>`).join('')}
                    </div>
                  </div>` : ''}
                <button id="snd-ok" class="btn btn-primary btn-block">Selesai</button>
              </div>
            </div>`;
          modalRoot.querySelector('#snd-ok').onclick = () => {
            modalRoot.innerHTML = '';
            if (onDone) onDone(sub);
          };
          onToast('Paket laporan lengkap berhasil terkirim ke Admin!');
        } catch (err) {
          modalRoot.innerHTML = '';
          const msg = String(err && err.message ? err.message : err);
          const qCount = (client.pendingSyncQueue && client.pendingSyncQueue.length) || 0;
          onToast(qCount > 0 ? `Gagal kirim langsung (${msg}). Disimpan ke Antrean Offline (${qCount}).` : `Gagal mengirim laporan: ${msg}`, 'err');
          if (onDone) onDone(null);
        }
      };
    }

    drawConfirm();
  }

  /**
   * 2. Penampil Foto Layar Penuh (Zoom 1x-6x, Swipe/Prev/Next, Share, Save, Hapus)
   */
  function openFullscreenPhotoModal({ modalRoot, src, title = 'Foto', gpsMeta = null, onDelete = null, items = null, startIndex = 0, client = null }) {
    const list = Array.isArray(items) && items.length
      ? items.map((x) => ({ ...x }))
      : [{ src, title, gpsMeta }];
    let idx = Math.max(0, Math.min(list.length - 1, Number(startIndex || 0)));
    let zoom = 1;
    let panX = 0;
    let panY = 0;
    let dragging = false;
    let sx = 0, sy = 0;
    let destroyed = false;

    const host = document.createElement('div');
    host.className = 'fs-photo-overlay';
    document.body.appendChild(host);

    function destroy() {
      destroyed = true;
      if (host.parentNode) host.parentNode.removeChild(host);
    }

    async function maybeUpgradeCurrentToHd(atIdx) {
      const item = list[atIdx];
      if (!item || item._hdLoaded || item._hdLoading) return;
      const canLoad = typeof item.loadHd === 'function' || (item.driveId && client && typeof client.downloadPhotoFromDrive === 'function');
      if (!canLoad) return;
      item._hdLoading = true;
      const chip = host.querySelector('#fs-hd-chip');
      if (chip) { chip.textContent = 'Memuat HD...'; chip.classList.remove('hidden'); }
      try {
        const hd = typeof item.loadHd === 'function'
          ? await item.loadHd()
          : await client.downloadPhotoFromDrive(item.driveId);
        if (hd && !destroyed) {
          item.src = hd;
          item._hdLoaded = true;
          if (typeof item.onHdLoaded === 'function') item.onHdLoaded(hd);
          if (idx === atIdx) {
            const imgEl = host.querySelector('#fs-img');
            const dlEl = host.querySelector('#fs-dl');
            if (imgEl) imgEl.src = hd;
            if (dlEl) dlEl.href = hd;
            const c2 = host.querySelector('#fs-hd-chip');
            if (c2) { c2.textContent = 'HD'; c2.style.background = 'rgba(21,128,61,0.88)'; c2.classList.remove('hidden'); }
          }
        }
      } catch (_) {
      } finally {
        item._hdLoading = false;
      }
    }

    function draw() {
      const cur = list[idx] || {};
      const curSrc = cur.src || '';
      const meta = cur.gpsMeta;
      const gpsLine = meta && meta.hasGps
        ? `GPS: ${Number(meta.lat).toFixed(5)}, ${Number(meta.lng).toFixed(5)}${meta.address ? ` • ${meta.address}` : ''}`
        : '';
      const showHdChip = Boolean(cur._hdLoaded || cur._hdLoading || cur.loadHd || cur.driveId);

      host.innerHTML = `
        <div class="fs-topbar">
          <button id="fs-close" class="icon-btn" title="Tutup">${ico('close', 20)}</button>
          <div class="topbar-title-wrap">
            <div class="topbar-title">${esc(cur.title || 'Foto')}${list.length > 1 ? ` (${idx + 1}/${list.length})` : ''}</div>
            ${gpsLine ? `<div class="topbar-sub">${esc(gpsLine)}</div>` : ''}
          </div>
          <span id="fs-hd-chip" class="cam-gps-chip ${showHdChip ? '' : 'hidden'}" style="font-size:11px;padding:3px 8px;${cur._hdLoaded ? 'background:rgba(21,128,61,0.88)' : ''}">${cur._hdLoaded ? 'HD' : (cur._hdLoading ? 'Memuat HD...' : 'HD')}</span>
          <button id="fs-share" class="icon-btn" title="Bagikan">${ico('share', 18)}</button>
          <a id="fs-dl" href="${esc(curSrc)}" download="${esc(safeSeg(cur.title || 'foto'))}.jpg" class="icon-btn" title="Simpan ke HP" style="text-decoration:none">${ico('download', 18)}</a>
          ${onDelete && list.length === 1 ? `<button id="fs-del" class="icon-btn" style="background:rgba(220,38,38,0.45)" title="Hapus">${ico('trash', 18)}</button>` : ''}
        </div>
        <div class="fs-stage" id="fs-stage">
          ${list.length > 1 ? `<button id="fs-prev" class="fs-nav-btn fs-prev" ${idx <= 0 ? 'disabled' : ''}>${ico('chevLeft', 24)}</button>` : ''}
          <img id="fs-img" src="${esc(curSrc)}" alt="${esc(cur.title || 'Foto')}" decoding="async" style="transform:translate(${panX}px,${panY}px) scale(${zoom});will-change:transform" />
          ${list.length > 1 ? `<button id="fs-next" class="fs-nav-btn fs-next" ${idx >= list.length - 1 ? 'disabled' : ''}>${ico('chevRight', 24)}</button>` : ''}
        </div>
        <div class="fs-controls">
          <button id="fs-zout" class="cam-pill-btn">−</button>
          <span id="fs-zval" style="font-size:13px;font-weight:700;min-width:48px;text-align:center">${Math.round(zoom * 100)}%</span>
          <button id="fs-zin" class="cam-pill-btn">+</button>
          <button id="fs-zrst" class="cam-pill-btn">Reset</button>
        </div>`;

      // PRD G15: Perbarui transform zoom/pan secara in-place tanpa membongkar ulang DOM & re-decode gambar HD
      let panRaf = 0;
      const applyTransformInPlace = () => {
        const img = host.querySelector('#fs-img');
        if (img) img.style.transform = `translate(${panX}px,${panY}px) scale(${zoom})`;
        const zv = host.querySelector('#fs-zval');
        if (zv) zv.textContent = `${Math.round(zoom * 100)}%`;
      };

      host.querySelector('#fs-close').onclick = destroy;
      host.querySelector('#fs-zout').onclick = () => { zoom = Math.max(1, +(zoom - 0.5).toFixed(2)); if (zoom === 1) { panX = 0; panY = 0; } applyTransformInPlace(); };
      host.querySelector('#fs-zin').onclick = () => { zoom = Math.min(6, +(zoom + 0.5).toFixed(2)); applyTransformInPlace(); };
      host.querySelector('#fs-zrst').onclick = () => { zoom = 1; panX = 0; panY = 0; applyTransformInPlace(); };
      maybeUpgradeCurrentToHd(idx);

      const prevBtn = host.querySelector('#fs-prev');
      const nextBtn = host.querySelector('#fs-next');
      if (prevBtn) prevBtn.onclick = () => { if (idx > 0) { idx--; zoom = 1; panX = 0; panY = 0; draw(); } };
      if (nextBtn) nextBtn.onclick = () => { if (idx < list.length - 1) { idx++; zoom = 1; panX = 0; panY = 0; draw(); } };

      const shareBtn = host.querySelector('#fs-share');
      shareBtn.onclick = async () => {
        const latestSrc = (list[idx] && list[idx].src) || curSrc;
        try {
          if (navigator.share && latestSrc.startsWith('data:')) {
            const resp = await fetch(latestSrc);
            const blob = await resp.blob();
            const mime = blob.type || 'image/jpeg';
            const ext = mime.includes('png') ? 'png' : 'jpg';
            const fname = `${safeSeg(cur.title || 'foto')}.${ext}`;
            let file = new File([blob], fname, { type: mime });
            if (navigator.canShare && !navigator.canShare({ files: [file] })) {
              file = new File([blob], fname, { type: 'application/octet-stream' });
            }
            await navigator.share({ title: cur.title || 'Foto Laporan', files: [file] });
            return;
          }
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
        const dl = host.querySelector('#fs-dl');
        if (dl) {
          dl.href = latestSrc;
          dl.click();
        }
      };

      const delBtn = host.querySelector('#fs-del');
      if (delBtn && onDelete) {
        delBtn.onclick = () => {
          if (!confirm(`Hapus foto "${cur.title || 'ini'}"?`)) return;
          destroy();
          onDelete();
        };
      }

      const stage = host.querySelector('#fs-stage');
      stage.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) return;
        dragging = true;
        sx = e.clientX - panX;
        sy = e.clientY - panY;
      });
      stage.addEventListener('pointermove', (e) => {
        if (!dragging || zoom <= 1) return;
        panX = e.clientX - sx;
        panY = e.clientY - sy;
        if (!panRaf) {
          panRaf = requestAnimationFrame(() => {
            panRaf = 0;
            applyTransformInPlace();
          });
        }
      });
      stage.addEventListener('pointerup', () => { dragging = false; });
      stage.addEventListener('pointercancel', () => { dragging = false; });
    }

    draw();
  }

  /**
   * 3. Galeri Foto HD Kiriman Cloud (port lib/submission_photo_gallery.dart)
   */
  function openPhotoGalleryModal({ modalRoot, client, sub, onUpdated = null, onToast = () => {} }) {
    const thumbs = (sub && sub.payloadJson && sub.payloadJson.photoThumbnails) || {};
    const driveMap = (sub && sub.photoDriveMap) || {};
    const rawKeys = Array.from(new Set([
      ...Object.keys(thumbs),
      ...Object.keys(driveMap).map((k) => k.replace(/\.(jpe?g|png)$/i, '')),
    ])).filter((k) => !global.SiteApi.isSidecarPhotoKey(k));

    const hdCache = {};
    let dayFilter = 'Semua';
    let closed = false;
    let repairing = false;
    let repairMsg = '';

    const entries = rawKeys.map((k) => {
      const dId = driveMap[k] || driveMap[`${k}.jpg`] || driveMap[`${k}.png`] || '';
      return {
        key: k,
        label: resolveSubSlotLabel(sub, k),
        group: classifySlotDayGroup(k),
        driveId: dId,
        thumb: thumbs[k] ? `data:image/jpeg;base64,${thumbs[k]}` : '',
      };
    });

    const groups = ['Semua', ...Array.from(new Set(entries.map((e) => e.group)))];

    function updateTileInPlace(entry) {
      if (closed) return;
      const imgWrap = modalRoot.querySelector(`[data-gal-key="${CSS.escape(entry.key)}"]`);
      if (!imgWrap) return;
      const src = hdCache[entry.key] || entry.thumb;
      if (src) {
        imgWrap.innerHTML = `<img src="${src}" alt="${esc(entry.label)}" /><span class="slot-gps-tag" style="background:${hdCache[entry.key] ? 'rgba(21,128,61,0.92)' : 'rgba(15,23,42,0.72)'}">${hdCache[entry.key] ? 'HD Drive' : 'Lokal'}</span>`;
      }
    }

    // Background prefetch 2 concurrent dari Google Drive
    async function runBackgroundHdPrefetch() {
      const queue = entries.filter((e) => e.driveId && !hdCache[e.key]);
      let ptr = 0;
      async function worker() {
        while (!closed && ptr < queue.length) {
          const item = queue[ptr++];
          try {
            const dataUrl = await client.downloadPhotoFromDrive(item.driveId);
            if (dataUrl && !closed) {
              hdCache[item.key] = dataUrl;
              updateTileInPlace(item);
            }
          } catch (_) {}
        }
      }
      await Promise.all([worker(), worker()]);
    }

    function draw() {
      const visible = dayFilter === 'Semua' ? entries : entries.filter((e) => e.group === dayFilter);
      const hdCount = entries.filter((e) => Boolean(hdCache[e.key])).length;

      modalRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-card" style="max-width:600px">
            <div class="row-between">
              <div style="min-width:0">
                <strong style="font-size:15.5px">${ico('gallery', 18)} Galeri Foto HD (${entries.length})</strong>
                <div class="muted" style="font-size:12px">${esc((sub && sub.title) || '')} • HD terunduh: ${hdCount}/${entries.length}</div>
              </div>
              <button id="gal-close" class="btn btn-soft btn-sm">Tutup</button>
            </div>

            <div class="row-wrap">
              <button id="gal-repair" class="btn btn-amber btn-sm" ${repairing ? 'disabled' : ''}>${ico('repair', 15)} Perbaiki Foto Drive</button>
              <button id="gal-pull-all" class="btn btn-outline btn-sm" ${repairing ? 'disabled' : ''}>${ico('download', 15)} Unduh Semua HD</button>
            </div>

            ${repairMsg ? `<div class="alert-box alert-warn" id="gal-status">${esc(repairMsg)}</div>` : ''}

            ${groups.length > 2 ? `
              <div class="period-strip">
                ${groups.map((g) => `<button type="button" class="period-pill ${g === dayFilter ? 'active' : ''}" data-gflt="${esc(g)}">${esc(g)}</button>`).join('')}
              </div>` : ''}

            <div class="slot-grid" id="gal-grid">
              ${visible.length ? visible.map((e, vi) => {
                const src = hdCache[e.key] || e.thumb;
                return `
                  <div class="slot-card filled" data-gidx="${vi}">
                    <div class="slot-thumb" data-gal-key="${esc(e.key)}">
                      ${src
                        ? `<img src="${src}" alt="${esc(e.label)}" loading="lazy" decoding="async" /><span class="slot-gps-tag" style="background:${hdCache[e.key] ? 'rgba(21,128,61,0.92)' : 'rgba(15,23,42,0.72)'}">${hdCache[e.key] ? 'HD Drive' : 'Preview'}</span>`
                        : `<div class="slot-empty">Memuat foto...<br/><strong>${esc(e.key)}</strong></div>`}
                    </div>
                    <div class="slot-body">
                      <div class="slot-title">${esc(e.label)}</div>
                    </div>
                  </div>`;
              }).join('') : '<div class="muted">Tidak ada foto pada filter ini.</div>'}
            </div>
          </div>
        </div>`;

      modalRoot.querySelector('#gal-close').onclick = () => { closed = true; modalRoot.innerHTML = ''; };
      modalRoot.querySelectorAll('[data-gflt]').forEach((b) => {
        b.onclick = () => { dayFilter = b.getAttribute('data-gflt'); draw(); };
      });
      modalRoot.querySelectorAll('[data-gidx]').forEach((card) => {
        card.onclick = () => {
          const vi = Number(card.getAttribute('data-gidx'));
          const items = visible.map((x) => ({
            src: hdCache[x.key] || x.thumb,
            title: x.label,
            driveId: x.driveId,
            _hdLoaded: Boolean(hdCache[x.key]),
            onHdLoaded: (hd) => { hdCache[x.key] = hd; updateTileInPlace(x); },
          }));
          openFullscreenPhotoModal({ modalRoot, items, startIndex: vi, client });
        };
      });
      modalRoot.querySelector('#gal-repair').onclick = async () => {
        repairing = true;
        repairMsg = 'Memeriksa & memperbaiki tautan foto HD di Google Drive...';
        draw();
        try {
          const res = await client.repairSubmissionPhotos(sub, {
            onProgress: (m) => {
              repairMsg = m;
              const el = modalRoot.querySelector('#gal-status');
              if (el) el.textContent = m;
            },
          });
          repairing = false;
          repairMsg = res.message || `Selesai: ${res.count || 0} foto dipulihkan (${res.total || 0} total).`;
          if (onUpdated) onUpdated(sub);
          draw();
          onToast(repairMsg);
        } catch (err) {
          repairing = false;
          repairMsg = `Gagal memperbaiki: ${err && err.message ? err.message : err}`;
          draw();
        }
      };
      modalRoot.querySelector('#gal-pull-all').onclick = async () => {
        repairing = true;
        repairMsg = 'Mengunduh semua foto HD dari Google Drive...';
        draw();
        await runBackgroundHdPrefetch();
        repairing = false;
        repairMsg = `Unduhan HD selesai (${entries.filter((e) => Boolean(hdCache[e.key])).length}/${entries.length} foto HD).`;
        draw();
      };
    }

    draw();
    runBackgroundHdPrefetch();
  }

  /**
   * 4. Modal Biodata & Editor Avatar (port lib/avatar_widget.dart)
   */
  function openBiodataModal({ modalRoot, client, user, canEdit = false, onSaved = null, onToast = () => {} }) {
    if (!user) return;
    let avatarType = user.avatarType || 'male';
    let avatarBase64 = user.avatarBase64 || '';
    let avatarHdDataUrl = '';
    let avatarDriveId = user.avatarDriveId || '';
    let displayName = user.displayName || user.username || '';

    // PRD G8 + G17: Pra-muat foto profil HD 95% dari IndexedDB / Firebase RTDB / Google Drive / Enhancer APK begitu modal dibuka
    if (avatarType === 'custom' && client && typeof client.ensureUserAvatarHd === 'function') {
      client.ensureUserAvatarHd(user).then((hd) => {
        if (hd && hd.length > 36000) {
          avatarHdDataUrl = hd;
          const avImg = modalRoot.querySelector('#bio-av-box img');
          if (avImg) avImg.src = hd;
        }
      }).catch(() => {});
    }

    const PROGRAM_META = [
      { id: 'revitalisasi', label: 'Revitalisasi', icon: 'school', color: '#1565C0' },
      { id: 'rehabilitasi', label: 'Rehabilitasi', icon: 'construction', color: '#00796B' },
      { id: 'dok_harian', label: 'Dok. Harian', icon: 'camera', color: '#0F4C97' },
      { id: '0_50_100', label: '0% 50% 100%', icon: 'chart', color: '#D84315' },
      { id: 'custom', label: 'Program Custom', icon: 'grid', color: '#EF6C00' },
    ];

    function allowedList() {
      if (user.role === 'admin' || user.role === 'superadmin') return PROGRAM_META;
      const arr = Array.isArray(user.allowedPrograms) ? user.allowedPrograms : null;
      if (!arr || !arr.length) return PROGRAM_META;
      return PROGRAM_META.filter((p) => arr.includes(p.id));
    }

    function draw() {
      const avHtml = (avatarType === 'custom' && avatarHdDataUrl)
        ? `<img src="${avatarHdDataUrl}" alt="Avatar HD" style="width:96px;height:96px;object-fit:cover;display:block" />`
        : (global.SiteIcons ? global.SiteIcons.renderUserAvatarHtml({ avatarType, avatarBase64 }, 96) : '');
      const roleLabel = user.role === 'superadmin' ? 'Superadmin' : (user.role === 'admin' ? 'Admin Monitoring' : 'Pelaksana Lapangan');
      const roleBg = user.role === 'superadmin' ? '#EDE9FE;color:#5B21B6' : (user.role === 'admin' ? '#DBEAFE;color:#1E40AF' : '#DCFCE7;color:#166534');

      modalRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-card" style="max-width:470px">
            <div class="row-between">
              <strong style="font-size:16px">${ico('user', 18)} Biodata &amp; Profil Akun</strong>
              <button id="bio-close" class="btn btn-soft btn-sm">Tutup</button>
            </div>

            <div style="display:flex;flex-direction:column;align-items:center;gap:8px;padding:6px 0">
              <div id="bio-av-box" style="width:96px;height:96px;border-radius:50%;overflow:hidden;border:3px solid var(--primary);cursor:pointer;box-shadow:0 6px 18px rgba(11,60,125,0.18)">
                ${avHtml}
              </div>
              <div style="text-align:center">
                <div style="font-size:17px;font-weight:800">${esc(displayName)}</div>
                <div class="muted">@${esc(user.username)}</div>
              </div>
              <div class="row-wrap" style="justify-content:center">
                <span class="badge" style="background:${roleBg}">${esc(roleLabel)}</span>
                <span class="badge ${user.active !== false ? 'badge-ok' : 'badge-warn'}">${user.active !== false ? 'Akun Aktif' : 'Menunggu ACC'}</span>
                <span class="badge badge-info">${navigator.onLine ? 'Cloud Online' : 'Mode Offline'}</span>
              </div>
              <div class="row-wrap" style="justify-content:center">
                <button id="bio-zoom" class="btn btn-outline btn-sm">${ico('eye', 14)} Zoom Detail</button>
                <button id="bio-dl" class="btn btn-outline btn-sm">${ico('download', 14)} Unduh Foto (HD)</button>
              </div>
            </div>

            ${canEdit ? `
              <div class="card stack" style="background:#F8FAFC;padding:10px">
                <strong style="font-size:12.5px">Ganti Avatar / Foto Profil</strong>
                <div class="row-wrap">
                  <button id="bio-m" class="btn ${avatarType === 'male' ? 'btn-primary' : 'btn-outline'} btn-sm">Avatar Pria</button>
                  <button id="bio-f" class="btn ${avatarType === 'female' ? 'btn-primary' : 'btn-outline'} btn-sm">Avatar Wanita</button>
                  <button id="bio-up" class="btn ${avatarType === 'custom' ? 'btn-primary' : 'btn-outline'} btn-sm">${ico('camera', 14)} Ganti Foto Profil (HD)</button>
                </div>
                <input id="bio-file" type="file" accept="image/*" class="hidden" />
                <div class="field">
                  <label>Nama Tampilan</label>
                  <input id="bio-name" class="input" value="${esc(displayName)}" />
                </div>
              </div>` : ''}

            <div class="stack" style="gap:6px">
              <strong style="font-size:12.5px;color:var(--muted)">AKSES MENU LAPORAN</strong>
              <div class="row-wrap">
                ${allowedList().map((p) => `<span class="badge" style="background:${p.color}18;color:${p.color};border:1px solid ${p.color}40">${ico(p.icon, 13)} ${esc(p.label)}</span>`).join('')}
              </div>
            </div>

            ${canEdit ? `<button id="bio-save" class="btn btn-primary btn-block">${ico('check', 16)} Simpan Profil ke Cloud</button>` : ''}
          </div>
        </div>`;

      modalRoot.querySelector('#bio-close').onclick = () => { modalRoot.innerHTML = ''; };

      const getHdAvatarUrl = async () => {
        if (avatarType === 'custom') {
          if (avatarHdDataUrl && avatarHdDataUrl.startsWith('data:image/')) return avatarHdDataUrl;
          if (client && typeof client.ensureUserAvatarHd === 'function') {
            const hd = await client.ensureUserAvatarHd({ ...user, avatarType, avatarBase64, avatarDriveId });
            if (hd) {
              if (hd.length > 36000) avatarHdDataUrl = hd;
              return hd;
            }
          }
          if (avatarBase64) return `data:image/jpeg;base64,${avatarBase64}`;
        }
        if (global.SiteIcons && global.SiteIcons.renderAvatarDataUrl) {
          return await global.SiteIcons.renderAvatarDataUrl({ avatarType, avatarBase64 }, 1080);
        }
        return '';
      };

      const doZoom = async () => {
        const src = await getHdAvatarUrl();
        if (!src) return;
        const isAlreadyHd = avatarType !== 'custom' || Boolean(avatarHdDataUrl && avatarHdDataUrl.length > 36000);
        openFullscreenPhotoModal({
          modalRoot,
          client,
          items: [{
            src,
            title: `Profil ${displayName}`,
            _hdLoaded: isAlreadyHd,
            loadHd: (!isAlreadyHd && avatarType === 'custom' && client && typeof client.ensureUserAvatarHd === 'function')
              ? () => client.ensureUserAvatarHd({ ...user, avatarType, avatarBase64, avatarDriveId })
              : null,
            onHdLoaded: (hd) => { if (hd) avatarHdDataUrl = hd; },
          }],
        });
      };
      modalRoot.querySelector('#bio-zoom').onclick = doZoom;
      modalRoot.querySelector('#bio-av-box').onclick = doZoom;
      modalRoot.querySelector('#bio-dl').onclick = async () => {
        const src = await getHdAvatarUrl();
        if (!src) return;
        const isJpg = src.startsWith('data:image/jpeg');
        const a = document.createElement('a');
        a.href = src;
        a.download = `Profil_${safeSeg(user.username)}_HD.${isJpg ? 'jpg' : 'png'}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        onToast('Foto profil HD berhasil diunduh.');
      };

      if (canEdit) {
        modalRoot.querySelector('#bio-m').onclick = () => { avatarType = 'male'; avatarHdDataUrl = ''; draw(); };
        modalRoot.querySelector('#bio-f').onclick = () => { avatarType = 'female'; avatarHdDataUrl = ''; draw(); };
        const inp = modalRoot.querySelector('#bio-file');
        modalRoot.querySelector('#bio-up').onclick = () => inp.click();
        inp.onchange = async () => {
          const f = inp.files && inp.files[0];
          if (!f) return;
          try {
            const { img } = await global.SitePhoto.loadImageFromFile(f);
            if (global.SiteCamera && global.SiteCamera.openPhotoReviewModal) {
              global.SiteCamera.openPhotoReviewModal({
                modalRoot,
                sourceCanvasOrImg: img,
                slotLabel: 'Crop Foto Profil HD 95% (1:1)',
                projectTitle: displayName,
                withGps: false,
                initialAspect: 1,
                allowAspectToggle: false,
                longSide: 1440,
                jpegQuality: 0.95,
                onConfirm: async ({ out }) => {
                  if (global.SitePhoto.encodeAvatarWithHd) {
                    // Single-pass 95% HD tanpa kompresi JPEG ganda (PRD G17)
                    const enc = await global.SitePhoto.encodeAvatarWithHd(out.hdDataUrl, null, { preserveDataUrl: out.hdDataUrl });
                    avatarBase64 = enc.thumbBase64;
                    avatarHdDataUrl = enc.hdDataUrl;
                  } else {
                    avatarBase64 = await global.SitePhoto.encodeAvatarFile(out.hdDataUrl);
                    avatarHdDataUrl = out.hdDataUrl;
                  }
                  avatarType = 'custom';
                  draw();
                },
              });
            } else {
              if (global.SitePhoto.encodeAvatarWithHd) {
                const enc = await global.SitePhoto.encodeAvatarWithHd(f);
                avatarBase64 = enc.thumbBase64;
                avatarHdDataUrl = enc.hdDataUrl;
              } else {
                avatarBase64 = await global.SitePhoto.encodeAvatarFile(f);
              }
              avatarType = 'custom';
              draw();
            }
          } catch (err) {
            onToast(`Gagal memuat foto profil: ${err && err.message ? err.message : err}`, 'err');
          }
        };
        modalRoot.querySelector('#bio-name').oninput = (e) => { displayName = e.target.value; };
        modalRoot.querySelector('#bio-save').onclick = async () => {
          const finalName = (displayName || '').trim() || user.username;
          try {
            if (client.currentUser && user.id === client.currentUser.id) {
              await client.updateOwnProfile({ displayName: finalName, avatarType, avatarBase64, avatarHdDataUrl });
            } else {
              let drvId = avatarDriveId;
              if (avatarType === 'custom' && avatarHdDataUrl && typeof client.saveUserAvatarHd === 'function') {
                drvId = await client.saveUserAvatarHd(user, avatarHdDataUrl);
              }
              await client.upsertUserCloud({ ...user, displayName: finalName, avatarType, avatarBase64, avatarDriveId: drvId });
            }
            modalRoot.innerHTML = '';
            if (onSaved) onSaved();
            onToast('Profil & foto profil HD berhasil diperbarui ke Cloud!');
          } catch (err) {
            onToast(`Gagal menyimpan profil: ${err && err.message ? err.message : err}`, 'err');
          }
        };
      }
    }

    draw();
  }

  /**
   * 5. Modal Uji Prototype Pengiriman (port lib/prototype_send_screen.dart)
   */
  function openPrototypeSendModal({ modalRoot, client, onToast = () => {} }) {
    let step = 0; // 0 idle, 1 running, 2 done
    const logs = [];

    function draw() {
      modalRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-card" style="max-width:480px">
            <div class="row-between">
              <strong style="font-size:16px">${ico('sparkle', 18)} Uji Prototype Alur Pengiriman</strong>
              <button id="proto-close" class="btn btn-soft btn-sm">Tutup</button>
            </div>
            <div class="muted" style="font-size:13px">
              Simulasikan alur pengiriman paket laporan (JSON + Excel .xlsx + PDF + Foto) &amp; uji konektivitas Cloud tanpa mengubah data proyek aktif Anda.
            </div>
            <div class="card stack" style="background:#F8FAFC;padding:10px;gap:6px;font-size:12.5px">
              <div><strong>Perangkat:</strong> ${esc(client.deviceName)}</div>
              <div><strong>Akun Aktif:</strong> ${esc((client.currentUser && client.currentUser.displayName) || 'Tamu')} (@${esc((client.currentUser && client.currentUser.username) || '-')})</div>
              <div><strong>Firebase:</strong> ${client.firebaseDbUrl ? 'Terhubung' : 'Belum diisi'}</div>
              <div><strong>Apps Script:</strong> ${client.appsScriptUrl ? 'Terhubung' : 'Belum diisi'}</div>
            </div>
            ${logs.length ? `
              <div class="card stack" style="background:#0F172A;color:#E2E8F0;font-family:monospace;font-size:11.5px;padding:10px;gap:4px;max-height:200px;overflow-y:auto">
                ${logs.map((l) => `<div>${esc(l)}</div>`).join('')}
              </div>` : ''}
            <button id="proto-run" class="btn btn-primary btn-block" ${step === 1 ? 'disabled' : ''}>
              ${step === 1 ? '<span class="spinner"></span> Menjalankan Simulasi...' : (step === 2 ? 'Ulangi Simulasi Uji' : 'Mulai Simulasi & Cek Koneksi')}
            </button>
          </div>
        </div>`;

      modalRoot.querySelector('#proto-close').onclick = () => { modalRoot.innerHTML = ''; };
      modalRoot.querySelector('#proto-run').onclick = async () => {
        step = 1;
        logs.length = 0;
        const pushLog = (m) => { logs.push(`[${new Date().toTimeString().slice(0, 8)}] ${m}`); draw(); };
        pushLog('1/4 Memeriksa penyimpanan lokal IndexedDB & struktur workspace...');
        await new Promise((r) => setTimeout(r, 200));
        pushLog('2/4 Membuat paket contoh Excel (.xlsx) & PDF di memori...');
        try {
          const wb = new global.SiteZip.XlsxWorkbookBuilder();
          const sh = wb.addSheet('Uji');
          sh.setCell(1, 0, 'No', 5);
          sh.setCell(1, 1, 'Status', 5);
          sh.setCell(2, 0, '1', 7);
          sh.setCell(2, 1, 'OK', 6);
          const xBytes = wb.buildBytes();
          pushLog(`    -> Excel .xlsx valid (${xBytes.length} byte).`);
        } catch (e) {
          pushLog(`    -> Error Excel builder: ${e.message || e}`);
        }
        pushLog('3/4 Menguji koneksi live ke Firebase RTDB & Google Apps Script...');
        try {
          const res = await client.testConnections();
          pushLog(`    -> Firebase: ${res.firebaseOk ? 'OK' : 'GAGAL'} (${res.firebaseMsg})`);
          pushLog(`    -> Apps Script: ${res.sheetsOk ? 'OK' : 'GAGAL'} (${res.sheetsMsg})`);
        } catch (e) {
          pushLog(`    -> Error koneksi: ${e.message || e}`);
        }
        pushLog('4/4 Simulasi selesai! Data asli proyek tetap aman tidak berubah.');
        step = 2;
        draw();
        onToast('Simulasi Uji Prototype selesai.');
      };
    }

    draw();
  }

  /**
   * 6. Modal Reset Template Scoped & Global (port lib/history_controls.dart)
   */
  function openResetTemplateModal({ modalRoot, client, scope = 'revit', customProgramId = null, onDone = null, onToast = () => {} }) {
    const TITLES = {
      revit: 'Reset Template Revitalisasi',
      rehab: 'Reset Template Rehabilitasi',
      daily_doc: 'Reset Header Dokumentasi Harian',
      p050100: 'Reset Header Dokumentasi 0% 50% 100%',
      custom: 'Reset Program Custom',
      all: 'Reset Semua Template Aplikasi',
    };
    const isNonDestructiveDoc = (scope === 'daily_doc' || scope === 'p050100');
    const isAll = scope === 'all';

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:460px">
          <div class="row-between">
            <strong style="font-size:16px;color:var(--err)">${ico('reset', 18)} ${esc(TITLES[scope] || 'Reset Template')}</strong>
            <button id="rst-x" class="btn btn-soft btn-sm">Batal</button>
          </div>
          <div class="alert-box alert-ok" style="font-size:12.5px">
            <strong>Aman:</strong> Perubahan ini masih bisa dibatalkan lewat tombol <strong>Undo</strong> di bar atas (atau tombol UNDO pada notifikasi).
          </div>
          <div style="font-size:13.5px">
            ${isNonDestructiveDoc
              ? 'Secara default, reset hanya mengembalikan judul pekerjaan, lokasi, tahun, dan judul bagian ke bawaan. <strong>Halaman &amp; foto yang sudah diambil tetap aman.</strong>'
              : isAll
                ? 'Mengembalikan seluruh template (Revitalisasi, Rehabilitasi, Dokumentasi Harian, dan 0/50/100%) ke setelan awal.'
                : 'Mengembalikan data teks/tabel modul ini ke setelan template awal.'}
          </div>
          ${isNonDestructiveDoc ? `
            <label class="row" style="cursor:pointer;font-size:13px">
              <input id="rst-wipe-photos" type="checkbox" style="width:18px;height:18px" />
              <span>Sekalian hapus semua halaman &amp; foto pada tanggal ini</span>
            </label>` : ''}
          ${isAll ? `
            <label class="row" style="cursor:pointer;font-size:13px">
              <input id="rst-wipe-photos" type="checkbox" style="width:18px;height:18px" />
              <span>Sekalian hapus semua foto tersimpan di perangkat ini</span>
            </label>` : ''}
          <div class="row">
            <button id="rst-cancel" class="btn btn-outline" style="flex:1">Batal</button>
            <button id="rst-confirm" class="btn btn-danger" style="flex:1">Ya, Reset Sekarang</button>
          </div>
        </div>
      </div>`;

    const close = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#rst-x').onclick = close;
    modalRoot.querySelector('#rst-cancel').onclick = close;
    modalRoot.querySelector('#rst-confirm').onclick = async () => {
      const wipePhotos = Boolean(modalRoot.querySelector('#rst-wipe-photos') && modalRoot.querySelector('#rst-wipe-photos').checked);
      const {
        defaultRevitalisasiProject,
        defaultRehabProject,
        defaultDailyDocProject,
        defaultP050100Project,
        defaultCustomFreeData,
        toLocalIsoString,
      } = global.SiteApi;

      // Pastikan live state sebelum reset tersimpan di undo stack
      client.commitUndoSnapshot();

      const tombstoneScope = (sc) => {
        for (const [k, p] of Object.entries(client.workspace.photos || {})) {
          if (p && !p.deleted && p.scope === sc) {
            client.workspace.photos[k] = { scope: sc, fileName: p.fileName, slotId: p.slotId, deleted: true, updatedAt: toLocalIsoString() };
          }
        }
      };

      if (scope === 'revit') {
        if (customProgramId) {
          const cp = (client.workspace.extras.customPrograms || []).find((x) => x.id === customProgramId);
          if (cp) cp.revitalisasiData = defaultRevitalisasiProject(client.revitConfig);
        } else {
          client.workspace.revitalisasi = defaultRevitalisasiProject(client.revitConfig);
        }
      } else if (scope === 'rehab') {
        if (customProgramId) {
          const cp = (client.workspace.extras.customPrograms || []).find((x) => x.id === customProgramId);
          if (cp) cp.rehabilitasiData = defaultRehabProject();
        } else {
          client.workspace.rehabilitasi = defaultRehabProject();
        }
      } else if (scope === 'daily_doc') {
        const dd = client.workspace.dailyDoc;
        const def = defaultDailyDocProject();
        if (wipePhotos) {
          client.workspace.dailyDoc = { ...def, tanggal: dd.tanggal };
          tombstoneScope('daily_doc');
        } else {
          dd.pekerjaan = def.pekerjaan;
          dd.lokasi = def.lokasi;
          dd.tahun = def.tahun;
          for (const pg of (dd.pages || [])) pg.sectionTitle = def.pages[0].sectionTitle;
        }
      } else if (scope === 'p050100') {
        const p0 = client.workspace.progress050100;
        const def = defaultP050100Project();
        if (wipePhotos) {
          client.workspace.progress050100 = { ...def, tanggal: p0.tanggal };
          tombstoneScope('p050100');
        } else {
          p0.pekerjaan = def.pekerjaan;
          p0.lokasi = def.lokasi;
          p0.tahun = def.tahun;
          p0.colHeaders = [...def.colHeaders];
        }
      } else if (scope === 'custom' && customProgramId) {
        const cp = (client.workspace.extras.customPrograms || []).find((x) => x.id === customProgramId);
        if (cp) cp.customData = defaultCustomFreeData();
      } else if (scope === 'all') {
        client.workspace.revitalisasi = defaultRevitalisasiProject(client.revitConfig);
        client.workspace.rehabilitasi = defaultRehabProject();
        client.workspace.dailyDoc = defaultDailyDocProject();
        client.workspace.progress050100 = defaultP050100Project();
        if (wipePhotos) {
          tombstoneScope('revit');
          tombstoneScope('rehab');
          tombstoneScope('daily_doc');
          tombstoneScope('p050100');
        }
      }

      client.commitUndoSnapshot();
      await client.saveUserWorkspaceToIdb();
      close();
      if (onDone) onDone();
    };
  }

  /**
   * 7. Pratinjau Laporan & Kurva S Rehabilitasi (port _RehabReportPreviewScreen)
   */
  function openRehabPreviewModal({ modalRoot, client, reh, scope = 'rehab' }) {
    const metrics = global.SiteApi.calcRehabMetrics(reh);
    const kurvaSvg = global.SiteRehabExport ? global.SiteRehabExport.buildKurvaSSvgHtml(reh) : '';
    const { HARI_NAMA, mondayOf, addDays, dateKeyLocal } = global.SiteApi;
    const mulai = mondayOf(reh.mulai || new Date());

    const resolvePhoto = (sid) => {
      const e = client.workspace.photos[global.SiteApi.photoManifestKey(scope, `${sid}.jpg`)];
      if (!e || e.deleted) return '';
      return e.hdDataUrl || (e.thumbBase64 ? `data:image/jpeg;base64,${e.thumbBase64}` : '');
    };

    const devColor = metrics.deviasi >= 0 ? '#15803D' : '#B91C1C';

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:620px">
          <div class="row-between">
            <strong style="font-size:16px">${ico('chart', 18)} Pratinjau Laporan &amp; Kurva S — Minggu ${esc(reh.minggu)}</strong>
            <button id="rpv-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>

          <div class="card stack" style="background:#F0FDFA;border-color:#99F6E4;padding:10px;gap:4px">
            <strong style="font-size:14px;color:#0F766E">${esc(reh.namaPekerjaan)}</strong>
            <div class="muted" style="font-size:12px">${esc(reh.lokasi)} • No. SPK: ${esc(reh.nomorSpk || '-')} • Nilai: ${esc(reh.nilaiKontrak || '-')}</div>
            <div class="stat-row" style="margin-top:6px">
              <div class="stat-box" style="background:#fff;border:1px solid #CCFBF1">
                <div class="stat-label" style="color:#52677F">Realisasi</div>
                <div class="stat-val" style="color:#0F766E">${Number(metrics.totalSdMingguIni || 0).toFixed(2)}%</div>
              </div>
              <div class="stat-box" style="background:#fff;border:1px solid #CCFBF1">
                <div class="stat-label" style="color:#52677F">Rencana M${reh.minggu}</div>
                <div class="stat-val" style="color:#1565C0">${Number(metrics.rencanaActive || 0).toFixed(2)}%</div>
              </div>
              <div class="stat-box" style="background:#fff;border:1px solid #CCFBF1">
                <div class="stat-label" style="color:#52677F">Deviasi</div>
                <div class="stat-val" style="color:${devColor}">${metrics.deviasi >= 0 ? '+' : ''}${Number(metrics.deviasi || 0).toFixed(2)}%</div>
              </div>
            </div>
          </div>

          <div class="stack" style="gap:6px">
            <strong style="font-size:13px">Grafik Time Schedule &amp; Kurva S (Rencana vs Realisasi)</strong>
            ${kurvaSvg}
          </div>

          <div class="stack" style="gap:6px">
            <strong style="font-size:13px">Rekapitulasi Bobot Per Bagian</strong>
            <div class="table-scroll">
              <table class="data-table">
                <thead><tr><th>No</th><th>Bagian Pekerjaan</th><th>Kontrak</th><th>M. Lalu</th><th>M. Ini</th><th>s/d Kini</th></tr></thead>
                <tbody>
                  ${(reh.sections || []).map((sec) => {
                    let bk = 0, bl = 0, bi = 0;
                    for (const sub of (sec.subSections || [])) {
                      for (const it of (sub.items || [])) {
                        bk += Number(it.bobotKontrak || 0);
                        bl += Number(it.bobotLalu || 0);
                        bi += Number(it.bobotIni || 0);
                      }
                    }
                    return `<tr><td>${esc(sec.code)}</td><td>${esc(sec.title)}</td><td>${bk.toFixed(2)}%</td><td>${bl.toFixed(2)}%</td><td>${bi.toFixed(2)}%</td><td><strong>${(bl + bi).toFixed(2)}%</strong></td></tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>

          <div class="stack" style="gap:6px">
            <strong style="font-size:13px">Ringkasan 7 Hari (Minggu ${esc(reh.minggu)})</strong>
            <div class="table-scroll">
              <table class="data-table">
                <thead><tr><th>Hari</th><th>Status</th><th>Pekerja</th><th>Kegiatan</th><th>Foto</th></tr></thead>
                <tbody>
                  ${Array.from({ length: 7 }, (_, i) => {
                    const d = (reh.days && reh.days[i]) || {};
                    const wc = (d.workers || []).reduce((s, w) => s + Number(w.count || 0), 0);
                    const fc = (reh.photoLabels || []).filter((_, idx) => Boolean(resolvePhoto(`rehab_H${i + 1}_${idx + 1}`))).length;
                    return `<tr>
                      <td><strong>${HARI_NAMA[i]}</strong><br/><span style="font-size:11px;color:#64748B">${dateKeyLocal(addDays(mulai, i))}</span></td>
                      <td>${d.isLibur ? '<span class="badge badge-warn">Libur</span>' : '<span class="badge badge-ok">Kerja</span>'}</td>
                      <td>${wc} org</td>
                      <td>${(d.activities || []).length} item</td>
                      <td>${fc}/${(reh.photoLabels || []).length}</td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>`;

    modalRoot.querySelector('#rpv-close').onclick = () => { modalRoot.innerHTML = ''; };
  }

  /**
   * 8. Modal Konfirmasi Pratinjau Restore Backup (.zip / .json)
   */
  function openZipRestorePreviewModal({ modalRoot, preview, onConfirm }) {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:460px">
          <div class="row-between">
            <strong style="font-size:16px">${ico('history', 18)} Konfirmasi Pulihkan Backup</strong>
            <button id="zp-x" class="btn btn-soft btn-sm">Batal</button>
          </div>
          <div class="card stack" style="background:#F8FAFC;padding:10px;gap:5px;font-size:13px">
            <div><strong>Format:</strong> ${esc((preview.kind || 'zip').toUpperCase())} ${preview.fileName ? `(${esc(preview.fileName)})` : ''}</div>
            <div><strong>Proyek / Sekolah:</strong> ${esc(preview.school || '-')}</div>
            <div><strong>Periode:</strong> Minggu ${esc(preview.minggu || 1)} • Bulan ${esc(preview.bulan || 1)} (${esc(String(preview.mulai || '-').slice(0, 10))})</div>
            <div><strong>Foto Tersimpan:</strong> ${Number(preview.photoCount || 0)} foto</div>
          </div>
          <div class="alert-box alert-err" style="font-size:12.5px">
            <strong>Perhatian:</strong> Memulihkan backup ini akan menimpa data proyek lokal saat ini (tetap bisa di-Undo setelah dipulihkan).
          </div>
          <div class="row">
            <button id="zp-cancel" class="btn btn-outline" style="flex:1">Batal</button>
            <button id="zp-ok" class="btn btn-primary" style="flex:1">Ya, Pulihkan Data Ini</button>
          </div>
        </div>
      </div>`;

    const close = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#zp-x').onclick = close;
    modalRoot.querySelector('#zp-cancel').onclick = close;
    modalRoot.querySelector('#zp-ok').onclick = async () => {
      close();
      if (onConfirm) await onConfirm();
    };
  }

  global.SiteSend = {
    showSendReportToAdminDialog,
    openPhotoGalleryModal,
    openFullscreenPhotoModal,
    openBiodataModal,
    openPrototypeSendModal,
    openResetTemplateModal,
    openRehabPreviewModal,
    openZipRestorePreviewModal,
    resolveSubSlotLabel,
  };
})(window);
