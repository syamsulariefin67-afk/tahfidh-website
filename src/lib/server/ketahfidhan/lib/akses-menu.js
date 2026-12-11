import { getPengaturan } from '../db/index.js';
import { gagal } from '../lib/http.js';
import { MENU_BAWAAN, MENU_BY_ID, MENU_ITEMS, MENU_KONFIGURASI, PERAN_MATRIKS, menuUntukPath } from '#lib/menu-akses.js';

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

/** Apakah pengguna boleh membuka menu tertentu menurut konfigurasi tersimpan. */
export function bolehMenu(peran, idMenu, nilai = nilaiAksesMenu()) {
  if (peran.includes('super_admin')) return true;
  const menu = MENU_BY_ID[idMenu];
  if (!menu) return false;
  return boleh(menu, peran, nilai);
}

/** Middleware API: minimal salah satu menu pada daftar harus boleh diakses. */
export function butuhMenu(...idMenu) {
  return (req, res, next) => {
    if (!req.user) return gagal(res, 401, 'Belum login.');
    const nilai = nilaiAksesMenu();
    if (idMenu.some((id) => bolehMenu(req.user.peran, id, nilai))) return next();
    return gagal(res, 403, 'Anda tidak memiliki akses ke data ini.');
  };
}

/** ID menu yang boleh dilihat pengguna menurut konfigurasi tersimpan. */
export function idMenuAkses(peran, nilai = nilaiAksesMenu()) {
  return MENU_ITEMS.filter((menu) => boleh(menu, peran, nilai)).map((menu) => menu.id);
}

/** Apakah pengguna boleh membuka URL halaman aplikasi tertentu. */
export function bolehAksesHalaman(peran, pathname, nilai = nilaiAksesMenu()) {
  if (peran.includes('super_admin')) return true;
  const menu = menuUntukPath(pathname);
  // Rute yang tidak terdaftar di katalog ikut ditutup agar tidak menjadi celah.
  if (!menu) return false;
  return boleh(menu, peran, nilai);
}
