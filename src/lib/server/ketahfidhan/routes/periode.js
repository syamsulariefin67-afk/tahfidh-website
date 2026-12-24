import { Router } from '../lib/router.js';
import { all, get, run, now, transaksi, log } from '../db/index.js';
import { sukses, gagal, asyncHandler, body } from '../lib/http.js';
import { peran } from '../middleware/auth.js';
import { getSesiConfig, sesiUntukTanggal, idSesiAktif, NAMA_HARI } from '../lib/sesi.js';
import { galatTanggalTahunAjaran, mulaiMidTahun, tahunAktif } from '../lib/tahun.js';
import { butuhMenu } from '../lib/akses-menu.js';

export const periodeRouter = Router();
const bisaTulis = (u) => u.peran.some((p) => ['admin', 'sekretaris', 'super_admin'].includes(p));
const MID_PER_SEMESTER = { 1: [1, 2], 2: [3, 4] };
const tambahHari = (s, n) => {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

function bangkitKalender(dari, sampai, hariUHQ = [], opsi = {}) {
  const libur = new Set(hariUHQ);
  const cfg = getSesiConfig();
  const daftarUhq = all("SELECT tanggal_mulai FROM uhq WHERE tanggal_mulai IS NOT NULL AND tanggal_mulai <> ''");
  let d = new Date(`${dari}T00:00:00Z`);
  const akhir = new Date(`${sampai}T00:00:00Z`);
  let n = 0;
  while (d <= akhir) {
    const tanggal = d.toISOString().slice(0, 10);
    const hari = d.getUTCDay();
    if (opsi.pertahankanManual) {
      const ada = get('SELECT sumber FROM kalender_efektif WHERE tanggal=?', [tanggal]);
      if (ada?.sumber === 'manual') { d = new Date(d.getTime() + 86400000); n++; continue; }
    }
    let sesi = { pagi: false, sore: false, malam: false };
    let keterangan = null;
    if (libur.has(tanggal)) {
      keterangan = 'Hari UHQ';
    } else {
      sesi = sesiUntukTanggal(tanggal, cfg, daftarUhq);
      if (!sesi.pagi && !sesi.sore && !sesi.malam) keterangan = hari === 5 ? 'Jumat' : 'Libur';
    }
    const jumlah = [sesi.pagi, sesi.sore, sesi.malam].filter(Boolean).length;
    const efektif = jumlah > 0 && !libur.has(tanggal) ? 1 : 0;
    run(`INSERT INTO kalender_efektif (tanggal,efektif,sesi,sesi_pagi,sesi_sore,sesi_malam,keterangan,sumber,updated_at)
         VALUES (?,?,?,?,?,?,?,'otomatis',?)
         ON CONFLICT(tanggal) DO UPDATE SET efektif=excluded.efektif, sesi=excluded.sesi,
           sesi_pagi=excluded.sesi_pagi, sesi_sore=excluded.sesi_sore, sesi_malam=excluded.sesi_malam,
           keterangan=excluded.keterangan, sumber='otomatis', alasan=NULL, updated_at=excluded.updated_at`,
      [tanggal, efektif, jumlah, sesi.pagi ? 1 : 0, sesi.sore ? 1 : 0, sesi.malam ? 1 : 0, keterangan, now()]);
    d = new Date(d.getTime() + 86400000);
    n++;
  }
  return n;
}

/** Pastikan Mid 1–4 dan Semester 1–2 tersedia untuk satu tahun ajaran. */
export function siapkanPeriodeTahun(tahun) {
  if (!tahun) return { tahun: null, mids: [], semester: [] };
  const mids = [];
  for (const nomor of [1, 2, 3, 4]) {
    const id = `${tahun.id}-M${nomor}`;
    let p = get('SELECT * FROM periode WHERE id=?', [id]);
    if (!p) {
      run(`INSERT INTO periode (id,jenis,nama,tahun_ajaran,tahun_id,urutan,tanggal_mulai,tanggal_selesai,mids,status,created_at,updated_at)
           VALUES (?, 'mid', ?, ?, ?, ?, '', '', NULL, 'rencana', ?, ?)`,
        [id, `Mid ${nomor}`, tahun.nama, tahun.id, nomor, now(), now()]);
      p = get('SELECT * FROM periode WHERE id=?', [id]);
    }
    mids.push({ ...p, semester: nomor <= 2 ? 1 : 2 });
  }

  for (const nomor of [1, 2]) {
    const id = `${tahun.id}-S${nomor}`;
    const daftarMid = MID_PER_SEMESTER[nomor].map((n) => `${tahun.id}-M${n}`);
    let s = get('SELECT * FROM periode WHERE id=?', [id]);
    if (!s) {
      run(`INSERT INTO periode (id,jenis,nama,tahun_ajaran,tahun_id,urutan,tanggal_mulai,tanggal_selesai,mids,status,created_at,updated_at)
           VALUES (?, 'semester', ?, ?, ?, ?, '', '', ?, 'rencana', ?, ?)`,
        [id, `Semester ${nomor}`, tahun.nama, tahun.id, 10 + nomor, JSON.stringify(daftarMid), now(), now()]);
      s = get('SELECT * FROM periode WHERE id=?', [id]);
    } else if (s.jenis !== 'semester' || String(s.tahun_id) !== String(tahun.id)) {
      run("UPDATE periode SET jenis='semester', nama=?, tahun_ajaran=?, tahun_id=?, urutan=?, mids=?, updated_at=? WHERE id=?",
        [`Semester ${nomor}`, tahun.nama, tahun.id, 10 + nomor, JSON.stringify(daftarMid), now(), id]);
    } else if (s.mids !== JSON.stringify(daftarMid)) {
      run('UPDATE periode SET mids=?, updated_at=? WHERE id=?', [JSON.stringify(daftarMid), now(), id]);
    }
  }

  selaraskanSemester(tahun.id);
  return {
    tahun,
    mids,
    semester: [1, 2].map((nomor) => ({
      nomor, nama: `Semester ${nomor}`, mids: MID_PER_SEMESTER[nomor].map((n) => `${tahun.id}-M${n}`),
    })),
  };
}

/** Rentang Semester mengikuti tanggal Mid yang termasuk di dalamnya. */
function selaraskanSemester(tahunId) {
  for (const nomor of [1, 2]) {
    const ids = MID_PER_SEMESTER[nomor].map((n) => `${tahunId}-M${n}`);
    const daftar = all(`SELECT tanggal_mulai, tanggal_selesai FROM periode WHERE id IN (?, ?)`, ids);
    const mulai = daftar.map((m) => m.tanggal_mulai).filter(Boolean).sort()[0] || '';
    const selesai = daftar.map((m) => m.tanggal_selesai).filter(Boolean).sort().pop() || '';
    run('UPDATE periode SET tanggal_mulai=?, tanggal_selesai=?, updated_at=? WHERE id=?',
      [mulai, selesai, now(), `${tahunId}-S${nomor}`]);
  }
}

function bangkitSesi(p) {
  if (!p.tanggal_mulai || !p.tanggal_selesai || p.tanggal_mulai > p.tanggal_selesai) return 0;
  const kelompok = all('SELECT * FROM kelompok WHERE aktif=1 AND terhapus=0 AND tahun_id=?', [p.tahun_id || '']);
  let n = 0;
  for (let d = p.tanggal_mulai; d <= p.tanggal_selesai; d = tambahHari(d, 1)) {
    const h = get('SELECT * FROM kalender_efektif WHERE tanggal=?', [d]);
    if (!h || !h.efektif) continue;
    for (const k of kelompok) {
      for (const shift of ['pagi', 'sore', 'malam']) {
        if (!h[`sesi_${shift}`]) continue;
        run(`INSERT OR IGNORE INTO sesi (id,tahun_id,periode_id,tanggal,shift,kelompok_id,muhaffidh_id,status,created_at)
             VALUES (?,?,?,?,?,?,?,'Rencana',?)`,
          [`SE-${p.id}-${d}-${k.id}-${shift}`, p.tahun_id, p.id, d, shift, k.id, k.muhaffidh_id, now()]);
        n++;
      }
    }
  }
  return n;
}

function validasiTahunAktifPeriode(p) {
  const tahun = p?.tahun_id ? get('SELECT status,nama FROM tahun_ajaran WHERE id=?', [p.tahun_id]) : null;
  return tahun?.status === 'Aktif' ? null : `Tahun ajaran ${tahun?.nama || ''} belum aktif. Tidak ada sesi atau kegiatan yang dapat dijalankan.`;
}

periodeRouter.get('/', asyncHandler((req, res) => {
  let sql = 'SELECT p.*, t.nama AS nama_tahun FROM periode p LEFT JOIN tahun_ajaran t ON t.id=p.tahun_id WHERE 1=1';
  const p = [];
  if (req.query.tahun) { sql += ' AND p.tahun_id=?'; p.push(req.query.tahun); }
  sql += ' ORDER BY p.urutan, p.id';
  return sukses(res, all(sql, p));
}));

periodeRouter.get('/berjalan', asyncHandler((req, res) => {
  const tahun = tahunAktif();
  if (!tahun) return sukses(res, { tahun: null, mids: [], semester: [], aktif: null, mulai_mid: 1 });
  const data = siapkanPeriodeTahun(tahun);
  return sukses(res, { ...data, mulai_mid: mulaiMidTahun(tahun), aktif: data.mids.find((m) => m.status === 'terbuka') || null });
}));

periodeRouter.get('/:id/detail', asyncHandler((req, res) => {
  const p = get('SELECT * FROM periode WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Periode tidak ditemukan.');
  const sesi = all('SELECT status, COUNT(*) n FROM sesi WHERE periode_id=? GROUP BY status', [p.id]);
  const efektif = (get(`SELECT COUNT(*) n FROM kalender_efektif WHERE tanggal BETWEEN ? AND ? AND efektif=1`, [p.tanggal_mulai, p.tanggal_selesai])).n;
  return sukses(res, {
    ...p,
    aturan_beku: p.aturan_beku ? JSON.parse(p.aturan_beku) : null,
    mids: p.mids ? JSON.parse(p.mids) : null,
    sesi: Object.fromEntries(sesi.map((x) => [x.status, x.n])),
    hari_efektif: efektif,
  });
}));

periodeRouter.get('/:id', asyncHandler((req, res) => {
  const p = get('SELECT * FROM periode WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Periode tidak ditemukan.');
  return sukses(res, { ...p, aturan_beku: p.aturan_beku ? JSON.parse(p.aturan_beku) : null, mids: p.mids ? JSON.parse(p.mids) : null });
}));

function tahunDariPeriode(p) {
  if (p?.tahun_id) return get('SELECT * FROM tahun_ajaran WHERE id=?', [p.tahun_id]);
  if (p?.tahun_ajaran) return get('SELECT * FROM tahun_ajaran WHERE nama=?', [p.tahun_ajaran]);
  return null;
}

function galatTanggalPeriode(p, ...daftarTanggal) {
  const tahun = tahunDariPeriode(p);
  for (const tanggal of daftarTanggal) {
    const galat = galatTanggalTahunAjaran(tahun, tanggal);
    if (galat) return galat;
  }
  return null;
}

periodeRouter.post('/', peran('admin', 'sekretaris', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  for (const k of ['id', 'nama', 'jenis', 'tahun_ajaran'])
    if (!b[k]) return gagal(res, 400, `${k} wajib diisi.`);
  if (!['mid', 'semester'].includes(b.jenis)) return gagal(res, 400, 'Jenis harus mid atau semester.');
  const galatTanggalBaru = galatTanggalPeriode({ tahun_id: b.tahun_id, tahun_ajaran: b.tahun_ajaran }, b.tanggal_mulai, b.tanggal_selesai);
  if (galatTanggalBaru) return gagal(res, 400, galatTanggalBaru);
  if (b.jenis === 'semester') {
    if (!Array.isArray(b.mids) || !b.mids.length) return gagal(res, 400, 'Pilih minimal satu Mid untuk Semester.');
    const dipilih = b.mids.map((id) => get('SELECT id, jenis, tahun_id FROM periode WHERE id=?', [id]));
    if (dipilih.some((mid) => !mid || mid.jenis !== 'mid' || String(mid.tahun_id) !== String(b.tahun_id)))
      return gagal(res, 400, 'Semester hanya dapat mengambil Mid dari tahun ajaran yang sama.');
    if (new Set(b.mids).size !== b.mids.length) return gagal(res, 400, 'Mid yang sama tidak boleh dipilih dua kali.');
  }
  run(`INSERT INTO periode (id,jenis,nama,tahun_ajaran,tahun_id,urutan,tanggal_mulai,tanggal_selesai,mids,status,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,'rencana',?,?)`,
    [b.id, b.jenis, b.nama, b.tahun_ajaran, b.tahun_id || null, Number(b.urutan || 0), b.tanggal_mulai || '', b.tanggal_selesai || '',
     b.mids ? JSON.stringify(b.mids) : null, now(), now()]);
  return sukses(res, get('SELECT * FROM periode WHERE id=?', [b.id]), 'Periode dibuat (Rencana).');
}));

