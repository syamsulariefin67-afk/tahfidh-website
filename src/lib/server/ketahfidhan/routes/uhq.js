import { Router } from '../lib/router.js';
import { all, get, run, now, transaksi, log } from '../db/index.js';
import { rt as hitungRt, bulat1, targetKeHalaman, nilaiUhq, gabungan as hitungGabungan } from '../lib/grading.js';
import { getPengaturan } from '../db/index.js';
import { parseCsv, keCsv } from '../lib/data-induk.js';
import { sukses, gagal, asyncHandler, body } from '../lib/http.js';
import { peran } from '../middleware/auth.js';
import { getSesiConfig, sesiUntukTanggal } from '../lib/sesi.js';
import { midTerbuka } from './periode.js';
import { galatTanggalTahunAjaran } from '../lib/tahun.js';

export const uhqRouter = Router();
const NILAI_HURUF = { A: 9, B: 7.5, C: 6 };
const SESI_KE_ID = { P: 'pagi', S: 'sore', M: 'malam' };

function periodeIdDariUhqRequest(req) {
  if (req.path === '/') return body(req).periode_id;
  let uhqId = req.params.id;
  if (req.path.startsWith('/kelompok/')) {
    uhqId = get('SELECT uhq_id FROM uhq_kelompok WHERE id=?', [req.params.id])?.uhq_id;
  } else if (req.path.startsWith('/peserta/')) {
    const peserta = get('SELECT uhq_kelompok_id FROM uhq_peserta WHERE id=?', [req.params.id]);
    uhqId = peserta
      ? get('SELECT uhq_id FROM uhq_kelompok WHERE id=?', [peserta.uhq_kelompok_id])?.uhq_id
      : null;
  } else if (req.path.startsWith('/hasil/')) {
    const hasil = get('SELECT peserta_id FROM uhq_hasil WHERE id=?', [req.params.id]);
    const peserta = hasil ? get('SELECT uhq_kelompok_id FROM uhq_peserta WHERE id=?', [hasil.peserta_id]) : null;
    uhqId = peserta
      ? get('SELECT uhq_id FROM uhq_kelompok WHERE id=?', [peserta.uhq_kelompok_id])?.uhq_id
      : null;
  }
  return uhqId ? get('SELECT periode_id FROM uhq WHERE id=?', [uhqId])?.periode_id : null;
}

function wajibMidUhq(req, res, next) {
  const periodeId = periodeIdDariUhqRequest(req);
  if (!midTerbuka(periodeId))
    return gagal(res, 409, 'Mid belum dibuka. Sesi dan kegiatan UHQ belum dapat dicatat.');
  next();
}

