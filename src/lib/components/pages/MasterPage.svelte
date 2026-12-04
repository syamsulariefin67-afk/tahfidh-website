<script lang="ts">
	import { onMount } from 'svelte';
	import { api, unduhCsv } from '#lib/api.js';
	let { module, user } = $props();
	let rows = $state<any[]>([]);
	let people = $state<any[]>([]);
	let groups = $state<any[]>([]);
	let years = $state<any[]>([]);
	let regions = $state<any[]>([]);
	let settings = $state<Record<string, any>>({});
	let sesiConfig = $state<any>(null);
	let peopleGroup = $state(module === 'staf' ? 'staf' : 'asatidz');
	let profile = $state<any>({});
	let search = $state('');
	let loading = $state(true);
	let errorMessage = $state('');
	let notice = $state('');
	let formOpen = $state(false);
	let form = $state<any>({ peran: [], status: 'Aktif' });
	let importText = $state('');
	let importPreview = $state<any>(null);
	let selectedSetting = $state('');
	let settingText = $state('');
	let passwordForm = $state({ current: '', next: '', repeat: '' });
	let delegationForm = $state<any>({ kelompok_id: '', target_kelompok_id: '', mulai: '', selesai: '', sesi: 'pagi,sore', alasan: '' });

	const roleOptions = [
		{ value: 'muhaffidh', label: 'Muhaffidh' }, { value: 'mursyid', label: 'Mursyid' },
		{ value: 'mudir_aam', label: 'Mudir Aam' }, { value: 'mudir_ketahfidhan', label: 'Mudir Ketahfidhan' },
		{ value: 'admin', label: 'Admin' }, { value: 'sekretaris', label: 'Sekretaris' },
		{ value: 'operator', label: 'Operator' }, { value: 'super_admin', label: 'Super Admin' }
	];
	const dayNames = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
	const titles: Record<string, string> = { asatidz: 'Asatidz', staf: 'Staf BMTK', santri: 'Santri', kelompok: "Kelompok Tasmi'", alihkan: 'Alihkan Kelompok', pengaturan: 'Pengaturan', akun: 'Akun Saya' };
	const activeTitle = $derived(['asatidz', 'staf'].includes(module) ? (peopleGroup === 'staf' ? 'Staf BMTK' : 'Asatidz') : titles[module]);
	const tanggalLokal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
	const bulanIni = tanggalLokal.toISOString().slice(0, 7);
	const filteredRows = $derived(rows.filter((row) => JSON.stringify(row).toLowerCase().includes(search.toLowerCase())));
	const visibleRows = $derived(module === 'santri' ? [...filteredRows].sort((a, b) => Number(rolingBulanIni(a)) - Number(rolingBulanIni(b))) : filteredRows);

	onMount(() => { void muat(); });

	async function muat() {
		loading = true;
		errorMessage = '';
		try {
			if (module === 'asatidz' || module === 'staf') {
				rows = await api(`/orang?grup=${peopleGroup}`);
			} else if (module === 'santri') {
				[rows, groups, years, people] = await Promise.all([api('/santri'), api('/master/kelompok'), api('/master/tahun'), api('/orang')]);
			} else if (module === 'kelompok') {
				[rows, years, people, regions] = await Promise.all([api('/master/kelompok'), api('/master/tahun'), api('/orang'), api('/master/wilayah')]);
			} else if (module === 'alihkan') {
				[rows, groups] = await Promise.all([api('/master/alihan'), api('/master/kelompok')]);
			} else if (module === 'pengaturan') {
				[settings, people, sesiConfig] = await Promise.all([api('/master/pengaturan'), api('/orang/penanda-tangan'), api('/periode/kalender/konfigurasi')]);
				const key = selectedSetting && selectedSetting !== 'sesi_tasmi' ? selectedSetting : Object.keys(settings).find((item) => item !== 'sesi_tasmi') || '';
				selectedSetting = key;
				settingText = key ? JSON.stringify(settings[key], null, 2) : '';
			} else if (module === 'akun') {
				profile = await api('/orang/akun-saya/profil');
			}
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Data belum dapat dimuat.';
		} finally { loading = false; }
	}

	function baru() {
		form = { peran: [], status: 'Aktif', program: 'Biasa', kategori: 'Reguler', jenis: "Tasmi'", aktif: 1 };
		formOpen = true;
		notice = '';
	}

	function edit(row: any) {
		form = { ...row, peran: [...(row.peran || [])], aktif: row.aktif ? 1 : 0 };
		formOpen = true;
		notice = '';
	}

	function toggleRole(value: string, checked: boolean) {
		form = { ...form, peran: checked ? [...form.peran, value] : form.peran.filter((role: string) => role !== value) };
	}

	async function simpan(event: SubmitEvent) {
		event.preventDefault(); errorMessage = ''; notice = '';
		try {
			if (module === 'asatidz' || module === 'staf') {
				await api(form.id ? `/orang/${form.id}` : '/orang', { method: form.id ? 'PUT' : 'POST', body: form });
			} else if (module === 'santri') {
				await api(form._ada ? `/santri/${form.nis}` : '/santri', { method: form._ada ? 'PUT' : 'POST', body: form });
			} else if (module === 'kelompok') {
				await api(form.id ? `/master/kelompok/${form.id}` : '/master/kelompok', { method: form.id ? 'PUT' : 'POST', body: form });
			}
			formOpen = false; notice = 'Perubahan berhasil disimpan.'; await muat();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Perubahan belum dapat disimpan.'; }
	}

	async function ubahStatus(row: any) {
		try { await api(`/orang/${row.id}`, { method: 'PUT', body: { status: row.status === 'Aktif' ? 'Nonaktif' : 'Aktif' } }); await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Status belum dapat diubah.'; }
	}

	async function resetSandi(row: any) {
		if (!confirm(`Reset sandi ${row.nama} ke password123?`)) return;
		try { const result = await api(`/auth/reset-sandi/${row.id}`, { method: 'POST', body: { alasan: 'Reset dari Data Induk' } }); notice = `Sandi ${result.nama} direset. Username: ${result.username}; sandi awal: ${result.sandi}.`; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Sandi belum dapat direset.'; }
	}

	async function ekspor() {
		try {
			const result = module === 'santri' ? await api('/santri/ekspor/csv') : await api('/orang/ekspor/akun');
			unduhCsv(result.nama || 'ekspor-ketahfidhan.csv', result.csv || '');
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Ekspor belum dapat dibuat.'; }
	}

	async function pratinjauImpor() {
		try {
			const endpoint = module === 'santri' ? '/santri/import' : module === 'kelompok' ? '/master/kelompok/import' : '/orang/import';
			importPreview = await api(endpoint, { method: 'POST', body: { csv: importText, simpan: false } });
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'CSV belum dapat diperiksa.'; }
	}

	async function simpanImpor() {
		try {
			const endpoint = module === 'santri' ? '/santri/import' : module === 'kelompok' ? '/master/kelompok/import' : '/orang/import';
			const result = await api(endpoint, { method: 'POST', body: { csv: importText, simpan: true } });
			notice = `${result.disimpan ?? result.total ?? 0} baris diproses.`; importPreview = null; importText = ''; await muat();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Impor belum dapat disimpan.'; }
	}

	async function simpanPengaturan(event: SubmitEvent) {
		event.preventDefault();
		try {
			const value = JSON.parse(settingText);
			settings[selectedSetting] = await api(`/master/pengaturan/${selectedSetting}`, { method: 'PUT', body: value });
			notice = 'Pengaturan disimpan.';
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'JSON tidak valid atau pengaturan gagal disimpan.'; }
	}

	function ubahSesiKatalog(id: string, aktif: boolean) {
		sesiConfig = { ...sesiConfig, katalog: sesiConfig.katalog.map((item: any) => item.id === id ? { ...item, aktif: aktif ? 1 : 0 } : item) };
	}

	function ubahNamaSesi(id: string, nama: string) {
		sesiConfig = { ...sesiConfig, katalog: sesiConfig.katalog.map((item: any) => item.id === id ? { ...item, nama } : item) };
	}

	function ubahSesiHari(hari: number, id: string, aktif: boolean) {
		const daftar = new Set(sesiConfig.per_hari?.[hari] || []);
		if (aktif) daftar.add(id); else daftar.delete(id);
		sesiConfig = { ...sesiConfig, per_hari: { ...sesiConfig.per_hari, [hari]: [...daftar] } };
	}

	function ubahSesiPenuh(id: string, aktif: boolean) {
		const daftar = new Set(sesiConfig.full_sebelum_uhq?.sesi || []);
		if (aktif) daftar.add(id); else daftar.delete(id);
		sesiConfig = { ...sesiConfig, full_sebelum_uhq: { ...sesiConfig.full_sebelum_uhq, sesi: [...daftar] } };
	}

	async function simpanSesiTasmi() {
		try {
			sesiConfig = await api('/master/pengaturan/sesi_tasmi', { method: 'PUT', body: sesiConfig });
			notice = "Pengaturan sesi tasmi' tersimpan.";
			errorMessage = '';
		} catch (error) { errorMessage = error instanceof Error ? error.message : "Pengaturan sesi tasmi' belum dapat disimpan."; }
	}

	async function pilihPeopleGroup(group: string) {
		peopleGroup = group;
		await muat();
	}

	async function simpanProfil(event: SubmitEvent) {
		event.preventDefault();
		try { profile = await api('/orang/akun-saya/profil', { method: 'PUT', body: { email: profile.email, telepon: profile.telepon } }); notice = 'Kontak akun tersimpan.'; }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Profil belum dapat disimpan.'; }
	}

	async function gantiSandi(event: SubmitEvent) {
		event.preventDefault();
		if (passwordForm.next !== passwordForm.repeat) { errorMessage = 'Ulangan sandi baru belum sama.'; return; }
		try { await api('/auth/ganti-sandi', { method: 'POST', body: { sandi_lama: passwordForm.current, sandi_baru: passwordForm.next } }); passwordForm = { current: '', next: '', repeat: '' }; notice = 'Sandi berhasil diganti.'; }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Sandi belum dapat diganti.'; }
	}

	async function alihkan(event: SubmitEvent) {
		event.preventDefault();
		try { await api(`/master/kelompok/alihkan/${delegationForm.kelompok_id}`, { method: 'POST', body: delegationForm }); delegationForm = { kelompok_id: '', target_kelompok_id: '', mulai: '', selesai: '', sesi: 'pagi,sore', alasan: '' }; notice = 'Kelompok berhasil dialihkan.'; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Alihan belum dapat disimpan.'; }
	}

	async function akhiri(row: any) {
		try { await api(`/master/alihan/${row.id}/akhiri`, { method: 'POST', body: {} }); await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Alihan belum dapat diakhiri.'; }
	}

	function columns() {
		if (module === 'asatidz' || module === 'staf') return [['id', 'ID'], ['nama', 'Nama'], ['akun.username', 'Username'], ['peran', 'Peran'], ['status', 'Status']];
		if (module === 'santri') return [['nis', 'NIS'], ['nama', 'Nama'], ['kelas', 'Kelas'], ['program', 'Program'], ['nama_muhaffidh', 'Muhaffidh'], ['posisi_kini_k', 'Hafalan Akhir'], ['roling_posisi', 'Rolling Terakhir'], ['kategori', 'Kategori'], ['status', 'Status']];
		if (module === 'kelompok') return [['kode', 'Kode'], ['nama', 'Kelompok'], ['jenis', 'Jenis'], ['tingkat', 'Kelas'], ['program', 'Program'], ['wilayah', 'Wilayah'], ['nama_muhaffidh', 'Muhaffidh'], ['nama_mursyid', 'Mursyid'], ['aktif', 'Status']];
		return [['id', 'ID'], ['nama_penerima', 'Penerima'], ['mulai', 'Mulai'], ['selesai', 'Selesai'], ['sesi', 'Sesi'], ['status', 'Status']];
	}

	function cell(row: any, key: string) {
		const value = key.split('.').reduce((current, part) => current?.[part], row);
		if (Array.isArray(value)) return value.map((role) => role.replaceAll('_', ' ')).join(', ');
		if (key === 'aktif') return value ? 'Aktif' : 'Nonaktif';
		if (key === 'posisi_kini_k' || key === 'roling_posisi') return formatPosisi(value);
		return value ?? '—';
	}

	function formatPosisi(value: unknown) {
		const page = Math.min(Math.max(Math.round(Number(value) || 0), 0), 600);
		if (!page) return '—';
		if (page <= 20) return `30.${String(page).padStart(2, '0')}`;
		const rest = page - 20;
		const juz = Math.min(29, Math.floor((rest - 1) / 20) + 1);
		const halaman = juz === 29 && rest > 580 ? 20 : ((rest - 1) % 20) + 1;
		return `${juz}.${String(halaman).padStart(2, '0')}`;
	}

	function rolingBulanIni(row: any) { return String(row.roling_terakhir_input_tanggal || '').startsWith(bulanIni); }
</script>

<div class="mb-5 flex flex-wrap items-end justify-between gap-4">
	<div><h2 class="text-xl font-semibold text-ink">{activeTitle}</h2><p class="mt-1 text-sm text-muted">Kelola data secara terpusat dan lihat perubahan terbaru.</p></div>
	{#if ['asatidz', 'staf', 'santri', 'kelompok'].includes(module)}
		<div class="flex flex-wrap gap-2"><button onclick={ekspor} class="rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-semibold text-ink hover:bg-sand">Ekspor CSV</button><button onclick={() => formOpen = !formOpen} class="rounded-xl bg-leaf px-4 py-2.5 text-sm font-semibold text-white hover:bg-forest">{formOpen ? 'Tutup form' : 'Tambah data'}</button></div>
	{/if}
</div>

{#if errorMessage}<div role="alert" class="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{errorMessage}<button class="float-right font-semibold" onclick={() => errorMessage = ''}>Tutup</button></div>{/if}
{#if notice}<div class="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>{/if}

{#if ['asatidz', 'staf'].includes(module)}
	<div class="mb-4 flex flex-wrap gap-2 rounded-xl border border-line bg-white p-2" role="tablist" aria-label="Data pengabdi">
		<button type="button" aria-selected={peopleGroup === 'asatidz'} onclick={() => pilihPeopleGroup('asatidz')} class={`rounded-lg px-4 py-2 text-sm font-semibold ${peopleGroup === 'asatidz' ? 'bg-leaf text-white' : 'text-ink hover:bg-cream'}`}>Asatidz</button>
		<button type="button" aria-selected={peopleGroup === 'staf'} onclick={() => pilihPeopleGroup('staf')} class={`rounded-lg px-4 py-2 text-sm font-semibold ${peopleGroup === 'staf' ? 'bg-leaf text-white' : 'text-ink hover:bg-cream'}`}>Staf BMTK</button>
	</div>
{/if}

{#if module === 'alihkan'}
	<section class="mb-5 rounded-2xl border border-line bg-white p-5">
		<h3 class="font-semibold text-ink">Buat alihan kelompok</h3>
		<form class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" onsubmit={alihkan}>
			<label class="text-sm font-medium">Kelompok asal<select bind:value={delegationForm.kelompok_id} required class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5">{#each groups as group}<option value={group.id}>{group.nama || group.kode}</option>{/each}</select></label>
			<label class="text-sm font-medium">Kelompok tujuan<select bind:value={delegationForm.target_kelompok_id} required class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih kelompok</option>{#each groups as group}<option value={group.id}>{group.nama || group.kode}</option>{/each}</select></label>
			<label class="text-sm font-medium">Mulai<input bind:value={delegationForm.mulai} type="date" required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label>
			<label class="text-sm font-medium">Selesai<input bind:value={delegationForm.selesai} type="date" required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label>
			<label class="text-sm font-medium">Sesi<select bind:value={delegationForm.sesi} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="pagi,sore">Pagi dan sore</option><option value="pagi">Pagi</option><option value="sore">Sore</option></select></label>
			<label class="text-sm font-medium sm:col-span-2 xl:col-span-3">Alasan<input bind:value={delegationForm.alasan} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label>
			<button class="justify-self-start rounded-xl bg-leaf px-4 py-2.5 text-sm font-semibold text-white">Simpan alihan</button>
		</form>
	</section>
{/if}

{#if module === 'pengaturan'}
	{#if sesiConfig}
		<section class="mb-5 rounded-2xl border border-line bg-white p-5">
			<div class="flex flex-wrap items-start justify-between gap-3"><div><h3 class="font-semibold text-ink">Sesi Tasmi'</h3><p class="mt-1 max-w-3xl text-sm text-muted">Atur katalog sesi, hari aktif, dan sesi penuh menjelang UHQ. Perubahan ini menjadi dasar kalender otomatis.</p></div><button type="button" onclick={simpanSesiTasmi} class="rounded-xl bg-leaf px-4 py-2.5 text-sm font-semibold text-white">Simpan sesi</button></div>
			<div class="mt-5 grid gap-5 xl:grid-cols-[.8fr_1.2fr]">
				<div class="rounded-xl bg-cream p-4"><h4 class="text-sm font-semibold text-ink">Katalog sesi</h4><div class="mt-3 space-y-2">{#each sesiConfig.katalog || [] as item}<div class="flex items-center gap-3 rounded-lg bg-white px-3 py-2 text-sm"><input aria-label="Nama sesi" value={item.nama || item.id} oninput={(event) => ubahNamaSesi(item.id, event.currentTarget.value)} class="min-w-0 flex-1 rounded-lg border border-line px-2 py-1.5" /><label class="flex shrink-0 items-center gap-2"><span class="text-xs text-muted">Aktif</span><input type="checkbox" checked={Boolean(item.aktif)} onchange={(event) => ubahSesiKatalog(item.id, event.currentTarget.checked)} class="accent-leaf" /></label></div>{/each}</div></div>
				<div class="rounded-xl bg-cream p-4"><h4 class="text-sm font-semibold text-ink">Aturan sesi per hari</h4><div class="mt-3 space-y-2">{#each dayNames as dayName, day}<div class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-white px-3 py-2"><strong class="w-16 text-sm">{dayName}</strong>{#each sesiConfig.katalog || [] as item}<label class="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={(sesiConfig.per_hari?.[day] || []).includes(item.id)} onchange={(event) => ubahSesiHari(day, item.id, event.currentTarget.checked)} class="accent-leaf" />{item.nama || item.id}</label>{/each}</div>{/each}</div></div>
			</div>
			<div class="mt-5 rounded-xl bg-cream p-4"><div class="flex flex-wrap items-center gap-3"><label class="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={Boolean(sesiConfig.full_sebelum_uhq?.aktif)} onchange={(event) => sesiConfig = { ...sesiConfig, full_sebelum_uhq: { ...sesiConfig.full_sebelum_uhq, aktif: event.currentTarget.checked ? 1 : 0 } }} class="accent-leaf" />Aktifkan sesi penuh menjelang UHQ</label><label class="text-sm">Jumlah hari<input type="number" min="1" bind:value={sesiConfig.full_sebelum_uhq.hari} class="ml-2 w-20 rounded-lg border border-line bg-white px-2 py-1.5" /></label></div><div class="mt-3 flex flex-wrap gap-4">{#each sesiConfig.katalog || [] as item}<label class="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={(sesiConfig.full_sebelum_uhq?.sesi || []).includes(item.id)} onchange={(event) => ubahSesiPenuh(item.id, event.currentTarget.checked)} class="accent-leaf" />{item.nama || item.id}</label>{/each}</div></div>
		</section>
	{/if}
	<div class="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,.8fr)]">
		<form onsubmit={simpanPengaturan} class="rounded-2xl border border-line bg-white p-5">
			<h3 class="font-semibold text-ink">Konfigurasi sistem</h3>
			<label class="mt-4 block text-sm font-medium">Kunci pengaturan<select bind:value={selectedSetting} onchange={() => settingText = JSON.stringify(settings[selectedSetting], null, 2)} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5">{#each Object.keys(settings).filter((key) => key !== 'sesi_tasmi') as key}<option value={key}>{key}</option>{/each}</select></label>
			<textarea bind:value={settingText} rows="16" spellcheck="false" class="mt-4 w-full rounded-xl border border-line bg-sand/50 p-4 font-mono text-xs outline-none focus:border-leaf"></textarea>
			<button class="mt-3 rounded-xl bg-leaf px-4 py-2.5 text-sm font-semibold text-white">Simpan JSON</button>
		</form>
		<section class="rounded-2xl border border-line bg-white p-5"><h3 class="font-semibold text-ink">Penanda tangan mudir</h3><div class="mt-4 space-y-3">{#each people as person}<div class="flex items-center justify-between rounded-xl bg-cream p-3"><div><p class="text-sm font-medium">{person.nama}</p><p class="text-xs text-muted">{person.peran?.join(', ')}</p></div><span class="text-xs text-muted">{person.tanda_tangan ? 'Tanda tangan tersedia' : 'Belum tersedia'}</span></div>{:else}<p class="text-sm text-muted">Belum ada pemegang peran mudir.</p>{/each}</div></section>
	</div>
{/if}

{#if module === 'akun'}
	<div class="grid gap-5 xl:grid-cols-2">
		<form onsubmit={simpanProfil} class="rounded-2xl border border-line bg-white p-5">
			<h3 class="text-lg font-semibold text-ink">Profil akun</h3><p class="mt-1 text-sm text-muted">ID, nama, dan peran mengikuti Data Induk.</p>
			<div class="mt-5 grid gap-3 sm:grid-cols-2"><label class="text-sm font-medium">Nama<input disabled value={profile.nama || ''} class="mt-1.5 w-full rounded-xl border border-line bg-sand px-3 py-2.5" /></label><label class="text-sm font-medium">Username<input disabled value={profile.akun?.username || user.username} class="mt-1.5 w-full rounded-xl border border-line bg-sand px-3 py-2.5" /></label><label class="text-sm font-medium">Email<input type="email" bind:value={profile.email} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">No. telepon<input bind:value={profile.telepon} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label></div>
			<button class="mt-4 rounded-xl bg-leaf px-4 py-2.5 text-sm font-semibold text-white">Simpan kontak</button>
		</form>
		<form onsubmit={gantiSandi} class="rounded-2xl border border-line bg-white p-5">
			<h3 class="text-lg font-semibold text-ink">Ganti sandi</h3><label class="mt-5 block text-sm font-medium">Sandi lama<input type="password" bind:value={passwordForm.current} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="mt-3 block text-sm font-medium">Sandi baru<input type="password" minlength="8" bind:value={passwordForm.next} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="mt-3 block text-sm font-medium">Ulangi sandi baru<input type="password" minlength="8" bind:value={passwordForm.repeat} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><button class="mt-4 rounded-xl bg-leaf px-4 py-2.5 text-sm font-semibold text-white">Perbarui sandi</button>
		</form>
	</div>
{/if}

{#if formOpen && ['asatidz', 'staf', 'santri', 'kelompok'].includes(module)}
	<form onsubmit={simpan} class="mb-5 rounded-2xl border border-leaf/20 bg-white p-5 shadow-sm">
		<div class="mb-4 flex items-center justify-between"><h3 class="font-semibold text-ink">{form.id || form._ada ? 'Ubah data' : 'Tambah data'} · {activeTitle}</h3><button type="button" onclick={() => formOpen = false} class="rounded-lg px-2 py-1 text-muted hover:bg-sand">✕</button></div>
		{#if module === 'asatidz' || module === 'staf'}
			<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><label class="text-sm font-medium">Nama<input bind:value={form.nama} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Email<input type="email" bind:value={form.email} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Telepon<input bind:value={form.telepon} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Status<select bind:value={form.status} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option>Aktif</option><option>Nonaktif</option></select></label></div>
			<fieldset class="mt-4"><legend class="text-sm font-medium">Peran</legend><div class="mt-2 flex flex-wrap gap-2">{#each roleOptions as role}<label class="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm"><input type="checkbox" checked={form.peran.includes(role.value)} onchange={(event) => toggleRole(role.value, event.currentTarget.checked)} class="accent-leaf" />{role.label}</label>{/each}</div></fieldset>
		{:else if module === 'santri'}
			<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><label class="text-sm font-medium">NIS<input bind:value={form.nis} disabled={form._ada} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5 disabled:bg-sand" /></label><label class="text-sm font-medium">Nama<input bind:value={form.nama} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Kelas<input bind:value={form.kelas} required placeholder="Contoh 3A atau 4 MA B" class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Asal<input bind:value={form.asal} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Program<select bind:value={form.program} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option>Biasa</option><option>Takhassus</option><option>MAK</option></select></label><label class="text-sm font-medium">Kategori<select bind:value={form.kategori} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option>Reguler</option><option>Akselerasi</option><option>Intensif</option></select></label><label class="text-sm font-medium">Status<select bind:value={form.status} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option>Aktif</option><option>Nonaktif</option><option>Lulus</option><option>Keluar</option></select></label><label class="text-sm font-medium">Kelompok<select bind:value={form.kelompok_id} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Belum ditempatkan</option>{#each groups as group}<option value={group.id}>{group.nama || group.kode}</option>{/each}</select></label><label class="text-sm font-medium">Tahun ajaran<select bind:value={form.tahun_id} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">—</option>{#each years as year}<option value={year.id}>{year.nama}</option>{/each}</select></label><label class="text-sm font-medium">Posisi hafalan<input type="number" min="0" step="0.01" bind:value={form.posisi_kini_k} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label></div>
		{:else}
<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><label class="text-sm font-medium">Nama kelompok<input bind:value={form.nama} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Kode<input bind:value={form.kode} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Tahun ajaran<select bind:value={form.tahun_id} required class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih tahun</option>{#each years as year}<option value={year.id}>{year.nama}</option>{/each}</select></label><label class="text-sm font-medium">Jenis<select bind:value={form.jenis} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="Tasmi'">Tasmi'</option><option>Khotimin</option></select></label><label class="text-sm font-medium">Kelas / tingkat<input bind:value={form.tingkat} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Program<select bind:value={form.program} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option>Biasa</option><option>Takhassus</option><option>MAK</option><option>Khotimin</option></select></label><label class="text-sm font-medium">Wilayah<select bind:value={form.wilayah} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih wilayah</option>{#each regions as region}<option value={region.nama}>{region.nama}</option>{/each}</select></label><label class="text-sm font-medium">Muhaffidh<select bind:value={form.muhaffidh_id} required class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih muhaffidh</option>{#each people.filter((person) => person.peran?.includes('muhaffidh')) as person}<option value={person.id}>{person.nama}</option>{/each}</select></label><label class="text-sm font-medium">Mursyid<select bind:value={form.mursyid_id} required class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih mursyid</option>{#each people.filter((person) => person.peran?.includes('mursyid')) as person}<option value={person.id}>{person.nama}</option>{/each}</select></label></div>
		{/if}
		<div class="mt-4 flex gap-2"><button class="rounded-xl bg-leaf px-4 py-2.5 text-sm font-semibold text-white">Simpan</button><button type="button" onclick={() => formOpen = false} class="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-ink">Batal</button></div>
	</form>
{/if}

{#if ['asatidz', 'staf', 'santri', 'kelompok'].includes(module)}
	<section class="rounded-2xl border border-line bg-white">
		<div class="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"><div><h3 class="font-semibold text-ink">Daftar {activeTitle}</h3><p class="mt-1 text-xs text-muted">{filteredRows.length} data</p></div><input bind:value={search} placeholder="Cari nama, kode, atau kelas…" class="w-full max-w-sm rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-leaf" /></div>
		<div class="overflow-x-auto"><table class="w-full min-w-[760px] text-left text-sm"><thead class="bg-cream text-xs uppercase tracking-wide text-muted"><tr>{#each columns() as column}<th class="px-4 py-3 font-semibold">{column[1]}</th>{/each}<th class="px-4 py-3 font-semibold">Aksi</th></tr></thead><tbody class="divide-y divide-line">{#each visibleRows as row}<tr class={module === 'santri' && !rolingBulanIni(row) ? 'bg-rose-50' : 'hover:bg-cream/70'}>{#each columns() as column}<td class="max-w-64 px-4 py-3 text-ink">{cell(row, column[0])}</td>{/each}<td class="px-4 py-3"><div class="flex gap-2"><button onclick={() => { edit(row); if (module === 'santri') form._ada = true; }} class="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold hover:bg-sand">Ubah</button>{#if module === 'asatidz' || module === 'staf'}<button onclick={() => ubahStatus(row)} class="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold hover:bg-sand">{row.status === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan'}</button><button onclick={() => resetSandi(row)} class="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold hover:bg-sand">Reset sandi</button>{/if}</div></td></tr>{:else}<tr><td colspan={columns().length + 1} class="px-4 py-12 text-center text-sm text-muted">{loading ? 'Memuat data…' : 'Belum ada data untuk ditampilkan.'}</td></tr>{/each}</tbody></table></div>
	</section>
	{#if ['asatidz', 'staf', 'santri', 'kelompok'].includes(module)}
		<section class="mt-5 rounded-2xl border border-line bg-white p-5"><h3 class="font-semibold text-ink">Impor CSV</h3><p class="mt-1 text-sm text-muted">Tempel isi CSV untuk memeriksa baris sebelum disimpan.</p><textarea bind:value={importText} rows="5" class="mt-3 w-full rounded-xl border border-line p-3 font-mono text-xs outline-none focus:border-leaf" placeholder="Header CSV;baris data…"></textarea><div class="mt-3 flex flex-wrap gap-2"><button onclick={pratinjauImpor} class="rounded-xl border border-line px-4 py-2 text-sm font-semibold">Pratinjau</button>{#if importPreview}<button onclick={simpanImpor} class="rounded-xl bg-leaf px-4 py-2 text-sm font-semibold text-white">Simpan baris valid</button>{/if}</div>{#if importPreview}<div class="mt-4 rounded-xl bg-cream p-4 text-sm"><p><strong>{importPreview.valid ?? 0}</strong> valid · <strong>{importPreview.galat ?? 0}</strong> galat</p><div class="mt-3 max-h-56 overflow-auto">{#each importPreview.baris || [] as item}<p class="border-b border-line py-2 text-xs">Baris {item.baris}: {item.nama || item.nis || item.kode || '—'} · {item.errors?.join(' ') || item.action || 'Siap'}</p>{/each}</div></div>{/if}</section>
	{/if}
{/if}

{#if module === 'alihkan'}
	<section class="overflow-hidden rounded-2xl border border-line bg-white"><div class="overflow-x-auto"><table class="w-full min-w-[720px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">Kelompok</th><th class="px-4 py-3">Penerima</th><th class="px-4 py-3">Periode</th><th class="px-4 py-3">Sesi</th><th class="px-4 py-3">Status</th><th class="px-4 py-3"></th></tr></thead><tbody class="divide-y divide-line">{#each rows as row}<tr><td class="px-4 py-3">{row.nama || row.nomor || row.kelompok_id}</td><td class="px-4 py-3">{row.nama_penerima}</td><td class="px-4 py-3">{row.mulai} – {row.selesai}</td><td class="px-4 py-3">{row.sesi}</td><td class="px-4 py-3">{row.status}</td><td class="px-4 py-3">{#if row.status === 'Aktif'}<button onclick={() => akhiri(row)} class="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold">Akhiri</button>{/if}</td></tr>{:else}<tr><td colspan="6" class="p-8 text-center text-muted">Belum ada alihan kelompok.</td></tr>{/each}</tbody></table></div></section>
{/if}
