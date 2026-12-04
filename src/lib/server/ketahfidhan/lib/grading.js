// ============================================================
// Aturan penilaian Ketahfidhan (dibekukan per periode).
// Semua angka 0–9,9. Pembulatan sekali di akhir ke 1 desimal.
// ============================================================

export const BATAS = 9.9;

export const BOBOT_DEFAULT = {
  kuantitas: 0.25,
  kualitas: 0.30,
  konsistensi: 0.20,
  responsivitas: 0.15,
  afektif: 0.10,
};

export const NILAI_RUBRIK = {
  A: 9.9, B: 7.0, C: 4.0,
  'Baik Sekali': 9.9, 'Baik': 8.0, 'Cukup': 6.0, 'Kurang': 4.0, 'Kurang Sekali': 2.0,
};
export const PETA_PREDIKAT = [
  ['A', 9.0], ['A-', 8.5], ['B+', 8.0], ['B', 7.5], ['B-', 7.0],
  ['C+', 6.5], ['C', 6.0], ['C-', 5.0], ['D', 3.0], ['E', 0],
];

export function bulat1(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return null;
  return Math.round(Math.min(BATAS, Math.max(0, n)) * 10) / 10;
}

export function predikatDari(nilai) {
  if (nilai === null || nilai === undefined) return null;
  for (const [label, min] of PETA_PREDIKAT) if (nilai >= min) return label;
  return 'E';
}

/** Posisi hafalan: Juz 30 (1–20), lalu Juz 1–29. 1 juz = 20 halaman. */
export function juzKeHalaman(juz, halaman) {
  const j = Number(juz);
  const h = Number(halaman);
  if (j === 30) return 1 + (Math.min(Math.max(h, 1), 20) - 1);
  if (j >= 1 && j <= 29) return 21 + (j - 1) * 20 + (Math.min(Math.max(h, 1), 20) - 1);
  return null;
}

export function halamanKeJuz(k) {
  if (k === null || k === undefined) return null;
  const h = Math.min(Math.max(Math.round(k), 1), 600);
  if (h <= 20) return { juz: 30, halaman: h };
  const sisa = h - 20;
  return { juz: Math.floor((sisa - 1) / 20) + 1, halaman: ((sisa - 1) % 20) + 1 };
}

/** Pita skor Kuantitas: interpolasi linear di dalam pita. */
export function skorKuantitas(persen) {
  if (persen === null || persen === undefined) return null;
  const p = Math.max(0, persen);
  const pita = [
    [0, 20, 1.0, 3.0],
    [20, 40, 3.0, 4.0],
    [40, 60, 4.0, 5.0],
    [60, 80, 5.0, 6.0],
    [80, 100, 6.0, 8.0],
    [100, 120, 8.0, 8.9],
  ];
  for (const [a, b, s0, s1] of pita) {
    if (p < b) return Math.round((s0 + ((p - a) / (b - a)) * (s1 - s0)) * 100) / 100;
  }
  const lebih = Math.min(p, 150);
  return Math.round((8.9 + ((lebih - 120) / 30) * 1.0) * 100) / 100;
}

export function statusCapaian(persen) {
  if (persen === null || persen === undefined) return null;
  if (persen > 120) return 'Terlampaui';
  if (persen >= 100) return 'Tercapai';
  if (persen >= 80) return 'Hampir';
  if (persen >= 50) return 'Perlu pendampingan';
  return 'Intervensi khusus';
}

/** Kualitas satu roling = rata-rata K/F/T; A=9,9 B=7 C=4. */
export function kualitasRoling({ kelancaran, fashohah, tajwid }) {
  const nilai = [kelancaran, fashohah, tajwid].map((x) => NILAI_RUBRIK[x]).filter((x) => x !== undefined);
  if (!nilai.length) return null;
  return Math.round((nilai.reduce((a, b) => a + b, 0) / nilai.length) * 100) / 100;
}

/** Konsistensi: (1 − alpha / sesi tercatat) × 9,9. Izin & sakit dihitung hadir. */
export function skorKonsistensi(sesi) {
  if (!sesi || !sesi.jumlah) return null;
  const alpha = sesi.alpha || 0;
  return Math.round(((1 - alpha / sesi.jumlah) * BATAS) * 100) / 100;
}

/** Rubrik centang: Butir yang dicetang / total butir × 9,9. */
export function skorRubrik(centang, daftarButir) {
  const total = daftarButir?.length || 0;
  if (!total) return null;
  const count = daftarButir.filter((b) => centang?.[b]).length;
  return Math.round((count / total) * BATAS * 100) / 100;
}

/**
 * Hitung Nilai Proses dari komponen. Dimensi tanpa data → bobot dibagi ke dimensi lain.
 * @param {{kuantitas,kualitas,konsistensi,responsivitas,afektif}} skor
 * @param {object} bobot
 */
export function nilaiProses(skor, bobot = BOBOT_DEFAULT) {
  const b = { ...BOBOT_DEFAULT, ...(bobot || {}) };
  const kunci = Object.keys(b);
  const ada = kunci.filter((k) => skor[k] !== null && skor[k] !== undefined);
  if (!ada.length) return { nilai: null, tanpa: kunci.join(',') };
  const totalBobot = ada.reduce((s, k) => s + b[k], 0);
  const nilai = ada.reduce((s, k) => s + (skor[k] / totalBobot) * b[k], 0);
  return { nilai: bulat1(nilai), tanpa: kunci.filter((k) => !ada.includes(k)).join(',') };
}

/** Rt = (A + B + C) / 3. */
export function rt(setoran) {
  return Math.round(((setoran.a + setoran.b + setoran.c) / 3) * 100) / 100;
}

/** Penentuan nilai UHQ akhir. */
export function nilaiUhq({ rataRt, lulus, program, praUHQ, udzur, final }) {
  if (!final) return lulus ? bulat1(rataRt) : bulat1(rataRt);
  if (udzur) return { nilai: null, status: 'Ditunda' };
  if (lulus) return { nilai: bulat1(rataRt), status: 'Lulus' };
  const tabel = program === '30 Juz'
    ? { Selesai: 5.5, 'Belum Rolling': 5, 'Belum Target': 4.5 }
    : { Selesai: 5, 'Belum Rolling': 4, 'Belum Target': 3 };
  return { nilai: tabel[praUHQ] ?? tabel['Belum Target'], status: 'Tidak Lulus' };
}

export function gabungan(nilaiProsesNilai, nilaiUHQ, bobot = { uhq: 0.6, proses: 0.4 }) {
  if (nilaiProsesNilai === null || nilaiProsesNilai === undefined) return null;
  if (nilaiUHQ === null || nilaiUHQ === undefined) return null;
  return bulat1(bobot.uhq * nilaiUHQ + bobot.proses * nilaiProsesNilai);
}

/** Konversi target "JJ.HH" ke halaman kumulatif. */
export function targetKeHalaman(teks) {
  if (!teks) return null;
  const m = String(teks).match(/^(\d{1,2})\.(\d{1,2})$/);
  if (!m) return null;
  return juzKeHalaman(m[1], m[2]);
}
