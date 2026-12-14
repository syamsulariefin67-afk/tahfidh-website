<script lang="ts">
	import { onMount } from 'svelte';
	import { api, unduhCsv } from '#lib/api.js';
	import ImportData from './ImportData.svelte';
	import Button from '../ui/Button.svelte';
	import SearchField from '../ui/SearchField.svelte';
	import KonfirmasiHapus from '../ui/KonfirmasiHapus.svelte';
	import { BARIS_PER_HALAMAN, paginasiDinamis } from '#lib/actions/paginasi.js';
	let { user, initialGroup, judul = '' }: { user: any; initialGroup: string; judul?: string } = $props();
	let group = $state(initialGroup);
	let rows = $state<any[]>([]);
	
	let query = $state('');
	let status = $state('');
	let roleFilter = $state('all');
	let page = $state(1);
	let pageSize = $state(BARIS_PER_HALAMAN);
	let form = $state<any>(null);
	let credentials = $state<any[]>([]);
	let exportData = $state<any>(null);
	let importOpen = $state(false);
	let hapusOpen = $state(false);
	let error = $state('');
	let notice = $state('');
	let loading = $state(true);
	let usernameForm = $state<any>(null);
	let usernameValue = $state('');
	let usernameBusy = $state(false);
	const admin = $derived(user.peran.includes('admin') || user.peran.includes('super_admin'));
	const roles = [
		['muhaffidh', 'Muhaffidh', 'Asatidz'], ['mursyid', 'Mursyid', 'Asatidz'], ['mudir_aam', 'Mudir Aam', 'Asatidz'], ['mudir_ketahfidhan', 'Mudir Ketahfidhan', 'Asatidz'],
		['admin', 'Admin', 'Staf BMTK'], ['sekretaris', 'Sekretaris', 'Staf BMTK'], ['operator', 'Operator', 'Staf BMTK'], ['super_admin', 'Super Admin', 'Sistem']
	];
	const roleLabel = (role: string) => roles.find((item) => item[0] === role)?.[1] || role;
	const groupRows = $derived(rows.filter((row) => group === 'pengguna' || row.peran.some((role: string) => (group === 'asatidz' ? ['muhaffidh', 'mursyid', 'mudir_aam', 'mudir_ketahfidhan'] : ['admin', 'sekretaris', 'operator', 'super_admin']).includes(role))));
	const countRole = (role: string) => groupRows.filter((row) => role === 'mudir' ? row.peran.includes('mudir_aam') || row.peran.includes('mudir_ketahfidhan') : row.peran.includes(role)).length;
	const tabs = $derived(group === 'pengguna' ? [] : group === 'asatidz' ? [['all', 'Semua', groupRows.length], ['muhaffidh', 'Muhaffidh', countRole('muhaffidh')], ['mursyid', 'Mursyid', countRole('mursyid')], ['mudir', 'Mudir', countRole('mudir')]] : [['all', 'Semua', groupRows.length], ['admin', 'Admin', countRole('admin')], ['sekretaris', 'Sekretaris', countRole('sekretaris')], ['operator', 'Operator', countRole('operator')]]);
	const stats = $derived([[groupRows.length, group === 'asatidz' ? 'Total asatidz' : group === 'pengguna' ? 'Total pengguna' : 'Total staf'], [groupRows.filter((row) => row.status === 'Aktif').length, 'Aktif'], [groupRows.filter((row) => row.sandiAwal).length, 'Belum ganti sandi'], [countRole(group === 'asatidz' ? 'muhaffidh' : 'admin'), group === 'asatidz' ? 'Muhaffidh' : 'Admin'], [countRole(group === 'asatidz' ? 'mursyid' : 'operator'), group === 'asatidz' ? 'Mursyid' : 'Operator'], [groupRows.filter((row) => row.email || row.telepon).length, 'Punya kontak']]);
	const displayed = $derived.by(() => {
		let result = groupRows.filter((row) => {
			const roleMatches = roleFilter === 'all' || (roleFilter === 'mudir'
				? row.peran.includes('mudir_aam') || row.peran.includes('mudir_ketahfidhan')
				: row.peran.includes(roleFilter));
			return roleMatches && (!status || row.status === status) && JSON.stringify(row).toLowerCase().includes(query.trim().toLowerCase());
		});
		return result;
	});
	const pageRows = $derived(displayed.slice((page - 1) * pageSize, page * pageSize));
	const pageCount = $derived(Math.max(1, Math.ceil(displayed.length / pageSize)));
	function aturPageSize(n: number) {
		pageSize = n;
		const maks = Math.max(1, Math.ceil(displayed.length / n));
		if (page > maks) page = maks;
	}
	function resetHalaman() { page = 1; }

	onMount(() => { void load(); });
	async function load() { loading = true; try { rows = await api('/orang'); } catch (e) { error = e instanceof Error ? e.message : 'Data gagal dimuat.'; } finally { loading = false; } }
	function changeGroup(value: string) { group = value; roleFilter = 'all'; page = 1; }
	async function save(event: SubmitEvent) { event.preventDefault(); error = ''; const baru = Boolean(form._baru); try { const result = await api(baru ? '/orang' : `/orang/${form.id}`, { method: baru ? 'POST' : 'PUT', body: form }); form = null; await load(); if (result?.kredensial) credentials = [result.kredensial]; else notice = 'Perubahan disimpan.'; } catch (e) { error = e instanceof Error ? e.message : 'Data gagal disimpan.'; } }
	async function reset(row: any) { if (!confirm(`Reset sandi ${row.nama} ke password123?`)) return; try { credentials = [await api(`/auth/reset-sandi/${row.id}`, { method: 'POST', body: { alasan: 'Reset dari Data Induk' } })]; await load(); } catch (e) { error = e instanceof Error ? e.message : 'Reset gagal.'; } }
	function bukaUsername(row: any) { error = ''; notice = ''; usernameValue = row.akun?.username || ''; usernameForm = row; }
	async function simpanUsername(event: SubmitEvent) {
		event.preventDefault();
		if (!usernameForm || usernameBusy) return;
		usernameBusy = true;
		error = '';
		try {
			const hasil = await api(`/orang/${usernameForm.id}/username`, { method: 'PUT', body: { username: usernameValue } });
			notice = hasil.sebelumnya === hasil.username
				? `Username ${usernameForm.nama} tidak berubah (${hasil.username}).`
				: `Username ${usernameForm.nama} diubah: ${hasil.sebelumnya} → ${hasil.username}.`;
			usernameForm = null;
			await load();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Username gagal disimpan.';
		} finally {
			usernameBusy = false;
		}
	}
	async function ubahStatusForm() {
		if (!form?.id) return;
		if (form.id === user.orang_id) { error = 'Tidak dapat menonaktifkan akun sendiri.'; return; }
		const baru = form.status === 'Aktif' ? 'Nonaktif' : 'Aktif';
		if (baru === 'Nonaktif' && !confirm(`Nonaktifkan ${form.nama}? Akun tidak dapat login sampai diaktifkan kembali.`)) return;
		try {
			await api(`/orang/${form.id}`, { method: 'PUT', body: { nama: form.nama, email: form.email, telepon: form.telepon, peran: form.peran, status: baru } });
			form = null; notice = baru === 'Nonaktif' ? 'Pengguna dinonaktifkan.' : 'Pengguna diaktifkan kembali.'; await load();
		} catch (e) { error = e instanceof Error ? e.message : 'Status pengguna gagal diubah.'; }
	}
	async function hapusData(mode: 'semua' | 'tampil') {
		const daftar = displayed;
		if (mode === 'tampil' && !daftar.length) throw new Error('Tidak ada pengguna yang tampil untuk dihapus.');
		error = '';
		notice = '';
		const result = await api('/orang/hapus', {
			method: 'POST',
			body: mode === 'semua' ? { mode: 'semua' } : { mode: 'tampil', ids: daftar.map((row) => row.id) }
		});
		hapusOpen = false;
		await load();
		const lewatContoh = (result.dilewati || []).slice(0, 5).map((item: any) => `${item.nama} (${item.alasan})`).join('; ');
		const dilewati = result.dilewati?.length
			? ` ${result.dilewati.length} pengguna dilewati${lewatContoh ? `: ${lewatContoh}${result.dilewati.length > 5 ? ', …' : ''}` : ''}.`
			: '';
		if (!result.dihapus && dilewati) error = `Tidak ada pengguna yang dapat dihapus.${dilewati}`;
		else notice = `${result.dihapus} pengguna berhasil dihapus.${dilewati}`;
	}
	async function exportAccounts() { try { exportData = await api('/orang/ekspor/akun'); } catch (e) { error = e instanceof Error ? e.message : 'Ekspor gagal.'; } }
	async function copy(text: string) { try { await navigator.clipboard.writeText(text); notice = 'Disalin ke papan klip.'; } catch { error = 'Gagal menyalin. Pilih teks manual.'; } }
	function toggleRole(role: string, checked: boolean) { form.peran = checked ? [...form.peran, role] : form.peran.filter((item: string) => item !== role); }
	function signature(event: Event) { const file = (event.currentTarget as HTMLInputElement).files?.[0]; if (!file) return; const reader = new FileReader(); reader.onload = () => form.tanda_tangan = String(reader.result); reader.readAsDataURL(file); }
