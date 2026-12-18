import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laporan_harian/models.dart';
import 'package:laporan_harian/pdf_filler.dart';
import 'package:laporan_harian/xlsx_filler.dart';

String? _cellXml(String sheetXml, String ref) {
  final pattern = RegExp(
    '<c r="$ref"(?:\\s[^>/]*)?(?:/>|>.*?</c>)',
    dotAll: true,
  );
  return pattern.firstMatch(sheetXml)?.group(0);
}

String? _cellText(String sheetXml, String ref) {
  final cell = _cellXml(sheetXml, ref);
  if (cell == null) return null;
  final value =
      RegExp(r'<t[^>]*>(.*?)</t>', dotAll: true).firstMatch(cell)?.group(1);
  return value
      ?.replaceAll('&amp;', '&')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&quot;', '"');
}

void main() {
  test('daily weather range survives JSON and fills one Excel interval', () {
    final day = DayReport(
      weatherCondition: 2,
      weatherStart: '06:15',
      weatherEnd: '23:30',
    );
    final restored = DayReport.fromJson(
      jsonDecode(jsonEncode(day.toJson())) as Map<String, dynamic>,
    );

    expect(restored.weatherCondition, 2);
    expect(restored.weatherStart, '06:15');
    expect(restored.weatherEnd, '23:30');

    final config = jsonDecode(File('assets/config.json').readAsStringSync())
        as Map<String, dynamic>;
    final project = Project(
      school: '',
      npsn: '',
      kab: '',
      prov: '',
      ketua: '',
      pengawas: '',
      minggu: 1,
      bulan: 1,
      mulai: DateTime(2026, 11, 2),
      toolsMaster: const [],
      materialsMaster: const [],
      days: [restored, ...List.generate(6, (_) => DayReport())],
    );
    final bytes = XlsxFiller.build(
      Uint8List.fromList(File('assets/template.xlsx').readAsBytesSync()),
      config,
      project.toJson(),
      Directory.systemTemp.path,
    );
    final zip = ZipDecoder().decodeBytes(bytes);
    final sheet = utf8.decode(
      zip.files
          .firstWhere((file) => file.name == 'xl/worksheets/sheet1.xml')
          .content as List<int>,
    );

    expect(_cellText(sheet, 'L15'), '06:15 - 23:30');
    expect(_cellText(sheet, 'O15'), '✓');
    expect(_cellText(sheet, 'M15'), isNull);
    expect(_cellText(sheet, 'M16'), isNull);
    expect(_cellText(sheet, 'O16'), isNull);
  });

  test('legacy weather intervals remain readable without data loss', () {
    final day = DayReport.fromJson({
      'weather': [0, 1, 2, -1, 0],
    });

    expect(day.weather, [0, 1, 2, -1, 0]);
    expect(day.weatherCondition, -1);
    expect(day.weatherPeriods, hasLength(4));
    expect(day.weatherPeriods[1].start, '10:00');
    expect(day.weatherPeriods[1].end, '12:00');
  });

  test('up to 10 weather periods stay in single sheet in XLSX & single page in PDF without lampiran',
      () async {
    final day = DayReport(
      weatherPeriods: List.generate(
        10,
        (index) => WeatherPeriod(
          start: '${index.toString().padLeft(2, '0')}:00',
          end: '${(index + 1).toString().padLeft(2, '0')}:00',
          condition: index % cuacaNama.length,
        ),
      ),
    );
    final restored = DayReport.fromJson(
      jsonDecode(jsonEncode(day.toJson())) as Map<String, dynamic>,
    );
    expect(restored.weatherPeriods, hasLength(10));

    final config = jsonDecode(File('assets/config.json').readAsStringSync())
        as Map<String, dynamic>;
    final project = Project(
      school: 'SDN REVIT 10 CUACA',
      npsn: '12345678',
      kab: 'KOTA MOJOKERTO',
      prov: 'JAWA TIMUR',
      ketua: 'KETUA P2SP',
      pengawas: 'PENGAWAS LAPANGAN',
      minggu: 1,
      bulan: 1,
      mulai: DateTime(2026, 11, 2),
      toolsMaster: const [],
      materialsMaster: const [],
      days: [restored, ...List.generate(6, (_) => DayReport())],
    );

    // 1. XLSX: Verifikasi tidak membuat sheet Lampiran H1 dan data tetap muat di L15..L19
    final bytes = XlsxFiller.build(
      Uint8List.fromList(File('assets/template.xlsx').readAsBytesSync()),
      config,
      project.toJson(),
      Directory.systemTemp.path,
    );
    final archive = ZipDecoder().decodeBytes(bytes);
    final workbook = utf8.decode(
      archive.files.firstWhere((file) => file.name == 'xl/workbook.xml').content
          as List<int>,
    );
    expect(workbook.contains('name="Lampiran H1"'), isFalse);
    final sheet1 = utf8.decode(
      archive.files
          .firstWhere((file) => file.name == 'xl/worksheets/sheet1.xml')
          .content as List<int>,
    );
    expect(_cellText(sheet1, 'L15'), '00:00-01:00 / 05:00-06:00');

    // 2. PDF: Verifikasi 10 kondisi cuaca muat di halaman utama tanpa halaman LAMPIRAN KONDISI CUACA LAPANGAN
    final pdfBytes = await PdfFiller.build(
      Uint8List.fromList(File('assets/template.xlsx').readAsBytesSync()),
      config,
      project.toJson(),
      Directory.systemTemp.path,
      singleDayIndex: 0,
    );
    expect(pdfBytes.length, greaterThan(1000));
    final pdfText = String.fromCharCodes(pdfBytes);
    expect(pdfText.contains('LAMPIRAN KONDISI CUACA LAPANGAN'), isFalse);
  });
}
