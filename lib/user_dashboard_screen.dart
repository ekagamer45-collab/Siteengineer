import 'dart:convert';
import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'avatar_widget.dart';
import 'custom_report_screen.dart';
import 'custom_xlsx_importer.dart';
import 'daily_doc_screen.dart';
import 'export_ui.dart';
import 'models.dart';
import 'notification_service.dart';
import 'period_switcher_bar.dart';
import 'progress_050100_screen.dart';
import 'prototype_send_screen.dart';
import 'rehab_screens.dart';
import 'send_report_ui.dart';
import 'store.dart';
import 'submission_photo_gallery.dart';

/// Dashboard User bergaya BCA Mobile (m-BCA) dengan 3 pilihan utama:
/// 1. Revitalisasi (Laporan SDN / P2SP)
/// 2. Rehabilitasi (Pemeliharaan Gedung & Kurva S)
/// 3. Custom Program (Menu yang dapat ditambah & diatur oleh user)
class UserDashboardScreen extends StatefulWidget {
  const UserDashboardScreen({
    super.key,
    required this.store,
    required this.onOpenRevitalisasi,
    required this.onLogout,
  });

  final Store store;
  final Future<void> Function() onOpenRevitalisasi;
  final VoidCallback onLogout;

  @override
  State<UserDashboardScreen> createState() => _UserDashboardScreenState();
}

class _UserDashboardScreenState extends State<UserDashboardScreen> {
  bool _busyCloud = false;
  String _cloudMsg = '';

  Store get s => widget.store;

  void _onStoreChanged() {
    if (mounted) setState(() {});
  }

