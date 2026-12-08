<script lang="ts">
	import { onMount } from 'svelte';
	import { api, unduhCsv } from '#lib/api.js';
	import Button from '../ui/Button.svelte';
	let { module, user } = $props();
	let years = $state<any[]>([]);
	let periods = $state<any[]>([]);
	let calendar = $state<any[]>([]);
	let groups = $state<any[]>([]);
	let uhqList = $state<any[]>([]);
	let uhqDetail = $state<any>(null);
	let uhqResults = $state<any[]>([]);
	let dailyReport = $state<any>(null);
	let people = $state<any[]>([]);
	let students = $state<any[]>([]);
	let periodId = $state('');
	let selectedUhqId = $state('');
	let uhqDate = $state(new Date().toISOString().slice(0, 10));
	let date = $state(new Date().toISOString().slice(0, 10));
	let month = $state(new Date().toISOString().slice(0, 7));
	let loading = $state(true);
	let errorMessage = $state('');
	let notice = $state('');
	let yearForm = $state<any>({ nama: '', mulai: '' });
	let berjalan = $state<any>(null);
	let uhqForm = $state<any>({ id: '', periode_id: '', nama: '', tanggal_mulai: '', tanggal_selesai: '' });
	let uhqGroupForm = $state<any>({ id: '', kode: '', penguji_id: '', target_awal: '', target_akhir: '' });
	let participantForm = $state<any>({ nis: '', target_awal: '', target_akhir: '', pra_uhq: '', udzur: false });
	let uhqDialog = $state<'group' | 'participant' | null>(null);
	let targetGroupId = $state('');
	let uhqImportOpen = $state(false);
	let uhqCsv = $state('NIS;TargetAwal;TargetAkhir;PraUHQ;Udzur\n');
	let examEntry = $state<any>(null);
	let examEvaluation = $state<any>({ hari: 1, catatan: '' });
	let calendarForm = $state<any>({ action: 'simpan', sesi_pagi: true, sesi_sore: true, sesi_malam: false, keterangan: '' });
	const title: Record<string, string> = { tahun: 'Kalender Pendidikan', uhq: 'Ujian Hifdz Al-Qur’an' };
	const sekretaris = $derived(user.peran.some((role: string) => ['sekretaris', 'admin', 'super_admin'].includes(role)));
	const admin = $derived(user.peran.some((role: string) => ['admin', 'super_admin'].includes(role)));
	const dayNames = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
	const monthSafe = $derived(/^d{4}-d{2}$/.test(month) ? month : new Date().toISOString().slice(0, 7));
	const monthStart = $derived(`${monthSafe}-01`);
	const monthEnd = $derived(`${monthSafe}-${new Date(Number(monthSafe.slice(0, 4)), Number(monthSafe.slice(5, 7)), 0).getDate()}`);
	const calendarCells = $derived.by(() => {
		const [year, monthNumber] = monthSafe.split('-').map(Number);
		if (!year || !monthNumber) return [];
		const firstDay = new Date(year, monthNumber - 1, 1).getDay();
		const days = new Date(year, monthNumber, 0).getDate();
		return [...Array(firstDay).fill(null), ...Array.from({ length: days }, (_, i) => `${monthSafe}-${String(i + 1).padStart(2, '0')}`)];
	});
	function dayNameForDate(value: string) {
		return `${dayNames[new Date(`${value}T00:00:00Z`).getUTCDay()]} ${value}`;
	}
	const monthLabel = $derived(new Date(Number(monthSafe.slice(0, 4)), Number(monthSafe.slice(5, 7)) - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }));
	const calendarSelected = $derived(calendar.find((item) => item.tanggal === date) || null);
	const uhqSessions = $derived(dailyReport?.sesi_aktif || []);
	const labelStatusMid: Record<string, string> = { rencana: 'Rencana', terbuka: 'Aktif', terkunci: 'Ditutup', disetujui: 'Disetujui' };
	const tahunAktifData = $derived(years.find((year) => year.status === 'Aktif'));
	function rentangNama(nama: string) {
		const cocok = /^(\d{4})\s*\/\s*(\d{4})$/.exec(String(nama || '').trim());
		return cocok ? { min: `${cocok[1]}-01-01`, max: `${cocok[2]}-12-31` } : null;
	}
	const rentangAktif = $derived(rentangNama(tahunAktifData?.nama));
	const rentangFormTahun = $derived(rentangNama(yearForm.nama));

	onMount(() => { void muat(); });

	async function muat() {
		loading = true; errorMessage = '';
		try {
			if (module === 'tahun') {
				[years, berjalan] = await Promise.all([api('/master/tahun'), api('/periode/berjalan')]);
				if (!/^d{4}-d{2}$/.test(month)) month = monthSafe;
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
		const basic = await api(`/uhq/${id}`);
		if (!uhqDate || (basic.tanggal_mulai && uhqDate < basic.tanggal_mulai) || (basic.tanggal_selesai && uhqDate > basic.tanggal_selesai)) {
			uhqDate = basic.tanggal_mulai || new Date().toISOString().slice(0, 10);
		}
		[uhqDetail, uhqResults, dailyReport] = await Promise.all([
			api(`/uhq/${id}?tanggal=${encodeURIComponent(uhqDate)}`),
			api(`/uhq/${id}/hasil`),
			api(`/uhq/${id}/laporan?tanggal=${encodeURIComponent(uhqDate)}`)
		]);
	}

	async function muatLaporanUhq() {
		if (!selectedUhqId || !uhqDate) return;
		try {
			[uhqDetail, dailyReport] = await Promise.all([
				api(`/uhq/${selectedUhqId}?tanggal=${encodeURIComponent(uhqDate)}`),
				api(`/uhq/${selectedUhqId}/laporan?tanggal=${encodeURIComponent(uhqDate)}`)
			]);
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Laporan harian UHQ belum dapat dimuat.'; }
	}

	async function buatTahun(event: SubmitEvent) {
		event.preventDefault();
		try { await api('/master/tahun', { method: 'POST', body: yearForm }); notice = 'Tahun ajaran dibuat.'; yearForm = { nama: '', mulai: '' }; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Tahun ajaran belum dapat dibuat.'; }
	}

	async function muatBerjalan() {
		try { berjalan = await api('/periode/berjalan'); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Periode Mid belum dapat dimuat.'; }
	}

	async function simpanTanggalMid(mid: any) {
		if (!mid.tanggal_mulai) { errorMessage = `Isi tanggal mulai ${mid.nama}.`; return; }
		if (mid.tanggal_selesai && mid.tanggal_mulai > mid.tanggal_selesai) { errorMessage = 'Tanggal selesai harus setelah tanggal mulai.'; return; }
		try {
			await api(`/periode/${mid.id}`, { method: 'PUT', body: { tanggal_mulai: mid.tanggal_mulai, tanggal_selesai: mid.tanggal_selesai || '' } });
			notice = `Tanggal ${mid.nama} disimpan.`; errorMessage = ''; await muat();
		} catch (error) { errorMessage = error instanceof Error ? error.message : `Tanggal ${mid.nama} belum dapat disimpan.`; }
	}

	async function bukaMid(mid: any) {
		if (!mid.tanggal_mulai) { errorMessage = `Isi tanggal mulai ${mid.nama} untuk membuka Mid.`; return; }
		try {
			await api(`/periode/${mid.id}`, { method: 'PUT', body: { tanggal_mulai: mid.tanggal_mulai, tanggal_selesai: mid.tanggal_selesai || '' } });
			await api(`/periode/${mid.id}/buka`, { method: 'POST', body: {} });
			notice = `${mid.nama} dibuka.`; errorMessage = ''; await muat();
		} catch (error) { errorMessage = error instanceof Error ? error.message : `${mid.nama} belum dapat dibuka.`; }
	}

	async function tutupMid(mid: any) {
		if (!mid.tanggal_selesai) { errorMessage = `Isi tanggal selesai untuk menutup ${mid.nama}.`; return; }
		try {
			await api(`/periode/${mid.id}/tutup`, { method: 'POST', body: { tanggal_selesai: mid.tanggal_selesai } });
			notice = `${mid.nama} ditutup. Data pada rentang ini tidak dapat diedit lagi.`; errorMessage = ''; await muat();
		} catch (error) { errorMessage = error instanceof Error ? error.message : `${mid.nama} belum dapat ditutup.`; }
	}

	async function aksiMid(mid: any, action: string) {
		const body: any = {};
		if (action === 'kunci') {
			const alasan = prompt(`Alasan menutup ${mid.nama} (opsional):`);
			if (alasan === null) return;
			body.alasan = alasan;
		}
		if (action === 'buka-kunci') {
			const alasan = prompt(`Alasan membuka kunci ${mid.nama}:`);
			if (!alasan?.trim()) return;
			body.alasan = alasan;
		}
		try {
			await api(`/periode/${mid.id}/${action}`, { method: 'POST', body });
			notice = `${mid.nama}: ${action === 'buka' ? 'dimulai' : action === 'kunci' ? 'ditutup' : action === 'setujui' ? 'disetujui' : 'diperbarui'}.`;
			errorMessage = ''; await muat();
		} catch (error) { errorMessage = error instanceof Error ? error.message : `Status ${mid.nama} belum dapat diubah.`; }
	}

	async function aktifkanTahun(id: string) {
		try {
			const result = await api(`/master/tahun/${id}/aktifkan`, { method: 'POST', body: {} });
			notice = result?.dari
				? `Tahun ajaran aktif. Data hafalan akhir dan acuan roling terakhir ${result.santri} santri disiapkan dari ${result.dari} (berdasarkan NIS). Kelompok dan penempatan tidak disalin.`
				: 'Tahun ajaran diaktifkan.';
			await muat();
		}
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Tahun ajaran belum dapat diaktifkan.'; }
	}
	async function tutupTahun(id: string, nama: string) {
		const catatan = prompt(`Catatan penutupan ${nama} (opsional):`) || '';
		try { await api(`/master/tahun/${id}/tutup`, { method: 'POST', body: { catatan } }); notice = 'Tahun ajaran ditutup.'; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Tahun ajaran belum dapat ditutup.'; }
	}

	async function hapusTahun(id: string, nama: string) {
		if (!confirm(`Hapus tahun ${nama}? Tindakan ini permanen dan hanya berhasil jika tahun masih kosong.`)) return;
		try {
			await api(`/master/tahun/${id}`, { method: 'DELETE' });
			notice = `Tahun ${nama} dihapus.`;
			await muat();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Tahun ajaran belum dapat dihapus.'; }
	}

	async function bukaTahun(id: string, nama: string) {
		const alasan = prompt(`Alasan membuka kembali ${nama}:`);
		if (!alasan?.trim()) return;
		try { await api(`/master/tahun/${id}/buka`, { method: 'POST', body: { alasan } }); notice = 'Tahun ajaran dibuka kembali.'; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Tahun ajaran belum dapat dibuka kembali.'; }
	}

	async function bangkitkanKalender() {
		try { const result = await api('/periode/kalender/bangkitkan', { method: 'POST', body: { dari: monthStart, sampai: monthEnd } }); notice = `${result.dibuat} hari pada kalender dibangkitkan.`; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Kalender belum dapat dibangkitkan.'; }
	}

	async function geserBulan(delta: number) {
		const [year, monthNumber] = month.split('-').map(Number);
		const next = new Date(year, monthNumber - 1 + delta, 1);
		month = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
		await muat();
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

	async function jadikanLibur() {
		try {
			await api(`/periode/kalender/${date}/ubah`, { method: 'POST', body: { action: 'libur', keterangan: calendarForm.keterangan } });
			notice = `${date} ditandai sebagai hari libur.`;
			await muat();
			await muatTanggal();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Tanggal belum dapat ditandai libur.'; }
	}

	async function buatUHQ(event: SubmitEvent) {
		event.preventDefault();
		try { await api('/uhq', { method: 'POST', body: uhqForm }); notice = 'UHQ dibuat.'; uhqForm = { id: '', periode_id: '', nama: '', tanggal_mulai: '', tanggal_selesai: '' }; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'UHQ belum dapat dibuat.'; }
	}

	async function buatKelompokUHQ(event: SubmitEvent) {
		event.preventDefault();
		try { await api(`/uhq/${selectedUhqId}/kelompok`, { method: 'POST', body: uhqGroupForm }); uhqDialog = null; uhqGroupForm = { id: '', kode: '', penguji_id: '', target_awal: '', target_akhir: '' }; notice = 'Kelompok ujian ditambahkan.'; await muatUhq(selectedUhqId); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Kelompok ujian belum dapat dibuat.'; }
	}

	async function tambahPeserta(groupId: string) {
		try { await api(`/uhq/kelompok/${groupId}/peserta`, { method: 'POST', body: participantForm }); uhqDialog = null; participantForm = { nis: '', target_awal: '', target_akhir: '', pra_uhq: '', udzur: false }; notice = 'Peserta ditambahkan.'; await muatUhq(selectedUhqId); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Peserta belum dapat ditambahkan.'; }
	}

	async function imporPesertaUHQ(event: SubmitEvent) {
		event.preventDefault();
		try { const result = await api(`/uhq/kelompok/${targetGroupId}/peserta/import`, { method: 'POST', body: { csv: uhqCsv } }); notice = `Impor selesai: ${result.valid} berhasil, ${result.galat} gagal.`; if (result.galat) unduhCsv('galat-impor-uhq.csv', result.errorCsv); uhqImportOpen = false; await muatUhq(selectedUhqId); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Impor peserta UHQ gagal.'; }
	}

	async function aksiUhq(action: string, body: any = {}) {
		try { const result = await api(`/uhq/${selectedUhqId}/${action}`, { method: 'POST', body }); notice = result ? (result.pesan || 'Status UHQ diperbarui.') : 'Status UHQ diperbarui.'; await muatUhq(selectedUhqId); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'UHQ belum dapat diperbarui.'; }
	}

	async function simpanAbsensiUhq(group: any, sesi: string, hadir: boolean) {
		if (!uhqSessions.some((item: any) => item.kode === sesi)) { errorMessage = `Sesi ${sesi} tidak aktif pada tanggal ${uhqDate}.`; return; }
		try { await api(`/uhq/kelompok/${group.id}/absensi/${uhqDate}/${sesi}`, { method: 'PUT', body: { hadir } }); notice = `Absensi kelompok ${group.kode} sesi ${sesi} tanggal ${uhqDate} tersimpan.`; await muatUhq(selectedUhqId); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Absensi UHQ belum dapat disimpan.'; }
	}

	async function simpanSetoranUjian(event: SubmitEvent) {
		event.preventDefault();
		if (!uhqSessions.some((item: any) => item.kode === examEntry.sesi)) { errorMessage = 'Sesi tidak aktif pada tanggal UHQ yang dipilih.'; return; }
		try { await api(`/uhq/peserta/${examEntry.id}/setoran`, { method: 'POST', body: { ...examEntry, tanggal: uhqDate } }); examEntry = null; notice = 'Setoran ujian tersimpan.'; await muatUhq(selectedUhqId); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Setoran ujian belum dapat disimpan.'; }
	}

	async function simpanEvaluasiUjian(event: SubmitEvent) {
		event.preventDefault();
		try { await api(`/uhq/${selectedUhqId}/evaluasi`, { method: 'POST', body: examEvaluation }); examEvaluation = { hari: 1, catatan: '' }; notice = 'Evaluasi harian tersimpan.'; await muatUhq(selectedUhqId); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Evaluasi belum dapat disimpan.'; }
	}

	async function unduhHasilUjian() {
		try { const response = await fetch(`/api/uhq/${encodeURIComponent(selectedUhqId)}/hasil/csv`); if (!response.ok) throw new Error('Hasil UHQ belum dapat diunduh.'); unduhCsv('hasil-uhq.csv', await response.text()); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Hasil UHQ belum dapat diunduh.'; }
	}

	function cetakHasilUjian() {
		if (!uhqResults.length) { errorMessage = 'Hitung hasil UHQ sebelum mencetak.'; return; }
		const escape = (value: unknown) => String(value ?? '—').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] || char);
		const pages = uhqResults.map((item) => `<article class="page"><header><strong>HASIL UJIAN HIFZH AL-QUR’AN</strong><span>${escape(uhqDetail?.nama)}</span></header><h1>${escape(item.nama)}</h1><p>NIS ${escape(item.nis)} · Kelas ${escape(item.kelas)} · Program ${escape(item.program)}</p><p>Kelompok ujian ${escape(item.kode_uji)} · Target pra-ujian ${escape(item.pra_uhq)} · ${item.udzur ? 'Udzur' : 'Tanpa udzur'}</p><table><tr><th>Nilai UHQ</th><td>${escape(item.nilai_uhq)}</td><th>Nilai proses</th><td>${escape(item.nilai_proses)}</td></tr><tr><th>Nilai gabungan</th><td>${escape(item.gabungan)}</td><th>Status</th><td>${escape(item.status)}</td></tr></table><footer>Penguji<br><br><br>________________________</footer></article>`).join('');
		const popup = window.open('', '_blank');
		if (!popup) { errorMessage = 'Jendela cetak diblokir browser.'; return; }
		popup.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Hasil UHQ</title><style>@page{size:A4;margin:18mm}body{font:12pt Arial,sans-serif;color:#1c2a23}.page{min-height:255mm;page-break-after:always;break-after:page}.page:last-child{page-break-after:auto;break-after:auto}header{display:flex;justify-content:space-between;border-bottom:2px solid #009933;padding-bottom:12px}h1{margin:48px 0 4px;font-size:22pt}table{width:100%;border-collapse:collapse;margin-top:32px}th,td{border:1px solid #9ca9a0;padding:12px;text-align:left}th{background:#f3f7f5}footer{margin:80px 0 0 55%;text-align:center}</style></head><body>${pages}</body></html>`);
		popup.document.close(); popup.focus(); popup.setTimeout(() => popup.print(), 350);
	}

	async function koreksiHasilUjian(result: any) {
		const value = prompt('Nilai UHQ baru:', String(result.nilai_uhq ?? ''));
		if (value === null || !value.trim() || !Number.isFinite(Number(value))) return;
		const alasan = prompt('Alasan koreksi:');
		if (!alasan?.trim()) return;
		try { await api(`/uhq/hasil/${result.id}`, { method: 'PUT', body: { nilai_uhq: Number(value), alasan } }); await muatUhq(selectedUhqId); notice = 'Nilai UHQ dikoreksi.'; }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Nilai UHQ belum dapat dikoreksi.'; }
	}
</script>

<div class="mb-5"><h2 class="text-xl font-semibold text-ink">{title[module]}</h2><p class="mt-1 text-sm text-muted">Atur tahun ajaran, periode, kalender efektif, dan pelaksanaan UHQ.</p></div>
{#if errorMessage}<div role="alert" class="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{errorMessage}</div>{/if}{#if notice}<div class="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>{/if}

{#if module === 'tahun'}
	<div class="grid gap-5 xl:grid-cols-2">
		<form onsubmit={buatTahun} class="rounded-2xl border border-line bg-white p-5">
			<h3 class="font-semibold text-ink">Tahun ajaran</h3>
			<div class="mt-4 grid gap-3 sm:grid-cols-2">
				<label class="text-sm font-medium">Nama tahun<input bind:value={yearForm.nama} required placeholder="2027/2028" class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label>
				<label class="text-sm font-medium">Tanggal mulai<input type="date" bind:value={yearForm.mulai} min={rentangFormTahun?.min} max={rentangFormTahun?.max} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label>
			</div>
			<Button type="submit" class="mt-4">Tambah tahun</Button>
			<div class="mt-5 space-y-2">
				{#each years as year}
					<div class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream p-3">
						<div>
							<p class="font-semibold text-ink">{year.nama}</p>
							<p class="text-xs text-muted">{year.status} · {year.jumlah_santri} santri · {year.jumlah_kelompok} kelompok · Mid disetujui {year.mid_selesai || 0}/4</p>
						</div>
						<div class="flex flex-wrap gap-2">
							{#if year.status === 'Persiapan'}<Button type="button" variant="secondary" size="sm" disabled={years.some((item) => item.status === 'Aktif')} title={years.some((item) => item.status === 'Aktif') ? 'Tutup tahun aktif terlebih dahulu.' : 'Aktifkan tahun ajaran'} onclick={() => aktifkanTahun(year.id)}>Aktifkan</Button>{/if}
							{#if user.peran.includes('super_admin') && year.status === 'Aktif'}<Button type="button" variant="secondary" size="sm" disabled={Number(year.jumlah_mid || 0) !== 4 || Number(year.mid_selesai || 0) < 4} title={Number(year.mid_selesai || 0) < 4 ? 'Tutup lalu setujui semua 4 Mid terlebih dahulu.' : 'Tutup tahun ajaran'} onclick={() => tutupTahun(year.id, year.nama)}>Tutup tahun</Button>{/if}
							{#if user.peran.includes('super_admin') && year.status === 'Ditutup'}<Button type="button" variant="secondary" size="sm" disabled={years.some((item) => item.status === 'Aktif')} title={years.some((item) => item.status === 'Aktif') ? 'Tutup tahun aktif terlebih dahulu.' : 'Buka kembali arsip tahun'} onclick={() => bukaTahun(year.id, year.nama)}>Buka kembali</Button>{/if}
							{#if user.peran.includes('super_admin') && year.status !== 'Aktif'}<Button type="button" variant="secondary" size="sm" onclick={() => hapusTahun(year.id, year.nama)}>Hapus tahun</Button>{/if}
						</div>
					</div>
				{/each}
			</div>
			<p class="mt-4 text-xs text-muted">Saat tahun baru diaktifkan, data hafalan akhir dan acuan roling terakhir santri aktif (berdasarkan NIS) disiapkan otomatis dari tahun sebelumnya. Kelompok dan penempatan tidak disalin.</p>
		</form>
		<section class="rounded-2xl border border-line bg-white p-5">
			<h3 class="font-semibold text-ink">Mid tahun ajaran aktif</h3>
			{#if berjalan?.tahun}
				<p class="mt-2 text-sm text-muted">Tahun ajaran <strong class="text-ink">{berjalan.tahun.nama}</strong> · {berjalan.tahun.status}. Empat Mid di bawah otomatis masuk ke tahun ini: Mid 1–2 = Semester 1, Mid 3–4 = Semester 2.</p>
				<p class="mt-2 text-xs text-muted">Mid aktif: <strong class="text-ink">{berjalan.aktif?.nama || "belum ada"}</strong>. Kegiatan berjalan pada rentang tanggal Mid yang dibuka.</p>
				<p class="mt-1 text-xs text-muted">Mid berikutnya hanya dapat dibuka setelah Mid sebelumnya ditutup dan disetujui. Setelah disetujui, data hanya dapat dilihat. Tanggal Mid dan kalender wajib berada dalam dua tahun kalender tahun ajaran ini.</p>
			{:else}
				<p class="mt-2 text-sm text-muted">Belum ada tahun ajaran aktif. Buat tahun ajaran di sebelah, lalu klik <strong>Aktifkan</strong> agar 4 Mid otomatis disiapkan.</p>
			{/if}
		</section>
	</div>
	<section class="mt-5 rounded-2xl border border-line bg-white p-5">
		<div class="mb-4 flex flex-wrap items-end justify-between gap-3">
			<div><h3 class="font-semibold text-ink">Periode Mid</h3><p class="mt-1 text-xs text-muted">{berjalan?.tahun ? "Tahun ajaran " + berjalan.tahun.nama : "Aktifkan tahun ajaran untuk menyiapkan Mid 1–4."}</p></div>
			{#if berjalan?.aktif}<span class="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">Mid aktif: {berjalan.aktif.nama}</span>{:else}<span class="rounded-full bg-cream px-3 py-1 text-xs text-muted">Belum ada Mid aktif</span>{/if}
		</div>
		{#if !berjalan?.tahun}
			<p class="rounded-xl bg-cream p-4 text-sm text-muted">Belum ada tahun ajaran aktif. Buat dan aktifkan tahun ajaran terlebih dahulu.</p>
		{:else}
			<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
				{#each berjalan.mids as mid, index}
					{@const sebelumnya = index > 0 ? berjalan.mids[index - 1] : null}
					{@const sesudah = berjalan.mids.slice(index + 1).find((item: any) => item.status !== "rencana")}
					{@const urutanTerkunci = Boolean(sebelumnya && sebelumnya.status !== "disetujui")}
					{@const batasMid = rentangNama(mid.tahun_ajaran)}
					<article class={"min-w-0 rounded-xl border p-4 " + (mid.status === "terbuka" ? "border-leaf bg-leaf/5" : "border-line")}>
								<div class="flex flex-wrap items-start justify-between gap-2">
									<div><h5 class="font-semibold text-ink">{mid.nama}</h5><p class="mt-1 text-xs text-muted">Semester {mid.semester} · {berjalan.tahun.nama}</p></div>
									<span class={"rounded-full px-2.5 py-1 text-[11px] font-semibold " + (mid.status === "terbuka" ? "bg-emerald-100 text-emerald-800" : mid.status === "terkunci" ? "bg-amber-100 text-amber-800" : mid.status === "disetujui" ? "bg-sky-100 text-sky-800" : "bg-cream text-muted")}>{labelStatusMid[mid.status] || mid.status}</span>
								</div>
								<div class="mt-3 grid gap-2">
									<label class="text-xs font-medium text-muted">Mulai<input type="date" bind:value={mid.tanggal_mulai} min={batasMid?.min} max={batasMid?.max} disabled={mid.status !== "rencana"} class="mt-1 w-full rounded-lg border border-line px-2.5 py-2 text-sm text-ink disabled:bg-sand" /></label>
									<label class="text-xs font-medium text-muted">Selesai<input type="date" bind:value={mid.tanggal_selesai} min={batasMid?.min} max={batasMid?.max} disabled={mid.status !== "rencana" && mid.status !== "terbuka"} class="mt-1 w-full rounded-lg border border-line px-2.5 py-2 text-sm text-ink disabled:bg-sand" /></label>
								</div>
								<div class="mt-3 flex flex-wrap gap-2">
									{#if mid.status === "rencana"}
										<button type="button" onclick={() => simpanTanggalMid(mid)} class="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold">Simpan tanggal</button>
										<Button type="button" size="sm" onclick={() => bukaMid(mid)} disabled={!mid.tanggal_mulai || urutanTerkunci} title={urutanTerkunci ? `Tutup lalu setujui ${sebelumnya?.nama} terlebih dahulu.` : 'Buka Mid'}>Buka Mid</Button>
										{#if urutanTerkunci}<span class="w-full text-[11px] text-amber-700">Tutup lalu setujui {sebelumnya?.nama} terlebih dahulu.</span>{/if}
									{:else if mid.status === "terbuka"}
										{#if user.peran.some((role: string) => ["admin", "super_admin"].includes(role))}
											<button type="button" onclick={() => tutupMid(mid)} disabled={!mid.tanggal_selesai} class="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">Tutup Mid</button>
										{:else}
											<span class="text-xs text-muted">Isi tanggal selesai, lalu minta Admin/Super Admin menutup Mid ini.</span>
										{/if}
									{:else if mid.status === "terkunci"}
										{#if user.peran.some((role: string) => ["admin", "super_admin"].includes(role))}
											<button type="button" onclick={() => aksiMid(mid, "buka-kunci")} disabled={Boolean(sesudah)} title={sesudah ? `${sesudah.nama} sudah dimulai; urutan Mid harus berurutan.` : 'Buka kunci'} class="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40">Buka kunci</button>
											<Button type="button" size="sm" onclick={() => aksiMid(mid, "setujui")}>Setujui</Button>
										{:else}
											<span class="text-xs text-muted">Mid ditutup. Minta Admin/Super Admin membuka kunci untuk mengedit.</span>
										{/if}
									{:else if mid.status === "disetujui"}
										<span class="text-xs text-muted">Sudah disetujui — data hanya dapat dilihat.</span>
									{/if}
								</div>
								<p class="mt-2 text-[11px] text-muted">{mid.tanggal_mulai ? (mid.tanggal_selesai ? mid.tanggal_mulai + " – " + mid.tanggal_selesai : "Sejak " + mid.tanggal_mulai + " (belum ditutup)") : "Tanggal mulai belum diatur."}</p>
							</article>
				{/each}
			</div>
		{/if}
	</section>
	<section class="mt-5 overflow-hidden rounded-2xl border border-line bg-white">
		<div class="border-b border-line px-5 py-4">
			<h3 class="font-semibold text-ink">Kalender pendidikan</h3>
			<p class="mt-1 text-xs text-muted">Pilih tanggal untuk melihat jadwal dan mengatur sesi. Kalender mengikuti rentang Mid.</p>
		</div>
		<div class="grid gap-4 p-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,.8fr)] lg:p-5">
			<div class="min-w-0">
				<div class="mb-3 flex items-center justify-center gap-2">
					<button type="button" aria-label="Bulan sebelumnya" onclick={() => geserBulan(-1)} class="month-nav">‹</button>
					<label class="month-picker-label" title="Pilih bulan">
						<strong class="min-w-36 text-center capitalize text-ink">{monthLabel || 'Pilih bulan'}</strong>
						<input aria-label="Pilih bulan" type="month" bind:value={month} onchange={() => { if (month) void muat(); }} class="month-picker-input" />
					</label>
					<button type="button" aria-label="Bulan berikutnya" onclick={() => geserBulan(1)} class="month-nav">›</button>
				</div>
				<div class="calendar-grid calendar-weekdays">{#each dayNames as dayName}<div>{dayName.slice(0, 3)}</div>{/each}</div>
				<div class="calendar-grid calendar-days">
					{#each calendarCells as dayDate}
						{#if dayDate}
							{@const dayRecord = calendar.find((item) => item.tanggal === dayDate)}
							<button type="button" aria-label={dayNameForDate(dayDate)} aria-pressed={dayDate === date} title={dayRecord?.keterangan || dayNameForDate(dayDate)} onclick={async () => { date = dayDate; await muatTanggal(); }} class={"calendar-day " + (dayDate === date ? "selected" : "") + (dayRecord?.efektif ? " effective" : "") + (dayRecord?.sumber === "manual" ? " manual" : "")}>
								<span class="calendar-day-number">{Number(dayDate.slice(-2))}</span>
								{#if dayRecord?.efektif}
									<span class="calendar-day-sessions">{#each [['pagi','P'],['sore','S'],['malam','M']] as [id,label]}{#if Number(dayRecord['sesi_' + id])}<i>{label}</i>{/if}{/each}</span>
								{:else if dayRecord}<span class="calendar-day-holiday">Libur</span>{/if}
								{#if dayRecord?.sumber === 'manual'}<span class="calendar-manual-dot" aria-label="Diatur manual"></span>{/if}
							</button>
						{:else}<div class="calendar-empty" aria-hidden="true"></div>{/if}
					{/each}
				</div>
				<div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted">
					<span><i class="legend-dot effective-dot"></i>Hari efektif</span>
					<span><i class="legend-dot holiday-dot"></i>Libur</span>
					<span><i class="legend-dot manual-dot"></i>Diatur manual</span>
					<span>P / S / M = pagi / sore / malam</span>
				</div>
			</div>

			<form onsubmit={simpanTanggal} class="calendar-editor">
				<div class="mb-4 flex items-start justify-between gap-3">
					<div><p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Tanggal dipilih</p><h4 class="mt-1 text-lg font-semibold text-ink">{date}</h4></div>
					<span class={"calendar-status " + (calendarSelected?.sumber === "manual" ? "manual-status" : calendarSelected?.efektif ? "active-status" : "neutral-status")}>{calendarSelected?.sumber === "manual" ? "Manual" : calendarSelected?.efektif ? "Efektif" : calendarSelected ? "Libur" : "Otomatis"}</span>
				</div>
				<label class="block text-xs font-medium text-muted">Tanggal<input type="date" bind:value={date} min={rentangAktif?.min} max={rentangAktif?.max} onchange={muatTanggal} class="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-ink" /></label>
				<fieldset class="mt-4">
					<legend class="text-xs font-semibold text-ink">Sesi pada tanggal ini</legend>
					<div class="mt-2 grid grid-cols-3 gap-2">
						{#each [['sesi_pagi','Pagi'],['sesi_sore','Sore'],['sesi_malam','Malam']] as [key,label]}
							<label class="session-choice"><input type="checkbox" bind:checked={calendarForm[key]} /><span>{label}</span></label>
						{/each}
					</div>
				</fieldset>
				<label class="mt-4 block text-xs font-medium text-muted">Keterangan<input bind:value={calendarForm.keterangan} placeholder="Contoh: kegiatan khusus" class="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-ink" /></label>
				<div class="mt-4 grid grid-cols-2 gap-2">
					<Button type="submit" size="sm">Simpan jadwal</Button>
					<button type="button" onclick={aturTanggalOtomatis} class="rounded-lg border border-line bg-white px-3 py-2.5 text-xs font-semibold text-ink">Jadwal otomatis</button>
				</div>
				<button type="button" onclick={jadikanLibur} class="mt-2 w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700">Tandai sebagai libur</button>
				<p class="mt-3 text-[10px] leading-5 text-muted">Jadwal otomatis mengikuti pengaturan sesi mingguan. Pilihan manual hanya mengubah tanggal terpilih.</p>
			</form>
		</div>
	</section>
{/if}

{#if module === 'uhq'}
	<div class="grid gap-5 xl:grid-cols-[minmax(320px,.65fr)_minmax(0,1.35fr)]">
		<section class="rounded-2xl border border-line bg-white p-5">{#if sekretaris}<h3 class="font-semibold text-ink">Buat UHQ</h3><form onsubmit={buatUHQ} class="mt-4 space-y-3"><label class="block text-sm font-medium">ID UHQ<input bind:value={uhqForm.id} required placeholder="UHQ-2027-M1" class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="block text-sm font-medium">Periode<select bind:value={uhqForm.periode_id} required class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih periode</option>{#each periods as period}<option value={period.id}>{period.nama}</option>{/each}</select></label><label class="block text-sm font-medium">Nama UHQ<input bind:value={uhqForm.nama} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><div class="grid grid-cols-2 gap-3"><label class="text-sm font-medium">Mulai<input type="date" bind:value={uhqForm.tanggal_mulai} class="mt-1.5 w-full rounded-xl border border-line px-2 py-2.5" /></label><label class="text-sm font-medium">Selesai<input type="date" bind:value={uhqForm.tanggal_selesai} class="mt-1.5 w-full rounded-xl border border-line px-2 py-2.5" /></label></div><Button type="submit" class="w-full">Buat UHQ</Button></form>{/if}<div class="mt-5 space-y-2">{#each uhqList as item}<Button variant={selectedUhqId === item.id ? 'solid' : 'secondary'} class="w-full justify-start text-left" onclick={() => muatUhq(item.id)}><span class="block font-semibold">{item.nama}</span><span class="mt-1 block text-xs opacity-75">{item.id} · {item.status} · {item.nama_periode}</span></Button>{:else}<p class="rounded-xl bg-cream p-4 text-sm text-muted">Belum ada UHQ.</p>{/each}</div></section>
		{#if uhqDetail}
			<section class="space-y-4"><div class="rounded-2xl border border-line bg-white p-5"><div class="flex flex-wrap items-start justify-between gap-4"><div><p class="text-[11px] font-bold uppercase tracking-wide text-muted">{uhqDetail.id} · {uhqDetail.status}</p><h3 class="mt-2 text-xl font-semibold text-ink">{uhqDetail.nama}</h3><p class="mt-1 text-sm text-muted">{uhqDetail.tanggal_mulai || '—'} – {uhqDetail.tanggal_selesai || '—'}</p></div><div class="flex flex-wrap gap-2"><button type="button" onclick={unduhHasilUjian} class="rounded-lg border border-line px-3 py-2 text-xs font-semibold">Unduh CSV hasil</button>{#if sekretaris}<button onclick={() => aksiUhq('hitung')} class="rounded-lg border border-line px-3 py-2 text-xs font-semibold">Hitung hasil</button><Button size="sm" onclick={() => aksiUhq('finalkan')} disabled={uhqDetail.status === 'final'}>Finalkan</Button>{/if}{#if uhqDetail.status === 'final' && admin}<button onclick={() => { const alasan = prompt('Alasan membuka final:'); if (alasan) aksiUhq('buka-final', { alasan }); }} class="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">Buka final</button>{/if}</div></div><div class="mt-4 grid gap-3 sm:grid-cols-3"><div class="rounded-xl bg-cream p-3"><span class="text-xs text-muted">Kelompok</span><strong class="mt-1 block text-xl">{uhqDetail.kelompok?.length || 0}</strong></div><div class="rounded-xl bg-cream p-3"><span class="text-xs text-muted">Peserta</span><strong class="mt-1 block text-xl">{uhqDetail.kelompok?.reduce((n: number, group: any) => n + (group.peserta?.length || 0), 0) || 0}</strong></div><div class="rounded-xl bg-cream p-3"><span class="text-xs text-muted">Hasil</span><strong class="mt-1 block text-xl">{uhqResults.length}</strong></div></div></div>
				<section class="rounded-2xl border border-line bg-white p-5">
					<div class="flex flex-wrap items-end justify-between gap-3">
						<div><h4 class="font-semibold text-ink">Laporan harian UHQ</h4><p class="mt-1 text-xs text-muted">Absensi dan setoran mengikuti sesi yang aktif pada tanggal pelaksanaan.</p></div>
						<div class="flex flex-wrap items-end gap-2">
							<label class="text-xs font-medium text-muted">Tanggal<input type="date" bind:value={uhqDate} min={uhqDetail.tanggal_mulai || undefined} max={uhqDetail.tanggal_selesai || undefined} onchange={muatLaporanUhq} class="mt-1 block rounded-lg border border-line px-3 py-2 text-sm text-ink" /></label>
							<button type="button" onclick={cetakHasilUjian} disabled={!uhqResults.length} class="rounded-lg border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50">Cetak hasil · satu peserta per lembar</button>
						</div>
					</div>
					<p class="mt-3 text-xs text-muted">{#if uhqSessions.length}Sesi aktif: {uhqSessions.map((item: any) => item.kode === 'P' ? 'Pagi' : item.kode === 'S' ? 'Sore' : 'Malam').join(', ')}{:else}Tidak ada sesi aktif pada tanggal ini; absensi dan setoran tidak dapat dicatat.{/if}</p>
					<div class="mt-4 overflow-x-auto">
						<table class="w-full min-w-[560px] text-left text-sm">
							<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-3 py-2">Kelompok</th><th class="px-3 py-2">Peserta</th>{#each uhqSessions as sesi}<th class="px-3 py-2">{sesi.kode}</th>{/each}</tr></thead>
							<tbody class="divide-y divide-line">
								{#each dailyReport?.kelompok || [] as item}
									<tr><td class="px-3 py-2 font-semibold">{item.kode}</td><td class="px-3 py-2">{item.peserta}</td>
										{#each uhqSessions as sesi}{@const absensi = item.absensi.find((record: any) => record.sesi === sesi.kode)}<td class="px-3 py-2">{absensi ? (Number(absensi.hadir) ? 'Hadir' : 'Absen') : 'Belum diisi'}</td>{/each}
									</tr>
								{:else}<tr><td colspan={2 + uhqSessions.length} class="p-5 text-center text-muted">Belum ada kelompok untuk UHQ ini.</td></tr>{/each}
							</tbody>
						</table>
					</div>
					<div class="mt-4 overflow-x-auto">
						<table class="w-full min-w-[740px] text-left text-sm">
							<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-3 py-2">Kelompok</th><th class="px-3 py-2">Santri</th><th class="px-3 py-2">Sesi</th><th class="px-3 py-2">Jenis</th><th class="px-3 py-2">Halaman</th><th class="px-3 py-2">Rt</th></tr></thead>
							<tbody class="divide-y divide-line">
								{#each dailyReport?.setoran || [] as entry}
									<tr><td class="px-3 py-2">{entry.kode_kelompok}</td><td class="px-3 py-2">{entry.nama}<span class="block text-xs text-muted">{entry.nis}</span></td><td class="px-3 py-2">{entry.sesi}</td><td class="px-3 py-2">{entry.jenis}</td><td class="px-3 py-2">{entry.halaman_dari ?? '—'}–{entry.halaman_sampai ?? '—'}</td><td class="px-3 py-2">{entry.rt}</td></tr>
								{:else}<tr><td colspan="6" class="p-5 text-center text-muted">Belum ada setoran pada tanggal ini.</td></tr>{/each}
							</tbody>
						</table>
					</div>
				</section>
				<div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white p-5"><div><h4 class="font-semibold text-ink">Kelompok ujian</h4><p class="mt-1 text-xs text-muted">Kelola kelompok dan peserta melalui formulir.</p></div>{#if sekretaris}<Button type="button" size="sm" onclick={() => { uhqGroupForm = { id: `UK-${Date.now()}`, kode: '', penguji_id: '', target_awal: '30.1', target_akhir: '30.20' }; uhqDialog = 'group'; }}>+ Kelompok</Button>{/if}</div>
				{#each uhqDetail.kelompok || [] as group}<section class="rounded-2xl border border-line bg-white p-5"><div class="flex flex-wrap items-center justify-between gap-3"><div><h4 class="font-semibold text-ink">Kelompok {group.kode}</h4><p class="mt-1 text-xs text-muted">Penguji: {group.nama_penguji || 'Belum ditentukan'} · Target {group.target_awal || '—'} sampai {group.target_akhir || '—'}</p></div>{#if sekretaris}<button type="button" onclick={() => { targetGroupId = group.id; participantForm = { nis: '', target_awal: group.target_awal || '', target_akhir: group.target_akhir || '', pra_uhq: '', udzur: false }; uhqDialog = 'participant'; }} class="rounded-lg border border-line px-3 py-2 text-xs font-semibold">+ Peserta</button>{/if}</div><div class="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3"><span class="mr-1 text-xs font-semibold text-muted">Absensi sesi:</span>{#each [["P","Pagi"],["S","Sore"],["M","Malam"]] as [sesi,label]}{@const record = (group.absensi || []).find((item: any) => item.sesi === sesi)}<span class="text-xs">{label}:</span><button type="button" onclick={() => simpanAbsensiUhq(group, sesi, true)} class={`rounded-md px-2 py-1 text-xs ${record?.hadir ? "bg-emerald-100 text-emerald-800" : "border border-line"}`}>Hadir</button><button type="button" onclick={() => simpanAbsensiUhq(group, sesi, false)} class={`rounded-md px-2 py-1 text-xs ${record && !record.hadir ? "bg-rose-100 text-rose-800" : "border border-line"}`}>Absen</button>{/each}</div>{#if sekretaris}<button type="button" onclick={() => { targetGroupId = group.id; uhqCsv = "NIS;TargetAwal;TargetAkhir;PraUHQ;Udzur\n"; uhqImportOpen = true; }} class="mt-3 rounded-lg border border-line px-3 py-2 text-xs font-semibold">Impor peserta CSV</button>{/if}<div class="mt-4 overflow-x-auto"><table class="w-full min-w-[620px] text-left text-xs"><thead class="bg-cream uppercase text-muted"><tr><th class="px-3 py-2">NIS</th><th class="px-3 py-2">Nama</th><th class="px-3 py-2">Pra UHQ</th><th class="px-3 py-2">Target</th><th class="px-3 py-2">Hasil</th><th class="px-3 py-2">Aksi</th></tr></thead><tbody class="divide-y divide-line">{#each group.peserta || [] as student}<tr><td class="px-3 py-2">{student.nis}</td><td class="px-3 py-2">{student.nama}</td><td class="px-3 py-2">{student.pra_uhq}</td><td class="px-3 py-2">{student.target_awal} – {student.target_akhir}</td><td class="px-3 py-2">{student.status || 'Belum dihitung'}</td><td class="px-3 py-2">{#if user.peran.some((role: string) => ['admin','super_admin'].includes(role)) && uhqResults.find((result) => result.nis === student.nis)}<button type="button" onclick={() => koreksiHasilUjian(uhqResults.find((result) => result.nis === student.nis))} class="mr-2 rounded-lg border border-line px-3 py-2 text-xs">Koreksi</button>{/if}{#if user.peran.some((role: string) => ['operator','sekretaris','admin','super_admin'].includes(role))}<Button type="button" size="sm" onclick={() => examEntry = { id: student.id, nama: student.nama, sesi: 'P', jenis: 'Ujian', a: 'A', b: 'A', c: 'A', halaman_dari: '', halaman_sampai: '' }}>+ Setoran</Button>{/if}</td></tr>{:else}<tr><td colspan="6" class="p-4 text-center text-muted">Belum ada peserta pada kelompok ini.</td></tr>{/each}</tbody></table></div></section>{/each}
				<form onsubmit={simpanEvaluasiUjian} class="rounded-2xl border border-line bg-white p-5"><h4 class="font-semibold">Evaluasi harian (3 kali)</h4><div class="mt-3 grid gap-3 sm:grid-cols-2"><label class="text-sm">Hari ke<input type="number" min="1" max="3" bind:value={examEvaluation.hari} required class="mt-1 block w-full rounded-lg border border-line px-3 py-2" /></label><label class="text-sm">Catatan<input bind:value={examEvaluation.catatan} required class="mt-1 block w-full rounded-lg border border-line px-3 py-2" /></label></div><Button type="submit" size="sm" class="mt-3">Simpan evaluasi</Button>{#each uhqDetail.evaluasi || [] as item}<p class="mt-2 text-sm">Hari {item.hari}: {item.catatan}</p>{/each}</form>
			</section>
		{:else}<section class="grid min-h-96 place-items-center rounded-2xl border border-line bg-white p-8 text-center text-sm text-muted">{loading ? 'Memuat UHQ…' : 'Pilih UHQ untuk mengelola kelompok dan peserta.'}</section>{/if}
	</div>
{/if}

{#if uhqDialog}<div role="dialog" aria-modal="true" aria-label={uhqDialog === 'group' ? 'Tambah kelompok ujian' : 'Tambah peserta'} tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4"><form onsubmit={uhqDialog === 'group' ? buatKelompokUHQ : (event) => { event.preventDefault(); tambahPeserta(targetGroupId); }} class="dialog-panel max-h-[90dvh] w-full max-w-2xl overflow-auto rounded-2xl bg-white p-5"><button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => uhqDialog = null}>×</button><div class="flex items-center justify-between"><h3 class="text-lg font-semibold">{uhqDialog === 'group' ? 'Tambah kelompok ujian' : 'Tambah peserta'}</h3></div>{#if errorMessage}<p role="alert" class="mt-3 text-sm text-rose-700">{errorMessage}</p>{/if}{#if uhqDialog === 'group'}<div class="mt-4 grid gap-3 sm:grid-cols-2"><label class="text-sm">ID kelompok<input bind:value={uhqGroupForm.id} required class="exam-field" /></label><label class="text-sm">Kode<input bind:value={uhqGroupForm.kode} required class="exam-field" /></label><label class="text-sm">Penguji<select bind:value={uhqGroupForm.penguji_id} class="exam-field"><option value="">Pilih penguji</option>{#each people as person}<option value={person.id}>{person.nama}</option>{/each}</select></label><label class="text-sm">Target awal<input bind:value={uhqGroupForm.target_awal} class="exam-field" /></label><label class="text-sm">Target akhir<input bind:value={uhqGroupForm.target_akhir} class="exam-field" /></label></div>{:else}<div class="mt-4 grid gap-3 sm:grid-cols-2"><label class="text-sm">Santri<select bind:value={participantForm.nis} required class="exam-field"><option value="">Pilih santri</option>{#each students as student}<option value={student.nis}>{student.nis} · {student.nama}</option>{/each}</select></label><label class="text-sm">Pra UHQ<select bind:value={participantForm.pra_uhq} class="exam-field"><option value="">Otomatis</option><option>Selesai</option><option>Belum Rolling</option><option>Belum Target</option></select></label><label class="text-sm">Target awal<input bind:value={participantForm.target_awal} class="exam-field" /></label><label class="text-sm">Target akhir<input bind:value={participantForm.target_akhir} class="exam-field" /></label><label class="flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={participantForm.udzur} class="accent-leaf" />Udzur</label></div>{/if}<div class="mt-5 flex justify-end gap-2"><button type="button" onclick={() => uhqDialog = null} class="rounded-lg border border-line px-3 py-2 text-sm">Batal</button><Button type="submit" size="sm">Simpan</Button></div></form></div>{/if}
{#if uhqImportOpen}<div role="dialog" aria-modal="true" aria-label="Impor peserta UHQ" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4"><form onsubmit={imporPesertaUHQ} class="dialog-panel w-full max-w-2xl rounded-2xl bg-white p-5"><button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => uhqImportOpen = false}>×</button><h3 class="text-lg font-semibold">Impor peserta UHQ</h3><p class="mt-1 text-sm text-muted">Format kolom: NIS;TargetAwal;TargetAkhir;PraUHQ;Udzur. Baris gagal akan diunduh sebagai CSV.</p><textarea bind:value={uhqCsv} rows="12" class="mt-3 w-full rounded-lg border border-line p-3 font-mono text-xs"></textarea><div class="mt-4 flex justify-end gap-2"><Button type="submit" size="sm">Impor</Button></div></form></div>{/if}
{#if examEntry}<div role="dialog" aria-modal="true" aria-label="Setoran UHQ" tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4"><form onsubmit={simpanSetoranUjian} class="dialog-panel max-h-[90dvh] w-full max-w-xl overflow-auto rounded-xl bg-white p-5"><button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => examEntry = null}>×</button><h3 class="font-semibold">Setoran UHQ - {examEntry.nama}</h3>{#if errorMessage}<p role="alert" class="mt-3 text-sm text-rose-700">{errorMessage}</p>{/if}<div class="mt-4 grid gap-3 sm:grid-cols-2"><label class="text-sm">Sesi<select bind:value={examEntry.sesi} class="exam-field"><option value="P">Pagi</option><option value="S">Sore</option><option value="M">Malam</option></select></label><label class="text-sm">Jenis<select bind:value={examEntry.jenis} class="exam-field"><option>Ujian</option><option>Latihan</option></select></label>{#each [['a','Kelancaran'],['b','Fashohah'],['c','Tajwid']] as [key,label]}<label class="text-sm">{label}<select bind:value={examEntry[key]} class="exam-field"><option>A</option><option>B</option><option>C</option></select></label>{/each}<label class="text-sm">Halaman dari<input bind:value={examEntry.halaman_dari} class="exam-field" /></label><label class="text-sm">Halaman sampai<input bind:value={examEntry.halaman_sampai} class="exam-field" /></label></div><div class="mt-4 flex justify-end gap-2"><Button type="submit" size="sm">Simpan</Button></div></form></div>{/if}
<style>
	.exam-field { display:block; width:100%; margin-top:4px; padding:8px 12px; border:1px solid var(--color-line); border-radius:8px; background:var(--color-paper); }
	.month-nav { display:grid; place-items:center; width:32px; height:32px; border:1px solid var(--color-line); border-radius:8px; background:var(--color-paper); color:var(--color-ink); font-size:20px; line-height:1; }
	.month-nav:hover { background:var(--color-cream); }
	.month-picker-label { position:relative; display:inline-flex; align-items:center; justify-content:center; min-width:10rem; padding:6px 10px; border-radius:8px; cursor:pointer; }
	.month-picker-label:hover { background:var(--color-cream); }
	.month-picker-input { position:absolute; inset:0; width:100%; height:100%; opacity:0; cursor:pointer; }
	.calendar-grid { display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); gap:4px; }
	.calendar-weekdays { margin-bottom:4px; color:var(--color-muted); text-align:center; font-size:9px; font-weight:700; text-transform:uppercase; letter-spacing:.04em; }
	.calendar-weekdays > div { padding:7px 2px; }
	.calendar-day,.calendar-empty { position:relative; min-width:0; min-height:56px; padding:6px; border:1px solid transparent; border-radius:8px; }
	.calendar-day { display:flex; flex-direction:column; align-items:flex-start; gap:5px; background:var(--color-paper); color:var(--color-ink); text-align:left; transition:background .12s,border-color .12s,box-shadow .12s; }
	.calendar-day:hover { border-color:#cfe5d8; background:#f6faf7; }
	.calendar-day.effective { background:#f0f8f3; }
	.calendar-day.manual { background:#fff8e9; }
	.calendar-day.selected { border-color:var(--color-leaf); box-shadow:0 0 0 1px var(--color-leaf); }
	.calendar-day-number { font-size:11px; font-weight:650; line-height:1; }
	.calendar-day-sessions { display:flex; flex-wrap:wrap; gap:2px; }
	.calendar-day-sessions i { display:grid; place-items:center; min-width:15px; height:14px; padding:0 3px; border-radius:4px; background:#dcefe4; color:#27744f; font-size:8px; font-style:normal; font-weight:700; line-height:1; }
	.calendar-day-holiday { color:var(--color-muted); font-size:8px; }
	.calendar-manual-dot { position:absolute; top:5px; right:5px; width:5px; height:5px; border-radius:50%; background:#d9942d; }
	.calendar-editor { align-self:stretch; padding:15px; border:1px solid var(--color-line); border-radius:10px; background:#fbfdfb; }
	.calendar-status { padding:4px 8px; border-radius:999px; font-size:9px; font-weight:700; }
	.active-status { background:#e4f4ea; color:#27744f; }
	.manual-status { background:#fff0d4; color:#9b641a; }
	.neutral-status { background:var(--color-cream); color:var(--color-muted); }
	.session-choice { display:flex; align-items:center; gap:6px; min-height:34px; padding:6px 8px; border:1px solid var(--color-line); border-radius:7px; background:var(--color-paper); color:var(--color-ink); font-size:10px; }
	.session-choice input { accent-color:var(--color-leaf); }
	.legend-dot { display:inline-block; width:7px; height:7px; margin-right:4px; border-radius:50%; }
	.effective-dot { background:#6bb889; }
	.holiday-dot { background:#c7d0ca; }
	.manual-dot { background:#d9942d; }
	@media (max-width:640px) {
		.calendar-day,.calendar-empty { min-height:44px; padding:4px; }
		.calendar-day-sessions i { min-width:13px; height:12px; font-size:7px; }
		.month-input { width:118px; }
		.calendar-editor { padding:12px; }
	}
</style>