periodeRouter.put('/:id', peran('admin', 'sekretaris', 'super_admin'), asyncHandler((req, res) => {
  const p = get('SELECT * FROM periode WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Periode tidak ditemukan.');
  if (p.status !== 'rencana') return gagal(res, 400, 'Tanggal hanya bisa diubah saat status Rencana.');
  const b = { ...p, ...body(req) };
  if (!b.tanggal_mulai) return gagal(res, 400, 'Tanggal mulai wajib diisi.');
  if (b.tanggal_selesai && b.tanggal_mulai > b.tanggal_selesai) return gagal(res, 400, 'Tanggal selesai harus setelah tanggal mulai.');
  const galatTanggal = galatTanggalPeriode(p, b.tanggal_mulai, b.tanggal_selesai);
  if (galatTanggal) return gagal(res, 400, galatTanggal);
  const batasAkhir = b.tanggal_selesai || '9999-12-31';
  const tabrakan = get(`SELECT id,nama FROM periode WHERE tahun_id = ? AND id<>? AND jenis='mid' AND tanggal_mulai<>''
      AND ? <= IF(tanggal_selesai='', '9999-12-31', tanggal_selesai) AND tanggal_mulai <= ? LIMIT 1`,
    [p.tahun_id, p.id, b.tanggal_mulai, batasAkhir]);
  if (tabrakan) return gagal(res, 400, `Rentang bertabrakan dengan ${tabrakan.nama}.`);
  run('UPDATE periode SET nama=?,tanggal_mulai=?,tanggal_selesai=?,mids=?,updated_at=? WHERE id=?',
    [b.nama, b.tanggal_mulai, b.tanggal_selesai, b.mids ? JSON.stringify(b.mids) : null, now(), p.id]);
  if (p.jenis === 'mid') selaraskanSemester(p.tahun_id);
  return sukses(res, get('SELECT * FROM periode WHERE id=?', [p.id]), 'Tanggal Mid disimpan.');
}));

