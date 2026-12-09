<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { batasTahunAktif } from '#lib/tahun-ajaran.js';
	import Button from '../ui/Button.svelte';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import DateField from '../ui/DateField.svelte';
	import { formatTanggal, formatTanggalSingkat, hariIni } from '#lib/tanggal.js';
	import { BARIS_PER_HALAMAN, paginasiDinamis } from '#lib/actions/paginasi.js';
	let { user }: { user: { peran: string[] } } = $props();
	let date = $state(hariIni());
	let month = $state(hariIni().slice(0, 7));
	let data = $state<any>({ kelompok: [], lengkap: [] });
	let rollingRows = $state<any[]>([]);
	let approvals = $state<any[]>([]);
	let tab = $state<'input' | 'roling'>('input');
	let query = $state('');
	let page = $state(1);
	let loading = $state(true);
	let error = $state('');
	let notice = $state('');
	let approvalBusy = $state<string | number>('');
	let pageSize = $state(BARIS_PER_HALAMAN);
	let batasTanggal = $state<{ min: string; max: string } | null>(null);
	const canApprove = $derived(user.peran.some((role) => ['admin', 'super_admin'].includes(role)));
	const pendingApprovals = $derived(approvals.filter((row: any) => row.status === 'diajukan'));
	const decidedApprovals = $derived(approvals.filter((row: any) => row.status !== 'diajukan').slice(0, 8));
	const rows = $derived(tab === 'input'
		? [...(data.kelompok || []).map((item: any) => ({ ...item, status_input: 'Belum lengkap' })), ...(data.lengkap || []).map((item: any) => ({ ...item, status_input: 'Lengkap' }))]
		: rollingRows);
	const filtered = $derived(rows.filter((item: any) => `${item.kode} ${item.nama} ${item.nama_muhaffidh} ${item.nama_mursyid} ${item.nis} ${item.kelas} ${item.status_input}`.toLowerCase().includes(query.trim().toLowerCase())));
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
		try { approvals = await api('/operasional/permintaan-edit'); }
		catch { approvals = []; }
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
			await api(`/operasional/permintaan-edit/${row.id}/setujui`, { method: 'POST', body: {} });
			notice = `Edit ${formatTanggal(row.tanggal)} untuk ${row.nama_kelompok || 'kelompok'} disetujui.`;
			await loadApprovals();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Permintaan edit belum dapat disetujui.';
		} finally { approvalBusy = ''; }
	}
	async function tolak(row: any) {
		const catatan = window.prompt(`Alasan menolak edit ${formatTanggal(row.tanggal)}?`, '');
		if (catatan === null) return;
		if (!catatan.trim()) { error = 'Alasan penolakan wajib diisi.'; return; }
		approvalBusy = row.id; error = ''; notice = '';
		try {
			await api(`/operasional/permintaan-edit/${row.id}/tolak`, { method: 'POST', body: { catatan: catatan.trim() } });
			notice = `Permintaan edit ${formatTanggal(row.tanggal)} ditolak.`;
			await loadApprovals();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Permintaan edit belum dapat ditolak.';
		} finally { approvalBusy = ''; }
	}
</script>

<div class="mb-5">
	<h2 class="text-xl font-semibold text-white">Pantau Input &amp; Roling</h2>
	<p class="mt-1 text-sm text-white">Pantau kelengkapan setoran harian, santri yang belum roling, dan permintaan izin edit setoran.</p>
</div>

