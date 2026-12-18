import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';
import 'package:archive/archive.dart';
import 'image_scale.dart';
import 'models.dart';
import 'rehab_models.dart';

class _SheetData {
  _SheetData(this.name, {this.landscape = false});
  final String name;
  final bool landscape;
  final Map<String, _CellVal> cells = {};
  final List<double> colWidths = [];
  final List<String> merges = [];
  final List<_SheetPic> pics = [];
  final Map<int, double> rowHeights = {};

  void setText(int r, int c, String val, {int style = 0}) {
    cells['${_colRef(c)}$r'] = _CellVal(val, isNum: false, style: style);
  }

  void setNum(int r, int c, num val, {int style = 0}) {
    cells['${_colRef(c)}$r'] = _CellVal(val, isNum: true, style: style);
  }

  void setRowHeight(int r, double height) {
    rowHeights[r] = height;
  }

  void merge(int startR, int startC, int endR, int endC) {
    if (startR == endR && startC == endC) return;
    merges.add('${_colRef(startC)}$startR:${_colRef(endC)}$endR');
  }
}

class _CellVal {
  _CellVal(this.value, {required this.isNum, required this.style});
  final Object value;
  final bool isNum;
  final int style;
}

class _SheetPic {
  _SheetPic({
    required this.mediaPath,
    required this.bytes,
    required this.fromCol,
    required this.fromRow,
    required this.toCol,
    required this.toRow,
    required this.name,
  });
  final String mediaPath;
  final Uint8List bytes;
  final int fromCol;
  final int fromRow;
  final int toCol;
  final int toRow;
  final String name;
}

String _colRef(int col1Based) {
  var n = col1Based;
  final sb = StringBuffer();
  while (n > 0) {
    final rem = (n - 1) % 26;
    sb.writeCharCode(65 + rem);
    n = (n - 1) ~/ 26;
  }
  return sb.toString().split('').reversed.join();
}

/// Menghasilkan file Excel `.xlsx` murni untuk modul Rehabilitasi / Pemeliharaan Gedung:
/// - Sheet `Rekapitulasi`
/// - Sheet `TimeSchedule`
/// - Sheet `KemajuanFisik`
/// - Sheet `H1`..`H7` (Laporan Harian + Foto Dokumentasi GPS tertanam rapi tanpa stretch).
class RehabXlsxFiller {
  static String _esc(String s) => s
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');

  static Uint8List build(
    Map<String, dynamic> rehabJson,
    String photoDir, {
    int? singleDayIndex,
    int exportMaxWidth = 1920,
    int exportJpegQuality = 92,
    int? maxFileBytes,
  }) {
    final p = RehabProject.fromJson(rehabJson);
    final photoPaths = <String, String>{};
    for (var i = 0; i < 7 && i < p.days.length; i++) {
      if (singleDayIndex != null && i != singleDayIndex) continue;
      for (var s = 0; s < p.photoLabels.length; s++) {
        final slotId = 'rehab_H${i + 1}_${s + 1}';
        final path = '$photoDir/$slotId.jpg';
        if (File(path).existsSync()) {
          photoPaths[slotId] = path;
        }
      }
    }

    return buildExportWithinMaxBytes(
      maxFileBytes: maxFileBytes,
      estimatedOverheadBytes: singleDayIndex != null ? 90 * 1024 : 180 * 1024,
      buildWithBudget: (photoBudgetBytes) {
        final packed = encodeExportPhotosWithBudget(
          keyToFilePath: photoPaths,
          desiredMaxWidth: exportMaxWidth,
          desiredQuality: exportJpegQuality,
          photoBudgetBytes: photoBudgetBytes,
        );
        final sheets = <_SheetData>[];
        if (singleDayIndex == null) {
          sheets.add(_buildRekapSheet(p));
          sheets.add(_buildTimeScheduleSheet(p));
          sheets.add(_buildKemajuanSheet(p));
        }
        for (var i = 0; i < 7 && i < p.days.length; i++) {
          if (singleDayIndex != null && i != singleDayIndex) continue;
          sheets.add(_buildDaySheet(p, i));
          sheets.add(_buildDocSheet(p, i, packed.photos));
        }
        return (
          docBytes: _encodeWorkbook(sheets),
          photoBytesUsed: packed.totalBytes,
        );
      },
    );
  }

