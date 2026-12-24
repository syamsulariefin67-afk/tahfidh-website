import { get, run, now } from '../db/index.js';

/** Tahun ajaran yang sedang berstatus Aktif. */
export function tahunAktif() {
  return get("SELECT * FROM tahun_ajaran WHERE status='Aktif' LIMIT 1");
}

/** Tahun yang dipakai untuk input: id tertentu, tahun aktif, atau tahun terbaru. */
export function tahunDipakai(id) {
  if (id) return get('SELECT * FROM tahun_ajaran WHERE id=?', [id]);
  return tahunAktif() || get('SELECT * FROM tahun_ajaran ORDER BY mulai DESC LIMIT 1');
}

/** Titik mulai Mid untuk tahun ajaran (1-4); tahun baru selalu mulai Mid 1. */
export function mulaiMidTahun(tahun) {
  const nilai = Number(tahun?.mulai_mid);
  return Number.isInteger(nilai) && nilai >= 1 && nilai <= 4 ? nilai : 1;
}

/** Rentang kalender yang diizinkan untuk sebuah tahun ajaran, mis. 2026/2027 -> 2026-01-01 s.d. 2027-12-31. */
export function rentangTahunAjaran(tahun) {
  const cocok = /^(\d{4})\s*\/\s*(\d{4})$/.exec(String(tahun?.nama || '').trim());
  if (!cocok) return null;
  return {
    dari: `${cocok[1]}-01-01`,
    sampai: `${cocok[2]}-12-31`,
    tahunAwal: Number(cocok[1]),
    tahunAkhir: Number(cocok[2]),
  };
}

/** Pesan galat bila tanggal berada di luar dua tahun kalender milik tahun ajaran. */
export function galatTanggalTahunAjaran(tahun, tanggal) {
  if (!tanggal) return null;
  const rentang = rentangTahunAjaran(tahun);
  if (!rentang) return null;
  if (tanggal >= rentang.dari && tanggal <= rentang.sampai) return null;
  return `Tanggal ${tanggal} di luar kalender tahun ajaran ${tahun.nama}. Tahun ${tahun.nama} hanya mengizinkan tanggal ${rentang.dari} sampai ${rentang.sampai}.`;
}

/** Pastikan ada tahun ajaran untuk dipakai impor; buat tahun berjalan bila belum ada. */
export function pastikanTahun() {
  let ta = tahunDipakai();
  if (!ta) {
    const y = new Date().getFullYear();
    const nama = `${y}/${y + 1}`;
    run(`INSERT INTO tahun_ajaran (id,nama,mulai,status,created_at,updated_at)
         VALUES (?,?,?,'Aktif',?,?)`, [`TA-${y}-${y + 1}`, nama, `${y}-07-01`, now(), now()]);
    ta = get('SELECT * FROM tahun_ajaran WHERE nama=?', [nama]);
  }
  return ta;
}
