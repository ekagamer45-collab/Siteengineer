import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import 'models.dart';
import 'rehab_models.dart';
import 'store.dart';

/// Struktur folder penyimpanan lokal HP di bawah `Rekapan data`:
/// `Rekapan data/Mingguan/Minggu ke-X/[Harian/<Hari>/]<Program>/`
class ExportFolderContext {
  const ExportFolderContext({
    required this.programName,
    required this.weekNumber,
    this.dayName,
  });

  /// `'Revitalisasi'`, `'Rehabilitasi'`, atau `'Custom'`
  final String programName;
  final int weekNumber;
  /// `null` untuk laporan mingguan, atau nama hari (`'Senin'`, `'Selasa'`, ...) untuk harian.
  final String? dayName;

  String get relativePath {
    final safeProg = programName.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_').trim();
    if (dayName != null && dayName!.trim().isNotEmpty) {
      final safeDay = dayName!.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_').trim();
      return 'Rekapan data/Mingguan/Minggu ke-$weekNumber/Harian/$safeDay/$safeProg';
    }
    return 'Rekapan data/Mingguan/Minggu ke-$weekNumber/$safeProg';
  }
}

/// Pilihan bagian / halaman tertentu yang dapat dipilih untuk diekspor
class ExportPageOption {
  const ExportPageOption({
    required this.id,
    required this.title,
    this.subtitle,
    this.badge,
    required this.photoCount,
    required this.onBuildXlsx,
    required this.onBuildPdf,
    this.folderContext,
  });

  final String id;
  final String title;
  final String? subtitle;
  final String? badge;
  final int photoCount;
  final Future<String> Function(ExportSizeConfig size) onBuildXlsx;
  final Future<String> Function(ExportSizeConfig size) onBuildPdf;
  final ExportFolderContext? folderContext;
}

/// Helper untuk membuat opsi halaman ekspor Revitalisasi (Gabungan 7 hari atau per hari tertentu)
List<ExportPageOption> buildRevitalisasiPageOptions({
  required Store store,
  Project? overrideProject,
  String? overridePhotoDir,
}) {
  final p = overrideProject ?? store.project;
  final dir = overridePhotoDir;
  final options = <ExportPageOption>[
    ExportPageOption(
      id: 'all',
      title: 'Gabungan (Semua Hari 1-7)',
      subtitle: 'Semua sheet harian & dokumentasi foto lengkap 1 minggu',
      badge: 'Lengkap',
      photoCount: store.countAllRevitPhotos(),
      onBuildXlsx: (sz) =>
          store.exportXlsx(size: sz, overrideProject: p, overridePhotoDir: dir),
      onBuildPdf: (sz) =>
          store.exportPdf(size: sz, overrideProject: p, overridePhotoDir: dir),
      folderContext: ExportFolderContext(
        programName: 'Revitalisasi',
        weekNumber: p.minggu,
      ),
    ),
  ];
  for (var i = 0; i < 7; i++) {
    final dayPhotos = store.countAllRevitPhotos(singleDayIndex: i);
    options.add(
      ExportPageOption(
        id: 'day_$i',
        title: 'Hari ${i + 1} (${hariNama[i]})',
        subtitle: 'Laporan & foto hari ${hariNama[i]} saja',
        photoCount: dayPhotos,
        onBuildXlsx: (sz) => store.exportXlsx(
          singleDayIndex: i,
          size: sz,
          overrideProject: p,
          overridePhotoDir: dir,
        ),
        onBuildPdf: (sz) => store.exportPdf(
          singleDayIndex: i,
          size: sz,
          overrideProject: p,
          overridePhotoDir: dir,
        ),
        folderContext: ExportFolderContext(
          programName: 'Revitalisasi',
          weekNumber: p.minggu,
          dayName: hariNama[i],
        ),
      ),
    );
  }
  return options;
}

