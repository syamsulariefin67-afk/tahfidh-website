import { Router } from '../lib/router.js';
import { get, run, now, log } from '../db/index.js';
import {
  cocokSandi, hashSandi, validasiSandiBaru, sandiAwalHash,
  buatSessi, akunDariToken, semuaPeran, peranEfektif,
} from '../lib/auth.js';
import { sukses, gagal, asyncHandler, body } from '../lib/http.js';
import { COOKIE_SESSI, BATAS_GAGAL_LOGIN } from '../lib/konstanta.js';
import { wajibLogin } from '../middleware/auth.js';
import { peran } from '../middleware/auth.js';
import { PERAN_LABEL } from '#lib/menu-akses.js';

export const authRouter = Router();
const COOKIE = COOKIE_SESSI;
const BATAS_GAGAL = BATAS_GAGAL_LOGIN;

function setCookie(res, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
}

authRouter.post('/login', asyncHandler((req, res) => {
  const { nia, username, password } = body(req);
  // Pengguna biasa hanya bisa login dengan NIA (= orang.id). Akun sistem
  // boleh memakai username atau NIA. Field `username` lama tetap diterima
  // sebagai nama field pengganti agar klien lama tidak error.
  const kunci = String(nia ?? username ?? '').trim();
  const akun = get(
    `SELECT a.*, o.nama, o.email, o.status AS orang_status FROM akun a
       JOIN orang o ON o.id = a.orang_id
      WHERE lower(a.orang_id) = lower(?)
         OR (a.sistem = 1 AND lower(a.username) = lower(?))
      ORDER BY (lower(a.orang_id) = lower(?)) DESC
      LIMIT 1`,
    [kunci, kunci, kunci]
  );
  if (!akun) return gagal(res, 401, 'NIA atau sandi salah.');
  if (akun.locked) return gagal(res, 423, 'Akun terkunci. Hubungi admin.');
  if (akun.orang_status !== 'Aktif') return gagal(res, 403, 'Akun nonaktif.');
  if (!cocokSandi(password, akun.password_hash)) {
    const gagalBeruntun = akun.failed_attempts + 1;
    const kunci = gagalBeruntun >= BATAS_GAGAL ? 1 : 0;
    run('UPDATE akun SET failed_attempts = ?, locked = ?, updated_at = ? WHERE id = ?',
      [gagalBeruntun, kunci, now(), akun.id]);
    if (kunci) log({ tabel: 'akun', ref_id: akun.id, aksi: 'kunci_akun', alasan: 'Gagal login beruntun', oleh: akun.username });
    return gagal(res, 401, kunci ? 'Akun terkunci setelah 5 kali gagal. Hubungi admin.' : 'NIA atau sandi salah.');
  }
  run('UPDATE akun SET failed_attempts = 0, last_login = ?, updated_at = ? WHERE id = ?', [now(), now(), akun.id]);
  const daftarPeran = semuaPeran(akun.id);
  const peranAwal = daftarPeran[0] || null;
  const { token } = buatSessi(akun.id, peranAwal);
  setCookie(res, token);
  return sukses(res, {
    user: {
      id: akun.id, orang_id: akun.orang_id,
      nama: akun.nama, must_change_password: !!akun.must_change_password,
      peran: peranAwal ? [peranAwal] : [],
      semua_peran: daftarPeran,
      peran_aktif: peranAwal,
    },
  }, 'Login berhasil.');
}));

authRouter.post('/logout', asyncHandler((req, res) => {
  if (req.cookies?.[COOKIE]) run('DELETE FROM sessi WHERE token = ?', [req.cookies[COOKIE]]);
  res.clearCookie(COOKIE, { path: '/' });
  return sukses(res, null, 'Logout berhasil.');
}));

