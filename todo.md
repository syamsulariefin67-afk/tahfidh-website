# Migrasi tech stack

- [x] Login
- [x] Ganti sandi
- [x] Beranda dan navigasi
- [x] Data induk
- [x] Operasional ketahfidhan
- [x] UHQ dan penilaian
- [x] Rekap dan laporan
- [x] Pengaturan dan akun
- [ ] Pengujian migrasi
  - [x] Halaman login dan pengalihan sesi untuk seluruh 25 rute aplikasi
  - [ ] Alur data dan aksi tiap menu

# Mutasi aplikasi referensi Google Apps Script

- [x] Tambahkan menu Pengguna, Pantau Input, Tutup Mid, dan Diagnosa
- [x] Hubungkan Pantau Input, Tutup Mid, dan Diagnosa ke endpoint lokal yang sudah tersedia
- [x] Selaraskan label Periode & Kalender, Hasil Periode, Raport Ketahfidhan, dan Roling Mursyid
- [ ] Cocokkan tampilan serta alur detail dengan aplikasi referensi
- [ ] Uji alur kerja seluruh menu dengan sesi pengguna

# Pencocokan PRD Ketahfidhan

- [x] Periode Semester memilih Mid yang disertakan; target Semester menjumlahkan target Mid terkait
- [x] Penerbitan raport mensyaratkan periode disetujui, semua narasi disetujui, dan UHQ Mid final
- [x] Pantau Input menampilkan status setoran kelompok; tambahkan pantauan santri yang belum roling per bulan
- [x] UHQ mencatat absensi kelompok per sesi, membatasi evaluasi ke tiga hari, dan menyimpan halaman setoran sebagai posisi numerik
- [x] Kelulusan UHQ mempertimbangkan posisi setoran terhadap target akhir
- [x] Setoran harian: siapkan draf santri dan simpan seluruh roster sekaligus untuk sesi aktif yang dipilih; posisi hafalan diperbarui berdasarkan selisih setoran
- [x] Setoran harian: satukan sesi pagi dan sore pada satu tampilan/tindakan ketika keduanya aktif sesuai PRD (semua sesi aktif tampil dalam satu tabel dan disimpan lewat satu aksi)
- [x] UHQ: sediakan impor CSV peserta, absensi sesi, dan batasi evaluasi ke hari 1–3 tanpa duplikasi
- [x] UHQ: wajibkan evaluasi hari 1, 2, dan 3 sebelum final
- [x] UHQ: tambahkan laporan harian, validasi absensi sesuai sesi/tanggal, dan cetak satu peserta per lembar (riwayat UHQ kini bertanggal, sesi diverifikasi lewat kalender; hasil dicetak satu peserta per halaman)
- [x] Raport: buat lembar cetak A4/F4 satu santri per halaman dengan nilai dan narasi
- [ ] Raport: lengkapi tanda tangan sesuai pejabat/kelompok, label cakupan Semester, dan cetak ulang dengan nomor revisi
- [x] Diagnosa: tampilkan sidik versi berkas alur utama, tabel/kolom wajib, dan posisi kosong/di luar rentang
- [x] Diagnosa: bandingkan posisi sekarang dengan seluruh mutasi setoran/koreksi untuk menemukan selisih riwayat; persetujuan koreksi kini benar-benar menerapkan `posisi_baru` agar pembandingan tidak selalu berselisih
- [ ] Validasi seluruh aksi dengan sesi pengguna dan data lokal; pemeriksaan autentikasi rute saja belum menguji alur
- [ ] Cocokkan visual langsung dengan aplikasi referensi setelah halaman Google Apps Script dapat diakses dari sesi browser

Referensi kebutuhan: `C:\Users\smpta\Downloads\PRD Aplikasi Ketahfidhan.md`. Aplikasi Google Apps Script belum dapat diverifikasi visual karena konten iframe tidak termuat pada sesi browser yang tersedia.