/// Helper untuk membuat opsi halaman ekspor Rehabilitasi (Gabungan 0_50_100, 0%, 50%, 100%, Laporan Harian)
List<ExportPageOption> buildRehabilitasiPageOptions({
  required Store store,
  RehabProject? overrideProject,
  String? overridePhotoDir,
  int dayIndex = 0,
}) {
  final p = overrideProject ?? store.rehabProject;
  final dir = overridePhotoDir;
  return [
    ExportPageOption(
      id: 'merged_0_50_100',
      title: 'Gabungan (0%, 50%, 100%)',
      subtitle: 'Satu dokumen kompilasi seluruh tahap progres (0%, 50%, 100%)',
      badge: 'Populer',
      photoCount: store.countAllRehabPhotos(overridePhotoDir: dir),
      onBuildXlsx: (sz) => store.exportRehabProgress0_50_100Xlsx(
        dayIndex: dayIndex,
        size: sz,
        overrideProject: p,
        overridePhotoDir: dir,
      ),
      onBuildPdf: (sz) => store.exportRehabProgress0_50_100Pdf(
        dayIndex: dayIndex,
        size: sz,
        overrideProject: p,
        overridePhotoDir: dir,
      ),
      folderContext: ExportFolderContext(
        programName: '0_50_100-Pengawas',
        weekNumber: p.minggu,
        dayName: hariNama[dayIndex],
      ),
    ),
    ExportPageOption(
      id: '0pct',
      title: 'Progres 0% (Kondisi Awal)',
      subtitle: 'Dokumentasi kondisi awal / lahan kosong sebelum pengerjaan',
      photoCount: 6,
      onBuildXlsx: (sz) => store.exportRehabSingleProgressXlsx(
        stagePct: 0,
        dayIndex: dayIndex,
        size: sz,
        overrideProject: p,
        overridePhotoDir: dir,
      ),
      onBuildPdf: (sz) => store.exportRehabSingleProgressPdf(
        stagePct: 0,
        dayIndex: dayIndex,
        size: sz,
        overrideProject: p,
        overridePhotoDir: dir,
      ),
      folderContext: ExportFolderContext(
        programName: '0%-Pengawas',
        weekNumber: p.minggu,
        dayName: hariNama[dayIndex],
      ),
    ),
    ExportPageOption(
      id: '50pct',
      title: 'Progres 50% (Pelaksanaan)',
      subtitle: 'Dokumentasi pekerjaan pondasi & pasangan dinding rumah',
      photoCount: 6,
      onBuildXlsx: (sz) => store.exportRehabSingleProgressXlsx(
        stagePct: 50,
        dayIndex: dayIndex,
        size: sz,
        overrideProject: p,
        overridePhotoDir: dir,
      ),
      onBuildPdf: (sz) => store.exportRehabSingleProgressPdf(
        stagePct: 50,
        dayIndex: dayIndex,
        size: sz,
        overrideProject: p,
        overridePhotoDir: dir,
      ),
      folderContext: ExportFolderContext(
        programName: '50%-Pengawas',
        weekNumber: p.minggu,
        dayName: hariNama[dayIndex],
      ),
    ),
    ExportPageOption(
      id: '100pct',
      title: 'Progres 100% (Selesai)',
      subtitle: 'Dokumentasi bangunan selesai utuh dan rapi',
      photoCount: 6,
      onBuildXlsx: (sz) => store.exportRehabSingleProgressXlsx(
        stagePct: 100,
        dayIndex: dayIndex,
        size: sz,
        overrideProject: p,
        overridePhotoDir: dir,
      ),
      onBuildPdf: (sz) => store.exportRehabSingleProgressPdf(
        stagePct: 100,
        dayIndex: dayIndex,
        size: sz,
        overrideProject: p,
        overridePhotoDir: dir,
      ),
      folderContext: ExportFolderContext(
        programName: '100%-Pengawas',
        weekNumber: p.minggu,
        dayName: hariNama[dayIndex],
      ),
    ),
    ExportPageOption(
      id: 'harian_all',
      title: 'Laporan Harian (Semua Hari)',
      subtitle: 'Laporan Harian (Tabel, Pekerja, Bahan) + Dokumentasi Harian',
      photoCount: store.countAllRehabPhotos(overridePhotoDir: dir),
      onBuildXlsx: (sz) => store.exportRehabXlsx(
        size: sz,
        overrideProject: p,
        overridePhotoDir: dir,
      ),
      onBuildPdf: (sz) => store.exportRehabPdf(
        size: sz,
        overrideProject: p,
        overridePhotoDir: dir,
      ),
      folderContext: ExportFolderContext(
        programName: 'Rehabilitasi Harian',
        weekNumber: p.minggu,
      ),
    ),
    ExportPageOption(
      id: 'harian_single',
      title: 'Laporan Hari Ini (${hariNama[dayIndex]})',
      subtitle: 'Laporan & dokumentasi hari ${hariNama[dayIndex]} saja',
      photoCount: store.countAllRehabPhotos(
        singleDayIndex: dayIndex,
        overridePhotoDir: dir,
      ),
      onBuildXlsx: (sz) => store.exportRehabXlsx(
        singleDayIndex: dayIndex,
        size: sz,
        overrideProject: p,
        overridePhotoDir: dir,
      ),
      onBuildPdf: (sz) => store.exportRehabPdf(
        singleDayIndex: dayIndex,
        size: sz,
        overrideProject: p,
        overridePhotoDir: dir,
      ),
      folderContext: ExportFolderContext(
        programName: 'Rehabilitasi Harian',
        weekNumber: p.minggu,
        dayName: hariNama[dayIndex],
      ),
    ),
  ];
}

