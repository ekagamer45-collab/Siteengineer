# Laporan Harian PWA (iPhone / Safari)

Aplikasi Web PWA ringan untuk pelaksana lapangan pengguna **iPhone (Safari)** agar dapat mengisi laporan dan mengirim foto ber-GPS langsung ke Firebase Realtime Database & Google Drive proyek **SiteReport Pro**, terhubung otomatis dengan **APK Android Admin (`v1.0.11+14`)**.

## Fitur Utama
- **Gratis 100% & Permanen di Home Screen iPhone** (tanpa kabel, tanpa expired 7 hari, tanpa Apple Developer \$99/tahun).
- **Sistem 1 Akun = 1 HP Aktif**: selaras dengan `/workspace_sessions/<userId>` pada APK Android terbaru. Jika akun yang sama login di iPhone atau Android lain, sesi lama otomatis terputus tanpa menimpa data.
- **Tanggal Terkunci**: tanggal Revitalisasi, Rehabilitasi, Dokumentasi Harian, dan Dokumentasi 0% 50% 100% disimpan persis sesuai tanggal lokal (`YYYY-MM-DD`).
- **Kamera GPS + Stempel Watermark**: memotret dari kamera iPhone dengan watermark proyek, koordinat GPS, alamat, dan waktu, lalu menyinkronkan thumbnail ke Firebase & foto HD ke Google Drive.
- **Kirim ke Admin**: laporan dari iPhone langsung masuk ke daftar Admin di APK Android untuk di-cek dan diekspor menjadi Excel/PDF.

## Cara Meng-online-kan (Gratis, ~1 Menit)
Safari iPhone mewajibkan **HTTPS** agar kamera, GPS, dan *Add to Home Screen* aktif:
1. Buka dashboard **Cloudflare Pages** (https://pages.cloudflare.com) atau **Netlify Drop** (https://app.netlify.com/drop) dari browser Windows.
2. Login gratis, lalu **drag-and-drop folder `pwa/` ini** (atau hubungkan ke folder/branch GitHub).
3. Anda langsung mendapatkan link **`https://...`** permanen.

## Cara Install di iPhone Klien
1. Kirim link `https://...` tersebut lewat WhatsApp ke klien iPhone.
2. Minta klien membuka link langsung lewat aplikasi browser **Safari** *(bukan browser bawaan di dalam WhatsApp)*.
3. Ketuk tombol **Bagikan (Share ⬆️)** -> pilih **Add to Home Screen** *(Tambah ke Layar Utama)*.
4. Ikon **Laporan Harian** akan terpasang permanen di layar utama iPhone seperti aplikasi biasa.
