import { Router } from '../lib/router.js';
import { all, get, run, now, transaksi, log } from '../db/index.js';
import { parseKelas, PILIHAN_PROGRAM, PILIHAN_KATEGORI, PILIHAN_STATUS_SANTRI, programKelompokCocok, pesanProgramKelompok } from '../lib/data-induk.js';
import { konfigurasiDataInduk, ambilSemuaSantriApi } from '../lib/data-induk-api.js';
import { bacaTabel, kolomHilang, barisKeObjek, keCsv, normCell } from '../lib/csv.js';
import { tahunAktif, tahunDipakai } from '../lib/tahun.js';
import { subqueryRollingTerbaru } from '../lib/rolling.js';
import { sukses, gagal, asyncHandler, body } from '../lib/http.js';
import { peran } from '../middleware/auth.js';

export const santriRouter = Router();

function normProgram(v) {
  const s = normCell(v).toLowerCase().replace(/[^a-z]/g, '');
  if (s === 'biasa') return 'Biasa';
  if (s === 'takhassus' || s === 'takhasus') return 'Takhassus';
  if (s === 'mak') return 'MAK';
  return '';
}
function normKategori(v) {
  const s = normCell(v).toLowerCase().replace(/[^a-z]/g, '');
  if (s === 'reguler' || s === 'regular') return 'Reguler';
  if (s === 'akselerasi' || s === 'aksel') return 'Akselerasi';
  if (s === 'intensif') return 'Intensif';
  return '';
}
function normStatusSantri(v) {
  const s = normCell(v).toLowerCase().replace(/[^a-z]/g, '');
  if (!s) return 'Aktif';
  if (s === 'aktif' || s === 'active') return 'Aktif';
  if (s === 'nonaktif' || s === 'tidakaktif') return 'Nonaktif';
  if (s === 'lulus') return 'Lulus';
  if (s === 'keluar' || s === 'pindah') return 'Keluar';
  return '';
}

function validasi(b, { baru = true } = {}) {
  const errors = [];
  if (baru && !b.nis) errors.push('NIS wajib diisi.');
  if (!b.nama) errors.push('Nama wajib diisi.');
  const kelas = parseKelas(b.kelas);
  if (!kelas.ok) errors.push(kelas.error);
  // Data lokal santri Data Induk boleh masih kosong dan diisi lewat impor data lokal.
  const bolehKosong = !baru && b.sumber_data === 'api';
  if (b.program || !bolehKosong) {
    if (!PILIHAN_PROGRAM.includes(b.program)) errors.push(`Program "${b.program || ''}" tidak dikenal. Pilih: ${PILIHAN_PROGRAM.join(', ')}.`);
  }
  if (b.kategori || !bolehKosong) {
    if (!PILIHAN_KATEGORI.includes(b.kategori)) errors.push(`Kategori "${b.kategori || ''}" tidak dikenal. Pilih: ${PILIHAN_KATEGORI.join(', ')}.`);
  }
  if (b.status || !bolehKosong) {
    if (!PILIHAN_STATUS_SANTRI.includes(b.status)) errors.push(`Status "${b.status || ''}" tidak dikenal. Pilih: ${PILIHAN_STATUS_SANTRI.join(', ')}.`);
  }
  return { errors, kelas };
}

function validasiRelasi(b, { cekProgram = true } = {}) {
  const err = [];
  const kel = b.kelompok_id || null;
  const thn = b.tahun_id || null;
  const mur = b.mursyid_id || null;
  if (kel) {
    const group = get('SELECT id, kode, nama, jenis, program FROM kelompok WHERE id=? AND terhapus=0', [kel]);
    if (!group) err.push(`Kelompok "${kel}" tidak ditemukan. Pilih ulang kelompok.`);
    else if (cekProgram && !b.program) err.push('Program santri wajib diisi sebelum memilih kelompok.');
    else if (cekProgram && b.program && !programKelompokCocok(b.program, group)) err.push(pesanProgramKelompok(b.program, group));
  }
  if (thn && !get('SELECT id FROM tahun_ajaran WHERE id=?', [thn])) err.push(`Tahun ajaran "${thn}" tidak ditemukan. Pilih ulang tahun ajaran.`);
  if (mur && !get('SELECT id FROM orang WHERE id=?', [mur])) err.push(`Mursyid "${mur}" tidak ditemukan. Pilih ulang mursyid.`);
  return err;
}

function simpan(b, kelas) {
  b.kelas = String(b.kelas || '').slice(0, 64);
  b.kelompok_id = b.kelompok_id || null;
  b.tahun_id = b.tahun_id || null;
  b.mursyid_id = b.mursyid_id || null;
  run(`INSERT INTO santri (nis,nama,kelas,tingkat,jurusan,rombel,asal,program,kategori,status,
         kelompok_id,tahun_id,mursyid_id,posisi_awal_k,posisi_kini_k,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(nis) DO UPDATE SET nama=excluded.nama, kelas=excluded.kelas, tingkat=excluded.tingkat,
         jurusan=excluded.jurusan, rombel=excluded.rombel, asal=excluded.asal, program=excluded.program,
         kategori=excluded.kategori, status=excluded.status, kelompok_id=excluded.kelompok_id,
         tahun_id=excluded.tahun_id, mursyid_id=excluded.mursyid_id,
         posisi_awal_k=excluded.posisi_awal_k, posisi_kini_k=excluded.posisi_kini_k,
         terhapus=0, updated_at=excluded.updated_at`,
    [b.nis, b.nama, b.kelas, kelas.tingkat, kelas.jurusan || null, kelas.rombel || null, b.asal || null,
     b.program || null, b.kategori || null, b.status || null, b.kelompok_id || null, b.tahun_id || null, b.mursyid_id || null,
     Number(b.posisi_awal_k || 0), Number(b.posisi_kini_k || 0), now(), now()]);
}

