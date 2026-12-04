import { redirect } from '@sveltejs/kit';
import { migrasi } from '#lib/server/ketahfidhan/db/index.js';
import { dalamAntrean } from '#lib/server/ketahfidhan/db/queue.js';
import { akunDariToken, semuaPeran } from '#lib/server/ketahfidhan/lib/auth.js';
import { COOKIE_SESSI } from '#lib/server/ketahfidhan/lib/konstanta.js';

export function load({ cookies }) {
	return dalamAntrean(() => {
		migrasi();
		const akun = akunDariToken(cookies.get(COOKIE_SESSI));
		if (!akun) redirect(303, '/login');
		if (akun.must_change_password) redirect(303, '/ganti-sandi');
		return {
			user: {
				id: akun.id,
				orang_id: akun.orang_id,
				username: akun.username,
				nama: akun.nama,
				email: akun.email,
				telepon: akun.telepon,
				peran: semuaPeran(akun.id)
			}
		};
	});
}
