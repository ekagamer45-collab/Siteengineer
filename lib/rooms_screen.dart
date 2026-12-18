import 'package:flutter/material.dart';
import 'history_controls.dart';
import 'models.dart';
import 'store.dart';

/// Layar Kelola Ruang & Dokumentasi Foto.
/// Memungkinkan pengguna menambah, mengedit, mengganti nama ruang (mis. RUANG KELAS 1 -> RUANG KAMPUS),
/// mengubah daftar tampak/view tiap ruang, menghapus ruang, serta mereset ke bawaan template.
class RoomsScreen extends StatefulWidget {
  const RoomsScreen({super.key});

  @override
  State<RoomsScreen> createState() => _RoomsScreenState();
}

class _RoomsScreenState extends State<RoomsScreen> {
  void _editRoomName(RoomConfig room) {
    final ctrl = TextEditingController(text: room.name);
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Ubah Nama Ruang'),
        content: TextField(
          controller: ctrl,
          autofocus: true,
          textCapitalization: TextCapitalization.characters,
          decoration: const InputDecoration(
            labelText: 'Nama Ruang',
            hintText: 'Mis. RUANG KAMPUS, TOILET SISWA, dsb.',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Batal'),
          ),
          FilledButton(
            onPressed: () {
              final newName = ctrl.text.trim().toUpperCase();
              if (newName.isNotEmpty) {
                store.renameRoom(room.id, newName);
                setState(() {});
              }
              Navigator.pop(ctx);
            },
            child: const Text('Simpan'),
          ),
        ],
      ),
    );
  }

  void _addNewRoom() {
    final ctrl = TextEditingController();
    var selectedPreset = 4; // 4 tampak standar

    showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          title: const Text('Tambah Ruang Baru'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                controller: ctrl,
                autofocus: true,
                textCapitalization: TextCapitalization.characters,
                decoration: const InputDecoration(
                  labelText: 'Nama Ruang Baru',
                  hintText: 'Mis. RUANG KAMPUS, LAB IPA, dsb.',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              const Text('Preset Tampak Dokumentasi:', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
              const SizedBox(height: 6),
              SegmentedButton<int>(
                segments: const [
                  ButtonSegment(value: 4, label: Text('4 Tampak', style: TextStyle(fontSize: 12))),
                  ButtonSegment(value: 2, label: Text('2 Tampak', style: TextStyle(fontSize: 12))),
                  ButtonSegment(value: 1, label: Text('1 Tampak', style: TextStyle(fontSize: 12))),
                ],
                selected: {selectedPreset},
                onSelectionChanged: (s) => setDlgState(() => selectedPreset = s.first),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Batal'),
            ),
            FilledButton(
              onPressed: () {
                final name = ctrl.text.trim().toUpperCase();
                if (name.isNotEmpty) {
                  final views = selectedPreset == 4
                      ? [
                          '(TAMPAK DEPAN)',
                          '(TAMPAK SAMPING)',
                          '(TAMPAK BELAKANG)',
                          '(TAMPAK DALAM)',
                        ]
                      : (selectedPreset == 2
                          ? ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)']
                          : ['(TAMPAK DEPAN)']);
                  store.addRoom(name, views);
                  setState(() {});
                }
                Navigator.pop(ctx);
              },
              child: const Text('Tambah'),
            ),
          ],
        ),
      ),
    );
  }

  void _confirmDeleteRoom(RoomConfig room) {
    if (store.rooms.length <= 1) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Minimal harus ada satu ruang.')),
      );
      return;
    }
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Hapus Ruang?'),
        content: Text(
          'Apakah Anda yakin ingin menghapus "${room.name}" beserta ${room.views.length} tampak dokumentasinya?',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Batal'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () {
              Navigator.pop(ctx);
              store.deleteRoom(room.id);
              setState(() {});
            },
            child: const Text('Hapus'),
          ),
        ],
      ),
    );
  }

  void _showSaveTemplateDialog() {
    final nameCtrl = TextEditingController(text: 'Template ${store.rooms.length} Ruang');
    final descCtrl = TextEditingController();
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Row(
          children: [
            Icon(Icons.bookmark_add_rounded, color: Color(0xFF1E3A8A)),
            SizedBox(width: 8),
            Text('Simpan Template Ruang', style: TextStyle(fontSize: 16)),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'Simpan susunan ruangan saat ini agar bisa dipakai berulang kali di sekolah/proyek lain tanpa perlu mengatur ulang.',
              style: TextStyle(fontSize: 12, color: Colors.black54),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: nameCtrl,
              autofocus: true,
              textCapitalization: TextCapitalization.words,
              decoration: const InputDecoration(
                labelText: 'Nama Template',
                hintText: 'Mis. SD 6 Kelas + Toilet Lengkap',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: descCtrl,
              decoration: const InputDecoration(
                labelText: 'Keterangan (Opsional)',
                hintText: 'Mis. Khusus revitalisasi sekolah dasar',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 10),
            Text(
              'Menyimpan ${store.rooms.length} ruang (${store.rooms.fold<int>(0, (s, r) => s + r.views.length)} tampak)',
              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.blueAccent),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Batal'),
          ),
          FilledButton(
            onPressed: () {
              final n = nameCtrl.text.trim();
              if (n.isNotEmpty) {
                store.saveCurrentRoomsAsTemplate(n, description: descCtrl.text.trim());
                Navigator.pop(ctx);
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text('Template "$n" berhasil disimpan dan siap digunakan!'),
                    backgroundColor: Colors.green,
                  ),
                );
              }
            },
            child: const Text('Simpan Template'),
          ),
        ],
      ),
    );
  }

  void _showTemplatesSheet() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final templates = store.getRevitalisasiTemplates();
          return DraggableScrollableSheet(
            initialChildSize: 0.75,
            minChildSize: 0.5,
            maxChildSize: 0.95,
            expand: false,
            builder: (ctx, scrollCtrl) => Column(
              children: [
                Container(
                  margin: const EdgeInsets.symmetric(vertical: 8),
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: Colors.grey.shade400,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  child: Row(
                    children: [
                      const Icon(Icons.bookmarks_rounded, color: Color(0xFF1E3A8A)),
                      const SizedBox(width: 8),
                      const Expanded(
                        child: Text(
                          'Pilih Template Ruangan',
                          style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.close),
                        onPressed: () => Navigator.pop(ctx),
                      ),
                    ],
                  ),
                ),
                const Divider(height: 1),
                Expanded(
                  child: ListView.builder(
                    controller: scrollCtrl,
                    padding: const EdgeInsets.all(12),
                    itemCount: templates.length,
                    itemBuilder: (ctx, i) {
                      final t = templates[i];
                      final roomCount = t.revitRooms?.length ?? 0;
                      final viewCount = t.revitRooms?.fold<int>(0, (s, r) => s + r.views.length) ?? 0;
                      return Card(
                        elevation: 0,
                        margin: const EdgeInsets.only(bottom: 12),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                          side: BorderSide(
                            color: t.isPreset ? Colors.blue.shade200 : Colors.green.shade200,
                            width: 1.2,
                          ),
                        ),
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: t.isPreset ? Colors.blue.shade50 : Colors.green.shade50,
                                      borderRadius: BorderRadius.circular(6),
                                    ),
                                    child: Text(
                                      t.isPreset ? 'PRESET RESMI' : 'TEMPLATE SAYA',
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.bold,
                                        color: t.isPreset ? Colors.blue.shade900 : Colors.green.shade900,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Text(
                                      t.name,
                                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                                    ),
                                  ),
                                  if (!t.isPreset)
                                    IconButton(
                                      icon: const Icon(Icons.delete_outline, size: 18, color: Colors.red),
                                      tooltip: 'Hapus Template',
                                      onPressed: () {
                                        store.deleteUserRoomTemplate(t.id);
                                        setSheetState(() {});
                                      },
                                    ),
                                ],
                              ),
                              if (t.description.isNotEmpty) ...[
                                const SizedBox(height: 4),
                                Text(
                                  t.description,
                                  style: const TextStyle(fontSize: 12, color: Colors.black54),
                                ),
                              ],
                              const SizedBox(height: 6),
                              Text(
                                '$roomCount Ruang • $viewCount Slot Foto',
                                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.black87),
                              ),
                              const SizedBox(height: 6),
                              if (t.revitRooms != null)
                                Wrap(
                                  spacing: 4,
                                  runSpacing: 4,
                                  children: [
                                    for (final r in t.revitRooms!.take(6))
                                      Chip(
                                        label: Text(r.name, style: const TextStyle(fontSize: 10)),
                                        padding: EdgeInsets.zero,
                                        materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                      ),
                                    if (t.revitRooms!.length > 6)
                                      Chip(
                                        label: Text('+${t.revitRooms!.length - 6} lainnya', style: const TextStyle(fontSize: 10)),
                                        padding: EdgeInsets.zero,
                                        materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                      ),
                                  ],
                                ),
                              const SizedBox(height: 10),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.end,
                                children: [
                                  TextButton.icon(
                                    icon: const Icon(Icons.add, size: 16),
                                    label: const Text('Tambahkan', style: TextStyle(fontSize: 12)),
                                    onPressed: () {
                                      Navigator.pop(ctx);
                                      store.applyRoomTemplate(t, append: true);
                                      setState(() {});
                                      ScaffoldMessenger.of(context).showSnackBar(
                                        SnackBar(
                                          content: Text('Ruangan dari template "${t.name}" berhasil ditambahkan!'),
                                          backgroundColor: Colors.green,
                                        ),
                                      );
                                    },
                                  ),
                                  const SizedBox(width: 8),
                                  FilledButton.icon(
                                    style: FilledButton.styleFrom(
                                      backgroundColor: const Color(0xFF1E3A8A),
                                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                                    ),
                                    icon: const Icon(Icons.sync_alt, size: 16),
                                    label: const Text('Gunakan Template', style: TextStyle(fontSize: 12)),
                                    onPressed: () {
                                      Navigator.pop(ctx);
                                      store.applyRoomTemplate(t, append: false);
                                      setState(() {});
                                      ScaffoldMessenger.of(context).showSnackBar(
                                        SnackBar(
                                          content: Text('Template "${t.name}" diterapkan sebagai susunan ruang!'),
                                          backgroundColor: Colors.green,
                                        ),
                                      );
                                    },
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  void _addView(RoomConfig room) {
    final ctrl = TextEditingController(text: '(TAMPAK ');
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Tambah Tampak: ${room.name}'),
        content: TextField(
          controller: ctrl,
          autofocus: true,
          textCapitalization: TextCapitalization.characters,
          decoration: const InputDecoration(
            labelText: 'Nama Tampak',
            hintText: 'Mis. (TAMPAK ATAP), (TAMPAK SELATAN), dsb.',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
          FilledButton(
            onPressed: () {
              final v = ctrl.text.trim().toUpperCase();
              if (v.isNotEmpty) {
                room.views.add(v);
                store.changed();
                setState(() {});
              }
              Navigator.pop(ctx);
            },
            child: const Text('Simpan'),
          ),
        ],
      ),
    );
  }

  void _editView(RoomConfig room, int index) {
    final ctrl = TextEditingController(text: room.views[index]);
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Ubah Nama Tampak'),
        content: TextField(
          controller: ctrl,
          autofocus: true,
          textCapitalization: TextCapitalization.characters,
          decoration: const InputDecoration(
            labelText: 'Nama Tampak',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () {
              // Hapus view jika diinginkan
              if (room.views.length > 1) {
                room.views.removeAt(index);
                store.changed();
                setState(() {});
              }
              Navigator.pop(ctx);
            },
            child: const Text('Hapus Tampak Ini', style: TextStyle(color: Colors.red)),
          ),
          FilledButton(
            onPressed: () {
              final v = ctrl.text.trim().toUpperCase();
              if (v.isNotEmpty) {
                room.views[index] = v;
                store.changed();
                setState(() {});
              }
              Navigator.pop(ctx);
            },
            child: const Text('Simpan'),
          ),
        ],
      ),
    );
  }

  void _confirmResetRooms() {
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Reset Ruang ke Bawaan?'),
        content: const Text(
          'Semua daftar ruang dan tampak akan dikembalikan ke konfigurasi standar template bawaan.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.orange.shade800),
            onPressed: () {
              store.resetRooms();
              Navigator.pop(ctx);
              setState(() {});
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Daftar ruang telah direset ke bawaan template.')),
              );
            },
            child: const Text('Reset'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final rooms = store.rooms;
    final totalViews = rooms.fold<int>(0, (sum, r) => sum + r.views.length);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Kelola Ruang & Tampak'),
        actions: [
          HistoryActionButtons(store: store, onAfterMutate: () => setState(() {})),
          IconButton(
            tooltip: 'Reset Ruang ke Bawaan',
            icon: const Icon(Icons.restore),
            onPressed: _confirmResetRooms,
          ),
          Padding(
            padding: const EdgeInsets.only(right: 8, top: 8, bottom: 8),
            child: FilledButton.icon(
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFF1B5E20),
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(horizontal: 12),
              ),
              icon: const Icon(Icons.check_circle_rounded, size: 18),
              label: const Text('Simpan', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
              onPressed: () {
                store.save();
                store.changed(forceCheckpoint: true);
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(
                    content: Text('Nama & susunan ruang berhasil disimpan! Otomatis tampil di seluruh dokumen foto.'),
                    backgroundColor: Colors.green,
                    duration: Duration(seconds: 2),
                  ),
                );
                Navigator.pop(context, true);
              },
            ),
          ),
        ],
      ),
      body: ListenableBuilder(
        listenable: store,
        builder: (context, _) => Column(
          children: [
            Container(
              padding: const EdgeInsets.all(12),
              color: Colors.blue.shade50,
              child: Row(
                children: [
                  const Icon(Icons.info_outline, color: Colors.blueAccent),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'Total $totalViews slot foto dari ${rooms.length} ruang. Nama ruang dan tampak otomatis tersinkronisasi ke laporan Excel dan watermark foto GPS.',
                      style: const TextStyle(fontSize: 12, color: Colors.black87),
                    ),
                  ),
                ],
              ),
            ),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              color: Colors.grey.shade50,
              child: Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        foregroundColor: const Color(0xFF1E3A8A),
                        side: const BorderSide(color: Color(0xFF93C5FD)),
                        padding: const EdgeInsets.symmetric(vertical: 10),
                      ),
                      icon: const Icon(Icons.bookmarks_outlined, size: 18),
                      label: const Text('Pilih Template Ruangan', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                      onPressed: _showTemplatesSheet,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: FilledButton.tonalIcon(
                      style: FilledButton.styleFrom(
                        padding: const EdgeInsets.symmetric(vertical: 10),
                      ),
                      icon: const Icon(Icons.bookmark_add_outlined, size: 18),
                      label: const Text('Simpan Template', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                      onPressed: _showSaveTemplateDialog,
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: ReorderableListView.builder(
                padding: const EdgeInsets.only(left: 12, right: 12, top: 12, bottom: 80),
                itemCount: rooms.length,
                // ignore: deprecated_member_use
                onReorder: (oldIndex, newIndex) {
                  if (newIndex > oldIndex) newIndex -= 1;
                  final item = rooms.removeAt(oldIndex);
                  rooms.insert(newIndex, item);
                  store.changed();
                  setState(() {});
                },
                itemBuilder: (context, i) {
                  final room = rooms[i];
                  return Card(
                    key: ValueKey(room.id),
                    margin: const EdgeInsets.only(bottom: 10),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              ReorderableDragStartListener(
                                index: i,
                                child: const Icon(Icons.drag_handle, color: Colors.grey),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  room.name,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 15,
                                  ),
                                ),
                              ),
                              IconButton(
                                tooltip: 'Ubah Nama Ruang',
                                icon: const Icon(Icons.edit, size: 20),
                                onPressed: () => _editRoomName(room),
                              ),
                              IconButton(
                                tooltip: 'Hapus Ruang',
                                icon: const Icon(Icons.delete_outline, size: 20, color: Colors.red),
                                onPressed: () => _confirmDeleteRoom(room),
                              ),
                            ],
                          ),
                          const Divider(),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              for (var vIdx = 0; vIdx < room.views.length; vIdx++)
                                ActionChip(
                                  avatar: const Icon(Icons.photo_camera_outlined, size: 14),
                                  label: Text(room.views[vIdx], style: const TextStyle(fontSize: 11)),
                                  onPressed: () => _editView(room, vIdx),
                                ),
                              ActionChip(
                                avatar: const Icon(Icons.add, size: 14),
                                label: const Text('Tambah Tampak', style: TextStyle(fontSize: 11)),
                                onPressed: () => _addView(room),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _addNewRoom,
        icon: const Icon(Icons.add),
        label: const Text('Tambah Ruang Baru'),
      ),
    );
  }
}
