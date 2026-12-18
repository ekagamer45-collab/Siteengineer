import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';

import 'models.dart';
import 'store.dart';

Future<void> openSubmissionPhotoGallery(
  BuildContext context,
  Store store,
  CloudSubmission submission,
) async {
  await Navigator.push<void>(
    context,
    MaterialPageRoute(
      builder: (_) => SubmissionPhotoGalleryScreen(
        store: store,
        submission: submission,
      ),
    ),
  );
}

class SubmissionPhotoGalleryScreen extends StatefulWidget {
  const SubmissionPhotoGalleryScreen({
    super.key,
    required this.store,
    required this.submission,
  });

  final Store store;
  final CloudSubmission submission;

  @override
  State<SubmissionPhotoGalleryScreen> createState() =>
      _SubmissionPhotoGalleryScreenState();
}

class _SubmissionPhotoGalleryScreenState
    extends State<SubmissionPhotoGalleryScreen> {
  final Map<String, Uint8List> _previews = {};
  final Map<String, File> _localFiles = {};
  final Set<String> _loadingKeys = {};
  final Set<String> _failedKeys = {};
  List<String> _photoKeys = [];
  String _selectedDayFilter = 'Semua';
  List<String> _availableDays = ['Semua'];
  bool _isDownloadingAll = false;
  double _downloadProgress = 0.0;
  String _downloadStatus = '';

  @override
  void initState() {
    super.initState();
    _initPhotos();
  }

  void _initPhotos() {
    // 1. Kumpulkan seluruh key foto unik & bersihkan duplikasi serta file sidecar (.hd_*, _jpg)
    final rawThumbs = widget.submission.payloadJson['photoThumbnails'];
    final thumbMap = <String, Uint8List>{};
    if (rawThumbs is Map) {
      for (final e in rawThumbs.entries) {
        final rawK = e.key.toString();
        if (CloudSubmission.isSidecarPhotoKey(rawK)) continue;
        final normK = CloudSubmission.normalizePhotoKey(rawK);
        try {
          thumbMap[normK] = base64Decode(e.value.toString());
        } catch (_) {}
      }
    }

    // Bersihkan photoDriveMap dari key sidecar agar total foto tersinkron akurat
    widget.submission.photoDriveMap.removeWhere(
        (k, _) => CloudSubmission.isSidecarPhotoKey(k) || isHdSidecarName(k));

    final cleanKeys = <String>{
      ...thumbMap.keys,
      ...widget.submission.uniquePhotoKeys,
    };

    _photoKeys = cleanKeys.toList()..sort((a, b) => _sortPhotoKeys(a, b));
    _previews.addAll(thumbMap);

    // Kumpulkan hari yang tersedia untuk tombol filter
    final daysSet = <String>{'Semua'};
    for (final k in _photoKeys) {
      final m = RegExp(r'H(\d+)_', caseSensitive: false).firstMatch(k);
      if (m != null) {
        final d = int.tryParse(m.group(1) ?? '1') ?? 1;
        if (d >= 1 && d <= 7) {
          daysSet.add(hariNama[d - 1]);
        }
      }
    }
    _availableDays = daysSet.toList();

    // 2. Deteksi file lokal
    // HANYA gunakan photoDir bila user yang sedang login adalah pemilik kiriman laporan ini.
    // Bila Admin di beda HP membuka kiriman, gunakan folder cache khusus submission ini agar
    // foto tidak tertukar dengan foto lama/proyek lokal milik Admin di HP Admin!
    final isOwner = widget.store.currentUser?.id == widget.submission.userId ||
        (widget.store.currentUser?.username.isNotEmpty == true &&
            widget.store.currentUser?.username.toLowerCase() ==
                widget.submission.username.toLowerCase());

    final tempDir =
        Directory('${Directory.systemTemp.path}/admin_sub_${widget.submission.id}');
    if (tempDir.existsSync()) {
      for (final f in tempDir.listSync().whereType<File>()) {
        final base =
            f.uri.pathSegments.last.replaceAll(RegExp(r'\.jpe?g$', caseSensitive: false), '');
        if (f.lengthSync() > 0) {
          _localFiles[base] = f;
          if (!_previews.containsKey(base)) {
            try {
              _previews[base] = f.readAsBytesSync();
            } catch (_) {}
          }
        }
      }
    }

    if (isOwner) {
      final searchDirs = [
        widget.store.dailyDocPhotoDir,
        widget.store.progress050100PhotoDir,
        widget.store.rehabPhotoDir,
        widget.store.photoDir,
        widget.store.userDir,
      ];

      for (final k in _photoKeys) {
        if (_localFiles.containsKey(k)) continue;
        for (final dir in searchDirs) {
          final f1 = File('${dir.path}/$k.jpg');
          final f2 = File('${dir.path}/$k');
          if (f1.existsSync() && f1.lengthSync() > 0) {
            _localFiles[k] = f1;
            break;
          } else if (f2.existsSync() && f2.lengthSync() > 0) {
            _localFiles[k] = f2;
            break;
          }
        }
      }
    }

    // 3. Otomatis unduh foto Drive secara background dalam antrean kecil agar cepat & tidak time-out
    _prefetchDriveThumbnails();
  }

  List<String> get _filteredPhotoKeys {
    if (_selectedDayFilter == 'Semua') return _photoKeys;
    final dayIdx = hariNama.indexOf(_selectedDayFilter);
    if (dayIdx < 0) return _photoKeys;
    final prefix = 'H${dayIdx + 1}_';
    return _photoKeys
        .where((k) => k.toUpperCase().startsWith(prefix) || k.toUpperCase().contains('_$prefix'))
        .toList();
  }

  int _sortPhotoKeys(String a, String b) {
    // Kelompokkan 0pct, 50pct, 100pct, atau Harian
    int order(String k) {
      if (k.contains('0pct')) return 0;
      if (k.contains('50pct')) return 1;
      if (k.contains('100pct')) return 2;
      if (k.contains('_H') || k.startsWith('H')) return 3;
      return 4;
    }

    final oA = order(a);
    final oB = order(b);
    if (oA != oB) return oA.compareTo(oB);
    return a.compareTo(b);
  }

  Future<void> _prefetchDriveThumbnails() async {
    final keysToFetch = _photoKeys.where((key) {
      return !_localFiles.containsKey(key) && !_previews.containsKey(key);
    }).toList();

    if (keysToFetch.isEmpty) return;

    // Unduh bertahap maksimal 2 serentak agar tidak overload Google Apps Script
    const batchSize = 2;
    for (var i = 0; i < keysToFetch.length; i += batchSize) {
      if (!mounted) break;
      final batch = keysToFetch.skip(i).take(batchSize).toList();
      await Future.wait(batch.map((key) async {
        final driveId = widget.submission.driveIdFor(key);
        if (driveId == null || driveId.isEmpty) {
          if (mounted) setState(() => _failedKeys.add(key));
          return;
        }

        if (_loadingKeys.contains(key)) return;
        _loadingKeys.add(key);

        try {
          final res = await widget.store.sheetsService
              .downloadPhotoBytes(widget.store.appsScriptUrl, driveId)
              .timeout(const Duration(seconds: 15));
          if (!mounted) return;
          if (res.ok && res.data != null && res.data!.isNotEmpty) {
            setState(() {
              _failedKeys.remove(key);
              _previews[key] = res.data!;
            });
            // Simpan ke temp folder submission agar persisten
            try {
              final tempDir = Directory(
                  '${Directory.systemTemp.path}/admin_sub_${widget.submission.id}');
              tempDir.createSync(recursive: true);
              final f = File('${tempDir.path}/$key.jpg');
              f.writeAsBytesSync(res.data!);
              _localFiles[key] = f;
            } catch (_) {}
          } else {
            setState(() => _failedKeys.add(key));
          }
        } catch (_) {
          if (mounted) setState(() => _failedKeys.add(key));
        } finally {
          if (mounted) _loadingKeys.remove(key);
        }
      }));
    }
  }

  String? _resolveRoomLabelFromPayload(int slotIdx) {
    try {
      final p = widget.submission.payloadJson;
      final rawRooms = p['rooms'] ?? p['revitalisasiData']?['rooms'];
      if (rawRooms is List) {
        final roomItems = <String>[];
        for (final r in rawRooms) {
          if (r is Map) {
            final name = r['name']?.toString() ?? 'Ruang';
            final views = (r['views'] as List?)?.map((e) => e.toString()).toList() ??
                ['Tampak Depan', 'Tampak Samping', 'Tampak Belakang', 'Tampak Dalam'];
            for (final v in views) {
              roomItems.add('$name ($v)');
            }
          }
        }
        if (slotIdx >= 0 && slotIdx < roomItems.length) {
          return roomItems[slotIdx];
        }
      }
    } catch (_) {}
    return null;
  }

  String _humanLabel(String key) {
    if (key.contains('0pct')) {
      final num = key.replaceAll(RegExp(r'[^0-9]'), '');
      return 'Progres 0% • Titik $num';
    }
    if (key.contains('50pct')) {
      final num = key.replaceAll(RegExp(r'[^0-9]'), '');
      return 'Progres 50% • Titik $num';
    }
    if (key.contains('100pct')) {
      final num = key.replaceAll(RegExp(r'[^0-9]'), '');
      return 'Progres 100% • Titik $num';
    }
    final m = RegExp(r'H(\d+)_(\d+)', caseSensitive: false).firstMatch(key);
    if (m != null) {
      final day = int.tryParse(m.group(1) ?? '1') ?? 1;
      final slotIdx = (int.tryParse(m.group(2) ?? '1') ?? 1) - 1;
      final hari = day >= 1 && day <= 7 ? hariNama[day - 1] : 'Hari $day';
      final roomLabel = _resolveRoomLabelFromPayload(slotIdx);
      if (roomLabel != null && roomLabel.isNotEmpty) {
        return '$hari • $roomLabel';
      }
      return '$hari • Foto ${(slotIdx + 1).toString().padLeft(2, '0')}';
    }
    return key;
  }

  Future<void> _repairPhotos() async {
    if (_isDownloadingAll) return;
    setState(() {
      _isDownloadingAll = true;
      _downloadProgress = 0.05;
      _downloadStatus = 'Membersihkan cache & mengambil data Cloud terbaru...';
      _previews.clear();
      _localFiles.clear();
      _failedKeys.clear();
      _loadingKeys.clear();
    });

    try {
      PaintingBinding.instance.imageCache.clear();
      PaintingBinding.instance.imageCache.clearLiveImages();
    } catch (_) {}

    final tempDir = Directory(
        '${Directory.systemTemp.path}/admin_sub_${widget.submission.id}');
    try {
      if (tempDir.existsSync()) tempDir.deleteSync(recursive: true);
    } catch (_) {}

    // Tarik ulang data terbaru dari Cloud jika tersedia
    CloudSubmission latestSub = widget.submission;
    try {
      await widget.store.fetchCloudSubmissions();
      final idx = widget.store.cloudSubmissions
          .indexWhere((e) => e.id == widget.submission.id);
      if (idx >= 0) {
        latestSub = widget.store.cloudSubmissions[idx];
      }
    } catch (_) {}

    // Perbarui key foto & thumbnail terbaru
    final rawThumbs = latestSub.payloadJson['photoThumbnails'];
    if (rawThumbs is Map) {
      for (final e in rawThumbs.entries) {
        final rawK = e.key.toString();
        if (CloudSubmission.isSidecarPhotoKey(rawK)) continue;
        final normK = CloudSubmission.normalizePhotoKey(rawK);
        try {
          final bytes = base64Decode(e.value.toString());
          if (bytes.length >= 150 || latestSub.driveIdFor(normK) == null) {
            _previews[normK] = bytes;
          }
        } catch (_) {}
      }
    }

    final cleanKeys = <String>{
      ..._previews.keys,
      ...latestSub.uniquePhotoKeys,
    };
    if (mounted) {
      setState(() {
        _photoKeys = cleanKeys.toList()..sort((a, b) => _sortPhotoKeys(a, b));
      });
    }

    // Unduh ulang seluruh foto asli dari Google Drive
    tempDir.createSync(recursive: true);
    int fixedCount = 0;
    final total = _photoKeys.length;
    for (var i = 0; i < total; i++) {
      final key = _photoKeys[i];
      if (!mounted) break;
      setState(() {
        _downloadProgress = (i + 1) / (total == 0 ? 1 : total);
        _downloadStatus = 'Memperbaiki ${i + 1}/$total: ${_humanLabel(key)}';
      });
      final driveId = latestSub.driveIdFor(key);
      if (driveId != null && driveId.isNotEmpty) {
        try {
          final res = await widget.store.sheetsService
              .downloadPhotoBytes(widget.store.appsScriptUrl, driveId)
              .timeout(const Duration(seconds: 15));
          if (res.ok && res.data != null && res.data!.isNotEmpty) {
            final f = File('${tempDir.path}/$key.jpg');
            f.writeAsBytesSync(res.data!);
            if (mounted) {
              setState(() {
                _localFiles[key] = f;
                _previews[key] = res.data!;
                _failedKeys.remove(key);
              });
            }
            fixedCount++;
            continue;
          }
        } catch (_) {}
      }
      if (_previews.containsKey(key)) {
        fixedCount++;
      } else if (mounted) {
        setState(() => _failedKeys.add(key));
      }
    }

    if (!mounted) return;
    setState(() {
      _isDownloadingAll = false;
      _downloadStatus = '';
    });

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        backgroundColor:
            fixedCount > 0 ? Colors.green.shade800 : Colors.orange.shade800,
        content: Text(
          'Perbaikan selesai: $fixedCount dari $total foto asli berhasil dimuat ulang.',
          style: const TextStyle(fontWeight: FontWeight.bold),
        ),
      ),
    );
  }

  Future<void> _downloadAllPhotosToDevice() async {
    if (_isDownloadingAll) return;
    setState(() {
      _isDownloadingAll = true;
      _downloadProgress = 0.0;
      _downloadStatus = 'Mempersiapkan unduhan...';
    });

    final isOwner = widget.store.currentUser?.id == widget.submission.userId ||
        (widget.store.currentUser?.username.isNotEmpty == true &&
            widget.store.currentUser?.username.toLowerCase() ==
                widget.submission.username.toLowerCase());
    final tempDir = Directory(
        '${Directory.systemTemp.path}/admin_sub_${widget.submission.id}');
    tempDir.createSync(recursive: true);
    final targetDir = widget.submission.programType == 'rehabilitasi' ||
            widget.submission.programType == 'rehab_progres_0_50_100'
        ? widget.store.rehabPhotoDir
        : widget.store.photoDir;
    if (isOwner) targetDir.createSync(recursive: true);

    int successCount = 0;
    final total = _photoKeys.length;

    for (var i = 0; i < total; i++) {
      final key = _photoKeys[i];
      if (!mounted) break;

      setState(() {
        _downloadProgress = (i + 1) / total;
        _downloadStatus = 'Mengunduh ${i + 1}/$total: ${_humanLabel(key)}';
      });

      // 1. Jika sudah ada lokal, lewati
      if (_localFiles.containsKey(key) && _localFiles[key]!.existsSync()) {
        successCount++;
        continue;
      }

      // 2. Jika ada preview di memori, simpan langsung
      if (_previews.containsKey(key)) {
        try {
          final saveDir = isOwner ? targetDir : tempDir;
          final f = File('${saveDir.path}/$key.jpg');
          f.writeAsBytesSync(_previews[key]!);
          _localFiles[key] = f;
          successCount++;
          continue;
        } catch (_) {}
      }

      // 3. Unduh dari Google Drive
      final driveId = widget.submission.driveIdFor(key);
      if (driveId != null && driveId.isNotEmpty) {
        try {
          final res = await widget.store.sheetsService
              .downloadPhotoBytes(widget.store.appsScriptUrl, driveId)
              .timeout(const Duration(seconds: 15));
          if (res.ok && res.data != null && res.data!.isNotEmpty) {
            final saveDir = isOwner ? targetDir : tempDir;
            final f = File('${saveDir.path}/$key.jpg');
            f.writeAsBytesSync(res.data!);
            if (mounted) {
              setState(() {
                _failedKeys.remove(key);
                _localFiles[key] = f;
                _previews[key] = res.data!;
              });
            }
            successCount++;
            continue;
          }
        } catch (_) {}
      }
      if (mounted) {
        setState(() => _failedKeys.add(key));
      }
    }

    if (!mounted) return;
    setState(() {
      _isDownloadingAll = false;
      _downloadStatus = '';
    });

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        backgroundColor:
            successCount == total ? Colors.teal.shade800 : Colors.orange.shade800,
        content: Text(
          successCount == total
              ? 'Berhasil memulihkan $successCount dari $total foto HD.'
              : 'Berhasil mengunduh $successCount dari $total foto (${total - successCount} foto belum tersedia di Drive).',
          style: const TextStyle(fontWeight: FontWeight.bold),
        ),
      ),
    );
  }

  void _openFullScreenViewer(int initialIndex) {
    Navigator.push<void>(
      context,
      MaterialPageRoute(
        builder: (_) => _FullScreenSwipeViewer(
          store: widget.store,
          submission: widget.submission,
          photoKeys: _filteredPhotoKeys,
          initialIndex: initialIndex,
          localFiles: _localFiles,
          previews: _previews,
          humanLabel: _humanLabel,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _filteredPhotoKeys;
    final isOwner = widget.store.currentUser?.id == widget.submission.userId;

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Foto • ${widget.submission.displayName.isNotEmpty ? widget.submission.displayName : widget.submission.title}',
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
            ),
            Text(
              '${_photoKeys.length} foto • ${widget.submission.programName}',
              style: const TextStyle(fontSize: 11.5, color: Colors.white70),
            ),
          ],
        ),
        actions: [
          TextButton.icon(
            style: TextButton.styleFrom(foregroundColor: Colors.white),
            onPressed: _isDownloadingAll ? null : _repairPhotos,
            icon: const Icon(Icons.build_circle_outlined, size: 18),
            label: const Text('Perbaiki',
                style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
          ),
          IconButton(
            tooltip: 'Unduh & Pulihkan Semua Foto ke HP Ini',
            onPressed: _isDownloadingAll ? null : _downloadAllPhotosToDevice,
            icon: _isDownloadingAll
                ? const SizedBox.square(
                    dimension: 20,
                    child: CircularProgressIndicator(
                        strokeWidth: 2, color: Colors.white),
                  )
                : const Icon(Icons.download_for_offline_rounded),
          ),
          const SizedBox(width: 4),
        ],
      ),
      body: Column(
        children: [
          if (_availableDays.length > 2)
            Container(
              height: 48,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              color: Colors.blue.shade50.withValues(alpha: 0.5),
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: _availableDays.length,
                separatorBuilder: (_, __) => const SizedBox(width: 6),
                itemBuilder: (context, idx) {
                  final day = _availableDays[idx];
                  final isSel = _selectedDayFilter == day;
                  int count = 0;
                  if (day == 'Semua') {
                    count = _photoKeys.length;
                  } else {
                    final dIdx = hariNama.indexOf(day);
                    final prefix = 'H${dIdx + 1}_';
                    count = _photoKeys
                        .where((k) =>
                            k.toUpperCase().startsWith(prefix) ||
                            k.toUpperCase().contains('_$prefix'))
                        .length;
                  }
                  return ChoiceChip(
                    label: Text(
                      '$day ($count)',
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: isSel ? FontWeight.bold : FontWeight.normal,
                      ),
                    ),
                    selected: isSel,
                    onSelected: (val) {
                      if (val) setState(() => _selectedDayFilter = day);
                    },
                  );
                },
              ),
            ),
          if (_isDownloadingAll)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              color: Colors.blue.shade50,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(
                        child: Text(
                          _downloadStatus,
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                            color: Colors.blue.shade900,
                          ),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      Text(
                        '${(_downloadProgress * 100).toInt()}%',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                          color: Colors.blue.shade900,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  LinearProgressIndicator(
                    value: _downloadProgress,
                    backgroundColor: Colors.blue.shade100,
                    color: Colors.blue.shade700,
                  ),
                ],
              ),
            ),
          Expanded(
            child: filtered.isEmpty
                ? const Center(child: Text('Belum ada foto pada kategori ini.'))
                : GridView.builder(
                    padding: const EdgeInsets.all(12),
                    gridDelegate:
                        const SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 2,
                      crossAxisSpacing: 10,
                      mainAxisSpacing: 10,
                      childAspectRatio: 0.85,
                    ),
                    itemCount: filtered.length,
                    itemBuilder: (context, index) {
                      final key = filtered[index];
                      final localFile = _localFiles[key];
                      final previewBytes = _previews[key];
                      final hasLocal =
                          localFile != null && localFile.existsSync();
                      final isActualLocal = isOwner && hasLocal;
                      final label = _humanLabel(key);

                      return Card(
                        elevation: 2,
                        clipBehavior: Clip.antiAlias,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                          side: BorderSide(
                            color: isActualLocal
                                ? Colors.teal.shade300
                                : Colors.blue.shade200,
                            width: 1,
                          ),
                        ),
                        child: InkWell(
                          onTap: () => _openFullScreenViewer(index),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Expanded(
                                child: Stack(
                                  fit: StackFit.expand,
                                  children: [
                                    if (previewBytes != null)
                                      Image.memory(
                                        previewBytes,
                                        fit: BoxFit.cover,
                                        errorBuilder: (_, __, ___) =>
                                            _buildErrorPlaceholder(),
                                      )
                                    else if (hasLocal)
                                      Image.file(
                                        localFile,
                                        fit: BoxFit.cover,
                                        errorBuilder: (_, __, ___) =>
                                            _buildErrorPlaceholder(),
                                      )
                                    else if (_failedKeys.contains(key))
                                      Container(
                                        color: const Color(0xFFF5F7FA),
                                        padding: const EdgeInsets.all(8),
                                        child: Column(
                                          mainAxisAlignment:
                                              MainAxisAlignment.center,
                                          children: [
                                            Icon(
                                              Icons.cloud_off_rounded,
                                              size: 26,
                                              color: Colors.grey.shade500,
                                            ),
                                            const SizedBox(height: 6),
                                            Text(
                                              'Foto Drive belum siap',
                                              textAlign: TextAlign.center,
                                              style: TextStyle(
                                                fontSize: 10.5,
                                                color: Colors.grey.shade700,
                                              ),
                                            ),
                                          ],
                                        ),
                                      )
                                    else
                                      Container(
                                        color: const Color(0xFFF1F4F9),
                                        child: Column(
                                          mainAxisAlignment:
                                              MainAxisAlignment.center,
                                          children: [
                                            SizedBox(
                                              width: 24,
                                              height: 24,
                                              child: CircularProgressIndicator(
                                                strokeWidth: 2,
                                                color: Colors.blue.shade600,
                                              ),
                                            ),
                                            const SizedBox(height: 8),
                                            Text(
                                              'Memuat foto...',
                                              style: TextStyle(
                                                fontSize: 11,
                                                color: Colors.grey.shade600,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    // Badge Sumber Foto
                                    Positioned(
                                      top: 6,
                                      right: 6,
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 6, vertical: 3),
                                        decoration: BoxDecoration(
                                          color: isActualLocal
                                              ? Colors.teal.shade900
                                                  .withValues(alpha: 0.85)
                                              : Colors.blue.shade900
                                                  .withValues(alpha: 0.85),
                                          borderRadius:
                                              BorderRadius.circular(6),
                                        ),
                                        child: Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Icon(
                                              isActualLocal
                                                  ? Icons.check_circle_rounded
                                                  : Icons.cloud_rounded,
                                              size: 11,
                                              color: Colors.white,
                                            ),
                                            const SizedBox(width: 3),
                                            Text(
                                              isActualLocal
                                                  ? 'Lokal HP'
                                                  : 'Cloud HD',
                                              style: const TextStyle(
                                                color: Colors.white,
                                                fontSize: 9.5,
                                                fontWeight: FontWeight.bold,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 8, vertical: 6),
                                color: Colors.white,
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      label,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 12,
                                      ),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                    const SizedBox(height: 2),
                                    Row(
                                      children: [
                                        Icon(
                                          Icons.zoom_in_rounded,
                                          size: 13,
                                          color: Colors.grey.shade600,
                                        ),
                                        const SizedBox(width: 3),
                                        Expanded(
                                          child: Text(
                                            key,
                                            style: TextStyle(
                                              fontSize: 10,
                                              color: Colors.grey.shade600,
                                            ),
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                        ),
                                      ],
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
      ),
    );
  }

  Widget _buildErrorPlaceholder() {
    return Container(
      color: Colors.grey.shade200,
      child: Center(
        child: Icon(Icons.broken_image_rounded,
            size: 36, color: Colors.grey.shade500),
      ),
    );
  }
}

/// Tampilan Fullscreen dengan Swipe antar foto secara halus (PageView)
class _FullScreenSwipeViewer extends StatefulWidget {
  const _FullScreenSwipeViewer({
    required this.store,
    required this.submission,
    required this.photoKeys,
    required this.initialIndex,
    required this.localFiles,
    required this.previews,
    required this.humanLabel,
  });

  final Store store;
  final CloudSubmission submission;
  final List<String> photoKeys;
  final int initialIndex;
  final Map<String, File> localFiles;
  final Map<String, Uint8List> previews;
  final String Function(String) humanLabel;

  @override
  State<_FullScreenSwipeViewer> createState() => _FullScreenSwipeViewerState();
}

class _FullScreenSwipeViewerState extends State<_FullScreenSwipeViewer> {
  late PageController _pageController;
  late int _currentIndex;
  final Map<String, Uint8List> _highResCache = {};
  bool _loadingCurrent = false;
  bool _isCurrentlyZoomed = false;

  @override
  void initState() {
    super.initState();
    _currentIndex = widget.initialIndex;
    _pageController = PageController(initialPage: widget.initialIndex);
    _ensureCurrentPhotoLoaded();
  }

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  void _onZoomChanged(bool zoomed) {
    if (_isCurrentlyZoomed != zoomed) {
      setState(() {
        _isCurrentlyZoomed = zoomed;
      });
    }
  }

  void _ensureCurrentPhotoLoaded() {
    final key = widget.photoKeys[_currentIndex];
    if (widget.localFiles.containsKey(key) ||
        widget.previews.containsKey(key) ||
        _highResCache.containsKey(key)) {
      return;
    }

    final driveId = widget.submission.driveIdFor(key);
    if (driveId == null || driveId.isEmpty || _loadingCurrent) return;

    setState(() => _loadingCurrent = true);
    widget.store.sheetsService
        .downloadPhotoBytes(widget.store.appsScriptUrl, driveId)
        .then((res) {
      if (!mounted) return;
      setState(() => _loadingCurrent = false);
      if (res.ok && res.data != null) {
        setState(() {
          _highResCache[key] = res.data!;
        });
      }
    }).catchError((_) {
      if (mounted) setState(() => _loadingCurrent = false);
    });
  }

  Future<void> _saveToGallery() async {
    final key = widget.photoKeys[_currentIndex];
    final local = widget.localFiles[key];
    final bytes = widget.previews[key] ?? _highResCache[key];

    File? fileToSave = local;
    if (fileToSave == null && bytes != null) {
      final temp = await getTemporaryDirectory();
      fileToSave = File('${temp.path}/$key.jpg');
      await fileToSave.writeAsBytes(bytes, flush: true);
    }

    if (fileToSave == null) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Foto belum siap disimpan.')),
      );
      return;
    }

    final saved = await saveFileToDeviceGallery(fileToSave,
        customName: '${key}_${widget.submission.username}.jpg');
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(saved
            ? 'Foto berhasil disimpan ke galeri perangkat!'
            : 'Gagal menyimpan foto ke galeri perangkat.'),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final key = widget.photoKeys[_currentIndex];
    final title = widget.humanLabel(key);

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black87,
        foregroundColor: Colors.white,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: const TextStyle(fontSize: 15)),
            Text(
              '${_currentIndex + 1} dari ${widget.photoKeys.length} • $key',
              style: const TextStyle(fontSize: 11, color: Colors.white70),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Simpan ke Galeri HP',
            onPressed: _saveToGallery,
            icon: const Icon(Icons.download_rounded),
          ),
        ],
      ),
      body: PageView.builder(
        controller: _pageController,
        physics: _isCurrentlyZoomed
            ? const NeverScrollableScrollPhysics()
            : const BouncingScrollPhysics(),
        itemCount: widget.photoKeys.length,
        onPageChanged: (idx) {
          setState(() {
            _currentIndex = idx;
            _isCurrentlyZoomed = false;
          });
          _ensureCurrentPhotoLoaded();
        },
        itemBuilder: (ctx, idx) {
          final pKey = widget.photoKeys[idx];
          final local = widget.localFiles[pKey];
          final bytes = widget.previews[pKey] ?? _highResCache[pKey];

          if (local != null && local.existsSync()) {
            return _SmoothZoomPhotoItem(
              key: ValueKey('file_$pKey'),
              imageProvider: FileImage(local),
              onZoomChanged: _onZoomChanged,
            );
          }

          if (bytes != null) {
            return _SmoothZoomPhotoItem(
              key: ValueKey('bytes_$pKey'),
              imageProvider: MemoryImage(bytes),
              onZoomChanged: _onZoomChanged,
            );
          }

          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const CircularProgressIndicator(color: Colors.white70),
                const SizedBox(height: 12),
                Text(
                  'Mengunduh foto ${widget.humanLabel(pKey)}...',
                  style: const TextStyle(color: Colors.white70, fontSize: 13),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

/// Item foto dengan gesture zoom super halus, double-tap zoom & pencegah lag
class _SmoothZoomPhotoItem extends StatefulWidget {
  const _SmoothZoomPhotoItem({
    super.key,
    required this.imageProvider,
    required this.onZoomChanged,
  });

  final ImageProvider imageProvider;
  final ValueChanged<bool> onZoomChanged;

  @override
  State<_SmoothZoomPhotoItem> createState() => _SmoothZoomPhotoItemState();
}

class _SmoothZoomPhotoItemState extends State<_SmoothZoomPhotoItem>
    with SingleTickerProviderStateMixin {
  late TransformationController _transformController;
  late AnimationController _animController;
  Animation<Matrix4>? _zoomAnimation;

  @override
  void initState() {
    super.initState();
    _transformController = TransformationController();
    _transformController.addListener(_handleTransformChanged);
    _animController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 220),
    )..addListener(() {
        if (_zoomAnimation != null) {
          _transformController.value = _zoomAnimation!.value;
        }
      });
  }

  @override
  void dispose() {
    _transformController.removeListener(_handleTransformChanged);
    _transformController.dispose();
    _animController.dispose();
    super.dispose();
  }

  void _handleTransformChanged() {
    final scale = _transformController.value.getMaxScaleOnAxis();
    widget.onZoomChanged(scale > 1.05);
  }

  void _handleDoubleTapDown(TapDownDetails details) {
    final scale = _transformController.value.getMaxScaleOnAxis();
    final Matrix4 endMatrix;
    if (scale > 1.1) {
      endMatrix = Matrix4.identity();
    } else {
      final pos = details.localPosition;
      endMatrix = Matrix4.identity()
        ..translate(-pos.dx * 1.5, -pos.dy * 1.5)
        ..scale(2.5);
    }
    _zoomAnimation = Matrix4Tween(
      begin: _transformController.value,
      end: endMatrix,
    ).animate(CurvedAnimation(parent: _animController, curve: Curves.easeOutCubic));
    _animController.forward(from: 0.0);
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onDoubleTapDown: _handleDoubleTapDown,
      onDoubleTap: () {},
      child: InteractiveViewer(
        transformationController: _transformController,
        clipBehavior: Clip.none,
        minScale: 1.0,
        maxScale: 6.0,
        panEnabled: true,
        scaleEnabled: true,
        child: Center(
          child: RepaintBoundary(
            child: Image(
              image: widget.imageProvider,
              fit: BoxFit.contain,
              gaplessPlayback: true,
              filterQuality: FilterQuality.medium,
            ),
          ),
        ),
      ),
    );
  }
}
