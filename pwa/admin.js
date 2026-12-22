/* Dashboard Admin Monitoring & Superadmin Panel — 100% Kesetaraan APK Android v1.0.11+14 */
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

  function ico(name, size = 16, cls = '') {
    return global.SiteIcons ? global.SiteIcons.svg(name, size, cls) : '';
  }

  const READ_KEY = 'se_admin_read_subs';
  function loadReadSet() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(READ_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch (_) {
      return new Set();
    }
  }
  function saveReadSet(set) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(READ_KEY, JSON.stringify(Array.from(set).slice(-400)));
      }
    } catch (_) {}
  }

  const ALL_PROGRAM_OPTS = [
    { id: 'revitalisasi', label: 'Revitalisasi' },
    { id: 'rehabilitasi', label: 'Rehabilitasi' },
    { id: 'dok_harian', label: 'Dokumentasi Harian' },
    { id: '0_50_100', label: 'Dokumentasi 0% 50% 100%' },
    { id: 'custom', label: 'Program Custom' },
  ];

  const adminState = {
    tab: 'reports', // 'reports' | 'users' | 'cloud'
    programFilter: 'all',
    userFilter: 'all',
    search: '',
    monitorExpanded: true,
    submissions: [],
    users: [],
    readIds: loadReadSet(),
    seenMap: new Map(), // id -> updatedAt
    loading: false,
    loadedOnce: false,
    pollTimer: null,
    pollInFlight: false,
    pollTicks: 0,
    searchTimer: null,
    lastCtx: null,
    cloudTestResult: null,
  };

  function todayDateKey() {
    return global.SiteApi ? global.SiteApi.dateKeyLocal(new Date()) : new Date().toISOString().slice(0, 10);
  }

  function isSubToday(s) {
    return String((s && s.updatedAt) || '').slice(0, 10) === todayDateKey();
  }

  function isSubSusulan(s) {
    const t = `${(s && s.title) || ''} ${(s && s.summary) || ''}`.toLowerCase();
    return t.includes('susulan') || t.includes('terlambat');
  }

  function unreadSubs() {
    return adminState.submissions.filter((s) => !adminState.readIds.has(s.id));
  }

  function markSubRead(id) {
    if (!id || adminState.readIds.has(id)) return;
    adminState.readIds.add(id);
    saveReadSet(adminState.readIds);
  }

  function markAllRead() {
    for (const s of adminState.submissions) adminState.readIds.add(s.id);
    saveReadSet(adminState.readIds);
  }

  function stopAdminPolling() {
    if (adminState.pollTimer) {
      clearInterval(adminState.pollTimer);
      adminState.pollTimer = null;
    }
  }

  function startAdminPolling(ctx) {
    adminState.lastCtx = ctx;
    if (adminState.pollTimer) return;
    adminState.pollTimer = setInterval(async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (adminState.pollInFlight) return;
      const cur = adminState.lastCtx;
      if (!cur || !cur.client || !cur.client.currentUser || !cur.client.isAdmin()) {
        stopAdminPolling();
        return;
      }
      adminState.pollInFlight = true;
      adminState.pollTicks = (adminState.pollTicks || 0) + 1;
      try {
        // PRD G15: Poll Firebase cepat tiap 5 dtk; sinkron Apps Script periodik (~30 dtk) agar tidak menumpuk request
        const includeSheets = (adminState.pollTicks % 6) === 0;
        const subs = await cur.client.fetchSubmissions({ includeSheets });
        const newlyArrived = [];
        for (const s of subs) {
          const prevUpd = adminState.seenMap.get(s.id);
          if (adminState.loadedOnce && (!prevUpd || String(s.updatedAt || '') > prevUpd)) {
            newlyArrived.push(s);
          }
          adminState.seenMap.set(s.id, String(s.updatedAt || ''));
        }
        const changed = subs.length !== adminState.submissions.length || newlyArrived.length > 0;
        adminState.submissions = subs;
        if (changed) {
          // Perbarui daftar tanpa mereset fokus input pencarian
          const listHost = cur.rootEl && cur.rootEl.querySelector('#adm-sub-list');
          const badgeEl = cur.rootEl && cur.rootEl.querySelector('#adm-bell-badge');
          const uCnt = unreadSubs().length;
          if (badgeEl) {
            badgeEl.textContent = String(uCnt);
            badgeEl.classList.toggle('hidden', uCnt <= 0);
          }
          if (listHost && adminState.tab === 'reports') {
            renderSubmissionListOnly(cur);
          }
          if (newlyArrived.length > 0) {
            const top = newlyArrived[0];
            cur.client.notifyLocal('Laporan Baru Masuk!', `${top.displayName || top.username} mengirim ${top.programName || top.programType}: ${top.title}`);
            if (cur.modalRoot && !cur.modalRoot.innerHTML.trim()) {
              openIncomingSubmissionPopup(cur, top);
            }
          }
        }
      } catch (_) {
      } finally {
        adminState.pollInFlight = false;
      }
    }, 5000);
  }

  function openIncomingSubmissionPopup(ctx, sub) {
    const { modalRoot } = ctx;
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:420px">
          <div class="row-between">
            <strong style="font-size:16px;color:var(--primary)">${ico('bell', 18)} Pesan Masuk!</strong>
            <button id="inc-x" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="alert-box alert-ok" style="font-size:13px">
            <strong>${esc(sub.displayName || sub.username)}</strong> (@${esc(sub.username)}) baru saja mengirim laporan <strong>${esc(sub.programName || sub.programType)}</strong>.
          </div>
          <div class="muted" style="font-size:12.5px">
            <strong>${esc(sub.title)}</strong><br/>
            ${esc(sub.summary || '')}
          </div>
          <div class="row">
            <button id="inc-later" class="btn btn-outline" style="flex:1">Nanti</button>
            <button id="inc-open" class="btn btn-primary" style="flex:1">Periksa Sekarang</button>
          </div>
        </div>
      </div>`;
    const close = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#inc-x').onclick = close;
    modalRoot.querySelector('#inc-later').onclick = close;
    modalRoot.querySelector('#inc-open').onclick = () => {
      markSubRead(sub.id);
      close();
      if (ctx.onOpenReview) ctx.onOpenReview(sub);
    };
  }

  function openNotificationsModal(ctx) {
    const { modalRoot } = ctx;
    const list = adminState.submissions.slice(0, 30);
    const uCnt = unreadSubs().length;

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:520px">
          <div class="row-between">
            <strong style="font-size:16px">${ico('bell', 18)} Notifikasi Laporan (${uCnt} baru)</strong>
            <button id="ntf-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          ${uCnt > 0 ? `<button id="ntf-read-all" class="btn btn-outline btn-sm">${ico('check', 14)} Tandai Semua Dibaca</button>` : ''}
          <div class="stack">
            ${list.length ? list.map((s, idx) => {
              const isNew = !adminState.readIds.has(s.id);
              return `
                <div class="list-item" style="flex-direction:column;align-items:stretch;cursor:pointer;${isNew ? 'background:#EFF6FF;border-color:#93C5FD' : ''}" data-ntf-idx="${idx}">
                  <div class="row-between">
                    <strong style="font-size:13.5px">${esc(s.displayName || s.username)} — ${esc(s.programName || s.programType)}</strong>
                    ${isNew ? '<span class="badge badge-info">BARU</span>' : '<span class="muted" style="font-size:11px">Dibaca</span>'}
                  </div>
                  <div class="muted" style="font-size:12px">${esc(s.title)} • ${esc(String(s.updatedAt || '').slice(0, 16).replace('T', ' '))}</div>
                </div>`;
            }).join('') : '<div class="muted">Belum ada notifikasi laporan masuk.</div>'}
          </div>
        </div>
      </div>`;

    modalRoot.querySelector('#ntf-close').onclick = () => { modalRoot.innerHTML = ''; };
    const readAllBtn = modalRoot.querySelector('#ntf-read-all');
    if (readAllBtn) {
      readAllBtn.onclick = () => {
        markAllRead();
        modalRoot.innerHTML = '';
        ctx.render();
        ctx.onToast('Semua notifikasi ditandai sudah dibaca.');
      };
    }
    modalRoot.querySelectorAll('[data-ntf-idx]').forEach((el) => {
      el.onclick = () => {
        const s = list[Number(el.getAttribute('data-ntf-idx'))];
        markSubRead(s.id);
        modalRoot.innerHTML = '';
        if (ctx.onOpenReview) ctx.onOpenReview(s);
      };
    });
  }

  async function refreshAdminData(client, render) {
    adminState.loading = true;
    render();
    try {
      const [subs, users] = await Promise.all([
        client.fetchSubmissions({ includeSheets: true }),
        client.fetchAllUsers({ forceRefresh: true, includeSheets: true }),
      ]);
      adminState.submissions = subs;
      adminState.users = users;
      for (const s of subs) adminState.seenMap.set(s.id, String(s.updatedAt || ''));
      adminState.loadedOnce = true;
    } catch (_) {}
    adminState.loading = false;
    render();
  }

  function openEditSubmissionMetaModal({ modalRoot, client, sub, onUpdated, onToast }) {
    const curDay = Array.isArray(sub.dayLabels) && sub.dayLabels.length ? sub.dayLabels.join(', ') : '';
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:480px">
          <div class="row-between">
            <strong style="font-size:16px">${ico('edit', 18)} Ubah Info Kiriman</strong>
            <button id="em-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="field"><label>Judul Laporan / Nama Proyek</label><input id="em-title" class="input" value="${esc(sub.title || '')}" /></div>
          <div class="row">
            <div class="field" style="width:120px"><label>Minggu (1-52)</label><input id="em-week" type="number" min="1" max="52" class="input" value="${esc(sub.weekNumber || 1)}" /></div>
            <div class="field" style="flex:1"><label>Label Hari / Tanggal</label><input id="em-days" class="input" value="${esc(curDay)}" placeholder="Misal: Rabu, 25 Nov 2026" /></div>
          </div>
          <div class="field"><label>Ringkasan / Catatan</label><textarea id="em-sum" class="input">${esc(sub.summary || '')}</textarea></div>
          <button id="em-save" class="btn btn-primary btn-block">${ico('check', 16)} Simpan Perubahan ke Cloud</button>
        </div>
      </div>`;

    modalRoot.querySelector('#em-close').onclick = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#em-save').onclick = async () => {
      const title = modalRoot.querySelector('#em-title').value.trim();
      const weekNumber = Math.max(1, Math.min(52, Number(modalRoot.querySelector('#em-week').value || 1)));
      const dayLabels = modalRoot.querySelector('#em-days').value.split(',').map((s) => s.trim()).filter(Boolean);
      const summary = modalRoot.querySelector('#em-sum').value.trim();
      try {
        const updated = await client.updateSubmissionMetadataCloud(sub, { title, weekNumber, dayLabels, summary });
        modalRoot.innerHTML = '';
        onUpdated(updated);
        onToast('Info kiriman berhasil diperbarui di Firebase & Spreadsheet.');
      } catch (err) {
        onToast(`Gagal memperbarui info: ${err && err.message ? err.message : err}`, 'err');
      }
    };
  }

  function openUserEditorModal({ modalRoot, client, existingUser = null, onDone, onToast }) {
    const isEdit = Boolean(existingUser);
    const allowed = new Set(
      isEdit && Array.isArray(existingUser.allowedPrograms)
        ? existingUser.allowedPrograms
        : ['revitalisasi', 'rehabilitasi', 'dok_harian', '0_50_100', 'custom'],
    );
    const roleVal = isEdit ? (existingUser.role || 'user') : 'user';
    const activeVal = isEdit ? (existingUser.active !== false) : true;

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:480px">
          <div class="row-between">
            <strong style="font-size:16px">${ico(isEdit ? 'edit' : 'plus', 18)} ${isEdit ? `Edit Akun @${esc(existingUser.username)}` : 'Tambah Akun Baru'}</strong>
            <button id="au-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="field"><label>Nama Lengkap</label><input id="au-name" class="input" value="${esc(isEdit ? existingUser.displayName : '')}" /></div>
          <div class="field"><label>Username (tanpa spasi)</label><input id="au-user" class="input" autocapitalize="none" value="${esc(isEdit ? existingUser.username : '')}" ${isEdit ? 'disabled' : ''} /></div>
          <div class="field"><label>${isEdit ? 'Kata Sandi Baru (kosongkan jika tetap)' : 'Kata Sandi *'}</label><input id="au-pass" class="input" placeholder="${isEdit ? 'Biarkan kosong jika tidak diubah' : 'Minimal 3 karakter'}" /></div>
          <div class="field">
            <label>Peran (Role)</label>
            <select id="au-role" class="input">
              <option value="user" ${roleVal === 'user' ? 'selected' : ''}>Pelaksana Lapangan (user)</option>
              <option value="admin" ${roleVal === 'admin' ? 'selected' : ''}>Admin Monitoring (admin)</option>
              <option value="superadmin" ${roleVal === 'superadmin' ? 'selected' : ''}>Superadmin (superadmin)</option>
            </select>
          </div>
          <div class="field" id="au-prog-wrap">
            <label>Akses Menu Laporan (khusus Pelaksana)</label>
            <div class="stack" style="gap:6px;padding:8px;border:1px solid var(--border);border-radius:12px;background:#F8FAFC">
              ${ALL_PROGRAM_OPTS.map((p) => `
                <label class="row" style="cursor:pointer;font-size:13.5px">
                  <input type="checkbox" data-au-prog="${esc(p.id)}" ${allowed.has(p.id) ? 'checked' : ''} style="width:18px;height:18px" />
                  <span>${esc(p.label)}</span>
                </label>`).join('')}
            </div>
          </div>
          <label class="row" style="cursor:pointer;font-size:13.5px">
            <input id="au-active" type="checkbox" ${activeVal ? 'checked' : ''} style="width:18px;height:18px" />
            <strong>Status Akun Aktif (Sudah Di-ACC)</strong>
          </label>
          <div id="au-err" class="alert-box alert-err hidden"></div>
          <button id="au-save" class="btn btn-primary btn-block">${ico('check', 16)} ${isEdit ? 'Simpan Perubahan Akun' : 'Simpan Akun Aktif'}</button>
        </div>
      </div>`;

    modalRoot.querySelector('#au-close').onclick = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#au-save').onclick = async () => {
      const displayName = modalRoot.querySelector('#au-name').value.trim();
      const username = isEdit ? existingUser.username : modalRoot.querySelector('#au-user').value.trim();
      const passInput = modalRoot.querySelector('#au-pass').value;
      const role = modalRoot.querySelector('#au-role').value;
      const active = modalRoot.querySelector('#au-active').checked;
      const errBox = modalRoot.querySelector('#au-err');

      if (!username || /\s/.test(username)) {
        errBox.textContent = 'Username wajib diisi tanpa spasi.';
        errBox.classList.remove('hidden');
        return;
      }
      if (!isEdit && passInput.length < 3) {
        errBox.textContent = 'Kata sandi minimal 3 karakter.';
        errBox.classList.remove('hidden');
        return;
      }
      const allowedPrograms = Array.from(modalRoot.querySelectorAll('[data-au-prog]'))
        .filter((cb) => cb.checked)
        .map((cb) => cb.getAttribute('data-au-prog'));

      const payload = isEdit
        ? {
            ...existingUser,
            displayName: displayName || username,
            password: passInput.length >= 1 ? passInput : existingUser.password,
            role,
            active,
            allowedPrograms,
          }
        : {
            displayName: displayName || username,
            username,
            password: passInput,
            role,
            active,
            allowedPrograms,
          };

      try {
        await client.upsertUserCloud(payload);
        modalRoot.innerHTML = '';
        onDone();
        onToast(isEdit ? `Akun @${username} berhasil diperbarui.` : `Akun @${username} berhasil dibuat.`);
      } catch (err) {
        errBox.textContent = String(err && err.message ? err.message : err);
        errBox.classList.remove('hidden');
      }
    };
  }

  function openChangePasswordModal({ modalRoot, client, usr, onDone, onToast }) {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:420px">
          <div class="row-between">
            <strong style="font-size:16px">Ubah Kata Sandi @${esc(usr.username)}</strong>
            <button id="cpw-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="field"><label>Kata Sandi Baru</label><input id="cpw-new" type="text" class="input" placeholder="Minimal 3 karakter" /></div>
          <div id="cpw-err" class="alert-box alert-err hidden"></div>
          <button id="cpw-save" class="btn btn-primary btn-block">Simpan Sandi Baru</button>
        </div>
      </div>`;
    modalRoot.querySelector('#cpw-close').onclick = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#cpw-save').onclick = async () => {
      const np = modalRoot.querySelector('#cpw-new').value;
      const errBox = modalRoot.querySelector('#cpw-err');
      if (!np || np.length < 3) {
        errBox.textContent = 'Kata sandi minimal 3 karakter.';
        errBox.classList.remove('hidden');
        return;
      }
      usr.password = np;
      await client.upsertUserCloud(usr);
      modalRoot.innerHTML = '';
      onDone();
      onToast(`Kata sandi @${usr.username} diperbarui!`);
    };
  }

  function getFilteredSubmissions() {
    const q = adminState.search.trim().toLowerCase();
    return adminState.submissions.filter((s) => {
      if (adminState.programFilter !== 'all' && s.programType !== adminState.programFilter) return false;
      if (adminState.userFilter !== 'all' && String(s.username || '').toLowerCase() !== adminState.userFilter.toLowerCase()) return false;
      if (q) {
        const hay = `${s.title || ''} ${s.username || ''} ${s.displayName || ''} ${s.programName || ''} ${s.summary || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function buildSubmissionCardsHtml(filteredSubs) {
    if (!filteredSubs.length) {
      return '<div class="muted" style="text-align:center;padding:16px">Belum ada laporan yang cocok dengan filter ini.</div>';
    }
    const usersByUname = new Map(adminState.users.map((x) => [String(x.username || '').toLowerCase(), x]));

    return filteredSubs.map((s, idx) => {
      const isNew = !adminState.readIds.has(s.id);
      const isToday = isSubToday(s);
      const isLate = isSubSusulan(s);
      const author = usersByUname.get(String(s.username || '').toLowerCase()) || { avatarType: 'male' };
      const avHtml = global.SiteIcons ? global.SiteIcons.renderUserAvatarHtml(author, 34) : '';
      const folderLinks = Object.entries(s.dayFolderUrls || {});
      const fileLinks = Object.entries(s.reportFileUrls || {});
      const photoCount = Math.max(
        Object.keys((s.payloadJson && s.payloadJson.photoThumbnails) || {}).filter((k) => !global.SiteApi.isSidecarPhotoKey(k)).length,
        Object.keys(s.photoDriveMap || {}).filter((k) => !global.SiteApi.isSidecarPhotoKey(k)).length,
      );

      return `
        <div class="card stack" style="padding:12px;gap:8px;${isNew ? 'border-color:#60A5FA;background:#F8FBFF' : ''}">
          <div class="row-between" style="align-items:flex-start">
            <div class="row" style="gap:9px;min-width:0;flex:1">
              <div style="width:34px;height:34px;border-radius:50%;overflow:hidden;flex-shrink:0;border:1.5px solid var(--border)">${avHtml}</div>
              <div style="min-width:0;flex:1">
                <strong style="font-size:14px;display:block">${esc(s.title || s.programName)}</strong>
                <div class="muted" style="font-size:12px">${esc(s.displayName || s.username)} (@${esc(s.username)}) • M${esc(s.weekNumber || 1)} • ${esc(s.deviceName || 'APK lama')}</div>
              </div>
            </div>
            <span class="badge badge-info" style="flex-shrink:0">${esc(s.programName || s.programType)}</span>
          </div>

          <div class="row-wrap" style="gap:5px">
            ${isNew ? '<span class="badge badge-info">BARU</span>' : ''}
            ${isToday ? '<span class="badge badge-ok">HARI INI</span>' : ''}
            ${isLate ? '<span class="badge badge-err">TERLAMBAT / SUSULAN</span>' : ''}
            <span class="muted" style="font-size:12px">${esc(s.summary || `${photoCount} foto`)} • ${esc(String(s.updatedAt || '').slice(0, 16).replace('T', ' '))}</span>
          </div>

          ${(folderLinks.length || fileLinks.length) ? `
            <div class="row-wrap" style="gap:6px">
              ${folderLinks.slice(0, 3).map(([lbl, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm" style="text-decoration:none;min-height:30px;padding:3px 8px;font-size:11.5px">${ico('folder', 13)} ${esc(lbl.split('/').slice(-2).join('/'))}</a>`).join('')}
              ${fileLinks.slice(0, 3).map(([lbl, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener" class="btn btn-soft btn-sm" style="text-decoration:none;min-height:30px;padding:3px 8px;font-size:11.5px">${ico('file', 13)} ${esc(lbl)}</a>`).join('')}
            </div>` : ''}

          <div class="row-wrap" style="gap:6px">
            <button class="btn btn-primary btn-sm" data-sub-review="${idx}">${ico('edit', 14)} Buka &amp; Periksa</button>
            <button class="btn btn-soft btn-sm" data-sub-gallery="${idx}">${ico('gallery', 14)} Galeri (${photoCount})</button>
            <button class="btn btn-amber btn-sm" data-sub-export="${idx}">${ico('download', 14)} Ekspor</button>
            <button class="btn btn-outline btn-sm" data-sub-meta="${idx}">Ubah Info</button>
            <button class="btn btn-danger btn-sm" data-sub-del="${idx}">${ico('trash', 14)}</button>
          </div>
        </div>`;
    }).join('');
  }

  function renderSubmissionListOnly(ctx) {
    const { rootEl, modalRoot, client, render, onOpenReview, onToast } = ctx;
    const host = rootEl.querySelector('#adm-sub-list');
    if (!host) return;
    const filteredSubs = getFilteredSubmissions();
    host.innerHTML = buildSubmissionCardsHtml(filteredSubs);

    host.querySelectorAll('[data-sub-review]').forEach((b) => {
      b.onclick = () => {
        const sub = filteredSubs[Number(b.getAttribute('data-sub-review'))];
        markSubRead(sub.id);
        if (onOpenReview) onOpenReview(sub);
      };
    });
    host.querySelectorAll('[data-sub-gallery]').forEach((b) => {
      b.onclick = () => {
        const sub = filteredSubs[Number(b.getAttribute('data-sub-gallery'))];
        markSubRead(sub.id);
        if (global.SiteSend && global.SiteSend.openPhotoGalleryModal) {
          global.SiteSend.openPhotoGalleryModal({
            modalRoot,
            client,
            sub,
            onUpdated: () => refreshAdminData(client, render),
            onToast,
          });
        }
      };
    });
    host.querySelectorAll('[data-sub-export]').forEach((b) => {
      b.onclick = () => {
        const sub = filteredSubs[Number(b.getAttribute('data-sub-export'))];
        markSubRead(sub.id);
        const photoCount = Math.max(
          Object.keys((sub.payloadJson && sub.payloadJson.photoThumbnails) || {}).filter((k) => !global.SiteApi.isSidecarPhotoKey(k)).length,
          Object.keys(sub.photoDriveMap || {}).filter((k) => !global.SiteApi.isSidecarPhotoKey(k)).length,
        );
        global.SiteExport.openExportModal({
          modalRoot,
          title: `${sub.programName || sub.programType} — ${sub.title}`,
          subtitle: `Pelaksana: ${sub.displayName || sub.username} • Minggu ${sub.weekNumber || 1}`,
          photoCount,
          onRun: ({ format, quality, maxBytes, scaleFactor }) => global.SiteExport.exportAdminSubmission(sub, {
            format,
            quality,
            maxBytes,
            scaleFactor,
            modalRoot,
            client,
          }),
        });
      };
    });
    host.querySelectorAll('[data-sub-meta]').forEach((b) => {
      b.onclick = () => {
        const sub = filteredSubs[Number(b.getAttribute('data-sub-meta'))];
        openEditSubmissionMetaModal({
          modalRoot,
          client,
          sub,
          onUpdated: () => refreshAdminData(client, render),
          onToast,
        });
      };
    });
    host.querySelectorAll('[data-sub-del]').forEach((b) => {
      b.onclick = async () => {
        const sub = filteredSubs[Number(b.getAttribute('data-sub-del'))];
        if (!confirm(`Hapus permanen laporan "${sub.title}" dari Firebase & Google Sheets?`)) return;
        await client.deleteSubmissionCloud(sub.id);
        refreshAdminData(client, render);
        onToast('Kiriman berhasil dihapus dari Firebase & Spreadsheet.');
      };
    });
  }

  function renderAdminDashboard(ctx) {
    const { rootEl, modalRoot, client, render, onSwitchToUserMode, onLogout, onToast } = ctx;
    if (!adminState.loadedOnce && !adminState.loading) {
      refreshAdminData(client, render);
    }
    startAdminPolling(ctx);

    const u = client.currentUser;
    const isSuper = client.isSuperAdmin(u);
    // Enforcement RBAC ketat: Admin non-superadmin TIDAK BOLEH masuk tab 'users'
    if (!isSuper && adminState.tab === 'users') adminState.tab = 'reports';

    const themeCls = isSuper ? 'theme-superadmin' : 'theme-admin';
    const panelTitle = isSuper ? 'Superadmin Panel' : 'Admin Monitoring';
    const pendingUsers = adminState.users.filter((x) => !x.active);
    const uCnt = unreadSubs().length;

    // Monitoring Kiriman Hari Ini
    const fieldUsers = adminState.users.filter((x) => x.active && String(x.role || 'user').toLowerCase() === 'user');
    const todaySubsByUser = new Map();
    for (const s of adminState.submissions) {
      if (isSubToday(s)) {
        const key = String(s.username || '').toLowerCase();
        if (!todaySubsByUser.has(key)) todaySubsByUser.set(key, s);
      }
    }
    const sentTodayUsers = fieldUsers.filter((x) => todaySubsByUser.has(String(x.username || '').toLowerCase()));
    const notSentTodayUsers = fieldUsers.filter((x) => !todaySubsByUser.has(String(x.username || '').toLowerCase()));

    // PRD G14: Gabungkan SELURUH akun dari Spreadsheet Siteengineer + Firebase DAN pengirim laporan yang sudah masuk
    const pelaksanaMap = new Map();
    for (const usr of adminState.users) {
      const un = String((usr && usr.username) || '').trim();
      if (!un) continue;
      const key = un.toLowerCase();
      const role = String((usr && usr.role) || 'user').toLowerCase();
      if (role === 'admin' || role === 'superadmin') continue;
      pelaksanaMap.set(key, {
        username: un,
        displayName: String((usr && usr.displayName) || un).trim(),
        active: usr.active !== false,
      });
    }
    for (const s of adminState.submissions) {
      const un = String((s && s.username) || '').trim();
      if (!un) continue;
      const key = un.toLowerCase();
      if (!pelaksanaMap.has(key)) {
        pelaksanaMap.set(key, {
          username: un,
          displayName: String((s && s.displayName) || un).trim(),
          active: true,
        });
      }
    }
    const pelaksanaFilterList = Array.from(pelaksanaMap.values())
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'id', { sensitivity: 'base' }));

    rootEl.innerHTML = `
      <div class="topbar ${themeCls}">
        <div class="topbar-title-wrap">
          <div class="topbar-title">${esc(panelTitle)} • ${esc(u.displayName || u.username)}</div>
          <div class="topbar-sub">${isSuper ? 'SUPERADMIN' : 'ADMIN'} • ${adminState.submissions.length} Laporan • ${adminState.users.length} Akun</div>
        </div>
        <button class="icon-btn" id="adm-bell" title="Notifikasi Laporan" style="position:relative">
          ${ico('bell', 18)}
          <span id="adm-bell-badge" class="bell-badge ${uCnt > 0 ? '' : 'hidden'}">${uCnt}</span>
        </button>
        <button class="icon-btn" id="adm-refresh" title="Segarkan">${ico('sync', 18)}</button>
        ${isSuper ? `<button class="icon-btn" id="adm-srv" title="Pengaturan Server">${ico('settings', 18)}</button>` : ''}
      </div>
      <div class="content">
        <div class="card hero-card ${themeCls} stack">
          <div class="row-between">
            <div>
              <div style="font-size:17px;font-weight:800">${isSuper ? 'Kendali Penuh & Pemantauan Real-Time' : 'Pemantauan Laporan Lapangan Real-Time'}</div>
              <div class="muted">Sinkron otomatis setiap 4 detik dengan HP Android &amp; iPhone</div>
            </div>
            <span class="badge" style="background:rgba(255,255,255,0.22);color:#fff">${isSuper ? 'SUPERADMIN' : 'ADMIN'}</span>
          </div>
          <div class="row-wrap">
            <button id="adm-to-user" class="btn btn-soft btn-sm">${ico('edit', 15)} Mode Input Pelaksana</button>
            <button id="adm-profile" class="btn btn-ghost-white btn-sm">${ico('user', 15)} Profil</button>
            <button id="adm-logout" class="btn btn-danger btn-sm">${ico('logout', 15)} Keluar</button>
          </div>
        </div>

        <div class="tabs">
          <button class="tab-btn ${adminState.tab === 'reports' ? 'active' : ''}" data-atab="reports">Laporan Masuk (${adminState.submissions.length})</button>
          ${isSuper ? `<button class="tab-btn ${adminState.tab === 'users' ? 'active' : ''}" data-atab="users">Kelola Akun ${pendingUsers.length ? `(${pendingUsers.length} ACC)` : `(${adminState.users.length})`}</button>` : ''}
          <button class="tab-btn ${adminState.tab === 'cloud' ? 'active' : ''}" data-atab="cloud">${isSuper ? 'Cloud & Firebase' : 'Status Cloud'}</button>
        </div>

        ${adminState.loading ? `<div class="card row"><span class="spinner spinner-dark"></span><span>Menarik data terbaru dari Firebase &amp; Google Sheets...</span></div>` : ''}

        ${adminState.tab === 'reports' ? `
          <!-- Monitoring Kiriman Hari Ini -->
          <div class="card stack" style="padding:12px">
            <div class="row-between" style="cursor:pointer" id="adm-mon-toggle">
              <strong style="font-size:13.5px">${ico('calendar', 16)} Monitoring Kiriman Hari Ini (${sentTodayUsers.length}/${fieldUsers.length} pelaksana)</strong>
              <span class="badge ${notSentTodayUsers.length === 0 ? 'badge-ok' : 'badge-warn'}">${adminState.monitorExpanded ? 'Tutup ▲' : 'Buka ▼'}</span>
            </div>
            ${adminState.monitorExpanded ? `
              <div class="stack" style="gap:8px;margin-top:4px">
                <div>
                  <div class="muted" style="font-size:11.5px;font-weight:700;color:var(--ok);margin-bottom:4px">SUDAH KIRIM HARI INI (${sentTodayUsers.length})</div>
                  <div class="row-wrap">
                    ${sentTodayUsers.length ? sentTodayUsers.map((usr) => {
                      const s = todaySubsByUser.get(String(usr.username || '').toLowerCase());
                      const hhmm = s ? String(s.updatedAt || '').slice(11, 16) : '';
                      return `<button type="button" class="btn btn-sm" style="background:var(--ok-bg);color:var(--ok);min-height:30px;padding:4px 9px;font-size:12px" data-mon-sent="${esc(usr.username)}">${ico('check', 13)} ${esc(usr.displayName)} (${hhmm})</button>`;
                    }).join('') : '<span class="muted" style="font-size:12px">Belum ada pelaksana yang mengirim hari ini.</span>'}
                  </div>
                </div>
                <div>
                  <div class="muted" style="font-size:11.5px;font-weight:700;color:var(--err);margin-bottom:4px">BELUM KIRIM HARI INI (${notSentTodayUsers.length})</div>
                  <div class="row-wrap">
                    ${notSentTodayUsers.length ? notSentTodayUsers.map((usr) => `<button type="button" class="btn btn-sm" style="background:var(--err-bg);color:var(--err);min-height:30px;padding:4px 9px;font-size:12px" data-mon-miss="${esc(usr.id)}">${esc(usr.displayName)} (@${esc(usr.username)})</button>`).join('') : '<span class="badge badge-ok">Semua pelaksana sudah melapor hari ini!</span>'}
                  </div>
                </div>
              </div>` : ''}
          </div>

          <!-- Filter Cari + Program + @username (tanpa kehilangan fokus!) -->
          <div class="card stack" style="padding:12px">
            <input id="adm-search" class="input" placeholder="Cari sekolah, judul, nama pelaksana, atau catatan..." value="${esc(adminState.search)}" />
            <div class="row-wrap">
              <select id="adm-prog" class="input" style="flex:1;min-width:140px">
                <option value="all" ${adminState.programFilter === 'all' ? 'selected' : ''}>Semua Program</option>
                <option value="revitalisasi" ${adminState.programFilter === 'revitalisasi' ? 'selected' : ''}>Revitalisasi</option>
                <option value="rehabilitasi" ${adminState.programFilter === 'rehabilitasi' ? 'selected' : ''}>Rehabilitasi</option>
                <option value="dok_harian" ${adminState.programFilter === 'dok_harian' ? 'selected' : ''}>Dok. Harian</option>
                <option value="0_50_100" ${adminState.programFilter === '0_50_100' ? 'selected' : ''}>0% 50% 100%</option>
                <option value="custom" ${adminState.programFilter === 'custom' ? 'selected' : ''}>Custom</option>
              </select>
              <select id="adm-user-filter" class="input" style="flex:1;min-width:140px">
                <option value="all" ${adminState.userFilter === 'all' ? 'selected' : ''}>Semua Pelaksana (${pelaksanaFilterList.length})</option>
                ${pelaksanaFilterList.map((p) => {
                  const lbl = p.displayName && p.displayName.toLowerCase() !== p.username.toLowerCase()
                    ? `${p.displayName} (@${p.username})${p.active ? '' : ' [Nonaktif]'}`
                    : `@${p.username}${p.active ? '' : ' [Nonaktif]'}`;
                  const sel = adminState.userFilter.toLowerCase() === p.username.toLowerCase() ? 'selected' : '';
                  return `<option value="${esc(p.username)}" ${sel}>${esc(lbl)}</option>`;
                }).join('')}
              </select>
            </div>
          </div>

          <div id="adm-sub-list" class="stack"></div>
        ` : adminState.tab === 'users' && isSuper ? `
          ${pendingUsers.length ? `
            <div class="card stack" style="background:#FFF7ED;border-color:#FDBA74">
              <strong style="color:#C2410C;font-size:14px">${ico('warn', 16)} Menunggu Persetujuan Superadmin (${pendingUsers.length})</strong>
              ${pendingUsers.map((pu) => `
                <div class="row-between" style="background:#fff;padding:8px 10px;border-radius:10px;border:1px solid #FED7AA">
                  <div>
                    <strong>${esc(pu.displayName)}</strong> <span class="muted">(@${esc(pu.username)})</span>
                  </div>
                  <button class="btn btn-success btn-sm" data-toggle-usr="${esc(pu.id)}">${ico('check', 14)} ACC / Aktifkan</button>
                </div>`).join('')}
            </div>` : ''}

          <div class="card stack">
            <div class="row-between">
              <strong>${ico('users', 16)} Daftar Akun (${adminState.users.length})</strong>
              <button id="adm-add-user" class="btn btn-primary btn-sm">+ Tambah Akun</button>
            </div>
            <div class="stack">
              ${adminState.users
                .slice()
                .sort((a, b) => Number(a.active) - Number(b.active))
                .map((usr) => {
                  const lowUn = String(usr.username || '').toLowerCase();
                  const isProtected = lowUn === 'admin' || lowUn === 'superadmin' || usr.id === u.id;
                  const avHtml = global.SiteIcons ? global.SiteIcons.renderUserAvatarHtml(usr, 40) : '';
                  const allowCount = Array.isArray(usr.allowedPrograms) ? usr.allowedPrograms.length : 5;
                  return `
                    <div class="list-item" style="flex-direction:column;align-items:stretch">
                      <div class="row-between">
                        <div class="row" style="gap:10px;cursor:pointer" data-bio-usr="${esc(usr.id)}" title="Lihat & Edit Biodata/Avatar">
                          <div style="width:40px;height:40px;border-radius:50%;overflow:hidden;border:2px solid var(--primary-soft);flex-shrink:0">${avHtml}</div>
                          <div>
                            <strong>${esc(usr.displayName)} (@${esc(usr.username)})</strong>
                            <div class="muted" style="font-size:12px">Role: <strong>${esc(usr.role)}</strong> • Akses: ${usr.role === 'user' ? `${allowCount} menu` : 'Penuh'}</div>
                          </div>
                        </div>
                        <span class="badge ${usr.active ? 'badge-ok' : 'badge-warn'}">${usr.active ? 'Aktif' : 'Menunggu ACC'}</span>
                      </div>
                      <div class="row-wrap">
                        <button class="btn btn-soft btn-sm" data-edit-usr="${esc(usr.id)}">${ico('edit', 14)} Edit &amp; Akses</button>
                        <button class="btn ${usr.active ? 'btn-outline' : 'btn-success'} btn-sm" data-toggle-usr="${esc(usr.id)}">${usr.active ? 'Nonaktifkan' : 'ACC / Aktifkan'}</button>
                        <button class="btn btn-outline btn-sm" data-reset-pwd="${esc(usr.id)}">Ubah Sandi</button>
                        ${!isProtected ? `<button class="btn btn-danger btn-sm" data-del-usr="${esc(usr.id)}">${ico('trash', 14)} Hapus</button>` : '<span class="muted" style="font-size:11px;align-self:center">Akun terlindungi</span>'}
                      </div>
                    </div>`;
                }).join('')}
            </div>
          </div>
        ` : `
          <!-- Tab Cloud & Firebase (Superadmin: penuh | Admin: read-only Status Cloud) -->
          <div class="card stack">
            <div class="row-between">
              <strong>${ico('cloud', 18)} ${isSuper ? 'Cloud, Firebase & Google Drive' : 'Status Koneksi Cloud (Read-Only)'}</strong>
              <span class="badge badge-ok">Spreadsheet Resmi: Siteengineer</span>
            </div>
            <div class="muted" style="font-size:12.5px">
              Firebase: <code>${esc(client.firebaseDbUrl)}</code><br/>
              Apps Script: <code>${esc(client.appsScriptUrl.slice(0, 64))}${client.appsScriptUrl.length > 64 ? '...' : ''}</code>
            </div>

            ${adminState.cloudTestResult ? `
              <div class="alert-box ${adminState.cloudTestResult.firebaseOk ? 'alert-ok' : 'alert-err'}">${esc(adminState.cloudTestResult.firebaseMsg)}</div>
              <div class="alert-box ${adminState.cloudTestResult.sheetsOk ? 'alert-ok' : 'alert-err'}">${esc(adminState.cloudTestResult.sheetsMsg)}</div>` : ''}

            <div class="row-wrap">
              <button id="cld-test" class="btn btn-primary btn-sm">${ico('sync', 14)} Tes Koneksi Cloud</button>
              <button id="cld-proto" class="btn btn-soft btn-sm">${ico('sparkle', 14)} Uji Prototype</button>
              ${isSuper ? `
                <button id="cld-org-drive" class="btn btn-amber btn-sm">${ico('folder', 14)} Rapikan Folder Drive Sekarang</button>
                <button id="cld-fmt-sheet" class="btn btn-outline btn-sm">${ico('file', 14)} Rapikan Tabel Spreadsheet</button>
              ` : ''}
            </div>
          </div>

          ${isSuper ? `
            <div class="card stack">
              <strong style="font-size:14px">${ico('settings', 16)} Konfigurasi Server (Superadmin)</strong>
              <div class="field"><label>URL Firebase Realtime Database</label><input id="cld-fb" class="input" value="${esc(client.firebaseDbUrl)}" /></div>
              <div class="field"><label>Firebase Auth Token (Opsional)</label><input id="cld-fbtok" class="input" value="${esc(client.firebaseAuthToken || '')}" placeholder="Kosongkan jika tanpa auth token" /></div>
              <div class="field"><label>URL Google Apps Script (/exec)</label><input id="cld-gs" class="input" value="${esc(client.appsScriptUrl)}" /></div>
              <div class="row-wrap">
                <button id="cld-save" class="btn btn-primary" style="flex:1">${ico('check', 16)} Simpan Konfigurasi</button>
                <button id="cld-copy-pkg" class="btn btn-outline" style="flex:1">${ico('copy', 15)} Salin Paket Koneksi HP Lain</button>
              </div>
              <button id="cld-copy-gs" class="btn btn-soft btn-block">${ico('file', 15)} Salin Panduan &amp; Snippet Code.gs</button>
            </div>` : ''}
        `}
      </div>`;

    rootEl.querySelector('#adm-bell').onclick = () => openNotificationsModal(ctx);
    rootEl.querySelector('#adm-refresh').onclick = () => refreshAdminData(client, render);
    const srvBtn = rootEl.querySelector('#adm-srv');
    if (srvBtn) srvBtn.onclick = () => global.SiteModals.openServerSettingsModal({ modalRoot, client, onSaved: render, onToast });
    rootEl.querySelector('#adm-to-user').onclick = () => { stopAdminPolling(); onSwitchToUserMode(); };
    rootEl.querySelector('#adm-profile').onclick = () => global.SiteModals.openProfileModal({ modalRoot, client, onSaved: render, onToast });
    rootEl.querySelector('#adm-logout').onclick = () => { stopAdminPolling(); onLogout(); };
    rootEl.querySelectorAll('[data-atab]').forEach((b) => {
      b.onclick = () => { adminState.tab = b.getAttribute('data-atab'); render(); };
    });

    if (adminState.tab === 'reports') {
      renderSubmissionListOnly(ctx);

      rootEl.querySelector('#adm-mon-toggle').onclick = () => {
        adminState.monitorExpanded = !adminState.monitorExpanded;
        render();
      };
      rootEl.querySelectorAll('[data-mon-sent]').forEach((b) => {
        b.onclick = () => {
          const uname = b.getAttribute('data-mon-sent');
          adminState.userFilter = adminState.userFilter === uname ? 'all' : uname;
          const uf = rootEl.querySelector('#adm-user-filter');
          if (uf) uf.value = adminState.userFilter;
          renderSubmissionListOnly(ctx);
        };
      });
      rootEl.querySelectorAll('[data-mon-miss]').forEach((b) => {
        b.onclick = () => {
          const usr = adminState.users.find((x) => x.id === b.getAttribute('data-mon-miss'));
          if (usr && global.SiteSend) {
            global.SiteSend.openBiodataModal({ modalRoot, client, user: usr, canEdit: isSuper, onSaved: () => refreshAdminData(client, render), onToast });
          }
        };
      });

      // Filter tanpa full render + debounce 120ms -> mengetik mulus & fokus input terjaga 100% (PRD G15)
      rootEl.querySelector('#adm-search').oninput = (e) => {
        adminState.search = e.target.value;
        clearTimeout(adminState.searchTimer);
        adminState.searchTimer = setTimeout(() => renderSubmissionListOnly(ctx), 120);
      };
      rootEl.querySelector('#adm-prog').onchange = (e) => {
        adminState.programFilter = e.target.value;
        renderSubmissionListOnly(ctx);
      };
      rootEl.querySelector('#adm-user-filter').onchange = (e) => {
        adminState.userFilter = e.target.value;
        renderSubmissionListOnly(ctx);
      };
    } else if (adminState.tab === 'users' && isSuper) {
      rootEl.querySelector('#adm-add-user').onclick = () => openUserEditorModal({
        modalRoot,
        client,
        onDone: () => refreshAdminData(client, render),
        onToast,
      });
      rootEl.querySelectorAll('[data-bio-usr]').forEach((el) => {
        el.onclick = () => {
          const usr = adminState.users.find((x) => x.id === el.getAttribute('data-bio-usr'));
          if (usr && global.SiteSend) {
            global.SiteSend.openBiodataModal({ modalRoot, client, user: usr, canEdit: true, onSaved: () => refreshAdminData(client, render), onToast });
          }
        };
      });
      rootEl.querySelectorAll('[data-edit-usr]').forEach((b) => {
        b.onclick = () => {
          const usr = adminState.users.find((x) => x.id === b.getAttribute('data-edit-usr'));
          if (usr) openUserEditorModal({ modalRoot, client, existingUser: usr, onDone: () => refreshAdminData(client, render), onToast });
        };
      });
      rootEl.querySelectorAll('[data-toggle-usr]').forEach((b) => {
        b.onclick = async () => {
          const usr = adminState.users.find((x) => x.id === b.getAttribute('data-toggle-usr'));
          if (!usr) return;
          usr.active = !usr.active;
          await client.upsertUserCloud(usr);
          refreshAdminData(client, render);
          onToast(`Status akun @${usr.username} diubah menjadi ${usr.active ? 'Aktif' : 'Nonaktif'}.`);
        };
      });
      rootEl.querySelectorAll('[data-reset-pwd]').forEach((b) => {
        b.onclick = () => {
          const usr = adminState.users.find((x) => x.id === b.getAttribute('data-reset-pwd'));
          if (usr) openChangePasswordModal({ modalRoot, client, usr, onDone: () => refreshAdminData(client, render), onToast });
        };
      });
      rootEl.querySelectorAll('[data-del-usr]').forEach((b) => {
        b.onclick = async () => {
          const usr = adminState.users.find((x) => x.id === b.getAttribute('data-del-usr'));
          if (!usr || !confirm(`Hapus permanen akun @${usr.username}?`)) return;
          try {
            await client.deleteUserCloud(usr.id, usr.username);
            refreshAdminData(client, render);
            onToast(`Akun @${usr.username} dihapus.`);
          } catch (err) {
            onToast(String(err && err.message ? err.message : err), 'err');
          }
        };
      });
    } else if (adminState.tab === 'cloud') {
      rootEl.querySelector('#cld-test').onclick = async () => {
        adminState.cloudTestResult = await client.testConnections();
        render();
        onToast('Pengujian koneksi Cloud selesai.');
      };
      rootEl.querySelector('#cld-proto').onclick = () => {
        if (global.SiteSend) global.SiteSend.openPrototypeSendModal({ modalRoot, client, onToast });
      };
      if (isSuper) {
        rootEl.querySelector('#cld-org-drive').onclick = async () => {
          try {
            const res = await client.organizeDriveFolders();
            onToast((res && res.message) || 'Folder Google Drive berhasil dirapikan!');
          } catch (err) {
            onToast(`Gagal merapikan Drive: ${err && err.message ? err.message : err}`, 'err');
          }
        };
        rootEl.querySelector('#cld-fmt-sheet').onclick = async () => {
          try {
            const res = await client.formatSpreadsheet();
            onToast((res && res.message) || 'Tabel Google Spreadsheet berhasil dirapikan!');
          } catch (err) {
            onToast(`Gagal merapikan Spreadsheet: ${err && err.message ? err.message : err}`, 'err');
          }
        };
        rootEl.querySelector('#cld-save').onclick = async () => {
          await client.saveServerUrls({
            firebaseDbUrl: rootEl.querySelector('#cld-fb').value,
            firebaseAuthToken: rootEl.querySelector('#cld-fbtok').value,
            appsScriptUrl: rootEl.querySelector('#cld-gs').value,
          });
          onToast('Konfigurasi Cloud & Firebase disimpan.');
          render();
        };
        rootEl.querySelector('#cld-copy-pkg').onclick = async () => {
          const fb = rootEl.querySelector('#cld-fb').value.trim();
          const tok = rootEl.querySelector('#cld-fbtok').value.trim();
          const gs = global.SiteApi.normalizeAppsScriptUrl(rootEl.querySelector('#cld-gs').value.trim());
          const pkg = `SHEET_URL=${gs}\nFIREBASE_URL=${fb}${tok ? `\nFIREBASE_AUTH=${tok}` : ''}`;
          try {
            await navigator.clipboard.writeText(pkg);
            onToast('Paket koneksi untuk HP lain disalin ke clipboard!');
          } catch (_) {
            prompt('Salin paket koneksi:', pkg);
          }
        };
        rootEl.querySelector('#cld-copy-gs').onclick = async () => {
          const snippet = [
            '// SiteReport Pro — Google Apps Script Bridge (Siteengineer)',
            '// Deploy Web App: Execute as Me | Who has access: Anyone',
            `// Endpoint aktif: ${client.appsScriptUrl}`,
            '// Aksi didukung: ping, getUsers, login, registerUser, upsertUser, deleteUser, resetPassword,',
            '//   getSubmissions, pushSubmission, deleteSubmission, uploadPhoto, downloadPhoto,',
            '//   organizeDriveFolders, formatSpreadsheet.',
            '// Sumber lengkap: google_sheets_script_Code.gs pada repositori proyek.',
          ].join('\n');
          try {
            await navigator.clipboard.writeText(snippet);
            onToast('Ringkasan & panduan Code.gs disalin ke clipboard!');
          } catch (_) {
            prompt('Salin panduan Code.gs:', snippet);
          }
        };
      }
    }
  }

  global.SiteAdmin = {
    renderAdminDashboard,
    stopPolling: stopAdminPolling,
    resetCache: () => {
      stopAdminPolling();
      adminState.loadedOnce = false;
      adminState.submissions = [];
      adminState.users = [];
      adminState.seenMap.clear();
    },
  };
})(window);
