<script lang="ts">
	import { onMount } from 'svelte';
	import { api, unduhCsv } from '#lib/api.js';
	import { toast } from '#lib/toast.js';
	import { paginasiDinamis } from '#lib/actions/paginasi.js';
	import Button from '../ui/Button.svelte';
	let { jenis, years, onclose, onsaved }: { jenis: string; years: any[]; onclose: () => void; onsaved: (result: any) => void } = $props();
	let csv = $state('');
	let tahun = $state(years.find((item) => item.status === 'Aktif')?.id || '');
	let preview = $state<any>(null);
	let previewPage = $state(1);
	let previewKey = $state('');
	let langkah = $state(1);
	let namaBerkas = $state('');
	let busy = $state(false);
	let error = $state('');
	$effect(() => { if (error) { const pesan = error; error = ''; toast.error(pesan); } });
	const orang = jenis === 'orang';
	const santri = jenis === 'baru' || jenis === 'naik' || jenis === 'santri';
	const otomatis = jenis === 'santri';
	const modeImpor = otomatis ? 'auto' : jenis;
	const title = orang ? 'Impor orang (CSV)' : otomatis ? 'Impor Data Lokal Santri' : jenis === 'baru' ? 'Impor Santri Baru' : jenis === 'naik' ? 'Impor Kenaikan' : jenis === 'kelompok' ? 'Impor Kelompok' : 'Impor Penempatan';
	const templateBawaan = orang ? 'NIA;Nama;Peran;Status;Email;Telepon\n3202400001;Ust. Fulan bin fulan;Muhaffidh;Aktif;fulan@contoh.com;081234567890\n3202400002;Ust. Fulanah binti fulan;Mursyid,Mudir Ketahfidhan;Aktif;;' : otomatis ? 'NIS;Nama;Kelas;Asal;Program;Kategori;Status;Kelompok\n' : jenis === 'baru' ? 'NIS;Nama;Kelas;Program;Kategori;Asal\n32024005500;Fulan bin Fulan;1A;Biasa;Reguler;Sumenep' : jenis === 'naik' ? 'NIS;Kelas;Status;Program;Kategori\n32024005481;4A;Aktif;;\n32024005482;Kelas Bebas;Aktif;Takhassus;' : jenis === 'kelompok' ? "Jenis;Kelas;Program;Muhaffidh;Mursyid;Wilayah\nTasmi';3;Takhassus;Ust. Fulan bin fulan;Ust. Fulan bin fulan;Majlis\nKhotimin;Lintas;Khotimin;Ust. Fulan bin fulan;Ust. Fulan bin fulan;Aula Mini" : 'NIS;Muhaffidh;Mursyid\n32024005481;Ust. Fulan bin Fulan;Ust. Fulan bin Fulan\n32024005482;Ust. Fulan bin Fulan;';
	const endpoint = orang ? '/orang/import' : santri ? '/santri/import' : `/master/${jenis}/import`;
	const info = orang ? 'Wajib ada NIA. NIA berasal dari data induk dan tidak dibuat sistem. NIA yang sudah ada akan memperbarui data; NIA baru akan membuat akun dengan sandi awal password123.' : otomatis ? 'Hanya mengisi data lokal untuk santri yang sudah ada hasil sinkronisasi Data Induk: Program, Kategori, Status, dan Kelompok. NIS baru tidak dibuat di sini dan data Data Induk (Nama, Kelas, Asal) tidak diubah. Kolom yang dikosongkan berarti data lama dipertahankan.' : jenis === 'baru' ? 'Untuk NIS yang belum pernah ada. NIS yang sudah terdaftar ditolak; status otomatis Aktif. Kelas dan program wajib diisi.' : jenis === 'naik' ? 'Untuk NIS yang sudah ada. Kelas/Program/Kategori boleh kosong untuk memakai data lama; NIS asing ditolak.' : jenis === 'kelompok' ? 'Kolom: Jenis;Kelas;Program;Muhaffidh;Mursyid;Wilayah. Muhaffidh/Mursyid dicocokkan berdasarkan nama.' : 'Kolom: NIS;Muhaffidh;Mursyid. Muhaffidh dicocokkan ke kelompok yang diasuhnya.';
	let template = $state(templateBawaan);
	let templateJumlah = $state(0);
	let templateBusy = $state(false);
	const namaContoh = orang ? 'contoh-impor-orang.csv' : jenis === 'kelompok' ? 'contoh-impor-kelompok.csv' : jenis === 'penempatan' ? 'contoh-impor-penempatan.csv' : jenis === 'naik' ? 'contoh-impor-kenaikan.csv' : otomatis ? 'data-lokal-santri.csv' : 'contoh-impor-data-lokal-santri.csv';
	const namaGalat = `galat-impor-${orang ? 'orang' : otomatis ? 'santri' : jenis}.csv`;
	const columns = orang ? [['baris', 'Baris'], ['id', 'NIA'], ['nama', 'Nama'], ['peran', 'Peran'], ['status', 'Status']] : otomatis ? [['baris', 'Baris'], ['nis', 'NIS'], ['program', 'Program'], ['kategori', 'Kategori'], ['status', 'Status'], ['kelompok_nama', 'Kelompok']] : santri ? [['baris', 'Baris'], ['nis', 'NIS'], ['nama', 'Nama'], ['kelas', 'Kelas']] : jenis === 'kelompok' ? [['baris', 'Baris'], ['jenis', 'Jenis'], ['kelas', 'Kelas'], ['program', 'Program'], ['muhaffidh', 'Muhaffidh'], ['mursyid', 'Mursyid'], ['wilayah', 'Wilayah']] : [['baris', 'Baris'], ['nis', 'NIS'], ['muhaffidh', 'Muhaffidh'], ['mursyid', 'Mursyid']];
	const PREVIEW_PER_HALAMAN = 6;
	const previewRows = $derived((preview?.baris || []).slice((previewPage - 1) * PREVIEW_PER_HALAMAN, previewPage * PREVIEW_PER_HALAMAN));
	const previewPageCount = $derived(Math.max(1, Math.ceil((preview?.baris?.length || 0) / PREVIEW_PER_HALAMAN)));
	const tampilPreview = $derived(langkah === 2 && Boolean(preview));

	async function siapkanTemplate() {
		if (!otomatis || templateBusy) return;
		templateBusy = true;
		try {
			const hasil: any = await api('/santri/import/template-lokal');
			if (typeof hasil?.csv === 'string' && hasil.csv.trim()) template = hasil.csv;
			templateJumlah = Number(hasil?.jumlah) || 0;
		} catch (e) {
			error = e instanceof Error ? e.message : 'CSV data santri belum dapat disiapkan.';
		} finally {
			templateBusy = false;
		}
	}

	onMount(() => { if (otomatis) void siapkanTemplate(); });

	function unduhTemplate() {
		if (otomatis && templateBusy) return;
		unduhCsv(namaContoh, '\uFEFF' + template);
	}

	async function fileChange(event: Event) {
		const file = (event.currentTarget as HTMLInputElement).files?.[0];
		error = '';
		if (!file) {
			csv = ''; namaBerkas = ''; preview = null; previewPage = 1; langkah = 1;
			return;
		}
		preview = null; previewPage = 1; langkah = 1;
		try {
			if (/\.(xlsx|xls)$/i.test(file.name)) {
				const XLSX = await import('xlsx');
				const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
				const sheet = workbook.Sheets[workbook.SheetNames[0]];
			csv = XLSX.utils.sheet_to_csv(sheet, { FS: ';', blankrows: false });
			} else {
				csv = await file.text();
			}
			namaBerkas = file.name;
		} catch (e) { csv = ''; namaBerkas = ''; error = e instanceof Error ? e.message : 'Berkas Excel belum dapat dibaca.'; }
	}
	async function periksa() {
		error = ''; busy = true; previewPage = 1;
		try { preview = await api(endpoint, { method: 'POST', body: { csv, simpan: false, mode: modeImpor, tahun_id: tahun } }); previewKey = JSON.stringify([csv, tahun]); langkah = 2; }
		catch (e) { error = e instanceof Error ? e.message : 'CSV belum dapat diperiksa.'; }
		finally { busy = false; }
	}
	async function simpan() {
		if (busy || !preview?.valid) return;
		if (previewKey !== JSON.stringify([csv, tahun])) { preview = null; error = 'Periksa kembali CSV sebelum menyimpan.'; langkah = 1; return; }
		error = ''; busy = true;
		try {
			const result = await api(endpoint, { method: 'POST', body: { csv, simpan: true, mode: modeImpor, tahun_id: tahun } });
			preview = result; previewPage = 1; previewKey = ''; onsaved(result); langkah = 3;
		} catch (e) { error = e instanceof Error ? e.message : 'Impor belum dapat disimpan.'; }
		finally { busy = false; }
	}