/// Helper terpusat untuk menampilkan bottom sheet pengatur ukuran ekspor ala Canva
/// (Preset Kecil / Sedang / HD + Slider % + Estimasi MB) sebelum membuat Excel / PDF.
Future<void> showCanvaExportSheet(
  BuildContext context, {
  required String title,
  required String subtitle,
  int photoCount = 0,
  Future<String> Function(ExportSizeConfig size)? onBuildXlsx,
  Future<String> Function(ExportSizeConfig size)? onBuildPdf,
  ExportFolderContext? folderContext,
  List<ExportPageOption>? pageOptions,
  int initialPageIndex = 0,
}) async {
  ExportSizeConfig currentSize = ExportSizeConfig.hd;
  bool saveToDevice = false;
  int selectedOptionIndex = (pageOptions != null && pageOptions.isNotEmpty)
      ? initialPageIndex.clamp(0, pageOptions.length - 1)
      : 0;

  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setModalState) {
        final activeOpt = (pageOptions != null && pageOptions.isNotEmpty)
            ? pageOptions[selectedOptionIndex]
            : null;

        final currentTitle = activeOpt != null ? activeOpt.title : title;
        final currentSubtitle = activeOpt?.subtitle ?? subtitle;
        final currentPhotoCount = activeOpt?.photoCount ?? photoCount;
        final currentBuildXlsx = activeOpt?.onBuildXlsx ?? onBuildXlsx!;
        final currentBuildPdf = activeOpt?.onBuildPdf ?? onBuildPdf!;
        final currentFolderContext = activeOpt?.folderContext ?? folderContext;

        final estXlsx = ExportSizeConfig.formatBytes(
          currentSize.estimateBytes(currentPhotoCount, isPdf: false),
        );
        final estPdf = ExportSizeConfig.formatBytes(
          currentSize.estimateBytes(currentPhotoCount, isPdf: true),
        );

        return Padding(
          padding: EdgeInsets.fromLTRB(
            18,
            4,
            18,
            MediaQuery.of(ctx).viewInsets.bottom + 20,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0B4F9C).withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: const Icon(
                      Icons.tune_rounded,
                      color: Color(0xFF0B4F9C),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          currentTitle,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        Text(
                          currentSubtitle,
                          style: TextStyle(
                            fontSize: 12,
                            color: Colors.grey.shade700,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),

              // Pilihan Halaman / Bagian yang Diekspor (jika ada)
              if (pageOptions != null && pageOptions.isNotEmpty) ...[
                const SizedBox(height: 12),
                const Text(
                  'Pilihan Bagian / Halaman yang Diekspor:',
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: List.generate(pageOptions.length, (idx) {
                      final opt = pageOptions[idx];
                      final isSel = idx == selectedOptionIndex;
                      return Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: ChoiceChip(
                          showCheckmark: false,
                          selectedColor: const Color(0xFF0B4F9C),
                          backgroundColor: Colors.grey.shade100,
                          labelStyle: TextStyle(
                            color: isSel ? Colors.white : Colors.black87,
                            fontWeight:
                                isSel ? FontWeight.bold : FontWeight.w500,
                            fontSize: 12,
                          ),
                          label: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(opt.title),
                              if (opt.badge != null) ...[
                                const SizedBox(width: 5),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 5, vertical: 1),
                                  decoration: BoxDecoration(
                                    color: isSel
                                        ? Colors.white.withOpacity(0.25)
                                        : Colors.amber.shade200,
                                    borderRadius: BorderRadius.circular(6),
                                  ),
                                  child: Text(
                                    opt.badge!,
                                    style: TextStyle(
                                      fontSize: 9.5,
                                      fontWeight: FontWeight.bold,
                                      color: isSel
                                          ? Colors.white
                                          : Colors.brown.shade800,
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                          selected: isSel,
                          onSelected: (val) {
                            if (val) {
                              setModalState(() => selectedOptionIndex = idx);
                            }
                          },
                        ),
                      );
                    }),
                  ),
                ),
              ],
              const SizedBox(height: 14),

              // Preset Kualitas Ala Canva
              const Text(
                'Ukuran & Kualitas Foto Ekspor (Canva Mode)',
                style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 8),
              SegmentedButton<String>(
                showSelectedIcon: false,
                style: ButtonStyle(
                  visualDensity: VisualDensity.compact,
                  padding: WidgetStateProperty.all(
                    const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
                  ),
                ),
                segments: const [
                  ButtonSegment(
                    value: 'small',
                    label: Text('Kecil', softWrap: false, maxLines: 1, style: TextStyle(fontSize: 12)),
                    icon: Icon(Icons.compress, size: 15),
                  ),
                  ButtonSegment(
                    value: 'medium',
                    label: Text('Sedang', softWrap: false, maxLines: 1, style: TextStyle(fontSize: 12)),
                    icon: Icon(Icons.balance, size: 15),
                  ),
                  ButtonSegment(
                    value: 'hd',
                    label: Text('HD Cetak', softWrap: false, maxLines: 1, style: TextStyle(fontSize: 12)),
                    icon: Icon(Icons.hd, size: 15),
                  ),
                ],
                selected: {
                  if (currentSize.preset == 'small' ||
                      currentSize.preset == 'medium' ||
                      currentSize.preset == 'hd')
                    currentSize.preset
                  else
                    'medium',
                },
                onSelectionChanged: (sel) {
                  final v = sel.first;
                  setModalState(() {
                    if (v == 'small') {
                      currentSize = ExportSizeConfig.small.copyWith(
                        maxFileMb: currentSize.maxFileMb,
                        clearMaxFileMb: currentSize.maxFileMb == null,
                      );
                    }
                    if (v == 'medium') {
                      currentSize = ExportSizeConfig.medium.copyWith(
                        maxFileMb: currentSize.maxFileMb,
                        clearMaxFileMb: currentSize.maxFileMb == null,
                      );
                    }
                    if (v == 'hd') {
                      currentSize = ExportSizeConfig.hd.copyWith(
                        maxFileMb: currentSize.maxFileMb,
                        clearMaxFileMb: currentSize.maxFileMb == null,
                      );
                    }
                  });
                },
              ),
              const SizedBox(height: 12),

              // Batas Maksimal Ukuran File (Excel & PDF)
              const Text(
                'Batas Ukuran Maksimal File (Excel & PDF)',
                style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 6),
              SegmentedButton<int>(
                showSelectedIcon: false,
                style: ButtonStyle(
                  visualDensity: VisualDensity.compact,
                  padding: WidgetStateProperty.all(
                    const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
                  ),
                ),
                segments: const [
                  ButtonSegment(
                    value: 5,
                    label: Text('Maks 5 MB', softWrap: false, maxLines: 1, style: TextStyle(fontSize: 11.5)),
                    icon: Icon(Icons.filter_5_rounded, size: 15),
                  ),
                  ButtonSegment(
                    value: 10,
                    label: Text('Maks 10 MB', softWrap: false, maxLines: 1, style: TextStyle(fontSize: 11.5)),
                    icon: Icon(Icons.high_quality_rounded, size: 15),
                  ),
                  ButtonSegment(
                    value: 0,
                    label: Text('Bebas', softWrap: false, maxLines: 1, style: TextStyle(fontSize: 11.5)),
                    icon: Icon(Icons.all_inclusive_rounded, size: 15),
                  ),
                ],
                selected: {currentSize.maxFileMb ?? 0},
                onSelectionChanged: (sel) {
                  final cap = sel.first;
                  setModalState(() {
                    currentSize = cap == 0
                        ? currentSize.copyWith(clearMaxFileMb: true)
                        : currentSize.copyWith(maxFileMb: cap);
                  });
                },
              ),
              const SizedBox(height: 12),

              // Slider persentase detail
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(
                  color: Colors.grey.shade100,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: Colors.grey.shade300),
                ),
                child: Column(
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          'Skala: ${currentSize.clampedScale}% (${currentSize.maxWidth}px)',
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        Text(
                          'Kualitas JPEG ${currentSize.jpegQuality}%',
                          style: TextStyle(
                            fontSize: 12,
                            color: Colors.blue.shade800,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                    Slider(
                      value: currentSize.clampedScale.toDouble(),
                      min: 40,
                      max: 100,
                      divisions: 12,
                      label: '${currentSize.clampedScale}%',
                      onChanged: (val) {
                        final pct = val.round();
                        String preset = 'custom';
                        if (pct <= 45) preset = 'small';
                        if (pct >= 70 && pct <= 80) preset = 'medium';
                        if (pct >= 98) preset = 'hd';
                        setModalState(() {
                          currentSize = currentSize.copyWith(
                            preset: preset,
                            scalePercent: pct,
                          );
                        });
                      },
                    ),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          '$currentPhotoCount foto terpasang',
                          style: TextStyle(
                            fontSize: 11.5,
                            color: Colors.grey.shade700,
                          ),
                        ),
                        Flexible(
                          child: Text(
                            'Est. Excel ~$estXlsx | PDF ~$estPdf'
                            '${currentSize.maxFileMb != null ? ' (Maks ${currentSize.maxFileMb} MB)' : ''}',
                            textAlign: TextAlign.right,
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.bold,
                              color: Colors.green.shade800,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 10),

              SwitchListTile.adaptive(
                contentPadding: EdgeInsets.zero,
                dense: true,
                title: const Text(
                  'Simpan Langsung ke Folder HP (Rekapan data)',
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                ),
                subtitle: const Text(
                  'Matikan jika ingin langsung kirim ke WhatsApp / Aplikasi lain.',
                  style: TextStyle(fontSize: 11.5),
                ),
                value: saveToDevice,
                onChanged: (v) => setModalState(() => saveToDevice = v),
              ),
              const SizedBox(height: 10),

              // Tombol Download Excel & PDF
              Row(
                children: [
                  Expanded(
                    child: FilledButton.icon(
                      style: FilledButton.styleFrom(
                        backgroundColor: Colors.green.shade700,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                      ),
                      onPressed: () {
                        Navigator.pop(ctx);
                        runExportTask(
                          context,
                          label: 'Excel (.xlsx)',
                          saveToDevice: saveToDevice,
                          folderContext: currentFolderContext,
                          builder: () => currentBuildXlsx(currentSize),
                        );
                      },
                      icon: const Icon(Icons.table_view_rounded),
                      label: const Text('Download Excel', softWrap: false),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton.icon(
                      style: FilledButton.styleFrom(
                        backgroundColor: Colors.red.shade700,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                      ),
                      onPressed: () {
                        Navigator.pop(ctx);
                        runExportTask(
                          context,
                          label: 'PDF (.pdf)',
                          saveToDevice: saveToDevice,
                          folderContext: currentFolderContext,
                          builder: () => currentBuildPdf(currentSize),
                        );
                      },
                      icon: const Icon(Icons.picture_as_pdf_rounded),
                      label: const Text('Download PDF', softWrap: false),
                    ),
                  ),
                ],
              ),
            ],
          ),
        );
      },
    ),
  );
}

