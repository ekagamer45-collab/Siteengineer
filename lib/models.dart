import 'dart:convert';

const hariNama = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
  'Minggu'
];
const cuacaNama = ['Cerah', 'Gerimis', 'Hujan'];

/// Batas baris di template Excel.
const maxWorkers = 10, maxTools = 10, maxMaterials = 14, maxActs = 10;
const maxWeatherPeriods = 10;

const legacyWeatherRanges = [
  ('07:00', '10:00'),
  ('10:00', '12:00'),
  ('12:00', '13:00'),
  ('13:00', '15:00'),
  ('15:00', '16:00'),
];

int _uniformWeather(List<int> values) {
  if (values.isEmpty || values.any((value) => value != values.first)) return -1;
  return values.first;
}

/// Mengurai tanggal `mulai` (mendukung ISO UTC maupun lokal) dan selalu
/// menormalisasi ke hari Senin minggu tersebut agar `H1..H7` selalu presisi Senin..Minggu.
DateTime parseProjectMondayMulai(dynamic raw, {DateTime? fallback}) {
  DateTime dt;
  if (raw is DateTime) {
    dt = raw.isUtc ? raw.toLocal() : raw;
  } else if (raw is String && raw.trim().isNotEmpty) {
    final parsed = DateTime.parse(raw.trim());
    dt = parsed.isUtc ? parsed.toLocal() : parsed;
  } else {
    dt = fallback ?? DateTime.now();
  }
  final norm = DateTime(dt.year, dt.month, dt.day);
  return norm.subtract(Duration(days: norm.weekday - 1));
}

const _satuan = [
  '',
  'Satu',
  'Dua',
  'Tiga',
  'Empat',
  'Lima',
  'Enam',
  'Tujuh',
  'Delapan',
  'Sembilan'
];

/// 1 -> "Satu", 10 -> "Sepuluh", 21 -> "Dua Puluh Satu" (sampai 99)
String terbilang(int n) {
  if (n < 10) return n == 0 ? 'Nol' : _satuan[n];
  if (n == 10) return 'Sepuluh';
  if (n == 11) return 'Sebelas';
  if (n < 20) return '${_satuan[n - 10]} Belas';
  if (n < 100) {
    final p = n ~/ 10, s = n % 10;
    return '${_satuan[p]} Puluh${s == 0 ? '' : ' ${_satuan[s]}'}';
  }
  return '$n';
}

String angkaTerbilang(int n) => '$n (${terbilang(n)})';

class Worker {
  Worker(this.name, [this.count = 0]);
  String name;
  int count;
  Map<String, dynamic> toJson() => {'name': name, 'count': count};
  factory Worker.fromJson(Map<String, dynamic> j) =>
      Worker(j['name'] as String? ?? '', (j['count'] as num?)?.toInt() ?? 0);
}

class Activity {
  Activity({this.text = '', this.volume = '', this.unit = '', this.note = ''});
  String text, volume, unit, note;
  Map<String, dynamic> toJson() =>
      {'text': text, 'volume': volume, 'unit': unit, 'note': note};
  factory Activity.fromJson(Map<String, dynamic> j) => Activity(
        text: j['text'] as String? ?? '',
        volume: j['volume'] as String? ?? '',
        unit: j['unit'] as String? ?? '',
        note: j['note'] as String? ?? '',
      );
  Activity copy() =>
      Activity(text: text, volume: volume, unit: unit, note: note);
}

class WeatherPeriod {
  WeatherPeriod({
    this.start = '07:00',
    this.end = '16:00',
    this.condition = -1,
  });

  String start;
  String end;
  int condition;

  Map<String, dynamic> toJson() => {
        'start': start,
        'end': end,
        'condition': condition,
      };

  factory WeatherPeriod.fromJson(Map<String, dynamic> json) => WeatherPeriod(
        start: json['start'] as String? ?? '07:00',
        end: json['end'] as String? ?? '16:00',
        condition: (json['condition'] as num?)?.toInt() ?? -1,
      );

  WeatherPeriod copy() =>
      WeatherPeriod(start: start, end: end, condition: condition);
}

List<int> _sanitizeWeather(List<dynamic>? raw) {
  final out = List<int>.filled(5, 0);
  if (raw != null) {
    for (var i = 0; i < 5 && i < raw.length; i++) {
      final v = (raw[i] as num?)?.toInt() ?? 0;
      out[i] = (v >= -1 && v <= 2) ? v : 0;
    }
  }
  return out;
}

List<String> _dedupList(List<String> src) {
  final seen = <String>{};
  final res = <String>[];
  for (final item in src) {
    final trim = item.trim();
    final lower = trim.toLowerCase();
    if (trim.isNotEmpty && !seen.contains(lower)) {
      seen.add(lower);
      res.add(trim);
    }
  }
  return res;
}

/// Konfigurasi ruang dokumentasi yang dapat disesuaikan (nama ruang dan tampak).
class RoomConfig {
  RoomConfig({
    required this.id,
    required this.name,
    List<String>? views,
  }) : views = views ??
            [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)',
            ];

  final String id;
  String name;
  List<String> views;

  RoomConfig copy() => RoomConfig(
        id: id,
        name: name,
        views: [...views],
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'views': views,
      };

  factory RoomConfig.fromJson(Map<String, dynamic> j) => RoomConfig(
        id: j['id'] as String? ??
            'room_${DateTime.now().microsecondsSinceEpoch}',
        name: j['name'] as String? ?? 'RUANG',
        views: (j['views'] as List?)?.cast<String>() ??
            [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)',
            ],
      );

  static List<RoomConfig> defaultRooms() {
    final standard = RoomTemplate.defaultRevitalisasiPresets()
        .firstWhere((template) => template.id == 'preset_revit_sd_lengkap');
    return standard.revitRooms!.map((room) => room.copy()).toList();
  }
}

