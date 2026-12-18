import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'camera_screen.dart';
import 'config.dart';
import 'crop_screen.dart';
import 'daily_doc_models.dart';
import 'export_ui.dart';
import 'models.dart';
import 'period_switcher_bar.dart';
import 'send_report_ui.dart';
import 'store.dart';

class DailyDocScreen extends StatefulWidget {
  const DailyDocScreen({super.key, required this.store});

  final Store store;

  @override
  State<DailyDocScreen> createState() => _DailyDocScreenState();
}

class _DailyDocScreenState extends State<DailyDocScreen> {
  Store get s => widget.store;
  DailyDocProject get p => s.dailyDocProject;

  int _selectedPageIndex = 0;

  void _onStoreChanged() {
    if (mounted) setState(() {});
  }

  @override
  void initState() {
    super.initState();
    s.addListener(_onStoreChanged);
  }

  @override
  void dispose() {
    s.removeListener(_onStoreChanged);
    super.dispose();
  }

  DailyDocPage get _currentPage {
    if (p.pages.isEmpty) {
      p.pages.add(DailyDocPage(pageIndex: 1));
    }
    if (_selectedPageIndex >= p.pages.length) {
      _selectedPageIndex = p.pages.length - 1;
    }
    if (_selectedPageIndex < 0) {
      _selectedPageIndex = 0;
    }
    return p.pages[_selectedPageIndex];
  }

  File _photoFile(String slotId) =>
      File('${s.dailyDocPhotoDir.path}/$slotId.jpg');

  bool _hasPhoto(String slotId) {
    return s.hasPhotoAtPath('${s.dailyDocPhotoDir.path}/$slotId.jpg');
  }

