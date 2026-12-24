import { Router } from '../lib/router.js';
import { all, get, run, now, transaksi, log, getPengaturan, setPengaturan } from '../db/index.js';
import { bacaTabel, kolomHilang, barisKeObjek, keCsv, normCell } from '../lib/csv.js';
import { sukses, gagal, asyncHandler, body } from '../lib/http.js';
import { peran } from '../middleware/auth.js';
import { programKelompokCocok, pesanProgramKelompok } from '../lib/data-induk.js';
import { pasangPeran, pasangPengaturanAwal, pasangAdminAwal, pasangWilayahAwal } from '../db/fondasi.js';
import { pasangAkunSistem, adaAkunSistem } from '../db/akun-sistem.js';
import { siapkanPeriodeTahun } from './periode.js';
import { galatTanggalTahunAjaran, mulaiMidTahun, tahunAktif, tahunDipakai, pastikanTahun, rentangTahunAjaran } from '../lib/tahun.js';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { MENU_KONFIGURASI, PERAN_MATRIKS } from '#lib/menu-akses.js';
import { butuhMenu, nilaiAksesMenu } from '../lib/akses-menu.js';

export const masterRouter = Router();

const bisaTulis = (user) => user.peran.some((p) => ['admin', 'sekretaris', 'operator', 'super_admin'].includes(p));