function catatPenempatan(nis, tahunId, kelompokId, mursyidId, alasan, oleh) {
  const tahun = tahunId || null;
  if (!tahun) return; // tanpa tahun tidak dibuat riwayat penempatan
  run('UPDATE penempatan SET selesai=? WHERE nis=? AND tahun_id=? AND selesai IS NULL', [now().slice(0, 10), nis, tahun]);
  run(`INSERT INTO penempatan (nis,tahun_id,kelompok_id,mursyid_id,mulai,selesai,alasan,oleh,created_at)
       VALUES (?,?,?,?,?,NULL,?,?,?)`, [nis, tahun, kelompokId || null, mursyidId || null, now().slice(0, 10), alasan || null, oleh || null, now()]);
}

const GABUNG_SANTRI = ' LEFT JOIN kelompok k ON k.id = s.kelompok_id'
  + ' LEFT JOIN orang o ON o.id = COALESCE(s.mursyid_id, k.mursyid_id)'
  + ' LEFT JOIN orang om ON om.id = k.muhaffidh_id';

/**
 * Syarat filter daftar santri, dipakai bersama oleh tampilan tabel dan hapus
 * massal agar cakupan "yang tampil" tetap sama walau datanya dipaginasi.
 */
function syaratSantri(query = {}) {
  let kondisi = '';
  const p = [];
  if (query.tab === 'aktif') kondisi += " AND s.status = 'Aktif'";
  else if (query.tab === 'belum') kondisi += ' AND s.kelompok_id IS NULL';
  else if (query.tab === 'kosong') kondisi += ' AND (s.program IS NULL OR s.kategori IS NULL OR s.status IS NULL)';
  else if (query.tab === 'arsip') kondisi += " AND s.status <> 'Aktif'";
  if (query.kelompok) { kondisi += ' AND s.kelompok_id = ?'; p.push(query.kelompok); }
  if (query.status) { kondisi += ' AND s.status = ?'; p.push(query.status); }
  if (query.tahun) { kondisi += ' AND s.tahun_id = ?'; p.push(query.tahun); }
  if (query.program) { kondisi += ' AND s.program = ?'; p.push(query.program); }
  if (query.sumber === 'api' || query.sumber === 'manual') { kondisi += ' AND s.sumber_data = ?'; p.push(query.sumber); }
  if (query.cari) {
    const cari = `%${query.cari}%`;
    kondisi += ` AND (s.nis LIKE ? OR s.nama LIKE ? OR s.kelas LIKE ? OR s.program LIKE ?
      OR s.kategori LIKE ? OR s.asal LIKE ? OR om.nama LIKE ? OR k.nama LIKE ? OR k.kode LIKE ? OR o.nama LIKE ?)`;
    p.push(cari, cari, cari, cari, cari, cari, cari, cari, cari, cari);
  }
  return { kondisi, p };
}

