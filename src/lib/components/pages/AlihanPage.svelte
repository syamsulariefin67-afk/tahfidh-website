<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { batasTahunAktif } from '#lib/tahun-ajaran.js';
	import Button from '../ui/Button.svelte';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import DateField from '../ui/DateField.svelte';
	import { formatTanggalSingkat, hariIni } from '#lib/tanggal.js';
	import { BARIS_PER_HALAMAN, paginasiDinamis } from '#lib/actions/paginasi.js';
	let { user }: { user: { peran: string[] } } = $props();
	let groups = $state<any[]>([]);
	let transfers = $state<any[]>([]);
	let people = $state<any[]>([]);
	let search = $state('');
	let page = $state(1);
	let pageSize = $state(BARIS_PER_HALAMAN);
	let activePage = $state(1);
	let activePageSize = $state(BARIS_PER_HALAMAN);
	let dialog = $state<any>(null);
	let error = $state('');
	let notice = $state('');
	let loading = $state(true);
	let saving = $state(false);
	let batasTanggal = $state<{ min: string; max: string } | null>(null);
	const admin = $derived(user.peran.some((role) => ['admin', 'super_admin', 'sekretaris', 'operator'].includes(role)));
	const tasmi = $derived(groups.filter((group) => !group.jenis || ["Tasmi'", 'Tasmi'].includes(group.jenis)));
	const active = $derived(transfers.filter((item) => item.status === 'Aktif'));
	const displayed = $derived(tasmi.filter((group) => `${group.nama} ${group.nama_muhaffidh || ''} ${group.nomor || ''}`.toLowerCase().includes(search.trim().toLowerCase())));
	const pageRows = $derived(displayed.slice((page - 1) * pageSize, page * pageSize));
	const pageCount = $derived(Math.max(1, Math.ceil(displayed.length / pageSize)));
	const activeRows = $derived(active.slice((activePage - 1) * activePageSize, activePage * activePageSize));
	const activePageCount = $derived(Math.max(1, Math.ceil(active.length / activePageSize)));
	const groupName = (id: string) => groups.find((group) => group.id === id)?.nama || '—';
	const personName = (id: string) => people.find((person) => person.id === id)?.nama || '—';
	onMount(() => { void load(); });
	async function load() { loading = true; try { void batasTahunAktif().then((batas) => { batasTanggal = batas; }); [groups, transfers, people] = await Promise.all([api('/master/kelompok'), api('/master/alihan'), api('/orang')]); } catch (e) { error = e instanceof Error ? e.message : 'Data belum dapat dimuat.'; } finally { loading = false; } }
	function open(group: any) { dialog = { id: group.id, target_kelompok_id: '', mulai: hariIni(), selesai: '', alasan: '', sesi: 'pagi,sore' }; error = ''; }
	async function save(event: SubmitEvent) { event.preventDefault(); if (saving) return; saving = true; error = ''; try { await api(`/master/kelompok/alihkan/${dialog.id}`, { method: 'POST', body: { target_kelompok_id: dialog.target_kelompok_id, mulai: dialog.mulai, selesai: dialog.selesai, sesi: dialog.sesi, alasan: dialog.alasan } }); dialog = null; await load(); notice = 'Kelompok dialihkan.'; } catch (e) { error = e instanceof Error ? e.message : 'Kelompok belum dapat dialihkan.'; } finally { saving = false; } }
	async function finish(item: any) { try { await api(`/master/alihan/${item.id}/akhiri`, { method: 'POST', body: {} }); await load(); notice = 'Alihan diakhiri.'; } catch (e) { error = e instanceof Error ? e.message : 'Alihan belum dapat diakhiri.'; } }
</script>

