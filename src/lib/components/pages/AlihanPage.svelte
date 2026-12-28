<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { batasTahunAktif } from '#lib/tahun-ajaran.js';
	import Button from '../ui/Button.svelte';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import DateField from '../ui/DateField.svelte';
	import SearchField from '../ui/SearchField.svelte';
	import { formatTanggalSingkat, hariIniJakarta, tambahHari } from '#lib/tanggal.js';
	import { labelSesiAlihan, statusWaktuAlihan } from '#lib/alihan.js';
	import { hitungAngka } from '#lib/actions/number-counter.js';
	import Skeleton from '../ui/Skeleton.svelte';
	import SkeletonTabel from '../ui/SkeletonTabel.svelte';

	let { user }: { user: { peran: string[] } } = $props();
	let groups = $state<any[]>([]);
	let transfers = $state<any[]>([]);
	let people = $state<any[]>([]);
	let search = $state('');
	let statusFilter = $state('semua');
	let filterTanggal = $state('');
	let tableWrapEl = $state<HTMLElement | null>(null);
	let cardsEl = $state<HTMLElement | null>(null);
	let activePage = $state(1);
	let dialog = $state<any>(null);
	let error = $state('');
	let notice = $state('');
	let loading = $state(true);
	let saving = $state(false);
	let batasTanggal = $state<{ min: string; max: string } | null>(null);
	const today = hariIniJakarta();
	const PANTAU_PER_HALAMAN = 6;
	const admin = $derived(user.peran.some((role) => ['admin', 'super_admin', 'sekretaris', 'operator'].includes(role)));

	const tasmi = $derived(groups.filter((group) => !group.jenis || ["Tasmi'", 'Tasmi'].includes(group.jenis)));
	const daftarAlihan = $derived(transfers.filter((item) => item.status === 'Aktif'));

	function statusWaktu(item: any) {
		return statusWaktuAlihan(item, today);
	}

	function toneWaktu(item: any): 'green' | 'blue' | 'amber' | 'neutral' {
		const status = statusWaktu(item);
		if (status === 'Berlangsung') return 'green';
		if (status === 'Terjadwal') return 'blue';
		if (status === 'Berakhir') return 'amber';
		return 'neutral';
	}

	function alihanPada(groupId: string, hanyaHariIni = false) {
		return daftarAlihan.find((item) => {
			if (String(item.kelompok_id) !== String(groupId)) return false;
			return hanyaHariIni ? item.mulai <= today && item.selesai >= today : true;
		}) || null;
	}

	function alihanTampil(groupId: string) {
		return alihanPada(groupId, true)
			|| daftarAlihan.find((item) => String(item.kelompok_id) === String(groupId) && item.mulai > today)
			|| null;
	}

	function statusKelompok(group: any) {
		if (alihanPada(group.id, true)) return 'Sedang dialihkan';
		if (daftarAlihan.some((item) => String(item.kelompok_id) === String(group.id) && item.mulai > today)) return 'Terjadwal';
		return 'Normal';
	}

	function toneKelompok(group: any): 'green' | 'blue' | 'amber' {
		const status = statusKelompok(group);
		if (status === 'Sedang dialihkan') return 'amber';
		if (status === 'Terjadwal') return 'blue';
		return 'green';
	}

	const urutanWaktu: Record<string, number> = { Berlangsung: 0, Terjadwal: 1, Berakhir: 2, Selesai: 3 };
	const active = $derived.by(() => {
		const tersaring = filterTanggal
			? daftarAlihan.filter((item) => String(item.mulai) <= filterTanggal && String(item.selesai) >= filterTanggal)
			: daftarAlihan;
		return [...tersaring].sort((a, b) => (
			(urutanWaktu[statusWaktu(a)] ?? 9) - (urutanWaktu[statusWaktu(b)] ?? 9)
			|| String(a.mulai).localeCompare(String(b.mulai))
		));
	});
	const berakhirCount = $derived(daftarAlihan.filter((item) => statusWaktu(item) === 'Berakhir').length);
	const displayed = $derived(tasmi.filter((group) => {
		const cocokCari = `${group.nama} ${group.nama_muhaffidh || ''} ${group.nomor || ''}`
			.toLowerCase()
			.includes(search.trim().toLowerCase());
		const cocokStatus = statusFilter === 'semua' || statusKelompok(group) === statusFilter;
		return cocokCari && cocokStatus;
	}));
	const activeRows = $derived(active.slice((activePage - 1) * PANTAU_PER_HALAMAN, activePage * PANTAU_PER_HALAMAN));
	const activePageCount = $derived(Math.max(1, Math.ceil(active.length / PANTAU_PER_HALAMAN)));

	function resetScrollKelola() {
		if (tableWrapEl) tableWrapEl.scrollTop = 0;
		if (cardsEl) cardsEl.scrollTop = 0;
	}

	$effect(() => {
		if (activePage > activePageCount) activePage = activePageCount;
	});

	const groupName = (id: string) => groups.find((group) => group.id === id)?.nama || '—';
	const personName = (id: string) => people.find((person) => person.id === id)?.nama || '—';

	/** Kelompok tujuan harus berbeda dan punya muhaffidh lain. */
	function targetCandidates(group: any) {
		const muhaffidh = String(group?.muhaffidh_id || '');
		return tasmi.filter((calon) => (
			String(calon.id) !== String(group?.id)
			&& Boolean(calon.muhaffidh_id)
			&& String(calon.muhaffidh_id) !== muhaffidh
			&& (!calon.jenis || ["Tasmi'", 'Tasmi'].includes(calon.jenis))
		));
	}

	const dialogTargets = $derived(dialog ? targetCandidates(dialog.group) : []);
	const dialogMinMulai = $derived(dialog?.alihan_sebelumnya
		? tambahHari(dialog.alihan_sebelumnya.selesai, 1)
		: batasTanggal?.min);

	onMount(() => {
		void load();
	});

	async function load() {
		loading = true;
		try {
			void batasTahunAktif().then((batas) => { batasTanggal = batas; });
			[groups, transfers, people] = await Promise.all([api('/master/kelompok'), api('/master/alihan'), api('/orang')]);
		} catch (e) {
			error = e instanceof Error ? e.message : 'Data belum dapat dimuat.';
		} finally {
			loading = false;
		}
	}

	function open(group: any) {
		if (!targetCandidates(group).length) {
			error = 'Belum ada kelompok tujuan dengan muhaffidh berbeda. Ubah muhaffidh kelompok lain terlebih dahulu.';
			notice = '';
			return;
		}
		const sebelumnya = alihanTampil(group.id);
		const mulai = sebelumnya ? tambahHari(sebelumnya.selesai, 1) : today;
		dialog = {
			group,
			alihan_sebelumnya: sebelumnya,
			target_kelompok_id: '',
			mulai: mulai < today ? today : mulai,
			selesai: '',
			alasan: '',
			sesi: 'pagi,sore'
		};
		error = '';
		notice = '';
	}

	function tutupDialog() {
		dialog = null;
		error = '';
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		saving = true;
		error = '';
		try {
			await api(`/master/kelompok/alihkan/${dialog.group.id}`, {
				method: 'POST',
				body: {
					target_kelompok_id: dialog.target_kelompok_id,
					mulai: dialog.mulai,
					selesai: dialog.selesai,
					sesi: dialog.sesi,
					alasan: dialog.alasan
				}
			});
			const terjadwal = dialog.mulai > today;
			dialog = null;
			await load();
			notice = terjadwal ? 'Alihan terjadwal disimpan.' : 'Kelompok dialihkan.';
		} catch (e) {
			error = e instanceof Error ? e.message : 'Kelompok belum dapat dialihkan.';
		} finally {
			saving = false;
		}
	}

	async function finish(item: any) {
		try {
			await api(`/master/alihan/${item.id}/akhiri`, { method: 'POST', body: {} });
			await load();
			notice = item.selesai < today ? 'Alihan ditutup.' : 'Alihan diakhiri.';
		} catch (e) {
			error = e instanceof Error ? e.message : 'Alihan belum dapat diakhiri.';
		}
	}
