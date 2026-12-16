# Laporan Harian PWA (iPhone / Safari) — Versi Fitur Penuh

Aplikasi Web PWA lengkap untuk **iPhone (Safari)** maupun browser desktop/Android yang tersinkron 100% dengan Firebase Realtime Database, Google Drive, dan **APK Android `v1.0.11+14`**.

## Fitur Lengkap yang Sudah Disamakan dengan APK Android
- **Revitalisasi**: Hero summary (Hari Lengkap, Foto GPS, Jumlah Ruang), **Tanda Tangan Digital (TTD Ketua P2SP Kiri & TTD Pengawas Kanan)** dengan kanvas gores jari + upload gambar + mode Kosongkan/Reset Bawaan, **Kelola Ruang & 4 Preset Template Ruang**, Arsip Otomatis antar Minggu (`Period Switcher`), Data Harian lengkap (Pekerja CRUD, Alat & Bahan + tambah master, Cuaca multi-rentang, Kegiatan `{text, volume, unit, note}` + Salin Hari Lain), Foto dikelompokkan per Ruang, Undo/Redo, Backup/Restore `.json`, Cetak PDF & Unduh Excel (`.xls`), serta Kirim 1 Hari / 1 Minggu ke Admin.
- **Rehabilitasi**: Identitas SPK lengkap, Bobot Pekerjaan & Kemajuan Mingguan, Harian lengkap (Libur, Salin Hari, Pekerja, Bahan, Alat, Kegiatan, Cuaca, Catatan, 3 Preset Foto), Progres 0%/50%/100% + Tahap Kustom, Arsip Minggu, Cetak PDF / Excel, dan Kirim ke Admin.
- **Dokumentasi Harian & Dokumentasi 0% 50% 100%**: Arsip otomatis per tanggal, edit 3 header kolom bebas, Tambah/Hapus Halaman & Titik, Caption & Catatan foto, Cetak PDF / Excel, Kirim ke Admin.
- **Program Custom**: Buat program baru (Tabel & Foto Bebas / Revitalisasi / Rehabilitasi), edit kolom & baris dinamis, slot foto kustom, Ekspor & Kirim ke Admin.
- **Pulihkan Data Multi-Perangkat, Profil/Avatar, & Mode Admin/Superadmin**: Pantau kiriman real-time, galeri foto HD Drive, ACC/kelola akun user, serta aturan **1 Akun = 1 HP Aktif**.

## Cara Update Vercel (Tanpa Hapus Deploy!)
Karena proyek Vercel sudah terhubung ke GitHub (`master`), untuk mengupdate versi terbaru di link Vercel yang sama **tidak perlu hapus deploy**:
```bat
git add pwa && git commit -m "feat: samakan fitur lengkap PWA dengan aplikasi Android" && git push origin master
```
Vercel akan otomatis mem-build ulang link `https://...vercel.app` Anda dalam ~10 detik! File `vercel.json` dan `sw.js` (`v2`) juga memastikan iPhone Safari langsung memuat pembaruan terbaru.