function namaKunci(n) {
  return String(n ?? '').toLowerCase().replace(/[.,]/g, ' ')
    .replace(/\b(ust|ustadz|ustadzah|ustdz|h|hj|haji|hajjah|kh|dr|drs|prof)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
/**
 * Muat data acuan impor sekali (orang + peran) agar pencocokan nama tidak
 * melakukan query per baris CSV. `kunci` menyimpan nama yang sudah dinormalkan.
 */
function muatCacheImpor() {
  const orang = all('SELECT id, nama, status FROM orang')
    .map((o) => ({ ...o, kunci: namaKunci(o.nama) }));
  const peran = new Map();
  for (const r of all('SELECT orang_id, peran_kode FROM orang_peran')) {
    if (!peran.has(r.orang_id)) peran.set(r.orang_id, new Set());
    peran.get(r.orang_id).add(r.peran_kode);
  }
  return { orang, peran };
}

function cariOrang(nama, peranKode, cache = null) {
  const kunci = namaKunci(nama);
  if (!kunci) return { err: 'Nama kosong.' };
  const semua = (cache ? cache.orang : all('SELECT id, nama, status FROM orang'))
    .filter((o) => (o.kunci ?? namaKunci(o.nama)) === kunci);
  if (!semua.length) return { err: `"${nama}" tidak terdaftar di Asatidz.` };
  // Nama boleh kembar — peran yang membedakan.
  let cocok = semua;
  if (peranKode) {
    cocok = semua.filter((o) => cache
      ? cache.peran.get(o.id)?.has(peranKode)
      : all('SELECT peran_kode FROM orang_peran WHERE orang_id=? AND peran_kode=?', [o.id, peranKode]).length > 0);
  }
  if (!cocok.length) return { err: `${nama} tidak berperan sebagai ${peranKode}.` };
  if (cocok.length > 1) return { err: `"${nama}" cocok dengan ${cocok.length} orang. Tulis nama lengkap dengan gelar.` };
  const o = cocok[0];
  if (o.status !== 'Aktif') return { err: `${o.nama} berstatus Nonaktif.` };
  return { orang: o };
}
function normJenis(v) {
  const s = normCell(v).toLowerCase().replace(/[^a-z]/g, '');
  if (!s || s === 'tasmi' || s === 'tasmiy') return "Tasmi'";
  if (s === 'khotimin' || s === 'khatimin') return 'Khotimin';
  return '';
}
function normTingkat(v) {
  const s = normCell(v);
  if (!s) return '';
  if (['1','2','3','4','5','6','Takmili'].some((x) => x.toLowerCase() === s.toLowerCase()))
    return s.toLowerCase() === 'takmili' ? 'Takmili' : s;
  const m = s.match(/^([1-6]|Takmili)/i);
  return m ? (m[1].toLowerCase() === 'takmili' ? 'Takmili' : m[1]) : '';
}
function normProgram(v) {
  const s = normCell(v).toLowerCase().replace(/[^a-z]/g, '');
  if (s === 'biasa') return 'Biasa';
  if (s === 'takhassus' || s === 'takhasus') return 'Takhassus';
  if (s === 'mak') return 'MAK';
  if (s === 'khotimin' || s === 'khatimin') return 'Khotimin';
  return '';
}
function nomorBerikut(tahunId) {
  const r = get('SELECT COALESCE(MAX(nomor),0)+1 n FROM kelompok WHERE tahun_id=?', [tahunId || '']);
  return r.n;
}

// ---------------- Tahun ajaran ----------------
masterRouter.get('/tahun', asyncHandler((req, res) => {
  const daftar = all('SELECT * FROM tahun_ajaran ORDER BY mulai DESC');
  const denganHitung = daftar.map((t) => {
    const mulai = mulaiMidTahun(t);
    return {
      ...t,
      mulai_mid: mulai,
      mid_target: 5 - mulai,
      jumlah_santri: (get('SELECT COUNT(*) n FROM santri WHERE tahun_id=? AND terhapus=0', [t.id])).n,
      jumlah_kelompok: (get('SELECT COUNT(*) n FROM kelompok WHERE tahun_id=? AND terhapus=0', [t.id])).n,
      jumlah_mid: (get("SELECT COUNT(*) n FROM periode WHERE tahun_id=? AND jenis='mid'", [t.id])).n,
      mid_selesai: (get("SELECT COUNT(*) n FROM periode WHERE tahun_id=? AND jenis='mid' AND urutan>=? AND status='disetujui'", [t.id, mulai])).n,
    };
  });
  return sukses(res, denganHitung);
}));

masterRouter.post('/tahun', peran('admin', 'sekretaris', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  const nama = String(b.nama || '').trim().replace(/\s*\/\s*/, '/');
  if (!/^\d{4}\/\d{4}$/.test(nama)) return gagal(res, 400, 'Format nama tahun ajaran harus 2027/2028.');
  if (!b.mulai) return gagal(res, 400, 'Tanggal mulai wajib diisi.');
  const galatMulai = galatTanggalTahunAjaran({ nama }, b.mulai);
  if (galatMulai) return gagal(res, 400, galatMulai);
  if (get('SELECT id FROM tahun_ajaran WHERE nama=?', [nama])) return gagal(res, 400, `Tahun ${nama} sudah ada.`);
  run(`INSERT INTO tahun_ajaran (id,nama,mulai,status,created_at,updated_at) VALUES (?,?,?,'Persiapan',?,?)`,
    [`TA-${nama.replace('/', '-')}`, nama, b.mulai, now(), now()]);
  return sukses(res, get('SELECT * FROM tahun_ajaran WHERE nama=?', [nama]), 'Tahun ajaran dibuat (Persiapan).');
}));

/** Siapkan tahun baru: bawa hafalan akhir & roling terakhir santri (berdasarkan NIS). */
function salinDataTahunLalu(source, target, req) {
  const hariIni = now().slice(0, 10);
  const daftarSantri = all("SELECT * FROM santri WHERE tahun_id=? AND status='Aktif' AND terhapus=0 ORDER BY nis", [source.id]);
  let santriDipindah = 0;

  for (const student of daftarSantri) {
    const posisiAkhir = Math.max(0, Number(student.posisi_kini_k || 0));
    // Hafalan: posisi akhir tahun lalu menjadi titik awal tahun baru.
    // Roling terakhir tetap terbaca dari tabel roling (berdasarkan NIS, tanpa filter tahun).
    run(`UPDATE santri SET tahun_id=?, kelompok_id=NULL, mursyid_id=NULL,
         posisi_awal_k=?, posisi_kini_k=?, updated_at=? WHERE nis=?`,
      [target.id, posisiAkhir, posisiAkhir, now(), student.nis]);
    run('UPDATE penempatan SET selesai=? WHERE nis=? AND tahun_id=? AND selesai IS NULL',
      [hariIni, student.nis, source.id]);
    santriDipindah++;
  }
  return { kelompok: 0, santri: santriDipindah, dari: source.nama };
}
masterRouter.post('/tahun/:id/aktifkan', peran('admin', 'sekretaris', 'super_admin'), asyncHandler((req, res) => {
  const t = get('SELECT * FROM tahun_ajaran WHERE id=?', [req.params.id]);
  if (!t) return gagal(res, 404, 'Tahun tidak ditemukan.');
  if (t.status === 'Ditutup') return gagal(res, 409, 'Tahun ini sudah ditutup. Gunakan Buka kembali (super admin) jika perlu mengedit arsip.');
  const aktifLain = get("SELECT id,nama FROM tahun_ajaran WHERE status='Aktif' AND id<>? LIMIT 1", [t.id]);
  if (aktifLain)
    return gagal(res, 409, `Tahun ajaran ${aktifLain.nama} masih aktif. Tutup tahun itu sebelum mengaktifkan tahun baru.`);
  if (t.status === 'Aktif') return sukses(res, null, `Tahun ${t.nama} sudah aktif.`);
  const sumber = get(`SELECT ta.* FROM tahun_ajaran ta
      WHERE ta.id<>? AND ta.status='Ditutup' AND ta.mulai<=?
        AND (EXISTS (SELECT 1 FROM santri s WHERE s.tahun_id=ta.id)
          OR EXISTS (SELECT 1 FROM kelompok k WHERE k.tahun_id=ta.id AND k.terhapus=0))
      ORDER BY ta.mulai DESC LIMIT 1`, [t.id, t.mulai]);
  if (sumber) {
    const mulaiSumber = mulaiMidTahun(sumber);
    const midsSumber = all("SELECT status FROM periode WHERE tahun_id=? AND jenis='mid' AND urutan>=? ORDER BY urutan", [sumber.id, mulaiSumber]);
    if (midsSumber.length !== 5 - mulaiSumber || midsSumber.some((mid) => mid.status !== 'disetujui'))
      return gagal(res, 409, `Tahun sebelumnya ${sumber.nama} belum menutup dan menyetujui seluruh Mid (mulai Mid ${mulaiSumber}). Super Admin perlu membukanya kembali, menutup lalu menyetujui seluruh Mid tersebut, lalu menutupnya.`);
  }
  let dataDisalin = { kelompok: 0, santri: 0, dari: null };
  transaksi(() => {
    if (sumber) dataDisalin = salinDataTahunLalu(sumber, t, req);
    run("UPDATE tahun_ajaran SET status='Aktif', updated_at=? WHERE id=?", [now(), t.id]);
    siapkanPeriodeTahun(t);
    log({ tabel: 'tahun_ajaran', ref_id: t.id, aksi: 'aktifkan', detail: { salinan_otomatis: dataDisalin }, oleh: req.user.username });
  });
  const pesanSalinan = dataDisalin.dari
    ? ` Otomatis menyiapkan ${dataDisalin.kelompok} kelompok dan ${dataDisalin.santri} santri dari ${dataDisalin.dari}, termasuk posisi hafalan akhir.`
    : '';
  return sukses(res, dataDisalin, `Tahun ${t.nama} aktif.${pesanSalinan}`);
}));

masterRouter.post('/tahun/:id/tutup', peran('super_admin'), asyncHandler((req, res) => {
  const t = get('SELECT * FROM tahun_ajaran WHERE id=?', [req.params.id]);
  if (!t) return gagal(res, 404, 'Tahun tidak ditemukan.');
  if (t.status === 'Ditutup') return gagal(res, 400, 'Tahun sudah ditutup.');
  if (t.status !== 'Aktif') return gagal(res, 400, 'Hanya tahun ajaran aktif yang dapat ditutup.');
  const mulai = mulaiMidTahun(t);
  const target = 5 - mulai;
  const mids = all("SELECT id,nama,urutan,status FROM periode WHERE tahun_id=? AND jenis='mid' AND urutan>=? ORDER BY urutan", [t.id, mulai]);
  const belumSelesai = mids.filter((mid) => mid.status !== 'disetujui');
  if (mids.length !== target || belumSelesai.length)
    return gagal(res, 409, `Tahun belum dapat ditutup. Tutup lalu setujui seluruh Mid (mulai Mid ${mulai}) terlebih dahulu (${mids.filter((mid) => mid.status === 'disetujui').length}/${target} disetujui).`);
  transaksi(() => {
    run("UPDATE tahun_ajaran SET status='Ditutup', ditutup_pada=?, ditutup_oleh=?, catatan=?, updated_at=? WHERE id=?",
      [now().slice(0, 10), req.user.nama, body(req).catatan || null, now(), t.id]);
    log({ tabel: 'tahun_ajaran', ref_id: t.id, aksi: 'tutup', oleh: req.user.username });
  });
  return sukses(res, null, 'Tahun ditutup. Data menjadi arsip baca-saja.');
}));

/** Titik mulai Mid tahun aktif (khusus Super Admin); Mid sebelum titik mulai dilewati. */
masterRouter.post('/tahun/:id/mulai-mid', peran('super_admin'), asyncHandler((req, res) => {
  const t = get('SELECT * FROM tahun_ajaran WHERE id=?', [req.params.id]);
  if (!t) return gagal(res, 404, 'Tahun tidak ditemukan.');
  if (t.status !== 'Aktif') return gagal(res, 409, 'Titik mulai Mid hanya dapat diatur pada tahun ajaran aktif.');
  const nilai = Number(body(req).mulai_mid);
  if (![1, 2, 3, 4].includes(nilai)) return gagal(res, 400, 'Titik mulai Mid harus 1 sampai 4.');
  const mids = all("SELECT id,nama,status,urutan FROM periode WHERE tahun_id=? AND jenis='mid' ORDER BY urutan", [t.id]);
  if (!mids.length) return gagal(res, 409, 'Periode Mid tahun ini belum disiapkan.');
  const mulaiLama = mulaiMidTahun(t);
  if (mulaiLama > 1 && nilai !== mulaiLama) {
    const berjalan = mids.find((mid) => mid.urutan >= mulaiLama && mid.status !== 'rencana');
    if (berjalan) {
      const label = berjalan.status === 'terbuka' ? 'sedang aktif' : berjalan.status === 'terkunci' ? 'sudah ditutup' : 'sudah disetujui';
      return gagal(res, 409, `Titik mulai Mid terkunci karena ${berjalan.nama} ${label}. Titik mulai hanya dapat diubah sebelum Mid pada titik mulai berjalan.`);
    }
  }
  const sudahDimulai = mids.find((mid) => mid.urutan >= nilai && mid.status !== 'rencana');
  if (sudahDimulai) {
    const label = sudahDimulai.status === 'terbuka' ? 'sedang aktif' : sudahDimulai.status === 'terkunci' ? 'sudah ditutup' : 'sudah disetujui';
    return gagal(res, 409, `Titik mulai Mid ${nilai} tidak dapat dipakai karena ${sudahDimulai.nama} ${label}. Pilih titik mulai sebelum ${sudahDimulai.nama} atau selesaikan Mid tersebut terlebih dahulu.`);
  }
  const dilewati = mids.filter((mid) => mid.urutan < nilai);
  const perluReset = dilewati.filter((mid) => mid.status !== 'rencana');
  transaksi(() => {
    run('UPDATE tahun_ajaran SET mulai_mid=?, updated_at=? WHERE id=?', [nilai, now(), t.id]);
    if (dilewati.length) {
      const slot = dilewati.map(() => '?').join(',');
      const ids = dilewati.map((mid) => mid.id);
      // Mid yang dilewati tidak boleh tetap terbuka/terkunci dan tidak memakai rentang tanggal.
      run(`DELETE FROM sesi WHERE periode_id IN (${slot})`, ids);
      run(`UPDATE periode SET status='rencana', tanggal_mulai='', tanggal_selesai='', sesi_acuan=0,
             dibuka_oleh=NULL, dibuka_pada=NULL, dikunci_oleh=NULL, dikunci_pada=NULL, catatan=NULL, updated_at=?
           WHERE id IN (${slot})`, [now(), ...ids]);
    }
    log({
      tabel: 'tahun_ajaran', ref_id: t.id, aksi: 'mulai_mid',
      detail: {
        dari: mulaiLama, ke: nilai,
        dilewati: dilewati.map((mid) => mid.nama),
        direset: perluReset.map((mid) => ({ nama: mid.nama, status: mid.status })),
      },
      oleh: req.user.username,
    });
  });
  return sukses(res, get('SELECT * FROM tahun_ajaran WHERE id=?', [t.id]),
    nilai === 1 ? `Tahun ${t.nama} dimulai dari Mid 1.` : `Tahun ${t.nama} dimulai dari Mid ${nilai}. Mid 1-${nilai - 1} dilewati${perluReset.length ? ' dan status Mid yang sempat berjalan direset' : ''}.`);
}));

masterRouter.post('/tahun/:id/buka', peran('super_admin'), asyncHandler((req, res) => {
  const alasan = body(req).alasan;
  if (!alasan?.trim()) return gagal(res, 400, 'Alasan wajib diisi.');
  const t = get('SELECT * FROM tahun_ajaran WHERE id=?', [req.params.id]);
  if (!t) return gagal(res, 404, 'Tahun tidak ditemukan.');
  if (t.status !== 'Ditutup') return gagal(res, 400, 'Hanya tahun yang ditutup yang dapat dibuka kembali.');
  const aktif = tahunAktif();
  if (aktif && aktif.id !== t.id) return gagal(res, 409, `Tahun aktif ${aktif.nama} harus ditutup dahulu sebelum arsip ini dibuka kembali.`);
  transaksi(() => {
    run("UPDATE tahun_ajaran SET status='Aktif', ditutup_pada=NULL, ditutup_oleh=NULL, catatan=?, updated_at=? WHERE id=?",
      [`Dibuka kembali: ${alasan}`, now(), t.id]);
    siapkanPeriodeTahun(t);
    log({ tabel: 'tahun_ajaran', ref_id: t.id, aksi: 'buka', alasan, oleh: req.user.username });
  });
  return sukses(res, null, 'Tahun dibuka kembali.');
}));

/** Hapus seluruh data operasional milik satu tahun ajaran + dependensi santri. */
function hapusDataOperasionalTahun(tahun) {
  const tanda = (daftar) => daftar.map(() => '?').join(',');
  const nisList = all('SELECT nis FROM santri WHERE tahun_id=?', [tahun.id]).map((row) => row.nis);
  const kelompokIds = all('SELECT id FROM kelompok WHERE tahun_id=?', [tahun.id]).map((row) => row.id);
  const periodeIds = all('SELECT id FROM periode WHERE tahun_id=?', [tahun.id]).map((row) => row.id);
  const uhqIds = periodeIds.length
    ? all(`SELECT id FROM uhq WHERE periode_id IN (${tanda(periodeIds)})`, periodeIds).map((row) => row.id)
    : [];
  const uhqKelompokIds = uhqIds.length
    ? all(`SELECT id FROM uhq_kelompok WHERE uhq_id IN (${tanda(uhqIds)})`, uhqIds).map((row) => row.id)
    : [];

  // UHQ: bersihkan peserta (milik tahun ini atau ber-NIS santri tahun ini) dan turunannya.
  const syaratPeserta = [];
  const paramPeserta = [];
  if (nisList.length) { syaratPeserta.push(`nis IN (${tanda(nisList)})`); paramPeserta.push(...nisList); }
  if (uhqKelompokIds.length) {
    syaratPeserta.push(`uhq_kelompok_id IN (${tanda(uhqKelompokIds)})`);
    paramPeserta.push(...uhqKelompokIds);
  }
  if (syaratPeserta.length) {
    const pesertaIds = all(`SELECT id FROM uhq_peserta WHERE ${syaratPeserta.join(' OR ')}`, paramPeserta)
      .map((row) => row.id);
    if (pesertaIds.length) {
      run(`DELETE FROM uhq_setoran WHERE peserta_id IN (${tanda(pesertaIds)})`, pesertaIds);
      run(`DELETE FROM uhq_hasil WHERE peserta_id IN (${tanda(pesertaIds)})`, pesertaIds);
      run(`DELETE FROM uhq_peserta WHERE id IN (${tanda(pesertaIds)})`, pesertaIds);
    }
  }
  if (uhqKelompokIds.length) {
    run(`DELETE FROM uhq_absen_sesi WHERE uhq_kelompok_id IN (${tanda(uhqKelompokIds)})`, uhqKelompokIds);
  }
  if (uhqIds.length) {
    run(`DELETE FROM uhq_evaluasi WHERE uhq_id IN (${tanda(uhqIds)})`, uhqIds);
    run(`DELETE FROM uhq_kelompok WHERE uhq_id IN (${tanda(uhqIds)})`, uhqIds);
    run(`DELETE FROM uhq WHERE id IN (${tanda(uhqIds)})`, uhqIds);
  }

  // Data yang terikat ke NIS santri tahun ini (termasuk riwayat tahun lama).
  if (nisList.length) {
    for (const tabel of ['hasil_periode', 'penilaian_mid', 'target_santri', 'roling', 'setoran_harian', 'penempatan']) {
      run(`DELETE FROM ${tabel} WHERE nis IN (${tanda(nisList)})`, nisList);
    }
  }
  // Data yang terikat ke periode/periode UHQ tahun ini.
  if (periodeIds.length) {
    for (const tabel of ['target_santri', 'penilaian_mid', 'penutupan_kelompok', 'sesi', 'roling', 'setoran_harian']) {
      run(`DELETE FROM ${tabel} WHERE periode_id IN (${tanda(periodeIds)})`, periodeIds);
    }
  }
  if (tahun.nama) {
    run('DELETE FROM hasil_periode WHERE tahun_ajaran=?', [tahun.nama]);
    run('DELETE FROM raport_terbit WHERE tahun_ajaran=?', [tahun.nama]);
  }
  // Data yang terikat ke kelompok tahun ini.
  if (kelompokIds.length) {
    for (const tabel of ['sesi', 'setoran_harian', 'penutupan_kelompok', 'permintaan_edit_setoran', 'permintaan_edit_roling', 'alihan_kelompok', 'penempatan']) {
      run(`DELETE FROM ${tabel} WHERE kelompok_id IN (${tanda(kelompokIds)})`, kelompokIds);
    }
    // Lepas santri tahun lain yang (bila ada) masih menunjuk kelompok ini.
    run(`UPDATE santri SET kelompok_id=NULL, mursyid_id=NULL, updated_at=? WHERE kelompok_id IN (${tanda(kelompokIds)})`,
      [now(), ...kelompokIds]);
  }
  // Data yang terikat langsung ke tahun ajaran.
  run('DELETE FROM sesi WHERE tahun_id=?', [tahun.id]);
  run('DELETE FROM penempatan WHERE tahun_id=?', [tahun.id]);
  run('DELETE FROM alihan_kelompok WHERE tahun_id=?', [tahun.id]);

  // Urutan hapus mengikuti foreign key: santri -> kelompok -> periode -> kalender -> tahun.
  run('DELETE FROM santri WHERE tahun_id=?', [tahun.id]);
  run('DELETE FROM kelompok WHERE tahun_id=?', [tahun.id]);
  run('DELETE FROM periode WHERE tahun_id=?', [tahun.id]);
  const rentang = rentangTahunAjaran(tahun);
  if (rentang) run('DELETE FROM kalender_efektif WHERE tanggal BETWEEN ? AND ?', [rentang.dari, rentang.sampai]);
  run('DELETE FROM tahun_ajaran WHERE id=?', [tahun.id]);
}

masterRouter.delete('/tahun/:id', peran('super_admin'), asyncHandler((req, res) => {
  const tahun = get('SELECT * FROM tahun_ajaran WHERE id=?', [req.params.id]);
  if (!tahun) return gagal(res, 404, 'Tahun ajaran tidak ditemukan.');
  const konfirmasi = String(body(req).konfirmasi || '').trim();
  if (konfirmasi !== tahun.nama) {
    return gagal(res, 400, `Ketik nama tahun ${tahun.nama} untuk mengonfirmasi penghapusan.`);
  }

  transaksi(() => {
    hapusDataOperasionalTahun(tahun);
    log({
      tabel: 'tahun_ajaran',
      ref_id: tahun.id,
      aksi: 'hapus',
      detail: { nama: tahun.nama, status: tahun.status, hapus_operasional: true },
      oleh: req.user.username,
    });
  });
  return sukses(res, { nama: tahun.nama, status: tahun.status }, `Tahun ${tahun.nama} beserta seluruh data operasionalnya berhasil dihapus permanen.`);
}));

masterRouter.get('/tahun/aktif', asyncHandler((req, res) => sukses(res, tahunAktif() || null)));

// ---------------- Wilayah ----------------
masterRouter.get('/wilayah', butuhMenu('kelompok', 'pengaturan'), asyncHandler((req, res) => {
  return sukses(res, all(`SELECT w.nama, (SELECT COUNT(*) FROM kelompok k WHERE k.wilayah=w.nama AND k.terhapus=0) AS jumlah
                            FROM wilayah w ORDER BY w.nama`));
}));
masterRouter.post('/wilayah', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const nama = String(body(req).nama || '').trim();
  if (!nama) return gagal(res, 400, 'Nama wilayah wajib diisi.');
  if (get('SELECT nama FROM wilayah WHERE nama = ?', [nama])) return gagal(res, 400, 'Nama wilayah sudah ada.');
  run('INSERT INTO wilayah (nama, created_at) VALUES (?, ?)', [nama, now()]);
  log({ tabel: 'wilayah', ref_id: nama, aksi: 'tambah', oleh: req.user.username });
  return sukses(res, null, 'Wilayah ditambahkan.');
}));
masterRouter.post('/wilayah/ubah', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const lama = String(body(req).lama || '').trim();
  const baru = String(body(req).baru || '').trim();
  if (!lama || !baru) return gagal(res, 400, 'Nama wilayah lama dan baru wajib diisi.');
  if (!get('SELECT nama FROM wilayah WHERE nama = ?', [lama])) return gagal(res, 404, 'Wilayah tidak ditemukan.');
  if (lama === baru) return sukses(res, null, 'Nama wilayah tidak berubah.');
  if (get('SELECT nama FROM wilayah WHERE nama = ?', [baru])) return gagal(res, 400, 'Nama wilayah sudah dipakai.');
  transaksi(() => {
    // Nama wilayah menjadi acuan kelompok, jadi ubah keduanya bersama.
    run('UPDATE wilayah SET nama = ? WHERE nama = ?', [baru, lama]);
    run('UPDATE kelompok SET wilayah = ? WHERE wilayah = ?', [baru, lama]);
    log({ tabel: 'wilayah', ref_id: baru, aksi: 'ubah', detail: { lama, baru }, oleh: req.user.username });
  });
  return sukses(res, null, 'Nama wilayah diperbarui.');
}));
masterRouter.post('/wilayah/hapus', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const nama = body(req).nama;
  if (get('SELECT id FROM kelompok WHERE wilayah=? AND terhapus=0', [nama])) return gagal(res, 400, 'Wilayah masih dipakai kelompok.');
  run('DELETE FROM wilayah WHERE nama=?', [nama]);
  log({ tabel: 'wilayah', ref_id: nama, aksi: 'hapus', oleh: req.user.username });
  return sukses(res, null, 'Wilayah dihapus.');
}));