/** Buka Mid: bangkitkan kalender & sesi. */
periodeRouter.post('/:id/buka', peran('admin', 'sekretaris', 'super_admin'), asyncHandler((req, res) => {
  const p = get('SELECT * FROM periode WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Periode tidak ditemukan.');
  const tahunError = validasiTahunAktifPeriode(p);
  if (tahunError) return gagal(res, 409, tahunError);
  if (p.status !== 'rencana') return gagal(res, 400, `Status ${p.status}, bukan Rencana.`);
  if (!p.tanggal_mulai) return gagal(res, 400, 'Isi tanggal mulai Mid terlebih dahulu.');
  const galatTanggal = galatTanggalPeriode(p, p.tanggal_mulai, p.tanggal_selesai);
  if (galatTanggal) return gagal(res, 400, galatTanggal);
  if (p.jenis === 'mid') {
    const tahunPeriode = tahunDariPeriode(p);
    const mulai = mulaiMidTahun(tahunPeriode);
    if (Number(p.urutan) < mulai)
      return gagal(res, 409, `${p.nama} dilewati. Tahun ajaran ${tahunPeriode?.nama || ''} dimulai dari Mid ${mulai}.`);
    const sebelumnya = get(`SELECT id,nama,status FROM periode
        WHERE tahun_id=? AND jenis='mid' AND urutan<? AND urutan>=? ORDER BY urutan DESC LIMIT 1`, [p.tahun_id, p.urutan, mulai]);
    if (sebelumnya && sebelumnya.status !== 'disetujui')
      return gagal(res, 409, `${sebelumnya.nama} belum ditutup dan disetujui. Tutup lalu setujui ${sebelumnya.nama} terlebih dahulu sebelum membuka ${p.nama}.`);
  }
  const lain = p.jenis === 'mid'
    ? get("SELECT id, nama FROM periode WHERE tahun_id=? AND jenis='mid' AND status='terbuka' AND id<>?", [p.tahun_id, p.id])
    : null;
  if (lain) return gagal(res, 409, `${lain.nama} masih aktif. Tutup dulu sebelum membuka ${p.nama}.`);
  const hariIni = new Date().toISOString().slice(0, 10);
  const sampai = p.tanggal_selesai || (p.tanggal_mulai <= hariIni ? hariIni : p.tanggal_mulai);
  let n = 0;
  transaksi(() => {
    bangkitKalender(p.tanggal_mulai, sampai, body(req).hari_uhq || [], { pertahankanManual: true });
    n = bangkitSesi({ ...p, tanggal_selesai: sampai });
    const efektif = (get('SELECT COUNT(*) n FROM kalender_efektif WHERE tanggal BETWEEN ? AND ? AND efektif=1', [p.tanggal_mulai, sampai])).n;
    run("UPDATE periode SET status='terbuka', sesi_acuan=?, dibuka_oleh=?, dibuka_pada=?, updated_at=? WHERE id=?",
      [efektif, req.user.nama, now().slice(0, 10), now(), p.id]);
    log({ tabel: 'periode', ref_id: p.id, aksi: 'buka', detail: { sesi: n }, oleh: req.user.username });
  });
  return sukses(res, { sesi: n }, `${p.nama} dibuka. ${n} sesi dibangkitkan.`);
}));

