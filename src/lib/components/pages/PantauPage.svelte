<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { hitungAngka } from '#lib/actions/number-counter.js';
	import { batasTahunAktif } from '#lib/tahun-ajaran.js';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import DateField from '../ui/DateField.svelte';
	import SearchField from '../ui/SearchField.svelte';
	import SkeletonTabel from '../ui/SkeletonTabel.svelte';
	import { hariIni } from '#lib/tanggal.js';
	import { BARIS_PER_HALAMAN, paginasiTinggi } from '#lib/actions/paginasi.js';
	let { user }: { user: { peran: string[] } } = $props();
	let date = $state(hariIni());
	let month = $state(hariIni().slice(0, 7));
	let data = $state<any>({ kelompok: [], lengkap: [] });
	let rollingRows = $state<any[]>([]);
	let cariInput = $state('');
	let cariRolling = $state('');
	let halamanInput = $state(1);
	let halamanRolling = $state(1);
	let ukuranInput = $state(BARIS_PER_HALAMAN);
	let ukuranRolling = $state(BARIS_PER_HALAMAN);
	let loadingInput = $state(true);
	let loadingRolling = $state(true);
	let error = $state('');
	let batasTanggal = $state<{ min: string; max: string } | null>(null);

	/** Urutkan kelompok secara alami: "Kelompok 2" sebelum "Kelompok 10". */
	function angkaKelompok(item: any) {
		const cocok = `${item?.nama ?? ''} ${item?.kode ?? ''} ${item?.nama_kelompok ?? ''} ${item?.kode_kelompok ?? ''}`.match(/\d+/);
		return cocok ? Number(cocok[0]) : Number.MAX_SAFE_INTEGER;
	}

	const barisInput = $derived([
		...(data.kelompok || []).map((item: any) => ({ ...item, status_input: 'Belum lengkap' })),
		...(data.lengkap || []).map((item: any) => ({ ...item, status_input: 'Lengkap' }))
	].sort((a: any, b: any) => angkaKelompok(a) - angkaKelompok(b)
		|| String(a.nama || '').localeCompare(String(b.nama || ''), 'id')));

	const inputTampil = $derived(barisInput.filter((item: any) => `${item.kode ?? ''} ${item.nama ?? ''} ${item.nama_muhaffidh ?? ''} ${item.status_input ?? ''}`.toLowerCase().includes(cariInput.trim().toLowerCase())));
	const inputHalaman = $derived(inputTampil.slice((halamanInput - 1) * ukuranInput, halamanInput * ukuranInput));
	const inputJumlahHalaman = $derived(Math.max(1, Math.ceil(inputTampil.length / ukuranInput)));

	const barisRolling = $derived([...rollingRows].sort((a: any, b: any) => angkaKelompok(a) - angkaKelompok(b)
		|| String(a.nama || '').localeCompare(String(b.nama || ''), 'id')));

	const rollingTampil = $derived(barisRolling.filter((item: any) => `${item.nis ?? ''} ${item.nama ?? ''} ${item.kelas ?? ''} ${item.nama_kelompok ?? ''} ${item.kode_kelompok ?? ''}`.toLowerCase().includes(cariRolling.trim().toLowerCase())));
	const rollingHalaman = $derived(rollingTampil.slice((halamanRolling - 1) * ukuranRolling, halamanRolling * ukuranRolling));
	const rollingJumlahHalaman = $derived(Math.max(1, Math.ceil(rollingTampil.length / ukuranRolling)));

	$effect(() => {
		if (halamanInput > inputJumlahHalaman) halamanInput = inputJumlahHalaman;
	});
	$effect(() => {
		if (halamanRolling > rollingJumlahHalaman) halamanRolling = rollingJumlahHalaman;
	});

	onMount(() => {
		void batasTahunAktif().then((batas) => { batasTanggal = batas; });
		void muatInput();
		void muatRolling();
	});

	async function muatInput() {
		loadingInput = true;
		error = '';
		try {
			data = await api(`/operasional/pantau/input?tanggal=${encodeURIComponent(date)}`);
			halamanInput = 1;
		} catch (e) {
			error = e instanceof Error ? e.message : 'Pantauan input setoran gagal dimuat.';
		} finally {
			loadingInput = false;
		}
	}

	async function muatRolling() {
		loadingRolling = true;
		error = '';
		try {
			rollingRows = await api(`/operasional/pantau/roling?bulan=${encodeURIComponent(month)}`);
			halamanRolling = 1;
		} catch (e) {
			error = e instanceof Error ? e.message : 'Pantauan rolling gagal dimuat.';
		} finally {
			loadingRolling = false;
		}
	}
</script>

