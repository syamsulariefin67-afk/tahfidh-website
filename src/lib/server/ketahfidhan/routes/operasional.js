import { Router } from '../lib/router.js';
import { all, get, run, now, transaksi, log, getPengaturan } from '../db/index.js';
import { kualitasRoling, halamanKeJuz } from '../lib/grading.js';
import { midTerbuka, midTerbukaUntukTanggal, midUntukTanggal, periodeTerkunci, periodeUntukTanggal } from './periode.js';
import { galatTanggalTahunAjaran, tahunDipakai } from '../lib/tahun.js';
import { sukses, gagal, asyncHandler, body } from '../lib/http.js';
import { peran } from '../middleware/auth.js';
import { kelompokKhotimin } from '../lib/data-induk.js';
import { getSesiConfig, sesiUntukTanggal, NAMA_HARI } from '../lib/sesi.js';
import { subqueryRollingTerbaru, rollingTerakhirSebelum, rollingTerbaruPada, rollingAcuan } from '../lib/rolling.js';
import { pesanRentangMurojaah } from '#lib/murojaah.js';
import { halamanDariPosisiRolling, halamanTargetRollingSah } from '#lib/rolling.js';
import { butuhMenu } from '../lib/akses-menu.js';
import { kirimNotifikasiKeOrang } from '../lib/notifikasi.js';

export const operasionalRouter = Router();
const HADIR = ['H','A','I','S'];
const PERAN_BEBAS_SETORAN = ['admin', 'super_admin', 'operator', 'sekretaris'];

/** Tanggal hari ini menurut zona waktu Indonesia (WIB), bukan UTC. */
function hariIniJakarta() {
  const bagian = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const ambil = (tipe) => bagian.find((b) => b.type === tipe)?.value || '';
  return `${ambil('year')}-${ambil('month')}-${ambil('day')}`;
}

/**
 * Masa akses edit: satu jam sejak tombol Edit pada notifikasi ditekan
 * (`dibuka_at`), bukan sejak login dan bukan sejak persetujuan. Tombol
 * "Edit selesai" dapat menutup akses lebih awal. Akses yang kedaluwarsa tidak
 * diperpanjang dengan menekan Edit lagi; pengguna harus mengajukan izin baru.
 */
const IZIN_EDIT_MENIT = 60;

function batasIzinEdit(row) {
  const mulai = Date.parse(row?.dibuka_at || '');
  if (!Number.isFinite(mulai)) return null;
  return new Date(mulai + IZIN_EDIT_MENIT * 60_000).toISOString();
}

function izinEditKedaluwarsa(row) {
  const batas = batasIzinEdit(row);
  return Boolean(batas) && Date.parse(batas) <= Date.now();
}

/** Tutup izin yang sudah melewati batas satu jam agar tidak dapat dipakai lagi. */
function tutupIzinKedaluwarsa(tabel, row) {
  if (!row || row.status !== 'disetujui' || row.selesai_at) return row;
  if (!izinEditKedaluwarsa(row)) return row;
  run(`UPDATE \`${tabel}\` SET selesai_at=? WHERE id=? AND selesai_at IS NULL`, [now(), row.id]);
  row.selesai_at = now();
  return row;
}

/**
 * Persetujuan admin yang sudah dibuka dan masih berlaku untuk pengguna ini.
 * Izin melekat pada akun pengaju (`diajukan_username`), bukan pada sesi
 * login, sehingga logout/login ulang tidak menghilangkan akses selama masih
 * dalam batas satu jam sejak tombol Edit ditekan. Akses berakhir otomatis
 * saat waktu habis atau saat tombol "Edit selesai" ditekan.
 */
function persetujuanEditAktif(tanggal, kelompokId, user) {
  if (!tanggal || !kelompokId) return null;
  const username = String(user?.username || '');
  if (!username) return null;
  const row = get(`SELECT * FROM permintaan_edit_setoran
                   WHERE tanggal=? AND kelompok_id=? AND status='disetujui'
                     AND selesai_at IS NULL AND dibuka_at IS NOT NULL
                     AND diajukan_username=?
                   ORDER BY id DESC LIMIT 1`, [tanggal, kelompokId, username]) || null;
  if (!row) return null;
  tutupIzinKedaluwarsa('permintaan_edit_setoran', row);
  return row.selesai_at ? null : row;
}

/** Izin edit rolling terpisah dari setoran, berlaku per tanggal + kelompok. */
function persetujuanEditRolingAktif(tanggal, kelompokId, user) {
  if (!tanggal || !kelompokId) return null;
  const username = String(user?.username || '');
  if (!username) return null;
  const row = get(`SELECT * FROM permintaan_edit_roling
                   WHERE tanggal=? AND kelompok_id=? AND status='disetujui'
                     AND selesai_at IS NULL AND dibuka_at IS NOT NULL
                     AND diajukan_username=?
                   ORDER BY id DESC LIMIT 1`, [tanggal, kelompokId, username]) || null;
  if (!row) return null;
  tutupIzinKedaluwarsa('permintaan_edit_roling', row);
  return row.selesai_at ? null : row;
}

function bebasBatasHarian(user) {
  return user.peran.some((p) => PERAN_BEBAS_SETORAN.includes(p));
}

/** Muhaffidh murni hanya boleh mengisi setoran hari ini, kecuali sudah disetujui admin. */
function pesanBatasHarian(tanggal, kelompokId, user) {
  if (bebasBatasHarian(user)) return null;
  if (tanggal === hariIniJakarta()) return null;
  if (persetujuanEditAktif(tanggal, kelompokId, user)) return null;
  return `Muhaffidh hanya dapat mengisi setoran untuk hari ini (${hariIniJakarta()}). Untuk tanggal ${tanggal}, tekan “Ajukan edit” lalu tunggu persetujuan admin.`;
}

/** Catat kapan persetujuan edit dipakai untuk audit. */
function tandaiIzinDipakai(tanggal, kelompokId, user) {
  if (bebasBatasHarian(user) || tanggal === hariIniJakarta()) return;
  const izin = persetujuanEditAktif(tanggal, kelompokId, user);
  if (izin && !izin.digunakan_at)
    run('UPDATE permintaan_edit_setoran SET digunakan_at=? WHERE id=?', [now(), izin.id]);
}

/** Mursyid hanya boleh mengisi rolling hari ini; tanggal lampau butuh izin rolling. */
function pesanBatasHarianRoling(tanggal, kelompokId, user) {
  if (user.peran.some((p) => ['admin', 'super_admin'].includes(p))) return null;
  if (tanggal === hariIniJakarta()) return null;
  if (persetujuanEditRolingAktif(tanggal, kelompokId, user)) return null;
  return `Rolling hanya dapat diisi untuk hari ini (${hariIniJakarta()}). Untuk tanggal ${tanggal}, ajukan izin edit rolling lalu tunggu persetujuan admin.`;
}

function tandaiIzinRolingDipakai(tanggal, kelompokId, user) {
  if (tanggal === hariIniJakarta()) return;
  if (user.peran.some((p) => ['admin', 'super_admin'].includes(p))) return;
  const izin = persetujuanEditRolingAktif(tanggal, kelompokId, user);
  if (izin && !izin.digunakan_at)
    run('UPDATE permintaan_edit_roling SET digunakan_at=? WHERE id=?', [now(), izin.id]);
}

/** "2.10" untuk pesan validasi jumlah halaman rolling. */
function posisiRingkas(posisi) {
  const bagian = halamanKeJuz(Number(posisi));
  if (!bagian) return '—';
  return `${bagian.juz}.${String(bagian.halaman).padStart(2, '0')}`;
}

function tanggalMundur(tanggal, hari) {
  const [tahun, bulan, tanggalAngka] = String(tanggal).split('-').map(Number);
  const dt = new Date(Date.UTC(tahun, bulan - 1, tanggalAngka));
  dt.setUTCDate(dt.getUTCDate() - hari);
  return dt.toISOString().slice(0, 10);
}

const LABEL_SESI_ALIHAN = { pagi: 'Pagi', sore: 'Sore', 'pagi,sore': 'Pagi & Sore' };

/** Apakah alihan mencakup sesi yang diminta. Sesi kosong berarti semua sesi. */
function sesiAlihanMencakup(nilai, sesi) {
  if (!sesi) return true;
  return String(nilai || 'pagi,sore').split(',').map((item) => item.trim()).includes(sesi);
}

function labelSesiAlihan(nilai) {
  return LABEL_SESI_ALIHAN[nilai] || 'Pagi & Sore';
}

/** Alihan aktif pada tanggal tertentu, beserta nama penerimanya. */
function alihanAktif(kelompokId, tanggal, sesi = null) {
  const baris = all(`SELECT a.*, o.nama AS nama_penerima
                       FROM alihan_kelompok a
                       LEFT JOIN orang o ON o.id = a.penerima_id
                      WHERE a.kelompok_id=? AND a.status='Aktif' AND a.mulai<=? AND a.selesai>=?
                      ORDER BY a.created_at DESC, a.id DESC`, [kelompokId, tanggal, tanggal]);
  return baris.find((item) => sesiAlihanMencakup(item.sesi, sesi)) || null;
}

/**
 * Hak membuka/mengisi setoran sebuah kelompok pada satu sesi.
 * - Peran pengelola (super admin/admin/sekretaris/operator) bebas.
 * - Muhaffidh: kelompok sendiri, atau kelompok yang dialihkan kepadanya.
 * - Alihan hanya berlaku pada sesi yang dipilih saat membuat alihan.
 * - Pemilik asal hanya boleh melihat (mode baca) pada sesi yang dialihkan.
 */
function aksesKelompokSetoran(user, kelompokId, tanggal, mode = 'tulis', sesi = null) {
  const alihan = alihanAktif(kelompokId, tanggal, sesi);
  if (user.peran.some((p) => PERAN_BEBAS_SETORAN.includes(p))) return { boleh: true, alihan };
  const kelompok = get('SELECT muhaffidh_id FROM kelompok WHERE id=?', [kelompokId]);
  if (!kelompok) return { boleh: false, alasan: 'Kelompok tidak ditemukan.' };
  const pemilik = String(kelompok.muhaffidh_id) === String(user.orang_id);
  const penerima = Boolean(alihan) && String(alihan.penerima_id) === String(user.orang_id);
  if (penerima) return { boleh: true, alihan };
  if (pemilik) {
    if (mode === 'baca') return { boleh: true, alihan };
    if (alihan)
      return { boleh: false, alasan: `Kelompok sedang dialihkan kepada ${alihan.nama_penerima || 'muhaffidh lain'} untuk sesi ${labelSesiAlihan(alihan.sesi)} sampai ${alihan.selesai}. Input sesi tersebut tidak dapat dilakukan selama masa alihan.` };
    return { boleh: true, alihan: null };
  }
  const alihanHari = alihanAktif(kelompokId, tanggal);
  if (alihanHari && String(alihanHari.penerima_id) === String(user.orang_id))
    return { boleh: false, alasan: `Alihan yang Anda terima hanya mencakup sesi ${labelSesiAlihan(alihanHari.sesi)}.` };
  return { boleh: false, alasan: 'Muhaffidh hanya dapat membuka kelompok sendiri atau kelompok yang dialihkan kepadanya.' };
}

/** Semua sesi yang akan ditulis harus boleh diakses; pesan menyebut sesinya. */
function aksesSemuaSesi(user, kelompokId, tanggal, daftarSesi) {
  for (const sesi of daftarSesi) {
    const akses = aksesKelompokSetoran(user, kelompokId, tanggal, 'tulis', sesi);
    if (!akses.boleh) return { ...akses, alasan: `Sesi ${labelSesiAlihan(sesi)}: ${akses.alasan}` };
  }
  return { boleh: true };
}

/** Admin bebas; pengguna lain boleh mengedit tanggal lama selama Mid-nya masih aktif atau sudah disetujui admin. */
function bolehEditTanggalLama(tanggal, user, kelompokId = null) {
  if (user.peran.some((p) => ['admin', 'super_admin'].includes(p))) return true;
  if (kelompokId && persetujuanEditAktif(tanggal, kelompokId, user)) return true;
  const periode = periodeUntukTanggal(tanggal);
  return periode?.jenis === 'mid' && periode?.status === 'terbuka';
}

function pesanMidBelumDibuka(tanggal) {
  const midAktif = midTerbukaUntukTanggal(tanggal);
  if (midAktif) {
    const tahunAktif = get('SELECT * FROM tahun_ajaran WHERE id=?', [midAktif.tahun_id]);
    return galatTanggalTahunAjaran(tahunAktif, tanggal);
  }
  const mid = midUntukTanggal(tanggal);
  if (mid) {
    const tahun = get('SELECT * FROM tahun_ajaran WHERE id=?', [mid.tahun_id]);
    const galatTahun = galatTanggalTahunAjaran(tahun, tanggal);
    if (galatTahun) return galatTahun;
    if (mid.status === 'disetujui')
      return `${mid.nama} sudah disetujui dan hanya dapat dilihat. Tidak ada input atau edit kegiatan.`;
    if (mid.status === 'terkunci')
      return `${mid.nama} sudah ditutup. Minta Admin/Super Admin membuka kunci dengan alasan untuk mengedit data.`;
    return `${mid.nama} belum dibuka. Kegiatan belum dapat dicatat.`;
  }
  return `Tanggal ${tanggal} tidak berada di Mid mana pun. Selama tidak ada Mid yang dibuka, kegiatan tidak dapat dicatat.`;
}

function santriBelumDataAwal(kelompokId) {
  const kelompok = get('SELECT jenis, program FROM kelompok WHERE id=?', [kelompokId]);
  // Santri Khotimin sudah khatam dan hanya menyetor murajaah, sehingga tidak
  // memerlukan posisi hafalan akhir maupun roling awal.
  if (kelompokKhotimin(kelompok)) return [];
  return all(`SELECT s.nis, s.nama FROM santri s
              WHERE s.kelompok_id=? AND s.status='Aktif' AND s.terhapus=0
                AND (COALESCE(s.posisi_kini_k,0)<=0 OR NOT EXISTS (
                  SELECT 1 FROM roling r WHERE r.nis=s.nis AND (r.hasil IS NULL OR r.hasil<>'Tidak Lulus')
                ))
              ORDER BY s.nis`, [kelompokId]);
}

// ---------- Setoran harian ----------
/** Daftar sesi aktif pada satu tanggal; dipakai sebelum kelompok dipilih. */
operasionalRouter.get('/sesi-aktif', asyncHandler((req, res) => {
  const tanggal = String(req.query.tanggal || hariIniJakarta()).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return gagal(res, 400, 'Format tanggal tidak valid.');
  const jadwal = jadwalRolling(tanggal);
  const sesiAktif = jadwal.efektif ? jadwal.sesi : [];
  return sukses(res, {
    tanggal,
    kalender: { ...jadwal, tanggal },
    sesi_aktif: sesiAktif,
    config: getSesiConfig()
  });
}));

