import { migrasi, tutup } from './index.js';
import { pasangPeran, pasangPengaturanAwal, pasangAdminAwal, pasangWilayahAwal } from './fondasi.js';

/**
 * Seed bersih: hanya fondasi sistem dan satu akun admin.
 * Data contoh sengaja tidak dibuat lagi — Gunakan menu Data Induk untuk mengisi.
 */
export function seed() {
  migrasi();
  pasangPeran();
  pasangPengaturanAwal();
  pasangWilayahAwal();
  pasangAdminAwal();
  console.log('Seed selesai. Username: admin · sandi awal: password123 (wajib diganti saat login pertama).');
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
	try { seed(); }
	finally { tutup(); }
}
