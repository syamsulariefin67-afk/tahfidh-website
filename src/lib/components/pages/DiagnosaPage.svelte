<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	let data = $state<any>(null);
	let error = $state('');
	let loading = $state(true);
	onMount(() => { void load(); });
	async function load() {
		loading = true; error = '';
		try { data = await api('/master/diagnosa'); }
		catch (e) { error = e instanceof Error ? e.message : 'Diagnosa sistem gagal dimuat.'; }
		finally { loading = false; }
	}
</script>

<div class="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h2 class="text-xl font-semibold text-ink">Diagnosa</h2><p class="mt-1 text-sm text-muted">Status basis data, kolom wajib, versi alur utama, dan sinkronisasi posisi hafalan.</p></div><button onclick={load} disabled={loading} class="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50">{loading ? 'Memeriksa…' : 'Muat ulang'}</button></div>
{#if error}<p role="alert" class="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>{/if}
{#if data}
	<section class="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><div class="rounded-2xl border border-line bg-white p-4"><span class="text-xs text-muted">Versi aplikasi</span><strong class="mt-1 block text-lg">{data.versi}</strong></div><div class="rounded-2xl border border-line bg-white p-4"><span class="text-xs text-muted">Database</span><strong class="mt-1 block text-lg">{data.database}</strong></div><div class="rounded-2xl border border-line bg-white p-4"><span class="text-xs text-muted">Posisi santri aktif valid</span><strong class="mt-1 block text-lg">{data.posisi?.valid || 0} / {data.posisi?.total || 0}</strong></div><div class="rounded-2xl border border-line bg-white p-4"><span class="text-xs text-muted">Posisi kosong/di luar rentang</span><strong class="mt-1 block text-lg">{data.posisi?.anomali || 0}</strong></div></section>
	<section class="mb-4 overflow-hidden rounded-2xl border border-line bg-white"><div class="border-b border-line p-4"><h3 class="font-semibold">Versi berkas alur utama</h3><p class="mt-1 text-xs text-muted">Sidik SHA-256 singkat untuk membandingkan berkas yang sedang berjalan.</p></div><div class="overflow-x-auto"><table class="w-full min-w-[480px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">Berkas</th><th class="px-4 py-3">Versi</th></tr></thead><tbody class="divide-y divide-line">{#each data.berkas || [] as item}<tr><td class="px-4 py-3">{item.nama}</td><td class="px-4 py-3 font-mono text-xs">{item.versi}</td></tr>{/each}</tbody></table></div></section>
	<section class="overflow-hidden rounded-2xl border border-line bg-white"><div class="border-b border-line p-4"><h3 class="font-semibold">Tabel dan kolom wajib</h3></div><div class="overflow-x-auto"><table class="w-full min-w-[650px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">Tabel</th><th class="px-4 py-3">Jumlah data</th><th class="px-4 py-3">Skema</th><th class="px-4 py-3">Kolom yang hilang</th></tr></thead><tbody class="divide-y divide-line">{#each data.tabel || [] as item}<tr><td class="px-4 py-3">{item.tabel}</td><td class="px-4 py-3">{item.jumlah === null ? '—' : Number(item.jumlah).toLocaleString('id-ID')}</td><td class="px-4 py-3"><span class={`rounded-full px-2.5 py-1 text-xs ${item.kolom === 'Sesuai' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>{item.kolom}</span></td><td class="px-4 py-3 text-xs text-muted">{item.kolom_hilang?.join(', ') || item.galat || '—'}</td></tr>{/each}</tbody></table></div></section>
{:else if loading}<div class="rounded-xl border border-line bg-white p-6 text-sm text-muted">Memeriksa sistem…</div>{/if}
