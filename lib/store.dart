import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:isolate';
import 'dart:math' as math;
import 'dart:ui' as ui;
import 'package:archive/archive.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart' show FileImage, PaintingBinding;
import 'package:flutter/services.dart';
import 'package:gal/gal.dart';
import 'package:image/image.dart' as img;
import 'package:path_provider/path_provider.dart';
import 'config.dart';
import 'custom_report_filler.dart';
import 'daily_doc_models.dart';
import 'daily_doc_pdf_filler.dart';
import 'daily_doc_xlsx_filler.dart';
import 'firebase_service.dart';
import 'google_sheets_service.dart';
import 'gps_stamp.dart';
import 'image_scale.dart';
import 'models.dart';
import 'notification_service.dart';
import 'pdf_filler.dart';
import 'progress_050100_models.dart';
import 'progress_050100_pdf_filler.dart';
import 'progress_050100_xlsx_filler.dart';
import 'rehab_models.dart';
import 'rehab_pdf_filler.dart';
import 'rehab_xlsx_filler.dart';
import 'xlsx_filler.dart';

export 'image_scale.dart';

/// Hasil validasi file backup (.zip) sebelum menimpa data proyek.
class BackupPreview {
  const BackupPreview({
    required this.project,
    required this.photos,
    this.signatures = const {},
  });
  final Project project;
  final Map<String, List<int>> photos; // slotId -> bytes jpg
  final Map<String, List<int>> signatures; // nama file ttd -> bytes jpg
  int get photoCount => photos.length;
}

/// Koordinat pemangkasan ternormalisasi [0..1] terhadap ukuran gambar setelah orientasi EXIF.
class CropRect {
  const CropRect({
    required this.left,
    required this.top,
    required this.width,
    required this.height,
    this.isFit = false,
  });
  final double left;
  final double top;
  final double width;
  final double height;
  final bool isFit;
}

/// Data input untuk pembuatan watermark GPS pada foto kamera.
class WatermarkData {
  const WatermarkData({
    required this.lat,
    required this.lng,
    required this.accuracy,
    required this.time,
    required this.slotLabel,
    required this.schoolName,
    this.address = '',
    this.note = 'Captured by GPS Map Camera',
    this.rotation = 0,
    this.mapTileBytes,
    this.overlayPng,
  });
  final double lat;
  final double lng;
  final double accuracy;
  final DateTime time;
  final String slotLabel;
  final String schoolName;
  final String address;
  final String note;
  final int rotation;
  final Uint8List? mapTileBytes;
  final Uint8List? overlayPng;

  WatermarkData copyWith({
    int? rotation,
    Uint8List? mapTileBytes,
    Uint8List? overlayPng,
  }) =>
      WatermarkData(
        lat: lat,
        lng: lng,
        accuracy: accuracy,
        time: time,
        slotLabel: slotLabel,
        schoolName: schoolName,
        address: address,
        note: note,
        rotation: rotation ?? this.rotation,
        mapTileBytes: mapTileBytes ?? this.mapTileBytes,
        overlayPng: overlayPng ?? this.overlayPng,
      );
}

class _StoreSnapshot {
  const _StoreSnapshot({
    required this.mainProjectJson,
    required this.rehabJson,
    required this.customJson,
  });

  final String mainProjectJson;
  final String rehabJson;
  final String customJson;

  @override
  bool operator ==(Object other) =>
      other is _StoreSnapshot &&
      other.mainProjectJson == mainProjectJson &&
      other.rehabJson == rehabJson &&
      other.customJson == customJson;

  @override
  int get hashCode => Object.hash(mainProjectJson, rehabJson, customJson);
}

/// Penyimpanan lokal: project.json, rehab_project.json, custom_programs.json,
/// auth_config.json + folder photos/
class Store extends ChangeNotifier {
  Store({
    GoogleSheetsService? sheetsService,
    FirebaseService? firebaseService,
  })  : sheetsService = sheetsService ?? GoogleSheetsService(),
        firebaseService = firebaseService ?? FirebaseService();

  late final AppConfig cfg;
  Project? _project;
  Project get project {
    final p = _project;
    if (p == null) {
      throw StateError('Store.project accessed before workspace initialization');
    }
    return p;
  }

  set project(Project value) {
    _project = value;
  }

  RehabProject rehabProject = RehabProject();
  DailyDocProject dailyDocProject = DailyDocProject();
  Progress050100Project progress050100Project = Progress050100Project();
  List<CustomProgram> customPrograms = [];
  late Directory _dir;
  bool _hasDir = false;
  bool get hasDir => _hasDir;
  List<String> templateIssues = const [];

  // ---- Undo / Redo & Reset ke Setelan Awal ----
  static const int _maxHistory = 40;
  final List<_StoreSnapshot> _undoStack = [];
  final List<_StoreSnapshot> _redoStack = [];
  _StoreSnapshot? _currentSnapshot;
  DateTime _lastCheckpointAt = DateTime.fromMillisecondsSinceEpoch(0);
  String _standbyMainProjectJson = '';
  int historyRevision = 0;

  bool get canUndo => _undoStack.isNotEmpty;
  bool get canRedo => _redoStack.isNotEmpty;
  int get undoCount => _undoStack.length;
  int get redoCount => _redoStack.length;

  // ---- Auth, Google Spreadsheet & Firebase Cloud ----
  static const String kDefaultAppsScriptUrl =
      'https://script.google.com/macros/s/AKfycbxobV4IrNMS2xXqkkIUcpJnm4dmxJ76T-1AiEw2tu55DtZruVWzsrQoUiIxR-NcIVQZ/exec';
  static const String kDefaultFirebaseDbUrl =
      'https://siteenginner-default-rtdb.asia-southeast1.firebasedatabase.app';

  final GoogleSheetsService sheetsService;
  final FirebaseService firebaseService;
  String appsScriptUrl = kDefaultAppsScriptUrl;
  String firebaseDbUrl = kDefaultFirebaseDbUrl;
  String firebaseAuthToken = '';
  String lastUsername = '';
  AppUser? currentUser;
  CloudSubmission? activeEditingSubmission;
  List<AppUser> localUsers = [];
  List<CloudSubmission> cloudSubmissions = [];
  final Set<String> deletedSubmissionIds = <String>{};
  final Set<String> readSubmissionIds = <String>{};
  List<PendingSyncTask> pendingSyncQueue = [];
  Map<String, String> _photoFingerprints = {};
  final Map<String, ({int length, int modifiedMs, Uint8List bytes})>
      _workspaceThumbnailCache = {};
  final Map<String, List<({DateTime date, int week, int photoCount, bool isCurrent})>>
      _savedPeriodsCache = {};
  final Map<String, ({bool exists, int version})> _photoPresenceCache = {};
  String _photoPresenceCacheDir = '';
  String _legacyMigratedTo = '';
  String _lastCloudSyncNotice = '';
  String? _lastWorkspaceLoadedUserId;
  Timer? _cloudSyncTimer;
  DateTime? sessionExpiresAt;
  bool _isAutoSyncRunning = false;
  final Set<String> _knownSubmissionIds = <String>{};
  String _currentDeviceId = '';
  String _currentDeviceName = '';
  String _currentSessionToken = '';
  String? _sessionKickedMessage;
  Timer? _sessionHeartbeatTimer;
  DateTime? _lastWorkspaceSyncedAt;
  DateTime? _lastLocalWorkspaceEditAt;
  bool _hasLocalUserEdits = false;
  bool _hasSyncedCloudOnce = false;
  bool _isPushingWorkspace = false;
  bool _pendingWorkspacePush = false;
  bool _isUploadingWorkspacePhotos = false;
  bool _isCloudPhotoSyncing = false;
  int _cloudSyncTotalPhotos = 0;
  int _cloudSyncDonePhotos = 0;
  String _cloudSyncStatusMessage = '';
  Map<String, Map<String, dynamic>> _workspacePhotoManifest = {};
  final Map<String, String> _seededSampleFingerprints = {};

  bool get isCloudPhotoSyncing => _isCloudPhotoSyncing;
  int get cloudSyncTotalPhotos => _cloudSyncTotalPhotos;
  int get cloudSyncDonePhotos => _cloudSyncDonePhotos;
  String get cloudSyncStatusMessage => _cloudSyncStatusMessage;
  String get lastCloudSyncNotice => _lastCloudSyncNotice;
  String get currentDeviceId => _currentDeviceId;
  String get currentSessionToken => _currentSessionToken;
  String? get pendingSessionKickedMessage => _sessionKickedMessage;
  String? consumeSessionKickedMessage() {
    final msg = _sessionKickedMessage;
    if (msg != null) {
      _sessionKickedMessage = null;
      saveAuthConfig();
    }
    return msg;
  }

  String _generateSessionToken() {
    final dev = _currentDeviceId.isNotEmpty ? _currentDeviceId : 'dev';
    return 'sess_${DateTime.now().millisecondsSinceEpoch}_${dev}_${math.Random().nextInt(999999)}';
  }
  String get currentDeviceName => _currentDeviceName.trim().isNotEmpty
      ? _currentDeviceName.trim()
      : _fallbackDevicePlatformName();
  String get currentDeviceDisplayLabel =>
      CloudSubmission.formatDeviceOriginLabel(
        deviceName: currentDeviceName,
        deviceId: _currentDeviceId,
        currentDeviceId: _currentDeviceId,
      );

  static String _fallbackDevicePlatformName() {
    try {
      if (Platform.isAndroid) return 'Perangkat Android';
      if (Platform.isIOS) return 'Perangkat iOS';
      if (Platform.isWindows) {
        final host = Platform.localHostname.trim();
        return host.isNotEmpty ? 'Windows ($host)' : 'Windows PC';
      }
      if (Platform.isMacOS) return 'macOS';
      if (Platform.isLinux) return 'Linux';
    } catch (_) {}
    return 'Perangkat Ini';
  }

  Future<void> _resolveCurrentDeviceName() async {
    try {
      if (Platform.isAndroid) {
        const ch = MethodChannel('id.siteengineer/device_profile');
        final raw = await ch
            .invokeMethod<dynamic>('getProfile')
            .timeout(const Duration(milliseconds: 800));
        if (raw is Map) {
          final mfg = (raw['manufacturer']?.toString() ?? '').trim();
          final brand = (raw['brand']?.toString() ?? '').trim();
          final model = (raw['model']?.toString() ?? '').trim();
          final vendor = mfg.isNotEmpty ? mfg : brand;
          String combined = '';
          if (vendor.isNotEmpty && model.isNotEmpty) {
            combined = model.toLowerCase().startsWith(vendor.toLowerCase())
                ? model
                : '$vendor $model';
          } else {
            combined = model.isNotEmpty ? model : vendor;
          }
          if (combined.isNotEmpty && combined != _currentDeviceName) {
            _currentDeviceName = combined;
            saveAuthConfig();
          }
        }
      } else if (_currentDeviceName.trim().isEmpty) {
        final fallback = _fallbackDevicePlatformName();
        if (fallback.isNotEmpty) {
          _currentDeviceName = fallback;
        }
      }
    } catch (_) {}
  }

  void _invalidateSavedPeriodsCache([String? archiveFolder]) {
    if (archiveFolder == null) {
      _savedPeriodsCache.clear();
    } else {
      _savedPeriodsCache.removeWhere((k, _) => k.startsWith('$archiveFolder::'));
    }
  }

  void _invalidatePhotoCache([String? filePath]) {
    if (filePath == null) {
      _photoPresenceCache.clear();
    } else {
      _photoPresenceCache.remove(filePath);
    }
  }

  bool isSpreadsheetMerged = true;
  List<RoomTemplate> userRoomTemplates = [];
  Timer? _saveProjectDebounceTimer;
  Timer? _saveRehabDebounceTimer;
  Timer? _saveCustomDebounceTimer;
  Timer? _saveDailyDocDebounceTimer;
  Timer? _saveProgress050100DebounceTimer;
  Timer? _historySnapshotTimer;
  Timer? _cloudWorkspaceSyncTimer;
  String _cachedMainProjectJson = '';
  String _cachedRehabJson = '';
  String _cachedCustomJson = '';
  bool _mainDirty = true;
  bool _rehabDirty = true;
  bool _customDirty = true;

  Future<bool> _claimCurrentUserActiveSession(AppUser u) async {
    if (u.isAdminOrSuper || !isFirebaseConfigured) return true;
    if (_currentSessionToken.isEmpty) {
      _currentSessionToken = _generateSessionToken();
      saveAuthConfig();
    }
    final payload = <String, dynamic>{
      'sessionToken': _currentSessionToken,
      'deviceId': _currentDeviceId,
      'deviceName': currentDeviceName,
      'userId': u.id,
      'username': u.username,
      'claimedAt': DateTime.now().toIso8601String(),
    };
    final res = await firebaseService
        .claimActiveSession(
          firebaseDbUrl,
          u.id,
          payload,
          authToken: firebaseAuthToken,
        )
        .catchError((_) => const CloudResult<void>(ok: false));
    return res.ok;
  }

  Future<bool>? _inFlightSessionCheck;

  /// Cek apakah sesi perangkat ini masih merupakan sesi tunggal yang sah di Firebase.
  /// Jika perangkat lain sudah login ke akun yang sama, sesi ini otomatis diputus secara lokal.
  Future<bool> checkActiveSessionNow({bool claimIfMissing = true}) {
    final u = currentUser;
    if (u == null || u.isAdminOrSuper || !isFirebaseConfigured) {
      return Future.value(true);
    }
    final existing = _inFlightSessionCheck;
    if (existing != null) return existing;
    final fut = _checkActiveSessionImpl(claimIfMissing: claimIfMissing);
    _inFlightSessionCheck = fut;
    fut.whenComplete(() {
      if (identical(_inFlightSessionCheck, fut)) {
        _inFlightSessionCheck = null;
      }
    });
    return fut;
  }

  Future<bool> _checkActiveSessionImpl({required bool claimIfMissing}) async {
    final u = currentUser;
    if (u == null || u.isAdminOrSuper || !isFirebaseConfigured) {
      return true;
    }
    try {
      final res = await firebaseService
          .fetchActiveSession(
            firebaseDbUrl,
            u.id,
            authToken: firebaseAuthToken,
          )
          .catchError((_) => const CloudResult<Map<String, dynamic>>(ok: false));
      if (currentUser?.id != u.id) return false;
      if (!res.ok) return true;

      final remote = res.data;
      final cloudToken =
          (remote?['sessionToken']?.toString() ?? '').trim();
      final cloudDevId = (remote?['deviceId']?.toString() ?? '').trim();

      if (remote == null || cloudToken.isEmpty) {
        if (claimIfMissing) {
          await _claimCurrentUserActiveSession(u);
        }
        return true;
      }

      if (_currentSessionToken.isEmpty) {
        if (cloudDevId.isNotEmpty && cloudDevId == _currentDeviceId) {
          _currentSessionToken = cloudToken;
          saveAuthConfig();
          return true;
        }
        if (cloudDevId.isNotEmpty && cloudDevId != _currentDeviceId) {
          _handleSessionKickedByOtherDevice(u, remote);
          return false;
        }
        await _claimCurrentUserActiveSession(u);
        return true;
      }

      if (cloudToken != _currentSessionToken) {
        _handleSessionKickedByOtherDevice(u, remote);
        return false;
      }
      return true;
    } catch (_) {
      return true;
    }
  }

  void _handleSessionKickedByOtherDevice(
    AppUser kickedUser,
    Map<String, dynamic> remoteSession,
  ) {
    _cloudSyncTimer?.cancel();
    _cloudSyncTimer = null;
    _sessionHeartbeatTimer?.cancel();
    _sessionHeartbeatTimer = null;
    _cloudWorkspaceSyncTimer?.cancel();
    _saveProjectDebounceTimer?.cancel();
    _saveRehabDebounceTimer?.cancel();
    _saveCustomDebounceTimer?.cancel();
    _saveDailyDocDebounceTimer?.cancel();
    _saveProgress050100DebounceTimer?.cancel();
    _historySnapshotTimer?.cancel();
    _isAutoSyncRunning = false;
    _pendingWorkspacePush = false;
    _isCloudPhotoSyncing = false;
    _cloudSyncStatusMessage = '';

    // Amankan dulu semua draf & tanggal lokal ke disk HP ini, TANPA menimpa Cloud HP baru.
    flushPendingSaves();

    if (activeCustomRevitId != null) {
      activeCustomRevitId = null;
    }

    final otherDev = (remoteSession['deviceName']?.toString() ?? '').trim();
    final otherId = (remoteSession['deviceId']?.toString() ?? '').trim();
    final devLabel = otherDev.isNotEmpty
        ? otherDev
        : (otherId.isNotEmpty ? otherId : 'perangkat lain');
    _sessionKickedMessage =
        'Akun @${kickedUser.username} baru saja masuk dari $devLabel. '
        'Sesi di HP ini otomatis terputus agar data dan foto tidak saling bertabrakan.\n\n'
        'Login kembali jika ingin menyambungkan lagi akun ini ke HP ini (perangkat lain akan otomatis terputus).';

    currentUser = null;
    _lastWorkspaceLoadedUserId = null;
    _currentSessionToken = '';
    sessionExpiresAt = null;
    cloudSubmissions = [];
    saveAuthConfig();
    notifyListeners();
  }

  /// Dipanggil saat aplikasi masuk latar belakang / ditutup atau dibuka kembali ke layar depan.
  void onAppLifecycleChanged({required bool isPaused}) {
    if (isPaused) {
      flushPendingSaves();
      if (currentUser != null && isFirebaseConfigured) {
        unawaited(
          syncWorkspaceToCloud(triggerDriveUpload: true)
              .catchError((_) {}),
        );
      }
    } else if (currentUser != null && isFirebaseConfigured) {
      unawaited(() async {
        final stillValid = await checkActiveSessionNow();
        if (stillValid && currentUser != null) {
          unawaited(_performAutoCloudSync());
        }
      }());
    }
  }

  void startAutoCloudSync({bool runImmediately = true}) {
    _cloudSyncTimer?.cancel();
    _sessionHeartbeatTimer?.cancel();
    _knownSubmissionIds.clear();
    _knownSubmissionIds.addAll(cloudSubmissions.map((s) => s.id));

    if (runImmediately) {
      unawaited(_performAutoCloudSync());
    }

    // Heartbeat ringan tiap 6 detik untuk mendeteksi cepat jika akun diambil alih HP lain.
    if (currentUser != null && !currentUser!.isAdminOrSuper) {
      _sessionHeartbeatTimer =
          Timer.periodic(const Duration(seconds: 6), (_) {
        if (currentUser == null || currentUser!.isAdminOrSuper) {
          _sessionHeartbeatTimer?.cancel();
          _sessionHeartbeatTimer = null;
          return;
        }
        unawaited(checkActiveSessionNow());
      });
    }

    // Timer adaptif 35 detik + random jitter (0-8 detik) untuk kestabilan 10+ device beroperasi 24/7 tanpa membebani server/kuota
    void scheduleNextSync() {
      _cloudSyncTimer?.cancel();
      final jitterSec = math.Random().nextInt(9);
      _cloudSyncTimer = Timer(Duration(seconds: 35 + jitterSec), () async {
        await _performAutoCloudSync();
        scheduleNextSync();
      });
    }

    scheduleNextSync();
  }

  Future<void> _performAutoCloudSync() async {
    if (_isAutoSyncRunning || currentUser == null) return;
    if (!await checkActiveSessionNow()) return;
    if (currentUser == null) return;
    _isAutoSyncRunning = true;
    try {
      // 0. Otomatis kirim antrean laporan lokal ke Google Spreadsheet agar seluruh data ter-backup aman
      if (pendingSyncQueue.isNotEmpty &&
          sheetsService.isValidUrl(appsScriptUrl)) {
        await flushPendingSyncQueue()
            .catchError((_) => const CloudResult<int>(ok: false, data: 0));
      }

      // 1. Tarik pembaruan user (agar akun yang diedit di HP lain seketika masuk ke HP ini)
      await refreshUsersFromCloud()
          .catchError((_) => const CloudResult<List<AppUser>>(ok: false));

      // 2. Tarik laporan cloud & deteksi kiriman baru untuk notifikasi pop-up luar aplikasi
      final beforeIds = Set<String>.from(_knownSubmissionIds);
      final subRes = await fetchCloudSubmissions().catchError(
          (_) => const CloudResult<List<CloudSubmission>>(ok: false));

      if (subRes.ok && subRes.data != null) {
        final newReports = subRes.data!
            .where(
                (s) => !beforeIds.contains(s.id) && s.userId != currentUser?.id)
            .toList();

        for (final s in subRes.data!) {
          _knownSubmissionIds.add(s.id);
        }

        if (newReports.isNotEmpty) {
          // Jika role Admin / Superadmin: Munculkan heads-up banner pop-up melayang di atas layar HP
          if (currentUser?.isAdminOrSuper ?? false) {
            NotificationService.instance.showIncomingReportNotification(
              senderName: newReports.first.displayName.isNotEmpty
                  ? newReports.first.displayName
                  : newReports.first.username,
              projectName:
                  newReports.map((e) => e.programName).toSet().join(' & '),
              count: newReports.length,
            );
          } else {
            // Untuk Pelaksana Lapangan: Notifikasi update laporan masuk dari tim / admin
            NotificationService.instance.showCustomNotification(
              title: '📩 Update Data Laporan Diterima',
              body:
                  '${newReports.length} laporan baru diterima dari rekan tim (${newReports.first.programName}).',
            );
          }
        }
      }

      // 3. Deteksi apakah ada pembaruan workspace / foto dari device lain untuk akun yang sama
      if (currentUser != null && isFirebaseConfigured) {
        final wsRes = await firebaseService
            .fetchWorkspace(
              firebaseDbUrl,
              currentUser!.id,
              authToken: firebaseAuthToken,
            )
            .catchError(
                (_) => const CloudResult<Map<String, dynamic>>(ok: false));

        if (wsRes.ok && wsRes.data != null) {
          final ws = wsRes.data!;
          final wsUpdated = ws['updatedAt'] != null
              ? DateTime.tryParse(ws['updatedAt'].toString())
              : null;
          final updatedBy = ws['updatedByDeviceId']?.toString() ?? '';
          final isCloudRestore = updatedBy == 'restored_from_pdf_admin';
          final localEditAt = _lastLocalWorkspaceEditAt;
          final localHasRealData = _hasLocalUserEdits ||
              _hasAnyNonSeededWorkspacePhoto() ||
              project.photoMeta.isNotEmpty ||
              rehabProject.photoMeta.isNotEmpty ||
              project.days.any((d) =>
                  d.acts.isNotEmpty || d.workers.any((w) => w.count > 0));

          final cloudNewer = wsUpdated != null &&
              (_lastWorkspaceSyncedAt == null ||
                  wsUpdated.isAfter(_lastWorkspaceSyncedAt!)) &&
              updatedBy != _currentDeviceId &&
              updatedBy.isNotEmpty;
          final missingCloudPhotos = _hasMissingCloudPhotosInWorkspace(ws);
          final cloudEmptyVsLocalPhotos = updatedBy.isNotEmpty &&
              updatedBy != _currentDeviceId &&
              !isCloudRestore &&
              _countCloudWorkspacePhotos(ws) == 0 &&
              _hasAnyNonSeededWorkspacePhoto();
          final localNewer = !isCloudRestore &&
              (cloudEmptyVsLocalPhotos ||
                  (_hasLocalUserEdits &&
                      localHasRealData &&
                      (localEditAt == null ||
                          wsUpdated == null ||
                          localEditAt.isAfter(
                              wsUpdated.add(const Duration(seconds: 20))))));

          if ((cloudNewer || missingCloudPhotos || !_hasSyncedCloudOnce) &&
              (isCloudRestore || !localNewer)) {
            await syncUserWorkspaceFromCloud(
              currentUser!,
              waitForDownloads: false,
              fromAutoSync: true,
            );
            if (wsUpdated != null) _lastWorkspaceSyncedAt = wsUpdated;
          } else if (localNewer || _hasPendingWorkspaceUploads()) {
            await syncWorkspaceToCloud();
          }
        } else if (_hasLocalUserEdits ||
            _hasAnyNonSeededWorkspacePhoto() ||
            project.photoMeta.isNotEmpty ||
            rehabProject.photoMeta.isNotEmpty ||
            customPrograms.isNotEmpty ||
            project.days.any((d) => d.acts.isNotEmpty || d.workers.isNotEmpty)) {
          // Belum ada workspace di Cloud -> otomatis unggah workspace lokal ke Firebase & Drive!
          await syncWorkspaceToCloud();
        }
      }
    } catch (_) {
    } finally {
      _isAutoSyncRunning = false;
    }
  }

  void stopAutoCloudSync() {
    _cloudSyncTimer?.cancel();
    _cloudSyncTimer = null;
    _sessionHeartbeatTimer?.cancel();
    _sessionHeartbeatTimer = null;
    _isAutoSyncRunning = false;
  }

  bool get isFirebaseConfigured => FirebaseService.isValidDbUrl(firebaseDbUrl);
  bool get needsWorkspaceSyncForCurrentUser =>
      currentUser != null && _lastWorkspaceLoadedUserId != currentUser!.id;

  String? activeCustomRevitId;

  void setDirectoryForTest(Directory d) {
    _dir = d;
    _hasDir = true;
  }

  Directory get userDir {
    if (currentUser != null) {
      final uname = currentUser!.username.trim().toLowerCase();
      final id = currentUser!.id.trim().toLowerCase();
      final key = uname.isNotEmpty ? uname : (id.isNotEmpty ? id : 'user');
      final sanitized = key.replaceAll(RegExp(r'[^a-zA-Z0-9_\-]'), '_');
      final d = Directory('${_dir.path}/users/$sanitized');
      if (!d.existsSync()) d.createSync(recursive: true);
      return d;
    }
    return _dir;
  }

  Directory get rootDir => _dir;
  Directory get mainPhotoDir => Directory('${userDir.path}/photos');
  Directory get photoDir => activeCustomRevitId != null
      ? customPhotoDir(activeCustomRevitId!)
      : mainPhotoDir;
  Directory get rehabPhotoDir => Directory('${userDir.path}/rehab_photos');
  Directory get dailyDocPhotoDir => Directory('${userDir.path}/daily_doc_photos');
  Directory get progress050100PhotoDir => Directory('${userDir.path}/progress_050100_photos');
  Directory customPhotoDir(String programId) =>
      Directory('${userDir.path}/custom_photos/$programId');

  /// Mengambil daftar berkas foto aktif yang benar-benar terdaftar pada modul/program saat ini
  /// tanpa mengikutsertakan file sidecar (.hd_*), duplikat, maupun berkas orphan.
  List<File> activePhotoFilesForProgram({
    required String programType,
    int? singleDayIndex,
    bool isProgress0_50_100 = false,
    String? customProgramId,
  }) {
    final result = <File>[];
    if (!_hasDir) return result;
    final seenPaths = <String>{};

    void addIfValid(File f) {
      if (f.existsSync() &&
          !isHdSidecarName(f.path) &&
          !f.path.contains('.hd_') &&
          !f.path.contains('_thumb') &&
          f.lengthSync() > 0 &&
          seenPaths.add(f.path.toLowerCase())) {
        result.add(f);
      }
    }

    if (programType == 'dok_harian') {
      for (final p in dailyDocProject.pages) {
        for (final s in p.slots) {
          addIfValid(File('${dailyDocPhotoDir.path}/${s.slotId}.jpg'));
        }
      }
      return result;
    }

    if (programType == '0_50_100') {
      for (final p in progress050100Project.pages) {
        for (final t in p.titiks) {
          addIfValid(File('${progress050100PhotoDir.path}/${t.slotCol1}.jpg'));
          addIfValid(File('${progress050100PhotoDir.path}/${t.slotCol2}.jpg'));
          addIfValid(File('${progress050100PhotoDir.path}/${t.slotCol3}.jpg'));
        }
      }
      return result;
    }

    if (programType == 'rehabilitasi') {
      if (isProgress0_50_100) {
        if (rehabPhotoDir.existsSync()) {
          for (final f in rehabPhotoDir.listSync().whereType<File>()) {
            if (f.path.toLowerCase().endsWith('.jpg') && f.path.contains('pct_')) {
              addIfValid(f);
            }
          }
        }
        return result;
      }
      final days = singleDayIndex != null ? [singleDayIndex] : List.generate(7, (i) => i);
      final labelCount = rehabProject.photoLabels.length;
      for (final d in days) {
        for (var s = 1; s <= labelCount; s++) {
          addIfValid(File('${rehabPhotoDir.path}/rehab_H${d + 1}_$s.jpg'));
        }
      }
      return result;
    }

    if (programType == 'custom' && customProgramId != null) {
      final cpDir = customPhotoDir(customProgramId);
      if (cpDir.existsSync()) {
        for (final f in cpDir.listSync().whereType<File>()) {
          if (f.path.toLowerCase().endsWith('.jpg')) {
            addIfValid(f);
          }
        }
      }
      return result;
    }

    // Default: Revitalisasi
    final days = singleDayIndex != null ? [singleDayIndex] : List.generate(7, (i) => i);
    for (final d in days) {
      final slots = activeSlotsForSheet(d);
      for (final slot in slots) {
        if (hasPhoto(slot)) {
          final f = photoFile(slot);
          addIfValid(f);
        }
      }
    }

    return result;
  }

  bool hasPhotoAtPath(String path) => _fileExistsCached(path);

  int countRehabDayPhotos(int dayIdx, {Directory? overrideDir}) {
    if (!_hasDir) return 0;
    final dirPath = (overrideDir ?? rehabPhotoDir).path;
    final countSlots = rehabProject.photoLabels.length;
    int c = 0;
    for (var s = 0; s < countSlots; s++) {
      if (_fileExistsCached('$dirPath/rehab_H${dayIdx + 1}_${s + 1}.jpg')) {
        c++;
      }
    }
    return c;
  }

  int countAllDailyDocPhotos() {
    if (!_hasDir) return 0;
    var count = 0;
    final seen = <String>{};
    for (final p in dailyDocProject.pages) {
      for (final s in p.slots) {
        final path = '${dailyDocPhotoDir.path}/${s.slotId}.jpg';
        if (seen.add(path.toLowerCase()) && _fileExistsCached(path)) {
          count++;
        }
      }
    }
    return count;
  }

  int countAllProgress050100Photos() {
    if (!_hasDir) return 0;
    var count = 0;
    final seen = <String>{};
    for (final p in progress050100Project.pages) {
      for (final t in p.titiks) {
        for (final sid in [t.slotCol1, t.slotCol2, t.slotCol3]) {
          final path = '${progress050100PhotoDir.path}/$sid.jpg';
          if (seen.add(path.toLowerCase()) && _fileExistsCached(path)) {
            count++;
          }
        }
      }
    }
    return count;
  }

  @visibleForTesting
  bool restoreLegacyRevitalisasiRooms() {
    final hasLegacyOmahRoom =
        project.rooms.any((room) => _isLegacyOmahRoom(room.name));
    if (!hasLegacyOmahRoom) return false;

    project.rooms = RoomConfig.defaultRooms();
    save();
    return true;
  }

  bool _isLegacyOmahRoom(String name) {
    final normalized = name.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '');
    return normalized.contains('omah') && normalized.contains('ade');
  }

  void _safeWriteJson(String fileName, dynamic data) {
    if (!_hasDir) return;
    try {
      final jsonStr = jsonEncode(data);
      final baseDir = (fileName == 'auth_config.json') ? _dir : userDir;
      final file = File('${baseDir.path}/$fileName');
      final bakFile = File('${baseDir.path}/$fileName.bak');
      final tmpFile = File('${baseDir.path}/$fileName.tmp');
      tmpFile.writeAsStringSync(jsonStr, flush: true);
      if (file.existsSync()) {
        try {
          file.copySync(bakFile.path);
        } catch (_) {}
      }
      tmpFile.renameSync(file.path);
    } catch (e) {
      try {
        final baseDir = (fileName == 'auth_config.json') ? _dir : userDir;
        File('${baseDir.path}/$fileName')
            .writeAsStringSync(jsonEncode(data), flush: true);
      } catch (_) {}
    }
  }

  dynamic _safeReadJson(String fileName) {
    if (!_hasDir) return null;
    final baseDir = (fileName == 'auth_config.json') ? _dir : userDir;
    final file = File('${baseDir.path}/$fileName');
    final bakFile = File('${baseDir.path}/$fileName.bak');
    if (file.existsSync()) {
      try {
        final content = file.readAsStringSync().trim();
        if (content.isNotEmpty) {
          return jsonDecode(content);
        }
      } catch (e) {
        debugPrint('Gagal membaca $fileName: $e, mencoba file cadangan .bak...');
      }
    }
    if (bakFile.existsSync()) {
      try {
        final content = bakFile.readAsStringSync().trim();
        if (content.isNotEmpty) {
          return jsonDecode(content);
        }
      } catch (_) {}
    }
    return null;
  }

  Future<void> init() async {
    cfg = await AppConfig.load();
    final tplBytes =
        (await rootBundle.load('assets/template.xlsx')).buffer.asUint8List();
    templateIssues = verifyTemplateConsistency(tplBytes, cfg);
    if (!_hasDir) {
      _dir = await getApplicationDocumentsDirectory();
      _hasDir = true;
    }
    _loadAuthConfig();
    await _resolveCurrentDeviceName();
    _migrateLegacyDataIfNeeded();
    _loadUserWorkspaceData();

    try {
      PaintingBinding.instance.imageCache.maximumSizeBytes =
          100 * 1024 * 1024; // 100MB
    } catch (_) {}
    if (currentUser != null) {
      startAutoCloudSync();
    }
    unawaited(
      refreshUsersFromCloud()
          .catchError((_) => const CloudResult<List<AppUser>>(ok: false)),
    );
    unawaited(
      fetchCloudSubmissions().catchError(
          (_) => const CloudResult<List<CloudSubmission>>(ok: false)),
    );
  }

  bool _canClaimLegacyRootData([AppUser? user]) {
    if (!_hasDir) return false;
    final markerFile = File('${_dir.path}/.legacy_migrated');
    var claimedKey = _legacyMigratedTo.trim().toLowerCase();
    if (claimedKey.isEmpty && markerFile.existsSync()) {
      try {
        claimedKey = markerFile.readAsStringSync().trim().toLowerCase();
      } catch (_) {}
    }
    if (claimedKey.isEmpty) return true;
    final target = user ?? currentUser;
    if (target == null) return false;
    final uname = target.username.trim().toLowerCase();
    final uid = target.id.trim().toLowerCase();
    return claimedKey == uname || claimedKey == uid;
  }

  void _markLegacyRootDataClaimed(AppUser targetUser) {
    if (!_hasDir) return;
    final key = targetUser.username.trim().isNotEmpty
        ? targetUser.username.trim().toLowerCase()
        : targetUser.id.trim().toLowerCase();
    if (key.isEmpty) return;
    _legacyMigratedTo = key;
    try {
      File('${_dir.path}/.legacy_migrated').writeAsStringSync(key, flush: true);
    } catch (_) {}
  }

  /// Mencari file JSON di direktori workspace legacy jika workspace pengguna saat ini belum ada data.
  /// Hanya berlaku untuk pemilik data legacy di perangkat ini agar tidak pernah mencampur data akun teman.
  dynamic _findFallbackWorkspaceJson(String fileName) {
    if (!_hasDir || !_canClaimLegacyRootData()) return null;
    // 1. Cek folder root dokumen (versi lama menyimpan langsung di root _dir)
    final legacyFile = File('${_dir.path}/$fileName');
    if (legacyFile.existsSync()) {
      try {
        final content = legacyFile.readAsStringSync().trim();
        if (content.isNotEmpty) return jsonDecode(content);
      } catch (_) {}
    }
    // 2. Cek direktori cadangan legacy (TIDAK BOLEH membaca direktori users/<user_lain>
    // agar data lokal akun lain tidak pernah bocor/nyantol ke akun ini!)
    final bakFile = File('${_dir.path}/legacy_backup/$fileName');
    if (bakFile.existsSync()) {
      try {
        final content = bakFile.readAsStringSync().trim();
        if (content.isNotEmpty) return jsonDecode(content);
      } catch (_) {}
    }
    return null;
  }

  /// Memulihkan foto dokumentasi legacy yang tersimpan di root HP ini ke direktori tujuan
  /// HANYA jika akun ini adalah pemilik data legacy tersebut (mencegah kebocoran antar akun teman).
  void _recoverLocalPhotosIfEmpty({required bool isRehab}) {
    if (!_hasDir || !_canClaimLegacyRootData()) return;
    final targetDir = isRehab ? rehabPhotoDir : photoDir;
    targetDir.createSync(recursive: true);

    final hasExistingPhotos = targetDir
        .listSync()
        .whereType<File>()
        .any((f) => f.path.toLowerCase().endsWith('.jpg') && !isHdSidecarName(f.path));
    if (hasExistingPhotos) return;

    final sourceDirs = <Directory>[
      Directory('${_dir.path}/${isRehab ? 'rehab_photos' : 'photos'}'),
      Directory('${_dir.path}/legacy_backup/${isRehab ? 'rehab_photos' : 'photos'}'),
    ];

    for (final src in sourceDirs) {
      if (src.existsSync()) {
        for (final f in src.listSync().whereType<File>()) {
          final name = f.uri.pathSegments.last;
          if (name.toLowerCase().endsWith('.jpg')) {
            final dest = File('${targetDir.path}/$name');
            if (!dest.existsSync()) {
              try {
                f.copySync(dest.path);
              } catch (_) {}
            }
          }
        }
      }
    }
  }

  /// Khusus Progres 0%, 50%, 100% legacy sebelum sistem folder per-akun.
  void _recoverLocalProgressPhotos(Directory targetRehabPhotoDir) {
    if (!_hasDir || !_canClaimLegacyRootData()) return;
    targetRehabPhotoDir.createSync(recursive: true);

    final has050100Locally = targetRehabPhotoDir
        .listSync()
        .whereType<File>()
        .any((f) => f.path.contains('pct_') && f.path.toLowerCase().endsWith('.jpg'));
    if (has050100Locally) return;

    final sourceDirs = <Directory>[
      Directory('${_dir.path}/rehab_photos'),
      Directory('${_dir.path}/legacy_backup/rehab_photos'),
    ];

    for (final src in sourceDirs) {
      if (src.existsSync()) {
        for (final f in src.listSync().whereType<File>()) {
          final name = f.uri.pathSegments.last;
          if (name.contains('pct_') && name.toLowerCase().endsWith('.jpg')) {
            final dest = File('${targetRehabPhotoDir.path}/$name');
            if (!dest.existsSync()) {
              try {
                f.copySync(dest.path);
              } catch (_) {}
            }
          }
        }
      }
    }
  }

  String _fileFingerprint(File f) {
    final stat = f.statSync();
    return '${stat.size}_${stat.modified.millisecondsSinceEpoch}';
  }

  void _recordSeededFile(String scope, String fileName, File f) {
    try {
      if (f.existsSync() && f.lengthSync() > 0) {
        _seededSampleFingerprints[_photoManifestKey(scope, fileName)] =
            _fileFingerprint(f);
      }
    } catch (_) {}
  }

  bool _isSeededUntouched(String scope, String fileName, File f) {
    final key = _photoManifestKey(scope, fileName);
    final seededFp = _seededSampleFingerprints[key];
    if (seededFp == null || !f.existsSync()) return false;
    try {
      return _fileFingerprint(f) == seededFp;
    } catch (_) {
      return false;
    }
  }

  void _seedDailyDocPhotosIfEmpty() {
    if (!dailyDocPhotoDir.existsSync()) return;
    final archivedDir = Directory('${userDir.path}/days_daily_doc');
    if (archivedDir.existsSync() &&
        archivedDir.listSync().whereType<Directory>().isNotEmpty) {
      return;
    }
    final hasAny = dailyDocPhotoDir
        .listSync()
        .whereType<File>()
        .any((f) => f.path.toLowerCase().endsWith('.jpg') && !isHdSidecarName(f.path));
    if (hasAny) return;

    final assetDir = Directory('assets/imported_photos');
    final Map<String, String> map = {
      'daily_p1_s1': 'image1.jpeg',
      'daily_p1_s2': 'image3.jpeg',
      'daily_p1_s3': 'image4.jpeg',
      'daily_p1_s4': 'image2.jpeg',
      'daily_p1_s5': 'image6.jpeg',
      'daily_p1_s6': 'image5.jpeg',
    };

    if (assetDir.existsSync()) {
      for (final e in map.entries) {
        final src = File('${assetDir.path}/${e.value}');
        if (src.existsSync()) {
          final dst = File('${dailyDocPhotoDir.path}/${e.key}.jpg');
          if (!dst.existsSync()) {
            try {
              src.copySync(dst.path);
              _recordSeededFile('daily_doc', '${e.key}.jpg', dst);
            } catch (_) {}
          }
        }
      }
    }

    if (!dailyDocPhotoDir.listSync().any((f) => f.path.endsWith('.jpg'))) {
      _tryExtractFromDownloadsExcel(isDailyDoc: true);
    }
  }

  void _seedProgress050100PhotosIfEmpty() {
    if (!progress050100PhotoDir.existsSync()) return;
    final archivedDir = Directory('${userDir.path}/days_050100');
    if (archivedDir.existsSync() &&
        archivedDir.listSync().whereType<Directory>().isNotEmpty) {
      return;
    }
    final hasAny = progress050100PhotoDir
        .listSync()
        .whereType<File>()
        .any((f) => f.path.toLowerCase().endsWith('.jpg') && !isHdSidecarName(f.path));
    if (hasAny) return;

    final rehabSlots = {
      'p050100_p1_t1_c1': 'rehab_0pct_1',
      'p050100_p1_t1_c2': 'rehab_50pct_1',
      'p050100_p1_t1_c3': 'rehab_100pct_1',
      'p050100_p1_t2_c1': 'rehab_0pct_2',
      'p050100_p1_t2_c2': 'rehab_50pct_2',
      'p050100_p1_t2_c3': 'rehab_100pct_2',
    };

    bool recoveredFromRehab = false;
    for (final e in rehabSlots.entries) {
      final src = File('${rehabPhotoDir.path}/${e.value}.jpg');
      if (src.existsSync()) {
        final dst = File('${progress050100PhotoDir.path}/${e.key}.jpg');
        if (!dst.existsSync()) {
          try {
            src.copySync(dst.path);
            recoveredFromRehab = true;
          } catch (_) {}
        }
      }
    }
    if (recoveredFromRehab) return;

    final assetDir = Directory('assets/imported_photos');
    final Map<String, String> map = {
      'p050100_p1_t1_c1': 'image7.jpeg',
      'p050100_p1_t1_c2': 'image9.jpeg',
      'p050100_p1_t1_c3': 'image10.jpeg',
      'p050100_p1_t2_c1': 'image8.jpeg',
      'p050100_p1_t2_c2': 'image12.jpeg',
      'p050100_p1_t2_c3': 'image11.jpeg',
    };

    if (assetDir.existsSync()) {
      for (final e in map.entries) {
        final src = File('${assetDir.path}/${e.value}');
        if (src.existsSync()) {
          final dst = File('${progress050100PhotoDir.path}/${e.key}.jpg');
          if (!dst.existsSync()) {
            try {
              src.copySync(dst.path);
              _recordSeededFile('p050100', '${e.key}.jpg', dst);
            } catch (_) {}
          }
        }
      }
    }

    if (!progress050100PhotoDir.listSync().any((f) => f.path.endsWith('.jpg'))) {
      _tryExtractFromDownloadsExcel(isDailyDoc: false);
    }
  }

  void _tryExtractFromDownloadsExcel({required bool isDailyDoc}) {
    final possiblePaths = [
      'C:/Users/LENOVO/Downloads/DOKUMENTASI HARIAN DAN 0 50 100.xlsx',
      'C:\\Users\\LENOVO\\Downloads\\DOKUMENTASI HARIAN DAN 0 50 100.xlsx',
      '/storage/emulated/0/Download/DOKUMENTASI HARIAN DAN 0 50 100.xlsx',
      '/sdcard/Download/DOKUMENTASI HARIAN DAN 0 50 100.xlsx',
    ];
    for (final p in possiblePaths) {
      final f = File(p);
      if (f.existsSync()) {
        try {
          final bytes = f.readAsBytesSync();
          final archive = ZipDecoder().decodeBytes(bytes);
          if (isDailyDoc) {
            final Map<String, String> map = {
              'daily_p1_s1': 'xl/media/image1.jpeg',
              'daily_p1_s2': 'xl/media/image3.jpeg',
              'daily_p1_s3': 'xl/media/image4.jpeg',
              'daily_p1_s4': 'xl/media/image2.jpeg',
              'daily_p1_s5': 'xl/media/image6.jpeg',
              'daily_p1_s6': 'xl/media/image5.jpeg',
            };
            for (final e in map.entries) {
              final af = archive.findFile(e.value);
              if (af != null) {
                final dst = File('${dailyDocPhotoDir.path}/${e.key}.jpg');
                dst.writeAsBytesSync(af.content as List<int>);
                _recordSeededFile('daily_doc', '${e.key}.jpg', dst);
              }
            }
          } else {
            final Map<String, String> map = {
              'p050100_p1_t1_c1': 'xl/media/image7.jpeg',
              'p050100_p1_t1_c2': 'xl/media/image9.jpeg',
              'p050100_p1_t1_c3': 'xl/media/image10.jpeg',
              'p050100_p1_t2_c1': 'xl/media/image8.jpeg',
              'p050100_p1_t2_c2': 'xl/media/image12.jpeg',
              'p050100_p1_t2_c3': 'xl/media/image11.jpeg',
            };
            for (final e in map.entries) {
              final af = archive.findFile(e.value);
              if (af != null) {
                final dst = File('${progress050100PhotoDir.path}/${e.key}.jpg');
                dst.writeAsBytesSync(af.content as List<int>);
                _recordSeededFile('p050100', '${e.key}.jpg', dst);
              }
            }
          }
          break;
        } catch (_) {}
      }
    }
  }

  DateTime _dateOnly(DateTime d) => DateTime(d.year, d.month, d.day);

  DateTime _mondayOf(DateTime d) {
    final norm = _dateOnly(d);
    return norm.subtract(Duration(days: norm.weekday - 1));
  }

  String _dateKey(DateTime d) =>
      '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  /// Key kanonis arsip minggu berdasarkan tanggal Senin (`W_yyyy-MM-dd`) agar menarik
  /// tanggal di kalender selalu menemukan data minggu tersebut meskipun angka minggu berubah.
  String _canonicalWeekKey(DateTime mulai) => 'W_${_dateKey(_mondayOf(mulai))}';

  ({String key, Directory dir})? _findArchiveEntry(
    String folderName,
    DateTime targetDate, {
    int? preferredWeek,
    bool isWeekly = true,
  }) {
    if (!_hasDir) return null;
    final root = Directory('${userDir.path}/$folderName');
    if (!root.existsSync()) return null;

    final dateStr =
        isWeekly ? _dateKey(_mondayOf(targetDate)) : _dateKey(_dateOnly(targetDate));
    final canonKey = isWeekly ? 'W_$dateStr' : dateStr;
    final canonDir = Directory('${root.path}/$canonKey');
    if (File('${canonDir.path}/data.json').existsSync()) {
      return (key: canonKey, dir: canonDir);
    }

    if (!isWeekly) return null;

    // Fallback ke arsip format lama (`M1_yyyy-MM-dd`, dst.) yang berakhiran tanggal yang sama.
    final matches = <({String key, Directory dir, int score})>[];
    for (final sub in root.listSync().whereType<Directory>()) {
      final name = sub.uri.pathSegments.where((s) => s.isNotEmpty).last;
      if (name != dateStr &&
          name != 'W_$dateStr' &&
          !name.endsWith('_$dateStr')) {
        continue;
      }
      final df = File('${sub.path}/data.json');
      if (!df.existsSync()) continue;
      final photosDir = Directory('${sub.path}/photos');
      final pCount = photosDir.existsSync()
          ? photosDir
              .listSync()
              .whereType<File>()
              .where((f) => _isSyncablePhotoFile(f))
              .length
          : 0;
      final exactPref = preferredWeek != null && name == 'M${preferredWeek}_$dateStr'
          ? 10000
          : 0;
      matches.add((key: name, dir: sub, score: exactPref + pCount));
    }
    if (matches.isEmpty) return null;
    matches.sort((a, b) => b.score.compareTo(a.score));
    final best = matches.first;
    return (key: best.key, dir: best.dir);
  }

  /// Arsipkan working directory aktif ke `<archiveFolder>/<oldKey>/` lalu muat `<targetKey>/`
  /// jika tersedia. Foto yang berpindah ke arsip tidak pernah ditandai sebagai dihapus cloud.
  Map<String, dynamic>? _archiveAndLoadPeriodDir({
    required String archiveFolder,
    required String archiveScopePrefix,
    required String activeScope,
    required Directory activeDir,
    required String oldKey,
    required String targetKey,
    required DateTime targetDate,
    required Map<String, dynamic> oldJson,
    required bool hasRealContent,
    required bool Function(File file, String fileName) includePhoto,
    required void Function(String name) onClearActiveMeta,
    int? preferredWeek,
    bool isWeekly = true,
  }) {
    final root = Directory('${userDir.path}/$archiveFolder');
    root.createSync(recursive: true);

    final oldArchiveDir = Directory('${root.path}/$oldKey');
    bool hasPhotoFiles = false;
    if (activeDir.existsSync()) {
      for (final f in activeDir.listSync().whereType<File>()) {
        final name = f.uri.pathSegments.last;
        if (includePhoto(f, name)) {
          hasPhotoFiles = true;
          break;
        }
      }
    }

    if (oldArchiveDir.existsSync() || hasRealContent || hasPhotoFiles) {
      oldArchiveDir.createSync(recursive: true);
      final oldArchivePhotosDir = Directory('${oldArchiveDir.path}/photos');
      oldArchivePhotosDir.createSync(recursive: true);

      File('${oldArchiveDir.path}/data.json')
          .writeAsStringSync(jsonEncode(oldJson), flush: true);

      if (activeDir.existsSync()) {
        for (final f in activeDir.listSync().whereType<File>()) {
          final name = f.uri.pathSegments.last;
          if (!includePhoto(f, name)) continue;
          try {
            final dst = File('${oldArchivePhotosDir.path}/$name');
            f.copySync(dst.path);
            _copyManifestMetadata(
              fromScope: activeScope,
              toScope: '$archiveScopePrefix/$oldKey',
              fileName: name,
              targetFile: dst,
            );
          } catch (_) {}
        }
      }
    }

    // Cek apakah tujuan sudah punya arsip (termasuk fallback format legacy M*_yyyy-MM-dd)
    final found = _findArchiveEntry(
      archiveFolder,
      targetDate,
      preferredWeek: preferredWeek,
      isWeekly: isWeekly,
    );
    final resolvedTargetKey = found?.key ?? targetKey;
    final targetArchiveDir =
        found?.dir ?? Directory('${root.path}/$resolvedTargetKey');
    final targetArchiveDataFile = File('${targetArchiveDir.path}/data.json');
    final targetArchivePhotosDir = Directory('${targetArchiveDir.path}/photos');

    // Bersihkan hanya file working aktif yang termasuk periode ini (bukan arsip / tombstone).
    if (activeDir.existsSync()) {
      for (final f in activeDir.listSync().whereType<File>()) {
        final name = f.uri.pathSegments.last;
        if (!includePhoto(f, name)) continue;
        try {
          f.deleteSync();
        } catch (_) {}
        onClearActiveMeta(name);
      }
    }

    Map<String, dynamic>? restoredJson;
    if (targetArchiveDataFile.existsSync()) {
      try {
        final decoded = jsonDecode(targetArchiveDataFile.readAsStringSync());
        if (decoded is Map) {
          restoredJson = Map<String, dynamic>.from(decoded);
        }
      } catch (e) {
        debugPrint('Error restore target period ($archiveFolder): $e');
      }
    }

    if (targetArchivePhotosDir.existsSync()) {
      activeDir.createSync(recursive: true);
      for (final f in targetArchivePhotosDir.listSync().whereType<File>()) {
        final name = f.uri.pathSegments.last;
        if (!name.toLowerCase().endsWith('.jpg') || isHdSidecarName(name)) {
          continue;
        }
        try {
          final dst = File('${activeDir.path}/$name');
          f.copySync(dst.path);
          _copyManifestMetadata(
            fromScope: '$archiveScopePrefix/$resolvedTargetKey',
            toScope: activeScope,
            fileName: name,
            targetFile: dst,
          );
        } catch (_) {}
      }
    }

    _invalidateSavedPeriodsCache(archiveFolder);
    _invalidatePhotoCache();
    return restoredJson;
  }

  /// Berpindah minggu/tanggal untuk modul Revitalisasi.
  /// Otomatis mengarsipkan laporan & foto minggu yang sedang dibuka,
  /// dan memuat kembali data minggu tujuan (atau mengosongkan jika minggu tujuan belum pernah diisi).
  void switchProjectWeek(
    int targetWeek,
    DateTime targetMulai, {
    bool keepArchivedWeekNumber = false,
    bool markEdited = true,
    bool silentBatch = false,
  }) {
    final normTargetMulai = _mondayOf(targetMulai);
    final safeWeek = targetWeek > 0 ? targetWeek : 1;
    if (!_hasDir) {
      project.minggu = safeWeek;
      project.mulai = normTargetMulai;
      project.bulan = ((safeWeek - 1) ~/ 4) + 1;
      save();
      if (!silentBatch) notifyListeners();
      return;
    }

    final oldMulai = _mondayOf(project.mulai);
    final oldKey = _canonicalWeekKey(oldMulai);
    final targetKey = _canonicalWeekKey(normTargetMulai);

    // Jika masih di minggu kalender yang sama dan hanya label angka Minggu yang diubah,
    // perbarui nomor minggunya tanpa menghapus foto/kegiatan minggu berjalan.
    if (oldKey == targetKey) {
      if (project.minggu != safeWeek) {
        project.minggu = safeWeek;
        project.bulan = ((safeWeek - 1) ~/ 4) + 1;
        save();
        if (markEdited) {
          _markLocalWorkspaceEdited();
          scheduleWorkspaceSync();
        }
        if (!silentBatch) notifyListeners();
      }
      return;
    }

    _saveProjectDebounceTimer?.cancel();
    final activeScope = _scopeForDir(photoDir);
    final hasRevitContent =
        project.days.any(_hasRevitDayContent) || project.photoMeta.isNotEmpty;
    final restored = _archiveAndLoadPeriodDir(
      archiveFolder: 'weeks_revit',
      archiveScopePrefix: 'week_revit',
      activeScope: activeScope,
      activeDir: photoDir,
      oldKey: oldKey,
      targetKey: targetKey,
      targetDate: normTargetMulai,
      preferredWeek: safeWeek,
      hasRealContent: hasRevitContent,
      oldJson: {
        'minggu': project.minggu,
        'bulan': project.bulan,
        'mulai': oldMulai.toIso8601String(),
        'days': project.days.map((e) => e.toJson()).toList(),
        'photoMeta': project.photoMeta.map((k, v) => MapEntry(k, v.toJson())),
      },
      includePhoto: (f, name) =>
          name.toLowerCase().endsWith('.jpg') && !isHdSidecarName(name),
      onClearActiveMeta: (name) {
        _workspacePhotoManifest.remove(_photoManifestKey(activeScope, name));
      },
    );

    if (restored != null) {
      if (restored['days'] is List) {
        project.days = (restored['days'] as List)
            .map((e) => DayReport.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList();
        while (project.days.length < 7) {
          project.days.add(DayReport());
        }
      } else {
        project.days = List.generate(7, (_) => DayReport());
      }
      if (restored['photoMeta'] is Map) {
        project.photoMeta = (restored['photoMeta'] as Map).map(
          (k, v) => MapEntry(
              k.toString(), PhotoMeta.fromJson(Map<String, dynamic>.from(v as Map))),
        );
      } else {
        project.photoMeta.clear();
      }
      final savedWeek = (restored['minggu'] as num?)?.toInt();
      final effectiveWeek =
          (keepArchivedWeekNumber && savedWeek != null && savedWeek > 0)
              ? savedWeek
              : safeWeek;
      project.minggu = effectiveWeek;
      project.bulan = ((effectiveWeek - 1) ~/ 4) + 1;
    } else {
      project.days = List.generate(7, (_) => DayReport());
      project.photoMeta.clear();
      project.minggu = safeWeek;
      project.bulan = ((safeWeek - 1) ~/ 4) + 1;
    }

    project.mulai = normTargetMulai;
    if (!silentBatch) {
      save();
    }
    if (markEdited) {
      _markLocalWorkspaceEdited();
      scheduleWorkspaceSync();
    }
    incrementPhotoVersion(notify: !silentBatch);
  }

  /// Pindah minggu Revitalisasi cukup dengan memilih sembarang tanggal kalender.
  /// Otomatis mendeteksi Senin minggu tsb & menjaga nomor minggu arsip jika sudah pernah diisi.
  void switchProjectToDate(DateTime anyDate) {
    final targetMulai = _mondayOf(anyDate);
    final oldMulai = _mondayOf(project.mulai);
    final diffWeeks = (targetMulai.difference(oldMulai).inDays / 7).round();
    final inferredWeek = (project.minggu + diffWeeks).clamp(1, 520);
    switchProjectWeek(
      inferredWeek,
      targetMulai,
      keepArchivedWeekNumber: true,
    );
  }

  /// Berpindah minggu/tanggal untuk modul Rehabilitasi.
  /// Foto tahapan progres 0%, 50%, 100% (`rehab_0pct_*`, `rehab_50pct_*`, `rehab_100pct_*`)
  /// TETAP AMAN dan TIDAK DIHAPUS karena merupakan progres kumulatif proyek.
  /// Hanya foto harian (`rehab_H1_*` .. `rehab_H7_*`), `photoMeta` harian, & laporan harian yang diarsipkan per minggu.
  void switchRehabWeek(
    int targetWeek,
    DateTime targetMulai, {
    bool keepArchivedWeekNumber = false,
    bool markEdited = true,
    bool silentBatch = false,
  }) {
    final normTargetMulai = _mondayOf(targetMulai);
    final safeWeek = targetWeek > 0 ? targetWeek : 1;
    if (!_hasDir) {
      rehabProject.minggu = safeWeek;
      rehabProject.mulai = normTargetMulai;
      saveRehab();
      if (!silentBatch) notifyListeners();
      return;
    }

    final oldMulai = _mondayOf(rehabProject.mulai);
    final oldKey = _canonicalWeekKey(oldMulai);
    final targetKey = _canonicalWeekKey(normTargetMulai);

    if (oldKey == targetKey) {
      if (rehabProject.minggu != safeWeek) {
        rehabProject.minggu = safeWeek;
        saveRehab();
        if (markEdited) {
          _markLocalWorkspaceEdited();
          scheduleWorkspaceSync();
        }
        if (!silentBatch) notifyListeners();
      }
      return;
    }

    _saveRehabDebounceTimer?.cancel();
    final dailyPhotoMeta = <String, dynamic>{};
    rehabProject.photoMeta.forEach((k, v) {
      if (k.startsWith('rehab_H')) {
        dailyPhotoMeta[k] = v.toJson();
      }
    });

    final hasRehabContent =
        rehabProject.days.any(_hasRehabDayContent) || dailyPhotoMeta.isNotEmpty;
    final restored = _archiveAndLoadPeriodDir(
      archiveFolder: 'weeks_rehab',
      archiveScopePrefix: 'week_rehab',
      activeScope: 'rehab',
      activeDir: rehabPhotoDir,
      oldKey: oldKey,
      targetKey: targetKey,
      targetDate: normTargetMulai,
      preferredWeek: safeWeek,
      hasRealContent: hasRehabContent,
      oldJson: {
        'minggu': rehabProject.minggu,
        'mulai': oldMulai.toIso8601String(),
        'days': rehabProject.days.map((e) => e.toJson()).toList(),
        'photoMeta': dailyPhotoMeta,
      },
      includePhoto: (f, name) =>
          name.startsWith('rehab_H') && name.toLowerCase().endsWith('.jpg'),
      onClearActiveMeta: (name) {
        _workspacePhotoManifest.remove(_photoManifestKey('rehab', name));
      },
    );

    // Pertahankan photoMeta progres kumulatif (0%, 50%, 100%)
    rehabProject.photoMeta.removeWhere((k, _) => k.startsWith('rehab_H'));

    if (restored != null) {
      if (restored['days'] is List) {
        rehabProject.days = (restored['days'] as List)
            .map((e) => RehabDayReport.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList();
        while (rehabProject.days.length < 7) {
          rehabProject.days.add(RehabDayReport());
        }
      } else {
        rehabProject.days = List.generate(7, (_) => RehabDayReport());
      }
      if (restored['photoMeta'] is Map) {
        (restored['photoMeta'] as Map).forEach((k, v) {
          if (v is Map) {
            rehabProject.photoMeta[k.toString()] =
                PhotoMeta.fromJson(Map<String, dynamic>.from(v));
          }
        });
      }
      final savedWeek = (restored['minggu'] as num?)?.toInt();
      rehabProject.minggu =
          (keepArchivedWeekNumber && savedWeek != null && savedWeek > 0)
              ? savedWeek
              : safeWeek;
    } else {
      rehabProject.days = List.generate(7, (_) => RehabDayReport());
      rehabProject.minggu = safeWeek;
    }

    rehabProject.mulai = normTargetMulai;
    if (!silentBatch) {
      saveRehab();
    }
    if (markEdited) {
      _markLocalWorkspaceEdited();
      scheduleWorkspaceSync();
    }
    incrementPhotoVersion(notify: !silentBatch);
  }

  /// Pindah minggu Rehabilitasi cukup dengan memilih tanggal kalender.
  void switchRehabToDate(DateTime anyDate) {
    final targetMulai = _mondayOf(anyDate);
    final oldMulai = _mondayOf(rehabProject.mulai);
    final diffWeeks = (targetMulai.difference(oldMulai).inDays / 7).round();
    final inferredWeek = (rehabProject.minggu + diffWeeks).clamp(1, 520);
    switchRehabWeek(
      inferredWeek,
      targetMulai,
      keepArchivedWeekNumber: true,
    );
  }

  void _switchDatedDocWorkspace({
    required DateTime currentDate,
    required DateTime targetDate,
    required String archiveFolder,
    required String archiveScopePrefix,
    required String activeScope,
    required Directory activeDir,
    required bool hasRealContent,
    required Map<String, dynamic> Function() encodeCurrent,
    required void Function(DateTime date, Map<String, dynamic>? restored) applyLoaded,
    bool markEdited = true,
    bool silentBatch = false,
  }) {
    final oldDate = _dateOnly(currentDate);
    final newDate = _dateOnly(targetDate);
    final oldKey = _dateKey(oldDate);
    final targetKey = _dateKey(newDate);
    if (oldKey == targetKey) return;

    if (!_hasDir) {
      applyLoaded(newDate, null);
      if (!silentBatch) notifyListeners();
      return;
    }

    final restored = _archiveAndLoadPeriodDir(
      archiveFolder: archiveFolder,
      archiveScopePrefix: archiveScopePrefix,
      activeScope: activeScope,
      activeDir: activeDir,
      oldKey: oldKey,
      targetKey: targetKey,
      targetDate: newDate,
      isWeekly: false,
      hasRealContent: hasRealContent,
      oldJson: encodeCurrent(),
      includePhoto: (f, name) =>
          name.toLowerCase().endsWith('.jpg') &&
          !isHdSidecarName(name) &&
          !_isSeededUntouched(activeScope, name, f),
      onClearActiveMeta: (name) {
        _workspacePhotoManifest.remove(_photoManifestKey(activeScope, name));
      },
    );

    // Pastikan foto sample bawaan ikut terhapus jika masih ada di working dir agar tanggal baru bersih
    if (activeDir.existsSync()) {
      for (final f in activeDir.listSync().whereType<File>()) {
        final name = f.uri.pathSegments.last;
        if (_isSeededUntouched(activeScope, name, f)) {
          try {
            f.deleteSync();
          } catch (_) {}
          _seededSampleFingerprints.remove(_photoManifestKey(activeScope, name));
        }
      }
    }

    applyLoaded(newDate, restored);
    if (markEdited) {
      _markLocalWorkspaceEdited();
      scheduleWorkspaceSync();
    }
    incrementPhotoVersion(notify: !silentBatch);
  }

  /// Berpindah tanggal pada modul Dokumentasi Harian tanpa menghapus data tanggal lain.
  void switchDailyDocDate(
    DateTime targetDate, {
    bool seedIfEmpty = false,
    bool markEdited = true,
    bool silentBatch = false,
  }) {
    _saveDailyDocDebounceTimer?.cancel();
    _switchDatedDocWorkspace(
      currentDate: dailyDocProject.tanggal,
      targetDate: targetDate,
      archiveFolder: 'days_daily_doc',
      archiveScopePrefix: 'daily_doc_date',
      activeScope: 'daily_doc',
      activeDir: dailyDocPhotoDir,
      hasRealContent: dailyDocProject.photoMeta.isNotEmpty ||
          dailyDocProject.pages.length > 1,
      markEdited: markEdited,
      silentBatch: silentBatch,
      encodeCurrent: () => dailyDocProject.toJson(),
      applyLoaded: (newDate, restored) {
        if (restored != null) {
          dailyDocProject = DailyDocProject.fromJson(restored)
            ..tanggal = newDate;
        } else {
          final prevSectionTitle = dailyDocProject.pages.isNotEmpty
              ? dailyDocProject.pages.first.sectionTitle
              : 'Pemeliharaan Kantor Dinas Perpustakaan dan Kearsipan';
          dailyDocProject = DailyDocProject(
            pekerjaan: dailyDocProject.pekerjaan,
            lokasi: dailyDocProject.lokasi,
            tahun: '${newDate.year}',
            tanggal: newDate,
            pages: [DailyDocPage(pageIndex: 1, sectionTitle: prevSectionTitle)],
          );
        }
        if (!silentBatch) _writeDailyDocToDisk();
      },
    );
  }

  /// Berpindah tanggal pada modul Dokumentasi Progres 0% 50% 100% tanpa menghapus tanggal lain.
  void switchProgress050100Date(
    DateTime targetDate, {
    bool seedIfEmpty = false,
    bool markEdited = true,
    bool silentBatch = false,
  }) {
    _saveProgress050100DebounceTimer?.cancel();
    _switchDatedDocWorkspace(
      currentDate: progress050100Project.tanggal,
      targetDate: targetDate,
      archiveFolder: 'days_050100',
      archiveScopePrefix: 'p050100_date',
      activeScope: 'p050100',
      activeDir: progress050100PhotoDir,
      hasRealContent: progress050100Project.photoMeta.isNotEmpty ||
          progress050100Project.pages.length > 1,
      markEdited: markEdited,
      silentBatch: silentBatch,
      encodeCurrent: () => progress050100Project.toJson(),
      applyLoaded: (newDate, restored) {
        if (restored != null) {
          progress050100Project = Progress050100Project.fromJson(restored)
            ..tanggal = newDate;
        } else {
          progress050100Project = Progress050100Project(
            pekerjaan: progress050100Project.pekerjaan,
            lokasi: progress050100Project.lokasi,
            tahun: '${newDate.year}',
            tanggal: newDate,
            colHeaders: List<String>.from(progress050100Project.colHeaders),
          );
        }
        if (!silentBatch) _writeProgress050100ToDisk();
      },
    );
  }

  List<({DateTime date, int week, int photoCount, bool isCurrent})>
      _collectSavedPeriods({
    required String archiveFolder,
    required DateTime currentDate,
    required int currentWeek,
    required int currentPhotoCount,
    required bool isWeekly,
  }) {
    final normCurr = isWeekly ? _mondayOf(currentDate) : _dateOnly(currentDate);
    final currKey = _dateKey(normCurr);
    final cacheKey =
        '${userDir.path}::$archiveFolder::$currKey::$currentWeek::$currentPhotoCount';
    final cached = _savedPeriodsCache[cacheKey];
    if (cached != null) return cached;

    final byDate = <String, ({DateTime date, int week, int photoCount, bool isCurrent})>{
      currKey: (
        date: normCurr,
        week: currentWeek,
        photoCount: currentPhotoCount,
        isCurrent: true,
      ),
    };

    if (_hasDir) {
      final root = Directory('${userDir.path}/$archiveFolder');
      if (root.existsSync()) {
        for (final sub in root.listSync().whereType<Directory>()) {
          final dataFile = File('${sub.path}/data.json');
          if (!dataFile.existsSync()) continue;
          try {
            final raw = jsonDecode(dataFile.readAsStringSync());
            if (raw is! Map) continue;
            final dtRaw = isWeekly
                ? raw['mulai']?.toString()
                : raw['tanggal']?.toString();
            final parsedRaw = dtRaw != null ? DateTime.tryParse(dtRaw) : null;
            if (parsedRaw == null) continue;
            final parsedDt = parsedRaw.isUtc ? parsedRaw.toLocal() : parsedRaw;
            final normDt = isWeekly ? _mondayOf(parsedDt) : _dateOnly(parsedDt);
            final key = _dateKey(normDt);
            if (key == currKey) continue;
            final weekVal = (raw['minggu'] as num?)?.toInt() ?? 1;
            final photosDir = Directory('${sub.path}/photos');
            final count = photosDir.existsSync()
                ? photosDir
                    .listSync()
                    .whereType<File>()
                    .where((f) => _isSyncablePhotoFile(f))
                    .length
                : 0;
            final prev = byDate[key];
            if (prev == null || count > prev.photoCount) {
              byDate[key] = (
                date: normDt,
                week: weekVal,
                photoCount: count,
                isCurrent: false,
              );
            }
          } catch (_) {}
        }
      }
    }

    final list = byDate.values.toList()
      ..sort((a, b) => b.date.compareTo(a.date));
    _savedPeriodsCache[cacheKey] = list;
    return list;
  }

  List<({DateTime date, int week, int photoCount, bool isCurrent})>
      getSavedRevitWeeks() {
    final currPhotos = countAllRevitPhotos();
    return _collectSavedPeriods(
      archiveFolder: 'weeks_revit',
      currentDate: project.mulai,
      currentWeek: project.minggu,
      currentPhotoCount: currPhotos,
      isWeekly: true,
    );
  }

  List<({DateTime date, int week, int photoCount, bool isCurrent})>
      getSavedRehabWeeks() {
    var currPhotos = 0;
    if (_hasDir) {
      final labelCount = rehabProject.photoLabels.length;
      for (var d = 0; d < 7; d++) {
        for (var s = 1; s <= labelCount; s++) {
          if (_fileExistsCached('${rehabPhotoDir.path}/rehab_H${d + 1}_$s.jpg')) {
            currPhotos++;
          }
        }
      }
    }
    return _collectSavedPeriods(
      archiveFolder: 'weeks_rehab',
      currentDate: rehabProject.mulai,
      currentWeek: rehabProject.minggu,
      currentPhotoCount: currPhotos,
      isWeekly: true,
    );
  }

  List<({DateTime date, int week, int photoCount, bool isCurrent})>
      getSavedDailyDocDates() => _collectSavedPeriods(
        archiveFolder: 'days_daily_doc',
        currentDate: dailyDocProject.tanggal,
        currentWeek: 1,
        currentPhotoCount: countAllDailyDocPhotos(),
        isWeekly: false,
      );

  List<({DateTime date, int week, int photoCount, bool isCurrent})>
      getSavedProgress050100Dates() => _collectSavedPeriods(
        archiveFolder: 'days_050100',
        currentDate: progress050100Project.tanggal,
        currentWeek: 1,
        currentPhotoCount: countAllProgress050100Photos(),
        isWeekly: false,
      );

  void _migrateLegacyDataIfNeeded([AppUser? candidateUser]) {
    if (!_hasDir) return;
    try {
      final legacyProject = File('${_dir.path}/project.json');
      final legacyPhotos = Directory('${_dir.path}/photos');
      final legacyRehabPhotos = Directory('${_dir.path}/rehab_photos');

      final hasLegacyData = legacyProject.existsSync() ||
          (legacyPhotos.existsSync() && legacyPhotos.listSync().isNotEmpty) ||
          (legacyRehabPhotos.existsSync() && legacyRehabPhotos.listSync().isNotEmpty);

      if (!hasLegacyData) return;

      AppUser? targetUser = candidateUser ?? currentUser;
      if (targetUser == null && lastUsername.isNotEmpty) {
        targetUser = localUsers.cast<AppUser?>().firstWhere(
              (u) =>
                  u != null &&
                  u.username.trim().toLowerCase() ==
                      lastUsername.trim().toLowerCase(),
              orElse: () => null,
            );
      }
      if (targetUser == null && localUsers.isNotEmpty) {
        final regularUsers = localUsers.where((u) => u.role == 'user').toList();
        if (regularUsers.length == 1) {
          targetUser = regularUsers.first;
        }
      }

      if (targetUser == null || !_canClaimLegacyRootData(targetUser)) {
        return;
      }

      // Buat backup salinan sebelum migrasi agar 100% aman
      final backupDir = Directory('${_dir.path}/legacy_backup');
      backupDir.createSync(recursive: true);

      final uname = targetUser.username.trim().toLowerCase();
      final id = targetUser.id.trim().toLowerCase();
      final key = uname.isNotEmpty ? uname : (id.isNotEmpty ? id : 'user');
      final sanitized = key.replaceAll(RegExp(r'[^a-zA-Z0-9_\-]'), '_');
      final target = Directory('${_dir.path}/users/$sanitized');
      final targetPhotos = Directory('${target.path}/photos');
      final targetRehabPhotos = Directory('${target.path}/rehab_photos');
      targetPhotos.createSync(recursive: true);
      targetRehabPhotos.createSync(recursive: true);

      if (legacyPhotos.existsSync()) {
        for (final f in legacyPhotos.listSync().whereType<File>()) {
          final name = f.uri.pathSegments.last;
          final dest = File('${targetPhotos.path}/$name');
          if (!dest.existsSync()) {
            try { f.copySync(dest.path); } catch (_) {}
          }
        }
      }

      if (legacyRehabPhotos.existsSync()) {
        for (final f in legacyRehabPhotos.listSync().whereType<File>()) {
          final name = f.uri.pathSegments.last;
          final dest = File('${targetRehabPhotos.path}/$name');
          if (!dest.existsSync()) {
            try { f.copySync(dest.path); } catch (_) {}
          }
        }
      }

      for (final fn in [
        'project.json',
        'project.json.bak',
        'rehab_project.json',
        'rehab_project.json.bak',
        'custom_programs.json',
        'daily_doc_project.json',
        'progress_050100_project.json',
      ]) {
        final srcF = File('${_dir.path}/$fn');
        final dstF = File('${target.path}/$fn');
        if (srcF.existsSync()) {
          if (!dstF.existsSync()) {
            try { srcF.copySync(dstF.path); } catch (_) {}
          }
          final bakF = File('${backupDir.path}/$fn');
          if (!bakF.existsSync()) {
            try { srcF.copySync(bakF.path); } catch (_) {}
          }
        }
      }

      _markLegacyRootDataClaimed(targetUser);
      saveAuthConfig();
    } catch (e) {
      debugPrint('Gagal migrasi data legacy: $e');
    }
  }

  DateTime? _inferLastLocalEditAtFromDisk() {
    if (!_hasDir) return null;
    DateTime? newest;
    void checkFile(File f) {
      if (!f.existsSync()) return;
      try {
        final t = f.lastModifiedSync();
        if (newest == null || t.isAfter(newest!)) newest = t;
      } catch (_) {}
    }

    for (final fn in [
      'project.json',
      'rehab_project.json',
      'daily_doc_project.json',
      'progress_050100_project.json',
      'custom_programs.json',
    ]) {
      checkFile(File('${userDir.path}/$fn'));
    }
    for (final d in [
      mainPhotoDir,
      rehabPhotoDir,
      dailyDocPhotoDir,
      progress050100PhotoDir,
    ]) {
      if (!d.existsSync()) continue;
      final scope = _scopeForDir(d);
      for (final f in d.listSync().whereType<File>()) {
        if (!_isSyncablePhotoFile(f)) continue;
        final name = f.uri.pathSegments.last;
        if (_isSeededUntouched(scope, name, f)) continue;
        checkFile(f);
      }
    }
    return newest;
  }

  void _loadWorkspaceSyncState({required bool hadPriorDataOnDisk}) {
    _workspacePhotoManifest = {};
    _seededSampleFingerprints.clear();
    _hasLocalUserEdits = hadPriorDataOnDisk;
    _hasSyncedCloudOnce = false;
    _lastLocalWorkspaceEditAt = null;
    if (!_hasDir) return;

    final raw = _safeReadJson('workspace_sync_state.json');
    if (raw is Map) {
      _hasLocalUserEdits = raw['hasLocalUserEdits'] == true || hadPriorDataOnDisk;
      _hasSyncedCloudOnce = raw['hasSyncedCloudOnce'] == true;
      if (raw['lastLocalEditAt'] is String) {
        _lastLocalWorkspaceEditAt =
            DateTime.tryParse(raw['lastLocalEditAt'] as String);
      }
      if (raw['photos'] is Map) {
        (raw['photos'] as Map).forEach((k, v) {
          if (v is Map) {
            _workspacePhotoManifest[k.toString()] =
                Map<String, dynamic>.from(v);
          }
        });
      }
      if (raw['seededFiles'] is Map) {
        (raw['seededFiles'] as Map).forEach((k, v) {
          _seededSampleFingerprints[k.toString()] = v.toString();
        });
      }
    }

    // Pemulihan aman saat upgrade dari APK versi lama tanpa workspace_sync_state.json:
    // simpulkan waktu edit lokal terbaru dari berkas di disk agar sinkronisasi awal saat update
    // TIDAK PERNAH menimpa draf lokal yang belum terkirim dengan data Cloud yang lebih lama!
    if (_hasLocalUserEdits && _lastLocalWorkspaceEditAt == null) {
      _lastLocalWorkspaceEditAt = _inferLastLocalEditAtFromDisk() ?? DateTime.now();
    }
  }

  void _saveWorkspaceSyncState() {
    if (!_hasDir) return;
    _safeWriteJson('workspace_sync_state.json', {
      'hasLocalUserEdits': _hasLocalUserEdits,
      'hasSyncedCloudOnce': _hasSyncedCloudOnce,
      'lastLocalEditAt': _lastLocalWorkspaceEditAt?.toIso8601String(),
      'photos': _workspacePhotoManifest,
      'seededFiles': _seededSampleFingerprints,
    });
  }

  void _markLocalWorkspaceEdited() {
    _hasLocalUserEdits = true;
    _lastLocalWorkspaceEditAt = DateTime.now();
    _saveWorkspaceSyncState();
  }

  void _loadUserWorkspaceData() {
    final hadPriorDataOnDisk = _hasDir &&
        (File('${userDir.path}/project.json').existsSync() ||
            File('${userDir.path}/rehab_project.json').existsSync() ||
            File('${userDir.path}/custom_programs.json').existsSync() ||
            File('${userDir.path}/daily_doc_project.json').existsSync() ||
            File('${userDir.path}/progress_050100_project.json').existsSync() ||
            (mainPhotoDir.existsSync() &&
                mainPhotoDir
                    .listSync()
                    .whereType<File>()
                    .any((f) => f.path.toLowerCase().endsWith('.jpg'))) ||
            (rehabPhotoDir.existsSync() &&
                rehabPhotoDir
                    .listSync()
                    .whereType<File>()
                    .any((f) => f.path.toLowerCase().endsWith('.jpg'))) ||
            (dailyDocPhotoDir.existsSync() &&
                dailyDocPhotoDir
                    .listSync()
                    .whereType<File>()
                    .any((f) => f.path.toLowerCase().endsWith('.jpg'))) ||
            (progress050100PhotoDir.existsSync() &&
                progress050100PhotoDir
                    .listSync()
                    .whereType<File>()
                    .any((f) => f.path.toLowerCase().endsWith('.jpg'))));
    _loadWorkspaceSyncState(hadPriorDataOnDisk: hadPriorDataOnDisk);

    photoDir.createSync(recursive: true);
    rehabPhotoDir.createSync(recursive: true);

    // Pulihkan foto dari workspace lain di HP ini jika direktori akun ini masih kosong
    _recoverLocalPhotosIfEmpty(isRehab: false);
    _recoverLocalPhotosIfEmpty(isRehab: true);
    _recoverLocalProgressPhotos(rehabPhotoDir);

    var pJson = _safeReadJson('project.json');
    if (pJson == null) {
      pJson = _findFallbackWorkspaceJson('project.json');
      if (pJson != null) {
        _safeWriteJson('project.json', pJson);
      }
    }

    bool projectLoaded = false;
    if (pJson is Map) {
      try {
        project = Project.fromJson(Map<String, dynamic>.from(pJson));
        projectLoaded = true;
      } catch (e) {
        debugPrint('Error parsing project.json: $e, mencoba memulihkan...');
        final bakJson = _safeReadJson('project.json.bak');
        if (bakJson is Map) {
          try {
            project = Project.fromJson(Map<String, dynamic>.from(bakJson));
            projectLoaded = true;
          } catch (_) {}
        }
      }
    }

    if (!projectLoaded) {
      final now = DateTime.now();
      final s = cfg.school;
      project = Project(
        school: s.isNotEmpty ? s[0] : '',
        npsn: s.length > 1 ? s[1] : '',
        kab: s.length > 2 ? s[2] : '',
        prov: s.length > 3 ? s[3] : '',
        ketua: cfg.ketua,
        pengawas: cfg.pengawas,
        minggu: 1,
        bulan: 1,
        mulai: DateTime(now.year, now.month, now.day - (now.weekday - 1)),
        toolsMaster: [...cfg.tools],
        materialsMaster: [...cfg.materials],
      );
      save();
    }

    restoreLegacyRevitalisasiRooms();

    // Pastikan seluruh foto yang sudah ada di disk akun ini terdaftar di photoMeta
    try {
      if (photoDir.existsSync()) {
        for (final ent in photoDir.listSync()) {
          if (ent is File && ent.path.toLowerCase().endsWith('.jpg')) {
            final fileName = ent.uri.pathSegments.last;
            if (isHdSidecarName(fileName)) continue;
            final slotId = fileName.substring(0, fileName.length - 4);
            if (!project.photoMeta.containsKey(slotId)) {
              project.photoMeta[slotId] = PhotoMeta(
                hasGps: false,
                time: ent.lastModifiedSync(),
              );
            }
          }
        }
      }
    } catch (_) {}

    var rpJson = _safeReadJson('rehab_project.json');
    if (rpJson == null) {
      rpJson = _findFallbackWorkspaceJson('rehab_project.json');
      if (rpJson != null) {
        _safeWriteJson('rehab_project.json', rpJson);
      }
    }

    if (rpJson is Map<String, dynamic> || rpJson is Map) {
      try {
        rehabProject =
            RehabProject.fromJson(Map<String, dynamic>.from(rpJson as Map));
      } catch (e) {
        debugPrint('Error parsing rehab_project.json: $e');
        final bak = _safeReadJson('rehab_project.json.bak');
        if (bak is Map) {
          rehabProject =
              RehabProject.fromJson(Map<String, dynamic>.from(bak));
        }
      }
    } else {
      rehabProject = RehabProject();
      saveRehab();
    }

    try {
      if (rehabPhotoDir.existsSync()) {
        for (final ent in rehabPhotoDir.listSync()) {
          if (ent is File && ent.path.toLowerCase().endsWith('.jpg')) {
            final fileName = ent.uri.pathSegments.last;
            if (isHdSidecarName(fileName)) continue;
            final slotId = fileName.substring(0, fileName.length - 4);
            if (!rehabProject.photoMeta.containsKey(slotId)) {
              rehabProject.photoMeta[slotId] = PhotoMeta(
                hasGps: false,
                time: ent.lastModifiedSync(),
              );
            }
          }
        }
      }
    } catch (_) {}

    var cpJson = _safeReadJson('custom_programs.json');
    if (cpJson == null) {
      cpJson = _findFallbackWorkspaceJson('custom_programs.json');
      if (cpJson != null) {
        _safeWriteJson('custom_programs.json', cpJson);
      }
    }
    if (cpJson is List) {
      customPrograms = cpJson
          .whereType<Map>()
          .map((e) => CustomProgram.fromJson(Map<String, dynamic>.from(e)))
          .toList();
    } else {
      customPrograms = [];
    }

    // Inisialisasi folder foto modul Dokumentasi Harian & 0 50 100
    dailyDocPhotoDir.createSync(recursive: true);
    progress050100PhotoDir.createSync(recursive: true);

    // Bersihkan sidecar lama beresolusi rendah agar ekspor selalu 100% HD
    try {
      final checkDirs = [dailyDocPhotoDir, progress050100PhotoDir, photoDir, rehabPhotoDir];
      for (final d in checkDirs) {
        if (d.existsSync()) {
          for (final ent in d.listSync()) {
            if (ent is File && isHdSidecarName(ent.path)) {
              try {
                ent.deleteSync();
              } catch (_) {}
            }
          }
        }
      }
    } catch (_) {}

    // Muat data Dokumentasi Harian
    var ddJson = _safeReadJson('daily_doc_project.json');
    if (ddJson == null) {
      ddJson = _findFallbackWorkspaceJson('daily_doc_project.json');
      if (ddJson != null) {
        _safeWriteJson('daily_doc_project.json', ddJson);
      }
    }
    final hadDailyTanggal = ddJson is Map &&
        (ddJson['tanggal']?.toString() ?? '').trim().isNotEmpty;
    if (ddJson is Map) {
      try {
        final ddFile = File('${userDir.path}/daily_doc_project.json');
        final ddFallback = ddFile.existsSync() ? ddFile.lastModifiedSync() : null;
        dailyDocProject = DailyDocProject.fromJson(
          Map<String, dynamic>.from(ddJson),
          fallbackDate: ddFallback,
        );
      } catch (e) {
        dailyDocProject = DailyDocProject();
      }
    } else {
      dailyDocProject = DailyDocProject();
      _writeDailyDocToDisk();
    }
    _seedDailyDocPhotosIfEmpty();

    var dailyMetaRepaired = false;
    try {
      if (dailyDocPhotoDir.existsSync()) {
        for (final ent in dailyDocPhotoDir.listSync()) {
          if (ent is File && ent.path.toLowerCase().endsWith('.jpg')) {
            final fileName = ent.uri.pathSegments.last;
            if (isHdSidecarName(fileName)) continue;
            final slotId = fileName.substring(0, fileName.length - 4);
            if (!dailyDocProject.photoMeta.containsKey(slotId)) {
              dailyDocProject.photoMeta[slotId] = PhotoMeta(
                hasGps: false,
                time: ent.lastModifiedSync(),
              );
              dailyMetaRepaired = true;
            }
          }
        }
      }
    } catch (_) {}
    if (!hadDailyTanggal || dailyMetaRepaired) {
      _writeDailyDocToDisk();
    }

    // Muat data Dokumentasi 0% 50% 100%
    var p050Json = _safeReadJson('progress_050100_project.json');
    if (p050Json == null) {
      p050Json = _findFallbackWorkspaceJson('progress_050100_project.json');
      if (p050Json != null) {
        _safeWriteJson('progress_050100_project.json', p050Json);
      }
    }
    final had050Tanggal = p050Json is Map &&
        (p050Json['tanggal']?.toString() ?? '').trim().isNotEmpty;
    if (p050Json is Map) {
      try {
        final p050File = File('${userDir.path}/progress_050100_project.json');
        final p050Fallback =
            p050File.existsSync() ? p050File.lastModifiedSync() : null;
        progress050100Project = Progress050100Project.fromJson(
          Map<String, dynamic>.from(p050Json),
          fallbackDate: p050Fallback,
        );
      } catch (e) {
        progress050100Project = Progress050100Project();
      }
    } else {
      progress050100Project = Progress050100Project();
      _writeProgress050100ToDisk();
    }
    _seedProgress050100PhotosIfEmpty();

    var p050MetaRepaired = false;
    try {
      if (progress050100PhotoDir.existsSync()) {
        for (final ent in progress050100PhotoDir.listSync()) {
          if (ent is File && ent.path.toLowerCase().endsWith('.jpg')) {
            final fileName = ent.uri.pathSegments.last;
            if (isHdSidecarName(fileName)) continue;
            final slotId = fileName.substring(0, fileName.length - 4);
            if (!progress050100Project.photoMeta.containsKey(slotId)) {
              progress050100Project.photoMeta[slotId] = PhotoMeta(
                hasGps: false,
                time: ent.lastModifiedSync(),
              );
              p050MetaRepaired = true;
            }
          }
        }
      }
    } catch (_) {}
    if (!had050Tanggal || p050MetaRepaired) {
      _writeProgress050100ToDisk();
    }

    _invalidateSavedPeriodsCache();
    _invalidatePhotoCache();
    _saveWorkspaceSyncState();
    _loadRoomTemplates();
    initHistoryBaseline();
  }

  /// Beralih ruang kerja (workspace & direktori foto) ke akun pengguna baru.
  /// Memastikan foto dan data antar akun terisolasi 100% dan tidak bercampur.
  Future<void> switchUserWorkspace(AppUser? newUser) async {
    flushPendingSaves();
    _cloudWorkspaceSyncTimer?.cancel();
    _saveProjectDebounceTimer?.cancel();
    _saveRehabDebounceTimer?.cancel();
    _saveCustomDebounceTimer?.cancel();
    _saveDailyDocDebounceTimer?.cancel();
    _saveProgress050100DebounceTimer?.cancel();
    _historySnapshotTimer?.cancel();

    _workspaceThumbnailCache.clear();
    _invalidateSavedPeriodsCache();
    _invalidatePhotoCache();
    _lastCloudSyncNotice = '';
    _isCloudPhotoSyncing = false;
    _cloudSyncTotalPhotos = 0;
    _cloudSyncDonePhotos = 0;
    _cloudSyncStatusMessage = '';
    _lastWorkspaceSyncedAt = null;
    try {
      PaintingBinding.instance.imageCache.clear();
      PaintingBinding.instance.imageCache.clearLiveImages();
    } catch (_) {}
    _undoStack.clear();
    _redoStack.clear();

    currentUser = newUser;
    _lastWorkspaceLoadedUserId = newUser?.id;

    if (newUser != null) {
      _migrateLegacyDataIfNeeded(newUser);
    }

    _loadUserWorkspaceData();
    incrementPhotoVersion();
    notifyListeners();
  }

  void _seedDefaultUsersIfEmpty() {
    if (localUsers.isEmpty) {
      localUsers = [
        AppUser(
          id: 'superadmin-1',
          username: 'superadmin',
          password: 'superadmin123',
          displayName: 'Super Administrator',
          role: 'superadmin',
        ),
        AppUser(
          id: 'admin-1',
          username: 'admin',
          password: 'admin123',
          displayName: 'Administrator',
          role: 'admin',
        ),
        AppUser(
          id: 'user-1',
          username: 'user',
          password: 'user123',
          displayName: 'Pelaksana Lapangan',
          role: 'user',
        ),
      ];
      return;
    }
    // Pastikan akun superadmin selalu tersedia bagi instalasi lama
    if (!localUsers.any((u) => u.isSuperAdmin)) {
      localUsers.insert(
        0,
        AppUser(
          id: 'superadmin-1',
          username: 'superadmin',
          password: 'superadmin123',
          displayName: 'Super Administrator',
          role: 'superadmin',
        ),
      );
    }
  }

  void _loadAuthConfig() {
    final j = _safeReadJson('auth_config.json');
    if (j is Map<String, dynamic> || j is Map) {
      try {
        final loadedScript = (j['appsScriptUrl'] as String? ?? '').trim();
        appsScriptUrl =
            loadedScript.isNotEmpty && sheetsService.isValidUrl(loadedScript)
                ? loadedScript
                : kDefaultAppsScriptUrl;

        final loadedFb = (j['firebaseDbUrl'] as String? ?? '').trim();
        firebaseDbUrl =
            loadedFb.isNotEmpty && FirebaseService.isValidDbUrl(loadedFb)
                ? loadedFb
                : kDefaultFirebaseDbUrl;
        firebaseAuthToken = j['firebaseAuthToken'] as String? ?? '';
        if (j['sessionExpiresAt'] is String) {
          try {
            sessionExpiresAt = DateTime.parse(j['sessionExpiresAt'] as String);
          } catch (_) {}
        }
        if (j['currentUser'] is Map) {
          final uMap = Map<String, dynamic>.from(j['currentUser'] as Map);
          lastUsername = uMap['username'] as String? ?? '';
          final expires = sessionExpiresAt;
          // Pertahankan sesi login aktif selama 30 hari tanpa perlu login ulang
          if (expires == null || DateTime.now().isBefore(expires)) {
            currentUser = AppUser.fromJson(uMap);
          } else {
            currentUser = null; // Sesi 30 hari telah kedaluwarsa
          }
        } else {
          currentUser = null;
        }
        if (j['localUsers'] is List) {
          localUsers = (j['localUsers'] as List)
              .whereType<Map>()
              .map((e) => AppUser.fromJson(Map<String, dynamic>.from(e)))
              .toList();
        }
        if (j['deletedSubmissionIds'] is List) {
          deletedSubmissionIds.addAll(
            (j['deletedSubmissionIds'] as List).map((e) => e.toString()),
          );
        }
        if (j['readSubmissionIds'] is List) {
          readSubmissionIds.addAll(
            (j['readSubmissionIds'] as List).map((e) => e.toString()),
          );
        }
        if (j['cloudSubmissions'] is List) {
          cloudSubmissions = (j['cloudSubmissions'] as List)
              .whereType<Map>()
              .map(
                (e) => CloudSubmission.fromJson(Map<String, dynamic>.from(e)),
              )
              .where((s) => !deletedSubmissionIds.contains(s.id))
              .toList();
        }
        if (j['pendingSyncQueue'] is List) {
          pendingSyncQueue = (j['pendingSyncQueue'] as List)
              .whereType<Map>()
              .map(
                (e) => PendingSyncTask.fromJson(Map<String, dynamic>.from(e)),
              )
              .toList();
        }
        if (j['photoFingerprints'] is Map) {
          _photoFingerprints = (j['photoFingerprints'] as Map)
              .map((k, v) => MapEntry(k.toString(), v.toString()));
        }
        _currentDeviceId = (j['currentDeviceId'] as String? ?? '').trim();
        _currentDeviceName = (j['currentDeviceName'] as String? ?? '').trim();
        _currentSessionToken =
            (j['currentSessionToken'] as String? ?? '').trim();
        final kickedMsg = (j['sessionKickedMessage'] as String? ?? '').trim();
        _sessionKickedMessage = kickedMsg.isEmpty ? null : kickedMsg;
        if (currentUser == null) {
          _currentSessionToken = '';
        }
        _legacyMigratedTo = (j['legacyMigratedTo'] as String? ?? '').trim();
        if (j['lastWorkspaceSyncedAt'] is String) {
          try {
            _lastWorkspaceSyncedAt =
                DateTime.parse(j['lastWorkspaceSyncedAt'] as String);
          } catch (_) {}
        }
        isSpreadsheetMerged = j.containsKey('isSpreadsheetMerged')
            ? (j['isSpreadsheetMerged'] == true)
            : true;
      } catch (_) {}
    }
    if (_currentDeviceId.isEmpty) {
      _currentDeviceId =
          'dev_${DateTime.now().millisecondsSinceEpoch}_${math.Random().nextInt(999999)}';
    }
    _seedDefaultUsersIfEmpty();
    saveAuthConfig();
  }

  void saveAuthConfig() {
    _safeWriteJson('auth_config.json', {
      'appsScriptUrl': appsScriptUrl,
      'firebaseDbUrl': firebaseDbUrl,
      'firebaseAuthToken': firebaseAuthToken,
      'sessionExpiresAt': sessionExpiresAt?.toIso8601String(),
      'currentUser': currentUser?.toJson(),
      'localUsers': localUsers.map((e) => e.toJson()).toList(),
      'deletedSubmissionIds': deletedSubmissionIds.toList(),
      'readSubmissionIds': readSubmissionIds.toList(),
      'cloudSubmissions': cloudSubmissions.map((e) => e.toJson()).toList(),
      'pendingSyncQueue': pendingSyncQueue.map((e) => e.toJson()).toList(),
      'photoFingerprints': _photoFingerprints,
      'currentDeviceId': _currentDeviceId,
      'currentDeviceName': _currentDeviceName,
      'currentSessionToken': _currentSessionToken,
      'sessionKickedMessage': _sessionKickedMessage ?? '',
      'legacyMigratedTo': _legacyMigratedTo,
      'lastWorkspaceSyncedAt': _lastWorkspaceSyncedAt?.toIso8601String(),
      'isSpreadsheetMerged': isSpreadsheetMerged,
    });
  }

  void beginCustomRevitalisasi(CustomProgram cp) {
    save(); // simpan proyek utama sebelum pindah ke custom
    _standbyMainProjectJson = jsonEncode(project.toJson());
    activeCustomRevitId = cp.id;
    photoDir.createSync(recursive: true);
    if (cp.revitalisasiData != null) {
      project = Project.fromJson(cp.revitalisasiData!);
    }
    _currentSnapshot = _takeSnapshot();
    notifyListeners();
  }

  void endCustomRevitalisasi() {
    if (activeCustomRevitId == null) return;
    save();
    activeCustomRevitId = null;
    final pData = _safeReadJson('project.json');
    if (pData is Map) {
      project = Project.fromJson(Map<String, dynamic>.from(pData));
    } else if (_standbyMainProjectJson.isNotEmpty) {
      try {
        project = Project.fromJson(jsonDecode(_standbyMainProjectJson));
      } catch (_) {}
    }
    _currentSnapshot = _takeSnapshot();
    notifyListeners();
  }

  void scheduleSaveProject() {
    _mainDirty = true;
    _saveProjectDebounceTimer?.cancel();
    _saveProjectDebounceTimer = Timer(const Duration(milliseconds: 300), () {
      _writeProjectToDisk();
    });
  }

  void _writeProjectToDisk() {
    if (!_hasDir || _project == null) return;
    if (activeCustomRevitId != null) {
      final idx = customPrograms.indexWhere((e) => e.id == activeCustomRevitId);
      if (idx >= 0) {
        customPrograms[idx].revitalisasiData = project.toJson();
        customPrograms[idx].updatedAt = DateTime.now();
        scheduleSaveCustom();
        return;
      }
    }
    _safeWriteJson('project.json', project.toJson());
  }

  void save() {
    _mainDirty = true;
    _writeProjectToDisk();
  }

  void scheduleSaveRehab() {
    _rehabDirty = true;
    _saveRehabDebounceTimer?.cancel();
    _saveRehabDebounceTimer = Timer(const Duration(milliseconds: 300), () {
      _writeRehabToDisk();
    });
  }

  void _writeRehabToDisk() {
    _safeWriteJson('rehab_project.json', rehabProject.toJson());
  }

  void saveRehab() {
    _rehabDirty = true;
    _writeRehabToDisk();
  }

  void scheduleSaveCustom() {
    _customDirty = true;
    _saveCustomDebounceTimer?.cancel();
    _saveCustomDebounceTimer = Timer(const Duration(milliseconds: 300), () {
      _writeCustomToDisk();
    });
  }

  void _writeCustomToDisk() {
    _safeWriteJson(
      'custom_programs.json',
      customPrograms.map((e) => e.toJson()).toList(),
    );
  }

  void saveCustomPrograms() {
    _customDirty = true;
    _writeCustomToDisk();
  }

  void scheduleSaveDailyDoc() {
    _saveDailyDocDebounceTimer?.cancel();
    _saveDailyDocDebounceTimer = Timer(const Duration(milliseconds: 300), () {
      _writeDailyDocToDisk();
    });
  }

  void _writeDailyDocToDisk() {
    _safeWriteJson('daily_doc_project.json', dailyDocProject.toJson());
  }

  void scheduleWorkspaceSync({
    Duration delay = const Duration(milliseconds: 2200),
    bool markEdited = true,
  }) {
    if (markEdited) {
      _markLocalWorkspaceEdited();
    }
    if (isFirebaseConfigured && currentUser != null) {
      _cloudWorkspaceSyncTimer?.cancel();
      _cloudWorkspaceSyncTimer = Timer(delay, () {
        unawaited(syncWorkspaceToCloud());
      });
    }
  }

  void saveDailyDoc({bool immediate = false}) {
    if (immediate) {
      _saveDailyDocDebounceTimer?.cancel();
      _writeDailyDocToDisk();
    } else {
      scheduleSaveDailyDoc();
    }
    scheduleWorkspaceSync(
      delay: Duration(milliseconds: immediate ? 600 : 2500),
    );
  }

  void scheduleSaveProgress050100() {
    _saveProgress050100DebounceTimer?.cancel();
    _saveProgress050100DebounceTimer =
        Timer(const Duration(milliseconds: 300), () {
      _writeProgress050100ToDisk();
    });
  }

  void _writeProgress050100ToDisk() {
    _safeWriteJson(
        'progress_050100_project.json', progress050100Project.toJson());
  }

  void saveProgress050100({bool immediate = false}) {
    if (immediate) {
      _saveProgress050100DebounceTimer?.cancel();
      _writeProgress050100ToDisk();
    } else {
      scheduleSaveProgress050100();
    }
    scheduleWorkspaceSync(
      delay: Duration(milliseconds: immediate ? 600 : 2500),
    );
  }

  /// Memastikan semua data tertunda langsung tertulis ke disk sebelum proses penting.
  void flushPendingSaves() {
    _saveProjectDebounceTimer?.cancel();
    _saveRehabDebounceTimer?.cancel();
    _saveCustomDebounceTimer?.cancel();
    _saveDailyDocDebounceTimer?.cancel();
    _saveProgress050100DebounceTimer?.cancel();
    _cloudWorkspaceSyncTimer?.cancel();
    if (!_hasDir || _project == null) return;
    _writeProjectToDisk();
    _writeRehabToDisk();
    _writeCustomToDisk();
    _writeDailyDocToDisk();
    _writeProgress050100ToDisk();
  }

  _StoreSnapshot _takeSnapshot() {
    if (_mainDirty || _cachedMainProjectJson.isEmpty) {
      if (activeCustomRevitId != null) {
        final idx =
            customPrograms.indexWhere((e) => e.id == activeCustomRevitId);
        if (idx >= 0) {
          customPrograms[idx].revitalisasiData = project.toJson();
        }
      } else {
        _standbyMainProjectJson = jsonEncode(project.toJson());
      }
      _cachedMainProjectJson = _standbyMainProjectJson;
      _mainDirty = false;
    }
    if (_rehabDirty || _cachedRehabJson.isEmpty) {
      _cachedRehabJson = jsonEncode(rehabProject.toJson());
      _rehabDirty = false;
    }
    if (_customDirty || _cachedCustomJson.isEmpty) {
      _cachedCustomJson =
          jsonEncode(customPrograms.map((e) => e.toJson()).toList());
      _customDirty = false;
    }
    return _StoreSnapshot(
      mainProjectJson: _cachedMainProjectJson,
      rehabJson: _cachedRehabJson,
      customJson: _cachedCustomJson,
    );
  }

  void _applySnapshot(_StoreSnapshot snap) {
    _cachedMainProjectJson = snap.mainProjectJson;
    _cachedRehabJson = snap.rehabJson;
    _cachedCustomJson = snap.customJson;
    _mainDirty = false;
    _rehabDirty = false;
    _customDirty = false;
    _standbyMainProjectJson = snap.mainProjectJson;
    rehabProject = RehabProject.fromJson(
      jsonDecode(snap.rehabJson) as Map<String, dynamic>,
    );
    final rawCustom = jsonDecode(snap.customJson);
    if (rawCustom is List) {
      customPrograms = rawCustom
          .whereType<Map>()
          .map((e) => CustomProgram.fromJson(Map<String, dynamic>.from(e)))
          .toList();
    }

    if (activeCustomRevitId != null) {
      final idx = customPrograms.indexWhere((e) => e.id == activeCustomRevitId);
      if (idx >= 0 && customPrograms[idx].revitalisasiData != null) {
        project = Project.fromJson(customPrograms[idx].revitalisasiData!);
      } else {
        activeCustomRevitId = null;
        project = Project.fromJson(
          jsonDecode(snap.mainProjectJson) as Map<String, dynamic>,
        );
      }
    } else {
      project = Project.fromJson(
        jsonDecode(snap.mainProjectJson) as Map<String, dynamic>,
      );
    }

    if (_hasDir) {
      File('${userDir.path}/project.json').writeAsStringSync(snap.mainProjectJson);
      saveRehab();
      saveCustomPrograms();

      // Sinkronkan status file foto di disk dengan photoMeta snapshot
      try {
        final scope = _scopeForDir(photoDir);
        for (int i = 0; i < cfg.sheets.length; i++) {
          for (final s in activeSlotsForSheet(i)) {
            final f = photoFile(s);
            final bak = File('${f.path}.undo_bak');
            if (project.photoMeta.containsKey(s.id)) {
              if (!f.existsSync() && bak.existsSync()) {
                try {
                  bak.renameSync(f.path);
                } catch (_) {}
              }
              if (f.existsSync()) {
                markWorkspacePhotoChanged(
                  scope: scope,
                  fileName: '${s.id}.jpg',
                  file: f,
                );
              }
            } else {
              if (f.existsSync()) {
                try {
                  f.renameSync(bak.path);
                } catch (_) {}
                markWorkspacePhotoDeleted(
                  scope: scope,
                  fileName: '${s.id}.jpg',
                );
              }
            }
            FileImage(f).evict();
          }
        }
        scheduleWorkspaceSync();
      } catch (_) {}
    }
    _invalidatePhotoCache();
    _invalidateSavedPeriodsCache();
    _photoVersion++;
    historyRevision++;
  }

  /// Inisialisasi baseline riwayat Undo/Redo setelah data dimuat (dipanggil oleh `init()` atau test).
  void initHistoryBaseline() {
    _undoStack.clear();
    _redoStack.clear();
    _mainDirty = true;
    _rehabDirty = true;
    _customDirty = true;
    _currentSnapshot = _takeSnapshot();
    _lastCheckpointAt = DateTime.fromMillisecondsSinceEpoch(0);
  }

  void _recordHistory({bool forceCheckpoint = false}) {
    final base = _currentSnapshot;
    final next = _takeSnapshot();
    if (base == null) {
      _currentSnapshot = next;
      return;
    }
    if (next == base) return;

    _redoStack.clear();
    final now = DateTime.now();
    if (forceCheckpoint ||
        _undoStack.isEmpty ||
        now.difference(_lastCheckpointAt) >=
            const Duration(milliseconds: 1200)) {
      _undoStack.add(base);
      if (_undoStack.length > _maxHistory) {
        _undoStack.removeAt(0);
      }
      _lastCheckpointAt = now;
    }
    _currentSnapshot = next;
  }

  /// Urungkan perubahan terakhir (Undo).
  bool undo() {
    if (_undoStack.isEmpty) return false;
    final current = _takeSnapshot();
    _redoStack.add(current);
    final prev = _undoStack.removeLast();
    _applySnapshot(prev);
    _currentSnapshot = prev;
    _lastCheckpointAt = DateTime.fromMillisecondsSinceEpoch(0);
    notifyListeners();
    return true;
  }

  /// Ulangi perubahan yang baru dibatalkan (Redo).
  bool redo() {
    if (_redoStack.isEmpty) return false;
    final current = _takeSnapshot();
    _undoStack.add(current);
    if (_undoStack.length > _maxHistory) {
      _undoStack.removeAt(0);
    }
    final next = _redoStack.removeLast();
    _applySnapshot(next);
    _currentSnapshot = next;
    _lastCheckpointAt = DateTime.fromMillisecondsSinceEpoch(0);
    notifyListeners();
    return true;
  }

  Project _defaultRevitalisasiProject() {
    final now = DateTime.now();
    final s = cfg.school;
    return Project(
      school: s[0],
      npsn: s[1],
      kab: s[2],
      prov: s[3],
      ketua: cfg.ketua,
      pengawas: cfg.pengawas,
      minggu: 1,
      bulan: 1,
      mulai: DateTime(now.year, now.month, now.day - (now.weekday - 1)),
      toolsMaster: [...cfg.tools],
      materialsMaster: [...cfg.materials],
    );
  }

  /// Kembalikan proyek Revitalisasi (identitas, ruang, harian) ke template awal.
  void resetRevitalisasiToDefault() {
    project = _defaultRevitalisasiProject();
    historyRevision++;
    changed(forceCheckpoint: true);
  }

  /// Kembalikan proyek Rehabilitasi (identitas SPK, Kurva S, bobot, harian) ke template awal.
  void resetRehabToDefault({String? customProgramId}) {
    if (customProgramId != null) {
      final idx = customPrograms.indexWhere((e) => e.id == customProgramId);
      if (idx >= 0) {
        final cp = customPrograms[idx];
        final fresh = RehabProject();
        fresh.namaPekerjaan = cp.name;
        if (cp.institution.isNotEmpty) fresh.lokasi = cp.institution;
        cp.rehabilitasiData = fresh.toJson();
        cp.updatedAt = DateTime.now();
        historyRevision++;
        customChanged(forceCheckpoint: true);
      }
      return;
    }
    rehabProject = RehabProject();
    historyRevision++;
    rehabChanged(forceCheckpoint: true);
  }

  /// Kembalikan kolom, baris, & slot foto Custom Bebas ke template awal.
  void resetCustomFreeToDefault(String customProgramId) {
    final idx = customPrograms.indexWhere((e) => e.id == customProgramId);
    if (idx < 0) return;
    final cp = customPrograms[idx];
    cp.customData = CustomFormatData(
      leaderName: currentUser?.displayName ?? '',
    ).toJson();
    cp.updatedAt = DateTime.now();
    historyRevision++;
    customChanged(forceCheckpoint: true);
  }

  /// Kembalikan seluruh template aplikasi (Revitalisasi, Rehabilitasi, & isi Custom)
  /// ke setelan awal pabrik tanpa menghapus akun login/URL Spreadsheet.
  void resetAllTemplatesToDefault({bool deletePhotos = false}) {
    if (activeCustomRevitId == null) {
      project = _defaultRevitalisasiProject();
    } else {
      _standbyMainProjectJson =
          jsonEncode(_defaultRevitalisasiProject().toJson());
    }
    rehabProject = RehabProject();
    for (final cp in customPrograms) {
      if (cp.templateType == 'rehabilitasi') {
        final r = RehabProject();
        r.namaPekerjaan = cp.name;
        if (cp.institution.isNotEmpty) r.lokasi = cp.institution;
        cp.rehabilitasiData = r.toJson();
      } else if (cp.templateType == 'revitalisasi') {
        final p = _defaultRevitalisasiProject();
        p.school = cp.institution.isNotEmpty ? cp.institution : cp.name;
        cp.revitalisasiData = p.toJson();
        if (activeCustomRevitId == cp.id) {
          project = p;
        }
      } else {
        cp.customData = CustomFormatData(
          leaderName: currentUser?.displayName ?? '',
        ).toJson();
      }
      cp.updatedAt = DateTime.now();
    }
    if (deletePhotos && _hasDir) {
      for (final d in [
        photoDir,
        rehabPhotoDir,
      ]) {
        if (d.existsSync()) {
          for (final ent in d.listSync()) {
            if (ent is File && ent.path.toLowerCase().endsWith('.jpg')) {
              try {
                ent.deleteSync();
              } catch (_) {}
            }
          }
        }
      }
    }
    save();
    saveRehab();
    saveCustomPrograms();
    _invalidatePhotoCache();
    _invalidateSavedPeriodsCache();
    _photoVersion++;
    historyRevision++;
    _recordHistory(forceCheckpoint: true);
    notifyListeners();
  }

  void changed({bool forceCheckpoint = false}) {
    scheduleSaveProject();
    _recordHistory(forceCheckpoint: forceCheckpoint);
    scheduleWorkspaceSync(
      delay: Duration(milliseconds: forceCheckpoint ? 600 : 2500),
    );
    notifyListeners();
  }

  void rehabChanged({bool forceCheckpoint = false}) {
    scheduleSaveRehab();
    _recordHistory(forceCheckpoint: forceCheckpoint);
    scheduleWorkspaceSync(
      delay: Duration(milliseconds: forceCheckpoint ? 600 : 2500),
    );
    notifyListeners();
  }

  void customChanged({bool forceCheckpoint = false}) {
    scheduleSaveCustom();
    _recordHistory(forceCheckpoint: forceCheckpoint);
    scheduleWorkspaceSync(
      delay: Duration(milliseconds: forceCheckpoint ? 600 : 2500),
    );
    notifyListeners();
  }

  // ---------- Template Ruangan (Revitalisasi & Rehabilitasi) ----------
  void _loadRoomTemplates() {
    userRoomTemplates.clear();
    if (!_hasDir) return;
    final file = File('${userDir.path}/room_templates.json');
    if (!file.existsSync()) return;
    try {
      final raw = jsonDecode(file.readAsStringSync());
      if (raw is List) {
        userRoomTemplates = raw
            .whereType<Map>()
            .map((e) => RoomTemplate.fromJson(Map<String, dynamic>.from(e)))
            .toList();
      }
    } catch (_) {}
  }

  void saveRoomTemplates() {
    if (!_hasDir) return;
    try {
      final file = File('${userDir.path}/room_templates.json');
      file.writeAsStringSync(
        jsonEncode(userRoomTemplates.map((e) => e.toJson()).toList()),
      );
    } catch (_) {}
  }

  List<RoomTemplate> getRevitalisasiTemplates() {
    return [
      ...userRoomTemplates.where((t) => t.programType == 'revitalisasi'),
      ...RoomTemplate.defaultRevitalisasiPresets(),
    ];
  }

  List<RoomTemplate> getRehabilitasiTemplates() {
    return [
      ...userRoomTemplates.where((t) => t.programType == 'rehabilitasi'),
      ...RoomTemplate.defaultRehabilitasiPresets(),
    ];
  }

  void saveCurrentRoomsAsTemplate(String name, {String description = ''}) {
    final trim = name.trim();
    if (trim.isEmpty) return;
    final tpl = RoomTemplate(
      id: 'tpl_revit_${DateTime.now().millisecondsSinceEpoch}',
      name: trim,
      programType: 'revitalisasi',
      createdAt: DateTime.now(),
      description: description.trim(),
      revitRooms: project.rooms,
    );
    userRoomTemplates.insert(0, tpl);
    saveRoomTemplates();
    notifyListeners();
  }

  void saveCurrentRehabLabelsAsTemplate(String name, List<String> labels,
      {String description = ''}) {
    final trim = name.trim();
    if (trim.isEmpty || labels.isEmpty) return;
    final tpl = RoomTemplate(
      id: 'tpl_rehab_${DateTime.now().millisecondsSinceEpoch}',
      name: trim,
      programType: 'rehabilitasi',
      createdAt: DateTime.now(),
      description: description.trim(),
      rehabPhotoLabels: labels,
    );
    userRoomTemplates.insert(0, tpl);
    saveRoomTemplates();
    notifyListeners();
  }

  bool deleteUserRoomTemplate(String templateId) {
    final before = userRoomTemplates.length;
    userRoomTemplates.removeWhere((t) => t.id == templateId && !t.isPreset);
    if (userRoomTemplates.length != before) {
      saveRoomTemplates();
      notifyListeners();
      return true;
    }
    return false;
  }

  void applyRoomTemplate(RoomTemplate template, {bool append = false}) {
    if (template.programType == 'revitalisasi' && template.revitRooms != null) {
      if (append) {
        final existingNames =
            project.rooms.map((r) => r.name.toLowerCase()).toSet();
        for (final r in template.revitRooms!) {
          var candidateName = r.name;
          var count = 2;
          while (existingNames.contains(candidateName.toLowerCase())) {
            candidateName = '${r.name} ($count)';
            count++;
          }
          existingNames.add(candidateName.toLowerCase());
          project.rooms.add(RoomConfig(
            id: 'r_${DateTime.now().microsecondsSinceEpoch}_${math.Random().nextInt(9999)}',
            name: candidateName,
            views: List<String>.from(r.views),
          ));
        }
      } else {
        project.rooms = template.revitRooms!.map((r) => r.copy()).toList();
      }
      changed(forceCheckpoint: true);
    } else if (template.programType == 'rehabilitasi' &&
        template.rehabPhotoLabels != null) {
      if (append) {
        final current = List<String>.from(rehabProject.photoLabels);
        for (final l in template.rehabPhotoLabels!) {
          if (!current.contains(l)) {
            current.add(l);
          }
        }
        rehabProject.photoLabels = current;
      } else {
        rehabProject.photoLabels =
            List<String>.from(template.rehabPhotoLabels!);
      }
      rehabChanged(forceCheckpoint: true);
    }
  }

  // ---------- ruang & slot dinamis ----------
  List<RoomConfig> get rooms => project.rooms;

  List<Slot> activeSlotsForSheet(int dayIdx) {
    final baseSheet = cfg.sheets[dayIdx];
    final baseSlots = baseSheet.slots;
    final roomItems = <String>[];
    for (final r in project.rooms) {
      for (final v in r.views) {
        roomItems.add('${r.name} $v'.trim());
      }
    }
    final result = <Slot>[];
    for (var i = 0; i < baseSlots.length && i < roomItems.length; i++) {
      result.add(baseSlots[i].copyWith(label: roomItems[i]));
    }
    if (roomItems.length > baseSlots.length) {
      for (var i = baseSlots.length; i < roomItems.length; i++) {
        final prefix = baseSheet.name;
        final slotNum = (i + 1).toString().padLeft(2, '0');
        result.add(Slot(
          '${prefix}_$slotNum',
          roomItems[i],
          'xl/media/slot_${prefix}_$slotNum.jpeg',
          1.92,
        ));
      }
    }
    return result;
  }

  void updateRooms(List<RoomConfig> newRooms) {
    project.rooms = newRooms;
    changed(forceCheckpoint: true);
  }

  void renameRoom(String id, String newName) {
    final trim = newName.trim();
    if (trim.isEmpty) return;
    for (final r in project.rooms) {
      if (r.id == id) {
        r.name = trim;
        break;
      }
    }
    changed(forceCheckpoint: true);
  }

  void addRoom(String name, [List<String>? views]) {
    final trim = name.trim();
    if (trim.isEmpty) return;
    final newId = 'r_${DateTime.now().microsecondsSinceEpoch}';
    project.rooms.add(RoomConfig(
      id: newId,
      name: trim,
      views: views ??
          [
            '(TAMPAK DEPAN)',
            '(TAMPAK SAMPING)',
            '(TAMPAK BELAKANG)',
            '(TAMPAK DALAM)',
          ],
    ));
    changed(forceCheckpoint: true);
  }

  void deleteRoom(String id) {
    if (project.rooms.length <= 1) return;
    project.rooms.removeWhere((r) => r.id == id);
    changed(forceCheckpoint: true);
  }

  void addViewToRoom(String roomId, String viewName) {
    final trim = viewName.trim();
    if (trim.isEmpty) return;
    for (final r in project.rooms) {
      if (r.id == roomId) {
        r.views.add(trim.startsWith('(') ? trim : '($trim)');
        break;
      }
    }
    changed(forceCheckpoint: true);
  }

  void renameViewInRoom(String roomId, int viewIdx, String newName) {
    final trim = newName.trim();
    if (trim.isEmpty) return;
    for (final r in project.rooms) {
      if (r.id == roomId && viewIdx >= 0 && viewIdx < r.views.length) {
        r.views[viewIdx] = trim.startsWith('(') ? trim : '($trim)';
        break;
      }
    }
    changed(forceCheckpoint: true);
  }

  void deleteViewFromRoom(String roomId, int viewIdx) {
    for (final r in project.rooms) {
      if (r.id == roomId && viewIdx >= 0 && viewIdx < r.views.length) {
        if (r.views.length <= 1) return;
        r.views.removeAt(viewIdx);
        break;
      }
    }
    changed(forceCheckpoint: true);
  }

  void resetRooms() {
    project.rooms = RoomConfig.defaultRooms();
    changed(forceCheckpoint: true);
    flushPendingSaves();
  }

  // ---------- tanda tangan ----------
  File get ttdKetuaFile => File('${photoDir.path}/ttd_ketua.jpg');
  File get ttdPengawasFile => File('${photoDir.path}/ttd_pengawas.jpg');

  bool get hasTtdKetua => ttdKetuaFile.existsSync();
  bool get hasTtdPengawas => ttdPengawasFile.existsSync();

  Future<void> setTtdKetua(Uint8List rawBytes) async {
    final png = await normalizeSignatureBytes(rawBytes);
    final pngFile = File('${photoDir.path}/ttd_ketua.png');
    pngFile.writeAsBytesSync(png);

    final decoded = img.decodeImage(png);
    if (decoded != null) {
      final whiteBg = img.Image(width: decoded.width, height: decoded.height);
      img.fill(whiteBg, color: img.ColorRgb8(255, 255, 255));
      img.compositeImage(whiteBg, decoded);
      await FileImage(ttdKetuaFile).evict();
      ttdKetuaFile.writeAsBytesSync(img.encodeJpg(whiteBg, quality: 92));
    } else {
      await FileImage(ttdKetuaFile).evict();
      ttdKetuaFile.writeAsBytesSync(png);
    }
    markWorkspacePhotoChanged(
      scope: _scopeForDir(photoDir),
      fileName: 'ttd_ketua.jpg',
      file: ttdKetuaFile,
    );
    project.sigKetuaMode = 'custom';
    changed();
  }

  void clearTtdKetua() {
    project.sigKetuaMode = 'none';
    changed();
  }

  void resetTtdKetua() {
    project.sigKetuaMode = 'default';
    changed();
  }

  Future<void> setTtdPengawas(Uint8List rawBytes) async {
    final png = await normalizeSignatureBytes(rawBytes);
    final pngFile = File('${photoDir.path}/ttd_pengawas.png');
    pngFile.writeAsBytesSync(png);

    final decoded = img.decodeImage(png);
    if (decoded != null) {
      final whiteBg = img.Image(width: decoded.width, height: decoded.height);
      img.fill(whiteBg, color: img.ColorRgb8(255, 255, 255));
      img.compositeImage(whiteBg, decoded);
      await FileImage(ttdPengawasFile).evict();
      ttdPengawasFile.writeAsBytesSync(img.encodeJpg(whiteBg, quality: 92));
    } else {
      await FileImage(ttdPengawasFile).evict();
      ttdPengawasFile.writeAsBytesSync(png);
    }
    markWorkspacePhotoChanged(
      scope: _scopeForDir(photoDir),
      fileName: 'ttd_pengawas.jpg',
      file: ttdPengawasFile,
    );
    project.sigPengawasMode = 'custom';
    changed();
  }

  void clearTtdPengawas() {
    project.sigPengawasMode = 'none';
    changed();
  }

  void resetTtdPengawas() {
    project.sigPengawasMode = 'default';
    changed();
  }

  // ---------- foto ----------
  bool _fileExistsCached(String path) {
    final activeDirPath = _hasDir ? userDir.path : '';
    if (_photoPresenceCacheDir != activeDirPath) {
      _photoPresenceCache.clear();
      _photoPresenceCacheDir = activeDirPath;
    }
    final cached = _photoPresenceCache[path];
    if (cached != null && cached.exists) return true;
    final f = File(path);
    try {
      if (f.existsSync()) {
        final stat = f.statSync();
        if (stat.size > 0) {
          _photoPresenceCache[path] = (
            exists: true,
            version: stat.modified.millisecondsSinceEpoch,
          );
          return true;
        }
      }
    } catch (_) {}
    return false;
  }

  File photoFile(Slot s) => File('${photoDir.path}/${s.id}.jpg');
  bool hasPhoto(Slot s) {
    final path = '${photoDir.path}/${s.id}.jpg';
    final exists = _fileExistsCached(path);
    if (!exists) return false;
    // Auto-repair: jika file foto fisik ada di disk namun metadata belum tercatat di photoMeta,
    // langsung daftarkan agar foto tidak pernah dianggap hilang saat update atau relog.
    if (!project.photoMeta.containsKey(s.id)) {
      final cachedVer = _photoPresenceCache[path]?.version ?? 0;
      project.photoMeta[s.id] = PhotoMeta(
        hasGps: false,
        time: cachedVer > 0
            ? DateTime.fromMillisecondsSinceEpoch(cachedVer)
            : DateTime.now(),
      );
    }
    return true;
  }

  int photoCount(SheetCfg sh) {
    final dayIdx = cfg.sheets.indexOf(sh);
    final slots = dayIdx >= 0 ? activeSlotsForSheet(dayIdx) : sh.slots;
    return slots.where(hasPhoto).length;
  }

  PhotoMeta? photoMetaOf(Slot s) => project.photoMeta[s.id];

  int nonGpsPhotoCount(SheetCfg sh) {
    final dayIdx = cfg.sheets.indexOf(sh);
    final slots = dayIdx >= 0 ? activeSlotsForSheet(dayIdx) : sh.slots;
    return slots
        .where((s) => hasPhoto(s) && (photoMetaOf(s)?.hasGps != true))
        .length;
  }

  /// Daftar peringatan kelengkapan + ringkasan jumlah foto untuk hari ke-[index] (0 = Senin .. 6 = Minggu).
  ({int foto, int nonGps, int slotTotal, List<String> warnings}) daySummary(
      int index) {
    final d = project.days[index];
    final slots = activeSlotsForSheet(index);
    final actCount = d.acts.where((a) => a.text.trim().isNotEmpty).length;
    final workerCount = d.workers.fold<int>(0, (s, w) => s + w.count);
    int foto = 0;
    int nonGps = 0;
    for (final s in slots) {
      if (hasPhoto(s)) {
        foto++;
        if (photoMetaOf(s)?.hasGps != true) nonGps++;
      }
    }

    final issues = <String>[];
    if (actCount == 0) issues.add('belum ada kegiatan');
    if (workerCount == 0) issues.add('jumlah pekerja nol');
    if (slots.isNotEmpty && foto < slots.length) {
      issues.add('foto belum penuh ($foto/${slots.length})');
    }
    if (nonGps > 0) {
      issues.add('$nonGps foto tanpa GPS');
    }
    return (
      foto: foto,
      nonGps: nonGps,
      slotTotal: slots.length,
      warnings: issues,
    );
  }

  /// Daftar peringatan kelengkapan untuk hari ke-[index] (0 = Senin .. 6 = Minggu).
  List<String> dayWarnings(int index) => daySummary(index).warnings;

  /// Helper terpusat: utamakan native Skia (`renderStampedPhotoRgba`) + JPEG Isolate cepat (~0.4-0.8s),
  /// fallback otomatis ke pure-Dart `prepareWatermarkedPhoto` / `normalizeImageBytes`.
  Future<Uint8List> _encodeSlotBytes(
    Uint8List raw,
    double aspect, {
    WatermarkData? wm,
    CropRect? crop,
  }) async {
    WatermarkData? resolvedWm = wm;
    Uint8List? mapTile = wm?.mapTileBytes;

    final stampPayload = wm != null
        ? GpsStampPayload(
            lat: wm.lat,
            lng: wm.lng,
            time: wm.time,
            address: wm.address,
            fallbackArea: wm.schoolName,
            note: wm.note,
            rotation: wm.rotation,
          )
        : null;

    // Fast path: 1-pass native Skia C++ decode + EXIF + crop + GPS stamp + Isolate JPEG encode
    final nativeRgba = await renderStampedPhotoRgba(
      rawBytes: raw,
      aspect: aspect,
      stamp: stampPayload,
      mapTileBytes: mapTile,
      cropLeft: crop?.left,
      cropTop: crop?.top,
      cropWidth: crop?.width,
      isFit: crop?.isFit ?? false,
    );
    if (nativeRgba != null) {
      return Isolate.run(
        () => _encodeRgbaJpeg(
          nativeRgba.rgba,
          nativeRgba.width,
          nativeRgba.height,
        ),
      );
    }

    if (wm != null && wm.overlayPng == null && stampPayload != null) {
      final targetSize = photoTargetSize(aspect, longSide: kPhotoLongSide);
      final overlay = await renderGpsStampOverlayPng(
        targetW: targetSize.w,
        targetH: targetSize.h,
        stamp: stampPayload,
        mapTileBytes: mapTile,
      );
      if (overlay != null) {
        resolvedWm = wm.copyWith(mapTileBytes: mapTile, overlayPng: overlay);
      }
    }

    Future<Uint8List> runIsolate(Uint8List src) => resolvedWm != null
        ? Isolate.run(
            () => prepareWatermarkedPhoto(src, aspect, resolvedWm!, crop))
        : Isolate.run(() => preparePhoto(src, aspect, crop));

    final isJpeg = raw.length >= 2 && raw[0] == 0xFF && raw[1] == 0xD8;
    if (isJpeg) {
      try {
        return await runIsolate(raw);
      } catch (_) {}
    }
    final normalized = await normalizeImageBytes(raw);
    return runIsolate(normalized);
  }

  /// Pangkas sesuai rasio bingkai Excel (atau CropRect manual), kecilkan, simpan sebagai JPEG (tanpa GPS / dari galeri).
  Future<void> setPhoto(Slot s, Uint8List raw,
      {CropRect? crop, double? aspect}) async {
    final photoAspect = aspect ?? s.aspect;
    final out = await _encodeSlotBytes(raw, photoAspect, crop: crop);
    final file = photoFile(s);
    await FileImage(file).evict();
    await file.writeAsBytes(out);
    _invalidatePhotoCache(file.path);
    _invalidateSavedPeriodsCache('weeks_revit');
    markWorkspacePhotoChanged(
      scope: _scopeForDir(photoDir),
      fileName: '${s.id}.jpg',
      file: file,
    );
    project.photoMeta[s.id] = PhotoMeta(hasGps: false, time: DateTime.now());
    save();
    changed(forceCheckpoint: true);
  }

  /// Proses foto kamera ber-GPS di isolate (bakeOrientation -> crop tengah -> gambar watermark -> encode JPEG)
  /// dan simpan metadata GPS ke project.json.
  Future<void> setCameraPhoto(Slot s, Uint8List raw, WatermarkData wm,
      {CropRect? crop, double? aspect}) async {
    final photoAspect = aspect ?? s.aspect;
    final out = await _encodeSlotBytes(raw, photoAspect, wm: wm, crop: crop);
    final file = photoFile(s);
    await FileImage(file).evict();
    await file.writeAsBytes(out);
    _invalidatePhotoCache(file.path);
    _invalidateSavedPeriodsCache('weeks_revit');
    markWorkspacePhotoChanged(
      scope: _scopeForDir(photoDir),
      fileName: '${s.id}.jpg',
      file: file,
    );
    project.photoMeta[s.id] = PhotoMeta(
      hasGps: true,
      lat: wm.lat,
      lng: wm.lng,
      accuracy: wm.accuracy,
      address: wm.address,
      time: wm.time,
    );
    save();
    changed(forceCheckpoint: true);
  }

  int _photoVersion = 0;
  int get photoVersionCounter => _photoVersion;
  void incrementPhotoVersion({bool notify = true}) {
    _photoVersion++;
    _invalidatePhotoCache();
    if (notify) notifyListeners();
  }

  int photoVersion(Slot s) {
    final path = '${photoDir.path}/${s.id}.jpg';
    if (!_fileExistsCached(path)) return 0;
    return _photoPresenceCache[path]?.version ?? _photoVersion;
  }

  void removePhoto(Slot s) {
    final f = photoFile(s);
    try {
      FileImage(f).evict();
      PaintingBinding.instance.imageCache.clear();
      PaintingBinding.instance.imageCache.clearLiveImages();
    } catch (_) {}
    if (f.existsSync()) {
      try {
        final bak = File('${f.path}.undo_bak');
        if (bak.existsSync()) bak.deleteSync();
        f.renameSync(bak.path);
      } catch (_) {
        try {
          f.deleteSync();
        } catch (_) {}
      }
    }
    try {
      if (f.existsSync()) f.deleteSync();
    } catch (_) {}
    markWorkspacePhotoDeleted(
      scope: _scopeForDir(photoDir),
      fileName: '${s.id}.jpg',
    );
    project.photoMeta.remove(s.id);
    incrementPhotoVersion();
    changed(forceCheckpoint: true);
  }

  /// Reset semua foto pada 1 hari tertentu di Revitalisasi
  Future<void> resetDayPhotos(int sheetIndex) async {
    final scope = _scopeForDir(photoDir);
    for (final s in activeSlotsForSheet(sheetIndex)) {
      final f = photoFile(s);
      try {
        FileImage(f).evict();
      } catch (_) {}
      if (f.existsSync()) {
        try {
          f.deleteSync();
        } catch (_) {}
      }
      final bak = File('${f.path}.undo_bak');
      if (bak.existsSync()) {
        try {
          bak.deleteSync();
        } catch (_) {}
      }
      markWorkspacePhotoDeleted(scope: scope, fileName: '${s.id}.jpg');
      project.photoMeta.remove(s.id);
    }
    try {
      PaintingBinding.instance.imageCache.clear();
      PaintingBinding.instance.imageCache.clearLiveImages();
    } catch (_) {}
    incrementPhotoVersion();
    changed(forceCheckpoint: true);
  }

  /// Reset semua foto 1 minggu penuh di Revitalisasi
  Future<void> resetAllRevitalisasiPhotos() async {
    final scope = _scopeForDir(photoDir);
    for (int i = 0; i < cfg.sheets.length; i++) {
      for (final s in activeSlotsForSheet(i)) {
        final f = photoFile(s);
        try {
          FileImage(f).evict();
        } catch (_) {}
        if (f.existsSync()) {
          try {
            f.deleteSync();
          } catch (_) {}
        }
        final bak = File('${f.path}.undo_bak');
        if (bak.existsSync()) {
          try {
            bak.deleteSync();
          } catch (_) {}
        }
        markWorkspacePhotoDeleted(scope: scope, fileName: '${s.id}.jpg');
        project.photoMeta.remove(s.id);
      }
    }
    try {
      PaintingBinding.instance.imageCache.clear();
      PaintingBinding.instance.imageCache.clearLiveImages();
    } catch (_) {}
    incrementPhotoVersion();
    changed(forceCheckpoint: true);
  }

  /// Simpan foto slot (lengkap dengan watermark GPS) ke Galeri HP pengguna & folder berkas HP.
  Future<bool> savePhotoToGallery(Slot s) async {
    final file = photoFile(s);
    if (!file.existsSync()) return false;
    final cleanSchool =
        project.school.replaceAll(RegExp(r'[^\w\s-]'), '').trim();
    final cleanSlot = s.label.replaceAll(RegExp(r'[^\w\s-]'), '').trim();
    final customName = 'GPS_${cleanSchool}_${cleanSlot}_${s.id}.jpg';
    return saveFileToDeviceGallery(file, customName: customName);
  }

  /// Hitung jumlah foto aktif pada proyek Revitalisasi.
  int countAllRevitPhotos({int? singleDayIndex}) {
    if (!_hasDir) return 0;
    if (singleDayIndex != null) {
      return activeSlotsForSheet(singleDayIndex).where(hasPhoto).length;
    }
    int total = 0;
    for (int i = 0; i < cfg.sheets.length; i++) {
      total += activeSlotsForSheet(i).where(hasPhoto).length;
    }
    return total;
  }

  /// Simpan foto ke direktori arbitrer (digunakan oleh Revitalisasi, Rehabilitasi, & Custom).
  Future<void> saveSlotPhotoToDir(
    Directory targetDir,
    String slotId,
    Uint8List raw,
    double aspect, {
    WatermarkData? wm,
    CropRect? crop,
  }) async {
    await targetDir.create(recursive: true);
    final file = File('${targetDir.path}/$slotId.jpg');
    final out = await _encodeSlotBytes(raw, aspect, wm: wm, crop: crop);
    try {
      await FileImage(file).evict();
    } catch (_) {}
    await file.writeAsBytes(out, flush: true);
    _invalidatePhotoCache(file.path);
    _invalidateSavedPeriodsCache();

    markWorkspacePhotoChanged(
      scope: _scopeForDir(targetDir),
      fileName: '$slotId.jpg',
      file: file,
    );
    scheduleWorkspaceSync(delay: const Duration(milliseconds: 600));

    // Buat sidecar HD/export secara background agar ekspor berikutnya instan tanpa re-encoding
    unawaited(() async {
      try {
        final sc = hdSidecarFile(file);
        final scBytes = await Isolate.run(
          () => resizeJpegBytesForExport(out, 1600, 88),
        );
        await sc.writeAsBytes(scBytes);
      } catch (error, stackTrace) {
        debugPrint('Gagal membuat sidecar foto HD: $error\n$stackTrace');
      }
    }());

    incrementPhotoVersion();
  }

  /// Hapus foto dari direktori arbitrer sekaligus mencatat tombstone agar sinkron lintas HP.
  Future<void> deleteSlotPhotoFromDir(Directory targetDir, String slotId) async {
    final files = [
      File('${targetDir.path}/$slotId.jpg'),
      File('${targetDir.path}/${slotId}_raw.jpg'),
      File('${targetDir.path}/${slotId}_hd.jpg'),
    ];
    for (final f in files) {
      try {
        await FileImage(f).evict();
      } catch (_) {}
      if (f.existsSync()) {
        try {
          f.deleteSync();
        } catch (_) {}
      }
    }
    try {
      PaintingBinding.instance.imageCache.clear();
      PaintingBinding.instance.imageCache.clearLiveImages();
    } catch (_) {}

    markWorkspacePhotoDeleted(
      scope: _scopeForDir(targetDir),
      fileName: '$slotId.jpg',
    );
    _invalidatePhotoCache();
    _invalidateSavedPeriodsCache();
    scheduleWorkspaceSync(delay: const Duration(milliseconds: 2000));
    incrementPhotoVersion();
  }

  /// Resolusi & kualitas ekspor foto: HD memakai 2560px dan JPEG kualitas 95 untuk hasil cetak ultra-tajam
  /// dengan optimasi single-pass dan cache sidecar instan tanpa decode berulang.
  static (int, int) resolveExportResolution(ExportSizeConfig size) {
    final isHd = size.preset == 'hd' || size.scalePercent >= 100;
    final maxW = isHd ? 2560 : math.min(size.maxWidth, 1280);
    final qual = isHd ? 95 : math.min(size.jpegQuality, 82);
    return (maxW, qual);
  }

  // ---------- ekspor ----------
  /// Hasilkan file .xlsx dan kembalikan path-nya.
  /// Jika [singleDayIndex] diisi (0..6), hanya sheet hari tersebut yang diekspor.
  Future<String> exportXlsx({
    int? singleDayIndex,
    ExportSizeConfig size = ExportSizeConfig.hd,
    Project? overrideProject,
    String? overridePhotoDir,
  }) async {
    flushPendingSaves();
    final tpl =
        (await rootBundle.load('assets/template.xlsx')).buffer.asUint8List();
    final cfgRaw = cfg.raw;
    final p = overrideProject ?? project;
    final proj = p.toJson();
    final dir = overridePhotoDir ?? photoDir.path;
    final expRes = resolveExportResolution(size);
    final maxW = expRes.$1;
    final qual = expRes.$2;
    final maxBytes = size.maxFileBytes;
    final bytes = await Isolate.run(
      () => XlsxFiller.build(
        tpl,
        cfgRaw,
        proj,
        dir,
        singleDayIndex: singleDayIndex,
        exportMaxWidth: maxW,
        exportJpegQuality: qual,
        maxFileBytes: maxBytes,
      ),
    );
    final out = await getTemporaryDirectory();
    final String fileName;
    if (singleDayIndex != null) {
      final dt = p.dateOf(singleDayIndex);
      final tglStr =
          '${dt.day.toString().padLeft(2, '0')}_${dt.month.toString().padLeft(2, '0')}_${dt.year}';
      final hari = hariNama[singleDayIndex].toUpperCase();
      fileName =
          'REVITALISASI_MINGGU_${p.minggu}_H${singleDayIndex + 1}_${hari}_$tglStr';
    } else {
      final dt = p.dateOf(0);
      final tglStr =
          '${dt.day.toString().padLeft(2, '0')}_${dt.month.toString().padLeft(2, '0')}_${dt.year}';
      fileName = 'REVITALISASI_MINGGU_${p.minggu}_LENGKAP_$tglStr';
    }
    final path = '${out.path}/$fileName.xlsx';
    File(path).writeAsBytesSync(bytes);
    return path;
  }

  /// Hasilkan file .pdf resmi (Data Harian + Dokumentasi Foto) dan kembalikan path-nya.
  Future<String> exportPdf({
    int? singleDayIndex,
    ExportSizeConfig size = ExportSizeConfig.hd,
    Project? overrideProject,
    String? overridePhotoDir,
  }) async {
    flushPendingSaves();
    final tpl =
        (await rootBundle.load('assets/template.xlsx')).buffer.asUint8List();
    final cfgRaw = cfg.raw;
    final p = overrideProject ?? project;
    final proj = p.toJson();
    final dir = overridePhotoDir ?? photoDir.path;
    final expRes = resolveExportResolution(size);
    final maxW = expRes.$1;
    final qual = expRes.$2;
    final maxBytes = size.maxFileBytes;
    final bytes = await Isolate.run(
      () => PdfFiller.build(
        tpl,
        cfgRaw,
        proj,
        dir,
        singleDayIndex: singleDayIndex,
        exportMaxWidth: maxW,
        exportJpegQuality: qual,
        maxFileBytes: maxBytes,
      ),
    );
    final out = await getTemporaryDirectory();
    final String fileName;
    if (singleDayIndex != null) {
      final dt = p.dateOf(singleDayIndex);
      final tglStr =
          '${dt.day.toString().padLeft(2, '0')}_${dt.month.toString().padLeft(2, '0')}_${dt.year}';
      final hari = hariNama[singleDayIndex].toUpperCase();
      fileName =
          'REVITALISASI_MINGGU_${p.minggu}_H${singleDayIndex + 1}_${hari}_$tglStr';
    } else {
      final dt = p.dateOf(0);
      final tglStr =
          '${dt.day.toString().padLeft(2, '0')}_${dt.month.toString().padLeft(2, '0')}_${dt.year}';
      fileName = 'REVITALISASI_MINGGU_${p.minggu}_LENGKAP_$tglStr';
    }
    final path = '${out.path}/$fileName.pdf';
    File(path).writeAsBytesSync(bytes);
    return path;
  }

  /// Hitung jumlah foto aktif pada modul Rehabilitasi.
  int countAllRehabPhotos({
    int? singleDayIndex,
    String? overridePhotoDir,
  }) {
    if (overridePhotoDir == null && !_hasDir) return 0;
    final dirPath = overridePhotoDir ?? rehabPhotoDir.path;
    final directory = Directory(dirPath);
    if (!directory.existsSync()) return 0;
    final files = directory.listSync(followLinks: false).whereType<File>();
    final dayPattern = singleDayIndex != null
        ? RegExp('^rehab_H${singleDayIndex + 1}_\\d+\\.jpg\$')
        : RegExp(r'^rehab_H\d+_\d+\.jpg$');
    return files
        .where((file) => dayPattern.hasMatch(file.uri.pathSegments.last))
        .length;
  }

  /// Ekspor laporan Rehabilitasi ke file Excel `.xlsx`.
  Future<String> exportRehabXlsx({
    int? singleDayIndex,
    ExportSizeConfig size = ExportSizeConfig.hd,
    RehabProject? overrideProject,
    String? overridePhotoDir,
  }) async {
    flushPendingSaves();
    final p = overrideProject ?? rehabProject;
    final rawJson = p.toJson();
    final dir = overridePhotoDir ?? rehabPhotoDir.path;
    final expRes = resolveExportResolution(size);
    final maxW = expRes.$1;
    final qual = expRes.$2;
    final maxBytes = size.maxFileBytes;
    final bytes = await Isolate.run(
      () => RehabXlsxFiller.build(
        rawJson,
        dir,
        singleDayIndex: singleDayIndex,
        exportMaxWidth: maxW,
        exportJpegQuality: qual,
        maxFileBytes: maxBytes,
      ),
    );
    final out = await getTemporaryDirectory();
    final String fileName;
    if (singleDayIndex != null) {
      final dt = p.dateOf(singleDayIndex);
      final tglStr =
          '${dt.day.toString().padLeft(2, '0')}_${dt.month.toString().padLeft(2, '0')}_${dt.year}';
      final hari = hariNama[singleDayIndex].toLowerCase();
      fileName = 'rehabilitasi harian_${hari}_$tglStr';
    } else {
      final dt = p.dateOf(0);
      final tglStr =
          '${dt.day.toString().padLeft(2, '0')}_${dt.month.toString().padLeft(2, '0')}_${dt.year}';
      fileName = 'rehabilitasi harian_minggu_${p.minggu}_lengkap_$tglStr';
    }
    final path = '${out.path}/$fileName.xlsx';
    File(path).writeAsBytesSync(bytes);
    return path;
  }

  /// Ekspor laporan Rehabilitasi ke file `.pdf` lengkap (Laporan Harian + Dokumentasi Harian).
  Future<String> exportRehabPdf({
    int? singleDayIndex,
    ExportSizeConfig size = ExportSizeConfig.hd,
    RehabProject? overrideProject,
    String? overridePhotoDir,
  }) async {
    flushPendingSaves();
    final p = overrideProject ?? rehabProject;
    final rawJson = p.toJson();
    final dir = overridePhotoDir ?? rehabPhotoDir.path;
    final expRes = resolveExportResolution(size);
    final maxW = expRes.$1;
    final qual = expRes.$2;
    final maxBytes = size.maxFileBytes;
    final bytes = await Isolate.run(
      () => RehabPdfFiller.build(
        rawJson,
        dir,
        singleDayIndex: singleDayIndex,
        exportMaxWidth: maxW,
        exportJpegQuality: qual,
        maxFileBytes: maxBytes,
      ),
    );
    final out = await getTemporaryDirectory();
    final String fileName;
    if (singleDayIndex != null) {
      final dt = p.dateOf(singleDayIndex);
      final tglStr =
          '${dt.day.toString().padLeft(2, '0')}_${dt.month.toString().padLeft(2, '0')}_${dt.year}';
      final hari = hariNama[singleDayIndex].toLowerCase();
      fileName = 'rehabilitasi harian_${hari}_$tglStr';
    } else {
      final dt = p.dateOf(0);
      final tglStr =
          '${dt.day.toString().padLeft(2, '0')}_${dt.month.toString().padLeft(2, '0')}_${dt.year}';
      fileName = 'rehabilitasi harian_minggu_${p.minggu}_lengkap_$tglStr';
    }
    final path = '${out.path}/$fileName.pdf';
    File(path).writeAsBytesSync(bytes);
    return path;
  }

  /// Ekspor dokumen khusus Pengawas untuk 1 progres stage tertentu (0%, 50%, atau 100%) ke format PDF.
  Future<String> exportRehabSingleProgressPdf({
    required int stagePct,
    int dayIndex = 0,
    ExportSizeConfig size = ExportSizeConfig.hd,
    RehabProject? overrideProject,
    String? overridePhotoDir,
  }) async {
    final p = overrideProject ?? rehabProject;
    final dir = overridePhotoDir ?? rehabPhotoDir.path;
    final expRes = resolveExportResolution(size);
    final maxW = expRes.$1;
    final qual = expRes.$2;
    final maxBytes = size.maxFileBytes;
    final res = await Isolate.run(
      () => RehabPdfFiller.buildSingleProgressStagePdf(
        p.toJson(),
        dir,
        stagePct,
        singleDayIndex: dayIndex,
        exportMaxWidth: maxW,
        exportJpegQuality: qual,
        maxFileBytes: maxBytes,
      ),
    );
    final out = await getTemporaryDirectory();
    final dt = p.dateOf(dayIndex);
    final tglStr =
        '${dt.day.toString().padLeft(2, '0')}_${dt.month.toString().padLeft(2, '0')}_${dt.year}';
    final hari = hariNama[dayIndex.clamp(0, 6)].toLowerCase();
    final fileName = '$stagePct%-Pengawas_${hari}_$tglStr';
    final path = '${out.path}/$fileName.pdf';
    File(path).writeAsBytesSync(res);
    return path;
  }

  /// Ekspor dokumen khusus Pengawas untuk 1 progres stage tertentu (0%, 50%, atau 100%) ke format Excel .xlsx.
  Future<String> exportRehabSingleProgressXlsx({
    required int stagePct,
    int dayIndex = 0,
    ExportSizeConfig size = ExportSizeConfig.hd,
    RehabProject? overrideProject,
    String? overridePhotoDir,
  }) async {
    final p = overrideProject ?? rehabProject;
    final dir = overridePhotoDir ?? rehabPhotoDir.path;
    final expRes = resolveExportResolution(size);
    final maxW = expRes.$1;
    final qual = expRes.$2;
    final maxBytes = size.maxFileBytes;
    final bytes = await Isolate.run(
      () => RehabXlsxFiller.buildSingleProgressStageXlsx(
        p,
        dir,
        stagePct,
        dayIndex: dayIndex,
        exportMaxWidth: maxW,
        exportJpegQuality: qual,
        maxFileBytes: maxBytes,
      ),
    );
    final out = await getTemporaryDirectory();
    final dt = p.dateOf(dayIndex);
    final tglStr =
        '${dt.day.toString().padLeft(2, '0')}_${dt.month.toString().padLeft(2, '0')}_${dt.year}';
    final hari = hariNama[dayIndex.clamp(0, 6)].toLowerCase();
    final fileName = '$stagePct%-Pengawas_${hari}_$tglStr';
    final path = '${out.path}/$fileName.xlsx';
    File(path).writeAsBytesSync(bytes);
    return path;
  }

  /// Ekspor dokumen khusus Pengawas Progres 0%, 50%, dan 100% ke format PDF.
  Future<String> exportRehabProgress0_50_100Pdf({
    int dayIndex = 0,
    ExportSizeConfig size = ExportSizeConfig.hd,
    RehabProject? overrideProject,
    String? overridePhotoDir,
  }) async {
    final p = overrideProject ?? rehabProject;
    final dir = overridePhotoDir ?? rehabPhotoDir.path;
    final expRes = resolveExportResolution(size);
    final maxW = expRes.$1;
    final qual = expRes.$2;
    final maxBytes = size.maxFileBytes;
    final res = await Isolate.run(
      () => RehabPdfFiller.buildProgress0_50_100(
        p.toJson(),
        dir,
        singleDayIndex: dayIndex,
        exportMaxWidth: maxW,
        exportJpegQuality: qual,
        maxFileBytes: maxBytes,
      ),
    );
    final out = await getTemporaryDirectory();
    final dt = p.dateOf(dayIndex);
    final tglStr =
        '${dt.day.toString().padLeft(2, '0')}_${dt.month.toString().padLeft(2, '0')}_${dt.year}';
    final hari = hariNama[dayIndex.clamp(0, 6)].toLowerCase();
    final fileName = '0_50_100-Pengawas_${hari}_$tglStr';
    final path = '${out.path}/$fileName.pdf';
    File(path).writeAsBytesSync(res);
    return path;
  }

  /// Ekspor dokumen khusus Pengawas Progres 0%, 50%, dan 100% ke format Excel .xlsx.
  Future<String> exportRehabProgress0_50_100Xlsx({
    int dayIndex = 0,
    ExportSizeConfig size = ExportSizeConfig.hd,
    RehabProject? overrideProject,
    String? overridePhotoDir,
  }) async {
    final p = overrideProject ?? rehabProject;
    final dir = overridePhotoDir ?? rehabPhotoDir.path;
    final expRes = resolveExportResolution(size);
    final maxW = expRes.$1;
    final qual = expRes.$2;
    final maxBytes = size.maxFileBytes;
    final bytes = await Isolate.run(
      () => RehabXlsxFiller.buildProgress0_50_100(
        p,
        dir,
        dayIndex: dayIndex,
        exportMaxWidth: maxW,
        exportJpegQuality: qual,
        maxFileBytes: maxBytes,
      ),
    );
    final out = await getTemporaryDirectory();
    final dt = p.dateOf(dayIndex);
    final tglStr =
        '${dt.day.toString().padLeft(2, '0')}_${dt.month.toString().padLeft(2, '0')}_${dt.year}';
    final hari = hariNama[dayIndex.clamp(0, 6)].toLowerCase();
    final fileName = '0_50_100-Pengawas_${hari}_$tglStr';
    final path = '${out.path}/$fileName.xlsx';
    File(path).writeAsBytesSync(bytes);
    return path;
  }

  /// Ekspor 3 dokumen fisik Pengawas (0%, 50%, dan 100%) sekaligus ke 3 berkas file Excel terpisah.
  Future<List<String>> exportRehabAll3StagesXlsx({
    int dayIndex = 0,
    ExportSizeConfig size = ExportSizeConfig.hd,
    RehabProject? overrideProject,
    String? overridePhotoDir,
  }) async {
    final stages = [0, 50, 100];
    final tasks = stages.map(
      (pct) => exportRehabSingleProgressXlsx(
        stagePct: pct,
        dayIndex: dayIndex,
        size: size,
        overrideProject: overrideProject,
        overridePhotoDir: overridePhotoDir,
      ),
    );
    return Future.wait(tasks);
  }

  /// Ekspor 3 dokumen fisik Pengawas (0%, 50%, dan 100%) sekaligus ke 3 berkas file PDF terpisah.
  Future<List<String>> exportRehabAll3StagesPdf({
    int dayIndex = 0,
    ExportSizeConfig size = ExportSizeConfig.hd,
    RehabProject? overrideProject,
    String? overridePhotoDir,
  }) async {
    final stages = [0, 50, 100];
    final tasks = stages.map(
      (pct) => exportRehabSingleProgressPdf(
        stagePct: pct,
        dayIndex: dayIndex,
        size: size,
        overrideProject: overrideProject,
        overridePhotoDir: overridePhotoDir,
      ),
    );
    return Future.wait(tasks);
  }

  /// Hitung foto terpasang pada Custom Program berbasis format bebas.
  int countCustomPhotos(CustomProgram cp, {String? overridePhotoDir}) {
    if (overridePhotoDir == null && !_hasDir) return 0;
    final data = CustomFormatData.fromJson(cp.customData ?? {});
    final dirPath = overridePhotoDir ?? customPhotoDir(cp.id).path;
    int total = 0;
    for (var i = 0; i < data.photoLabels.length; i++) {
      if (File('$dirPath/custom_${cp.id}_${i + 1}.jpg').existsSync()) {
        total++;
      }
    }
    return total;
  }

  /// Ekspor Custom Program berbasis format bebas ke Excel `.xlsx`.
  Future<String> exportCustomXlsx(
    CustomProgram cp, {
    ExportSizeConfig size = ExportSizeConfig.hd,
    String? overridePhotoDir,
  }) async {
    final rawJson = cp.toJson();
    final dir = overridePhotoDir ?? customPhotoDir(cp.id).path;
    final expRes = resolveExportResolution(size);
    final maxW = expRes.$1;
    final qual = expRes.$2;
    final maxBytes = size.maxFileBytes;
    final bytes = await Isolate.run(
      () => CustomReportFiller.buildXlsx(
        rawJson,
        dir,
        exportMaxWidth: maxW,
        exportJpegQuality: qual,
        maxFileBytes: maxBytes,
      ),
    );
    final out = await getTemporaryDirectory();
    final safeName = cp.name.replaceAll(RegExp(r'[^\w-]+'), '_').toUpperCase();
    final now = DateTime.now();
    final tglStr =
        '${now.day.toString().padLeft(2, '0')}_${now.month.toString().padLeft(2, '0')}_${now.year}';
    final path = '${out.path}/CUSTOM_${safeName}_$tglStr.xlsx';
    File(path).writeAsBytesSync(bytes);
    return path;
  }

  /// Ekspor Custom Program berbasis format bebas ke `.pdf`.
  Future<String> exportCustomPdf(
    CustomProgram cp, {
    ExportSizeConfig size = ExportSizeConfig.hd,
    String? overridePhotoDir,
  }) async {
    final rawJson = cp.toJson();
    final dir = overridePhotoDir ?? customPhotoDir(cp.id).path;
    final expRes = resolveExportResolution(size);
    final maxW = expRes.$1;
    final qual = expRes.$2;
    final maxBytes = size.maxFileBytes;
    final bytes = await Isolate.run(
      () => CustomReportFiller.buildPdf(
        rawJson,
        dir,
        exportMaxWidth: maxW,
        exportJpegQuality: qual,
        maxFileBytes: maxBytes,
      ),
    );
    final out = await getTemporaryDirectory();
    final safeName = cp.name.replaceAll(RegExp(r'[^\w-]+'), '_').toUpperCase();
    final now = DateTime.now();
    final tglStr =
        '${now.day.toString().padLeft(2, '0')}_${now.month.toString().padLeft(2, '0')}_${now.year}';
    final path = '${out.path}/CUSTOM_${safeName}_$tglStr.pdf';
    File(path).writeAsBytesSync(bytes);
    return path;
  }

  /// Ekspor Dokumentasi Harian ke Excel `.xlsx`
  Future<String> exportDailyDocXlsx({
    ExportSizeConfig size = ExportSizeConfig.hd,
    DailyDocProject? overrideProject,
    String? overridePhotoDir,
  }) async {
    final p = overrideProject ?? dailyDocProject;
    final dir = overridePhotoDir ?? dailyDocPhotoDir.path;
    final expRes = resolveExportResolution(size);
    final maxW = expRes.$1;
    final qual = expRes.$2;
    final maxBytes = size.maxFileBytes;
    final bytes = await Isolate.run(
      () => DailyDocXlsxFiller.build(
        p,
        dir,
        exportMaxWidth: maxW,
        exportJpegQuality: qual,
        maxFileBytes: maxBytes,
      ),
    );
    final out = await getTemporaryDirectory();
    final safeName = p.pekerjaan.replaceAll(RegExp(r'[^\w-]+'), '_').toUpperCase();
    final now = DateTime.now();
    final tglStr =
        '${now.day.toString().padLeft(2, '0')}_${now.month.toString().padLeft(2, '0')}_${now.year}';
    final path = '${out.path}/DOK_HARIAN_${safeName}_$tglStr.xlsx';
    File(path).writeAsBytesSync(bytes);
    return path;
  }

  /// Ekspor Dokumentasi Harian ke `.pdf`
  Future<String> exportDailyDocPdf({
    ExportSizeConfig size = ExportSizeConfig.hd,
    DailyDocProject? overrideProject,
    String? overridePhotoDir,
  }) async {
    final p = overrideProject ?? dailyDocProject;
    final dir = overridePhotoDir ?? dailyDocPhotoDir.path;
    final expRes = resolveExportResolution(size);
    final maxW = expRes.$1;
    final qual = expRes.$2;
    final maxBytes = size.maxFileBytes;
    final bytes = await Isolate.run(
      () => DailyDocPdfFiller.build(
        p,
        dir,
        exportMaxWidth: maxW,
        exportJpegQuality: qual,
        maxFileBytes: maxBytes,
      ),
    );
    final out = await getTemporaryDirectory();
    final safeName = p.pekerjaan.replaceAll(RegExp(r'[^\w-]+'), '_').toUpperCase();
    final now = DateTime.now();
    final tglStr =
        '${now.day.toString().padLeft(2, '0')}_${now.month.toString().padLeft(2, '0')}_${now.year}';
    final path = '${out.path}/DOK_HARIAN_${safeName}_$tglStr.pdf';
    File(path).writeAsBytesSync(bytes);
    return path;
  }

  /// Ekspor Dokumentasi 0% 50% 100% ke Excel `.xlsx`
  Future<String> exportProgress050100Xlsx({
    ExportSizeConfig size = ExportSizeConfig.hd,
    Progress050100Project? overrideProject,
    String? overridePhotoDir,
  }) async {
    final p = overrideProject ?? progress050100Project;
    final dir = overridePhotoDir ?? progress050100PhotoDir.path;
    final expRes = resolveExportResolution(size);
    final maxW = expRes.$1;
    final qual = expRes.$2;
    final maxBytes = size.maxFileBytes;
    final bytes = await Isolate.run(
      () => Progress050100XlsxFiller.build(
        p,
        dir,
        exportMaxWidth: maxW,
        exportJpegQuality: qual,
        maxFileBytes: maxBytes,
      ),
    );
    final out = await getTemporaryDirectory();
    final safeName = p.pekerjaan.replaceAll(RegExp(r'[^\w-]+'), '_').toUpperCase();
    final now = DateTime.now();
    final tglStr =
        '${now.day.toString().padLeft(2, '0')}_${now.month.toString().padLeft(2, '0')}_${now.year}';
    final path = '${out.path}/DOK_0_50_100_${safeName}_$tglStr.xlsx';
    File(path).writeAsBytesSync(bytes);
    return path;
  }

  /// Ekspor Dokumentasi 0% 50% 100% ke `.pdf`
  Future<String> exportProgress050100Pdf({
    ExportSizeConfig size = ExportSizeConfig.hd,
    Progress050100Project? overrideProject,
    String? overridePhotoDir,
  }) async {
    final p = overrideProject ?? progress050100Project;
    final dir = overridePhotoDir ?? progress050100PhotoDir.path;
    final expRes = resolveExportResolution(size);
    final maxW = expRes.$1;
    final qual = expRes.$2;
    final maxBytes = size.maxFileBytes;
    final bytes = await Isolate.run(
      () => Progress050100PdfFiller.build(
        p,
        dir,
        exportMaxWidth: maxW,
        exportJpegQuality: qual,
        maxFileBytes: maxBytes,
      ),
    );
    final out = await getTemporaryDirectory();
    final safeName = p.pekerjaan.replaceAll(RegExp(r'[^\w-]+'), '_').toUpperCase();
    final now = DateTime.now();
    final tglStr =
        '${now.day.toString().padLeft(2, '0')}_${now.month.toString().padLeft(2, '0')}_${now.year}';
    final path = '${out.path}/DOK_0_50_100_${safeName}_$tglStr.pdf';
    File(path).writeAsBytesSync(bytes);
    return path;
  }

  // ---------- Autentikasi, Manajemen User & Custom Program ----------
  void setAppsScriptUrl(String url) {
    appsScriptUrl = sheetsService.normalizeScriptUrl(url);
    saveAuthConfig();
    notifyListeners();
  }

  void setFirebaseConfig({required String dbUrl, String authToken = ''}) {
    firebaseDbUrl = FirebaseService.normalizeDbUrl(dbUrl);
    firebaseAuthToken = authToken.trim();
    saveAuthConfig();
    notifyListeners();
  }

  void setSpreadsheetMerged(bool value) {
    if (isSpreadsheetMerged == value) return;
    isSpreadsheetMerged = value;
    saveAuthConfig();
    notifyListeners();
  }

  void resetToDefaultProject() {
    final now = DateTime.now();
    final s = cfg.school;
    project = Project(
      school: s[0],
      npsn: s[1],
      kab: s[2],
      prov: s[3],
      ketua: cfg.ketua,
      pengawas: cfg.pengawas,
      minggu: 1,
      bulan: 1,
      mulai: DateTime(now.year, now.month, now.day - (now.weekday - 1)),
      toolsMaster: [...cfg.tools],
      materialsMaster: [...cfg.materials],
    );
    rehabProject = RehabProject();
    customPrograms = [];
    save();
    saveRehab();
    saveCustomPrograms();
    initHistoryBaseline();
    notifyListeners();
  }

  static const int _maxInlineWorkspaceThumbs = 120;
  static const int _maxInlineWorkspaceThumbBytes = 900 * 1024;

  String _photoManifestKey(String scope, String fileName) => '$scope::$fileName';

  ({String scope, String fileName})? _parsePhotoManifestKey(String key) {
    final idx = key.indexOf('::');
    if (idx <= 0 || idx + 2 >= key.length) return null;
    return (
      scope: key.substring(0, idx),
      fileName: key.substring(idx + 2),
    );
  }

  String _sanitizeSegment(String raw) =>
      raw.replaceAll(RegExp(r'[^a-zA-Z0-9_\-\.]'), '_');

  static const _archiveSpecs = [
    (folder: 'weeks_revit', scopePrefix: 'week_revit', thumbPrefix: 'wrevit__'),
    (folder: 'weeks_rehab', scopePrefix: 'week_rehab', thumbPrefix: 'wrehab__'),
    (
      folder: 'days_daily_doc',
      scopePrefix: 'daily_doc_date',
      thumbPrefix: 'dday__',
    ),
    (
      folder: 'days_050100',
      scopePrefix: 'p050100_date',
      thumbPrefix: 'pday__',
    ),
  ];

  String _scopeForDir(Directory dir) {
    if (!_hasDir) return 'revit';
    final path = dir.path.replaceAll('\\', '/');
    final uPath = userDir.path.replaceAll('\\', '/');
    if (path == '$uPath/photos') return 'revit';
    if (path == '$uPath/rehab_photos') return 'rehab';
    if (path == '$uPath/daily_doc_photos') return 'daily_doc';
    if (path == '$uPath/progress_050100_photos') return 'p050100';
    final customPrefix = '$uPath/custom_photos/';
    if (path.startsWith(customPrefix)) {
      final id = path.substring(customPrefix.length);
      if (id.isNotEmpty) return 'custom/$id';
    }
    for (final spec in _archiveSpecs) {
      final prefix = '$uPath/${spec.folder}/';
      if (path.startsWith(prefix) && path.endsWith('/photos')) {
        final key = path.substring(prefix.length, path.length - 7);
        if (key.isNotEmpty) return '${spec.scopePrefix}/$key';
      }
    }
    return 'revit';
  }

  Directory? _dirForPhotoScope(String scope) {
    if (!_hasDir) return null;
    if (scope == 'revit') return mainPhotoDir;
    if (scope == 'rehab') return rehabPhotoDir;
    if (scope == 'daily_doc') return dailyDocPhotoDir;
    if (scope == 'p050100') return progress050100PhotoDir;
    if (scope.startsWith('custom/')) {
      final id = scope.substring(7);
      if (id.isEmpty || id.contains('..') || id.contains('/')) return null;
      return customPhotoDir(id);
    }
    for (final spec in _archiveSpecs) {
      final prefix = '${spec.scopePrefix}/';
      if (scope.startsWith(prefix)) {
        final key = scope.substring(prefix.length);
        if (key.isEmpty || key.contains('..') || key.contains('/')) return null;
        return Directory('${userDir.path}/${spec.folder}/$key/photos');
      }
    }
    return null;
  }

  void _copyManifestMetadata({
    required String fromScope,
    required String toScope,
    required String fileName,
    required File targetFile,
  }) {
    final src = _workspacePhotoManifest[_photoManifestKey(fromScope, fileName)];
    if (src == null || src['deleted'] == true) return;
    final dstKey = _photoManifestKey(toScope, fileName);
    try {
      final fp = _fileFingerprint(targetFile);
      final driveId = src['driveId']?.toString() ?? '';
      _workspacePhotoManifest[dstKey] = {
        'fp': fp,
        if (driveId.isNotEmpty) 'driveId': driveId,
        'updatedAt': DateTime.now().toIso8601String(),
        'deleted': false,
      };
    } catch (_) {}
  }

  void markWorkspacePhotoChanged({
    required String scope,
    required String fileName,
    File? file,
    String? driveId,
  }) {
    final key = _photoManifestKey(scope, fileName);
    _seededSampleFingerprints.remove(key);
    final fp = file != null && file.existsSync() ? _fileFingerprint(file) : '';
    final prev = _workspacePhotoManifest[key];
    final prevDrive = (prev?['driveId']?.toString() ?? '');
    final sameFp = prev != null && prev['fp']?.toString() == fp && fp.isNotEmpty;
    final resolvedDriveId = (driveId != null && driveId.isNotEmpty)
        ? driveId
        : (sameFp ? prevDrive : '');
    _workspacePhotoManifest[key] = {
      'fp': fp,
      if (resolvedDriveId.isNotEmpty) 'driveId': resolvedDriveId,
      'updatedAt': DateTime.now().toIso8601String(),
      'deleted': false,
    };
    _saveWorkspaceSyncState();
  }

  void markWorkspacePhotoDeleted({
    required String scope,
    required String fileName,
  }) {
    final key = _photoManifestKey(scope, fileName);
    _seededSampleFingerprints.remove(key);
    _workspacePhotoManifest[key] = {
      'fp': '',
      'updatedAt': DateTime.now().toIso8601String(),
      'deleted': true,
    };
    _saveWorkspaceSyncState();
  }

  bool _isSyncablePhotoFile(File f) {
    final name = f.uri.pathSegments.last.toLowerCase();
    return name.endsWith('.jpg') &&
        !isHdSidecarName(name) &&
        !name.contains('.hd_') &&
        !name.contains('_hd_') &&
        !name.contains('_thumb') &&
        !name.contains('_raw') &&
        f.existsSync() &&
        f.lengthSync() > 0;
  }

  List<({String scope, String fileName, File file})>
      _listAllWorkspacePhotoEntries({bool includeSeeded = true}) {
    final entries = <({String scope, String fileName, File file})>[];
    if (!_hasDir) return entries;

    void collectDir(String scope, Directory dir) {
      if (!dir.existsSync()) return;
      for (final f in dir.listSync().whereType<File>()) {
        if (!_isSyncablePhotoFile(f)) continue;
        final name = f.uri.pathSegments.last;
        if (!includeSeeded && _isSeededUntouched(scope, name, f)) continue;
        entries.add((scope: scope, fileName: name, file: f));
      }
    }

    collectDir('revit', mainPhotoDir);
    collectDir('rehab', rehabPhotoDir);
    collectDir('daily_doc', dailyDocPhotoDir);
    collectDir('p050100', progress050100PhotoDir);
    for (final cp in customPrograms) {
      collectDir('custom/${cp.id}', customPhotoDir(cp.id));
    }

    for (final spec in _archiveSpecs) {
      final root = Directory('${userDir.path}/${spec.folder}');
      if (root.existsSync()) {
        for (final sub in root.listSync().whereType<Directory>()) {
          final periodKey = sub.uri.pathSegments.where((s) => s.isNotEmpty).last;
          collectDir('${spec.scopePrefix}/$periodKey', Directory('${sub.path}/photos'));
        }
      }
    }
    return entries;
  }

  bool _hasAnyNonSeededWorkspacePhoto() =>
      _listAllWorkspacePhotoEntries(includeSeeded: false).isNotEmpty;

  bool _hasPendingWorkspaceUploads() {
    if (!sheetsService.isValidUrl(appsScriptUrl)) return false;
    for (final entry in _listAllWorkspacePhotoEntries(includeSeeded: false)) {
      final key = _photoManifestKey(entry.scope, entry.fileName);
      final meta = _workspacePhotoManifest[key];
      final fp = _fileFingerprint(entry.file);
      if (meta == null ||
          meta['deleted'] == true ||
          meta['fp']?.toString() != fp ||
          (meta['driveId']?.toString() ?? '').isEmpty) {
        return true;
      }
    }
    return false;
  }

  bool _hasMissingCloudPhotosInWorkspace(Map<String, dynamic> ws) {
    final rawPhotos = ws['workspacePhotos'];
    if (rawPhotos is! Map) return false;
    for (final e in rawPhotos.entries) {
      if (e.value is! Map) continue;
      final val = Map<String, dynamic>.from(e.value as Map);
      if (val['deleted'] == true) continue;
      final parsed = _parsePhotoManifestKey(e.key.toString());
      if (parsed == null) continue;
      final dir = _dirForPhotoScope(parsed.scope);
      if (dir == null) continue;
      final f = File('${dir.path}/${parsed.fileName}');
      if (!f.existsSync() ||
          f.lengthSync() == 0 ||
          _isSeededUntouched(parsed.scope, parsed.fileName, f)) {
        return true;
      }
    }
    return false;
  }

  int _countCloudWorkspacePhotos(Map<String, dynamic>? ws) {
    if (ws == null) return 0;
    final seen = <String>{};
    final wp = ws['workspacePhotos'];
    if (wp is Map) {
      wp.forEach((k, v) {
        if (v is Map &&
            v['deleted'] != true &&
            (v['driveId']?.toString() ?? '').trim().isNotEmpty) {
          seen.add(CloudSubmission.normalizePhotoKey(k.toString()));
        }
      });
    }
    final th = ws['photoThumbnails'];
    if (th is Map) {
      th.forEach((k, v) {
        final ks = k.toString();
        if (!CloudSubmission.isSidecarPhotoKey(ks) &&
            (v?.toString() ?? '').trim().isNotEmpty) {
          seen.add(CloudSubmission.normalizePhotoKey(ks));
        }
      });
    }
    return seen.length;
  }

  void _scanWorkspacePhotoManifest() {
    final onDisk = _listAllWorkspacePhotoEntries(includeSeeded: false);
    final seenKeys = <String>{};
    bool changed = false;

    for (final item in onDisk) {
      final key = _photoManifestKey(item.scope, item.fileName);
      seenKeys.add(key);
      final fp = _fileFingerprint(item.file);
      final existing = _workspacePhotoManifest[key];
      if (existing == null ||
          existing['deleted'] == true ||
          existing['fp']?.toString() != fp) {
        _workspacePhotoManifest[key] = {
          'fp': fp,
          'updatedAt': DateTime.now().toIso8601String(),
          'deleted': false,
        };
        changed = true;
      }
    }

    // Hapus entri non-deleted yang sudah tidak ada di disk kecuali punya tombstone delete
    _workspacePhotoManifest.removeWhere((key, val) {
      if (val['deleted'] == true) return false;
      if (seenKeys.contains(key)) return false;
      changed = true;
      return true;
    });

    if (changed) {
      _saveWorkspaceSyncState();
    }
  }

  Map<String, dynamic> _collectArchivedWeeksJson(String folderName) {
    final out = <String, dynamic>{};
    if (!_hasDir) return out;
    final weeksDir = Directory('${userDir.path}/$folderName');
    if (!weeksDir.existsSync()) return out;
    for (final sub in weeksDir.listSync().whereType<Directory>()) {
      final weekKey = sub.uri.pathSegments.where((s) => s.isNotEmpty).last;
      final dataFile = File('${sub.path}/data.json');
      if (dataFile.existsSync()) {
        try {
          final parsed = jsonDecode(dataFile.readAsStringSync());
          if (parsed is Map) {
            out[weekKey] = Map<String, dynamic>.from(parsed);
          }
        } catch (_) {}
      }
    }
    return out;
  }

  void _restoreArchivedWeeksJson(
    String folderName,
    dynamic rawMap, {
    required bool overwriteExisting,
  }) {
    if (!_hasDir || rawMap is! Map) return;
    final weeksDir = Directory('${userDir.path}/$folderName');
    weeksDir.createSync(recursive: true);
    rawMap.forEach((k, v) {
      final weekKey = _sanitizeSegment(k.toString());
      if (weekKey.isEmpty || v is! Map) return;
      final weekDir = Directory('${weeksDir.path}/$weekKey');
      weekDir.createSync(recursive: true);
      Directory('${weekDir.path}/photos').createSync(recursive: true);
      final dataFile = File('${weekDir.path}/data.json');
      if (overwriteExisting || !dataFile.existsSync()) {
        try {
          dataFile.writeAsStringSync(jsonEncode(v), flush: false);
        } catch (_) {}
      }
    });
    _invalidateSavedPeriodsCache(folderName);
  }

  String _flatThumbKeyForEntry(String scope, String fileName) {
    final base = fileName.toLowerCase().endsWith('.jpg')
        ? fileName.substring(0, fileName.length - 4)
        : fileName.replaceAll('.', '_');
    if (scope.startsWith('custom/')) {
      final cpId = scope.substring(7);
      if (base.startsWith('custom_${cpId}_')) return base;
      return 'custom__${cpId}__$base';
    }
    for (final spec in _archiveSpecs) {
      final prefix = '${spec.scopePrefix}/';
      if (scope.startsWith(prefix)) {
        return '${spec.thumbPrefix}${scope.substring(prefix.length)}__$base';
      }
    }
    return base;
  }

  ({String scope, String slotId, Directory? dir}) _resolveFlatThumbnailTarget(
    String rawKey,
  ) {
    final cleanKey = rawKey.trim();
    if (cleanKey.startsWith('custom__')) {
      final rest = cleanKey.substring(8);
      final sep = rest.indexOf('__');
      if (sep > 0 && sep + 2 < rest.length) {
        final cpId = rest.substring(0, sep);
        final slotId = CloudSubmission.normalizePhotoKey(rest.substring(sep + 2));
        final scope = 'custom/$cpId';
        return (scope: scope, slotId: slotId, dir: _dirForPhotoScope(scope));
      }
    }
    for (final spec in _archiveSpecs) {
      if (cleanKey.startsWith(spec.thumbPrefix)) {
        final rest = cleanKey.substring(spec.thumbPrefix.length);
        final sep = rest.indexOf('__');
        if (sep > 0 && sep + 2 < rest.length) {
          final periodKey = rest.substring(0, sep);
          final slotId =
              CloudSubmission.normalizePhotoKey(rest.substring(sep + 2));
          final scope = '${spec.scopePrefix}/$periodKey';
          return (scope: scope, slotId: slotId, dir: _dirForPhotoScope(scope));
        }
      }
    }

    final slotId = CloudSubmission.normalizePhotoKey(cleanKey);
    final lower = slotId.toLowerCase();
    if (lower.startsWith('daily_') || lower.startsWith('dok_harian_')) {
      return (scope: 'daily_doc', slotId: slotId, dir: dailyDocPhotoDir);
    }
    if (lower.startsWith('p050100_') || lower.startsWith('dok_050100_')) {
      return (scope: 'p050100', slotId: slotId, dir: progress050100PhotoDir);
    }
    if (lower.startsWith('rehab_')) {
      return (scope: 'rehab', slotId: slotId, dir: rehabPhotoDir);
    }
    if (lower.startsWith('custom_')) {
      for (final cp in customPrograms) {
        if (lower.startsWith('custom_${cp.id.toLowerCase()}_')) {
          final scope = 'custom/${cp.id}';
          return (scope: scope, slotId: slotId, dir: customPhotoDir(cp.id));
        }
      }
    }
    return (scope: 'revit', slotId: slotId, dir: mainPhotoDir);
  }

  Future<String?> _encodeCachedThumbBase64(
    File pf, {
    int maxWidth = 320,
    int quality = 50,
  }) async {
    try {
      final stat = await pf.stat();
      final cached = _workspaceThumbnailCache[pf.path];
      final Uint8List thumb;
      if (cached != null &&
          cached.length == stat.size &&
          cached.modifiedMs == stat.modified.millisecondsSinceEpoch) {
        thumb = cached.bytes;
      } else {
        final raw = await pf.readAsBytes();
        thumb = await Isolate.run(
          () => resizeJpegBytesForExport(raw, maxWidth, quality),
        );
        _workspaceThumbnailCache[pf.path] = (
          length: stat.size,
          modifiedMs: stat.modified.millisecondsSinceEpoch,
          bytes: thumb,
        );
      }
      return base64Encode(thumb);
    } catch (_) {
      return null;
    }
  }

  Future<Map<String, String>> collectWorkspaceThumbnails(
      {int maxPhotos = 150}) async {
    final thumbs = <String, String>{};
    if (!_hasDir) return thumbs;

    final entries = _listAllWorkspacePhotoEntries(includeSeeded: false);
    entries.sort((a, b) {
      try {
        return b.file
            .lastModifiedSync()
            .compareTo(a.file.lastModifiedSync());
      } catch (_) {
        return 0;
      }
    });

    final includedPaths =
        entries.take(maxPhotos).map((e) => e.file.path).toSet();
    _workspaceThumbnailCache.removeWhere(
      (path, _) => !includedPaths.contains(path),
    );

    const thumbBatch = 2;
    for (var i = 0; i < entries.length && i < maxPhotos; i += thumbBatch) {
      final batch = entries.skip(i).take(thumbBatch).toList();
      final encoded = await Future.wait(batch.map((item) async {
        final b64 = await _encodeCachedThumbBase64(item.file);
        if (b64 == null) return null;
        return MapEntry(_flatThumbKeyForEntry(item.scope, item.fileName), b64);
      }));
      for (final e in encoded) {
        if (e != null) thumbs[e.key] = e.value;
      }
    }
    return thumbs;
  }

  Future<Map<String, String>> _collectCompactFallbackThumbnails() async {
    final thumbs = <String, String>{};
    if (!_hasDir) return thumbs;
    final entries = _listAllWorkspacePhotoEntries(includeSeeded: false);
    if (entries.isEmpty) return thumbs;

    // Prioritaskan foto yang BELUM punya driveId di manifest agar payload Firebase ringan & cepat
    entries.sort((a, b) {
      final mA = _workspacePhotoManifest[_photoManifestKey(a.scope, a.fileName)];
      final mB = _workspacePhotoManifest[_photoManifestKey(b.scope, b.fileName)];
      final hasDriveA = (mA?['driveId']?.toString() ?? '').isNotEmpty;
      final hasDriveB = (mB?['driveId']?.toString() ?? '').isNotEmpty;
      if (hasDriveA != hasDriveB) return hasDriveA ? 1 : -1;
      try {
        return b.file.lastModifiedSync().compareTo(a.file.lastModifiedSync());
      } catch (_) {
        return 0;
      }
    });

    int totalBytes = 0;
    const batchSize = 2;
    for (var i = 0;
        i < entries.length && thumbs.length < _maxInlineWorkspaceThumbs;
        i += batchSize) {
      final batch = entries
          .skip(i)
          .take(math.min(batchSize, _maxInlineWorkspaceThumbs - thumbs.length))
          .toList();
      final encoded = await Future.wait(batch.map((item) async {
        final b64 = await _encodeCachedThumbBase64(
          item.file,
          maxWidth: 220,
          quality: 44,
        );
        if (b64 == null) return null;
        return MapEntry(_flatThumbKeyForEntry(item.scope, item.fileName), b64);
      }));
      for (final e in encoded) {
        if (e == null) continue;
        if (totalBytes + e.value.length > _maxInlineWorkspaceThumbBytes &&
            thumbs.isNotEmpty) {
          return thumbs;
        }
        thumbs[e.key] = e.value;
        totalBytes += e.value.length;
      }
    }
    return thumbs;
  }

  Map<String, dynamic> _resolveMainRevitJsonForSync() {
    if (activeCustomRevitId != null) {
      final idx = customPrograms.indexWhere((e) => e.id == activeCustomRevitId);
      if (idx >= 0) {
        customPrograms[idx].revitalisasiData = project.toJson();
      }
      if (_standbyMainProjectJson.isNotEmpty) {
        try {
          return Map<String, dynamic>.from(
              jsonDecode(_standbyMainProjectJson) as Map);
        } catch (_) {}
      }
      final raw = _safeReadJson('project.json');
      if (raw is Map) {
        return Map<String, dynamic>.from(raw);
      }
    }
    return project.toJson();
  }

  Future<void> syncWorkspaceToCloud({
    bool requireSuccess = false,
    bool waitForPhotoUploads = false,
    bool triggerDriveUpload = true,
  }) async {
    final u = currentUser;
    if (u == null) return;
    if (!await checkActiveSessionNow()) return;
    if (currentUser?.id != u.id) return;
    if (_isPushingWorkspace) {
      _pendingWorkspacePush = true;
      return;
    }
    _isPushingWorkspace = true;
    try {
      do {
        _pendingWorkspacePush = false;
        if (!isFirebaseConfigured) continue;
        if (!await checkActiveSessionNow()) break;
        if (currentUser?.id != u.id) break;

        _scanWorkspacePhotoManifest();
        final mainRevitJson = _resolveMainRevitJsonForSync();
        final thumbs = await _collectCompactFallbackThumbnails();
        final archivedRevit = _collectArchivedWeeksJson('weeks_revit');
        final archivedRehab = _collectArchivedWeeksJson('weeks_rehab');
        final archivedDailyDoc = _collectArchivedWeeksJson('days_daily_doc');
        final archived050100 = _collectArchivedWeeksJson('days_050100');
        final now = DateTime.now();
        _lastWorkspaceSyncedAt = now;
        final wsPayload = <String, dynamic>{
          'userId': u.id,
          'username': u.username,
          'displayName': u.displayName,
          'role': u.role,
          'updatedByDeviceId': _currentDeviceId,
          'updatedByDeviceName': currentDeviceName,
          'updatedAt': now.toIso8601String(),
          'revitalisasi': mainRevitJson,
          'rehabilitasi': rehabProject.toJson(),
          'dailyDoc': dailyDocProject.toJson(),
          'progress050100': progress050100Project.toJson(),
          'customPrograms': customPrograms.map((e) => e.toJson()).toList(),
          'archivedWeeksRevit': archivedRevit,
          'archivedWeeksRehab': archivedRehab,
          'archivedDatesDailyDoc': archivedDailyDoc,
          'archivedDates050100': archived050100,
          'workspacePhotos': _workspacePhotoManifest,
          'photoThumbnails': thumbs,
        };

        final result = await firebaseService.pushWorkspace(
          firebaseDbUrl,
          u.id,
          wsPayload,
          authToken: firebaseAuthToken,
        );
        if (_currentDeviceId.isNotEmpty) {
          unawaited(
            firebaseService
                .pushDeviceWorkspace(
                  firebaseDbUrl,
                  u.id,
                  _currentDeviceId,
                  wsPayload,
                  authToken: firebaseAuthToken,
                )
                .catchError((_) => const CloudResult<void>(ok: false)),
          );
        }
        if (requireSuccess && !result.ok) {
          throw StateError(
            result.message.isNotEmpty
                ? result.message
                : 'Workspace tidak berhasil disimpan ke cloud.',
          );
        }

        if (triggerDriveUpload &&
            sheetsService.isValidUrl(appsScriptUrl) &&
            _hasPendingWorkspaceUploads()) {
          if (waitForPhotoUploads || requireSuccess) {
            await _uploadPendingWorkspacePhotosToDrive(u);
          } else {
            unawaited(_uploadPendingWorkspacePhotosToDrive(u));
          }
        }
      } while (_pendingWorkspacePush && currentUser?.id == u.id);
    } finally {
      _isPushingWorkspace = false;
    }
  }

  Future<void> _uploadPendingWorkspacePhotosToDrive(AppUser user) async {
    if (_isUploadingWorkspacePhotos) return;
    if (!sheetsService.isValidUrl(appsScriptUrl) || !_hasDir) return;
    _isUploadingWorkspacePhotos = true;
    try {
      final pending = <({String scope, String fileName, File file, String fp})>[];
      for (final item in _listAllWorkspacePhotoEntries(includeSeeded: false)) {
        final key = _photoManifestKey(item.scope, item.fileName);
        final meta = _workspacePhotoManifest[key];
        final fp = _fileFingerprint(item.file);
        if (meta == null ||
            meta['deleted'] == true ||
            meta['fp']?.toString() != fp ||
            (meta['driveId']?.toString() ?? '').isEmpty) {
          pending.add((
            scope: item.scope,
            fileName: item.fileName,
            file: item.file,
            fp: fp,
          ));
        }
      }
      if (pending.isEmpty) return;

      const batchSize = 3;
      bool anyUploaded = false;
      for (var i = 0; i < pending.length; i += batchSize) {
        if (!await checkActiveSessionNow() || currentUser?.id != user.id) {
          break;
        }
        final batch = pending.skip(i).take(batchSize).toList();
        bool batchUpdated = false;
        await Future.wait(batch.map((item) async {
          try {
            if (!item.file.existsSync() || item.file.lengthSync() == 0) return;
            final raw = await item.file.readAsBytes();
            final bytesToUpload = raw.length > 2200 * 1024
                ? resizeJpegBytesForExport(raw, 2048, 88)
                : raw;
            final folder = 'Workspace_Backup/${_sanitizeSegment(user.username)}/${item.scope}';
            final uuid = 'ws_${user.id}_${item.scope}_${item.fileName}_${item.fp}';
            final up = await sheetsService
                .uploadPhotoBytes(
                  appsScriptUrl,
                  filename: item.fileName,
                  bytes: bytesToUpload,
                  dayFolder: folder,
                  clientUuid: uuid,
                )
                .timeout(
                  const Duration(seconds: 45),
                  onTimeout: () => const CloudResult(ok: false, message: 'timeout'),
                );
            if (up.ok && up.data != null && up.data!.isNotEmpty) {
              final key = _photoManifestKey(item.scope, item.fileName);
              _workspacePhotoManifest[key] = {
                'fp': item.fp,
                'driveId': up.data!,
                'updatedAt': DateTime.now().toIso8601String(),
                'deleted': false,
              };
              anyUploaded = true;
              batchUpdated = true;
            }
          } catch (_) {}
        }));

        if (batchUpdated) {
          _saveWorkspaceSyncState();
          if (isFirebaseConfigured && currentUser?.id == user.id) {
            final now = DateTime.now();
            _lastWorkspaceSyncedAt = now;
            final patchPayload = <String, dynamic>{
              'updatedByDeviceId': _currentDeviceId,
              'updatedByDeviceName': currentDeviceName,
              'updatedAt': now.toIso8601String(),
              'workspacePhotos': _workspacePhotoManifest,
            };
            await firebaseService
                .patchWorkspace(
                  firebaseDbUrl,
                  user.id,
                  patchPayload,
                  authToken: firebaseAuthToken,
                )
                .catchError((_) => const CloudResult<void>(ok: false));
            if (_currentDeviceId.isNotEmpty) {
              unawaited(
                firebaseService
                    .pushDeviceWorkspace(
                      firebaseDbUrl,
                      user.id,
                      _currentDeviceId,
                      {
                        'userId': user.id,
                        'username': user.username,
                        'displayName': user.displayName,
                        'role': user.role,
                        'updatedByDeviceId': _currentDeviceId,
                        'updatedByDeviceName': currentDeviceName,
                        'updatedAt': now.toIso8601String(),
                        'revitalisasi': _resolveMainRevitJsonForSync(),
                        'rehabilitasi': rehabProject.toJson(),
                        'dailyDoc': dailyDocProject.toJson(),
                        'progress050100': progress050100Project.toJson(),
                        'customPrograms':
                            customPrograms.map((e) => e.toJson()).toList(),
                        'workspacePhotos': _workspacePhotoManifest,
                      },
                      authToken: firebaseAuthToken,
                    )
                    .catchError((_) => const CloudResult<void>(ok: false)),
              );
            }
          }
        }
      }

      if (anyUploaded) {
        _saveWorkspaceSyncState();
      }
    } finally {
      _isUploadingWorkspacePhotos = false;
    }
  }

  bool _isRehabProgressSub(CloudSubmission sub) =>
      sub.id.contains('rehab_progres_0_50_100') ||
      sub.programName.contains('0%, 50%, 100%') ||
      sub.title.contains('0%, 50%, 100%');

  DateTime? _parseLocalDateTime(dynamic raw) {
    if (raw == null) return null;
    final s = raw.toString().trim();
    if (s.isEmpty) return null;
    final parsed = DateTime.tryParse(s);
    if (parsed == null) return null;
    return parsed.isUtc ? parsed.toLocal() : parsed;
  }

  DateTime? _resolveSubmissionMonday(CloudSubmission sub, int? dIdx) {
    final parsed = _parseLocalDateTime(sub.payloadJson['mulai']);
    if (parsed != null) return _mondayOf(parsed);
    final parsedDate = _parseDateFromSubmission(sub);
    if (parsedDate != null) {
      return _mondayOf(parsedDate.subtract(Duration(days: dIdx ?? 0)));
    }
    return null;
  }

  DateTime _resolveSubmissionDate(CloudSubmission sub) {
    final parsed = _parseLocalDateTime(sub.payloadJson['tanggal']);
    if (parsed != null) return _dateOnly(parsed);
    final parsedDate = _parseDateFromSubmission(sub);
    if (parsedDate != null) return _dateOnly(parsedDate);
    return _dateOnly(
      sub.updatedAt.isUtc ? sub.updatedAt.toLocal() : sub.updatedAt,
    );
  }

  String _scopeForSubmission(CloudSubmission sub) {
    if (sub.programType == 'rehabilitasi') {
      if (_isRehabProgressSub(sub)) return 'rehab';
      final subMulai = _resolveSubmissionMonday(sub, dayIndexFromSubmission(sub));
      if (subMulai != null &&
          _dateKey(subMulai) != _dateKey(_mondayOf(rehabProject.mulai))) {
        final found = _findArchiveEntry(
          'weeks_rehab',
          subMulai,
          preferredWeek: sub.weekNumber > 0 ? sub.weekNumber : null,
        );
        return 'week_rehab/${found?.key ?? _canonicalWeekKey(subMulai)}';
      }
      return 'rehab';
    }
    if (sub.programType == 'dok_harian') {
      final subDate = _resolveSubmissionDate(sub);
      if (_dateKey(subDate) != _dateKey(dailyDocProject.tanggal)) {
        return 'daily_doc_date/${_dateKey(subDate)}';
      }
      return 'daily_doc';
    }
    if (sub.programType == '0_50_100') {
      final subDate = _resolveSubmissionDate(sub);
      if (_dateKey(subDate) != _dateKey(progress050100Project.tanggal)) {
        return 'p050100_date/${_dateKey(subDate)}';
      }
      return 'p050100';
    }
    if (sub.programType == 'custom') {
      final cpId = (sub.payloadJson['id']?.toString() ?? '').trim();
      if (cpId.isNotEmpty) return 'custom/$cpId';
    }
    final subMulai = _resolveSubmissionMonday(sub, dayIndexFromSubmission(sub));
    if (subMulai != null &&
        _dateKey(subMulai) != _dateKey(_mondayOf(project.mulai))) {
      final found = _findArchiveEntry(
        'weeks_revit',
        subMulai,
        preferredWeek: sub.weekNumber > 0 ? sub.weekNumber : null,
      );
      return 'week_revit/${found?.key ?? _canonicalWeekKey(subMulai)}';
    }
    return 'revit';
  }

  void _registerRestoredPhotoMeta(String scope, String slotId) {
    if (scope == 'rehab') {
      if (!rehabProject.photoMeta.containsKey(slotId)) {
        rehabProject.photoMeta[slotId] =
            PhotoMeta(hasGps: false, time: DateTime.now());
      }
    } else if (scope == 'revit') {
      if (!project.photoMeta.containsKey(slotId)) {
        project.photoMeta[slotId] =
            PhotoMeta(hasGps: false, time: DateTime.now());
      }
    } else if (scope == 'daily_doc') {
      if (!dailyDocProject.photoMeta.containsKey(slotId)) {
        dailyDocProject.photoMeta[slotId] =
            PhotoMeta(hasGps: false, time: DateTime.now());
      }
    } else if (scope == 'p050100') {
      if (!progress050100Project.photoMeta.containsKey(slotId)) {
        progress050100Project.photoMeta[slotId] =
            PhotoMeta(hasGps: false, time: DateTime.now());
      }
    }
  }

  Future<int> _runCloudPhotoDownloads(
    AppUser user,
    List<({String scope, String fileName, File targetFile, String driveId, String fp, String updatedAt})>
        queue, {
    void Function(String)? onProgress,
  }) async {
    if (queue.isEmpty || !sheetsService.isValidUrl(appsScriptUrl)) return 0;
    _isCloudPhotoSyncing = true;
    _cloudSyncTotalPhotos = queue.length;
    _cloudSyncDonePhotos = 0;
    _cloudSyncStatusMessage =
        'Mengunduh foto dari Cloud (0/${queue.length})...';
    notifyListeners();

    int downloaded = 0;
    int sinceLastUiPulse = 0;
    try {
      const batchSize = 3;
      for (var i = 0; i < queue.length; i += batchSize) {
        if (currentUser != null && currentUser!.id != user.id) break;
        final batch = queue.skip(i).take(batchSize).toList();
        await Future.wait(batch.map((item) async {
          try {
            CloudResult<Uint8List> res =
                const CloudResult(ok: false, message: 'belum diunduh');
            for (var attempt = 1; attempt <= 2; attempt++) {
              if (attempt > 1) {
                await Future.delayed(const Duration(milliseconds: 500));
              }
              res = await sheetsService
                  .downloadPhotoBytes(appsScriptUrl, item.driveId)
                  .timeout(
                    const Duration(seconds: 25),
                    onTimeout: () =>
                        const CloudResult(ok: false, message: 'timeout'),
                  );
              if (res.ok && res.data != null && res.data!.isNotEmpty) break;
            }
            if (res.ok && res.data != null && res.data!.isNotEmpty) {
              if (!item.targetFile.parent.existsSync()) {
                item.targetFile.parent.createSync(recursive: true);
              }
              await FileImage(item.targetFile).evict();
              await item.targetFile.writeAsBytes(res.data!, flush: false);
              _invalidatePhotoCache(item.targetFile.path);
              final key = _photoManifestKey(item.scope, item.fileName);
              _seededSampleFingerprints.remove(key);
              _workspacePhotoManifest[key] = {
                'fp': _fileFingerprint(item.targetFile),
                'driveId': item.driveId,
                'updatedAt': item.updatedAt.isNotEmpty
                    ? item.updatedAt
                    : DateTime.now().toIso8601String(),
                'deleted': false,
              };
              final slotId = CloudSubmission.normalizePhotoKey(item.fileName);
              _registerRestoredPhotoMeta(item.scope, slotId);
              downloaded++;
              sinceLastUiPulse++;
            }
          } catch (_) {} finally {
            _cloudSyncDonePhotos++;
          }
        }));
        _cloudSyncStatusMessage =
            'Mengunduh foto dari Cloud ($_cloudSyncDonePhotos/${queue.length})...';
        onProgress?.call(_cloudSyncStatusMessage);
        // Batasi pembaruan UI + penulisan disk agar antarmuka tetap responsif saat banyak foto diunduh
        final isLastBatch = i + batchSize >= queue.length;
        if (sinceLastUiPulse >= 9 || isLastBatch) {
          sinceLastUiPulse = 0;
          _invalidateSavedPeriodsCache();
          _saveWorkspaceSyncState();
          incrementPhotoVersion();
        }
      }
      if (downloaded > 0) {
        _invalidateSavedPeriodsCache();
        save();
        saveRehab();
        _writeDailyDocToDisk();
        _writeProgress050100ToDisk();
        saveCustomPrograms();
      }
    } finally {
      _isCloudPhotoSyncing = false;
      _cloudSyncStatusMessage = '';
      notifyListeners();
    }
    return downloaded;
  }

  /// Mengekstrak thumbnail flat (`photoThumbnails`) ke direktori minggu/tanggal milik [ws]
  /// agar foto periode lampau tetap berada pada folder periode asalnya.
  int _applyFlatWorkspaceThumbnails(
    Map<String, dynamic> ws, {
    required bool forceOverwrite,
    required bool respectLocalEdits,
    Set<String> deletedInCloud = const {},
    Set<String>? thumbnailOnlyKeys,
  }) {
    if (ws['photoThumbnails'] is! Map) return 0;
    final thumbs = Map<String, dynamic>.from(ws['photoThumbnails'] as Map);
    final wsRevitMulai = ws['revitalisasi'] is Map
        ? _parseLocalDateTime((ws['revitalisasi'] as Map)['mulai'])
        : null;
    final wsRehabMulai = ws['rehabilitasi'] is Map
        ? _parseLocalDateTime((ws['rehabilitasi'] as Map)['mulai'])
        : null;
    final wsDailyDate = ws['dailyDoc'] is Map
        ? _parseLocalDateTime((ws['dailyDoc'] as Map)['tanggal'])
        : null;
    final ws050Date = ws['progress050100'] is Map
        ? _parseLocalDateTime((ws['progress050100'] as Map)['tanggal'])
        : null;

    int count = 0;
    for (final entry in thumbs.entries) {
      try {
        final rawKey = entry.key.toString();
        if (CloudSubmission.isSidecarPhotoKey(rawKey)) continue;
        var resolved = _resolveFlatThumbnailTarget(rawKey);
        if (resolved.scope == 'revit' &&
            wsRevitMulai != null &&
            _dateKey(_mondayOf(wsRevitMulai)) !=
                _dateKey(_mondayOf(project.mulai))) {
          final targetScope = 'week_revit/${_canonicalWeekKey(wsRevitMulai)}';
          resolved = (
            scope: targetScope,
            slotId: resolved.slotId,
            dir: _dirForPhotoScope(targetScope),
          );
        } else if (resolved.scope == 'rehab' &&
            resolved.slotId.toLowerCase().startsWith('rehab_h') &&
            wsRehabMulai != null &&
            _dateKey(_mondayOf(wsRehabMulai)) !=
                _dateKey(_mondayOf(rehabProject.mulai))) {
          final targetScope = 'week_rehab/${_canonicalWeekKey(wsRehabMulai)}';
          resolved = (
            scope: targetScope,
            slotId: resolved.slotId,
            dir: _dirForPhotoScope(targetScope),
          );
        } else if (resolved.scope == 'daily_doc' &&
            wsDailyDate != null &&
            _dateKey(_dateOnly(wsDailyDate)) !=
                _dateKey(_dateOnly(dailyDocProject.tanggal))) {
          final targetScope = 'daily_doc_date/${_dateKey(_dateOnly(wsDailyDate))}';
          resolved = (
            scope: targetScope,
            slotId: resolved.slotId,
            dir: _dirForPhotoScope(targetScope),
          );
        } else if (resolved.scope == 'p050100' &&
            ws050Date != null &&
            _dateKey(_dateOnly(ws050Date)) !=
                _dateKey(_dateOnly(progress050100Project.tanggal))) {
          final targetScope = 'p050100_date/${_dateKey(_dateOnly(ws050Date))}';
          resolved = (
            scope: targetScope,
            slotId: resolved.slotId,
            dir: _dirForPhotoScope(targetScope),
          );
        }

        final targetDir = resolved.dir;
        if (targetDir == null) continue;
        targetDir.createSync(recursive: true);
        final fileName = '${resolved.slotId}.jpg';
        final mKey = _photoManifestKey(resolved.scope, fileName);
        if (deletedInCloud.contains(mKey)) continue;

        final f = File('${targetDir.path}/$fileName');
        final isUntouchedSeed = _isSeededUntouched(resolved.scope, fileName, f);
        final shouldWrite = forceOverwrite ||
            isUntouchedSeed ||
            !f.existsSync() ||
            f.lengthSync() == 0 ||
            !respectLocalEdits;

        if (shouldWrite) {
          f.writeAsBytesSync(base64Decode(entry.value.toString()),
              flush: false);
          _seededSampleFingerprints.remove(mKey);
          thumbnailOnlyKeys?.add(mKey);
          count++;
        }
        _registerRestoredPhotoMeta(resolved.scope, resolved.slotId);
      } catch (_) {}
    }
    return count;
  }

  void _writePreSyncBackups() {
    if (!_hasDir) return;
    try {
      if (_project != null &&
          (project.days.any(_hasRevitDayContent) ||
              project.photoMeta.isNotEmpty)) {
        File('${userDir.path}/project.pre_sync.bak.json')
            .writeAsStringSync(jsonEncode(project.toJson()));
      }
    } catch (_) {}
    try {
      if (rehabProject.photoMeta.isNotEmpty ||
          rehabProject.days.any((d) => d.activities.isNotEmpty)) {
        File('${userDir.path}/rehab_project.pre_sync.bak.json')
            .writeAsStringSync(jsonEncode(rehabProject.toJson()));
      }
    } catch (_) {}
    try {
      if (dailyDocProject.photoMeta.isNotEmpty ||
          dailyDocProject.pages.length > 1) {
        File('${userDir.path}/daily_doc_project.pre_sync.bak.json')
            .writeAsStringSync(jsonEncode(dailyDocProject.toJson()));
      }
    } catch (_) {}
    try {
      if (progress050100Project.photoMeta.isNotEmpty ||
          progress050100Project.pages.length > 1) {
        File('${userDir.path}/progress_050100_project.pre_sync.bak.json')
            .writeAsStringSync(jsonEncode(progress050100Project.toJson()));
      }
    } catch (_) {}
  }

  Future<CloudResult<int>> syncUserWorkspaceFromCloud(
    AppUser user, {
    void Function(String)? onProgress,
    bool waitForDownloads = true,
    bool fromAutoSync = false,
  }) async {
    int restoredPhotos = 0;
    _lastCloudSyncNotice = '';
    onProgress?.call('Menyinkronkan data proyek akun @${user.username}...');

    // 1. Ambil snapshot workspace aktif DAN daftar submission cloud SECARA PARALEL
    // agar data akun teman maupun data lintas HP tidak terhambat antrean sekuensial.
    final uname = user.username.trim().toLowerCase();
    final wsFuture = isFirebaseConfigured
        ? firebaseService
            .fetchWorkspace(
              firebaseDbUrl,
              user.id,
              authToken: firebaseAuthToken,
            )
            .catchError(
                (_) => const CloudResult<Map<String, dynamic>>(ok: false))
        : Future.value(const CloudResult<Map<String, dynamic>>(ok: false));
    final subFuture = fetchCloudSubmissions()
        .catchError((_) => const CloudResult<List<CloudSubmission>>(ok: false));

    final parallel = await Future.wait<dynamic>([wsFuture, subFuture]);
    final wsRes = parallel[0] as CloudResult<Map<String, dynamic>>;
    final subRes = parallel[1] as CloudResult<List<CloudSubmission>>;

    final allSubs = subRes.data ?? cloudSubmissions;

    final isDispusip = uname.contains('dispusip') || uname.contains('perpustakaan');
    final userSubs = allSubs.where((s) {
      final subUser = s.username.trim().toLowerCase();
      final subTitle = s.title.toLowerCase();
      final subProg = s.programName.toLowerCase();
      if (s.userId == user.id || subUser == uname) return true;
      if (isDispusip &&
          (subUser.contains('dispusip') ||
           subTitle.contains('dispusip') ||
           subTitle.contains('perpustakaan') ||
           subProg.contains('dispusip') ||
           subProg.contains('perpustakaan'))) {
        return true;
      }
      return false;
    }).toList();

    // Urutkan terlama -> terbaru saat merge bertahap agar hari-hari sebelumnya tetap utuh & versi terbaru menang
    final effectiveSubsOldestFirst = List<CloudSubmission>.from(userSubs)
      ..sort((a, b) => a.updatedAt.compareTo(b.updatedAt));
    final effectiveSubsNewestFirst = effectiveSubsOldestFirst.reversed.toList();

    Map<String, dynamic>? ws = (wsRes.ok && wsRes.data != null) ? wsRes.data : null;
    if (ws == null && isFirebaseConfigured && uname.isNotEmpty) {
      final altIds = <String>{
        for (final s in userSubs)
          if (s.userId.isNotEmpty && s.userId != user.id) s.userId,
        for (final u in localUsers)
          if (u.username.trim().toLowerCase() == uname &&
              u.id.isNotEmpty &&
              u.id != user.id)
            u.id,
      };
      for (final altId in altIds) {
        final altWs = await firebaseService
            .fetchWorkspace(firebaseDbUrl, altId, authToken: firebaseAuthToken)
            .catchError(
                (_) => const CloudResult<Map<String, dynamic>>(ok: false));
        if (altWs.ok && altWs.data != null) {
          ws = altWs.data;
          break;
        }
      }
    }

    final wsUpdated = ws != null ? _parseLocalDateTime(ws['updatedAt']) : null;
    final cloudDevId =
        ws != null ? (ws['updatedByDeviceId']?.toString() ?? '').trim() : '';
    final cloudDevName =
        ws != null ? (ws['updatedByDeviceName']?.toString() ?? '').trim() : '';
    final isCloudRestore = cloudDevId == 'restored_from_pdf_admin';

    final localEditAt = _lastLocalWorkspaceEditAt;
    final localHasRevitData =
        project.days.any(_hasRevitDayContent) || project.photoMeta.isNotEmpty;
    final bool localNewerByTime = localEditAt != null &&
        (wsUpdated == null ||
            localEditAt.isAfter(wsUpdated.add(const Duration(seconds: 15))));
    final bool upgradeFirstSyncProtect = fromAutoSync &&
        !_hasSyncedCloudOnce &&
        _hasLocalUserEdits &&
        localHasRevitData &&
        (localEditAt == null || wsUpdated == null || localEditAt.isAfter(wsUpdated));
    final bool cloudEmptyVsLocalPhotos = cloudDevId.isNotEmpty &&
        cloudDevId != _currentDeviceId &&
        !isCloudRestore &&
        _countCloudWorkspacePhotos(ws) == 0 &&
        _hasAnyNonSeededWorkspacePhoto();
    final localRevitNewer = !isCloudRestore &&
        (cloudEmptyVsLocalPhotos ||
            (_hasLocalUserEdits &&
                localHasRevitData &&
                (localNewerByTime || upgradeFirstSyncProtect)));
    final bool shouldPushNewerLocal = localRevitNewer;

    // A. Pulihkan Revitalisasi (semua submission hari di minggu aktif + snapshot workspace terbaru)
    final revitSubs = effectiveSubsNewestFirst
        .where((s) => s.programType == 'revitalisasi')
        .toList();
    final latestRevitSub = revitSubs.isNotEmpty ? revitSubs.first : null;
    final wsHasNewerRevit = ws != null &&
        ws['revitalisasi'] is Map &&
        (latestRevitSub == null ||
            isCloudRestore ||
            (wsUpdated != null && wsUpdated.isAfter(latestRevitSub.updatedAt)));

    if (!localRevitNewer) {
      _writePreSyncBackups();
      if (revitSubs.isNotEmpty) {
        for (final sub in revitSubs.reversed) {
          final r = await restoreSubmissionToLocal(
            sub,
            onProgress: onProgress,
            downloadFromDrive: false,
            markEdited: false,
            silentBatch: true,
          );
          if (r.ok && r.data != null) restoredPhotos += r.data!;
        }
      }
      if (wsHasNewerRevit) {
        try {
          final wsProj = Project.fromJson(
              Map<String, dynamic>.from(ws['revitalisasi'] as Map));
          final wsMulai = _mondayOf(wsProj.mulai);
          if (_dateKey(wsMulai) != _dateKey(_mondayOf(project.mulai))) {
            switchProjectWeek(
              wsProj.minggu,
              wsMulai,
              keepArchivedWeekNumber: true,
              markEdited: false,
              silentBatch: true,
            );
          }
          project = wsProj;
        } catch (_) {}
      }
    }
    restoreLegacyRevitalisasiRooms();

    // B. Pulihkan Rehabilitasi (Progres Khusus 0, 50, 100%, Laporan Mingguan, & Draft Workspace)
    final rehabSubs = effectiveSubsNewestFirst
        .where((s) => s.programType == 'rehabilitasi')
        .toList();
    CloudSubmission? progres050100Sub;
    CloudSubmission? weeklyRehabSub;
    for (final s in rehabSubs) {
      final isProg = _isRehabProgressSub(s);
      if (isProg && progres050100Sub == null) {
        progres050100Sub = s;
      } else if (!isProg && weeklyRehabSub == null) {
        weeklyRehabSub = s;
      }
    }

    if (!localRevitNewer) {
      for (final sub in rehabSubs.reversed) {
        final r = await restoreSubmissionToLocal(
          sub,
          onProgress: onProgress,
          downloadFromDrive: false,
          markEdited: false,
          silentBatch: true,
        );
        if (r.ok && r.data != null) restoredPhotos += r.data!;
      }
      if (ws != null &&
          ws['rehabilitasi'] is Map &&
          (weeklyRehabSub == null ||
              isCloudRestore ||
              (wsUpdated != null &&
                  wsUpdated.isAfter(weeklyRehabSub.updatedAt)))) {
        try {
          final wsRehab = RehabProject.fromJson(
              Map<String, dynamic>.from(ws['rehabilitasi'] as Map));
          final wsMulai = _mondayOf(wsRehab.mulai);
          if (_dateKey(wsMulai) != _dateKey(_mondayOf(rehabProject.mulai))) {
            switchRehabWeek(
              wsRehab.minggu,
              wsMulai,
              keepArchivedWeekNumber: true,
              markEdited: false,
              silentBatch: true,
            );
          }
          rehabProject = wsRehab;
        } catch (_) {}
      }
    }

    // C. Pulihkan Custom Programs (dari workspace + submission custom)
    if (!localRevitNewer) {
      if (ws != null && ws['customPrograms'] is List) {
        try {
          final rawList = ws['customPrograms'] as List;
          customPrograms = rawList
              .whereType<Map>()
              .map((e) => CustomProgram.fromJson(Map<String, dynamic>.from(e)))
              .toList();
        } catch (_) {}
      }
      final customSubs = effectiveSubsOldestFirst
          .where((s) => s.programType == 'custom')
          .toList();
      for (final sub in customSubs) {
        final r = await restoreSubmissionToLocal(
          sub,
          onProgress: onProgress,
          downloadFromDrive: false,
          markEdited: false,
          silentBatch: true,
        );
        if (r.ok && r.data != null) restoredPhotos += r.data!;
      }
      if (activeCustomRevitId != null) {
        endCustomRevitalisasi();
      }
    }

    // C2. Pulihkan Dokumentasi Harian
    final dailyDocSubs = effectiveSubsNewestFirst
        .where((s) => s.programType == 'dok_harian')
        .toList();
    final latestDailyDocSub =
        dailyDocSubs.isNotEmpty ? dailyDocSubs.first : null;
    if (!localRevitNewer) {
      for (final sub in dailyDocSubs.reversed) {
        final r = await restoreSubmissionToLocal(
          sub,
          onProgress: onProgress,
          downloadFromDrive: false,
          markEdited: false,
          silentBatch: true,
        );
        if (r.ok && r.data != null) restoredPhotos += r.data!;
      }
      if (ws != null &&
          ws['dailyDoc'] is Map &&
          (latestDailyDocSub == null ||
              isCloudRestore ||
              (wsUpdated != null &&
                  wsUpdated.isAfter(latestDailyDocSub.updatedAt)))) {
        try {
          final wsDaily = DailyDocProject.fromJson(
            Map<String, dynamic>.from(ws['dailyDoc'] as Map),
            fallbackDate: wsUpdated,
          );
          if (_dateKey(wsDaily.tanggal) != _dateKey(dailyDocProject.tanggal)) {
            switchDailyDocDate(
              wsDaily.tanggal,
              markEdited: false,
              silentBatch: true,
            );
          }
          dailyDocProject = wsDaily;
        } catch (_) {}
      }
    }

    // C3. Pulihkan Progres Fisik 0 50 100
    final progress050100Subs = effectiveSubsNewestFirst
        .where((s) => s.programType == '0_50_100')
        .toList();
    final latest050100Sub =
        progress050100Subs.isNotEmpty ? progress050100Subs.first : null;
    if (!localRevitNewer) {
      for (final sub in progress050100Subs.reversed) {
        final r = await restoreSubmissionToLocal(
          sub,
          onProgress: onProgress,
          downloadFromDrive: false,
          markEdited: false,
          silentBatch: true,
        );
        if (r.ok && r.data != null) restoredPhotos += r.data!;
      }
      if (ws != null &&
          ws['progress050100'] is Map &&
          (latest050100Sub == null ||
              isCloudRestore ||
              (wsUpdated != null &&
                  wsUpdated.isAfter(latest050100Sub.updatedAt)))) {
        try {
          final ws050 = Progress050100Project.fromJson(
            Map<String, dynamic>.from(ws['progress050100'] as Map),
            fallbackDate: wsUpdated,
          );
          if (_dateKey(ws050.tanggal) !=
              _dateKey(progress050100Project.tanggal)) {
            switchProgress050100Date(
              ws050.tanggal,
              markEdited: false,
              silentBatch: true,
            );
          }
          progress050100Project = ws050;
        } catch (_) {}
      }
    }

    // C4. Pulihkan arsip minggu-minggu & tanggal sebelumnya (Revitalisasi, Rehabilitasi, Dok. Harian, 050100)
    if (ws != null && !localRevitNewer) {
      final overwriteArchives = isCloudRestore || !_hasLocalUserEdits;
      _restoreArchivedWeeksJson(
        'weeks_revit',
        ws['archivedWeeksRevit'],
        overwriteExisting: overwriteArchives,
      );
      _restoreArchivedWeeksJson(
        'weeks_rehab',
        ws['archivedWeeksRehab'],
        overwriteExisting: overwriteArchives,
      );
      _restoreArchivedWeeksJson(
        'days_daily_doc',
        ws['archivedDatesDailyDoc'],
        overwriteExisting: overwriteArchives,
      );
      _restoreArchivedWeeksJson(
        'days_050100',
        ws['archivedDates050100'],
        overwriteExisting: overwriteArchives,
      );
    }

    // D. Terapkan tombstone penghapusan & kumpulkan antrean unduhan foto HD dari workspace + seluruh submission
    final deletedInCloud = <String>{};
    final pendingDriveByKey = <String, ({String scope, String fileName, File targetFile, String driveId, String fp, String updatedAt})>{};
    final thumbnailOnlyKeys = <String>{};

    if (ws != null && ws['workspacePhotos'] is Map) {
      final wsPhotos = Map<String, dynamic>.from(ws['workspacePhotos'] as Map);
      for (final entry in wsPhotos.entries) {
        final key = entry.key.toString();
        final parsed = _parsePhotoManifestKey(key);
        if (parsed == null || entry.value is! Map) continue;
        final val = Map<String, dynamic>.from(entry.value as Map);
        final dir = _dirForPhotoScope(parsed.scope);
        if (dir == null) continue;
        final f = File('${dir.path}/${parsed.fileName}');

        if (val['deleted'] == true) {
          final cloudDelAt = DateTime.tryParse(val['updatedAt']?.toString() ?? '');
          final localMeta = _workspacePhotoManifest[key];
          final localUpAt =
              DateTime.tryParse(localMeta?['updatedAt']?.toString() ?? '');
          final localNewerPhoto = localMeta != null &&
              localMeta['deleted'] != true &&
              localUpAt != null &&
              (cloudDelAt == null || localUpAt.isAfter(cloudDelAt));
          if (!localNewerPhoto) {
            deletedInCloud.add(key);
            if (f.existsSync()) {
              try {
                f.deleteSync();
              } catch (_) {}
              _invalidatePhotoCache(f.path);
            }
            _seededSampleFingerprints.remove(key);
            _workspacePhotoManifest[key] = {
              'fp': '',
              'updatedAt': val['updatedAt']?.toString() ??
                  DateTime.now().toIso8601String(),
              'deleted': true,
            };
          }
          continue;
        }

        final driveId = val['driveId']?.toString() ?? '';
        final fp = val['fp']?.toString() ?? '';
        if (driveId.isNotEmpty) {
          final localMatchesFp = f.existsSync() &&
              f.lengthSync() > 0 &&
              !_isSeededUntouched(parsed.scope, parsed.fileName, f) &&
              (fp.isEmpty || _fileFingerprint(f) == fp);
          if (!localMatchesFp) {
            pendingDriveByKey[key] = (
              scope: parsed.scope,
              fileName: parsed.fileName,
              targetFile: f,
              driveId: driveId,
              fp: fp,
              updatedAt: val['updatedAt']?.toString() ?? '',
            );
          } else {
            _workspacePhotoManifest[key] = {
              'fp': fp.isNotEmpty ? fp : _fileFingerprint(f),
              'driveId': driveId,
              'updatedAt': val['updatedAt']?.toString() ?? '',
              'deleted': false,
            };
          }
        }
      }
    }

    // D2. Ekstrak thumbnail foto dari workspace (sebagai preview cepat / fallback offline)
    // Pastikan thumbnail flat diarahkan presisi ke minggu/tanggal milik `ws` agar
    // foto minggu lalu / Kamis tidak pernah menyasar ke minggu aktif / Jumat!
    if (ws != null) {
      final overwriteWithWs = isCloudRestore || !localRevitNewer;
      restoredPhotos += _applyFlatWorkspaceThumbnails(
        ws,
        forceOverwrite: false,
        respectLocalEdits: !overwriteWithWs,
        deletedInCloud: deletedInCloud,
        thumbnailOnlyKeys: thumbnailOnlyKeys,
      );
    }

    // D3. Tambahkan Drive IDs dari SELURUH submission user (terlama -> terbaru) agar semua hari/minggu ikut terunduh HD
    for (final sub in effectiveSubsOldestFirst) {
      if (sub.photoDriveMap.isEmpty) continue;
      final scope = _scopeForSubmission(sub);
      final targetDir = _dirForPhotoScope(scope);
      if (targetDir == null) continue;
      for (final slotId in sub.uniquePhotoKeys) {
        final driveId = sub.driveIdFor(slotId);
        if (driveId == null || driveId.isEmpty) continue;
        final fileName = '$slotId.jpg';
        final mKey = _photoManifestKey(scope, fileName);
        if (deletedInCloud.contains(mKey)) continue;
        final f = File('${targetDir.path}/$fileName');
        final needsUpgrade = !f.existsSync() ||
            f.lengthSync() == 0 ||
            _isSeededUntouched(scope, fileName, f) ||
            thumbnailOnlyKeys.contains(mKey);
        if (needsUpgrade && !pendingDriveByKey.containsKey(mKey)) {
          pendingDriveByKey[mKey] = (
            scope: scope,
            fileName: fileName,
            targetFile: f,
            driveId: driveId,
            fp: '',
            updatedAt: sub.updatedAt.toIso8601String(),
          );
        }
      }
    }

    // E. Pastikan seluruh foto di disk terdaftar ke photoMeta agar hasPhoto bernilai true
    try {
      for (int i = 0; i < cfg.sheets.length; i++) {
        for (final s in activeSlotsForSheet(i)) {
          if (photoFile(s).existsSync() &&
              !project.photoMeta.containsKey(s.id)) {
            project.photoMeta[s.id] =
                PhotoMeta(hasGps: false, time: DateTime.now());
          }
        }
      }
      save();
      saveRehab();
      _writeDailyDocToDisk();
      _writeProgress050100ToDisk();
      saveCustomPrograms();
    } catch (_) {}

    // Deteksi jika akun teman di Cloud mencatat photoMeta namun berkas fotonya
    // belum pernah diunggah dari HP teman (misal teman masih memakai APK versi lama)
    int unbackedMetaCount = 0;
    try {
      for (final slotId in project.photoMeta.keys) {
        final f = File('${mainPhotoDir.path}/$slotId.jpg');
        final mKey = _photoManifestKey('revit', '$slotId.jpg');
        if ((!f.existsSync() || f.lengthSync() == 0) &&
            !pendingDriveByKey.containsKey(mKey)) {
          unbackedMetaCount++;
        }
      }
      if (unbackedMetaCount > 0) {
        final originText = (cloudDevId.isNotEmpty || cloudDevName.isNotEmpty)
            ? CloudSubmission.formatDeviceOriginLabel(
                deviceName: cloudDevName,
                deviceId: cloudDevId,
                currentDeviceId: _currentDeviceId,
              )
            : 'HP pengirim';
        _lastCloudSyncNotice =
            'Data teks & jadwal @${user.username} ($originText) sudah masuk, namun $unbackedMetaCount foto belum diunggah ke Cloud (minta pengirim update/buka APK terbaru online).';
      }
    } catch (_) {}

    _hasSyncedCloudOnce = true;
    if (!localRevitNewer) {
      _hasLocalUserEdits = false;
      if (wsUpdated != null) {
        _lastLocalWorkspaceEditAt = wsUpdated;
      }
    }
    if (wsUpdated != null) _lastWorkspaceSyncedAt = wsUpdated;
    _saveWorkspaceSyncState();

    _invalidateSavedPeriodsCache();
    incrementPhotoVersion(notify: false);
    notifyListeners();
    _lastWorkspaceLoadedUserId = user.id;

    // F. Unduh seluruh foto HD dari Google Drive (tanpa diputus oleh timeout login!)
    final downloadQueue = pendingDriveByKey.values.toList();
    if (downloadQueue.isNotEmpty && sheetsService.isValidUrl(appsScriptUrl)) {
      if (waitForDownloads) {
        restoredPhotos += await _runCloudPhotoDownloads(
          user,
          downloadQueue,
          onProgress: onProgress,
        );
      } else {
        unawaited(_runCloudPhotoDownloads(
          user,
          downloadQueue,
          onProgress: onProgress,
        ));
      }
    }

    if (shouldPushNewerLocal && isFirebaseConfigured) {
      unawaited(syncWorkspaceToCloud());
    }

    final baseMsg =
        'Berhasil menyinkronkan data akun @${user.username} ($restoredPhotos foto).';
    return CloudResult(
      ok: true,
      data: restoredPhotos,
      message: _lastCloudSyncNotice.isNotEmpty
          ? '$baseMsg $_lastCloudSyncNotice'
          : baseMsg,
    );
  }

  Future<void> _completeOnlineLogin(
    AppUser loggedIn, {
    void Function(String)? onProgress,
    bool waitForWorkspaceSync = true,
  }) async {
    final uname = loggedIn.username.trim().toLowerCase();
    await switchUserWorkspace(loggedIn);
    _currentSessionToken = _generateSessionToken();
    _sessionKickedMessage = null;
    sessionExpiresAt = DateTime.now().add(const Duration(days: 30));
    final idx = localUsers.indexWhere(
      (u) => u.username.toLowerCase() == uname,
    );
    if (idx >= 0) {
      localUsers[idx] = loggedIn;
    } else {
      localUsers.add(loggedIn);
    }
    saveAuthConfig();

    // Klaim sesi tunggal di Firebase segera agar perangkat lama otomatis terputus.
    await _claimCurrentUserActiveSession(loggedIn);

    if (waitForWorkspaceSync) {
      await syncUserWorkspaceFromCloud(
        loggedIn,
        onProgress: onProgress,
        waitForDownloads: false,
      )
          .timeout(const Duration(seconds: 25),
              onTimeout: () => const CloudResult<int>(ok: false, data: 0))
          .catchError((_) => const CloudResult<int>(ok: false, data: 0));
    } else {
      unawaited(
        syncUserWorkspaceFromCloud(
          loggedIn,
          onProgress: onProgress,
          waitForDownloads: false,
        ).catchError((_) => const CloudResult<int>(ok: false, data: 0)),
      );
    }

    startAutoCloudSync(runImmediately: false);
    notifyListeners();
  }

  Future<CloudResult<AppUser>> login(
    String username,
    String password, {
    void Function(String)? onProgress,
  }) async {
    final uname = username.trim().toLowerCase();

    // 1. Verifikasi ke Firebase Realtime Database (Super Cepat ~0.2 detik)
    if (isFirebaseConfigured) {
      final fbRes = await firebaseService.loginUser(
        firebaseDbUrl,
        username,
        password,
        authToken: firebaseAuthToken,
      );
      if (fbRes.ok && fbRes.data != null) {
        final loggedIn = fbRes.data!;
        loggedIn.password = password;
        await _completeOnlineLogin(
          loggedIn,
          onProgress: onProgress,
          waitForWorkspaceSync: true,
        );
        return fbRes;
      } else if (fbRes.message.contains('menunggu persetujuan')) {
        return fbRes;
      }
    }

    // 2. Jika Firebase belum merespons/tidak ada, verifikasi ke Google Spreadsheet
    if (sheetsService.isValidUrl(appsScriptUrl)) {
      final cloudRes =
          await sheetsService.loginUser(appsScriptUrl, username, password);
      if (cloudRes.ok && cloudRes.data != null) {
        final loggedIn = cloudRes.data!;
        if (isFirebaseConfigured) {
          unawaited(
            firebaseService
                .syncUser(firebaseDbUrl, loggedIn, authToken: firebaseAuthToken)
                .catchError((_) => const CloudResult<AppUser>(ok: false)),
          );
        }
        await _completeOnlineLogin(
          loggedIn,
          onProgress: onProgress,
          waitForWorkspaceSync: true,
        );
        return cloudRes;
      }
      final localSuper = localUsers.cast<AppUser?>().firstWhere(
            (u) =>
                u != null &&
                u.isSuperAdmin &&
                u.active &&
                u.username.trim().toLowerCase() == uname &&
                u.password == password,
            orElse: () => null,
          );
      if (localSuper != null) {
        if (isFirebaseConfigured) {
          unawaited(
            firebaseService
                .syncUser(firebaseDbUrl, localSuper,
                    authToken: firebaseAuthToken)
                .catchError((_) => const CloudResult<AppUser>(ok: false)),
          );
        }
        await _completeOnlineLogin(
          localSuper,
          onProgress: onProgress,
          waitForWorkspaceSync: false,
        );
        return CloudResult(
          ok: true,
          data: localSuper,
          message: 'Login Superadmin berhasil!',
        );
      }
      if (!cloudRes.message.startsWith('Gagal login cloud:')) {
        return cloudRes;
      }
    }

    // 3. Fallback cache lokal / offline
    final matchedUser = localUsers.cast<AppUser?>().firstWhere(
          (u) =>
              u != null &&
              u.username.trim().toLowerCase() == uname &&
              u.password == password,
          orElse: () => null,
        );
    if (matchedUser == null) {
      return const CloudResult(
        ok: false,
        message: 'Nama pengguna atau password salah.',
      );
    }
    if (!matchedUser.active) {
      return const CloudResult(
        ok: false,
        message: 'Akun Anda masih menunggu persetujuan (ACC) Superadmin.',
      );
    }
    final found = matchedUser;
    await switchUserWorkspace(found);
    _currentSessionToken = _generateSessionToken();
    _sessionKickedMessage = null;
    sessionExpiresAt = DateTime.now().add(const Duration(days: 30));
    if (!found.isAdminOrSuper) {
      cloudSubmissions =
          cloudSubmissions.where((s) => s.userId == found.id).toList();
    }
    saveAuthConfig();
    notifyListeners();
    return CloudResult(ok: true, data: found, message: 'Login berhasil');
  }

  /// Ajukan pendaftaran akun Pelaksana Lapangan baru (dikirim ke Superadmin untuk ACC).
  Future<CloudResult<AppUser>> registerNewUser({
    required String displayName,
    required String username,
    required String password,
  }) async {
    final uname = username.trim();
    if (uname.isEmpty || password.isEmpty) {
      return const CloudResult(
        ok: false,
        message: 'Username dan password wajib diisi.',
      );
    }
    final newUser = AppUser(
      id: 'usr-${DateTime.now().millisecondsSinceEpoch}',
      username: uname,
      password: password,
      displayName: displayName.trim().isEmpty ? uname : displayName.trim(),
      role: 'user',
      allowedPrograms: ['revitalisasi', 'rehabilitasi', 'custom'],
      active: false, // Menunggu ACC Superadmin
    );

    // 1. Simpan langsung ke Firebase Realtime Database (< 0.3s) agar seketika muncul di HP Superadmin
    if (FirebaseService.isValidDbUrl(firebaseDbUrl)) {
      await firebaseService
          .syncUser(firebaseDbUrl, newUser, authToken: firebaseAuthToken)
          .catchError((_) => const CloudResult<AppUser>(ok: false));
    }

    // 2. Simpan juga ke Google Spreadsheet
    if (sheetsService.isValidUrl(appsScriptUrl)) {
      unawaited(
        sheetsService
            .registerUser(appsScriptUrl, newUser)
            .catchError((_) => const CloudResult<AppUser>(ok: false)),
      );
    }

    // 3. Simpan ke cache lokal
    final idx = localUsers.indexWhere(
      (u) => u.username.toLowerCase() == uname.toLowerCase(),
    );
    if (idx >= 0) {
      localUsers[idx] = newUser;
    } else {
      localUsers.add(newUser);
    }
    saveAuthConfig();
    notifyListeners();

    return CloudResult(
      ok: true,
      data: newUser,
      message:
          'Permintaan akun baru berhasil dikirim ke Superadmin! Akun akan aktif setelah di-ACC oleh Superadmin.',
    );
  }

  /// Ubah / reset kata sandi untuk semua peran (User, Admin, Superadmin).
  Future<CloudResult<void>> resetPasswordByUsername({
    required String username,
    required String newPassword,
  }) async {
    final uname = username.trim().toLowerCase();
    if (uname.isEmpty || newPassword.isEmpty) {
      return const CloudResult(
        ok: false,
        message: 'Username dan kata sandi baru wajib diisi.',
      );
    }

    final idx = localUsers.indexWhere(
      (u) => u.username.trim().toLowerCase() == uname,
    );
    AppUser? updatedLocal;
    if (idx >= 0) {
      localUsers[idx].password = newPassword;
      updatedLocal = localUsers[idx];
      if (currentUser?.id == updatedLocal.id) {
        currentUser!.password = newPassword;
      }
      saveAuthConfig();
      notifyListeners();
    }

    if (sheetsService.isValidUrl(appsScriptUrl)) {
      var res = await sheetsService.resetPassword(
        appsScriptUrl,
        username: uname,
        newPassword: newPassword,
      );
      if (!res.ok &&
          updatedLocal != null &&
          res.message.contains('Action POST')) {
        final up = await sheetsService.upsertUser(appsScriptUrl, updatedLocal);
        res = CloudResult(ok: up.ok, message: up.message);
      }
      if (res.ok && isFirebaseConfigured && updatedLocal != null) {
        unawaited(
          firebaseService
              .syncUser(firebaseDbUrl, updatedLocal,
                  authToken: firebaseAuthToken)
              .catchError((_) => const CloudResult<AppUser>(ok: false)),
        );
      }
      return res;
    }

    if (updatedLocal == null) {
      return CloudResult(
        ok: false,
        message: 'Username "$username" tidak ditemukan.',
      );
    }
    if (isFirebaseConfigured) {
      await firebaseService.syncUser(
        firebaseDbUrl,
        updatedLocal,
        authToken: firebaseAuthToken,
      );
    }
    return const CloudResult(
      ok: true,
      message: 'Kata sandi berhasil diperbarui!',
    );
  }

  Future<void> logout() async {
    final prevUser = currentUser;
    final prevToken = _currentSessionToken;
    stopAutoCloudSync();
    _cloudWorkspaceSyncTimer?.cancel();
    _saveProjectDebounceTimer?.cancel();
    _saveRehabDebounceTimer?.cancel();
    _saveCustomDebounceTimer?.cancel();
    _saveDailyDocDebounceTimer?.cancel();
    _saveProgress050100DebounceTimer?.cancel();
    _historySnapshotTimer?.cancel();
    flushPendingSaves();
    if (isFirebaseConfigured &&
        prevUser != null &&
        !(prevUser.isAdminOrSuper)) {
      try {
        final stillOwner = await checkActiveSessionNow(claimIfMissing: false)
            .timeout(const Duration(seconds: 3));
        if (stillOwner && currentUser?.id == prevUser.id) {
          await syncWorkspaceToCloud(triggerDriveUpload: false)
              .timeout(const Duration(seconds: 3));
          if (prevToken.isNotEmpty) {
            await firebaseService
                .clearActiveSessionIfTokenMatches(
                  firebaseDbUrl,
                  prevUser.id,
                  prevToken,
                  authToken: firebaseAuthToken,
                )
                .timeout(const Duration(seconds: 3));
          }
        }
      } catch (_) {}
    }

    _isCloudPhotoSyncing = false;
    _cloudSyncStatusMessage = '';

    if (activeCustomRevitId != null) {
      save();
      activeCustomRevitId = null;
    }

    restoreLegacyRevitalisasiRooms();
    rehabProject.photoLabels = RehabProject().photoLabels;
    for (final cp in customPrograms) {
      if (cp.templateType == 'revitalisasi' && cp.revitalisasiData != null) {
        final rList = cp.revitalisasiData!['rooms'];
        if (rList is List) {
          for (final rm in rList) {
            if (rm is Map && _isLegacyOmahRoom(rm['name']?.toString() ?? '')) {
              rm['name'] = 'RUANG KELAS 1';
            }
          }
        }
      } else if (cp.templateType == 'rehabilitasi' &&
          cp.rehabilitasiData != null) {
        cp.rehabilitasiData!['photoLabels'] = RehabProject().photoLabels;
      }
    }

    currentUser = null;
    _lastWorkspaceLoadedUserId = null;
    _currentSessionToken = '';
    _sessionKickedMessage = null;
    sessionExpiresAt = null;
    cloudSubmissions = [];
    saveAuthConfig();
    notifyListeners();
  }

  Future<CloudResult<List<AppUser>>> refreshUsersFromCloud() async {
    bool anyOk = false;
    final List<AppUser> merged = List<AppUser>.from(localUsers);

    void mergeUserList(List<AppUser> incoming) {
      for (final u in incoming) {
        final idx = merged.indexWhere(
          (x) =>
              x.id == u.id ||
              x.username.trim().toLowerCase() ==
                  u.username.trim().toLowerCase(),
        );
        if (idx >= 0) {
          if (u.password.isEmpty && merged[idx].password.isNotEmpty) {
            u.password = merged[idx].password;
          }
          // Jika akun di lokal/merged sudah aktif, jangan pernah ditimpa nonaktif oleh data lama
          if (merged[idx].active && !u.active) {
            continue;
          }
          // Jika profil di HP ini sudah custom HD tapi respon cloud masih kosong/lama, pertahankan foto lokal
          if (merged[idx].avatarType == 'custom' &&
              merged[idx].avatarBase64.isNotEmpty &&
              (u.avatarType != 'custom' || u.avatarBase64.isEmpty)) {
            u.avatarType = merged[idx].avatarType;
            u.avatarBase64 = merged[idx].avatarBase64;
          }
          merged[idx] = u;
        } else {
          merged.add(u);
        }
      }
    }

    // 1. Tarik dari Firebase Realtime Database (Super Cepat ~0.2s)
    if (FirebaseService.isValidDbUrl(firebaseDbUrl)) {
      final fbRes = await firebaseService.fetchUsers(
        firebaseDbUrl,
        authToken: firebaseAuthToken,
      );
      if (fbRes.ok && fbRes.data != null && fbRes.data!.isNotEmpty) {
        mergeUserList(fbRes.data!);
        anyOk = true;
      }
    }

    // 2. Tarik dari Google Spreadsheet jika URL valid
    if (sheetsService.isValidUrl(appsScriptUrl)) {
      final shRes = await sheetsService.fetchUsers(appsScriptUrl);
      if (shRes.ok && shRes.data != null && shRes.data!.isNotEmpty) {
        mergeUserList(shRes.data!);
        anyOk = true;
      }
    }

    if (anyOk) {
      bool usersChanged = false;
      if (merged.length != localUsers.length) {
        usersChanged = true;
      } else {
        for (var i = 0; i < merged.length; i++) {
          if (merged[i].id != localUsers[i].id ||
              merged[i].role != localUsers[i].role ||
              merged[i].displayName != localUsers[i].displayName ||
              merged[i].active != localUsers[i].active ||
              merged[i].password != localUsers[i].password ||
              merged[i].avatarType != localUsers[i].avatarType ||
              merged[i].avatarBase64 != localUsers[i].avatarBase64 ||
              merged[i].allowedPrograms.length !=
                  localUsers[i].allowedPrograms.length) {
            usersChanged = true;
            break;
          }
        }
      }

      localUsers = merged;
      _seedDefaultUsersIfEmpty();

      // Sinkronisasi data currentUser jika diedit oleh Admin di HP lain
      if (currentUser != null) {
        final myUname = currentUser!.username.trim().toLowerCase();
        final freshMe = localUsers.cast<AppUser?>().firstWhere(
              (u) =>
                  u != null &&
                  (u.id == currentUser!.id ||
                      u.username.trim().toLowerCase() == myUname),
              orElse: () => null,
            );
        if (freshMe != null) {
          if (!freshMe.active) {
            logout();
            NotificationService.instance.showCustomNotification(
              title: '⚠️ Akun Dinonaktifkan',
              body:
                  'Akun Anda (@${freshMe.username}) telah dinonaktifkan oleh Administrator.',
            );
          } else if (freshMe.role != currentUser!.role ||
              freshMe.displayName != currentUser!.displayName ||
              freshMe.password != currentUser!.password ||
              freshMe.avatarType != currentUser!.avatarType ||
              freshMe.avatarBase64 != currentUser!.avatarBase64 ||
              freshMe.allowedPrograms.length !=
                  currentUser!.allowedPrograms.length) {
            final oldRole = currentUser!.role;
            currentUser = freshMe;
            usersChanged = true;
            if (oldRole != freshMe.role) {
              NotificationService.instance.showCustomNotification(
                title: '👤 Peran Akun Diperbarui',
                body:
                    'Peran akun Anda kini adalah ${freshMe.role.toUpperCase()}.',
              );
            }
          }
        }
      }

      if (usersChanged) {
        saveAuthConfig();
        notifyListeners();
      }
      return CloudResult(
        ok: true,
        data: localUsers,
        message: 'Daftar user tersinkronisasi (${localUsers.length} akun)',
      );
    }

    return CloudResult(
      ok: true,
      data: localUsers,
      message: 'Mode lokal (menampilkan cache pengguna)',
    );
  }

  Future<CloudResult<AppUser>> upsertUser(AppUser user) async {
    final uname = user.username.trim().toLowerCase();
    final oldDuplicates = localUsers
        .where(
          (u) => u.username.trim().toLowerCase() == uname && u.id != user.id,
        )
        .toList();
    for (final old in oldDuplicates) {
      localUsers.removeWhere((u) => u.id == old.id);
      if (FirebaseService.isValidDbUrl(firebaseDbUrl)) {
        unawaited(firebaseService.deleteUser(firebaseDbUrl, old.id,
            authToken: firebaseAuthToken));
      }
    }

    final idx = localUsers.indexWhere(
      (u) =>
          u.id == user.id ||
          u.username.toLowerCase() == user.username.toLowerCase(),
    );
    if (idx >= 0) {
      localUsers[idx] = user;
    } else {
      localUsers.add(user);
    }
    if (currentUser != null &&
        (currentUser!.id == user.id ||
            currentUser!.username.trim().toLowerCase() == uname)) {
      currentUser = user;
    }
    saveAuthConfig();
    notifyListeners();

    // 1. Simpan ke Firebase Realtime Database seketika agar status ACC langsung aktif di semua HP lain
    if (FirebaseService.isValidDbUrl(firebaseDbUrl)) {
      await firebaseService
          .syncUser(firebaseDbUrl, user, authToken: firebaseAuthToken)
          .catchError((_) => const CloudResult<AppUser>(ok: false));
    }

    // 2. Simpan juga ke Google Spreadsheet
    if (sheetsService.isValidUrl(appsScriptUrl)) {
      await sheetsService.upsertUser(appsScriptUrl, user);
    }

    return CloudResult(
      ok: true,
      data: user,
      message: 'Akun @${user.username} berhasil diperbarui di cloud!',
    );
  }

  Future<CloudResult<AppUser>> updateUserAvatar(
    AppUser user,
    String avatarBase64,
  ) async {
    user.avatarType = 'custom';
    user.avatarBase64 = avatarBase64;
    if (currentUser?.id == user.id ||
        currentUser?.username.trim().toLowerCase() ==
            user.username.trim().toLowerCase()) {
      currentUser = user;
    }
    final uIdx = localUsers.indexWhere((u) => u.id == user.id);
    if (uIdx >= 0) {
      localUsers[uIdx] = user;
    }
    saveAuthConfig();
    notifyListeners();
    return upsertUser(user);
  }

  Future<CloudResult<bool>> removeUser(String userId) async {
    localUsers.removeWhere((u) => u.id == userId);
    saveAuthConfig();
    notifyListeners();

    if (FirebaseService.isValidDbUrl(firebaseDbUrl)) {
      await firebaseService
          .deleteUser(firebaseDbUrl, userId, authToken: firebaseAuthToken)
          .catchError((_) => const CloudResult<void>(ok: false));
    }

    if (sheetsService.isValidUrl(appsScriptUrl)) {
      await sheetsService.deleteUser(appsScriptUrl, userId);
    }

    return const CloudResult(
        ok: true, data: true, message: 'Akun berhasil dihapus');
  }

  void addCustomProgram(CustomProgram cp) {
    if (cp.templateType == 'revitalisasi' && cp.revitalisasiData == null) {
      final now = DateTime.now();
      final p = Project(
        school: cp.institution.isNotEmpty ? cp.institution : cp.name,
        npsn: '',
        kab: cfg.school.length > 2 ? cfg.school[2] : '',
        prov: cfg.school.length > 3 ? cfg.school[3] : '',
        ketua: currentUser?.displayName ?? '',
        pengawas: '',
        minggu: 1,
        bulan: 1,
        mulai: DateTime(now.year, now.month, now.day - (now.weekday - 1)),
        toolsMaster: [...cfg.tools],
        materialsMaster: [...cfg.materials],
      );
      cp.revitalisasiData = p.toJson();
    } else if (cp.templateType == 'rehabilitasi' &&
        cp.rehabilitasiData == null) {
      final r = RehabProject();
      r.namaPekerjaan = cp.name;
      if (cp.institution.isNotEmpty) r.lokasi = cp.institution;
      cp.rehabilitasiData = r.toJson();
    } else if (cp.templateType == 'custom' && cp.customData == null) {
      final cd = CustomFormatData(
        leaderName: currentUser?.displayName ?? '',
      );
      cp.customData = cd.toJson();
    }
    customPrograms.add(cp);
    if (_hasDir) {
      customPhotoDir(cp.id).createSync(recursive: true);
    }
    customChanged(forceCheckpoint: true);
  }

  void updateCustomProgram(CustomProgram cp, {bool forceCheckpoint = false}) {
    final idx = customPrograms.indexWhere((e) => e.id == cp.id);
    if (idx >= 0) {
      cp.updatedAt = DateTime.now();
      customPrograms[idx] = cp;
      customChanged(forceCheckpoint: forceCheckpoint);
    }
  }

  void deleteCustomProgram(String id) {
    customPrograms.removeWhere((e) => e.id == id);
    final customScope = 'custom/$id';
    final existingKeys = _workspacePhotoManifest.keys
        .where((k) => k.startsWith('$customScope::'))
        .toList();
    for (final k in existingKeys) {
      final parsed = _parsePhotoManifestKey(k);
      if (parsed != null) {
        markWorkspacePhotoDeleted(scope: customScope, fileName: parsed.fileName);
      }
    }
    if (_hasDir) {
      final dir = customPhotoDir(id);
      if (dir.existsSync()) {
        dir.deleteSync(recursive: true);
      }
    }
    customChanged(forceCheckpoint: true);
  }

  /// Duplikat proyek Revitalisasi menjadi entri program baru di Menu Custom
  Future<CustomProgram> duplicateRevitalisasiProject({String? newTitle}) async {
    final title = (newTitle != null && newTitle.trim().isNotEmpty)
        ? newTitle.trim()
        : '${project.school} (Duplikat)';
    final clonedData = Map<String, dynamic>.from(
        jsonDecode(jsonEncode(project.toJson())) as Map);
    clonedData['school'] = title;

    final cp = CustomProgram(
      id: 'revit_${DateTime.now().millisecondsSinceEpoch}',
      name: title,
      institution: project.school,
      templateType: 'revitalisasi',
      revitalisasiData: clonedData,
      updatedAt: DateTime.now(),
    );
    addCustomProgram(cp);
    return cp;
  }

  /// Duplikat proyek Rehabilitasi menjadi entri program baru di Menu Custom
  Future<CustomProgram> duplicateRehabProject({String? newTitle}) async {
    final title = (newTitle != null && newTitle.trim().isNotEmpty)
        ? newTitle.trim()
        : '${rehabProject.namaPekerjaan} (Duplikat)';
    final clonedData = Map<String, dynamic>.from(
        jsonDecode(jsonEncode(rehabProject.toJson())) as Map);
    clonedData['namaPekerjaan'] = title;

    final cp = CustomProgram(
      id: 'rehab_${DateTime.now().millisecondsSinceEpoch}',
      name: title,
      institution: rehabProject.instansi,
      templateType: 'rehabilitasi',
      rehabilitasiData: clonedData,
      updatedAt: DateTime.now(),
    );
    addCustomProgram(cp);
    return cp;
  }

  /// Duplikat format Custom Program
  Future<CustomProgram> duplicateCustomProgram(String customProgramId,
      {String? newTitle}) async {
    final idx = customPrograms.indexWhere((e) => e.id == customProgramId);
    if (idx < 0) throw StateError('Program custom tidak ditemukan');
    final src = customPrograms[idx];
    final title = (newTitle != null && newTitle.trim().isNotEmpty)
        ? newTitle.trim()
        : '${src.name} (Duplikat)';

    final cp = CustomProgram(
      id: 'custom_${DateTime.now().millisecondsSinceEpoch}',
      name: title,
      institution: src.institution,
      templateType: src.templateType,
      revitalisasiData: src.revitalisasiData != null
          ? Map<String, dynamic>.from(
              jsonDecode(jsonEncode(src.revitalisasiData!)) as Map)
          : null,
      rehabilitasiData: src.rehabilitasiData != null
          ? Map<String, dynamic>.from(
              jsonDecode(jsonEncode(src.rehabilitasiData!)) as Map)
          : null,
      customData: src.customData != null
          ? Map<String, dynamic>.from(
              jsonDecode(jsonEncode(src.customData!)) as Map)
          : null,
      updatedAt: DateTime.now(),
    );
    addCustomProgram(cp);
    return cp;
  }

  /// Nama subfolder Google Drive berdasarkan hari, tanggal, dan tahun (mis. `Selasa, 17 November 2026`).
  static String formatDriveDayFolderName(DateTime dt) {
    const days = [
      'Senin',
      'Selasa',
      'Rabu',
      'Kamis',
      'Jumat',
      'Sabtu',
      'Minggu'
    ];
    const months = [
      'Januari',
      'Februari',
      'Maret',
      'April',
      'Mei',
      'Juni',
      'Juli',
      'Agustus',
      'September',
      'Oktober',
      'November',
      'Desember'
    ];
    final dName = days[(dt.weekday - 1).clamp(0, 6)];
    final mName = months[(dt.month - 1).clamp(0, 11)];
    return '$dName, ${dt.day} $mName ${dt.year}';
  }

  /// Format struktur direktori bertingkat rapi di Google Drive:
  /// `LaporanHarian > {revitalisasi | rehabilitasi | custom} > {hari, tanggal, tahun} > {username} > {Dokumen | Foto}`
  static String formatDriveHierarchy({
    required String programType,
    String? customProgramName,
    required DateTime dt,
    required String username,
    String? subFolder, // 'Foto' atau 'Dokumen'
  }) {
    final progFolder = (programType == 'rehabilitasi')
        ? 'Rehabilitasi'
        : (programType == 'dok_harian')
            ? 'Dokumentasi_Harian'
            : (programType == '0_50_100')
                ? 'Dokumentasi_0_50_100'
                : (programType == 'custom'
                    ? 'Custom/${customProgramName != null && customProgramName.isNotEmpty ? customProgramName.replaceAll(RegExp(r'[\\\/]+'), '-') : 'Program'}'
                    : 'Revitalisasi');
    final dateFolder = formatDriveDayFolderName(dt);
    final userFolder = username.trim().isNotEmpty ? username.trim() : 'User';
    if (subFolder != null && subFolder.isNotEmpty) {
      return '$progFolder/$dateFolder/$userFolder/$subFolder';
    }
    return '$progFolder/$dateFolder/$userFolder';
  }

  int? _dayIndexFromPhotoFilename(String filename) {
    final m = RegExp(r'^(?:rehab_)?h([1-7])_', caseSensitive: false)
        .firstMatch(filename);
    if (m != null) {
      return (int.tryParse(m.group(1)!) ?? 1) - 1;
    }
    return null;
  }

  DateTime _dateForProgramDay({
    required String programType,
    int? dayIndex,
    Project? revitProj,
    RehabProject? rehabProj,
  }) {
    if (programType == 'dok_harian') {
      return dailyDocProject.tanggal;
    }
    if (programType == '0_50_100') {
      return progress050100Project.tanggal;
    }
    if (dayIndex == null || dayIndex < 0 || dayIndex > 6) {
      return DateTime.now();
    }
    if (programType == 'rehabilitasi' && rehabProj != null) {
      return rehabProj.dateOf(dayIndex);
    }
    if (revitProj != null) {
      return revitProj.dateOf(dayIndex);
    }
    return DateTime.now();
  }

  void _enqueuePendingSync({
    required String id,
    required String clientUuid,
    required String programType,
    String? customProgramId,
    int? singleDayIndex,
    bool isProgress0_50_100 = false,
    required String programName,
    required String title,
    required String error,
  }) {
    final idx = pendingSyncQueue.indexWhere((t) => t.id == id);
    if (idx >= 0) {
      pendingSyncQueue[idx].lastError = error;
      pendingSyncQueue[idx].retryCount += 1;
      pendingSyncQueue[idx].programName = programName;
      pendingSyncQueue[idx].title = title;
      pendingSyncQueue[idx].singleDayIndex = singleDayIndex;
      pendingSyncQueue[idx].isProgress0_50_100 = isProgress0_50_100;
      if (pendingSyncQueue[idx].clientUuid.isEmpty) {
        pendingSyncQueue[idx].clientUuid = clientUuid;
      }
    } else {
      pendingSyncQueue.add(PendingSyncTask(
        id: id,
        clientUuid: clientUuid,
        programType: programType,
        customProgramId: customProgramId,
        singleDayIndex: singleDayIndex,
        isProgress0_50_100: isProgress0_50_100,
        programName: programName,
        title: title,
        createdAt: DateTime.now(),
        lastError: error,
        retryCount: 1,
      ));
    }
    saveAuthConfig();
    notifyListeners();
  }

  /// Sinkronisasi & kirim laporan ke Admin (Google Spreadsheet + Google Drive per folder hari).
  /// Mendukung pengiriman 1 hari tertentu ([singleDayIndex]: 0=Senin..6=Minggu) maupun mingguan (`null`),
  /// serta otomatis mengunggah foto, Excel (.xlsx), dan PDF (.pdf) ke folder hari masing-masing di Drive.
  Future<CloudResult<CloudSubmission>> pushActiveProgramToCloud({
    required String programType,
    String? customProgramId,
    int? singleDayIndex,
    bool includeDocuments = true,
    bool isProgress0_50_100 = false,
    void Function(String status)? onProgress,
  }) async {
    final user = currentUser ??
        AppUser(
          id: 'anon',
          username: 'user',
          password: '',
          displayName: 'Pelaksana',
        );

    late Map<String, dynamic> payload;
    Directory? srcPhotoDir;
    late String submissionId;
    late String programName;
    late String title;
    late int week;
    String effectiveProgramType = programType;
    Project? activeRevit;
    RehabProject? activeRehab;
    CustomProgram? activeCustom;

    if (programType == 'dok_harian') {
      programName = 'Dokumentasi Harian';
      title = dailyDocProject.pekerjaan.isNotEmpty
          ? dailyDocProject.pekerjaan
          : 'Dokumentasi Harian';
      week = 1;
      payload = dailyDocProject.toJson();
      srcPhotoDir = _hasDir ? dailyDocPhotoDir : null;
    } else if (programType == '0_50_100') {
      programName = 'Dokumentasi 0% 50% 100%';
      title = progress050100Project.pekerjaan.isNotEmpty
          ? progress050100Project.pekerjaan
          : 'Dokumentasi 0% 50% 100%';
      week = 1;
      payload = progress050100Project.toJson();
      srcPhotoDir = _hasDir ? progress050100PhotoDir : null;
    } else if (programType == 'rehabilitasi') {
      programName =
          isProgress0_50_100 ? 'Progres Fisik 0%, 50%, 100%' : 'Rehabilitasi';
      title = rehabProject.namaPekerjaan;
      week = rehabProject.minggu;
      payload = rehabProject.toJson();
      srcPhotoDir = _hasDir ? rehabPhotoDir : null;
      activeRehab = rehabProject;
    } else if (programType == 'custom' && customProgramId != null) {
      final cpIdx = customPrograms.indexWhere((e) => e.id == customProgramId);
      if (cpIdx < 0) {
        return const CloudResult(
          ok: false,
          message: 'Program custom tidak ditemukan untuk disinkronkan.',
        );
      }
      final cp = customPrograms[cpIdx];
      activeCustom = cp;
      programName = cp.name;
      title = cp.institution.isNotEmpty ? cp.institution : cp.name;
      if (cp.templateType == 'revitalisasi') {
        effectiveProgramType = 'revitalisasi';
        activeRevit = cp.revitalisasiData != null
            ? Project.fromJson(cp.revitalisasiData!)
            : project;
        week = activeRevit.minggu;
      } else if (cp.templateType == 'rehabilitasi') {
        effectiveProgramType = 'rehabilitasi';
        activeRehab = cp.rehabilitasiData != null
            ? RehabProject.fromJson(cp.rehabilitasiData!)
            : RehabProject();
        week = activeRehab.minggu;
      } else {
        effectiveProgramType = 'custom';
        week = CustomFormatData.fromJson(cp.customData ?? {}).weekNumber;
      }
      payload = cp.toJson();
      srcPhotoDir = _hasDir ? customPhotoDir(cp.id) : null;
    } else {
      programName = 'Revitalisasi';
      title = project.school;
      week = project.minggu;
      payload = project.toJson();
      srcPhotoDir = _hasDir ? photoDir : null;
      activeRevit = project;
    }

    final editingSub = activeEditingSubmission;
    final effectiveUser = editingSub != null
        ? AppUser(
            id: editingSub.userId,
            username: editingSub.username,
            password: '',
            displayName: editingSub.displayName,
            role: 'user',
          )
        : user;

    final daySuffix =
        singleDayIndex != null ? '_H${singleDayIndex + 1}' : '_all';
    final weekSuffix = '_M$week';
    if (editingSub != null && editingSub.id.isNotEmpty) {
      submissionId = editingSub.id;
    } else if (programType == 'dok_harian') {
      submissionId =
          '${effectiveUser.id}_dok_harian_${_dateKey(dailyDocProject.tanggal)}';
    } else if (programType == '0_50_100') {
      submissionId =
          '${effectiveUser.id}_0_50_100_${_dateKey(progress050100Project.tanggal)}';
    } else if (isProgress0_50_100) {
      submissionId = '${effectiveUser.id}_rehab_progres_0_50_100$weekSuffix';
    } else if (programType == 'rehabilitasi') {
      submissionId = '${effectiveUser.id}_rehab$weekSuffix$daySuffix';
    } else if (programType == 'custom' && activeCustom != null) {
      submissionId =
          '${effectiveUser.id}_custom_${activeCustom.id}$weekSuffix$daySuffix';
    } else {
      submissionId = '${effectiveUser.id}_revit$weekSuffix$daySuffix';
    }

    // Deteksi jika laporan tanggal lampau / susulan (kemarin atau minggu lalu)
    final now = DateTime.now();
    final todayStart = DateTime(now.year, now.month, now.day);
    DateTime? reportDate;
    if (effectiveProgramType == 'dok_harian') {
      reportDate = dailyDocProject.tanggal;
    } else if (effectiveProgramType == '0_50_100') {
      reportDate = progress050100Project.tanggal;
    } else if (effectiveProgramType == 'rehabilitasi' && activeRehab != null) {
      reportDate = activeRehab.dateOf((singleDayIndex ?? 0).clamp(0, 6));
    } else if (activeRevit != null) {
      reportDate = activeRevit.dateOf((singleDayIndex ?? 0).clamp(0, 6));
    }
    final isLate = reportDate != null && reportDate.isBefore(todayStart);
    if (isLate) {
      title = '[Laporan Susulan] $title';
    }

    final existingQueueIdx =
        pendingSyncQueue.indexWhere((t) => t.id == submissionId);
    final clientUuid = (existingQueueIdx >= 0 &&
            pendingSyncQueue[existingQueueIdx].clientUuid.isNotEmpty)
        ? pendingSyncQueue[existingQueueIdx].clientUuid
        : generateSyncUuid();

    // Pastikan submissionId tidak terblokir di blacklist lokal maupun cloud
    deletedSubmissionIds.remove(submissionId);
    readSubmissionIds.remove(submissionId);
    if (FirebaseService.isValidDbUrl(firebaseDbUrl)) {
      unawaited(
        firebaseService
            .unmarkDeletedSubmission(
              firebaseDbUrl,
              submissionId,
              authToken: firebaseAuthToken,
            )
            .catchError((_) => const CloudResult(ok: false)),
      );
    }

    if (!sheetsService.isValidUrl(appsScriptUrl)) {
      _enqueuePendingSync(
        id: submissionId,
        clientUuid: clientUuid,
        programType: programType,
        customProgramId: customProgramId,
        singleDayIndex: singleDayIndex,
        isProgress0_50_100: isProgress0_50_100,
        programName: programName,
        title: title,
        error: 'URL Google Apps Script belum diatur.',
      );
      return const CloudResult(
        ok: false,
        message:
            'URL Google Apps Script belum diatur. Data disimpan di antrean offline lokal.',
      );
    }

    final existingIdx =
        cloudSubmissions.indexWhere((s) => s.id == submissionId);
    final photoDriveMap = existingIdx >= 0
        ? Map<String, String>.from(cloudSubmissions[existingIdx].photoDriveMap)
        : <String, String>{};
    final dayFolderUrls = existingIdx >= 0
        ? Map<String, String>.from(cloudSubmissions[existingIdx].dayFolderUrls)
        : <String, String>{};
    final reportFileUrls = existingIdx >= 0
        ? Map<String, String>.from(cloudSubmissions[existingIdx].reportFileUrls)
        : <String, String>{};

    // Ambil daftar foto aktif khusus untuk modul & hari yang dipilih
    // (Jaminan 100% bebas dari duplikasi file, sidecar .hd_*, maupun berkas orphan)
    final activePhotoFiles = activePhotoFilesForProgram(
      programType: programType,
      singleDayIndex: singleDayIndex,
      isProgress0_50_100: isProgress0_50_100,
      customProgramId: customProgramId,
    );

    // Bersihkan photoDriveMap dari berkas stale/orphan yang sudah tidak aktif & file sidecar
    final activePhotoNames = activePhotoFiles.map((f) => f.uri.pathSegments.last).toSet();
    photoDriveMap.removeWhere((k, _) {
      final name = k.toLowerCase().endsWith('.jpg') ? k : '$k.jpg';
      return isHdSidecarName(name) ||
          name.contains('.hd_') ||
          name.contains('_hd_') ||
          (!activePhotoNames.contains(name) && !activePhotoNames.contains(k));
    });

    // 1. Susun thumbnail foto super ringan (~18 KB) terlebih dahulu secara paralel
    // agar data & thumbnail instan langsung masuk ke Admin via Firebase (< 1 detik).
    final photoThumbnails = <String, String>{};
    if (activePhotoFiles.isNotEmpty) {
      const thumbBatch = 4;
      for (var i = 0; i < activePhotoFiles.length; i += thumbBatch) {
        final batch = activePhotoFiles.skip(i).take(thumbBatch).toList();
        final thumbEntries = await Future.wait(batch.map((pf) async {
          try {
            final name = pf.uri.pathSegments.last;
            // Bersihkan ekstensi agar aman dan valid di Firebase Realtime Database (kunci JSON dilarang ada tanda '.')
            final cleanKey = name.toLowerCase().endsWith('.jpg')
                ? name.substring(0, name.length - 4)
                : name.replaceAll('.', '_');
            final raw = await pf.readAsBytes();
            final thumb =
                await Isolate.run(() => resizeJpegBytesForExport(raw, 800, 78));
            return MapEntry(cleanKey, base64Encode(thumb));
          } catch (_) {
            return null;
          }
        }));
        for (final e in thumbEntries) {
          if (e != null) photoThumbnails[e.key] = e.value;
        }
      }
    }
    payload['photoThumbnails'] = photoThumbnails;

    // 2. Siapkan penamaan file & label folder Drive per hari
    final safeUserPrefix =
        effectiveUser.username.replaceAll(RegExp(r'[^\w-]+'), '_').toUpperCase();
    final sentDayLabels = <String>{};
    if (singleDayIndex != null && (activeRevit != null || activeRehab != null)) {
      final dIdx = singleDayIndex.clamp(0, 6);
      final dt = activeRehab?.dateOf(dIdx) ?? activeRevit!.dateOf(dIdx);
      const bln = [
        'Januari',
        'Februari',
        'Maret',
        'April',
        'Mei',
        'Juni',
        'Juli',
        'Agustus',
        'September',
        'Oktober',
        'November',
        'Desember'
      ];
      sentDayLabels
          .add('${hariNama[dIdx]}, ${dt.day} ${bln[dt.month - 1]} ${dt.year}');
    }
    final uploadErrors = <String>[];

    Future<void> uploadDoc({
      required String dayFolder,
      required String filePath,
      required String driveName,
      required String mimeType,
    }) async {
      for (var attempt = 1; attempt <= 2; attempt++) {
        try {
          final f = File(filePath);
          if (!f.existsSync()) {
            uploadErrors.add('$driveName: berkas lokal tidak ditemukan');
            return;
          }
          final bytes = await f.readAsBytes();
          final uuid = attempt > 1
              ? '${clientUuid}_${driveName}_${bytes.length}_retry$attempt'
              : '${clientUuid}_${driveName}_${bytes.length}';
          final up = await sheetsService
              .uploadReportFileBytes(
                appsScriptUrl,
                filename: driveName,
                mimeType: mimeType,
                bytes: bytes,
                dayFolder: dayFolder,
                clientUuid: uuid,
              )
              .timeout(const Duration(seconds: 90));
          if (up.ok && up.data != null) {
            reportFileUrls[driveName] = up.data!.fileUrl;
            if (up.data!.folderUrl.isNotEmpty) {
              dayFolderUrls[dayFolder] = up.data!.folderUrl;
            }
            return;
          } else {
            if (attempt == 1) {
              await Future.delayed(const Duration(milliseconds: 1000));
              continue;
            }
            uploadErrors.add('$driveName: ${up.message}');
          }
        } catch (e) {
          if (attempt == 1) {
            await Future.delayed(const Duration(milliseconds: 1000));
            continue;
          }
          uploadErrors.add('$driveName: $e');
        }
      }
    }

    // 3. Jalankan Sinkronisasi Kilat Firebase secara paralel dengan proses unggah berkas
    // Admin langsung melihat data masuk dalam hitungan detik!
    onProgress?.call('Menyinkronkan data seketika ke Admin...');
    if (_currentDeviceId.isNotEmpty) {
      payload['updatedByDeviceId'] = _currentDeviceId;
    }
    payload['updatedByDeviceName'] = currentDeviceName;
    final fastSub = CloudSubmission(
      id: submissionId,
      userId: effectiveUser.id,
      username: effectiveUser.username,
      displayName: effectiveUser.displayName,
      programType: programType,
      programName: programName,
      title: title,
      weekNumber: week,
      updatedAt: DateTime.now(),
      payloadJson: payload,
      photoDriveMap: photoDriveMap,
      dayFolderUrls: dayFolderUrls,
      reportFileUrls: reportFileUrls,
      dayLabels: sentDayLabels.toList(),
      summary: isProgress0_50_100
          ? 'Progres 0%, 50%, 100% (${photoThumbnails.length} foto)'
          : 'Sinkronisasi instan (${photoThumbnails.length} foto)',
      deviceId: _currentDeviceId,
      deviceName: currentDeviceName,
    );

    Future<bool>? initialFbFuture;
    if (FirebaseService.isValidDbUrl(firebaseDbUrl)) {
      initialFbFuture = firebaseService
          .pushSubmission(firebaseDbUrl, fastSub, authToken: firebaseAuthToken)
          .then((r) => r.ok)
          .catchError((_) => false);
    }

    // 4. Jalankan Upload Foto ke Drive & Pembuatan Berkas Excel+PDF secara PARALEL BERSAMAAN
    final parallelTasks = <Future<void>>[];
    int pendingPhotosCount = 0;

    // Task A: Unggah Foto Dokumentasi Lapangan ke Subfolder Drive (Secara Paralel Penuh)
    if (includeDocuments && activePhotoFiles.isNotEmpty) {
      final files = activePhotoFiles;

      final pendingUploads = <({
        File file,
        String name,
        String fp,
        String fpKey,
        String dayFolder,
      })>[];

      for (final f in files) {
        final name = f.uri.pathSegments.last;
        final stat = f.statSync();
        final fp = '${stat.size}_${stat.modified.millisecondsSinceEpoch}';
        final fpKey = '${submissionId}_$name';
        final needsUpload =
            !photoDriveMap.containsKey(name) || _photoFingerprints[fpKey] != fp;

        if (needsUpload) {
          final photoDayIdx =
              _dayIndexFromPhotoFilename(name) ?? singleDayIndex;
          final photoDate = _dateForProgramDay(
            programType: effectiveProgramType,
            dayIndex: photoDayIdx,
            revitProj: activeRevit,
            rehabProj: activeRehab,
          );
          final dayFolder = isProgress0_50_100
              ? 'Rehabilitasi/Progres_0_50_100/${user.username}/Foto'
              : formatDriveHierarchy(
                  programType: effectiveProgramType,
                  customProgramName: activeCustom?.name,
                  dt: photoDate,
                  username: user.username,
                  subFolder: 'Foto',
                );
          pendingUploads.add((
            file: f,
            name: name,
            fp: fp,
            fpKey: fpKey,
            dayFolder: dayFolder,
          ));
        }
      }

      pendingPhotosCount = pendingUploads.length;

      if (pendingUploads.isNotEmpty) {
        parallelTasks.add(() async {
          // Unggah dalam batch kecil (maksimal 2 serentak) agar stabil & tidak membebani limit Google Apps Script
          const batchSize = 2;
          for (var i = 0; i < pendingUploads.length; i += batchSize) {
            final batch = pendingUploads.skip(i).take(batchSize).toList();
            final currentProgress =
                math.min(i + batchSize, pendingUploads.length);
            onProgress?.call(
                'Mengunggah foto ($currentProgress/${pendingUploads.length}) ke Google Drive...');
            await Future.wait(batch.map((item) async {
              try {
                final raw = await item.file.readAsBytes();
                // Kirim 1 foto jernih & tajam (~1MB - 2MB):
                // Jika foto mentah > 2.2MB, kompres berkualitas tinggi (2048px, 88%)
                // agar gambar dizoom di laptop tetap tajam & tidak pecah, tanpa duplikasi file kompres/asli.
                final bytesToUpload = raw.length > 2200 * 1024
                    ? resizeJpegBytesForExport(raw, 2048, 88)
                    : raw;
                final safeProjectPrefix =
                    title.replaceAll(RegExp(r'[^\w-]+'), '_').toUpperCase();
                final drivePhotoName = '${safeProjectPrefix}_${item.name}';
                CloudResult<String> up =
                    const CloudResult(ok: false, message: 'belum diunggah');
                for (var attempt = 1; attempt <= 3; attempt++) {
                  if (attempt > 1) {
                    await Future.delayed(
                        Duration(milliseconds: attempt == 2 ? 700 : 1600));
                  }
                  up = await sheetsService
                      .uploadPhotoBytes(
                        appsScriptUrl,
                        filename: drivePhotoName,
                        bytes: bytesToUpload,
                        dayFolder: item.dayFolder,
                        clientUuid: attempt == 1
                            ? '${clientUuid}_${item.name}_${item.fp}'
                            : '${clientUuid}_${item.name}_${item.fp}_retry$attempt',
                        onFolderUrl: (url) =>
                            dayFolderUrls[item.dayFolder] = url,
                      )
                      .timeout(
                        const Duration(seconds: 50),
                        onTimeout: () =>
                            const CloudResult(ok: false, message: 'timeout'),
                      );
                  if (up.ok && up.data != null) break;
                }
                if (up.ok && up.data != null) {
                  photoDriveMap[item.name] = up.data!;
                  _photoFingerprints[item.fpKey] = item.fp;
                  if (srcPhotoDir != null) {
                    markWorkspacePhotoChanged(
                      scope: _scopeForDir(srcPhotoDir),
                      fileName: item.name,
                      file: item.file,
                      driveId: up.data!,
                    );
                  }
                } else {
                  uploadErrors.add('${item.name}: ${up.message}');
                }
              } catch (e) {
                uploadErrors.add('${item.name}: $e');
              }
            }));
          }
        }());
      }
    }

    // Task B: Buat Dokumen Excel & PDF secara PARALEL dan Unggah ke Drive
    if (includeDocuments) {
      const cloudDocSize = ExportSizeConfig.hd;

      parallelTasks.add(() async {
        onProgress?.call('Menyiapkan berkas Excel & PDF...');
        if (effectiveProgramType == 'dok_harian') {
          final docDt = dailyDocProject.tanggal;
          final dayFolder = formatDriveHierarchy(
            programType: 'dok_harian',
            dt: docDt,
            username: user.username,
            subFolder: 'Dokumen',
          );
          sentDayLabels.add('Dok. Harian (${formatDriveDayFolderName(docDt)})');
          final tglStr =
              '${docDt.day.toString().padLeft(2, '0')}_${docDt.month.toString().padLeft(2, '0')}_${docDt.year}';
          try {
            final docs = await Future.wait([
              exportDailyDocXlsx(size: cloudDocSize),
              exportDailyDocPdf(size: cloudDocSize),
            ]);
            onProgress?.call('Mengunggah Dokumen Harian ke Drive...');
            await uploadDoc(
              dayFolder: dayFolder,
              filePath: docs[0],
              driveName: '${safeUserPrefix}_Dokumentasi_Harian_$tglStr.xlsx',
              mimeType:
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            );
            await uploadDoc(
              dayFolder: dayFolder,
              filePath: docs[1],
              driveName: '${safeUserPrefix}_Dokumentasi_Harian_$tglStr.pdf',
              mimeType: 'application/pdf',
            );
          } catch (e, stackTrace) {
            uploadErrors.add('Gagal membuat/mengunggah berkas Dokumentasi Harian: $e');
            debugPrint('Ekspor Dok Harian gagal: $e\n$stackTrace');
          }
        } else if (effectiveProgramType == '0_50_100') {
          final docDt = progress050100Project.tanggal;
          final dayFolder = formatDriveHierarchy(
            programType: '0_50_100',
            dt: docDt,
            username: user.username,
            subFolder: 'Dokumen',
          );
          sentDayLabels.add('0% 50% 100% (${formatDriveDayFolderName(docDt)})');
          final tglStr =
              '${docDt.day.toString().padLeft(2, '0')}_${docDt.month.toString().padLeft(2, '0')}_${docDt.year}';
          try {
            final docs = await Future.wait([
              exportProgress050100Xlsx(size: cloudDocSize),
              exportProgress050100Pdf(size: cloudDocSize),
            ]);
            onProgress?.call('Mengunggah Dokumen 0_50_100 ke Drive...');
            await uploadDoc(
              dayFolder: dayFolder,
              filePath: docs[0],
              driveName: '${safeUserPrefix}_Dokumentasi_0_50_100_$tglStr.xlsx',
              mimeType:
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            );
            await uploadDoc(
              dayFolder: dayFolder,
              filePath: docs[1],
              driveName: '${safeUserPrefix}_Dokumentasi_0_50_100_$tglStr.pdf',
              mimeType: 'application/pdf',
            );
          } catch (e, stackTrace) {
            uploadErrors.add('Gagal membuat/mengunggah berkas 0_50_100: $e');
            debugPrint('Ekspor 0_50_100 gagal: $e\n$stackTrace');
          }
        } else if (isProgress0_50_100) {
          final dayFolder =
              'Rehabilitasi/Progres_0_50_100/${user.username}/Dokumen';
          sentDayLabels.add('Progres 0%, 50%, 100%');
          final now = DateTime.now();
          final tglStr =
              '${now.day.toString().padLeft(2, '0')}_${now.month.toString().padLeft(2, '0')}_${now.year}';
          final hari = hariNama[(now.weekday - 1).clamp(0, 6)].toLowerCase();
          try {
            final docs = await Future.wait([
              exportRehabProgress0_50_100Xlsx(
                dayIndex: singleDayIndex ?? 0,
                size: cloudDocSize,
                overrideProject: activeRehab,
                overridePhotoDir: srcPhotoDir?.path,
              ),
              exportRehabProgress0_50_100Pdf(
                dayIndex: singleDayIndex ?? 0,
                size: cloudDocSize,
                overrideProject: activeRehab,
                overridePhotoDir: srcPhotoDir?.path,
              ),
            ]);
            onProgress?.call('Mengunggah Dokumen 0_50_100 ke Drive...');
            await uploadDoc(
              dayFolder: dayFolder,
              filePath: docs[0],
              driveName:
                  '${safeUserPrefix}_0_50_100-Pengawas_${hari}_$tglStr.xlsx',
              mimeType:
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            );
            await uploadDoc(
              dayFolder: dayFolder,
              filePath: docs[1],
              driveName:
                  '${safeUserPrefix}_0_50_100-Pengawas_${hari}_$tglStr.pdf',
              mimeType: 'application/pdf',
            );
          } catch (e, stackTrace) {
            uploadErrors.add('Gagal membuat/mengunggah berkas 0_50_100: $e');
            debugPrint('Ekspor 0_50_100 gagal: $e\n$stackTrace');
          }
        } else if (effectiveProgramType == 'custom' && activeCustom != null) {
          final dayFolder = formatDriveHierarchy(
            programType: 'custom',
            customProgramName: activeCustom.name,
            dt: DateTime.now(),
            username: user.username,
            subFolder: 'Dokumen',
          );
          sentDayLabels.add(formatDriveDayFolderName(DateTime.now()));
          final safeProg = activeCustom.name
              .replaceAll(RegExp(r'[^\w-]+'), '_')
              .toUpperCase();
          try {
            final docs = await Future.wait([
              exportCustomXlsx(activeCustom,
                  size: cloudDocSize, overridePhotoDir: srcPhotoDir?.path),
              exportCustomPdf(activeCustom,
                  size: cloudDocSize, overridePhotoDir: srcPhotoDir?.path),
            ]);
            onProgress?.call('Mengunggah Excel & PDF ke Drive...');
            await Future.wait([
              uploadDoc(
                dayFolder: dayFolder,
                filePath: docs[0],
                driveName: '${safeUserPrefix}_$safeProg.xlsx',
                mimeType:
                    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              ),
              uploadDoc(
                dayFolder: dayFolder,
                filePath: docs[1],
                driveName: '${safeUserPrefix}_$safeProg.pdf',
                mimeType: 'application/pdf',
              ),
            ]);
          } catch (_) {}
        } else if (singleDayIndex != null) {
          final dIdx = singleDayIndex.clamp(0, 6);
          final dt = _dateForProgramDay(
            programType: effectiveProgramType,
            dayIndex: dIdx,
            revitProj: activeRevit,
            rehabProj: activeRehab,
          );
          final dayFolder = formatDriveHierarchy(
            programType: effectiveProgramType,
            dt: dt,
            username: user.username,
            subFolder: 'Dokumen',
          );
          sentDayLabels.add(formatDriveDayFolderName(dt));
          final dayTag = 'H${dIdx + 1}_${hariNama[dIdx].toUpperCase()}';

          try {
            if (effectiveProgramType == 'rehabilitasi') {
              final tglStr =
                  '${dt.day.toString().padLeft(2, '0')}_${dt.month.toString().padLeft(2, '0')}_${dt.year}';
              final hari = hariNama[dIdx].toLowerCase();
              final docs = await Future.wait([
                exportRehabXlsx(
                  singleDayIndex: dIdx,
                  size: cloudDocSize,
                  overrideProject: activeRehab,
                  overridePhotoDir: srcPhotoDir?.path,
                ),
                exportRehabPdf(
                  singleDayIndex: dIdx,
                  size: cloudDocSize,
                  overrideProject: activeRehab,
                  overridePhotoDir: srcPhotoDir?.path,
                ),
              ]);
              onProgress?.call('Mengunggah Excel & PDF ke Drive...');
              await Future.wait([
                uploadDoc(
                  dayFolder: dayFolder,
                  filePath: docs[0],
                  driveName:
                      '${safeUserPrefix}_rehabilitasi harian_${hari}_$tglStr.xlsx',
                  mimeType:
                      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                ),
                uploadDoc(
                  dayFolder: dayFolder,
                  filePath: docs[1],
                  driveName:
                      '${safeUserPrefix}_rehabilitasi harian_${hari}_$tglStr.pdf',
                  mimeType: 'application/pdf',
                ),
              ]);
            } else {
              final docs = await Future.wait([
                exportXlsx(
                  singleDayIndex: dIdx,
                  size: cloudDocSize,
                  overrideProject: activeRevit,
                  overridePhotoDir: srcPhotoDir?.path,
                ),
                exportPdf(
                  singleDayIndex: dIdx,
                  size: cloudDocSize,
                  overrideProject: activeRevit,
                  overridePhotoDir: srcPhotoDir?.path,
                ),
              ]);
              onProgress?.call('Mengunggah Excel & PDF ke Drive...');
              await uploadDoc(
                dayFolder: dayFolder,
                filePath: docs[0],
                driveName:
                    '${safeUserPrefix}_REVITALISASI_M${week}_$dayTag.xlsx',
                mimeType:
                    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              );
              await uploadDoc(
                dayFolder: dayFolder,
                filePath: docs[1],
                driveName:
                    '${safeUserPrefix}_REVITALISASI_M${week}_$dayTag.pdf',
                mimeType: 'application/pdf',
              );
            }
          } catch (_) {}
        } else {
          final weekDate = activeRehab?.dateOf(0) ??
              activeRevit?.dateOf(0) ??
              DateTime.now();
          final dayFolder = formatDriveHierarchy(
            programType: effectiveProgramType,
            dt: weekDate,
            username: user.username,
            subFolder: 'Dokumen',
          );
          final weekFolder = 'Minggu_$week';
          sentDayLabels.add(weekFolder);
          try {
            if (effectiveProgramType == 'rehabilitasi') {
              final docs = await Future.wait([
                exportRehabXlsx(
                  singleDayIndex: null,
                  size: cloudDocSize,
                  overrideProject: activeRehab,
                  overridePhotoDir: srcPhotoDir?.path,
                ),
                exportRehabPdf(
                  singleDayIndex: null,
                  size: cloudDocSize,
                  overrideProject: activeRehab,
                  overridePhotoDir: srcPhotoDir?.path,
                ),
              ]);
              onProgress?.call('Mengunggah Berkas Mingguan ke Drive...');
              await uploadDoc(
                dayFolder: dayFolder,
                filePath: docs[0],
                driveName: '${safeUserPrefix}_REHABILITASI_MINGGU_$week.xlsx',
                mimeType:
                    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              );
              await uploadDoc(
                dayFolder: dayFolder,
                filePath: docs[1],
                driveName: '${safeUserPrefix}_REHABILITASI_MINGGU_$week.pdf',
                mimeType: 'application/pdf',
              );
            } else {
              final docs = await Future.wait([
                exportXlsx(
                  singleDayIndex: null,
                  size: cloudDocSize,
                  overrideProject: activeRevit,
                  overridePhotoDir: srcPhotoDir?.path,
                ),
                exportPdf(
                  singleDayIndex: null,
                  size: cloudDocSize,
                  overrideProject: activeRevit,
                  overridePhotoDir: srcPhotoDir?.path,
                ),
              ]);
              onProgress?.call('Mengunggah Berkas Mingguan ke Drive...');
              await uploadDoc(
                dayFolder: dayFolder,
                filePath: docs[0],
                driveName: '${safeUserPrefix}_REVITALISASI_MINGGU_$week.xlsx',
                mimeType:
                    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              );
              await uploadDoc(
                dayFolder: dayFolder,
                filePath: docs[1],
                driveName: '${safeUserPrefix}_REVITALISASI_MINGGU_$week.pdf',
                mimeType: 'application/pdf',
              );
            }
          } catch (_) {}
        }
      }());
    }

    // Tunggu semua proses upload berkas selesai (berjalan serentak, timeout adaptif sesuai jumlah foto)
    if (parallelTasks.isNotEmpty) {
      try {
        final totalWaitSec = math.max(120, pendingPhotosCount * 8 + 60);
        await Future.wait(parallelTasks)
            .timeout(Duration(seconds: totalWaitSec));
      } catch (e) {
        uploadErrors.add('Proses unggah: $e');
      }
    }

    // Tunggu sync instan awal selesai jika belum
    if (initialFbFuture != null) {
      await initialFbFuture;
    }

    // 5. Susun ringkasan akhir dan simpan ke Spreadsheet + Firebase secara paralel
    final summaryParts = <String>[
      if (isLate) '⚠️ SUSULAN/TERLAMBAT',
      if (sentDayLabels.isNotEmpty) 'Hari: ${sentDayLabels.join(', ')}',
      'Foto: ${photoDriveMap.isNotEmpty ? photoDriveMap.length : photoThumbnails.length}',
      if (reportFileUrls.isNotEmpty) 'File Drive: ${reportFileUrls.length}',
      if (effectiveProgramType == 'rehabilitasi' && activeRehab != null)
        'Realisasi: ${activeRehab.totalSdMingguIni.toStringAsFixed(2)}%',
      if (uploadErrors.isNotEmpty)
        'Unggah tertunda: ${uploadErrors.length} berkas',
    ];

    final finalSub = CloudSubmission(
      id: submissionId,
      userId: effectiveUser.id,
      username: effectiveUser.username,
      displayName: effectiveUser.displayName,
      programType: programType,
      programName: programName,
      title: title,
      weekNumber: week,
      updatedAt: DateTime.now(),
      payloadJson: payload,
      photoDriveMap: photoDriveMap,
      dayFolderUrls: dayFolderUrls,
      reportFileUrls: reportFileUrls,
      dayLabels: sentDayLabels.toList(),
      summary: summaryParts.join(' • '),
      deviceId: _currentDeviceId,
      deviceName: currentDeviceName,
    );

    onProgress?.call('Menyimpan data ke Google Spreadsheet...');
    bool fbOk = false;
    CloudResult<CloudSubmission> res =
        const CloudResult(ok: false, message: 'Spreadsheet belum diatur');

    final syncResults = await Future.wait([
      if (FirebaseService.isValidDbUrl(firebaseDbUrl))
        firebaseService
            .pushSubmission(firebaseDbUrl, finalSub,
                authToken: firebaseAuthToken)
            .then((r) => r.ok)
            .catchError((_) => false)
      else
        Future.value(false),
      if (sheetsService.isValidUrl(appsScriptUrl))
        sheetsService.pushSubmission(appsScriptUrl, finalSub,
            clientUuid: clientUuid)
      else
        Future.value(const CloudResult<CloudSubmission>(
            ok: false, message: 'URL Spreadsheet belum diatur')),
    ]);

    fbOk = syncResults[0] as bool;
    res = syncResults[1] as CloudResult<CloudSubmission>;

    if (res.ok || fbOk) {
      pendingSyncQueue.removeWhere((t) => t.id == submissionId);
      if (existingIdx >= 0) {
        cloudSubmissions[existingIdx] = finalSub;
      } else if (!cloudSubmissions.any((s) => s.id == finalSub.id)) {
        cloudSubmissions.insert(0, finalSub);
      }
      saveAuthConfig();
      notifyListeners();
      return CloudResult(
        ok: true,
        data: finalSub,
        message: [
          sentDayLabels.isNotEmpty
              ? 'Terkirim ke Cloud (${sentDayLabels.join(', ')})!'
              : 'Terkirim ke Cloud Admin!',
          if (uploadErrors.isNotEmpty)
            '${uploadErrors.length} unggahan foto/dokumen tertunda; data laporan tetap tersimpan.',
        ].join(' '),
      );
    }

    // Simpan cache foto yang sudah terunggah & antrekan ulang bila gagal/offline
    if (existingIdx >= 0) {
      cloudSubmissions[existingIdx].photoDriveMap = photoDriveMap;
      cloudSubmissions[existingIdx].dayFolderUrls = dayFolderUrls;
      cloudSubmissions[existingIdx].reportFileUrls = reportFileUrls;
    } else if (photoDriveMap.isNotEmpty) {
      cloudSubmissions.insert(0, finalSub);
    }
    _enqueuePendingSync(
      id: submissionId,
      clientUuid: clientUuid,
      programType: programType,
      customProgramId: customProgramId,
      singleDayIndex: singleDayIndex,
      programName: programName,
      title: title,
      error: res.message,
    );
    return CloudResult(
      ok: false,
      message:
          'Gagal kirim (${res.message}). Data aman di antrean offline dan siap dikirim ulang.',
    );
  }

  /// Mengirim ulang seluruh laporan di antrean offline satu per satu (menghindari burst limit Apps Script).
  Future<CloudResult<int>> flushPendingSyncQueue({
    void Function(String status)? onProgress,
  }) async {
    if (pendingSyncQueue.isEmpty) {
      return const CloudResult(
        ok: true,
        data: 0,
        message: 'Tidak ada antrean sinkronisasi offline.',
      );
    }
    final snapshot = List<PendingSyncTask>.from(pendingSyncQueue);
    int synced = 0;
    String lastErr = '';
    for (int i = 0; i < snapshot.length; i++) {
      final task = snapshot[i];
      onProgress?.call(
          'Mengirim antrean ${i + 1}/${snapshot.length}: ${task.programName}...');
      final res = await pushActiveProgramToCloud(
        programType: task.programType,
        customProgramId: task.customProgramId,
        singleDayIndex: task.singleDayIndex,
        isProgress0_50_100: task.isProgress0_50_100,
        onProgress: onProgress,
      );
      if (res.ok) {
        synced++;
      } else {
        lastErr = res.message;
      }
    }
    if (pendingSyncQueue.isEmpty) {
      return CloudResult(
        ok: true,
        data: synced,
        message: '$synced laporan berhasil disinkronkan ke Spreadsheet.',
      );
    }
    return CloudResult(
      ok: false,
      data: synced,
      message:
          '$synced/${snapshot.length} terkirim. Masih menunggu ${pendingSyncQueue.length} item ($lastErr)',
    );
  }

  Future<CloudResult<List<CloudSubmission>>> fetchCloudSubmissions({
    String? onlyUserId,
  }) async {
    // 0. Sinkronkan daftar laporan yang sudah dihapus oleh Admin dari Firebase beserta timestamp-nya
    final fbDeletedMap = <String, DateTime>{};
    if (FirebaseService.isValidDbUrl(firebaseDbUrl)) {
      try {
        final res = await firebaseService.fetchDeletedSubmissionsMap(
          firebaseDbUrl,
          authToken: firebaseAuthToken,
        );
        fbDeletedMap.addAll(res);
      } catch (_) {}
    }

    bool isReportDeleted(CloudSubmission sub) {
      final delTime = fbDeletedMap[sub.id];
      if (delTime != null) {
        // Jika submission di-update SETELAH waktu penghapusan, berarti laporan baru / aktif kembali!
        if (sub.updatedAt.isAfter(delTime)) {
          deletedSubmissionIds.remove(sub.id);
          return false;
        }
        deletedSubmissionIds.add(sub.id);
        return true;
      }
      // Jika di cloud tidak ada catatan hapus (atau sudah di-unmark saat pengiriman ulang),
      // maka submission dari cloud adalah data aktif yang sah.
      deletedSubmissionIds.remove(sub.id);
      return false;
    }

    // Bersihkan daftar lokal dari yang benar-benar sudah dihapus
    cloudSubmissions.removeWhere(isReportDeleted);

    // 1. Ambil data secara paralel dari Firebase DAN Google Spreadsheet
    final fetchTasks = <Future<CloudResult<List<CloudSubmission>>>>[];

    if (FirebaseService.isValidDbUrl(firebaseDbUrl)) {
      fetchTasks.add(
        firebaseService
            .fetchSubmissions(
              firebaseDbUrl,
              onlyUserId: onlyUserId,
              authToken: firebaseAuthToken,
            )
            .catchError(
              (e) => CloudResult<List<CloudSubmission>>(
                ok: false,
                message: '$e',
              ),
            ),
      );
    }

    if (sheetsService.isValidUrl(appsScriptUrl)) {
      fetchTasks.add(
        sheetsService
            .fetchSubmissions(
              appsScriptUrl,
              userId: onlyUserId,
            )
            .catchError(
              (e) => CloudResult<List<CloudSubmission>>(
                ok: false,
                message: '$e',
              ),
            ),
      );
    }

    if (fetchTasks.isNotEmpty) {
      final results = await Future.wait(fetchTasks);
      final map = <String, CloudSubmission>{};

      // Pertahankan submission lokal yang valid
      for (final s in cloudSubmissions) {
        if (!isReportDeleted(s)) {
          map[s.id] = s;
        }
      }

      bool anyOk = false;
      for (final r in results) {
        if (r.ok && r.data != null) {
          anyOk = true;
          for (final s in r.data!) {
            if (isReportDeleted(s)) continue;
            final existing = map[s.id];
            // Merge cerdas: jika ada data thumbnail di salah satu sumber (Firebase/lokal),
            // pertahankan agar tidak terhapus oleh Spreadsheet yang membatasi panjang sel.
            if (existing == null) {
              map[s.id] = s;
            } else {
              final existingThumbs = existing.payloadJson['photoThumbnails'];
              final newThumbs = s.payloadJson['photoThumbnails'];
              final mergedThumbs = <String, dynamic>{};
              if (existingThumbs is Map) {
                mergedThumbs.addAll(Map<String, dynamic>.from(existingThumbs));
              }
              if (newThumbs is Map) {
                mergedThumbs.addAll(Map<String, dynamic>.from(newThumbs));
              }

              final mergedDriveMap = Map<String, String>.from(existing.photoDriveMap)
                ..addAll(s.photoDriveMap);
              // Bersihkan sidecar dari photoDriveMap
              mergedDriveMap.removeWhere((k, _) {
                final base = k.toLowerCase().replaceAll('.jpg', '');
                return base.contains('.hd_') ||
                    base.contains('_hd_') ||
                    base.contains('_thumb') ||
                    isHdSidecarName(k) ||
                    isHdSidecarName('$base.jpg');
              });

              final mergedDayFolders =
                  Map<String, String>.from(existing.dayFolderUrls)..addAll(s.dayFolderUrls);
              final mergedFileUrls =
                  Map<String, String>.from(existing.reportFileUrls)..addAll(s.reportFileUrls);
              final mergedDayLabels = s.dayLabels.isNotEmpty
                  ? s.dayLabels
                  : existing.dayLabels;

              // Payload Spreadsheet dipangkas (days/rooms/photoMeta bisa dibuang karena
              // batas sel), sedangkan Firebase menyimpan payload lengkap. Gabungkan agar
              // Admin selalu membuka isi laporan yang PERSIS sama dengan kiriman user.
              Map<String, dynamic> mergePayload(
                  Map<String, dynamic> primary, Map<String, dynamic> other) {
                final out = Map<String, dynamic>.from(primary);
                other.forEach((k, v) {
                  final cur = out[k];
                  if (cur == null ||
                      (cur is List && v is List && v.length > cur.length) ||
                      (cur is Map && v is Map && v.length > cur.length) ||
                      (cur is String && cur.isEmpty && v is String)) {
                    out[k] = v;
                  }
                });
                return out;
              }

              if (s.updatedAt.isAfter(existing.updatedAt)) {
                s.payloadJson = mergePayload(s.payloadJson, existing.payloadJson);
                if (mergedThumbs.isNotEmpty) {
                  s.payloadJson['photoThumbnails'] = mergedThumbs;
                }
                s.photoDriveMap = mergedDriveMap;
                s.dayFolderUrls = mergedDayFolders;
                s.reportFileUrls = mergedFileUrls;
                s.dayLabels = mergedDayLabels;
                if (s.deviceId.isEmpty && existing.deviceId.isNotEmpty) {
                  s.deviceId = existing.deviceId;
                }
                if (s.deviceName.isEmpty && existing.deviceName.isNotEmpty) {
                  s.deviceName = existing.deviceName;
                }
                map[s.id] = s;
              } else {
                existing.payloadJson =
                    mergePayload(existing.payloadJson, s.payloadJson);
                if (mergedThumbs.isNotEmpty) {
                  existing.payloadJson['photoThumbnails'] = mergedThumbs;
                }
                existing.photoDriveMap = mergedDriveMap;
                existing.dayFolderUrls = mergedDayFolders;
                existing.reportFileUrls = mergedFileUrls;
                existing.dayLabels = mergedDayLabels;
                if (existing.deviceId.isEmpty && s.deviceId.isNotEmpty) {
                  existing.deviceId = s.deviceId;
                }
                if (existing.deviceName.isEmpty && s.deviceName.isNotEmpty) {
                  existing.deviceName = s.deviceName;
                }
              }
            }
          }
        }
      }

      if (anyOk || map.isNotEmpty) {
        // Gabungkan duplikat laporan untuk (username, programType, weekNumber, dayLabel)
        // yang sama persis (mis. satu tanpa berkas Drive dan satu sudah ada berkas Drive),
        // tanpa menggabungkan hari yang berbeda (Rabu vs Sabtu tetap terpisah!).
        final dedupMap = <String, CloudSubmission>{};
        final listAll = map.values.toList()
          ..sort((a, b) => b.updatedAt.compareTo(a.updatedAt));
        for (final sub in listAll) {
          final uname = sub.username.trim().toLowerCase();
          final dLabel = sub.dayLabels.isNotEmpty
              ? sub.dayLabels.first.trim().toLowerCase()
              : '';
          if (uname.isEmpty || dLabel.isEmpty) {
            dedupMap[sub.id] = sub;
            continue;
          }
          final dedupKey =
              '${sub.userId}_${sub.programType}_M${sub.weekNumber}_$dLabel';
          final prev = dedupMap[dedupKey];
          if (prev == null) {
            dedupMap[dedupKey] = sub;
          } else {
            final prevScore = prev.dayFolderUrls.length +
                prev.reportFileUrls.length +
                prev.photoDriveMap.length;
            final curScore = sub.dayFolderUrls.length +
                sub.reportFileUrls.length +
                sub.photoDriveMap.length;
            final winner = curScore > prevScore ? sub : prev;
            final loser = identical(winner, sub) ? prev : sub;
            if (winner.dayFolderUrls.isEmpty &&
                loser.dayFolderUrls.isNotEmpty) {
              winner.dayFolderUrls = Map.from(loser.dayFolderUrls);
            }
            if (winner.reportFileUrls.isEmpty &&
                loser.reportFileUrls.isNotEmpty) {
              winner.reportFileUrls = Map.from(loser.reportFileUrls);
            }
            if (winner.photoDriveMap.isEmpty &&
                loser.photoDriveMap.isNotEmpty) {
              winner.photoDriveMap = Map.from(loser.photoDriveMap);
            }
            dedupMap[dedupKey] = winner;
          }
        }

        final sorted = dedupMap.values.toList()
          ..sort((a, b) => b.updatedAt.compareTo(a.updatedAt));

        bool changed = false;
        if (sorted.length != cloudSubmissions.length) {
          changed = true;
        } else {
          for (var i = 0; i < sorted.length; i++) {
            if (sorted[i].id != cloudSubmissions[i].id ||
                sorted[i].updatedAt != cloudSubmissions[i].updatedAt ||
                sorted[i].title != cloudSubmissions[i].title) {
              changed = true;
              break;
            }
          }
        }

        if (changed) {
          cloudSubmissions = sorted;
          saveAuthConfig();
          notifyListeners();
        }
        return CloudResult(ok: true, data: sorted);
      }
    }

    return CloudResult(
      ok: false,
      data: cloudSubmissions,
      message: 'Koneksi Cloud (Spreadsheet / Firebase) belum diatur',
    );
  }

  void markSubmissionRead(String submissionId) {
    readSubmissionIds.add(submissionId);
    saveAuthConfig();
    notifyListeners();
  }

  /// Hapus laporan (CRUD Admin) dari Firebase, Spreadsheet, dan daftar lokal.
  Future<CloudResult<void>> deleteSubmission(String submissionId) async {
    deletedSubmissionIds.add(submissionId);
    readSubmissionIds.add(submissionId);
    final idx = cloudSubmissions.indexWhere((s) => s.id == submissionId);
    final title = idx >= 0 ? cloudSubmissions[idx].title : submissionId;

    if (idx >= 0) {
      cloudSubmissions.removeAt(idx);
    }
    saveAuthConfig();
    notifyListeners();

    final List<String> sources = [];
    if (FirebaseService.isValidDbUrl(firebaseDbUrl)) {
      unawaited(firebaseService.recordDeletedSubmission(
        firebaseDbUrl,
        submissionId,
        authToken: firebaseAuthToken,
      ));
      final fbRes = await firebaseService.deleteSubmission(
        firebaseDbUrl,
        submissionId,
        authToken: firebaseAuthToken,
      );
      if (fbRes.ok) sources.add('Firebase');
    }

    if (sheetsService.isValidUrl(appsScriptUrl)) {
      final shRes = await sheetsService.deleteSubmission(
        appsScriptUrl,
        submissionId,
      );
      if (shRes.ok) sources.add('Spreadsheet');
    }

    final msg = sources.isNotEmpty
        ? 'Laporan "$title" berhasil dihapus dari ${sources.join(' & ')}.'
        : 'Laporan "$title" berhasil dihapus dari daftar lokal.';
    return CloudResult(ok: true, message: msg);
  }

  /// Perbarui metadata/informasi laporan (CRUD Admin) ke Cloud & lokal.
  Future<CloudResult<void>> updateSubmissionInfo({
    required String submissionId,
    required String title,
    required String summary,
    required int weekNumber,
    String? dayLabel,
    DateTime? newDate,
  }) async {
    final idx = cloudSubmissions.indexWhere((s) => s.id == submissionId);
    if (idx < 0) {
      return const CloudResult(ok: false, message: 'Laporan tidak ditemukan.');
    }
    final sub = cloudSubmissions[idx];
    sub.title = title.trim();
    sub.summary = summary.trim();
    sub.weekNumber = weekNumber;
    if (newDate != null) {
      sub.updatedAt = newDate;
    } else {
      sub.updatedAt = DateTime.now();
    }
    if (dayLabel != null && dayLabel.trim().isNotEmpty) {
      final cleanDay = dayLabel.trim();
      sub.dayLabels = [cleanDay];
      if (!sub.summary.contains(cleanDay)) {
        final parts = sub.summary
            .split(' • ')
            .where((p) => !p.trim().startsWith('Hari:'))
            .toList();
        parts.insert(0, 'Hari: $cleanDay');
        sub.summary = parts.join(' • ');
      }
    }

    saveAuthConfig();
    notifyListeners();

    final List<String> sources = [];
    if (FirebaseService.isValidDbUrl(firebaseDbUrl)) {
      final fbRes = await firebaseService.pushSubmission(
        firebaseDbUrl,
        sub,
        authToken: firebaseAuthToken,
      );
      if (fbRes.ok) sources.add('Firebase');
    }

    if (sheetsService.isValidUrl(appsScriptUrl)) {
      final shRes = await sheetsService.pushSubmission(appsScriptUrl, sub);
      if (shRes.ok) sources.add('Spreadsheet');
    }

    final msg = sources.isNotEmpty
        ? 'Informasi laporan berhasil disinkron ke ${sources.join(' & ')}.'
        : 'Informasi laporan disimpan secara lokal.';
    return CloudResult(ok: true, message: msg);
  }

  /// Tarik ulang data & foto dari Google Spreadsheet / Firebase ke penyimpanan lokal (saat dibuka Admin / restore).
  /// Ekstrak indeks hari (0=Senin .. 6=Minggu) dari ID (`_H1`..`_H7`) atau `dayLabels`.
  int? dayIndexFromSubmission(CloudSubmission sub) {
    final idMatch = RegExp(r'_H([1-7])$').firstMatch(sub.id);
    if (idMatch != null) {
      final d = int.tryParse(idMatch.group(1) ?? '');
      if (d != null && d >= 1 && d <= 7) return d - 1;
    }
    if (sub.id.endsWith('_all')) return null;
    final cleanLabels = sub.dayLabels
        .where((l) => !RegExp(r'^minggu[_\s]*\d+$', caseSensitive: false)
            .hasMatch(l.trim()))
        .join(' ')
        .toLowerCase();
    for (var i = 0; i < hariNama.length; i++) {
      final h = hariNama[i].toLowerCase();
      if (RegExp('\\b$h\\b').hasMatch(cleanLabels)) return i;
    }
    final summaryText = sub.summary.toLowerCase().replaceAll(
        RegExp(r'minggu[_\s]*(?:ke[-\s]*)?\d+'), '');
    for (var i = 0; i < hariNama.length; i++) {
      final h = hariNama[i].toLowerCase();
      if (RegExp('\\b$h\\b').hasMatch(summaryText)) return i;
    }
    return null;
  }

  DateTime? _parseDateFromSubmission(CloudSubmission sub) {
    const months = {
      'januari': 1,
      'februari': 2,
      'maret': 3,
      'april': 4,
      'mei': 5,
      'juni': 6,
      'juli': 7,
      'agustus': 8,
      'september': 9,
      'oktober': 10,
      'november': 11,
      'desember': 12,
    };
    final text = [...sub.dayLabels, sub.summary].join(' ');
    final m1 = RegExp(r'(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})').firstMatch(text);
    if (m1 != null) {
      final d = int.tryParse(m1.group(1) ?? '');
      final mon = months[(m1.group(2) ?? '').toLowerCase()];
      final y = int.tryParse(m1.group(3) ?? '');
      if (d != null && mon != null && y != null) {
        return DateTime(y, mon, d);
      }
    }
    final m2 = RegExp(r'(\d{1,2})[-/](\d{1,2})[-/](\d{4})').firstMatch(text);
    if (m2 != null) {
      final d = int.tryParse(m2.group(1) ?? '');
      final mon = int.tryParse(m2.group(2) ?? '');
      final y = int.tryParse(m2.group(3) ?? '');
      if (d != null && mon != null && y != null) {
        return DateTime(y, mon, d);
      }
    }
    return null;
  }

  bool _hasRevitDayContent(DayReport d) =>
      d.acts.any((a) => a.text.trim().isNotEmpty) ||
      d.workers.any((w) => w.count > 0) ||
      d.tools.isNotEmpty ||
      d.materials.isNotEmpty ||
      d.weather.any((w) => w != 0) ||
      d.weatherCondition != 0 ||
      d.weatherPeriods.any((wp) =>
          wp.condition != 0 || wp.start != '07:00' || wp.end != '16:00');

  bool _hasRehabDayContent(RehabDayReport d) =>
      d.isLibur ||
      d.workers.any((w) => w.count > 0 || w.name.trim().isNotEmpty) ||
      d.activities.any((a) => a.trim().isNotEmpty) ||
      d.materials.isNotEmpty ||
      d.tools.isNotEmpty ||
      d.catatan.trim().isNotEmpty;

  bool _belongsToSubmissionDay(
    String slotId,
    CloudSubmission sub,
    int? dIdx, {
    required bool isAdminViewer,
  }) {
    if (isAdminViewer || dIdx == null) return true;
    final lower = slotId.toLowerCase();
    if (RegExp(r'^h[1-7]_').hasMatch(lower)) {
      return lower.startsWith('h${dIdx + 1}_');
    }
    if (lower.startsWith('rehab_h') && !_isRehabProgressSub(sub)) {
      return lower.startsWith('rehab_h${dIdx + 1}_');
    }
    return true;
  }

  Future<CloudResult<int>> restoreSubmissionToLocal(
    CloudSubmission sub, {
    void Function(String status)? onProgress,
    bool forceOverwrite = false,
    bool downloadFromDrive = true,
    bool markEdited = true,
    bool silentBatch = false,
  }) async {
    late Directory targetDir;
    final isAdminViewer = currentUser != null &&
        currentUser!.id != sub.userId &&
        currentUser!.username.toLowerCase() != sub.username.toLowerCase();
    final dIdx = dayIndexFromSubmission(sub);
    try {
      if (sub.programType == 'rehabilitasi') {
        activeCustomRevitId = null;
        final isProgressSub = _isRehabProgressSub(sub);
        if (isProgressSub) {
          try {
            final inc = RehabProject.fromJson(sub.payloadJson);
            if (inc.progressStages.isNotEmpty) {
              rehabProject.progressStages = inc.progressStages;
            }
            if (inc.photoLabels0.isNotEmpty) rehabProject.photoLabels0 = inc.photoLabels0;
            if (inc.photoLabels50.isNotEmpty) rehabProject.photoLabels50 = inc.photoLabels50;
            if (inc.photoLabels100.isNotEmpty) rehabProject.photoLabels100 = inc.photoLabels100;
            if (inc.kegiatanDokumentasi.isNotEmpty) {
              rehabProject.kegiatanDokumentasi = inc.kegiatanDokumentasi;
            }
            if (inc.namaPekerjaan.isNotEmpty) {
              rehabProject.namaPekerjaan = inc.namaPekerjaan;
            }
            if (inc.lokasi.isNotEmpty) {
              rehabProject.lokasi = inc.lokasi;
            }
          } catch (_) {}
        } else if (isAdminViewer) {
          rehabProject = RehabProject.fromJson(sub.payloadJson);
          if (rehabProject.namaPekerjaan.trim().isEmpty &&
              sub.title.trim().isNotEmpty) {
            rehabProject.namaPekerjaan = sub.title.trim();
          }
          if (sub.weekNumber > 0) rehabProject.minggu = sub.weekNumber;
        } else {
          final subMulai = _resolveSubmissionMonday(sub, dIdx);
          if (subMulai != null &&
              _dateKey(subMulai) != _dateKey(_mondayOf(rehabProject.mulai))) {
            switchRehabWeek(
              sub.weekNumber > 0 ? sub.weekNumber : rehabProject.minggu,
              subMulai,
              markEdited: markEdited,
              silentBatch: silentBatch,
            );
          }
          final inc = RehabProject.fromJson(sub.payloadJson);
          while (rehabProject.days.length < 7) {
            rehabProject.days.add(RehabDayReport());
          }
          if (dIdx != null && dIdx >= 0 && dIdx < 7) {
            if (dIdx < inc.days.length) {
              rehabProject.days[dIdx] = inc.days[dIdx];
            }
            final prefix = 'rehab_H${dIdx + 1}_';
            inc.photoMeta.forEach((k, v) {
              if (k.startsWith(prefix)) {
                rehabProject.photoMeta[k] = v;
              }
            });
          } else {
            for (var i = 0; i < 7; i++) {
              if (i < inc.days.length &&
                  (_hasRehabDayContent(inc.days[i]) ||
                      !_hasRehabDayContent(rehabProject.days[i]))) {
                rehabProject.days[i] = inc.days[i];
              }
            }
            rehabProject.photoMeta.addAll(inc.photoMeta);
            if (inc.sections.isNotEmpty) rehabProject.sections = inc.sections;
            if (inc.namaPekerjaan.trim().isNotEmpty) {
              rehabProject.namaPekerjaan = inc.namaPekerjaan;
            }
            if (inc.lokasi.trim().isNotEmpty) rehabProject.lokasi = inc.lokasi;
          }
          if (sub.weekNumber > 0) rehabProject.minggu = sub.weekNumber;
          if (subMulai != null) rehabProject.mulai = subMulai;
        }
        targetDir = rehabPhotoDir;
        if (!silentBatch) saveRehab();
      } else if (sub.programType == 'dok_harian') {
        activeCustomRevitId = null;
        try {
          final subDate = _resolveSubmissionDate(sub);
          if (!isAdminViewer &&
              _dateKey(subDate) != _dateKey(dailyDocProject.tanggal)) {
            switchDailyDocDate(
              subDate,
              markEdited: markEdited,
              silentBatch: silentBatch,
            );
          }
          final prevMeta = Map<String, PhotoMeta>.from(dailyDocProject.photoMeta);
          dailyDocProject = DailyDocProject.fromJson(
            sub.payloadJson,
            fallbackDate: subDate,
          )..tanggal = subDate;
          prevMeta.forEach((k, v) {
            dailyDocProject.photoMeta.putIfAbsent(k, () => v);
          });
          if (!silentBatch) _writeDailyDocToDisk();
        } catch (_) {}
        targetDir = dailyDocPhotoDir;
      } else if (sub.programType == '0_50_100') {
        activeCustomRevitId = null;
        try {
          final subDate = _resolveSubmissionDate(sub);
          if (!isAdminViewer &&
              _dateKey(subDate) != _dateKey(progress050100Project.tanggal)) {
            switchProgress050100Date(
              subDate,
              markEdited: markEdited,
              silentBatch: silentBatch,
            );
          }
          final prevMeta =
              Map<String, PhotoMeta>.from(progress050100Project.photoMeta);
          progress050100Project = Progress050100Project.fromJson(
            sub.payloadJson,
            fallbackDate: subDate,
          )..tanggal = subDate;
          prevMeta.forEach((k, v) {
            progress050100Project.photoMeta.putIfAbsent(k, () => v);
          });
          if (!silentBatch) _writeProgress050100ToDisk();
        } catch (_) {}
        targetDir = progress050100PhotoDir;
      } else if (sub.programType == 'custom') {
        final cp = CustomProgram.fromJson(sub.payloadJson);
        final idx = customPrograms.indexWhere((e) => e.id == cp.id);
        if (idx >= 0) {
          customPrograms[idx] = cp;
        } else {
          customPrograms.add(cp);
        }
        if (cp.templateType == 'revitalisasi') {
          beginCustomRevitalisasi(cp);
          if (project.school.trim().isEmpty && sub.title.trim().isNotEmpty) {
            project.school = sub.title.trim();
          }
          if (sub.weekNumber > 0) project.minggu = sub.weekNumber;
        } else {
          activeCustomRevitId = null;
        }
        targetDir = customPhotoDir(cp.id);
        if (!silentBatch) saveCustomPrograms();
      } else {
        activeCustomRevitId = null;
        final inc = Project.fromJson(sub.payloadJson);
        if (inc.school.trim().isEmpty && sub.title.trim().isNotEmpty) {
          inc.school = sub.title.trim();
        }
        if (sub.payloadJson['mulai'] == null) {
          final parsedDate = _parseDateFromSubmission(sub);
          if (parsedDate != null) {
            inc.mulai = _mondayOf(parsedDate);
          }
        }
        if (isAdminViewer) {
          project = inc;
          if (sub.weekNumber > 0) project.minggu = sub.weekNumber;
        } else {
          final subMulai = _resolveSubmissionMonday(sub, dIdx);
          if (subMulai != null &&
              _dateKey(subMulai) != _dateKey(_mondayOf(project.mulai))) {
            switchProjectWeek(
              sub.weekNumber > 0 ? sub.weekNumber : project.minggu,
              subMulai,
              markEdited: markEdited,
              silentBatch: silentBatch,
            );
          }
          while (project.days.length < 7) {
            project.days.add(DayReport());
          }
          if (dIdx != null && dIdx >= 0 && dIdx < 7) {
            if (dIdx < inc.days.length) {
              project.days[dIdx] = inc.days[dIdx];
            }
            final prefix = 'H${dIdx + 1}_';
            inc.photoMeta.forEach((k, v) {
              if (k.startsWith(prefix)) {
                project.photoMeta[k] = v;
              }
            });
            for (final room in inc.rooms) {
              if (!project.rooms.any((r) => r.id == room.id)) {
                project.rooms.add(room);
              }
            }
            if (project.school.trim().isEmpty) project.school = inc.school;
          } else {
            for (var i = 0; i < 7; i++) {
              if (i < inc.days.length &&
                  (_hasRevitDayContent(inc.days[i]) ||
                      !_hasRevitDayContent(project.days[i]))) {
                project.days[i] = inc.days[i];
              }
            }
            project.photoMeta.addAll(inc.photoMeta);
            for (final room in inc.rooms) {
              if (!project.rooms.any((r) => r.id == room.id)) {
                project.rooms.add(room);
              }
            }
            if (inc.school.trim().isNotEmpty) project.school = inc.school;
          }
          if (sub.weekNumber > 0) {
            project.minggu = sub.weekNumber;
            project.bulan = ((sub.weekNumber - 1) ~/ 4) + 1;
          }
          if (subMulai != null) project.mulai = subMulai;
        }
        targetDir = photoDir;
        if (!restoreLegacyRevitalisasiRooms() && !silentBatch) save();
      }
    } catch (e) {
      return CloudResult(ok: false, message: 'Gagal membaca isi laporan: $e');
    }

    targetDir.createSync(recursive: true);

    // Hanya bersihkan foto folder kerja bila ADMIN berganti preview kiriman user lain.
    // Untuk User biasa, JANGAN PERNAH hapus foto tanggal/hari lain saat memulihkan 1 kiriman!
    final markerFile = File('${targetDir.path}/.last_sub_id');
    final switchingAdminSub = isAdminViewer &&
        (forceOverwrite ||
            (markerFile.existsSync() &&
                markerFile.readAsStringSync().trim() != sub.id));
    if (switchingAdminSub) {
      // Bersihkan foto lama di folder kerja Admin agar tidak pernah tercampur
      // dengan sisa foto user lain atau piksel dummy berukuran kecil.
      try {
        for (final ent in targetDir.listSync().whereType<File>()) {
          final lower = ent.path.toLowerCase();
          if (lower.endsWith('.jpg') ||
              lower.endsWith('.jpeg') ||
              lower.endsWith('.png')) {
            ent.deleteSync();
          }
        }
      } catch (_) {}
    }
    if (isAdminViewer) {
      try {
        markerFile.writeAsStringSync(sub.id);
      } catch (_) {}
    }

    int photoCount = 0;

    void registerSlotMeta(String slotId) {
      if (sub.programType == 'rehabilitasi') {
        if (!rehabProject.photoMeta.containsKey(slotId)) {
          rehabProject.photoMeta[slotId] =
              PhotoMeta(hasGps: false, time: DateTime.now());
        }
      } else if (sub.programType == 'dok_harian' ||
          sub.programType == '0_50_100' ||
          sub.programType == 'custom') {
        // metadata slot
      } else {
        if (!project.photoMeta.containsKey(slotId)) {
          project.photoMeta[slotId] =
              PhotoMeta(hasGps: false, time: DateTime.now());
        }
      }
    }

    // 0. Jika Foto HD sudah pernah mengunduh foto kiriman ini ke cache temp,
    // salin langsung secara instan (0ms) ke targetDir.
    final tempCacheDir =
        Directory('${Directory.systemTemp.path}/admin_sub_${sub.id}');
    if (tempCacheDir.existsSync()) {
      for (final ent in tempCacheDir.listSync().whereType<File>()) {
        try {
          if (ent.lengthSync() < 200) continue;
          final rawName = ent.uri.pathSegments.last;
          if (CloudSubmission.isSidecarPhotoKey(rawName)) continue;
          final slotId = CloudSubmission.normalizePhotoKey(rawName);
          if (!_belongsToSubmissionDay(slotId, sub, dIdx,
              isAdminViewer: isAdminViewer)) {
            continue;
          }
          final dest = File('${targetDir.path}/$slotId.jpg');
          if (switchingAdminSub || !dest.existsSync() || dest.lengthSync() < 200) {
            ent.copySync(dest.path);
            photoCount++;
            registerSlotMeta(slotId);
          }
        } catch (_) {}
      }
    }

    // Keep unrelated reports' photos; only fill missing or untouched sample slots from previews.
    final subScope = _scopeForSubmission(sub);
    final thumbnailSlotsWritten = <String>{};
    final thumbs = sub.payloadJson['photoThumbnails'];
    // 1. Ekstrak thumbnail foto seketika jika slot lokal belum ada (cepat <50ms)
    if (thumbs is Map) {
      for (final e in thumbs.entries) {
        try {
          final rawKey = e.key.toString();
          if (CloudSubmission.isSidecarPhotoKey(rawKey)) continue;
          final slotId = CloudSubmission.normalizePhotoKey(rawKey);
          if (!_belongsToSubmissionDay(slotId, sub, dIdx,
              isAdminViewer: isAdminViewer)) {
            continue;
          }
          final bytes = base64Decode(e.value as String);
          final fileName = '$slotId.jpg';
          final f = File('${targetDir.path}/$fileName');
          final isSeeded = _isSeededUntouched(subScope, fileName, f);
          if (!f.existsSync() || f.lengthSync() == 0 || isSeeded) {
            f.writeAsBytesSync(bytes, flush: !silentBatch);
            _invalidatePhotoCache(f.path);
            _seededSampleFingerprints.remove(_photoManifestKey(subScope, fileName));
            thumbnailSlotsWritten.add(slotId);
            photoCount++;
            registerSlotMeta(slotId);
          }
        } catch (_) {}
      }
    }

    // 2. Unduh foto asli dari Google Drive (hanya jika downloadFromDrive == true).
    if (downloadFromDrive &&
        sheetsService.isValidUrl(appsScriptUrl) &&
        sub.photoDriveMap.isNotEmpty) {
      final missingEntries = <MapEntry<String, String>>[];
      for (final slotId in sub.uniquePhotoKeys) {
        if (!_belongsToSubmissionDay(slotId, sub, dIdx,
            isAdminViewer: isAdminViewer)) {
          continue;
        }
        final driveId = sub.driveIdFor(slotId);
        if (driveId == null || driveId.isEmpty) continue;
        final fileName = '$slotId.jpg';
        final f = File('${targetDir.path}/$fileName');
        if (!f.existsSync() ||
            f.lengthSync() == 0 ||
            _isSeededUntouched(subScope, fileName, f) ||
            thumbnailSlotsWritten.contains(slotId)) {
          missingEntries.add(MapEntry(slotId, driveId));
        }
      }

      if (missingEntries.isNotEmpty) {
        final downloadFuture = () async {
          const dlBatch = 4;
          for (var i = 0; i < missingEntries.length; i += dlBatch) {
            final batch = missingEntries.skip(i).take(dlBatch).toList();
            final done = (i + batch.length).clamp(0, missingEntries.length);
            onProgress?.call(
                'Mengunduh foto asli ($done/${missingEntries.length}) dari Google Drive...');
            await Future.wait(batch.map((e) async {
              try {
                final slotId = e.key;
                final f = File('${targetDir.path}/$slotId.jpg');
                final res = await sheetsService
                    .downloadPhotoBytes(appsScriptUrl, e.value)
                    .timeout(const Duration(seconds: 15));
                if (res.ok && res.data != null && res.data!.isNotEmpty) {
                  f.writeAsBytesSync(res.data!);
                  registerSlotMeta(slotId);
                  photoCount++;
                  // Simpan juga ke cache temp agar Foto HD ikut instan
                  try {
                    tempCacheDir.createSync(recursive: true);
                    File('${tempCacheDir.path}/$slotId.jpg')
                        .writeAsBytesSync(res.data!);
                  } catch (_) {}
                }
              } catch (_) {}
            }));
            incrementPhotoVersion();
            notifyListeners();
          }
        }();

        final hasLocalPreviews = missingEntries.every((e) {
          final f = File('${targetDir.path}/${e.key}.jpg');
          return f.existsSync() && f.lengthSync() >= 200;
        });

        if (hasLocalPreviews) {
          unawaited(downloadFuture);
        } else {
          onProgress?.call(
              'Mengunduh ${missingEntries.length} foto dari Google Drive...');
          await downloadFuture.timeout(
              Duration(seconds: forceOverwrite ? 35 : 10),
              onTimeout: () {});
        }
      }
    }

    // 3. Pastikan seluruh foto yang ada di disk terdaftar di photoMeta agar konsisten dan hasPhoto bernilai true
    try {
      if (sub.programType == 'revitalisasi') {
        for (int i = 0; i < cfg.sheets.length; i++) {
          for (final s in activeSlotsForSheet(i)) {
            if (_fileExistsCached('${photoDir.path}/${s.id}.jpg') &&
                !project.photoMeta.containsKey(s.id)) {
              project.photoMeta[s.id] =
                  PhotoMeta(hasGps: false, time: DateTime.now());
            }
          }
        }
        if (!silentBatch) save();
      } else if (sub.programType == 'rehabilitasi') {
        if (!silentBatch) saveRehab();
      } else if (sub.programType == 'dok_harian') {
        if (!silentBatch) _writeDailyDocToDisk();
      } else if (sub.programType == '0_50_100') {
        if (!silentBatch) _writeProgress050100ToDisk();
      } else if (sub.programType == 'custom') {
        if (!silentBatch) saveCustomPrograms();
      }
      if (!isAdminViewer && markEdited) {
        _markLocalWorkspaceEdited();
        scheduleWorkspaceSync();
      }
    } catch (_) {}

    if (!silentBatch) {
      _invalidateSavedPeriodsCache();
      incrementPhotoVersion(notify: false);
      try {
        PaintingBinding.instance.imageCache.clear();
        PaintingBinding.instance.imageCache.clearLiveImages();
      } catch (_) {}
      notifyListeners();
    }

    return CloudResult(
      ok: true,
      data: photoCount,
      message:
          'Berhasil memulihkan ${sub.programName} ($photoCount foto dimuat)',
    );
  }

  /// Perbaiki paksa foto laporan: bersihkan cache memori/disk lama, tarik ulang
  /// metadata terbaru dari Cloud, lalu unduh ulang seluruh foto asli dari Google Drive.
  Future<CloudResult<int>> repairSubmissionPhotos(
    CloudSubmission sub, {
    void Function(String status)? onProgress,
  }) async {
    onProgress?.call('Membersihkan cache foto lama...');
    try {
      PaintingBinding.instance.imageCache.clear();
      PaintingBinding.instance.imageCache.clearLiveImages();
    } catch (_) {}

    // Hapus cache temp agar unduhan Drive benar-benar segar
    try {
      final tempCacheDir =
          Directory('${Directory.systemTemp.path}/admin_sub_${sub.id}');
      if (tempCacheDir.existsSync()) {
        tempCacheDir.deleteSync(recursive: true);
      }
    } catch (_) {}

    // Tarik ulang daftar submission terbaru dari Cloud agar Drive ID & payload paling mutakhir
    CloudSubmission targetSub = sub;
    try {
      onProgress?.call('Mengambil data terbaru dari Cloud...');
      await fetchCloudSubmissions();
      final freshIdx = cloudSubmissions.indexWhere((e) => e.id == sub.id);
      if (freshIdx >= 0) {
        targetSub = cloudSubmissions[freshIdx];
        if (activeEditingSubmission?.id == sub.id) {
          activeEditingSubmission = targetSub;
        }
      }
    } catch (_) {}

    return restoreSubmissionToLocal(
      targetSub,
      forceOverwrite: true,
      onProgress: onProgress,
    );
  }

  /// Unduh semua foto dari [CloudSubmission] ke folder sementara agar Admin bisa Preview & Export Excel/PDF.
  Future<String> downloadSubmissionPhotosToTemp(
    CloudSubmission sub, {
    void Function(String status)? onProgress,
  }) async {
    final tmp = await getTemporaryDirectory();
    final dir = Directory('${tmp.path}/admin_sub_${sub.id}');
    dir.createSync(recursive: true);

    // 1. Ekstrak thumbnail langsung jika tersedia (instan)
    final thumbs = sub.payloadJson['photoThumbnails'];
    if (thumbs is Map) {
      for (final e in thumbs.entries) {
        try {
          final rawKey = e.key.toString();
          final fileName =
              rawKey.toLowerCase().endsWith('.jpg') ? rawKey : '$rawKey.jpg';
          final f = File('${dir.path}/$fileName');
          if (!f.existsSync() || f.lengthSync() == 0) {
            f.writeAsBytesSync(base64Decode(e.value as String));
          }
        } catch (_) {}
      }
    }

    // 2. Unduh dari Google Drive secara paralel (batch 4) untuk foto yang belum ada
    if (sheetsService.isValidUrl(appsScriptUrl) &&
        sub.photoDriveMap.isNotEmpty) {
      final missing = sub.photoDriveMap.entries.where((e) {
        final rawKey = e.key.toString();
        final fileName =
            rawKey.toLowerCase().endsWith('.jpg') ? rawKey : '$rawKey.jpg';
        final f = File('${dir.path}/$fileName');
        return !f.existsSync() || f.lengthSync() == 0;
      }).toList();

      if (missing.isNotEmpty) {
        const dlBatch = 4;
        for (var i = 0; i < missing.length; i += dlBatch) {
          final batch = missing.skip(i).take(dlBatch).toList();
          final progress = math.min(i + dlBatch, missing.length);
          onProgress?.call(
              'Mengunduh foto ($progress/${missing.length}) dari Drive...');
          await Future.wait(batch.map((e) async {
            try {
              final rawKey = e.key.toString();
              final fileName = rawKey.toLowerCase().endsWith('.jpg')
                  ? rawKey
                  : '$rawKey.jpg';
              final f = File('${dir.path}/$fileName');
              final res = await sheetsService.downloadPhotoBytes(
                  appsScriptUrl, e.value);
              if (res.ok && res.data != null && res.data!.isNotEmpty) {
                f.writeAsBytesSync(res.data!);
              }
            } catch (_) {}
          }));
        }
      }
    }
    return dir.path;
  }

  // ---------- backup & restore ----------
  Set<String> get _allSlotIds => {
        for (final sh in cfg.sheets)
          for (final s in sh.slots) s.id,
      };

  /// Ekspor project.json beserta folder photos ke satu file .zip.
  Future<String> exportBackupZip() async {
    final proj = project.toJson();
    final dir = photoDir.path;
    final bytes = await Isolate.run(() => buildBackupZip(proj, dir));
    final out = await getTemporaryDirectory();
    final path = '${out.path}/BACKUP_LAPORAN_MINGGU_${project.minggu}.zip';
    File(path).writeAsBytesSync(bytes);
    return path;
  }

  /// Validasi isi zip sebelum menimpa data.
  Future<BackupPreview> inspectBackupZip(Uint8List zipBytes) async {
    final validSlots = _allSlotIds;
    return Isolate.run(() => validateBackupZip(zipBytes, validSlots));
  }

  /// Terapkan hasil restore yang sudah divalidasi dan dikonfirmasi pengguna.
  Future<void> applyBackup(BackupPreview preview) async {
    for (final sh in cfg.sheets) {
      for (final s in sh.slots) {
        await FileImage(photoFile(s)).evict();
      }
    }
    await FileImage(ttdKetuaFile).evict();
    await FileImage(ttdPengawasFile).evict();

    if (photoDir.existsSync()) {
      for (final ent in photoDir.listSync()) {
        if (ent is File) ent.deleteSync();
      }
    } else {
      photoDir.createSync(recursive: true);
    }

    for (final entry in preview.photos.entries) {
      File('${photoDir.path}/${entry.key}.jpg').writeAsBytesSync(entry.value);
    }
    for (final entry in preview.signatures.entries) {
      File('${photoDir.path}/${entry.key}').writeAsBytesSync(entry.value);
    }

    project = preview.project;
    save();
    notifyListeners();
  }

  /// Pindai cadangan lokal (.bak, pre-sync snapshot, legacy_backup, dan arsip periode)
  /// yang mungkin masih tersimpan di perangkat setelah update APK.
  List<({
    String path,
    String programType,
    String title,
    String subtitle,
    DateTime modifiedAt,
    int itemCount,
  })> listRecoverableLocalSnapshots() {
    final results = <({
      String path,
      String programType,
      String title,
      String subtitle,
      DateTime modifiedAt,
      int itemCount,
    })>[];
    if (!_hasDir) return results;

    void scanJsonFile(
      File f,
      String programType,
      String labelPrefix,
    ) {
      if (!f.existsSync()) return;
      try {
        final raw = jsonDecode(f.readAsStringSync());
        if (raw is! Map) return;
        final m = Map<String, dynamic>.from(raw);
        final modified = f.lastModifiedSync();
        if (programType == 'revitalisasi') {
          final p = Project.fromJson(m);
          final acts = p.days.fold<int>(0, (s, d) => s + d.acts.length);
          final photos = p.photoMeta.length;
          if (acts == 0 && photos == 0) return;
          results.add((
            path: f.path,
            programType: programType,
            title: '$labelPrefix • ${p.school} (Minggu ${p.minggu})',
            subtitle:
                'Mulai ${p.mulai.day}/${p.mulai.month}/${p.mulai.year} • $acts kegiatan • $photos foto',
            modifiedAt: modified,
            itemCount: acts + photos,
          ));
        } else if (programType == 'rehabilitasi') {
          final r = RehabProject.fromJson(m);
          final acts = r.days.fold<int>(0, (s, d) => s + d.activities.length);
          final photos = r.photoMeta.length;
          if (acts == 0 && photos == 0) return;
          results.add((
            path: f.path,
            programType: programType,
            title: '$labelPrefix • ${r.namaPekerjaan}',
            subtitle: 'Minggu ${r.minggu} • $acts uraian • $photos foto',
            modifiedAt: modified,
            itemCount: acts + photos,
          ));
        } else if (programType == 'dok_harian') {
          final d = DailyDocProject.fromJson(m, fallbackDate: modified);
          final photos = d.photoMeta.length;
          if (photos == 0 && d.pages.length <= 1) return;
          results.add((
            path: f.path,
            programType: programType,
            title:
                '$labelPrefix • Dok. Harian (${d.tanggal.day}/${d.tanggal.month}/${d.tanggal.year})',
            subtitle: '${d.pages.length} halaman • $photos foto',
            modifiedAt: modified,
            itemCount: photos,
          ));
        } else if (programType == '0_50_100') {
          final p0 = Progress050100Project.fromJson(m, fallbackDate: modified);
          final photos = p0.photoMeta.length;
          if (photos == 0 && p0.pages.length <= 1) return;
          results.add((
            path: f.path,
            programType: programType,
            title:
                '$labelPrefix • 0 50 100 (${p0.tanggal.day}/${p0.tanggal.month}/${p0.tanggal.year})',
            subtitle: '${p0.pages.length} halaman • $photos foto',
            modifiedAt: modified,
            itemCount: photos,
          ));
        }
      } catch (_) {}
    }

    final uPath = userDir.path;
    final lPath = '${_dir.path}/legacy_backup';
    scanJsonFile(
        File('$uPath/project.pre_sync.bak.json'), 'revitalisasi', 'Sebelum Sinkron');
    scanJsonFile(File('$uPath/rehab_project.pre_sync.bak.json'), 'rehabilitasi',
        'Sebelum Sinkron');
    scanJsonFile(File('$uPath/daily_doc_project.pre_sync.bak.json'),
        'dok_harian', 'Sebelum Sinkron');
    scanJsonFile(File('$uPath/progress_050100_project.pre_sync.bak.json'),
        '0_50_100', 'Sebelum Sinkron');
    scanJsonFile(File('$uPath/project.json.bak'), 'revitalisasi', 'Cadangan .bak');
    scanJsonFile(
        File('$uPath/rehab_project.json.bak'), 'rehabilitasi', 'Cadangan .bak');
    scanJsonFile(
        File('$uPath/daily_doc_project.json.bak'), 'dok_harian', 'Cadangan .bak');
    scanJsonFile(
        File('$uPath/progress_050100_project.json.bak'), '0_50_100', 'Cadangan .bak');

    if (_canClaimLegacyRootData()) {
      scanJsonFile(File('$lPath/project.json'), 'revitalisasi', 'Legacy Backup');
      scanJsonFile(
          File('$lPath/rehab_project.json'), 'rehabilitasi', 'Legacy Backup');
      scanJsonFile(
          File('${_dir.path}/project.json'), 'revitalisasi', 'Root Lama');
      scanJsonFile(
          File('${_dir.path}/rehab_project.json'), 'rehabilitasi', 'Root Lama');
    }

    for (final spec in _archiveSpecs) {
      final root = Directory('$uPath/${spec.folder}');
      if (!root.existsSync()) continue;
      final prog = spec.folder.contains('revit')
          ? 'revitalisasi'
          : spec.folder.contains('rehab')
              ? 'rehabilitasi'
              : spec.folder.contains('daily')
                  ? 'dok_harian'
                  : '0_50_100';
      for (final sub in root.listSync().whereType<Directory>()) {
        final periodKey = sub.uri.pathSegments.where((s) => s.isNotEmpty).last;
        scanJsonFile(File('${sub.path}/data.json'), prog, 'Arsip $periodKey');
      }
    }

    results.sort((a, b) => b.modifiedAt.compareTo(a.modifiedAt));
    return results;
  }

  Future<CloudResult<void>> restoreLocalSnapshot(
    String jsonFilePath,
    String programType,
  ) async {
    try {
      final f = File(jsonFilePath);
      if (!f.existsSync()) {
        return const CloudResult(
            ok: false, message: 'Berkas cadangan lokal tidak ditemukan.');
      }
      final raw = jsonDecode(f.readAsStringSync());
      if (raw is! Map) {
        return const CloudResult(
            ok: false, message: 'Format berkas cadangan tidak valid.');
      }
      final map = Map<String, dynamic>.from(raw);
      final modified = f.lastModifiedSync();

      // Jika berasal dari folder arsip periode, ikut salin foto di folder `photos/`
      final parentPhotos = Directory('${f.parent.path}/photos');
      if (programType == 'revitalisasi') {
        final restored = Project.fromJson(map);
        switchProjectWeek(restored.minggu, restored.mulai,
            keepArchivedWeekNumber: false, markEdited: true, silentBatch: true);
        project = restored;
        if (parentPhotos.existsSync()) {
          photoDir.createSync(recursive: true);
          for (final pf in parentPhotos.listSync().whereType<File>()) {
            final name = pf.uri.pathSegments.last;
            if (name.toLowerCase().endsWith('.jpg') && !isHdSidecarName(name)) {
              try {
                pf.copySync('${photoDir.path}/$name');
              } catch (_) {}
            }
          }
        }
        save();
      } else if (programType == 'rehabilitasi') {
        final restored = RehabProject.fromJson(map);
        switchRehabWeek(restored.minggu, restored.mulai,
            keepArchivedWeekNumber: false, markEdited: true, silentBatch: true);
        rehabProject = restored;
        if (parentPhotos.existsSync()) {
          rehabPhotoDir.createSync(recursive: true);
          for (final pf in parentPhotos.listSync().whereType<File>()) {
            final name = pf.uri.pathSegments.last;
            if (name.toLowerCase().endsWith('.jpg') && !isHdSidecarName(name)) {
              try {
                pf.copySync('${rehabPhotoDir.path}/$name');
              } catch (_) {}
            }
          }
        }
        saveRehab();
      } else if (programType == 'dok_harian') {
        final restored = DailyDocProject.fromJson(map, fallbackDate: modified);
        switchDailyDocDate(restored.tanggal, markEdited: true, silentBatch: true);
        dailyDocProject = restored;
        if (parentPhotos.existsSync()) {
          dailyDocPhotoDir.createSync(recursive: true);
          for (final pf in parentPhotos.listSync().whereType<File>()) {
            final name = pf.uri.pathSegments.last;
            if (name.toLowerCase().endsWith('.jpg') && !isHdSidecarName(name)) {
              try {
                pf.copySync('${dailyDocPhotoDir.path}/$name');
              } catch (_) {}
            }
          }
        }
        _writeDailyDocToDisk();
      } else if (programType == '0_50_100') {
        final restored =
            Progress050100Project.fromJson(map, fallbackDate: modified);
        switchProgress050100Date(restored.tanggal,
            markEdited: true, silentBatch: true);
        progress050100Project = restored;
        if (parentPhotos.existsSync()) {
          progress050100PhotoDir.createSync(recursive: true);
          for (final pf in parentPhotos.listSync().whereType<File>()) {
            final name = pf.uri.pathSegments.last;
            if (name.toLowerCase().endsWith('.jpg') && !isHdSidecarName(name)) {
              try {
                pf.copySync('${progress050100PhotoDir.path}/$name');
              } catch (_) {}
            }
          }
        }
        _writeProgress050100ToDisk();
      }

      _markLocalWorkspaceEdited();
      _invalidateSavedPeriodsCache();
      incrementPhotoVersion(notify: false);
      scheduleWorkspaceSync();
      notifyListeners();
      return const CloudResult(
        ok: true,
        message: 'Cadangan lokal berhasil dipulihkan!',
      );
    } catch (e) {
      return CloudResult(ok: false, message: 'Gagal memulihkan cadangan lokal: $e');
    }
  }

  /// Mengambil daftar cadangan Workspace Cloud per perangkat/HP yang pernah dipakai oleh [user].
  /// Memungkinkan pengguna membedakan HP mana yang menyimpan data tertentu dan memulihkannya.
  Future<
      List<
          ({
            String deviceId,
            String deviceName,
            DateTime updatedAt,
            String sourceLabel,
            String school,
            int weekNumber,
            int metaPhotoCount,
            int syncedPhotoCount,
            bool isCurrentDevice,
            Map<String, dynamic> rawWorkspace,
          })>> fetchCloudDeviceBackups(AppUser user) async {
    if (!isFirebaseConfigured) return const [];
    final uname = user.username.trim().toLowerCase();
    final targetIds = <String>[
      user.id,
      for (final u in localUsers)
        if (u.username.trim().toLowerCase() == uname &&
            u.id.isNotEmpty &&
            u.id != user.id)
          u.id,
    ];

    final allRaw = <({String sourceLabel, Map<String, dynamic> ws})>[];
    for (final uid in targetIds) {
      final parallel = await Future.wait<dynamic>([
        firebaseService
            .fetchDeviceWorkspaces(
              firebaseDbUrl,
              uid,
              authToken: firebaseAuthToken,
            )
            .catchError(
                (_) => const CloudResult<List<Map<String, dynamic>>>(ok: false)),
        firebaseService
            .fetchWorkspace(
              firebaseDbUrl,
              uid,
              authToken: firebaseAuthToken,
            )
            .catchError(
                (_) => const CloudResult<Map<String, dynamic>>(ok: false)),
      ]);
      final devRes = parallel[0] as CloudResult<List<Map<String, dynamic>>>;
      final mainRes = parallel[1] as CloudResult<Map<String, dynamic>>;

      if (devRes.ok && devRes.data != null) {
        for (final ws in devRes.data!) {
          allRaw.add((sourceLabel: 'Cadangan Perangkat Cloud', ws: ws));
        }
      }
      if (mainRes.ok && mainRes.data != null) {
        allRaw.add((sourceLabel: 'Workspace Cloud Aktif', ws: mainRes.data!));
      }
      if (allRaw.isNotEmpty) break;
    }

    final dedup = <String, ({
      String deviceId,
      String deviceName,
      DateTime updatedAt,
      String sourceLabel,
      String school,
      int weekNumber,
      int metaPhotoCount,
      int syncedPhotoCount,
      bool isCurrentDevice,
      Map<String, dynamic> rawWorkspace,
    })>{};

    for (final item in allRaw) {
      final ws = item.ws;
      final devId = (ws['updatedByDeviceId']?.toString() ?? '').trim();
      final devName = (ws['updatedByDeviceName']?.toString() ?? '').trim();
      final updatedAt =
          _parseLocalDateTime(ws['updatedAt']) ?? DateTime.fromMillisecondsSinceEpoch(0);
      final revit = ws['revitalisasi'] is Map
          ? Map<String, dynamic>.from(ws['revitalisasi'] as Map)
          : null;
      final rehab = ws['rehabilitasi'] is Map
          ? Map<String, dynamic>.from(ws['rehabilitasi'] as Map)
          : null;

      String school = (revit?['school']?.toString() ?? '').trim();
      if (school.isEmpty) {
        school = (rehab?['namaPekerjaan']?.toString() ?? '').trim();
      }
      if (school.isEmpty) school = 'Proyek Lapangan';
      final weekNumber = (revit?['minggu'] as num?)?.toInt() ?? 1;

      int metaCount = 0;
      if (revit?['photoMeta'] is Map) {
        metaCount += (revit!['photoMeta'] as Map).length;
      }
      if (rehab?['photoMeta'] is Map) {
        metaCount += (rehab!['photoMeta'] as Map).length;
      }
      if (ws['dailyDoc'] is Map && (ws['dailyDoc'] as Map)['photoMeta'] is Map) {
        metaCount += ((ws['dailyDoc'] as Map)['photoMeta'] as Map).length;
      }
      if (ws['progress050100'] is Map &&
          (ws['progress050100'] as Map)['photoMeta'] is Map) {
        metaCount += ((ws['progress050100'] as Map)['photoMeta'] as Map).length;
      }

      final syncedCount = _countCloudWorkspacePhotos(ws);
      final key =
          '${devId.isNotEmpty ? devId : 'unknown'}_${updatedAt.millisecondsSinceEpoch ~/ 1000}';
      final existing = dedup[key];
      if (existing == null ||
          syncedCount > existing.syncedPhotoCount ||
          (item.sourceLabel.contains('Perangkat') &&
              !existing.sourceLabel.contains('Perangkat'))) {
        dedup[key] = (
          deviceId: devId,
          deviceName: devName,
          updatedAt: updatedAt,
          sourceLabel: item.sourceLabel,
          school: school,
          weekNumber: weekNumber,
          metaPhotoCount: metaCount,
          syncedPhotoCount: syncedCount,
          isCurrentDevice:
              devId.isNotEmpty && devId == _currentDeviceId,
          rawWorkspace: ws,
        );
      }
    }

    final list = dedup.values.toList()
      ..sort((a, b) => b.updatedAt.compareTo(a.updatedAt));
    return list;
  }

  /// Memulihkan cadangan Workspace Cloud milik perangkat tertentu langsung ke HP ini
  /// sambil mencadangkan kondisi sebelumnya di `project.pre_sync.bak.json`.
  Future<CloudResult<int>> restoreCloudDeviceWorkspace(
    Map<String, dynamic> ws, {
    void Function(String)? onProgress,
  }) async {
    try {
      final user = currentUser;
      if (user == null) {
        return const CloudResult(ok: false, message: 'Silakan login terlebih dahulu.');
      }
      _writePreSyncBackups();

      final wsUpdated = _parseLocalDateTime(ws['updatedAt']);
      if (ws['revitalisasi'] is Map) {
        final wsProj =
            Project.fromJson(Map<String, dynamic>.from(ws['revitalisasi'] as Map));
        final wsMulai = _mondayOf(wsProj.mulai);
        if (_dateKey(wsMulai) != _dateKey(_mondayOf(project.mulai))) {
          switchProjectWeek(
            wsProj.minggu,
            wsMulai,
            keepArchivedWeekNumber: true,
            markEdited: false,
            silentBatch: true,
          );
        }
        project = wsProj;
      }
      if (ws['rehabilitasi'] is Map) {
        final wsRehab = RehabProject.fromJson(
            Map<String, dynamic>.from(ws['rehabilitasi'] as Map));
        final wsMulai = _mondayOf(wsRehab.mulai);
        if (_dateKey(wsMulai) != _dateKey(_mondayOf(rehabProject.mulai))) {
          switchRehabWeek(
            wsRehab.minggu,
            wsMulai,
            keepArchivedWeekNumber: true,
            markEdited: false,
            silentBatch: true,
          );
        }
        rehabProject = wsRehab;
      }
      if (ws['customPrograms'] is List) {
        customPrograms = (ws['customPrograms'] as List)
            .whereType<Map>()
            .map((e) => CustomProgram.fromJson(Map<String, dynamic>.from(e)))
            .toList();
        if (activeCustomRevitId != null) {
          endCustomRevitalisasi();
        }
      }
      if (ws['dailyDoc'] is Map) {
        final wsDaily = DailyDocProject.fromJson(
          Map<String, dynamic>.from(ws['dailyDoc'] as Map),
          fallbackDate: wsUpdated,
        );
        if (_dateKey(wsDaily.tanggal) != _dateKey(dailyDocProject.tanggal)) {
          switchDailyDocDate(
            wsDaily.tanggal,
            markEdited: false,
            silentBatch: true,
          );
        }
        dailyDocProject = wsDaily;
      }
      if (ws['progress050100'] is Map) {
        final ws050 = Progress050100Project.fromJson(
          Map<String, dynamic>.from(ws['progress050100'] as Map),
          fallbackDate: wsUpdated,
        );
        if (_dateKey(ws050.tanggal) != _dateKey(progress050100Project.tanggal)) {
          switchProgress050100Date(
            ws050.tanggal,
            markEdited: false,
            silentBatch: true,
          );
        }
        progress050100Project = ws050;
      }

      _restoreArchivedWeeksJson('weeks_revit', ws['archivedWeeksRevit'],
          overwriteExisting: true);
      _restoreArchivedWeeksJson('weeks_rehab', ws['archivedWeeksRehab'],
          overwriteExisting: true);
      _restoreArchivedWeeksJson('days_daily_doc', ws['archivedDatesDailyDoc'],
          overwriteExisting: true);
      _restoreArchivedWeeksJson('days_050100', ws['archivedDates050100'],
          overwriteExisting: true);

      int restoredPhotos = 0;
      final pendingDriveByKey = <String, ({
        String scope,
        String fileName,
        File targetFile,
        String driveId,
        String fp,
        String updatedAt,
      })>{};

      if (ws['workspacePhotos'] is Map) {
        final wsPhotos = Map<String, dynamic>.from(ws['workspacePhotos'] as Map);
        for (final entry in wsPhotos.entries) {
          final key = entry.key.toString();
          final parsed = _parsePhotoManifestKey(key);
          if (parsed == null || entry.value is! Map) continue;
          final val = Map<String, dynamic>.from(entry.value as Map);
          if (val['deleted'] == true) continue;
          final dir = _dirForPhotoScope(parsed.scope);
          if (dir == null) continue;
          final driveId = val['driveId']?.toString() ?? '';
          final fp = val['fp']?.toString() ?? '';
          if (driveId.isEmpty) continue;
          final f = File('${dir.path}/${parsed.fileName}');
          final localMatches = f.existsSync() &&
              f.lengthSync() > 0 &&
              !_isSeededUntouched(parsed.scope, parsed.fileName, f) &&
              (fp.isEmpty || _fileFingerprint(f) == fp);
          if (!localMatches) {
            pendingDriveByKey[key] = (
              scope: parsed.scope,
              fileName: parsed.fileName,
              targetFile: f,
              driveId: driveId,
              fp: fp,
              updatedAt: val['updatedAt']?.toString() ?? '',
            );
          }
        }
      }

      restoredPhotos += _applyFlatWorkspaceThumbnails(
        ws,
        forceOverwrite: true,
        respectLocalEdits: false,
      );

      save();
      saveRehab();
      _writeDailyDocToDisk();
      _writeProgress050100ToDisk();
      saveCustomPrograms();

      if (pendingDriveByKey.isNotEmpty && sheetsService.isValidUrl(appsScriptUrl)) {
        restoredPhotos += await _runCloudPhotoDownloads(
          user,
          pendingDriveByKey.values.toList(),
          onProgress: onProgress,
        );
      }

      _markLocalWorkspaceEdited();
      _invalidateSavedPeriodsCache();
      incrementPhotoVersion(notify: false);
      notifyListeners();

      final originLabel = CloudSubmission.formatDeviceOriginLabel(
        deviceName: ws['updatedByDeviceName']?.toString(),
        deviceId: ws['updatedByDeviceId']?.toString(),
        currentDeviceId: _currentDeviceId,
      );
      return CloudResult(
        ok: true,
        data: restoredPhotos,
        message: 'Workspace dari $originLabel berhasil dipulihkan ($restoredPhotos foto).',
      );
    } catch (e) {
      return CloudResult(ok: false, message: 'Gagal memulihkan workspace perangkat: $e');
    }
  }
}

@visibleForTesting
Uint8List buildBackupZip(
    Map<String, dynamic> projectJson, String photoDirPath) {
  final arch = Archive();
  final projBytes = utf8.encode(jsonEncode(projectJson));
  arch.addFile(ArchiveFile('project.json', projBytes.length, projBytes));

  final dir = Directory(photoDirPath);
  if (dir.existsSync()) {
    final files = dir
        .listSync()
        .whereType<File>()
        .where((f) => f.path.toLowerCase().endsWith('.jpg'))
        .toList()
      ..sort((a, b) => a.path.compareTo(b.path));
    for (final f in files) {
      final name = f.uri.pathSegments.last;
      final b = f.readAsBytesSync();
      if (name.startsWith('ttd_')) {
        arch.addFile(
            ArchiveFile('signatures/$name', b.length, b)..compress = false);
      } else {
        arch.addFile(
            ArchiveFile('photos/$name', b.length, b)..compress = false);
      }
    }
  }
  return Uint8List.fromList(ZipEncoder().encode(arch)!);
}

@visibleForTesting
BackupPreview validateBackupZip(Uint8List zipBytes, Set<String> validSlotIds) {
  final Archive arch;
  try {
    arch = ZipDecoder().decodeBytes(zipBytes);
  } catch (e) {
    throw const FormatException('File bukan arsip ZIP yang valid.');
  }

  ArchiveFile? projFile;
  final photos = <String, List<int>>{};
  final signatures = <String, List<int>>{};

  for (final f in arch.files) {
    if (!f.isFile) continue;
    final name = f.name.replaceAll('\\', '/');
    if (name == 'project.json') {
      projFile = f;
    } else if (name.startsWith('photos/') &&
        name.toLowerCase().endsWith('.jpg')) {
      final base = name.substring('photos/'.length);
      final slotId = base.substring(0, base.length - 4);
      if (validSlotIds.isNotEmpty && !validSlotIds.contains(slotId)) {
        throw FormatException(
            'ID slot foto tidak dikenal di dalam backup: $slotId');
      }
      final bytes = f.content as List<int>;
      if (bytes.length < 4 || bytes[0] != 0xFF || bytes[1] != 0xD8) {
        throw FormatException(
            'File foto $name rusak atau bukan JPEG yang valid.');
      }
      photos[slotId] = bytes;
    } else if (name.startsWith('signatures/') &&
        name.toLowerCase().endsWith('.jpg')) {
      final sigName = name.substring('signatures/'.length);
      signatures[sigName] = f.content as List<int>;
    }
  }

  if (projFile == null) {
    throw const FormatException(
        'File project.json tidak ditemukan di dalam ZIP.');
  }

  final Project parsedProject;
  try {
    final rawJson = jsonDecode(utf8.decode(projFile.content as List<int>));
    if (rawJson is! Map<String, dynamic>) {
      throw const FormatException('Format project.json tidak sesuai.');
    }
    parsedProject = Project.fromJson(rawJson);
  } catch (e) {
    throw FormatException('Isi project.json tidak valid: $e');
  }

  if (parsedProject.days.length != 7) {
    throw FormatException(
      'Data hari di project.json harus berjumlah 7 (ditemukan ${parsedProject.days.length}).',
    );
  }

  return BackupPreview(
    project: parsedProject,
    photos: photos,
    signatures: signatures,
  );
}

/// Normalisasi byte gambar dari Galeri, Dokumen, atau Kamera.
/// Menggunakan fallback native engine `instantiateImageCodec` agar format HEIC, WebP,
/// CMYK, atau profile gambar apapun yang didukung OS perangkat berhasil didecode.
Future<Uint8List> normalizeImageBytes(Uint8List raw) async {
  // 1. Coba decode & bake orientation di isolate latar belakang agar tidak membebani memori UI
  try {
    final result = await Isolate.run(() {
      var decoded = img.decodeImage(raw);
      if (decoded != null) {
        // Batasi resolusi maksimal 2560px (Ultra HD) untuk mencegah Out-Of-Memory pada kamera 50MP/108MP
        if (decoded.width > 2560 || decoded.height > 2560) {
          decoded = img.copyResize(
            decoded,
            width: decoded.width > decoded.height ? 2560 : null,
            height: decoded.height >= decoded.width ? 2560 : null,
            interpolation: img.Interpolation.linear,
          );
        }
        decoded = img.bakeOrientation(decoded);
        return Uint8List.fromList(img.encodeJpg(decoded, quality: 90));
      }
      return null;
    });
    if (result != null) return result;
  } catch (_) {}

  // 2. Fallback via platform engine (Android/iOS/Desktop)
  try {
    final codec = await ui.instantiateImageCodec(raw);
    final frame = await codec.getNextFrame();
    final byteData =
        await frame.image.toByteData(format: ui.ImageByteFormat.rawRgba);
    if (byteData != null) {
      final nativeImg = img.Image.fromBytes(
        width: frame.image.width,
        height: frame.image.height,
        bytes: byteData.buffer,
        order: img.ChannelOrder.rgba,
      );
      frame.image.dispose();
      codec.dispose();
      final baked = img.bakeOrientation(nativeImg);
      return Uint8List.fromList(img.encodeJpg(baked, quality: 90));
    }
    frame.image.dispose();
    codec.dispose();
  } catch (_) {}

  throw StateError('Gambar tidak bisa dibaca atau format tidak didukung');
}

/// Otomatis hapus latar belakang putih / abu terang dari gambar tanda tangan
/// (membuat background 100% transparan pada PNG dan #FFFFFF murni pada JPEG)
/// sehingga tanda tangan bersih tanpa kotak putih saat dipasang di sheet atau PDF.
img.Image removeSignatureBackground(img.Image src) {
  var im = img.bakeOrientation(src);
  if (im.width > 800) {
    im = img.copyResize(im,
        width: 800, interpolation: img.Interpolation.average);
  }
  final w = im.width;
  final h = im.height;
  final out = img.Image(width: w, height: h, numChannels: 4);

  // Estimasi warna kertas/latar dari titik tepi & sudut
  double bgR = 255, bgG = 255, bgB = 255;
  int sampleCount = 0;
  final samplePoints = [
    [0, 0],
    [w - 1, 0],
    [0, h - 1],
    [w - 1, h - 1],
    [w ~/ 2, 0],
    [w ~/ 2, h - 1],
    [0, h ~/ 2],
    [w - 1, h ~/ 2],
  ];
  for (final pt in samplePoints) {
    final p = im.getPixel(pt[0], pt[1]);
    bgR += p.r;
    bgG += p.g;
    bgB += p.b;
    sampleCount++;
  }
  bgR /= (sampleCount + 1);
  bgG /= (sampleCount + 1);
  bgB /= (sampleCount + 1);
  final bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
  final threshold = math.max(180.0, bgLum - 35.0);

  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      final p = im.getPixel(x, y);
      final r = p.r.toDouble();
      final g = p.g.toDouble();
      final b = p.b.toDouble();
      final a = p.a.toDouble();

      if (a < 30) {
        out.setPixelRgba(x, y, 255, 255, 255, 0);
        continue;
      }

      final lum = 0.299 * r + 0.587 * g + 0.114 * b;
      final maxC = math.max(r, math.max(g, b));
      final minC = math.min(r, math.min(g, b));
      final sat = maxC - minC;

      // Kertas putih / abu terang: saturasi rendah dan kecerahan tinggi
      if (lum >= threshold && sat < 35) {
        out.setPixelRgba(x, y, 255, 255, 255, 0);
      } else if (lum > (threshold - 45) && sat < 35) {
        // Anti-aliasing halus pada pinggiran coretan tinta
        final factor = ((threshold - lum) / 45.0).clamp(0.0, 1.0);
        final alpha = (factor * 255).round().clamp(0, 255);
        final inkR = (r * (1.0 - factor * 0.35)).round().clamp(0, 255);
        final inkG = (g * (1.0 - factor * 0.35)).round().clamp(0, 255);
        final inkB = (b * (1.0 - factor * 0.35)).round().clamp(0, 255);
        out.setPixelRgba(x, y, inkR, inkG, inkB, alpha);
      } else {
        // Coretan tinta asli (gelapkan sedikit agar tegas & jernih)
        final inkR = (r * 0.85).round().clamp(0, 255);
        final inkG = (g * 0.85).round().clamp(0, 255);
        final inkB = (b * 0.85).round().clamp(0, 255);
        out.setPixelRgba(x, y, inkR, inkG, inkB, 255);
      }
    }
  }
  return out;
}

/// Normalisasi gambar tanda tangan: otomatis menghapus background putih/abu-abu kertas
/// dan mengembalikan gambar transparan bersih tanpa kotak latar belakang.
Future<Uint8List> normalizeSignatureBytes(Uint8List raw) async {
  img.Image? im;
  try {
    im = img.decodeImage(raw);
  } catch (_) {}

  if (im == null) {
    try {
      final codec = await ui.instantiateImageCodec(raw);
      final frame = await codec.getNextFrame();
      final byteData =
          await frame.image.toByteData(format: ui.ImageByteFormat.rawRgba);
      if (byteData != null) {
        im = img.Image.fromBytes(
          width: frame.image.width,
          height: frame.image.height,
          bytes: byteData.buffer,
          order: img.ChannelOrder.rgba,
        );
      }
      frame.image.dispose();
      codec.dispose();
    } catch (_) {}
  }

  if (im == null) throw StateError('Tanda tangan tidak valid');
  final cleaned = removeSignatureBackground(im);
  return Uint8List.fromList(img.encodePng(cleaned));
}

img.Image _cropAndResize(Uint8List raw, double aspect, [CropRect? crop]) {
  var im = img.decodeImage(raw);
  if (im == null) throw StateError('Gambar tidak bisa dibaca');
  im = img.bakeOrientation(im); // hormati rotasi EXIF dari kamera

  // Mode Fit: Seluruh foto muat penuh tanpa terpotong & tanpa gepeng/melar di Excel
  if (crop != null && crop.isFit) {
    final longSide = math.min(math.max(im.width, im.height), kPhotoLongSide);
    final targetSize = photoTargetSize(aspect, longSide: longSide);
    final canvas = img.Image(width: targetSize.w, height: targetSize.h);
    img.fill(canvas,
        color: img.ColorRgb8(24, 26, 31)); // latar netral gelap elegan

    final srcAspect = im.width / im.height;
    int fitW, fitH;
    if (srcAspect > aspect) {
      fitW = targetSize.w;
      fitH = (targetSize.w / srcAspect).round();
    } else {
      fitH = targetSize.h;
      fitW = (targetSize.h * srcAspect).round();
    }
    final resized = resizeImageHighQuality(im, width: fitW, height: fitH);
    final dx = (targetSize.w - fitW) ~/ 2;
    final dy = (targetSize.h - fitH) ~/ 2;
    img.compositeImage(canvas, resized, dstX: dx, dstY: dy);
    return canvas;
  }

  final int w = im.width, h = im.height;
  int cx, cy, cw, ch;
  if (crop != null) {
    cx = (crop.left * w).round().clamp(0, w - 1);
    cy = (crop.top * h).round().clamp(0, h - 1);
    cw = (crop.width * w).round().clamp(1, w - cx);
    ch = (cw / aspect).round();
    if (cy + ch > h) {
      ch = (h - cy).clamp(1, h);
      cw = (ch * aspect).round().clamp(1, w - cx);
    }
  } else {
    final srcAspect = w / h;
    if (srcAspect > aspect) {
      ch = h;
      cw = (h * aspect).round();
      cx = (w - cw) ~/ 2;
      cy = 0;
    } else {
      cw = w;
      ch = (w / aspect).round();
      cx = 0;
      cy = (h - ch) ~/ 2;
    }
  }

  cx = cx.clamp(0, w - 1);
  cy = cy.clamp(0, h - 1);
  cw = cw.clamp(1, w - cx);
  ch = ch.clamp(1, h - cy);

  im = img.copyCrop(im, x: cx, y: cy, width: cw, height: ch);
  final longSide = aspect >= 1 ? im.width : im.height;
  if (longSide > kPhotoLongSide) {
    final targetSize = photoTargetSize(aspect);
    im = resizeImageHighQuality(
      im,
      width: targetSize.w,
      height: targetSize.h,
    );
  }
  return im;
}

Uint8List _encodeRgbaJpeg(Uint8List rgba, int width, int height) {
  final im = img.Image.fromBytes(
    width: width,
    height: height,
    bytes: rgba.buffer,
    order: img.ChannelOrder.rgba,
  );
  return Uint8List.fromList(
    img.encodeJpg(im, quality: 92, chroma: img.JpegChroma.yuv420),
  );
}

@visibleForTesting
Uint8List preparePhoto(Uint8List raw, double aspect, [CropRect? crop]) {
  final im = _cropAndResize(raw, aspect, crop);
  return Uint8List.fromList(
    img.encodeJpg(im, quality: 92, chroma: img.JpegChroma.yuv420),
  );
}

String _sanitizeAscii(String input) {
  return input
      .replaceAll('–', '-')
      .replaceAll('—', '-')
      .replaceAll('…', '...')
      .replaceAll('•', '-')
      .replaceAll(RegExp(r'[^\x20-\x7E\xA0-\xFF]'), '');
}

String _formatGpsTimestamp(DateTime dt) {
  const days = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  final dayName = days[dt.weekday - 1];
  String two(int n) => n.toString().padLeft(2, '0');
  final hour12 = dt.hour % 12 == 0 ? 12 : dt.hour % 12;
  final amPm = dt.hour < 12 ? 'AM' : 'PM';
  return '$dayName, ${two(dt.day)}/${two(dt.month)}/${dt.year} ${two(hour12)}:${two(dt.minute)} $amPm GMT +07:00';
}

void _drawMapThumbnail(
  img.Image im, {
  required int x,
  required int y,
  required int size,
  double scale = 1.0,
}) {
  // Peta geotag vektor cepat gaya Google Maps (tanpa perlu fetch ArcGIS)
  img.fillRect(
    im,
    x1: x,
    y1: y,
    x2: x + size,
    y2: y + size,
    color: img.ColorRgb8(232, 236, 239),
  );

  // Area hijau & blok bangunan rapi
  img.fillRect(
    im,
    x1: x + (size * 0.06).round(),
    y1: y + (size * 0.08).round(),
    x2: x + (size * 0.42).round(),
    y2: y + (size * 0.44).round(),
    color: img.ColorRgb8(195, 230, 198),
  );
  img.fillRect(
    im,
    x1: x + (size * 0.56).round(),
    y1: y + (size * 0.12).round(),
    x2: x + (size * 0.92).round(),
    y2: y + (size * 0.46).round(),
    color: img.ColorRgb8(216, 222, 228),
  );
  img.fillRect(
    im,
    x1: x + (size * 0.58).round(),
    y1: y + (size * 0.58).round(),
    x2: x + (size * 0.92).round(),
    y2: y + (size * 0.88).round(),
    color: img.ColorRgb8(179, 217, 242),
  );
  img.fillRect(
    im,
    x1: x + (size * 0.08).round(),
    y1: y + (size * 0.58).round(),
    x2: x + (size * 0.44).round(),
    y2: y + (size * 0.88).round(),
    color: img.ColorRgb8(216, 222, 228),
  );

  // Jaringan jalan utama & lokal
  final roadMain = img.ColorRgb8(248, 210, 108);
  final roadLocal = img.ColorRgb8(255, 255, 255);
  img.drawLine(
    im,
    x1: x,
    y1: y + size ~/ 2,
    x2: x + size,
    y2: y + size ~/ 2,
    color: roadMain,
    thickness: (4 * scale).round().clamp(3, 8),
  );
  img.drawLine(
    im,
    x1: x + size ~/ 2,
    y1: y,
    x2: x + size ~/ 2,
    y2: y + size,
    color: roadLocal,
    thickness: (3 * scale).round().clamp(2, 6),
  );
  img.drawLine(
    im,
    x1: x,
    y1: y + (size * 0.25).round(),
    x2: x + size,
    y2: y + (size * 0.75).round(),
    color: roadLocal,
    thickness: (2 * scale).round().clamp(1, 4),
  );

  // Red Pin Marker Google Maps presisi tinggi di tengah peta
  final cx = x + size ~/ 2;
  final cy = y + size ~/ 2 - (6 * scale).round();
  final pinRadius = (7 * scale).round().clamp(6, 16);

  // Kepala pin merah + titik putih
  img.fillCircle(
    im,
    x: cx,
    y: cy - pinRadius,
    radius: pinRadius,
    color: img.ColorRgb8(234, 67, 53),
  );
  img.fillCircle(
    im,
    x: cx,
    y: cy - pinRadius,
    radius: (pinRadius ~/ 2.3).clamp(2, 8),
    color: img.ColorRgb8(255, 255, 255),
  );
  final pinTailLen = (6 * scale).round().clamp(5, 14);
  for (var i = 0; i < pinTailLen; i++) {
    final half = (pinRadius * 0.75).round() - i;
    if (half >= 0) {
      img.drawLine(
        im,
        x1: cx - half,
        y1: cy + i,
        x2: cx + half,
        y2: cy + i,
        color: img.ColorRgb8(234, 67, 53),
      );
    }
  }

  // Strip label Google di dasar thumbnail agar kontras terbaca
  final barH = scale > 1.3 ? 30 : 20;
  img.fillRect(
    im,
    x1: x,
    y1: y + size - barH,
    x2: x + size,
    y2: y + size,
    color: img.ColorRgba8(24, 28, 34, 175),
  );
  final gFont = scale > 1.3 ? img.arial24 : img.arial14;
  const gText = 'Google';
  final gTextW = gText.length * (scale > 1.3 ? 12 : 7);
  img.drawString(
    im,
    gText,
    font: gFont,
    x: (cx - gTextW ~/ 2).clamp(x + 2, x + size - gTextW),
    y: y + size - (scale > 1.3 ? 27 : 17),
    color: img.ColorRgb8(255, 255, 255),
  );

  // Border thumbnail
  img.drawRect(
    im,
    x1: x,
    y1: y,
    x2: x + size,
    y2: y + size,
    color: img.ColorRgba8(255, 255, 255, 210),
  );
}

/// Urutan proses di isolate:
/// 1. bakeOrientation
/// 2. pangkas / muat sesuai rasio bingkai Excel
/// 3. gambar watermark Kamera Peta GPS : Foto Geotag Full HD
/// 4. encode JPEG resolusi tinggi
@visibleForTesting
Uint8List prepareWatermarkedPhoto(
  Uint8List raw,
  double aspect,
  WatermarkData wm, [
  CropRect? crop,
]) {
  final im = _cropAndResize(raw, aspect, crop);

  // Gunakan strip PNG anti-alias resolusi penuh dari Flutter Canvas (persis GPS Map Camera)
  if (wm.overlayPng != null) {
    final ov = img.decodePng(wm.overlayPng!);
    if (ov != null) {
      img.compositeImage(
        im,
        ov,
        dstX: 0,
        dstY: (im.height - ov.height).clamp(0, im.height),
      );
      return Uint8List.fromList(
        img.encodeJpg(im, quality: 92, chroma: img.JpegChroma.yuv420),
      );
    }
  }

  final w = im.width;
  final h = im.height;

  // Skala proporsional relatif terhadap canvas 1000px agar Full HD (1920px) tetap tajam
  final scale = w / 1000.0;
  final font = scale > 1.3 ? img.arial24 : img.arial14;
  final charWidth = scale > 1.3 ? 13 : 8;

  final margin = (12 * scale).round();
  final mapSize = (112 * scale).round();
  final cardH = (124 * scale).round();
  final cardTop = (h - cardH - margin).clamp(0, h - cardH);
  final mapLeft = margin;
  final mapTop = cardTop + (cardH - mapSize) ~/ 2;
  final cardLeft = mapLeft + mapSize + (10 * scale).round();
  final cardW = (w - cardLeft - margin).clamp(200, w - cardLeft);

  // 1. Gambar Map Thumbnail Geotag cepat di kiri
  _drawMapThumbnail(
    im,
    x: mapLeft,
    y: mapTop,
    size: mapSize,
    scale: scale,
  );

  // 2. Gambar Kartu Gelap Transparan di kanan
  img.fillRect(
    im,
    x1: cardLeft,
    y1: cardTop,
    x2: cardLeft + cardW,
    y2: cardTop + cardH,
    color: img.ColorRgba8(20, 24, 30, 210),
  );
  img.drawRect(
    im,
    x1: cardLeft,
    y1: cardTop,
    x2: cardLeft + cardW,
    y2: cardTop + cardH,
    color: img.ColorRgba8(255, 255, 255, 45),
  );

  // 3. Header Alamat (Kecamatan / Kabupaten, Provinsi, Indonesia)
  final rawAddress = wm.address.trim();
  final addressParts = rawAddress
      .split(',')
      .map((s) => s.trim())
      .where((s) => s.isNotEmpty)
      .toList();
  String headerText = '';
  if (addressParts.length >= 3) {
    final prov = addressParts.lastWhere(
      (p) =>
          p.toLowerCase().contains('jawa') ||
          p.toLowerCase().contains('timur') ||
          p.toLowerCase().contains('barat') ||
          p.toLowerCase().contains('tengah') ||
          p.toLowerCase().contains('indonesia'),
      orElse: () => addressParts[addressParts.length - 2],
    );
    final kec = addressParts.firstWhere(
      (p) =>
          p.toLowerCase().contains('kec') ||
          p.toLowerCase().contains('kota') ||
          p.toLowerCase().contains('kab'),
      orElse: () => addressParts[0],
    );
    headerText = '$kec, $prov, Indonesia';
  } else if (addressParts.isNotEmpty) {
    headerText = '${addressParts.first}, Indonesia';
  } else {
    final sch = wm.schoolName.trim().isNotEmpty
        ? wm.schoolName.trim()
        : 'Lokasi Proyek';
    headerText = '$sch, Jawa Timur, Indonesia';
  }
  headerText = _sanitizeAscii(headerText);

  // 4. Badge GPS Map Camera di pojok kanan atas kartu
  const badgeText = 'GPS Map Camera';
  final badgeX =
      cardLeft + cardW - (12 * scale).round() - (badgeText.length * charWidth);
  img.drawString(
    im,
    badgeText,
    font: font,
    x: badgeX,
    y: cardTop + (8 * scale).round(),
    color: img.ColorRgba8(176, 200, 232, 235),
  );

  final textX = cardLeft + (12 * scale).round();
  var textY = cardTop + (8 * scale).round();
  final lineGap = (font.lineHeight * 1.25).round();

  // Baris 1: Header (Putih tebal jernih)
  img.drawString(
    im,
    headerText,
    font: font,
    x: textX,
    y: textY,
    color: img.ColorRgba8(255, 255, 255, 255),
  );
  textY += lineGap;

  // Baris 2: Detail Jalan / Alamat
  final maxCharsStreet = ((badgeX - textX) ~/ charWidth).clamp(25, 95);
  var streetText = rawAddress.isNotEmpty ? rawAddress : headerText;
  streetText = _sanitizeAscii(streetText);
  if (streetText.length > maxCharsStreet) {
    streetText = '${streetText.substring(0, maxCharsStreet - 3)}...';
  }
  img.drawString(
    im,
    streetText,
    font: font,
    x: textX,
    y: textY,
    color: img.ColorRgba8(220, 226, 232, 240),
  );
  textY += lineGap;

  // Baris 3: Koordinat Lat Long
  final coordText = _sanitizeAscii(
      'Lat ${wm.lat.toStringAsFixed(6)}* Long ${wm.lng.toStringAsFixed(6)}*');
  img.drawString(
    im,
    coordText,
    font: font,
    x: textX,
    y: textY,
    color: img.ColorRgba8(210, 220, 232, 240),
  );
  textY += lineGap;

  // Baris 4: Waktu dan Tanggal (GMT +07:00)
  final timeText = _sanitizeAscii(_formatGpsTimestamp(wm.time));
  img.drawString(
    im,
    timeText,
    font: font,
    x: textX,
    y: textY,
    color: img.ColorRgba8(210, 220, 232, 240),
  );
  textY += lineGap;

  // Baris 5: Catatan Proyek (Sekolah & Ruang) - Emas Kontras Tinggi
  final noteParts = [
    if (wm.schoolName.trim().isNotEmpty) wm.schoolName.trim().toUpperCase(),
    if (wm.slotLabel.trim().isNotEmpty) wm.slotLabel.trim(),
  ];
  final noteText = _sanitizeAscii(
      'Note : ${noteParts.isNotEmpty ? noteParts.join(' - ') : "Dokumentasi Lapangan"}');
  final maxNoteChars = (cardW ~/ charWidth).clamp(25, 110);
  final cleanNote = noteText.length > maxNoteChars
      ? '${noteText.substring(0, maxNoteChars - 3)}...'
      : noteText;
  img.drawString(
    im,
    cleanNote,
    font: font,
    x: textX,
    y: textY,
    color: img.ColorRgba8(255, 215, 64, 255),
  );

  return Uint8List.fromList(img.encodeJpg(im, quality: 95));
}

/// Menyimpan file foto ke Galeri perangkat (Album: Laporan Harian) dan folder Pictures publik.
Future<bool> saveFileToDeviceGallery(File file, {String? customName}) async {
  try {
    final hasAccess = await Gal.hasAccess(toAlbum: true);
    if (!hasAccess) {
      await Gal.requestAccess(toAlbum: true);
    }
    await Gal.putImage(file.path, album: 'LaporanHarian');
    return true;
  } catch (_) {
    try {
      final bytes = await file.readAsBytes();
      final name = customName ??
          'LaporanHarian_${DateTime.now().millisecondsSinceEpoch}.jpg';
      await Gal.putImageBytes(bytes, name: name, album: 'LaporanHarian');
      return true;
    } catch (_) {}
  }

  // Fallback Android: simpan ke folder Pictures/LaporanHarian jika izin native galeri dibatasi
  try {
    if (Platform.isAndroid) {
      final dir = Directory('/storage/emulated/0/Pictures/LaporanHarian');
      if (!dir.existsSync()) {
        dir.createSync(recursive: true);
      }
      final name = customName ??
          'LaporanHarian_${DateTime.now().millisecondsSinceEpoch}.jpg';
      final dest = File('${dir.path}/$name');
      await file.copy(dest.path);
      return true;
    }
  } catch (_) {}

  return false;
}

final store = Store();
