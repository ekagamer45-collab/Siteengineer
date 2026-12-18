import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:image/image.dart' as img;
import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';
import 'crop_screen.dart' show PhotoCropDialog;
import 'models.dart';
import 'store.dart' show CropRect, Store, saveFileToDeviceGallery;

/// Mengubah gambar foto galeri menjadi thumbnail persegi hingga 360x360 JPEG base64
/// yang tetap tajam namun aman di bawah batas sel Google Sheets (50.000 karakter).
String encodeAvatarThumbnail(Uint8List raw, {CropRect? crop}) {
  final decoded = img.decodeImage(raw);
  if (decoded == null) return '';
  final baked = img.bakeOrientation(decoded);
  final minSide = baked.width < baked.height ? baked.width : baked.height;
  final cx = crop != null && !crop.isFit
      ? (crop.left * baked.width).round().clamp(0, baked.width - 1)
      : (baked.width - minSide) ~/ 2;
  final cy = crop != null && !crop.isFit
      ? (crop.top * baked.height).round().clamp(0, baked.height - 1)
      : (baked.height - minSide) ~/ 2;
  final width = crop != null && !crop.isFit
      ? (crop.width * baked.width).round().clamp(1, baked.width - cx)
      : minSide;
  final height = crop != null && !crop.isFit
      ? (crop.height * baked.height).round().clamp(1, baked.height - cy)
      : minSide;
  final square = img.copyCrop(
    baked,
    x: cx,
    y: cy,
    width: width,
    height: height,
  );
  // Batasi maksimal 360x360 dan pastikan panjang base64 <= 36.000 karakter
  // agar tetap tajam namun selalu aman di bawah batas 50.000 karakter Google Sheets.
  final startSide = square.width > square.height ? square.width : square.height;
  final candidateSides = <int>[
    if (startSide <= 360) startSide,
    for (final s in const [360, 280, 220, 160, 120, 96])
      if (s < startSide || s <= 360) s,
  ];
  var encoded = '';
  for (final side in candidateSides) {
    final thumb = (square.width > side || square.height > side)
        ? img.copyResize(square, width: side, height: side)
        : square;
    for (final quality in const [86, 74, 62, 48]) {
      encoded = base64Encode(img.encodeJpg(thumb, quality: quality));
      if (encoded.length <= 36000) return encoded;
    }
  }
  return encoded;
}

