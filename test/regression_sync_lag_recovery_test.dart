import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:image/image.dart' as img;
import 'package:laporan_harian/config.dart';
import 'package:laporan_harian/daily_doc_models.dart';
import 'package:laporan_harian/firebase_service.dart';
import 'package:laporan_harian/google_sheets_service.dart';
import 'package:laporan_harian/models.dart';
import 'package:laporan_harian/progress_050100_models.dart';
import 'package:laporan_harian/rehab_models.dart';
import 'package:laporan_harian/store.dart';

Uint8List _solidJpg(int r, int g, int b) {
  final image = img.Image(width: 64, height: 48);
  img.fill(image, color: img.ColorRgb8(r, g, b));
  return Uint8List.fromList(img.encodeJpg(image, quality: 85));
}

Project _makeProject({
  required String school,
  String npsn = '123',
  int minggu = 1,
  required DateTime mulai,
  List<DayReport>? days,
}) {
  return Project(
    school: school,
    npsn: npsn,
    kab: 'Mojokerto',
    prov: 'Jawa Timur',
    ketua: 'Ketua',
    pengawas: 'Pengawas',
    minggu: minggu,
    bulan: ((minggu - 1) ~/ 4) + 1,
    mulai: mulai,
    toolsMaster: const [],
    materialsMaster: const [],
    days: days,
  );
}

class _FakeBackend {
  final Map<String, Map<String, dynamic>> users = {};
  final Map<String, Map<String, dynamic>> workspaces = {};
  final Map<String, Map<String, dynamic>> activeSessions = {};
  final Map<String, Map<String, Map<String, dynamic>>> deviceWorkspaces = {};
  final Map<String, Map<String, dynamic>> submissions = {};
  final Map<String, Uint8List> driveFiles = {};
  int _seq = 0;

  MockClient createClient() {
    return MockClient((request) async {
      final uri = request.url;
      if (uri.host == 'mock-db.firebaseio.com') {
        return _handleFirebase(request);
      }
      if (uri.host == 'script.google.com') {
        return _handleSheets(request);
      }
      return http.Response(jsonEncode({'ok': false}), 404);
    });
  }

  http.Response _json(Object? body, [int status = 200]) => http.Response(
        jsonEncode(body),
        status,
        headers: {'content-type': 'application/json; charset=utf-8'},
      );

  http.Response _handleFirebase(http.Request req) {
    final segs = req.url.pathSegments
        .map((s) => s.endsWith('.json') ? s.substring(0, s.length - 5) : s)
        .where((s) => s.isNotEmpty)
        .toList();
    if (segs.isEmpty) return _json(null);
    final root = segs[0];
    final id = segs.length > 1 ? segs[1] : null;
    if (root == 'users') {
      if (req.method == 'GET') return _json(id == null ? users : users[id]);
      if (req.method == 'PUT' && id != null) {
        users[id] = Map<String, dynamic>.from(jsonDecode(req.body) as Map);
        return _json(users[id]);
      }
    }
    if (root == 'workspaces' && id != null) {
      if (req.method == 'GET') return _json(workspaces[id]);
      if (req.method == 'PUT') {
        workspaces[id] = Map<String, dynamic>.from(jsonDecode(req.body) as Map);
        return _json(workspaces[id]);
      }
      if (req.method == 'PATCH') {
        final cur = workspaces[id] ?? <String, dynamic>{};
        cur.addAll(Map<String, dynamic>.from(jsonDecode(req.body) as Map));
        workspaces[id] = cur;
        return _json(cur);
      }
    }
    if (root == 'workspace_sessions' && id != null) {
      if (req.method == 'GET') return _json(activeSessions[id]);
      if (req.method == 'PUT') {
        activeSessions[id] =
            Map<String, dynamic>.from(jsonDecode(req.body) as Map);
        return _json(activeSessions[id]);
      }
      if (req.method == 'DELETE') {
        activeSessions.remove(id);
        return _json(null);
      }
    }
    if (root == 'workspace_devices' && id != null) {
      final devId = segs.length > 2 ? segs[2] : null;
      if (req.method == 'GET') {
        if (devId != null) return _json(deviceWorkspaces[id]?[devId]);
        return _json(deviceWorkspaces[id]);
      }
      if (req.method == 'PUT' && devId != null) {
        final byUid = deviceWorkspaces.putIfAbsent(id, () => {});
        byUid[devId] = Map<String, dynamic>.from(jsonDecode(req.body) as Map);
        return _json(byUid[devId]);
      }
    }
    if (root == 'submissions') {
      if (req.method == 'GET') return _json(id == null ? submissions : submissions[id]);
      if (req.method == 'PUT' && id != null) {
        submissions[id] = Map<String, dynamic>.from(jsonDecode(req.body) as Map);
        return _json(submissions[id]);
      }
    }
    if (root == 'deleted_submissions') {
      return _json({});
    }
    return _json({});
  }

