<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { batasTahunAktif } from '#lib/tahun-ajaran.js';
	import Button from '../ui/Button.svelte';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import { BARIS_PER_HALAMAN, paginasiDinamis } from '#lib/actions/paginasi.js';
	let date = $state(new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10));
	let month = $state(date.slice(0, 7));
	let data = $state<any>({ kelompok: [], lengkap: [] });
	let rollingRows = $state<any[]>([]);
	let tab = $state<'input' | 'roling'>('input');
	let query = $state('');
	let page = $state(1);
	let loading = $state(true);
	let error = $state('');
	let pageSize = $state(BARIS_PER_HALAMAN);
	let batasTanggal = $state<{ min: string; max: string } | null>(null);
	const rows = $derived(tab === 'input'
		? [...(data.kelompok || []).map((item: any) => ({ ...item, status_input: 'Belum lengkap' })), ...(data.lengkap || []).map((item: any) => ({ ...item, status_input: 'Lengkap' }))]
		: rollingRows);
	const filtered = $derived(rows.filter((item: any) => `${item.kode} ${item.nama} ${item.nama_muhaffidh} ${item.nama_mursyid} ${item.nis} ${item.kelas} ${item.status_input}`.toLowerCase().includes(query.trim().toLowerCase())));
	const pageRows = $derived(filtered.slice((page - 1) * pageSize, page * pageSize));
	const pageCount = $derived(Math.max(1, Math.ceil(filtered.length / pageSize)));
	onMount(() => { void load(); });
	async function load() {
		loading = true; error = '';
		try { void batasTahunAktif().then((batas) => { batasTanggal = batas; }); data = await api(`/operasional/pantau/input?tanggal=${encodeURIComponent(date)}`); page = 1; }
		catch (e) { error = e instanceof Error ? e.message : 'Pantauan input gagal dimuat.'; }
		finally { loading = false; }
	}
	async function loadRolling() {
		loading = true; error = '';
		try { rollingRows = await api(`/operasional/pantau/roling?bulan=${encodeURIComponent(month)}`); page = 1; }
		catch (e) { error = e instanceof Error ? e.message : 'Pantauan roling gagal dimuat.'; }
		finally { loading = false; }
	}
	async function chooseTab(value: 'input' | 'roling') { tab = value; query = ''; page = 1; if (value === 'roling') await loadRolling(); else await load(); }
</script>

<div class="mb-5"><h2 class="text-xl font-semibold text-white">Pantau Input &amp; Roling</h2><p class="mt-1 text-sm text-white">Pantau kelengkapan setoran harian dan santri yang belum melakukan roling.</p></div>
{#if error}<p role="alert" class="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>{/if}
<div class="mb-4 flex gap-2"><Button variant={tab === 'input' ? 'solid' : 'secondary'} onclick={() => chooseTab('input')}>Pantau input</Button><Button variant={tab === 'roling' ? 'solid' : 'secondary'} onclick={() => chooseTab('roling')}>Belum roling</Button></div>
{#if tab === 'input'}<section class="mb-4 grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-3"><label class="text-sm font-medium">Tanggal<input type="date" bind:value={date} min={batasTanggal?.min} max={batasTanggal?.max} onchange={load} class="mt-1.5 block w-full rounded-lg border border-line px-3 py-2" /></label><div class="rounded-xl bg-amber-50 p-3"><span class="text-xs text-muted">Belum lengkap</span><strong class="mt-1 block text-xl">{data.kelompok?.length || 0} kelompok</strong></div><div class="rounded-xl bg-emerald-50 p-3"><span class="text-xs text-muted">Lengkap</span><strong class="mt-1 block text-xl">{data.lengkap?.length || 0} kelompok</strong></div></section>
{:else}<section class="mb-4 rounded-2xl border border-line bg-white p-4"><label class="text-sm font-medium">Bulan<input type="month" bind:value={month} onchange={loadRolling} class="mt-1.5 block w-full max-w-xs rounded-lg border border-line px-3 py-2" /></label><p class="mt-2 text-xs text-muted">Santri aktif yang belum memiliki catatan roling pada bulan terpilih.</p></section>{/if}
<section class="overflow-hidden rounded-2xl border border-line bg-white"><div class="border-b border-line p-3"><label class="text-xs text-muted">{tab === 'input' ? 'Cari kelompok atau muhaffidh' : 'Cari NIS, nama, kelas, kelompok, atau mursyid'}<input aria-label="Cari data pantauan" bind:value={query} oninput={() => page = 1} placeholder="Cari..." class="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm" /></label></div>
<div class="overflow-x-auto" use:paginasiDinamis={{ onSize: (n) => { pageSize = n; if (page > pageCount) page = pageCount; }, data: filtered.length }}><table class="w-full min-w-[680px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr>{#if tab === 'input'}<th class="px-4 py-3">Kelompok</th><th class="px-4 py-3">Muhaffidh</th><th class="px-4 py-3">Jumlah santri</th><th class="px-4 py-3">Sudah input</th><th class="px-4 py-3">Belum input</th><th class="px-4 py-3">Status</th>{:else}<th class="px-4 py-3">NIS</th><th class="px-4 py-3">Nama</th><th class="px-4 py-3">Kelas</th><th class="px-4 py-3">Kelompok</th><th class="px-4 py-3">Mursyid</th><th class="px-4 py-3">Status roling</th>{/if}</tr></thead><tbody class="divide-y divide-line">
	{#each pageRows as row}<tr>{#if tab === 'input'}<td class="px-4 py-3">{row.nama || row.kode}</td><td class="px-4 py-3">{row.nama_muhaffidh || '—'}</td><td class="px-4 py-3">{row.jumlah}</td><td class="px-4 py-3">{row.terisi}</td><td class="px-4 py-3">{row.belum}</td><td class="px-4 py-3"><StatusBadge value={row.status_input} /></td>{:else}<td class="px-4 py-3">{row.nis}</td><td class="px-4 py-3">{row.nama}</td><td class="px-4 py-3">{row.kelas || '—'}</td><td class="px-4 py-3">{row.kode_kelompok || '—'}</td><td class="px-4 py-3">{row.nama_mursyid || '—'}</td><td class="px-4 py-3"><StatusBadge value="Belum roling" /></td>{/if}</tr>{:else}<tr><td colspan="6" class="p-8 text-center text-muted">{loading ? 'Memuat pantauan…' : tab === 'input' ? 'Tidak ada kelompok untuk tanggal ini.' : 'Semua santri sudah roling pada bulan ini.'}</td></tr>{/each}
</tbody></table></div><div data-paginasi class="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted"><span>Menampilkan {filtered.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filtered.length)} dari {filtered.length}</span><div class="flex items-center gap-2"><button disabled={page <= 1} onclick={() => page--} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Sebelumnya</button><span class="pagination-active" aria-current="page">Halaman {page}/{pageCount}</span><button disabled={page >= pageCount} onclick={() => page++} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Berikutnya</button></div></div></section>
