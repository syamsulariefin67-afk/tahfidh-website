<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import Button from '../ui/Button.svelte';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import SearchField from '../ui/SearchField.svelte';
	import SkeletonTabel from '../ui/SkeletonTabel.svelte';
	import { formatTanggalSingkat } from '#lib/tanggal.js';
	import { BARIS_PER_HALAMAN, paginasiTinggi } from '#lib/actions/paginasi.js';

	let { user }: { user: { peran: string[] } } = $props();

	let setoran = $state<any[]>([]);
	let rolling = $state<any[]>([]);
	let loading = $state(true);
	let error = $state('');
	let notice = $state('');
	let busy = $state('');
	let hapusBusy = $state(false);

	let cariMenunggu = $state('');
	let jenisMenunggu = $state('semua');
	let halamanMenunggu = $state(1);
	let ukuranMenunggu = $state(BARIS_PER_HALAMAN);

	let cariRiwayat = $state('');
	let jenisRiwayat = $state('semua');
	let halamanRiwayat = $state(1);
	let ukuranRiwayat = $state(BARIS_PER_HALAMAN);

	const bolehPutus = $derived(user.peran.some((role) => ['admin', 'super_admin'].includes(role)));

	function urutMenunggu(rows: any[]) {
		return [...rows].sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || Number(a.id) - Number(b.id));
	}

	function urutRiwayat(rows: any[]) {
		return [...rows].sort((a, b) => String(b.diputuskan_at || b.created_at || '').localeCompare(String(a.diputuskan_at || a.created_at || '')) || Number(b.id) - Number(a.id));
	}

	const semua = $derived([
		...setoran.map((row: any) => ({ ...row, jenis: 'setoran' })),
		...rolling.map((row: any) => ({ ...row, jenis: 'rolling' }))
	]);
	const menunggu = $derived(urutMenunggu(semua.filter((row: any) => row.status === 'diajukan')));
	const riwayat = $derived(urutRiwayat(semua.filter((row: any) => row.status !== 'diajukan')));

	function cocok(row: any, cari: string, jenis: string) {
		if (jenis !== 'semua' && row.jenis !== jenis) return false;
		const teks = [
			row.nama_kelompok, row.kode_kelompok, row.diajukan_oleh, row.alasan,
			row.catatan, row.tanggal, row.jenis === 'rolling' ? 'rolling' : 'setoran'
		].filter(Boolean).join(' ').toLowerCase();
		return teks.includes(cari.trim().toLowerCase());
	}

	const menungguTampil = $derived(menunggu.filter((row: any) => cocok(row, cariMenunggu, jenisMenunggu)));
	const menungguHalaman = $derived(menungguTampil.slice((halamanMenunggu - 1) * ukuranMenunggu, halamanMenunggu * ukuranMenunggu));
	const menungguJumlahHalaman = $derived(Math.max(1, Math.ceil(menungguTampil.length / ukuranMenunggu)));

	const riwayatTampil = $derived(riwayat.filter((row: any) => cocok(row, cariRiwayat, jenisRiwayat)));
	const riwayatHalaman = $derived(riwayatTampil.slice((halamanRiwayat - 1) * ukuranRiwayat, halamanRiwayat * ukuranRiwayat));
	const riwayatJumlahHalaman = $derived(Math.max(1, Math.ceil(riwayatTampil.length / ukuranRiwayat)));

	$effect(() => {
		if (halamanMenunggu > menungguJumlahHalaman) halamanMenunggu = menungguJumlahHalaman;
	});
	$effect(() => {
		if (halamanRiwayat > riwayatJumlahHalaman) halamanRiwayat = riwayatJumlahHalaman;
	});

	onMount(() => { void muat(); });

	async function muat() {
		loading = true;
		error = '';
		try {
			const [barisSetoran, barisRolling] = await Promise.all([
				api('/operasional/permintaan-edit'),
				api('/operasional/permintaan-edit-roling')
			]);
			setoran = Array.isArray(barisSetoran) ? barisSetoran : [];
			rolling = Array.isArray(barisRolling) ? barisRolling : [];
		} catch (e) {
			error = e instanceof Error ? e.message : 'Permintaan edit belum dapat dimuat.';
		} finally {
			loading = false;
		}
	}

	function jalur(row: any) {
		return row.jenis === 'rolling' ? '/operasional/permintaan-edit-roling' : '/operasional/permintaan-edit';
	}

	function labelJenis(row: any) {
		return row.jenis === 'rolling' ? 'Rolling' : 'Setoran';
	}

	function kunci(row: any) {
		return `${row.jenis}-${row.id}`;
	}

	async function setujui(row: any) {
		busy = kunci(row);
		error = '';
		notice = '';
		try {
			await api(`${jalur(row)}/${row.id}/setujui`, { method: 'POST', body: {} });
			notice = `Edit ${row.jenis === 'rolling' ? 'rolling' : 'setoran'} ${formatTanggalSingkat(row.tanggal)} untuk ${row.nama_kelompok || 'kelompok'} disetujui.`;
			await muat();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Permintaan edit belum dapat disetujui.';
		} finally {
			busy = '';
		}
	}

	async function tolak(row: any) {
		const catatan = window.prompt(`Alasan menolak edit ${formatTanggalSingkat(row.tanggal)}?`, '');
		if (catatan === null) return;
		if (!catatan.trim()) {
			error = 'Alasan penolakan wajib diisi.';
			return;
		}
		busy = kunci(row);
		error = '';
		notice = '';
		try {
			await api(`${jalur(row)}/${row.id}/tolak`, { method: 'POST', body: { catatan: catatan.trim() } });
			notice = `Permintaan edit ${row.jenis === 'rolling' ? 'rolling' : 'setoran'} ${formatTanggalSingkat(row.tanggal)} ditolak.`;
			await muat();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Permintaan edit belum dapat ditolak.';
		} finally {
			busy = '';
		}
	}

	async function hapusRiwayat() {
		if (!riwayat.length || hapusBusy) return;
		const setuju = window.confirm('Hapus seluruh riwayat keputusan edit setoran dan rolling? Permintaan yang masih menunggu atau sedang dalam masa edit tidak ikut terhapus.');
		if (!setuju) return;
		hapusBusy = true;
		error = '';
		notice = '';
		try {
			const hasil = await api('/operasional/permintaan-edit/riwayat', { method: 'DELETE' });
			notice = `Riwayat keputusan edit dihapus (${hasil?.setoran || 0} setoran, ${hasil?.roling || 0} rolling).`;
			await muat();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Riwayat keputusan edit belum dapat dihapus.';
		} finally {
			hapusBusy = false;
		}
	}