  static _SheetData _buildRekapSheet(RehabProject p) {
    final sh = _SheetData('Rekapitulasi');
    sh.colWidths.addAll([8, 46, 16, 16, 16, 16, 18]);
    sh.setText(
        1, 1, 'REKAPITULASI KEMAJUAN FISIK PEKERJAAN - MINGGU KE-${p.minggu}',
        style: 1);
    sh.setText(2, 1, 'Pekerjaan: ${p.namaPekerjaan}', style: 2);
    sh.setText(3, 1,
        'Lokasi: ${p.lokasi} | No. SPK: ${p.nomorSpk} | Kontrak: ${p.nilaiKontrak}',
        style: 0);

    final headers = [
      'NO',
      'URAIAN PEKERJAAN',
      'BOBOT (%)',
      'S/D M. LALU (%)',
      'MINGGU INI (%)',
      'S/D M. INI (%)',
      'KETERANGAN'
    ];
    for (var c = 0; c < headers.length; c++) {
      sh.setText(5, c + 1, headers[c], style: 3);
    }

    String statusText(double bobot, double real) {
      if (bobot <= 0) return '-';
      if (real >= bobot - 0.01) return 'Selesai 100%';
      if (real > 0) return 'Berjalan';
      return 'Belum Mulai';
    }

    var r = 6;
    for (final sec in p.sections) {
      sh.setText(r, 1, sec.code, style: 4);
      sh.setText(r, 2, sec.title, style: 4);
      sh.setNum(r, 3, double.parse(sec.bobotTotal.toStringAsFixed(2)),
          style: 4);
      sh.setNum(r, 4, double.parse(sec.sdMingguLalu.toStringAsFixed(2)),
          style: 4);
      sh.setNum(r, 5, double.parse(sec.mingguIni.toStringAsFixed(2)), style: 4);
      sh.setNum(r, 6, double.parse(sec.sdMingguIni.toStringAsFixed(2)),
          style: 4);
      sh.setText(r, 7, statusText(sec.bobotTotal, sec.sdMingguIni), style: 4);
      r++;
      for (final sub in sec.subSections) {
        if (sub.title == sec.title && sec.subSections.length == 1) continue;
        sh.setText(r, 1, sub.code, style: 5);
        sh.setText(r, 2, sub.title, style: 5);
        sh.setNum(r, 3, double.parse(sub.bobotRencana.toStringAsFixed(2)),
            style: 5);
        sh.setNum(r, 4, double.parse(sub.sdMingguLalu.toStringAsFixed(2)),
            style: 5);
        sh.setNum(r, 5, double.parse(sub.mingguIni.toStringAsFixed(2)),
            style: 5);
        sh.setNum(r, 6, double.parse(sub.sdMingguIni.toStringAsFixed(2)),
            style: 5);
        sh.setText(r, 7, statusText(sub.bobotRencana, sub.sdMingguIni),
            style: 5);
        r++;
      }
    }

    sh.setText(r, 2, 'TOTAL KEMAJUAN FISIK', style: 3);
    sh.setNum(r, 3, double.parse(p.totalBobotKontrak.toStringAsFixed(2)),
        style: 3);
    sh.setNum(r, 4, double.parse(p.totalSdMingguLalu.toStringAsFixed(2)),
        style: 3);
    sh.setNum(r, 5, double.parse(p.totalMingguIni.toStringAsFixed(2)),
        style: 3);
    sh.setNum(r, 6, double.parse(p.totalSdMingguIni.toStringAsFixed(2)),
        style: 3);
    sh.setText(r, 7, '', style: 3);
    r += 2;
    sh.setText(r, 2, 'Prestasi Fisik yang Dicapai (%)', style: 2);
    sh.setNum(r, 3, double.parse(p.totalSdMingguIni.toStringAsFixed(2)),
        style: 2);
    r++;
    sh.setText(r, 2, 'Rencana Fisik Menurut Time Schedule (%)', style: 2);
    sh.setNum(r, 3,
        double.parse(p.rencanaKumulatifSampai(p.minggu).toStringAsFixed(2)),
        style: 2);
    r++;
    sh.setText(r, 2, 'Deviasi (+/- %)', style: 2);
    sh.setNum(r, 3, double.parse(p.deviasi.toStringAsFixed(2)), style: 2);
    return sh;
  }

  static _SheetData _buildTimeScheduleSheet(RehabProject p) {
    final sh = _SheetData('TimeSchedule', landscape: true);
    final totalW = p.totalMinggu.clamp(1, 20);
    final cumPlan = p.buildCumulativePlanSeries();
    final cumReal = p.buildCumulativeRealSeries();
    sh.colWidths.addAll([8, 42, 12, for (var i = 0; i < totalW; i++) 9, 14]);

    sh.setText(1, 1, 'TIME SCHEDULE & KURVA S - ${p.namaPekerjaan}', style: 1);
    sh.setText(3, 1, 'NO', style: 3);
    sh.setText(3, 2, 'URAIAN PEKERJAAN', style: 3);
    sh.setText(3, 3, 'BOBOT', style: 3);
    for (var w = 1; w <= totalW; w++) {
      sh.setText(3, 3 + w, 'M$w', style: 3);
    }
    sh.setText(3, 4 + totalW, 'KETERANGAN', style: 3);

    var r = 4;
    for (final sec in p.sections) {
      for (final sub in sec.subSections) {
        sh.setText(r, 1, sub.code.isNotEmpty ? sub.code : sec.code, style: 5);
        sh.setText(r, 2, sub.title, style: 5);
        sh.setNum(r, 3, double.parse(sub.bobotRencana.toStringAsFixed(2)),
            style: 5);
        for (var w = 0; w < totalW; w++) {
          final v = w < sub.weeklyPlan.length ? sub.weeklyPlan[w] : 0.0;
          if (v > 0) {
            sh.setNum(r, 4 + w, double.parse(v.toStringAsFixed(2)), style: 5);
          } else {
            sh.setText(r, 4 + w, '-', style: 5);
          }
        }
        sh.setText(r, 4 + totalW, r == 4 ? '100%' : '', style: 5);
        r++;
      }
    }

    sh.setText(r, 2, 'RENCANA MINGGUAN (%)', style: 4);
    sh.setNum(r, 3, double.parse(p.totalBobotKontrak.toStringAsFixed(2)),
        style: 4);
    for (var w = 1; w <= totalW; w++) {
      sh.setNum(
          r, 3 + w, double.parse(p.rencanaMingguanKe(w).toStringAsFixed(2)),
          style: 4);
    }
    sh.setText(r, 4 + totalW, 'Mingguan', style: 4);
    r++;
    sh.setText(r, 2, 'RENCANA KOMULATIF MINGGUAN (%)', style: 3);
    sh.setNum(r, 3, 100.0, style: 3);
    for (var w = 0; w < totalW; w++) {
      sh.setNum(r, 4 + w, double.parse(cumPlan[w].toStringAsFixed(2)),
          style: 3);
    }
    sh.setText(r, 4 + totalW, 'Kurva Plan', style: 3);
    r++;
    sh.setText(r, 2, 'REALISASI KOMULATIF MINGGUAN (%)', style: 4);
    sh.setNum(r, 3, double.parse(p.totalSdMingguIni.toStringAsFixed(2)),
        style: 4);
    for (var w = 0; w < totalW; w++) {
      if (w < cumReal.length) {
        sh.setNum(r, 4 + w, double.parse(cumReal[w].toStringAsFixed(2)),
            style: 4);
      } else {
        sh.setText(r, 4 + w, '-', style: 4);
      }
    }
    sh.setText(r, 4 + totalW, 'Kurva Real', style: 4);
    r++;
    sh.setText(r, 2, 'MAJU / LAMBAT (+/- %)', style: 4);
    sh.setNum(r, 3, double.parse(p.deviasi.toStringAsFixed(2)), style: 4);
    for (var w = 0; w < totalW; w++) {
      if (w < cumReal.length) {
        sh.setNum(r, 4 + w,
            double.parse((cumReal[w] - cumPlan[w]).toStringAsFixed(2)),
            style: 4);
      } else {
        sh.setText(r, 4 + w, '-', style: 4);
      }
    }
    sh.setText(r, 4 + totalW, 'Deviasi', style: 4);
    return sh;
  }

