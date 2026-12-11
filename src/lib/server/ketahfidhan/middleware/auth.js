import { akunDariToken, peranEfektif } from '../lib/auth.js';
import { gagal } from '../lib/http.js';
import { COOKIE_SESSI } from '../lib/konstanta.js';

/** Wajib login. Menolak semua aksi sampai sandi awal diganti. */
export async function wajibLogin(req, res, next) {
  try {
    const akun = await akunDariToken(req.cookies?.[COOKIE_SESSI]);
    if (!akun) return gagal(res, 401, 'Sesi berakhir. Silakan login kembali.');
    const peran = peranEfektif(akun);
    req.user = {
      id: akun.id, orang_id: akun.orang_id, username: akun.username,
      nama: akun.nama, email: akun.email, telepon: akun.telepon, peran,
      peran_aktif: peran[0] || null,
      sesi_token: String(req.cookies?.[COOKIE_SESSI] || ''),
    };
    const dikecualikan = ['/auth/ganti-sandi', '/auth/logout', '/auth/me'];
    if (akun.must_change_password && !dikecualikan.includes(req.path)) {
      return gagal(res, 403, 'Wajib mengganti sandi terlebih dahulu.', { must_change_password: true });
    }
    next();
  } catch (e) { next(e); }
}

/** Batasi aksi menurut peran. Super Admin selalu lolos. */
export function peran(...kode) {
  return (req, res, next) => {
    if (!req.user) return gagal(res, 401, 'Belum login.');
    if (kode.length && !req.user.peran.includes('super_admin') && !kode.some((k) => req.user.peran.includes(k))) {
      return gagal(res, 403, `Aksi ini memerlukan peran: ${kode.join(', ')}.`);
    }
    next();
  };
}

export function adminAtau(...kode) {
  return peran('admin', 'super_admin', ...kode);
}