/// Template susunan ruang (Revitalisasi & Rehabilitasi) yang dapat disimpan dan digunakan kembali.
class RoomTemplate {
  RoomTemplate({
    required this.id,
    required this.name,
    required this.programType,
    required this.createdAt,
    this.isPreset = false,
    this.description = '',
    List<RoomConfig>? revitRooms,
    List<String>? rehabPhotoLabels,
  })  : revitRooms = revitRooms?.map((r) => r.copy()).toList(),
        rehabPhotoLabels = rehabPhotoLabels != null
            ? List<String>.from(rehabPhotoLabels)
            : null;

  final String id;
  String name;
  final String programType; // 'revitalisasi' | 'rehabilitasi'
  final DateTime createdAt;
  final bool isPreset;
  final String description;
  final List<RoomConfig>? revitRooms;
  final List<String>? rehabPhotoLabels;

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'programType': programType,
        'createdAt': createdAt.toIso8601String(),
        'isPreset': isPreset,
        'description': description,
        if (revitRooms != null)
          'revitRooms': revitRooms!.map((e) => e.toJson()).toList(),
        if (rehabPhotoLabels != null) 'rehabPhotoLabels': rehabPhotoLabels,
      };

  factory RoomTemplate.fromJson(Map<String, dynamic> j) => RoomTemplate(
        id: j['id'] as String? ??
            'tpl_${DateTime.now().millisecondsSinceEpoch}',
        name: j['name'] as String? ?? 'Template Ruang',
        programType: j['programType'] as String? ?? 'revitalisasi',
        createdAt: DateTime.tryParse(j['createdAt'] as String? ?? '') ??
            DateTime.now(),
        isPreset: j['isPreset'] == true,
        description: j['description'] as String? ?? '',
        revitRooms: (j['revitRooms'] as List?)
            ?.whereType<Map>()
            .map((e) => RoomConfig.fromJson(Map<String, dynamic>.from(e)))
            .toList(),
        rehabPhotoLabels: (j['rehabPhotoLabels'] as List?)?.cast<String>(),
      );

  static List<RoomTemplate> defaultRevitalisasiPresets() => [
        RoomTemplate(
          id: 'preset_revit_sd_lengkap',
          name: 'SD Standar Lengkap (10 Ruang)',
          programType: 'revitalisasi',
          isPreset: true,
          description:
              'Ruang Kelas 1-6, Ruang Guru & Kepsek, Perpustakaan, Toilet, Penataan Lingkungan',
          createdAt: DateTime(2026, 1, 1),
          revitRooms: [
            RoomConfig(id: 'r_k1', name: 'RUANG KELAS 1', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_k2', name: 'RUANG KELAS 2', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_k3', name: 'RUANG KELAS 3', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_k4', name: 'RUANG KELAS 4', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_k5', name: 'RUANG KELAS 5', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_k6', name: 'RUANG KELAS 6', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_guru', name: 'RUANG GURU & KEPSEK', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_perpus', name: 'RUANG PERPUSTAKAAN', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_toilet', name: 'TOILET & SANITASI', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK DALAM) – foto 1',
              '(TAMPAK DALAM) – foto 2',
              '(TAMPAK DALAM) – foto 3',
              '(TAMPAK DALAM) – foto 4'
            ]),
            RoomConfig(
                id: 'r_lingkungan',
                name: 'PENATAAN LINGKUNGAN',
                views: ['– foto 1', '– foto 2']),
          ],
        ),
        RoomTemplate(
          id: 'preset_revit_sd_3ruang',
          name: 'SD 3 Ruang + Kantor (5 Ruang)',
          programType: 'revitalisasi',
          isPreset: true,
          description: 'Ruang Kelas 1-3, Kantor Guru, Toilet',
          createdAt: DateTime(2026, 1, 1),
          revitRooms: [
            RoomConfig(id: 'r_k1', name: 'RUANG KELAS 1', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_k2', name: 'RUANG KELAS 2', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_k3', name: 'RUANG KELAS 3', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_kantor', name: 'KANTOR & RUANG GURU', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_toilet', name: 'TOILET', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK DALAM) – foto 1',
              '(TAMPAK DALAM) – foto 2'
            ]),
          ],
        ),
        RoomTemplate(
          id: 'preset_revit_smp',
          name: 'SMP / MTs Standar (8 Ruang)',
          programType: 'revitalisasi',
          isPreset: true,
          description:
              'Ruang Kelas, Lab Komputer, Lab IPA, Perpustakaan, Kantor, Toilet, Lapangan',
          createdAt: DateTime(2026, 1, 1),
          revitRooms: [
            RoomConfig(id: 'r_k7', name: 'RUANG KELAS 7', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_k8', name: 'RUANG KELAS 8', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_k9', name: 'RUANG KELAS 9', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_lab_komp', name: 'LABORATORIUM KOMPUTER', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM) – 1',
              '(TAMPAK DALAM) – 2'
            ]),
            RoomConfig(id: 'r_lab_ipa', name: 'LABORATORIUM IPA', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM) – 1',
              '(TAMPAK DALAM) – 2'
            ]),
            RoomConfig(id: 'r_perpus', name: 'PERPUSTAKAAN', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK BELAKANG)',
              '(TAMPAK DALAM)'
            ]),
            RoomConfig(id: 'r_kantor', name: 'KANTOR & RUANG GURU', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK DALAM) – 1',
              '(TAMPAK DALAM) – 2'
            ]),
            RoomConfig(id: 'r_toilet', name: 'TOILET SISWA & GURU', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK DALAM) – foto 1',
              '(TAMPAK DALAM) – foto 2',
              '(TAMPAK DALAM) – foto 3'
            ]),
          ],
        ),
        RoomTemplate(
          id: 'preset_revit_sanitasi',
          name: 'Khusus Sanitasi / Toilet (5 Ruang)',
          programType: 'revitalisasi',
          isPreset: true,
          description:
              'Toilet Siswa Putra, Putri, Guru, Tempat Cuci Tangan, Saluran Air',
          createdAt: DateTime(2026, 1, 1),
          revitRooms: [
            RoomConfig(id: 'r_toilet_pa', name: 'TOILET SISWA PUTRA', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK DALAM) – 1',
              '(TAMPAK DALAM) – 2'
            ]),
            RoomConfig(id: 'r_toilet_pi', name: 'TOILET SISWA PUTRI', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK SAMPING)',
              '(TAMPAK DALAM) – 1',
              '(TAMPAK DALAM) – 2'
            ]),
            RoomConfig(id: 'r_toilet_guru', name: 'TOILET GURU', views: [
              '(TAMPAK DEPAN)',
              '(TAMPAK DALAM) – 1',
              '(TAMPAK DALAM) – 2'
            ]),
            RoomConfig(
                id: 'r_wastafel',
                name: 'TEMPAT CUCI TANGAN / WASTAFEL',
                views: ['– foto 1', '– foto 2', '– foto 3']),
            RoomConfig(
                id: 'r_saluran',
                name: 'SALURAN & RESAPAN SANITASI',
                views: ['– foto 1', '– foto 2']),
          ],
        ),
      ];

  static List<RoomTemplate> defaultRehabilitasiPresets() => [
        RoomTemplate(
          id: 'preset_rehab_kelas',
          name: 'Rehab Ruang Kelas Standar',
          programType: 'rehabilitasi',
          isPreset: true,
          description:
              'Tampak Ruang Kelas, Rangka Atap, Plafon, Lantai, Pengecatan',
          createdAt: DateTime(2026, 1, 1),
          rehabPhotoLabels: [
            'Ruang Kelas - Tampak Depan',
            'Ruang Kelas - Tampak Belakang',
            'Ruang Kelas - Tampak Interior / Dalam',
            'Pekerjaan Rangka Atap & Kuda-kuda',
            'Pekerjaan Plafon & Lantai Keramik',
            'Pekerjaan Pengecatan & Finishing',
          ],
        ),
        RoomTemplate(
          id: 'preset_rehab_sanitasi',
          name: 'Rehab Toilet & Sanitasi',
          programType: 'rehabilitasi',
          isPreset: true,
          description:
              'Bongkaran, Dinding Keramik, Pasang Kloset, Pintu PVC, Saluran Air',
          createdAt: DateTime(2026, 1, 1),
          rehabPhotoLabels: [
            'Pembongkaran Toilet Lama & Galian',
            'Pemasangan Keramik Dinding & Lantai',
            'Pemasangan Kloset & Sanitary',
            'Pemasangan Pintu PVC & Ventilasi',
            'Instalasi Pemipaan & Saluran Air Bersih',
            'Finishing Toilet Selesai Berfungsi',
          ],
        ),
        RoomTemplate(
          id: 'preset_rehab_atap',
          name: 'Rehab Atap, Plafon & Kusen',
          programType: 'rehabilitasi',
          isPreset: true,
          description:
              'Bongkar Atap Lama, Rangka Baja Ringan, Genteng, Plafon GRC, Kusen',
          createdAt: DateTime(2026, 1, 1),
          rehabPhotoLabels: [
            'Kondisi Atap & Plafon Lama Rusak',
            'Pemasangan Rangka Baja Ringan Kuda-kuda',
            'Pemasangan Penutup Atap Genteng / Spandek',
            'Pemasangan Rangka & Plafon GRC / Gypsum',
            'Penggantian Kusen Pintu & Jendela',
            'Pengecatan Plafon & Dinding Selesai',
          ],
        ),
      ];
}

