<script lang="ts">
	import { api, unduhCsv } from '#lib/api.js';
	let { jenis, years, onclose, onsaved }: { jenis: string; years: any[]; onclose: () => void; onsaved: (result: any) => void } = $props();
	let csv = $state('');
	let tahun = $state(years.find((item) => item.status === 'Aktif')?.id || '');
	let preview = $state<any>(null);
	let previewKey = $state('');
	let langkah = $state(1);
	let busy = $state(false);
	let error = $state('');
	const orang = jenis === 'orang';
	const santri = jenis === 'baru' || jenis === 'naik';
	const title = orang ? 'Impor orang (CSV)' : jenis === 'baru' ? 'Impor Santri Baru' : jenis === 'naik' ? 'Impor Kenaikan' : jenis === 'kelompok' ? 'Impor Kelompok' : 'Impor Penempatan';
	const template = orang ? 'ID;Nama;Peran;Status;Email;Telepon\n;Ust. Fulan bin fulan;Muhaffidh;Aktif;fulan@contoh.com;081234567890\n;Ust. Fulan bin fulan;Mursyid,Mudir Ketahfidhan;Aktif;;' : jenis === 'baru' ? 'NIS;Nama;Kelas;Program;Kategori;Asal\n32024005500;Fulan bin fulan;1A;Biasa;Reguler;Sumenep' : jenis === 'naik' ? 'NIS;Kelas;Status;Program;Kategori\n32024005481;4A;Aktif;;\n32024005482;4 MA B;Aktif;Takhassus;' : jenis === 'kelompok' ? "Jenis;Kelas;Program;Muhaffidh;Mursyid;Wilayah\nTasmi';3;Takhassus;Ust. Fulan bin fulan;Ust. Fulan bin fulan;Majlis\nKhotimin;Lintas;Khotimin;Ust. Fulan bin fulan;Ust. Fulan bin fulan;Aula Mini" : 'NIS;Muhaffidh;Mursyid\n32024005481;Ust. Fulan bin fulan;Ust. Fulan bin fulan\n32024005482;Ust. Fulan bin fulan;';
	const endpoint = orang ? '/orang/import' : santri ? '/santri/import' : `/master/${jenis}/import`;
	const info = orang ? 'Pemisah boleh titik koma, koma, atau tab. Peran boleh ditulis nama atau kode, dipisah koma. ID kosong = orang baru; ID terisi = perbarui.' : jenis === 'baru' ? 'Untuk NIS yang belum pernah ada. NIS yang sudah terdaftar ditolak; status otomatis Aktif.' : jenis === 'naik' ? 'Untuk NIS yang sudah ada. Kelas/Program/Kategori boleh kosong untuk memakai data lama; NIS asing ditolak.' : jenis === 'kelompok' ? 'Kolom: Jenis;Kelas;Program;Muhaffidh;Mursyid;Wilayah. Muhaffidh/Mursyid dicocokkan berdasarkan nama.' : 'Kolom: NIS;Muhaffidh;Mursyid. Muhaffidh dicocokkan ke kelompok yang diasuhnya.';
	const columns = orang ? [['baris', 'Baris'], ['nama', 'Nama'], ['peran', 'Peran'], ['status', 'Status']] : santri ? [['baris', 'Baris'], ['nis', 'NIS'], ['nama', 'Nama'], ['kelas', 'Kelas']] : jenis === 'kelompok' ? [['baris', 'Baris'], ['jenis', 'Jenis'], ['kelas', 'Kelas'], ['program', 'Program'], ['muhaffidh', 'Muhaffidh'], ['mursyid', 'Mursyid'], ['wilayah', 'Wilayah']] : [['baris', 'Baris'], ['nis', 'NIS'], ['muhaffidh', 'Muhaffidh'], ['mursyid', 'Mursyid']];
	async function fileChange(event: Event) { const file = (event.currentTarget as HTMLInputElement).files?.[0]; if (file) { csv = await file.text(); preview = null; } }
	async function copyTemplate() { try { await navigator.clipboard.writeText(santri ? template.split('\n')[0] : template); } catch { error = 'Gagal menyalin template.'; } }
	async function periksa() {
		error = ''; busy = true;
		try { preview = await api(endpoint, { method: 'POST', body: { csv, simpan: false, mode: jenis, tahun_id: tahun } }); previewKey = JSON.stringify([csv, tahun]); if (orang) langkah = 2; }
		catch (e) { error = e instanceof Error ? e.message : 'CSV belum dapat diperiksa.'; }
		finally { busy = false; }
	}
	async function simpan() {
		if (busy || !preview?.valid) return;
		if (previewKey !== JSON.stringify([csv, tahun])) { preview = null; error = 'Periksa kembali CSV sebelum menyimpan.'; if (orang) langkah = 1; return; }
		error = ''; busy = true;
		try {
			const result = await api(endpoint, { method: 'POST', body: { csv, simpan: true, mode: jenis, tahun_id: tahun } });
			preview = result; previewKey = ''; onsaved(result);
			if (orang) langkah = 3; else if (!santri) onclose();
		} catch (e) { error = e instanceof Error ? e.message : 'Impor belum dapat disimpan.'; }
		finally { busy = false; }
	}
