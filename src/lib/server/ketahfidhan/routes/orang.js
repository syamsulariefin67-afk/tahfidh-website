import { Router } from '../lib/router.js';
import { all, get, run, now, transaksi, log } from '../db/index.js';
import { sandiAwalHash } from '../lib/auth.js';
import { usernameDariNama, validasiPeran, butuhSatu, parseCsv } from '../lib/data-induk.js';
import { bacaTabel, kolomHilang, barisKeObjek, parsePeran, keCsv } from '../lib/csv.js';
import { sukses, gagal, asyncHandler, body } from '../lib/http.js';
import { peran } from '../middleware/auth.js';

export const orangRouter = Router();

const PERAN_ASATIDZ = ['muhaffidh', 'mursyid', 'mudir_aam', 'mudir_ketahfidhan'];
const PERAN_STAF = ['admin', 'sekretaris', 'operator', 'super_admin'];
const SEMUA_PERAN = [...PERAN_STAF, ...PERAN_ASATIDZ];

const labelPeran = {
  muhaffidh: 'Muhaffidh', mursyid: 'Mursyid', mudir_aam: 'Mudir Aam',
  mudir_ketahfidhan: 'Mudir Ketahfidhan', admin: 'Admin', sekretaris: 'Sekretaris',
  operator: 'Operator', super_admin: 'Super Admin',
};

function denganPeran(baris) {
  const peranOrang = (all('SELECT peran_kode FROM orang_peran WHERE orang_id = ? ORDER BY peran_kode', [baris.id])).map((x) => x.peran_kode);
  const akun = get('SELECT id, username, locked, must_change_password, failed_attempts, sistem, sandi_terlihat FROM akun WHERE orang_id = ?', [baris.id]);
  return {
    ...baris, peran: peranOrang, akun,
    sandiAwal: !!akun?.must_change_password,
    sistem: !!akun?.sistem,
    penanda: peranOrang.some((p) => PERAN_ASATIDZ.includes(p)) && peranOrang.some((p) => PERAN_STAF.includes(p))
      ? 'juga di Asatidz / Staf BMTK' : '',
  };
}

function semuaOrang() {
  return all('SELECT * FROM orang ORDER BY id').map(denganPeran);
}

/** Daftar untuk layar Pengguna: akun sistem (super admin/admin/sekretaris) disembunyikan. */
function orangTerlihat() {
  return semuaOrang().filter((o) => !o.sistem);
}

/** Aturan peran: yang memegang peran eksklusif harus Aktif; Super Admin tidak boleh digabung. */
function validasiPeranBaru(peranBaru, orangId, status = 'Aktif') {
  if (!Array.isArray(peranBaru)) return 'Peran harus berupa daftar.';
  const asing = peranBaru.filter((p) => !SEMUA_PERAN.includes(p));
  if (asing.length) return `Peran tidak dikenal: ${asing.map((p) => labelPeran[p] || p).join(', ')}.`;
  if (!peranBaru.length) return 'Pilih minimal satu peran.';
  const err = validasiPeran([], peranBaru);
  if (err) return err;
  const daftar = semuaOrang();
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

function buatAkun(orangId, nama) {
  const dipakai = new Set((all('SELECT username FROM akun')).map((a) => a.username));
  const username = usernameDariNama(nama, dipakai);
  run(`INSERT INTO akun (orang_id, username, password_hash, sandi_terlihat, must_change_password, created_at, updated_at)
       VALUES (?, ?, ?, 'password123', 1, ?, ?)`, [orangId, username, sandiAwalHash(), now(), now()]);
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
  return sukses(res, daftar);
}));

orangRouter.get('/ekspor/akun', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const baris = [['NIA', 'Username', 'Sandi', 'Nama', 'Peran', 'Status', 'Email', 'Telepon']];
  for (const o of orangTerlihat()) {
    baris.push([o.id, o.akun?.username || '', o.akun?.sandi_terlihat || '', o.nama,
      o.peran.map((p) => labelPeran[p] || p).join(', '), o.status, o.email || '', o.telepon || '']);
  }
  return sukses(res, { csv: '\uFEFF' + keCsv(baris), jumlah: baris.length - 1, nama: 'akun-ketahfidhan.csv' });
}));

orangRouter.get('/penanda-tangan', asyncHandler((req, res) => {
  const daftar = (orangTerlihat()).filter((o) => o.peran.includes('mudir_aam') || o.peran.includes('mudir_ketahfidhan'));
  return sukses(res, daftar.map((o) => ({ id: o.id, nama: o.nama, peran: o.peran, tanda_tangan: o.tanda_tangan || null })));
}));

orangRouter.get('/akun-saya/profil', asyncHandler((req, res) => {
  return sukses(res, denganPeran(get('SELECT * FROM orang WHERE id = ?', [req.user.orang_id])));
}));

orangRouter.put('/akun-saya/profil', asyncHandler((req, res) => {
  const b = body(req);
  if (b.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) return gagal(res, 400, 'Format email tidak valid.');
  run('UPDATE orang SET email=?, telepon=?, updated_at=? WHERE id=?', [b.email || null, b.telepon || null, now(), req.user.orang_id]);
  return sukses(res, denganPeran(get('SELECT * FROM orang WHERE id = ?', [req.user.orang_id])), 'Profil tersimpan.');
}));

orangRouter.get('/:id', asyncHandler((req, res) => {
  const baris = get('SELECT * FROM orang WHERE id = ?', [req.params.id]);
  if (!baris) return gagal(res, 404, 'Orang tidak ditemukan.');
  return sukses(res, denganPeran(baris));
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

/** Impor CSV toleran: NIA;Nama;Peran;Status;Email;Telepon (pemisah ; , tab). */
orangRouter.post('/import', peran('admin', 'super_admin'), asyncHandler((req, res) => {
  const { csv, simpan = false } = body(req);
  const t = bacaTabel(csv);
  if (t.error) return gagal(res, 400, t.error);
  if (t.ix.id < 0) return gagal(res, 400, kolomHilang(t, ['id']));
  if (t.ix.nama < 0) return gagal(res, 400, kolomHilang(t, ['nama']));
  if (t.ix.peran < 0) return gagal(res, 400, kolomHilang(t, ['peran']));
  const seen = {};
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
      const e = validasiPeranBaru(item.peran, item.id || null, item.status);
      if (e) item.errors.push(e);
      else item.action = get('SELECT id FROM orang WHERE id=?', [item.id]) ? 'upd' : 'new';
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
          buatAkun(item.id, item.nama);
          dibuat.push({ id: item.id, nama: item.nama, username: (get('SELECT username FROM akun WHERE orang_id=?', [item.id])).username, sandi: 'password123' });
        }
        log({ tabel: 'orang', ref_id: item.id, aksi: 'impor', oleh: req.user.username });
      }
    });
  }
  return sukses(res, {
    total: hasil.length, valid: valid.length, galat: hasil.length - valid.length,
    baru: valid.filter((x) => x.action === 'new').length,
    diperbarui: valid.filter((x) => x.action === 'upd').length,
    baris: hasil.map((x) => ({ ...x, errors: [...new Set(x.errors)] })), kredensial: dibuat, disimpan: simpan,
  });
}));

export { SEMUA_PERAN, PERAN_ASATIDZ, PERAN_STAF, denganPeran, kredensial };
