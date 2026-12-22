/* UI Controller PWA Laporan Harian — Kesetaraan 100% dengan APK Android SiteReport Pro v1.0.11+14 */
(function (global) {
  'use strict';

  const {
    SiteApiClient,
    HARI_NAMA,
    REHAB_PHOTO_PRESETS,
    clone,
    dateKeyLocal,
    parseLocalDate,
    mondayOf,
    addDays,
    toLocalIsoString,
    formatDisplayDateId,
    formatShortDateId,
    formatWeekRangeId,
    photoManifestKey,
    syncLegacyWeather,
    recalcRehabSubSection,
    calcRehabMetrics,
    syncRehabStageLabelsToLegacy,
    rehabStageSlotId,
    defaultDailyDocPage,
    defaultP050Page,
  } = global.SiteApi;

  const {
    getCurrentGpsPosition,
    reverseGeocodeAddress,
    encodeProcessedSlotPhoto,
  } = global.SitePhoto;

  const client = new SiteApiClient();
  const rootEl = document.getElementById('app');
  const bottomNavRoot = document.getElementById('bottom-nav-root');
  const modalRoot = document.getElementById('modal-root');
  const snackbarRoot = document.getElementById('snackbar-root');
  const cameraInput = document.getElementById('camera-file-input');
  const galleryInput = document.getElementById('gallery-file-input');
  const backupInput = document.getElementById('backup-file-input');
  const xlsxImportInput = document.getElementById('xlsx-import-input');

  const MAX_WORKERS = 10;
  const MAX_TOOLS = 10;
  const MAX_MATERIALS = 14;
  const MAX_ACTS = 10;
  const MAX_WEATHER = 10;

  const state = {
    view: 'login', // 'login' | 'admin' | 'dashboard' | 'revit' | 'rehab' | 'daily_doc' | 'p050100' | 'custom'
    loginError: '',
    loginProgress: '',
    showLoginPassword: false,
    bannerDismissed: false,
    revitDayIdx: currentDayIndexMonSun(),
    revitTab: 'foto', // 'foto' | 'data' | 'settings'
    rehabTab: 'harian', // 'harian' | 'progres' | 'bobot' | 'spk'
    rehabProgView: 'titik', // 'titik' | 'tahap'
    rehabDayIdx: currentDayIndexMonSun(),
    rehabStageIdx: 0,
    dailyPageIdx: 0,
    p050PageIdx: 0,
    activeCustomId: null, // null = proyek utama; id string = program custom terisolasi (termasuk revit/rehab custom!)
    customTab: 'table', // 'table' | 'foto'
    syncDebounceTimer: null,
    userTodaySubs: null,
    userSubsFetchedFor: '',
  };

  function currentDayIndexMonSun() {
    const js = new Date().getDay();
    return js === 0 ? 6 : js - 1;
  }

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

  /** Floating Bottom SnackBar (A7): TIDAK memanggil render() agar fokus input tidak pernah hilang! */
  let _snackTimer = null;
  function showToast(text, type = 'ok', opts = {}) {
    const host = snackbarRoot || document.getElementById('snackbar-root');
    if (!host) return;
    const { actionLabel = '', onAction = null, durationMs = 4500 } = opts || {};
    const cls = type === 'err' ? 'snack-err' : (type === 'warn' ? 'snack-warn' : 'snack-ok');
    host.innerHTML = `
      <div class="snackbar-item ${cls}" role="status">
        <span class="snackbar-msg">${esc(text)}</span>
        ${actionLabel ? `<button type="button" id="snack-action" class="snackbar-action">${esc(actionLabel)}</button>` : ''}
        <button type="button" id="snack-close" class="snackbar-close" aria-label="Tutup">✕</button>
      </div>`;
    host.classList.remove('hidden');

    const hide = () => {
      clearTimeout(_snackTimer);
      host.innerHTML = '';
      host.classList.add('hidden');
    };
    const closeBtn = host.querySelector('#snack-close');
    if (closeBtn) closeBtn.onclick = hide;
    const actBtn = host.querySelector('#snack-action');
    if (actBtn && typeof onAction === 'function') {
      actBtn.onclick = () => { hide(); onAction(); };
    }
    clearTimeout(_snackTimer);
    _snackTimer = setTimeout(hide, durationMs);
  }

  function showBlockingBusy(title, subtitle = 'Mohon tunggu sebentar...') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:400px;text-align:center">
          <div class="row" style="justify-content:center;gap:10px">
            <span class="spinner spinner-dark" style="width:22px;height:22px"></span>
            <strong style="font-size:15.5px">${esc(title)}</strong>
          </div>
          <div id="busy-modal-sub" class="muted">${esc(subtitle)}</div>
        </div>
      </div>`;
  }

  function updateBlockingBusy(subtitle) {
    const el = modalRoot.querySelector('#busy-modal-sub');
    if (el) el.textContent = subtitle;
  }

  function showAlertModal(title, bodyText, iconName = 'warn') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:440px">
          <div class="row" style="gap:10px">
            <span style="color:var(--primary);display:inline-flex">${ico(iconName, 24)}</span>
            <h3 style="margin:0;font-size:16.5px">${esc(title)}</h3>
          </div>
          <div style="white-space:pre-line;font-size:13.5px">${esc(bodyText)}</div>
          <button id="modal-close-btn" class="btn btn-primary btn-block">Mengerti</button>
        </div>
      </div>`;
    modalRoot.querySelector('#modal-close-btn').onclick = () => { modalRoot.innerHTML = ''; };
  }

  function closeModal() {
    modalRoot.innerHTML = '';
  }

  function isIosSafariInstallPromptNeeded() {
    const ua = navigator.userAgent || '';
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const isStandalone = Boolean(window.navigator.standalone) ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    return isIos && !isStandalone && !state.bannerDismissed;
  }

  /** Simpan lokal (debounced agar tidak blokir main thread) + commit undo pasca-mutasi + auto-sync Cloud debounce */
  function scheduleCloudAutoSave({ commitUndo = false, coalesceMs = 0 } = {}) {
    if (commitUndo) client.commitUndoSnapshot({ coalesceMs });
    if (typeof client.saveUserWorkspaceToIdbDebounced === 'function') {
      client.saveUserWorkspaceToIdbDebounced(450);
    } else {
      client.saveUserWorkspaceToIdb();
    }
    clearTimeout(state.syncDebounceTimer);
    if (client.activeEditingSubmission) return;
    state.syncDebounceTimer = setTimeout(() => {
      if (client.currentUser && !client.activeEditingSubmission && navigator.onLine) {
        client.pushWorkspaceToCloud({ uploadPendingDrive: true }).catch(() => {});
      }
    }, 1200);
  }

  function getPhotoEntry(scope, slotId) {
    const entry = client.workspace.photos[photoManifestKey(scope, `${slotId}.jpg`)];
    if (!entry || entry.deleted) return null;
    return entry;
  }

  function photoSrc(entry) {
    if (!entry) return '';
    if (entry.hdDataUrl) return entry.hdDataUrl;
    if (entry.thumbBase64) return `data:image/jpeg;base64,${entry.thumbBase64}`;
    return '';
  }

  // PRD G15: Cache Object URL (blob:) terukur maks 200 entri untuk grid foto agar innerHTML ringan (~55 byte vs ~500KB) & hemat GPU RAM
  const _blobUrlCache = new Map();
  function dataUrlToCachedBlobUrl(cacheKey, dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return '';
    if (!dataUrl.startsWith('data:')) return dataUrl;
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function' || typeof Blob === 'undefined') {
      return dataUrl;
    }
    if (_blobUrlCache.has(cacheKey)) {
      const hit = _blobUrlCache.get(cacheKey);
      _blobUrlCache.delete(cacheKey);
      _blobUrlCache.set(cacheKey, hit);
      return hit;
    }
    try {
      const comma = dataUrl.indexOf(',');
      if (comma <= 0) return dataUrl;
      const mimeMatch = /^data:([^;]+);base64$/i.exec(dataUrl.slice(0, comma));
      const mime = (mimeMatch && mimeMatch[1]) || 'image/jpeg';
      const bin = atob(dataUrl.slice(comma + 1));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
      _blobUrlCache.set(cacheKey, blobUrl);
      while (_blobUrlCache.size > 200) {
        const oldest = _blobUrlCache.entries().next().value;
        _blobUrlCache.delete(oldest[0]);
        try { URL.revokeObjectURL(oldest[1]); } catch (_) {}
      }
      return blobUrl;
    } catch (_) {
      return dataUrl;
    }
  }

  /**
   * PRD G15 + G16: Sumber tampilan kartu grid yang 100% TAJAM sekaligus RINGAN (0ms lag!):
   * - SELALU memprioritaskan `entry.hdDataUrl` (100% HD asli / 92% foto lama tertajamkan) via cached `blob:` Object URL (~55 karakter di innerHTML!),
   *   sehingga kartu grid tidak pernah buram memakai thumbnail lama APK Android, sementara DOM tetap super ringan bersama lazy/async & content-visibility.
   */
  function photoGridSrc(entry) {
    if (!entry) return '';
    const tag = `${entry.scope || ''}|${entry.slotId || ''}|${entry.fp || ''}|${entry.updatedAt || ''}|${entry.legacyEnhanced ? 'e' : 'h'}`;
    if (entry.hdDataUrl) {
      return dataUrlToCachedBlobUrl(`hd|${tag}|${entry.hdDataUrl.length}`, entry.hdDataUrl);
    }
    if (entry.thumbBase64) {
      return dataUrlToCachedBlobUrl(`th|${tag}|${entry.thumbBase64.length}`, `data:image/jpeg;base64,${entry.thumbBase64}`);
    }
    return '';
  }

  /** PRD G11: Resolve metadata GPS slot dari photoMeta[slotId], photoMeta[slotId.jpg], maupun properti entry foto agar status GPS tidak hilang */
  function resolveSlotPhotoMeta(metaMap, slotId, entry = null) {
    const raw = (metaMap && (metaMap[slotId] || metaMap[`${slotId}.jpg`] || metaMap[`${slotId}.png`])) || null;
    if (raw && (raw.hasGps === true || (raw.lat != null && raw.lng != null))) {
      return { ...raw, hasGps: true };
    }
    if (entry && (entry.hasGps === true || (entry.lat != null && entry.lng != null))) {
      return {
        hasGps: true,
        ...(entry.lat != null ? { lat: entry.lat } : {}),
        ...(entry.lng != null ? { lng: entry.lng } : {}),
        ...(entry.address ? { address: entry.address } : {}),
      };
    }
    return raw;
  }

  /** PRD G9 + G16: Buka penampil foto layar penuh dengan auto-upgrade HD 100% dari Google Drive / penajaman foto lama 92% */
  function openSlotFullscreenWithHd({ scope, slotId, title, targetMetaMap, onChanged }) {
    const entry = getPhotoEntry(scope, slotId);
    const src = photoSrc(entry);
    if (!entry || !src || !global.SiteSend || !global.SiteSend.openFullscreenPhotoModal) return false;
    const isFreshHd = Boolean(entry.hdDataUrl && entry.hdDataUrl.length >= 30000 && !entry.legacyEnhanced);
    const meta = resolveSlotPhotoMeta(targetMetaMap, slotId, entry);
    global.SiteSend.openFullscreenPhotoModal({
      modalRoot,
      client,
      items: [{
        src,
        title: title || slotId,
        gpsMeta: meta,
        driveId: entry.driveId || '',
        _hdLoaded: isFreshHd,
        loadHd: !isFreshHd ? () => client.ensurePhotoHd(scope, slotId) : null,
        onHdLoaded: () => updateSlotThumbInPlace(getPhotoEntry(scope, slotId)),
      }],
      onDelete: () => deleteSinglePhotoWithUndo({ scope, slotId, targetMetaMap, label: title || slotId, onChanged }),
    });
    return true;
  }

  function getActiveCustomProgram() {
    if (!state.activeCustomId) return null;
    const list = (client.workspace.extras && client.workspace.extras.customPrograms) || [];
    return list.find((x) => x.id === state.activeCustomId) || null;
  }

  function activeRevitSlotsForDay(dayIdx, revObj = null) {
    const rev = revObj || client.workspace.revitalisasi;
    const cfgSheets = (client.revitConfig && Array.isArray(client.revitConfig.sheets))
      ? client.revitConfig.sheets
      : [];
    const sheet = cfgSheets[dayIdx] || null;
    const baseSlots = sheet && Array.isArray(sheet.slots) ? sheet.slots : [];
    const prefix = (sheet && sheet.name) ? sheet.name : `H${dayIdx + 1}`;

    const result = [];
    let idx = 0;
    for (const r of (rev.rooms || [])) {
      for (const v of (r.views || [])) {
        const label = `${r.name} ${v}`.trim();
        if (idx < baseSlots.length) {
          result.push({ id: baseSlots[idx].id, label, roomId: r.id, roomName: r.name, aspect: Number(baseSlots[idx].aspect || 1.92) });
        } else {
          const num = String(idx + 1).padStart(2, '0');
          result.push({ id: `${prefix}_${num}`, label, roomId: r.id, roomName: r.name, aspect: 1.92 });
        }
        idx++;
      }
    }
    return result;
  }

  function revitDaySummary(dayIdx, revObj = null, scope = 'revit') {
    const rev = revObj || client.workspace.revitalisasi;
    const d = (rev.days && rev.days[dayIdx]) || {};
    const slots = activeRevitSlotsForDay(dayIdx, rev);
    let foto = 0;
    let gpsCount = 0;
    let nonGps = 0;
    for (const s of slots) {
      const entry = getPhotoEntry(scope, s.id);
      if (entry) {
        foto++;
        const meta = resolveSlotPhotoMeta(rev.photoMeta, s.id, entry);
        if (meta && meta.hasGps) gpsCount++;
        else nonGps++;
      }
    }
    const actCount = (d.acts || []).filter((a) => (a.text || '').trim()).length;
    const workerCount = (d.workers || []).reduce((sum, w) => sum + Number(w.count || 0), 0);
    const warnings = [];
    if (actCount === 0) warnings.push('belum ada kegiatan');
    if (workerCount === 0) warnings.push('pekerja nol');
    if (slots.length > 0 && foto < slots.length) warnings.push(`foto ${foto}/${slots.length}`);
    if (foto > 0) warnings.push(`${gpsCount} GPS • ${nonGps} non-GPS`);
    return { foto, gpsCount, nonGps, slotTotal: slots.length, actCount, workerCount, warnings };
  }

  function countPhotosInScope(scope, prefix = '') {
    return Object.values(client.workspace.photos || {}).filter((p) => {
      if (!p || p.deleted || p.scope !== scope) return false;
      if (p.slotId === 'ttd_ketua' || p.slotId === 'ttd_pengawas') return false;
      if (prefix && !String(p.slotId || '').toLowerCase().startsWith(prefix.toLowerCase())) return false;
      return Boolean(p.hdDataUrl || p.thumbBase64 || p.driveId);
    }).length;
  }

  function tombstoneSlotPhoto(scope, slotId, targetMetaMap) {
    const mKey = photoManifestKey(scope, `${slotId}.jpg`);
    if (client.workspace.photos[mKey]) {
      client.workspace.photos[mKey] = {
        scope,
        fileName: `${slotId}.jpg`,
        slotId,
        deleted: true,
        updatedAt: toLocalIsoString(),
      };
    }
    if (targetMetaMap) delete targetMetaMap[slotId];
  }

  function doUndoWithFeedback() {
    if (client.undo()) {
      scheduleCloudAutoSave();
      render();
      showToast(`Undo berhasil (sisa ${client.undoCount} langkah).`);
    }
  }

  function doRedoWithFeedback() {
    if (client.redo()) {
      scheduleCloudAutoSave();
      render();
      showToast(`Redo berhasil (sisa ${client.redoCount} langkah).`);
    }
  }

  async function saveCapturedPhotoResult({ scope, slotId, targetMetaMap, onDone, withGps, out, gps, address, captureTime }) {
    const fileName = `${slotId}.jpg`;
    const mKey = photoManifestKey(scope, fileName);
    const ts = captureTime instanceof Date ? captureTime : new Date();
    const hasGpsFix = Boolean(withGps && gps && gps.lat != null && gps.lng != null);

    // Commit snapshot sebelum menimpa jika belum ada, lalu pasca-mutasi agar Undo mengembalikan tepat ke sebelumnya
    client.commitUndoSnapshot();
    client.workspace.photos[mKey] = {
      scope,
      fileName,
      slotId,
      hdDataUrl: out.hdDataUrl,
      thumbBase64: out.thumbBase64,
      driveId: '',
      fp: `${out.byteLength}_${Date.now()}`,
      hasGps: hasGpsFix,
      ...(hasGpsFix ? { lat: gps.lat, lng: gps.lng, address: address || '' } : {}),
      updatedAt: toLocalIsoString(ts),
      deleted: false,
    };

    if (targetMetaMap) {
      targetMetaMap[slotId] = {
        hasGps: hasGpsFix,
        ...(hasGpsFix ? { lat: gps.lat, lng: gps.lng, accuracy: gps.accuracy } : {}),
        ...(address ? { address } : {}),
        time: toLocalIsoString(ts),
      };
    }

    client.commitUndoSnapshot();
    await client.saveUserWorkspaceToIdb();
    if (onDone) onDone();
    showToast(hasGpsFix ? 'Foto HD + GPS tersimpan! Menyinkronkan ke Cloud...' : 'Foto HD tersimpan! Menyinkronkan ke Cloud...');
    scheduleCloudAutoSave();
  }

  let _hdHydrateDebounce = null;
  let _hdHydrateBusy = false;

  function getActiveHydrationTarget() {
    const customCp = getActiveCustomProgram();
    if (state.view === 'revit') {
      const isC = Boolean(customCp && customCp.templateType === 'revitalisasi');
      const rev = isC ? customCp.revitalisasiData : client.workspace.revitalisasi;
      const scope = isC ? `custom/${customCp.id}` : 'revit';
      const slots = activeRevitSlotsForDay(state.revitDayIdx, rev).map((s) => s.id);
      return { scope, slotIds: slots };
    }
    if (state.view === 'rehab') {
      const isC = Boolean(customCp && customCp.templateType === 'rehabilitasi');
      const reh = isC ? customCp.rehabilitasiData : client.workspace.rehabilitasi;
      const scope = isC ? `custom/${customCp.id}` : 'rehab';
      if (state.rehabTab === 'progres') return { scope, slotIds: null };
      const slots = (reh.photoLabels || []).map((_, idx) => `rehab_H${state.rehabDayIdx + 1}_${idx + 1}`);
      return { scope, slotIds: slots };
    }
    if (state.view === 'daily_doc') {
      const pg = client.workspace.dailyDoc && client.workspace.dailyDoc.pages && client.workspace.dailyDoc.pages[state.dailyPageIdx];
      return { scope: 'daily_doc', slotIds: pg ? (pg.slots || []).map((s) => s.slotId) : null };
    }
    if (state.view === 'p050100') {
      const pg = client.workspace.progress050100 && client.workspace.progress050100.pages && client.workspace.progress050100.pages[state.p050PageIdx];
      const ids = [];
      if (pg && Array.isArray(pg.titiks)) {
        for (const t of pg.titiks) ids.push(t.slotCol1, t.slotCol2, t.slotCol3);
      }
      return { scope: 'p050100', slotIds: ids.length ? ids : null };
    }
    if (state.view === 'custom' && customCp) {
      return { scope: `custom/${customCp.id}`, slotIds: null };
    }
    return { scope: null, slotIds: null };
  }

  /** PRD G15: Ganti src thumbnail slot secara in-place di DOM tanpa full-page render (anti scroll jump & anti lag) */
  function updateSlotThumbInPlace(entry) {
    if (!entry || !entry.slotId || !rootEl) return;
    const nextSrc = photoGridSrc(entry);
    if (!nextSrc) return;
    const escId = (typeof CSS !== 'undefined' && typeof CSS.escape === 'function')
      ? CSS.escape(entry.slotId)
      : String(entry.slotId).replace(/"/g, '\\"');
    const thumbEl = rootEl.querySelector(`[data-open-thumb="${escId}"]`);
    if (!thumbEl) return;
    const img = thumbEl.querySelector('img');
    if (img && img.src !== nextSrc) img.src = nextSrc;
  }

  function kickBackgroundHdHydration() {
    if (!client.currentUser || client.isAdmin(client.currentUser)) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    clearTimeout(_hdHydrateDebounce);
    _hdHydrateDebounce = setTimeout(async () => {
      if (_hdHydrateBusy) return;
      _hdHydrateBusy = true;
      try {
        const target = getActiveHydrationTarget();
        await client.hydrateMissingHdPhotos({
          scope: target.scope,
          slotIds: target.slotIds,
          maxItems: 12,
          concurrency: 2,
          onPhotoHydrated: (_mKey, entry) => updateSlotThumbInPlace(entry),
        });
      } catch (_) {
      } finally {
        _hdHydrateBusy = false;
      }
    }, 250);
  }

  async function pickAndSavePhoto({ scope, slotId, aspect = 16 / 9, initialRotation = 0, label, projectTitle, targetMetaMap, onDone, withGps = false, sourceMode = null }) {
    const targetAspect = Number(aspect) > 0 ? Number(aspect) : 16 / 9;
    const useNativeCamera = sourceMode ? (sourceMode === 'camera') : Boolean(withGps);
    const input = useNativeCamera ? cameraInput : galleryInput;
    // PRD G11: Panaskan sinyal GPS sejak tombol Kamera + GPS diketuk agar langsung terkunci saat kembali dari kamera
    const preGpsPromise = withGps ? getCurrentGpsPosition(9000) : null;
    input.value = '';
    input.onchange = async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      // Validasi ketat khusus file foto saja (PRD G2: tolak video, PDF, dokumen, audio)
      if (global.SitePhoto && global.SitePhoto.validateImageFileOnly) {
        const chk = global.SitePhoto.validateImageFileOnly(file);
        if (!chk.ok) {
          input.value = '';
          showAlertModal('Bukan File Foto', chk.reason, 'warn');
          return;
        }
      }
      showBlockingBusy('Memuat Pratinjau Foto HD...', 'Menyiapkan editor crop & GPS Map Camera...');
      try {
        const { img } = await global.SitePhoto.loadImageFromFile(file);
        const warmGps = withGps && global.SitePhoto.getCachedGpsPosition ? global.SitePhoto.getCachedGpsPosition(180000) : null;
        closeModal();
        if (global.SiteCamera && global.SiteCamera.openPhotoReviewModal) {
          global.SiteCamera.openPhotoReviewModal({
            modalRoot,
            sourceCanvasOrImg: img,
            slotLabel: label,
            projectTitle,
            withGps,
            gps: warmGps,
            gpsPromise: preGpsPromise,
            initialAspect: targetAspect,
            initialRotation,
            captureTime: new Date(),
            onConfirm: async ({ out, gps, address, captureTime }) => {
              await saveCapturedPhotoResult({
                scope, slotId, targetMetaMap, onDone, withGps, out, gps, address, captureTime,
              });
            },
          });
          return;
        }
        const captureTime = new Date();
        let gps = null;
        let addr = '';
        if (withGps) {
          gps = await getCurrentGpsPosition(9000);
          if (gps) addr = await reverseGeocodeAddress(gps.lat, gps.lng);
        }
        const wm = withGps && gps ? {
          projectTitle,
          fallbackArea: projectTitle,
          slotLabel: label,
          lat: gps.lat,
          lng: gps.lng,
          accuracy: gps.accuracy,
          address: addr,
          time: captureTime,
          note: 'Captured by GPS Map Camera',
        } : null;
        const out = await encodeProcessedSlotPhoto(file, targetAspect, { withGps: Boolean(wm), wm, rotationDeg: initialRotation });
        await saveCapturedPhotoResult({ scope, slotId, targetMetaMap, onDone, withGps, out, gps, address: addr, captureTime });
      } catch (e) {
        closeModal();
        showAlertModal('Gagal Memproses Foto', String(e && e.message ? e.message : e));
      }
    };
    input.click();
  }

  function deleteSinglePhotoWithUndo({ scope, slotId, targetMetaMap, label, onChanged }) {
    client.commitUndoSnapshot();
    tombstoneSlotPhoto(scope, slotId, targetMetaMap);
    client.commitUndoSnapshot();
    client.saveUserWorkspaceToIdb();
    if (onChanged) onChanged();
    scheduleCloudAutoSave();
    showToast(`Foto "${label || slotId}" dihapus.`, 'warn', {
      actionLabel: 'UNDO',
      onAction: () => doUndoWithFeedback(),
    });
  }

  /**
   * Modal Aksi Slot Foto (PRD G1 & G2):
   * - Tepat 3 opsi pengambilan foto:
   *   1. Kamera Bawaan + GPS
   *   2. Kamera Bawaan + Tanpa GPS
   *   3. Ambil dari Galeri + Media Lainnya (khusus file foto saja)
   * - Otomatis memuat resolusi HD dari Google Drive jika foto lama masih berupa preview/thumbnail.
   */
  function openPhotoActionModal({ scope, slotId, aspect = 16 / 9, label, projectTitle, targetMetaMap, allowGallery = true, onChanged }) {
    const targetAspect = Number(aspect) > 0 ? Number(aspect) : 16 / 9;
    const entry = getPhotoEntry(scope, slotId);
    let curSrc = photoSrc(entry);
    const meta = resolveSlotPhotoMeta(targetMetaMap, slotId, entry);
    const hasHd = Boolean(entry && entry.hdDataUrl && entry.hdDataUrl.length >= 30000 && !entry.legacyEnhanced);
    const needsAutoHd = Boolean(entry && !hasHd && (entry.driveId || entry.thumbBase64));

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:470px">
          <div class="row-between">
            <strong style="font-size:15px">${esc(label || slotId)}</strong>
            <button id="m-x" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          ${curSrc ? `<img id="m-prev-img" class="modal-preview-img" src="${curSrc}" alt="Preview" style="cursor:zoom-in" title="Ketuk untuk layar penuh" />` : `<div class="muted">Belum ada foto pada slot ini.</div>`}
          <div class="row-wrap" style="gap:6px">
            ${meta && meta.hasGps
              ? `<div class="badge badge-ok">${ico('check', 13)} GPS: ${Number(meta.lat).toFixed(5)}, ${Number(meta.lng).toFixed(5)}${meta.address ? ` • ${esc(meta.address)}` : ''}</div>`
              : (entry ? `<div class="badge badge-warn">${ico('warn', 13)} Foto Tanpa GPS</div>` : '')}
            ${entry ? `<div id="m-hd-badge" class="badge ${hasHd ? 'badge-ok' : 'badge-warn'}">${hasHd ? 'HD Jelas' : (needsAutoHd ? 'Memuat HD...' : 'Preview')}</div>` : ''}
          </div>
          <div class="stack">
            <button id="m-cam-gps" class="btn btn-primary btn-block">${ico('camera', 17)} 1. Kamera Bawaan + GPS</button>
            <button id="m-cam-nogps" class="btn btn-soft btn-block">${ico('phone', 17)} 2. Kamera Bawaan + Tanpa GPS</button>
            ${allowGallery
              ? `<button id="m-gal" class="btn btn-outline btn-block">${ico('gallery', 17)} 3. Ambil dari Galeri + Media Lainnya</button>`
              : `<div class="alert-box alert-warn" style="font-size:12px">Galeri dinonaktifkan di Pengaturan Proyek (wajib Kamera GPS).</div>`}
            ${entry && curSrc ? `
              <div class="row">
                <button id="m-fs" class="btn btn-soft btn-sm" style="flex:1">${ico('zoomIn', 15)} Layar Penuh (HD)</button>
                <a id="m-save-hp" href="${curSrc}" download="${esc(slotId)}.jpg" class="btn btn-outline btn-sm" style="flex:1;text-decoration:none">${ico('download', 15)} Simpan HP</a>
              </div>` : ''}
            ${entry ? `<button id="m-del" class="btn btn-danger btn-block">${ico('trash', 16)} Hapus Foto Ini</button>` : ''}
          </div>
        </div>
      </div>`;

    let closed = false;
    modalRoot.querySelector('#m-x').onclick = () => { closed = true; closeModal(); };

    // PRD G1: Otomatis upgrade pratinjau modal ke resolusi HD dari Google Drive tanpa perlu klik manual
    if (needsAutoHd) {
      client.ensurePhotoHd(scope, slotId).then((hdUrl) => {
        if (closed || !hdUrl) return;
        curSrc = hdUrl;
        const imgEl = modalRoot.querySelector('#m-prev-img');
        const saveEl = modalRoot.querySelector('#m-save-hp');
        const badgeEl = modalRoot.querySelector('#m-hd-badge');
        if (imgEl) imgEl.src = hdUrl;
        if (saveEl) saveEl.href = hdUrl;
        if (badgeEl) {
          const isHdNow = hdUrl.length > 16000;
          badgeEl.textContent = isHdNow ? 'HD Jelas' : 'Lokal';
          badgeEl.className = `badge ${isHdNow ? 'badge-ok' : 'badge-warn'}`;
        }
        if (onChanged) onChanged();
      }).catch(() => {
        const badgeEl = modalRoot.querySelector('#m-hd-badge');
        if (badgeEl && !closed) badgeEl.textContent = 'Preview Offline';
      });
    }

    modalRoot.querySelector('#m-cam-gps').onclick = () => {
      closed = true;
      closeModal();
      pickAndSavePhoto({ scope, slotId, aspect: targetAspect, label, projectTitle, targetMetaMap, onDone: onChanged, withGps: true, sourceMode: 'camera' });
    };
    modalRoot.querySelector('#m-cam-nogps').onclick = () => {
      closed = true;
      closeModal();
      pickAndSavePhoto({ scope, slotId, aspect: targetAspect, label, projectTitle, targetMetaMap, onDone: onChanged, withGps: false, sourceMode: 'camera' });
    };
    const galBtn = modalRoot.querySelector('#m-gal');
    if (galBtn) {
      galBtn.onclick = () => {
        closed = true;
        closeModal();
        pickAndSavePhoto({ scope, slotId, aspect: targetAspect, label, projectTitle, targetMetaMap, onDone: onChanged, withGps: false, sourceMode: 'gallery' });
      };
    }

    const openFs = () => {
      closed = true;
      closeModal();
      if (global.SiteSend && global.SiteSend.openFullscreenPhotoModal) {
        const freshEntry = getPhotoEntry(scope, slotId);
        const freshSrc = photoSrc(freshEntry) || curSrc;
        const isFreshHd = Boolean(freshEntry && freshEntry.hdDataUrl && freshEntry.hdDataUrl.length > 16000);
        global.SiteSend.openFullscreenPhotoModal({
          modalRoot,
          client,
          items: [{
            src: freshSrc,
            title: label || slotId,
            gpsMeta: meta,
            _hdLoaded: isFreshHd,
            loadHd: !isFreshHd ? () => client.ensurePhotoHd(scope, slotId) : null,
            onHdLoaded: () => { if (onChanged) onChanged(); },
          }],
          onDelete: () => deleteSinglePhotoWithUndo({ scope, slotId, targetMetaMap, label, onChanged }),
        });
      }
    };
    const prevImg = modalRoot.querySelector('#m-prev-img');
    const fsBtn = modalRoot.querySelector('#m-fs');
    if (prevImg) prevImg.onclick = openFs;
    if (fsBtn) fsBtn.onclick = openFs;

    const delBtn = modalRoot.querySelector('#m-del');
    if (delBtn) {
      delBtn.onclick = () => {
        if (!confirm(`Hapus foto "${label || slotId}"?`)) return;
        closed = true;
        closeModal();
        deleteSinglePhotoWithUndo({ scope, slotId, targetMetaMap, label, onChanged });
      };
    }
  }

  /** Dialog Daftar Akun Baru (B1: Konfirmasi Sandi, Validasi Spasi/Min 3, Status Cloud) */
  function openRegisterModal() {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:450px">
          <div class="row-between">
            <h3 style="margin:0;font-size:17px">${ico('user', 18)} Daftar Akun Baru</h3>
            <button id="reg-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="badge ${navigator.onLine ? 'badge-ok' : 'badge-warn'}" style="align-self:flex-start">
            ${ico('cloud', 14)} ${navigator.onLine ? 'Terhubung ke Cloud (Firebase + Spreadsheet)' : 'Mode Offline — sambungkan internet untuk mendaftar'}
          </div>
          <div class="field"><label>Nama Lengkap</label><input id="reg-name" class="input" placeholder="Misal: Budi Santoso" /></div>
          <div class="field"><label>Username (tanpa spasi, min 3 huruf)</label><input id="reg-user" class="input" autocapitalize="none" autocorrect="off" placeholder="budi" /></div>
          <div class="field"><label>Kata Sandi (min 3 karakter)</label><input id="reg-pass" type="password" class="input" placeholder="Masukkan kata sandi" /></div>
          <div class="field"><label>Konfirmasi Kata Sandi</label><input id="reg-pass2" type="password" class="input" placeholder="Ulangi kata sandi" /></div>
          <div id="reg-err" class="alert-box alert-err hidden"></div>
          <button id="reg-submit" class="btn btn-primary btn-block">Kirim Pendaftaran (Menunggu ACC)</button>
        </div>
      </div>`;
    modalRoot.querySelector('#reg-close').onclick = closeModal;
    modalRoot.querySelector('#reg-submit').onclick = async () => {
      const displayName = modalRoot.querySelector('#reg-name').value.trim();
      const username = modalRoot.querySelector('#reg-user').value.trim();
      const password = modalRoot.querySelector('#reg-pass').value;
      const confirmPassword = modalRoot.querySelector('#reg-pass2').value;
      const errBox = modalRoot.querySelector('#reg-err');
      errBox.classList.add('hidden');
      if (username.length < 3 || /\s/.test(username)) {
        errBox.textContent = 'Username minimal 3 karakter dan tidak boleh mengandung spasi.';
        errBox.classList.remove('hidden');
        return;
      }
      try {
        await client.register({ displayName, username, password, confirmPassword });
        closeModal();
        showAlertModal('Pendaftaran Berhasil', `Akun @${username} sudah dikirim ke Firebase & Spreadsheet.\nSilakan minta Superadmin menyetujui (ACC) sebelum login.`, 'check');
      } catch (e) {
        errBox.textContent = String(e && e.message ? e.message : e);
        errBox.classList.remove('hidden');
      }
    };
  }

  /** Dialog Lupa Kata Sandi (B1: Sinkron Apps Script + Firebase) */
  function openForgotPasswordModal() {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:440px">
          <div class="row-between">
            <h3 style="margin:0;font-size:17px">${ico('shield', 18)} Reset / Lupa Kata Sandi</h3>
            <button id="fp-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="muted" style="font-size:12.5px">Masukkan username akun Anda dan kata sandi baru. Perubahan langsung disinkronkan ke Firebase &amp; Google Spreadsheet.</div>
          <div class="field"><label>Username</label><input id="fp-user" class="input" autocapitalize="none" value="${esc(client.lastUsername || '')}" placeholder="Username akun Anda" /></div>
          <div class="field"><label>Kata Sandi Baru</label><input id="fp-pass" type="password" class="input" placeholder="Minimal 3 karakter" /></div>
          <div class="field"><label>Konfirmasi Sandi Baru</label><input id="fp-pass2" type="password" class="input" placeholder="Ulangi kata sandi baru" /></div>
          <div id="fp-err" class="alert-box alert-err hidden"></div>
          <button id="fp-submit" class="btn btn-primary btn-block">Reset Kata Sandi</button>
        </div>
      </div>`;
    modalRoot.querySelector('#fp-close').onclick = closeModal;
    modalRoot.querySelector('#fp-submit').onclick = async () => {
      const username = modalRoot.querySelector('#fp-user').value.trim();
      const newPassword = modalRoot.querySelector('#fp-pass').value;
      const confirmPassword = modalRoot.querySelector('#fp-pass2').value;
      const errBox = modalRoot.querySelector('#fp-err');
      errBox.classList.add('hidden');
      try {
        await client.resetPassword({ username, newPassword, confirmPassword });
        closeModal();
        showAlertModal('Sandi Berhasil Diubah', `Kata sandi untuk akun @${username} telah diperbarui. Silakan masuk menggunakan kata sandi baru Anda.`, 'check');
      } catch (e) {
        errBox.textContent = String(e && e.message ? e.message : e);
        errBox.classList.remove('hidden');
      }
    };
  }

  function renderInstallBannerHtml() {
    if (!isIosSafariInstallPromptNeeded()) return '';
    return `
      <div class="install-banner stack">
        <div class="row-between">
          <strong>${ico('phone', 16)} Pasang SiteReport Pro di Layar Utama</strong>
          <button id="dismiss-banner-btn" class="btn btn-soft btn-sm">Tutup</button>
        </div>
        <div>Di Safari iPhone: ketuk tombol <strong>Bagikan (Share)</strong> lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong> untuk akses layar penuh &amp; offline.</div>
      </div>`;
  }

  function renderTopbar(title, subtitle, { backTo = null, showSync = false, showHistory = false, resetScope = null, themeCls = '' } = {}) {
    return `
      <div class="topbar ${themeCls}">
        ${backTo ? `<button class="icon-btn" id="nav-back-btn" title="Kembali">${ico('back', 19)}</button>` : ''}
        <div class="topbar-title-wrap">
          <div class="topbar-title">${esc(title)}</div>
          <div class="topbar-sub">${esc(subtitle)}</div>
        </div>
        ${showHistory ? `
          <button class="icon-btn" id="btn-undo" title="Undo (${client.undoCount})" ${client.canUndo ? '' : 'disabled'}>${ico('undo', 18)}</button>
          <button class="icon-btn" id="btn-redo" title="Redo (${client.redoCount})" ${client.canRedo ? '' : 'disabled'}>${ico('redo', 18)}</button>
        ` : ''}
        ${resetScope ? `<button class="icon-btn" id="btn-top-reset" title="Reset ke Setelan Awal">${ico('reset', 18)}</button>` : ''}
        ${showSync ? `<button class="icon-btn" id="top-sync-btn" title="Sinkron Cloud">${ico('cloud', 18)}</button>` : ''}
      </div>`;
  }

  /** Banner Mode Periksa Admin (D3 + C2 + C5) */
  function renderAdminReviewBannerHtml() {
    const sub = client.activeEditingSubmission;
    if (!sub) return '';
    return `
      <div class="card stack" style="background:#FFFBEB;border:2px solid #F59E0B;padding:12px">
        <div class="row-between">
          <div>
            <strong style="color:#92400E;font-size:14px">${ico('shield', 16)} Mode Periksa Admin</strong>
            <div class="muted" style="color:#78350F;font-size:12px">Memeriksa kiriman: <strong>${esc(sub.title)}</strong> (@${esc(sub.username)})</div>
          </div>
          <button id="rev-exit-admin" class="btn btn-soft btn-sm">Selesai Periksa</button>
        </div>
        <div class="row-wrap">
          <button id="rev-repair-photos" class="btn btn-amber btn-sm">${ico('repair', 14)} Perbaiki &amp; Muat Ulang Foto Asli</button>
          <button id="rev-save-revision" class="btn btn-success btn-sm">${ico('check', 14)} Simpan Revisi ke Cloud</button>
        </div>
      </div>`;
  }

  function bindAdminReviewBanner(programType, customProgramId = null, isRehabProgress = false) {
    const sub = client.activeEditingSubmission;
    if (!sub) return;
    const exitBtn = rootEl.querySelector('#rev-exit-admin');
    if (exitBtn) {
      exitBtn.onclick = () => {
        client.exitAdminReviewMode();
        state.activeCustomId = null;
        state.view = 'admin';
        render();
        showToast('Keluar dari Mode Periksa Admin. Workspace Anda dipulihkan.');
      };
    }
    const repBtn = rootEl.querySelector('#rev-repair-photos');
    if (repBtn) {
      repBtn.onclick = async () => {
        showBlockingBusy('Memuat Ulang Foto Asli Drive...', 'Menghubungkan ke Google Drive...');
        const res = await client.repairSubmissionPhotos(sub, { onProgress: updateBlockingBusy });
        closeModal();
        render();
        showToast(res.message || 'Selesai memuat ulang foto.', res.ok ? 'ok' : 'warn');
      };
    }
    const saveBtn = rootEl.querySelector('#rev-save-revision');
    if (saveBtn) {
      saveBtn.onclick = async () => {
        showBlockingBusy('Menyimpan Revisi Admin...', 'Mengunggah pembaruan ke Firebase, Drive & Spreadsheet...');
        try {
          await client.pushSubmissionToAdmin({
            programType,
            customProgramId,
            isRehabProgress,
            onStatus: updateBlockingBusy,
          });
          closeModal();
          showToast('Revisi Admin berhasil disimpan ke Cloud!');
          global.SiteAdmin.resetCache();
        } catch (err) {
          closeModal();
          showToast(`Gagal menyimpan revisi: ${err && err.message ? err.message : err}`, 'err');
        }
      };
    }
  }

  /** Period Switcher Seragam & Mobile-Safe (PRD G12: tombol Minggu Lalu & Minggu Depan utuh + Riwayat Minggu jelas) */
  function renderPeriodSwitcherBar({ moduleType, labelText, rangeText, currentDateValue, savedList, weekInputId = null, weekValue = null, accent = '#0B3C7D' }) {
    const list = savedList || client.listSavedPeriods(moduleType);
    const isWeekly = Boolean(weekInputId);
    return `
      <div class="card stack" style="padding:12px;gap:8px;border-left:4px solid ${accent}">
        <div class="row-between" style="gap:6px">
          <strong style="font-size:13px;color:${accent}">${ico('calendar', 15)} ${esc(labelText)}</strong>
          <span class="badge badge-info" style="flex-shrink:0">${esc(rangeText)}</span>
        </div>
        ${isWeekly ? `
          <div class="row" style="gap:6px;align-items:center">
            <button type="button" id="per-prev" class="btn btn-outline btn-sm" style="flex:1;min-width:0;padding:6px 8px;font-size:12px" title="Mundur ke Minggu Sebelumnya">${ico('chevLeft', 15)} Lalu</button>
            <div class="row" style="gap:4px;flex-shrink:0;align-items:center">
              <span class="muted" style="font-size:11.5px;font-weight:700">Mgg</span>
              <input id="${weekInputId}" type="number" min="1" max="52" class="input" style="width:58px;min-height:36px;padding:4px 6px;text-align:center;font-weight:800" value="${esc(weekValue)}" title="Minggu ke-" />
            </div>
            <button type="button" id="per-next" class="btn btn-outline btn-sm" style="flex:1;min-width:0;padding:6px 8px;font-size:12px" title="Maju ke Minggu Berikutnya">Depan ${ico('chevRight', 15)}</button>
          </div>
          <div class="row" style="gap:8px;align-items:center">
            <span class="muted" style="font-size:11.5px;font-weight:600;white-space:nowrap">Mulai (Senin):</span>
            <input id="per-date" type="date" class="input" style="flex:1;min-width:0;min-height:36px;padding:5px 8px" value="${esc(currentDateValue)}" />
          </div>
        ` : `
          <div class="row" style="gap:6px;align-items:center">
            <button type="button" id="per-prev" class="btn btn-outline btn-sm" style="flex-shrink:0;padding:6px 9px" title="Hari Sebelumnya">${ico('chevLeft', 16)}</button>
            <input id="per-date" type="date" class="input" style="flex:1;min-width:0;min-height:36px;padding:5px 8px" value="${esc(currentDateValue)}" />
            <button type="button" id="per-next" class="btn btn-outline btn-sm" style="flex-shrink:0;padding:6px 9px" title="Hari Berikutnya">${ico('chevRight', 16)}</button>
          </div>
        `}
        ${list.length > 0 ? `
          <div class="stack" style="gap:4px">
            <div class="muted" style="font-size:11px;font-weight:700">${isWeekly ? 'Riwayat Minggu Dipilih (geser ↔ untuk pindah minggu):' : 'Riwayat Tanggal Dipilih (geser ↔):'}</div>
            <div class="period-strip">
              ${list.map((p) => `
                <button type="button" class="period-pill ${p.isCurrent ? 'active' : ''}" data-period-key="${esc(p.key)}" data-period-week="${p.week}">
                  ${esc(p.label)} • ${p.photoCount} foto
                </button>`).join('')}
            </div>
          </div>` : ''}
      </div>`;
  }

  /** ====== 1. LOGIN VIEW (B1: Gradient Corporate Navy + App Logo + Eye Toggle + Lupa Sandi) ====== */
  function renderLoginView() {
    rootEl.innerHTML = `
      <div class="login-screen">
        <div class="login-hero">
          <div class="login-logo-ring">
            <img src="./icons/app_logo.png" alt="SiteReport Pro" />
          </div>
          <h1 class="login-title">SiteReport Pro</h1>
          <div class="login-subtitle">Laporan Harian &amp; Dokumentasi Proyek Konstruksi</div>
        </div>

        <div class="login-body">
          ${renderInstallBannerHtml()}
          <div class="card login-card stack">
            <div style="text-align:center">
              <strong style="font-size:17px;color:var(--primary)">Masuk Akun</strong>
              <div class="muted" style="font-size:12.5px">Tersinkron penuh Firebase, Google Drive &amp; Spreadsheet</div>
            </div>
            <form id="login-form" class="stack">
              <div class="field">
                <label>Nama Pengguna</label>
                <input id="login-username" class="input" autocomplete="username" autocapitalize="none" autocorrect="off" value="${esc(client.lastUsername || '')}" placeholder="Masukkan username..." required />
              </div>
              <div class="field">
                <label>Kata Sandi</label>
                <div class="pwd-wrap">
                  <input id="login-password" type="${state.showLoginPassword ? 'text' : 'password'}" class="input" autocomplete="current-password" placeholder="Masukkan kata sandi..." required />
                  <button type="button" id="toggle-pwd-btn" class="pwd-eye-btn" title="Tampilkan / Sembunyikan Sandi">${ico(state.showLoginPassword ? 'eyeOff' : 'eye', 18)}</button>
                </div>
              </div>
              <div class="row-between">
                <span class="muted" style="font-size:11.5px">1 Akun = 1 Perangkat Aktif</span>
                <button type="button" id="open-forgot-btn" class="link-btn">Lupa Sandi?</button>
              </div>
              ${state.loginError ? `<div class="alert-box alert-err">${esc(state.loginError)}</div>` : ''}
              <button type="submit" id="login-submit-btn" class="btn btn-primary btn-block" ${state.loginProgress ? 'disabled' : ''}>
                ${state.loginProgress ? `<span class="spinner"></span> ${esc(state.loginProgress)}` : 'Masuk & Tarik Data Cloud'}
              </button>
            </form>
            <div class="row">
              <button id="open-reg-btn" type="button" class="btn btn-outline" style="flex:1">Daftar Akun Baru</button>
              <button id="open-srv-login" type="button" class="btn btn-soft">${ico('settings', 16)} Server</button>
            </div>
          </div>
        </div>
      </div>`;

    bindBannerDismiss();
    rootEl.querySelector('#toggle-pwd-btn').onclick = () => {
      const uVal = rootEl.querySelector('#login-username').value;
      const pVal = rootEl.querySelector('#login-password').value;
      state.showLoginPassword = !state.showLoginPassword;
      renderLoginView();
      rootEl.querySelector('#login-username').value = uVal;
      rootEl.querySelector('#login-password').value = pVal;
    };
    rootEl.querySelector('#open-forgot-btn').onclick = openForgotPasswordModal;
    rootEl.querySelector('#open-reg-btn').onclick = openRegisterModal;
    rootEl.querySelector('#open-srv-login').onclick = () => global.SiteModals.openServerSettingsModal({ modalRoot, client, onSaved: render, onToast: showToast });
    rootEl.querySelector('#login-form').onsubmit = async (ev) => {
      ev.preventDefault();
      const u = rootEl.querySelector('#login-username').value.trim();
      const p = rootEl.querySelector('#login-password').value;
      state.loginError = '';
      state.loginProgress = 'Memverifikasi akun...';
      const btn = rootEl.querySelector('#login-submit-btn');
      if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> ${esc(state.loginProgress)}`; }
      try {
        const loggedIn = await client.login(u, p, {
          onProgress: (m) => {
            state.loginProgress = m;
            const b = rootEl.querySelector('#login-submit-btn');
            if (b) b.innerHTML = `<span class="spinner"></span> ${esc(m)}`;
          },
        });
        state.loginProgress = '';
        state.userTodaySubs = null;
        state.userSubsFetchedFor = '';
        client.requestNotificationPermission();
        state.view = client.isAdmin(loggedIn) ? 'admin' : 'dashboard';
        render();
        kickBackgroundHdHydration();
        showToast(`Selamat datang, ${loggedIn.displayName || loggedIn.username}!`);
      } catch (e) {
        state.loginProgress = '';
        state.loginError = String(e && e.message ? e.message : e);
        renderLoginView();
        rootEl.querySelector('#login-username').value = u;
      }
    };
  }

  /** ====== 2. USER DASHBOARD (B2 + A6: m-BCA Curved Header, 3+2 Tiles, Antrean Offline, Pengingat Revit+Rehab, Strict RBAC) ====== */
  function renderDashboardView() {
    const u = client.currentUser;
    const isSuper = client.isSuperAdmin(u);
    const rev = client.workspace.revitalisasi;
    const reh = client.workspace.rehabilitasi;
    const dd = client.workspace.dailyDoc;
    const p0 = client.workspace.progress050100;
    const customs = (client.workspace.extras && client.workspace.extras.customPrograms) || [];
    const queue = Array.isArray(client.pendingSyncQueue) ? client.pendingSyncQueue : [];
    const avHtml = global.SiteIcons ? global.SiteIcons.renderUserAvatarHtml(u, 48) : '';

    // Muat status kiriman hari ini secara non-blocking untuk kartu Pengingat
    if (state.userSubsFetchedFor !== u.id && navigator.onLine) {
      state.userSubsFetchedFor = u.id;
      client.fetchSubmissions({ onlyUserId: u.id, onlyUsername: u.username })
        .then((list) => {
          state.userTodaySubs = list || [];
          if (state.view === 'dashboard') renderDashboardView();
        })
        .catch(() => {});
    }

    const todayKey = dateKeyLocal(new Date());
    const todaySubs = Array.isArray(state.userTodaySubs)
      ? state.userTodaySubs.filter((s) => String(s.updatedAt || '').slice(0, 10) === todayKey)
      : [];
    const revitSentToday = todaySubs.some((s) => s.programType === 'revitalisasi');
    const rehabSentToday = todaySubs.some((s) => s.programType === 'rehabilitasi');

    const allowRevit = client.isAllowed('revitalisasi');
    const allowRehab = client.isAllowed('rehabilitasi');
    const allowDaily = client.isAllowed('dok_harian');
    const allowP050 = client.isAllowed('0_50_100');
    const allowCustom = client.isAllowed('custom');

    const todayIdx = currentDayIndexMonSun();
    const todaySum = revitDaySummary(todayIdx);
    const rehMetrics = calcRehabMetrics(reh);
    const rehTodayPhotos = countPhotosInScope('rehab', `rehab_H${todayIdx + 1}_`);
    const syncProg = client.cloudSyncProgress || { active: false };

    rootEl.innerHTML = `
      <!-- Header Melengkung m-Laporan (persis Android m-BCA gradient) -->
      <div class="dash-header">
        <div class="row-between" style="align-items:flex-start">
          <div class="row" style="gap:11px;min-width:0;flex:1">
            <div id="open-profile-btn" class="avatar-circle" style="width:48px;height:48px" title="Biodata & Profil">${avHtml}</div>
            <div style="min-width:0;flex:1">
              <div style="font-size:12px;opacity:0.82">Selamat Datang,</div>
              <div style="font-size:17px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(u.displayName || u.username)}</div>
              <div style="font-size:11.5px;opacity:0.84">@${esc(u.username)} • ${esc(client.deviceName)}</div>
            </div>
          </div>
          <div class="row" style="gap:6px">
            <button id="btn-restore-cloud" class="icon-btn" title="Pulihkan Data Cloud">${ico('history', 18)}</button>
            <button id="btn-pull-cloud" class="icon-btn" title="Tarik Data dari Cloud">${ico('cloudDown', 18)}</button>
            <button id="btn-push-cloud" class="icon-btn" title="Simpan ke Cloud">${ico('cloudUp', 18)}</button>
            ${isSuper ? `<button id="btn-srv-cfg" class="icon-btn" title="Pengaturan Server">${ico('settings', 18)}</button>` : ''}
            <button id="btn-logout" class="icon-btn" style="background:rgba(220,38,38,0.35)" title="Keluar">${ico('logout', 18)}</button>
          </div>
        </div>

        <div class="dash-cloud-bar">
          <span class="status-dot ${navigator.onLine ? 'dot-on' : 'dot-off'}"></span>
          <span style="flex:1;font-size:12px">
            ${navigator.onLine ? 'Cloud Tersambung' : 'Mode Offline'}
            ${client.workspace.lastSyncedAt ? ` • Sinkron ${esc(String(client.workspace.lastSyncedAt).slice(11, 16))}` : ''}
          </span>
          ${client.isAdmin(u) ? `<button id="back-to-admin" class="btn btn-amber btn-sm" style="min-height:28px;padding:3px 10px;font-size:11.5px">${isSuper ? 'Superadmin Panel' : 'Admin Panel'}</button>` : ''}
        </div>
        ${syncProg.active ? `
          <div style="margin-top:6px">
            <div style="font-size:11.5px;opacity:0.9">${esc(syncProg.message || 'Menyinkronkan foto...')}</div>
            <div class="progress-track"><div class="progress-fill" style="width:${syncProg.total ? Math.round((syncProg.done / syncProg.total) * 100) : 40}%"></div></div>
          </div>` : ''}
      </div>

      <div class="content" style="margin-top:-12px">
        ${renderInstallBannerHtml()}
        ${client.lastCloudSyncNotice ? `<div class="alert-box alert-ok" style="font-size:12px">${ico('cloud', 14)} ${esc(client.lastCloudSyncNotice)}</div>` : ''}

        <!-- Antrean Offline (pendingSyncQueue) -->
        ${queue.length ? `
          <div class="card stack" style="background:#FFFBEB;border:1.5px solid #F59E0B;padding:12px">
            <div class="row-between">
              <strong style="color:#92400E;font-size:13.5px">${ico('warn', 16)} Antrean Kiriman Offline (${queue.length})</strong>
              <button id="btn-flush-queue" class="btn btn-amber btn-sm">${ico('send', 14)} Kirim Ulang</button>
            </div>
            <div class="muted" style="font-size:12px;color:#78350F">${queue.map((q) => esc(q.title)).join(' • ')}</div>
          </div>` : ''}

        <!-- Pengingat Tugas Hari Ini (Revitalisasi + Rehabilitasi + Status Cloud) -->
        ${(allowRevit || allowRehab) ? `
          <div class="card stack" style="background:#FFFBEB;border-color:#FDE68A;padding:12px;gap:8px">
            <strong style="font-size:13.5px;color:#92400E">${ico('calendar', 15)} Pengingat Tugas Hari Ini (${HARI_NAMA[todayIdx]})</strong>
            ${allowRevit ? `
              <div class="row-between" style="background:#fff;padding:8px 10px;border-radius:10px;border:1px solid #FDE68A">
                <div style="min-width:0;flex:1">
                  <div class="row" style="gap:6px">
                    <strong style="font-size:13px">Revitalisasi</strong>
                    <span class="badge ${revitSentToday ? 'badge-ok' : 'badge-warn'}">${revitSentToday ? 'Sudah Terkirim' : 'Wajib Kirim'}</span>
                  </div>
                  <div class="muted" style="font-size:11.5px">${todaySum.foto}/${todaySum.slotTotal} foto • ${todaySum.actCount} kegiatan • ${todaySum.workerCount} pekerja</div>
                </div>
                <div class="row" style="gap:5px">
                  <button class="btn btn-soft btn-sm" data-open="revit">Isi</button>
                  ${!isSuper ? `<button class="btn btn-success btn-sm" id="rem-send-revit">${ico('send', 13)}</button>` : ''}
                </div>
              </div>` : ''}
            ${allowRehab ? `
              <div class="row-between" style="background:#fff;padding:8px 10px;border-radius:10px;border:1px solid #FDE68A">
                <div style="min-width:0;flex:1">
                  <div class="row" style="gap:6px">
                    <strong style="font-size:13px">Rehabilitasi</strong>
                    <span class="badge ${rehabSentToday ? 'badge-ok' : 'badge-warn'}">${rehabSentToday ? 'Sudah Terkirim' : 'Wajib Kirim'}</span>
                  </div>
                  <div class="muted" style="font-size:11.5px">Realisasi ${rehMetrics.totalSdMingguIni.toFixed(1)}% • ${rehTodayPhotos}/${(reh.photoLabels || []).length} foto hari ini</div>
                </div>
                <div class="row" style="gap:5px">
                  <button class="btn btn-soft btn-sm" data-open="rehab">Isi</button>
                  ${!isSuper ? `<button class="btn btn-success btn-sm" id="rem-send-rehab">${ico('send', 13)}</button>` : ''}
                </div>
              </div>` : ''}
          </div>` : ''}

        <!-- Kartu Status Program Utama + Ekspor Langsung & Duplikat ke Custom -->
        <div class="program-grid">
          ${allowRevit ? `
            <div class="program-card-wrap">
              <button type="button" class="program-card" data-open="revit">
                <div class="program-icon" style="background:#1565C018;color:#1565C0">${ico('school', 24)}</div>
                <div style="flex:1;min-width:0">
                  <div style="font-weight:800;font-size:15px">Revitalisasi</div>
                  <div class="muted">${esc(rev.school)} • Minggu ${rev.minggu} • ${countPhotosInScope('revit')} foto • ${(rev.rooms || []).length} ruang</div>
                </div>
                <span class="badge badge-info">Buka ›</span>
              </button>
              <div class="program-card-actions">
                <button type="button" class="btn btn-soft btn-sm" id="dash-exp-revit">${ico('download', 14)} Ekspor</button>
                ${allowCustom ? `<button type="button" class="btn btn-outline btn-sm" id="dash-dup-revit">${ico('copy', 14)} Duplikat ke Custom</button>` : ''}
              </div>
            </div>` : ''}

          ${allowRehab ? `
            <div class="program-card-wrap">
              <button type="button" class="program-card" data-open="rehab">
                <div class="program-icon" style="background:#00796B18;color:#00796B">${ico('construction', 24)}</div>
                <div style="flex:1;min-width:0">
                  <div style="font-weight:800;font-size:15px">Rehabilitasi, Kurva S &amp; Progres</div>
                  <div class="muted">Minggu ${reh.minggu} • Realisasi ${rehMetrics.totalSdMingguIni.toFixed(1)}% • ${countPhotosInScope('rehab')} foto</div>
                </div>
                <span class="badge badge-info">Buka ›</span>
              </button>
              <div class="program-card-actions">
                <button type="button" class="btn btn-soft btn-sm" id="dash-exp-rehab">${ico('download', 14)} Ekspor</button>
                ${allowCustom ? `<button type="button" class="btn btn-outline btn-sm" id="dash-dup-rehab">${ico('copy', 14)} Duplikat ke Custom</button>` : ''}
              </div>
            </div>` : ''}

          ${allowDaily ? `
            <div class="program-card-wrap">
              <button type="button" class="program-card" data-open="daily_doc">
                <div class="program-icon" style="background:#0F4C9718;color:#0F4C97">${ico('camera', 24)}</div>
                <div style="flex:1;min-width:0">
                  <div style="font-weight:800;font-size:15px">Dokumentasi Harian</div>
                  <div class="muted">${formatShortDateId(dd.tanggal)} • ${(dd.pages || []).length} hal • ${countPhotosInScope('daily_doc')} foto</div>
                </div>
                <span class="badge badge-info">Buka ›</span>
              </button>
              <div class="program-card-actions">
                <button type="button" class="btn btn-soft btn-sm" id="dash-exp-dd">${ico('download', 14)} Ekspor</button>
              </div>
            </div>` : ''}

          ${allowP050 ? `
            <div class="program-card-wrap">
              <button type="button" class="program-card" data-open="p050100">
                <div class="program-icon" style="background:#D8431518;color:#D84315">${ico('chart', 24)}</div>
                <div style="flex:1;min-width:0">
                  <div style="font-weight:800;font-size:15px">Dokumentasi 0% 50% 100%</div>
                  <div class="muted">${formatShortDateId(p0.tanggal)} • ${(p0.pages || []).length} hal • ${countPhotosInScope('p050100')} foto</div>
                </div>
                <span class="badge badge-info">Buka ›</span>
              </button>
              <div class="program-card-actions">
                <button type="button" class="btn btn-soft btn-sm" id="dash-exp-p0">${ico('download', 14)} Ekspor</button>
              </div>
            </div>` : ''}
        </div>

        <!-- Program Custom (Create/Edit/Duplicate/Export/Send/Delete + Impor .xlsx) -->
        ${allowCustom ? `
          <div class="card stack" id="dash-custom-card">
            <div class="row-between">
              <strong>${ico('grid', 17)} Program Custom (${customs.length})</strong>
              <button id="btn-new-custom" class="btn btn-primary btn-sm">${ico('plus', 15)} Buat Program</button>
            </div>
            ${customs.length ? customs.map((cp) => {
              const tBadge = cp.templateType === 'revitalisasi' ? 'Revitalisasi' : (cp.templateType === 'rehabilitasi' ? 'Rehabilitasi' : 'Tabel Bebas');
              return `
                <div class="list-item" style="flex-direction:column;align-items:stretch;gap:8px">
                  <div class="row-between" style="cursor:pointer" data-open-cp="${esc(cp.id)}">
                    <div style="min-width:0;flex:1">
                      <strong style="font-size:14px">${esc(cp.name)}</strong>
                      <div class="muted" style="font-size:12px">${esc(cp.institution || cp.subtitle || tBadge)} • ${countPhotosInScope(`custom/${cp.id}`)} foto</div>
                    </div>
                    <span class="badge badge-info">${esc(tBadge)}</span>
                  </div>
                  <div class="row-wrap" style="gap:6px">
                    <button class="btn btn-primary btn-sm" data-open-cp="${esc(cp.id)}">Buka</button>
                    <button class="btn btn-soft btn-sm" data-edit-cp="${esc(cp.id)}">${ico('edit', 13)} Edit</button>
                    <button class="btn btn-outline btn-sm" data-dup-cp="${esc(cp.id)}">${ico('copy', 13)} Duplikat</button>
                    <button class="btn btn-amber btn-sm" data-exp-cp="${esc(cp.id)}">${ico('download', 13)} Ekspor</button>
                    ${!isSuper ? `<button class="btn btn-success btn-sm" data-send-cp="${esc(cp.id)}">${ico('send', 13)} Kirim</button>` : ''}
                    <button class="btn btn-danger btn-sm" data-del-cp="${esc(cp.id)}">${ico('trash', 13)}</button>
                  </div>
                </div>`;
            }).join('') : '<div class="muted">Belum ada program custom. Ketuk "+ Buat Program" atau impor struktur dari file Excel (.xlsx).</div>'}
          </div>` : ''}

        <!-- Kartu Utilitas: Uji Prototype & Ganti HP / Pulihkan Data -->
        <div class="row-wrap">
          <button type="button" id="dash-proto-btn" class="card row" style="flex:1;min-width:160px;cursor:pointer;text-align:left;padding:12px">
            <span style="color:#7C3AED">${ico('sparkle', 22)}</span>
            <div>
              <strong style="font-size:13.5px;display:block">Uji Prototype</strong>
              <span class="muted" style="font-size:11.5px">Simulasi kirim &amp; cek Cloud</span>
            </div>
          </button>
          <button type="button" id="dash-restore-card" class="card row" style="flex:1;min-width:160px;cursor:pointer;text-align:left;padding:12px">
            <span style="color:#0F766E">${ico('phone', 22)}</span>
            <div>
              <strong style="font-size:13.5px;display:block">Ganti HP / Pulihkan</strong>
              <span class="muted" style="font-size:11.5px">Multi-perangkat &amp; riwayat</span>
            </div>
          </button>
        </div>
      </div>`;

    bindBannerDismiss();
    if (u.avatarType === 'custom' && typeof client.ensureUserAvatarHd === 'function') {
      client.ensureUserAvatarHd(u).then((hd) => {
        if (!hd) return;
        const avImg = rootEl.querySelector('#open-profile-btn img');
        if (avImg && avImg.src !== hd) avImg.src = hd;
      }).catch(() => {});
    }
    rootEl.querySelector('#open-profile-btn').onclick = () => global.SiteModals.openProfileModal({ modalRoot, client, onSaved: render, onToast: showToast });
    const openRestore = () => global.SiteModals.openRestoreDataModal({ modalRoot, client, onRestored: render, onToast: showToast });
    rootEl.querySelector('#btn-restore-cloud').onclick = openRestore;
    rootEl.querySelector('#dash-restore-card').onclick = openRestore;
    rootEl.querySelector('#dash-proto-btn').onclick = () => global.SiteSend.openPrototypeSendModal({ modalRoot, client, onToast: showToast });
    const srvBtn = rootEl.querySelector('#btn-srv-cfg');
    if (srvBtn) srvBtn.onclick = () => global.SiteModals.openServerSettingsModal({ modalRoot, client, onSaved: render, onToast: showToast });
    const admBtn = rootEl.querySelector('#back-to-admin');
    if (admBtn) admBtn.onclick = () => { state.view = 'admin'; render(); };

    const flushBtn = rootEl.querySelector('#btn-flush-queue');
    if (flushBtn) {
      flushBtn.onclick = async () => {
        showBlockingBusy('Mengirim Antrean Offline...', 'Menghubungkan ke server...');
        const res = await client.flushPendingSyncQueue({ onStatus: updateBlockingBusy });
        closeModal();
        render();
        showToast(`Antrean selesai: ${res.sent} terkirim, ${res.remaining} tersisa.`, res.remaining > 0 ? 'warn' : 'ok');
      };
    }

    const remSendRevit = rootEl.querySelector('#rem-send-revit');
    if (remSendRevit) {
      remSendRevit.onclick = () => global.SiteSend.showSendReportToAdminDialog({
        modalRoot, client, programType: 'revitalisasi', initialDayIndex: todayIdx,
        onDone: () => { state.userSubsFetchedFor = ''; render(); },
        onToast: showToast,
      });
    }
    const remSendRehab = rootEl.querySelector('#rem-send-rehab');
    if (remSendRehab) {
      remSendRehab.onclick = () => global.SiteSend.showSendReportToAdminDialog({
        modalRoot, client, programType: 'rehabilitasi', initialDayIndex: todayIdx,
        onDone: () => { state.userSubsFetchedFor = ''; render(); },
        onToast: showToast,
      });
    }

    const openMainModule = (mod) => {
      state.activeCustomId = null;
      state.view = mod;
      render();
      kickBackgroundHdHydration();
    };
    rootEl.querySelectorAll('[data-open]').forEach((btn) => {
      btn.onclick = () => openMainModule(btn.getAttribute('data-open'));
    });

    // Direct exports & Duplicate to Custom from Dashboard
    const expRev = rootEl.querySelector('#dash-exp-revit');
    if (expRev) expRev.onclick = () => openRevitExportFlow(rev, 'revit');
    const expReh = rootEl.querySelector('#dash-exp-rehab');
    if (expReh) expReh.onclick = () => openRehabExportFlow(reh, 'rehab');
    const expDd = rootEl.querySelector('#dash-exp-dd');
    if (expDd) expDd.onclick = () => openDailyDocExportFlow(dd);
    const expP0 = rootEl.querySelector('#dash-exp-p0');
    if (expP0) expP0.onclick = () => openP050ExportFlow(p0);

    const dupRev = rootEl.querySelector('#dash-dup-revit');
    if (dupRev) {
      dupRev.onclick = () => {
        const cp = {
          id: `cust_${Date.now()}`,
          name: `${rev.school || 'Revitalisasi'} (Salinan)`,
          institution: rev.kab || '',
          subtitle: `Salinan Minggu ${rev.minggu}`,
          templateType: 'revitalisasi',
          customData: null,
          revitalisasiData: clone(rev),
          rehabilitasiData: null,
          updatedAt: toLocalIsoString(),
        };
        client.workspace.extras.customPrograms = client.workspace.extras.customPrograms || [];
        client.workspace.extras.customPrograms.push(cp);
        scheduleCloudAutoSave({ commitUndo: true });
        render();
        showToast(`Revitalisasi diduplikat ke Program Custom "${cp.name}"!`);
      };
    }
    const dupReh = rootEl.querySelector('#dash-dup-rehab');
    if (dupReh) {
      dupReh.onclick = () => {
        const cp = {
          id: `cust_${Date.now()}`,
          name: `${String(reh.namaPekerjaan || 'Rehabilitasi').slice(0, 42)} (Salinan)`,
          institution: reh.lokasi || '',
          subtitle: `Salinan Minggu ${reh.minggu}`,
          templateType: 'rehabilitasi',
          customData: null,
          revitalisasiData: null,
          rehabilitasiData: clone(reh),
          updatedAt: toLocalIsoString(),
        };
        client.workspace.extras.customPrograms = client.workspace.extras.customPrograms || [];
        client.workspace.extras.customPrograms.push(cp);
        scheduleCloudAutoSave({ commitUndo: true });
        render();
        showToast(`Rehabilitasi diduplikat ke Program Custom!`);
      };
    }

    const openCustomProgram = (cp) => {
      state.activeCustomId = cp.id;
      if (cp.templateType === 'revitalisasi') {
        cp.revitalisasiData = cp.revitalisasiData || global.SiteApi.defaultRevitalisasiProject(client.revitConfig);
        state.view = 'revit';
      } else if (cp.templateType === 'rehabilitasi') {
        cp.rehabilitasiData = cp.rehabilitasiData || global.SiteApi.defaultRehabProject();
        state.view = 'rehab';
      } else {
        state.view = 'custom';
      }
      render();
    };

    const newCpBtn = rootEl.querySelector('#btn-new-custom');
    if (newCpBtn) {
      newCpBtn.onclick = () => global.SiteModals.openCreateCustomProgramModal({
        modalRoot,
        client,
        onToast: showToast,
        onCreated: (cp) => {
          scheduleCloudAutoSave();
          openCustomProgram(cp);
          showToast(`Program "${cp.name}" berhasil dibuat!`);
        },
      });
    }
    rootEl.querySelectorAll('[data-open-cp]').forEach((el) => {
      el.onclick = () => {
        const cp = customs.find((x) => x.id === el.getAttribute('data-open-cp'));
        if (cp) openCustomProgram(cp);
      };
    });
    rootEl.querySelectorAll('[data-edit-cp]').forEach((b) => {
      b.onclick = () => {
        const cp = customs.find((x) => x.id === b.getAttribute('data-edit-cp'));
        if (!cp) return;
        global.SiteModals.openCreateCustomProgramModal({
          modalRoot, client, existingCp: cp, onToast: showToast,
          onCreated: () => { scheduleCloudAutoSave(); render(); showToast(`Program "${cp.name}" diperbarui.`); },
        });
      };
    });
    rootEl.querySelectorAll('[data-dup-cp]').forEach((b) => {
      b.onclick = () => {
        const srcCp = customs.find((x) => x.id === b.getAttribute('data-dup-cp'));
        if (!srcCp) return;
        const copy = clone(srcCp);
        copy.id = `cust_${Date.now()}`;
        copy.name = `${srcCp.name} (Salinan)`;
        copy.updatedAt = toLocalIsoString();
        client.workspace.extras.customPrograms.push(copy);
        scheduleCloudAutoSave({ commitUndo: true });
        render();
        showToast(`Program "${srcCp.name}" berhasil diduplikat.`);
      };
    });
    rootEl.querySelectorAll('[data-exp-cp]').forEach((b) => {
      b.onclick = () => {
        const cp = customs.find((x) => x.id === b.getAttribute('data-exp-cp'));
        if (!cp) return;
        if (cp.templateType === 'revitalisasi' && cp.revitalisasiData) {
          openRevitExportFlow(cp.revitalisasiData, `custom/${cp.id}`, cp.name);
        } else if (cp.templateType === 'rehabilitasi' && cp.rehabilitasiData) {
          openRehabExportFlow(cp.rehabilitasiData, `custom/${cp.id}`, cp.name);
        } else {
          openCustomFreeExportFlow(cp);
        }
      };
    });
    rootEl.querySelectorAll('[data-send-cp]').forEach((b) => {
      b.onclick = () => {
        const cp = customs.find((x) => x.id === b.getAttribute('data-send-cp'));
        if (!cp) return;
        global.SiteSend.showSendReportToAdminDialog({
          modalRoot, client, programType: 'custom', customProgramId: cp.id,
          onDone: () => render(),
          onToast: showToast,
        });
      };
    });
    rootEl.querySelectorAll('[data-del-cp]').forEach((b) => {
      b.onclick = () => {
        const id = b.getAttribute('data-del-cp');
        const cp = customs.find((x) => x.id === id);
        if (!confirm(`Hapus program custom "${cp ? cp.name : ''}" beserta seluruh fotonya?`)) return;
        client.commitUndoSnapshot();
        const delScope = `custom/${id}`;
        for (const [mKey, p] of Object.entries(client.workspace.photos || {})) {
          if (p && !p.deleted && p.scope === delScope) {
            client.workspace.photos[mKey] = { scope: delScope, fileName: p.fileName, slotId: p.slotId, deleted: true, updatedAt: toLocalIsoString() };
          }
        }
        client.workspace.extras.customPrograms = customs.filter((x) => x.id !== id);
        scheduleCloudAutoSave({ commitUndo: true });
        render();
        showToast('Program custom dihapus.', 'warn', { actionLabel: 'UNDO', onAction: doUndoWithFeedback });
      };
    });

    rootEl.querySelector('#btn-pull-cloud').onclick = async () => {
      showBlockingBusy('Menarik Data & Foto HD...', 'Menghubungkan ke Firebase & Google Drive...');
      try {
        const count = await client.syncFromCloud({ downloadMissingDrive: true, onProgress: (p) => updateBlockingBusy(p.message) });
        closeModal();
        render();
        showToast(`Sinkronisasi Cloud selesai (${count} foto diperbarui).`);
      } catch (e) {
        closeModal();
        showToast(String(e && e.message ? e.message : e), 'err');
      }
    };
    rootEl.querySelector('#btn-push-cloud').onclick = async () => {
      showBlockingBusy('Menyimpan ke Cloud...', 'Mengunggah foto & workspace ke Firebase & Drive...');
      try {
        const res = await client.pushWorkspaceToCloud({ uploadPendingDrive: true, onStatus: updateBlockingBusy });
        closeModal();
        render();
        if (res && res.uploadFailures > 0) {
          showToast(`Workspace tersimpan, namun ${res.uploadFailures} foto tertunda unggah ke Drive.`, 'warn');
        } else {
          showToast('Seluruh data, TTD & foto berhasil diamankan ke Cloud!');
        }
      } catch (e) {
        closeModal();
        showToast(String(e && e.message ? e.message : e), 'err');
      }
    };
    rootEl.querySelector('#btn-logout').onclick = async () => {
      clearTimeout(state.syncDebounceTimer);
      await client.logout();
      global.SiteAdmin.resetCache();
      state.activeCustomId = null;
      state.view = 'login';
      render();
    };
  }

  // ---- Export Helpers (Canva Mode + Incomplete Gate) ----
  function openRevitExportFlow(rev, scope = 'revit', customTitle = null, singleDay = null) {
    const getSlots = (di) => activeRevitSlotsForDay(di, rev);
    const totalPhotos = Array.from({ length: 7 }, (_, i) => revitDaySummary(i, rev, scope).foto).reduce((a, b) => a + b, 0);
    const dayScopes = [
      { id: 'all', label: 'Gabungan H1–H7', photoCount: totalPhotos },
      ...Array.from({ length: 7 }, (_, i) => ({
        id: `day_${i}`,
        label: `H${i + 1} ${HARI_NAMA[i]}`,
        photoCount: revitDaySummary(i, rev, scope).foto,
      })),
    ];

    const openCanva = () => {
      global.SiteExport.openExportModal({
        modalRoot,
        title: customTitle ? `${customTitle} — Minggu ${rev.minggu}` : `Revitalisasi — ${rev.school} (Minggu ${rev.minggu})`,
        subtitle: formatWeekRangeId(rev.mulai),
        scopeOptions: dayScopes,
        initialScope: singleDay != null ? `day_${singleDay}` : 'all',
        photoCount: totalPhotos,
        onRun: ({ format, scopeMode, quality, maxBytes, scaleFactor }) => {
          const di = scopeMode && scopeMode.startsWith('day_') ? Number(scopeMode.slice(4)) : null;
          return global.SiteExport.exportRevitalisasi(client, getSlots, {
            dayIndex: di,
            format,
            quality,
            maxBytes,
            scaleFactor,
            modalRoot,
            revOverride: rev,
            scope,
          });
        },
      });
    };

    // Gerbang peringatan kelengkapan sebelum ekspor (C2)
    if (global.SiteExport.confirmRevitIncompleteModal) {
      global.SiteExport.confirmRevitIncompleteModal({
        modalRoot,
        rev,
        getDaySummary: (i) => revitDaySummary(i, rev, scope),
        dayIndex: singleDay,
        onProceed: openCanva,
      });
    } else {
      openCanva();
    }
  }

  function openRehabExportFlow(reh, scope = 'rehab', customTitle = null, initialScope = 'weekly_full') {
    const dailyTotal = countPhotosInScope(scope, 'rehab_H');
    const p0 = countPhotosInScope(scope, 'rehab_0pct_');
    const p50 = countPhotosInScope(scope, 'rehab_50pct_');
    const p100 = countPhotosInScope(scope, 'rehab_100pct_');
    const dIdx = state.rehabDayIdx;
    const dayPhotos = countPhotosInScope(scope, `rehab_H${dIdx + 1}_`);

    const scopes = [
      { id: 'weekly_full', label: 'Mingguan Lengkap (Cover+Kurva S+H1–H7)', photoCount: dailyTotal },
      { id: `day_${dIdx}`, label: `Harian ${HARI_NAMA[dIdx]} (H${dIdx + 1})`, photoCount: dayPhotos },
      { id: 'gabungan_0_50_100', label: 'Gabungan 0_50_100-Pengawas', photoCount: p0 + p50 + p100 },
      { id: 'stage_0', label: 'Progres 0%', photoCount: p0 },
      { id: 'stage_50', label: 'Progres 50%', photoCount: p50 },
      { id: 'stage_100', label: 'Progres 100%', photoCount: p100 },
      { id: 'batch_3_docs', label: 'Batch 3 Dokumen (0%, 50%, 100%)', photoCount: p0 + p50 + p100 },
    ];

    global.SiteExport.openExportModal({
      modalRoot,
      title: customTitle ? `${customTitle} — Minggu ${reh.minggu}` : `Rehabilitasi — Minggu ${reh.minggu}`,
      subtitle: reh.namaPekerjaan,
      scopeOptions: scopes,
      initialScope,
      photoCount: dailyTotal,
      onRun: ({ format, scopeMode, quality, maxBytes, scaleFactor }) => {
        const isDay = scopeMode && scopeMode.startsWith('day_');
        const di = isDay ? Number(scopeMode.slice(4)) : null;
        let mode = 'weekly';
        let stagePct = 0;
        if (isDay) mode = 'day';
        else if (scopeMode === 'gabungan_0_50_100') mode = '0_50_100';
        else if (scopeMode === 'stage_0') { mode = 'stage'; stagePct = 0; }
        else if (scopeMode === 'stage_50') { mode = 'stage'; stagePct = 50; }
        else if (scopeMode === 'stage_100') { mode = 'stage'; stagePct = 100; }
        else if (scopeMode === 'batch_3_docs') mode = 'batch_3_docs';
        return global.SiteExport.exportRehab(client, {
          mode,
          dayIndex: di,
          stagePct,
          format,
          quality,
          maxBytes,
          scaleFactor,
          modalRoot,
          rehOverride: reh,
          scope,
        });
      },
    });
  }

  function openDailyDocExportFlow(dd) {
    global.SiteExport.openExportModal({
      modalRoot,
      title: `Dokumentasi Harian — ${formatDisplayDateId(dd.tanggal)}`,
      subtitle: `${(dd.pages || []).length} halaman`,
      photoCount: countPhotosInScope('daily_doc'),
      onRun: ({ format, quality, maxBytes, scaleFactor }) => global.SiteExport.exportDailyDoc(client, { format, quality, maxBytes, scaleFactor, modalRoot }),
    });
  }

  function openP050ExportFlow(p0) {
    global.SiteExport.openExportModal({
      modalRoot,
      title: `Dokumentasi 0% 50% 100% — ${formatDisplayDateId(p0.tanggal)}`,
      subtitle: `${(p0.pages || []).length} halaman`,
      photoCount: countPhotosInScope('p050100'),
      onRun: ({ format, quality, maxBytes, scaleFactor }) => global.SiteExport.exportP050100(client, { format, quality, maxBytes, scaleFactor, modalRoot }),
    });
  }

  function openCustomFreeExportFlow(cp) {
    global.SiteExport.openExportModal({
      modalRoot,
      title: `Program Custom — ${cp.name}`,
      subtitle: cp.institution || '',
      photoCount: countPhotosInScope(`custom/${cp.id}`),
      onRun: ({ format, quality, maxBytes, scaleFactor }) => global.SiteExport.exportCustomFree(client, cp, { format, quality, maxBytes, scaleFactor, modalRoot }),
    });
  }

  /** ====== 3. REVITALISASI VIEW (C2 + A1 + A2 + A5: Dukung Proyek Utama & Custom Revitalisasi Terisolasi) ====== */
  function renderRevitalisasiView() {
    const customCp = getActiveCustomProgram();
    const isCustomRev = Boolean(customCp && customCp.templateType === 'revitalisasi');
    const rev = isCustomRev ? (customCp.revitalisasiData = customCp.revitalisasiData || global.SiteApi.defaultRevitalisasiProject(client.revitConfig)) : client.workspace.revitalisasi;
    const scope = isCustomRev ? `custom/${customCp.id}` : 'revit';
    const archiveBucket = isCustomRev ? `archivedWeeksCustom_${customCp.id}` : 'archivedWeeksRevit';
    const isSuper = client.isSuperAdmin();

    const mulai = mondayOf(rev.mulai);
    const dIdx = state.revitDayIdx;
    const dayDate = addDays(mulai, dIdx);
    const day = rev.days[dIdx];
    const slots = activeRevitSlotsForDay(dIdx, rev);
    const curSum = revitDaySummary(dIdx, rev, scope);

    let completeDays = 0, weekFotos = 0, weekSlots = 0;
    for (let i = 0; i < 7; i++) {
      const s = revitDaySummary(i, rev, scope);
      weekFotos += s.foto;
      weekSlots += s.slotTotal;
      if (s.warnings.length === 0) completeDays++;
    }

    const ttdKEntry = getPhotoEntry(scope, 'ttd_ketua');
    const ttdPEntry = getPhotoEntry(scope, 'ttd_pengawas');
    const ttdKCustom = ttdKEntry ? (ttdKEntry.pngDataUrl || photoSrc(ttdKEntry)) : '';
    const ttdPCustom = ttdPEntry ? (ttdPEntry.pngDataUrl || photoSrc(ttdPEntry)) : '';
    const ttdKMode = rev.sigKetuaMode || 'default';
    const ttdPMode = rev.sigPengawasMode || 'default';
    const ttdKPrev = ttdKMode === 'custom' ? ttdKCustom : (ttdKMode === 'default' && global.SiteIcons ? global.SiteIcons.DEFAULT_KETUA_SIG_DATA_URL : '');
    const ttdPPrev = ttdPMode === 'custom' ? ttdPCustom : (ttdPMode === 'default' && global.SiteIcons ? global.SiteIcons.DEFAULT_PENGAWAS_SIG_URL : '');

    // 7-day overview chips with color status, rincian GPS vs Non-GPS (PRD G11) & quick export
    const stripHtml = Array.from({ length: 7 }, (_, i) => {
      const dt = addDays(mulai, i);
      const s = revitDaySummary(i, rev, scope);
      const stCls = s.warnings.length === 0 ? 'day-ok' : (s.nonGps > 0 ? 'day-warn' : '');
      return `
        <div class="day-chip-wrap ${i === dIdx ? 'active' : ''} ${stCls}">
          <button type="button" class="day-chip-main" data-day="${i}">
            <div class="day-chip-title">${HARI_NAMA[i]} (H${i + 1})</div>
            <div class="day-chip-sub">${formatShortDateId(dt)} • ${s.foto}/${s.slotTotal} foto</div>
            <div class="day-chip-sub">${s.workerCount} org • ${s.actCount} keg</div>
            <div class="day-chip-sub" style="font-weight:700">${s.foto > 0 ? `GPS: ${s.gpsCount} • Non-GPS: ${s.nonGps}` : 'GPS: 0 • Non-GPS: 0'}</div>
          </button>
          <button type="button" class="day-chip-exp" data-day-exp="${i}" title="Ekspor ${HARI_NAMA[i]}">${ico('download', 13)}</button>
        </div>`;
    }).join('');

    // Foto per ruang dengan Edit Nama Ruang inline, lencana GPS/Tanpa GPS & hapus cepat
    const roomGroupsHtml = (rev.rooms || []).map((room, rIdx) => {
      const rSlots = slots.filter((s) => s.roomId === room.id);
      const filled = rSlots.filter((s) => getPhotoEntry(scope, s.id)).length;
      const isDone = rSlots.length > 0 && filled === rSlots.length;
      return `
        <div class="room-card ${isDone ? 'complete' : ''}">
          <div class="row-between">
            <div style="min-width:0;flex:1">
              <strong style="font-size:14px">${ico('room', 15)} ${esc(room.name)}</strong>
              <div class="muted" style="font-size:12px">${filled} / ${rSlots.length} foto terisi</div>
            </div>
            <div class="row" style="gap:5px">
              <button type="button" class="btn btn-outline btn-sm" data-edit-room="${rIdx}" title="Ubah Nama Ruang">${ico('edit', 13)}</button>
              <button type="button" class="btn btn-soft btn-sm" data-quick-add-view="${esc(room.id)}">+ Tampak</button>
            </div>
          </div>
          <div class="slot-grid">
            ${rSlots.map((s) => {
              const entry = getPhotoEntry(scope, s.id);
              const src = photoGridSrc(entry);
              const meta = resolveSlotPhotoMeta(rev.photoMeta, s.id, entry);
              return `
                <div class="slot-card ${entry ? 'filled' : ''}" data-slot-id="${esc(s.id)}">
                  <div class="slot-thumb" data-open-thumb="${esc(s.id)}">
                    ${src ? `<img src="${src}" alt="${esc(s.label)}" loading="lazy" decoding="async" />` : `<div class="slot-empty">${ico('camera', 22)}<div>Ketuk foto<br/><strong>${esc(s.id)}</strong></div></div>`}
                    ${entry ? (meta && meta.hasGps ? `<span class="slot-gps-tag">GPS</span>` : `<span class="slot-gps-tag tag-nogps">Tanpa GPS</span>`) : ''}
                    ${entry ? `<button type="button" class="slot-del-x" data-qdel-slot="${esc(s.id)}" title="Hapus Foto">✕</button>` : ''}
                  </div>
                  <div class="slot-body">
                    <div class="slot-title">${esc(s.label)}</div>
                    <button type="button" class="btn btn-soft btn-sm btn-block" data-pick="${esc(s.id)}">${entry ? 'Ganti Foto' : 'Ambil Foto'}</button>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>`;
    }).join('');

    const toolsMaster = rev.toolsMaster || [];
    const matsMaster = rev.materialsMaster || [];

    rootEl.innerHTML = `
      ${renderTopbar(isCustomRev ? `${customCp.name} – M${rev.minggu}` : `Revitalisasi – Minggu ${rev.minggu}`, `${rev.school || 'Sekolah'} • ${formatDisplayDateId(dayDate)}`, { backTo: 'dashboard', showSync: true, showHistory: true, resetScope: 'revit' })}
      <div class="content">
        ${renderAdminReviewBannerHtml()}

        <div class="card hero-card stack">
          <div>
            <div style="font-weight:800;font-size:16px">${esc(rev.school)}</div>
            <div class="muted">Minggu ${rev.minggu} • Bulan ${rev.bulan} • ${esc(rev.kab)}</div>
          </div>
          <div class="stat-row">
            <div class="stat-box"><div class="stat-label">Hari Lengkap</div><div class="stat-val">${completeDays} / 7</div></div>
            <div class="stat-box"><div class="stat-label">Foto Terisi</div><div class="stat-val">${weekFotos} / ${weekSlots}</div></div>
            <div class="stat-box"><div class="stat-label">Ruang</div><div class="stat-val">${(rev.rooms || []).length}</div></div>
          </div>
          <div class="row-wrap">
            <button id="btn-rooms" class="btn btn-ghost-white btn-sm">${ico('room', 15)} Kelola Ruang</button>
            <button id="btn-exp-revit" class="btn btn-amber btn-sm" style="flex:1">${ico('download', 15)} Ekspor Excel / PDF</button>
            <button id="btn-quick-ttd" class="btn btn-ghost-white btn-sm">${ico('pen', 15)} TTD</button>
          </div>
          ${!isSuper ? `
            <button id="btn-send-revit" class="btn btn-success btn-sm btn-block">${ico('send', 15)} Kirim Laporan ke Admin (Harian / 1 Minggu)</button>` : ''}
        </div>

        ${renderPeriodSwitcherBar({
          moduleType: 'revit',
          labelText: 'Periode Mingguan Revitalisasi',
          rangeText: formatWeekRangeId(mulai),
          currentDateValue: dateKeyLocal(mulai),
          savedList: isCustomRev ? [] : client.listSavedPeriods('revit'),
          weekInputId: 'rev-minggu',
          weekValue: rev.minggu,
          accent: '#1565C0',
        })}

        <div class="card stack" style="padding:12px">
          <div class="day-strip">${stripHtml}</div>
          ${curSum.warnings.length
            ? `<div class="muted" style="color:var(--warn);font-size:12.5px">${ico('warn', 14)} ${HARI_NAMA[dIdx]}: ${esc(curSum.warnings.join(' • '))}</div>`
            : `<div class="badge badge-ok" style="align-self:flex-start">${ico('check', 13)} ${HARI_NAMA[dIdx]} lengkap</div>`}
        </div>

        <div class="tabs">
          <button class="tab-btn ${state.revitTab === 'foto' ? 'active' : ''}" data-rtab="foto">${ico('camera', 14)} Foto (${curSum.foto}/${curSum.slotTotal})</button>
          <button class="tab-btn ${state.revitTab === 'data' ? 'active' : ''}" data-rtab="data">${ico('edit', 14)} Data Harian</button>
          <button class="tab-btn ${state.revitTab === 'settings' ? 'active' : ''}" data-rtab="settings">${ico('pen', 14)} TTD &amp; Proyek</button>
        </div>

        ${state.revitTab === 'foto' ? `
          <div class="row-between">
            <strong style="font-size:14px">Dokumentasi ${HARI_NAMA[dIdx]} (${formatShortDateId(dayDate)})</strong>
            <button id="btn-reset-day-photos" class="btn btn-danger btn-sm">Reset Foto Hari Ini</button>
          </div>
          <div class="stack">${roomGroupsHtml}</div>
          <button id="btn-quick-add-room" class="btn btn-outline btn-block">${ico('plus', 16)} Tambah Ruang Baru</button>
        ` : state.revitTab === 'data' ? `
          <div class="card row-between" style="background:#F8FAFC;padding:10px">
            <select id="copy-from-day" class="input" style="flex:1;min-height:38px">
              ${HARI_NAMA.map((n, i) => i !== dIdx ? `<option value="${i}">Salin semua data dari ${n} (H${i + 1})</option>` : '').join('')}
            </select>
            <button id="btn-copy-day" class="btn btn-soft btn-sm">${ico('copy', 14)} Salin</button>
          </div>

          <!-- Pekerja CRUD (max 10, inline add, boleh 0) -->
          <div class="card stack">
            <div class="row-between">
              <strong>${ico('users', 16)} Tenaga Kerja (${curSum.workerCount} org • ${(day.workers || []).length}/${MAX_WORKERS})</strong>
            </div>
            ${(day.workers || []).map((w, wi) => `
              <div class="row" style="gap:6px">
                <input class="input" style="flex:1;min-height:38px" data-wname="${wi}" value="${esc(w.name)}" />
                <button class="btn btn-outline btn-sm" data-wdec="${wi}">−</button>
                <input type="number" min="0" class="input" style="width:62px;min-height:38px;text-align:center" data-wcnt="${wi}" value="${esc(w.count)}" />
                <button class="btn btn-outline btn-sm" data-winc="${wi}">+</button>
                <button class="btn btn-danger btn-sm" data-wdel="${wi}" title="Hapus">✕</button>
              </div>`).join('') || '<div class="muted">Belum ada jenis tenaga kerja.</div>'}
            ${(day.workers || []).length < MAX_WORKERS ? `
              <div class="row" style="gap:6px">
                <input id="new-worker-inp" class="input" style="flex:1;min-height:38px" placeholder="Tambah jenis pekerja (mis. Mandor, Pembantu)..." />
                <button id="btn-add-worker" class="btn btn-soft btn-sm">+ Pekerja</button>
              </div>` : `<div class="muted" style="font-size:11.5px">Batas maksimal ${MAX_WORKERS} jenis pekerja tercapai.</div>`}
          </div>

          <!-- Alat Digunakan (max 10, hapus item master, dedup case-insensitive) -->
          <div class="card stack">
            <strong>${ico('repair', 15)} Alat Digunakan (${(day.tools || []).length}/${MAX_TOOLS})</strong>
            <div class="row-wrap">
              ${toolsMaster.map((t, ti) => {
                const on = (day.tools || []).includes(t);
                return `
                  <span class="chip-pill-group">
                    <button type="button" class="chip-toggle ${on ? 'on' : ''}" data-tool="${esc(t)}">${on ? '✓ ' : ''}${esc(t)}</button>
                    <button type="button" class="chip-del-x" data-del-tool-master="${ti}" title="Hapus dari daftar alat">✕</button>
                  </span>`;
              }).join('')}
            </div>
            <div class="row">
              <input id="new-tool-inp" class="input" style="min-height:38px" placeholder="Tambah alat baru..." />
              <button id="btn-add-tool" class="btn btn-soft btn-sm">+ Alat</button>
            </div>
          </div>

          <!-- Bahan Digunakan (max 14, hapus item master, dedup case-insensitive) -->
          <div class="card stack">
            <strong>${ico('construction', 15)} Material Onsite (${(day.materials || []).length}/${MAX_MATERIALS})</strong>
            <div class="row-wrap">
              ${matsMaster.map((m, mi) => {
                const on = (day.materials || []).includes(m);
                return `
                  <span class="chip-pill-group">
                    <button type="button" class="chip-toggle ${on ? 'on' : ''}" data-mat="${esc(m)}">${on ? '✓ ' : ''}${esc(m)}</button>
                    <button type="button" class="chip-del-x" data-del-mat-master="${mi}" title="Hapus dari daftar bahan">✕</button>
                  </span>`;
              }).join('')}
            </div>
            <div class="row">
              <input id="new-mat-inp" class="input" style="min-height:38px" placeholder="Tambah bahan baru..." />
              <button id="btn-add-mat" class="btn btn-soft btn-sm">+ Bahan</button>
            </div>
          </div>

          <!-- Cuaca Multi Rentang (max 10, auto-chain start, tombol warna Cerah/Gerimis/Hujan, boleh 0) -->
          <div class="card stack">
            <div class="row-between">
              <strong>${ico('sun', 16)} Cuaca Harian (${(day.weatherPeriods || []).length}/${MAX_WEATHER} rentang)</strong>
              ${(day.weatherPeriods || []).length < MAX_WEATHER ? `<button id="btn-add-weather" class="btn btn-soft btn-sm">+ Rentang</button>` : ''}
            </div>
            ${(day.weatherPeriods || []).map((wp, pi) => `
              <div class="list-item" style="flex-direction:column;align-items:stretch;gap:7px">
                <div class="row" style="gap:6px">
                  <input type="time" class="input" style="flex:1;min-height:36px" data-ws="${pi}" value="${esc(wp.start || '07:00')}" />
                  <span class="muted">s/d</span>
                  <input type="time" class="input" style="flex:1;min-height:36px" data-we="${pi}" value="${esc(wp.end || '16:00')}" />
                  <button type="button" class="btn btn-danger btn-sm" data-wrm="${pi}" title="Hapus rentang">✕</button>
                </div>
                <div class="row" style="gap:6px">
                  <button type="button" class="weather-btn ${wp.condition === 0 ? 'w-cerah' : ''}" data-wcond="${pi}:0">${ico('sun', 14)} Cerah</button>
                  <button type="button" class="weather-btn ${wp.condition === 1 ? 'w-gerimis' : ''}" data-wcond="${pi}:1">${ico('drizzle', 14)} Gerimis</button>
                  <button type="button" class="weather-btn ${wp.condition === 2 ? 'w-hujan' : ''}" data-wcond="${pi}:2">${ico('rain', 14)} Hujan</button>
                </div>
              </div>`).join('') || '<div class="muted">Belum ada rentang cuaca. Ketuk "+ Rentang" untuk menambahkan.</div>'}
          </div>

          <!-- Kegiatan Harian (max 10, inline editable + pemilih selektif kegiatan kemarin) -->
          <div class="card stack">
            <div class="row-between">
              <strong>${ico('file', 16)} Kegiatan Pelaksanaan (${(day.acts || []).length}/${MAX_ACTS})</strong>
              ${dIdx > 0 ? `<button id="btn-pick-prev-acts" class="btn btn-soft btn-sm">${ico('copy', 14)} Pilih dr ${HARI_NAMA[dIdx - 1]}</button>` : ''}
            </div>
            ${(day.acts || []).map((a, ai) => `
              <div class="list-item" style="flex-direction:column;align-items:stretch;gap:6px">
                <div class="row" style="gap:6px">
                  <span class="badge badge-info">${ai + 1}</span>
                  <input class="input" style="flex:1;min-height:36px" data-act-t="${ai}" value="${esc(a.text || '')}" placeholder="Uraian kegiatan..." />
                  <button class="btn btn-danger btn-sm" data-del-act="${ai}">✕</button>
                </div>
                <div class="row" style="gap:6px">
                  <input class="input" style="flex:1;min-height:34px;font-size:13px" data-act-v="${ai}" value="${esc(a.volume || '')}" placeholder="Volume" />
                  <input class="input" style="flex:1;min-height:34px;font-size:13px" data-act-u="${ai}" value="${esc(a.unit || '')}" placeholder="Satuan" />
                  <input class="input" style="flex:2;min-height:34px;font-size:13px" data-act-n="${ai}" value="${esc(a.note || '')}" placeholder="Kendala / solusi" />
                </div>
              </div>`).join('') || '<div class="muted">Belum ada kegiatan dicatat.</div>'}

            ${(day.acts || []).length < MAX_ACTS ? `
              <div class="stack" style="border-top:1px dashed var(--border);padding-top:10px">
                <input id="new-act-text" class="input" placeholder="Tambah uraian kegiatan baru hari ${HARI_NAMA[dIdx]}..." />
                <div class="row" style="gap:6px">
                  <input id="new-act-vol" class="input" style="flex:1" placeholder="Volume" />
                  <input id="new-act-unit" class="input" style="flex:1" placeholder="Satuan" />
                  <input id="new-act-note" class="input" style="flex:2" placeholder="Kendala / solusi" />
                </div>
                <button id="btn-add-act" class="btn btn-primary btn-sm">+ Tambah Kegiatan</button>
              </div>` : `<div class="muted" style="font-size:11.5px">Batas maksimal ${MAX_ACTS} kegiatan tercapai.</div>`}
          </div>
        ` : `
          <!-- Tab TTD & Pengaturan -->
          <div class="card stack">
            <strong>${ico('pen', 16)} Tanda Tangan Ketua P2SP &amp; Pengawas</strong>
            <div class="list-item" style="flex-direction:column;align-items:stretch">
              <div class="row-between">
                <div>
                  <strong>TTD Ketua P2SP (Kiri)</strong>
                  <div class="muted">${ttdKMode === 'custom' ? 'Tanda tangan kustom aktif' : (ttdKMode === 'none' ? 'Dikosongkan (tanpa TTD)' : 'Bawaan template')}</div>
                </div>
                <button id="btn-ttd-ketua" class="btn btn-primary btn-sm">${ico('pen', 14)} Atur TTD</button>
              </div>
              ${ttdKPrev ? `<div class="sig-preview-wrap"><img src="${ttdKPrev}" alt="TTD Ketua" /></div>` : ''}
            </div>
            <div class="list-item" style="flex-direction:column;align-items:stretch">
              <div class="row-between">
                <div>
                  <strong>TTD Pengawas (Kanan)</strong>
                  <div class="muted">${ttdPMode === 'custom' ? 'Tanda tangan kustom aktif' : (ttdPMode === 'none' ? 'Dikosongkan (tanpa TTD)' : 'Bawaan template')}</div>
                </div>
                <button id="btn-ttd-pengawas" class="btn btn-primary btn-sm">${ico('pen', 14)} Atur TTD</button>
              </div>
              ${ttdPPrev ? `<div class="sig-preview-wrap"><img src="${ttdPPrev}" alt="TTD Pengawas" /></div>` : ''}
            </div>
          </div>

          <div class="card stack">
            <strong>${ico('school', 16)} Identitas Proyek Revitalisasi</strong>
            <div class="field"><label>Nama Sekolah</label><input id="rev-school" class="input" value="${esc(rev.school)}" /></div>
            <div class="row">
              <div class="field" style="flex:1"><label>NPSN</label><input id="rev-npsn" class="input" value="${esc(rev.npsn)}" /></div>
              <div class="field" style="flex:1"><label>Bulan Ke-</label><input id="rev-bulan" type="number" min="1" class="input" value="${esc(rev.bulan)}" /></div>
            </div>
            <div class="row">
              <div class="field" style="flex:1"><label>Kabupaten / Kota</label><input id="rev-kab" class="input" value="${esc(rev.kab)}" /></div>
              <div class="field" style="flex:1"><label>Provinsi</label><input id="rev-prov" class="input" value="${esc(rev.prov)}" /></div>
            </div>
            <div class="field"><label>Ketua P2SP (Tanda Tangan Kiri)</label><input id="rev-ketua" class="input" value="${esc(rev.ketua)}" /></div>
            <div class="field"><label>Pengawas Lapangan (Tanda Tangan Kanan)</label><input id="rev-pengawas" class="input" value="${esc(rev.pengawas)}" /></div>
            <label class="row" style="cursor:pointer">
              <input id="rev-allow-gal" type="checkbox" ${rev.allowGallery !== false ? 'checked' : ''} style="width:20px;height:20px" />
              <span><strong>Izinkan pilih foto dari galeri</strong> (matikan untuk mewajibkan kamera GPS)</span>
            </label>
            <button id="btn-save-revit-identity" type="button" class="btn btn-primary btn-block">${ico('check', 16)} Perbarui Identitas Proyek</button>
          </div>

          <div class="card stack">
            <strong>${ico('download', 16)} Backup (.zip), Restore &amp; Reset Template</strong>
            <div class="row">
              <button id="btn-backup-zip" class="btn btn-outline" style="flex:1">${ico('download', 15)} Backup (.zip)</button>
              <button id="btn-restore-zip" class="btn btn-outline" style="flex:1">${ico('upload', 15)} Restore (.zip / .json)</button>
            </div>
            <button id="btn-reset-revit" class="btn btn-danger btn-block">${ico('reset', 15)} Reset Template Revitalisasi</button>
            ${!isCustomRev ? `<button id="btn-reset-all-app" class="btn btn-outline btn-block" style="border-color:var(--err);color:var(--err)">${ico('trash', 15)} Reset Semua Template Aplikasi</button>` : ''}
          </div>
        `}
      </div>`;

    bindBackAndSync('dashboard', true, { resetScope: 'revit', customProgramId: isCustomRev ? customCp.id : null });
    bindAdminReviewBanner(isCustomRev ? 'custom' : 'revitalisasi', isCustomRev ? customCp.id : null);

    rootEl.querySelector('#btn-rooms').onclick = () => global.SiteModals.openRoomsManagerModal({ modalRoot, client, revTarget: rev, onSaved: () => { scheduleCloudAutoSave(); render(); }, onToast: showToast });
    rootEl.querySelector('#btn-quick-ttd').onclick = () => { state.revitTab = 'settings'; render(); };
    rootEl.querySelector('#btn-exp-revit').onclick = () => openRevitExportFlow(rev, scope, isCustomRev ? customCp.name : null);
    const sendRevBtn = rootEl.querySelector('#btn-send-revit');
    if (sendRevBtn) {
      sendRevBtn.onclick = () => global.SiteSend.showSendReportToAdminDialog({
        modalRoot, client,
        programType: isCustomRev ? 'custom' : 'revitalisasi',
        customProgramId: isCustomRev ? customCp.id : null,
        initialDayIndex: dIdx,
        onDone: () => render(),
        onToast: showToast,
      });
    }

    // Period switcher bindings (autoWeekDelta!)
    const swOpts = { autoWeekDelta: true, revTarget: rev, photoScope: scope, archiveBucket };
    rootEl.querySelector('#per-prev').onclick = () => {
      client.switchRevitWeek(rev.minggu, addDays(mulai, -7), swOpts);
      scheduleCloudAutoSave(); render(); kickBackgroundHdHydration();
    };
    rootEl.querySelector('#per-next').onclick = () => {
      client.switchRevitWeek(rev.minggu, addDays(mulai, 7), swOpts);
      scheduleCloudAutoSave(); render(); kickBackgroundHdHydration();
    };
    rootEl.querySelector('#per-date').onchange = (e) => {
      if (!e.target.value) return;
      client.switchRevitWeek(rev.minggu, e.target.value, swOpts);
      scheduleCloudAutoSave(); render(); kickBackgroundHdHydration();
    };
    rootEl.querySelector('#rev-minggu').onchange = (e) => {
      client.switchRevitWeek(Math.max(1, Number(e.target.value || 1)), rev.mulai, { ...swOpts, autoWeekDelta: false });
      scheduleCloudAutoSave(); render();
    };
    rootEl.querySelectorAll('[data-period-key]').forEach((b) => {
      b.onclick = () => {
        client.switchRevitWeek(Number(b.getAttribute('data-period-week') || 1), b.getAttribute('data-period-key'), { ...swOpts, autoWeekDelta: false });
        scheduleCloudAutoSave(); render(); kickBackgroundHdHydration();
      };
    });

    rootEl.querySelectorAll('[data-day]').forEach((b) => {
      b.onclick = () => { state.revitDayIdx = Number(b.getAttribute('data-day')); render(); kickBackgroundHdHydration(); };
    });
    rootEl.querySelectorAll('[data-day-exp]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        openRevitExportFlow(rev, scope, isCustomRev ? customCp.name : null, Number(b.getAttribute('data-day-exp')));
      };
    });
    rootEl.querySelectorAll('[data-rtab]').forEach((b) => {
      b.onclick = () => { state.revitTab = b.getAttribute('data-rtab'); render(); };
    });

    if (state.revitTab === 'foto') {
      rootEl.querySelectorAll('[data-edit-room]').forEach((b) => {
        b.onclick = () => {
          const ri = Number(b.getAttribute('data-edit-room'));
          const curName = rev.rooms[ri].name;
          const nn = prompt('Ubah nama ruang:', curName);
          if (!nn || !nn.trim()) return;
          rev.rooms[ri].name = nn.trim().toUpperCase();
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
      });
      rootEl.querySelectorAll('[data-quick-add-view]').forEach((b) => {
        b.onclick = () => {
          const rid = b.getAttribute('data-quick-add-view');
          const nm = prompt('Nama tampak baru (misal: TAMPAK ATAP):');
          if (!nm || !nm.trim()) return;
          const room = rev.rooms.find((r) => r.id === rid);
          if (room) {
            const up = nm.trim().toUpperCase();
            room.views.push(up.startsWith('(') ? up : `(${up})`);
            scheduleCloudAutoSave({ commitUndo: true }); render();
          }
        };
      });
      rootEl.querySelector('#btn-quick-add-room').onclick = () => {
        const nm = prompt('Nama ruang baru (misal: RUANG KELAS 5):');
        if (!nm || !nm.trim()) return;
        rev.rooms.push({
          id: `r_${Date.now()}`,
          name: nm.trim().toUpperCase(),
          views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'],
        });
        scheduleCloudAutoSave({ commitUndo: true }); render();
      };
      rootEl.querySelectorAll('[data-qdel-slot]').forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          const slotId = b.getAttribute('data-qdel-slot');
          const slotObj = slots.find((x) => x.id === slotId);
          if (!confirm(`Hapus foto "${slotObj ? slotObj.label : slotId}"?`)) return;
          rev.photoMeta = rev.photoMeta || {};
          deleteSinglePhotoWithUndo({ scope, slotId, targetMetaMap: rev.photoMeta, label: slotObj ? slotObj.label : slotId, onChanged: render });
        };
      });
      rootEl.querySelectorAll('[data-open-thumb]').forEach((el) => {
        el.onclick = () => {
          const slotId = el.getAttribute('data-open-thumb');
          const slotObj = slots.find((x) => x.id === slotId);
          if (!slotObj) return;
          rev.photoMeta = rev.photoMeta || {};
          if (!openSlotFullscreenWithHd({
            scope,
            slotId,
            title: `${HARI_NAMA[dIdx]} • ${slotObj.label}`,
            targetMetaMap: rev.photoMeta,
            onChanged: render,
          })) {
            openPhotoActionModal({
              scope, slotId: slotObj.id, aspect: slotObj.aspect,
              label: `${HARI_NAMA[dIdx]} • ${slotObj.label}`, projectTitle: rev.school || 'Revitalisasi',
              targetMetaMap: rev.photoMeta, allowGallery: rev.allowGallery !== false, onChanged: render,
            });
          }
        };
      });
      rootEl.querySelectorAll('[data-pick]').forEach((el) => {
        el.onclick = () => {
          const slotId = el.getAttribute('data-pick');
          const slotObj = slots.find((x) => x.id === slotId);
          if (!slotObj) return;
          rev.photoMeta = rev.photoMeta || {};
          openPhotoActionModal({
            scope, slotId: slotObj.id, aspect: slotObj.aspect,
            label: `${HARI_NAMA[dIdx]} • ${slotObj.label}`, projectTitle: rev.school || 'Revitalisasi',
            targetMetaMap: rev.photoMeta, allowGallery: rev.allowGallery !== false, onChanged: render,
          });
        };
      });
      rootEl.querySelector('#btn-reset-day-photos').onclick = async () => {
        if (!confirm(`Hapus semua foto pada ${HARI_NAMA[dIdx]}?`)) return;
        client.commitUndoSnapshot();
        for (const s of slots) tombstoneSlotPhoto(scope, s.id, rev.photoMeta);
        scheduleCloudAutoSave({ commitUndo: true });
        render();
        showToast(`Semua foto ${HARI_NAMA[dIdx]} telah direset.`, 'warn', { actionLabel: 'UNDO', onAction: doUndoWithFeedback });
      };
    }

    if (state.revitTab === 'data') {
      rootEl.querySelector('#btn-copy-day').onclick = () => {
        const fromIdx = Number(rootEl.querySelector('#copy-from-day').value);
        rev.days[dIdx] = clone(rev.days[fromIdx]);
        scheduleCloudAutoSave({ commitUndo: true });
        render();
        showToast(`Data ${HARI_NAMA[fromIdx]} disalin ke ${HARI_NAMA[dIdx]}!`);
      };

      const addWBtn = rootEl.querySelector('#btn-add-worker');
      if (addWBtn) {
        addWBtn.onclick = () => {
          const inp = rootEl.querySelector('#new-worker-inp');
          const nm = inp ? inp.value.trim() : '';
          if (!nm) return;
          day.workers = day.workers || [];
          if (day.workers.length >= MAX_WORKERS) { showToast(`Maksimal ${MAX_WORKERS} jenis pekerja.`, 'warn'); return; }
          day.workers.push({ name: nm, count: 1 });
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
      }
      rootEl.querySelectorAll('[data-wname]').forEach((inp) => {
        inp.onchange = () => { day.workers[Number(inp.getAttribute('data-wname'))].name = inp.value; scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 }); };
      });
      rootEl.querySelectorAll('[data-wcnt]').forEach((inp) => {
        inp.onchange = () => { day.workers[Number(inp.getAttribute('data-wcnt'))].count = Math.max(0, Number(inp.value || 0)); scheduleCloudAutoSave({ commitUndo: true }); render(); };
      });
      rootEl.querySelectorAll('[data-wdec]').forEach((b) => {
        b.onclick = () => { const i = Number(b.getAttribute('data-wdec')); day.workers[i].count = Math.max(0, Number(day.workers[i].count || 0) - 1); scheduleCloudAutoSave({ commitUndo: true }); render(); };
      });
      rootEl.querySelectorAll('[data-winc]').forEach((b) => {
        b.onclick = () => { const i = Number(b.getAttribute('data-winc')); day.workers[i].count = Number(day.workers[i].count || 0) + 1; scheduleCloudAutoSave({ commitUndo: true }); render(); };
      });
      rootEl.querySelectorAll('[data-wdel]').forEach((b) => {
        b.onclick = () => { day.workers.splice(Number(b.getAttribute('data-wdel')), 1); scheduleCloudAutoSave({ commitUndo: true }); render(); };
      });

      // Tools (max 10 + delete master + case-insensitive dedup)
      rootEl.querySelectorAll('[data-tool]').forEach((b) => {
        b.onclick = () => {
          const t = b.getAttribute('data-tool');
          day.tools = day.tools || [];
          const idx = day.tools.indexOf(t);
          if (idx >= 0) { day.tools.splice(idx, 1); }
          else {
            if (day.tools.length >= MAX_TOOLS) { showToast(`Maksimal ${MAX_TOOLS} alat per hari.`, 'warn'); return; }
            day.tools.push(t);
          }
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
      });
      rootEl.querySelectorAll('[data-del-tool-master]').forEach((b) => {
        b.onclick = () => {
          const ti = Number(b.getAttribute('data-del-tool-master'));
          const item = (rev.toolsMaster || [])[ti];
          if (!item || !confirm(`Hapus "${item}" dari daftar alat master?`)) return;
          rev.toolsMaster.splice(ti, 1);
          day.tools = (day.tools || []).filter((x) => x !== item);
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
      });
      rootEl.querySelector('#btn-add-tool').onclick = () => {
        const v = rootEl.querySelector('#new-tool-inp').value.trim();
        if (!v) return;
        rev.toolsMaster = rev.toolsMaster || [];
        day.tools = day.tools || [];
        const existing = rev.toolsMaster.find((x) => x.toLowerCase() === v.toLowerCase());
        const useVal = existing || v;
        if (!existing) rev.toolsMaster.push(useVal);
        if (!day.tools.includes(useVal) && day.tools.length < MAX_TOOLS) day.tools.push(useVal);
        scheduleCloudAutoSave({ commitUndo: true }); render();
      };

      // Materials (max 14 + delete master + case-insensitive dedup)
      rootEl.querySelectorAll('[data-mat]').forEach((b) => {
        b.onclick = () => {
          const m = b.getAttribute('data-mat');
          day.materials = day.materials || [];
          const idx = day.materials.indexOf(m);
          if (idx >= 0) { day.materials.splice(idx, 1); }
          else {
            if (day.materials.length >= MAX_MATERIALS) { showToast(`Maksimal ${MAX_MATERIALS} material per hari.`, 'warn'); return; }
            day.materials.push(m);
          }
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
      });
      rootEl.querySelectorAll('[data-del-mat-master]').forEach((b) => {
        b.onclick = () => {
          const mi = Number(b.getAttribute('data-del-mat-master'));
          const item = (rev.materialsMaster || [])[mi];
          if (!item || !confirm(`Hapus "${item}" dari daftar material master?`)) return;
          rev.materialsMaster.splice(mi, 1);
          day.materials = (day.materials || []).filter((x) => x !== item);
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
      });
      rootEl.querySelector('#btn-add-mat').onclick = () => {
        const v = rootEl.querySelector('#new-mat-inp').value.trim();
        if (!v) return;
        rev.materialsMaster = rev.materialsMaster || [];
        day.materials = day.materials || [];
        const existing = rev.materialsMaster.find((x) => x.toLowerCase() === v.toLowerCase());
        const useVal = existing || v;
        if (!existing) rev.materialsMaster.push(useVal);
        if (!day.materials.includes(useVal) && day.materials.length < MAX_MATERIALS) day.materials.push(useVal);
        scheduleCloudAutoSave({ commitUndo: true }); render();
      };

      // Weather (max 10, auto-chain start, colored buttons, syncLegacyWeather)
      const addWthBtn = rootEl.querySelector('#btn-add-weather');
      if (addWthBtn) {
        addWthBtn.onclick = () => {
          day.weatherPeriods = day.weatherPeriods || [];
          if (day.weatherPeriods.length >= MAX_WEATHER) return;
          const prev = day.weatherPeriods[day.weatherPeriods.length - 1];
          const nextStart = prev && prev.end ? prev.end : '07:00';
          const h = Math.min(23, Number(String(nextStart).split(':')[0] || 7) + 2);
          const nextEnd = `${String(h).padStart(2, '0')}:00`;
          day.weatherPeriods.push({ start: nextStart, end: nextEnd, condition: 0 });
          syncLegacyWeather(day);
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
      }
      rootEl.querySelectorAll('[data-ws]').forEach((i) => {
        i.onchange = () => { day.weatherPeriods[Number(i.getAttribute('data-ws'))].start = i.value; syncLegacyWeather(day); scheduleCloudAutoSave({ commitUndo: true }); };
      });
      rootEl.querySelectorAll('[data-we]').forEach((i) => {
        i.onchange = () => { day.weatherPeriods[Number(i.getAttribute('data-we'))].end = i.value; syncLegacyWeather(day); scheduleCloudAutoSave({ commitUndo: true }); };
      });
      rootEl.querySelectorAll('[data-wcond]').forEach((b) => {
        b.onclick = () => {
          const [pi, c] = b.getAttribute('data-wcond').split(':').map(Number);
          day.weatherPeriods[pi].condition = c;
          syncLegacyWeather(day);
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
      });
      rootEl.querySelectorAll('[data-wrm]').forEach((b) => {
        b.onclick = () => {
          day.weatherPeriods.splice(Number(b.getAttribute('data-wrm')), 1);
          syncLegacyWeather(day);
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
      });

      // Activities (inline editable + selective yesterday picker)
      const pickPrevBtn = rootEl.querySelector('#btn-pick-prev-acts');
      if (pickPrevBtn) {
        pickPrevBtn.onclick = () => {
          const prevActs = (rev.days[dIdx - 1] && rev.days[dIdx - 1].acts) || [];
          if (!prevActs.length) { showToast(`Belum ada kegiatan pada ${HARI_NAMA[dIdx - 1]}.`, 'warn'); return; }
          openYesterdayActivityPickerModal(prevActs, HARI_NAMA[dIdx - 1], day);
        };
      }
      rootEl.querySelectorAll('[data-act-t]').forEach((i) => { i.onchange = () => { day.acts[Number(i.getAttribute('data-act-t'))].text = i.value; scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 }); }; });
      rootEl.querySelectorAll('[data-act-v]').forEach((i) => { i.onchange = () => { day.acts[Number(i.getAttribute('data-act-v'))].volume = i.value; scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 }); }; });
      rootEl.querySelectorAll('[data-act-u]').forEach((i) => { i.onchange = () => { day.acts[Number(i.getAttribute('data-act-u'))].unit = i.value; scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 }); }; });
      rootEl.querySelectorAll('[data-act-n]').forEach((i) => { i.onchange = () => { day.acts[Number(i.getAttribute('data-act-n'))].note = i.value; scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 }); }; });
      const addActBtn = rootEl.querySelector('#btn-add-act');
      if (addActBtn) {
        addActBtn.onclick = () => {
          const text = rootEl.querySelector('#new-act-text').value.trim();
          if (!text) return;
          day.acts = day.acts || [];
          if (day.acts.length >= MAX_ACTS) { showToast(`Maksimal ${MAX_ACTS} kegiatan per hari.`, 'warn'); return; }
          day.acts.push({
            text,
            volume: rootEl.querySelector('#new-act-vol').value.trim(),
            unit: rootEl.querySelector('#new-act-unit').value.trim(),
            note: rootEl.querySelector('#new-act-note').value.trim(),
          });
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
      }
      rootEl.querySelectorAll('[data-del-act]').forEach((b) => {
        b.onclick = () => { day.acts.splice(Number(b.getAttribute('data-del-act')), 1); scheduleCloudAutoSave({ commitUndo: true }); render(); };
      });
    }

    if (state.revitTab === 'settings') {
      rootEl.querySelector('#btn-ttd-ketua').onclick = () => global.SiteModals.openSignatureModal({ modalRoot, client, isKetua: true, revTarget: rev, scope, onSaved: () => { scheduleCloudAutoSave(); render(); }, onToast: showToast });
      rootEl.querySelector('#btn-ttd-pengawas').onclick = () => global.SiteModals.openSignatureModal({ modalRoot, client, isKetua: false, revTarget: rev, scope, onSaved: () => { scheduleCloudAutoSave(); render(); }, onToast: showToast });

      const applyRevitIdentityFields = () => {
        rev.school = rootEl.querySelector('#rev-school').value.trim();
        rev.npsn = rootEl.querySelector('#rev-npsn').value.trim();
        rev.bulan = Math.max(1, Number(rootEl.querySelector('#rev-bulan').value || 1));
        rev.kab = rootEl.querySelector('#rev-kab').value.trim();
        rev.prov = rootEl.querySelector('#rev-prov').value.trim();
        rev.ketua = rootEl.querySelector('#rev-ketua').value.trim();
        rev.pengawas = rootEl.querySelector('#rev-pengawas').value.trim();
        rev.allowGallery = rootEl.querySelector('#rev-allow-gal').checked;
      };
      const bindField = (sel, key, isNum = false) => {
        rootEl.querySelector(sel).onchange = (e) => {
          rev[key] = isNum ? Math.max(1, Number(e.target.value || 1)) : e.target.value;
          scheduleCloudAutoSave({ commitUndo: true });
        };
      };
      bindField('#rev-school', 'school');
      bindField('#rev-npsn', 'npsn');
      bindField('#rev-bulan', 'bulan', true);
      bindField('#rev-kab', 'kab');
      bindField('#rev-prov', 'prov');
      bindField('#rev-ketua', 'ketua');
      bindField('#rev-pengawas', 'pengawas');
      rootEl.querySelector('#rev-allow-gal').onchange = (e) => { rev.allowGallery = e.target.checked; scheduleCloudAutoSave({ commitUndo: true }); };
      const saveRevIdBtn = rootEl.querySelector('#btn-save-revit-identity');
      if (saveRevIdBtn) {
        saveRevIdBtn.onclick = () => {
          applyRevitIdentityFields();
          scheduleCloudAutoSave({ commitUndo: true });
          render();
          showToast(`Identitas proyek "${rev.school || 'Revitalisasi'}" berhasil diperbarui!`);
        };
      }

      // Backup ZIP (Android-kompatibel!) & Restore ZIP/JSON dengan pratinjau konfirmasi
      rootEl.querySelector('#btn-backup-zip').onclick = () => {
        const blob = client.exportLocalBackupZipBlob();
        global.SiteExport.downloadBlob(blob, `BACKUP_LAPORAN_MINGGU_${rev.minggu || 1}.zip`);
        showToast('Backup .zip (kompatibel Android & PWA) berhasil diunduh!');
      };
      rootEl.querySelector('#btn-restore-zip').onclick = () => {
        backupInput.value = '';
        backupInput.onchange = async () => {
          const f = backupInput.files && backupInput.files[0];
          if (!f) return;
          try {
            const preview = await client.inspectLocalBackupFile(f);
            preview.fileName = f.name;
            global.SiteSend.openZipRestorePreviewModal({
              modalRoot,
              preview,
              onConfirm: async () => {
                await client.applyInspectedBackup(preview);
                scheduleCloudAutoSave();
                render();
                showToast(`Backup "${f.name}" berhasil dipulihkan!`, 'ok', { actionLabel: 'UNDO', onAction: doUndoWithFeedback });
              },
            });
          } catch (e) { showToast(String(e && e.message ? e.message : e), 'err'); }
        };
        backupInput.click();
      };
      rootEl.querySelector('#btn-reset-revit').onclick = () => global.SiteSend.openResetTemplateModal({
        modalRoot, client, scope: 'revit', customProgramId: isCustomRev ? customCp.id : null,
        onDone: () => { scheduleCloudAutoSave(); render(); showToast('Template Revitalisasi direset.', 'warn', { actionLabel: 'UNDO', onAction: doUndoWithFeedback }); },
      });
      const rstAllBtn = rootEl.querySelector('#btn-reset-all-app');
      if (rstAllBtn) {
        rstAllBtn.onclick = () => global.SiteSend.openResetTemplateModal({
          modalRoot, client, scope: 'all',
          onDone: () => { scheduleCloudAutoSave(); render(); showToast('Semua template aplikasi direset.', 'warn', { actionLabel: 'UNDO', onAction: doUndoWithFeedback }); },
        });
      }
    }
  }

  /** Pemilih Selektif Kegiatan Kemarin (Append atau Replace baris) */
  function openYesterdayActivityPickerModal(prevActs, prevDayName, targetDay) {
    const selected = new Set(prevActs.map((_, i) => i));
    let mode = 'append'; // 'append' | 'replace'

    function draw() {
      modalRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-card" style="max-width:480px">
            <div class="row-between">
              <strong style="font-size:15.5px">${ico('copy', 17)} Pilih Kegiatan dari ${esc(prevDayName)}</strong>
              <button id="yp-close" class="btn btn-soft btn-sm">Tutup</button>
            </div>
            <div class="tabs">
              <button type="button" class="tab-btn ${mode === 'append' ? 'active' : ''}" data-ym="append">Tambahkan (Append)</button>
              <button type="button" class="tab-btn ${mode === 'replace' ? 'active' : ''}" data-ym="replace">Ganti Semua (Replace)</button>
            </div>
            <div class="stack">
              ${prevActs.map((a, i) => `
                <label class="list-item" style="cursor:pointer">
                  <input type="checkbox" data-yp-i="${i}" ${selected.has(i) ? 'checked' : ''} style="width:18px;height:18px" />
                  <div style="flex:1">
                    <strong style="font-size:13px">${esc(a.text)}</strong>
                    <div class="muted" style="font-size:11.5px">${esc([a.volume && `${a.volume} ${a.unit || ''}`, a.note].filter(Boolean).join(' • '))}</div>
                  </div>
                </label>`).join('')}
            </div>
            <button id="yp-apply" class="btn btn-primary btn-block">Terapkan (${selected.size} kegiatan)</button>
          </div>
        </div>`;

      modalRoot.querySelector('#yp-close').onclick = closeModal;
      modalRoot.querySelectorAll('[data-ym]').forEach((b) => { b.onclick = () => { mode = b.getAttribute('data-ym'); draw(); }; });
      modalRoot.querySelectorAll('[data-yp-i]').forEach((cb) => {
        cb.onchange = () => {
          const i = Number(cb.getAttribute('data-yp-i'));
          if (cb.checked) selected.add(i); else selected.delete(i);
          draw();
        };
      });
      modalRoot.querySelector('#yp-apply').onclick = () => {
        const picked = prevActs.filter((_, i) => selected.has(i)).map((a) => clone(a));
        if (!picked.length) return;
        targetDay.acts = mode === 'replace'
          ? picked.slice(0, MAX_ACTS)
          : [...(targetDay.acts || []), ...picked].slice(0, MAX_ACTS);
        scheduleCloudAutoSave({ commitUndo: true });
        closeModal();
        render();
        showToast(`${picked.length} kegiatan diterapkan!`);
      };
    }
    draw();
  }

  /** ====== 4. REHABILITASI VIEW (C5 + A4 + A5 + A11: Hero Realisasi/Rencana/Deviasi, Kurva S SVG, 2-Mode 0/50/100%, 8-Field Bobot, 23-Field SPK) ====== */
  function renderRehabView() {
    const customCp = getActiveCustomProgram();
    const isCustomReh = Boolean(customCp && customCp.templateType === 'rehabilitasi');
    const reh = isCustomReh ? (customCp.rehabilitasiData = customCp.rehabilitasiData || global.SiteApi.defaultRehabProject()) : client.workspace.rehabilitasi;
    const scope = isCustomReh ? `custom/${customCp.id}` : 'rehab';
    const archiveBucket = isCustomReh ? `archivedWeeksRehabCustom_${customCp.id}` : 'archivedWeeksRehab';
    const isSuper = client.isSuperAdmin();

    const mulai = mondayOf(reh.mulai);
    const dIdx = state.rehabDayIdx;
    const dayDate = addDays(mulai, dIdx);
    const day = reh.days[dIdx];
    const metrics = calcRehabMetrics(reh);
    const devColor = metrics.deviasi >= 0 ? '#86EFAC' : '#FCA5A5';

    if (!Array.isArray(reh.progressStages) || !reh.progressStages.length) {
      reh.progressStages = global.SiteApi.defaultRehabProgressStages(reh.photoLabels0 || [], reh.photoLabels50 || [], reh.photoLabels100 || []);
    }
    const stages = reh.progressStages;
    if (state.rehabStageIdx >= stages.length) state.rehabStageIdx = 0;
    const curStage = stages[state.rehabStageIdx];

    const dailySlots = (reh.photoLabels || []).map((lbl, idx) => ({ id: `rehab_H${dIdx + 1}_${idx + 1}`, label: lbl, idx }));
    const stageSlots = (curStage.photoLabels || []).map((lbl, idx) => ({ id: rehabStageSlotId(curStage, idx), label: lbl, idx }));

    // 7-day cards (amber Libur / green 6/6 / blue default + GPS vs Non-GPS count PRD G11 + quick export)
    const stripHtml = Array.from({ length: 7 }, (_, i) => {
      const dt = addDays(mulai, i);
      const ddDay = reh.days[i] || {};
      const totalLbl = (reh.photoLabels || []).length || 6;
      let fc = 0, gpsCnt = 0, nonGpsCnt = 0;
      for (let k = 0; k < totalLbl; k++) {
        const sid = `rehab_H${i + 1}_${k + 1}`;
        const ent = getPhotoEntry(scope, sid);
        if (ent) {
          fc++;
          const m = resolveSlotPhotoMeta(reh.photoMeta, sid, ent);
          if (m && m.hasGps) gpsCnt++; else nonGpsCnt++;
        }
      }
      const wc = (ddDay.workers || []).reduce((s, w) => s + Number(w.count || 0), 0);
      const stCls = ddDay.isLibur ? 'day-warn' : (fc >= totalLbl ? 'day-ok' : '');
      return `
        <div class="day-chip-wrap ${i === dIdx ? 'active' : ''} ${stCls}">
          <button type="button" class="day-chip-main" data-day="${i}">
            <div class="day-chip-title">${HARI_NAMA[i]} ${ddDay.isLibur ? '(Libur)' : `(H${i + 1})`}</div>
            <div class="day-chip-sub">${formatShortDateId(dt)} • ${fc}/${totalLbl} foto</div>
            <div class="day-chip-sub">${wc} org • ${(ddDay.activities || []).length} keg</div>
            <div class="day-chip-sub" style="font-weight:700">GPS: ${gpsCnt} • Non-GPS: ${nonGpsCnt}</div>
          </button>
          <button type="button" class="day-chip-exp" data-reh-day-exp="${i}" title="Ekspor ${HARI_NAMA[i]}">${ico('download', 13)}</button>
        </div>`;
    }).join('');

    const renderSlotCard = (s, editableIdxAttr) => {
      const entry = getPhotoEntry(scope, s.id);
      const src = photoGridSrc(entry);
      const meta = resolveSlotPhotoMeta(reh.photoMeta, s.id, entry);
      return `
        <div class="slot-card ${entry ? 'filled' : ''}" data-slot-id="${esc(s.id)}">
          <div class="slot-thumb" data-open-thumb="${esc(s.id)}" data-open-lbl="${esc(s.label)}">
            ${src ? `<img src="${src}" alt="${esc(s.label)}" loading="lazy" decoding="async" />` : `<div class="slot-empty">${ico('camera', 22)}<div>Ketuk foto<br/><strong>${esc(s.id)}</strong></div></div>`}
            ${entry ? (meta && meta.hasGps ? `<span class="slot-gps-tag">GPS</span>` : `<span class="slot-gps-tag tag-nogps">Tanpa GPS</span>`) : ''}
            ${entry ? `<button type="button" class="slot-del-x" data-qdel-slot="${esc(s.id)}" data-qdel-lbl="${esc(s.label)}" title="Hapus Foto">✕</button>` : ''}
          </div>
          <div class="slot-body">
            ${editableIdxAttr
              ? `<input class="input" style="min-height:34px;padding:5px 7px;font-size:12px" ${editableIdxAttr}="${s.idx}" value="${esc(s.label)}" />`
              : `<div class="slot-title">${esc(s.label)}</div>`}
            <button type="button" class="btn btn-soft btn-sm btn-block" data-pick="${esc(s.id)}" data-pick-lbl="${esc(s.label)}">${entry ? 'Ganti Foto' : 'Ambil Foto'}</button>
          </div>
        </div>`;
    };

    // Per-Titik 3-column comparison rows for 0/50/100%
    const st0 = stages.find((st) => Math.trunc(Number(st.percentage)) === 0) || stages[0];
    const st50 = stages.find((st) => Math.trunc(Number(st.percentage)) === 50) || stages[1] || stages[0];
    const st100 = stages.find((st) => Math.trunc(Number(st.percentage)) === 100) || stages[2] || stages[0];
    const titikCount = Math.max(
      (st0 && st0.photoLabels && st0.photoLabels.length) || 0,
      (st50 && st50.photoLabels && st50.photoLabels.length) || 0,
      (st100 && st100.photoLabels && st100.photoLabels.length) || 0,
    );

    const kurvaSvgHtml = state.rehabTab === 'bobot' && global.SiteRehabExport
      ? global.SiteRehabExport.buildKurvaSSvgHtml(reh)
      : '';

    rootEl.innerHTML = `
      ${renderTopbar(isCustomReh ? `${customCp.name} – M${reh.minggu}` : `Rehabilitasi – Minggu ${reh.minggu}`, reh.namaPekerjaan, { backTo: 'dashboard', showSync: true, showHistory: true, resetScope: 'rehab', themeCls: 'theme-rehab' })}
      <div class="content">
        ${renderAdminReviewBannerHtml()}

        <div class="card hero-card theme-rehab stack">
          <div>
            <div style="font-weight:800;font-size:15px">${esc(reh.namaPekerjaan)}</div>
            <div class="muted" style="font-size:12px">${esc(reh.lokasi)} • No. SPK: ${esc(reh.nomorSpk || '-')}</div>
          </div>
          <div class="stat-row">
            <div class="stat-box"><div class="stat-label">Realisasi</div><div class="stat-val">${metrics.totalSdMingguIni.toFixed(2)}%</div></div>
            <div class="stat-box"><div class="stat-label">Rencana M${reh.minggu}</div><div class="stat-val">${metrics.rencanaActive.toFixed(2)}%</div></div>
            <div class="stat-box"><div class="stat-label">Deviasi</div><div class="stat-val" style="color:${devColor}">${metrics.deviasi >= 0 ? '+' : ''}${metrics.deviasi.toFixed(2)}%</div></div>
          </div>
          <div class="row-wrap">
            <button id="btn-reh-preview" class="btn btn-ghost-white btn-sm">${ico('chart', 15)} Pratinjau &amp; Kurva S</button>
            <button id="btn-reh-exp" class="btn btn-amber btn-sm" style="flex:1">${ico('download', 15)} Ekspor 7 Dokumen</button>
            ${!isSuper ? `<button id="btn-send-rehab" class="btn btn-success btn-sm">${ico('send', 15)} Kirim</button>` : ''}
          </div>
        </div>

        ${renderPeriodSwitcherBar({
          moduleType: 'rehab',
          labelText: 'Periode Mingguan Rehabilitasi',
          rangeText: formatWeekRangeId(mulai),
          currentDateValue: dateKeyLocal(mulai),
          savedList: isCustomReh ? [] : client.listSavedPeriods('rehab'),
          weekInputId: 'reh-minggu',
          weekValue: reh.minggu,
          accent: '#00796B',
        })}

        <div class="tabs">
          <button class="tab-btn ${state.rehabTab === 'harian' ? 'active' : ''}" data-rhtab="harian">${ico('edit', 14)} Harian</button>
          <button class="tab-btn ${state.rehabTab === 'progres' ? 'active' : ''}" data-rhtab="progres">${ico('camera', 14)} 0/50/100%</button>
          <button class="tab-btn ${state.rehabTab === 'bobot' ? 'active' : ''}" data-rhtab="bobot">${ico('chart', 14)} Bobot &amp; Kurva S</button>
          <button class="tab-btn ${state.rehabTab === 'spk' ? 'active' : ''}" data-rhtab="spk">${ico('file', 14)} SPK</button>
        </div>

        ${state.rehabTab === 'harian' ? `
          <div class="card stack">
            <div class="day-strip">${stripHtml}</div>
            <div class="row-between">
              <label class="row" style="cursor:pointer">
                <input id="reh-libur" type="checkbox" ${day.isLibur ? 'checked' : ''} style="width:18px;height:18px" />
                <strong>Hari Libur / Tidak Ada Pekerjaan</strong>
              </label>
              <div class="row" style="gap:5px">
                <select id="reh-copy-sel" class="input" style="min-height:36px;padding:4px 8px;font-size:12.5px">${HARI_NAMA.map((n, i) => i !== dIdx ? `<option value="${i}">${n}</option>` : '').join('')}</select>
                <button id="reh-copy-btn" class="btn btn-soft btn-sm">Salin</button>
              </div>
            </div>

            ${day.isLibur ? `
              <div class="alert-box alert-warn">Hari ${HARI_NAMA[dIdx]} ditandai <strong>Libur</strong>. Matikan centang di atas jika ingin mengisi tenaga kerja, kegiatan, bahan &amp; foto.</div>
            ` : `
              <!-- Pekerja CRUD Penuh (anti-terkunci saat workers: []) -->
              <div class="stack" style="gap:6px">
                <strong style="font-size:13px">${ico('users', 15)} Tenaga Kerja (${(day.workers || []).reduce((s, w) => s + Number(w.count || 0), 0)} org)</strong>
                ${(day.workers || []).map((w, wi) => `
                  <div class="row" style="gap:6px">
                    <input class="input" style="flex:1;min-height:36px" data-rw-name="${wi}" value="${esc(w.name)}" />
                    <button type="button" class="btn btn-outline btn-sm" data-rw-dec="${wi}">−</button>
                    <input type="number" min="0" class="input" style="width:60px;min-height:36px;text-align:center" data-rw-cnt="${wi}" value="${esc(w.count)}" />
                    <button type="button" class="btn btn-outline btn-sm" data-rw-inc="${wi}">+</button>
                    <button type="button" class="btn btn-danger btn-sm" data-rw-del="${wi}">✕</button>
                  </div>`).join('')}
                <div class="row" style="gap:6px">
                  <input id="reh-new-worker" class="input" style="min-height:36px" placeholder="Tambah keahlian pekerja..." />
                  <button id="reh-add-worker" type="button" class="btn btn-soft btn-sm">+ Keahlian</button>
                </div>
              </div>

              <div class="row">
                <div class="field" style="flex:1"><label>Cuaca Baik</label><input id="reh-cbaik" class="input" value="${esc(day.cuacaBaik || '')}" /></div>
                <div class="field" style="flex:1"><label>Cuaca Hujan</label><input id="reh-chujan" class="input" value="${esc(day.cuacaHujan || '')}" /></div>
              </div>

              <!-- Kegiatan Per-Baris CRUD + Salin Kemarin -->
              <div class="stack" style="gap:6px">
                <div class="row-between">
                  <strong style="font-size:13px">Kegiatan Hari ${HARI_NAMA[dIdx]} (${(day.activities || []).length})</strong>
                  ${dIdx > 0 ? `<button id="reh-copy-prev-acts" type="button" class="btn btn-soft btn-sm">${ico('copy', 13)} Salin Kemarin</button>` : ''}
                </div>
                ${(day.activities || []).map((a, ai) => `
                  <div class="row" style="gap:6px">
                    <input class="input" style="flex:1;min-height:36px" data-ract-ed="${ai}" value="${esc(a)}" />
                    <button type="button" class="btn btn-danger btn-sm" data-ract-del="${ai}">✕</button>
                  </div>`).join('')}
                <div class="row" style="gap:6px">
                  <input id="reh-new-act" class="input" style="min-height:36px" placeholder="Tambah uraian kegiatan..." />
                  <button id="reh-add-act" type="button" class="btn btn-soft btn-sm">+ Kegiatan</button>
                </div>
              </div>

              <!-- Alat Kerja Per-Baris CRUD (tanpa split koma!) -->
              <div class="stack" style="gap:6px">
                <strong style="font-size:13px">Alat Kerja (${(day.tools || []).length})</strong>
                ${(day.tools || []).map((t, ti) => `
                  <div class="row" style="gap:6px">
                    <input class="input" style="flex:1;min-height:36px" data-rtool-ed="${ti}" value="${esc(t)}" />
                    <button type="button" class="btn btn-danger btn-sm" data-rtool-del="${ti}">✕</button>
                  </div>`).join('')}
                <div class="row" style="gap:6px">
                  <input id="reh-new-tool" class="input" style="min-height:36px" placeholder="Tambah nama alat kerja..." />
                  <button id="reh-add-tool" type="button" class="btn btn-soft btn-sm">+ Alat</button>
                </div>
              </div>

              <!-- Bahan Didatangkan + Field Ditolak -->
              <div class="stack" style="gap:6px">
                <div class="row-between"><strong style="font-size:13px">Bahan Didatangkan (${(day.materials || []).length})</strong><button id="reh-add-mat" type="button" class="btn btn-soft btn-sm">+ Bahan</button></div>
                ${(day.materials || []).map((m, mi) => `
                  <div class="list-item" style="flex-direction:column;align-items:stretch;gap:6px">
                    <div class="row" style="gap:6px">
                      <input class="input" style="flex:1;min-height:36px" placeholder="Jenis Bahan" data-rm-j="${mi}" value="${esc(m.jenis)}" />
                      <button type="button" class="btn btn-danger btn-sm" data-rm-del="${mi}">✕</button>
                    </div>
                    <div class="row" style="gap:6px">
                      <input class="input" style="flex:1;min-height:34px;font-size:13px" placeholder="Diterima" data-rm-d="${mi}" value="${esc(m.diterima)}" />
                      <input class="input" style="flex:1;min-height:34px;font-size:13px" placeholder="Ditolak" data-rm-r="${mi}" value="${esc(m.ditolak || '')}" />
                      <input class="input" style="flex:1;min-height:34px;font-size:13px" placeholder="Satuan" data-rm-s="${mi}" value="${esc(m.satuan)}" />
                    </div>
                  </div>`).join('')}
              </div>

              <div class="field"><label>Catatan Lapangan</label><input id="reh-note" class="input" value="${esc(day.catatan || '')}" /></div>

              <div class="row-between">
                <div class="row-wrap" style="gap:5px">
                  ${REHAB_PHOTO_PRESETS.map((pr) => `<button type="button" class="btn btn-outline btn-sm" data-reh-preset="${esc(pr.id)}">${esc(pr.name)}</button>`).join('')}
                </div>
                <button type="button" id="btn-reh-reset-day-photos" class="btn btn-danger btn-sm">Reset Foto</button>
              </div>
            `}
          </div>
          ${!day.isLibur ? `<div class="slot-grid">${dailySlots.map((s) => renderSlotCard(s, 'data-rslot-lbl')).join('')}</div>` : ''}
        ` : state.rehabTab === 'progres' ? `
          <div class="card stack">
            <div class="row-between">
              <strong>Progres Fisik 0% • 50% • 100%</strong>
              <div class="row" style="gap:6px">
                <button id="btn-reh-prog-exp" class="btn btn-amber btn-sm">${ico('download', 14)} Ekspor 0/50/100</button>
                ${!isSuper ? `<button id="btn-reh-prog-send" class="btn btn-success btn-sm">${ico('send', 14)} Kirim</button>` : ''}
              </div>
            </div>
            <div class="tabs">
              <button type="button" class="tab-btn ${state.rehabProgView === 'titik' ? 'active' : ''}" data-rpv="titik">Per Titik (0% • 50% • 100%)</button>
              <button type="button" class="tab-btn ${state.rehabProgView === 'tahap' ? 'active' : ''}" data-rpv="tahap">Per Tahap (${stages.length})</button>
            </div>
          </div>

          ${state.rehabProgView === 'titik' ? `
            <div class="stack">
              ${Array.from({ length: titikCount }, (_, ti) => {
                const lbl0 = (st0 && st0.photoLabels && st0.photoLabels[ti]) || `Titik ${ti + 1}`;
                const cols = [
                  { stage: st0, pct: 0, slotId: rehabStageSlotId(st0, ti), head: '0%' },
                  { stage: st50, pct: 50, slotId: rehabStageSlotId(st50, ti), head: '50%' },
                  { stage: st100, pct: 100, slotId: rehabStageSlotId(st100, ti), head: '100%' },
                ];
                return `
                  <div class="card stack" style="padding:10px">
                    <div class="row" style="gap:6px">
                      <span class="badge badge-info">T${ti + 1}</span>
                      <input class="input" style="flex:1;min-height:36px;font-weight:700" data-rtitik-lbl="${ti}" value="${esc(lbl0)}" />
                      ${titikCount > 1 ? `<button type="button" class="btn btn-danger btn-sm" data-rtitik-del="${ti}">Hapus</button>` : ''}
                    </div>
                    <div class="slot-grid-3">
                      ${cols.map((c) => {
                        const entry = getPhotoEntry(scope, c.slotId);
                        const src = photoGridSrc(entry);
                        const meta = resolveSlotPhotoMeta(reh.photoMeta, c.slotId, entry);
                        return `
                          <div class="slot-card ${entry ? 'filled' : ''}" data-slot-id="${esc(c.slotId)}">
                            <div class="slot-thumb" data-open-thumb="${esc(c.slotId)}" data-open-lbl="${esc(`${lbl0} (${c.head})`)}">
                              ${src ? `<img src="${src}" alt="${esc(c.head)}" loading="lazy" decoding="async" />` : `<div class="slot-empty"><strong>${c.head}</strong></div>`}
                              ${entry ? (meta && meta.hasGps ? `<span class="slot-gps-tag">GPS</span>` : `<span class="slot-gps-tag tag-nogps">Non-GPS</span>`) : ''}
                            </div>
                            <div class="slot-body" style="padding:5px">
                              <button type="button" class="btn btn-soft btn-sm btn-block" style="min-height:30px;font-size:11.5px" data-pick="${esc(c.slotId)}" data-pick-lbl="${esc(`${lbl0} (${c.head})`)}">${c.head}</button>
                            </div>
                          </div>`;
                      }).join('')}
                    </div>
                  </div>`;
              }).join('')}
              <button id="reh-add-titik" class="btn btn-outline btn-block">${ico('plus', 15)} Tambah Titik Pengamatan (0% / 50% / 100%)</button>
            </div>
          ` : `
            <div class="card stack">
              <div class="row-between">
                <strong style="font-size:13.5px">Daftar Tahap Progres</strong>
                <button id="reh-add-stage" class="btn btn-soft btn-sm">+ Tahap Kustom</button>
              </div>
              <div class="tabs">
                ${stages.map((st, idx) => `<button type="button" class="tab-btn ${idx === state.rehabStageIdx ? 'active' : ''}" data-stage="${idx}">${esc(st.name || `${st.percentage}%`)}</button>`).join('')}
              </div>
              <div class="row" style="gap:6px">
                <input id="reh-st-name" class="input" style="flex:1;min-height:36px" value="${esc(curStage.name || '')}" placeholder="Nama tahap" />
                ${stages.length > 1 && ![0, 50, 100].includes(Math.trunc(Number(curStage.percentage))) ? `<button id="reh-del-stage" class="btn btn-danger btn-sm">Hapus Tahap</button>` : ''}
              </div>
              <div class="row-between">
                <span class="muted" style="font-size:12px">Slot ID kanonik: <code>rehab_${Math.trunc(Number(curStage.percentage))}pct_N</code></span>
                <button id="reh-add-stage-slot" class="btn btn-soft btn-sm">+ Tambah Slot</button>
              </div>
            </div>
            <div class="slot-grid">
              ${stageSlots.map((s) => {
                const stEntry = getPhotoEntry(scope, s.id);
                const stSrc = photoGridSrc(stEntry);
                return `
                <div class="slot-card ${stEntry ? 'filled' : ''}" data-slot-id="${esc(s.id)}">
                  <div class="slot-thumb" data-open-thumb="${esc(s.id)}" data-open-lbl="${esc(s.label)}">
                    ${stSrc ? `<img src="${stSrc}" alt="${esc(s.label)}" loading="lazy" decoding="async" />` : `<div class="slot-empty">${ico('camera', 22)}<div>${esc(s.id)}</div></div>`}
                  </div>
                  <div class="slot-body">
                    <div class="row" style="gap:4px">
                      <input class="input" style="flex:1;min-height:34px;padding:4px 7px;font-size:12px" data-rstage-lbl="${s.idx}" value="${esc(s.label)}" />
                      ${stageSlots.length > 1 ? `<button type="button" class="btn btn-danger btn-sm" style="min-height:34px;padding:4px 7px" data-rstage-sdel="${s.idx}">✕</button>` : ''}
                    </div>
                    <button type="button" class="btn btn-soft btn-sm btn-block" data-pick="${esc(s.id)}" data-pick-lbl="${esc(s.label)}">${stEntry ? 'Ganti Foto' : 'Ambil Foto'}</button>
                  </div>
                </div>`;
              }).join('')}
            </div>
          `}
        ` : state.rehabTab === 'bobot' ? `
          <div class="card stack">
            <div class="row-between">
              <strong>${ico('chart', 16)} Grafik Kurva S (Rencana vs Realisasi)</strong>
              <span class="badge badge-info">Kontrak: ${metrics.totalBobotKontrak.toFixed(2)}%</span>
            </div>
            ${kurvaSvgHtml}
          </div>

          <div class="card stack">
            <div class="row-between">
              <strong>Bobot Pekerjaan &amp; Kemajuan (8 Field)</strong>
              <button id="reh-add-sec" class="btn btn-soft btn-sm">+ Bagian</button>
            </div>
            ${(reh.sections || []).map((sec, si) => {
              let secKontrak = 0, secSd = 0;
              for (const sub of (sec.subSections || [])) {
                for (const it of (sub.items || [])) {
                  secKontrak += Number(it.bobotKontrak || 0);
                  secSd += Number(it.bobotLalu || 0) + Number(it.bobotIni || 0);
                }
              }
              return `
                <div class="card stack" style="background:#F8FAFC;padding:10px">
                  <div class="row" style="gap:6px">
                    <input class="input" style="width:56px;min-height:36px;font-weight:700" data-seccode="${si}" value="${esc(sec.code)}" />
                    <input class="input" style="flex:1;min-height:36px;font-weight:700" data-sectitle="${si}" value="${esc(sec.title)}" />
                    <button class="btn btn-soft btn-sm" data-add-item="${si}">+ Item</button>
                    ${(reh.sections || []).length > 1 ? `<button class="btn btn-danger btn-sm" data-del-sec="${si}" title="Hapus Bagian">✕</button>` : ''}
                  </div>
                  <div class="muted" style="font-size:12px">Subtotal: <strong>${secSd.toFixed(2)}%</strong> / ${secKontrak.toFixed(2)}% kontrak</div>
                  ${(sec.subSections || []).map((sub, subi) => (sub.items || []).map((it, ii) => `
                    <div class="list-item" style="flex-direction:column;align-items:stretch;gap:6px;background:#fff">
                      <div class="row" style="gap:6px">
                        <input class="input" style="width:50px;min-height:34px;padding:4px 6px;font-size:12.5px;text-align:center" data-it-no="${si}:${subi}:${ii}" value="${esc(it.no || '')}" placeholder="No" />
                        <input class="input" style="flex:1;min-height:34px;padding:4px 8px;font-size:13px" data-it-u="${si}:${subi}:${ii}" value="${esc(it.uraian)}" placeholder="Uraian pekerjaan" />
                        <button class="btn btn-danger btn-sm" data-it-del="${si}:${subi}:${ii}">✕</button>
                      </div>
                      <div class="row-wrap" style="gap:6px">
                        <div class="field" style="flex:1;min-width:78px"><label>Kontrak %</label><input type="number" step="0.01" class="input" style="min-height:34px;padding:4px 6px;font-size:13px" data-it-k="${si}:${subi}:${ii}" value="${esc(it.bobotKontrak)}" /></div>
                        <div class="field" style="flex:1;min-width:78px"><label>Vol Lalu</label><input type="number" step="0.01" class="input" style="min-height:34px;padding:4px 6px;font-size:13px" data-it-vl="${si}:${subi}:${ii}" value="${esc(it.volLalu || 0)}" /></div>
                        <div class="field" style="flex:1;min-width:78px"><label>Vol Ini</label><input type="number" step="0.01" class="input" style="min-height:34px;padding:4px 6px;font-size:13px" data-it-vi="${si}:${subi}:${ii}" value="${esc(it.volIni || 0)}" /></div>
                        <div class="field" style="flex:1;min-width:78px"><label>Bbt Lalu%</label><input type="number" step="0.01" class="input" style="min-height:34px;padding:4px 6px;font-size:13px" data-it-l="${si}:${subi}:${ii}" value="${esc(it.bobotLalu)}" /></div>
                        <div class="field" style="flex:1;min-width:78px"><label>Bbt Ini%</label><input type="number" step="0.01" class="input" style="min-height:34px;padding:4px 6px;font-size:13px" data-it-i="${si}:${subi}:${ii}" value="${esc(it.bobotIni)}" /></div>
                        <div class="field" style="flex:1;min-width:78px"><label>Prog %</label><input type="number" step="0.1" class="input" style="min-height:34px;padding:4px 6px;font-size:13px" data-it-p="${si}:${subi}:${ii}" value="${esc(it.progressIndividu || 0)}" /></div>
                      </div>
                    </div>`).join('')).join('')}
                </div>`;
            }).join('')}
          </div>
        ` : `
          <div class="card stack">
            <strong>${ico('file', 16)} Identitas SPK &amp; Pejabat Rehabilitasi</strong>
            <div class="field"><label>Instansi</label><textarea id="spk-inst" class="input">${esc(reh.instansi || '')}</textarea></div>
            <div class="field"><label>Nama Pekerjaan</label><textarea id="spk-nama" class="input">${esc(reh.namaPekerjaan || '')}</textarea></div>
            <div class="field"><label>Kegiatan Dokumentasi</label><input id="spk-keg" class="input" value="${esc(reh.kegiatanDokumentasi || '')}" /></div>
            <div class="row">
              <div class="field" style="flex:1"><label>Lokasi</label><input id="spk-lok" class="input" value="${esc(reh.lokasi || '')}" /></div>
              <div class="field" style="width:90px"><label>Tahun</label><input id="spk-thn" class="input" value="${esc(reh.tahun || '')}" /></div>
              <div class="field" style="width:90px"><label>Total Mgg</label><input id="spk-tmgg" type="number" min="1" max="52" class="input" value="${esc(reh.totalMinggu || 11)}" /></div>
            </div>
            <div class="row">
              <div class="field" style="flex:1"><label>Nomor SPK</label><input id="spk-no" class="input" value="${esc(reh.nomorSpk || '')}" /></div>
              <div class="field" style="flex:1"><label>Tanggal SPK</label><input id="spk-tgl" class="input" value="${esc(reh.tanggalSpk || '')}" placeholder="YYYY-MM-DD" /></div>
            </div>
            <div class="row">
              <div class="field" style="flex:1"><label>Nilai Kontrak</label><input id="spk-nilai" class="input" value="${esc(reh.nilaiKontrak || '')}" /></div>
              <div class="field" style="flex:1"><label>Pelaksana (Kop 0/50/100)</label><input id="spk-pelaks" class="input" value="${esc(reh.pelaksana || '')}" /></div>
            </div>
            <div class="field"><label>Waktu Pelaksanaan</label><input id="spk-waktu" class="input" value="${esc(reh.waktuPelaksanaan || '')}" /></div>
            <div class="row">
              <div class="field" style="flex:1"><label>Konsultan Pengawas</label><input id="spk-kp" class="input" value="${esc(reh.konsultanPengawas || '')}" /></div>
              <div class="field" style="flex:1"><label>Kontraktor Pelaksana</label><input id="spk-kt" class="input" value="${esc(reh.kontraktorPelaksana || '')}" /></div>
            </div>
            <div class="row">
              <div class="field" style="flex:1"><label>Direktur Pengawas</label><input id="spk-dirp" class="input" value="${esc(reh.pengawasDirektur || '')}" /></div>
              <div class="field" style="flex:1"><label>Direktur Pelaksana</label><input id="spk-dirl" class="input" value="${esc(reh.pelaksanaDirektur || '')}" /></div>
            </div>
            <div class="field"><label>Jabatan PPK</label><input id="spk-ppkj" class="input" value="${esc(reh.ppkJabatan || '')}" /></div>
            <div class="row">
              <div class="field" style="flex:1"><label>Nama PPK</label><input id="spk-ppk" class="input" value="${esc(reh.ppkNama || '')}" /></div>
              <div class="field" style="flex:1"><label>NIP PPK</label><input id="spk-ppkn" class="input" value="${esc(reh.ppkNip || '')}" /></div>
            </div>
            <div class="field"><label>Jabatan PPTK</label><input id="spk-pptkj" class="input" value="${esc(reh.pptkJabatan || '')}" /></div>
            <div class="row">
              <div class="field" style="flex:1"><label>Nama PPTK</label><input id="spk-pptk" class="input" value="${esc(reh.pptkNama || '')}" /></div>
              <div class="field" style="flex:1"><label>NIP PPTK</label><input id="spk-pptkn" class="input" value="${esc(reh.pptkNip || '')}" /></div>
            </div>
            <div class="row">
              <div class="field" style="flex:1"><label>Pengawas Lapangan</label><input id="spk-pl" class="input" value="${esc(reh.pengawasLapangan || '')}" /></div>
              <div class="field" style="flex:1"><label>Pelaksana Lapangan</label><input id="spk-pel" class="input" value="${esc(reh.pelaksanaLapangan || '')}" /></div>
            </div>
            <button id="btn-save-rehab-spk" type="button" class="btn btn-primary btn-block">${ico('check', 16)} Perbarui Identitas SPK</button>
            <button id="btn-reset-rehab" class="btn btn-danger btn-block">${ico('reset', 15)} Reset Template Rehabilitasi ke Awal</button>
          </div>
        `}
      </div>`;

    bindBackAndSync('dashboard', true, { resetScope: 'rehab', customProgramId: isCustomReh ? customCp.id : null });
    bindAdminReviewBanner(isCustomReh ? 'custom' : 'rehabilitasi', isCustomReh ? customCp.id : null, state.rehabTab === 'progres');

    rootEl.querySelector('#btn-reh-preview').onclick = () => global.SiteSend.openRehabPreviewModal({ modalRoot, client, reh, scope });
    rootEl.querySelector('#btn-reh-exp').onclick = () => openRehabExportFlow(reh, scope, isCustomReh ? customCp.name : null, state.rehabTab === 'progres' ? 'gabungan_0_50_100' : 'weekly_full');
    const sendRehBtn = rootEl.querySelector('#btn-send-rehab');
    if (sendRehBtn) {
      sendRehBtn.onclick = () => global.SiteSend.showSendReportToAdminDialog({
        modalRoot, client,
        programType: isCustomReh ? 'custom' : 'rehabilitasi',
        customProgramId: isCustomReh ? customCp.id : null,
        initialDayIndex: dIdx,
        isRehabProgress: state.rehabTab === 'progres',
        onDone: () => render(),
        onToast: showToast,
      });
    }

    const swOpts = { autoWeekDelta: true, rehTarget: reh, photoScope: scope, archiveBucket };
    rootEl.querySelector('#per-prev').onclick = () => { client.switchRehabWeek(reh.minggu, addDays(mulai, -7), swOpts); scheduleCloudAutoSave(); render(); kickBackgroundHdHydration(); };
    rootEl.querySelector('#per-next').onclick = () => { client.switchRehabWeek(reh.minggu, addDays(mulai, 7), swOpts); scheduleCloudAutoSave(); render(); kickBackgroundHdHydration(); };
    rootEl.querySelector('#per-date').onchange = (e) => { if (e.target.value) { client.switchRehabWeek(reh.minggu, e.target.value, swOpts); scheduleCloudAutoSave(); render(); kickBackgroundHdHydration(); } };
    rootEl.querySelector('#reh-minggu').onchange = (e) => { client.switchRehabWeek(Math.max(1, Number(e.target.value || 1)), reh.mulai, { ...swOpts, autoWeekDelta: false }); scheduleCloudAutoSave(); render(); };
    rootEl.querySelectorAll('[data-period-key]').forEach((b) => {
      b.onclick = () => { client.switchRehabWeek(Number(b.getAttribute('data-period-week') || 1), b.getAttribute('data-period-key'), { ...swOpts, autoWeekDelta: false }); scheduleCloudAutoSave(); render(); kickBackgroundHdHydration(); };
    });
    rootEl.querySelectorAll('[data-rhtab]').forEach((b) => { b.onclick = () => { state.rehabTab = b.getAttribute('data-rhtab'); render(); }; });
    rootEl.querySelectorAll('[data-day]').forEach((b) => { b.onclick = () => { state.rehabDayIdx = Number(b.getAttribute('data-day')); render(); kickBackgroundHdHydration(); }; });
    rootEl.querySelectorAll('[data-reh-day-exp]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        state.rehabDayIdx = Number(b.getAttribute('data-reh-day-exp'));
        openRehabExportFlow(reh, scope, isCustomReh ? customCp.name : null, `day_${state.rehabDayIdx}`);
      };
    });

    // Shared photo click handlers on harian & progres tabs
    if (state.rehabTab === 'harian' || state.rehabTab === 'progres') {
      rootEl.querySelectorAll('[data-qdel-slot]').forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          const slotId = b.getAttribute('data-qdel-slot');
          const lbl = b.getAttribute('data-qdel-lbl') || slotId;
          if (!confirm(`Hapus foto "${lbl}"?`)) return;
          reh.photoMeta = reh.photoMeta || {};
          deleteSinglePhotoWithUndo({ scope, slotId, targetMetaMap: reh.photoMeta, label: lbl, onChanged: render });
        };
      });
      rootEl.querySelectorAll('[data-open-thumb]').forEach((el) => {
        el.onclick = () => {
          const slotId = el.getAttribute('data-open-thumb');
          const lbl = el.getAttribute('data-open-lbl') || slotId;
          reh.photoMeta = reh.photoMeta || {};
          if (!openSlotFullscreenWithHd({ scope, slotId, title: lbl, targetMetaMap: reh.photoMeta, onChanged: render })) {
            openPhotoActionModal({ scope, slotId, aspect: 1.5, label: lbl, projectTitle: reh.namaPekerjaan || 'Rehabilitasi', targetMetaMap: reh.photoMeta, onChanged: render });
          }
        };
      });
      rootEl.querySelectorAll('[data-pick]').forEach((el) => {
        el.onclick = () => {
          const slotId = el.getAttribute('data-pick');
          const lbl = el.getAttribute('data-pick-lbl') || slotId;
          reh.photoMeta = reh.photoMeta || {};
          openPhotoActionModal({ scope, slotId, aspect: 1.5, label: lbl, projectTitle: reh.namaPekerjaan || 'Rehabilitasi', targetMetaMap: reh.photoMeta, onChanged: render });
        };
      });
    }

    if (state.rehabTab === 'harian') {
      rootEl.querySelector('#reh-libur').onchange = (e) => { day.isLibur = e.target.checked; scheduleCloudAutoSave({ commitUndo: true }); render(); };
      rootEl.querySelector('#reh-copy-btn').onclick = () => {
        const fi = Number(rootEl.querySelector('#reh-copy-sel').value);
        reh.days[dIdx] = clone(reh.days[fi]);
        scheduleCloudAutoSave({ commitUndo: true }); render();
        showToast(`Data ${HARI_NAMA[fi]} disalin ke ${HARI_NAMA[dIdx]}.`);
      };
      if (!day.isLibur) {
        rootEl.querySelectorAll('[data-rslot-lbl]').forEach((inp) => {
          inp.onchange = () => { reh.photoLabels[Number(inp.getAttribute('data-rslot-lbl'))] = inp.value; scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 }); };
        });
        rootEl.querySelectorAll('[data-rw-name]').forEach((i) => { i.onchange = () => { day.workers[Number(i.getAttribute('data-rw-name'))].name = i.value; scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 }); }; });
        rootEl.querySelectorAll('[data-rw-cnt]').forEach((i) => { i.onchange = () => { day.workers[Number(i.getAttribute('data-rw-cnt'))].count = Math.max(0, Number(i.value || 0)); scheduleCloudAutoSave({ commitUndo: true }); render(); }; });
        rootEl.querySelectorAll('[data-rw-dec]').forEach((b) => { b.onclick = () => { const i = Number(b.getAttribute('data-rw-dec')); day.workers[i].count = Math.max(0, Number(day.workers[i].count || 0) - 1); scheduleCloudAutoSave({ commitUndo: true }); render(); }; });
        rootEl.querySelectorAll('[data-rw-inc]').forEach((b) => { b.onclick = () => { const i = Number(b.getAttribute('data-rw-inc')); day.workers[i].count = Number(day.workers[i].count || 0) + 1; scheduleCloudAutoSave({ commitUndo: true }); render(); }; });
        rootEl.querySelectorAll('[data-rw-del]').forEach((b) => { b.onclick = () => { day.workers.splice(Number(b.getAttribute('data-rw-del')), 1); scheduleCloudAutoSave({ commitUndo: true }); render(); }; });
        rootEl.querySelector('#reh-add-worker').onclick = () => {
          const nm = rootEl.querySelector('#reh-new-worker').value.trim();
          if (!nm) return;
          day.workers = day.workers || [];
          day.workers.push({ name: nm, count: 1 });
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
        rootEl.querySelector('#reh-cbaik').onchange = (e) => { day.cuacaBaik = e.target.value; scheduleCloudAutoSave({ commitUndo: true }); };
        rootEl.querySelector('#reh-chujan').onchange = (e) => { day.cuacaHujan = e.target.value; scheduleCloudAutoSave({ commitUndo: true }); };
        const copyPrevA = rootEl.querySelector('#reh-copy-prev-acts');
        if (copyPrevA) {
          copyPrevA.onclick = () => {
            const prev = (reh.days[dIdx - 1] && reh.days[dIdx - 1].activities) || [];
            if (!prev.length) { showToast(`Belum ada kegiatan pada ${HARI_NAMA[dIdx - 1]}.`, 'warn'); return; }
            day.activities = [...(day.activities || []), ...prev];
            scheduleCloudAutoSave({ commitUndo: true }); render();
            showToast(`${prev.length} kegiatan disalin dari ${HARI_NAMA[dIdx - 1]}.`);
          };
        }
        rootEl.querySelectorAll('[data-ract-ed]').forEach((i) => { i.onchange = () => { day.activities[Number(i.getAttribute('data-ract-ed'))] = i.value; scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 }); }; });
        rootEl.querySelectorAll('[data-ract-del]').forEach((b) => { b.onclick = () => { day.activities.splice(Number(b.getAttribute('data-ract-del')), 1); scheduleCloudAutoSave({ commitUndo: true }); render(); }; });
        rootEl.querySelector('#reh-add-act').onclick = () => {
          const v = rootEl.querySelector('#reh-new-act').value.trim();
          if (!v) return;
          day.activities = day.activities || [];
          day.activities.push(v);
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
        rootEl.querySelectorAll('[data-rtool-ed]').forEach((i) => { i.onchange = () => { day.tools[Number(i.getAttribute('data-rtool-ed'))] = i.value; scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 }); }; });
        rootEl.querySelectorAll('[data-rtool-del]').forEach((b) => { b.onclick = () => { day.tools.splice(Number(b.getAttribute('data-rtool-del')), 1); scheduleCloudAutoSave({ commitUndo: true }); render(); }; });
        rootEl.querySelector('#reh-add-tool').onclick = () => {
          const v = rootEl.querySelector('#reh-new-tool').value.trim();
          if (!v) return;
          day.tools = day.tools || [];
          day.tools.push(v);
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
        rootEl.querySelector('#reh-note').onchange = (e) => { day.catatan = e.target.value; scheduleCloudAutoSave({ commitUndo: true }); };
        rootEl.querySelector('#reh-add-mat').onclick = () => { day.materials = day.materials || []; day.materials.push({ jenis: '', diterima: '', ditolak: '', satuan: '' }); scheduleCloudAutoSave({ commitUndo: true }); render(); };
        rootEl.querySelectorAll('[data-rm-j]').forEach((i) => { i.onchange = () => { day.materials[Number(i.getAttribute('data-rm-j'))].jenis = i.value; scheduleCloudAutoSave({ commitUndo: true }); }; });
        rootEl.querySelectorAll('[data-rm-d]').forEach((i) => { i.onchange = () => { day.materials[Number(i.getAttribute('data-rm-d'))].diterima = i.value; scheduleCloudAutoSave({ commitUndo: true }); }; });
        rootEl.querySelectorAll('[data-rm-r]').forEach((i) => { i.onchange = () => { day.materials[Number(i.getAttribute('data-rm-r'))].ditolak = i.value; scheduleCloudAutoSave({ commitUndo: true }); }; });
        rootEl.querySelectorAll('[data-rm-s]').forEach((i) => { i.onchange = () => { day.materials[Number(i.getAttribute('data-rm-s'))].satuan = i.value; scheduleCloudAutoSave({ commitUndo: true }); }; });
        rootEl.querySelectorAll('[data-rm-del]').forEach((b) => { b.onclick = () => { day.materials.splice(Number(b.getAttribute('data-rm-del')), 1); scheduleCloudAutoSave({ commitUndo: true }); render(); }; });
        rootEl.querySelectorAll('[data-reh-preset]').forEach((b) => {
          b.onclick = () => {
            const pr = REHAB_PHOTO_PRESETS.find((x) => x.id === b.getAttribute('data-reh-preset'));
            if (!pr) return;
            reh.photoLabels = [...pr.labels];
            scheduleCloudAutoSave({ commitUndo: true }); render();
            showToast(`Preset foto "${pr.name}" diterapkan.`);
          };
        });
        rootEl.querySelector('#btn-reh-reset-day-photos').onclick = () => {
          if (!confirm(`Hapus semua foto harian pada ${HARI_NAMA[dIdx]}?`)) return;
          client.commitUndoSnapshot();
          for (const s of dailySlots) tombstoneSlotPhoto(scope, s.id, reh.photoMeta);
          scheduleCloudAutoSave({ commitUndo: true }); render();
          showToast(`Foto ${HARI_NAMA[dIdx]} direset.`, 'warn', { actionLabel: 'UNDO', onAction: doUndoWithFeedback });
        };
      }
    }

    if (state.rehabTab === 'progres') {
      rootEl.querySelector('#btn-reh-prog-exp').onclick = () => openRehabExportFlow(reh, scope, isCustomReh ? customCp.name : null, 'gabungan_0_50_100');
      const psBtn = rootEl.querySelector('#btn-reh-prog-send');
      if (psBtn) {
        psBtn.onclick = () => global.SiteSend.showSendReportToAdminDialog({
          modalRoot, client, programType: isCustomReh ? 'custom' : 'rehabilitasi', customProgramId: isCustomReh ? customCp.id : null,
          isRehabProgress: true, onDone: () => render(), onToast: showToast,
        });
      }
      rootEl.querySelectorAll('[data-rpv]').forEach((b) => { b.onclick = () => { state.rehabProgView = b.getAttribute('data-rpv'); render(); }; });

      if (state.rehabProgView === 'titik') {
        rootEl.querySelectorAll('[data-rtitik-lbl]').forEach((inp) => {
          inp.onchange = () => {
            const ti = Number(inp.getAttribute('data-rtitik-lbl'));
            for (const st of [st0, st50, st100]) {
              if (st && Array.isArray(st.photoLabels)) st.photoLabels[ti] = inp.value;
            }
            syncRehabStageLabelsToLegacy(reh);
            scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 });
          };
        });
        rootEl.querySelectorAll('[data-rtitik-del]').forEach((b) => {
          b.onclick = () => {
            const ti = Number(b.getAttribute('data-rtitik-del'));
            if (!confirm(`Hapus Titik ${ti + 1} pada tahap 0%, 50%, dan 100%?`)) return;
            client.commitUndoSnapshot();
            for (const st of [st0, st50, st100]) {
              if (!st || !Array.isArray(st.photoLabels)) continue;
              tombstoneSlotPhoto(scope, rehabStageSlotId(st, ti), reh.photoMeta);
              st.photoLabels.splice(ti, 1);
            }
            syncRehabStageLabelsToLegacy(reh);
            scheduleCloudAutoSave({ commitUndo: true }); render();
          };
        });
        rootEl.querySelector('#reh-add-titik').onclick = () => {
          const n = titikCount + 1;
          for (const st of [st0, st50, st100]) {
            if (st) {
              st.photoLabels = st.photoLabels || [];
              st.photoLabels.push(`Titik ${n} (${st.percentage}%)`);
            }
          }
          syncRehabStageLabelsToLegacy(reh);
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
      } else {
        rootEl.querySelectorAll('[data-stage]').forEach((b) => { b.onclick = () => { state.rehabStageIdx = Number(b.getAttribute('data-stage')); render(); }; });
        rootEl.querySelector('#reh-st-name').onchange = (e) => { curStage.name = e.target.value; scheduleCloudAutoSave({ commitUndo: true }); render(); };
        const delStBtn = rootEl.querySelector('#reh-del-stage');
        if (delStBtn) {
          delStBtn.onclick = () => {
            if (!confirm(`Hapus tahap "${curStage.name}"?`)) return;
            reh.progressStages.splice(state.rehabStageIdx, 1);
            state.rehabStageIdx = Math.max(0, state.rehabStageIdx - 1);
            syncRehabStageLabelsToLegacy(reh);
            scheduleCloudAutoSave({ commitUndo: true }); render();
          };
        }
        rootEl.querySelector('#reh-add-stage').onclick = () => {
          const pct = prompt('Persentase tahap baru (misal: 25 atau 75):');
          if (!pct || Number.isNaN(Number(pct))) return;
          const pNum = Math.max(0, Math.min(100, Math.trunc(Number(pct))));
          reh.progressStages.push({
            id: `${pNum}_${Date.now()}`,
            percentage: pNum,
            name: `Progres ${pNum}%`,
            description: '',
            photoLabels: Array.from({ length: 6 }, (_, i) => `Dokumentasi ${pNum}% - Foto ${i + 1}`),
          });
          state.rehabStageIdx = reh.progressStages.length - 1;
          syncRehabStageLabelsToLegacy(reh);
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
        rootEl.querySelector('#reh-add-stage-slot').onclick = () => {
          curStage.photoLabels = curStage.photoLabels || [];
          curStage.photoLabels.push(`Dokumentasi ${curStage.percentage}% - Foto ${curStage.photoLabels.length + 1}`);
          syncRehabStageLabelsToLegacy(reh);
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
        rootEl.querySelectorAll('[data-rstage-lbl]').forEach((inp) => {
          inp.onchange = () => {
            curStage.photoLabels[Number(inp.getAttribute('data-rstage-lbl'))] = inp.value;
            syncRehabStageLabelsToLegacy(reh);
            scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 });
          };
        });
        rootEl.querySelectorAll('[data-rstage-sdel]').forEach((b) => {
          b.onclick = () => {
            const si = Number(b.getAttribute('data-rstage-sdel'));
            tombstoneSlotPhoto(scope, rehabStageSlotId(curStage, si), reh.photoMeta);
            curStage.photoLabels.splice(si, 1);
            syncRehabStageLabelsToLegacy(reh);
            scheduleCloudAutoSave({ commitUndo: true }); render();
          };
        });
      }
    }

    if (state.rehabTab === 'bobot') {
      rootEl.querySelector('#reh-add-sec').onclick = () => {
        reh.sections = reh.sections || [];
        reh.sections.push({ code: String(reh.sections.length + 1), title: 'PEKERJAAN BARU', subSections: [{ code: 'A', title: 'Sub Pekerjaan', bobotRencana: 0, weeklyPlan: [], items: [] }] });
        scheduleCloudAutoSave({ commitUndo: true }); render();
      };
      rootEl.querySelectorAll('[data-del-sec]').forEach((b) => {
        b.onclick = () => {
          const si = Number(b.getAttribute('data-del-sec'));
          if (!confirm(`Hapus bagian "${reh.sections[si].title}"?`)) return;
          reh.sections.splice(si, 1);
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
      });
      rootEl.querySelectorAll('[data-seccode]').forEach((i) => { i.onchange = () => { reh.sections[Number(i.getAttribute('data-seccode'))].code = i.value; scheduleCloudAutoSave({ commitUndo: true }); }; });
      rootEl.querySelectorAll('[data-sectitle]').forEach((i) => { i.onchange = () => { reh.sections[Number(i.getAttribute('data-sectitle'))].title = i.value; scheduleCloudAutoSave({ commitUndo: true }); }; });
      rootEl.querySelectorAll('[data-add-item]').forEach((b) => {
        b.onclick = () => {
          const si = Number(b.getAttribute('data-add-item'));
          reh.sections[si].subSections = reh.sections[si].subSections || [{ code: 'A', title: 'Utama', bobotRencana: 0, weeklyPlan: [], items: [] }];
          if (!reh.sections[si].subSections.length) reh.sections[si].subSections.push({ code: 'A', title: 'Utama', bobotRencana: 0, weeklyPlan: [], items: [] });
          const sub = reh.sections[si].subSections[0];
          sub.items.push({ no: String(sub.items.length + 1), uraian: 'Item pekerjaan baru', volLalu: 0, bobotLalu: 0, volIni: 0, bobotIni: 0, bobotKontrak: 0, progressIndividu: 0 });
          recalcRehabSubSection(sub);
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
      });
      const bindItem = (attr, key, isNum) => {
        rootEl.querySelectorAll(`[${attr}]`).forEach((inp) => {
          inp.onchange = () => {
            const [si, subi, ii] = inp.getAttribute(attr).split(':').map(Number);
            const sub = reh.sections[si].subSections[subi];
            sub.items[ii][key] = isNum ? Number(inp.value || 0) : inp.value;
            recalcRehabSubSection(sub);
            scheduleCloudAutoSave({ commitUndo: true });
            if (isNum) render();
          };
        });
      };
      bindItem('data-it-no', 'no', false);
      bindItem('data-it-u', 'uraian', false);
      bindItem('data-it-k', 'bobotKontrak', true);
      bindItem('data-it-vl', 'volLalu', true);
      bindItem('data-it-vi', 'volIni', true);
      bindItem('data-it-l', 'bobotLalu', true);
      bindItem('data-it-i', 'bobotIni', true);
      bindItem('data-it-p', 'progressIndividu', true);
      rootEl.querySelectorAll('[data-it-del]').forEach((b) => {
        b.onclick = () => {
          const [si, subi, ii] = b.getAttribute('data-it-del').split(':').map(Number);
          const sub = reh.sections[si].subSections[subi];
          sub.items.splice(ii, 1);
          recalcRehabSubSection(sub);
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
      });
    }

    if (state.rehabTab === 'spk') {
      const bindSpk = (sel, key, isNum = false) => {
        const el = rootEl.querySelector(sel);
        if (el) el.onchange = (e) => { reh[key] = isNum ? Math.max(1, Number(e.target.value || 11)) : e.target.value; scheduleCloudAutoSave({ commitUndo: true }); };
      };
      bindSpk('#spk-inst', 'instansi');
      bindSpk('#spk-nama', 'namaPekerjaan');
      bindSpk('#spk-keg', 'kegiatanDokumentasi');
      bindSpk('#spk-lok', 'lokasi');
      bindSpk('#spk-thn', 'tahun');
      bindSpk('#spk-tmgg', 'totalMinggu', true);
      bindSpk('#spk-no', 'nomorSpk');
      bindSpk('#spk-tgl', 'tanggalSpk');
      bindSpk('#spk-nilai', 'nilaiKontrak');
      bindSpk('#spk-pelaks', 'pelaksana');
      bindSpk('#spk-waktu', 'waktuPelaksanaan');
      bindSpk('#spk-kp', 'konsultanPengawas');
      bindSpk('#spk-kt', 'kontraktorPelaksana');
      bindSpk('#spk-dirp', 'pengawasDirektur');
      bindSpk('#spk-dirl', 'pelaksanaDirektur');
      bindSpk('#spk-ppkj', 'ppkJabatan');
      bindSpk('#spk-ppk', 'ppkNama');
      bindSpk('#spk-ppkn', 'ppkNip');
      bindSpk('#spk-pptkj', 'pptkJabatan');
      bindSpk('#spk-pptk', 'pptkNama');
      bindSpk('#spk-pptkn', 'pptkNip');
      bindSpk('#spk-pl', 'pengawasLapangan');
      bindSpk('#spk-pel', 'pelaksanaLapangan');
      const saveSpkBtn = rootEl.querySelector('#btn-save-rehab-spk');
      if (saveSpkBtn) {
        saveSpkBtn.onclick = () => {
          const spkPairs = [
            ['#spk-inst', 'instansi'], ['#spk-nama', 'namaPekerjaan'], ['#spk-keg', 'kegiatanDokumentasi'],
            ['#spk-lok', 'lokasi'], ['#spk-thn', 'tahun'], ['#spk-tmgg', 'totalMinggu', true],
            ['#spk-no', 'nomorSpk'], ['#spk-tgl', 'tanggalSpk'], ['#spk-nilai', 'nilaiKontrak'],
            ['#spk-pelaks', 'pelaksana'], ['#spk-waktu', 'waktuPelaksanaan'], ['#spk-kp', 'konsultanPengawas'],
            ['#spk-kt', 'kontraktorPelaksana'], ['#spk-dirp', 'pengawasDirektur'], ['#spk-dirl', 'pelaksanaDirektur'],
            ['#spk-ppkj', 'ppkJabatan'], ['#spk-ppk', 'ppkNama'], ['#spk-ppkn', 'ppkNip'],
            ['#spk-pptkj', 'pptkJabatan'], ['#spk-pptk', 'pptkNama'], ['#spk-pptkn', 'pptkNip'],
            ['#spk-pl', 'pengawasLapangan'], ['#spk-pel', 'pelaksanaLapangan'],
          ];
          for (const [sel, key, isNum] of spkPairs) {
            const el = rootEl.querySelector(sel);
            if (el) reh[key] = isNum ? Math.max(1, Number(el.value || 11)) : el.value;
          }
          scheduleCloudAutoSave({ commitUndo: true });
          render();
          showToast('Identitas SPK Rehabilitasi berhasil diperbarui!');
        };
      }
      rootEl.querySelector('#btn-reset-rehab').onclick = () => global.SiteSend.openResetTemplateModal({
        modalRoot, client, scope: 'rehab', customProgramId: isCustomReh ? customCp.id : null,
        onDone: () => { scheduleCloudAutoSave(); render(); showToast('Template Rehabilitasi direset.', 'warn', { actionLabel: 'UNDO', onAction: doUndoWithFeedback }); },
      });
    }
  }

  /** ====== 5. DOKUMENTASI HARIAN VIEW (C6 + A3 + A11: #0F4C97, Grid 3×2 16:9, Ubah Data Modal, Reset Non-Destruktif) ====== */
  function renderDailyDocView() {
    const dd = client.workspace.dailyDoc;
    const isSuper = client.isSuperAdmin();
    if (state.dailyPageIdx >= dd.pages.length) state.dailyPageIdx = Math.max(0, dd.pages.length - 1);
    const page = dd.pages[state.dailyPageIdx];
    const curDt = parseLocalDate(dd.tanggal);

    rootEl.innerHTML = `
      ${renderTopbar('Dokumentasi Harian', formatDisplayDateId(dd.tanggal), { backTo: 'dashboard', showSync: true, showHistory: true, resetScope: 'daily_doc', themeCls: 'theme-daily' })}
      <div class="content content-with-sticky">
        ${renderAdminReviewBannerHtml()}

        <div class="card hero-card theme-daily stack">
          <div style="font-weight:800;font-size:14.5px">${esc(dd.pekerjaan)}</div>
          <div class="muted" style="font-size:12px">${esc(dd.lokasi)} • Tahun ${esc(dd.tahun || '2026')} • ${countPhotosInScope('daily_doc')} foto (${dd.pages.length} hal)</div>
          <div class="row-wrap">
            <button id="btn-dd-edit-hdr" class="btn btn-ghost-white btn-sm">${ico('edit', 14)} Ubah Data</button>
            <button id="btn-reset-dd" class="btn btn-ghost-white btn-sm">${ico('reset', 14)} Reset Awal</button>
          </div>
        </div>

        ${renderPeriodSwitcherBar({
          moduleType: 'daily_doc',
          labelText: 'Arsip Tanggal Dokumentasi Harian',
          rangeText: formatShortDateId(curDt),
          currentDateValue: dateKeyLocal(curDt),
          accent: '#0F4C97',
        })}

        <div class="card stack" style="padding:12px">
          <div class="field"><label>Judul Bagian Halaman ${page.pageIndex}</label><input id="dd-sect" class="input" value="${esc(page.sectionTitle)}" /></div>
          <div class="row-between">
            <div class="day-strip" style="flex:1">
              ${dd.pages.map((p, idx) => `
                <button type="button" class="day-chip ${idx === state.dailyPageIdx ? 'active' : ''}" data-dpage="${idx}">
                  <div class="day-chip-title">Hal ${p.pageIndex}</div>
                  <div class="day-chip-sub">${p.slots.filter((s) => getPhotoEntry('daily_doc', s.slotId)).length}/6 foto</div>
                </button>`).join('')}
            </div>
            <button id="btn-add-ddpage" class="btn btn-soft btn-sm">+ Hal</button>
            ${dd.pages.length > 1 ? `<button id="btn-del-ddpage" class="btn btn-danger btn-sm">Hapus</button>` : ''}
          </div>
        </div>

        <!-- Grid 3 Kolom × 2 Baris 16:9 persis Android -->
        <div class="slot-grid-3">
          ${page.slots.map((s, si) => {
            const entry = getPhotoEntry('daily_doc', s.slotId);
            const src = photoGridSrc(entry);
            const meta = resolveSlotPhotoMeta(dd.photoMeta, s.slotId, entry);
            return `
              <div class="slot-card ${entry ? 'filled' : ''}" data-slot-id="${esc(s.slotId)}">
                <div class="slot-thumb slot-thumb-16x9" data-open-thumb="${esc(s.slotId)}">
                  ${src ? `<img src="${src}" alt="Foto ${si + 1}" loading="lazy" decoding="async" />` : `<div class="slot-empty">${ico('camera', 18)}<div>Foto ${si + 1}</div></div>`}
                  ${entry ? (meta && meta.hasGps ? `<span class="slot-gps-tag">GPS</span>` : `<span class="slot-gps-tag tag-nogps">Non-GPS</span>`) : ''}
                  ${entry ? `<button type="button" class="slot-del-x" data-qdel-slot="${esc(s.slotId)}" title="Hapus">✕</button>` : ''}
                </div>
                <div class="slot-body" style="padding:6px">
                  <input class="input" style="min-height:30px;padding:3px 6px;font-size:11.5px" data-dd-cap="${si}" placeholder="Keterangan..." value="${esc(s.caption)}" />
                  <input class="input" style="min-height:28px;padding:3px 6px;font-size:11px" data-dd-note="${si}" placeholder="Catatan..." value="${esc(s.note || '')}" />
                  <button type="button" class="btn btn-soft btn-sm btn-block" style="min-height:30px;font-size:11.5px" data-pick="${esc(s.slotId)}">${entry ? 'Ganti' : 'Foto'}</button>
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>

      <div class="sticky-bottom-bar">
        <button id="btn-dd-exp" class="btn btn-amber" style="flex:1">${ico('download', 16)} Ekspor PDF / XLSX</button>
        ${!isSuper ? `<button id="btn-send-dd" class="btn btn-success" style="flex:1">${ico('send', 16)} Kirim ke Admin</button>` : ''}
      </div>`;

    bindBackAndSync('dashboard', true, { resetScope: 'daily_doc' });
    bindAdminReviewBanner('dok_harian');

    rootEl.querySelector('#btn-dd-edit-hdr').onclick = () => {
      modalRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-card" style="max-width:460px">
            <div class="row-between"><strong style="font-size:16px">Ubah Identitas Dokumentasi Harian</strong><button id="dh-x" class="btn btn-soft btn-sm">Tutup</button></div>
            <div class="field"><label>Nama Pekerjaan</label><textarea id="dh-pek" class="input">${esc(dd.pekerjaan)}</textarea></div>
            <div class="row">
              <div class="field" style="flex:1"><label>Lokasi</label><input id="dh-lok" class="input" value="${esc(dd.lokasi)}" /></div>
              <div class="field" style="width:95px"><label>Tahun</label><input id="dh-thn" class="input" value="${esc(dd.tahun || '2026')}" /></div>
            </div>
            <button id="dh-save" class="btn btn-primary btn-block">Simpan</button>
          </div>
        </div>`;
      modalRoot.querySelector('#dh-x').onclick = closeModal;
      modalRoot.querySelector('#dh-save').onclick = () => {
        dd.pekerjaan = modalRoot.querySelector('#dh-pek').value;
        dd.lokasi = modalRoot.querySelector('#dh-lok').value;
        dd.tahun = modalRoot.querySelector('#dh-thn').value;
        scheduleCloudAutoSave({ commitUndo: true });
        closeModal(); render();
      };
    };

    rootEl.querySelector('#per-prev').onclick = () => { client.switchDailyDocDate(addDays(curDt, -1)); scheduleCloudAutoSave(); render(); kickBackgroundHdHydration(); };
    rootEl.querySelector('#per-next').onclick = () => { client.switchDailyDocDate(addDays(curDt, 1)); scheduleCloudAutoSave(); render(); kickBackgroundHdHydration(); };
    rootEl.querySelector('#per-date').onchange = (e) => { if (e.target.value) { client.switchDailyDocDate(e.target.value); scheduleCloudAutoSave(); render(); kickBackgroundHdHydration(); } };
    rootEl.querySelectorAll('[data-period-key]').forEach((b) => { b.onclick = () => { client.switchDailyDocDate(b.getAttribute('data-period-key')); scheduleCloudAutoSave(); render(); kickBackgroundHdHydration(); }; });
    rootEl.querySelector('#dd-sect').onchange = (e) => { page.sectionTitle = e.target.value; scheduleCloudAutoSave({ commitUndo: true }); };
    rootEl.querySelectorAll('[data-dpage]').forEach((b) => { b.onclick = () => { state.dailyPageIdx = Number(b.getAttribute('data-dpage')); render(); }; });
    rootEl.querySelector('#btn-add-ddpage').onclick = () => {
      const nextIdx = dd.pages.reduce((m, p) => Math.max(m, p.pageIndex), 0) + 1;
      dd.pages.push(defaultDailyDocPage(nextIdx, page.sectionTitle));
      state.dailyPageIdx = dd.pages.length - 1;
      scheduleCloudAutoSave({ commitUndo: true }); render();
    };
    const delPg = rootEl.querySelector('#btn-del-ddpage');
    if (delPg) {
      delPg.onclick = () => {
        if (!confirm(`Hapus Halaman ${page.pageIndex} beserta 6 slot fotonya?`)) return;
        client.commitUndoSnapshot();
        for (const s of (page.slots || [])) tombstoneSlotPhoto('daily_doc', s.slotId, dd.photoMeta);
        dd.pages.splice(state.dailyPageIdx, 1);
        state.dailyPageIdx = Math.max(0, state.dailyPageIdx - 1);
        scheduleCloudAutoSave({ commitUndo: true }); render();
        showToast('Halaman dihapus.', 'warn', { actionLabel: 'UNDO', onAction: doUndoWithFeedback });
      };
    }
    rootEl.querySelector('#btn-reset-dd').onclick = () => global.SiteSend.openResetTemplateModal({
      modalRoot, client, scope: 'daily_doc',
      onDone: () => { scheduleCloudAutoSave(); render(); showToast('Header Dokumentasi Harian direset.', 'warn', { actionLabel: 'UNDO', onAction: doUndoWithFeedback }); },
    });
    rootEl.querySelectorAll('[data-dd-cap]').forEach((inp) => { inp.onchange = () => { page.slots[Number(inp.getAttribute('data-dd-cap'))].caption = inp.value; scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 }); }; });
    rootEl.querySelectorAll('[data-dd-note]').forEach((inp) => { inp.onchange = () => { page.slots[Number(inp.getAttribute('data-dd-note'))].note = inp.value; scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 }); }; });

    rootEl.querySelectorAll('[data-qdel-slot]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const slotId = b.getAttribute('data-qdel-slot');
        if (!confirm('Hapus foto ini?')) return;
        dd.photoMeta = dd.photoMeta || {};
        deleteSinglePhotoWithUndo({ scope: 'daily_doc', slotId, targetMetaMap: dd.photoMeta, label: slotId, onChanged: render });
      };
    });
    rootEl.querySelectorAll('[data-open-thumb]').forEach((el) => {
      el.onclick = () => {
        const slotId = el.getAttribute('data-open-thumb');
        const slot = page.slots.find((x) => x.slotId === slotId);
        dd.photoMeta = dd.photoMeta || {};
        if (!openSlotFullscreenWithHd({
          scope: 'daily_doc',
          slotId,
          title: (slot && slot.caption) || page.sectionTitle || slotId,
          targetMetaMap: dd.photoMeta,
          onChanged: render,
        })) {
          openPhotoActionModal({ scope: 'daily_doc', slotId, aspect: 16 / 9, label: (slot && slot.caption) || page.sectionTitle || slotId, projectTitle: dd.pekerjaan || 'Dokumentasi Harian', targetMetaMap: dd.photoMeta, onChanged: render });
        }
      };
    });
    rootEl.querySelectorAll('[data-pick]').forEach((el) => {
      el.onclick = () => {
        const slotId = el.getAttribute('data-pick');
        const slot = page.slots.find((x) => x.slotId === slotId);
        dd.photoMeta = dd.photoMeta || {};
        openPhotoActionModal({ scope: 'daily_doc', slotId, aspect: 16 / 9, label: (slot && slot.caption) || page.sectionTitle || slotId, projectTitle: dd.pekerjaan || 'Dokumentasi Harian', targetMetaMap: dd.photoMeta, onChanged: render });
      };
    });
    rootEl.querySelector('#btn-dd-exp').onclick = () => openDailyDocExportFlow(dd);
    const sendDdBtn = rootEl.querySelector('#btn-send-dd');
    if (sendDdBtn) {
      sendDdBtn.onclick = () => global.SiteSend.showSendReportToAdminDialog({
        modalRoot, client, programType: 'dok_harian', onDone: () => render(), onToast: showToast,
      });
    }
  }

  /** ====== 6. DOKUMENTASI 0% 50% 100% VIEW (C7 + A3 + A11: Teal #00796B, Tahun, Grid 3 Kolom 16:9, GPS, Anti-Tabrakan Slot) ====== */
  function renderP050100View() {
    const p0 = client.workspace.progress050100;
    const isSuper = client.isSuperAdmin();
    if (state.p050PageIdx >= p0.pages.length) state.p050PageIdx = Math.max(0, p0.pages.length - 1);
    const page = p0.pages[state.p050PageIdx];
    const curDt = parseLocalDate(p0.tanggal);

    const countPagePhotos = (pg) => {
      let c = 0;
      for (const t of (pg.titiks || [])) {
        if (getPhotoEntry('p050100', t.slotCol1)) c++;
        if (getPhotoEntry('p050100', t.slotCol2)) c++;
        if (getPhotoEntry('p050100', t.slotCol3)) c++;
      }
      return c;
    };

    rootEl.innerHTML = `
      ${renderTopbar('Dokumentasi 0% 50% 100%', formatDisplayDateId(p0.tanggal), { backTo: 'dashboard', showSync: true, showHistory: true, resetScope: 'p050100', themeCls: 'theme-p050' })}
      <div class="content content-with-sticky">
        ${renderAdminReviewBannerHtml()}

        <div class="card hero-card theme-p050 stack">
          <div style="font-weight:800;font-size:14.5px">${esc(p0.pekerjaan)}</div>
          <div class="muted" style="font-size:12px">${esc(p0.lokasi)} • Tahun ${esc(p0.tahun || '2026')} • ${countPhotosInScope('p050100')} foto (${p0.pages.length} hal)</div>
          <div class="row-wrap">
            <button id="btn-p0-edit-hdr" class="btn btn-ghost-white btn-sm">${ico('edit', 14)} Ubah Data</button>
            <button id="btn-reset-p0" class="btn btn-ghost-white btn-sm">${ico('reset', 14)} Reset Awal</button>
          </div>
        </div>

        ${renderPeriodSwitcherBar({
          moduleType: 'p050100',
          labelText: 'Arsip Tanggal Dokumentasi 0% 50% 100%',
          rangeText: formatShortDateId(curDt),
          currentDateValue: dateKeyLocal(curDt),
          accent: '#00796B',
        })}

        <div class="card stack" style="padding:12px">
          <div class="row" style="gap:6px">
            ${(p0.colHeaders || ['DOKUMENTASI 0%', 'DOKUMENTASI 50%', 'DOKUMENTASI 100%']).map((h, hi) => `
              <div class="field" style="flex:1"><label>Kolom ${hi + 1}</label><input class="input" style="min-height:36px;font-size:12px;padding:5px 7px" data-colh="${hi}" value="${esc(h)}" /></div>`).join('')}
          </div>
          <div class="row-between">
            <div class="day-strip" style="flex:1">
              ${p0.pages.map((p, idx) => `
                <button type="button" class="day-chip ${idx === state.p050PageIdx ? 'active' : ''}" data-ppage="${idx}">
                  <div class="day-chip-title">Hal ${p.pageIndex}</div>
                  <div class="day-chip-sub">${countPagePhotos(p)}/${(p.titiks || []).length * 3} foto</div>
                </button>`).join('')}
            </div>
            <button id="btn-add-p0page" class="btn btn-soft btn-sm">+ Hal</button>
            ${p0.pages.length > 1 ? `<button id="btn-del-p0page" class="btn btn-danger btn-sm">Hapus</button>` : ''}
          </div>
        </div>

        <!-- Grid 3 Kolom Sejajar (0% | 50% | 100%) 16:9 + GPS -->
        ${page.titiks.map((t, ti) => {
          const cols = [
            { slotId: t.slotCol1, header: p0.colHeaders[0] || '0%', short: '0%' },
            { slotId: t.slotCol2, header: p0.colHeaders[1] || '50%', short: '50%' },
            { slotId: t.slotCol3, header: p0.colHeaders[2] || '100%', short: '100%' },
          ];
          return `
            <div class="card stack" style="padding:10px">
              <div class="row" style="gap:6px">
                <input class="input" style="flex:1;min-height:36px;font-weight:700" data-tlabel="${ti}" value="${esc(t.label)}" />
                ${page.titiks.length > 1 ? `<button type="button" class="btn btn-danger btn-sm" data-tdel="${ti}">Hapus</button>` : ''}
              </div>
              <div class="slot-grid-3">
                ${cols.map((c) => {
                  const entry = getPhotoEntry('p050100', c.slotId);
                  const src = photoGridSrc(entry);
                  const meta = resolveSlotPhotoMeta(p0.photoMeta, c.slotId, entry);
                  const fullLbl = `${t.label} - ${c.header}`;
                  return `
                    <div class="slot-card ${entry ? 'filled' : ''}" data-slot-id="${esc(c.slotId)}" data-label="${esc(fullLbl)}">
                      <div class="slot-thumb slot-thumb-16x9" data-open-thumb="${esc(c.slotId)}" data-open-lbl="${esc(fullLbl)}">
                        ${src ? `<img src="${src}" alt="${esc(c.header)}" loading="lazy" decoding="async" />` : `<div class="slot-empty"><strong>${esc(c.short)}</strong></div>`}
                        ${entry ? (meta && meta.hasGps ? `<span class="slot-gps-tag">GPS</span>` : `<span class="slot-gps-tag tag-nogps">Non-GPS</span>`) : ''}
                        ${entry ? `<button type="button" class="slot-del-x" data-qdel-slot="${esc(c.slotId)}" title="Hapus">✕</button>` : ''}
                      </div>
                      <div class="slot-body" style="padding:5px">
                        <div class="slot-title" style="font-size:11px;text-align:center">${esc(c.short)}</div>
                        <button type="button" class="btn btn-soft btn-sm btn-block" style="min-height:30px;font-size:11.5px" data-pick="${esc(c.slotId)}" data-pick-lbl="${esc(fullLbl)}">${entry ? 'Ganti' : 'Foto'}</button>
                      </div>
                    </div>`;
                }).join('')}
              </div>
            </div>`;
        }).join('')}
        <button id="btn-add-titik" class="btn btn-outline btn-block">${ico('plus', 15)} Tambah Titik Pengamatan di Halaman Ini</button>
      </div>

      <div class="sticky-bottom-bar">
        <button id="btn-p0-exp" class="btn btn-amber" style="flex:1">${ico('download', 16)} Ekspor PDF / XLSX</button>
        ${!isSuper ? `<button id="btn-send-p0" class="btn btn-success" style="flex:1">${ico('send', 16)} Kirim ke Admin</button>` : ''}
      </div>`;

    bindBackAndSync('dashboard', true, { resetScope: 'p050100' });
    bindAdminReviewBanner('0_50_100');

    rootEl.querySelector('#btn-p0-edit-hdr').onclick = () => {
      modalRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-card" style="max-width:460px">
            <div class="row-between"><strong style="font-size:16px">Ubah Identitas Dokumentasi 0% 50% 100%</strong><button id="p0h-x" class="btn btn-soft btn-sm">Tutup</button></div>
            <div class="field"><label>Nama Pekerjaan</label><textarea id="p0h-pek" class="input">${esc(p0.pekerjaan)}</textarea></div>
            <div class="row">
              <div class="field" style="flex:1"><label>Lokasi</label><input id="p0h-lok" class="input" value="${esc(p0.lokasi)}" /></div>
              <div class="field" style="width:95px"><label>Tahun</label><input id="p0h-thn" class="input" value="${esc(p0.tahun || '2026')}" /></div>
            </div>
            <button id="p0h-save" class="btn btn-primary btn-block">Simpan</button>
          </div>
        </div>`;
      modalRoot.querySelector('#p0h-x').onclick = closeModal;
      modalRoot.querySelector('#p0h-save').onclick = () => {
        p0.pekerjaan = modalRoot.querySelector('#p0h-pek').value;
        p0.lokasi = modalRoot.querySelector('#p0h-lok').value;
        p0.tahun = modalRoot.querySelector('#p0h-thn').value;
        scheduleCloudAutoSave({ commitUndo: true });
        closeModal(); render();
      };
    };

    rootEl.querySelector('#per-prev').onclick = () => { client.switchP050Date(addDays(curDt, -1)); scheduleCloudAutoSave(); render(); kickBackgroundHdHydration(); };
    rootEl.querySelector('#per-next').onclick = () => { client.switchP050Date(addDays(curDt, 1)); scheduleCloudAutoSave(); render(); kickBackgroundHdHydration(); };
    rootEl.querySelector('#per-date').onchange = (e) => { if (e.target.value) { client.switchP050Date(e.target.value); scheduleCloudAutoSave(); render(); kickBackgroundHdHydration(); } };
    rootEl.querySelectorAll('[data-period-key]').forEach((b) => { b.onclick = () => { client.switchP050Date(b.getAttribute('data-period-key')); scheduleCloudAutoSave(); render(); kickBackgroundHdHydration(); }; });
    rootEl.querySelectorAll('[data-colh]').forEach((i) => { i.onchange = () => { p0.colHeaders[Number(i.getAttribute('data-colh'))] = i.value; scheduleCloudAutoSave({ commitUndo: true }); render(); }; });
    rootEl.querySelectorAll('[data-ppage]').forEach((b) => { b.onclick = () => { state.p050PageIdx = Number(b.getAttribute('data-ppage')); render(); }; });
    rootEl.querySelector('#btn-add-p0page').onclick = () => {
      const nextIdx = p0.pages.reduce((m, p) => Math.max(m, p.pageIndex), 0) + 1;
      p0.pages.push(defaultP050Page(nextIdx));
      state.p050PageIdx = p0.pages.length - 1;
      scheduleCloudAutoSave({ commitUndo: true }); render();
    };
    const delP0 = rootEl.querySelector('#btn-del-p0page');
    if (delP0) {
      delP0.onclick = () => {
        if (!confirm(`Hapus Halaman ${page.pageIndex} beserta seluruh fotonya?`)) return;
        client.commitUndoSnapshot();
        for (const t of (page.titiks || [])) {
          tombstoneSlotPhoto('p050100', t.slotCol1, p0.photoMeta);
          tombstoneSlotPhoto('p050100', t.slotCol2, p0.photoMeta);
          tombstoneSlotPhoto('p050100', t.slotCol3, p0.photoMeta);
        }
        p0.pages.splice(state.p050PageIdx, 1);
        state.p050PageIdx = Math.max(0, state.p050PageIdx - 1);
        scheduleCloudAutoSave({ commitUndo: true }); render();
        showToast('Halaman dihapus.', 'warn', { actionLabel: 'UNDO', onAction: doUndoWithFeedback });
      };
    }
    // Anti-tabrakan slot ID titik: gunakan maxTitikIdx + 1!
    rootEl.querySelector('#btn-add-titik').onclick = () => {
      const maxIdx = page.titiks.reduce((m, t) => Math.max(m, Number(t.titikIndex || 0)), 0);
      const nextT = maxIdx + 1;
      page.titiks.push({
        titikIndex: nextT,
        label: `Titik ${nextT}`,
        slotCol1: `p050100_p${page.pageIndex}_t${nextT}_c1`,
        slotCol2: `p050100_p${page.pageIndex}_t${nextT}_c2`,
        slotCol3: `p050100_p${page.pageIndex}_t${nextT}_c3`,
      });
      scheduleCloudAutoSave({ commitUndo: true }); render();
    };
    rootEl.querySelectorAll('[data-tlabel]').forEach((inp) => { inp.onchange = () => { page.titiks[Number(inp.getAttribute('data-tlabel'))].label = inp.value; scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 }); }; });
    rootEl.querySelectorAll('[data-tdel]').forEach((b) => {
      b.onclick = () => {
        const ti = Number(b.getAttribute('data-tdel'));
        const t = page.titiks[ti];
        if (!confirm(`Hapus "${t.label}" beserta fotonya?`)) return;
        client.commitUndoSnapshot();
        tombstoneSlotPhoto('p050100', t.slotCol1, p0.photoMeta);
        tombstoneSlotPhoto('p050100', t.slotCol2, p0.photoMeta);
        tombstoneSlotPhoto('p050100', t.slotCol3, p0.photoMeta);
        page.titiks.splice(ti, 1);
        scheduleCloudAutoSave({ commitUndo: true }); render();
      };
    });
    rootEl.querySelector('#btn-reset-p0').onclick = () => global.SiteSend.openResetTemplateModal({
      modalRoot, client, scope: 'p050100',
      onDone: () => { scheduleCloudAutoSave(); render(); showToast('Header Dokumentasi 0/50/100% direset.', 'warn', { actionLabel: 'UNDO', onAction: doUndoWithFeedback }); },
    });

    rootEl.querySelectorAll('[data-qdel-slot]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const slotId = b.getAttribute('data-qdel-slot');
        if (!confirm('Hapus foto ini?')) return;
        p0.photoMeta = p0.photoMeta || {};
        deleteSinglePhotoWithUndo({ scope: 'p050100', slotId, targetMetaMap: p0.photoMeta, label: slotId, onChanged: render });
      };
    });
    rootEl.querySelectorAll('[data-open-thumb]').forEach((el) => {
      el.onclick = () => {
        const slotId = el.getAttribute('data-open-thumb');
        const lbl = el.getAttribute('data-open-lbl') || slotId;
        p0.photoMeta = p0.photoMeta || {};
        if (!openSlotFullscreenWithHd({ scope: 'p050100', slotId, title: lbl, targetMetaMap: p0.photoMeta, onChanged: render })) {
          openPhotoActionModal({ scope: 'p050100', slotId, aspect: 16 / 9, label: lbl, projectTitle: p0.pekerjaan || 'Dokumentasi 0% 50% 100%', targetMetaMap: p0.photoMeta, onChanged: render });
        }
      };
    });
    rootEl.querySelectorAll('[data-pick]').forEach((el) => {
      el.onclick = () => {
        const slotId = el.getAttribute('data-pick');
        const lbl = el.getAttribute('data-pick-lbl') || slotId;
        p0.photoMeta = p0.photoMeta || {};
        openPhotoActionModal({ scope: 'p050100', slotId, aspect: 16 / 9, label: lbl, projectTitle: p0.pekerjaan || 'Dokumentasi 0% 50% 100%', targetMetaMap: p0.photoMeta, onChanged: render });
      };
    });
    rootEl.querySelector('#btn-p0-exp').onclick = () => openP050ExportFlow(p0);
    const sendP0Btn = rootEl.querySelector('#btn-send-p0');
    if (sendP0Btn) {
      sendP0Btn.onclick = () => global.SiteSend.showSendReportToAdminDialog({
        modalRoot, client, programType: '0_50_100', onDone: () => render(), onToast: showToast,
      });
    }
  }

  /** ====== 7. PROGRAM CUSTOM BEBAS VIEW (C8: Hero, Impor .xlsx, Delete Col, Edit Metadata, GPS Badges, Reset) ====== */
  function renderCustomView() {
    const cp = getActiveCustomProgram();
    if (!cp) { state.view = 'dashboard'; render(); return; }
    const isSuper = client.isSuperAdmin();
    cp.customData = cp.customData || global.SiteApi.defaultCustomFreeData();
    const d = cp.customData;
    d.columns = Array.isArray(d.columns) && d.columns.length ? d.columns : ['Uraian'];
    d.rows = Array.isArray(d.rows) ? d.rows : [];
    d.photoLabels = Array.isArray(d.photoLabels) ? d.photoLabels : [];
    const scope = `custom/${cp.id}`;

    rootEl.innerHTML = `
      ${renderTopbar(cp.name, cp.institution || 'Program Custom Bebas', { backTo: 'dashboard', showSync: true, showHistory: true, resetScope: 'custom' })}
      <div class="content">
        ${renderAdminReviewBannerHtml()}

        <div class="card hero-card stack">
          <div>
            <div style="font-weight:800;font-size:15.5px">${esc(cp.name)}</div>
            <div class="muted" style="font-size:12px">${esc(cp.institution || '-')}${cp.subtitle ? ` • ${esc(cp.subtitle)}` : ''} • Minggu ${esc(d.weekNumber || 1)}</div>
          </div>
          <div class="stat-row">
            <div class="stat-box"><div class="stat-label">Kolom</div><div class="stat-val">${d.columns.length}</div></div>
            <div class="stat-box"><div class="stat-label">Baris</div><div class="stat-val">${d.rows.length}</div></div>
            <div class="stat-box"><div class="stat-label">Foto</div><div class="stat-val">${countPhotosInScope(scope)}/${d.photoLabels.length}</div></div>
          </div>
          <div class="row-wrap">
            <button id="cp-import-xlsx" class="btn btn-ghost-white btn-sm">${ico('upload', 14)} Upload Excel (.xlsx)</button>
            <button id="cp-exp" class="btn btn-amber btn-sm" style="flex:1">${ico('download', 14)} Ekspor</button>
            ${!isSuper ? `<button id="cp-send" class="btn btn-success btn-sm">${ico('send', 14)} Kirim</button>` : ''}
          </div>
        </div>

        <div class="card stack">
          <div class="row">
            <div class="field" style="flex:2"><label>Nama Program</label><input id="cp-nm" class="input" value="${esc(cp.name || '')}" /></div>
            <div class="field" style="width:92px"><label>Minggu</label><input id="cp-wk" type="number" min="1" class="input" value="${esc(d.weekNumber || 1)}" /></div>
          </div>
          <div class="row">
            <div class="field" style="flex:1"><label>Instansi / Lokasi</label><input id="cp-ins" class="input" value="${esc(cp.institution || '')}" /></div>
            <div class="field" style="flex:1"><label>Subjudul</label><input id="cp-subt" class="input" value="${esc(cp.subtitle || '')}" /></div>
          </div>
          <div class="row">
            <div class="field" style="flex:1"><label>Ketua / Pelaksana</label><input id="cp-leader" class="input" value="${esc(d.leaderName || '')}" /></div>
            <div class="field" style="flex:1"><label>Pengawas</label><input id="cp-sup" class="input" value="${esc(d.supervisorName || '')}" /></div>
          </div>
          <div class="field"><label>Catatan Bawah Tabel</label><input id="cp-notes" class="input" value="${esc(d.notes || '')}" /></div>
        </div>

        <div class="tabs">
          <button class="tab-btn ${state.customTab === 'table' ? 'active' : ''}" data-ctab="table">${ico('grid', 14)} Tabel (${d.rows.length} baris)</button>
          <button class="tab-btn ${state.customTab === 'foto' ? 'active' : ''}" data-ctab="foto">${ico('camera', 14)} Foto (${countPhotosInScope(scope)}/${d.photoLabels.length})</button>
        </div>

        ${state.customTab === 'table' ? `
          <div class="card stack">
            <div class="row-between">
              <div class="row-wrap">
                <button id="cp-add-row" class="btn btn-soft btn-sm">+ Baris</button>
                <button id="cp-add-col" class="btn btn-outline btn-sm">+ Kolom</button>
              </div>
              <button id="cp-reset-btn" class="btn btn-danger btn-sm">${ico('reset', 13)} Reset</button>
            </div>
            <div class="table-scroll">
              <table class="data-table">
                <thead>
                  <tr>
                    ${d.columns.map((c, ci) => `
                      <th>
                        <div class="row" style="gap:3px">
                          <input class="input" style="min-height:30px;padding:3px 5px;font-size:12px;flex:1" data-ccol="${ci}" value="${esc(c)}" />
                          ${d.columns.length > 1 ? `<button type="button" class="btn btn-danger btn-sm" style="min-height:28px;padding:2px 6px;font-size:11px" data-cdelcol="${ci}" title="Hapus Kolom">✕</button>` : ''}
                        </div>
                      </th>`).join('')}
                    <th style="min-width:44px">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${d.rows.map((r, ri) => `
                    <tr>
                      ${d.columns.map((_, ci) => `<td><input class="input" style="min-height:30px;padding:3px 5px;font-size:12px" data-ccell="${ri}:${ci}" value="${esc((r && r[ci]) || '')}" /></td>`).join('')}
                      <td><button type="button" class="btn btn-danger btn-sm" data-cdelrow="${ri}">✕</button></td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        ` : `
          <div class="row-between">
            <strong>Dokumentasi Foto Custom</strong>
            <button id="cp-add-photo" class="btn btn-soft btn-sm">+ Tambah Slot Foto</button>
          </div>
          <div class="slot-grid">
            ${d.photoLabels.map((lbl, idx) => {
              const sid = `custom_${cp.id}_${idx + 1}`;
              const entry = getPhotoEntry(scope, sid);
              const src = photoGridSrc(entry);
              const meta = resolveSlotPhotoMeta(d.photoMeta, sid, entry);
              return `
                <div class="slot-card ${entry ? 'filled' : ''}" data-slot-id="${esc(sid)}" data-pidx="${idx}">
                  <div class="slot-thumb" data-open-thumb="${esc(sid)}" data-open-lbl="${esc(lbl)}">
                    ${src ? `<img src="${src}" alt="${esc(lbl)}" loading="lazy" decoding="async" />` : `<div class="slot-empty">${ico('camera', 20)}<div>Foto ${idx + 1}</div></div>`}
                    ${entry ? (meta && meta.hasGps ? `<span class="slot-gps-tag">GPS</span>` : `<span class="slot-gps-tag tag-nogps">Tanpa GPS</span>`) : ''}
                    ${entry ? `<button type="button" class="slot-del-x" data-qdel-slot="${esc(sid)}" title="Hapus">✕</button>` : ''}
                  </div>
                  <div class="slot-body">
                    <input class="input" style="min-height:34px;padding:5px 7px;font-size:12px" data-cplbl="${idx}" value="${esc(lbl)}" />
                    <button type="button" class="btn btn-soft btn-sm btn-block" data-pick="${esc(sid)}" data-pick-lbl="${esc(lbl)}">${entry ? 'Ganti Foto' : 'Ambil Foto'}</button>
                  </div>
                </div>`;
            }).join('')}
          </div>
        `}
      </div>`;

    bindBackAndSync('dashboard', true, { resetScope: 'custom', customProgramId: cp.id });
    bindAdminReviewBanner('custom', cp.id);

    rootEl.querySelector('#cp-exp').onclick = () => openCustomFreeExportFlow(cp);
    const cpSend = rootEl.querySelector('#cp-send');
    if (cpSend) {
      cpSend.onclick = () => global.SiteSend.showSendReportToAdminDialog({
        modalRoot, client, programType: 'custom', customProgramId: cp.id, onDone: () => render(), onToast: showToast,
      });
    }
    rootEl.querySelector('#cp-import-xlsx').onclick = () => {
      xlsxImportInput.value = '';
      xlsxImportInput.onchange = async () => {
        const f = xlsxImportInput.files && xlsxImportInput.files[0];
        if (!f) return;
        try {
          const bytes = new Uint8Array(await f.arrayBuffer());
          const res = await global.SiteZip.parseCustomExcelTemplateBytes(bytes, f.name);
          cp.customData = res.customData;
          if (res.suggestedInstitution && !cp.institution) cp.institution = res.suggestedInstitution;
          if (res.suggestedSubtitle && !cp.subtitle) cp.subtitle = res.suggestedSubtitle;
          scheduleCloudAutoSave({ commitUndo: true });
          render();
          showToast(`Struktur Excel "${f.name}" berhasil diimpor (${res.customData.columns.length} kolom, ${res.customData.rows.length} baris)!`);
        } catch (err) {
          showToast(`Gagal mengimpor Excel: ${err && err.message ? err.message : err}`, 'err');
        }
      };
      xlsxImportInput.click();
    };

    rootEl.querySelector('#cp-nm').onchange = (e) => { cp.name = e.target.value.trim() || cp.name; scheduleCloudAutoSave({ commitUndo: true }); };
    rootEl.querySelector('#cp-wk').onchange = (e) => { d.weekNumber = Math.max(1, Number(e.target.value || 1)); scheduleCloudAutoSave({ commitUndo: true }); };
    rootEl.querySelector('#cp-ins').onchange = (e) => { cp.institution = e.target.value; scheduleCloudAutoSave({ commitUndo: true }); };
    rootEl.querySelector('#cp-subt').onchange = (e) => { cp.subtitle = e.target.value; scheduleCloudAutoSave({ commitUndo: true }); };
    rootEl.querySelector('#cp-leader').onchange = (e) => { d.leaderName = e.target.value; scheduleCloudAutoSave({ commitUndo: true }); };
    rootEl.querySelector('#cp-sup').onchange = (e) => { d.supervisorName = e.target.value; scheduleCloudAutoSave({ commitUndo: true }); };
    rootEl.querySelector('#cp-notes').onchange = (e) => { d.notes = e.target.value; scheduleCloudAutoSave({ commitUndo: true }); };
    rootEl.querySelectorAll('[data-ctab]').forEach((b) => { b.onclick = () => { state.customTab = b.getAttribute('data-ctab'); render(); }; });

    if (state.customTab === 'table') {
      rootEl.querySelector('#cp-add-row').onclick = () => { d.rows.push(Array(d.columns.length).fill('')); scheduleCloudAutoSave({ commitUndo: true }); render(); };
      rootEl.querySelector('#cp-add-col').onclick = () => {
        const nm = prompt('Nama kolom baru:');
        if (!nm || !nm.trim()) return;
        d.columns.push(nm.trim());
        for (const r of d.rows) r.push('');
        scheduleCloudAutoSave({ commitUndo: true }); render();
      };
      rootEl.querySelector('#cp-reset-btn').onclick = () => global.SiteSend.openResetTemplateModal({
        modalRoot, client, scope: 'custom', customProgramId: cp.id,
        onDone: () => { scheduleCloudAutoSave(); render(); showToast('Program custom direset.', 'warn', { actionLabel: 'UNDO', onAction: doUndoWithFeedback }); },
      });
      rootEl.querySelectorAll('[data-ccol]').forEach((i) => { i.onchange = () => { d.columns[Number(i.getAttribute('data-ccol'))] = i.value; scheduleCloudAutoSave({ commitUndo: true }); }; });
      rootEl.querySelectorAll('[data-cdelcol]').forEach((b) => {
        b.onclick = () => {
          const ci = Number(b.getAttribute('data-cdelcol'));
          if (d.columns.length <= 1 || !confirm(`Hapus kolom "${d.columns[ci]}"?`)) return;
          d.columns.splice(ci, 1);
          for (const r of d.rows) { if (Array.isArray(r)) r.splice(ci, 1); }
          scheduleCloudAutoSave({ commitUndo: true }); render();
        };
      });
      rootEl.querySelectorAll('[data-ccell]').forEach((i) => {
        i.onchange = () => {
          const [ri, ci] = i.getAttribute('data-ccell').split(':').map(Number);
          d.rows[ri] = d.rows[ri] || Array(d.columns.length).fill('');
          d.rows[ri][ci] = i.value;
          scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 });
        };
      });
      rootEl.querySelectorAll('[data-cdelrow]').forEach((b) => { b.onclick = () => { d.rows.splice(Number(b.getAttribute('data-cdelrow')), 1); scheduleCloudAutoSave({ commitUndo: true }); render(); }; });
    } else {
      rootEl.querySelector('#cp-add-photo').onclick = () => {
        d.photoLabels.push(`Dokumentasi ${d.photoLabels.length + 1}`);
        scheduleCloudAutoSave({ commitUndo: true }); render();
      };
      rootEl.querySelectorAll('[data-cplbl]').forEach((i) => { i.onchange = () => { d.photoLabels[Number(i.getAttribute('data-cplbl'))] = i.value; scheduleCloudAutoSave({ commitUndo: true, coalesceMs: 1200 }); }; });
      rootEl.querySelectorAll('[data-qdel-slot]').forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          const sid = b.getAttribute('data-qdel-slot');
          if (!confirm('Hapus foto ini?')) return;
          d.photoMeta = d.photoMeta || {};
          deleteSinglePhotoWithUndo({ scope, slotId: sid, targetMetaMap: d.photoMeta, label: sid, onChanged: render });
        };
      });
      rootEl.querySelectorAll('[data-open-thumb]').forEach((el) => {
        el.onclick = () => {
          const sid = el.getAttribute('data-open-thumb');
          const lbl = el.getAttribute('data-open-lbl') || sid;
          d.photoMeta = d.photoMeta || {};
          if (!openSlotFullscreenWithHd({ scope, slotId: sid, title: lbl, targetMetaMap: d.photoMeta, onChanged: render })) {
            openPhotoActionModal({ scope, slotId: sid, aspect: 1.5, label: lbl, projectTitle: cp.name, targetMetaMap: d.photoMeta, onChanged: render });
          }
        };
      });
      rootEl.querySelectorAll('[data-pick]').forEach((el) => {
        el.onclick = () => {
          const sid = el.getAttribute('data-pick');
          const lbl = el.getAttribute('data-pick-lbl') || sid;
          d.photoMeta = d.photoMeta || {};
          openPhotoActionModal({ scope, slotId: sid, aspect: 1.5, label: lbl, projectTitle: cp.name, targetMetaMap: d.photoMeta, onChanged: render });
        };
      });
    }
  }

  function bindBannerDismiss() {
    const btn = rootEl.querySelector('#dismiss-banner-btn');
    if (btn) btn.onclick = () => { state.bannerDismissed = true; render(); };
  }

  function bindTopSync() {
    const btn = rootEl.querySelector('#top-sync-btn');
    if (!btn) return;
    btn.onclick = async () => {
      if (client.activeEditingSubmission) {
        showToast('Gunakan tombol "Simpan Revisi ke Cloud" di banner Mode Periksa Admin.', 'warn');
        return;
      }
      showBlockingBusy('Menyinkronkan ke Cloud...', 'Mengunggah perubahan ke Firebase & Google Drive...');
      try {
        await client.pushWorkspaceToCloud({ uploadPendingDrive: true, onStatus: updateBlockingBusy });
        closeModal();
        showToast('Tersinkron ke Firebase & Google Drive!');
      } catch (e) {
        closeModal();
        showToast(String(e && e.message ? e.message : e), 'err');
      }
    };
  }

  function bindBackAndSync(backTarget, withHistory = false, { resetScope = null, customProgramId = null } = {}) {
    const backBtn = rootEl.querySelector('#nav-back-btn');
    if (backBtn) {
      backBtn.onclick = () => {
        if (client.activeEditingSubmission) {
          client.exitAdminReviewMode();
          state.activeCustomId = null;
          state.view = 'admin';
          render();
          return;
        }
        state.activeCustomId = null;
        state.view = backTarget;
        render();
      };
    }
    if (withHistory) {
      const uBtn = rootEl.querySelector('#btn-undo');
      const rBtn = rootEl.querySelector('#btn-redo');
      if (uBtn) uBtn.onclick = doUndoWithFeedback;
      if (rBtn) rBtn.onclick = doRedoWithFeedback;
    }
    const rstBtn = rootEl.querySelector('#btn-top-reset');
    if (rstBtn && resetScope) {
      rstBtn.onclick = () => global.SiteSend.openResetTemplateModal({
        modalRoot, client, scope: resetScope, customProgramId,
        onDone: () => { scheduleCloudAutoSave(); render(); showToast('Template direset ke setelan awal.', 'warn', { actionLabel: 'UNDO', onAction: doUndoWithFeedback }); },
      });
    }
    bindTopSync();
  }

  /** Buka Mode Periksa Admin dari Admin Dashboard (D3) */
  async function openAdminReviewFlow(sub) {
    showBlockingBusy('Membuka Mode Periksa Admin...', 'Memuat data & mengunduh foto HD dari Google Drive...');
    try {
      await client.beginAdminReviewMode(sub, { onProgress: updateBlockingBusy });
      closeModal();
      const pt = String(sub.programType || 'revitalisasi').toLowerCase();
      if (pt === 'dok_harian') {
        state.activeCustomId = null;
        state.view = 'daily_doc';
      } else if (pt === '0_50_100') {
        state.activeCustomId = null;
        state.view = 'p050100';
      } else if (pt === 'rehabilitasi') {
        state.activeCustomId = null;
        state.view = 'rehab';
        if (String(sub.id || '').includes('progres_0_50_100')) state.rehabTab = 'progres';
      } else if (pt === 'custom') {
        const cpId = (sub.payloadJson && sub.payloadJson.id) || sub.id;
        state.activeCustomId = cpId;
        const cp = getActiveCustomProgram();
        if (cp && cp.templateType === 'revitalisasi') state.view = 'revit';
        else if (cp && cp.templateType === 'rehabilitasi') state.view = 'rehab';
        else state.view = 'custom';
      } else {
        state.activeCustomId = null;
        state.view = 'revit';
        const m = /_H([1-7])$/i.exec(String(sub.id || ''));
        if (m) state.revitDayIdx = Number(m[1]) - 1;
      }
      render();
      showToast(`Mode Periksa Admin aktif untuk "${sub.title}".`);
    } catch (err) {
      closeModal();
      showToast(`Gagal membuka Mode Periksa: ${err && err.message ? err.message : err}`, 'err');
    }
  }

  /** Persistent Bottom Navigation Bar untuk 4 Program Utama + Beranda (PRD G5) */
  function renderBottomNavbar() {
    if (!bottomNavRoot) return;
    const shouldHide = !client.currentUser
      || state.view === 'login'
      || state.view === 'admin'
      || Boolean(client.activeEditingSubmission);
    if (shouldHide) {
      bottomNavRoot.classList.add('hidden');
      bottomNavRoot.innerHTML = '';
      document.body.classList.remove('has-bottom-nav');
      return;
    }

    const items = [
      { id: 'dashboard', label: 'Beranda', title: 'Beranda', icon: 'home', accent: '#0F4C97', bg: 'rgba(15, 76, 151, 0.12)' },
      client.isAllowed('revitalisasi') && { id: 'revit', label: 'Revitalisasi', title: 'Revitalisasi', icon: 'school', accent: '#1565C0', bg: 'rgba(21, 101, 192, 0.13)' },
      client.isAllowed('rehabilitasi') && { id: 'rehab', label: 'Rehabilitasi', title: 'Rehabilitasi', icon: 'construction', accent: '#00796B', bg: 'rgba(0, 121, 107, 0.13)' },
      client.isAllowed('0_50_100') && { id: 'p050100', label: '0 50 100%', title: 'Dokumentasi 0% 50% 100%', icon: 'chart', accent: '#D84315', bg: 'rgba(216, 67, 21, 0.12)' },
      client.isAllowed('dok_harian') && { id: 'daily_doc', label: 'Kegiatan', title: 'Dokumentasi Kegiatan', icon: 'camera', accent: '#0F4C97', bg: 'rgba(15, 76, 151, 0.12)' },
    ].filter(Boolean);

    bottomNavRoot.innerHTML = items.map((it) => {
      const isActive = !state.activeCustomId && state.view === it.id;
      return `
        <button type="button"
          class="bottom-nav-btn ${isActive ? 'active' : ''}"
          data-bnav="${esc(it.id)}"
          title="${esc(it.title)}"
          aria-label="${esc(it.title)}"
          aria-current="${isActive ? 'page' : 'false'}"
          style="--bnav-accent:${it.accent};--bnav-bg:${it.bg}">
          <span class="bottom-nav-ico">${ico(it.icon, 20)}</span>
          <span class="bottom-nav-lbl">${esc(it.label)}</span>
        </button>`;
    }).join('');

    bottomNavRoot.classList.remove('hidden');
    document.body.classList.add('has-bottom-nav');

    bottomNavRoot.querySelectorAll('[data-bnav]').forEach((btn) => {
      btn.onclick = () => {
        const target = btn.getAttribute('data-bnav');
        if (!target) return;
        if (state.view === target && !state.activeCustomId) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }
        state.activeCustomId = null;
        state.view = target;
        render();
        kickBackgroundHdHydration();
        window.scrollTo({ top: 0, behavior: 'auto' });
      };
    });
  }

  function render() {
    if (!client.currentUser) {
      global.SiteAdmin && global.SiteAdmin.stopPolling && global.SiteAdmin.stopPolling();
      state.view = 'login';
      renderLoginView();
      renderBottomNavbar();
      return;
    }
    if (state.view === 'admin') {
      global.SiteAdmin.renderAdminDashboard({
        rootEl,
        modalRoot,
        client,
        render,
        onOpenReview: openAdminReviewFlow,
        onSwitchToUserMode: () => { state.view = 'dashboard'; render(); },
        onLogout: async () => {
          clearTimeout(state.syncDebounceTimer);
          await client.logout();
          global.SiteAdmin.resetCache();
          state.activeCustomId = null;
          state.view = 'login';
          render();
        },
        onToast: showToast,
      });
      renderBottomNavbar();
      return;
    }
    global.SiteAdmin && global.SiteAdmin.stopPolling && global.SiteAdmin.stopPolling();
    if (state.view === 'revit') renderRevitalisasiView();
    else if (state.view === 'rehab') renderRehabView();
    else if (state.view === 'daily_doc') renderDailyDocView();
    else if (state.view === 'p050100') renderP050100View();
    else if (state.view === 'custom') renderCustomView();
    else renderDashboardView();
    renderBottomNavbar();
  }

  async function bootstrap() {
    try {
      await client.init();
      client.onSessionKicked((msg) => {
        clearTimeout(state.syncDebounceTimer);
        global.SiteAdmin && global.SiteAdmin.stopPolling && global.SiteAdmin.stopPolling();
        state.activeCustomId = null;
        state.view = 'login';
        render();
        showAlertModal('Akun Dipakai di Perangkat Lain', msg, 'phone');
      });
      client.onAccountEvent((ev) => {
        if (ev && ev.message) showToast(ev.message, ev.type === 'deactivated' ? 'err' : 'warn');
        render();
      });

      if (client.currentUser) {
        state.view = client.isAdmin(client.currentUser) ? 'admin' : 'dashboard';
        render();
        if (!client.isAdmin(client.currentUser)) {
          client.checkActiveSessionNow().then((ok) => {
            if (ok && client.currentUser) {
              client.syncFromCloud({ downloadMissingDrive: false }).then(() => { render(); kickBackgroundHdHydration(); }).catch(() => { kickBackgroundHdHydration(); });
            }
          });
        }
      } else {
        const kicked = await client.consumeKickedMessage();
        render();
        if (kicked) showAlertModal('Akun Dipakai di Perangkat Lain', kicked, 'phone');
      }

      window.addEventListener('pagehide', () => {
        client.saveUserWorkspaceToIdb().catch(() => {});
      });

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          client.saveUserWorkspaceToIdb();
          if (client.currentUser && !client.isAdmin(client.currentUser) && !client.activeEditingSubmission && navigator.onLine) {
            client.pushWorkspaceToCloud({ uploadPendingDrive: false }).catch(() => {});
          }
        } else if (document.visibilityState === 'visible' && client.currentUser && !client.isAdmin(client.currentUser) && !client.activeEditingSubmission) {
          client.checkActiveSessionNow().then((ok) => {
            if (ok && client.currentUser) {
              client.syncFromCloud({ downloadMissingDrive: false }).then(() => { render(); kickBackgroundHdHydration(); }).catch(() => { kickBackgroundHdHydration(); });
            }
          });
        }
      });
    } catch (err) {
      rootEl.innerHTML = `
        <div class="topbar"><div class="topbar-title-wrap"><div class="topbar-title">SiteReport Pro</div></div></div>
        <div class="content"><div class="alert-box alert-err">Terjadi error saat memuat aplikasi: ${esc(err && err.message ? err.message : err)}</div></div>`;
    }
  }

  const readyPromise = bootstrap();
  // Ekspor hook debug/test read-only untuk verifikasi otomatis
  global.SiteApp = { client, state, render, showToast, openPhotoActionModal, kickBackgroundHdHydration, ready: readyPromise };

  window.addEventListener('error', (ev) => {
    if (rootEl && rootEl.textContent.includes('Memuat SiteReport Pro')) {
      rootEl.innerHTML = `<div class="content"><div class="alert-box alert-err">JS Error: ${esc(ev.message || 'Unknown error')}</div></div>`;
    }
  });
})(window);
