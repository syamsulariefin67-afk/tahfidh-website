<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';

	const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
	const sessionOrder = ['pagi', 'sore', 'malam'];
	const sessionNames: Record<string, string> = { pagi: 'Pagi', sore: 'Sore', malam: 'Malam' };
	const attendance = ['H', 'A', 'I', 'S'];

	let rows = $state<any[]>([]);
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

	const activeSessions = $derived((sessionConfig?.katalog || []).filter((item: any) => Boolean(item.aktif)).sort((a: any, b: any) => a.urutan - b.urutan));
	const incompleteStudents = $derived(rows.filter((row) => !Number(row.posisi_kini_k) || !Number(row.roling_posisi)));
	const sessionAvailable = $derived(Boolean(session && Number(calendar?.efektif) === 1 && Number(calendar[`sesi_${session}`])));
	const attendanceIncomplete = $derived(session ? rows.filter((row) => !Number(row[`absen_${session}`])) : []);

	onMount(() => { void init(); });

	async function init() {
		loading = true;
		errorMessage = '';
		try {
			groups = await api('/master/kelompok');
			if (!groupId && groups.length) groupId = String(groups[0].id);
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
			rows = result.santri || [];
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

	async function simpanBaris(row: any) {
		if (!sessionAvailable) return;
		const murajaah = String(nilaiMurajaah(row)).trim();
		if (murajaah && !/^\d{1,2}\.\d{2}\s*-\s*\d{1,2}\.\d{2}$/.test(murajaah)) {
			errorMessage = `Format murajaah ${row.nama} tidak valid. Gunakan format Juz.Hal - Juz.Hal, contoh 1.01 - 1.05.`;
			return;
		}
		errorMessage = '';
		notice = '';
		saving = row.nis;
		try {
			await api('/operasional/setoran/satu', { method: 'POST', body: {
				tanggal: date, kelompok_id: groupId, nis: row.nis, sesi: session,
				hadir: row[`hadir_${session}`] || 'H', ziyadah: nilaiZiyadah(row), murajaah
			} });
			notice = `Setoran ${row.nama} sesi ${namaSesi(session)} tersimpan.`;
			await muatSetoran();
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Setoran belum dapat disimpan.';
		} finally { saving = ''; }
	}
</script>

<div class="mb-5"><h2 class="text-xl font-semibold text-ink">Setoran Harian</h2><p class="mt-1 text-sm text-muted">Pilih tanggal, sesi yang aktif pada kalender, dan kelompok. Simpan catatan per santri.</p></div>
{#if errorMessage}<div role="alert" class="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{errorMessage}</div>{/if}
{#if notice}<div class="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>{/if}

<section class="mb-4 grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-3">
	<label class="text-sm font-medium">Tanggal<input type="date" bind:value={date} onchange={muatSetoran} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label>
	<label class="text-sm font-medium">Sesi<select bind:value={session} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih sesi aktif</option>{#each activeSessions as item}<option value={item.id} disabled={Number(calendar?.efektif) !== 1 || !Number(calendar?.[`sesi_${item.id}`])}>{item.nama || sessionNames[item.id] || item.id}{Number(calendar?.efektif) === 1 && Number(calendar?.[`sesi_${item.id}`]) ? '' : ' (tidak aktif pada tanggal ini)'}</option>{/each}</select></label>
	<label class="text-sm font-medium">Kelompok<select bind:value={groupId} onchange={muatSetoran} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih kelompok</option>{#each groups as group}<option value={group.id}>{group.nama || group.kode}</option>{/each}</select></label>
</section>

{#if loading}<section class="rounded-2xl border border-line bg-white p-10 text-center text-sm text-muted">Memuat data setoran…</section>{:else if !groupId}<section class="rounded-2xl border border-line bg-white p-8 text-center text-sm text-muted">Belum ada kelompok aktif. Buat kelompok Tasmi' terlebih dahulu.</section>{:else if incompleteStudents.length}
	<section class="rounded-2xl border border-amber-200 bg-amber-50 p-5">
		<div class="mb-4"><h3 class="font-semibold text-amber-950">Lengkapi data awal santri</h3><p class="mt-1 text-sm text-amber-900">Hafalan akhir dan roling awal wajib tersedia untuk seluruh anggota kelompok sebelum setoran harian bisa diinput. {incompleteStudents.length} santri belum lengkap.</p></div>
		<div class="space-y-3">{#each incompleteStudents as student}<article class="rounded-xl border border-amber-200 bg-white p-4"><div class="flex flex-wrap items-start justify-between gap-3"><div><h4 class="font-semibold text-ink">{student.nama}</h4><p class="mt-1 text-xs text-muted">{student.nis} · {student.kelas}</p></div><button type="button" onclick={() => simpanDataAwal(student)} disabled={saving === student.nis} class="rounded-lg bg-leaf px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{saving === student.nis ? 'Menyimpan…' : 'Simpan data awal'}</button></div>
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
	<section class="overflow-hidden rounded-2xl border border-line bg-white"><div class="border-b border-line p-4"><h3 class="font-semibold text-ink">Daftar santri · {rows.length}</h3><p class="mt-1 text-xs text-muted">Sesi {namaSesi(session)} · Kehadiran H/A/I/S · Ziyadah hanya jika hadir H · Murajaah format Juz.Hal - Juz.Hal.</p></div><div class="overflow-x-auto"><table class="w-full min-w-[1120px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-3 py-3">Santri</th><th class="px-3 py-3">Hadir</th><th class="px-3 py-3">Ziyadah (hlm)</th><th class="px-3 py-3">Murajaah</th><th class="px-3 py-3">Hafalan akhir</th><th class="px-3 py-3">Hafalan baru</th><th class="px-3 py-3">Roling</th><th class="px-3 py-3">Status</th><th class="px-3 py-3">Aksi</th></tr></thead><tbody class="divide-y divide-line">{#each rows as row}<tr><td class="px-3 py-3"><span class="block font-medium text-ink">{row.nama}</span><span class="text-xs text-muted">{row.nis} · {row.kelas}</span></td><td class="px-3 py-3"><select value={row[`hadir_${session}`] || 'H'} onchange={(event) => ubahBaris(row.nis, `hadir_${session}`, event.currentTarget.value)} class="rounded-lg border border-line bg-white px-2 py-1.5">{#each attendance as value}<option>{value}</option>{/each}</select></td><td class="px-3 py-3"><input type="number" min="0" value={nilaiZiyadah(row)} oninput={(event) => ubahBaris(row.nis, `ziyadah_${session}`, event.currentTarget.value)} class="w-24 rounded-lg border border-line px-2 py-1.5" /></td><td class="px-3 py-3"><input value={nilaiMurajaah(row)} oninput={(event) => ubahBaris(row.nis, `murajaah_${session}`, event.currentTarget.value)} placeholder="1.01 - 1.05" class="w-40 rounded-lg border border-line px-2 py-1.5" /></td><td class="px-3 py-3">{formatPosisi(hafalanAkhir(row))}</td><td class="px-3 py-3">{nilaiZiyadah(row) > 0 ? formatPosisi(hafalanAkhir(row) + nilaiZiyadah(row)) : '—'}</td><td class="px-3 py-3">{formatPosisi(row.roling_posisi)}</td><td class="px-3 py-3"><span class={`rounded-full px-2.5 py-1 text-xs font-semibold ${nilaiZiyadah(row) > 0 || String(nilaiMurajaah(row)).trim() ? 'bg-emerald-50 text-emerald-700' : 'bg-sand text-muted'}`}>{nilaiZiyadah(row) > 0 || String(nilaiMurajaah(row)).trim() ? 'Setor' : 'Tidak setor'}</span></td><td class="px-3 py-3"><button type="button" onclick={() => simpanBaris(row)} disabled={saving === row.nis} class="rounded-lg bg-leaf px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{saving === row.nis ? 'Menyimpan…' : 'Simpan'}</button></td></tr>{:else}<tr><td colspan="9" class="p-8 text-center text-sm text-muted">Tidak ada santri aktif pada kelompok ini.</td></tr>{/each}</tbody></table></div></section>
{/if}