<div class="pantau-head">
	<h2 class="text-xl font-semibold text-white">Pantau Input</h2>
	<p class="mt-1 text-sm text-white">Pantau kelengkapan setoran harian dan santri yang belum roling pada periode terpilih.</p>
</div>

{#if error}<p role="alert" class="mb-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>{/if}

<div class="pantau-cards">
	<section class="pantau-card" aria-labelledby="pantau-input-title">
		<div class="pantau-card-head">
			<div class="pantau-card-title">
				<h3 id="pantau-input-title">Pantau input setoran</h3>
				<p>Kelompok yang belum dan sudah melengkapi setoran pada tanggal terpilih.</p>
			</div>
			<div class="pantau-counts">
				<span class="is-warn"><strong use:hitungAngka={data.kelompok?.length || 0}>{data.kelompok?.length || 0}</strong> belum</span>
				<span class="is-ok"><strong use:hitungAngka={data.lengkap?.length || 0}>{data.lengkap?.length || 0}</strong> lengkap</span>
			</div>
		</div>
		<div class="pantau-controls">
			<label class="pantau-date">Tanggal<DateField bind:value={date} min={batasTanggal?.min} max={batasTanggal?.max} onchange={muatInput} /></label>
			<SearchField bind:value={cariInput} ariaLabel="Cari kelompok atau muhaffidh" placeholder="Cari kelompok / muhaffidh..." oninput={() => (halamanInput = 1)} />
		</div>
		{#if data.kalender && !data.kalender.efektif}
			<p class="pantau-libur" role="status">
				Tidak ada sesi Tasmi' pada tanggal ini{data.kalender.keterangan ? ` (${data.kalender.keterangan})` : ''}. Setoran tidak diharapkan pada hari libur.
			</p>
		{/if}
		<div
			class="pantau-table"
			use:paginasiTinggi={{
				onSize: (n: number) => { ukuranInput = n; if (halamanInput > inputJumlahHalaman) halamanInput = inputJumlahHalaman; },
				data: inputTampil.length,
				min: 4,
				max: 6
			}}
		>
			<table class="pantau-tabel pantau-input-table">
				<colgroup><col /><col class="pantau-col-angka" /><col class="pantau-col-angka" /><col class="pantau-col-angka" /><col class="pantau-col-status" /></colgroup>
				<thead>
					<tr><th>Kelompok</th><th>Santri</th><th>Sudah</th><th>Belum</th><th>Status</th></tr>
				</thead>
				<tbody>
					{#each inputHalaman as row}
						<tr>
							<td data-label="Kelompok">
								<span class="pantau-nama">{row.nama || row.kode}</span>
								<small class="pantau-sub">{row.nama_muhaffidh || '—'}</small>
							</td>
							<td class="is-num" data-label="Santri">{row.jumlah}</td>
							<td class="is-num is-done" data-label="Sudah">{row.terisi}</td>
							<td class="is-num is-pending" data-label="Belum">{row.belum}</td>
							<td data-label="Status"><StatusBadge value={row.status_input} /></td>
						</tr>
					{:else}
						<tr><td colspan="5" class="p-4">{#if loadingInput}<SkeletonTabel baris={4} kolom={5} />{:else}<p class="pantau-empty">Tidak ada kelompok untuk tanggal ini.</p>{/if}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div data-paginasi class="pantau-pagination">
			<span>Menampilkan {inputTampil.length ? (halamanInput - 1) * ukuranInput + 1 : 0}–{Math.min(halamanInput * ukuranInput, inputTampil.length)} dari {inputTampil.length}</span>
			<div>
				<button type="button" disabled={halamanInput <= 1} onclick={() => halamanInput--}>Sebelumnya</button>
				<span class="pagination-active" aria-current="page">Halaman {halamanInput} / {inputJumlahHalaman}</span>
				<button type="button" disabled={halamanInput >= inputJumlahHalaman} onclick={() => halamanInput++}>Berikutnya</button>
			</div>
		</div>
	</section>

	<section class="pantau-card" aria-labelledby="pantau-rolling-title">
		<div class="pantau-card-head">
			<div class="pantau-card-title">
				<h3 id="pantau-rolling-title">Pantau rolling</h3>
				<p>Santri aktif yang belum memiliki catatan rolling pada bulan terpilih.</p>
			</div>
			<span class="pantau-count-badge"><span use:hitungAngka={rollingRows.length}>{rollingRows.length}</span> belum roling</span>
		</div>
		<div class="pantau-controls">
			<label class="pantau-date">Bulan<DateField type="month" bind:value={month} onchange={muatRolling} /></label>
			<SearchField bind:value={cariRolling} ariaLabel="Cari santri pantau rolling" placeholder="Cari NIS, nama, kelas, kelompok..." oninput={() => (halamanRolling = 1)} />
		</div>
		<div
			class="pantau-table"
			use:paginasiTinggi={{
				onSize: (n: number) => { ukuranRolling = n; if (halamanRolling > rollingJumlahHalaman) halamanRolling = rollingJumlahHalaman; },
				data: rollingTampil.length,
				min: 4,
				max: 6
			}}
		>
			<table class="pantau-tabel pantau-rolling-table">
				<colgroup><col /><col class="pantau-col-kelas" /><col class="pantau-col-kelompok" /><col class="pantau-col-status" /></colgroup>
				<thead>
					<tr><th>Santri</th><th>Kelas</th><th>Kelompok</th><th>Status</th></tr>
				</thead>
				<tbody>
					{#each rollingHalaman as row}
						<tr>
							<td data-label="Santri">
								<span class="pantau-nama">{row.nama}</span>
								<small class="pantau-sub">{row.nis}</small>
							</td>
							<td data-label="Kelas">{row.kelas || '—'}</td>
							<td data-label="Kelompok">{row.nama_kelompok || row.kode_kelompok || '—'}</td>
							<td data-label="Status"><StatusBadge value="Belum roling" /></td>
						</tr>
					{:else}
						<tr><td colspan="4" class="p-4">{#if loadingRolling}<SkeletonTabel baris={4} kolom={4} />{:else}<p class="pantau-empty">Semua santri sudah roling pada bulan ini.</p>{/if}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div data-paginasi class="pantau-pagination">
			<span>Menampilkan {rollingTampil.length ? (halamanRolling - 1) * ukuranRolling + 1 : 0}–{Math.min(halamanRolling * ukuranRolling, rollingTampil.length)} dari {rollingTampil.length}</span>
			<div>
				<button type="button" disabled={halamanRolling <= 1} onclick={() => halamanRolling--}>Sebelumnya</button>
				<span class="pagination-active" aria-current="page">Halaman {halamanRolling} / {rollingJumlahHalaman}</span>
				<button type="button" disabled={halamanRolling >= rollingJumlahHalaman} onclick={() => halamanRolling++}>Berikutnya</button>
			</div>
		</div>
	</section>
</div>

<style>
	.pantau-head {
		flex: 0 0 auto;
		margin-bottom: 12px;
	}
	.pantau-cards {
		display: flex;
		align-items: stretch;
		gap: var(--ds-space-4, 16px);
		min-height: 0;
	}
	.pantau-card {
		display: flex;
		flex-direction: column;
		flex: 1 1 0;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border: 1px solid var(--color-line);
		background: var(--color-paper);
	}
	.pantau-card-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 10px;
		flex: 0 0 auto;
		padding: var(--ds-space-3) var(--ds-space-4);
		border-bottom: 1px solid var(--color-line);
	}
	.pantau-card-title {
		min-width: 0;
	}
	.pantau-card-title h3 {
		margin: 0;
	}
	.pantau-card-title p {
		margin: 2px 0 0;
		color: var(--color-muted);
		font-size: var(--ds-font-caption);
		line-height: 1.4;
	}
	.pantau-counts {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		flex-shrink: 0;
	}
	.pantau-counts span {
		padding: 4px 8px;
		font-size: var(--ds-font-caption);
		font-weight: 600;
		white-space: nowrap;
	}
	.pantau-counts .is-warn {
		background: #fdf6e7;
		color: #8a5a12;
	}
	.pantau-counts .is-ok {
		background: #effaf2;
		color: #0a5c2e;
	}
	.pantau-counts strong {
		font-size: 13px;
	}
	.pantau-count-badge {
		flex-shrink: 0;
		padding: 4px 9px;
		border-radius: var(--ds-radius-badge);
		background: #fdf6e7;
		color: #8a5a12;
		font-size: var(--ds-font-caption);
		font-weight: 600;
		white-space: nowrap;
	}
	.pantau-controls {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 10px;
		flex: 0 0 auto;
		padding: 10px var(--ds-space-4);
		border-bottom: 1px solid var(--color-line);
		background: var(--color-cream);
	}
	.pantau-controls > label {
		flex: 0 0 168px;
	}
	.pantau-libur {
		padding: 9px var(--ds-space-4);
		border-bottom: 1px solid var(--color-line);
		background: #fff7e6;
		color: #8a5a12;
		font-size: var(--ds-font-caption);
		font-weight: 600;
	}
	.pantau-controls :global(.search-field) {
		margin-left: auto;
	}
	.pantau-table {
		flex: 1 1 auto;
		min-height: 0;
		overflow: auto;
	}
	.pantau-tabel {
		width: 100%;
		table-layout: fixed;
	}
	.pantau-tabel :is(th, td) {
		width: auto !important;
		min-width: 0 !important;
		overflow-wrap: anywhere;
		white-space: normal !important;
	}
	.pantau-tabel tbody td {
		text-align: center !important;
	}
	.pantau-tabel tbody td:first-child {
		text-align: left !important;
	}
	.pantau-tabel thead th {
		position: sticky;
		top: 0;
		z-index: 1;
		background: var(--color-cream);
		/* Judul kolom pendek tetap satu baris agar tidak pecah seperti "SAN/TRI". */
		white-space: nowrap !important;
	}
	.pantau-col-angka {
		width: 80px;
	}
	/* Cukup lebar agar badge status punya jarak kiri-kanan yang sama. */
	.pantau-col-status {
		width: 132px;
	}
	.pantau-col-kelas {
		width: 80px;
	}
	.pantau-col-kelompok {
		width: 128px;
	}
	.pantau-nama {
		display: block;
		color: var(--color-ink);
		font-size: var(--ds-font-body);
		font-weight: 600;
		line-height: 1.3;
	}
	.pantau-sub {
		display: block;
		margin-top: 2px;
		color: var(--color-muted);
		font-size: var(--ds-font-caption);
		line-height: 1.4;
	}
	.pantau-tabel td.is-num {
		text-align: center;
		font-variant-numeric: tabular-nums;
	}
	.pantau-input-table td.is-done {
		color: #15803d;
		font-weight: 600;
	}
	.pantau-input-table td.is-pending {
		color: #b45309;
		font-weight: 600;
	}
	.pantau-empty {
		padding: 32px 16px;
		color: var(--color-muted);
		font-size: var(--ds-font-body);
		text-align: center;
	}
	.pantau-pagination {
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
	.pantau-pagination > div {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	@media (max-width: 1023px) {
		.pantau-cards {
			display: block;
			flex: 0 0 auto;
		}
		.pantau-card {
			flex: none;
			overflow: visible;
		}
		.pantau-card + .pantau-card {
			margin-top: var(--ds-space-3);
		}
		.pantau-table {
			overflow: visible;
		}
	}

	@media (max-width: 640px) {
		.pantau-controls > label {
			flex: 1 1 100%;
		}
		.pantau-controls :global(.search-field) {
			margin-left: 0;
		}
	}

	@media (max-width: 767px) {
		.pantau-tabel,
		.pantau-tabel thead,
		.pantau-tabel tbody,
		.pantau-tabel tr,
		.pantau-tabel th,
		.pantau-tabel td {
			display: block;
			width: 100% !important;
		}
		.pantau-tabel colgroup,
		.pantau-tabel thead {
			display: none;
		}
		.pantau-tabel tbody {
			display: grid;
			gap: 8px;
			padding: 10px;
		}
		.pantau-tabel tbody tr {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			gap: 8px 12px;
			padding: 10px;
			border: 1px solid var(--color-line);
			background: var(--color-paper);
		}
		.pantau-tabel tbody td {
			display: flex;
			flex-direction: column;
			gap: 3px;
			padding: 0 !important;
			border: 0 !important;
			text-align: left !important;
			white-space: normal !important;
		}
		.pantau-tabel tbody td::before {
			content: attr(data-label);
			color: var(--color-muted);
			font-size: 10px;
			font-weight: 700;
			letter-spacing: 0.05em;
			line-height: 1.2;
			text-transform: uppercase;
		}
		.pantau-input-table tbody tr {
			grid-template-areas:
				'kelompok kelompok'
				'santri status'
				'sudah belum';
		}
		.pantau-input-table tbody td:nth-child(1) { grid-area: kelompok; }
		.pantau-input-table tbody td:nth-child(2) { grid-area: santri; }
		.pantau-input-table tbody td:nth-child(3) { grid-area: sudah; }
		.pantau-input-table tbody td:nth-child(4) { grid-area: belum; }
		.pantau-input-table tbody td:nth-child(5) { grid-area: status; align-items: flex-end; text-align: right !important; }
		.pantau-rolling-table tbody tr {
			grid-template-areas:
				'santri santri'
				'kelas kelompok'
				'status status';
		}
		.pantau-rolling-table tbody td:nth-child(1) { grid-area: santri; }
		.pantau-rolling-table tbody td:nth-child(2) { grid-area: kelas; }
		.pantau-rolling-table tbody td:nth-child(3) { grid-area: kelompok; align-items: flex-end; text-align: right !important; }
		.pantau-rolling-table tbody td:nth-child(4) { grid-area: status; }
		.pantau-tabel tbody td[colspan] {
			grid-column: 1 / -1;
			align-items: center;
			text-align: center !important;
		}
		.pantau-pagination {
			flex-wrap: wrap;
		}
	}
</style>
