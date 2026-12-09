import { Router } from '../lib/router.js';
import { all, get, run, now, transaksi, log, getPengaturan } from '../db/index.js';
import { kualitasRoling } from '../lib/grading.js';
import { midTerbuka, midTerbukaUntukTanggal, midUntukTanggal, periodeTerkunci, periodeUntukTanggal } from './periode.js';
import { galatTanggalTahunAjaran } from '../lib/tahun.js';
import { sukses, gagal, asyncHandler, body } from '../lib/http.js';
import { peran } from '../middleware/auth.js';
import { kelompokKhotimin } from '../lib/data-induk.js';
import { getSesiConfig, sesiUntukTanggal } from '../lib/sesi.js';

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

/** Persetujuan admin untuk mengedit setoran pada tanggal + kelompok tertentu. */
function persetujuanEditAktif(tanggal, kelompokId) {
  if (!tanggal || !kelompokId) return null;
  return get(`SELECT * FROM permintaan_edit_setoran
              WHERE tanggal=? AND kelompok_id=? AND status='disetujui'
              ORDER BY id DESC LIMIT 1`, [tanggal, kelompokId]) || null;
}

function bebasBatasHarian(user) {
  return user.peran.some((p) => PERAN_BEBAS_SETORAN.includes(p));
}

/** Muhaffidh murni hanya boleh mengisi setoran hari ini, kecuali sudah disetujui admin. */
function pesanBatasHarian(tanggal, kelompokId, user) {
  if (bebasBatasHarian(user)) return null;
  if (tanggal === hariIniJakarta()) return null;
  if (persetujuanEditAktif(tanggal, kelompokId)) return null;
  return `Muhaffidh hanya dapat mengisi setoran untuk hari ini (${hariIniJakarta()}). Untuk tanggal ${tanggal}, tekan “Ajukan edit” lalu tunggu persetujuan admin.`;
}

/** Catat kapan persetujuan edit dipakai untuk audit. */
function tandaiIzinDipakai(tanggal, kelompokId, user) {
  if (bebasBatasHarian(user) || tanggal === hariIniJakarta()) return;
  const izin = persetujuanEditAktif(tanggal, kelompokId);
  if (izin && !izin.digunakan_at)
    run('UPDATE permintaan_edit_setoran SET digunakan_at=? WHERE id=?', [now(), izin.id]);
}

