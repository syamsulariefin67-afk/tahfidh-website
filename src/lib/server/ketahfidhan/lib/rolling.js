import { all, get } from '../db/index.js';

/**
 * Aturan tunggal untuk "rolling terbaru" di seluruh aplikasi.
 *
 * Rolling terbaru = baris dengan tanggal terbaru, lalu id terbaru (urutan
 * waktu input). Rolling berstatus "Tidak Lulus" tidak dipakai sebagai acuan,
 * sama seperti perilaku ringkasan santri yang sudah ada.
 *
 * Semua tabel/menu yang menampilkan rolling (Setoran Harian, Data Santri,
 * Roling Mursyid, rekap, pantau) wajib memakai helper ini agar nilainya
 * konsisten. Riwayat lengkap tetap dibaca langsung dari tabel `roling`.
 */
export const KOLOM_ROLLING = new Set([
  'posisi_sampai',
  'posisi_dari',
  'tanggal',
  'id',
  'hasil',
  'kualitas',
  'catatan',
  'catatan_kelancaran',
  'catatan_fashohah',
  'catatan_tajwid',
]);

const FILTER_LULUS = "(r.hasil IS NULL OR r.hasil <> 'Tidak Lulus')";

/**
 * Subquery SQL satu kolom rolling terbaru untuk santri beralias `alias`.
 * Nama kolom dibatasi daftar putih agar tidak bisa dipakai untuk injeksi SQL.
 */
export function subqueryRollingTerbaru(alias, kolom = 'posisi_sampai') {
  const k = KOLOM_ROLLING.has(kolom) ? kolom : 'posisi_sampai';
  return `(SELECT r.${k} FROM roling r WHERE r.nis = ${alias}.nis AND ${FILTER_LULUS} ORDER BY r.tanggal DESC, r.id DESC LIMIT 1)`;
}

/** Baris rolling terbaru (objek penuh) untuk satu NIS, atau undefined bila belum ada. */
export function rollingTerbaru(nis) {
  return get(
    `SELECT r.* FROM roling r WHERE r.nis = ? AND ${FILTER_LULUS} ORDER BY r.tanggal DESC, r.id DESC LIMIT 1`,
    [nis]
  );
}

/** Rolling lulus terakhir sebelum tanggal tertentu (acuan kolom "Rolling Akhir"). */
export function rollingTerakhirSebelum(nis, tanggal) {
  return get(
    `SELECT r.* FROM roling r WHERE r.nis = ? AND r.tanggal < ? AND ${FILTER_LULUS}
      ORDER BY r.tanggal DESC, r.id DESC LIMIT 1`,
    [nis, tanggal]
  );
}

/** Rolling lulus terbaru pada tanggal tertentu (kolom "Rolling Baru"). */
export function rollingTerbaruPada(nis, tanggal) {
  return get(
    `SELECT r.* FROM roling r WHERE r.nis = ? AND r.tanggal = ? AND ${FILTER_LULUS}
      ORDER BY r.tanggal DESC, r.id DESC LIMIT 1`,
    [nis, tanggal]
  );
}

/**
 * Rolling lulus terbaru sebelum sesi tertentu. Dipakai sebagai acuan input:
 * sesi sore melanjutkan hasil sesi pagi pada hari yang sama; sesi malam
 * melanjutkan pagi/sore. Bila `sesi` kosong, perilaku lama dipertahankan
 * (semua rolling sampai tanggal tersebut).
 */
export function rollingAcuan(nis, tanggal, sesi = '') {
  const urut = ['pagi', 'sore', 'malam'];
  const pos = urut.indexOf(String(sesi || '').trim());
  if (pos < 0) {
    return get(
      `SELECT r.* FROM roling r WHERE r.nis = ? AND r.tanggal <= ? AND ${FILTER_LULUS}
        ORDER BY r.tanggal DESC, r.id DESC LIMIT 1`,
      [nis, tanggal]
    );
  }
  if (pos === 0) {
    return get(
      `SELECT r.* FROM roling r WHERE r.nis = ? AND r.tanggal < ? AND ${FILTER_LULUS}
        ORDER BY r.tanggal DESC, r.id DESC LIMIT 1`,
      [nis, tanggal]
    );
  }
  const sebelumnya = urut.slice(0, pos).map((x) => `'${x}'`).join(',');
  return get(
    `SELECT r.* FROM roling r
      WHERE r.nis = ?
        AND (r.tanggal < ? OR (r.tanggal = ? AND r.sesi IN (${sebelumnya})))
        AND ${FILTER_LULUS}
      ORDER BY r.tanggal DESC, FIELD(r.sesi, 'pagi', 'sore', 'malam') DESC, r.id DESC LIMIT 1`,
    [nis, tanggal, tanggal]
  );
}

/**
 * Peta nis -> baris rolling terbaru (beserta nama mursyid) untuk sekumpulan NIS.
 * Satu query untuk semua santri agar tidak N+1.
 */
export function petaRollingTerbaru(daftarNis) {
  const peta = new Map();
  const nis = (daftarNis || []).filter(Boolean);
  if (!nis.length) return peta;
  const penanda = nis.map(() => '?').join(',');
  const baris = all(
    `SELECT r.*, o.nama AS nama_mursyid
       FROM roling r LEFT JOIN orang o ON o.id = r.mursyid_id
      WHERE r.nis IN (${penanda}) AND ${FILTER_LULUS}
        AND r.id = (
          SELECT r2.id FROM roling r2
           WHERE r2.nis = r.nis AND (r2.hasil IS NULL OR r2.hasil <> 'Tidak Lulus')
           ORDER BY r2.tanggal DESC, r2.id DESC LIMIT 1
        )`,
    nis
  );
  for (const r of baris) peta.set(r.nis, r);
  return peta;
}
