import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:image/image.dart' as img;
import 'package:laporan_harian/avatar_widget.dart';
import 'package:laporan_harian/config.dart';
import 'package:laporan_harian/firebase_service.dart';
import 'package:laporan_harian/google_sheets_service.dart';
import 'package:laporan_harian/models.dart';
import 'package:laporan_harian/rehab_models.dart';
import 'package:laporan_harian/send_report_ui.dart';
import 'package:laporan_harian/store.dart';

Slot _findSlot(Store store, String id) =>
    store.cfg.sheets.expand((sh) => sh.slots).firstWhere((s) => s.id == id);

String _manifestKey(String scope, String fileName) {
  String esc(String v) => Uri.encodeComponent(v).replaceAll('.', '%2E');
  return '${esc(scope)}::${esc(fileName)}';
}

Uint8List _makeSolidJpg(int r, int g, int b,
    {int width = 320, int height = 240}) {
  final image = img.Image(width: width, height: height);
  img.fill(image, color: img.ColorRgb8(r, g, b));
  return Uint8List.fromList(img.encodeJpg(image, quality: 92));
}

Uint8List _makeDetailedAvatarPng(int size) {
  final image = img.Image(width: size, height: size);
  for (var y = 0; y < size; y++) {
    for (var x = 0; x < size; x++) {
      final r = (x * 7 + y * 13) % 256;
      final g = (x * 17 ^ y * 29) % 256;
      final b = ((x + y) * 31) % 256;
      image.setPixelRgb(x, y, r, g, b);
    }
  }
  return Uint8List.fromList(img.encodePng(image));
}

({int r, int g, int b}) _sampleCenterRgb(File file) {
  expect(file.existsSync(), isTrue, reason: 'File tidak ditemukan: ${file.path}');
  final decoded = img.decodeImage(file.readAsBytesSync());
  expect(decoded, isNotNull, reason: 'Gagal decode gambar: ${file.path}');
  final p = decoded!.getPixel(decoded.width ~/ 2, decoded.height ~/ 2);
  return (r: p.r.toInt(), g: p.g.toInt(), b: p.b.toInt());
}

class _MockCloudBackend {
  final Map<String, Map<String, dynamic>> users = {};
  final Map<String, Map<String, dynamic>> submissions = {};
  final Map<String, dynamic> deletedSubmissions = {};
  final Map<String, Map<String, dynamic>> workspaces = {};
  final Map<String, ({String filename, String dayFolder, String base64})>
      driveFiles = {};

  int _fileSeq = 0;
  int uploadCalls = 0;
  int downloadCalls = 0;

  MockClient createClient() {
    return MockClient((request) async {
      final uri = request.url;
      if (uri.host == 'mock-db.firebaseio.com') {
        return _handleFirebase(request);
      }
      if (uri.host == 'script.google.com') {
        return _handleAppsScript(request);
      }
      return http.Response(jsonEncode({'error': 'Unexpected host: $uri'}), 404);
    });
  }

  http.Response _jsonResponse(Object? body, [int status = 200]) {
    return http.Response(
      jsonEncode(body),
      status,
      headers: {'content-type': 'application/json; charset=utf-8'},
    );
  }

  http.Response _handleFirebase(http.Request request) {
    final segments = request.url.pathSegments
        .map((s) => s.endsWith('.json') ? s.substring(0, s.length - 5) : s)
        .where((s) => s.isNotEmpty)
        .toList();
    if (segments.isEmpty) return _jsonResponse(null);
    final root = segments.first;
    final itemId = segments.length > 1 ? segments[1] : null;
    final method = request.method.toUpperCase();

    Map<String, dynamic>? decodeMap() {
      if (request.body.trim().isEmpty) return null;
      final decoded = jsonDecode(request.body);
      return decoded is Map ? Map<String, dynamic>.from(decoded) : null;
    }

    if (root == 'users') {
      if (method == 'GET') {
        return _jsonResponse(itemId == null ? users : users[itemId]);
      }
      if ((method == 'PUT' || method == 'PATCH') && itemId != null) {
        final body = decodeMap();
        if (body != null) {
          users[itemId] = body;
        }
        return _jsonResponse(body);
      }
    }

    if (root == 'submissions') {
      if (method == 'GET') {
        return _jsonResponse(
            itemId == null ? submissions : submissions[itemId]);
      }
      if ((method == 'PUT' || method == 'PATCH') && itemId != null) {
        final body = decodeMap();
        if (body != null) {
          submissions[itemId] = body;
        }
        return _jsonResponse(body);
      }
    }

    if (root == 'deleted_submissions') {
      if (method == 'GET') {
        return _jsonResponse(deletedSubmissions);
      }
      if (method == 'PUT' && itemId != null) {
        deletedSubmissions[itemId] = jsonDecode(request.body);
        return _jsonResponse(deletedSubmissions[itemId]);
      }
      if (method == 'DELETE' && itemId != null) {
        deletedSubmissions.remove(itemId);
        return _jsonResponse(null);
      }
    }

    if (root == 'workspaces' && itemId != null) {
      if (method == 'GET') {
        return _jsonResponse(workspaces[itemId]);
      }
      final body = decodeMap() ?? <String, dynamic>{};
      if (method == 'PUT') {
        workspaces[itemId] = body;
        return _jsonResponse(body);
      }
      if (method == 'PATCH') {
        final existing =
            Map<String, dynamic>.from(workspaces[itemId] ?? const {});
        for (final entry in body.entries) {
          existing[entry.key] = entry.value;
        }
        workspaces[itemId] = existing;
        return _jsonResponse(existing);
      }
    }

    return _jsonResponse({'error': 'Unhandled Firebase path $segments'}, 404);
  }

