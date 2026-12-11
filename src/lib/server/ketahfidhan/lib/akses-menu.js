import { getPengaturan } from '../db/index.js';
import { MENU_BAWAAN, MENU_ITEMS, MENU_KONFIGURASI, PERAN_MATRIKS, menuUntukPath } from '#lib/menu-akses.js';

/**
 * Hak akses efektif per menu. Nilai tersimpan hanya berisi peran yang dipilih
 * pada halaman Hak Akses; menu yang belum pernah diatur memakai bawaan.
 * Daftar kosong berarti hanya Super Admin yang boleh membuka menu tersebut.
 */
export function nilaiAksesMenu() {
  const tersimpan = getPengaturan('akses_menu', {}) || {};
  const hasil = {};
  for (const menu of MENU_KONFIGURASI) {
    const nilai = tersimpan?.[menu.id];
    hasil[menu.id] = Array.isArray(nilai)
      ? PERAN_MATRIKS.filter((kode) => nilai.includes(kode))
      : [...MENU_BAWAAN[menu.id]];
  }
  return hasil;
}

function boleh(menu, peran, nilai) {
  if (peran.includes('super_admin')) return true;
  if (menu.terkunci === 'semua') return true;
  if (menu.terkunci === 'super_admin') return false;
  if (menu.segera) return false;
  const daftar = nilai[menu.id] || [];
  return peran.some((kode) => daftar.includes(kode));
}

/** ID menu yang boleh dilihat pengguna menurut konfigurasi tersimpan. */
export function idMenuAkses(peran, nilai = nilaiAksesMenu()) {
  return MENU_ITEMS.filter((menu) => boleh(menu, peran, nilai)).map((menu) => menu.id);
}

/** Apakah pengguna boleh membuka URL halaman aplikasi tertentu. */
export function bolehAksesHalaman(peran, pathname, nilai = nilaiAksesMenu()) {
  if (peran.includes('super_admin')) return true;
  const menu = menuUntukPath(pathname);
  if (!menu) return true;
  return boleh(menu, peran, nilai);
}