operasionalRouter.get('/setoran', asyncHandler((req, res) => {
  const { tanggal, kelompok } = req.query;
  if (!tanggal) return gagal(res, 400, 'Tanggal wajib diisi.');
  if (kelompok) {
    const akses = aksesKelompokSetoran(req.user, kelompok, tanggal, 'baca');
    if (!akses.boleh) return gagal(res, 403, akses.alasan);
  } else if (!req.user.peran.some((p) => PERAN_BEBAS_SETORAN.includes(p))) {
    return gagal(res, 400, 'Pilih kelompok terlebih dahulu.');
  }
  const config = getSesiConfig();
  const kalenderTersimpan = get('SELECT * FROM kalender_efektif WHERE tanggal=?', [tanggal]);
  const sesiOtomatis = sesiUntukTanggal(tanggal, config);
  const kalender = kalenderTersimpan || {
    tanggal,
    efektif: sesiOtomatis.ids.length ? 1 : 0,
    sesi: sesiOtomatis.ids.length,
    sesi_pagi: sesiOtomatis.pagi ? 1 : 0,
    sesi_sore: sesiOtomatis.sore ? 1 : 0,
    sesi_malam: sesiOtomatis.malam ? 1 : 0,
    keterangan: null,
    sumber: 'otomatis',
  };
  const sesiAktif = Number(kalender.efektif) === 1
    ? ['pagi', 'sore', 'malam'].filter((sesi) => Number(kalender[`sesi_${sesi}`]) === 1)
    : [];

  const santriMentah = all(
    `SELECT s.nis, s.nama, s.kelas, s.kelompok_id, s.posisi_kini_k, s.posisi_awal_k,
            GREATEST(0, COALESCE(s.posisi_kini_k, 0) - COALESCE((
              SELECT SUM(sh2.ziyadah) FROM setoran_harian sh2
               WHERE sh2.nis = s.nis AND sh2.tanggal >= ?
            ), 0)) AS posisi_awal_hari,
            k.jenis AS jenis_kelompok, k.program AS program_kelompok,
            ${subqueryRollingTerbaru('s', 'posisi_sampai')} AS roling_posisi,
            ${subqueryRollingTerbaru('s', 'tanggal')} AS roling_tanggal,
            sh.hadir_pagi, sh.hadir_sore, sh.hadir_malam, sh.ziyadah, sh.ziyadah_pagi, sh.ziyadah_sore, sh.ziyadah_malam,
            sh.murajaah, sh.murajaah_pagi, sh.murajaah_sore, sh.murajaah_malam, sh.absen_pagi, sh.absen_sore, sh.absen_malam,
            sh.dicatat_oleh, sh.updated_at
       FROM santri s
       LEFT JOIN kelompok k ON k.id = s.kelompok_id
       LEFT JOIN setoran_harian sh ON sh.nis = s.nis AND sh.tanggal = ?
      WHERE s.status = 'Aktif' AND s.terhapus = 0 ${kelompok ? 'AND s.kelompok_id = ?' : ''}
      ORDER BY s.nis`,
    kelompok ? [tanggal, tanggal, kelompok] : [tanggal, tanggal]
  );

  // Acuan sesi Pagi: posisi hafalan pada awal hari. Nilai ini dihitung dari
  // posisi terkini dikurangi ziyadah tanggal ini dan sesudahnya. Bila hari
  // sebelumnya tidak memiliki hafalan baru (atau sesi terakhirnya belum
  // dicatat), posisi tetap berasal dari data hafalan terakhir yang tersimpan
  // sehingga tidak lagi berhenti pada "Belum tersedia".
  //
  // Rolling sepenuhnya berasal dari input Mursyid (tabel roling). Halaman
  // Setoran hanya membaca satu nilai rolling terbaru per santri (lihat
  // lib/rolling.js); tidak ada penulisan rolling dari sini.
  const santri = santriMentah.map((s) => {
    const posisiAwalHari = Math.max(0, Number(s.posisi_awal_hari || 0));
    return {
      ...s,
      posisi_awal_hari: posisiAwalHari,
      hafalan_lama: posisiAwalHari,
      pagi_tersedia: posisiAwalHari > 0 ? 1 : 0,
      roling_posisi: s.roling_posisi,
      roling_tanggal: s.roling_tanggal,
      hadir_pagi: s.hadir_pagi || 'H', hadir_sore: s.hadir_sore || 'H', hadir_malam: s.hadir_malam || 'H',
      // Ziyadah 0 berarti tidak ada setoran; tampilan mengubahnya menjadi "-".
      ziyadah: s.ziyadah ?? 0, ziyadah_pagi: s.ziyadah_pagi ?? 0, ziyadah_sore: s.ziyadah_sore ?? 0, ziyadah_malam: s.ziyadah_malam ?? 0,
      murajaah: s.murajaah ?? '', murajaah_pagi: s.murajaah_pagi ?? '', murajaah_sore: s.murajaah_sore ?? '', murajaah_malam: s.murajaah_malam ?? '',
      absen_pagi: s.absen_pagi || 0, absen_sore: s.absen_sore || 0, absen_malam: s.absen_malam || 0,
      terisi: !!s.updated_at,
    };
  });
  return sukses(res, { tanggal, kelompok: kelompok || null, kalender, config, sesi_aktif: sesiAktif, santri });
}));

/**
 * Satu tombol Simpan untuk seluruh kelompok.
 * Ziyadah hanya boleh bila hadir pagi = H. Periode terkunci menolak entri.
 */
operasionalRouter.post('/setoran/simpan', peran('muhaffidh', 'operator', 'sekretaris', 'admin', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  const { tanggal, kelompok_id, entries } = b;
  if (!tanggal || !kelompok_id || !Array.isArray(entries)) return gagal(res, 400, 'Tanggal, kelompok, dan daftar setoran wajib diisi.');
  const pesanMid = pesanMidBelumDibuka(tanggal);
  if (pesanMid) return gagal(res, 409, pesanMid);
  const belumDataAwal = santriBelumDataAwal(kelompok_id);
  if (belumDataAwal.length) return gagal(res, 409, `Lengkapi hafalan akhir dan roling awal untuk semua santri kelompok terlebih dahulu. Belum lengkap: ${belumDataAwal.slice(0, 5).map((s) => s.nis).join(', ')}.`);
  const kunci = periodeTerkunci(tanggal);
  if (kunci) return gagal(res, 409, `Tanggal ${tanggal} berada di periode ${kunci.nama || kunci.id} yang ${kunci.status}. Entri ditolak.`);
  const hari = get('SELECT * FROM kalender_efektif WHERE tanggal=?', [tanggal]);
  if (hari && !hari.efektif) return gagal(res, 409, `Tanggal ${tanggal} tidak efektif${hari.alasan ? ` (${hari.alasan})` : ''}. Entri ditolak.`);
  const sesiOtomatis = hari ? null : sesiUntukTanggal(tanggal, getSesiConfig());
  const pagiAktif = hari ? Number(hari.sesi_pagi) === 1 : sesiOtomatis.pagi;
  const soreAktif = hari ? Number(hari.sesi_sore) === 1 : sesiOtomatis.sore;
  if (!pagiAktif || !soreAktif) return gagal(res, 409, 'Simpan satu sesi pada satu waktu. Kalender tanggal ini tidak memiliki sesi pagi dan sore sekaligus.');
  if (tanggal > hariIniJakarta()) return gagal(res, 400, 'Tanggal belum sampai.');
  const akses = aksesSemuaSesi(req.user, kelompok_id, tanggal, ['pagi', 'sore']);
  if (!akses.boleh) return gagal(res, 403, akses.alasan);
  const batasHarian = pesanBatasHarian(tanggal, kelompok_id, req.user);
  if (batasHarian) return gagal(res, 403, batasHarian);
  if (b.alasan?.trim()) log({ tabel: 'setoran_harian', ref_id: `${tanggal}/${kelompok_id}`, aksi: 'alasan_input', alasan: b.alasan, oleh: req.user.username });
  const aturan = getPengaturan('aturan_nilai', {});
  const jendela = Number(aturan.jendela_input_hari || 7);
  const batas = new Date(Date.now() - jendela * 86400000).toISOString().slice(0, 10);
  if (tanggal < batas && !bolehEditTanggalLama(tanggal, req.user, kelompok_id))
    return gagal(res, 400, `Tanggal di luar jendela ${jendela} hari. Gunakan operator/admin.`);
  const khotimin = kelompokKhotimin(get('SELECT jenis, program FROM kelompok WHERE id=?', [kelompok_id]));
  for (const e of entries) {
    const santri = get("SELECT nis, posisi_kini_k FROM santri WHERE nis=? AND kelompok_id=? AND status='Aktif'", [e.nis, kelompok_id]);
    if (!santri)
      return gagal(res, 400, `Santri ${e.nis} tidak aktif di kelompok yang dipilih.`);
    if (!HADIR.includes(e.hadir_pagi ?? 'H') || !HADIR.includes(e.hadir_sore ?? 'H'))
      return gagal(res, 400, `Kode kehadiran tidak valid untuk NIS ${e.nis}.`)
    const ziMentah = String(e.ziyadah ?? '').trim();
    const zi = khotimin || ziMentah === '' ? 0 : Number(ziMentah);
    if (!khotimin && zi > 0 && e.hadir_pagi !== 'H')
      return gagal(res, 400, `Ziyadah hanya boleh bila hadir pagi H (NIS ${e.nis}).`);
    if (!khotimin && (zi < 0 || !Number.isFinite(zi))) return gagal(res, 400, `Ziyadah tidak boleh negatif (NIS ${e.nis}).`);
    const mur = String(e.murajaah || '').trim();
    const murGalat = pesanRentangMurojaah(mur, Number(santri.posisi_kini_k || 0));
    if (murGalat) return gagal(res, 400, `${murGalat} NIS ${e.nis}.`);
  }
  const atasNama = req.user.peran.includes('muhaffidh') ? req.user.nama : (b.dicatat_oleh || req.user.nama);
  const periodeId = midTerbukaUntukTanggal(tanggal)?.id || null;
  transaksi(() => {
    for (const e of entries) {
      run(`INSERT INTO setoran_harian (tanggal, periode_id, nis, kelompok_id, hadir_pagi, hadir_sore, ziyadah, murajaah, dicatat_oleh, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(tanggal, nis) DO UPDATE SET periode_id=excluded.periode_id, hadir_pagi=excluded.hadir_pagi, hadir_sore=excluded.hadir_sore,
             ziyadah=excluded.ziyadah, murajaah=excluded.murajaah, dicatat_oleh=excluded.dicatat_oleh, updated_at=excluded.updated_at`,
        [tanggal, periodeId, e.nis, kelompok_id, e.hadir_pagi || 'H', e.hadir_sore || 'H',
         khotimin || String(e.ziyadah ?? '').trim() === '' ? 0 : (Number(e.ziyadah) || 0),
         e.murajaah || null, atasNama, now(), now()]);
    }
    log({ tabel: 'setoran_harian', ref_id: `${tanggal}/${kelompok_id}`, aksi: 'simpan', detail: { jumlah: entries.length, oleh: atasNama }, oleh: req.user.username });
  });
  tandaiIzinDipakai(tanggal, kelompok_id, req.user);
  return sukses(res, { tersimpan: entries.length }, 'Setoran berhasil disimpan.');
}));

/** Simpan satu baris santri untuk satu sesi (pagi/sore). */
operasionalRouter.post('/setoran/satu', peran('muhaffidh', 'operator', 'sekretaris', 'admin', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  const { tanggal, nis, kelompok_id, sesi, hadir, ziyadah, murajaah } = b;
  if (!tanggal || !nis || !kelompok_id || !['pagi', 'sore', 'malam'].includes(sesi))
    return gagal(res, 400, 'Tanggal, NIS, kelompok, dan sesi (pagi/sore/malam) wajib diisi.');
  const pesanMid = pesanMidBelumDibuka(tanggal);
  if (pesanMid) return gagal(res, 409, pesanMid);
  const santriAktif = get("SELECT nis, posisi_kini_k FROM santri WHERE nis=? AND kelompok_id=? AND status='Aktif'", [nis, kelompok_id]);
  if (!santriAktif)
    return gagal(res, 400, 'Santri aktif tidak ditemukan di kelompok yang dipilih.');
  const belumDataAwal = santriBelumDataAwal(kelompok_id);
  if (belumDataAwal.length) return gagal(res, 409, `Lengkapi hafalan akhir dan roling awal untuk semua santri kelompok terlebih dahulu. Belum lengkap: ${belumDataAwal.slice(0, 5).map((s) => s.nis).join(', ')}.`);
  const kunci = periodeTerkunci(tanggal);
  if (kunci) return gagal(res, 409, `Tanggal ${tanggal} berada di periode ${kunci.nama || kunci.id} yang ${kunci.status}. Entri ditolak.`);
  const hari = get('SELECT * FROM kalender_efektif WHERE tanggal=?', [tanggal]);
  if (hari && !hari.efektif) return gagal(res, 409, `Tanggal ${tanggal} tidak efektif. Entri ditolak.`);
  const sesiTerjadwal = hari
    ? Number(hari[`sesi_${sesi}`]) === 1
    : sesiUntukTanggal(tanggal, getSesiConfig()).ids.includes(sesi);
  if (!sesiTerjadwal) return gagal(res, 409, `Sesi ${sesi} tidak ada pada tanggal ${tanggal} menurut kalender. Entri ditolak.`);
  if (tanggal > hariIniJakarta()) return gagal(res, 400, 'Tanggal belum sampai.');
  const akses = aksesKelompokSetoran(req.user, kelompok_id, tanggal, 'tulis', sesi);
  if (!akses.boleh) return gagal(res, 403, akses.alasan);
  const batasHarian = pesanBatasHarian(tanggal, kelompok_id, req.user);
  if (batasHarian) return gagal(res, 403, batasHarian);
  const kodeHadir = ['H','A','I','S'].includes(hadir) ? hadir : 'H';
  const khotimin = kelompokKhotimin(get('SELECT jenis, program FROM kelompok WHERE id=?', [kelompok_id]));
  // Ziyadah tidak wajib: kosong (atau 0) berarti tidak ada setoran dan ditampilkan "-".
  const ziMentah = String(ziyadah ?? '').trim();
  const ziNilai = ziMentah === '' ? null : Number(ziMentah);
  if (!khotimin && ziNilai !== null && (!Number.isFinite(ziNilai) || ziNilai < 0 || !Number.isInteger(ziNilai)))
    return gagal(res, 400, 'Ziyadah harus bilangan bulat 0 atau lebih.');
  const zi = khotimin || ziNilai === null ? 0 : ziNilai;
  if (!khotimin && zi > 0 && kodeHadir !== 'H') return gagal(res, 400, `Ziyadah hanya boleh bila hadir ${sesi} H.`);
  const mur = String(murajaah || '').trim();
  const murGalat = pesanRentangMurojaah(mur, Number(santriAktif.posisi_kini_k || 0));
  if (murGalat) return gagal(res, 400, murGalat);

  const ada = get('SELECT * FROM setoran_harian WHERE tanggal=? AND nis=?', [tanggal, nis]);
  const sesiLain = (id) => ada?.[`hadir_${id}`] || 'H';
  const pagi = sesi === 'pagi' ? kodeHadir : sesiLain('pagi');
  const sore = sesi === 'sore' ? kodeHadir : sesiLain('sore');
  const malam = sesi === 'malam' ? kodeHadir : sesiLain('malam');
  const ziPagi = khotimin ? 0 : (sesi === 'pagi' ? zi : Number(ada?.ziyadah_pagi || 0));
  const ziSore = khotimin ? 0 : (sesi === 'sore' ? zi : Number(ada?.ziyadah_sore || 0));
  const ziMalam = khotimin ? 0 : (sesi === 'malam' ? zi : Number(ada?.ziyadah_malam || 0));
  const ziTotal = ziPagi + ziSore + ziMalam;
  const oldZiSesi = Number(ada?.[`ziyadah_${sesi}`] || 0);
  const delta = khotimin ? 0 : zi - oldZiSesi;
  const murPagi = sesi === 'pagi' ? (mur || null) : (ada?.murajaah_pagi ?? null);
  const murSore = sesi === 'sore' ? (mur || null) : (ada?.murajaah_sore ?? null);
  const murMalam = sesi === 'malam' ? (mur || null) : (ada?.murajaah_malam ?? null);
  const absenPagi = sesi === 'pagi' ? 1 : Number(ada?.absen_pagi || 0);
  const absenSore = sesi === 'sore' ? 1 : Number(ada?.absen_sore || 0);
  const absenMalam = sesi === 'malam' ? 1 : Number(ada?.absen_malam || 0);
  const oleh = req.user.nama;
  const periodeId = midTerbukaUntukTanggal(tanggal)?.id || null;
  transaksi(() => {
    run(`INSERT INTO setoran_harian (tanggal,periode_id,nis,kelompok_id,hadir_pagi,hadir_sore,hadir_malam,ziyadah,ziyadah_pagi,ziyadah_sore,ziyadah_malam,murajaah,murajaah_pagi,murajaah_sore,murajaah_malam,absen_pagi,absen_sore,absen_malam,dicatat_oleh,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(tanggal, nis) DO UPDATE SET periode_id=excluded.periode_id, hadir_pagi=excluded.hadir_pagi, hadir_sore=excluded.hadir_sore, hadir_malam=excluded.hadir_malam,
           ziyadah=excluded.ziyadah, ziyadah_pagi=excluded.ziyadah_pagi, ziyadah_sore=excluded.ziyadah_sore, ziyadah_malam=excluded.ziyadah_malam,
           murajaah=excluded.murajaah, murajaah_pagi=excluded.murajaah_pagi, murajaah_sore=excluded.murajaah_sore, murajaah_malam=excluded.murajaah_malam,
           absen_pagi=excluded.absen_pagi, absen_sore=excluded.absen_sore, absen_malam=excluded.absen_malam,
           dicatat_oleh=excluded.dicatat_oleh, updated_at=excluded.updated_at`,
      [tanggal, periodeId, nis, kelompok_id, pagi, sore, malam, ziTotal, ziPagi, ziSore, ziMalam, mur || null, murPagi, murSore, murMalam, absenPagi, absenSore, absenMalam, oleh, now(), now()]);
    // akumulasi ziyadah ke posisi hafalan santri
    if (delta !== 0) {
      run('UPDATE santri SET posisi_kini_k = GREATEST(0, COALESCE(posisi_kini_k,0) + ?), updated_at=? WHERE nis=?', [delta, now(), nis]);
    }
    log({ tabel: 'setoran_harian', ref_id: `${tanggal}/${nis}`, aksi: `simpan_${sesi}`, oleh: req.user.username });
  });
  tandaiIzinDipakai(tanggal, kelompok_id, req.user);
  return sukses(res, { nis, sesi, hadir: kodeHadir, delta }, 'Data tersimpan.');
}));