santriRouter.get('/', asyncHandler((req, res) => {
  const peranUser = req.user?.peran || [];
  const bisaSemua = peranUser.some((p) => ['super_admin', 'admin', 'sekretaris'].includes(p));
  const hanyaMursyid = !bisaSemua && peranUser.includes('mursyid');
  const hanyaMuhaffidh = !bisaSemua && !hanyaMursyid && peranUser.includes('muhaffidh');
  const kolom = `s.*, k.nomor AS nomor_kelompok, k.jenis AS jenis_kelompok, o.nama AS nama_mursyid, om.nama AS nama_muhaffidh,
            ${subqueryRollingTerbaru('s', 'posisi_sampai')} AS roling_posisi,
            ${subqueryRollingTerbaru('s', 'tanggal')} AS roling_tanggal,
            (SELECT r.tanggal FROM roling r WHERE r.nis = s.nis AND (r.hasil IS NULL OR r.hasil <> 'Awal') ORDER BY r.tanggal DESC, r.id DESC LIMIT 1) AS roling_terakhir_input_tanggal,
            (SELECT sh.tanggal FROM setoran_harian sh WHERE sh.nis = s.nis ORDER BY sh.tanggal DESC, sh.id DESC LIMIT 1) AS hafalan_tanggal,
            (SELECT sh.updated_at FROM setoran_harian sh WHERE sh.nis = s.nis ORDER BY sh.tanggal DESC, sh.id DESC LIMIT 1) AS hafalan_diperbarui`;
  // Pembatasan peran hanya menyaring daftar; ringkasan angka memakai cakupan peran saja.
  let whereDasar = ' WHERE s.terhapus = 0';
  const pDasar = [];
  if (hanyaMursyid) { whereDasar += ' AND (k.mursyid_id = ? OR s.mursyid_id = ?)'; pDasar.push(req.user.orang_id, req.user.orang_id); }
  if (hanyaMuhaffidh) {
    const today = new Date().toISOString().slice(0, 10);
    let alihanSesi = '';
    const pushed = [req.user.orang_id, req.user.orang_id, today, today];
    if (req.query.sesi === 'pagi' || req.query.sesi === 'sore') { alihanSesi = ` AND (sesi = 'pagi,sore' OR sesi = ?)`; pushed.push(req.query.sesi); }
    whereDasar += ` AND (k.muhaffidh_id = ? OR k.id IN (SELECT kelompok_id FROM alihan_kelompok WHERE penerima_id = ? AND status = 'Aktif' AND mulai <= ? AND selesai >= ?${alihanSesi}))`;
    pDasar.push(...pushed);
  }
  const { kondisi, p: pFilter } = syaratSantri(req.query);
  const where = `${whereDasar}${kondisi}`;
  const p = [...pDasar, ...pFilter];

  const limit = Math.min(Math.max(Math.trunc(Number(req.query.limit) || 0), 0), 200);
  if (limit > 0) {
    const halamanDiminta = Math.max(Math.trunc(Number(req.query.halaman) || 1), 1);
    const total = Number(get(`SELECT COUNT(*) AS n FROM santri s${GABUNG_SANTRI}${where}`, p)?.n) || 0;
    const totalHalaman = Math.max(1, Math.ceil(total / limit));
    const halaman = Math.min(halamanDiminta, totalHalaman);
    const baris = all(`SELECT ${kolom} FROM santri s${GABUNG_SANTRI}${where}
      ORDER BY CAST(NULLIF(s.kelas, '') AS INTEGER), s.kelas, s.nama, s.nis
      LIMIT ? OFFSET ?`, [...p, limit, (halaman - 1) * limit]);
    const r = get(`SELECT COUNT(*) AS total,
        COALESCE(SUM(s.status = 'Aktif'), 0) AS aktif,
        COALESCE(SUM(s.kelompok_id IS NULL), 0) AS belum,
        COALESCE(SUM(s.status <> 'Aktif'), 0) AS arsip,
        COALESCE(SUM(s.program IS NULL OR s.kategori IS NULL OR s.status IS NULL), 0) AS belum_lengkap,
        COALESCE(SUM(s.program = 'Biasa'), 0) AS biasa,
        COALESCE(SUM(s.program = 'Takhassus'), 0) AS takhassus,
        COALESCE(SUM(s.program = 'MAK'), 0) AS mak,
        COALESCE(SUM(s.sumber_data = 'api'), 0) AS sumber_api,
        COALESCE(SUM(s.sumber_data = 'manual'), 0) AS sumber_manual,
        MAX(s.sinkron_terakhir) AS sinkron_terakhir
      FROM santri s${GABUNG_SANTRI}${whereDasar}`, pDasar) || {};
    return sukses(res, {
      baris, total, halaman, limit, totalHalaman,
      ringkasan: {
        total: Number(r.total) || 0, aktif: Number(r.aktif) || 0, belum: Number(r.belum) || 0,
        arsip: Number(r.arsip) || 0, belum_lengkap: Number(r.belum_lengkap) || 0, biasa: Number(r.biasa) || 0,
        takhassus: Number(r.takhassus) || 0, mak: Number(r.mak) || 0,
        sumber_api: Number(r.sumber_api) || 0, sumber_manual: Number(r.sumber_manual) || 0,
        sinkron_terakhir: r.sinkron_terakhir || null,
      },
    });
  }

  const sql = `SELECT ${kolom} FROM santri s${GABUNG_SANTRI}${where}
    ORDER BY CAST(NULLIF(s.kelas, '') AS INTEGER), s.kelas, om.nama, s.nama, s.nis`;
  return sukses(res, all(sql, p));
}));

/**
 * Sinkronisasi manual Data Master Santri putra (pondok PA) dari Buku Induk.
 * Field API (NIS, Nama, Kelas, Asal) diperbarui; data lokal dipertahankan.
 * Santri API yang tidak muncul lagi diarsipkan (terhapus=1), tidak dihapus permanen.
 */
