/* Dialog Interaktif: TTD Digital (Transparan + Bawaan), Kelola Ruang & Template Saya, Pulihkan Multi-Device, Server & Program Custom (.xlsx) */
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

  /** 1. Dialog TTD Ketua P2SP / Pengawas (Persis SignatureDialog di Android, dukung preview default & transparan PNG) */
  function openSignatureModal({ modalRoot, client, isKetua, revTarget = null, scope = 'revit', onSaved, onToast }) {
    const title = isKetua ? 'TTD Ketua P2SP (Kiri)' : 'TTD Pengawas (Kanan)';
    const rev = revTarget || client.workspace.revitalisasi;
    const mode = isKetua ? (rev.sigKetuaMode || 'default') : (rev.sigPengawasMode || 'default');
    const slotId = isKetua ? 'ttd_ketua' : 'ttd_pengawas';
    const curEntry = client.workspace.photos[global.SiteApi.photoManifestKey(scope, `${slotId}.jpg`)];
    const customSrc = curEntry && !curEntry.deleted
      ? (curEntry.pngDataUrl || curEntry.hdDataUrl || (curEntry.thumbBase64 ? `data:image/jpeg;base64,${curEntry.thumbBase64}` : ''))
      : '';
    const defaultSrc = global.SiteIcons
      ? (isKetua ? global.SiteIcons.DEFAULT_KETUA_SIG_DATA_URL : global.SiteIcons.DEFAULT_PENGAWAS_SIG_URL)
      : '';
    const activePreviewSrc = mode === 'custom' ? customSrc : (mode === 'default' ? defaultSrc : '');

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="row-between">
            <strong style="font-size:16px">${ico('pen', 18)} ${esc(title)}</strong>
            <button id="sig-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="muted">
            Status saat ini: <strong>${mode === 'custom' ? 'Tanda tangan kustom aktif' : (mode === 'none' ? 'Dikosongkan (tanpa TTD)' : 'Bawaan template')}</strong>
          </div>
          ${activePreviewSrc ? `
            <div class="sig-preview-wrap">
              <div class="muted" style="font-size:11px;margin-bottom:4px">${mode === 'custom' ? 'Preview TTD Kustom (Transparan)' : 'Preview TTD Bawaan Template'}</div>
              <img src="${activePreviewSrc}" alt="Preview TTD" />
            </div>` : ''}
          <div class="muted" style="font-size:12px">Goreskan tanda tangan di kotak putih bawah ini, atau unggah gambar TTD dari Galeri/File (latar kertas otomatis dibersihkan menjadi transparan):</div>
          <div class="sig-canvas-wrap">
            <canvas id="sig-canvas" width="480" height="240"></canvas>
            <button id="sig-clear-canvas" type="button" class="btn btn-danger btn-sm sig-clear-btn">Bersihkan</button>
          </div>
          <button id="sig-save-draw" class="btn btn-primary btn-block">${ico('check', 16)} Gunakan Hasil Goresan Ini</button>
          <div class="row">
            <button id="sig-upload-btn" class="btn btn-outline btn-block">${ico('gallery', 16)} Upload Gambar / File TTD</button>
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
      await client.setTtd(isKetua, out, { revTarget: rev, scope });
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
        await client.setTtd(isKetua, out, { revTarget: rev, scope });
        modalRoot.innerHTML = '';
        onSaved();
        onToast(`Gambar ${title} berhasil dimuat (latar dibersihkan)!`);
      } catch (e) {
        onToast(`Gagal memuat gambar TTD: ${e.message || e}`, 'err');
      }
    };

    modalRoot.querySelector('#sig-none').onclick = async () => {
      await client.setTtdMode(isKetua, 'none', { revTarget: rev });
      modalRoot.innerHTML = '';
      onSaved();
      onToast(`${title} dikosongkan (tanpa TTD).`);
    };

    modalRoot.querySelector('#sig-default').onclick = async () => {
      await client.setTtdMode(isKetua, 'default', { revTarget: rev });
      modalRoot.innerHTML = '';
      onSaved();
      onToast(`${title} dikembalikan ke bawaan template.`);
    };
  }

  /** 2. Kelola Ruang & Template Ruang (Persis RoomsScreen di Android: Reorder, 4/2/1 Tampak, Template Saya, Append vs Replace, Reset) */
  function openRoomsManagerModal({ modalRoot, client, revTarget = null, onSaved, onToast }) {
    const rev = revTarget || client.workspace.revitalisasi;
    const { REVIT_ROOM_PRESETS, clone } = global.SiteApi;
    let newViewMode = 4; // 4 | 2 | 1
    let previewTpl = null; // { name, rooms, isCustom, id }

    const VIEW_PRESETS = {
      4: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'],
      2: ['(TAMPAK DEPAN)', '(TAMPAK DALAM)'],
      1: ['(TAMPAK DEPAN)'],
    };

    function normalizeView(raw) {
      const t = String(raw || '').trim().toUpperCase();
      if (!t) return '';
      return t.startsWith('(') && t.endsWith(')') ? t : `(${t.replace(/^\(|\)$/g, '')})`;
    }

    function countSlots(roomList) {
      return (roomList || []).reduce((sum, r) => sum + ((r && r.views && r.views.length) || 0), 0);
    }

    function drawModal() {
      const rooms = rev.rooms || [];
      const customTpls = (client.workspace.extras && client.workspace.extras.customRoomTemplates) || [];
      const totalSlots = countSlots(rooms);

      modalRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-card" style="max-width:560px">
            <div class="row-between">
              <div>
                <strong style="font-size:16px">${ico('room', 18)} Kelola Ruang (${rooms.length})</strong>
                <div class="muted" style="font-size:11.5px">Total ${totalSlots} slot foto per hari • ${totalSlots * 7} slot / minggu</div>
              </div>
              <div class="row" style="gap:6px">
                <button id="rm-undo" class="btn btn-soft btn-sm" title="Undo (${client.undoCount})" ${client.canUndo ? '' : 'disabled'}>${ico('undo', 15)}</button>
                <button id="rm-redo" class="btn btn-soft btn-sm" title="Redo (${client.redoCount})" ${client.canRedo ? '' : 'disabled'}>${ico('redo', 15)}</button>
                <button id="rm-close" class="btn btn-primary btn-sm">Selesai</button>
              </div>
            </div>

            <!-- Tambah Ruang Baru + 4/2/1 Tampak -->
            <div class="card stack" style="background:#F8FAFC;padding:10px">
              <strong style="font-size:13px">Tambah Ruang Baru</strong>
              <div class="row">
                <input id="rm-new-name" class="input" placeholder="Misal: RUANG KELAS 5, TOILET..." />
                <button id="rm-add-btn" class="btn btn-primary btn-sm">+ Tambah</button>
              </div>
              <div class="tabs">
                <button type="button" class="tab-btn ${newViewMode === 4 ? 'active' : ''}" data-vmode="4">4 Tampak</button>
                <button type="button" class="tab-btn ${newViewMode === 2 ? 'active' : ''}" data-vmode="2">2 Tampak</button>
                <button type="button" class="tab-btn ${newViewMode === 1 ? 'active' : ''}" data-vmode="1">1 Tampak</button>
              </div>
            </div>

            <!-- Preset & Template Saya -->
            <div class="card stack" style="background:#F8FAFC;padding:10px">
              <div class="row-between">
                <strong style="font-size:13px">Preset Template Ruang</strong>
                <div class="row" style="gap:6px">
                  <button id="rm-save-tpl" class="btn btn-soft btn-sm">Simpan Template</button>
                  <button id="rm-reset-def" class="btn btn-danger btn-sm">Reset Awal</button>
                </div>
              </div>
              <div class="row-wrap">
                ${REVIT_ROOM_PRESETS.map((p) => `<button type="button" class="btn btn-outline btn-sm" data-preset="${esc(p.id)}">${esc(p.name)} (${countSlots(p.rooms)} slot)</button>`).join('')}
              </div>
              ${customTpls.length ? `
                <strong style="font-size:12px;color:var(--primary);margin-top:4px">TEMPLATE SAYA (${customTpls.length})</strong>
                <div class="row-wrap">
                  ${customTpls.map((t) => `
                    <div class="row" style="gap:4px">
                      <button type="button" class="btn btn-soft btn-sm" data-ctpl="${esc(t.id)}">${esc(t.name)} (${countSlots(t.rooms)} slot)</button>
                      <button type="button" class="btn btn-danger btn-sm" style="padding:4px 8px" data-ctpl-del="${esc(t.id)}" title="Hapus template">✕</button>
                    </div>`).join('')}
                </div>` : ''}
            </div>

            ${previewTpl ? `
              <div class="card stack" style="background:#EFF6FF;border-color:#93C5FD;padding:10px">
                <div class="row-between">
                  <strong style="font-size:13px;color:var(--primary)">Pratinjau: ${esc(previewTpl.name)} (${previewTpl.rooms.length} ruang • ${countSlots(previewTpl.rooms)} slot)</strong>
                  <button id="rm-prev-x" class="btn btn-soft btn-sm">Tutup</button>
                </div>
                <div class="muted" style="font-size:12px">${previewTpl.rooms.map((r) => `${esc(r.name)} (${(r.views || []).length})`).join(' • ')}</div>
                <div class="row">
                  <button id="rm-tpl-append" class="btn btn-outline btn-sm" style="flex:1">+ Tambahkan (Append)</button>
                  <button id="rm-tpl-replace" class="btn btn-primary btn-sm" style="flex:1">Gunakan Template (Replace)</button>
                </div>
              </div>` : ''}

            <!-- Daftar Ruang + Reorder Naik/Turun -->
            <div class="stack">
              ${rooms.map((r, ri) => `
                <div class="card stack" style="padding:10px">
                  <div class="row" style="gap:6px">
                    <div class="stack" style="gap:3px">
                      <button class="btn btn-outline btn-sm" style="min-height:24px;padding:1px 6px;font-size:11px" data-rup="${ri}" ${ri === 0 ? 'disabled' : ''} title="Pindah Naik">▲</button>
                      <button class="btn btn-outline btn-sm" style="min-height:24px;padding:1px 6px;font-size:11px" data-rdown="${ri}" ${ri === rooms.length - 1 ? 'disabled' : ''} title="Pindah Turun">▼</button>
                    </div>
                    <input class="input" style="font-weight:700;flex:1" data-rname="${ri}" value="${esc(r.name)}" />
                    ${rooms.length > 1 ? `<button class="btn btn-danger btn-sm" data-rdel="${ri}">Hapus</button>` : ''}
                  </div>
                  <div class="stack" style="gap:6px">
                    ${(r.views || []).map((v, vi) => `
                      <div class="row">
                        <input class="input" style="min-height:36px;padding:6px 8px;font-size:13px;flex:1" data-vname="${ri}:${vi}" value="${esc(v)}" />
                        ${r.views.length > 1 ? `<button class="btn btn-danger btn-sm" data-vdel="${ri}:${vi}">✕</button>` : ''}
                      </div>`).join('')}
                    <div class="row">
                      <input class="input" style="min-height:36px;padding:6px 8px;font-size:13px;flex:1" data-vadd-inp="${ri}" placeholder="Tambah tampak baru (mis. TAMPAK ATAP)..." />
                      <button class="btn btn-soft btn-sm" data-vadd-btn="${ri}">+ Tampak</button>
                    </div>
                  </div>
                </div>`).join('')}
            </div>
          </div>
        </div>`;

      modalRoot.querySelector('#rm-close').onclick = () => { modalRoot.innerHTML = ''; onSaved(); };
      modalRoot.querySelector('#rm-undo').onclick = () => {
        if (client.undo()) { onSaved(); drawModal(); onToast('Undo berhasil.'); }
      };
      modalRoot.querySelector('#rm-redo').onclick = () => {
        if (client.redo()) { onSaved(); drawModal(); onToast('Redo berhasil.'); }
      };
      modalRoot.querySelectorAll('[data-vmode]').forEach((b) => {
        b.onclick = () => { newViewMode = Number(b.getAttribute('data-vmode')); drawModal(); };
      });
      modalRoot.querySelector('#rm-add-btn').onclick = () => {
        const nm = modalRoot.querySelector('#rm-new-name').value.trim().toUpperCase();
        if (!nm) return;
        rev.rooms.push({
          id: `r_${Date.now()}`,
          name: nm,
          views: [...(VIEW_PRESETS[newViewMode] || VIEW_PRESETS[4])],
        });
        client.commitUndoSnapshot();
        onSaved();
        drawModal();
      };
      modalRoot.querySelector('#rm-save-tpl').onclick = () => {
        const nm = prompt('Nama template ruang kustom (mis. Paket 5 Ruang Kelas SD):');
        if (!nm || !nm.trim()) return;
        client.saveCustomRoomTemplate({ name: nm.trim(), rooms: rev.rooms });
        onSaved();
        drawModal();
        onToast(`Template "${nm.trim()}" disimpan ke TEMPLATE SAYA.`);
      };
      modalRoot.querySelector('#rm-reset-def').onclick = () => {
        if (!confirm('Kembalikan daftar ruang ke bawaan awal?')) return;
        rev.rooms = clone(REVIT_ROOM_PRESETS[0].rooms);
        client.commitUndoSnapshot();
        onSaved();
        drawModal();
        onToast('Daftar ruang dikembalikan ke bawaan awal.');
      };
      modalRoot.querySelectorAll('[data-preset]').forEach((b) => {
        b.onclick = () => {
          const preset = REVIT_ROOM_PRESETS.find((x) => x.id === b.getAttribute('data-preset'));
          if (!preset) return;
          previewTpl = { id: preset.id, name: preset.name, rooms: preset.rooms, isCustom: false };
          drawModal();
        };
      });
      modalRoot.querySelectorAll('[data-ctpl]').forEach((b) => {
        b.onclick = () => {
          const t = customTpls.find((x) => x.id === b.getAttribute('data-ctpl'));
          if (!t) return;
          previewTpl = { id: t.id, name: t.name, rooms: t.rooms, isCustom: true };
          drawModal();
        };
      });
      modalRoot.querySelectorAll('[data-ctpl-del]').forEach((b) => {
        b.onclick = () => {
          const id = b.getAttribute('data-ctpl-del');
          if (!confirm('Hapus template ruang kustom ini?')) return;
          client.deleteCustomRoomTemplate(id);
          if (previewTpl && previewTpl.id === id) previewTpl = null;
          onSaved();
          drawModal();
          onToast('Template ruang kustom dihapus.');
        };
      });
      if (previewTpl) {
        modalRoot.querySelector('#rm-prev-x').onclick = () => { previewTpl = null; drawModal(); };
        modalRoot.querySelector('#rm-tpl-append').onclick = () => {
          const added = clone(previewTpl.rooms).map((r, idx) => ({ ...r, id: `r_${Date.now()}_${idx}` }));
          rev.rooms = [...(rev.rooms || []), ...added];
          client.commitUndoSnapshot();
          const nm = previewTpl.name;
          previewTpl = null;
          onSaved();
          drawModal();
          onToast(`Ruang dari "${nm}" ditambahkan.`);
        };
        modalRoot.querySelector('#rm-tpl-replace').onclick = () => {
          if (!confirm(`Ganti seluruh daftar ruang saat ini dengan "${previewTpl.name}"?`)) return;
          rev.rooms = clone(previewTpl.rooms).map((r, idx) => ({ ...r, id: r.id || `r_${Date.now()}_${idx}` }));
          client.commitUndoSnapshot();
          const nm = previewTpl.name;
          previewTpl = null;
          onSaved();
          drawModal();
          onToast(`Template "${nm}" diterapkan!`);
        };
      }
      modalRoot.querySelectorAll('[data-rup]').forEach((b) => {
        b.onclick = () => {
          const ri = Number(b.getAttribute('data-rup'));
          if (ri <= 0) return;
          const tmp = rev.rooms[ri - 1];
          rev.rooms[ri - 1] = rev.rooms[ri];
          rev.rooms[ri] = tmp;
          client.commitUndoSnapshot();
          onSaved();
          drawModal();
        };
      });
      modalRoot.querySelectorAll('[data-rdown]').forEach((b) => {
        b.onclick = () => {
          const ri = Number(b.getAttribute('data-rdown'));
          if (ri >= rev.rooms.length - 1) return;
          const tmp = rev.rooms[ri + 1];
          rev.rooms[ri + 1] = rev.rooms[ri];
          rev.rooms[ri] = tmp;
          client.commitUndoSnapshot();
          onSaved();
          drawModal();
        };
      });
      modalRoot.querySelectorAll('[data-rname]').forEach((inp) => {
        inp.onchange = () => {
          const ri = Number(inp.getAttribute('data-rname'));
          const val = inp.value.trim().toUpperCase();
          if (val) {
            rev.rooms[ri].name = val;
            inp.value = val;
            client.commitUndoSnapshot();
            onSaved();
          }
        };
      });
      modalRoot.querySelectorAll('[data-rdel]').forEach((b) => {
        b.onclick = () => {
          const ri = Number(b.getAttribute('data-rdel'));
          const r = rev.rooms[ri];
          if (!confirm(`Hapus ruang "${r && r.name ? r.name : ''}" beserta seluruh tampak fotonya?`)) return;
          rev.rooms.splice(ri, 1);
          client.commitUndoSnapshot();
          onSaved();
          drawModal();
        };
      });
      modalRoot.querySelectorAll('[data-vname]').forEach((inp) => {
        inp.onchange = () => {
          const [ri, vi] = inp.getAttribute('data-vname').split(':').map(Number);
          const val = normalizeView(inp.value);
          if (val) {
            rev.rooms[ri].views[vi] = val;
            inp.value = val;
            client.commitUndoSnapshot();
            onSaved();
          }
        };
      });
      modalRoot.querySelectorAll('[data-vdel]').forEach((b) => {
        b.onclick = () => {
          const [ri, vi] = b.getAttribute('data-vdel').split(':').map(Number);
          if (!confirm('Hapus tampak foto ini?')) return;
          rev.rooms[ri].views.splice(vi, 1);
          client.commitUndoSnapshot();
          onSaved();
          drawModal();
        };
      });
      modalRoot.querySelectorAll('[data-vadd-btn]').forEach((b) => {
        b.onclick = () => {
          const ri = Number(b.getAttribute('data-vadd-btn'));
          const inp = modalRoot.querySelector(`[data-vadd-inp="${ri}"]`);
          const val = normalizeView(inp.value);
          if (!val) return;
          rev.rooms[ri].views.push(val);
          client.commitUndoSnapshot();
          onSaved();
          drawModal();
        };
      });
    }
    drawModal();
  }

  /** 3. Pulihkan Data Multi-Device, Snapshot Lokal (.pre_sync) & Riwayat Kiriman Cloud */
  async function openRestoreDataModal({ modalRoot, client, onRestored, onToast }) {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="row-between">
            <strong style="font-size:16px">${ico('history', 18)} Pulihkan Data Cloud</strong>
            <button id="rst-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="row"><span class="spinner spinner-dark"></span><span>Memuat backup perangkat, snapshot lokal &amp; riwayat laporan...</span></div>
        </div>
      </div>`;
    modalRoot.querySelector('#rst-close').onclick = () => { modalRoot.innerHTML = ''; };

    const [devices, subs] = await Promise.all([
      client.fetchDeviceBackups(client.currentUser?.id),
      client.fetchSubmissions({ onlyUserId: client.currentUser?.id, onlyUsername: client.currentUser?.username }),
    ]);

    const distinctDevices = new Set(devices.map((d) => d.deviceId)).size;
    const localSnaps = Array.isArray(client.localSnapshots) ? client.localSnapshots : [];

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:560px">
          <div class="row-between">
            <strong style="font-size:16px">${ico('history', 18)} Pulihkan Data Multi-Perangkat</strong>
            <button id="rst-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="muted" style="font-size:12.5px">Memulihkan satu tanggal/laporan tidak menghapus arsip tanggal lainnya.</div>

          ${distinctDevices > 1 ? `
            <div class="alert-box alert-warn" style="font-size:12.5px">
              ${ico('warn', 15)} <strong>Terdeteksi ${distinctDevices} perangkat berbeda</strong> pada akun ini. Periksa nama HP dan jumlah foto sebelum memulihkan agar tidak tertimpa data kosong.
            </div>` : ''}

          ${localSnaps.length ? `
            <strong style="font-size:13px;color:#0F766E">${ico('shield', 15)} Snapshot Lokal Pengaman (${localSnaps.length})</strong>
            <div class="stack">
              ${localSnaps.map((sn) => `
                <div class="list-item" style="align-items:flex-start;flex-direction:column;background:#F0FDFA;border-color:#99F6E4">
                  <div class="row-between" style="width:100%">
                    <strong style="color:#0F766E">${esc(sn.label || 'Snapshot Lokal')}</strong>
                    <span class="badge badge-ok">M${esc(sn.minggu || 1)}</span>
                  </div>
                  <div class="muted" style="font-size:12px">${esc(sn.school || '-')} • ${Number(sn.photoCount || 0)} foto • ${esc(String(sn.createdAt || '').slice(0, 16).replace('T', ' '))}</div>
                  <button class="btn btn-outline btn-sm" style="border-color:#0F766E;color:#0F766E" data-rst-snap="${esc(sn.id)}">Pulihkan Snapshot Ini</button>
                </div>`).join('')}
            </div>` : ''}

          <strong style="font-size:13px;color:var(--primary)">${ico('phone', 15)} Backup Per Perangkat (${devices.length})</strong>
          <div class="stack">
            ${devices.length ? devices.map((d, idx) => `
              <div class="list-item" style="align-items:flex-start;flex-direction:column">
                <div class="row-between" style="width:100%">
                  <strong>${esc(d.deviceName)}</strong>
                  <span class="badge ${d.isCurrentDevice ? 'badge-ok' : 'badge-warn'}">${d.isCurrentDevice ? 'HP Ini' : 'HP Berbeda'}</span>
                </div>
                <div class="muted" style="font-size:12px">${esc(d.school)} • ${d.photoCount} foto tersinkron • ${esc(d.updatedAt.slice(0, 16).replace('T', ' '))}</div>
                ${d.metaPhotoCount > d.photoCount ? `<div class="muted" style="font-size:11.5px;color:var(--warn)">Catatan: tercatat ${d.metaPhotoCount} metadata foto namun baru ${d.photoCount} foto tersinkron ke Cloud.</div>` : ''}
                <button class="btn btn-soft btn-sm" data-rst-dev="${idx}">Pulihkan Workspace Perangkat Ini</button>
              </div>`).join('') : '<div class="muted">Belum ada backup perangkat di Cloud.</div>'}
          </div>

          <strong style="font-size:13px;color:var(--primary);margin-top:4px">${ico('file', 15)} Riwayat Laporan Terkirim (${subs.length})</strong>
          <div class="stack">
            ${subs.length ? subs.slice(0, 20).map((s, idx) => {
              const thumbs = (s.payloadJson && s.payloadJson.photoThumbnails) || {};
              const thumbKeys = Object.keys(thumbs).filter((k) => !global.SiteApi.isSidecarPhotoKey(k)).slice(0, 6);
              return `
                <div class="list-item" style="align-items:flex-start;flex-direction:column">
                  <div class="row-between" style="width:100%">
                    <strong>${esc(s.programName || s.programType)} — ${esc(s.title)}</strong>
                    <span class="badge badge-info">M${esc(s.weekNumber || 1)}</span>
                  </div>
                  <div class="muted" style="font-size:12px">${esc(s.summary || '')} • ${esc(s.deviceName || 'APK versi lama')} • ${esc(String(s.updatedAt || '').slice(0, 16).replace('T', ' '))}</div>
                  ${thumbKeys.length ? `
                    <div class="thumb-strip">
                      ${thumbKeys.map((tk) => `<img src="data:image/jpeg;base64,${thumbs[tk]}" alt="${esc(tk)}" />`).join('')}
                    </div>` : ''}
                  <div class="row-wrap">
                    <button class="btn btn-outline btn-sm" data-rst-sub="${idx}">${ico('download', 14)} Pulihkan + Foto HD</button>
                    <button class="btn btn-soft btn-sm" data-rev-gal="${idx}">${ico('gallery', 14)} Review Foto HD</button>
                  </div>
                </div>`;
            }).join('') : '<div class="muted">Belum ada kiriman laporan.</div>'}
          </div>
        </div>
      </div>`;

    modalRoot.querySelector('#rst-close').onclick = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelectorAll('[data-rst-snap]').forEach((b) => {
      b.onclick = async () => {
        const sid = b.getAttribute('data-rst-snap');
        try {
          await client.restoreLocalSnapshot(sid);
          modalRoot.innerHTML = '';
          onRestored();
          onToast('Snapshot lokal berhasil dipulihkan!');
        } catch (err) {
          onToast(`Gagal pulihkan snapshot: ${err.message || err}`, 'err');
        }
      };
    });
    modalRoot.querySelectorAll('[data-rst-dev]').forEach((b) => {
      b.onclick = async () => {
        const d = devices[Number(b.getAttribute('data-rst-dev'))];
        const count = await client.restoreDeviceBackup(d.rawWorkspace);
        modalRoot.innerHTML = '';
        onRestored();
        onToast(`Workspace dari "${d.deviceName}" dipulihkan (${count} foto). Memuat foto HD...`);
        if (typeof client.hydrateMissingHdPhotos === 'function') {
          client.hydrateMissingHdPhotos({ concurrency: 2 }).then((hdCnt) => { if (hdCnt > 0) onRestored(); }).catch(() => {});
        }
      };
    });
    modalRoot.querySelectorAll('[data-rev-gal]').forEach((b) => {
      b.onclick = () => {
        const s = subs[Number(b.getAttribute('data-rev-gal'))];
        if (global.SiteSend && global.SiteSend.openPhotoGalleryModal) {
          global.SiteSend.openPhotoGalleryModal({ modalRoot, client, sub: s, onToast });
        }
      };
    });
    modalRoot.querySelectorAll('[data-rst-sub]').forEach((b) => {
      b.onclick = async () => {
        const s = subs[Number(b.getAttribute('data-rst-sub'))];
        modalRoot.innerHTML = `
          <div class="modal-backdrop">
            <div class="modal-card" style="max-width:420px;text-align:center">
              <div class="row" style="justify-content:center;gap:10px">
                <span class="spinner spinner-dark"></span>
                <strong>Memulihkan Laporan &amp; Foto HD...</strong>
              </div>
              <div id="rst-prog" class="muted">Mengunduh foto resolusi HD dari Google Drive...</div>
            </div>
          </div>`;
        const count = await client.restoreSubmissionToLocal(s, {
          downloadDriveHd: true,
          onProgress: (m) => {
            const el = modalRoot.querySelector('#rst-prog');
            if (el) el.textContent = m;
          },
        });
        modalRoot.innerHTML = '';
        onRestored();
        onToast(`Laporan "${s.title}" dipulihkan ke periode terkait (${count} foto).`);
      };
    });
  }

  /** 4. Dialog Profil & Avatar Akun (Delegasi ke Biodata Modal Penuh) */
  function openProfileModal({ modalRoot, client, onSaved, onToast }) {
    if (global.SiteSend && global.SiteSend.openBiodataModal) {
      global.SiteSend.openBiodataModal({
        modalRoot,
        client,
        user: client.currentUser,
        canEdit: true,
        onSaved,
        onToast,
      });
    }
  }

  /** 5. Dialog Pengaturan Server (Firebase + Auth Token + Apps Script + Paket Koneksi + Tes Koneksi) */
  function openServerSettingsModal({ modalRoot, client, onSaved, onToast }) {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:520px">
          <div class="row-between">
            <strong style="font-size:16px">${ico('settings', 18)} Pengaturan Server &amp; Perangkat</strong>
            <button id="srv-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="field"><label>Nama Perangkat Ini</label><input id="srv-dev" class="input" value="${esc(client.deviceName)}" /></div>
          <div class="field"><label>URL Firebase Realtime Database</label><input id="srv-fb" class="input" value="${esc(client.firebaseDbUrl)}" /></div>
          <div class="field"><label>Firebase Auth Token (Opsional)</label><input id="srv-fbtok" class="input" placeholder="Kosongkan jika rules publik" value="${esc(client.firebaseAuthToken || '')}" /></div>
          <div class="field"><label>URL Google Apps Script (/exec)</label><input id="srv-gs" class="input" value="${esc(client.appsScriptUrl)}" /></div>
          <div class="row-wrap">
            <button id="srv-paste-pkg" type="button" class="btn btn-soft btn-sm" style="flex:1">${ico('upload', 14)} Tempel Paket Koneksi</button>
            <button id="srv-copy-pkg" type="button" class="btn btn-outline btn-sm" style="flex:1">${ico('copy', 14)} Salin Paket Koneksi</button>
          </div>
          <div id="srv-test-out" class="muted"></div>
          <div class="row">
            <button id="srv-test" class="btn btn-outline" style="flex:1">Tes Koneksi</button>
            <button id="srv-save" class="btn btn-primary" style="flex:1">Simpan</button>
          </div>
        </div>
      </div>`;

    modalRoot.querySelector('#srv-close').onclick = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#srv-paste-pkg').onclick = async () => {
      let raw = '';
      try {
        if (navigator.clipboard && navigator.clipboard.readText) raw = await navigator.clipboard.readText();
      } catch (_) {}
      if (!raw) raw = prompt('Tempel teks Paket Koneksi (SHEET_URL=... / FIREBASE_URL=... / FIREBASE_AUTH=...):') || '';
      if (!raw.trim()) return;
      const parsed = global.SiteApi.parseCloudBundleText(raw);
      if (parsed.firebaseDbUrl) modalRoot.querySelector('#srv-fb').value = parsed.firebaseDbUrl;
      if (parsed.firebaseAuthToken) modalRoot.querySelector('#srv-fbtok').value = parsed.firebaseAuthToken;
      if (parsed.appsScriptUrl) modalRoot.querySelector('#srv-gs').value = parsed.appsScriptUrl;
      if (parsed.firebaseDbUrl || parsed.appsScriptUrl || parsed.firebaseAuthToken) {
        onToast('Paket koneksi berhasil dibaca! Ketuk Simpan untuk menerapkan.');
      } else {
        onToast('Teks tidak mengandung format SHEET_URL / FIREBASE_URL yang valid.', 'warn');
      }
    };
    modalRoot.querySelector('#srv-copy-pkg').onclick = async () => {
      const fb = modalRoot.querySelector('#srv-fb').value.trim();
      const tok = modalRoot.querySelector('#srv-fbtok').value.trim();
      const gs = global.SiteApi.normalizeAppsScriptUrl(modalRoot.querySelector('#srv-gs').value.trim());
      const pkg = `SHEET_URL=${gs}\nFIREBASE_URL=${fb}${tok ? `\nFIREBASE_AUTH=${tok}` : ''}`;
      try {
        await navigator.clipboard.writeText(pkg);
        onToast('Paket koneksi disalin ke clipboard!');
      } catch (_) {
        prompt('Salin teks paket koneksi ini:', pkg);
      }
    };
    modalRoot.querySelector('#srv-test').onclick = async () => {
      const outEl = modalRoot.querySelector('#srv-test-out');
      outEl.textContent = 'Menguji koneksi Firebase & Google Apps Script...';
      await client.saveServerUrls({
        firebaseDbUrl: modalRoot.querySelector('#srv-fb').value,
        firebaseAuthToken: modalRoot.querySelector('#srv-fbtok').value,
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
        firebaseAuthToken: modalRoot.querySelector('#srv-fbtok').value,
        appsScriptUrl: modalRoot.querySelector('#srv-gs').value,
        deviceName: modalRoot.querySelector('#srv-dev').value,
      });
      modalRoot.innerHTML = '';
      onSaved();
      onToast('Pengaturan server & nama perangkat disimpan.');
    };
  }

  /** 6. Dialog Buat / Edit Program Custom (Dukung Impor Template Excel .xlsx) */
  function openCreateCustomProgramModal({ modalRoot, client, existingCp = null, onCreated, onToast = () => {} }) {
    const isEdit = Boolean(existingCp);
    let importedCustomData = null;
    let importedSummary = '';

    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="max-width:500px">
          <div class="row-between">
            <strong style="font-size:16px">${ico(isEdit ? 'edit' : 'plus', 18)} ${isEdit ? 'Edit Program Custom' : 'Buat Program Custom Baru'}</strong>
            <button id="cp-close" class="btn btn-soft btn-sm">Tutup</button>
          </div>
          <div class="field"><label>Nama Program *</label><input id="cp-name" class="input" placeholder="Misal: Pemeliharaan Gedung Perpustakaan" value="${esc(isEdit ? existingCp.name : '')}" /></div>
          <div class="field"><label>Instansi / Lokasi</label><input id="cp-inst" class="input" placeholder="Misal: Dinas Pendidikan Kota Mojokerto" value="${esc(isEdit ? (existingCp.institution || '') : '')}" /></div>
          <div class="field"><label>Subjudul / Keterangan Singkat</label><input id="cp-sub" class="input" placeholder="Misal: Paket Pekerjaan Tahap I" value="${esc(isEdit ? (existingCp.subtitle || '') : '')}" /></div>
          ${!isEdit ? `
            <div class="field">
              <label>Jenis Template</label>
              <select id="cp-type" class="input">
                <option value="custom">Tabel &amp; Foto Bebas (Custom)</option>
                <option value="revitalisasi">Template Revitalisasi (Terisolasi)</option>
                <option value="rehabilitasi">Template Rehabilitasi (Terisolasi)</option>
              </select>
            </div>
            <div id="cp-xlsx-box" class="card stack" style="background:#F8FAFC;padding:10px;gap:6px">
              <strong style="font-size:12.5px">Impor Struktur dari Template Excel (.xlsx)</strong>
              <div class="muted" style="font-size:12px">Opsional: unggah file Excel .xlsx untuk membaca otomatis kolom tabel, baris awal, dan slot dokumentasi foto.</div>
              <button id="cp-xlsx-btn" type="button" class="btn btn-outline btn-sm">${ico('upload', 15)} Upload Template Excel (.xlsx)</button>
              <input id="cp-xlsx-file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" class="hidden" />
              <div id="cp-xlsx-out" class="alert-box alert-ok hidden" style="font-size:12px"></div>
            </div>` : ''}
          <div id="cp-err" class="alert-box alert-err hidden"></div>
          <button id="cp-save" class="btn btn-primary btn-block">${isEdit ? 'Simpan Perubahan' : 'Buat Program'}</button>
        </div>
      </div>`;

    modalRoot.querySelector('#cp-close').onclick = () => { modalRoot.innerHTML = ''; };

    if (!isEdit) {
      const typeSel = modalRoot.querySelector('#cp-type');
      const xlsxBox = modalRoot.querySelector('#cp-xlsx-box');
      const xlsxInp = modalRoot.querySelector('#cp-xlsx-file');
      const xlsxOut = modalRoot.querySelector('#cp-xlsx-out');
      typeSel.onchange = () => {
        xlsxBox.classList.toggle('hidden', typeSel.value !== 'custom');
      };
      modalRoot.querySelector('#cp-xlsx-btn').onclick = () => xlsxInp.click();
      xlsxInp.onchange = async () => {
        const f = xlsxInp.files && xlsxInp.files[0];
        if (!f) return;
        try {
          const bytes = new Uint8Array(await f.arrayBuffer());
          const res = await global.SiteZip.parseCustomExcelTemplateBytes(bytes, f.name);
          importedCustomData = res.customData;
          importedSummary = `Impor berhasil (${f.name}): ${(res.customData.columns || []).length} kolom • ${(res.customData.rows || []).length} baris • ${(res.customData.photoLabels || []).length} slot foto.`;
          xlsxOut.textContent = importedSummary;
          xlsxOut.classList.remove('hidden');
          const nameEl = modalRoot.querySelector('#cp-name');
          const instEl = modalRoot.querySelector('#cp-inst');
          const subEl = modalRoot.querySelector('#cp-sub');
          if (!nameEl.value.trim() && res.suggestedName) nameEl.value = res.suggestedName;
          if (!instEl.value.trim() && res.suggestedInstitution) instEl.value = res.suggestedInstitution;
          if (!subEl.value.trim() && res.suggestedSubtitle) subEl.value = res.suggestedSubtitle;
        } catch (err) {
          onToast(`Gagal membaca template Excel: ${err && err.message ? err.message : err}`, 'err');
        }
      };
    }

    modalRoot.querySelector('#cp-save').onclick = () => {
      const name = modalRoot.querySelector('#cp-name').value.trim();
      const errBox = modalRoot.querySelector('#cp-err');
      if (!name) {
        errBox.textContent = 'Nama Program wajib diisi.';
        errBox.classList.remove('hidden');
        return;
      }
      errBox.classList.add('hidden');
      const inst = modalRoot.querySelector('#cp-inst').value.trim();
      const subtitle = modalRoot.querySelector('#cp-sub').value.trim();

      if (isEdit) {
        existingCp.name = name;
        existingCp.institution = inst;
        existingCp.subtitle = subtitle;
        existingCp.updatedAt = global.SiteApi.toLocalIsoString();
        client.commitUndoSnapshot();
        modalRoot.innerHTML = '';
        onCreated(existingCp);
        return;
      }

      const tpl = modalRoot.querySelector('#cp-type').value;
      const cp = {
        id: `cust_${Date.now()}`,
        name,
        institution: inst,
        subtitle,
        templateType: tpl,
        customData: tpl === 'custom' ? (importedCustomData || global.SiteApi.defaultCustomFreeData()) : null,
        revitalisasiData: tpl === 'revitalisasi' ? { ...global.SiteApi.defaultRevitalisasiProject(client.revitConfig), school: inst || name } : null,
        rehabilitasiData: tpl === 'rehabilitasi' ? { ...global.SiteApi.defaultRehabProject(), namaPekerjaan: name, lokasi: inst || 'KOTA MOJOKERTO' } : null,
        updatedAt: global.SiteApi.toLocalIsoString(),
      };
      client.workspace.extras.customPrograms = client.workspace.extras.customPrograms || [];
      client.workspace.extras.customPrograms.push(cp);
      client.commitUndoSnapshot();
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
