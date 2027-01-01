<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { api } from '#lib/api.js';
	import { toast } from '#lib/toast.js';
	import { MENU_GROUPS, MENU_KONFIGURASI, MENU_BAWAAN, PERAN_MATRIKS, PERAN_LABEL } from '#lib/menu-akses.js';
	import Button from '../ui/Button.svelte';
	import SkeletonTabel from '../ui/SkeletonTabel.svelte';

	// Hanya menu yang benar-benar bisa diatur: bukan menu terkunci dan bukan menu segera.
	const grupMenu = MENU_GROUPS
		.map((group) => ({ ...group, items: group.items.filter((item) => MENU_KONFIGURASI.some((menu) => menu.id === item.id)) }))
		.filter((group) => group.items.length);

	let akses = $state<Record<string, string[]>>({});
	let awal = $state('');
	let memuat = $state(true);
	let menyimpan = $state(false);
	let errorMessage = $state('');
	let notice = $state('');
	$effect(() => { if (notice) { const pesan = notice; notice = ''; toast.success(pesan); } });
	$effect(() => { if (errorMessage) { const pesan = errorMessage; errorMessage = ''; toast.error(pesan); } });

	/** Samakan bentuk data: urutan menu dan peran mengikuti katalog. */
	function rapikan(nilai: any): Record<string, string[]> {
		const hasil: Record<string, string[]> = {};
		for (const menu of MENU_KONFIGURASI) {
			const daftar = nilai?.[menu.id];
			hasil[menu.id] = Array.isArray(daftar)
				? PERAN_MATRIKS.filter((kode) => daftar.includes(kode))
				: [...MENU_BAWAAN[menu.id]];
		}
		return hasil;
	}

	const jumlahAktif = $derived(Object.values(akses).reduce((total, daftar) => total + daftar.length, 0));
	const belumDisimpan = $derived(Boolean(awal) && JSON.stringify(akses) !== awal);

	onMount(async () => {
		try {
			akses = rapikan(await api('/master/akses-menu'));
			awal = JSON.stringify(akses);
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Hak akses menu belum dapat dimuat.';
		} finally {
			memuat = false;
		}
	});

	function boleh(menuId: string, kode: string) {
		return (akses[menuId] || []).includes(kode);
	}

	function ubah(menuId: string, kode: string, aktif: boolean) {
		const daftar = new Set(akses[menuId] || []);
		if (aktif) daftar.add(kode);
		else daftar.delete(kode);
		akses = { ...akses, [menuId]: PERAN_MATRIKS.filter((item) => daftar.has(item)) };
		notice = '';
		errorMessage = '';
	}

	/** Klik nama menu: pilih seluruh peran bila belum semua, atau kosongkan semuanya. */
	function aturMenuSemua(menuId: string) {
		const semua = PERAN_MATRIKS.every((kode) => boleh(menuId, kode));
		akses = { ...akses, [menuId]: semua ? [] : [...PERAN_MATRIKS] };
		notice = '';
		errorMessage = '';
	}

	function kembalikanBawaan() {
		akses = rapikan(MENU_BAWAAN);
		notice = 'Nilai bawaan dimuat. Tekan Simpan untuk menerapkan.';
		errorMessage = '';
	}

	async function simpan() {
		menyimpan = true;
		errorMessage = '';
		notice = '';
		try {
			akses = rapikan(await api('/master/akses-menu', { method: 'PUT', body: akses }));
			awal = JSON.stringify(akses);
			// Muat ulang menu sidebar agar langsung mengikuti konfigurasi baru.
			await invalidateAll();
			notice = 'Hak akses menu disimpan.';
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Hak akses menu belum dapat disimpan.';
		} finally {
			menyimpan = false;
		}
	}
</script>

