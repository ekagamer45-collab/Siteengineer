# SiteReport Pro — Laporan Harian PWA (iPhone / Safari & Web)

Aplikasi Web PWA lengkap yang disetarakan **100% fitur, tampilan, alur, dan format ekspor** dengan aplikasi Android Flutter **SiteReport Pro `v1.0.11+14`**, tersinkron penuh ke Firebase Realtime Database, Google Drive, dan Google Spreadsheet (`Siteengineer`), serta bekerja 100% offline tanpa CDN eksternal.

## Fitur Utama (Setara 100% APK Android)
- **Login, Profil & RBAC Ketat**: Layar login gradient corporate navy + logo, tampil/sembunyi sandi, Lupa Sandi, Daftar Akun + konfirmasi sandi, fallback login bertingkat, biodata & avatar vektor pria/wanita + crop foto profil 1:1, serta pemisahan penuh **Pelaksana (`allowedPrograms`)**, **Admin Monitoring (2 tab)**, dan **Superadmin Panel (3 tab)**.
- **Dashboard m-Laporan**: Header melengkung, grid cepat 3+2 warna aksen Android, Pengingat Tugas Hari Ini (Revitalisasi + Rehabilitasi + status terkirim Cloud), Antrean Offline (`pendingSyncQueue`), Ekspor Langsung & Duplikat ke Custom, Uji Prototype, serta Ganti HP / Pulihkan Multi-Perangkat & Snapshot Lokal.
- **Revitalisasi**: Hero summary, 7 kartu hari + ekspor cepat, Period Switcher kanonik (`W_yyyy-MM-dd`), Data Harian (batas resmi 10 pekerja/alat/kegiatan/cuaca, 14 material, hapus item master, cuaca berwarna berantai, pemilih selektif kegiatan kemarin), Kelola Ruang (urut naik/turun, 4/2/1 tampak, Simpan Template Saya, Append vs Replace), TTD Digital transparan & bawaan template, Backup/Restore **`.zip` kompatibel Android**, serta PDF/Print & **Excel `.xlsx` asli** multi-sheet berfoto.
- **Rehabilitasi**: Hero Realisasi/Rencana/Deviasi, Pratinjau & **Grafik Kurva S SVG**, 7 kartu hari, Harian lengkap (Libur, CRUD pekerja/alat/bahan+ditolak/kegiatan), Bobot 8 field dengan hitung ulang otomatis `bobotRencana`, Progres 0/50/100% **2 mode** (`Per Titik` 3 kolom & `Per Tahap`), 23 field SPK, serta **7 tipe ekspor PDF/Print & `.xlsx` asli** (Cover, Rekap, Time Schedule + Kurva S, Kemajuan Fisik, Harian, Dok Harian, 0/50/100%, Gabungan `0_50_100-Pengawas`, Batch 3 Dokumen).
- **Dokumentasi Harian & Dokumentasi 0% 50% 100%**: Grid 3 kolom `16:9`, lencana GPS, Period Switcher, reset header non-destruktif, serta PDF A4 Landscape Times Roman & `.xlsx` asli.
- **Program Custom**: Isolasi penuh untuk template Revitalisasi/Rehabilitasi, **Impor Struktur Excel (`.xlsx`)**, edit/hapus kolom & baris, serta PDF campuran Landscape+Portrait & `.xlsx` asli.
- **Kamera Live, Crop Manual & Pengiriman Terpusat**: Kamera 4:3/16:9/slot aspect tanpa bocor memori, Bingkai 4:3 + Grid 3×3 + Torch + GPS Lock Gate (`±X m`), Crop Manual interaktif (pan/zoom `1×–5×` + Fit Asli), serta modal Kirim Laporan terpusat yang otomatis menyusun & mengunggah `.xlsx` + `.pdf` + Foto HD ke Drive.
- **Admin & Superadmin Panel**: Polling 4 detik real-time, notifikasi popup + lonceng, Monitoring Kiriman Hari Ini, filter cari tanpa hilang fokus, **Mode Periksa Admin** langsung di editor + Perbaiki Foto Drive, Galeri Foto HD swipe/zoom, Ubah Info, Ekspor Mode Canva semua modul, Kelola Akun & `allowedPrograms`, serta Rapikan Folder Drive & Spreadsheet.

## Cara Update Vercel
```bat
git add pwa && git commit -m "feat: kesetaraan 100% PWA dengan Android SiteReport Pro" && git push origin master
```
Service Worker (`sw.js` `sitereport-pwa-v5`) otomatis memperbarui cache offline seluruh aset saat halaman dimuat ulang.
