import { expect, test } from '@playwright/test';

test('pengunjung diarahkan ke halaman login', async ({ page }) => {
	await page.goto('/');
	await expect(page).toHaveURL(/\/login$/);
	await expect(page.getByRole('heading', { name: 'Selamat datang' })).toBeVisible();
	await expect(page.getByLabel('Akun pengguna')).toBeVisible();
	await expect(page.locator('#login-password')).toBeVisible();
});

const menuRoutes = [
	'/app/beranda', '/app/data-induk', '/app/asatidz', '/app/pengguna', '/app/santri', '/app/kelompok',
	'/app/setoran', '/app/roling', '/app/pantau', '/app/rekap', '/app/alihkan',
	'/app/pengaturan', '/app/akun', '/app/tahun', '/app/tutup-mid', '/app/koreksi',
	'/app/diagnosa', '/app/uhq', '/app/uhq-nonformal', '/app/target-uhq',
	'/app/hasil-uhq', '/app/rubrik', '/app/target', '/app/hasil', '/app/raport', '/app/evaluasi',
	'/app/log-perubahan'
];

for (const route of menuRoutes) {
	test(`${route} meminta sesi login`, async ({ page }) => {
		await page.goto(route);
		await expect(page).toHaveURL(/\/login$/);
		await expect(page.getByRole('heading', { name: 'Selamat datang' })).toBeVisible();
	});
}
