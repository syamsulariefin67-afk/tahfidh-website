<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	let { user }: { user: { orang_id: string; peran: string[] } } = $props();

	const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
	const sessionOrder = ['pagi', 'sore', 'malam'];
	const sessionNames: Record<string, string> = { pagi: 'Pagi', sore: 'Sore', malam: 'Malam' };
	const attendance = ['H', 'A', 'I', 'S'];

	let rows = $state<any[]>([]);
	let page = $state(1);
	const pageSize = 10;
	const pageRows = $derived(rows.slice((page - 1) * pageSize, page * pageSize));
	const pageCount = $derived(Math.max(1, Math.ceil(rows.length / pageSize)));
	let groups = $state<any[]>([]);
	let groupId = $state('');
	let date = $state(today);
	let session = $state('');
	let calendar = $state<any>(null);
	let sessionConfig = $state<any>(null);
	let initialValues = $state<Record<string, any>>({});
	let saving = $state('');
	let loading = $state(true);
	let errorMessage = $state('');
	let notice = $state('');
	let transfers = $state<any[]>([]);
	let detail = $state<any>(null);
	const mayChooseGroup = $derived(user.peran.some((role) => ['super_admin', 'admin', 'sekretaris'].includes(role)));
	const ownGroupOnly = $derived(user.peran.includes('muhaffidh') && !mayChooseGroup);
	const activeTransfer = $derived(transfers.find((item) => String(item.kelompok_id) === String(groupId) && item.status === 'Aktif' && item.mulai <= date && item.selesai >= date));

	const activeSessions = $derived((sessionConfig?.katalog || []).filter((item: any) => Boolean(item.aktif)).sort((a: any, b: any) => a.urutan - b.urutan));
	const incompleteStudents = $derived(rows.filter((row) => !Number(row.posisi_kini_k) || !Number(row.roling_posisi)));
	const sessionAvailable = $derived(Boolean(session && Number(calendar?.efektif) === 1 && Number(calendar[`sesi_${session}`])));
	const attendanceIncomplete = $derived(session ? rows.filter((row) => !attendance.includes(row[`hadir_${session}`])) : []);
	const draftCount = $derived(rows.filter((row) => row._draftSesi === session).length);

	onMount(() => { void init(); });

	async function init() {
		loading = true;
		errorMessage = '';
		try {
			[groups, transfers] = await Promise.all([api('/master/kelompok'), api('/master/alihan').catch(() => [])]);
			if (ownGroupOnly) groupId = String(groups.find((group) => String(group.muhaffidh_id) === String(user.orang_id) && Number(group.aktif) !== 0)?.id || '');
			if (groupId) await muatSetoran();
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Kelompok belum dapat dimuat.';
		} finally { loading = false; }
	}

	async function muatSetoran() {
		if (!date || !groupId) { rows = []; return; }
		loading = true;
		errorMessage = '';
		try {
			const result = await api(`/operasional/setoran?tanggal=${encodeURIComponent(date)}&kelompok=${encodeURIComponent(groupId)}`);
			rows = (result.santri || []).map((row: any) => ({ ...row, ...Object.fromEntries(sessionOrder.filter((id) => !Number(row[`absen_${id}`])).map((id) => [`hadir_${id}`, ''])) }));
			page = 1;
			calendar = result.kalender;
			sessionConfig = result.config;
			const choices = (result.config?.katalog || []).filter((item: any) => Boolean(item.aktif)).sort((a: any, b: any) => a.urutan - b.urutan);
			const tersedia = choices.find((item: any) => Boolean(Number(result.kalender?.efektif) === 1 && Number(result.kalender?.[`sesi_${item.id}`])));
			if (!session || !choices.some((item: any) => item.id === session && Number(result.kalender?.efektif) === 1 && Number(result.kalender?.[`sesi_${session}`]))) session = tersedia?.id || '';
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Data setoran belum dapat dimuat.';
		} finally { loading = false; }
	}

	function posisiHalaman(juz: unknown, halaman: unknown) {
		const j = Number(juz);
		const h = Math.min(Math.max(Number(halaman) || 1, 1), 20);
		if (j === 30) return h;
		if (j >= 1 && j <= 29) return 21 + (j - 1) * 20 + (h - 1);
		return 0;
	}

	function formatPosisi(value: unknown) {
		const n = Math.min(Math.max(Math.round(Number(value) || 0), 0), 600);
		if (!n) return '—';
		if (n <= 20) return `30.${String(n).padStart(2, '0')}`;
		const rest = n - 20;
		const juz = Math.min(29, Math.floor((rest - 1) / 20) + 1);
		const halaman = juz === 29 && rest > 580 ? 20 : ((rest - 1) % 20) + 1;
		return `${juz}.${String(halaman).padStart(2, '0')}`;
	}

	function initialValue(nis: string, key: string) {
		return initialValues[nis]?.[key] ?? (key.endsWith('_hal') ? '1' : '');
	}

	function ubahInitial(nis: string, key: string, value: string) {
		initialValues = { ...initialValues, [nis]: { ...(initialValues[nis] || {}), [key]: value } };
	}

	async function simpanDataAwal(student: any) {
		if (activeTransfer) { errorMessage = 'Kelompok sedang dialihkan, setoran tidak dapat diinput.'; return; }
		const values = initialValues[student.nis] || {};
		const perluPosisi = !Number(student.posisi_kini_k);
		const perluRoling = !Number(student.roling_posisi);
		const posisi = perluPosisi ? posisiHalaman(values.posisi_juz, values.posisi_hal) : 0;
		const roling = perluRoling ? posisiHalaman(values.rolling_juz, values.rolling_hal) : 0;
		if (perluPosisi && !posisi) { errorMessage = `Pilih juz dan halaman hafalan akhir untuk ${student.nama}.`; return; }
		if (perluRoling && !roling) { errorMessage = `Pilih juz dan halaman roling awal untuk ${student.nama}.`; return; }
		 saving = student.nis;
		errorMessage = '';
		try {
			if (perluPosisi) await api(`/santri/${encodeURIComponent(student.nis)}`, { method: 'PUT', body: { posisi_awal_k: posisi, posisi_kini_k: posisi } });
			if (perluRoling) await api('/operasional/roling', { method: 'POST', body: {
				nis: student.nis, tanggal: date, posisi_dari: roling, posisi_sampai: roling,
				bentuk: 'Maju', hasil: 'Awal', kelancaran: 'A', fashohah: 'A', tajwid: 'A', catatan: 'Data awal'
			} });
			initialValues = { ...initialValues, [student.nis]: undefined };
			notice = `Data awal ${student.nama} tersimpan.`;
			await muatSetoran();
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Data awal belum dapat disimpan.';
		} finally { saving = ''; }
	}

	function ubahBaris(nis: string, key: string, value: string) {
		rows = rows.map((row) => row.nis === nis ? { ...row, [key]: value } : row);
	}

	function nilaiZiyadah(row: any) { return Number(row[`ziyadah_${session}`] || 0); }
	function nilaiMurajaah(row: any) { return row[`murajaah_${session}`] || ''; }
	function namaSesi(id: string) { return activeSessions.find((item: any) => item.id === id)?.nama || sessionNames[id] || id; }
	function hafalanAkhir(row: any) {
		const index = sessionOrder.indexOf(session);
		const sesiBerjalanDanSetelahnya = sessionOrder.slice(Math.max(index, 0)).reduce((total, item) => total + Number(row[`ziyadah_${item}`] || 0), 0);
		const dasar = Number(row.posisi_kini_k || 0) - sesiBerjalanDanSetelahnya;
		return dasar > 0 ? dasar : Number(row.posisi_kini_k || 0);
	}

	function simpanBaris(row: any) {
		if (!sessionAvailable) return;
		if (activeTransfer) { errorMessage = 'Kelompok sedang dialihkan, setoran tidak dapat diinput.'; return; }
		if (!attendance.includes(row[`hadir_${session}`])) { errorMessage = 'Pilih kehadiran dulu.'; return; }
		const murajaah = String(nilaiMurajaah(row)).trim();
		if (murajaah && !/^\d{1,2}\.\d{2}\s*-\s*\d{1,2}\.\d{2}$/.test(murajaah)) {
			errorMessage = `Format murajaah ${row.nama} tidak valid. Gunakan format Juz.Hal - Juz.Hal, contoh 1.01 - 1.05.`;
			return;
		}
		rows = rows.map((item) => item.nis === row.nis ? { ...row, _draftSesi: session } : item);
		errorMessage = '';
		notice = `Input ${row.nama} ditambahkan ke draf. Simpan seluruh kelompok setelah semua santri diperiksa.`;
		detail = null;
	}

	async function simpanSeluruhKelompok() {
		if (!sessionAvailable || !groupId || !rows.length) return;
		if (activeTransfer) { errorMessage = 'Kelompok sedang dialihkan, setoran tidak dapat diinput.'; return; }
		if (attendanceIncomplete.length) { errorMessage = `Pilih kehadiran sesi ${namaSesi(session)} untuk semua santri sebelum menyimpan kelompok.`; return; }
		if (rows.some((row) => Number(row[`ziyadah_${session}`] || 0) > 0 && row[`hadir_${session}`] !== 'H')) { errorMessage = 'Ziyadah hanya dapat dicatat untuk santri yang hadir (H).'; return; }
		errorMessage = ''; saving = 'grup';
		try {
			const result = await api('/operasional/setoran/grup', { method: 'POST', body: {
				tanggal: date, kelompok_id: groupId, sesi: session,
				entries: rows.map((row) => ({ nis: row.nis, hadir: row[`hadir_${session}`], ziyadah: Number(row[`ziyadah_${session}`] || 0), murajaah: row[`murajaah_${session}`] || '' }))
			} });
			notice = result?.pesan || `Setoran sesi ${namaSesi(session)} tersimpan untuk seluruh kelompok.`;
			await muatSetoran();
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Setoran kelompok belum dapat disimpan.';
		} finally { saving = ''; }
	}
