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

export type PekanBmtk = { dari: string; sampai: string; label: string };

/** Geser tanggal `YYYY-MM-DD` sebanyak `jumlah` hari (boleh negatif). */
export function tambahHari(tanggal: string, jumlah: number): string {
	const d = new Date(`${String(tanggal).slice(0, 10)}T00:00:00Z`);
	if (!Number.isFinite(d.getTime())) return String(tanggal).slice(0, 10);
	d.setUTCDate(d.getUTCDate() + jumlah);
	return d.toISOString().slice(0, 10);
}

/** Label pekan baku, mis. "Pekan 05–10 Des 2026". */
export function labelPekanBmtk(dari: string, sampai: string): string {
	const a = bagianTanggal(dari);
	const b = bagianTanggal(sampai);
	if (!a || !b) return `Pekan ${dari} – ${sampai}`;
	const hariA = String(a.hari).padStart(2, '0');
	const hariB = String(b.hari).padStart(2, '0');
	if (a.tahun === b.tahun && a.bulan === b.bulan) {
		return `Pekan ${hariA}–${hariB} ${BULAN_SINGKAT[b.bulan - 1]} ${b.tahun}`;
	}
	return `Pekan ${hariA} ${BULAN_SINGKAT[a.bulan - 1]} ${a.tahun} – ${hariB} ${BULAN_SINGKAT[b.bulan - 1]} ${b.tahun}`;
}

/**
 * Pekan rekap BMTK baku: Sabtu sampai Kamis.
 * Jumat tidak termasuk; tanggal Jumat dipetakan ke pekan yang baru selesai.
 */
export function pekanBmtk(anchor: string = hariIniJakarta()): PekanBmtk {
	const teks = String(anchor || '').slice(0, 10);
	const aman = /^\d{4}-\d{2}-\d{2}$/.test(teks) ? teks : hariIniJakarta();
	const d = new Date(`${aman}T00:00:00Z`);
	if (!Number.isFinite(d.getTime())) return pekanBmtk(hariIniJakarta());
	const selisih = (d.getUTCDay() - 6 + 7) % 7;
	const dari = tambahHari(aman, -selisih);
	const sampai = tambahHari(dari, 5);
	return { dari, sampai, label: labelPekanBmtk(dari, sampai) };
}

/** Daftar pekan baku dari tanggal mulai sampai tanggal akhir (inklusif pekan yang memuatnya). */
export function daftarPekanBmtk(mulai: string, sampai: string): PekanBmtk[] {
	if (!mulai || !sampai) return [];
	const awal = pekanBmtk(mulai);
	const akhir = pekanBmtk(sampai);
	if (awal.dari > akhir.dari) return [];
	const hasil: PekanBmtk[] = [];
	let kursor = awal.dari;
	while (kursor <= akhir.dari) {
		hasil.push(pekanBmtk(kursor));
		kursor = tambahHari(kursor, 7);
	}
	return hasil;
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
