import { Router } from '../lib/router.js';
import { all, get, run, now, transaksi, log } from '../db/index.js';
import { sandiAwalHash } from '../lib/auth.js';
import { usernameDariNama, validasiPeran, butuhSatu, parseCsv } from '../lib/data-induk.js';
import { bacaTabel, kolomHilang, barisKeObjek, parsePeran, keCsv } from '../lib/csv.js';
import { sukses, gagal, asyncHandler, body } from '../lib/http.js';
import { peran } from '../middleware/auth.js';
import { butuhMenu } from '../lib/akses-menu.js';

export const orangRouter = Router();

const PERAN_ASATIDZ = ['muhaffidh', 'mursyid', 'mudir_aam', 'mudir_ketahfidhan'];
const PERAN_STAF = ['admin', 'sekretaris', 'operator', 'super_admin'];
const SEMUA_PERAN = [...PERAN_STAF, ...PERAN_ASATIDZ];

const labelPeran = {
  muhaffidh: 'Muhaffidh', mursyid: 'Mursyid', mudir_aam: 'Mudir Aam',
  mudir_ketahfidhan: 'Mudir Ketahfidhan', admin: 'Admin', sekretaris: 'Sekretaris',
  operator: 'Operator', super_admin: 'Super Admin',
};

function bentukOrang(baris, peranOrang, akun) {
  return {
    ...baris, peran: peranOrang, akun,
    sandiAwal: !!akun?.must_change_password,
    sistem: !!akun?.sistem,
    penanda: peranOrang.some((p) => PERAN_ASATIDZ.includes(p)) && peranOrang.some((p) => PERAN_STAF.includes(p))
      ? 'juga di Asatidz / Staf BMTK' : '',
  };
}

function denganPeran(baris) {
  const peranOrang = (all('SELECT peran_kode FROM orang_peran WHERE orang_id = ? ORDER BY peran_kode', [baris.id])).map((x) => x.peran_kode);
  const akun = get('SELECT id, username, locked, must_change_password, failed_attempts, sistem FROM akun WHERE orang_id = ?', [baris.id]);
  return bentukOrang(baris, peranOrang, akun);
}

/** Profil akun sendiri, ditambah penanda versi foto untuk URL avatar. */
function profilSaya(orangId) {
  const baris = denganPeran(get('SELECT * FROM orang WHERE id = ?', [orangId]));
  baris.foto_versi = get('SELECT updated_at FROM foto_profil WHERE orang_id = ?', [orangId])?.updated_at || null;
  return baris;
}

/** Muat seluruh orang sekaligus dengan 3 query, bukan 2 query per orang. */
function semuaOrang() {
  const baris = all('SELECT * FROM orang ORDER BY id');
  const petaPeran = new Map();
  for (const r of all('SELECT orang_id, peran_kode FROM orang_peran ORDER BY peran_kode')) {
    if (!petaPeran.has(r.orang_id)) petaPeran.set(r.orang_id, []);
    petaPeran.get(r.orang_id).push(r.peran_kode);
  }
  const petaAkun = new Map(
    all('SELECT id, orang_id, username, locked, must_change_password, failed_attempts, sistem FROM akun')
      .map((a) => [a.orang_id, a])
  );
  return baris.map((o) => bentukOrang(o, petaPeran.get(o.id) || [], petaAkun.get(o.id)));
}

/** Daftar untuk layar Pengguna: akun sistem (super admin/admin/sekretaris) disembunyikan. */
function orangTerlihat() {
  return semuaOrang().filter((o) => !o.sistem);
}

/** Aturan peran: yang memegang peran eksklusif harus Aktif; Super Admin tidak boleh digabung. */
function validasiPeranBaru(peranBaru, orangId, status = 'Aktif', snapshot = null) {
  if (!Array.isArray(peranBaru)) return 'Peran harus berupa daftar.';
  const asing = peranBaru.filter((p) => !SEMUA_PERAN.includes(p));
  if (asing.length) return `Peran tidak dikenal: ${asing.map((p) => labelPeran[p] || p).join(', ')}.`;
  if (!peranBaru.length) return 'Pilih minimal satu peran.';
  const err = validasiPeran([], peranBaru);
  if (err) return err;
  const daftar = snapshot || semuaOrang();
  for (const p of ['admin', 'super_admin', 'mudir_aam', 'mudir_ketahfidhan']) {
    if (!peranBaru.includes(p)) continue;
    const penduduk = daftar.filter((o) => o.id !== orangId && o.peran.includes(p));
    if (p === 'super_admin' && penduduk.length) return `Super Admin sudah ada: ${penduduk[0].nama}.`;
    if (p !== 'super_admin' && penduduk.some((o) => o.status === 'Aktif' && status === 'Aktif')) {
      return `${labelPeran[p]} sudah dijabat ${penduduk.find((o) => o.status === 'Aktif').nama}. Nonaktifkan dulu yang lama.`;
    }
  }
  return null;
}

