import 'dart:io';
import 'dart:typed_data';
import 'package:laporan_harian/daily_doc_models.dart';
import 'package:laporan_harian/daily_doc_pdf_filler.dart';
import 'package:laporan_harian/daily_doc_xlsx_filler.dart';
import 'package:laporan_harian/models.dart';
import 'package:laporan_harian/progress_050100_models.dart';
import 'package:laporan_harian/progress_050100_pdf_filler.dart';
import 'package:laporan_harian/progress_050100_xlsx_filler.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laporan_harian/store.dart';

void main() {
  test('generate previews', () async {
    final outDir = Directory('preview_outputs');
    if (!outDir.existsSync()) outDir.createSync(recursive: true);

    final photoTempDir = Directory.systemTemp.createTempSync('preview_photos_');

  // Copy & stempel MapTag foto sampel
  final assetPhotos = [
    'image1.jpeg',
    'image2.jpeg',
    'image3.jpeg',
    'image4.jpeg',
    'image5.jpeg',
    'image6.jpeg',
    'image7.jpeg',
    'image8.jpeg',
    'image9.jpeg',
    'image10.jpeg',
    'image11.jpeg',
    'image12.jpeg',
  ];

  Uint8List stampSamplePhoto(File src, String label) {
    final raw = src.readAsBytesSync();
    final wm = WatermarkData(
      lat: -7.512652,
      lng: 112.552908,
      accuracy: 3.5,
      time: DateTime(2026, 11, 28, 15, 18, 0),
      slotLabel: label,
      schoolName: 'Kecamatan Mojosari',
      address:
          'Jl. Gajah Mada No.154, Randubango, Kecamatan Mojosari, Kabupaten Mojokerto, Jawa Timur 61382, Indonesia',
      note: 'Captured by GPS Map Camera',
    );
    return prepareWatermarkedPhoto(raw, 16.0 / 9.0, wm);
  }

  // Setup daily doc photos ber-stempel MapTag
  for (var i = 1; i <= 6; i++) {
    final src = File('assets/imported_photos/${assetPhotos[(i - 1) % assetPhotos.length]}');
    if (src.existsSync()) {
      final stamped = stampSamplePhoto(src, 'Dokumentasi Harian Foto $i');
      File('${photoTempDir.path}/daily_p1_s$i.jpg').writeAsBytesSync(stamped);
    }
  }

  // Setup 0 50 100 photos ber-stempel MapTag
  final p050Keys = [
    'p050100_p1_t1_c1',
    'p050100_p1_t1_c2',
    'p050100_p1_t1_c3',
    'p050100_p1_t2_c1',
    'p050100_p1_t2_c2',
    'p050100_p1_t2_c3',
  ];
  final p050Labels = ['0%', '50%', '100%', '0%', '50%', '100%'];
  for (var i = 0; i < p050Keys.length; i++) {
    final src = File('assets/imported_photos/${assetPhotos[(i + 4) % assetPhotos.length]}');
    if (src.existsSync()) {
      final stamped = stampSamplePhoto(src, 'Progres ${p050Labels[i]}');
      File('${photoTempDir.path}/${p050Keys[i]}.jpg').writeAsBytesSync(stamped);
    }
  }

  // 1. Generate Daily Doc
  final dd = DailyDocProject();
  dd.pekerjaan = 'Belanja Modal Bangunan Gedung Kantor\n(Pemeliharaan Kantor Dinas Perpustakaan dan Kearsipan; Pemeliharaan Gedung Depo Arsip; Pemeliharaan Perpustakaan Kontainer RTH)';
  dd.lokasi = 'KOTA MOJOKERTO';
  dd.tahun = '2026';
  dd.pages[0].sectionTitle = 'Pemeliharaan Kantor Dinas Perpustakaan dan Kearsipan';

  final ddXlsx = DailyDocXlsxFiller.build(dd, photoTempDir.path);
  File('${outDir.path}/preview_dokumentasi_harian.xlsx').writeAsBytesSync(ddXlsx);
  print('Generated preview_dokumentasi_harian.xlsx: ${ddXlsx.length} bytes');

  final ddPdf = await DailyDocPdfFiller.build(dd, photoTempDir.path);
  File('${outDir.path}/preview_dokumentasi_harian.pdf').writeAsBytesSync(ddPdf);
  print('Generated preview_dokumentasi_harian.pdf: ${ddPdf.length} bytes');

  // 2. Generate Progres 0 50 100
  final p050 = Progress050100Project();
  p050.pekerjaan = 'Belanja Modal Bangunan Gedung Kantor\n(Pemeliharaan Kantor Dinas Perpustakaan dan Kearsipan; Pemeliharaan Gedung Depo Arsip; Pemeliharaan Perpustakaan Kontainer RTH)';
  p050.lokasi = 'KOTA MOJOKERTO';
  p050.tahun = '2026';

  final pXlsx = Progress050100XlsxFiller.build(p050, photoTempDir.path);
  File('${outDir.path}/preview_0_50_100.xlsx').writeAsBytesSync(pXlsx);
  print('Generated preview_0_50_100.xlsx: ${pXlsx.length} bytes');

  final pPdf = await Progress050100PdfFiller.build(p050, photoTempDir.path);
  File('${outDir.path}/preview_0_50_100.pdf').writeAsBytesSync(pPdf);
  print('Generated preview_0_50_100.pdf: ${pPdf.length} bytes');

  photoTempDir.deleteSync(recursive: true);
  print('All previews generated successfully!');
  });
}
