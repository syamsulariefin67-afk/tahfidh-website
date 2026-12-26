/**
 * Akun sistem: Super Admin, Admin, dan Sekretaris.
 *
 * Kredensial dibaca dari .env (file ini tidak di-commit) sehingga bisa diubah
 * tanpa menyentuh kode. Jalankan `npm run akun:sistem` setiap kali nilai di
 * .env diubah; perintah itu menyamakan sandi, peran, dan status. Login memakai
 * NIA (orang.id): Super Admin 99000001, Admin 88000001, Sekretaris 77000001.
 * Kolom username hanya diisi sebagai penanda internal dan alternatif login
 * khusus akun sistem; pengguna biasa selalu login dengan NIA.
 */
import { get, run, now, migrasi, tutup, transaksi } from './index.js';
import { hashSandi } from '../lib/auth.js';

const AKUN_SISTEM = [
  {
    peran: 'super_admin', orangId: '99000001', nama: 'Super Admin',
    usernameEnv: 'SUPERADMIN_USERNAME', sandiEnv: 'SUPERADMIN_PASSWORD',
  },
  {
    peran: 'admin', orangId: '88000001', nama: 'Administrator',
    usernameEnv: 'ADMIN_USERNAME', sandiEnv: 'ADMIN_PASSWORD',
  },
  {
    peran: 'sekretaris', orangId: '77000001', nama: 'Sekretaris BMTK',
    usernameEnv: 'SEKRETARIS_USERNAME', sandiEnv: 'SEKRETARIS_PASSWORD',
  },
];

function siapkanOrang(item) {
  const ada = get('SELECT id FROM orang WHERE id = ?', [item.orangId]);
  if (ada) {
    run('UPDATE orang SET nama=?, status=?, email=NULL, telepon=NULL, updated_at=? WHERE id=?',
      [item.nama, 'Aktif', now(), item.orangId]);
  } else {
    run(`INSERT INTO orang (id, nama, email, telepon, status, created_at, updated_at)
         VALUES (?, ?, NULL, NULL, 'Aktif', ?, ?)`, [item.orangId, item.nama, now(), now()]);
  }
  run('DELETE FROM orang_peran WHERE orang_id = ?', [item.orangId]);
  run('INSERT INTO orang_peran (orang_id, peran_kode) VALUES (?, ?)', [item.orangId, item.peran]);
}

function simpanAkun(item, username, sandi) {
  const lama = get('SELECT id FROM akun WHERE orang_id = ?', [item.orangId]);
  if (lama) {
    run(`UPDATE akun SET username=?, password_hash=?, sandi_terlihat=NULL, must_change_password=0,
           locked=0, failed_attempts=0, sistem=1, updated_at=? WHERE id=?`,
      [username, hashSandi(sandi), now(), lama.id]);
    return 'diperbarui';
  }
  const bentrok = get(`SELECT a.username, o.nama FROM akun a JOIN orang o ON o.id=a.orang_id
                        WHERE a.username = ?`, [username]);
  if (bentrok) {
    throw new Error(`Username "${username}" sudah dipakai oleh ${bentrok.nama}. Hapus atau ubah akun itu dulu.`);
  }
  run(`INSERT INTO akun (orang_id, username, password_hash, sandi_terlihat, must_change_password, failed_attempts, locked, sistem, created_at, updated_at)
       VALUES (?, ?, ?, NULL, 0, 0, 0, 1, ?, ?)`, [item.orangId, username, hashSandi(sandi), now(), now()]);
  return 'dibuat';
}

/** Pasang/selaraskan tiga akun sistem. Tidak membuka transaksi sendiri. */
export function pasangAkunSistem() {
  const hasil = [];
  for (const item of AKUN_SISTEM) {
    const username = String(process.env[item.usernameEnv] || '').trim();
    const sandi = String(process.env[item.sandiEnv] || '');
    if (!username || !sandi) {
      hasil.push({ ...item, status: 'dilewati', alasan: `${item.usernameEnv}/${item.sandiEnv} belum diisi.` });
      continue;
    }
    siapkanOrang(item);
    const status = simpanAkun(item, username, sandi);
    hasil.push({ ...item, username, status });
  }
  return hasil;
}

/** Apakah minimal satu akun sistem dikonfigurasi? */
export function adaAkunSistem() {
  return AKUN_SISTEM.some((item) => process.env[item.usernameEnv] && process.env[item.sandiEnv]);
}

if (process.argv[1] && process.argv[1].endsWith('akun-sistem.js')) {
  try {
    migrasi();
    const hasil = transaksi(() => pasangAkunSistem());
    for (const item of hasil) {
      const label = item.peran === 'super_admin' ? 'Super Admin' : item.peran === 'admin' ? 'Admin' : 'Sekretaris';
      console.log(`${label}: ${item.status} (NIA ${item.orangId})${item.alasan ? ` - ${item.alasan}` : ''}`);
    }
  } finally {
    tutup();
  }
}