</script>

<div class="koreksi-head">
	<h2 class="text-xl font-semibold text-white">Koreksi Input</h2>
	<p class="mt-1 text-sm text-white">Setujui atau tolak permintaan edit setoran dan rolling yang diajukan muhaffidh atau mursyid.</p>
</div>

{#if error}<div role="alert" class="mb-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>{/if}
{#if notice}<div role="status" class="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>{/if}
{#if !bolehPutus}
	<div class="koreksi-readonly">Anda hanya dapat melihat. Persetujuan dan penolakan hanya dapat dilakukan admin atau super admin.</div>
{/if}

<div class="koreksi-layout">
	<section class="koreksi-panel" aria-labelledby="koreksi-menunggu-title">
		<div class="koreksi-panel-head">
			<div class="koreksi-panel-title">
				<h3 id="koreksi-menunggu-title">Menunggu persetujuan</h3>
				<p>Permintaan edit setoran &amp; rolling yang belum diputuskan.</p>
			</div>
			<span class="koreksi-count is-warn">{menunggu.length} menunggu</span>
		</div>
		<div class="koreksi-tools">
			<select bind:value={jenisMenunggu} onchange={() => (halamanMenunggu = 1)} aria-label="Filter jenis permintaan menunggu" class="koreksi-filter">
				<option value="semua">Semua jenis</option>
				<option value="setoran">Setoran</option>
				<option value="rolling">Rolling</option>
			</select>
			<SearchField bind:value={cariMenunggu} ariaLabel="Cari permintaan menunggu" placeholder="Cari kelompok, pemohon, atau alasan..." oninput={() => (halamanMenunggu = 1)} />
		</div>
		<div
			class="koreksi-table"
			use:paginasiTinggi={{
				onSize: (n: number) => { ukuranMenunggu = n; if (halamanMenunggu > menungguJumlahHalaman) halamanMenunggu = menungguJumlahHalaman; },
				data: menungguTampil.length,
				min: 4,
				max: 6
			}}
		>
			<table class="koreksi-tabel koreksi-tabel-menunggu">
				<colgroup><col /><col class="koreksi-col-tanggal" /><col class="koreksi-col-aksi" /></colgroup>
				<thead>
					<tr><th>Kelompok / Pemohon</th><th>Tanggal</th><th>Aksi</th></tr>
				</thead>
				<tbody>
					{#each menungguHalaman as row}
						<tr>
							<td data-label="Kelompok / Pemohon">
								<span class="koreksi-nama">{row.nama_kelompok || row.kode_kelompok || '—'}</span>
								<small class="koreksi-sub"><span class:is-rolling={row.jenis === 'rolling'} class:is-setoran={row.jenis === 'setoran'} class="koreksi-jenis">{labelJenis(row)}</span> · {row.diajukan_oleh || '—'}</small>
								<span class="koreksi-alasan">{row.alasan}</span>
							</td>
							<td data-label="Tanggal">
								<span class="koreksi-nama">{formatTanggalSingkat(row.tanggal)}</span>
								<small class="koreksi-sub">Diajukan {formatTanggalSingkat(row.created_at)}</small>
							</td>
							<td data-label="Aksi">
								{#if bolehPutus}
									<div class="koreksi-aksi">
										<Button size="sm" onclick={() => setujui(row)} disabled={busy === kunci(row)}>{busy === kunci(row) ? 'Memproses…' : 'Setujui'}</Button>
										<button type="button" class="koreksi-tolak" onclick={() => tolak(row)} disabled={busy === kunci(row)}>Tolak</button>
									</div>
								{:else}
									<span class="koreksi-view">Menunggu admin</span>
								{/if}
							</td>
						</tr>
					{:else}
						<tr><td colspan="3" class="p-4">{#if loading}<SkeletonTabel baris={4} kolom={3} />{:else}<p class="koreksi-empty">Tidak ada permintaan yang menunggu persetujuan.</p>{/if}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div data-paginasi class="koreksi-pagination">
			<span>Menampilkan {menungguTampil.length ? (halamanMenunggu - 1) * ukuranMenunggu + 1 : 0}–{Math.min(halamanMenunggu * ukuranMenunggu, menungguTampil.length)} dari {menungguTampil.length}</span>
			<div>
				<button type="button" disabled={halamanMenunggu <= 1} onclick={() => halamanMenunggu--}>Sebelumnya</button>
				<span class="pagination-active" aria-current="page">Halaman {halamanMenunggu} / {menungguJumlahHalaman}</span>
				<button type="button" disabled={halamanMenunggu >= menungguJumlahHalaman} onclick={() => halamanMenunggu++}>Berikutnya</button>
			</div>
		</div>
	</section>

	<section class="koreksi-panel" aria-labelledby="koreksi-riwayat-title">
		<div class="koreksi-panel-head">
			<div class="koreksi-panel-title">
				<h3 id="koreksi-riwayat-title">Riwayat keputusan</h3>
				<p>Keputusan setoran dan rolling yang sudah diproses.</p>
			</div>
			<span class="koreksi-count is-ok">{riwayat.length} keputusan</span>
		</div>
		<div class="koreksi-tools">
			<select bind:value={jenisRiwayat} onchange={() => (halamanRiwayat = 1)} aria-label="Filter jenis riwayat keputusan" class="koreksi-filter">
				<option value="semua">Semua jenis</option>
				<option value="setoran">Setoran</option>
				<option value="rolling">Rolling</option>
			</select>
			<SearchField bind:value={cariRiwayat} ariaLabel="Cari riwayat keputusan" placeholder="Cari kelompok, pemohon, atau catatan..." oninput={() => (halamanRiwayat = 1)} />
			{#if bolehPutus}
				<button type="button" class="koreksi-hapus" onclick={hapusRiwayat} disabled={hapusBusy || !riwayat.length}>
					{hapusBusy ? 'Menghapus…' : 'Hapus riwayat'}
				</button>
			{/if}
		</div>
		<div
			class="koreksi-table"
			use:paginasiTinggi={{
				onSize: (n: number) => { ukuranRiwayat = n; if (halamanRiwayat > riwayatJumlahHalaman) halamanRiwayat = riwayatJumlahHalaman; },
				data: riwayatTampil.length,
				min: 4,
				max: 6
			}}
		>
			<table class="koreksi-tabel koreksi-tabel-riwayat">
				<colgroup><col /><col class="koreksi-col-tanggal" /><col class="koreksi-col-status" /></colgroup>
				<thead>
					<tr><th>Kelompok / Pemohon</th><th>Tanggal</th><th>Status</th></tr>
				</thead>
				<tbody>
					{#each riwayatHalaman as row}
						<tr>
							<td data-label="Kelompok / Pemohon">
								<span class="koreksi-nama">{row.nama_kelompok || row.kode_kelompok || '—'}</span>
								<small class="koreksi-sub"><span class:is-rolling={row.jenis === 'rolling'} class:is-setoran={row.jenis === 'setoran'} class="koreksi-jenis">{labelJenis(row)}</span> · {row.diajukan_oleh || '—'}{row.diputuskan_oleh ? ` → ${row.diputuskan_oleh}` : ''}</small>
								{#if row.status === 'ditolak' && row.catatan}<span class="koreksi-alasan">{row.catatan}</span>{/if}
							</td>
							<td data-label="Tanggal">
								<span class="koreksi-nama">{formatTanggalSingkat(row.tanggal)}</span>
								<small class="koreksi-sub">Diputuskan {formatTanggalSingkat(row.diputuskan_at || row.created_at)}</small>
							</td>
							<td data-label="Status"><StatusBadge value={row.status === 'disetujui' ? 'Disetujui' : 'Ditolak'} /></td>
						</tr>
					{:else}
						<tr><td colspan="3" class="p-4">{#if loading}<SkeletonTabel baris={4} kolom={3} />{:else}<p class="koreksi-empty">Belum ada keputusan edit setoran atau rolling.</p>{/if}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div data-paginasi class="koreksi-pagination">
			<span>Menampilkan {riwayatTampil.length ? (halamanRiwayat - 1) * ukuranRiwayat + 1 : 0}–{Math.min(halamanRiwayat * ukuranRiwayat, riwayatTampil.length)} dari {riwayatTampil.length}</span>
			<div>
				<button type="button" disabled={halamanRiwayat <= 1} onclick={() => halamanRiwayat--}>Sebelumnya</button>
				<span class="pagination-active" aria-current="page">Halaman {halamanRiwayat} / {riwayatJumlahHalaman}</span>
				<button type="button" disabled={halamanRiwayat >= riwayatJumlahHalaman} onclick={() => halamanRiwayat++}>Berikutnya</button>
			</div>
		</div>
	</section>
</div>

<style>
	.koreksi-head {
		flex: 0 0 auto;
		margin-bottom: 12px;
	}
	.koreksi-readonly {
		flex: 0 0 auto;
		margin-bottom: 12px;
		padding: 9px 12px;
		border: 1px solid #f0d3a4;
		background: #fffdf7;
		color: #7a4f0e;
		font-size: var(--ds-font-label);
		line-height: 1.4;
	}
	.koreksi-layout {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--ds-space-4, 16px);
		flex: 1 1 auto;
		min-height: 0;
	}
	.koreksi-panel {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border: 1px solid var(--color-line);
		background: var(--color-paper);
	}
	.koreksi-panel-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 10px;
		flex: 0 0 auto;
		padding: var(--ds-space-3) var(--ds-space-4);
		border-bottom: 1px solid var(--color-line);
	}
	.koreksi-panel-title {
		min-width: 0;
	}
	.koreksi-panel-title h3 {
		margin: 0;
	}
	.koreksi-panel-title p {
		margin: 2px 0 0;
		color: var(--color-muted);
		font-size: var(--ds-font-caption);
		line-height: 1.4;
	}
	.koreksi-count {
		flex: 0 0 auto;
		padding: 4px 9px;
		border-radius: var(--ds-radius-badge);
		font-size: var(--ds-font-caption);
		font-weight: 600;
		white-space: nowrap;
	}
	.koreksi-count.is-warn {
		background: #fdf6e7;
		color: #8a5a12;
	}
	.koreksi-count.is-ok {
		background: #effaf2;
		color: #0a5c2e;
	}
	.koreksi-tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--ds-space-2);
		flex: 0 0 auto;
		padding: 10px var(--ds-space-4);
		border-bottom: 1px solid var(--color-line);
		background: var(--color-cream);
	}
	.koreksi-filter {
		width: auto;
		min-width: 132px;
	}
	.koreksi-tools :global(.search-field) {
		margin-left: auto;
	}
	.koreksi-hapus {
		min-height: var(--ds-control-height-sm, 34px);
		padding: 0 var(--ds-space-3);
		border: 1px solid #f0c9c9;
		border-radius: var(--ds-radius-control);
		background: #fff6f6;
		color: #a12222;
		font-size: var(--ds-font-caption);
		font-weight: 600;
		white-space: nowrap;
	}
	.koreksi-hapus:hover:not(:disabled) {
		border-color: #d98a8a;
		background: #fdecec;
	}
	.koreksi-hapus:disabled {
		opacity: 0.55;
	}
	.koreksi-table {
		flex: 1 1 auto;
		min-height: 0;
		overflow: auto;
	}
	.koreksi-tabel {
		width: 100%;
		table-layout: fixed;
	}
	.koreksi-tabel :is(th, td) {
		width: auto !important;
		min-width: 0 !important;
		overflow-wrap: anywhere;
		white-space: normal !important;
	}
	.koreksi-tabel tbody td {
		text-align: center !important;
	}
	.koreksi-tabel tbody td:first-child {
		text-align: left !important;
	}
	.koreksi-tabel thead th {
		position: sticky;
		top: 0;
		z-index: 1;
		background: var(--color-cream);
	}
	.koreksi-col-tanggal {
		width: 126px;
	}
	.koreksi-col-aksi {
		width: 150px;
	}
	.koreksi-col-status {
		width: 104px;
	}
	.koreksi-nama {
		display: block;
		color: var(--color-ink);
		font-size: var(--ds-font-body);
		font-weight: 600;
		line-height: 1.3;
	}
	.koreksi-sub {
		display: block;
		margin-top: 2px;
		color: var(--color-muted);
		font-size: var(--ds-font-caption);
		line-height: 1.4;
	}
	.koreksi-alasan {
		display: block;
		margin-top: 3px;
		color: var(--color-muted);
		font-size: var(--ds-font-caption);
		line-height: 1.4;
		white-space: pre-line;
	}
	.koreksi-jenis {
		display: inline-block;
		padding: 1px 7px;
		border-radius: var(--ds-radius-badge);
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.02em;
	}
	.koreksi-jenis.is-setoran {
		background: #e8f1fb;
		color: #1d4f82;
	}
	.koreksi-jenis.is-rolling {
		background: #f0eafb;
		color: #5a3a8a;
	}
	.koreksi-aksi {
		display: grid;
		gap: 5px;
	}
	.koreksi-aksi :global(.ui-button),
	.koreksi-aksi > button {
		width: 100%;
	}
	.koreksi-tolak {
		min-height: var(--ds-control-height-sm, 34px);
		padding: 0 var(--ds-space-3);
		border: 1px solid #fecdd3;
		border-radius: var(--ds-radius-control);
		background: #fff1f2;
		color: #b4233b;
		font-size: var(--ds-font-caption);
		font-weight: 600;
	}
	.koreksi-tolak:hover:not(:disabled) {
		border-color: #f3a3b0;
		background: #ffe4e8;
	}
	.koreksi-tolak:disabled {
		opacity: 0.55;
	}
	.koreksi-view {
		display: block;
		color: var(--color-muted);
		font-size: var(--ds-font-caption);
		line-height: 1.4;
		text-align: center;
	}
	.koreksi-empty {
		padding: 32px 16px;
		color: var(--color-muted);
		font-size: var(--ds-font-body);
		text-align: center;
	}
	.koreksi-pagination {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		flex: 0 0 auto;
		padding: 9px var(--ds-space-4);
		border-top: 1px solid var(--color-line);
		color: var(--color-muted);
		font-size: var(--ds-font-caption);
	}
	.koreksi-pagination > div {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	@media (max-width: 1023px) {
		.koreksi-layout {
			display: block;
			flex: 0 0 auto;
		}
		.koreksi-panel {
			overflow: visible;
		}
		.koreksi-panel + .koreksi-panel {
			margin-top: var(--ds-space-3);
		}
		.koreksi-table {
			overflow: visible;
		}
		.koreksi-filter {
			flex: 1 1 140px;
		}
		.koreksi-tools :global(.search-field) {
			margin-left: 0;
		}
	}

	@media (max-width: 767px) {
		.koreksi-tabel,
		.koreksi-tabel thead,
		.koreksi-tabel tbody,
		.koreksi-tabel tr,
		.koreksi-tabel th,
		.koreksi-tabel td {
			display: block;
			width: 100% !important;
		}
		.koreksi-tabel colgroup,
		.koreksi-tabel thead {
			display: none;
		}
		.koreksi-tabel tbody {
			display: grid;
			gap: 8px;
			padding: 10px;
		}
		.koreksi-tabel tbody tr {
			padding: 10px;
			border: 1px solid var(--color-line);
			background: var(--color-paper);
			height: auto !important;
		}
		.koreksi-tabel tbody td {
			padding: 0 !important;
			border: 0 !important;
			text-align: left !important;
			height: auto !important;
			min-width: 0 !important;
		}
		.koreksi-tabel tbody td + td {
			margin-top: 8px;
		}
		.koreksi-tabel tbody td::before {
			content: attr(data-label);
			display: block;
			margin-bottom: 2px;
			color: var(--color-muted);
			font-size: 10px;
			font-weight: 700;
			letter-spacing: 0.05em;
			line-height: 1.2;
			text-transform: uppercase;
		}
		.koreksi-tabel tbody td[data-label='Aksi']::before {
			display: none;
		}
		.koreksi-aksi {
			display: flex;
			gap: 6px;
		}
		.koreksi-aksi :global(.ui-button),
		.koreksi-aksi > button {
			flex: 1;
			width: auto;
		}
		.koreksi-table tbody td[colspan] {
			text-align: center !important;
		}
		.koreksi-pagination {
			flex-wrap: wrap;
		}
	}
</style>