class DayReport {
  DayReport({
    List<Worker>? workers,
    List<String>? tools,
    List<String>? materials,
    List<int>? weather,
    List<Activity>? acts,
    List<WeatherPeriod>? weatherPeriods,
    int? weatherCondition,
    this.weatherStart = '07:00',
    this.weatherEnd = '16:00',
  })  : workers = workers ?? [Worker('Tukang'), Worker('Pekerja')],
        tools = _dedupList(tools ?? []),
        materials = _dedupList(materials ?? []),
        weather = _sanitizeWeather(weather),
        weatherCondition =
            weatherCondition ?? _uniformWeather(_sanitizeWeather(weather)),
        weatherPeriods = weatherPeriods ??
            _defaultWeatherPeriods(
              _sanitizeWeather(weather),
              weatherCondition ?? _uniformWeather(_sanitizeWeather(weather)),
              weatherStart,
              weatherEnd,
            ),
        acts = acts ?? [];

  List<Worker> workers;
  List<String> tools, materials;
  List<int>
      weather; // Legacy per-interval values retained for older saved reports.
  int weatherCondition; // 0 cerah, 1 gerimis, 2 hujan, -1 belum dipilih
  String weatherStart, weatherEnd;
  List<WeatherPeriod> weatherPeriods;
  List<Activity> acts;