/** Admin bebas; pengguna lain boleh mengedit tanggal lama selama Mid-nya masih aktif atau sudah disetujui admin. */
function bolehEditTanggalLama(tanggal, user, kelompokId = null) {
  if (user.peran.some((p) => ['admin', 'super_admin'].includes(p))) return true;
  if (kelompokId && persetujuanEditAktif(tanggal, kelompokId)) return true;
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
operasionalRouter.get('/setoran', asyncHandler((req, res) => {
  const { tanggal, kelompok } = req.query;
  if (!tanggal) return gagal(res, 400, 'Tanggal wajib diisi.');
  const santri = (all(
    `SELECT s.nis, s.nama, s.kelas, s.kelompok_id, s.posisi_kini_k,
            k.jenis AS jenis_kelompok, k.program AS program_kelompok,
            (SELECT r.posisi_sampai FROM roling r WHERE r.nis = s.nis AND (r.hasil IS NULL OR r.hasil <> 'Tidak Lulus') ORDER BY r.tanggal DESC, r.id DESC LIMIT 1) AS roling_posisi,
            (SELECT r.tanggal FROM roling r WHERE r.nis = s.nis AND (r.hasil IS NULL OR r.hasil <> 'Tidak Lulus') ORDER BY r.tanggal DESC, r.id DESC LIMIT 1) AS roling_tanggal,
            sh.hadir_pagi, sh.hadir_sore, sh.hadir_malam, sh.ziyadah, sh.ziyadah_pagi, sh.ziyadah_sore, sh.ziyadah_malam,
            sh.murajaah, sh.murajaah_pagi, sh.murajaah_sore, sh.murajaah_malam, sh.absen_pagi, sh.absen_sore, sh.absen_malam,
            sh.dicatat_oleh, sh.updated_at
       FROM santri s
       LEFT JOIN kelompok k ON k.id = s.kelompok_id
       LEFT JOIN setoran_harian sh ON sh.nis = s.nis AND sh.tanggal = ?
      WHERE s.status = 'Aktif' AND s.terhapus = 0 ${kelompok ? 'AND s.kelompok_id = ?' : ''}
      ORDER BY s.nis`,
    kelompok ? [tanggal, kelompok] : [tanggal]
  )).map((s) => ({
    ...s, hadir_pagi: s.hadir_pagi || 'H', hadir_sore: s.hadir_sore || 'H', hadir_malam: s.hadir_malam || 'H',
    ziyadah: s.ziyadah || 0, ziyadah_pagi: s.ziyadah_pagi || 0, ziyadah_sore: s.ziyadah_sore || 0, ziyadah_malam: s.ziyadah_malam || 0,
    murajaah: s.murajaah || '', murajaah_pagi: s.murajaah_pagi || '', murajaah_sore: s.murajaah_sore || '', murajaah_malam: s.murajaah_malam || '',
    absen_pagi: s.absen_pagi || 0, absen_sore: s.absen_sore || 0, absen_malam: s.absen_malam || 0,
    terisi: !!s.updated_at,
  }));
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
  return sukses(res, { tanggal, kelompok: kelompok || null, kalender, config, santri });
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
  if (req.user.peran.includes('muhaffidh') && !get('SELECT id FROM kelompok WHERE id=? AND muhaffidh_id=?', [kelompok_id, req.user.orang_id]))
    return gagal(res, 403, 'Muhaffidh hanya dapat menyimpan setoran kelompoknya sendiri.');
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
    if (!get("SELECT nis FROM santri WHERE nis=? AND kelompok_id=? AND status='Aktif'", [e.nis, kelompok_id]))
      return gagal(res, 400, `Santri ${e.nis} tidak aktif di kelompok yang dipilih.`);
    if (!HADIR.includes(e.hadir_pagi ?? 'H') || !HADIR.includes(e.hadir_sore ?? 'H'))
      return gagal(res, 400, `Kode kehadiran tidak valid untuk NIS ${e.nis}.`)
    const zi = khotimin ? 0 : Number(e.ziyadah || 0);
    if (!khotimin && zi > 0 && e.hadir_pagi !== 'H')
      return gagal(res, 400, `Ziyadah hanya boleh bila hadir pagi H (NIS ${e.nis}).`);
    if (!khotimin && zi < 0) return gagal(res, 400, `Ziyadah tidak boleh negatif (NIS ${e.nis}).`);
    const mur = String(e.murajaah || '').trim();
    if (mur && !/^\d{1,2}\.\d{2}\s*-\s*\d{1,2}\.\d{2}$/.test(mur))
      return gagal(res, 400, `Format murajaah tidak valid untuk NIS ${e.nis}. Gunakan format Juz.Hal - Juz.Hal, contoh 1.01 - 1.05.`);
  }
  const atasNama = req.user.peran.includes('muhaffidh') ? req.user.nama : (b.dicatat_oleh || req.user.nama);
  const periodeId = midTerbukaUntukTanggal(tanggal)?.id || null;
  transaksi(() => {
    for (const e of entries) {
      run(`INSERT INTO setoran_harian (tanggal, periode_id, nis, kelompok_id, hadir_pagi, hadir_sore, ziyadah, murajaah, dicatat_oleh, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(tanggal, nis) DO UPDATE SET periode_id=excluded.periode_id, hadir_pagi=excluded.hadir_pagi, hadir_sore=excluded.hadir_sore,
             ziyadah=excluded.ziyadah, murajaah=excluded.murajaah, dicatat_oleh=excluded.dicatat_oleh, updated_at=excluded.updated_at`,
        [tanggal, periodeId, e.nis, kelompok_id, e.hadir_pagi || 'H', e.hadir_sore || 'H', khotimin ? 0 : Number(e.ziyadah || 0),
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
  if (!get("SELECT nis FROM santri WHERE nis=? AND kelompok_id=? AND status='Aktif'", [nis, kelompok_id]))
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
  if (req.user.peran.includes('muhaffidh') && !get('SELECT id FROM kelompok WHERE id=? AND muhaffidh_id=?', [kelompok_id, req.user.orang_id]))
    return gagal(res, 403, 'Muhaffidh hanya dapat menyimpan setoran kelompoknya sendiri.');
  const batasHarian = pesanBatasHarian(tanggal, kelompok_id, req.user);
  if (batasHarian) return gagal(res, 403, batasHarian);
  const kodeHadir = ['H','A','I','S'].includes(hadir) ? hadir : 'H';
  const khotimin = kelompokKhotimin(get('SELECT jenis, program FROM kelompok WHERE id=?', [kelompok_id]));
  const zi = khotimin ? 0 : Math.max(0, Number(ziyadah || 0));
  if (!khotimin && zi > 0 && kodeHadir !== 'H') return gagal(res, 400, `Ziyadah hanya boleh bila hadir ${sesi} H.`);
  const mur = String(murajaah || '').trim();
  if (mur && !/^\d{1,2}\.\d{2}\s*-\s*\d{1,2}\.\d{2}$/.test(mur))
    return gagal(res, 400, "Format murajaah harus seperti 1.01 - 1.05 (juz.halaman - juz.halaman).");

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
  if (get("SELECT id FROM alihan_kelompok WHERE kelompok_id=? AND status='Aktif' AND mulai<=? AND selesai>=?", [kelompok_id, tanggal, tanggal]))
    return gagal(res, 409, 'Kelompok sedang dialihkan pada tanggal tersebut.');
  if (req.user.peran.includes('muhaffidh') && !get('SELECT id FROM kelompok WHERE id=? AND muhaffidh_id=?', [kelompok_id, req.user.orang_id]))
    return gagal(res, 403, 'Muhaffidh hanya dapat menyimpan setoran kelompoknya sendiri.');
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

  const roster = all("SELECT nis FROM santri WHERE kelompok_id=? AND status='Aktif' AND terhapus=0 ORDER BY nis", [kelompok_id]);
  const nisEntri = entries.map((entry) => String(entry.nis));
  if (new Set(nisEntri).size !== nisEntri.length || roster.length !== nisEntri.length || roster.some((student) => !nisEntri.includes(student.nis)))
    return gagal(res, 400, 'Daftar harus memuat setiap santri aktif kelompok tepat satu kali. Muat ulang data sebelum menyimpan.');
  for (const entry of entries) {
    for (const sesi of sesiAktif) {
      const hadir = entry[`hadir_${sesi}`];
      if (!HADIR.includes(hadir)) return gagal(res, 400, `Pilih kehadiran sesi ${sesi} untuk NIS ${entry.nis}.`);
      const zi = khotimin ? 0 : Number(entry[`ziyadah_${sesi}`] ?? 0);
      if (!khotimin && (!Number.isFinite(zi) || zi < 0)) return gagal(res, 400, `Ziyadah sesi ${sesi} harus berupa angka nol atau lebih untuk NIS ${entry.nis}.`);
      if (!khotimin && zi > 0 && hadir !== 'H') return gagal(res, 400, `Ziyadah sesi ${sesi} hanya boleh bila hadir H (NIS ${entry.nis}).`);
      const mur = String(entry[`murajaah_${sesi}`] || '').trim();
      if (mur && !/^\d{1,2}\.\d{2}\s*-\s*\d{1,2}\.\d{2}$/.test(mur)) return gagal(res, 400, `Format murajaah sesi ${sesi} tidak valid untuk NIS ${entry.nis}.`);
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
  if (get("SELECT id FROM alihan_kelompok WHERE kelompok_id=? AND status='Aktif' AND mulai<=? AND selesai>=?", [kelompok_id, tanggal, tanggal]))
    return gagal(res, 409, 'Kelompok sedang dialihkan pada tanggal tersebut.');
  if (req.user.peran.includes('muhaffidh') && !get('SELECT id FROM kelompok WHERE id=? AND muhaffidh_id=?', [kelompok_id, req.user.orang_id]))
    return gagal(res, 403, 'Muhaffidh hanya dapat menyimpan setoran kelompoknya sendiri.');
  const batasHarian = pesanBatasHarian(tanggal, kelompok_id, req.user);
  if (batasHarian) return gagal(res, 403, batasHarian);
  const belumDataAwal = santriBelumDataAwal(kelompok_id);
  if (belumDataAwal.length) return gagal(res, 409, `Lengkapi data awal semua santri dulu: ${belumDataAwal.slice(0, 5).map((s) => s.nis).join(', ')}.`);
  const khotimin = kelompokKhotimin(get('SELECT jenis, program FROM kelompok WHERE id=?', [kelompok_id]));
  const roster = all("SELECT nis FROM santri WHERE kelompok_id=? AND status='Aktif' AND terhapus=0 ORDER BY nis", [kelompok_id]);
  const nisEntri = entries.map((entry) => String(entry.nis));
  if (new Set(nisEntri).size !== nisEntri.length || roster.length !== nisEntri.length || roster.some((student) => !nisEntri.includes(student.nis)))
    return gagal(res, 400, 'Daftar harus memuat setiap santri aktif kelompok tepat satu kali. Muat ulang data sebelum menyimpan.');
  for (const entry of entries) {
    if (!HADIR.includes(entry.hadir)) return gagal(res, 400, `Pilih kehadiran untuk NIS ${entry.nis}.`);
    const zi = khotimin ? 0 : Number(entry.ziyadah || 0);
    if (!khotimin && (!Number.isFinite(zi) || zi < 0)) return gagal(res, 400, `Ziyadah harus berupa angka nol atau lebih untuk NIS ${entry.nis}.`);
    if (!khotimin && zi > 0 && entry.hadir !== 'H') return gagal(res, 400, `Ziyadah hanya boleh bila hadir sesi ${sesi} H (NIS ${entry.nis}).`);
    const mur = String(entry.murajaah || '').trim();
    if (mur && !/^\d{1,2}\.\d{2}\s*-\s*\d{1,2}\.\d{2}$/.test(mur)) return gagal(res, 400, `Format murajaah tidak valid untuk NIS ${entry.nis}.`);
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
const PERAN_PUTUS_EDIT = ['admin', 'super_admin'];

operasionalRouter.get('/permintaan-edit', asyncHandler((req, res) => {
  const admin = req.user.peran.some((p) => PERAN_PUTUS_EDIT.includes(p));
  const { tanggal, kelompok_id, status } = req.query;
  let sql = `SELECT p.*, k.nama AS nama_kelompok, k.kode AS kode_kelompok, o.nama AS nama_muhaffidh
             FROM permintaan_edit_setoran p
             LEFT JOIN kelompok k ON k.id = p.kelompok_id
             LEFT JOIN orang o ON o.id = k.muhaffidh_id
             WHERE 1=1`;
  const params = [];
  if (!admin) { sql += ' AND p.diajukan_username = ?'; params.push(req.user.username); }
  if (tanggal) { sql += ' AND p.tanggal = ?'; params.push(tanggal); }
  if (kelompok_id) { sql += ' AND p.kelompok_id = ?'; params.push(kelompok_id); }
  if (status) { sql += ' AND p.status = ?'; params.push(status); }
  sql += ' ORDER BY p.id DESC LIMIT 200';
  return sukses(res, all(sql, params));
}));

operasionalRouter.post('/permintaan-edit', peran('muhaffidh'), asyncHandler((req, res) => {
  const b = body(req);
  const tanggal = String(b.tanggal || '').trim();
  const kelompokId = String(b.kelompok_id || '').trim();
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
  const disetujui = persetujuanEditAktif(tanggal, kelompokId);
  if (disetujui) return sukses(res, disetujui, `Edit tanggal ${tanggal} sudah disetujui admin.`);
  const id = run(`INSERT INTO permintaan_edit_setoran
      (tanggal, kelompok_id, alasan, diajukan_oleh, diajukan_username, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'diajukan', ?)`,
    [tanggal, kelompokId, alasan, req.user.nama, req.user.username, now()]).lastInsertRowid;
  log({ tabel: 'permintaan_edit_setoran', ref_id: String(id), aksi: 'ajukan', alasan, detail: { tanggal, kelompok_id: kelompokId }, oleh: req.user.username });
  return sukses(res, get('SELECT * FROM permintaan_edit_setoran WHERE id=?', [Number(id)]), 'Permintaan edit diajukan; menunggu persetujuan admin.');
}));

operasionalRouter.post('/permintaan-edit/:id/setujui', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const p = get('SELECT * FROM permintaan_edit_setoran WHERE id=?', [req.params.id]);
  if (!p) return gagal(res, 404, 'Permintaan edit tidak ditemukan.');
  if (p.status !== 'diajukan') return gagal(res, 400, 'Permintaan edit sudah diproses.');
  if (String(p.diajukan_username || '') === String(req.user.username))
    return gagal(res, 403, 'Persetujuan edit harus dilakukan oleh admin lain.');
  run("UPDATE permintaan_edit_setoran SET status='disetujui', diputuskan_oleh=?, diputuskan_at=? WHERE id=?",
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
  run("UPDATE permintaan_edit_setoran SET status='ditolak', catatan=?, diputuskan_oleh=?, diputuskan_at=? WHERE id=?",
    [catatan, req.user.nama, now(), p.id]);
  log({ tabel: 'permintaan_edit_setoran', ref_id: String(p.id), aksi: 'tolak', alasan: catatan, oleh: req.user.username });
  return sukses(res, null, 'Permintaan edit ditolak.');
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

operasionalRouter.post('/roling', peran('muhaffidh', 'operator', 'sekretaris', 'mursyid', 'admin', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  for (const k of ['nis','tanggal','posisi_dari','posisi_sampai','kelancaran','fashohah','tajwid'])
    if (b[k] === undefined || b[k] === '') return gagal(res, 400, `${k} wajib diisi.`);
  const pesanMid = pesanMidBelumDibuka(b.tanggal);
  if (pesanMid) return gagal(res, 409, pesanMid);
  if (b.tanggal > hariIniJakarta()) return gagal(res, 400, 'Tanggal belum sampai.');
  const kunci = periodeTerkunci(b.tanggal);
  if (kunci) return gagal(res, 409, `Tanggal ${b.tanggal} berada di periode ${kunci.id} yang ${kunci.status}. Entri ditolak.`);
  const kualitas = kualitasRoling(b);
  if (kualitas === null) return gagal(res, 400, 'Nilai Kelancaran/Fashohah/Tajwid harus salah satu: Baik Sekali (9.9), Baik (8), Cukup (6), Kurang (4), Kurang Sekali (2).');
  const mursyidId = req.user.peran.includes('mursyid') ? req.user.orang_id : (b.mursyid_id || req.user.orang_id);
  const periodeId = midTerbukaUntukTanggal(b.tanggal)?.id || null;
  const id = (run(`INSERT INTO roling (tanggal, periode_id, nis, mursyid_id, posisi_dari, posisi_sampai, bentuk, hasil, kelancaran, fashohah, tajwid, kualitas, catatan, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [b.tanggal, periodeId, b.nis, mursyidId, Number(b.posisi_dari), Number(b.posisi_sampai), b.bentuk || 'Maju',
     b.hasil || null, b.kelancaran, b.fashohah, b.tajwid, kualitas, b.catatan || null, now()])).lastInsertRowid;
  // Posisi kini mengikuti roling terakhir (koreksi posisi masih terpisah).
  run('UPDATE santri SET updated_at = ? WHERE nis = ?', [now(), b.nis]);
  log({ tabel: 'roling', ref_id: String(id), aksi: 'tambah', oleh: req.user.username });
  return sukses(res, get('SELECT * FROM roling WHERE id = ?', [Number(id)]), 'Roling tersimpan.');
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

// ---------- Koreksi posisi (empat mata) ----------
operasionalRouter.get('/koreksi', asyncHandler((req, res) => {
  return sukses(res, all(`SELECT k.*, s.nama AS nama_santri FROM koreksi_posisi k JOIN santri s ON s.nis = k.nis ORDER BY k.id DESC`));
}));

operasionalRouter.post('/koreksi', peran('admin', 'mursyid', 'muhaffidh', 'sekretaris', 'super_admin'), asyncHandler((req, res) => {
  const { nis, posisi_baru, alasan } = body(req);
  if (!nis || !posisi_baru || !alasan?.trim()) return gagal(res, 400, 'nis, posisi_baru, dan alasan wajib diisi.');
  const hariIni = hariIniJakarta();
  const pesanMid = pesanMidBelumDibuka(hariIni);
  if (pesanMid) return gagal(res, 409, pesanMid);
  const s = get('SELECT nis FROM santri WHERE nis = ?', [nis]);
  if (!s) return gagal(res, 404, 'Santri tidak ditemukan.');
  const posisiLama = get('SELECT posisi_sampai FROM roling WHERE nis = ? ORDER BY tanggal DESC, id DESC LIMIT 1', [nis])?.posisi_sampai || 0;
  const periodeId = midTerbukaUntukTanggal(hariIni)?.id || null;
  const id = (run(`INSERT INTO koreksi_posisi (periode_id, nis, posisi_lama, posisi_baru, alasan, diajukan_oleh, status, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, 'diajukan', ?)`, [periodeId, nis, posisiLama, Number(posisi_baru), alasan, req.user.nama, now()])).lastInsertRowid;
  return sukses(res, { id: Number(id) }, 'Koreksi diajukan; menunggu persetujuan orang lain.');
}));

operasionalRouter.post('/koreksi/:id/setujui', peran('admin', 'mursyid', 'muhaffidh', 'sekretaris', 'super_admin'), asyncHandler((req, res) => {
  const k = get('SELECT * FROM koreksi_posisi WHERE id = ?', [req.params.id]);
  if (!k) return gagal(res, 404, 'Koreksi tidak ditemukan.');
  const pesanMid = pesanMidBelumDibuka(hariIniJakarta());
  if (pesanMid) return gagal(res, 409, pesanMid);
  if (k.status !== 'diajukan') return gagal(res, 400, 'Koreksi sudah diproses.');
  if (k.diajukan_oleh === req.user.nama) return gagal(res, 403, 'Persetujuan harus oleh orang lain (empat mata).');
  transaksi(() => {
    run('UPDATE koreksi_posisi SET status = ?, disetujui_oleh = ? WHERE id = ?', ['disetujui', req.user.nama, k.id]);
    // Hanya mengubah posisi; Kuantitas tidak diubah.
    run('UPDATE santri SET posisi_kini_k = ?, updated_at = ? WHERE nis = ?', [Number(k.posisi_baru), now(), k.nis]);
    log({ tabel: 'koreksi_posisi', ref_id: String(k.id), aksi: 'setujui', oleh: req.user.username });
  });
  return sukses(res, null, 'Koreksi disetujui.');
}));

// ---------- Rekap BMTK ----------
function targetZiyadah(program) {
  const nilai = String(program || '').toLowerCase();
  if (nilai === 'mak' || nilai.includes('takhassus') || nilai.includes('takhasus')) return 5;
  return 2;
}

operasionalRouter.get('/rekap-bmtk', asyncHandler((req, res) => {
  const { dari, sampai } = req.query;
  if (!dari || !sampai) return gagal(res, 400, 'Parameter dari dan sampai wajib diisi.');
  if (dari > sampai) return gagal(res, 400, 'Tanggal dari tidak boleh melebihi sampai.');

  const rows = all([
    "SELECT s.nis, s.nama, s.kelas, s.program,",
    "       k.nama AS kelompok, o.nama AS muhaffidh,",
    "       COALESCE(SUM(sh.ziyadah), 0) AS total_ziyadah,",
    "       COUNT(DISTINCT sh.tanggal) AS hari_setor,",
    "       COALESCE(SUM(CASE WHEN sh.absen_pagi=1 AND sh.hadir_pagi='H' THEN 1 ELSE 0 END),0)",
    "         + COALESCE(SUM(CASE WHEN sh.absen_sore=1 AND sh.hadir_sore='H' THEN 1 ELSE 0 END),0)",
    "         + COALESCE(SUM(CASE WHEN sh.absen_malam=1 AND sh.hadir_malam='H' THEN 1 ELSE 0 END),0) AS hadir_h,",
    "       COALESCE(SUM(CASE WHEN sh.absen_pagi=1 AND sh.hadir_pagi='A' THEN 1 ELSE 0 END),0)",
    "         + COALESCE(SUM(CASE WHEN sh.absen_sore=1 AND sh.hadir_sore='A' THEN 1 ELSE 0 END),0)",
    "         + COALESCE(SUM(CASE WHEN sh.absen_malam=1 AND sh.hadir_malam='A' THEN 1 ELSE 0 END),0) AS hadir_a,",
    "       COALESCE(SUM(CASE WHEN sh.absen_pagi=1 AND sh.hadir_pagi='I' THEN 1 ELSE 0 END),0)",
    "         + COALESCE(SUM(CASE WHEN sh.absen_sore=1 AND sh.hadir_sore='I' THEN 1 ELSE 0 END),0)",
    "         + COALESCE(SUM(CASE WHEN sh.absen_malam=1 AND sh.hadir_malam='I' THEN 1 ELSE 0 END),0) AS hadir_i,",
    "       COALESCE(SUM(CASE WHEN sh.absen_pagi=1 AND sh.hadir_pagi='S' THEN 1 ELSE 0 END),0)",
    "         + COALESCE(SUM(CASE WHEN sh.absen_sore=1 AND sh.hadir_sore='S' THEN 1 ELSE 0 END),0)",
    "         + COALESCE(SUM(CASE WHEN sh.absen_malam=1 AND sh.hadir_malam='S' THEN 1 ELSE 0 END),0) AS hadir_s",
    "  FROM santri s",
    "  LEFT JOIN kelompok k ON k.id = s.kelompok_id",
    "  LEFT JOIN orang o ON o.id = k.muhaffidh_id",
    "  LEFT JOIN setoran_harian sh ON sh.nis = s.nis AND sh.tanggal BETWEEN ? AND ?",
    " WHERE s.status = 'Aktif' AND s.terhapus = 0",
    "   AND LOWER(COALESCE(k.program, '')) <> 'khotimin'",
    "   AND LOWER(COALESCE(k.jenis, '')) <> 'khotimin'",
    " GROUP BY s.nis, s.nama, s.kelas, s.program, k.nama, o.nama",
    " ORDER BY s.nama"
  ].join('\n'), [dari, sampai]);

  const santri = rows.map((row) => {
    const target = targetZiyadah(row.program);
    const total = Number(row.total_ziyadah || 0);
    return { ...row, total_ziyadah: total, target_ziyadah: target, tercapai: total >= target, kurang: Math.max(0, target - total) };
  });
  const tidakTercapai = santri.filter((row) => !row.tercapai);
  return sukses(res, {
    dari, sampai,
    ringkasan: {
      total_santri: santri.length,
      tercapai: santri.length - tidakTercapai.length,
      tidak_tercapai: tidakTercapai.length
    },
    santri,
    tidak_tercapai: tidakTercapai
  });
}));

// ---------- Pantau ----------
operasionalRouter.get('/pantau/input', asyncHandler((req, res) => {
  const tanggal = req.query.tanggal || hariIniJakarta();
  const belum = (all(
    `SELECT k.id, k.kode, k.nama, k.muhaffidh_id, o.nama AS nama_muhaffidh,
            (SELECT COUNT(*) FROM santri s WHERE s.kelompok_id = k.id AND s.status='Aktif' AND s.terhapus=0) AS jumlah,
            (SELECT COUNT(*) FROM setoran_harian sh WHERE sh.kelompok_id = k.id AND sh.tanggal = ?) AS terisi
       FROM kelompok k LEFT JOIN orang o ON o.id = k.muhaffidh_id WHERE k.aktif = 1 AND k.terhapus = 0 ORDER BY k.kode`, [tanggal]
  )).map((k) => ({ ...k, belum: Math.max(0, k.jumlah - k.terisi) }));
  return sukses(res, { tanggal, kelompok: belum.filter((k) => k.belum > 0), lengkap: belum.filter((k) => k.belum === 0) });
}));

operasionalRouter.get('/pantau/roling', asyncHandler((req, res) => {
  const bulan = req.query.bulan || new Date().toISOString().slice(0, 7);
  const dari = `${bulan}-01`, sampai = `${bulan}-31`;
  return sukses(res, (all(
    `SELECT s.nis, s.nama, s.kelas, k.kode AS kode_kelompok, o.nama AS nama_mursyid,
            (SELECT COUNT(*) FROM roling r WHERE r.nis = s.nis AND r.tanggal BETWEEN ? AND ?) AS jumlah_roling
       FROM santri s LEFT JOIN kelompok k ON k.id = s.kelompok_id LEFT JOIN orang o ON o.id = k.mursyid_id
      WHERE s.status = 'Aktif' AND s.terhapus = 0 ORDER BY s.nis`, [dari, sampai]
  )).filter((s) => s.jumlah_roling === 0));
}));
