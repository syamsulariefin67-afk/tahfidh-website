// Pengiriman notifikasi Halaqah: simpan ke inbox dan kirim Web Push bila dikonfigurasi.
import { createRequire } from 'node:module';
import { all, get, run, now } from '../db/index.js';

const require = createRequire(import.meta.url);
const webPush = require('web-push');

export function konfigurasiPush() {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(process.env.VAPID_SUBJECT || 'mailto:admin@tahfidzalamien.web.id').trim();
  const siap = Boolean(publicKey && privateKey);
  if (siap) webPush.setVapidDetails(subject, publicKey, privateKey);
  return { siap, publicKey, privateKey, subject };
}

export function kunciPublikPush() {
  return konfigurasiPush().publicKey || '';
}

export async function kirimPushKeOrang(orangId, { judul, pesan, tautan, jenis = 'umum' }) {
  const cfg = konfigurasiPush();
  const langganan = all('SELECT * FROM push_langganan WHERE orang_id = ?', [orangId]);
  if (!cfg.siap || !langganan.length) {
    return { siap: cfg.siap, perangkat: langganan.length, terkirim: 0, gagal: 0, dihapus: 0 };
  }
  const payload = JSON.stringify({ judul, pesan, tautan: tautan || '/app/beranda', jenis });
  let terkirim = 0;
  let gagal = 0;
  let dihapus = 0;
  for (const row of langganan) {
    try {
      await webPush.sendNotification(
        { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
        payload,
        { TTL: 3600, urgency: 'high', timeout: 8000 }
      );
      terkirim += 1;
    } catch (error) {
      gagal += 1;
      const kode = Number(error?.statusCode) || 0;
      // Langganan kedaluwarsa/dicabut browser: bersihkan agar tidak terus gagal.
      if (kode === 404 || kode === 410) {
        run('DELETE FROM push_langganan WHERE id = ?', [row.id]);
        dihapus += 1;
      }
    }
  }
  return { siap: true, perangkat: langganan.length, terkirim, gagal, dihapus };
}

/** Simpan notifikasi ke inbox penerima lalu kirim Web Push ke perangkat yang terdaftar. */
export async function kirimNotifikasiKeOrang({ orang_id, jenis = 'umum', judul, pesan, tautan = null }) {
  const waktu = now();
  const hasilInsert = run(
    `INSERT INTO notifikasi (orang_id, jenis, judul, pesan, tautan, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    [orang_id, jenis, judul, pesan, tautan, waktu]
  );
  const push = await kirimPushKeOrang(orang_id, { judul, pesan, tautan, jenis });
  return { id: hasilInsert.insertId, ...push };
}

export function jumlahPerangkatPush(orangId) {
  return Number(get('SELECT COUNT(*) AS n FROM push_langganan WHERE orang_id = ?', [orangId])?.n) || 0;
}