  static _SheetData _buildKemajuanSheet(RehabProject p) {
    final sh = _SheetData('KemajuanFisik', landscape: true);
    sh.colWidths.addAll([8, 46, 12, 12, 12, 12, 12, 12, 12]);
    sh.setText(1, 1,
        'LAPORAN MINGGUAN KEMAJUAN PEKERJAAN FISIK (MINGGU KE-${p.minggu})',
        style: 1);

    final cols = [
      'NO',
      'ITEM PEKERJAAN',
      'VOL LALU',
      'BOBOT LALU',
      'VOL INI',
      'BOBOT INI',
      'VOL KUM',
      'BOBOT KUM',
      'PROG (%)'
    ];
    for (var c = 0; c < cols.length; c++) {
      sh.setText(3, c + 1, cols[c], style: 3);
    }

    var r = 4;
    for (final sec in p.sections) {
      sh.setText(r, 1, sec.code, style: 4);
      sh.setText(r, 2, sec.title, style: 4);
      sh.setNum(r, 4, double.parse(sec.sdMingguLalu.toStringAsFixed(2)),
          style: 4);
      sh.setNum(r, 6, double.parse(sec.mingguIni.toStringAsFixed(2)), style: 4);
      sh.setNum(r, 8, double.parse(sec.sdMingguIni.toStringAsFixed(2)),
          style: 4);
      r++;
      for (final sub in sec.subSections) {
        for (final it in sub.items) {
          sh.setText(r, 1, it.no, style: 5);
          sh.setText(r, 2, it.uraian, style: 5);
          sh.setNum(r, 3, double.parse(it.volLalu.toStringAsFixed(2)),
              style: 5);
          sh.setNum(r, 4, double.parse(it.bobotLalu.toStringAsFixed(2)),
              style: 5);
          sh.setNum(r, 5, double.parse(it.volIni.toStringAsFixed(2)), style: 5);
          sh.setNum(r, 6, double.parse(it.bobotIni.toStringAsFixed(2)),
              style: 5);
          sh.setNum(r, 7, double.parse(it.volKomulatif.toStringAsFixed(2)),
              style: 5);
          sh.setNum(r, 8, double.parse(it.bobotKomulatif.toStringAsFixed(2)),
              style: 5);
          sh.setNum(r, 9, double.parse(it.progressIndividu.toStringAsFixed(1)),
              style: 5);
          r++;
        }
      }
    }
    return sh;
  }