// ---------------- Kelompok ----------------
const ANGKA_KELAS = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6' };

/** Kelas dasar: "I", "1", "1A", "VI SMA A", "TAKMILI A" → "1".."6" / "Takmili". */
function kelasInti(nilai) {
  const teks = String(nilai ?? '').trim();
  if (!teks) return '';
  if (/^takmili/i.test(teks)) return 'Takmili';
  const angka = teks.match(/^([1-6])(?![0-9])/);
  if (angka) return angka[1];
  const romawi = teks.match(/^(VI|IV|V|III|II|I)(?![A-Za-z])/i);
  if (romawi) return ANGKA_KELAS[romawi[1].toLowerCase()];
  return teks;
}

function urutKelas(a, b) {
  const angkaA = /^\d+$/.test(a);
  const angkaB = /^\d+$/.test(b);
  if (angkaA && angkaB) return Number(a) - Number(b);
  if (angkaA) return -1;
  if (angkaB) return 1;
  return a.localeCompare(b, 'id', { sensitivity: 'base' });
}

function kelompokLengkap() {
  const daftar = all(`SELECT k.*, m.nama AS nama_muhaffidh, r.nama AS nama_mursyid, t.nama AS nama_tahun,
                     (SELECT COUNT(*) FROM santri s WHERE s.kelompok_id=k.id AND s.status='Aktif' AND s.terhapus=0) AS jumlah_santri
                FROM kelompok k LEFT JOIN orang m ON m.id=k.muhaffidh_id LEFT JOIN orang r ON r.id=k.mursyid_id
                LEFT JOIN tahun_ajaran t ON t.id=k.tahun_id WHERE k.terhapus=0 ORDER BY k.nomor, k.kode`);
  const kelasAnggota = new Map();
  for (const s of all("SELECT kelompok_id, tingkat FROM santri WHERE kelompok_id IS NOT NULL AND status='Aktif' AND terhapus=0")) {
    const kelas = kelasInti(s.tingkat);
    if (!kelas) continue;
    if (!kelasAnggota.has(s.kelompok_id)) kelasAnggota.set(s.kelompok_id, new Set());
    kelasAnggota.get(s.kelompok_id).add(kelas);
  }
  return daftar.map((k) => {
    const dasar = kelasInti(k.tingkat);
    const anggota = [...(kelasAnggota.get(k.id) || [])].sort(urutKelas);
    const lain = anggota.filter((kelas) => kelas !== dasar);
    const tingkatTampil = dasar
      ? (lain.length ? [dasar, ...lain].join(' & ') : dasar)
      : anggota.join(' & ');
    return { ...k, tingkat_urut: dasar, tingkat_tampil: tingkatTampil };
  });
}
function validasiKelompok(b, tahunId) {
  const e = [];
  if (!b.kode?.trim()) e.push('Kode wajib diisi.');
  if (!b.nama?.trim()) e.push('Nama wajib diisi.');
  if (!b.muhaffidh_id) e.push('Muhaffidh wajib dipilih.');
  if (!b.mursyid_id) e.push('Mursyid wajib dipilih.');
  if (!b.program) e.push('Program kelompok wajib diisi.');
  if (b.jenis !== 'Khotimin' && !b.tingkat) e.push('Kelas (tingkat) wajib diisi untuk kelompok tasmi\'.');
  if (b.muhaffidh_id && !get("SELECT 1 FROM orang_peran WHERE orang_id=? AND peran_kode='muhaffidh'", [b.muhaffidh_id])) e.push('Muhaffidh tidak memiliki peran Muhaffidh.');
  if (b.mursyid_id && !get("SELECT 1 FROM orang_peran WHERE orang_id=? AND peran_kode='mursyid'", [b.mursyid_id])) e.push('Mursyid tidak memiliki peran Mursyid.');
  if (b.muhaffidh_id === b.mursyid_id) e.push('Muhaffidh dan Mursyid tidak boleh orang sama.');
  if (b.muhaffidh_id && tahunId) {
    const g = get('SELECT id, nomor FROM kelompok WHERE muhaffidh_id=? AND tahun_id=? AND aktif=1 AND id<>?', [b.muhaffidh_id, tahunId, b.id || '']);
    if (g) e.push(`Muhaffidh ini sudah mengasuh kelompok nomor ${g.nomor}.`);
  }
  return e;
}

