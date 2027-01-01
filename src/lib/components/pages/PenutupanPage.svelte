<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { toast } from '#lib/toast.js';
	import Button from '../ui/Button.svelte';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import SkeletonTabel from '../ui/SkeletonTabel.svelte';
	import { BARIS_PER_HALAMAN, paginasiDinamis } from '#lib/actions/paginasi.js';
	let { user } = $props();
	let periods = $state<any[]>([]);
	let groups = $state<any[]>([]);
	let closures = $state<any[]>([]);
	let periodId = $state('');
	let query = $state('');
	let page = $state(1);
	let error = $state('');
	let notice = $state('');
	let loading = $state(true);
	$effect(() => { if (notice) { const pesan = notice; notice = ''; toast.success(pesan); } });
	$effect(() => { if (error) { const pesan = error; error = ''; toast.error(pesan); } });
	let pageSize = $state(BARIS_PER_HALAMAN);
	const canClose = $derived(user.peran.some((role: string) => ['muhaffidh', 'admin', 'super_admin'].includes(role)));
	const canReopen = $derived(user.peran.some((role: string) => ['admin', 'super_admin'].includes(role)));
	const rows = $derived(groups.map((group) => {
		const closure = closures.find((item) => String(item.kelompok_id) === String(group.id));
		return { ...group, closure, ditutup: Boolean(closure && !closure.dibuka_at) };
	}));
	const filtered = $derived(rows.filter((row) => `${row.kode} ${row.nama} ${row.nama_muhaffidh}`.toLowerCase().includes(query.trim().toLowerCase())));
	const pageRows = $derived(filtered.slice((page - 1) * pageSize, page * pageSize));
	const pageCount = $derived(Math.max(1, Math.ceil(filtered.length / pageSize)));

	onMount(() => { void load(); });
	async function load() {
		loading = true; error = '';
		try {
			[periods, groups] = await Promise.all([api('/periode'), api('/master/kelompok')]);
			periods = periods.filter((item: any) => item.jenis === 'mid');
			if (!periodId || !periods.some((item: any) => item.id === periodId)) periodId = periods.find((item: any) => item.status === 'terbuka')?.id || periods[0]?.id || '';
			await loadClosures();
		} catch (e) { error = e instanceof Error ? e.message : 'Data penutupan Mid gagal dimuat.'; }
		finally { loading = false; }
	}
	async function loadClosures() {
		closures = periodId ? await api(`/operasional/penutupan?periode_id=${encodeURIComponent(periodId)}`) : [];
		page = 1;
	}
	async function closeGroup(group: any) {
		if (!confirm(`Tutup Mid untuk ${group.nama || group.kode}? Setoran dan rubrik kelompok ini akan terkunci.`)) return;
		try { await api('/operasional/penutupan/tutup', { method: 'POST', body: { kelompok_id: group.id, periode_id: periodId } }); notice = 'Penutupan Mid disimpan.'; await loadClosures(); }
		catch (e) { error = e instanceof Error ? e.message : 'Mid belum dapat ditutup.'; }
	}
	async function reopenGroup(group: any) {
		const alasan = prompt(`Alasan membuka kembali Mid untuk ${group.nama || group.kode}:`);
		if (!alasan?.trim()) return;
		try { await api('/operasional/penutupan/buka', { method: 'POST', body: { kelompok_id: group.id, periode_id: periodId, alasan } }); notice = 'Penutupan Mid dibuka kembali.'; await loadClosures(); }
		catch (e) { error = e instanceof Error ? e.message : 'Penutupan Mid belum dapat dibuka.'; }
	}
</script>

<div class="mb-5"><h2 class="text-xl font-semibold text-white">Tutup Mid</h2><p class="mt-1 text-sm text-white">Tutup setoran dan rubrik per kelompok untuk periode Mid terpilih.</p></div>
<section class="overflow-hidden rounded-2xl border border-line bg-white">
	<div class="flex flex-wrap items-end gap-3 border-b border-line p-4"><label class="min-w-64 flex-1 text-sm font-medium">Periode Mid<select bind:value={periodId} onchange={loadClosures} class="mt-1.5 block w-full rounded-lg border border-line bg-white px-3 py-2.5"><option value="">Pilih periode</option>{#each periods as period}<option value={period.id}>{period.nama} · {period.status}</option>{/each}</select></label><label class="min-w-56 flex-1 text-sm">Cari kelompok atau muhaffidh<input aria-label="Cari kelompok atau muhaffidh" bind:value={query} oninput={() => page = 1} placeholder="Cari..." class="mt-1.5 block w-full rounded-lg border border-line px-3 py-2.5" /></label></div>
	<div class="overflow-x-auto" use:paginasiDinamis={{ onSize: (n) => { pageSize = n; if (page > pageCount) page = pageCount; }, data: filtered.length }}><table class="w-full min-w-[760px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">Kelompok</th><th class="px-4 py-3">Muhaffidh</th><th class="px-4 py-3">Status Mid</th><th class="px-4 py-3">Ditutup oleh</th><th class="px-4 py-3">Aksi</th></tr></thead><tbody class="divide-y divide-line">
		{#each pageRows as row}<tr><td class="px-4 py-3">{row.nama || row.kode}</td><td class="px-4 py-3">{row.nama_muhaffidh || '—'}</td><td class="px-4 py-3"><StatusBadge value={row.ditutup ? 'Ditutup' : row.closure?.dibuka_at ? 'Dibuka kembali' : 'Terbuka'} /></td><td class="px-4 py-3">{row.closure?.ditutup_oleh || '—'}</td><td class="px-4 py-3">{#if row.ditutup && canReopen}<button onclick={() => reopenGroup(row)} class="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold">Buka kembali</button>{:else if !row.ditutup && canClose}<Button size="sm" onclick={() => closeGroup(row)}>Tutup Mid</Button>{:else}<span class="text-xs text-muted">—</span>{/if}</td></tr>{:else}<tr><td colspan="5" class="p-4">{#if loading}<SkeletonTabel baris={5} kolom={5} />{:else}<p class="p-4 text-center text-muted">Tidak ada kelompok atau periode Mid.</p>{/if}</td></tr>{/each}
	</tbody></table></div>
	<div data-paginasi class="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted"><span>Menampilkan {filtered.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filtered.length)} dari {filtered.length}</span><div class="flex items-center gap-2"><button disabled={page <= 1} onclick={() => page--} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Sebelumnya</button><span class="pagination-active" aria-current="page">Halaman {page}/{pageCount}</span><button disabled={page >= pageCount} onclick={() => page++} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Berikutnya</button></div></div>
</section>
