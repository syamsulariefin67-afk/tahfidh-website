import { Router } from '../lib/router.js';
import { all, get, run, log } from '../db/index.js';
import { sukses, gagal, asyncHandler, body } from '../lib/http.js';
import { peran } from '../middleware/auth.js';
import { keCsv } from '../lib/csv.js';

export const logRouter = Router();

const UKURAN_BAWAAN = 25;
const UKURAN_MAKS = 100;

/** Ubah tanggal lokal YYYY-MM-DD menjadi batas ISO untuk kolom created_at. */
function batasWaktu(tanggal, akhirHari = false) {
  const teks = String(tanggal || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(teks)) return null;
  const waktu = new Date(`${teks}T${akhirHari ? '23:59:59.999' : '00:00:00'}`);
  return Number.isNaN(waktu.getTime()) ? null : waktu.toISOString();
}

function saringan(query = {}) {
  const syarat = [];
  const nilai = [];

  const cari = String(query.cari || '').trim();
  if (cari) {
    syarat.push('(tabel LIKE ? OR ref_id LIKE ? OR aksi LIKE ? OR alasan LIKE ? OR oleh LIKE ? OR detail LIKE ?)');
    const pola = `%${cari}%`;
    nilai.push(pola, pola, pola, pola, pola, pola);
  }

  for (const [kunci, kolom] of [['tabel', 'tabel'], ['aksi', 'aksi'], ['oleh', 'oleh']]) {
    const isi = String(query[kunci] || '').trim();
    if (isi) {
      syarat.push(`${kolom} = ?`);
      nilai.push(isi);
    }
  }

  const dari = batasWaktu(query.dari);
  if (dari) {
    syarat.push('created_at >= ?');
    nilai.push(dari);
  }

  const sampai = batasWaktu(query.sampai, true);
  if (sampai) {
    syarat.push('created_at <= ?');
    nilai.push(sampai);
  }

  return { where: syarat.length ? `WHERE ${syarat.join(' AND ')}` : '', nilai };
}

function statistik() {
  const jumlah = Number(get('SELECT COUNT(*) AS total FROM log_perubahan')?.total || 0);
  const ukuran = get(`SELECT ROUND((DATA_LENGTH + INDEX_LENGTH) / 1024 / 1024, 2) AS mb
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'log_perubahan'`);
  return { total: jumlah, mb: Number(ukuran?.mb || 0) };
}

/** Daftar log dengan filter, pencarian, dan pagination. */
logRouter.get('/', peran('super_admin'), asyncHandler((req, res) => {
  const { where, nilai } = saringan(req.query || {});
  const total = Number(get(`SELECT COUNT(*) AS jumlah FROM log_perubahan ${where}`, nilai)?.jumlah || 0);
  const ukuran = Math.min(UKURAN_MAKS, Math.max(10, Number(req.query?.ukuran) || UKURAN_BAWAAN));
  const jumlahHalaman = Math.max(1, Math.ceil(total / ukuran));
  const halaman = Math.min(jumlahHalaman, Math.max(1, Number(req.query?.halaman) || 1));
  const offset = (halaman - 1) * ukuran;

  const baris = all(`SELECT id, tabel, ref_id, aksi, detail, alasan, oleh, created_at
    FROM log_perubahan
    ${where}
    ORDER BY id DESC
    LIMIT ? OFFSET ?`, [...nilai, ukuran, offset]);

  const opsi = {
    tabel: all('SELECT DISTINCT tabel FROM log_perubahan ORDER BY tabel').map((item) => item.tabel),
    aksi: all('SELECT DISTINCT aksi FROM log_perubahan ORDER BY aksi').map((item) => item.aksi),
    oleh: all("SELECT DISTINCT oleh FROM log_perubahan WHERE oleh IS NOT NULL AND oleh <> '' ORDER BY oleh").map((item) => item.oleh)
  };

  return sukses(res, {
    baris,
    total,
    halaman,
    ukuran,
    jumlah_halaman: jumlahHalaman,
    opsi,
    statistik: statistik()
  });
}));

/** Ekspor seluruh log yang cocok dengan filter ke CSV. */
logRouter.get('/ekspor', peran('super_admin'), asyncHandler((req, res) => {
  const { where, nilai } = saringan(req.query || {});
  const baris = all(`SELECT created_at, tabel, aksi, ref_id, oleh, alasan, detail
    FROM log_perubahan
    ${where}
    ORDER BY id DESC`, nilai);
  const csv = keCsv([
    ['Waktu', 'Tabel', 'Aksi', 'Referensi', 'Oleh', 'Alasan', 'Detail'],
    ...baris.map((item) => [
      item.created_at,
      item.tabel,
      item.aksi,
      item.ref_id || '',
      item.oleh || '',
      item.alasan || '',
      item.detail || ''
    ])
  ]);
  res.setHeader('content-type', 'text/csv; charset=utf-8');
  res.setHeader('content-disposition', 'attachment; filename="log-perubahan.csv"');
  return res.send('\uFEFF' + csv);
}));

/** Bersihkan log sebelum tanggal tertentu, atau seluruh log. */
logRouter.post('/bersihkan', peran('super_admin'), asyncHandler((req, res) => {
  const data = body(req);
  const semua = data?.semua === true;
  let where = '';
  let nilai = [];
  let cakupan = '';

  if (semua) {
    if (String(data?.konfirmasi || '') !== 'HAPUS') {
      return gagal(res, 400, 'Ketik HAPUS untuk mengonfirmasi penghapusan semua log.');
    }
    where = '1 = 1';
    cakupan = 'semua log';
  } else {
    const batas = batasWaktu(data?.sebelum);
    if (!batas) return gagal(res, 400, 'Tanggal batas tidak valid.');
    where = 'created_at < ?';
    nilai = [batas];
    cakupan = `sebelum ${data.sebelum}`;
  }

  const jumlah = Number(get(`SELECT COUNT(*) AS jumlah FROM log_perubahan WHERE ${where}`, nilai)?.jumlah || 0);
  if (jumlah) run(`DELETE FROM log_perubahan WHERE ${where}`, nilai);
  log({
    tabel: 'log_perubahan',
    aksi: 'bersihkan',
    detail: { cakupan, jumlah },
    oleh: req.user.username
  });
  return sukses(res, { jumlah }, `${jumlah} log dibersihkan.`);
}));