</script>

<div class="people-page">
	<div class="heading"><div><h2>{judul || (group === 'asatidz' ? 'Asatidz' : group === 'pengguna' ? 'Pengguna' : 'Staf BMTK')}</h2><p>Satu orang, satu NIA, satu akun. NIA berasal dari data induk dan tidak dibuat otomatis oleh sistem.</p></div><div class="actions"><Button variant="secondary" onclick={() => importOpen = true}>Impor</Button><Button variant="secondary" onclick={exportAccounts}>Ekspor</Button>{#if admin}{#if group === 'pengguna'}<button class="danger" onclick={() => { hapusOpen = true; error = ''; notice = ''; }}>Hapus data</button>{/if}<Button onclick={() => form = { id: '', _baru: true, _edit: false, nama: '', peran: [group === 'asatidz' ? 'muhaffidh' : 'operator'], status: 'Aktif', email: '', telepon: '' }}>+ {group === 'asatidz' ? 'Asatidz' : group === 'pengguna' ? 'Pengguna' : 'Staf'}</Button>{/if}</div></div>
	{#if error}<div class="message error" role="alert">{error} <button class="close-message" onclick={() => error = ''}>×</button></div>{/if}{#if notice}<div class="message info" role="status">{notice}<button class="close-message" onclick={() => notice = ''}>×</button></div>{/if}
	<div class="stats">{#each stats as [value, label]}<div class="stat"><div class="stat-label">{label}</div><div class="stat-value">{value}</div></div>{/each}</div>
	{#if group !== 'pengguna'}<div class="tabs"><button class:active={group === 'asatidz'} onclick={() => changeGroup('asatidz')}>Asatidz</button><button class:active={group === 'staf'} onclick={() => changeGroup('staf')}>Staf BMTK</button></div>{/if}
	<div class="table-card">
		<div class="filters" aria-label="Filter data pengabdi">
			{#if group !== 'pengguna'}
				<select aria-label="Filter peran" bind:value={roleFilter} onchange={resetHalaman}>
				{#each tabs as [value, label, count]}<option value={value}>{label} ({count})</option>{/each}
				</select>
			{/if}
			<select aria-label="Filter status" bind:value={status} onchange={resetHalaman}><option value="">Semua status</option><option>Aktif</option><option>Nonaktif</option></select>
			<SearchField bind:value={query} ariaLabel="Cari nama, NIA, atau username" placeholder="Cari nama, NIA, atau username…" oninput={resetHalaman} />
		</div>
		<div class="people-cards" aria-label="Daftar pengguna">
			{#each pageRows as row}
				<article class="person-card">
					<div class="person-card-head">
						<div class="person-card-title"><strong>{row.nama}</strong><span>NIA {row.id}{#if row.penanda} · {row.penanda}{/if}</span></div>
						<span class="badge" class:green={row.status === 'Aktif'} class:red={row.status === 'Nonaktif'}>{row.status}</span>
					</div>
					<div class="person-card-roles">{#each row.peran as role}<span class="badge" class:green={role === 'muhaffidh'} class:blue={role === 'mursyid'} class:yellow={['mudir_aam','mudir_ketahfidhan','admin','sekretaris'].includes(role)} class:red={role === 'super_admin'}>{roleLabel(role)}</span>{:else}<span class="badge">tanpa peran</span>{/each}</div>
					<dl class="person-card-grid">
						<div><dt>Kontak</dt><dd>{[row.email, row.telepon].filter(Boolean).join(' · ') || '—'}</dd></div>
						<div><dt>Akun</dt><dd>{row.akun?.username || '—'}</dd></div>
						<div><dt>Sandi</dt><dd>{admin ? (row.akun?.sandi_terlihat || (row.sandiAwal ? 'password123' : '—')) : (row.sandiAwal ? 'Sandi awal' : '••••••')}</dd></div>
						{#if row.tanda_tangan}<div><dt>Tanda tangan</dt><dd>tersimpan</dd></div>{/if}
					</dl>
					{#if admin}
						<div class="person-card-actions">
							<Button variant="secondary" size="sm" onclick={() => form = { ...row, peran: [...row.peran], email: row.email || '', telepon: row.telepon || '', _edit: true }}>Edit</Button>
							<Button variant="secondary" size="sm" onclick={() => bukaUsername(row)}>Username</Button>
							<Button variant="secondary" size="sm" onclick={() => reset(row)}>Reset sandi</Button>
						</div>
					{/if}
				</article>
			{:else}
				<p class="people-cards-empty">{loading ? 'Memuat data…' : query ? 'Tidak ada hasil pencarian.' : 'Belum ada data. Tambah orang atau impor dari CSV.'}</p>
			{/each}
		</div>
		<div class="table-scroll" use:paginasiDinamis={{ onSize: aturPageSize, data: displayed.length }}><table class:penuh={pageRows.length >= pageSize}><thead><tr><th>NIA</th><th>Nama</th><th>Peran</th><th>Status</th><th>Kontak</th><th>Akun</th><th>Aksi</th></tr></thead><tbody>
			{#each pageRows as row}<tr><td>{row.id}</td><td><strong>{row.nama}</strong>{#if row.penanda}<div class="muted">{row.penanda}</div>{/if}{#if row.tanda_tangan}<div class="muted">tanda tangan tersimpan</div>{/if}</td><td>{#each row.peran as role}<span class="badge" class:green={role === 'muhaffidh'} class:blue={role === 'mursyid'} class:yellow={['mudir_aam','mudir_ketahfidhan','admin','sekretaris'].includes(role)} class:red={role === 'super_admin'}>{roleLabel(role)}</span>{:else}<span class="badge">tanpa peran</span>{/each}</td><td><span class="badge" class:green={row.status === 'Aktif'} class:red={row.status === 'Nonaktif'}>{row.status}</span></td><td class="kontak-sel" title={[row.email, row.telepon].filter(Boolean).join(' · ')}>{[row.email, row.telepon].filter(Boolean).join(' · ') || '—'}</td><td><div class="akun-sel"><strong>{row.akun?.username || '—'}</strong><span>Sandi: {admin ? (row.akun?.sandi_terlihat || (row.sandiAwal ? 'password123' : '—')) : (row.sandiAwal ? 'Sandi awal' : '••••••')}</span></div></td><td>{#if admin}<div class="actions"><Button variant="secondary" size="sm" onclick={() => form = { ...row, peran: [...row.peran], email: row.email || '', telepon: row.telepon || '', _edit: true }}>Edit</Button><Button variant="secondary" size="sm" onclick={() => bukaUsername(row)}>Username</Button><Button variant="secondary" size="sm" onclick={() => reset(row)}>Reset</Button></div>{/if}</td></tr>{:else}<tr><td colspan="7" class="empty">{loading ? 'Memuat data…' : query ? 'Tidak ada hasil pencarian.' : 'Belum ada data. Tambah orang atau impor dari CSV.'}</td></tr>{/each}
		</tbody></table></div><div data-paginasi class="flex items-center justify-between border-t border-line px-3 py-2 text-xs"><span class="muted">Menampilkan {displayed.length ? (page - 1) * pageSize + 1 : 0} - {Math.min(page * pageSize, displayed.length)} dari {displayed.length}</span><div class="actions"><button class="secondary small" disabled={page <= 1} onclick={() => page--}>Sebelumnya</button><span class="pagination-active" aria-current="page">Halaman {page} / {pageCount}</span><button class="secondary small" disabled={page >= pageCount} onclick={() => page++}>Berikutnya</button></div></div>
	</div>
</div>
{#if importOpen}<ImportData jenis="orang" years={[]} onclose={() => importOpen = false} onsaved={(result) => { notice = `${result.valid} baris disimpan.`; void load(); }} />{/if}
{#if hapusOpen && group === 'pengguna'}
	<KonfirmasiHapus
		judul="Hapus data pengguna"
		entitas="pengguna"
		jumlahTampil={displayed.length}
		labelSemua="Semua pengguna yang dapat dihapus (akun sistem, akun aktif, dan pengguna yang masih terhubung kelompok/roling akan dilewati)"
		keteranganTampil="Hanya pengguna pada filter/pencarian yang tampil sekarang."
		onclose={() => hapusOpen = false}
		onkonfirmasi={hapusData}
	/>
{/if}
{#if form}
	<div class="backdrop dialog-latar" role="presentation"><div class="modal wide dialog-panel" role="dialog" aria-modal="true" aria-labelledby="person-title"><button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => form = null}>×</button><h3 id="person-title">{form._baru ? 'Tambah orang' : 'Ubah data orang'}</h3><form onsubmit={save}>
		<div class="form-grid"><label>NIA<input bind:value={form.id} disabled={form._edit} required placeholder="NIA dari data induk" /><small>NIA wajib diisi; tidak dibuat otomatis oleh sistem.</small></label><label>Status<select bind:value={form.status}><option>Aktif</option><option>Nonaktif</option></select></label><label>Nama lengkap<input bind:value={form.nama} required placeholder="Ust. Fulan bin fulan" /><small>Boleh kembar — NIA yang membedakan. Tulis dengan gelar.</small></label><label>Email · opsional<input type="email" bind:value={form.email} placeholder="nama@email.com" /></label><label>No. HP · opsional<input bind:value={form.telepon} placeholder="08xx xxxx xxxx" /></label></div>
		<div class="role-fields"><div class="field-label">Peran</div>{#each ['Asatidz', 'Staf BMTK', 'Sistem'] as roleGroup}<div class="role-group"><strong class="muted">{roleGroup}</strong><div class="actions">{#each roles.filter((role) => role[2] === roleGroup) as [code, label]}<label class="chip" class:selected={form.peran.includes(code)}><input type="checkbox" checked={form.peran.includes(code)} onchange={(event) => toggleRole(code, event.currentTarget.checked)} /> {label}</label>{/each}</div></div>{/each}<p class="muted">Muhaffidh tidak boleh merangkap Mursyid/Mudir. Super Admin tidak digabung. Admin dan tiap Mudir hanya satu orang.</p></div>
		{#if form.peran.some((role: string) => role.startsWith('mudir'))}<label class="field-label">Tanda tangan<input type="file" accept="image/*" onchange={signature} /><small>Hanya muncul untuk pemegang peran mudir.</small></label>{#if form.tanda_tangan}<img src={form.tanda_tangan} alt="Tanda tangan" class="signature" />{/if}{/if}
		{#if error}<p class="message error" role="alert">{error}</p>{/if}<div class="modal-actions">{#if form._edit}<button type="button" class="danger status-form" onclick={ubahStatusForm}>{form.status === 'Aktif' ? 'Nonaktifkan pengguna' : 'Aktifkan pengguna'}</button>{/if}<Button type="submit">Simpan</Button></div>
	</form></div></div>
{/if}
{#if usernameForm}
	<div class="backdrop dialog-latar" role="presentation"><div class="modal dialog-panel" role="dialog" aria-modal="true" aria-labelledby="username-title"><button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => usernameForm = null}>×</button><h3 id="username-title">Ubah username · {usernameForm.nama}</h3><form onsubmit={simpanUsername}>
		<div class="form-grid"><label>Username<input value={usernameValue} required minlength="3" maxlength="64" pattern="[a-z0-9][a-z0-9._-]{2,63}" placeholder="contoh: fulan" oninput={(event) => { usernameValue = event.currentTarget.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''); }} /><small>3–64 karakter: huruf kecil, angka, titik, garis bawah, atau tanda hubung. Dipakai untuk login.</small></label></div>
		<p class="muted">Username saat ini: <strong>{usernameForm.akun?.username || '—'}</strong>. Nama tampilan, peran, dan sandi tidak berubah. Perubahan dicatat di Log Perubahan.</p>
		{#if error}<p class="message error" role="alert">{error}</p>{/if}
		<div class="modal-actions"><Button variant="secondary" type="button" onclick={() => usernameForm = null}>Batal</Button><Button type="submit" disabled={usernameBusy}>{usernameBusy ? 'Menyimpan…' : 'Simpan'}</Button></div>
	</form></div></div>
{/if}
{#if credentials.length}<div class="backdrop top dialog-latar" role="presentation"><div class="modal dialog-panel" role="dialog" aria-modal="true" aria-labelledby="credentials-title"><button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => credentials = []}>×</button><h3 id="credentials-title">Akun dibuat / sandi direset</h3>{#each credentials as account}<div class="credential"><strong class="muted">{account.nama}</strong>{#each [['Username', account.username], ['Sandi awal', account.sandi]] as [label, value]}<div class="credential-row"><span class="muted">{label}: <strong>{value}</strong></span><Button variant="secondary" size="sm" onclick={() => copy(value)}>Salin</Button></div>{/each}</div>{/each}<p class="muted">Sandi awal berlaku untuk semua dan wajib diganti saat pertama masuk.</p></div></div>{/if}
{#if exportData}<div class="backdrop dialog-latar" role="presentation"><div class="modal wide dialog-panel" role="dialog" aria-modal="true" aria-labelledby="export-title"><button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => exportData = null}>×</button><h3 id="export-title">Ekspor Akun</h3><pre>{exportData.csv.split(/\r?\n/).slice(0, 8).join('\n')}{exportData.csv.split(/\r?\n/).length > 8 ? '\n…' : ''}</pre><div class="modal-actions"><Button variant="secondary" onclick={() => copy(exportData.csv)}>Salin CSV</Button><Button onclick={() => unduhCsv(exportData.nama, exportData.csv)}>Unduh .csv</Button></div></div></div>{/if}

<style>
	.people-page { color:var(--color-ink); font-size:13.5px; }.heading { display:flex; justify-content:space-between; align-items:flex-end; flex-wrap:wrap; gap:12px; margin-bottom:8px; }.heading h2 { font-size:18px; font-weight: 600; color:#ffffff; }.heading p { margin-top:2px; color:#ffffff; font-size:11.5px; }.actions { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-left:auto; }
	button { display:inline-flex; align-items:center; gap:5px; padding:7px 12px; border:1px solid transparent; border-radius:7px; background:#009933; color:#fff; font-size:12.5px; font-weight: 600; cursor:pointer; }button:hover { filter:brightness(1.05); }button.secondary { background:var(--color-paper); color:var(--color-ink); border-color:#d6e3db; }button.danger { background:#b4233b; }button.small { padding:5px 8px; font-size:11.5px; }
	.stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:8px; margin-bottom:10px; }.stat { padding:9px 11px; border:1px solid #e4ebe7; border-radius:8px; background:var(--color-paper); }.stat-label { color:#7b8a81; font-size:9px; font-weight: 600; text-transform:uppercase; letter-spacing:.06em; }.stat-value { margin-top:2px; color:#009933; font-size:19px; font-weight: 600; }
	.tabs { display:flex; gap:16px; border-bottom:1px solid #e4ebe7; margin-bottom:8px; }.tabs button { padding:8px 2px; border:0; border-bottom:2px solid transparent; border-radius:0; background:transparent; color:#7b8a81; font-size:12px; }.tabs button.active { color:#009933; border-bottom-color:#009933; }.muted { color:#7b8a81; font-size:12px; }.amber { color:#a9651f; }
	.table-card { border:1px solid #e4ebe7; border-radius:10px; background:var(--color-paper); overflow:hidden; }.filters { display:flex; gap:8px; padding:8px 10px; border-bottom:1px solid #e4ebe7; }.filters label,.form-grid label,.field-label { display:block; color:#7b8a81; font-size:11px; font-weight: 600; }.filters label:first-child { flex:1; }.filters input,.filters select,.form-grid input,.form-grid select { display:block; width:100%; height:34px; margin-top:3px; padding:0 10px; border:1px solid #d6e3db; border-radius:7px; background:var(--color-paper); color:var(--color-ink); font-size:12px; }.filters select { min-width:140px; }.table-scroll { overflow:auto; }table { width:100%; border-collapse:collapse; text-align:left; font-size:11.5px; }th,td { padding:6px 10px; border-bottom:1px solid #e4ebe7; }th { color:#7b8a81; font-size:9.5px; font-weight: 600; text-transform:uppercase; }th button { padding:0; background:transparent; color:inherit; font-size:inherit; text-transform:inherit; }.empty { padding:32px 12px; color:#7b8a81; text-align:center; }.badge { display:inline-block; margin:1px 2px 1px 0; padding:1px 6px; border-radius:4px; background:#f1f5f3; font-size:10px; }.badge.green { background:#e5f5e9; color:#007a29; }.badge.blue { background:#e8f1f8; color:#256387; }.badge.yellow { background:#f9efd9; color:#94621a; }.badge.red { background:#fae8eb; color:#b4233b; }
	.backdrop { position:fixed; inset:0; z-index:100; display:grid; place-items:center; padding:16px; background:rgba(0,0,0,.45); }.backdrop.top { z-index:110; }.modal { width:100%; max-width:520px; max-height:90vh; overflow:auto; padding:20px; border:1px solid #e4ebe7; border-radius:10px; background:var(--color-paper); box-shadow:0 16px 48px rgba(0,0,0,.22); }.modal.wide { max-width:880px; }.modal h3 { margin:0 0 14px; font-size:17px; font-weight: 600; }.form-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:12px; }.form-grid small,.field-label small { display:block; margin-top:4px; font-size:12px; font-weight:400; }.role-fields { margin-top:14px; }.role-group { margin-bottom:8px; }.role-group strong { display:block; font-weight:700; }.chip { padding:2px 7px; border:1px solid #e4ebe7; border-radius:4px; background:#f5f9f6; font-size:10.5px; cursor:pointer; }.chip.selected { border-color:#009933; }.signature { max-height:48px; margin-top:6px; }.modal-actions { display:flex; justify-content:flex-end; gap:14px; margin-top:18px; }.credential { margin-bottom:12px; }.credential-row { display:flex; justify-content:space-between; align-items:center; margin-top:4px; padding:8px 10px; border-radius:8px; background:#f5f9f6; }pre { max-height:280px; overflow:auto; white-space:pre-wrap; padding:10px; border:1px solid #d6e3db; border-radius:7px; font-size:11px; }.message { margin-bottom:12px; padding:9px 12px; border-radius:6px; font-size:12.5px; }.message.error { background:#fae8eb; color:#b4233b; }.message.info { background:#e5f5e9; color:#007a29; }.close-message { float:right; padding:0; background:transparent; color:inherit; }
	.people-page { height:auto; min-height:0; display:flex; flex-direction:column; }
	.heading { align-items:flex-start; }
	.tabs { gap:4px; margin-bottom:8px; }
	.tabs button { padding:6px 12px; }
	.table-card { flex:0 0 auto; min-height:0; display:flex; flex-direction:column; }
	.filters { margin:8px 12px 0; padding:8px 10px; border:1px solid #e4ebe7; border-radius:7px; }
	.filters label { flex:1; min-width:0; }
	.table-scroll { flex:0 0 auto; min-height:0; }
	.table-scroll > table.penuh { min-height:0; }
	.table-scroll tbody tr { height:36.8px; }
	.table-scroll th, .table-scroll td { text-align:center; padding:8px 10px; }
	.table-scroll td { vertical-align:top; }
	.table-scroll th { vertical-align:middle; }
	.table-scroll td:last-child button { padding:2px 7px; font-size:10.5px; line-height:1.2; }
	.table-scroll th:nth-child(2), .table-scroll td:nth-child(2) { text-align:left; }
	.table-scroll td:last-child .actions { justify-content:center; }
	.akun-sel { display:flex; align-items:center; justify-content:center; gap:4px; white-space:nowrap; }
	.akun-sel strong { font-weight: 600; }
	.akun-sel span { color:#7b8a81; font-size:10.5px; }
	.kontak-sel { max-width:210px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
	.status-form { margin-right:auto; }
	.table-scroll thead th { position:sticky; top:0; z-index:1; background:#f1f5f3; }
	thead { background:#f1f5f3; }
	@media(max-width:767px) { .people-page { min-height:0; overflow:auto; }.table-card { min-height:220px; }.stats { grid-template-columns:repeat(2,1fr); gap:8px; }.stat { padding:10px 11px; }.stat-value { font-size:19px; }.filters { flex-wrap:wrap; }.filters label { min-width:160px; } }
	.people-cards { display:none; }
	.person-card { display:flex; flex-direction:column; gap:10px; min-width:0; padding:14px; border:1px solid #e4ebe7; background:var(--color-paper); }
	.person-card-head { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; }
	.person-card-title { min-width:0; }
	.person-card-title strong { display:block; color:var(--color-ink); font-size:14px; font-weight: 600; line-height:1.3; overflow-wrap:anywhere; }
	.person-card-title span { display:block; margin-top:2px; color:#7b8a81; font-size:11.5px; line-height:1.4; overflow-wrap:anywhere; }
	.person-card-roles { display:flex; flex-wrap:wrap; gap:3px; }
	.person-card-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px 12px; margin:0; }
	.person-card-grid div { min-width:0; }
	.person-card-grid dt { color:#7b8a81; font-size:9.5px; font-weight:700; letter-spacing:.05em; text-transform:uppercase; }
	.person-card-grid dd { margin:2px 0 0; color:var(--color-ink); font-size:12.5px; line-height:1.35; overflow-wrap:anywhere; }
	.person-card-actions { display:flex; flex-wrap:wrap; gap:8px; padding-top:2px; }
	.person-card-actions :global(button) { min-height:38px; }
	.people-cards-empty { grid-column:1/-1; padding:28px 12px; color:#7b8a81; text-align:center; font-size:13px; }
	@media(max-width:1023px) {
		.people-cards { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; padding:0 0 4px; }
	}
	@media(max-width:767px) {
		.people-cards { grid-template-columns:1fr; }
		.person-card-actions :global(button),
		.person-card-actions :global(.ui-button) { flex:1 1 calc(50% - 4px); justify-content:center; }
	}
</style>