</script>

<div class="mb-5"><h2 class="text-xl font-semibold text-ink">Setoran Harian</h2><p class="mt-1 text-sm text-muted">Pilih tanggal, sesi yang aktif pada kalender, dan kelompok. Periksa data santri lalu simpan seluruh sesi kelompok sekaligus.</p></div>
{#if errorMessage}<div role="alert" class="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{errorMessage}</div>{/if}
{#if notice}<div class="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>{/if}

<section class="mb-4 grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-3">
	<label class="text-sm font-medium">Tanggal<input type="date" bind:value={date} onchange={muatSetoran} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label>
	<label class="text-sm font-medium">Sesi<select bind:value={session} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih sesi aktif</option>{#each activeSessions as item}<option value={item.id} disabled={Number(calendar?.efektif) !== 1 || !Number(calendar?.[`sesi_${item.id}`])}>{item.nama || sessionNames[item.id] || item.id}{Number(calendar?.efektif) === 1 && Number(calendar?.[`sesi_${item.id}`]) ? '' : ' (tidak aktif pada tanggal ini)'}</option>{/each}</select></label>
	<label class="text-sm font-medium">Kelompok{#if ownGroupOnly}<span class="mt-1.5 block w-full rounded-xl border border-line bg-white px-3 py-2.5">{groups.find((group) => String(group.id) === groupId)?.nama || 'Kelompok Anda belum ditemukan'}</span>{:else}<select bind:value={groupId} onchange={muatSetoran} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih kelompok</option>{#each groups as group}<option value={group.id}>{group.nama || group.kode} · {group.nama_muhaffidh || '—'}</option>{/each}</select>{/if}</label>
</section>

{#if activeTransfer}<div class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">Kelompok sedang dialihkan{activeTransfer.nama_penerima ? ` kepada ${activeTransfer.nama_penerima}` : ''} sampai {activeTransfer.selesai}. Input setoran tidak dapat dilakukan selama masa alihan.</div>{/if}

{#if loading}<section class="rounded-2xl border border-line bg-white p-10 text-center text-sm text-muted">Memuat data setoran…</section>{:else if !groupId}<section class="rounded-2xl border border-line bg-white p-8 text-center text-sm text-muted">Belum ada kelompok aktif. Buat kelompok Tasmi' terlebih dahulu.</section>{:else if incompleteStudents.length}
	<section class="initial-data rounded-2xl border border-amber-200 bg-amber-50 p-5">
		<div class="mb-4"><h3 class="font-semibold text-amber-950">Lengkapi data awal santri</h3><p class="mt-1 text-sm text-amber-900">Hafalan akhir dan roling awal wajib tersedia untuk seluruh anggota kelompok sebelum setoran harian bisa diinput. {incompleteStudents.length} santri belum lengkap.</p></div>
		<div class="space-y-3">{#each incompleteStudents as student}<article class="rounded-xl border border-amber-200 bg-white p-4"><div class="flex flex-wrap items-start justify-between gap-3"><div><h4 class="font-semibold text-ink">{student.nama}</h4><p class="mt-1 text-xs text-muted">{student.nis} · {student.kelas}</p></div><button type="button" onclick={() => simpanDataAwal(student)} disabled={saving === student.nis || !!activeTransfer} class="rounded-lg bg-leaf px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{saving === student.nis ? 'Menyimpan…' : 'Simpan data awal'}</button></div>
			<div class="mt-4 grid gap-3 md:grid-cols-2">
				<div class="rounded-lg bg-cream p-3"><p class="mb-2 text-xs font-semibold text-muted">Hafalan akhir {Number(student.posisi_kini_k) ? `· ${formatPosisi(student.posisi_kini_k)}` : ''}</p>{#if !Number(student.posisi_kini_k)}<div class="grid grid-cols-2 gap-2"><label class="text-xs">Juz<select value={initialValue(student.nis, 'posisi_juz')} onchange={(event) => ubahInitial(student.nis, 'posisi_juz', event.currentTarget.value)} class="mt-1 w-full rounded-lg border border-line bg-white px-2 py-2"><option value="">Pilih juz</option>{#each Array.from({ length: 30 }, (_, index) => index + 1) as juz}<option value={juz}>{juz}</option>{/each}</select></label><label class="text-xs">Halaman<select value={initialValue(student.nis, 'posisi_hal')} onchange={(event) => ubahInitial(student.nis, 'posisi_hal', event.currentTarget.value)} class="mt-1 w-full rounded-lg border border-line bg-white px-2 py-2">{#each Array.from({ length: 20 }, (_, index) => index + 1) as halaman}<option value={halaman}>{halaman}</option>{/each}</select></label></div>{:else}<p class="text-sm font-medium text-ink">{formatPosisi(student.posisi_kini_k)}</p>{/if}</div>
				<div class="rounded-lg bg-cream p-3"><p class="mb-2 text-xs font-semibold text-muted">Roling awal {Number(student.roling_posisi) ? `· ${formatPosisi(student.roling_posisi)}` : ''}</p>{#if !Number(student.roling_posisi)}<div class="grid grid-cols-2 gap-2"><label class="text-xs">Juz<select value={initialValue(student.nis, 'rolling_juz')} onchange={(event) => ubahInitial(student.nis, 'rolling_juz', event.currentTarget.value)} class="mt-1 w-full rounded-lg border border-line bg-white px-2 py-2"><option value="">Pilih juz</option>{#each Array.from({ length: 30 }, (_, index) => index + 1) as juz}<option value={juz}>{juz}</option>{/each}</select></label><label class="text-xs">Halaman<select value={initialValue(student.nis, 'rolling_hal')} onchange={(event) => ubahInitial(student.nis, 'rolling_hal', event.currentTarget.value)} class="mt-1 w-full rounded-lg border border-line bg-white px-2 py-2">{#each [1, 5, 10, 15, 20] as halaman}<option value={halaman}>{halaman}</option>{/each}</select></label></div>{:else}<p class="text-sm font-medium text-ink">{formatPosisi(student.roling_posisi)}</p>{/if}</div>
			</div>
		</article>{/each}</div>
	</section>
{:else if !sessionAvailable}
	<section class="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950"><h3 class="font-semibold">Tidak ada sesi aktif untuk pilihan ini</h3><p class="mt-1">Periksa kalender tanggal {date}, atau pilih sesi lain yang tersedia. Sesi mengikuti Pengaturan Tasmi' dan override kalender.</p></section>
{:else}
	{#if attendanceIncomplete.length}<div class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"><strong>Periksa absensi sesi {namaSesi(session)}:</strong> {attendanceIncomplete.length} santri belum disimpan, misalnya {attendanceIncomplete.slice(0, 5).map((student) => student.nama).join(', ')}.</div>{/if}
	<section class="overflow-hidden rounded-2xl border border-line bg-white"><div class="border-b border-line p-4"><h3 class="font-semibold text-ink">Daftar santri · {rows.length}</h3><p class="mt-1 text-xs text-muted">Sesi {namaSesi(session)}</p><div class="mt-3 flex flex-wrap items-center justify-between gap-3"><span class="text-xs text-muted">Draf sesi ini: {draftCount} santri</span><button type="button" onclick={simpanSeluruhKelompok} disabled={!draftCount || attendanceIncomplete.length > 0 || saving === 'grup' || !!activeTransfer} class="rounded-lg bg-leaf px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving === 'grup' ? 'Menyimpan kelompok…' : 'Simpan seluruh kelompok'}</button></div></div><div class="overflow-x-auto"><table class="w-full min-w-[900px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="p-3">No.</th><th class="p-3">NIS</th><th class="p-3">Nama</th><th class="p-3">Kelas</th><th class="p-3">Hafalan akhir</th><th class="p-3">Hafalan baru</th><th class="p-3">Roling</th><th class="p-3">Murajaah</th><th class="p-3">Status</th><th class="p-3">Aksi</th></tr></thead><tbody class="divide-y divide-line">{#each pageRows as row, index}<tr><td class="p-3">{(page - 1) * pageSize + index + 1}</td><td class="p-3">{row.nis}</td><td class="p-3">{row.nama}</td><td class="p-3">{row.kelas || '—'}</td><td class="p-3">{formatPosisi(hafalanAkhir(row))}</td><td class="p-3">{nilaiZiyadah(row) > 0 ? formatPosisi(hafalanAkhir(row) + nilaiZiyadah(row)) : '—'}</td><td class="p-3">{formatPosisi(row.roling_posisi)}</td><td class="p-3">{nilaiMurajaah(row) || '—'}</td><td class="p-3">{row._draftSesi === session ? 'Draf' : nilaiZiyadah(row) > 0 || String(nilaiMurajaah(row)).trim() ? 'Setor' : 'Belum setor'}</td><td class="p-3"><button type="button" onclick={() => { detail = { ...row }; errorMessage = ''; }} disabled={saving === row.nis || saving === 'grup' || !!activeTransfer} class="rounded-lg bg-leaf px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Input</button></td></tr>{:else}<tr><td colspan="10" class="p-8 text-center text-muted">Belum ada santri di kelompok ini.</td></tr>{/each}</tbody></table></div><div class="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted"><span>Menampilkan {rows.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, rows.length)} dari {rows.length}</span><div class="flex items-center gap-2"><button type="button" disabled={page <= 1} onclick={() => page--} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Sebelumnya</button><span>Halaman {page}/{pageCount}</span><button type="button" disabled={page >= pageCount} onclick={() => page++} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Berikutnya</button></div></div></section>
{/if}

{#if detail}<div role="dialog" aria-modal="true" aria-label="Data santri" tabindex="-1" class="fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4"><form onsubmit={(event) => { event.preventDefault(); void simpanBaris(detail); }} class="max-h-[90dvh] w-full max-w-xl overflow-auto rounded-xl bg-white p-5"><h3 class="text-lg font-semibold">Data santri: {detail.nama} · Sesi {namaSesi(session)}</h3>{#if errorMessage}<p role="alert" class="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{errorMessage}</p>{/if}<div class="mt-4 grid gap-3 sm:grid-cols-2"><div class="text-sm">NIS <strong class="block">{detail.nis}</strong></div><div class="text-sm">Nama <strong class="block">{detail.nama}</strong></div><div class="text-sm">Kelas <strong class="block">{detail.kelas || '—'}</strong></div><div class="text-sm">Hafalan akhir <strong class="block">{formatPosisi(hafalanAkhir(detail))}</strong></div><label class="text-sm">Kehadiran<select bind:value={detail['hadir_' + session]} required class="entry-field"><option value="">Pilih kehadiran</option>{#each attendance as value}<option>{value}</option>{/each}</select></label><label class="text-sm">Ziyadah (halaman)<input type="number" min="0" bind:value={detail['ziyadah_' + session]} class="entry-field" /></label><label class="text-sm sm:col-span-2">Murajaah<input bind:value={detail['murajaah_' + session]} placeholder="1.01 - 1.05" class="entry-field" /></label></div><div class="mt-4 flex justify-end gap-2"><button type="button" onclick={() => { detail = null; errorMessage = ''; }} class="rounded-lg border border-line px-3 py-2 text-sm">Batal</button><button disabled={!!saving || !!activeTransfer} class="rounded-lg bg-leaf px-3 py-2 text-sm text-white disabled:opacity-50">{saving ? 'Menyimpan…' : 'Simpan'}</button></div></form></div>{/if}
<style>.entry-field { display:block; width:100%; margin-top:4px; padding:8px 12px; border:1px solid var(--color-line); border-radius:8px; background:var(--color-paper); }</style>