  static _SheetData _buildDaySheet(
    RehabProject p,
    int dayIdx,
  ) {
    final day = p.days[dayIdx];
    final dt = p.dateOf(dayIdx);
    final sh = _SheetData('H${dayIdx + 1}', landscape: true);
    sh.colWidths.addAll([18, 12, 28, 14, 14, 22, 6, 44]);

    // Judul
    sh.setText(2, 1, 'LAPORAN HARIAN', style: 1);
    sh.merge(2, 1, 2, 8);

    // Header Informasi Kontrak (2 Kolom Sejajar Rapi & Terbaca Tanpa Tabrakan)
    sh.setText(4, 1, 'HARI, TANGGAL :', style: 2);
    sh.setText(4, 2, '${hariNama[dayIdx]}, ${dt.day}-${dt.month}-${dt.year}',
        style: 0);
    sh.merge(4, 2, 4, 5);

    sh.setText(4, 6, 'NOMOR KONTRAK :', style: 2);
    sh.setText(4, 7, p.nomorSpk, style: 0);
    sh.merge(4, 7, 4, 8);

    sh.setText(5, 1, 'MINGGU KE :', style: 2);
    sh.setText(5, 2, 'Minggu ke-${p.minggu} (Bulan ke-${p.bulan})', style: 0);
    sh.merge(5, 2, 5, 5);

    sh.setText(5, 6, 'TANGGAL KONTRAK :', style: 2);
    sh.setText(5, 7, p.tanggalSpk, style: 0);
    sh.merge(5, 7, 5, 8);

    sh.setText(6, 1, 'NAMA PEKERJAAN :', style: 2);
    sh.setText(6, 2, p.namaPekerjaan, style: 0);
    sh.merge(6, 2, 6, 5);

    sh.setText(6, 6, 'NILAI KONTRAK :', style: 2);
    sh.setText(6, 7, p.nilaiKontrak, style: 0);
    sh.merge(6, 7, 6, 8);

    sh.setText(7, 1, 'LOKASI :', style: 2);
    sh.setText(7, 2, p.lokasi, style: 0);
    sh.merge(7, 2, 7, 5);

    sh.setText(8, 1, 'TAHUN :', style: 2);
    sh.setText(8, 2, p.tahun, style: 0);
    sh.merge(8, 2, 8, 5);

    sh.setText(9, 1, 'PELAKSANA :', style: 2);
    sh.setText(9, 2, p.pelaksana, style: 0);
    sh.merge(9, 2, 9, 5);

    // Baris 11: Main Table Headers (Sejajar dengan kolom data)
    sh.setText(11, 1, 'TENAGA KERJA', style: 3);
    sh.setText(11, 2, '', style: 3);
    sh.merge(11, 1, 11, 2);

    sh.setText(11, 3, 'BAHAN YANG DIGUNAKAN', style: 3);
    sh.setText(11, 4, '', style: 3);
    sh.setText(11, 5, '', style: 3);
    sh.merge(11, 3, 11, 5);

    sh.setText(11, 6, 'ALAT YANG DIGUNAKAN', style: 3);

    sh.setText(11, 7, 'URAIAN KEGIATAN', style: 3);
    sh.setText(11, 8, '', style: 3);
    sh.merge(11, 7, 11, 8);

    // Baris 12: Subheaders (Tepat di bawah header induk masing-masing)
    sh.setText(12, 1, 'Keahlian', style: 4);
    sh.setText(12, 2, 'Jumlah', style: 4);
    sh.setText(12, 3, 'Jenis Bahan yang Didatangkan', style: 4);
    sh.setText(12, 4, 'Jumlah Diterima', style: 4);
    sh.setText(12, 5, 'Jumlah Ditolak', style: 4);
    sh.setText(12, 6, 'Nama Peralatan', style: 4);
    sh.setText(12, 7, 'No', style: 4);
    sh.setText(12, 8, 'Uraian Pekerjaan', style: 4);

    if (day.isLibur) {
      sh.setText(13, 1, 'LIBUR / TIDAK ADA PEKERJAAN', style: 5);
      for (var c = 2; c <= 8; c++) {
        sh.setText(13, c, '-', style: 5);
      }
    } else {
      final workers = day.workers
          .where((worker) => worker.name.trim().isNotEmpty || worker.count != 0)
          .toList();
      final materials = day.materials
          .where((item) =>
              item.jenis.trim().isNotEmpty ||
              item.diterima.trim().isNotEmpty ||
              item.satuan.trim().isNotEmpty ||
              item.ditolak.trim().isNotEmpty)
          .toList();
      final tools = day.tools.where((tool) => tool.trim().isNotEmpty).toList();
      final activities = day.activities
          .where((activity) => activity.trim().isNotEmpty)
          .toList();
      const maxRows = maxRehabDailyRows;

      for (var i = 0; i < maxRows; i++) {
        final r = 13 + i;
        sh.setRowHeight(r, 20.0);
        if (i < workers.length) {
          sh.setText(r, 1, workers[i].name, style: 5);
          if (workers[i].count == 0) {
            sh.setText(r, 2, '', style: 5);
          } else {
            sh.setNum(r, 2, workers[i].count, style: 5);
          }
        } else {
          sh.setText(r, 1, '', style: 5);
          sh.setText(r, 2, '', style: 5);
        }

        if (i < materials.length && i < maxRehabDailyRows) {
          sh.setText(r, 3, materials[i].jenis, style: 5);
          sh.setText(
              r, 4, '${materials[i].diterima} ${materials[i].satuan}'.trim(),
              style: 5);
          sh.setText(r, 5, materials[i].ditolak, style: 5);
        } else {
          sh.setText(r, 3, '', style: 5);
          sh.setText(r, 4, '', style: 5);
          sh.setText(r, 5, '', style: 5);
        }

        if (i < tools.length && i < maxRehabDailyRows) {
          sh.setText(r, 6, tools[i], style: 5);
        } else {
          sh.setText(r, 6, '', style: 5);
        }

        if (i < activities.length && i < maxRehabDailyRows) {
          sh.setText(r, 7, '${i + 1}', style: 5);
          sh.setText(r, 8, activities[i], style: 5);
        } else {
          sh.setText(r, 7, '', style: 5);
          sh.setText(r, 8, '', style: 5);
        }
      }

      final rWeather = 14 + maxRows;
      sh.setText(rWeather, 1, 'CUACA', style: 4);
      sh.merge(rWeather, 1, rWeather, 2);
      sh.setText(rWeather, 3,
          'Baik: ${day.cuacaBaik} | Hujan: ${day.cuacaHujan.isEmpty ? '-' : day.cuacaHujan}',
          style: 5);
      sh.merge(rWeather, 3, rWeather, 8);

      sh.setText(rWeather + 1, 1, 'CATATAN HAL-HAL PENTING', style: 4);
      sh.merge(rWeather + 1, 1, rWeather + 1, 2);
      sh.setText(rWeather + 1, 3, day.catatan.isEmpty ? '-' : day.catatan,
          style: 5);
      sh.merge(rWeather + 1, 3, rWeather + 1, 8);

      final rSign = rWeather + 3;
      sh.setText(rSign, 1, 'Disetujui Oleh :', style: 0);
      sh.merge(rSign, 1, rSign, 4);
      sh.setText(rSign, 5, 'Dibuat Oleh :', style: 0);
      sh.merge(rSign, 5, rSign, 8);

      sh.setText(rSign + 1, 1, 'Kontraktor Pelaksana', style: 2);
      sh.merge(rSign + 1, 1, rSign + 1, 4);
      sh.setText(rSign + 1, 5, 'Konsultan Pengawas', style: 2);
      sh.merge(rSign + 1, 5, rSign + 1, 8);

      sh.setText(rSign + 2, 1, p.kontraktorPelaksana, style: 2);
      sh.merge(rSign + 2, 1, rSign + 2, 4);
      sh.setText(rSign + 2, 5, p.konsultanPengawas, style: 2);
      sh.merge(rSign + 2, 5, rSign + 2, 8);

      sh.setText(rSign + 8, 1, p.pelaksanaLapangan, style: 2);
      sh.merge(rSign + 8, 1, rSign + 8, 4);
      sh.setText(rSign + 8, 5, p.pengawasLapangan, style: 2);
      sh.merge(rSign + 8, 5, rSign + 8, 8);

      sh.setText(rSign + 9, 1, 'Pelaksana Lapangan', style: 0);
      sh.merge(rSign + 9, 1, rSign + 9, 4);
      sh.setText(rSign + 9, 5, 'Pengawas Lapangan', style: 0);
      sh.merge(rSign + 9, 5, rSign + 9, 8);
    }

    return sh;
  }

