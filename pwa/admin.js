/* Dashboard Admin & Superadmin PWA — Pantau Laporan Masuk, Galeri Foto HD, ACC & Kelola User */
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

  const adminState = {
    tab: 'reports', // 'reports' | 'users'
    programFilter: 'all',
    search: '',
    submissions: [],
    users: [],
    loading: false,
    loadedOnce: false,
  };

  async function refreshAdminData(client, render) {
    adminState.loading = true;
    render();
    try {
      const [subs, users] = await Promise.all([
        client.fetchSubmissions(),
        client.fetchAllUsers(),
      ]);
      adminState.submissions = subs;
      adminState.users = users;
      adminState.loadedOnce = true;
    } catch (_) {}
    adminState.loading = false;
    render();
  }

  function openSubmissionDetailModal({ modalRoot, client, sub, onDeleted, onToast }) {
    const thumbs = (sub.payloadJson && sub.payloadJson.photoThumbnails) || {};
    const driveMap = sub.photoDriveMap || {};
    const keys = Array.from(new Set([
      ...Object.keys(thumbs),
      ...Object.keys(driveMap).map((k) => k.replace(/\.(jpe?g|png)$/i, '')),
    ]));
    const folderLinks = Object.entries(sub.dayFolderUrls || {});

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:560px">
          <div class="row-between">
            <strong style="font-size:15px">📋 ${esc(sub.title || sub.programName)}</strong>
            <button id="sd-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="muted">
            Pelaksana: <strong>${esc(sub.displayName || sub.username)} (@${esc(sub.username)})</strong><br/>
            Program: <strong>${esc(sub.programName || sub.programType)}</strong> • Minggu ${esc(sub.weekNumber || 1)}<br/>
            Perangkat: <strong>${esc(sub.deviceName || sub.deviceId || 'APK versi lama')}</strong><br/>
            Diperbarui: ${esc(String(sub.updatedAt || '').slice(0, 16).replace('T', ' '))}
          </div>
          ${folderLinks.length ? `
            <div class="row-wrap">
              ${folderLinks.map(([lbl, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm" style="text-decoration:none">📁 Drive: ${esc(lbl.split('/').slice(-2).join('/'))}</a>`).join('')}
            </div>` : ''}
          <strong style="font-size:13px">🖼️ Galeri Foto Kiriman (${keys.length})</strong>
          <div class="slot-grid" id="sd-gallery">
            ${keys.length ? keys.map((k) => {
              const b64 = thumbs[k];
              const dId = driveMap[k] || driveMap[`${k}.jpg`] || '';
              return `
                <div class="slot-card filled">
                  <div class="slot-thumb" data-hd-id="${esc(dId)}" data-slot="${esc(k)}">
                    ${b64 ? `<img src="data:image/jpeg;base64,${b64}" alt="${esc(k)}" />` : `<div class="slot-empty">Ketuk untuk muat HD<br/><strong>${esc(k)}</strong></div>`}
                  </div>
                  <div class="slot-body"><div class="slot-title">${esc(k)}</div></div>
                </div>`;
            }).join('') : '<div class="muted">Tidak ada foto terlampir pada kiriman ini.</div>'}
          </div>
          <div class="row-wrap" style="margin-top:4px">
            <button id="sd-exp-pdf" class="btn btn-amber btn-sm" style="flex:1">📄 Unduh PDF</button>
            <button id="sd-exp-xls" class="btn btn-outline btn-sm" style="flex:1">📊 Unduh Excel</button>
          </div>
          <div class="row-between" style="margin-top:6px">
            <button id="sd-del" class="btn btn-danger btn-sm">🗑️ Hapus Kiriman Ini</button>
            <button id="sd-close2" class="btn btn-primary btn-sm">Tutup</button>
          </div>
        </div>
      </div>`;

    const close = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#sd-close').onclick = close;
    modalRoot.querySelector('#sd-close2').onclick = close;
    modalRoot.querySelector('#sd-exp-pdf').onclick = () => global.SiteExport.exportAdminSubmission(sub, { format: 'pdf', modalRoot, client });
    modalRoot.querySelector('#sd-exp-xls').onclick = () => global.SiteExport.exportAdminSubmission(sub, { format: 'xls', modalRoot, client });
    modalRoot.querySelectorAll('[data-hd-id]').forEach((el) => {
      el.onclick = async () => {
        const fid = el.getAttribute('data-hd-id');
        if (!fid) return;
        el.innerHTML = '<span class="spinner spinner-dark"></span>';
        const src = await client.downloadPhotoFromDrive(fid);
        if (src) {
          el.innerHTML = `<img src="${src}" alt="HD" />`;
        } else {
          el.innerHTML = '<div class="slot-empty">Gagal unduh Drive</div>';
        }
      };
    });
    modalRoot.querySelector('#sd-del').onclick = async () => {
      if (!confirm(`Hapus laporan "${sub.title}" dari Cloud?`)) return;
      await client.deleteSubmissionCloud(sub.id);
      close();
      onDeleted();
      onToast('Kiriman berhasil dihapus dari Cloud.');
    };
  }

  function openAddUserModal({ modalRoot, client, onDone, onToast }) {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="row-between">
            <strong style="font-size:16px">➕ Tambah Akun Baru</strong>
            <button id="au-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="field"><label>Nama Lengkap</label><input id="au-name" class="input" /></div>
          <div class="field"><label>Username</label><input id="au-user" class="input" autocapitalize="none" /></div>
          <div class="field"><label>Kata Sandi</label><input id="au-pass" class="input" /></div>
          <div class="field">
            <label>Role</label>
            <select id="au-role" class="input">
              <option value="user">Pelaksana Lapangan (user)</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <button id="au-save" class="btn btn-primary btn-block">Simpan Akun Aktif</button>
        </div>
      </div>`;
    modalRoot.querySelector('#au-close').onclick = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#au-save').onclick = async () => {
      const displayName = modalRoot.querySelector('#au-name').value.trim();
      const username = modalRoot.querySelector('#au-user').value.trim();
      const password = modalRoot.querySelector('#au-pass').value;
      const role = modalRoot.querySelector('#au-role').value;
      if (!username || !password) return;
      await client.upsertUserCloud({ displayName: displayName || username, username, password, role, active: true });
      modalRoot.innerHTML = '';
      onDone();
      onToast(`Akun @${username} berhasil dibuat.`);
    };
  }

  function renderAdminDashboard({ rootEl, modalRoot, client, render, onSwitchToUserMode, onLogout, onToast, toastHtml }) {
    if (!adminState.loadedOnce && !adminState.loading) {
      refreshAdminData(client, render);
    }
    const u = client.currentUser;
    const q = adminState.search.trim().toLowerCase();
    const filteredSubs = adminState.submissions.filter((s) => {
      if (adminState.programFilter !== 'all' && s.programType !== adminState.programFilter) return false;
      if (q) {
        const hay = `${s.title || ''} ${s.username || ''} ${s.displayName || ''} ${s.programName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const pendingUsersCount = adminState.users.filter((x) => !x.active).length;

    rootEl.innerHTML = `
      <div class="topbar">
        <div class="topbar-title-wrap">
          <div class="topbar-title">Admin Panel • ${esc(u.displayName || u.username)}</div>
          <div class="topbar-sub">${esc(u.role.toUpperCase())} • ${adminState.submissions.length} Laporan • ${adminState.users.length} Akun</div>
        </div>
        <button class="icon-btn" id="adm-refresh" title="Segarkan">🔄</button>
        <button class="icon-btn" id="adm-srv" title="Server">⚙️</button>
      </div>
      <div class="content">
        ${toastHtml}
        <div class="card hero-card stack">
          <div class="row-between">
            <div>
              <div style="font-size:17px;font-weight:800">Pemantauan Cloud Real-Time</div>
              <div class="muted">Pantau kiriman dari HP Android &amp; iPhone PWA secara bersamaan</div>
            </div>
            <span class="badge badge-ok" style="background:rgba(255,255,255,0.2);color:#fff">${esc(u.role)}</span>
          </div>
          <div class="row-wrap">
            <button id="adm-to-user" class="btn btn-soft btn-sm">📝 Mode Input Pelaksana</button>
            <button id="adm-logout" class="btn btn-danger btn-sm">Keluar</button>
          </div>
        </div>

        <div class="tabs">
          <button class="tab-btn ${adminState.tab === 'reports' ? 'active' : ''}" data-atab="reports">Laporan Masuk (${adminState.submissions.length})</button>
          <button class="tab-btn ${adminState.tab === 'users' ? 'active' : ''}" data-atab="users">Kelola Akun ${pendingUsersCount ? `(${pendingUsersCount} ACC)` : `(${adminState.users.length})`}</button>
        </div>

        ${adminState.loading ? `<div class="card row"><span class="spinner spinner-dark"></span><span>Menarik data terbaru dari Firebase...</span></div>` : ''}

        ${adminState.tab === 'reports' ? `
          <div class="card stack">
            <div class="row">
              <input id="adm-search" class="input" placeholder="Cari sekolah, nama pelaksana..." value="${esc(adminState.search)}" />
              <select id="adm-prog" class="input" style="max-width:165px">
                <option value="all" ${adminState.programFilter === 'all' ? 'selected' : ''}>Semua Program</option>
                <option value="revitalisasi" ${adminState.programFilter === 'revitalisasi' ? 'selected' : ''}>Revitalisasi</option>
                <option value="rehabilitasi" ${adminState.programFilter === 'rehabilitasi' ? 'selected' : ''}>Rehabilitasi</option>
                <option value="dok_harian" ${adminState.programFilter === 'dok_harian' ? 'selected' : ''}>Dok. Harian</option>
                <option value="0_50_100" ${adminState.programFilter === '0_50_100' ? 'selected' : ''}>0% 50% 100%</option>
                <option value="custom" ${adminState.programFilter === 'custom' ? 'selected' : ''}>Custom</option>
              </select>
            </div>
            <div class="stack">
              ${filteredSubs.length ? filteredSubs.map((s, idx) => `
                <div class="list-item" style="flex-direction:column;align-items:stretch;cursor:pointer" data-open-sub="${idx}">
                  <div class="row-between">
                    <strong style="font-size:14px">${esc(s.title || s.programName)}</strong>
                    <span class="badge badge-info">${esc(s.programName || s.programType)}</span>
                  </div>
                  <div class="muted">👤 ${esc(s.displayName || s.username)} (@${esc(s.username)}) • M${esc(s.weekNumber || 1)} • ${esc(s.deviceName || 'APK lama')}</div>
                  <div class="row-between">
                    <span class="muted">${esc(s.summary || '')}</span>
                    <span class="muted">${esc(String(s.updatedAt || '').slice(0, 16).replace('T', ' '))}</span>
                  </div>
                </div>`).join('') : '<div class="muted">Belum ada laporan yang cocok.</div>'}
            </div>
          </div>
        ` : `
          <div class="card stack">
            <div class="row-between">
              <strong>Daftar Akun (${adminState.users.length})</strong>
              <button id="adm-add-user" class="btn btn-primary btn-sm">+ Tambah Akun</button>
            </div>
            <div class="stack">
              ${adminState.users
                .slice()
                .sort((a, b) => Number(a.active) - Number(b.active))
                .map((usr) => `
                  <div class="list-item" style="flex-direction:column;align-items:stretch">
                    <div class="row-between">
                      <strong>${esc(usr.displayName)} (@${esc(usr.username)})</strong>
                      <span class="badge ${usr.active ? 'badge-ok' : 'badge-warn'}">${usr.active ? 'Aktif' : 'Menunggu ACC'}</span>
                    </div>
                    <div class="muted">Role: ${esc(usr.role)}</div>
                    <div class="row-wrap">
                      <button class="btn ${usr.active ? 'btn-outline' : 'btn-success'} btn-sm" data-toggle-usr="${esc(usr.id)}">${usr.active ? 'Nonaktifkan' : '✅ ACC / Aktifkan'}</button>
                      <button class="btn btn-soft btn-sm" data-reset-pwd="${esc(usr.id)}">🔑 Ubah Sandi</button>
                      ${usr.id !== u.id ? `<button class="btn btn-danger btn-sm" data-del-usr="${esc(usr.id)}">Hapus</button>` : ''}
                    </div>
                  </div>`).join('')}
            </div>
          </div>
        `}
      </div>`;

    rootEl.querySelector('#adm-refresh').onclick = () => refreshAdminData(client, render);
    rootEl.querySelector('#adm-srv').onclick = () => global.SiteModals.openServerSettingsModal({ modalRoot, client, onSaved: render, onToast });
    rootEl.querySelector('#adm-to-user').onclick = onSwitchToUserMode;
    rootEl.querySelector('#adm-logout').onclick = onLogout;
    rootEl.querySelectorAll('[data-atab]').forEach((b) => {
      b.onclick = () => { adminState.tab = b.getAttribute('data-atab'); render(); };
    });

    if (adminState.tab === 'reports') {
      rootEl.querySelector('#adm-search').oninput = (e) => { adminState.search = e.target.value; render(); };
      rootEl.querySelector('#adm-prog').onchange = (e) => { adminState.programFilter = e.target.value; render(); };
      rootEl.querySelectorAll('[data-open-sub]').forEach((el) => {
        el.onclick = () => {
          const sub = filteredSubs[Number(el.getAttribute('data-open-sub'))];
          openSubmissionDetailModal({
            modalRoot,
            client,
            sub,
            onDeleted: () => refreshAdminData(client, render),
            onToast,
          });
        };
      });
    } else {
      rootEl.querySelector('#adm-add-user').onclick = () => openAddUserModal({
        modalRoot,
        client,
        onDone: () => refreshAdminData(client, render),
        onToast,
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
        b.onclick = async () => {
          const usr = adminState.users.find((x) => x.id === b.getAttribute('data-reset-pwd'));
          if (!usr) return;
          const np = prompt(`Masukkan kata sandi baru untuk @${usr.username}:`);
          if (!np) return;
          usr.password = np;
          await client.upsertUserCloud(usr);
          refreshAdminData(client, render);
          onToast(`Kata sandi @${usr.username} diperbarui!`);
        };
      });
      rootEl.querySelectorAll('[data-del-usr]').forEach((b) => {
        b.onclick = async () => {
          const usr = adminState.users.find((x) => x.id === b.getAttribute('data-del-usr'));
          if (!usr || !confirm(`Hapus permanen akun @${usr.username}?`)) return;
          await client.deleteUserCloud(usr.id);
          refreshAdminData(client, render);
          onToast(`Akun @${usr.username} dihapus.`);
        };
      });
    }
  }

  global.SiteAdmin = { renderAdminDashboard, resetCache: () => { adminState.loadedOnce = false; } };
})(window);
