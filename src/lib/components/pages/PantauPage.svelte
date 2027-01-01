<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { toast } from '#lib/toast.js';
	import { batasTahunAktif } from '#lib/tahun-ajaran.js';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import DateField from '../ui/DateField.svelte';
	import SearchField from '../ui/SearchField.svelte';
	import SkeletonTabel from '../ui/SkeletonTabel.svelte';
	import Button from '../ui/Button.svelte';
	import { hariIni } from '#lib/tanggal.js';
	let { user }: { user: { peran: string[] } } = $props();
	const NAMA_SESI: Record<string, string> = { pagi: 'Pagi', sore: 'Sore', malam: 'Malam' };
	let date = $state(hariIni());
	let sesiFilter = $state('');
	let data = $state<any>({ kelompok: [], lengkap: [] });
	let cariInput = $state('');
	let loadingInput = $state(true);
	let error = $state('');
	let ingatkanBusy = $state('');
	let batasTanggal = $state<{ min: string; max: string } | null>(null);
	$effect(() => { if (error) { const pesan = error; error = ''; toast.error(pesan); } });
	const sesiTersedia = $derived<string[]>(Array.isArray(data.kalender?.sesi) ? data.kalender.sesi : []);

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

	onMount(() => {
		void batasTahunAktif().then((batas) => { batasTanggal = batas; });
		void muatInput();
	});

	async function muatInput() {
		loadingInput = true;
		error = '';
		try {
			const kueri = new URLSearchParams({ tanggal: date });
			if (sesiFilter) kueri.set('sesi', sesiFilter);
			data = await api(`/operasional/pantau/input?${kueri}`);
		} catch (e) {
			error = e instanceof Error ? e.message : 'Pantauan input setoran gagal dimuat.';
		} finally {
			loadingInput = false;
		}
	}

	function ubahTanggal() {
		sesiFilter = '';
		void muatInput();
	}

	function pesanPengingat(hasil: any) {
		const target = Number(hasil?.total_target) || 0;
		if (!target) return 'Tidak ada penerima pengingat.';
		const perangkat = Number(hasil?.total_perangkat) || 0;
		const terkirim = Number(hasil?.total_terkirim) || 0;
		if (!perangkat) return `Pengingat tersimpan di inbox ${target} penerima. Belum ada perangkat dengan notifikasi HP aktif.`;
		if (!terkirim) return `Pengingat tersimpan di inbox ${target} penerima. Push ke ${perangkat} perangkat belum berhasil.`;
		return `Pengingat terkirim ke ${target} penerima (${terkirim} push ke ${perangkat} perangkat).`;
	}

	async function ingatkan(row: any) {
		if (ingatkanBusy) return;
		ingatkanBusy = `row:${row.id}`;
		try {
			const hasil: any = await api('/operasional/pantau/ingatkan', {
				method: 'POST',
				body: { tanggal: date, kelompok_id: row.id, sesi: sesiFilter || undefined },
			});
			toast.success(pesanPengingat(hasil));
		} catch (e) {
			error = e instanceof Error ? e.message : 'Pengingat belum dapat dikirim.';
		} finally {
			ingatkanBusy = '';
		}
	}

	async function ingatkanSemua() {
		if (ingatkanBusy) return;
		if (!data.kelompok?.length) { error = 'Semua kelompok sudah lengkap; tidak ada yang perlu diingatkan.'; return; }
		if (!window.confirm(`Kirim pengingat ke semua kelompok yang belum lengkap${sesiFilter ? ` pada sesi ${NAMA_SESI[sesiFilter] || sesiFilter}` : ''}?`)) return;
		ingatkanBusy = 'semua';
		try {
			const hasil: any = await api('/operasional/pantau/ingatkan-semua', {
				method: 'POST',
				body: { tanggal: date, sesi: sesiFilter || undefined },
			});
			toast.success(`Pengingat ${hasil?.kelompok || 0} kelompok: ${pesanPengingat(hasil)}`);
		} catch (e) {
			error = e instanceof Error ? e.message : 'Pengingat semua kelompok belum dapat dikirim.';
		} finally {
			ingatkanBusy = '';
		}
	}

</script>

<div class="pantau-head">
	<h2 class="text-xl font-semibold text-white">Pantau Input</h2>
	<p class="mt-1 text-sm text-white">Pantau kelengkapan setoran harian pada tanggal terpilih.</p>
</div>


