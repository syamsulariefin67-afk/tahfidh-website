<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { batasTahunAktif } from '#lib/tahun-ajaran.js';
	import Button from '../ui/Button.svelte';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import DateField from '../ui/DateField.svelte';
	import { formatBulan, formatTanggal, formatTanggalSingkat, hariIni } from '#lib/tanggal.js';
	import { BARIS_PER_HALAMAN, paginasiDinamis } from '#lib/actions/paginasi.js';
	let { user }: { user: { peran: string[] } } = $props();
	const today = hariIni();
	let date = $state(today);
	let groupId = $state('');
	let groups = $state<any[]>([]);
	let students = $state<any[]>([]);
	let monthRecords = $state<any[]>([]);
	let dailyRecords = $state<any[]>([]);
	let query = $state('');
	let detail = $state<any>(null);
	let history = $state<any>(null);
	let error = $state('');
	let notice = $state('');
	let loading = $state(true);
	let saving = $state(false);
	let batasTanggal = $state<{ min: string; max: string } | null>(null);
	const canEdit = $derived(user.peran.some((role) => ['muhaffidh','mursyid','operator','sekretaris','admin','super_admin'].includes(role)));
	const month = $derived(date.slice(0, 7));
	const monthDone = $derived(new Set(monthRecords.map((row) => row.nis)));
	const visible = $derived.by(() => {
		if (!groupId) return [];
		const q = query.trim().toLowerCase();
		return students.filter((student) => q ? [student.nama, student.nis, student.nama_muhaffidh || groups.find((group) => group.id === student.kelompok_id)?.nama_muhaffidh].some((value) => String(value || '').toLowerCase().includes(q)) : String(student.kelompok_id) === String(groupId));
	});
	const doneCount = $derived(visible.filter((student) => monthDone.has(student.nis)).length);
	let page = $state(1);
	let pageSize = $state(BARIS_PER_HALAMAN);
	const pageRows = $derived(visible.slice((page - 1) * pageSize, page * pageSize));
	const pageCount = $derived(Math.max(1, Math.ceil(visible.length / pageSize)));
	const grades = [['Baik Sekali','Baik Sekali (9.9)'],['Baik','Baik (8)'],['Cukup','Cukup (6)'],['Kurang','Kurang (4)'],['Kurang Sekali','Kurang Sekali (2)']];
	onMount(async () => { try { void batasTahunAktif().then((batas) => { batasTanggal = batas; }); groups = await api('/master/kelompok'); await load(); } catch (e) { error = e instanceof Error ? e.message : 'Data belum dapat dimuat.'; loading = false; } });
	async function load() {
		if (!date) return;
		loading = true; error = '';
		try {
			const [year, m] = date.slice(0, 7).split('-').map(Number);
			const end = `${date.slice(0, 7)}-${String(new Date(year, m, 0).getDate()).padStart(2, '0')}`;
			const [all, dayRows, monthRows] = await Promise.all([api('/santri'), api(`/operasional/roling?dari=${date}&sampai=${date}`), api(`/operasional/roling?dari=${date.slice(0, 7)}-01&sampai=${end}`)]);
			students = all.filter((student: any) => student.status === 'Aktif'); dailyRecords = dayRows; monthRecords = monthRows;
		} catch (e) { error = e instanceof Error ? e.message : 'Data belum dapat dimuat.'; } finally { loading = false; }
	}
	function formatPosition(value: unknown) { const n = Math.max(0, Math.min(600, Math.round(Number(value) || 0))); if (!n) return '—'; if (n <= 20) return `30.${String(n).padStart(2, '0')}`; const rest = n - 20; return `${Math.min(29, Math.floor((rest - 1) / 20) + 1)}.${String(((rest - 1) % 20) + 1).padStart(2, '0')}`; }
	function position(juz: unknown, halaman: unknown) { const j = Number(juz), h = Number(halaman); return j === 30 ? h : 21 + (j - 1) * 20 + h - 1; }
	function openDetail(student: any) {
		const latest = monthRecords.find((row) => row.nis === student.nis && row.hasil !== 'Tidak Lulus') || dailyRecords.find((row) => row.nis === student.nis && row.hasil !== 'Tidak Lulus');
		const base = Number(latest?.posisi_sampai ?? student.roling_posisi ?? student.posisi_kini_k ?? 0);
		const next = base ? Math.min(base + 5, 600) : 1;
		const juz = next <= 20 ? 30 : Math.floor((next - 21) / 20) + 1;
		const hal = next <= 20 ? next : ((next - 21) % 20) + 1;
		detail = { ...student, acuan: base, bentuk: 'Maju', hasil: 'Lulus', juz: String(juz), halaman: ['5','10','15','20'].includes(String(hal)) ? String(hal) : '5', kelancaran: '', fashohah: '', tajwid: '', catatan: '' };
	}
	async function save(event: SubmitEvent) {
		event.preventDefault(); if (saving) return; error = ''; saving = true;
		try { await api('/operasional/roling', { method: 'POST', body: { nis: detail.nis, tanggal: date, posisi_dari: detail.acuan || 1, posisi_sampai: position(detail.juz, detail.halaman), bentuk: detail.bentuk, hasil: detail.hasil, kelancaran: detail.kelancaran, fashohah: detail.fashohah, tajwid: detail.tajwid, catatan: detail.catatan || null } }); const name = detail.nama; detail = null; await load(); notice = `Roling ${name} tersimpan.`; }
		catch (e) { error = e instanceof Error ? e.message : 'Roling belum dapat disimpan.'; } finally { saving = false; }
	}
	async function openHistory(student: any) { try { const result = await api(`/operasional/roling?nis=${encodeURIComponent(student.nis)}`); history = { ...student, rows: result.slice(0, 8) }; } catch (e) { error = e instanceof Error ? e.message : 'Riwayat belum dapat dimuat.'; } }
