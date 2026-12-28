<script lang="ts">
	import { onMount } from 'svelte';
	import { api, unduhCsv } from '#lib/api.js';
	import Button from '../ui/Button.svelte';
	import DateField from '../ui/DateField.svelte';
	import SkeletonTabel from '../ui/SkeletonTabel.svelte';
	import { formatBulan, formatTanggal } from '#lib/tanggal.js';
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
	let monthPickerOpen = $state(false);
	let pickerYear = $state(new Date().getFullYear());
	let monthBtnEl = $state<HTMLButtonElement | null>(null);
	let pickerStyle = $state('');
	let tanggalDitandai = $state('');
	let loading = $state(true);
	let errorMessage = $state('');
	let notice = $state('');
	let yearForm = $state<any>({ nama: '', mulai: '' });
	let yearFormOpen = $state(false);
	let hapusTahunTarget = $state<any>(null);
	let hapusTahunKonfirmasi = $state('');
	let hapusTahunBusy = $state(false);
	let hapusTahunError = $state('');
	let berjalan = $state<any>(null);
	let selectedYearId = $state('');
	let yearMidRows = $state<any[]>([]);
	let yearMidLoading = $state(false);
	let yearDialogOpen = $state(false);
	let midTabId = $state('');
	let mulaiMidInput = $state(1);
	let mulaiMidBusy = $state(false);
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
	let dayDialogOpen = $state(false);
	let calendarManageOpen = $state(false);
	let rangeForm = $state<any>({ dari: '', sampai: '', keterangan: '' });
	const title: Record<string, string> = { tahun: 'Periode dan Kalender', uhq: 'Ujian Hifdz Al-Qur’an' };
	const sekretaris = $derived(user.peran.some((role: string) => ['sekretaris', 'admin', 'super_admin'].includes(role)));
	const admin = $derived(user.peran.some((role: string) => ['admin', 'super_admin'].includes(role)));
	const dayNames = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
	const namaBulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
	const hariIni = $derived.by(() => {
		const sekarang = new Date();
		return `${sekarang.getFullYear()}-${String(sekarang.getMonth() + 1).padStart(2, '0')}-${String(sekarang.getDate()).padStart(2, '0')}`;
	});
	const monthSafe = $derived(/^\d{4}-\d{2}$/.test(month) ? month : new Date().toISOString().slice(0, 7));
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
		return formatTanggal(value);
	}
	const monthLabel = $derived(formatBulan(monthSafe));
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
	const jumlahHariRentang = $derived.by(() => {
		const dari = String(rangeForm.dari || '');
		const sampai = String(rangeForm.sampai || '');
		if (!/^\d{4}-\d{2}-\d{2}$/.test(dari) || !/^\d{4}-\d{2}-\d{2}$/.test(sampai) || dari > sampai) return 0;
		return Math.round((Date.parse(`${sampai}T00:00:00Z`) - Date.parse(`${dari}T00:00:00Z`)) / 86400000) + 1;
	});
	const selectedYear = $derived(years.find((year) => year.id === selectedYearId) || null);
	const selectedYearIsActive = $derived(selectedYear?.status === 'Aktif');
	const selectedMidAktif = $derived(yearMidRows.find((mid) => mid.status === 'terbuka') || null);
	const mulaiMidTerpilih = $derived(Math.min(4, Math.max(1, Number(selectedYear?.mulai_mid) || 1)));
	const titikMulaiTerkunci = $derived(
		mulaiMidTerpilih > 1
		&& yearMidRows.some((mid) => Number(mid.urutan) >= mulaiMidTerpilih && mid.status !== 'rencana')
	);
	const mulaiMidTargetValid = $derived(
		!titikMulaiTerkunci
		&& [1, 2, 3, 4].includes(Number(mulaiMidInput))
		&& yearMidRows.length > 0
		&& yearMidRows.filter((mid) => Number(mid.urutan) >= Number(mulaiMidInput)).every((mid) => mid.status === 'rencana')
	);

	onMount(() => { void muat(); });

	async function muat() {
		loading = true; errorMessage = '';
		try {
			if (module === 'tahun') {
				[years, berjalan] = await Promise.all([api('/master/tahun'), api('/periode/berjalan')]);
				if (!/^\d{4}-\d{2}$/.test(month)) month = monthSafe;
				calendar = await api(`/periode/kalender/list?dari=${monthStart}&sampai=${monthEnd}`);
				if (selectedYearId && years.some((year) => year.id === selectedYearId)) await muatMidTahun(selectedYearId);
				else if (selectedYearId) { selectedYearId = ''; yearMidRows = []; }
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
		try { await api('/master/tahun', { method: 'POST', body: yearForm }); notice = 'Tahun ajaran dibuat.'; yearForm = { nama: '', mulai: '' }; yearFormOpen = false; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Tahun ajaran belum dapat dibuat.'; }
	}

	/** Muat daftar Mid untuk satu tahun ajaran (dipakai saat kartu tahun dibuka). */
	async function muatMidTahun(tahunId: string) {
		if (!tahunId) { yearMidRows = []; return; }
		yearMidLoading = true;
		try {
			const list = await api(`/periode?tahun=${encodeURIComponent(tahunId)}`);
			yearMidRows = (list || [])
				.filter((item: any) => item.jenis === 'mid')
				.sort((a: any, b: any) => Number(a.urutan) - Number(b.urutan))
				.map((item: any) => ({ ...item, semester: Number(item.urutan) <= 2 ? 1 : 2 }));
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Periode Mid belum dapat dimuat.';
		} finally {
			yearMidLoading = false;
		}
	}

	/** Buka dialog pengelolaan Mid untuk satu tahun ajaran. */
	async function bukaDialogTahun(year: any) {
		selectedYearId = year.id;
		midTabId = '';
		yearDialogOpen = true;
		mulaiMidInput = Math.min(4, Math.max(1, Number(year.mulai_mid) || 1));
		await muatMidTahun(year.id);
		const mulai = Math.min(4, Math.max(1, Number(year.mulai_mid) || 1));
		if (!midTabId) {
			const pilihan = yearMidRows.find((mid) => mid.status === 'terbuka')
				|| yearMidRows.find((mid) => Number(mid.urutan) >= mulai)
				|| yearMidRows[0];
			midTabId = pilihan?.id || '';
		}
	}

	/** Tutup dialog pengelolaan Mid dan bersihkan pilihan. */
	function tutupDialogTahun() {
		yearDialogOpen = false;
		selectedYearId = '';
		yearMidRows = [];
		midTabId = '';
	}

	/** Atur titik mulai Mid tahun aktif (khusus Super Admin). */
	async function simpanMulaiMid() {
		const tahun = selectedYear;
		if (!tahun) return;
		const nilai = Number(mulaiMidInput);
		if (![1, 2, 3, 4].includes(nilai)) { errorMessage = 'Titik mulai Mid harus 1 sampai 4.'; return; }
		if (!mulaiMidTargetValid) {
			errorMessage = `Mid ${nilai} atau sesudahnya sudah berjalan. Pilih titik mulai sebelum Mid yang sudah digunakan.`;
			return;
		}
		const dilewati = yearMidRows.filter((mid) => Number(mid.urutan) < nilai);
		const sempatBerjalan = dilewati.filter((mid) => mid.status !== 'rencana');
		const pesanKonfirmasi = nilai === 1
			? `Mulai tahun ${tahun.nama} dari Mid 1?`
			: `Mulai tahun ${tahun.nama} dari Mid ${nilai}? Mid 1-${nilai - 1} akan dilewati dan tidak perlu diisi, dibuka, atau disetujui.${sempatBerjalan.length ? ` Status ${sempatBerjalan.map((mid) => mid.nama).join(', ')} yang sempat berjalan akan direset.` : ''}`;
		if (!confirm(pesanKonfirmasi)) return;
		mulaiMidBusy = true;
		try {
			await api(`/master/tahun/${tahun.id}/mulai-mid`, { method: 'POST', body: { mulai_mid: nilai } });
			notice = nilai === 1
				? `Tahun ${tahun.nama} dimulai dari Mid 1.`
				: `Tahun ${tahun.nama} dimulai dari Mid ${nilai}. Mid 1-${nilai - 1} dilewati.`;
			errorMessage = '';
			await muat();
			await muatMidTahun(tahun.id);
			const pilihan = yearMidRows.find((mid) => mid.status === 'terbuka')
				|| yearMidRows.find((mid) => Number(mid.urutan) >= nilai)
				|| yearMidRows[0];
			midTabId = pilihan?.id || '';
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Titik mulai Mid belum dapat disimpan.';
		} finally {
			mulaiMidBusy = false;
		}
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

	function mintaHapusTahun(year: any) {
		hapusTahunTarget = year;
		hapusTahunKonfirmasi = '';
		hapusTahunError = '';
		errorMessage = '';
	}

	function tutupHapusTahun() {
		if (hapusTahunBusy) return;
		hapusTahunTarget = null;
		hapusTahunKonfirmasi = '';
		hapusTahunError = '';
	}

	async function hapusTahun(event: SubmitEvent) {
		event.preventDefault();
		const target = hapusTahunTarget;
		if (!target) return;
		const konfirmasi = hapusTahunKonfirmasi.trim();
		if (konfirmasi !== target.nama) {
			hapusTahunError = `Ketik nama tahun ${target.nama} persis seperti yang diminta.`;
			return;
		}
		hapusTahunBusy = true;
		hapusTahunError = '';
		try {
			await api(`/master/tahun/${target.id}`, { method: 'DELETE', body: { konfirmasi } });
			notice = `Tahun ${target.nama} beserta seluruh data operasionalnya dihapus permanen.`;
			hapusTahunTarget = null;
			hapusTahunKonfirmasi = '';
			selectedYearId = '';
			yearMidRows = [];
			yearDialogOpen = false;
			await muat();
		} catch (error) {
			hapusTahunError = error instanceof Error ? error.message : 'Tahun ajaran belum dapat dihapus.';
		} finally {
			hapusTahunBusy = false;
		}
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

	function bukaPemilihBulan() {
		if (monthPickerOpen) { monthPickerOpen = false; return; }
		pickerYear = Number(monthSafe.slice(0, 4)) || new Date().getFullYear();
		const kotak = monthBtnEl?.getBoundingClientRect();
		const lebar = 276;
		const kiri = kotak
			? Math.min(Math.max(8, kotak.left + kotak.width / 2 - lebar / 2), window.innerWidth - lebar - 8)
			: 8;
		const atas = kotak ? Math.max(8, Math.min(kotak.bottom + 8, window.innerHeight - 300)) : 80;
		pickerStyle = `top:${atas}px;left:${kiri}px;`;
		monthPickerOpen = true;
	}

	function pilihBulan(nomor: number) {
		month = `${pickerYear}-${String(nomor).padStart(2, '0')}`;
		monthPickerOpen = false;
		tanggalDitandai = '';
		void muat();
	}

	async function geserBulan(delta: number) {
		const [year, monthNumber] = monthSafe.split('-').map(Number);
		const next = new Date(year, monthNumber - 1 + delta, 1);
		month = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
		tanggalDitandai = '';
		await muat();
	}

	async function muatTanggal() {
		try {
			const result = await api(`/periode/kalender/hari/${date}`);
			calendarForm = { action: 'simpan', sesi_pagi: Boolean(result.kalender.sesi_pagi), sesi_sore: Boolean(result.kalender.sesi_sore), sesi_malam: Boolean(result.kalender.sesi_malam), keterangan: result.kalender.keterangan || '' };
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Tanggal belum dapat dimuat.'; }
	}

	/** Pilih tanggal; untuk pengguna berhak langsung buka dialog kelola tanggal. */
	async function pilihTanggal(tanggal: string) {
		date = tanggal;
		tanggalDitandai = tanggal;
		if (!sekretaris) return;
		await muatTanggal();
		dayDialogOpen = true;
	}

	/** Buka dialog kelola kalender untuk rentang tanggal. */
	function bukaKelolaKalender() {
		rangeForm = { dari: date, sampai: date, keterangan: '' };
		calendarManageOpen = true;
	}

	/** Tandai libur atau kembalikan otomatis untuk seluruh rentang tanggal. */
	async function simpanRentangKalender(action: 'libur' | 'otomatis') {
		if (!rangeForm.dari || !rangeForm.sampai) { errorMessage = 'Isi tanggal dari dan sampai.'; return; }
		if (rangeForm.dari > rangeForm.sampai) { errorMessage = 'Tanggal dari tidak boleh melebihi tanggal sampai.'; return; }
		try {
			const result = await api('/periode/kalender/rentang', { method: 'POST', body: { dari: rangeForm.dari, sampai: rangeForm.sampai, action, keterangan: rangeForm.keterangan } });
			notice = action === 'otomatis' ? `${result.jumlah} tanggal dikembalikan ke jadwal otomatis.` : `${result.jumlah} tanggal ditandai libur.`;
			errorMessage = '';
			calendarManageOpen = false;
			await muat();
			await muatTanggal();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Rentang kalender belum dapat diubah.'; }
	}

	async function simpanTanggal(event: SubmitEvent) {
		event.preventDefault();
		try { await api(`/periode/kalender/${date}/ubah`, { method: 'POST', body: calendarForm }); notice = 'Pengaturan tanggal tersimpan.'; dayDialogOpen = false; await muat(); await muatTanggal(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Tanggal belum dapat diubah.'; }
	}

	async function aturTanggalOtomatis() {
		try {
			await api(`/periode/kalender/${date}/ubah`, { method: 'POST', body: { action: 'otomatis', keterangan: calendarForm.keterangan } });
			notice = 'Tanggal mengikuti kembali aturan kalender otomatis.';
			dayDialogOpen = false;
			await muat();
			await muatTanggal();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Aturan otomatis belum dapat diterapkan.'; }
	}

	async function jadikanLibur() {
		try {
			await api(`/periode/kalender/${date}/ubah`, { method: 'POST', body: { action: 'libur', keterangan: calendarForm.keterangan } });
			notice = `${date} ditandai sebagai hari libur.`;
			dayDialogOpen = false;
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
		if (!uhqSessions.some((item: any) => item.kode === sesi)) { errorMessage = `Sesi ${sesi} tidak aktif pada tanggal ${formatTanggal(uhqDate)}.`; return; }
		try { await api(`/uhq/kelompok/${group.id}/absensi/${uhqDate}/${sesi}`, { method: 'PUT', body: { hadir } }); notice = `Absensi kelompok ${group.kode} sesi ${sesi} tanggal ${formatTanggal(uhqDate)} tersimpan.`; await muatUhq(selectedUhqId); }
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

<svelte:window onclick={(event) => { if (!(event.target instanceof Element) || !event.target.closest('.calendar-day')) tanggalDitandai = ''; }} />

<div class="mb-5"><h2 class="text-xl font-semibold text-white">{title[module]}</h2><p class="mt-1 text-sm text-white">Atur tahun ajaran, periode, kalender efektif, dan pelaksanaan UHQ.</p></div>
{#if errorMessage}<div role="alert" class="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{errorMessage}</div>{/if}{#if notice}<div class="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>{/if}

{#if module === 'tahun'}
	<div class="academic-layout">
		<section class="academic-card">
			<div class="academic-card-head">
				<div>
					<h3 class="font-semibold text-ink">Tahun Ajaran</h3>
					<p class="mt-0.5 text-xs text-muted">Klik tahun untuk mengelola periode Mid.</p>
				</div>
				<button type="button" class="academic-icon-btn" aria-label="Tambah tahun ajaran" title="Tambah tahun ajaran" onclick={() => { yearForm = { nama: '', mulai: '' }; yearFormOpen = true; }}>+</button>
			</div>
			<div class="academic-year-list">
				{#each years as year}
					<div class="academic-year">
						<button type="button" class="academic-year-head" aria-haspopup="dialog" onclick={() => bukaDialogTahun(year)}>
							<span class="flex flex-wrap items-center gap-2">
								<span class="academic-year-name">{year.nama}</span>
								<span class={"rounded-full px-2 py-0.5 text-[10px] font-semibold " + (year.status === 'Aktif' ? 'bg-emerald-100 text-emerald-800' : year.status === 'Ditutup' ? 'bg-cream text-muted' : 'bg-amber-100 text-amber-800')}>{year.status}</span>
								{#if year.status === 'Aktif' && berjalan?.tahun?.id === year.id && berjalan?.aktif}<span class="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800">Mid aktif: {berjalan.aktif.nama}</span>{/if}
							</span>
							<span class="academic-year-meta">{year.jumlah_santri} santri · {year.jumlah_kelompok} kelompok · Mid disetujui {year.mid_selesai || 0}/{year.mid_target || year.jumlah_mid || 4}{#if Number(year.mulai_mid || 1) > 1} · mulai Mid {year.mulai_mid}{/if}</span>
						</button>
						<div class="academic-year-actions">
							{#if year.status === 'Persiapan'}<Button type="button" variant="secondary" size="sm" disabled={years.some((item) => item.status === 'Aktif')} title={years.some((item) => item.status === 'Aktif') ? 'Tutup tahun aktif terlebih dahulu.' : 'Aktifkan tahun ajaran'} onclick={() => aktifkanTahun(year.id)}>Aktifkan</Button>{/if}
							{#if user.peran.includes('super_admin') && year.status === 'Aktif'}<Button type="button" variant="secondary" size="sm" disabled={Number(year.mid_target || 0) < 1 || Number(year.mid_selesai || 0) < Number(year.mid_target || 0)} title={Number(year.mid_selesai || 0) < Number(year.mid_target || 0) ? `Tutup lalu setujui Mid mulai Mid ${year.mulai_mid || 1} (${year.mid_selesai || 0}/${year.mid_target || 0}).` : 'Tutup tahun ajaran'} onclick={() => tutupTahun(year.id, year.nama)}>Tutup tahun</Button>{/if}
							{#if user.peran.includes('super_admin') && year.status === 'Ditutup'}<Button type="button" variant="secondary" size="sm" disabled={years.some((item) => item.status === 'Aktif')} title={years.some((item) => item.status === 'Aktif') ? 'Tutup tahun aktif terlebih dahulu.' : 'Buka kembali arsip tahun'} onclick={() => bukaTahun(year.id, year.nama)}>Buka kembali</Button>{/if}
							{#if user.peran.includes('super_admin')}<Button type="button" variant="secondary" size="sm" onclick={() => mintaHapusTahun(year)}>Hapus tahun</Button>{/if}
						</div>
					</div>
				{:else}
					<p class="px-4 py-6 text-center text-xs text-muted">Belum ada tahun ajaran. Tambahkan tahun di atas.</p>
				{/each}
			</div>
		</section>

		<section class="academic-card">
			<div class="academic-card-head">
				<div>
					<h3 class="font-semibold text-ink">Kalender Pendidikan</h3>
					<p class="mt-0.5 text-xs text-muted">Pilih tanggal untuk mengatur sesi. Kalender mengikuti rentang Mid.</p>
				</div>
				{#if sekretaris}<button type="button" class="academic-manage-btn" onclick={bukaKelolaKalender}>Kelola kalender</button>{/if}
			</div>
			<div class="academic-calendar-body">
				<div class="calendar-block">
					<div class="calendar-toolbar">
						<button type="button" aria-label="Bulan sebelumnya" onclick={() => geserBulan(-1)} class="month-nav">‹</button>
						<div class="month-picker-wrap">
							<button bind:this={monthBtnEl} type="button" class="month-picker-label" title="Pilih bulan" aria-haspopup="dialog" aria-expanded={monthPickerOpen} onclick={bukaPemilihBulan}>
								<strong>{monthLabel || 'Pilih bulan'}</strong>
								<span class="month-caret" aria-hidden="true">▾</span>
							</button>
						</div>
						<button type="button" aria-label="Bulan berikutnya" onclick={() => geserBulan(1)} class="month-nav">›</button>
					</div>
					{#if monthPickerOpen}
						<button type="button" class="month-pop-backdrop" aria-label="Tutup pemilih bulan" onclick={() => (monthPickerOpen = false)}></button>
						<div class="month-pop" style={pickerStyle} role="dialog" aria-label="Pilih bulan">
							<div class="month-pop-head">
								<button type="button" aria-label="Tahun sebelumnya" onclick={() => (pickerYear -= 1)}>‹</button>
								<strong>{pickerYear}</strong>
								<button type="button" aria-label="Tahun berikutnya" onclick={() => (pickerYear += 1)}>›</button>
							</div>
							<div class="month-pop-grid">
								{#each namaBulan as nama, i}
									<button type="button" class="month-pop-item" class:aktif={monthSafe === `${pickerYear}-${String(i + 1).padStart(2, '0')}`} onclick={() => pilihBulan(i + 1)}>{nama}</button>
								{/each}
							</div>
						</div>
					{/if}
					<div class="calendar-grid calendar-weekdays">{#each dayNames as dayName}<div>{dayName}</div>{/each}</div>
					<div class="calendar-grid calendar-days">
						{#each calendarCells as dayDate}
							{#if dayDate}
								{@const dayRecord = calendar.find((item) => item.tanggal === dayDate)}
								<button type="button" aria-label={dayNameForDate(dayDate)} aria-pressed={dayDate === tanggalDitandai} title={dayRecord?.keterangan || dayNameForDate(dayDate)} onclick={() => pilihTanggal(dayDate)} class={"calendar-day" + (dayDate === tanggalDitandai ? ' selected' : '') + (dayDate === hariIni ? ' today' : '') + (dayRecord?.efektif ? ' effective' : '') + (dayRecord?.sumber === 'manual' ? ' manual' : '') + (new Date(`${dayDate}T00:00:00`).getDay() === 0 ? ' weekend' : '')}>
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
			</div>
		</section>
	</div>

	{#if yearFormOpen}
		<div role="dialog" aria-modal="true" aria-label="Tambah tahun ajaran" tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4">
			<form onsubmit={buatTahun} class="dialog-panel w-full max-w-md rounded-2xl bg-white p-5">
				<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => (yearFormOpen = false)}>×</button>
				<h3 class="text-lg font-semibold text-ink">Tambah tahun ajaran</h3>
				<p class="mt-1 text-xs text-muted">Isi nama tahun dan tanggal mulai. Periode Mid 1–4 disiapkan otomatis saat tahun diaktifkan.</p>
				<label class="mt-4 block text-xs font-medium text-muted">Nama tahun<input bind:value={yearForm.nama} required placeholder="2027/2028" class="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink" /></label>
				<label class="mt-3 block text-xs font-medium text-muted">Tanggal mulai<DateField bind:value={yearForm.mulai} min={rentangFormTahun?.min} max={rentangFormTahun?.max} required /></label>
				<div class="mt-4 flex justify-end gap-2">
					<button type="button" onclick={() => (yearFormOpen = false)} class="rounded-lg border border-line px-3 py-2 text-xs font-semibold">Batal</button>
					<Button type="submit" size="sm">Simpan tahun</Button>
				</div>
			</form>
		</div>
	{/if}

	{#if hapusTahunTarget}
		<div role="dialog" aria-modal="true" aria-labelledby="hapus-tahun-judul" tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4">
			<form onsubmit={hapusTahun} class="dialog-panel w-full max-w-md rounded-2xl bg-white p-5">
				<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={tutupHapusTahun} disabled={hapusTahunBusy}>&times;</button>
				<h3 id="hapus-tahun-judul" class="text-lg font-semibold text-ink">Hapus tahun ajaran {hapusTahunTarget.nama}</h3>
				<p class="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
					<strong>Peringatan:</strong> menghapus tahun ajaran bersifat <strong>permanen dan tidak dapat dibatalkan</strong>. Seluruh data operasional tahun ini — periode, kalender, kelompok, santri, setoran, roling, penempatan, alihan, UHQ, hasil periode, rapor, dan permintaan edit — akan ikut dihapus. Akun, pengguna, peran, pengaturan, dan wilayah tetap disimpan.
				</p>
				{#if hapusTahunTarget.status === 'Aktif'}
					<p class="mt-2 rounded-lg bg-cream p-3 text-xs text-muted">
						Tahun ini sedang <strong class="text-ink">Aktif</strong>. Setelah dihapus, Anda dapat membuat tahun ajaran baru dengan nama yang sama dari nol.
					</p>
				{/if}
				<label class="mt-4 block text-xs font-medium text-muted">
					Ketik nama tahun <strong class="text-ink">{hapusTahunTarget.nama}</strong> untuk mengonfirmasi
					<input bind:value={hapusTahunKonfirmasi} required autocomplete="off" spellcheck="false" disabled={hapusTahunBusy} placeholder={hapusTahunTarget.nama} class="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink" />
				</label>
				{#if hapusTahunError}<p role="alert" class="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{hapusTahunError}</p>{/if}
				<div class="mt-4 flex justify-end gap-2">
					<Button type="button" variant="secondary" size="sm" onclick={tutupHapusTahun} disabled={hapusTahunBusy}>Batal</Button>
					<Button type="submit" size="sm" class="hapus-tahun-submit" disabled={hapusTahunBusy || hapusTahunKonfirmasi.trim() !== hapusTahunTarget.nama}>{hapusTahunBusy ? 'Menghapus...' : 'Hapus permanen'}</Button>
				</div>
			</form>
		</div>
	{/if}

	{#if yearDialogOpen}
		<div role="dialog" aria-modal="true" aria-label={"Kelola periode Mid " + (selectedYear?.nama || '')} tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4">
			<div class="dialog-panel dialog-mid max-h-[90dvh] w-full max-w-2xl overflow-auto rounded-2xl bg-white p-5">
				<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={tutupDialogTahun}>&times;</button>
				<div class="flex flex-wrap items-start justify-between gap-3 pr-10">
					<div>
						<p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Tahun ajaran</p>
						<h3 class="mt-1 text-lg font-semibold text-ink">{selectedYear?.nama || '-'}</h3>
						<p class="mt-1 text-xs text-muted">Mid 1-2 = Semester 1, Mid 3-4 = Semester 2. Mid berikutnya hanya dapat dibuka setelah Mid sebelumnya ditutup dan disetujui.</p>
						{#if mulaiMidTerpilih > 1}<p class="mt-1 text-xs font-semibold text-amber-700">Tahun ini dimulai dari Mid {mulaiMidTerpilih}; Mid 1-{mulaiMidTerpilih - 1} dilewati.</p>{/if}
					</div>
					{#if selectedMidAktif}<span class="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">Mid aktif: {selectedMidAktif.nama}</span>{:else}<span class="rounded-full bg-cream px-2.5 py-1 text-[11px] text-muted">Belum ada Mid aktif</span>{/if}
				</div>
				{#if errorMessage}<p role="alert" class="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{errorMessage}</p>{/if}
				{#if !selectedYearIsActive && selectedYear}
					<p class="mt-3 rounded-lg bg-cream p-3 text-xs text-muted">Tahun ini berstatus {selectedYear.status}. Pengaturan tanggal dan status Mid hanya dapat dilakukan pada tahun ajaran aktif.</p>
				{/if}
				{#if yearMidLoading}
					<div class="py-4"><SkeletonTabel baris={4} kolom={4} /></div>
				{:else if !yearMidRows.length}
					<p class="mt-3 rounded-lg bg-cream p-3 text-xs text-muted">Belum ada periode Mid. Aktifkan tahun ajaran untuk menyiapkan Mid 1-4.</p>
				{:else}
					{#if selectedYearIsActive && user.peran.includes('super_admin') && yearMidRows.length > 0}
						<div class="mt-3 flex flex-wrap items-end gap-2 rounded-xl border border-line bg-cream/60 p-3">
							<label class="text-[11px] font-medium text-muted">Mulai dari Mid
								<select bind:value={mulaiMidInput} disabled={mulaiMidBusy} class="mt-1 block rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs text-ink">
									{#each [1, 2, 3, 4] as nomor}
										<option value={nomor}>Mid {nomor}</option>
									{/each}
								</select>
							</label>
							<Button type="button" size="sm" onclick={simpanMulaiMid} disabled={mulaiMidBusy || !mulaiMidTargetValid || Number(mulaiMidInput) === mulaiMidTerpilih}>{mulaiMidBusy ? 'Menyimpan...' : 'Simpan titik mulai'}</Button>
							<p class="w-full text-[10px] text-muted">Khusus Super Admin. Mid sebelum titik mulai dilewati (tidak perlu diisi, dibuka, atau disetujui). Tahun ajaran baru selalu mulai Mid 1.</p>
							{#if titikMulaiTerkunci}<p class="w-full text-[10px] text-amber-700">Titik mulai terkunci karena Mid pada titik mulai sudah berjalan.</p>
							{:else if !mulaiMidTargetValid}<p class="w-full text-[10px] text-amber-700">Mid {mulaiMidInput} atau sesudahnya sudah berjalan; titik mulai tidak dapat melewati Mid yang sudah digunakan.</p>{/if}
						</div>
					{:else if selectedYearIsActive && mulaiMidTerpilih > 1}
						<p class="mt-3 rounded-lg bg-cream p-3 text-xs text-muted">Tahun ini dimulai dari Mid {mulaiMidTerpilih}. Titik mulai hanya dapat diatur Super Admin sebelum Mid pertama dibuka.</p>
					{/if}
					<div class="mid-tabs" role="tablist" aria-label="Pilih periode Mid">
						{#each yearMidRows as mid}
							<button type="button" role="tab" id={"mid-tab-" + mid.id} aria-selected={mid.id === midTabId} aria-controls={"mid-panel-" + mid.id} tabindex={mid.id === midTabId ? 0 : -1} class="mid-tab" class:aktif={mid.id === midTabId} onclick={() => (midTabId = mid.id)}>
								<span>{mid.nama}</span>
								<span class={"rounded-full px-1.5 py-0.5 text-[9px] font-semibold " + (Number(mid.urutan) < mulaiMidTerpilih ? 'bg-slate-100 text-slate-500' : mid.status === 'terbuka' ? 'bg-emerald-100 text-emerald-800' : mid.status === 'terkunci' ? 'bg-amber-100 text-amber-800' : mid.status === 'disetujui' ? 'bg-sky-100 text-sky-800' : 'bg-cream text-muted')}>{Number(mid.urutan) < mulaiMidTerpilih ? 'Dilewati' : (labelStatusMid[mid.status] || mid.status)}</span>
							</button>
						{/each}
					</div>
					{#each yearMidRows as mid}
						{@const dilewati = Number(mid.urutan) < mulaiMidTerpilih}
						{@const sebelumnya = yearMidRows.filter((item) => Number(item.urutan) >= mulaiMidTerpilih && Number(item.urutan) < Number(mid.urutan)).pop() || null}
						{@const sesudah = yearMidRows.find((item) => Number(item.urutan) > Number(mid.urutan) && item.status !== 'rencana')}
						{@const urutanTerkunci = Boolean(sebelumnya && sebelumnya.status !== 'disetujui')}
						{@const batasMid = rentangNama(mid.tahun_ajaran || selectedYear?.nama || '')}
						{#if mid.id === midTabId}
							<div role="tabpanel" id={"mid-panel-" + mid.id} aria-labelledby={"mid-tab-" + mid.id} class="mid-panel">
								{#if dilewati}
									<div class="rounded-xl border border-line bg-cream/60 p-3">
										<h4 class="text-sm font-semibold text-ink">{mid.nama} dilewati</h4>
										<p class="mt-1 text-[11px] text-muted">Tahun ajaran {selectedYear?.nama} dimulai dari Mid {mulaiMidTerpilih}. Mid ini tidak perlu diisi tanggal, dibuka, atau disetujui.</p>
									</div>
								{:else}
								<div><h4 class="text-sm font-semibold text-ink">{mid.nama}</h4><p class="mt-0.5 text-[11px] text-muted">Semester {mid.semester} - {selectedYear?.nama}</p></div>
								<div class="mt-3 grid gap-2 sm:grid-cols-2">
									<label class="text-[11px] font-medium text-muted">Mulai<DateField bind:value={mid.tanggal_mulai} min={batasMid?.min} max={batasMid?.max} disabled={mid.status !== 'rencana' || !selectedYearIsActive} /></label>
									<label class="text-[11px] font-medium text-muted">Selesai<DateField bind:value={mid.tanggal_selesai} min={batasMid?.min} max={batasMid?.max} disabled={(mid.status !== 'rencana' && mid.status !== 'terbuka') || !selectedYearIsActive} /></label>
								</div>
								<div class="mt-3 flex flex-wrap gap-2">
									{#if !selectedYearIsActive}
										<span class="text-[11px] text-muted">Kelola pada tahun ajaran aktif.</span>
									{:else if mid.status === 'rencana'}
										<button type="button" onclick={() => simpanTanggalMid(mid)} class="rounded-lg border border-line px-2.5 py-1 text-[11px] font-semibold">Simpan tanggal</button>
										<Button type="button" size="sm" onclick={() => bukaMid(mid)} disabled={!mid.tanggal_mulai || urutanTerkunci} title={urutanTerkunci ? `Tutup lalu setujui ${sebelumnya?.nama} terlebih dahulu.` : 'Buka Mid'}>Buka Mid</Button>
										{#if urutanTerkunci}<span class="w-full text-[10px] text-amber-700">Tutup lalu setujui {sebelumnya?.nama} terlebih dahulu.</span>{/if}
									{:else if mid.status === 'terbuka'}
										{#if user.peran.some((role: string) => ['admin', 'super_admin'].includes(role))}
											<button type="button" onclick={() => tutupMid(mid)} disabled={!mid.tanggal_selesai} class="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-40">Tutup Mid</button>
										{:else}
											<span class="text-[11px] text-muted">Isi tanggal selesai, lalu minta Admin/Super Admin menutup Mid ini.</span>
										{/if}
									{:else if mid.status === 'terkunci'}
										{#if user.peran.some((role: string) => ['admin', 'super_admin'].includes(role))}
											<button type="button" onclick={() => aksiMid(mid, 'buka-kunci')} disabled={Boolean(sesudah)} title={sesudah ? `${sesudah.nama} sudah dimulai; urutan Mid harus berurutan.` : 'Buka kunci'} class="rounded-lg border border-line px-2.5 py-1 text-[11px] font-semibold disabled:cursor-not-allowed disabled:opacity-40">Buka kunci</button>
											<Button type="button" size="sm" onclick={() => aksiMid(mid, 'setujui')}>Setujui</Button>
										{:else}
											<span class="text-[11px] text-muted">Mid ditutup. Minta Admin/Super Admin membuka kunci untuk mengedit.</span>
										{/if}
									{:else if mid.status === 'disetujui'}
										<span class="text-[11px] text-muted">Sudah disetujui - data hanya dapat dilihat.</span>
									{/if}
								</div>
								<p class="mt-2 text-[10px] text-muted">{mid.tanggal_mulai ? (mid.tanggal_selesai ? `${formatTanggal(mid.tanggal_mulai)} – ${formatTanggal(mid.tanggal_selesai)}` : `Sejak ${formatTanggal(mid.tanggal_mulai)} (belum ditutup)`) : 'Tanggal mulai belum diatur.'}</p>
								{/if}
							</div>
						{/if}
					{/each}
				{/if}
			</div>
		</div>
	{/if}

	{#if dayDialogOpen}
		<div role="dialog" aria-modal="true" aria-label="Kelola tanggal kalender" tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4">
			<form onsubmit={simpanTanggal} class="dialog-panel w-full max-w-lg rounded-2xl bg-white p-5">
				<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => (dayDialogOpen = false)}>×</button>
				<div class="flex items-start justify-between gap-3 pr-10">
					<div><p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Tanggal dipilih</p><h3 class="mt-1 text-lg font-semibold text-ink">{formatTanggal(date)}</h3></div>
					<span class={"calendar-status " + (calendarSelected?.sumber === 'manual' ? 'manual-status' : calendarSelected?.efektif ? 'active-status' : 'neutral-status')}>{calendarSelected?.sumber === 'manual' ? 'Manual' : calendarSelected?.efektif ? 'Efektif' : calendarSelected ? 'Libur' : 'Otomatis'}</span>
				</div>
				{#if errorMessage}<p role="alert" class="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{errorMessage}</p>{/if}
				<label class="mt-3 block text-xs font-medium text-muted">Tanggal<DateField bind:value={date} min={rentangAktif?.min} max={rentangAktif?.max} onchange={muatTanggal} /></label>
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
	{/if}

	{#if calendarManageOpen}
		<div role="dialog" aria-modal="true" aria-label="Kelola kalender" tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4">
			<form onsubmit={(event) => { event.preventDefault(); void simpanRentangKalender('libur'); }} class="dialog-panel w-full max-w-lg rounded-2xl bg-white p-5">
				<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => (calendarManageOpen = false)}>×</button>
				<h3 class="text-lg font-semibold text-ink">Kelola kalender</h3>
				<p class="mt-1 text-xs text-muted">Tandai rentang tanggal sebagai libur, atau kembalikan rentang itu ke jadwal otomatis.</p>
				{#if errorMessage}<p role="alert" class="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{errorMessage}</p>{/if}
				<div class="mt-4 grid gap-3 sm:grid-cols-2">
					<label class="text-xs font-medium text-muted">Dari tanggal<DateField bind:value={rangeForm.dari} min={rentangAktif?.min} max={rentangAktif?.max} required /></label>
					<label class="text-xs font-medium text-muted">Sampai tanggal<DateField bind:value={rangeForm.sampai} min={rentangAktif?.min} max={rentangAktif?.max} required /></label>
				</div>
				<label class="mt-3 block text-xs font-medium text-muted">Keterangan libur (opsional)<input bind:value={rangeForm.keterangan} placeholder="Contoh: Libur Idul Fitri" class="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink" /></label>
				<p class="mt-3 rounded-lg bg-cream/70 px-3 py-2 text-xs text-muted">{jumlahHariRentang > 0 ? `${jumlahHariRentang} tanggal dalam rentang ini akan diubah.` : 'Isi rentang tanggal yang valid terlebih dahulu.'}</p>
				<div class="mt-4 grid gap-2 sm:grid-cols-2">
					<Button type="submit" size="sm">Tandai libur</Button>
					<button type="button" onclick={() => simpanRentangKalender('otomatis')} class="rounded-lg border border-line bg-white px-3 py-2.5 text-xs font-semibold text-ink">Kembalikan otomatis</button>
				</div>
			</form>
		</div>
	{/if}
{/if}

{#if module === 'uhq'}
	<div class="grid gap-5 xl:grid-cols-[minmax(320px,.65fr)_minmax(0,1.35fr)]">
		<section class="rounded-2xl border border-line bg-white p-5">{#if sekretaris}<h3 class="font-semibold text-ink">Buat UHQ</h3><form onsubmit={buatUHQ} class="mt-4 space-y-3"><label class="block text-sm font-medium">ID UHQ<input bind:value={uhqForm.id} required placeholder="UHQ-2027-M1" class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="block text-sm font-medium">Periode<select bind:value={uhqForm.periode_id} required class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih periode</option>{#each periods as period}<option value={period.id}>{period.nama}</option>{/each}</select></label><label class="block text-sm font-medium">Nama UHQ<input bind:value={uhqForm.nama} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><div class="grid grid-cols-2 gap-3"><label class="text-sm font-medium">Mulai<DateField bind:value={uhqForm.tanggal_mulai} /></label><label class="text-sm font-medium">Selesai<DateField bind:value={uhqForm.tanggal_selesai} /></label></div><Button type="submit" class="w-full">Buat UHQ</Button></form>{/if}<div class="mt-5 space-y-2">{#each uhqList as item}<Button variant={selectedUhqId === item.id ? 'solid' : 'secondary'} class="w-full justify-start text-left" onclick={() => muatUhq(item.id)}><span class="block font-semibold">{item.nama}</span><span class="mt-1 block text-xs opacity-75">{item.id} · {item.status} · {item.nama_periode}</span></Button>{:else}<p class="rounded-xl bg-cream p-4 text-sm text-muted">Belum ada UHQ.</p>{/each}</div></section>
		{#if uhqDetail}
			<section class="space-y-4"><div class="rounded-2xl border border-line bg-white p-5"><div class="flex flex-wrap items-start justify-between gap-4"><div><p class="text-[11px] font-bold uppercase tracking-wide text-muted">{uhqDetail.id} · {uhqDetail.status}</p><h3 class="mt-2 text-xl font-semibold text-ink">{uhqDetail.nama}</h3><p class="mt-1 text-sm text-muted">{uhqDetail.tanggal_mulai ? formatTanggal(uhqDetail.tanggal_mulai) : '—'} – {uhqDetail.tanggal_selesai ? formatTanggal(uhqDetail.tanggal_selesai) : '—'}</p></div><div class="flex flex-wrap gap-2"><button type="button" onclick={unduhHasilUjian} class="rounded-lg border border-line px-3 py-2 text-xs font-semibold">Unduh CSV hasil</button>{#if sekretaris}<button onclick={() => aksiUhq('hitung')} class="rounded-lg border border-line px-3 py-2 text-xs font-semibold">Hitung hasil</button><Button size="sm" onclick={() => aksiUhq('finalkan')} disabled={uhqDetail.status === 'final'}>Finalkan</Button>{/if}{#if uhqDetail.status === 'final' && admin}<button onclick={() => { const alasan = prompt('Alasan membuka final:'); if (alasan) aksiUhq('buka-final', { alasan }); }} class="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">Buka final</button>{/if}</div></div><div class="mt-4 grid gap-3 sm:grid-cols-3"><div class="rounded-xl bg-cream p-3"><span class="text-xs text-muted">Kelompok</span><strong class="mt-1 block text-xl">{uhqDetail.kelompok?.length || 0}</strong></div><div class="rounded-xl bg-cream p-3"><span class="text-xs text-muted">Peserta</span><strong class="mt-1 block text-xl">{uhqDetail.kelompok?.reduce((n: number, group: any) => n + (group.peserta?.length || 0), 0) || 0}</strong></div><div class="rounded-xl bg-cream p-3"><span class="text-xs text-muted">Hasil</span><strong class="mt-1 block text-xl">{uhqResults.length}</strong></div></div></div>
				<section class="rounded-2xl border border-line bg-white p-5">
					<div class="flex flex-wrap items-end justify-between gap-3">
						<div><h4 class="font-semibold text-ink">Laporan harian UHQ</h4><p class="mt-1 text-xs text-muted">Absensi dan setoran mengikuti sesi yang aktif pada tanggal pelaksanaan.</p></div>
						<div class="flex flex-wrap items-end gap-2">
							<label class="text-xs font-medium text-muted">Tanggal<DateField bind:value={uhqDate} min={uhqDetail.tanggal_mulai || undefined} max={uhqDetail.tanggal_selesai || undefined} onchange={muatLaporanUhq} /></label>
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
		{:else}{#if loading}<section class="rounded-2xl border border-line bg-white p-5"><SkeletonTabel baris={5} kolom={5} /></section>{:else}<section class="grid min-h-96 place-items-center rounded-2xl border border-line bg-white p-8 text-center text-sm text-muted">Pilih UHQ untuk mengelola kelompok dan peserta.</section>{/if}{/if}
	</div>
{/if}

{#if uhqDialog}<div role="dialog" aria-modal="true" aria-label={uhqDialog === 'group' ? 'Tambah kelompok ujian' : 'Tambah peserta'} tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4"><form onsubmit={uhqDialog === 'group' ? buatKelompokUHQ : (event) => { event.preventDefault(); tambahPeserta(targetGroupId); }} class="dialog-panel max-h-[90dvh] w-full max-w-2xl overflow-auto rounded-2xl bg-white p-5"><button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => uhqDialog = null}>×</button><div class="flex items-center justify-between"><h3 class="text-lg font-semibold">{uhqDialog === 'group' ? 'Tambah kelompok ujian' : 'Tambah peserta'}</h3></div>{#if errorMessage}<p role="alert" class="mt-3 text-sm text-rose-700">{errorMessage}</p>{/if}{#if uhqDialog === 'group'}<div class="mt-4 grid gap-3 sm:grid-cols-2"><label class="text-sm">ID kelompok<input bind:value={uhqGroupForm.id} required class="exam-field" /></label><label class="text-sm">Kode<input bind:value={uhqGroupForm.kode} required class="exam-field" /></label><label class="text-sm">Penguji<select bind:value={uhqGroupForm.penguji_id} class="exam-field"><option value="">Pilih penguji</option>{#each people as person}<option value={person.id}>{person.nama}</option>{/each}</select></label><label class="text-sm">Target awal<input bind:value={uhqGroupForm.target_awal} class="exam-field" /></label><label class="text-sm">Target akhir<input bind:value={uhqGroupForm.target_akhir} class="exam-field" /></label></div>{:else}<div class="mt-4 grid gap-3 sm:grid-cols-2"><label class="text-sm">Santri<select bind:value={participantForm.nis} required class="exam-field"><option value="">Pilih santri</option>{#each students as student}<option value={student.nis}>{student.nis} · {student.nama}</option>{/each}</select></label><label class="text-sm">Pra UHQ<select bind:value={participantForm.pra_uhq} class="exam-field"><option value="">Otomatis</option><option>Selesai</option><option>Belum Rolling</option><option>Belum Target</option></select></label><label class="text-sm">Target awal<input bind:value={participantForm.target_awal} class="exam-field" /></label><label class="text-sm">Target akhir<input bind:value={participantForm.target_akhir} class="exam-field" /></label><label class="flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={participantForm.udzur} class="accent-leaf" />Udzur</label></div>{/if}<div class="mt-5 flex justify-end gap-2"><button type="button" onclick={() => uhqDialog = null} class="rounded-lg border border-line px-3 py-2 text-sm">Batal</button><Button type="submit" size="sm">Simpan</Button></div></form></div>{/if}
{#if uhqImportOpen}<div role="dialog" aria-modal="true" aria-label="Impor peserta UHQ" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4"><form onsubmit={imporPesertaUHQ} class="dialog-panel w-full max-w-2xl rounded-2xl bg-white p-5"><button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => uhqImportOpen = false}>×</button><h3 class="text-lg font-semibold">Impor peserta UHQ</h3><p class="mt-1 text-sm text-muted">Format kolom: NIS;TargetAwal;TargetAkhir;PraUHQ;Udzur. Baris gagal akan diunduh sebagai CSV.</p><textarea bind:value={uhqCsv} rows="12" class="mt-3 w-full rounded-lg border border-line p-3 font-mono text-xs"></textarea><div class="mt-4 flex justify-end gap-2"><Button type="submit" size="sm">Impor</Button></div></form></div>{/if}
{#if examEntry}<div role="dialog" aria-modal="true" aria-label="Setoran UHQ" tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4"><form onsubmit={simpanSetoranUjian} class="dialog-panel max-h-[90dvh] w-full max-w-xl overflow-auto rounded-xl bg-white p-5"><button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => examEntry = null}>×</button><h3 class="font-semibold">Setoran UHQ - {examEntry.nama}</h3>{#if errorMessage}<p role="alert" class="mt-3 text-sm text-rose-700">{errorMessage}</p>{/if}<div class="mt-4 grid gap-3 sm:grid-cols-2"><label class="text-sm">Sesi<select bind:value={examEntry.sesi} class="exam-field"><option value="P">Pagi</option><option value="S">Sore</option><option value="M">Malam</option></select></label><label class="text-sm">Jenis<select bind:value={examEntry.jenis} class="exam-field"><option>Ujian</option><option>Latihan</option></select></label>{#each [['a','Kelancaran'],['b','Fashohah'],['c','Tajwid']] as [key,label]}<label class="text-sm">{label}<select bind:value={examEntry[key]} class="exam-field"><option>A</option><option>B</option><option>C</option></select></label>{/each}<label class="text-sm">Halaman dari<input bind:value={examEntry.halaman_dari} class="exam-field" /></label><label class="text-sm">Halaman sampai<input bind:value={examEntry.halaman_sampai} class="exam-field" /></label></div><div class="mt-4 flex justify-end gap-2"><Button type="submit" size="sm">Simpan</Button></div></form></div>{/if}
<style>
	.exam-field { display:block; width:100%; margin-top:4px; padding:8px 12px; border:1px solid var(--color-line); border-radius:8px; background:var(--color-paper); }
	.month-nav { display:grid; place-items:center; width:34px; height:34px; border:1px solid var(--color-line); border-radius:999px; background:var(--color-paper); color:var(--color-ink); font-size:20px; line-height:1; cursor:pointer; transition:background .15s,border-color .15s,transform .15s; }
	.month-nav:hover { background:var(--color-cream); border-color:var(--color-leaf); }
	.month-nav:active { transform:scale(.94); }
	.calendar-toolbar { display:flex; align-items:center; justify-content:center; gap:10px; margin-bottom:12px; }
	.month-picker-wrap { position:relative; display:flex; justify-content:center; }
	.month-picker-label { display:inline-flex; align-items:center; justify-content:center; gap:7px; min-width:11rem; padding:7px 14px; border:1px solid var(--color-line); border-radius:999px; background:var(--color-paper); color:var(--color-ink); font-size:12px; font-weight: 600; cursor:pointer; text-transform:capitalize; transition:background .15s,border-color .15s; }
	.month-picker-label:hover { background:var(--color-cream); border-color:var(--color-leaf); }
	.month-caret { color:var(--color-muted); font-size:9px; line-height:1; }
	.month-pop-backdrop { position:fixed; inset:0; z-index:55; border:0; background:transparent; cursor:default; }
	.month-pop { position:fixed; z-index:56; width:276px; padding:12px; border:1px solid var(--color-line); border-radius:14px; background:var(--color-paper); box-shadow:0 18px 48px rgba(20,50,34,.18); }
	.month-pop-head { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:10px; }
	.month-pop-head strong { font-size:14px; font-weight:700; color:var(--color-ink); }
	.month-pop-head button { display:grid; place-items:center; width:28px; height:28px; border:1px solid var(--color-line); border-radius:8px; background:var(--color-paper); color:var(--color-ink); font-size:18px; line-height:1; cursor:pointer; }
	.month-pop-head button:hover { background:var(--color-cream); }
	.month-pop-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; }
	.month-pop-item { padding:8px 4px; border:1px solid transparent; border-radius:8px; background:var(--color-cream); color:var(--color-ink); font-size:12px; font-weight: 600; cursor:pointer; transition:background .12s,border-color .12s; }
	.month-pop-item:hover { border-color:var(--color-leaf); background:#f1f8f3; }
	.month-pop-item.aktif { border-color:var(--color-leaf); background:#e6f5ec; color:#0b5d33; font-weight:700; }
	.calendar-grid { display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); gap:5px; }
	.calendar-weekdays { margin-bottom:6px; padding:4px 2px; border:1px solid #edf2ee; border-radius:10px; background:#f7faf8; color:#64746b; text-align:center; font-size:10px; font-weight:700; letter-spacing:.05em; text-transform:uppercase; }
	.calendar-weekdays > div { padding:5px 2px; }
	.calendar-day,.calendar-empty { position:relative; min-width:0; min-height:58px; padding:7px; border:1px solid transparent; border-radius:10px; }
	.calendar-day { display:flex; flex-direction:column; align-items:flex-start; gap:5px; border-color:#edf2ee; background:var(--color-paper); color:var(--color-ink); text-align:left; cursor:pointer; transition:background .12s,border-color .12s,box-shadow .12s,transform .12s; }
	.calendar-day:hover { border-color:#cfe5d8; background:#f6faf7; box-shadow:0 2px 8px rgba(31,109,78,.07); transform:translateY(-1px); }
	.calendar-day.effective { background:#f1f9f4; }
	.calendar-day.manual { background:#fff9ec; }
	.calendar-day.weekend .calendar-day-number { color:#b45309; }
	.calendar-day.selected { border-color:var(--color-leaf); background:#eef8f2; box-shadow:0 0 0 2px rgba(0,153,51,.18); }
	.calendar-day.today .calendar-day-number { display:inline-grid; place-items:center; min-width:19px; height:19px; padding:0 4px; border-radius:999px; background:var(--color-leaf); color:#fff; font-weight:700; }
	.calendar-day.today.weekend .calendar-day-number { color:#fff; }
	.calendar-day-number { font-size:11px; font-weight: 600; line-height:1; }
	.calendar-day-sessions { display:flex; flex-wrap:wrap; gap:2px; }
	.calendar-day-sessions i { display:grid; place-items:center; min-width:15px; height:14px; padding:0 3px; border-radius:4px; background:#dcefe4; color:#1f6d4e; font-size:8px; font-style:normal; font-weight:700; line-height:1; }
	.calendar-day-holiday { color:#8a9a90; font-size:8px; font-weight:600; }
	.calendar-manual-dot { position:absolute; top:6px; right:6px; width:5px; height:5px; border-radius:50%; background:#d9942d; box-shadow:0 0 0 2px #fff8e9; }
	.calendar-editor { align-self:stretch; padding:15px; border:1px solid var(--color-line); border-radius:10px; background:#fbfdfb; }
	.calendar-status { padding:4px 8px; border-radius:999px; font-size:9px; font-weight:700; }
	.active-status { background:#e4f4ea; color:#27744f; }
	.manual-status { background:#fff0d4; color:#9b641a; }
	.neutral-status { background:var(--color-cream); color:var(--color-muted); }
	.session-choice { display:flex; align-items:center; gap:6px; min-height:34px; padding:6px 8px; border:1px solid var(--color-line); border-radius:7px; background:var(--color-paper); color:var(--color-ink); font-size:11.5px; font-weight:600; }
	.session-choice input { accent-color:var(--color-leaf); }
	.legend-dot { display:inline-block; width:7px; height:7px; margin-right:4px; border-radius:50%; }
	.effective-dot { background:#6bb889; }
	.holiday-dot { background:#c7d0ca; }
	.manual-dot { background:#d9942d; }
	/* Satu layar penuh: kartu tahun (kiri) dan kalender (kanan) mengisi tinggi
	   yang tersedia; daftar tahun dan panel kalender mengatur scroll sendiri. */
	.academic-layout { display:flex; flex-direction:column; gap:16px; flex:1; min-height:0; }
	.academic-card { display:flex; flex-direction:column; min-height:0; overflow:hidden; border:1px solid var(--color-line); border-radius:16px; background:var(--color-paper); }
	.academic-card-head { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:16px 18px; border-bottom:1px solid var(--color-line); }
	.academic-icon-btn { display:grid; place-items:center; width:32px; height:32px; flex:0 0 auto; border:1px solid var(--color-line); border-radius:9px; background:var(--color-paper); color:var(--color-ink); font-size:20px; font-weight:600; line-height:1; cursor:pointer; }
	.academic-icon-btn:hover { background:var(--color-cream); border-color:var(--color-leaf); }
	.academic-manage-btn { flex:0 0 auto; padding:7px 12px; border:1px solid var(--color-line); border-radius:9px; background:var(--color-paper); color:var(--color-ink); font-size:12px; font-weight: 600; cursor:pointer; }
	.academic-manage-btn:hover { background:var(--color-cream); border-color:var(--color-leaf); }
	.academic-year-list { display:flex; flex-direction:column; gap:8px; padding:12px; flex:1; min-height:0; overflow-y:auto; }
	.academic-year { flex:0 0 auto; overflow:hidden; border:1px solid var(--color-line); border-radius:12px; background:var(--color-paper); transition:border-color .15s ease, box-shadow .15s ease; }
	.academic-year:hover { border-color:#cfe5d8; }
	.academic-year-head { display:block; width:100%; padding:12px 14px 8px; border:0; background:transparent; color:var(--color-ink); text-align:left; cursor:pointer; }
	.academic-year-head:hover { background:color-mix(in srgb,var(--color-leaf) 5%,var(--color-paper)); }
	.academic-year-name { font-size:15px; font-weight: 600; line-height:1.2; }
	.academic-year-meta { display:block; margin-top:3px; color:var(--color-muted); font-size:11.5px; line-height:1.35; }
	.academic-year-actions { display:flex; flex-wrap:wrap; gap:6px; padding:0 12px 12px; }
	.mid-tabs { display:flex; flex-wrap:wrap; gap:6px; margin-top:16px; padding-bottom:12px; border-bottom:1px solid var(--color-line); }
	.mid-tab { display:inline-flex; align-items:center; gap:7px; padding:7px 11px; border:1px solid var(--color-line); background:var(--color-paper); color:var(--color-muted); font-size:12px; font-weight: 600; cursor:pointer; }
	.mid-tab:hover { background:var(--color-cream); }
	.mid-tab.aktif { border-color:var(--color-leaf); background:color-mix(in srgb,var(--color-leaf) 8%,var(--color-paper)); color:var(--color-ink); }
	.mid-panel { padding-top:14px; }
	/* Tinggi tetap agar dialog tidak berubah ukuran saat berpindah tab Mid. */
	.dialog-mid { height:480px; }
	.academic-calendar-body { display:flex; flex-direction:column; padding:12px; flex:1; min-height:0; overflow:hidden; }
	.calendar-block { display:flex; flex-direction:column; flex:1; min-height:0; padding:14px; border:1px solid var(--color-line); border-radius:12px; background:var(--color-paper); overflow:auto; }
	.calendar-days { flex:1; min-height:0; grid-auto-rows:minmax(56px,1fr); }
	@media (min-width:1024px) {
		.academic-layout { display:grid; grid-template-columns:minmax(300px,0.85fr) minmax(0,1.9fr); grid-template-rows:minmax(0,1fr); align-items:stretch; }
		.academic-calendar-body { padding:12px; }
	}
	@media (max-width:640px) {
		.calendar-day,.calendar-empty { min-height:50px; padding:5px; }
		.calendar-day-sessions i { min-width:13px; height:12px; font-size:7px; }
		.month-picker-label { min-width:9rem; padding:6px 10px; font-size:12px; }
		.calendar-editor { padding:12px; }
	}
	/* Tahun ajaran, kalender, dan dialog Mid tetap nyaman di HP. */
	@media (max-width:767px) {
		.academic-card-head { flex-wrap:wrap; padding:14px; }
		.academic-calendar-body { padding:10px; }
		.calendar-block { padding:10px; }
		.calendar-toolbar { gap:6px; }
		.month-picker-wrap { flex:1; }
		.month-picker-label { width:100%; min-width:0; }
		.academic-year-actions :global(button) { flex:1 1 calc(50% - 6px); min-height:40px; justify-content:center; }
		.dialog-mid { height:auto; max-height:calc(100dvh - var(--ds-topbar-height-mobile, 58px) - 24px); }
		:global(.hapus-tahun-submit) { background:#b4233b !important; color:#fff !important; }
		:global(.hapus-tahun-submit:hover:not(:disabled)) { background:#8f1c30 !important; }
		.mid-tabs { flex-wrap:nowrap; overflow-x:auto; padding-bottom:10px; }
		.mid-tab { flex:0 0 auto; }
	}
</style>
