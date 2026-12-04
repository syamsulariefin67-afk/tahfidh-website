import { all, getPengaturan } from '../db/index.js';
import { SESI_DEFAULT, ID_SESI, NAMA_HARI } from './sesi-default.js';

export { SESI_DEFAULT, ID_SESI, NAMA_HARI };

const salin = (v) => JSON.parse(JSON.stringify(v));

/** Ambil konfigurasi sesi tasmi' dari pengaturan, lengkapi dengan nilai bawaan. */
export function getSesiConfig() {
  const tersimpan = getPengaturan('sesi_tasmi', null) || {};
  return normalisasiConfig(tersimpan);
}

export function normalisasiConfig(cfg = {}) {
  const dasar = salin(SESI_DEFAULT);
  let katalog = Array.isArray(cfg.katalog) && cfg.katalog.length ? cfg.katalog : dasar.katalog;
  katalog = katalog
    .filter((k) => k && ID_SESI.includes(k.id))
    .map((k) => ({
      id: k.id,
      nama: k.nama || (k.id.charAt(0).toUpperCase() + k.id.slice(1)),
      aktif: k.aktif ? 1 : 0,
      urutan: Number(k.urutan) || ID_SESI.indexOf(k.id) + 1,
    }));
  if (!katalog.length) katalog = dasar.katalog;

  const perHari = {};
  for (let i = 0; i <= 6; i++) {
    const nilai = Array.isArray(cfg.per_hari?.[i]) ? cfg.per_hari[i] : dasar.per_hari[i];
    perHari[i] = [...new Set(nilai.filter((s) => ID_SESI.includes(s)))];
  }

  const fsu = cfg.full_sebelum_uhq || {};
  const full = {
    aktif: fsu.aktif ? 1 : 0,
    hari: Math.max(1, Number(fsu.hari) || dasar.full_sebelum_uhq.hari),
    sesi: Array.isArray(fsu.sesi) && fsu.sesi.length
      ? [...new Set(fsu.sesi.filter((s) => ID_SESI.includes(s)))]
      : dasar.full_sebelum_uhq.sesi,
  };

  return { katalog, per_hari: perHari, full_sebelum_uhq: full };
}

/** Sesi yang aktif di katalog. */
export function sesiAktif(cfg = getSesiConfig()) {
  return cfg.katalog.filter((k) => k.aktif).sort((a, b) => a.urutan - b.urutan);
}

/** Daftar id sesi yang aktif di katalog. */
export function idSesiAktif(cfg = getSesiConfig()) {
  return sesiAktif(cfg).map((k) => k.id);
}

function selisihHari(a, b) {
  const d1 = new Date(`${a}T00:00:00Z`);
  const d2 = new Date(`${b}T00:00:00Z`);
  return Math.round((d2 - d1) / 86400000);
}

/** Tentukan sesi yang berlaku pada sebuah tanggal. */
export function sesiUntukTanggal(tanggal, cfg = getSesiConfig(), uhq = null) {
  const aktif = idSesiAktif(cfg);
  const hari = new Date(`${tanggal}T00:00:00Z`).getUTCDay();
  let ids = cfg.per_hari?.[hari] || [];

  const fsu = cfg.full_sebelum_uhq;
  if (fsu?.aktif) {
    const daftarUhq = Array.isArray(uhq) ? uhq : all("SELECT tanggal_mulai FROM uhq WHERE tanggal_mulai IS NOT NULL AND tanggal_mulai <> ''");
    const dalamJendela = daftarUhq.some((u) => {
      const mulai = u.tanggal_mulai || u;
      if (!mulai) return false;
      const selisih = selisihHari(tanggal, mulai); // positif = sebelum UHQ
      return selisih > 0 && selisih <= Number(fsu.hari || 7);
    });
    if (dalamJendela) ids = fsu.sesi;
  }

  ids = [...new Set(ids)].filter((id) => aktif.includes(id));
  return {
    pagi: ids.includes('pagi'),
    sore: ids.includes('sore'),
    malam: ids.includes('malam'),
    ids,
  };
}

/** Jumlah sesi efektif pada satu baris kalender. */
export function hitungSesi(kalender) {
  return ['pagi', 'sore', 'malam'].filter((s) => Number(kalender[`sesi_${s}`] || 0) === 1);
}