</script>

<div class="mb-5"><h2 class="text-xl font-semibold text-white">Roling Mursyid</h2><p class="mt-1 text-sm text-white">Posisi roling maju dari roling terakhir (lulus), beserta nilai Kelancaran, Fashohah, dan Tajwid.</p></div>
{#if error && !detail}<div role="alert" class="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>{/if}{#if notice}<div role="status" class="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>{/if}
<section class="mb-4 grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-3"><label class="text-sm">Cari santri<input aria-label="Cari santri" bind:value={query} oninput={() => (page = 1)} placeholder="Ketik nama santri, NIS, atau nama muhaffidh..." class="mt-1 w-full rounded-lg border border-line px-3 py-2" /></label><label class="text-sm">Kelompok<select bind:value={groupId} onchange={() => (page = 1)} class="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2"><option value="">- Kelompok -</option>{#each groups as group}<option value={group.id}>{group.nama} - {group.nama_muhaffidh || '—'}</option>{/each}</select></label><label class="text-sm">Tanggal roling<DateField bind:value={date} min={batasTanggal?.min} max={batasTanggal?.max} onchange={() => { page = 1; load(); }} /></label></section>
<section class="overflow-hidden rounded-2xl border border-line bg-white"><div class="border-b border-line px-4 py-3 text-xs text-muted">Bulan {formatBulan(month)}: <strong>{doneCount}</strong> dari {visible.length} santri sudah diroling, <strong>{visible.length - doneCount}</strong> belum.</div><div class="overflow-x-auto" use:paginasiDinamis={{ onSize: (n) => { pageSize = n; if (page > pageCount) page = pageCount; }, data: visible.length }}><table class="w-full min-w-[850px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="p-3">Santri</th><th class="p-3">Muhaffidh</th><th class="p-3">Posisi hafalan</th><th class="p-3">Bulan ini</th><th class="p-3">Roling terakhir (lulus)</th><th class="p-3"></th></tr></thead><tbody class="divide-y divide-line">{#each pageRows as student}<tr><td class="p-3">{student.nama}<small class="block text-muted">{student.nis} · {student.program || '—'}</small></td><td class="p-3">{student.nama_muhaffidh || groups.find((group) => group.id === student.kelompok_id)?.nama_muhaffidh || '—'}</td><td class="p-3">{formatPosition(student.posisi_kini_k)}</td><td class="p-3"><StatusBadge value={monthDone.has(student.nis) ? 'Sudah' : 'Belum'} /></td><td class="p-3">{student.roling_posisi ? `${formatPosition(student.roling_posisi)}${student.roling_tanggal ? ` · ${formatTanggalSingkat(student.roling_tanggal)}` : ''}` : 'belum ada acuan'}</td><td class="p-3"><div class="flex gap-2"><Button type="button" size="sm" disabled={!canEdit} onclick={() => openDetail(student)}>Roling</Button><button type="button" onclick={() => openHistory(student)} class="rounded-lg border border-line px-3 py-2 text-xs font-semibold">Riwayat</button></div></td></tr>{:else}<tr><td colspan="6" class="p-8 text-center text-muted">{loading ? 'Memuat data…' : 'Belum ada santri di kelompok ini.'}</td></tr>{/each}</tbody></table></div><div data-paginasi class="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted"><span>Menampilkan {visible.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, visible.length)} dari {visible.length}</span><div class="flex items-center gap-2"><button disabled={page <= 1} onclick={() => page--} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Sebelumnya</button><span>Halaman {page}/{pageCount}</span><button disabled={page >= pageCount} onclick={() => page++} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Berikutnya</button></div></div></section>

{#if detail}<div role="dialog" aria-modal="true" aria-label={`Roling · ${detail.nama}`} tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4"><form onsubmit={save} class="dialog-panel max-h-[90dvh] w-full max-w-xl overflow-auto rounded-xl bg-white p-5"><button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => { detail = null; error = ''; }}>×</button><h3 class="text-lg font-semibold">Roling · {detail.nama}</h3><p class="mt-2 text-xs text-muted">{detail.nama} · hafalan tercatat: {formatPosition(detail.posisi_kini_k)} · tanggal {formatTanggal(date)}</p>{#if !detail.acuan}<p class="mt-3 rounded-lg bg-amber-50 p-3 text-sm">Santri ini belum punya acuan roling terakhir (lulus). Pilih posisi roling awal.</p>{/if}{#if error}<p role="alert" class="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>{/if}<div class="mt-4 grid gap-3 sm:grid-cols-2"><label class="text-sm">Bentuk<select bind:value={detail.bentuk} class="field"><option>Maju</option><option>Duduk</option></select></label><label class="text-sm">Hasil<select bind:value={detail.hasil} class="field"><option>Lulus</option><option>Tidak Lulus</option></select></label><label class="text-sm">Roling sampai juz<select bind:value={detail.juz} required class="field">{#each Array.from({length:30}, (_, i) => i + 1) as juz}<option value={String(juz)}>Juz {juz}</option>{/each}</select></label><label class="text-sm">Halaman<select bind:value={detail.halaman} required class="field">{#each [5,10,15,20] as halaman}<option value={String(halaman)}>{halaman}</option>{/each}</select></label>{#each [['kelancaran','Kelancaran'],['fashohah','Fashohah'],['tajwid','Tajwid']] as [key,label]}<label class="text-sm">{label}<select bind:value={detail[key]} required class="field"><option value="">Pilih nilai...</option>{#each grades as [value,text]}<option value={value}>{text}</option>{/each}</select></label>{/each}<label class="text-sm sm:col-span-2">Catatan (opsional)<input bind:value={detail.catatan} class="field" /></label></div><p class="mt-3 rounded-lg bg-emerald-50 p-3 text-xs">Hasil lulus/tidak lulus adalah penilaian mursyid. Roling Tidak Lulus tersimpan tetapi tidak menggeser roling terakhir (lulus).</p><div class="mt-4 flex justify-end gap-2"><Button type="submit" disabled={saving}>{saving ? 'Menyimpan?' : 'Simpan'}</Button></div></form></div>{/if}
{#if history}<div class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4"><div role="dialog" aria-modal="true" aria-label={`Riwayat roling · ${history.nama}`} class="dialog-panel max-h-[90dvh] w-full max-w-3xl overflow-auto rounded-xl bg-white p-5"><button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => history = null}>×</button><h3 class="text-lg font-semibold">Riwayat roling · {history.nama}</h3><div class="mt-4 overflow-auto" use:paginasiDinamis={{ data: history.rows.length }}><table class="w-full min-w-[600px] text-left text-sm"><thead><tr><th>Tanggal</th><th>Dari</th><th>Sampai</th><th>Bentuk</th><th>Hasil</th><th>K/F/T</th><th>Kualitas</th></tr></thead><tbody>{#each history.rows as row}<tr><td>{formatTanggalSingkat(row.tanggal)}</td><td>{formatPosition(row.posisi_dari)}</td><td>{formatPosition(row.posisi_sampai)}</td><td>{row.bentuk}</td><td>{row.hasil || '—'}</td><td>{row.kelancaran}/{row.fashohah}/{row.tajwid}</td><td>{row.kualitas}</td></tr>{:else}<tr><td colspan="7" class="p-4 text-muted">Belum ada roling tercatat.</td></tr>{/each}</tbody></table></div><p class="mt-2 text-xs text-muted">Menampilkan sampai 8 roling terakhir.</p></div></div>{/if}

<style>.field { display:block; width:100%; margin-top:4px; padding:8px 12px; border:1px solid var(--color-line); border-radius:8px; background:var(--color-paper); }</style>
