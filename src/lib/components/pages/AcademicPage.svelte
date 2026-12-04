<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	let { module, user } = $props();
	let years = $state<any[]>([]);
	let periods = $state<any[]>([]);
	let calendar = $state<any[]>([]);
	let groups = $state<any[]>([]);
	let uhqList = $state<any[]>([]);
	let uhqDetail = $state<any>(null);
	let uhqResults = $state<any[]>([]);
	let people = $state<any[]>([]);
	let students = $state<any[]>([]);
	let periodId = $state('');
	let selectedUhqId = $state('');
	let date = $state(new Date().toISOString().slice(0, 10));
	let month = $state(new Date().toISOString().slice(0, 7));
	let loading = $state(true);
	let errorMessage = $state('');
	let notice = $state('');
	let yearForm = $state<any>({ nama: '', mulai: '' });
	let periodForm = $state<any>({ id: '', nama: '', jenis: 'mid', tahun_ajaran: '', tahun_id: '', urutan: 1, tanggal_mulai: '', tanggal_selesai: '' });
	let uhqForm = $state<any>({ id: '', periode_id: '', nama: '', tanggal_mulai: '', tanggal_selesai: '' });
	let uhqGroupForm = $state<any>({ id: '', kode: '', penguji_id: '', target_awal: '', target_akhir: '' });
	let participantForm = $state<any>({ nis: '', target_awal: '', target_akhir: '', pra_uhq: '', udzur: false });
	let calendarForm = $state<any>({ action: 'simpan', sesi_pagi: true, sesi_sore: true, sesi_malam: false, keterangan: '' });
	const title: Record<string, string> = { tahun: 'Kalender Pendidikan', uhq: 'Ujian Hifdz Al-Qur’an' };
	const monthStart = $derived(`${month}-01`);
	const monthEnd = $derived(`${month}-${new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()}`);

	onMount(() => { void muat(); });

	async function muat() {
		loading = true; errorMessage = '';
		try {
			if (module === 'tahun') {
				[years, periods] = await Promise.all([api('/master/tahun'), api('/periode')]);
				if (!periodForm.tahun_id && years.length) { periodForm.tahun_id = years[0].id; periodForm.tahun_ajaran = years[0].nama; }
				calendar = await api(`/periode/kalender/list?dari=${monthStart}&sampai=${monthEnd}`);
			} else if (module === 'uhq') {
				[uhqList, periods, groups, people, students] = await Promise.all([api('/uhq'), api('/periode'), api('/master/kelompok'), api('/orang'), api('/santri?status=Aktif')]);
				if (!selectedUhqId && uhqList.length) selectedUhqId = uhqList[0].id;
				if (selectedUhqId) await muatUhq(selectedUhqId);
			}
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Data belum dapat dimuat.'; }
		finally { loading = false; }
	}

	async function muatUhq(id: string) {
		selectedUhqId = id;
		[uhqDetail, uhqResults] = await Promise.all([api(`/uhq/${id}`), api(`/uhq/${id}/hasil`)]);
	}

	async function buatTahun(event: SubmitEvent) {
		event.preventDefault();
		try { await api('/master/tahun', { method: 'POST', body: yearForm }); notice = 'Tahun ajaran dibuat.'; yearForm = { nama: '', mulai: '' }; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Tahun ajaran belum dapat dibuat.'; }
	}

	async function buatPeriode(event: SubmitEvent) {
		event.preventDefault();
		try { await api('/periode', { method: 'POST', body: { ...periodForm, tahun_ajaran: years.find((year) => year.id === periodForm.tahun_id)?.nama || periodForm.tahun_ajaran } }); notice = 'Periode dibuat dalam status Rencana.'; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Periode belum dapat dibuat.'; }
	}

	async function aksiPeriode(id: string, action: string, body: any = {}) {
		try { await api(`/periode/${id}/${action}`, { method: 'POST', body }); notice = 'Status periode diperbarui.'; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Status periode belum dapat diubah.'; }
	}

	async function aktifkanTahun(id: string) {
		try { await api(`/master/tahun/${id}/aktifkan`, { method: 'POST', body: {} }); notice = 'Tahun ajaran diaktifkan.'; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Tahun ajaran belum dapat diaktifkan.'; }
	}

	async function bangkitkanKalender() {
		try { const result = await api('/periode/kalender/bangkitkan', { method: 'POST', body: { dari: monthStart, sampai: monthEnd } }); notice = `${result.dibuat} hari pada kalender dibangkitkan.`; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Kalender belum dapat dibangkitkan.'; }
	}

	async function muatTanggal() {
		try {
			const result = await api(`/periode/kalender/hari/${date}`);
			calendarForm = { action: 'simpan', sesi_pagi: Boolean(result.kalender.sesi_pagi), sesi_sore: Boolean(result.kalender.sesi_sore), sesi_malam: Boolean(result.kalender.sesi_malam), keterangan: result.kalender.keterangan || '' };
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Tanggal belum dapat dimuat.'; }
	}

	async function simpanTanggal(event: SubmitEvent) {
		event.preventDefault();
		try { await api(`/periode/kalender/${date}/ubah`, { method: 'POST', body: calendarForm }); notice = 'Pengaturan tanggal tersimpan.'; await muat(); await muatTanggal(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Tanggal belum dapat diubah.'; }
	}

	async function aturTanggalOtomatis() {
		try {
			await api(`/periode/kalender/${date}/ubah`, { method: 'POST', body: { action: 'otomatis', keterangan: calendarForm.keterangan } });
			notice = 'Tanggal mengikuti kembali aturan kalender otomatis.';
			await muat();
			await muatTanggal();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Aturan otomatis belum dapat diterapkan.'; }
	}

	async function buatUHQ(event: SubmitEvent) {
		event.preventDefault();
		try { await api('/uhq', { method: 'POST', body: uhqForm }); notice = 'UHQ dibuat.'; uhqForm = { id: '', periode_id: '', nama: '', tanggal_mulai: '', tanggal_selesai: '' }; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'UHQ belum dapat dibuat.'; }
	}

	async function buatKelompokUHQ(event: SubmitEvent) {
		event.preventDefault();
		try { await api(`/uhq/${selectedUhqId}/kelompok`, { method: 'POST', body: uhqGroupForm }); uhqGroupForm = { id: '', kode: '', penguji_id: '', target_awal: '', target_akhir: '' }; notice = 'Kelompok ujian ditambahkan.'; await muatUhq(selectedUhqId); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Kelompok ujian belum dapat dibuat.'; }
	}

	async function tambahPeserta(groupId: string) {
		try { await api(`/uhq/kelompok/${groupId}/peserta`, { method: 'POST', body: participantForm }); participantForm = { nis: '', target_awal: '', target_akhir: '', pra_uhq: '', udzur: false }; notice = 'Peserta ditambahkan.'; await muatUhq(selectedUhqId); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Peserta belum dapat ditambahkan.'; }
	}

	async function aksiUhq(action: string, body: any = {}) {
		try { const result = await api(`/uhq/${selectedUhqId}/${action}`, { method: 'POST', body }); notice = result ? (result.pesan || 'Status UHQ diperbarui.') : 'Status UHQ diperbarui.'; await muatUhq(selectedUhqId); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'UHQ belum dapat diperbarui.'; }
	}
</script>

<div class="mb-5"><h2 class="text-xl font-semibold text-ink">{title[module]}</h2><p class="mt-1 text-sm text-muted">Atur tahun ajaran, periode, kalender efektif, dan pelaksanaan UHQ.</p></div>
{#if errorMessage}<div role="alert" class="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{errorMessage}</div>{/if}{#if notice}<div class="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>{/if}

{#if module === 'tahun'}
	<div class="grid gap-5 xl:grid-cols-2">
		<form onsubmit={buatTahun} class="rounded-2xl border border-line bg-white p-5"><h3 class="font-semibold text-ink">Tahun ajaran</h3><div class="mt-4 grid gap-3 sm:grid-cols-2"><label class="text-sm font-medium">Nama tahun<input bind:value={yearForm.nama} required placeholder="2027/2028" class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Tanggal mulai<input type="date" bind:value={yearForm.mulai} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label></div><button class="mt-4 rounded-xl bg-leaf px-4 py-2.5 text-sm font-semibold text-white">Tambah tahun</button><div class="mt-5 space-y-2">{#each years as year}<div class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream p-3"><div><p class="font-semibold text-ink">{year.nama}</p><p class="text-xs text-muted">{year.status} · {year.jumlah_santri} santri · {year.jumlah_kelompok} kelompok</p></div>{#if year.status !== 'Aktif' && year.status !== 'Ditutup'}<button type="button" onclick={() => aktifkanTahun(year.id)} class="rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold">Aktifkan</button>{/if}</div>{/each}</div></form>
		<form onsubmit={buatPeriode} class="rounded-2xl border border-line bg-white p-5"><h3 class="font-semibold text-ink">Buat periode Mid / Semester</h3><div class="mt-4 grid gap-3 sm:grid-cols-2"><label class="text-sm font-medium">Tahun<select bind:value={periodForm.tahun_id} onchange={() => periodForm.tahun_ajaran = years.find((year) => year.id === periodForm.tahun_id)?.nama || ''} required class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih tahun</option>{#each years as year}<option value={year.id}>{year.nama}</option>{/each}</select></label><label class="text-sm font-medium">Jenis<select bind:value={periodForm.jenis} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="mid">Mid</option><option value="semester">Semester</option></select></label><label class="text-sm font-medium">ID periode<input bind:value={periodForm.id} required placeholder="2027-2028-mid-1" class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Nama periode<input bind:value={periodForm.nama} required placeholder="Mid I 2027/2028" class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Tanggal mulai<input type="date" bind:value={periodForm.tanggal_mulai} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Tanggal selesai<input type="date" bind:value={periodForm.tanggal_selesai} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label></div><button class="mt-4 rounded-xl bg-leaf px-4 py-2.5 text-sm font-semibold text-white">Buat periode</button></form>
	</div>
	<section class="mt-5 rounded-2xl border border-line bg-white p-5"><div class="mb-4"><h3 class="font-semibold text-ink">Alur periode</h3><p class="mt-1 text-xs text-muted">Rencana → Terbuka → Terkunci → Disetujui</p></div><div class="space-y-3">{#each periods as period}<div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-4"><div><p class="font-semibold text-ink">{period.nama}</p><p class="mt-1 text-xs text-muted">{period.nama_tahun} · {period.tanggal_mulai || 'Belum ditentukan'} – {period.tanggal_selesai || 'Belum ditentukan'} · <span class="font-semibold">{period.status}</span></p></div><div class="flex flex-wrap gap-2">{#if period.status === 'rencana'}<button onclick={() => aksiPeriode(period.id, 'buka')} class="rounded-lg bg-leaf px-3 py-1.5 text-xs font-semibold text-white">Buka & bangkitkan sesi</button>{:else if period.status === 'terbuka'}<button onclick={() => aksiPeriode(period.id, 'kunci')} class="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold">Kunci</button>{:else if period.status === 'terkunci'}<button onclick={() => aksiPeriode(period.id, 'setujui')} class="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold">Setujui</button>{/if}</div></div>{/each}</div></section>
	<section class="mt-5 rounded-2xl border border-line bg-white p-5"><div class="flex flex-wrap items-end justify-between gap-3"><div><h3 class="font-semibold text-ink">Kalender efektif</h3><p class="mt-1 text-sm text-muted">Bangkitkan ulang bulan ini untuk menerapkan aturan sesi terbaru; override manual dipertahankan. Atur sesi khusus per tanggal di bawah.</p></div><div class="flex flex-wrap items-end gap-2"><label class="text-xs font-medium text-muted">Bulan<input type="month" bind:value={month} onchange={muat} class="mt-1 block rounded-lg border border-line px-3 py-2 text-sm text-ink" /></label><button onclick={bangkitkanKalender} class="rounded-lg bg-leaf px-3 py-2 text-xs font-semibold text-white">Bangkitkan ulang bulan ini</button></div></div><div class="mt-4 overflow-x-auto"><table class="w-full min-w-[640px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-3 py-2">Tanggal</th><th class="px-3 py-2">Efektif</th><th class="px-3 py-2">Sesi pagi</th><th class="px-3 py-2">Sesi sore</th><th class="px-3 py-2">Sesi malam</th><th class="px-3 py-2">Keterangan</th><th class="px-3 py-2">Atur</th></tr></thead><tbody class="divide-y divide-line">{#each calendar as day}<tr><td class="px-3 py-2">{day.tanggal}</td><td class="px-3 py-2">{day.efektif ? 'Ya' : 'Tidak'}</td><td class="px-3 py-2">{day.sesi_pagi ? 'Ya' : '—'}</td><td class="px-3 py-2">{day.sesi_sore ? 'Ya' : '—'}</td><td class="px-3 py-2">{day.sesi_malam ? 'Ya' : '—'}</td><td class="px-3 py-2">{day.keterangan || day.alasan || '—'}</td><td class="px-3 py-2"><button onclick={() => { date = day.tanggal; muatTanggal(); }} class="rounded-lg border border-line px-2.5 py-1 text-xs font-semibold">Ubah</button></td></tr>{:else}<tr><td colspan="7" class="p-6 text-center text-muted">Belum ada entri kalender untuk bulan ini.</td></tr>{/each}</tbody></table></div><form onsubmit={simpanTanggal} class="mt-4 rounded-xl bg-cream p-4"><div class="flex flex-wrap items-end gap-4"><label class="text-sm font-medium">Tanggal<input type="date" bind:value={date} onchange={muatTanggal} class="mt-1 block rounded-lg border border-line bg-white px-3 py-2" /></label><div class="flex flex-wrap gap-3">{#each [['sesi_pagi','Pagi'],['sesi_sore','Sore'],['sesi_malam','Malam']] as [key,label]}<label class="flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={calendarForm[key]} class="accent-leaf" />{label}</label>{/each}</div><label class="min-w-52 flex-1 text-sm font-medium">Keterangan / alasan<input bind:value={calendarForm.keterangan} class="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2" /></label><button class="rounded-lg bg-leaf px-4 py-2 text-sm font-semibold text-white">Simpan sesi</button><button type="button" onclick={async () => { try { await api(`/periode/kalender/${date}/ubah`, { method: 'POST', body: { action: 'libur', keterangan: calendarForm.keterangan } }); await muat(); } catch (error) { errorMessage = error instanceof Error ? error.message : 'Tanggal belum dapat ditandai libur.'; } }} class="rounded-lg border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-700">Jadikan libur</button></div></form><div class="mt-3"><button type="button" onclick={aturTanggalOtomatis} class="rounded-lg border border-line bg-white px-4 py-2 text-sm font-semibold">Kembalikan ke otomatis</button></div></section>
{/if}

{#if module === 'uhq'}
	<div class="grid gap-5 xl:grid-cols-[minmax(320px,.65fr)_minmax(0,1.35fr)]">
		<section class="rounded-2xl border border-line bg-white p-5"><h3 class="font-semibold text-ink">Buat UHQ</h3><form onsubmit={buatUHQ} class="mt-4 space-y-3"><label class="block text-sm font-medium">ID UHQ<input bind:value={uhqForm.id} required placeholder="UHQ-2027-M1" class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="block text-sm font-medium">Periode<select bind:value={uhqForm.periode_id} required class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih periode</option>{#each periods as period}<option value={period.id}>{period.nama}</option>{/each}</select></label><label class="block text-sm font-medium">Nama UHQ<input bind:value={uhqForm.nama} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><div class="grid grid-cols-2 gap-3"><label class="text-sm font-medium">Mulai<input type="date" bind:value={uhqForm.tanggal_mulai} class="mt-1.5 w-full rounded-xl border border-line px-2 py-2.5" /></label><label class="text-sm font-medium">Selesai<input type="date" bind:value={uhqForm.tanggal_selesai} class="mt-1.5 w-full rounded-xl border border-line px-2 py-2.5" /></label></div><button class="w-full rounded-xl bg-leaf px-4 py-2.5 text-sm font-semibold text-white">Buat UHQ</button></form><div class="mt-5 space-y-2">{#each uhqList as item}<button onclick={() => muatUhq(item.id)} class={`w-full rounded-xl border p-3 text-left ${selectedUhqId === item.id ? 'border-leaf bg-leaf/5' : 'border-line hover:bg-cream'}`}><span class="block font-semibold text-ink">{item.nama}</span><span class="mt-1 block text-xs text-muted">{item.id} · {item.status} · {item.nama_periode}</span></button>{:else}<p class="rounded-xl bg-cream p-4 text-sm text-muted">Belum ada UHQ.</p>{/each}</div></section>
		{#if uhqDetail}
			<section class="space-y-4"><div class="rounded-2xl border border-line bg-white p-5"><div class="flex flex-wrap items-start justify-between gap-4"><div><p class="text-[11px] font-bold uppercase tracking-wide text-muted">{uhqDetail.id} · {uhqDetail.status}</p><h3 class="mt-2 text-xl font-semibold text-ink">{uhqDetail.nama}</h3><p class="mt-1 text-sm text-muted">{uhqDetail.tanggal_mulai || '—'} – {uhqDetail.tanggal_selesai || '—'}</p></div><div class="flex flex-wrap gap-2"><button onclick={() => aksiUhq('hitung')} class="rounded-lg border border-line px-3 py-2 text-xs font-semibold">Hitung hasil</button><button onclick={() => aksiUhq('finalkan')} disabled={uhqDetail.status === 'final'} class="rounded-lg bg-leaf px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Finalkan</button>{#if uhqDetail.status === 'final' && user.peran.some((role: string) => ['admin','super_admin'].includes(role))}<button onclick={() => { const alasan = prompt('Alasan membuka final:'); if (alasan) aksiUhq('buka-final', { alasan }); }} class="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">Buka final</button>{/if}</div></div><div class="mt-4 grid gap-3 sm:grid-cols-3"><div class="rounded-xl bg-cream p-3"><span class="text-xs text-muted">Kelompok</span><strong class="mt-1 block text-xl">{uhqDetail.kelompok?.length || 0}</strong></div><div class="rounded-xl bg-cream p-3"><span class="text-xs text-muted">Peserta</span><strong class="mt-1 block text-xl">{uhqDetail.kelompok?.reduce((n: number, group: any) => n + (group.peserta?.length || 0), 0) || 0}</strong></div><div class="rounded-xl bg-cream p-3"><span class="text-xs text-muted">Hasil</span><strong class="mt-1 block text-xl">{uhqResults.length}</strong></div></div></div>
				<form onsubmit={buatKelompokUHQ} class="rounded-2xl border border-line bg-white p-5"><h4 class="font-semibold text-ink">Tambah kelompok ujian</h4><div class="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><label class="text-xs font-medium">ID kelompok<input bind:value={uhqGroupForm.id} required class="mt-1 block w-full rounded-lg border border-line px-2.5 py-2" /></label><label class="text-xs font-medium">Kode<input bind:value={uhqGroupForm.kode} required class="mt-1 block w-full rounded-lg border border-line px-2.5 py-2" /></label><label class="text-xs font-medium">Penguji<select bind:value={uhqGroupForm.penguji_id} class="mt-1 block w-full rounded-lg border border-line bg-white px-2.5 py-2"><option value="">Pilih penguji</option>{#each people as person}<option value={person.id}>{person.nama}</option>{/each}</select></label><label class="text-xs font-medium">Target awal<input bind:value={uhqGroupForm.target_awal} class="mt-1 block w-full rounded-lg border border-line px-2.5 py-2" /></label></div><button class="mt-3 rounded-lg bg-leaf px-3 py-2 text-xs font-semibold text-white">Tambah kelompok</button></form>
				{#each uhqDetail.kelompok || [] as group}<section class="rounded-2xl border border-line bg-white p-5"><div class="flex flex-wrap items-center justify-between gap-3"><div><h4 class="font-semibold text-ink">Kelompok {group.kode}</h4><p class="mt-1 text-xs text-muted">Penguji: {group.nama_penguji || 'Belum ditentukan'} · Target {group.target_awal || '—'} sampai {group.target_akhir || '—'}</p></div><form class="flex flex-wrap items-end gap-2" onsubmit={(event) => { event.preventDefault(); tambahPeserta(group.id); }}><label class="text-xs font-medium">Santri<select bind:value={participantForm.nis} required class="mt-1 block min-w-48 rounded-lg border border-line bg-white px-2.5 py-2"><option value="">Pilih santri</option>{#each students as student}<option value={student.nis}>{student.nis} · {student.nama}</option>{/each}</select></label><label class="flex items-center gap-1.5 pb-2 text-xs"><input type="checkbox" bind:checked={participantForm.udzur} class="accent-leaf" />Udzur</label><button class="rounded-lg bg-leaf px-3 py-2 text-xs font-semibold text-white">Tambah peserta</button></form></div><div class="mt-4 overflow-x-auto"><table class="w-full min-w-[620px] text-left text-xs"><thead class="bg-cream uppercase text-muted"><tr><th class="px-3 py-2">NIS</th><th class="px-3 py-2">Nama</th><th class="px-3 py-2">Pra UHQ</th><th class="px-3 py-2">Target</th><th class="px-3 py-2">Hasil</th></tr></thead><tbody class="divide-y divide-line">{#each group.peserta || [] as student}<tr><td class="px-3 py-2">{student.nis}</td><td class="px-3 py-2">{student.nama}</td><td class="px-3 py-2">{student.pra_uhq}</td><td class="px-3 py-2">{student.target_awal} – {student.target_akhir}</td><td class="px-3 py-2">{student.status || 'Belum dihitung'}</td></tr>{:else}<tr><td colspan="5" class="p-4 text-center text-muted">Belum ada peserta pada kelompok ini.</td></tr>{/each}</tbody></table></div></section>{/each}
			</section>
		{:else}<section class="grid min-h-96 place-items-center rounded-2xl border border-line bg-white p-8 text-center text-sm text-muted">{loading ? 'Memuat UHQ…' : 'Pilih UHQ untuk mengelola kelompok dan peserta.'}</section>{/if}
	</div>
{/if}