<div class="pantau-cards">
	<section class="pantau-card" aria-labelledby="pantau-input-title">
		<div class="pantau-card-head">
			<div class="pantau-card-title">
				<h3 id="pantau-input-title">Pantau input setoran</h3>
				<p>{#if sesiFilter}Kelompok yang belum dan sudah melengkapi setoran sesi {NAMA_SESI[sesiFilter] || sesiFilter} pada tanggal terpilih.{:else}Kelompok yang belum dan sudah melengkapi setoran pada tanggal terpilih (semua sesi).{/if}</p>
			</div>
			<div class="pantau-counts">
				<span class="is-warn"><strong>{data.kelompok?.length || 0}</strong> belum</span>
				<span class="is-ok"><strong>{data.lengkap?.length || 0}</strong> lengkap</span>
				<Button type="button" size="sm" variant="secondary" onclick={ingatkanSemua} disabled={ingatkanBusy === 'semua' || !data.kelompok?.length}>
					{ingatkanBusy === 'semua' ? 'Mengirim…' : 'Ingatkan semua'}
				</Button>
			</div>
		</div>
		<div class="pantau-controls">
			<label class="pantau-date">Tanggal<DateField bind:value={date} min={batasTanggal?.min} max={batasTanggal?.max} onchange={ubahTanggal} /></label>
			<label class="pantau-sesi">Sesi
				<select bind:value={sesiFilter} onchange={muatInput} disabled={!sesiTersedia.length} class="field pantau-sesi-select" aria-label="Filter sesi setoran">
					{#if !sesiTersedia.length}
						<option value="">Tidak ada sesi</option>
					{:else}
						<option value="">Semua sesi</option>
						{#each sesiTersedia as sesi}
							<option value={sesi}>{NAMA_SESI[sesi] || sesi}</option>
						{/each}
					{/if}
				</select>
			</label>
			<SearchField bind:value={cariInput} ariaLabel="Cari kelompok atau muhaffidh" placeholder="Cari kelompok / muhaffidh..." />
		</div>
		{#if data.kalender && !data.kalender.efektif}
			<p class="pantau-libur" role="status">
				Tidak ada sesi Tasmi' pada tanggal ini{data.kalender.keterangan ? ` (${data.kalender.keterangan})` : ''}. Setoran tidak diharapkan pada hari libur.
			</p>
		{/if}
		<div class="pantau-table">
			<table class="pantau-tabel pantau-input-table">
				<colgroup><col /><col class="pantau-col-angka" /><col class="pantau-col-angka" /><col class="pantau-col-angka" /><col class="pantau-col-status" /><col class="pantau-col-aksi" /></colgroup>
				<thead>
					<tr><th>Kelompok</th><th>Santri</th><th>Sudah</th><th>Belum</th><th>Status</th><th>Aksi</th></tr>
				</thead>
				<tbody>
					{#each inputTampil as row}
						<tr>
							<td data-label="Kelompok">
								<span class="pantau-nama">{row.nama || row.kode}</span>
								<small class="pantau-sub">{row.nama_muhaffidh || '—'}</small>
							</td>
							<td class="is-num" data-label="Santri">{row.jumlah}</td>
							<td class="is-num is-done" data-label="Sudah">{row.terisi}</td>
							<td class="is-num is-pending" data-label="Belum">{row.belum}</td>
							<td data-label="Status"><StatusBadge value={row.status_input} /></td>
							<td data-label="Aksi">
								{#if row.status_input === 'Belum lengkap'}
									<Button type="button" size="sm" variant="secondary" onclick={() => ingatkan(row)} disabled={Boolean(ingatkanBusy)}>
										{ingatkanBusy === `row:${row.id}` ? 'Mengirim…' : 'Ingatkan'}
									</Button>
								{:else}
									<span class="text-muted">—</span>
								{/if}
							</td>
						</tr>
					{:else}
						<tr><td colspan="6" class="p-4">{#if loadingInput}<SkeletonTabel baris={4} kolom={6} />{:else}<p class="pantau-empty">Tidak ada kelompok untuk tanggal ini.</p>{/if}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div class="pantau-pagination">
			<span>{inputTampil.length} kelompok</span>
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
		padding: 5px 9px;
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-badge);
		background: var(--color-paper);
		font-size: var(--ds-font-caption);
		font-weight: 600;
		white-space: nowrap;
	}
	.pantau-counts .is-warn {
		border-color: #b77c13;
		color: #8a5c0c;
	}
	.pantau-counts .is-ok {
		border-color: #176a3c;
		color: #176a3c;
	}
	.pantau-counts strong {
		font-size: 13px;
	}
	.pantau-count-badge {
		flex-shrink: 0;
		padding: 4px 9px;
		border: 1px solid #b77c13;
		border-radius: var(--ds-radius-badge);
		background: var(--color-paper);
		color: #8a5c0c;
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
	.pantau-controls > label.pantau-sesi {
		flex: 0 0 150px;
	}
	.pantau-sesi-select {
		margin-top: 4px;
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
	.pantau-col-aksi {
		width: 108px;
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
			gap: 10px 12px;
			height: auto !important;
			min-height: 0 !important;
			padding: 12px;
			border: 1px solid var(--color-line);
			border-radius: var(--ds-radius-control);
			background: var(--color-paper);
		}
		.pantau-tabel tbody td {
			display: flex;
			flex-direction: column;
			gap: 3px;
			height: auto !important;
			min-height: 0 !important;
			padding: 0 !important;
			border: 0 !important;
			text-align: left !important;
			white-space: normal !important;
			overflow: visible;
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
				'sudah belum'
				'aksi aksi';
		}
		.pantau-input-table tbody td:nth-child(1) { grid-area: kelompok; }
		.pantau-input-table tbody td:nth-child(2) { grid-area: santri; }
		.pantau-input-table tbody td:nth-child(3) { grid-area: sudah; }
		.pantau-input-table tbody td:nth-child(4) { grid-area: belum; }
		.pantau-input-table tbody td:nth-child(5) { grid-area: status; align-items: flex-end; text-align: right !important; }
		.pantau-input-table tbody td:nth-child(6) { grid-area: aksi; align-items: flex-start; }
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