/// Menjalankan build file di dialog loading lalu menyimpan atau membagikan hasilnya.
Future<void> runExportTask(
  BuildContext context, {
  required String label,
  required bool saveToDevice,
  required Future<String> Function() builder,
  ExportFolderContext? folderContext,
}) async {
  showDialog(
    context: context,
    barrierDismissible: false,
    builder: (_) => AlertDialog(
      content: Row(
        children: [
          const CircularProgressIndicator(),
          const SizedBox(width: 16),
          Expanded(child: Text('Menyusun file $label…')),
        ],
      ),
    ),
  );

  try {
    final path = await builder();
    if (!context.mounted) return;
    Navigator.pop(context);

    final file = File(path);
    final filename = path.split('/').last.split('\\').last;
    final actualSizeStr = ExportSizeConfig.formatBytes(file.lengthSync());

    if (saveToDevice) {
      final bytes = await file.readAsBytes();
      final subRel = folderContext?.relativePath ?? 'Rekapan data/Mingguan';

      // Coba simpan langsung ke folder terstruktur Rekapan data/Mingguan/... di penyimpanan HP
      String? directSavedPath;
      try {
        final candidates = <String>[
          if (Platform.isAndroid) '/storage/emulated/0/Download/$subRel',
          if (Platform.isAndroid) '/storage/emulated/0/Documents/$subRel',
        ];
        final extDir = await getExternalStorageDirectory();
        if (extDir != null) {
          candidates.add('${extDir.path}/$subRel');
        }
        for (final dirPath in candidates) {
          try {
            final targetDir = Directory(dirPath);
            if (!targetDir.existsSync()) {
              targetDir.createSync(recursive: true);
            }
            final targetFile = File('${targetDir.path}/$filename');
            targetFile.writeAsBytesSync(bytes);
            directSavedPath = '$subRel/$filename';
            break;
          } catch (_) {}
        }
      } catch (_) {}

      if (directSavedPath != null) {
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Tersimpan di $directSavedPath ($actualSizeStr)'),
            backgroundColor: Colors.green.shade700,
          ),
        );
        return;
      }

      final saved = await FilePicker.platform.saveFile(
        dialogTitle: 'Simpan ke $subRel',
        fileName: filename,
        bytes: bytes,
      );
      if (!context.mounted) return;
      if (saved != null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Tersimpan: $filename ($actualSizeStr)')),
        );
        return;
      }
    }

    await Share.shareXFiles([XFile(path)], text: '$filename ($actualSizeStr)');
  } catch (e) {
    if (!context.mounted) return;
    Navigator.pop(context);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Gagal membuat $label: $e')),
    );
  }
}