function sesiUHQ(uhqId, tanggal) {
  const uhq = get('SELECT tanggal_mulai, tanggal_selesai FROM uhq WHERE id=?', [uhqId]);
  if (!uhq) return { error: 'UHQ tidak ditemukan.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(tanggal || ''))) return { error: 'Tanggal wajib berformat YYYY-MM-DD.' };
  const tanggalValid = new Date(`${tanggal}T00:00:00.000Z`);
  if (Number.isNaN(tanggalValid.getTime()) || tanggalValid.toISOString().slice(0, 10) !== tanggal) return { error: 'Tanggal tidak valid.' };
  if (uhq.tanggal_mulai && tanggal < uhq.tanggal_mulai) return { error: 'Tanggal berada sebelum jadwal UHQ.' };
  if (uhq.tanggal_selesai && tanggal > uhq.tanggal_selesai) return { error: 'Tanggal berada setelah jadwal UHQ.' };

  const kalender = get('SELECT * FROM kalender_efektif WHERE tanggal=?', [tanggal]);
  const ids = kalender
    ? Number(kalender.efektif) === 1
      ? ['pagi', 'sore', 'malam'].filter((id) => Number(kalender[`sesi_${id}`]) === 1)
      : []
    : sesiUntukTanggal(tanggal, getSesiConfig()).ids;
  return {
    uhq,
    ids,
    sesi: ids.map((id) => ({ id, kode: Object.keys(SESI_KE_ID).find((kode) => SESI_KE_ID[kode] === id), nama: id })),
  };
}

function detailUhq(id, tanggal = null) {
  const u = get('SELECT * FROM uhq WHERE id = ?', [id]);
  if (!u) return null;
  const kelompok = all(`SELECT uk.*, o.nama AS nama_penguji, p.username AS username_penguji
                          FROM uhq_kelompok uk LEFT JOIN orang o ON o.id=uk.penguji_id
                          LEFT JOIN akun p ON p.orang_id=uk.penguji_id WHERE uk.uhq_id=? ORDER BY uk.kode`, [id]);
  for (const k of kelompok) {
    k.peserta = all(`SELECT up.*, s.nama, s.program, h.nilai_uhq, h.nilai_proses, h.gabungan, h.status
                       FROM uhq_peserta up JOIN santri s ON s.nis=up.nis
                       LEFT JOIN uhq_hasil h ON h.peserta_id=up.id WHERE up.uhq_kelompok_id=? ORDER BY s.nama`, [k.id]);
    k.absensi = all('SELECT sesi, hadir, keterangan FROM uhq_absen_sesi WHERE uhq_kelompok_id=? AND (? IS NULL OR tanggal=?) ORDER BY sesi', [k.id, tanggal, tanggal]);
  }
  return { ...u, kelompok, evaluasi: all('SELECT * FROM uhq_evaluasi WHERE uhq_id=? ORDER BY hari', [id]) };
}

uhqRouter.get('/', asyncHandler((req, res) => {
  return sukses(res, all(`SELECT u.*, p.nama AS nama_periode FROM uhq u JOIN periode p ON p.id=u.periode_id ORDER BY u.id`));
}));

uhqRouter.get('/:id', asyncHandler((req, res) => {
  const u = detailUhq(req.params.id, req.query.tanggal || null);
  if (!u) return gagal(res, 404, 'UHQ tidak ditemukan.');
  return sukses(res, u);
}));

uhqRouter.get('/:id/laporan', asyncHandler((req, res) => {
  const tanggal = String(req.query.tanggal || '');
  const jadwal = sesiUHQ(req.params.id, tanggal);
  if (jadwal.error) return gagal(res, 400, jadwal.error);
  const kelompok = all('SELECT id, kode FROM uhq_kelompok WHERE uhq_id=? ORDER BY kode', [req.params.id]).map((item) => {
    const absensi = all('SELECT sesi, hadir, keterangan FROM uhq_absen_sesi WHERE uhq_kelompok_id=? AND tanggal=? ORDER BY sesi', [item.id, tanggal]);
    return {
      ...item,
      absensi,
      peserta: get('SELECT COUNT(*) AS n FROM uhq_peserta WHERE uhq_kelompok_id=?', [item.id])?.n || 0,
    };
  });
  const setoran = all(`SELECT us.*, up.nis, s.nama, s.kelas, uk.kode AS kode_kelompok
                        FROM uhq_setoran us JOIN uhq_peserta up ON up.id=us.peserta_id
                        JOIN santri s ON s.nis=up.nis JOIN uhq_kelompok uk ON uk.id=up.uhq_kelompok_id
                       WHERE uk.uhq_id=? AND us.tanggal=? ORDER BY uk.kode, s.nama, us.sesi, us.urut`, [req.params.id, tanggal]);
  return sukses(res, { tanggal, sesi_aktif: jadwal.sesi, kelompok, setoran });
}));

uhqRouter.post('/', peran('sekretaris', 'admin', 'super_admin'), wajibMidUhq, asyncHandler((req, res) => {
  const b = body(req);
  if (!b.id || !b.periode_id || !b.nama) return gagal(res, 400, 'id, periode_id, dan nama wajib diisi.');
  if (get('SELECT id FROM uhq WHERE id = ?', [b.id])) return gagal(res, 400, 'ID UHQ sudah dipakai.');
  const periode = get('SELECT tahun_id FROM periode WHERE id=?', [b.periode_id]);
  const tahun = periode?.tahun_id ? get('SELECT * FROM tahun_ajaran WHERE id=?', [periode.tahun_id]) : null;
  for (const tanggal of [b.tanggal_mulai, b.tanggal_selesai]) {
    const galatTanggal = galatTanggalTahunAjaran(tahun, tanggal);
    if (galatTanggal) return gagal(res, 400, galatTanggal);
  }
  run('INSERT INTO uhq (id, periode_id, nama, tanggal_mulai, tanggal_selesai, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [b.id, b.periode_id, b.nama, b.tanggal_mulai || null, b.tanggal_selesai || null, 'persiapan', now(), now()]);
  return sukses(res, detailUhq(b.id), 'UHQ dibuat.');
}));

uhqRouter.post('/:id/kelompok', peran('sekretaris', 'admin', 'super_admin'), wajibMidUhq, asyncHandler((req, res) => {
  const b = body(req);
  if (!b.id || !b.kode) return gagal(res, 400, 'id dan kode wajib diisi.');
  if (!get('SELECT id FROM uhq WHERE id=?', [req.params.id])) return gagal(res, 404, 'UHQ tidak ditemukan.');
  run('INSERT INTO uhq_kelompok (id, uhq_id, penguji_id, kode, target_awal, target_akhir, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [b.id, req.params.id, b.penguji_id || null, b.kode, b.target_awal || null, b.target_akhir || null, now()]);
  return sukses(res, detailUhq(req.params.id), 'Kelompok ujian ditambahkan.');
}));

/** Pra-UHQ otomatis; bisa ditimpa lewat PUT peserta. */
function praUHQOtomatis(nis, targetAwalTeks) {
  const target = targetKeHalaman(targetAwalTeks);
  const terakhir = get('SELECT posisi_sampai FROM roling WHERE nis=? ORDER BY tanggal DESC, id DESC LIMIT 1', [nis]);
  if (!terakhir) return 'Belum Rolling';
  if (target && terakhir.posisi_sampai >= target) return 'Selesai';
  return 'Belum Target';
}

function tambahPeserta(kelompokId, item) {
  const k = get('SELECT * FROM uhq_kelompok WHERE id=?', [kelompokId]);
  const s = get('SELECT * FROM santri WHERE nis=?', [item.nis]);
  if (!s) throw new Error(`NIS ${item.nis} tidak ditemukan.`);
  const targetAwal = item.target_awal ?? k.target_awal;
  const targetAkhir = item.target_akhir ?? k.target_akhir;
  const pra = item.pra_uhq || praUHQOtomatis(item.nis, targetAwal);
  run(`INSERT INTO uhq_peserta (uhq_kelompok_id, nis, target_awal, target_akhir, pra_uhq, udzur)
       VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(uhq_kelompok_id, nis) DO UPDATE SET
         target_awal=excluded.target_awal, target_akhir=excluded.target_akhir,
         pra_uhq=excluded.pra_uhq, udzur=excluded.udzur`,
    [kelompokId, item.nis, targetAwal, targetAkhir, pra, item.udzur ? 1 : 0]);
}

uhqRouter.post('/kelompok/:id/peserta', peran('sekretaris', 'operator', 'admin', 'super_admin'), wajibMidUhq, asyncHandler((req, res) => {
  const { nis } = body(req);
  if (!nis) return gagal(res, 400, 'nis wajib diisi.');
  transaksi(() => tambahPeserta(req.params.id, body(req)));
  return sukses(res, null, 'Peserta ditambahkan.');
}));

/** Impor peserta dari CSV/Excel: `NIS;TargetAwal;TargetAkhir;PraUHQ;Udzur`. */
uhqRouter.post('/kelompok/:id/peserta/import', peran('sekretaris', 'operator', 'admin', 'super_admin'), wajibMidUhq, asyncHandler((req, res) => {
  const { csv } = body(req);
  const baris = parseCsv(csv);
  if (baris.length < 2) return gagal(res, 400, 'CSV kosong.');
  const header = baris[0].map((h) => h.toLowerCase());
  const idx = (n) => header.indexOf(n);
  const hasil = [];
  for (let i = 1; i < baris.length; i++) {
    const b = baris[i];
    const item = {
      nis: (b[idx('nis')] || '').trim(),
      target_awal: (b[idx('targetawal')] || '').trim() || null,
      target_akhir: (b[idx('targetakhir')] || '').trim() || null,
      pra_uhq: (b[idx('prauhq')] || '').trim() || null,
      udzur: /^(1|ya|true)$/i.test((b[idx('udzur')] || '').trim()),
      error: null,
    };
    if (!get('SELECT nis FROM santri WHERE nis=?', [item.nis])) item.error = `NIS ${item.nis} tidak ditemukan.`;
    else if (item.target_akhir && !targetKeHalaman(item.target_akhir)) item.error = `Target akhir "${item.target_akhir}" harus format JJ.HH.`;
    hasil.push(item);
  }
  transaksi(() => { for (const item of hasil.filter((x) => !x.error)) tambahPeserta(req.params.id, item); });
  return sukses(res, {
    total: hasil.length, valid: hasil.filter((x) => !x.error).length,
    galat: hasil.filter((x) => x.error).length, baris: hasil,
    errorCsv: '\uFEFF' + keCsv([['Baris', 'NIS', 'Galat'], ...hasil.filter((x) => x.error).map((x, i) => [i + 2, x.nis, x.error])]),
  });
}));

uhqRouter.put('/peserta/:id', peran('sekretaris', 'admin', 'super_admin'), wajibMidUhq, asyncHandler((req, res) => {
  const b = body(req);
  run('UPDATE uhq_peserta SET target_awal=?, target_akhir=?, pra_uhq=?, udzur=? WHERE id=?',
    [b.target_awal ?? null, b.target_akhir ?? null, b.pra_uhq ?? null, b.udzur ? 1 : 0, req.params.id]);
  return sukses(res, null, 'Peserta diperbarui.');
}));

/** Setoran ujian P/S/M dengan tiga nilai A/B/C → Rt langsung. */
uhqRouter.post('/peserta/:id/setoran', peran('sekretaris', 'operator', 'penguji', 'admin', 'super_admin'), wajibMidUhq, asyncHandler((req, res) => {
  const b = body(req);
  if (!['P','S','M'].includes(b.sesi)) return gagal(res, 400, 'Sesi harus P, S, atau M.');
  const peserta = get('SELECT up.*, s.program FROM uhq_peserta up JOIN santri s ON s.nis=up.nis WHERE up.id=?', [req.params.id]);
  if (!peserta) return gagal(res, 404, 'Peserta tidak ditemukan.');
  const parent = get('SELECT uhq_id FROM uhq_kelompok WHERE id=?', [peserta.uhq_kelompok_id]);
  if (!parent) return gagal(res, 404, 'Kelompok UHQ tidak ditemukan.');
  const jadwal = sesiUHQ(parent.uhq_id, b.tanggal);
  if (jadwal.error) return gagal(res, 400, jadwal.error);
  if (!jadwal.ids.includes(SESI_KE_ID[b.sesi])) return gagal(res, 409, `Sesi ${b.sesi} tidak aktif pada tanggal ${b.tanggal}.`);
  const a = b.a || b.nilai || 'A', bb = b.b || b.nilai || 'A', c = b.c || b.nilai || 'A';
  for (const n of [a, bb, c]) if (!NILAI_HURUF[n]) return gagal(res, 400, `Nilai "${n}" tidak dikenal. Pilih A, B, atau C.`);
  const halamanDari = b.halaman_dari ? targetKeHalaman(String(b.halaman_dari)) : null;
  const halamanSampai = b.halaman_sampai ? targetKeHalaman(String(b.halaman_sampai)) : null;
  if (b.halaman_dari && halamanDari === null) return gagal(res, 400, 'Halaman dari harus berformat JJ.HH.');
  if (b.halaman_sampai && halamanSampai === null) return gagal(res, 400, 'Halaman sampai harus berformat JJ.HH.');
  if (halamanDari !== null && halamanSampai !== null && halamanSampai < halamanDari) return gagal(res, 400, 'Halaman sampai harus sama atau sesudah halaman dari.');
  let nilaiRt = hitungRt({ a: NILAI_HURUF[a], b: NILAI_HURUF[bb], c: NILAI_HURUF[c] });
  const biasa = peserta.program === 'Biasa';
  const akhir = targetKeHalaman(peserta.target_akhir);
  const dari = targetKeHalaman(peserta.target_awal);
  const lampau = dari !== null && akhir !== null && (akhir - dari) >= 20;
  const min = 6, max = biasa ? (lampau ? 8 : 7) : 9;
  nilaiRt = Math.min(max, Math.max(min, nilaiRt));
  const huruf = nilaiRt >= 8 ? 'A' : nilaiRt >= 7 ? 'B' : 'C';
  const urut = (get('SELECT COALESCE(MAX(urut),0)+1 AS n FROM uhq_setoran WHERE peserta_id=?', [req.params.id])).n;
  const id = (run(`INSERT INTO uhq_setoran (peserta_id, tanggal, sesi, jenis, nilai, a, b, c, rt, halaman_dari, halaman_sampai, urut, catatan, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [req.params.id, b.tanggal, b.sesi, b.jenis || 'Ujian', huruf, a, bb, c, nilaiRt, halamanDari, halamanSampai, urut, b.catatan || null, now()])).lastInsertRowid;
  return sukses(res, { id: Number(id), rt: nilaiRt, nilai: huruf }, 'Setoran ujian tersimpan.');
}));

uhqRouter.get('/:id/setoran', asyncHandler((req, res) => {
  return sukses(res, all(`SELECT us.*, up.nis, s.nama FROM uhq_setoran us
                            JOIN uhq_peserta up ON up.id=us.peserta_id JOIN santri s ON s.nis=up.nis
                            JOIN uhq_kelompok uk ON uk.id=up.uhq_kelompok_id WHERE uk.uhq_id=? ORDER BY s.nama, us.urut`, [req.params.id]));
}));

uhqRouter.post('/:id/evaluasi', peran('sekretaris', 'mursyid', 'admin', 'super_admin'), wajibMidUhq, asyncHandler((req, res) => {
  const b = body(req);
  if (![1, 2, 3].includes(Number(b.hari)) || !b.catatan?.trim()) return gagal(res, 400, 'Pilih hari evaluasi 1, 2, atau 3 dan isi catatan.');
  if (get('SELECT id FROM uhq_evaluasi WHERE uhq_id=? AND hari=?', [req.params.id, Number(b.hari)])) return gagal(res, 400, `Evaluasi hari ke-${b.hari} sudah diisi.`);
  run('INSERT INTO uhq_evaluasi (uhq_id, hari, catatan, oleh, created_at) VALUES (?, ?, ?, ?, ?)',
    [req.params.id, Number(b.hari), b.catatan, req.user.nama, now()]);
  return sukses(res, null, 'Evaluasi harian tersimpan.');
}));

function simpanAbsensi(req, res, tanggal, sesiParam) {
  const { hadir, keterangan } = body(req);
  const sesi = String(sesiParam).toUpperCase();
  if (!['P', 'S', 'M'].includes(sesi)) return gagal(res, 400, 'Sesi harus P, S, atau M.');
  const kelompok = get('SELECT id, uhq_id FROM uhq_kelompok WHERE id=?', [req.params.id]);
  if (!kelompok) return gagal(res, 404, 'Kelompok UHQ tidak ditemukan.');
  const jadwal = sesiUHQ(kelompok.uhq_id, tanggal);
  if (jadwal.error) return gagal(res, 400, jadwal.error);
  if (!jadwal.ids.includes(SESI_KE_ID[sesi])) return gagal(res, 409, `Sesi ${sesi} tidak aktif pada tanggal ${tanggal}.`);
  if (![0, 1, false, true].includes(hadir)) return gagal(res, 400, 'Status hadir harus hadir atau tidak hadir.');
  run(`INSERT INTO uhq_absen_sesi (uhq_kelompok_id, tanggal, sesi, hadir, keterangan) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(uhq_kelompok_id, tanggal, sesi) DO UPDATE SET hadir=excluded.hadir, keterangan=excluded.keterangan`,
    [req.params.id, tanggal, sesi, hadir ? 1 : 0, keterangan || null]);
  return sukses(res, null, 'Absensi UHQ tersimpan.');
}

uhqRouter.put('/kelompok/:id/absensi/:tanggal/:sesi', peran('sekretaris', 'operator', 'penguji', 'admin', 'super_admin'), wajibMidUhq, asyncHandler((req, res) => {
  return simpanAbsensi(req, res, req.params.tanggal, req.params.sesi);
}));

// Kompatibilitas dengan klien lama: catat absensi pada hari pertama UHQ.
uhqRouter.put('/kelompok/:id/absensi/:sesi', peran('sekretaris', 'operator', 'penguji', 'admin', 'super_admin'), wajibMidUhq, asyncHandler((req, res) => {
  const kelompok = get('SELECT uhq_id FROM uhq_kelompok WHERE id=?', [req.params.id]);
  if (!kelompok) return gagal(res, 404, 'Kelompok UHQ tidak ditemukan.');
  const uhq = get('SELECT tanggal_mulai FROM uhq WHERE id=?', [kelompok.uhq_id]);
  return simpanAbsensi(req, res, uhq?.tanggal_mulai || new Date().toISOString().slice(0, 10), req.params.sesi);
}));

/** Hitung hasil UHQ peserta. */
uhqRouter.post('/:id/hitung', peran('sekretaris', 'admin', 'super_admin'), wajibMidUhq, asyncHandler((req, res) => {
  const u = get('SELECT * FROM uhq WHERE id=?', [req.params.id]);
  if (!u) return gagal(res, 404, 'UHQ tidak ditemukan.');
  let n = 0;
  transaksi(() => {
    for (const peserta of all(`SELECT up.*, s.program FROM uhq_peserta up JOIN santri s ON s.nis=up.nis
                                JOIN uhq_kelompok uk ON uk.id=up.uhq_kelompok_id WHERE uk.uhq_id=?`, [u.id])) {
      const setoran = all("SELECT rt, halaman_sampai FROM uhq_setoran WHERE peserta_id=? AND jenis='Ujian'", [peserta.id]);
      const rata = setoran.length ? Math.round((setoran.reduce((a, s) => a + s.rt, 0) / setoran.length) * 100) / 100 : null;
      const akhir = targetKeHalaman(peserta.target_akhir);
      const posisiTerakhir = setoran.reduce((posisi, item) => Math.max(posisi, Number(item.halaman_sampai) || 0), 0);
      const capai = akhir !== null && posisiTerakhir >= akhir;
      const proses = get('SELECT nilai_proses FROM hasil_periode WHERE ref=? AND nis=? ORDER BY id DESC LIMIT 1', [u.periode_id, peserta.nis])?.nilai_proses ?? null;
      run(`INSERT INTO uhq_hasil (peserta_id, nilai_uhq, nilai_proses, gabungan, status, keterangan, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(peserta_id) DO UPDATE SET nilai_uhq=excluded.nilai_uhq, nilai_proses=excluded.nilai_proses,
             gabungan=excluded.gabungan, status=excluded.status, keterangan=excluded.keterangan, updated_at=excluded.updated_at`,
        [peserta.id, rata, proses, hitungGabungan(proses, rata, getPengaturan('bobot_akhir', {})),
         capai ? 'Lulus' : 'Belum Lulus', peserta.udzur ? 'Udzur' : null, now()]);
      n++;
    }
  });
  return sukses(res, { dihitung: n }, `${n} peserta dihitung.`);
}));

/** Finalkan: yang belum target → Tidak Lulus dengan nilai tetap; udzur → Ditunda. */
uhqRouter.post('/:id/finalkan', peran('sekretaris', 'admin', 'super_admin'), wajibMidUhq, asyncHandler((req, res) => {
  const u = get('SELECT * FROM uhq WHERE id=?', [req.params.id]);
  if (!u) return gagal(res, 404, 'UHQ tidak ditemukan.');
  if (u.status === 'final') return gagal(res, 400, 'UHQ sudah Final.');
  const evaluasi = all('SELECT hari FROM uhq_evaluasi WHERE uhq_id=?', [u.id]);
  if (new Set(evaluasi.map((item) => Number(item.hari))).size !== 3 || ![1, 2, 3].every((hari) => evaluasi.some((item) => Number(item.hari) === hari)))
    return gagal(res, 400, 'Isi evaluasi hari 1, 2, dan 3 sebelum UHQ difinalkan.');
  transaksi(() => {
    for (const peserta of all(`SELECT up.*, s.program FROM uhq_peserta up JOIN santri s ON s.nis=up.nis
                                JOIN uhq_kelompok uk ON uk.id=up.uhq_kelompok_id WHERE uk.uhq_id=?`, [u.id])) {
      const h = get('SELECT * FROM uhq_hasil WHERE peserta_id=?', [peserta.id]);
      if (!h) continue;
      const setoran = all("SELECT rt FROM uhq_setoran WHERE peserta_id=? AND jenis='Ujian'", [peserta.id]);
      const rata = setoran.length ? Math.round((setoran.reduce((a, s) => a + s.rt, 0) / setoran.length) * 100) / 100 : null;
      const programUjian = peserta.program === 'Biasa' ? 'Biasa' : '30 Juz';
      const hasil = nilaiUhq({ rataRt: rata, lulus: h.status === 'Lulus', program: programUjian,
        praUHQ: peserta.pra_uhq, udzur: !!peserta.udzur, final: true });
      run('UPDATE uhq_hasil SET nilai_uhq=?, status=?, updated_at=? WHERE id=?', [hasil.nilai, hasil.status, now(), h.id]);
    }
    run("UPDATE uhq SET status='final', updated_at=? WHERE id=?", [now(), u.id]);
    log({ tabel: 'uhq', ref_id: u.id, aksi: 'finalkan', oleh: req.user.username });
  });
  return sukses(res, null, 'UHQ Final.');
}));

uhqRouter.post('/:id/buka-final', peran('admin', 'super_admin'), wajibMidUhq, asyncHandler((req, res) => {
  const alasan = body(req).alasan;
  if (!alasan?.trim()) return gagal(res, 400, 'Buka Final wajib beralasan.');
  run("UPDATE uhq SET status='persiapan', updated_at=? WHERE id=?", [now(), req.params.id]);
  log({ tabel: 'uhq', ref_id: req.params.id, aksi: 'buka_final', alasan, oleh: req.user.username });
  return sukses(res, null, 'Final dibuka.');
}));

uhqRouter.put('/hasil/:id', peran('admin', 'super_admin'), wajibMidUhq, asyncHandler((req, res) => {
  const h = get('SELECT * FROM uhq_hasil WHERE id=?', [req.params.id]);
  if (!h) return gagal(res, 404, 'Hasil tidak ditemukan.');
  const alasan = body(req).alasan;
  if (!alasan?.trim()) return gagal(res, 400, 'Koreksi nilai wajib beralasan.');
  const b = body(req);
  run('UPDATE uhq_hasil SET nilai_uhq=?, status=?, keterangan=?, updated_at=? WHERE id=?',
    [b.nilai_uhq ?? h.nilai_uhq, b.status ?? h.status, `Dikoreksi: ${alasan}`, now(), h.id]);
  log({ tabel: 'uhq_hasil', ref_id: String(h.id), aksi: 'koreksi_nilai', alasan, oleh: req.user.username });
  return sukses(res, null, 'Nilai UHQ dikoreksi.');
}));

uhqRouter.get('/:id/hasil', asyncHandler((req, res) => {
  return sukses(res, all(`SELECT h.*, up.nis, s.nama, s.kelas, s.program, up.pra_uhq, up.udzur, uk.kode AS kode_uji
                            FROM uhq_hasil h JOIN uhq_peserta up ON up.id=h.peserta_id
                            JOIN santri s ON s.nis=up.nis JOIN uhq_kelompok uk ON uk.id=up.uhq_kelompok_id
                           WHERE uk.uhq_id=? ORDER BY uk.kode, s.nama`, [req.params.id]));
}));

uhqRouter.get('/:id/hasil/csv', asyncHandler((req, res) => {
  const baris = all(`SELECT s.nis, s.nama, s.kelas, s.program, up.pra_uhq, up.udzur,
                            h.nilai_uhq, h.nilai_proses, h.gabungan, h.status
                       FROM uhq_hasil h JOIN uhq_peserta up ON up.id=h.peserta_id
                       JOIN santri s ON s.nis=up.nis JOIN uhq_kelompok uk ON uk.id=up.uhq_kelompok_id
                      WHERE uk.uhq_id=? ORDER BY uk.kode, s.nama`, [req.params.id]);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="hasil-uhq.csv"');
  return res.send('\uFEFF' + keCsv([
    ['NIS','Nama','Kelas','Program','Pra UHQ','Udzur','Nilai UHQ','Nilai Proses','Gabungan','Status'],
    ...baris.map((b) => [b.nis, b.nama, b.kelas, b.program, b.pra_uhq, b.udzur ? 'Ya' : '', b.nilai_uhq ?? '', b.nilai_proses ?? '', b.gabungan ?? '', b.status ?? '']),
  ]));
}));