santriRouter.post('/sinkron/data-induk', peran('admin', 'super_admin'), asyncHandler(async (req, res) => {
  const { url, kunci } = konfigurasiDataInduk();
  if (!kunci) {
    return gagal(res, 503, 'Integrasi Data Induk belum dikonfigurasi. Isi DATA_INDUK_API_KEY di .env server.');
  }
  let dataApi;
  try {
    dataApi = await ambilSemuaSantriApi(url, kunci);
  } catch (error) {
    return gagal(res, 502, error?.message || 'Sinkronisasi Data Induk gagal. Data lokal tidak diubah.');
  }

  const waktu = now();
  const tahun = tahunDipakai();
  const ringkasan = { cakupan: 'putra', total_api: dataApi.length, baru: 0, diperbarui: 0, diaktifkan_kembali: 0, diarsipkan: 0 };
  transaksi(() => {
    const semuaLama = all('SELECT nis, nama, kelas, tingkat, jurusan, rombel, asal, status, sumber_data, terhapus FROM santri');
    const petaLama = new Map(semuaLama.map((s) => [s.nis, s]));
    const petaAsal = new Map(all('SELECT nis, kabupaten_kota FROM data_induk_asal').map((a) => [a.nis, a.kabupaten_kota || '']));
    const nisApi = new Set();

    for (const item of dataApi) {
      nisApi.add(item.nis);
      const kelas = parseKelas(item.kelas);
      const tingkat = kelas.tingkat || null;
      const jurusan = kelas.jurusan || null;
      const rombel = kelas.rombel || null;
      const lama = petaLama.get(item.nis);
      // Asal = kabupaten/kota alamat KK dari Buku Induk; jangan pernah memakai rayon.
      let asal;
      if (petaAsal.has(item.nis)) asal = petaAsal.get(item.nis) || null;
      else if (item.asal_api) asal = item.asal_api;
      else asal = lama?.asal || null;

      if (lama) {
        if (Number(lama.terhapus) === 1) ringkasan.diaktifkan_kembali += 1;
        ringkasan.diperbarui += 1;
        run(`UPDATE santri SET nama=?, kelas=?, tingkat=?, jurusan=?, rombel=?, asal=?,
               sumber_data='api', sinkron_terakhir=?, terhapus=0, updated_at=? WHERE nis=?`,
          [item.nama, item.kelas, tingkat, jurusan, rombel, asal, waktu, waktu, item.nis]);
      } else {
        ringkasan.baru += 1;
        // Program, Kategori, Status, Kelompok, dan Mursyid sengaja kosong:
        // data lokal diisi super admin lewat impor data lokal pada Master Santri.
        run(`INSERT INTO santri (nis,nama,kelas,tingkat,jurusan,rombel,asal,program,kategori,status,
               kelompok_id,tahun_id,mursyid_id,posisi_awal_k,posisi_kini_k,terhapus,sumber_data,sinkron_terakhir,created_at,updated_at)
             VALUES (?,?,?,?,?,?,?,NULL,NULL,NULL,NULL,?,NULL,0,0,0,'api',?,?,?)`,
          [item.nis, item.nama, item.kelas, tingkat, jurusan, rombel, asal,
           tahun?.id || null, waktu, waktu, waktu]);
      }
    }

    // Hanya santri bersumber API yang hilang dari API yang diarsipkan.
    const hilang = semuaLama
      .filter((s) => s.sumber_data === 'api' && Number(s.terhapus) === 0 && !nisApi.has(s.nis))
      .map((s) => s.nis);
    for (let i = 0; i < hilang.length; i += 400) {
      const bagian = hilang.slice(i, i + 400);
      const tanda = bagian.map(() => '?').join(',');
      ringkasan.diarsipkan += run(
        `UPDATE santri SET terhapus=1, updated_at=? WHERE sumber_data='api' AND terhapus=0 AND nis IN (${tanda})`,
        [waktu, ...bagian]
      ).changes;
    }

    log({ tabel: 'santri', aksi: 'sinkron_data_induk', detail: ringkasan, oleh: req.user.username });
  });

  return sukses(res, { ...ringkasan, sinkron_terakhir: waktu },
    `Sinkronisasi Data Induk putra selesai: ${ringkasan.baru} baru, ${ringkasan.diperbarui} diperbarui, ${ringkasan.diarsipkan} diarsipkan.`);
}));

santriRouter.get('/:nis/riwayat', asyncHandler((req, res) => {
  return sukses(res, {
    penempatan: all(`SELECT p.*, k.nomor, o.nama AS nama_mursyid FROM penempatan p
                       LEFT JOIN kelompok k ON k.id=p.kelompok_id LEFT JOIN orang o ON o.id=p.mursyid_id
                      WHERE p.nis=? ORDER BY p.mulai`, [req.params.nis]),
    roling: all('SELECT tanggal, posisi_dari, posisi_sampai, kualitas FROM roling WHERE nis=? ORDER BY tanggal DESC LIMIT 30', [req.params.nis]),
  });
}));

santriRouter.get('/:nis', asyncHandler((req, res) => {
  const s = get('SELECT * FROM santri WHERE nis = ?', [req.params.nis]);
  if (!s) return gagal(res, 404, 'Santri tidak ditemukan.');
  return sukses(res, s);
}));

santriRouter.post('/', peran('admin', 'sekretaris', 'operator', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  const tahun = tahunDipakai(b.tahun_id);
  if (!tahun) return gagal(res, 400, 'Buat tahun ajaran dulu di Pengaturan › Periode & Kalender.');
  b.tahun_id = tahun.id;
  if (get('SELECT nis FROM santri WHERE nis = ?', [b.nis])) return gagal(res, 400, `NIS ${b.nis} sudah terdaftar.`);
  const { errors, kelas } = validasi(b);
  const relasi = validasiRelasi(b);
  if (errors.length || relasi.length) return gagal(res, 400, [...errors, ...relasi].join(' '));
  transaksi(() => {
    simpan(b, kelas);
    if (b.kelompok_id) catatPenempatan(b.nis, b.tahun_id, b.kelompok_id, b.mursyid_id, 'Tambah santri', req.user.nama);
    log({ tabel: 'santri', ref_id: b.nis, aksi: 'tambah', oleh: req.user.username });
  });
  return sukses(res, get('SELECT * FROM santri WHERE nis = ?', [b.nis]), 'Santri ditambahkan.');
}));