/** Simpan seluruh sesi aktif sekaligus untuk satu kelompok (satu tindakan). */
operasionalRouter.post('/setoran/simpan-hari', peran('muhaffidh', 'operator', 'sekretaris', 'admin', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  const { tanggal, kelompok_id, entries } = b;
  if (!tanggal || !kelompok_id || !Array.isArray(entries) || !entries.length)
    return gagal(res, 400, 'Tanggal, kelompok, dan data seluruh santri wajib diisi.');
  const pesanMid = pesanMidBelumDibuka(tanggal);
  if (pesanMid) return gagal(res, 409, pesanMid);
  if (tanggal > hariIniJakarta()) return gagal(res, 400, 'Tanggal belum sampai.');
  const kunci = periodeTerkunci(tanggal);
  if (kunci) return gagal(res, 409, `Tanggal ${tanggal} berada di periode ${kunci.nama || kunci.id} yang ${kunci.status}. Entri ditolak.`);
  const aturan = getPengaturan('aturan_nilai', {});
  const jendela = Number(aturan.jendela_input_hari || 7);
  const batas = new Date(Date.now() - jendela * 86400000).toISOString().slice(0, 10);
  if (tanggal < batas && !bolehEditTanggalLama(tanggal, req.user, kelompok_id)) return gagal(res, 400, `Tanggal di luar jendela ${jendela} hari. Gunakan operator/admin.`);
  const batasHarian = pesanBatasHarian(tanggal, kelompok_id, req.user);
  if (batasHarian) return gagal(res, 403, batasHarian);
  const belumDataAwal = santriBelumDataAwal(kelompok_id);
  if (belumDataAwal.length) return gagal(res, 409, `Lengkapi data awal semua santri dulu: ${belumDataAwal.slice(0, 5).map((s) => s.nis).join(', ')}.`);
  const khotimin = kelompokKhotimin(get('SELECT jenis, program FROM kelompok WHERE id=?', [kelompok_id]));

  const jadwal = get('SELECT * FROM kalender_efektif WHERE tanggal=?', [tanggal]);
  const config = getSesiConfig();
  const sesiAktif = ['pagi', 'sore', 'malam'].filter((sesi) => jadwal
    ? Number(jadwal.efektif) === 1 && Number(jadwal[`sesi_${sesi}`]) === 1
    : sesiUntukTanggal(tanggal, config).ids.includes(sesi));
  if (!sesiAktif.length) return gagal(res, 409, `Tidak ada sesi aktif pada tanggal ${tanggal}.`);
  const akses = aksesSemuaSesi(req.user, kelompok_id, tanggal, sesiAktif);
  if (!akses.boleh) return gagal(res, 403, akses.alasan);

  const roster = all("SELECT nis, posisi_kini_k FROM santri WHERE kelompok_id=? AND status='Aktif' AND terhapus=0 ORDER BY nis", [kelompok_id]);
  const posisiSantri = new Map(roster.map((student) => [String(student.nis), Number(student.posisi_kini_k || 0)]));
  const nisEntri = entries.map((entry) => String(entry.nis));
  if (new Set(nisEntri).size !== nisEntri.length || roster.length !== nisEntri.length || roster.some((student) => !nisEntri.includes(student.nis)))
    return gagal(res, 400, 'Daftar harus memuat setiap santri aktif kelompok tepat satu kali. Muat ulang data sebelum menyimpan.');
  for (const entry of entries) {
    for (const sesi of sesiAktif) {
      const hadir = entry[`hadir_${sesi}`];
      if (!HADIR.includes(hadir)) return gagal(res, 400, `Pilih kehadiran sesi ${sesi} untuk NIS ${entry.nis}.`);
      const ziMentah = String(entry[`ziyadah_${sesi}`] ?? '').trim();
      const zi = khotimin || ziMentah === '' ? 0 : Number(ziMentah);
      if (!khotimin && (!Number.isFinite(zi) || zi < 0)) return gagal(res, 400, `Ziyadah sesi ${sesi} harus berupa angka nol atau lebih untuk NIS ${entry.nis}.`);
      if (!khotimin && zi > 0 && hadir !== 'H') return gagal(res, 400, `Ziyadah sesi ${sesi} hanya boleh bila hadir H (NIS ${entry.nis}).`);
      const mur = String(entry[`murajaah_${sesi}`] || '').trim();
      const murGalat = pesanRentangMurojaah(mur, posisiSantri.get(String(entry.nis)));
      if (murGalat) return gagal(res, 400, `${murGalat} Sesi ${sesi}, NIS ${entry.nis}.`);
    }
  }

  const oleh = req.user.peran.includes('muhaffidh') ? req.user.nama : (b.dicatat_oleh || req.user.nama);
  const periodeId = midTerbukaUntukTanggal(tanggal)?.id || null;
  transaksi(() => {
    for (const entry of entries) {
      const ada = get('SELECT * FROM setoran_harian WHERE tanggal=? AND nis=?', [tanggal, entry.nis]);
      const hadir = Object.fromEntries(['pagi', 'sore', 'malam'].map((sesi) => [sesi, sesiAktif.includes(sesi) ? entry[`hadir_${sesi}`] : (ada?.[`hadir_${sesi}`] || 'H')]));
      const ziyadah = Object.fromEntries(['pagi', 'sore', 'malam'].map((sesi) => [sesi, khotimin ? 0 : (sesiAktif.includes(sesi) ? Number(entry[`ziyadah_${sesi}`] || 0) : Number(ada?.[`ziyadah_${sesi}`] || 0))]));
      const murajaah = Object.fromEntries(['pagi', 'sore', 'malam'].map((sesi) => [sesi, sesiAktif.includes(sesi) ? (String(entry[`murajaah_${sesi}`] || '').trim() || null) : (ada?.[`murajaah_${sesi}`] ?? null)]));
      const absen = Object.fromEntries(['pagi', 'sore', 'malam'].map((sesi) => [sesi, sesiAktif.includes(sesi) ? 1 : Number(ada?.[`absen_${sesi}`] || 0)]));
      const total = ziyadah.pagi + ziyadah.sore + ziyadah.malam;
      const delta = sesiAktif.reduce((sum, sesi) => sum + (ziyadah[sesi] - Number(ada?.[`ziyadah_${sesi}`] || 0)), 0);
      run(`INSERT INTO setoran_harian (tanggal,periode_id,nis,kelompok_id,hadir_pagi,hadir_sore,hadir_malam,ziyadah,ziyadah_pagi,ziyadah_sore,ziyadah_malam,murajaah,murajaah_pagi,murajaah_sore,murajaah_malam,absen_pagi,absen_sore,absen_malam,dicatat_oleh,created_at,updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(tanggal,nis) DO UPDATE SET periode_id=excluded.periode_id, hadir_pagi=excluded.hadir_pagi, hadir_sore=excluded.hadir_sore, hadir_malam=excluded.hadir_malam,
             ziyadah=excluded.ziyadah, ziyadah_pagi=excluded.ziyadah_pagi, ziyadah_sore=excluded.ziyadah_sore, ziyadah_malam=excluded.ziyadah_malam,
             murajaah=excluded.murajaah, murajaah_pagi=excluded.murajaah_pagi, murajaah_sore=excluded.murajaah_sore, murajaah_malam=excluded.murajaah_malam,
             absen_pagi=excluded.absen_pagi, absen_sore=excluded.absen_sore, absen_malam=excluded.absen_malam,
             dicatat_oleh=excluded.dicatat_oleh, updated_at=excluded.updated_at`,
        [tanggal, periodeId, entry.nis, kelompok_id, hadir.pagi, hadir.sore, hadir.malam, total, ziyadah.pagi, ziyadah.sore, ziyadah.malam,
          murajaah.pagi || murajaah.sore || murajaah.malam, murajaah.pagi, murajaah.sore, murajaah.malam, absen.pagi, absen.sore, absen.malam, oleh, now(), now()]);
      if (delta && !khotimin) run('UPDATE santri SET posisi_kini_k=GREATEST(0,COALESCE(posisi_kini_k,0)+?), updated_at=? WHERE nis=?', [delta, now(), entry.nis]);
    }
    log({ tabel: 'setoran_harian', ref_id: `${tanggal}/${kelompok_id}`, aksi: 'simpan_hari', detail: { jumlah: entries.length, sesi: sesiAktif }, oleh: req.user.username });
  });
  tandaiIzinDipakai(tanggal, kelompok_id, req.user);
  return sukses(res, { tersimpan: entries.length, sesi: sesiAktif }, `Setoran ${sesiAktif.join(' & ')} untuk seluruh kelompok tersimpan.`);
}));

