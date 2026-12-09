import { Router } from '../lib/router.js';
import { all, get, run, now, transaksi, log, getPengaturan } from '../db/index.js';
import {
  skorKuantitas, statusCapaian, skorKonsistensi, skorRubrik, nilaiProses,
  predikatDari, bulat1, gabungan as hitungGabungan,
} from '../lib/grading.js';
import { sukses, gagal, asyncHandler, body } from '../lib/http.js';
import { peran } from '../middleware/auth.js';

export const hasilRouter = Router();

/**
 * Filter aktivitas berdasarkan periode_id agar data Mid tidak tercampur.
 * Baris lama yang belum memiliki periode_id tetap dicocokkan lewat rentang tanggal.
 */
function filterPeriode(alias, periodeIds, dari, sampai) {
  if (!periodeIds?.length) return { sql: `${alias}.tanggal BETWEEN ? AND ?`, params: [dari, sampai] };
  const slot = periodeIds.map(() => '?').join(',');
  return {
    sql: `(${alias}.periode_id IN (${slot}) OR (${alias}.periode_id IS NULL AND ${alias}.tanggal BETWEEN ? AND ?))`,
    params: [...periodeIds, dari, sampai],
  };
}

function rentangPeriode(p) {
  if (p.mids) {
    const refs = JSON.parse(p.mids);
    const periods = refs.map((id) => get('SELECT * FROM periode WHERE id = ?', [id])).filter(Boolean);
    return { dari: periods[0]?.tanggal_mulai, sampai: periods[periods.length - 1]?.tanggal_selesai, mids: periods };
  }
  return { dari: p.tanggal_mulai, sampai: p.tanggal_selesai, mids: [p] };
}

function narasiCapaian({ nilai_proses, predikat, status_capai, ziyadah, target, persen }) {
  return `Ananda menunjukkan capaian hafalan dengan Nilai Proses ${nilai_proses ?? '—'} (predikat ${predikat ?? '—'}). ` +
    `Capaian ziyadah ${ziyadah} dari target ${target} halaman (${Math.round(persen ?? 0)}%), termasuk kategori ${status_capai ?? '—'}. ` +
    `Konsistensi dan kualitas roling menjadi perhatian dalam pembinaan selanjutnya.`;
}

function narasiRencana({ status_capai }) {
  if (status_capai === 'Terlampaui') return 'Rencana: mempertahankan ritme setoran dan memperkuat murajaah untuk menjaga kualitas hafalan.';
  if (status_capai === 'Tercapai') return 'Rencana: menambah murajaah terarah dan menjaga kestabilan target harian.';
  if (status_capai === 'Hampir') return 'Rencana: menambah sesi murajaah dan menargetkan sedikit peningkatan ziyadah pada periode berikutnya.';
  if (status_capai === 'Perlu pendampingan') return 'Rencana: pendampingan intensif muhaffidh, penjadwalan ulang target, dan evaluasi kehadiran.';
  return 'Rencana: intervensi khusus bersama mursyid, penetapan target bertahap, dan pemantauan mingguan.';
}