santriRouter.put('/:nis', peran('admin', 'sekretaris', 'operator', 'super_admin', 'muhaffidh'), asyncHandler((req, res) => {
  const lama = get('SELECT * FROM santri WHERE nis = ?', [req.params.nis]);
  if (!lama) return gagal(res, 404, 'Santri tidak ditemukan.');
  const masuk = body(req);
  const b = { ...lama, ...masuk, nis: lama.nis };
  if (lama.sumber_data === 'api') {
    // NIS, Nama, Kelas, dan Asal milik Data Induk tidak boleh diubah dari aplikasi.
    const terkunci = [['nama', 'Nama'], ['kelas', 'Kelas'], ['asal', 'Asal']];
    const diubah = terkunci
      .filter(([kunci]) => kunci in masuk && normCell(masuk[kunci]) !== normCell(lama[kunci]))
      .map(([, label]) => label);
    if (diubah.length) {
      return gagal(res, 400, `Data Induk: ${diubah.join(', ')} tidak dapat diubah dari aplikasi. Ubah di Buku Induk lalu jalankan Sinkron Data Induk.`);
    }
    b.nama = lama.nama;
    b.kelas = lama.kelas;
    b.asal = lama.asal;
  }
  if (!b.tahun_id) {
    const tahun = tahunDipakai();
    if (tahun) b.tahun_id = tahun.id;
  }
  const { errors, kelas } = validasi(b, { baru: false });
  const kelompokBerubah = lama.kelompok_id !== (b.kelompok_id || null);
  const programBerubah = String(lama.program || '').toLowerCase() !== String(b.program || '').toLowerCase();
  const relasi = validasiRelasi(b, { cekProgram: kelompokBerubah || programBerubah });
  if (errors.length || relasi.length) return gagal(res, 400, [...errors, ...relasi].join(' '));
  transaksi(() => {
    simpan(b, kelas);
    if (kelompokBerubah && b.tahun_id) catatPenempatan(b.nis, b.tahun_id, b.kelompok_id, b.mursyid_id, 'Ubah data santri', req.user.nama);
    log({ tabel: 'santri', ref_id: lama.nis, aksi: 'ubah', oleh: req.user.username });
  });
  return sukses(res, get('SELECT * FROM santri WHERE nis = ?', [lama.nis]), 'Data santri disimpan.');
}));

/** Tabel yang bergantung pada santri; harus dibersihkan sebelum baris santri dihapus. */
const DEPENDEN_SANTRI = [
  'uhq_peserta', 'hasil_periode', 'penilaian_mid',
  'target_santri', 'roling', 'setoran_harian', 'penempatan',
];

function hapusSantriDaftar(daftar) {
  if (!daftar.length) return 0;
  const tanda = daftar.map(() => '?').join(',');
  for (const tabel of DEPENDEN_SANTRI) run(`DELETE FROM ${tabel} WHERE nis IN (${tanda})`, daftar);
  return run(`DELETE FROM santri WHERE nis IN (${tanda})`, daftar).changes;
}

/**
 * Hapus santri beserta setoran, roling, penempatan, target, dan hasil terkait.
 * `mode: 'semua'` menghapus santri pada tahun ajaran yang sedang dipakai saja.
 * `mode: 'tampil'` hanya menyembunyikan santri dari daftar (soft delete) tanpa
 * menghapus setoran harian, roling, penempatan, atau riwayat lain.
 */
santriRouter.post('/hapus', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  const semua = b.mode === 'semua';
  let daftar = Array.isArray(b.nis)
    ? [...new Set(b.nis.map((nis) => String(nis || '')).filter(Boolean))]
    : [];
  // Daftar santri kini dipaginasi di klien, jadi cakupan "yang tampil" dikirim
  // sebagai filter dan diselesaikan di server.
  if (!semua && !daftar.length && b.filter && typeof b.filter === 'object') {
    const { kondisi, p } = syaratSantri(b.filter);
    daftar = all(`SELECT s.nis FROM santri s${GABUNG_SANTRI} WHERE s.terhapus = 0${kondisi}`, p).map((s) => s.nis);
  }
  if (!semua && !daftar.length) return gagal(res, 400, 'Tidak ada santri yang dipilih untuk dihapus.');
  let dihapus = 0;
  if (!semua) {
    transaksi(() => {
      for (let i = 0; i < daftar.length; i += 400) {
        const bagian = daftar.slice(i, i + 400);
        const tanda = bagian.map(() => '?').join(',');
        dihapus += run(`UPDATE santri SET terhapus=1, updated_at=? WHERE terhapus=0 AND nis IN (${tanda})`,
          [now(), ...bagian]).changes;
      }
      log({ tabel: 'santri', aksi: 'sembunyikan', detail: { nis: daftar, jumlah: dihapus }, oleh: req.user.username });
    });
    return sukses(res, { dihapus, mode: 'tampil' },
      `${dihapus} santri disembunyikan dari daftar. Riwayat setoran, roling, dan penempatan tetap tersimpan.`);
  }
  const tahun = tahunDipakai(b.tahun_id);
  if (!tahun) return gagal(res, 400, 'Belum ada tahun ajaran. Buat tahun ajaran dulu sebelum menghapus.');
  transaksi(() => {
    const target = all('SELECT nis FROM santri WHERE tahun_id=?', [tahun.id]).map((s) => s.nis);
    for (let i = 0; i < target.length; i += 400) {
      dihapus += hapusSantriDaftar(target.slice(i, i + 400));
    }
    log({ tabel: 'santri', aksi: 'hapus_semua', detail: { tahun: tahun.nama, jumlah: dihapus }, oleh: req.user.username });
  });
  return sukses(res, { dihapus, mode: 'semua', tahun: tahun.nama },
    `${dihapus} santri tahun ajaran ${tahun.nama} beserta setoran/roling terkait berhasil dihapus.`);
}));

