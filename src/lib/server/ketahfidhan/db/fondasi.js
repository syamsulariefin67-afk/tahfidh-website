/** Fondasi sistem: peran, pengaturan awal, dan satu akun administrator. */
import { run, get, now, setPengaturan } from './index.js';
import { sandiAwalHash } from '../lib/auth.js';
import { BOBOT_DEFAULT } from '../lib/grading.js';

export const DAFTAR_PERAN = [
  ['super_admin', 'Super Admin', 'sistem', 0],
  ['admin', 'Admin', 'staf', 1],
  ['sekretaris', 'Sekretaris', 'staf', 2],
  ['operator', 'Operator', 'staf', 3],
  ['muhaffidh', 'Muhaffidh', 'asatidz', 4],
  ['mursyid', 'Mursyid', 'asatidz', 5],
  ['mudir_aam', 'Mudir Aam', 'asatidz', 6],
  ['mudir_ketahfidhan', 'Mudir Ketahfidhan', 'asatidz', 7],
];

export function pasangPeran() {
  for (const [kode, nama, grup, urutan] of DAFTAR_PERAN) {
    run(`INSERT INTO peran (kode, nama, grup, urutan) VALUES (?, ?, ?, ?)
         ON CONFLICT(kode) DO UPDATE SET nama=excluded.nama, grup=excluded.grup, urutan=excluded.urutan`,
      [kode, nama, grup, urutan]);
  }
}

export function pasangPengaturanAwal() {
  setPengaturan('identitas', {
    nama: "Ma'had Tahfidh Al-Qur'an Al-Amien",
    alamat: 'Jl. Raya Al-Amien, Jombang',
    kop: 'KEMENTERIAN PENDIDIKAN — MAAHAD TAHFIDH AL-QURAN AL-AMIEN',
    kertas: 'A4',
    margin: 18,
  });
  setPengaturan('aturan_nilai', {
    bobot: BOBOT_DEFAULT,
    batas: 9.9,
    ambang: { kuantitas: [0.2, 0.4, 0.6, 0.8, 1.0, 1.2, 1.5] },
    jendela_input_hari: 7,
    target_default: { Biasa: 10, Takhassus: 20, MAK: 20 },
  });
  setPengaturan('rubrik', {
    responsivitas: ['Sikap', 'Kehadiran', 'Perhatian', 'Ketepatan', 'Kesungguhan'],
    afektif: ['Adab', 'Kerja sama', 'Kemandirian', 'Semangat', 'Kedisiplinan'],
  });
  setPengaturan('bobot_akhir', { uhq: 0.6, proses: 0.4 });
  setPengaturan('format_no_dokumen', '{urut}/RKT/{kode}/{tahun}');
}

export const WILAYAH_AWAL = ['Majlis', 'Koridor', 'Aula Mini', 'Asrama Lt. Atas', 'Asrama Lt. Bawah', 'Al Yaqdhoh Lt. Bawah'];

export function pasangWilayahAwal() {
  for (const w of WILAYAH_AWAL) {
    run('INSERT OR IGNORE INTO wilayah (nama, created_at) VALUES (?, ?)', [w, now()]);
  }
}

export function pasangAdminAwal() {
  run(`INSERT OR IGNORE INTO orang (id, nama, email, telepon, status, created_at, updated_at)
       VALUES ('PGBD-0001', 'Administrator', NULL, NULL, 'Aktif', ?, ?)`, [now(), now()]);
  for (const p of ['super_admin', 'admin']) {
    run('INSERT OR IGNORE INTO orang_peran (orang_id, peran_kode) VALUES (?, ?)', ['PGBD-0001', p]);
  }
  if (!get('SELECT id FROM akun WHERE orang_id = ?', ['PGBD-0001'])) {
    run(`INSERT INTO akun (orang_id, username, password_hash, sandi_terlihat, must_change_password, created_at, updated_at)
         VALUES ('PGBD-0001', 'admin', ?, 'password123', 1, ?, ?)`, [sandiAwalHash(), now(), now()]);
  }
}
