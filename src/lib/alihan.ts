/**
 * Aturan tampilan dan pencocokan sesi untuk alihan kelompok.
 * Nilai `sesi` disimpan sebagai `pagi`, `sore`, atau `pagi,sore`.
 */

const LABEL_SESI_ALIHAN: Record<string, string> = {
	pagi: 'Pagi',
	sore: 'Sore',
	'pagi,sore': 'Pagi & Sore'
};

export function labelSesiAlihan(nilai: unknown, kosong = 'Pagi & Sore'): string {
	const kunci = String(nilai ?? '').trim();
	if (!kunci) return kosong;
	return LABEL_SESI_ALIHAN[kunci] || kosong;
}

/** Apakah alihan mencakup sesi yang diminta. Sesi kosong berarti semua sesi. */
export function sesiAlihanMencakup(nilai: unknown, sesi: unknown): boolean {
	if (!sesi) return true;
	return String(nilai || 'pagi,sore')
		.split(',')
		.map((item) => item.trim())
		.includes(String(sesi));
}

export type StatusWaktuAlihan = 'Berlangsung' | 'Terjadwal' | 'Berakhir' | 'Selesai';

/** Status berdasarkan tanggal, bukan hanya kolom status di database. */
export function statusWaktuAlihan(
	item: { status?: unknown; mulai?: unknown; selesai?: unknown },
	hariIni: string
): StatusWaktuAlihan {
	if (String(item.status || '') !== 'Aktif') return 'Selesai';
	if (String(item.mulai || '') > hariIni) return 'Terjadwal';
	if (String(item.selesai || '') < hariIni) return 'Berakhir';
	return 'Berlangsung';
}