function cariKelompokImport(teks, daftar) {
  const cari = normCell(teks).toLowerCase();
  if (!cari) return null;
  return daftar.find((g) => [g.kode, g.nama, String(g.nomor)].some((v) => normCell(v).toLowerCase() === cari))
    || daftar.find((g) => normCell(g.nama).toLowerCase().includes(cari) || cari.includes(normCell(g.nama).toLowerCase()))
    || null;
}

/** Impor santri: `baru` (NIS belum ada), `naik` (NIS sudah ada), atau `auto` (deteksi per baris). */
santriRouter.post('/import', peran('admin', 'sekretaris', 'operator', 'super_admin'), asyncHandler((req, res) => {
  const { csv, simpan: simpanFlag = false, mode = 'baru', tahun_id } = body(req);
  const tahun = tahun_id ? tahunDipakai(tahun_id) : tahunAktif();
  if (!tahun) return gagal(res, 400, 'Aktifkan tahun ajaran dulu di Pengaturan › Periode & Kalender sebelum mengimpor santri.');
  const t = bacaTabel(csv);
  if (t.error) return gagal(res, 400, t.error);
  const otomatis = mode === 'auto';
  const perlu = mode === 'baru' ? ['nis', 'nama', 'kelas'] : ['nis'];
  const kurang = kolomHilang(t, perlu);
  if (kurang) return gagal(res, 400, kurang);
  const seen = {};
  // Muat sekali: semua santri dan kelompok, agar validasi tidak query per baris.
  const petaSantri = new Map(all('SELECT * FROM santri').map((s) => [s.nis, s]));
  const semuaKelompok = all('SELECT id, kode, nama, nomor, jenis, program, tahun_id FROM kelompok WHERE terhapus=0 ORDER BY nomor');
  const petaKelompok = new Map(semuaKelompok.map((g) => [g.id, g]));
  const daftarKelompok = semuaKelompok.filter((g) => String(g.tahun_id) === String(tahun.id));
  const hasil = barisKeObjek(t).map((r) => {
    const item = {
      baris: r.no, nis: r.nis, nama: r.nama, kelas: r.kelas,
      program: r.program, kategori: r.kategori, asal: r.asal, status: r.status,
      kelompok: r.kelompok || '', kelompok_nama: '', kelompok_id: null, belum_kelompok: false,
      errors: [], action: '',
    };
    if (!item.nis) item.errors.push('NIS kosong — NIS tidak dibuat sistem.');
    if (seen[item.nis]) item.errors.push(`NIS ganda dengan baris ${seen[item.nis]}.`);
    seen[item.nis] = item.baris;
    const lama = petaSantri.get(item.nis) || null;
    if (otomatis) {
      // Impor data lokal: hanya mengisi Program, Kategori, Status, dan Kelompok
      // untuk NIS yang sudah ada (hasil sinkronisasi Data Induk). Nama/Kelas/Asal
      // tidak diubah dan NIS baru tidak dibuat di sini.
      if (!lama) {
        item.errors.push('NIS tidak ditemukan. Santri baru hanya ditambahkan lewat Sinkron Data Induk.');
      } else {
        item.nama = lama.nama;
        item.kelas = lama.kelas || '';
        item.asal = lama.asal || '';
        const k = parseKelas(item.kelas);
        if (!k.ok) item.errors.push('Kelas wajib diisi (format bebas).');
        const programSumber = item.program || lama.program || '';
        let pr = '';
        if (programSumber) {
          pr = normProgram(programSumber);
          if (!pr) item.errors.push(`Program "${programSumber}" tidak dikenal. Pilih: Biasa, Takhassus, MAK.`);
        }
        const kategoriSumber = item.kategori || lama.kategori || '';
        let kt = '';
        if (kategoriSumber) {
          kt = normKategori(kategoriSumber);
          if (!kt) item.errors.push(`Kategori "${kategoriSumber}" tidak dikenal. Pilih: Reguler, Akselerasi, Intensif.`);
        }
        const statusSumber = item.status || lama.status || '';
        let st = '';
        if (statusSumber) {
          st = normStatusSantri(statusSumber);
          if (!st) item.errors.push(`Status "${statusSumber}" tidak dikenal. Pilih: Aktif, Nonaktif, Lulus, Keluar.`);
        }
        item.program = pr; item.kategori = kt; item.status = st;
        if (item.kelompok) {
          const g = cariKelompokImport(item.kelompok, daftarKelompok);
          if (!g) item.errors.push(`Kelompok "${item.kelompok}" tidak ditemukan di tahun ${tahun.nama}.`);
          else {
            item.kelompok_id = g.id; item.kelompok_nama = g.nama || g.kode;
            if (!pr) item.errors.push('Program wajib diisi sebelum memilih kelompok.');
            else if (!programKelompokCocok(pr, g)) item.errors.push(pesanProgramKelompok(pr, g));
          }
        } else if (lama.kelompok_id) {
          const g = petaKelompok.get(lama.kelompok_id);
          if (g && String(g.tahun_id) === String(tahun.id)) {
            item.kelompok_id = g.id; item.kelompok_nama = g.nama;
            if (pr && !programKelompokCocok(pr, g)) item.errors.push(pesanProgramKelompok(pr, g));
          }
        }
        item.belum_kelompok = st === 'Aktif' && !item.kelompok_id;
        if (!item.errors.length) {
          const sama = (lama.program || '') === (pr || '')
            && (lama.kategori || '') === (kt || '')
            && (lama.status || '') === (st || '')
            && (lama.kelompok_id || null) === (item.kelompok_id || null);
          item.action = sama ? 'skip' : 'upd';
        }
      }
    } else if (mode === 'baru') {
      if (lama) item.errors.push(`NIS ${item.nis} sudah ada (${lama.nama}). Gunakan Impor Kenaikan.`);
      if (!item.nama) item.errors.push('Nama kosong.');
      const k = parseKelas(item.kelas);
      if (!k.ok) item.errors.push('Kelas wajib diisi (format bebas).');
      const pr = normProgram(item.program);
      if (!pr) item.errors.push(item.program
        ? `Program "${item.program}" tidak dikenal. Pilih: Biasa, Takhassus, MAK.`
        : 'Program wajib diisi. Pilih: Biasa, Takhassus, MAK.');
      const kt = item.kategori ? normKategori(item.kategori) : 'Reguler';
      if (!kt) item.errors.push(`Kategori "${item.kategori}" tidak dikenal. Pilih: Reguler, Akselerasi, Intensif.`);
      if (!item.errors.length) {
        item.program = pr; item.kategori = kt; item.status = 'Aktif'; item.action = 'new';
      }
    } else {
      if (!lama) item.errors.push('NIS tidak dikenal. Santri baru harus lewat Impor Santri Baru.');
      else {
        item.nama = lama.nama;
        const st = normStatusSantri(item.status);
        if (!st) item.errors.push(`Status "${item.status}" tidak dikenal. Pilih: Aktif, Nonaktif, Lulus, Keluar.`);
        else item.status = st;
        const kelasSumber = lama.sumber_data === 'api' ? lama.kelas : (item.kelas || lama.kelas);
        const k = parseKelas(kelasSumber);
        if (!k.ok && st === 'Aktif') item.errors.push('Kelas wajib diisi (format bebas).');
        if (!item.errors.length) {
          item.kelas = kelasSumber;
          const programSumber = item.program || lama.program || '';
          const pr = normProgram(programSumber);
          const kategoriSumber = item.kategori || lama.kategori || 'Reguler';
          const kt = normKategori(kategoriSumber);
          if (!pr) item.errors.push(programSumber
            ? `Program "${programSumber}" tidak dikenal. Pilih: Biasa, Takhassus, MAK.`
            : 'Program wajib diisi. Pilih: Biasa, Takhassus, MAK.');
          if (!kt) item.errors.push(`Kategori "${kategoriSumber}" tidak dikenal. Pilih: Reguler, Akselerasi, Intensif.`);
          if (!item.errors.length) {
            item.program = pr; item.kategori = kt; item.asal = lama.asal || '';
            if (lama.kelompok_id) {
              const g = petaKelompok.get(lama.kelompok_id);
              if (g && !programKelompokCocok(pr, g)) item.errors.push(pesanProgramKelompok(pr, g));
            }
            item.action = 'upd';
          }
        }
      }
    }
    return item;
  });
  const valid = hasil.filter((x) => !x.errors.length && x.action !== 'skip');
  const dilewati = hasil.filter((x) => !x.errors.length && x.action === 'skip').length;
  const galat = hasil.filter((x) => x.errors.length).length;
  const belumKelompok = valid.filter((x) => x.belum_kelompok).length;
  if (simpanFlag) {
    transaksi(() => {
      for (const item of valid) {
        const lama = item.action === 'upd' ? petaSantri.get(item.nis) || null : null;
        simpan({ ...lama, ...item, tahun_id: tahun.id }, parseKelas(item.kelas));
        const grupBerubah = !lama || (lama.kelompok_id || null) !== (item.kelompok_id || null);
        if (item.action === 'new' || grupBerubah) {
          catatPenempatan(item.nis, tahun.id, item.kelompok_id, null,
            item.action === 'new' ? 'Santri baru' : 'Impor data lokal', req.user.nama);
        }
      }
      if (valid.length) {
        log({
          tabel: 'santri',
          aksi: 'impor',
          detail: {
            mode,
            jumlah: valid.length,
            baru: valid.filter((x) => x.action === 'new').length,
            diperbarui: valid.filter((x) => x.action === 'upd').length,
            dilewati
          },
          oleh: req.user.username
        });
      }
    });
  }
  return sukses(res, {
    total: hasil.length, valid: valid.length, galat, dilewati,
    baru: valid.filter((x) => x.action === 'new').length,
    diperbarui: valid.filter((x) => x.action === 'upd').length,
    belumKelompok,
    baris: hasil.map((x) => ({ ...x, errors: [...new Set(x.errors)] })),
    errorCsv: '\uFEFF' + keCsv([
      ['Baris', 'NIS', 'Nilai bermasalah', 'Pilihan benar'],
      ...hasil.filter((x) => x.errors.length).map((x) => [x.baris, x.nis, x.errors.join(' | '),
        'Program: Biasa/Takhassus/MAK; Kategori: Reguler/Akselerasi/Intensif; Status: Aktif/Nonaktif/Lulus/Keluar; Kelas: bebas (mis. 1A, 4 MA B, Takmili A)']),
    ]),
    disimpan: simpanFlag,
  });
}));