  http.Response _handleAppsScript(http.Request request) {
    final method = request.method.toUpperCase();
    if (method == 'GET') {
      final action = request.url.queryParameters['action'] ?? '';
      if (action == 'listUsers') {
        return _jsonResponse({'ok': true, 'users': users.values.toList()});
      }
      if (action == 'listSubmissions') {
        return _jsonResponse(
            {'ok': true, 'submissions': submissions.values.toList()});
      }
      if (action == 'downloadPhoto') {
        downloadCalls++;
        final fileId = request.url.queryParameters['fileId'] ?? '';
        final found = driveFiles[fileId];
        if (found == null) {
          return _jsonResponse({'ok': false, 'error': 'File not found'});
        }
        return _jsonResponse({'ok': true, 'base64': found.base64});
      }
      return _jsonResponse({'ok': false, 'error': 'Unknown GET action'});
    }

    final payload = jsonDecode(request.body) as Map<String, dynamic>;
    final action = payload['action']?.toString() ?? '';

    if (action == 'login') {
      final uname = (payload['username'] ?? '').toString().trim().toLowerCase();
      final pwd = (payload['password'] ?? '').toString();
      for (final u in users.values) {
        if ((u['username'] ?? '').toString().trim().toLowerCase() == uname &&
            (u['password'] ?? '').toString() == pwd) {
          return _jsonResponse({'ok': true, 'user': u});
        }
      }
      return _jsonResponse({'ok': false, 'error': 'Invalid credentials'});
    }

    if (action == 'upsertUser') {
      final userMap = Map<String, dynamic>.from(payload['user'] as Map);
      final avatar = userMap['avatarBase64']?.toString() ?? '';
      if (avatar.length > 50000) {
        return _jsonResponse(
            {'ok': false, 'error': 'Cell exceeds 50000 chars'});
      }
      users[userMap['id'].toString()] = userMap;
      return _jsonResponse({'ok': true, 'user': userMap});
    }

    if (action == 'uploadReportFile' || action == 'uploadPhoto') {
      uploadCalls++;
      final fileId = 'drv_${++_fileSeq}';
      final filename = payload['filename']?.toString() ?? 'photo.jpg';
      final dayFolder = payload['dayFolder']?.toString() ?? '';
      final b64 = payload['base64']?.toString() ?? '';
      driveFiles[fileId] = (
        filename: filename,
        dayFolder: dayFolder,
        base64: b64,
      );
      return _jsonResponse({
        'ok': true,
        'fileId': fileId,
        'fileUrl': 'https://drive.google.com/file/d/$fileId/view',
      });
    }

    if (action == 'pushSubmission') {
      final subMap = Map<String, dynamic>.from(payload['submission'] as Map);
      submissions[subMap['id'].toString()] = subMap;
      return _jsonResponse({'ok': true, 'id': subMap['id']});
    }

    return _jsonResponse({'ok': false, 'error': 'Unknown POST action $action'});
  }
}

