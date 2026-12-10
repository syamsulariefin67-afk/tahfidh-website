<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { batasTahunAktif } from '#lib/tahun-ajaran.js';
	import Button from '../ui/Button.svelte';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import DateField from '../ui/DateField.svelte';
	import SearchField from '../ui/SearchField.svelte';
	import { formatTanggal, formatTanggalSingkat, hariIni } from '#lib/tanggal.js';
	import { BARIS_PER_HALAMAN, paginasiDinamis } from '#lib/actions/paginasi.js';
	let { user }: { user: { peran: string[] } } = $props();
	let date = $state(hariIni());
	let month = $state(hariIni().slice(0, 7));
	let data = $state<any>({ kelompok: [], lengkap: [] });
	let rollingRows = $state<any[]>([]);
	let approvals = $state<any[]>([]);
	let rollingApprovals = $state<any[]>([]);
	let tab = $state<'input' | 'roling'>('input');
	let query = $state('');
	let page = $state(1);
	let loading = $state(true);
	let error = $state('');
	let notice = $state('');
	let approvalBusy = $state<string | number>('');
	let hapusRiwayatBusy = $state(false);
	let pageSize = $state(BARIS_PER_HALAMAN);
	let batasTanggal = $state<{ min: string; max: string } | null>(null);
	const canApprove = $derived(user.peran.some((role) => ['admin', 'super_admin'].includes(role)));
	const semuaApprovals = $derived([
		...approvals.map((row: any) => ({ ...row, jenis: 'setoran' })),
		...rollingApprovals.map((row: any) => ({ ...row, jenis: 'rolling' }))
	]);
	const pendingApprovals = $derived(semuaApprovals.filter((row: any) => row.status === 'diajukan'));
	const decidedApprovals = $derived(semuaApprovals.filter((row: any) => row.status !== 'diajukan').slice(0, 8));
	/** Urutkan kelompok secara alami: "Kelompok 2" sebelum "Kelompok 10". */
	function angkaKelompok(item: any) {
		const cocok = `${item?.nama ?? ''} ${item?.kode ?? ''} ${item?.nama_kelompok ?? ''} ${item?.kode_kelompok ?? ''}`.match(/\d+/);
		return cocok ? Number(cocok[0]) : Number.MAX_SAFE_INTEGER;
	}
	const rows = $derived([...(tab === 'input'
		? [...(data.kelompok || []).map((item: any) => ({ ...item, status_input: 'Belum lengkap' })), ...(data.lengkap || []).map((item: any) => ({ ...item, status_input: 'Lengkap' }))]
		: rollingRows
	)].sort((a: any, b: any) => angkaKelompok(a) - angkaKelompok(b)
		|| String(a.nama || '').localeCompare(String(b.nama || ''), 'id')));
	const filtered = $derived(rows.filter((item: any) => `${item.kode ?? ''} ${item.nama ?? ''} ${item.nama_kelompok ?? ''} ${item.kode_kelompok ?? ''} ${item.nama_muhaffidh ?? ''} ${item.nama_mursyid ?? ''} ${item.nis ?? ''} ${item.kelas ?? ''} ${item.status_input ?? ''}`.toLowerCase().includes(query.trim().toLowerCase())));
	const pageRows = $derived(filtered.slice((page - 1) * pageSize, page * pageSize));
	const pageCount = $derived(Math.max(1, Math.ceil(filtered.length / pageSize)));
	onMount(() => { void load(); });
	async function load() {
		loading = true; error = '';
		try {
			void batasTahunAktif().then((batas) => { batasTanggal = batas; });
			data = await api(`/operasional/pantau/input?tanggal=${encodeURIComponent(date)}`);
			if (canApprove) await loadApprovals();
			page = 1;
		}
		catch (e) { error = e instanceof Error ? e.message : 'Pantauan input gagal dimuat.'; }
		finally { loading = false; }
	}
	async function loadApprovals() {
		if (!canApprove) return;
		const [setoran, rolling] = await Promise.all([
			api('/operasional/permintaan-edit').catch(() => []),
			api('/operasional/permintaan-edit-roling').catch(() => [])
		]);
		approvals = Array.isArray(setoran) ? setoran : [];
		rollingApprovals = Array.isArray(rolling) ? rolling : [];
	}

	function jalurApproval(row: any) {
		return row.jenis === 'rolling' ? '/operasional/permintaan-edit-roling' : '/operasional/permintaan-edit';
	}

	function labelJenis(row: any) {
		return row.jenis === 'rolling' ? 'Rolling' : 'Setoran';
	}
	async function loadRolling() {
		loading = true; error = '';
		try { rollingRows = await api(`/operasional/pantau/roling?bulan=${encodeURIComponent(month)}`); page = 1; }
		catch (e) { error = e instanceof Error ? e.message : 'Pantauan roling gagal dimuat.'; }
		finally { loading = false; }
	}
	async function chooseTab(value: 'input' | 'roling') { tab = value; query = ''; page = 1; if (value === 'roling') await loadRolling(); else await load(); }
	async function setujui(row: any) {
		approvalBusy = row.id; error = ''; notice = '';
		try {
			await api(`${jalurApproval(row)}/${row.id}/setujui`, { method: 'POST', body: {} });
			notice = `Edit ${row.jenis === 'rolling' ? 'rolling' : 'setoran'} ${formatTanggal(row.tanggal)} untuk ${row.nama_kelompok || 'kelompok'} disetujui.`;
			await loadApprovals();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Permintaan edit belum dapat disetujui.';
		} finally { approvalBusy = ''; }
	}
	async function hapusRiwayat() {
		if (!decidedApprovals.length || hapusRiwayatBusy) return;
		const setuju = window.confirm('Hapus seluruh riwayat persetujuan edit setoran dan rolling? Permintaan yang masih menunggu atau sedang dalam masa edit tidak ikut terhapus.');
		if (!setuju) return;
		hapusRiwayatBusy = true; error = ''; notice = '';
		try {
			const hasil = await api('/operasional/permintaan-edit/riwayat', { method: 'DELETE' });
			notice = `Riwayat persetujuan edit dihapus (${hasil?.setoran || 0} setoran, ${hasil?.roling || 0} rolling).`;
			await loadApprovals();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Riwayat persetujuan edit belum dapat dihapus.';
		} finally { hapusRiwayatBusy = false; }
	}
	async function tolak(row: any) {
		const catatan = window.prompt(`Alasan menolak edit ${formatTanggal(row.tanggal)}?`, '');
		if (catatan === null) return;
		if (!catatan.trim()) { error = 'Alasan penolakan wajib diisi.'; return; }
		approvalBusy = row.id; error = ''; notice = '';
		try {
			await api(`${jalurApproval(row)}/${row.id}/tolak`, { method: 'POST', body: { catatan: catatan.trim() } });
			notice = `Permintaan edit ${row.jenis === 'rolling' ? 'rolling' : 'setoran'} ${formatTanggal(row.tanggal)} ditolak.`;
			await loadApprovals();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Permintaan edit belum dapat ditolak.';
		} finally { approvalBusy = ''; }
	}