/** Tutup Mid: wajib tanggal selesai; setelah ini data tidak dapat diedit lagi. */
function tutupPeriode(req, res) {
  const p = get('SELECT * FROM periode WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Periode tidak ditemukan.');
  const tahunError = validasiTahunAktifPeriode(p);
  if (tahunError) return gagal(res, 409, tahunError);
  if (p.status !== 'terbuka') return gagal(res, 400, 'Mid harus aktif sebelum ditutup.');
  const b = body(req);
  const selesai = String(b.tanggal_selesai || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(selesai)) return gagal(res, 400, 'Tanggal selesai wajib diisi untuk menutup Mid.');
  if (!p.tanggal_mulai) return gagal(res, 400, 'Mid belum memiliki tanggal mulai.');
  if (selesai < p.tanggal_mulai) return gagal(res, 400, 'Tanggal selesai tidak boleh sebelum tanggal mulai.');
  const galatTanggal = galatTanggalPeriode(p, selesai);
  if (galatTanggal) return gagal(res, 400, galatTanggal);
  const aktivitasTerakhir = get(`SELECT MAX(tanggal) AS tanggal FROM (
      SELECT tanggal FROM setoran_harian WHERE periode_id=? OR (periode_id IS NULL AND tanggal>=?)
      UNION ALL SELECT tanggal FROM roling WHERE periode_id=? OR (periode_id IS NULL AND tanggal>=?)
    ) aktivitas`, [p.id, p.tanggal_mulai, p.id, p.tanggal_mulai])?.tanggal;
  if (aktivitasTerakhir && selesai < aktivitasTerakhir)
    return gagal(res, 409, `Tanggal selesai tidak boleh sebelum data kegiatan terakhir (${aktivitasTerakhir}). Semua kegiatan harus tercakup dalam Mid ini.`);
  const alasan = b.alasan || null;
  let n = 0;
  transaksi(() => {
    bangkitKalender(p.tanggal_mulai, selesai, [], { pertahankanManual: true });
    n = bangkitSesi({ ...p, tanggal_selesai: selesai });
    const efektif = (get('SELECT COUNT(*) n FROM kalender_efektif WHERE tanggal BETWEEN ? AND ? AND efektif=1', [p.tanggal_mulai, selesai])).n;
    // Pastikan seluruh kegiatan dalam rentang Mid ini terhubung ke Mid tersebut.
    run('UPDATE setoran_harian SET periode_id=? WHERE periode_id IS NULL AND tanggal BETWEEN ? AND ?', [p.id, p.tanggal_mulai, selesai]);
    run('UPDATE roling SET periode_id=? WHERE periode_id IS NULL AND tanggal BETWEEN ? AND ?', [p.id, p.tanggal_mulai, selesai]);
    run(`UPDATE periode SET tanggal_selesai=?, status='terkunci', sesi_acuan=?, dikunci_oleh=?, dikunci_pada=?, catatan=?, updated_at=? WHERE id=?`,
      [selesai, efektif, req.user.nama, now().slice(0, 10), alasan, now(), p.id]);
    selaraskanSemester(p.tahun_id);
    log({ tabel: 'periode', ref_id: p.id, aksi: 'tutup', detail: { sesi: n, tanggal_selesai: selesai }, alasan, oleh: req.user.username });
  });
  return sukses(res, { sesi: n, tanggal_selesai: selesai }, `${p.nama} ditutup. Data pada rentang ini tidak dapat diedit lagi.`);
}