  static _SheetData _buildDocSheet(
    RehabProject p,
    int dayIdx,
    Map<String, Uint8List> photoBytesMap,
  ) {
    final sh = _SheetData('D${dayIdx + 1}', landscape: false);
    sh.colWidths.addAll([12, 12, 12, 12, 12, 12, 12, 12]);

    // Header Dokumentasi
    sh.setText(2, 1, 'DOKUMENTASI PEKERJAAN', style: 1);
    sh.merge(2, 1, 2, 8);

    sh.setText(4, 1, 'KEGIATAN', style: 2);
    sh.setText(4, 2, ':', style: 2);
    sh.setText(4, 3, p.kegiatanDokumentasi, style: 0);
    sh.merge(4, 3, 4, 8);

    sh.setText(5, 1, 'LOKASI', style: 2);
    sh.setText(5, 2, ':', style: 2);
    sh.setText(5, 3, p.lokasi, style: 0);
    sh.merge(5, 3, 5, 8);

    sh.setText(6, 1, 'PROGRES (%)', style: 2);
    sh.setText(6, 2, ':', style: 2);
    sh.setText(6, 3, '${p.totalSdMingguIni.toStringAsFixed(2)}%', style: 0);
    sh.merge(6, 3, 6, 8);

    // Slot foto dokumentasi ditambahkan berpasangan dalam baris berurutan.
    for (var s = 0; s < p.photoLabels.length; s++) {
      final slotId = 'rehab_H${dayIdx + 1}_${s + 1}';
      final scaled = photoBytesMap[slotId];
      final isRight = s % 2 == 1;
      final rowIdx = 8 + (s ~/ 2) * 16;
      final labelCol = isRight ? 5 : 1;
      final label = s < p.photoLabels.length
          ? p.photoLabels[s]
          : 'Dokumentasi Foto ${s + 1}';

      sh.setText(rowIdx, labelCol, label, style: 4);
      if (isRight) {
        sh.merge(rowIdx, 5, rowIdx, 8);
      } else {
        sh.merge(rowIdx, 1, rowIdx, 4);
      }

      if (scaled != null) {
        sh.pics.add(
          _SheetPic(
            mediaPath: 'xl/media/$slotId.jpeg',
            bytes: scaled,
            fromCol: isRight ? 4 : 0,
            fromRow: rowIdx + 1,
            toCol: isRight ? 8 : 4,
            toRow: rowIdx + 15,
            name: slotId,
          ),
        );
      }
    }

    return sh;
  }

  /// Menghasilkan file Excel khusus untuk 1 progres stage tertentu (0%, 50%, atau 100%)
  static Uint8List buildSingleProgressStageXlsx(
    RehabProject project,
    String photoDir,
    int stagePct, {
    int dayIndex = 0,
    int exportMaxWidth = 1920,
    int exportJpegQuality = 75,
    int? maxFileBytes,
  }) {
    final dayIdx = dayIndex.clamp(0, 6);

    final stageStage =
        project.progressStages.cast<RehabProgressStage?>().firstWhere(
              (st) => st != null && st.percentage == stagePct,
              orElse: () => null,
            );
    final stageLabels = stageStage?.photoLabels ??
        (stagePct == 0
            ? project.photoLabels0
            : stagePct == 50
                ? project.photoLabels50
                : project.photoLabels100);

    // Kumpulkan foto spesifik progres: slot rehab_0pct_1..n, rehab_50pct_1..n, rehab_100pct_1..n
    // Jika belum ada foto khusus progres, fallback ke foto harian rehab_H${dayIdx+1}_${s+1}
    final photoPaths = <String, String>{};
    for (var s = 0; s < stageLabels.length; s++) {
      final stageSlotId = 'rehab_${stagePct}pct_${s + 1}';
      final stageFile = File('$photoDir/$stageSlotId.jpg');
      if (stageFile.existsSync()) {
        photoPaths[stageSlotId] = stageFile.path;
      } else {
        final dailySlotId = 'rehab_H${dayIdx + 1}_${s + 1}';
        final dailyFile = File('$photoDir/$dailySlotId.jpg');
        if (dailyFile.existsSync()) {
          photoPaths[stageSlotId] = dailyFile.path;
        }
      }
    }

    final packed = encodeExportPhotosWithBudget(
      keyToFilePath: photoPaths,
      desiredMaxWidth: exportMaxWidth,
      desiredQuality: exportJpegQuality,
      photoBudgetBytes:
          maxFileBytes != null ? (maxFileBytes - 250 * 1024) : null,
    );

    final sh = _SheetData('Progres $stagePct%', landscape: false);
    sh.colWidths.addAll([12, 12, 12, 12, 12, 12, 12, 12]);

    // Header Dokumentasi Progres
    sh.setText(2, 1, 'DOKUMENTASI PEKERJAAN - PROGRES $stagePct%', style: 1);
    sh.merge(2, 1, 2, 8);

    sh.setText(4, 1, 'KEGIATAN', style: 2);
    sh.setText(4, 2, ':', style: 2);
    sh.setText(4, 3, project.kegiatanDokumentasi, style: 0);
    sh.merge(4, 3, 4, 8);

    sh.setText(5, 1, 'LOKASI', style: 2);
    sh.setText(5, 2, ':', style: 2);
    sh.setText(5, 3, project.lokasi, style: 0);
    sh.merge(5, 3, 5, 8);

    sh.setText(6, 1, 'PROGRES (%)', style: 2);
    sh.setText(6, 2, ':', style: 2);
    sh.setText(6, 3, '$stagePct.00%', style: 2);
    sh.merge(6, 3, 6, 8);

    // Slot foto sesuai jumlah label
    for (var s = 0; s < stageLabels.length; s++) {
      final stageSlotId = 'rehab_${stagePct}pct_${s + 1}';
      final photoBytes = packed.photos[stageSlotId];
      final isRight = s % 2 == 1;
      final rowIdx = 8 + (s ~/ 2) * 16;
      final labelCol = isRight ? 5 : 1;
      final label = stageLabels[s];

      sh.setText(rowIdx, labelCol, label, style: 4);
      if (isRight) {
        sh.merge(rowIdx, 5, rowIdx, 8);
      } else {
        sh.merge(rowIdx, 1, rowIdx, 4);
      }

      if (photoBytes != null) {
        sh.pics.add(
          _SheetPic(
            mediaPath: 'xl/media/prog_${stagePct}_$stageSlotId.jpeg',
            bytes: photoBytes,
            fromCol: isRight ? 4 : 0,
            fromRow: rowIdx + 1,
            toCol: isRight ? 8 : 4,
            toRow: rowIdx + 15,
            name: 'Progres_${stagePct}_$stageSlotId',
          ),
        );
      }
    }

    return _encodeWorkbook([sh]);
  }

