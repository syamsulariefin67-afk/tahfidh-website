import { redirect } from '@sveltejs/kit';
import { get, migrasi } from '#lib/server/ketahfidhan/db/index.js';
import { dalamAntrean } from '#lib/server/ketahfidhan/db/queue.js';
import { akunDariToken, peranEfektif, semuaPeran } from '#lib/server/ketahfidhan/lib/auth.js';
import { COOKIE_SESSI } from '#lib/server/ketahfidhan/lib/konstanta.js';
import { bolehAksesHalaman, idMenuAkses, nilaiAksesMenu } from '#lib/server/ketahfidhan/lib/akses-menu.js';

export function load({ cookies, url }) {
	return dalamAntrean(() => {
		migrasi();
		const akun = akunDariToken(cookies.get(COOKIE_SESSI));
		if (!akun) redirect(303, '/login');
		if (akun.must_change_password) redirect(303, '/ganti-sandi');
		const peran = peranEfektif(akun);
		const akses = nilaiAksesMenu();
		// Menu yang tidak diizinkan tidak bisa dibuka lewat URL langsung.
		if (!bolehAksesHalaman(peran, url.pathname, akses)) redirect(303, '/app/beranda');
		return {
			user: {
				id: akun.id,
				orang_id: akun.orang_id,
				username: akun.username,
				nama: akun.nama,
				email: akun.email,
				telepon: akun.telepon,
				// Penanda versi foto; isi gambar diambil lewat endpoint avatar.
				foto_versi: get('SELECT updated_at FROM foto_profil WHERE orang_id = ?', [akun.orang_id])?.updated_at || null,
				peran,
				peran_aktif: peran[0] || null,
				semua_peran: semuaPeran(akun.id),
				menu_akses: idMenuAkses(peran, akses)
			}
		};
	});
}