/// Menjalankan build beberapa file dokumen sekaligus (0%, 50%, 100%),
/// menyimpan semuanya langsung ke folder perangkat, lalu membagikannya sekaligus via Share.shareXFiles.
Future<void> runBatchMultiFilesExportTask(
  BuildContext context, {
  required String label,
  required bool saveToDevice,
  required Future<List<String>> Function() builder,
  ExportFolderContext? folderContext,
}) async {
  showDialog(
    context: context,
    barrierDismissible: false,
    builder: (_) => AlertDialog(
      content: Row(
        children: [
          const CircularProgressIndicator(),
          const SizedBox(width: 16),
          Expanded(child: Text('Menyusun 3 file $label sekaligus…')),
        ],
      ),
    ),
  );

  try {
    final paths = await builder();
    if (!context.mounted) return;
    Navigator.pop(context);

    if (paths.isEmpty) return;

    if (saveToDevice) {
      final subRel = folderContext?.relativePath ?? 'Rekapan data/0_50_100';
      int savedCount = 0;
      for (final p in paths) {
        final f = File(p);
        if (!f.existsSync()) continue;
        final filename = p.split('/').last.split('\\').last;
        final bytes = f.readAsBytesSync();
        final candidates = <String>[
          if (Platform.isAndroid) '/storage/emulated/0/Download/$subRel',
          if (Platform.isAndroid) '/storage/emulated/0/Documents/$subRel',
        ];
        final extDir = await getExternalStorageDirectory();
        if (extDir != null) candidates.add('${extDir.path}/$subRel');
        for (final dirPath in candidates) {
          try {
            final targetDir = Directory(dirPath);
            if (!targetDir.existsSync()) targetDir.createSync(recursive: true);
            File('${targetDir.path}/$filename').writeAsBytesSync(bytes);
            savedCount++;
            break;
          } catch (_) {}
        }
      }
      if (savedCount > 0 && context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('$savedCount dokumen berhasil disimpan di folder $subRel'),
            backgroundColor: Colors.green.shade700,
          ),
        );
      }
    }

    final xfiles = paths.where((p) => File(p).existsSync()).map((p) => XFile(p)).toList();
    if (xfiles.isNotEmpty) {
      await Share.shareXFiles(xfiles, text: '3 Dokumen Progres (0%, 50%, 100%)');
    }
  } catch (e) {
    if (!context.mounted) return;
    Navigator.pop(context);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Gagal mengekspor 3 dokumen: $e')),
    );
  }
}