/** Hitung hasil seluruh santri untuk satu periode (Mid Terkunci / Semester). */
hasilRouter.post('/hitung', peran('admin', 'sekretaris', 'super_admin'), asyncHandler((req, res) => {
  const p = get('SELECT * FROM periode WHERE id = ?', [body(req).periode_id]);
  if (!p) return gagal(res, 404, 'Periode tidak ditemukan.');
  if (p.jenis === 'mid' && p.status === 'terbuka') return gagal(res, 400, 'Mid harus Terkunci atau Disetujui sebelum dihitung.');
  const { dari, sampai, mids } = rentangPeriode(p);
  const aturan = getPengaturan('aturan_nilai', {});
  const rubrik = getPengaturan('rubrik', { responsivitas: [], afektif: [] });
  const bobot = aturan.bobot || undefined;
  const targetDefault = aturan.target_default || { Biasa: 10, Takhassus: 20, MAK: 20 };
  const beef = { bobot, batas: aturan.batas, rubrik, target_default: targetDefault,
    mids: mids.map((m) => m.id), rentang: [dari, sampai] };
  const refMid = mids.map((m) => m.id);
  const filterSetoran = filterPeriode('setoran_harian', refMid, dari, sampai);
  const filterRoling = filterPeriode('roling', refMid, dari, sampai);
  const filterSh = filterPeriode('sh', refMid, dari, sampai);
  let dihitung = 0;

  transaksi(() => {
    for (const s of all("SELECT * FROM santri WHERE status = 'Aktif' AND terhapus = 0 ORDER BY nis")) {
      const ziyadah = (get(`SELECT COALESCE(SUM(ziyadah),0) AS n FROM setoran_harian WHERE nis=? AND ${filterSetoran.sql}`,
        [s.nis, ...filterSetoran.params])).n;
      const targetDefaultSantri = targetDefault[s.program] ?? 10;
      const target = p.jenis === 'semester'
        ? mids.reduce((jumlah, mid) => jumlah + (get('SELECT target FROM target_santri WHERE nis=? AND periode_id=?', [s.nis, mid.id])?.target ?? targetDefaultSantri), 0)
        : (get('SELECT target FROM target_santri WHERE nis=? AND periode_id=?', [s.nis, p.id])?.target ?? targetDefaultSantri);
      const persen = target > 0 ? Math.round((ziyadah / target) * 10000) / 100 : null;

      // Kualitas: rata-rata roling aktif dalam rentang.
      const roling = all(`SELECT kualitas FROM roling WHERE nis=? AND ${filterRoling.sql}`, [s.nis, ...filterRoling.params]);
      const kualitas = roling.length ? Math.round((roling.reduce((a, r) => a + r.kualitas, 0) / roling.length) * 100) / 100 : null;

      // Konsistensi: sesi tercatat, alpha (A) saja yang dihitung.
      const setoran = all(`SELECT sh.hadir_pagi, sh.hadir_sore, ke.sesi_pagi, ke.sesi_sore
                             FROM setoran_harian sh LEFT JOIN kalender_efektif ke ON ke.tanggal=sh.tanggal
                            WHERE sh.nis=? AND ${filterSh.sql}`, [s.nis, ...filterSh.params]);
      let sesi = 0, alpha = 0;
      for (const x of setoran) {
        for (const [kode, aktif] of [[x.hadir_pagi, x.sesi_pagi], [x.hadir_sore, x.sesi_sore]]) {
          if (Number(aktif) !== 1) continue;
          sesi++;
          if (kode === 'A') alpha++;
        }
      }
      const konsistensi = skorKonsistensi({ jumlah: sesi, alpha });

      // Rubrik: Mid = penilaian langsung; Semester = rata-rata Mid yang Lengkap.
      let responsivitas = null, afektif = null;
      if (p.jenis === 'mid') {
        const pen = get('SELECT * FROM penilaian_mid WHERE nis=? AND periode_id=?', [s.nis, p.id]);
        if (pen?.lengkap) {
          responsivitas = skorRubrik(JSON.parse(pen.responsivitas), rubrik.responsivitas || []);
          afektif = skorRubrik(JSON.parse(pen.afektif), rubrik.afektif || []);
        }
      } else {
        const vals = [];
        for (const m of mids) {
          const pen = get('SELECT * FROM penilaian_mid WHERE nis=? AND periode_id=?', [s.nis, m.id]);
          if (pen?.lengkap) vals.push(pen);
        }
        if (vals.length) {
          const skorResp = vals.map((v) => skorRubrik(JSON.parse(v.responsivitas), rubrik.responsivitas || []));
          const skorAfek = vals.map((v) => skorRubrik(JSON.parse(v.afektif), rubrik.afektif || []));
          responsivitas = Math.round(skorResp.reduce((a, v) => a + v, 0) / vals.length * 100) / 100;
          afektif = Math.round(skorAfek.reduce((a, v) => a + v, 0) / vals.length * 100) / 100;
        }
      }

      const komponen = {
        kuantitas: persen === null ? null : skorKuantitas(persen),
        kualitas, konsistensi, responsivitas, afektif,
      };
      const hasilProses = nilaiProses(komponen, bobot);
      const predikat = predikatDari(hasilProses.nilai);
      const capai = statusCapaian(persen);

      // UHQ: Mid = UHQ periode ini; Semester = UHQ Mid terakhir yang ikut.
      let nilaiUHQ = null;
      const refUHQ = p.jenis === 'mid' ? p.id : mids[mids.length - 1]?.id;
      const uh = refUHQ ? get(`SELECT h.nilai_uhq FROM uhq_hasil h JOIN uhq_peserta up ON up.id=h.peserta_id
                                JOIN uhq_kelompok uk ON uk.id=up.uhq_kelompok_id JOIN uhq u ON u.id=uk.uhq_id
                               WHERE up.nis=? AND u.periode_id=?`, [s.nis, refUHQ]) : null;
      if (uh?.nilai_uhq !== null && uh?.nilai_uhq !== undefined) nilaiUHQ = uh.nilai_uhq;
      const gabungan = hitungGabungan(hasilProses.nilai, nilaiUHQ, getPengaturan('bobot_akhir', { uhq: 0.6, proses: 0.4 }));

      run(`INSERT INTO hasil_periode (nis, jenis, ref, tahun_ajaran, ziyadah, target, persen_capaian,
             skor_kuantitas, skor_kualitas, skor_konsistensi, skor_responsivitas, skor_afektif, tanpa,
             nilai_proses, predikat, status_capai, nilai_uhq, nilai_gabungan, narasi_e, narasi_f, aturan_beku, dihitung_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(nis, jenis, ref) DO UPDATE SET
             ziyadah=excluded.ziyadah, target=excluded.target, persen_capaian=excluded.persen_capaian,
             skor_kuantitas=excluded.skor_kuantitas, skor_kualitas=excluded.skor_kualitas,
             skor_konsistensi=excluded.skor_konsistensi, skor_responsivitas=excluded.skor_responsivitas,
             skor_afektif=excluded.skor_afektif, tanpa=excluded.tanpa, nilai_proses=excluded.nilai_proses,
             predikat=excluded.predikat, status_capai=excluded.status_capai, nilai_uhq=VALUES(nilai_uhq),
             nilai_gabungan=VALUES(nilai_gabungan), narasi_e=excluded.narasi_e, narasi_f=excluded.narasi_f,
             aturan_beku=excluded.aturan_beku, dihitung_at=excluded.dihitung_at, updated_at=excluded.updated_at`,
        [s.nis, p.jenis, p.id, p.tahun_ajaran, ziyadah, target, persen ?? 0,
         komponen.kuantitas, kualitas, konsistensi, responsivitas, afektif, hasilProses.tanpa,
         hasilProses.nilai, predikat, capai, nilaiUHQ, gabungan,
         narasiCapaian({ nilai_proses: hasilProses.nilai, predikat, status_capai: capai, ziyadah, target, persen }),
         narasiRencana({ status_capai: capai }), JSON.stringify(beef), now(), now()]);
      dihitung++;
    }
    run('UPDATE periode SET aturan_beku = ?, updated_at = ? WHERE id = ?', [JSON.stringify(beef), now(), p.id]);
    log({ tabel: 'hasil_periode', ref_id: p.id, aksi: 'hitung', detail: { jumlah: dihitung }, oleh: req.user.username });
  });
  return sukses(res, { dihitung }, `${dihitung} santri berhasil dihitung.`);
}));