function buatAkun(orangId, nama, { dipakai, hash } = {}) {
  const digunakan = dipakai || new Set((all('SELECT username FROM akun')).map((a) => a.username));
  const username = usernameDariNama(nama, digunakan);
  run(`INSERT INTO akun (orang_id, username, password_hash, sandi_terlihat, must_change_password, created_at, updated_at)
       VALUES (?, ?, ?, 'password123', 1, ?, ?)`, [orangId, username, hash || sandiAwalHash(), now(), now()]);
  digunakan.add(username);
  return username;
}

const kredensial = (o) => ({ id: o.id, nama: o.nama, username: o.akun?.username || '', sandi: 'password123' });

orangRouter.get('/', asyncHandler((req, res) => {
  const { grup, q, status, akun } = req.query;
  let daftar = orangTerlihat();
  if (grup === 'asatidz') daftar = daftar.filter((o) => o.peran.some((p) => PERAN_ASATIDZ.includes(p)));
  if (grup === 'staf') daftar = daftar.filter((o) => o.peran.some((p) => PERAN_STAF.includes(p)));
  if (status) daftar = daftar.filter((o) => o.status === status);
  if (akun === 'awal') daftar = daftar.filter((o) => o.sandiAwal);
  if (akun === 'sudah') daftar = daftar.filter((o) => !o.sandiAwal);
  if (q) {
    const s = String(q).toLowerCase();
    daftar = daftar.filter((o) => `${o.nama} ${o.id} ${o.akun?.username || ''}`.toLowerCase().includes(s));
  }
  // Sandi terkini hanya untuk pengelola akun; peran lain tidak menerimanya.
  if (req.user.peran.some((p) => ['admin', 'super_admin'].includes(p))) {
    const petaSandi = new Map(all('SELECT orang_id, sandi_terlihat FROM akun').map((a) => [a.orang_id, a.sandi_terlihat]));
    daftar = daftar.map((o) => (o.akun ? { ...o, akun: { ...o.akun, sandi_terlihat: petaSandi.get(o.id) ?? null } } : o));
  }
  return sukses(res, daftar);
}));

orangRouter.get('/ekspor/akun', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const baris = [['NIA', 'Username', 'Sandi', 'Nama', 'Peran', 'Status', 'Email', 'Telepon']];
  const petaSandi = new Map(all('SELECT orang_id, sandi_terlihat FROM akun').map((a) => [a.orang_id, a.sandi_terlihat]));
  for (const o of orangTerlihat()) {
    baris.push([o.id, o.akun?.username || '', petaSandi.get(o.id) || '', o.nama,
      o.peran.map((p) => labelPeran[p] || p).join(', '), o.status, o.email || '', o.telepon || '']);
  }
  return sukses(res, { csv: '\uFEFF' + keCsv(baris), jumlah: baris.length - 1, nama: 'akun-ketahfidhan.csv' });
}));

orangRouter.get('/penanda-tangan', butuhMenu('pengaturan'), asyncHandler((req, res) => {
  const daftar = (orangTerlihat()).filter((o) => o.peran.includes('mudir_aam') || o.peran.includes('mudir_ketahfidhan'));
  return sukses(res, daftar.map((o) => ({ id: o.id, nama: o.nama, peran: o.peran, tanda_tangan: o.tanda_tangan || null })));
}));

orangRouter.get('/akun-saya/profil', asyncHandler((req, res) => {
  return sukses(res, profilSaya(req.user.orang_id));
}));

orangRouter.put('/akun-saya/profil', asyncHandler((req, res) => {
  const b = body(req);
  if (b.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) return gagal(res, 400, 'Format email tidak valid.');
  run('UPDATE orang SET email=?, telepon=?, updated_at=? WHERE id=?', [b.email || null, b.telepon || null, now(), req.user.orang_id]);
  return sukses(res, profilSaya(req.user.orang_id), 'Profil tersimpan.');
}));