<div class="hak-layout">
	<div class="hak-header">
		<div>
			<h2 class="text-xl font-semibold text-white">Hak Akses Menu</h2>
			<p class="mt-1 text-sm text-white">Atur menu yang boleh dibuka setiap peran. Perubahan berlaku untuk semua pengguna dengan peran tersebut.</p>
		</div>
		<div class="hak-header-aksi">
			{#if belumDisimpan}<span class="hak-dirty">Belum disimpan</span>{/if}
			<Button variant="secondary" type="button" onclick={kembalikanBawaan} disabled={memuat || menyimpan}>Kembalikan bawaan</Button>
			<Button type="button" onclick={simpan} disabled={memuat || menyimpan || !belumDisimpan}>{menyimpan ? 'Menyimpan…' : 'Simpan'}</Button>
		</div>
	</div>


	<section class="hak-card" aria-busy={memuat}>
		<header class="hak-head">
			<div class="hak-judul">
				<span class="hak-ikon" aria-hidden="true">⚿</span>
				<div>
					<h3>Matriks hak akses</h3>
					<p>Klik kotak untuk memberi akses. Klik nama menu untuk memilih atau mengosongkan seluruh peran.</p>
				</div>
			</div>
			<div class="hak-head-aksi">
				<span class="hak-chip">{MENU_KONFIGURASI.length} menu</span>
				<span class="hak-chip">{jumlahAktif} akses aktif</span>
			</div>
		</header>

		<div class="hak-isi">
			{#if memuat}
				<div class="hak-kosong"><SkeletonTabel baris={6} kolom={4} /></div>
			{:else}
				<div class="hak-tabel">
					<div class="hak-kepala">
						<span class="hak-kepala-menu">Menu</span>
						{#each PERAN_MATRIKS as kode}
							<span class="hak-kepala-peran" title={PERAN_LABEL[kode]}>{PERAN_LABEL[kode]}</span>
						{/each}
					</div>

					{#each grupMenu as group}
						<div class="hak-grup">{group.title}</div>
						{#each group.items as menu}
							{@const semua = PERAN_MATRIKS.every((kode) => boleh(menu.id, kode))}
							<div class="hak-baris">
								<button type="button" class="hak-menu" class:semua onclick={() => aturMenuSemua(menu.id)} title={`Pilih atau kosongkan semua peran untuk ${menu.name}`}>
									<span class="hak-menu-ikon" aria-hidden="true">{menu.icon}</span>
									<span class="hak-menu-nama">{menu.name}</span>
								</button>
								{#each PERAN_MATRIKS as kode}
									<label class="hak-kotak" title={`${menu.name} · ${PERAN_LABEL[kode]}`}>
										<input
											type="checkbox"
											checked={boleh(menu.id, kode)}
											aria-label={`${menu.name} untuk ${PERAN_LABEL[kode]}`}
											onchange={(event) => ubah(menu.id, kode, event.currentTarget.checked)}
										/>
										<span class="hak-tanda" aria-hidden="true">✓</span>
									</label>
								{/each}
							</div>
						{/each}
					{/each}
				</div>
			{/if}
		</div>

		<footer class="hak-kaki">
			<p><strong>Super Admin selalu memiliki akses penuh</strong> ke semua menu, fitur, dan data, tanpa perlu dicentang di sini.</p>
			<p>Beranda dan Akun Saya terbuka untuk semua peran. Menu yang belum aktif tidak ditampilkan pada matriks dan hanya terlihat oleh Super Admin.</p>
		</footer>
	</section>
</div>

<style>
	.hak-layout { display: flex; flex-direction: column; gap: var(--ds-section-gap, 16px); min-height: 0; }
	.hak-header { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 8px 16px; flex: 0 0 auto; }
	.hak-header-aksi { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
	.hak-dirty {
		padding: 3px 10px;
		border-radius: var(--ds-radius-badge, 999px);
		background: #fff4d6;
		color: #8a6100;
		font-size: 11px;
		font-weight: 600;
	}
	.hak-pesan {
		margin: 0;
		padding: 9px 12px;
		border: 1px solid #bfe3cb;
		background: #eefaf2;
		color: #0a5c2e;
		font-size: 12.5px;
		font-weight: 600;
		flex: 0 0 auto;
	}
	.hak-pesan-galat { border-color: #f0c4cb; background: #fff5f6; color: #b4233b; }

	.hak-card {
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-height: 0;
		overflow: hidden;
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-card, 0);
		background: var(--color-paper);
	}
	.hak-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 14px;
		padding: 12px 16px;
		border-bottom: 1px solid var(--color-line);
		flex: 0 0 auto;
	}
	.hak-judul { display: flex; align-items: center; gap: 12px; min-width: 0; }
	.hak-judul > div { min-width: 0; }
	.hak-ikon {
		display: grid;
		place-items: center;
		width: 38px;
		height: 38px;
		flex-shrink: 0;
		border-radius: var(--ds-radius-control, 0);
		background: #e5f5e9;
		color: var(--color-leaf);
		font-size: 18px;
	}
	.hak-judul h3 { margin: 0; color: var(--color-ink); font-size: var(--ds-font-h3, 16px); font-weight: 600; line-height: 1.25; }
	.hak-judul p { margin: 2px 0 0; color: var(--color-muted); font-size: 12px; line-height: 1.4; }
	.hak-head-aksi { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-left: auto; }
	.hak-chip {
		display: inline-flex;
		align-items: center;
		padding: 3px 10px;
		border-radius: var(--ds-radius-badge, 999px);
		background: var(--color-cream);
		color: var(--color-muted);
		font-size: 11px;
		font-weight: 600;
	}

	.hak-isi { flex: 1 1 auto; min-height: 0; overflow: auto; }
	.hak-tabel { min-width: 760px; }
	.hak-kepala,
	.hak-baris {
		display: grid;
		grid-template-columns: minmax(190px, 1.5fr) repeat(7, minmax(72px, 1fr));
		align-items: center;
	}
	.hak-kepala {
		position: sticky;
		top: 0;
		z-index: 3;
		background: var(--color-cream);
		border-bottom: 1px solid var(--color-line);
	}
	.hak-kepala > span {
		padding: 9px 6px;
		color: var(--color-muted);
		font-size: 10.5px;
		font-weight: 700;
		line-height: 1.2;
		letter-spacing: 0.02em;
		text-align: center;
	}
	.hak-kepala-menu { text-align: left !important; padding-left: 14px !important; text-transform: uppercase; }
	.hak-kepala-peran { white-space: normal; overflow-wrap: anywhere; }
	.hak-grup {
		padding: 6px 14px;
		border-bottom: 1px solid var(--color-line);
		background: var(--color-cream);
		color: var(--color-muted);
		font-size: 10px;
		font-weight: 750;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.hak-baris { border-bottom: 1px solid var(--color-line); }
	.hak-baris:last-child { border-bottom: 0; }
	.hak-baris:hover { background: #f7fbf8; }
	.hak-menu {
		position: sticky;
		left: 0;
		z-index: 1;
		display: inline-flex !important;
		align-items: center;
		gap: 9px;
		justify-content: flex-start;
		height: 42px !important;
		min-height: 42px !important;
		padding: 0 14px !important;
		border: 0 !important;
		border-radius: 0 !important;
		background: var(--color-paper) !important;
		color: var(--color-ink) !important;
		font-size: 12.5px !important;
		font-weight: 600;
		text-align: left;
		cursor: pointer;
	}
	.hak-baris:hover .hak-menu { background: #f7fbf8 !important; }
	.hak-menu.semua { color: var(--color-leaf) !important; }
	.hak-menu-ikon {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		flex-shrink: 0;
		border-radius: 50%;
		background: var(--color-cream);
		color: var(--color-muted);
		font-size: 11px;
	}
	.hak-menu.semua .hak-menu-ikon { background: #e5f5e9; color: var(--color-leaf); }
	.hak-menu-nama { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.hak-kotak {
		position: relative;
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		margin: 4px auto;
		border: 1px solid var(--color-line);
		border-radius: 4px;
		background: var(--color-paper);
		cursor: pointer;
		transition: background 0.12s ease, border-color 0.12s ease;
	}
	.hak-kotak:hover { border-color: var(--color-leaf); background: #f2fbf5; }
	.hak-kotak input {
		position: absolute;
		inset: 0;
		width: 100% !important;
		height: 100% !important;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.hak-tanda { color: transparent; font-size: 15px; font-weight: 700; line-height: 1; }
	.hak-kotak:has(input:checked) { border-color: var(--color-leaf); background: var(--color-leaf); }
	.hak-kotak:has(input:checked):hover { background: #008a2e; }
	.hak-kotak:has(input:checked) .hak-tanda { color: #ffffff; }
	.hak-kotak:focus-within { box-shadow: var(--ds-focus-ring); }
	.hak-kosong { margin: 0; padding: 40px 16px; color: var(--color-muted); font-size: 13px; text-align: center; }

	.hak-kaki {
		display: grid;
		gap: 3px;
		padding: 9px 16px;
		border-top: 1px solid var(--color-line);
		background: var(--color-cream);
		flex: 0 0 auto;
	}
	.hak-kaki p { margin: 0; color: var(--color-muted); font-size: 11.5px; line-height: 1.45; }
	.hak-kaki strong { color: var(--color-ink); }

	@media (max-width: 640px) {
		.hak-head { padding: 12px; }
		.hak-judul p { display: none; }
		.hak-head-aksi { margin-left: 0; }
		.hak-tabel { min-width: 680px; }
		.hak-kepala, .hak-baris { grid-template-columns: minmax(150px, 1.4fr) repeat(7, minmax(64px, 1fr)); }
		.hak-kaki { padding: 8px 12px; }
	}
</style>