periodeRouter.post('/:id/tutup', peran('admin', 'super_admin'), asyncHandler(tutupPeriode));
periodeRouter.post('/:id/kunci', peran('admin', 'super_admin'), asyncHandler(tutupPeriode));

periodeRouter.post('/:id/buka-kunci', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const p = get('SELECT * FROM periode WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Periode tidak ditemukan.');
  const tahunError = validasiTahunAktifPeriode(p);
  if (tahunError) return gagal(res, 409, tahunError);
  if (p.status !== 'terkunci') return gagal(res, 400, 'Mid bukan Terkunci.');
  if (p.jenis === 'mid') {
    const sesudah = get(`SELECT id,nama FROM periode
        WHERE tahun_id=? AND jenis='mid' AND urutan>? AND status<>'rencana' ORDER BY urutan LIMIT 1`, [p.tahun_id, p.urutan]);
    if (sesudah) return gagal(res, 409, `${sesudah.nama} sudah dimulai. Mid sebelumnya tidak dapat dibuka kembali karena urutan Mid harus berjalan berurutan.`);
  }
  const alasan = body(req).alasan;
  if (!alasan?.trim()) return gagal(res, 400, 'Buka kunci wajib beralasan.');
  run("UPDATE periode SET status='terbuka', catatan=?, updated_at=? WHERE id=?", [alasan, now(), p.id]);
  log({ tabel: 'periode', ref_id: p.id, aksi: 'buka_kunci', alasan, oleh: req.user.username });
  return sukses(res, null, 'Periode dibuka kembali.');
}));

periodeRouter.post('/:id/setujui', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const p = get('SELECT * FROM periode WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Periode tidak ditemukan.');
  const tahunError = validasiTahunAktifPeriode(p);
  if (tahunError) return gagal(res, 409, tahunError);
  if (p.status !== 'terkunci') return gagal(res, 400, 'Periode harus Terkunci sebelum Disetujui.');
  run("UPDATE periode SET status='disetujui', updated_at=? WHERE id=?", [now(), p.id]);
  log({ tabel: 'periode', ref_id: p.id, aksi: 'setujui', oleh: req.user.username });
  return sukses(res, null, 'Periode disetujui.');
}));