  /// Menghasilkan file Excel khusus laporan Progres 0%, 50%, dan 100% Pengawas (3 sheet)
  static Uint8List buildProgress0_50_100(
    RehabProject project,
    String photoDir, {
    int dayIndex = 0,
    int exportMaxWidth = 1920,
    int exportJpegQuality = 90,
    int? maxFileBytes,
  }) {
    // 1. Kumpulkan seluruh foto progres 0%, 50%, dan 100%
    final photoPaths = <String, String>{};
    for (final prefix in ['0pct', '50pct', '100pct']) {
      for (var s = 0; s < 30; s++) {
        final slotId = 'rehab_${prefix}_${s + 1}';
        final f = File('$photoDir/$slotId.jpg');
        if (f.existsSync()) {
          photoPaths[slotId] = f.path;
        } else {
          final dailyPath = '$photoDir/rehab_H${dayIndex + 1}_${s + 1}.jpg';
          if (File(dailyPath).existsSync()) {
            photoPaths['rehab_H${dayIndex + 1}_${s + 1}'] = dailyPath;
          }
        }
      }
    }

    final packed = encodeExportPhotosWithBudget(
      keyToFilePath: photoPaths,
      desiredMaxWidth: exportMaxWidth,
      desiredQuality: exportJpegQuality,
      photoBudgetBytes:
          maxFileBytes != null ? (maxFileBytes - 250 * 1024) : null,
    );

    // Hitung total titik dokumentasi (minimal 6 titik)
    var totalTitik = math.max(
      project.photoLabels0.length,
      math.max(project.photoLabels50.length, project.photoLabels100.length),
    );
    if (project.progressStages.isNotEmpty) {
      for (final st in project.progressStages) {
        totalTitik = math.max(totalTitik, st.photoLabels.length);
      }
    }
    totalTitik = math.max(totalTitik, 6);

    final sh = _SheetData('DOKUMENTASI 0 50 100', landscape: true);
    // 9 kolom: Kolom A..C (0%), D..F (50%), G..I (100%)
    sh.colWidths.addAll([15.6, 15.6, 15.6, 15.6, 15.6, 15.6, 15.6, 15.6, 15.6]);

    final totalPages = (totalTitik / 2).ceil();

    for (var pageIdx = 0; pageIdx < totalPages; pageIdx++) {
      final baseRow = pageIdx * 39;

      // Header Dokumen
      sh.setText(baseRow + 1, 1, 'DOKUMENTASI PEKERJAAN 0% 50% 100%', style: 1);
      sh.merge(baseRow + 1, 1, baseRow + 1, 9);
      sh.setRowHeight(baseRow + 1, 24);

      // Data Proyek
      final namaPek = project.namaPekerjaan.isNotEmpty
          ? project.namaPekerjaan
          : project.kegiatanDokumentasi;
      sh.setText(baseRow + 3, 1, 'PEKERJAAN', style: 2);
      sh.setText(baseRow + 3, 3, ':', style: 2);
      sh.setText(baseRow + 3, 4, namaPek, style: 0);
      sh.merge(baseRow + 3, 4, baseRow + 3, 9);

      sh.setText(baseRow + 4, 1, 'LOKASI', style: 2);
      sh.setText(baseRow + 4, 3, ':', style: 2);
      sh.setText(baseRow + 4, 4, project.lokasi, style: 0);
      sh.merge(baseRow + 4, 4, baseRow + 4, 9);

      sh.setText(baseRow + 5, 1, 'TAHUN', style: 2);
      sh.setText(baseRow + 5, 3, ':', style: 2);
      sh.setText(baseRow + 5, 4, project.tahun, style: 0);
      sh.merge(baseRow + 5, 4, baseRow + 5, 9);

      sh.setText(baseRow + 6, 1, 'KONTRAKTOR PELAKSANA', style: 2);
      sh.setText(baseRow + 6, 3, ':', style: 2);
      sh.setText(baseRow + 6, 4, project.kontraktorPelaksana, style: 0);
      sh.merge(baseRow + 6, 4, baseRow + 6, 9);

      sh.setText(baseRow + 7, 1, 'KONSULTAN PENGAWAS', style: 2);
      sh.setText(baseRow + 7, 3, ':', style: 2);
      sh.setText(baseRow + 7, 4, project.konsultanPengawas, style: 0);
      sh.merge(baseRow + 7, 4, baseRow + 7, 9);

      // Header 3 Kolom Perbandingan
      sh.setText(baseRow + 9, 1, 'DOKUMENTASI 0%', style: 3);
      sh.merge(baseRow + 9, 1, baseRow + 9, 3);
      sh.setText(baseRow + 9, 4, 'DOKUMENTASI 50%', style: 3);
      sh.merge(baseRow + 9, 4, baseRow + 9, 6);
      sh.setText(baseRow + 9, 7, 'DOKUMENTASI 100%', style: 3);
      sh.merge(baseRow + 9, 7, baseRow + 9, 9);
      sh.setRowHeight(baseRow + 9, 22);

      // Baris 1 Titik (Titik t1)
      final t1 = pageIdx * 2;
      if (t1 < totalTitik) {
        final b0 = packed.photos['rehab_0pct_${t1 + 1}'] ??
            packed.photos['rehab_H${dayIndex + 1}_${t1 + 1}'];
        final b50 = packed.photos['rehab_50pct_${t1 + 1}'];
        final b100 = packed.photos['rehab_100pct_${t1 + 1}'];

        if (b0 != null) {
          sh.pics.add(_SheetPic(
            mediaPath: 'xl/media/p0_${t1 + 1}.jpeg',
            bytes: b0,
            fromCol: 0,
            fromRow: baseRow + 9,
            toCol: 3,
            toRow: baseRow + 22,
            name: '0pct_Titik_${t1 + 1}',
          ));
        }
        if (b50 != null) {
          sh.pics.add(_SheetPic(
            mediaPath: 'xl/media/p50_${t1 + 1}.jpeg',
            bytes: b50,
            fromCol: 3,
            fromRow: baseRow + 9,
            toCol: 6,
            toRow: baseRow + 22,
            name: '50pct_Titik_${t1 + 1}',
          ));
        }
        if (b100 != null) {
          sh.pics.add(_SheetPic(
            mediaPath: 'xl/media/p100_${t1 + 1}.jpeg',
            bytes: b100,
            fromCol: 6,
            fromRow: baseRow + 9,
            toCol: 9,
            toRow: baseRow + 22,
            name: '100pct_Titik_${t1 + 1}',
          ));
        }

        for (var r = baseRow + 10; r <= baseRow + 22; r++) {
          sh.setRowHeight(r, 16);
          for (var c = 1; c <= 9; c++) {
            sh.setText(r, c, '', style: 5);
          }
        }
      }

      // Baris 2 Titik (Titik t2)
      final t2 = pageIdx * 2 + 1;
      if (t2 < totalTitik) {
        final b0 = packed.photos['rehab_0pct_${t2 + 1}'];
        final b50 = packed.photos['rehab_50pct_${t2 + 1}'];
        final b100 = packed.photos['rehab_100pct_${t2 + 1}'];

        if (b0 != null) {
          sh.pics.add(_SheetPic(
            mediaPath: 'xl/media/p0_${t2 + 1}.jpeg',
            bytes: b0,
            fromCol: 0,
            fromRow: baseRow + 22,
            toCol: 3,
            toRow: baseRow + 35,
            name: '0pct_Titik_${t2 + 1}',
          ));
        }
        if (b50 != null) {
          sh.pics.add(_SheetPic(
            mediaPath: 'xl/media/p50_${t2 + 1}.jpeg',
            bytes: b50,
            fromCol: 3,
            fromRow: baseRow + 22,
            toCol: 6,
            toRow: baseRow + 35,
            name: '50pct_Titik_${t2 + 1}',
          ));
        }
        if (b100 != null) {
          sh.pics.add(_SheetPic(
            mediaPath: 'xl/media/p100_${t2 + 1}.jpeg',
            bytes: b100,
            fromCol: 6,
            fromRow: baseRow + 22,
            toCol: 9,
            toRow: baseRow + 35,
            name: '100pct_Titik_${t2 + 1}',
          ));
        }

        for (var r = baseRow + 23; r <= baseRow + 35; r++) {
          sh.setRowHeight(r, 16);
          for (var c = 1; c <= 9; c++) {
            sh.setText(r, c, '', style: 5);
          }
        }
      }
    }

    return _encodeWorkbook([sh]);
  }

