/** Penyimpanan akun "Ingat saya" di perangkat pengguna (browser lokal). */
const KUNCI = 'ktf-akun-diingat';

export function bacaAkunDiingat() {
	if (typeof localStorage === 'undefined') return null;
	try {
		const mentah = localStorage.getItem(KUNCI);
		if (!mentah) return null;
		const data = JSON.parse(mentah);
		if (typeof data?.username !== 'string' || typeof data?.password !== 'string') return null;
		if (!data.username.trim() || !data.password) return null;
		return { username: data.username, password: data.password };
	} catch {
		return null;
	}
}

export function simpanAkunDiingat(username, password) {
	if (typeof localStorage === 'undefined') return;
	try {
		localStorage.setItem(KUNCI, JSON.stringify({ username: String(username).trim(), password: String(password) }));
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
export function perbaruiSandiDiingat(username, passwordBaru) {
	const tersimpan = bacaAkunDiingat();
	if (!tersimpan) return;
	if (tersimpan.username.trim().toLowerCase() !== String(username || '').trim().toLowerCase()) return;
	simpanAkunDiingat(tersimpan.username, passwordBaru);
}
