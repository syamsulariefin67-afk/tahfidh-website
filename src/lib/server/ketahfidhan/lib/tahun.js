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