  @override
  void initState() {
    super.initState();
    s.addListener(_onStoreChanged);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (s.sheetsService.isValidUrl(s.appsScriptUrl) &&
          s.pendingSyncQueue.isNotEmpty &&
          !_busyCloud) {
        _flushOfflineQueue(silentIfEmpty: true);
      }

      // Tampilkan notifikasi heads-up pengingat otomatis di luar aplikasi jika tugas hari ini belum dikirim
      final now = DateTime.now();
      final isRevitSent = s.cloudSubmissions.any((sub) =>
          sub.programType == 'revitalisasi' &&
          sub.userId == s.currentUser?.id &&
          sub.updatedAt.day == now.day &&
          sub.updatedAt.month == now.month);
      final isRehabSent = s.cloudSubmissions.any((sub) =>
          sub.programType == 'rehabilitasi' &&
          sub.userId == s.currentUser?.id &&
          sub.updatedAt.day == now.day &&
          sub.updatedAt.month == now.month);
      if (!isRevitSent || !isRehabSent) {
        final missing = [
          if (!isRevitSent) 'Revitalisasi',
          if (!isRehabSent) 'Rehabilitasi',
        ].join(' & ');
        NotificationService.instance.showDailyReminderNotification(
          dayName: hariNama[(now.weekday - 1).clamp(0, 6)],
          dateStr: '${now.day}/${now.month}/${now.year}',
          missingPrograms: missing,
        );
      }
    });
  }

  @override
  void dispose() {
    s.removeListener(_onStoreChanged);
    super.dispose();
  }

  bool _isAllowed(String key) {
    final u = s.currentUser;
    if (u == null) return true;
    if (u.role == 'admin' || u.role == 'superadmin') return true;
    if (u.allowedPrograms.isEmpty) return true;
    if (u.allowedPrograms.contains(key)) return true;
    if ((key == 'dok_harian' || key == '0_50_100') &&
        (u.allowedPrograms.contains('rehabilitasi') ||
            u.allowedPrograms.contains('all'))) {
      return true;
    }
    return false;
  }

  Future<void> _syncProgram(
    String programType, {
    String? customId,
    int? dayIndex,
  }) async {
    await showSendReportToAdminDialog(
      context,
      store: s,
      programType: programType,
      customProgramId: customId,
      initialDayIndex: dayIndex,
    );
    if (mounted) setState(() {});
  }

  Future<void> _flushOfflineQueue({bool silentIfEmpty = false}) async {
    setState(() {
      _busyCloud = true;
      _cloudMsg = 'Mengirim antrean sinkronisasi offline...';
    });
    final res = await s.flushPendingSyncQueue(
      onProgress: (m) {
        if (mounted) setState(() => _cloudMsg = m);
      },
    );
    if (!mounted) return;
    setState(() {
      _busyCloud = false;
      _cloudMsg = '';
    });
    if (!silentIfEmpty || res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(res.message),
          backgroundColor: res.ok ? Colors.green.shade700 : Colors.orange.shade800,
        ),
      );
    }
  }

  String _formatSlotCaption(String key) {
    final clean = key
        .replaceAll('.jpg', '')
        .replaceAll('.jpeg', '')
        .replaceAll('.png', '');
    if (clean.startsWith('daily_p')) {
      final m = RegExp(r'daily_p(\d+)_s(\d+)').firstMatch(clean);
      if (m != null) {
        return 'Hal ${m.group(1)} • Foto ${m.group(2)}';
      }
      return clean;
    }
    if (clean.startsWith('p050100_') || clean.startsWith('dok_050100_')) {
      final m = RegExp(r'p050100_p(\d+)_t(\d+)_c(\d+)').firstMatch(clean);
      if (m != null) {
        final col = m.group(3);
        final colName = col == '1' ? '0%' : (col == '2' ? '50%' : '100%');
        return 'Titik ${m.group(2)} ($colName)';
      }
      return clean;
    }
    if (clean.startsWith('rehab_')) {
      if (clean.contains('progres_') || clean.contains('pct_')) {
        final parts = clean.split('_');
        return 'Progres ${parts.last}';
      }
      final hm = RegExp(r'^rehab_h([1-7])_(\d+)', caseSensitive: false)
          .firstMatch(clean);
      if (hm != null) {
        final dIdx = (int.tryParse(hm.group(1) ?? '1') ?? 1) - 1;
        return '${hariNama[dIdx.clamp(0, 6)]} • Foto ${hm.group(2)}';
      }
      final m = RegExp(r'rehab_d(\d+)_s(\d+)').firstMatch(clean);
      if (m != null) {
        const days = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
        final dIdx = int.tryParse(m.group(1) ?? '0') ?? 0;
        final dayName =
            dIdx >= 0 && dIdx < days.length ? days[dIdx] : 'H-${dIdx + 1}';
        return '$dayName • Foto ${(int.tryParse(m.group(2) ?? '0') ?? 0) + 1}';
      }
    }
    final revitM =
        RegExp(r'^h([1-7])_(\d+)$', caseSensitive: false).firstMatch(clean);
    if (revitM != null) {
      final dIdx = (int.tryParse(revitM.group(1) ?? '1') ?? 1) - 1;
      return '${hariNama[dIdx.clamp(0, 6)]} • Slot ${revitM.group(2)}';
    }
    if (clean.contains('d') && clean.contains('s')) {
      final m = RegExp(r'd(\d+)_s(\d+)').firstMatch(clean);
      if (m != null) {
        const days = [
          'Senin',
          'Selasa',
          'Rabu',
          'Kamis',
          'Jumat',
          'Sabtu',
          'Minggu'
        ];
        final dIdx = int.tryParse(m.group(1) ?? '0') ?? 0;
        final dayName =
            dIdx >= 0 && dIdx < days.length ? days[dIdx] : 'Hari ${dIdx + 1}';
        return '$dayName • Slot ${(int.tryParse(m.group(2) ?? '0') ?? 0) + 1}';
      }
    }
    return clean;
  }

  void _previewImageDialog(Uint8List bytes, String title) {
    showDialog<void>(
      context: context,
      builder: (ctx) => Dialog(
        backgroundColor: Colors.transparent,
        insetPadding: const EdgeInsets.all(12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              decoration: const BoxDecoration(
                color: Colors.black87,
                borderRadius: BorderRadius.vertical(top: Radius.circular(12)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      title,
                      style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                          fontSize: 13),
                    ),
                  ),
                  InkWell(
                    onTap: () => Navigator.pop(ctx),
                    child: const Icon(Icons.close, color: Colors.white, size: 20),
                  ),
                ],
              ),
            ),
            ClipRRect(
              borderRadius:
                  const BorderRadius.vertical(bottom: Radius.circular(12)),
              child: Image.memory(
                bytes,
                fit: BoxFit.contain,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildDeviceOriginBadge(
    String label, {
    required bool isCurrent,
    required bool isUnknown,
    String? extraTag,
  }) {
    final bg = isUnknown
        ? Colors.grey.shade200
        : (isCurrent ? Colors.green.shade50 : Colors.orange.shade50);
    final border = isUnknown
        ? Colors.grey.shade400
        : (isCurrent ? Colors.green.shade300 : Colors.orange.shade300);
    final fg = isUnknown
        ? Colors.grey.shade800
        : (isCurrent ? Colors.green.shade900 : Colors.deepOrange.shade900);
    final icon = isUnknown
        ? Icons.phone_android_outlined
        : (isCurrent ? Icons.smartphone_rounded : Icons.devices_other_rounded);
    return Wrap(
      spacing: 6,
      runSpacing: 4,
      children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          decoration: BoxDecoration(
            color: bg,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(color: border),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 12, color: fg),
              const SizedBox(width: 4),
              Flexible(
                child: Text(
                  label,
                  style: TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w700,
                    color: fg,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
        ),
        if (extraTag != null && extraTag.trim().isNotEmpty)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
            decoration: BoxDecoration(
              color: Colors.blue.shade50,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: Colors.blue.shade200),
            ),
            child: Text(
              extraTag.trim(),
              style: TextStyle(
                fontSize: 10,
                fontWeight: FontWeight.w600,
                color: Colors.blue.shade900,
              ),
            ),
          ),
      ],
    );
  }

  Future<void> _openRestoreSheet() async {
    setState(() {
      _busyCloud = true;
      _cloudMsg =
          'Mengambil daftar perangkat, cadangan Cloud, & snapshot lokal...';
    });
    final user = s.currentUser;
    final parallel = await Future.wait<dynamic>([
      s.fetchCloudSubmissions(),
      if (user != null)
        s.fetchCloudDeviceBackups(user)
      else
        Future.value(<({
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
        })>[]),
    ]);
    final res = parallel[0];
    final deviceBackups = parallel[1] as List<({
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
    })>;
    final localBackups = s.listRecoverableLocalSnapshots();
    if (!mounted) return;
    setState(() {
      _busyCloud = false;
      _cloudMsg = '';
    });

    final rawList = (res.data as List<CloudSubmission>?) ?? const <CloudSubmission>[];
    final uname = user?.username.trim().toLowerCase() ?? '';
    final uid = user?.id ?? '';
    final list = user == null
        ? rawList
        : rawList.where((sub) {
            final su = sub.username.trim().toLowerCase();
            return (uid.isNotEmpty && sub.userId == uid) ||
                (uname.isNotEmpty && su == uname);
          }).toList();

    if (list.isEmpty && localBackups.isEmpty && deviceBackups.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            res.ok == true
                ? 'Belum ada data cadangan tersimpan di Cloud atau lokal untuk akun ini.'
                : (res.message?.toString() ?? 'Gagal memuat daftar cadangan.'),
          ),
          backgroundColor: res.ok == true ? null : Colors.red.shade700,
        ),
      );
      return;
    }

    final distinctDevices = <String>{
      if (s.currentDeviceId.isNotEmpty) s.currentDeviceId,
      for (final b in deviceBackups)
        if (b.deviceId.isNotEmpty) b.deviceId,
      for (final sub in list)
        if (sub.deviceId.isNotEmpty) sub.deviceId,
    };

    // Siapkan cache thumbnail & berkas lokal SEKALI sebelum dialog dibuka
    // agar scrolling 60fps tanpa readAsBytesSync / base64Decode berulang per frame!
    final previewItemsBySubId = <String,
        List<({String key, String caption, Uint8List? bytes, File? file})>>{};
    final dirs = [
      s.rehabPhotoDir,
      s.dailyDocPhotoDir,
      s.progress050100PhotoDir,
      s.photoDir,
      s.userDir,
    ];
    for (final sub in list) {
      final items =
          <({String key, String caption, Uint8List? bytes, File? file})>[];
      final seenKeys = <String>{};
      final rawThumbs = sub.payloadJson['photoThumbnails'];
      if (rawThumbs is Map) {
        for (final entry in rawThumbs.entries) {
          final rawKey = entry.key.toString();
          if (CloudSubmission.isSidecarPhotoKey(rawKey)) continue;
          final normKey = CloudSubmission.normalizePhotoKey(rawKey);
          if (!seenKeys.add(normKey)) continue;
          Uint8List? decoded;
          try {
            decoded = base64Decode(entry.value.toString());
          } catch (_) {}
          items.add((
            key: normKey,
            caption: _formatSlotCaption(normKey),
            bytes: decoded,
            file: null,
          ));
        }
      }
      if (items.isEmpty && sub.photoDriveMap.isNotEmpty) {
        for (final k in sub.photoDriveMap.keys) {
          if (CloudSubmission.isSidecarPhotoKey(k)) continue;
          final cleanKey = CloudSubmission.normalizePhotoKey(k);
          if (!seenKeys.add(cleanKey)) continue;
          for (final dir in dirs) {
            final path1 = '${dir.path}/$cleanKey.jpg';
            final path2 = '${dir.path}/$cleanKey';
            if (s.hasPhotoAtPath(path1)) {
              items.add((
                key: cleanKey,
                caption: _formatSlotCaption(cleanKey),
                bytes: null,
                file: File(path1),
              ));
              break;
            } else if (s.hasPhotoAtPath(path2)) {
              items.add((
                key: cleanKey,
                caption: _formatSlotCaption(cleanKey),
                bytes: null,
                file: File(path2),
              ));
              break;
            }
          }
        }
      }
      previewItemsBySubId[sub.id] = items;
    }

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (ctx) => DraggableScrollableSheet(
        initialChildSize: 0.85,
        minChildSize: 0.5,
        maxChildSize: 0.95,
        expand: false,
        builder: (ctx, scrollController) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0B3C7D).withValues(alpha: 0.1),
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(Icons.restore_page_rounded,
                        color: Color(0xFF0B3C7D), size: 22),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Pulihkan Data & Info Perangkat (HP)',
                          style: TextStyle(
                              fontSize: 16, fontWeight: FontWeight.bold),
                        ),
                        Text(
                          'Akun @${user?.username ?? 'tamu'} • HP Ini: ${s.currentDeviceDisplayLabel}',
                          style: TextStyle(
                              fontSize: 11.5, color: Colors.blueGrey.shade700),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              if (distinctDevices.length > 1) ...[
                const SizedBox(height: 8),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                  decoration: BoxDecoration(
                    color: Colors.amber.shade50,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: Colors.amber.shade300),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.devices_rounded,
                          size: 16, color: Colors.amber.shade900),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Terdeteksi ${distinctDevices.length} HP/perangkat berbeda pada riwayat akun ini. Periksa badge HP pada tiap kartu di bawah sebelum memulihkan.',
                          style: TextStyle(
                            fontSize: 11,
                            color: Colors.amber.shade900,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 10),
              const Divider(height: 1),
              const SizedBox(height: 8),
              Expanded(
                child: ListView.builder(
                  controller: scrollController,
                  itemCount:
                      deviceBackups.length + localBackups.length + list.length,
                  itemBuilder: (_, i) {
                    if (i < deviceBackups.length) {
                      final dev = deviceBackups[i];
                      final originLabel =
                          CloudSubmission.formatDeviceOriginLabel(
                        deviceName: dev.deviceName,
                        deviceId: dev.deviceId,
                        currentDeviceId: s.currentDeviceId,
                      );
                      final isUnknown =
                          dev.deviceName.isEmpty && dev.deviceId.isEmpty;
                      final dtStr = dev.updatedAt.year > 1971
                          ? dev.updatedAt.toLocal().toString().substring(0, 16)
                          : '-';
                      return Card(
                        margin: const EdgeInsets.only(bottom: 10),
                        elevation: 1.5,
                        color: dev.isCurrentDevice
                            ? Colors.green.shade50
                            : Colors.orange.shade50,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                          side: BorderSide(
                            color: dev.isCurrentDevice
                                ? Colors.green.shade300
                                : Colors.orange.shade300,
                          ),
                        ),
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              _buildDeviceOriginBadge(
                                originLabel,
                                isCurrent: dev.isCurrentDevice,
                                isUnknown: isUnknown,
                                extraTag: dev.sourceLabel,
                              ),
                              const SizedBox(height: 8),
                              Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          '${dev.school} (Minggu ${dev.weekNumber})',
                                          style: const TextStyle(
                                            fontWeight: FontWeight.bold,
                                            fontSize: 13.5,
                                          ),
                                        ),
                                        const SizedBox(height: 3),
                                        Text(
                                          'Diperbarui: $dtStr • Foto di Cloud: ${dev.syncedPhotoCount} • Tercatat photoMeta: ${dev.metaPhotoCount}',
                                          style: TextStyle(
                                            fontSize: 11,
                                            color: Colors.grey.shade800,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  FilledButton.tonal(
                                    onPressed: () async {
                                      Navigator.pop(ctx);
                                      await _executeRestoreDeviceWorkspace(
                                        dev.rawWorkspace,
                                        originLabel,
                                      );
                                    },
                                    child: const Text('Pulihkan',
                                        style: TextStyle(fontSize: 11.5)),
                                  ),
                                ],
                              ),
                              if (dev.syncedPhotoCount == 0 &&
                                  dev.metaPhotoCount > 0) ...[
                                const SizedBox(height: 6),
                                Text(
                                  'Catatan: Metadata ${dev.metaPhotoCount} foto tercatat, namun berkas fotonya belum pernah diunggah ke Cloud oleh HP asal (perlu update APK & buka online di HP tsb).',
                                  style: TextStyle(
                                    fontSize: 10.5,
                                    color: Colors.deepOrange.shade900,
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                      );
                    }
                    final localIdx = i - deviceBackups.length;
                    if (localIdx < localBackups.length) {
                      final snap = localBackups[localIdx];
                      return Card(
                        margin: const EdgeInsets.only(bottom: 10),
                        elevation: 1,
                        color: Colors.teal.shade50,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                          side: BorderSide(color: Colors.teal.shade200),
                        ),
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              _buildDeviceOriginBadge(
                                'Lokal HP Ini • ${s.currentDeviceName}${CloudSubmission.shortDeviceTag(s.currentDeviceId).isNotEmpty ? " (${CloudSubmission.shortDeviceTag(s.currentDeviceId)})" : ""}',
                                isCurrent: true,
                                isUnknown: false,
                                extraTag: 'Snapshot Lokal',
                              ),
                              const SizedBox(height: 4),
                              ListTile(
                                contentPadding: EdgeInsets.zero,
                                dense: true,
                                leading: CircleAvatar(
                                  backgroundColor: Colors.teal.shade100,
                                  child: Icon(Icons.save_as_rounded,
                                      color: Colors.teal.shade900, size: 20),
                                ),
                                title: Text(
                                  snap.title,
                                  style: const TextStyle(
                                      fontWeight: FontWeight.bold, fontSize: 13),
                                ),
                                subtitle: Text(
                                  '${snap.subtitle}\nDiubah: ${snap.modifiedAt.toLocal().toString().substring(0, 16)}',
                                  style: TextStyle(
                                      fontSize: 11, color: Colors.grey.shade700),
                                ),
                                isThreeLine: true,
                                trailing: FilledButton.tonal(
                                  onPressed: () async {
                                    Navigator.pop(ctx);
                                    final r = await s.restoreLocalSnapshot(
                                      snap.path,
                                      snap.programType,
                                    );
                                    if (mounted) {
                                      setState(() {});
                                      ScaffoldMessenger.of(context)
                                          .showSnackBar(
                                        SnackBar(
                                          content: Text(r.message),
                                          backgroundColor: r.ok
                                              ? Colors.green.shade700
                                              : Colors.red.shade700,
                                        ),
                                      );
                                    }
                                  },
                                  child: const Text('Pulihkan',
                                      style: TextStyle(fontSize: 11.5)),
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    }
                    final sub = list[localIdx - localBackups.length];
                    final previews = previewItemsBySubId[sub.id] ?? const [];
                    final originText = CloudSubmission.formatDeviceOriginLabel(
                      deviceName: sub.deviceName,
                      deviceId: sub.deviceId,
                      currentDeviceId: s.currentDeviceId,
                    );
                    final isUnknownDev =
                        sub.deviceName.isEmpty && sub.deviceId.isEmpty;
                    final isCurrentDev = sub.deviceId.isNotEmpty &&
                        sub.deviceId == s.currentDeviceId;

                    return Card(
                      margin: const EdgeInsets.only(bottom: 14),
                      elevation: 2,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                        side: BorderSide(color: Colors.blue.shade100),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            _buildDeviceOriginBadge(
                              'Dikirim dari: $originText',
                              isCurrent: isCurrentDev,
                              isUnknown: isUnknownDev,
                              extraTag: sub.photoDriveMap.isNotEmpty
                                  ? 'Drive & Spreadsheet'
                                  : 'Firebase Cloud',
                            ),
                            const SizedBox(height: 8),
                            // Header baris laporan
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                CircleAvatar(
                                  radius: 20,
                                  backgroundColor: Colors.blue.shade50,
                                  child: const Icon(Icons.cloud_done_rounded,
                                      color: Color(0xFF0B3C7D), size: 22),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        '${sub.programName} • ${sub.title}',
                                        style: const TextStyle(
                                            fontWeight: FontWeight.bold,
                                            fontSize: 13.5),
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        'Minggu ${sub.weekNumber} • ${sub.photoDriveMap.isNotEmpty ? sub.photoDriveMap.length : previews.length} Foto • ${sub.updatedAt.toLocal().toString().substring(0, 16)}',
                                        style: TextStyle(
                                            fontSize: 11,
                                            color: Colors.grey.shade700),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),

                            // Preview Foto Langsung (Point 7)
                            const SizedBox(height: 10),
                            if (previews.isNotEmpty) ...[
                              Row(
                                children: [
                                  const Icon(Icons.photo_library_outlined,
                                      size: 14, color: Color(0xFF0B3C7D)),
                                  const SizedBox(width: 4),
                                  Text(
                                    'Preview Seluruh Foto Lapangan (${previews.length}):',
                                    style: const TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.bold,
                                      color: Color(0xFF0B3C7D),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              SizedBox(
                                height: 95,
                                child: ListView.separated(
                                  scrollDirection: Axis.horizontal,
                                  itemCount: previews.length,
                                  separatorBuilder: (_, __) =>
                                      const SizedBox(width: 8),
                                  itemBuilder: (c, idx) {
                                    final item = previews[idx];

                                    return InkWell(
                                      onTap: () async {
                                        if (item.bytes != null) {
                                          _previewImageDialog(
                                              item.bytes!, item.caption);
                                        } else if (item.file != null &&
                                            item.file!.existsSync()) {
                                          final b = await item.file!.readAsBytes();
                                          if (mounted) {
                                            _previewImageDialog(b, item.caption);
                                          }
                                        }
                                      },
                                      borderRadius: BorderRadius.circular(8),
                                      child: Container(
                                        width: 82,
                                        decoration: BoxDecoration(
                                          color: Colors.grey.shade100,
                                          borderRadius:
                                              BorderRadius.circular(8),
                                          border: Border.all(
                                              color: Colors.black12),
                                        ),
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.stretch,
                                          children: [
                                            Expanded(
                                              child: ClipRRect(
                                                borderRadius:
                                                    const BorderRadius.vertical(
                                                        top: Radius.circular(7)),
                                                child: item.bytes != null
                                                    ? Image.memory(
                                                        item.bytes!,
                                                        fit: BoxFit.cover,
                                                        cacheWidth: 180,
                                                      )
                                                    : (item.file != null
                                                        ? Image.file(
                                                            item.file!,
                                                            fit: BoxFit.cover,
                                                            cacheWidth: 180,
                                                          )
                                                        : const Icon(
                                                            Icons
                                                                .image_not_supported,
                                                            size: 20,
                                                            color: Colors.grey)),
                                              ),
                                            ),
                                            Container(
                                              padding: const EdgeInsets.symmetric(
                                                  horizontal: 3, vertical: 3),
                                              color: Colors.white,
                                              child: Text(
                                                item.caption,
                                                style: const TextStyle(
                                                  fontSize: 8.5,
                                                  fontWeight: FontWeight.bold,
                                                  color: Colors.black87,
                                                ),
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                textAlign: TextAlign.center,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    );
                                  },
                                ),
                              ),
                            ] else ...[
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 10, vertical: 6),
                                decoration: BoxDecoration(
                                  color: Colors.grey.shade100,
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                child: Row(
                                  children: [
                                    const Icon(Icons.cloud_outlined,
                                        size: 16, color: Colors.grey),
                                    const SizedBox(width: 6),
                                    Expanded(
                                      child: Text(
                                        'Tersedia ${sub.photoDriveMap.length} berkas foto tersimpan di Google Drive.',
                                        style: const TextStyle(
                                            fontSize: 11, color: Colors.grey),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],

                            // Tombol Aksi: Review Foto HD & Pulihkan Data
                            const SizedBox(height: 10),
                            Row(
                              children: [
                                Expanded(
                                  child: OutlinedButton.icon(
                                    style: OutlinedButton.styleFrom(
                                      padding: const EdgeInsets.symmetric(vertical: 9),
                                      shape: RoundedRectangleBorder(
                                          borderRadius: BorderRadius.circular(10)),
                                      side: const BorderSide(color: Color(0xFF0B3C7D)),
                                    ),
                                    icon: const Icon(Icons.photo_library_outlined,
                                        size: 16, color: Color(0xFF0B3C7D)),
                                    label: Text(
                                      'Review Foto HD (${sub.photoDriveMap.isNotEmpty ? sub.photoDriveMap.length : previews.length})',
                                      style: const TextStyle(
                                          fontWeight: FontWeight.bold,
                                          fontSize: 11.5,
                                          color: Color(0xFF0B3C7D)),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                    onPressed: () {
                                      openSubmissionPhotoGallery(context, s, sub);
                                    },
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: FilledButton.icon(
                                    style: FilledButton.styleFrom(
                                      backgroundColor: const Color(0xFF0B3C7D),
                                      padding: const EdgeInsets.symmetric(vertical: 9),
                                      shape: RoundedRectangleBorder(
                                          borderRadius: BorderRadius.circular(10)),
                                    ),
                                    icon: const Icon(Icons.download_for_offline_rounded,
                                        size: 16),
                                    label: const Text(
                                      'Pulihkan Data',
                                      style: TextStyle(
                                          fontWeight: FontWeight.bold,
                                          fontSize: 12),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                    onPressed: () async {
                                      Navigator.pop(ctx);
                                      await _executeRestoreSubmission(sub);
                                    },
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _executeRestoreSubmission(CloudSubmission sub) =>
      _executeRestoreWithDialog(
        initialMessage: 'Mengekstrak data ${sub.programName}...',
        task: (onProgress) => s.restoreSubmissionToLocal(
          sub,
          onProgress: onProgress,
        ),
      );

  Future<void> _executeRestoreDeviceWorkspace(
    Map<String, dynamic> ws,
    String originLabel,
  ) =>
      _executeRestoreWithDialog(
        initialMessage: 'Memulihkan workspace dari $originLabel...',
        task: (onProgress) => s.restoreCloudDeviceWorkspace(
          ws,
          onProgress: onProgress,
        ),
      );

  Future<void> _executeRestoreWithDialog({
    required String initialMessage,
    required Future<dynamic> Function(void Function(String) onProgress) task,
  }) async {
    final progressNotifier = ValueNotifier<String>(initialMessage);
    bool isDone = false;
    bool isSuccess = false;

    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (dlgCtx) => StatefulBuilder(
        builder: (dlgCtx, setDlgState) => AlertDialog(
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
          content: ValueListenableBuilder<String>(
            valueListenable: progressNotifier,
            builder: (context, msg, _) => Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const SizedBox(height: 12),
                if (!isDone)
                  const CircularProgressIndicator(
                    strokeWidth: 3,
                    valueColor:
                        AlwaysStoppedAnimation<Color>(Color(0xFF0B3C7D)),
                  )
                else
                  Icon(
                    isSuccess
                        ? Icons.check_circle_rounded
                        : Icons.info_outline_rounded,
                    color: isSuccess ? Colors.green : Colors.orange,
                    size: 48,
                  ),
                const SizedBox(height: 16),
                Text(
                  isDone ? 'Pemulihan Selesai' : 'Sedang Memulihkan Data...',
                  style: const TextStyle(
                      fontWeight: FontWeight.bold, fontSize: 15),
                ),
                const SizedBox(height: 8),
                Text(
                  msg,
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
                ),
                const SizedBox(height: 8),
              ],
            ),
          ),
        ),
      ),
    );

    try {
      final r = await task((m) {
        progressNotifier.value = m;
      });
      isSuccess = r.ok == true;
      isDone = true;
      final msg = r.message?.toString() ?? '';
      progressNotifier.value =
          msg.isNotEmpty ? msg : 'Data dan foto berhasil dipulihkan!';
    } catch (e) {
      isSuccess = false;
      isDone = true;
      progressNotifier.value = 'Gagal memulihkan data: $e';
    }

    await Future.delayed(const Duration(milliseconds: 900));
    if (mounted && Navigator.canPop(context)) {
      Navigator.pop(context); // Close dialog
    }
    if (mounted) {
      setState(() {});
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(progressNotifier.value),
          backgroundColor:
              isSuccess ? Colors.green.shade700 : Colors.red.shade700,
        ),
      );
    }
  }

  Future<void> _showCreateCustomDialog({CustomProgram? existing}) async {
    final nameCtrl = TextEditingController(text: existing?.name ?? '');
    final subCtrl = TextEditingController(text: existing?.subtitle ?? '');
    final instCtrl = TextEditingController(text: existing?.institution ?? '');
    String templateType = existing?.templateType ?? 'custom';
    ParsedCustomExcelTemplate? importedExcel;
    String? excelError;

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: Text(existing == null ? 'Tambah Menu Custom' : 'Ubah Menu Custom'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (existing == null) ...[
                  OutlinedButton.icon(
                    onPressed: () async {
                      try {
                        final picked = await FilePicker.platform.pickFiles(
                          type: FileType.custom,
                          allowedExtensions: ['xlsx'],
                          withData: true,
                        );
                        if (picked == null || picked.files.isEmpty) return;
                        final f = picked.files.first;
                        final bytes = f.bytes ??
                            (f.path != null ? File(f.path!).readAsBytesSync() : null);
                        if (bytes == null) return;
                        final parsed = parseCustomExcelTemplateBytes(
                          bytes,
                          fileName: f.name,
                        );
                        setDlg(() {
                          importedExcel = parsed;
                          excelError = null;
                          templateType = 'custom';
                          if (nameCtrl.text.trim().isEmpty) {
                            nameCtrl.text = parsed.name;
                          }
                          if (instCtrl.text.trim().isEmpty &&
                              parsed.institution.isNotEmpty) {
                            instCtrl.text = parsed.institution;
                          }
                          if (subCtrl.text.trim().isEmpty) {
                            subCtrl.text = parsed.subtitle;
                          }
                        });
                      } catch (e) {
                        setDlg(() {
                          excelError = '$e';
                        });
                      }
                    },
                    icon: const Icon(Icons.upload_file_rounded),
                    label: Text(
                      importedExcel == null
                          ? 'Upload Template Excel (.xlsx)'
                          : 'Ganti Template Excel (.xlsx)',
                    ),
                  ),
                  if (importedExcel != null)
                    Container(
                      margin: const EdgeInsets.only(top: 8, bottom: 4),
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: Colors.green.shade50,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: Colors.green.shade300),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Template Excel Tersusun Otomatis (${importedExcel!.data.columns.length} kolom, ${importedExcel!.data.rows.length} baris)',
                            style: TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 11.5,
                              color: Colors.green.shade900,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            'Kolom: ${importedExcel!.data.columns.join(', ')}',
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 11, color: Colors.green.shade800),
                          ),
                        ],
                      ),
                    ),
                  if (excelError != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Text(
                        excelError!,
                        style: TextStyle(fontSize: 11.5, color: Colors.red.shade700),
                      ),
                    ),
                  const SizedBox(height: 8),
                ],
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Nama Program / Proyek',
                    hintText: 'Contoh: Renovasi Puskesmas',
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: instCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Lokasi / Instansi / Sekolah',
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: subCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Keterangan Singkat (Opsional)',
                  ),
                ),
                if (existing == null) ...[
                  const SizedBox(height: 12),
                  const Text(
                    'Basis Format Laporan:',
                    style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 6),
                  SegmentedButton<String>(
                    showSelectedIcon: false,
                    segments: const [
                      ButtonSegment(
                        value: 'custom',
                        label: Text('Bebas', style: TextStyle(fontSize: 11.5)),
                        icon: Icon(Icons.table_chart_outlined, size: 15),
                      ),
                      ButtonSegment(
                        value: 'rehabilitasi',
                        label: Text('Rehab', style: TextStyle(fontSize: 11.5)),
                        icon: Icon(Icons.apartment, size: 15),
                      ),
                      ButtonSegment(
                        value: 'revitalisasi',
                        label: Text('Revit', style: TextStyle(fontSize: 11.5)),
                        icon: Icon(Icons.school, size: 15),
                      ),
                    ],
                    selected: {templateType},
                    onSelectionChanged: (sel) =>
                        setDlg(() => templateType = sel.first),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    templateType == 'custom'
                        ? 'Format Bebas: Upload Excel atau atur kolom tabel Excel/PDF, baris isian, dan slot foto GPS (dilengkapi Undo/Redo/Reset).'
                        : templateType == 'rehabilitasi'
                            ? 'Basis Rehabilitasi: Format Kurva S, Rekapitulasi, & Harian Gedung.'
                            : 'Basis Revitalisasi: Format Harian Ruang & Tenaga Kerja P2SP.',
                    style: TextStyle(fontSize: 11, color: Colors.grey.shade700),
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Batal'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Simpan'),
            ),
          ],
        ),
      ),
    );

    if (ok == true && nameCtrl.text.trim().isNotEmpty) {
      if (existing != null) {
        existing.name = nameCtrl.text.trim();
        existing.subtitle = subCtrl.text.trim();
        existing.institution = instCtrl.text.trim();
        s.updateCustomProgram(existing);
      } else {
        Map<String, dynamic>? initialCustomData;
        if (templateType == 'custom' && importedExcel != null) {
          final parsedData = importedExcel!.data;
          if (parsedData.leaderName.isEmpty) {
            parsedData.leaderName = s.currentUser?.displayName ?? '';
          }
          initialCustomData = parsedData.toJson();
        }
        s.addCustomProgram(
          CustomProgram(
            id: 'cust_${DateTime.now().millisecondsSinceEpoch}',
            name: nameCtrl.text.trim(),
            subtitle: subCtrl.text.trim(),
            institution: instCtrl.text.trim(),
            templateType: templateType,
            customData: initialCustomData,
          ),
        );
      }
      if (mounted) setState(() {});
    }
  }

  Future<void> _openCustomProgram(CustomProgram cp) async {
    if (cp.templateType == 'custom') {
      await Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => CustomReportScreen(store: s, program: cp),
        ),
      );
    } else if (cp.templateType == 'rehabilitasi') {
      await Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => RehabHomeScreen(store: s, customProgram: cp),
        ),
      );
    } else {
      s.beginCustomRevitalisasi(cp);
      await widget.onOpenRevitalisasi();
      s.endCustomRevitalisasi();
    }
    if (mounted) setState(() {});
  }

  Future<void> _exportCustomProgram(CustomProgram cp) async {
    if (cp.templateType != 'custom') {
      await _openCustomProgram(cp);
      return;
    }
    await showCanvaExportSheet(
      context,
      title: 'Unduh ${cp.name}',
      subtitle: cp.institution.isNotEmpty ? cp.institution : 'Laporan Format Custom',
      photoCount: s.countCustomPhotos(cp),
      folderContext: ExportFolderContext(
        programName: 'Custom',
        weekNumber: (cp.customData?['weekNumber'] as num?)?.toInt() ?? 1,
      ),
      onBuildXlsx: (size) => s.exportCustomXlsx(cp, size: size),
      onBuildPdf: (size) => s.exportCustomPdf(cp, size: size),
    );
  }

  Future<void> _confirmDuplicateRevit() async {
    final titleCtrl = TextEditingController(text: '${s.project.school} (Duplikat)');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Row(
          children: [
            Icon(Icons.copy_rounded, color: Color(0xFF1565C0)),
            SizedBox(width: 8),
            Text('Duplikat Revitalisasi', style: TextStyle(fontSize: 16)),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Buat salinan proyek Revitalisasi baru (identitas, ruang & slot foto, data harian) ke daftar Menu Custom Saya agar dapat digunakan terpisah:',
              style: TextStyle(fontSize: 13),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: titleCtrl,
              decoration: const InputDecoration(
                labelText: 'Nama Proyek Salinan',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: const Color(0xFF1565C0)),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Duplikat Sekarang'),
          ),
        ],
      ),
    );
    if (ok == true && mounted) {
      final cp = await s.duplicateRevitalisasiProject(newTitle: titleCtrl.text);
      if (mounted) {
        setState(() {});
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Proyek berhasil diduplikat sebagai "${cp.name}" di Menu Custom Saya.'),
            action: SnackBarAction(
              label: 'Buka',
              onPressed: () => _openCustomProgram(cp),
            ),
          ),
        );
      }
    }
  }

  Future<void> _confirmDuplicateRehab() async {
    final titleCtrl = TextEditingController(text: '${s.rehabProject.namaPekerjaan} (Duplikat)');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Row(
          children: [
            Icon(Icons.copy_rounded, color: Color(0xFF00796B)),
            SizedBox(width: 8),
            Text('Duplikat Rehabilitasi', style: TextStyle(fontSize: 16)),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Buat salinan proyek Rehabilitasi baru (uraian pekerjaan, bobot, data harian) ke daftar Menu Custom Saya:',
              style: TextStyle(fontSize: 13),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: titleCtrl,
              decoration: const InputDecoration(
                labelText: 'Nama Pekerjaan Salinan',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: const Color(0xFF00796B)),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Duplikat Sekarang'),
          ),
        ],
      ),
    );
    if (ok == true && mounted) {
      final cp = await s.duplicateRehabProject(newTitle: titleCtrl.text);
      if (mounted) {
        setState(() {});
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Proyek berhasil diduplikat sebagai "${cp.name}" di Menu Custom Saya.'),
            action: SnackBarAction(
              label: 'Buka',
              onPressed: () => _openCustomProgram(cp),
            ),
          ),
        );
      }
    }
  }

  Widget _buildTodayTaskReminderCard() {
    final now = DateTime.now();
    final todayIdx = (now.weekday - 1).clamp(0, 6);
    final dayName = hariNama[todayIdx];
    final dateStr = '${now.day}/${now.month}/${now.year}';

    // Status Revitalisasi
    final revitPhotos = s.hasDir
        ? s.activeSlotsForSheet(todayIdx).where(s.hasPhoto).length
        : 0;
    final revitActs = todayIdx < s.project.days.length
        ? s.project.days[todayIdx].acts
            .where((a) => a.text.trim().isNotEmpty || a.note.trim().isNotEmpty)
            .length
        : 0;
    final isRevitSent = s.cloudSubmissions.any((sub) =>
        sub.programType == 'revitalisasi' &&
        sub.userId == s.currentUser?.id &&
        sub.updatedAt.day == now.day &&
        sub.updatedAt.month == now.month);

    // Status Rehabilitasi
    final rehabPhotos =
        s.hasDir ? s.countRehabDayPhotos(todayIdx) : 0;
    final rehabActs = todayIdx < s.rehabProject.days.length
        ? s.rehabProject.days[todayIdx].activities.where((a) => a.trim().isNotEmpty).length
        : 0;
    final isRehabSent = s.cloudSubmissions.any((sub) =>
        sub.programType == 'rehabilitasi' &&
        sub.userId == s.currentUser?.id &&
        sub.updatedAt.day == now.day &&
        sub.updatedAt.month == now.month);

    final allSent = isRevitSent && isRehabSent;

    return Card(
      margin: const EdgeInsets.only(bottom: 14),
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(
          color: allSent ? Colors.green.shade300 : Colors.blue.shade200,
        ),
      ),
      color: allSent ? Colors.green.shade50 : Colors.white,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  allSent ? Icons.check_circle_rounded : Icons.pending_actions_rounded,
                  color: allSent ? Colors.green.shade700 : const Color(0xFF0F4C97),
                  size: 20,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Tugas Laporan Hari Ini ($dayName, $dateStr)',
                    style: TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 13,
                      color: allSent ? Colors.green.shade900 : const Color(0xFF062C65),
                    ),
                  ),
                ),
                if (!allSent)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                    decoration: BoxDecoration(
                      color: Colors.amber.shade100,
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      'Wajib Kirim',
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.bold,
                        color: Colors.amber.shade900,
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            // Item 1: Revitalisasi
            if (_isAllowed('revitalisasi'))
              Container(
                margin: const EdgeInsets.only(bottom: 6),
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                decoration: BoxDecoration(
                  color: isRevitSent ? Colors.green.withValues(alpha: 0.1) : Colors.grey.shade50,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Row(
                  children: [
                    Icon(
                      isRevitSent ? Icons.cloud_done_rounded : Icons.school_outlined,
                      size: 18,
                      color: isRevitSent ? Colors.green.shade800 : Colors.blue.shade800,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Revitalisasi • ${s.project.school}',
                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                          ),
                          Text(
                            isRevitSent
                                ? 'Sudah terkirim ke Admin'
                                : '$revitActs kegiatan • $revitPhotos foto',
                            style: TextStyle(
                              fontSize: 11,
                              color: isRevitSent ? Colors.green.shade800 : Colors.grey.shade700,
                            ),
                          ),
                        ],
                      ),
                    ),
                    FilledButton.tonal(
                      style: FilledButton.styleFrom(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 0),
                        minimumSize: const Size(0, 28),
                      ),
                      onPressed: () =>
                          _syncProgram('revitalisasi', dayIndex: todayIdx),
                      child: Text(isRevitSent ? 'Kirim Ulang' : 'Kirim Sekarang', style: const TextStyle(fontSize: 11)),
                    ),
                  ],
                ),
              ),
            // Item 2: Rehabilitasi
            if (_isAllowed('rehabilitasi'))
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                decoration: BoxDecoration(
                  color: isRehabSent ? Colors.green.withValues(alpha: 0.1) : Colors.grey.shade50,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Row(
                  children: [
                    Icon(
                      isRehabSent ? Icons.cloud_done_rounded : Icons.build_circle_outlined,
                      size: 18,
                      color: isRehabSent ? Colors.green.shade800 : Colors.teal.shade800,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Rehabilitasi • ${s.rehabProject.namaPekerjaan}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                          ),
                          Text(
                            isRehabSent
                                ? 'Sudah terkirim ke Admin'
                                : '$rehabActs uraian • $rehabPhotos/6 foto',
                            style: TextStyle(
                              fontSize: 11,
                              color: isRehabSent ? Colors.green.shade800 : Colors.grey.shade700,
                            ),
                          ),
                        ],
                      ),
                    ),
                    FilledButton.tonal(
                      style: FilledButton.styleFrom(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 0),
                        minimumSize: const Size(0, 28),
                      ),
                      onPressed: () =>
                          _syncProgram('rehabilitasi', dayIndex: todayIdx),
                      child: Text(isRehabSent ? 'Kirim Ulang' : 'Kirim Sekarang', style: const TextStyle(fontSize: 11)),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = s.currentUser;
    final hasCloud =
        s.sheetsService.isValidUrl(s.appsScriptUrl) || s.isFirebaseConfigured;
    final rehab = s.rehabProject;
    final revitPhotoCount = s.countAllRevitPhotos();
    final rehabPhotoCount = s.countAllRehabPhotos();

    return Scaffold(
      backgroundColor: const Color(0xFFF3F6FB),
      body: Column(
        children: [
          // Header Gradasi ala m-BCA
          Container(
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [Color(0xFF062C65), Color(0xFF0F4C97), Color(0xFF1976D2)],
              ),
              borderRadius: BorderRadius.vertical(bottom: Radius.circular(24)),
            ),
            child: SafeArea(
              bottom: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(18, 12, 18, 20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        InkWell(
                          borderRadius: BorderRadius.circular(28),
                          onTap: () => showUserProfileBiodataDialog(
                            context,
                            user,
                            isCloudConnected: hasCloud,
                            extraInfo:
                                '${s.customPrograms.length} menu custom tersimpan',
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              UserAvatar(user: user, radius: 22),
                            ],
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: InkWell(
                            borderRadius: BorderRadius.circular(8),
                            onTap: () => showUserProfileBiodataDialog(
                              context,
                              user,
                              isCloudConnected: hasCloud,
                              extraInfo:
                                  '${s.customPrograms.length} menu custom tersimpan',
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Selamat Datang,',
                                  style: TextStyle(
                                    color: Colors.white.withValues(alpha: 0.8),
                                    fontSize: 12,
                                  ),
                                ),
                                Text(
                                  user?.displayName ?? 'Pelaksana Lapangan',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.bold,
                                    fontSize: 16.5,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        IconButton(
                          tooltip: 'Perbaiki & Pulihkan Data Saya dari Cloud',
                          onPressed: _busyCloud || user == null
                              ? null
                              : () async {
                                  final messenger =
                                      ScaffoldMessenger.of(context);
                                  HapticFeedback.lightImpact();
                                  setState(() => _busyCloud = true);
                                  final res = await s
                                      .syncUserWorkspaceFromCloud(user);
                                  if (!mounted) return;
                                  setState(() => _busyCloud = false);
                                  messenger.showSnackBar(
                                    SnackBar(
                                      content: Text(res.message),
                                      backgroundColor: res.ok
                                          ? Colors.green.shade700
                                          : Colors.orange.shade800,
                                    ),
                                  );
                                },
                          icon: const Icon(Icons.cloud_download_outlined,
                              color: Colors.white),
                        ),
                        IconButton(
                          tooltip: 'Segarkan Data & Status Sinkronisasi',
                          onPressed: () async {
                            final messenger = ScaffoldMessenger.of(context);
                            HapticFeedback.lightImpact();
                            setState(() => _busyCloud = true);
                            if (user != null) {
                              await s.syncUserWorkspaceFromCloud(user);
                            } else {
                              await s.fetchCloudSubmissions();
                            }
                            await _flushOfflineQueue(silentIfEmpty: true);
                            if (!mounted) return;
                            setState(() => _busyCloud = false);
                            messenger.showSnackBar(
                              const SnackBar(
                                content: Text('Data progres dan status sinkronisasi berhasil diperbarui.'),
                                duration: Duration(seconds: 2),
                              ),
                            );
                          },
                          icon: const Icon(Icons.refresh_rounded, color: Colors.white),
                        ),
                        IconButton(
                          tooltip: 'Keluar Akun',
                          onPressed: widget.onLogout,
                          icon: const Icon(Icons.logout_rounded, color: Colors.white),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    // Status bar cloud ala indikator m-BCA (Hijau / Kuning / Merah)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          Container(
                            width: 10,
                            height: 10,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: hasCloud ? Colors.greenAccent : Colors.amberAccent,
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              hasCloud
                                  ? 'Google Spreadsheet Terhubung (Sinkronisasi Siap)'
                                  : 'Mode Offline Lokal (Minta Admin URL Spreadsheet)',
                              style: const TextStyle(color: Colors.white, fontSize: 12),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),

          if (_busyCloud || s.isCloudPhotoSyncing)
            LinearProgressIndicator(
              minHeight: 3,
              value: (!_busyCloud &&
                      s.isCloudPhotoSyncing &&
                      s.cloudSyncTotalPhotos > 0)
                  ? (s.cloudSyncDonePhotos / s.cloudSyncTotalPhotos)
                      .clamp(0.0, 1.0)
                  : null,
              backgroundColor: Colors.blue.shade100,
            ),
          if ((_busyCloud && _cloudMsg.isNotEmpty) ||
              (s.isCloudPhotoSyncing && s.cloudSyncStatusMessage.isNotEmpty))
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              child: Text(
                _busyCloud && _cloudMsg.isNotEmpty
                    ? _cloudMsg
                    : s.cloudSyncStatusMessage,
                style: TextStyle(fontSize: 12, color: Colors.blue.shade900),
              ),
            ),

          Expanded(
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (s.lastCloudSyncNotice.isNotEmpty) ...[
                  Card(
                    color: Colors.blue.shade50,
                    margin: const EdgeInsets.only(bottom: 14),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                      side: BorderSide(color: Colors.blue.shade300),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Icon(
                            Icons.info_outline_rounded,
                            color: Colors.blue.shade900,
                            size: 20,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              s.lastCloudSyncNotice,
                              style: TextStyle(
                                fontSize: 12,
                                color: Colors.blue.shade900,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
                if (s.pendingSyncQueue.isNotEmpty) ...[
                  Card(
                    color: Colors.amber.shade50,
                    margin: const EdgeInsets.only(bottom: 14),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                      side: BorderSide(color: Colors.amber.shade400),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Row(
                        children: [
                          Icon(
                            Icons.cloud_off_rounded,
                            color: Colors.amber.shade900,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Antrean Offline (${s.pendingSyncQueue.length} laporan menunggu)',
                                  style: TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 13,
                                    color: Colors.amber.shade900,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  s.pendingSyncQueue
                                      .map((e) => e.programName)
                                      .join(', '),
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 11.5,
                                    color: Colors.amber.shade900,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 8),
                          FilledButton.icon(
                            onPressed: _busyCloud ? null : _flushOfflineQueue,
                            style: FilledButton.styleFrom(
                              backgroundColor: Colors.amber.shade800,
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 8,
                              ),
                            ),
                            icon: const Icon(Icons.sync_rounded, size: 16),
                            label: const Text(
                              'Kirim Ulang',
                              style: TextStyle(fontSize: 12),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
                _buildTodayTaskReminderCard(),

                // Kartu Prototype & Simulasi Kirim ke Admin
                Card(
                  margin: const EdgeInsets.only(bottom: 14),
                  elevation: 0,
                  color: const Color(0xFFEFF6FF),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                    side: const BorderSide(color: Color(0xFF93C5FD), width: 1.2),
                  ),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(16),
                    onTap: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => PrototypeSendScreen(store: s),
                        ),
                      );
                    },
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: const Color(0xFF1D4ED8),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: const Icon(
                              Icons.science_rounded,
                              color: Colors.white,
                              size: 24,
                            ),
                          ),
                          const SizedBox(width: 12),
                          const Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Flexible(
                                      child: Text(
                                        'Uji Prototype: Kirim ke Admin',
                                        style: TextStyle(
                                          fontWeight: FontWeight.bold,
                                          fontSize: 13.5,
                                          color: Color(0xFF1E3A8A),
                                        ),
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                    SizedBox(width: 6),
                                    Badge(
                                      label: Text('DEMO', style: TextStyle(fontSize: 9, fontWeight: FontWeight.bold)),
                                      backgroundColor: Color(0xFF2563EB),
                                    ),
                                  ],
                                ),
                                SizedBox(height: 3),
                                Text(
                                  'Simulasi alur User ➔ Cloud ➔ Admin dengan notifikasi & link backup file.',
                                  style: TextStyle(fontSize: 11.5, color: Color(0xFF334155)),
                                ),
                              ],
                            ),
                          ),
                          const Icon(Icons.arrow_forward_ios_rounded, size: 16, color: Color(0xFF1D4ED8)),
                        ],
                      ),
                    ),
                  ),
                ),
                // Grid 3 Menu Utama gaya BCA Mobile
                const Text(
                  'PILIH MENU LAPORAN (m-Laporan)',
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: 12.5,
                    letterSpacing: 0.6,
                    color: Color(0xFF0B3C7D),
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    if (_isAllowed('revitalisasi'))
                      Expanded(
                        child: _bcaTile(
                          icon: Icons.school_rounded,
                          color: const Color(0xFF1565C0),
                          title: 'Revitalisasi',
                          subtitle: 'SDN / P2SP',
                          onTap: () async {
                            await widget.onOpenRevitalisasi();
                            if (mounted) setState(() {});
                          },
                        ),
                      ),
                    if (_isAllowed('revitalisasi') && _isAllowed('rehabilitasi'))
                      const SizedBox(width: 10),
                    if (_isAllowed('rehabilitasi'))
                      Expanded(
                        child: _bcaTile(
                          icon: Icons.apartment_rounded,
                          color: const Color(0xFF00796B),
                          title: 'Rehabilitasi',
                          subtitle: 'Gedung / Kurva S',
                          onTap: () async {
                            await Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => RehabHomeScreen(store: s),
                              ),
                            );
                            if (mounted) setState(() {});
                          },
                        ),
                      ),
                    if (_isAllowed('custom')) ...[
                      const SizedBox(width: 10),
                      Expanded(
                        child: _bcaTile(
                          icon: Icons.add_box_rounded,
                          color: const Color(0xFFEF6C00),
                          title: 'Custom',
                          subtitle: '+ Tambah Menu',
                          onTap: () => _showCreateCustomDialog(),
                        ),
                      ),
                    ],
                  ],
                ),
                if (_isAllowed('dok_harian') || _isAllowed('0_50_100')) ...[
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      if (_isAllowed('dok_harian'))
                        Expanded(
                          child: _bcaTile(
                            icon: Icons.calendar_view_day_rounded,
                            color: const Color(0xFF0F4C97),
                            title: 'Dok. Harian',
                            subtitle: '6 Foto / Hal',
                            onTap: () async {
                              await Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => DailyDocScreen(store: s),
                                ),
                              );
                              if (mounted) setState(() {});
                            },
                          ),
                        ),
                      if (_isAllowed('dok_harian') && _isAllowed('0_50_100'))
                        const SizedBox(width: 10),
                      if (_isAllowed('0_50_100'))
                        Expanded(
                          child: _bcaTile(
                            icon: Icons.pie_chart_rounded,
                            color: const Color(0xFFD84315),
                            title: '0 50 100',
                            subtitle: 'Progres Fisik',
                            onTap: () async {
                              await Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => Progress050100Screen(store: s),
                                ),
                              );
                              if (mounted) setState(() {});
                            },
                          ),
                        ),
                    ],
                  ),
                ],
                const SizedBox(height: 18),

                // Detail Kartu Revitalisasi
                if (_isAllowed('revitalisasi'))
                  _programStatusCard(
                    title: 'Revitalisasi • ${s.project.school}',
                    subtitle:
                        'Minggu ${s.project.minggu} (${formatWeekRangeId(s.project.mulai)}) • $revitPhotoCount foto GPS',
                    color: const Color(0xFF1565C0),
                    icon: Icons.school_rounded,
                    onOpen: () async {
                      await widget.onOpenRevitalisasi();
                      if (mounted) setState(() {});
                    },
                    onSync: () => _syncProgram('revitalisasi'),
                    onDuplicate: _confirmDuplicateRevit,
                    onExport: () => showCanvaExportSheet(
                      context,
                      title: 'Unduh Revitalisasi Minggu ${s.project.minggu}',
                      subtitle: s.project.school,
                      photoCount: revitPhotoCount,
                      folderContext: ExportFolderContext(
                        programName: 'Revitalisasi',
                        weekNumber: s.project.minggu,
                      ),
                      onBuildXlsx: (sz) => s.exportXlsx(size: sz),
                      onBuildPdf: (sz) => s.exportPdf(size: sz),
                    ),
                  ),

                // Detail Kartu Rehabilitasi
                if (_isAllowed('rehabilitasi'))
                  _programStatusCard(
                    title: 'Rehabilitasi • ${rehab.namaPekerjaan}',
                    subtitle:
                        'Minggu ${rehab.minggu} (${formatWeekRangeId(rehab.mulai)}) • ${rehab.totalSdMingguIni.toStringAsFixed(2)}% • $rehabPhotoCount foto',
                    color: const Color(0xFF00796B),
                    icon: Icons.apartment_rounded,
                    onOpen: () async {
                      await Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => RehabHomeScreen(store: s),
                        ),
                      );
                      if (mounted) setState(() {});
                    },
                    onSync: () => _syncProgram('rehabilitasi'),
                    onDuplicate: _confirmDuplicateRehab,
                    onExport: () => showCanvaExportSheet(
                      context,
                      title: 'Unduh Rehabilitasi Minggu ${rehab.minggu}',
                      subtitle: rehab.namaPekerjaan,
                      photoCount: rehabPhotoCount,
                      folderContext: ExportFolderContext(
                        programName: 'Rehabilitasi',
                        weekNumber: rehab.minggu,
                      ),
                      onBuildXlsx: (sz) => s.exportRehabXlsx(size: sz),
                      onBuildPdf: (sz) => s.exportRehabPdf(size: sz),
                    ),
                  ),

                // Detail Kartu Dokumentasi Harian
                if (_isAllowed('dok_harian'))
                  _programStatusCard(
                    title:
                        'Dokumentasi Harian • ${s.dailyDocProject.pekerjaan.isNotEmpty ? s.dailyDocProject.pekerjaan : "Pekerjaan Harian"}',
                    subtitle:
                        'Tgl ${formatShortDateId(s.dailyDocProject.tanggal)} • ${s.dailyDocProject.pages.length} Halaman • ${s.countAllDailyDocPhotos()} foto',
                    color: const Color(0xFF0F4C97),
                    icon: Icons.calendar_view_day_rounded,
                    onOpen: () async {
                      await Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => DailyDocScreen(store: s),
                        ),
                      );
                      if (mounted) setState(() {});
                    },
                    onSync: () => _syncProgram('dok_harian'),
                    onExport: () => showCanvaExportSheet(
                      context,
                      title: 'Unduh Dokumentasi Pekerjaan Harian',
                      subtitle: s.dailyDocProject.pekerjaan,
                      photoCount: s.countAllDailyDocPhotos(),
                      folderContext: const ExportFolderContext(
                        programName: 'Dokumentasi Harian',
                        weekNumber: 1,
                        dayName: 'Harian',
                      ),
                      onBuildXlsx: (sz) => s.exportDailyDocXlsx(size: sz),
                      onBuildPdf: (sz) => s.exportDailyDocPdf(size: sz),
                    ),
                  ),

                // Detail Kartu 0 50 100
                if (_isAllowed('0_50_100'))
                  _programStatusCard(
                    title:
                        '0 50 100 • ${s.progress050100Project.pekerjaan.isNotEmpty ? s.progress050100Project.pekerjaan : "Progres Fisik"}',
                    subtitle:
                        'Tgl ${formatShortDateId(s.progress050100Project.tanggal)} • ${s.progress050100Project.pages.length} Halaman • ${s.countAllProgress050100Photos()} foto',
                    color: const Color(0xFFD84315),
                    icon: Icons.pie_chart_rounded,
                    onOpen: () async {
                      await Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => Progress050100Screen(store: s),
                        ),
                      );
                      if (mounted) setState(() {});
                    },
                    onSync: () => _syncProgram('0_50_100'),
                    onExport: () => showCanvaExportSheet(
                      context,
                      title: 'Unduh Dokumentasi 0% 50% 100%',
                      subtitle: s.progress050100Project.pekerjaan,
                      photoCount: s.countAllProgress050100Photos(),
                      folderContext: const ExportFolderContext(
                        programName: '0 50 100',
                        weekNumber: 1,
                        dayName: 'Progres Fisik',
                      ),
                      onBuildXlsx: (sz) => s.exportProgress050100Xlsx(size: sz),
                      onBuildPdf: (sz) => s.exportProgress050100Pdf(size: sz),
                    ),
                  ),

                // Daftar Program Custom yang dibuat User
                if (_isAllowed('custom')) ...[
                  const SizedBox(height: 6),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Expanded(
                        child: Text(
                          'MENU CUSTOM SAYA',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 12.5,
                            letterSpacing: 0.6,
                            color: Color(0xFF0B3C7D),
                          ),
                        ),
                      ),
                      TextButton.icon(
                        onPressed: () => _showCreateCustomDialog(),
                        icon: const Icon(Icons.add, size: 18),
                        label: const Text('Buat Baru'),
                      ),
                    ],
                  ),
                  if (s.customPrograms.isEmpty)
                    Card(
                      child: ListTile(
                        leading: const Icon(Icons.tune, color: Colors.orange),
                        title: const Text('Belum ada menu kustom'),
                        subtitle: const Text(
                          'Ketuk "+ Tambah Menu" untuk membuat laporan baru sesuai kebutuhan proyek.',
                          style: TextStyle(fontSize: 12),
                        ),
                        onTap: () => _showCreateCustomDialog(),
                      ),
                    ),
                  for (final cp in s.customPrograms)
                    Builder(
                      builder: (_) {
                        final basisLabel = cp.templateType == 'custom'
                            ? 'Format Custom Bebas'
                            : cp.templateType == 'rehabilitasi'
                                ? 'Rehabilitasi'
                                : 'Revitalisasi';
                        final colCount = (cp.customData?['columns'] as List?)?.length ?? 3;
                        final extraInfo = cp.templateType == 'custom'
                            ? ' • $colCount kolom • ${s.countCustomPhotos(cp)} foto'
                            : '';
                        return Card(
                          margin: const EdgeInsets.only(bottom: 10),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: ListTile(
                            leading: CircleAvatar(
                              backgroundColor: Colors.orange.shade50,
                              child: Icon(
                                cp.templateType == 'custom'
                                    ? Icons.table_chart_rounded
                                    : cp.templateType == 'rehabilitasi'
                                        ? Icons.apartment
                                        : Icons.assignment,
                                color: Colors.orange.shade800,
                              ),
                            ),
                            title: Text(
                              cp.name,
                              style: const TextStyle(fontWeight: FontWeight.bold),
                            ),
                            subtitle: Text(
                              'Basis: $basisLabel${cp.institution.isNotEmpty ? ' • ${cp.institution}' : ''}$extraInfo',
                              style: const TextStyle(fontSize: 12),
                            ),
                            trailing: PopupMenuButton<String>(
                              onSelected: (act) async {
                                if (act == 'open') _openCustomProgram(cp);
                                if (act == 'export') _exportCustomProgram(cp);
                                if (act == 'dup') {
                                  final messenger = ScaffoldMessenger.of(context);
                                  final cloned = await s.duplicateCustomProgram(cp.id);
                                  if (!mounted) return;
                                  setState(() {});
                                  messenger.showSnackBar(
                                    SnackBar(
                                      content: Text('Berhasil menduplikat "${cp.name}".'),
                                      action: SnackBarAction(
                                        label: 'Buka',
                                        onPressed: () => _openCustomProgram(cloned),
                                      ),
                                    ),
                                  );
                                }
                                if (act == 'edit') _showCreateCustomDialog(existing: cp);
                                if (act == 'sync') _syncProgram('custom', customId: cp.id);
                                if (act == 'del') {
                                  s.deleteCustomProgram(cp.id);
                                  setState(() {});
                                }
                              },
                              itemBuilder: (_) => const [
                                PopupMenuItem(value: 'open', child: Text('Buka Laporan')),
                                PopupMenuItem(value: 'dup', child: Text('Duplikat Program')),
                                PopupMenuItem(value: 'export', child: Text('Ekspor Excel / PDF')),
                                PopupMenuItem(value: 'sync', child: Text('Kirim ke Spreadsheet')),
                                PopupMenuItem(value: 'edit', child: Text('Ubah Nama / Lokasi')),
                                PopupMenuItem(value: 'del', child: Text('Hapus')),
                              ],
                            ),
                            onTap: () => _openCustomProgram(cp),
                          ),
                        );
                      },
                    ),
                ],

                const SizedBox(height: 10),

                // Kartu Restore Cloud untuk Ganti HP / Reinstall APK
                Card(
                  color: Colors.white,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                    side: BorderSide(color: Colors.blue.shade200),
                  ),
                  child: ListTile(
                    leading: CircleAvatar(
                      backgroundColor: Colors.blue.shade50,
                      child: const Icon(Icons.restore_rounded, color: Color(0xFF0B3C7D)),
                    ),
                    title: const Text(
                      'Ganti HP / Pulihkan Data dari Spreadsheet',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13.5),
                    ),
                    subtitle: const Text(
                      'Tarik kembali seluruh data & foto lapangan dari Google Spreadsheet.',
                      style: TextStyle(fontSize: 11.5),
                    ),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: _busyCloud ? null : _openRestoreSheet,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _bcaTile({
    required IconData icon,
    required Color color,
    required String title,
    required String subtitle,
    required VoidCallback onTap,
  }) {
    return Material(
      color: Colors.white,
      elevation: 2,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 8),
          child: Column(
            children: [
              Container(
                padding: const EdgeInsets.all(11),
                decoration: BoxDecoration(
                  color: color.withValues(alpha: 0.12),
                  shape: BoxShape.circle,
                ),
                child: Icon(icon, color: color, size: 26),
              ),
              const SizedBox(height: 8),
              Text(
                title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 13,
                  color: Color(0xFF0B3C7D),
                ),
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 10.5, color: Colors.grey.shade600),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _programStatusCard({
    required String title,
    required String subtitle,
    required Color color,
    required IconData icon,
    required VoidCallback onOpen,
    required VoidCallback onSync,
    required VoidCallback onExport,
    VoidCallback? onDuplicate,
  }) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                CircleAvatar(
                  backgroundColor: color.withValues(alpha: 0.12),
                  child: Icon(icon, color: color),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        subtitle,
                        style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: color,
                      padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 14),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                    onPressed: onOpen,
                    icon: const Icon(Icons.folder_open_rounded, size: 18),
                    label: const Text(
                      'Buka Laporan',
                      maxLines: 1,
                      softWrap: false,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontWeight: FontWeight.w600),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton.filledTonal(
                  tooltip: 'Unduh Excel / PDF',
                  onPressed: onExport,
                  icon: const Icon(Icons.download_rounded),
                ),
                if (onDuplicate != null) ...[
                  const SizedBox(width: 8),
                  IconButton.filledTonal(
                    tooltip: 'Duplikat Laporan',
                    onPressed: onDuplicate,
                    icon: const Icon(Icons.copy_rounded),
                  ),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }
}
