<script lang="ts">
	import { api, unduhCsv } from '#lib/api.js';
	import { BARIS_PER_HALAMAN, paginasiDinamis } from '#lib/actions/paginasi.js';
	import Button from '../ui/Button.svelte';
	let { jenis, years, onclose, onsaved }: { jenis: string; years: any[]; onclose: () => void; onsaved: (result: any) => void } = $props();
	let csv = $state('');
	let tahun = $state(years.find((item) => item.status === 'Aktif')?.id || '');
	let preview = $state<any>(null);
	let previewPage = $state(1);
	let previewKey = $state('');
	let langkah = $state(1);
	let busy = $state(false);
	let error = $state('');
	const orang = jenis === 'orang';
	const santri = jenis === 'baru' || jenis === 'naik' || jenis === 'santri';
	const otomatis = jenis === 'santri';
	const modeImpor = otomatis ? 'auto' : jenis;
	const title = orang ? 'Impor orang (CSV)' : otomatis ? 'Impor Santri (Excel)' : jenis === 'baru' ? 'Impor Santri Baru' : jenis === 'naik' ? 'Impor Kenaikan' : jenis === 'kelompok' ? 'Impor Kelompok' : 'Impor Penempatan';
	const template = orang ? 'NIA;Nama;Peran;Status;Email;Telepon\n3202400001;Ust. Fulan bin fulan;Muhaffidh;Aktif;fulan@contoh.com;081234567890\n3202400002;Ust. Fulanah binti fulan;Mursyid,Mudir Ketahfidhan;Aktif;;' : otomatis ? 'NIS;Nama;Kelas;Program;Kategori;Asal;Kelompok;Status\n32024005500;Fulan bin Fulan;1A;Biasa;Reguler;Sumenep;1;Aktif\n32024005481;Fulanah binti Fulan;7A;Takhassus;Reguler;Pamekasan;;Aktif\n32024009999;Santri Baru;Kelas Bebas;;;;;Aktif' : jenis === 'baru' ? 'NIS;Nama;Kelas;Program;Kategori;Asal\n32024005500;Fulan bin Fulan;1A;Biasa;Reguler;Sumenep' : jenis === 'naik' ? 'NIS;Kelas;Status;Program;Kategori\n32024005481;4A;Aktif;;\n32024005482;Kelas Bebas;Aktif;Takhassus;' : jenis === 'kelompok' ? "Jenis;Kelas;Program;Muhaffidh;Mursyid;Wilayah\nTasmi';3;Takhassus;Ust. Fulan bin fulan;Ust. Fulan bin fulan;Majlis\nKhotimin;Lintas;Khotimin;Ust. Fulan bin fulan;Ust. Fulan bin fulan;Aula Mini" : 'NIS;Muhaffidh;Mursyid\n32024005481;Ust. Fulan bin fulan;Ust. Fulan bin fulan\n32024005482;Ust. Fulan bin fulan;';
	const endpoint = orang ? '/orang/import' : santri ? '/santri/import' : `/master/${jenis}/import`;
	const info = orang ? 'Wajib ada NIA. NIA berasal dari data induk dan tidak dibuat sistem. NIA yang sudah ada akan memperbarui data; NIA baru akan membuat akun dengan sandi awal password123.' : otomatis ? 'Satu berkas Excel/CSV untuk semua. NIS baru ditambahkan sebagai santri baru; NIS yang sudah ada disinkronkan. Kelas boleh ditulis bebas tanpa mengikuti format tertentu. Baris tanpa kelompok ditandai belum dapat kelompok dan harus dimasukkan ke kelompok.' : jenis === 'baru' ? 'Untuk NIS yang belum pernah ada. NIS yang sudah terdaftar ditolak; status otomatis Aktif. Kelas bebas.' : jenis === 'naik' ? 'Untuk NIS yang sudah ada. Kelas/Program/Kategori boleh kosong untuk memakai data lama; NIS asing ditolak.' : jenis === 'kelompok' ? 'Kolom: Jenis;Kelas;Program;Muhaffidh;Mursyid;Wilayah. Muhaffidh/Mursyid dicocokkan berdasarkan nama.' : 'Kolom: NIS;Muhaffidh;Mursyid. Muhaffidh dicocokkan ke kelompok yang diasuhnya.';
	const namaContoh = jenis === 'kelompok' ? 'contoh-impor-kelompok.csv' : jenis === 'penempatan' ? 'contoh-impor-penempatan.csv' : jenis === 'naik' ? 'contoh-impor-kenaikan.csv' : 'contoh-impor-santri.csv';
	const columns = orang ? [['baris', 'Baris'], ['id', 'NIA'], ['nama', 'Nama'], ['peran', 'Peran'], ['status', 'Status']] : otomatis ? [['baris', 'Baris'], ['nis', 'NIS'], ['nama', 'Nama'], ['kelas', 'Kelas'], ['kelompok_nama', 'Kelompok']] : santri ? [['baris', 'Baris'], ['nis', 'NIS'], ['nama', 'Nama'], ['kelas', 'Kelas']] : jenis === 'kelompok' ? [['baris', 'Baris'], ['jenis', 'Jenis'], ['kelas', 'Kelas'], ['program', 'Program'], ['muhaffidh', 'Muhaffidh'], ['mursyid', 'Mursyid'], ['wilayah', 'Wilayah']] : [['baris', 'Baris'], ['nis', 'NIS'], ['muhaffidh', 'Muhaffidh'], ['mursyid', 'Mursyid']];
	const previewRows = $derived((preview?.baris || []).slice((previewPage - 1) * BARIS_PER_HALAMAN, previewPage * BARIS_PER_HALAMAN));
	const previewPageCount = $derived(Math.max(1, Math.ceil((preview?.baris?.length || 0) / BARIS_PER_HALAMAN)));
	async function fileChange(event: Event) {
		const file = (event.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		error = '';
		try {
			if (/\.(xlsx|xls)$/i.test(file.name)) {
				const XLSX = await import('xlsx');
				const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
				const sheet = workbook.Sheets[workbook.SheetNames[0]];
			csv = XLSX.utils.sheet_to_csv(sheet, { FS: ';', blankrows: false });
			} else {
				csv = await file.text();
			}
			preview = null;
			previewPage = 1;
		} catch (e) { error = e instanceof Error ? e.message : 'Berkas Excel belum dapat dibaca.'; }
	}
	async function copyTemplate() { try { await navigator.clipboard.writeText(template); } catch { error = 'Gagal menyalin template.'; } }
	async function periksa() {
		error = ''; busy = true; previewPage = 1;
		try { preview = await api(endpoint, { method: 'POST', body: { csv, simpan: false, mode: modeImpor, tahun_id: tahun } }); previewKey = JSON.stringify([csv, tahun]); if (orang) langkah = 2; }
		catch (e) { error = e instanceof Error ? e.message : 'CSV belum dapat diperiksa.'; }
		finally { busy = false; }
	}
	async function simpan() {
		if (busy || !preview?.valid) return;
		if (previewKey !== JSON.stringify([csv, tahun])) { preview = null; error = 'Periksa kembali CSV sebelum menyimpan.'; if (orang) langkah = 1; return; }
		error = ''; busy = true;
		try {
			const result = await api(endpoint, { method: 'POST', body: { csv, simpan: true, mode: modeImpor, tahun_id: tahun } });
			preview = result; previewPage = 1; previewKey = ''; onsaved(result);
			if (orang) langkah = 3; else if (!santri) onclose();
		} catch (e) { error = e instanceof Error ? e.message : 'Impor belum dapat disimpan.'; }
		finally { busy = false; }
	}
</script>

<div class="backdrop dialog-latar" role="presentation">
	<div class="modal dialog-panel" role="dialog" aria-modal="true" aria-labelledby="import-title">
		<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={onclose}>×</button>
		<div class="dialog-head">
			<h3 id="import-title">{title}</h3>
			<p>{otomatis ? 'Satu berkas untuk santri baru dan sinkronisasi data lama.' : santri ? 'Unggah Excel/CSV, periksa pratinjau, lalu simpan.' : 'Unggah CSV, periksa pratinjau, lalu simpan.'}</p>
		</div>
		{#if orang}<div class="steps">{#each ['Template & unggah', 'Pratinjau', 'Simpan'] as label, index}<span class:active={langkah === index + 1}>{index + 1}. {label}</span>{/each}</div>{/if}
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		{#if !orang || langkah === 1}
			<p class="info">{info}</p>
			{#if santri}<p class="muted">Tahun ajaran otomatis mengikuti tahun aktif di menu Pengaturan › Periode & Kalender.</p>{/if}
			{#if otomatis}<p class="muted">Membaca sheet pertama dari berkas .xlsx/.xls. CSV juga diterima.</p>{/if}
			{#if !orang}
				<div class="format-box">
					<div class="format-head">
						<div><strong>Contoh format CSV</strong><span>Kelas boleh bebas — tidak harus mengikuti format aplikasi.</span></div>
						<div class="actions">
							<Button type="button" variant="secondary" size="sm" onclick={copyTemplate}>Salin contoh</Button>
							<Button type="button" variant="secondary" size="sm" onclick={() => unduhCsv(namaContoh, '\uFEFF' + template)}>⇩ Unduh contoh CSV</Button>
						</div>
					</div>
					<pre>{template}</pre>
					{#if otomatis}<p class="hint"><strong>Wajib:</strong> NIS, Nama, Kelas untuk santri baru. <strong>Opsional:</strong> Program, Kategori, Asal, Kelompok, Status.</p>{/if}
				</div>
			{/if}
			<label class="upload">
				<span class="upload-icon">⇪</span>
				<span><strong>Pilih berkas {santri ? 'Excel/CSV' : 'CSV'}</strong><small>{santri ? '.xlsx, .xls, atau .csv' : '.csv'}</small></span>
				<input type="file" accept={santri ? '.xlsx,.xls,.csv,text/csv' : '.csv,text/csv'} aria-label="Pilih berkas Excel atau CSV" onchange={fileChange} />
			</label>
			<textarea bind:value={csv} aria-label="Isi CSV" class="field text" placeholder="Atau tempel isi CSV di sini…" oninput={() => { preview = null; previewPage = 1; }}></textarea>
		{/if}
		{#if orang && langkah === 3}<div class="empty"><h3>{preview?.valid} baris disimpan</h3><p>{preview?.kredensial?.length || 0} akun baru dibuat dengan sandi awal password123.</p></div>{/if}
		{#if !orang}<div class="footer"><Button type="button" onclick={periksa} disabled={busy}>Periksa</Button>{#if preview}<Button type="button" onclick={simpan} disabled={!preview.valid || busy || !previewKey}>{busy ? 'Menyimpan…' : `Simpan ${preview.valid} baris`}</Button>{/if}{#if preview?.errorCsv}<Button type="button" variant="secondary" onclick={() => unduhCsv('galat-impor-santri.csv', preview.errorCsv)}>Unduh galat CSV</Button>{/if}</div>{/if}
		{#if preview && (!orang || langkah === 2)}
			<div class="stats">{#each (otomatis ? [['Baris sah', preview.valid], ['Santri baru', preview.baru || 0], ['Disinkronkan', preview.diperbarui || 0], ['Belum dapat kelompok', preview.belumKelompok || 0], ['Bergalat', preview.galat]] : [[orang || santri ? 'Baris sah' : 'Valid', preview.valid], [orang ? 'Orang baru' : 'Baru', preview.baru || 0], ['Diperbarui', preview.diperbarui || 0], [orang || santri ? 'Bergalat' : 'Galat', preview.galat]]) as [label, value]}<div><span>{label}</span><strong>{value}</strong></div>{/each}</div>
			<div class="table-wrap" use:paginasiDinamis={{ data: preview?.baris?.length || 0 }}><table><thead><tr>{#each columns as [, label]}<th>{label}</th>{/each}<th>Hasil</th></tr></thead><tbody>{#each previewRows as row}<tr>{#each columns as [key]}<td class:warning={key === 'kelompok_nama' && row.belum_kelompok}>{Array.isArray(row[key]) ? row[key].join(', ') : row[key] || (key === 'kelompok_nama' ? 'Belum dapat kelompok' : '—')}</td>{/each}<td class:invalid={row.errors?.length}>{row.errors?.length ? row.errors.join(' ') : row.action === 'new' ? 'Baru' : row.action === 'upd' ? (otomatis ? 'Disinkronkan' : 'Diperbarui') : row.action || 'Baru'}</td></tr>{/each}</tbody></table></div>
			{#if (preview.baris?.length || 0) > BARIS_PER_HALAMAN}
				<div data-paginasi class="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2">
					<span>Menampilkan {(previewPage - 1) * BARIS_PER_HALAMAN + 1}–{Math.min(previewPage * BARIS_PER_HALAMAN, preview.baris.length)} dari {preview.baris.length} baris</span>
					<div class="flex items-center gap-2">
						<button type="button" disabled={previewPage <= 1} onclick={() => previewPage--}>Sebelumnya</button>
						<span class="pagination-active" aria-current="page">Halaman {previewPage} / {previewPageCount}</span>
						<button type="button" disabled={previewPage >= previewPageCount} onclick={() => previewPage++}>Berikutnya</button>
					</div>
				</div>
			{/if}
			{#if orang}<p class="muted">Baris bergalat tidak disimpan.</p>{/if}
		{/if}
		{#if orang}<div class="footer">{#if langkah === 2}<Button type="button" variant="secondary" onclick={() => langkah = 1}>‹ Kembali</Button>{/if}{#if langkah === 1}<Button type="button" onclick={periksa} disabled={busy}>Periksa</Button>{:else if langkah === 2}<Button type="button" onclick={simpan} disabled={!preview?.valid || busy}>{busy ? 'Menyimpan…' : `Simpan ${preview?.valid || 0} baris`}</Button>{:else}<span class="muted">Impor selesai</span>{/if}</div>{/if}
	</div>
</div>

<style>
	.backdrop { position:fixed; inset:0; z-index:100; display:grid; place-items:center; padding:16px; background:rgba(0,0,0,.45); }
	.modal { width:100%; max-width:920px; max-height:92vh; overflow:auto; padding:24px; border:1px solid #e4ebe7; border-radius:16px; background:var(--color-paper); color:var(--color-ink); box-shadow:0 16px 48px rgba(0,0,0,.22); font-size:13.5px; }
	.dialog-head { margin-bottom:16px; padding-right:42px; }
	h3 { margin:0; font-size:19px; font-weight:700; letter-spacing:-.01em; }
	.dialog-head p { margin-top:3px; color:#7b8a81; font-size:12px; }
	.info,.error { margin-bottom:12px; padding:10px 13px; border-radius:9px; font-size:12.5px; line-height:1.55; }.info { background:#e5f5e9; color:#007a29; }.error { background:#f8e9ec; color:#b4233b; }
	.steps { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:12px; }.steps span { padding:4px 9px; border-radius:999px; background:#f5f9f6; color:#7b8a81; font-size:10.5px; font-weight:600; }.steps .active { background:#d9f2e4; color:#1f6d4e; }
	.format-box { margin:12px 0; padding:12px; border:1px solid #e4ebe7; border-radius:12px; background:#f7faf8; }
	.format-head { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; margin-bottom:9px; }
	.format-head strong { display:block; color:var(--color-ink); font-size:12.5px; }
	.format-head span { display:block; margin-top:2px; color:#7b8a81; font-size:11px; }
	.format-head .actions { margin:0; }
	.actions { display:flex; flex-wrap:wrap; gap:6px; }
	.hint { margin:8px 0 0; color:#7b8a81; font-size:11.5px; line-height:1.55; }
	.hint strong { color:var(--color-ink); }
	pre { margin:0; max-height:170px; overflow:auto; padding:11px 13px; border:1px solid #dbe7e0; border-radius:9px; background:var(--color-paper); white-space:pre; font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:11px; line-height:1.65; }
	.upload { display:flex; align-items:center; gap:12px; margin-top:12px; padding:13px 14px; border:1.5px dashed #cfe0d6; border-radius:12px; background:#f8fbf9; cursor:pointer; transition:border-color .16s,background .16s,transform .16s; }
	.upload:hover { border-color:#009933; background:#eff9f1; transform:translateY(-1px); }
	.upload-icon { display:grid; place-items:center; width:34px; height:34px; flex-shrink:0; border-radius:10px; background:#e5f5e9; color:#009933; font-size:17px; }
	.upload strong,.upload small { display:block; }.upload strong { font-size:12.5px; }.upload small { margin-top:1px; color:#7b8a81; font-size:11px; }
	.upload input { position:absolute; width:1px; height:1px; overflow:hidden; opacity:0; }
	.field { width:100%; height:40px; padding:0 12px; border:1px solid #d6e3db; border-radius:10px; background:var(--color-paper); font-size:12.5px; transition:border-color .15s,box-shadow .15s; }
	.field:focus { outline:none; border-color:#009933; box-shadow:0 0 0 3px rgb(0 153 51/.13); }
	.text { height:auto; min-height:100px; padding:10px 12px; margin-top:10px; resize:vertical; line-height:1.55; }
	button { padding:8px 13px; border:1px solid transparent; border-radius:9px; background:#009933; color:white; font-size:12.5px; font-weight:650; cursor:pointer; transition:transform .16s,box-shadow .16s,background .16s,border-color .16s; }
	button:hover:not(:disabled) { transform:translateY(-1px); box-shadow:0 6px 16px rgb(23 40 30/.13); }
	button:active:not(:disabled) { transform:translateY(0) scale(.98); }
	button.secondary { background:var(--color-paper); color:var(--color-ink); border-color:#d6e3db; }
	button.secondary:hover:not(:disabled) { background:#f3f8f5; border-color:#bfd8c8; }
	button:disabled { opacity:.5; cursor:not-allowed; box-shadow:none; }
	.footer { display:flex; justify-content:flex-end; gap:6px; flex-wrap:wrap; margin:18px 0 0; padding-top:14px; border-top:1px solid #e4ebe7; }
	.stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:10px; margin:14px 0; }.stats div { padding:12px 14px; border:1px solid #e4ebe7; border-radius:10px; background:#fbfdfb; }.stats span { display:block; color:#7b8a81; font-size:9.5px; font-weight:650; text-transform:uppercase; letter-spacing:.04em; }.stats strong { color:#009933; font-size:22px; font-weight:650; }
	.table-wrap { max-height:620px; overflow:auto; border:1px solid #e4ebe7; border-radius:10px; }table { width:100%; border-collapse:collapse; text-align:left; font-size:12px; }th,td { padding:8px 10px; border-bottom:1px solid #e4ebe7; }th { position:sticky; top:0; z-index:1; background:#f3f7f5; color:#7b8a81; font-size:10px; text-transform:uppercase; }.invalid { color:#b4233b; }.warning { color:#a9651f; font-weight:600; }.muted { margin-top:10px; color:#7b8a81; font-size:12px; }.empty { padding:32px 12px; color:#7b8a81; text-align:center; }
</style>