Future<Store> _initDeviceStore({
  required Directory docsDir,
  required void Function(Directory) setActiveRoot,
  required _MockCloudBackend backend,
}) async {
  setActiveRoot(docsDir);
  final client = backend.createClient();
  final store = Store(
    sheetsService: GoogleSheetsService(client: client),
    firebaseService: FirebaseService(client: client),
  );
  await store.init();
  store.setAppsScriptUrl('https://script.google.com/macros/s/mock_deploy/exec');
  store.setFirebaseConfig(dbUrl: 'https://mock-db.firebaseio.com');
  return store;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const pathChannel = MethodChannel('plugins.flutter.io/path_provider');
  late Directory activeDocsDir;
  final tempDirs = <Directory>[];

  setUp(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(pathChannel, (MethodCall methodCall) async {
      return activeDocsDir.path;
    });
  });

  tearDown(() async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(pathChannel, null);
    for (final dir in tempDirs) {
      if (dir.existsSync()) {
        try {
          dir.deleteSync(recursive: true);
        } catch (_) {}
      }
    }
    tempDirs.clear();
  });

  Directory createTempDeviceDir(String label) {
    final dir = Directory.systemTemp.createTempSync('excel_sync_${label}_');
    tempDirs.add(dir);
    return dir;
  }

  test(
    'Draft & archived week photos across all modules sync from Device A to Device B',
    () async {
      final backend = _MockCloudBackend();
      backend.users['u_budi'] = AppUser(
        id: 'u_budi',
        username: 'budi',
        password: '123',
        displayName: 'Budi Pelaksana',
      ).toJson();

      final dirA = createTempDeviceDir('devA');
      final dirB = createTempDeviceDir('devB');

      final storeA = await _initDeviceStore(
        docsDir: dirA,
        setActiveRoot: (d) => activeDocsDir = d,
        backend: backend,
      );
      addTearDown(() async => await storeA.logout());

      final loginResA = await storeA.login('budi', '123');
      expect(loginResA.ok, isTrue);

      // 1. Revitalisasi Week 1 (merah) lalu arsip ke Week 2 (cyan).
      final revitWeek1Mulai = storeA.project.mulai;
      final slotH1_01 = _findSlot(storeA, 'H1_01');
      final slotH1_02 = _findSlot(storeA, 'H1_02');
      await storeA.setPhoto(slotH1_01, _makeSolidJpg(230, 20, 20));
      storeA.switchProjectWeek(2, revitWeek1Mulai.add(const Duration(days: 7)));
      await storeA.setPhoto(slotH1_02, _makeSolidJpg(20, 220, 230));

      // 2. Rehabilitasi Week 1 harian + 0/50/100%, lalu arsip ke Week 2 harian.
      final rehabWeek1Mulai = storeA.rehabProject.mulai;
      await storeA.saveSlotPhotoToDir(
          storeA.rehabPhotoDir, 'rehab_H1_1', _makeSolidJpg(240, 120, 20), 1.5);
      await storeA.saveSlotPhotoToDir(storeA.rehabPhotoDir, 'rehab_0pct_1',
          _makeSolidJpg(20, 20, 235), 1.5);
      await storeA.saveSlotPhotoToDir(storeA.rehabPhotoDir, 'rehab_50pct_1',
          _makeSolidJpg(20, 210, 20), 1.5);
      await storeA.saveSlotPhotoToDir(storeA.rehabPhotoDir, 'rehab_100pct_1',
          _makeSolidJpg(210, 20, 210), 1.5);
      storeA.switchRehabWeek(2, rehabWeek1Mulai.add(const Duration(days: 7)));
      await storeA.saveSlotPhotoToDir(
          storeA.rehabPhotoDir, 'rehab_H2_1', _makeSolidJpg(40, 200, 140), 1.5);

      // 3. Dokumentasi Harian (mengganti sample seed daily_p1_s1 menjadi hijau).
      await storeA.saveSlotPhotoToDir(storeA.dailyDocPhotoDir, 'daily_p1_s1',
          _makeSolidJpg(25, 225, 45), 4 / 3);
      storeA.dailyDocProject.pekerjaan = 'Pemeliharaan Perpustakaan Daerah';
      storeA.saveDailyDoc(immediate: true);

      // 4. Progress 0/50/100 (biru tua pada p050100_p1_t1_c1).
      await storeA.saveSlotPhotoToDir(storeA.progress050100PhotoDir,
          'p050100_p1_t1_c1', _makeSolidJpg(25, 65, 240), 4 / 3);
      storeA.progress050100Project.pekerjaan = 'Progress 0 50 100 Gedung Baru';
      storeA.saveProgress050100(immediate: true);

      // 5. Custom Program Bebas + Custom Program Revitalisasi.
      final cpFree = CustomProgram(
        id: 'cp_free_1',
        name: 'Program Bebas Lapangan',
        templateType: 'custom',
      );
      storeA.addCustomProgram(cpFree);
      await storeA.saveSlotPhotoToDir(
        storeA.customPhotoDir(cpFree.id),
        'custom_${cpFree.id}_1',
        _makeSolidJpg(235, 215, 20),
        1.5,
      );

      final cpRevit = CustomProgram(
        id: 'cp_revit_1',
        name: 'Sekolah Binaan Kustom',
        templateType: 'revitalisasi',
      );
      storeA.addCustomProgram(cpRevit);
      storeA.beginCustomRevitalisasi(cpRevit);
      await storeA.setPhoto(slotH1_01, _makeSolidJpg(170, 30, 230));
      storeA.endCustomRevitalisasi();

      // Sinkronkan seluruh draft + manifest Drive dari HP A ke cloud.
      await storeA.syncWorkspaceToCloud(
          requireSuccess: true, waitForPhotoUploads: true);

      final cloudWs = backend.workspaces['u_budi'];
      expect(cloudWs, isNotNull);
      final manifest =
          Map<String, dynamic>.from(cloudWs!['workspacePhotos'] as Map);
      expect(manifest.keys, contains(_manifestKey('revit', 'H1_02.jpg')));
      expect(manifest.keys, contains(_manifestKey('rehab', 'rehab_H2_1.jpg')));
      expect(manifest.keys,
          contains(_manifestKey('rehab', 'rehab_0pct_1.jpg')));
      expect(manifest.keys,
          contains(_manifestKey('daily_doc', 'daily_p1_s1.jpg')));
      expect(manifest.keys,
          contains(_manifestKey('p050100', 'p050100_p1_t1_c1.jpg')));
      expect(
          manifest.keys,
          contains(_manifestKey(
              'custom/${cpFree.id}', 'custom_${cpFree.id}_1.jpg')));
      expect(manifest.keys,
          contains(_manifestKey('custom/${cpRevit.id}', 'H1_01.jpg')));
      expect(
          manifest.keys.any((k) => k.startsWith('week_revit%2F') && k.endsWith('::H1_01%2Ejpg')),
          isTrue);
      expect(
          manifest.keys.any((k) => k.startsWith('week_rehab%2F') && k.endsWith('::rehab_H1_1%2Ejpg')),
          isTrue);

      // Pastikan mode Custom Revitalisasi tidak menimpa Revitalisasi utama.
      expect(
        _sampleCenterRgb(File('${storeA.mainPhotoDir.path}/H1_02.jpg')).b,
        greaterThan(180),
      );

      // HP B bersih total, login dengan akun yang sama.
      final storeB = await _initDeviceStore(
        docsDir: dirB,
        setActiveRoot: (d) => activeDocsDir = d,
        backend: backend,
      );
      addTearDown(() async => await storeB.logout());

      final loginResB = await storeB.login('budi', '123');
      expect(loginResB.ok, isTrue);

      await storeB.syncUserWorkspaceFromCloud(
        storeB.currentUser!,
        waitForDownloads: true,
      );

      // Verifikasi seluruh modul aktif di HP B beserta akurasi warna gambar HD Drive.
      final revitW2Rgb =
          _sampleCenterRgb(File('${storeB.mainPhotoDir.path}/H1_02.jpg'));
      expect(revitW2Rgb.r, lessThan(80));
      expect(revitW2Rgb.b, greaterThan(180));

      final rehabW2Rgb =
          _sampleCenterRgb(File('${storeB.rehabPhotoDir.path}/rehab_H2_1.jpg'));
      expect(rehabW2Rgb.g, greaterThan(160));

      final dailyRgb = _sampleCenterRgb(
          File('${storeB.dailyDocPhotoDir.path}/daily_p1_s1.jpg'));
      expect(dailyRgb.g, greaterThan(180));
      expect(dailyRgb.r, lessThan(80));
      expect(storeB.dailyDocProject.pekerjaan,
          equals('Pemeliharaan Perpustakaan Daerah'));

      final p050Rgb = _sampleCenterRgb(
          File('${storeB.progress050100PhotoDir.path}/p050100_p1_t1_c1.jpg'));
      expect(p050Rgb.b, greaterThan(190));
      expect(p050Rgb.r, lessThan(80));

      final customFreeRgb = _sampleCenterRgb(File(
          '${storeB.customPhotoDir(cpFree.id).path}/custom_${cpFree.id}_1.jpg'));
      expect(customFreeRgb.r, greaterThan(190));
      expect(customFreeRgb.g, greaterThan(175));
      expect(customFreeRgb.b, lessThan(80));

      final customRevitRgb = _sampleCenterRgb(
          File('${storeB.customPhotoDir(cpRevit.id).path}/H1_01.jpg'));
      expect(customRevitRgb.r, greaterThan(130));
      expect(customRevitRgb.b, greaterThan(180));

      // Verifikasi minggu arsip ikut tersinkron & dapat dibuka kembali di HP B.
      storeB.switchProjectWeek(1, revitWeek1Mulai);
      final restoredRevitW1Rgb =
          _sampleCenterRgb(File('${storeB.mainPhotoDir.path}/H1_01.jpg'));
      expect(restoredRevitW1Rgb.r, greaterThan(190));
      expect(restoredRevitW1Rgb.b, lessThan(80));

      storeB.switchRehabWeek(1, rehabWeek1Mulai);
      final restoredRehabW1Rgb =
          _sampleCenterRgb(File('${storeB.rehabPhotoDir.path}/rehab_H1_1.jpg'));
      expect(restoredRehabW1Rgb.r, greaterThan(200));
      expect(
        _sampleCenterRgb(File('${storeB.rehabPhotoDir.path}/rehab_0pct_1.jpg'))
            .b,
        greaterThan(190),
      );
      expect(
        _sampleCenterRgb(
                File('${storeB.rehabPhotoDir.path}/rehab_50pct_1.jpg'))
            .g,
        greaterThan(170),
      );
      expect(
        _sampleCenterRgb(
                File('${storeB.rehabPhotoDir.path}/rehab_100pct_1.jpg'))
            .r,
        greaterThan(170),
      );
    },
  );

  test(
    'Multiple submissions restore all days and deletions propagate via tombstone',
    () async {
      final backend = _MockCloudBackend();
      backend.users['u_siti'] = AppUser(
        id: 'u_siti',
        username: 'siti',
        password: '123',
        displayName: 'Siti Pengawas',
      ).toJson();

      final dirA = createTempDeviceDir('multiSubA');
      final dirB = createTempDeviceDir('multiSubB');

      final storeA = await _initDeviceStore(
        docsDir: dirA,
        setActiveRoot: (d) => activeDocsDir = d,
        backend: backend,
      );
      addTearDown(() async => await storeA.logout());

      expect((await storeA.login('siti', '123')).ok, isTrue);

      final slotH1 = _findSlot(storeA, 'H1_03');
      final slotH2 = _findSlot(storeA, 'H2_02');

      await storeA.setPhoto(slotH1, _makeSolidJpg(245, 90, 20));
      final sub1 = await storeA.pushActiveProgramToCloud(
        programType: 'revitalisasi',
        singleDayIndex: 0,
        includeDocuments: false,
      );
      expect(sub1.ok, isTrue);

      await storeA.setPhoto(slotH2, _makeSolidJpg(20, 200, 220));
      final sub2 = await storeA.pushActiveProgramToCloud(
        programType: 'revitalisasi',
        singleDayIndex: 1,
        includeDocuments: false,
      );
      expect(sub2.ok, isTrue);

      // Tambah satu foto draft rehab untuk uji tombstone delete, lalu hapus manifest
      // revit dari workspace cloud agar benar-benar menguji restore dari semua kiriman.
      await storeA.saveSlotPhotoToDir(
          storeA.rehabPhotoDir, 'rehab_H1_1', _makeSolidJpg(60, 190, 90), 1.5);
      await storeA.syncWorkspaceToCloud(
          requireSuccess: true, waitForPhotoUploads: true);
      (backend.workspaces['u_siti']!['workspacePhotos'] as Map)
          .removeWhere((k, _) => k.toString().startsWith('revit::'));

      // HP B login & unduh penuh
      final storeB = await _initDeviceStore(
        docsDir: dirB,
        setActiveRoot: (d) => activeDocsDir = d,
        backend: backend,
      );
      addTearDown(() async => await storeB.logout());

      expect((await storeB.login('siti', '123')).ok, isTrue);
      await storeB.syncUserWorkspaceFromCloud(
        storeB.currentUser!,
        waitForDownloads: true,
      );

      expect(_sampleCenterRgb(File('${storeB.mainPhotoDir.path}/H1_03.jpg')).r,
          greaterThan(200));
      expect(_sampleCenterRgb(File('${storeB.mainPhotoDir.path}/H2_02.jpg')).b,
          greaterThan(180));
      expect(
          File('${storeB.rehabPhotoDir.path}/rehab_H1_1.jpg').existsSync(),
          isTrue);

      // HP A menghapus foto rehab -> tombstone harus menghapus salinan HP B
      await storeA.deleteSlotPhotoFromDir(storeA.rehabPhotoDir, 'rehab_H1_1');
      await storeA.syncWorkspaceToCloud(
          requireSuccess: true, waitForPhotoUploads: true);

      final manifestAfterDelete = Map<String, dynamic>.from(
          backend.workspaces['u_siti']!['workspacePhotos'] as Map);
      final tombstone = Map<String, dynamic>.from(
          manifestAfterDelete[_manifestKey('rehab', 'rehab_H1_1.jpg')] as Map);
      expect(tombstone['deleted'], isTrue);

      await storeB.syncUserWorkspaceFromCloud(
        storeB.currentUser!,
        waitForDownloads: true,
      );
      expect(
          File('${storeB.rehabPhotoDir.path}/rehab_H1_1.jpg').existsSync(),
          isFalse);
      expect(File('${storeB.mainPhotoDir.path}/H1_03.jpg').existsSync(), isTrue);
    },
  );

  test(
    'Avatar encoding fits Google Sheets cell limits and syncs across devices',
    () async {
      final backend = _MockCloudBackend();
      backend.users['u_eko'] = AppUser(
        id: 'u_eko',
        username: 'eko',
        password: '123',
        displayName: 'Eko User',
      ).toJson();

      final b64 = encodeAvatarThumbnail(_makeDetailedAvatarPng(1200));
      expect(b64, isNotEmpty);
      expect(b64.length, lessThanOrEqualTo(36000));

      final dirA = createTempDeviceDir('avatarA');
      final dirB = createTempDeviceDir('avatarB');

      final storeA = await _initDeviceStore(
        docsDir: dirA,
        setActiveRoot: (d) => activeDocsDir = d,
        backend: backend,
      );
      addTearDown(() async => await storeA.logout());

      expect((await storeA.login('eko', '123')).ok, isTrue);
      final upRes = await storeA.updateUserAvatar(storeA.currentUser!, b64);
      expect(upRes.ok, isTrue);

      final storeB = await _initDeviceStore(
        docsDir: dirB,
        setActiveRoot: (d) => activeDocsDir = d,
        backend: backend,
      );
      addTearDown(() async => await storeB.logout());

      final loginB = await storeB.login('eko', '123');
      expect(loginB.ok, isTrue);
      expect(storeB.currentUser?.avatarType, equals('custom'));
      expect(storeB.currentUser?.avatarBase64, equals(b64));
    },
  );

  test(
    'Ganti tanggal & tarik minggu kemarin di semua 4 modul menjaga draf tanpa tabrakan & tersinkron',
    () async {
      final backend = _MockCloudBackend();
      backend.users['u_ani'] = AppUser(
        id: 'u_ani',
        username: 'ani',
        password: '123',
        displayName: 'Ani Pengawas',
      ).toJson();

      final dirA = createTempDeviceDir('dateSwitchA');
      final dirB = createTempDeviceDir('dateSwitchB');

      final storeA = await _initDeviceStore(
        docsDir: dirA,
        setActiveRoot: (d) => activeDocsDir = d,
        backend: backend,
      );
      addTearDown(() async => await storeA.logout());
      expect((await storeA.login('ani', '123')).ok, isTrue);

      final week1Monday = DateTime(2026, 11, 23);
      final week2Monday = DateTime(2026, 11, 30);

      // 1. Revitalisasi: isi draf Minggu 1 (tanpa Kirim Admin), pindah ke Minggu 2, lalu tarik tgl kembali ke Rabu M1
      storeA.switchProjectWeek(1, week1Monday);
      storeA.project.days[0].acts.add(Activity(text: 'Pekerjaan Pondasi M1'));
      await storeA.setPhoto(
          _findSlot(storeA, 'H1_01'), _makeSolidJpg(230, 30, 30));

      storeA.switchProjectToDate(week2Monday);
      expect(storeA.project.minggu, equals(2));
      expect(storeA.project.days[0].acts, isEmpty);
      expect(File('${storeA.mainPhotoDir.path}/H1_01.jpg').existsSync(), isFalse);
      storeA.project.days[0].acts.add(Activity(text: 'Pekerjaan Dinding M2'));
      await storeA.setPhoto(
          _findSlot(storeA, 'H1_02'), _makeSolidJpg(20, 210, 230));

      // Tarik tanggal hari Rabu minggu kemarin (25 Nov 2026) -> otomatis balik ke Minggu 1 & foto/teks ada!
      storeA.switchProjectToDate(DateTime(2026, 11, 25));
      expect(storeA.project.minggu, equals(1));
      expect(storeA.project.days[0].acts.first.text,
          equals('Pekerjaan Pondasi M1'));
      expect(_sampleCenterRgb(File('${storeA.mainPhotoDir.path}/H1_01.jpg')).r,
          greaterThan(190));
      expect(File('${storeA.mainPhotoDir.path}/H1_02.jpg').existsSync(), isFalse);

      // Kembalikan ke Minggu 2 untuk verifikasi tidak tabrakan
      storeA.switchProjectToDate(week2Monday);
      expect(storeA.project.days[0].acts.first.text,
          equals('Pekerjaan Dinding M2'));
      expect(_sampleCenterRgb(File('${storeA.mainPhotoDir.path}/H1_02.jpg')).b,
          greaterThan(180));

      // 2. Rehabilitasi: isi Minggu 1 + progres 0%, pindah ke Minggu 2, tarik kembali ke Minggu 1
      storeA.switchRehabWeek(1, week1Monday);
      storeA.rehabProject.days[0].activities.add('Bongkar Atap M1');
      await storeA.saveSlotPhotoToDir(
          storeA.rehabPhotoDir, 'rehab_H1_1', _makeSolidJpg(235, 110, 20), 1.5);
      await storeA.saveSlotPhotoToDir(
          storeA.rehabPhotoDir, 'rehab_0pct_1', _makeSolidJpg(30, 30, 235), 1.5);

      storeA.switchRehabToDate(week2Monday);
      expect(storeA.rehabProject.minggu, equals(2));
      expect(storeA.rehabProject.days[0].activities, isEmpty);
      expect(
          File('${storeA.rehabPhotoDir.path}/rehab_0pct_1.jpg').existsSync(),
          isTrue);
      storeA.rehabProject.days[1].activities.add('Pasang Rangka M2');
      await storeA.saveSlotPhotoToDir(
          storeA.rehabPhotoDir, 'rehab_H2_1', _makeSolidJpg(30, 210, 110), 1.5);

      storeA.switchRehabToDate(DateTime(2026, 11, 26));
      expect(storeA.rehabProject.minggu, equals(1));
      expect(storeA.rehabProject.days[0].activities.first,
          equals('Bongkar Atap M1'));
      expect(
          _sampleCenterRgb(File('${storeA.rehabPhotoDir.path}/rehab_H1_1.jpg'))
              .r,
          greaterThan(190));
      expect(
          File('${storeA.rehabPhotoDir.path}/rehab_H2_1.jpg').existsSync(),
          isFalse);
      storeA.switchRehabToDate(week2Monday);

      // 3. Dokumentasi Harian: tgl 28 Nov vs 4 Des
      final tgl28 = DateTime(2026, 11, 28);
      final tgl04 = DateTime(2026, 12, 4);
      storeA.switchDailyDocDate(tgl28);
      storeA.dailyDocProject.pages.first.sectionTitle = 'Dokumentasi 28 Nov';
      await storeA.saveSlotPhotoToDir(storeA.dailyDocPhotoDir, 'daily_p1_s1',
          _makeSolidJpg(30, 220, 40), 4 / 3);
      storeA.saveDailyDoc(immediate: true);

      storeA.switchDailyDocDate(tgl04);
      expect(File('${storeA.dailyDocPhotoDir.path}/daily_p1_s1.jpg').existsSync(),
          isFalse);
      storeA.dailyDocProject.pages.first.sectionTitle = 'Dokumentasi 4 Des';
      await storeA.saveSlotPhotoToDir(storeA.dailyDocPhotoDir, 'daily_p1_s2',
          _makeSolidJpg(25, 65, 240), 4 / 3);
      storeA.saveDailyDoc(immediate: true);

      storeA.switchDailyDocDate(tgl28);
      expect(storeA.dailyDocProject.pages.first.sectionTitle,
          equals('Dokumentasi 28 Nov'));
      expect(
          _sampleCenterRgb(
                  File('${storeA.dailyDocPhotoDir.path}/daily_p1_s1.jpg'))
              .g,
          greaterThan(180));
      expect(File('${storeA.dailyDocPhotoDir.path}/daily_p1_s2.jpg').existsSync(),
          isFalse);
      storeA.switchDailyDocDate(tgl04);

      // 4. Progress 0 50 100: tgl 28 Nov vs 4 Des
      storeA.switchProgress050100Date(tgl28);
      storeA.progress050100Project.lokasi = 'Lokasi 28 Nov';
      await storeA.saveSlotPhotoToDir(storeA.progress050100PhotoDir,
          'p050100_p1_t1_c1', _makeSolidJpg(240, 200, 20), 4 / 3);
      storeA.saveProgress050100(immediate: true);

      storeA.switchProgress050100Date(tgl04);
      expect(
          File('${storeA.progress050100PhotoDir.path}/p050100_p1_t1_c1.jpg')
              .existsSync(),
          isFalse);
      storeA.progress050100Project.lokasi = 'Lokasi 4 Des';
      await storeA.saveSlotPhotoToDir(storeA.progress050100PhotoDir,
          'p050100_p1_t1_c2', _makeSolidJpg(200, 40, 220), 4 / 3);
      storeA.saveProgress050100(immediate: true);

      // Push workspace ke cloud (belum pernah tekan Kirim Admin) lalu cek di HP B
      await storeA.syncWorkspaceToCloud(
          requireSuccess: true, waitForPhotoUploads: true);

      final storeB = await _initDeviceStore(
        docsDir: dirB,
        setActiveRoot: (d) => activeDocsDir = d,
        backend: backend,
      );
      addTearDown(() async => await storeB.logout());
      expect((await storeB.login('ani', '123')).ok, isTrue);
      await storeB.syncUserWorkspaceFromCloud(
        storeB.currentUser!,
        waitForDownloads: true,
      );

      // Di HP B: tarik ke 28 Nov di Dok Harian & 0 50 100 -> foto & teks tgl 28 Nov tersedia!
      storeB.switchDailyDocDate(tgl28);
      expect(storeB.dailyDocProject.pages.first.sectionTitle,
          equals('Dokumentasi 28 Nov'));
      expect(
          _sampleCenterRgb(
                  File('${storeB.dailyDocPhotoDir.path}/daily_p1_s1.jpg'))
              .g,
          greaterThan(180));

      storeB.switchProgress050100Date(tgl28);
      expect(storeB.progress050100Project.lokasi, equals('Lokasi 28 Nov'));
      expect(
          _sampleCenterRgb(File(
                  '${storeB.progress050100PhotoDir.path}/p050100_p1_t1_c1.jpg'))
              .r,
          greaterThan(190));

      // Di HP B: tarik ke M1 (25 Nov) Revitalisasi -> teks & foto M1 tersedia!
      storeB.switchProjectToDate(DateTime(2026, 11, 25));
      expect(storeB.project.days[0].acts.first.text,
          equals('Pekerjaan Pondasi M1'));
      expect(_sampleCenterRgb(File('${storeB.mainPhotoDir.path}/H1_01.jpg')).r,
          greaterThan(190));
    },
  );

  test(
    'Pulihkan Data satu tanggal/hari tidak menghapus draf tanggal atau hari lain',
    () async {
      final backend = _MockCloudBackend();
      backend.users['u_rudi'] = AppUser(
        id: 'u_rudi',
        username: 'rudi',
        password: '123',
        displayName: 'Rudi Pelaksana',
      ).toJson();

      final dirCloudMaker = createTempDeviceDir('restoreMaker');
      final dirUser = createTempDeviceDir('restoreUser');

      // Buat 2 kiriman cloud: Revit M1 Senin (H1_01 merah) dan Dok Harian 28 Nov (daily hijau)
      final maker = await _initDeviceStore(
        docsDir: dirCloudMaker,
        setActiveRoot: (d) => activeDocsDir = d,
        backend: backend,
      );
      addTearDown(() async => await maker.logout());
      expect((await maker.login('rudi', '123')).ok, isTrue);

      final week1Monday = DateTime(2026, 11, 23);
      final week2Monday = DateTime(2026, 11, 30);

      maker.switchProjectWeek(1, week1Monday);
      maker.project.days[0].acts.add(Activity(text: 'Senin Dari Cloud M1'));
      await maker.setPhoto(
          _findSlot(maker, 'H1_01'), _makeSolidJpg(235, 25, 25));
      final subSeninM1 = await maker.pushActiveProgramToCloud(
        programType: 'revitalisasi',
        singleDayIndex: 0,
        includeDocuments: false,
      );
      expect(subSeninM1.ok, isTrue);

      // Kirim juga Senin Minggu 2 (untuk uji restore 1 hari di minggu yg sama!)
      maker.switchProjectWeek(2, week2Monday);
      maker.project.days[0].acts.add(Activity(text: 'Senin Dari Cloud M2'));
      await maker.setPhoto(
          _findSlot(maker, 'H1_02'), _makeSolidJpg(240, 100, 20));
      final subSeninM2 = await maker.pushActiveProgramToCloud(
        programType: 'revitalisasi',
        singleDayIndex: 0,
        includeDocuments: false,
      );
      expect(subSeninM2.ok, isTrue);

      // Kirim Dok Harian 28 Nov
      maker.switchDailyDocDate(DateTime(2026, 11, 28));
      maker.dailyDocProject.pages.first.sectionTitle = 'Dok Cloud 28 Nov';
      await maker.saveSlotPhotoToDir(maker.dailyDocPhotoDir, 'daily_p1_s1',
          _makeSolidJpg(20, 220, 35), 4 / 3);
      final subDaily28 = await maker.pushActiveProgramToCloud(
        programType: 'dok_harian',
        includeDocuments: false,
      );
      expect(subDaily28.ok, isTrue);

      // Sekarang User di HP kerja aktif (dirUser) memiliki draf LOKAL yang BELUM dikirim:
      // - Revit Minggu 2 Selasa: "Draf Selasa Lokal" + H2_01 biru
      // - Dok Harian 4 Des: "Dok Lokal 4 Des" + daily_p1_s2 kuning
      final storeU = await _initDeviceStore(
        docsDir: dirUser,
        setActiveRoot: (d) => activeDocsDir = d,
        backend: backend,
      );
      addTearDown(() async => await storeU.logout());
      // Simulasikan state lokal sebelum tarik cloud penuh:
      await storeU.switchUserWorkspace(AppUser(
        id: 'u_rudi',
        username: 'rudi',
        password: '123',
        displayName: 'Rudi Pelaksana',
      ));
      storeU.switchProjectWeek(2, week2Monday);
      storeU.project.days[1].acts.add(Activity(text: 'Draf Selasa Lokal'));
      await storeU.setPhoto(
          _findSlot(storeU, 'H2_01'), _makeSolidJpg(20, 50, 240));

      storeU.switchDailyDocDate(DateTime(2026, 12, 4));
      storeU.dailyDocProject.pages.first.sectionTitle = 'Dok Lokal 4 Des';
      await storeU.saveSlotPhotoToDir(storeU.dailyDocPhotoDir, 'daily_p1_s2',
          _makeSolidJpg(240, 210, 20), 4 / 3);

      // 1. User klik "Pulihkan Data" HANYA untuk Senin Minggu 2 (hari ke-1 di minggu yang sama):
      final resSameWeek =
          await storeU.restoreSubmissionToLocal(subSeninM2.data!);
      expect(resSameWeek.ok, isTrue);
      // Senin terpulihkan, Selasa lokal & fotonya HARUS tetap ada!
      expect(storeU.project.days[0].acts.first.text,
          equals('Senin Dari Cloud M2'));
      expect(
          storeU.project.days[1].acts.first.text, equals('Draf Selasa Lokal'));
      expect(_sampleCenterRgb(File('${storeU.mainPhotoDir.path}/H2_01.jpg')).b,
          greaterThan(190));
      expect(_sampleCenterRgb(File('${storeU.mainPhotoDir.path}/H1_02.jpg')).r,
          greaterThan(190));

      // 2. User klik "Pulihkan Data" untuk Senin Minggu 1 (minggu berbeda):
      final resOtherWeek =
          await storeU.restoreSubmissionToLocal(subSeninM1.data!);
      expect(resOtherWeek.ok, isTrue);
      expect(storeU.project.minggu, equals(1));
      expect(_sampleCenterRgb(File('${storeU.mainPhotoDir.path}/H1_01.jpg')).r,
          greaterThan(190));
      // Tarik kembali ke Minggu 2 -> Draf Selasa Lokal + H2_01 biru TIDAK BOLEH HILANG!
      storeU.switchProjectToDate(week2Monday);
      expect(storeU.project.minggu, equals(2));
      expect(
          storeU.project.days[1].acts.first.text, equals('Draf Selasa Lokal'));
      expect(_sampleCenterRgb(File('${storeU.mainPhotoDir.path}/H2_01.jpg')).b,
          greaterThan(190));

      // 3. User klik "Pulihkan Data" untuk Dok Harian 28 Nov -> Dok Lokal 4 Des TIDAK BOLEH HILANG!
      final resDaily28 =
          await storeU.restoreSubmissionToLocal(subDaily28.data!);
      expect(resDaily28.ok, isTrue);
      expect(storeU.dailyDocProject.pages.first.sectionTitle,
          equals('Dok Cloud 28 Nov'));
      expect(
          _sampleCenterRgb(
                  File('${storeU.dailyDocPhotoDir.path}/daily_p1_s1.jpg'))
              .g,
          greaterThan(180));

      storeU.switchDailyDocDate(DateTime(2026, 12, 4));
      expect(storeU.dailyDocProject.pages.first.sectionTitle,
          equals('Dok Lokal 4 Des'));
      expect(
          _sampleCenterRgb(
                  File('${storeU.dailyDocPhotoDir.path}/daily_p1_s2.jpg'))
              .r,
          greaterThan(190));
    },
  );

  test(
    'Normalisasi mulai ke Senin & parsing dayIndex menjaga Jumat tetap Jumat',
    () {
      // Simulasi ISO UTC dari server: 30 Nov 2026 00:00 WIB -> 29 Nov 17:00Z
      final parsedFromUtc = parseProjectMondayMulai('2026-11-29T17:00:00.000Z');
      expect(parsedFromUtc.weekday, equals(DateTime.monday));
      expect(parsedFromUtc.day, equals(30));

      // Simulasi tanggal non-Senin (misal Jumat 4 Des) -> tetap dinormalkan ke Senin 30 Nov
      final proj = Project.fromJson({
        'school': 'SDN Uji',
        'npsn': '123',
        'kab': 'Mojokerto',
        'prov': 'Jatim',
        'ketua': 'A',
        'pengawas': 'B',
        'minggu': 1,
        'bulan': 1,
        'mulai': '2026-12-04T08:00:00.000',
        'toolsMaster': <String>[],
        'materialsMaster': <String>[],
      });
      expect(proj.mulai.weekday, equals(DateTime.monday));
      expect(proj.dateOf(4).weekday, equals(DateTime.friday));
      expect(proj.dateOf(5).weekday, equals(DateTime.saturday));

      final rehab = RehabProject.fromJson({'mulai': '2026-12-04T08:00:00.000'});
      expect(rehab.mulai.weekday, equals(DateTime.monday));
      expect(rehab.dateOf(4).weekday, equals(DateTime.friday));

      final s = Store();
      final weeklySub = CloudSubmission(
        id: 'u1_revit_M2_all',
        userId: 'u1',
        username: 'budi',
        displayName: 'Budi',
        programType: 'revitalisasi',
        programName: 'Revitalisasi',
        title: 'SDN Uji',
        weekNumber: 2,
        updatedAt: DateTime(2026, 12, 4),
        payloadJson: const {},
        dayLabels: const ['Minggu_2'],
        summary: 'Minggu ke-2',
      );
      expect(s.dayIndexFromSubmission(weeklySub), isNull);

      final jumatSub = CloudSubmission(
        id: 'u1_revit_M2_H5',
        userId: 'u1',
        username: 'budi',
        displayName: 'Budi',
        programType: 'revitalisasi',
        programName: 'Revitalisasi',
        title: 'SDN Uji',
        weekNumber: 2,
        updatedAt: DateTime(2026, 12, 4),
        payloadJson: const {},
        dayLabels: const ['Jumat, 4 Desember 2026'],
      );
      expect(s.dayIndexFromSubmission(jumatSub), equals(4));
    },
  );

  testWidgets(
    'Dialog Kirim di hari Jumat tidak berpindah ke Sabtu walau foto Jumat masih kosong',
    (tester) async {
      final backend = _MockCloudBackend();
      backend.users['u_jumat'] = AppUser(
        id: 'u_jumat',
        username: 'jumat',
        password: '123',
        displayName: 'Pelaksana Jumat',
      ).toJson();
      final dir = createTempDeviceDir('jumatDialog');
      late Store testStore;
      await tester.runAsync(() async {
        testStore = await _initDeviceStore(
          docsDir: dir,
          setActiveRoot: (d) => activeDocsDir = d,
          backend: backend,
        );
        expect((await testStore.login('jumat', '123')).ok, isTrue);

        // Pastikan hari Sabtu (H6_01) sudah berisi foto, sementara Jumat (H5) belum ada foto
        testStore.switchProjectWeek(1, DateTime(2026, 11, 30));
        await testStore.setPhoto(
            _findSlot(testStore, 'H6_01'), _makeSolidJpg(30, 140, 220));
      });

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Builder(
              builder: (ctx) => Center(
                child: ElevatedButton(
                  onPressed: () {
                    showSendReportToAdminDialog(
                      ctx,
                      store: testStore,
                      programType: 'revitalisasi',
                      initialDayIndex: 4, // Jumat
                    );
                  },
                  child: const Text('Buka Kirim'),
                ),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Buka Kirim'));
      await tester.pumpAndSettle();

      // Harus tetap menampilkan folder Jumat, TIDAK meloncat ke Sabtu!
      expect(find.textContaining('Folder Drive: Jumat'), findsOneWidget);
      expect(find.textContaining('Folder Drive: Sabtu'), findsNothing);

      await tester.tap(find.text('Batal'));
      await tester.pumpAndSettle();
      await tester.runAsync(() async => await testStore.logout());
    },
  );
}