/** Simpan satu sesi sekaligus untuk seluruh santri dalam kelompok. */
operasionalRouter.post('/setoran/grup', peran('muhaffidh', 'operator', 'sekretaris', 'admin', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  const { tanggal, kelompok_id, sesi, entries } = b;
  if (!tanggal || !kelompok_id || !['pagi', 'sore', 'malam'].includes(sesi) || !Array.isArray(entries) || !entries.length)
    return gagal(res, 400, 'Tanggal, kelompok, sesi, dan data seluruh santri wajib diisi.');
  const pesanMid = pesanMidBelumDibuka(tanggal);
  if (pesanMid) return gagal(res, 409, pesanMid);
  const jadwal = get('SELECT * FROM kalender_efektif WHERE tanggal=?', [tanggal]);
  const sesiAktif = jadwal
    ? Number(jadwal.efektif) === 1 && Number(jadwal[`sesi_${sesi}`]) === 1
    : sesiUntukTanggal(tanggal, getSesiConfig()).ids.includes(sesi);
  if (!sesiAktif) return gagal(res, 409, `Sesi ${sesi} tidak aktif pada tanggal ${tanggal}.`);
  if (tanggal > hariIniJakarta()) return gagal(res, 400, 'Tanggal belum sampai.');
  const kunci = periodeTerkunci(tanggal);
  if (kunci) return gagal(res, 409, `Tanggal ${tanggal} berada di periode ${kunci.nama || kunci.id} yang ${kunci.status}. Entri ditolak.`);
  const aturan = getPengaturan('aturan_nilai', {});
  const jendela = Number(aturan.jendela_input_hari || 7);
  const batas = new Date(Date.now() - jendela * 86400000).toISOString().slice(0, 10);
  if (tanggal < batas && !bolehEditTanggalLama(tanggal, req.user, kelompok_id)) return gagal(res, 400, `Tanggal di luar jendela ${jendela} hari. Gunakan operator/admin.`);
  const akses = aksesKelompokSetoran(req.user, kelompok_id, tanggal, 'tulis', sesi);
  if (!akses.boleh) return gagal(res, 403, akses.alasan);
  const batasHarian = pesanBatasHarian(tanggal, kelompok_id, req.user);
  if (batasHarian) return gagal(res, 403, batasHarian);
  const belumDataAwal = santriBelumDataAwal(kelompok_id);
  if (belumDataAwal.length) return gagal(res, 409, `Lengkapi data awal semua santri dulu: ${belumDataAwal.slice(0, 5).map((s) => s.nis).join(', ')}.`);
  const khotimin = kelompokKhotimin(get('SELECT jenis, program FROM kelompok WHERE id=?', [kelompok_id]));
  const roster = all("SELECT nis, posisi_kini_k FROM santri WHERE kelompok_id=? AND status='Aktif' AND terhapus=0 ORDER BY nis", [kelompok_id]);
  const posisiSantri = new Map(roster.map((student) => [String(student.nis), Number(student.posisi_kini_k || 0)]));
  const nisEntri = entries.map((entry) => String(entry.nis));
  if (new Set(nisEntri).size !== nisEntri.length || roster.length !== nisEntri.length || roster.some((student) => !nisEntri.includes(student.nis)))
    return gagal(res, 400, 'Daftar harus memuat setiap santri aktif kelompok tepat satu kali. Muat ulang data sebelum menyimpan.');
  for (const entry of entries) {
    if (!HADIR.includes(entry.hadir)) return gagal(res, 400, `Pilih kehadiran untuk NIS ${entry.nis}.`);
    const ziMentah = String(entry.ziyadah ?? '').trim();
    const zi = khotimin || ziMentah === '' ? 0 : Number(ziMentah);
    if (!khotimin && (!Number.isFinite(zi) || zi < 0)) return gagal(res, 400, `Ziyadah harus berupa angka nol atau lebih untuk NIS ${entry.nis}.`);
    if (!khotimin && zi > 0 && entry.hadir !== 'H') return gagal(res, 400, `Ziyadah hanya boleh bila hadir sesi ${sesi} H (NIS ${entry.nis}).`);
    const mur = String(entry.murajaah || '').trim();
    const murGalat = pesanRentangMurojaah(mur, posisiSantri.get(String(entry.nis)));
    if (murGalat) return gagal(res, 400, `${murGalat} NIS ${entry.nis}.`);
  }
  const oleh = req.user.peran.includes('muhaffidh') ? req.user.nama : (b.dicatat_oleh || req.user.nama);
  const periodeId = midTerbukaUntukTanggal(tanggal)?.id || null;
  transaksi(() => {
    for (const entry of entries) {
      const ada = get('SELECT * FROM setoran_harian WHERE tanggal=? AND nis=?', [tanggal, entry.nis]);
      const hadir = Object.fromEntries(['pagi', 'sore', 'malam'].map((id) => [id, id === sesi ? entry.hadir : (ada?.[`hadir_${id}`] || 'H')]));
      const ziyadah = Object.fromEntries(['pagi', 'sore', 'malam'].map((id) => [id, khotimin ? 0 : (id === sesi ? Number(entry.ziyadah || 0) : Number(ada?.[`ziyadah_${id}`] || 0))]));
      const murajaah = Object.fromEntries(['pagi', 'sore', 'malam'].map((id) => [id, id === sesi ? (String(entry.murajaah || '').trim() || null) : (ada?.[`murajaah_${id}`] || null)]));
      const absen = Object.fromEntries(['pagi', 'sore', 'malam'].map((id) => [id, id === sesi ? 1 : Number(ada?.[`absen_${id}`] || 0)]));
      const total = ziyadah.pagi + ziyadah.sore + ziyadah.malam;
      const delta = ziyadah[sesi] - Number(ada?.[`ziyadah_${sesi}`] || 0);
      run(`INSERT INTO setoran_harian (tanggal,periode_id,nis,kelompok_id,hadir_pagi,hadir_sore,hadir_malam,ziyadah,ziyadah_pagi,ziyadah_sore,ziyadah_malam,murajaah,murajaah_pagi,murajaah_sore,murajaah_malam,absen_pagi,absen_sore,absen_malam,dicatat_oleh,created_at,updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(tanggal,nis) DO UPDATE SET periode_id=excluded.periode_id, hadir_pagi=excluded.hadir_pagi, hadir_sore=excluded.hadir_sore, hadir_malam=excluded.hadir_malam,
             ziyadah=excluded.ziyadah, ziyadah_pagi=excluded.ziyadah_pagi, ziyadah_sore=excluded.ziyadah_sore, ziyadah_malam=excluded.ziyadah_malam,
             murajaah=excluded.murajaah, murajaah_pagi=excluded.murajaah_pagi, murajaah_sore=excluded.murajaah_sore, murajaah_malam=excluded.murajaah_malam,
             absen_pagi=excluded.absen_pagi, absen_sore=excluded.absen_sore, absen_malam=excluded.absen_malam,
             dicatat_oleh=excluded.dicatat_oleh, updated_at=excluded.updated_at`,
        [tanggal, periodeId, entry.nis, kelompok_id, hadir.pagi, hadir.sore, hadir.malam, total, ziyadah.pagi, ziyadah.sore, ziyadah.malam,
          murajaah[sesi], murajaah.pagi, murajaah.sore, murajaah.malam, absen.pagi, absen.sore, absen.malam, oleh, now(), now()]);
      if (delta && !khotimin) run('UPDATE santri SET posisi_kini_k=GREATEST(0,COALESCE(posisi_kini_k,0)+?), updated_at=? WHERE nis=?', [delta, now(), entry.nis]);
    }
    log({ tabel: 'setoran_harian', ref_id: `${tanggal}/${kelompok_id}`, aksi: `simpan_grup_${sesi}`, detail: { jumlah: entries.length }, oleh: req.user.username });
  });
  tandaiIzinDipakai(tanggal, kelompok_id, req.user);
  return sukses(res, { tersimpan: entries.length, sesi }, `Setoran sesi ${sesi} untuk seluruh kelompok tersimpan.`);
}));

operasionalRouter.get('/setoran/riwayat', asyncHandler((req, res) => {
  const { nis, dari, sampai } = req.query;
  if (!nis) return gagal(res, 400, 'NIS wajib diisi.');
  let sql = 'SELECT * FROM setoran_harian WHERE nis = ?';
  const p = [nis];
  if (dari) { sql += ' AND tanggal >= ?'; p.push(dari); }
  if (sampai) { sql += ' AND tanggal <= ?'; p.push(sampai); }
  sql += ' ORDER BY tanggal';
  return sukses(res, all(sql, p));
}));

// ---------- Permintaan edit setoran masa lalu ----------
/** Peran yang boleh melihat seluruh permintaan, bukan hanya miliknya sendiri. */
const PERAN_LIHAT_SEMUA_EDIT = ['admin', 'super_admin', 'sekretaris'];

/** Jangan bocorkan token sesi login ke klien. */
function tanpaTokenSesi(rows) {
  return rows.map((row) => {
    const { dilihat_sesi, ...sisa } = row;
    return sisa;
  });
}

function daftarPermintaanEdit(tabel, req, res) {
  const lihatSemua = req.user.peran.some((p) => PERAN_LIHAT_SEMUA_EDIT.includes(p));
  const { tanggal, kelompok_id, status } = req.query;
  let sql = `SELECT p.*, k.nama AS nama_kelompok, k.kode AS kode_kelompok, o.nama AS nama_muhaffidh
             FROM \`${tabel}\` p
             LEFT JOIN kelompok k ON k.id = p.kelompok_id
             LEFT JOIN orang o ON o.id = k.muhaffidh_id
             WHERE 1=1`;
  const params = [];
  if (!lihatSemua) { sql += ' AND p.diajukan_username = ?'; params.push(req.user.username); }
  if (tanggal) { sql += ' AND p.tanggal = ?'; params.push(tanggal); }
  if (kelompok_id) { sql += ' AND p.kelompok_id = ?'; params.push(kelompok_id); }
  if (status) { sql += ' AND p.status = ?'; params.push(status); }
  sql += ' ORDER BY p.id DESC LIMIT 200';
  const rows = all(sql, params);
  // Akses satu jam yang sudah lewat ditutup lebih dulu, termasuk untuk admin.
  for (const row of rows) tutupIzinKedaluwarsa(tabel, row);
  if (lihatSemua) return sukses(res, tanpaTokenSesi(rows));

  // Penandaan "sekali tampil" hanya dilakukan saat halaman terkait meminta
  // daftar notifikasi, agar permintaan tidak habis dibaca halaman lain.
  if (String(req.query.notifikasi || '') !== '1') return sukses(res, tanpaTokenSesi(rows));

  // Persetujuan edit melekat pada akun pengaju, bukan token sesi login.
  // Notifikasi dan akses tetap tersedia setelah logout/login ulang selama
  // masa satu jam sejak disetujui belum berakhir.
  const token = String(req.user.sesi_token || '');
  const tampil = [];
  for (const row of rows) {
    if (row.status === 'diajukan') { tampil.push(row); continue; }
    if (row.status === 'disetujui') {
      if (row.selesai_at) continue;
      if (!row.dilihat_sesi) {
        run(`UPDATE \`${tabel}\` SET dilihat_sesi=?, dilihat_at=? WHERE id=? AND dilihat_sesi IS NULL`,
          [token, now(), row.id]);
        row.dilihat_sesi = token;
      }
      tampil.push(row);
      continue;
    }
    if (row.status === 'ditolak') {
      if (row.dilihat_sesi) continue;
      run(`UPDATE \`${tabel}\` SET dilihat_sesi=?, dilihat_at=? WHERE id=? AND dilihat_sesi IS NULL`,
        [token, now(), row.id]);
      row.dilihat_sesi = token;
      tampil.push(row);
    }
  }
  return sukses(res, tanpaTokenSesi(tampil));
}

operasionalRouter.get('/permintaan-edit', asyncHandler((req, res) => daftarPermintaanEdit('permintaan_edit_setoran', req, res)));

/** Hapus riwayat persetujuan edit yang sudah diputuskan; yang menunggu tetap disimpan. */
operasionalRouter.delete('/permintaan-edit/riwayat', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  // Permintaan yang sedang menunggu atau sedang dalam masa edit satu jam tidak ikut dihapus.
  const batasAktif = new Date(Date.now() - IZIN_EDIT_MENIT * 60_000).toISOString();
  const syarat = `status <> 'diajukan'
    AND NOT (status = 'disetujui' AND selesai_at IS NULL AND dibuka_at IS NOT NULL AND dibuka_at >= ?)`;
  const setoran = run(`DELETE FROM permintaan_edit_setoran WHERE ${syarat}`, [batasAktif]).changes;
  const roling = run(`DELETE FROM permintaan_edit_roling WHERE ${syarat}`, [batasAktif]).changes;
  log({
    tabel: 'permintaan_edit_setoran',
    ref_id: 'riwayat',
    aksi: 'hapus_riwayat',
    detail: { setoran, roling },
    oleh: req.user.username
  });
  return sukses(res, { setoran, roling }, 'Riwayat persetujuan edit dihapus.');
}));

operasionalRouter.post('/permintaan-edit', peran('muhaffidh'), asyncHandler((req, res) => {
  const b = body(req);
  const tanggal = String(b.tanggal || '').trim();
  const kelompokId = String(b.kelompok_id || '').trim();
  const sesiMentah = String(b.sesi || '').trim();
  const sesi = ['pagi', 'sore', 'malam'].includes(sesiMentah) ? sesiMentah : null;
  const alasan = String(b.alasan || '').trim();
  if (!tanggal || !kelompokId || !alasan)
    return gagal(res, 400, 'Tanggal, kelompok, dan alasan pengajuan wajib diisi.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return gagal(res, 400, 'Format tanggal tidak valid.');
  if (tanggal >= hariIniJakarta())
    return gagal(res, 400, 'Ajukan edit hanya untuk tanggal sebelum hari ini. Setoran hari ini dapat langsung diisi.');
  if (!get('SELECT id FROM kelompok WHERE id=? AND muhaffidh_id=? AND terhapus=0', [kelompokId, req.user.orang_id]))
    return gagal(res, 403, 'Anda hanya dapat mengajukan edit untuk kelompok yang Anda asuh.');
  const menunggu = get(`SELECT id FROM permintaan_edit_setoran
                        WHERE tanggal=? AND kelompok_id=? AND status='diajukan'`, [tanggal, kelompokId]);
  if (menunggu) return gagal(res, 409, 'Permintaan edit untuk tanggal dan kelompok ini masih menunggu persetujuan admin.');
  const belumDibuka = get(`SELECT id FROM permintaan_edit_setoran
                           WHERE tanggal=? AND kelompok_id=? AND status='disetujui'
                             AND selesai_at IS NULL AND dibuka_at IS NULL AND diajukan_username=?`,
    [tanggal, kelompokId, req.user.username]);
  if (belumDibuka) return gagal(res, 409, 'Edit tanggal ini sudah disetujui. Buka notifikasi persetujuan lalu tekan tombol Edit untuk memulai masa akses satu jam.');
  const disetujui = persetujuanEditAktif(tanggal, kelompokId, req.user);
  if (disetujui) return sukses(res, tanpaTokenSesi([disetujui])[0], `Edit tanggal ${tanggal} sudah disetujui admin.`);
  const id = run(`INSERT INTO permintaan_edit_setoran
      (tanggal, kelompok_id, sesi, alasan, diajukan_oleh, diajukan_username, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'diajukan', ?)`,
    [tanggal, kelompokId, sesi, alasan, req.user.nama, req.user.username, now()]).lastInsertRowid;
  log({ tabel: 'permintaan_edit_setoran', ref_id: String(id), aksi: 'ajukan', alasan, detail: { tanggal, kelompok_id: kelompokId, sesi }, oleh: req.user.username });
  return sukses(res, get('SELECT * FROM permintaan_edit_setoran WHERE id=?', [Number(id)]), 'Permintaan edit diajukan; menunggu persetujuan admin.');
}));

operasionalRouter.post('/permintaan-edit/:id/setujui', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const p = get('SELECT * FROM permintaan_edit_setoran WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Permintaan edit tidak ditemukan.');
  if (p.status !== 'diajukan') return gagal(res, 400, 'Permintaan edit sudah diproses.');
  if (String(p.diajukan_username || '') === String(req.user.username))
    return gagal(res, 403, 'Persetujuan edit harus dilakukan oleh admin lain.');
  run(`UPDATE permintaan_edit_setoran
       SET status='disetujui', diputuskan_oleh=?, diputuskan_at=?,
           dilihat_sesi=NULL, dilihat_at=NULL, dibuka_at=NULL, selesai_at=NULL
       WHERE id=?`,
    [req.user.nama, now(), p.id]);
  log({ tabel: 'permintaan_edit_setoran', ref_id: String(p.id), aksi: 'setujui', oleh: req.user.username });
  return sukses(res, null, 'Permintaan edit disetujui. Muhaffidh dapat memperbarui setoran pada tanggal tersebut.');
}));

operasionalRouter.post('/permintaan-edit/:id/tolak', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const p = get('SELECT * FROM permintaan_edit_setoran WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Permintaan edit tidak ditemukan.');
  if (p.status !== 'diajukan') return gagal(res, 400, 'Permintaan edit sudah diproses.');
  const catatan = String(body(req).catatan || body(req).alasan || '').trim();
  if (!catatan) return gagal(res, 400, 'Alasan penolakan wajib diisi.');
  run(`UPDATE permintaan_edit_setoran
       SET status='ditolak', catatan=?, diputuskan_oleh=?, diputuskan_at=?,
           dilihat_sesi=NULL, dilihat_at=NULL, dibuka_at=NULL, selesai_at=NULL
       WHERE id=?`,
    [catatan, req.user.nama, now(), p.id]);
  log({ tabel: 'permintaan_edit_setoran', ref_id: String(p.id), aksi: 'tolak', alasan: catatan, oleh: req.user.username });
  return sukses(res, null, 'Permintaan edit ditolak.');
}));

/** Tandai notifikasi persetujuan sudah dibuka (tombol Edit ditekan). */
operasionalRouter.post('/permintaan-edit/:id/buka', peran('muhaffidh'), asyncHandler((req, res) => {
  const p = get('SELECT * FROM permintaan_edit_setoran WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Permintaan edit tidak ditemukan.');
  if (String(p.diajukan_username || '') !== String(req.user.username))
    return gagal(res, 403, 'Permintaan edit ini bukan milik Anda.');
  if (p.status !== 'disetujui') return gagal(res, 400, 'Permintaan edit belum disetujui.');
  if (p.selesai_at) return gagal(res, 400, 'Masa edit sudah selesai.');
  if (izinEditKedaluwarsa(p)) {
    tutupIzinKedaluwarsa('permintaan_edit_setoran', p);
    return gagal(res, 400, 'Masa edit satu jam sudah berakhir. Ajukan izin edit baru untuk tanggal ini.');
  }
  if (!p.dibuka_at) {
    p.dibuka_at = now();
    run('UPDATE permintaan_edit_setoran SET dibuka_at=? WHERE id=?', [p.dibuka_at, p.id]);
    log({ tabel: 'permintaan_edit_setoran', ref_id: String(p.id), aksi: 'buka_edit', oleh: req.user.username });
  }
  return sukses(res, { dibuka_at: p.dibuka_at, berlaku_sampai: batasIzinEdit(p) }, 'Mode edit dibuka. Akses berlaku satu jam.');
}));