/// Menampilkan Sheet Unduh Fleksibel untuk Progres 0%, 50%, 100%:
/// Mendukung unduh 3 dokumen sekaligus (Excel / PDF), kompilasi 0_50_100, maupun per-tahap tunggal.
Future<void> showBatch3DocsExportSheet(
  BuildContext context, {
  required String subtitle,
  required int activeStagePct,
  required Future<List<String>> Function(ExportSizeConfig size) onBuildAll3Xlsx,
  required Future<List<String>> Function(ExportSizeConfig size) onBuildAll3Pdf,
  required Future<String> Function(ExportSizeConfig size) onBuildMerged0_50_100Xlsx,
  required Future<String> Function(ExportSizeConfig size) onBuildMerged0_50_100Pdf,
  required Future<String> Function(ExportSizeConfig size) onBuildSingleXlsx,
  required Future<String> Function(ExportSizeConfig size) onBuildSinglePdf,
  ExportFolderContext? folderContext,
}) async {
  ExportSizeConfig currentSize = ExportSizeConfig.hd;
  bool saveToDevice = true;

  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (ctx) => StatefulBuilder(
      builder: (context, setSheetState) {
        return SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(
            18,
            16,
            18,
            MediaQuery.of(context).viewInsets.bottom + 20,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 12),
                  decoration: BoxDecoration(
                    color: Colors.grey.shade400,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const Row(
                children: [
                  Icon(Icons.download_for_offline_rounded, color: Color(0xFF0B3C7D)),
                  SizedBox(width: 8),
                  Text(
                    'Pilihan Unduh Dokumen Progres',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                subtitle,
                style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              const SizedBox(height: 14),

              // Pilihan Ukuran Kualitas
              const Text(
                'Kualitas Berkas:',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
              ),
              const SizedBox(height: 6),
              SegmentedButton<String>(
                showSelectedIcon: false,
                style: ButtonStyle(
                  visualDensity: VisualDensity.compact,
                  padding: WidgetStateProperty.all(
                    const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
                  ),
                ),
                segments: const [
                  ButtonSegment(
                    value: 'small',
                    label: Text('Kecil', softWrap: false, maxLines: 1, style: TextStyle(fontSize: 12)),
                    icon: Icon(Icons.compress, size: 15),
                  ),
                  ButtonSegment(
                    value: 'medium',
                    label: Text('Sedang', softWrap: false, maxLines: 1, style: TextStyle(fontSize: 12)),
                    icon: Icon(Icons.balance, size: 15),
                  ),
                  ButtonSegment(
                    value: 'hd',
                    label: Text('HD Cetak', softWrap: false, maxLines: 1, style: TextStyle(fontSize: 12)),
                    icon: Icon(Icons.hd, size: 15),
                  ),
                ],
                selected: {currentSize.preset},
                onSelectionChanged: (sel) {
                  final v = sel.first;
                  setSheetState(() {
                    if (v == 'small') {
                      currentSize = ExportSizeConfig.small;
                    } else if (v == 'medium') {
                      currentSize = ExportSizeConfig.medium;
                    } else {
                      currentSize = ExportSizeConfig.hd;
                    }
                  });
                },
              ),
              const SizedBox(height: 12),

              // Simpan langsung ke HP
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                dense: true,
                title: const Text('Simpan langsung ke folder Download/Documents HP'),
                value: saveToDevice,
                onChanged: (v) => setSheetState(() => saveToDevice = v),
              ),
              const Divider(height: 18),

              // SECTION 1: 1 BERKAS GABUNGAN RESMI (3 HALAMAN / SHEET: 0%, 50%, 100%)
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: const Color(0xFF0B3C7D).withValues(alpha: 0.08),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(
                      color: const Color(0xFF0B3C7D).withValues(alpha: 0.3),
                      width: 1.5),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        const Icon(Icons.auto_awesome,
                            color: Color(0xFF0B3C7D), size: 20),
                        const SizedBox(width: 8),
                        const Expanded(
                          child: Text(
                            '1 Berkas Gabungan Resmi (0%, 50%, 100%)',
                            style: TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 14,
                              color: Color(0xFF0B3C7D),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Satu dokumen utuh berisi 3 halaman (0%, 50%, 100%) - proses cepat ~10-15 detik.',
                      style: TextStyle(fontSize: 11.5, color: Colors.grey.shade800),
                    ),
                    const SizedBox(height: 12),
                    // Tombol Utama PDF Gabungan (3 Halaman)
                    FilledButton.icon(
                      style: FilledButton.styleFrom(
                        backgroundColor: Colors.red.shade700,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(10)),
                      ),
                      onPressed: () {
                        Navigator.pop(ctx);
                        runExportTask(
                          context,
                          label: 'Kompilasi Gabungan 0_50_100 (PDF)',
                          saveToDevice: saveToDevice,
                          folderContext: folderContext,
                          builder: () => onBuildMerged0_50_100Pdf(currentSize),
                        );
                      },
                      icon: const Icon(Icons.picture_as_pdf_rounded, size: 18),
                      label: const Text(
                        'Unduh 1 PDF Gabungan (3 Halaman)',
                        style: TextStyle(
                            fontSize: 12.5, fontWeight: FontWeight.bold),
                      ),
                    ),
                    const SizedBox(height: 8),
                    // Tombol Utama Excel Gabungan (3 Sheet)
                    FilledButton.icon(
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFF1D6F42),
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(10)),
                      ),
                      onPressed: () {
                        Navigator.pop(ctx);
                        runExportTask(
                          context,
                          label: 'Kompilasi Gabungan 0_50_100 (Excel)',
                          saveToDevice: saveToDevice,
                          folderContext: folderContext,
                          builder: () => onBuildMerged0_50_100Xlsx(currentSize),
                        );
                      },
                      icon: const Icon(Icons.table_chart_rounded, size: 18),
                      label: const Text(
                        'Unduh 1 Excel Gabungan (3 Sheet)',
                        style: TextStyle(
                            fontSize: 12.5, fontWeight: FontWeight.bold),
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 12),

              // SECTION 2: PILIHAN 3 FILE TERPISAH
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.grey.shade50,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: Colors.grey.shade300),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Pilihan Alternatif: 3 Berkas Terpisah',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 12,
                        color: Colors.grey.shade800,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              visualDensity: VisualDensity.compact,
                              side: const BorderSide(color: Color(0xFF1D6F42)),
                            ),
                            onPressed: () {
                              Navigator.pop(ctx);
                              runBatchMultiFilesExportTask(
                                context,
                                label: 'Excel (0%, 50%, 100%)',
                                saveToDevice: saveToDevice,
                                folderContext: folderContext,
                                builder: () => onBuildAll3Xlsx(currentSize),
                              );
                            },
                            icon: const Icon(Icons.table_chart_rounded, size: 15),
                            label: const Text('3 Excel Terpisah',
                                style: TextStyle(fontSize: 11)),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              visualDensity: VisualDensity.compact,
                              side: BorderSide(color: Colors.red.shade700),
                            ),
                            onPressed: () {
                              Navigator.pop(ctx);
                              runBatchMultiFilesExportTask(
                                context,
                                label: 'PDF (0%, 50%, 100%)',
                                saveToDevice: saveToDevice,
                                folderContext: folderContext,
                                builder: () => onBuildAll3Pdf(currentSize),
                              );
                            },
                            icon: const Icon(Icons.picture_as_pdf_rounded, size: 15),
                            label: const Text('3 PDF Terpisah',
                                style: TextStyle(fontSize: 11)),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 12),

              // SECTION 2: UNDUH HANYA TAHAP AKTIF
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  side: BorderSide(color: Colors.grey.shade400),
                ),
                onPressed: () {
                  Navigator.pop(ctx);
                  showCanvaExportSheet(
                    context,
                    title: 'Unduh Progres $activeStagePct%',
                    subtitle: subtitle,
                    photoCount: 6,
                    folderContext: folderContext,
                    onBuildXlsx: onBuildSingleXlsx,
                    onBuildPdf: onBuildSinglePdf,
                  );
                },
                icon: const Icon(Icons.description_outlined, size: 18),
                label: Text(
                  'Unduh Tahap Ini Saja ($activeStagePct%)',
                  style: const TextStyle(fontSize: 12.5),
                ),
              ),
            ],
          ),
        );
      },
    ),
  );
}