// ---------------- Kalender ----------------
const KOLOM_SESI = { pagi: 'sesi_pagi', sore: 'sesi_sore', malam: 'sesi_malam' };

periodeRouter.get('/kalender/konfigurasi', butuhMenu('pengaturan'), asyncHandler((req, res) => {
  return sukses(res, getSesiConfig());
}));

periodeRouter.get('/kalender/hari/:tanggal', asyncHandler((req, res) => {
  const tanggal = req.params.tanggal;
  pastikanKalenderUntukRentang(tanggal, tanggal);
  const k = get('SELECT * FROM kalender_efektif WHERE tanggal=?', [tanggal]);
  const cfg = getSesiConfig();
  if (k) return sukses(res, { tanggal, kalender: k, config: cfg });
  const sesi = sesiUntukTanggal(tanggal, cfg);
  return sukses(res, {
    tanggal,
    kalender: { tanggal, efektif: 1, sesi: sesi.ids.length, sesi_pagi: sesi.pagi ? 1 : 0, sesi_sore: sesi.sore ? 1 : 0, sesi_malam: sesi.malam ? 1 : 0, sumber: 'otomatis', keterangan: null },
    config: cfg,
  });
}));

periodeRouter.post('/kalender/:tanggal/ubah', peran('admin', 'sekretaris', 'super_admin'), asyncHandler((req, res) => {
  const tanggal = req.params.tanggal;
  const tahun = tahunAktif();
  if (!tahun) return gagal(res, 409, 'Aktifkan tahun ajaran terlebih dahulu sebelum mengatur kalender.');
  const galatTanggal = galatTanggalTahunAjaran(tahun, tanggal);
  if (galatTanggal) return gagal(res, 400, galatTanggal);
  const b = body(req);
  const h = get('SELECT * FROM kalender_efektif WHERE tanggal=?', [tanggal]);
  const cfg = getSesiConfig();
  const action = b.action || 'otomatis';
  const keterangan = (b.keterangan ?? h?.keterangan ?? null) || null;

  if (action === 'otomatis') {
    bangkitKalender(tanggal, tanggal, [], { pertahankanManual: false });
    run('UPDATE kalender_efektif SET keterangan=?, updated_at=? WHERE tanggal=?', [keterangan, now(), tanggal]);
    return sukses(res, get('SELECT * FROM kalender_efektif WHERE tanggal=?', [tanggal]), 'Dikembalikan ke aturan otomatis.');
  }

  if (action === 'libur') {
    run(`INSERT INTO kalender_efektif (tanggal,efektif,sesi,sesi_pagi,sesi_sore,sesi_malam,keterangan,alasan,sumber,updated_at)
         VALUES (?,0,0,0,0,0,?,?,'manual',?)
         ON CONFLICT(tanggal) DO UPDATE SET efektif=0,sesi=0,sesi_pagi=0,sesi_sore=0,sesi_malam=0,
           keterangan=excluded.keterangan,alasan=excluded.alasan,sumber='manual',updated_at=excluded.updated_at`,
      [tanggal, keterangan, keterangan, now()]);
    return sukses(res, get('SELECT * FROM kalender_efektif WHERE tanggal=?', [tanggal]), 'Hari ditandai libur.');
  }

  // Sesi manual. Dukung payload boolean (baru) maupun angka sesi 1/2 (lama).
  let flags;
  const adaFlag = ['sesi_pagi', 'sesi_sore', 'sesi_malam'].some((k) => b[k] !== undefined);
  if (adaFlag) {
    flags = { pagi: !!b.sesi_pagi, sore: !!b.sesi_sore, malam: !!b.sesi_malam };
  } else if (Number(b.sesi) === 1) {
    flags = { pagi: true, sore: false, malam: false };
  } else if (Number(b.sesi) === 2) {
    flags = { pagi: true, sore: true, malam: false };
  } else {
    const s = sesiUntukTanggal(tanggal, cfg);
    flags = { pagi: s.pagi, sore: s.sore, malam: s.malam };
  }
  const aktif = idSesiAktif(cfg);
  for (const id of Object.keys(flags)) if (!aktif.includes(id)) flags[id] = false;
  const jumlah = [flags.pagi, flags.sore, flags.malam].filter(Boolean).length;
  const efektif = jumlah > 0 ? 1 : 0;

  run(`INSERT INTO kalender_efektif (tanggal,efektif,sesi,sesi_pagi,sesi_sore,sesi_malam,keterangan,alasan,sumber,updated_at)
       VALUES (?,?,?,?,?,?,?,?, 'manual', ?)
       ON CONFLICT(tanggal) DO UPDATE SET efektif=excluded.efektif,sesi=excluded.sesi,
         sesi_pagi=excluded.sesi_pagi,sesi_sore=excluded.sesi_sore,sesi_malam=excluded.sesi_malam,
         keterangan=excluded.keterangan,alasan=excluded.alasan,sumber='manual',updated_at=excluded.updated_at`,
    [tanggal, efektif, jumlah, flags.pagi ? 1 : 0, flags.sore ? 1 : 0, flags.malam ? 1 : 0, keterangan, keterangan, now()]);
  return sukses(res, get('SELECT * FROM kalender_efektif WHERE tanggal=?', [tanggal]), efektif ? 'Sesi hari disimpan.' : 'Hari tanpa sesi disimpan (libur).');
}));

