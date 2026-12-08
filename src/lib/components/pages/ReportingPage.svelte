<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	let { module, user, titleOverride = '' } = $props();
	let periods = $state<any[]>([]);
	let students = $state<any[]>([]);
	let rows = $state<any[]>([]);
	let reportStatus = $state<any[]>([]);
	let periodId = $state('');
	let nis = $state('');
	let evaluation = $state<any>(null);
	let loading = $state(true);
	let errorMessage = $state('');
	let notice = $state('');
	let selectedNis = $state<string[]>([]);
	let printFormat = $state('A4');
	let narrative = $state<any>(null);
	const admin = $derived(user.peran.some((role: string) => ['admin', 'super_admin'].includes(role)));
	const secretary = $derived(admin || user.peran.includes('sekretaris'));
	const currentPeriod = $derived(periods.find((period) => period.id === periodId));
	const currentReport = $derived(reportStatus.find((report) => report.ref === periodId));
	const approvedNarratives = $derived(rows.filter((row) => row.status_narasi === 'disetujui').length);
	const graphPath = $derived((evaluation?.tren || []).map((point: any, index: number, list: any[]) => {
		const max = Math.max(...list.map((item) => Number(item.ziyadah || 0)), 1);
		const x = 28 + index / Math.max(list.length - 1, 1) * 544;
		const y = 142 - Number(point.ziyadah || 0) / max * 108;
		return `${index ? 'L' : 'M'} ${x} ${y}`;
	}).join(' '));
	const dimensions = $derived(evaluation?.dimensi ? Object.entries(evaluation.dimensi).filter(([key]) => key !== 'tanpa') : []);

	onMount(() => { void muat(); });

	async function muat() {
		loading = true; errorMessage = '';
		try {
			if (module === 'hasil') {
				periods = await api('/periode');
				if (!periodId) periodId = periods[0]?.id || '';
				if (periodId) [rows, reportStatus] = await Promise.all([api(`/hasil?ref=${periodId}`), api('/hasil/raport/status')]);
			} else {
				[students, periods] = await Promise.all([api('/santri'), api('/periode')]);
				if (!nis) nis = students[0]?.nis || '';
				if (!periodId) periodId = periods[0]?.id || '';
				if (nis && periodId) evaluation = await api(`/hasil/evaluasi?nis=${nis}&periode_id=${periodId}`);
			}
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Data belum dapat dimuat.'; }
		finally { loading = false; }
	}

	async function aksi(path: string, body: any = {}, method = 'POST') {
		try { const result = await api(path, { method, body }); notice = result?.pesan || 'Perubahan berhasil disimpan.'; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Permintaan belum dapat diproses.'; }
	}

	async function ubahPeriode() { await muat(); }
	async function simpanNarasi(event: SubmitEvent) {
		event.preventDefault();
		if (narrative.narasi_e?.length > 1400 || narrative.narasi_f?.length > 900) { errorMessage = 'Bagian E maksimal 1.400 karakter dan Bagian F maksimal 900 karakter.'; return; }
		await aksi(`/hasil/${narrative.id}/narasi`, { narasi_e: narrative.narasi_e, narasi_f: narrative.narasi_f }, 'PUT');
		narrative = null;
	}

	function escapeHtml(value: unknown) { return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] || char); }
	async function cetak() {
		if (!selectedNis.length) { errorMessage = 'Pilih minimal satu santri untuk dicetak.'; return; }
		if (selectedNis.length > 60) { errorMessage = 'Pilih maksimal 60 santri.'; return; }
		const printRows = rows.filter((row) => selectedNis.includes(row.nis));
		const popup = window.open('', '_blank');
		if (!popup) { errorMessage = 'Jendela cetak diblokir browser.'; return; }
		const pages = printRows.map((row) => `<article class="page"><header><div><h1>RAPORT KETAHFIDHAN</h1><p>${escapeHtml(currentPeriod?.nama || '')} · Tahun ajaran ${escapeHtml(currentPeriod?.tahun_ajaran || '')}</p></div><strong>${escapeHtml(row.no_dokumen || 'Nomor belum diterbitkan')}</strong></header><h2>${escapeHtml(row.nama)}</h2><p>NIS ${escapeHtml(row.nis)} · Kelas ${escapeHtml(row.kelas || '—')} · Kelompok ${escapeHtml(row.kode_kelompok || '—')}</p><table><tbody><tr><th>Ziyadah</th><td>${escapeHtml(row.ziyadah)} halaman dari target ${escapeHtml(row.target)}</td><th>Capaian</th><td>${escapeHtml(row.persen_capaian)}%</td></tr><tr><th>Nilai proses</th><td>${escapeHtml(row.nilai_proses)} (${escapeHtml(row.predikat)})</td><th>Nilai UHQ</th><td>${escapeHtml(row.nilai_uhq)}</td></tr><tr><th>Gabungan</th><td>${escapeHtml(row.nilai_gabungan)}</td><th>Status capaian</th><td>${escapeHtml(row.status_capai)}</td></tr></tbody></table><h3>E. Capaian dan perkembangan</h3><p>${escapeHtml(row.narasi_e)}</p><h3>F. Rencana pembinaan</h3><p>${escapeHtml(row.narasi_f)}</p><footer><div>Mengetahui,<br>Mudir Ketahfidhan<br><br><br>________________________</div><div>${escapeHtml(new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }))}<br>Muhaffidh<br><br><br>________________________</div></footer></article>`).join('');
		const dimensions = printFormat === 'A4' ? '210mm 297mm' : '215.9mm 330.2mm';
		popup.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Raport Ketahfidhan - ${escapeHtml(currentPeriod?.nama)}</title><style>@page{size:${dimensions};margin:16mm}*{box-sizing:border-box}body{font:12pt Arial,sans-serif;color:#1c2a23;margin:0}.page{min-height:260mm;page-break-after:always;break-after:page}.page:last-child{page-break-after:auto;break-after:auto}header,footer{display:flex;justify-content:space-between;gap:20px}header{border-bottom:2px solid #009933;padding-bottom:12px}h1{font-size:17pt;margin:0 0 4px}h2{margin:28px 0 4px;font-size:18pt}h3{margin:24px 0 8px;font-size:12pt}p{line-height:1.6}table{border-collapse:collapse;width:100%;margin-top:24px}th,td{border:1px solid #9da9a1;padding:9px;text-align:left}th{background:#f3f7f5}footer{margin-top:60px;text-align:center}footer div{width:45%}</style></head><body>${pages}</body></html>`);
		popup.document.close();
		popup.focus();
		popup.setTimeout(() => popup.print(), 350);
		try { await api('/hasil/raport/cetak', { method: 'POST', body: { jenis: currentPeriod?.jenis || 'mid', ref: periodId, nis: selectedNis } }); notice = 'Raport dibuka pada jendela cetak dan status cetak diperbarui.'; selectedNis = []; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Status cetak belum dapat diperbarui.'; }
	}

	async function ubahEvaluasi() {
		if (!nis || !periodId) return;
		try { evaluation = await api(`/hasil/evaluasi?nis=${nis}&periode_id=${periodId}`); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Evaluasi belum dapat dimuat.'; }
	}

	function toggleNis(value: string, checked: boolean) {
		selectedNis = checked ? [...selectedNis, value] : selectedNis.filter((item) => item !== value);
	}
</script>

{#if module === 'hasil'}
	<div class="mb-5 flex flex-wrap items-end justify-between gap-4"><div><h2 class="text-xl font-semibold text-ink">{titleOverride || 'Hasil Periode & Raport'}</h2><p class="mt-1 text-sm text-muted">Nilai proses dihitung dari catatan harian; aturan dibekukan per periode.</p></div><label class="text-sm font-medium">Periode<select bind:value={periodId} onchange={ubahPeriode} class="mt-1.5 block min-w-60 rounded-xl border border-line bg-white px-3 py-2.5">{#each periods as period}<option value={period.id}>{period.nama} · {period.status}</option>{/each}</select></label></div>
	{#if errorMessage}<div role="alert" class="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{errorMessage}</div>{/if}{#if notice}<div class="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>{/if}
	<section class="grid grid-cols-2 gap-3 xl:grid-cols-4"><div class="rounded-2xl border border-line bg-white p-4"><span class="text-xs text-muted">Santri</span><strong class="mt-2 block text-2xl">{rows.length}</strong></div><div class="rounded-2xl border border-line bg-white p-4"><span class="text-xs text-muted">Narasi disetujui</span><strong class="mt-2 block text-2xl">{approvedNarratives}</strong></div><div class="rounded-2xl border border-line bg-white p-4"><span class="text-xs text-muted">Raport terbit</span><strong class="mt-2 block text-lg">{currentReport?.tanggal_terbit || 'Belum'}</strong></div><div class="rounded-2xl border border-line bg-white p-4"><span class="text-xs text-muted">Pengesahan</span><strong class="mt-2 block text-lg">{currentReport?.disahkan_at ? currentReport.disahkan_oleh : 'Belum'}</strong></div></section>
	<div class="my-4 flex flex-wrap gap-2">{#if secretary}<button onclick={() => aksi('/hasil/hitung', { periode_id: periodId })} class="rounded-xl bg-leaf px-4 py-2.5 text-sm font-semibold text-white">Hitung hasil</button><select bind:value={printFormat} aria-label="Ukuran kertas raport" class="rounded-xl border border-line bg-white px-3 py-2.5 text-sm"><option>A4</option><option>F4</option></select><button onclick={cetak} class="rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-semibold">Cetak raport ({selectedNis.length})</button>{/if}{#if admin}<button onclick={() => aksi('/hasil/raport/terbitkan', { jenis: currentPeriod?.jenis || 'mid', ref: periodId })} class="rounded-xl bg-lime px-4 py-2.5 text-sm font-semibold text-forest">Terbitkan raport</button>{/if}{#if admin || user.peran.some((role: string) => role.startsWith('mudir'))}<button onclick={() => aksi('/hasil/raport/sahkan', { jenis: currentPeriod?.jenis || 'mid', ref: periodId })} class="rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-semibold">Sahkan raport</button>{/if}</div>
	<section class="overflow-x-auto rounded-2xl border border-line bg-white"><table class="w-full min-w-[1280px] text-left text-xs"><thead class="bg-cream uppercase tracking-wide text-muted"><tr><th class="px-3 py-3">Cetak</th><th class="px-3 py-3">Santri</th><th class="px-3 py-3">Kelompok</th><th class="px-3 py-3">Ziyadah / target</th><th class="px-3 py-3">Capaian</th><th class="px-3 py-3">Proses</th><th class="px-3 py-3">Predikat</th><th class="px-3 py-3">UHQ / gabungan</th><th class="px-3 py-3">Status</th><th class="px-3 py-3">Narasi</th><th class="px-3 py-3">No. dokumen</th><th class="px-3 py-3">Aksi</th></tr></thead><tbody class="divide-y divide-line">{#each rows as row}<tr class="hover:bg-cream/60"><td class="px-3 py-3"><input type="checkbox" checked={selectedNis.includes(row.nis)} onchange={(event) => toggleNis(row.nis, event.currentTarget.checked)} class="accent-leaf" /></td><td class="px-3 py-3"><strong class="block text-ink">{row.nama}</strong><span class="text-muted">{row.nis} · {row.kelas}</span></td><td class="px-3 py-3">{row.kode_kelompok || '—'}</td><td class="px-3 py-3">{row.ziyadah ?? '—'} / {row.target ?? '—'}</td><td class="px-3 py-3">{Math.round(row.persen_capaian || 0)}%</td><td class="px-3 py-3">{row.nilai_proses ?? '—'}</td><td class="px-3 py-3">{row.predikat || '—'}</td><td class="px-3 py-3">{row.nilai_uhq ?? '—'} / {row.nilai_gabungan ?? '—'}</td><td class="px-3 py-3">{row.status_capai || '—'}</td><td class="px-3 py-3">{row.status_narasi || 'draft'}</td><td class="px-3 py-3">{row.no_dokumen || '—'}</td><td class="px-3 py-3"><div class="flex gap-1">{#if secretary}<button onclick={() => narrative = { ...row }} class="rounded-lg border border-line px-2 py-1.5 font-semibold">Narasi</button>{/if}{#if admin && !['disetujui','dicetak'].includes(row.status_narasi)}<button onclick={() => aksi(`/hasil/${row.id}/setujui`)} class="rounded-lg border border-line px-2 py-1.5 font-semibold">Setujui</button>{:else if admin && ['disetujui','dicetak'].includes(row.status_narasi)}<button onclick={() => { const alasan = prompt('Alasan pembatalan:'); if (alasan) aksi(`/hasil/${row.id}/batalkan`, { alasan }); }} class="rounded-lg border border-rose-200 px-2 py-1.5 font-semibold text-rose-700">Batalkan</button>{/if}</div></td></tr>{:else}<tr><td colspan="12" class="p-10 text-center text-sm text-muted">{loading ? 'Memuat hasil…' : 'Belum ada hasil. Hitung hasil setelah periode dan data santri tersedia.'}</td></tr>{/each}</tbody></table></section>
	{#if narrative}<div class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4"><form onsubmit={simpanNarasi} class="dialog-panel max-h-[90vh] w-full max-w-2xl overflow-auto rounded-2xl bg-white p-6 shadow-xl"><div class="flex items-start justify-between"><div><p class="text-[11px] font-bold uppercase tracking-wide text-muted">Edit narasi</p><h3 class="mt-1 text-lg font-semibold">{narrative.nama}</h3></div><button type="button" onclick={() => narrative = null} class="dialog-x" aria-label="Tutup dialog" title="Tutup">✕</button></div><label class="mt-5 block text-sm font-medium">Bagian E · Capaian<textarea rows="6" maxlength="1400" bind:value={narrative.narasi_e} class="mt-1.5 w-full rounded-xl border border-line p-3 outline-none focus:border-leaf"></textarea><small class="text-muted">Maksimal 1.400 karakter</small></label><label class="mt-4 block text-sm font-medium">Bagian F · Rencana<textarea rows="4" maxlength="900" bind:value={narrative.narasi_f} class="mt-1.5 w-full rounded-xl border border-line p-3 outline-none focus:border-leaf"></textarea><small class="text-muted">Maksimal 900 karakter</small></label><p class="mt-3 text-xs text-muted">Gunakan gaya “Ananda”, tanpa nama santri dan tanpa keterangan kesehatan.</p><div class="mt-5 flex justify-end gap-2"><button type="button" onclick={() => narrative = null} class="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold">Batal</button><button class="rounded-xl bg-leaf px-4 py-2.5 text-sm font-semibold text-white">Simpan narasi</button></div></form></div>{/if}
{/if}

{#if module === 'evaluasi'}
	<div class="mb-5"><h2 class="text-xl font-semibold text-ink">Evaluasi</h2><p class="mt-1 text-sm text-muted">Tren setoran dan lima dimensi penilaian santri pada periode terpilih.</p></div>
	<section class="mb-4 grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2"><label class="text-sm font-medium">Santri<select bind:value={nis} onchange={ubahEvaluasi} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5">{#each students as student}<option value={student.nis}>{student.nis} · {student.nama}</option>{/each}</select></label><label class="text-sm font-medium">Periode<select bind:value={periodId} onchange={ubahEvaluasi} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5">{#each periods as period}<option value={period.id}>{period.nama}</option>{/each}</select></label></section>
	<div class="grid gap-4 xl:grid-cols-2"><section class="rounded-2xl border border-line bg-white p-5"><h3 class="font-semibold text-ink">Tren ziyadah per bulan</h3>{#if evaluation?.tren?.length}<svg viewBox="0 0 600 180" class="mt-4 w-full" role="img" aria-label="Grafik tren ziyadah"><line x1="28" y1="142" x2="572" y2="142" stroke="var(--color-line)" /><path d={graphPath} fill="none" stroke="var(--color-leaf)" stroke-width="3" />{#each evaluation.tren as point, index}<text x={28 + index / Math.max(evaluation.tren.length - 1, 1) * 544} y="166" text-anchor="middle" font-size="10" fill="var(--color-muted)">{point.bulan}</text>{/each}</svg>{:else}<p class="mt-4 rounded-xl bg-cream p-8 text-center text-sm text-muted">Belum ada data setoran pada periode ini.</p>{/if}</section><section class="rounded-2xl border border-line bg-white p-5"><h3 class="font-semibold text-ink">Lima dimensi</h3>{#if dimensions.length}<div class="mt-4 space-y-4">{#each dimensions as [label,value]}<div><div class="mb-1 flex justify-between text-xs"><span class="capitalize text-ink">{label}</span><strong>{value ?? 'tanpa data'}</strong></div><div class="h-2 overflow-hidden rounded-full bg-sand"><div class="h-full rounded-full bg-leaf" style={`width:${Math.max(0, Math.min(100, Number(value || 0) / 9.9 * 100))}%`}></div></div></div>{/each}</div>{:else}<p class="mt-4 rounded-xl bg-cream p-8 text-center text-sm text-muted">Belum ada hasil yang dihitung.</p>{/if}</section></div>
	<section class="mt-4 rounded-2xl border border-line bg-white p-5"><h3 class="font-semibold text-ink">Strip kehadiran</h3><div class="mt-4 flex flex-wrap gap-1">{#each evaluation?.kehadiran || [] as attendance}<span title={`${attendance.tanggal} · ${attendance.hadir_pagi}/${attendance.hadir_sore}`} class={`h-3 w-3 rounded-sm ${attendance.hadir_pagi === 'A' || attendance.hadir_sore === 'A' ? 'bg-rose-500' : attendance.hadir_pagi === 'H' && attendance.hadir_sore === 'H' ? 'bg-emerald-500' : 'bg-amber-400'}`}></span>{/each}</div><p class="mt-2 text-xs text-muted">Hijau = hadir · Kuning = izin/sakit · Merah = alpha</p></section>
	<div class="mt-4 grid gap-4 xl:grid-cols-2"><section class="overflow-hidden rounded-2xl border border-line bg-white"><div class="border-b border-line p-4 font-semibold">Distribusi predikat</div><table class="w-full text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-2">Predikat</th><th class="px-4 py-2">Jumlah</th></tr></thead><tbody class="divide-y divide-line">{#each evaluation?.predikat || [] as item}<tr><td class="px-4 py-2">{item.predikat}</td><td class="px-4 py-2">{item.n}</td></tr>{/each}</tbody></table></section><section class="overflow-hidden rounded-2xl border border-line bg-white"><div class="border-b border-line p-4 font-semibold">Perlu perhatian</div><div class="max-h-72 overflow-auto divide-y divide-line">{#each evaluation?.perluPerhatian || [] as item}<div class="flex justify-between gap-3 px-4 py-3 text-sm"><span>{item.nis} · {item.nama}</span><span class="text-muted">{item.nilai_proses} · {item.predikat}</span></div>{:else}<p class="p-5 text-sm text-muted">Tidak ada catatan perhatian.</p>{/each}</div></section></div>
{/if}