/// Preview foto Full HD (zoomable) lengkap tombol Simpan ke Galeri & Bagikan.
void showFullscreenPhotoPreview(
  BuildContext context, {
  required File file,
  required String label,
}) {
  showDialog<void>(
    context: context,
    builder: (ctx) => Dialog.fullscreen(
      backgroundColor: Colors.black,
      child: Stack(
        fit: StackFit.expand,
        children: [
          InteractiveViewer(
            minScale: 0.5,
            maxScale: 4.0,
            child: Center(child: Image.file(file)),
          ),
          Positioned(
            top: 16,
            left: 16,
            right: 16,
            child: SafeArea(
              child: Row(
                children: [
                  IconButton.filledTonal(
                    icon: const Icon(Icons.arrow_back),
                    onPressed: () => Navigator.pop(ctx),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      label,
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                        fontSize: 14,
                      ),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  IconButton.filledTonal(
                    tooltip: 'Simpan ke Galeri HP',
                    icon: const Icon(Icons.download),
                    onPressed: () async {
                      final ok = await saveFileToDeviceGallery(
                        file,
                        customName: 'GPS_${DateTime.now().millisecondsSinceEpoch}.jpg',
                      );
                      if (ctx.mounted) {
                        ScaffoldMessenger.of(ctx).showSnackBar(
                          SnackBar(
                            content: Text(
                              ok
                                  ? 'Foto tersimpan ke Galeri HP (Album: LaporanHarian)'
                                  : 'Gagal menyimpan ke galeri',
                            ),
                            backgroundColor: ok ? Colors.green : Colors.red,
                          ),
                        );
                      }
                    },
                  ),
                  IconButton.filledTonal(
                    tooltip: 'Bagikan',
                    icon: const Icon(Icons.share),
                    onPressed: () {
                      Share.shareXFiles([XFile(file.path)], text: label);
                    },
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    ),
  );
}

/// Menu terpadu saat mengetuk slot foto (Rehabilitasi & Custom):
/// Lihat Preview Full HD, Ambil Foto Ulang, Simpan ke Galeri, Bagikan, & Hapus.
Future<void> showSlotPhotoMenu(
  BuildContext context, {
  required File file,
  required String label,
  required VoidCallback onTakeCamera,
  required VoidCallback onDelete,
}) async {
  if (!file.existsSync()) {
    onTakeCamera();
    return;
  }
  await showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    builder: (ctx) => SafeArea(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          ListTile(
            title: Text(
              label,
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            subtitle: const Text('Pilih tindakan untuk foto dokumentasi ini'),
          ),
          const Divider(height: 1),
          ListTile(
            leading: const Icon(Icons.visibility_rounded, color: Color(0xFF0B3C7D)),
            title: const Text('Lihat Preview Foto Full HD'),
            onTap: () {
              Navigator.pop(ctx);
              showFullscreenPhotoPreview(context, file: file, label: label);
            },
          ),
          ListTile(
            leading: const Icon(Icons.camera_alt_rounded, color: Colors.blue),
            title: const Text('Ambil Ulang via Kamera GPS / Galeri'),
            onTap: () {
              Navigator.pop(ctx);
              onTakeCamera();
            },
          ),
          ListTile(
            leading: const Icon(Icons.download_rounded, color: Colors.green),
            title: const Text('Simpan ke Galeri HP (Album LaporanHarian)'),
            onTap: () async {
              Navigator.pop(ctx);
              final ok = await saveFileToDeviceGallery(
                file,
                customName: 'GPS_${DateTime.now().millisecondsSinceEpoch}.jpg',
              );
              if (context.mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text(
                      ok
                          ? 'Foto tersimpan ke Galeri HP (Album: LaporanHarian)'
                          : 'Gagal menyimpan ke galeri perangkat',
                    ),
                    backgroundColor: ok ? Colors.green : Colors.red,
                  ),
                );
              }
            },
          ),
          ListTile(
            leading: const Icon(Icons.share_rounded, color: Colors.teal),
            title: const Text('Bagikan Foto (WhatsApp / dll)'),
            onTap: () {
              Navigator.pop(ctx);
              Share.shareXFiles([XFile(file.path)], text: label);
            },
          ),
          ListTile(
            leading: const Icon(Icons.delete_outline_rounded, color: Colors.red),
            title: const Text('Hapus Foto'),
            onTap: () {
              Navigator.pop(ctx);
              onDelete();
            },
          ),
        ],
      ),
    ),
  );
}