function pastikanKalenderUntukRentang(dari, sampai) {
  if (!dari || !sampai || dari > sampai) return 0;
  const tahun = tahunAktif();
  if (!tahun) return 0;
  const mids = all("SELECT tanggal_mulai, tanggal_selesai, status FROM periode WHERE tahun_id=? AND jenis='mid' AND tanggal_mulai<>'' ORDER BY urutan", [tahun.id]);
  let dibuat = 0;
  for (const mid of mids) {
    // Kalender otomatis mengikuti Mid: hanya bangkit saat rentang Mid mencakup tanggal diminta.
    const akhirMid = mid.tanggal_selesai || (mid.status === 'terbuka' ? new Date().toISOString().slice(0, 10) : mid.tanggal_mulai);
    const mulai = dari < mid.tanggal_mulai ? mid.tanggal_mulai : dari;
    const selesai = sampai > akhirMid ? akhirMid : sampai;
    if (mulai && selesai && mulai <= selesai) {
      dibuat += bangkitKalender(mulai, selesai, [], { pertahankanManual: true });
    }
  }
  return dibuat;
}

periodeRouter.get('/kalender/list', asyncHandler((req, res) => {
  const { dari, sampai } = req.query;
  pastikanKalenderUntukRentang(dari, sampai);
  let sql = 'SELECT * FROM kalender_efektif WHERE 1=1';
  const params = [];
  if (dari) { sql += ' AND tanggal>=?'; params.push(dari); }
  if (sampai) { sql += ' AND tanggal<=?'; params.push(sampai); }
  sql += ' ORDER BY tanggal';
  return sukses(res, all(sql, params));
}));

periodeRouter.post('/kalender/rentang', peran('admin', 'sekretaris', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  const dari = String(b.dari || '').trim();
  const sampai = String(b.sampai || '').trim();
  if (!dari || !sampai) return gagal(res, 400, 'Tanggal dari dan sampai wajib diisi.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dari) || !/^\d{4}-\d{2}-\d{2}$/.test(sampai)) return gagal(res, 400, 'Format tanggal harus YYYY-MM-DD.');
  if (dari > sampai) return gagal(res, 400, 'Tanggal dari tidak boleh melebihi tanggal sampai.');
  const tahun = tahunAktif();
  if (!tahun) return gagal(res, 409, 'Aktifkan tahun ajaran terlebih dahulu sebelum mengatur kalender.');
  for (const tanggal of [dari, sampai]) {
    const galatTanggal = galatTanggalTahunAjaran(tahun, tanggal);
    if (galatTanggal) return gagal(res, 400, galatTanggal);
  }
  const action = b.action === 'otomatis' ? 'otomatis' : 'libur';
  const keterangan = (b.keterangan || '').trim() || null;
  let jumlah = 0;
  transaksi(() => {
    if (action === 'otomatis') {
      jumlah = bangkitKalender(dari, sampai, [], { pertahankanManual: false });
      return;
    }
    let d = new Date(`${dari}T00:00:00Z`);
    const akhir = new Date(`${sampai}T00:00:00Z`);
    while (d <= akhir) {
      const tanggal = d.toISOString().slice(0, 10);
      run(`INSERT INTO kalender_efektif (tanggal,efektif,sesi,sesi_pagi,sesi_sore,sesi_malam,keterangan,alasan,sumber,updated_at)
           VALUES (?,0,0,0,0,0,?,?,'manual',?)
           ON CONFLICT(tanggal) DO UPDATE SET efektif=0,sesi=0,sesi_pagi=0,sesi_sore=0,sesi_malam=0,
             keterangan=excluded.keterangan,alasan=excluded.alasan,sumber='manual',updated_at=excluded.updated_at`,
        [tanggal, keterangan, keterangan, now()]);
      jumlah++;
      d = new Date(d.getTime() + 86400000);
    }
  });
  return sukses(res, { jumlah, dari, sampai, action },
    action === 'otomatis' ? `${jumlah} tanggal dikembalikan ke jadwal otomatis.` : `${jumlah} tanggal ditandai libur.`);
}));

