import { api } from '#lib/api.js';

export type BatasTanggal = { min: string; max: string };

/** Rentang kalender (YYYY-MM-DD) untuk nama tahun ajaran seperti 2026/2027. */
export function rentangTahunAjaran(nama: string | null | undefined): BatasTanggal | null {
	const cocok = /^(\d{4})\s*\/\s*(\d{4})$/.exec(String(nama || '').trim());
	if (!cocok) return null;
	return { min: `${cocok[1]}-01-01`, max: `${cocok[2]}-12-31` };
}

let cache: BatasTanggal | null = null;

/** Batas tanggal dari tahun ajaran yang sedang aktif, dimuat sekali per sesi halaman. */
export async function batasTahunAktif(): Promise<BatasTanggal | null> {
	if (cache) return cache;
	try {
		const years = (await api('/master/tahun')) as Array<{ nama: string; status: string }>;
		const aktif = years.find((tahun) => tahun.status === 'Aktif');
		cache = rentangTahunAjaran(aktif?.nama);
	} catch {
		// Abaikan; validasi server tetap berlaku.
	}
	return cache;
}