masterRouter.get('/kelompok', asyncHandler((req, res) => {
  let daftar = kelompokLengkap();
  if (req.query.tahun) daftar = daftar.filter((k) => k.tahun_id === req.query.tahun);
  else {
    const ta = tahunDipakai(req.query.tahunId);
    if (ta) daftar = daftar.filter((k) => k.tahun_id === ta.id);
  }
  return sukses(res, daftar);
}));

masterRouter.get('/kelompok/ekspor/csv', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const ta = tahunDipakai(req.query.tahunId);
  const daftar = ta ? kelompokLengkap().filter((k) => k.tahun_id === ta.id) : kelompokLengkap();
  const csv = '\uFEFF' + keCsv([
    ['Kode', 'Nama', 'Nomor', 'Jenis', 'Kelas', 'Program', 'Wilayah', 'Muhaffidh', 'Mursyid', 'Santri', 'Status', 'Tahun Ajaran'],
    ...daftar.map((k) => [
      k.kode || '', k.nama || '', k.nomor ?? '', k.jenis || "Tasmi'",
      k.tingkat_tampil || k.tingkat || '', k.program || '', k.wilayah || '',
      k.nama_muhaffidh || '', k.nama_mursyid || '', k.jumlah_santri ?? 0,
      k.aktif ? 'Aktif' : 'Nonaktif', k.nama_tahun || ''
    ]),
  ]);
  return sukses(res, { csv, jumlah: daftar.length, nama: 'ekspor-kelompok.csv' });
}));