</script>

<div class="backdrop dialog-latar" role="presentation">
	<div class="modal dialog-panel" class:wide={tampilPreview} role="dialog" aria-modal="true" aria-labelledby="import-title">
		<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={onclose}>×</button>
		<div class="dialog-head">
			<h3 id="import-title">{title}</h3>
			<p>{otomatis ? 'Unggah Excel/CSV untuk melengkapi data lokal santri yang sudah tersinkron dari Data Induk.' : santri ? 'Unggah Excel/CSV, periksa pratinjau, lalu simpan.' : 'Unggah CSV, periksa pratinjau, lalu simpan.'}</p>
		</div>
		<div class="steps">{#each ['Template & unggah', 'Pratinjau', 'Selesai'] as label, index}<span class:active={langkah === index + 1}>{index + 1}. {label}</span>{/each}</div>
		{#if langkah === 1}
			<p class="info">{info}</p>
			{#if santri}<p class="muted">Tahun ajaran otomatis mengikuti tahun aktif di menu Pengaturan › Periode & Kalender.</p>{/if}
			{#if otomatis}<p class="muted">Membaca sheet pertama dari berkas .xlsx/.xls. CSV juga diterima.</p>{/if}
			<div class="format-box">
				<div class="format-head">
					<div>
						{#if otomatis}
							<strong>CSV data santri Data Induk</strong>
							<span>{templateBusy ? 'Menyiapkan data santri…' : templateJumlah ? `Berisi ${templateJumlah} santri. Isi kolom Program, Kategori, Status, dan Kelompok langsung di Excel, lalu unggah kembali.` : 'Isi kolom Program, Kategori, Status, dan Kelompok langsung di Excel, lalu unggah kembali.'}</span>
						{:else}
							<strong>Contoh format impor</strong><span>Unduh contoh, isi sesuai kolom, lalu unggah kembali.</span>
						{/if}
					</div>
					<div class="actions">
						<Button type="button" variant="secondary" size="sm" onclick={unduhTemplate} disabled={otomatis && templateBusy}>{otomatis ? (templateBusy ? 'Menyiapkan…' : '⇩ Unduh CSV Data Santri') : '⇩ Unduh contoh CSV'}</Button>
					</div>
				</div>
				{#if otomatis}<p class="hint"><strong>Kolom:</strong> NIS, Nama, Kelas, Asal, Program, Kategori, Status, Kelompok. NIS/Nama/Kelas/Asal hanya untuk identitas dan tidak diubah saat impor. <strong>Isi kolom lokal yang perlu ditambahkan/diubah;</strong> kolom kosong mempertahankan data lama.</p>{/if}
			</div>
			<label class="upload" class:terpilih={Boolean(namaBerkas)} title={namaBerkas || undefined}>
				<span class="upload-icon">{namaBerkas ? '✓' : '⇪'}</span>
				<span class="upload-text">
					{#if namaBerkas}
						<strong>{namaBerkas}</strong>
						<small>Berkas dipilih — klik untuk mengganti</small>
					{:else}
						<strong>Pilih berkas {santri ? 'Excel/CSV' : 'CSV'}</strong>
						<small>{santri ? '.xlsx, .xls, atau .csv' : '.csv'}</small>
					{/if}
				</span>
				<input type="file" accept={santri ? '.xlsx,.xls,.csv,text/csv' : '.csv,text/csv'} aria-label="Pilih berkas Excel atau CSV" onchange={fileChange} />
			</label>
		{/if}
		{#if langkah === 2 && preview}
			<div class="stats">{#each (otomatis ? [['Baris diperbarui', preview.valid], ['Dilewati (tidak berubah)', preview.dilewati || 0], ['Belum dapat kelompok', preview.belumKelompok || 0], ['Bergalat', preview.galat]] : [[orang || santri ? 'Baris sah' : 'Valid', preview.valid], [orang ? 'Orang baru' : 'Baru', preview.baru || 0], ['Diperbarui', preview.diperbarui || 0], [orang || santri ? 'Bergalat' : 'Galat', preview.galat]]) as [label, value]}<div><span>{label}</span><strong>{value}</strong></div>{/each}</div>
			{#if preview.galat > 0 && preview.errorCsv}<p class="error-note">⚠ {preview.galat} baris bermasalah. Gunakan tombol <strong>Unduh galat CSV</strong> untuk melihat data dan penyebabnya.</p>{/if}
			<div class="table-wrap" use:paginasiDinamis={{ data: preview?.baris?.length || 0 }}><table><thead><tr>{#each columns as [, label]}<th>{label}</th>{/each}<th>Hasil</th></tr></thead><tbody>{#each previewRows as row}<tr>{#each columns as [key]}<td class:warning={key === 'kelompok_nama' && row.belum_kelompok}>{Array.isArray(row[key]) ? row[key].join(', ') : row[key] || (key === 'kelompok_nama' ? 'Belum dapat kelompok' : '—')}</td>{/each}<td class:invalid={row.errors?.length}>{row.errors?.length ? row.errors.join(' ') : row.action === 'skip' ? 'Tidak berubah' : row.action === 'new' ? 'Baru' : row.action === 'upd' ? 'Diperbarui' : row.action || 'Baru'}</td></tr>{/each}</tbody></table></div>
			{#if (preview.baris?.length || 0) > PREVIEW_PER_HALAMAN}
				<div data-paginasi class="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2">
					<span>Menampilkan {(previewPage - 1) * PREVIEW_PER_HALAMAN + 1}–{Math.min(previewPage * PREVIEW_PER_HALAMAN, preview.baris.length)} dari {preview.baris.length} baris</span>
					<div class="flex items-center gap-2">
						<button type="button" disabled={previewPage <= 1} onclick={() => previewPage--}>Sebelumnya</button>
						<span class="pagination-active" aria-current="page">Halaman {previewPage} / {previewPageCount}</span>
						<button type="button" disabled={previewPage >= previewPageCount} onclick={() => previewPage++}>Berikutnya</button>
					</div>
				</div>
			{/if}
		{/if}
		{#if langkah === 3}
			<div class="empty">
				<h3>{preview?.valid || 0} baris disimpan</h3>
				{#if orang}
					{#if preview?.kredensial?.length}<p>{preview.kredensial.length} akun baru dibuat dengan sandi awal password123.</p>{:else}<p>Data orang berhasil diperbarui.</p>{/if}
				{:else if otomatis}
					<p>{preview?.diperbarui || 0} data lokal santri diperbarui{preview?.dilewati ? `, ${preview.dilewati} baris tidak berubah` : ''}{preview?.belumKelompok ? `, ${preview.belumKelompok} belum dapat kelompok` : ''}.</p>
				{:else}
					<p>Data berhasil disimpan.</p>
				{/if}
			</div>
		{/if}
		<div class="footer">
			{#if langkah === 2}<Button type="button" variant="secondary" onclick={() => langkah = 1}>‹ Kembali</Button>{/if}
			{#if langkah === 1}<Button type="button" onclick={periksa} disabled={busy || !csv.trim()}>Periksa</Button>
			{:else if langkah === 2}<Button type="button" onclick={simpan} disabled={!preview?.valid || busy || !previewKey}>{busy ? 'Menyimpan…' : `Simpan ${preview?.valid || 0} baris`}</Button>
			{:else}<Button type="button" onclick={onclose}>Selesai</Button>{/if}
			{#if langkah > 1 && preview?.galat > 0 && preview?.errorCsv}<Button type="button" variant="secondary" onclick={() => unduhCsv(namaGalat, preview.errorCsv)}>⇩ Unduh galat CSV</Button>{/if}
		</div>
	</div>
</div>

<style>
	.backdrop { position:fixed; inset:0; z-index:100; display:grid; place-items:center; padding:calc(var(--ds-topbar-height, 64px) + 16px) 16px 16px; background:rgba(0,0,0,.45); }
	.modal { width:100%; max-width:560px; max-height:calc(100dvh - var(--ds-topbar-height, 64px) - 32px); overflow:auto; padding:24px; border:1px solid #e4ebe7; border-radius:16px; background:var(--color-paper); color:var(--color-ink); box-shadow:0 16px 48px rgba(0,0,0,.22); font-size:13.5px; transition:max-width .22s ease; }
	.modal.wide { max-width:920px; }
	.dialog-head { margin-bottom:16px; padding-right:42px; }
	h3 { margin:0; font-size:17px; font-weight: 600; letter-spacing:-.01em; }
	.dialog-head p { margin-top:3px; color:#7b8a81; font-size:12px; }
	.info,.error { margin-bottom:12px; padding:10px 13px; border-radius:9px; font-size:12.5px; line-height:1.55; }.info { background:#e5f5e9; color:#007a29; }.error { background:#f8e9ec; color:#b4233b; }
	.error-note { margin:0 0 12px; padding:9px 12px; border-radius:9px; background:#fdf3e2; color:#8a5a1b; font-size:12px; line-height:1.55; }.error-note strong { color:#6d4714; }
	.steps { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:12px; }.steps span { padding:4px 9px; border-radius:999px; background:#f5f9f6; color:#7b8a81; font-size:11px; font-weight: 600; }.steps .active { background:#d9f2e4; color:#1f6d4e; }
	.format-box { margin:12px 0; padding:12px; border:1px solid #e4ebe7; border-radius:12px; background:#f7faf8; }
	.format-head { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; }
	.format-head strong { display:block; color:var(--color-ink); font-size:12.5px; }
	.format-head span { display:block; margin-top:2px; color:#7b8a81; font-size:11px; }
	.format-head .actions { margin:0; }
	.actions { display:flex; flex-wrap:wrap; gap:6px; }
	.hint { margin:8px 0 0; color:#7b8a81; font-size:11.5px; line-height:1.55; }
	.hint strong { color:var(--color-ink); }
	.upload { display:flex; align-items:center; gap:12px; margin-top:12px; padding:13px 14px; border:1.5px dashed #cfe0d6; border-radius:12px; background:#f8fbf9; cursor:pointer; transition:border-color .16s,background .16s,transform .16s; }
	.upload:hover { border-color:#009933; background:#eff9f1; transform:translateY(-1px); }
	.upload.terpilih { border-style:solid; border-color:#009933; background:#eff9f1; }
	.upload.terpilih .upload-icon { background:#009933; color:#fff; }
	.upload-text { min-width:0; }
	.upload-icon { display:grid; place-items:center; width:34px; height:34px; flex-shrink:0; border-radius:10px; background:#e5f5e9; color:#009933; font-size:17px; }
	.upload strong,.upload small { display:block; }.upload strong { font-size:12.5px; overflow-wrap:anywhere; }.upload small { margin-top:1px; color:#7b8a81; font-size:11px; }
	.upload input { position:absolute; width:1px; height:1px; overflow:hidden; opacity:0; }
	button { padding:8px 13px; border:1px solid transparent; border-radius:9px; background:#009933; color:white; font-size:12px; font-weight: 600; cursor:pointer; transition:transform .16s,box-shadow .16s,background .16s,border-color .16s; }
	button:hover:not(:disabled) { transform:translateY(-1px); box-shadow:0 6px 16px rgb(23 40 30/.13); }
	button:active:not(:disabled) { transform:translateY(0) scale(.98); }
	button:disabled { opacity:.5; cursor:not-allowed; box-shadow:none; }
	.footer { display:flex; justify-content:flex-end; gap:6px; flex-wrap:wrap; margin:18px 0 0; padding-top:14px; border-top:1px solid #e4ebe7; }
	.stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:12px; margin:14px 0; }.stats div { padding:16px; border:1px solid #e4ebe7; border-radius:0; background:#fbfdfb; }.stats span { display:block; color:#7b8a81; font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.05em; }.stats strong { color:#009933; font-size:19px; font-weight: 600; }
	.table-wrap { overflow-x:auto; border:1px solid #e4ebe7; border-radius:10px; }table { width:100%; border-collapse:collapse; text-align:left; font-size:12px; }th,td { padding:6px 9px; border-bottom:1px solid #e4ebe7; }th { position:sticky; top:0; z-index:1; background:#f3f7f5; color:#7b8a81; font-size:10px; text-transform:uppercase; }.invalid { color:#b4233b; }.warning { color:#a9651f; font-weight:600; }.muted { margin-top:10px; color:#7b8a81; font-size:12px; }.empty { padding:32px 12px; color:#7b8a81; text-align:center; }
	@media (max-width:767px) {
		.backdrop { padding:calc(var(--ds-topbar-height-mobile, 58px) + 12px) 12px 12px; }
		.modal { max-height:calc(100dvh - var(--ds-topbar-height-mobile, 58px) - 24px); padding:18px; }
	}
</style>