</script>

<div class="mb-5">
	<h2 class="text-xl font-semibold text-white">Pantau Input &amp; Roling</h2>
	<p class="mt-1 text-sm text-white">Pantau kelengkapan setoran harian, santri yang belum roling, serta permintaan izin edit setoran dan rolling.</p>
</div>

{#if error}<p role="alert" class="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>{/if}
{#if notice}<p role="status" class="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>{/if}

<div class="pantau-tabs mb-4">
	<Button variant={tab === 'input' ? 'solid' : 'secondary'} onclick={() => chooseTab('input')}>Pantau input</Button>
	<Button variant={tab === 'roling' ? 'solid' : 'secondary'} onclick={() => chooseTab('roling')}>Belum roling</Button>
	{#if canApprove && pendingApprovals.length}
		<span class="pantau-pending-pill" title="Permintaan edit setoran/rolling menunggu persetujuan">{pendingApprovals.length} permintaan edit menunggu</span>
	{/if}
</div>

{#if tab === 'input'}
	<div class="pantau-cards">
		<section class="pantau-card is-pantau rounded-2xl border border-line bg-white">
			<div class="pantau-card-head border-b border-line p-3">
				<div>
					<h3 class="font-semibold text-ink">Pantau input setoran</h3>
					<p class="mt-1 text-xs text-muted">Kelompok yang belum dan sudah melengkapi setoran pada tanggal terpilih.</p>
				</div>
				<div class="pantau-counts">
					<span class="is-warn"><strong>{data.kelompok?.length || 0}</strong> belum</span>
					<span class="is-ok"><strong>{data.lengkap?.length || 0}</strong> lengkap</span>
				</div>
			</div>
			<div class="pantau-controls border-b border-line p-3">
				<label class="text-sm font-medium">Tanggal<DateField bind:value={date} min={batasTanggal?.min} max={batasTanggal?.max} onchange={load} /></label>
				<div class="pantau-search">
					<span class="pantau-search-label">Cari kelompok atau muhaffidh</span>
					<SearchField bind:value={query} ariaLabel="Cari kelompok atau muhaffidh" placeholder="Cari kelompok atau muhaffidh..." oninput={() => page = 1} />
				</div>
			</div>
			<div class="pantau-table" use:paginasiDinamis={{ onSize: (n: number) => { pageSize = n; if (page > pageCount) page = pageCount; }, data: filtered.length }}>
				<table class="pantau-input-table w-full text-left text-sm">
					<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-3 py-2">Kelompok</th><th class="px-3 py-2">Muhaffidh</th><th class="is-num px-3 py-2">Santri</th><th class="is-num px-3 py-2">Sudah</th><th class="is-num px-3 py-2">Belum</th><th class="px-3 py-2">Status</th></tr></thead>
					<tbody class="divide-y divide-line">
						{#each pageRows as row}
							<tr>
								<td data-label="Kelompok"><span class="block font-medium text-ink">{row.nama || row.kode}</span></td>
								<td class="is-left" data-label="Muhaffidh">{row.nama_muhaffidh || '—'}</td>
								<td class="is-num" data-label="Santri">{row.jumlah}</td>
								<td class="is-num is-done" data-label="Sudah">{row.terisi}</td>
								<td class="is-num is-pending" data-label="Belum">{row.belum}</td>
								<td data-label="Status"><StatusBadge value={row.status_input} /></td>
							</tr>
						{:else}
							<tr><td colspan="6" class="p-8 text-center text-muted">{loading ? 'Memuat pantauan…' : 'Tidak ada kelompok untuk tanggal ini.'}</td></tr>
						{/each}
					</tbody>
				</table>
			</div>
			<div data-paginasi class="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
				<span>Menampilkan {filtered.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filtered.length)} dari {filtered.length}</span>
				<div class="flex items-center gap-2">
					<button type="button" disabled={page <= 1} onclick={() => page--}>Sebelumnya</button>
					<span class="pagination-active" aria-current="page">Halaman {page}/{pageCount}</span>
					<button type="button" disabled={page >= pageCount} onclick={() => page++}>Berikutnya</button>
				</div>
			</div>
		</section>

		{#if canApprove}
			<section class="pantau-card is-approval rounded-2xl border border-line bg-white">
				<div class="pantau-card-head border-b border-line p-3">
					<div>
						<h3 class="font-semibold text-ink">Persetujuan edit setoran &amp; rolling</h3>
						<p class="mt-1 text-xs text-muted">Setujui agar muhaffidh/mursyid dapat memperbaiki data tanggal lampau. Akses edit berlaku satu jam.</p>
					</div>
					<span class="approval-count" class:is-empty={!pendingApprovals.length}>{pendingApprovals.length} menunggu</span>
				</div>
				<div class="approval-scroll">
					{#if pendingApprovals.length}
						<table class="approval-table w-full text-left text-sm">
							<colgroup><col /><col style="width:160px" /><col style="width:112px" /></colgroup>
							<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">Kelompok / Pemohon</th><th class="px-4 py-3">Tanggal</th><th class="px-4 py-3">Aksi</th></tr></thead>
							<tbody class="divide-y divide-line">
								{#each pendingApprovals as row}
									<tr>
										<td data-label="Kelompok / Pemohon">
											<span class="block font-medium text-ink">{row.nama_kelompok || row.kode_kelompok || '—'}</span>
											<small class="block text-xs text-muted"><span class={`approval-jenis ${row.jenis === 'rolling' ? 'is-rolling' : 'is-setoran'}`}>{labelJenis(row)}</span> · {row.diajukan_oleh || '—'}</small>
											<span class="approval-reason">{row.alasan}</span>
										</td>
										<td class="is-left" data-label="Tanggal">
											<span class="block font-medium text-ink" title={formatTanggal(row.tanggal)}>{formatTanggalSingkat(row.tanggal)}</span>
											<small class="block text-xs text-muted">Diajukan {formatTanggal(row.created_at, { singkat: true, hari: false })}</small>
										</td>
										<td data-label="Aksi">
											<div class="approval-actions">
												<Button size="sm" onclick={() => setujui(row)} disabled={approvalBusy === row.id}>{approvalBusy === row.id ? 'Memproses…' : 'Setujui'}</Button>
												<button type="button" class="danger rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 disabled:opacity-50" onclick={() => tolak(row)} disabled={approvalBusy === row.id}>Tolak</button>
											</div>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{:else}
						<div class="p-4">
							<div class="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/60 p-5 text-center">
								<p class="text-sm font-semibold text-emerald-800">Tidak ada permintaan edit yang menunggu.</p>
								<p class="mt-1 text-xs text-muted">Permintaan baru setoran atau rolling akan tampil di sini dan di Beranda admin.</p>
							</div>
						</div>
					{/if}

					{#if decidedApprovals.length}
						<div class="border-t border-line">
							<div class="approval-history-head">
								<p class="text-xs font-semibold uppercase tracking-wide text-muted">Riwayat terbaru</p>
								<button type="button" class="approval-clear" onclick={hapusRiwayat} disabled={hapusRiwayatBusy}>
									{hapusRiwayatBusy ? 'Menghapus…' : 'Hapus riwayat'}
								</button>
							</div>
							<table class="approval-table w-full text-left text-sm">
								<colgroup><col /><col style="width:130px" /><col style="width:100px" /></colgroup>
								<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-2">Kelompok / Pemohon</th><th class="px-4 py-2">Tanggal</th><th class="px-4 py-2">Status</th></tr></thead>
								<tbody class="divide-y divide-line">
									{#each decidedApprovals as row}
										<tr>
											<td data-label="Kelompok / Pemohon">
												<span class="block font-medium text-ink">{row.nama_kelompok || row.kode_kelompok || '—'}</span>
												<small class="block text-xs text-muted"><span class={`approval-jenis ${row.jenis === 'rolling' ? 'is-rolling' : 'is-setoran'}`}>{labelJenis(row)}</span> · {row.diajukan_oleh || '—'}{row.diputuskan_oleh ? ` · ${row.diputuskan_oleh}` : ''}</small>
											</td>
											<td class="is-left" title={formatTanggal(row.tanggal)} data-label="Tanggal">{formatTanggalSingkat(row.tanggal)}</td>
											<td data-label="Status"><StatusBadge value={row.status === 'disetujui' ? 'Disetujui' : 'Ditolak'} /></td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				</div>
			</section>
		{/if}
	</div>
{:else}
	<div class="pantau-cards">
		<section class="pantau-card rounded-2xl border border-line bg-white">
			<div class="pantau-card-head border-b border-line p-3">
				<div>
					<h3 class="font-semibold text-ink">Santri belum roling</h3>
					<p class="mt-1 text-xs text-muted">Santri aktif yang belum memiliki catatan roling pada bulan terpilih.</p>
				</div>
			</div>
			<div class="pantau-controls border-b border-line p-3">
				<label class="text-sm font-medium">Bulan<DateField type="month" bind:value={month} onchange={loadRolling} /></label>
				<div class="pantau-search">
					<span class="pantau-search-label">Cari NIS, nama, kelas, kelompok, atau mursyid</span>
					<SearchField bind:value={query} ariaLabel="Cari santri belum roling" placeholder="Cari NIS, nama, kelas, kelompok, atau mursyid..." oninput={() => page = 1} />
				</div>
			</div>
			<div class="pantau-table" use:paginasiDinamis={{ onSize: (n: number) => { pageSize = n; if (page > pageCount) page = pageCount; }, data: filtered.length }}>
				<table class="pantau-rolling-table w-full min-w-[640px] text-left text-sm">
					<colgroup>
						<col /><col /><col /><col /><col /><col />
					</colgroup>
					<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">NIS</th><th class="px-4 py-3">Nama</th><th class="px-4 py-3">Kelas</th><th class="px-4 py-3">Kelompok</th><th class="px-4 py-3">Mursyid</th><th class="px-4 py-3">Status roling</th></tr></thead>
					<tbody class="divide-y divide-line">
						{#each pageRows as row}
							<tr><td data-label="NIS">{row.nis}</td><td data-label="Nama"><span class="block font-medium text-ink">{row.nama}</span></td><td data-label="Kelas">{row.kelas || '—'}</td><td data-label="Kelompok">{row.nama_kelompok || row.kode_kelompok || '—'}</td><td class="is-left" data-label="Mursyid">{row.nama_mursyid || '—'}</td><td data-label="Status roling"><StatusBadge value="Belum roling" /></td></tr>
						{:else}
							<tr><td colspan="6" class="p-8 text-center text-muted">{loading ? 'Memuat pantauan…' : 'Semua santri sudah roling pada bulan ini.'}</td></tr>
						{/each}
					</tbody>
				</table>
			</div>
			<div data-paginasi class="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
				<span>Menampilkan {filtered.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filtered.length)} dari {filtered.length}</span>
				<div class="flex items-center gap-2">
					<button type="button" disabled={page <= 1} onclick={() => page--}>Sebelumnya</button>
					<span class="pagination-active" aria-current="page">Halaman {page}/{pageCount}</span>
					<button type="button" disabled={page >= pageCount} onclick={() => page++}>Berikutnya</button>
				</div>
			</div>
		</section>
	</div>
{/if}

<style>
	.pantau-tabs { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
	.pantau-pending-pill { border-radius:999px; border:1px solid #f0d3a4; background:#fdf6e7; padding:4px 10px; font-size:11px; font-weight:650; color:#8a5a12; }
	.pantau-cards { display:flex; align-items:flex-start; gap:12px; min-height:0; }
	.pantau-card { display:flex; flex-direction:column; flex:1 1 0; min-width:0; min-height:0; overflow:hidden; }
	.pantau-card.is-pantau { flex:1.35 1 0; }
	.pantau-card.is-approval { flex:1 1 0; }
	.pantau-card-head { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; flex:0 0 auto; }
	.pantau-counts { display:flex; flex-wrap:wrap; gap:6px; flex-shrink:0; }
	.pantau-counts span { padding:4px 8px; font-size:10.5px; }
	.pantau-counts .is-warn { background:#fdf6e7; color:#8a5a12; }
	.pantau-counts .is-ok { background:#effaf2; color:#0a5c2e; }
	.pantau-counts strong { font-size:13px; }
	.approval-jenis { display:inline-block; border-radius:999px; padding:2px 7px; font-size:9.5px; font-weight:700; letter-spacing:.02em; }
	.approval-jenis.is-setoran { background:#e8f1fb; color:#1d4f82; }
	.approval-jenis.is-rolling { background:#f0eafb; color:#5a3a8a; }
	.approval-count { flex-shrink:0; border-radius:999px; background:#fdf6e7; padding:4px 9px; font-size:10.5px; font-weight:700; color:#8a5a12; }
	.approval-count.is-empty { background:#effaf2; color:#0a5c2e; }
	.pantau-controls { display:grid; grid-template-columns:186px minmax(0,1fr); align-items:end; gap:10px; flex:0 0 auto; }
	.pantau-search { display:flex; flex-direction:column; gap:6px; min-width:0; }
	.pantau-search-label { font-size:12px; font-weight:650; color:var(--color-ink); }
	.pantau-search :global(.search-field) { align-self:flex-start; }
	.pantau-search :global(.search-field.expanded) { width:100%; }
	.pantau-search :global(.search-field > input) { flex:1 1 auto; }
	.pantau-table { flex:1 1 auto; min-height:0; overflow:auto; }
	.pantau-table table { width:100%; }
	.pantau-table :is(th, td) { min-width:0 !important; }
	.pantau-table :is(th, td):nth-child(2) { width:auto !important; min-width:0 !important; }
	.pantau-table td.is-left { text-align:left !important; }
	.pantau-rolling-table { table-layout:fixed; }
	.pantau-rolling-table col:nth-child(1) { width:118px; }
	.pantau-rolling-table col:nth-child(3) { width:64px; }
	.pantau-rolling-table col:nth-child(4) { width:118px; }
	.pantau-rolling-table col:nth-child(5) { width:160px; }
	.pantau-rolling-table col:nth-child(6) { width:128px; }
	.pantau-rolling-table :is(th, td) { padding-left:16px !important; padding-right:16px !important; }
	.pantau-table .pantau-rolling-table tbody tr { height:auto !important; }
	.pantau-table .pantau-rolling-table tbody td { height:auto !important; white-space:normal !important; }
	.pantau-rolling-table thead th:nth-child(2),
	.pantau-rolling-table thead th:nth-child(5) { text-align:left !important; }
	.pantau-input-table td.is-done { color:#15803d; font-weight:600; }
	.pantau-input-table td.is-pending { color:#b45309; font-weight:600; }
	.approval-scroll { flex:1 1 auto; min-height:0; max-height:620px; overflow:auto; }
	.approval-history-head { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 16px 4px; }
	.approval-clear {
		height:auto !important;
		min-height:0 !important;
		padding:3px 9px !important;
		border:1px solid #f0c9c9 !important;
		border-radius:6px !important;
		background:#fff6f6 !important;
		color:#a12222 !important;
		font-size:10.5px !important;
		font-weight:650 !important;
		line-height:1.4 !important;
	}
	.approval-clear:hover:not(:disabled) { border-color:#d98a8a !important; background:#fdecec !important; }
	.approval-clear:disabled { opacity:.55; }
	@media (min-width:768px) {
		.pantau-input-table :is(th, td).is-num { padding-right:16px !important; text-align:right !important; }
	}
	@media (min-width:1024px) {
		.pantau-rolling-table col:nth-child(1) { width:130px; }
		.pantau-rolling-table col:nth-child(3) { width:76px; }
		.pantau-rolling-table col:nth-child(4) { width:132px; }
		.pantau-rolling-table col:nth-child(5) { width:230px; }
		.pantau-rolling-table col:nth-child(6) { width:134px; }
	}
	.approval-table { table-layout:fixed; }
	.approval-table :is(th, td) { overflow-wrap:anywhere; white-space:normal; }
	.approval-actions { display:grid; gap:4px; }
	.approval-actions :global(.ui-button), .approval-actions > button { width:100%; }
	.approval-reason { display:block; margin-top:2px; font-size:10.5px; line-height:1.4; color:var(--color-muted); white-space:pre-line; }
	@media (max-width:1023px) {
		.pantau-tabs { margin-bottom:10px; }
		.pantau-cards { display:block; }
		.pantau-card { margin-bottom:12px; }
		.pantau-card.is-pantau, .pantau-card.is-approval { flex:none; }
		.pantau-table, .approval-scroll { max-height:460px; }
	}
	@media (max-width:640px) {
		.pantau-controls { grid-template-columns:1fr; }
	}

	/* Tabel pantau berubah menjadi kartu ringkas di HP. */
	@media (max-width:767px) {
		.pantau-table,
		.approval-scroll {
			max-height: none !important;
			overflow: visible !important;
		}

		.pantau-table table,
		.approval-table {
			display: block;
			table-layout: auto;
			min-width: 0 !important;
		}

		.pantau-table thead,
		.approval-table thead,
		.approval-table colgroup {
			display: none;
		}

		.pantau-table tbody,
		.approval-table tbody {
			display: grid;
			gap: 8px;
			padding: 10px;
		}

		.pantau-table tbody tr,
		.approval-table tbody tr {
			display: grid;
			height: auto !important;
			padding: 10px;
			border: 1px solid var(--color-line);
			background: var(--color-paper);
		}

		.pantau-table tbody td,
		.approval-table tbody td {
			display: flex;
			flex-direction: column;
			gap: 3px;
			min-width: 0 !important;
			height: auto !important;
			padding: 0 !important;
			border: 0 !important;
			text-align: left !important;
			white-space: normal !important;
			overflow-wrap: anywhere;
		}

		.pantau-table tbody td::before,
		.approval-table tbody td::before {
			content: attr(data-label);
			color: var(--color-muted);
			font-size: 9px;
			font-weight: 700;
			letter-spacing: .06em;
			line-height: 1.2;
			text-transform: uppercase;
		}

		.pantau-input-table tbody tr {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			grid-template-areas:
				'kelompok kelompok'
				'muhaffidh muhaffidh'
				'santri status'
				'sudah belum';
			gap: 8px 12px;
		}
		.pantau-input-table tbody td:nth-child(1) { grid-area: kelompok; }
		.pantau-input-table tbody td:nth-child(2) { grid-area: muhaffidh; }
		.pantau-input-table tbody td:nth-child(3) { grid-area: santri; }
		.pantau-input-table tbody td:nth-child(4) { grid-area: sudah; }
		.pantau-input-table tbody td:nth-child(5) { grid-area: belum; }
		.pantau-input-table tbody td:nth-child(6) { grid-area: status; align-items: flex-end; text-align: right !important; }

		.pantau-rolling-table tbody tr {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			grid-template-areas:
				'nama nama'
				'nis kelas'
				'kelompok mursyid'
				'status status';
			gap: 8px 12px;
		}
		.pantau-rolling-table tbody td:nth-child(1) { grid-area: nis; }
		.pantau-rolling-table tbody td:nth-child(2) { grid-area: nama; font-size: 14px; }
		.pantau-rolling-table tbody td:nth-child(3) { grid-area: kelas; align-items: flex-end; text-align: right !important; }
		.pantau-rolling-table tbody td:nth-child(4) { grid-area: kelompok; }
		.pantau-rolling-table tbody td:nth-child(5) { grid-area: mursyid; align-items: flex-end; text-align: right !important; }
		.pantau-rolling-table tbody td:nth-child(6) { grid-area: status; }
		.pantau-rolling-table tbody td:nth-child(2)::before { display: none; }

		.approval-table tbody tr {
			grid-template-columns: minmax(0, 1fr);
			gap: 7px;
		}
		.approval-table tbody td[data-label='Aksi']::before {
			display: none;
		}
		.approval-table .approval-actions {
			display: flex;
			gap: 6px;
		}
		.approval-table .approval-actions :global(.ui-button),
		.approval-table .approval-actions > button {
			flex: 1;
			width: auto;
		}

		.pantau-table tbody td[colspan],
		.approval-table tbody td[colspan] {
			grid-column: 1 / -1;
			align-items: center;
			text-align: center !important;
		}
	}
</style>