masterRouter.post('/kelompok', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  const ta = tahunDipakai(b.tahun_id);
  if (!ta) return gagal(res, 400, 'Buat tahun ajaran dulu.');
  const data = { ...b, tahun_id: ta.id, jenis: b.jenis || "Tasmi'", kode: b.kode || `K-${Date.now()}`, nama: b.nama || `Kelompok ${nomorBerikut(ta.id)}`, nomor: Number(b.nomor || nomorBerikut(ta.id)) };
  if (data.jenis === 'Khotimin') { data.tingkat = ''; data.program = 'Khotimin'; }
  else data.program = normProgram(data.program);
  const e = validasiKelompok(data, ta.id);
  if (e.length) return gagal(res, 400, e.join(' '));
  run(`INSERT INTO kelompok (id,kode,nama,nomor,jenis,tingkat,program,wilayah,tahun_id,muhaffidh_id,mursyid_id,aktif,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [b.id || `KLP-${Date.now()}`, data.kode, data.nama, data.nomor, data.jenis, data.tingkat || null,
     data.program || null, b.wilayah || null, ta.id, data.muhaffidh_id, data.mursyid_id, b.aktif === 0 ? 0 : 1, now(), now()]);
  log({ tabel: 'kelompok', ref_id: b.id || '', aksi: 'tambah', oleh: req.user.username });
  return sukses(res, (kelompokLengkap()).find((k) => k.kode === data.kode), 'Kelompok ditambahkan.');
}));

masterRouter.put('/kelompok/:id', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const lama = get('SELECT * FROM kelompok WHERE id=? AND terhapus=0', [req.params.id]);
  if (!lama) return gagal(res, 404, 'Kelompok tidak ditemukan.');
  const b = { ...lama, ...body(req) };
  if (b.jenis === 'Khotimin') { b.tingkat = ''; b.program = 'Khotimin'; }
  else b.program = normProgram(b.program);
  const e = validasiKelompok(b, lama.tahun_id);
  if (e.length) return gagal(res, 400, e.join(' '));
  const programBerubah = lama.jenis !== b.jenis || String(lama.program || '').toLowerCase() !== String(b.program || '').toLowerCase();
  if (programBerubah) {
    const tidakCocok = all("SELECT nis, nama, program FROM santri WHERE kelompok_id=? AND status='Aktif' AND terhapus=0", [lama.id])
      .filter((s) => !programKelompokCocok(s.program, b));
    if (tidakCocok.length) {
      return gagal(res, 400, `Program kelompok tidak dapat diubah karena ${tidakCocok.length} santri aktif masih berbeda program: ${tidakCocok.slice(0, 5).map((s) => `${s.nama} (${s.program || '—'})`).join(', ')}${tidakCocok.length > 5 ? ', dst.' : ''}. Pindahkan santri tersebut terlebih dahulu.`);
    }
  }
  transaksi(() => {
    run(`UPDATE kelompok SET kode=?,nama=?,nomor=?,jenis=?,tingkat=?,program=?,wilayah=?,muhaffidh_id=?,mursyid_id=?,aktif=?,updated_at=? WHERE id=?`,
      [b.kode, b.nama, Number(b.nomor || lama.nomor), b.jenis, b.tingkat || null, b.program || null, b.wilayah || null,
       b.muhaffidh_id, b.mursyid_id, b.aktif ? 1 : 0, now(), lama.id]);
    if (lama.mursyid_id !== b.mursyid_id) {
      run('UPDATE santri SET mursyid_id=NULL WHERE kelompok_id=?', [lama.id]);
      log({ tabel: 'kelompok', ref_id: lama.id, aksi: 'ubah_mursyid', oleh: req.user.username });
    }
    log({ tabel: 'kelompok', ref_id: lama.id, aksi: 'ubah', oleh: req.user.username });
  });
  return sukses(res, (kelompokLengkap()).find((k) => k.id === lama.id), 'Kelompok disimpan.');
}));

/**
 * Hapus kelompok dari Data Induk.
 * - `hapusRiwayat=false`: kelompok hanya disembunyikan (terhapus=1); setoran,
 *   sesi, alihan, penempatan, dan riwayat lain tetap tersimpan.
 * - `hapusRiwayat=true`: kelompok dan seluruh riwayat terkait dihapus permanen.
 * Santri selalu dilepas dari kelompok agar tidak menunjuk kelompok yang hilang.
 */
function hapusKelompokIds(ids, hapusRiwayat = true) {
  if (!ids.length) return 0;
  const tanda = ids.map(() => '?').join(',');
  run(`UPDATE santri SET kelompok_id=NULL, mursyid_id=NULL, updated_at=? WHERE kelompok_id IN (${tanda})`, [now(), ...ids]);
  if (!hapusRiwayat) {
    return run(`UPDATE kelompok SET terhapus=1, aktif=0, updated_at=? WHERE id IN (${tanda})`, [now(), ...ids]).changes;
  }
  run(`DELETE FROM penempatan WHERE kelompok_id IN (${tanda})`, ids);
  run(`DELETE FROM setoran_harian WHERE kelompok_id IN (${tanda})`, ids);
  run(`DELETE FROM sesi WHERE kelompok_id IN (${tanda})`, ids);
  run(`DELETE FROM alihan_kelompok WHERE kelompok_id IN (${tanda})`, ids);
  run(`DELETE FROM penutupan_kelompok WHERE kelompok_id IN (${tanda})`, ids);
  run(`DELETE FROM permintaan_edit_setoran WHERE kelompok_id IN (${tanda})`, ids);
  run(`DELETE FROM permintaan_edit_roling WHERE kelompok_id IN (${tanda})`, ids);
  return run(`DELETE FROM kelompok WHERE id IN (${tanda})`, ids).changes;
}

/**
 * Hapus kelompok dari Data Induk. `mode: 'semua'` menghapus seluruh kelompok
 * pada tahun yang sedang tampil beserta seluruh riwayatnya; `mode: 'tampil'`
 * hanya menyembunyikan id yang dikirim tanpa menghapus setoran/riwayat.
 */
masterRouter.post('/kelompok/hapus', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  const semua = b.mode === 'semua';
  const hapusRiwayat = semua;
  let ids = Array.isArray(b.ids)
    ? [...new Set(b.ids.map((id) => String(id || '')).filter(Boolean))]
    : [];
  if (semua) {
    let tahun;
    if (b.tahun_id) {
      tahun = get('SELECT * FROM tahun_ajaran WHERE id=?', [b.tahun_id]);
      if (!tahun) return gagal(res, 404, 'Tahun ajaran tidak ditemukan.');
    } else {
      tahun = tahunDipakai();
    }
    if (!tahun) return gagal(res, 400, 'Belum ada tahun ajaran.');
    ids = all('SELECT id FROM kelompok WHERE tahun_id=? AND terhapus=0', [tahun.id]).map((row) => row.id);
  }
  if (!ids.length) return gagal(res, 400, 'Tidak ada kelompok yang dipilih untuk dihapus.');
  let dihapus = 0;
  transaksi(() => {
    for (let i = 0; i < ids.length; i += 400) {
      dihapus += hapusKelompokIds(ids.slice(i, i + 400), hapusRiwayat);
    }
    log({ tabel: 'kelompok', aksi: semua ? 'hapus_semua' : 'hapus_tampil', detail: { jumlah: dihapus, hapus_riwayat: hapusRiwayat }, oleh: req.user.username });
  });
  return sukses(res, { dihapus, hapus_riwayat: hapusRiwayat }, hapusRiwayat
    ? `${dihapus} kelompok beserta setoran dan riwayat terkait berhasil dihapus.`
    : `${dihapus} kelompok dihapus dari daftar. Setoran dan riwayat terkait tetap tersimpan.`);
}));

masterRouter.post('/kelompok/hapus-semua', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const ta = tahunDipakai(body(req).tahun_id);
  if (!ta) return gagal(res, 400, 'Belum ada tahun ajaran.');
  let n = 0;
  transaksi(() => {
    const ids = (all('SELECT id FROM kelompok WHERE tahun_id=? AND terhapus=0', [ta.id])).map((x) => x.id);
    n = hapusKelompokIds(ids);
    log({ tabel: 'kelompok', aksi: 'hapus_semua', detail: { tahun: ta.nama, jumlah: n }, oleh: req.user.username });
  });
  return sukses(res, { dihapus: n }, 'Data kelompok tahun ini dikosongkan.');
}));

masterRouter.post('/kelompok/bubarkan/:id', peran('super_admin'), asyncHandler((req, res) => {
  const k = get('SELECT * FROM kelompok WHERE id=? AND terhapus=0', [req.params.id]);
  if (!k) return gagal(res, 404, 'Kelompok tidak ditemukan.');
  const b = body(req);
  if (!b.alasan?.trim()) return gagal(res, 400, 'Alasan wajib diisi.');
  const pindahan = b.pindahan && typeof b.pindahan === 'object' ? b.pindahan : {};
  const tujuanIds = [...new Set(Object.values(pindahan).filter(Boolean).map((id) => String(id)))];
  const tujuan = new Map();
  for (const id of tujuanIds) {
    if (id === k.id) return gagal(res, 400, 'Santri tidak boleh dipindahkan ke kelompok yang sedang dibubarkan.');
    const group = get('SELECT id, kode, nama, jenis, program, mursyid_id FROM kelompok WHERE id=? AND aktif=1 AND terhapus=0', [id]);
    if (!group) return gagal(res, 400, 'Salah satu kelompok tujuan tidak ditemukan atau tidak aktif.');
    tujuan.set(id, group);
  }
  for (const [nis, target] of Object.entries(pindahan)) {
    if (!target || !tujuan.has(String(target))) continue;
    const siswa = get('SELECT nis, nama, program FROM santri WHERE nis=? AND kelompok_id=?', [nis, k.id]);
    if (siswa && !programKelompokCocok(siswa.program, tujuan.get(String(target)))) {
      return gagal(res, 400, `${siswa.nama}: ${pesanProgramKelompok(siswa.program, tujuan.get(String(target)))}`);
    }
  }
  let dipindah = 0;
  transaksi(() => {
    for (const [nis, target] of Object.entries(pindahan)) {
      if (!target || !tujuan.has(String(target))) continue;
      const group = tujuan.get(String(target));
      dipindah += run('UPDATE santri SET kelompok_id=?, mursyid_id=?, updated_at=? WHERE nis=? AND kelompok_id=?',
        [group.id, group.mursyid_id || null, now(), nis, k.id]).changes;
    }
    run('UPDATE santri SET kelompok_id=NULL, mursyid_id=NULL, updated_at=? WHERE kelompok_id=?', [now(), k.id]);
    run('UPDATE kelompok SET aktif=0, updated_at=? WHERE id=?', [now(), k.id]);
    log({ tabel: 'kelompok', ref_id: k.id, aksi: 'bubarkan', alasan: b.alasan, detail: { dipindah, dibubarkan: k.nama }, oleh: req.user.username });
  });
  return sukses(res, { dipindah }, 'Kelompok dibubarkan.');
}));

masterRouter.post('/kelompok/alihkan/:id', peran('admin', 'sekretaris', 'operator', 'super_admin'), asyncHandler((req, res) => {
  const k = get('SELECT * FROM kelompok WHERE id=? AND terhapus=0', [req.params.id]);
  if (!k) return gagal(res, 404, 'Kelompok tidak ditemukan.');
  const b = body(req);
  if (!b.mulai || !b.selesai || !b.alasan?.trim()) return gagal(res, 400, 'Tanggal mulai/selesai dan alasan wajib diisi.');
  if (b.selesai < b.mulai) return gagal(res, 400, 'Tanggal selesai tidak boleh sebelum tanggal mulai.');
  const tahunKelompok = k.tahun_id ? get('SELECT * FROM tahun_ajaran WHERE id=?', [k.tahun_id]) : null;
  for (const tanggal of [b.mulai, b.selesai]) {
    const galatTanggal = galatTanggalTahunAjaran(tahunKelompok, tanggal);
    if (galatTanggal) return gagal(res, 400, galatTanggal);
  }
  if (!b.target_kelompok_id) return gagal(res, 400, 'Kelompok tujuan wajib diisi.');
  if (b.target_kelompok_id === k.id) return gagal(res, 400, 'Kelompok tujuan tidak boleh kelompok yang sama.');
  const t = get('SELECT * FROM kelompok WHERE id=? AND terhapus=0', [b.target_kelompok_id]);
  if (!t) return gagal(res, 404, 'Kelompok tujuan tidak ditemukan.');
  const jenisTarget = String(t.jenis || '').trim();
  if (jenisTarget && !['Tasmi', "Tasmi'"].includes(jenisTarget))
    return gagal(res, 400, "Kelompok tujuan harus kelompok tasmi'.");
  const penerimaId = t.muhaffidh_id || null;
  if (!penerimaId) return gagal(res, 400, 'Kelompok tujuan belum punya muhaffidh.');
  if (k.muhaffidh_id && String(penerimaId) === String(k.muhaffidh_id))
    return gagal(res, 400, 'Kelompok tujuan memiliki muhaffidh yang sama dengan kelompok asal. Pilih kelompok dengan muhaffidh berbeda.');
  const bentrok = get(`SELECT mulai, selesai FROM alihan_kelompok
                        WHERE kelompok_id=? AND status='Aktif' AND mulai<=? AND selesai>=?
                        ORDER BY mulai LIMIT 1`, [k.id, b.selesai, b.mulai]);
  if (bentrok)
    return gagal(res, 409, `Kelompok ini sudah dialihkan pada ${bentrok.mulai} sampai ${bentrok.selesai}. Akhiri alihan tersebut lebih dulu.`);
  const sesi = ['pagi', 'sore', 'pagi,sore'].includes(b.sesi) ? b.sesi : 'pagi,sore';
  run(`INSERT INTO alihan_kelompok (id,kelompok_id,penerima_id,mulai,selesai,alasan,oleh,tahun_id,status,sesi,created_at)
       VALUES (?,?,?,?,?,?,?,?,'Aktif',?,?)`,
    [`A-${Date.now()}`, k.id, penerimaId, b.mulai, b.selesai, b.alasan, req.user.nama, k.tahun_id, sesi, now()]);
  return sukses(res, null, 'Kelompok dialihkan.');
}));

masterRouter.get('/alihan', butuhMenu('alihkan', 'kelompok', 'setoran'), asyncHandler((req, res) => {
  return sukses(res, all(`SELECT a.*, k.nomor, o.nama AS nama_penerima FROM alihan_kelompok a
                            JOIN kelompok k ON k.id=a.kelompok_id LEFT JOIN orang o ON o.id=a.penerima_id ORDER BY a.created_at DESC`));
}));
masterRouter.post('/alihan/:id/akhiri', peran('admin', 'sekretaris', 'operator', 'super_admin'), asyncHandler((req, res) => {
  run("UPDATE alihan_kelompok SET status='Selesai' WHERE id=? AND status='Aktif'", [req.params.id]);
  return sukses(res, null, 'Alihan diakhiri.');
}));

/** Impor kelompok dari CSV toleran, mencocokkan orang berdasarkan nama. */
masterRouter.post('/kelompok/import', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const { csv, simpan = false } = body(req);
  const t = bacaTabel(csv);
  if (t.error) return gagal(res, 400, t.error);
  const kurang = kolomHilang(t, ['muhaffidh', 'mursyid']);
  if (kurang) return gagal(res, 400, kurang);
  const ta = simpan ? pastikanTahun() : tahunDipakai();
  // Muat acuan sekali agar validasi tidak query per baris.
  const cache = muatCacheImpor();
  const daftarWilayah = new Set(all('SELECT nama FROM wilayah').map((w) => w.nama));
  const kelompokMuhaffidh = new Map();
  for (const k of all('SELECT id, muhaffidh_id, nomor, jenis, program FROM kelompok WHERE aktif=1 ORDER BY nomor')) {
    if (k.muhaffidh_id) kelompokMuhaffidh.set(k.muhaffidh_id, k); // nomor terbesar menang
  }
  const santriPerKelompok = new Map();
  for (const s of all("SELECT nis, nama, program, kelompok_id FROM santri WHERE status='Aktif' AND terhapus=0")) {
    if (!s.kelompok_id) continue;
    if (!santriPerKelompok.has(s.kelompok_id)) santriPerKelompok.set(s.kelompok_id, []);
    santriPerKelompok.get(s.kelompok_id).push(s);
  }
  const hasil = barisKeObjek(t).map((r) => {
    const item = { baris: r.no, jenis: normJenis(r.jenis) || "Tasmi'", kelas: r.kelas, program: r.program,
      muhaffidh: r.muhaffidh, mursyid: r.mursyid, wilayah: r.wilayah, errors: [], action: '' };
    if (!item.jenis) item.errors.push(`Jenis "${r.jenis}" tidak dikenal. Isi Tasmi' atau Khotimin.`);
    const mh = cariOrang(item.muhaffidh, 'muhaffidh', cache);
    if (mh.err) item.errors.push(mh.err); else item.muhaffidh_id = mh.orang.id;
    const ms = cariOrang(item.mursyid, 'mursyid', cache);
    if (ms.err) item.errors.push(ms.err); else item.mursyid_id = ms.orang.id;
    if (item.jenis === 'Khotimin') { item.kelas = ''; item.program = 'Khotimin'; }
    else {
      item.kelas = normTingkat(item.kelas);
      if (!item.kelas) item.errors.push(`Tingkat "${r.kelas}" tidak dikenal. Pilihan: 1–6, Takmili.`);
      item.program = normProgram(item.program);
      if (!item.program) item.errors.push(`Program "${r.program}" tidak dikenal. Pilihan: Biasa, Takhassus, MAK.`);
    }
    if (item.wilayah && !daftarWilayah.has(item.wilayah)) item.errors.push(`Wilayah "${item.wilayah}" tidak ada di daftar.`);
    if (mh.orang) {
      const own = kelompokMuhaffidh.get(mh.orang.id) || null;
      item.action = own ? 'upd' : 'new';
      item.nomor = own?.nomor || null;
      if (own && item.program) {
        const tidakCocok = (santriPerKelompok.get(own.id) || [])
          .filter((s) => !programKelompokCocok(s.program, item));
        if (tidakCocok.length)
          item.errors.push(`Program kelompok tidak dapat diubah karena ${tidakCocok.length} santri aktif berbeda program: ${tidakCocok.slice(0, 5).map((s) => `${s.nama} (${s.program || '—'})`).join(', ')}.`);
      }
    }
    return item;
  });
  const valid = hasil.filter((x) => !x.errors.length);
  if (simpan) {
    transaksi(() => {
      let nomor = nomorBerikut(ta.id);
      for (const it of valid) {
        if (it.action === 'upd') {
          run(`UPDATE kelompok SET jenis=?,tingkat=?,program=?,wilayah=?,mursyid_id=?,updated_at=? WHERE tahun_id=? AND muhaffidh_id=? AND aktif=1`,
            [it.jenis, it.kelas || null, it.program, it.wilayah || null, it.mursyid_id, now(), ta.id, it.muhaffidh_id]);
        } else {
          run(`INSERT INTO kelompok (id,kode,nama,nomor,jenis,tingkat,program,wilayah,tahun_id,muhaffidh_id,mursyid_id,aktif,created_at,updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?,?)`,
            [`KLP-${Date.now()}-${it.baris}`, `K${nomor}`, `Kelompok ${nomor}`, nomor, it.jenis, it.kelas || null,
             it.program, it.wilayah || null, ta.id, it.muhaffidh_id, it.mursyid_id, now(), now()]);
          nomor++;
        }
      }
      if (valid.length) {
        log({
          tabel: 'kelompok',
          aksi: 'impor',
          detail: {
            jumlah: valid.length,
            baru: valid.filter((x) => x.action === 'new').length,
            diperbarui: valid.filter((x) => x.action === 'upd').length
          },
          oleh: req.user.username
        });
      }
    });
  }
  return sukses(res, {
    total: hasil.length, valid: valid.length, galat: hasil.length - valid.length,
    baru: valid.filter((x) => x.action === 'new').length, diperbarui: valid.filter((x) => x.action === 'upd').length,
    baris: hasil, disimpan: simpan,
    errorCsv: '\uFEFF' + keCsv([
      ['Baris', 'Jenis', 'Kelas', 'Program', 'Muhaffidh', 'Mursyid', 'Wilayah', 'Galat'],
      ...hasil.filter((x) => x.errors.length).map((x) => [
        x.baris, x.jenis, x.kelas || '', x.program || '', x.muhaffidh || '', x.mursyid || '',
        x.wilayah || '', x.errors.join(' | '),
      ]),
    ]),
  });
}));