authRouter.get('/me', asyncHandler((req, res) => {
  const akun = akunDariToken(req.cookies?.[COOKIE]);
  if (!akun) return gagal(res, 401, 'Belum login.');
  const peranAktif = peranEfektif(akun);
  return sukses(res, {
    id: akun.id, orang_id: akun.orang_id,
    nama: akun.nama, email: akun.email, telepon: akun.telepon,
    must_change_password: !!akun.must_change_password,
    peran: peranAktif,
    semua_peran: semuaPeran(akun.id),
    peran_aktif: peranAktif[0] || null,
  });
}));

/** Ganti peran aktif pada sesi ini; hanya peran milik akun yang diterima. */
authRouter.post('/peran', wajibLogin, asyncHandler((req, res) => {
  const kode = String(body(req).peran || '').trim();
  const daftar = semuaPeran(req.user.id);
  if (!kode || !daftar.includes(kode)) return gagal(res, 403, 'Peran tidak tersedia untuk akun ini.');
  run('UPDATE sessi SET peran_aktif = ? WHERE token = ?', [kode, req.user.sesi_token]);
  return sukses(res, {
    peran: [kode],
    semua_peran: daftar,
    peran_aktif: kode,
  }, `Beralih ke peran ${PERAN_LABEL[kode] || kode}.`);
}));

authRouter.post('/ganti-sandi', asyncHandler((req, res) => {
  const akun = akunDariToken(req.cookies?.[COOKIE]);
  if (!akun) return gagal(res, 401, 'Belum login.');
  const { sandi_lama, sandi_baru } = body(req);
  if (!cocokSandi(sandi_lama, akun.password_hash)) return gagal(res, 400, 'Sandi lama salah.');
  const err = validasiSandiBaru(sandi_baru, akun.orang_id);
  if (err) return gagal(res, 400, err);
  // Sandi yang sudah diganti pengguna tidak pernah disimpan dalam bentuk teks
  // biasa; sandi_terlihat hanya boleh berisi sandi awal sebelum wajib ganti.
  run('UPDATE akun SET password_hash = ?, sandi_terlihat = NULL, must_change_password = 0, failed_attempts = 0, updated_at = ? WHERE id = ?',
    [hashSandi(sandi_baru), now(), akun.id]);
  log({ tabel: 'akun', ref_id: akun.id, aksi: 'ganti_sandi', oleh: akun.username });
  return sukses(res, null, 'Sandi berhasil diganti.');
}));

authRouter.post('/reset-sandi/:orangId', wajibLogin, peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const akun = get('SELECT * FROM akun WHERE orang_id = ?', [req.params.orangId]);
  if (!akun) return gagal(res, 404, 'Akun tidak ditemukan.');
  run("UPDATE akun SET password_hash = ?, sandi_terlihat = 'password123', must_change_password = 1, failed_attempts = 0, locked = 0, updated_at = ? WHERE id = ?",
    [sandiAwalHash(), now(), akun.id]);
  log({ tabel: 'akun', ref_id: akun.id, aksi: 'reset_sandi', alasan: req.body?.alasan || null, oleh: req.user?.username });
  const orang = get('SELECT nama FROM orang WHERE id = ?', [req.params.orangId]);
  return sukses(res, { id: req.params.orangId, nama: orang?.nama || '', nia: req.params.orangId, sandi: 'password123' }, 'Sandi dikembalikan ke password123 dan wajib diganti.');
}));

authRouter.post('/buka-kunci/:orangId', wajibLogin, peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const akun = get('SELECT * FROM akun WHERE orang_id = ?', [req.params.orangId]);
  if (!akun) return gagal(res, 404, 'Akun tidak ditemukan.');
  run('UPDATE akun SET locked = 0, failed_attempts = 0, updated_at = ? WHERE id = ?', [now(), akun.id]);
  log({ tabel: 'akun', ref_id: akun.id, aksi: 'buka_kunci', oleh: req.user?.username });
  return sukses(res, null, 'Akun dibuka.');
}));

export { COOKIE };
export { akunDariToken };
