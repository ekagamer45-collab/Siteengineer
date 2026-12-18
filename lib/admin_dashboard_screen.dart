import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'avatar_widget.dart';
import 'custom_report_screen.dart';
import 'crop_screen.dart';
import 'daily_doc_models.dart';
import 'daily_doc_screen.dart';
import 'day_screen.dart';
import 'export_ui.dart';
import 'google_sheets_service.dart';
import 'main.dart' show HomeScreen;
import 'models.dart';
import 'notification_service.dart';
import 'progress_050100_models.dart';
import 'progress_050100_screen.dart';
import 'prototype_send_screen.dart';
import 'rehab_models.dart';
import 'rehab_screens.dart';
import 'submission_photo_gallery.dart';
import 'store.dart';

/// Dashboard Admin untuk memantau kiriman laporan user dari Google Spreadsheet,
/// mengunduh Excel/PDF laporan user, mengelola akun user & password,
/// serta mengatur koneksi Google Spreadsheet (tanpa perlu hosting web).
class AdminDashboardScreen extends StatefulWidget {
  const AdminDashboardScreen({
    super.key,
    required this.store,
    this.onOpenUserMode,
    required this.onLogout,
  });

  final Store store;
  final VoidCallback? onOpenUserMode;
  final VoidCallback onLogout;

  @override
  State<AdminDashboardScreen> createState() => _AdminDashboardScreenState();
}

