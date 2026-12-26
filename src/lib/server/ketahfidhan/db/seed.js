import { migrasi, tutup } from './index.js';
import { pasangPeran, pasangPengaturanAwal, pasangAdminAwal, pasangWilayahAwal } from './fondasi.js';
import { pasangAkunSistem, adaAkunSistem } from './akun-sistem.js';

/**
 * Seed bersih: hanya fondasi sistem dan akun sistem.
 * Data contoh sengaja tidak dibuat lagi — Gunakan menu Pengguna/Data Induk untuk mengisi.
 */
export function seed() {
  migrasi();
  pasangPeran();
  pasangPengaturanAwal();
  pasangWilayahAwal();
  if (adaAkunSistem()) {
    const hasil = pasangAkunSistem();
    const akun = hasil.filter((item) => item.username).map((item) => `${item.orangId} (${item.peran})`);
    console.log(`Seed selesai. Akun sistem: ${akun.length ? akun.join(', ') : 'tidak ada yang dikonfigurasi'}.`);
  } else {
    pasangAdminAwal();
    console.log('Seed selesai. Login NIA: PGBD-0001 · sandi awal: password123 (wajib diganti saat login pertama).');
  }
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
	try { seed(); }
	finally { tutup(); }
}