/** Selesaikan masa edit sehingga akses edit ditutup. */
operasionalRouter.post('/permintaan-edit/:id/selesai', peran('muhaffidh'), asyncHandler((req, res) => {
  const p = get('SELECT * FROM permintaan_edit_setoran WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Permintaan edit tidak ditemukan.');
  if (String(p.diajukan_username || '') !== String(req.user.username))
    return gagal(res, 403, 'Permintaan edit ini bukan milik Anda.');
  if (p.status !== 'disetujui') return gagal(res, 400, 'Hanya persetujuan edit yang dapat diselesaikan.');
  if (p.selesai_at) return sukses(res, null, 'Edit sudah diselesaikan.');
  const waktu = now();
  run(`UPDATE permintaan_edit_setoran
       SET selesai_at=?, dibuka_at=COALESCE(dibuka_at, ?), digunakan_at=COALESCE(digunakan_at, ?)
       WHERE id=?`, [waktu, waktu, waktu, p.id]);
  log({ tabel: 'permintaan_edit_setoran', ref_id: String(p.id), aksi: 'selesai_edit', oleh: req.user.username });
  return sukses(res, null, 'Edit selesai. Akses edit ditutup.');
}));

// ---------- Permintaan izin edit rolling (terpisah dari setoran) ----------
operasionalRouter.get('/permintaan-edit-roling', asyncHandler((req, res) =>
  daftarPermintaanEdit('permintaan_edit_roling', req, res)));

operasionalRouter.post('/permintaan-edit-roling', peran('mursyid'), asyncHandler((req, res) => {
  const b = body(req);
  const tanggal = String(b.tanggal || '').trim();
  const kelompokId = String(b.kelompok_id || '').trim();
  const alasan = String(b.alasan || '').trim();
  if (!tanggal || !kelompokId || !alasan)
    return gagal(res, 400, 'Tanggal, kelompok, dan alasan pengajuan wajib diisi.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return gagal(res, 400, 'Format tanggal tidak valid.');
  if (tanggal >= hariIniJakarta())
    return gagal(res, 400, 'Ajukan izin edit rolling hanya untuk tanggal sebelum hari ini. Rolling hari ini dapat langsung diisi.');
  if (!get('SELECT id FROM kelompok WHERE id=? AND mursyid_id=? AND terhapus=0', [kelompokId, req.user.orang_id]))
    return gagal(res, 403, 'Anda hanya dapat mengajukan izin edit rolling untuk kelompok yang Anda ampu sebagai mursyid.');
  const menunggu = get(`SELECT id FROM permintaan_edit_roling
                        WHERE tanggal=? AND kelompok_id=? AND status='diajukan'`, [tanggal, kelompokId]);
  if (menunggu) return gagal(res, 409, 'Permintaan izin edit rolling untuk tanggal dan kelompok ini masih menunggu persetujuan admin.');
  const belumDibuka = get(`SELECT id FROM permintaan_edit_roling
                           WHERE tanggal=? AND kelompok_id=? AND status='disetujui'
                             AND selesai_at IS NULL AND dibuka_at IS NULL AND diajukan_username=?`,
    [tanggal, kelompokId, req.user.username]);
  if (belumDibuka) return gagal(res, 409, 'Izin edit rolling tanggal ini sudah disetujui. Buka notifikasi persetujuan lalu tekan tombol Edit untuk memulai masa akses satu jam.');
  const disetujui = persetujuanEditRolingAktif(tanggal, kelompokId, req.user);
  if (disetujui) return sukses(res, tanpaTokenSesi([disetujui])[0], `Izin edit rolling tanggal ${tanggal} sudah disetujui admin.`);
  const id = run(`INSERT INTO permintaan_edit_roling
      (tanggal, kelompok_id, alasan, diajukan_oleh, diajukan_username, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'diajukan', ?)`,
    [tanggal, kelompokId, alasan, req.user.nama, req.user.username, now()]).lastInsertRowid;
  log({ tabel: 'permintaan_edit_roling', ref_id: String(id), aksi: 'ajukan', alasan, detail: { tanggal, kelompok_id: kelompokId }, oleh: req.user.username });
  return sukses(res, get('SELECT * FROM permintaan_edit_roling WHERE id=?', [Number(id)]), 'Permintaan izin edit rolling diajukan; menunggu persetujuan admin.');
}));

operasionalRouter.post('/permintaan-edit-roling/:id/setujui', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const p = get('SELECT * FROM permintaan_edit_roling WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Permintaan izin edit rolling tidak ditemukan.');
  if (p.status !== 'diajukan') return gagal(res, 400, 'Permintaan izin edit rolling sudah diproses.');
  if (String(p.diajukan_username || '') === String(req.user.username))
    return gagal(res, 403, 'Persetujuan edit harus dilakukan oleh admin lain.');
  run(`UPDATE permintaan_edit_roling
       SET status='disetujui', diputuskan_oleh=?, diputuskan_at=?,
           dilihat_sesi=NULL, dilihat_at=NULL, dibuka_at=NULL, selesai_at=NULL
       WHERE id=?`,
    [req.user.nama, now(), p.id]);
  log({ tabel: 'permintaan_edit_roling', ref_id: String(p.id), aksi: 'setujui', oleh: req.user.username });
  return sukses(res, null, 'Izin edit rolling disetujui. Mursyid dapat memperbarui rolling pada tanggal tersebut.');
}));

operasionalRouter.post('/permintaan-edit-roling/:id/tolak', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const p = get('SELECT * FROM permintaan_edit_roling WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Permintaan izin edit rolling tidak ditemukan.');
  if (p.status !== 'diajukan') return gagal(res, 400, 'Permintaan izin edit rolling sudah diproses.');
  const catatan = String(body(req).catatan || body(req).alasan || '').trim();
  if (!catatan) return gagal(res, 400, 'Alasan penolakan wajib diisi.');
  run(`UPDATE permintaan_edit_roling
       SET status='ditolak', catatan=?, diputuskan_oleh=?, diputuskan_at=?,
           dilihat_sesi=NULL, dilihat_at=NULL, dibuka_at=NULL, selesai_at=NULL
       WHERE id=?`,
    [catatan, req.user.nama, now(), p.id]);
  log({ tabel: 'permintaan_edit_roling', ref_id: String(p.id), aksi: 'tolak', alasan: catatan, oleh: req.user.username });
  return sukses(res, null, 'Permintaan izin edit rolling ditolak.');
}));

/** Tombol Edit pada notifikasi rolling: mulai hitungan satu jam. */
operasionalRouter.post('/permintaan-edit-roling/:id/buka', peran('mursyid'), asyncHandler((req, res) => {
  const p = get('SELECT * FROM permintaan_edit_roling WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Permintaan izin edit rolling tidak ditemukan.');
  if (String(p.diajukan_username || '') !== String(req.user.username))
    return gagal(res, 403, 'Permintaan izin edit rolling ini bukan milik Anda.');
  if (p.status !== 'disetujui') return gagal(res, 400, 'Permintaan izin edit rolling belum disetujui.');
  if (p.selesai_at) return gagal(res, 400, 'Masa edit rolling sudah selesai.');
  if (izinEditKedaluwarsa(p)) {
    tutupIzinKedaluwarsa('permintaan_edit_roling', p);
    return gagal(res, 400, 'Masa edit satu jam sudah berakhir. Ajukan izin edit baru untuk tanggal ini.');
  }
  if (!p.dibuka_at) {
    p.dibuka_at = now();
    run('UPDATE permintaan_edit_roling SET dibuka_at=? WHERE id=?', [p.dibuka_at, p.id]);
    log({ tabel: 'permintaan_edit_roling', ref_id: String(p.id), aksi: 'buka_edit', oleh: req.user.username });
  }
  return sukses(res, { dibuka_at: p.dibuka_at, berlaku_sampai: batasIzinEdit(p) }, 'Mode edit rolling dibuka. Akses berlaku satu jam.');
}));

operasionalRouter.post('/permintaan-edit-roling/:id/selesai', peran('mursyid'), asyncHandler((req, res) => {
  const p = get('SELECT * FROM permintaan_edit_roling WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Permintaan izin edit rolling tidak ditemukan.');
  if (String(p.diajukan_username || '') !== String(req.user.username))
    return gagal(res, 403, 'Permintaan izin edit rolling ini bukan milik Anda.');
  if (p.status !== 'disetujui') return gagal(res, 400, 'Hanya izin edit rolling yang dapat diselesaikan.');
  if (p.selesai_at) return sukses(res, null, 'Edit rolling sudah diselesaikan.');
  const waktu = now();
  run(`UPDATE permintaan_edit_roling
       SET selesai_at=?, dibuka_at=COALESCE(dibuka_at, ?), digunakan_at=COALESCE(digunakan_at, ?)
       WHERE id=?`, [waktu, waktu, waktu, p.id]);
  log({ tabel: 'permintaan_edit_roling', ref_id: String(p.id), aksi: 'selesai_edit', oleh: req.user.username });
  return sukses(res, null, 'Edit rolling selesai. Akses edit ditutup.');
}));

// ---------- Roling ----------
operasionalRouter.get('/roling', asyncHandler((req, res) => {
  let sql = `SELECT r.*, s.nama AS nama_santri, o.nama AS nama_mursyid FROM roling r
             JOIN santri s ON s.nis = r.nis LEFT JOIN orang o ON o.id = r.mursyid_id WHERE 1=1`;
  const p = [];
  if (req.query.nis) { sql += ' AND r.nis = ?'; p.push(req.query.nis); }
  if (req.query.dari) { sql += ' AND r.tanggal >= ?'; p.push(req.query.dari); }
  if (req.query.sampai) { sql += ' AND r.tanggal <= ?'; p.push(req.query.sampai); }
  sql += ' ORDER BY r.tanggal DESC, r.id DESC';
  return sukses(res, all(sql, p));
}));

/**
 * Jadwal sesi Tasmi' untuk tanggal rolling. Rolling mengikuti kalender yang
 * sama dengan Setoran Harian: hari libur atau tanggal tanpa sesi tidak boleh
 * diakses maupun diisi.
 */
function jadwalRolling(tanggal) {
  const tersimpan = get('SELECT * FROM kalender_efektif WHERE tanggal = ?', [tanggal]) || null;
  const otomatis = sesiUntukTanggal(tanggal, getSesiConfig());
  const sesi = tersimpan
    ? ['pagi', 'sore', 'malam'].filter((id) => Number(tersimpan[`sesi_${id}`]) === 1)
    : otomatis.ids;
  const efektif = (tersimpan ? Number(tersimpan.efektif) === 1 : otomatis.ids.length > 0) && sesi.length > 0;
  const hari = new Date(`${tanggal}T00:00:00Z`).getUTCDay();
  return {
    tanggal,
    efektif,
    sesi,
    keterangan: tersimpan?.keterangan || (!efektif && hari === 5 ? 'Jumat' : ''),
    sumber: tersimpan?.sumber || 'otomatis',
  };
}

function pesanJadwalRolling(jadwal) {
  const keterangan = jadwal.keterangan ? ` (${jadwal.keterangan})` : '';
  return `Tanggal ${jadwal.tanggal}${keterangan} tidak memiliki sesi Tasmi'. Rolling tidak dapat diakses atau diinput.`;
}

/**
 * Data tabel Roling Mursyid: semua santri aktif (bukan hanya milik mursyid
 * yang login) beserta hafalan terkini, rolling akhir, rolling baru, dan nama
 * mursyid sebagai dasar validasi kepemilikan.
 */
operasionalRouter.get('/roling/santri', asyncHandler((req, res) => {
  const { tanggal, kelompok } = req.query;
  if (!tanggal) return gagal(res, 400, 'Tanggal wajib diisi.');
  const jadwal = jadwalRolling(tanggal);
  if (!jadwal.efektif) {
    return sukses(res, {
      tanggal,
      kelompok: kelompok || null,
      kalender: jadwal,
      sesi_aktif: [],
      santri: [],
    });
  }
  const lulus = "(r.hasil IS NULL OR r.hasil <> 'Tidak Lulus')";
  // Rolling dicatat per sesi. Bila belum ada sesi dipilih (muat pertama),
  // hanya baris lama tanpa sesi (NULL) yang dianggap "sudah diinput"; mursyid
  // memilih sesi sendiri lewat kolom Sesi.
  const URUT_SESI = ['pagi', 'sore', 'malam'];
  const diminta = String(req.query.sesi || '').trim();
  const sesi = jadwal.sesi.includes(diminta) ? diminta : '';
  const posSesi = URUT_SESI.indexOf(sesi);
  const cocokSesi = (alias) => (sesi ? `${alias}.sesi = ?` : `${alias}.sesi IS NULL`);
  const paramSesi = sesi ? [sesi] : [];
  // "Sebelum sesi ini" = tanggal lebih awal, atau sesi sebelumnya di hari yang sama.
  const sebelumSesi = posSesi > 0
    ? `(r.tanggal < ? OR (r.tanggal = ? AND r.sesi IN (${URUT_SESI.slice(0, posSesi).map((x) => `'${x}'`).join(',')})))`
    : 'r.tanggal < ?';
  const paramSebelum = posSesi > 0 ? [tanggal, tanggal] : [tanggal];
  const urutRolling = "ORDER BY r.tanggal DESC, FIELD(r.sesi, 'pagi', 'sore', 'malam') DESC, r.id DESC";
  const params = [
    ...paramSebelum,
    tanggal, ...paramSesi,
    ...paramSebelum,
    tanggal, ...paramSesi,
  ];
  let sql = `SELECT s.nis, s.nama, s.kelas, s.kelompok_id, s.posisi_kini_k,
                    s.mursyid_id AS santri_mursyid_id,
                    COALESCE(s.mursyid_id, k.mursyid_id) AS mursyid_efektif,
                    k.nama AS nama_kelompok, k.kode AS kode_kelompok,
                    om.nama AS nama_muhaffidh, omr.nama AS nama_mursyid,
                    (SELECT r.posisi_sampai FROM roling r
                      WHERE r.nis = s.nis AND ${sebelumSesi} AND ${lulus}
                      ${urutRolling} LIMIT 1) AS rolling_akhir,
                    (SELECT r.posisi_sampai FROM roling r
                      WHERE r.nis = s.nis AND r.tanggal = ? AND ${cocokSesi('r')} AND ${lulus}
                      ORDER BY r.id DESC LIMIT 1) AS rolling_baru,
                    (SELECT r.posisi_sampai FROM roling r
                      WHERE r.nis = s.nis AND ${sebelumSesi} AND ${lulus}
                      ${urutRolling} LIMIT 1) AS rolling_acuan,
                    rs.posisi_dari AS sesi_posisi_dari,
                    rs.posisi_sampai AS sesi_posisi_sampai,
                    rs.hasil AS sesi_hasil,
                    rs.kelancaran AS sesi_kelancaran,
                    rs.fashohah AS sesi_fashohah,
                    rs.tajwid AS sesi_tajwid,
                    rs.catatan AS sesi_catatan,
                    rs.catatan_kelancaran AS sesi_catatan_kelancaran,
                    rs.catatan_fashohah AS sesi_catatan_fashohah,
                    rs.catatan_tajwid AS sesi_catatan_tajwid,
                    CASE WHEN rs.id IS NULL THEN 0 ELSE 1 END AS sudah_input
             FROM santri s
             LEFT JOIN kelompok k ON k.id = s.kelompok_id
             LEFT JOIN orang om ON om.id = k.muhaffidh_id
             LEFT JOIN orang omr ON omr.id = COALESCE(s.mursyid_id, k.mursyid_id)
             LEFT JOIN roling rs ON rs.id = (
               SELECT r2.id FROM roling r2
                WHERE r2.nis = s.nis AND r2.tanggal = ? AND ${cocokSesi('r2')}
                ORDER BY r2.id DESC LIMIT 1)
             WHERE s.status = 'Aktif' AND s.terhapus = 0`;
  if (kelompok) { sql += ' AND s.kelompok_id = ?'; params.push(kelompok); }
  sql += " ORDER BY CAST(NULLIF(s.kelas, '') AS INTEGER), s.kelas, s.nama, s.nis";
  return sukses(res, { tanggal, kelompok: kelompok || null, sesi: sesi || null, kalender: jadwal, sesi_aktif: jadwal.sesi, santri: all(sql, params) });
}));