  Future<void> _editHeaderInfo() async {
    final pekCtrl = TextEditingController(text: p.pekerjaan);
    final lokCtrl = TextEditingController(text: p.lokasi);
    final thnCtrl = TextEditingController(text: p.tahun);
    DateTime pickedDate = DateTime(p.tanggal.year, p.tanggal.month, p.tanggal.day);

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          title: const Text('Edit Informasi Dokumen Harian',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: pekCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'Pekerjaan',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: lokCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Lokasi',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: thnCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Tahun',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 8),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Tanggal Dokumentasi',
                      style: TextStyle(fontSize: 13)),
                  subtitle: Text(formatShortDateId(pickedDate),
                      style: const TextStyle(fontSize: 12)),
                  trailing: const Icon(Icons.calendar_month, size: 20),
                  onTap: () async {
                    final d = await showDatePicker(
                      context: ctx,
                      initialDate: pickedDate,
                      firstDate: DateTime(2024),
                      lastDate: DateTime(2035),
                    );
                    if (d != null) {
                      setDlgState(() {
                        pickedDate = DateTime(d.year, d.month, d.day);
                      });
                    }
                  },
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Batal'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Simpan'),
            ),
          ],
        ),
      ),
    );

    if (ok == true) {
      if (pickedDate.year != p.tanggal.year ||
          pickedDate.month != p.tanggal.month ||
          pickedDate.day != p.tanggal.day) {
        s.switchDailyDocDate(pickedDate);
        _selectedPageIndex = 0;
      }
      setState(() {
        p.pekerjaan = pekCtrl.text.trim();
        p.lokasi = lokCtrl.text.trim();
        p.tahun = thnCtrl.text.trim();
      });
      s.saveDailyDoc(immediate: true);
    }
  }

  Future<void> _editSectionTitle() async {
    final ctrl = TextEditingController(text: _currentPage.sectionTitle);
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: const Text('Ubah Judul Bagian / Keterangan Tabel',
            style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
        content: TextField(
          controller: ctrl,
          maxLines: 2,
          decoration: const InputDecoration(
            labelText: 'Judul / Uraian Kegiatan',
            hintText: 'Misal: Pemeliharaan Kantor Dinas Perpustakaan...',
            border: OutlineInputBorder(),
            isDense: true,
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Batal'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Simpan'),
          ),
        ],
      ),
    );

    if (ok == true) {
      setState(() {
        _currentPage.sectionTitle = ctrl.text.trim();
      });
      s.saveDailyDoc(immediate: true);
    }
  }

  void _addNewPage() {
    setState(() {
      final newPage = p.addPage();
      _selectedPageIndex = p.pages.indexOf(newPage);
    });
    s.saveDailyDoc(immediate: true);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('Halaman ${_selectedPageIndex + 1} berhasil ditambahkan.'),
        duration: const Duration(seconds: 2),
      ),
    );
  }

  Future<void> _deleteCurrentPage() async {
    if (p.pages.length <= 1) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Minimal harus ada 1 halaman.')),
      );
      return;
    }

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Hapus Halaman Ini?'),
        content: Text(
            'Halaman ${_selectedPageIndex + 1} beserta 6 foto di dalamnya akan dihapus.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Batal'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Hapus'),
          ),
        ],
      ),
    );

    if (ok == true) {
      final removed = _currentPage;
      // Hapus foto-fotonya dari disk
      for (final slot in removed.slots) {
        final f = _photoFile(slot.slotId);
        if (f.existsSync()) {
          try {
            f.deleteSync();
          } catch (_) {}
        }
      }
      setState(() {
        p.removePage(removed.pageIndex);
        if (_selectedPageIndex >= p.pages.length) {
          _selectedPageIndex = p.pages.length - 1;
        }
      });
      s.saveDailyDoc(immediate: true);
    }
  }

  Future<void> _resetToDefaultSettings() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: const Row(
          children: [
            Icon(Icons.restart_alt_rounded, color: Colors.orange, size: 24),
            SizedBox(width: 8),
            Text('Reset Setting Awal?'),
          ],
        ),
        content: const Text(
          'Format teks Pekerjaan, Lokasi, Tahun, dan Judul Tabel akan dikembalikan ke pengaturan default bawaan sistem.\n\nFoto-foto yang sudah ada tidak akan dihapus.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Batal'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.orange.shade800),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Kembalikan ke Default'),
          ),
        ],
      ),
    );

    if (ok == true) {
      setState(() {
        p.pekerjaan =
            'Belanja Modal Bangunan Gedung Kantor (Pemeliharaan Kantor Dinas Perpustakaan dan Kearsipan;\n'
            'Pemeliharaan Gedung Depo Arsip; Pemeliharaan Perpustakaan Kontainer RTH)';
        p.lokasi = 'KOTA MOJOKERTO';
        p.tahun = '2026';
        for (final page in p.pages) {
          page.sectionTitle =
              'Pemeliharaan Kantor Dinas Perpustakaan dan Kearsipan';
        }
      });
      s.saveDailyDoc(immediate: true);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Setting Dokumentasi Harian berhasil dikembalikan ke awal.'),
          backgroundColor: Colors.green,
        ),
      );
    }
  }

  Future<void> _takePhoto(DailyDocPhotoSlot slot, {bool withGps = true}) async {
    final slotObj = Slot(
      slot.slotId,
      'Foto ${slot.slotId}',
      '',
      16.0 / 9.0,
    );

    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => CameraScreen(
          slot: slotObj,
          enableGps: withGps,
          projectTitle: '${p.pekerjaan} - Harian',
          onCustomSave: (rawBytes, wm, crop) async {
            await s.saveSlotPhotoToDir(
              s.dailyDocPhotoDir,
              slot.slotId,
              rawBytes,
              slotObj.aspect,
              wm: wm,
              crop: crop,
            );
            p.photoMeta[slot.slotId] = wm != null
                ? PhotoMeta(
                    hasGps: true,
                    lat: wm.lat,
                    lng: wm.lng,
                    accuracy: wm.accuracy,
                    address: wm.address,
                    time: wm.time,
                  )
                : PhotoMeta(hasGps: false, time: DateTime.now());
            s.saveDailyDoc(immediate: true);
          },
        ),
      ),
    );
    if (mounted) setState(() {});
  }

  Future<void> _showPhotoPicker(DailyDocPhotoSlot slot, int slotNumber) async {
    final hasP = _hasPhoto(slot.slotId);
    await showModalBottomSheet<void>(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0F4C97).withValues(alpha: 0.1),
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(Icons.add_a_photo_rounded,
                        color: Color(0xFF0F4C97), size: 22),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Pilih Sumber Foto $slotNumber',
                          style: const TextStyle(
                              fontWeight: FontWeight.bold, fontSize: 15),
                        ),
                        Text(
                          _currentPage.sectionTitle,
                          style: TextStyle(
                              fontSize: 12, color: Colors.grey.shade700),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              const Divider(height: 1),
              const SizedBox(height: 6),
              // Opsi 1: Pake MapTag (GPS & Tanggal)
              ListTile(
                contentPadding:
                    const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                leading: CircleAvatar(
                  backgroundColor: Colors.blue.shade50,
                  child: Icon(Icons.gps_fixed_rounded,
                      color: Colors.blue.shade800),
                ),
                title: const Text(
                  'Ambil Foto MapTag (GPS Aktif)',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13.5),
                ),
                subtitle: const Text(
                  'Kamera dengan stempel koordinat peta, lokasi & tanggal/waktu',
                  style: TextStyle(fontSize: 11.5),
                ),
                onTap: () {
                  Navigator.pop(ctx);
                  _takePhoto(slot, withGps: true);
                },
              ),
              const Divider(height: 1, indent: 56),
              // Opsi 2: Tidak Pake MapTag (Biasa)
              ListTile(
                contentPadding:
                    const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                leading: CircleAvatar(
                  backgroundColor: Colors.teal.shade50,
                  child: Icon(Icons.camera_alt_outlined,
                      color: Colors.teal.shade800),
                ),
                title: const Text(
                  'Ambil Foto Biasa (Tanpa MapTag/GPS)',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13.5),
                ),
                subtitle: const Text(
                  'Foto polos jernih standar tanpa stempel teks koordinat',
                  style: TextStyle(fontSize: 11.5),
                ),
                onTap: () {
                  Navigator.pop(ctx);
                  _takePhoto(slot, withGps: false);
                },
              ),
              const Divider(height: 1, indent: 56),
              // Opsi 3: Pilih dari Galeri
              ListTile(
                contentPadding:
                    const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                leading: CircleAvatar(
                  backgroundColor: Colors.amber.shade50,
                  child: Icon(Icons.photo_library_outlined,
                      color: Colors.amber.shade900),
                ),
                title: const Text(
                  'Pilih dari Galeri HP',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13.5),
                ),
                subtitle: const Text(
                  'Ambil foto dari memori galeri ponsel yang sudah tersimpan',
                  style: TextStyle(fontSize: 11.5),
                ),
                onTap: () {
                  Navigator.pop(ctx);
                  _pickPhoto(slot);
                },
              ),
              if (hasP) ...[
                const Divider(height: 1, indent: 56),
                ListTile(
                  contentPadding:
                      const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  leading: CircleAvatar(
                    backgroundColor: Colors.grey.shade100,
                    child: const Icon(Icons.fullscreen_rounded,
                        color: Colors.black87),
                  ),
                  title: const Text(
                    'Lihat Foto Layar Penuh',
                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13.5),
                  ),
                  onTap: () {
                    Navigator.pop(ctx);
                    _viewPhotoFullscreen(slot);
                  },
                ),
                const Divider(height: 1, indent: 56),
                ListTile(
                  contentPadding:
                      const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  leading: CircleAvatar(
                    backgroundColor: Colors.red.shade50,
                    child: const Icon(Icons.delete_outline, color: Colors.red),
                  ),
                  title: const Text(
                    'Hapus Foto',
                    style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 13.5,
                        color: Colors.red),
                  ),
                  onTap: () {
                    Navigator.pop(ctx);
                    _deletePhoto(slot);
                  },
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _pickPhoto(DailyDocPhotoSlot slot) async {
    try {
      final x = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        maxWidth: 2400,
        imageQuality: 90,
      );
      if (x == null) return;
      final raw = await x.readAsBytes();
      final normalized = await normalizeImageBytes(raw);
      if (!mounted) return;

      final crop = await PhotoCropDialog.show(
        context,
        rawBytes: normalized,
        aspect: 16.0 / 9.0,
        title: 'Potong Foto Harian',
      );
      if (crop == null) return;

      await s.saveSlotPhotoToDir(
        s.dailyDocPhotoDir,
        slot.slotId,
        normalized,
        16.0 / 9.0,
        crop: crop,
      );
      p.photoMeta[slot.slotId] = PhotoMeta(
        hasGps: false,
        time: DateTime.now(),
      );
      s.saveDailyDoc(immediate: true);
      if (mounted) {
        setState(() {});
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Foto dari galeri berhasil disimpan.'),
            backgroundColor: Colors.green,
            duration: Duration(seconds: 2),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Gagal memproses foto galeri: $e')),
        );
      }
    }
  }

  void _deletePhoto(DailyDocPhotoSlot slot) {
    unawaited(s.deleteSlotPhotoFromDir(s.dailyDocPhotoDir, slot.slotId));
    p.photoMeta.remove(slot.slotId);
    s.saveDailyDoc(immediate: true);
    setState(() {});
  }

  void _viewPhotoFullscreen(DailyDocPhotoSlot slot) {
    final f = _photoFile(slot.slotId);
    if (!f.existsSync()) return;

    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => Scaffold(
          backgroundColor: Colors.black,
          appBar: AppBar(
            backgroundColor: Colors.black,
            foregroundColor: Colors.white,
            title: Text(_currentPage.sectionTitle,
                style: const TextStyle(fontSize: 14)),
          ),
          body: Center(
            child: InteractiveViewer(
              minScale: 0.8,
              maxScale: 4.0,
              child: Image.file(f),
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _openExportSheet() async {
    final count = p.pages.fold<int>(
      0,
      (sum, page) =>
          sum + page.slots.where((s) => _hasPhoto(s.slotId)).length,
    );

    await showCanvaExportSheet(
      context,
      title: 'Unduh Dokumentasi Pekerjaan Harian',
      subtitle: p.pekerjaan,
      photoCount: count,
      folderContext: const ExportFolderContext(
        programName: 'Dokumentasi Harian',
        weekNumber: 1,
        dayName: 'Harian',
      ),
      onBuildXlsx: (size) => s.exportDailyDocXlsx(size: size),
      onBuildPdf: (size) => s.exportDailyDocPdf(size: size),
    );
  }

  Future<void> _sendReportToCloud() async {
    await showSendReportToAdminDialog(
      context,
      store: s,
      programType: 'dok_harian',
    );
  }

  @override
  Widget build(BuildContext context) {
    final page = _currentPage;

    return Scaffold(
      backgroundColor: const Color(0xFFF3F6FB),
      appBar: AppBar(
        title: const Text('Dokumentasi Harian',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 17)),
        backgroundColor: const Color(0xFF0F4C97),
        foregroundColor: Colors.white,
        elevation: 0,
        actions: [
          IconButton(
            tooltip: 'Reset Setting Awal',
            icon: const Icon(Icons.restart_alt_rounded),
            onPressed: _resetToDefaultSettings,
          ),
          IconButton(
            tooltip: 'Kirim / Sinkronisasi Cloud',
            icon: const Icon(Icons.cloud_upload_rounded),
            onPressed: _sendReportToCloud,
          ),
          IconButton(
            tooltip: 'Unduh Excel & PDF',
            icon: const Icon(Icons.download_rounded),
            onPressed: _openExportSheet,
          ),
        ],
      ),
      body: Column(
        children: [
          // Header Dokumen Card
          Container(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
            decoration: const BoxDecoration(
              color: Color(0xFF0F4C97),
              borderRadius: BorderRadius.vertical(bottom: Radius.circular(20)),
            ),
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: Colors.white24),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(Icons.description_rounded,
                          color: Colors.white, size: 18),
                      const SizedBox(width: 8),
                      const Expanded(
                        child: Text(
                          'DATA INFORMASI PEKERJAAN',
                          style: TextStyle(
                            color: Colors.white70,
                            fontWeight: FontWeight.bold,
                            fontSize: 11.5,
                            letterSpacing: 0.5,
                          ),
                        ),
                      ),
                      InkWell(
                        onTap: _resetToDefaultSettings,
                        borderRadius: BorderRadius.circular(12),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: Colors.amber.shade100,
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.restart_alt_rounded, size: 14, color: Colors.orange.shade900),
                              const SizedBox(width: 3),
                              Text('Reset Awal',
                                  style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.bold,
                                      color: Colors.orange.shade900)),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 6),
                      InkWell(
                        onTap: _editHeaderInfo,
                        borderRadius: BorderRadius.circular(12),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 10, vertical: 4),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: const Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.edit, size: 14, color: Color(0xFF0F4C97)),
                              SizedBox(width: 4),
                              Text('Ubah Data',
                                  style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.bold,
                                      color: Color(0xFF0F4C97))),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(
                    p.pekerjaan,
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.bold,
                      fontSize: 13,
                    ),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Lokasi: ${p.lokasi}',
                          style: const TextStyle(color: Colors.white70, fontSize: 11.5),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        'Tgl: ${formatShortDateId(p.tanggal)} • ${p.tahun}',
                        style: const TextStyle(color: Colors.white70, fontSize: 11.5),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),

          PeriodSwitcherBar(
            margin: const EdgeInsets.fromLTRB(12, 8, 12, 6),
            title: 'Tanggal Dokumentasi Harian (Tersimpan Per Tanggal)',
            activeLabel: formatShortDateId(p.tanggal),
            accentColor: const Color(0xFF0F4C97),
            savedPeriods: [
              for (final item in s.getSavedDailyDocDates())
                SavedPeriodOption(
                  date: item.date,
                  label: '${item.date.day}/${item.date.month}',
                  photoCount: item.photoCount,
                  isCurrent: item.isCurrent,
                ),
            ],
            onPrev: () {
              s.switchDailyDocDate(
                  p.tanggal.subtract(const Duration(days: 1)));
              if (mounted) setState(() => _selectedPageIndex = 0);
            },
            onNext: () {
              s.switchDailyDocDate(p.tanggal.add(const Duration(days: 1)));
              if (mounted) setState(() => _selectedPageIndex = 0);
            },
            onPickDate: () async {
              final picked = await showDatePicker(
                context: context,
                initialDate: p.tanggal,
                firstDate: DateTime(2024),
                lastDate: DateTime(2035),
              );
              if (picked != null) {
                s.switchDailyDocDate(picked);
                if (mounted) setState(() => _selectedPageIndex = 0);
              }
            },
            onSelectSaved: (d) {
              s.switchDailyDocDate(d);
              if (mounted) setState(() => _selectedPageIndex = 0);
            },
          ),

          // Bar Pilihan Halaman (Page Selector)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            color: Colors.white,
            child: Row(
              children: [
                Expanded(
                  child: SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: List.generate(p.pages.length, (i) {
                        final isSel = i == _selectedPageIndex;
                        return Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: ChoiceChip(
                            label: Text('Halaman ${i + 1}'),
                            selected: isSel,
                            selectedColor: const Color(0xFF0F4C97),
                            labelStyle: TextStyle(
                              color: isSel ? Colors.white : Colors.black87,
                              fontWeight:
                                  isSel ? FontWeight.bold : FontWeight.normal,
                              fontSize: 12,
                            ),
                            onSelected: (_) {
                              setState(() => _selectedPageIndex = i);
                            },
                          ),
                        );
                      }),
                    ),
                  ),
                ),
                FilledButton.tonalIcon(
                  style: FilledButton.styleFrom(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    backgroundColor: Colors.blue.shade50,
                  ),
                  onPressed: _addNewPage,
                  icon: const Icon(Icons.add, size: 16, color: Color(0xFF0F4C97)),
                  label: const Text('+ Halaman',
                      style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.bold,
                          color: Color(0xFF0F4C97))),
                ),
              ],
            ),
          ),

          const Divider(height: 1, thickness: 1, color: Color(0xFFE2E8F0)),

          // Konten 6 Foto di Halaman Aktif
          Expanded(
            child: ListView(
              padding: const EdgeInsets.all(12),
              children: [
                // Section Title Bar (Bisa di-CRUD)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: Colors.black26),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          page.sectionTitle,
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w600,
                            color: Colors.black87,
                          ),
                        ),
                      ),
                      IconButton(
                        tooltip: 'Ubah Judul Bagian',
                        icon: const Icon(Icons.edit_outlined, size: 18),
                        onPressed: _editSectionTitle,
                        visualDensity: VisualDensity.compact,
                      ),
                      if (p.pages.length > 1)
                        IconButton(
                          tooltip: 'Hapus Halaman Ini',
                          icon: const Icon(Icons.delete_outline,
                              size: 18, color: Colors.red),
                          onPressed: _deleteCurrentPage,
                          visualDensity: VisualDensity.compact,
                        ),
                    ],
                  ),
                ),

                // Grid 6 Foto (2 Baris x 3 Kolom)
                _buildPhotoGridRow(page, [0, 1, 2]),
                const SizedBox(height: 10),
                _buildPhotoGridRow(page, [3, 4, 5]),

                const SizedBox(height: 24),
              ],
            ),
          ),
        ],
      ),
      bottomNavigationBar: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        decoration: BoxDecoration(
          color: Colors.white,
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.06),
              blurRadius: 8,
              offset: const Offset(0, -3),
            ),
          ],
        ),
        child: SafeArea(
          child: Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    side: const BorderSide(color: Color(0xFF0F4C97)),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12)),
                  ),
                  onPressed: _openExportSheet,
                  icon: const Icon(Icons.download_rounded,
                      color: Color(0xFF0F4C97)),
                  label: const Text(
                    'Unduh XLSX & PDF',
                    style: TextStyle(
                        fontWeight: FontWeight.bold, color: Color(0xFF0F4C97)),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: FilledButton.icon(
                  style: FilledButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    backgroundColor: const Color(0xFF0F4C97),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12)),
                  ),
                  onPressed: _sendReportToCloud,
                  icon: const Icon(Icons.cloud_upload_rounded),
                  label: const Text(
                    'Kirim ke Cloud',
                    style: TextStyle(fontWeight: FontWeight.bold),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildPhotoGridRow(DailyDocPage page, List<int> slotIndices) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: slotIndices.map((idx) {
        final slot = idx < page.slots.length ? page.slots[idx] : null;
        return Expanded(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 3),
            child: slot != null ? _buildSlotCard(slot, idx + 1) : const SizedBox(),
          ),
        );
      }).toList(),
    );
  }

  Widget _buildSlotCard(DailyDocPhotoSlot slot, int number) {
    final hasP = _hasPhoto(slot.slotId);
    final file = _photoFile(slot.slotId);

    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(
          color: hasP ? const Color(0xFF0F4C97) : Colors.black12,
          width: hasP ? 1.4 : 1,
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.04),
            blurRadius: 4,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Gambar atau Placeholder Interaktif
          AspectRatio(
            aspectRatio: 16 / 9,
            child: ClipRRect(
              borderRadius:
                  const BorderRadius.vertical(top: Radius.circular(9)),
              child: InkWell(
                onTap: () {
                  if (hasP) {
                    _viewPhotoFullscreen(slot);
                  } else {
                    _showPhotoPicker(slot, number);
                  }
                },
                child: hasP
                    ? Stack(
                        fit: StackFit.expand,
                        children: [
                          Image.file(file, fit: BoxFit.cover),
                          Positioned(
                            bottom: 4,
                            right: 4,
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 5, vertical: 2),
                              decoration: BoxDecoration(
                                color: Colors.black54,
                                borderRadius: BorderRadius.circular(4),
                              ),
                              child: const Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.zoom_in,
                                      size: 12, color: Colors.white),
                                  SizedBox(width: 2),
                                  Text('Lihat',
                                      style: TextStyle(
                                          fontSize: 9.5, color: Colors.white)),
                                ],
                              ),
                            ),
                          ),
                        ],
                      )
                    : Container(
                        color: const Color(0xFFF1F5F9),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Icon(Icons.add_a_photo_outlined,
                                size: 24, color: Colors.blueGrey.shade400),
                            const SizedBox(height: 2),
                            Text(
                              'Pilih / Jepret',
                              style: TextStyle(
                                fontSize: 9.5,
                                color: Colors.blueGrey.shade600,
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                          ],
                        ),
                      ),
              ),
            ),
          ),

          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 5),
            child: Column(
              children: [
                Text(
                  'Foto $number',
                  style: const TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.bold,
                    color: Color(0xFF0F4C97),
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 4),
                if (!hasP)
                  InkWell(
                    onTap: () => _showPhotoPicker(slot, number),
                    borderRadius: BorderRadius.circular(6),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      decoration: BoxDecoration(
                        color: const Color(0xFF0F4C97).withValues(alpha: 0.08),
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(
                            color:
                                const Color(0xFF0F4C97).withValues(alpha: 0.2)),
                      ),
                      child: const Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(Icons.camera_alt_outlined,
                              size: 13, color: Color(0xFF0F4C97)),
                          SizedBox(width: 3),
                          Text(
                            'Ambil Foto',
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.bold,
                              color: Color(0xFF0F4C97),
                            ),
                          ),
                        ],
                      ),
                    ),
                  )
                else
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                    children: [
                      InkWell(
                        onTap: () => _showPhotoPicker(slot, number),
                        borderRadius: BorderRadius.circular(6),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 6, vertical: 3),
                          decoration: BoxDecoration(
                            color: Colors.blue.shade50,
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.edit,
                                  size: 11, color: Colors.blue.shade900),
                              const SizedBox(width: 2),
                              Text('Ganti',
                                  style: TextStyle(
                                      fontSize: 9.5,
                                      fontWeight: FontWeight.bold,
                                      color: Colors.blue.shade900)),
                            ],
                          ),
                        ),
                      ),
                      InkWell(
                        onTap: () => _deletePhoto(slot),
                        borderRadius: BorderRadius.circular(6),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 6, vertical: 3),
                          decoration: BoxDecoration(
                            color: Colors.red.shade50,
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: const Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.delete_outline,
                                  size: 11, color: Colors.red),
                              SizedBox(width: 2),
                              Text('Hapus',
                                  style: TextStyle(
                                      fontSize: 9.5,
                                      fontWeight: FontWeight.bold,
                                      color: Colors.red)),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