masterRouter.get('/kelompok/contoh/csv', asyncHandler((req, res) => {
  return sukses(res, { csv: '\uFEFF' + keCsv([
    ['Jenis', 'Kelas', 'Program', 'Muhaffidh', 'Mursyid', 'Wilayah'],
    ["Tasmi'", '3', 'Takhassus', 'Ust. Fulan bin fulan', 'Ust. Fulan bin fulan', 'Majlis'],
    ["Tasmi'", '3', 'Biasa', 'Ust. Fulan bin fulan', 'Ust. Fulan bin fulan', 'Koridor'],
    ['Khotimin', 'Lintas', 'Khotimin', 'Ust. Fulan bin fulan', 'Ust. Fulan bin fulan', 'Aula Mini'],
  ]), nama: 'contoh-kelompok.csv' });
}));

/** Impor penempatan: NIS;Muhaffidh;Mursyid */
masterRouter.post('/penempatan/import', peran('admin', 'sekretaris', 'operator', 'super_admin'), asyncHandler((req, res) => {
  const { csv, simpan = false } = body(req);
  const t = bacaTabel(csv);
  if (t.error) return gagal(res, 400, t.error);
  const kurang = kolomHilang(t, ['nis', 'muhaffidh']);
  if (kurang) return gagal(res, 400, kurang);
  const ta = simpan ? pastikanTahun() : tahunDipakai();
  // Muat acuan sekali agar validasi tidak query per baris.
  const cache = muatCacheImpor();
  const petaSantri = new Map(all('SELECT * FROM santri').map((s) => [s.nis, s]));
  const kelompokTahun = new Map();
  for (const k of all('SELECT * FROM kelompok WHERE aktif=1')) {
    const kunci = `${k.muhaffidh_id}|${k.tahun_id}`;
    if (!kelompokTahun.has(kunci)) kelompokTahun.set(kunci, k);
  }
  const hasil = barisKeObjek(t).map((r) => {
    const item = { baris: r.no, nis: r.nis, muhaffidh: r.muhaffidh, mursyid: r.mursyid, errors: [], action: '' };
    const s = petaSantri.get(item.nis) || null;
    if (!s) item.errors.push(`Santri ${item.nis} tidak terdaftar.`);
    const mh = cariOrang(item.muhaffidh, 'muhaffidh', cache);
    if (mh.err) item.errors.push(mh.err);
    const kel = mh.orang && ta ? kelompokTahun.get(`${mh.orang.id}|${ta.id}`) || null : null;
    if (mh.orang && !kel) item.errors.push(`Muhaffidh ${item.muhaffidh} belum mengasuh kelompok di tahun ini.`);
    if (s && kel && !programKelompokCocok(s.program, kel)) item.errors.push(pesanProgramKelompok(s.program, kel));
    let murId = null;
    if (item.mursyid) {
      const ms = cariOrang(item.mursyid, 'mursyid', cache);
      if (ms.err) item.errors.push(ms.err); else murId = ms.orang.id;
    }
    if (!item.errors.length) {
      item.action = s.kelompok_id ? 'pindah' : 'baru';
      item.kelompok_id = kel.id; item.mursyid_id = murId;
    }
    return item;
  });
  const valid = hasil.filter((x) => !x.errors.length);
  if (simpan && ta) {
    transaksi(() => {
      for (const it of valid) {
        run('UPDATE santri SET kelompok_id=?, mursyid_id=?, updated_at=? WHERE nis=?', [it.kelompok_id, it.mursyid_id, now(), it.nis]);
        run(`INSERT INTO penempatan (nis,tahun_id,kelompok_id,mursyid_id,mulai,alasan,oleh,created_at) VALUES (?,?,?,?,?,?,?,?)`,
          [it.nis, ta.id, it.kelompok_id, it.mursyid_id, now().slice(0, 10), 'Impor penempatan', req.user.nama, now()]);
      }
      if (valid.length) {
        log({
          tabel: 'penempatan',
          aksi: 'impor_penempatan',
          detail: { jumlah: valid.length },
          oleh: req.user.username
        });
      }
    });
  }
  return sukses(res, {
    total: hasil.length, valid: valid.length, galat: hasil.length - valid.length,
    baris: hasil, disimpan: simpan,
    errorCsv: '\uFEFF' + keCsv([
      ['Baris', 'NIS', 'Muhaffidh', 'Mursyid', 'Galat'],
      ...hasil.filter((x) => x.errors.length).map((x) => [
        x.baris, x.nis, x.muhaffidh || '', x.mursyid || '', x.errors.join(' | '),
      ]),
    ]),
  });
}));