hasilRouter.get('/', asyncHandler((req, res) => {
  const { jenis, ref } = req.query;
  let sql = `SELECT h.*, s.nama, s.kelas, s.program, k.kode AS kode_kelompok, k.nama AS nama_kelompok
             FROM hasil_periode h JOIN santri s ON s.nis=h.nis LEFT JOIN kelompok k ON k.id=s.kelompok_id WHERE 1=1`;
  const p = [];
  if (jenis) { sql += ' AND h.jenis = ?'; p.push(jenis); }
  if (ref) { sql += ' AND h.ref = ?'; p.push(ref); }
  sql += ' ORDER BY k.kode, s.nama';
  return sukses(res, all(sql, p));
}));

hasilRouter.put('/:id/narasi', peran('sekretaris', 'admin', 'super_admin'), asyncHandler((req, res) => {
  const h = get('SELECT * FROM hasil_periode WHERE id = ?', [req.params.id]);
  if (!h) return gagal(res, 404, 'Hasil tidak ditemukan.');
  const { narasi_e, narasi_f } = body(req);
  if (narasi_e && narasi_e.length > 1400) return gagal(res, 400, 'Bagian E maksimal 1.400 karakter.');
  if (narasi_f && narasi_f.length > 900) return gagal(res, 400, 'Bagian F maksimal 900 karakter.');
  const kataKesehatan = /(sakit|penyakit|diagnosa|obat|kesehatan|cacat|ganguan)/i;
  if (kataKesehatan.test(`${narasi_e || ''} ${narasi_f || ''}`))
    return gagal(res, 400, 'Narasi mengandung keterangan kesehatan; hapus sebelum menyimpan.');
  if (h.status_narasi === 'disetujui' || h.status_narasi === 'dicetak')
    return gagal(res, 409, 'Narasi sudah Disetujui/Dicetak. Batalkan persetujuan lebih dulu.');
  run('UPDATE hasil_periode SET narasi_e=?, narasi_f=?, status_narasi=?, updated_at=? WHERE id=?',
    [narasi_e ?? h.narasi_e, narasi_f ?? h.narasi_f, 'disunting', now(), h.id]);
  log({ tabel: 'hasil_periode', ref_id: String(h.id), aksi: 'sunting_narasi', oleh: req.user.username });
  return sukses(res, null, 'Narasi disunting.');
}));

