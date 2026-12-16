/* UI Controller PWA Laporan Harian — Kesetaraan Fitur Penuh dengan APK Android v1.0.11+14 */
(function (global) {
  'use strict';

  const {
    SiteApiClient,
    HARI_NAMA,
    CUACA_NAMA,
    REHAB_PHOTO_PRESETS,
    clone,
    dateKeyLocal,
    mondayOf,
    addDays,
    toLocalIsoString,
    formatDisplayDateId,
    photoManifestKey,
    defaultRevitalisasiProject,
    defaultRehabProject,
    defaultDailyDocProject,
    defaultDailyDocPage,
    defaultP050100Project,
    defaultP050Page,
  } = global.SiteApi;

  const {
    getCurrentGpsPosition,
    reverseGeocodeAddress,
    encodeProcessedSlotPhoto,
  } = global.SitePhoto;

  const client = new SiteApiClient();
  const rootEl = document.getElementById('app');
  const modalRoot = document.getElementById('modal-root');
  const cameraInput = document.getElementById('camera-file-input');
  const galleryInput = document.getElementById('gallery-file-input');
  const backupInput = document.getElementById('backup-file-input');

  const state = {
    view: 'login', // 'login' | 'admin' | 'dashboard' | 'revit' | 'rehab' | 'daily_doc' | 'p050100' | 'custom'
    busyMsg: '',
    toast: null,
    loginError: '',
    bannerDismissed: false,
    revitDayIdx: currentDayIndexMonSun(),
    revitTab: 'foto', // 'foto' | 'data' | 'settings'
    rehabTab: 'harian', // 'harian' | 'progres' | 'bobot' | 'spk'
    rehabDayIdx: currentDayIndexMonSun(),
    rehabStageIdx: 0,
    dailyPageIdx: 0,
    p050PageIdx: 0,
    activeCustomId: null,
    customTab: 'table', // 'table' | 'foto'
    syncDebounceTimer: null,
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

  function showToast(text, type = 'ok') {
    state.toast = { text, type };
    render();
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      state.toast = null;
      render();
    }, 4500);
  }

  function showAlertModal(title, bodyText, iconEmoji = '⚠️') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="row">
            <span style="font-size:26px">${iconEmoji}</span>
            <h3 style="margin:0;font-size:17px">${esc(title)}</h3>
          </div>
          <div style="white-space:pre-line;font-size:14px">${esc(bodyText)}</div>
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

  function scheduleCloudAutoSave({ checkpoint = false } = {}) {
    if (checkpoint) client.recordUndoCheckpoint();
    client.saveUserWorkspaceToIdb();
    clearTimeout(state.syncDebounceTimer);
    state.syncDebounceTimer = setTimeout(() => {
      if (client.currentUser && navigator.onLine) {
        client.pushWorkspaceToCloud({ uploadPendingDrive: true }).catch(() => {});
      }
    }, 900);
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

  function activeRevitSlotsForDay(dayIdx) {
    const rev = client.workspace.revitalisasi;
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

  function revitDaySummary(dayIdx) {
    const rev = client.workspace.revitalisasi;
    const d = rev.days[dayIdx] || {};
    const slots = activeRevitSlotsForDay(dayIdx);
    const foto = slots.filter((s) => getPhotoEntry('revit', s.id)).length;
    const actCount = (d.acts || []).filter((a) => (a.text || '').trim()).length;
    const workerCount = (d.workers || []).reduce((sum, w) => sum + Number(w.count || 0), 0);
    const warnings = [];
    if (actCount === 0) warnings.push('belum ada kegiatan');
    if (workerCount === 0) warnings.push('jumlah pekerja nol');
    if (slots.length > 0 && foto < slots.length) warnings.push(`foto belum penuh (${foto}/${slots.length})`);
    return { foto, slotTotal: slots.length, actCount, workerCount, warnings };
  }

  function countPhotosInScope(scope, prefix = '') {
    return Object.values(client.workspace.photos).filter((p) => {
      if (!p || p.deleted || p.scope !== scope) return false;
      if (p.slotId === 'ttd_ketua' || p.slotId === 'ttd_pengawas') return false;
      if (prefix && !p.slotId.toLowerCase().startsWith(prefix.toLowerCase())) return false;
      return Boolean(p.hdDataUrl || p.thumbBase64 || p.driveId);
    }).length;
  }

  async function saveCapturedPhotoResult({ scope, slotId, targetMetaMap, onDone, withGps, out, gps, address, captureTime }) {
    const fileName = `${slotId}.jpg`;
    const mKey = photoManifestKey(scope, fileName);
    const ts = captureTime instanceof Date ? captureTime : new Date();

    client.recordUndoCheckpoint();
    client.workspace.photos[mKey] = {
      scope,
      fileName,
      slotId,
      hdDataUrl: out.hdDataUrl,
      thumbBase64: out.thumbBase64,
      driveId: '',
      fp: `${out.byteLength}_${Date.now()}`,
      updatedAt: toLocalIsoString(ts),
      deleted: false,
    };

    if (targetMetaMap) {
      targetMetaMap[slotId] = {
        hasGps: Boolean(withGps && gps),
        ...(gps ? { lat: gps.lat, lng: gps.lng, accuracy: gps.accuracy } : {}),
        ...(address ? { address } : {}),
        time: toLocalIsoString(ts),
      };
    }

    await client.saveUserWorkspaceToIdb();
    state.busyMsg = '';
    if (onDone) onDone();
    showToast('Foto tersimpan! Menyinkronkan ke Cloud...');
    scheduleCloudAutoSave();
  }

  async function pickAndSavePhoto({ scope, slotId, aspect = 16 / 9, initialRotation = 0, label, projectTitle, targetMetaMap, onDone, withGps }) {
    const input = withGps ? cameraInput : galleryInput;
    input.value = '';
    input.onchange = async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      state.busyMsg = 'Membuka pratinjau rotasi & GPS Map Camera...';
      render();
      try {
        const { img } = await global.SitePhoto.loadImageFromFile(file);
        state.busyMsg = '';
        render();
        if (global.SiteCamera && global.SiteCamera.openPhotoReviewModal) {
          global.SiteCamera.openPhotoReviewModal({
            modalRoot,
            sourceCanvasOrImg: img,
            slotLabel: label,
            projectTitle,
            withGps,
            initialAspect: 16 / 9,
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
        const wm = withGps ? {
          projectTitle,
          fallbackArea: projectTitle,
          slotLabel: label,
          lat: gps ? gps.lat : null,
          lng: gps ? gps.lng : null,
          accuracy: gps ? gps.accuracy : null,
          address: addr,
          time: captureTime,
          note: 'Captured by GPS Map Camera',
        } : null;
        const out = await encodeProcessedSlotPhoto(file, aspect || 16 / 9, { withGps, wm, rotationDeg: initialRotation });
        await saveCapturedPhotoResult({ scope, slotId, targetMetaMap, onDone, withGps, out, gps, address: addr, captureTime });
      } catch (e) {
        state.busyMsg = '';
        render();
        showAlertModal('Gagal Memproses Foto', String(e && e.message ? e.message : e));
      }
    };
    input.click();
  }

  function openPhotoActionModal({ scope, slotId, aspect = 16 / 9, label, projectTitle, targetMetaMap, allowGallery = true, onChanged }) {
    const entry = getPhotoEntry(scope, slotId);
    const src = photoSrc(entry);
    const meta = targetMetaMap && targetMetaMap[slotId];

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="row-between">
            <strong style="font-size:15px">${esc(label || slotId)}</strong>
            <button id="m-x" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          ${src ? `<img class="modal-preview-img" src="${src}" alt="Preview" />` : `<div class="muted">Belum ada foto pada slot ini.</div>`}
          ${meta && meta.hasGps ? `<div class="muted">📍 GPS: ${Number(meta.lat).toFixed(5)}, ${Number(meta.lng).toFixed(5)} ${meta.address ? `• ${esc(meta.address)}` : ''}</div>` : ''}
          <div class="stack">
            <button id="m-gps-live" class="btn btn-primary btn-block">📷 Kamera GPS 16:9 (Bisa Rotasi Layar)</button>
            <button id="m-gps-native" class="btn btn-soft btn-block">📸 Kamera Bawaan iPhone + Stampel GPS</button>
            ${allowGallery ? `<button id="m-gal" class="btn btn-outline btn-block">🖼️ Ambil dari Galeri (Tanpa GPS • Bisa Putar)</button>` : `<div class="muted">Pemilihan galeri dinonaktifkan di Pengaturan Proyek (wajib Kamera GPS).</div>`}
            ${entry && src ? `<a href="${src}" download="${esc(slotId)}.jpg" class="btn btn-soft btn-block" style="text-decoration:none">💾 Simpan Foto Ini ke HP</a>` : ''}
            ${entry && entry.driveId && !entry.hdDataUrl ? `<button id="m-hd" class="btn btn-outline btn-block">☁️ Muat Resolusi HD dari Drive</button>` : ''}
            ${entry ? `<button id="m-del" class="btn btn-danger btn-block">🗑️ Hapus Foto Ini</button>` : ''}
          </div>
        </div>
      </div>`;

    modalRoot.querySelector('#m-x').onclick = closeModal;
    modalRoot.querySelector('#m-gps-live').onclick = () => {
      closeModal();
      if (global.SiteCamera && global.SiteCamera.openLiveCamera) {
        global.SiteCamera.openLiveCamera({
          modalRoot,
          slotLabel: label,
          projectTitle,
          withGps: true,
          initialAspect: 16 / 9,
          onCaptured: async ({ out, gps, address, captureTime }) => {
            await saveCapturedPhotoResult({
              scope, slotId, targetMetaMap, onDone: onChanged, withGps: true, out, gps, address, captureTime,
            });
          },
          onFallbackFile: ({ aspect: fbAspect, rotationDeg: fbRot } = {}) => {
            pickAndSavePhoto({
              scope,
              slotId,
              aspect: fbAspect || 16 / 9,
              initialRotation: fbRot || 0,
              label,
              projectTitle,
              targetMetaMap,
              onDone: onChanged,
              withGps: true,
            });
          },
        });
      } else {
        pickAndSavePhoto({ scope, slotId, aspect: 16 / 9, label, projectTitle, targetMetaMap, onDone: onChanged, withGps: true });
      }
    };
    modalRoot.querySelector('#m-gps-native').onclick = () => {
      closeModal();
      pickAndSavePhoto({ scope, slotId, aspect: 16 / 9, label, projectTitle, targetMetaMap, onDone: onChanged, withGps: true });
    };
    const galBtn = modalRoot.querySelector('#m-gal');
    if (galBtn) {
      galBtn.onclick = () => {
        closeModal();
        pickAndSavePhoto({ scope, slotId, aspect: 16 / 9, label, projectTitle, targetMetaMap, onDone: onChanged, withGps: false });
      };
    }
    const hdBtn = modalRoot.querySelector('#m-hd');
    if (hdBtn) {
      hdBtn.onclick = async () => {
        hdBtn.disabled = true;
        hdBtn.textContent = 'Mengunduh HD...';
        const hd = await client.downloadPhotoFromDrive(entry.driveId);
        if (hd) {
          entry.hdDataUrl = hd;
          await client.saveUserWorkspaceToIdb();
          openPhotoActionModal({ scope, slotId, aspect, label, projectTitle, targetMetaMap, allowGallery, onChanged });
        } else {
          showToast('Gagal mengunduh HD dari Google Drive.', 'err');
        }
      };
    }
    const delBtn = modalRoot.querySelector('#m-del');
    if (delBtn) {
      delBtn.onclick = async () => {
        client.recordUndoCheckpoint();
        const mKey = photoManifestKey(scope, `${slotId}.jpg`);
        client.workspace.photos[mKey] = { scope, fileName: `${slotId}.jpg`, slotId, deleted: true, updatedAt: toLocalIsoString() };
        if (targetMetaMap) delete targetMetaMap[slotId];
        await client.saveUserWorkspaceToIdb();
        closeModal();
        if (onChanged) onChanged();
        showToast('Foto dihapus & disinkronkan.');
        scheduleCloudAutoSave();
      };
    }
  }

  function openRegisterModal() {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="row-between">
            <h3 style="margin:0;font-size:17px">Daftar Akun Baru</h3>
            <button id="reg-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="field"><label>Nama Lengkap</label><input id="reg-name" class="input" placeholder="Misal: Budi Santoso" /></div>
          <div class="field"><label>Username (tanpa spasi)</label><input id="reg-user" class="input" autocapitalize="none" autocorrect="off" placeholder="budi" /></div>
          <div class="field"><label>Kata Sandi</label><input id="reg-pass" type="password" class="input" placeholder="Minimal 3 karakter" /></div>
          <div id="reg-err" class="alert-box alert-err hidden"></div>
          <button id="reg-submit" class="btn btn-primary btn-block">Kirim Pendaftaran (Menunggu ACC)</button>
        </div>
      </div>`;
    modalRoot.querySelector('#reg-close').onclick = closeModal;
    modalRoot.querySelector('#reg-submit').onclick = async () => {
      const displayName = modalRoot.querySelector('#reg-name').value.trim();
      const username = modalRoot.querySelector('#reg-user').value.trim();
      const password = modalRoot.querySelector('#reg-pass').value;
      const errBox = modalRoot.querySelector('#reg-err');
      errBox.classList.add('hidden');
      try {
        await client.register({ displayName, username, password });
        closeModal();
        showAlertModal('Pendaftaran Berhasil', `Akun @${username} sudah dikirim ke Firebase. Silakan minta Superadmin menyetujui (ACC) sebelum login.`, '✅');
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
          <strong>📲 Pasang di Layar Utama iPhone</strong>
          <button id="dismiss-banner-btn" class="btn btn-soft btn-sm">Tutup</button>
        </div>
        <div>Di Safari iPhone: ketuk ikon <strong>Bagikan (Share ⬆️)</strong> lalu pilih <strong>Add to Home Screen / Tambah ke Layar Utama</strong> agar permanen tanpa expired.</div>
      </div>`;
  }

  function renderTopbar(title, subtitle, { backTo = null, showSync = false, showHistory = false } = {}) {
    return `
      <div class="topbar">
        ${backTo ? `<button class="icon-btn" id="nav-back-btn" title="Kembali">←</button>` : ''}
        <div class="topbar-title-wrap">
          <div class="topbar-title">${esc(title)}</div>
          <div class="topbar-sub">${esc(subtitle)}</div>
        </div>
        ${showHistory ? `
          <button class="icon-btn" id="btn-undo" title="Undo" ${client.canUndo ? '' : 'disabled'}>↶</button>
          <button class="icon-btn" id="btn-redo" title="Redo" ${client.canRedo ? '' : 'disabled'}>↷</button>
        ` : ''}
        ${showSync ? `<button class="icon-btn" id="top-sync-btn" title="Sinkron Cloud">☁️</button>` : ''}
      </div>`;
  }

  function renderToastAndBusyHtml() {
    let html = '';
    if (state.busyMsg) {
      html += `<div class="card row" style="border-color:var(--primary)"><span class="spinner spinner-dark"></span><strong>${esc(state.busyMsg)}</strong></div>`;
    }
    if (state.toast) {
      const cls = state.toast.type === 'err' ? 'alert-err' : (state.toast.type === 'warn' ? 'alert-warn' : 'alert-ok');
      html += `<div class="alert-box ${cls}">${esc(state.toast.text)}</div>`;
    }
    return html;
  }

  function renderPeriodSwitcherHtml(moduleType, labelText) {
    const list = client.listSavedPeriods(moduleType);
    return `
      <div class="stack" style="gap:6px">
        <div class="muted" style="font-size:12px"><strong>📅 ${esc(labelText)}</strong> (${list.length} periode tersimpan — arsip otomatis saat pindah tanggal):</div>
        <div class="period-strip">
          ${list.map((p) => `
            <button class="period-pill ${p.isCurrent ? 'active' : ''}" data-period-key="${esc(p.key)}" data-period-week="${p.week}">
              ${moduleType === 'revit' || moduleType === 'rehab' ? `M${p.week} (${p.key})` : p.key} • ${p.photoCount}📷
            </button>`).join('')}
        </div>
      </div>`;
  }

  function renderLoginView() {
    rootEl.innerHTML = `
      ${renderTopbar('SiteReport Pro (iPhone PWA)', 'Laporan Harian Proyek — Fitur Lengkap')}
      <div class="content">
        ${renderInstallBannerHtml()}
        ${renderToastAndBusyHtml()}
        <div class="card hero-card stack">
          <div style="font-size:20px;font-weight:800">Masuk Akun Pelaksana / Admin</div>
          <div class="muted">Tersinkron penuh dengan Firebase, Google Drive &amp; APK Android v1.0.11+14 (1 Akun = 1 HP Aktif).</div>
        </div>
        <div class="card stack">
          <form id="login-form" class="stack">
            <div class="field">
              <label>Nama Pengguna</label>
              <input id="login-username" class="input" autocomplete="username" autocapitalize="none" autocorrect="off" placeholder="Masukkan username..." required />
            </div>
            <div class="field">
              <label>Kata Sandi</label>
              <input id="login-password" type="password" class="input" autocomplete="current-password" placeholder="Masukkan kata sandi..." required />
            </div>
            ${state.loginError ? `<div class="alert-box alert-err">${esc(state.loginError)}</div>` : ''}
            <button type="submit" class="btn btn-primary btn-block" ${state.busyMsg ? 'disabled' : ''}>Masuk &amp; Tarik Data Cloud</button>
          </form>
          <div class="row">
            <button id="open-reg-btn" type="button" class="btn btn-outline" style="flex:1">Daftar Akun Baru</button>
            <button id="open-srv-login" type="button" class="btn btn-soft">⚙️ Server</button>
          </div>
        </div>
      </div>`;

    bindBannerDismiss();
    rootEl.querySelector('#open-reg-btn').onclick = openRegisterModal;
    rootEl.querySelector('#open-srv-login').onclick = () => global.SiteModals.openServerSettingsModal({ modalRoot, client, onSaved: render, onToast: showToast });
    rootEl.querySelector('#login-form').onsubmit = async (ev) => {
      ev.preventDefault();
      const u = rootEl.querySelector('#login-username').value.trim();
      const p = rootEl.querySelector('#login-password').value;
      state.loginError = '';
      state.busyMsg = 'Memverifikasi akun & menyinkronkan data Cloud...';
      render();
      try {
        const loggedIn = await client.login(u, p);
        state.busyMsg = '';
        state.view = client.isAdmin(loggedIn) ? 'admin' : 'dashboard';
        render();
        showToast(`Selamat datang, ${loggedIn.displayName || loggedIn.username}!`);
      } catch (e) {
        state.busyMsg = '';
        state.loginError = String(e && e.message ? e.message : e);
        render();
      }
    };
  }

  function renderDashboardView() {
    const u = client.currentUser;
    const rev = client.workspace.revitalisasi;
    const reh = client.workspace.rehabilitasi;
    const dd = client.workspace.dailyDoc;
    const p0 = client.workspace.progress050100;
    const customs = (client.workspace.extras && client.workspace.extras.customPrograms) || [];

    const avatarHtml = u.avatarType === 'custom' && u.avatarBase64
      ? `<img src="data:image/jpeg;base64,${u.avatarBase64}" alt="Avatar" />`
      : (u.avatarType === 'female' ? '👩🏻‍🔧' : '👨🏻‍🔧');

    const todaySum = revitDaySummary(currentDayIndexMonSun());

    rootEl.innerHTML = `
      ${renderTopbar(u.displayName || u.username, `@${u.username} • ${client.deviceName}`, { showSync: true })}
      <div class="content">
        ${renderInstallBannerHtml()}
        ${renderToastAndBusyHtml()}
        <div class="card hero-card stack">
          <div class="row">
            <div id="open-profile-btn" class="avatar-circle" title="Ubah Profil & Avatar">${avatarHtml}</div>
            <div style="flex:1;min-width:0">
              <div style="font-size:17px;font-weight:800">${esc(rev.school || u.displayName)}</div>
              <div class="muted">${esc(client.deviceName)} • Ketuk foto untuk profil/avatar</div>
            </div>
            ${client.isAdmin(u) ? `<button id="back-to-admin" class="btn btn-amber btn-sm">Panel Admin</button>` : ''}
          </div>
          <div class="row-wrap">
            <button id="btn-pull-cloud" class="btn btn-ghost-white btn-sm">⬇️ Tarik Cloud</button>
            <button id="btn-push-cloud" class="btn btn-success btn-sm">☁️ Simpan Cloud</button>
            <button id="btn-restore-cloud" class="btn btn-ghost-white btn-sm">🔄 Pulihkan Data</button>
            <button id="btn-srv-cfg" class="btn btn-ghost-white btn-sm">⚙️ Server</button>
            <button id="btn-logout" class="btn btn-danger btn-sm">Keluar</button>
          </div>
        </div>

        <div class="card row-between" style="background:#FFFBEB;border-color:#FDE68A">
          <div>
            <strong style="font-size:13.5px;color:#92400E">📌 Pengingat Hari Ini (${HARI_NAMA[currentDayIndexMonSun()]})</strong>
            <div class="muted" style="color:#78350F">Revitalisasi: ${todaySum.foto}/${todaySum.slotTotal} foto • ${todaySum.actCount} kegiatan • ${todaySum.workerCount} pekerja</div>
          </div>
          <button class="btn btn-amber btn-sm" data-open="revit">Isi</button>
        </div>

        <div class="program-grid">
          <button class="program-card" data-open="revit">
            <div class="program-icon" style="background:#EBF3FC;color:#0B3C7D">🏫</div>
            <div style="flex:1">
              <div style="font-weight:800;font-size:15px">Revitalisasi</div>
              <div class="muted">Minggu ${rev.minggu} (${formatDisplayDateId(rev.mulai)}) • ${countPhotosInScope('revit')} foto • TTD &amp; ${rev.rooms.length} ruang</div>
            </div>
            <span class="badge badge-info">Buka ›</span>
          </button>

          <button class="program-card" data-open="rehab">
            <div class="program-icon" style="background:#ECFDF5;color:#047857">🏗️</div>
            <div style="flex:1">
              <div style="font-weight:800;font-size:15px">Rehabilitasi, Kurva S &amp; Progres</div>
              <div class="muted">Minggu ${reh.minggu} • ${countPhotosInScope('rehab')} foto • Identitas SPK &amp; 0/50/100%</div>
            </div>
            <span class="badge badge-info">Buka ›</span>
          </button>

          <button class="program-card" data-open="daily_doc">
            <div class="program-icon" style="background:#FEF3C7;color:#B45309">📸</div>
            <div style="flex:1">
              <div style="font-weight:800;font-size:15px">Dokumentasi Harian</div>
              <div class="muted">Tgl: ${formatDisplayDateId(dd.tanggal)} • ${(dd.pages || []).length} hal • ${countPhotosInScope('daily_doc')} foto</div>
            </div>
            <span class="badge badge-info">Buka ›</span>
          </button>

          <button class="program-card" data-open="p050100">
            <div class="program-icon" style="background:#F3E8FF;color:#6D28D9">📊</div>
            <div style="flex:1">
              <div style="font-weight:800;font-size:15px">Dokumentasi 0% 50% 100%</div>
              <div class="muted">Tgl: ${formatDisplayDateId(p0.tanggal)} • ${(p0.pages || []).length} hal • ${countPhotosInScope('p050100')} foto</div>
            </div>
            <span class="badge badge-info">Buka ›</span>
          </button>
        </div>

        <div class="card stack">
          <div class="row-between">
            <strong>🧩 Program Custom (${customs.length})</strong>
            <button id="btn-new-custom" class="btn btn-primary btn-sm">+ Buat Program</button>
          </div>
          ${customs.length ? customs.map((cp) => `
            <div class="list-item">
              <div style="flex:1;cursor:pointer" data-open-cp="${esc(cp.id)}">
                <strong style="font-size:14px">${esc(cp.name)}</strong>
                <div class="muted">${esc(cp.institution || cp.templateType)} • ${countPhotosInScope(`custom/${cp.id}`)} foto</div>
              </div>
              <button class="btn btn-soft btn-sm" data-open-cp="${esc(cp.id)}">Buka</button>
              <button class="btn btn-danger btn-sm" data-del-cp="${esc(cp.id)}">✕</button>
            </div>`).join('') : '<div class="muted">Belum ada program custom. Ketuk "+ Buat Program" untuk format kolom &amp; foto bebas.</div>'}
        </div>
      </div>`;

    bindBannerDismiss();
    bindTopSync();
    rootEl.querySelector('#open-profile-btn').onclick = () => global.SiteModals.openProfileModal({ modalRoot, client, onSaved: render, onToast: showToast });
    rootEl.querySelector('#btn-restore-cloud').onclick = () => global.SiteModals.openRestoreDataModal({ modalRoot, client, onRestored: render, onToast: showToast });
    rootEl.querySelector('#btn-srv-cfg').onclick = () => global.SiteModals.openServerSettingsModal({ modalRoot, client, onSaved: render, onToast: showToast });
    const admBtn = rootEl.querySelector('#back-to-admin');
    if (admBtn) admBtn.onclick = () => { state.view = 'admin'; render(); };

    rootEl.querySelectorAll('[data-open]').forEach((btn) => {
      btn.onclick = () => { state.view = btn.getAttribute('data-open'); render(); };
    });
    rootEl.querySelector('#btn-new-custom').onclick = () => global.SiteModals.openCreateCustomProgramModal({
      modalRoot,
      client,
      onCreated: (cp) => {
        scheduleCloudAutoSave();
        if (cp.templateType === 'custom') {
          state.activeCustomId = cp.id;
          state.view = 'custom';
        }
        render();
        showToast(`Program "${cp.name}" berhasil dibuat!`);
      },
    });
    rootEl.querySelectorAll('[data-open-cp]').forEach((el) => {
      el.onclick = () => {
        const cp = customs.find((x) => x.id === el.getAttribute('data-open-cp'));
        if (!cp) return;
        if (cp.templateType === 'revitalisasi') { state.view = 'revit'; render(); return; }
        if (cp.templateType === 'rehabilitasi') { state.view = 'rehab'; render(); return; }
        state.activeCustomId = cp.id;
        state.view = 'custom';
        render();
      };
    });
    rootEl.querySelectorAll('[data-del-cp]').forEach((b) => {
      b.onclick = () => {
        const id = b.getAttribute('data-del-cp');
        if (!confirm('Hapus program custom ini?')) return;
        client.recordUndoCheckpoint();
        client.workspace.extras.customPrograms = customs.filter((x) => x.id !== id);
        scheduleCloudAutoSave();
        render();
      };
    });

    rootEl.querySelector('#btn-pull-cloud').onclick = async () => {
      state.busyMsg = 'Menarik data & foto HD dari Cloud...';
      render();
      try {
        const count = await client.syncFromCloud({ downloadMissingDrive: true });
        state.busyMsg = '';
        render();
        showToast(`Sinkronisasi Cloud selesai (${count} foto diperbarui).`);
      } catch (e) {
        state.busyMsg = ''; render(); showToast(String(e && e.message ? e.message : e), 'err');
      }
    };
    rootEl.querySelector('#btn-push-cloud').onclick = async () => {
      state.busyMsg = 'Mengunggah foto & workspace ke Cloud...';
      render();
      try {
        await client.pushWorkspaceToCloud({ uploadPendingDrive: true, onStatus: (m) => { state.busyMsg = m; render(); } });
        state.busyMsg = ''; render(); showToast('Seluruh data, TTD & foto berhasil diamankan ke Cloud!');
      } catch (e) {
        state.busyMsg = ''; render(); showToast(String(e && e.message ? e.message : e), 'err');
      }
    };
    rootEl.querySelector('#btn-logout').onclick = async () => {
      await client.logout();
      global.SiteAdmin.resetCache();
      state.view = 'login';
      render();
    };
  }

  function renderRevitalisasiView() {
    const rev = client.workspace.revitalisasi;
    const mulai = mondayOf(rev.mulai);
    const dIdx = state.revitDayIdx;
    const dayDate = addDays(mulai, dIdx);
    const day = rev.days[dIdx];
    const slots = activeRevitSlotsForDay(dIdx);
    const curSum = revitDaySummary(dIdx);

    let completeDays = 0, weekFotos = 0, weekSlots = 0;
    for (let i = 0; i < 7; i++) {
      const s = revitDaySummary(i);
      weekFotos += s.foto;
      weekSlots += s.slotTotal;
      if (s.warnings.length === 0) completeDays++;
    }

    const ttdKEntry = getPhotoEntry('revit', 'ttd_ketua');
    const ttdPEntry = getPhotoEntry('revit', 'ttd_pengawas');
    const ttdKSrc = photoSrc(ttdKEntry);
    const ttdPSrc = photoSrc(ttdPEntry);

    const stripHtml = Array.from({ length: 7 }, (_, i) => {
      const dt = addDays(mulai, i);
      const s = revitDaySummary(i);
      return `
        <button class="day-chip ${i === dIdx ? 'active' : ''}" data-day="${i}">
          <div class="day-chip-title">${HARI_NAMA[i]} (H${i + 1})</div>
          <div class="day-chip-sub">${dateKeyLocal(dt)} • ${s.foto}/${s.slotTotal}</div>
        </button>`;
    }).join('');

    // Kelompokkan foto per ruang (seperti tampilan Android)
    const roomGroupsHtml = (rev.rooms || []).map((room) => {
      const rSlots = slots.filter((s) => s.roomId === room.id);
      const filled = rSlots.filter((s) => getPhotoEntry('revit', s.id)).length;
      const isDone = rSlots.length > 0 && filled === rSlots.length;
      return `
        <div class="room-card ${isDone ? 'complete' : ''}">
          <div class="row-between">
            <div>
              <strong style="font-size:14px">🚪 ${esc(room.name)}</strong>
              <div class="muted" style="font-size:12px">${filled} / ${rSlots.length} foto terisi</div>
            </div>
            <button class="btn btn-soft btn-sm" data-quick-add-view="${esc(room.id)}">+ Tampak</button>
          </div>
          <div class="slot-grid">
            ${rSlots.map((s) => {
              const entry = getPhotoEntry('revit', s.id);
              const src = photoSrc(entry);
              const meta = rev.photoMeta && rev.photoMeta[s.id];
              return `
                <div class="slot-card ${entry ? 'filled' : ''}" data-slot-id="${esc(s.id)}">
                  <div class="slot-thumb">
                    ${src ? `<img src="${src}" alt="${esc(s.label)}" />` : `<div class="slot-empty">📷 Ketuk foto<br/><strong>${esc(s.id)}</strong></div>`}
                    ${meta && meta.hasGps ? `<span class="slot-gps-tag">GPS</span>` : ''}
                  </div>
                  <div class="slot-body">
                    <div class="slot-title">${esc(s.label)}</div>
                    <button class="btn btn-soft btn-sm btn-block" data-pick="${esc(s.id)}">${entry ? 'Lihat / Ganti' : 'Ambil Foto'}</button>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>`;
    }).join('');

    const toolsMaster = rev.toolsMaster || [];
    const matsMaster = rev.materialsMaster || [];

    rootEl.innerHTML = `
      ${renderTopbar(`Revitalisasi – Minggu ${rev.minggu}`, `${rev.school || 'Sekolah'} • ${formatDisplayDateId(dayDate)}`, { backTo: 'dashboard', showSync: true, showHistory: true })}
      <div class="content">
        ${renderToastAndBusyHtml()}

        <!-- Hero Card Persis Android -->
        <div class="card hero-card stack">
          <div>
            <div style="font-weight:800;font-size:16px">${esc(rev.school)}</div>
            <div class="muted">Minggu ${rev.minggu} • Bulan ${rev.bulan} • ${esc(rev.kab)}</div>
          </div>
          <div class="stat-row">
            <div class="stat-box"><div class="stat-label">Hari Lengkap</div><div class="stat-val">${completeDays} / 7</div></div>
            <div class="stat-box"><div class="stat-label">Foto GPS</div><div class="stat-val">${weekFotos} / ${weekSlots}</div></div>
            <div class="stat-box"><div class="stat-label">Ruang</div><div class="stat-val">${(rev.rooms || []).length}</div></div>
          </div>
          <div class="row-wrap">
            <button id="btn-rooms" class="btn btn-ghost-white btn-sm">🚪 Kelola Ruang</button>
            <button id="btn-exp-revit" class="btn btn-amber btn-sm" style="flex:1">📥 Ekspor Excel / PDF</button>
            <button id="btn-quick-ttd" class="btn btn-ghost-white btn-sm">✍️ TTD</button>
          </div>
          <div class="row">
            <button id="btn-send-day" class="btn btn-success btn-sm" style="flex:1">📤 Kirim ${HARI_NAMA[dIdx]}</button>
            <button id="btn-send-week" class="btn btn-ghost-white btn-sm" style="flex:1">📤 Kirim 1 Minggu</button>
          </div>
        </div>

        <!-- Period Switcher & Day Strip -->
        <div class="card stack">
          ${renderPeriodSwitcherHtml('revit', 'Periode Mingguan Revitalisasi')}
          <div class="row">
            <div class="field" style="width:92px"><label>Minggu</label><input id="rev-minggu" type="number" min="1" class="input" value="${esc(rev.minggu)}" /></div>
            <div class="field" style="flex:1"><label>Pindah Tanggal Senin (Arsip Otomatis)</label><input id="rev-mulai" type="date" class="input" value="${dateKeyLocal(mulai)}" /></div>
          </div>
          <div class="day-strip">${stripHtml}</div>
          ${curSum.warnings.length ? `<div class="muted" style="color:var(--warn)">⚠️ ${HARI_NAMA[dIdx]}: ${esc(curSum.warnings.join(' • '))}</div>` : `<div class="badge badge-ok">✅ ${HARI_NAMA[dIdx]} lengkap</div>`}
        </div>

        <div class="tabs">
          <button class="tab-btn ${state.revitTab === 'foto' ? 'active' : ''}" data-rtab="foto">📷 Foto (${curSum.foto}/${curSum.slotTotal})</button>
          <button class="tab-btn ${state.revitTab === 'data' ? 'active' : ''}" data-rtab="data">📝 Data Harian</button>
          <button class="tab-btn ${state.revitTab === 'settings' ? 'active' : ''}" data-rtab="settings">✍️ TTD &amp; Pengaturan</button>
        </div>

        ${state.revitTab === 'foto' ? `
          <div class="row-between">
            <strong style="font-size:14px">Dokumentasi ${HARI_NAMA[dIdx]} (${dateKeyLocal(dayDate)})</strong>
            <button id="btn-reset-day-photos" class="btn btn-danger btn-sm">Reset Foto Hari Ini</button>
          </div>
          <div class="stack">${roomGroupsHtml}</div>
        ` : state.revitTab === 'data' ? `
          <div class="card row-between" style="background:#F8FAFC">
            <select id="copy-from-day" class="input" style="flex:1">
              ${HARI_NAMA.map((n, i) => i !== dIdx ? `<option value="${i}">Salin dari ${n} (H${i + 1})</option>` : '').join('')}
            </select>
            <button id="btn-copy-day" class="btn btn-soft btn-sm">📋 Salin Data</button>
          </div>

          <!-- Pekerja CRUD -->
          <div class="card stack">
            <div class="row-between">
              <strong>👷 Tenaga Kerja (${curSum.workerCount} orang)</strong>
              <button id="btn-add-worker" class="btn btn-soft btn-sm">+ Jenis Pekerja</button>
            </div>
            ${(day.workers || []).map((w, wi) => `
              <div class="row">
                <input class="input" style="flex:1" data-wname="${wi}" value="${esc(w.name)}" />
                <button class="btn btn-outline btn-sm" data-wdec="${wi}">−</button>
                <input type="number" min="0" class="input" style="width:68px;text-align:center" data-wcnt="${wi}" value="${esc(w.count)}" />
                <button class="btn btn-outline btn-sm" data-winc="${wi}">+</button>
                ${day.workers.length > 1 ? `<button class="btn btn-danger btn-sm" data-wdel="${wi}">✕</button>` : ''}
              </div>`).join('')}
          </div>

          <!-- Alat & Bahan -->
          <div class="card stack">
            <strong>🔧 Alat Digunakan (${(day.tools || []).length})</strong>
            <div class="row-wrap">
              ${toolsMaster.map((t) => `<button class="chip-toggle ${(day.tools || []).includes(t) ? 'on' : ''}" data-tool="${esc(t)}">${(day.tools || []).includes(t) ? '✓ ' : ''}${esc(t)}</button>`).join('')}
            </div>
            <div class="row">
              <input id="new-tool-inp" class="input" placeholder="Tambah alat baru..." />
              <button id="btn-add-tool" class="btn btn-soft btn-sm">+ Alat</button>
            </div>
          </div>

          <div class="card stack">
            <strong>🧱 Bahan Digunakan (${(day.materials || []).length})</strong>
            <div class="row-wrap">
              ${matsMaster.map((m) => `<button class="chip-toggle ${(day.materials || []).includes(m) ? 'on' : ''}" data-mat="${esc(m)}">${(day.materials || []).includes(m) ? '✓ ' : ''}${esc(m)}</button>`).join('')}
            </div>
            <div class="row">
              <input id="new-mat-inp" class="input" placeholder="Tambah bahan baru..." />
              <button id="btn-add-mat" class="btn btn-soft btn-sm">+ Bahan</button>
            </div>
          </div>

          <!-- Cuaca Multi Rentang -->
          <div class="card stack">
            <div class="row-between">
              <strong>🌦️ Cuaca Harian (${(day.weatherPeriods || []).length} rentang)</strong>
              <button id="btn-add-weather" class="btn btn-soft btn-sm">+ Rentang</button>
            </div>
            ${(day.weatherPeriods || []).map((wp, pi) => `
              <div class="row">
                <input type="time" class="input" style="width:110px" data-ws="${pi}" value="${esc(wp.start || '07:00')}" />
                <input type="time" class="input" style="width:110px" data-we="${pi}" value="${esc(wp.end || '16:00')}" />
                <select class="input" style="flex:1" data-wc="${pi}">
                  <option value="-1" ${wp.condition === -1 ? 'selected' : ''}>Pilih</option>
                  ${CUACA_NAMA.map((cn, ci) => `<option value="${ci}" ${wp.condition === ci ? 'selected' : ''}>${cn}</option>`).join('')}
                </select>
                ${day.weatherPeriods.length > 1 ? `<button class="btn btn-danger btn-sm" data-wrm="${pi}">✕</button>` : ''}
              </div>`).join('')}
          </div>

          <!-- Kegiatan Harian { text, volume, unit, note } -->
          <div class="card stack">
            <div class="row-between">
              <strong>📌 Kegiatan Harian (${(day.acts || []).length})</strong>
              ${dIdx > 0 ? `<button id="btn-copy-prev-acts" class="btn btn-soft btn-sm">Salin dr ${HARI_NAMA[dIdx - 1]}</button>` : ''}
            </div>
            <input id="new-act-text" class="input" placeholder="Uraian kegiatan hari ${HARI_NAMA[dIdx]}..." />
            <div class="row">
              <input id="new-act-vol" class="input" style="flex:1" placeholder="Volume (mis. 12)" />
              <input id="new-act-unit" class="input" style="flex:1" placeholder="Satuan (m2, ls)" />
              <input id="new-act-note" class="input" style="flex:1" placeholder="Keterangan" />
            </div>
            <button id="btn-add-act" class="btn btn-primary btn-sm">+ Tambah Kegiatan</button>
            ${(day.acts || []).map((a, ai) => `
              <div class="list-item">
                <div style="flex:1">
                  <div style="font-weight:700;font-size:13.5px">${ai + 1}. ${esc(a.text)}</div>
                  <div class="muted">${esc([a.volume && `Vol: ${a.volume} ${a.unit || ''}`, a.note && `Ket: ${a.note}`].filter(Boolean).join(' • '))}</div>
                </div>
                <button class="btn btn-danger btn-sm" data-del-act="${ai}">Hapus</button>
              </div>`).join('') || '<div class="muted">Belum ada kegiatan dicatat.</div>'}
          </div>
        ` : `
          <!-- Tab Pengaturan Proyek & TANDA TANGAN DIGITAL -->
          <div class="card stack">
            <strong>✍️ Tanda Tangan Ketua P2SP &amp; Pengawas</strong>
            <div class="list-item" style="flex-direction:column;align-items:stretch">
              <div class="row-between">
                <div>
                  <strong>TTD Ketua P2SP (Kiri)</strong>
                  <div class="muted">${rev.sigKetuaMode === 'custom' ? 'Tanda tangan kustom aktif' : (rev.sigKetuaMode === 'none' ? 'Dikosongkan (tanpa TTD)' : 'Bawaan template')}</div>
                </div>
                <button id="btn-ttd-ketua" class="btn btn-primary btn-sm">✍️ Atur TTD</button>
              </div>
              ${rev.sigKetuaMode === 'custom' && ttdKSrc ? `<div class="sig-preview-wrap"><img src="${ttdKSrc}" alt="TTD Ketua" /></div>` : ''}
            </div>
            <div class="list-item" style="flex-direction:column;align-items:stretch">
              <div class="row-between">
                <div>
                  <strong>TTD Pengawas (Kanan)</strong>
                  <div class="muted">${rev.sigPengawasMode === 'custom' ? 'Tanda tangan kustom aktif' : (rev.sigPengawasMode === 'none' ? 'Dikosongkan (tanpa TTD)' : 'Bawaan template')}</div>
                </div>
                <button id="btn-ttd-pengawas" class="btn btn-primary btn-sm">✍️ Atur TTD</button>
              </div>
              ${rev.sigPengawasMode === 'custom' && ttdPSrc ? `<div class="sig-preview-wrap"><img src="${ttdPSrc}" alt="TTD Pengawas" /></div>` : ''}
            </div>
          </div>

          <div class="card stack">
            <strong>🏫 Identitas Proyek Revitalisasi</strong>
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
            <div class="field"><label>Pengawas (Tanda Tangan Kanan)</label><input id="rev-pengawas" class="input" value="${esc(rev.pengawas)}" /></div>
            <label class="row" style="cursor:pointer">
              <input id="rev-allow-gal" type="checkbox" ${rev.allowGallery !== false ? 'checked' : ''} style="width:20px;height:20px" />
              <span><strong>Izinkan pilih foto dari galeri</strong> (matikan untuk mewajibkan kamera GPS)</span>
            </label>
          </div>

          <div class="card stack">
            <strong>💾 Backup, Restore &amp; Reset Template</strong>
            <div class="row">
              <button id="btn-backup-json" class="btn btn-outline" style="flex:1">⬇️ Backup (.json)</button>
              <button id="btn-restore-json" class="btn btn-outline" style="flex:1">⬆️ Restore (.json)</button>
            </div>
            <button id="btn-reset-revit" class="btn btn-danger btn-block">♻️ Reset Template Revitalisasi ke Awal</button>
          </div>
        `}
      </div>`;

    bindBackAndSync('dashboard', true);
    rootEl.querySelector('#btn-rooms').onclick = () => global.SiteModals.openRoomsManagerModal({ modalRoot, client, onSaved: () => { scheduleCloudAutoSave(); render(); }, onToast: showToast });
    rootEl.querySelector('#btn-quick-ttd').onclick = () => { state.revitTab = 'settings'; render(); };
    rootEl.querySelector('#btn-exp-revit').onclick = () => global.SiteExport.openExportModal({
      modalRoot,
      title: `Revitalisasi — ${rev.school} (Minggu ${rev.minggu})`,
      showDayOption: true,
      dayLabel: `${HARI_NAMA[dIdx]} (H${dIdx + 1})`,
      onRun: ({ format, scopeMode }) => global.SiteExport.exportRevitalisasi(client, activeRevitSlotsForDay, {
        dayIndex: scopeMode === 'day' ? dIdx : null,
        format,
        modalRoot,
      }),
    });

    rootEl.querySelectorAll('[data-period-key]').forEach((b) => {
      b.onclick = () => {
        client.switchRevitWeek(Number(b.getAttribute('data-period-week') || 1), b.getAttribute('data-period-key'));
        scheduleCloudAutoSave();
        render();
      };
    });
    rootEl.querySelector('#rev-minggu').onchange = (e) => {
      client.switchRevitWeek(Math.max(1, Number(e.target.value || 1)), rev.mulai);
      scheduleCloudAutoSave();
      render();
    };
    rootEl.querySelector('#rev-mulai').onchange = (e) => {
      if (!e.target.value) return;
      client.switchRevitWeek(rev.minggu, e.target.value);
      scheduleCloudAutoSave();
      render();
    };
    rootEl.querySelectorAll('[data-day]').forEach((b) => {
      b.onclick = () => { state.revitDayIdx = Number(b.getAttribute('data-day')); render(); };
    });
    rootEl.querySelectorAll('[data-rtab]').forEach((b) => {
      b.onclick = () => { state.revitTab = b.getAttribute('data-rtab'); render(); };
    });

    if (state.revitTab === 'foto') {
      rootEl.querySelectorAll('[data-quick-add-view]').forEach((b) => {
        b.onclick = () => {
          const rid = b.getAttribute('data-quick-add-view');
          const nm = prompt('Nama tampak baru (misal: TAMPAK ATAP):');
          if (!nm || !nm.trim()) return;
          const room = rev.rooms.find((r) => r.id === rid);
          if (room) {
            client.recordUndoCheckpoint();
            room.views.push(nm.trim().startsWith('(') ? nm.trim() : `(${nm.trim().toUpperCase()})`);
            scheduleCloudAutoSave();
            render();
          }
        };
      });
      rootEl.querySelectorAll('[data-pick], .slot-thumb').forEach((el) => {
        el.onclick = () => {
          const card = el.closest('.slot-card');
          const slotId = card.getAttribute('data-slot-id');
          const slotObj = slots.find((x) => x.id === slotId);
          if (!slotObj) return;
          rev.photoMeta = rev.photoMeta || {};
          openPhotoActionModal({
            scope: 'revit',
            slotId: slotObj.id,
            aspect: slotObj.aspect,
            label: `${HARI_NAMA[dIdx]} • ${slotObj.label}`,
            projectTitle: rev.school || 'Revitalisasi',
            targetMetaMap: rev.photoMeta,
            allowGallery: rev.allowGallery !== false,
            onChanged: render,
          });
        };
      });
      rootEl.querySelector('#btn-reset-day-photos').onclick = async () => {
        if (!confirm(`Hapus semua foto pada ${HARI_NAMA[dIdx]}?`)) return;
        client.recordUndoCheckpoint();
        for (const s of slots) {
          const mKey = photoManifestKey('revit', `${s.id}.jpg`);
          if (client.workspace.photos[mKey]) {
            client.workspace.photos[mKey] = { scope: 'revit', fileName: `${s.id}.jpg`, slotId: s.id, deleted: true, updatedAt: toLocalIsoString() };
          }
          if (rev.photoMeta) delete rev.photoMeta[s.id];
        }
        await client.saveUserWorkspaceToIdb();
        scheduleCloudAutoSave();
        render();
        showToast(`Semua foto ${HARI_NAMA[dIdx]} telah direset.`);
      };
    }

    if (state.revitTab === 'data') {
      rootEl.querySelector('#btn-copy-day').onclick = () => {
        const fromIdx = Number(rootEl.querySelector('#copy-from-day').value);
        client.recordUndoCheckpoint();
        rev.days[dIdx] = clone(rev.days[fromIdx]);
        scheduleCloudAutoSave();
        render();
        showToast(`Data ${HARI_NAMA[fromIdx]} berhasil disalin ke ${HARI_NAMA[dIdx]}!`);
      };
      rootEl.querySelector('#btn-add-worker').onclick = () => {
        const nm = prompt('Nama jenis tenaga kerja baru (mis. Mandor, Pembantu Tukang):');
        if (!nm || !nm.trim()) return;
        client.recordUndoCheckpoint();
        day.workers.push({ name: nm.trim(), count: 1 });
        scheduleCloudAutoSave();
        render();
      };
      rootEl.querySelectorAll('[data-wname]').forEach((inp) => {
        inp.onchange = () => { day.workers[Number(inp.getAttribute('data-wname'))].name = inp.value; scheduleCloudAutoSave({ checkpoint: true }); };
      });
      rootEl.querySelectorAll('[data-wcnt]').forEach((inp) => {
        inp.onchange = () => { day.workers[Number(inp.getAttribute('data-wcnt'))].count = Math.max(0, Number(inp.value || 0)); scheduleCloudAutoSave({ checkpoint: true }); render(); };
      });
      rootEl.querySelectorAll('[data-wdec]').forEach((b) => {
        b.onclick = () => {
          const i = Number(b.getAttribute('data-wdec'));
          day.workers[i].count = Math.max(0, Number(day.workers[i].count || 0) - 1);
          scheduleCloudAutoSave({ checkpoint: true }); render();
        };
      });
      rootEl.querySelectorAll('[data-winc]').forEach((b) => {
        b.onclick = () => {
          const i = Number(b.getAttribute('data-winc'));
          day.workers[i].count = Number(day.workers[i].count || 0) + 1;
          scheduleCloudAutoSave({ checkpoint: true }); render();
        };
      });
      rootEl.querySelectorAll('[data-wdel]').forEach((b) => {
        b.onclick = () => { client.recordUndoCheckpoint(); day.workers.splice(Number(b.getAttribute('data-wdel')), 1); scheduleCloudAutoSave(); render(); };
      });

      rootEl.querySelectorAll('[data-tool]').forEach((b) => {
        b.onclick = () => {
          const t = b.getAttribute('data-tool');
          day.tools = day.tools || [];
          const idx = day.tools.indexOf(t);
          if (idx >= 0) day.tools.splice(idx, 1); else day.tools.push(t);
          scheduleCloudAutoSave({ checkpoint: true }); render();
        };
      });
      rootEl.querySelector('#btn-add-tool').onclick = () => {
        const v = rootEl.querySelector('#new-tool-inp').value.trim();
        if (!v) return;
        rev.toolsMaster = rev.toolsMaster || [];
        if (!rev.toolsMaster.includes(v)) rev.toolsMaster.push(v);
        if (!day.tools.includes(v)) day.tools.push(v);
        scheduleCloudAutoSave({ checkpoint: true }); render();
      };
      rootEl.querySelectorAll('[data-mat]').forEach((b) => {
        b.onclick = () => {
          const m = b.getAttribute('data-mat');
          day.materials = day.materials || [];
          const idx = day.materials.indexOf(m);
          if (idx >= 0) day.materials.splice(idx, 1); else day.materials.push(m);
          scheduleCloudAutoSave({ checkpoint: true }); render();
        };
      });
      rootEl.querySelector('#btn-add-mat').onclick = () => {
        const v = rootEl.querySelector('#new-mat-inp').value.trim();
        if (!v) return;
        rev.materialsMaster = rev.materialsMaster || [];
        if (!rev.materialsMaster.includes(v)) rev.materialsMaster.push(v);
        if (!day.materials.includes(v)) day.materials.push(v);
        scheduleCloudAutoSave({ checkpoint: true }); render();
      };

      rootEl.querySelector('#btn-add-weather').onclick = () => {
        day.weatherPeriods.push({ start: '13:00', end: '16:00', condition: 0 });
        scheduleCloudAutoSave({ checkpoint: true }); render();
      };
      rootEl.querySelectorAll('[data-ws]').forEach((i) => { i.onchange = () => { day.weatherPeriods[Number(i.getAttribute('data-ws'))].start = i.value; scheduleCloudAutoSave(); }; });
      rootEl.querySelectorAll('[data-we]').forEach((i) => { i.onchange = () => { day.weatherPeriods[Number(i.getAttribute('data-we'))].end = i.value; scheduleCloudAutoSave(); }; });
      rootEl.querySelectorAll('[data-wc]').forEach((s) => { s.onchange = () => { day.weatherPeriods[Number(s.getAttribute('data-wc'))].condition = Number(s.value); scheduleCloudAutoSave(); }; });
      rootEl.querySelectorAll('[data-wrm]').forEach((b) => { b.onclick = () => { day.weatherPeriods.splice(Number(b.getAttribute('data-wrm')), 1); scheduleCloudAutoSave({ checkpoint: true }); render(); }; });

      const copyPrevActsBtn = rootEl.querySelector('#btn-copy-prev-acts');
      if (copyPrevActsBtn) {
        copyPrevActsBtn.onclick = () => {
          const prevActs = (rev.days[dIdx - 1] && rev.days[dIdx - 1].acts) || [];
          if (!prevActs.length) { showToast('Belum ada kegiatan pada hari sebelumnya.', 'warn'); return; }
          client.recordUndoCheckpoint();
          day.acts = [...(day.acts || []), ...clone(prevActs)];
          scheduleCloudAutoSave(); render();
        };
      }
      rootEl.querySelector('#btn-add-act').onclick = () => {
        const text = rootEl.querySelector('#new-act-text').value.trim();
        if (!text) return;
        client.recordUndoCheckpoint();
        day.acts = day.acts || [];
        day.acts.push({
          text,
          volume: rootEl.querySelector('#new-act-vol').value.trim(),
          unit: rootEl.querySelector('#new-act-unit').value.trim(),
          note: rootEl.querySelector('#new-act-note').value.trim(),
        });
        scheduleCloudAutoSave(); render();
      };
      rootEl.querySelectorAll('[data-del-act]').forEach((b) => {
        b.onclick = () => { client.recordUndoCheckpoint(); day.acts.splice(Number(b.getAttribute('data-del-act')), 1); scheduleCloudAutoSave(); render(); };
      });
    }

    if (state.revitTab === 'settings') {
      rootEl.querySelector('#btn-ttd-ketua').onclick = () => global.SiteModals.openSignatureModal({ modalRoot, client, isKetua: true, onSaved: () => { scheduleCloudAutoSave(); render(); }, onToast: showToast });
      rootEl.querySelector('#btn-ttd-pengawas').onclick = () => global.SiteModals.openSignatureModal({ modalRoot, client, isKetua: false, onSaved: () => { scheduleCloudAutoSave(); render(); }, onToast: showToast });

      const bindField = (sel, key, isNum = false) => {
        rootEl.querySelector(sel).onchange = (e) => {
          rev[key] = isNum ? Math.max(1, Number(e.target.value || 1)) : e.target.value;
          scheduleCloudAutoSave({ checkpoint: true });
        };
      };
      bindField('#rev-school', 'school');
      bindField('#rev-npsn', 'npsn');
      bindField('#rev-bulan', 'bulan', true);
      bindField('#rev-kab', 'kab');
      bindField('#rev-prov', 'prov');
      bindField('#rev-ketua', 'ketua');
      bindField('#rev-pengawas', 'pengawas');
      rootEl.querySelector('#rev-allow-gal').onchange = (e) => { rev.allowGallery = e.target.checked; scheduleCloudAutoSave({ checkpoint: true }); };

      rootEl.querySelector('#btn-backup-json').onclick = () => {
        const blob = client.exportLocalBackupBlob();
        global.SiteExport.downloadBlob(blob, `Backup_${client.currentUser.username}_${dateKeyLocal(new Date())}.json`);
        showToast('File backup lokal (.json) diunduh!');
      };
      rootEl.querySelector('#btn-restore-json').onclick = () => {
        backupInput.value = '';
        backupInput.onchange = async () => {
          const f = backupInput.files && backupInput.files[0];
          if (!f) return;
          try {
            await client.importLocalBackupText(await f.text());
            scheduleCloudAutoSave();
            render();
            showToast('Backup lokal berhasil dipulihkan!');
          } catch (e) { showToast(String(e.message || e), 'err'); }
        };
        backupInput.click();
      };
      rootEl.querySelector('#btn-reset-revit').onclick = () => {
        if (!confirm('Kembalikan data Revitalisasi ke template awal? (Bisa di-Undo)')) return;
        client.recordUndoCheckpoint();
        client.workspace.revitalisasi = defaultRevitalisasiProject(client.revitConfig);
        scheduleCloudAutoSave(); render();
        showToast('Revitalisasi direset ke template awal.');
      };
    }

    const sendRevit = async (singleDay) => {
      state.busyMsg = singleDay != null ? `Mengirim Revitalisasi ${HARI_NAMA[singleDay]} ke Admin...` : 'Mengirim Revitalisasi 1 Minggu Penuh ke Admin...';
      render();
      try {
        await client.pushSubmissionToAdmin({ programType: 'revitalisasi', singleDayIndex: singleDay, onStatus: (m) => { state.busyMsg = m; render(); } });
        state.busyMsg = ''; render();
        showToast(singleDay != null ? `Laporan ${HARI_NAMA[singleDay]} (termasuk TTD) terkirim ke Admin!` : 'Laporan 1 Minggu penuh terkirim ke Admin!');
      } catch (e) { state.busyMsg = ''; render(); showToast(String(e && e.message ? e.message : e), 'err'); }
    };
    rootEl.querySelector('#btn-send-day').onclick = () => sendRevit(dIdx);
    rootEl.querySelector('#btn-send-week').onclick = () => sendRevit(null);
  }

  function renderRehabView() {
    const reh = client.workspace.rehabilitasi;
    const mulai = mondayOf(reh.mulai);
    const dIdx = state.rehabDayIdx;
    const dayDate = addDays(mulai, dIdx);
    const day = reh.days[dIdx];
    const stages = (Array.isArray(reh.progressStages) && reh.progressStages.length)
      ? reh.progressStages
      : [
          { id: '0', percentage: 0, name: 'Progres 0%', photoLabels: reh.photoLabels0 || [] },
          { id: '50', percentage: 50, name: 'Progres 50%', photoLabels: reh.photoLabels50 || [] },
          { id: '100', percentage: 100, name: 'Progres 100%', photoLabels: reh.photoLabels100 || [] },
        ];
    if (state.rehabStageIdx >= stages.length) state.rehabStageIdx = 0;
    const curStage = stages[state.rehabStageIdx];

    const slotList = state.rehabTab === 'harian'
      ? (reh.photoLabels || []).map((lbl, idx) => ({ id: `rehab_H${dIdx + 1}_${idx + 1}`, label: lbl, idx }))
      : (curStage.photoLabels || []).map((lbl, idx) => ({ id: `rehab_${curStage.id}pct_${idx + 1}`, label: lbl, idx }));

    const stripHtml = Array.from({ length: 7 }, (_, i) => {
      const dt = addDays(mulai, i);
      const fc = countPhotosInScope('rehab', `rehab_H${i + 1}_`);
      return `
        <button class="day-chip ${i === dIdx ? 'active' : ''}" data-day="${i}">
          <div class="day-chip-title">${HARI_NAMA[i]} (H${i + 1})</div>
          <div class="day-chip-sub">${dateKeyLocal(dt)} • ${fc}/${(reh.photoLabels || []).length}</div>
        </button>`;
    }).join('');

    const slotsHtml = slotList.map((s) => {
      const entry = getPhotoEntry('rehab', s.id);
      const src = photoSrc(entry);
      const meta = reh.photoMeta && reh.photoMeta[s.id];
      return `
        <div class="slot-card ${entry ? 'filled' : ''}" data-slot-id="${esc(s.id)}">
          <div class="slot-thumb">
            ${src ? `<img src="${src}" alt="${esc(s.label)}" />` : `<div class="slot-empty">📷 Ketuk foto<br/><strong>${esc(s.id)}</strong></div>`}
            ${meta && meta.hasGps ? `<span class="slot-gps-tag">GPS</span>` : ''}
          </div>
          <div class="slot-body">
            <input class="input" style="min-height:34px;padding:5px 7px;font-size:12px" data-rslot-lbl="${s.idx}" value="${esc(s.label)}" />
            <button class="btn btn-soft btn-sm btn-block" data-pick="${esc(s.id)}">${entry ? 'Lihat / Ganti' : 'Ambil Foto'}</button>
          </div>
        </div>`;
    }).join('');

    // Hitung total progres bobot + SVG Kurva S
    let totalBobotLalu = 0, totalBobotIni = 0;
    for (const sec of (reh.sections || [])) {
      for (const sub of (sec.subSections || [])) {
        for (const it of (sub.items || [])) {
          totalBobotLalu += Number(it.bobotLalu || 0);
          totalBobotIni += Number(it.bobotIni || 0);
        }
      }
    }
    const totalSdIni = totalBobotLalu + totalBobotIni;

    rootEl.innerHTML = `
      ${renderTopbar(`Rehabilitasi – Minggu ${reh.minggu}`, `${reh.namaPekerjaan}`, { backTo: 'dashboard', showSync: true, showHistory: true })}
      <div class="content">
        ${renderToastAndBusyHtml()}
        <div class="card hero-card stack">
          <div style="font-weight:800;font-size:15px">${esc(reh.namaPekerjaan)}</div>
          <div class="stat-row">
            <div class="stat-box"><div class="stat-label">Minggu Lalu</div><div class="stat-val">${totalBobotLalu.toFixed(2)}%</div></div>
            <div class="stat-box"><div class="stat-label">Minggu Ini</div><div class="stat-val">+${totalBobotIni.toFixed(2)}%</div></div>
            <div class="stat-box"><div class="stat-label">Komulatif</div><div class="stat-val">${totalSdIni.toFixed(2)}%</div></div>
          </div>
          <div class="row-wrap">
            <button id="btn-reh-exp" class="btn btn-amber btn-sm">📥 Ekspor Excel / PDF</button>
            <button id="btn-send-rehab" class="btn btn-success btn-sm">📤 Kirim ${state.rehabTab === 'progres' ? 'Progres 0/50/100' : HARI_NAMA[dIdx]}</button>
            <button id="btn-send-rehab-week" class="btn btn-ghost-white btn-sm">📤 Kirim 1 Minggu</button>
          </div>
        </div>

        <div class="card stack">
          ${renderPeriodSwitcherHtml('rehab', 'Periode Mingguan Rehabilitasi')}
          <div class="row">
            <div class="field" style="width:92px"><label>Minggu</label><input id="reh-minggu" type="number" min="1" class="input" value="${esc(reh.minggu)}" /></div>
            <div class="field" style="flex:1"><label>Tanggal Senin (Arsip Otomatis)</label><input id="reh-mulai" type="date" class="input" value="${dateKeyLocal(mulai)}" /></div>
          </div>
        </div>

        <div class="tabs">
          <button class="tab-btn ${state.rehabTab === 'harian' ? 'active' : ''}" data-rhtab="harian">📝 Harian</button>
          <button class="tab-btn ${state.rehabTab === 'progres' ? 'active' : ''}" data-rhtab="progres">📸 0/50/100%</button>
          <button class="tab-btn ${state.rehabTab === 'bobot' ? 'active' : ''}" data-rhtab="bobot">📈 Bobot &amp; Kurva S</button>
          <button class="tab-btn ${state.rehabTab === 'spk' ? 'active' : ''}" data-rhtab="spk">📋 Identitas SPK</button>
        </div>

        ${state.rehabTab === 'harian' ? `
          <div class="card stack">
            <div class="day-strip">${stripHtml}</div>
            <div class="row-between">
              <label class="row" style="cursor:pointer"><input id="reh-libur" type="checkbox" ${day.isLibur ? 'checked' : ''} style="width:18px;height:18px" /><strong>Hari Libur</strong></label>
              <div class="row">
                <select id="reh-copy-sel" class="input" style="min-height:36px;padding:4px 8px;font-size:13px">${HARI_NAMA.map((n, i) => i !== dIdx ? `<option value="${i}">${n}</option>` : '').join('')}</select>
                <button id="reh-copy-btn" class="btn btn-soft btn-sm">Salin</button>
              </div>
            </div>
            <div class="row">
              ${(day.workers || []).map((w, wi) => `<div class="field" style="flex:1"><label>${esc(w.name)}</label><input type="number" min="0" class="input" data-rworker="${wi}" value="${esc(w.count)}" /></div>`).join('')}
            </div>
            <div class="row">
              <div class="field" style="flex:1"><label>Cuaca Baik</label><input id="reh-cbaik" class="input" value="${esc(day.cuacaBaik || '')}" /></div>
              <div class="field" style="flex:1"><label>Cuaca Hujan</label><input id="reh-chujan" class="input" value="${esc(day.cuacaHujan || '')}" /></div>
            </div>
            <div class="field"><label>Kegiatan Hari ${HARI_NAMA[dIdx]} (1 baris = 1 kegiatan)</label><textarea id="reh-acts" class="input">${esc((day.activities || []).join('\n'))}</textarea></div>
            <div class="field"><label>Alat Kerja (pisahkan koma)</label><input id="reh-tools" class="input" value="${esc((day.tools || []).join(', '))}" /></div>
            <div class="field"><label>Catatan Lapangan</label><input id="reh-note" class="input" value="${esc(day.catatan || '')}" /></div>
            <div class="stack" style="gap:6px">
              <div class="row-between"><strong>Bahan Didatangkan (${(day.materials || []).length})</strong><button id="reh-add-mat" class="btn btn-soft btn-sm">+ Bahan</button></div>
              ${(day.materials || []).map((m, mi) => `
                <div class="row">
                  <input class="input" style="flex:2" placeholder="Jenis" data-rm-j="${mi}" value="${esc(m.jenis)}" />
                  <input class="input" style="flex:1" placeholder="Vol" data-rm-d="${mi}" value="${esc(m.diterima)}" />
                  <input class="input" style="flex:1" placeholder="Sat" data-rm-s="${mi}" value="${esc(m.satuan)}" />
                  <button class="btn btn-danger btn-sm" data-rm-del="${mi}">✕</button>
                </div>`).join('')}
            </div>
            <div class="row-wrap">
              <span class="muted">Template Foto:</span>
              ${REHAB_PHOTO_PRESETS.map((pr) => `<button class="btn btn-outline btn-sm" data-reh-preset="${esc(pr.id)}">${esc(pr.name)}</button>`).join('')}
            </div>
          </div>
          <div class="slot-grid">${slotsHtml}</div>
        ` : state.rehabTab === 'progres' ? `
          <div class="card stack">
            <div class="row-between">
              <strong>Tahap Progres Fisik</strong>
              <button id="reh-add-stage" class="btn btn-soft btn-sm">+ Tahap Kustom</button>
            </div>
            <div class="tabs">
              ${stages.map((st, idx) => `<button class="tab-btn ${idx === state.rehabStageIdx ? 'active' : ''}" data-stage="${idx}">${esc(st.name || `${st.percentage}%`)}</button>`).join('')}
            </div>
          </div>
          <div class="slot-grid">${slotsHtml}</div>
        ` : state.rehabTab === 'bobot' ? `
          <div class="card stack">
            <div class="row-between">
              <strong>📈 Bobot Pekerjaan &amp; Kemajuan Mingguan</strong>
              <button id="reh-add-sec" class="btn btn-soft btn-sm">+ Bagian</button>
            </div>
            ${(reh.sections || []).map((sec, si) => `
              <div class="card stack" style="background:#F8FAFC;padding:10px">
                <div class="row">
                  <input class="input" style="width:62px;font-weight:700" data-seccode="${si}" value="${esc(sec.code)}" />
                  <input class="input" style="flex:1;font-weight:700" data-sectitle="${si}" value="${esc(sec.title)}" />
                  <button class="btn btn-soft btn-sm" data-add-item="${si}">+ Item</button>
                </div>
                ${(sec.subSections || []).map((sub, subi) => (sub.items || []).map((it, ii) => `
                  <div class="list-item" style="flex-direction:column;align-items:stretch">
                    <div class="row">
                      <input class="input" style="flex:1" data-it-u="${si}:${subi}:${ii}" value="${esc(it.uraian)}" placeholder="Uraian pekerjaan" />
                      <button class="btn btn-danger btn-sm" data-it-del="${si}:${subi}:${ii}">✕</button>
                    </div>
                    <div class="row">
                      <div class="field" style="flex:1"><label>Kontrak %</label><input type="number" step="0.01" class="input" data-it-k="${si}:${subi}:${ii}" value="${esc(it.bobotKontrak)}" /></div>
                      <div class="field" style="flex:1"><label>Mgg Lalu %</label><input type="number" step="0.01" class="input" data-it-l="${si}:${subi}:${ii}" value="${esc(it.bobotLalu)}" /></div>
                      <div class="field" style="flex:1"><label>Mgg Ini %</label><input type="number" step="0.01" class="input" data-it-i="${si}:${subi}:${ii}" value="${esc(it.bobotIni)}" /></div>
                    </div>
                  </div>`).join('')).join('')}
              </div>`).join('')}
          </div>
        ` : `
          <div class="card stack">
            <strong>📋 Identitas SPK &amp; Pejabat Rehabilitasi</strong>
            <div class="field"><label>Instansi</label><textarea id="spk-inst" class="input">${esc(reh.instansi || '')}</textarea></div>
            <div class="field"><label>Nama Pekerjaan</label><textarea id="spk-nama" class="input">${esc(reh.namaPekerjaan || '')}</textarea></div>
            <div class="row">
              <div class="field" style="flex:1"><label>Lokasi</label><input id="spk-lok" class="input" value="${esc(reh.lokasi || '')}" /></div>
              <div class="field" style="width:95px"><label>Tahun</label><input id="spk-thn" class="input" value="${esc(reh.tahun || '')}" /></div>
            </div>
            <div class="row">
              <div class="field" style="flex:1"><label>Nomor SPK</label><input id="spk-no" class="input" value="${esc(reh.nomorSpk || '')}" /></div>
              <div class="field" style="flex:1"><label>Nilai Kontrak</label><input id="spk-nilai" class="input" value="${esc(reh.nilaiKontrak || '')}" /></div>
            </div>
            <div class="field"><label>Waktu Pelaksanaan</label><input id="spk-waktu" class="input" value="${esc(reh.waktuPelaksanaan || '')}" /></div>
            <div class="row">
              <div class="field" style="flex:1"><label>Konsultan Pengawas</label><input id="spk-kp" class="input" value="${esc(reh.konsultanPengawas || '')}" /></div>
              <div class="field" style="flex:1"><label>Kontraktor Pelaksana</label><input id="spk-kt" class="input" value="${esc(reh.kontraktorPelaksana || '')}" /></div>
            </div>
            <div class="row">
              <div class="field" style="flex:1"><label>Nama PPK</label><input id="spk-ppk" class="input" value="${esc(reh.ppkNama || '')}" /></div>
              <div class="field" style="flex:1"><label>Nama PPTK</label><input id="spk-pptk" class="input" value="${esc(reh.pptkNama || '')}" /></div>
            </div>
            <div class="row">
              <div class="field" style="flex:1"><label>Pengawas Lapangan</label><input id="spk-pl" class="input" value="${esc(reh.pengawasLapangan || '')}" /></div>
              <div class="field" style="flex:1"><label>Pelaksana Lapangan</label><input id="spk-pel" class="input" value="${esc(reh.pelaksanaLapangan || '')}" /></div>
            </div>
            <button id="btn-reset-rehab" class="btn btn-danger btn-block">♻️ Reset Template Rehabilitasi ke Awal</button>
          </div>
        `}
      </div>`;

    bindBackAndSync('dashboard', true);
    rootEl.querySelector('#btn-reh-exp').onclick = () => global.SiteExport.openExportModal({
      modalRoot,
      title: `Rehabilitasi — Minggu ${reh.minggu}`,
      showDayOption: true,
      dayLabel: `${HARI_NAMA[dIdx]} (H${dIdx + 1})`,
      onRun: ({ format, scopeMode }) => global.SiteExport.exportRehab(client, {
        dayIndex: scopeMode === 'day' ? dIdx : null,
        format,
        modalRoot,
      }),
    });
    rootEl.querySelectorAll('[data-period-key]').forEach((b) => {
      b.onclick = () => { client.switchRehabWeek(Number(b.getAttribute('data-period-week') || 1), b.getAttribute('data-period-key')); scheduleCloudAutoSave(); render(); };
    });
    rootEl.querySelector('#reh-minggu').onchange = (e) => { client.switchRehabWeek(Math.max(1, Number(e.target.value || 1)), reh.mulai); scheduleCloudAutoSave(); render(); };
    rootEl.querySelector('#reh-mulai').onchange = (e) => { if (e.target.value) { client.switchRehabWeek(reh.minggu, e.target.value); scheduleCloudAutoSave(); render(); } };
    rootEl.querySelectorAll('[data-rhtab]').forEach((b) => { b.onclick = () => { state.rehabTab = b.getAttribute('data-rhtab'); render(); }; });
    rootEl.querySelectorAll('[data-day]').forEach((b) => { b.onclick = () => { state.rehabDayIdx = Number(b.getAttribute('data-day')); render(); }; });
    rootEl.querySelectorAll('[data-stage]').forEach((b) => { b.onclick = () => { state.rehabStageIdx = Number(b.getAttribute('data-stage')); render(); }; });

    if (state.rehabTab === 'harian' || state.rehabTab === 'progres') {
      rootEl.querySelectorAll('[data-rslot-lbl]').forEach((inp) => {
        inp.onchange = () => {
          const i = Number(inp.getAttribute('data-rslot-lbl'));
          if (state.rehabTab === 'harian') reh.photoLabels[i] = inp.value;
          else curStage.photoLabels[i] = inp.value;
          scheduleCloudAutoSave({ checkpoint: true });
        };
      });
      rootEl.querySelectorAll('[data-pick], .slot-thumb').forEach((el) => {
        el.onclick = () => {
          const card = el.closest('.slot-card');
          const slotId = card.getAttribute('data-slot-id');
          const slotObj = slotList.find((x) => x.id === slotId);
          if (!slotObj) return;
          reh.photoMeta = reh.photoMeta || {};
          openPhotoActionModal({
            scope: 'rehab',
            slotId: slotObj.id,
            aspect: 1.5,
            label: slotObj.label,
            projectTitle: reh.namaPekerjaan || 'Rehabilitasi',
            targetMetaMap: reh.photoMeta,
            onChanged: render,
          });
        };
      });
    }

    if (state.rehabTab === 'harian') {
      rootEl.querySelector('#reh-libur').onchange = (e) => { day.isLibur = e.target.checked; scheduleCloudAutoSave({ checkpoint: true }); };
      rootEl.querySelector('#reh-copy-btn').onclick = () => {
        const fi = Number(rootEl.querySelector('#reh-copy-sel').value);
        client.recordUndoCheckpoint();
        reh.days[dIdx] = clone(reh.days[fi]);
        scheduleCloudAutoSave(); render();
        showToast(`Data ${HARI_NAMA[fi]} disalin ke ${HARI_NAMA[dIdx]}.`);
      };
      rootEl.querySelectorAll('[data-rworker]').forEach((inp) => {
        inp.onchange = () => { day.workers[Number(inp.getAttribute('data-rworker'))].count = Math.max(0, Number(inp.value || 0)); scheduleCloudAutoSave({ checkpoint: true }); };
      });
      rootEl.querySelector('#reh-cbaik').onchange = (e) => { day.cuacaBaik = e.target.value; scheduleCloudAutoSave(); };
      rootEl.querySelector('#reh-chujan').onchange = (e) => { day.cuacaHujan = e.target.value; scheduleCloudAutoSave(); };
      rootEl.querySelector('#reh-acts').onchange = (e) => { day.activities = e.target.value.split('\n').map((s) => s.trim()).filter(Boolean); scheduleCloudAutoSave({ checkpoint: true }); };
      rootEl.querySelector('#reh-tools').onchange = (e) => { day.tools = e.target.value.split(',').map((s) => s.trim()).filter(Boolean); scheduleCloudAutoSave(); };
      rootEl.querySelector('#reh-note').onchange = (e) => { day.catatan = e.target.value; scheduleCloudAutoSave(); };
      rootEl.querySelector('#reh-add-mat').onclick = () => { day.materials = day.materials || []; day.materials.push({ jenis: '', diterima: '', satuan: '', ditolak: '' }); render(); };
      rootEl.querySelectorAll('[data-rm-j]').forEach((i) => { i.onchange = () => { day.materials[Number(i.getAttribute('data-rm-j'))].jenis = i.value; scheduleCloudAutoSave(); }; });
      rootEl.querySelectorAll('[data-rm-d]').forEach((i) => { i.onchange = () => { day.materials[Number(i.getAttribute('data-rm-d'))].diterima = i.value; scheduleCloudAutoSave(); }; });
      rootEl.querySelectorAll('[data-rm-s]').forEach((i) => { i.onchange = () => { day.materials[Number(i.getAttribute('data-rm-s'))].satuan = i.value; scheduleCloudAutoSave(); }; });
      rootEl.querySelectorAll('[data-rm-del]').forEach((b) => { b.onclick = () => { day.materials.splice(Number(b.getAttribute('data-rm-del')), 1); scheduleCloudAutoSave({ checkpoint: true }); render(); }; });
      rootEl.querySelectorAll('[data-reh-preset]').forEach((b) => {
        b.onclick = () => {
          const pr = REHAB_PHOTO_PRESETS.find((x) => x.id === b.getAttribute('data-reh-preset'));
          if (!pr) return;
          client.recordUndoCheckpoint();
          reh.photoLabels = [...pr.labels];
          scheduleCloudAutoSave(); render();
          showToast(`Preset foto "${pr.name}" diterapkan.`);
        };
      });
    }

    if (state.rehabTab === 'progres') {
      rootEl.querySelector('#reh-add-stage').onclick = () => {
        const pct = prompt('Persentase tahap baru (misal: 25 atau 75):');
        if (!pct || Number.isNaN(Number(pct))) return;
        client.recordUndoCheckpoint();
        reh.progressStages = stages;
        reh.progressStages.push({
          id: `${Number(pct)}_${Date.now()}`,
          percentage: Number(pct),
          name: `Progres ${Number(pct)}%`,
          description: '',
          photoLabels: Array.from({ length: 6 }, (_, i) => `Dokumentasi ${Number(pct)}% - Foto ${i + 1}`),
        });
        state.rehabStageIdx = reh.progressStages.length - 1;
        scheduleCloudAutoSave(); render();
      };
    }

    if (state.rehabTab === 'bobot') {
      rootEl.querySelector('#reh-add-sec').onclick = () => {
        client.recordUndoCheckpoint();
        reh.sections = reh.sections || [];
        reh.sections.push({ code: String(reh.sections.length + 1), title: 'PEKERJAAN BARU', subSections: [{ code: 'A', title: 'Sub Pekerjaan', bobotRencana: 0, weeklyPlan: [], items: [] }] });
        scheduleCloudAutoSave(); render();
      };
      rootEl.querySelectorAll('[data-seccode]').forEach((i) => { i.onchange = () => { reh.sections[Number(i.getAttribute('data-seccode'))].code = i.value; scheduleCloudAutoSave(); }; });
      rootEl.querySelectorAll('[data-sectitle]').forEach((i) => { i.onchange = () => { reh.sections[Number(i.getAttribute('data-sectitle'))].title = i.value; scheduleCloudAutoSave(); }; });
      rootEl.querySelectorAll('[data-add-item]').forEach((b) => {
        b.onclick = () => {
          const si = Number(b.getAttribute('data-add-item'));
          reh.sections[si].subSections = reh.sections[si].subSections || [{ code: 'A', title: 'Utama', bobotRencana: 0, weeklyPlan: [], items: [] }];
          if (!reh.sections[si].subSections.length) reh.sections[si].subSections.push({ code: 'A', title: 'Utama', bobotRencana: 0, weeklyPlan: [], items: [] });
          const items = reh.sections[si].subSections[0].items;
          items.push({ no: String(items.length + 1), uraian: 'Item pekerjaan baru', volLalu: 0, bobotLalu: 0, volIni: 0, bobotIni: 0, bobotKontrak: 0, progressIndividu: 0 });
          scheduleCloudAutoSave({ checkpoint: true }); render();
        };
      });
      const bindItem = (attr, key, isNum) => {
        rootEl.querySelectorAll(`[${attr}]`).forEach((inp) => {
          inp.onchange = () => {
            const [si, subi, ii] = inp.getAttribute(attr).split(':').map(Number);
            reh.sections[si].subSections[subi].items[ii][key] = isNum ? Number(inp.value || 0) : inp.value;
            scheduleCloudAutoSave({ checkpoint: true });
            if (isNum) render();
          };
        });
      };
      bindItem('data-it-u', 'uraian', false);
      bindItem('data-it-k', 'bobotKontrak', true);
      bindItem('data-it-l', 'bobotLalu', true);
      bindItem('data-it-i', 'bobotIni', true);
      rootEl.querySelectorAll('[data-it-del]').forEach((b) => {
        b.onclick = () => {
          const [si, subi, ii] = b.getAttribute('data-it-del').split(':').map(Number);
          reh.sections[si].subSections[subi].items.splice(ii, 1);
          scheduleCloudAutoSave({ checkpoint: true }); render();
        };
      });
    }

    if (state.rehabTab === 'spk') {
      const bindSpk = (sel, key) => { rootEl.querySelector(sel).onchange = (e) => { reh[key] = e.target.value; scheduleCloudAutoSave({ checkpoint: true }); }; };
      bindSpk('#spk-inst', 'instansi');
      bindSpk('#spk-nama', 'namaPekerjaan');
      bindSpk('#spk-lok', 'lokasi');
      bindSpk('#spk-thn', 'tahun');
      bindSpk('#spk-no', 'nomorSpk');
      bindSpk('#spk-nilai', 'nilaiKontrak');
      bindSpk('#spk-waktu', 'waktuPelaksanaan');
      bindSpk('#spk-kp', 'konsultanPengawas');
      bindSpk('#spk-kt', 'kontraktorPelaksana');
      bindSpk('#spk-ppk', 'ppkNama');
      bindSpk('#spk-pptk', 'pptkNama');
      bindSpk('#spk-pl', 'pengawasLapangan');
      bindSpk('#spk-pel', 'pelaksanaLapangan');
      rootEl.querySelector('#btn-reset-rehab').onclick = () => {
        if (!confirm('Reset Rehabilitasi ke template awal?')) return;
        client.recordUndoCheckpoint();
        client.workspace.rehabilitasi = defaultRehabProject();
        scheduleCloudAutoSave(); render();
      };
    }

    const sendRehab = async (singleDay, isProg) => {
      state.busyMsg = 'Mengirim laporan Rehabilitasi ke Admin...';
      render();
      try {
        await client.pushSubmissionToAdmin({ programType: 'rehabilitasi', singleDayIndex: singleDay, isRehabProgress: isProg, onStatus: (m) => { state.busyMsg = m; render(); } });
        state.busyMsg = ''; render(); showToast('Laporan Rehabilitasi terkirim ke Admin!');
      } catch (e) { state.busyMsg = ''; render(); showToast(String(e && e.message ? e.message : e), 'err'); }
    };
    rootEl.querySelector('#btn-send-rehab').onclick = () => sendRehab(state.rehabTab === 'progres' ? null : dIdx, state.rehabTab === 'progres');
    rootEl.querySelector('#btn-send-rehab-week').onclick = () => sendRehab(null, false);
  }

  function renderDailyDocView() {
    const dd = client.workspace.dailyDoc;
    if (state.dailyPageIdx >= dd.pages.length) state.dailyPageIdx = Math.max(0, dd.pages.length - 1);
    const page = dd.pages[state.dailyPageIdx];

    rootEl.innerHTML = `
      ${renderTopbar('Dokumentasi Harian', formatDisplayDateId(dd.tanggal), { backTo: 'dashboard', showSync: true, showHistory: true })}
      <div class="content">
        ${renderToastAndBusyHtml()}
        <div class="card stack">
          ${renderPeriodSwitcherHtml('daily_doc', 'Arsip Tanggal Dokumentasi Harian')}
          <div class="row-wrap">
            <button id="btn-dd-exp" class="btn btn-amber btn-sm">📥 Ekspor Excel / PDF</button>
            <button id="btn-send-dd" class="btn btn-success btn-sm">📤 Kirim ke Admin</button>
            <button id="btn-reset-dd" class="btn btn-danger btn-sm">♻️ Reset</button>
          </div>
          <div class="row">
            <div class="field" style="flex:1"><label>Tanggal (Arsip Otomatis)</label><input id="dd-tgl" type="date" class="input" value="${dateKeyLocal(dd.tanggal)}" /></div>
            <div class="field" style="flex:1"><label>Lokasi</label><input id="dd-lok" class="input" value="${esc(dd.lokasi)}" /></div>
            <div class="field" style="width:82px"><label>Tahun</label><input id="dd-thn" class="input" value="${esc(dd.tahun || '2026')}" /></div>
          </div>
          <div class="field"><label>Nama Pekerjaan</label><textarea id="dd-pek" class="input">${esc(dd.pekerjaan)}</textarea></div>
          <div class="field"><label>Judul Bagian Halaman ${page.pageIndex}</label><input id="dd-sect" class="input" value="${esc(page.sectionTitle)}" /></div>
          <div class="row-between">
            <div class="day-strip" style="flex:1">
              ${dd.pages.map((p, idx) => `
                <button class="day-chip ${idx === state.dailyPageIdx ? 'active' : ''}" data-dpage="${idx}">
                  <div class="day-chip-title">Hal ${p.pageIndex}</div>
                  <div class="day-chip-sub">${p.slots.filter((s) => getPhotoEntry('daily_doc', s.slotId)).length}/6 foto</div>
                </button>`).join('')}
            </div>
            <button id="btn-add-ddpage" class="btn btn-soft btn-sm">+ Hal</button>
            ${dd.pages.length > 1 ? `<button id="btn-del-ddpage" class="btn btn-danger btn-sm">Hapus</button>` : ''}
          </div>
        </div>

        <div class="slot-grid">
          ${page.slots.map((s, si) => {
            const entry = getPhotoEntry('daily_doc', s.slotId);
            const src = photoSrc(entry);
            const meta = dd.photoMeta && dd.photoMeta[s.slotId];
            return `
              <div class="slot-card ${entry ? 'filled' : ''}" data-slot-id="${esc(s.slotId)}">
                <div class="slot-thumb">
                  ${src ? `<img src="${src}" alt="Foto ${si + 1}" />` : `<div class="slot-empty">📷 Foto ${si + 1}</div>`}
                  ${meta && meta.hasGps ? `<span class="slot-gps-tag">GPS</span>` : ''}
                </div>
                <div class="slot-body">
                  <input class="input" style="min-height:34px;padding:5px 7px;font-size:12.5px" data-dd-cap="${si}" placeholder="Keterangan foto ${si + 1}..." value="${esc(s.caption)}" />
                  <input class="input" style="min-height:32px;padding:4px 7px;font-size:12px" data-dd-note="${si}" placeholder="Catatan tambahan..." value="${esc(s.note || '')}" />
                  <button class="btn btn-soft btn-sm btn-block" data-pick="${esc(s.slotId)}">${entry ? 'Lihat / Ganti' : 'Ambil Foto'}</button>
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>`;

    bindBackAndSync('dashboard', true);
    rootEl.querySelector('#btn-dd-exp').onclick = () => global.SiteExport.openExportModal({
      modalRoot,
      title: `Dokumentasi Harian — ${formatDisplayDateId(dd.tanggal)}`,
      showDayOption: false,
      onRun: ({ format }) => global.SiteExport.exportDailyDoc(client, { format, modalRoot }),
    });
    rootEl.querySelectorAll('[data-period-key]').forEach((b) => {
      b.onclick = () => { client.switchDailyDocDate(b.getAttribute('data-period-key')); scheduleCloudAutoSave(); render(); };
    });
    rootEl.querySelector('#dd-tgl').onchange = (e) => { if (e.target.value) { client.switchDailyDocDate(e.target.value); scheduleCloudAutoSave(); render(); } };
    rootEl.querySelector('#dd-lok').onchange = (e) => { dd.lokasi = e.target.value; scheduleCloudAutoSave({ checkpoint: true }); };
    rootEl.querySelector('#dd-thn').onchange = (e) => { dd.tahun = e.target.value; scheduleCloudAutoSave({ checkpoint: true }); };
    rootEl.querySelector('#dd-pek').onchange = (e) => { dd.pekerjaan = e.target.value; scheduleCloudAutoSave({ checkpoint: true }); };
    rootEl.querySelector('#dd-sect').onchange = (e) => { page.sectionTitle = e.target.value; scheduleCloudAutoSave({ checkpoint: true }); };
    rootEl.querySelectorAll('[data-dpage]').forEach((b) => { b.onclick = () => { state.dailyPageIdx = Number(b.getAttribute('data-dpage')); render(); }; });
    rootEl.querySelector('#btn-add-ddpage').onclick = () => {
      client.recordUndoCheckpoint();
      const nextIdx = dd.pages.reduce((m, p) => Math.max(m, p.pageIndex), 0) + 1;
      dd.pages.push(defaultDailyDocPage(nextIdx, page.sectionTitle));
      state.dailyPageIdx = dd.pages.length - 1;
      scheduleCloudAutoSave(); render();
    };
    const delPg = rootEl.querySelector('#btn-del-ddpage');
    if (delPg) {
      delPg.onclick = () => {
        if (!confirm(`Hapus Halaman ${page.pageIndex}?`)) return;
        client.recordUndoCheckpoint();
        dd.pages.splice(state.dailyPageIdx, 1);
        state.dailyPageIdx = Math.max(0, state.dailyPageIdx - 1);
        scheduleCloudAutoSave(); render();
      };
    }
    rootEl.querySelector('#btn-reset-dd').onclick = () => {
      if (!confirm('Reset Dokumentasi Harian tanggal ini ke default?')) return;
      client.recordUndoCheckpoint();
      client.workspace.dailyDoc = { ...defaultDailyDocProject(), tanggal: dd.tanggal };
      scheduleCloudAutoSave(); render();
    };
    rootEl.querySelectorAll('[data-dd-cap]').forEach((inp) => { inp.onchange = () => { page.slots[Number(inp.getAttribute('data-dd-cap'))].caption = inp.value; scheduleCloudAutoSave(); }; });
    rootEl.querySelectorAll('[data-dd-note]').forEach((inp) => { inp.onchange = () => { page.slots[Number(inp.getAttribute('data-dd-note'))].note = inp.value; scheduleCloudAutoSave(); }; });
    rootEl.querySelectorAll('[data-pick], .slot-thumb').forEach((el) => {
      el.onclick = () => {
        const card = el.closest('.slot-card');
        const slotId = card.getAttribute('data-slot-id');
        const slot = page.slots.find((x) => x.slotId === slotId);
        dd.photoMeta = dd.photoMeta || {};
        openPhotoActionModal({ scope: 'daily_doc', slotId, aspect: 4 / 3, label: (slot && slot.caption) || page.sectionTitle || slotId, projectTitle: dd.pekerjaan || 'Dokumentasi Harian', targetMetaMap: dd.photoMeta, onChanged: render });
      };
    });
    rootEl.querySelector('#btn-send-dd').onclick = async () => {
      state.busyMsg = 'Mengirim Dokumentasi Harian ke Admin...'; render();
      try {
        await client.pushSubmissionToAdmin({ programType: 'dok_harian', onStatus: (m) => { state.busyMsg = m; render(); } });
        state.busyMsg = ''; render(); showToast('Dokumentasi Harian terkirim ke Admin!');
      } catch (e) { state.busyMsg = ''; render(); showToast(String(e && e.message ? e.message : e), 'err'); }
    };
  }

  function renderP050100View() {
    const p0 = client.workspace.progress050100;
    if (state.p050PageIdx >= p0.pages.length) state.p050PageIdx = Math.max(0, p0.pages.length - 1);
    const page = p0.pages[state.p050PageIdx];

    rootEl.innerHTML = `
      ${renderTopbar('Dokumentasi 0% 50% 100%', formatDisplayDateId(p0.tanggal), { backTo: 'dashboard', showSync: true, showHistory: true })}
      <div class="content">
        ${renderToastAndBusyHtml()}
        <div class="card stack">
          ${renderPeriodSwitcherHtml('p050100', 'Arsip Tanggal Dokumentasi 0% 50% 100%')}
          <div class="row-wrap">
            <button id="btn-p0-exp" class="btn btn-amber btn-sm">📥 Ekspor Excel / PDF</button>
            <button id="btn-send-p0" class="btn btn-success btn-sm">📤 Kirim ke Admin</button>
            <button id="btn-reset-p0" class="btn btn-danger btn-sm">♻️ Reset</button>
          </div>
          <div class="row">
            <div class="field" style="flex:1"><label>Tanggal (Arsip Otomatis)</label><input id="p0-tgl" type="date" class="input" value="${dateKeyLocal(p0.tanggal)}" /></div>
            <div class="field" style="flex:1"><label>Lokasi</label><input id="p0-lok" class="input" value="${esc(p0.lokasi)}" /></div>
          </div>
          <div class="field"><label>Nama Pekerjaan</label><textarea id="p0-pek" class="input">${esc(p0.pekerjaan)}</textarea></div>
          <div class="row">
            ${(p0.colHeaders || ['DOKUMENTASI 0%', 'DOKUMENTASI 50%', 'DOKUMENTASI 100%']).map((h, hi) => `
              <div class="field" style="flex:1"><label>Kolom ${hi + 1}</label><input class="input" style="font-size:13px" data-colh="${hi}" value="${esc(h)}" /></div>`).join('')}
          </div>
          <div class="row-between">
            <div class="day-strip" style="flex:1">
              ${p0.pages.map((p, idx) => `
                <button class="day-chip ${idx === state.p050PageIdx ? 'active' : ''}" data-ppage="${idx}">
                  <div class="day-chip-title">Hal ${p.pageIndex}</div>
                  <div class="day-chip-sub">${p.titiks.length} Titik</div>
                </button>`).join('')}
            </div>
            <button id="btn-add-p0page" class="btn btn-soft btn-sm">+ Hal</button>
            ${p0.pages.length > 1 ? `<button id="btn-del-p0page" class="btn btn-danger btn-sm">Hapus</button>` : ''}
          </div>
        </div>

        ${page.titiks.map((t, ti) => {
          const cols = [
            { slotId: t.slotCol1, header: p0.colHeaders[0] || '0%' },
            { slotId: t.slotCol2, header: p0.colHeaders[1] || '50%' },
            { slotId: t.slotCol3, header: p0.colHeaders[2] || '100%' },
          ];
          return `
            <div class="card stack">
              <div class="row">
                <input class="input" style="flex:1;font-weight:700" data-tlabel="${ti}" value="${esc(t.label)}" />
                ${page.titiks.length > 1 ? `<button class="btn btn-danger btn-sm" data-tdel="${ti}">Hapus Titik</button>` : ''}
              </div>
              <div class="slot-grid">
                ${cols.map((c) => {
                  const entry = getPhotoEntry('p050100', c.slotId);
                  const src = photoSrc(entry);
                  return `
                    <div class="slot-card ${entry ? 'filled' : ''}" data-slot-id="${esc(c.slotId)}" data-label="${esc(`${t.label} - ${c.header}`)}">
                      <div class="slot-thumb">${src ? `<img src="${src}" alt="${esc(c.header)}" />` : `<div class="slot-empty">📷 ${esc(c.header)}</div>`}</div>
                      <div class="slot-body">
                        <div class="slot-title">${esc(c.header)}</div>
                        <button class="btn btn-soft btn-sm btn-block" data-pick="${esc(c.slotId)}">${entry ? 'Lihat / Ganti' : 'Ambil Foto'}</button>
                      </div>
                    </div>`;
                }).join('')}
              </div>
            </div>`;
        }).join('')}
        <button id="btn-add-titik" class="btn btn-outline btn-block">+ Tambah Titik Pengamatan di Halaman Ini</button>
      </div>`;

    bindBackAndSync('dashboard', true);
    rootEl.querySelector('#btn-p0-exp').onclick = () => global.SiteExport.openExportModal({
      modalRoot,
      title: `Dokumentasi 0% 50% 100% — ${formatDisplayDateId(p0.tanggal)}`,
      showDayOption: false,
      onRun: ({ format }) => global.SiteExport.exportP050100(client, { format, modalRoot }),
    });
    rootEl.querySelectorAll('[data-period-key]').forEach((b) => { b.onclick = () => { client.switchP050Date(b.getAttribute('data-period-key')); scheduleCloudAutoSave(); render(); }; });
    rootEl.querySelector('#p0-tgl').onchange = (e) => { if (e.target.value) { client.switchP050Date(e.target.value); scheduleCloudAutoSave(); render(); } };
    rootEl.querySelector('#p0-lok').onchange = (e) => { p0.lokasi = e.target.value; scheduleCloudAutoSave({ checkpoint: true }); };
    rootEl.querySelector('#p0-pek').onchange = (e) => { p0.pekerjaan = e.target.value; scheduleCloudAutoSave({ checkpoint: true }); };
    rootEl.querySelectorAll('[data-colh]').forEach((i) => { i.onchange = () => { p0.colHeaders[Number(i.getAttribute('data-colh'))] = i.value; scheduleCloudAutoSave({ checkpoint: true }); render(); }; });
    rootEl.querySelectorAll('[data-ppage]').forEach((b) => { b.onclick = () => { state.p050PageIdx = Number(b.getAttribute('data-ppage')); render(); }; });
    rootEl.querySelector('#btn-add-p0page').onclick = () => {
      client.recordUndoCheckpoint();
      const nextIdx = p0.pages.reduce((m, p) => Math.max(m, p.pageIndex), 0) + 1;
      p0.pages.push(defaultP050Page(nextIdx));
      state.p050PageIdx = p0.pages.length - 1;
      scheduleCloudAutoSave(); render();
    };
    const delP0 = rootEl.querySelector('#btn-del-p0page');
    if (delP0) {
      delP0.onclick = () => {
        if (!confirm(`Hapus Halaman ${page.pageIndex}?`)) return;
        client.recordUndoCheckpoint();
        p0.pages.splice(state.p050PageIdx, 1);
        state.p050PageIdx = Math.max(0, state.p050PageIdx - 1);
        scheduleCloudAutoSave(); render();
      };
    }
    rootEl.querySelector('#btn-add-titik').onclick = () => {
      client.recordUndoCheckpoint();
      const n = page.titiks.length + 1;
      page.titiks.push({
        titikIndex: n,
        label: `Titik ${n}`,
        slotCol1: `p050100_p${page.pageIndex}_t${n}_c1`,
        slotCol2: `p050100_p${page.pageIndex}_t${n}_c2`,
        slotCol3: `p050100_p${page.pageIndex}_t${n}_c3`,
      });
      scheduleCloudAutoSave(); render();
    };
    rootEl.querySelectorAll('[data-tlabel]').forEach((inp) => { inp.onchange = () => { page.titiks[Number(inp.getAttribute('data-tlabel'))].label = inp.value; scheduleCloudAutoSave(); }; });
    rootEl.querySelectorAll('[data-tdel]').forEach((b) => { b.onclick = () => { client.recordUndoCheckpoint(); page.titiks.splice(Number(b.getAttribute('data-tdel')), 1); scheduleCloudAutoSave(); render(); }; });
    rootEl.querySelector('#btn-reset-p0').onclick = () => {
      if (!confirm('Reset Dokumentasi 0% 50% 100% tanggal ini ke default?')) return;
      client.recordUndoCheckpoint();
      client.workspace.progress050100 = { ...defaultP050100Project(), tanggal: p0.tanggal };
      scheduleCloudAutoSave(); render();
    };
    rootEl.querySelectorAll('[data-pick], .slot-thumb').forEach((el) => {
      el.onclick = () => {
        const card = el.closest('.slot-card');
        const slotId = card.getAttribute('data-slot-id');
        const label = card.getAttribute('data-label') || slotId;
        p0.photoMeta = p0.photoMeta || {};
        openPhotoActionModal({ scope: 'p050100', slotId, aspect: 4 / 3, label, projectTitle: p0.pekerjaan || 'Dokumentasi 0% 50% 100%', targetMetaMap: p0.photoMeta, onChanged: render });
      };
    });
    rootEl.querySelector('#btn-send-p0').onclick = async () => {
      state.busyMsg = 'Mengirim Dokumentasi 0% 50% 100% ke Admin...'; render();
      try {
        await client.pushSubmissionToAdmin({ programType: '0_50_100', onStatus: (m) => { state.busyMsg = m; render(); } });
        state.busyMsg = ''; render(); showToast('Dokumentasi 0% 50% 100% terkirim ke Admin!');
      } catch (e) { state.busyMsg = ''; render(); showToast(String(e && e.message ? e.message : e), 'err'); }
    };
  }

  function renderCustomView() {
    const list = (client.workspace.extras && client.workspace.extras.customPrograms) || [];
    const cp = list.find((x) => x.id === state.activeCustomId);
    if (!cp) { state.view = 'dashboard'; render(); return; }
    cp.customData = cp.customData || global.SiteApi.defaultCustomFreeData();
    const d = cp.customData;
    const scope = `custom/${cp.id}`;

    rootEl.innerHTML = `
      ${renderTopbar(cp.name, cp.institution || 'Program Custom Bebas', { backTo: 'dashboard', showSync: true, showHistory: true })}
      <div class="content">
        ${renderToastAndBusyHtml()}
        <div class="card stack">
          <div class="row-wrap">
            <button id="cp-exp" class="btn btn-amber btn-sm">📥 Ekspor Excel / PDF</button>
            <button id="cp-send" class="btn btn-success btn-sm">📤 Kirim ke Admin</button>
          </div>
          <div class="row">
            <div class="field" style="flex:1"><label>Ketua / Pelaksana</label><input id="cp-leader" class="input" value="${esc(d.leaderName || '')}" /></div>
            <div class="field" style="flex:1"><label>Pengawas</label><input id="cp-sup" class="input" value="${esc(d.supervisorName || '')}" /></div>
          </div>
          <div class="field"><label>Catatan</label><input id="cp-notes" class="input" value="${esc(d.notes || '')}" /></div>
        </div>

        <div class="tabs">
          <button class="tab-btn ${state.customTab === 'table' ? 'active' : ''}" data-ctab="table">📊 Tabel Data (${(d.rows || []).length} baris)</button>
          <button class="tab-btn ${state.customTab === 'foto' ? 'active' : ''}" data-ctab="foto">📷 Foto (${countPhotosInScope(scope)}/${(d.photoLabels || []).length})</button>
        </div>

        ${state.customTab === 'table' ? `
          <div class="card stack">
            <div class="row-wrap">
              <button id="cp-add-row" class="btn btn-soft btn-sm">+ Baris</button>
              <button id="cp-add-col" class="btn btn-outline btn-sm">+ Kolom</button>
            </div>
            <div class="table-scroll">
              <table class="data-table">
                <thead>
                  <tr>
                    ${(d.columns || []).map((c, ci) => `<th><input class="input" style="min-height:32px;padding:4px;font-size:12px" data-ccol="${ci}" value="${esc(c)}" /></th>`).join('')}
                    <th style="min-width:44px">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${(d.rows || []).map((r, ri) => `
                    <tr>
                      ${(d.columns || []).map((_, ci) => `<td><input class="input" style="min-height:32px;padding:4px;font-size:12px" data-ccell="${ri}:${ci}" value="${esc(r[ci] || '')}" /></td>`).join('')}
                      <td><button class="btn btn-danger btn-sm" data-cdelrow="${ri}">✕</button></td>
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
            ${(d.photoLabels || []).map((lbl, idx) => {
              const sid = `custom_${cp.id}_${idx + 1}`;
              const entry = getPhotoEntry(scope, sid);
              const src = photoSrc(entry);
              return `
                <div class="slot-card ${entry ? 'filled' : ''}" data-slot-id="${esc(sid)}" data-pidx="${idx}">
                  <div class="slot-thumb">${src ? `<img src="${src}" alt="${esc(lbl)}" />` : `<div class="slot-empty">📷 Foto ${idx + 1}</div>`}</div>
                  <div class="slot-body">
                    <input class="input" style="min-height:34px;padding:5px 7px;font-size:12px" data-cplbl="${idx}" value="${esc(lbl)}" />
                    <button class="btn btn-soft btn-sm btn-block" data-pick="${esc(sid)}">${entry ? 'Lihat / Ganti' : 'Ambil Foto'}</button>
                  </div>
                </div>`;
            }).join('')}
          </div>
        `}
      </div>`;

    bindBackAndSync('dashboard', true);
    rootEl.querySelector('#cp-exp').onclick = () => global.SiteExport.openExportModal({
      modalRoot,
      title: `Program Custom — ${cp.name}`,
      showDayOption: false,
      onRun: ({ format }) => global.SiteExport.exportCustomFree(client, cp, { format, modalRoot }),
    });
    rootEl.querySelector('#cp-leader').onchange = (e) => { d.leaderName = e.target.value; scheduleCloudAutoSave(); };
    rootEl.querySelector('#cp-sup').onchange = (e) => { d.supervisorName = e.target.value; scheduleCloudAutoSave(); };
    rootEl.querySelector('#cp-notes').onchange = (e) => { d.notes = e.target.value; scheduleCloudAutoSave(); };
    rootEl.querySelectorAll('[data-ctab]').forEach((b) => { b.onclick = () => { state.customTab = b.getAttribute('data-ctab'); render(); }; });

    if (state.customTab === 'table') {
      rootEl.querySelector('#cp-add-row').onclick = () => { d.rows.push(Array(d.columns.length).fill('')); scheduleCloudAutoSave({ checkpoint: true }); render(); };
      rootEl.querySelector('#cp-add-col').onclick = () => {
        const nm = prompt('Nama kolom baru:');
        if (!nm || !nm.trim()) return;
        d.columns.push(nm.trim());
        for (const r of d.rows) r.push('');
        scheduleCloudAutoSave({ checkpoint: true }); render();
      };
      rootEl.querySelectorAll('[data-ccol]').forEach((i) => { i.onchange = () => { d.columns[Number(i.getAttribute('data-ccol'))] = i.value; scheduleCloudAutoSave(); }; });
      rootEl.querySelectorAll('[data-ccell]').forEach((i) => {
        i.onchange = () => {
          const [ri, ci] = i.getAttribute('data-ccell').split(':').map(Number);
          d.rows[ri][ci] = i.value;
          scheduleCloudAutoSave();
        };
      });
      rootEl.querySelectorAll('[data-cdelrow]').forEach((b) => { b.onclick = () => { d.rows.splice(Number(b.getAttribute('data-cdelrow')), 1); scheduleCloudAutoSave({ checkpoint: true }); render(); }; });
    } else {
      rootEl.querySelector('#cp-add-photo').onclick = () => {
        d.photoLabels.push(`Dokumentasi ${d.photoLabels.length + 1}`);
        scheduleCloudAutoSave({ checkpoint: true }); render();
      };
      rootEl.querySelectorAll('[data-cplbl]').forEach((i) => { i.onchange = () => { d.photoLabels[Number(i.getAttribute('data-cplbl'))] = i.value; scheduleCloudAutoSave(); }; });
      rootEl.querySelectorAll('[data-pick], .slot-thumb').forEach((el) => {
        el.onclick = () => {
          const card = el.closest('.slot-card');
          const sid = card.getAttribute('data-slot-id');
          const idx = Number(card.getAttribute('data-pidx'));
          d.photoMeta = d.photoMeta || {};
          openPhotoActionModal({ scope, slotId: sid, aspect: 1.5, label: d.photoLabels[idx] || sid, projectTitle: cp.name, targetMetaMap: d.photoMeta, onChanged: render });
        };
      });
    }

    rootEl.querySelector('#cp-send').onclick = async () => {
      state.busyMsg = `Mengirim ${cp.name} ke Admin...`; render();
      try {
        await client.pushSubmissionToAdmin({ programType: 'custom', customProgramId: cp.id, onStatus: (m) => { state.busyMsg = m; render(); } });
        state.busyMsg = ''; render(); showToast(`Program "${cp.name}" terkirim ke Admin!`);
      } catch (e) { state.busyMsg = ''; render(); showToast(String(e && e.message ? e.message : e), 'err'); }
    };
  }

  function bindBannerDismiss() {
    const btn = rootEl.querySelector('#dismiss-banner-btn');
    if (btn) btn.onclick = () => { state.bannerDismissed = true; render(); };
  }

  function bindTopSync() {
    const btn = rootEl.querySelector('#top-sync-btn');
    if (!btn) return;
    btn.onclick = async () => {
      state.busyMsg = 'Menyinkronkan ke Cloud...'; render();
      try {
        await client.pushWorkspaceToCloud({ uploadPendingDrive: true, onStatus: (m) => { state.busyMsg = m; render(); } });
        state.busyMsg = ''; render(); showToast('Tersinkron ke Firebase & Google Drive!');
      } catch (e) { state.busyMsg = ''; render(); showToast(String(e && e.message ? e.message : e), 'err'); }
    };
  }

  function bindBackAndSync(backTarget, withHistory = false) {
    const backBtn = rootEl.querySelector('#nav-back-btn');
    if (backBtn) backBtn.onclick = () => { state.view = backTarget; render(); };
    if (withHistory) {
      const uBtn = rootEl.querySelector('#btn-undo');
      const rBtn = rootEl.querySelector('#btn-redo');
      if (uBtn) uBtn.onclick = () => { if (client.undo()) { scheduleCloudAutoSave(); render(); showToast('Undo berhasil.'); } };
      if (rBtn) rBtn.onclick = () => { if (client.redo()) { scheduleCloudAutoSave(); render(); showToast('Redo berhasil.'); } };
    }
    bindTopSync();
  }

  function render() {
    if (!client.currentUser) {
      state.view = 'login';
      renderLoginView();
      return;
    }
    if (state.view === 'admin') {
      global.SiteAdmin.renderAdminDashboard({
        rootEl,
        modalRoot,
        client,
        render,
        onSwitchToUserMode: () => { state.view = 'dashboard'; render(); },
        onLogout: async () => {
          await client.logout();
          global.SiteAdmin.resetCache();
          state.view = 'login';
          render();
        },
        onToast: showToast,
        toastHtml: renderToastAndBusyHtml(),
      });
      return;
    }
    if (state.view === 'revit') return renderRevitalisasiView();
    if (state.view === 'rehab') return renderRehabView();
    if (state.view === 'daily_doc') return renderDailyDocView();
    if (state.view === 'p050100') return renderP050100View();
    if (state.view === 'custom') return renderCustomView();
    return renderDashboardView();
  }

  async function bootstrap() {
    try {
      await client.init();
      client.onSessionKicked((msg) => {
        state.view = 'login';
        render();
        showAlertModal('Akun Dipakai di Perangkat Lain', msg, '📱');
      });

      if (client.currentUser) {
        state.view = client.isAdmin(client.currentUser) ? 'admin' : 'dashboard';
        render();
        if (!client.isAdmin(client.currentUser)) {
          client.checkActiveSessionNow().then((ok) => {
            if (ok && client.currentUser) {
              client.syncFromCloud({ downloadMissingDrive: false }).then(() => render()).catch(() => {});
            }
          });
        }
      } else {
        const kicked = await client.consumeKickedMessage();
        render();
        if (kicked) showAlertModal('Akun Dipakai di Perangkat Lain', kicked, '📱');
      }

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          client.saveUserWorkspaceToIdb();
          if (client.currentUser && !client.isAdmin(client.currentUser) && navigator.onLine) {
            client.pushWorkspaceToCloud({ uploadPendingDrive: false }).catch(() => {});
          }
        } else if (document.visibilityState === 'visible' && client.currentUser && !client.isAdmin(client.currentUser)) {
          client.checkActiveSessionNow().then((ok) => {
            if (ok && client.currentUser) {
              client.syncFromCloud({ downloadMissingDrive: false }).then(() => render()).catch(() => {});
            }
          });
        }
      });
    } catch (err) {
      rootEl.innerHTML = `
        <div class="topbar"><div class="topbar-title-wrap"><div class="topbar-title">Laporan Harian PWA</div></div></div>
        <div class="content"><div class="alert-box alert-err">Terjadi error saat memuat aplikasi: ${esc(err && err.message ? err.message : err)}</div></div>`;
    }
  }

  window.addEventListener('error', (ev) => {
    if (rootEl && rootEl.textContent.includes('Memuat aplikasi iPhone PWA')) {
      rootEl.innerHTML = `<div class="content"><div class="alert-box alert-err">JS Error: ${esc(ev.message || 'Unknown error')}</div></div>`;
    }
  });

  bootstrap();
})(window);