<div class="mb-5"><h2 class="text-xl font-semibold text-white">Alihkan</h2><p class="mt-1 text-sm text-white">Alihkan santri kelompok tasmi' sementara saat muhaffidh tidak hadir, agar muhaffidh penerima bisa mengisi data dari akunnya.</p></div>
{#if error && !dialog}<div role="alert" class="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>{/if}{#if notice}<div role="status" class="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>{/if}
{#if !admin}<div class="mb-4 rounded-lg bg-amber-50 p-3 text-sm">Anda hanya bisa melihat. Hanya admin/sekretaris/operator yang dapat mengalihkan.</div>{/if}
{#if active.length}<section class="mb-4 overflow-hidden rounded-xl border border-line bg-white"><h3 class="border-b border-line px-4 py-3 font-semibold">Alihan aktif</h3><div class="alihan-cards" aria-label="Daftar alihan aktif">{#each activeRows as item}<article class="alihan-card"><header class="alihan-card-head"><div class="alihan-card-title"><strong>{groupName(item.kelompok_id)}</strong><span>{formatTanggalSingkat(item.mulai)} – {formatTanggalSingkat(item.selesai)}</span></div><StatusBadge value={item.status} /></header><dl class="alihan-card-grid"><div><dt>Penerima</dt><dd>{personName(item.penerima_id)}</dd></div><div><dt>Sesi</dt><dd>{item.sesi === 'pagi' ? 'Pagi' : item.sesi === 'sore' ? 'Sore' : 'Pagi & Sore'}</dd></div><div class="alihan-card-wide"><dt>Alasan</dt><dd>{item.alasan}</dd></div></dl>{#if admin}<footer class="alihan-card-actions"><button type="button" onclick={() => finish(item)} class="alihan-action-btn">Akhiri alihan</button></footer>{/if}</article>{/each}</div><div class="alihan-table-scroll overflow-x-auto" use:paginasiDinamis={{ onSize: (n) => { activePageSize = n; if (activePage > activePageCount) activePage = activePageCount; }, data: active.length }}><table class="w-full min-w-[850px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="p-3">Kelompok</th><th class="p-3">Penerima (muhaffidh)</th><th class="p-3">Mulai</th><th class="p-3">Selesai</th><th class="p-3">Sesi</th><th class="p-3">Alasan</th><th class="p-3">Status</th><th class="p-3">Aksi</th></tr></thead><tbody class="divide-y divide-line">{#each activeRows as item}<tr><td class="p-3">{groupName(item.kelompok_id)}</td><td class="p-3">{personName(item.penerima_id)}</td><td class="p-3">{formatTanggalSingkat(item.mulai)}</td><td class="p-3">{formatTanggalSingkat(item.selesai)}</td><td class="p-3">{item.sesi === 'pagi' ? 'Pagi' : item.sesi === 'sore' ? 'Sore' : 'Pagi & Sore'}</td><td class="p-3">{item.alasan}</td><td class="p-3"><StatusBadge value={item.status} /></td><td class="p-3">{#if admin}<button type="button" onclick={() => finish(item)} class="rounded-lg border border-line px-3 py-2 text-xs">Akhiri alihan</button>{:else}—{/if}</td></tr>{/each}</tbody></table></div><div data-paginasi class="flex items-center justify-between border-t border-line px-4 py-3 text-sm"><span>Menampilkan {active.length ? (activePage - 1) * activePageSize + 1 : 0}–{Math.min(activePage * activePageSize, active.length)} dari {active.length} alihan aktif</span><div class="flex gap-2"><button disabled={activePage <= 1} onclick={() => activePage--} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Sebelumnya</button><span class="pagination-active" aria-current="page">Halaman {activePage} / {activePageCount}</span><button disabled={activePage >= activePageCount} onclick={() => activePage++} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Berikutnya</button></div></div></section>{/if}
<section class="overflow-hidden rounded-xl border border-line bg-white"><div class="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3"><h3 class="font-semibold">Kelompok Tasmi'</h3><input bind:value={search} oninput={() => page = 1} aria-label="Cari kelompok atau muhaffidh" placeholder="Cari kelompok / muhaffidh..." class="w-full max-w-[280px] rounded-lg border border-line px-3 py-2 text-sm" /></div><div class="alihan-cards" aria-label="Daftar kelompok tasmi">{#each pageRows as group}<article class="alihan-card"><header class="alihan-card-head"><div class="alihan-card-title"><strong>{group.nama}</strong><span>{group.nama_muhaffidh || '—'} · {group.jumlah_santri ?? '—'} santri</span></div><StatusBadge value={active.some((item) => item.kelompok_id === group.id) ? 'Sedang dialihkan' : 'Normal'} /></header>{#if admin}<footer class="alihan-card-actions"><Button type="button" size="sm" onclick={() => open(group)}>Alihkan</Button></footer>{/if}</article>{:else}<p class="alihan-cards-empty">{loading ? 'Memuat data…' : "Belum ada kelompok tasmi'."}</p>{/each}</div><div class="alihan-table-scroll overflow-x-auto" use:paginasiDinamis={{ onSize: (n) => { pageSize = n; if (page > pageCount) page = pageCount; }, data: displayed.length }}><table class="w-full min-w-[700px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="p-3">Kelompok</th><th class="p-3">Muhaffidh</th><th class="p-3">Santri</th><th class="p-3">Status</th><th class="p-3">Aksi</th></tr></thead><tbody class="divide-y divide-line">{#each pageRows as group}<tr><td class="p-3">{group.nama}</td><td class="p-3">{group.nama_muhaffidh || '—'}</td><td class="p-3">{group.jumlah_santri ?? '—'}</td><td class="p-3"><StatusBadge value={active.some((item) => item.kelompok_id === group.id) ? 'Sedang dialihkan' : 'Normal'} /></td><td class="p-3">{#if admin}<Button type="button" size="sm" onclick={() => open(group)}>Alihkan</Button>{:else}—{/if}</td></tr>{:else}<tr><td colspan="5" class="p-8 text-center text-muted">{loading ? 'Memuat data…' : "Belum ada kelompok tasmi'."}</td></tr>{/each}</tbody></table></div><div data-paginasi class="flex items-center justify-between border-t border-line px-4 py-3 text-sm"><span>Menampilkan {displayed.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, displayed.length)} dari {displayed.length} kelompok</span><div class="flex gap-2"><button disabled={page <= 1} onclick={() => page--} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Sebelumnya</button><span class="pagination-active" aria-current="page">Halaman {page} / {pageCount}</span><button disabled={page >= pageCount} onclick={() => page++} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Berikutnya</button></div></div></section>
{#if dialog}<div role="dialog" aria-modal="true" aria-label={`Alihkan ${groupName(dialog.id)}`} tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4"><form onsubmit={save} class="dialog-panel max-h-[90dvh] w-full max-w-xl overflow-auto rounded-xl bg-white p-5"><button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => { dialog = null; error = ''; }}>×</button><h3 class="text-lg font-semibold">Alihkan {groupName(dialog.id)}</h3><p class="mt-3 rounded-lg bg-emerald-50 p-3 text-sm">Muhaffidh tidak bisa hadir? Pilih kelompok tasmi' tujuan. Muhaffidh penerima akan bisa mengakses santri yang dialihkan dari akunnya selama periode ini.</p>{#if error}<p role="alert" class="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>{/if}<div class="mt-4 grid gap-3 sm:grid-cols-2"><label class="text-sm">Kelompok tujuan<select bind:value={dialog.target_kelompok_id} required class="field"><option value="">— pilih kelompok —</option>{#each tasmi.filter((group) => group.id !== dialog.id) as group}<option value={group.id}>{group.nama} · {group.nama_muhaffidh || '—'}</option>{/each}</select></label><label class="text-sm">Sesi alihan<select bind:value={dialog.sesi} class="field"><option value="pagi,sore">Pagi & Sore</option><option value="pagi">Pagi saja</option><option value="sore">Sore saja</option></select></label><label class="text-sm">Mulai<DateField bind:value={dialog.mulai} min={batasTanggal?.min} max={batasTanggal?.max} required /></label><label class="text-sm">Selesai<DateField bind:value={dialog.selesai} min={dialog.mulai || batasTanggal?.min} max={batasTanggal?.max} required /></label><label class="text-sm sm:col-span-2">Alasan<input bind:value={dialog.alasan} required placeholder="mis. muhaffidh sakit / sesi tertentu" class="field" /></label></div><div class="mt-4 flex justify-end gap-2"><Button type="submit" disabled={saving}>{saving ? 'Menyimpan?' : 'Lanjutkan'}</Button></div></form></div>{/if}
<style>
	.field { display:block; width:100%; margin-top:4px; padding:8px 12px; border:1px solid var(--color-line); border-radius:8px; background:var(--color-paper); }
	/* Kartu Alihkan untuk tablet dan HP; tabel tetap dipakai di desktop. */
	.alihan-cards { display:none; }
	.alihan-card { display:flex; flex-direction:column; gap:10px; min-width:0; padding:14px; border:1px solid var(--color-line); border-radius:var(--ds-radius-card,0); background:var(--color-paper); }
	.alihan-card-head { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; }
	.alihan-card-title { min-width:0; }
	.alihan-card-title strong { display:block; color:var(--color-ink); font-size:14px; font-weight:650; line-height:1.3; overflow-wrap:anywhere; }
	.alihan-card-title span { display:block; margin-top:2px; color:var(--color-muted); font-size:11.5px; line-height:1.4; overflow-wrap:anywhere; }
	.alihan-card-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px 12px; margin:0; }
	.alihan-card-grid div { min-width:0; }
	.alihan-card-grid dt { color:var(--color-muted); font-size:9.5px; font-weight:700; letter-spacing:.05em; text-transform:uppercase; }
	.alihan-card-grid dd { margin:2px 0 0; color:var(--color-ink); font-size:12.5px; line-height:1.35; overflow-wrap:anywhere; }
	.alihan-card-wide { grid-column:1/-1; }
	.alihan-card-actions { display:flex; flex-wrap:wrap; gap:8px; padding-top:2px; }
	.alihan-action-btn { min-height:38px; padding:6px 14px; border:1px solid var(--color-line); border-radius:0; background:var(--color-paper); color:var(--color-ink); font-size:12px; font-weight:650; cursor:pointer; }
	.alihan-cards-empty { grid-column:1/-1; padding:28px 12px; color:var(--color-muted); text-align:center; font-size:13px; }
	@media (max-width:1023px) {
		.alihan-cards { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; padding:10px; }
		.alihan-table-scroll { display:none !important; }
		[data-halaman='alihkan'] section input[aria-label] { max-width:100% !important; }
	}
	@media (max-width:767px) {
		.alihan-cards { grid-template-columns:1fr; padding:10px 0; }
		.alihan-card-actions :global(button),
		.alihan-card-actions :global(.ui-button) { flex:1 1 calc(50% - 4px); min-height:42px; justify-content:center; }
	}
</style>
