/**
 * Aturan target rolling Mursyid.
 *
 * Urutan posisi hafalan mengikuti grading: Juz 30 (halaman 1–20) lebih dulu,
 * lalu Juz 1–29 (masing-masing 20 halaman). Target rolling hanya boleh berada
 * di halaman 5, 10, 15, atau 20, melewati rolling/acuan terakhir, dan tidak
 * melebihi hafalan santri saat ini.
 */

export const HALAMAN_TARGET_ROLLING = [5, 10, 15, 20];

/** Posisi kumulatif 1–600 untuk Juz/Halaman hafalan. */
export function posisiHalamanRolling(juz, halaman) {
	const j = Number(juz);
	const h = Number(halaman);
	if (!Number.isInteger(j) || !Number.isInteger(h) || h < 1 || h > 20) return 0;
	if (j === 30) return h;
	if (j >= 1 && j <= 29) return 21 + (j - 1) * 20 + (h - 1);
	return 0;
}

/** Ubah posisi kumulatif 1–600 kembali menjadi Juz/Halaman. */
export function halamanDariPosisiRolling(posisi) {
	const n = Math.min(Math.max(Math.round(Number(posisi) || 0), 0), 600);
	if (!n) return null;
	if (n <= 20) return { juz: 30, halaman: n };
	const sisa = n - 20;
	return {
		juz: Math.min(29, Math.floor((sisa - 1) / 20) + 1),
		halaman: ((sisa - 1) % 20) + 1
	};
}

/** Apakah halaman merupakan titik target rolling yang sah (5/10/15/20). */
export function halamanTargetRollingSah(halaman) {
	return HALAMAN_TARGET_ROLLING.includes(Number(halaman));
}

/**
 * Target rolling sah bila berada di halaman 5/10/15/20, melewati acuan
 * (rolling lulus terakhir), dan tidak melebihi hafalan santri saat ini.
 */
export function targetRollingSah(juz, halaman, acuan, hafalan) {
	if (!halamanTargetRollingSah(halaman)) return false;
	const posisi = posisiHalamanRolling(juz, halaman);
	if (!posisi) return false;
	const batasAcuan = Math.max(0, Number(acuan) || 0);
	const batasHafalan = Math.max(0, Number(hafalan) || 0);
	return posisi > batasAcuan && posisi <= batasHafalan;
}

/** Semua target sah dari posisi acuan sampai batas hafalan, urut posisi. */
export function daftarTargetRolling(acuan, hafalan) {
	const mulai = Math.max(0, Math.floor(Number(acuan) || 0)) + 1;
	const selesai = Math.min(600, Math.floor(Number(hafalan) || 0));
	const hasil = [];
	for (let posisi = mulai; posisi <= selesai; posisi++) {
		const bagian = halamanDariPosisiRolling(posisi);
		if (bagian && halamanTargetRollingSah(bagian.halaman)) hasil.push({ ...bagian, posisi });
	}
	return hasil;
}

/** Titik target halaman 5/10/15/20 pertama setelah acuan. */
export function targetRollingBerikutnya(acuan) {
	const mulai = Math.max(0, Math.floor(Number(acuan) || 0)) + 1;
	for (let posisi = mulai; posisi <= 600; posisi++) {
		const bagian = halamanDariPosisiRolling(posisi);
		if (bagian && halamanTargetRollingSah(bagian.halaman)) return { ...bagian, posisi };
	}
	return null;
}