/** Foto profil opsional: dikompres di browser, disimpan terpisah dari tabel orang. */
const POLA_FOTO = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
const FOTO_MAKS_BYTE = 200 * 1024;

function gambarValid(jenis, isi) {
  if (jenis === 'image/jpeg') return isi[0] === 0xff && isi[1] === 0xd8 && isi[2] === 0xff;
  if (jenis === 'image/png') {
    return isi.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (jenis === 'image/webp') {
    return isi.subarray(0, 4).toString('latin1') === 'RIFF' && isi.subarray(8, 12).toString('latin1') === 'WEBP';
  }
  return false;
}

/** Foto profil akun yang sedang login, dikirim sebagai biner dengan cache panjang. */
orangRouter.get('/akun-saya/foto', asyncHandler((req, res) => {
  const baris = get('SELECT foto FROM foto_profil WHERE orang_id = ?', [req.user.orang_id]);
  if (!baris?.foto) return gagal(res, 404, 'Foto profil belum diunggah.');
  const cocok = POLA_FOTO.exec(baris.foto);
  if (!cocok) return gagal(res, 404, 'Foto profil tidak dapat dibaca.');
  const isi = Buffer.from(cocok[2], 'base64');
  res.setHeader('Content-Type', cocok[1]);
  res.setHeader('Content-Length', String(isi.length));
  // URL memakai penanda versi (?v=updated_at), jadi aman di-cache lama.
  res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.send(isi);
}));

orangRouter.put('/akun-saya/foto', asyncHandler((req, res) => {
  const cocok = POLA_FOTO.exec(String(body(req).foto || ''));
  if (!cocok) return gagal(res, 400, 'Foto harus berupa gambar JPG, PNG, atau WebP.');
  const isi = Buffer.from(cocok[2], 'base64');
  if (isi.length < 64) return gagal(res, 400, 'Berkas foto tidak valid.');
  if (isi.length > FOTO_MAKS_BYTE) return gagal(res, 400, 'Ukuran foto maksimal 200 KB setelah diperkecil.');
  if (!gambarValid(cocok[1], isi)) return gagal(res, 400, 'Isi berkas tidak cocok dengan format gambar.');
  const waktu = now();
  run(`INSERT INTO foto_profil (orang_id, foto, updated_at) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE foto=VALUES(foto), updated_at=VALUES(updated_at)`,
    [req.user.orang_id, cocok[0], waktu]);
  log({ tabel: 'foto_profil', ref_id: req.user.orang_id, aksi: 'unggah', oleh: req.user.username });
  return sukses(res, { versi: waktu }, 'Foto profil tersimpan.');
}));

orangRouter.delete('/akun-saya/foto', asyncHandler((req, res) => {
  run('DELETE FROM foto_profil WHERE orang_id = ?', [req.user.orang_id]);
  log({ tabel: 'foto_profil', ref_id: req.user.orang_id, aksi: 'hapus', oleh: req.user.username });
  return sukses(res, { versi: null }, 'Foto profil dihapus.');
}));

orangRouter.get('/:id', asyncHandler((req, res) => {
  const baris = get('SELECT * FROM orang WHERE id = ?', [req.params.id]);
  if (!baris) return gagal(res, 404, 'Orang tidak ditemukan.');
  return sukses(res, denganPeran(baris));
}));

/** Alasan orang tidak boleh dihapus karena masih dirujuk data operasional atau akun sistem. */
function alasanTidakDapatDihapus(id, user) {
  if (id === user.orang_id) return 'akun yang sedang dipakai';
  const akun = get('SELECT sistem FROM akun WHERE orang_id = ?', [id]);
  if (akun?.sistem) return 'akun sistem';
  if (get('SELECT 1 AS ada FROM kelompok WHERE muhaffidh_id = ? OR mursyid_id = ? LIMIT 1', [id, id]))
    return 'masih terhubung dengan kelompok';
  if (get('SELECT 1 AS ada FROM santri WHERE mursyid_id = ? LIMIT 1', [id]))
    return 'masih menjadi mursyid santri';
  if (get('SELECT 1 AS ada FROM roling WHERE mursyid_id = ? LIMIT 1', [id]))
    return 'memiliki riwayat roling';
  if (get('SELECT 1 AS ada FROM alihan_kelompok WHERE penerima_id = ? LIMIT 1', [id]))
    return 'tercatat pada alihan kelompok';
  if (get('SELECT 1 AS ada FROM uhq_kelompok WHERE penguji_id = ? LIMIT 1', [id]))
    return 'menjadi penguji UHQ';
  return null;
}

/**
 * Hapus pengguna (orang + akun). Akun sistem, akun yang sedang login, dan orang
 * yang masih dirujuk kelompok/roling/alihan/UHQ dilewati agar data operasional aman.
 */
orangRouter.post('/hapus', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  const semua = b.mode === 'semua';
  let ids = Array.isArray(b.ids)
    ? [...new Set(b.ids.map((id) => String(id || '')).filter(Boolean))]
    : [];
  if (semua) ids = orangTerlihat().map((orang) => orang.id);
  if (!ids.length) return gagal(res, 400, 'Tidak ada pengguna yang dipilih untuk dihapus.');
  const dilewati = [];
  let dihapus = 0;
  transaksi(() => {
    for (const id of ids) {
      const orang = get('SELECT nama FROM orang WHERE id = ?', [id]);
      if (!orang) continue;
      const alasan = alasanTidakDapatDihapus(id, req.user);
      if (alasan) {
        dilewati.push({ id, nama: orang.nama, alasan });
        continue;
      }
      run('DELETE FROM akun WHERE orang_id = ?', [id]);
      run('DELETE FROM orang_peran WHERE orang_id = ?', [id]);
      run('DELETE FROM foto_profil WHERE orang_id = ?', [id]);
      run('DELETE FROM orang WHERE id = ?', [id]);
      dihapus++;
    }
    log({ tabel: 'orang', aksi: semua ? 'hapus_semua' : 'hapus', detail: { jumlah: dihapus, dilewati }, oleh: req.user.username });
  });
  const pesan = dilewati.length
    ? `${dihapus} pengguna dihapus. ${dilewati.length} dilewati karena masih terhubung data lain.`
    : `${dihapus} pengguna berhasil dihapus.`;
  return sukses(res, { dihapus, dilewati }, pesan);
}));