hasilRouter.post('/:id/setujui', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const h = get('SELECT * FROM hasil_periode WHERE id = ?', [req.params.id]);
  if (!h) return gagal(res, 404, 'Hasil tidak ditemukan.');
  const p = get('SELECT status FROM periode WHERE id = ?', [h.ref]);
  if (p?.status !== 'disetujui') return gagal(res, 400, 'Periode harus Disetujui sebelum narasi disetujui.');
  if (!h.narasi_e || !h.narasi_f) return gagal(res, 400, 'Bagian E dan F wajib diisi.');
  run("UPDATE hasil_periode SET status_narasi='disetujui', updated_at=? WHERE id=?", [now(), h.id]);
  log({ tabel: 'hasil_periode', ref_id: String(h.id), aksi: 'setujui_narasi', oleh: req.user.username });
  return sukses(res, null, 'Narasi disetujui.');
}));

hasilRouter.post('/:id/batalkan', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const h = get('SELECT * FROM hasil_periode WHERE id = ?', [req.params.id]);
  if (!h) return gagal(res, 404, 'Hasil tidak ditemukan.');
  if (!['disetujui','dicetak'].includes(h.status_narasi)) return gagal(res, 400, 'Narasi belum Disetujui/Dicetak.');
  const revisi = h.revisi + 1;
  run("UPDATE hasil_periode SET status_narasi='disunting', revisi=?, updated_at=? WHERE id=?", [revisi, now(), h.id]);
  log({ tabel: 'hasil_periode', ref_id: String(h.id), aksi: 'batal_narasi', alasan: body(req).alasan, oleh: req.user.username });
  return sukses(res, { revisi }, `Persetujuan dibatalkan. Nomor revisi naik ke ${revisi}.`);
}));

// ---------- Terbit, sahkan, cetak ----------
hasilRouter.post('/raport/terbitkan', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const { jenis, ref } = body(req);
  const p = get('SELECT * FROM periode WHERE id = ?', [ref]);
  if (!p) return gagal(res, 404, 'Periode tidak ditemukan.');
  if (p.status !== 'disetujui') return gagal(res, 400, 'Periode harus Disetujui.');
  const daftar = all('SELECT * FROM hasil_periode WHERE jenis=? AND ref=? ORDER BY nis', [jenis, ref]);
  if (!daftar.length) return gagal(res, 400, 'Belum ada hasil yang dihitung.');
  if (daftar.some((h) => h.status_narasi !== 'disetujui')) return gagal(res, 400, 'Semua narasi harus Disetujui.');
  const uhqFinal = get('SELECT status FROM uhq WHERE periode_id=?', [ref]);
  if (jenis === 'mid' && uhqFinal && uhqFinal.status !== 'final') return gagal(res, 400, 'UHQ Mid belum Final.');
  const format = getPengaturan('format_no_dokumen', '{urut}/RKT/{kode}/{tahun}');
  const tanggal = now().slice(0, 10);
  let urut = 0;
  transaksi(() => {
    for (const h of daftar) {
      urut++;
      const kode = get('SELECT kode FROM kelompok WHERE id=(SELECT kelompok_id FROM santri WHERE nis=?)', [h.nis])?.kode || 'UMUM';
      const no = format.replace('{urut}', String(urut)).replace('{kode}', kode).replace('{tahun}', p.tahun_ajaran.replace('/', '-'));
      run('UPDATE hasil_periode SET no_dokumen=?, updated_at=? WHERE id=?', [no, now(), h.id]);
    }
    const mids = p.mids ? JSON.parse(p.mids) : null;
    const label = jenis === 'semester'
      ? `${p.nama} (${mids?.length === 1 ? mids[0] : 'Mid ' + mids?.join(', ')})` : p.nama;
    run(`INSERT INTO raport_terbit (jenis, ref, tahun_ajaran, label_cakupan, tanggal_terbit, created_at)
         VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(jenis, ref) DO UPDATE SET label_cakupan=excluded.label_cakupan,
           tanggal_terbit=excluded.tanggal_terbit`,
      [jenis, ref, p.tahun_ajaran, label, tanggal, now()]);
    log({ tabel: 'raport_terbit', ref_id: `${jenis}/${ref}`, aksi: 'terbit', oleh: req.user.username });
  });
  return sukses(res, { jumlah: daftar.length, tanggal }, 'Raport berhasil diterbitkan.');
}));

