/**
 * Aturan urutan posisi hafalan: Juz 30 (halaman 1–20) lebih dulu, lalu Juz 1–29.
 * Satu juz = 20 halaman.
 */
export function juzKeHalaman(juz, halaman) {
	const j = Number(juz);
	const h = Number(halaman);
	if (!Number.isInteger(j) || !Number.isInteger(h) || h < 1 || h > 20) return null;
	if (j === 30) return h;
	if (j >= 1 && j <= 29) return 21 + (j - 1) * 20 + (h - 1);
	return null;
}

/**
 * Posisi hafalan ke teks Juz.Hal, mengikuti urutan Juz 30 lalu Juz 1–29.
 */
export function formatPosisiHalaman(nilai) {
	const n = Math.min(Math.max(Math.round(Number(nilai) || 0), 0), 600);
	if (!n) return '—';
	if (n <= 20) return `30.${String(n).padStart(2, '0')}`;
	const sisa = n - 20;
	const juz = Math.min(29, Math.floor((sisa - 1) / 20) + 1);
	const halaman = juz === 29 && sisa > 580 ? 20 : ((sisa - 1) % 20) + 1;
	return `${juz}.${String(halaman).padStart(2, '0')}`;
}

/**
 * Uraikan teks rentang murojaah "Juz.Hal - Juz.Hal" menjadi empat bagian
 * (juz awal, halaman awal, juz akhir, halaman akhir) untuk kotak isian.
 * Teks yang tidak dikenali menghasilkan keempat bagian kosong.
 */
export function uraikanRentangMurojaah(teks) {
	const kosong = { juzAwal: '', halAwal: '', juzAkhir: '', halAkhir: '' };
	const cocok = String(teks ?? '').trim().match(/^(\d{1,2})\.(\d{1,2})\s*-\s*(\d{1,2})\.(\d{1,2})$/);
	if (!cocok) return kosong;
	return {
		juzAwal: String(Number(cocok[1])),
		halAwal: String(Number(cocok[2])),
		juzAkhir: String(Number(cocok[3])),
		halAkhir: String(Number(cocok[4]))
	};
}

/**
 * Gabungkan empat kotak isian menjadi teks rentang "Juz.Hal - Juz.Hal".
 * Semua kotak kosong berarti tidak ada murojaah; bila hanya sebagian terisi
 * dianggap belum lengkap dan dikembalikan pesan galatnya.
 */
export function gabungRentangMurojaah(juzAwal, halAwal, juzAkhir, halAkhir) {
	const bagian = [juzAwal, halAwal, juzAkhir, halAkhir].map((nilai) => String(nilai ?? '').trim());
	if (bagian.every((nilai) => !nilai)) return { teks: '', galat: '' };
	if (bagian.some((nilai) => !nilai))
		return { teks: '', galat: 'Lengkapi keempat kotak murojaah (Juz dan Halaman awal sampai akhir), atau kosongkan semuanya.' };
	const [ja, ha, jk, hk] = bagian;
	const teks = `${ja}.${ha.padStart(2, '0')} - ${jk}.${hk.padStart(2, '0')}`;
	return { teks, galat: '' };
}

/**
 * Periksa teks rentang murojaah "Juz.Hal - Juz.Hal".
 * Rentang harus maju menurut urutan hafalan, misalnya 30.19 - 1.05 valid,
 * sedangkan 30.11 - 30.09 terbalik dan ditolak.
 *
 * Bila `batasHalaman` diisi (posisi hafalan santri), halaman sampai tidak boleh
 * melebihi hafalan tersebut.
 *
 * @returns {string} pesan galat, atau '' bila kosong/valid.
 */
export function pesanRentangMurojaah(teks, batasHalaman = null) {
	const nilai = String(teks ?? '').trim();
	if (!nilai) return '';
	const cocok = nilai.match(/^(\d{1,2})\.(\d{2})\s*-\s*(\d{1,2})\.(\d{2})$/);
	if (!cocok) return 'Format murojaah harus seperti 1.01 - 1.05 (juz.halaman - juz.halaman).';
	const dari = juzKeHalaman(cocok[1], cocok[2]);
	const sampai = juzKeHalaman(cocok[3], cocok[4]);
	if (dari === null || sampai === null) return 'Juz atau halaman murojaah tidak valid.';
	if (sampai < dari)
		return `Rentang murojaah terbalik (${nilai}). Halaman sampai harus setelah halaman dari. Urutan hafalan: Juz 30 lebih dulu, lalu Juz 1–29; contoh benar 30.19 - 1.05.`;
	if (batasHalaman !== null && batasHalaman !== undefined && Number.isFinite(Number(batasHalaman))) {
		const batas = Math.max(0, Math.round(Number(batasHalaman)));
		if (sampai > batas)
			return `Murojaah melebihi hafalan santri (${nilai}). Batas hafalan saat ini ${formatPosisiHalaman(batas)}; gunakan rentang di dalam hafalan, contoh ${formatPosisiHalaman(Math.max(1, batas - 4))} - ${formatPosisiHalaman(batas)}.`;
	}
	return '';
}
