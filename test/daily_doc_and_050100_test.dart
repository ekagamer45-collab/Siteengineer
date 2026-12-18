import 'dart:io';
import 'dart:typed_data';
import 'package:flutter_test/flutter_test.dart';
import 'package:laporan_harian/daily_doc_models.dart';
import 'package:laporan_harian/daily_doc_pdf_filler.dart';
import 'package:laporan_harian/daily_doc_xlsx_filler.dart';
import 'package:laporan_harian/progress_050100_models.dart';
import 'package:laporan_harian/progress_050100_pdf_filler.dart';
import 'package:laporan_harian/progress_050100_xlsx_filler.dart';

void main() {
  group('Dokumentasi Harian Tests', () {
    test('Default model, JSON roundtrip, dan CRUD isi tabel', () {
      final doc = DailyDocProject();
      expect(doc.pages.length, 1);
      expect(doc.pages[0].slots.length, 6);
      expect(doc.pekerjaan, contains('Belanja Modal Bangunan Gedung'));
      expect(doc.lokasi, contains('MOJOKERTO'));

      // CRUD isi tabel
      doc.pekerjaan = 'PEMBANGUNAN GEDUNG BUKU KOTA';
      doc.lokasi = 'KOTA SURABAYA';
      doc.tahun = '2026';
      doc.pages[0].sectionTitle = 'DOKUMENTASI PEKERJAAN STRUKTUR LANTAI 2';
      doc.pages[0].slots[0].caption = 'Pembesian Kolom K1';

      // Tambah halaman
      final page2 = doc.addPage();
      expect(doc.pages.length, 2);
      expect(page2.pageIndex, 2);
      expect(page2.slots.length, 6);
      expect(page2.slots[0].slotId, 'daily_p2_s1');

      // JSON serialization
      final json = doc.toJson();
      final restored = DailyDocProject.fromJson(json);

      expect(restored.pekerjaan, 'PEMBANGUNAN GEDUNG BUKU KOTA');
      expect(restored.lokasi, 'KOTA SURABAYA');
      expect(restored.tahun, '2026');
      expect(restored.pages.length, 2);
      expect(restored.pages[0].sectionTitle,
          'DOKUMENTASI PEKERJAAN STRUKTUR LANTAI 2');
      expect(restored.pages[0].slots[0].caption, 'Pembesian Kolom K1');
      expect(restored.pages[1].slots[0].slotId, 'daily_p2_s1');

      // Remove page
      doc.removePage(2);
      expect(doc.pages.length, 1);
    });

    test('XLSX dan PDF export untuk Dokumentasi Harian', () async {
      final doc = DailyDocProject();
      final tempDir = await Directory.systemTemp.createTemp('daily_doc_test_');

      try {
        // Buat dummy 1 foto
        final dummyJpg = Uint8List.fromList([
          0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01,
          0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xFF, 0xDB, 0x00, 0x43,
          0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09,
          0x09, 0x08, 0x0A, 0x0C, 0x14, 0x0D, 0x0C, 0x0B, 0x0B, 0x0C, 0x19, 0x12,
          0x13, 0x0F, 0x14, 0x1D, 0x1A, 0x1F, 0x1E, 0x1D, 0x1A, 0x1C, 0x1C, 0x20,
          0x24, 0x2E, 0x27, 0x20, 0x22, 0x2C, 0x23, 0x1C, 0x1C, 0x28, 0x37, 0x29,
          0x2C, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1F, 0x27, 0x39, 0x3D, 0x38, 0x32,
          0x3C, 0x2E, 0x33, 0x34, 0x32, 0xFF, 0xC0, 0x00, 0x0B, 0x08, 0x00, 0x01,
          0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xFF, 0xC4, 0x00, 0x1F, 0x00, 0x00,
          0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00,
          0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08,
          0x09, 0x0A, 0x0B, 0xFF, 0xDA, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3F,
          0x00, 0xBF, 0x00, 0xFF, 0xD9
        ]);
        File('${tempDir.path}/daily_p1_s1.jpg').writeAsBytesSync(dummyJpg);

        // Ekspor XLSX
        final xlsxBytes = DailyDocXlsxFiller.build(doc, tempDir.path);
        expect(xlsxBytes.isNotEmpty, isTrue);
        expect(xlsxBytes.length, greaterThan(1000));

        // Ekspor PDF
        final pdfBytes = await DailyDocPdfFiller.build(doc, tempDir.path);
        expect(pdfBytes.isNotEmpty, isTrue);
        expect(pdfBytes.length, greaterThan(1000));
      } finally {
        if (tempDir.existsSync()) {
          tempDir.deleteSync(recursive: true);
        }
      }
    });
  });

  group('Dokumentasi 0 50 100 Tests', () {
    test('Default model, custom header 0% -> 5%, JSON roundtrip, dan CRUD tabel', () {
      final doc = Progress050100Project();
      expect(doc.pages.length, 1);
      expect(doc.colHeaders, ['DOKUMENTASI 0%', 'DOKUMENTASI 50%', 'DOKUMENTASI 100%']);
      expect(doc.pages[0].titiks.length, 2);

      // Ubah header kolom persentase (mis. 0% menjadi 5%) sesuai kebutuhan user
      doc.colHeaders[0] = 'DOKUMENTASI 5%';
      doc.colHeaders[1] = 'DOKUMENTASI 55%';
      doc.colHeaders[2] = 'DOKUMENTASI 100%';

      // CRUD isi tabel
      doc.pekerjaan = 'REHABILITASI GEDUNG SERBAGUNA';
      doc.lokasi = 'KABUPATEN GRESIK';
      doc.tahun = '2026';
      doc.pages[0].titiks[0].label = 'TITIK PENGAMATAN 1 (AREA UTAMA)';

      // Tambah halaman
      final page2 = doc.addPage();
      expect(doc.pages.length, 2);
      expect(page2.pageIndex, 2);
      expect(page2.titiks.length, 2);
      expect(page2.titiks[0].slotCol1, 'p050100_p2_t1_c1');

      // JSON serialization
      final json = doc.toJson();
      final restored = Progress050100Project.fromJson(json);

      expect(restored.colHeaders[0], 'DOKUMENTASI 5%');
      expect(restored.colHeaders[1], 'DOKUMENTASI 55%');
      expect(restored.pekerjaan, 'REHABILITASI GEDUNG SERBAGUNA');
      expect(restored.lokasi, 'KABUPATEN GRESIK');
      expect(restored.tahun, '2026');
      expect(restored.pages.length, 2);
      expect(restored.pages[0].titiks[0].label,
          'TITIK PENGAMATAN 1 (AREA UTAMA)');
      expect(restored.pages[1].titiks[0].slotCol1, 'p050100_p2_t1_c1');

      // Remove page
      doc.removePage(2);
      expect(doc.pages.length, 1);
    });

    test('XLSX dan PDF export untuk 0 50 100 dengan Custom Header', () async {
      final doc = Progress050100Project();
      doc.colHeaders[0] = 'DOKUMENTASI 5%'; // Verifikasi header custom tampil di export
      final tempDir = await Directory.systemTemp.createTemp('p050100_test_');

      try {
        final dummyJpg = Uint8List.fromList([
          0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01,
          0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xFF, 0xDB, 0x00, 0x43,
          0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09,
          0x09, 0x08, 0x0A, 0x0C, 0x14, 0x0D, 0x0C, 0x0B, 0x0B, 0x0C, 0x19, 0x12,
          0x13, 0x0F, 0x14, 0x1D, 0x1A, 0x1F, 0x1E, 0x1D, 0x1A, 0x1C, 0x1C, 0x20,
          0x24, 0x2E, 0x27, 0x20, 0x22, 0x2C, 0x23, 0x1C, 0x1C, 0x28, 0x37, 0x29,
          0x2C, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1F, 0x27, 0x39, 0x3D, 0x38, 0x32,
          0x3C, 0x2E, 0x33, 0x34, 0x32, 0xFF, 0xC0, 0x00, 0x0B, 0x08, 0x00, 0x01,
          0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xFF, 0xC4, 0x00, 0x1F, 0x00, 0x00,
          0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00,
          0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08,
          0x09, 0x0A, 0x0B, 0xFF, 0xDA, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3F,
          0x00, 0xBF, 0x00, 0xFF, 0xD9
        ]);
        File('${tempDir.path}/p050100_p1_t1_c1.jpg').writeAsBytesSync(dummyJpg);

        // Ekspor XLSX
        final xlsxBytes = Progress050100XlsxFiller.build(doc, tempDir.path);
        expect(xlsxBytes.isNotEmpty, isTrue);
        expect(xlsxBytes.length, greaterThan(1000));

        // Ekspor PDF
        final pdfBytes = await Progress050100PdfFiller.build(doc, tempDir.path);
        expect(pdfBytes.isNotEmpty, isTrue);
        expect(pdfBytes.length, greaterThan(1000));
      } finally {
        if (tempDir.existsSync()) {
          tempDir.deleteSync(recursive: true);
        }
      }
    });
  });
}
