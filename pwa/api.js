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
        { id: 'r_toilet', name: 'TOILET & SANITASI', views: ['(TAMPAK DEPAN)', '(TAMPAK DALAM) – foto 1', '(TAMPAK DALAM) – foto 2'] },
      ],
    },
    {
      id: 'preset_revit_smp',
      name: 'SMP Standar (8 Ruang)',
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
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
      if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      const parsed = new Date(raw.trim());
      if (!Number.isNaN(parsed.getTime())) {
        return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
      }
    }
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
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
      weatherCondition: -1,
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
      workers: [{ name: 'Tukang', count: 0 }, { name: 'Pekerja', count: 0 }],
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
          title: 'PEKERJAAN PERSIAPAN & STRUKTUR',
          subSections: [
            {
              code: 'A',
              title: 'Pekerjaan Persiapan',
              bobotRencana: 10,
              weeklyPlan: [5, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0],
              items: [
                { no: '1', uraian: 'Pembersihan & Pengukuran Lapangan', volLalu: 0, bobotLalu: 0, volIni: 1, bobotIni: 5, bobotKontrak: 10, progressIndividu: 50 },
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
        archivedWeeksRevit: {},
        archivedWeeksRehab: {},
        archivedDatesDailyDoc: {},
        archivedDates050100: {},
      },
      lastSyncedAt: null,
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
      this.appsScriptUrl = DEFAULT_APPS_SCRIPT_URL;
      this.deviceId = '';
      this.deviceName = detectDeviceLabel();
      this.currentUser = null;
      this.sessionToken = '';
      this.sessionKickedMessage = '';
      this.revitConfig = null;
      this.workspace = createEmptyWorkspace();
      this._heartbeatTimer = null;
      this._listeners = new Set();
      this._undoStack = [];
      this._redoStack = [];
      this._driveCache = new Map();
    }

    onSessionKicked(cb) {
      this._listeners.add(cb);
      return () => this._listeners.delete(cb);
    }

    isAdmin(u = this.currentUser) {
      const r = String((u && u.role) || '').toLowerCase();
      return r === 'admin' || r === 'superadmin';
    }

    isSuperAdmin(u = this.currentUser) {
      return String((u && u.role) || '').toLowerCase() === 'superadmin';
    }

    // ---- Undo / Redo ----
    _snapshotLite() {
      return JSON.stringify({
        revitalisasi: this.workspace.revitalisasi,
        rehabilitasi: this.workspace.rehabilitasi,
        dailyDoc: this.workspace.dailyDoc,
        progress050100: this.workspace.progress050100,
        customPrograms: this.workspace.extras.customPrograms || [],
      });
    }

    initHistoryBaseline() {
      this._undoStack = [this._snapshotLite()];
      this._redoStack = [];
    }

    recordUndoCheckpoint() {
      const snap = this._snapshotLite();
      if (this._undoStack.length && this._undoStack[this._undoStack.length - 1] === snap) return;
      this._undoStack.push(snap);
      if (this._undoStack.length > 26) this._undoStack.shift();
      this._redoStack = [];
    }

    get canUndo() { return this._undoStack.length > 1; }
    get canRedo() { return this._redoStack.length > 0; }

    undo() {
      if (!this.canUndo) return false;
      const cur = this._undoStack.pop();
      this._redoStack.push(cur);
      const prev = JSON.parse(this._undoStack[this._undoStack.length - 1]);
      this.workspace.revitalisasi = prev.revitalisasi;
      this.workspace.rehabilitasi = prev.rehabilitasi;
      this.workspace.dailyDoc = prev.dailyDoc;
      this.workspace.progress050100 = prev.progress050100;
      this.workspace.extras.customPrograms = prev.customPrograms || [];
      this.saveUserWorkspaceToIdb();
      return true;
    }

    redo() {
      if (!this.canRedo) return false;
      const nextStr = this._redoStack.pop();
      this._undoStack.push(nextStr);
      const next = JSON.parse(nextStr);
      this.workspace.revitalisasi = next.revitalisasi;
      this.workspace.rehabilitasi = next.rehabilitasi;
      this.workspace.dailyDoc = next.dailyDoc;
      this.workspace.progress050100 = next.progress050100;
      this.workspace.extras.customPrograms = next.customPrograms || [];
      this.saveUserWorkspaceToIdb();
      return true;
    }

    async init() {
      const cfg = await idbGet('auth_cfg', {});
      this.firebaseDbUrl = (cfg.firebaseDbUrl || DEFAULT_FIREBASE_DB_URL).replace(/\/+$/, '');
      this.appsScriptUrl = (cfg.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL).trim();
      this.deviceId = cfg.deviceId || `dev_pwa_${Date.now()}_${Math.floor(Math.random() * 999999)}`;
      this.deviceName = cfg.deviceName || detectDeviceLabel();
      this.currentUser = cfg.currentUser || null;
      this.sessionToken = cfg.sessionToken || '';
      this.sessionKickedMessage = cfg.sessionKickedMessage || '';

      try {
        const resp = await fetch('./config.json');
        if (resp.ok) this.revitConfig = await resp.json();
      } catch (_) {}

      await this._saveAuthCfg();
      if (this.currentUser) {
        await this.loadUserWorkspaceFromIdb(this.currentUser);
        this.startSessionHeartbeat();
      } else {
        this.workspace = createEmptyWorkspace(this.revitConfig);
        this.initHistoryBaseline();
      }
    }

    async saveServerUrls({ firebaseDbUrl, appsScriptUrl, deviceName }) {
      if (firebaseDbUrl !== undefined) this.firebaseDbUrl = String(firebaseDbUrl).trim().replace(/\/+$/, '');
      if (appsScriptUrl !== undefined) this.appsScriptUrl = String(appsScriptUrl).trim();
      if (deviceName !== undefined && String(deviceName).trim()) this.deviceName = String(deviceName).trim();
      await this._saveAuthCfg();
    }

    async _saveAuthCfg() {
      await idbSet('auth_cfg', {
        firebaseDbUrl: this.firebaseDbUrl,
        appsScriptUrl: this.appsScriptUrl,
        deviceId: this.deviceId,
        deviceName: this.deviceName,
        currentUser: this.currentUser,
        sessionToken: this.sessionToken,
        sessionKickedMessage: this.sessionKickedMessage,
      });
    }

    _fbUrl(path) {
      return `${this.firebaseDbUrl}/${path.replace(/^\/+/, '')}.json`;
    }

    async _fbGet(path) {
      const resp = await fetch(this._fbUrl(path));
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return desanitizeFromFirebase(await resp.json());
    }

    async _fbPut(path, payload) {
      const resp = await fetch(this._fbUrl(path), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sanitizeForFirebase(payload)),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return true;
    }

    async _fbDelete(path) {
      const resp = await fetch(this._fbUrl(path), { method: 'DELETE' });
      return resp.ok;
    }

    async _appsPost(payload) {
      const resp = await fetch(this.appsScriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) throw new Error(`Apps Script HTTP ${resp.status}`);
      return await resp.json();
    }

    async _appsGet(params) {
      const q = new URLSearchParams(params).toString();
      const sep = this.appsScriptUrl.includes('?') ? '&' : '?';
      const resp = await fetch(`${this.appsScriptUrl}${sep}${q}`);
      if (!resp.ok) throw new Error(`Apps Script HTTP ${resp.status}`);
      return await resp.json();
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
      if (!this.currentUser) return;
      await idbSet(this._userIdbKey(this.currentUser), this.workspace);
    }

    // ---- Period Archiving & Switching (Anti-Hilang Saat Ganti Minggu/Tanggal!) ----
    _movePhotosBetweenScopes(fromScope, toScope, { skipSignatures = false, keepSource = false } = {}) {
      const entries = Object.entries(this.workspace.photos);
      for (const [mKey, p] of entries) {
        if (!p || p.deleted || p.scope !== fromScope) continue;
        if (skipSignatures && (p.slotId === 'ttd_ketua' || p.slotId === 'ttd_pengawas')) continue;
        const dstKey = photoManifestKey(toScope, p.fileName);
        this.workspace.photos[dstKey] = { ...p, scope: toScope };
        if (!keepSource) {
          delete this.workspace.photos[mKey];
        }
      }
    }

    switchRevitWeek(newWeek, targetDate) {
      this.recordUndoCheckpoint();
      const rev = this.workspace.revitalisasi;
      const oldMonday = mondayOf(rev.mulai);
      const newMonday = mondayOf(targetDate || oldMonday);
      const oldKey = dateKeyLocal(oldMonday);
      const newKey = dateKeyLocal(newMonday);

      if (oldKey === newKey) {
        rev.minggu = Math.max(1, Number(newWeek || rev.minggu || 1));
        rev.bulan = Math.floor((rev.minggu - 1) / 4) + 1;
        this.saveUserWorkspaceToIdb();
        return;
      }

      // Arsipkan minggu lama beserta foto-fotonya
      this.workspace.extras.archivedWeeksRevit = this.workspace.extras.archivedWeeksRevit || {};
      this.workspace.extras.archivedWeeksRevit[oldKey] = clone(rev);
      this._movePhotosBetweenScopes('revit', `week_revit/${oldKey}`, { skipSignatures: true, keepSource: false });

      // Muat minggu target dari arsip jika sudah ada, atau buat minggu baru sambil pertahankan identitas/ruang/TTD
      const archived = this.workspace.extras.archivedWeeksRevit[newKey];
      if (archived) {
        this.workspace.revitalisasi = {
          ...defaultRevitalisasiProject(this.revitConfig),
          ...clone(archived),
          mulai: toLocalIsoString(newMonday),
          days: Array.from({ length: 7 }, (_, i) => normalizeRevitDay(archived.days && archived.days[i])),
        };
        this._movePhotosBetweenScopes(`week_revit/${newKey}`, 'revit', { skipSignatures: true, keepSource: true });
      } else {
        const w = Math.max(1, Number(newWeek || rev.minggu || 1));
        this.workspace.revitalisasi = {
          ...clone(rev),
          minggu: w,
          bulan: Math.floor((w - 1) / 4) + 1,
          mulai: toLocalIsoString(newMonday),
          days: Array.from({ length: 7 }, () => defaultDayReport()),
          photoMeta: {},
        };
      }
      this.saveUserWorkspaceToIdb();
    }

    switchRehabWeek(newWeek, targetDate) {
      this.recordUndoCheckpoint();
      const reh = this.workspace.rehabilitasi;
      const oldMonday = mondayOf(reh.mulai);
      const newMonday = mondayOf(targetDate || oldMonday);
      const oldKey = dateKeyLocal(oldMonday);
      const newKey = dateKeyLocal(newMonday);

      if (oldKey === newKey) {
        reh.minggu = Math.max(1, Number(newWeek || reh.minggu || 1));
        reh.bulan = Math.floor((reh.minggu - 1) / 4) + 1;
        this.saveUserWorkspaceToIdb();
        return;
      }

      this.workspace.extras.archivedWeeksRehab = this.workspace.extras.archivedWeeksRehab || {};
      this.workspace.extras.archivedWeeksRehab[oldKey] = clone(reh);
      // Hanya arsipkan foto harian (rehab_H*), pertahankan foto progres 0/50/100%
      for (const [mKey, p] of Object.entries(this.workspace.photos)) {
        if (!p || p.deleted || p.scope !== 'rehab') continue;
        if (!p.slotId.toLowerCase().startsWith('rehab_h')) continue;
        this.workspace.photos[photoManifestKey(`week_rehab/${oldKey}`, p.fileName)] = { ...p, scope: `week_rehab/${oldKey}` };
        delete this.workspace.photos[mKey];
      }

      const archived = this.workspace.extras.archivedWeeksRehab[newKey];
      if (archived) {
        const defReh = defaultRehabProject();
        this.workspace.rehabilitasi = {
          ...defReh,
          ...clone(archived),
          mulai: toLocalIsoString(newMonday),
          days: Array.from({ length: 7 }, (_, i) => ({ ...defaultRehabDay(), ...(archived.days && archived.days[i] ? archived.days[i] : {}) })),
        };
        for (const [, p] of Object.entries(this.workspace.photos)) {
          if (!p || p.deleted || p.scope !== `week_rehab/${newKey}`) continue;
          this.workspace.photos[photoManifestKey('rehab', p.fileName)] = { ...p, scope: 'rehab' };
        }
      } else {
        const w = Math.max(1, Number(newWeek || reh.minggu || 1));
        const keptMeta = {};
        for (const [k, v] of Object.entries(reh.photoMeta || {})) {
          if (!k.toLowerCase().startsWith('rehab_h')) keptMeta[k] = v;
        }
        this.workspace.rehabilitasi = {
          ...clone(reh),
          minggu: w,
          bulan: Math.floor((w - 1) / 4) + 1,
          mulai: toLocalIsoString(newMonday),
          days: Array.from({ length: 7 }, () => defaultRehabDay()),
          photoMeta: keptMeta,
        };
      }
      this.saveUserWorkspaceToIdb();
    }

    switchDailyDocDate(targetDate) {
      this.recordUndoCheckpoint();
      const dd = this.workspace.dailyDoc;
      const oldKey = dateKeyLocal(dd.tanggal);
      const newKey = dateKeyLocal(targetDate);
      if (oldKey === newKey) return;

      this.workspace.extras.archivedDatesDailyDoc = this.workspace.extras.archivedDatesDailyDoc || {};
      this.workspace.extras.archivedDatesDailyDoc[oldKey] = clone(dd);
      this._movePhotosBetweenScopes('daily_doc', `daily_doc_date/${oldKey}`, { keepSource: false });

      const archived = this.workspace.extras.archivedDatesDailyDoc[newKey];
      if (archived) {
        this.workspace.dailyDoc = { ...defaultDailyDocProject(), ...clone(archived), tanggal: newKey };
        this._movePhotosBetweenScopes(`daily_doc_date/${newKey}`, 'daily_doc', { keepSource: true });
      } else {
        this.workspace.dailyDoc = {
          ...defaultDailyDocProject(),
          pekerjaan: dd.pekerjaan,
          lokasi: dd.lokasi,
          tahun: dd.tahun,
          tanggal: newKey,
          pages: [defaultDailyDocPage(1, (dd.pages && dd.pages[0] && dd.pages[0].sectionTitle) || undefined)],
          photoMeta: {},
        };
      }
      this.saveUserWorkspaceToIdb();
    }

    switchP050Date(targetDate) {
      this.recordUndoCheckpoint();
      const p0 = this.workspace.progress050100;
      const oldKey = dateKeyLocal(p0.tanggal);
      const newKey = dateKeyLocal(targetDate);
      if (oldKey === newKey) return;

      this.workspace.extras.archivedDates050100 = this.workspace.extras.archivedDates050100 || {};
      this.workspace.extras.archivedDates050100[oldKey] = clone(p0);
      this._movePhotosBetweenScopes('p050100', `p050100_date/${oldKey}`, { keepSource: false });

      const archived = this.workspace.extras.archivedDates050100[newKey];
      if (archived) {
        this.workspace.progress050100 = { ...defaultP050100Project(), ...clone(archived), tanggal: newKey };
        this._movePhotosBetweenScopes(`p050100_date/${newKey}`, 'p050100', { keepSource: true });
      } else {
        this.workspace.progress050100 = {
          ...defaultP050100Project(),
          pekerjaan: p0.pekerjaan,
          lokasi: p0.lokasi,
          tahun: p0.tahun,
          colHeaders: [...(p0.colHeaders || ['DOKUMENTASI 0%', 'DOKUMENTASI 50%', 'DOKUMENTASI 100%'])],
          tanggal: newKey,
          pages: [defaultP050Page(1)],
          photoMeta: {},
        };
      }
      this.saveUserWorkspaceToIdb();
    }

    listSavedPeriods(moduleType) {
      const map = moduleType === 'revit'
        ? (this.workspace.extras.archivedWeeksRevit || {})
        : moduleType === 'rehab'
          ? (this.workspace.extras.archivedWeeksRehab || {})
          : moduleType === 'daily_doc'
            ? (this.workspace.extras.archivedDatesDailyDoc || {})
            : (this.workspace.extras.archivedDates050100 || {});
      const curKey = moduleType === 'revit'
        ? dateKeyLocal(mondayOf(this.workspace.revitalisasi.mulai))
        : moduleType === 'rehab'
          ? dateKeyLocal(mondayOf(this.workspace.rehabilitasi.mulai))
          : moduleType === 'daily_doc'
            ? dateKeyLocal(this.workspace.dailyDoc.tanggal)
            : dateKeyLocal(this.workspace.progress050100.tanggal);

      const keys = new Set([curKey, ...Object.keys(map)]);
      const out = [];
      for (const k of keys) {
        const isCurrent = k === curKey;
        const item = isCurrent
          ? (moduleType === 'revit' ? this.workspace.revitalisasi : moduleType === 'rehab' ? this.workspace.rehabilitasi : moduleType === 'daily_doc' ? this.workspace.dailyDoc : this.workspace.progress050100)
          : map[k];
        const scopePrefix = isCurrent
          ? moduleType
          : (moduleType === 'revit' ? `week_revit/${k}` : moduleType === 'rehab' ? `week_rehab/${k}` : moduleType === 'daily_doc' ? `daily_doc_date/${k}` : `p050100_date/${k}`);
        const photoCount = Object.values(this.workspace.photos).filter((p) => p && !p.deleted && p.scope === scopePrefix && p.slotId !== 'ttd_ketua' && p.slotId !== 'ttd_pengawas').length;
        out.push({
          key: k,
          week: Number((item && item.minggu) || 1),
          photoCount,
          isCurrent,
        });
      }
      out.sort((a, b) => b.key.localeCompare(a.key));
      return out;
    }

    // ---- Tanda Tangan (TTD Ketua & Pengawas) ----
    async setTtd(isKetua, { hdDataUrl, thumbBase64, byteLength }) {
      this.recordUndoCheckpoint();
      const slotId = isKetua ? 'ttd_ketua' : 'ttd_pengawas';
      const fileName = `${slotId}.jpg`;
      const mKey = photoManifestKey('revit', fileName);
      this.workspace.photos[mKey] = {
        scope: 'revit',
        fileName,
        slotId,
        hdDataUrl,
        thumbBase64,
        driveId: '',
        fp: `${byteLength}_${Date.now()}`,
        updatedAt: toLocalIsoString(),
        deleted: false,
      };
      if (isKetua) this.workspace.revitalisasi.sigKetuaMode = 'custom';
      else this.workspace.revitalisasi.sigPengawasMode = 'custom';
      await this.saveUserWorkspaceToIdb();
    }

    async setTtdMode(isKetua, mode) {
      this.recordUndoCheckpoint();
      if (isKetua) this.workspace.revitalisasi.sigKetuaMode = mode;
      else this.workspace.revitalisasi.sigPengawasMode = mode;
      await this.saveUserWorkspaceToIdb();
    }

    // ---- Backup & Restore Lokal JSON ----
    exportLocalBackupBlob() {
      const payload = {
        exportedAt: toLocalIsoString(),
        username: this.currentUser ? this.currentUser.username : '',
        workspace: this.workspace,
      };
      return new Blob([JSON.stringify(payload)], { type: 'application/json' });
    }

    async importLocalBackupText(jsonText) {
      const parsed = JSON.parse(jsonText);
      const ws = parsed && parsed.workspace ? parsed.workspace : parsed;
      if (!ws || typeof ws !== 'object' || !ws.revitalisasi) {
        throw new Error('Berkas backup tidak valid.');
      }
      this.recordUndoCheckpoint();
      const base = createEmptyWorkspace(this.revitConfig);
      this.workspace = { ...base, ...ws, extras: { ...base.extras, ...(ws.extras || {}) } };
      await this.saveUserWorkspaceToIdb();
    }

    // ---- Sesi Tunggal ----
    startSessionHeartbeat() {
      this.stopSessionHeartbeat();
      if (!this.currentUser || this.isAdmin(this.currentUser)) return;
      this._heartbeatTimer = setInterval(() => {
        this.checkActiveSessionNow().catch(() => {});
      }, 8000);
    }

    stopSessionHeartbeat() {
      if (this._heartbeatTimer) {
        clearInterval(this._heartbeatTimer);
        this._heartbeatTimer = null;
      }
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
        `Sesi di iPhone PWA ini otomatis terputus agar data dan foto tidak bertabrakan.\n\n` +
        `Login kembali jika ingin menyambungkan lagi akun ini ke iPhone ini.`;
      this.currentUser = null;
      this.sessionToken = '';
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

    // ---- Auth & Profil ----
    async fetchAllUsers() {
      const rawUsers = await this._fbGet('users');
      const mapByUname = new Map();
      if (rawUsers && typeof rawUsers === 'object') {
        for (const [k, v] of Object.entries(rawUsers)) {
          if (!v || typeof v !== 'object') continue;
          const u = {
            id: v.id || k,
            username: String(v.username || '').trim(),
            password: String(v.password || v.passwordHash || '').trim(),
            displayName: String(v.displayName || v.username || '').trim(),
            role: String(v.role || 'user'),
            allowedPrograms: Array.isArray(v.allowedPrograms) ? v.allowedPrograms : ['revitalisasi', 'rehabilitasi', 'custom'],
            active: v.active !== false,
            avatarType: String(v.avatarType || 'male'),
            avatarBase64: String(v.avatarBase64 || ''),
          };
          const key = u.username.toLowerCase();
          if (!key) continue;
          const prev = mapByUname.get(key);
          if (!prev || (!prev.active && u.active)) mapByUname.set(key, u);
        }
      }
      return Array.from(mapByUname.values());
    }

    async login(username, password) {
      const uname = String(username || '').trim().toLowerCase();
      if (!uname || !password) throw new Error('Username dan kata sandi wajib diisi.');

      const userList = await this.fetchAllUsers();
      const hash = await hashPassword(password);
      const matches = userList.filter((u) => u.username.toLowerCase() === uname);
      if (!matches.length) throw new Error('Nama pengguna atau kata sandi salah.');

      const valid = matches.filter((u) => u.password === password || u.password === hash || u.password === '');
      if (!valid.length) throw new Error('Nama pengguna atau kata sandi salah.');

      const found = valid.find((u) => u.active) || valid[0];
      if (!found.active) throw new Error('Akun Anda masih menunggu persetujuan (ACC) Superadmin.');

      this.currentUser = { ...found, password };
      this.sessionKickedMessage = '';
      await this.loadUserWorkspaceFromIdb(this.currentUser);
      await this.claimActiveSession(this.currentUser);
      await this._saveAuthCfg();
      if (!this.isAdmin(this.currentUser)) {
        await this.syncFromCloud({ downloadMissingDrive: false });
      }
      this.startSessionHeartbeat();
      return this.currentUser;
    }

    async register({ displayName, username, password }) {
      const uname = String(username || '').trim();
      if (!uname || !password) throw new Error('Username dan kata sandi wajib diisi.');
      const newUser = {
        id: `usr-${Date.now()}`,
        username: uname,
        password,
        passwordHash: await hashPassword(password),
        displayName: String(displayName || uname).trim(),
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
        updatedAt: toLocalIsoString(),
      };
      await this._fbPut(`users/${payload.id}`, payload);
      this._appsPost({ action: 'upsertUser', user: payload }).catch(() => {});
      return payload;
    }

    async deleteUserCloud(userId) {
      await this._fbDelete(`users/${userId}`);
      this._appsPost({ action: 'deleteUser', userId }).catch(() => {});
    }

    async updateOwnProfile({ displayName, avatarType, avatarBase64 }) {
      if (!this.currentUser) return;
      if (displayName !== undefined) this.currentUser.displayName = displayName;
      if (avatarType !== undefined) this.currentUser.avatarType = avatarType;
      if (avatarBase64 !== undefined) this.currentUser.avatarBase64 = avatarBase64;
      await this._saveAuthCfg();
      await this.upsertUserCloud(this.currentUser);
    }

    async logout() {
      const u = this.currentUser;
      const tok = this.sessionToken;
      this.stopSessionHeartbeat();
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
      this.sessionKickedMessage = '';
      await this._saveAuthCfg();
    }

    // ---- Cloud Workspace Sync & Multi-Device Restore ----
    async downloadPhotoFromDrive(fileId) {
      if (!fileId) return '';
      if (this._driveCache.has(fileId)) return this._driveCache.get(fileId);
      const dl = await this._appsGet({ action: 'downloadPhoto', fileId });
      if (dl && dl.ok && dl.base64) {
        const dataUrl = `data:image/jpeg;base64,${dl.base64}`;
        this._driveCache.set(fileId, dataUrl);
        return dataUrl;
      }
      return '';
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
        const slotId = fileName.replace(/\.jpg$/i, '');
        if (val.deleted === true) {
          delete this.workspace.photos[mKey];
          continue;
        }
        const prev = this.workspace.photos[mKey] || {};
        this.workspace.photos[mKey] = {
          ...prev,
          scope,
          fileName,
          slotId,
          fp: val.fp || prev.fp || '',
          driveId: val.driveId || prev.driveId || '',
          updatedAt: val.updatedAt || prev.updatedAt || toLocalIsoString(),
          deleted: false,
        };
      }

      for (const [tKey, b64] of Object.entries(thumbs)) {
        if (!b64 || typeof b64 !== 'string') continue;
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

    async syncFromCloud({ downloadMissingDrive = false } = {}) {
      const u = this.currentUser;
      if (!u) return 0;
      const ws = await this._fbGet(`workspaces/${sanitizeKeyPart(u.id)}`).catch(() => null);
      if (!ws || typeof ws !== 'object') return 0;

      let photoUpdatedCount = this._applyWorkspacePayload(ws);
      if (downloadMissingDrive) {
        const missing = Object.entries(this.workspace.photos)
          .filter(([, p]) => !p.deleted && p.driveId && !p.thumbBase64 && !p.hdDataUrl);
        for (const [mKey, p] of missing.slice(0, 30)) {
          try {
            const dataUrl = await this.downloadPhotoFromDrive(p.driveId);
            if (dataUrl) {
              p.hdDataUrl = dataUrl;
              p.thumbBase64 = await global.SitePhoto.encodeThumbnailFromDataUrl(dataUrl);
              this.workspace.photos[mKey] = p;
              photoUpdatedCount++;
            }
          } catch (_) {}
        }
      }

      this.workspace.lastSyncedAt = ws.updatedAt || toLocalIsoString();
      await this.saveUserWorkspaceToIdb();
      this.initHistoryBaseline();
      return photoUpdatedCount;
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
        out.push({
          deviceId: devId,
          deviceName: devName,
          isCurrentDevice: devId === this.deviceId,
          updatedAt: String(v.updatedAt || ''),
          school: String((v.revitalisasi && v.revitalisasi.school) || (v.rehabilitasi && v.rehabilitasi.namaPekerjaan) || '-'),
          photoCount: Math.max(wp, th),
          rawWorkspace: v,
        });
      }
      out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return out;
    }

    async restoreDeviceBackup(rawWorkspace) {
      this.recordUndoCheckpoint();
      const count = this._applyWorkspacePayload(rawWorkspace);
      await this.saveUserWorkspaceToIdb();
      return count;
    }

    async fetchSubmissions({ onlyUserId = null } = {}) {
      const [rawSubs, rawDel] = await Promise.all([
        this._fbGet('submissions').catch(() => null),
        this._fbGet('deleted_submissions').catch(() => null),
      ]);
      const delSet = new Set(rawDel && typeof rawDel === 'object' ? Object.keys(rawDel) : []);
      const list = [];
      if (rawSubs && typeof rawSubs === 'object') {
        for (const [k, v] of Object.entries(rawSubs)) {
          if (!v || typeof v !== 'object') continue;
          const id = String(v.id || k);
          if (delSet.has(id)) continue;
          if (onlyUserId && v.userId !== onlyUserId) continue;
          list.push({ ...v, id });
        }
      }
      list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      return list;
    }

    async deleteSubmissionCloud(subId) {
      await this._fbDelete(`submissions/${subId}`);
      await this._fbPut(`deleted_submissions/${subId}`, { deletedAt: toLocalIsoString() });
    }

    async restoreSubmissionToLocal(sub) {
      if (!sub || !sub.payloadJson) return 0;
      this.recordUndoCheckpoint();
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
        if (p.mulai) this.switchRehabWeek(sub.weekNumber || p.minggu || 1, p.mulai);
        this.workspace.rehabilitasi = { ...defaultRehabProject(), ...clone(p), mulai: toLocalIsoString(mondayOf(p.mulai || new Date())) };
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
        if (p.mulai) this.switchRevitWeek(sub.weekNumber || p.minggu || 1, p.mulai);
        this.workspace.revitalisasi = {
          ...defaultRevitalisasiProject(this.revitConfig),
          ...clone(p),
          mulai: toLocalIsoString(mondayOf(p.mulai || new Date())),
          days: Array.from({ length: 7 }, (_, i) => normalizeRevitDay(p.days && p.days[i])),
        };
      }

      let count = 0;
      const thumbs = (p.photoThumbnails && typeof p.photoThumbnails === 'object') ? p.photoThumbnails : {};
      for (const [k, b64] of Object.entries(thumbs)) {
        if (!b64 || typeof b64 !== 'string') continue;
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
      for (const [k, driveId] of Object.entries(dMap)) {
        if (!driveId) continue;
        const slotId = k.replace(/\.(jpe?g|png)$/i, '');
        const fileName = `${slotId}.jpg`;
        const mKey = photoManifestKey(scope, fileName);
        this.workspace.photos[mKey] = {
          ...(this.workspace.photos[mKey] || {}),
          scope,
          fileName,
          slotId,
          driveId: String(driveId),
          deleted: false,
        };
      }

      await this.saveUserWorkspaceToIdb();
      return count;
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
      if (!u) throw new Error('Belum login.');
      if (!(await this.checkActiveSessionNow())) {
        throw new Error('Sesi sudah pindah ke perangkat lain.');
      }

      await this.saveUserWorkspaceToIdb();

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
          } catch (_) {}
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
      return true;
    }

    async pushSubmissionToAdmin({ programType, customProgramId = null, singleDayIndex = null, isRehabProgress = false, onStatus = null }) {
      const u = this.currentUser;
      if (!u) throw new Error('Belum login.');
      if (!(await this.checkActiveSessionNow())) throw new Error('Sesi sudah pindah ke perangkat lain.');

      let submissionId = '';
      let programName = '';
      let title = '';
      let weekNumber = 1;
      let scope = 'revit';
      let reportDate = new Date();
      let payloadJson = {};
      let customName = '';

      if (programType === 'dok_harian') {
        const dd = this.workspace.dailyDoc;
        programName = 'Dokumentasi Harian';
        title = dd.pekerjaan || 'Dokumentasi Harian';
        scope = 'daily_doc';
        reportDate = parseLocalDate(dd.tanggal);
        submissionId = `${u.id}_dok_harian_${dateKeyLocal(reportDate)}`;
        payloadJson = clone(dd);
      } else if (programType === '0_50_100') {
        const p0 = this.workspace.progress050100;
        programName = 'Dokumentasi 0% 50% 100%';
        title = p0.pekerjaan || 'Dokumentasi 0% 50% 100%';
        scope = 'p050100';
        reportDate = parseLocalDate(p0.tanggal);
        submissionId = `${u.id}_0_50_100_${dateKeyLocal(reportDate)}`;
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
          ? `${u.id}_rehab_progres_0_50_100_M${weekNumber}`
          : `${u.id}_rehab_M${weekNumber}${singleDayIndex != null ? `_H${singleDayIndex + 1}` : '_all'}`;
        payloadJson = clone(rh);
      } else if (programType === 'custom' && customProgramId) {
        const cp = (this.workspace.extras.customPrograms || []).find((x) => x.id === customProgramId);
        if (!cp) throw new Error('Program custom tidak ditemukan.');
        customName = cp.name;
        programName = cp.name;
        title = cp.institution || cp.name;
        weekNumber = Number((cp.customData && cp.customData.weekNumber) || 1);
        scope = `custom/${cp.id}`;
        reportDate = parseLocalDate(new Date());
        submissionId = `${u.id}_custom_${cp.id}_M${weekNumber}_all`;
        payloadJson = clone(cp);
      } else {
        const rv = this.workspace.revitalisasi;
        weekNumber = Number(rv.minggu || 1);
        programName = 'Revitalisasi';
        title = rv.school || 'Revitalisasi';
        scope = 'revit';
        const dIdx = singleDayIndex != null ? singleDayIndex : 0;
        reportDate = addDays(mondayOf(rv.mulai), dIdx);
        submissionId = `${u.id}_revit_M${weekNumber}${singleDayIndex != null ? `_H${singleDayIndex + 1}` : '_all'}`;
        payloadJson = clone(rv);
      }

      const today = parseLocalDate(new Date());
      if (reportDate < today && !title.startsWith('[Laporan Susulan]')) {
        title = `[Laporan Susulan] ${title}`;
      }

      const photoDriveMap = {};
      const dayFolderUrls = {};
      const photoThumbnails = {};
      const matchingPhotos = Object.entries(this.workspace.photos).filter(([, p]) => {
        if (p.deleted || p.scope !== scope) return false;
        // Sertakan selalu TTD Ketua & Pengawas saat kirim Revitalisasi!
        if (scope === 'revit' && (p.slotId === 'ttd_ketua' || p.slotId === 'ttd_pengawas')) return true;
        if (singleDayIndex == null) return true;
        if (programType === 'revitalisasi') return p.slotId.toUpperCase().startsWith(`H${singleDayIndex + 1}_`);
        if (programType === 'rehabilitasi' && !isRehabProgress) return p.slotId.toLowerCase().startsWith(`rehab_h${singleDayIndex + 1}_`);
        return true;
      });

      const safePrefix = title.replace(/[^\w-]+/g, '_').toUpperCase();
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
            ? `Rehabilitasi/Progres_0_50_100/${u.username}/Foto`
            : formatDriveHierarchy({ programType, customProgramName: customName, dt: pDate, username: u.username, subFolder: 'Foto' });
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
          } catch (_) {}
        } else if (p.driveId) {
          photoDriveMap[p.fileName] = p.driveId;
        }
        if (p.thumbBase64) photoThumbnails[p.slotId] = p.thumbBase64;
      }

      payloadJson.photoThumbnails = photoThumbnails;
      payloadJson.updatedByDeviceId = this.deviceId;
      payloadJson.updatedByDeviceName = this.deviceName;

      const sub = {
        id: submissionId,
        userId: u.id,
        username: u.username,
        displayName: u.displayName,
        programType,
        programName,
        title,
        weekNumber,
        updatedAt: toLocalIsoString(new Date()),
        payloadJson,
        photoDriveMap,
        dayFolderUrls,
        reportFileUrls: {},
        dayLabels: [formatDriveDayFolderName(reportDate)],
        summary: `Kirim dari iPhone PWA (${Object.keys(photoDriveMap).length || Object.keys(photoThumbnails).length} foto)`,
        deviceId: this.deviceId,
        deviceName: this.deviceName,
      };

      if (onStatus) onStatus('Mengirim laporan ke Firebase & Spreadsheet Admin...');
      await this.pushWorkspaceToCloud({ uploadPendingDrive: false, onStatus });
      await this._fbPut(`submissions/${submissionId}`, sub);
      await this._fbDelete(`deleted_submissions/${submissionId}`).catch(() => {});
      await this._appsPost({
        action: 'pushSubmission',
        clientUuid: `pwa_sub_${submissionId}_${Date.now()}`,
        submission: sub,
      }).catch(() => {});

      return sub;
    }
  }

  global.SiteApi = {
    SiteApiClient,
    HARI_NAMA,
    CUACA_NAMA,
    REVIT_ROOM_PRESETS,
    REHAB_PHOTO_PRESETS,
    clone,
    dateKeyLocal,
    parseLocalDate,
    mondayOf,
    addDays,
    toLocalIsoString,
    formatDisplayDateId,
    photoManifestKey,
    defaultDayReport,
    defaultRehabDay,
    defaultRevitalisasiProject,
    defaultRehabProject,
    defaultDailyDocProject,
    defaultDailyDocPage,
    defaultP050100Project,
    defaultP050Page,
    defaultCustomFreeData,
  };
})(window);