  http.Response _handleSheets(http.Request req) {
    if (req.method == 'GET') {
      final action = req.url.queryParameters['action'] ?? '';
      if (action == 'listUsers') {
        return _json({'ok': true, 'users': users.values.toList()});
      }
      if (action == 'listSubmissions') {
        return _json({'ok': true, 'submissions': submissions.values.toList()});
      }
      if (action == 'downloadPhoto') {
        final fid = req.url.queryParameters['fileId'] ?? '';
        final b = driveFiles[fid];
        if (b == null) return _json({'ok': false, 'error': 'not found'});
        return _json({'ok': true, 'base64': base64Encode(b)});
      }
    }
    if (req.method == 'POST') {
      final body = jsonDecode(req.body) as Map;
      final action = body['action'] ?? '';
      if (action == 'uploadPhoto') {
        final fid = 'drv_${++_seq}';
        driveFiles[fid] = base64Decode(body['base64'].toString());
        return _json({'ok': true, 'fileId': fid});
      }
    }
    return _json({'ok': true});
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const pathChannel = MethodChannel('plugins.flutter.io/path_provider');

  Future<Store> makeStore(
    Directory root,
    _FakeBackend backend, {
    bool loadCfg = true,
  }) async {
    final client = backend.createClient();
    final store = Store(
      sheetsService: GoogleSheetsService(client: client),
      firebaseService: FirebaseService(client: client),
    );
    if (loadCfg) {
      store.cfg = await AppConfig.load();
    }
    store.setDirectoryForTest(root);
    store.appsScriptUrl = 'https://script.google.com/macros/s/test-mock/exec';
    store.firebaseDbUrl = 'https://mock-db.firebaseio.com';
    return store;
  }

  setUp(() {
    HttpOverrides.global = null;
  });

  test('Upgrade APK tanpa workspace_sync_state tidak menimpa draf lokal yang belum terkirim',
      () async {
    final tempRoot = Directory.systemTemp.createTempSync('upgrade_preserve_');
    addTearDown(() => tempRoot.deleteSync(recursive: true));

    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(pathChannel, (call) async => tempRoot.path);

    final backend = _FakeBackend();
    final user = AppUser(
      id: 'usr-up-1',
      username: 'eka_up',
      password: '123',
      displayName: 'Eka',
      role: 'user',
    );
    backend.users[user.id] = user.toJson();

    final staleProj = _makeProject(
      school: 'SDN LAMA CLOUD',
      mulai: DateTime(2026, 11, 16),
      days: List.generate(7, (_) => DayReport()),
    );
    backend.workspaces[user.id] = {
      'userId': user.id,
      'username': user.username,
      'updatedByDeviceId': 'old_device',
      'updatedAt': DateTime.now().subtract(const Duration(days: 5)).toIso8601String(),
      'revitalisasi': staleProj.toJson(),
      'rehabilitasi': RehabProject().toJson(),
    };

    // Di HP user sebelum update APK, user sudah mengisi draf baru di disk TANPA workspace_sync_state.json
    final uDir = Directory('${tempRoot.path}/users/eka_up')
      ..createSync(recursive: true);
    Directory('${uDir.path}/photos').createSync(recursive: true);
    final unsentProj = _makeProject(
      school: 'SDN BARU BELUM KIRIM',
      npsn: '999',
      minggu: 4,
      mulai: DateTime(2026, 11, 30),
      days: List.generate(
        7,
        (i) => i == 3
            ? DayReport(acts: [Activity(text: 'Pemasangan Keramik Kamis')])
            : DayReport(),
      ),
    );
    File('${uDir.path}/project.json')
        .writeAsStringSync(jsonEncode(unsentProj.toJson()));
    File('${uDir.path}/photos/H4_01.jpg')
        .writeAsBytesSync(_solidJpg(200, 40, 40));

    File('${tempRoot.path}/auth_config.json').writeAsStringSync(jsonEncode({
      'appsScriptUrl': 'https://script.google.com/macros/s/test-mock/exec',
      'firebaseDbUrl': 'https://mock-db.firebaseio.com',
      'currentUser': user.toJson(),
      'localUsers': [user.toJson()],
      'currentDeviceId': 'dev_upgrade_1',
    }));

    final store = await makeStore(tempRoot, backend, loadCfg: false);
    await store.init();
    await Future.delayed(const Duration(milliseconds: 500));

    expect(store.project.school, 'SDN BARU BELUM KIRIM');
    expect(store.project.days[3].acts.first.text, 'Pemasangan Keramik Kamis');
    expect(File('${uDir.path}/photos/H4_01.jpg').existsSync(), isTrue);
    expect(backend.workspaces[user.id]?['revitalisasi']?['school'],
        'SDN BARU BELUM KIRIM');

    store.stopAutoCloudSync();
  });

  test('Login ke akun teman mengisolasi legacy lokal & memuat data + foto teman',
      () async {
    final tempRoot = Directory.systemTemp.createTempSync('friend_isolation_');
    addTearDown(() => tempRoot.deleteSync(recursive: true));

    final backend = _FakeBackend();
    final userA = AppUser(
      id: 'usr-a',
      username: 'pemilik_hp',
      password: '123',
      displayName: 'Pemilik HP',
      role: 'user',
    );
    final friendB = AppUser(
      id: 'usr-b',
      username: 'teman_b',
      password: '123',
      displayName: 'Teman B',
      role: 'user',
    );
    backend.users[userA.id] = userA.toJson();
    backend.users[friendB.id] = friendB.toJson();

    final friendProj = _makeProject(
      school: 'SDN TEMAN B',
      npsn: '222',
      minggu: 2,
      mulai: DateTime(2026, 11, 30),
      days: List.generate(
        7,
        (i) => i == 3
            ? DayReport(acts: [Activity(text: 'Kerja Kamis Teman B')])
            : DayReport(),
      ),
    );
    backend.workspaces[friendB.id] = {
      'userId': friendB.id,
      'username': friendB.username,
      'updatedByDeviceId': 'hp_teman',
      'updatedAt': DateTime.now().toIso8601String(),
      'revitalisasi': friendProj.toJson(),
      'rehabilitasi': RehabProject().toJson(),
      'photoThumbnails': {
        'H4_01': base64Encode(_solidJpg(20, 180, 40)),
      },
    };

    Directory('${tempRoot.path}/photos').createSync(recursive: true);
    File('${tempRoot.path}/photos/H1_01.jpg')
        .writeAsBytesSync(_solidJpg(10, 10, 200));
    File('${tempRoot.path}/project.json').writeAsStringSync(jsonEncode(
      _makeProject(
        school: 'SDN MILIK A LEGACY',
        npsn: '111',
        mulai: DateTime(2026, 11, 16),
      ).toJson(),
    ));

    final store = await makeStore(tempRoot, backend);
    final loginA = await store.login('pemilik_hp', '123');
    expect(loginA.ok, isTrue);
    expect(store.project.school, 'SDN MILIK A LEGACY');
    expect(File('${store.photoDir.path}/H1_01.jpg').existsSync(), isTrue);

    final loginB = await store.login('teman_b', '123');
    expect(loginB.ok, isTrue);
    expect(store.project.school, 'SDN TEMAN B');
    expect(store.project.days[3].acts.first.text, 'Kerja Kamis Teman B');
    expect(File('${store.photoDir.path}/H4_01.jpg').existsSync(), isTrue);
    expect(File('${store.photoDir.path}/H1_01.jpg').existsSync(), isFalse);

    store.stopAutoCloudSync();
  });

  test('Foto Kamis (H4) & DailyDoc tanggal lampau tidak bergeser ke Jumat saat disinkronkan',
      () async {
    final tempRoot = Directory.systemTemp.createTempSync('kamis_jumat_scope_');
    addTearDown(() => tempRoot.deleteSync(recursive: true));

    final backend = _FakeBackend();
    final user = AppUser(
      id: 'usr-kj',
      username: 'kamis_jumat',
      password: '123',
      displayName: 'KJ',
      role: 'user',
    );
    backend.users[user.id] = user.toJson();

    final wsWeek1 = _makeProject(
      school: 'SDN TEST',
      mulai: DateTime(2026, 11, 16),
    );
    backend.workspaces[user.id] = {
      'userId': user.id,
      'username': user.username,
      'updatedAt': '2026-11-20T10:00:00.000',
      'updatedByDeviceId': 'dev_other',
      'revitalisasi': wsWeek1.toJson(),
      'photoThumbnails': {
        'H4_01': base64Encode(_solidJpg(240, 200, 10)),
      },
    };
    backend.submissions['${user.id}_revit_M2_H5'] = CloudSubmission(
      id: '${user.id}_revit_M2_H5',
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      programType: 'revitalisasi',
      programName: 'Revitalisasi',
      title: 'SDN TEST',
      weekNumber: 2,
      updatedAt: DateTime(2026, 11, 27, 15, 0),
      payloadJson: _makeProject(
        school: 'SDN TEST',
        minggu: 2,
        mulai: DateTime(2026, 11, 23),
        days: List.generate(
          7,
          (i) => i == 4 ? DayReport(acts: [Activity(text: 'Jumat H5')]) : DayReport(),
        ),
      ).toJson()
        ..['photoThumbnails'] = {
          'H5_01': base64Encode(_solidJpg(10, 40, 220)),
        },
      dayLabels: ['Jumat, 27 November 2026'],
      summary: 'Hari: Jumat, 27 November 2026',
    ).toJson();

    final store = await makeStore(tempRoot, backend);
    await store.switchUserWorkspace(user);
    await store.syncUserWorkspaceFromCloud(user, waitForDownloads: false);

    expect(store.project.mulai, DateTime(2026, 11, 23));
    expect(File('${store.photoDir.path}/H5_01.jpg').existsSync(), isTrue);
    expect(File('${store.photoDir.path}/H4_01.jpg').existsSync(), isFalse);
    expect(
      File('${store.userDir.path}/weeks_revit/W_2026-11-16/photos/H4_01.jpg')
          .existsSync(),
      isTrue,
    );

    final inferredDaily = DailyDocProject.fromJson({
      'pekerjaan': 'Test',
      'photoMeta': {
        'daily_p1_s1': PhotoMeta(
          hasGps: true,
          time: DateTime(2026, 12, 3, 14, 0),
        ).toJson(),
      },
    });
    expect(inferredDaily.tanggal, DateTime(2026, 12, 3));

    final inferred050 = Progress050100Project.fromJson(
      {'pekerjaan': 'Test'},
      fallbackDate: DateTime(2026, 12, 3, 16, 0),
    );
    expect(inferred050.tanggal, DateTime(2026, 12, 3));
  });

  test('Cache periode tersimpan & pemulihan snapshot lokal (.bak / arsip) bekerja akurat',
      () async {
    final tempRoot = Directory.systemTemp.createTempSync('bak_recovery_');
    addTearDown(() => tempRoot.deleteSync(recursive: true));

    final backend = _FakeBackend();
    final store = await makeStore(tempRoot, backend);
    final user = AppUser(
      id: 'usr-bak',
      username: 'user_bak',
      password: '123',
      displayName: 'User Bak',
      role: 'user',
    );
    await store.switchUserWorkspace(user);

    store.project.mulai = DateTime(2026, 11, 16);
    store.project.minggu = 1;
    store.project.days[3].acts.add(Activity(text: 'Data Kamis M1'));
    await store.setPhoto(store.cfg.sheets[3].slots[0], _solidJpg(50, 90, 200));

    store.switchProjectWeek(2, DateTime(2026, 11, 23));
    expect(store.getSavedRevitWeeks().length, 2);

    final bakProj = _makeProject(
      school: 'SDN RECOVERED',
      npsn: '777',
      minggu: 3,
      mulai: DateTime(2026, 11, 30),
      days: List.generate(
        7,
        (i) => i == 0 ? DayReport(acts: [Activity(text: 'Dari .bak')]) : DayReport(),
      ),
    );
    File('${store.userDir.path}/project.pre_sync.bak.json')
        .writeAsStringSync(jsonEncode(bakProj.toJson()));

    final snaps = store.listRecoverableLocalSnapshots();
    expect(snaps.any((s) => s.title.contains('SDN RECOVERED')), isTrue);
    final targetSnap = snaps.firstWhere((s) => s.title.contains('SDN RECOVERED'));

    final r = await store.restoreLocalSnapshot(targetSnap.path, 'revitalisasi');
    expect(r.ok, isTrue);
    expect(store.project.school, 'SDN RECOVERED');
    expect(store.project.days[0].acts.first.text, 'Dari .bak');

    final archSnap = snaps.firstWhere((s) => s.title.contains('W_2026-11-16'));
    final rArch = await store.restoreLocalSnapshot(archSnap.path, 'revitalisasi');
    expect(rArch.ok, isTrue);
    expect(store.hasPhoto(store.cfg.sheets[3].slots[0]), isTrue);

    store.stopAutoCloudSync();
  });

  test(
      'Multi-device backup (workspace_devices), proteksi foto lokal vs HP lain kosong, & label origin perangkat',
      () async {
    final rootA = Directory.systemTemp.createTempSync('dev_a_');
    final rootB = Directory.systemTemp.createTempSync('dev_b_');
    addTearDown(() {
      try { rootA.deleteSync(recursive: true); } catch (_) {}
      try { rootB.deleteSync(recursive: true); } catch (_) {}
    });

    final backend = _FakeBackend();
    final daniel = AppUser(
      id: 'usr-daniel-t',
      username: 'daniel',
      password: '123',
      displayName: 'Daniel',
      role: 'user',
    );
    backend.users[daniel.id] = daniel.toJson();

    // Simulasikan HP A (Daniel asli) mengisi SDN BAKALAN 34 foto & push
    File('${rootA.path}/auth_config.json').writeAsStringSync(jsonEncode({
      'appsScriptUrl': 'https://script.google.com/macros/s/test-mock/exec',
      'firebaseDbUrl': 'https://mock-db.firebaseio.com',
      'currentDeviceId': 'dev_hp_daniel_111111',
      'currentDeviceName': 'Xiaomi Redmi Note 12',
    }));
    final storeA = await makeStore(rootA, backend, loadCfg: false);
    await storeA.init();
    await storeA.switchUserWorkspace(daniel);
    storeA.project = _makeProject(
      school: 'SDN BAKALAN',
      minggu: 1,
      mulai: DateTime(2026, 11, 23),
    );
    final slotH6 =
        storeA.cfg.sheets[5].slots.firstWhere((s) => s.id == 'H6_01');
    await storeA.setPhoto(slotH6, _solidJpg(10, 140, 220));
    await storeA.syncWorkspaceToCloud(requireSuccess: true, waitForPhotoUploads: true);

    expect(backend.deviceWorkspaces[daniel.id]?.containsKey('dev_hp_daniel_111111'),
        isTrue);
    expect(
      backend.workspaces[daniel.id]?['updatedByDeviceName'],
      'Xiaomi Redmi Note 12',
    );

    // Simulasikan HP B (HP Admin/Teman dengan APK lama yg menimpa workspace utama TANPA foto)
    backend.workspaces[daniel.id] = {
      'userId': daniel.id,
      'username': 'daniel',
      'updatedByDeviceId': 'dev_hp_lain_546317',
      'updatedByDeviceName': 'Samsung Galaxy A54',
      'updatedAt': DateTime.now().add(const Duration(minutes: 5)).toIso8601String(),
      'revitalisasi': _makeProject(
        school: 'SDN BRAYUNG 2',
        minggu: 1,
        mulai: DateTime(2026, 11, 16),
      ).toJson(),
      'rehabilitasi': RehabProject().toJson(),
    };
    backend.deviceWorkspaces[daniel.id]!['dev_hp_lain_546317'] =
        Map<String, dynamic>.from(backend.workspaces[daniel.id]!);

    // HP A membuka aplikasi lagi: foto lokal SDN BAKALAN TIDAK boleh ketimpa SDN BRAYUNG 2 yg 0 foto
    await storeA.syncUserWorkspaceFromCloud(daniel, fromAutoSync: true);
    expect(storeA.project.school, 'SDN BAKALAN');
    expect(File('${storeA.photoDir.path}/H6_01.jpg').existsSync(), isTrue);

    // Di HP B, Pulihkan Data menampilkan kedua perangkat secara terpisah dan bisa memulihkan HP A
    File('${rootB.path}/auth_config.json').writeAsStringSync(jsonEncode({
      'appsScriptUrl': 'https://script.google.com/macros/s/test-mock/exec',
      'firebaseDbUrl': 'https://mock-db.firebaseio.com',
      'currentDeviceId': 'dev_hp_lain_546317',
      'currentDeviceName': 'Samsung Galaxy A54',
    }));
    final storeB = await makeStore(rootB, backend, loadCfg: false);
    await storeB.init();
    await storeB.switchUserWorkspace(daniel);

    final backups = await storeB.fetchCloudDeviceBackups(daniel);
    expect(backups.length, 2);
    final bakA = backups.firstWhere((b) => b.deviceId == 'dev_hp_daniel_111111');
    final bakB = backups.firstWhere((b) => b.deviceId == 'dev_hp_lain_546317');
    expect(bakA.isCurrentDevice, isFalse);
    expect(bakB.isCurrentDevice, isTrue);
    expect(bakA.school, 'SDN BAKALAN');
    expect(bakA.syncedPhotoCount, greaterThan(0));

    final restoreRes = await storeB.restoreCloudDeviceWorkspace(bakA.rawWorkspace);
    expect(restoreRes.ok, isTrue);
    expect(storeB.project.school, 'SDN BAKALAN');
    expect(File('${storeB.photoDir.path}/H6_01.jpg').existsSync(), isTrue);

    // Label origin CloudSubmission membedakan HP Ini vs HP Berbeda vs APK versi lama
    final subFromA = CloudSubmission(
      id: 'sub_a',
      userId: daniel.id,
      username: 'daniel',
      displayName: 'Daniel',
      programType: 'revitalisasi',
      programName: 'Revitalisasi',
      title: 'SDN BAKALAN',
      weekNumber: 1,
      updatedAt: DateTime.now(),
      payloadJson: {
        'updatedByDeviceId': 'dev_hp_daniel_111111',
        'updatedByDeviceName': 'Xiaomi Redmi Note 12',
      },
    );
    final roundTrip = CloudSubmission.fromJson(subFromA.toJson());
    expect(roundTrip.deviceId, 'dev_hp_daniel_111111');
    expect(roundTrip.deviceName, 'Xiaomi Redmi Note 12');
    expect(
      CloudSubmission.formatDeviceOriginLabel(
        deviceName: roundTrip.deviceName,
        deviceId: roundTrip.deviceId,
        currentDeviceId: 'dev_hp_lain_546317',
      ),
      contains('HP Berbeda'),
    );
    expect(
      CloudSubmission.formatDeviceOriginLabel(
        deviceName: roundTrip.deviceName,
        deviceId: roundTrip.deviceId,
        currentDeviceId: 'dev_hp_daniel_111111',
      ),
      contains('HP Ini'),
    );
    expect(
      CloudSubmission.formatDeviceOriginLabel(),
      contains('APK versi lama'),
    );

    storeA.stopAutoCloudSync();
    storeB.stopAutoCloudSync();
  });

  test(
      'Single active session: login di HP B memutus HP A otomatis, re-login HP A mengambil alih kembali tanpa menimpa data',
      () async {
    final rootA = Directory.systemTemp.createTempSync('sess_a_');
    final rootB = Directory.systemTemp.createTempSync('sess_b_');
    var activeRoot = rootA;
    addTearDown(() {
      try {
        rootA.deleteSync(recursive: true);
      } catch (_) {}
      try {
        rootB.deleteSync(recursive: true);
      } catch (_) {}
    });

    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(pathChannel, (call) async => activeRoot.path);

    final backend = _FakeBackend();
    final daniel = AppUser(
      id: 'usr_daniel',
      username: 'daniel',
      password: '123',
      displayName: 'Daniel',
      role: 'user',
    );
    final admin = AppUser(
      id: 'usr_admin',
      username: 'admin',
      password: '123',
      displayName: 'Admin',
      role: 'admin',
    );
    backend.users[daniel.id] = daniel.toJson();
    backend.users[admin.id] = admin.toJson();

    File('${rootA.path}/auth_config.json').writeAsStringSync(jsonEncode({
      'appsScriptUrl': 'https://script.google.com/macros/s/test-mock/exec',
      'firebaseDbUrl': 'https://mock-db.firebaseio.com',
      'currentDeviceId': 'dev_hp_daniel_A',
      'currentDeviceName': 'Xiaomi Redmi Note 12',
    }));
    File('${rootB.path}/auth_config.json').writeAsStringSync(jsonEncode({
      'appsScriptUrl': 'https://script.google.com/macros/s/test-mock/exec',
      'firebaseDbUrl': 'https://mock-db.firebaseio.com',
      'currentDeviceId': 'dev_hp_rekan_B',
      'currentDeviceName': 'Samsung Galaxy A54',
    }));

    activeRoot = rootA;
    final storeA = await makeStore(rootA, backend, loadCfg: false);
    await storeA.init();
    addTearDown(storeA.stopAutoCloudSync);

    expect((await storeA.login('daniel', '123')).ok, isTrue);
    final tokA1 = storeA.currentSessionToken;
    expect(tokA1, isNotEmpty);
    expect(backend.activeSessions[daniel.id]?['sessionToken'], tokA1);

    // HP A memotret di hari Kamis (H4_01) lalu sinkron ke Cloud.
    final kamisSlot = storeA.cfg.sheets[3].slots.first;
    await storeA.setPhoto(kamisSlot, _solidJpg(240, 30, 30));
    await storeA.syncWorkspaceToCloud(
        requireSuccess: true, waitForPhotoUploads: true);

    // HP B login akun Daniel -> menarik foto A dan mengklaim sesi aktif Cloud.
    activeRoot = rootB;
    final storeB = await makeStore(rootB, backend, loadCfg: false);
    await storeB.init();
    addTearDown(storeB.stopAutoCloudSync);

    expect((await storeB.login('daniel', '123')).ok, isTrue);
    final tokB1 = storeB.currentSessionToken;
    expect(tokB1, isNot(equals(tokA1)));
    expect(backend.activeSessions[daniel.id]?['sessionToken'], tokB1);
    expect(File('${storeB.photoDir.path}/${kamisSlot.id}.jpg').existsSync(),
        isTrue);

    // HP B mengambil foto baru & mengubah sekolah lalu sinkron ke Cloud.
    storeB.project.school = 'SDN UPDATE HP B';
    final jumatSlot = storeB.cfg.sheets[4].slots.first;
    await storeB.setPhoto(jumatSlot, _solidJpg(20, 220, 40));
    await storeB.syncWorkspaceToCloud(
        requireSuccess: true, waitForPhotoUploads: true);

    // HP A mencoba sync atau membuka kembali app: harus otomatis terputus
    // & dilarang menimpa data HP B di Cloud, sementara file lokal HP A tetap aman di disk.
    activeRoot = rootA;
    storeA.project.school = 'DRAF OFFLINE HP A';
    await storeA.syncWorkspaceToCloud();
    expect(storeA.currentUser, isNull);
    expect(storeA.pendingSessionKickedMessage, contains('Samsung Galaxy A54'));
    expect(
      (backend.workspaces[daniel.id]?['revitalisasi'] as Map)['school'],
      'SDN UPDATE HP B',
    );
    expect(File('${rootA.path}/users/daniel/photos/${kamisSlot.id}.jpg').existsSync(),
        isTrue);

    // HP A login ulang untuk menyambungkan akunnya kembali -> data HP B tertarik ke A,
    // lalu HP B otomatis terputus saat mengecek sesi!
    expect((await storeA.login('daniel', '123')).ok, isTrue);
    expect(storeA.currentSessionToken, isNot(equals(tokB1)));
    expect(storeA.project.school, 'SDN UPDATE HP B');
    expect(File('${storeA.photoDir.path}/${jumatSlot.id}.jpg').existsSync(),
        isTrue);

    activeRoot = rootB;
    expect(await storeB.checkActiveSessionNow(), isFalse);
    expect(storeB.currentUser, isNull);
    final msgB = storeB.consumeSessionKickedMessage();
    expect(msgB, contains('Xiaomi Redmi Note 12'));
    expect(storeB.consumeSessionKickedMessage(), isNull);

    // Pastikan Admin tidak saling memutus ketika dipakai di dua perangkat.
    activeRoot = rootA;
    expect((await storeA.login('admin', '123')).ok, isTrue);
    activeRoot = rootB;
    expect((await storeB.login('admin', '123')).ok, isTrue);
    activeRoot = rootA;
    expect(await storeA.checkActiveSessionNow(), isTrue);
    expect(storeA.currentUser?.username, 'admin');
  });

  test(
      'Foto >36 inline dan pembaruan foto dari HP pengirim tetap menimpa cache lama di HP penerima saat login',
      () async {
    final rootA = Directory.systemTemp.createTempSync('photo40_a_');
    final rootB = Directory.systemTemp.createTempSync('photo40_b_');
    var activeRoot = rootA;
    addTearDown(() {
      try {
        rootA.deleteSync(recursive: true);
      } catch (_) {}
      try {
        rootB.deleteSync(recursive: true);
      } catch (_) {}
    });

    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(pathChannel, (call) async => activeRoot.path);

    final backend = _FakeBackend();
    final budi = AppUser(
      id: 'usr_budi40',
      username: 'budi40',
      password: '123',
      displayName: 'Budi 40',
      role: 'user',
    );
    backend.users[budi.id] = budi.toJson();

    // Nonaktifkan Apps Script Drive di pengujian ini agar menguji payload inline Firebase sepenuhnya (>36 foto).
    final cfgBaseA = {
      'firebaseDbUrl': 'https://mock-db.firebaseio.com',
      'appsScriptUrl': '',
      'currentDeviceId': 'dev_40_A',
      'currentDeviceName': 'HP Budi A',
    };
    final cfgBaseB = {
      'firebaseDbUrl': 'https://mock-db.firebaseio.com',
      'appsScriptUrl': '',
      'currentDeviceId': 'dev_40_B',
      'currentDeviceName': 'HP Budi B',
    };
    File('${rootA.path}/auth_config.json').writeAsStringSync(jsonEncode(cfgBaseA));
    File('${rootB.path}/auth_config.json').writeAsStringSync(jsonEncode(cfgBaseB));

    // HP B pernah membuka akun budi40 sebelumnya dengan cache foto lama berwarna merah.
    activeRoot = rootB;
    final storeB = await makeStore(rootB, backend, loadCfg: false);
    await storeB.init();
    addTearDown(storeB.stopAutoCloudSync);
    storeB.appsScriptUrl = '';
    await storeB.switchUserWorkspace(budi);
    final targetSlot = storeB.cfg.sheets[3].slots.first;
    await storeB.setPhoto(targetSlot, _solidJpg(240, 10, 10));
    storeB.flushPendingSaves();
    await storeB.logout();

    // HP A (lebih baru) mengambil 42 foto (warna hijau cerah pada targetSlot) & sync tanpa Drive.
    await Future<void>.delayed(const Duration(milliseconds: 20));
    activeRoot = rootA;
    final storeA = await makeStore(rootA, backend, loadCfg: false);
    await storeA.init();
    addTearDown(storeA.stopAutoCloudSync);
    storeA.appsScriptUrl = '';
    expect((await storeA.login('budi40', '123')).ok, isTrue);

    final allSlots = [
      ...storeA.cfg.sheets[0].slots,
      ...storeA.cfg.sheets[3].slots,
    ].take(42).toList();
    expect(allSlots.length, 42);
    for (final s in allSlots) {
      final jpg = s.id == targetSlot.id
          ? _solidJpg(20, 235, 30)
          : _solidJpg(40, 120, 220);
      await storeA.saveSlotPhotoToDir(storeA.photoDir, s.id, jpg, s.aspect);
      storeA.project.photoMeta[s.id] =
          PhotoMeta(hasGps: false, time: DateTime(2026, 12, 3, 10));
    }
    storeA.save();
    await storeA.syncWorkspaceToCloud(
        requireSuccess: true, triggerDriveUpload: false);

    final thumbs = Map<String, dynamic>.from(
        backend.workspaces[budi.id]!['photoThumbnails'] as Map);
    expect(thumbs.length, 42);

    // HP B login lagi -> seluruh 42 foto masuk DAN targetSlot terganti menjadi warna hijau terbaru dari A!
    activeRoot = rootB;
    storeB.appsScriptUrl = '';
    expect((await storeB.login('budi40', '123')).ok, isTrue);
    final updatedFile = File('${storeB.photoDir.path}/${targetSlot.id}.jpg');
    expect(updatedFile.existsSync(), isTrue);
    final decoded = img.decodeImage(updatedFile.readAsBytesSync())!;
    final px = decoded.getPixel(decoded.width ~/ 2, decoded.height ~/ 2);
    expect(px.g, greaterThan(180));
    expect(px.r, lessThan(80));
    for (final s in allSlots) {
      expect(File('${storeB.photoDir.path}/${s.id}.jpg').existsSync(), isTrue);
    }
  });

  test(
      'Kamis tetap Kamis setelah keluar dan buka kembali APK (Revitalisasi, DailyDoc tanpa tanggal eksplisit, dan 050100)',
      () async {
    final root = Directory.systemTemp.createTempSync('kamis_persist_');
    addTearDown(() {
      try {
        root.deleteSync(recursive: true);
      } catch (_) {}
    });
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(pathChannel, (call) async => root.path);

    final backend = _FakeBackend();
    final kamisUser = AppUser(
      id: 'usr_kamis',
      username: 'kamisuser',
      password: '123',
      displayName: 'Kamis User',
      role: 'user',
    );
    backend.users[kamisUser.id] = kamisUser.toJson();

    final kamisDate = DateTime(2026, 12, 3); // Kamis
    final seninWeek = DateTime(2026, 11, 30); // Senin minggu yg sama
    final userDir = Directory('${root.path}/users/kamisuser')
      ..createSync(recursive: true);
    Directory('${userDir.path}/daily_doc_photos').createSync(recursive: true);

    // Simulasikan file DailyDoc lama yang belum memiliki key 'tanggal', namun foto & metadata bertanggal Kamis.
    final ddLegacy = DailyDocProject(tanggal: kamisDate, pekerjaan: 'Pekerjaan Kamis');
    ddLegacy.photoMeta['daily_p1_s1'] =
        PhotoMeta(hasGps: true, time: DateTime(2026, 12, 3, 14, 30));
    final ddMap = ddLegacy.toJson()..remove('tanggal');
    File('${userDir.path}/daily_doc_project.json')
        .writeAsStringSync(jsonEncode(ddMap), flush: true);
    File('${userDir.path}/daily_doc_photos/daily_p1_s1.jpg')
        .writeAsBytesSync(_solidJpg(30, 180, 90), flush: true);

    final store1 = await makeStore(root, backend);
    await store1.switchUserWorkspace(kamisUser);
    addTearDown(store1.stopAutoCloudSync);

    // _loadUserWorkspaceData harus langsung mengunci tanggal Kamis ke disk agar reopen keesokan harinya tetap Kamis!
    expect(store1.dailyDocProject.tanggal.year, 2026);
    expect(store1.dailyDocProject.tanggal.month, 12);
    expect(store1.dailyDocProject.tanggal.day, 3);
    final persistedDd = jsonDecode(
        File('${userDir.path}/daily_doc_project.json').readAsStringSync()) as Map;
    expect(persistedDd['tanggal'], '2026-12-03');

    // Simpan foto Kamis di Revitalisasi H4_01 & 050100 bertanggal Kamis, lalu simulasikan keluar aplikasi.
    store1.project.mulai = seninWeek;
    final h4Slot = store1.cfg.sheets[3].slots.first; // H4 = Kamis
    await store1.setPhoto(h4Slot, _solidJpg(200, 160, 20));
    store1.progress050100Project = Progress050100Project(
      tanggal: kamisDate,
      pekerjaan: 'Progress Kamis',
    );
    store1.saveProgress050100(immediate: true);
    store1.onAppLifecycleChanged(isPaused: true);

    // Buka ulang APK di sesi baru -> semua data hari Kamis tetap di Kamis!
    final store2 = await makeStore(root, backend);
    await store2.switchUserWorkspace(kamisUser);
    addTearDown(store2.stopAutoCloudSync);

    expect(store2.project.dateOf(3), kamisDate); // index 3 = Kamis
    expect(store2.hasPhoto(h4Slot), isTrue);
    expect(store2.hasPhoto(store2.cfg.sheets[4].slots.first), isFalse); // Jumat tetap kosong
    expect(store2.dailyDocProject.tanggal.day, 3);
    expect(store2.progress050100Project.tanggal.day, 3);
  });
}