/**
 * CSV siap isi untuk Impor Data Lokal: memuat santri yang sudah ada dari
 * Data Induk beserta data lokalnya saat ini (Program, Kategori, Status, Kelompok).
 */
santriRouter.get('/import/template-lokal', peran('admin', 'sekretaris', 'operator', 'super_admin'), asyncHandler((req, res) => {
  const daftar = all(`SELECT s.nis, s.nama, s.kelas, s.asal, s.program, s.kategori, s.status,
      COALESCE(k.nama, k.kode, '') AS kelompok
    FROM santri s LEFT JOIN kelompok k ON k.id = s.kelompok_id
    WHERE s.terhapus = 0 AND s.sumber_data = 'api'
    ORDER BY CAST(NULLIF(s.kelas, '') AS INTEGER), s.kelas, s.nama, s.nis`);
  const csv = keCsv([
    ['NIS', 'Nama', 'Kelas', 'Asal', 'Program', 'Kategori', 'Status', 'Kelompok'],
    ...daftar.map((s) => [s.nis, s.nama, s.kelas, s.asal || '', s.program || '', s.kategori || '', s.status || '', s.kelompok || '']),
  ]);
  return sukses(res, { csv, jumlah: daftar.length, nama: 'data-lokal-santri.csv' });
}));