class _AdminDashboardScreenState extends State<AdminDashboardScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabs;
  late TextEditingController _urlCtrl;
  late TextEditingController _fbUrlCtrl;
  late TextEditingController _fbAuthCtrl;

  String _programFilter = 'all';
  String _userFilter = 'all';
  String _searchQuery = '';
  bool _busy = false;
  String _busyMsg = '';
  bool _showMonitoringCard = true;
  final ScrollController _monitoringScrollCtrl = ScrollController();
  final Map<String, DateTime> _seenTimestamps = {};
  final Set<String> _unreadSubmissionIds = {};
  Timer? _pollTimer;
  String? _connTestMsg;
  bool? _connTestOk;

  Store get s => widget.store;

  void _seedSeenSubmissions() {
    for (final sub in s.cloudSubmissions) {
      if (!s.deletedSubmissionIds.contains(sub.id) &&
          !s.readSubmissionIds.contains(sub.id)) {
        _unreadSubmissionIds.add(sub.id);
      }
    }
  }

  @override
  void initState() {
    super.initState();
    s.addListener(_onStoreChanged);
    final isSuper = s.currentUser?.isSuperAdmin == true;
    _tabs = TabController(length: isSuper ? 3 : 2, vsync: this);
    _urlCtrl = TextEditingController(text: s.appsScriptUrl);
    _fbUrlCtrl = TextEditingController(text: s.firebaseDbUrl);
    _fbAuthCtrl = TextEditingController(text: s.firebaseAuthToken);
    _seedSeenSubmissions();
    _refreshAll(silent: true);
    _pollTimer = Timer.periodic(const Duration(seconds: 4), (_) {
      if (mounted && !_busy) {
        _refreshAll(silent: true);
      }
    });
    _tabs.addListener(() {
      if (_tabs.indexIsChanging && mounted) {
        _refreshAll(silent: true);
      }
    });
  }

  void _onStoreChanged() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    s.removeListener(_onStoreChanged);
    _pollTimer?.cancel();
    _tabs.dispose();
    _urlCtrl.dispose();
    _fbUrlCtrl.dispose();
    _fbAuthCtrl.dispose();
    _monitoringScrollCtrl.dispose();
    super.dispose();
  }

  Future<void> _refreshAll({bool silent = false}) async {
    if (!silent) {
      setState(() {
        _busy = true;
        _busyMsg = 'Menarik data laporan & user dari Google Spreadsheet...';
      });
    }
    final beforeMap = Map<String, DateTime>.from(_seenTimestamps);
    final subRes = await s.fetchCloudSubmissions();
    final usrRes = await s.refreshUsersFromCloud();
    if (!mounted) return;

    final newlyArrived = <CloudSubmission>[];
    for (final sub in s.cloudSubmissions) {
      if (s.deletedSubmissionIds.contains(sub.id) ||
          s.readSubmissionIds.contains(sub.id)) {
        continue;
      }
      _unreadSubmissionIds.add(sub.id);
      final prev = beforeMap[sub.id];
      if (prev == null || sub.updatedAt.isAfter(prev)) {
        newlyArrived.add(sub);
      }
      _seenTimestamps[sub.id] = sub.updatedAt;
    }

    setState(() {
      _busy = false;
      _busyMsg = '';
    });

    if (newlyArrived.isNotEmpty) {
      _showIncomingReportPopup(newlyArrived);
      return;
    }

    if (!silent) {
      final msg = subRes.ok && usrRes.ok
          ? 'Berhasil memuat ${s.cloudSubmissions.length} laporan & ${s.localUsers.length} user.'
          : (subRes.ok ? usrRes.message : subRes.message);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(msg, maxLines: 4, overflow: TextOverflow.ellipsis),
        ),
      );
    }
  }

  void _showIncomingReportPopup(List<CloudSubmission> reports) {
    if (!mounted || reports.isEmpty) return;

    // Ambil seluruh kiriman yang belum diperiksa (agar akumulasi kiriman baru muncul semua)
    final allUnread = s.cloudSubmissions.where((sub) {
      return !s.deletedSubmissionIds.contains(sub.id) &&
          !s.readSubmissionIds.contains(sub.id);
    }).toList();
    final reportsToShow = allUnread.isNotEmpty ? allUnread : reports;

    // Picu notifikasi heads-up melayang di atas layar HP seperti WhatsApp
    NotificationService.instance.showIncomingReportNotification(
      senderName: reports.first.displayName,
      projectName: reports.map((e) => e.programName).toSet().join(' & '),
      count: reportsToShow.length,
    );

    showDialog<void>(
      context: context,
      barrierDismissible: true,
      builder: (ctx) {
        return AlertDialog(
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          titlePadding: const EdgeInsets.fromLTRB(20, 20, 20, 10),
          contentPadding:
              const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
          actionsPadding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
          title: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: Colors.blue.shade50,
                  shape: BoxShape.circle,
                ),
                child: Icon(Icons.mark_email_unread_rounded,
                    color: Colors.blue.shade700, size: 24),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Pesan Masuk!',
                        style: TextStyle(
                            fontWeight: FontWeight.bold, fontSize: 17)),
                    Text(
                      reportsToShow.length == 1
                          ? '1 Laporan Baru Masuk'
                          : '${reportsToShow.length} Laporan Baru Masuk',
                      style: TextStyle(
                          fontSize: 12.5,
                          color: Colors.grey.shade600,
                          fontWeight: FontWeight.normal),
                    ),
                  ],
                ),
              ),
            ],
          ),
          content: SizedBox(
            width: double.maxFinite,
            child: ListView.separated(
              shrinkWrap: true,
              itemCount: reportsToShow.length,
              separatorBuilder: (_, __) => const Divider(height: 12),
              itemBuilder: (_, i) {
                final rep = reportsToShow[i];
                final localTime =
                    rep.updatedAt.toLocal().toString().substring(11, 16);
                return ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: CircleAvatar(
                    backgroundColor: rep.programType == 'rehabilitasi'
                        ? Colors.teal.shade100
                        : Colors.blue.shade100,
                    child: Text(
                      rep.displayName.isNotEmpty
                          ? rep.displayName[0].toUpperCase()
                          : 'U',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        color: rep.programType == 'rehabilitasi'
                            ? Colors.teal.shade900
                            : Colors.blue.shade900,
                      ),
                    ),
                  ),
                  title: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text(
                            rep.displayName,
                            style: const TextStyle(
                                fontWeight: FontWeight.bold, fontSize: 14),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 6, vertical: 2),
                            decoration: BoxDecoration(
                              color: Colors.blue.shade50,
                              borderRadius: BorderRadius.circular(4),
                              border: Border.all(color: Colors.blue.shade200, width: 0.8),
                            ),
                            child: Text(
                              rep.programName.toUpperCase(),
                              style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.bold,
                                  color: Colors.blue.shade900),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 2),
                    ],
                  ),
                  subtitle: Text(
                    '${rep.title.isNotEmpty ? rep.title : rep.programName} • Pukul $localTime WIB (${rep.totalPhotos} foto)',
                    style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
                  ),
                  onTap: () {
                    Navigator.pop(ctx);
                    _openSubmissionEditor(rep);
                  },
                );
              },
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Nanti Saja'),
            ),
            FilledButton.icon(
              onPressed: () {
                Navigator.pop(ctx);
                _tabs.animateTo(0);
                if (reportsToShow.length == 1) {
                  _openSubmissionEditor(reportsToShow.first);
                } else {
                  _openNotificationSheet();
                }
              },
              icon: const Icon(Icons.visibility_rounded, size: 18),
              label: Text(reportsToShow.length == 1
                  ? 'Buka Laporan'
                  : 'Lihat Semua (${reportsToShow.length})'),
            ),
          ],
        );
      },
    );
  }

  void _openNotificationSheet() {
    final unread = s.cloudSubmissions.where((sub) {
      return !s.deletedSubmissionIds.contains(sub.id) &&
          !s.readSubmissionIds.contains(sub.id);
    }).toList();

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => DraggableScrollableSheet(
        initialChildSize: 0.65,
        minChildSize: 0.4,
        maxChildSize: 0.9,
        expand: false,
        builder: (_, scrollController) => Column(
          children: [
            Container(
              margin: const EdgeInsets.only(top: 10, bottom: 8),
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: Colors.grey.shade300,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
              child: Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: Colors.blue.shade50,
                      shape: BoxShape.circle,
                    ),
                    child: Icon(Icons.notifications_active_rounded,
                        color: Colors.blue.shade800, size: 22),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Pemberitahuan Laporan Masuk',
                          style: TextStyle(
                            fontSize: 16.5,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        Text(
                          unread.isEmpty
                              ? 'Tidak ada laporan baru yang belum dibaca'
                              : '${unread.length} kiriman belum diperiksa',
                          style: TextStyle(
                            fontSize: 12.5,
                            color: Colors.grey.shade600,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (unread.isNotEmpty)
                    TextButton(
                      onPressed: () {
                        setState(() {
                          for (final u in unread) {
                            s.markSubmissionRead(u.id);
                          }
                        });
                        Navigator.pop(ctx);
                      },
                      child: const Text('Tandai Semua Dibaca'),
                    ),
                ],
              ),
            ),
            const Divider(height: 1),
            Expanded(
              child: unread.isEmpty
                  ? Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.mark_email_read_outlined,
                              size: 48, color: Colors.grey.shade400),
                          const SizedBox(height: 10),
                          Text(
                            'Semua laporan telah dibaca & diperiksa.',
                            style: TextStyle(color: Colors.grey.shade600),
                          ),
                        ],
                      ),
                    )
                  : ListView.separated(
                      controller: scrollController,
                      padding: const EdgeInsets.symmetric(
                          horizontal: 16, vertical: 10),
                      itemCount: unread.length,
                      separatorBuilder: (_, __) => const Divider(height: 1),
                      itemBuilder: (_, idx) {
                        final sub = unread[idx];
                        final localTime = sub.updatedAt
                            .toLocal()
                            .toString()
                            .substring(11, 16);
                        final dateStr =
                            '${sub.updatedAt.day}/${sub.updatedAt.month}/${sub.updatedAt.year}';
                        final isDailyDoc = sub.programType == 'dok_harian';
                        final is050100 = sub.programType == '0_50_100';
                        final isRehab = sub.programType == 'rehabilitasi';
                        final isCustom = sub.programType == 'custom';

                        return ListTile(
                          contentPadding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 6),
                          leading: CircleAvatar(
                            radius: 20,
                            backgroundColor: isDailyDoc
                                ? Colors.indigo.shade100
                                : (is050100
                                    ? Colors.deepOrange.shade100
                                    : (isRehab
                                        ? Colors.teal.shade100
                                        : (isCustom
                                            ? Colors.purple.shade100
                                            : Colors.blue.shade100))),
                            child: Icon(
                              isDailyDoc
                                  ? Icons.calendar_view_day_rounded
                                  : (is050100
                                      ? Icons.pie_chart_rounded
                                      : (isRehab
                                          ? Icons.build_rounded
                                          : (isCustom
                                              ? Icons.dashboard_customize_rounded
                                              : Icons.apartment_rounded))),
                              size: 20,
                              color: isDailyDoc
                                  ? Colors.indigo.shade900
                                  : (is050100
                                      ? Colors.deepOrange.shade900
                                      : (isRehab
                                          ? Colors.teal.shade900
                                          : (isCustom
                                              ? Colors.purple.shade900
                                              : Colors.blue.shade900))),
                            ),
                          ),
                          title: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Wrap(
                                spacing: 6,
                                runSpacing: 4,
                                crossAxisAlignment: WrapCrossAlignment.center,
                                children: [
                                  Text(
                                    sub.displayName,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: 13.5,
                                    ),
                                  ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 6, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: Colors.blue.shade50,
                                      borderRadius: BorderRadius.circular(4),
                                      border: Border.all(
                                          color: Colors.blue.shade200, width: 0.8),
                                    ),
                                    child: Text(
                                      sub.programName.toUpperCase(),
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w600,
                                        color: Colors.blue.shade900,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 2),
                            ],
                          ),
                          subtitle: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const SizedBox(height: 3),
                              Text(
                                sub.title,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                    fontSize: 12.5,
                                    fontWeight: FontWeight.w500),
                              ),
                              const SizedBox(height: 3),
                              Text(
                                '$dateStr • $localTime WIB • ${sub.totalPhotos} foto',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: Colors.grey.shade600,
                                ),
                              ),
                            ],
                          ),
                          trailing: FilledButton.tonal(
                            onPressed: () {
                              Navigator.pop(ctx);
                              _openSubmissionEditor(sub);
                            },
                            child: const Text('Buka'),
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _openSubmissionEditor(CloudSubmission sub) async {
    String progressText =
        'Memuat data laporan & foto kiriman ${sub.displayName}...';
    StateSetter? dialogSetState;
    bool dialogOpen = true;

    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) {
          dialogSetState = setDlgState;
          return AlertDialog(
            shape:
                RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            content: Row(
              children: [
                const CircularProgressIndicator(),
                const SizedBox(width: 18),
                Expanded(
                  child: Text(
                    progressText,
                    style: const TextStyle(fontSize: 13),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    ).then((_) => dialogOpen = false);

    setState(() {
      _busy = true;
      _busyMsg = progressText;
    });

    CloudResult<int> r;
    try {
      r = await s.restoreSubmissionToLocal(
        sub,
        forceOverwrite: true,
        downloadFromDrive: false,
        onProgress: (m) {
          progressText = m;
          if (mounted) setState(() => _busyMsg = m);
          if (dialogOpen && dialogSetState != null) {
            try {
              dialogSetState!(() {});
            } catch (_) {}
          }
        },
      );
    } catch (e) {
      r = CloudResult(ok: false, message: 'Gagal memuat laporan: $e');
    } finally {
      if (mounted) {
        if (dialogOpen && Navigator.of(context, rootNavigator: true).canPop()) {
          Navigator.of(context, rootNavigator: true).pop();
        }
        setState(() {
          _busy = false;
          _busyMsg = '';
        });
      }
    }

    if (!mounted) return;
    if (!r.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(r.message),
          backgroundColor: Colors.red.shade700,
        ),
      );
      return;
    }

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('Laporan ${sub.programName} berhasil dimuat ke editor.'),
        backgroundColor: Colors.green.shade700,
      ),
    );

    s.activeEditingSubmission = sub;
    try {
      if (sub.programType == 'dok_harian') {
        await Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => DailyDocScreen(store: s)),
        );
      } else if (sub.programType == '0_50_100') {
        await Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => Progress050100Screen(store: s)),
        );
      } else if (sub.programType == 'rehabilitasi') {
        await Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => RehabHomeScreen(store: s)),
        );
      } else if (sub.programType == 'custom') {
        final cp = CustomProgram.fromJson(sub.payloadJson);
        if (cp.templateType == 'revitalisasi') {
          await Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => const HomeScreen()),
          );
        } else if (cp.templateType == 'rehabilitasi') {
          await Navigator.push(
            context,
            MaterialPageRoute(
                builder: (_) => RehabHomeScreen(store: s, customProgram: cp)),
          );
        } else {
          await Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => CustomReportScreen(store: s, program: cp),
            ),
          );
        }
      } else {
        final dayIdx = s.dayIndexFromSubmission(sub);
        if (dayIdx != null) {
          await Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => DayScreen(index: dayIdx)),
          );
        } else {
          await Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => const HomeScreen()),
          );
        }
      }
    } finally {
      s.activeEditingSubmission = null;
      s.endCustomRevitalisasi();
    }
    if (mounted) setState(() {});
  }

  Future<void> _confirmDeleteSubmission(CloudSubmission sub) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Row(
          children: [
            Icon(Icons.delete_forever_rounded,
                color: Colors.red.shade700, size: 26),
            const SizedBox(width: 8),
            const Expanded(
              child: Text(
                'Hapus Kiriman Laporan?',
                style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
              ),
            ),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Apakah Anda yakin ingin menghapus laporan "${sub.title}" dari ${sub.displayName}?',
              style: const TextStyle(fontSize: 13.5),
            ),
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: Colors.amber.shade50,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: Colors.amber.shade300),
              ),
              child: Row(
                children: [
                  Icon(Icons.warning_amber_rounded,
                      size: 18, color: Colors.amber.shade900),
                  const SizedBox(width: 8),
                  const Expanded(
                    child: Text(
                      'Laporan ini akan dihapus dari server cloud (Firebase & Spreadsheet) dan daftar laporan admin.',
                      style: TextStyle(fontSize: 11.5),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Batal'),
          ),
          FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: Colors.red.shade700,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.pop(ctx, true),
            icon: const Icon(Icons.delete_outline_rounded, size: 17),
            label: const Text('Ya, Hapus'),
          ),
        ],
      ),
    );

    if (confirm != true || !mounted) return;

    setState(() {
      _busy = true;
      _busyMsg = 'Menghapus laporan dari Cloud...';
    });

    final res = await s.deleteSubmission(sub.id);

    if (!mounted) return;
    setState(() {
      _busy = false;
      _busyMsg = '';
      _unreadSubmissionIds.remove(sub.id);
      _seenTimestamps.remove(sub.id);
    });

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(res.message),
        backgroundColor: res.ok ? Colors.green.shade700 : Colors.red.shade700,
      ),
    );
  }

  Future<void> _editSubmissionInfoDialog(CloudSubmission sub) async {
    final titleCtrl = TextEditingController(text: sub.title);
    final summaryCtrl = TextEditingController(text: sub.summary);
    int selectedWeek = sub.weekNumber;
    DateTime selectedDate = sub.updatedAt;

    // Deteksi hari saat ini dari label
    String detectedDay = 'Semua';
    for (final h in hariNama) {
      if (sub.dayLabels.any((l) => l.toLowerCase().contains(h.toLowerCase())) ||
          sub.summary.toLowerCase().contains(h.toLowerCase())) {
        detectedDay = h;
        break;
      }
    }
    String selectedDay = detectedDay;

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          title: Row(
            children: [
              Icon(Icons.edit_note_rounded,
                  color: Colors.indigo.shade700, size: 26),
              const SizedBox(width: 8),
              const Expanded(
                child: Text(
                  'Ubah Informasi Laporan',
                  style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
                ),
              ),
            ],
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Pengirim: ${sub.displayName} • Program: ${sub.programName}',
                  style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: titleCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Judul Laporan / Sekolah / Proyek',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    const Text('Minggu ke: ',
                        style: TextStyle(
                            fontSize: 13, fontWeight: FontWeight.w600)),
                    const SizedBox(width: 8),
                    DropdownButton<int>(
                      value: selectedWeek,
                      items: List.generate(52, (i) => i + 1).map((w) {
                        return DropdownMenuItem(
                            value: w, child: Text('Minggu $w'));
                      }).toList(),
                      onChanged: (v) {
                        if (v != null) setDlgState(() => selectedWeek = v);
                      },
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    const Text('Hari Laporan: ',
                        style: TextStyle(
                            fontSize: 13, fontWeight: FontWeight.w600)),
                    const SizedBox(width: 8),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: selectedDay,
                        isDense: true,
                        decoration: const InputDecoration(
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                        items: [
                          const DropdownMenuItem(
                              value: 'Semua', child: Text('Semua Hari (Mingguan)')),
                          for (final h in hariNama)
                            DropdownMenuItem(value: h, child: Text('Hari $h')),
                        ],
                        onChanged: (v) {
                          if (v != null) setDlgState(() => selectedDay = v);
                        },
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    const Text('Tanggal Laporan: ',
                        style: TextStyle(
                            fontSize: 13, fontWeight: FontWeight.w600)),
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton.icon(
                        icon: const Icon(Icons.calendar_today_rounded, size: 16),
                        label: Text(
                          '${selectedDate.day.toString().padLeft(2, '0')}/${selectedDate.month.toString().padLeft(2, '0')}/${selectedDate.year}',
                          style: const TextStyle(fontSize: 12.5),
                        ),
                        onPressed: () async {
                          final picked = await showDatePicker(
                            context: context,
                            initialDate: selectedDate,
                            firstDate: DateTime(2020),
                            lastDate: DateTime(2035),
                          );
                          if (picked != null) {
                            setDlgState(() => selectedDate = picked);
                          }
                        },
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: summaryCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'Ringkasan / Catatan Admin',
                    hintText: 'Misal: Disetujui, perbaikan hari/tanggal...',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Batal'),
            ),
            FilledButton.icon(
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFF0B3C7D),
                foregroundColor: Colors.white,
              ),
              onPressed: () {
                if (titleCtrl.text.trim().isEmpty) return;
                Navigator.pop(ctx, true);
              },
              icon: const Icon(Icons.save_rounded, size: 17),
              label: const Text('Simpan Perubahan'),
            ),
          ],
        ),
      ),
    );

    if (saved != true || !mounted) return;

    setState(() {
      _busy = true;
      _busyMsg = 'Menyimpan perubahan informasi laporan...';
    });

    final String dayFolderLabel = selectedDay == 'Semua'
        ? 'Minggu_$selectedWeek'
        : Store.formatDriveDayFolderName(selectedDate);

    final res = await s.updateSubmissionInfo(
      submissionId: sub.id,
      title: titleCtrl.text,
      summary: summaryCtrl.text,
      weekNumber: selectedWeek,
      dayLabel: dayFolderLabel,
      newDate: selectedDate,
    );

    if (!mounted) return;
    setState(() {
      _busy = false;
      _busyMsg = '';
    });

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(res.message),
        backgroundColor: res.ok ? Colors.green.shade700 : Colors.red.shade700,
      ),
    );
  }

  Future<void> _exportSubmission(CloudSubmission sub) async {
    setState(() {
      _busy = true;
      _busyMsg = 'Menyiapkan foto dokumentasi...';
    });
    String photoPath = '';
    try {
      photoPath = await s.downloadSubmissionPhotosToTemp(
        sub,
        onProgress: (m) {
          if (mounted) setState(() => _busyMsg = m);
        },
      );
    } finally {
      if (mounted) {
        setState(() {
          _busy = false;
          _busyMsg = '';
        });
      }
    }
    if (!mounted) return;

    final isDailyDoc = sub.programType == 'dok_harian';
    final is050100 = sub.programType == '0_50_100';
    final isCustomFree = sub.programType == 'custom' &&
        (sub.payloadJson['templateType'] == 'custom' ||
            sub.payloadJson['customData'] != null);
    final isRehab = sub.programType == 'rehabilitasi' ||
        (sub.programType == 'custom' &&
            (sub.payloadJson['templateType'] == 'rehabilitasi'));

    await showCanvaExportSheet(
      context,
      title: 'Ekspor ${sub.programName}',
      subtitle: '${sub.title} • Pengirim: ${sub.displayName}',
      photoCount: sub.totalPhotos,
      onBuildXlsx: (size) {
        if (isDailyDoc) {
          final p = DailyDocProject.fromJson(sub.payloadJson);
          return s.exportDailyDocXlsx(
            size: size,
            overrideProject: p,
            overridePhotoDir: photoPath,
          );
        } else if (is050100) {
          final p = Progress050100Project.fromJson(sub.payloadJson);
          return s.exportProgress050100Xlsx(
            size: size,
            overrideProject: p,
            overridePhotoDir: photoPath,
          );
        } else if (isCustomFree) {
          final cp = CustomProgram.fromJson(sub.payloadJson);
          return s.exportCustomXlsx(
            cp,
            size: size,
            overridePhotoDir: photoPath,
          );
        } else if (isRehab) {
          final rp = sub.programType == 'custom'
              ? RehabProject.fromJson(
                  Map<String, dynamic>.from(
                    sub.payloadJson['rehabilitasiData'] as Map? ?? {},
                  ),
                )
              : RehabProject.fromJson(sub.payloadJson);
          return s.exportRehabXlsx(
            size: size,
            overrideProject: rp,
            overridePhotoDir: photoPath,
          );
        } else {
          final p = sub.programType == 'custom'
              ? Project.fromJson(
                  Map<String, dynamic>.from(
                    sub.payloadJson['revitalisasiData'] as Map? ?? {},
                  ),
                )
              : Project.fromJson(sub.payloadJson);
          return s.exportXlsx(
            size: size,
            overrideProject: p,
            overridePhotoDir: photoPath,
          );
        }
      },
      onBuildPdf: (size) {
        if (isDailyDoc) {
          final p = DailyDocProject.fromJson(sub.payloadJson);
          return s.exportDailyDocPdf(
            size: size,
            overrideProject: p,
            overridePhotoDir: photoPath,
          );
        } else if (is050100) {
          final p = Progress050100Project.fromJson(sub.payloadJson);
          return s.exportProgress050100Pdf(
            size: size,
            overrideProject: p,
            overridePhotoDir: photoPath,
          );
        } else if (isCustomFree) {
          final cp = CustomProgram.fromJson(sub.payloadJson);
          return s.exportCustomPdf(
            cp,
            size: size,
            overridePhotoDir: photoPath,
          );
        } else if (isRehab) {
          final rp = sub.programType == 'custom'
              ? RehabProject.fromJson(
                  Map<String, dynamic>.from(
                    sub.payloadJson['rehabilitasiData'] as Map? ?? {},
                  ),
                )
              : RehabProject.fromJson(sub.payloadJson);
          return s.exportRehabPdf(
            size: size,
            overrideProject: rp,
            overridePhotoDir: photoPath,
          );
        } else {
          final p = sub.programType == 'custom'
              ? Project.fromJson(
                  Map<String, dynamic>.from(
                    sub.payloadJson['revitalisasiData'] as Map? ?? {},
                  ),
                )
              : Project.fromJson(sub.payloadJson);
          return s.exportPdf(
            size: size,
            overrideProject: p,
            overridePhotoDir: photoPath,
          );
        }
      },
    );
  }

  void _showAvatarPreview(
    BuildContext context,
    String avatarType,
    String avatarBase64,
  ) {
    final Widget image = avatarType == 'custom' && avatarBase64.isNotEmpty
        ? Image.memory(base64Decode(avatarBase64), fit: BoxFit.contain)
        : UserAvatar(
            user: AppUser(
              id: 'preview',
              username: '',
              password: '',
              displayName: '',
              avatarType: avatarType,
              avatarBase64: avatarBase64,
            ),
            radius: 100,
          );
    showDialog<void>(
      context: context,
      builder: (ctx) => Dialog.fullscreen(
        backgroundColor: Colors.black,
        child: Stack(
          children: [
            Center(
              child: InteractiveViewer(
                minScale: 0.5,
                maxScale: 5,
                child: image,
              ),
            ),
            Positioned(
              top: 12,
              right: 12,
              child: SafeArea(
                child: IconButton.filledTonal(
                  onPressed: () => Navigator.pop(ctx),
                  icon: const Icon(Icons.close),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _showUserEditor({AppUser? existing}) async {
    final uname = TextEditingController(text: existing?.username ?? '');
    final pwd = TextEditingController(text: existing?.password ?? '');
    final name = TextEditingController(text: existing?.displayName ?? '');
    String role = existing?.role ?? 'user';
    bool active = existing?.active ?? true;
    String avatarType = existing?.avatarType ?? 'male';
    String avatarBase64 = existing?.avatarBase64 ?? '';
    final allowed = <String>{
      ...(existing?.allowedPrograms ??
          ['revitalisasi', 'rehabilitasi', 'dok_harian', '0_50_100', 'custom']),
    };

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) {
          final previewUser = AppUser(
            id: 'preview',
            username: uname.text,
            password: pwd.text,
            displayName: name.text,
            avatarType: avatarType,
            avatarBase64: avatarBase64,
          );
          return AlertDialog(
            title:
                Text(existing == null ? 'Tambah Akun User' : 'Edit Akun User'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Column(
                      children: [
                        UserAvatar(user: previewUser, radius: 34),
                        const SizedBox(height: 8),
                        TextButton.icon(
                          onPressed: () => _showAvatarPreview(
                            ctx,
                            avatarType,
                            avatarBase64,
                          ),
                          icon: const Icon(Icons.zoom_in, size: 18),
                          label: const Text('Lihat pratinjau'),
                        ),
                        SegmentedButton<String>(
                          showSelectedIcon: false,
                          segments: const [
                            ButtonSegment(
                              value: 'male',
                              label: Text('Cowok',
                                  style: TextStyle(fontSize: 11.5)),
                              icon: Icon(Icons.face, size: 16),
                            ),
                            ButtonSegment(
                              value: 'female',
                              label: Text('Cewek',
                                  style: TextStyle(fontSize: 11.5)),
                              icon: Icon(Icons.face_3, size: 16),
                            ),
                            ButtonSegment(
                              value: 'custom',
                              label: Text('Galeri',
                                  style: TextStyle(fontSize: 11.5)),
                              icon:
                                  Icon(Icons.photo_library_outlined, size: 16),
                            ),
                          ],
                          selected: {avatarType},
                          onSelectionChanged: (sel) async {
                            final pickedType = sel.first;
                            if (pickedType == 'custom') {
                              final imgFile = await ImagePicker().pickImage(
                                source: ImageSource.gallery,
                                maxWidth: 2400,
                                maxHeight: 2400,
                                imageQuality: 95,
                              );
                              if (!ctx.mounted) return;
                              if (imgFile != null) {
                                final bytes = await imgFile.readAsBytes();
                                if (!ctx.mounted) return;
                                final crop = await PhotoCropDialog.show(
                                  ctx,
                                  rawBytes: bytes,
                                  aspect: 1,
                                  title: 'Pangkas Foto Profil',
                                );
                                if (crop == null || !ctx.mounted) return;
                                final b64 =
                                    encodeAvatarThumbnail(bytes, crop: crop);
                                if (b64.isNotEmpty) {
                                  setDlg(() {
                                    avatarType = 'custom';
                                    avatarBase64 = b64;
                                  });
                                }
                              }
                            } else {
                              setDlg(() => avatarType = pickedType);
                            }
                          },
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: name,
                    decoration:
                        const InputDecoration(labelText: 'Nama Lengkap'),
                  ),
                  TextField(
                    controller: uname,
                    decoration:
                        const InputDecoration(labelText: 'Username Login'),
                  ),
                  TextField(
                    controller: pwd,
                    decoration: const InputDecoration(labelText: 'Password'),
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    initialValue:
                        const ['user', 'admin', 'superadmin'].contains(role)
                            ? role
                            : 'user',
                    decoration:
                        const InputDecoration(labelText: 'Peran (Role Akun)'),
                    items: const [
                      DropdownMenuItem(
                        value: 'user',
                        child: Text('User (Pelaksana Lapangan)'),
                      ),
                      DropdownMenuItem(
                        value: 'admin',
                        child: Text('Admin (Monitoring Laporan)'),
                      ),
                      DropdownMenuItem(
                        value: 'superadmin',
                        child: Text('Superadmin (Kelola Akun & Cloud)'),
                      ),
                    ],
                    onChanged: (v) => setDlg(() => role = v ?? 'user'),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Akses Menu Dashboard User:',
                    style:
                        TextStyle(fontSize: 12.5, fontWeight: FontWeight.bold),
                  ),
                  CheckboxListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Revitalisasi'),
                    value: allowed.contains('revitalisasi'),
                    onChanged: (v) => setDlg(
                      () => v == true
                          ? allowed.add('revitalisasi')
                          : allowed.remove('revitalisasi'),
                    ),
                  ),
                  CheckboxListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Rehabilitasi'),
                    value: allowed.contains('rehabilitasi'),
                    onChanged: (v) => setDlg(
                      () => v == true
                          ? allowed.add('rehabilitasi')
                          : allowed.remove('rehabilitasi'),
                    ),
                  ),
                  CheckboxListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Dokumentasi Harian'),
                    value: allowed.contains('dok_harian'),
                    onChanged: (v) => setDlg(
                      () => v == true
                          ? allowed.add('dok_harian')
                          : allowed.remove('dok_harian'),
                    ),
                  ),
                  CheckboxListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: const Text('0 50 100'),
                    value: allowed.contains('0_50_100'),
                    onChanged: (v) => setDlg(
                      () => v == true
                          ? allowed.add('0_50_100')
                          : allowed.remove('0_50_100'),
                    ),
                  ),
                  CheckboxListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Menu Custom'),
                    value: allowed.contains('custom'),
                    onChanged: (v) => setDlg(
                      () => v == true
                          ? allowed.add('custom')
                          : allowed.remove('custom'),
                    ),
                  ),
                  SwitchListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Status Akun Aktif'),
                    value: active,
                    onChanged: (v) => setDlg(() => active = v),
                  ),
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
          );
        },
      ),
    );

    if (ok == true && uname.text.trim().isNotEmpty && pwd.text.isNotEmpty) {
      final user = AppUser(
        id: existing?.id ?? 'usr-${DateTime.now().millisecondsSinceEpoch}',
        username: uname.text.trim(),
        password: pwd.text,
        displayName:
            name.text.trim().isEmpty ? uname.text.trim() : name.text.trim(),
        role: role,
        allowedPrograms: allowed.toList(),
        active: active,
        avatarType: avatarType,
        avatarBase64: avatarBase64,
      );
      setState(() {
        _busy = true;
        _busyMsg = 'Menyimpan akun user ke Spreadsheet...';
      });
      final res = await s.upsertUser(user);
      if (!mounted) return;
      setState(() {
        _busy = false;
        _busyMsg = '';
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.message)),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = s.currentUser;
    final isSuper = user?.isSuperAdmin == true;
    final hasCloud =
        s.sheetsService.isValidUrl(s.appsScriptUrl) || s.isFirebaseConfigured;
    final unreadCount = _unreadSubmissionIds.length;
    return Scaffold(
      appBar: AppBar(
        backgroundColor:
            isSuper ? const Color(0xFF1A237E) : const Color(0xFF062C65),
        foregroundColor: Colors.white,
        titleSpacing: 10,
        title: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: () async {
            await showUserProfileBiodataDialog(
              context,
              user,
              isCloudConnected: hasCloud,
              store: s,
              extraInfo:
                  '${s.localUsers.length} akun • ${s.cloudSubmissions.length} laporan masuk',
            );
            if (mounted) setState(() {});
          },
          child: Row(
            children: [
              UserAvatar(user: user, radius: 17),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      isSuper ? 'Superadmin Panel' : 'Admin Monitoring',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 15.5,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    Text(
                      '${user?.displayName ?? (isSuper ? 'Superadmin' : 'Administrator')} (Biodata)',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style:
                          const TextStyle(fontSize: 11, color: Colors.white70),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        actions: [
          IconButton(
            tooltip: 'Uji Prototype (Kirim ke Admin)',
            visualDensity: VisualDensity.compact,
            onPressed: () {
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => PrototypeSendScreen(store: s),
                ),
              );
            },
            icon: const Icon(Icons.science_outlined, size: 22),
          ),
          IconButton(
            tooltip: 'Notifikasi Laporan Masuk',
            visualDensity: VisualDensity.compact,
            onPressed: _openNotificationSheet,
            icon: Badge(
              isLabelVisible: unreadCount > 0,
              label: Text('$unreadCount'),
              backgroundColor: Colors.redAccent,
              child: const Icon(Icons.notifications_rounded, size: 22),
            ),
          ),
          IconButton(
            tooltip: 'Muat Ulang dari Spreadsheet',
            visualDensity: VisualDensity.compact,
            onPressed: _busy ? null : _refreshAll,
            icon: const Icon(Icons.refresh_rounded, size: 22),
          ),
          IconButton(
            tooltip: 'Keluar',
            visualDensity: VisualDensity.compact,
            onPressed: widget.onLogout,
            icon: const Icon(Icons.logout_rounded, size: 22),
          ),
        ],
        bottom: TabBar(
          controller: _tabs,
          labelColor: Colors.white,
          unselectedLabelColor: Colors.white70,
          indicatorColor: Colors.amberAccent,
          labelPadding: const EdgeInsets.symmetric(horizontal: 4),
          labelStyle:
              const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
          tabs: [
            Tab(
              icon: Badge(
                isLabelVisible: unreadCount > 0,
                label: Text('$unreadCount'),
                backgroundColor: Colors.amber.shade700,
                child: const Icon(Icons.inbox_rounded, size: 20),
              ),
              child: const FittedBox(
                fit: BoxFit.scaleDown,
                child: Text('Laporan Masuk'),
              ),
            ),
            if (isSuper)
              Tab(
                icon: Badge(
                  isLabelVisible: s.localUsers.any((u) => !u.active),
                  label: Text('${s.localUsers.where((u) => !u.active).length}'),
                  backgroundColor: Colors.orange.shade700,
                  child: const Icon(Icons.manage_accounts_rounded, size: 20),
                ),
                child: const FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text('Kelola Akun'),
                ),
              ),
            Tab(
              icon: const Icon(Icons.cloud_done_rounded, size: 20),
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(isSuper ? 'Cloud & Firebase' : 'Status Cloud'),
              ),
            ),
          ],
        ),
      ),
      body: Column(
        children: [
          if (_busy)
            LinearProgressIndicator(
              minHeight: 3,
              backgroundColor: Colors.blue.shade100,
            ),
          if (_busy && _busyMsg.isNotEmpty)
            Container(
              width: double.infinity,
              color: Colors.blue.shade50,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
              child: Text(
                _busyMsg,
                style: TextStyle(fontSize: 12, color: Colors.blue.shade900),
              ),
            ),
          Expanded(
            child: TabBarView(
              controller: _tabs,
              children: [
                _buildSubmissionsTab(),
                if (isSuper) _buildUsersTab(),
                _buildSpreadsheetTab(),
              ],
            ),
          ),
        ],
      ),
    );
  }

  bool _isSameLocalDay(DateTime a, DateTime b) {
    final la = a.toLocal();
    final lb = b.toLocal();
    return la.year == lb.year && la.month == lb.month && la.day == lb.day;
  }

  Widget _buildMonitoringCard(List<CloudSubmission> all) {
    final now = DateTime.now();
    final todaySubs =
        all.where((sub) => _isSameLocalDay(sub.updatedAt, now)).toList();

    final fieldUsers =
        s.localUsers.where((u) => u.active && !u.isAdmin).toList();
    final submittedUserIds = <String>{
      for (final sub in todaySubs) sub.userId,
    };
    final submittedUsernames = <String>{
      for (final sub in todaySubs) sub.username.toLowerCase(),
    };

    final sentUsers = <({AppUser user, CloudSubmission latest})>[];
    final missingUsers = <AppUser>[];

    for (final u in fieldUsers) {
      final matching = todaySubs
          .where(
            (sub) =>
                sub.userId == u.id ||
                sub.username.toLowerCase() == u.username.toLowerCase(),
          )
          .toList()
        ..sort((a, b) => b.updatedAt.compareTo(a.updatedAt));
      if (matching.isNotEmpty) {
        sentUsers.add((user: u, latest: matching.first));
      } else {
        missingUsers.add(u);
      }
    }

    // Sertakan pengirim hari ini yang mungkin belum ada di daftar lokal.
    final extraSenders = todaySubs
        .where(
          (sub) =>
              !submittedUserIds.contains(sub.userId) &&
              !submittedUsernames.contains(sub.username.toLowerCase()),
        )
        .toList();
    final dateStr =
        '${now.day.toString().padLeft(2, '0')}/${now.month.toString().padLeft(2, '0')}/${now.year}';

    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 2),
      child: Card(
        color: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: Colors.blue.shade200),
        ),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              InkWell(
                onTap: () =>
                    setState(() => _showMonitoringCard = !_showMonitoringCard),
                child: Row(
                  children: [
                    CircleAvatar(
                      radius: 16,
                      backgroundColor: Colors.blue.shade50,
                      child: const Icon(
                        Icons.analytics_rounded,
                        size: 18,
                        color: Color(0xFF0B3C7D),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Monitoring Kiriman Hari Ini ($dateStr)',
                            style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 13,
                              color: Color(0xFF0B3C7D),
                            ),
                          ),
                          Text(
                            '${sentUsers.length + extraSenders.length} sudah kirim • ${missingUsers.length} belum kirim (${todaySubs.length} total laporan)',
                            style: TextStyle(
                              fontSize: 11.5,
                              color: Colors.grey.shade700,
                            ),
                          ),
                        ],
                      ),
                    ),
                    Icon(
                      _showMonitoringCard
                          ? Icons.expand_less_rounded
                          : Icons.expand_more_rounded,
                    ),
                  ],
                ),
              ),
              if (_unreadSubmissionIds.isNotEmpty) ...[
                const SizedBox(height: 8),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                  decoration: BoxDecoration(
                    color: Colors.amber.shade50,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: Colors.amber.shade400),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        Icons.notifications_active_rounded,
                        size: 18,
                        color: Colors.amber.shade900,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Ada ${_unreadSubmissionIds.length} laporan baru / diperbarui hari ini.',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: Colors.amber.shade900,
                          ),
                        ),
                      ),
                      TextButton(
                        onPressed: () {
                          setState(() {
                            s.readSubmissionIds.addAll(_unreadSubmissionIds);
                            _unreadSubmissionIds.clear();
                          });
                          s.saveAuthConfig();
                        },
                        child: const Text('Tandai Dibaca',
                            style: TextStyle(fontSize: 11.5)),
                      ),
                    ],
                  ),
                ),
              ],
              if (_showMonitoringCard) ...[
                const SizedBox(height: 8),
                const Divider(height: 1, thickness: 1),
                const SizedBox(height: 8),
                ConstrainedBox(
                  constraints: BoxConstraints(
                    maxHeight: (MediaQuery.of(context).size.height * 0.42)
                        .clamp(180.0, 360.0),
                  ),
                  child: Scrollbar(
                    controller: _monitoringScrollCtrl,
                    thumbVisibility: true,
                    child: SingleChildScrollView(
                      controller: _monitoringScrollCtrl,
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.only(right: 8, bottom: 4),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Sudah Kirim Hari Ini (${sentUsers.length})',
                            style: TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 11.5,
                              color: Colors.green.shade800,
                            ),
                          ),
                          const SizedBox(height: 4),
                          if (sentUsers.isEmpty)
                            Text(
                              'Belum ada pelaksana yang mengirim data hari ini.',
                              style: TextStyle(
                                  fontSize: 11.5, color: Colors.grey.shade600),
                            )
                          else
                            Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: [
                                for (final entry in sentUsers)
                                  ActionChip(
                                    visualDensity: VisualDensity.compact,
                                    backgroundColor: Colors.green.shade50,
                                    side: BorderSide(
                                        color: Colors.green.shade300),
                                    avatar: Icon(
                                      Icons.check_circle_rounded,
                                      size: 15,
                                      color: Colors.green.shade700,
                                    ),
                                    label: Text(
                                      '${entry.user.displayName} (${entry.latest.updatedAt.toLocal().toString().substring(11, 16)})',
                                      style: TextStyle(
                                        fontSize: 11.5,
                                        color: Colors.green.shade900,
                                      ),
                                    ),
                                    onPressed: () => setState(
                                      () => _userFilter = entry.user.username,
                                    ),
                                  ),
                              ],
                            ),
                          const SizedBox(height: 10),
                          Text(
                            'Belum Kirim Hari Ini (${missingUsers.length})',
                            style: TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 11.5,
                              color: Colors.deepOrange.shade800,
                            ),
                          ),
                          const SizedBox(height: 4),
                          if (missingUsers.isEmpty)
                            Text(
                              'Semua pelaksana aktif sudah mengirim data hari ini.',
                              style: TextStyle(
                                  fontSize: 11.5, color: Colors.green.shade700),
                            )
                          else
                            Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: [
                                for (final u in missingUsers)
                                  ActionChip(
                                    visualDensity: VisualDensity.compact,
                                    backgroundColor: Colors.red.shade50,
                                    side:
                                        BorderSide(color: Colors.red.shade200),
                                    avatar: Icon(
                                      Icons.schedule_rounded,
                                      size: 15,
                                      color: Colors.red.shade700,
                                    ),
                                    label: Text(
                                      '${u.displayName} (@${u.username})',
                                      style: TextStyle(
                                        fontSize: 11.5,
                                        color: Colors.red.shade900,
                                      ),
                                    ),
                                    onPressed: () =>
                                        showUserProfileBiodataDialog(
                                      context,
                                      u,
                                      isCloudConnected: s.sheetsService
                                          .isValidUrl(s.appsScriptUrl),
                                      store: s,
                                      extraInfo:
                                          'Status hari ini: Belum mengirim laporan',
                                    ),
                                  ),
                              ],
                            ),
                          const SizedBox(height: 14),
                          Center(
                            child: FilledButton.tonalIcon(
                              style: FilledButton.styleFrom(
                                backgroundColor: Colors.blue.shade50,
                                foregroundColor: const Color(0xFF0B3C7D),
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 20, vertical: 8),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(20),
                                  side: BorderSide(color: Colors.blue.shade200),
                                ),
                              ),
                              icon: const Icon(Icons.keyboard_arrow_up_rounded,
                                  size: 20),
                              label: const Text(
                                'Tutup Monitoring',
                                style: TextStyle(
                                    fontWeight: FontWeight.bold, fontSize: 12),
                              ),
                              onPressed: () =>
                                  setState(() => _showMonitoringCard = false),
                            ),
                          ),
                          const SizedBox(height: 6),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildMergedStatusCard() {
    return Card(
      color: const Color(0xFFF0FDF4),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: const BorderSide(color: Color(0xFF86EFAC), width: 1.2),
      ),
      child: const ListTile(
        leading:
            Icon(Icons.verified_rounded, color: Color(0xFF16A34A), size: 28),
        title: Text(
          'Spreadsheet Resmi: "Siteengineer" (Tersinkron)',
          style: TextStyle(
              fontWeight: FontWeight.bold,
              fontSize: 13.5,
              color: Color(0xFF14532D)),
        ),
        subtitle: Text(
          'Seluruh data terpusat di satu spreadsheet master resmi "Siteengineer". Tidak ada duplikasi data.',
          style: TextStyle(fontSize: 11.5, color: Color(0xFF166534)),
        ),
      ),
    );
  }

  Widget _buildOrganizeDriveCard() {
    return Card(
      elevation: 0,
      color: const Color(0xFFEFF6FF),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: const BorderSide(color: Color(0xFF93C5FD), width: 1.2),
      ),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Row(
              children: [
                Icon(Icons.drive_file_move_rounded,
                    color: Color(0xFF1D4ED8), size: 24),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Penyusunan Rapi Folder Google Drive',
                    style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 13.5,
                        color: Color(0xFF1E3A8A)),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            const Text(
              'Otomatis menyusun seluruh folder dan berkas lama di Google Drive ke struktur bertingkat yang rapi:\n'
              'LaporanHarian > Revitalisasi / Rehabilitasi / Custom > Hari, Tanggal > User > Dokumen / Foto.',
              style: TextStyle(fontSize: 11.5, color: Color(0xFF1E40AF)),
            ),
            const SizedBox(height: 10),
            FilledButton.icon(
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFF1D4ED8),
                padding: const EdgeInsets.symmetric(vertical: 10),
              ),
              icon: const Icon(Icons.cleaning_services_rounded, size: 18),
              label: const Text('Rapikan Folder Drive Sekarang',
                  style:
                      TextStyle(fontSize: 12.5, fontWeight: FontWeight.bold)),
              onPressed: _organizeGoogleDriveFolders,
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _organizeGoogleDriveFolders() async {
    if (!s.sheetsService.isValidUrl(s.appsScriptUrl)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: Text('URL Google Apps Script belum terpasang.')),
      );
      return;
    }

    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Rapikan Folder Google Drive?'),
        content: const Text(
          'Sistem akan memindahkan seluruh folder lama yang berantakan di Google Drive ke struktur resmi bertingkat:\n\n'
          'LaporanHarian > [Program] > [Tanggal] > [User] > [Dokumen / Foto]\n\n'
          'Seluruh foto dan berkas laporan tetap utuh dan aman.',
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Batal')),
          FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Ya, Rapikan')),
        ],
      ),
    );
    if (confirm != true) return;

    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => const AlertDialog(
        content: Row(
          children: [
            CircularProgressIndicator(),
            SizedBox(width: 16),
            Expanded(
                child: Text('Sedang menyusun dan merapikan Google Drive...')),
          ],
        ),
      ),
    );

    final res = await s.sheetsService.organizeDriveFolders(s.appsScriptUrl);
    if (mounted) Navigator.pop(context);

    if (!mounted) return;
    if (res.ok) {
      showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Row(
            children: [
              Icon(Icons.check_circle_rounded, color: Colors.green),
              SizedBox(width: 8),
              Text('Drive Berhasil Dirapikan!'),
            ],
          ),
          content: Text(res.message.isNotEmpty
              ? res.message
              : (res.data ??
                  'Seluruh folder Google Drive telah berhasil disusun rapi!')),
          actions: [
            FilledButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Tutup'),
            ),
          ],
        ),
      );
    } else {
      showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Perhatian'),
          content: Text(res.message.isNotEmpty
              ? res.message
              : 'Gagal merapikan Google Drive. Pastikan script Code.gs terbaru telah disimpan di Apps Script spreadsheet.'),
          actions: [
            TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('Tutup')),
          ],
        ),
      );
    }
  }

  Widget _buildSubmissionsTab() {
    final all = s.cloudSubmissions;
    final filtered = all.where((sub) {
      if (_programFilter != 'all' && sub.programType != _programFilter) {
        return false;
      }
      if (_userFilter != 'all' && sub.username != _userFilter) {
        return false;
      }
      if (_searchQuery.trim().isNotEmpty) {
        final q = _searchQuery.trim().toLowerCase();
        if (!sub.title.toLowerCase().contains(q) &&
            !sub.displayName.toLowerCase().contains(q) &&
            !sub.programName.toLowerCase().contains(q)) {
          return false;
        }
      }
      return true;
    }).toList();

    final senderNames = <String>{
      for (final x in all)
        if (x.username.isNotEmpty) x.username,
    }.toList()
      ..sort();

    return Column(
      children: [
        _buildMonitoringCard(all),
        // Bar Filter Pilihan Admin
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 6),
          child: Column(
            children: [
              TextField(
                decoration: InputDecoration(
                  hintText: 'Cari nama sekolah, pekerjaan, atau pelaksana…',
                  prefixIcon: const Icon(Icons.search),
                  isDense: true,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                onChanged: (v) => setState(() => _searchQuery = v),
              ),
              const SizedBox(height: 8),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    for (final entry in const [
                      ('all', 'Semua Program'),
                      ('revitalisasi', 'Revitalisasi'),
                      ('rehabilitasi', 'Rehabilitasi'),
                      ('custom', 'Custom'),
                    ])
                      Padding(
                        padding: const EdgeInsets.only(right: 6),
                        child: ChoiceChip(
                          label: Text(entry.$2),
                          selected: _programFilter == entry.$1,
                          onSelected: (_) =>
                              setState(() => _programFilter = entry.$1),
                        ),
                      ),
                    const SizedBox(width: 6),
                    DropdownButton<String>(
                      value: senderNames.contains(_userFilter)
                          ? _userFilter
                          : 'all',
                      items: [
                        const DropdownMenuItem(
                          value: 'all',
                          child: Text('Semua User'),
                        ),
                        for (final u in senderNames)
                          DropdownMenuItem(value: u, child: Text('@$u')),
                      ],
                      onChanged: (v) =>
                          setState(() => _userFilter = v ?? 'all'),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: filtered.isEmpty
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.cloud_queue_rounded,
                            size: 52, color: Colors.grey),
                        const SizedBox(height: 10),
                        Text(
                          s.sheetsService.isValidUrl(s.appsScriptUrl)
                              ? 'Belum ada laporan masuk yang cocok dengan filter.'
                              : 'Hubungkan URL Google Spreadsheet di tab "Spreadsheet" untuk menarik laporan user secara otomatis.',
                          textAlign: TextAlign.center,
                          style: TextStyle(color: Colors.grey.shade700),
                        ),
                        const SizedBox(height: 10),
                        FilledButton.icon(
                          onPressed: _busy ? null : _refreshAll,
                          icon: const Icon(Icons.refresh),
                          label: const Text('Tarik Data dari Spreadsheet'),
                        ),
                      ],
                    ),
                  ),
                )
              : ListView.builder(
                  padding: const EdgeInsets.all(12),
                  itemCount: filtered.length,
                  itemBuilder: (_, i) {
                    final sub = filtered[i];
                    final isToday =
                        _isSameLocalDay(sub.updatedAt, DateTime.now());
                    final isUnread = _unreadSubmissionIds.contains(sub.id);
                    return Card(
                      margin: const EdgeInsets.only(bottom: 10),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                        side: isUnread
                            ? BorderSide(
                                color: Colors.amber.shade600, width: 1.4)
                            : BorderSide.none,
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Wrap(
                              spacing: 6,
                              runSpacing: 4,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 8, vertical: 3),
                                  decoration: BoxDecoration(
                                    color: Colors.blue.shade50,
                                    borderRadius: BorderRadius.circular(6),
                                    border: Border.all(
                                        color: Colors.blue.shade200, width: 0.8),
                                  ),
                                  child: Text(
                                    sub.programName.toUpperCase(),
                                    style: TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.bold,
                                      color: Colors.blue.shade900,
                                    ),
                                  ),
                                ),
                                if (sub.title.contains('Susulan') ||
                                    sub.summary.contains('SUSULAN'))
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 7, vertical: 3),
                                    decoration: BoxDecoration(
                                      color: Colors.orange.shade100,
                                      borderRadius: BorderRadius.circular(6),
                                      border: Border.all(
                                          color: Colors.orange.shade400,
                                          width: 0.8),
                                    ),
                                    child: Text(
                                      'TERLAMBAT / SUSULAN',
                                      style: TextStyle(
                                        fontSize: 9.5,
                                        fontWeight: FontWeight.bold,
                                        color: Colors.orange.shade900,
                                      ),
                                    ),
                                  ),
                                if (isUnread || isToday)
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 7, vertical: 3),
                                    decoration: BoxDecoration(
                                      color: isUnread
                                          ? Colors.amber.shade100
                                          : Colors.green.shade100,
                                      borderRadius: BorderRadius.circular(6),
                                    ),
                                    child: Text(
                                      isUnread ? 'BARU' : 'HARI INI',
                                      style: TextStyle(
                                        fontSize: 9.5,
                                        fontWeight: FontWeight.bold,
                                        color: isUnread
                                            ? Colors.amber.shade900
                                            : Colors.green.shade900,
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Text(
                              sub.title,
                              style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 14.5),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'Oleh: ${sub.displayName} (@${sub.username}) • Minggu ${sub.weekNumber}',
                              style: const TextStyle(fontSize: 12.5),
                            ),
                            Text(
                              'Update: ${sub.updatedAt.toLocal().toString().substring(0, 16)} • ${sub.totalPhotos} foto tersinkron',
                              style: TextStyle(
                                  fontSize: 11.5, color: Colors.grey.shade600),
                            ),
                            if (sub.deviceId.isNotEmpty ||
                                sub.deviceName.isNotEmpty)
                              Text(
                                'Perangkat: ${CloudSubmission.formatDeviceOriginLabel(deviceName: sub.deviceName, deviceId: sub.deviceId, currentDeviceId: s.currentDeviceId)}',
                                style: TextStyle(
                                    fontSize: 11,
                                    color: Colors.deepOrange.shade800,
                                    fontWeight: FontWeight.w500),
                              ),
                            if (sub.summary.isNotEmpty) ...[
                              const SizedBox(height: 3),
                              Text(
                                sub.summary,
                                style: TextStyle(
                                  fontSize: 11.5,
                                  color: Colors.blue.shade900,
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            ],
                            if (sub.dayFolderUrls.isNotEmpty ||
                                sub.reportFileUrls.isNotEmpty) ...[
                              const SizedBox(height: 6),
                              Wrap(
                                spacing: 6,
                                runSpacing: 4,
                                children: [
                                  for (final entry in sub.dayFolderUrls.entries)
                                    ActionChip(
                                      visualDensity: VisualDensity.compact,
                                      backgroundColor: Colors.green.shade50,
                                      side: BorderSide(
                                          color: Colors.green.shade300),
                                      avatar: Icon(
                                        Icons.folder_rounded,
                                        size: 15,
                                        color: Colors.green.shade800,
                                      ),
                                      label: Text(
                                        entry.key,
                                        style: TextStyle(
                                          fontSize: 11,
                                          color: Colors.green.shade900,
                                        ),
                                      ),
                                      onPressed: () async {
                                        await Clipboard.setData(
                                          ClipboardData(text: entry.value),
                                        );
                                        if (!mounted) return;
                                        ScaffoldMessenger.of(context)
                                            .showSnackBar(
                                          SnackBar(
                                            content: Text(
                                              'Link folder "${entry.key}" disalin ke clipboard!',
                                            ),
                                          ),
                                        );
                                      },
                                    ),
                                  for (final entry
                                      in sub.reportFileUrls.entries)
                                    ActionChip(
                                      visualDensity: VisualDensity.compact,
                                      backgroundColor: Colors.blue.shade50,
                                      side: BorderSide(
                                          color: Colors.blue.shade200),
                                      avatar: Icon(
                                        entry.key.toLowerCase().endsWith('.pdf')
                                            ? Icons.picture_as_pdf_rounded
                                            : Icons.table_view_rounded,
                                        size: 15,
                                        color: const Color(0xFF0B3C7D),
                                      ),
                                      label: Text(
                                        entry.key,
                                        style: const TextStyle(fontSize: 10.5),
                                      ),
                                      onPressed: () async {
                                        await Clipboard.setData(
                                          ClipboardData(text: entry.value),
                                        );
                                        if (!mounted) return;
                                        ScaffoldMessenger.of(context)
                                            .showSnackBar(
                                          SnackBar(
                                            content: Text(
                                              'Link Drive "${entry.key}" disalin!',
                                            ),
                                          ),
                                        );
                                      },
                                    ),
                                ],
                              ),
                            ],
                            const SizedBox(height: 8),
                            Align(
                              alignment: Alignment.centerRight,
                              child: Wrap(
                                alignment: WrapAlignment.end,
                                spacing: 8,
                                runSpacing: 6,
                                children: [
                                  OutlinedButton.icon(
                                    onPressed: () => openSubmissionPhotoGallery(
                                        context, s, sub),
                                    icon: const Icon(
                                        Icons.photo_library_outlined,
                                        size: 17),
                                    label: const Text('Foto HD'),
                                  ),
                                  OutlinedButton.icon(
                                    onPressed: () =>
                                        _confirmDeleteSubmission(sub),
                                    style: OutlinedButton.styleFrom(
                                      foregroundColor: Colors.red.shade700,
                                      side: BorderSide(
                                          color: Colors.red.shade200),
                                    ),
                                    icon: const Icon(
                                        Icons.delete_outline_rounded,
                                        size: 16),
                                    label: const Text('Hapus'),
                                  ),
                                  OutlinedButton.icon(
                                    onPressed: () =>
                                        _editSubmissionInfoDialog(sub),
                                    style: OutlinedButton.styleFrom(
                                      foregroundColor: Colors.indigo.shade800,
                                      side: BorderSide(
                                          color: Colors.indigo.shade200),
                                    ),
                                    icon: const Icon(Icons.edit_note_rounded,
                                        size: 17),
                                    label: const Text('Ubah Info'),
                                  ),
                                  OutlinedButton.icon(
                                    onPressed: () => _openSubmissionEditor(sub),
                                    icon: const Icon(Icons.rate_review_outlined,
                                        size: 17),
                                    label: const Text('Buka & Periksa'),
                                  ),
                                  FilledButton.icon(
                                    onPressed: () => _exportSubmission(sub),
                                    icon: const Icon(Icons.download_rounded,
                                        size: 17),
                                    label: const Text('Excel / PDF'),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }

  Widget _buildUsersTab() {
    final pendingUsers = s.localUsers.where((u) => !u.active).toList();
    final activeUsers = s.localUsers.where((u) => u.active).toList();

    return Scaffold(
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _showUserEditor(),
        icon: const Icon(Icons.person_add_alt_1_rounded),
        label: const Text('Tambah Akun'),
      ),
      body: RefreshIndicator(
        onRefresh: () => _refreshAll(),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 84),
          children: [
            if (pendingUsers.isNotEmpty) ...[
              Card(
                color: Colors.orange.shade50,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                  side: BorderSide(color: Colors.orange.shade300),
                ),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.hourglass_top_rounded,
                              color: Colors.orange.shade800),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'Menunggu Persetujuan Superadmin (${pendingUsers.length})',
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                color: Colors.orange.shade900,
                                fontSize: 13.5,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      for (final u in pendingUsers)
                        Card(
                          margin: const EdgeInsets.only(bottom: 6),
                          child: ListTile(
                            leading: UserAvatar(user: u, radius: 20),
                            title: Text(
                              '${u.displayName} (@${u.username})',
                              style: const TextStyle(
                                  fontWeight: FontWeight.bold, fontSize: 13.5),
                            ),
                            subtitle: const Text(
                              'Permintaan akun baru • Role: USER',
                              style: TextStyle(fontSize: 11.5),
                            ),
                            trailing: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                FilledButton.icon(
                                  style: FilledButton.styleFrom(
                                    backgroundColor: Colors.green.shade700,
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 10, vertical: 6),
                                  ),
                                  icon:
                                      const Icon(Icons.check_rounded, size: 16),
                                  label: const Text('ACC',
                                      style: TextStyle(fontSize: 12)),
                                  onPressed: () async {
                                    u.active = true;
                                    setState(() {
                                      _busy = true;
                                      _busyMsg =
                                          'Menyetujui akun @${u.username}...';
                                    });
                                    final r = await s.upsertUser(u);
                                    if (!mounted) return;
                                    setState(() {
                                      _busy = false;
                                      _busyMsg = '';
                                    });
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      SnackBar(
                                        content: Text(
                                          r.ok
                                              ? 'Akun @${u.username} disetujui & aktif!'
                                              : r.message,
                                        ),
                                        backgroundColor: Colors.green.shade700,
                                      ),
                                    );
                                  },
                                ),
                                const SizedBox(width: 4),
                                IconButton(
                                  tooltip: 'Tolak & Hapus',
                                  icon: const Icon(Icons.close_rounded,
                                      color: Colors.red),
                                  onPressed: () async {
                                    await s.removeUser(u.id);
                                    if (mounted) setState(() {});
                                  },
                                ),
                              ],
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 10),
            ],
            for (final u in activeUsers)
              Card(
                child: ListTile(
                  leading: InkWell(
                    borderRadius: BorderRadius.circular(24),
                    onTap: () => showUserProfileBiodataDialog(
                      context,
                      u,
                      isCloudConnected:
                          s.sheetsService.isValidUrl(s.appsScriptUrl),
                      store: s,
                    ),
                    child: UserAvatar(user: u, radius: 22),
                  ),
                  title: Text(
                    '${u.displayName} (${u.username})',
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                  subtitle: Text(
                    'Mode: ${u.role.toUpperCase()} • Pass: ${u.password} • Status: ${u.active ? 'Aktif' : 'Nonaktif'}\nAkses: ${u.allowedPrograms.join(', ')}',
                    style: const TextStyle(fontSize: 12),
                  ),
                  isThreeLine: true,
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      IconButton(
                        icon: const Icon(Icons.edit_outlined),
                        onPressed: () => _showUserEditor(existing: u),
                      ),
                      if (u.username != 'admin' && u.username != 'superadmin')
                        IconButton(
                          icon: const Icon(Icons.delete_outline,
                              color: Colors.red),
                          onPressed: () async {
                            await s.removeUser(u.id);
                            if (mounted) setState(() {});
                          },
                        ),
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildPrototypeCard() {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      elevation: 0,
      color: const Color(0xFFEFF6FF),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: const BorderSide(color: Color(0xFF93C5FD), width: 1.2),
      ),
      child: ListTile(
        leading: const CircleAvatar(
          backgroundColor: Color(0xFF1D4ED8),
          child: Icon(Icons.science_rounded, color: Colors.white),
        ),
        title: const Text(
          'Uji Prototype: Simulasi Kirim Laporan',
          style: TextStyle(
              fontWeight: FontWeight.bold,
              fontSize: 13.5,
              color: Color(0xFF1E3A8A)),
        ),
        subtitle: const Text(
          'Simulasi end-to-end: User kirim laporan ➔ Cloud sync ➔ Admin menerima & terima notifikasi pop-up.',
          style: TextStyle(fontSize: 11.5, color: Color(0xFF334155)),
        ),
        trailing: const Icon(Icons.arrow_forward_ios_rounded,
            size: 16, color: Color(0xFF1D4ED8)),
        onTap: () {
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => PrototypeSendScreen(store: s),
            ),
          );
        },
      ),
    );
  }

  Widget _buildSpreadsheetTab() {
    final isSuper = s.currentUser?.isSuperAdmin == true;
    final hasSheet = s.sheetsService.isValidUrl(s.appsScriptUrl);
    final hasFb = s.isFirebaseConfigured;
    if (!isSuper) {
      return ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _buildMergedStatusCard(),
          _buildOrganizeDriveCard(),
          _buildPrototypeCard(),
          Card(
            child: ListTile(
              leading: Icon(
                hasSheet ? Icons.check_circle_rounded : Icons.cloud_off_rounded,
                color:
                    hasSheet ? Colors.green.shade700 : Colors.orange.shade700,
              ),
              title: const Text('Status Google Spreadsheet'),
              subtitle: Text(
                hasSheet
                    ? 'Terhubung (${s.cloudSubmissions.length} laporan tersinkron)'
                    : 'Belum dihubungkan oleh Superadmin',
              ),
            ),
          ),
          const SizedBox(height: 8),
          Card(
            child: ListTile(
              leading: Icon(
                hasFb ? Icons.verified_user_rounded : Icons.shield_outlined,
                color: hasFb ? Colors.green.shade700 : Colors.grey,
              ),
              title: const Text('Status Keamanan Firebase'),
              subtitle: Text(
                hasFb
                    ? 'Aktif (Hash SHA-256 & Sinkronisasi Real-Time)'
                    : 'Belum diaktifkan oleh Superadmin',
              ),
            ),
          ),
          const SizedBox(height: 12),
          FilledButton.icon(
            onPressed: _busy ? null : () => _refreshAll(),
            icon: const Icon(Icons.refresh_rounded),
            label: const Text('Muat Ulang Data Monitoring'),
          ),
        ],
      );
    }
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        _buildMergedStatusCard(),
        _buildOrganizeDriveCard(),
        _buildPrototypeCard(),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Koneksi Google Spreadsheet (Gratis, Tanpa Hosting)',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Data akun (sheet Users), data laporan (sheet Reports), dan foto GPS (Google Drive folder LaporanHarian_CloudPhotos) otomatis tersimpan di akun Google Anda.',
                  style: TextStyle(fontSize: 12.5),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _urlCtrl,
                  maxLines: 3,
                  minLines: 2,
                  keyboardType: TextInputType.url,
                  decoration: InputDecoration(
                    labelText: 'URL Web App Google Apps Script',
                    hintText: 'https://script.google.com/macros/s/.../exec',
                    border: const OutlineInputBorder(),
                    suffixIcon: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        IconButton(
                          tooltip: 'Tempel dari Clipboard',
                          icon:
                              const Icon(Icons.content_paste_rounded, size: 19),
                          onPressed: () async {
                            final data = await Clipboard.getData('text/plain');
                            final pasted = s.sheetsService
                                .normalizeScriptUrl(data?.text ?? '');
                            if (pasted.isNotEmpty) {
                              _urlCtrl.text = pasted;
                              setState(() {
                                _connTestMsg = null;
                                _connTestOk = null;
                              });
                            }
                          },
                        ),
                        if (_urlCtrl.text.isNotEmpty)
                          IconButton(
                            tooltip: 'Bersihkan URL',
                            icon: const Icon(Icons.clear_rounded, size: 19),
                            onPressed: () {
                              _urlCtrl.clear();
                              setState(() {
                                _connTestMsg = null;
                                _connTestOk = null;
                              });
                            },
                          ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: _busy
                            ? null
                            : () async {
                                final clean = s.sheetsService
                                    .normalizeScriptUrl(_urlCtrl.text);
                                _urlCtrl.text = clean;
                                s.setAppsScriptUrl(clean);
                                setState(() {
                                  _busy = true;
                                  _busyMsg =
                                      'Menguji koneksi Google Spreadsheet...';
                                });
                                final r = await s.sheetsService
                                    .testConnection(s.appsScriptUrl);
                                if (!mounted) return;
                                setState(() {
                                  _busy = false;
                                  _busyMsg = '';
                                  _connTestOk = r.ok;
                                  _connTestMsg = r.message;
                                });
                                if (r.ok) {
                                  _refreshAll(silent: true);
                                }
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(
                                    content: Text(
                                      r.ok
                                          ? r.message
                                          : 'Gagal terhubung — lihat petunjuk perbaikan di layar.',
                                      maxLines: 3,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                    backgroundColor: r.ok
                                        ? Colors.green.shade700
                                        : Colors.red.shade700,
                                  ),
                                );
                              },
                        icon: const Icon(Icons.wifi_tethering),
                        label: const Text('Simpan & Tes Koneksi'),
                      ),
                    ),
                  ],
                ),
                if (s.sheetsService.isValidUrl(s.appsScriptUrl) ||
                    s.isFirebaseConfigured) ...[
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                    onPressed: () async {
                      final bundle = [
                        if (s.sheetsService.isValidUrl(s.appsScriptUrl))
                          'SHEET_URL=${s.appsScriptUrl}',
                        if (s.isFirebaseConfigured)
                          'FIREBASE_URL=${s.firebaseDbUrl}',
                        if (s.firebaseAuthToken.isNotEmpty)
                          'FIREBASE_AUTH=${s.firebaseAuthToken}',
                      ].join('\n');
                      await Clipboard.setData(ClipboardData(text: bundle));
                      if (!mounted) return;
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text(
                            'Paket koneksi (Spreadsheet + Firebase) disalin! Tempel di HP lain pada menu Koneksi Cloud di layar Login.',
                          ),
                        ),
                      );
                    },
                    icon: const Icon(Icons.share_rounded, size: 18),
                    label: const Text('Salin Paket Koneksi untuk HP Lain'),
                  ),
                ],
                const Divider(height: 28),
                const Text(
                  'Keamanan & Sinkronisasi Firebase (Opsional / Gratis)',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Hubungkan Firebase Realtime Database agar password ter-hash SHA-256 dan perubahan CRUD user langsung tersinkron real-time.',
                  style: TextStyle(fontSize: 12, color: Colors.black87),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _fbUrlCtrl,
                  decoration: const InputDecoration(
                    labelText: 'URL Firebase RTDB (https://...firebaseio.com)',
                    border: OutlineInputBorder(),
                    prefixIcon: Icon(Icons.security_rounded),
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: _fbAuthCtrl,
                  decoration: const InputDecoration(
                    labelText:
                        'Firebase Database Secret / Auth Token (opsional)',
                    border: OutlineInputBorder(),
                    prefixIcon: Icon(Icons.vpn_key_outlined),
                  ),
                ),
                const SizedBox(height: 10),
                FilledButton.tonalIcon(
                  onPressed: _busy
                      ? null
                      : () async {
                          s.setFirebaseConfig(
                            dbUrl: _fbUrlCtrl.text,
                            authToken: _fbAuthCtrl.text,
                          );
                          if (!s.isFirebaseConfigured) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text(
                                    'URL Firebase dikosongkan / tidak valid.'),
                              ),
                            );
                            return;
                          }
                          setState(() {
                            _busy = true;
                            _busyMsg = 'Menguji koneksi Firebase RTDB...';
                          });
                          final r = await s.firebaseService.testConnection(
                            s.firebaseDbUrl,
                            authToken: s.firebaseAuthToken,
                          );
                          if (!mounted) return;
                          setState(() {
                            _busy = false;
                            _busyMsg = '';
                          });
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              content: Text(r.message),
                              backgroundColor: r.ok
                                  ? Colors.green.shade700
                                  : Colors.red.shade700,
                            ),
                          );
                        },
                  icon: const Icon(Icons.verified_user_rounded),
                  label: const Text('Simpan & Tes Firebase'),
                ),
                if (_connTestMsg != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: (_connTestOk == true)
                          ? Colors.green.shade50
                          : Colors.red.shade50,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(
                        color: (_connTestOk == true)
                            ? Colors.green.shade300
                            : Colors.red.shade300,
                      ),
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Icon(
                          (_connTestOk == true)
                              ? Icons.check_circle_rounded
                              : Icons.error_outline_rounded,
                          color: (_connTestOk == true)
                              ? Colors.green.shade700
                              : Colors.red.shade700,
                          size: 20,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            _connTestMsg!,
                            style: TextStyle(
                              fontSize: 12.2,
                              height: 1.4,
                              color: (_connTestOk == true)
                                  ? Colors.green.shade900
                                  : Colors.red.shade900,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Panduan Setup 2 Menit (Penting agar Tidak Minta Login)',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
                const SizedBox(height: 6),
                const Text(
                  '1. Buka Google Spreadsheet baru memakai akun Gmail biasa (@gmail.com).\n'
                  '2. Klik menu Ekstensi -> Apps Script.\n'
                  '3. Hapus semua kode bawaan, tempel kode Code.gs di bawah ini, lalu klik Simpan.\n'
                  '4. Klik Terapkan (Deploy) -> Deployment Baru -> Jenis: Aplikasi Web (Web App).\n'
                  '5. WAJIB pilih:\n'
                  '   • Jalankan sebagai: Saya (Me)\n'
                  '   • Yang memiliki akses: Siapa saja (Anyone)\n'
                  '   (Jangan pilih "Hanya saya" atau "Siapa saja yg punya akun Google" karena akan membalas HTML Login).\n'
                  '6. Klik Terapkan -> Tinjau Izin (Review Permissions) -> Lanjutan -> Buka proyek -> Izinkan.\n'
                  '7. Salin URL Web App berakhiran /exec lalu tempel di kolom di atas!',
                  style: TextStyle(fontSize: 12.2, height: 1.45),
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    FilledButton.icon(
                      onPressed: () async {
                        await Clipboard.setData(
                          const ClipboardData(text: kGoogleAppsScriptTemplate),
                        );
                        if (!mounted) return;
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                            content: Text(
                                'Script Code.gs (lengkap dengan fitur format tabel rapi) berhasil disalin!'),
                            backgroundColor: Colors.green,
                          ),
                        );
                      },
                      icon: const Icon(Icons.copy_all_rounded),
                      label: const Text('Salin Kode Script Code.gs'),
                    ),
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        foregroundColor: const Color(0xFF0B3C7D),
                        side: const BorderSide(color: Color(0xFF0B3C7D)),
                      ),
                      onPressed: () async {
                        final url = s.appsScriptUrl.trim();
                        if (!s.sheetsService.isValidUrl(url)) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                                content: Text(
                                    'Harap simpan URL Web App Google Spreadsheet terlebih dahulu.')),
                          );
                          return;
                        }
                        setState(() {
                          _busy = true;
                          _busyMsg = 'Merapikan seluruh tabel Spreadsheet...';
                        });
                        final res =
                            await s.sheetsService.formatSpreadsheet(url);
                        if (!mounted) return;
                        setState(() => _busy = false);
                        showDialog(
                          context: context,
                          builder: (ctx) => AlertDialog(
                            title: Row(
                              children: [
                                Icon(
                                  res.ok
                                      ? Icons.check_circle_rounded
                                      : Icons.info_outline_rounded,
                                  color: res.ok ? Colors.green : Colors.blue,
                                ),
                                const SizedBox(width: 8),
                                Text(res.ok
                                    ? 'Spreadsheet Dirapikan!'
                                    : 'Panduan Format Tabel'),
                              ],
                            ),
                            content: SingleChildScrollView(
                              child: Text(
                                res.ok
                                    ? res.message
                                    : 'Untuk merapikan tampilan tabel di Google Spreadsheet Anda secara instan:\n\n'
                                        '1. Klik tombol "Salin Kode Script Code.gs"\n'
                                        '2. Buka spreadsheet Siteengineer di browser Chrome Anda\n'
                                        '3. Klik menu Ekstensi -> Apps Script\n'
                                        '4. Hapus isi Code.gs dan tempel kode baru yang disalin\n'
                                        '5. Klik ikon Simpan (Save) dan Deploy (Kelola Deployment -> Edit -> Versi Baru -> Terapkan).\n\n'
                                        '✨ Di Google Spreadsheet akan otomatis muncul menu "⚡ Site Engineer" di atas, cukup klik "✨ Rapikan & Format Semua Tabel" untuk merapikan seluruh kolom dan baris!',
                                style:
                                    const TextStyle(fontSize: 13, height: 1.45),
                              ),
                            ),
                            actions: [
                              TextButton(
                                onPressed: () => Navigator.pop(ctx),
                                child: const Text('Mengerti'),
                              ),
                            ],
                          ),
                        );
                      },
                      icon: const Icon(Icons.auto_fix_high_rounded),
                      label: const Text('Rapikan Tabel Spreadsheet'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
