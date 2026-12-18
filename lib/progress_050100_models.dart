// Models for Dokumentasi 0% 50% 100%
import 'dart:math' as math;
import 'models.dart';

/// Model untuk satu baris titik pengamatan dalam Dokumentasi 0% 50% 100%
class Progress050100Titik {
  Progress050100Titik({
    required this.titikIndex,
    this.label = '',
    required this.slotCol1,
    required this.slotCol2,
    required this.slotCol3,
  });

  final int titikIndex;
  String label;
  String slotCol1;
  String slotCol2;
  String slotCol3;

  Map<String, dynamic> toJson() => {
        'titikIndex': titikIndex,
        'label': label,
        'slotCol1': slotCol1,
        'slotCol2': slotCol2,
        'slotCol3': slotCol3,
      };

  factory Progress050100Titik.fromJson(Map<String, dynamic> j) =>
      Progress050100Titik(
        titikIndex: (j['titikIndex'] as num?)?.toInt() ?? 1,
        label: j['label'] as String? ?? '',
        slotCol1: j['slotCol1'] as String? ?? '',
        slotCol2: j['slotCol2'] as String? ?? '',
        slotCol3: j['slotCol3'] as String? ?? '',
      );
}

/// Model untuk 1 halaman Dokumentasi 0% 50% 100% (berisi 2 baris Titik x 3 kolom = 6 foto)
class Progress050100Page {
  Progress050100Page({
    required this.pageIndex,
    List<Progress050100Titik>? titiks,
  }) : titiks = titiks ??
            [
              Progress050100Titik(
                titikIndex: (pageIndex - 1) * 2 + 1,
                label: 'Titik ${(pageIndex - 1) * 2 + 1}',
                slotCol1: 'p050100_p${pageIndex}_t1_c1',
                slotCol2: 'p050100_p${pageIndex}_t1_c2',
                slotCol3: 'p050100_p${pageIndex}_t1_c3',
              ),
              Progress050100Titik(
                titikIndex: (pageIndex - 1) * 2 + 2,
                label: 'Titik ${(pageIndex - 1) * 2 + 2}',
                slotCol1: 'p050100_p${pageIndex}_t2_c1',
                slotCol2: 'p050100_p${pageIndex}_t2_c2',
                slotCol3: 'p050100_p${pageIndex}_t2_c3',
              ),
            ];

  final int pageIndex;
  List<Progress050100Titik> titiks;

  Map<String, dynamic> toJson() => {
        'pageIndex': pageIndex,
        'titiks': titiks.map((t) => t.toJson()).toList(),
      };

  factory Progress050100Page.fromJson(Map<String, dynamic> j) =>
      Progress050100Page(
        pageIndex: (j['pageIndex'] as num?)?.toInt() ?? 1,
        titiks: (j['titiks'] as List?)
            ?.whereType<Map>()
            .map((e) => Progress050100Titik.fromJson(Map<String, dynamic>.from(e)))
            .toList(),
      );
}

DateTime _normalizeProgress050100Date(DateTime? d) {
  final raw = d ?? DateTime.now();
  final v = raw.isUtc ? raw.toLocal() : raw;
  return DateTime(v.year, v.month, v.day);
}

DateTime _inferProgress050100DateFromMeta(
  Map<String, PhotoMeta> meta,
  DateTime? fallbackDate,
) {
  DateTime? newest;
  for (final m in meta.values) {
    final t = m.time.isUtc ? m.time.toLocal() : m.time;
    if (newest == null || t.isAfter(newest)) newest = t;
  }
  return _normalizeProgress050100Date(newest ?? fallbackDate);
}

DateTime _parseProgress050100Date(
  dynamic raw, {
  Map<String, PhotoMeta> meta = const {},
  DateTime? fallbackDate,
}) {
  if (raw is String && raw.trim().isNotEmpty) {
    final parsed = DateTime.tryParse(raw.trim());
    if (parsed != null) return _normalizeProgress050100Date(parsed);
  }
  return _inferProgress050100DateFromMeta(meta, fallbackDate);
}

/// Model utama proyek Dokumentasi Progres Fisik 0% 50% 100%
class Progress050100Project {
  Progress050100Project({
    this.pekerjaan =
        'BELANJA MODAL BANGUNAN GEDUNG KANTOR (PEMELIHARAAN KANTOR DINAS PERPUSTAKAAN)',
    this.lokasi = 'DINAS PERPUSTAKAAN DAN KEARSIPAN KOTA MOJOKERTO',
    this.tahun = '2026',
    DateTime? tanggal,
    List<String>? colHeaders,
    List<Progress050100Page>? pages,
    Map<String, PhotoMeta>? photoMeta,
  })  : tanggal = _normalizeProgress050100Date(tanggal),
        colHeaders = colHeaders ??
            ['DOKUMENTASI 0%', 'DOKUMENTASI 50%', 'DOKUMENTASI 100%'],
        pages = pages ?? [Progress050100Page(pageIndex: 1)],
        photoMeta = photoMeta ?? {};

  String pekerjaan;
  String lokasi;
  String tahun;
  DateTime tanggal;
  List<String> colHeaders; // Tiga kolom header yang dapat di-CRUD bebas (misal 0% diubah ke 5%)
  List<Progress050100Page> pages;
  Map<String, PhotoMeta> photoMeta;

  int get totalPhotosCount => pages.length * 6;

  Map<String, dynamic> toJson() => {
        'pekerjaan': pekerjaan,
        'lokasi': lokasi,
        'tahun': tahun,
        'tanggal':
            '${tanggal.year}-${tanggal.month.toString().padLeft(2, '0')}-${tanggal.day.toString().padLeft(2, '0')}',
        'colHeaders': colHeaders,
        'pages': pages.map((p) => p.toJson()).toList(),
        'photoMeta': photoMeta.map((k, v) => MapEntry(k, v.toJson())),
      };

  factory Progress050100Project.fromJson(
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
    return Progress050100Project(
      pekerjaan: j['pekerjaan'] as String? ??
          'BELANJA MODAL BANGUNAN GEDUNG KANTOR (PEMELIHARAAN KANTOR DINAS PERPUSTAKAAN)',
      lokasi: j['lokasi'] as String? ??
          'DINAS PERPUSTAKAAN DAN KEARSIPAN KOTA MOJOKERTO',
      tahun: j['tahun'] as String? ?? '2026',
      tanggal: _parseProgress050100Date(
        j['tanggal'],
        meta: parsedMeta,
        fallbackDate: fallbackDate,
      ),
      colHeaders: (j['colHeaders'] as List?)
              ?.map((e) => e.toString())
              .toList() ??
          ['DOKUMENTASI 0%', 'DOKUMENTASI 50%', 'DOKUMENTASI 100%'],
      pages: (j['pages'] as List?)
          ?.whereType<Map>()
          .map((e) => Progress050100Page.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
      photoMeta: parsedMeta,
    );
  }

  Progress050100Page addPage() {
    final nextIdx = pages.isEmpty
        ? 1
        : pages.map((p) => p.pageIndex).reduce(math.max) + 1;
    final newPage = Progress050100Page(pageIndex: nextIdx);
    pages.add(newPage);
    return newPage;
  }

  bool removePage(int pageIndex) {
    if (pages.length <= 1) return false;
    pages.removeWhere((p) => p.pageIndex == pageIndex);
    return true;
  }
}