santriRouter.get('/ekspor/csv', peran('admin', 'sekretaris', 'operator', 'super_admin'), asyncHandler((req, res) => {
  const daftar = all('SELECT * FROM santri WHERE terhapus=0 ORDER BY nis');
  const csv = '\uFEFF' + keCsv([
    ['NIS', 'Nama', 'Kelas', 'Program', 'Kategori', 'Asal', 'Status'],
    ...daftar.map((s) => [s.nis, s.nama, s.kelas, s.program, s.kategori, s.asal || '', s.status]),
  ]);
  return sukses(res, { csv, jumlah: daftar.length, nama: 'ekspor-santri.csv' });
}));

santriRouter.get('/contoh/csv', asyncHandler((req, res) => {
  const mode = req.query.mode === 'baru' ? 'baru' : 'naik';
  const csv = mode === 'baru'
    ? '\uFEFF' + keCsv([['NIS', 'Nama', 'Kelas', 'Program', 'Kategori', 'Asal'],
        ['32024005500', 'Fulan bin fulan', '1A', 'Biasa', 'Reguler', 'Sumenep'],
        ['32024005501', 'Fulanah binti fulan', '1B', 'Biasa', 'Reguler', 'Pamekasan']])
    : '\uFEFF' + keCsv([['NIS', 'Kelas', 'Status', 'Program', 'Kategori'],
        ['32024005481', '4A', 'Aktif', '', ''],
        ['32024005482', '4 MA B', 'Aktif', 'Takhassus', ''],
        ['32024005483', '', 'Lulus', '', '']]);
  return sukses(res, { csv, nama: mode === 'baru' ? 'contoh-santri-baru.csv' : 'contoh-kenaikan.csv' });
}));

santriRouter.post('/pindah', peran('admin', 'sekretaris', 'operator', 'super_admin'), asyncHandler((req, res) => {
  const { nis, kelompok_id, sesuaikan_mursyid = false, alasan = 'Pindah kelompok' } = body(req);
  const s = get('SELECT * FROM santri WHERE nis=?', [nis]);
  if (!s) return gagal(res, 404, 'Santri tidak ditemukan.');
  const kel = kelompok_id ? get('SELECT * FROM kelompok WHERE id=? AND terhapus=0', [kelompok_id]) : null;
  if (kelompok_id && !kel) return gagal(res, 404, 'Kelompok tujuan tidak ditemukan.');
  if (kel && !programKelompokCocok(s.program, kel)) return gagal(res, 400, pesanProgramKelompok(s.program, kel));
  const mursyidId = sesuaikan_mursyid ? null : s.mursyid_id;
  transaksi(() => {
    run('UPDATE santri SET kelompok_id=?, mursyid_id=?, updated_at=? WHERE nis=?', [kelompok_id || null, mursyidId || null, now(), nis]);
    if (s.tahun_id) catatPenempatan(nis, s.tahun_id, kelompok_id, mursyidId || kel?.mursyid_id, alasan, req.user.nama);
    log({ tabel: 'santri', ref_id: nis, aksi: 'pindah', alasan, oleh: req.user.username });
  });
  return sukses(res, null, 'Santri dipindahkan.');
}));

export { validasi, simpan, normProgram, normKategori, normStatusSantri };