/// Menampilkan foto profil detail dalam layar penuh dengan kontrol InteractiveViewer
/// yang mendukung pinch-to-zoom (zoom jauh/dekat) untuk semua role.
Future<void> showAvatarZoomDialog(
  BuildContext context, {
  required AppUser? user,
  String? title,
}) {
  final type = user?.avatarType ?? 'male';
  final b64 = user?.avatarBase64 ?? '';
  final displayName = (user?.displayName.isNotEmpty ?? false)
      ? user!.displayName
      : (user?.username ?? 'Pengguna');
  final role = user?.role ?? 'user';
  final roleLabel = role == 'superadmin'
      ? 'Super Administrator'
      : (role == 'admin' ? 'Administrator' : 'Pelaksana Lapangan');

  Widget contentWidget;
  if (type == 'custom' && b64.isNotEmpty) {
    try {
      final bytes = base64Decode(b64);
      contentWidget = Image.memory(
        bytes,
        fit: BoxFit.contain,
        filterQuality: FilterQuality.high,
      );
    } catch (_) {
      contentWidget = UserAvatar(user: user, radius: 120);
    }
  } else {
    contentWidget = SizedBox(
      width: 280,
      height: 280,
      child: ClipOval(
        child: CustomPaint(
          painter: _VectorAvatarPainter(isFemale: type == 'female'),
        ),
      ),
    );
  }

  return showDialog<void>(
    context: context,
    builder: (ctx) => Dialog.fullscreen(
      backgroundColor: Colors.black,
      child: SafeArea(
        child: Stack(
          children: [
            Center(
              child: InteractiveViewer(
                minScale: 0.5,
                maxScale: 6.0,
                clipBehavior: Clip.none,
                child: Hero(
                  tag: 'avatar_zoom_${user?.id ?? "preview"}',
                  child: contentWidget,
                ),
              ),
            ),
            Positioned(
              top: 12,
              left: 16,
              right: 64,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title ?? displayName,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                      shadows: [Shadow(blurRadius: 6, color: Colors.black)],
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  Text(
                    roleLabel,
                    style: TextStyle(
                      color: Colors.white.withValues(alpha: 0.8),
                      fontSize: 12,
                      shadows: const [Shadow(blurRadius: 6, color: Colors.black)],
                    ),
                  ),
                  const SizedBox(height: 6),
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: Colors.black54,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.pinch_rounded,
                            size: 13, color: Colors.white70),
                        SizedBox(width: 4),
                        Flexible(
                          child: Text(
                            'Cubit layar untuk zoom jauh / dekat',
                            style: TextStyle(color: Colors.white70, fontSize: 11),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Positioned(
              top: 12,
              right: 12,
              child: IconButton.filledTonal(
                style: IconButton.styleFrom(
                  backgroundColor: Colors.white24,
                  foregroundColor: Colors.white,
                ),
                onPressed: () => Navigator.pop(ctx),
                icon: const Icon(Icons.close_rounded),
                tooltip: 'Tutup',
              ),
            ),
            Positioned(
              bottom: 20,
              left: 20,
              right: 20,
              child: Center(
                child: FilledButton.icon(
                  style: FilledButton.styleFrom(
                    backgroundColor: const Color(0xFF0B3C7D),
                    foregroundColor: Colors.white,
                    padding:
                        const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(30),
                    ),
                  ),
                  onPressed: () => downloadUserAvatarHd(context, user),
                  icon: const Icon(Icons.download_rounded, size: 18),
                  label: const Text('Unduh Foto Profil HD',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                ),
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

/// Mengunduh foto profil ke galeri ponsel dalam resolusi HD jernih
Future<void> downloadUserAvatarHd(BuildContext context, AppUser? user) async {
  try {
    Uint8List? bytes;
    final type = user?.avatarType ?? 'male';
    final b64 = user?.avatarBase64 ?? '';
    if (type == 'custom' && b64.isNotEmpty) {
      bytes = base64Decode(b64);
    } else {
      final recorder = ui.PictureRecorder();
      final canvas = Canvas(recorder, const Rect.fromLTWH(0, 0, 720, 720));
      final painter = _VectorAvatarPainter(isFemale: type == 'female');
      painter.paint(canvas, const Size(720, 720));
      final picture = recorder.endRecording();
      final imgObj = await picture.toImage(720, 720);
      final byteData = await imgObj.toByteData(format: ui.ImageByteFormat.png);
      if (byteData != null) bytes = byteData.buffer.asUint8List();
    }
    if (bytes == null || bytes.isEmpty) throw 'Foto tidak dapat diekstraksi.';
    final tempDir = await getTemporaryDirectory();
    final uname = user?.username.trim().isNotEmpty == true ? user!.username.trim() : 'user';
    final tempFile = File('${tempDir.path}/avatar_${uname}_${DateTime.now().millisecondsSinceEpoch}.jpg');
    await tempFile.writeAsBytes(bytes);
    final saved = await saveFileToDeviceGallery(tempFile, customName: 'Foto_Profil_$uname.jpg');
    if (!context.mounted) return;
    if (saved) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Foto profil HD berhasil diunduh & tersimpan di Galeri HP!'),
          backgroundColor: Colors.green,
          duration: Duration(seconds: 3),
        ),
      );
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Foto profil tersimpan di file perangkat: ${tempFile.path}'),
          backgroundColor: Colors.blueGrey,
        ),
      );
    }
  } catch (e) {
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Gagal mengunduh foto profil: $e'),
          backgroundColor: Colors.red,
        ),
      );
    }
  }
}

/// Widget avatar pengguna seragam:
/// - `'male'`: Avatar vektor laki-laki (cowok)
/// - `'female'`: Avatar vektor perempuan (cewek)
/// - `'custom'`: Foto galeri hasil upload Admin
class UserAvatar extends StatelessWidget {
  const UserAvatar({
    super.key,
    required this.user,
    this.radius = 22,
    this.enableZoomOnTap = false,
  });

  final AppUser? user;
  final double radius;
  final bool enableZoomOnTap;

  @override
  Widget build(BuildContext context) {
    final type = user?.avatarType ?? 'male';
    final b64 = user?.avatarBase64 ?? '';

    Widget avatarCore;
    if (type == 'custom' && b64.isNotEmpty) {
      try {
        final bytes = base64Decode(b64);
        avatarCore = CircleAvatar(
          radius: radius,
          backgroundImage: MemoryImage(bytes),
          backgroundColor: Colors.blue.shade100,
        );
      } catch (_) {
        avatarCore = SizedBox(
          width: radius * 2,
          height: radius * 2,
          child: ClipOval(
            child: CustomPaint(
              painter: _VectorAvatarPainter(isFemale: type == 'female'),
            ),
          ),
        );
      }
    } else {
      avatarCore = SizedBox(
        width: radius * 2,
        height: radius * 2,
        child: ClipOval(
          child: CustomPaint(
            painter: _VectorAvatarPainter(isFemale: type == 'female'),
          ),
        ),
      );
    }

    if (!enableZoomOnTap) return avatarCore;

    return InkWell(
      borderRadius: BorderRadius.circular(radius),
      onTap: () => showAvatarZoomDialog(context, user: user),
      child: avatarCore,
    );
  }
}

class _VectorAvatarPainter extends CustomPainter {
  const _VectorAvatarPainter({required this.isFemale});
  final bool isFemale;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;

    // Latar lingkaran pastel modern
    final bgPaint = Paint()
      ..color = isFemale ? const Color(0xFFFCE4EC) : const Color(0xFFE3F2FD);
    canvas.drawRect(Rect.fromLTWH(0, 0, w, h), bgPaint);

    final skinPaint = Paint()..color = const Color(0xFFF6C7A6);
    final hairPaint = Paint()
      ..color = isFemale ? const Color(0xFF3E2723) : const Color(0xFF212121);
    final shirtPaint = Paint()
      ..color = isFemale ? const Color(0xFFC2185B) : const Color(0xFF0D47A1);

    // Rambut belakang cewek
    if (isFemale) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTWH(w * 0.24, h * 0.14, w * 0.52, h * 0.52),
          Radius.circular(w * 0.26),
        ),
        hairPaint,
      );
    }

    // Bahu / baju
    canvas.drawOval(
      Rect.fromCenter(
        center: Offset(w * 0.5, h * 0.96),
        width: w * 0.78,
        height: h * 0.48,
      ),
      shirtPaint,
    );

    // Kerah putih kecil
    final collarPaint = Paint()..color = Colors.white;
    final collarPath = Path()
      ..moveTo(w * 0.39, h * 0.72)
      ..lineTo(w * 0.50, h * 0.83)
      ..lineTo(w * 0.61, h * 0.72)
      ..close();
    canvas.drawPath(collarPath, collarPaint);

    // Leher
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromCenter(
          center: Offset(w * 0.5, h * 0.68),
          width: w * 0.16,
          height: h * 0.14,
        ),
        Radius.circular(w * 0.04),
      ),
      skinPaint,
    );

    // Kepala
    canvas.drawOval(
      Rect.fromCenter(
        center: Offset(w * 0.5, h * 0.44),
        width: w * 0.40,
        height: h * 0.43,
      ),
      skinPaint,
    );

    // Rambut depan (cowok pendek rapi / cewek poni belah)
    if (isFemale) {
      final frontHair = Path()
        ..moveTo(w * 0.28, h * 0.42)
        ..quadraticBezierTo(w * 0.34, h * 0.20, w * 0.50, h * 0.20)
        ..quadraticBezierTo(w * 0.66, h * 0.20, w * 0.72, h * 0.42)
        ..quadraticBezierTo(w * 0.60, h * 0.30, w * 0.50, h * 0.34)
        ..quadraticBezierTo(w * 0.40, h * 0.30, w * 0.28, h * 0.42)
        ..close();
      canvas.drawPath(frontHair, hairPaint);
    } else {
      final maleHair = Path()
        ..moveTo(w * 0.30, h * 0.38)
        ..quadraticBezierTo(w * 0.31, h * 0.17, w * 0.50, h * 0.17)
        ..quadraticBezierTo(w * 0.70, h * 0.17, w * 0.70, h * 0.38)
        ..quadraticBezierTo(w * 0.60, h * 0.28, w * 0.45, h * 0.31)
        ..quadraticBezierTo(w * 0.35, h * 0.31, w * 0.30, h * 0.38)
        ..close();
      canvas.drawPath(maleHair, hairPaint);
    }

    // Mata & senyum ramah
    final eyePaint = Paint()..color = const Color(0xFF263238);
    canvas.drawCircle(Offset(w * 0.42, h * 0.44), w * 0.024, eyePaint);
    canvas.drawCircle(Offset(w * 0.58, h * 0.44), w * 0.024, eyePaint);

    final smilePaint = Paint()
      ..color = const Color(0xFFBF5B4B)
      ..style = PaintingStyle.stroke
      ..strokeWidth = (w * 0.026).clamp(1.2, 2.5)
      ..strokeCap = StrokeCap.round;
    final smilePath = Path()
      ..moveTo(w * 0.43, h * 0.52)
      ..quadraticBezierTo(w * 0.50, h * 0.57, w * 0.57, h * 0.52);
    canvas.drawPath(smilePath, smilePaint);
  }

  @override
  bool shouldRepaint(covariant _VectorAvatarPainter oldDelegate) =>
      oldDelegate.isFemale != isFemale;
}

