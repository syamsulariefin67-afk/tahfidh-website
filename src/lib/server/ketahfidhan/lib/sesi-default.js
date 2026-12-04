/**
 * Nilai bawaan konfigurasi sesi tasmi'.
 * Dipisah dari lib/sesi.js agar bisa diimpor juga oleh lapisan DB (migrasi)
 * tanpa membuat ketergantungan melingkar.
 */
export const SESI_DEFAULT = {
  katalog: [
    { id: 'pagi', nama: 'Pagi', aktif: 1, urutan: 1 },
    { id: 'sore', nama: 'Sore', aktif: 1, urutan: 2 },
    { id: 'malam', nama: 'Malam', aktif: 1, urutan: 3 },
  ],
  // Kunci = hari (0=Ahad, 1=Senin, ... 6=Sabtu), nilai = daftar sesi.
  per_hari: {
    0: ['pagi', 'sore'],
    1: ['pagi', 'sore'],
    2: ['pagi', 'malam'],
    3: ['pagi', 'sore'],
    4: ['pagi'],
    5: [],
    6: ['pagi', 'sore'],
  },
  // Sebelum UHQ: sesi penuh (pagi-sore-malam) selama N hari terakhir.
  full_sebelum_uhq: { aktif: 0, hari: 7, sesi: ['pagi', 'sore', 'malam'] },
};

export const ID_SESI = ['pagi', 'sore', 'malam'];

export const NAMA_HARI = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