{#if error}<p role="alert" class="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>{/if}
{#if notice}<p role="status" class="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>{/if}

<div class="pantau-tabs mb-4">
	<Button variant={tab === 'input' ? 'solid' : 'secondary'} onclick={() => chooseTab('input')}>Pantau input</Button>
	<Button variant={tab === 'roling' ? 'solid' : 'secondary'} onclick={() => chooseTab('roling')}>Belum roling</Button>
	{#if canApprove && pendingApprovals.length}
		<span class="pantau-pending-pill" title="Permintaan edit menunggu persetujuan">{pendingApprovals.length} permintaan edit menunggu</span>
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
				<label class="text-sm font-medium">Cari kelompok atau muhaffidh<input aria-label="Cari data pantauan" bind:value={query} oninput={() => page = 1} placeholder="Cari..." class="field mt-1.5" /></label>
			</div>
			<div class="pantau-table" use:paginasiDinamis={{ onSize: (n: number) => { pageSize = n; if (page > pageCount) page = pageCount; }, data: filtered.length }}>
				<table class="w-full text-left text-sm">
					<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-3 py-2">Kelompok</th><th class="px-3 py-2">Muhaffidh</th><th class="px-3 py-2">Santri</th><th class="px-3 py-2">Progres</th><th class="px-3 py-2">Status</th></tr></thead>
					<tbody class="divide-y divide-line">
						{#each pageRows as row}
							<tr>
								<td><span class="block font-medium text-ink">{row.nama || row.kode}</span></td>
								<td class="is-left">{row.nama_muhaffidh || '—'}</td>
								<td>{row.jumlah}</td>
								<td><span class="block text-emerald-700">{row.terisi} sudah</span><span class="block text-amber-700">{row.belum} belum</span></td>
								<td><StatusBadge value={row.status_input} /></td>
							</tr>
						{:else}
							<tr><td colspan="5" class="p-8 text-center text-muted">{loading ? 'Memuat pantauan…' : 'Tidak ada kelompok untuk tanggal ini.'}</td></tr>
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
						<h3 class="font-semibold text-ink">Persetujuan edit setoran</h3>
						<p class="mt-1 text-xs text-muted">Setujui agar muhaffidh dapat memperbaiki setoran tanggal lampau.</p>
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
										<td>
											<span class="block font-medium text-ink">{row.nama_kelompok || row.kode_kelompok || '—'}</span>
											<small class="block text-xs text-muted">{row.diajukan_oleh || '—'}</small>
											<span class="approval-reason">{row.alasan}</span>
										</td>
										<td class="is-left">
											<span class="block font-medium text-ink" title={formatTanggal(row.tanggal)}>{formatTanggalSingkat(row.tanggal)}</span>
											<small class="block text-xs text-muted">Diajukan {formatTanggal(row.created_at, { singkat: true, hari: false })}</small>
										</td>
										<td>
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
								<p class="mt-1 text-xs text-muted">Permintaan baru dari muhaffidh akan tampil di sini dan di Beranda admin.</p>
							</div>
						</div>
					{/if}

					{#if decidedApprovals.length}
						<div class="border-t border-line">
							<p class="px-4 pt-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted">Riwayat terbaru</p>
							<table class="approval-table w-full text-left text-sm">
								<colgroup><col /><col style="width:130px" /><col style="width:100px" /></colgroup>
								<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-2">Kelompok / Pemohon</th><th class="px-4 py-2">Tanggal</th><th class="px-4 py-2">Status</th></tr></thead>
								<tbody class="divide-y divide-line">
									{#each decidedApprovals as row}
										<tr>
											<td>
												<span class="block font-medium text-ink">{row.nama_kelompok || row.kode_kelompok || '—'}</span>
												<small class="block text-xs text-muted">{row.diajukan_oleh || '—'}{row.diputuskan_oleh ? ` · ${row.diputuskan_oleh}` : ''}</small>
											</td>
											<td class="is-left" title={formatTanggal(row.tanggal)}>{formatTanggalSingkat(row.tanggal)}</td>
											<td><StatusBadge value={row.status === 'disetujui' ? 'Disetujui' : 'Ditolak'} /></td>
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
				<label class="text-sm font-medium">Cari NIS, nama, kelas, kelompok, atau mursyid<input aria-label="Cari data pantauan" bind:value={query} oninput={() => page = 1} placeholder="Cari..." class="field mt-1.5" /></label>
			</div>
			<div class="pantau-table" use:paginasiDinamis={{ onSize: (n: number) => { pageSize = n; if (page > pageCount) page = pageCount; }, data: filtered.length }}>
				<table class="w-full min-w-[680px] text-left text-sm">
					<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">NIS</th><th class="px-4 py-3">Nama</th><th class="px-4 py-3">Kelas</th><th class="px-4 py-3">Kelompok</th><th class="px-4 py-3">Mursyid</th><th class="px-4 py-3">Status roling</th></tr></thead>
					<tbody class="divide-y divide-line">
						{#each pageRows as row}
							<tr><td>{row.nis}</td><td><span class="block font-medium text-ink">{row.nama}</span></td><td>{row.kelas || '—'}</td><td>{row.kode_kelompok || '—'}</td><td class="is-left">{row.nama_mursyid || '—'}</td><td><StatusBadge value="Belum roling" /></td></tr>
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
	.pantau-cards { display:flex; align-items:stretch; gap:12px; min-height:0; }
	.pantau-card { display:flex; flex-direction:column; flex:1 1 0; min-width:0; min-height:0; overflow:hidden; }
	.pantau-card.is-pantau { flex:1.35 1 0; }
	.pantau-card.is-approval { flex:1 1 0; }
	.pantau-card-head { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; flex:0 0 auto; }
	.pantau-counts { display:flex; flex-wrap:wrap; gap:6px; flex-shrink:0; }
	.pantau-counts span { padding:4px 8px; font-size:10.5px; }
	.pantau-counts .is-warn { background:#fdf6e7; color:#8a5a12; }
	.pantau-counts .is-ok { background:#effaf2; color:#0a5c2e; }
	.pantau-counts strong { font-size:13px; }
	.approval-count { flex-shrink:0; border-radius:999px; background:#fdf6e7; padding:4px 9px; font-size:10.5px; font-weight:700; color:#8a5a12; }
	.approval-count.is-empty { background:#effaf2; color:#0a5c2e; }
	.pantau-controls { display:grid; grid-template-columns:186px minmax(0,1fr); align-items:end; gap:10px; flex:0 0 auto; }
	.pantau-table { flex:1 1 auto; min-height:0; overflow:auto; }
	.pantau-table table { width:100%; }
	.pantau-table :is(th, td) { min-width:0 !important; }
	.pantau-table :is(th, td):nth-child(2) { width:auto !important; min-width:0 !important; }
	.pantau-table td.is-left { text-align:left !important; }
	.approval-scroll { flex:1 1 auto; min-height:0; overflow:auto; }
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
</style>