periodeRouter.post('/kalender/bangkitkan', peran('admin', 'sekretaris', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  if (!b.dari || !b.sampai) return gagal(res, 400, 'Tanggal dari dan sampai wajib diisi.');
  const tahun = tahunAktif();
  if (!tahun) return gagal(res, 409, 'Aktifkan tahun ajaran terlebih dahulu sebelum membangkitkan kalender.');
  if (b.dari > b.sampai) return gagal(res, 400, 'Tanggal dari tidak boleh melebihi tanggal sampai.');
  for (const tanggal of [b.dari, b.sampai]) {
    const galatTanggal = galatTanggalTahunAjaran(tahun, tanggal);
    if (galatTanggal) return gagal(res, 400, galatTanggal);
  }
  const n = bangkitKalender(b.dari, b.sampai, b.hari_uhq || [], { pertahankanManual: b.paksa !== true });
  return sukses(res, { dibuat: n }, `Kalender ${n} hari berhasil dibangkitkan.`);
}));

periodeRouter.post('/kalender/:tanggal/toggle', peran('admin', 'sekretaris', 'super_admin'), asyncHandler((req, res) => {
  const tahun = tahunAktif();
  if (!tahun) return gagal(res, 409, 'Aktifkan tahun ajaran terlebih dahulu sebelum mengatur kalender.');
  const galatTanggal = galatTanggalTahunAjaran(tahun, req.params.tanggal);
  if (galatTanggal) return gagal(res, 400, galatTanggal);
  const h = get('SELECT * FROM kalender_efektif WHERE tanggal=?', [req.params.tanggal]);
  if (!h) return gagal(res, 404, 'Tanggal belum ada di kalender.');
  if (h.efektif) {
    const alasan = body(req).alasan;
    if (!alasan?.trim()) return gagal(res, 400, 'Alasan wajib diisi saat menandai tidak efektif.');
    run('UPDATE kalender_efektif SET efektif=0,sesi=0,sesi_pagi=0,sesi_sore=0,sesi_malam=0,alasan=?,sumber=?,updated_at=? WHERE tanggal=?',
      [alasan, 'manual', now(), h.tanggal]);
    return sukses(res, null, 'Ditandai tidak efektif.');
  }
  const sesi = sesiUntukTanggal(h.tanggal, getSesiConfig());
  if (!sesi.ids.length) return gagal(res, 400, 'Tidak ada sesi aktif untuk hari ini menurut pengaturan.');
  run('UPDATE kalender_efektif SET efektif=1,sesi=?,sesi_pagi=?,sesi_sore=?,sesi_malam=?,keterangan=NULL,alasan=NULL,sumber="manual",updated_at=? WHERE tanggal=?',
    [sesi.ids.length, sesi.pagi ? 1 : 0, sesi.sore ? 1 : 0, sesi.malam ? 1 : 0, now(), h.tanggal]);
  return sukses(res, null, 'Dikembalikan efektif.');
}));

export function periodeTerkunci(tanggal) {
  return get(`SELECT id,nama,status FROM periode WHERE tanggal_mulai<>'' AND tanggal_mulai<=? AND (tanggal_selesai='' OR tanggal_selesai>=?)
    AND status IN ('terkunci','disetujui') ORDER BY urutan DESC LIMIT 1`, [tanggal, tanggal]) || null;
}
export function periodeUntukTanggal(tanggal) {
  return get(`SELECT * FROM periode WHERE tanggal_mulai<>'' AND tanggal_mulai<=? AND (tanggal_selesai='' OR tanggal_selesai>=?)
    ORDER BY urutan DESC LIMIT 1`, [tanggal, tanggal]) || null;
}

export function midUntukTanggal(tanggal) {
  return get(`SELECT * FROM periode WHERE jenis='mid' AND tanggal_mulai<>'' AND tanggal_mulai<=?
      AND (tanggal_selesai='' OR tanggal_selesai>=?) ORDER BY urutan DESC LIMIT 1`, [tanggal, tanggal]) || null;
}

/** Mid yang sedang dibuka; kegiatan dan sesi hanya boleh berjalan di periode ini. */
export function midTerbuka(periodeId) {
  if (!periodeId) return null;
  return get(`SELECT p.* FROM periode p JOIN tahun_ajaran t ON t.id=p.tahun_id
              WHERE p.id=? AND p.jenis='mid' AND p.status='terbuka' AND t.status='Aktif'`, [periodeId]) || null;
}

export function midTerbukaUntukTanggal(tanggal) {
  if (!tanggal) return null;
  return get(`SELECT p.* FROM periode p JOIN tahun_ajaran t ON t.id=p.tahun_id
              WHERE p.jenis='mid' AND p.tanggal_mulai<>'' AND p.tanggal_mulai<=?
                AND (p.tanggal_selesai='' OR p.tanggal_selesai>=?)
                AND p.status='terbuka' AND t.status='Aktif'
              ORDER BY p.urutan DESC LIMIT 1`, [tanggal, tanggal]) || null;
}
