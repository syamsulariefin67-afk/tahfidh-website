# Sistem Ketahfidhan

Website dan API Sistem Ketahfidhan berjalan di SvelteKit. Halaman dibuat dengan Svelte dan Tailwind, setiap menu memiliki route tersendiri di bawah `/app`, dan data aplikasi disimpan di MySQL/MariaDB.

Perilaku menu prototype React dipindahkan ke SvelteKit: pembatasan peran, grup sidebar, pencarian, header, tema, logout, dan halaman placeholder mengikuti `../Konsep-Menu-Aplikasi-Prototype.md`. Gaya visual tetap mengikuti desain SvelteKit. Fitur data dan operasional yang sudah dibangun tetap memakai rincian sumber di `../Konsep-Ketahfidhan/` dan `../Konsep-Tambahan/`, termasuk aturan sesi tasmi' terbaru.

## Menjalankan lokal

Gunakan Node.js 22.5 atau lebih baru. Jalankan MySQL dari XAMPP sebelum membuka website.

```sh
npm install
npm run db:import-sqlite
npm run dev
```

Konfigurasi bawaan memakai `root` tanpa sandi, host `127.0.0.1`, port `3306`, dan database `app_ketahfidhan`. Jika perlu, salin `.env.example` menjadi `.env` lalu ubah `DATABASE_URL`. Website membuat database dan tabel yang belum ada saat API pertama kali dipakai.

`npm run db:import-sqlite` membaca file SQLite sumber dalam mode hanya-baca lalu menyalin datanya ke MySQL. Baris yang sudah ada dilewati berdasarkan kunci database, dan tidak ada baris MySQL yang dihapus. Lokasi sumber bawaan adalah `../ketahfidhan-app/data/ketahfidhan.db`; atur `SQLITE_PATH` jika file sumber berada di lokasi lain.

`npm run seed` hanya diperlukan untuk menyiapkan fondasi dan akun awal pada database kosong. Jangan jalankan seed setelah impor kecuali memang ingin menambahkan akun administrator bawaan.

Login pengguna memakai NIA (`orang.id`), bukan username atau email. Akun sistem bawaan: Super Admin `99000001` (username `Sup.Admin`), Admin `88000001` (username `Admin`), dan Sekretaris `77000001` (username `Sekretaris`); khusus akun sistem, login boleh memakai NIA atau username tersebut. Sandi awal akun yang baru dibuat atau direset adalah `password123` dan wajib diganti saat login pertama; setelah diganti, sandi tidak lagi ditampilkan di aplikasi.

## Halaman

Halaman aplikasi tersedia sebagai route SvelteKit: Beranda, Asatidz (termasuk tab Staf BMTK), Santri, Kelompok Tasmi', Setoran Harian, Roling, Rekap BMTK, Alihkan, Koreksi Posisi, Pengaturan, Akun Saya, Kalender Pendidikan, UHQ, UHQ Non-Formal, Target UHQ, Hasil UHQ, Rubrik Mid, Target Santri, Hasil & Raport, dan Evaluasi. Tautan lama Pantau Input diarahkan ke Rekap BMTK.
