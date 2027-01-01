import { Router } from '../lib/router.js';
import { all, get, run, now, log } from '../db/index.js';
import { sukses, gagal, asyncHandler, body } from '../lib/http.js';
import { kunciPublikPush, kirimNotifikasiKeOrang, jumlahPerangkatPush } from '../lib/notifikasi.js';

export const notifikasiRouter = Router();

notifikasiRouter.get('/', asyncHandler((req, res) => {
  const items = all(
    `SELECT id, jenis, judul, pesan, tautan, dibaca_at, created_at
       FROM notifikasi WHERE orang_id = ?
      ORDER BY created_at DESC, id DESC LIMIT 50`,
    [req.user.orang_id]
  );
  const belum = Number(get('SELECT COUNT(*) AS n FROM notifikasi WHERE orang_id = ? AND dibaca_at IS NULL', [req.user.orang_id])?.n) || 0;
  return sukses(res, {
    items,
    belum_dibaca: belum,
    push: { kunci: kunciPublikPush(), perangkat: jumlahPerangkatPush(req.user.orang_id) },
  });
}));

notifikasiRouter.post('/baca-semua', asyncHandler((req, res) => {
  const hasil = run('UPDATE notifikasi SET dibaca_at = ? WHERE orang_id = ? AND dibaca_at IS NULL', [now(), req.user.orang_id]);
  return sukses(res, { dibaca: hasil.changes }, 'Semua notifikasi ditandai sudah dibaca.');
}));

notifikasiRouter.post('/:id/baca', asyncHandler((req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return gagal(res, 400, 'ID notifikasi tidak valid.');
  run('UPDATE notifikasi SET dibaca_at = ? WHERE id = ? AND orang_id = ? AND dibaca_at IS NULL', [now(), id, req.user.orang_id]);
  return sukses(res, null);
}));

/** Simpan/refresh langganan Web Push perangkat milik pengguna yang sedang login. */
notifikasiRouter.post('/push/langganan', asyncHandler((req, res) => {
  const masukan = body(req)?.subscription || body(req);
  const endpoint = String(masukan?.endpoint || '').trim();
  const p256dh = String(masukan?.keys?.p256dh || '').trim();
  const auth = String(masukan?.keys?.auth || '').trim();
  if (!endpoint || !p256dh || !auth) return gagal(res, 400, 'Data langganan notifikasi tidak lengkap.');
  if (endpoint.length > 768) return gagal(res, 400, 'Alamat langganan notifikasi terlalu panjang.');
  const ua = String(req.headers?.['user-agent'] || '').slice(0, 255) || null;
  const lama = get('SELECT id FROM push_langganan WHERE endpoint = ?', [endpoint]);
  if (lama) {
    run('UPDATE push_langganan SET orang_id = ?, p256dh = ?, auth = ?, user_agent = ?, updated_at = ? WHERE id = ?',
      [req.user.orang_id, p256dh, auth, ua, now(), lama.id]);
  } else {
    run(`INSERT INTO push_langganan (orang_id, endpoint, p256dh, auth, user_agent, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`, [req.user.orang_id, endpoint, p256dh, auth, ua, now(), now()]);
  }
  return sukses(res, { perangkat: jumlahPerangkatPush(req.user.orang_id) }, 'Notifikasi HP diaktifkan di perangkat ini.');
}));

notifikasiRouter.delete('/push/langganan', asyncHandler((req, res) => {
  const endpoint = String(body(req)?.endpoint || '').trim();
  if (endpoint) run('DELETE FROM push_langganan WHERE endpoint = ? AND orang_id = ?', [endpoint, req.user.orang_id]);
  return sukses(res, { perangkat: jumlahPerangkatPush(req.user.orang_id) }, 'Notifikasi HP dinonaktifkan untuk perangkat ini.');
}));

/** Kirim notifikasi uji ke akun sendiri (inbox + push ke perangkat aktif). */
notifikasiRouter.post('/push/tes', asyncHandler(async (req, res) => {
  const hasil = await kirimNotifikasiKeOrang({
    orang_id: req.user.orang_id,
    jenis: 'uji',
    judul: 'Notifikasi Halaqah Aktif',
    pesan: 'Uji coba berhasil. Pengingat dari Halaqah akan tampil seperti notifikasi ini.',
    tautan: '/app/akun',
  });
  log({ tabel: 'notifikasi', aksi: 'uji_push', detail: { perangkat: hasil.perangkat, terkirim: hasil.terkirim }, oleh: req.user.username });
  return sukses(res, hasil,
    hasil.terkirim > 0
      ? `Notifikasi uji dikirim ke ${hasil.terkirim} perangkat.`
      : hasil.perangkat
        ? 'Notifikasi tersimpan di inbox, tetapi gagal dikirim ke perangkat. Periksa izin notifikasi HP.'
        : 'Notifikasi tersimpan di inbox. Belum ada perangkat dengan notifikasi HP aktif.');
}));
