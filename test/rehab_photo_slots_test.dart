import 'dart:convert';
import 'dart:io';

import 'package:archive/archive.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laporan_harian/models.dart';
import 'package:laporan_harian/rehab_models.dart';
import 'package:laporan_harian/rehab_pdf_filler.dart';
import 'package:laporan_harian/rehab_xlsx_filler.dart';
import 'package:laporan_harian/store.dart';

void main() {
  test('rehabilitation daily report supports more than six labeled photo slots',
      () async {
    final project = RehabProject(
      photoLabels: List.generate(8, (index) => 'Foto tambahan ${index + 1}'),
    );
    final tempDir = Directory.systemTemp.createTempSync('rehab_slots_test_');
    try {
      final workbook = RehabXlsxFiller.build(
        project.toJson(),
        tempDir.path,
        singleDayIndex: 0,
      );
      final files = ZipDecoder().decodeBytes(workbook).files;
      final sheets = files
          .where((file) => file.name.startsWith('xl/worksheets/sheet'))
          .map((file) => utf8.decode(file.content as List<int>))
          .join();
      expect(sheets, contains('Foto tambahan 8'));

      final pdf = await RehabPdfFiller.build(
        project.toJson(),
        tempDir.path,
        singleDayIndex: 0,
      );
      expect(utf8.decode(pdf.take(4).toList()), '%PDF');
    } finally {
      tempDir.deleteSync(recursive: true);
    }
  });

  test('new rehabilitation daily report starts with blank editable tables', () {
    final day = RehabDayReport();
    expect(day.workers, isEmpty);
    expect(day.materials, isEmpty);
    expect(day.tools, isEmpty);
    expect(day.activities, isEmpty);
  });

  test('rehabilitation daily Excel keeps ten aligned blank-capable rows', () {
    final project = RehabProject();
    project.days[0]
      ..materials.add(RehabMaterialItem(jenis: 'Semen'))
      ..tools.add('Concrete mixer')
      ..activities.add('Pengecoran pondasi');

    final workbook = RehabXlsxFiller.build(
      project.toJson(),
      Directory.systemTemp.path,
      singleDayIndex: 0,
    );
    final files = ZipDecoder().decodeBytes(workbook).files;
    final dailySheet = utf8.decode(
      files
          .firstWhere((file) => file.name == 'xl/worksheets/sheet1.xml')
          .content as List<int>,
    );

    for (var row = 13; row < 23; row++) {
      expect(dailySheet, contains('r="C$row"'));
      expect(dailySheet, contains('r="F$row"'));
      expect(dailySheet, contains('r="H$row"'));
      expect(dailySheet, contains('<row r="$row" ht="20.0" customHeight="1">'));
    }
  });

  test('copyFrom clamps materials, tools, and activities to maxRehabDailyRows (10)', () {
    final src = RehabDayReport(
      materials: List.generate(15, (i) => RehabMaterialItem(jenis: 'Bahan $i')),
      tools: List.generate(15, (i) => 'Alat $i'),
      activities: List.generate(15, (i) => 'Uraian $i'),
    );
    final target = RehabDayReport();
    target.copyFrom(src);

    expect(target.materials.length, 10);
    expect(target.tools.length, 10);
    expect(target.activities.length, 10);
  });

  test('Store.logout() completes instantly without blocking or throwing error', () async {
    TestWidgetsFlutterBinding.ensureInitialized();
    final tmpDir = Directory.systemTemp.createTempSync('logout_test_');
    try {
      final s = Store()..setDirectoryForTest(tmpDir);
      await s.init();
      s.currentUser = AppUser(
        id: 'usr-test',
        username: 'daniel',
        displayName: 'Daniel',
        role: 'user',
        password: '123',
      );
      s.firebaseDbUrl = 'https://mock-db.firebaseio.com';
      await s.logout();
      expect(s.currentUser, isNull);
    } finally {
      tmpDir.deleteSync(recursive: true);
    }
  });
}