/** Riwayat: satu rolling sebelumnya + muroja'ah H, H-1, H-2. */
operasionalRouter.get('/roling/riwayat', asyncHandler((req, res) => {
  const { nis, tanggal } = req.query;
  if (!nis || !tanggal) return gagal(res, 400, 'NIS dan tanggal wajib diisi.');
  const jadwal = jadwalRolling(tanggal);
  if (!jadwal.efektif) return gagal(res, 409, pesanJadwalRolling(jadwal));
  const rolling = get(`SELECT r.*, o.nama AS nama_mursyid FROM roling r
                         LEFT JOIN orang o ON o.id = r.mursyid_id
                        WHERE r.nis = ? AND r.tanggal < ?
                        ORDER BY r.tanggal DESC, r.id DESC LIMIT 1`, [nis, tanggal]) || null;
  const dari = tanggalMundur(tanggal, 2);
  const murojaah = all(`SELECT tanggal, murajaah, murajaah_pagi, murajaah_sore, murajaah_malam, dicatat_oleh
                          FROM setoran_harian
                         WHERE nis = ? AND tanggal >= ? AND tanggal <= ?
                         ORDER BY tanggal DESC`, [nis, dari, tanggal]);
  return sukses(res, { rolling, murojaah, dari, sampai: tanggal });
}));