  static Uint8List _encodeWorkbook(List<_SheetData> sheets) {
    final archive = Archive();

    void addXml(String path, String xml, {bool compress = true}) {
      final bytes = utf8.encode(xml);
      final af = ArchiveFile(path, bytes.length, bytes);
      af.compress = compress;
      archive.addFile(af);
    }

    // [Content_Types].xml
    final ctBuf = StringBuffer()
      ..write('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
      ..write(
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">')
      ..write(
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>')
      ..write('<Default Extension="xml" ContentType="application/xml"/>')
      ..write('<Default Extension="jpg" ContentType="image/jpeg"/>')
      ..write('<Default Extension="jpeg" ContentType="image/jpeg"/>')
      ..write('<Default Extension="png" ContentType="image/png"/>')
      ..write(
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>')
      ..write(
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>');
    for (var i = 0; i < sheets.length; i++) {
      ctBuf.write(
          '<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
      if (sheets[i].pics.isNotEmpty) {
        ctBuf.write(
            '<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>');
      }
    }
    ctBuf.write('</Types>');
    addXml('[Content_Types].xml', ctBuf.toString());

    // _rels/.rels
    addXml(
      '_rels/.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
          '</Relationships>',
    );

    // xl/styles.xml (5 style index: 0=normal, 1=title, 2=bold, 3=header biru + border, 4=subhead + border, 5=bordered)
    addXml(
      'xl/styles.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
          '<fonts count="3">'
          '<font><sz val="10"/><name val="Times New Roman"/></font>'
          '<font><b/><sz val="12"/><name val="Times New Roman"/></font>'
          '<font><b/><sz val="10"/><name val="Times New Roman"/></font>'
          '</fonts>'
          '<fills count="4">'
          '<fill><patternFill patternType="none"/></fill>'
          '<fill><patternFill patternType="gray125"/></fill>'
          '<fill><patternFill patternType="solid"><fgColor rgb="FFD9E1F2"/></patternFill></fill>'
          '<fill><patternFill patternType="solid"><fgColor rgb="FFF2F4F8"/></patternFill></fill>'
          '</fills>'
          '<borders count="2">'
          '<border><left/><right/><top/><bottom/><diagonal/></border>'
          '<border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/></border>'
          '</borders>'
          '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
          '<cellXfs count="6">'
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"><alignment wrapText="1" vertical="center"/></xf>'
          '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0"><alignment wrapText="1" vertical="center" horizontal="center"/></xf>'
          '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0"><alignment wrapText="1" vertical="center"/></xf>'
          '<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment wrapText="1" vertical="center" horizontal="center"/></xf>'
          '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment wrapText="1" vertical="center" horizontal="center"/></xf>'
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment wrapText="1" vertical="center"/></xf>'
          '</cellXfs>'
          '</styleSheet>',
    );

    // xl/workbook.xml & xl/_rels/workbook.xml.rels
    final wbBuf = StringBuffer()
      ..write('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
      ..write(
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>');
    final wbRelsBuf = StringBuffer()
      ..write('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
      ..write(
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">')
      ..write(
          '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>');

    for (var i = 0; i < sheets.length; i++) {
      final idx = i + 1;
      wbBuf.write(
          '<sheet name="${_esc(sheets[i].name)}" sheetId="$idx" r:id="rIdSheet$idx"/>');
      wbRelsBuf.write(
          '<Relationship Id="rIdSheet$idx" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet$idx.xml"/>');
    }
    wbBuf.write('</sheets></workbook>');
    wbRelsBuf.write('</Relationships>');
    addXml('xl/workbook.xml', wbBuf.toString());
    addXml('xl/_rels/workbook.xml.rels', wbRelsBuf.toString());

    // Setiap worksheet (+ drawings jika ada foto)
    for (var i = 0; i < sheets.length; i++) {
      final idx = i + 1;
      final sh = sheets[i];

      // Kelompokkan sel per row
      final rowsMap = <int, List<MapEntry<int, _CellVal>>>{};
      for (final e in sh.cells.entries) {
        final m = RegExp(r'^([A-Z]+)(\d+)$').firstMatch(e.key);
        if (m == null) continue;
        final row = int.parse(m.group(2)!);
        final colLetters = m.group(1)!;
        var col = 0;
        for (final ch in colLetters.codeUnits) {
          col = col * 26 + (ch - 64);
        }
        rowsMap.putIfAbsent(row, () => []).add(MapEntry(col, e.value));
      }
      final sortedRows = rowsMap.keys.toList()..sort();

      final wsBuf = StringBuffer()
        ..write('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
        ..write(
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">');
      if (sh.colWidths.isNotEmpty) {
        wsBuf.write('<cols>');
        for (var c = 0; c < sh.colWidths.length; c++) {
          wsBuf.write(
              '<col min="${c + 1}" max="${c + 1}" width="${sh.colWidths[c]}" customWidth="1"/>');
        }
        wsBuf.write('</cols>');
      }
      wsBuf.write('<sheetData>');
      for (final r in sortedRows) {
        final rh = sh.rowHeights[r];
        if (rh != null) {
          wsBuf.write('<row r="$r" ht="$rh" customHeight="1">');
        } else {
          wsBuf.write('<row r="$r">');
        }
        final cols = rowsMap[r]!..sort((a, b) => a.key.compareTo(b.key));
        for (final ce in cols) {
          final ref = '${_colRef(ce.key)}$r';
          final cv = ce.value;
          if (cv.isNum) {
            wsBuf.write('<c r="$ref" s="${cv.style}"><v>${cv.value}</v></c>');
          } else {
            wsBuf.write(
                '<c r="$ref" s="${cv.style}" t="inlineStr"><is><t xml:space="preserve">${_esc('${cv.value}')}</t></is></c>');
          }
        }
        wsBuf.write('</row>');
      }
      wsBuf.write('</sheetData>');
      if (sh.merges.isNotEmpty) {
        wsBuf.write('<mergeCells count="${sh.merges.length}">');
        for (final m in sh.merges) {
          wsBuf.write('<mergeCell ref="$m"/>');
        }
        wsBuf.write('</mergeCells>');
      }
      wsBuf.write(
          '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>');
      if (sh.landscape) {
        wsBuf.write('<pageSetup paperSize="9" orientation="landscape"/>');
      } else {
        wsBuf.write('<pageSetup paperSize="9" orientation="portrait"/>');
      }
      if (sh.pics.isNotEmpty) {
        wsBuf.write('<drawing r:id="rIdDraw"/>');
      }
      wsBuf.write('</worksheet>');
      addXml('xl/worksheets/sheet$idx.xml', wsBuf.toString());

      if (sh.pics.isNotEmpty) {
        addXml(
          'xl/worksheets/_rels/sheet$idx.xml.rels',
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
              '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
              '<Relationship Id="rIdDraw" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing$idx.xml"/>'
              '</Relationships>',
        );

        final dwRels = StringBuffer()
          ..write('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
          ..write(
              '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">');
        final dwXml = StringBuffer()
          ..write('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
          ..write(
              '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">');

        for (var pIdx = 0; pIdx < sh.pics.length; pIdx++) {
          final pic = sh.pics[pIdx];
          final rId = 'rIdPic${pIdx + 1}';
          final relTarget = pic.mediaPath.replaceFirst('xl/', '../');
          dwRels.write(
              '<Relationship Id="$rId" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="$relTarget"/>');
          dwXml.write(
            '<xdr:twoCellAnchor editAs="oneCell">'
            '<xdr:from><xdr:col>${pic.fromCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${pic.fromRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>'
            '<xdr:to><xdr:col>${pic.toCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${pic.toRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>'
            '<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${pIdx + 10}" name="${_esc(pic.name)}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>'
            '<xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="$rId"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>'
            '<xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>'
            '<xdr:clientData/>'
            '</xdr:twoCellAnchor>',
          );

          final af = ArchiveFile(pic.mediaPath, pic.bytes.length, pic.bytes);
          af.compress = false;
          archive.addFile(af);
        }
        dwRels.write('</Relationships>');
        dwXml.write('</xdr:wsDr>');
        addXml('xl/drawings/_rels/drawing$idx.xml.rels', dwRels.toString());
        addXml('xl/drawings/drawing$idx.xml', dwXml.toString());
      }
    }

    return Uint8List.fromList(ZipEncoder().encode(archive)!);
  }
}
