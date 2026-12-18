import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';
import 'package:http/http.dart' as http;
import 'models.dart';

/// Menghasilkan UUID v4 acak per transaksi sync untuk idempotensi retry jaringan.
String generateSyncUuid() {
  final rng = math.Random.secure();
  final bytes = List<int>.generate(16, (_) => rng.nextInt(256));
  bytes[6] = (bytes[6] & 0x0F) | 0x40;
  bytes[8] = (bytes[8] & 0x3F) | 0x80;
  String h(int start, int end) => bytes
      .sublist(start, end)
      .map((b) => b.toRadixString(16).padLeft(2, '0'))
      .join();
  return '${h(0, 4)}-${h(4, 6)}-${h(6, 8)}-${h(8, 10)}-${h(10, 16)}';
}

/// Hasil respons standar dari Google Apps Script Web App.
class CloudResult<T> {
  const CloudResult({
    required this.ok,
    this.data,
    this.message = '',
  });

  final bool ok;
  final T? data;
  final String message;
}

/// Client HTTP gratis berbasis Google Spreadsheet + Google Drive via Google Apps Script Web App.
///
/// Mengirim payload JSON ke URL Web App (`https://script.google.com/macros/s/.../exec`)
/// serta otomatis mengikuti redirect `302` khas Google Apps Script saat `POST`.
class GoogleSheetsService {
  GoogleSheetsService({http.Client? client})
      : _client = client ?? http.Client();

  final http.Client _client;
  static const Duration _timeout = Duration(seconds: 25);

  bool isValidUrl(String url) {
    final u = normalizeScriptUrl(url);
    return u.startsWith('https://script.google.com/') ||
        u.startsWith('https://script.googleusercontent.com/');
  }

  /// Bersihkan spasi/baris baru serta segmen multi-akun Google (`/macros/u/0/s/` -> `/macros/s/`).
  String normalizeScriptUrl(String raw) {
    var u = raw.replaceAll(RegExp(r'\s+'), '').trim();
    u = u.replaceFirst(RegExp(r'/macros/u/\d+/s/'), '/macros/s/');
    return u;
  }

  String _explainUrlIssue(String url) {
    if (url.isEmpty) return 'URL Web App Google Apps Script masih kosong.';
    if (!url.startsWith('https://script.google.com/') &&
        !url.startsWith('https://script.googleusercontent.com/')) {
      return 'URL harus diawali https://script.google.com/...';
    }
    final path = Uri.tryParse(url)?.path ?? url;
    if (path.endsWith('/dev')) {
      return 'URL berakhiran /dev adalah URL uji coba internal dan tidak bisa diakses aplikasi. '
          'Di Apps Script klik Terapkan -> Deployment Baru -> salin URL Web App yang berakhiran /exec.';
    }
    if (path.endsWith('/edit')) {
      return 'URL ini adalah halaman editor Code.gs, bukan URL Web App. '
          'Klik Terapkan (Deploy) -> Deployment Baru -> Jenis: Aplikasi Web, lalu salin URL /exec.';
    }
    return '';
  }

  String _diagnoseHtmlResponse(String body, {String? redirectUrl}) {
    final low = body.toLowerCase();
    final redLow = (redirectUrl ?? '').toLowerCase();
    if (redLow.contains('accounts.google.com') ||
        redLow.contains('servicelogin') ||
        low.contains('accounts.google.com') ||
        low.contains('servicelogin') ||
        low.contains("window['pp") ||
        low.contains("window['p") ||
        low.contains('sign in') ||
        low.contains('you need access') ||
        low.contains('anda memerlukan izin') ||
        low.contains('request access')) {
      return 'Akses Web App masih terkunci Login Google. Di Apps Script klik Terapkan -> '
          'Kelola deployment -> Edit (ikon pensil) -> ubah "Yang memiliki akses" menjadi '
          '"Siapa saja" (Anyone), bukan "Hanya saya". Jika memakai akun kantor/sekolah (@sch.id/@company), '
          'gunakan Gmail pribadi (@gmail.com) agar "Siapa saja" aktif.';
    }
    if (low.contains('script function not found')) {
      return 'Fungsi doGet/doPost belum ditemukan di Code.gs. Salin ulang kode script dari app, Simpan, lalu Deploy versi baru.';
    }
    if (low.contains('page not found') ||
        low.contains('file tidak dapat dibuka')) {
      return 'URL Deployment tidak ditemukan atau sudah dihapus. Buat Deployment Baru di Apps Script dan salin URL /exec terbaru.';
    }
    if (low.contains('authorization is required')) {
      return 'Script belum diotorisasi. Buka Apps Script -> klik Jalankan sekali -> Tinju Izin (Review Permissions) -> Izinkan.';
    }
    final titleMatch =
        RegExp(r'<title[^>]*>(.*?)</title>', caseSensitive: false, dotAll: true)
            .firstMatch(body);
    final title = titleMatch?.group(1)?.replaceAll(RegExp(r'\s+'), ' ').trim();
    return (title != null && title.isNotEmpty)
        ? 'Apps Script membalas halaman HTML ($title), bukan JSON. Pastikan Deploy -> Aplikasi Web -> Akses: "Siapa saja".'
        : 'Apps Script membalas halaman HTML, bukan JSON. Pastikan URL berakhir /exec dan Akses Web App disetel ke "Siapa saja".';
  }

  Future<http.Response> _followManualRedirects(
    Future<http.BaseRequest> Function(Uri target) buildReq,
    Uri initialUri,
  ) async {
    var currentUri = initialUri;
    var req = await buildReq(currentUri);
    req.followRedirects = false;
    var streamed = await _client.send(req).timeout(_timeout);
    var res = await http.Response.fromStream(streamed);

    int hops = 0;
    while ((res.statusCode == 301 ||
            res.statusCode == 302 ||
            res.statusCode == 303 ||
            res.statusCode == 307 ||
            res.statusCode == 308) &&
        hops < 5) {
      final loc = res.headers['location'];
      if (loc == null || loc.isEmpty) break;
      final nextUri = currentUri.resolve(loc);
      if (nextUri.host.toLowerCase().contains('accounts.google.com') ||
          loc.toLowerCase().contains('servicelogin')) {
        throw FormatException(
          _diagnoseHtmlResponse('', redirectUrl: nextUri.toString()),
        );
      }
      currentUri = nextUri;
      final followReq = http.Request('GET', currentUri)
        ..followRedirects = false;
      final followStream = await _client.send(followReq).timeout(_timeout);
      res = await http.Response.fromStream(followStream);
      hops++;
    }
    return res;
  }

  Map<String, dynamic> _parseJsonResponse(http.Response res) {
    final trimmed = res.body.trimLeft();
    final contentType = (res.headers['content-type'] ?? '').toLowerCase();
    if (trimmed.startsWith('<') || contentType.contains('text/html')) {
      throw FormatException(_diagnoseHtmlResponse(res.body));
    }
    final decoded = jsonDecode(res.body);
    if (decoded is Map<String, dynamic>) return decoded;
    return {'ok': false, 'error': 'Respons Apps Script tidak valid.'};
  }