hasilRouter.post('/raport/sahkan', peran('mudir', 'mudir_aam', 'mudir_ketahfidhan', 'admin', 'super_admin'), asyncHandler((req, res) => {
  const { jenis, ref } = body(req);
  const r = get('SELECT * FROM raport_terbit WHERE jenis=? AND ref=?', [jenis, ref]);
  if (!r) return gagal(res, 404, 'Raport belum diterbitkan.');
  if (r.disahkan_at) return gagal(res, 400, 'Raport sudah disahkan sekali.');
  run('UPDATE raport_terbit SET disahkan_oleh=?, disahkan_at=? WHERE id=?', [req.user.nama, now(), r.id]);
  log({ tabel: 'raport_terbit', ref_id: String(r.id), aksi: 'sahkan', oleh: req.user.username });
  return sukses(res, null, 'Raport disahkan.');
}));

hasilRouter.get('/raport/status', asyncHandler((req, res) => {
  return sukses(res, all('SELECT * FROM raport_terbit ORDER BY id DESC'));
}));

hasilRouter.post('/raport/cetak', peran('sekretaris', 'admin', 'super_admin'), asyncHandler((req, res) => {
  const { jenis, ref, nis } = body(req);
  if (!Array.isArray(nis) || !nis.length) return gagal(res, 400, 'Pilih minimal satu santri.');
  if (nis.length > 60) return gagal(res, 400, 'Cetak per kelompok maksimal 60 santri.');
  for (const n of nis) {
    run("UPDATE hasil_periode SET status_narasi='dicetak', jumlah_cetak=jumlah_cetak+1, updated_at=? WHERE nis=? AND jenis=? AND ref=?",
      [now(), n, jenis, ref]);
    log({ tabel: 'hasil_periode', ref_id: n, aksi: 'cetak', oleh: req.user.username });
  }
  return sukses(res, { dicetak: nis.length }, 'Status cetak diperbarui.');
}));

/** Data grafik evaluasi (SVG dibuat di klien, tanpa pustaka luar). */
hasilRouter.get('/evaluasi', asyncHandler((req, res) => {
  const { nis, periode_id } = req.query;
  if (!nis) return gagal(res, 400, 'nis wajib diisi.');
  const p = periode_id ? get('SELECT * FROM periode WHERE id=?', [periode_id]) : null;
  const rentang = p ? rentangPeriode(p) : { dari: '2000-01-01', sampai: '2100-01-01', mids: [] };
  const filterSetoran = filterPeriode('setoran_harian', rentang.mids.map((m) => m.id), rentang.dari, rentang.sampai);
  const tren = all(`SELECT substr(tanggal,1,7) AS bulan, SUM(ziyadah) AS ziyadah
                      FROM setoran_harian WHERE nis=? AND ${filterSetoran.sql} GROUP BY bulan ORDER BY bulan`, [nis, ...filterSetoran.params]);
  const dimensi = get('SELECT * FROM hasil_periode WHERE nis=? AND ref=?', [nis, periode_id || '']);
  const kehadiran = all(`SELECT tanggal, hadir_pagi, hadir_sore FROM setoran_harian WHERE nis=? AND ${filterSetoran.sql} ORDER BY tanggal`, [nis, ...filterSetoran.params]);
  const predikat = all('SELECT predikat, COUNT(*) AS n FROM hasil_periode WHERE ref=? GROUP BY predikat', [periode_id || '']);
  return sukses(res, {
    tren, kehadiran, predikat,
    dimensi: dimensi ? {
      kuantitas: dimensi.skor_kuantitas, kualitas: dimensi.skor_kualitas,
      konsistensi: dimensi.skor_konsistensi, responsivitas: dimensi.skor_responsivitas,
      afektif: dimensi.skor_afektif, tanpa: dimensi.tanpa,
    } : null,
    perluPerhatian: all(`SELECT s.nis, s.nama, h.nilai_proses, h.predikat FROM hasil_periode h JOIN santri s ON s.nis=h.nis
                          WHERE h.ref=? AND (h.nilai_proses < 6 OR h.status_capai='Intervensi khusus') ORDER BY h.nilai_proses LIMIT 20`, [periode_id || '']),
  });
}));

export { rentangPeriode };
