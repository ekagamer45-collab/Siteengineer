// Models for Dokumentasi Pekerjaan Harian
import 'dart:math' as math;
import 'models.dart';

/// Model untuk slot foto dalam Dokumentasi Kegiatan Harian
class DailyDocPhotoSlot {
  DailyDocPhotoSlot({
    required this.slotId,
    this.caption = '',
    this.note = '',
  });

  final String slotId;
  String caption;
  String note;

  Map<String, dynamic> toJson() => {
        'slotId': slotId,
        'caption': caption,
        'note': note,
      };

  factory DailyDocPhotoSlot.fromJson(Map<String, dynamic> j) => DailyDocPhotoSlot(
        slotId: j['slotId'] as String? ?? '',
        caption: j['caption'] as String? ?? '',
        note: j['note'] as String? ?? '',
      );
}

/// Model untuk 1 halaman Dokumentasi Kegiatan Harian (6 foto: 3 kolom x 2 baris)
class DailyDocPage {
  DailyDocPage({
    required this.pageIndex,
    this.sectionTitle =
        'Pemeliharaan Kantor Dinas Perpustakaan dan Kearsipan',
    List<DailyDocPhotoSlot>? slots,
  }) : slots = slots ??
            List.generate(
              6,
              (i) => DailyDocPhotoSlot(slotId: 'daily_p${pageIndex}_s${i + 1}'),
            );

  final int pageIndex;
  String sectionTitle;
  List<DailyDocPhotoSlot> slots;

  Map<String, dynamic> toJson() => {
        'pageIndex': pageIndex,
        'sectionTitle': sectionTitle,
        'slots': slots.map((s) => s.toJson()).toList(),
      };

  factory DailyDocPage.fromJson(Map<String, dynamic> j) => DailyDocPage(
        pageIndex: (j['pageIndex'] as num?)?.toInt() ?? 1,
        sectionTitle: j['sectionTitle'] as String? ??
            'Pemeliharaan Kantor Dinas Perpustakaan dan Kearsipan',
        slots: (j['slots'] as List?)
            ?.whereType<Map>()
            .map((e) => DailyDocPhotoSlot.fromJson(Map<String, dynamic>.from(e)))
            .toList(),
      );
}

/// Model utama proyek Dokumentasi Kegiatan Harian
DateTime _normalizeDailyDocDate(DateTime? d) {
  final raw = d ?? DateTime.now();
  final v = raw.isUtc ? raw.toLocal() : raw;
  return DateTime(v.year, v.month, v.day);
}

DateTime _inferDailyDocDateFromMeta(
  Map<String, PhotoMeta> meta,
  DateTime? fallbackDate,
) {
  DateTime? newest;
  for (final m in meta.values) {
    final t = m.time.isUtc ? m.time.toLocal() : m.time;
    if (newest == null || t.isAfter(newest)) newest = t;
  }
  return _normalizeDailyDocDate(newest ?? fallbackDate);
}

DateTime _parseDailyDocDate(
  dynamic raw, {
  Map<String, PhotoMeta> meta = const {},
  DateTime? fallbackDate,
}) {
  if (raw is String && raw.trim().isNotEmpty) {
    final parsed = DateTime.tryParse(raw.trim());
    if (parsed != null) return _normalizeDailyDocDate(parsed);
  }
  return _inferDailyDocDateFromMeta(meta, fallbackDate);
}

class DailyDocProject {
  DailyDocProject({
    this.pekerjaan =
        'Belanja Modal Bangunan Gedung Kantor (Pemeliharaan Kantor Dinas Perpustakaan dan Kearsipan;\n'
            'Pemeliharaan Gedung Depo Arsip; Pemeliharaan Perpustakaan Kontainer RTH)',
    this.lokasi = 'KOTA MOJOKERTO',
    this.tahun = '2026',
    DateTime? tanggal,
    List<DailyDocPage>? pages,
    Map<String, PhotoMeta>? photoMeta,
  })  : tanggal = _normalizeDailyDocDate(tanggal),
        pages = pages ?? [DailyDocPage(pageIndex: 1)],
        photoMeta = photoMeta ?? {};

  String pekerjaan;
  String lokasi;
  String tahun;
  DateTime tanggal;
  List<DailyDocPage> pages;
  Map<String, PhotoMeta> photoMeta;

  int get totalPhotosCount => pages.fold(0, (sum, p) => sum + p.slots.length);

  Map<String, dynamic> toJson() => {
        'pekerjaan': pekerjaan,
        'lokasi': lokasi,
        'tahun': tahun,
        'tanggal':
            '${tanggal.year}-${tanggal.month.toString().padLeft(2, '0')}-${tanggal.day.toString().padLeft(2, '0')}',
        'pages': pages.map((p) => p.toJson()).toList(),
        'photoMeta': photoMeta.map((k, v) => MapEntry(k, v.toJson())),
      };

  factory DailyDocProject.fromJson(
    Map<String, dynamic> j, {
    DateTime? fallbackDate,
  }) {
    final parsedMeta = (j['photoMeta'] as Map?)?.map(
          (k, v) => MapEntry(
            k.toString(),
            PhotoMeta.fromJson(Map<String, dynamic>.from(v as Map)),
          ),
        ) ??
        <String, PhotoMeta>{};
    return DailyDocProject(
      pekerjaan: j['pekerjaan'] as String? ??
          'Belanja Modal Bangunan Gedung Kantor (Pemeliharaan Kantor Dinas Perpustakaan dan Kearsipan;\n'
              'Pemeliharaan Gedung Depo Arsip; Pemeliharaan Perpustakaan Kontainer RTH)',
      lokasi: j['lokasi'] as String? ?? 'KOTA MOJOKERTO',
      tahun: j['tahun'] as String? ?? '2026',
      tanggal: _parseDailyDocDate(
        j['tanggal'],
        meta: parsedMeta,
        fallbackDate: fallbackDate,
      ),
      pages: (j['pages'] as List?)
          ?.whereType<Map>()
          .map((e) => DailyDocPage.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
      photoMeta: parsedMeta,
    );
  }

  DailyDocPage addPage() {
    final nextIdx = pages.isEmpty
        ? 1
        : pages.map((p) => p.pageIndex).reduce(math.max) + 1;
    final newPage = DailyDocPage(
      pageIndex: nextIdx,
      sectionTitle: pages.isNotEmpty
          ? pages.last.sectionTitle
          : 'Pemeliharaan Kantor Dinas Perpustakaan dan Kearsipan',
    );
    pages.add(newPage);
    return newPage;
  }

  bool removePage(int pageIndex) {
    if (pages.length <= 1) return false;
    pages.removeWhere((p) => p.pageIndex == pageIndex);
    return true;
  }
}