  Map<String, dynamic> toJson() => {
        'workers': workers.map((e) => e.toJson()).toList(),
        'tools': tools,
        'materials': materials,
        'weather': weather,
        'weatherCondition': weatherCondition,
        'weatherStart': weatherStart,
        'weatherEnd': weatherEnd,
        'weatherPeriods': weatherPeriods.map((e) => e.toJson()).toList(),
        'acts': acts.map((e) => e.toJson()).toList(),
      };
  factory DayReport.fromJson(Map<String, dynamic> j) => DayReport(
        workers: (j['workers'] as List?)
            ?.map((e) => Worker.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList(),
        tools: (j['tools'] as List?)?.map((e) => e.toString()).toList(),
        materials: (j['materials'] as List?)?.map((e) => e.toString()).toList(),
        weather: _sanitizeWeather(j['weather'] as List?),
        weatherCondition: (j['weatherCondition'] as num?)?.toInt() ??
            (j['weatherPeriods'] is List ? null : -1),
        weatherStart: j['weatherStart'] as String? ?? '07:00',
        weatherEnd: j['weatherEnd'] as String? ?? '16:00',
        weatherPeriods: (j['weatherPeriods'] as List?)
            ?.whereType<Map>()
            .map((e) => WeatherPeriod.fromJson(Map<String, dynamic>.from(e)))
            .toList(),
        acts: (j['acts'] as List?)
            ?.map((e) => Activity.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList(),
      );

  /// Salin isi dari hari lain (tanpa foto).
  void copyFrom(DayReport o) {
    workers = o.workers.map((e) => Worker(e.name, e.count)).toList();
    tools = [...o.tools];
    materials = [...o.materials];
    weather = [...o.weather];
    weatherCondition = o.weatherCondition;
    weatherStart = o.weatherStart;
    weatherEnd = o.weatherEnd;
    weatherPeriods = o.weatherPeriods.map((e) => e.copy()).toList();
    acts = o.acts.map((e) => e.copy()).toList();
  }
}

List<WeatherPeriod> _defaultWeatherPeriods(
  List<int> weather,
  int condition,
  String start,
  String end,
) {
  if (condition >= 0 && condition < cuacaNama.length) {
    return [WeatherPeriod(start: start, end: end, condition: condition)];
  }
  return [
    for (var i = 0; i < weather.length; i++)
      if (weather[i] >= 0)
        WeatherPeriod(
          start: legacyWeatherRanges[i].$1,
          end: legacyWeatherRanges[i].$2,
          condition: weather[i],
        ),
  ];
}

/// Metadata foto tiap slot (disimpan di project.json -> photoMeta[slotId]).
class PhotoMeta {
  PhotoMeta({
    required this.hasGps,
    required this.time,
    this.lat,
    this.lng,
    this.accuracy,
    this.address = '',
  });
  final bool hasGps;
  final double? lat;
  final double? lng;
  final double? accuracy;
  final String address;
  final DateTime time;

  Map<String, dynamic> toJson() => {
        'hasGps': hasGps,
        if (lat != null) 'lat': lat,
        if (lng != null) 'lng': lng,
        if (accuracy != null) 'accuracy': accuracy,
        if (address.isNotEmpty) 'address': address,
        'time': time.toIso8601String(),
      };

  factory PhotoMeta.fromJson(Map<String, dynamic> j) => PhotoMeta(
        hasGps: j['hasGps'] as bool? ?? (j['lat'] != null && j['lng'] != null),
        lat: (j['lat'] as num?)?.toDouble(),
        lng: (j['lng'] as num?)?.toDouble(),
        accuracy: (j['accuracy'] as num?)?.toDouble(),
        address: j['address'] as String? ?? '',
        time: j['time'] != null
            ? DateTime.parse(j['time'] as String)
            : DateTime.now(),
      );
}

class Project {
  Project({
    required this.school,
    required this.npsn,
    required this.kab,
    required this.prov,
    required this.ketua,
    required this.pengawas,
    required this.minggu,
    required this.bulan,
    required this.mulai,
    required List<String> toolsMaster,
    required List<String> materialsMaster,
    List<DayReport>? days,
    this.allowGallery = true,
    Map<String, PhotoMeta>? photoMeta,
    List<RoomConfig>? rooms,
    this.sigKetuaMode = 'default',
    this.sigPengawasMode = 'default',
  })  : toolsMaster = _dedupList(toolsMaster),
        materialsMaster = _dedupList(materialsMaster),
        days = days ?? List.generate(7, (_) => DayReport()),
        photoMeta = photoMeta ?? {},
        rooms = (rooms == null || rooms.isEmpty)
            ? RoomConfig.defaultRooms()
            : rooms;

  String school, npsn, kab, prov, ketua, pengawas;
  int minggu, bulan;
  DateTime mulai; // hari Senin minggu ini
  List<String> toolsMaster, materialsMaster;
  List<DayReport> days; // 7 hari: Senin..Minggu
  bool allowGallery;
  Map<String, PhotoMeta> photoMeta; // slotId -> metadata GPS/waktu
  List<RoomConfig> rooms; // konfigurasi ruang & tampak foto
  String sigKetuaMode; // 'default', 'custom', 'none'
  String sigPengawasMode; // 'default', 'custom', 'none'

  DateTime dateOf(int i) => DateTime(mulai.year, mulai.month, mulai.day + i);

  Map<String, dynamic> toJson() => {
        'school': school,
        'npsn': npsn,
        'kab': kab,
        'prov': prov,
        'ketua': ketua,
        'pengawas': pengawas,
        'minggu': minggu,
        'bulan': bulan,
        'mulai': mulai.toIso8601String(),
        'toolsMaster': toolsMaster,
        'materialsMaster': materialsMaster,
        'days': days.map((e) => e.toJson()).toList(),
        'allowGallery': allowGallery,
        'photoMeta': photoMeta.map((k, v) => MapEntry(k, v.toJson())),
        'rooms': rooms.map((e) => e.toJson()).toList(),
        'sigKetuaMode': sigKetuaMode,
        'sigPengawasMode': sigPengawasMode,
      };

  factory Project.fromJson(Map<String, dynamic> j) => Project(
        school: j['school'] as String? ?? '',
        npsn: j['npsn'] as String? ?? '',
        kab: j['kab'] as String? ?? '',
        prov: j['prov'] as String? ?? '',
        ketua: j['ketua'] as String? ?? '',
        pengawas: j['pengawas'] as String? ?? '',
        minggu: (j['minggu'] as num?)?.toInt() ?? 1,
        bulan: (j['bulan'] as num?)?.toInt() ?? 1,
        mulai: parseProjectMondayMulai(j['mulai']),
        toolsMaster: (j['toolsMaster'] as List?)?.cast<String>() ?? [],
        materialsMaster: (j['materialsMaster'] as List?)?.cast<String>() ?? [],
        days: (j['days'] as List?)
            ?.map(
                (e) => DayReport.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList(),
        allowGallery: j['allowGallery'] as bool? ?? true,
        photoMeta: j['photoMeta'] is Map
            ? (j['photoMeta'] as Map).map(
                (k, v) => MapEntry(k.toString(),
                    PhotoMeta.fromJson(Map<String, dynamic>.from(v as Map))),
              )
            : {},
        rooms: (j['rooms'] is List && (j['rooms'] as List).isNotEmpty)
            ? (j['rooms'] as List)
                .map((e) =>
                    RoomConfig.fromJson(Map<String, dynamic>.from(e as Map)))
                .toList()
            : RoomConfig.defaultRooms(),
        sigKetuaMode: j['sigKetuaMode'] as String? ?? 'default',
        sigPengawasMode: j['sigPengawasMode'] as String? ?? 'default',
      );
}

/// Akun pengguna aplikasi (mode User maupun Admin).
class AppUser {
  AppUser({
    required this.id,
    required this.username,
    required this.password,
    required this.displayName,
    this.role = 'user',
    List<String>? allowedPrograms,
    this.active = true,
    this.avatarType = 'male',
    this.avatarBase64 = '',
  }) : allowedPrograms =
            allowedPrograms ?? ['revitalisasi', 'rehabilitasi', 'custom'];

  String id;
  String username;
  String password;
  String displayName;

  /// `'user'`, `'admin'`, atau `'superadmin'`
  String role;
  List<String> allowedPrograms;
  bool active;

  /// `'male'` (vektor cowok), `'female'` (vektor cewek), `'custom'` (upload galeri base64)
  String avatarType;
  String avatarBase64;

  bool get isAdmin => role.toLowerCase() == 'admin';
  bool get isSuperAdmin => role.toLowerCase() == 'superadmin';
  bool get isSuperadmin => isSuperAdmin;
  bool get isAdminOrSuper => isAdmin || isSuperAdmin;

  Map<String, dynamic> toJson() => {
        'id': id,
        'username': username,
        'password': password,
        'displayName': displayName,
        'role': role,
        'allowedPrograms': allowedPrograms,
        'active': active,
        'avatarType': avatarType,
        'avatarBase64': avatarBase64,
      };

  factory AppUser.fromJson(Map<String, dynamic> j) => AppUser(
        id: j['id'] as String? ?? '',
        username: j['username'] as String? ?? '',
        password: j['password'] as String? ?? '',
        displayName: j['displayName'] as String? ??
            (j['username'] as String? ?? 'Pengguna'),
        role: j['role'] as String? ?? 'user',
        allowedPrograms: (j['allowedPrograms'] as List?)
                ?.map((e) => e.toString())
                .toList() ??
            ['revitalisasi', 'rehabilitasi', 'custom'],
        active: j['active'] as bool? ?? true,
        avatarType: j['avatarType'] as String? ?? 'male',
        avatarBase64: j['avatarBase64'] as String? ?? '',
      );
}

/// Struktur format laporan kustom bebas (kolom tabel & slot foto dinamis -> Excel & PDF).
class CustomFormatData {
  CustomFormatData({
    List<String>? columns,
    List<List<String>>? rows,
    List<String>? photoLabels,
    Map<String, PhotoMeta>? photoMeta,
    this.leaderName = '',
    this.supervisorName = '',
    this.weekNumber = 1,
    this.notes = '',
  })  : columns = columns ??
            [
              'Tanggal',
              'Uraian Pekerjaan',
              'Volume',
              'Satuan',
              'Tenaga Kerja',
              'Keterangan',
            ],
        rows = rows ??
            [
              [
                '',
                'Persiapan & pengukuran lapangan',
                '1',
                'ls',
                '4 orang',
                'Lancar'
              ],
            ],
        photoLabels = photoLabels ??
            [
              'Dokumentasi 1 (Kondisi Awal 0%)',
              'Dokumentasi 2 (Proses Pelaksanaan)',
              'Dokumentasi 3 (Progres 50%)',
              'Dokumentasi 4 (Hasil Akhir 100%)',
            ],
        photoMeta = photoMeta ?? {};

  List<String> columns;
  List<List<String>> rows;
  List<String> photoLabels;
  Map<String, PhotoMeta> photoMeta;
  String leaderName;
  String supervisorName;
  int weekNumber;
  String notes;

  Map<String, dynamic> toJson() => {
        'columns': columns,
        'rows': rows,
        'photoLabels': photoLabels,
        'photoMeta': photoMeta.map((k, v) => MapEntry(k, v.toJson())),
        'leaderName': leaderName,
        'supervisorName': supervisorName,
        'weekNumber': weekNumber,
        'notes': notes,
      };

  factory CustomFormatData.fromJson(Map<String, dynamic> j) => CustomFormatData(
        columns: (j['columns'] as List?)?.map((e) => e.toString()).toList(),
        rows: (j['rows'] as List?)
            ?.map(
              (r) =>
                  r is List ? r.map((c) => c.toString()).toList() : <String>[],
            )
            .toList(),
        photoLabels:
            (j['photoLabels'] as List?)?.map((e) => e.toString()).toList(),
        photoMeta: j['photoMeta'] is Map
            ? (j['photoMeta'] as Map).map(
                (k, v) => MapEntry(k.toString(),
                    PhotoMeta.fromJson(Map<String, dynamic>.from(v as Map))),
              )
            : {},
        leaderName: j['leaderName'] as String? ?? '',
        supervisorName: j['supervisorName'] as String? ?? '',
        weekNumber: (j['weekNumber'] as num?)?.toInt() ?? 1,
        notes: j['notes'] as String? ?? '',
      );
}

/// Program laporan kustom yang dibuat oleh user pada dashboard.
class CustomProgram {
  CustomProgram({
    required this.id,
    required this.name,
    this.subtitle = '',
    this.institution = '',
    this.templateType = 'custom',
    this.revitalisasiData,
    this.rehabilitasiData,
    this.customData,
    DateTime? updatedAt,
  }) : updatedAt = updatedAt ?? DateTime.now();

  String id;
  String name;
  String subtitle;
  String institution;

  /// `'custom'` (format kolom & foto bebas), `'revitalisasi'`, atau `'rehabilitasi'`.
  String templateType;
  Map<String, dynamic>? revitalisasiData;
  Map<String, dynamic>? rehabilitasiData;
  Map<String, dynamic>? customData;
  DateTime updatedAt;

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'subtitle': subtitle,
        'institution': institution,
        'templateType': templateType,
        'revitalisasiData': revitalisasiData,
        'rehabilitasiData': rehabilitasiData,
        'customData': customData,
        'updatedAt': updatedAt.toIso8601String(),
      };

  factory CustomProgram.fromJson(Map<String, dynamic> j) => CustomProgram(
        id: j['id'] as String? ??
            'custom_${DateTime.now().millisecondsSinceEpoch}',
        name: j['name'] as String? ?? 'Program Kustom',
        subtitle: j['subtitle'] as String? ?? '',
        institution: j['institution'] as String? ?? '',
        templateType: j['templateType'] as String? ?? 'revitalisasi',
        revitalisasiData: j['revitalisasiData'] is Map
            ? Map<String, dynamic>.from(j['revitalisasiData'] as Map)
            : null,
        rehabilitasiData: j['rehabilitasiData'] is Map
            ? Map<String, dynamic>.from(j['rehabilitasiData'] as Map)
            : null,
        customData: j['customData'] is Map
            ? Map<String, dynamic>.from(j['customData'] as Map)
            : null,
        updatedAt: DateTime.tryParse(j['updatedAt'] as String? ?? '') ??
            DateTime.now(),
      );
}

/// Data kiriman laporan yang tersimpan di Google Spreadsheet untuk Admin & Restore HP baru.
class CloudSubmission {
  CloudSubmission({
    required this.id,
    required this.userId,
    required this.username,
    required this.displayName,
    required this.programType,
    required this.programName,
    required this.title,
    required this.weekNumber,
    required this.updatedAt,
    required this.payloadJson,
    Map<String, String>? photoDriveMap,
    Map<String, String>? dayFolderUrls,
    Map<String, String>? reportFileUrls,
    List<String>? dayLabels,
    this.summary = '',
    this.deviceId = '',
    this.deviceName = '',
  })  : photoDriveMap = photoDriveMap ?? {},
        dayFolderUrls = dayFolderUrls ?? {},
        reportFileUrls = reportFileUrls ?? {},
        dayLabels = dayLabels ?? [];

  String id;
  String userId;
  String username;
  String displayName;

  /// `'revitalisasi'`, `'rehabilitasi'`, atau `'custom'`
  String programType;
  String programName;
  String title;
  int weekNumber;
  DateTime updatedAt;
  Map<String, dynamic> payloadJson;

  /// Mapping nama file foto lokal -> Google Drive fileId / URL
  Map<String, String> photoDriveMap;

  /// Mapping nama folder hari (mis. `Senin (09-11-2026)`) -> URL folder Google Drive
  Map<String, String> dayFolderUrls;

  /// Mapping nama file laporan (.xlsx / .pdf) -> URL file di Google Drive
  Map<String, String> reportFileUrls;

  /// Daftar hari yang dikirim (mis. `['Senin (09-11-2026)']`)
  List<String> dayLabels;

  /// Ringkasan isi laporan yang mudah dibaca Admin di UI & Spreadsheet
  String summary;

  /// Identitas perangkat/HP pengirim agar mudah dibedakan saat multi-device / Pulihkan Data
  String deviceId;
  String deviceName;

  static String shortDeviceTag(String? rawId) {
    final s = (rawId ?? '').trim();
    if (s.isEmpty) return '';
    final parts = s.split('_').where((e) => e.isNotEmpty).toList();
    final tail = parts.isNotEmpty ? parts.last : s;
    return tail.length > 8 ? tail.substring(tail.length - 8) : tail;
  }

  static String formatDeviceOriginLabel({
    String? deviceName,
    String? deviceId,
    String? currentDeviceId,
  }) {
    final name = (deviceName ?? '').trim();
    final id = (deviceId ?? '').trim();
    final cur = (currentDeviceId ?? '').trim();
    final shortId = shortDeviceTag(id);
    if (name.isEmpty && id.isEmpty) {
      return 'APK versi lama (ID HP belum tercatat)';
    }
    final isSame = cur.isNotEmpty && id.isNotEmpty && id == cur;
    final prefix = id.isEmpty
        ? ''
        : (isSame ? 'HP Ini • ' : (cur.isNotEmpty ? 'HP Berbeda • ' : ''));
    if (name.isNotEmpty) {
      return shortId.isNotEmpty ? '$prefix$name (ID: $shortId)' : '$prefix$name';
    }
    return '${prefix}Perangkat ID $shortId';
  }

  /// Apakah key foto merupakan berkas pendamping (sidecar HD / thumbnail),
  /// termasuk varian yang sudah tersanitasi Firebase (mis. `H6_01_hd_2710849_jpg`).
  static bool isSidecarPhotoKey(String key) {
    final s = key.toLowerCase();
    return RegExp(r'[._]hd_\d+').hasMatch(s) || s.contains('_thumb');
  }

  /// Standarisasi key foto menjadi slot id murni (mis. `H6_01.jpg`, `H6_01_jpg`,
  /// `H6_01` → `H6_01`) agar satu foto tidak tampil/terhitung ganda.
  static String normalizePhotoKey(String key) {
    return key
        .trim()
        .replaceAll(RegExp(r'[._](jpe?g|png)$', caseSensitive: false), '');
  }

  /// Daftar slot foto unik (tanpa sidecar & tanpa duplikasi ekstensi).
  Set<String> get uniquePhotoKeys {
    final out = <String>{};
    void addAll(Iterable keys) {
      for (final k in keys) {
        final ks = k.toString();
        if (isSidecarPhotoKey(ks)) continue;
        out.add(normalizePhotoKey(ks));
      }
    }

    addAll(photoDriveMap.keys);
    final thumbs = payloadJson['photoThumbnails'];
    if (thumbs is Map) addAll(thumbs.keys);
    return out;
  }

  /// Cari Drive fileId untuk slot foto apa pun format key-nya.
  String? driveIdFor(String slotKey) {
    final base = normalizePhotoKey(slotKey);
    for (final candidate in [base, '$base.jpg', '${base}_jpg', '$base.jpeg']) {
      final v = photoDriveMap[candidate];
      if (v != null && v.isNotEmpty) return v;
    }
    for (final e in photoDriveMap.entries) {
      if (!isSidecarPhotoKey(e.key) &&
          normalizePhotoKey(e.key) == base &&
          e.value.isNotEmpty) {
        return e.value;
      }
    }
    return null;
  }

  /// Total foto yang tersinkron (baik via Google Drive maupun Realtime Cloud Thumbnail / PhotoMeta)
  int get totalPhotos {
    final unique = uniquePhotoKeys;
    if (unique.isNotEmpty) return unique.length;
    final thumbs = payloadJson['photoThumbnails'];
    if (thumbs is Map && thumbs.isNotEmpty) {
      final cleanThumbs = thumbs.keys.where((k) {
        final s = k.toString().toLowerCase();
        return !s.contains('.hd_') && !s.contains('_hd_') && !s.contains('_thumb');
      });
      if (cleanThumbs.isNotEmpty) return cleanThumbs.length;
    }
    final meta = payloadJson['photoMeta'];
    if (meta is Map && meta.isNotEmpty) return meta.length;
    return 0;
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'userId': userId,
        'username': username,
        'displayName': displayName,
        'programType': programType,
        'programName': programName,
        'title': title,
        'weekNumber': weekNumber,
        'updatedAt': updatedAt.toIso8601String(),
        'payloadJson': payloadJson,
        'photoDriveMap': photoDriveMap,
        'dayFolderUrls': dayFolderUrls,
        'reportFileUrls': reportFileUrls,
        'dayLabels': dayLabels,
        'summary': summary,
        'deviceId': deviceId,
        'deviceName': deviceName,
      };

  factory CloudSubmission.fromJson(Map<String, dynamic> j) => CloudSubmission(
        id: j['id'] as String? ?? '',
        userId: j['userId'] as String? ?? '',
        username: j['username'] as String? ?? '',
        displayName: j['displayName'] as String? ?? '',
        programType: j['programType'] as String? ?? 'revitalisasi',
        programName: j['programName'] as String? ?? 'Revitalisasi',
        title: j['title'] as String? ?? '',
        weekNumber: (j['weekNumber'] as num?)?.toInt() ?? 1,
        updatedAt: DateTime.tryParse(j['updatedAt'] as String? ?? '') ??
            DateTime.now(),
        payloadJson: () {
          if (j['payloadJson'] is! Map) return <String, dynamic>{};
          final p = Map<String, dynamic>.from(j['payloadJson'] as Map);
          // Pulihkan key thumbnail yang tersanitasi Firebase (`H6_01_jpg` → `H6_01`)
          final th = p['photoThumbnails'];
          if (th is Map) {
            final clean = <String, dynamic>{};
            th.forEach((k, v) {
              final ks = k.toString();
              if (isSidecarPhotoKey(ks)) return;
              clean[normalizePhotoKey(ks)] = v;
            });
            p['photoThumbnails'] = clean;
          }
          return p;
        }(),
        photoDriveMap: () {
          final out = <String, String>{};
          final raw = j['photoDriveMap'];
          if (raw is Map) {
            raw.forEach((k, v) {
              final ks = k.toString();
              final vs = v?.toString() ?? '';
              if (vs.isEmpty || isSidecarPhotoKey(ks)) return;
              out['${normalizePhotoKey(ks)}.jpg'] = vs;
            });
          }
          return out;
        }(),
        dayFolderUrls: j['dayFolderUrls'] is Map
            ? (j['dayFolderUrls'] as Map)
                .map((k, v) => MapEntry(k.toString(), v.toString()))
            : {},
        reportFileUrls: j['reportFileUrls'] is Map
            ? (j['reportFileUrls'] as Map)
                .map((k, v) => MapEntry(k.toString(), v.toString()))
            : {},
        dayLabels: () {
          final raw = j['dayLabels'] ?? j['dayLabelsJson'];
          if (raw is List) {
            return raw
                .map((e) => e.toString().trim())
                .where((s) => s.isNotEmpty)
                .toList();
          }
          if (raw is Map) {
            final list = <String>[];
            final sortedKeys = raw.keys.toList()
              ..sort((a, b) => a.toString().compareTo(b.toString()));
            for (final k in sortedKeys) {
              final val = raw[k]?.toString().trim() ?? '';
              if (val.isNotEmpty) list.add(val);
            }
            if (list.isNotEmpty) return list;
          }
          if (raw is String && raw.trim().isNotEmpty) {
            final trimmed = raw.trim();
            if (trimmed.startsWith('[')) {
              try {
                final decoded = jsonDecode(trimmed);
                if (decoded is List) {
                  return decoded
                      .map((e) => e.toString().trim())
                      .where((s) => s.isNotEmpty)
                      .toList();
                }
              } catch (_) {}
            }
            return [trimmed];
          }
          final sum = j['summary'] as String? ?? '';
          if (sum.contains('Hari:')) {
            final match = RegExp(r'Hari:\s*([^•\n]+)').firstMatch(sum);
            if (match != null) {
              final val = match.group(1)?.trim() ?? '';
              if (val.isNotEmpty && val.toLowerCase() != 'semua hari') {
                return [val];
              }
            }
          }
          return <String>[];
        }(),
        summary: j['summary'] as String? ?? '',
        deviceId: _firstNonEmptyString([
          j['deviceId'],
          j['updatedByDeviceId'],
          if (j['payloadJson'] is Map)
            (j['payloadJson'] as Map)['updatedByDeviceId'],
        ]),
        deviceName: _firstNonEmptyString([
          j['deviceName'],
          j['deviceModel'],
          j['updatedByDeviceName'],
          if (j['payloadJson'] is Map)
            (j['payloadJson'] as Map)['updatedByDeviceName'],
        ]),
      );

  static String _firstNonEmptyString(Iterable<dynamic> candidates) {
    for (final c in candidates) {
      final s = (c ?? '').toString().trim();
      if (s.isNotEmpty) return s;
    }
    return '';
  }
}

/// Antrean sinkronisasi offline (offline-first) agar laporan lapangan tidak hilang
/// saat sinyal putus dan memakai [clientUuid] untuk mencegah duplikasi saat retry.
class PendingSyncTask {
  PendingSyncTask({
    required this.id,
    required this.clientUuid,
    required this.programType,
    this.customProgramId,
    this.singleDayIndex,
    this.isProgress0_50_100 = false,
    required this.programName,
    required this.title,
    required this.createdAt,
    this.lastError = '',
    this.retryCount = 0,
  });

  /// ID deterministik laporan (`${userId}_${programType}` atau custom id)
  String id;

  /// UUID unik klien untuk idempotensi di Google Apps Script saat retry jaringan
  String clientUuid;
  String programType;
  String? customProgramId;
  int? singleDayIndex;
  bool isProgress0_50_100;
  String programName;
  String title;
  DateTime createdAt;
  String lastError;
  int retryCount;

  Map<String, dynamic> toJson() => {
        'id': id,
        'clientUuid': clientUuid,
        'programType': programType,
        'customProgramId': customProgramId,
        'singleDayIndex': singleDayIndex,
        'isProgress0_50_100': isProgress0_50_100,
        'programName': programName,
        'title': title,
        'createdAt': createdAt.toIso8601String(),
        'lastError': lastError,
        'retryCount': retryCount,
      };

  factory PendingSyncTask.fromJson(Map<String, dynamic> j) => PendingSyncTask(
        id: j['id'] as String? ?? '',
        clientUuid: j['clientUuid'] as String? ?? '',
        programType: j['programType'] as String? ?? 'revitalisasi',
        customProgramId: j['customProgramId'] as String?,
        singleDayIndex: (j['singleDayIndex'] as num?)?.toInt(),
        isProgress0_50_100: j['isProgress0_50_100'] as bool? ?? false,
        programName: j['programName'] as String? ?? 'Revitalisasi',
        title: j['title'] as String? ?? '',
        createdAt: DateTime.tryParse(j['createdAt'] as String? ?? '') ??
            DateTime.now(),
        lastError: j['lastError'] as String? ?? '',
        retryCount: (j['retryCount'] as num?)?.toInt() ?? 0,
      );
}

/// Konfigurasi skala, kualitas & batas ukuran file ekspor ala Canva sebelum download Excel/PDF.
class ExportSizeConfig {
  const ExportSizeConfig({
    this.preset = 'hd',
    this.scalePercent = 100,
    this.maxFileMb = 10,
  });

  /// `'small'` (50%), `'medium'` (75%), `'hd'` (100%), `'custom'`
  final String preset;

  /// Skala persentase resolusi & kompresi (40..100).
  final int scalePercent;

  /// Batas maksimal ukuran file hasil ekspor dalam MB (5, 10, atau null untuk tanpa batas).
  final int? maxFileMb;

  static const small =
      ExportSizeConfig(preset: 'small', scalePercent: 50, maxFileMb: 5);
  static const medium =
      ExportSizeConfig(preset: 'medium', scalePercent: 75, maxFileMb: 5);
  static const hd =
      ExportSizeConfig(preset: 'hd', scalePercent: 100, maxFileMb: null);

  int get clampedScale => scalePercent.clamp(40, 100);

  /// Lebar maksimum foto dalam pixel saat diekspor ke XLSX / PDF.
  int get maxWidth => (2560 * clampedScale / 100).round().clamp(640, 2560);

  /// Kualitas JPEG kompresi ekspor (62..95).
  int get jpegQuality =>
      (62 + ((clampedScale - 40) * 33 / 60)).round().clamp(62, 95);

  /// Batas ukuran file dalam byte (`null` jika tanpa batas).
  int? get maxFileBytes =>
      (maxFileMb != null && maxFileMb! > 0) ? maxFileMb! * 1024 * 1024 : null;

  String get label {
    if (preset == 'small' || clampedScale <= 55) return 'Kecil (Hemat Kuota)';
    if (preset == 'hd' || clampedScale >= 95) return 'HD Cetak (Tajam)';
    return 'Sedang (Standar WA)';
  }

  /// Estimasi ukuran file akhir dalam byte berdasarkan jumlah foto & batas maksimal MB.
  int estimateBytes(int photoCount, {required bool isPdf}) {
    final baseOverhead = isPdf ? 110 * 1024 : 380 * 1024;
    final factor = (clampedScale / 100.0);
    final perPhotoKb = (360 * factor * factor * 0.9 + 35).round();
    final raw = baseOverhead + photoCount * perPhotoKb * 1024;
    final cap = maxFileBytes;
    if (cap != null && raw > cap) {
      return cap;
    }
    return raw;
  }

  static String formatBytes(int bytes) {
    if (bytes < 1024) return '$bytes B';
    if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(0)} KB';
    return '${(bytes / (1024 * 1024)).toStringAsFixed(2)} MB';
  }

  ExportSizeConfig copyWith({
    String? preset,
    int? scalePercent,
    int? maxFileMb,
    bool clearMaxFileMb = false,
  }) =>
      ExportSizeConfig(
        preset: preset ?? this.preset,
        scalePercent: scalePercent ?? this.scalePercent,
        maxFileMb: clearMaxFileMb ? null : (maxFileMb ?? this.maxFileMb),
      );
}