/// Dialog biodata profil lengkap saat foto profil User atau Admin diketuk.
Future<void> showUserProfileBiodataDialog(
  BuildContext context,
  AppUser? user, {
  bool isCloudConnected = false,
  String? extraInfo,
  Store? store,
}) {
  final isAdmin = user?.isAdmin == true;
  final displayName =
      user?.displayName ?? (isAdmin ? 'Administrator' : 'Pelaksana Lapangan');
  final username = user?.username ?? (isAdmin ? 'admin' : 'user');
  final roleLabel =
      isAdmin ? 'Administrator / Pengawas Pusat' : 'Pelaksana Lapangan';
  final active = user?.active ?? true;
  final allowed =
      user?.allowedPrograms ?? const ['revitalisasi', 'rehabilitasi', 'custom'];

  return showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      titlePadding: const EdgeInsets.fromLTRB(20, 20, 20, 8),
      contentPadding: const EdgeInsets.fromLTRB(20, 4, 20, 12),
      title: Column(
        children: [
          InkWell(
            onTap: () => showAvatarZoomDialog(context, user: user),
            borderRadius: BorderRadius.circular(44),
            child: Stack(
              clipBehavior: Clip.none,
              children: [
                Container(
                  padding: const EdgeInsets.all(3),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: isAdmin
                          ? const Color(0xFF0B3C7D)
                          : const Color(0xFF1565C0),
                      width: 2.5,
                    ),
                  ),
                  child: UserAvatar(user: user, radius: 40),
                ),
                Positioned(
                  bottom: 0,
                  right: 0,
                  child: CircleAvatar(
                    radius: 12,
                    backgroundColor: const Color(0xFF0B3C7D),
                    child: const Icon(Icons.zoom_in_rounded,
                        size: 14, color: Colors.white),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 6),
          InkWell(
            onTap: () => showAvatarZoomDialog(context, user: user),
            borderRadius: BorderRadius.circular(12),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
              decoration: BoxDecoration(
                color: Colors.blue.shade50,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.blue.shade200),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.zoom_in_rounded,
                      size: 14, color: Colors.blue.shade900),
                  const SizedBox(width: 4),
                  Flexible(
                    child: Text(
                      'Klik Foto untuk Zoom Detail',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: Colors.blue.shade900,
                      ),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 4,
            alignment: WrapAlignment.center,
            children: [
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  visualDensity: VisualDensity.compact,
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  side: BorderSide(color: Colors.blue.shade700),
                ),
                onPressed: () => downloadUserAvatarHd(context, user),
                icon: const Icon(Icons.download_rounded, size: 14),
                label: const Text('Unduh Foto (HD)',
                    style: TextStyle(fontSize: 11)),
              ),
              if (store != null &&
                  (store.currentUser?.id == user?.id ||
                      (store.currentUser?.isAdminOrSuper ?? false)))
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    visualDensity: VisualDensity.compact,
                    padding:
                        const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                    side: BorderSide(color: Colors.teal.shade700),
                  ),
                  onPressed: () async {
                    final picker = ImagePicker();
                    final picked = await picker.pickImage(
                      source: ImageSource.gallery,
                      maxWidth: 2400,
                      maxHeight: 2400,
                      imageQuality: 95,
                    );
                    if (picked == null || !context.mounted) return;
                    final rawBytes = await picked.readAsBytes();
                    if (!context.mounted) return;
                    final crop = await PhotoCropDialog.show(
                      context,
                      rawBytes: rawBytes,
                      aspect: 1.0,
                      title: 'Pangkas Foto Profil (HD)',
                    );
                    if (crop == null || !context.mounted) return;
                    final b64 = encodeAvatarThumbnail(rawBytes, crop: crop);
                    if (b64.isNotEmpty && user != null) {
                      await store.updateUserAvatar(user, b64);
                      if (context.mounted) {
                        Navigator.pop(ctx);
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                            content: Text(
                                'Foto profil HD berhasil diperbarui & tersinkron!'),
                            backgroundColor: Colors.green,
                          ),
                        );
                      }
                    }
                  },
                  icon: const Icon(Icons.add_a_photo_outlined, size: 14),
                  label: const Text('Ganti Foto Profil (HD)',
                      style: TextStyle(fontSize: 11)),
                ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            displayName,
            textAlign: TextAlign.center,
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 17),
          ),
          const SizedBox(height: 2),
          Text(
            '@$username',
            style: TextStyle(fontSize: 12.5, color: Colors.grey.shade600),
          ),
        ],
      ),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Divider(),
          _biodataRow(Icons.badge_outlined, 'Peran Akun', roleLabel),
          _biodataRow(
            Icons.verified_user_outlined,
            'Status Akun',
            active ? 'Aktif' : 'Nonaktif',
            valueColor: active ? Colors.green.shade700 : Colors.red.shade700,
          ),
          _biodataRow(
            Icons.cloud_done_outlined,
            'Koneksi Cloud',
            isCloudConnected
                ? 'Terhubung Google Spreadsheet (Gratis)'
                : 'Mode Offline Lokal',
            valueColor:
                isCloudConnected ? Colors.blue.shade800 : Colors.orange.shade800,
          ),
          if (extraInfo != null && extraInfo.trim().isNotEmpty)
            _biodataRow(Icons.info_outline, 'Keterangan', extraInfo.trim()),
          const SizedBox(height: 8),
          const Text(
            'Akses Menu Laporan:',
            style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 6),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final p in allowed)
                Chip(
                  visualDensity: VisualDensity.compact,
                  avatar: Icon(
                    p == 'revitalisasi'
                        ? Icons.school_rounded
                        : p == 'rehabilitasi'
                            ? Icons.apartment_rounded
                            : Icons.table_chart_rounded,
                    size: 15,
                  ),
                  label: Text(
                    p[0].toUpperCase() + p.substring(1),
                    style: const TextStyle(fontSize: 11.5),
                  ),
                ),
            ],
          ),
        ],
      ),
      actions: [
        FilledButton(
          onPressed: () => Navigator.pop(ctx),
          child: const Text('Tutup'),
        ),
      ],
    ),
  );
}

Widget _biodataRow(
  IconData icon,
  String label,
  String value, {
  Color? valueColor,
}) {
  return Padding(
    padding: const EdgeInsets.symmetric(vertical: 4),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 17, color: const Color(0xFF0B3C7D)),
        const SizedBox(width: 8),
        SizedBox(
          width: 92,
          child: Text(
            label,
            style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
          ),
        ),
        Expanded(
          child: Text(
            value,
            style: TextStyle(
              fontSize: 12.2,
              fontWeight: FontWeight.w600,
              color: valueColor ?? Colors.black87,
            ),
          ),
        ),
      ],
    ),
  );
}
