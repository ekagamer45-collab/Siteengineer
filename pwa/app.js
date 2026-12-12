/* UI Controller PWA Laporan Harian — iPhone / Safari Edition */
(function (global) {
  'use strict';

  const {
    SiteApiClient,
    HARI_NAMA,
    dateKeyLocal,
    parseLocalDate,
    mondayOf,
    addDays,
    toLocalIsoString,
    formatDisplayDateId,
    photoManifestKey,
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
  const modalRoot = document.getElementById('modal-root');
  const cameraInput = document.getElementById('camera-file-input');
  const galleryInput = document.getElementById('gallery-file-input');

  const state = {
    view: 'login', // 'login' | 'dashboard' | 'revit' | 'rehab' | 'daily_doc' | 'p050100'
    busyMsg: '',
    toast: null, // { type: 'ok'|'err'|'warn', text: string }
    loginError: '',
    bannerDismissed: false,
    revitDayIdx: currentDayIndexMonSun(),
    revitTab: 'foto', // 'foto' | 'data'
    rehabTab: 'harian', // 'harian' | 'progres'
    rehabDayIdx: currentDayIndexMonSun(),
    rehabStageIdx: 0,
    dailyPageIdx: 0,
    p050PageIdx: 0,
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
            <span style="font-size:28px">${iconEmoji}</span>
            <h3 style="margin:0;font-size:18px">${esc(title)}</h3>
          </div>
          <div style="white-space:pre-line;font-size:14px;color:var(--text)">${esc(bodyText)}</div>
          <button id="modal-close-btn" class="btn btn-primary btn-block">Mengerti</button>
        </div>
      </div>`;
    modalRoot.querySelector('#modal-close-btn').onclick = () => {
      modalRoot.innerHTML = '';
    };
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

  function scheduleCloudAutoSave() {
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

    const roomItems = [];
    for (const r of (rev.rooms || [])) {
      for (const v of (r.views || [])) {
        roomItems.push(`${r.name} ${v}`.trim());
      }
    }

    const result = [];
    for (let i = 0; i < roomItems.length; i++) {
      if (i < baseSlots.length) {
        result.push({
          id: baseSlots[i].id,
          label: roomItems[i],
          aspect: Number(baseSlots[i].aspect || 1.92),
        });
      } else {
        const num = String(i + 1).padStart(2, '0');
        result.push({
          id: `${prefix}_${num}`,
          label: roomItems[i],
          aspect: 1.92,
        });
      }
    }
    return result;
  }

  function countPhotosInScope(scope, prefix = '') {
    return Object.values(client.workspace.photos).filter((p) => {
      if (!p || p.deleted || p.scope !== scope) return false;
      if (prefix && !p.slotId.toLowerCase().startsWith(prefix.toLowerCase())) return false;
      return Boolean(p.hdDataUrl || p.thumbBase64 || p.driveId);
    }).length;
  }

  async function pickAndSavePhoto({ scope, slotId, aspect, label, projectTitle, targetMetaMap, onDone, withGps }) {
    const input = withGps ? cameraInput : galleryInput;
    input.value = '';
    input.onchange = async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      state.busyMsg = withGps
        ? 'Mengambil GPS & memproses watermark foto...'
        : 'Memproses & mengecilkan foto...';
      render();

      try {
        const captureTime = new Date();
        let gps = null;
        let addr = '';
        if (withGps) {
          gps = await getCurrentGpsPosition(9000);
          if (gps) {
            addr = await reverseGeocodeAddress(gps.lat, gps.lng);
          }
        }
        const wm = withGps ? {
          projectTitle,
          slotLabel: label,
          lat: gps ? gps.lat : null,
          lng: gps ? gps.lng : null,
          accuracy: gps ? gps.accuracy : null,
          address: addr || (gps ? 'Koordinat GPS Tercatat' : 'GPS tidak aktif di browser (izin lokasi)'),
          time: captureTime,
        } : null;

        const out = await encodeProcessedSlotPhoto(file, aspect, { withGps, wm });
        const fileName = `${slotId}.jpg`;
        const mKey = photoManifestKey(scope, fileName);

        client.workspace.photos[mKey] = {
          scope,
          fileName,
          slotId,
          hdDataUrl: out.hdDataUrl,
          thumbBase64: out.thumbBase64,
          driveId: '',
          fp: `${out.byteLength}_${Date.now()}`,
          updatedAt: toLocalIsoString(captureTime),
          deleted: false,
        };

        if (targetMetaMap) {
          targetMetaMap[slotId] = {
            hasGps: Boolean(withGps && gps),
            ...(gps ? { lat: gps.lat, lng: gps.lng, accuracy: gps.accuracy } : {}),
            ...(addr ? { address: addr } : {}),
            time: toLocalIsoString(captureTime),
          };
        }

        await client.saveUserWorkspaceToIdb();
        state.busyMsg = '';
        if (onDone) onDone();
        showToast('Foto tersimpan! Mengunggah ke Cloud di latar belakang...');
        scheduleCloudAutoSave();
      } catch (e) {
        state.busyMsg = '';
        render();
        showAlertModal('Gagal Memproses Foto', String(e && e.message ? e.message : e));
      }
    };
    input.click();
  }

  function openPhotoActionModal({ scope, slotId, aspect, label, projectTitle, targetMetaMap, onChanged }) {
    const entry = getPhotoEntry(scope, slotId);
    const src = photoSrc(entry);

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="row-between">
            <strong style="font-size:15px">${esc(label || slotId)}</strong>
            <button id="m-x" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          ${src ? `<img class="modal-preview-img" src="${src}" alt="Preview" />` : `<div class="muted">Belum ada foto pada slot ini.</div>`}
          <div class="stack">
            <button id="m-gps" class="btn btn-primary btn-block">📷 Foto dengan GPS (Kamera iPhone)</button>
            <button id="m-gal" class="btn btn-outline btn-block">🖼️ Pilih dari Galeri Foto (Tanpa GPS)</button>
            ${entry ? `<button id="m-del" class="btn btn-danger btn-block">🗑️ Hapus Foto Ini</button>` : ''}
          </div>
        </div>
      </div>`;

    modalRoot.querySelector('#m-x').onclick = closeModal;
    modalRoot.querySelector('#m-gps').onclick = () => {
      closeModal();
      pickAndSavePhoto({ scope, slotId, aspect, label, projectTitle, targetMetaMap, onDone: onChanged, withGps: true });
    };
    modalRoot.querySelector('#m-gal').onclick = () => {
      closeModal();
      pickAndSavePhoto({ scope, slotId, aspect, label, projectTitle, targetMetaMap, onDone: onChanged, withGps: false });
    };
    const delBtn = modalRoot.querySelector('#m-del');
    if (delBtn) {
      delBtn.onclick = async () => {
        const mKey = photoManifestKey(scope, `${slotId}.jpg`);
        client.workspace.photos[mKey] = {
          scope,
          fileName: `${slotId}.jpg`,
          slotId,
          deleted: true,
          updatedAt: toLocalIsoString(),
        };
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
            <h3 style="margin:0;font-size:18px">Daftar Akun Baru</h3>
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
        showAlertModal('Pendaftaran Berhasil', `Akun @${username} sudah dikirim ke Firebase. Silakan minta Superadmin menyetujui (ACC) di APK Admin sebelum login.`, '✅');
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
        <div>Di Safari iPhone: ketuk ikon <strong>Bagikan (Share ⬆️)</strong> di bawah layar lalu pilih <strong>Add to Home Screen / Tambah ke Layar Utama</strong> agar jadi aplikasi permanen tanpa expired.</div>
      </div>`;
  }

  function renderTopbar(title, subtitle, { backTo = null, showSync = false } = {}) {
    return `
      <div class="topbar">
        ${backTo ? `<button class="icon-btn" id="nav-back-btn" title="Kembali">←</button>` : ''}
        <div class="topbar-title-wrap">
          <div class="topbar-title">${esc(title)}</div>
          <div class="topbar-sub">${esc(subtitle)}</div>
        </div>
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

  function renderLoginView() {
    rootEl.innerHTML = `
      ${renderTopbar('SiteReport Pro (iPhone PWA)', 'Laporan Harian Proyek Lapangan')}
      <div class="content">
        ${renderInstallBannerHtml()}
        ${renderToastAndBusyHtml()}
        <div class="card hero-card stack">
          <div style="font-size:20px;font-weight:800">Masuk Akun Pelaksana</div>
          <div class="muted">Sinkron otomatis dengan Firebase &amp; Google Drive APK Admin (1 Akun = 1 HP Aktif).</div>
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
          <button id="open-reg-btn" type="button" class="btn btn-outline btn-block">Daftar Akun Baru</button>
        </div>
      </div>`;

    bindBannerDismiss();
    rootEl.querySelector('#open-reg-btn').onclick = openRegisterModal;
    rootEl.querySelector('#login-form').onsubmit = async (ev) => {
      ev.preventDefault();
      const u = rootEl.querySelector('#login-username').value.trim();
      const p = rootEl.querySelector('#login-password').value;
      state.loginError = '';
      state.busyMsg = 'Memverifikasi akun & menyinkronkan data Cloud...';
      render();
      try {
        await client.login(u, p);
        state.busyMsg = '';
        state.view = 'dashboard';
        render();
        showToast(`Selamat datang, ${client.currentUser.displayName || client.currentUser.username}!`);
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

    const revPhotos = countPhotosInScope('revit');
    const rehPhotos = countPhotosInScope('rehab');
    const ddPhotos = countPhotosInScope('daily_doc');
    const p0Photos = countPhotosInScope('p050100');

    rootEl.innerHTML = `
      ${renderTopbar(u.displayName || u.username, `@${u.username} • ${client.deviceName}`, { showSync: true })}
      <div class="content">
        ${renderInstallBannerHtml()}
        ${renderToastAndBusyHtml()}
        <div class="card hero-card stack">
          <div class="row-between">
            <div>
              <div style="font-size:18px;font-weight:800">${esc(rev.school || 'Workspace Lapangan')}</div>
              <div class="muted">Terhubung 1 akun aktif • Sinkronisasi otomatis aktif</div>
            </div>
            <span class="badge badge-ok" style="background:rgba(255,255,255,0.2);color:#fff">Online</span>
          </div>
          <div class="row-wrap">
            <button id="btn-pull-cloud" class="btn btn-soft btn-sm">⬇️ Tarik Foto &amp; Data Cloud</button>
            <button id="btn-push-cloud" class="btn btn-success btn-sm">☁️ Simpan ke Cloud</button>
            <button id="btn-logout" class="btn btn-danger btn-sm">Keluar</button>
          </div>
        </div>

        <div class="program-grid">
          <button class="program-card" data-open="revit">
            <div class="program-icon" style="background:#EBF3FC;color:#0B3C7D">🏫</div>
            <div style="flex:1">
              <div style="font-weight:800;font-size:15px">Revitalisasi</div>
              <div class="muted">Minggu ${rev.minggu} (${formatDisplayDateId(rev.mulai)}) • ${revPhotos} foto tersimpan</div>
            </div>
            <span class="badge badge-info">Buka ›</span>
          </button>

          <button class="program-card" data-open="rehab">
            <div class="program-icon" style="background:#ECFDF5;color:#047857">🏗️</div>
            <div style="flex:1">
              <div style="font-weight:800;font-size:15px">Rehabilitasi &amp; Progres 0/50/100</div>
              <div class="muted">Minggu ${reh.minggu} • ${rehPhotos} foto tersimpan</div>
            </div>
            <span class="badge badge-info">Buka ›</span>
          </button>

          <button class="program-card" data-open="daily_doc">
            <div class="program-icon" style="background:#FEF3C7;color:#B45309">📸</div>
            <div style="flex:1">
              <div style="font-weight:800;font-size:15px">Dokumentasi Harian</div>
              <div class="muted">Tanggal Terkunci: ${formatDisplayDateId(dd.tanggal)} • ${ddPhotos} foto</div>
            </div>
            <span class="badge badge-info">Buka ›</span>
          </button>

          <button class="program-card" data-open="p050100">
            <div class="program-icon" style="background:#F3E8FF;color:#6D28D9">📊</div>
            <div style="flex:1">
              <div style="font-weight:800;font-size:15px">Dokumentasi 0% 50% 100%</div>
              <div class="muted">Tanggal Terkunci: ${formatDisplayDateId(p0.tanggal)} • ${p0Photos} foto</div>
            </div>
            <span class="badge badge-info">Buka ›</span>
          </button>
        </div>
      </div>`;

    bindBannerDismiss();
    bindTopSync();

    rootEl.querySelectorAll('[data-open]').forEach((btn) => {
      btn.onclick = () => {
        state.view = btn.getAttribute('data-open');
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
        state.busyMsg = '';
        render();
        showToast(String(e && e.message ? e.message : e), 'err');
      }
    };

    rootEl.querySelector('#btn-push-cloud').onclick = async () => {
      state.busyMsg = 'Mengunggah foto & workspace ke Cloud...';
      render();
      try {
        await client.pushWorkspaceToCloud({
          uploadPendingDrive: true,
          onStatus: (m) => { state.busyMsg = m; render(); },
        });
        state.busyMsg = '';
        render();
        showToast('Seluruh data & foto berhasil diamankan ke Cloud!');
      } catch (e) {
        state.busyMsg = '';
        render();
        showToast(String(e && e.message ? e.message : e), 'err');
      }
    };

    rootEl.querySelector('#btn-logout').onclick = async () => {
      await client.logout();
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
    const filledDay = slots.filter((s) => getPhotoEntry('revit', s.id)).length;

    const stripHtml = Array.from({ length: 7 }, (_, i) => {
      const dt = addDays(mulai, i);
      const daySlots = activeRevitSlotsForDay(i);
      const fc = daySlots.filter((s) => getPhotoEntry('revit', s.id)).length;
      return `
        <button class="day-chip ${i === dIdx ? 'active' : ''}" data-day="${i}">
          <div class="day-chip-title">${HARI_NAMA[i]} (H${i + 1})</div>
          <div class="day-chip-sub">${dateKeyLocal(dt)} • ${fc}/${daySlots.length}</div>
        </button>`;
    }).join('');

    const slotsHtml = slots.map((s) => {
      const entry = getPhotoEntry('revit', s.id);
      const src = photoSrc(entry);
      const meta = rev.photoMeta && rev.photoMeta[s.id];
      return `
        <div class="slot-card ${entry ? 'filled' : ''}" data-slot-id="${esc(s.id)}">
          <div class="slot-thumb">
            ${src ? `<img src="${src}" alt="${esc(s.label)}" />` : `<div class="slot-empty">📷 Ketuk untuk foto<br/><strong>${esc(s.id)}</strong></div>`}
            ${meta && meta.hasGps ? `<span class="slot-gps-tag">GPS</span>` : ''}
          </div>
          <div class="slot-body">
            <div class="slot-title">${esc(s.label)}</div>
            <div class="slot-actions">
              <button class="btn btn-soft btn-sm btn-block" data-pick="${esc(s.id)}">${entry ? 'Ganti / Lihat' : 'Ambil Foto'}</button>
            </div>
          </div>
        </div>`;
    }).join('');

    const actsHtml = (day.acts || []).map((a, idx) => `
      <div class="list-item">
        <div style="flex:1">
          <div style="font-weight:700;font-size:14px">${esc(a.text || '')}</div>
          <div class="muted">${esc(a.volume || '')} ${esc(a.lokasi || '')}</div>
        </div>
        <button class="btn btn-danger btn-sm" data-del-act="${idx}">Hapus</button>
      </div>`).join('');

    rootEl.innerHTML = `
      ${renderTopbar('Revitalisasi', `${rev.school || 'Sekolah'} • ${formatDisplayDateId(dayDate)}`, { backTo: 'dashboard', showSync: true })}
      <div class="content">
        ${renderToastAndBusyHtml()}
        <div class="card stack">
          <div class="row-between">
            <strong>Minggu ${rev.minggu} (Senin: ${dateKeyLocal(mulai)})</strong>
            <button id="btn-send-day" class="btn btn-success btn-sm">📤 Kirim ${HARI_NAMA[dIdx]} ke Admin</button>
          </div>
          <div class="row">
            <div class="field" style="width:100px"><label>Minggu Ke</label><input id="rev-minggu" type="number" min="1" class="input" value="${esc(rev.minggu)}" /></div>
            <div class="field" style="flex:1"><label>Tanggal Senin (Acuan Minggu)</label><input id="rev-mulai" type="date" class="input" value="${dateKeyLocal(mulai)}" /></div>
          </div>
          <div class="day-strip">${stripHtml}</div>
        </div>

        <div class="tabs">
          <button class="tab-btn ${state.revitTab === 'foto' ? 'active' : ''}" data-rtab="foto">Foto Ruang (${filledDay}/${slots.length})</button>
          <button class="tab-btn ${state.revitTab === 'data' ? 'active' : ''}" data-rtab="data">Data Harian &amp; Proyek</button>
        </div>

        ${state.revitTab === 'foto' ? `
          <div class="slot-grid">${slotsHtml}</div>
        ` : `
          <div class="card stack">
            <strong>Identitas Sekolah</strong>
            <div class="field"><label>Nama Sekolah</label><input id="rev-school" class="input" value="${esc(rev.school)}" /></div>
            <div class="row">
              <div class="field" style="flex:1"><label>NPSN</label><input id="rev-npsn" class="input" value="${esc(rev.npsn)}" /></div>
              <div class="field" style="flex:1"><label>Kabupaten</label><input id="rev-kab" class="input" value="${esc(rev.kab)}" /></div>
            </div>
            <div class="row">
              <div class="field" style="flex:1"><label>Ketua Pelaksana</label><input id="rev-ketua" class="input" value="${esc(rev.ketua)}" /></div>
              <div class="field" style="flex:1"><label>Pengawas</label><input id="rev-pengawas" class="input" value="${esc(rev.pengawas)}" /></div>
            </div>
          </div>
          <div class="card stack">
            <strong>Tenaga Kerja &amp; Cuaca (${HARI_NAMA[dIdx]})</strong>
            <div class="row">
              ${(day.workers || []).map((w, wi) => `
                <div class="field" style="flex:1"><label>${esc(w.name)}</label><input type="number" min="0" class="input" data-worker="${wi}" value="${esc(w.count)}" /></div>
              `).join('')}
            </div>
            <div class="field">
              <label>Kondisi Cuaca</label>
              <select id="rev-weather" class="input">
                <option value="-1" ${day.weatherCondition === -1 ? 'selected' : ''}>Belum dipilih</option>
                <option value="0" ${day.weatherCondition === 0 ? 'selected' : ''}>Cerah</option>
                <option value="1" ${day.weatherCondition === 1 ? 'selected' : ''}>Gerimis</option>
                <option value="2" ${day.weatherCondition === 2 ? 'selected' : ''}>Hujan</option>
              </select>
            </div>
          </div>
          <div class="card stack">
            <div class="row-between">
              <strong>Kegiatan Harian (${(day.acts || []).length})</strong>
              <button id="btn-add-act" class="btn btn-soft btn-sm">+ Tambah</button>
            </div>
            <input id="new-act-text" class="input" placeholder="Tulis kegiatan hari ${HARI_NAMA[dIdx]}..." />
            <div class="row">
              <input id="new-act-vol" class="input" placeholder="Volume / Progres" />
              <input id="new-act-lok" class="input" placeholder="Lokasi / Ruang" />
            </div>
            ${actsHtml || '<div class="muted">Belum ada kegiatan dicatat.</div>'}
          </div>
        `}
      </div>`;

    bindBackAndSync('dashboard');

    rootEl.querySelector('#rev-minggu').onchange = (e) => {
      rev.minggu = Math.max(1, Number(e.target.value || 1));
      scheduleCloudAutoSave();
    };
    rootEl.querySelector('#rev-mulai').onchange = (e) => {
      if (!e.target.value) return;
      rev.mulai = toLocalIsoString(mondayOf(e.target.value));
      render();
      scheduleCloudAutoSave();
    };
    rootEl.querySelectorAll('[data-day]').forEach((b) => {
      b.onclick = () => { state.revitDayIdx = Number(b.getAttribute('data-day')); render(); };
    });
    rootEl.querySelectorAll('[data-rtab]').forEach((b) => {
      b.onclick = () => { state.revitTab = b.getAttribute('data-rtab'); render(); };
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
          onChanged: render,
        });
      };
    });

    if (state.revitTab === 'data') {
      const bindText = (sel, key) => {
        rootEl.querySelector(sel).oninput = (e) => {
          rev[key] = e.target.value;
          scheduleCloudAutoSave();
        };
      };
      bindText('#rev-school', 'school');
      bindText('#rev-npsn', 'npsn');
      bindText('#rev-kab', 'kab');
      bindText('#rev-ketua', 'ketua');
      bindText('#rev-pengawas', 'pengawas');

      rootEl.querySelectorAll('[data-worker]').forEach((inp) => {
        inp.oninput = () => {
          const wi = Number(inp.getAttribute('data-worker'));
          day.workers[wi].count = Math.max(0, Number(inp.value || 0));
          scheduleCloudAutoSave();
        };
      });
      rootEl.querySelector('#rev-weather').onchange = (e) => {
        day.weatherCondition = Number(e.target.value);
        scheduleCloudAutoSave();
      };
      rootEl.querySelector('#btn-add-act').onclick = () => {
        const text = rootEl.querySelector('#new-act-text').value.trim();
        if (!text) return;
        day.acts = day.acts || [];
        day.acts.push({
          text,
          volume: rootEl.querySelector('#new-act-vol').value.trim(),
          lokasi: rootEl.querySelector('#new-act-lok').value.trim(),
        });
        render();
        scheduleCloudAutoSave();
      };
      rootEl.querySelectorAll('[data-del-act]').forEach((b) => {
        b.onclick = () => {
          day.acts.splice(Number(b.getAttribute('data-del-act')), 1);
          render();
          scheduleCloudAutoSave();
        };
      });
    }

    rootEl.querySelector('#btn-send-day').onclick = async () => {
      state.busyMsg = `Mengirim Revitalisasi ${HARI_NAMA[dIdx]} ke Admin...`;
      render();
      try {
        await client.pushSubmissionToAdmin({
          programType: 'revitalisasi',
          singleDayIndex: dIdx,
          onStatus: (m) => { state.busyMsg = m; render(); },
        });
        state.busyMsg = '';
        render();
        showToast(`Laporan ${HARI_NAMA[dIdx]} berhasil dikirim ke Admin!`);
      } catch (e) {
        state.busyMsg = '';
        render();
        showToast(String(e && e.message ? e.message : e), 'err');
      }
    };
  }

  function renderRehabView() {
    const reh = client.workspace.rehabilitasi;
    const mulai = mondayOf(reh.mulai);
    const dIdx = state.rehabDayIdx;
    const dayDate = addDays(mulai, dIdx);
    const day = reh.days[dIdx];
    const stageIdx = state.rehabStageIdx;
    const stageConfigs = [
      { pct: '0', prefix: 'rehab_0pct_', labels: reh.photoLabels0 || [] },
      { pct: '50', prefix: 'rehab_50pct_', labels: reh.photoLabels50 || [] },
      { pct: '100', prefix: 'rehab_100pct_', labels: reh.photoLabels100 || [] },
    ];
    const curStage = stageConfigs[stageIdx];

    const slotList = state.rehabTab === 'harian'
      ? (reh.photoLabels || []).map((lbl, idx) => ({ id: `rehab_H${dIdx + 1}_${idx + 1}`, label: lbl }))
      : curStage.labels.map((lbl, idx) => ({ id: `${curStage.prefix}${idx + 1}`, label: lbl }));

    const stripHtml = Array.from({ length: 7 }, (_, i) => {
      const dt = addDays(mulai, i);
      const fc = countPhotosInScope('rehab', `rehab_H${i + 1}_`);
      return `
        <button class="day-chip ${i === dIdx ? 'active' : ''}" data-day="${i}">
          <div class="day-chip-title">${HARI_NAMA[i]} (H${i + 1})</div>
          <div class="day-chip-sub">${dateKeyLocal(dt)} • ${fc}/6</div>
        </button>`;
    }).join('');

    const slotsHtml = slotList.map((s) => {
      const entry = getPhotoEntry('rehab', s.id);
      const src = photoSrc(entry);
      const meta = reh.photoMeta && reh.photoMeta[s.id];
      return `
        <div class="slot-card ${entry ? 'filled' : ''}" data-slot-id="${esc(s.id)}">
          <div class="slot-thumb">
            ${src ? `<img src="${src}" alt="${esc(s.label)}" />` : `<div class="slot-empty">📷 Ketuk untuk foto<br/><strong>${esc(s.id)}</strong></div>`}
            ${meta && meta.hasGps ? `<span class="slot-gps-tag">GPS</span>` : ''}
          </div>
          <div class="slot-body">
            <div class="slot-title">${esc(s.label)}</div>
            <button class="btn btn-soft btn-sm btn-block" data-pick="${esc(s.id)}">${entry ? 'Ganti / Lihat' : 'Ambil Foto'}</button>
          </div>
        </div>`;
    }).join('');

    rootEl.innerHTML = `
      ${renderTopbar('Rehabilitasi', `${reh.namaPekerjaan}`, { backTo: 'dashboard', showSync: true })}
      <div class="content">
        ${renderToastAndBusyHtml()}
        <div class="card stack">
          <div class="row-between">
            <strong>Minggu ${reh.minggu} (${formatDisplayDateId(dayDate)})</strong>
            <button id="btn-send-rehab" class="btn btn-success btn-sm">📤 Kirim ke Admin</button>
          </div>
          <div class="field"><label>Nama Pekerjaan</label><input id="reh-nama" class="input" value="${esc(reh.namaPekerjaan)}" /></div>
          <div class="tabs">
            <button class="tab-btn ${state.rehabTab === 'harian' ? 'active' : ''}" data-rhtab="harian">Laporan Harian</button>
            <button class="tab-btn ${state.rehabTab === 'progres' ? 'active' : ''}" data-rhtab="progres">Progres 0% / 50% / 100%</button>
          </div>
        </div>

        ${state.rehabTab === 'harian' ? `
          <div class="card stack">
            <div class="day-strip">${stripHtml}</div>
            <div class="row">
              ${(day.workers || []).map((w, wi) => `
                <div class="field" style="flex:1"><label>${esc(w.name)}</label><input type="number" min="0" class="input" data-rworker="${wi}" value="${esc(w.count)}" /></div>
              `).join('')}
            </div>
            <div class="field"><label>Catatan / Kegiatan Hari ${HARI_NAMA[dIdx]} (pisahkan baris baru)</label><textarea id="reh-acts" class="input">${esc((day.activities || []).join('\n'))}</textarea></div>
          </div>
        ` : `
          <div class="tabs">
            ${stageConfigs.map((st, idx) => `<button class="tab-btn ${idx === stageIdx ? 'active' : ''}" data-stage="${idx}">Tahap ${st.pct}%</button>`).join('')}
          </div>
        `}

        <div class="slot-grid">${slotsHtml}</div>
      </div>`;

    bindBackAndSync('dashboard');

    rootEl.querySelector('#reh-nama').oninput = (e) => { reh.namaPekerjaan = e.target.value; scheduleCloudAutoSave(); };
    rootEl.querySelectorAll('[data-rhtab]').forEach((b) => {
      b.onclick = () => { state.rehabTab = b.getAttribute('data-rhtab'); render(); };
    });
    rootEl.querySelectorAll('[data-day]').forEach((b) => {
      b.onclick = () => { state.rehabDayIdx = Number(b.getAttribute('data-day')); render(); };
    });
    rootEl.querySelectorAll('[data-stage]').forEach((b) => {
      b.onclick = () => { state.rehabStageIdx = Number(b.getAttribute('data-stage')); render(); };
    });
    rootEl.querySelectorAll('[data-rworker]').forEach((inp) => {
      inp.oninput = () => {
        day.workers[Number(inp.getAttribute('data-rworker'))].count = Math.max(0, Number(inp.value || 0));
        scheduleCloudAutoSave();
      };
    });
    const actsBox = rootEl.querySelector('#reh-acts');
    if (actsBox) {
      actsBox.oninput = () => {
        day.activities = actsBox.value.split('\n').map((s) => s.trim()).filter(Boolean);
        scheduleCloudAutoSave();
      };
    }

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

    rootEl.querySelector('#btn-send-rehab').onclick = async () => {
      const isProg = state.rehabTab === 'progres';
      state.busyMsg = 'Mengirim laporan Rehabilitasi ke Admin...';
      render();
      try {
        await client.pushSubmissionToAdmin({
          programType: 'rehabilitasi',
          singleDayIndex: isProg ? null : dIdx,
          isRehabProgress: isProg,
          onStatus: (m) => { state.busyMsg = m; render(); },
        });
        state.busyMsg = '';
        render();
        showToast('Laporan Rehabilitasi berhasil dikirim ke Admin!');
      } catch (e) {
        state.busyMsg = '';
        render();
        showToast(String(e && e.message ? e.message : e), 'err');
      }
    };
  }

  function renderDailyDocView() {
    const dd = client.workspace.dailyDoc;
    if (state.dailyPageIdx >= dd.pages.length) state.dailyPageIdx = Math.max(0, dd.pages.length - 1);
    const page = dd.pages[state.dailyPageIdx];

    const pageChips = dd.pages.map((p, idx) => `
      <button class="day-chip ${idx === state.dailyPageIdx ? 'active' : ''}" data-dpage="${idx}">
        <div class="day-chip-title">Halaman ${p.pageIndex}</div>
        <div class="day-chip-sub">${p.slots.filter((s) => getPhotoEntry('daily_doc', s.slotId)).length}/6 foto</div>
      </button>`).join('');

    const slotsHtml = page.slots.map((s, si) => {
      const entry = getPhotoEntry('daily_doc', s.slotId);
      const src = photoSrc(entry);
      const meta = dd.photoMeta && dd.photoMeta[s.slotId];
      return `
        <div class="slot-card ${entry ? 'filled' : ''}" data-slot-id="${esc(s.slotId)}">
          <div class="slot-thumb">
            ${src ? `<img src="${src}" alt="Foto ${si + 1}" />` : `<div class="slot-empty">📷 Ketuk untuk foto<br/><strong>Foto ${si + 1}</strong></div>`}
            ${meta && meta.hasGps ? `<span class="slot-gps-tag">GPS</span>` : ''}
          </div>
          <div class="slot-body">
            <input class="input" style="min-height:36px;padding:6px 8px;font-size:13px" data-dd-cap="${si}" placeholder="Keterangan foto ${si + 1}..." value="${esc(s.caption)}" />
            <button class="btn btn-soft btn-sm btn-block" data-pick="${esc(s.slotId)}">${entry ? 'Ganti / Lihat' : 'Ambil Foto'}</button>
          </div>
        </div>`;
    }).join('');

    rootEl.innerHTML = `
      ${renderTopbar('Dokumentasi Harian', formatDisplayDateId(dd.tanggal), { backTo: 'dashboard', showSync: true })}
      <div class="content">
        ${renderToastAndBusyHtml()}
        <div class="card stack">
          <div class="row-between">
            <strong>Tanggal Laporan (Terkunci)</strong>
            <button id="btn-send-dd" class="btn btn-success btn-sm">📤 Kirim ke Admin</button>
          </div>
          <div class="row">
            <div class="field" style="flex:1"><label>Tanggal (Tidak Geser Otomatis)</label><input id="dd-tgl" type="date" class="input" value="${dateKeyLocal(dd.tanggal)}" /></div>
            <div class="field" style="flex:1"><label>Lokasi</label><input id="dd-lok" class="input" value="${esc(dd.lokasi)}" /></div>
          </div>
          <div class="field"><label>Nama Pekerjaan</label><textarea id="dd-pek" class="input">${esc(dd.pekerjaan)}</textarea></div>
          <div class="field"><label>Judul Halaman ${page.pageIndex}</label><input id="dd-sect" class="input" value="${esc(page.sectionTitle)}" /></div>
          <div class="row-between">
            <div class="day-strip" style="flex:1">${pageChips}</div>
            <button id="btn-add-ddpage" class="btn btn-soft btn-sm">+ Hal</button>
          </div>
        </div>

        <div class="slot-grid">${slotsHtml}</div>
      </div>`;

    bindBackAndSync('dashboard');

    rootEl.querySelector('#dd-tgl').onchange = (e) => {
      if (!e.target.value) return;
      dd.tanggal = dateKeyLocal(e.target.value);
      render();
      scheduleCloudAutoSave();
    };
    rootEl.querySelector('#dd-lok').oninput = (e) => { dd.lokasi = e.target.value; scheduleCloudAutoSave(); };
    rootEl.querySelector('#dd-pek').oninput = (e) => { dd.pekerjaan = e.target.value; scheduleCloudAutoSave(); };
    rootEl.querySelector('#dd-sect').oninput = (e) => { page.sectionTitle = e.target.value; scheduleCloudAutoSave(); };
    rootEl.querySelectorAll('[data-dpage]').forEach((b) => {
      b.onclick = () => { state.dailyPageIdx = Number(b.getAttribute('data-dpage')); render(); };
    });
    rootEl.querySelector('#btn-add-ddpage').onclick = () => {
      const nextIdx = dd.pages.reduce((m, p) => Math.max(m, p.pageIndex), 0) + 1;
      dd.pages.push(defaultDailyDocPage(nextIdx, page.sectionTitle));
      state.dailyPageIdx = dd.pages.length - 1;
      render();
      scheduleCloudAutoSave();
    };
    rootEl.querySelectorAll('[data-dd-cap]').forEach((inp) => {
      inp.oninput = () => {
        page.slots[Number(inp.getAttribute('data-dd-cap'))].caption = inp.value;
        scheduleCloudAutoSave();
      };
    });
    rootEl.querySelectorAll('[data-pick], .slot-thumb').forEach((el) => {
      el.onclick = () => {
        const card = el.closest('.slot-card');
        const slotId = card.getAttribute('data-slot-id');
        const slot = page.slots.find((x) => x.slotId === slotId);
        dd.photoMeta = dd.photoMeta || {};
        openPhotoActionModal({
          scope: 'daily_doc',
          slotId,
          aspect: 4 / 3,
          label: (slot && slot.caption) || page.sectionTitle || slotId,
          projectTitle: dd.pekerjaan || 'Dokumentasi Harian',
          targetMetaMap: dd.photoMeta,
          onChanged: render,
        });
      };
    });
    rootEl.querySelector('#btn-send-dd').onclick = async () => {
      state.busyMsg = 'Mengirim Dokumentasi Harian ke Admin...';
      render();
      try {
        await client.pushSubmissionToAdmin({
          programType: 'dok_harian',
          onStatus: (m) => { state.busyMsg = m; render(); },
        });
        state.busyMsg = '';
        render();
        showToast('Dokumentasi Harian berhasil dikirim ke Admin!');
      } catch (e) {
        state.busyMsg = '';
        render();
        showToast(String(e && e.message ? e.message : e), 'err');
      }
    };
  }

  function renderP050100View() {
    const p0 = client.workspace.progress050100;
    if (state.p050PageIdx >= p0.pages.length) state.p050PageIdx = Math.max(0, p0.pages.length - 1);
    const page = p0.pages[state.p050PageIdx];

    const pageChips = p0.pages.map((p, idx) => `
      <button class="day-chip ${idx === state.p050PageIdx ? 'active' : ''}" data-ppage="${idx}">
        <div class="day-chip-title">Halaman ${p.pageIndex}</div>
        <div class="day-chip-sub">${p.titiks.length} Titik</div>
      </button>`).join('');

    const titiksHtml = page.titiks.map((t, ti) => {
      const cols = [
        { slotId: t.slotCol1, header: p0.colHeaders[0] || '0%' },
        { slotId: t.slotCol2, header: p0.colHeaders[1] || '50%' },
        { slotId: t.slotCol3, header: p0.colHeaders[2] || '100%' },
      ];
      return `
        <div class="card stack">
          <div class="field"><label>Nama Titik</label><input class="input" data-tlabel="${ti}" value="${esc(t.label)}" /></div>
          <div class="slot-grid">
            ${cols.map((c) => {
              const entry = getPhotoEntry('p050100', c.slotId);
              const src = photoSrc(entry);
              return `
                <div class="slot-card ${entry ? 'filled' : ''}" data-slot-id="${esc(c.slotId)}" data-label="${esc(`${t.label} - ${c.header}`)}">
                  <div class="slot-thumb">${src ? `<img src="${src}" alt="${esc(c.header)}" />` : `<div class="slot-empty">📷 ${esc(c.header)}</div>`}</div>
                  <div class="slot-body">
                    <div class="slot-title">${esc(c.header)}</div>
                    <button class="btn btn-soft btn-sm btn-block" data-pick="${esc(c.slotId)}">${entry ? 'Ganti / Lihat' : 'Ambil Foto'}</button>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>`;
    }).join('');

    rootEl.innerHTML = `
      ${renderTopbar('Dokumentasi 0% 50% 100%', formatDisplayDateId(p0.tanggal), { backTo: 'dashboard', showSync: true })}
      <div class="content">
        ${renderToastAndBusyHtml()}
        <div class="card stack">
          <div class="row-between">
            <strong>Tanggal Terkunci &amp; Header Progres</strong>
            <button id="btn-send-p0" class="btn btn-success btn-sm">📤 Kirim ke Admin</button>
          </div>
          <div class="row">
            <div class="field" style="flex:1"><label>Tanggal</label><input id="p0-tgl" type="date" class="input" value="${dateKeyLocal(p0.tanggal)}" /></div>
            <div class="field" style="flex:1"><label>Lokasi</label><input id="p0-lok" class="input" value="${esc(p0.lokasi)}" /></div>
          </div>
          <div class="field"><label>Nama Pekerjaan</label><textarea id="p0-pek" class="input">${esc(p0.pekerjaan)}</textarea></div>
          <div class="row-between">
            <div class="day-strip" style="flex:1">${pageChips}</div>
            <button id="btn-add-p0page" class="btn btn-soft btn-sm">+ Hal</button>
          </div>
        </div>
        ${titiksHtml}
      </div>`;

    bindBackAndSync('dashboard');

    rootEl.querySelector('#p0-tgl').onchange = (e) => {
      if (!e.target.value) return;
      p0.tanggal = dateKeyLocal(e.target.value);
      render();
      scheduleCloudAutoSave();
    };
    rootEl.querySelector('#p0-lok').oninput = (e) => { p0.lokasi = e.target.value; scheduleCloudAutoSave(); };
    rootEl.querySelector('#p0-pek').oninput = (e) => { p0.pekerjaan = e.target.value; scheduleCloudAutoSave(); };
    rootEl.querySelectorAll('[data-ppage]').forEach((b) => {
      b.onclick = () => { state.p050PageIdx = Number(b.getAttribute('data-ppage')); render(); };
    });
    rootEl.querySelector('#btn-add-p0page').onclick = () => {
      const nextIdx = p0.pages.reduce((m, p) => Math.max(m, p.pageIndex), 0) + 1;
      p0.pages.push(defaultP050Page(nextIdx));
      state.p050PageIdx = p0.pages.length - 1;
      render();
      scheduleCloudAutoSave();
    };
    rootEl.querySelectorAll('[data-tlabel]').forEach((inp) => {
      inp.oninput = () => {
        page.titiks[Number(inp.getAttribute('data-tlabel'))].label = inp.value;
        scheduleCloudAutoSave();
      };
    });
    rootEl.querySelectorAll('[data-pick], .slot-thumb').forEach((el) => {
      el.onclick = () => {
        const card = el.closest('.slot-card');
        const slotId = card.getAttribute('data-slot-id');
        const label = card.getAttribute('data-label') || slotId;
        p0.photoMeta = p0.photoMeta || {};
        openPhotoActionModal({
          scope: 'p050100',
          slotId,
          aspect: 4 / 3,
          label,
          projectTitle: p0.pekerjaan || 'Dokumentasi 0% 50% 100%',
          targetMetaMap: p0.photoMeta,
          onChanged: render,
        });
      };
    });
    rootEl.querySelector('#btn-send-p0').onclick = async () => {
      state.busyMsg = 'Mengirim Dokumentasi 0% 50% 100% ke Admin...';
      render();
      try {
        await client.pushSubmissionToAdmin({
          programType: '0_50_100',
          onStatus: (m) => { state.busyMsg = m; render(); },
        });
        state.busyMsg = '';
        render();
        showToast('Dokumentasi 0% 50% 100% berhasil dikirim ke Admin!');
      } catch (e) {
        state.busyMsg = '';
        render();
        showToast(String(e && e.message ? e.message : e), 'err');
      }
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
      state.busyMsg = 'Menyinkronkan ke Cloud...';
      render();
      try {
        await client.pushWorkspaceToCloud({
          uploadPendingDrive: true,
          onStatus: (m) => { state.busyMsg = m; render(); },
        });
        state.busyMsg = '';
        render();
        showToast('Tersinkron ke Firebase & Google Drive!');
      } catch (e) {
        state.busyMsg = '';
        render();
        showToast(String(e && e.message ? e.message : e), 'err');
      }
    };
  }

  function bindBackAndSync(backTarget) {
    const backBtn = rootEl.querySelector('#nav-back-btn');
    if (backBtn) backBtn.onclick = () => { state.view = backTarget; render(); };
    bindTopSync();
  }

  function render() {
    if (!client.currentUser) {
      state.view = 'login';
      renderLoginView();
      return;
    }
    if (state.view === 'revit') return renderRevitalisasiView();
    if (state.view === 'rehab') return renderRehabView();
    if (state.view === 'daily_doc') return renderDailyDocView();
    if (state.view === 'p050100') return renderP050100View();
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
        state.view = 'dashboard';
        render();
        client.checkActiveSessionNow().then((ok) => {
          if (ok && client.currentUser) {
            client.syncFromCloud({ downloadMissingDrive: false }).then(() => render()).catch(() => {});
          }
        });
      } else {
        const kicked = await client.consumeKickedMessage();
        render();
        if (kicked) {
          showAlertModal('Akun Dipakai di Perangkat Lain', kicked, '📱');
        }
      }

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          client.saveUserWorkspaceToIdb();
          if (client.currentUser && navigator.onLine) {
            client.pushWorkspaceToCloud({ uploadPendingDrive: false }).catch(() => {});
          }
        } else if (document.visibilityState === 'visible' && client.currentUser) {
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
        <div class="content"><div class="alert-box alert-err">Terjadi error saat memuat aplikasi: ${esc(err && err.stack ? err.message : err)}</div></div>`;
    }
  }

  window.addEventListener('error', (ev) => {
    if (rootEl && rootEl.textContent.includes('Memuat aplikasi iPhone PWA')) {
      rootEl.innerHTML = `<div class="content"><div class="alert-box alert-err">JS Error: ${esc(ev.message || 'Unknown error')}</div></div>`;
    }
  });

  bootstrap();
})(window);