operasionalRouter.post('/roling', peran('muhaffidh', 'operator', 'sekretaris', 'mursyid', 'admin', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  for (const k of ['nis','tanggal','posisi_dari','posisi_sampai'])
    if (b[k] === undefined || b[k] === '') return gagal(res, 400, `${k} wajib diisi.`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.tanggal))) return gagal(res, 400, 'Format tanggal tidak valid.');
  const jadwal = jadwalRolling(b.tanggal);
  if (!jadwal.efektif) return gagal(res, 409, pesanJadwalRolling(jadwal));
  const sesi = String(b.sesi || '').trim();
  if (sesi && !jadwal.sesi.includes(sesi))
    return gagal(res, 400, `Sesi ${sesi} tidak aktif pada tanggal ${b.tanggal}. Pilih sesi sesuai kalender.`);
  // Hasil wajib dipilih untuk rolling biasa (Lulus / Tidak Lulus). 'Awal' hanya
  // jalur internal rolling awal dari Setoran Harian. Penilaian hanya wajib untuk Lulus.
  const hasil = String(b.hasil || '').trim();
  const adalahAwal = hasil === 'Awal';
  if (!adalahAwal && hasil !== 'Lulus' && hasil !== 'Tidak Lulus')
    return gagal(res, 400, 'Hasil rolling wajib dipilih (Lulus atau Tidak Lulus).');
  const lulus = hasil !== 'Tidak Lulus';
  if (!adalahAwal && !sesi) return gagal(res, 400, 'Sesi wajib dipilih.');
  const santri = get(`SELECT s.nis, s.nama, s.kelompok_id, s.posisi_kini_k,
                             COALESCE(s.mursyid_id, k.mursyid_id) AS mursyid_efektif,
                             omr.nama AS nama_mursyid
                        FROM santri s
                        LEFT JOIN kelompok k ON k.id = s.kelompok_id
                        LEFT JOIN orang omr ON omr.id = COALESCE(s.mursyid_id, k.mursyid_id)
                       WHERE s.nis = ? AND s.terhapus = 0`, [b.nis]);
  if (!santri) return gagal(res, 404, 'Santri tidak ditemukan.');
  const pesanMid = pesanMidBelumDibuka(b.tanggal);
  if (pesanMid) return gagal(res, 409, pesanMid);
  if (b.tanggal > hariIniJakarta()) return gagal(res, 400, 'Tanggal belum sampai.');
  const kunci = periodeTerkunci(b.tanggal);
  if (kunci) return gagal(res, 409, `Tanggal ${b.tanggal} berada di periode ${kunci.id} yang ${kunci.status}. Entri ditolak.`);

  let posisiDari = Number(b.posisi_dari) || 0;
  let posisiSampai = Number(b.posisi_sampai) || 0;
  const pengelola = req.user.peran.some((p) => ['admin', 'super_admin'].includes(p));

  if (!adalahAwal) {
    // Mursyid hanya boleh mengisi hari ini, kecuali izin edit rolling disetujui.
    const batasHarian = pesanBatasHarianRoling(b.tanggal, santri.kelompok_id, req.user);
    if (batasHarian) return gagal(res, 403, batasHarian);
    // Kepemilikan santri: mursyid lain boleh melihat, tetapi tidak boleh input.
    if (!pengelola && String(santri.mursyid_efektif || '') !== String(req.user.orang_id)) {
      const namaMursyid = santri.nama_mursyid || 'mursyid lain';
      return gagal(res, 403, `Santri ${santri.nama} terdata di mursyid ${namaMursyid}, bukan di akun Anda${req.user.nama ? ` (${req.user.nama})` : ''}. Input rolling tidak dapat dilakukan.`);
    }
    const acuan = rollingAcuan(b.nis, b.tanggal, sesi);
    const dasar = Number(acuan?.posisi_sampai ?? santri.posisi_kini_k ?? 0);
    if (!dasar) return gagal(res, 400, `Santri ${santri.nama} belum memiliki acuan rolling. Lengkapi rolling awal melalui Setoran Harian.`);
    if (posisiSampai < 1 || posisiSampai > 600)
      return gagal(res, 400, 'Posisi rolling tujuan tidak valid (Juz 1–30, halaman 1–20).');
    const tujuan = halamanDariPosisiRolling(posisiSampai);
    if (!tujuan || !halamanTargetRollingSah(tujuan.halaman))
      return gagal(res, 400, `Target rolling harus berada di halaman 5, 10, 15, atau 20. Posisi tujuan ${posisiRingkas(posisiSampai)} tidak termasuk titik target.`);
    if (posisiSampai <= dasar)
      return gagal(res, 400, `Target rolling harus melewati posisi acuan ${posisiRingkas(dasar)}. Posisi tujuan ${posisiRingkas(posisiSampai)} tidak melewati acuan.`);
    const hafalan = Number(santri.posisi_kini_k) || 0;
    if (!hafalan)
      return gagal(res, 400, `Hafalan ${santri.nama} belum tersedia. Rolling belum dapat disimpan.`);
    if (posisiSampai > hafalan)
      return gagal(res, 400, `Target rolling ${posisiRingkas(posisiSampai)} melebihi hafalan ${santri.nama} saat ini (${posisiRingkas(hafalan)}). Pilih target yang sudah dihafal dan berada di halaman 5, 10, 15, atau 20.`);
    posisiDari = dasar;
  }

  let kualitas = 0;
  if (lulus) {
    if (!b.kelancaran || !b.fashohah || !b.tajwid)
      return gagal(res, 400, 'Hasil Lulus wajib mengisi nilai Kelancaran, Fashohah, dan Tajwid.');
    kualitas = kualitasRoling(b);
    if (kualitas === null) return gagal(res, 400, 'Nilai Kelancaran/Fashohah/Tajwid harus salah satu: Baik Sekali (9.9), Baik (8), Cukup (6), Kurang (4), Kurang Sekali (2).');
  }
  // Catatan opsional: catatan per penilaian + catatan lainnya (kolom `catatan`).
  // Field yang tidak dikirim klien lama dibiarkan undefined agar nilai lama tidak terhapus saat update.
  const CATATAN_MAKS = 300;
  const labelCatatan = {
    catatan: 'lainnya',
    catatan_kelancaran: 'Kelancaran',
    catatan_fashohah: 'Fashohah',
    catatan_tajwid: 'Tajwid'
  };
  const catatanMasuk = {};
  for (const kolom of Object.keys(labelCatatan)) {
    if (b[kolom] === undefined) { catatanMasuk[kolom] = undefined; continue; }
    const teks = String(b[kolom] ?? '').trim();
    if (teks.length > CATATAN_MAKS)
      return gagal(res, 400, `Catatan ${labelCatatan[kolom]} maksimal ${CATATAN_MAKS} karakter.`);
    catatanMasuk[kolom] = teks || null;
  }
  const mursyidId = req.user.peran.includes('mursyid') ? req.user.orang_id : (b.mursyid_id || req.user.orang_id);
  const periodeId = midTerbukaUntukTanggal(b.tanggal)?.id || null;
  // Satu rolling per (nis, tanggal, sesi). Input ulang menimpa baris yang sama,
  // bukan menambah baris baru.
  const lama = sesi
    ? get('SELECT * FROM roling WHERE nis = ? AND tanggal = ? AND sesi = ? ORDER BY id DESC LIMIT 1',
        [b.nis, b.tanggal, sesi])
    : null;
  const nilaiCatatan = (kolom) => (catatanMasuk[kolom] === undefined ? (lama?.[kolom] ?? null) : catatanMasuk[kolom]);
  const catatanLama = nilaiCatatan('catatan');
  const catatanKelancaran = nilaiCatatan('catatan_kelancaran');
  const catatanFashohah = nilaiCatatan('catatan_fashohah');
  const catatanTajwid = nilaiCatatan('catatan_tajwid');
  let id;
  let aksi;
  if (lama) {
    run(`UPDATE roling SET periode_id=?, mursyid_id=?, posisi_dari=?, posisi_sampai=?, hasil=?,
           kelancaran=?, fashohah=?, tajwid=?, kualitas=?, catatan=?,
           catatan_kelancaran=?, catatan_fashohah=?, catatan_tajwid=? WHERE id=?`,
      [periodeId, mursyidId, posisiDari, posisiSampai, hasil,
       lulus ? b.kelancaran : '', lulus ? b.fashohah : '', lulus ? b.tajwid : '', kualitas,
       catatanLama, catatanKelancaran, catatanFashohah, catatanTajwid, lama.id]);
    id = lama.id;
    aksi = adalahAwal ? 'ubah_awal' : 'ubah';
  } else {
    id = (run(`INSERT INTO roling (tanggal, periode_id, nis, mursyid_id, sesi, posisi_dari, posisi_sampai, hasil, kelancaran, fashohah, tajwid, kualitas, catatan, catatan_kelancaran, catatan_fashohah, catatan_tajwid, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [b.tanggal, periodeId, b.nis, mursyidId, sesi || null, posisiDari, posisiSampai,
       hasil, lulus ? b.kelancaran : '', lulus ? b.fashohah : '', lulus ? b.tajwid : '', kualitas,
       catatanLama, catatanKelancaran, catatanFashohah, catatanTajwid, now()])).lastInsertRowid;
    aksi = adalahAwal ? 'tambah_awal' : 'tambah';
  }
  // Posisi kini mengikuti roling terakhir.
  run('UPDATE santri SET updated_at = ? WHERE nis = ?', [now(), b.nis]);
  if (!adalahAwal) tandaiIzinRolingDipakai(b.tanggal, santri.kelompok_id, req.user);
  log({ tabel: 'roling', ref_id: String(id), aksi, oleh: req.user.username });
  return sukses(res, get('SELECT * FROM roling WHERE id = ?', [Number(id)]), 'Rolling tersimpan.');
}));

// ---------- Target ----------
operasionalRouter.get('/target', asyncHandler((req, res) => {
  const { periode_id } = req.query;
  if (!periode_id) return gagal(res, 400, 'periode_id wajib diisi.');
  return sukses(res, all(
    `SELECT t.*, s.nama, s.kelas, s.program FROM target_santri t JOIN santri s ON s.nis = t.nis WHERE t.periode_id = ? ORDER BY t.nis`,
    [periode_id]
  ));
}));

operasionalRouter.get('/target/bawaan', asyncHandler((req, res) => {
  const aturan = getPengaturan('aturan_nilai', {});
  return sukses(res, aturan.target_default || { Biasa: 10, Takhassus: 20, MAK: 20 });
}));

operasionalRouter.post('/target/bangkitkan', peran('admin', 'sekretaris', 'super_admin'), asyncHandler((req, res) => {
  const { periode_id } = body(req);
  if (!periode_id) return gagal(res, 400, 'periode_id wajib diisi.');
  const targetDefault = getPengaturan('aturan_nilai', {}).target_default || { Biasa: 10, Takhassus: 20, MAK: 20 };
  let n = 0;
  transaksi(() => {
    for (const s of all("SELECT nis, program FROM santri WHERE status = 'Aktif' AND terhapus = 0")) {
      run(`INSERT OR IGNORE INTO target_santri (nis, periode_id, target) VALUES (?, ?, ?)`, [s.nis, periode_id, targetDefault[s.program] || 10]);
      n++;
    }
  });
  return sukses(res, { dibuat: n }, 'Target bawaan dibangkitkan.');
}));

operasionalRouter.put('/target', peran('admin', 'sekretaris', 'super_admin'), asyncHandler((req, res) => {
  const { nis, periode_id, target } = body(req);
  if (!nis || !periode_id || target === undefined) return gagal(res, 400, 'nis, periode_id, target wajib diisi.');
  run(`INSERT INTO target_santri (nis, periode_id, target) VALUES (?, ?, ?)
       ON CONFLICT(nis, periode_id) DO UPDATE SET target = excluded.target`, [nis, periode_id, Number(target)]);
  return sukses(res, null, 'Target disimpan.');
}));

// ---------- Rubrik Mid ----------
operasionalRouter.get('/penilaian', asyncHandler((req, res) => {
  const { periode_id } = req.query;
  if (!periode_id) return gagal(res, 400, 'periode_id wajib diisi.');
  return sukses(res, all(
    `SELECT p.*, s.nama FROM penilaian_mid p JOIN santri s ON s.nis = p.nis WHERE p.periode_id = ? ORDER BY p.nis`,
    [periode_id]
  ));
}));

operasionalRouter.put('/penilaian', peran('muhaffidh', 'admin', 'sekretaris', 'super_admin'), asyncHandler((req, res) => {
  const { nis, periode_id, responsivitas, afektif } = body(req);
  if (!nis || !periode_id) return gagal(res, 400, 'nis dan periode_id wajib diisi.');
  if (!midTerbuka(periode_id)) return gagal(res, 409, 'Mid belum dibuka. Penilaian belum dapat dicatat.');
  const rubrik = getPengaturan('rubrik', { responsivitas: [], afektif: [] });
  const Lengkap = (c, butir) => butir.length > 0 && butir.every((x) => c?.[x]);
  const lengkap = Lengkap(responsivitas, rubrik.responsivitas || []) && Lengkap(afektif, rubrik.afektif || []) ? 1 : 0;
  run(`INSERT INTO penilaian_mid (nis, periode_id, responsivitas, afektif, lengkap, dinilai_oleh, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(nis, periode_id) DO UPDATE SET responsivitas=excluded.responsivitas, afektif=excluded.afektif,
         lengkap=excluded.lengkap, dinilai_oleh=excluded.dinilai_oleh, updated_at=excluded.updated_at`,
    [nis, periode_id, JSON.stringify(responsivitas || {}), JSON.stringify(afektif || {}), lengkap, req.user.nama, now()]);
  return sukses(res, { lengkap: !!lengkap }, 'Rubrik disimpan.');
}));

// ---------- Tutup Mid ----------
operasionalRouter.get('/penutupan', asyncHandler((req, res) => {
  return sukses(res, all(
    `SELECT p.*, k.nama AS nama_kelompok FROM penutupan_kelompok p JOIN kelompok k ON k.id = p.kelompok_id
      WHERE p.periode_id = ? ORDER BY k.kode`, [req.query.periode_id || '']
  ));
}));

operasionalRouter.post('/penutupan/tutup', peran('muhaffidh', 'admin', 'super_admin'), asyncHandler((req, res) => {
  const { kelompok_id, periode_id } = body(req);
  if (!kelompok_id || !periode_id) return gagal(res, 400, 'kelompok_id dan periode_id wajib diisi.');
  if (!midTerbuka(periode_id)) return gagal(res, 409, 'Mid belum dibuka. Penutupan kelompok belum dapat dicatat.');
  run(`INSERT INTO penutupan_kelompok (kelompok_id, periode_id, ditutup_oleh, ditutup_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(kelompok_id, periode_id) DO UPDATE SET ditutup_oleh=excluded.ditutup_oleh, ditutup_at=excluded.ditutup_at,
         dibuka_oleh=NULL, dibuka_at=NULL, alasan=NULL`, [kelompok_id, periode_id, req.user.nama, now()]);
  log({ tabel: 'penutupan_kelompok', ref_id: `${kelompok_id}/${periode_id}`, aksi: 'tutup', oleh: req.user.username });
  return sukses(res, null, 'Kelompok ditutup; setoran dan rubrik terkunci.');
}));

operasionalRouter.post('/penutupan/buka', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const { kelompok_id, periode_id, alasan } = body(req);
  if (!alasan?.trim()) return gagal(res, 400, 'Buka penutupan wajib beralasan.');
  if (!midTerbuka(periode_id)) return gagal(res, 409, 'Mid belum dibuka. Penutupan kelompok belum dapat diubah.');
  run('UPDATE penutupan_kelompok SET dibuka_oleh=?, dibuka_at=?, alasan=? WHERE kelompok_id=? AND periode_id=?',
    [req.user.nama, now(), alasan, kelompok_id, periode_id]);
  log({ tabel: 'penutupan_kelompok', ref_id: `${kelompok_id}/${periode_id}`, aksi: 'buka', alasan, oleh: req.user.username });
  return sukses(res, null, 'Penutupan dibuka.');
}));

// ---------- Rekap BMTK ----------
function targetZiyadah(program) {
  const nilai = String(program || '').toLowerCase();
  if (nilai === 'mak' || nilai.includes('takhassus') || nilai.includes('takhasus')) return 5;
  return 2;
}

function tambahHari(tanggal, jumlah) {
  const d = new Date(`${String(tanggal).slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(d.getTime())) return String(tanggal).slice(0, 10);
  d.setUTCDate(d.getUTCDate() + jumlah);
  return d.toISOString().slice(0, 10);
}

/**
 * Validasi rentang rekap.
 * - mingguan: wajib Sabtu sampai Kamis, tepat 6 hari.
 * - bebas: maksimal 366 hari (selisih <= 365).
 */
function validasiRentangRekap(mode, dari, sampai) {
  if (!dari || !sampai) return 'Parameter dari dan sampai wajib diisi.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dari) || !/^\d{4}-\d{2}-\d{2}$/.test(sampai)) return 'Tanggal tidak valid.';
  if (dari > sampai) return 'Tanggal dari tidak boleh melebihi sampai.';
  const jarak = Math.round((Date.parse(`${sampai}T00:00:00Z`) - Date.parse(`${dari}T00:00:00Z`)) / 86_400_000);
  if (!Number.isFinite(jarak) || jarak < 0) return 'Tanggal tidak valid.';
  if (mode === 'mingguan') {
    const hariDari = new Date(`${dari}T00:00:00Z`).getUTCDay();
    const hariSampai = new Date(`${sampai}T00:00:00Z`).getUTCDay();
    if (hariDari !== 6 || hariSampai !== 4 || jarak !== 5) {
      return 'Mode mingguan wajib memakai pekan Sabtu sampai Kamis.';
    }
  } else if (jarak > 365) {
    return 'Rentang bebas maksimal 366 hari.';
  }
  return null;
}

function ambilSantriRekap(dari, sampai) {
  // Agregasi setoran dilakukan sekali untuk seluruh rentang tanggal, lalu
  // digabung ke data santri. Versi lama menjalankan agregasi per santri
  // (775+ kali lookup) sehingga makin banyak data makin lambat.
  return all([
    "SELECT s.nis, s.nama, s.kelas, s.program,",
    "       k.id AS kelompok_id, k.nama AS kelompok, k.jenis AS jenis_kelompok, k.program AS program_kelompok,",
    "       k.muhaffidh_id, o.nama AS muhaffidh,",
    "       COALESCE(a.total_ziyadah, 0) AS total_ziyadah,",
    "       COALESCE(a.hari_setor, 0) AS hari_setor,",
    "       COALESCE(a.hadir_h, 0) AS hadir_h,",
    "       COALESCE(a.hadir_a, 0) AS hadir_a,",
    "       COALESCE(a.hadir_i, 0) AS hadir_i,",
    "       COALESCE(a.hadir_s, 0) AS hadir_s,",
    "       COALESCE(a.sesi_tanpa_ziyadah, 0) AS sesi_tanpa_ziyadah",
    "  FROM santri s",
    "  LEFT JOIN kelompok k ON k.id = s.kelompok_id",
    "  LEFT JOIN orang o ON o.id = k.muhaffidh_id",
    "  LEFT JOIN (",
    "    SELECT sh.nis,",
    "           COALESCE(SUM(sh.ziyadah), 0) AS total_ziyadah,",
    "           COUNT(DISTINCT sh.tanggal) AS hari_setor,",
    "           COALESCE(SUM(CASE WHEN sh.absen_pagi=1 AND sh.hadir_pagi='H' THEN 1 ELSE 0 END),0)",
    "             + COALESCE(SUM(CASE WHEN sh.absen_sore=1 AND sh.hadir_sore='H' THEN 1 ELSE 0 END),0)",
    "             + COALESCE(SUM(CASE WHEN sh.absen_malam=1 AND sh.hadir_malam='H' THEN 1 ELSE 0 END),0) AS hadir_h,",
    "           COALESCE(SUM(CASE WHEN sh.absen_pagi=1 AND sh.hadir_pagi='A' THEN 1 ELSE 0 END),0)",
    "             + COALESCE(SUM(CASE WHEN sh.absen_sore=1 AND sh.hadir_sore='A' THEN 1 ELSE 0 END),0)",
    "             + COALESCE(SUM(CASE WHEN sh.absen_malam=1 AND sh.hadir_malam='A' THEN 1 ELSE 0 END),0) AS hadir_a,",
    "           COALESCE(SUM(CASE WHEN sh.absen_pagi=1 AND sh.hadir_pagi='I' THEN 1 ELSE 0 END),0)",
    "             + COALESCE(SUM(CASE WHEN sh.absen_sore=1 AND sh.hadir_sore='I' THEN 1 ELSE 0 END),0)",
    "             + COALESCE(SUM(CASE WHEN sh.absen_malam=1 AND sh.hadir_malam='I' THEN 1 ELSE 0 END),0) AS hadir_i,",
    "           COALESCE(SUM(CASE WHEN sh.absen_pagi=1 AND sh.hadir_pagi='S' THEN 1 ELSE 0 END),0)",
    "             + COALESCE(SUM(CASE WHEN sh.absen_sore=1 AND sh.hadir_sore='S' THEN 1 ELSE 0 END),0)",
    "             + COALESCE(SUM(CASE WHEN sh.absen_malam=1 AND sh.hadir_malam='S' THEN 1 ELSE 0 END),0) AS hadir_s,",
    "           COALESCE(SUM(CASE WHEN sh.absen_pagi=1 AND COALESCE(sh.ziyadah_pagi,0)=0 THEN 1 ELSE 0 END),0)",
    "             + COALESCE(SUM(CASE WHEN sh.absen_sore=1 AND COALESCE(sh.ziyadah_sore,0)=0 THEN 1 ELSE 0 END),0)",
    "             + COALESCE(SUM(CASE WHEN sh.absen_malam=1 AND COALESCE(sh.ziyadah_malam,0)=0 THEN 1 ELSE 0 END),0) AS sesi_tanpa_ziyadah",
    "      FROM setoran_harian sh",
    "     WHERE sh.tanggal BETWEEN ? AND ?",
    "     GROUP BY sh.nis",
    "  ) a ON a.nis = s.nis",
    " WHERE s.status = 'Aktif' AND s.terhapus = 0",
    " ORDER BY s.kelas, s.nama"
  ].join('\n'), [dari, sampai]);
}

function susunRekap(mode, rows) {
  const banding = new Intl.Collator('id', { numeric: true, sensitivity: 'base' });
  const mingguan = mode === 'mingguan';
  const santri = rows.map((row) => {
    const dinilai = !kelompokKhotimin({ program: row.program_kelompok, jenis: row.jenis_kelompok });
    const total = Number(row.total_ziyadah || 0);
    const totalSesi = Number(row.hadir_h || 0) + Number(row.hadir_a || 0)
      + Number(row.hadir_i || 0) + Number(row.hadir_s || 0);
    const target = mingguan ? targetZiyadah(row.program) : null;
    const tercapai = mingguan ? (dinilai ? total >= target : null) : null;
    const kurang = mingguan && dinilai ? Math.max(0, target - total) : 0;
    const status = !mingguan
      ? 'Informasi'
      : !dinilai ? 'Dikecualikan' : tercapai ? 'Tercapai' : 'Tidak tercapai';
    return {
      ...row,
      dinilai,
      total_ziyadah: total,
      target_ziyadah: target,
      tercapai,
      kurang,
      status,
      sesi_tanpa_ziyadah: Number(row.sesi_tanpa_ziyadah || 0),
      total_sesi: totalSesi,
    };
  });
  santri.sort((a, b) => banding.compare(String(a.kelas || ''), String(b.kelas || ''))
    || banding.compare(String(a.nama || ''), String(b.nama || '')));

  const tidakTercapai = mingguan ? santri.filter((row) => row.dinilai && row.tercapai === false) : [];

  // Muhaffidh dengan tiga anggota atau lebih yang belum mencapai ketentuan BMTK,
  // dihitung per kelompok (muhaffidh x kelompok).
  const petaMuhaffidh = new Map();
  if (mingguan) {
    for (const row of tidakTercapai) {
      if (!row.muhaffidh_id && !row.muhaffidh) continue;
      const kunci = `${row.muhaffidh_id || row.muhaffidh}::${row.kelompok_id || row.kelompok || ''}`;
      let data = petaMuhaffidh.get(kunci);
      if (!data) {
        data = {
          muhaffidh_id: row.muhaffidh_id || null,
          muhaffidh: row.muhaffidh,
          kelompok_id: row.kelompok_id || null,
          kelompok: row.kelompok || null,
          anggota: [],
        };
        petaMuhaffidh.set(kunci, data);
      }
      data.anggota.push({
        nis: row.nis,
        nama: row.nama,
        kelas: row.kelas,
        kelompok: row.kelompok || null,
        ziyadah: row.total_ziyadah,
        target: row.target_ziyadah,
        kurang: row.kurang,
      });
    }
  }
  const muhaffidhTidakMemenuhi = [...petaMuhaffidh.values()]
    .filter((item) => item.anggota.length >= 3)
    .map((item) => ({
      ...item,
      jumlah_anggota: item.anggota.length,
      anggota: item.anggota.sort((a, b) => banding.compare(String(a.kelas || ''), String(b.kelas || ''))
        || banding.compare(String(a.nama || ''), String(b.nama || ''))),
    }))
    .sort((a, b) => banding.compare(String(a.muhaffidh || ''), String(b.muhaffidh || ''))
      || banding.compare(String(a.kelompok || ''), String(b.kelompok || '')));

  const alpa = santri
    .filter((row) => Number(row.hadir_a || 0) > 0)
    .map((row) => ({
      nis: row.nis, nama: row.nama, kelas: row.kelas, program: row.program,
      muhaffidh: row.muhaffidh || null, kelompok: row.kelompok || null,
      jumlah_alpa: Number(row.hadir_a || 0), total_sesi: row.total_sesi,
    }))
    .sort((a, b) => banding.compare(String(a.kelas || ''), String(b.kelas || ''))
      || banding.compare(String(a.nama || ''), String(b.nama || '')));

  const jumlah = (field) => santri.reduce((total, row) => total + Number(row[field] || 0), 0);
  const dinilai = santri.filter((row) => row.dinilai);
  return {
    ringkasan: {
      total_santri: santri.length,
      dinilai: mingguan ? dinilai.length : 0,
      tercapai: mingguan ? dinilai.filter((row) => row.tercapai).length : 0,
      tidak_tercapai: tidakTercapai.length,
      muhaffidh_bermasalah: muhaffidhTidakMemenuhi.length,
      total_ziyadah: jumlah('total_ziyadah'),
      total_hadir: jumlah('hadir_h'),
      total_alpa: jumlah('hadir_a'),
      total_izin: jumlah('hadir_i'),
      total_sakit: jumlah('hadir_s'),
      total_sesi: jumlah('total_sesi'),
      santri_alpa: alpa.length,
    },
    santri,
    muhaffidh_tidak_memenuhi: muhaffidhTidakMemenuhi,
  };
}

operasionalRouter.get('/rekap-bmtk', asyncHandler((req, res) => {
  const mode = req.query.mode === 'bebas' ? 'bebas' : 'mingguan';
  const { dari, sampai } = req.query;
  const galat = validasiRentangRekap(mode, dari, sampai);
  if (galat) return gagal(res, 400, galat);
  const rows = ambilSantriRekap(dari, sampai);
  return sukses(res, { mode, dari, sampai, ...susunRekap(mode, rows) });
}));

operasionalRouter.get('/rekap-bmtk/alpa-detail', asyncHandler((req, res) => {
  const { dari, sampai } = req.query;
  const galat = validasiRentangRekap('bebas', dari, sampai);
  if (galat) return gagal(res, 400, galat);

  const rows = all([
    "SELECT sh.nis, s.nama, s.kelas, s.program,",
    "       k.id AS kelompok_id, k.nama AS kelompok, k.muhaffidh_id, o.nama AS muhaffidh,",
    "       sh.tanggal, sh.created_at,",
    "       sh.absen_pagi, sh.hadir_pagi, sh.absen_sore, sh.hadir_sore, sh.absen_malam, sh.hadir_malam",
    "  FROM setoran_harian sh",
    "  JOIN santri s ON s.nis = sh.nis",
    "  LEFT JOIN kelompok k ON k.id = sh.kelompok_id",
    "  LEFT JOIN orang o ON o.id = k.muhaffidh_id",
    " WHERE sh.tanggal BETWEEN ? AND ? AND s.status = 'Aktif' AND s.terhapus = 0",
    " ORDER BY s.kelas, s.nama, sh.tanggal"
  ].join('\n'), [dari, sampai]);

  const katalog = new Map(getSesiConfig().katalog.map((item) => [item.id, item.nama]));
  const urutSesi = { pagi: 0, sore: 1, malam: 2 };
  const kejadian = [];
  for (const row of rows) {
    for (const sesi of ['pagi', 'sore', 'malam']) {
      if (Number(row[`absen_${sesi}`]) !== 1) continue;
      if (String(row[`hadir_${sesi}`] || '').toUpperCase() !== 'A') continue;
      const tanggal = String(row.tanggal || '').slice(0, 10);
      const hari = NAMA_HARI[new Date(`${tanggal}T00:00:00Z`).getUTCDay()] || '';
      kejadian.push({
        nis: row.nis,
        nama: row.nama,
        kelas: row.kelas,
        program: row.program,
        muhaffidh: row.muhaffidh || null,
        kelompok: row.kelompok || null,
        tanggal,
        hari,
        sesi,
        sesi_nama: katalog.get(sesi) || (sesi.charAt(0).toUpperCase() + sesi.slice(1)),
        waktu_input: row.created_at || '',
      });
    }
  }
  const banding = new Intl.Collator('id', { numeric: true, sensitivity: 'base' });
  kejadian.sort((a, b) => banding.compare(String(a.kelas || ''), String(b.kelas || ''))
    || banding.compare(String(a.nama || ''), String(b.nama || ''))
    || String(a.tanggal).localeCompare(String(b.tanggal))
    || (urutSesi[a.sesi] ?? 9) - (urutSesi[b.sesi] ?? 9));

  return sukses(res, { dari, sampai, kejadian });
}));


// ---------- Pantau ----------
function labelSesiNotif(sesi) {
  return { pagi: 'Pagi', sore: 'Sore', malam: 'Malam' }[sesi] || sesi;
}

function labelTanggalNotif(tanggal) {
  const [tahun, bulan, hari] = String(tanggal || '').split('-').map(Number);
  const namaBulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  if (!tahun || !bulan || !hari) return String(tanggal || '');
  return `${hari} ${namaBulan[bulan - 1] || bulan} ${tahun}`;
}

/** Data Pantau Input: kelengkapan per kelompok dan daftar sesi yang belum diisi. */
function dataPantauInput(tanggalMentah, sesiMentah) {
  const tanggal = String(tanggalMentah || hariIniJakarta()).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return { error: 'Format tanggal tidak valid.' };
  const jadwal = jadwalRolling(tanggal);
  const sesiDiminta = String(sesiMentah || '').trim();
  if (sesiDiminta && !['pagi', 'sore', 'malam'].includes(sesiDiminta))
    return { error: 'Sesi tidak valid (pagi/sore/malam).' };
  if (sesiDiminta && !jadwal.sesi.includes(sesiDiminta))
    return { error: `Sesi ${sesiDiminta} tidak aktif pada tanggal ${tanggal}.` };
  const sesiAktif = jadwal.sesi;
  const petaTerisi = new Map();
  if (sesiAktif.length) {
    const kolom = sesiAktif.map((s) => `COALESCE(SUM(sh.absen_${s} = 1), 0) AS ${s}`).join(', ');
    const baris = all(`SELECT sh.kelompok_id, ${kolom} FROM setoran_harian sh WHERE sh.tanggal = ? GROUP BY sh.kelompok_id`, [tanggal]);
    for (const row of baris) petaTerisi.set(row.kelompok_id, row);
  }
  const daftar = all(
    `SELECT k.id, k.kode, k.nama, k.muhaffidh_id, o.nama AS nama_muhaffidh,
            (SELECT COUNT(*) FROM santri s WHERE s.kelompok_id = k.id AND s.status='Aktif' AND s.terhapus=0) AS jumlah
       FROM kelompok k LEFT JOIN orang o ON o.id = k.muhaffidh_id WHERE k.aktif = 1 AND k.terhapus = 0 ORDER BY k.kode`
  );
  const syaratSesi = sesiDiminta ? [sesiDiminta] : sesiAktif;
  const hasil = daftar.map((k) => {
    const jumlah = Number(k.jumlah) || 0;
    const terisiMentah = petaTerisi.get(k.id) || {};
    const hitung = Object.fromEntries(sesiAktif.map((s) => [s, Number(terisiMentah[s]) || 0]));
    const sesiBelum = jumlah ? syaratSesi.filter((s) => (hitung[s] || 0) < jumlah) : [];
    const minTerisi = sesiDiminta
      ? (hitung[sesiDiminta] || 0)
      : (syaratSesi.length ? Math.min(...syaratSesi.map((s) => hitung[s] || 0)) : jumlah);
    const belum = Math.max(0, jumlah - minTerisi);
    return { ...k, jumlah, terisi: Math.max(0, jumlah - belum), belum, sesi_belum: sesiBelum };
  });
  return {
    tanggal,
    sesi: sesiDiminta || null,
    kalender: { efektif: jadwal.efektif, sesi: jadwal.sesi, keterangan: jadwal.keterangan },
    kelompok: hasil.filter((k) => k.belum > 0),
    lengkap: hasil.filter((k) => k.belum === 0),
  };
}

function pesanHasilPengingat(hasil) {
  if (!hasil.total_target) return 'Tidak ada penerima pengingat.';
  if (!hasil.total_perangkat) {
    return `Pengingat tersimpan di kotak notifikasi ${hasil.total_target} penerima. Belum ada perangkat dengan notifikasi HP aktif.`;
  }
  if (!hasil.total_terkirim) {
    return `Pengingat tersimpan di kotak notifikasi ${hasil.total_target} penerima. Push ke ${hasil.total_perangkat} perangkat belum berhasil.`;
  }
  return `Pengingat dikirim ke ${hasil.total_target} penerima (${hasil.total_terkirim} push ke ${hasil.total_perangkat} perangkat).`;
}

/** Kirim pengingat setoran untuk satu kelompok (dipecah per penerima alihan aktif). */
async function kirimPengingatKelompok(tanggalMentah, sesiMentah, kelompokId, req) {
  const data = dataPantauInput(tanggalMentah, sesiMentah);
  if (data.error) return { error: data.error, status: 400 };
  const row = data.kelompok.find((k) => String(k.id) === String(kelompokId));
  if (!row) {
    const ada = data.lengkap.find((k) => String(k.id) === String(kelompokId));
    return {
      error: ada ? 'Kelompok ini sudah lengkap; tidak perlu diingatkan.' : 'Kelompok tidak ditemukan atau tidak aktif.',
      status: ada ? 400 : 404,
    };
  }
  if (!row.sesi_belum.length) return { error: 'Tidak ada sesi yang belum diisi untuk kelompok ini.', status: 400 };

  // Penerima: muhaffidh kelompok, atau penerima alihan aktif untuk sesi tersebut.
  const petaTarget = new Map();
  for (const sesi of row.sesi_belum) {
    const alihan = alihanAktif(row.id, data.tanggal, sesi);
    const penerimaId = alihan?.penerima_id || row.muhaffidh_id;
    if (!penerimaId) continue;
    if (!petaTarget.has(penerimaId)) {
      petaTarget.set(penerimaId, {
        orang_id: penerimaId,
        nama: alihan?.nama_penerima || row.nama_muhaffidh || penerimaId,
        sesi: [],
        via_alihan: Boolean(alihan),
      });
    }
    petaTarget.get(penerimaId).sesi.push(sesi);
  }
  if (!petaTarget.size) {
    return { error: 'Kelompok ini belum memiliki muhaffidh penerima pengingat.', status: 400 };
  }

  const namaKelompok = row.nama || row.kode || row.id;
  const tanggalTeks = labelTanggalNotif(data.tanggal);
  const hasilTarget = [];
  for (const target of petaTarget.values()) {
    const labelSesi = target.sesi.map(labelSesiNotif).join(' dan ');
    const judul = 'Pengingat Setoran — Halaqah';
    const pesan = `Sesi ${labelSesi} tanggal ${tanggalTeks} untuk ${namaKelompok} belum diisi. Santri belum: ${row.belum} orang. Mohon segera mengisi setoran di Halaqah.`;
    const tautan = `/app/setoran?tanggal=${encodeURIComponent(data.tanggal)}&kelompok=${encodeURIComponent(row.id)}&sesi=${encodeURIComponent(target.sesi[0])}`;
    const kirim = await kirimNotifikasiKeOrang({ orang_id: target.orang_id, jenis: 'pengingat_setoran', judul, pesan, tautan });
    hasilTarget.push({
      orang_id: target.orang_id, nama: target.nama, sesi: target.sesi,
      via_alihan: target.via_alihan, perangkat: kirim.perangkat,
      terkirim: kirim.terkirim, gagal: kirim.gagal,
    });
  }
  const hasil = {
    kelompok_id: row.id,
    kelompok_nama: namaKelompok,
    tanggal: data.tanggal,
    sesi: row.sesi_belum,
    target: hasilTarget,
    total_target: hasilTarget.length,
    total_perangkat: hasilTarget.reduce((n, t) => n + t.perangkat, 0),
    total_terkirim: hasilTarget.reduce((n, t) => n + t.terkirim, 0),
    total_gagal: hasilTarget.reduce((n, t) => n + t.gagal, 0),
  };
  log({
    tabel: 'pengingat_setoran', ref_id: row.id, aksi: 'ingatkan',
    detail: { tanggal: data.tanggal, sesi: row.sesi_belum, target: hasilTarget.map((t) => ({ orang_id: t.orang_id, sesi: t.sesi, terkirim: t.terkirim })) },
    oleh: req.user.username,
  });
  return hasil;
}

// ringkasan khusus Beranda untuk peran muhaffidh dan mursyid.
operasionalRouter.get('/ringkasan-pribadi', asyncHandler((req, res) => {
  const ta = tahunDipakai();
  const hasil = {};
  if (req.user.peran.includes('muhaffidh')) {
    const kelompok = ta
      ? all('SELECT id FROM kelompok WHERE muhaffidh_id = ? AND tahun_id = ? AND aktif = 1 AND terhapus = 0', [req.user.orang_id, ta.id])
      : [];
    const ids = kelompok.map((k) => k.id);
    const anggota = ids.length
      ? Number(get(`SELECT COUNT(*) AS n FROM santri WHERE kelompok_id IN (${ids.map(() => '?').join(',')}) AND status = 'Aktif' AND terhapus = 0`, ids)?.n) || 0
      : 0;
    hasil.muhaffidh = { anggota, kelompok: ids.length };
  }
  if (req.user.peran.includes('mursyid')) {
    const kelompok = ta
      ? Number(get(`SELECT COUNT(*) AS n FROM kelompok k
          WHERE k.mursyid_id = ? AND k.tahun_id = ? AND k.aktif = 1 AND k.terhapus = 0
            AND (k.jenis IS NULL OR k.jenis <> 'Khotimin')`, [req.user.orang_id, ta.id])?.n) || 0
      : 0;
    const santri = ta
      ? Number(get(`SELECT COUNT(DISTINCT s.nis) AS n FROM santri s
          JOIN kelompok k ON k.id = s.kelompok_id
          WHERE k.tahun_id = ? AND k.aktif = 1 AND k.terhapus = 0
            AND (k.jenis IS NULL OR k.jenis <> 'Khotimin')
            AND s.terhapus = 0 AND s.status = 'Aktif'
            AND COALESCE(s.mursyid_id, k.mursyid_id) = ?`, [ta.id, req.user.orang_id])?.n) || 0
      : 0;
    hasil.mursyid = { kelompok, santri };
  }
  return sukses(res, hasil);
}));

operasionalRouter.get('/pantau/input', asyncHandler((req, res) => {
  const data = dataPantauInput(req.query.tanggal, req.query.sesi);
  if (data.error) return gagal(res, 400, data.error);
  return sukses(res, data);
}));

operasionalRouter.post('/pantau/ingatkan', butuhMenu('pantau'), asyncHandler(async (req, res) => {
  const b = body(req);
  const tanggal = String(b.tanggal || '').trim();
  const kelompokId = String(b.kelompok_id || '').trim();
  if (!tanggal || !kelompokId) return gagal(res, 400, 'Tanggal dan kelompok wajib diisi.');
  const hasil = await kirimPengingatKelompok(tanggal, b.sesi || '', kelompokId, req);
  if (hasil.error) return gagal(res, hasil.status || 400, hasil.error);
  return sukses(res, hasil, pesanHasilPengingat(hasil));
}));

operasionalRouter.post('/pantau/ingatkan-semua', butuhMenu('pantau'), asyncHandler(async (req, res) => {
  const b = body(req);
  const data = dataPantauInput(b.tanggal, b.sesi || '');
  if (data.error) return gagal(res, 400, data.error);
  if (!data.kelompok.length) return gagal(res, 400, 'Semua kelompok sudah lengkap; tidak ada yang perlu diingatkan.');
  const target = [];
  for (const row of data.kelompok) {
    const hasil = await kirimPengingatKelompok(data.tanggal, data.sesi || '', row.id, req);
    if (!hasil.error) target.push({ kelompok_id: row.id, kelompok_nama: hasil.kelompok_nama, total_target: hasil.total_target, total_perangkat: hasil.total_perangkat, total_terkirim: hasil.total_terkirim, total_gagal: hasil.total_gagal });
  }
  const hasil = {
    tanggal: data.tanggal,
    sesi: data.sesi,
    kelompok: data.kelompok.length,
    target,
    total_target: target.reduce((n, t) => n + t.total_target, 0),
    total_perangkat: target.reduce((n, t) => n + t.total_perangkat, 0),
    total_terkirim: target.reduce((n, t) => n + t.total_terkirim, 0),
    total_gagal: target.reduce((n, t) => n + t.total_gagal, 0),
  };
  log({ tabel: 'pengingat_setoran', aksi: 'ingatkan_semua', detail: { tanggal: data.tanggal, sesi: data.sesi, kelompok: data.kelompok.length, target: hasil.total_target }, oleh: req.user.username });
  return sukses(res, hasil, `Pengingat semua kelompok: ${pesanHasilPengingat(hasil)}`);
}));

