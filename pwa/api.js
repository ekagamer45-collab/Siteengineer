/* Backend & Storage engine PWA — kompatibel 100% dengan Android APK v1.0.11+14 */
(function (global) {
  'use strict';

  const DEFAULT_APPS_SCRIPT_URL =
    'https://script.google.com/macros/s/AKfycbxobV4IrNMS2xXqkkIUcpJnm4dmxJ76T-1AiEw2tu55DtZruVWzsrQoUiIxR-NcIVQZ/exec';
  const DEFAULT_FIREBASE_DB_URL =
    'https://siteenginner-default-rtdb.asia-southeast1.firebasedatabase.app';

  const DB_NAME = 'siteengineer_pwa_db';
  const DB_VERSION = 1;
  const HARI_NAMA = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  const BULAN_NAMA = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];

  function pad2(n) {
    return String(n).padStart(2, '0');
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
      if (m) {
        return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      }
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
    const jsDay = dt.getDay(); // 0=Minggu, 1=Senin..6=Sabtu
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

  function formatDriveHierarchy({ programType, dt, username, subFolder = 'Foto' }) {
    const prog = programType === 'rehabilitasi'
      ? 'Rehabilitasi'
      : programType === 'dok_harian'
        ? 'Dokumentasi_Harian'
        : programType === '0_50_100'
          ? 'Dokumentasi_0_50_100'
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

  // Fallback pure-JS SHA-256 jika testing lewat HTTP non-HTTPS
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
    return [h0, h1, h2, h3, h4, h5, h6, h7]
      .map((x) => (x >>> 0).toString(16).padStart(8, '0'))
      .join('');
  }

  async function hashPassword(raw) {
    const input = `SiteReportPro::v2::${raw}`;
    if (global.crypto && global.crypto.subtle) {
      try {
        const buf = await global.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
        return Array.from(new Uint8Array(buf))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      } catch (_) {}
    }
    return sha256FallbackHex(input);
  }

  // IndexedDB wrapper + timeout 1000ms & fallback localStorage (aman di Safari Private Mode / WebView)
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
        if (!done) {
          done = true;
          _idbBroken = true;
          reject(new Error('IDB timeout'));
        }
      }, 1000);
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('kv')) {
            db.createObjectStore('kv');
          }
        };
        req.onsuccess = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(req.result);
        };
        req.onerror = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          reject(req.error || new Error('IDB error'));
        };
        req.onblocked = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          reject(new Error('IDB blocked'));
        };
      } catch (err) {
        if (!done) {
          done = true;
          clearTimeout(timer);
          reject(err);
        }
      }
    });
  }

  async function idbGet(key, fallback = null) {
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        let done = false;
        const t = setTimeout(() => {
          if (!done) { done = true; resolve(lsGet(key, fallback)); }
        }, 1000);
        const tx = db.transaction('kv', 'readonly');
        const req = tx.objectStore('kv').get(key);
        req.onsuccess = () => {
          if (done) return;
          done = true;
          clearTimeout(t);
          resolve(req.result !== undefined ? req.result : lsGet(key, fallback));
        };
        req.onerror = () => {
          if (done) return;
          done = true;
          clearTimeout(t);
          resolve(lsGet(key, fallback));
        };
      });
    } catch (_) {
      return lsGet(key, fallback);
    }
  }

  async function idbSet(key, val) {
    lsSet(key, val);
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        let done = false;
        const t = setTimeout(() => {
          if (!done) { done = true; resolve(true); }
        }, 1000);
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(val, key);
        tx.oncomplete = () => {
          if (done) return;
          done = true;
          clearTimeout(t);
          resolve(true);
        };
        tx.onerror = () => {
          if (done) return;
          done = true;
          clearTimeout(t);
          resolve(false);
        };
      });
    } catch (_) {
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
    return [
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
    ];
  }

  function defaultDayReport() {
    return {
      workers: [{ name: 'Tukang', count: 0 }, { name: 'Pekerja', count: 0 }],
      tools: [],
      materials: [],
      weather: [-1, -1, -1, -1],
      weatherCondition: -1,
      weatherStart: '07:00',
      weatherEnd: '16:00',
      weatherPeriods: [],
      acts: [],
    };
  }

  function defaultRevitalisasiProject() {
    return {
      school: 'SDN BAKALAN',
      npsn: '',
      kab: 'Mojokerto',
      prov: 'Jawa Timur',
      ketua: '',
      pengawas: '',
      minggu: 1,
      bulan: 1,
      mulai: toLocalIsoString(mondayOf(new Date())),
      toolsMaster: [],
      materialsMaster: [],
      days: Array.from({ length: 7 }, () => defaultDayReport()),
      allowGallery: true,
      photoMeta: {},
      rooms: defaultRooms(),
      sigKetuaMode: 'default',
      sigPengawasMode: 'default',
    };
  }

  function defaultRehabProject() {
    return {
      instansi: 'PEMERINTAH KOTA MOJOKERTO\nSATUAN POLISI PAMONG PRAJA',
      namaPekerjaan: 'BELANJA MODAL BANGUNAN GEDUNG KANTOR - BIAYA PENGAWASAN TEKNIS KONSTRUKSI',
      lokasi: 'KOTA MOJOKERTO',
      tahun: '2026',
      minggu: 1,
      bulan: 1,
      totalMinggu: 11,
      mulai: toLocalIsoString(mondayOf(new Date())),
      sections: [],
      days: Array.from({ length: 7 }, () => ({
        workers: [{ name: 'Tukang', count: 0 }, { name: 'Pekerja', count: 0 }],
        materials: [],
        tools: [],
        activities: [],
        cuacaBaik: '08.00 WIB - 16.00 WIB',
        cuacaHujan: '-',
        catatan: '',
        isLibur: false,
      })),
      photoLabels: [
        'Dokumentasi Foto 1 (0% / Awal)',
        'Dokumentasi Foto 2 (Pelaksanaan)',
        'Dokumentasi Foto 3 (50% / Tengah)',
        'Dokumentasi Foto 4 (Pelaksanaan)',
        'Dokumentasi Foto 5 (100% / Selesai)',
        'Dokumentasi Foto 6 (Tambahan)',
      ],
      photoLabels0: [
        'Kondisi Awal Lahan 1 (0%)',
        'Batas Tapak & Pengukuran (0%)',
        'Kondisi Lahan Samping Kiri (0%)',
        'Kondisi Lahan Samping Kanan (0%)',
        'Akses Masuk & Lokasi Proyek (0%)',
        'Dokumentasi Titik Nol Lahan (0%)',
      ],
      photoLabels50: [
        'Pekerjaan Galian & Pondasi (50%)',
        'Pekerjaan Pembesian & Bekisting (50%)',
        'Pekerjaan Cor Struktur Kolom (50%)',
        'Pekerjaan Pasangan Dinding Bata (50%)',
        'Pekerjaan Rangka Atap/Plafon (50%)',
        'Pekerjaan Utilitas & Pemipaan (50%)',
      ],
      photoLabels100: [
        'Tampak Depan Bangunan Selesai (100%)',
        'Tampak Samping Bangunan Selesai (100%)',
        'Tampak Belakang Bangunan Selesai (100%)',
        'Interior Ruang Utama Selesai (100%)',
        'Finishing Detail & Kerapian (100%)',
        'Serah Terima / Pembersihan Akhir (100%)',
      ],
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

  function createEmptyWorkspace() {
    return {
      revitalisasi: defaultRevitalisasiProject(),
      rehabilitasi: defaultRehabProject(),
      dailyDoc: defaultDailyDocProject(),
      progress050100: defaultP050100Project(),
      photos: {}, // manifestKey -> { scope, fileName, slotId, thumbBase64, hdDataUrl?, driveId?, fp, updatedAt, deleted }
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
    }

    onSessionKicked(cb) {
      this._listeners.add(cb);
      return () => this._listeners.delete(cb);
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
      }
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
      const clean = path.replace(/^\/+/, '');
      return `${this.firebaseDbUrl}/${clean}.json`;
    }

    async _fbGet(path) {
      const resp = await fetch(this._fbUrl(path));
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const raw = await resp.json();
      return desanitizeFromFirebase(raw);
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
      // Content-Type: text/plain mencegah preflight CORS sambil tetap terbaca JSON.parse(e.postData.contents) di Google Apps Script!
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

    _userIdbKey(user) {
      const key = sanitizeKeyPart((user && (user.username || user.id)) || 'anon').toLowerCase();
      return `ws_${key}`;
    }

    async loadUserWorkspaceFromIdb(user) {
      const saved = await idbGet(this._userIdbKey(user));
      this.workspace = saved ? { ...createEmptyWorkspace(), ...saved } : createEmptyWorkspace();
      return this.workspace;
    }

    async saveUserWorkspaceToIdb() {
      if (!this.currentUser) return;
      await idbSet(this._userIdbKey(this.currentUser), this.workspace);
    }

    startSessionHeartbeat() {
      this.stopSessionHeartbeat();
      if (!this.currentUser || this._isAdmin(this.currentUser)) return;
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

    _isAdmin(u) {
      const r = String((u && u.role) || '').toLowerCase();
      return r === 'admin' || r === 'superadmin';
    }

    async claimActiveSession(user) {
      if (!user || this._isAdmin(user)) return true;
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
      if (!u || this._isAdmin(u)) return true;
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

    async login(username, password) {
      const uname = String(username || '').trim().toLowerCase();
      if (!uname || !password) throw new Error('Username dan kata sandi wajib diisi.');

      const rawUsers = await this._fbGet('users');
      const userList = [];
      if (rawUsers && typeof rawUsers === 'object') {
        for (const [k, v] of Object.entries(rawUsers)) {
          if (v && typeof v === 'object') {
            userList.push({
              ...v,
              id: v.id || k,
              username: String(v.username || '').trim(),
              password: String(v.password || v.passwordHash || '').trim(),
              active: v.active !== false,
            });
          }
        }
      }

      const hash = await hashPassword(password);
      const matches = userList.filter((u) => u.username.toLowerCase() === uname);
      if (!matches.length) throw new Error('Nama pengguna atau kata sandi salah.');

      const valid = matches.filter((u) => u.password === password || u.password === hash || u.password === '');
      if (!valid.length) throw new Error('Nama pengguna atau kata sandi salah.');

      const found = valid.find((u) => u.active) || valid[0];
      if (!found.active) {
        throw new Error('Akun Anda masih menunggu persetujuan (ACC) Superadmin.');
      }

      this.currentUser = {
        id: found.id,
        username: found.username,
        displayName: found.displayName || found.username,
        role: found.role || 'user',
        allowedPrograms: found.allowedPrograms || ['revitalisasi', 'rehabilitasi', 'custom'],
        active: found.active,
        password,
      };
      this.sessionKickedMessage = '';
      await this.loadUserWorkspaceFromIdb(this.currentUser);
      await this.claimActiveSession(this.currentUser);
      await this._saveAuthCfg();
      await this.syncFromCloud({ downloadMissingDrive: false });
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
      try {
        await this._appsPost({ action: 'registerUser', user: newUser });
      } catch (_) {}
      return newUser;
    }

    async logout() {
      const u = this.currentUser;
      const tok = this.sessionToken;
      this.stopSessionHeartbeat();
      await this.saveUserWorkspaceToIdb();
      if (u && !this._isAdmin(u) && tok) {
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

    async syncFromCloud({ downloadMissingDrive = false } = {}) {
      const u = this.currentUser;
      if (!u) return 0;
      const ws = await this._fbGet(`workspaces/${sanitizeKeyPart(u.id)}`).catch(() => null);
      if (!ws || typeof ws !== 'object') return 0;

      if (ws.revitalisasi && typeof ws.revitalisasi === 'object') {
        const rev = ws.revitalisasi;
        this.workspace.revitalisasi = {
          ...defaultRevitalisasiProject(),
          ...rev,
          mulai: toLocalIsoString(mondayOf(rev.mulai || new Date())),
          days: Array.from({ length: 7 }, (_, i) => ({
            ...defaultDayReport(),
            ...(Array.isArray(rev.days) && rev.days[i] ? rev.days[i] : {}),
          })),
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
            ...defReh.days[i],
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
          colHeaders: Array.isArray(p0.colHeaders) && p0.colHeaders.length === 3
            ? p0.colHeaders
            : ['DOKUMENTASI 0%', 'DOKUMENTASI 50%', 'DOKUMENTASI 100%'],
          pages: Array.isArray(p0.pages) && p0.pages.length > 0 ? p0.pages : [defaultP050Page(1)],
          photoMeta: p0.photoMeta || {},
        };
      }

      this.workspace.extras = {
        customPrograms: Array.isArray(ws.customPrograms) ? ws.customPrograms : [],
        archivedWeeksRevit: ws.archivedWeeksRevit || {},
        archivedWeeksRehab: ws.archivedWeeksRehab || {},
        archivedDatesDailyDoc: ws.archivedDatesDailyDoc || {},
        archivedDates050100: ws.archivedDates050100 || {},
      };

      const manifest = (ws.workspacePhotos && typeof ws.workspacePhotos === 'object') ? ws.workspacePhotos : {};
      const thumbs = (ws.photoThumbnails && typeof ws.photoThumbnails === 'object') ? ws.photoThumbnails : {};

      // Proses tombstone delete dan driveId dari Cloud
      let photoUpdatedCount = 0;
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

      // Masukkan thumbnail inline Cloud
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
        photoUpdatedCount++;
      }

      if (downloadMissingDrive) {
        const missing = Object.entries(this.workspace.photos)
          .filter(([, p]) => !p.deleted && p.driveId && !p.thumbBase64 && !p.hdDataUrl);
        for (const [mKey, p] of missing.slice(0, 24)) {
          try {
            const dl = await this._appsGet({ action: 'downloadPhoto', fileId: p.driveId });
            if (dl && dl.ok && dl.base64) {
              const dataUrl = `data:image/jpeg;base64,${dl.base64}`;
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
      return photoUpdatedCount;
    }

    async uploadPhotoToDrive({ scope, slotId, hdBase64, folderOverride, fileNameOverride }) {
      const u = this.currentUser;
      if (!u || !hdBase64) return '';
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

      // Upload foto yang belum punya driveId ke Google Drive terlebih dahulu (max batch 2)
      if (uploadPendingDrive) {
        const pending = Object.entries(this.workspace.photos)
          .filter(([, p]) => !p.deleted && !p.driveId && p.hdDataUrl);
        for (let i = 0; i < pending.length; i++) {
          if (!(await this.checkActiveSessionNow())) {
            throw new Error('Sesi sudah pindah ke perangkat lain.');
          }
          const [mKey, p] = pending[i];
          if (onStatus) onStatus(`Mengunggah foto ${i + 1}/${pending.length} ke Google Drive...`);
          try {
            const b64 = String(p.hdDataUrl).split(',')[1] || '';
            const up = await this.uploadPhotoToDrive({
              scope: p.scope,
              slotId: p.slotId,
              hdBase64: b64,
            });
            if (up && up.fileId) {
              p.driveId = up.fileId;
              p.updatedAt = toLocalIsoString();
              this.workspace.photos[mKey] = p;
            }
          } catch (_) {}
        }
      }

      if (onStatus) onStatus('Menyimpan workspace ke Firebase...');

      // Bangun workspacePhotos manifest & photoThumbnails Persis skema Android
      const workspacePhotos = {};
      const photoThumbnails = {};
      let thumbBytes = 0;
      const MAX_THUMBS = 120;
      const MAX_BYTES = 900 * 1024;

      const entries = Object.entries(this.workspace.photos);
      for (const [mKey, p] of entries) {
        if (p.deleted) {
          workspacePhotos[mKey] = {
            fp: '',
            updatedAt: p.updatedAt || toLocalIsoString(),
            deleted: true,
          };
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

    async pushSubmissionToAdmin({ programType, singleDayIndex = null, isRehabProgress = false, onStatus = null }) {
      const u = this.currentUser;
      if (!u) throw new Error('Belum login.');
      if (!(await this.checkActiveSessionNow())) {
        throw new Error('Sesi sudah pindah ke perangkat lain.');
      }

      let submissionId = '';
      let programName = '';
      let title = '';
      let weekNumber = 1;
      let scope = 'revit';
      let reportDate = new Date();
      let payloadJson = {};

      if (programType === 'dok_harian') {
        const dd = this.workspace.dailyDoc;
        programName = 'Dokumentasi Harian';
        title = dd.pekerjaan || 'Dokumentasi Harian';
        scope = 'daily_doc';
        reportDate = parseLocalDate(dd.tanggal);
        submissionId = `${u.id}_dok_harian_${dateKeyLocal(reportDate)}`;
        payloadJson = JSON.parse(JSON.stringify(dd));
      } else if (programType === '0_50_100') {
        const p0 = this.workspace.progress050100;
        programName = 'Dokumentasi 0% 50% 100%';
        title = p0.pekerjaan || 'Dokumentasi 0% 50% 100%';
        scope = 'p050100';
        reportDate = parseLocalDate(p0.tanggal);
        submissionId = `${u.id}_0_50_100_${dateKeyLocal(reportDate)}`;
        payloadJson = JSON.parse(JSON.stringify(p0));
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
        payloadJson = JSON.parse(JSON.stringify(rh));
      } else {
        const rv = this.workspace.revitalisasi;
        weekNumber = Number(rv.minggu || 1);
        programName = 'Revitalisasi';
        title = rv.school || 'Revitalisasi';
        scope = 'revit';
        const dIdx = singleDayIndex != null ? singleDayIndex : 0;
        reportDate = addDays(mondayOf(rv.mulai), dIdx);
        submissionId = `${u.id}_revit_M${weekNumber}${singleDayIndex != null ? `_H${singleDayIndex + 1}` : '_all'}`;
        payloadJson = JSON.parse(JSON.stringify(rv));
      }

      const today = parseLocalDate(new Date());
      if (reportDate < today && !title.startsWith('[Laporan Susulan]')) {
        title = `[Laporan Susulan] ${title}`;
      }

      // Kumpulkan foto untuk modul / hari terkait & unggah HD ke Google Drive
      const photoDriveMap = {};
      const dayFolderUrls = {};
      const photoThumbnails = {};
      const matchingPhotos = Object.entries(this.workspace.photos).filter(([, p]) => {
        if (p.deleted || p.scope !== scope) return false;
        if (singleDayIndex == null) return true;
        if (programType === 'revitalisasi') {
          return p.slotId.toUpperCase().startsWith(`H${singleDayIndex + 1}_`);
        }
        if (programType === 'rehabilitasi' && !isRehabProgress) {
          return p.slotId.toLowerCase().startsWith(`rehab_h${singleDayIndex + 1}_`);
        }
        return true;
      });

      const safePrefix = title.replace(/[^\w-]+/g, '_').toUpperCase();
      for (let i = 0; i < matchingPhotos.length; i++) {
        const [mKey, p] = matchingPhotos[i];
        const b64 = p.hdDataUrl ? String(p.hdDataUrl).split(',')[1] || '' : '';
        if (b64) {
          if (onStatus) onStatus(`Mengunggah foto laporan (${i + 1}/${matchingPhotos.length}) ke Google Drive...`);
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
            : formatDriveHierarchy({ programType, dt: pDate, username: u.username, subFolder: 'Foto' });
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
        if (p.thumbBase64) {
          photoThumbnails[p.slotId] = p.thumbBase64;
        }
      }

      payloadJson.photoThumbnails = photoThumbnails;
      payloadJson.updatedByDeviceId = this.deviceId;
      payloadJson.updatedByDeviceName = this.deviceName;

      const dayLabels = (singleDayIndex != null)
        ? [formatDriveDayFolderName(reportDate)]
        : [formatDriveDayFolderName(reportDate)];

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
        dayLabels,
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
    dateKeyLocal,
    parseLocalDate,
    mondayOf,
    addDays,
    toLocalIsoString,
    formatDisplayDateId,
    photoManifestKey,
    defaultDailyDocPage,
    defaultP050Page,
  };
})(window);