</script>

<svelte:window onkeydown={(event) => { if (event.key === 'Escape') onclose(); }} />
<div class="backdrop" role="presentation" onmousedown={(event) => { if (event.target === event.currentTarget) onclose(); }}>
	<div class="modal" role="dialog" aria-modal="true" aria-labelledby="import-title">
		<h3 id="import-title">{title}</h3>
		{#if orang}<div class="steps">{#each ['Template & unggah', 'Pratinjau', 'Simpan'] as label, index}<span class:active={langkah === index + 1}>{index + 1}. {label}</span>{/each}</div>{/if}
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		{#if !orang || langkah === 1}
			<p class="info">{info}</p>
			{#if santri}<label class="label" for="import-year">Tahun ajaran</label><select id="import-year" bind:value={tahun} class="field"><option value="">Pilih tahun ajaran</option>{#each years as year}<option value={year.id}>{year.nama} · {year.status}</option>{/each}</select>{/if}
			{#if !orang && !santri}<label class="label">Template CSV</label>{/if}
			<pre>{template}</pre>
			{#if !orang}<div class="actions"><button type="button" class="secondary" onclick={copyTemplate}>Salin template</button>{#if !santri}<button type="button" class="secondary" onclick={() => unduhCsv(jenis === 'kelompok' ? 'contoh-kelompok.csv' : 'contoh-penempatan.csv', template)}>Unduh template</button>{/if}</div>{/if}
			<input type="file" accept=".csv,text/csv" aria-label="Pilih berkas CSV" onchange={fileChange} class="field file" />
			<textarea bind:value={csv} aria-label="Isi CSV" class="field text" oninput={() => preview = null}></textarea>
		{/if}
		{#if orang && langkah === 3}<div class="empty"><h3>{preview?.valid} baris disimpan</h3><p>{preview?.kredensial?.length || 0} akun baru dibuat dengan sandi awal password123.</p></div>{/if}
		{#if !orang}<div class="footer"><button type="button" class="secondary" onclick={onclose}>Tutup</button><button type="button" onclick={periksa} disabled={busy}>Periksa</button>{#if preview}<button type="button" onclick={simpan} disabled={!preview.valid || busy || !previewKey}>{busy ? 'Menyimpan…' : `Simpan ${preview.valid} baris`}</button>{/if}{#if preview?.errorCsv}<button type="button" class="secondary" onclick={() => unduhCsv('galat-impor-santri.csv', preview.errorCsv)}>Unduh galat CSV</button>{/if}</div>{/if}
		{#if preview && (!orang || langkah === 2)}
			<div class="stats">{#each [[orang || santri ? 'Baris sah' : 'Valid', preview.valid], [orang ? 'Orang baru' : 'Baru', preview.baru || 0], ['Diperbarui', preview.diperbarui || 0], [orang || santri ? 'Bergalat' : 'Galat', preview.galat]] as [label, value]}<div><span>{label}</span><strong>{value}</strong></div>{/each}</div>
			<div class="table-wrap"><table><thead><tr>{#each columns as [, label]}<th>{label}</th>{/each}<th>Hasil</th></tr></thead><tbody>{#each preview.baris || [] as row}<tr>{#each columns as [key]}<td>{Array.isArray(row[key]) ? row[key].join(', ') : row[key] || '—'}</td>{/each}<td class:invalid={row.errors?.length}>{row.errors?.length ? row.errors.join(' ') : row.action === 'new' ? 'Baru' : row.action === 'upd' ? 'Diperbarui' : row.action || 'Baru'}</td></tr>{/each}</tbody></table></div>
			{#if orang}<p class="muted">Baris bergalat tidak disimpan.</p>{/if}
		{/if}
		{#if orang}<div class="footer"><button type="button" class="secondary" onclick={onclose}>Tutup</button>{#if langkah === 2}<button type="button" class="secondary" onclick={() => langkah = 1}>‹ Kembali</button>{/if}{#if langkah === 1}<button type="button" onclick={periksa} disabled={busy}>Periksa</button>{:else if langkah === 2}<button type="button" onclick={simpan} disabled={!preview?.valid || busy}>{busy ? 'Menyimpan…' : `Simpan ${preview?.valid || 0} baris`}</button>{:else}<button type="button" onclick={onclose}>Selesai</button>{/if}</div>{/if}
	</div>
</div>

<style>
	.backdrop { position:fixed; inset:0; z-index:100; display:grid; place-items:center; padding:16px; background:rgba(0,0,0,.45); }
	.modal { width:100%; max-width:880px; max-height:90vh; overflow:auto; padding:20px; border:1px solid #dfe5e0; border-radius:10px; background:var(--color-paper); color:var(--color-ink); box-shadow:0 16px 48px rgba(0,0,0,.22); font-size:13.5px; }
	h3 { margin:0 0 14px; font-size:17px; font-weight:650; }.info,.error { margin-bottom:12px; padding:9px 12px; border-radius:6px; font-size:12.5px; }.info { background:#eaf2ed; color:#1f5c48; }.error { background:#f8e9ec; color:#b4233b; }
	.steps,.actions { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:12px; }.steps span { padding:3px 7px; border-radius:4px; background:#f6f8f6; font-size:10.5px; }.steps .active { background:#b8d98a; }
	.label { display:block; margin:10px 0 4px; color:#68746d; font-size:11px; font-weight:650; }.field { width:100%; height:38px; padding:0 10px; border:1px solid #ccd6cf; border-radius:7px; font-size:12.5px; }.file { padding:6px 8px; margin-top:10px; }.text { height:auto; min-height:110px; padding:9px 10px; margin-top:8px; resize:vertical; } pre { margin:10px 0 6px; padding:9px 10px; border:1px solid #ccd6cf; border-radius:7px; white-space:pre-wrap; font-size:11px; }
	button { padding:7px 12px; border:1px solid transparent; border-radius:7px; background:#1f5c48; color:white; font-size:12.5px; font-weight:650; cursor:pointer; }button.secondary { background:var(--color-paper); color:var(--color-ink); border-color:#ccd6cf; }button:disabled { opacity:.5; cursor:not-allowed; }.footer { display:flex; justify-content:flex-end; gap:4px; flex-wrap:wrap; margin:18px 0 4px; }
	.stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:10px; margin:14px 0; }.stats div { padding:12px 14px; border:1px solid #dfe5e0; border-radius:8px; }.stats span { display:block; color:#68746d; font-size:9.5px; font-weight:650; text-transform:uppercase; }.stats strong { color:#1f5c48; font-size:22px; font-weight:650; }
	.table-wrap { max-height:300px; overflow:auto; }table { width:100%; border-collapse:collapse; text-align:left; font-size:12px; }th,td { padding:8px 10px; border-bottom:1px solid #dfe5e0; }th { color:#68746d; font-size:10px; text-transform:uppercase; }.invalid { color:#b4233b; }.muted { margin-top:10px; color:#68746d; font-size:12px; }.empty { padding:32px 12px; color:#68746d; text-align:center; }
</style>
