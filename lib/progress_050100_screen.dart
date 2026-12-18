import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'camera_screen.dart';
import 'config.dart';
import 'crop_screen.dart';
import 'export_ui.dart';
import 'models.dart';
import 'period_switcher_bar.dart';
import 'progress_050100_models.dart';
import 'send_report_ui.dart';
import 'store.dart';

class Progress050100Screen extends StatefulWidget {
  const Progress050100Screen({super.key, required this.store});

  final Store store;

  @override
  State<Progress050100Screen> createState() => _Progress050100ScreenState();
}

class _Progress050100ScreenState extends State<Progress050100Screen> {
  Store get s => widget.store;
  Progress050100Project get p => s.progress050100Project;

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

  Progress050100Page get _currentPage {
    if (p.pages.isEmpty) {
      p.pages.add(Progress050100Page(pageIndex: 1));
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
      File('${s.progress050100PhotoDir.path}/$slotId.jpg');

  bool _hasPhoto(String slotId) {
    return s.hasPhotoAtPath('${s.progress050100PhotoDir.path}/$slotId.jpg');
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
          title: const Text('Edit Informasi Dokumen 0% 50% 100%',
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
        s.switchProgress050100Date(pickedDate);
        _selectedPageIndex = 0;
      }
      setState(() {
        p.pekerjaan = pekCtrl.text.trim();
        p.lokasi = lokCtrl.text.trim();
        p.tahun = thnCtrl.text.trim();
      });
      s.saveProgress050100(immediate: true);
    }
  }

  Future<void> _editColHeader(int colIndex) async {
    while (p.colHeaders.length <= colIndex) {
      p.colHeaders.add('DOKUMENTASI');
    }
    final currentVal = p.colHeaders[colIndex];
    final ctrl = TextEditingController(text: currentVal);

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Text('Ubah Judul Kolom ${colIndex + 1}',
            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Anda dapat mengubah persentase tahapan (misal 0% diubah ke 5%):',
              style: TextStyle(fontSize: 12, color: Colors.black54),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: ctrl,
              decoration: const InputDecoration(
                labelText: 'Label Kolom',
                hintText: 'Misal: DOKUMENTASI 5%',
                border: OutlineInputBorder(),
                isDense: true,
              ),
            ),
          ],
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
        p.colHeaders[colIndex] = ctrl.text.trim();
      });
      s.saveProgress050100(immediate: true);
    }
  }

  void _addNewPage() {
    setState(() {
      final newPage = p.addPage();
      _selectedPageIndex = p.pages.indexOf(newPage);
    });
    s.saveProgress050100(immediate: true);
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
            'Halaman ${_selectedPageIndex + 1} beserta seluruh foto di dalamnya akan dihapus.'),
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
      for (final titik in removed.titiks) {
        for (final sId in [titik.slotCol1, titik.slotCol2, titik.slotCol3]) {
          final f = _photoFile(sId);
          if (f.existsSync()) {
            try {
              f.deleteSync();
            } catch (_) {}
          }
        }
      }
      setState(() {
        p.removePage(removed.pageIndex);
        if (_selectedPageIndex >= p.pages.length) {
          _selectedPageIndex = p.pages.length - 1;
        }
      });
      s.saveProgress050100(immediate: true);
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
          'Format teks Pekerjaan, Lokasi, Tahun, dan 3 Judul Kolom (0%, 50%, 100%) akan dikembalikan ke pengaturan default bawaan sistem.\n\nFoto-foto yang sudah ada tidak akan dihapus.',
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
            'BELANJA MODAL BANGUNAN GEDUNG KANTOR (PEMELIHARAAN KANTOR DINAS PERPUSTAKAAN)';
        p.lokasi = 'DINAS PERPUSTAKAAN DAN KEARSIPAN KOTA MOJOKERTO';
        p.tahun = '2026';
        p.colHeaders = ['DOKUMENTASI 0%', 'DOKUMENTASI 50%', 'DOKUMENTASI 100%'];
        for (final page in p.pages) {
          for (var i = 0; i < page.titiks.length; i++) {
            page.titiks[i].label = 'Titik ${(page.pageIndex - 1) * 2 + i + 1}';
          }
        }
      });
      s.saveProgress050100(immediate: true);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Setting Dokumentasi 0% 50% 100% berhasil dikembalikan ke awal.'),
          backgroundColor: Colors.green,
        ),
      );
    }
  }

  Future<void> _takePhoto(String slotId, String colLabel, {bool withGps = true}) async {
    final slotObj = Slot(
      slotId,
      colLabel,
      '',
      16.0 / 9.0,
    );

    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => CameraScreen(
          slot: slotObj,
          enableGps: withGps,
          projectTitle: '${p.pekerjaan} - $colLabel',
          onCustomSave: (rawBytes, wm, crop) async {
            await s.saveSlotPhotoToDir(
              s.progress050100PhotoDir,
              slotId,
              rawBytes,
              slotObj.aspect,
              wm: wm,
              crop: crop,
            );
            p.photoMeta[slotId] = wm != null
                ? PhotoMeta(
                    hasGps: true,
                    lat: wm.lat,
                    lng: wm.lng,
                    accuracy: wm.accuracy,
                    address: wm.address,
                    time: wm.time,
                  )
                : PhotoMeta(hasGps: false, time: DateTime.now());
            s.saveProgress050100(immediate: true);
          },
        ),
      ),
    );
    if (mounted) setState(() {});
  }

  Future<void> _showPhotoPicker(String slotId, String colLabel) async {
    final hasP = _hasPhoto(slotId);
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
                      color: const Color(0xFF00796B).withValues(alpha: 0.1),
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(Icons.add_a_photo_rounded,
                        color: Color(0xFF00796B), size: 22),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Pilih Sumber Foto - $colLabel',
                          style: const TextStyle(
                              fontWeight: FontWeight.bold, fontSize: 15),
                        ),
                        Text(
                          p.pekerjaan,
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
                  'Kamera dengan stempel koordinat GPS, peta & waktu otomatis',
                  style: TextStyle(fontSize: 11.5),
                ),
                onTap: () {
                  Navigator.pop(ctx);
                  _takePhoto(slotId, colLabel, withGps: true);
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
                  _takePhoto(slotId, colLabel, withGps: false);
                },
              ),
              const Divider(height: 1, indent: 56),
              // Opsi 3: Pilih dari Galeri HP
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
                  _pickPhoto(slotId, colLabel);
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
                    _viewPhotoFullscreen(slotId, colLabel);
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
                    _deletePhoto(slotId);
                  },
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _pickPhoto(String slotId, String colLabel) async {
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
        title: 'Potong Foto $colLabel',
      );
      if (crop == null) return;

      await s.saveSlotPhotoToDir(
        s.progress050100PhotoDir,
        slotId,
        normalized,
        16.0 / 9.0,
        crop: crop,
      );
      p.photoMeta[slotId] = PhotoMeta(
        hasGps: false,
        time: DateTime.now(),
      );
      s.saveProgress050100(immediate: true);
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

  void _deletePhoto(String slotId) {
    unawaited(s.deleteSlotPhotoFromDir(s.progress050100PhotoDir, slotId));
    p.photoMeta.remove(slotId);
    s.saveProgress050100(immediate: true);
    setState(() {});
  }

  void _viewPhotoFullscreen(String slotId, String colLabel) {
    final f = _photoFile(slotId);
    if (!f.existsSync()) return;

    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => Scaffold(
          backgroundColor: Colors.black,
          appBar: AppBar(
            backgroundColor: Colors.black,
            foregroundColor: Colors.white,
            title: Text(colLabel, style: const TextStyle(fontSize: 14)),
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
    var count = 0;
    for (final page in p.pages) {
      for (final t in page.titiks) {
        for (final sId in [t.slotCol1, t.slotCol2, t.slotCol3]) {
          if (_hasPhoto(sId)) count++;
        }
      }
    }

    await showCanvaExportSheet(
      context,
      title: 'Unduh Dokumentasi 0% 50% 100%',
      subtitle: p.pekerjaan,
      photoCount: count,
      folderContext: const ExportFolderContext(
        programName: '0 50 100',
        weekNumber: 1,
        dayName: 'Progres Fisik',
      ),
      onBuildXlsx: (size) => s.exportProgress050100Xlsx(size: size),
      onBuildPdf: (size) => s.exportProgress050100Pdf(size: size),
    );
  }

  Future<void> _sendReportToCloud() async {
    await showSendReportToAdminDialog(
      context,
      store: s,
      programType: '0_50_100',
    );
  }

  @override
  Widget build(BuildContext context) {
    final page = _currentPage;
    final header1 =
        p.colHeaders.isNotEmpty ? p.colHeaders[0] : 'DOKUMENTASI 0%';
    final header2 =
        p.colHeaders.length > 1 ? p.colHeaders[1] : 'DOKUMENTASI 50%';
    final header3 =
        p.colHeaders.length > 2 ? p.colHeaders[2] : 'DOKUMENTASI 100%';

    return Scaffold(
      backgroundColor: const Color(0xFFF3F6FB),
      appBar: AppBar(
        title: const Text('Dokumentasi 0% 50% 100%',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 17)),
        backgroundColor: const Color(0xFF00796B),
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
              color: Color(0xFF00796B),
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
                      const Icon(Icons.apartment_rounded,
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
                              Icon(Icons.edit, size: 14, color: Color(0xFF00796B)),
                              SizedBox(width: 4),
                              Text('Ubah Data',
                                  style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.bold,
                                      color: Color(0xFF00796B))),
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
                          style: const TextStyle(
                              color: Colors.white70, fontSize: 11.5),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        'Tgl: ${formatShortDateId(p.tanggal)} • ${p.tahun}',
                        style: const TextStyle(
                            color: Colors.white70, fontSize: 11.5),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),

          PeriodSwitcherBar(
            margin: const EdgeInsets.fromLTRB(12, 8, 12, 6),
            title: 'Tanggal Dokumentasi 0% 50% 100% (Tersimpan Per Tanggal)',
            activeLabel: formatShortDateId(p.tanggal),
            accentColor: const Color(0xFF00796B),
            savedPeriods: [
              for (final item in s.getSavedProgress050100Dates())
                SavedPeriodOption(
                  date: item.date,
                  label: '${item.date.day}/${item.date.month}',
                  photoCount: item.photoCount,
                  isCurrent: item.isCurrent,
                ),
            ],
            onPrev: () {
              s.switchProgress050100Date(
                  p.tanggal.subtract(const Duration(days: 1)));
              if (mounted) setState(() => _selectedPageIndex = 0);
            },
            onNext: () {
              s.switchProgress050100Date(p.tanggal.add(const Duration(days: 1)));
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
                s.switchProgress050100Date(picked);
                if (mounted) setState(() => _selectedPageIndex = 0);
              }
            },
            onSelectSaved: (d) {
              s.switchProgress050100Date(d);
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
                            selectedColor: const Color(0xFF00796B),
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
                    backgroundColor: Colors.teal.shade50,
                  ),
                  onPressed: _addNewPage,
                  icon: const Icon(Icons.add, size: 16, color: Color(0xFF00796B)),
                  label: const Text('+ Halaman',
                      style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.bold,
                          color: Color(0xFF00796B))),
                ),
              ],
            ),
          ),

          const Divider(height: 1, thickness: 1, color: Color(0xFFE2E8F0)),

          // Konten Tabel 3 Kolom
          Expanded(
            child: ListView(
              padding: const EdgeInsets.all(12),
              children: [
                // Info CRUD Header Kolom
                Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'TABEL DOKUMENTASI FISIK',
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.bold,
                          color: Color(0xFF00796B),
                          letterSpacing: 0.5,
                        ),
                      ),
                      if (p.pages.length > 1)
                        TextButton.icon(
                          style: TextButton.styleFrom(
                              foregroundColor: Colors.red,
                              visualDensity: VisualDensity.compact),
                          onPressed: _deleteCurrentPage,
                          icon: const Icon(Icons.delete_outline, size: 16),
                          label: const Text('Hapus Halaman Ini',
                              style: TextStyle(fontSize: 11.5)),
                        ),
                    ],
                  ),
                ),

                // Baris Header 3 Kolom (Tiap kolom bisa di-CRUD nilainya)
                Row(
                  children: [
                    _buildHeaderColWidget(header1, 0),
                    const SizedBox(width: 6),
                    _buildHeaderColWidget(header2, 1),
                    const SizedBox(width: 6),
                    _buildHeaderColWidget(header3, 2),
                  ],
                ),
                const SizedBox(height: 10),

                // Baris Titik 1
                if (page.titiks.isNotEmpty)
                  _buildTitikRow(page.titiks[0], [header1, header2, header3]),
                const SizedBox(height: 12),

                // Baris Titik 2
                if (page.titiks.length > 1)
                  _buildTitikRow(page.titiks[1], [header1, header2, header3]),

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
                    side: const BorderSide(color: Color(0xFF00796B)),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12)),
                  ),
                  onPressed: _openExportSheet,
                  icon: const Icon(Icons.download_rounded,
                      color: Color(0xFF00796B)),
                  label: const Text(
                    'Unduh XLSX & PDF',
                    style: TextStyle(
                        fontWeight: FontWeight.bold, color: Color(0xFF00796B)),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: FilledButton.icon(
                  style: FilledButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    backgroundColor: const Color(0xFF00796B),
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

  Widget _buildHeaderColWidget(String title, int colIdx) {
    return Expanded(
      child: InkWell(
        onTap: () => _editColHeader(colIdx),
        borderRadius: BorderRadius.circular(8),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: Colors.black26),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Flexible(
                child: Text(
                  title,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.bold,
                    color: Colors.black87,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              const SizedBox(width: 4),
              const Icon(Icons.edit, size: 12, color: Color(0xFF00796B)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildTitikRow(Progress050100Titik titik, List<String> labels) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: _buildPhotoBox(titik.slotCol1, labels[0]),
        ),
        const SizedBox(width: 6),
        Expanded(
          child: _buildPhotoBox(titik.slotCol2, labels[1]),
        ),
        const SizedBox(width: 6),
        Expanded(
          child: _buildPhotoBox(titik.slotCol3, labels[2]),
        ),
      ],
    );
  }

  Widget _buildPhotoBox(String slotId, String colLabel) {
    final hasP = _hasPhoto(slotId);
    final file = _photoFile(slotId);

    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(
          color: hasP ? const Color(0xFF00796B) : Colors.black12,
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
          AspectRatio(
            aspectRatio: 16 / 9,
            child: ClipRRect(
              borderRadius:
                  const BorderRadius.vertical(top: Radius.circular(9)),
              child: InkWell(
                onTap: () {
                  if (hasP) {
                    _viewPhotoFullscreen(slotId, colLabel);
                  } else {
                    _showPhotoPicker(slotId, colLabel);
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
                                size: 22, color: Colors.blueGrey.shade400),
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
            child: !hasP
                ? InkWell(
                    onTap: () => _showPhotoPicker(slotId, colLabel),
                    borderRadius: BorderRadius.circular(6),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      decoration: BoxDecoration(
                        color: const Color(0xFF00796B).withValues(alpha: 0.08),
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(
                            color:
                                const Color(0xFF00796B).withValues(alpha: 0.2)),
                      ),
                      child: const Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(Icons.camera_alt_outlined,
                              size: 13, color: Color(0xFF00796B)),
                          SizedBox(width: 3),
                          Text(
                            'Ambil Foto',
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.bold,
                              color: Color(0xFF00796B),
                            ),
                          ),
                        ],
                      ),
                    ),
                  )
                : Row(
                    mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                    children: [
                      InkWell(
                        onTap: () => _showPhotoPicker(slotId, colLabel),
                        borderRadius: BorderRadius.circular(6),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 6, vertical: 3),
                          decoration: BoxDecoration(
                            color: Colors.teal.shade50,
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.edit,
                                  size: 11, color: Colors.teal.shade900),
                              const SizedBox(width: 2),
                              Text('Ganti',
                                  style: TextStyle(
                                      fontSize: 9.5,
                                      fontWeight: FontWeight.bold,
                                      color: Colors.teal.shade900)),
                            ],
                          ),
                        ),
                      ),
                      InkWell(
                        onTap: () => _deletePhoto(slotId),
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
          ),
        ],
      ),
    );
  }
}
