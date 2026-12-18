import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:laporan_harian/config.dart';
import 'package:laporan_harian/models.dart';
import 'package:laporan_harian/store.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('Store.formatDriveHierarchy generates requested folder structure', () {
    final dt = DateTime(2026, 11, 17); // Selasa, 17 November 2026
    
    // Revitalisasi
    final revitFoto = Store.formatDriveHierarchy(
      programType: 'revitalisasi',
      dt: dt,
      username: 'gilang',
      subFolder: 'Foto',
    );
    expect(revitFoto, 'Revitalisasi/Selasa, 17 November 2026/gilang/Foto');

    final revitDoc = Store.formatDriveHierarchy(
      programType: 'revitalisasi',
      dt: dt,
      username: 'gilang',
      subFolder: 'Dokumen',
    );
    expect(revitDoc, 'Revitalisasi/Selasa, 17 November 2026/gilang/Dokumen');

    // Rehabilitasi
    final rehabFoto = Store.formatDriveHierarchy(
      programType: 'rehabilitasi',
      dt: dt,
      username: 'falakh',
      subFolder: 'Foto',
    );
    expect(rehabFoto, 'Rehabilitasi/Selasa, 17 November 2026/falakh/Foto');

    // Custom
    final customDoc = Store.formatDriveHierarchy(
      programType: 'custom',
      customProgramName: 'Pembangunan Lab',
      dt: dt,
      username: 'sabiq',
      subFolder: 'Dokumen',
    );
    expect(customDoc, 'Custom/Pembangunan Lab/Selasa, 17 November 2026/sabiq/Dokumen');
  });

  test('Store.resolveExportResolution returns 2560px HD for print and fast quality', () {
    const hd = ExportSizeConfig.hd;
    final resHd = Store.resolveExportResolution(hd);
    expect(resHd.$1, 2560);
    expect(resHd.$2, 95);
    expect(hd.maxFileMb, isNull);

    const small = ExportSizeConfig.small;
    final resSmall = Store.resolveExportResolution(small);
    expect(resSmall.$1, lessThanOrEqualTo(1280));
    expect(resSmall.$2, lessThanOrEqualTo(82));
  });

  test('Store.hasPhoto auto-repairs missing photoMeta when photo file is physically present', () {
    final tempDir = Directory.systemTemp.createTempSync('photo_test_');
    try {
      final store = Store();
      store.setDirectoryForTest(tempDir);
      store.project = Project(
        school: 'SDN WATES 6',
        npsn: '123',
        kab: 'MOJOKERTO',
        prov: 'JATIM',
        ketua: 'Gilang',
        pengawas: 'Falakh',
        minggu: 1,
        bulan: 1,
        mulai: DateTime.now(),
        toolsMaster: [],
        materialsMaster: [],
      );
      final slot = Slot('H2_01', 'Ruang Kelas 1', 'xl/media/slot_H2_01.jpeg', 1.5);
      
      // Awalnya belum ada file dan belum ada photoMeta
      expect(store.hasPhoto(slot), isFalse);

      // Buat file foto fisik di folder photos
      store.photoDir.createSync(recursive: true);
      final photoF = File('${store.photoDir.path}/${slot.id}.jpg');
      photoF.writeAsBytesSync([1, 2, 3, 4, 5]);

      // Sebelum pemanggilan, photoMeta belum mencatat slot ini
      expect(store.project.photoMeta.containsKey(slot.id), isFalse);

      // Panggil hasPhoto -> harus auto-repair dan bernilai true!
      final ok = store.hasPhoto(slot);
      expect(ok, isTrue);
      expect(store.project.photoMeta.containsKey(slot.id), isTrue);
    } finally {
      tempDir.deleteSync(recursive: true);
    }
  });
}