  Future<Map<String, dynamic>> _postAction(
    String scriptUrl,
    Map<String, dynamic> body,
  ) async {
    final cleanUrl = normalizeScriptUrl(scriptUrl);
    final urlErr = _explainUrlIssue(cleanUrl);
    if (urlErr.isNotEmpty) throw FormatException(urlErr);

    final uri = Uri.parse(cleanUrl);
    final encoded = jsonEncode(body);
    const maxAttempts = 3;
    Object? lastError;

    for (var attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        final res = await _followManualRedirects(
          (target) async => http.Request('POST', target)
            ..headers['Content-Type'] = 'text/plain; charset=utf-8'
            ..body = encoded,
          uri,
        );

        // Retry jika Apps Script mengalami antrean konkurensi / rate limit (429 / 5xx)
        if ((res.statusCode == 429 || res.statusCode >= 500) &&
            attempt + 1 < maxAttempts) {
          await Future.delayed(Duration(milliseconds: 700 * (1 << attempt)));
          continue;
        }

        if (res.statusCode < 200 || res.statusCode >= 300) {
          throw Exception(
              'HTTP ${res.statusCode}: Gagal menghubungi Spreadsheet.');
        }

        return _parseJsonResponse(res);
      } on FormatException {
        rethrow;
      } on TimeoutException catch (e) {
        lastError = e;
      } on SocketException catch (e) {
        lastError = e;
      } on http.ClientException catch (e) {
        lastError = e;
      }
      if (attempt + 1 < maxAttempts) {
        await Future.delayed(Duration(milliseconds: 700 * (1 << attempt)));
      }
    }
    throw Exception('Koneksi gagal setelah $maxAttempts percobaan: $lastError');
  }

  Future<Map<String, dynamic>> _getAction(
    String scriptUrl,
    Map<String, String> query,
  ) async {
    final cleanUrl = normalizeScriptUrl(scriptUrl);
    final urlErr = _explainUrlIssue(cleanUrl);
    if (urlErr.isNotEmpty) throw FormatException(urlErr);

    final base = Uri.parse(cleanUrl);
    final uri = base.replace(queryParameters: {
      ...base.queryParameters,
      ...query,
    });
    final res = await _followManualRedirects(
      (target) async => http.Request('GET', target),
      uri,
    );
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw Exception('HTTP ${res.statusCode}: Gagal membaca Spreadsheet.');
    }
    return _parseJsonResponse(res);
  }

  /// Tes koneksi ke Google Apps Script Web App.
  Future<CloudResult<String>> testConnection(String scriptUrl) async {
    final cleanUrl = normalizeScriptUrl(scriptUrl);
    final urlErr = _explainUrlIssue(cleanUrl);
    if (urlErr.isNotEmpty) {
      return CloudResult(ok: false, message: urlErr);
    }
    try {
      final res = await _getAction(cleanUrl, {'action': 'ping'});
      if (res['ok'] == true) {
        return CloudResult(
          ok: true,
          data: res['sheetName'] as String? ?? 'Terhubung',
          message: res['message'] as String? ?? 'Koneksi Google Spreadsheet OK',
        );
      }
      return CloudResult(
        ok: false,
        message: res['error'] as String? ?? 'Gagal tes koneksi',
      );
    } on FormatException catch (e) {
      return CloudResult(ok: false, message: e.message);
    } catch (e) {
      return CloudResult(ok: false, message: 'Error koneksi: $e');
    }
  }

  String _errMsg(Object e, String prefix) =>
      e is FormatException ? e.message : '$prefix: $e';

  /// Login user dari sheet `Users` di Google Spreadsheet.
  Future<CloudResult<AppUser>> loginUser(
    String scriptUrl,
    String username,
    String password,
  ) async {
    try {
      final res = await _postAction(scriptUrl, {
        'action': 'login',
        'username': username.trim(),
        'password': password,
      });
      if (res['ok'] == true && res['user'] is Map) {
        return CloudResult(
          ok: true,
          data: AppUser.fromJson(
            Map<String, dynamic>.from(res['user'] as Map),
          ),
        );
      }
      return CloudResult(
        ok: false,
        message: res['error'] as String? ?? 'Username atau password salah',
      );
    } catch (e) {
      return CloudResult(ok: false, message: _errMsg(e, 'Gagal login cloud'));
    }
  }

  /// Ambil seluruh daftar user dari sheet `Users`.
  Future<CloudResult<List<AppUser>>> fetchUsers(String scriptUrl) async {
    try {
      final res = await _getAction(scriptUrl, {'action': 'listUsers'});
      if (res['ok'] == true && res['users'] is List) {
        final list = (res['users'] as List)
            .whereType<Map>()
            .map((e) => AppUser.fromJson(Map<String, dynamic>.from(e)))
            .toList();
        return CloudResult(ok: true, data: list);
      }
      return CloudResult(
        ok: false,
        message: res['error'] as String? ?? 'Gagal memuat daftar user',
      );
    } catch (e) {
      return CloudResult(ok: false, message: _errMsg(e, 'Error memuat user'));
    }
  }

  /// Tambah atau perbarui akun user pada sheet `Users`.
  Future<CloudResult<AppUser>> upsertUser(
    String scriptUrl,
    AppUser user,
  ) async {
    try {
      final res = await _postAction(scriptUrl, {
        'action': 'upsertUser',
        'user': user.toJson(),
      });
      if (res['ok'] == true) {
        return CloudResult(ok: true, data: user, message: 'User tersimpan');
      }
      return CloudResult(
        ok: false,
        message: res['error'] as String? ?? 'Gagal menyimpan user',
      );
    } catch (e) {
      return CloudResult(ok: false, message: _errMsg(e, 'Error simpan user'));
    }
  }

  /// Daftar akun baru dari layar Login (otomatis disinkronkan ke sheet `Users` agar bisa dipakai di HP lain).
  Future<CloudResult<AppUser>> registerUser(
    String scriptUrl,
    AppUser user,
  ) async {
    try {
      final res = await _postAction(scriptUrl, {
        'action': 'registerUser',
        'user': user.toJson(),
      });
      if (res['ok'] == true) {
        final created = res['user'] is Map
            ? AppUser.fromJson(Map<String, dynamic>.from(res['user'] as Map))
            : user;
        return CloudResult(
          ok: true,
          data: created,
          message: 'Akun berhasil didaftarkan ke Google Spreadsheet!',
        );
      }
      final err = res['error'] as String? ?? '';
      // Kompatibel mundur jika Code.gs versi lama belum memiliki action `registerUser`
      if (err.contains('Action POST tidak dikenal')) {
        return await upsertUser(scriptUrl, user);
      }
      return CloudResult(
        ok: false,
        message: err.isEmpty ? 'Gagal mendaftar akun' : err,
      );
    } catch (e) {
      return CloudResult(ok: false, message: _errMsg(e, 'Error daftar akun'));
    }
  }

  /// Ubah / reset password akun berdasarkan username di sheet `Users` (berlaku untuk User, Admin, Superadmin).
  Future<CloudResult<void>> resetPassword(
    String scriptUrl, {
    required String username,
    required String newPassword,
  }) async {
    try {
      final res = await _postAction(scriptUrl, {
        'action': 'resetPassword',
        'username': username.trim(),
        'newPassword': newPassword,
      });
      if (res['ok'] == true) {
        return const CloudResult(
          ok: true,
          message: 'Kata sandi berhasil diperbarui di Google Spreadsheet!',
        );
      }
      return CloudResult(
        ok: false,
        message: res['error'] as String? ?? 'Gagal mengubah kata sandi',
      );
    } catch (e) {
      return CloudResult(ok: false, message: _errMsg(e, 'Error reset sandi'));
    }
  }

  /// Hapus akun user dari sheet `Users`.
  Future<CloudResult<bool>> deleteUser(String scriptUrl, String userId) async {
    try {
      final res = await _postAction(scriptUrl, {
        'action': 'deleteUser',
        'userId': userId,
      });
      return CloudResult(
        ok: res['ok'] == true,
        data: res['ok'] == true,
        message: res['error'] as String? ?? 'User dihapus',
      );
    } catch (e) {
      return CloudResult(ok: false, message: _errMsg(e, 'Error hapus user'));
    }
  }

  /// Upload 1 foto ke folder Google Drive `LaporanHarian_CloudPhotos` (atau subfolder [dayFolder] per hari), kembalikan fileId.
  Future<CloudResult<String>> uploadPhotoBytes(
    String scriptUrl, {
    required String filename,
    required Uint8List bytes,
    String? dayFolder,
    String? clientUuid,
    void Function(String folderUrl)? onFolderUrl,
  }) async {
    try {
      final res = await _postAction(scriptUrl, {
        'action': 'uploadPhoto',
        'filename': filename,
        if (dayFolder != null && dayFolder.isNotEmpty) 'dayFolder': dayFolder,
        if (clientUuid != null && clientUuid.isNotEmpty)
          'clientUuid': clientUuid,
        'mimeType': 'image/jpeg',
        'base64': base64Encode(bytes),
      });
      if (res['ok'] == true && res['fileId'] != null) {
        final fUrl = res['folderUrl'] as String?;
        if (fUrl != null && fUrl.isNotEmpty) {
          onFolderUrl?.call(fUrl);
        }
        return CloudResult(
          ok: true,
          data: res['fileId'].toString(),
          message: 'Foto terunggah',
        );
      }
      return CloudResult(
        ok: false,
        message: res['error'] as String? ?? 'Gagal upload foto',
      );
    } catch (e) {
      return CloudResult(ok: false, message: _errMsg(e, 'Error upload foto'));
    }
  }

  /// Upload file laporan (.xlsx / .pdf) ke subfolder Google Drive per hari (`Senin (09-11-2026)` dll).
  Future<CloudResult<({String fileId, String fileUrl, String folderUrl})>>
      uploadReportFileBytes(
    String scriptUrl, {
    required String filename,
    required String mimeType,
    required Uint8List bytes,
    required String dayFolder,
    String? clientUuid,
  }) async {
    for (int attempt = 1; attempt <= 2; attempt++) {
      try {
        final b64 = base64Encode(bytes);
        final uuid = attempt > 1 && clientUuid != null
            ? '${clientUuid}_retry$attempt'
            : clientUuid;
        var res = await _postAction(scriptUrl, {
          'action': 'uploadReportFile',
          'filename': filename,
          'mimeType': mimeType,
          'dayFolder': dayFolder,
          if (uuid != null && uuid.isNotEmpty) 'clientUuid': uuid,
          'base64': b64,
        });
        if (res['ok'] != true) {
          // Fallback otomatis ke action 'uploadPhoto' yang kompatibel dengan seluruh versi Apps Script
          res = await _postAction(scriptUrl, {
            'action': 'uploadPhoto',
            'filename': filename,
            'mimeType': mimeType,
            'dayFolder': dayFolder,
            if (uuid != null && uuid.isNotEmpty) 'clientUuid': uuid,
            'base64': b64,
          });
        }
        if (res['ok'] == true && res['fileId'] != null) {
          final fid = res['fileId'].toString();
          final fileUrl = (res['fileUrl'] as String?)?.isNotEmpty == true
              ? res['fileUrl'] as String
              : 'https://drive.google.com/file/d/$fid/view';
          final folderUrl = res['folderUrl'] as String? ?? '';
          return CloudResult(
            ok: true,
            data: (fileId: fid, fileUrl: fileUrl, folderUrl: folderUrl),
            message: 'File terunggah ke folder $dayFolder',
          );
        }
        if (attempt == 1) {
          await Future.delayed(const Duration(milliseconds: 600));
          continue;
        }
        return CloudResult(
          ok: false,
          message: res['error'] as String? ?? 'Gagal upload file laporan',
        );
      } catch (e) {
        if (attempt == 1) {
          await Future.delayed(const Duration(milliseconds: 600));
          continue;
        }
        return CloudResult(ok: false, message: _errMsg(e, 'Error upload file'));
      }
    }
    return const CloudResult(ok: false, message: 'Gagal mengunggah berkas laporan ke Drive.');
  }

  /// Download 1 foto dari Google Drive berdasarkan fileId (untuk restore HP baru / preview Admin).
  Future<CloudResult<Uint8List>> downloadPhotoBytes(
    String scriptUrl,
    String fileId,
  ) async {
    try {
      final res = await _getAction(scriptUrl, {
        'action': 'downloadPhoto',
        'fileId': fileId,
      });
      if (res['ok'] == true && res['base64'] is String) {
        return CloudResult(
          ok: true,
          data: base64Decode(res['base64'] as String),
        );
      }
      return CloudResult(
        ok: false,
        message: res['error'] as String? ?? 'Foto tidak ditemukan',
      );
    } catch (e) {
      return CloudResult(ok: false, message: _errMsg(e, 'Error unduh foto'));
    }
  }

  /// Simpan atau perbarui laporan ke sheet `Reports`.
  Future<CloudResult<CloudSubmission>> pushSubmission(
    String scriptUrl,
    CloudSubmission submission, {
    String? clientUuid,
  }) async {
    try {
      final subJson = submission.toJson();

      // Sanitasi payload secara mendalam dan rekursif agar terhindar 100% dari batasan 50.000 karakter per sel Spreadsheet
      dynamic deepSanitize(dynamic src, {int depth = 0}) {
        if (depth > 8) return null;
        if (src is Map) {
          final clean = <String, dynamic>{};
          src.forEach((k, v) {
            final keyStr = k.toString();
            final lk = keyStr.toLowerCase();
            // Hapus semua base64, thumbnail, atau data biner gambar
            if (lk.contains('thumb') ||
                lk.contains('base64') ||
                lk.contains('imagebytes') ||
                lk.contains('photobytes') ||
                lk.contains('rawbytes')) {
              return;
            }
            clean[keyStr] = deepSanitize(v, depth: depth + 1);
          });
          return clean;
        } else if (src is List) {
          return src
              .take(30)
              .map((e) => deepSanitize(e, depth: depth + 1))
              .toList();
        } else if (src is String) {
          if (src.length > 1000) {
            if (src.startsWith('data:') || src.length > 3000) return '';
            return src.substring(0, 1000);
          }
          return src;
        }
        return src;
      }

      final cleanPayload =
          (deepSanitize(submission.payloadJson) as Map<String, dynamic>?) ?? {};
      cleanPayload.remove('photoThumbnails');

      // Pastikan total karakter JSON string payload TIDAK MELEBIHI 28.000 karakter (limit aman sel Google Sheets = 50.000)
      String enc = jsonEncode(cleanPayload);
      if (enc.length > 28000) {
        cleanPayload.remove('photoMeta');
        enc = jsonEncode(cleanPayload);
      }
      if (enc.length > 28000) {
        cleanPayload.remove('days');
        cleanPayload.remove('rooms');
        enc = jsonEncode(cleanPayload);
      }
      if (enc.length > 28000) {
        cleanPayload.remove('sections');
        cleanPayload.remove('progressStages');
        enc = jsonEncode(cleanPayload);
      }
      if (enc.length > 28000) {
        final ultraLight = <String, dynamic>{
          'id': submission.id,
          'title': submission.title,
          'programName': submission.programName,
          'programType': submission.programType,
          'weekNumber': submission.weekNumber,
          'updatedAt': submission.updatedAt.toIso8601String(),
          'summary': submission.summary,
        };
        cleanPayload.clear();
        cleanPayload.addAll(ultraLight);
      }

      subJson['payloadJson'] = cleanPayload;

      // Pangkas kolom string lainnya agar terbebas sepenuhnya dari batas 50.000 karakter per sel
      if (subJson['summary'] is String &&
          (subJson['summary'] as String).length > 2000) {
        subJson['summary'] = (subJson['summary'] as String).substring(0, 2000);
      }
      if (subJson['title'] is String &&
          (subJson['title'] as String).length > 500) {
        subJson['title'] = (subJson['title'] as String).substring(0, 500);
      }

      final res = await _postAction(scriptUrl, {
        'action': 'pushSubmission',
        if (clientUuid != null && clientUuid.isNotEmpty)
          'clientUuid': clientUuid,
        'submission': subJson,
      });
      if (res['ok'] == true) {
        return CloudResult(
          ok: true,
          data: submission,
          message: 'Tersinkron ke Google Spreadsheet',
        );
      }
      return CloudResult(
        ok: false,
        message: res['error'] as String? ?? 'Gagal kirim ke Spreadsheet',
      );
    } catch (e) {
      return CloudResult(ok: false, message: _errMsg(e, 'Error kirim data'));
    }
  }

  /// Ambil semua laporan dari sheet `Reports` (bisa difilter per userId).
  Future<CloudResult<List<CloudSubmission>>> fetchSubmissions(
    String scriptUrl, {
    String? userId,
  }) async {
    try {
      final query = <String, String>{'action': 'listSubmissions'};
      if (userId != null && userId.isNotEmpty) {
        query['userId'] = userId;
      }
      final res = await _getAction(scriptUrl, query);
      if (res['ok'] == true && res['submissions'] is List) {
        final list = (res['submissions'] as List)
            .whereType<Map>()
            .map((e) => CloudSubmission.fromJson(Map<String, dynamic>.from(e)))
            .toList();
        list.sort((a, b) => b.updatedAt.compareTo(a.updatedAt));
        return CloudResult(ok: true, data: list);
      }
      return CloudResult(
        ok: false,
        message: res['error'] as String? ?? 'Gagal mengambil laporan',
      );
    } catch (e) {
      return CloudResult(ok: false, message: _errMsg(e, 'Error ambil laporan'));
    }
  }

  /// Hapus laporan dari sheet `Reports` dan relasi fotonya di sheet `Photos`.
  Future<CloudResult<void>> deleteSubmission(
    String scriptUrl,
    String submissionId,
  ) async {
    try {
      final res = await _postAction(scriptUrl, {
        'action': 'deleteSubmission',
        'submissionId': submissionId,
      });
      if (res['ok'] == true) {
        return const CloudResult(
            ok: true, message: 'Laporan dihapus dari Spreadsheet.');
      }
      return CloudResult(
        ok: false,
        message:
            res['error'] as String? ?? 'Gagal menghapus laporan di Spreadsheet',
      );
    } catch (e) {
      return CloudResult(ok: false, message: _errMsg(e, 'Error hapus laporan'));
    }
  }

  /// Panggil fungsi perapian tabel Google Spreadsheet (Reports, Users, Photos).
  Future<CloudResult<void>> formatSpreadsheet(String scriptUrl) async {
    try {
      final res = await _postAction(scriptUrl, {'action': 'formatSheets'});
      if (res['ok'] == true) {
        return CloudResult(
          ok: true,
          message: res['message'] as String? ??
              'Spreadsheet berhasil dirapikan & diformat!',
        );
      }
      return CloudResult(
        ok: false,
        message: res['error'] as String? ?? 'Gagal merapikan tabel Spreadsheet',
      );
    } catch (e) {
      return CloudResult(
          ok: false, message: _errMsg(e, 'Error merapikan spreadsheet'));
    }
  }

  /// Satukan dua spreadsheet (Siteengineer & SIteengineer1) menjadi satu master spreadsheet tanpa duplikat.
  Future<CloudResult<String>> mergeSpreadsheets(String scriptUrl,
      {String? targetUrlOrId}) async {
    try {
      final res = await _postAction(scriptUrl, {
        'action': 'mergeSpreadsheets',
        if (targetUrlOrId != null && targetUrlOrId.isNotEmpty)
          'targetUrlOrId': targetUrlOrId,
      });
      if (res['ok'] == true) {
        return CloudResult(
          ok: true,
          data: res['masterSpreadsheetUrl'] as String?,
          message: res['message'] as String? ??
              'Spreadsheet berhasil disatukan dan disinkronkan!',
        );
      }
      return CloudResult(
        ok: false,
        message: res['error'] as String? ?? 'Gagal menyatukan spreadsheet',
      );
    } catch (e) {
      return CloudResult(
          ok: false, message: _errMsg(e, 'Error menyatukan spreadsheet'));
    }
  }

  /// Rapikan struktur folder Google Drive agar tersusun bertingkat:
  /// LaporanHarian > [Revitalisasi / Rehabilitasi / Custom] > [Hari, Tanggal Bulan Tahun] > [User] > [Dokumen / Foto]
  Future<CloudResult<String>> organizeDriveFolders(String scriptUrl) async {
    try {
      final res = await _postAction(scriptUrl, {
        'action': 'organizeDriveFolders',
      });
      if (res['ok'] == true) {
        return CloudResult(
          ok: true,
          data: res['message'] as String?,
          message: res['message'] as String? ??
              'Folder Google Drive berhasil dirapikan!',
        );
      }
      return CloudResult(
        ok: false,
        message:
            res['error'] as String? ?? 'Gagal merapikan folder Google Drive',
      );
    } catch (e) {
      return CloudResult(
          ok: false,
          message: _errMsg(e, 'Error merapikan folder Google Drive'));
    }
  }
}

