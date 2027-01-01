// Impor kabupaten/kota alamat KK dari ekspor Excel Buku Induk ke tabel data_induk_asal.
// Pemakaian: npm run asal:induk -- "/path/data-santri-putra.xlsx"
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { migrasi, run, now, transaksi, tutup } from '../src/lib/server/ketahfidhan/db/index.js';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx');

export function bacaPetaAsal(file) {
  const workbook = XLSX.readFile(file);
  const namaSheet = workbook.SheetNames.includes('Data santri') ? 'Data santri' : workbook.SheetNames[0];
  const sheet = workbook.Sheets[namaSheet];
  if (!sheet) throw new Error('Sheet data santri tidak ditemukan di berkas Excel.');
  const baris = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  const peta = new Map();
  for (const row of baris) {
    const nis = String(row.NIS ?? row.nis ?? '').trim().slice(0, 32);
    if (!nis) continue;
    const kabupaten = String(
      row['Kabupaten/kota'] ?? row['Kabupaten/Kota'] ?? row.kabupaten_kota ?? row.kab_kota ?? ''
    ).trim().slice(0, 255);
    peta.set(nis, kabupaten);
  }
  if (!peta.size) throw new Error('Tidak ada baris NIS yang dapat dibaca dari berkas Excel.');
  return peta;
}

export function imporAsalInduk(file) {
  const peta = bacaPetaAsal(file);
  migrasi();
  const waktu = now();
  transaksi(() => {
    for (const [nis, kabupaten] of peta) {
      run(`INSERT INTO data_induk_asal (nis, kabupaten_kota, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(nis) DO UPDATE SET kabupaten_kota = excluded.kabupaten_kota, updated_at = excluded.updated_at`,
        [nis, kabupaten, waktu]);
    }
  });
  const terisi = [...peta.values()].filter(Boolean).length;
  return { total: peta.size, terisi, kosong: peta.size - terisi };
}

if (process.argv[1] && process.argv[1].endsWith('impor-asal-induk.mjs')) {
  const file = process.argv[2];
  if (!file) {
    console.error('Pemakaian: npm run asal:induk -- "/path/data-santri-putra.xlsx"');
    process.exit(1);
  }
  try {
    const hasil = imporAsalInduk(resolve(file));
    console.log(`Impor asal Buku Induk selesai: ${hasil.total} NIS (${hasil.terisi} berisi kabupaten/kota, ${hasil.kosong} kosong).`);
  } catch (error) {
    console.error(`Impor asal gagal: ${error?.message || error}`);
    process.exitCode = 1;
  } finally {
    tutup();
  }
}
