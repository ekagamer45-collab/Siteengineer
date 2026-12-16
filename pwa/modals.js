/* Dialog Interaktif: TTD Digital (Kanvas + Upload), Kelola Ruang & Preset, Pulihkan Multi-Device, Profil, Server & Program Custom */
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

  /** Dialog TTD Ketua P2SP / Pengawas (Persis SignatureDialog di Android) */
  function openSignatureModal({ modalRoot, client, isKetua, onSaved, onToast }) {
    const title = isKetua ? 'TTD Ketua P2SP (Kiri)' : 'TTD Pengawas (Kanan)';
    const rev = client.workspace.revitalisasi;
    const mode = isKetua ? (rev.sigKetuaMode || 'default') : (rev.sigPengawasMode || 'default');
    const slotId = isKetua ? 'ttd_ketua' : 'ttd_pengawas';
    const curEntry = client.workspace.photos[global.SiteApi.photoManifestKey('revit', `${slotId}.jpg`)];
    const curSrc = curEntry && !curEntry.deleted
      ? (curEntry.hdDataUrl || (curEntry.thumbBase64 ? `data:image/jpeg;base64,${curEntry.thumbBase64}` : ''))
      : '';

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="row-between">
            <strong style="font-size:16px">✍️ ${esc(title)}</strong>
            <button id="sig-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="muted">
            Status saat ini: <strong>${mode === 'custom' ? 'Tanda tangan kustom aktif' : (mode === 'none' ? 'Dikosongkan (tanpa TTD)' : 'Bawaan template')}</strong>
          </div>
          ${mode === 'custom' && curSrc ? `<div class="sig-preview-wrap"><img src="${curSrc}" alt="Preview TTD" /></div>` : ''}
          <div class="muted" style="font-size:12px">Goreskan tanda tangan dengan jari di kotak putih bawah ini, atau unggah gambar TTD dari Galeri/File:</div>
          <div class="sig-canvas-wrap">
            <canvas id="sig-canvas" width="480" height="240"></canvas>
            <button id="sig-clear-canvas" type="button" class="btn btn-danger btn-sm sig-clear-btn">Bersihkan</button>
          </div>
          <button id="sig-save-draw" class="btn btn-primary btn-block">✅ Gunakan Hasil Goresan Ini</button>
          <div class="row">
            <button id="sig-upload-btn" class="btn btn-outline btn-block">🖼️ Upload Gambar / File TTD</button>
          </div>
          <input id="sig-file-input" type="file" accept="image/*" class="hidden" />
          <div class="row-between" style="margin-top:4px">
            <button id="sig-none" class="btn btn-danger btn-sm">Kosongkan TTD</button>
            <button id="sig-default" class="btn btn-soft btn-sm">Reset Bawaan Template</button>
          </div>
        </div>
      </div>`;

    const canvas = modalRoot.querySelector('#sig-canvas');
    const ctx = canvas.getContext('2d');
    let drawing = false;
    let hasStroke = false;

    function clearPad() {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      hasStroke = false;
    }
    clearPad();

    function getPos(ev) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((ev.clientX - rect.left) / rect.width) * canvas.width,
        y: ((ev.clientY - rect.top) / rect.height) * canvas.height,
      };
    }

    canvas.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      canvas.setPointerCapture(ev.pointerId);
      drawing = true;
      hasStroke = true;
      const p = getPos(ev);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0F172A';
      ctx.lineTo(p.x + 0.1, p.y + 0.1);
      ctx.stroke();
    });

    canvas.addEventListener('pointermove', (ev) => {
      if (!drawing) return;
      ev.preventDefault();
      const p = getPos(ev);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    });

    const stopDraw = () => { drawing = false; };
    canvas.addEventListener('pointerup', stopDraw);
    canvas.addEventListener('pointercancel', stopDraw);

    modalRoot.querySelector('#sig-close').onclick = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#sig-clear-canvas').onclick = clearPad;

    modalRoot.querySelector('#sig-save-draw').onclick = async () => {
      if (!hasStroke) {
        onToast('Silakan goreskan tanda tangan di kotak putih terlebih dahulu.', 'warn');
        return;
      }
      const out = await global.SitePhoto.encodeSignatureFromCanvasOrFile(canvas);
      await client.setTtd(isKetua, out);
      modalRoot.innerHTML = '';
      onSaved();
      onToast(`${title} berhasil disimpan & disinkronkan!`);
    };

    const fileInput = modalRoot.querySelector('#sig-file-input');
    modalRoot.querySelector('#sig-upload-btn').onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      const f = fileInput.files && fileInput.files[0];
      if (!f) return;
      try {
        const out = await global.SitePhoto.encodeSignatureFromCanvasOrFile(f);
        await client.setTtd(isKetua, out);
        modalRoot.innerHTML = '';
        onSaved();
        onToast(`Gambar ${title} berhasil dimuat!`);
      } catch (e) {
        onToast(`Gagal memuat gambar TTD: ${e.message || e}`, 'err');
      }
    };

    modalRoot.querySelector('#sig-none').onclick = async () => {
      await client.setTtdMode(isKetua, 'none');
      modalRoot.innerHTML = '';
      onSaved();
      onToast(`${title} dikosongkan (tanpa TTD).`);
    };

    modalRoot.querySelector('#sig-default').onclick = async () => {
      await client.setTtdMode(isKetua, 'default');
      modalRoot.innerHTML = '';
      onSaved();
      onToast(`${title} dikembalikan ke bawaan template.`);
    };
  }

  /** Kelola Ruang & Template Ruang (Persis RoomsScreen di Android) */
  function openRoomsManagerModal({ modalRoot, client, onSaved, onToast }) {
    const rev = client.workspace.revitalisasi;
    const { REVIT_ROOM_PRESETS, clone } = global.SiteApi;

    function drawModal() {
      const rooms = rev.rooms || [];
      modalRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-card" style="max-width:540px">
            <div class="row-between">
              <strong style="font-size:16px">🚪 Kelola Ruang (${rooms.length})</strong>
              <button id="rm-close" class="btn btn-soft btn-sm">Selesai</button>
            </div>
            <div class="card stack" style="background:#F8FAFC">
              <strong style="font-size:13px">Tambah Ruang Baru</strong>
              <div class="row">
                <input id="rm-new-name" class="input" placeholder="Misal: RUANG KELAS 5, TOILET..." />
                <button id="rm-add-btn" class="btn btn-primary btn-sm">+ Tambah</button>
              </div>
            </div>
            <div class="card stack" style="background:#F8FAFC">
              <strong style="font-size:13px">Terapkan Preset Template Ruang</strong>
              <div class="row-wrap">
                ${REVIT_ROOM_PRESETS.map((p) => `<button class="btn btn-outline btn-sm" data-preset="${esc(p.id)}">${esc(p.name)}</button>`).join('')}
              </div>
            </div>
            <div class="stack">
              ${rooms.map((r, ri) => `
                <div class="card stack" style="padding:10px">
                  <div class="row">
                    <input class="input" style="font-weight:700" data-rname="${ri}" value="${esc(r.name)}" />
                    ${rooms.length > 1 ? `<button class="btn btn-danger btn-sm" data-rdel="${ri}">Hapus</button>` : ''}
                  </div>
                  <div class="stack" style="gap:6px">
                    ${(r.views || []).map((v, vi) => `
                      <div class="row">
                        <input class="input" style="min-height:36px;padding:6px 8px;font-size:13px" data-vname="${ri}:${vi}" value="${esc(v)}" />
                        ${r.views.length > 1 ? `<button class="btn btn-danger btn-sm" data-vdel="${ri}:${vi}">✕</button>` : ''}
                      </div>`).join('')}
                    <div class="row">
                      <input class="input" style="min-height:36px;padding:6px 8px;font-size:13px" data-vadd-inp="${ri}" placeholder="Tambah tampak baru (mis. TAMPAK ATAP)..." />
                      <button class="btn btn-soft btn-sm" data-vadd-btn="${ri}">+ Tampak</button>
                    </div>
                  </div>
                </div>`).join('')}
            </div>
          </div>
        </div>`;

      modalRoot.querySelector('#rm-close').onclick = () => {
        modalRoot.innerHTML = '';
        onSaved();
      };
      modalRoot.querySelector('#rm-add-btn').onclick = () => {
        const nm = modalRoot.querySelector('#rm-new-name').value.trim().toUpperCase();
        if (!nm) return;
        client.recordUndoCheckpoint();
        rev.rooms.push({
          id: `r_${Date.now()}`,
          name: nm,
          views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'],
        });
        onSaved();
        drawModal();
      };
      modalRoot.querySelectorAll('[data-preset]').forEach((b) => {
        b.onclick = () => {
          const preset = REVIT_ROOM_PRESETS.find((x) => x.id === b.getAttribute('data-preset'));
          if (!preset) return;
          client.recordUndoCheckpoint();
          rev.rooms = clone(preset.rooms);
          onSaved();
          drawModal();
          onToast(`Template "${preset.name}" diterapkan!`);
        };
      });
      modalRoot.querySelectorAll('[data-rname]').forEach((inp) => {
        inp.onchange = () => {
          const ri = Number(inp.getAttribute('data-rname'));
          if (inp.value.trim()) {
            client.recordUndoCheckpoint();
            rev.rooms[ri].name = inp.value.trim();
            onSaved();
          }
        };
      });
      modalRoot.querySelectorAll('[data-rdel]').forEach((b) => {
        b.onclick = () => {
          client.recordUndoCheckpoint();
          rev.rooms.splice(Number(b.getAttribute('data-rdel')), 1);
          onSaved();
          drawModal();
        };
      });
      modalRoot.querySelectorAll('[data-vname]').forEach((inp) => {
        inp.onchange = () => {
          const [ri, vi] = inp.getAttribute('data-vname').split(':').map(Number);
          if (inp.value.trim()) {
            client.recordUndoCheckpoint();
            rev.rooms[ri].views[vi] = inp.value.trim();
            onSaved();
          }
        };
      });
      modalRoot.querySelectorAll('[data-vdel]').forEach((b) => {
        b.onclick = () => {
          const [ri, vi] = b.getAttribute('data-vdel').split(':').map(Number);
          client.recordUndoCheckpoint();
          rev.rooms[ri].views.splice(vi, 1);
          onSaved();
          drawModal();
        };
      });
      modalRoot.querySelectorAll('[data-vadd-btn]').forEach((b) => {
        b.onclick = () => {
          const ri = Number(b.getAttribute('data-vadd-btn'));
          const inp = modalRoot.querySelector(`[data-vadd-inp="${ri}"]`);
          const val = inp.value.trim();
          if (!val) return;
          client.recordUndoCheckpoint();
          rev.rooms[ri].views.push(val.startsWith('(') ? val : `(${val})`);
          onSaved();
          drawModal();
        };
      });
    }
    drawModal();
  }

  /** Pulihkan Data Multi-Device & Riwayat Kiriman Cloud (Persis Pulihkan Data di Android v1.0.10+) */
  async function openRestoreDataModal({ modalRoot, client, onRestored, onToast }) {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="row-between">
            <strong style="font-size:16px">🔄 Pulihkan Data Cloud</strong>
            <button id="rst-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="row"><span class="spinner spinner-dark"></span><span>Memuat daftar backup perangkat &amp; riwayat laporan...</span></div>
        </div>
      </div>`;
    modalRoot.querySelector('#rst-close').onclick = () => { modalRoot.innerHTML = ''; };

    const [devices, subs] = await Promise.all([
      client.fetchDeviceBackups(client.currentUser?.id),
      client.fetchSubmissions({ onlyUserId: client.currentUser?.id }),
    ]);

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:540px">
          <div class="row-between">
            <strong style="font-size:16px">🔄 Pulihkan Data Multi-Perangkat</strong>
            <button id="rst-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="muted">Memulihkan satu tanggal/laporan tidak menghapus arsip tanggal lainnya.</div>

          <strong style="font-size:13px;color:var(--primary)">📱 Backup Per Perangkat (${devices.length})</strong>
          <div class="stack">
            ${devices.length ? devices.map((d, idx) => `
              <div class="list-item" style="align-items:flex-start;flex-direction:column">
                <div class="row-between" style="width:100%">
                  <strong>${esc(d.deviceName)}</strong>
                  <span class="badge ${d.isCurrentDevice ? 'badge-ok' : 'badge-warn'}">${d.isCurrentDevice ? 'HP Ini' : 'HP Berbeda'}</span>
                </div>
                <div class="muted">${esc(d.school)} • ${d.photoCount} foto • ${esc(d.updatedAt.slice(0, 16).replace('T', ' '))}</div>
                <button class="btn btn-soft btn-sm" data-rst-dev="${idx}">Pulihkan Workspace Perangkat Ini</button>
              </div>`).join('') : '<div class="muted">Belum ada backup perangkat di Cloud.</div>'}
          </div>

          <strong style="font-size:13px;color:var(--primary);margin-top:6px">📋 Riwayat Laporan Terkirim (${subs.length})</strong>
          <div class="stack">
            ${subs.length ? subs.slice(0, 20).map((s, idx) => `
              <div class="list-item" style="align-items:flex-start;flex-direction:column">
                <div class="row-between" style="width:100%">
                  <strong>${esc(s.programName || s.programType)} — ${esc(s.title)}</strong>
                  <span class="badge badge-info">M${esc(s.weekNumber || 1)}</span>
                </div>
                <div class="muted">${esc(s.summary || '')} • ${esc((s.deviceName || 'APK versi lama'))} • ${esc(String(s.updatedAt || '').slice(0, 16).replace('T', ' '))}</div>
                <button class="btn btn-outline btn-sm" data-rst-sub="${idx}">Pulihkan Laporan Ini</button>
              </div>`).join('') : '<div class="muted">Belum ada kiriman laporan.</div>'}
          </div>
        </div>
      </div>`;

    modalRoot.querySelector('#rst-close').onclick = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelectorAll('[data-rst-dev]').forEach((b) => {
      b.onclick = async () => {
        const d = devices[Number(b.getAttribute('data-rst-dev'))];
        const count = await client.restoreDeviceBackup(d.rawWorkspace);
        modalRoot.innerHTML = '';
        onRestored();
        onToast(`Workspace dari "${d.deviceName}" dipulihkan (${count} preview foto).`);
      };
    });
    modalRoot.querySelectorAll('[data-rst-sub]').forEach((b) => {
      b.onclick = async () => {
        const s = subs[Number(b.getAttribute('data-rst-sub'))];
        const count = await client.restoreSubmissionToLocal(s);
        modalRoot.innerHTML = '';
        onRestored();
        onToast(`Laporan "${s.title}" dipulihkan ke periode terkait (${count} foto).`);
      };
    });
  }

  /** Dialog Profil & Avatar Akun */
  function openProfileModal({ modalRoot, client, onSaved, onToast }) {
    const u = client.currentUser;
    if (!u) return;
    let avatarType = u.avatarType || 'male';
    let avatarBase64 = u.avatarBase64 || '';

    function draw() {
      const preview = avatarType === 'custom' && avatarBase64
        ? `<img src="data:image/jpeg;base64,${avatarBase64}" style="width:72px;height:72px;border-radius:50%;object-fit:cover;border:2px solid var(--primary)" />`
        : `<div style="width:72px;height:72px;border-radius:50%;background:var(--primary-soft);display:flex;align-items:center;justify-content:center;font-size:34px">${avatarType === 'female' ? '👩🏻‍🔧' : '👨🏻‍🔧'}</div>`;

      modalRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-card">
            <div class="row-between">
              <strong style="font-size:16px">👤 Profil &amp; Avatar</strong>
              <button id="pf-close" class="btn btn-soft btn-sm">Tutup</button>
            </div>
            <div class="row" style="justify-content:center">${preview}</div>
            <div class="row-wrap" style="justify-content:center">
              <button id="av-male" class="btn ${avatarType === 'male' ? 'btn-primary' : 'btn-outline'} btn-sm">👨🏻‍🔧 Cowok</button>
              <button id="av-female" class="btn ${avatarType === 'female' ? 'btn-primary' : 'btn-outline'} btn-sm">👩🏻‍🔧 Cewek</button>
              <button id="av-upload" class="btn ${avatarType === 'custom' ? 'btn-primary' : 'btn-outline'} btn-sm">📷 Upload Foto</button>
            </div>
            <input id="av-file" type="file" accept="image/*" class="hidden" />
            <div class="field"><label>Nama Tampilan</label><input id="pf-name" class="input" value="${esc(u.displayName)}" /></div>
            <div class="muted">Username: <strong>@${esc(u.username)}</strong> • Role: <strong>${esc(u.role)}</strong></div>
            <button id="pf-save" class="btn btn-primary btn-block">Simpan Profil ke Cloud</button>
          </div>
        </div>`;

      modalRoot.querySelector('#pf-close').onclick = () => { modalRoot.innerHTML = ''; };
      modalRoot.querySelector('#av-male').onclick = () => { avatarType = 'male'; draw(); };
      modalRoot.querySelector('#av-female').onclick = () => { avatarType = 'female'; draw(); };
      const fInp = modalRoot.querySelector('#av-file');
      modalRoot.querySelector('#av-upload').onclick = () => fInp.click();
      fInp.onchange = async () => {
        const f = fInp.files && fInp.files[0];
        if (!f) return;
        avatarBase64 = await global.SitePhoto.encodeAvatarFile(f);
        avatarType = 'custom';
        draw();
      };
      modalRoot.querySelector('#pf-save').onclick = async () => {
        const displayName = modalRoot.querySelector('#pf-name').value.trim() || u.username;
        await client.updateOwnProfile({ displayName, avatarType, avatarBase64 });
        modalRoot.innerHTML = '';
        onSaved();
        onToast('Profil & avatar berhasil diperbarui ke Cloud!');
      };
    }
    draw();
  }

  /** Dialog Pengaturan Server (Firebase & Google Apps Script) + Tes Koneksi */
  function openServerSettingsModal({ modalRoot, client, onSaved, onToast }) {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="row-between">
            <strong style="font-size:16px">⚙️ Pengaturan Server &amp; Perangkat</strong>
            <button id="srv-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="field"><label>Nama Perangkat Ini</label><input id="srv-dev" class="input" value="${esc(client.deviceName)}" /></div>
          <div class="field"><label>URL Firebase Realtime Database</label><input id="srv-fb" class="input" value="${esc(client.firebaseDbUrl)}" /></div>
          <div class="field"><label>URL Google Apps Script (Drive/Sheets)</label><input id="srv-gs" class="input" value="${esc(client.appsScriptUrl)}" /></div>
          <div id="srv-test-out" class="muted"></div>
          <div class="row">
            <button id="srv-test" class="btn btn-outline" style="flex:1">🔍 Tes Koneksi</button>
            <button id="srv-save" class="btn btn-primary" style="flex:1">💾 Simpan</button>
          </div>
        </div>
      </div>`;

    modalRoot.querySelector('#srv-close').onclick = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#srv-test').onclick = async () => {
      const outEl = modalRoot.querySelector('#srv-test-out');
      outEl.textContent = 'Menguji koneksi Firebase & Google Apps Script...';
      await client.saveServerUrls({
        firebaseDbUrl: modalRoot.querySelector('#srv-fb').value,
        appsScriptUrl: modalRoot.querySelector('#srv-gs').value,
        deviceName: modalRoot.querySelector('#srv-dev').value,
      });
      const res = await client.testConnections();
      outEl.innerHTML = `
        <div class="alert-box ${res.firebaseOk ? 'alert-ok' : 'alert-err'}" style="margin-bottom:6px">${esc(res.firebaseMsg)}</div>
        <div class="alert-box ${res.sheetsOk ? 'alert-ok' : 'alert-err'}">${esc(res.sheetsMsg)}</div>`;
    };
    modalRoot.querySelector('#srv-save').onclick = async () => {
      await client.saveServerUrls({
        firebaseDbUrl: modalRoot.querySelector('#srv-fb').value,
        appsScriptUrl: modalRoot.querySelector('#srv-gs').value,
        deviceName: modalRoot.querySelector('#srv-dev').value,
      });
      modalRoot.innerHTML = '';
      onSaved();
      onToast('Pengaturan server & nama perangkat disimpan.');
    };
  }

  /** Dialog Buat Program Custom Baru */
  function openCreateCustomProgramModal({ modalRoot, client, onCreated }) {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="row-between">
            <strong style="font-size:16px">➕ Buat Program Custom Baru</strong>
            <button id="cp-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="field"><label>Nama Program</label><input id="cp-name" class="input" placeholder="Misal: Pemeliharaan Gedung Perpustakaan" /></div>
          <div class="field"><label>Instansi / Lokasi</label><input id="cp-inst" class="input" placeholder="Misal: Dinas Pendidikan Kota Mojokerto" /></div>
          <div class="field">
            <label>Jenis Template</label>
            <select id="cp-type" class="input">
              <option value="custom">Tabel &amp; Foto Bebas (Custom)</option>
              <option value="revitalisasi">Template Revitalisasi</option>
              <option value="rehabilitasi">Template Rehabilitasi</option>
            </select>
          </div>
          <button id="cp-save" class="btn btn-primary btn-block">Buat Program</button>
        </div>
      </div>`;
    modalRoot.querySelector('#cp-close').onclick = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#cp-save').onclick = () => {
      const name = modalRoot.querySelector('#cp-name').value.trim();
      if (!name) return;
      const inst = modalRoot.querySelector('#cp-inst').value.trim();
      const tpl = modalRoot.querySelector('#cp-type').value;
      client.recordUndoCheckpoint();
      const cp = {
        id: `cust_${Date.now()}`,
        name,
        institution: inst,
        subtitle: '',
        templateType: tpl,
        customData: tpl === 'custom' ? global.SiteApi.defaultCustomFreeData() : null,
        revitalisasiData: tpl === 'revitalisasi' ? { ...global.SiteApi.defaultRevitalisasiProject(client.revitConfig), school: inst || name } : null,
        rehabilitasiData: tpl === 'rehabilitasi' ? { ...global.SiteApi.defaultRehabProject(), namaPekerjaan: name, lokasi: inst || 'KOTA MOJOKERTO' } : null,
        updatedAt: global.SiteApi.toLocalIsoString(),
      };
      client.workspace.extras.customPrograms = client.workspace.extras.customPrograms || [];
      client.workspace.extras.customPrograms.push(cp);
      modalRoot.innerHTML = '';
      onCreated(cp);
    };
  }

  global.SiteModals = {
    openSignatureModal,
    openRoomsManagerModal,
    openRestoreDataModal,
    openProfileModal,
    openServerSettingsModal,
    openCreateCustomProgramModal,
  };
})(window);