// ---------------- Pengaturan & diagnosa ----------------
masterRouter.get('/pengaturan', butuhMenu('pengaturan'), asyncHandler((req, res) => {
  const semua = all('SELECT kunci, nilai FROM pengaturan ORDER BY kunci');
  return sukses(res, Object.fromEntries(semua.map((r) => [r.kunci, JSON.parse(r.nilai)])));
}));
masterRouter.get('/pengaturan/:kunci', asyncHandler((req, res) => {
  // Matriks hak akses hanya boleh dibaca Super Admin.
  if (req.params.kunci === 'akses_menu' && !req.user.peran.includes('super_admin'))
    return gagal(res, 403, 'Hak akses menu hanya dapat dibaca Super Admin.');
  const nilai = getPengaturan(req.params.kunci);
  if (nilai === null) return gagal(res, 404, 'Kunci pengaturan tidak ditemukan.');
  return sukses(res, nilai);
}));
masterRouter.put('/pengaturan/:kunci', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  setPengaturan(req.params.kunci, body(req));
  log({ tabel: 'pengaturan', ref_id: req.params.kunci, aksi: 'ubah', oleh: req.user.username });
  return sukses(res, getPengaturan(req.params.kunci), 'Pengaturan disimpan.');
}));

// ---------------- Hak akses menu ----------------
// Konfigurasi disimpan pada pengaturan "akses_menu" sebagai peta menuId → peran[].
masterRouter.get('/akses-menu', peran('super_admin'), asyncHandler((req, res) => {
  return sukses(res, nilaiAksesMenu());
}));
masterRouter.put('/akses-menu', peran('super_admin'), asyncHandler((req, res) => {
  const masukan = body(req)?.akses ?? body(req);
  if (!masukan || typeof masukan !== 'object' || Array.isArray(masukan)) {
    return gagal(res, 400, 'Format hak akses menu tidak valid.');
  }
  const dikenal = new Set(MENU_KONFIGURASI.map((menu) => menu.id));
  const hasil = {};
  for (const [id, daftar] of Object.entries(masukan)) {
    if (!dikenal.has(id)) return gagal(res, 400, `Menu tidak dikenal: ${id}.`);
    if (!Array.isArray(daftar)) return gagal(res, 400, `Daftar peran menu ${id} tidak valid.`);
    if (daftar.some((kode) => !PERAN_MATRIKS.includes(kode))) {
      return gagal(res, 400, `Ada peran yang tidak dikenal pada menu ${id}.`);
    }
    // Normalisasi: urutan tetap, tanpa duplikat.
    hasil[id] = PERAN_MATRIKS.filter((kode) => daftar.includes(kode));
  }
  setPengaturan('akses_menu', hasil);
  log({ tabel: 'pengaturan', ref_id: 'akses_menu', aksi: 'ubah', oleh: req.user.username });
  return sukses(res, nilaiAksesMenu(), 'Hak akses menu disimpan.');
}));