orangRouter.post('/', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  const id = String(b.id || '').trim();
  if (!id) return gagal(res, 400, 'NIA wajib diisi.');
  if (id.length > 32) return gagal(res, 400, 'NIA maksimal 32 karakter.');
  if (get('SELECT id FROM orang WHERE id = ?', [id])) return gagal(res, 400, `NIA ${id} sudah terdaftar.`);
  if (!b.nama?.trim()) return gagal(res, 400, 'Nama wajib diisi.');
  if (b.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) return gagal(res, 400, 'Format email tidak valid.');
  const e = validasiPeranBaru(b.peran || [], null, b.status);
  if (e) return gagal(res, 400, e);
  let username;
  transaksi(() => {
    run('INSERT INTO orang (id,nama,email,telepon,status,tanda_tangan,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)',
      [id, b.nama.trim(), b.email || null, b.telepon || null, b.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif', b.tanda_tangan || null, now(), now()]);
    for (const p of b.peran) run('INSERT INTO orang_peran (orang_id, peran_kode) VALUES (?, ?)', [id, p]);
    username = buatAkun(id, b.nama.trim());
    log({ tabel: 'orang', ref_id: id, aksi: 'tambah', detail: { nama: b.nama, peran: b.peran }, oleh: req.user.username });
  });
  const o = denganPeran(get('SELECT * FROM orang WHERE id = ?', [id]));
  return sukses(res, { orang: o, kredensial: kredensial(o) }, 'Orang dan akun berhasil dibuat.');
}));

