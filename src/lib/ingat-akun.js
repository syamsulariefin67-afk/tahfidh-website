/** Penyimpanan akun "Ingat saya" di perangkat pengguna (browser lokal). */
const KUNCI = 'ktf-akun-diingat';

export function bacaAkunDiingat() {
	if (typeof localStorage === 'undefined') return null;
	try {
		const mentah = localStorage.getItem(KUNCI);
		if (!mentah) return null;
		const data = JSON.parse(mentah);
		if (typeof data?.nia !== 'string' || typeof data?.password !== 'string') return null;
		if (!data.nia.trim() || !data.password) return null;
		return { nia: data.nia, password: data.password };
	} catch {
		return null;
	}
}

export function simpanAkunDiingat(nia, password) {
	if (typeof localStorage === 'undefined') return;
	try {
		localStorage.setItem(KUNCI, JSON.stringify({ nia: String(nia).trim(), password: String(password) }));
	} catch {
		// Penyimpanan browser tidak tersedia; login tetap berjalan.
	}
}

export function hapusAkunDiingat() {
	if (typeof localStorage === 'undefined') return;
	try {
		localStorage.removeItem(KUNCI);
	} catch {
		// Tidak ada yang perlu dilakukan.
	}
}

/** Samakan sandi tersimpan setelah pengguna mengganti sandinya. */
export function perbaruiSandiDiingat(nia, passwordBaru) {
	const tersimpan = bacaAkunDiingat();
	if (!tersimpan) return;
	if (tersimpan.nia.trim().toLowerCase() !== String(nia || '').trim().toLowerCase()) return;
	simpanAkunDiingat(tersimpan.nia, passwordBaru);
}
