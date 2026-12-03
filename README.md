# KuisKilat – Kuis Live (ala Kahoot/Quizizz)

Aplikasi kuis real-time dengan 3 peran: **Admin**, **Guru**, **Pemain**.
Server Node.js murni (tanpa `npm install`), data tersimpan di `data/db.json`.

## Menjalankan
1. Pasang Node.js 16+ (https://nodejs.org)
2. Di folder ini jalankan: `node server.js`  (opsional: `PORT=8080 node server.js`)
3. Buka http://localhost:3000

Akun awal (SEGERA ganti password lewat Admin > Pengguna > Reset PW):
- Admin: `admin` / `admin123`
- Guru : `guru` / `guru123`

## Peran
- **Admin**: kelola pengguna (tambah, ubah peran, nonaktifkan, reset password, hapus), lihat statistik, semua kuis dan laporan.
- **Guru**: buat/ubah/hapus kuis, mulai game (dapat PIN 6 angka), kendalikan soal, lihat laporan skor.
- **Pemain**: gabung dengan PIN (boleh tamu, atau daftar akun untuk menyimpan riwayat).

## Alur game
Guru: Kuis > Mulai game > bagikan PIN > Mulai > Tampilkan jawaban / Soal berikutnya.
Pemain: buka alamat server > masukkan PIN + nama panggilan > jawab. Skor = 600-1000 poin
(makin cepat makin tinggi) + bonus beruntun.

## Dipakai di kelas (jaringan lokal)
Jalankan di laptop guru, lalu pemain membuka `http://IP-LAPTOP:3000` (cek IP dengan `ipconfig` / `ifconfig`).
Untuk internet publik, deploy ke VPS/Render/Railway dan pasang HTTPS (mis. lewat Nginx/Caddy).

## Struktur
- `server.js`  : API REST + SSE real-time, autentikasi (scrypt), penyimpanan JSON
- `public/`    : antarmuka (index.html, style.css, app.js)
- `data/db.json` : dibuat otomatis

## Catatan keamanan
Password di-hash (scrypt). Belum ada pembatasan percobaan login; pasang di belakang reverse proxy
bila dipakai publik. Pendaftaran publik hanya menghasilkan peran Pemain.