orangRouter.put('/:id', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  const lama = get('SELECT * FROM orang WHERE id = ?', [req.params.id]);
  if (!lama) return gagal(res, 404, 'Orang tidak ditemukan.');
  const peranLama = denganPeran(lama).peran;
  const peranBaru = b.peran || peranLama;
  const e = validasiPeranBaru(peranBaru, lama.id, b.status || lama.status);
  if (e) return gagal(res, 400, e);
  if (!peranBaru.includes('muhaffidh') && get('SELECT id FROM kelompok WHERE muhaffidh_id=? AND aktif=1', [lama.id]))
    return gagal(res, 400, 'Peran Muhaffidh belum bisa dicabut karena masih mengasuh kelompok. Alihkan kelompok terlebih dahulu.');
  if (b.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) return gagal(res, 400, 'Format email tidak valid.');
  transaksi(() => {
    run('UPDATE orang SET nama=?,email=?,telepon=?,status=?,tanda_tangan=?,updated_at=? WHERE id=?', [
      b.nama ?? lama.nama, b.email ?? lama.email, b.telepon ?? lama.telepon,
      b.status ?? lama.status, b.tanda_tangan ?? lama.tanda_tangan, now(), lama.id,
    ]);
    if (b.peran) {
      run('DELETE FROM orang_peran WHERE orang_id = ?', [lama.id]);
      for (const p of b.peran) run('INSERT INTO orang_peran (orang_id, peran_kode) VALUES (?, ?)', [lama.id, p]);
    }
    log({ tabel: 'orang', ref_id: lama.id, aksi: 'ubah', oleh: req.user.username });
  });
  return sukses(res, denganPeran(get('SELECT * FROM orang WHERE id = ?', [lama.id])), 'Data berhasil disimpan.');
}));

/**
 * Ubah username akun milik satu orang tanpa mengubah nama tampilan, peran,
 * atau sandi. Akun sistem (Super Admin/Admin/Sekretaris) dikecualikan karena
 * username-nya diselaraskan dari .env oleh `npm run akun:sistem`.
 */
const POLA_USERNAME = /^[a-z0-9][a-z0-9._-]{2,63}$/;

orangRouter.put('/:id/username', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const b = body(req);
  const akun = get(
    `SELECT a.id, a.username, a.sistem, o.nama
       FROM akun a JOIN orang o ON o.id = a.orang_id
      WHERE a.orang_id = ?`,
    [req.params.id]
  );
  if (!akun) return gagal(res, 404, 'Pengguna ini belum memiliki akun.');
  if (akun.sistem)
    return gagal(res, 400, 'Username akun sistem diatur lewat .env (SUPERADMIN_USERNAME, ADMIN_USERNAME, SEKRETARIS_USERNAME), lalu jalankan npm run akun:sistem.');

  const username = String(b.username || '').trim().toLowerCase();
  if (!username) return gagal(res, 400, 'Username wajib diisi.');
  if (!POLA_USERNAME.test(username))
    return gagal(res, 400, 'Username 3–64 karakter, diawali huruf/angka, hanya boleh huruf kecil, angka, titik, garis bawah, atau tanda hubung.');

  const bentrok = get(
    `SELECT o.nama FROM akun a JOIN orang o ON o.id = a.orang_id
      WHERE LOWER(a.username) = ? AND a.orang_id <> ? LIMIT 1`,
    [username, req.params.id]
  );
  if (bentrok) return gagal(res, 409, `Username "${username}" sudah dipakai oleh ${bentrok.nama}.`);

  if (username === String(akun.username || '').toLowerCase())
    return sukses(res, { username: akun.username, sebelumnya: akun.username, nama: akun.nama }, 'Username tidak berubah.');

  const alasan = String(b.alasan || '').trim() || null;
  run('UPDATE akun SET username = ?, updated_at = ? WHERE id = ?', [username, now(), akun.id]);
  log({
    tabel: 'akun',
    ref_id: String(akun.id),
    aksi: 'ubah_username',
    detail: { nama: akun.nama, sebelum: akun.username, sesudah: username },
    alasan,
    oleh: req.user.username
  });

  return sukses(
    res,
    { username, sebelumnya: akun.username, nama: akun.nama },
    `Username ${akun.nama} diubah dari "${akun.username}" menjadi "${username}".`
  );
}));

