/**
 * Katalog menu aplikasi dan aturan akses bawaan.
 * Dipakai bersama oleh AppShell (navigasi) dan pengaturan Hak Akses.
 * Super Admin selalu dianggap boleh; karena itu daftar peran di sini tidak
 * pernah memuat "super_admin".
 */

export const PERAN_MATRIKS = [
	'admin',
	'sekretaris',
	'operator',
	'mudir_aam',
	'mudir_ketahfidhan',
	'mursyid',
	'muhaffidh'
];

export const PERAN_LABEL = {
	admin: 'Admin',
	sekretaris: 'Sekretaris',
	operator: 'Operator',
	mudir_aam: 'Mudir Aam',
	mudir_ketahfidhan: 'Mudir Ketahfidhan',
	mursyid: 'Mursyid',
	muhaffidh: 'Muhaffidh',
	// Dipakai untuk menampilkan peran aktif; tidak ikut matriks Hak Akses.
	super_admin: 'Super Admin'
};

export const MENU_GROUPS = [
	{
		title: 'Utama',
		items: [{ id: 'beranda', name: 'Beranda', href: '/app/beranda', icon: '⌂', peran: [], terkunci: 'semua' }]
	},
	{
		title: 'Data Master',
		items: [
			{ id: 'pengguna', name: 'Pengguna', href: '/app/pengguna', icon: '◍', alias: ['/app/asatidz', '/app/staf', '/app/data-induk'], peran: ['admin', 'sekretaris'] },
			{ id: 'santri', name: 'Santri', href: '/app/santri', icon: '◎', peran: ['admin', 'sekretaris'] },
			{ id: 'kelompok', name: "Kelompok Tasmi'", href: '/app/kelompok', icon: '▦', peran: ['admin', 'sekretaris'] }
		]
	},
	{
		title: 'Kegiatan',
		items: [
			{ id: 'setoran', name: 'Setoran Harian', href: '/app/setoran', icon: '✎', peran: ['admin', 'sekretaris', 'muhaffidh'] },
			{ id: 'roling', name: 'Roling Mursyid', href: '/app/roling', icon: '↗', peran: ['admin', 'mursyid'] },
			{ id: 'pantau', name: 'Pantau Input', href: '/app/pantau', icon: '◷', peran: ['admin', 'sekretaris', 'operator'] },
			{ id: 'rekap', name: 'Rekap BMTK', href: '/app/rekap', icon: '◉', peran: ['admin', 'sekretaris', 'operator'] },
			{ id: 'alihkan', name: 'Alihkan', href: '/app/alihkan', icon: '⇄', peran: ['admin', 'sekretaris', 'operator'] }
		]
	},
	{
		title: 'Pengaturan',
		items: [
			{ id: 'pengaturan', name: 'Pengaturan', href: '/app/pengaturan', icon: '⚑', peran: ['admin', 'sekretaris'] },
			{ id: 'hak-akses', name: 'Hak Akses', href: '/app/hak-akses', icon: '⚿', peran: [], terkunci: 'super_admin' },
			{ id: 'log-perubahan', name: 'Log Perubahan', href: '/app/log-perubahan', icon: '≡', peran: [], terkunci: 'super_admin' },
			{ id: 'akun', name: 'Akun Saya', href: '/app/akun', icon: '☺', peran: [], terkunci: 'semua' },
			{ id: 'tahun', name: 'Periode & Kalender', href: '/app/tahun', icon: '▤', peran: ['admin', 'sekretaris'] },
			{ id: 'tutup-mid', name: 'Tutup Mid', href: '/app/tutup-mid', icon: '▣', peran: ['muhaffidh', 'admin'], segera: true },
			{ id: 'koreksi', name: 'Koreksi Input', href: '/app/koreksi', icon: '⇄', peran: ['admin', 'sekretaris'] },
			{ id: 'diagnosa', name: 'Diagnosa', href: '/app/diagnosa', icon: '⌕', peran: ['admin'], segera: true }
		]
	},
	{
		title: 'UHQ',
		items: [
			{ id: 'uhq', name: 'UHQ', href: '/app/uhq', icon: '❖', peran: ['sekretaris', 'operator', 'admin'], segera: true },
			{ id: 'uhq-nonformal', name: 'UHQ Non-Formal', href: '/app/uhq-nonformal', icon: '❖', peran: ['sekretaris', 'admin'], segera: true },
			{ id: 'target-uhq', name: 'Target UHQ', href: '/app/target-uhq', icon: '✓', peran: ['sekretaris', 'admin'], segera: true },
			{ id: 'hasil-uhq', name: 'Hasil UHQ', href: '/app/hasil-uhq', icon: '▣', peran: ['sekretaris', 'admin'], segera: true }
		]
	},
	{
		title: 'Raport Ketahfidhan',
		items: [
			{ id: 'rubrik', name: 'Rubrik Mid', href: '/app/rubrik', icon: '☑', peran: ['muhaffidh', 'admin', 'sekretaris'], segera: true },
			{ id: 'target', name: 'Target Santri', href: '/app/target', icon: '✓', peran: ['admin', 'sekretaris'], segera: true },
			{ id: 'hasil', name: 'Hasil Periode', href: '/app/hasil', icon: '▣', peran: ['admin', 'sekretaris', 'mudir_aam', 'mudir_ketahfidhan'], segera: true },
			{ id: 'raport', name: 'Raport Ketahfidhan', href: '/app/raport', icon: '▤', peran: ['admin', 'sekretaris', 'mudir_aam', 'mudir_ketahfidhan'], segera: true },
			{ id: 'evaluasi', name: 'Evaluasi', href: '/app/evaluasi', icon: '∿', peran: PERAN_MATRIKS, segera: true }
		]
	}
];

export const MENU_ITEMS = MENU_GROUPS.flatMap((group) => group.items);
export const MENU_BY_ID = Object.fromEntries(MENU_ITEMS.map((item) => [item.id, item]));

/** Menu yang boleh diatur pada halaman Hak Akses. */
export const MENU_KONFIGURASI = MENU_ITEMS.filter((item) => !item.terkunci && !item.segera);

/** Nilai bawaan hak akses menu (tanpa super_admin). */
export const MENU_BAWAAN = Object.fromEntries(
	MENU_KONFIGURASI.map((item) => [item.id, [...(item.peran.length ? item.peran : PERAN_MATRIKS)]])
);

/** Menu yang tampil untuk daftar peran, memakai aturan bawaan (tanpa konfigurasi). */
export function idMenuBawaan(peran) {
	const superAdmin = peran.includes('super_admin');
	return MENU_ITEMS.filter((item) => {
		if (superAdmin) return true;
		if (item.terkunci === 'semua') return true;
		if (item.terkunci === 'super_admin') return false;
		if (item.segera) return false;
		const daftar = item.peran.length ? item.peran : PERAN_MATRIKS;
		return daftar.some((kode) => peran.includes(kode));
	}).map((item) => item.id);
}

/** Cocokkan path aplikasi dengan menu, abaikan garis miring di akhir. */
export function menuUntukPath(pathname) {
	const bersih = pathname.replace(/\/+$/, '') || '/';
	return MENU_ITEMS.find((item) => item.href === bersih || item.alias?.includes(bersih)) || null;
}
