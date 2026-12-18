import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:laporan_harian/config.dart';
import 'package:laporan_harian/models.dart';
import 'package:laporan_harian/rehab_models.dart';
import 'package:laporan_harian/store.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('RoomTemplate and Performance Tests', () {
    late Directory tempDir;
    late Store testStore;

    setUp(() async {
      tempDir = Directory.systemTemp.createTempSync('room_tpl_test_');
      testStore = Store();
      testStore.setDirectoryForTest(tempDir);
      testStore.cfg = await AppConfig.load();
      testStore.project = Project(
        school: testStore.cfg.school[0],
        npsn: testStore.cfg.school[1],
        kab: testStore.cfg.school[2],
        prov: testStore.cfg.school[3],
        ketua: testStore.cfg.ketua,
        pengawas: testStore.cfg.pengawas,
        minggu: 1,
        bulan: 1,
        mulai: DateTime(2026, 11, 9),
        toolsMaster: [...testStore.cfg.tools],
        materialsMaster: [...testStore.cfg.materials],
        rooms: [
          RoomConfig(
            id: 'r_1',
            name: 'RUANG KELAS 1',
            views: ['(TAMPAK DEPAN)', '(TAMPAK DALAM)'],
          ),
          RoomConfig(
            id: 'r_2',
            name: 'RUANG GURU',
            views: ['(TAMPAK DEPAN)'],
          ),
        ],
      );
      testStore.rehabProject = RehabProject();
      testStore.initHistoryBaseline();
    });

    tearDown(() async {
      testStore.flushPendingSaves();
      if (tempDir.existsSync()) {
        try {
          tempDir.deleteSync(recursive: true);
        } catch (_) {}
      }
    });

    test('Default presets are available', () {
      final revitPresets = RoomTemplate.defaultRevitalisasiPresets();
      expect(revitPresets.isNotEmpty, true);
      expect(
          revitPresets.any((t) => t.name.contains('SD Standar Lengkap')), true);
      expect(RoomConfig.defaultRooms(), hasLength(10));
      expect(
        RoomConfig.defaultRooms()
            .fold<int>(0, (total, room) => total + room.views.length),
        40,
      );

      final rehabPresets = RoomTemplate.defaultRehabilitasiPresets();
      expect(rehabPresets.isNotEmpty, true);
      expect(
          rehabPresets.any((t) => t.name.contains('Rehab Ruang Kelas')), true);
    });

    test('Save and apply Revitalisasi room template', () {
      // Save current 2 rooms as template
      testStore.saveCurrentRoomsAsTemplate('Template Uji Coba',
          description: 'Deskripsi uji');
      final templates = testStore.getRevitalisasiTemplates();
      final userTpl =
          templates.firstWhere((t) => t.name == 'Template Uji Coba');
      expect(userTpl.isPreset, false);
      expect(userTpl.revitRooms?.length, 2);

      // Mutate current rooms
      testStore.project.rooms = [
        RoomConfig(id: 'r_new', name: 'RUANG BARU', views: ['(DEPAN)']),
      ];
      expect(testStore.rooms.length, 1);

      // Apply template (replace)
      testStore.applyRoomTemplate(userTpl, append: false);
      expect(testStore.rooms.length, 2);
      expect(testStore.rooms[0].name, 'RUANG KELAS 1');
      expect(testStore.rooms[1].name, 'RUANG GURU');

      // Delete template
      final deleted = testStore.deleteUserRoomTemplate(userTpl.id);
      expect(deleted, true);
      final remaining = testStore.getRevitalisasiTemplates();
      expect(remaining.any((t) => t.id == userTpl.id), false);
    });

    test('Save and apply Rehabilitasi photo label template', () {
      final labels = [
        'RUANG KELAS 1 (TAMPAK DEPAN)',
        'RUANG KELAS 1 (TAMPAK SAMPING)',
        'RUANG KEPALA SEKOLAH',
      ];
      testStore.saveCurrentRehabLabelsAsTemplate('Template Rehab SDN', labels);
      final templates = testStore.getRehabilitasiTemplates();
      final userTpl =
          templates.firstWhere((t) => t.name == 'Template Rehab SDN');
      expect(userTpl.rehabPhotoLabels?.length, 3);

      testStore.applyRoomTemplate(userTpl, append: false);
      expect(testStore.rehabProject.photoLabels.length, 3);
      expect(testStore.rehabProject.photoLabels[0],
          'RUANG KELAS 1 (TAMPAK DEPAN)');
    });

    test('Perubahan proyek tersimpan setelah flushPendingSaves', () async {
      testStore.project.school = 'SDN DIPERBARUI';
      testStore.changed();

      final projectFile = File('${tempDir.path}/project.json');
      testStore.flushPendingSaves();
      expect(projectFile.existsSync(), true);
      expect(projectFile.readAsStringSync().contains('SDN DIPERBARUI'), true);
    });

    test('Reset ruang langsung menyimpan daftar bawaan', () {
      testStore.project.rooms = [
        RoomConfig(id: 'ade', name: 'OMAH E ADE', views: ['(TAMPAK DEPAN)']),
      ];

      testStore.resetRooms();

      final projectFile = File('${tempDir.path}/project.json');
      final persisted = Project.fromJson(
        jsonDecode(projectFile.readAsStringSync()) as Map<String, dynamic>,
      );
      expect(
          persisted.rooms.map((room) => room.name), contains('RUANG KELAS 1'));
      expect(persisted.rooms.map((room) => room.name),
          isNot(contains('OMAH E ADE')));
    });

    test('Upgrade migrates an Omah e Ade room to the default classroom list',
        () {
      testStore.project.rooms = [
        RoomConfig(id: 'legacy_omah', name: 'Omah e Ade'),
      ];

      expect(testStore.restoreLegacyRevitalisasiRooms(), isTrue);

      final projectFile = File('${tempDir.path}/project.json');
      final persisted = Project.fromJson(
        jsonDecode(projectFile.readAsStringSync()) as Map<String, dynamic>,
      );
      expect(
        persisted.rooms.map((room) => room.name).toList(),
        RoomConfig.defaultRooms().map((room) => room.name).toList(),
      );
      expect(persisted.rooms, hasLength(10));
      expect(
        persisted.rooms.fold<int>(
          0,
          (total, room) => total + room.views.length,
        ),
        40,
      );
      expect(testStore.activeSlotsForSheet(0), hasLength(40));
    });

    test(
        'Logout resets room labels but preserves project data and custom programs',
        () async {
      testStore.project.school = 'SDN TETAP';
      testStore.project.rooms = [
        RoomConfig(id: 'custom_room', name: 'OMAH E ADE'),
      ];
      testStore.rehabProject.namaPekerjaan = 'PEKERJAAN TETAP';
      testStore.rehabProject.photoLabels = ['Label Sementara'];
      testStore.customPrograms = [
        CustomProgram(
          id: 'custom_revit',
          name: 'Program Revit',
          templateType: 'revitalisasi',
          revitalisasiData: {
            'school': 'SEKOLAH CUSTOM TETAP',
            'rooms': [
              {'id': 'custom_room', 'name': 'OMAH E ADE', 'views': <String>[]}
            ],
          },
        ),
        CustomProgram(
          id: 'custom_rehab',
          name: 'Program Rehab',
          templateType: 'rehabilitasi',
          rehabilitasiData: {
            'namaPekerjaan': 'PEKERJAAN CUSTOM TETAP',
            'photoLabels': ['Label Sementara'],
          },
        ),
      ];

      await testStore.logout();

      expect(testStore.project.school, 'SDN TETAP');
      expect(testStore.project.rooms.first.name, 'RUANG KELAS 1');
      expect(testStore.rehabProject.namaPekerjaan, 'PEKERJAAN TETAP');
      expect(
        testStore.rehabProject.photoLabels,
        RehabProject().photoLabels,
      );
      expect(testStore.customPrograms, hasLength(2));
      expect(testStore.customPrograms.first.revitalisasiData!['school'],
          'SEKOLAH CUSTOM TETAP');
      expect(
        (testStore.customPrograms.first.revitalisasiData!['rooms'] as List)
            .first['name'],
        'RUANG KELAS 1',
      );
      expect(
        testStore.customPrograms.last.rehabilitasiData!['namaPekerjaan'],
        'PEKERJAAN CUSTOM TETAP',
      );
      expect(
        testStore.customPrograms.last.rehabilitasiData!['photoLabels'],
        RehabProject().photoLabels,
      );
    });

    test('Format Drive hierarchy respects folder structure specifications', () {
      final dt = DateTime(2026, 11, 21);
      final path = Store.formatDriveHierarchy(
        programType: 'revitalisasi',
        dt: dt,
        username: 'fahri',
        subFolder: 'Dokumen',
      );
      expect(path, 'Revitalisasi/Sabtu, 21 November 2026/fahri/Dokumen');

      final photoPath = Store.formatDriveHierarchy(
        programType: 'rehabilitasi',
        dt: dt,
        username: 'wates',
        subFolder: 'Foto',
      );
      expect(photoPath, 'Rehabilitasi/Sabtu, 21 November 2026/wates/Foto');
    });
  });
}
