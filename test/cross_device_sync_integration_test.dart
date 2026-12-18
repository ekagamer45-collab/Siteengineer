import 'dart:convert';
import 'dart:io';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laporan_harian/models.dart';
import 'package:laporan_harian/rehab_models.dart';
import 'package:laporan_harian/store.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  HttpOverrides.global = null;

  const channel = MethodChannel('plugins.flutter.io/path_provider');
  TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
      .setMockMethodCallHandler(channel, (MethodCall methodCall) async {
    return Directory.systemTemp.path;
  });

  test(
      'Uji Sinkronisasi Lintas Device (HP Pelaksana -> HP Admin Teman Berbeda)',
      () async {
    // 1. Simulasikan HP A (User Pelaksana Lapangan)
    final storeDeviceA = Store();

    final userA = AppUser(
      id: 'user_pelaksana_lapangan',
      username: 'pelaksana_lap',
      password: '',
      displayName: 'Budi Pelaksana',
      role: 'user',
    );

    // Kirim laporan Revitalisasi dari HP A
    final subRevit = CloudSubmission(
      id: '${userA.id}_revit_M1_H1',
      userId: userA.id,
      username: userA.username,
      displayName: userA.displayName,
      programType: 'revitalisasi',
      programName: 'Revitalisasi',
      title: 'SDN LINTAS DEVICE 01',
      weekNumber: 1,
      updatedAt: DateTime.now(),
      payloadJson: {'school': 'SDN LINTAS DEVICE 01', 'hari': 'Senin'},
      summary: 'Laporan Revitalisasi Hari Senin dari HP Pelaksana',
    );

    // Kirim laporan Rehabilitasi dari HP A
    final subRehab = CloudSubmission(
      id: '${userA.id}_rehab_M1_H1',
      userId: userA.id,
      username: userA.username,
      displayName: userA.displayName,
      programType: 'rehabilitasi',
      programName: 'Rehabilitasi',
      title: 'REHABILITASI GEDUNG UTAMA',
      weekNumber: 1,
      updatedAt: DateTime.now(),
      payloadJson: {
        'namaPekerjaan': 'REHABILITASI GEDUNG UTAMA',
        'hari': 'Senin'
      },
      summary: 'Laporan Rehabilitasi Hari Senin dari HP Pelaksana',
    );

    // HP A mengunggah ke Firebase Cloud
    print('1. Mengirim 2 laporan dari HP A (Pelaksana)...');
    final pushRevit = await storeDeviceA.firebaseService.pushSubmission(
      storeDeviceA.firebaseDbUrl,
      subRevit,
    );
    expect(pushRevit.ok, isTrue);

    final pushRehab = await storeDeviceA.firebaseService.pushSubmission(
      storeDeviceA.firebaseDbUrl,
      subRehab,
    );
    expect(pushRehab.ok, isTrue);
    print(' -> Kedua laporan berhasil dikirim ke Cloud dari HP A.');

    // 2. Simulasikan HP B (Admin Teman di Device Berbeda - Tanpa data lokal sebelumnya)
    print('2. Membuka aplikasi di HP B (Admin Teman di HP berbeda)...');
    final storeDeviceB = Store();
    expect(storeDeviceB.cloudSubmissions.isEmpty, isTrue,
        reason: 'HP B awalnya kosong tanpa cache');

    // HP B menarik data dari Cloud (seperti di AdminDashboardScreen)
    final fetchResB = await storeDeviceB.fetchCloudSubmissions();
    expect(fetchResB.ok, isTrue);
    expect(fetchResB.data, isNotNull);

    print(
        ' -> HP B berhasil menerima ${fetchResB.data!.length} laporan dari Cloud:');
    for (final s in fetchResB.data!) {
      print(
          '    * [${s.programType}] ${s.id} dari @${s.username} ("${s.title}")');
    }

    // Verifikasi bahwa kedua laporan dari HP A masuk 100% di HP B
    final foundRevit = fetchResB.data!.any((s) => s.id == subRevit.id);
    final foundRehab = fetchResB.data!.any((s) => s.id == subRehab.id);

    expect(foundRevit, isTrue,
        reason: 'Laporan Revitalisasi HP A harus muncul di HP B');
    expect(foundRehab, isTrue,
        reason: 'Laporan Rehabilitasi HP A harus muncul di HP B');
    print(' -> TERBUKTI: Data dari HP A masuk 100% ke HP B (Admin Teman)!');

    // 3. Uji Skenario Penghapusan & Kirim Ulang (Anti-Blacklist ID)
    print(
        '3. Menguji Admin HP B menghapus laporan, lalu Pelaksana HP A mengirim revisi baru...');
    // Admin di HP B menghapus laporan
    await storeDeviceB.deleteSubmission(subRevit.id);
    expect(storeDeviceB.deletedSubmissionIds.contains(subRevit.id), isTrue);

    // Pelaksana di HP A mengirim revisi baru setelah penghapusan
    final revisedSub = CloudSubmission(
      id: subRevit.id,
      userId: userA.id,
      username: userA.username,
      displayName: userA.displayName,
      programType: subRevit.programType,
      programName: subRevit.programName,
      title: 'SDN LINTAS DEVICE 01 (REVISI BARU)',
      weekNumber: 1,
      updatedAt: DateTime.now().add(const Duration(seconds: 1)),
      payloadJson: {'school': 'SDN LINTAS DEVICE 01 (REVISI BARU)'},
      summary: 'Revisi terbaru setelah perbaikan',
    );

    // HP A push revisi
    await storeDeviceA.firebaseService.unmarkDeletedSubmission(
      storeDeviceA.firebaseDbUrl,
      subRevit.id,
    );
    await storeDeviceA.firebaseService.pushSubmission(
      storeDeviceA.firebaseDbUrl,
      revisedSub,
    );

    // HP B refresh data
    final refreshResB = await storeDeviceB.fetchCloudSubmissions();
    expect(refreshResB.ok, isTrue);

    final foundRevised =
        refreshResB.data!.firstWhere((s) => s.id == subRevit.id);
    expect(foundRevised.title, 'SDN LINTAS DEVICE 01 (REVISI BARU)');
    print(
        ' -> TERBUKTI: Revisi baru tidak terblokir dan langsung masuk di HP B!');

    // 4. Uji Pemulihan Laporan 25 Foto ke HP Admin (Foto Tidak Kosong 0/29)
    print('4. Menguji pemulihan 25 foto ke HP Admin agar tidak 0/29 foto...');
    final storeAdmin = Store();
    await storeAdmin.init();
    final unrelatedPhoto =
        File('${storeAdmin.photoDir.path}/other_report_photo.jpg')
          ..writeAsBytesSync([1, 2, 3, 4]);

    // Buat data submission simulasi 25 foto di H2 (Selasa)
    final dummyThumbs = <String, String>{};
    final dummyMeta = <String, dynamic>{};
    final h2Slots = storeAdmin.activeSlotsForSheet(1);
    final existingFullResolutionPhoto = storeAdmin.photoFile(h2Slots.first)
      ..writeAsBytesSync([9, 8, 7, 6, 5]);
    final originalFullResolutionBytes =
        existingFullResolutionPhoto.readAsBytesSync();
    for (var i = 0; i < 25 && i < h2Slots.length; i++) {
      final s = h2Slots[i];
      // Key bersih tanpa titik sesuai standar Firebase Realtime Database
      dummyThumbs[s.id] =
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      dummyMeta[s.id] = {
        'hasGps': true,
        'lat': -7.5,
        'lng': 112.5,
        'time': DateTime.now().toIso8601String(),
      };
    }

    final sub25Photos = CloudSubmission(
      id: 'test_sdn_wates_6_h2',
      userId: 'user_wates_6',
      username: 'gilang',
      displayName: 'Moch. Gilang Ramadhan',
      programType: 'revitalisasi',
      programName: 'Revitalisasi',
      title: 'SDN WATES 6',
      weekNumber: 3,
      updatedAt: DateTime.now(),
      payloadJson: {
        'school': 'SDN WATES 6',
        'npsn': '20502848',
        'kab': 'KOTA MOJOKERTO',
        'prov': 'JAWA TIMUR',
        'ketua': 'Ketua',
        'pengawas': 'Pengawas',
        'minggu': 3,
        'bulan': 1,
        'mulai': DateTime(2026, 11, 16).toIso8601String(),
        'toolsMaster': [],
        'materialsMaster': [],
        'days': List.generate(7, (_) => {}),
        'photoMeta': dummyMeta,
        'photoThumbnails': dummyThumbs,
      },
      summary: 'Hari: Selasa (17-11-2026) • Foto: 25',
    );

    // HP Admin memulihkan data laporan
    final restoreRes = await storeAdmin.restoreSubmissionToLocal(sub25Photos);
    expect(restoreRes.ok, isTrue);
    expect(unrelatedPhoto.existsSync(), isTrue,
        reason:
            'Memulihkan satu laporan tidak boleh menghapus foto laporan lain');
    expect(existingFullResolutionPhoto.readAsBytesSync(),
        originalFullResolutionBytes,
        reason:
            'Thumbnail cloud tidak boleh menimpa foto lokal yang lebih jelas');

    // Verifikasi: jumlah foto di H2 (Selasa = index 1) harus tepat 25 foto (BUKAN 0/29)!
    final h2SheetCfg = storeAdmin.cfg.sheets[1];
    final countH2 = storeAdmin.photoCount(h2SheetCfg);
    print(
        ' -> Hasil hitung foto H2 di HP Admin: $countH2/${h2SheetCfg.slots.length} foto');
    expect(countH2, equals(25),
        reason: 'Foto di HP Admin harus terisi 25 foto dan tidak kosong 0/29!');

    // Bersihkan file testing
    await storeAdmin.deleteSubmission(subRevit.id);
    await storeAdmin.deleteSubmission(subRehab.id);
  });

  test(
      'init preserves existing rehabilitation project metadata when daily rows are blank',
      () async {
    final tempDir =
        Directory.systemTemp.createTempSync('preserve_rehab_workspace_');
    try {
      final project = RehabProject(
        namaPekerjaan: 'DATA LAMA',
        photoLabels: const ['Label yang harus dipertahankan'],
      );
      File('${tempDir.path}/rehab_project.json')
          .writeAsStringSync(jsonEncode(project.toJson()));
      final store = Store()..setDirectoryForTest(tempDir);

      await store.init();

      expect(store.rehabProject.namaPekerjaan, 'DATA LAMA');
      expect(
          store.rehabProject.photoLabels, ['Label yang harus dipertahankan']);
    } finally {
      tempDir.deleteSync(recursive: true);
    }
  });

  test(
      'Uji Pinjam Akun Teman di Device Baru: Data Proyek & 25 Foto Otomatis Masuk Saat Login',
      timeout: const Timeout(Duration(minutes: 2)),
      () async {
    // 1. Simulasikan HP 1 Milik Teman (User 'teman_lapangan')
    final storeDevice1 = Store();
    final tempDir1 = Directory.systemTemp.createTempSync('device1_');
    storeDevice1.setDirectoryForTest(tempDir1);
    await storeDevice1.init();

    final userTeman = AppUser(
      id: 'usr_teman_lapangan_99',
      username: 'teman_lapangan',
      password: 'password123',
      displayName: 'Teman Gilang',
      role: 'user',
    );

    // Teman mengambil 25 foto di H2 (Selasa)
    final h2Slots = storeDevice1.activeSlotsForSheet(1);
    final dummyThumbs = <String, String>{};
    for (var i = 0; i < 25 && i < h2Slots.length; i++) {
      final s = h2Slots[i];
      storeDevice1
          .photoFile(s)
          .writeAsStringSync('dummy_jpeg_content_photo_$i');
      storeDevice1.project.photoMeta[s.id] =
          PhotoMeta(hasGps: true, time: DateTime.now());
      dummyThumbs[s.id] =
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    }
    storeDevice1.project.school = 'SDN WATES 6 MOJOKERTO';
    storeDevice1.currentUser = userTeman;
    storeDevice1.save();

    // Teman menyinkronkan workspace aktif ke Cloud Firebase
    await storeDevice1.firebaseService.pushWorkspace(
      storeDevice1.firebaseDbUrl,
      userTeman.id,
      {
        'userId': userTeman.id,
        'username': userTeman.username,
        'displayName': userTeman.displayName,
        'role': userTeman.role,
        'updatedAt': DateTime.now().toIso8601String(),
        'revitalisasi': storeDevice1.project.toJson(),
        'rehabilitasi': storeDevice1.rehabProject.toJson(),
        'customPrograms': [],
        'photoThumbnails': dummyThumbs,
      },
    );

    // 2. Simulasikan HP 2 Baru (Teman meminjamkan akun, user login di HP 2)
    final storeDevice2 = Store();
    final tempDir2 = Directory.systemTemp.createTempSync('device2_');
    storeDevice2.setDirectoryForTest(tempDir2);
    await storeDevice2.init();

    // Sebelum login: data di HP 2 kosong/default template
    expect(storeDevice2.project.school, isNot('SDN WATES 6 MOJOKERTO'));
    expect(storeDevice2.photoCount(storeDevice2.cfg.sheets[1]), equals(0));

    // User login di HP 2 menggunakan akun teman
    storeDevice2.localUsers.add(userTeman);
    final restoreRes = await storeDevice2.syncUserWorkspaceFromCloud(userTeman);
    expect(restoreRes.ok, isTrue);

    // 3. Verifikasi di HP 2:
    // a. Sekolah harus otomatis sinkron menjadi 'SDN WATES 6 MOJOKERTO'
    expect(storeDevice2.project.school, equals('SDN WATES 6 MOJOKERTO'));

    // b. Jumlah foto H2 di HP 2 harus langsung 25 foto (BUKAN 0/29)!
    final h2CountDevice2 = storeDevice2.photoCount(storeDevice2.cfg.sheets[1]);
    print(
        ' -> Hasil hitung foto H2 di HP 2 setelah login akun teman: $h2CountDevice2/29 foto');
    expect(h2CountDevice2, equals(25),
        reason:
            'Saat akun teman dipinjam dan login di HP baru, 25 foto harus otomatis masuk!');

    // Bersihkan direktori pengujian
    try {
      tempDir1.deleteSync(recursive: true);
      tempDir2.deleteSync(recursive: true);
    } catch (_) {}
  });

  test(
      'Uji Alur Pengiriman Gilang: Data Sabtu 28 Nov 2026 Masuk Persis, Rabu 25 Nov Tetap Utuh, dan Foto Bebas Duplikat Sidecar (25 Foto Bukan 47)',
      timeout: const Timeout(Duration(minutes: 2)),
      () async {
    final storeGilang = Store();
    final tempDirGilang = Directory.systemTemp.createTempSync('gilang_');
    storeGilang.setDirectoryForTest(tempDirGilang);
    await storeGilang.init();

    final userGilang = AppUser(
      id: 'usr_gilang_ramadhan',
      username: 'gilang',
      password: '',
      displayName: 'Moch. Gilang Ramadhan',
      role: 'user',
    );
    storeGilang.currentUser = userGilang;

    // 1. Simulasikan pengiriman hari Rabu (25 November 2026)
    final rabuThumbs = <String, String>{};
    for (var i = 1; i <= 25; i++) {
      rabuThumbs['H3_${i.toString().padLeft(2, '0')}'] =
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    }
    final subRabu = CloudSubmission(
      id: '${userGilang.id}_revit_M3_H3',
      userId: userGilang.id,
      username: userGilang.username,
      displayName: userGilang.displayName,
      programType: 'revitalisasi',
      programName: 'Revitalisasi',
      title: 'SDN WATES 6',
      weekNumber: 3,
      updatedAt: DateTime(2026, 11, 25, 10, 58),
      dayLabels: ['Rabu, 25 November 2026'],
      payloadJson: {
        'school': 'SDN WATES 6',
        'minggu': 3,
        'photoThumbnails': rabuThumbs,
      },
      summary: 'Hari: Rabu, 25 November 2026 • Foto: 25',
    );

    // 2. Simulasikan pengiriman hari Sabtu (28 November 2026) dengan 25 foto
    final sabtuThumbs = <String, String>{};
    final sabtuDriveMap = <String, String>{};
    for (var i = 1; i <= 25; i++) {
      final key = 'H6_${i.toString().padLeft(2, '0')}';
      sabtuThumbs[key] =
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      sabtuDriveMap['$key.jpg'] = 'drive_file_id_$i';
      // Simulasikan jika ada file sidecar lama .hd_
      sabtuDriveMap['$key.hd_2710849.jpg'] = 'sidecar_drive_id_$i';
    }

    final subSabtu = CloudSubmission(
      id: '${userGilang.id}_revit_M3_H6',
      userId: userGilang.id,
      username: userGilang.username,
      displayName: userGilang.displayName,
      programType: 'revitalisasi',
      programName: 'Revitalisasi',
      title: 'SDN WATES 6',
      weekNumber: 3,
      updatedAt: DateTime(2026, 11, 28, 17, 9),
      dayLabels: ['Sabtu, 28 November 2026'],
      payloadJson: {
        'school': 'SDN WATES 6',
        'minggu': 3,
        'photoThumbnails': sabtuThumbs,
      },
      photoDriveMap: sabtuDriveMap,
      summary: 'Hari: Sabtu, 28 November 2026 • Foto: 25',
    );

    // Verifikasi totalPhotos tidak tergelembung oleh sidecar .hd_
    expect(subSabtu.totalPhotos, equals(25),
        reason: 'Foto Sabtu harus 25 foto asli, BUKAN 47/50 karena file sidecar .hd_*!');

    // Gilang mengirim ke Cloud (pastikan tidak ada sisa tanda hapus dari uji sebelumnya)
    await storeGilang.firebaseService.unmarkDeletedSubmission(
      storeGilang.firebaseDbUrl,
      subRabu.id,
    );
    await storeGilang.firebaseService.unmarkDeletedSubmission(
      storeGilang.firebaseDbUrl,
      subSabtu.id,
    );

    final rRabu = await storeGilang.firebaseService.pushSubmission(
      storeGilang.firebaseDbUrl,
      subRabu,
    );
    print('pushRabu ok=${rRabu.ok}, msg=${rRabu.message}');

    final rSabtu = await storeGilang.firebaseService.pushSubmission(
      storeGilang.firebaseDbUrl,
      subSabtu,
    );
    print('pushSabtu ok=${rSabtu.ok}, msg=${rSabtu.message}');

    // 3. Simulasikan HP Admin (Device Berbeda)
    final storeAdmin = Store();
    final tempDirAdmin = Directory.systemTemp.createTempSync('admin_');
    storeAdmin.setDirectoryForTest(tempDirAdmin);
    await storeAdmin.init();

    final userAdmin = AppUser(
      id: 'admin_id_01',
      username: 'admin',
      password: '',
      displayName: 'Administrator',
      role: 'admin',
    );
    storeAdmin.currentUser = userAdmin;

    final fetchRes = await storeAdmin.fetchCloudSubmissions();
    expect(fetchRes.ok, isTrue);

    // a. Verifikasi kedua laporan (Rabu & Sabtu) ada di Admin (Data lama Rabu TIDAK hilang)
    final foundRabu = storeAdmin.cloudSubmissions.firstWhere((s) => s.id == subRabu.id);
    final foundSabtu = storeAdmin.cloudSubmissions.firstWhere((s) => s.id == subSabtu.id);
    expect(foundRabu.dayLabels, contains('Rabu, 25 November 2026'));
    expect(foundSabtu.dayLabels, contains('Sabtu, 28 November 2026'));
    expect(foundSabtu.totalPhotos, equals(25));

    // b. Verifikasi Admin Ubah Info (Admin bisa merevisi info laporan tanpa merusak data lama)
    final updateRes = await storeAdmin.updateSubmissionInfo(
      submissionId: foundSabtu.id,
      title: 'SDN WATES 6 (REVISI ADMIN)',
      summary: 'Hari: Sabtu, 28 November 2026 • Foto: 25 • Disetujui Admin',
      weekNumber: 3,
      dayLabel: 'Sabtu, 28 November 2026',
      newDate: DateTime(2026, 11, 28, 17, 30),
    );
    expect(updateRes.ok, isTrue);

    final updatedSabtu = storeAdmin.cloudSubmissions.firstWhere((s) => s.id == subSabtu.id);
    expect(updatedSabtu.title, equals('SDN WATES 6 (REVISI ADMIN)'));
    expect(updatedSabtu.summary, contains('Disetujui Admin'));

    // Pastikan data lama Rabu tetap 100% utuh setelah update Sabtu
    final verifyRabu = storeAdmin.cloudSubmissions.firstWhere((s) => s.id == subRabu.id);
    expect(verifyRabu.title, equals('SDN WATES 6'));
    expect(verifyRabu.dayLabels, contains('Rabu, 25 November 2026'));

    // Bersihkan data uji agar tidak mengotori panel Admin produksi
    await storeAdmin.deleteSubmission(subRabu.id);
    await storeAdmin.deleteSubmission(subSabtu.id);

    try {
      tempDirGilang.deleteSync(recursive: true);
      tempDirAdmin.deleteSync(recursive: true);
    } catch (_) {}
  });
}