</script>

<div class="alihan-head">
	<h2 class="text-xl font-semibold text-white">Alihkan</h2>
	<p class="mt-1 text-sm text-white">Alihkan akses kelompok tasmi' sementara pada sesi yang dipilih.</p>
</div>

{#if error && !dialog}
	<div role="alert" class="mb-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>
{/if}
{#if notice}
	<div role="status" class="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>
{/if}
{#if !admin}
	<div class="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">Anda hanya bisa melihat. Hanya admin, sekretaris, atau operator yang dapat mengalihkan.</div>
{/if}

<div class="alihan-layout">
	<section class="alihan-panel alihan-panel-kelola" aria-labelledby="kelola-alihan-title">
		<div class="alihan-panel-head">
			<div class="alihan-panel-title">
				<h3 id="kelola-alihan-title">Kelola alihan</h3>
				<p>Pilih kelompok asal, lalu tentukan penerima, sesi, dan periode.</p>
			</div>
			<div class="alihan-tools">
				<select bind:value={statusFilter} onchange={resetScrollKelola} aria-label="Filter status alihan" class="alihan-filter">
					<option value="semua">Semua status</option>
					<option value="Normal">Normal</option>
					<option value="Sedang dialihkan">Sedang dialihkan</option>
					<option value="Terjadwal">Terjadwal</option>
				</select>
				<SearchField bind:value={search} ariaLabel="Cari kelompok atau muhaffidh" placeholder="Cari kelompok / muhaffidh..." oninput={resetScrollKelola} />
			</div>
		</div>

		<div class="alihan-cards" aria-label="Daftar kelompok tasmi" bind:this={cardsEl}>
			{#each displayed as group}
				{@const sesi = alihanTampil(group.id)}
				{@const adaTujuan = targetCandidates(group).length > 0}
				<article class="alihan-card">
					<header class="alihan-card-head">
						<div class="alihan-card-title">
							<strong>{group.nama}</strong>
							<span>{group.nama_muhaffidh || '—'} · {group.jumlah_santri ?? '—'} santri</span>
						</div>
						<StatusBadge value={statusKelompok(group)} tone={toneKelompok(group)} />
					</header>
					<dl class="alihan-card-grid">
						<div><dt>Muhaffidh</dt><dd>{group.nama_muhaffidh || '—'}</dd></div>
						<div><dt>Santri</dt><dd>{group.jumlah_santri ?? '—'}</dd></div>
						<div class="alihan-card-wide"><dt>Sesi alihan</dt><dd>{sesi ? labelSesiAlihan(sesi.sesi) : '—'}</dd></div>
					</dl>
					{#if admin}
						<footer class="alihan-card-actions">
							<Button type="button" onclick={() => open(group)} disabled={!adaTujuan} title={adaTujuan ? '' : 'Belum ada kelompok tujuan dengan muhaffidh berbeda'}>Alihkan</Button>
						</footer>
					{/if}
				</article>
			{:else}
				{#if loading}
					{#each Array.from({ length: 4 }) as _}
						<article class="alihan-card alihan-card-skeleton" aria-hidden="true">
							<div class="alihan-card-skeleton-head"><Skeleton w="58%" h={14} /><Skeleton w={62} h={18} r={999} /></div>
							<Skeleton w="46%" h={11} />
							<Skeleton w="100%" h={34} r={8} />
							<Skeleton w={96} h={34} r={8} />
						</article>
					{/each}
				{:else}
					<p class="alihan-cards-empty">Belum ada kelompok tasmi'.</p>
				{/if}
			{/each}
		</div>

		<div class="alihan-table-wrap" bind:this={tableWrapEl}>
			<table class="alihan-table">
				<thead>
					<tr>
						<th>Kelompok</th>
						<th>Muhaffidh</th>
						<th>Santri</th>
						<th>Sesi</th>
						<th>Status</th>
						<th>Aksi</th>
					</tr>
				</thead>
				<tbody>
					{#each displayed as group}
						{@const sesi = alihanTampil(group.id)}
						{@const adaTujuan = targetCandidates(group).length > 0}
						<tr>
							<td>{group.nama}</td>
							<td>{group.nama_muhaffidh || '—'}</td>
							<td>{group.jumlah_santri ?? '—'}</td>
							<td>{sesi ? labelSesiAlihan(sesi.sesi) : '—'}</td>
							<td><StatusBadge value={statusKelompok(group)} tone={toneKelompok(group)} /></td>
							<td>
								{#if admin}
									<Button type="button" size="sm" onclick={() => open(group)} disabled={!adaTujuan} title={adaTujuan ? '' : 'Belum ada kelompok tujuan dengan muhaffidh berbeda'}>Alihkan</Button>
								{:else}
									—
								{/if}
							</td>
						</tr>
					{:else}
						<tr>
							<td colspan="6" class="p-4">
								{#if loading}<SkeletonTabel baris={6} kolom={6} />
								{:else}<p class="p-4 text-center text-muted">Belum ada kelompok tasmi'.</p>{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		<div class="alihan-kelola-foot">
			<span><span use:hitungAngka={displayed.length}>{displayed.length}</span> kelompok</span>
		</div>
	</section>

	<section class="alihan-panel alihan-panel-pantau" aria-labelledby="pantau-alihan-title">
		<div class="alihan-panel-head">
			<div class="alihan-panel-title">
				<h3 id="pantau-alihan-title">Pantauan alihan</h3>
				<p>
					{#if berakhirCount}
						{berakhirCount} alihan berakhir menunggu ditutup.
					{:else}
						Alihan yang sedang berlangsung dan terjadwal.
					{/if}
				</p>
			</div>
			<span class="alihan-count"><span use:hitungAngka={active.length}>{active.length}</span> alihan</span>
		</div>

		<div class="alihan-pantau-tools">
			<label class="alihan-date-filter">
				<span>Tanggal</span>
				<DateField bind:value={filterTanggal} onchange={() => (activePage = 1)} />
			</label>
			{#if filterTanggal}
				<button type="button" class="alihan-clear" onclick={() => { filterTanggal = ''; activePage = 1; }}>Semua tanggal</button>
			{/if}
		</div>

		<div class="alihan-list" aria-live="polite">
			{#each activeRows as item}
				<article class="alihan-item">
					<div class="alihan-item-main">
						<div class="alihan-item-title">
							<strong>{groupName(item.kelompok_id)}</strong>
							<StatusBadge value={statusWaktu(item)} tone={toneWaktu(item)} />
						</div>
						<p class="alihan-item-sub">
							{personName(item.penerima_id)} · {formatTanggalSingkat(item.mulai)}–{formatTanggalSingkat(item.selesai)} · {labelSesiAlihan(item.sesi)}
						</p>
						{#if item.alasan}
							<p class="alihan-item-meta" title={item.alasan}>{item.alasan}</p>
						{/if}
					</div>
					{#if admin}
						<div class="alihan-item-actions">
							<Button type="button" size="sm" variant="secondary" onclick={() => finish(item)}>
								{item.selesai < today ? 'Tutup' : 'Akhiri'}
							</Button>
						</div>
					{/if}
				</article>
			{:else}
				<p class="alihan-empty">
					{filterTanggal ? 'Tidak ada alihan pada tanggal tersebut.' : 'Belum ada alihan aktif. Buat alihan dari kartu Kelola alihan.'}
				</p>
			{/each}
		</div>

		{#if active.length}
			<div data-paginasi>
				<span>Menampilkan {(activePage - 1) * PANTAU_PER_HALAMAN + 1}–{Math.min(activePage * PANTAU_PER_HALAMAN, active.length)} dari {active.length} alihan</span>
				<div>
					<button disabled={activePage <= 1} onclick={() => activePage--}>Sebelumnya</button>
					<span class="pagination-active" aria-current="page">Halaman {activePage} / {activePageCount}</span>
					<button disabled={activePage >= activePageCount} onclick={() => activePage++}>Berikutnya</button>
				</div>
			</div>
		{/if}
	</section>
</div>

{#if dialog}
	<div role="dialog" aria-modal="true" aria-label={`Alihkan ${dialog.group.nama}`} tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4">
		<form onsubmit={save} class="dialog-panel max-h-[90dvh] w-full max-w-xl overflow-auto rounded-xl border border-line bg-white p-5">
			<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={tutupDialog}>×</button>
			<h3>Alihkan {dialog.group.nama}</h3>
			<p class="alihan-dialog-info">Pilih kelompok tujuan. Satu alihan berlaku untuk seluruh santri dalam kelompok ini, bukan per santri. Muhaffidh penerima dapat mengisi setoran hanya pada sesi yang dipilih sampai tanggal selesai.</p>
			{#if dialog.alihan_sebelumnya}
				<p class="alihan-dialog-info">Kelompok ini sudah memiliki alihan sampai {formatTanggalSingkat(dialog.alihan_sebelumnya.selesai)}. Tanggal mulai diisi setelah periode tersebut agar tidak tumpang tindih.</p>
			{/if}
			{#if error}
				<p role="alert" class="alihan-dialog-error">{error}</p>
			{/if}
			<div class="alihan-dialog-grid">
				<label>Kelompok tujuan
					<select bind:value={dialog.target_kelompok_id} required class="field">
						<option value="">— pilih kelompok —</option>
						{#each dialogTargets as group}
							<option value={group.id}>{group.nama} · {group.nama_muhaffidh || '—'}</option>
						{/each}
					</select>
				</label>
				<label>Sesi alihan
					<select bind:value={dialog.sesi} class="field">
						<option value="pagi,sore">Pagi &amp; Sore</option>
						<option value="pagi">Pagi saja</option>
						<option value="sore">Sore saja</option>
					</select>
				</label>
				<label>Mulai
					<DateField bind:value={dialog.mulai} min={dialogMinMulai} max={batasTanggal?.max} required />
				</label>
				<label>Selesai
					<DateField bind:value={dialog.selesai} min={dialog.mulai || dialogMinMulai} max={batasTanggal?.max} required />
				</label>
				<label class="alihan-dialog-wide">Alasan
					<input bind:value={dialog.alasan} required placeholder="mis. muhaffidh sakit / sesi tertentu" class="field" />
				</label>
			</div>
			<p class="alihan-dialog-hint">Alihan hanya berlaku pada sesi yang dipilih. Muhaffidh asal tetap dapat mengisi sesi lain dan hanya dapat melihat pada sesi yang dialihkan.</p>
			<div class="alihan-dialog-actions">
				<Button type="button" variant="secondary" onclick={tutupDialog} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan alihan'}</Button>
			</div>
		</form>
	</div>
{/if}

<style>
	.alihan-head {
		flex: 0 0 auto;
		margin-bottom: 12px;
	}
	.alihan-layout {
		display: grid;
		grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
		gap: var(--ds-space-4, 16px);
		flex: 1 1 auto;
		min-height: 0;
	}
	.alihan-panel {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border: 1px solid var(--color-line);
		background: var(--color-paper);
	}
	.alihan-panel-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--ds-space-2) var(--ds-space-3);
		flex: 0 0 auto;
		padding: var(--ds-space-3) var(--ds-space-4);
		border-bottom: 1px solid var(--color-line);
	}
	.alihan-panel-title {
		min-width: 0;
	}
	.alihan-panel-title h3 {
		margin: 0;
	}
	.alihan-panel-title p {
		margin: 2px 0 0;
		color: var(--color-muted);
		font-size: var(--ds-font-caption);
		line-height: 1.4;
	}
	.alihan-tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--ds-space-2);
		margin-left: auto;
	}
	.alihan-filter {
		width: auto;
		min-width: 150px;
	}
	.alihan-count {
		color: var(--color-muted);
		font-size: var(--ds-font-caption);
		font-weight: 600;
		white-space: nowrap;
	}
	.alihan-table-wrap {
		flex: 1 1 auto;
		min-height: 0;
		overflow-x: hidden;
		overflow-y: auto;
		overscroll-behavior: contain;
	}
	.alihan-table {
		width: 100%;
	}
	.alihan-table thead th {
		position: sticky;
		top: 0;
		z-index: 2;
		background: var(--color-cream, #f7f5ef);
	}
	.alihan-table-wrap :global(table td) {
		text-align: center;
	}
	.alihan-kelola-foot {
		display: flex;
		align-items: center;
		flex: 0 0 auto;
		min-height: 44px;
		padding: 8px var(--ds-space-4);
		border-top: 1px solid var(--color-line);
		color: var(--color-muted);
		font-size: var(--ds-font-caption);
		line-height: var(--ds-line-height-body);
	}
	.alihan-cards {
		display: none;
	}
	.alihan-card-skeleton-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
	.alihan-card {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
		padding: var(--ds-space-4);
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-card);
		background: var(--color-paper);
	}
	.alihan-card-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 10px;
	}
	.alihan-card-title {
		min-width: 0;
	}
	.alihan-card-title strong {
		display: block;
		color: var(--color-ink);
		font-size: 14px;
		font-weight: 600;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	.alihan-card-title span {
		display: block;
		margin-top: 2px;
		color: var(--color-muted);
		font-size: 12px;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	.alihan-card-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px 12px;
		margin: 0;
	}
	.alihan-card-grid div {
		min-width: 0;
	}
	.alihan-card-grid dt {
		color: var(--color-muted);
		font-size: 12px;
		font-weight: 600;
		letter-spacing: 0.03em;
		text-transform: uppercase;
	}
	.alihan-card-grid dd {
		margin: 2px 0 0;
		color: var(--color-ink);
		font-size: 13px;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}
	.alihan-card-wide {
		grid-column: 1 / -1;
	}
	.alihan-card-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		padding-top: 2px;
	}
	.alihan-cards-empty {
		grid-column: 1 / -1;
		padding: 28px 12px;
		color: var(--color-muted);
		font-size: 13px;
		text-align: center;
	}
	.alihan-pantau-tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--ds-space-2);
		flex: 0 0 auto;
		padding: 10px var(--ds-space-4);
		border-bottom: 1px solid var(--color-line);
		background: var(--color-cream);
	}
	.alihan-date-filter {
		display: flex;
		align-items: center;
		gap: var(--ds-space-2);
	}
	.alihan-date-filter > span {
		color: var(--color-muted);
		font-size: var(--ds-font-caption);
		font-weight: 600;
		white-space: nowrap;
	}
	.alihan-date-filter :global(.date-field) {
		margin-top: 0;
		width: 168px;
	}
	.alihan-clear {
		min-height: var(--ds-control-height-sm, 34px);
		padding: 0 var(--ds-space-3);
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-control);
		background: var(--color-paper);
		color: var(--color-ink);
		font-size: var(--ds-font-caption);
		font-weight: 500;
	}
	.alihan-clear:hover {
		background: var(--color-cream);
	}
	.alihan-list {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: var(--ds-space-2);
		padding: var(--ds-space-3) var(--ds-space-4);
		overflow: auto;
	}
	.alihan-item {
		display: flex;
		align-items: center;
		gap: var(--ds-space-3);
		padding: 8px 10px;
		border: 1px solid var(--color-line);
		background: var(--color-paper);
	}
	.alihan-item-main {
		flex: 1 1 auto;
		min-width: 0;
	}
	.alihan-item-title {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}
	.alihan-item-title strong {
		min-width: 0;
		color: var(--color-ink);
		font-size: 13px;
		font-weight: 600;
		line-height: 1.3;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.alihan-item-sub {
		margin: 2px 0 0;
		color: var(--color-muted);
		font-size: 12px;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	.alihan-item-meta {
		margin: 2px 0 0;
		color: var(--color-muted);
		font-size: 12px;
		line-height: 1.4;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.alihan-item-actions {
		flex: 0 0 auto;
	}
	.alihan-empty {
		margin: auto;
		padding: 24px 12px;
		color: var(--color-muted);
		font-size: 13px;
		line-height: 1.5;
		text-align: center;
	}
	.alihan-dialog-info {
		margin-top: 12px;
		padding: 10px 12px;
		border: 1px solid var(--color-line);
		background: var(--color-cream);
		font-size: 13px;
		line-height: 1.5;
	}
	.alihan-dialog-error {
		margin-top: 12px;
		padding: 10px 12px;
		border: 1px solid #fecdd3;
		background: #fff1f2;
		color: #be123c;
		font-size: 13px;
	}
	.alihan-dialog-grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: 12px;
		margin-top: 16px;
	}
	.alihan-dialog-wide {
		min-width: 0;
	}
	.alihan-dialog-hint {
		margin-top: 12px;
		color: var(--color-muted);
		font-size: 12px;
		line-height: 1.5;
	}
	.alihan-dialog-actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 16px;
	}

	@media (min-width: 640px) {
		.alihan-dialog-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.alihan-dialog-wide {
			grid-column: 1 / -1;
		}
	}

	@media (max-width: 1023px) {
		.alihan-layout {
			display: flex;
			flex-direction: column;
			flex: 1 1 auto;
			min-height: 0;
			gap: var(--ds-space-3);
			overflow: hidden;
		}
		.alihan-panel {
			flex: 1 1 0;
			overflow: hidden;
		}
		.alihan-panel-kelola {
			flex: 1.6 1 0;
		}
		.alihan-panel + .alihan-panel {
			margin-top: 0;
		}
		.alihan-panel-head {
			padding: var(--ds-space-3);
		}
		.alihan-table-wrap {
			display: none !important;
		}
		.alihan-cards {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			align-content: start;
			flex: 1 1 auto;
			min-height: 0;
			gap: 10px;
			padding: var(--ds-space-3);
			overflow-x: hidden;
			overflow-y: auto;
			overscroll-behavior: contain;
		}
		.alihan-kelola-foot {
			padding: 8px var(--ds-space-3);
		}
		.alihan-tools {
			width: 100%;
			margin-left: 0;
		}
		.alihan-filter {
			flex: 1 1 150px;
		}
		.alihan-list {
			overflow-x: hidden;
			overflow-y: auto;
		}
	}

	@media (max-width: 767px) {
		.alihan-cards {
			grid-template-columns: 1fr;
			padding: var(--ds-space-2) 0;
		}
		.alihan-card-actions :global(.ui-button) {
			flex: 1 1 100%;
		}
		.alihan-dialog-actions :global(.ui-button) {
			flex: 1 1 0;
		}
		.alihan-item {
			align-items: flex-start;
			flex-direction: column;
			gap: 8px;
		}
		.alihan-item-actions {
			width: 100%;
		}
		.alihan-item-actions :global(.ui-button) {
			width: 100%;
		}
	}
</style>