/** Impor CSV toleran: NIA;Nama;Peran;Status;Email;Telepon (pemisah ; , tab). */
orangRouter.post('/import', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const { csv, simpan = false } = body(req);
  const t = bacaTabel(csv);
  if (t.error) return gagal(res, 400, t.error);
  if (t.ix.id < 0) return gagal(res, 400, kolomHilang(t, ['id']));
  if (t.ix.nama < 0) return gagal(res, 400, kolomHilang(t, ['nama']));
  if (t.ix.peran < 0) return gagal(res, 400, kolomHilang(t, ['peran']));
  const seen = {};
  const snapshotOrang = semuaOrang();
  const idTerdaffar = new Set(snapshotOrang.map((o) => o.id));
  const hasil = barisKeObjek(t).map((r) => {
    const peranMentah = parsePeran(r.peran);
    const tidakDikenal = peranMentah.filter((p) => typeof p === 'object');
    const kode = peranMentah.filter((p) => typeof p === 'string');
    const item = {
      baris: r.no, id: String(r.id || '').trim(), nama: r.nama, peran: kode, status: r.status || 'Aktif',
      email: r.email, telepon: r.telepon, errors: [], action: '',
    };
    if (!item.id) item.errors.push('NIA kosong — NIA wajib diisi.');
    else if (item.id.length > 32) item.errors.push('NIA maksimal 32 karakter.');
    else if (seen[item.id]) item.errors.push(`NIA ganda dengan baris ${seen[item.id]}.`);
    if (item.id) seen[item.id] = item.baris;
    if (!item.nama) item.errors.push('Nama kosong.');
    if (tidakDikenal.length) item.errors.push(`Peran tidak dikenal: ${tidakDikenal.map((p) => p.tidakDikenal).join(', ')}`);
    if (!kode.length) item.errors.push('Peran kosong.');
    if (!['Aktif', 'Nonaktif'].includes(item.status)) item.errors.push(`Status "${item.status}" tidak dikenal. Pilih: Aktif, Nonaktif.`);
    if (item.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email)) item.errors.push('Format email tidak valid.');
    if (!item.errors.length) {
      const e = validasiPeranBaru(item.peran, item.id || null, item.status, snapshotOrang);
      if (e) item.errors.push(e);
      else item.action = idTerdaffar.has(item.id) ? 'upd' : 'new';
    }
    return item;
  });
  // Cek duplikat peran eksklusif antarbaris baru.
  const diajukan = { admin: 0, super_admin: 0, mudir_aam: 0, mudir_ketahfidhan: 0 };
  for (const it of hasil.filter((x) => !x.errors.length && x.action === 'new')) {
    for (const p of it.peran) if (p in diajukan) diajukan[p]++;
  }
  for (const it of hasil.filter((x) => !x.errors.length && x.action === 'new')) {
    for (const p of it.peran) if (p in diajukan && diajukan[p] > 1) it.errors.push(`Peran ${labelPeran[p]} ganda dalam berkas.`);
  }
  const valid = hasil.filter((x) => !x.errors.length);
  const dibuat = [];
  if (simpan) {
    const dipakaiUsername = new Set((all('SELECT username FROM akun')).map((a) => a.username));
    const hashAwal = sandiAwalHash();
    transaksi(() => {
      for (const item of valid) {
        if (item.action === 'upd') {
          run('UPDATE orang SET nama=?,email=?,telepon=?,status=?,updated_at=? WHERE id=?',
            [item.nama, item.email || null, item.telepon || null, item.status, now(), item.id]);
          run('DELETE FROM orang_peran WHERE orang_id=?', [item.id]);
          for (const p of item.peran) run('INSERT OR IGNORE INTO orang_peran (orang_id, peran_kode) VALUES (?,?)', [item.id, p]);
        } else {
          run('INSERT INTO orang (id,nama,email,telepon,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',
            [item.id, item.nama, item.email || null, item.telepon || null, item.status, now(), now()]);
          for (const p of item.peran) run('INSERT INTO orang_peran (orang_id,peran_kode) VALUES (?,?)', [item.id, p]);
          const username = buatAkun(item.id, item.nama, { dipakai: dipakaiUsername, hash: hashAwal });
          dibuat.push({ id: item.id, nama: item.nama, username, sandi: 'password123' });
        }
      }
      if (valid.length) {
        log({
          tabel: 'orang',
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
    baru: valid.filter((x) => x.action === 'new').length,
    diperbarui: valid.filter((x) => x.action === 'upd').length,
    baris: hasil.map((x) => ({ ...x, errors: [...new Set(x.errors)] })), kredensial: dibuat, disimpan: simpan,
    errorCsv: '\uFEFF' + keCsv([
      ['Baris', 'NIA', 'Nama', 'Peran', 'Status', 'Email', 'Telepon', 'Galat'],
      ...hasil.filter((x) => x.errors.length).map((x) => [
        x.baris, x.id, x.nama, (x.peran || []).join(', '), x.status,
        x.email || '', x.telepon || '', [...new Set(x.errors)].join(' | '),
      ]),
    ]),
  });
}));

export { SEMUA_PERAN, PERAN_ASATIDZ, PERAN_STAF, denganPeran, kredensial };
