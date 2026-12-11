import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { all, get, run, now } from '../db/index.js';
import { MASA_SESSI_MS, MASA_SESSI_INGAT_MS } from './konstanta.js';

const SANDI_AWAL = 'password123';
const MIN_PANJANG = 8;

export function hashSandi(sandi) {
  const salt = randomBytes(16);
  const hash = scryptSync(String(sandi), salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function cocokSandi(sandi, tersimpan) {
  try {
    const [algo, saltHex, hashHex] = String(tersimpan).split('$');
    if (algo !== 'scrypt') return false;
    const hash = scryptSync(String(sandi), Buffer.from(saltHex, 'hex'), 64);
    const target = Buffer.from(hashHex, 'hex');
    return hash.length === target.length && timingSafeEqual(hash, target);
  } catch {
    return false;
  }
}

export function validasiSandiBaru(sandi, username) {
  if (!sandi || String(sandi).length < MIN_PANJANG) return `Sandi minimal ${MIN_PANJANG} karakter.`;
  if (sandi === SANDI_AWAL) return `Sandi tidak boleh ${SANDI_AWAL}.`;
  if (username && String(sandi).toLowerCase() === String(username).toLowerCase()) return 'Sandi tidak boleh sama dengan username.';
  return null;
}

export function sandiAwalHash() {
  return hashSandi(SANDI_AWAL);
}

export { SANDI_AWAL };

export function buatSessi(akunId, ingatSaya = false, peranAktif = null) {
  const token = randomBytes(32).toString('hex');
  const masa = ingatSaya ? MASA_SESSI_INGAT_MS : MASA_SESSI_MS;
  const expires = new Date(Date.now() + masa).toISOString();
  run('INSERT INTO sessi (token, akun_id, peran_aktif, expires_at, created_at) VALUES (?, ?, ?, ?, ?)', [token, akunId, peranAktif, expires, now()]);
  return { token, expires };
}

export function akunDariToken(token) {
  if (!token) return null;
  const baris = get(
    `SELECT a.*, s.peran_aktif, o.nama, o.status AS orang_status, o.email, o.telepon, o.tanda_tangan
       FROM sessi s
       JOIN akun a ON a.id = s.akun_id
       JOIN orang o ON o.id = a.orang_id
      WHERE s.token = ? AND s.expires_at > ?`,
    [token, now()]
  );
  if (!baris || baris.locked || baris.orang_status !== 'Aktif') return null;
  return baris;
}

export function semuaPeran(akunId) {
  const rows = all(
    `SELECT p.kode, p.nama, p.grup FROM orang_peran op
       JOIN peran p ON p.kode = op.peran_kode
       JOIN akun a ON a.orang_id = op.orang_id
      WHERE a.id = ? ORDER BY p.urutan`,
    [akunId]
  );
  return rows.map((r) => r.kode);
}

/** Peran yang sedang dipakai sesi. Bila belum dipilih, pakai peran pertama. */
export function peranEfektif(akun) {
  const daftar = semuaPeran(akun.id);
  if (!daftar.length) return [];
  return [daftar.includes(akun.peran_aktif) ? akun.peran_aktif : daftar[0]];
}

export function sidikJari(teks) {
  return createHash('sha1').update(String(teks)).digest('hex').slice(0, 8);
}
