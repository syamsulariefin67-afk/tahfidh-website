/**
 * Utilitas tanggal Indonesia.
 * Tanggal aplikasi disimpan sebagai teks `YYYY-MM-DD`; fungsi di sini
 * mengubahnya menjadi tampilan Indonesia yang selalu menyertakan nama hari.
 */

export const NAMA_HARI = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const NAMA_BULAN = [
	'Januari',
	'Februari',
	'Maret',
	'April',
	'Mei',
	'Juni',
	'Juli',
	'Agustus',
	'September',
	'Oktober',
	'November',
	'Desember'
];
const BULAN_SINGKAT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

type BagianTanggal = { tahun: number; bulan: number; hari: number };

function bagianTanggal(value: unknown): BagianTanggal | null {
	const teks = String(value ?? '').trim().slice(0, 10);
	const cocok = /^(\d{4})-(\d{2})-(\d{2})$/.exec(teks);
	if (!cocok) return null;
	const tahun = Number(cocok[1]);
	const bulan = Number(cocok[2]);
	const hari = Number(cocok[3]);
	if (bulan < 1 || bulan > 12 || hari < 1 || hari > 31) return null;
	return { tahun, bulan, hari };
}

function nomorHari({ tahun, bulan, hari }: BagianTanggal) {
	return new Date(Date.UTC(tahun, bulan - 1, hari)).getUTCDay();
}

/** Tanggal lokal hari ini dalam format YYYY-MM-DD. */
export function tanggalKey(value: Date = new Date()): string {
	const lokal = new Date(value.getTime() - value.getTimezoneOffset() * 60_000);
	return lokal.toISOString().slice(0, 10);
}

/** Tanggal hari ini menurut zona waktu perangkat. */
export function hariIni(): string {
	return tanggalKey(new Date());
}

/** Tanggal hari ini menurut WIB (Asia/Jakarta); selaras dengan validasi server. */
export function hariIniJakarta(): string {
	return new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Asia/Jakarta',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(new Date());
}

/** "Senin, 9 Desember 2026" — format utama aplikasi. */
export function formatTanggal(value: unknown, opsi: { hari?: boolean; singkat?: boolean } = {}): string {
	const bagian = bagianTanggal(value);
	if (!bagian) return '—';
	const namaHari = NAMA_HARI[nomorHari(bagian)];
	const namaBulan = opsi.singkat ? BULAN_SINGKAT[bagian.bulan - 1] : NAMA_BULAN[bagian.bulan - 1];
	const inti = `${String(bagian.hari).padStart(2, '0')} ${namaBulan} ${bagian.tahun}`;
	if (opsi.hari === false) return inti;
	return `${opsi.singkat ? namaHari.slice(0, 3) : namaHari}, ${inti}`;
}

/** "Senin, 9 Desember 2026". */
export function formatTanggalPanjang(value: unknown): string {
	return formatTanggal(value);
}

/** "Sen, 9 Des 2026" — untuk sel tabel yang sempit. */
export function formatTanggalSingkat(value: unknown): string {
	return formatTanggal(value, { singkat: true });
}

/** "Desember 2026" dari nilai YYYY-MM atau YYYY-MM-DD. */
export function formatBulan(value: unknown): string {
	const teks = String(value ?? '').trim();
	const cocok = /^(\d{4})-(\d{2})/.exec(teks);
	if (!cocok) return '—';
	const bulan = Number(cocok[2]);
	if (bulan < 1 || bulan > 12) return '—';
	return `${NAMA_BULAN[bulan - 1]} ${cocok[1]}`;
}

/** "Des 2026" — versi ringkas nama bulan. */
export function formatBulanSingkat(value: unknown): string {
	const teks = String(value ?? '').trim();
	const cocok = /^(\d{4})-(\d{2})/.exec(teks);
	if (!cocok) return '—';
	const bulan = Number(cocok[2]);
	if (bulan < 1 || bulan > 12) return '—';
	return `${BULAN_SINGKAT[bulan - 1]} ${cocok[1]}`;
}