/// Script Google Apps Script (`Code.gs`) siap salin ke Google Spreadsheet -> Ekstensi -> Apps Script.
const String kGoogleAppsScriptTemplate = r'''
const FOLDER_NAME = 'LaporanHarian';
const MASTER_SPREADSHEET_ID_PROPERTY = 'SITE_ENGINEER_MASTER_SPREADSHEET_ID';
const CANONICAL_MASTER_ID = '1-us7KdxRN31Z_Vct7jU77U3l-n8E1UpFJZWPWGLhlvE';

function ensureHeaders_(sheet, expectedHeaders) {
  const lastCol = Math.max(sheet.getLastColumn(), expectedHeaders.length);
  const current = sheet.getLastRow() >= 1 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : [];
  for (let i = 0; i < expectedHeaders.length; i++) {
    if (!current[i]) {
      sheet.getRange(1, i + 1).setValue(expectedHeaders[i]);
    }
  }
}

function isSiteEngineerMaster_(ss) {
  if (ss.getId() === CANONICAL_MASTER_ID) return true;
  return ss.getName().toLowerCase().replace(/[\s_-]/g, '') === 'siteengineer';
}

function getMasterSpreadsheet_() {
  if (CANONICAL_MASTER_ID) {
    try {
      const canonical = SpreadsheetApp.openById(CANONICAL_MASTER_ID);
      if (canonical) {
        if (canonical.getName() !== 'Siteengineer') {
          try { canonical.rename('Siteengineer'); } catch (_) {}
        }
        PropertiesService.getScriptProperties().setProperty(MASTER_SPREADSHEET_ID_PROPERTY, CANONICAL_MASTER_ID);
        return canonical;
      }
    } catch (_) {}
  }

  const masterId = PropertiesService.getScriptProperties().getProperty(MASTER_SPREADSHEET_ID_PROPERTY);
  if (masterId) {
    try {
      const master = SpreadsheetApp.openById(masterId);
      if (master) return master;
    } catch (_) {}
  }

  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active && isSiteEngineerMaster_(active)) {
    try {
      PropertiesService.getScriptProperties().setProperty(MASTER_SPREADSHEET_ID_PROPERTY, active.getId());
    } catch (_) {}
    return active;
  }
  throw new Error('Spreadsheet master belum ditetapkan. Buka menu Site Engineer pada spreadsheet yang terhubung ke aplikasi, lalu pilih "Tetapkan Spreadsheet Master".');
}

function setMasterSpreadsheetPrompt() {
  const ui = SpreadsheetApp.getUi();
  const response = ui.prompt(
    'Tetapkan Spreadsheet Master',
    'Masukkan URL atau ID spreadsheet resmi bernama Siteengineer. Data aplikasi akan ditulis hanya ke spreadsheet tersebut.',
    ui.ButtonSet.OK_CANCEL
  );
  if (response.getSelectedButton() !== ui.Button.OK) return;

  const input = response.getResponseText().trim();
  const match = input.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  const spreadsheetId = match ? match[1] : input;
  if (!spreadsheetId) {
    ui.alert('ID spreadsheet wajib diisi.');
    return;
  }

  try {
    const master = SpreadsheetApp.openById(spreadsheetId);
    if (!isSiteEngineerMaster_(master)) {
      ui.alert('Spreadsheet yang dipilih bernama "' + master.getName() + '". Pilih spreadsheet bernama Siteengineer, bukan SIteengineer1 atau arsip.');
      return;
    }
    PropertiesService.getScriptProperties().setProperty(MASTER_SPREADSHEET_ID_PROPERTY, master.getId());
    ui.alert('Master berhasil ditetapkan: ' + master.getName() + '\nSemua data aplikasi berikutnya akan masuk ke spreadsheet ini.');
  } catch (err) {
    ui.alert('Tidak dapat membuka spreadsheet: ' + (err && err.message ? err.message : String(err)));
  }
}

function getOrCreateSheets_() {
  const ss = getMasterSpreadsheet_();
  if (!ss) {
    throw new Error('Script harus dibuat dari dalam Google Spreadsheet (Ekstensi -> Apps Script), bukan script kosong terpisah.');
  }
  const userHeaders = ['id', 'username', 'password', 'displayName', 'role', 'allowedProgramsJson', 'active', 'avatarType', 'avatarBase64'];
  let users = ss.getSheetByName('Users');
  if (!users) {
    users = ss.insertSheet('Users');
    users.appendRow(userHeaders);
    users.appendRow(['superadmin-1', 'superadmin', 'superadmin123', 'Super Administrator', 'superadmin', '["revitalisasi","rehabilitasi","custom"]', true, 'male', '']);
    users.appendRow(['admin-1', 'admin', 'admin123', 'Administrator', 'admin', '["revitalisasi","rehabilitasi","custom"]', true, 'male', '']);
    users.appendRow(['user-1', 'user', 'user123', 'Pelaksana Lapangan', 'user', '["revitalisasi","rehabilitasi","custom"]', true, 'male', '']);
  } else {
    ensureHeaders_(users, userHeaders);
    const existing = readUsers_(users);
    if (!existing.some(u => String(u.role || '').toLowerCase() === 'superadmin')) {
      users.appendRow(['superadmin-1', 'superadmin', 'superadmin123', 'Super Administrator', 'superadmin', '["revitalisasi","rehabilitasi","custom"]', true, 'male', '']);
    }
  }
  const reportHeaders = ['id', 'userId', 'username', 'displayName', 'programType', 'programName', 'title', 'weekNumber', 'updatedAt', 'payloadJson', 'photoDriveMapJson', 'photoDriveLinks', 'dayFolderUrlsJson', 'reportFileUrlsJson', 'dayLabelsJson', 'summary'];
  let reports = ss.getSheetByName('Reports');
  if (!reports) {
    reports = ss.insertSheet('Reports');
    reports.appendRow(reportHeaders);
  } else {
    ensureHeaders_(reports, reportHeaders);
  }
  const photoHeaders = ['submissionId', 'programName', 'title', 'displayName', 'slotFile', 'driveFileId', 'driveUrl', 'previewFoto', 'updatedAt'];
  let photos = ss.getSheetByName('Photos');
  if (!photos) {
    photos = ss.insertSheet('Photos');
    photos.appendRow(photoHeaders);
  } else {
    ensureHeaders_(photos, photoHeaders);
  }
  return { ss, users, reports, photos };
}

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('âš¡ Site Engineer')
      .addItem('📌 Tetapkan Spreadsheet Master (Siteengineer)', 'setMasterSpreadsheetPrompt')
      .addSeparator()
      .addItem('🔄 Sinkronkan Data Terbaru Sekarang', 'syncLatestDataNow')
      .addItem('⏱️ Aktifkan Sinkron Otomatis (15 Menit)', 'enableAutomaticSyncPrompt')
      .addSeparator()
      .addItem('ðŸ§¹ Rapikan Struktur Folder Google Drive Sekarang', 'tidyUpAndOrganizeDriveFoldersPrompt')
      .addItem('ðŸ”— Satukan 2 Spreadsheet (Siteengineer & SIteengineer1)', 'mergeTwoSpreadsheetsPrompt')
      .addSeparator()
      .addItem('âœ¨ Rapikan & Format Semua Tabel', 'formatAllSheets')
      .addItem('ðŸ“Š Format Tabel Laporan (Reports)', 'formatReportsSheet')
      .addItem('ðŸ‘¥ Format Tabel Pengguna (Users)', 'formatUsersSheet')
      .addItem('ðŸ“¸ Format Tabel Galeri Foto (Photos)', 'formatPhotosSheet')
      .addToUi();
  } catch (_) {}
}

function findOtherSiteEngineerSpreadsheet_() {
  const active = getMasterSpreadsheet_();
  if (!active) return null;
  const candidates = DriveApp.searchFiles(
    'title contains "iteengineer" and mimeType = "application/vnd.google-apps.spreadsheet" and trashed = false'
  );
  let latest = null;
  let latestLegacy = null;
  while (candidates.hasNext()) {
    const file = candidates.next();
    if (file.getId() === active.getId()) continue;
    if (!latest || file.getLastUpdated().getTime() > latest.getLastUpdated().getTime()) {
      latest = file;
    }
    if (file.getName().toLowerCase().replace(/[\s_-]/g, '') === 'siteengineer1' &&
        (!latestLegacy || file.getLastUpdated().getTime() > latestLegacy.getLastUpdated().getTime())) {
      latestLegacy = file;
    }
  }
  return latestLegacy || latest;
}

function syncLatestDataNow() {
  const source = findOtherSiteEngineerSpreadsheet_();
  if (!source) {
    SpreadsheetApp.getUi().alert('Spreadsheet lama tidak ditemukan di Drive.');
    return;
  }
  const result = mergeAndSyncTwoSpreadsheets_(source.getId());
  SpreadsheetApp.getUi().alert(result.ok ? result.message : result.error);
}

function enableAutomaticSyncPrompt() {
  const ui = SpreadsheetApp.getUi();
  const choice = ui.alert(
    'Aktifkan Sinkron Otomatis',
    'Site Engineer akan memeriksa spreadsheet lama setiap 15 menit dan menggabungkan data baru ke spreadsheet aktif. Data sumber tetap diarsipkan, tidak dihapus.',
    ui.ButtonSet.YES_NO
  );
  if (choice !== ui.Button.YES) return;
  const exists = ScriptApp.getProjectTriggers().some(
    trigger => trigger.getHandlerFunction() === 'autoSyncSiteEngineer_'
  );
  if (!exists) {
    ScriptApp.newTrigger('autoSyncSiteEngineer_').timeBased().everyMinutes(15).create();
  }
  ui.alert('Sinkron otomatis aktif. Kiriman baru dari aplikasi tetap tersimpan langsung ke spreadsheet master.');
}

function autoSyncSiteEngineer_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const source = findOtherSiteEngineerSpreadsheet_();
    if (!source) return;
    const propertyKey = 'siteEngineerLastMerged_' + source.getId();
    const lastMerged = Number(PropertiesService.getScriptProperties().getProperty(propertyKey) || 0);
    const sourceUpdated = source.getLastUpdated().getTime();
    if (sourceUpdated <= lastMerged) return;
    const result = mergeAndSyncTwoSpreadsheets_(source.getId());
    if (!result.ok) throw new Error(result.error || 'Sinkronisasi spreadsheet gagal.');
    PropertiesService.getScriptProperties().setProperty(
      propertyKey,
      String(source.getLastUpdated().getTime())
    );
  } finally {
    lock.releaseLock();
  }
}

function mergeTwoSpreadsheetsPrompt() {
  const ui = SpreadsheetApp.getUi();
  const resp = ui.alert(
    'Satukan Dua Spreadsheet',
    'Sistem akan otomatis mencari spreadsheet "Siteengineer" dan "SIteengineer1" di Google Drive Anda, ' +
    'menggabungkan seluruh data (Users, Reports, Photos) tanpa duplikat, dan menjadikan "Siteengineer" sebagai master tunggal.\n\n' +
    'Lanjutkan penggabungan sekarang?',
    ui.ButtonSet.YES_NO
  );
  if (resp !== ui.Button.YES) return;

  const res = mergeAndSyncTwoSpreadsheets_('');
  if (res.ok) {
    ui.alert('âœ… Berhasil Disatukan & Disinkronkan', res.message, ui.ButtonSet.OK);
  } else {
    // Jika tidak ditemukan otomatis, minta input URL
    const promptUrl = ui.prompt(
      'Spreadsheet Belum Ditemukan Otomatis',
      res.error + '\n\nSilakan masukkan Tautan (URL) Spreadsheet kedua di sini:',
      ui.ButtonSet.OK_CANCEL
    );
    if (promptUrl.getSelectedButton() === ui.Button.OK && promptUrl.getResponseText().trim()) {
      const resManual = mergeAndSyncTwoSpreadsheets_(promptUrl.getResponseText().trim());
      if (resManual.ok) {
        ui.alert('âœ… Berhasil Disatukan', resManual.message, ui.ButtonSet.OK);
      } else {
        ui.alert('âš ï¸ Gagal', resManual.error || 'Terjadi kesalahan.', ui.ButtonSet.OK);
      }
    }
  }
}

function mergeAndSyncTwoSpreadsheets_(targetUrlOrId) {
  const activeSS = getMasterSpreadsheet_();
  if (!activeSS) {
    return { ok: false, error: 'Tidak dapat mendeteksi Spreadsheet aktif.' };
  }

  let otherSS = null;

  // 1. Jika URL atau File ID diberikan
  if (targetUrlOrId && String(targetUrlOrId).trim().length > 0) {
    try {
      const clean = String(targetUrlOrId).trim();
      if (clean.indexOf('docs.google.com') >= 0 || clean.startsWith('http')) {
        otherSS = SpreadsheetApp.openByUrl(clean);
      } else {
        otherSS = SpreadsheetApp.openById(clean);
      }
    } catch (e) {
      // Abaikan dan coba pencarian otomatis
    }
  }

  // 2. Pencarian otomatis berdasarkan nama di Google Drive
  if (!otherSS) {
    const activeName = activeSS.getName();
    const activeId = activeSS.getId();

    let candidateNames = [];
    if (activeName.toLowerCase().indexOf('1') >= 0) {
      candidateNames = ['Siteengineer', 'SiteEngineer', 'SITEENGINEER', 'Site engineer', 'Site Engineer'];
    } else {
      candidateNames = ['SIteengineer1', 'Siteengineer1', 'SiteEngineer1', 'Siteengineer 1', 'SIteengineer'];
    }

    for (let i = 0; i < candidateNames.length; i++) {
      const files = DriveApp.getFilesByName(candidateNames[i]);
      while (files.hasNext()) {
        const file = files.next();
        if (file.getId() !== activeId && file.getMimeType() === MimeType.GOOGLE_SHEETS) {
          try {
            otherSS = SpreadsheetApp.open(file);
            break;
          } catch (_) {}
        }
      }
      if (otherSS) break;
    }
  }

  // 3. Pencarian fleksibel jika belum ditemukan
  if (!otherSS) {
    const activeId = activeSS.getId();
    try {
      const allFiles = DriveApp.searchFiles('title contains "iteengineer" and mimeType = "application/vnd.google-apps.spreadsheet" and trashed = false');
      while (allFiles.hasNext()) {
        const file = allFiles.next();
        if (file.getId() !== activeId) {
          try {
            otherSS = SpreadsheetApp.open(file);
            break;
          } catch (_) {}
        }
      }
    } catch (_) {}
  }

  if (!otherSS) {
    return {
      ok: false,
      error: 'Spreadsheet kedua tidak ditemukan otomatis di Google Drive Anda. Pastikan kedua spreadsheet ("Siteengineer" dan "SIteengineer1") berada di Google Drive yang sama.'
    };
  }

  const { users: activeUsersSheet, reports: activeReportsSheet, photos: activePhotosSheet } = getOrCreateSheets_();

  const otherUsersSheet = otherSS.getSheetByName('Users');
  const otherReportsSheet = otherSS.getSheetByName('Reports');
  const otherPhotosSheet = otherSS.getSheetByName('Photos');

  // --- A. GABUNGKAN TABEL USERS ---
  const usersMap = {};
  function collectUsers(sheet) {
    if (!sheet) return;
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r[0] && !r[1]) continue;
      const id = String(r[0] || '').trim();
      const uname = String(r[1] || '').trim();
      const key = uname.toLowerCase() || id;
      if (!key) continue;

      let allowed = ['revitalisasi', 'rehabilitasi', 'custom'];
      try { allowed = JSON.parse(r[5]); } catch (_) {}

      const userObj = {
        id: id || ('usr-' + new Date().getTime()),
        username: uname || id,
        password: String(r[2] || ''),
        displayName: String(r[3] || uname),
        role: String(r[4] || 'user'),
        allowedPrograms: Array.isArray(allowed) ? allowed : ['revitalisasi', 'rehabilitasi', 'custom'],
        active: r[6] !== false && String(r[6]).toLowerCase() !== 'false',
        avatarType: String(r[7] || 'male'),
        avatarBase64: String(r[8] || '')
      };

      if (!usersMap[key]) {
        usersMap[key] = userObj;
      } else {
        if (userObj.active) usersMap[key].active = true;
        if (userObj.password && userObj.password !== 'user123' && userObj.password !== 'admin123') {
          usersMap[key].password = userObj.password;
        }
        if (userObj.avatarBase64 && !usersMap[key].avatarBase64) {
          usersMap[key].avatarBase64 = userObj.avatarBase64;
          usersMap[key].avatarType = userObj.avatarType;
        }
        const set = {};
        (usersMap[key].allowedPrograms || []).forEach(p => set[p] = true);
        (userObj.allowedPrograms || []).forEach(p => set[p] = true);
        usersMap[key].allowedPrograms = Object.keys(set);
      }
    }
  }

  collectUsers(activeUsersSheet);
  collectUsers(otherUsersSheet);

  const userHeaders = ['id', 'username', 'password', 'displayName', 'role', 'allowedProgramsJson', 'active', 'avatarType', 'avatarBase64'];
  activeUsersSheet.clear();
  activeUsersSheet.appendRow(userHeaders);
  const mergedUsersList = Object.keys(usersMap).map(k => usersMap[k]);
  for (let u = 0; u < mergedUsersList.length; u++) {
    const usr = mergedUsersList[u];
    activeUsersSheet.appendRow([
      usr.id,
      usr.username,
      usr.password,
      usr.displayName,
      usr.role,
      JSON.stringify(usr.allowedPrograms),
      usr.active,
      usr.avatarType,
      usr.avatarBase64
    ]);
  }

  // --- B. GABUNGKAN TABEL REPORTS ---
  const reportsMap = {};
  function hyperlinkUrlFromFormula_(formula) {
    const match = String(formula || '').match(/=HYPERLINK\(\s*"([^"]+)"/i);
    return match ? match[1] : '';
  }

  function collectReports(sheet) {
    if (!sheet) return;
    const rows = sheet.getDataRange().getValues();
    const formulas = sheet.getDataRange().getFormulas();
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const id = String(r[0] || '').trim();
      if (!id) continue;

      let payload = {};
      let photoMap = {};
      let dayFolderUrls = {};
      let reportFileUrls = {};
      let dayLabels = [];
      try { payload = JSON.parse(r[9] || '{}'); } catch (_) {}
      try { photoMap = JSON.parse(r[10] || '{}'); } catch (_) {}
      try { dayFolderUrls = JSON.parse(r[12] || '{}'); } catch (_) {}
      try {
        reportFileUrls = JSON.parse(r[13] || '{}');
      } catch (_) {
        const pdfUrl = hyperlinkUrlFromFormula_(formulas[i][13]);
        const excelUrl = hyperlinkUrlFromFormula_(formulas[i][14]);
        if (pdfUrl) reportFileUrls['laporan.pdf'] = pdfUrl;
        if (excelUrl) reportFileUrls['laporan.xlsx'] = excelUrl;
      }
      try { dayLabels = JSON.parse(r[14] || '[]'); } catch (_) {}

      const repObj = {
        id: id,
        userId: String(r[1] || ''),
        username: String(r[2] || ''),
        displayName: String(r[3] || ''),
        programType: String(r[4] || ''),
        programName: String(r[5] || ''),
        title: String(r[6] || ''),
        weekNumber: Number(r[7] || 1),
        updatedAt: String(r[8] || new Date().toISOString()),
        payloadJson: payload,
        photoDriveMap: photoMap,
        photoDriveLinks: String(r[11] || ''),
        dayFolderUrls: dayFolderUrls,
        reportFileUrls: reportFileUrls,
        dayLabels: dayLabels,
        summary: String(r[15] || '')
      };

      if (!reportsMap[id]) {
        reportsMap[id] = repObj;
      } else {
        const curDate = new Date(reportsMap[id].updatedAt || 0).getTime();
        const newDate = new Date(repObj.updatedAt || 0).getTime();
        const base = newDate >= curDate ? repObj : reportsMap[id];
        const alt = newDate >= curDate ? reportsMap[id] : repObj;

        base.photoDriveMap = Object.assign({}, alt.photoDriveMap || {}, base.photoDriveMap || {});
        base.dayFolderUrls = Object.assign({}, alt.dayFolderUrls || {}, base.dayFolderUrls || {});
        base.reportFileUrls = Object.assign({}, alt.reportFileUrls || {}, base.reportFileUrls || {});

        reportsMap[id] = base;
      }
    }
  }

  collectReports(activeReportsSheet);
  collectReports(otherReportsSheet);

  const reportHeaders = ['id', 'userId', 'username', 'displayName', 'programType', 'programName', 'title', 'weekNumber', 'updatedAt', 'payloadJson', 'photoDriveMapJson', 'photoDriveLinks', 'dayFolderUrlsJson', 'reportFileUrlsJson', 'dayLabelsJson', 'summary'];
  activeReportsSheet.clear();
  activeReportsSheet.appendRow(reportHeaders);
  const mergedReportsList = Object.keys(reportsMap).map(k => reportsMap[k]);
  mergedReportsList.sort(function(a, b) {
    return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
  });

  for (let rp = 0; rp < mergedReportsList.length; rp++) {
    const s = mergedReportsList[rp];
    const pCopy = Object.assign({}, s.payloadJson || {});
    delete pCopy.photoThumbnails;
    let payloadStr = JSON.stringify(pCopy);
    if (payloadStr.length > 48000) payloadStr = payloadStr.substring(0, 48000);

    const photoLinks = Object.keys(s.photoDriveMap || {}).map(k => k + ': https://drive.google.com/uc?export=view&id=' + s.photoDriveMap[k]).join('\n');

    activeReportsSheet.appendRow([
      s.id,
      s.userId,
      s.username,
      s.displayName,
      s.programType,
      s.programName,
      s.title,
      s.weekNumber,
      s.updatedAt,
      payloadStr,
      JSON.stringify(s.photoDriveMap || {}),
      photoLinks,
      JSON.stringify(s.dayFolderUrls || {}),
      JSON.stringify(s.reportFileUrls || {}),
      JSON.stringify(s.dayLabels || []),
      s.summary || ''
    ]);
  }

  // --- C. GABUNGKAN TABEL PHOTOS ---
  const photosMap = {};
  function collectPhotos(sheet) {
    if (!sheet) return;
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const subId = String(r[0] || '').trim();
      const slotFile = String(r[4] || '').trim();
      const driveFileId = String(r[5] || '').trim();
      if (!subId || !slotFile) continue;
      const key = subId + '__' + slotFile;
      if (!photosMap[key] || (!photosMap[key].driveFileId && driveFileId)) {
        photosMap[key] = {
          submissionId: subId,
          programName: String(r[1] || ''),
          title: String(r[2] || ''),
          displayName: String(r[3] || ''),
          slotFile: slotFile,
          driveFileId: driveFileId,
          driveUrl: String(r[6] || ''),
          previewFoto: String(r[7] || ''),
          updatedAt: String(r[8] || new Date().toISOString())
        };
      }
    }
  }

  collectPhotos(activePhotosSheet);
  collectPhotos(otherPhotosSheet);

  const photoHeaders = ['submissionId', 'programName', 'title', 'displayName', 'slotFile', 'driveFileId', 'driveUrl', 'previewFoto', 'updatedAt'];
  activePhotosSheet.clear();
  activePhotosSheet.appendRow(photoHeaders);
  const mergedPhotosList = Object.keys(photosMap).map(k => photosMap[k]);
  for (let ph = 0; ph < mergedPhotosList.length; ph++) {
    const p = mergedPhotosList[ph];
    const previewFormula = p.driveFileId
      ? ('=IMAGE("https://drive.google.com/thumbnail?sz=w400&id=' + p.driveFileId + '", 1)')
      : '';
    activePhotosSheet.appendRow([
      p.submissionId,
      p.programName,
      p.title,
      p.displayName,
      p.slotFile,
      p.driveFileId,
      p.driveUrl || (p.driveFileId ? ('https://drive.google.com/file/d/' + p.driveFileId + '/view') : ''),
      previewFormula,
      p.updatedAt
    ]);
  }

  // --- D. RAPIKAN FORMAT SEMUA TABEL ---
  formatAllSheets();

  // --- E. BERSIHKAN PENAMAAN & HAPUS DUPLIKASI SPREADSHEET ---
  const oldOtherName = otherSS.getName();

  // Jadikan activeSS sebagai spreadsheet resmi bernama "Siteengineer"
  if (activeSS.getName() !== 'Siteengineer') activeSS.rename('Siteengineer');

  // Ganti nama spreadsheet kedua menjadi arsip jelas agar tidak dipakai lagi
  if (!oldOtherName.startsWith('[SUDAH DISATUKAN]')) {
    otherSS.rename('[SUDAH DISATUKAN] ' + oldOtherName + ' (ARSIP JANGAN DIGUNAKAN)');
    let warningSheet = otherSS.getSheetByName('âš ï¸ INFORMASI SINKRONISASI');
    if (!warningSheet) {
      warningSheet = otherSS.insertSheet('âš ï¸ INFORMASI SINKRONISASI', 0);
    }
    warningSheet.getRange('A1').setValue('âš ï¸ PERHATIAN: SPREADSHEET INI TELAH DISATUKAN KE "Siteengineer"');
    warningSheet.getRange('A2').setValue('Seluruh data (' + mergedUsersList.length + ' pengguna, ' + mergedReportsList.length + ' laporan, ' + mergedPhotosList.length + ' foto) telah digabungkan ke Spreadsheet master aktif.');
    warningSheet.getRange('A3').setValue('Tautan Spreadsheet Master Aktif: ' + activeSS.getUrl());
    warningSheet.getRange('A1:A3').setFontWeight('bold').setFontColor('#B71C1C');
  }

  const summaryMsg = 'Proses penggabungan & sinkronisasi berhasil 100%!\n\n' +
    'ðŸ“Š Total Data yang Disatukan:\n' +
    ' â€¢ Pengguna (Users): ' + mergedUsersList.length + ' akun terdaftar\n' +
    ' â€¢ Laporan (Reports): ' + mergedReportsList.length + ' laporan harian & mingguan\n' +
    ' â€¢ Foto Dokumentasi: ' + mergedPhotosList.length + ' foto Google Drive\n\n' +
    'âœ¨ Status Spreadsheet:\n' +
    ' â€¢ Spreadsheet Master Aktif: "Siteengineer" (ID: ' + activeSS.getId() + ')\n' +
    ' â€¢ Spreadsheet Duplikat ("' + oldOtherName + '"): Ditandai sebagai ARSIP agar tidak ada lagi duplikasi data.';

  return {
    ok: true,
    message: summaryMsg,
    mergedUsers: mergedUsersList.length,
    mergedReports: mergedReportsList.length,
    mergedPhotos: mergedPhotosList.length,
    masterSpreadsheetId: activeSS.getId(),
    masterSpreadsheetUrl: activeSS.getUrl()
  };
}

function tidyUpAndOrganizeDriveFoldersPrompt() {
  const ui = SpreadsheetApp.getUi();
  const resp = ui.alert(
    'Rapikan Struktur Folder Google Drive',
    'Sistem akan otomatis merapikan seluruh isi Google Drive menjadi struktur rapi bertingkat:\n\n' +
    'LaporanHarian > [Revitalisasi / Rehabilitasi / Custom] > [Hari, Tanggal Bulan Tahun] > [User] > [Dokumen / Foto]\n\n' +
    'Folder lama yang berantakan (seperti "Senin (16-11-2026)", "Minggu_1", dsb.) akan dipindahkan ke kategori masing-masing secara runtut dan rapi.\n\n' +
    'Jalankan proses perapian sekarang?',
    ui.ButtonSet.YES_NO
  );
  if (resp !== ui.Button.YES) return;

  const res = tidyUpAndOrganizeDriveFolders_();
  if (res.ok) {
    ui.alert('âœ… Google Drive Berhasil Dirapikan!', res.message, ui.ButtonSet.OK);
  } else {
    ui.alert('âš ï¸ Perhatian', res.error || 'Terjadi kesalahan saat merapikan folder.', ui.ButtonSet.OK);
  }
}

function tidyUpAndOrganizeDriveFolders_() {
  try {
    const rootFolder = getOrCreatePhotoFolder_();
    if (rootFolder.getName() !== FOLDER_NAME) {
      try { rootFolder.setName(FOLDER_NAME); } catch (_) {}
    }

    function getOrCreateSub(parent, name) {
      const it = parent.getFoldersByName(name);
      if (it.hasNext()) return it.next();
      const created = parent.createFolder(name);
      try { created.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (_) {}
      return created;
    }

    const progFolders = {
      'Revitalisasi': getOrCreateSub(rootFolder, 'Revitalisasi'),
      'Rehabilitasi': getOrCreateSub(rootFolder, 'Rehabilitasi'),
      'Custom': getOrCreateSub(rootFolder, 'Custom')
    };

    const bulanIndo = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];

    function formatIndoDate(dt, fallbackDayName) {
      if (!dt || isNaN(dt.getTime())) {
        return fallbackDayName || 'Umum';
      }
      const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
      const dayName = fallbackDayName || days[dt.getDay()];
      return dayName + ', ' + dt.getDate() + ' ' + bulanIndo[dt.getMonth()] + ' ' + dt.getFullYear();
    }

    function parseLooseDate(folderName) {
      const m = String(folderName).match(/^([A-Za-z]+)\s*\((0?[1-9]|[12][0-9]|3[01])-(0?[1-9]|1[0-2])-(\d{4})\)/);
      if (m) {
        const dayName = m[1];
        const day = parseInt(m[2], 10);
        const month = parseInt(m[3], 10) - 1;
        const year = parseInt(m[4], 10);
        const dt = new Date(year, month, day);
        return formatIndoDate(dt, dayName);
      }
      if (/^minggu[_\s]*(\d+)/i.test(folderName)) {
        return 'Laporan Mingguan';
      }
      return folderName;
    }

    let movedFilesCount = 0;
    let organizedFoldersCount = 0;

    function moveFileTo(file, targetFolder) {
      targetFolder.addFile(file);
      const parents = file.getParents();
      while (parents.hasNext()) {
        const p = parents.next();
        if (p.getId() !== targetFolder.getId()) {
          try { p.removeFile(file); } catch (_) {}
        }
      }
      movedFilesCount++;
    }

    const ss = getMasterSpreadsheet_();
    let fileMetaMap = {};
    if (ss) {
      const repSheet = ss.getSheetByName('Reports');
      if (repSheet && repSheet.getLastRow() > 1) {
        const repRows = repSheet.getDataRange().getValues();
        for (let r = 1; r < repRows.length; r++) {
          const row = repRows[r];
          const username = String(row[2] || 'User').trim();
          let progType = String(row[4] || 'revitalisasi').toLowerCase();
          let progCat = (progType === 'rehabilitasi') ? 'Rehabilitasi' : (progType === 'custom' ? 'Custom' : 'Revitalisasi');
          const updatedAt = row[8] ? new Date(row[8]) : null;
          const dateStr = formatIndoDate(updatedAt, null);

          let pMap = {};
          try { pMap = JSON.parse(row[10] || '{}'); } catch (_) {}
          for (let fn in pMap) {
            const fid = pMap[fn];
            if (fid) {
              fileMetaMap[fid] = { progCat: progCat, dateStr: dateStr, user: username, subFolder: 'Foto' };
            }
          }

          let rUrls = {};
          try { rUrls = JSON.parse(row[13] || '{}'); } catch (_) {}
          for (let fn in rUrls) {
            const furl = rUrls[fn];
            const fm = String(furl).match(/[-\w]{25,}/);
            if (fm) {
              fileMetaMap[fm[0]] = { progCat: progCat, dateStr: dateStr, user: username, subFolder: 'Dokumen' };
            }
          }
        }
      }
    }

    const topChildFolders = rootFolder.getFolders();
    const foldersToProcess = [];
    while (topChildFolders.hasNext()) {
      const f = topChildFolders.next();
      const fname = f.getName();
      if (fname === 'Revitalisasi' || fname === 'Rehabilitasi' || fname === 'Custom') continue;
      foldersToProcess.push(f);
    }

    for (let i = 0; i < foldersToProcess.length; i++) {
      const oldFolder = foldersToProcess[i];
      const oldName = oldFolder.getName();
      const formattedDate = parseLooseDate(oldName);

      const files = oldFolder.getFiles();
      while (files.hasNext()) {
        const file = files.next();
        const fid = file.getId();
        const fname = file.getName();

        let progCat = 'Revitalisasi';
        let dateFolderStr = formattedDate;
        let userStr = 'Pelaksana Lapangan';
        let subType = (/\.(jpg|jpeg|png)$/i.test(fname)) ? 'Foto' : 'Dokumen';

        if (fileMetaMap[fid]) {
          progCat = fileMetaMap[fid].progCat;
          if (fileMetaMap[fid].dateStr && fileMetaMap[fid].dateStr !== 'Umum') {
            dateFolderStr = fileMetaMap[fid].dateStr;
          }
          userStr = fileMetaMap[fid].user;
          subType = fileMetaMap[fid].subFolder;
        } else {
          if (/rehab/i.test(fname)) progCat = 'Rehabilitasi';
          else if (/custom/i.test(fname)) progCat = 'Custom';

          const unMatch = fname.match(/^([a-zA-Z0-9_\-]+?)_(?:REVITALISASI|REHABILITASI|M\d)/i);
          if (unMatch && unMatch[1]) {
            userStr = unMatch[1];
          }
        }

        const catFolder = progFolders[progCat] || progFolders['Revitalisasi'];
        const dateFolder = getOrCreateSub(catFolder, dateFolderStr);
        const userFolder = getOrCreateSub(dateFolder, userStr);
        const targetSubFolder = getOrCreateSub(userFolder, subType);

        moveFileTo(file, targetSubFolder);
      }

      const innerFolders = oldFolder.getFolders();
      while (innerFolders.hasNext()) {
        const inner = innerFolders.next();
        const innerFiles = inner.getFiles();
        while (innerFiles.hasNext()) {
          const file = innerFiles.next();
          const fid = file.getId();
          const fname = file.getName();
          let progCat = 'Revitalisasi';
          let dateFolderStr = formattedDate;
          let userStr = inner.getName();
          let subType = (/\.(jpg|jpeg|png)$/i.test(fname)) ? 'Foto' : 'Dokumen';

          if (fileMetaMap[fid]) {
            progCat = fileMetaMap[fid].progCat;
            if (fileMetaMap[fid].dateStr) dateFolderStr = fileMetaMap[fid].dateStr;
            userStr = fileMetaMap[fid].user;
            subType = fileMetaMap[fid].subFolder;
          }

          const catFolder = progFolders[progCat] || progFolders['Revitalisasi'];
          const dateFolder = getOrCreateSub(catFolder, dateFolderStr);
          const userFolder = getOrCreateSub(dateFolder, userStr);
          const targetSubFolder = getOrCreateSub(userFolder, subType);

          moveFileTo(file, targetSubFolder);
        }
        try { inner.setTrashed(true); } catch (_) {}
      }

      try {
        oldFolder.setTrashed(true);
        organizedFoldersCount++;
      } catch (_) {}
    }

    const looseRootFiles = rootFolder.getFiles();
    while (looseRootFiles.hasNext()) {
      const file = looseRootFiles.next();
      const fname = file.getName();
      const subType = (/\.(jpg|jpeg|png)$/i.test(fname)) ? 'Foto' : 'Dokumen';
      const catFolder = progFolders['Revitalisasi'];
      const dateFolder = getOrCreateSub(catFolder, 'Laporan_Tersinkron');
      const userFolder = getOrCreateSub(dateFolder, 'Pelaksana');
      const targetSubFolder = getOrCreateSub(userFolder, subType);
      moveFileTo(file, targetSubFolder);
    }

    return {
      ok: true,
      message: 'Folder Google Drive berhasil dirapikan 100%!\n\n' +
        'ðŸ“ Struktur baru yang rapi:\n' +
        'LaporanHarian > [Revitalisasi / Rehabilitasi / Custom] > [Hari, Tanggal Bulan Tahun] > [User] > [Dokumen / Foto]\n\n' +
        'âœ¨ Rincian Pembersihan:\n' +
        ' â€¢ ' + organizedFoldersCount + ' folder lama yang berantakan telah dipindahkan & dibersihkan\n' +
        ' â€¢ ' + movedFilesCount + ' berkas (foto HD, Excel, PDF) telah disusun rapi sesuai pengguna dan tanggalnya.',
      organizedFoldersCount: organizedFoldersCount,
      movedFilesCount: movedFilesCount
    };
  } catch (err) {
    return { ok: false, error: 'Gagal merapikan Google Drive: ' + err.toString() };
  }
}

function formatAllSheets() {
  const { reports, users, photos } = getOrCreateSheets_();
  formatReportsSheet_(reports);
  formatUsersSheet_(users);
  formatPhotosSheet_(photos);
}

function formatReportsSheet() {
  const { reports } = getOrCreateSheets_();
  formatReportsSheet_(reports);
}

function formatUsersSheet() {
  const { users } = getOrCreateSheets_();
  formatUsersSheet_(users);
}

function formatPhotosSheet() {
  const { photos } = getOrCreateSheets_();
  formatPhotosSheet_(photos);
}

function formatReportsSheet_(sheet) {
  if (!sheet) return;
  const numRows = sheet.getLastRow();
  const numCols = 16;
  if (numRows < 1) return;

  sheet.setFrozenRows(1);
  const headerLabels = [
    'ID LAPORAN', 'ID USER', 'USERNAME', 'NAMA PELAKSANA',
    'TIPE', 'PROGRAM', 'NAMA PROYEK / SEKOLAH', 'MINGGU KE',
    'WAKTU KIRIM', 'DATA DETAIL (JSON)', 'MAP FOTO DRIVE', 'LINK FOTO DRIVE',
    'FOLDER HARI', 'BACKUP PDF', 'BACKUP EXCEL', 'RINGKASAN'
  ];
  sheet.getRange(1, 1, 1, numCols).setValues([headerLabels]);
  const headerRange = sheet.getRange(1, 1, 1, numCols);
  headerRange.setBackground('#0B3C7D')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontSize(10)
    .setVerticalAlignment('middle')
    .setHorizontalAlignment('center');
  sheet.setRowHeight(1, 36);

  const colWidths = [150, 110, 110, 180, 110, 120, 240, 85, 160, 150, 130, 240, 150, 160, 160, 250];
  for (let c = 0; c < colWidths.length; c++) {
    sheet.setColumnWidth(c + 1, colWidths[c]);
  }

  if (numRows > 1) {
    const dataRange = sheet.getRange(2, 1, numRows - 1, numCols);
    dataRange.setVerticalAlignment('middle')
      .setFontSize(9.5)
      .setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);

    for (let r = 2; r <= numRows; r++) {
      sheet.setRowHeight(r, 28);
      const rowRange = sheet.getRange(r, 1, 1, numCols);
      rowRange.setBackground(r % 2 === 0 ? '#FFFFFF' : '#F8FAFC');
    }
    dataRange.setBorder(true, true, true, true, true, true, '#E2E8F0', SpreadsheetApp.BorderStyle.SOLID);
    sheet.getRange(2, 8, numRows - 1, 1).setHorizontalAlignment('center');
  }
}

function formatUsersSheet_(sheet) {
  if (!sheet) return;
  const numRows = sheet.getLastRow();
  const numCols = 9;
  if (numRows < 1) return;

  sheet.setFrozenRows(1);
  const headerLabels = [
    'ID USER', 'USERNAME', 'PASSWORD', 'NAMA LENGKAP',
    'ROLE / PERAN', 'PROGRAM AKSES', 'STATUS AKTIF', 'TIPE AVATAR', 'FOTO AVATAR'
  ];
  sheet.getRange(1, 1, 1, numCols).setValues([headerLabels]);
  const headerRange = sheet.getRange(1, 1, 1, numCols);
  headerRange.setBackground('#1B5E20')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontSize(10)
    .setVerticalAlignment('middle')
    .setHorizontalAlignment('center');
  sheet.setRowHeight(1, 36);

  const colWidths = [140, 120, 120, 190, 110, 200, 100, 100, 120];
  for (let c = 0; c < colWidths.length; c++) {
    sheet.setColumnWidth(c + 1, colWidths[c]);
  }

  if (numRows > 1) {
    const dataRange = sheet.getRange(2, 1, numRows - 1, numCols);
    dataRange.setVerticalAlignment('middle')
      .setFontSize(9.5)
      .setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);

    for (let r = 2; r <= numRows; r++) {
      sheet.setRowHeight(r, 28);
      const rowRange = sheet.getRange(r, 1, 1, numCols);
      rowRange.setBackground(r % 2 === 0 ? '#FFFFFF' : '#F9FBF9');
    }
    dataRange.setBorder(true, true, true, true, true, true, '#E2E8F0', SpreadsheetApp.BorderStyle.SOLID);
    sheet.getRange(2, 5, numRows - 1, 1).setHorizontalAlignment('center');
    sheet.getRange(2, 7, numRows - 1, 1).setHorizontalAlignment('center');
  }
}

function formatPhotosSheet_(sheet) {
  if (!sheet) return;
  const numRows = sheet.getLastRow();
  const numCols = 9;
  if (numRows < 1) return;

  sheet.setFrozenRows(1);
  const headerLabels = [
    'ID LAPORAN', 'PROGRAM', 'NAMA PROYEK / SEKOLAH', 'PENGIRIM',
    'SLOT FOTO', 'ID DRIVE', 'LINK GOOGLE DRIVE', 'PREVIEW FOTO', 'WAKTU UPDATE'
  ];
  sheet.getRange(1, 1, 1, numCols).setValues([headerLabels]);
  const headerRange = sheet.getRange(1, 1, 1, numCols);
  headerRange.setBackground('#7C2D12')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontSize(10)
    .setVerticalAlignment('middle')
    .setHorizontalAlignment('center');
  sheet.setRowHeight(1, 36);

  const colWidths = [150, 120, 220, 160, 140, 160, 220, 130, 160];
  for (let c = 0; c < colWidths.length; c++) {
    sheet.setColumnWidth(c + 1, colWidths[c]);
  }

  if (numRows > 1) {
    const dataRange = sheet.getRange(2, 1, numRows - 1, numCols);
    dataRange.setVerticalAlignment('middle')
      .setFontSize(9.5)
      .setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);

    for (let r = 2; r <= numRows; r++) {
      sheet.setRowHeight(r, 96);
      const rowRange = sheet.getRange(r, 1, 1, numCols);
      rowRange.setBackground(r % 2 === 0 ? '#FFFFFF' : '#FFFBF9');
    }
    dataRange.setBorder(true, true, true, true, true, true, '#E2E8F0', SpreadsheetApp.BorderStyle.SOLID);
    sheet.getRange(2, 8, numRows - 1, 1).setHorizontalAlignment('center');
  }
}

function getOrCreatePhotoFolder_() {
  const driveRoot = DriveApp.getRootFolder();
  const canonical = driveRoot.getFoldersByName(FOLDER_NAME);
  let destination = canonical.hasNext() ? canonical.next() : null;
  const legacyNames = ['LaporanHarian_CloudPhotos', 'cloudphotos'];
  if (!destination) {
    for (let i = 0; i < legacyNames.length && !destination; i++) {
      const legacy = driveRoot.getFoldersByName(legacyNames[i]);
      if (legacy.hasNext()) {
        destination = legacy.next();
        destination.setName(FOLDER_NAME);
      }
    }
  }
  if (!destination) destination = driveRoot.createFolder(FOLDER_NAME);

  const duplicateRoots = driveRoot.getFoldersByName(FOLDER_NAME);
  while (duplicateRoots.hasNext()) {
    const duplicate = duplicateRoots.next();
    if (duplicate.getId() !== destination.getId()) {
      mergeDriveFolderTree_(duplicate, destination);
    }
  }
  for (let i = 0; i < legacyNames.length; i++) {
    const legacyRoots = driveRoot.getFoldersByName(legacyNames[i]);
    while (legacyRoots.hasNext()) {
      mergeDriveFolderTree_(legacyRoots.next(), destination);
    }
  }
  return destination;
}

function mergeDriveFolderTree_(source, destination) {
  const files = source.getFiles();
  while (files.hasNext()) files.next().moveTo(destination);

  const folders = source.getFolders();
  while (folders.hasNext()) {
    const sourceChild = folders.next();
    const destinationChildren = destination.getFoldersByName(sourceChild.getName());
    const destinationChild = destinationChildren.hasNext()
      ? destinationChildren.next()
      : destination.createFolder(sourceChild.getName());
    while (destinationChildren.hasNext()) {
      mergeDriveFolderTree_(destinationChildren.next(), destinationChild);
    }
    mergeDriveFolderTree_(sourceChild, destinationChild);
  }
  source.setTrashed(true);
}

function getOrCreateDayFolder_(folderPath) {
  const parts = String(folderPath || '').split(/[\\\/]+/).map(function(p) { return p.trim(); }).filter(function(p) { return p.length > 0; });
  let current = getOrCreatePhotoFolder_();
  for (let i = 0; i < parts.length; i++) {
    const segName = parts[i];
    if (!segName || segName === FOLDER_NAME || segName === 'LaporanHarian_CloudPhotos' || segName.toLowerCase() === 'laporanharian') continue;
    const it = current.getFoldersByName(segName);
    if (it.hasNext()) {
      current = it.next();
      while (it.hasNext()) mergeDriveFolderTree_(it.next(), current);
    } else {
      current = current.createFolder(segName);
      try {
        current.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (_) {}
    }
  }
  return current;
}

function saveOrReplaceFile_(folder, filename, blob) {
  const existing = folder.getFilesByName(filename);
  if (existing.hasNext()) {
    const dot = filename.lastIndexOf('.');
    const stem = dot > 0 ? filename.substring(0, dot) : filename;
    const extension = dot > 0 ? filename.substring(dot) : '';
    let suffix = 2;
    let candidate = stem + ' (' + suffix + ')' + extension;
    while (folder.getFilesByName(candidate).hasNext()) {
      suffix++;
      candidate = stem + ' (' + suffix + ')' + extension;
    }
    blob.setName(candidate);
  }
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file;
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function readUsers_(sheet) {
  const rows = sheet.getDataRange().getValues();
  const list = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r[0]) continue;
    let programs = ['revitalisasi', 'rehabilitasi', 'custom'];
    try { programs = JSON.parse(r[5] || '[]'); } catch (_) {}
    list.push({
      rowIndex: i + 1,
      id: String(r[0]),
      username: String(r[1]),
      password: String(r[2]),
      displayName: String(r[3]),
      role: String(r[4] || 'user'),
      allowedPrograms: programs,
      active: r[6] !== false && String(r[6]).toLowerCase() !== 'false',
      avatarType: String(r[7] || 'male'),
      avatarBase64: String(r[8] || '')
    });
  }
  return list;
}

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'ping';
    const { ss, users, reports } = getOrCreateSheets_();

    if (action === 'ping') {
      return jsonOut_({ ok: true, sheetName: ss.getName(), spreadsheetId: ss.getId(), message: 'Terhubung ke master ' + ss.getName() });
    }

    if (action === 'formatSheets' || action === 'formatSpreadsheet') {
      const { reports, users, photos } = getOrCreateSheets_();
      formatReportsSheet_(reports);
      formatUsersSheet_(users);
      formatPhotosSheet_(photos);
      return jsonOut_({ ok: true, message: 'Seluruh tabel Google Spreadsheet (Reports, Users, Photos) berhasil dirapikan dan diformat!' });
    }

    if (action === 'mergeSpreadsheets' || action === 'syncSpreadsheets') {
      const target = (e && e.parameter && e.parameter.targetUrlOrId) || '';
      return jsonOut_(mergeAndSyncTwoSpreadsheets_(target));
    }

    if (action === 'organizeDriveFolders' || action === 'tidyUpDrive') {
      return jsonOut_(tidyUpAndOrganizeDriveFolders_());
    }

    if (action === 'listUsers') {
      return jsonOut_({ ok: true, users: readUsers_(users) });
    }

    if (action === 'listSubmissions') {
      const filterUser = (e.parameter.userId || '').trim();
      const rows = reports.getDataRange().getValues();
      const out = [];
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r[0]) continue;
        if (filterUser && String(r[1]) !== filterUser) continue;
        let payload = {};
        let photoMap = {};
        let dayFolderUrls = {};
        let reportFileUrls = {};
        let dayLabels = [];
        try { payload = JSON.parse(r[9] || '{}'); } catch (_) {}
        try { photoMap = JSON.parse(r[10] || '{}'); } catch (_) {}
        try { dayFolderUrls = JSON.parse(r[12] || '{}'); } catch (_) {}
        try { reportFileUrls = JSON.parse(r[13] || '{}'); } catch (_) {}
        try { dayLabels = JSON.parse(r[14] || '[]'); } catch (_) {}
        out.push({
          id: String(r[0]),
          userId: String(r[1]),
          username: String(r[2]),
          displayName: String(r[3]),
          programType: String(r[4]),
          programName: String(r[5]),
          title: String(r[6]),
          weekNumber: Number(r[7] || 1),
          updatedAt: String(r[8]),
          payloadJson: payload,
          photoDriveMap: photoMap,
          dayFolderUrls: dayFolderUrls,
          reportFileUrls: reportFileUrls,
          dayLabels: Array.isArray(dayLabels) ? dayLabels : [],
          summary: String(r[15] || '')
        });
      }
      return jsonOut_({ ok: true, submissions: out });
    }

    if (action === 'downloadPhoto') {
      const fileId = (e.parameter.fileId || '').trim();
      if (!fileId) return jsonOut_({ ok: false, error: 'fileId kosong' });
      const file = DriveApp.getFileById(fileId);
      const bytes = file.getBlob().getBytes();
      return jsonOut_({ ok: true, base64: Utilities.base64Encode(bytes) });
    }

    return jsonOut_({ ok: false, error: 'Action tidak dikenal: ' + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: 'Apps Script Error: ' + (err && err.message ? err.message : String(err)) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const action = body.action || '';
    const clientUuid = String(body.clientUuid || '').trim();
    const cache = CacheService.getScriptCache();
    const { users, reports, photos } = getOrCreateSheets_();

    if (action === 'formatSheets' || action === 'formatSpreadsheet') {
      formatReportsSheet_(reports);
      formatUsersSheet_(users);
      formatPhotosSheet_(photos);
      return jsonOut_({ ok: true, message: 'Seluruh tabel Google Spreadsheet (Reports, Users, Photos) berhasil dirapikan dan diformat!' });
    }

    if (action === 'mergeSpreadsheets' || action === 'syncSpreadsheets') {
      const target = body.targetUrlOrId || '';
      return jsonOut_(mergeAndSyncTwoSpreadsheets_(target));
    }

    if (action === 'organizeDriveFolders' || action === 'tidyUpDrive') {
      return jsonOut_(tidyUpAndOrganizeDriveFolders_());
    }

    if (action === 'login') {
      const uname = String(body.username || '').trim().toLowerCase();
      const pwd = String(body.password || '');
      const all = readUsers_(users);
      const found = all.find(u => u.username.toLowerCase() === uname && u.password === pwd && u.active);
      if (!found) return jsonOut_({ ok: false, error: 'Nama pengguna atau password salah / nonaktif' });
      return jsonOut_({ ok: true, user: found });
    }

    if (action === 'registerUser') {
      const u = body.user || {};
      const uname = String(u.username || '').trim();
      if (!uname) return jsonOut_({ ok: false, error: 'Username wajib diisi' });
      const all = readUsers_(users);
      const dup = all.find(x => x.username.toLowerCase() === uname.toLowerCase());
      if (dup) {
        return jsonOut_({ ok: false, error: 'Username "' + uname + '" sudah terdaftar. Gunakan username lain atau langsung masuk.' });
      }
      const isActive = u.active !== false;
      const newUser = {
        id: u.id || ('usr-' + new Date().getTime()),
        username: uname,
        password: String(u.password || ''),
        displayName: String(u.displayName || uname),
        role: 'user',
        allowedPrograms: u.allowedPrograms || ['revitalisasi', 'rehabilitasi', 'custom'],
        active: isActive,
        avatarType: u.avatarType || 'male',
        avatarBase64: u.avatarBase64 || ''
      };
      users.appendRow([
        newUser.id,
        newUser.username,
        newUser.password,
        newUser.displayName,
        newUser.role,
        JSON.stringify(newUser.allowedPrograms),
        isActive,
        newUser.avatarType,
        newUser.avatarBase64
      ]);
      return jsonOut_({ ok: true, user: newUser });
    }

    if (action === 'resetPassword') {
      const uname = String(body.username || '').trim().toLowerCase();
      const newPwd = String(body.newPassword || '');
      if (!uname || !newPwd) {
        return jsonOut_({ ok: false, error: 'Username dan kata sandi baru wajib diisi' });
      }
      const all = readUsers_(users);
      const existing = all.find(x => x.username.toLowerCase() === uname);
      if (!existing) {
        return jsonOut_({ ok: false, error: 'Username "' + uname + '" tidak ditemukan di Spreadsheet' });
      }
      users.getRange(existing.rowIndex, 3).setValue(newPwd);
      return jsonOut_({ ok: true, message: 'Kata sandi berhasil diperbarui' });
    }

    if (action === 'upsertUser') {
      const u = body.user || {};
      const all = readUsers_(users);
      const existing = all.find(x => x.id === u.id || x.username.toLowerCase() === String(u.username || '').toLowerCase());
      const rowValues = [
        u.id || ('usr-' + new Date().getTime()),
        u.username || '',
        u.password || '',
        u.displayName || u.username || '',
        u.role || 'user',
        JSON.stringify(u.allowedPrograms || ['revitalisasi', 'rehabilitasi', 'custom']),
        u.active !== false,
        u.avatarType || 'male',
        u.avatarBase64 || ''
      ];
      if (existing) {
        users.getRange(existing.rowIndex, 1, 1, rowValues.length).setValues([rowValues]);
      } else {
        users.appendRow(rowValues);
      }
      return jsonOut_({ ok: true });
    }

    if (action === 'deleteUser') {
      const targetId = String(body.userId || '');
      const all = readUsers_(users);
      const existing = all.find(x => x.id === targetId);
      if (existing) users.deleteRow(existing.rowIndex);
      return jsonOut_({ ok: true });
    }

    if (action === 'uploadPhoto') {
      if (clientUuid) {
        const cachedFileId = cache.get('photo_' + clientUuid);
        if (cachedFileId) {
          const folder = body.dayFolder ? getOrCreateDayFolder_(body.dayFolder) : getOrCreatePhotoFolder_();
          return jsonOut_({ ok: true, fileId: cachedFileId, folderUrl: folder.getUrl(), deduplicated: true });
        }
      }
      const folder = body.dayFolder ? getOrCreateDayFolder_(body.dayFolder) : getOrCreatePhotoFolder_();
      const filename = String(body.filename || ('foto_' + new Date().getTime() + '.jpg'));
      const bytes = Utilities.base64Decode(String(body.base64 || ''));
      const blob = Utilities.newBlob(bytes, body.mimeType || 'image/jpeg', filename);
      const file = saveOrReplaceFile_(folder, filename, blob);
      if (clientUuid) cache.put('photo_' + clientUuid, file.getId(), 21600);
      return jsonOut_({
        ok: true,
        fileId: file.getId(),
        fileUrl: file.getUrl(),
        folderUrl: folder.getUrl()
      });
    }

    if (action === 'uploadReportFile') {
      const folder = getOrCreateDayFolder_(body.dayFolder || 'Laporan_Umum');
      if (clientUuid) {
        const cachedId = cache.get('doc_' + clientUuid);
        if (cachedId) {
          return jsonOut_({
            ok: true,
            fileId: cachedId,
            fileUrl: 'https://drive.google.com/file/d/' + cachedId + '/view',
            folderId: folder.getId(),
            folderUrl: folder.getUrl(),
            deduplicated: true
          });
        }
      }
      const filename = String(body.filename || ('LAPORAN_' + new Date().getTime() + '.pdf'));
      const bytes = Utilities.base64Decode(String(body.base64 || ''));
      const blob = Utilities.newBlob(bytes, body.mimeType || 'application/octet-stream', filename);
      const file = saveOrReplaceFile_(folder, filename, blob);
      if (clientUuid) cache.put('doc_' + clientUuid, file.getId(), 21600);
      return jsonOut_({
        ok: true,
        fileId: file.getId(),
        fileUrl: file.getUrl(),
        folderId: folder.getId(),
        folderUrl: folder.getUrl()
      });
    }

    if (action === 'pushSubmission') {
      if (clientUuid && cache.get('sub_' + clientUuid)) {
        return jsonOut_({ ok: true, deduplicated: true });
      }
      const s = body.submission || {};
      const photoMap = s.photoDriveMap || {};
      const dayFolderUrls = s.dayFolderUrls || {};
      const reportFileUrls = s.reportFileUrls || {};
      const dayLabels = Array.isArray(s.dayLabels) ? s.dayLabels : [];
      const summary = String(s.summary || '');
      const photoLinks = Object.keys(photoMap).map(k => k + ': https://drive.google.com/uc?export=view&id=' + photoMap[k]).join('\n');

      const rows = reports.getDataRange().getValues();
      let rowIndex = -1;
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]) === String(s.id)) {
          rowIndex = i + 1;
          break;
        }
      }
      const pCopy = Object.assign({}, s.payloadJson || {});
      delete pCopy.photoThumbnails;
      let payloadStr = JSON.stringify(pCopy);
      if (payloadStr.length > 48000) {
        payloadStr = payloadStr.substring(0, 48000);
      }

      const rowValues = [
        s.id || '',
        s.userId || '',
        s.username || '',
        s.displayName || '',
        s.programType || 'revitalisasi',
        s.programName || '',
        s.title || '',
        Number(s.weekNumber || 1),
        s.updatedAt || new Date().toISOString(),
        payloadStr,
        JSON.stringify(photoMap),
        photoLinks,
        JSON.stringify(dayFolderUrls),
        JSON.stringify(reportFileUrls),
        JSON.stringify(dayLabels),
        summary
      ];
      // Keamanan absolut: pastikan tidak ada sel manapun yang melebihi 48.000 karakter
      for (let c = 0; c < rowValues.length; c++) {
        if (typeof rowValues[c] === 'string' && rowValues[c].length > 48000) {
          rowValues[c] = rowValues[c].substring(0, 48000);
        }
      }
      if (rowIndex > 0) {
        reports.getRange(rowIndex, 1, 1, rowValues.length).setValues([rowValues]);
      } else {
        reports.appendRow(rowValues);
      }

      // Sinkronkan juga tiap foto ke tab Photos Spreadsheet dengan preview =IMAGE(...)
      const pRows = photos.getDataRange().getValues();
      Object.keys(photoMap).forEach(function(slotFile) {
        const fileId = String(photoMap[slotFile] || '');
        if (!fileId) return;
        const directUrl = 'https://drive.google.com/uc?export=view&id=' + fileId;
        const imgFormula = '=IMAGE("' + directUrl + '")';
        let pRowIdx = -1;
        for (let i = 1; i < pRows.length; i++) {
          if (String(pRows[i][0]) === String(s.id) && String(pRows[i][4]) === String(slotFile)) {
            pRowIdx = i + 1;
            break;
          }
        }
        const vals = [
          s.id || '',
          s.programName || '',
          s.title || '',
          s.displayName || '',
          slotFile,
          fileId,
          directUrl,
          imgFormula,
          s.updatedAt || new Date().toISOString()
        ];
        if (pRowIdx > 0) {
          photos.getRange(pRowIdx, 1, 1, vals.length).setValues([vals]);
          photos.setRowHeight(pRowIdx, 96);
        } else {
          photos.appendRow(vals);
          photos.setRowHeight(photos.getLastRow(), 96);
        }
      });

      try { formatReportsSheet_(reports); } catch (_) {}

      if (clientUuid) cache.put('sub_' + clientUuid, '1', 21600);
      return jsonOut_({ ok: true });
    }

    if (action === 'deleteSubmission') {
      const submissionId = String(body.submissionId || '');
      if (!submissionId) {
        return jsonOut_({ ok: false, error: 'submissionId wajib diisi' });
      }
      const rRows = reports.getDataRange().getValues();
      for (let i = rRows.length - 1; i >= 1; i--) {
        if (String(rRows[i][0]) === submissionId) {
          reports.deleteRow(i + 1);
        }
      }
      const pRows = photos.getDataRange().getValues();
      for (let j = pRows.length - 1; j >= 1; j--) {
        if (String(pRows[j][0]) === submissionId) {
          photos.deleteRow(j + 1);
        }
      }
      return jsonOut_({ ok: true, message: 'Laporan berhasil dihapus dari Spreadsheet' });
    }

    return jsonOut_({ ok: false, error: 'Action POST tidak dikenal: ' + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: 'Apps Script Error: ' + (err && err.message ? err.message : String(err)) });
  } finally {
    lock.releaseLock();
  }
}

''';
