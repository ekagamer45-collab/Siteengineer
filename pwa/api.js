/* Backend, Archive, Undo/Redo, Signature, Restore & Admin Engine — 100% Kompatibel APK Android v1.0.11+14 */
(function (global) {
  'use strict';

  const DEFAULT_APPS_SCRIPT_URL =
    'https://script.google.com/macros/s/AKfycbxobV4IrNMS2xXqkkIUcpJnm4dmxJ76T-1AiEw2tu55DtZruVWzsrQoUiIxR-NcIVQZ/exec';
  const DEFAULT_FIREBASE_DB_URL =
    'https://siteenginner-default-rtdb.asia-southeast1.firebasedatabase.app';

  const DB_NAME = 'siteengineer_pwa_db';
  const DB_VERSION = 1;
  const HARI_NAMA = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  const CUACA_NAMA = ['Cerah', 'Gerimis', 'Hujan'];
  const BULAN_NAMA = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];

  const REVIT_ROOM_PRESETS = [
    {
      id: 'preset_revit_sd_lengkap',
      name: 'SD Standar Lengkap (10 Ruang)',
      description: 'Ruang Kelas 1-6, Ruang Guru & Kepsek, Perpustakaan, Toilet, Penataan Lingkungan',
      rooms: [
        { id: 'r_k1', name: 'RUANG KELAS 1', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_k2', name: 'RUANG KELAS 2', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_k3', name: 'RUANG KELAS 3', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_k4', name: 'RUANG KELAS 4', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_k5', name: 'RUANG KELAS 5', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_k6', name: 'RUANG KELAS 6', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_guru', name: 'RUANG GURU & KEPSEK', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_perpus', name: 'RUANG PERPUSTAKAAN', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_toilet', name: 'TOILET & SANITASI', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK DALAM) – foto 1', '(TAMPAK DALAM) – foto 2', '(TAMPAK DALAM) – foto 3', '(TAMPAK DALAM) – foto 4'] },
        { id: 'r_lingkungan', name: 'PENATAAN LINGKUNGAN', views: ['– foto 1', '– foto 2'] },
      ],
    },
    {
      id: 'preset_revit_sd_3ruang',
      name: 'SD 3 Ruang + Kantor (5 Ruang)',
      description: 'Ruang Kelas 1-3, Kantor Guru, Toilet',
      rooms: [
        { id: 'r_k1', name: 'RUANG KELAS 1', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_k2', name: 'RUANG KELAS 2', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_k3', name: 'RUANG KELAS 3', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_kantor', name: 'KANTOR & RUANG GURU', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_toilet', name: 'TOILET', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK DALAM) – foto 1', '(TAMPAK DALAM) – foto 2'] },
      ],
    },
    {
      id: 'preset_revit_smp',
      name: 'SMP / MTs Standar (8 Ruang)',
      description: 'Kelas 7-9, Lab Komputer, Lab IPA, Perpustakaan, Kantor, Toilet',
      rooms: [
        { id: 'r_k7', name: 'RUANG KELAS 7', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_k8', name: 'RUANG KELAS 8', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_k9', name: 'RUANG KELAS 9', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_lab_komp', name: 'LABORATORIUM KOMPUTER', views: ['(TAMPAK DEPAN)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM) – 1', '(TAMPAK DALAM) – 2'] },
        { id: 'r_lab_ipa', name: 'LABORATORIUM IPA', views: ['(TAMPAK DEPAN)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM) – 1', '(TAMPAK DALAM) – 2'] },
        { id: 'r_perpus', name: 'PERPUSTAKAAN', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK BELAKANG)', '(TAMPAK DALAM)'] },
        { id: 'r_kantor', name: 'KANTOR & RUANG GURU', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK DALAM) – 1', '(TAMPAK DALAM) – 2'] },
        { id: 'r_toilet', name: 'TOILET SISWA & GURU', views: ['(TAMPAK DEPAN)', '(TAMPAK DALAM) – foto 1', '(TAMPAK DALAM) – foto 2', '(TAMPAK DALAM) – foto 3'] },
      ],
    },
    {
      id: 'preset_revit_sanitasi',
      name: 'Khusus Sanitasi / Toilet (5 Ruang)',
      description: 'Toilet Siswa Putra, Putri, Guru, Wastafel, Saluran Air',
      rooms: [
        { id: 'r_toilet_pa', name: 'TOILET SISWA PUTRA', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK DALAM) – 1', '(TAMPAK DALAM) – 2'] },
        { id: 'r_toilet_pi', name: 'TOILET SISWA PUTRI', views: ['(TAMPAK DEPAN)', '(TAMPAK SAMPING)', '(TAMPAK DALAM) – 1', '(TAMPAK DALAM) – 2'] },
        { id: 'r_toilet_guru', name: 'TOILET GURU', views: ['(TAMPAK DEPAN)', '(TAMPAK DALAM) – 1', '(TAMPAK DALAM) – 2'] },
        { id: 'r_wastafel', name: 'TEMPAT CUCI TANGAN / WASTAFEL', views: ['– foto 1', '– foto 2', '– foto 3'] },
        { id: 'r_saluran', name: 'SALURAN & RESAPAN SANITASI', views: ['– foto 1', '– foto 2'] },
      ],
    },
  ];

  const REHAB_PHOTO_PRESETS = [
    {
      id: 'preset_rehab_kelas',
      name: 'Rehab Ruang Kelas Standar',
      labels: [
        'Ruang Kelas - Tampak Depan',
        'Ruang Kelas - Tampak Belakang',
        'Ruang Kelas - Tampak Interior / Dalam',
        'Pekerjaan Rangka Atap & Kuda-kuda',
        'Pekerjaan Plafon & Lantai Keramik',
        'Pekerjaan Pengecatan & Finishing',
      ],
    },
    {
      id: 'preset_rehab_sanitasi',
      name: 'Rehab Toilet & Sanitasi',
      labels: [
        'Pembongkaran Toilet Lama & Galian',
        'Pemasangan Keramik Dinding & Lantai',
        'Pemasangan Kloset & Sanitary',
        'Pemasangan Pintu PVC & Ventilasi',
        'Instalasi Pemipaan & Saluran Air Bersih',
        'Finishing Toilet Selesai Berfungsi',
      ],
    },
    {
      id: 'preset_rehab_atap',
      name: 'Rehab Atap, Plafon & Kusen',
      labels: [
        'Kondisi Atap & Plafon Lama Rusak',
        'Pemasangan Rangka Baja Ringan Kuda-kuda',
        'Pemasangan Penutup Atap Genteng / Spandek',
        'Pemasangan Rangka & Plafon GRC / Gypsum',
        'Penggantian Kusen Pintu & Jendela',
        'Pengecatan Plafon & Dinding Selesai',
      ],
    },
  ];

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function dateKeyLocal(d) {
    const dt = d instanceof Date ? d : parseLocalDate(d);
    return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
  }

  function parseLocalDate(raw) {
    if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
      return new Date(raw.getFullYear(), raw.getMonth(), raw.getDate());
    }
    if (typeof raw === 'string' && raw.trim()) {
      const cleaned = raw.trim().replace(/^W_/i, '');
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(cleaned);
      if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      const parsed = new Date(cleaned);
      if (!Number.isNaN(parsed.getTime())) {
        return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
      }
    }
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function canonicalWeekKey(d) {
    return `W_${dateKeyLocal(mondayOf(d))}`;
  }

  const BULAN_SINGKAT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  function formatShortDateId(d) {
    const dt = parseLocalDate(d);
    return `${dt.getDate()} ${BULAN_SINGKAT[dt.getMonth()]} ${dt.getFullYear()}`;
  }

  function formatWeekRangeId(mondayDate) {
    const start = mondayOf(mondayDate);
    const end = addDays(start, 6);
    if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
      return `${start.getDate()}–${end.getDate()} ${BULAN_SINGKAT[end.getMonth()]} ${end.getFullYear()}`;
    }
    if (start.getFullYear() === end.getFullYear()) {
      return `${start.getDate()} ${BULAN_SINGKAT[start.getMonth()]}–${end.getDate()} ${BULAN_SINGKAT[end.getMonth()]} ${end.getFullYear()}`;
    }
    return `${formatShortDateId(start)}–${formatShortDateId(end)}`;
  }

  function normalizeAppsScriptUrl(raw) {
    let s = String(raw || '').trim();
    if (!s) return '';
    s = s.replace(/\/macros\/u\/\d+\/s\//i, '/macros/s/');
    return s;
  }

  function parseCloudBundleText(text) {
    const raw = String(text || '').trim();
    const out = { appsScriptUrl: '', firebaseDbUrl: '', firebaseAuthToken: '' };
    if (!raw) return out;
    const lines = raw.split(/\r?\n/);
    for (const ln of lines) {
      const t = ln.trim();
      if (/^SHEET_URL\s*=/i.test(t)) out.appsScriptUrl = normalizeAppsScriptUrl(t.replace(/^SHEET_URL\s*=\s*/i, ''));
      else if (/^FIREBASE_URL\s*=/i.test(t)) out.firebaseDbUrl = t.replace(/^FIREBASE_URL\s*=\s*/i, '').trim().replace(/\/+$/, '');
      else if (/^FIREBASE_AUTH\s*=/i.test(t)) out.firebaseAuthToken = t.replace(/^FIREBASE_AUTH\s*=\s*/i, '').trim();
    }
    if (!out.appsScriptUrl && !out.firebaseDbUrl && /^https?:\/\//i.test(raw)) {
      if (raw.includes('script.google.com')) out.appsScriptUrl = normalizeAppsScriptUrl(raw);
      else if (raw.includes('firebaseio.com') || raw.includes('firebasedatabase.app')) out.firebaseDbUrl = raw.replace(/\/+$/, '');
    }
    return out;
  }

  function isSidecarPhotoKey(key) {
    return /\.hd_\d+/i.test(String(key || ''));
  }

  function isAllowedProgram(user, key) {
    if (!user) return false;
    const role = String(user.role || 'user').toLowerCase();
    if (role === 'admin' || role === 'superadmin') return true;
    const allowed = Array.isArray(user.allowedPrograms) ? user.allowedPrograms : ['revitalisasi', 'rehabilitasi', 'custom'];
    if (allowed.includes('all') || allowed.includes(key)) return true;
    if ((key === 'dok_harian' || key === '0_50_100') && allowed.includes('rehabilitasi')) return true;
    return false;
  }

  function syncLegacyWeather(day) {
    if (!day) return;
    const periods = Array.isArray(day.weatherPeriods) ? day.weatherPeriods : [];
    if (!periods.length) {
      day.weatherCondition = -1;
      day.weatherStart = '07:00';
      day.weatherEnd = '16:00';
      day.weather = [-1, -1, -1, -1, -1];
      return;
    }
    const first = periods[0];
    const cond = typeof first.condition === 'number' ? first.condition : -1;
    day.weatherStart = first.start || '07:00';
    day.weatherEnd = first.end || '16:00';
    const allSame = periods.every((p) => p.condition === cond);
    day.weatherCondition = allSame ? cond : cond;
    day.weather = Array.from({ length: 5 }, (_, idx) => {
      const p = periods[Math.min(idx, periods.length - 1)];
      return typeof p.condition === 'number' ? p.condition : 0;
    });
  }

  function recalcRehabSubSection(sub) {
    if (!sub) return 0;
    const items = Array.isArray(sub.items) ? sub.items : [];
    const sumKontrak = items.reduce((s, it) => s + Number((it && (it.bobotKontrak || (Number(it.bobotLalu || 0) + Number(it.bobotIni || 0)))) || 0), 0);
    if (items.length && items.some((it) => Number(it.bobotKontrak || 0) > 0)) {
      sub.bobotRencana = Number(sumKontrak.toFixed(4));
    }
    return Number(sub.bobotRencana || 0);
  }

  function calcRehabMetrics(reh) {
    const sections = (reh && Array.isArray(reh.sections)) ? reh.sections : [];
    let totalBobotKontrak = 0;
    let totalSdMingguLalu = 0;
    let totalMingguIni = 0;
    let totalSdMingguIni = 0;

    const sectionStats = sections.map((sec) => {
      const subs = Array.isArray(sec.subSections) ? sec.subSections : [];
      let secBobot = 0, secLalu = 0, secIni = 0;
      for (const sub of subs) {
        const items = Array.isArray(sub.items) ? sub.items : [];
        const itemsKontrak = items.reduce((s, it) => s + Number((it && it.bobotKontrak) || 0), 0);
        const subBobot = Number(sub.bobotRencana || 0) > 0 ? Number(sub.bobotRencana) : itemsKontrak;
        secBobot += subBobot;
        for (const it of items) {
          secLalu += Number((it && it.bobotLalu) || 0);
          secIni += Number((it && it.bobotIni) || 0);
        }
      }
      const secSd = secLalu + secIni;
      totalBobotKontrak += secBobot;
      totalSdMingguLalu += secLalu;
      totalMingguIni += secIni;
      totalSdMingguIni += secSd;
      return { bobotTotal: secBobot, sdMingguLalu: secLalu, mingguIni: secIni, sdMingguIni: secSd };
    });

    const totalW = Math.max(1, Math.min(52, Math.trunc(Number((reh && reh.totalMinggu) || 11))));
    const activeW = Math.max(1, Math.min(totalW, Math.trunc(Number((reh && reh.minggu) || 1))));

    const rencanaMingguanKe = (weekNum) => {
      const idx = weekNum - 1;
      if (idx < 0) return 0;
      let sum = 0;
      for (const sec of sections) {
        for (const sub of (sec.subSections || [])) {
          if (Array.isArray(sub.weeklyPlan) && idx < sub.weeklyPlan.length) {
            sum += Number(sub.weeklyPlan[idx] || 0);
          }
        }
      }
      return sum;
    };

    const rencanaKumulatifSampai = (weekNum) => {
      let sum = 0;
      for (let w = 1; w <= weekNum; w++) sum += rencanaMingguanKe(w);
      return sum;
    };

    const planSeries = [];
    for (let w = 1; w <= totalW; w++) {
      planSeries.push(Math.max(0, Math.min(100, rencanaKumulatifSampai(w))));
    }

    const hist = (reh && Array.isArray(reh.realisasiKumulatifMingguan)) ? reh.realisasiKumulatifMingguan : [];
    const realSeries = [];
    for (let i = 0; i < activeW; i++) {
      if (i === activeW - 1) {
        realSeries.push(Math.max(0, Math.min(100, totalSdMingguIni)));
      } else if (i < hist.length) {
        realSeries.push(Math.max(0, Math.min(100, Number(hist[i] || 0))));
      } else {
        realSeries.push(realSeries.length ? realSeries[realSeries.length - 1] : Math.max(0, Math.min(100, totalSdMingguLalu)));
      }
    }

    const rencanaActive = rencanaKumulatifSampai(activeW);
    const deviasi = totalSdMingguIni - rencanaActive;

    return {
      totalBobotKontrak,
      totalSdMingguLalu,
      totalMingguIni,
      totalSdMingguIni,
      rencanaActive,
      deviasi,
      totalW,
      activeW,
      sectionStats,
      rencanaMingguanKe,
      rencanaKumulatifSampai,
      planSeries,
      realSeries,
    };
  }

  function syncRehabStageLabelsToLegacy(reh) {
    if (!reh || !Array.isArray(reh.progressStages)) return;
    for (const st of reh.progressStages) {
      const pct = Math.trunc(Number(st.percentage));
      if (pct === 0) reh.photoLabels0 = [...(st.photoLabels || [])];
      else if (pct === 50) reh.photoLabels50 = [...(st.photoLabels || [])];
      else if (pct === 100) reh.photoLabels100 = [...(st.photoLabels || [])];
    }
  }

  function rehabStageSlotId(stage, idx) {
    const pct = Math.trunc(Number(stage && stage.percentage != null ? stage.percentage : 0));
    return `rehab_${pct}pct_${idx + 1}`;
  }

  function mondayOf(d) {
    const dt = parseLocalDate(d);
    const jsDay = dt.getDay();
    const offset = jsDay === 0 ? 6 : jsDay - 1;
    return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() - offset);
  }

  function addDays(d, offset) {
    const dt = parseLocalDate(d);
    return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + offset);
  }

  function toLocalIsoString(d = new Date()) {
    const dt = d instanceof Date ? d : new Date();
    return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}T${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:${pad2(dt.getSeconds())}.000`;
  }

  function formatDisplayDateId(d) {
    const dt = parseLocalDate(d);
    const idx = dt.getDay() === 0 ? 6 : dt.getDay() - 1;
    return `${HARI_NAMA[idx]}, ${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}/${dt.getFullYear()}`;
  }

  function formatDriveDayFolderName(d) {
    const dt = parseLocalDate(d);
    const idx = dt.getDay() === 0 ? 6 : dt.getDay() - 1;
    return `${HARI_NAMA[idx]}, ${dt.getDate()} ${BULAN_NAMA[dt.getMonth()]} ${dt.getFullYear()}`;
  }

  function formatDriveHierarchy({ programType, customProgramName, dt, username, subFolder = 'Foto' }) {
    const prog = programType === 'rehabilitasi'
      ? 'Rehabilitasi'
      : programType === 'dok_harian'
        ? 'Dokumentasi_Harian'
        : programType === '0_50_100'
          ? 'Dokumentasi_0_50_100'
          : programType === 'custom'
            ? `Custom/${(customProgramName || 'Program').replace(/[\\/]+/g, '-')}`
            : 'Revitalisasi';
    const userFolder = (username || '').trim() || 'User';
    return `${prog}/${formatDriveDayFolderName(dt)}/${userFolder}/${subFolder}`;
  }

  function sanitizeKeyPart(raw) {
    return String(raw || '').trim().replace(/[^a-zA-Z0-9_\-]/g, '_');
  }

  function sanitizeForFirebase(val) {
    if (Array.isArray(val)) return val.map(sanitizeForFirebase);
    if (val && typeof val === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        const cleanK = String(k)
          .replace(/%/g, '%25')
          .replace(/\./g, '%2E')
          .replace(/\$/g, '%24')
          .replace(/#/g, '%23')
          .replace(/\[/g, '%5B')
          .replace(/\]/g, '%5D')
          .replace(/\//g, '%2F');
        out[cleanK] = sanitizeForFirebase(v);
      }
      return out;
    }
    return val;
  }

  function desanitizeFromFirebase(val) {
    if (Array.isArray(val)) return val.map(desanitizeFromFirebase);
    if (val && typeof val === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        let keyStr = String(k);
        if (keyStr.includes('%')) {
          keyStr = keyStr
            .replace(/%2E/g, '.')
            .replace(/%24/g, '$')
            .replace(/%23/g, '#')
            .replace(/%5B/g, '[')
            .replace(/%5D/g, ']')
            .replace(/%2F/g, '/')
            .replace(/%25/g, '%');
        }
        out[keyStr] = desanitizeFromFirebase(v);
      }
      return out;
    }
    return val;
  }

  function sha256FallbackHex(str) {
    const utf8 = unescape(encodeURIComponent(str));
    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const words = [];
    for (let i = 0; i < utf8.length; i++) {
      words[i >> 2] = (words[i >> 2] || 0) | (utf8.charCodeAt(i) << ((3 - (i % 4)) * 8));
    }
    const bitLen = utf8.length * 8;
    words[utf8.length >> 2] = (words[utf8.length >> 2] || 0) | (0x80 << ((3 - (utf8.length % 4)) * 8));
    words[((utf8.length + 8 >> 6) + 1) * 16 - 1] = bitLen;
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let i = 0; i < words.length; i += 16) {
      const w = new Array(64);
      for (let t = 0; t < 16; t++) w[t] = words[i + t] | 0;
      for (let t = 16; t < 64; t++) {
        const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      let [a, b, c, d, e, f, g, h] = [h0, h1, h2, h3, h4, h5, h6, h7];
      for (let t = 0; t < 64; t++) {
        const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ ((~e) & g);
        const temp1 = (h + s1 + ch + K[t] + w[t]) | 0;
        const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (s0 + maj) | 0;
        h = g; g = f; f = e; e = (d + temp1) | 0;
        d = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }

  async function hashPassword(raw) {
    const input = `SiteReportPro::v2::${raw}`;
    if (global.crypto && global.crypto.subtle) {
      try {
        const buf = await global.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
      } catch (_) {}
    }
    return sha256FallbackHex(input);
  }

  // IndexedDB wrapper + timeout 1000ms & fallback localStorage
  let _idbBroken = false;
  function lsGet(key, fallback = null) {
    try {
      const raw = global.localStorage && global.localStorage.getItem(`se_${key}`);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }
  function lsSet(key, val) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(`se_${key}`, JSON.stringify(val));
        return true;
      }
    } catch (_) {}
    return false;
  }

  function openDb() {
    if (_idbBroken || typeof indexedDB === 'undefined') {
      return Promise.reject(new Error('IDB unavailable'));
    }
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) { done = true; _idbBroken = true; reject(new Error('IDB timeout')); }
      }, 1000);
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        };
        req.onsuccess = () => { if (!done) { done = true; clearTimeout(timer); resolve(req.result); } };
        req.onerror = () => { if (!done) { done = true; clearTimeout(timer); reject(req.error || new Error('IDB error')); } };
        req.onblocked = () => { if (!done) { done = true; clearTimeout(timer); reject(new Error('IDB blocked')); } };
      } catch (err) {
        if (!done) { done = true; clearTimeout(timer); reject(err); }
      }
    });
  }

  async function idbGet(key, fallback = null) {
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        let done = false;
        const t = setTimeout(() => { if (!done) { done = true; resolve(lsGet(key, fallback)); } }, 1000);
        const tx = db.transaction('kv', 'readonly');
        const req = tx.objectStore('kv').get(key);
        req.onsuccess = () => {
          if (done) return;
          done = true; clearTimeout(t);
          resolve(req.result !== undefined ? req.result : lsGet(key, fallback));
        };
        req.onerror = () => { if (!done) { done = true; clearTimeout(t); resolve(lsGet(key, fallback)); } };
      });
    } catch (_) {
      return lsGet(key, fallback);
    }
  }

  async function idbSet(key, val) {
    try {
      // Simpan versi hemat ke localStorage (hanya untuk auth_cfg atau tanpa hdDataUrl besar)
      if (key === 'auth_cfg') lsSet(key, val);
      const db = await openDb();
      return await new Promise((resolve) => {
        let done = false;
        const t = setTimeout(() => { if (!done) { done = true; resolve(true); } }, 1000);
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(val, key);
        tx.oncomplete = () => { if (!done) { done = true; clearTimeout(t); resolve(true); } };
        tx.onerror = () => { if (!done) { done = true; clearTimeout(t); resolve(false); } };
      });
    } catch (_) {
      lsSet(key, val);
      return true;
    }
  }

  function detectDeviceLabel() {
    const ua = navigator.userAgent || '';
    if (/iPhone/i.test(ua)) return 'iPhone (Safari PWA)';
    if (/iPad/i.test(ua)) return 'iPad (Safari PWA)';
    if (/Android/i.test(ua)) return 'Android (Web PWA)';
    return 'Browser PWA';
  }

  function defaultRooms() {
    return clone(REVIT_ROOM_PRESETS[0].rooms);
  }

  function defaultDayReport() {
    return {
      workers: [{ name: 'Tukang', count: 0 }, { name: 'Pekerja', count: 0 }],
      tools: [],
      materials: [],
      weather: [0, 0, 0, 0, 0],
      weatherCondition: 0,
      weatherStart: '07:00',
      weatherEnd: '16:00',
      weatherPeriods: [{ start: '07:00', end: '16:00', condition: 0 }],
      acts: [],
    };
  }

  function normalizeRevitDay(raw) {
    const base = defaultDayReport();
    const d = { ...base, ...(raw || {}) };
    d.workers = Array.isArray(d.workers) && d.workers.length ? d.workers : base.workers;
    d.tools = Array.isArray(d.tools) ? d.tools : [];
    d.materials = Array.isArray(d.materials) ? d.materials : [];
    d.acts = Array.isArray(d.acts)
      ? d.acts.map((a) => ({
          text: String((a && a.text) || ''),
          volume: String((a && a.volume) || ''),
          unit: String((a && a.unit) || ''),
          note: String((a && (a.note ?? a.lokasi)) || ''),
        }))
      : [];
    if (!Array.isArray(d.weatherPeriods) || d.weatherPeriods.length === 0) {
      d.weatherPeriods = [{
        start: d.weatherStart || '07:00',
        end: d.weatherEnd || '16:00',
        condition: typeof d.weatherCondition === 'number' ? d.weatherCondition : 0,
      }];
    }
    return d;
  }

  function defaultRevitalisasiProject(cfg = null) {
    const sch = (cfg && Array.isArray(cfg.school)) ? cfg.school : ['SDN BAKALAN', '20502848', 'KAB. MOJOKERTO', 'JAWA TIMUR'];
    return {
      school: sch[0] || 'SDN BAKALAN',
      npsn: sch[1] || '',
      kab: sch[2] || 'KAB. MOJOKERTO',
      prov: sch[3] || 'JAWA TIMUR',
      ketua: (cfg && cfg.ketua) || '( RUBAIKAH, S.Pd )',
      pengawas: (cfg && cfg.pengawas) || '( DANANG WIJANARKO N.)',
      minggu: 1,
      bulan: 1,
      mulai: toLocalIsoString(mondayOf(new Date())),
      toolsMaster: (cfg && Array.isArray(cfg.tools)) ? [...cfg.tools] : ['Arco', 'Cetok', 'Mesin Bor', 'Mesin Gerinda', 'Mesin Las', 'Palu', 'Scaffolding'],
      materialsMaster: (cfg && Array.isArray(cfg.materials)) ? [...cfg.materials] : ['Baja Ringan', 'Bata Merah', 'Besi Tulangan', 'Genteng Bubung', 'Genteng Kodok', 'Lisplank', 'Pasir', 'Plafon GRC', 'Semen', 'Semen Portland', 'Semen Putih', 'Tenslah'],
      days: Array.from({ length: 7 }, () => defaultDayReport()),
      allowGallery: true,
      photoMeta: {},
      rooms: defaultRooms(),
      sigKetuaMode: 'default',
      sigPengawasMode: 'default',
    };
  }

  function defaultRehabDay() {
    return {
      workers: [
        { name: 'Pelaksana', count: 0 },
        { name: 'Mandor', count: 0 },
        { name: 'Tukang', count: 0 },
        { name: 'Pekerja', count: 0 },
      ],
      materials: [],
      tools: [],
      activities: [],
      cuacaBaik: '08.00 WIB - 16.00 WIB',
      cuacaHujan: '-',
      catatan: '',
      isLibur: false,
    };
  }

  function defaultRehabProgressStages(l0, l50, l100) {
    return [
      { id: '0', percentage: 0, name: 'Progres Awal (0%)', description: 'Kondisi awal sebelum pengerjaan', photoLabels: [...l0] },
      { id: '50', percentage: 50, name: 'Progres Pelaksanaan (50%)', description: 'Tahap pelaksanaan di lapangan', photoLabels: [...l50] },
      { id: '100', percentage: 100, name: 'Progres Selesai (100%)', description: 'Hasil akhir pekerjaan selesai', photoLabels: [...l100] },
    ];
  }

  function defaultRehabProject() {
    const l0 = [
      'Kondisi Awal Lahan 1 (0%)', 'Batas Tapak & Pengukuran (0%)', 'Kondisi Lahan Samping Kiri (0%)',
      'Kondisi Lahan Samping Kanan (0%)', 'Akses Masuk & Lokasi Proyek (0%)', 'Dokumentasi Titik Nol Lahan (0%)',
    ];
    const l50 = [
      'Pekerjaan Galian & Pondasi (50%)', 'Pekerjaan Pembesian & Bekisting (50%)', 'Pekerjaan Cor Struktur Kolom (50%)',
      'Pekerjaan Pasangan Dinding Bata (50%)', 'Pekerjaan Rangka Atap/Plafon (50%)', 'Pekerjaan Utilitas & Pemipaan (50%)',
    ];
    const l100 = [
      'Tampak Depan Bangunan Selesai (100%)', 'Tampak Samping Bangunan Selesai (100%)', 'Tampak Belakang Bangunan Selesai (100%)',
      'Interior Ruang Utama Selesai (100%)', 'Finishing Detail & Kerapian (100%)', 'Serah Terima / Pembersihan Akhir (100%)',
    ];
    return {
      instansi: 'PEMERINTAH KOTA MOJOKERTO\nSATUAN POLISI PAMONG PRAJA',
      namaPekerjaan: 'BELANJA MODAL BANGUNAN GEDUNG KANTOR - BIAYA PENGAWASAN TEKNIS KONSTRUKSI',
      lokasi: 'KOTA MOJOKERTO',
      tahun: '2026',
      nomorSpk: '000.3.2/620/417.508.1/2025',
      tanggalSpk: '2026-09-25',
      nilaiKontrak: 'Rp 9.621.000',
      pelaksana: 'CV. CAKRAWANGSA CONSULTANT',
      kegiatanDokumentasi: 'PEKERJAAN PERAWATAN GEDUNG SKALA RINGAN',
      waktuPelaksanaan: '25 SEPTEMBER 2026 s/d 4 DESEMBER 2026',
      konsultanPengawas: 'CV. ANANTA SHESHA',
      kontraktorPelaksana: 'CV. KARYA LANGGENG MAKMUR',
      ppkJabatan: 'Plt. Kepala Satuan Polisi Pamong Praja Kota Mojokerto',
      ppkNama: 'ABD. RACHMAN TUWO MN, S.Sos, MM.',
      ppkPangkat: 'Pembina Utama Muda',
      ppkNip: '19730520 199303 1 007',
      pengawasDirektur: 'SHERLIN HARDIANTY R A',
      pelaksanaDirektur: 'AGUS NOVI SETIAWAN',
      pptkJabatan: 'Pejabat Pelaksana Teknis Kegiatan (PPTK)',
      pptkNama: 'MUH CAESAR ZULKIFLI, S.STP',
      pptkNip: '19920427 201507 1 001',
      pengawasLapangan: 'WISNU DANAR PRADANA',
      pelaksanaLapangan: 'FIRMAN SETIYO',
      minggu: 1,
      bulan: 1,
      totalMinggu: 11,
      mulai: toLocalIsoString(mondayOf(new Date())),
      realisasiKumulatifMingguan: [0, 0, 6.95, 32.93, 44.60, 83.09],
      sections: [
        {
          code: 'I',
          title: 'PEKERJAAN SMKK',
          subSections: [
            {
              code: '',
              title: 'PEKERJAAN SMKK',
              bobotRencana: 0.69,
              weeklyPlan: [0.063, 0.063, 0.063, 0.063, 0.063, 0.063, 0.063, 0.063, 0.063, 0.063, 0.060],
              items: [
                { no: 'a', uraian: 'Alat Pelindung Kerja & APD (Helm, Masker, Sarung Tangan, Sepatu, Rompi)', volLalu: 5, bobotLalu: 0.28, volIni: 0, bobotIni: 0, bobotKontrak: 0.28, progressIndividu: 100 },
                { no: 'b', uraian: 'Asuransi BPJS & Perizinan', volLalu: 1, bobotLalu: 0.21, volIni: 0, bobotIni: 0, bobotKontrak: 0.21, progressIndividu: 100 },
                { no: 'c', uraian: 'Personel Keselamatan Konstruksi (Petugas K3)', volLalu: 1, bobotLalu: 0.11, volIni: 0, bobotIni: 0, bobotKontrak: 0.11, progressIndividu: 100 },
                { no: 'd', uraian: 'Peralatan P3K & Rambu K3', volLalu: 5, bobotLalu: 0.09, volIni: 0, bobotIni: 0, bobotKontrak: 0.09, progressIndividu: 100 },
              ],
            },
          ],
        },
        {
          code: 'II',
          title: 'GEDUNG AULA SATPOL PP',
          subSections: [
            {
              code: 'A',
              title: 'PEKERJAAN PERSIAPAN',
              bobotRencana: 1.31,
              weeklyPlan: [0.66, 0.65, 0, 0, 0, 0, 0, 0, 0, 0, 0],
              items: [
                { no: '1', uraian: 'Pembersihan Awal dan Akhir', volLalu: 0.5, bobotLalu: 0.66, volIni: 0.5, bobotIni: 0.65, bobotKontrak: 1.31, progressIndividu: 100 },
              ],
            },
            {
              code: 'B',
              title: 'PEKERJAAN PASANGAN & LANTAI',
              bobotRencana: 38.0,
              weeklyPlan: [0, 4.0, 6.0, 8.0, 10.0, 6.0, 4.0, 0, 0, 0, 0],
              items: [
                { no: '1', uraian: 'Pas. 1/2 Bata, Plesteran & Acian', volLalu: 80, bobotLalu: 12.0, volIni: 20, bobotIni: 4.0, bobotKontrak: 16.0, progressIndividu: 100 },
                { no: '2', uraian: 'Pek. Granit Lantai 60 x 60 (Polished)', volLalu: 20, bobotLalu: 8.0, volIni: 60, bobotIni: 14.0, bobotKontrak: 22.0, progressIndividu: 100 },
              ],
            },
            {
              code: 'C',
              title: 'PEKERJAAN ATAP & PLAFON',
              bobotRencana: 30.0,
              weeklyPlan: [0, 0, 0, 4.0, 6.0, 8.0, 6.0, 6.0, 0, 0, 0],
              items: [
                { no: '1', uraian: 'Pas. Rangka Galvalum & Penutup Atap', volLalu: 0, bobotLalu: 0, volIni: 50, bobotIni: 15.0, bobotKontrak: 18.0, progressIndividu: 83.3 },
                { no: '2', uraian: 'Pemasangan Rangka & Plafon GRC/Gypsum', volLalu: 0, bobotLalu: 0, volIni: 25, bobotIni: 6.0, bobotKontrak: 12.0, progressIndividu: 50 },
              ],
            },
          ],
        },
        {
          code: 'III',
          title: 'PEKERJAAN FINISHING, UTILITAS & SANITASI',
          subSections: [
            {
              code: 'A',
              title: 'PEKERJAAN PENGECATAN & MEP',
              bobotRencana: 30.0,
              weeklyPlan: [0, 0, 0, 0, 0, 0, 4.0, 6.0, 8.0, 7.0, 5.0],
              items: [
                { no: '1', uraian: 'Pengecatan Dinding Interior & Eksterior', volLalu: 0, bobotLalu: 0, volIni: 0, bobotIni: 0, bobotKontrak: 16.0, progressIndividu: 0 },
                { no: '2', uraian: 'Instalasi Listrik, Lampu & Sanitasi Toilet', volLalu: 0, bobotLalu: 0, volIni: 0, bobotIni: 0, bobotKontrak: 14.0, progressIndividu: 0 },
              ],
            },
          ],
        },
      ],
      days: Array.from({ length: 7 }, () => defaultRehabDay()),
      photoLabels: [
        'Dokumentasi Foto 1 (0% / Awal)', 'Dokumentasi Foto 2 (Pelaksanaan)', 'Dokumentasi Foto 3 (50% / Tengah)',
        'Dokumentasi Foto 4 (Pelaksanaan)', 'Dokumentasi Foto 5 (100% / Selesai)', 'Dokumentasi Foto 6 (Tambahan)',
      ],
      photoLabels0: l0,
      photoLabels50: l50,
      photoLabels100: l100,
      progressStages: defaultRehabProgressStages(l0, l50, l100),
      photoMeta: {},
    };
  }

  function defaultDailyDocPage(pageIndex = 1, sectionTitle = 'Pemeliharaan Kantor Dinas Perpustakaan dan Kearsipan') {
    return {
      pageIndex,
      sectionTitle,
      slots: Array.from({ length: 6 }, (_, i) => ({
        slotId: `daily_p${pageIndex}_s${i + 1}`,
        caption: '',
        note: '',
      })),
    };
  }

  function defaultDailyDocProject() {
    return {
      pekerjaan:
        'Belanja Modal Bangunan Gedung Kantor (Pemeliharaan Kantor Dinas Perpustakaan dan Kearsipan;\nPemeliharaan Gedung Depo Arsip; Pemeliharaan Perpustakaan Kontainer RTH)',
      lokasi: 'KOTA MOJOKERTO',
      tahun: String(new Date().getFullYear()),
      tanggal: dateKeyLocal(new Date()),
      pages: [defaultDailyDocPage(1)],
      photoMeta: {},
    };
  }

  function defaultP050Page(pageIndex = 1) {
    const t1 = (pageIndex - 1) * 2 + 1;
    const t2 = (pageIndex - 1) * 2 + 2;
    return {
      pageIndex,
      titiks: [
        { titikIndex: t1, label: `Titik ${t1}`, slotCol1: `p050100_p${pageIndex}_t1_c1`, slotCol2: `p050100_p${pageIndex}_t1_c2`, slotCol3: `p050100_p${pageIndex}_t1_c3` },
        { titikIndex: t2, label: `Titik ${t2}`, slotCol1: `p050100_p${pageIndex}_t2_c1`, slotCol2: `p050100_p${pageIndex}_t2_c2`, slotCol3: `p050100_p${pageIndex}_t2_c3` },
      ],
    };
  }

  function defaultP050100Project() {
    return {
      pekerjaan: 'BELANJA MODAL BANGUNAN GEDUNG KANTOR (PEMELIHARAAN KANTOR DINAS PERPUSTAKAAN)',
      lokasi: 'DINAS PERPUSTAKAAN DAN KEARSIPAN KOTA MOJOKERTO',
      tahun: String(new Date().getFullYear()),
      tanggal: dateKeyLocal(new Date()),
      colHeaders: ['DOKUMENTASI 0%', 'DOKUMENTASI 50%', 'DOKUMENTASI 100%'],
      pages: [defaultP050Page(1)],
      photoMeta: {},
    };
  }

  function defaultCustomFreeData() {
    return {
      columns: ['Tanggal', 'Uraian Kegiatan', 'Volume', 'Satuan', 'Tenaga Kerja', 'Keterangan'],
      rows: [['', 'Persiapan & pengukuran lapangan', '1', 'ls', '4 orang', 'Lancar']],
      photoLabels: [
        'Dokumentasi 1 (Kondisi Awal 0%)',
        'Dokumentasi 2 (Proses Pelaksanaan)',
        'Dokumentasi 3 (Progres 50%)',
        'Dokumentasi 4 (Hasil Akhir 100%)',
      ],
      photoMeta: {},
      leaderName: '',
      supervisorName: '',
      weekNumber: 1,
      notes: '',
    };
  }

  function createEmptyWorkspace(cfg = null) {
    return {
      revitalisasi: defaultRevitalisasiProject(cfg),
      rehabilitasi: defaultRehabProject(),
      dailyDoc: defaultDailyDocProject(),
      progress050100: defaultP050100Project(),
      photos: {},
      extras: {
        customPrograms: [],
        customRoomTemplates: [],
        archivedWeeksRevit: {},
        archivedWeeksRehab: {},
        archivedDatesDailyDoc: {},
        archivedDates050100: {},
      },
      lastSyncedAt: null,
      lastLocalEditAt: null,
    };
  }

  function photoManifestKey(scope, fileName) {
    return `${scope}::${fileName}`;
  }

  function flatThumbKey(scope, fileName) {
    const base = fileName.toLowerCase().endsWith('.jpg') ? fileName.slice(0, -4) : fileName.replace(/\./g, '_');
    if (scope.startsWith('custom/')) {
      const cpId = scope.slice(7);
      return base.startsWith(`custom_${cpId}_`) ? base : `custom__${cpId}__${base}`;
    }
    const prefixMap = [
      ['week_revit/', 'wrevit__'],
      ['week_rehab/', 'wrehab__'],
      ['daily_doc_date/', 'dday__'],
      ['p050100_date/', 'pday__'],
    ];
    for (const [sp, tp] of prefixMap) {
      if (scope.startsWith(sp)) return `${tp}${scope.slice(sp.length)}__${base}`;
    }
    return base;
  }

  function resolveThumbScope(rawKey) {
    const clean = String(rawKey || '').trim();
    if (clean.startsWith('custom__')) {
      const rest = clean.slice(8);
      const idx = rest.indexOf('__');
      if (idx > 0) return { scope: `custom/${rest.slice(0, idx)}`, slotId: rest.slice(idx + 2).replace(/\.(jpe?g|png)$/i, '') };
    }
    const prefixMap = [
      ['wrevit__', 'week_revit/'],
      ['wrehab__', 'week_rehab/'],
      ['dday__', 'daily_doc_date/'],
      ['pday__', 'p050100_date/'],
    ];
    for (const [tp, sp] of prefixMap) {
      if (clean.startsWith(tp)) {
        const rest = clean.slice(tp.length);
        const idx = rest.indexOf('__');
        if (idx > 0) return { scope: `${sp}${rest.slice(0, idx)}`, slotId: rest.slice(idx + 2).replace(/\.(jpe?g|png)$/i, '') };
      }
    }
    const slotId = clean.replace(/\.(jpe?g|png)$/i, '');
    const lower = slotId.toLowerCase();
    if (lower.startsWith('daily_') || lower.startsWith('dok_harian_')) return { scope: 'daily_doc', slotId };
    if (lower.startsWith('p050100_') || lower.startsWith('dok_050100_')) return { scope: 'p050100', slotId };
    if (lower.startsWith('rehab_')) return { scope: 'rehab', slotId };
    return { scope: 'revit', slotId };
  }

  class SiteApiClient {
    constructor() {
      this.firebaseDbUrl = DEFAULT_FIREBASE_DB_URL;
      this.firebaseAuthToken = '';
      this.appsScriptUrl = DEFAULT_APPS_SCRIPT_URL;
      this.deviceId = '';
      this.deviceName = detectDeviceLabel();
      this.currentUser = null;
      this.lastUsername = '';
      this.sessionToken = '';
      this.sessionExpiresAt = '';
      this.sessionKickedMessage = '';
      this.revitConfig = null;
      this.workspace = createEmptyWorkspace();
      this.pendingSyncQueue = [];
      this.localSnapshots = [];
      this.activeEditingSubmission = null;
      this._stashedAdminWorkspace = null;
      this.lastCloudSyncNotice = '';
      this.cloudSyncProgress = { active: false, done: 0, total: 0, message: '' };
      this._heartbeatTimer = null;
      this._bgSyncTimer = null;
      this._listeners = new Set();
      this._accountEventListeners = new Set();
      this._undoStack = [];
      this._redoStack = [];
      this._photoUndoCache = new Map();
      this._driveCache = new Map();
      this._avatarHdMemCache = new Map();
      this._usersCache = null;
      this._usersInFlight = new Map();
      this._idbSaveInFlight = null;
      this._idbSaveQueued = false;
      this._idbSaveDebounceTimer = null;
      this._lastUndoAt = 0;
    }

    _setBoundedCache(map, key, val, maxEntries = 40) {
      if (!map) return;
      if (map.has(key)) map.delete(key);
      map.set(key, val);
      while (map.size > maxEntries) {
        const oldest = map.keys().next().value;
        map.delete(oldest);
      }
    }

    onSessionKicked(cb) {
      this._listeners.add(cb);
      return () => this._listeners.delete(cb);
    }

    onAccountEvent(cb) {
      this._accountEventListeners.add(cb);
      return () => this._accountEventListeners.delete(cb);
    }

    _emitAccountEvent(ev) {
      for (const cb of this._accountEventListeners) {
        try { cb(ev); } catch (_) {}
      }
    }

    isAdmin(u = this.currentUser) {
      const r = String((u && u.role) || '').toLowerCase();
      return r === 'admin' || r === 'superadmin';
    }

    isSuperAdmin(u = this.currentUser) {
      return String((u && u.role) || '').toLowerCase() === 'superadmin';
    }

    isAllowed(key, u = this.currentUser) {
      return isAllowedProgram(u, key);
    }

    // ---- Undo / Redo (40 langkah + pemulihan foto terhapus, snapshot pasca-mutasi) ----
    _capturePhotosManifestLite() {
      const out = {};
      for (const [mKey, p] of Object.entries(this.workspace.photos || {})) {
        if (!p) continue;
        if (!p.deleted && (p.hdDataUrl || p.thumbBase64)) {
          this._setBoundedCache(this._photoUndoCache, mKey, {
            hdDataUrl: p.hdDataUrl || '',
            thumbBase64: p.thumbBase64 || '',
            driveId: p.driveId || '',
            fp: p.fp || '',
            scope: p.scope,
            fileName: p.fileName,
            slotId: p.slotId,
            updatedAt: p.updatedAt || '',
          }, 60);
        }
        out[mKey] = {
          deleted: Boolean(p.deleted),
          fp: p.fp || '',
          driveId: p.driveId || '',
          scope: p.scope || '',
          fileName: p.fileName || '',
          slotId: p.slotId || '',
          updatedAt: p.updatedAt || '',
        };
      }
      return out;
    }

    _restorePhotosManifestLite(manifestLite) {
      if (!manifestLite || typeof manifestLite !== 'object') return;
      const nextPhotos = {};
      for (const [mKey, meta] of Object.entries(manifestLite)) {
        const cur = this.workspace.photos[mKey];
        const cached = this._photoUndoCache.get(mKey);
        if (meta.deleted) {
          nextPhotos[mKey] = { ...meta, deleted: true };
        } else {
          nextPhotos[mKey] = {
            ...(cached || {}),
            ...(cur && !cur.deleted ? cur : {}),
            ...meta,
            deleted: false,
          };
        }
      }
      this.workspace.photos = nextPhotos;
    }

    _snapshotLite() {
      return JSON.stringify({
        revitalisasi: this.workspace.revitalisasi,
        rehabilitasi: this.workspace.rehabilitasi,
        dailyDoc: this.workspace.dailyDoc,
        progress050100: this.workspace.progress050100,
        customPrograms: (this.workspace.extras && this.workspace.extras.customPrograms) || [],
        customRoomTemplates: (this.workspace.extras && this.workspace.extras.customRoomTemplates) || [],
        photosManifest: this._capturePhotosManifestLite(),
      });
    }

    initHistoryBaseline() {
      this._undoStack = [this._snapshotLite()];
      this._redoStack = [];
      this._lastUndoAt = Date.now();
    }

    /** Simpan snapshot SETELAH perubahan dilakukan agar Undo selalu mengembalikan keadaan sebelumnya. */
    commitUndoSnapshot({ coalesceMs = 0 } = {}) {
      const snap = this._snapshotLite();
      const now = Date.now();
      if (this._undoStack.length && this._undoStack[this._undoStack.length - 1] === snap) return;
      if (coalesceMs > 0 && this._undoStack.length > 1 && (now - this._lastUndoAt) < coalesceMs) {
        this._undoStack[this._undoStack.length - 1] = snap;
      } else {
        this._undoStack.push(snap);
        if (this._undoStack.length > 41) this._undoStack.shift();
      }
      this._lastUndoAt = now;
      this._redoStack = [];
      this.workspace.lastLocalEditAt = toLocalIsoString();
    }

    /** Alias kompatibel untuk pemanggil lama (sekarang aman baik dipanggil sebelum/sesudah via auto-commit di save). */
    recordUndoCheckpoint() {
      this.commitUndoSnapshot();
    }

    get canUndo() { return this._undoStack.length > 1; }
    get canRedo() { return this._redoStack.length > 0; }
    get undoCount() { return Math.max(0, this._undoStack.length - 1); }
    get redoCount() { return this._redoStack.length; }

    _applySnapshotObj(obj) {
      this.workspace.revitalisasi = obj.revitalisasi;
      this.workspace.rehabilitasi = obj.rehabilitasi;
      this.workspace.dailyDoc = obj.dailyDoc;
      this.workspace.progress050100 = obj.progress050100;
      this.workspace.extras = this.workspace.extras || {};
      this.workspace.extras.customPrograms = obj.customPrograms || [];
      if (Array.isArray(obj.customRoomTemplates)) {
        this.workspace.extras.customRoomTemplates = obj.customRoomTemplates;
      }
      if (obj.photosManifest) {
        this._restorePhotosManifestLite(obj.photosManifest);
      }
      this.workspace.lastLocalEditAt = toLocalIsoString();
      this.saveUserWorkspaceToIdbDebounced(400);
    }

    undo() {
      // Jika ada perubahan belum ter-commit, commit dulu agar Undo membatalkannya dengan bersih
      const live = this._snapshotLite();
      if (this._undoStack.length && this._undoStack[this._undoStack.length - 1] !== live) {
        this._undoStack.push(live);
        if (this._undoStack.length > 41) this._undoStack.shift();
      }
      if (!this.canUndo) return false;
      const cur = this._undoStack.pop();
      this._redoStack.push(cur);
      const prev = JSON.parse(this._undoStack[this._undoStack.length - 1]);
      this._applySnapshotObj(prev);
      return true;
    }

    redo() {
      if (!this.canRedo) return false;
      const nextStr = this._redoStack.pop();
      this._undoStack.push(nextStr);
      const next = JSON.parse(nextStr);
      this._applySnapshotObj(next);
      return true;
    }

    async init() {
      const cfg = await idbGet('auth_cfg', {});
      this.firebaseDbUrl = (cfg.firebaseDbUrl || DEFAULT_FIREBASE_DB_URL).replace(/\/+$/, '');
      this.firebaseAuthToken = String(cfg.firebaseAuthToken || '').trim();
      this.appsScriptUrl = normalizeAppsScriptUrl(cfg.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL);
      this.deviceId = cfg.deviceId || `dev_pwa_${Date.now()}_${Math.floor(Math.random() * 999999)}`;
      this.deviceName = cfg.deviceName || detectDeviceLabel();
      this.currentUser = cfg.currentUser || null;
      this.lastUsername = String(cfg.lastUsername || (this.currentUser && this.currentUser.username) || '');
      this.sessionToken = cfg.sessionToken || '';
      this.sessionExpiresAt = cfg.sessionExpiresAt || '';
      this.sessionKickedMessage = cfg.sessionKickedMessage || '';

      // Cek kedaluwarsa sesi 30 hari
      if (this.currentUser && this.sessionExpiresAt) {
        const expMs = Date.parse(this.sessionExpiresAt);
        if (Number.isFinite(expMs) && Date.now() > expMs) {
          this.currentUser = null;
          this.sessionToken = '';
          this.sessionExpiresAt = '';
        }
      }

      try {
        const resp = await fetch('./config.json');
        if (resp.ok) this.revitConfig = await resp.json();
      } catch (_) {}

      await this._saveAuthCfg();
      if (this.currentUser) {
        await this.loadUserWorkspaceFromIdb(this.currentUser);
        this.pendingSyncQueue = await idbGet(this._queueIdbKey(this.currentUser), []);
        this.localSnapshots = await idbGet(this._snapIdbKey(this.currentUser), []);
        this.startSessionHeartbeat();
      } else {
        this.workspace = createEmptyWorkspace(this.revitConfig);
        this.initHistoryBaseline();
      }
    }

    async saveServerUrls({ firebaseDbUrl, firebaseAuthToken, appsScriptUrl, deviceName }) {
      if (firebaseDbUrl !== undefined) this.firebaseDbUrl = String(firebaseDbUrl).trim().replace(/\/+$/, '');
      if (firebaseAuthToken !== undefined) this.firebaseAuthToken = String(firebaseAuthToken).trim();
      if (appsScriptUrl !== undefined) this.appsScriptUrl = normalizeAppsScriptUrl(appsScriptUrl);
      if (deviceName !== undefined && String(deviceName).trim()) this.deviceName = String(deviceName).trim();
      await this._saveAuthCfg();
    }

    async _saveAuthCfg() {
      await idbSet('auth_cfg', {
        firebaseDbUrl: this.firebaseDbUrl,
        firebaseAuthToken: this.firebaseAuthToken,
        appsScriptUrl: this.appsScriptUrl,
        deviceId: this.deviceId,
        deviceName: this.deviceName,
        currentUser: this.currentUser,
        lastUsername: this.lastUsername,
        sessionToken: this.sessionToken,
        sessionExpiresAt: this.sessionExpiresAt,
        sessionKickedMessage: this.sessionKickedMessage,
      });
    }

    _fbUrl(path) {
      const base = `${this.firebaseDbUrl}/${path.replace(/^\/+/, '')}.json`;
      return this.firebaseAuthToken ? `${base}?auth=${encodeURIComponent(this.firebaseAuthToken)}` : base;
    }

    async _fetchWithRetry(url, opts = {}, { timeoutMs = 20000, retries = 2 } = {}) {
      let lastErr = null;
      for (let attempt = 0; attempt <= retries; attempt++) {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
        try {
          const resp = await fetch(url, { ...opts, ...(ctrl ? { signal: ctrl.signal } : {}) });
          if (timer) clearTimeout(timer);
          if ((resp.status === 429 || resp.status >= 500) && attempt < retries) {
            await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
            continue;
          }
          return resp;
        } catch (err) {
          if (timer) clearTimeout(timer);
          lastErr = err;
          if (attempt < retries) {
            await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
            continue;
          }
        }
      }
      throw lastErr || new Error('Gagal terhubung ke server.');
    }

    async _fbGet(path) {
      const resp = await this._fetchWithRetry(this._fbUrl(path), {}, { timeoutMs: 18000, retries: 2 });
      if (!resp.ok) throw new Error(`Firebase HTTP ${resp.status}`);
      return desanitizeFromFirebase(await resp.json());
    }

    async _fbPut(path, payload) {
      const resp = await this._fetchWithRetry(this._fbUrl(path), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sanitizeForFirebase(payload)),
      }, { timeoutMs: 25000, retries: 2 });
      if (!resp.ok) throw new Error(`Firebase HTTP ${resp.status}`);
      return true;
    }

    async _fbDelete(path) {
      const resp = await this._fetchWithRetry(this._fbUrl(path), { method: 'DELETE' }, { timeoutMs: 15000, retries: 1 });
      return resp.ok;
    }

    _validateAppsScriptUrl() {
      const u = normalizeAppsScriptUrl(this.appsScriptUrl);
      if (!u) throw new Error('URL Google Apps Script belum diisi.');
      if (/\/dev(\?|$)/i.test(u)) throw new Error('URL memakai /dev (mode uji). Gunakan URL deployment /exec.');
      if (/\/edit(\?|$)/i.test(u)) throw new Error('URL adalah tautan editor Spreadsheet (/edit), bukan Web App /exec.');
      return u;
    }

    async _parseAppsResponse(resp) {
      const txt = await resp.text();
      if (!resp.ok) throw new Error(`Apps Script HTTP ${resp.status}`);
      const trimmed = txt.trim();
      if (trimmed.startsWith('<') || /accounts\.google\.com/i.test(trimmed.slice(0, 300))) {
        throw new Error('Apps Script meminta login Google. Pastikan deploy Web App dengan akses "Siapa saja (Anyone)".');
      }
      try {
        return JSON.parse(trimmed);
      } catch (_) {
        throw new Error('Respons Apps Script bukan JSON valid.');
      }
    }

    async _appsPost(payload) {
      const url = this._validateAppsScriptUrl();
      const resp = await this._fetchWithRetry(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      }, { timeoutMs: 30000, retries: 2 });
      return this._parseAppsResponse(resp);
    }

    async _appsGet(params) {
      const url = this._validateAppsScriptUrl();
      const q = new URLSearchParams(params).toString();
      const sep = url.includes('?') ? '&' : '?';
      const resp = await this._fetchWithRetry(`${url}${sep}${q}`, {}, { timeoutMs: 25000, retries: 2 });
      return this._parseAppsResponse(resp);
    }

    async testConnections() {
      const out = { firebaseOk: false, firebaseMsg: '', sheetsOk: false, sheetsMsg: '' };
      try {
        await this._fbGet('meta/health');
        out.firebaseOk = true;
        out.firebaseMsg = 'Firebase RTDB terhubung!';
      } catch (e) {
        out.firebaseMsg = `Firebase gagal: ${e.message || e}`;
      }
      try {
        const res = await this._appsGet({ action: 'ping' });
        out.sheetsOk = Boolean(res && res.ok);
        out.sheetsMsg = (res && res.message) || (out.sheetsOk ? 'Apps Script terhubung!' : 'Gagal ping Apps Script');
      } catch (e) {
        out.sheetsMsg = `Apps Script gagal: ${e.message || e}`;
      }
      return out;
    }

    _userIdbKey(user) {
      const key = sanitizeKeyPart((user && (user.username || user.id)) || 'anon').toLowerCase();
      return `ws_${key}`;
    }

    _queueIdbKey(user) {
      const key = sanitizeKeyPart((user && (user.username || user.id)) || 'anon').toLowerCase();
      return `queue_${key}`;
    }

    _snapIdbKey(user) {
      const key = sanitizeKeyPart((user && (user.username || user.id)) || 'anon').toLowerCase();
      return `snaps_${key}`;
    }

    async _savePendingQueue() {
      if (!this.currentUser) return;
      await idbSet(this._queueIdbKey(this.currentUser), this.pendingSyncQueue || []);
    }

    async _saveLocalSnapshot(label = 'Backup sebelum sinkronisasi') {
      if (!this.currentUser) return;
      try {
        const rev = this.workspace.revitalisasi || {};
        const photoCount = Object.values(this.workspace.photos || {}).filter((p) => p && !p.deleted && p.slotId !== 'ttd_ketua' && p.slotId !== 'ttd_pengawas').length;
        const snap = {
          id: `snap_${Date.now()}`,
          label,
          createdAt: toLocalIsoString(),
          school: rev.school || '-',
          minggu: rev.minggu || 1,
          photoCount,
          workspaceLite: clone({
            revitalisasi: this.workspace.revitalisasi,
            rehabilitasi: this.workspace.rehabilitasi,
            dailyDoc: this.workspace.dailyDoc,
            progress050100: this.workspace.progress050100,
            extras: this.workspace.extras,
          }),
        };
        this.localSnapshots = [snap, ...(this.localSnapshots || [])].slice(0, 6);
        await idbSet(this._snapIdbKey(this.currentUser), this.localSnapshots);
      } catch (_) {}
    }

    async restoreLocalSnapshot(snapId) {
      const snap = (this.localSnapshots || []).find((s) => s.id === snapId);
      if (!snap || !snap.workspaceLite) throw new Error('Snapshot lokal tidak ditemukan.');
      const w = clone(snap.workspaceLite);
      if (w.revitalisasi) this.workspace.revitalisasi = w.revitalisasi;
      if (w.rehabilitasi) this.workspace.rehabilitasi = w.rehabilitasi;
      if (w.dailyDoc) this.workspace.dailyDoc = w.dailyDoc;
      if (w.progress050100) this.workspace.progress050100 = w.progress050100;
      if (w.extras) this.workspace.extras = { ...this.workspace.extras, ...w.extras };
      this.commitUndoSnapshot();
      await this.saveUserWorkspaceToIdb();
      return true;
    }

    async loadUserWorkspaceFromIdb(user) {
      const saved = await idbGet(this._userIdbKey(user));
      const base = createEmptyWorkspace(this.revitConfig);
      this.workspace = saved ? {
        ...base,
        ...saved,
        extras: { ...base.extras, ...(saved.extras || {}) },
      } : base;
      this.workspace.revitalisasi.days = Array.from({ length: 7 }, (_, i) => normalizeRevitDay(this.workspace.revitalisasi.days && this.workspace.revitalisasi.days[i]));
      this.initHistoryBaseline();
      return this.workspace;
    }

    async saveUserWorkspaceToIdb() {
      if (!this.currentUser || this.activeEditingSubmission) return;
      if (this._idbSaveDebounceTimer) {
        clearTimeout(this._idbSaveDebounceTimer);
        this._idbSaveDebounceTimer = null;
      }
      if (this._idbSaveInFlight) {
        this._idbSaveQueued = true;
        return this._idbSaveInFlight;
      }
      const run = async () => {
        do {
          this._idbSaveQueued = false;
          if (!this.currentUser || this.activeEditingSubmission) break;
          await idbSet(this._userIdbKey(this.currentUser), this.workspace);
        } while (this._idbSaveQueued);
      };
      this._idbSaveInFlight = run().finally(() => {
        this._idbSaveInFlight = null;
      });
      return this._idbSaveInFlight;
    }

    /** PRD G15: Debounce penyimpanan IndexedDB pada aksi UI cepat agar tidak memblokir main thread */
    saveUserWorkspaceToIdbDebounced(delayMs = 450) {
      if (!this.currentUser || this.activeEditingSubmission) return;
      clearTimeout(this._idbSaveDebounceTimer);
      this._idbSaveDebounceTimer = setTimeout(() => {
        this._idbSaveDebounceTimer = null;
        this.saveUserWorkspaceToIdb().catch(() => {});
      }, delayMs);
    }

    // ---- Period Archiving & Switching (Kunci Kanonik W_yyyy-MM-dd + Anti-Zombie Photo + Global Terjaga) ----
    _movePhotosBetweenScopes(fromScope, toScope, { skipSignatures = false, keepSource = false, filterFn = null, clearTargetFirst = false } = {}) {
      if (clearTargetFirst) {
        for (const [mKey, p] of Object.entries(this.workspace.photos)) {
          if (!p || p.scope !== toScope) continue;
          if (skipSignatures && (p.slotId === 'ttd_ketua' || p.slotId === 'ttd_pengawas')) continue;
          if (filterFn && !filterFn(p)) continue;
          delete this.workspace.photos[mKey];
        }
      }
      const entries = Object.entries(this.workspace.photos);
      for (const [mKey, p] of entries) {
        if (!p || p.scope !== fromScope) continue;
        if (skipSignatures && (p.slotId === 'ttd_ketua' || p.slotId === 'ttd_pengawas')) continue;
        if (filterFn && !filterFn(p)) continue;
        if (p.deleted) {
          if (!keepSource) delete this.workspace.photos[mKey];
          continue;
        }
        const dstKey = photoManifestKey(toScope, p.fileName);
        this.workspace.photos[dstKey] = { ...p, scope: toScope };
        if (!keepSource) {
          delete this.workspace.photos[mKey];
        }
      }
    }

    _lookupArchivedEntry(map, canonicalKey, rawKey) {
      if (!map || typeof map !== 'object') return null;
      if (map[canonicalKey]) return { key: canonicalKey, data: map[canonicalKey] };
      if (map[rawKey]) return { key: rawKey, data: map[rawKey] };
      return null;
    }

    switchRevitWeek(newWeek, targetDate, { autoWeekDelta = false, revTarget = null, photoScope = 'revit', archiveBucket = 'archivedWeeksRevit' } = {}) {
      const rev = revTarget || this.workspace.revitalisasi;
      const oldMonday = mondayOf(rev.mulai);
      const newMonday = mondayOf(targetDate || oldMonday);
      const oldDateKey = dateKeyLocal(oldMonday);
      const newDateKey = dateKeyLocal(newMonday);
      const oldKey = `W_${oldDateKey}`;
      const newKey = `W_${newDateKey}`;

      if (oldDateKey === newDateKey) {
        rev.minggu = Math.max(1, Math.trunc(Number(newWeek || rev.minggu || 1)));
        rev.bulan = Math.floor((rev.minggu - 1) / 4) + 1;
        const archMapSame = this.workspace.extras[archiveBucket];
        if (archMapSame && archMapSame[oldKey]) {
          archMapSame[oldKey].minggu = rev.minggu;
          archMapSame[oldKey].bulan = rev.bulan;
        }
        this.commitUndoSnapshot();
        this.saveUserWorkspaceToIdbDebounced(400);
        return;
      }

      const archMap = this.workspace.extras[archiveBucket] = this.workspace.extras[archiveBucket] || {};
      // Hanya arsipkan data periode (minggu, bulan, mulai, days, photoMeta) — JANGAN timpa pengaturan global!
      archMap[oldKey] = {
        minggu: rev.minggu,
        bulan: rev.bulan,
        mulai: toLocalIsoString(oldMonday),
        days: clone(rev.days || []),
        photoMeta: clone(rev.photoMeta || {}),
      };
      if (archMap[oldDateKey]) delete archMap[oldDateKey];

      const scopePrefix = photoScope === 'revit' ? 'week_revit' : `week_${photoScope}`;
      this._movePhotosBetweenScopes(photoScope, `${scopePrefix}/${oldKey}`, { skipSignatures: true, keepSource: false, clearTargetFirst: true });

      const found = this._lookupArchivedEntry(archMap, newKey, newDateKey);
      if (found && found.data) {
        const archived = found.data;
        rev.minggu = Math.max(1, Math.trunc(Number(archived.minggu || rev.minggu || 1)));
        rev.bulan = Math.max(1, Math.trunc(Number(archived.bulan || Math.floor((rev.minggu - 1) / 4) + 1)));
        rev.mulai = toLocalIsoString(newMonday);
        rev.days = Array.from({ length: 7 }, (_, i) => normalizeRevitDay(archived.days && archived.days[i]));
        rev.photoMeta = clone(archived.photoMeta || {});
        // Pulihkan dari scope kanonik maupun legacy
        this._movePhotosBetweenScopes(`${scopePrefix}/${found.key}`, photoScope, { skipSignatures: true, keepSource: true });
        if (found.key !== newKey) {
          this._movePhotosBetweenScopes(`${scopePrefix}/${newDateKey}`, photoScope, { skipSignatures: true, keepSource: true });
        }
      } else {
        let w = Math.max(1, Math.trunc(Number(newWeek || rev.minggu || 1)));
        if (autoWeekDelta) {
          const diffDays = Math.round((newMonday.getTime() - oldMonday.getTime()) / 86400000);
          const diffWeeks = Math.round(diffDays / 7);
          w = Math.max(1, Math.trunc(Number(rev.minggu || 1)) + diffWeeks);
        }
        rev.minggu = w;
        rev.bulan = Math.floor((w - 1) / 4) + 1;
        rev.mulai = toLocalIsoString(newMonday);
        rev.days = Array.from({ length: 7 }, () => defaultDayReport());
        rev.photoMeta = {};
      }
      this.commitUndoSnapshot();
      this.saveUserWorkspaceToIdbDebounced(400);
    }

    switchRehabWeek(newWeek, targetDate, { autoWeekDelta = false, rehTarget = null, photoScope = 'rehab', archiveBucket = 'archivedWeeksRehab' } = {}) {
      const reh = rehTarget || this.workspace.rehabilitasi;
      const oldMonday = mondayOf(reh.mulai);
      const newMonday = mondayOf(targetDate || oldMonday);
      const oldDateKey = dateKeyLocal(oldMonday);
      const newDateKey = dateKeyLocal(newMonday);
      const oldKey = `W_${oldDateKey}`;
      const newKey = `W_${newDateKey}`;

      if (oldDateKey === newDateKey) {
        reh.minggu = Math.max(1, Math.trunc(Number(newWeek || reh.minggu || 1)));
        reh.bulan = Math.floor((reh.minggu - 1) / 4) + 1;
        const archMapSame = this.workspace.extras[archiveBucket];
        if (archMapSame && archMapSame[oldKey]) {
          archMapSame[oldKey].minggu = reh.minggu;
          archMapSame[oldKey].bulan = reh.bulan;
        }
        this.commitUndoSnapshot();
        this.saveUserWorkspaceToIdbDebounced(400);
        return;
      }

      const archMap = this.workspace.extras[archiveBucket] = this.workspace.extras[archiveBucket] || {};
      const dailyMeta = {};
      const keptMeta = {};
      for (const [k, v] of Object.entries(reh.photoMeta || {})) {
        if (k.toLowerCase().startsWith('rehab_h')) dailyMeta[k] = v;
        else keptMeta[k] = v;
      }
      // Hanya arsipkan data mingguan (minggu, bulan, mulai, days, dailyPhotoMeta) — pertahankan SPK, RAB/Bobot, progressStages, foto 0/50/100%!
      archMap[oldKey] = {
        minggu: reh.minggu,
        bulan: reh.bulan,
        mulai: toLocalIsoString(oldMonday),
        days: clone(reh.days || []),
        dailyPhotoMeta: clone(dailyMeta),
      };
      if (archMap[oldDateKey]) delete archMap[oldDateKey];

      const isDailyPhoto = (p) => String(p.slotId || '').toLowerCase().startsWith('rehab_h');
      const scopePrefix = photoScope === 'rehab' ? 'week_rehab' : `week_${photoScope}`;
      this._movePhotosBetweenScopes(photoScope, `${scopePrefix}/${oldKey}`, { keepSource: false, filterFn: isDailyPhoto, clearTargetFirst: true });

      const found = this._lookupArchivedEntry(archMap, newKey, newDateKey);
      if (found && found.data) {
        const archived = found.data;
        reh.minggu = Math.max(1, Math.trunc(Number(archived.minggu || reh.minggu || 1)));
        reh.bulan = Math.max(1, Math.trunc(Number(archived.bulan || Math.floor((reh.minggu - 1) / 4) + 1)));
        reh.mulai = toLocalIsoString(newMonday);
        reh.days = Array.from({ length: 7 }, (_, i) => ({
          ...defaultRehabDay(),
          ...(archived.days && archived.days[i] ? clone(archived.days[i]) : {}),
        }));
        const restoredDailyMeta = archived.dailyPhotoMeta || (() => {
          const out = {};
          for (const [k, v] of Object.entries(archived.photoMeta || {})) {
            if (k.toLowerCase().startsWith('rehab_h')) out[k] = v;
          }
          return out;
        })();
        reh.photoMeta = { ...keptMeta, ...clone(restoredDailyMeta) };
        this._movePhotosBetweenScopes(`${scopePrefix}/${found.key}`, photoScope, { keepSource: true, filterFn: isDailyPhoto });
      } else {
        let w = Math.max(1, Math.trunc(Number(newWeek || reh.minggu || 1)));
        if (autoWeekDelta) {
          const diffDays = Math.round((newMonday.getTime() - oldMonday.getTime()) / 86400000);
          const diffWeeks = Math.round(diffDays / 7);
          w = Math.max(1, Math.trunc(Number(reh.minggu || 1)) + diffWeeks);
        }
        reh.minggu = w;
        reh.bulan = Math.floor((w - 1) / 4) + 1;
        reh.mulai = toLocalIsoString(newMonday);
        reh.days = Array.from({ length: 7 }, () => defaultRehabDay());
        reh.photoMeta = keptMeta;
      }
      this.commitUndoSnapshot();
      this.saveUserWorkspaceToIdbDebounced(400);
    }

    switchDailyDocDate(targetDate) {
      const dd = this.workspace.dailyDoc;
      const oldKey = dateKeyLocal(dd.tanggal);
      const newDt = parseLocalDate(targetDate);
      const newKey = dateKeyLocal(newDt);
      if (oldKey === newKey) return;

      this.workspace.extras.archivedDatesDailyDoc = this.workspace.extras.archivedDatesDailyDoc || {};
      this.workspace.extras.archivedDatesDailyDoc[oldKey] = clone(dd);
      this._movePhotosBetweenScopes('daily_doc', `daily_doc_date/${oldKey}`, { keepSource: false, clearTargetFirst: true });

      const archived = this.workspace.extras.archivedDatesDailyDoc[newKey];
      if (archived) {
        this.workspace.dailyDoc = { ...defaultDailyDocProject(), ...clone(archived), tanggal: newKey };
        this._movePhotosBetweenScopes(`daily_doc_date/${newKey}`, 'daily_doc', { keepSource: true });
      } else {
        this.workspace.dailyDoc = {
          ...defaultDailyDocProject(),
          pekerjaan: dd.pekerjaan,
          lokasi: dd.lokasi,
          tahun: String(newDt.getFullYear()),
          tanggal: newKey,
          pages: [defaultDailyDocPage(1, (dd.pages && dd.pages[0] && dd.pages[0].sectionTitle) || undefined)],
          photoMeta: {},
        };
      }
      this.commitUndoSnapshot();
      this.saveUserWorkspaceToIdbDebounced(400);
    }

    switchP050Date(targetDate) {
      const p0 = this.workspace.progress050100;
      const oldKey = dateKeyLocal(p0.tanggal);
      const newDt = parseLocalDate(targetDate);
      const newKey = dateKeyLocal(newDt);
      if (oldKey === newKey) return;

      this.workspace.extras.archivedDates050100 = this.workspace.extras.archivedDates050100 || {};
      this.workspace.extras.archivedDates050100[oldKey] = clone(p0);
      this._movePhotosBetweenScopes('p050100', `p050100_date/${oldKey}`, { keepSource: false, clearTargetFirst: true });

      const archived = this.workspace.extras.archivedDates050100[newKey];
      if (archived) {
        this.workspace.progress050100 = { ...defaultP050100Project(), ...clone(archived), tanggal: newKey };
        this._movePhotosBetweenScopes(`p050100_date/${newKey}`, 'p050100', { keepSource: true });
      } else {
        this.workspace.progress050100 = {
          ...defaultP050100Project(),
          pekerjaan: p0.pekerjaan,
          lokasi: p0.lokasi,
          tahun: String(newDt.getFullYear()),
          colHeaders: [...(p0.colHeaders || ['DOKUMENTASI 0%', 'DOKUMENTASI 50%', 'DOKUMENTASI 100%'])],
          tanggal: newKey,
          pages: [defaultP050Page(1)],
          photoMeta: {},
        };
      }
      this.commitUndoSnapshot();
      this.saveUserWorkspaceToIdbDebounced(400);
    }

    listSavedPeriods(moduleType) {
      const map = moduleType === 'revit'
        ? (this.workspace.extras.archivedWeeksRevit || {})
        : moduleType === 'rehab'
          ? (this.workspace.extras.archivedWeeksRehab || {})
          : moduleType === 'daily_doc'
            ? (this.workspace.extras.archivedDatesDailyDoc || {})
            : (this.workspace.extras.archivedDates050100 || {});
      const isWeekly = moduleType === 'revit' || moduleType === 'rehab';
      const curDateKey = moduleType === 'revit'
        ? dateKeyLocal(mondayOf(this.workspace.revitalisasi.mulai))
        : moduleType === 'rehab'
          ? dateKeyLocal(mondayOf(this.workspace.rehabilitasi.mulai))
          : moduleType === 'daily_doc'
            ? dateKeyLocal(this.workspace.dailyDoc.tanggal)
            : dateKeyLocal(this.workspace.progress050100.tanggal);

      // Deduplikasi W_yyyy-MM-dd dan yyyy-MM-dd
      const byDateKey = new Map();
      for (const rawK of Object.keys(map)) {
        const normD = dateKeyLocal(parseLocalDate(rawK));
        if (!byDateKey.has(normD) || rawK.startsWith('W_')) {
          byDateKey.set(normD, { rawKey: rawK, item: map[rawK] });
        }
      }
      if (!byDateKey.has(curDateKey)) {
        byDateKey.set(curDateKey, { rawKey: isWeekly ? `W_${curDateKey}` : curDateKey, item: null });
      }

      const out = [];
      for (const [dKey, rec] of byDateKey.entries()) {
        const isCurrent = dKey === curDateKey;
        const item = isCurrent
          ? (moduleType === 'revit' ? this.workspace.revitalisasi : moduleType === 'rehab' ? this.workspace.rehabilitasi : moduleType === 'daily_doc' ? this.workspace.dailyDoc : this.workspace.progress050100)
          : rec.item;
        const scopes = isCurrent
          ? [moduleType]
          : (moduleType === 'revit'
              ? [`week_revit/W_${dKey}`, `week_revit/${dKey}`]
              : moduleType === 'rehab'
                ? [`week_rehab/W_${dKey}`, `week_rehab/${dKey}`]
                : moduleType === 'daily_doc'
                  ? [`daily_doc_date/${dKey}`]
                  : [`p050100_date/${dKey}`]);
        const photoCount = Object.values(this.workspace.photos).filter((p) => {
          if (!p || p.deleted || !scopes.includes(p.scope)) return false;
          if (p.slotId === 'ttd_ketua' || p.slotId === 'ttd_pengawas') return false;
          if (moduleType === 'rehab' && !String(p.slotId || '').toLowerCase().startsWith('rehab_h')) return false;
          return true;
        }).length;
        const dt = parseLocalDate(dKey);
        const wkNum = Number((item && item.minggu) || 1);
        const rangeShort = formatWeekRangeId(dt).replace(/\s+\d{4}$/, '');
        const shortLabel = isWeekly
          ? `Minggu ${wkNum} (${rangeShort})`
          : formatShortDateId(dt);
        out.push({
          key: dKey,
          week: wkNum,
          label: shortLabel,
          photoCount,
          isCurrent,
        });
      }
      out.sort((a, b) => b.key.localeCompare(a.key));
      return out;
    }

    // ---- Template Ruang Kustom (TEMPLATE SAYA) ----
    saveCustomRoomTemplate({ name, description = '', rooms }) {
      this.workspace.extras.customRoomTemplates = this.workspace.extras.customRoomTemplates || [];
      const tpl = {
        id: `tpl_room_${Date.now()}`,
        name: String(name || 'Template Ruang').trim(),
        description: String(description || '').trim(),
        rooms: clone(rooms || []),
        createdAt: toLocalIsoString(),
      };
      this.workspace.extras.customRoomTemplates.push(tpl);
      this.commitUndoSnapshot();
      this.saveUserWorkspaceToIdb();
      return tpl;
    }

    deleteCustomRoomTemplate(id) {
      const list = (this.workspace.extras && this.workspace.extras.customRoomTemplates) || [];
      this.workspace.extras.customRoomTemplates = list.filter((t) => t.id !== id);
      this.commitUndoSnapshot();
      this.saveUserWorkspaceToIdb();
    }

    // ---- Tanda Tangan (TTD Ketua & Pengawas) ----
    async setTtd(isKetua, { hdDataUrl, thumbBase64, pngDataUrl, byteLength }, { revTarget = null, scope = 'revit' } = {}) {
      const rev = revTarget || this.workspace.revitalisasi;
      const slotId = isKetua ? 'ttd_ketua' : 'ttd_pengawas';
      const fileName = `${slotId}.jpg`;
      const mKey = photoManifestKey(scope, fileName);
      this.workspace.photos[mKey] = {
        scope,
        fileName,
        slotId,
        hdDataUrl,
        pngDataUrl: pngDataUrl || '',
        thumbBase64,
        driveId: '',
        fp: `${byteLength}_${Date.now()}`,
        updatedAt: toLocalIsoString(),
        deleted: false,
      };
      if (isKetua) rev.sigKetuaMode = 'custom';
      else rev.sigPengawasMode = 'custom';
      this.commitUndoSnapshot();
      await this.saveUserWorkspaceToIdb();
    }

    async setTtdMode(isKetua, mode, { revTarget = null } = {}) {
      const rev = revTarget || this.workspace.revitalisasi;
      if (isKetua) rev.sigKetuaMode = mode;
      else rev.sigPengawasMode = mode;
      this.commitUndoSnapshot();
      await this.saveUserWorkspaceToIdb();
    }

    // ---- Backup & Restore Lokal (.zip Kompatibel Android + .json) ----
    exportLocalBackupZipBlob() {
      const Z = global.SiteZip;
      const rev = this.workspace.revitalisasi;
      const entries = [];
      entries.push({
        name: 'project.json',
        data: JSON.stringify(rev, null, 2),
      });
      entries.push({
        name: 'workspace_pwa.json',
        data: JSON.stringify({
          exportedAt: toLocalIsoString(),
          username: this.currentUser ? this.currentUser.username : '',
          revitalisasi: this.workspace.revitalisasi,
          rehabilitasi: this.workspace.rehabilitasi,
          dailyDoc: this.workspace.dailyDoc,
          progress050100: this.workspace.progress050100,
          extras: this.workspace.extras,
        }, null, 2),
      });
      for (const p of Object.values(this.workspace.photos || {})) {
        if (!p || p.deleted) continue;
        const src = p.hdDataUrl || (p.thumbBase64 ? `data:image/jpeg;base64,${p.thumbBase64}` : '');
        const bytes = Z.dataUrlToUint8Array(src);
        if (!bytes || !bytes.length) continue;
        if (p.scope === 'revit') {
          entries.push({ name: `photos/${p.fileName}`, data: bytes });
        } else {
          entries.push({ name: `pwa_photos/${p.scope}/${p.fileName}`, data: bytes });
        }
      }
      const zipBytes = Z.buildZipBytes(entries);
      return new Blob([zipBytes], { type: 'application/zip' });
    }

    exportLocalBackupBlob() {
      const payload = {
        exportedAt: toLocalIsoString(),
        username: this.currentUser ? this.currentUser.username : '',
        workspace: this.workspace,
      };
      return new Blob([JSON.stringify(payload)], { type: 'application/json' });
    }

    async inspectLocalBackupFile(file) {
      if (!file) throw new Error('Tidak ada berkas yang dipilih.');
      const name = String(file.name || '').toLowerCase();
      if (name.endsWith('.zip')) {
        const buf = new Uint8Array(await file.arrayBuffer());
        const entries = await global.SiteZip.readZipBytes(buf);
        const projEnt = entries.get('project.json');
        const wsEnt = entries.get('workspace_pwa.json');
        if (!projEnt && !wsEnt) {
          throw new Error('Berkas ZIP tidak berisi project.json / workspace_pwa.json yang valid.');
        }
        const project = projEnt ? JSON.parse(global.SiteZip.utf8ToStr(projEnt.data)) : null;
        const wsExtra = wsEnt ? JSON.parse(global.SiteZip.utf8ToStr(wsEnt.data)) : null;
        const photos = {};
        let photoCount = 0;
        for (const [lowerPath, ent] of entries.entries()) {
          if (lowerPath.endsWith('.jpg') || lowerPath.endsWith('.jpeg') || lowerPath.endsWith('.png')) {
            const b64 = global.SiteZip.uint8ArrayToBase64(ent.data);
            const mime = lowerPath.endsWith('.png') ? 'image/png' : 'image/jpeg';
            const dataUrl = `data:${mime};base64,${b64}`;
            if (lowerPath.startsWith('pwa_photos/')) {
              const rest = ent.name.slice('pwa_photos/'.length);
              const lastSlash = rest.lastIndexOf('/');
              if (lastSlash > 0) {
                const scope = rest.slice(0, lastSlash);
                const fileName = rest.slice(lastSlash + 1);
                const slotId = fileName.replace(/\.(jpe?g|png)$/i, '');
                photos[photoManifestKey(scope, `${slotId}.jpg`)] = { scope, fileName: `${slotId}.jpg`, slotId, hdDataUrl: dataUrl, thumbBase64: mime === 'image/jpeg' ? b64 : '', deleted: false, updatedAt: toLocalIsoString() };
                photoCount++;
              }
            } else {
              const baseName = ent.name.split('/').pop() || ent.name;
              const slotId = baseName.replace(/\.(jpe?g|png)$/i, '');
              photos[photoManifestKey('revit', `${slotId}.jpg`)] = { scope: 'revit', fileName: `${slotId}.jpg`, slotId, hdDataUrl: dataUrl, thumbBase64: mime === 'image/jpeg' ? b64 : '', deleted: false, updatedAt: toLocalIsoString() };
              if (slotId !== 'ttd_ketua' && slotId !== 'ttd_pengawas') photoCount++;
            }
          }
        }
        const rev = project || (wsExtra && wsExtra.revitalisasi) || defaultRevitalisasiProject(this.revitConfig);
        return {
          kind: 'zip',
          school: rev.school || '-',
          minggu: rev.minggu || 1,
          bulan: rev.bulan || 1,
          mulai: rev.mulai || toLocalIsoString(mondayOf(new Date())),
          photoCount,
          project: rev,
          workspaceExtra: wsExtra,
          photos,
        };
      }

      // Fallback .json
      const text = await file.text();
      const parsed = JSON.parse(text);
      const ws = parsed && parsed.workspace ? parsed.workspace : parsed;
      if (!ws || typeof ws !== 'object' || !ws.revitalisasi) {
        throw new Error('Berkas backup (.json/.zip) tidak valid.');
      }
      const rev = ws.revitalisasi;
      const photoCount = Object.values(ws.photos || {}).filter((p) => p && !p.deleted && p.slotId !== 'ttd_ketua' && p.slotId !== 'ttd_pengawas').length;
      return {
        kind: 'json',
        school: rev.school || '-',
        minggu: rev.minggu || 1,
        bulan: rev.bulan || 1,
        mulai: rev.mulai || toLocalIsoString(mondayOf(new Date())),
        photoCount,
        workspace: ws,
      };
    }

    async applyInspectedBackup(preview) {
      if (!preview) return;
      await this._saveLocalSnapshot('Backup otomatis sebelum Restore');
      if (preview.kind === 'zip') {
        const base = createEmptyWorkspace(this.revitConfig);
        if (preview.workspaceExtra) {
          this.workspace = {
            ...base,
            revitalisasi: { ...base.revitalisasi, ...clone(preview.project) },
            rehabilitasi: preview.workspaceExtra.rehabilitasi ? { ...base.rehabilitasi, ...clone(preview.workspaceExtra.rehabilitasi) } : this.workspace.rehabilitasi,
            dailyDoc: preview.workspaceExtra.dailyDoc ? { ...base.dailyDoc, ...clone(preview.workspaceExtra.dailyDoc) } : this.workspace.dailyDoc,
            progress050100: preview.workspaceExtra.progress050100 ? { ...base.progress050100, ...clone(preview.workspaceExtra.progress050100) } : this.workspace.progress050100,
            extras: { ...base.extras, ...(preview.workspaceExtra.extras || {}) },
            photos: { ...this.workspace.photos, ...(preview.photos || {}) },
          };
        } else {
          this.workspace.revitalisasi = {
            ...defaultRevitalisasiProject(this.revitConfig),
            ...clone(preview.project),
            mulai: toLocalIsoString(mondayOf(preview.project.mulai || new Date())),
            days: Array.from({ length: 7 }, (_, i) => normalizeRevitDay(preview.project.days && preview.project.days[i])),
          };
          for (const [mKey, p] of Object.entries(preview.photos || {})) {
            this.workspace.photos[mKey] = p;
          }
        }
      } else {
        const base = createEmptyWorkspace(this.revitConfig);
        this.workspace = { ...base, ...clone(preview.workspace), extras: { ...base.extras, ...((preview.workspace && preview.workspace.extras) || {}) } };
      }
      this.workspace.revitalisasi.days = Array.from({ length: 7 }, (_, i) => normalizeRevitDay(this.workspace.revitalisasi.days && this.workspace.revitalisasi.days[i]));
      this.commitUndoSnapshot();
      await this.saveUserWorkspaceToIdb();
    }

    async importLocalBackupText(jsonText) {
      const parsed = JSON.parse(jsonText);
      const ws = parsed && parsed.workspace ? parsed.workspace : parsed;
      if (!ws || typeof ws !== 'object' || !ws.revitalisasi) {
        throw new Error('Berkas backup tidak valid.');
      }
      await this.applyInspectedBackup({ kind: 'json', workspace: ws });
    }

    // ---- Sesi Tunggal & Pemantauan Akun ----
    startSessionHeartbeat() {
      this.stopSessionHeartbeat();
      if (!this.currentUser) return;
      if (!this.isAdmin(this.currentUser)) {
        this._heartbeatTimer = setInterval(() => {
          this.checkActiveSessionNow().catch(() => {});
        }, 8000);
      }
      // Sinkronisasi & cek status akun berkala tiap 35 detik (+ jitter)
      const intervalMs = 35000 + Math.floor(Math.random() * 8000);
      this._bgSyncTimer = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        this.refreshCurrentUserStatus().catch(() => {});
        if (!this.isAdmin(this.currentUser) && !this.activeEditingSubmission && navigator.onLine) {
          this.flushPendingSyncQueue().catch(() => {});
        }
      }, intervalMs);
    }

    stopSessionHeartbeat() {
      if (this._heartbeatTimer) {
        clearInterval(this._heartbeatTimer);
        this._heartbeatTimer = null;
      }
      if (this._bgSyncTimer) {
        clearInterval(this._bgSyncTimer);
        this._bgSyncTimer = null;
      }
    }

    async refreshCurrentUserStatus() {
      const u = this.currentUser;
      if (!u || !navigator.onLine) return;
      try {
        // PRD G15: Heartbeat pelaksana cukup cek Firebase agar tidak membebani Apps Script tiap 35 detik
        const users = await this.fetchAllUsers({ includeSheets: false });
        const fresh = users.find((x) => x.id === u.id || x.username.toLowerCase() === u.username.toLowerCase());
        if (!fresh) return;
        if (!fresh.active) {
          await this.logout();
          const msg = `Akun @${u.username} telah dinonaktifkan oleh Superadmin.`;
          this.notifyLocal('Akun Dinonaktifkan', msg);
          this._emitAccountEvent({ type: 'deactivated', message: msg });
          for (const cb of this._listeners) cb(msg);
          return;
        }
        const roleChanged = String(fresh.role || '') !== String(u.role || '');
        const permChanged = JSON.stringify(fresh.allowedPrograms || []) !== JSON.stringify(u.allowedPrograms || []);
        if (roleChanged || permChanged || fresh.displayName !== u.displayName || (fresh.avatarDriveId && fresh.avatarDriveId !== u.avatarDriveId)) {
          this.currentUser = {
            ...this.currentUser,
            role: fresh.role,
            allowedPrograms: fresh.allowedPrograms,
            displayName: fresh.displayName,
            avatarType: fresh.avatarType,
            avatarBase64: fresh.avatarBase64,
            avatarDriveId: fresh.avatarDriveId || this.currentUser.avatarDriveId || '',
          };
          await this._saveAuthCfg();
          if (roleChanged) {
            const msg = `Peran akun Anda diperbarui menjadi ${String(fresh.role || 'user').toUpperCase()}.`;
            this.notifyLocal('Perubahan Peran Akun', msg);
            this._emitAccountEvent({ type: 'role_changed', message: msg });
          }
        }
      } catch (_) {}
    }

    notifyLocal(title, body) {
      try {
        if (typeof Notification === 'undefined') return;
        if (Notification.permission === 'granted') {
          if (navigator.serviceWorker && navigator.serviceWorker.ready) {
            navigator.serviceWorker.ready.then((reg) => {
              if (reg && reg.showNotification) reg.showNotification(title, { body, icon: './icons/icon-192.png' });
              else new Notification(title, { body, icon: './icons/icon-192.png' });
            }).catch(() => {});
          } else {
            new Notification(title, { body, icon: './icons/icon-192.png' });
          }
        }
      } catch (_) {}
    }

    async requestNotificationPermission() {
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
          await Notification.requestPermission();
        }
      } catch (_) {}
    }

    async claimActiveSession(user) {
      if (!user || this.isAdmin(user)) return true;
      this.sessionToken = `sess_${Date.now()}_${this.deviceId}_${Math.floor(Math.random() * 999999)}`;
      await this._saveAuthCfg();
      const payload = {
        sessionToken: this.sessionToken,
        deviceId: this.deviceId,
        deviceName: this.deviceName,
        userId: user.id,
        username: user.username,
        claimedAt: toLocalIsoString(new Date()),
      };
      await this._fbPut(`workspace_sessions/${sanitizeKeyPart(user.id)}`, payload);
      return true;
    }

    async checkActiveSessionNow() {
      const u = this.currentUser;
      if (!u || this.isAdmin(u)) return true;
      try {
        const remote = await this._fbGet(`workspace_sessions/${sanitizeKeyPart(u.id)}`);
        if (this.currentUser?.id !== u.id) return false;
        if (!remote || !remote.sessionToken) {
          await this.claimActiveSession(u);
          return true;
        }
        if (!this.sessionToken) {
          if (remote.deviceId && remote.deviceId === this.deviceId) {
            this.sessionToken = remote.sessionToken;
            await this._saveAuthCfg();
            return true;
          }
          await this._handleKicked(u, remote);
          return false;
        }
        if (String(remote.sessionToken) !== this.sessionToken) {
          await this._handleKicked(u, remote);
          return false;
        }
        return true;
      } catch (_) {
        return true;
      }
    }

    async _handleKicked(kickedUser, remoteSession) {
      this.stopSessionHeartbeat();
      await this.saveUserWorkspaceToIdb();
      const devLabel = String(remoteSession.deviceName || remoteSession.deviceId || 'perangkat lain').trim();
      const msg =
        `Akun @${kickedUser.username} baru saja masuk dari ${devLabel}. ` +
        `Sesi di perangkat ini otomatis terputus agar data dan foto tidak bertabrakan.\n\n` +
        `Login kembali jika ingin menyambungkan lagi akun ini ke perangkat ini.`;
      this.currentUser = null;
      this.sessionToken = '';
      this.sessionExpiresAt = '';
      this.sessionKickedMessage = msg;
      await this._saveAuthCfg();
      for (const cb of this._listeners) cb(msg);
    }

    async consumeKickedMessage() {
      const msg = this.sessionKickedMessage;
      if (msg) {
        this.sessionKickedMessage = '';
        await this._saveAuthCfg();
      }
      return msg;
    }

    // ---- Auth & Profil (Firebase + Google Sheets Fallback + Cache Offline) ----
    _normalizeUserObj(k, v) {
      return {
        id: String((v && v.id) || k || ''),
        username: String((v && v.username) || '').trim(),
        password: String((v && (v.password || v.passwordHash)) || '').trim(),
        displayName: String((v && (v.displayName || v.username)) || '').trim(),
        role: String((v && v.role) || 'user'),
        allowedPrograms: Array.isArray(v && v.allowedPrograms) ? v.allowedPrograms : ['revitalisasi', 'rehabilitasi', 'custom'],
        active: !(v && v.active === false),
        avatarType: String((v && v.avatarType) || 'male'),
        avatarBase64: String((v && v.avatarBase64) || ''),
        avatarDriveId: String((v && v.avatarDriveId) || ''),
        updatedAt: String((v && v.updatedAt) || ''),
      };
    }

    /**
     * PRD G14 + G15: Selalu gabungkan daftar akun dari Google Spreadsheet "Siteengineer" (action=listUsers)
     * DAN Firebase secara paralel sehingga Admin & Superadmin selalu menampilkan 100% pelaksana sesuai Spreadsheet,
     * dengan cache singkat 30 dtk + deduplikasi in-flight agar hemat CPU & jaringan.
     */
    async fetchAllUsers({ forceRefresh = false, includeSheets = true } = {}) {
      const now = Date.now();
      if (
        !forceRefresh
        && this._usersCache
        && (now - this._usersCache.ts) < 30000
        && (!includeSheets || this._usersCache.withSheets)
      ) {
        return this._usersCache.data;
      }

      const flightKey = includeSheets ? 'all' : 'fb';
      if (!forceRefresh && this._usersInFlight.has(flightKey)) {
        return this._usersInFlight.get(flightKey);
      }

      const task = (async () => {
        const mapByUname = new Map();
        const mergeList = (entries, sourceTag = 'fb') => {
          for (const [k, v] of entries) {
            if (!v || typeof v !== 'object') continue;
            const u = this._normalizeUserObj(k, v);
            const key = u.username.toLowerCase();
            if (!key) continue;
            const prev = mapByUname.get(key);
            if (!prev) {
              mapByUname.set(key, u);
              continue;
            }
            const preferNew = (!prev.active && u.active)
              || (prev.active === u.active && (sourceTag === 'sheets' || (u.updatedAt && prev.updatedAt && u.updatedAt >= prev.updatedAt)));
            const base = preferNew ? u : prev;
            const other = preferNew ? prev : u;
            mapByUname.set(key, {
              ...other,
              ...base,
              id: base.id || other.id,
              displayName: (base.displayName && base.displayName.toLowerCase() !== key) ? base.displayName : (other.displayName || base.displayName),
              password: base.password || other.password,
              avatarBase64: base.avatarBase64 || other.avatarBase64 || '',
              avatarDriveId: base.avatarDriveId || other.avatarDriveId || '',
              allowedPrograms: (Array.isArray(base.allowedPrograms) && base.allowedPrograms.length)
                ? base.allowedPrograms
                : (other.allowedPrograms || ['revitalisasi', 'rehabilitasi', 'custom']),
            });
          }
        };

        const tasks = [this._fbGet('users')];
        if (includeSheets) tasks.push(this._appsGet({ action: 'listUsers' }));
        const results = await Promise.allSettled(tasks);
        const fbRes = results[0];
        const shRes = includeSheets ? results[1] : null;

        if (fbRes && fbRes.status === 'fulfilled' && fbRes.value && typeof fbRes.value === 'object') {
          mergeList(Object.entries(fbRes.value), 'fb');
        }
        if (shRes && shRes.status === 'fulfilled' && shRes.value) {
          const list = Array.isArray(shRes.value.users)
            ? shRes.value.users
            : (Array.isArray(shRes.value.data) ? shRes.value.data : []);
          mergeList(list.map((u, i) => [u.id || `sh_${i}`, u]), 'sheets');
        }

        if (mapByUname.size > 0) {
          const out = Array.from(mapByUname.values());
          this._usersCache = { ts: Date.now(), withSheets: includeSheets, data: out };
          idbSet('cached_users', out).catch(() => {});
          return out;
        }
        const cached = await idbGet('cached_users', []);
        return Array.isArray(cached) ? cached : [];
      })().finally(() => {
        this._usersInFlight.delete(flightKey);
      });

      this._usersInFlight.set(flightKey, task);
      return task;
    }

    async login(username, password, { onProgress = null } = {}) {
      const uname = String(username || '').trim().toLowerCase();
      if (!uname || !password) throw new Error('Username dan kata sandi wajib diisi.');

      if (onProgress) onProgress('Memeriksa akun di Cloud...');
      const hash = await hashPassword(password);
      let found = null;

      // 1. Firebase + Sheets merged user list
      try {
        const userList = await this.fetchAllUsers();
        const matches = userList.filter((u) => u.username.toLowerCase() === uname);
        const valid = matches.filter((u) => u.password === password || u.password === hash || u.password === '');
        if (valid.length) found = valid.find((u) => u.active) || valid[0];
      } catch (_) {}

      // 2. Fallback Apps Script action=login langsung
      if (!found) {
        try {
          if (onProgress) onProgress('Mencoba verifikasi lewat Google Spreadsheet...');
          const res = await this._appsPost({ action: 'login', username: uname, password });
          if (res && res.ok && res.user) {
            found = this._normalizeUserObj(res.user.id || `sh_${Date.now()}`, res.user);
          }
        } catch (_) {}
      }

      // 3. Fallback cache lokal offline
      if (!found) {
        const cached = await idbGet('cached_users', []);
        if (Array.isArray(cached)) {
          const matches = cached.filter((u) => String(u.username || '').toLowerCase() === uname);
          const valid = matches.filter((u) => u.password === password || u.password === hash);
          if (valid.length) found = valid.find((u) => u.active) || valid[0];
        }
      }

      if (!found) throw new Error('Nama pengguna atau kata sandi salah.');
      if (!found.active) throw new Error('Akun Anda masih menunggu persetujuan (ACC) Superadmin.');

      this.currentUser = { ...found, password };
      this.lastUsername = found.username;
      this.sessionExpiresAt = new Date(Date.now() + 30 * 86400000).toISOString();
      this.sessionKickedMessage = '';
      if (onProgress) onProgress('Memuat workspace lokal...');
      await this.loadUserWorkspaceFromIdb(this.currentUser);
      this.pendingSyncQueue = await idbGet(this._queueIdbKey(this.currentUser), []);
      this.localSnapshots = await idbGet(this._snapIdbKey(this.currentUser), []);

      if (onProgress) onProgress('Mendaftarkan sesi aktif perangkat...');
      try { await this.claimActiveSession(this.currentUser); } catch (_) {}
      await this._saveAuthCfg();

      if (!this.isAdmin(this.currentUser)) {
        if (onProgress) onProgress('Menarik data & foto HD dari Cloud...');
        try { await this.syncFromCloud({ downloadMissingDrive: false }); } catch (_) {}
      }
      this.startSessionHeartbeat();
      return this.currentUser;
    }

    async register({ displayName, username, password, confirmPassword = null }) {
      const uname = String(username || '').trim();
      const dname = String(displayName || '').trim();
      if (!dname) throw new Error('Nama lengkap wajib diisi.');
      if (!uname) throw new Error('Username wajib diisi.');
      if (/\s/.test(uname)) throw new Error('Username tidak boleh mengandung spasi.');
      if (!password || String(password).length < 3) throw new Error('Kata sandi minimal 3 karakter.');
      if (confirmPassword !== null && password !== confirmPassword) {
        throw new Error('Konfirmasi kata sandi tidak cocok.');
      }

      try {
        const existing = await this.fetchAllUsers();
        if (existing.some((u) => u.username.toLowerCase() === uname.toLowerCase())) {
          throw new Error(`Username "@${uname}" sudah terdaftar. Gunakan username lain.`);
        }
      } catch (e) {
        if (e && /sudah terdaftar/i.test(String(e.message || ''))) throw e;
      }

      const newUser = {
        id: `usr-${Date.now()}`,
        username: uname,
        password,
        passwordHash: await hashPassword(password),
        displayName: dname,
        role: 'user',
        allowedPrograms: ['revitalisasi', 'rehabilitasi', 'custom'],
        active: false,
        avatarType: 'male',
        avatarBase64: '',
        updatedAt: toLocalIsoString(new Date()),
      };
      await this._fbPut(`users/${newUser.id}`, newUser);
      this._appsPost({ action: 'registerUser', user: newUser }).catch(() => {});
      return newUser;
    }

    async resetPassword({ username, newPassword, confirmPassword = null }) {
      const uname = String(username || '').trim();
      if (!uname) throw new Error('Username wajib diisi.');
      if (!newPassword || String(newPassword).length < 3) throw new Error('Kata sandi baru minimal 3 karakter.');
      if (confirmPassword !== null && newPassword !== confirmPassword) {
        throw new Error('Konfirmasi kata sandi tidak cocok.');
      }

      const users = await this.fetchAllUsers();
      const target = users.find((u) => u.username.toLowerCase() === uname.toLowerCase());
      if (!target) throw new Error(`Akun "@${uname}" tidak ditemukan.`);

      const updated = {
        ...target,
        password: newPassword,
        passwordHash: await hashPassword(newPassword),
        updatedAt: toLocalIsoString(),
      };
      await this._fbPut(`users/${updated.id}`, updated);
      await this._appsPost({
        action: 'resetPassword',
        username: target.username,
        newPassword,
        passwordHash: updated.passwordHash,
      }).catch(() => {});
      const cached = await idbGet('cached_users', []);
      if (Array.isArray(cached)) {
        const idx = cached.findIndex((x) => x.id === updated.id || String(x.username || '').toLowerCase() === uname.toLowerCase());
        if (idx >= 0) cached[idx] = updated; else cached.push(updated);
        idbSet('cached_users', cached).catch(() => {});
      }
      return updated;
    }

    async upsertUserCloud(user) {
      const payload = {
        id: user.id || `usr-${Date.now()}`,
        username: String(user.username || '').trim(),
        password: String(user.password || ''),
        passwordHash: await hashPassword(String(user.password || '')),
        displayName: String(user.displayName || user.username || '').trim(),
        role: String(user.role || 'user'),
        allowedPrograms: Array.isArray(user.allowedPrograms) ? user.allowedPrograms : ['revitalisasi', 'rehabilitasi', 'custom'],
        active: user.active !== false,
        avatarType: String(user.avatarType || 'male'),
        avatarBase64: String(user.avatarBase64 || ''),
        avatarDriveId: String(user.avatarDriveId || ''),
        updatedAt: toLocalIsoString(),
      };
      await this._fbPut(`users/${payload.id}`, payload);
      this._usersCache = null;
      this._appsPost({ action: 'upsertUser', user: payload }).catch(() => {});
      return payload;
    }

    async deleteUserCloud(userId, targetUsername = '') {
      const low = String(targetUsername || '').trim().toLowerCase();
      if (low === 'admin' || low === 'superadmin') {
        throw new Error('Akun bawaan admin/superadmin tidak boleh dihapus.');
      }
      await this._fbDelete(`users/${userId}`);
      this._usersCache = null;
      this._appsPost({ action: 'deleteUser', userId }).catch(() => {});
    }

    /** PRD G8 + G17: Simpan & unggah foto profil HD 95% (hingga 1440x1440) ke 3 lapis: RAM/IndexedDB + Firebase RTDB user_avatars_hd + Google Drive */
    async saveUserAvatarHd(user, hdDataUrl) {
      if (!user || !hdDataUrl || !hdDataUrl.startsWith('data:image/')) return '';
      const uid = sanitizeKeyPart(user.id || user.username || 'user');
      this._setBoundedCache(this._avatarHdMemCache, uid, hdDataUrl, 20);
      await idbSet(`avatar_hd_${uid}`, hdDataUrl).catch(() => {});
      const b64 = hdDataUrl.split(',')[1] || '';
      if (!b64 || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        return user.avatarDriveId || '';
      }
      // Lapis 2: Firebase RTDB user_avatars_hd/{uid} (instan <150ms lintas perangkat & bebas batas 9 kolom Google Sheets)
      const fbTask = this._fbPut(`user_avatars_hd/${uid}`, {
        userId: user.id || uid,
        username: user.username || '',
        dataUrl: hdDataUrl,
        updatedAt: toLocalIsoString(),
      }).catch(() => false);
      // Lapis 3: Arsip permanen Google Drive Avatars/avatar_<username>.jpg
      const drvTask = this.uploadDocumentToDrive({
        fileName: `avatar_${sanitizeKeyPart(user.username || uid)}.jpg`,
        base64: b64,
        mimeType: 'image/jpeg',
        dayFolder: 'Avatars',
        clientUuid: `av_${uid}_${Date.now()}`,
        asPhoto: true,
      }).catch(() => null);
      const [, up] = await Promise.all([fbTask, drvTask]);
      if (up && up.fileId) {
        this._setBoundedCache(this._driveCache, up.fileId, hdDataUrl, 40);
        return String(up.fileId);
      }
      return user.avatarDriveId || '';
    }

    async ensureUserAvatarHd(user, { allowEnhanceLegacy = true } = {}) {
      if (!user) return '';
      const uid = sanitizeKeyPart(user.id || user.username || 'user');
      if (this._avatarHdMemCache && this._avatarHdMemCache.has(uid)) {
        const hit = this._avatarHdMemCache.get(uid);
        if (hit && hit.length > 40000) return hit;
      }
      const cached = await idbGet(`avatar_hd_${uid}`, '');
      if (cached && typeof cached === 'string' && cached.startsWith('data:image/') && cached.length > 40000) {
        this._setBoundedCache(this._avatarHdMemCache, uid, cached, 20);
        return cached;
      }
      const online = typeof navigator === 'undefined' || navigator.onLine !== false;
      // 1. Cek Firebase RTDB user_avatars_hd/{uid} terlebih dahulu (paling cepat & selalu tersedia lintas perangkat)
      if (online) {
        try {
          const fbAv = await this._fbGet(`user_avatars_hd/${uid}`).catch(() => null);
          const fbUrl = fbAv && typeof fbAv === 'object' ? String(fbAv.dataUrl || '') : '';
          if (fbUrl && fbUrl.startsWith('data:image/') && fbUrl.length > 40000) {
            this._setBoundedCache(this._avatarHdMemCache, uid, fbUrl, 20);
            await idbSet(`avatar_hd_${uid}`, fbUrl).catch(() => {});
            return fbUrl;
          }
        } catch (_) {}
      }
      // 2. Cek Google Drive avatarDriveId
      if (user.avatarDriveId && online) {
        try {
          const dl = await this.downloadPhotoFromDrive(user.avatarDriveId);
          if (dl && dl.startsWith('data:image/')) {
            this._setBoundedCache(this._avatarHdMemCache, uid, dl, 20);
            await idbSet(`avatar_hd_${uid}`, dl).catch(() => {});
            return dl;
          }
        } catch (_) {}
      }
      // 3. PRD G17: Foto profil lama dari APK Android (<=36KB) -> pertajam & upscale ke 960x960 kualitas 95%
      if (user.avatarType === 'custom' && user.avatarBase64) {
        const rawUrl = `data:image/jpeg;base64,${user.avatarBase64}`;
        if (allowEnhanceLegacy && global.SitePhoto && typeof global.SitePhoto.enhanceLegacyPhotoToHd === 'function') {
          try {
            const enhKey = `enh_${uid}_${user.avatarBase64.length}`;
            if (this._avatarHdMemCache && this._avatarHdMemCache.has(enhKey)) {
              return this._avatarHdMemCache.get(enhKey);
            }
            const enhanced = await global.SitePhoto.enhanceLegacyPhotoToHd(rawUrl, {
              minLongSide: 960,
              maxLongSide: 1080,
              quality: 0.95,
              sharpenAmount: 0.45,
            });
            if (enhanced && enhanced.startsWith('data:image/')) {
              this._setBoundedCache(this._avatarHdMemCache, enhKey, enhanced, 20);
              return enhanced;
            }
          } catch (_) {}
        }
        return rawUrl;
      }
      return '';
    }

    async updateOwnProfile({ displayName, avatarType, avatarBase64, avatarHdDataUrl = '' }) {
      if (!this.currentUser) return;
      if (displayName !== undefined) this.currentUser.displayName = displayName;
      if (avatarType !== undefined) this.currentUser.avatarType = avatarType;
      if (avatarBase64 !== undefined) this.currentUser.avatarBase64 = avatarBase64;
      if (avatarType === 'custom' && avatarHdDataUrl) {
        const drvId = await this.saveUserAvatarHd(this.currentUser, avatarHdDataUrl);
        if (drvId) this.currentUser.avatarDriveId = drvId;
      } else if (avatarType && avatarType !== 'custom') {
        this.currentUser.avatarDriveId = '';
      }
      await this._saveAuthCfg();
      await this.upsertUserCloud(this.currentUser);
    }

    async logout() {
      const u = this.currentUser;
      const tok = this.sessionToken;
      this.stopSessionHeartbeat();
      if (this.activeEditingSubmission) this.exitAdminReviewMode();
      await this.saveUserWorkspaceToIdb();
      if (u && !this.isAdmin(u) && tok) {
        try {
          const remote = await this._fbGet(`workspace_sessions/${sanitizeKeyPart(u.id)}`);
          if (remote && remote.sessionToken === tok) {
            await this._fbDelete(`workspace_sessions/${sanitizeKeyPart(u.id)}`);
          }
        } catch (_) {}
      }
      this.currentUser = null;
      this.sessionToken = '';
      this.sessionExpiresAt = '';
      this.sessionKickedMessage = '';
      await this._saveAuthCfg();
    }

    // ---- Mode Periksa Admin (Buka & Periksa Kiriman User) ----
    async beginAdminReviewMode(sub, { onProgress = null } = {}) {
      if (!sub || !sub.payloadJson) throw new Error('Data kiriman tidak valid.');
      if (!this.activeEditingSubmission) {
        this._stashedAdminWorkspace = clone(this.workspace);
      }
      this.activeEditingSubmission = clone(sub);
      await this.restoreSubmissionToLocal(sub, { downloadDriveHd: true, onProgress, skipIdbSave: true });
      this.initHistoryBaseline();
      return this.activeEditingSubmission;
    }

    exitAdminReviewMode() {
      this.activeEditingSubmission = null;
      if (this._stashedAdminWorkspace) {
        this.workspace = this._stashedAdminWorkspace;
        this._stashedAdminWorkspace = null;
        this.initHistoryBaseline();
      }
    }

    // ---- Cloud Workspace Sync & Multi-Device Restore ----
    async downloadPhotoFromDrive(fileId, { bypassCache = false } = {}) {
      if (!fileId) return '';
      if (!bypassCache && this._driveCache.has(fileId)) {
        const hit = this._driveCache.get(fileId);
        // Segarkan urutan LRU
        this._driveCache.delete(fileId);
        this._driveCache.set(fileId, hit);
        return hit;
      }
      const dl = await this._appsGet({ action: 'downloadPhoto', fileId });
      if (dl && dl.ok && dl.base64) {
        const mime = dl.mimeType || 'image/jpeg';
        const dataUrl = `data:${mime};base64,${dl.base64}`;
        this._setBoundedCache(this._driveCache, fileId, dataUrl, 40);
        return dataUrl;
      }
      return '';
    }

    async uploadDocumentToDrive({ fileName, base64, mimeType, dayFolder, clientUuid, asPhoto = false }) {
      if (!base64) return null;
      const isDoc = !asPhoto && !String(mimeType || '').toLowerCase().startsWith('image/');
      const action = isDoc ? 'uploadReportFile' : 'uploadPhoto';
      const res = await this._appsPost({
        action,
        filename: fileName,
        base64,
        mimeType,
        dayFolder,
        clientUuid,
      });
      if (!res || !res.ok || !res.fileId) {
        throw new Error((res && res.error) || 'Gagal mengunggah dokumen ke Drive');
      }
      const fileUrl = res.fileUrl || `https://drive.google.com/file/d/${res.fileId}/view`;
      const downloadUrl = `https://drive.google.com/uc?export=download&id=${res.fileId}`;
      return { fileId: res.fileId, fileUrl, downloadUrl, folderUrl: res.folderUrl || '' };
    }

    async repairSubmissionPhotos(sub, { onProgress = null } = {}) {
      if (!sub || !sub.id) return { ok: false, message: 'Kiriman tidak valid.' };
      try {
        if (onProgress) onProgress('Mengambil data kiriman terbaru dari Cloud...');
        const fresh = await this._fbGet(`submissions/${sanitizeKeyPart(sub.id)}`).catch(() => null);
        const target = (fresh && typeof fresh === 'object') ? { ...sub, ...fresh, id: sub.id } : sub;
        const driveMap = (target.photoDriveMap && typeof target.photoDriveMap === 'object') ? target.photoDriveMap : {};
        const entries = Object.entries(driveMap).filter(([k, fid]) => fid && !isSidecarPhotoKey(k));
        if (!entries.length) {
          return { ok: false, message: 'Tidak ada foto Google Drive yang terdaftar pada kiriman ini.' };
        }
        let okCount = 0;
        const scope = target.programType === 'dok_harian'
          ? 'daily_doc'
          : target.programType === '0_50_100'
            ? 'p050100'
            : target.programType === 'rehabilitasi'
              ? 'rehab'
              : (target.programType === 'custom' && target.payloadJson && target.payloadJson.id ? `custom/${target.payloadJson.id}` : 'revit');

        for (let i = 0; i < entries.length; i++) {
          const [k, fid] = entries[i];
          if (onProgress) onProgress(`Memuat ulang foto asli ${i + 1}/${entries.length} dari Drive...`);
          this._driveCache.delete(fid);
          try {
            const hd = await this.downloadPhotoFromDrive(fid, { bypassCache: true });
            if (hd) {
              const slotId = k.replace(/\.(jpe?g|png)$/i, '');
              const fileName = `${slotId}.jpg`;
              const mKey = photoManifestKey(scope, fileName);
              const thumb = global.SitePhoto && global.SitePhoto.encodeThumbnailFromDataUrl
                ? await global.SitePhoto.encodeThumbnailFromDataUrl(hd)
                : '';
              this.workspace.photos[mKey] = {
                ...(this.workspace.photos[mKey] || {}),
                scope,
                fileName,
                slotId,
                hdDataUrl: hd,
                thumbBase64: thumb || (this.workspace.photos[mKey] && this.workspace.photos[mKey].thumbBase64) || '',
                driveId: String(fid),
                deleted: false,
                updatedAt: toLocalIsoString(),
              };
              okCount++;
            }
          } catch (_) {}
        }
        return {
          ok: okCount > 0,
          count: okCount,
          total: entries.length,
          message: okCount > 0
            ? `Berhasil memuat ulang ${okCount}/${entries.length} foto HD asli dari Google Drive.`
            : 'Gagal memuat ulang foto dari Google Drive.',
        };
      } catch (e) {
        return { ok: false, message: `Gagal memperbaiki foto: ${e.message || e}` };
      }
    }

    async organizeDriveFolders() {
      const res = await this._appsPost({ action: 'organizeDriveFolders' });
      if (!res || !res.ok) throw new Error((res && res.error) || 'Gagal merapikan folder Drive.');
      return res;
    }

    async formatSpreadsheet() {
      const res = await this._appsPost({ action: 'formatSpreadsheet' });
      if (!res || !res.ok) throw new Error((res && res.error) || 'Gagal merapikan tabel Spreadsheet.');
      return res;
    }

    _applyWorkspacePayload(ws) {
      if (!ws || typeof ws !== 'object') return 0;
      if (ws.revitalisasi && typeof ws.revitalisasi === 'object') {
        const rev = ws.revitalisasi;
        this.workspace.revitalisasi = {
          ...defaultRevitalisasiProject(this.revitConfig),
          ...rev,
          mulai: toLocalIsoString(mondayOf(rev.mulai || new Date())),
          days: Array.from({ length: 7 }, (_, i) => normalizeRevitDay(Array.isArray(rev.days) ? rev.days[i] : null)),
          rooms: Array.isArray(rev.rooms) && rev.rooms.length > 0 ? rev.rooms : defaultRooms(),
          photoMeta: rev.photoMeta || {},
        };
      }
      if (ws.rehabilitasi && typeof ws.rehabilitasi === 'object') {
        const reh = ws.rehabilitasi;
        const defReh = defaultRehabProject();
        this.workspace.rehabilitasi = {
          ...defReh,
          ...reh,
          mulai: toLocalIsoString(mondayOf(reh.mulai || new Date())),
          days: Array.from({ length: 7 }, (_, i) => ({
            ...defaultRehabDay(),
            ...(Array.isArray(reh.days) && reh.days[i] ? reh.days[i] : {}),
          })),
          photoMeta: reh.photoMeta || {},
        };
      }
      if (ws.dailyDoc && typeof ws.dailyDoc === 'object') {
        const dd = ws.dailyDoc;
        this.workspace.dailyDoc = {
          ...defaultDailyDocProject(),
          ...dd,
          tanggal: dateKeyLocal(dd.tanggal || ws.updatedAt || new Date()),
          pages: Array.isArray(dd.pages) && dd.pages.length > 0 ? dd.pages : [defaultDailyDocPage(1)],
          photoMeta: dd.photoMeta || {},
        };
      }
      if (ws.progress050100 && typeof ws.progress050100 === 'object') {
        const p0 = ws.progress050100;
        this.workspace.progress050100 = {
          ...defaultP050100Project(),
          ...p0,
          tanggal: dateKeyLocal(p0.tanggal || ws.updatedAt || new Date()),
          colHeaders: Array.isArray(p0.colHeaders) && p0.colHeaders.length === 3 ? p0.colHeaders : ['DOKUMENTASI 0%', 'DOKUMENTASI 50%', 'DOKUMENTASI 100%'],
          pages: Array.isArray(p0.pages) && p0.pages.length > 0 ? p0.pages : [defaultP050Page(1)],
          photoMeta: p0.photoMeta || {},
        };
      }

      this.workspace.extras = {
        customPrograms: Array.isArray(ws.customPrograms) ? ws.customPrograms : (this.workspace.extras.customPrograms || []),
        customRoomTemplates: Array.isArray(ws.customRoomTemplates) ? ws.customRoomTemplates : (this.workspace.extras.customRoomTemplates || []),
        archivedWeeksRevit: { ...(this.workspace.extras.archivedWeeksRevit || {}), ...(ws.archivedWeeksRevit || {}) },
        archivedWeeksRehab: { ...(this.workspace.extras.archivedWeeksRehab || {}), ...(ws.archivedWeeksRehab || {}) },
        archivedDatesDailyDoc: { ...(this.workspace.extras.archivedDatesDailyDoc || {}), ...(ws.archivedDatesDailyDoc || {}) },
        archivedDates050100: { ...(this.workspace.extras.archivedDates050100 || {}), ...(ws.archivedDates050100 || {}) },
      };

      const manifest = (ws.workspacePhotos && typeof ws.workspacePhotos === 'object') ? ws.workspacePhotos : {};
      const thumbs = (ws.photoThumbnails && typeof ws.photoThumbnails === 'object') ? ws.photoThumbnails : {};

      let count = 0;
      for (const [mKey, val] of Object.entries(manifest)) {
        if (!val || typeof val !== 'object') continue;
        const sep = mKey.indexOf('::');
        if (sep <= 0) continue;
        const scope = mKey.slice(0, sep);
        const fileName = mKey.slice(sep + 2);
        if (isSidecarPhotoKey(fileName)) continue;
        const slotId = fileName.replace(/\.(jpe?g|png)$/i, '');
        if (val.deleted === true) {
          delete this.workspace.photos[mKey];
          continue;
        }
        const prev = this.workspace.photos[mKey] || {};
        const fpChanged = Boolean(val.fp && prev.fp && val.fp !== prev.fp && val.driveId);
        this.workspace.photos[mKey] = {
          ...prev,
          scope,
          fileName,
          slotId,
          hdDataUrl: fpChanged ? '' : (prev.hdDataUrl || ''),
          fp: val.fp || prev.fp || '',
          driveId: val.driveId || prev.driveId || '',
          ...(val.hasGps || prev.hasGps ? { hasGps: true, lat: val.lat ?? prev.lat, lng: val.lng ?? prev.lng } : {}),
          updatedAt: val.updatedAt || prev.updatedAt || toLocalIsoString(),
          deleted: false,
        };
      }

      for (const [tKey, b64] of Object.entries(thumbs)) {
        if (!b64 || typeof b64 !== 'string' || isSidecarPhotoKey(tKey)) continue;
        const { scope, slotId } = resolveThumbScope(tKey);
        const fileName = `${slotId}.jpg`;
        const mKey = photoManifestKey(scope, fileName);
        if (manifest[mKey] && manifest[mKey].deleted === true) continue;
        const prev = this.workspace.photos[mKey] || {};
        this.workspace.photos[mKey] = {
          ...prev,
          scope,
          fileName,
          slotId,
          thumbBase64: b64,
          deleted: false,
        };
        count++;
      }
      return count;
    }

    async syncFromCloud({ downloadMissingDrive = false, forceOverwrite = false, onProgress = null } = {}) {
      const u = this.currentUser;
      if (!u || this.activeEditingSubmission) return 0;
      const ws = await this._fbGet(`workspaces/${sanitizeKeyPart(u.id)}`).catch(() => null);
      if (!ws || typeof ws !== 'object') return 0;

      // Proteksi konflik: jangan timpa edit lokal yang lebih baru atau hapus foto lokal jika cloud kosong
      const localPhotos = Object.values(this.workspace.photos || {}).filter((p) => p && !p.deleted && p.slotId !== 'ttd_ketua' && p.slotId !== 'ttd_pengawas').length;
      const cloudPhotos = Object.values(ws.workspacePhotos || {}).filter((p) => p && !p.deleted).length + Object.keys(ws.photoThumbnails || {}).length;
      const localEditMs = this.workspace.lastLocalEditAt ? Date.parse(this.workspace.lastLocalEditAt) : 0;
      const cloudEditMs = ws.updatedAt ? Date.parse(ws.updatedAt) : 0;

      if (!forceOverwrite && localPhotos > 0 && cloudPhotos === 0 && ws.updatedByDeviceId !== this.deviceId) {
        this.lastCloudSyncNotice = 'Sinkronisasi otomatis ditahan karena Cloud belum berisi foto sementara perangkat ini memiliki foto lokal.';
        return 0;
      }
      if (!forceOverwrite && localEditMs > 0 && cloudEditMs > 0 && localEditMs > cloudEditMs + 2000 && ws.updatedByDeviceId === this.deviceId) {
        return 0;
      }

      await this._saveLocalSnapshot('Backup otomatis (.pre_sync)');
      let photoUpdatedCount = this._applyWorkspacePayload(ws);
      if (downloadMissingDrive) {
        const hydrated = await this.hydrateMissingHdPhotos({ onProgress });
        photoUpdatedCount += hydrated;
      }

      this.workspace.lastSyncedAt = ws.updatedAt || toLocalIsoString();
      this.lastCloudSyncNotice = `Tersinkronisasi dari Cloud (${ws.updatedByDeviceName || 'perangkat lain'}) • ${photoUpdatedCount} foto diperbarui.`;
      await this.saveUserWorkspaceToIdb();
      this.initHistoryBaseline();
      return photoUpdatedCount;
    }

    /**
     * PRD G1 + G9 + G16: Lengkapi `driveId` yang hilang dari SELURUH sumber Cloud milik akun ini:
     * 1. `workspace_devices/{uid}` (backup HP Android/iPhone lama),
     * 2. `submissions` di Firebase & Google Sheets (`action: 'listSubmissions'`),
     * lalu unduh file HD asli 100% dari Google Drive; jika foto lama benar-benar tanpa `driveId`
     * di seluruh Cloud, pertajam otomatis ke HD >=1280px (92% kualitas) via `enhanceLegacyPhotoToHd`.
     */
    async _recoverMissingDriveIdsFromSubmissions() {
      const u = this.currentUser;
      if (!u) return 0;
      const orphanEntries = Object.entries(this.workspace.photos || {})
        .filter(([, p]) => p && !p.deleted && (!p.hdDataUrl || p.hdDataUrl.length < 30000 || p.legacyEnhanced) && !p.driveId && p.thumbBase64);
      if (!orphanEntries.length) return 0;

      try {
        const now = Date.now();
        let slotToDrive = null;
        if (this._subDriveLookupCache && this._subDriveLookupCache.userId === u.id && (now - this._subDriveLookupCache.ts) < 60000) {
          slotToDrive = this._subDriveLookupCache.map;
        } else {
          const [subs, devBackups] = await Promise.all([
            this.fetchSubmissions({ onlyUserId: u.id, onlyUsername: u.username, includeSheets: true }).catch(() => []),
            this._fbGet(`workspace_devices/${sanitizeKeyPart(u.id)}`).catch(() => null),
          ]);
          slotToDrive = new Map();
          const registerKey = (rawKey, fid) => {
            if (!fid || isSidecarPhotoKey(rawKey)) return;
            const norm = String(rawKey).trim();
            if (norm.includes('::')) {
              const lcFull = norm.toLowerCase();
              if (!slotToDrive.has(lcFull)) slotToDrive.set(lcFull, String(fid));
              const afterSep = norm.slice(norm.indexOf('::') + 2).split('/').pop().replace(/\.(jpe?g|png)$/i, '').toLowerCase();
              if (afterSep && !slotToDrive.has(afterSep)) slotToDrive.set(afterSep, String(fid));
            } else {
              const baseName = norm.split('/').pop().replace(/\.(jpe?g|png)$/i, '').toLowerCase();
              if (baseName && !slotToDrive.has(baseName)) slotToDrive.set(baseName, String(fid));
            }
          };
          // 1. Cek backup perangkat Android/HP lain di workspace_devices/{uid}
          if (devBackups && typeof devBackups === 'object') {
            for (const devWs of Object.values(devBackups)) {
              const wp = devWs && devWs.workspacePhotos;
              if (!wp || typeof wp !== 'object') continue;
              for (const [mk, mv] of Object.entries(wp)) {
                if (mv && !mv.deleted && mv.driveId) registerKey(mk, mv.driveId);
              }
            }
          }
          // 2. Cek seluruh kiriman laporan (Firebase + Spreadsheet listSubmissions)
          for (const s of (subs || [])) {
            const dMap = (s && s.photoDriveMap && typeof s.photoDriveMap === 'object') ? s.photoDriveMap : {};
            for (const [k, fid] of Object.entries(dMap)) {
              registerKey(k, fid);
            }
          }
          this._subDriveLookupCache = { userId: u.id, ts: now, map: slotToDrive };
        }
        let recovered = 0;
        for (const [mKey, p] of orphanEntries) {
          const lcKey = String(mKey || '').toLowerCase();
          const sid = String(p.slotId || p.fileName || '').split('/').pop().replace(/\.(jpe?g|png)$/i, '').toLowerCase();
          const fid = slotToDrive.get(lcKey) || slotToDrive.get(sid);
          if (fid) {
            p.driveId = fid;
            this.workspace.photos[mKey] = p;
            recovered++;
          }
        }
        return recovered;
      } catch (_) {
        return 0;
      }
    }

    async ensurePhotoHd(scope, slotId, { skipIdbSave = false } = {}) {
      const mKey = photoManifestKey(scope, `${slotId}.jpg`);
      const entry = (this.workspace && this.workspace.photos)
        ? (this.workspace.photos[mKey] || this.workspace.photos[photoManifestKey(scope, `${slotId}.png`)])
        : null;
      if (!entry || entry.deleted) return '';
      if (entry.hdDataUrl && entry.hdDataUrl.length >= 30000 && !entry.legacyEnhanced) return entry.hdDataUrl;
      if (!entry.driveId) {
        await this._recoverMissingDriveIdsFromSubmissions();
      }
      if (!this._hdInFlight) this._hdInFlight = new Map();
      if (this._hdInFlight.has(mKey)) return this._hdInFlight.get(mKey);
      const task = (async () => {
        // Jalur 1: Unduh file HD asli 100% dari Google Drive bila driveId tersedia
        if (entry.driveId && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
          try {
            const dataUrl = await this.downloadPhotoFromDrive(entry.driveId);
            if (dataUrl) {
              entry.hdDataUrl = dataUrl;
              entry.legacyEnhanced = false;
              if (global.SitePhoto && global.SitePhoto.encodeThumbnailFromDataUrl) {
                try { entry.thumbBase64 = await global.SitePhoto.encodeThumbnailFromDataUrl(dataUrl); } catch (_) {}
              }
              this.workspace.photos[mKey] = entry;
              if (!skipIdbSave) await this.saveUserWorkspaceToIdb().catch(() => {});
              return dataUrl;
            }
          } catch (_) {}
        }
        // Jalur 2 (PRD G16): Bila foto lama APK benar-benar tidak punya file Drive (hanya thumbnail kecil),
        // pertajam otomatis ke HD >=1280px (92% kualitas) agar langsung jelas dibaca tanpa buram!
        if (entry.hdDataUrl && entry.hdDataUrl.length >= 30000) return entry.hdDataUrl;
        if (entry.thumbBase64 && global.SitePhoto && typeof global.SitePhoto.enhanceLegacyPhotoToHd === 'function') {
          try {
            const rawThumb = `data:image/jpeg;base64,${entry.thumbBase64}`;
            const enhanced = await global.SitePhoto.enhanceLegacyPhotoToHd(rawThumb, {
              minLongSide: 1280,
              maxLongSide: 1440,
              quality: 0.92,
              sharpenAmount: 0.42,
            });
            if (enhanced && enhanced.startsWith('data:image/')) {
              entry.hdDataUrl = enhanced;
              entry.legacyEnhanced = true;
              this.workspace.photos[mKey] = entry;
              if (!skipIdbSave) await this.saveUserWorkspaceToIdb().catch(() => {});
              return enhanced;
            }
          } catch (_) {}
        }
        return entry.hdDataUrl || (entry.thumbBase64 ? `data:image/jpeg;base64,${entry.thumbBase64}` : '');
      })().finally(() => {
        if (this._hdInFlight) this._hdInFlight.delete(mKey);
      });
      this._hdInFlight.set(mKey, task);
      return task;
    }

    async hydrateMissingHdPhotos({ scope = null, slotIds = null, maxItems = 0, onProgress = null, onPhotoHydrated = null, concurrency = 2 } = {}) {
      if (!this.currentUser || !this.workspace || !this.workspace.photos) return 0;

      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        await this._recoverMissingDriveIdsFromSubmissions();
      }
      const slotSet = Array.isArray(slotIds) && slotIds.length ? new Set(slotIds.map((s) => String(s))) : null;
      let missing = Object.entries(this.workspace.photos).filter(([, p]) => {
        if (!p || p.deleted) return false;
        const hasTrueHd = Boolean(p.hdDataUrl && p.hdDataUrl.length >= 30000 && !p.legacyEnhanced);
        if (hasTrueHd) return false;
        // Jika sudah legacyEnhanced namun kini punya driveId -> tetap upgrade ke asli Drive!
        if (p.legacyEnhanced && !p.driveId) return false;
        if (!p.driveId && !p.thumbBase64) return false;
        if (scope && p.scope !== scope) return false;
        if (slotSet && !slotSet.has(String(p.slotId || ''))) return false;
        return true;
      });
      if (maxItems > 0 && missing.length > maxItems) {
        missing = missing.slice(0, maxItems);
      }
      if (!missing.length) return 0;

      this.cloudSyncProgress = { active: true, done: 0, total: missing.length, message: `Memuat foto HD (0/${missing.length})...` };
      if (onProgress) onProgress(this.cloudSyncProgress);
      let done = 0;
      let updated = 0;
      let ptr = 0;
      const workers = Math.max(1, Math.min(3, concurrency));

      const runWorker = async () => {
        while (ptr < missing.length) {
          const [mKey, p] = missing[ptr++];
          try {
            const hd = await this.ensurePhotoHd(p.scope, p.slotId, { skipIdbSave: true });
            if (hd && hd.length >= 30000) {
              updated++;
              if (onPhotoHydrated) onPhotoHydrated(mKey, this.workspace.photos[mKey] || p);
            }
          } catch (_) {}
          done++;
          this.cloudSyncProgress = { active: done < missing.length, done, total: missing.length, message: `Memuat foto HD (${done}/${missing.length})...` };
          if (onProgress) onProgress(this.cloudSyncProgress);
        }
      };

      await Promise.all(Array.from({ length: workers }, () => runWorker()));
      this.cloudSyncProgress = { active: false, done: missing.length, total: missing.length, message: '' };
      if (updated > 0) await this.saveUserWorkspaceToIdb().catch(() => {});
      return updated;
    }

    async fetchDeviceBackups(userId = this.currentUser?.id) {
      if (!userId) return [];
      const raw = await this._fbGet(`workspace_devices/${sanitizeKeyPart(userId)}`).catch(() => null);
      if (!raw || typeof raw !== 'object') return [];
      const out = [];
      for (const [devKey, v] of Object.entries(raw)) {
        if (!v || typeof v !== 'object') continue;
        const devId = String(v.updatedByDeviceId || devKey);
        const devName = String(v.updatedByDeviceName || devId);
        const wp = v.workspacePhotos && typeof v.workspacePhotos === 'object' ? Object.values(v.workspacePhotos).filter((x) => x && !x.deleted).length : 0;
        const th = v.photoThumbnails && typeof v.photoThumbnails === 'object' ? Object.keys(v.photoThumbnails).length : 0;
        const metaCount = Object.keys((v.revitalisasi && v.revitalisasi.photoMeta) || {}).length +
          Object.keys((v.rehabilitasi && v.rehabilitasi.photoMeta) || {}).length +
          Object.keys((v.dailyDoc && v.dailyDoc.photoMeta) || {}).length +
          Object.keys((v.progress050100 && v.progress050100.photoMeta) || {}).length;
        out.push({
          deviceId: devId,
          deviceName: devName,
          isCurrentDevice: devId === this.deviceId,
          updatedAt: String(v.updatedAt || ''),
          school: String((v.revitalisasi && v.revitalisasi.school) || (v.rehabilitasi && v.rehabilitasi.namaPekerjaan) || '-'),
          photoCount: Math.max(wp, th),
          metaPhotoCount: metaCount,
          rawWorkspace: v,
        });
      }
      out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return out;
    }

    async restoreDeviceBackup(rawWorkspace) {
      await this._saveLocalSnapshot('Backup sebelum pulihkan perangkat');
      const count = this._applyWorkspacePayload(rawWorkspace);
      this.commitUndoSnapshot();
      await this.saveUserWorkspaceToIdb();
      return count;
    }

    async fetchSubmissions({ onlyUserId = null, onlyUsername = null, includeSheets = true } = {}) {
      const [rawSubs, rawDel, shSubs] = await Promise.all([
        this._fbGet('submissions').catch(() => null),
        this._fbGet('deleted_submissions').catch(() => null),
        // PRD G16: Aksi Apps Script resmi adalah 'listSubmissions' (bukan 'getSubmissions'!)
        includeSheets ? this._appsGet({ action: 'listSubmissions' }).catch(() => null) : Promise.resolve(null),
      ]);
      const delMap = (rawDel && typeof rawDel === 'object') ? rawDel : {};
      const byId = new Map();

      const consider = (v, fallbackId) => {
        if (!v || typeof v !== 'object') return;
        const id = String(v.id || fallbackId || '');
        if (!id) return;
        const delRec = delMap[id];
        if (delRec) {
          const delAt = typeof delRec === 'object' ? String(delRec.deletedAt || '') : String(delRec || '');
          const updAt = String(v.updatedAt || '');
          // Hormati timestamp: laporan yang dikirim ulang lebih baru dari deletedAt tetap tampil!
          if (!updAt || !delAt || updAt <= delAt) return;
        }
        if (onlyUserId || onlyUsername) {
          const matchId = onlyUserId && String(v.userId || '') === String(onlyUserId);
          const matchUn = onlyUsername && String(v.username || '').toLowerCase() === String(onlyUsername).toLowerCase();
          if (!matchId && !matchUn) return;
        }
        const prev = byId.get(id);
        if (!prev || String(v.updatedAt || '') >= String(prev.updatedAt || '')) {
          byId.set(id, { ...v, id });
        }
      };

      if (shSubs && Array.isArray(shSubs.submissions)) {
        for (const s of shSubs.submissions) consider(s, s && s.id);
      }
      if (rawSubs && typeof rawSubs === 'object') {
        for (const [k, v] of Object.entries(rawSubs)) consider(v, k);
      }

      const list = Array.from(byId.values());
      list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      return list;
    }

    async deleteSubmissionCloud(subId) {
      await this._fbDelete(`submissions/${sanitizeKeyPart(subId)}`);
      await this._fbPut(`deleted_submissions/${sanitizeKeyPart(subId)}`, { deletedAt: toLocalIsoString() });
      await this._appsPost({ action: 'deleteSubmission', submissionId: subId, id: subId }).catch(() => {});
    }

    async updateSubmissionMetadataCloud(sub, { title, weekNumber, summary, dayLabels }) {
      if (!sub || !sub.id) throw new Error('Kiriman tidak valid.');
      const updated = {
        ...clone(sub),
        title: title !== undefined ? String(title).trim() : sub.title,
        weekNumber: weekNumber !== undefined ? Math.max(1, Math.min(52, Math.trunc(Number(weekNumber) || 1))) : sub.weekNumber,
        summary: summary !== undefined ? String(summary).trim() : sub.summary,
        dayLabels: Array.isArray(dayLabels) ? dayLabels : (sub.dayLabels || []),
        updatedAt: toLocalIsoString(),
      };
      if (updated.payloadJson && typeof updated.payloadJson === 'object' && weekNumber !== undefined) {
        updated.payloadJson.minggu = updated.weekNumber;
      }
      await this._fbPut(`submissions/${sanitizeKeyPart(updated.id)}`, updated);
      await this._appsPost({
        action: 'pushSubmission',
        clientUuid: `pwa_edit_${updated.id}_${Date.now()}`,
        submission: this._sanitizeSubmissionForSheets(updated),
      }).catch(() => {});
      return updated;
    }

    async restoreSubmissionToLocal(sub, { downloadDriveHd = true, onProgress = null, skipIdbSave = false } = {}) {
      if (!sub || !sub.payloadJson) return 0;
      if (!skipIdbSave) await this._saveLocalSnapshot('Backup sebelum pulihkan laporan');
      const p = sub.payloadJson;
      let scope = 'revit';
      if (sub.programType === 'dok_harian') {
        scope = 'daily_doc';
        const dKey = dateKeyLocal(p.tanggal || sub.updatedAt || new Date());
        this.switchDailyDocDate(dKey);
        this.workspace.dailyDoc = { ...defaultDailyDocProject(), ...clone(p), tanggal: dKey };
      } else if (sub.programType === '0_50_100') {
        scope = 'p050100';
        const dKey = dateKeyLocal(p.tanggal || sub.updatedAt || new Date());
        this.switchP050Date(dKey);
        this.workspace.progress050100 = { ...defaultP050100Project(), ...clone(p), tanggal: dKey };
      } else if (sub.programType === 'rehabilitasi') {
        scope = 'rehab';
        const prevMeta = clone((this.workspace.rehabilitasi && this.workspace.rehabilitasi.photoMeta) || {});
        if (p.mulai) this.switchRehabWeek(sub.weekNumber || p.minggu || 1, p.mulai);
        this.workspace.rehabilitasi = {
          ...defaultRehabProject(),
          ...clone(p),
          mulai: toLocalIsoString(mondayOf(p.mulai || new Date())),
          days: Array.from({ length: 7 }, (_, i) => ({ ...defaultRehabDay(), ...(p.days && p.days[i] ? clone(p.days[i]) : {}) })),
          photoMeta: { ...prevMeta, ...(p.photoMeta || {}) },
        };
      } else if (sub.programType === 'custom') {
        const cpId = p.id || sub.id;
        scope = `custom/${cpId}`;
        const list = this.workspace.extras.customPrograms || [];
        const idx = list.findIndex((x) => x.id === cpId);
        if (idx >= 0) list[idx] = clone(p);
        else list.push(clone(p));
        this.workspace.extras.customPrograms = list;
      } else {
        scope = 'revit';
        const prevMeta = clone((this.workspace.revitalisasi && this.workspace.revitalisasi.photoMeta) || {});
        if (p.mulai) this.switchRevitWeek(sub.weekNumber || p.minggu || 1, p.mulai);
        this.workspace.revitalisasi = {
          ...defaultRevitalisasiProject(this.revitConfig),
          ...clone(p),
          mulai: toLocalIsoString(mondayOf(p.mulai || new Date())),
          days: Array.from({ length: 7 }, (_, i) => normalizeRevitDay(p.days && p.days[i])),
          photoMeta: { ...prevMeta, ...(p.photoMeta || {}) },
        };
      }

      let count = 0;
      const thumbs = (p.photoThumbnails && typeof p.photoThumbnails === 'object') ? p.photoThumbnails : {};
      for (const [k, b64] of Object.entries(thumbs)) {
        if (!b64 || typeof b64 !== 'string' || isSidecarPhotoKey(k)) continue;
        const slotId = k.replace(/\.(jpe?g|png)$/i, '');
        const fileName = `${slotId}.jpg`;
        const mKey = photoManifestKey(scope, fileName);
        this.workspace.photos[mKey] = {
          ...(this.workspace.photos[mKey] || {}),
          scope,
          fileName,
          slotId,
          thumbBase64: b64,
          deleted: false,
        };
        count++;
      }
      const dMap = (sub.photoDriveMap && typeof sub.photoDriveMap === 'object') ? sub.photoDriveMap : {};
      const driveEntries = Object.entries(dMap).filter(([k, fid]) => fid && !isSidecarPhotoKey(k));
      for (let i = 0; i < driveEntries.length; i++) {
        const [k, driveId] = driveEntries[i];
        const slotId = k.replace(/\.(jpe?g|png)$/i, '');
        const fileName = `${slotId}.jpg`;
        const mKey = photoManifestKey(scope, fileName);
        const cur = this.workspace.photos[mKey] || {};
        this.workspace.photos[mKey] = {
          ...cur,
          scope,
          fileName,
          slotId,
          driveId: String(driveId),
          deleted: false,
        };
        if (downloadDriveHd && !cur.hdDataUrl) {
          if (onProgress) onProgress(`Mengunduh foto HD ${i + 1}/${driveEntries.length} dari Drive...`);
          try {
            const hd = await this.downloadPhotoFromDrive(String(driveId));
            if (hd) {
              this.workspace.photos[mKey].hdDataUrl = hd;
              count++;
            }
          } catch (_) {}
        }
      }

      this.commitUndoSnapshot();
      if (!skipIdbSave) await this.saveUserWorkspaceToIdb();
      return count;
    }

    _sanitizeSubmissionForSheets(sub) {
      // Pastikan payload aman di bawah batas 50.000 karakter sel Google Sheets (target < 28.000)
      const copy = clone(sub);
      if (copy.payloadJson && typeof copy.payloadJson === 'object') {
        delete copy.payloadJson.photoThumbnails;
      }
      let jsonStr = JSON.stringify(copy.payloadJson || {});
      if (jsonStr.length > 26000 && copy.payloadJson) {
        copy.payloadJson = {
          school: copy.payloadJson.school || copy.payloadJson.namaPekerjaan || copy.payloadJson.pekerjaan || copy.title,
          minggu: copy.payloadJson.minggu || copy.weekNumber || 1,
          mulai: copy.payloadJson.mulai || copy.payloadJson.tanggal || '',
          _truncatedForSheets: true,
        };
      }
      return copy;
    }

    async uploadPhotoToDrive({ scope, slotId, hdBase64, folderOverride, fileNameOverride }) {
      const u = this.currentUser;
      if (!u || !hdBase64) return null;
      const fileName = `${slotId}.jpg`;
      const dayFolder = folderOverride || `Workspace_Backup/${sanitizeKeyPart(u.username)}/${scope}`;
      const uploadName = fileNameOverride || fileName;
      const clientUuid = `ws_${u.id}_${scope}_${fileName}_${hdBase64.length}`;
      const res = await this._appsPost({
        action: 'uploadPhoto',
        filename: uploadName,
        base64: hdBase64,
        mimeType: 'image/jpeg',
        dayFolder,
        clientUuid,
      });
      if (!res || !res.ok || !res.fileId) {
        throw new Error((res && res.error) || 'Gagal mengunggah foto ke Google Drive');
      }
      return { fileId: res.fileId, folderUrl: res.folderUrl || '' };
    }

    async pushWorkspaceToCloud({ uploadPendingDrive = true, onStatus = null } = {}) {
      const u = this.currentUser;
      if (!u || this.activeEditingSubmission) return false;
      if (!(await this.checkActiveSessionNow())) {
        throw new Error('Sesi sudah pindah ke perangkat lain.');
      }

      await this.saveUserWorkspaceToIdb();

      let uploadFailures = 0;
      if (uploadPendingDrive) {
        const pending = Object.entries(this.workspace.photos)
          .filter(([, p]) => !p.deleted && !p.driveId && p.hdDataUrl);
        for (let i = 0; i < pending.length; i++) {
          if (!(await this.checkActiveSessionNow())) throw new Error('Sesi sudah pindah ke perangkat lain.');
          const [mKey, p] = pending[i];
          if (onStatus) onStatus(`Mengunggah foto ${i + 1}/${pending.length} ke Google Drive...`);
          try {
            const b64 = String(p.hdDataUrl).split(',')[1] || '';
            const up = await this.uploadPhotoToDrive({ scope: p.scope, slotId: p.slotId, hdBase64: b64 });
            if (up && up.fileId) {
              p.driveId = up.fileId;
              p.updatedAt = toLocalIsoString();
              this.workspace.photos[mKey] = p;
            }
          } catch (_) {
            uploadFailures++;
          }
        }
      }

      if (onStatus) onStatus('Menyimpan workspace ke Firebase...');

      const workspacePhotos = {};
      const photoThumbnails = {};
      let thumbBytes = 0;
      const MAX_THUMBS = 120;
      const MAX_BYTES = 900 * 1024;

      for (const [mKey, p] of Object.entries(this.workspace.photos)) {
        if (p.deleted) {
          workspacePhotos[mKey] = { fp: '', updatedAt: p.updatedAt || toLocalIsoString(), deleted: true };
          continue;
        }
        workspacePhotos[mKey] = {
          fp: p.fp || String((p.thumbBase64 || '').length),
          updatedAt: p.updatedAt || toLocalIsoString(),
          deleted: false,
          ...(p.driveId ? { driveId: p.driveId } : {}),
          ...(p.hasGps ? { hasGps: true, ...(p.lat != null ? { lat: p.lat, lng: p.lng } : {}) } : {}),
        };
        if (p.thumbBase64 && Object.keys(photoThumbnails).length < MAX_THUMBS) {
          if (thumbBytes + p.thumbBase64.length <= MAX_BYTES || Object.keys(photoThumbnails).length === 0) {
            photoThumbnails[flatThumbKey(p.scope, p.fileName)] = p.thumbBase64;
            thumbBytes += p.thumbBase64.length;
          }
        }
      }

      const nowIso = toLocalIsoString();
      const wsPayload = {
        userId: u.id,
        username: u.username,
        displayName: u.displayName,
        role: u.role,
        updatedByDeviceId: this.deviceId,
        updatedByDeviceName: this.deviceName,
        updatedAt: nowIso,
        revitalisasi: this.workspace.revitalisasi,
        rehabilitasi: this.workspace.rehabilitasi,
        dailyDoc: this.workspace.dailyDoc,
        progress050100: this.workspace.progress050100,
        customPrograms: (this.workspace.extras && this.workspace.extras.customPrograms) || [],
        customRoomTemplates: (this.workspace.extras && this.workspace.extras.customRoomTemplates) || [],
        archivedWeeksRevit: (this.workspace.extras && this.workspace.extras.archivedWeeksRevit) || {},
        archivedWeeksRehab: (this.workspace.extras && this.workspace.extras.archivedWeeksRehab) || {},
        archivedDatesDailyDoc: (this.workspace.extras && this.workspace.extras.archivedDatesDailyDoc) || {},
        archivedDates050100: (this.workspace.extras && this.workspace.extras.archivedDates050100) || {},
        workspacePhotos,
        photoThumbnails,
      };

      await this._fbPut(`workspaces/${sanitizeKeyPart(u.id)}`, wsPayload);
      this._fbPut(`workspace_devices/${sanitizeKeyPart(u.id)}/${sanitizeKeyPart(this.deviceId)}`, wsPayload).catch(() => {});
      this.workspace.lastSyncedAt = nowIso;
      await this.saveUserWorkspaceToIdb();
      return { ok: true, uploadFailures };
    }

    async pushSubmissionToAdmin({ programType, customProgramId = null, singleDayIndex = null, isRehabProgress = false, onStatus = null, fromQueue = false } = {}) {
      const u = this.currentUser;
      if (!u) throw new Error('Belum login.');
      if (!this.activeEditingSubmission && !(await this.checkActiveSessionNow())) {
        throw new Error('Sesi sudah pindah ke perangkat lain.');
      }

      const reviewSub = this.activeEditingSubmission;
      const effUser = reviewSub
        ? { id: reviewSub.userId, username: reviewSub.username, displayName: reviewSub.displayName || reviewSub.username }
        : u;

      let submissionId = '';
      let programName = '';
      let title = '';
      let weekNumber = 1;
      let scope = 'revit';
      let reportDate = new Date();
      let payloadJson = {};
      let customName = '';
      let revForSig = null;
      let rehabPctSummary = '';

      if (programType === 'dok_harian') {
        const dd = this.workspace.dailyDoc;
        programName = 'Dokumentasi Harian';
        title = dd.pekerjaan || 'Dokumentasi Harian';
        scope = 'daily_doc';
        reportDate = parseLocalDate(dd.tanggal);
        submissionId = `${effUser.id}_dok_harian_${dateKeyLocal(reportDate)}`;
        payloadJson = clone(dd);
      } else if (programType === '0_50_100') {
        const p0 = this.workspace.progress050100;
        programName = 'Dokumentasi 0% 50% 100%';
        title = p0.pekerjaan || 'Dokumentasi 0% 50% 100%';
        scope = 'p050100';
        reportDate = parseLocalDate(p0.tanggal);
        submissionId = `${effUser.id}_0_50_100_${dateKeyLocal(reportDate)}`;
        payloadJson = clone(p0);
      } else if (programType === 'rehabilitasi') {
        const rh = this.workspace.rehabilitasi;
        weekNumber = Number(rh.minggu || 1);
        programName = isRehabProgress ? 'Progres Fisik 0%, 50%, 100%' : 'Rehabilitasi';
        title = rh.namaPekerjaan || 'Rehabilitasi';
        scope = 'rehab';
        const dIdx = singleDayIndex != null ? singleDayIndex : 0;
        reportDate = addDays(mondayOf(rh.mulai), dIdx);
        submissionId = isRehabProgress
          ? `${effUser.id}_rehab_progres_0_50_100_M${weekNumber}`
          : `${effUser.id}_rehab_M${weekNumber}${singleDayIndex != null ? `_H${singleDayIndex + 1}` : '_all'}`;
        payloadJson = clone(rh);
        const m = calcRehabMetrics(rh);
        rehabPctSummary = `Realisasi ${m.totalSdMingguIni.toFixed(1)}%`;
      } else if (programType === 'custom' && customProgramId) {
        const cp = (this.workspace.extras.customPrograms || []).find((x) => x.id === customProgramId);
        if (!cp) throw new Error('Program custom tidak ditemukan.');
        customName = cp.name;
        programName = cp.name;
        scope = `custom/${cp.id}`;
        if (cp.templateType === 'revitalisasi' && cp.revitalisasiData) {
          const rv = cp.revitalisasiData;
          revForSig = rv;
          weekNumber = Number(rv.minggu || 1);
          title = rv.school || cp.name;
          const dIdx = singleDayIndex != null ? singleDayIndex : 0;
          reportDate = addDays(mondayOf(rv.mulai), dIdx);
          submissionId = `${effUser.id}_custom_${cp.id}_M${weekNumber}${singleDayIndex != null ? `_H${singleDayIndex + 1}` : '_all'}`;
        } else if (cp.templateType === 'rehabilitasi' && cp.rehabilitasiData) {
          const rh = cp.rehabilitasiData;
          weekNumber = Number(rh.minggu || 1);
          title = rh.namaPekerjaan || cp.name;
          const dIdx = singleDayIndex != null ? singleDayIndex : 0;
          reportDate = addDays(mondayOf(rh.mulai), dIdx);
          submissionId = isRehabProgress
            ? `${effUser.id}_custom_${cp.id}_progres_0_50_100_M${weekNumber}`
            : `${effUser.id}_custom_${cp.id}_M${weekNumber}${singleDayIndex != null ? `_H${singleDayIndex + 1}` : '_all'}`;
        } else {
          title = cp.institution || cp.name;
          weekNumber = Number((cp.customData && cp.customData.weekNumber) || 1);
          reportDate = parseLocalDate(new Date());
          submissionId = `${effUser.id}_custom_${cp.id}_M${weekNumber}_all`;
        }
        payloadJson = clone(cp);
      } else {
        const rv = this.workspace.revitalisasi;
        revForSig = rv;
        weekNumber = Number(rv.minggu || 1);
        programName = 'Revitalisasi';
        title = rv.school || 'Revitalisasi';
        scope = 'revit';
        const dIdx = singleDayIndex != null ? singleDayIndex : 0;
        reportDate = addDays(mondayOf(rv.mulai), dIdx);
        submissionId = `${effUser.id}_revit_M${weekNumber}${singleDayIndex != null ? `_H${singleDayIndex + 1}` : '_all'}`;
        payloadJson = clone(rv);
      }

      if (reviewSub && reviewSub.id) submissionId = reviewSub.id;

      const today = parseLocalDate(new Date());
      const isSusulan = singleDayIndex != null && reportDate < today;
      if (isSusulan && !title.startsWith('[Laporan Susulan]')) {
        title = `[Laporan Susulan] ${title}`;
      }

      const photoDriveMap = {};
      const dayFolderUrls = {};
      const reportFileUrls = {};
      const photoThumbnails = {};

      // Filter foto ketat per modul & mode (fix bug foto harian ikut ke progres 0/50/100% dan TTD ikut saat mode != custom!)
      const matchingPhotos = Object.entries(this.workspace.photos).filter(([, p]) => {
        if (!p || p.deleted || p.scope !== scope) return false;
        const sid = String(p.slotId || '');
        const low = sid.toLowerCase();
        if (sid === 'ttd_ketua') return Boolean(revForSig && revForSig.sigKetuaMode === 'custom');
        if (sid === 'ttd_pengawas') return Boolean(revForSig && revForSig.sigPengawasMode === 'custom');
        if (programType === 'rehabilitasi' || (programType === 'custom' && payloadJson.templateType === 'rehabilitasi')) {
          if (isRehabProgress) return low.includes('pct_');
          if (singleDayIndex != null) return low.startsWith(`rehab_h${singleDayIndex + 1}_`);
          return low.startsWith('rehab_h');
        }
        if (programType === 'revitalisasi' || (programType === 'custom' && payloadJson.templateType === 'revitalisasi')) {
          if (singleDayIndex != null) return sid.toUpperCase().startsWith(`H${singleDayIndex + 1}_`);
          return true;
        }
        return true;
      });

      let failedPhotos = 0;
      const safePrefix = title.replace(/[^\w-]+/g, '_').toUpperCase().slice(0, 40);
      const docFolder = isRehabProgress
        ? `Rehabilitasi/Progres_0_50_100/${effUser.username}/Dokumen`
        : formatDriveHierarchy({ programType, customProgramName: customName, dt: reportDate, username: effUser.username, subFolder: 'Dokumen' });

      try {
        for (let i = 0; i < matchingPhotos.length; i++) {
          const [mKey, p] = matchingPhotos[i];
          const b64 = p.hdDataUrl ? String(p.hdDataUrl).split(',')[1] || '' : '';
          if (b64) {
            if (onStatus) onStatus(`Mengunggah foto (${i + 1}/${matchingPhotos.length}) ke Google Drive...`);
            let pDate = reportDate;
            const m = /^(?:rehab_)?h([1-7])_/i.exec(p.slotId);
            if (m && (programType === 'revitalisasi' || programType === 'rehabilitasi')) {
              const baseStart = programType === 'rehabilitasi'
                ? mondayOf(this.workspace.rehabilitasi.mulai)
                : mondayOf(this.workspace.revitalisasi.mulai);
              pDate = addDays(baseStart, Number(m[1]) - 1);
            }
            const dayFolder = isRehabProgress
              ? `Rehabilitasi/Progres_0_50_100/${effUser.username}/Foto`
              : formatDriveHierarchy({ programType, customProgramName: customName, dt: pDate, username: effUser.username, subFolder: 'Foto' });
            try {
              const up = await this.uploadPhotoToDrive({
                scope,
                slotId: p.slotId,
                hdBase64: b64,
                folderOverride: dayFolder,
                fileNameOverride: `${safePrefix}_${p.fileName}`,
              });
              if (up && up.fileId) {
                photoDriveMap[p.fileName] = up.fileId;
                if (up.folderUrl) dayFolderUrls[dayFolder] = up.folderUrl;
                p.driveId = up.fileId;
                this.workspace.photos[mKey] = p;
              }
            } catch (_) {
              failedPhotos++;
            }
          } else if (p.driveId) {
            photoDriveMap[p.fileName] = p.driveId;
          }
          if (p.thumbBase64) photoThumbnails[p.slotId] = p.thumbBase64;
        }

        // Bangun & unggah otomatis Excel (.xlsx) + PDF (.pdf) ke Drive (persis Android reportFileUrls!)
        if (global.SiteExport && typeof global.SiteExport.buildSubmissionDocumentBlobs === 'function') {
          try {
            if (onStatus) onStatus('Menyusun & mengunggah dokumen Excel (.xlsx) & PDF ke Drive...');
            const docs = await global.SiteExport.buildSubmissionDocumentBlobs(this, {
              programType,
              customProgramId,
              singleDayIndex,
              isRehabProgress,
            });
            for (const docItem of (docs || [])) {
              if (!docItem || !docItem.blob) continue;
              const bytes = new Uint8Array(await docItem.blob.arrayBuffer());
              const b64 = global.SiteZip.uint8ArrayToBase64(bytes);
              try {
                const upDoc = await this.uploadDocumentToDrive({
                  fileName: docItem.filename,
                  base64: b64,
                  mimeType: docItem.mimeType,
                  dayFolder: docFolder,
                  clientUuid: `doc_${submissionId}_${docItem.filename}_${bytes.length}`,
                });
                if (upDoc && upDoc.fileUrl) {
                  reportFileUrls[docItem.filename] = upDoc.fileUrl;
                  if (upDoc.folderUrl) dayFolderUrls[docFolder] = upDoc.folderUrl;
                }
              } catch (_) {}
            }
          } catch (_) {}
        }

        payloadJson.photoThumbnails = photoThumbnails;
        payloadJson.updatedByDeviceId = this.deviceId;
        payloadJson.updatedByDeviceName = this.deviceName;

        const isWeekly = (programType === 'revitalisasi' || programType === 'rehabilitasi') && singleDayIndex == null && !isRehabProgress;
        const dayLabels = isWeekly ? [`Minggu_${weekNumber}`] : [formatDriveDayFolderName(reportDate)];
        const syncedPhotoCount = Object.keys(photoDriveMap).length || Object.keys(photoThumbnails).length;
        const docCount = Object.keys(reportFileUrls).length;
        const summaryParts = [];
        if (isSusulan) summaryParts.push('⚠️ SUSULAN/TERLAMBAT');
        if (rehabPctSummary) summaryParts.push(rehabPctSummary);
        summaryParts.push(`${syncedPhotoCount} foto`);
        if (docCount > 0) summaryParts.push(`${docCount} dok (XLSX/PDF)`);
        if (failedPhotos > 0) summaryParts.push(`${failedPhotos} foto tertunda`);

        const sub = {
          id: submissionId,
          userId: effUser.id,
          username: effUser.username,
          displayName: effUser.displayName,
          programType,
          programName,
          title,
          weekNumber,
          updatedAt: toLocalIsoString(new Date()),
          payloadJson,
          photoDriveMap,
          dayFolderUrls,
          reportFileUrls,
          dayLabels,
          summary: summaryParts.join(' • '),
          deviceId: this.deviceId,
          deviceName: this.deviceName,
        };

        if (onStatus) onStatus('Mengirim laporan ke Firebase & Spreadsheet Admin...');
        if (!reviewSub) await this.pushWorkspaceToCloud({ uploadPendingDrive: false, onStatus }).catch(() => {});
        await this._fbPut(`submissions/${sanitizeKeyPart(submissionId)}`, sub);
        await this._fbDelete(`deleted_submissions/${sanitizeKeyPart(submissionId)}`).catch(() => {});
        await this._appsPost({
          action: 'pushSubmission',
          clientUuid: `pwa_sub_${submissionId}_${Date.now()}`,
          submission: this._sanitizeSubmissionForSheets(sub),
        }).catch(() => {});

        this.notifyLocal('Laporan Berhasil Dikirim', `${programName} (${title}) — ${syncedPhotoCount} foto & ${docCount} dokumen tersinkron.`);
        return {
          ...sub,
          _meta: {
            syncedPhotoCount,
            docCount,
            failedPhotos,
            targetFolder: docFolder.replace(/\/Dokumen$/, ''),
          },
        };
      } catch (err) {
        if (!fromQueue && !reviewSub) {
          this.pendingSyncQueue = this.pendingSyncQueue || [];
          const qKey = `${programType}|${customProgramId || ''}|${singleDayIndex == null ? 'all' : singleDayIndex}|${isRehabProgress ? '1' : '0'}`;
          if (!this.pendingSyncQueue.some((q) => q.qKey === qKey)) {
            this.pendingSyncQueue.push({
              qKey,
              programType,
              customProgramId,
              singleDayIndex,
              isRehabProgress,
              title: title || programName,
              queuedAt: toLocalIsoString(),
              lastError: String(err && err.message ? err.message : err),
            });
            await this._savePendingQueue();
          }
        }
        throw err;
      }
    }

    async flushPendingSyncQueue({ onStatus = null } = {}) {
      if (!this.currentUser || !Array.isArray(this.pendingSyncQueue) || !this.pendingSyncQueue.length) {
        return { sent: 0, remaining: 0 };
      }
      const remaining = [];
      let sent = 0;
      for (const item of this.pendingSyncQueue) {
        try {
          if (onStatus) onStatus(`Mengirim ulang antrean: ${item.title}...`);
          await this.pushSubmissionToAdmin({
            programType: item.programType,
            customProgramId: item.customProgramId,
            singleDayIndex: item.singleDayIndex,
            isRehabProgress: item.isRehabProgress,
            onStatus,
            fromQueue: true,
          });
          sent++;
        } catch (e) {
          remaining.push({ ...item, lastError: String(e && e.message ? e.message : e) });
        }
      }
      this.pendingSyncQueue = remaining;
      await this._savePendingQueue();
      return { sent, remaining: remaining.length };
    }
  }

  global.SiteApi = {
    SiteApiClient,
    HARI_NAMA,
    CUACA_NAMA,
    BULAN_NAMA,
    REVIT_ROOM_PRESETS,
    REHAB_PHOTO_PRESETS,
    clone,
    dateKeyLocal,
    parseLocalDate,
    canonicalWeekKey,
    mondayOf,
    addDays,
    toLocalIsoString,
    formatDisplayDateId,
    formatShortDateId,
    formatWeekRangeId,
    formatDriveDayFolderName,
    formatDriveHierarchy,
    normalizeAppsScriptUrl,
    parseCloudBundleText,
    isSidecarPhotoKey,
    isAllowedProgram,
    syncLegacyWeather,
    recalcRehabSubSection,
    calcRehabMetrics,
    syncRehabStageLabelsToLegacy,
    rehabStageSlotId,
    photoManifestKey,
    defaultDayReport,
    normalizeRevitDay,
    defaultRehabDay,
    defaultRehabProgressStages,
    defaultRevitalisasiProject,
    defaultRehabProject,
    defaultDailyDocProject,
    defaultDailyDocPage,
    defaultP050100Project,
    defaultP050Page,
    defaultCustomFreeData,
  };
})(window);