/** Kosongkan seluruh data dari dalam aplikasi (dipakai tombol "Kosongkan"). */
masterRouter.post('/kosongkan', peran('super_admin'), asyncHandler((req, res) => {
  const urutan = [
    'sessi', 'sesi', 'log_perubahan', 'uhq_hasil', 'uhq_setoran', 'uhq_absen_sesi', 'uhq_evaluasi',
    'uhq_peserta', 'uhq_kelompok', 'uhq', 'hasil_periode', 'raport_terbit',
    'penutupan_kelompok', 'penilaian_mid', 'target_santri', 'roling', 'setoran_harian',
    'permintaan_edit_setoran', 'permintaan_edit_roling',
    'alihan_kelompok', 'penempatan', 'kalender_efektif', 'periode', 'santri', 'kelompok',
    'akun', 'orang_peran', 'foto_profil', 'orang', 'pengaturan', 'tahun_ajaran', 'wilayah',
  ];
  transaksi(() => {
    for (const t of urutan) run(`DELETE FROM ${t}`);
    run("UPDATE akun SET locked=0 WHERE 1=1");
  });
  // Pasang kembali fondasi sistem dan akun sistem dari .env.
  transaksi(() => {
    pasangPeran(); pasangPengaturanAwal(); pasangWilayahAwal();
    if (adaAkunSistem()) pasangAkunSistem(); else pasangAdminAwal();
    log({ tabel: 'sistem', aksi: 'kosongkan', oleh: req.user.username });
  });
  return sukses(res, null, adaAkunSistem()
    ? 'Semua data dikosongkan. Akun sistem dipasang ulang sesuai konfigurasi.'
    : 'Semua data dikosongkan. Akun admin dikembalikan ke password123.');
}));

/**
 * Bangun ulang posisi hafalan dari mutasi yang tercatat:
 * posisi awal + seluruh ziyadah setoran.
 */
function bandingkanPosisiRiwayat() {
  const santri = all("SELECT nis, nama, posisi_awal_k, posisi_kini_k FROM santri WHERE status='Aktif' AND terhapus=0");
  const setoran = all('SELECT nis, tanggal, SUM(ziyadah) AS ziyadah FROM setoran_harian GROUP BY nis, tanggal');

  const peta = new Map(santri.map((s) => [s.nis, {
    nis: s.nis, nama: s.nama,
    awal: Number(s.posisi_awal_k || 0),
    kini: Number(s.posisi_kini_k || 0),
    ziyadah: 0,
  }]));

  for (const baris of setoran) {
    const item = peta.get(baris.nis);
    if (!item) continue;
    item.ziyadah += Number(baris.ziyadah || 0);
  }

  const selisih = [];
  for (const item of peta.values()) {
    const harapan = Math.max(0, item.awal + item.ziyadah);
    const beda = item.kini - harapan;
    if (beda !== 0) {
      selisih.push({
        nis: item.nis, nama: item.nama, awal: item.awal, ziyadah: item.ziyadah,
        harapan, kini: item.kini, selisih: beda,
      });
    }
  }

  return {
    total: santri.length,
    sesuai: santri.length - selisih.length,
    selisih: selisih.length,
    baris: selisih.slice(0, 100),
  };
}

masterRouter.get('/diagnosa', asyncHandler((req, res) => {
  const wajib = {
    orang: ['id', 'nama'], akun: ['username', 'orang_id', 'password_hash'], santri: ['nis', 'nama', 'kelompok_id', 'posisi_awal_k', 'posisi_kini_k'],
    kelompok: ['id', 'muhaffidh_id'], tahun_ajaran: ['id', 'nama'], periode: ['id', 'jenis', 'tanggal_mulai', 'tanggal_selesai', 'status'],
    setoran_harian: ['tanggal', 'nis', 'hadir_pagi', 'hadir_sore', 'ziyadah'], roling: ['nis', 'tanggal', 'posisi_sampai'],
    hasil_periode: ['nis', 'jenis', 'ref', 'nilai_proses', 'status_narasi'], uhq: ['id', 'periode_id', 'status'], uhq_kelompok: ['id', 'uhq_id', 'penguji_id'],
    uhq_peserta: ['id', 'uhq_kelompok_id', 'nis'], uhq_setoran: ['peserta_id', 'tanggal', 'sesi', 'halaman_sampai'], uhq_absen_sesi: ['uhq_kelompok_id', 'tanggal', 'sesi', 'hadir'],
    uhq_evaluasi: ['uhq_id', 'hari', 'catatan'], log_perubahan: ['id', 'tabel', 'aksi'],
  };
  const tabel = Object.entries(wajib).map(([nama, kolomWajib]) => {
    try {
      const tersedia = all('SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=?', [nama]).map((r) => r.COLUMN_NAME || r.column_name);
      const hilang = kolomWajib.filter((kolom) => !tersedia.includes(kolom));
      const jumlah = tersedia.length ? get(`SELECT COUNT(*) AS n FROM ${nama}`)?.n ?? null : null;
      return { tabel: nama, jumlah, kolom: tersedia.length ? (hilang.length ? 'Tidak lengkap' : 'Sesuai') : 'Tidak ditemukan', kolom_hilang: hilang };
    } catch (error) {
      return { tabel: nama, jumlah: null, kolom: 'Gagal diperiksa', kolom_hilang: [], galat: error.message };
    }
  });
  const berkas = [
    ['Setoran UI', '../../../../../src/lib/components/pages/SetoranPage.svelte'],
    ['API operasional', './operasional.js'], ['API UHQ', './uhq.js'], ['API raport', './hasil.js'],
  ].map(([nama, lokasi]) => {
    try { const isi = readFileSync(new URL(lokasi, import.meta.url)); return { nama, versi: createHash('sha256').update(isi).digest('hex').slice(0, 12) }; }
    catch { return { nama, versi: 'Tidak tersedia' }; }
  });
  const posisi = get(`SELECT COUNT(*) AS total,
      SUM(CASE WHEN posisi_kini_k BETWEEN 1 AND 600 THEN 1 ELSE 0 END) AS valid,
      SUM(CASE WHEN posisi_kini_k IS NULL OR posisi_kini_k < 1 OR posisi_kini_k > 600 THEN 1 ELSE 0 END) AS anomali
    FROM santri WHERE status='Aktif' AND terhapus=0`);
  const database = get('SELECT VERSION() AS versi');
  return sukses(res, {
    versi: '2.0.0', berkas, database: database?.versi || 'MySQL/MariaDB', tabel,
    posisi: { total: Number(posisi?.total || 0), valid: Number(posisi?.valid || 0), anomali: Number(posisi?.anomali || 0) },
    riwayat: bandingkanPosisiRiwayat(),
  });
}));
