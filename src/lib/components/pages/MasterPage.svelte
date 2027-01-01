<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { api, unduhCsv } from '#lib/api.js';
	import { toast } from '#lib/toast.js';
	import { batasTahunAktif } from '#lib/tahun-ajaran.js';
	import ImportData from './ImportData.svelte';
	import Button from '../ui/Button.svelte';
	import SearchField from '../ui/SearchField.svelte';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import KonfirmasiHapus from '../ui/KonfirmasiHapus.svelte';
	import DateField from '../ui/DateField.svelte';
	import Skeleton from '../ui/Skeleton.svelte';
	import SkeletonTabel from '../ui/SkeletonTabel.svelte';
	import { hitungAngka } from '#lib/actions/number-counter.js';
	import { formatTanggalSingkat } from '#lib/tanggal.js';
	import { perbaruiSandiDiingat } from '#lib/ingat-akun.js';
	import { BARIS_PER_HALAMAN, paginasiDinamis } from '#lib/actions/paginasi.js';
	let { module, user } = $props();
	let rows = $state<any[]>([]);
	let people = $state<any[]>([]);
	let groups = $state<any[]>([]);
	let years = $state<any[]>([]);
	let regions = $state<any[]>([]);
	let settings = $state<Record<string, any>>({});
	let sesiConfig = $state<any>(null);
	let peopleGroup = $state(module === 'staf' ? 'staf' : 'asatidz');
	let peopleTab = $state('all');
	let statusFilter = $state('');
	let studentTab = $state('all');
	let groupStatusFilter = $state('all');
	let programFilter = $state('');
	let sumberFilter = $state('');
	let sinkronBusy = $state(false);
	let studentHistory = $state<any>(null);
	let placementHistoryPage = $state(1);
	let rollingHistoryPage = $state(1);
	let importDialog = $state('');
	let groupView = $state('kelompok');
	let students = $state<any[]>([]);
	let groupDialog = $state<any>(null);
	let regionName = $state('');
	let regionEdit = $state('');
	let regionEditNama = $state('');
	let sesiBerubah = $state(false);
	let transfers = $state<any[]>([]);
	let selectedMentor = $state('');
	let groupSearch = $state('');
	let profile = $state<any>({});
	let search = $state('');
	let santriPage = $state(1);
	let santriPageSize = $state(BARIS_PER_HALAMAN);
	let santriTotal = $state(0);
	let santriHalamanCount = $state(1);
	let santriRingkasan = $state<any>(null);
	let santriCariTimer: any = null;
	let santriMuatSeq = 0;
	let loading = $state(true);
	let errorMessage = $state('');
	let notice = $state('');
	let formOpen = $state(false);
	let hapusOpen = $state(false);
	let form = $state<any>({ peran: [], status: 'Aktif' });
	let credentials = $state<any[]>([]);
	let exportData = $state<any>(null);
	let selectedSetting = $state('');
	let settingText = $state('');
	let passwordForm = $state({ current: '', next: '', repeat: '' });
	let delegationForm = $state<any>({ kelompok_id: '', target_kelompok_id: '', mulai: '', selesai: '', sesi: 'pagi,sore', alasan: '' });
	let batasTanggal = $state<{ min: string; max: string } | null>(null);
	let fotoBusy = $state(false);
	let fotoError = $state('');
	let fotoInput = $state<HTMLInputElement | null>(null);
	let pushDidukung = $state(true);
	let pushAktif = $state(false);
	let pushBusy = $state(false);
	let pushPerangkat = $state(0);
	let pushKunci = $state('');
	$effect(() => { if (notice) { const pesan = notice; notice = ''; toast.success(pesan); } });
	$effect(() => { if (errorMessage) { const pesan = errorMessage; errorMessage = ''; toast.error(pesan); } });
	$effect(() => { if (fotoError) { const pesan = fotoError; fotoError = ''; toast.error(pesan); } });
	const fotoAkunUrl = $derived(profile.foto_versi ? `/api/orang/akun-saya/foto?v=${encodeURIComponent(profile.foto_versi)}` : '');
	const inisialAkun = $derived((profile.nama || user.nama || user.orang_id || '?').trim().split(/\s+/).slice(0, 2).map((bagian: string) => bagian[0]).join('').toUpperCase());
	const pengaturanLanjutanEnabled = false;

	const roleOptions = [
		{ value: 'muhaffidh', label: 'Muhaffidh' }, { value: 'mursyid', label: 'Mursyid' },
		{ value: 'mudir_aam', label: 'Mudir Aam' }, { value: 'mudir_ketahfidhan', label: 'Mudir Ketahfidhan' },
		{ value: 'admin', label: 'Admin' }, { value: 'sekretaris', label: 'Sekretaris' },
		{ value: 'operator', label: 'Operator' }, { value: 'super_admin', label: 'Super Admin' }
	];
	const peranAkun = $derived((profile.peran || []).map((kode: string) => roleOptions.find((role) => role.value === kode)?.label || kode).join(', '));
	const dayNames = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
	const hariSingkat = ['Ahd', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
	const sesiPilihan = [['pagi', 'Pagi', '☀'], ['sore', 'Sore', '◒'], ['malam', 'Malam', '☾']];
	const bolehKelolaWilayah = $derived(user.peran.some((role: string) => ['admin', 'super_admin'].includes(role)));
	const totalSesiAktif = $derived.by(() => Object.values(sesiConfig?.per_hari || {}).reduce((total: number, daftar: any) => total + (Array.isArray(daftar) ? daftar.length : 0), 0));
	const hariTerpakai = $derived.by(() => Object.values(sesiConfig?.per_hari || {}).filter((daftar: any) => Array.isArray(daftar) && daftar.length).length);
	const titles: Record<string, string> = { asatidz: 'Asatidz', staf: 'Staf BMTK', santri: 'Santri', kelompok: "Kelompok Tasmi'", alihkan: 'Alihkan Kelompok', pengaturan: 'Pengaturan', akun: 'Akun Saya' };
	const activeTitle = $derived(['asatidz', 'staf'].includes(module) ? (peopleGroup === 'staf' ? 'Staf BMTK' : 'Asatidz') : titles[module]);
	const filteredRows = $derived(module === 'santri' ? rows : rows.filter((row) => {
		const roleMatches = peopleTab === 'all' || (peopleTab === 'mudir' ? row.peran?.some((role: string) => role.startsWith('mudir')) : row.peran?.includes(peopleTab));
		const groupMatches = module !== 'kelompok' || groupStatusFilter === 'all' || (groupStatusFilter === 'aktif' ? Boolean(row.aktif) : !row.aktif);
		const santriMatches = module !== 'santri' || ((!programFilter || row.program === programFilter) && (studentTab === 'belum' ? !row.kelompok_id : studentTab === 'all' || (studentTab === 'aktif' ? row.status === 'Aktif' : row.status !== 'Aktif')));
		return JSON.stringify(row).toLowerCase().includes(search.toLowerCase()) && (!statusFilter || row.status === statusFilter) && (!['asatidz', 'staf'].includes(module) || roleMatches) && groupMatches && santriMatches;
	}));
	const peopleTabs = $derived(peopleGroup === 'asatidz' ? [['all', 'Semua'], ['muhaffidh', 'Muhaffidh'], ['mursyid', 'Mursyid'], ['mudir', 'Mudir']] : [['all', 'Semua'], ['admin', 'Admin'], ['sekretaris', 'Sekretaris'], ['operator', 'Operator']]);
	const peopleStats = $derived([
		[peopleGroup === 'asatidz' ? 'Total asatidz' : 'Total staf', rows.length],
		['Aktif', rows.filter((row) => row.status === 'Aktif').length],
		['Belum ganti sandi', rows.filter((row) => row.sandiAwal).length],
		[peopleGroup === 'asatidz' ? 'Muhaffidh' : 'Admin', rows.filter((row) => row.peran?.includes(peopleGroup === 'asatidz' ? 'muhaffidh' : 'admin')).length],
		[peopleGroup === 'asatidz' ? 'Mursyid' : 'Operator', rows.filter((row) => row.peran?.includes(peopleGroup === 'asatidz' ? 'mursyid' : 'operator')).length],
		['Punya kontak', rows.filter((row) => row.email || row.telepon).length]
	]);
	function toneStatInfo(label: string) {
		if (/belum|tidak/i.test(label)) return 'tint-sand';
		if (/takhassus|mak|tasmi|setoran|roling/i.test(label)) return 'tint-mint';
		return 'tint-sage';
	}
	const visibleRows = $derived.by(() => {
		if (module === 'santri') return rows;
		if (module === 'kelompok') {
			const urutanProgram = (program: string) => ({ Biasa: 0, Takhassus: 1, MAK: 2, Khotimin: 3 }[program] ?? 4);
			const urutanKelas = (nilai: string) => {
				const angka = Number(String(nilai ?? ''));
				return Number.isFinite(angka) && angka > 0 ? angka : 99;
			};
			return [...filteredRows].sort((a, b) =>
				urutanKelas(a.tingkat_urut) - urutanKelas(b.tingkat_urut) ||
				urutanProgram(a.program) - urutanProgram(b.program) ||
				String(a.nama_muhaffidh || '').localeCompare(String(b.nama_muhaffidh || ''), 'id', { numeric: true, sensitivity: 'base' }) ||
				String(a.nama || '').localeCompare(String(b.nama || ''), 'id', { numeric: true, sensitivity: 'base' }) ||
				(Number(a.nomor) || 0) - (Number(b.nomor) || 0)
			);
		}
		return filteredRows;
	});
	const santriPageCount = $derived(module === 'santri' ? santriHalamanCount : Math.max(1, Math.ceil(visibleRows.length / santriPageSize)));
	const tableRows = $derived(module === 'santri' ? rows : visibleRows.slice((santriPage - 1) * santriPageSize, santriPage * santriPageSize));
	const placementHistoryRows = $derived((studentHistory?.penempatan || []).slice((placementHistoryPage - 1) * BARIS_PER_HALAMAN, placementHistoryPage * BARIS_PER_HALAMAN));
	const rollingHistoryRows = $derived((studentHistory?.roling || []).slice((rollingHistoryPage - 1) * BARIS_PER_HALAMAN, rollingHistoryPage * BARIS_PER_HALAMAN));
	const placementHistoryPageCount = $derived(Math.max(1, Math.ceil((studentHistory?.penempatan?.length || 0) / BARIS_PER_HALAMAN)));
	const rollingHistoryPageCount = $derived(Math.max(1, Math.ceil((studentHistory?.roling?.length || 0) / BARIS_PER_HALAMAN)));
	const infoHalaman = $derived(module === 'santri'
		? {
			dari: santriTotal ? (santriPage - 1) * BARIS_PER_HALAMAN + 1 : 0,
			sampai: Math.min(santriPage * BARIS_PER_HALAMAN, santriTotal),
			total: santriTotal,
		}
		: {
			dari: visibleRows.length ? (santriPage - 1) * santriPageSize + 1 : 0,
			sampai: Math.min(santriPage * santriPageSize, visibleRows.length),
			total: visibleRows.length,
		});
	const santriStatistik = $derived([
		['Total santri', santriRingkasan?.total ?? 0],
		['Aktif', santriRingkasan?.aktif ?? 0],
		['Belum dapat kelompok', santriRingkasan?.belum ?? 0],
		['Biasa', santriRingkasan?.biasa ?? 0],
		['Takhassus', santriRingkasan?.takhassus ?? 0],
		['MAK', santriRingkasan?.mak ?? 0],
	]);

	const rollingThreshold = new Date(new Date().setMonth(new Date().getMonth() - 1)).toISOString().slice(0, 10);
	const groupStudents = $derived.by(() => {
		const query = groupSearch.trim().toLowerCase();
		const result = students.filter((student) => student.kelompok_id && (!selectedMentor || groupView !== 'mursyid' || String(student.mursyid_id || rows.find((group) => group.id === student.kelompok_id)?.mursyid_id || '') === String(selectedMentor)) && JSON.stringify(student).toLowerCase().includes(query));
		return groupView === 'mursyid' ? [...result].sort((a, b) => Number(!b.roling_tanggal || b.roling_tanggal < rollingThreshold) - Number(!a.roling_tanggal || a.roling_tanggal < rollingThreshold) || String(a.nama).localeCompare(String(b.nama), 'id')) : result;
	});

	const ANGKA_KELAS = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6' };
	function kelasDasar(nilai: unknown) {
		const teks = String(nilai ?? '').trim();
		if (!teks) return '';
		if (/^takmili/i.test(teks)) return 'Takmili';
		const angka = teks.match(/^([1-6])(?![0-9])/);
		if (angka) return angka[1];
		const romawi = teks.match(/^(VI|IV|V|III|II|I)(?![A-Za-z])/i);
		if (romawi) return ANGKA_KELAS[romawi[1].toLowerCase() as keyof typeof ANGKA_KELAS];
		return teks;
	}
	function kelasTidakSesuai(siswa: any, grup: any) {
		return Boolean(grup?.tingkat) && kelasDasar(siswa.tingkat) !== kelasDasar(grup.tingkat);
	}
	function kelompokKhotimin(grup: any) {
		const program = String(grup?.program || '').toLowerCase();
		const jenis = String(grup?.jenis || '').toLowerCase();
		return program === 'khotimin' || jenis === 'khotimin';
	}
	function programKelompokCocok(program: string, grup: any) {
		if (!grup) return true;
		if (kelompokKhotimin(grup)) return true;
		return String(program || '').toLowerCase() === String(grup.program || '').toLowerCase();
	}
	function programTidakSesuai(siswa: any, grup: any) {
		return Boolean(grup?.program) && !programKelompokCocok(siswa.program, grup);
	}
	function opsiKelompok(program: string) {
		return groups.filter((grup) => programKelompokCocok(program, grup) || grup.id === form.kelompok_id);
	}
	const kelompokDialog = $derived(rows.find((row) => row.id === groupDialog?.id) || null);
	const anggotaKelompok = $derived(groupDialog?.id ? students.filter((student) => student.kelompok_id === groupDialog.id) : []);
	const bubarPindah = $derived(anggotaKelompok.filter((student) => groupDialog?.type === 'bubar' && groupDialog?.pindahan?.[student.nis]).length);

	onMount(() => {
		void muat();
		if (module !== 'santri') return;
		// Data hafalan (setoran muhaffidh) dan rolling (roling mursyid) harus
		// mengikuti input terbaru tanpa memuat ulang halaman.
		let sedangSegarkan = false;
		const segarkan = async () => {
			if (sedangSegarkan || document.visibilityState === 'hidden') return;
			sedangSegarkan = true;
			try {
				await muatSantri();
			} catch {
				// Penyegaran latar gagal: biarkan data lama tetap tampil.
			} finally {
				sedangSegarkan = false;
			}
		};
		const timer = setInterval(segarkan, 15000);
		const saatFokus = () => { void segarkan(); };
		const saatTerlihat = () => { if (document.visibilityState === 'visible') void segarkan(); };
		window.addEventListener('focus', saatFokus);
		document.addEventListener('visibilitychange', saatTerlihat);
		return () => {
			clearInterval(timer);
			if (santriCariTimer) clearTimeout(santriCariTimer);
			window.removeEventListener('focus', saatFokus);
			document.removeEventListener('visibilitychange', saatTerlihat);
		};
	});

	async function muatSantri() {
		const seq = ++santriMuatSeq;
		const q = new URLSearchParams({ halaman: String(santriPage), limit: String(BARIS_PER_HALAMAN) });
		if (studentTab !== 'all') q.set('tab', studentTab);
		if (programFilter) q.set('program', programFilter);
		if (sumberFilter) q.set('sumber', sumberFilter);
		if (search.trim()) q.set('cari', search.trim());
		const data: any = await api(`/santri?${q.toString()}`);
		if (seq !== santriMuatSeq) return; // respons lama: filter sudah berubah
		rows = data.baris || [];
		santriTotal = Number(data.total) || 0;
		santriHalamanCount = Math.max(1, Number(data.totalHalaman) || 1);
		santriRingkasan = data.ringkasan || null;
		if (santriPage > santriHalamanCount) santriPage = santriHalamanCount;
	}

	function gantiHalamanSantri(target: number) {
		const next = Math.min(Math.max(target, 1), santriPageCount);
		if (next === santriPage) return;
		santriPage = next;
		void muatSantri().catch((error) => { errorMessage = error instanceof Error ? error.message : 'Data santri belum dapat dimuat.'; });
	}

	function ubahFilterSantri() {
		santriPage = 1;
		void muatSantri().catch((error) => { errorMessage = error instanceof Error ? error.message : 'Data santri belum dapat dimuat.'; });
	}

	function cariSantri() {
		santriPage = 1;
		if (santriCariTimer) clearTimeout(santriCariTimer);
		santriCariTimer = setTimeout(() => {
			void muatSantri().catch((error) => { errorMessage = error instanceof Error ? error.message : 'Data santri belum dapat dimuat.'; });
		}, 300);
	}

	function filterSantriAktif() {
		return {
			tab: studentTab,
			program: programFilter,
			sumber: sumberFilter,
			cari: search.trim(),
		};
	}

	function formatWaktuSinkron(value: unknown) {
		const waktu = new Date(String(value || ''));
		if (!Number.isFinite(waktu.getTime())) return '';
		return new Intl.DateTimeFormat('id-ID', {
			day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
		}).format(waktu);
	}

	async function sinkronDataInduk() {
		if (sinkronBusy) return;
		const yakin = window.confirm(
			'Sinkronkan Data Master Santri PUTRA dari Buku Induk?\n\n'
			+ 'Saat ini hanya santri putra (pondok PA) yang diambil dari Buku Induk. '
			+ 'NIS, Nama, Kelas, dan Asal santri Data Induk akan diperbarui. '
			+ 'Program, Kategori, Status, Kelompok, dan Mursyid tetap dipertahankan.\n\n'
			+ 'Santri Data Induk yang tidak lagi muncul di Buku Induk akan diarsipkan; riwayatnya tetap tersimpan.'
		);
		if (!yakin) return;
		sinkronBusy = true;
		errorMessage = '';
		notice = '';
		try {
			const hasil = await api('/santri/sinkron/data-induk', { method: 'POST', body: {} });
			notice = `Sinkronisasi Data Induk selesai: ${hasil.baru} baru, ${hasil.diperbarui} diperbarui`
				+ `${hasil.diaktifkan_kembali ? `, ${hasil.diaktifkan_kembali} diaktifkan kembali` : ''}, `
				+ `${hasil.diarsipkan} diarsipkan. Total dari Buku Induk (putra): ${hasil.total_api} santri.`;
			await muat();
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Sinkronisasi Data Induk belum berhasil. Data lokal tidak diubah.';
		} finally {
			sinkronBusy = false;
		}
	}

	async function muat() {
		loading = true;
		errorMessage = '';
		try {
			void batasTahunAktif().then((batas) => { batasTanggal = batas; });
			if (module === 'asatidz' || module === 'staf') {
				rows = await api(`/orang?grup=${peopleGroup}`);
			} else if (module === 'santri') {
				[groups, years, people] = await Promise.all([api('/master/kelompok'), api('/master/tahun'), api('/orang')]);
				await muatSantri();
			} else if (module === 'kelompok') {
				[rows, years, people, regions, students, transfers] = await Promise.all([api('/master/kelompok'), api('/master/tahun'), api('/orang'), api('/master/wilayah'), api('/santri'), api('/master/alihan')]);
			} else if (module === 'alihkan') {
				[rows, groups] = await Promise.all([api('/master/alihan'), api('/master/kelompok')]);
			} else if (module === 'pengaturan') {
				[settings, people, sesiConfig, regions] = await Promise.all([api('/master/pengaturan'), api('/orang/penanda-tangan'), api('/periode/kalender/konfigurasi'), api('/master/wilayah')]);
				const key = selectedSetting && selectedSetting !== 'sesi_tasmi' ? selectedSetting : Object.keys(settings).find((item) => item !== 'sesi_tasmi') || '';
				selectedSetting = key;
				settingText = key ? JSON.stringify(settings[key], null, 2) : '';
			} else if (module === 'akun') {
				profile = await api('/orang/akun-saya/profil');
				await cekPush();
			}
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Data belum dapat dimuat.';
		} finally { loading = false; }
	}

	function baru() {
		form = { peran: [peopleGroup === 'staf' ? 'operator' : 'muhaffidh'], status: 'Aktif', program: 'Biasa', kategori: 'Reguler', jenis: "Tasmi'", aktif: 1, kelas: '3A', nis: '', nama: '', asal: '', kelompok_id: '', mursyid_id: '' };
		if (module === 'kelompok') form = { nomor: rows.length + 1, jenis: "Tasmi'", tingkat: '', program: 'Biasa', muhaffidh_id: '', mursyid_id: '', wilayah: regions[0]?.nama || '', aktif: 1 };
		formOpen = true;
		notice = '';
		errorMessage = '';
	}

	function edit(row: any) {
		form = { ...row, peran: [...(row.peran || [])], aktif: row.aktif ? 1 : 0 };
		if (module === 'santri') {
			form.program = row.program || '';
			form.kategori = row.kategori || '';
			form.status = row.status || '';
		}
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
				const result = await api(form.id ? `/orang/${form.id}` : '/orang', { method: form.id ? 'PUT' : 'POST', body: form });
				if (result?.kredensial) credentials = [result.kredensial];
			} else if (module === 'santri') {
				await api(form._ada ? `/santri/${form.nis}` : '/santri', { method: form._ada ? 'PUT' : 'POST', body: form });
			} else if (module === 'kelompok') {
				await api(form.id ? `/master/kelompok/${form.id}` : '/master/kelompok', { method: form.id ? 'PUT' : 'POST', body: form });
			}
			formOpen = false; notice = 'Perubahan berhasil disimpan.'; await muat();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Perubahan belum dapat disimpan.'; }
	}

	async function ubahStatus(row: any) {
		if (row.status === 'Aktif' && !confirm(`Nonaktifkan ${row.nama}? Akunnya langsung mati.`)) return;
		try { await api(`/orang/${row.id}`, { method: 'PUT', body: { status: row.status === 'Aktif' ? 'Nonaktif' : 'Aktif' } }); await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Status belum dapat diubah.'; }
	}

	async function resetSandi(row: any) {
		if (!confirm(`Reset sandi ${row.nama} ke password123?`)) return;
		try { const result = await api(`/auth/reset-sandi/${row.id}`, { method: 'POST', body: { alasan: 'Reset dari Data Induk' } }); notice = `Sandi ${result.nama} direset. NIA: ${result.id}; sandi awal: ${result.sandi}.`; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Sandi belum dapat direset.'; }
	}

	async function ekspor() {
		try {
			const result = module === 'santri'
				? await api('/santri/ekspor/csv')
				: module === 'kelompok'
					? await api('/master/kelompok/ekspor/csv')
					: await api('/orang/ekspor/akun');
			exportData = {
				...result,
				judul: module === 'santri' ? 'Ekspor Santri' : module === 'kelompok' ? "Ekspor Kelompok Tasmi'" : 'Ekspor Akun'
			};
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Ekspor belum dapat dibuat.'; }
	}

	function bacaTandaTangan(event: Event) {
		const file = (event.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		const reader = new FileReader();
		reader.onload = () => { form = { ...form, tanda_tangan: String(reader.result) }; };
		reader.onerror = () => { errorMessage = 'Tanda tangan belum dapat dibaca.'; };
		reader.readAsDataURL(file);
	}

	async function lihatRiwayat(row: any) {
		placementHistoryPage = 1;
		rollingHistoryPage = 1;
		try { studentHistory = { nis: row.nis, ...(await api(`/santri/${encodeURIComponent(row.nis)}/riwayat`)) }; }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Riwayat belum dapat dimuat.'; }
	}

	async function aksiKelompok(event: SubmitEvent) {
		event.preventDefault();
		try {
			if (groupDialog.type === 'bubar') {
				const result = await api(`/master/kelompok/bubarkan/${groupDialog.id}`, { method: 'POST', body: { alasan: groupDialog.alasan, pindahan: groupDialog.pindahan } });
				notice = `Kelompok dibubarkan. ${result.dipindah || 0} santri dipindahkan; sisanya menjadi belum ditempatkan.`;
			}
			groupDialog = null;
			await muat();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Perubahan kelompok belum dapat disimpan.'; }
	}

	async function muatWilayah() {
		regions = await api('/master/wilayah');
	}

	async function wilayah(hapus = false, nama = regionName) {
		const bersih = nama.trim();
		if (!bersih) return;
		if (hapus && !window.confirm(`Hapus wilayah "${bersih}"? Wilayah yang masih dipakai kelompok tidak dapat dihapus.`)) return;
		try {
			await api(hapus ? '/master/wilayah/hapus' : '/master/wilayah', { method: 'POST', body: { nama: bersih } });
			errorMessage = '';
			notice = hapus ? `Wilayah "${bersih}" dihapus.` : `Wilayah "${bersih}" ditambahkan.`;
			regionName = '';
			await muatWilayah();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Wilayah belum dapat diubah.'; }
	}

	function mulaiEditWilayah(nama: string) {
		regionEdit = nama;
		regionEditNama = nama;
		errorMessage = '';
	}

	function batalEditWilayah() {
		regionEdit = '';
		regionEditNama = '';
	}

	async function simpanEditWilayah(event: SubmitEvent) {
		event.preventDefault();
		const lama = regionEdit;
		const baru = regionEditNama.trim();
		if (!lama) return;
		if (!baru) { errorMessage = 'Nama wilayah wajib diisi.'; return; }
		if (baru === lama) { batalEditWilayah(); return; }
		try {
			await api('/master/wilayah/ubah', { method: 'POST', body: { lama, baru } });
			errorMessage = '';
			notice = `Wilayah "${lama}" diubah menjadi "${baru}".`;
			batalEditWilayah();
			await muatWilayah();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Nama wilayah belum dapat diubah.'; }
	}

	async function hapusData(mode: 'semua' | 'tampil') {
		const daftar = visibleRows;
		const jumlahTampil = module === 'santri' ? santriTotal : daftar.length;
		if (mode === 'tampil' && !jumlahTampil) throw new Error('Tidak ada data yang tampil untuk dihapus.');
		errorMessage = '';
		notice = '';
		if (module === 'santri') {
			const result = await api('/santri/hapus', {
				method: 'POST',
				body: mode === 'semua' ? { mode: 'semua' } : { mode: 'tampil', filter: filterSantriAktif() }
			});
			hapusOpen = false;
			await muat();
			notice = mode === 'tampil'
				? `${result.dihapus} santri disembunyikan dari daftar. Riwayat setoran, roling, dan penempatan tetap tersimpan.`
				: `${result.dihapus} santri tahun ajaran ${result.tahun || ''} beserta setoran/roling terkait berhasil dihapus.`;
		} else if (module === 'kelompok') {
			const result = await api('/master/kelompok/hapus', {
				method: 'POST',
				body: mode === 'semua'
					? { mode: 'semua', tahun_id: rows[0]?.tahun_id || undefined }
					: { mode: 'tampil', ids: daftar.map((row) => row.id) }
			});
			hapusOpen = false;
			await muat();
			notice = mode === 'tampil'
				? `${result.dihapus} kelompok dihapus dari daftar. Santri menjadi belum berkelompok; setoran dan riwayat terkait tetap tersimpan.`
				: `${result.dihapus} kelompok beserta setoran dan seluruh riwayat terkait dihapus permanen.`;
		}
	}

	async function simpanPengaturan(event: SubmitEvent) {
		event.preventDefault();
		try {
			const value = JSON.parse(settingText);
			settings[selectedSetting] = await api(`/master/pengaturan/${selectedSetting}`, { method: 'PUT', body: value });
			notice = 'Pengaturan disimpan.';
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'JSON tidak valid atau pengaturan gagal disimpan.'; }
	}

	function ubahSesiHari(hari: number, id: string, aktif: boolean) {
		const daftar = new Set(sesiConfig.per_hari?.[hari] || []);
		if (aktif) daftar.add(id); else daftar.delete(id);
		sesiConfig = { ...sesiConfig, per_hari: { ...sesiConfig.per_hari, [hari]: [...daftar] } };
		sesiBerubah = true;
	}

	function semuaHariAktif(id: string) {
		return dayNames.every((_, hari) => (sesiConfig.per_hari?.[hari] || []).includes(id));
	}

	/** Klik nama sesi: pilih seluruh hari bila belum semua, atau kosongkan semuanya. */
	function aturSesiSemua(id: string) {
		const aktif = !semuaHariAktif(id);
		const perHari: Record<number, string[]> = { ...(sesiConfig.per_hari || {}) };
		for (let hari = 0; hari < dayNames.length; hari += 1) {
			const daftar = new Set(perHari[hari] || []);
			if (aktif) daftar.add(id); else daftar.delete(id);
			perHari[hari] = [...daftar];
		}
		sesiConfig = { ...sesiConfig, per_hari: perHari };
		sesiBerubah = true;
	}

	function aturSemuaSesi(aktif: boolean) {
		const perHari: Record<number, string[]> = {};
		for (let hari = 0; hari < dayNames.length; hari += 1) perHari[hari] = aktif ? sesiPilihan.map(([id]) => id) : [];
		sesiConfig = { ...sesiConfig, per_hari: perHari };
		sesiBerubah = true;
	}

	async function simpanSesiTasmi() {
		try {
			const configSimpan = { ...sesiConfig, katalog: (sesiConfig.katalog || []).map((item: any) => ({ ...item, aktif: 1 })) };
			sesiConfig = await api('/master/pengaturan/sesi_tasmi', { method: 'PUT', body: configSimpan });
			sesiBerubah = false;
			notice = "Pengaturan sesi tasmi' tersimpan.";
			errorMessage = '';
		} catch (error) { errorMessage = error instanceof Error ? error.message : "Pengaturan sesi tasmi' belum dapat disimpan."; }
	}

	async function pilihPeopleGroup(group: string) {
		peopleGroup = group;
		peopleTab = 'all';
		statusFilter = '';
		await muat();
	}

	async function simpanProfil(event: SubmitEvent) {
		event.preventDefault();
		try { profile = await api('/orang/akun-saya/profil', { method: 'PUT', body: { email: profile.email, telepon: profile.telepon } }); notice = 'Kontak akun tersimpan.'; }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Profil belum dapat disimpan.'; }
	}

	/** Potong tengah menjadi persegi lalu perkecil ke 256 px agar unggahan ringan. */
	async function siapkanFoto(file: File) {
		const bitmap = await createImageBitmap(file).catch(() => {
			throw new Error('Gambar tidak dapat dibaca. Coba file JPG, PNG, atau WebP lain.');
		});
		try {
			const sisi = Math.min(bitmap.width, bitmap.height);
			const kiri = (bitmap.width - sisi) / 2;
			const atas = (bitmap.height - sisi) / 2;
			const kanvas = document.createElement('canvas');
			kanvas.width = 256;
			kanvas.height = 256;
			const konteks = kanvas.getContext('2d');
			if (!konteks) throw new Error('Browser tidak mendukung pengolahan gambar.');
			konteks.fillStyle = '#ffffff';
			konteks.fillRect(0, 0, 256, 256);
			konteks.drawImage(bitmap, kiri, atas, sisi, sisi, 0, 0, 256, 256);
			return kanvas.toDataURL('image/jpeg', 0.85);
		} finally {
			bitmap.close();
		}
	}

	async function unggahFoto(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		fotoError = '';
		if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
			fotoError = 'Pilih gambar JPG, PNG, atau WebP.';
			return;
		}
		if (file.size > 10 * 1024 * 1024) {
			fotoError = 'Ukuran berkas maksimal 10 MB.';
			return;
		}
		fotoBusy = true;
		errorMessage = '';
		try {
			const foto = await siapkanFoto(file);
			const hasil = await api('/orang/akun-saya/foto', { method: 'PUT', body: { foto } });
			profile = { ...profile, foto_versi: hasil?.versi || new Date().toISOString() };
			await invalidateAll();
			notice = 'Foto profil tersimpan.';
		} catch (error) {
			fotoError = error instanceof Error ? error.message : 'Foto profil belum dapat disimpan.';
		} finally {
			fotoBusy = false;
		}
	}

	async function hapusFoto() {
		if (!window.confirm('Hapus foto profil? Avatar akan kembali memakai inisial nama.')) return;
		fotoBusy = true;
		fotoError = '';
		errorMessage = '';
		try {
			await api('/orang/akun-saya/foto', { method: 'DELETE' });
			profile = { ...profile, foto_versi: null };
			await invalidateAll();
			notice = 'Foto profil dihapus.';
		} catch (error) {
			fotoError = error instanceof Error ? error.message : 'Foto profil belum dapat dihapus.';
		} finally {
			fotoBusy = false;
		}
	}

	function urlBase64KeUint8(base64: string) {
		const padding = '='.repeat((4 - (base64.length % 4)) % 4);
		const aman = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
		const mentah = atob(aman);
		return Uint8Array.from([...mentah].map((c) => c.charCodeAt(0)));
	}

	async function cekPush() {
		if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
			pushDidukung = false;
			pushAktif = false;
			return;
		}
		pushDidukung = true;
		try {
			const info: any = await api('/notifikasi');
			pushPerangkat = Number(info?.push?.perangkat) || 0;
			pushKunci = String(info?.push?.kunci || '');
			const reg = await navigator.serviceWorker.ready;
			const sub = await reg.pushManager.getSubscription();
			pushAktif = Boolean(sub) && Notification.permission === 'granted';
		} catch {
			pushAktif = false;
		}
	}

	async function aktifkanPush() {
		if (pushBusy) return;
		pushBusy = true;
		errorMessage = '';
		try {
			if (!pushDidukung || typeof Notification === 'undefined') throw new Error('Browser ini belum mendukung notifikasi HP.');
			const izin = await Notification.requestPermission();
			if (izin !== 'granted') throw new Error('Izin notifikasi ditolak. Izinkan notifikasi Halaqah di pengaturan browser/HP.');
			if (!pushKunci) {
				const info: any = await api('/notifikasi');
				pushKunci = String(info?.push?.kunci || '');
			}
			if (!pushKunci) throw new Error('Kunci notifikasi server belum dikonfigurasi.');
			const reg = await navigator.serviceWorker.ready;
			const lama = await reg.pushManager.getSubscription();
			if (lama) {
				try { await lama.unsubscribe(); } catch { /* coba langganan baru */ }
			}
			const sub = await reg.pushManager.subscribe({
				userVisibleOnly: true,
				applicationServerKey: urlBase64KeUint8(pushKunci),
			});
			const hasil: any = await api('/notifikasi/push/langganan', {
				method: 'POST',
				body: { subscription: sub.toJSON() },
			});
			pushAktif = true;
			pushPerangkat = Number(hasil?.perangkat) || pushPerangkat;
			notice = 'Notifikasi HP aktif di perangkat ini.';
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Notifikasi HP belum dapat diaktifkan.';
		} finally {
			pushBusy = false;
		}
	}

	async function nonaktifkanPush() {
		if (pushBusy) return;
		pushBusy = true;
		errorMessage = '';
		try {
			const reg = await navigator.serviceWorker.ready;
			const sub = await reg.pushManager.getSubscription();
			const hasil: any = await api('/notifikasi/push/langganan', {
				method: 'DELETE',
				body: { endpoint: sub?.endpoint || '' },
			});
			if (sub) await sub.unsubscribe();
			pushAktif = false;
			pushPerangkat = Number(hasil?.perangkat) || 0;
			notice = 'Notifikasi HP dinonaktifkan untuk perangkat ini.';
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Notifikasi HP belum dapat dinonaktifkan.';
		} finally {
			pushBusy = false;
		}
	}

	async function kirimTesPush() {
		if (pushBusy) return;
		pushBusy = true;
		errorMessage = '';
		try {
			const hasil: any = await api('/notifikasi/push/tes', { method: 'POST', body: {} });
			if (Number(hasil?.terkirim) > 0) notice = `Notifikasi uji dikirim ke ${hasil.terkirim} perangkat.`;
			else if (Number(hasil?.perangkat) > 0) errorMessage = 'Notifikasi tersimpan di inbox, tetapi gagal dikirim ke perangkat. Periksa izin notifikasi HP.';
			else errorMessage = 'Belum ada perangkat dengan notifikasi HP aktif. Aktifkan notifikasi terlebih dahulu.';
			await cekPush();
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Notifikasi uji belum dapat dikirim.';
		} finally {
			pushBusy = false;
		}
	}

	async function gantiSandi(event: SubmitEvent) {
		event.preventDefault();
		if (passwordForm.next !== passwordForm.repeat) { errorMessage = 'Ulangan sandi baru belum sama.'; return; }
		try { await api('/auth/ganti-sandi', { method: 'POST', body: { sandi_lama: passwordForm.current, sandi_baru: passwordForm.next } }); perbaruiSandiDiingat(user.orang_id, passwordForm.next); profile = { ...profile, sandiAwal: false }; passwordForm = { current: '', next: '', repeat: '' }; notice = 'Sandi berhasil diganti.'; }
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
		if (module === 'asatidz' || module === 'staf') return [['id', 'ID'], ['nama', 'Nama'], ['peran', 'Peran'], ['status', 'Status'], ['email', 'Kontak']];
		if (module === 'santri') return [['nis', 'NIS'], ['nama', 'Nama'], ['kelas_program', 'Kelas / Program'], ['nomor_kelompok', 'Kelompok'], ['nama_mursyid', 'Mursyid'], ['posisi_kini_k', 'Data Hafalan'], ['roling_posisi', 'Rolling Santri'], ['status', 'Status']];
		if (module === 'kelompok') return [['nama', 'Kelompok'], ['tingkat_tampil', 'Kelas'], ['program', 'Program'], ['nama_muhaffidh', 'Muhaffidh'], ['nama_mursyid', 'Mursyid'], ['wilayah', 'Wilayah'], ['jumlah_santri', 'Santri'], ['aktif', 'Status']];
		return [['id', 'ID'], ['nama_penerima', 'Penerima'], ['mulai', 'Mulai'], ['selesai', 'Selesai'], ['sesi', 'Sesi'], ['status', 'Status']];
	}

	function cell(row: any, key: string) {
		const value = key.split('.').reduce((current, part) => current?.[part], row);
		if (Array.isArray(value)) return value.map((role) => role.replaceAll('_', ' ')).join(', ');
		if (key === 'aktif') return value ? 'Aktif' : 'Nonaktif';
		if (key === 'nomor_kelompok' && module === 'santri' && !row.kelompok_id) return 'Belum dapat kelompok';
		if (key === 'posisi_kini_k') {
			const posisi = formatPosisi(value);
			return posisi === '—' ? 'Belum ada setoran' : posisi;
		}
		if (key === 'roling_posisi') {
			if (!Number(value)) return '-';
			return formatPosisi(value);
		}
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

	function keteranganKelas(value: unknown) {
		const text = String(value || '').trim();
		if (!text) return 'Kelas wajib diisi. Format bebas, mis. 3A, 4 MA B, Takmili, atau nama kelas lain.';
		if (/^takmili/i.test(text)) return `Kelas disimpan apa adanya: tingkat Takmili · rombel ${text.slice(7).trim() || '—'}`;
		const match = text.match(/^([1-6])\s*([A-Za-z]+)?\s*([A-Za-z])?$/);
		if (!match) return `Kelas disimpan apa adanya: "${text}". Tidak perlu mengikuti format tertentu.`;
		const [, tingkat, tengah, akhir] = match;
		const jurusan = tengah && (akhir || tengah.length > 1) ? tengah.toUpperCase() : '—';
		const rombel = akhir?.toUpperCase() || (tengah?.length === 1 ? tengah.toUpperCase() : '—');
		return `Terbaca: tingkat ${tingkat} · jurusan ${jurusan} · rombel ${rombel}`;
	}
</script>

<div class="mb-5 flex flex-wrap items-end justify-between gap-4">
	<div><h2 class="text-xl font-semibold text-white">{activeTitle}</h2><p class="mt-1 text-sm text-white">Kelola data secara terpusat dan lihat perubahan terbaru.</p></div>
	{#if ['asatidz', 'staf', 'santri', 'kelompok'].includes(module)}

		<div class="master-page-actions flex flex-wrap items-center gap-2">
			{#if module === 'santri' && user.peran.some((role: string) => ['admin', 'super_admin'].includes(role))}
				<Button variant="secondary" onclick={sinkronDataInduk} disabled={sinkronBusy}>{sinkronBusy ? 'Menyinkronkan…' : 'Sinkron Data Induk'}</Button>
			{/if}
			{#if module === 'santri'}<Button variant="secondary" onclick={() => importDialog = 'santri'}>Impor Data Lokal</Button>
			{:else if module === 'kelompok'}<Button variant="secondary" onclick={() => importDialog = 'kelompok'}>Impor kelompok</Button><Button variant="secondary" onclick={() => importDialog = 'penempatan'}>Impor penempatan</Button>
			{:else}<Button variant="secondary" onclick={() => importDialog = 'orang'}>Impor</Button>{/if}
			{#if module !== 'kelompok'}<Button variant="secondary" onclick={ekspor}>Ekspor</Button>{:else}<Button variant="secondary" onclick={ekspor}>Ekspor kelompok</Button>{/if}
			{#if ['santri', 'kelompok'].includes(module) && user.peran.some((role: string) => ['admin', 'super_admin'].includes(role))}
				<Button type="button" variant="danger" onclick={() => { hapusOpen = true; errorMessage = ''; notice = ''; }}>Hapus data</Button>
			{/if}
			<Button onclick={() => formOpen ? formOpen = false : baru()}>{formOpen ? 'Tutup form' : module === 'santri' ? '+ Santri' : module === 'kelompok' ? '+ Kelompok' : peopleGroup === 'staf' ? '+ Staf' : '+ Asatidz'}</Button>
		</div>
	{/if}
</div>

{#if importDialog}<ImportData jenis={importDialog} {years} onclose={() => importDialog = ''} onsaved={(result) => { notice = importDialog === 'santri' ? `${result.diperbarui || 0} data lokal diperbarui${result.dilewati ? `, ${result.dilewati} baris tidak berubah` : ''}${result.belumKelompok ? `, ${result.belumKelompok} belum dapat kelompok` : ''}.` : `${result.valid || 0} baris disimpan.`; void muat(); }} />{/if}
{#if exportData}
	<div class="dialog-latar fixed inset-0 z-[100] grid place-items-center bg-black/45 p-4" role="presentation">
		<div role="dialog" aria-modal="true" aria-labelledby="export-title" class="dialog-panel w-full max-w-[880px] rounded-xl border border-line bg-white p-5 shadow-xl">
			<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => exportData = null}>×</button>
			<h3 id="export-title" class="mb-4 text-[17px] font-semibold">{exportData.judul}</h3>
			<pre class="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg border border-line p-3 text-[11px]">{exportData.csv.split(/\r?\n/).slice(0, 8).join('\n')}{exportData.csv.split(/\r?\n/).length > 8 ? '\n…' : ''}</pre>
			<div class="mt-4 flex flex-wrap justify-end gap-2"><button type="button" onclick={async () => { try { await navigator.clipboard.writeText(exportData.csv); notice = 'CSV disalin ke papan klip.'; } catch { errorMessage = 'Gagal menyalin CSV.'; } }} class="rounded-lg border border-line px-3 py-2 text-sm">Salin CSV</button><Button type="button" size="sm" onclick={() => unduhCsv(exportData.nama || 'ekspor-halaqah.csv', exportData.csv)}>Unduh .csv</Button></div>
		</div>
	</div>
{/if}

{#if credentials.length}
	<section class="mb-4 rounded-xl border border-line bg-white p-4" aria-label="Kredensial akun baru">
		<div class="flex items-center justify-between"><h3 class="font-semibold">Kredensial akun baru</h3><button type="button" onclick={() => credentials = []}>Tutup</button></div>
		<p class="mt-1 text-sm text-muted">Simpan dan sampaikan kredensial ini kepada pemilik akun.</p>
		{#each credentials as account}<p class="mt-2 text-sm"><strong>{account.nama}</strong> · NIA: {account.id} · Sandi: {account.sandi}</p>{/each}
	</section>
{/if}

{#if ['asatidz', 'staf'].includes(module)}
	<div class="mb-4 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
		{#each peopleStats as [label, value]}<div class={`master-stat-card ${toneStatInfo(label)}`}><p class="master-stat-label">{label}</p><p class="master-stat-value" use:hitungAngka={value}>{value}</p></div>{/each}
	</div>
	<div class="mb-4 flex flex-wrap gap-2 rounded-xl border border-line bg-white p-2" role="tablist" aria-label="Data pengabdi">
		<Button type="button" role="tab" variant={peopleGroup === 'asatidz' ? 'solid' : 'secondary'} aria-selected={peopleGroup === 'asatidz'} onclick={() => pilihPeopleGroup('asatidz')}>Asatidz</Button>
		<Button type="button" role="tab" variant={peopleGroup === 'staf' ? 'solid' : 'secondary'} aria-selected={peopleGroup === 'staf'} onclick={() => pilihPeopleGroup('staf')}>Staf BMTK</Button>
	</div>
{/if}

{#if module === 'santri'}
	{#if santriRingkasan}
		<div class="santri-sumber-info mb-4">
			<div class="santri-sumber-utama">
				<span class="sumber-badge api">Data Induk</span>
				<strong>{santriRingkasan.sumber_api ?? 0} santri</strong>
				<span class="santri-sumber-pemisah">·</span>
				<span class="sumber-badge">Manual</span>
				<strong>{santriRingkasan.sumber_manual ?? 0} santri</strong>
			</div>
			<p class="santri-sumber-waktu">
				{#if santriRingkasan.sinkron_terakhir}
					Sinkron terakhir: {formatWaktuSinkron(santriRingkasan.sinkron_terakhir)}
				{:else}
					Belum pernah disinkronkan dari Buku Induk.
				{/if}
			</p>
			<p class="santri-sumber-catatan">Sinkronisasi saat ini hanya mengambil santri putra dari Buku Induk. Asal diambil dari kabupaten/kota alamat kartu keluarga pada data Buku Induk. Program, Kategori, dan Status dibiarkan kosong dan diisi lewat Impor Data Lokal. Kelompok diatur di menu Kelompok.</p>
			{#if (santriRingkasan.sumber_api ?? 0) > 0}
				<p class="santri-sumber-catatan">NIS, Nama, Kelas, dan Asal santri Data Induk dikunci. Perubahan data tersebut dilakukan di Buku Induk lalu klik Sinkron Data Induk.</p>
			{/if}
		</div>
	{/if}
	<div class="mb-4 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
		{#each santriStatistik as [label, value]}
			<div class={`master-stat-card ${toneStatInfo(label)}`}><p class="master-stat-label">{label}</p><p class="master-stat-value" use:hitungAngka={value}>{value}</p></div>
		{/each}
	</div>
{/if}

{#if studentHistory}
	<div role="dialog" aria-modal="true" aria-label={`Riwayat — ${studentHistory.nis}`} tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4"><section class="dialog-panel max-h-[90dvh] w-full max-w-4xl overflow-auto rounded-xl border border-line bg-white p-5">
		<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => studentHistory = null}>×</button>
		<div class="flex items-center justify-between"><h3 class="font-semibold">Riwayat — {studentHistory.nis}</h3></div>
		<h4 class="mt-4 font-semibold">Riwayat penempatan</h4><div class="mt-2 overflow-x-auto" use:paginasiDinamis={{ data: studentHistory.penempatan?.length || 0 }}><table class="w-full min-w-[560px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="p-2">Tanggal</th><th class="p-2">Kelompok</th><th class="p-2">Mursyid</th><th class="p-2">Selesai</th><th class="p-2">Alasan</th></tr></thead><tbody>{#each placementHistoryRows as item}<tr class="border-b border-line"><td class="p-2">{item.mulai ? formatTanggalSingkat(item.mulai) : '—'}</td><td class="p-2">{item.nomor || '—'}</td><td class="p-2">{item.nama_mursyid || '—'}</td><td class="p-2">{item.selesai ? formatTanggalSingkat(item.selesai) : '—'}</td><td class="p-2">{item.alasan || '—'}</td></tr>{:else}<tr><td colspan="5" class="p-4 text-muted">Belum ada riwayat penempatan.</td></tr>{/each}</tbody></table></div><div data-paginasi class="flex items-center justify-between border-t border-line px-3 py-2"><span>Menampilkan {studentHistory.penempatan?.length ? (placementHistoryPage - 1) * BARIS_PER_HALAMAN + 1 : 0}–{Math.min(placementHistoryPage * BARIS_PER_HALAMAN, studentHistory.penempatan?.length || 0)} dari {studentHistory.penempatan?.length || 0}</span><div class="flex items-center gap-2"><button type="button" disabled={placementHistoryPage <= 1} onclick={() => placementHistoryPage--}>Sebelumnya</button><span class="pagination-active" aria-current="page">Halaman {placementHistoryPage}/{placementHistoryPageCount}</span><button type="button" disabled={placementHistoryPage >= placementHistoryPageCount} onclick={() => placementHistoryPage++}>Berikutnya</button></div></div>
		<h4 class="mt-4 font-semibold">Roling terakhir</h4><div class="mt-2 overflow-x-auto" use:paginasiDinamis={{ data: studentHistory.roling?.length || 0 }}><table class="w-full min-w-[560px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="p-2">Tanggal</th><th class="p-2">Dari</th><th class="p-2">Ke</th><th class="p-2">Kualitas</th></tr></thead><tbody>{#each rollingHistoryRows as item}<tr class="border-b border-line"><td class="p-2">{item.tanggal ? formatTanggalSingkat(item.tanggal) : '—'}</td><td class="p-2">{item.posisi_dari || '—'}</td><td class="p-2">{item.posisi_sampai || '—'}</td><td class="p-2">{item.kualitas || '—'}</td></tr>{:else}<tr><td colspan="4" class="p-4 text-muted">Belum ada roling.</td></tr>{/each}</tbody></table></div><div data-paginasi class="flex items-center justify-between border-t border-line px-3 py-2"><span>Menampilkan {studentHistory.roling?.length ? (rollingHistoryPage - 1) * BARIS_PER_HALAMAN + 1 : 0}–{Math.min(rollingHistoryPage * BARIS_PER_HALAMAN, studentHistory.roling?.length || 0)} dari {studentHistory.roling?.length || 0}</span><div class="flex items-center gap-2"><button type="button" disabled={rollingHistoryPage <= 1} onclick={() => rollingHistoryPage--}>Sebelumnya</button><span class="pagination-active" aria-current="page">Halaman {rollingHistoryPage}/{rollingHistoryPageCount}</span><button type="button" disabled={rollingHistoryPage >= rollingHistoryPageCount} onclick={() => rollingHistoryPage++}>Berikutnya</button></div></div>
	</section></div>
{/if}

{#if module === 'kelompok'}
	{#if transfers.some((item) => item.status === 'Aktif')}
		<div class="mb-4 rounded-lg bg-amber-50 p-3 text-sm">Kelompok yang sedang dialihkan:
			{#each transfers.filter((item) => item.status === 'Aktif') as item}<button type="button" class="ml-2 rounded border border-line px-2 py-1" onclick={async () => { if (confirm(`Akhiri alihan kelompok ${item.nomor}?`)) { await akhiri(item); } }}>Akhiri alihan {item.nomor}</button>{/each}
		</div>
	{/if}
	{#if groupDialog}
		<div role="dialog" aria-modal="true" aria-label={groupDialog.type === 'anggota' ? 'Detail kelompok' : 'Bubarkan kelompok'} tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4"><section class="dialog-panel max-h-[90dvh] w-full max-w-4xl overflow-auto rounded-xl border border-line bg-white p-5">
			<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => groupDialog = null}>×</button>
			<div class="flex items-center justify-between"><h3 class="font-semibold">{groupDialog.type === 'anggota' ? 'Detail kelompok' : 'Bubarkan kelompok'}</h3></div>
			{#if kelompokDialog}
				<div class="mt-4 rounded-xl border border-line bg-cream/60 p-4">
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div>
							<p class="text-base font-semibold text-ink">{kelompokDialog.nama || kelompokDialog.kode}</p>
							<p class="mt-1 text-xs text-muted">{kelompokDialog.jenis} · {kelompokDialog.program || '—'} · {kelompokDialog.wilayah || 'Tanpa wilayah'}</p>
						</div>
						<div class="flex flex-wrap items-center gap-1.5">
							<span class="rounded-full bg-white px-2.5 py-1 text-xs font-semibold" class:text-amber-700={String(kelompokDialog.tingkat_tampil || '').includes('&')}>Kelas {kelompokDialog.tingkat_tampil || '—'}</span>
							{#if String(kelompokDialog.tingkat_tampil || '').includes('&')}<span class="text-[11px] font-semibold text-amber-700">tidak seragam</span>{/if}
							<span class="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-muted">{anggotaKelompok.length} santri</span>
						</div>
					</div>
					<dl class="mt-3 grid gap-2 text-sm sm:grid-cols-2">
						<div><dt class="text-xs text-muted">Muhaffidh</dt><dd class="font-medium text-ink">{kelompokDialog.nama_muhaffidh || '—'}</dd></div>
						<div><dt class="text-xs text-muted">Mursyid</dt><dd class="font-medium text-ink">{kelompokDialog.nama_mursyid || '—'}</dd></div>
					</dl>
				</div>
				{#if groupDialog.type === 'anggota'}
					{#if anggotaKelompok.length}
						<div class="mt-4 overflow-x-auto rounded-xl border border-line">
							<table class="w-full min-w-[560px] text-left text-sm">
								<thead class="bg-cream text-xs uppercase tracking-wide text-muted"><tr><th class="px-3 py-2.5 font-semibold">NIS</th><th class="px-3 py-2.5 font-semibold">Nama</th><th class="px-3 py-2.5 font-semibold">Kelas</th><th class="px-3 py-2.5 font-semibold">Program</th><th class="px-3 py-2.5 font-semibold">Mursyid</th></tr></thead>
								<tbody class="divide-y divide-line">
									{#each anggotaKelompok as student}
										{@const beda = kelasTidakSesuai(student, kelompokDialog)}
										{@const bedaProgram = programTidakSesuai(student, kelompokDialog)}
										<tr class:bg-amber-50={beda || bedaProgram}>
											<td class="px-3 py-2.5 font-mono text-xs text-muted">{student.nis}</td>
											<td class="px-3 py-2.5 text-ink">{student.nama}</td>
											<td class="px-3 py-2.5" class:text-amber-700={beda}>{student.kelas || student.tingkat || '—'}{#if beda}<span class="ml-1 text-[11px] font-semibold">(beda kelas)</span>{/if}</td>
											<td class="px-3 py-2.5" class:text-amber-700={bedaProgram}>{student.program || '—'}{#if bedaProgram}<span class="ml-1 text-[11px] font-semibold">(beda program)</span>{/if}</td>
											<td class="px-3 py-2.5">{student.nama_mursyid || '—'}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
						{#if anggotaKelompok.some((student) => kelasTidakSesuai(student, kelompokDialog)) || anggotaKelompok.some((student) => programTidakSesuai(student, kelompokDialog))}
							<p class="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Baris kuning memiliki kelas atau program yang berbeda dari kelompok. Program santri wajib sama dengan program kelompok, kecuali kelompok Khatimin. Sesuaikan penempatan bila perlu.</p>
						{/if}
					{:else}
						<p class="mt-4 rounded-lg bg-sand p-4 text-sm text-muted">Belum ada santri aktif di kelompok ini.</p>
					{/if}
					<div class="mt-4 flex justify-end"><Button type="button" size="sm" variant="secondary" onclick={() => groupDialog = null}>Tutup</Button></div>
				{:else}
					<form onsubmit={aksiKelompok} class="mt-4 space-y-4">
						<label class="block text-sm font-medium">Alasan<input bind:value={groupDialog.alasan} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" placeholder="Contoh: kelompok digabung karena ..." /></label>
						{#if anggotaKelompok.length}
							<div class="overflow-x-auto rounded-xl border border-line">
								<table class="w-full min-w-[620px] text-left text-sm">
									<thead class="bg-cream text-xs uppercase tracking-wide text-muted"><tr><th class="px-3 py-2.5 font-semibold">Santri</th><th class="px-3 py-2.5 font-semibold">Kelas</th><th class="px-3 py-2.5 font-semibold">Kelompok tujuan</th></tr></thead>
									<tbody class="divide-y divide-line">
										{#each anggotaKelompok as student}
											<tr>
												<td class="px-3 py-2.5"><p class="font-medium text-ink">{student.nama}</p><p class="font-mono text-[11px] text-muted">{student.nis}</p></td>
												<td class="px-3 py-2.5" class:text-amber-700={kelasTidakSesuai(student, kelompokDialog)}>{student.kelas || student.tingkat || '—'}</td>
												<td class="px-3 py-2.5"><select bind:value={groupDialog.pindahan[student.nis]} class="w-full rounded-lg border border-line px-2.5 py-2 text-sm"><option value="">Belum ditempatkan</option>{#each rows.filter((group) => group.aktif && group.id !== groupDialog.id && programKelompokCocok(student.program, group)) as group}<option value={group.id}>{group.nama}{group.tingkat_tampil ? ` · kelas ${group.tingkat_tampil}` : ''}</option>{/each}</select></td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
							<div class="rounded-lg bg-sand p-3 text-sm">
								<p class="font-semibold text-ink">Ringkasan</p>
								<p class="mt-1 text-muted">{bubarPindah} dari {anggotaKelompok.length} santri akan dipindahkan. {anggotaKelompok.length - bubarPindah} santri menjadi belum ditempatkan.</p>
								{#if bubarPindah < anggotaKelompok.length}<p class="mt-1 text-amber-800">Santri tanpa kelompok tujuan akan kehilangan kelompok dan mursyid, lalu muncul sebagai “Belum dapat kelompok”.</p>{/if}
							</div>
						{:else}
							<p class="rounded-lg bg-sand p-3 text-sm text-muted">Kelompok ini tidak memiliki santri aktif. Kelompok akan langsung dinonaktifkan.</p>
						{/if}
						<div class="flex flex-wrap items-center justify-end gap-2"><Button type="button" size="sm" variant="secondary" onclick={() => groupDialog = null}>Batal</Button><Button type="submit" variant="danger">Bubarkan kelompok</Button></div>
					</form>
				{/if}
			{:else}
				<p class="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">Data kelompok tidak ditemukan. Tutup dialog lalu muat ulang halaman.</p>
				<div class="mt-4 flex justify-end"><Button type="button" size="sm" variant="secondary" onclick={() => groupDialog = null}>Tutup</Button></div>
			{/if}
		</section></div>
	{/if}
	<div class="mb-4 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
		{#each [['Total kelompok', rows.length], ['Aktif', rows.filter((row) => row.aktif).length], ["Tasmi'", rows.filter((row) => row.jenis === "Tasmi'").length], ['Khatimin', rows.filter((row) => row.jenis === 'Khotimin').length], ['Santri ditempatkan', students.filter((row) => row.kelompok_id).length], ['Belum berkelompok', students.filter((row) => !row.kelompok_id).length]] as [label, value]}
			<div class={`master-stat-card ${toneStatInfo(label)}`}><p class="master-stat-label">{label}</p><p class="master-stat-value" use:hitungAngka={value}>{value}</p></div>
		{/each}
	</div>{/if}

{#if module === 'alihkan'}
	<section class="mb-5 rounded-2xl border border-line bg-white p-5">
		<h3 class="font-semibold text-ink">Buat alihan kelompok</h3>
		<form class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" onsubmit={alihkan}>
			<label class="text-sm font-medium">Kelompok asal<select bind:value={delegationForm.kelompok_id} required class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5">{#each groups as group}<option value={group.id}>{group.nama || group.kode}</option>{/each}</select></label>
			<label class="text-sm font-medium">Kelompok tujuan<select bind:value={delegationForm.target_kelompok_id} required class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih kelompok</option>{#each groups as group}<option value={group.id}>{group.nama || group.kode}</option>{/each}</select></label>
			<label class="text-sm font-medium">Mulai<DateField bind:value={delegationForm.mulai} min={batasTanggal?.min} max={batasTanggal?.max} required /></label>
			<label class="text-sm font-medium">Selesai<DateField bind:value={delegationForm.selesai} min={delegationForm.mulai || batasTanggal?.min} max={batasTanggal?.max} required /></label>
			<label class="text-sm font-medium">Sesi<select bind:value={delegationForm.sesi} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="pagi,sore">Pagi dan sore</option><option value="pagi">Pagi</option><option value="sore">Sore</option></select></label>
			<label class="text-sm font-medium sm:col-span-2 xl:col-span-3">Alasan<input bind:value={delegationForm.alasan} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label>
			<Button type="submit" class="justify-self-start">Simpan alihan</Button>
		</form>
	</section>
{/if}

{#if module === 'pengaturan'}
	<div class="pengaturan-layout">
		{#if sesiConfig}
			<section class="pengaturan-card jadwal-card">
				<header class="pengaturan-head">
					<div class="pengaturan-judul">
						<span class="pengaturan-ikon" aria-hidden="true">◷</span>
						<div>
							<h3>Jadwal Sesi Tasmi'</h3>
							<p>Klik kotak untuk mengaktifkan sesi. Klik nama sesi untuk memilih seluruh hari.</p>
						</div>
					</div>
					<div class="pengaturan-head-aksi">
						{#if sesiBerubah}<span class="jadwal-dirty">Belum disimpan</span>{/if}
						<button type="button" class="pengaturan-teks" onclick={() => aturSemuaSesi(false)}>Kosongkan</button>
						<button type="button" class="pengaturan-teks" onclick={() => aturSemuaSesi(true)}>Aktifkan semua</button>
						<Button type="button" onclick={simpanSesiTasmi}>Simpan jadwal</Button>
					</div>
				</header>
				<div class="jadwal-wrap">
					<div class="jadwal-matriks" role="group" aria-label="Jadwal sesi tasmi' mingguan">
						<div class="jadwal-baris jadwal-kepala">
							<span>Sesi</span>
							{#each dayNames as dayName, hari}<span title={dayName}>{hariSingkat[hari]}</span>{/each}
						</div>
						{#each sesiPilihan as [id, label, ikon]}
							<div class="jadwal-baris">
								<button type="button" class="sesi-nama" class:semua={semuaHariAktif(id)} onclick={() => aturSesiSemua(id)} title={`Pilih atau kosongkan sesi ${label} untuk semua hari`}>
									<span class="sesi-ikon" aria-hidden="true">{ikon}</span>{label}
								</button>
								{#each dayNames as dayName, hari}
									{@const aktif = (sesiConfig.per_hari?.[hari] || []).includes(id)}
									<label class="sesi-kotak" title={`${dayName} · ${label}`}>
										<input type="checkbox" checked={aktif} aria-label={`${dayName} sesi ${label}`} onchange={(event) => ubahSesiHari(hari, id, event.currentTarget.checked)} />
										<span class="sesi-tanda" aria-hidden="true">✓</span>
									</label>
								{/each}
							</div>
						{/each}
					</div>
				</div>
				<footer class="jadwal-ringkas">
					<span><strong>{totalSesiAktif}</strong> sesi aktif per minggu</span>
					<span>{hariTerpakai} dari 7 hari terpakai</span>
				</footer>
			</section>
		{/if}

		<section class="pengaturan-card wilayah-card">
			<header class="pengaturan-head">
				<div class="pengaturan-judul">
					<span class="pengaturan-ikon" aria-hidden="true">⌖</span>
					<div><h3>Wilayah kelompok</h3><p>Pilihan wilayah yang dipakai saat membuat kelompok tasmi'.</p></div>
				</div>
				<div class="pengaturan-head-aksi">
					<span class="pengaturan-chip">{regions.length} wilayah</span>
				</div>
			</header>
			<div class="wilayah-isi">
				<div class="wilayah-daftar" aria-label="Daftar wilayah">
					{#each regions as region (region.nama)}
						{#if regionEdit === region.nama}
							<form class="wilayah-item wilayah-edit" onsubmit={simpanEditWilayah}>
								<input bind:value={regionEditNama} aria-label={`Nama baru untuk ${region.nama}`} maxlength="120" required />
								<button type="submit" class="wilayah-ikon" title="Simpan nama" aria-label="Simpan nama wilayah">✓</button>
								<button type="button" class="wilayah-ikon" title="Batal" aria-label="Batal ubah nama" onclick={batalEditWilayah}>×</button>
							</form>
						{:else}
							<div class="wilayah-item">
								<span class="wilayah-nama">{region.nama}</span>
								<span class="wilayah-jumlah">{region.jumlah} kelompok</span>
								{#if bolehKelolaWilayah}
									<div class="wilayah-aksi-grup">
										<button type="button" class="wilayah-ikon" title="Ubah nama" aria-label={`Ubah nama ${region.nama}`} onclick={() => mulaiEditWilayah(region.nama)}>
											<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
										</button>
										<button type="button" class="wilayah-ikon bahaya" disabled={region.jumlah > 0} title={region.jumlah > 0 ? `Tidak bisa dihapus: masih dipakai ${region.jumlah} kelompok` : 'Hapus wilayah'} aria-label={`Hapus ${region.nama}`} onclick={() => wilayah(true, region.nama)}>
											<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="m19 6-1 14H6L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /></svg>
										</button>
									</div>
								{/if}
							</div>
						{/if}
					{:else}
						<p class="wilayah-kosong">Belum ada wilayah. Tambahkan lewat panel di samping.</p>
					{/each}
				</div>
				{#if bolehKelolaWilayah}
					<form class="wilayah-tambah" onsubmit={(event) => { event.preventDefault(); void wilayah(); }}>
						<label for="wilayah-baru">Tambah wilayah</label>
						<input id="wilayah-baru" bind:value={regionName} placeholder="mis. Gedung A" maxlength="120" required />
						<Button type="submit" class="w-full">Tambah wilayah</Button>
						<p class="wilayah-catatan">Nama harus unik. Wilayah yang masih dipakai kelompok tidak dapat dihapus.</p>
					</form>
				{/if}
			</div>
		</section>

		{#if pengaturanLanjutanEnabled}
		<div class="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,.8fr)]">
			<form onsubmit={simpanPengaturan} class="rounded-2xl border border-line bg-white p-5">
				<h3 class="font-semibold text-ink">Konfigurasi sistem</h3>
				<label class="mt-4 block text-sm font-medium">Kunci pengaturan<select bind:value={selectedSetting} onchange={() => settingText = JSON.stringify(settings[selectedSetting], null, 2)} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5">{#each Object.keys(settings).filter((key) => key !== 'sesi_tasmi') as key}<option value={key}>{key}</option>{/each}</select></label>
				<textarea bind:value={settingText} rows="16" spellcheck="false" class="mt-4 w-full rounded-xl border border-line bg-sand/50 p-4 font-mono text-xs outline-none focus:border-leaf"></textarea>
				<Button type="submit" class="mt-3">Simpan JSON</Button>
			</form>
			<section class="rounded-2xl border border-line bg-white p-5"><h3 class="font-semibold text-ink">Penanda tangan mudir</h3><div class="mt-4 space-y-3">{#each people as person}<div class="flex items-center justify-between rounded-xl bg-cream p-3"><div><p class="text-sm font-medium">{person.nama}</p><p class="text-xs text-muted">{person.peran?.join(', ')}</p></div><span class="text-xs text-muted">{person.tanda_tangan ? 'Tanda tangan tersedia' : 'Belum tersedia'}</span></div>{:else}<p class="text-sm text-muted">Belum ada pemegang peran mudir.</p>{/each}</div></section>
		</div>
		{/if}
	</div>
{/if}

{#if module === 'akun'}
	<div class="grid items-start gap-5 xl:grid-cols-5">
		<form onsubmit={simpanProfil} class="akun-card xl:col-span-3">
			<div class="akun-identitas">
				<span class="foto-avatar" class:ada={Boolean(fotoAkunUrl)}>
					{#if fotoAkunUrl}<img src={fotoAkunUrl} alt="Foto profil {profile.nama || user.nama}" />{:else}{inisialAkun}{/if}
				</span>
				<div class="foto-aksi">
					<button type="button" class="foto-pilih" onclick={() => fotoInput?.click()} disabled={fotoBusy}>
						{fotoBusy ? 'Memproses…' : fotoAkunUrl ? 'Ganti foto' : 'Unggah foto'}
					</button>
					<input bind:this={fotoInput} type="file" accept="image/jpeg,image/png,image/webp" onchange={unggahFoto} hidden />
					{#if fotoAkunUrl}
						<Button type="button" variant="danger" size="sm" onclick={hapusFoto} disabled={fotoBusy}>Hapus foto</Button>
					{/if}
				</div>
				<small class="foto-petunjuk">JPG, PNG, atau WebP · otomatis diperkecil</small>
				<div class="akun-nama">{profile.nama || user.nama}</div>
				{#if peranAkun && peranAkun !== (profile.nama || user.nama)}<p class="akun-peran">{peranAkun}</p>{/if}
				<dl class="akun-data akun-data-tengah">
					<div><dt>ID / NIA</dt><dd>{profile.id || '—'}</dd></div>
					<div><dt>Status</dt><dd>{profile.status || '—'}{#if profile.sandiAwal} (sandi awal){/if}</dd></div>
				</dl>
			</div>

			<section class="akun-section">
				<h4 class="akun-subhead">Kontak</h4>
				<div class="akun-grid-2">
					<label class="text-sm font-medium">Email<input type="email" bind:value={profile.email} placeholder="nama@contoh.com" class="akun-input" /></label>
					<label class="text-sm font-medium">No. telepon<input bind:value={profile.telepon} placeholder="08xx…" class="akun-input" /></label>
				</div>
				<div class="akun-aksi"><Button type="submit">Simpan kontak</Button></div>
			</section>
		</form>

		<form onsubmit={gantiSandi} class="akun-card akun-sandi xl:col-span-2">
			<header class="akun-head">
				<div>
					<h3>Ganti sandi</h3>
					<p>Gunakan minimal 8 karakter yang tidak mudah ditebak.</p>
				</div>
			</header>
			<label class="akun-field">Sandi lama<input type="password" bind:value={passwordForm.current} required class="akun-input" /></label>
			<label class="akun-field">Sandi baru<input type="password" minlength="8" bind:value={passwordForm.next} required class="akun-input" /></label>
			<label class="akun-field">Ulangi sandi baru<input type="password" minlength="8" bind:value={passwordForm.repeat} required class="akun-input" /></label>
			<div class="akun-aksi"><Button type="submit" class="akun-tombol-penuh">Perbarui sandi</Button></div>
		</form>

		<section class="akun-card akun-notif xl:col-span-5">
			<div class="akun-notif-head">
				<div class="akun-head">
					<div>
						<h3>Notifikasi HP</h3>
						<p>Terima pengingat setoran dan informasi penting langsung di HP, termasuk saat Halaqah tidak sedang dibuka.</p>
					</div>
				</div>
				<div class="akun-notif-aksi">
					{#if !pushDidukung}
						<span class="akun-notif-status">Browser ini belum mendukung notifikasi HP.</span>
					{:else if pushAktif}
						<span class="akun-notif-status aktif">Aktif di perangkat ini</span>
						<Button type="button" variant="secondary" onclick={kirimTesPush} disabled={pushBusy}>Kirim tes</Button>
						<Button type="button" variant="secondary" onclick={nonaktifkanPush} disabled={pushBusy}>Nonaktifkan</Button>
					{:else}
						<Button type="button" onclick={aktifkanPush} disabled={pushBusy}>{pushBusy ? 'Mengaktifkan…' : 'Aktifkan notifikasi HP'}</Button>
					{/if}
				</div>
			</div>
			<p class="akun-notif-catatan">Di iPhone/iPad: tambahkan Halaqah ke Layar Utama terlebih dahulu, lalu buka dari ikon tersebut dan aktifkan notifikasi. Perangkat terdaftar untuk akun ini: {pushPerangkat}.</p>
		</section>
	</div>
{/if}

{#if formOpen && ['asatidz', 'staf', 'santri', 'kelompok'].includes(module)}
	<div role="dialog" aria-modal="true" aria-label={form.id || form._ada ? 'Ubah data' : 'Tambah data'} tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4"><form onsubmit={simpan} class="dialog-panel max-h-[90dvh] w-full max-w-4xl overflow-auto rounded-2xl border border-leaf/20 bg-white p-5 shadow-sm">
		<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => formOpen = false}>×</button>
		<div class="mb-4 flex items-center justify-between"><h3 class="font-semibold text-ink">{form.id || form._ada ? 'Ubah data' : 'Tambah data'} · {activeTitle}</h3></div>
		{#if module === 'asatidz' || module === 'staf'}
			<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><label class="text-sm font-medium">Nama<input bind:value={form.nama} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Email<input type="email" bind:value={form.email} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Telepon<input bind:value={form.telepon} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Status<select bind:value={form.status} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option>Aktif</option><option>Nonaktif</option></select></label></div>
			<fieldset class="mt-4"><legend class="text-sm font-medium">Peran</legend><div class="mt-2 flex flex-wrap gap-2">{#each roleOptions as role}<label class="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm"><input type="checkbox" checked={form.peran.includes(role.value)} onchange={(event) => toggleRole(role.value, event.currentTarget.checked)} class="accent-leaf" />{role.label}</label>{/each}</div></fieldset>
			{#if form.peran.some((role: string) => role.startsWith('mudir'))}<label class="mt-4 block text-sm">Tanda tangan<input type="file" accept="image/*" onchange={bacaTandaTangan} class="mt-1 block w-full text-sm" /></label>{#if form.tanda_tangan}<img src={form.tanda_tangan} alt="Tanda tangan" class="mt-2 max-h-12" />{/if}{/if}
		{:else if module === 'santri'}
			<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><label class="text-sm font-medium">NIS<input bind:value={form.nis} disabled={form._ada || form.sumber_data === 'api'} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5 disabled:bg-sand" /></label><label class="text-sm font-medium">Nama<input bind:value={form.nama} disabled={form.sumber_data === 'api'} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5 disabled:bg-sand" /></label><label class="text-sm font-medium">Kelas<input bind:value={form.kelas} disabled={form.sumber_data === 'api'} required placeholder="Contoh 3A atau 4 MA B" class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5 disabled:bg-sand" /><small class="mt-1 block text-xs font-normal text-muted">{keteranganKelas(form.kelas)}</small></label><label class="text-sm font-medium">Asal<input bind:value={form.asal} disabled={form.sumber_data === 'api'} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5 disabled:bg-sand" /></label><label class="text-sm font-medium">Program<select bind:value={form.program} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">— Belum diisi —</option><option>Biasa</option><option>Takhassus</option><option>MAK</option></select></label><label class="text-sm font-medium">Kategori<select bind:value={form.kategori} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">— Belum diisi —</option><option>Reguler</option><option>Akselerasi</option><option>Intensif</option></select></label><label class="text-sm font-medium">Status<select bind:value={form.status} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">— Belum diisi —</option><option>Aktif</option><option>Nonaktif</option><option>Lulus</option><option>Keluar</option></select></label><label class="text-sm font-medium">Kelompok<select bind:value={form.kelompok_id} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Belum ditempatkan</option>{#each opsiKelompok(form.program) as group}<option value={group.id}>{group.nama || group.kode}{group.program ? ` · ${group.program}` : ''}</option>{/each}</select><small class="mt-1 block text-xs font-normal text-muted">Hanya kelompok dengan program sama atau kelompok Khotimin.</small></label><label class="text-sm font-medium">Mursyid (timpaan)<select bind:value={form.mursyid_id} disabled={!user.peran.some((role: string) => ['admin', 'super_admin'].includes(role))} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Ikut mursyid kelompok</option>{#each people.filter((person) => person.peran?.includes('mursyid')) as person}<option value={person.id}>{person.nama}</option>{/each}</select></label></div>{#if form.sumber_data === 'api'}<p class="mt-3 rounded-lg bg-sand px-3 py-2 text-xs text-muted"><strong class="text-ink">Data Induk.</strong> NIS, Nama, Kelas, dan Asal dikunci dan tidak dapat diubah dari aplikasi. Ubah datanya di Buku Induk, lalu jalankan Sinkron Data Induk. Program, Kategori, Status, Kelompok, dan Mursyid tetap dapat diubah di sini.</p>{/if}<p class="mt-3 text-xs text-muted">Tahun ajaran otomatis mengikuti tahun aktif di Pengaturan › Periode & Kalender.</p>
		{:else}
<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><label class="text-sm font-medium">Nomor<input disabled value={form.nomor} class="mt-1.5 w-full rounded-xl border border-line bg-sand px-3 py-2.5" /></label><label class="text-sm font-medium">Jenis<select bind:value={form.jenis} onchange={() => { form.program = form.jenis === 'Khotimin' ? 'Khotimin' : 'Biasa'; if (form.jenis === 'Khotimin') form.tingkat = ''; }} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="Tasmi'">Tasmi'</option><option>Khotimin</option></select></label><label class="text-sm font-medium">Kelas / tingkat<input bind:value={form.tingkat} disabled={form.jenis === 'Khotimin'} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Program<select bind:value={form.program} disabled={form.jenis === 'Khotimin'} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option>Biasa</option><option>Takhassus</option><option>MAK</option><option>Khotimin</option></select></label><label class="text-sm font-medium">Muhaffidh<select bind:value={form.muhaffidh_id} required class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih muhaffidh</option>{#each people.filter((person) => person.status === 'Aktif' && person.peran?.includes('muhaffidh')) as person}<option value={person.id}>{person.nama}</option>{/each}</select></label><label class="text-sm font-medium">Mursyid<select bind:value={form.mursyid_id} required class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih mursyid</option>{#each people.filter((person) => person.status === 'Aktif' && person.peran?.includes('mursyid')) as person}<option value={person.id}>{person.nama}</option>{/each}</select></label><label class="text-sm font-medium">Wilayah<select bind:value={form.wilayah} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih wilayah</option>{#each regions as region}<option value={region.nama}>{region.nama}</option>{/each}</select></label><label class="text-sm font-medium">Status<select bind:value={form.aktif} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value={1}>Aktif</option><option value={0}>Nonaktif</option></select></label></div>
		{/if}
		<div class="mt-4 flex justify-end gap-2"><Button type="submit">Simpan</Button></div>
	</form></div>
{/if}

{#if hapusOpen && ['santri', 'kelompok'].includes(module)}
	<KonfirmasiHapus
		judul={`Hapus data ${activeTitle}`}
		entitas={module === 'santri' ? 'santri' : 'kelompok'}
		jumlahTampil={module === 'santri' ? santriTotal : visibleRows.length}
		labelTampil={module === 'kelompok' ? `Hapus dari daftar saja (${visibleRows.length})` : ''}
		labelSemua={module === 'santri' ? 'Semua santri tahun ajaran yang sedang dipakai, beserta setoran dan roling' : 'Semua kelompok tahun ini beserta setoran dan seluruh riwayatnya'}
		keteranganTampil={module === 'santri' ? 'Hanya menyembunyikan santri pada filter yang tampil dari daftar. Setoran harian, roling, dan penempatan tetap tersimpan.' : 'Hanya menghapus kelompok pada filter yang tampil dari daftar. Santri menjadi belum berkelompok; setoran, sesi, alihan, penempatan, dan riwayat lain tetap tersimpan.'}
		keteranganSemua={module === 'santri' ? 'Hanya santri pada tahun ajaran yang dipakai sekarang. Setoran dan roling mereka ikut dihapus permanen.' : 'Menghapus seluruh kelompok pada tahun ajaran yang dipakai sekarang beserta setoran, sesi, alihan, penutupan, dan riwayat terkait. Tidak dapat dikembalikan.'}
		softTampil={module === 'santri' || module === 'kelompok'}
		onclose={() => hapusOpen = false}
		onkonfirmasi={hapusData}
	/>
{/if}

{#if ['asatidz', 'staf', 'santri', 'kelompok'].includes(module)}
	{#if module !== 'kelompok' || groupView === 'kelompok'}
	<section class="master-data-table rounded-2xl border border-line bg-white">
		<div class="master-table-toolbar flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
			<div class="master-filter-bar flex flex-wrap items-center gap-2">
				{#if module === 'santri'}
					<select aria-label="Filter tampilan santri" bind:value={studentTab} onchange={ubahFilterSantri} class="master-filter-select">
						<option value="all">Semua santri ({santriRingkasan?.total ?? 0})</option>
						<option value="aktif">Aktif ({santriRingkasan?.aktif ?? 0})</option>
						<option value="belum">Belum dapat kelompok ({santriRingkasan?.belum ?? 0})</option>
						<option value="kosong">Belum dilengkapi ({santriRingkasan?.belum_lengkap ?? 0})</option>
						<option value="arsip">Arsip ({santriRingkasan?.arsip ?? 0})</option>
					</select>
					<select aria-label="Filter program" bind:value={programFilter} onchange={ubahFilterSantri} class="master-filter-select">
						<option value="">Semua program</option><option>Biasa</option><option>Takhassus</option><option>MAK</option>
					</select>
					<select aria-label="Filter sumber data" bind:value={sumberFilter} onchange={ubahFilterSantri} class="master-filter-select">
						<option value="">Semua sumber</option>
						<option value="api">Data Induk ({santriRingkasan?.sumber_api ?? 0})</option>
						<option value="manual">Manual ({santriRingkasan?.sumber_manual ?? 0})</option>
					</select>
				{:else if module === 'kelompok'}
					<select aria-label="Filter status kelompok" bind:value={groupStatusFilter} onchange={() => santriPage = 1} class="master-filter-select">
						<option value="all">Semua kelompok</option><option value="aktif">Aktif</option><option value="nonaktif">Nonaktif</option>
					</select>
				{:else if module === 'asatidz' || module === 'staf'}
					<select aria-label="Filter peran" bind:value={peopleTab} onchange={() => santriPage = 1} class="master-filter-select">
						{#each peopleTabs as [value, label]}<option value={value}>{label}</option>{/each}
					</select>
					<select aria-label="Filter status" bind:value={statusFilter} onchange={() => santriPage = 1} class="master-filter-select"><option value="">Semua status</option><option>Aktif</option><option>Nonaktif</option></select>
				{/if}
				<SearchField bind:value={search} ariaLabel={`Cari ${activeTitle.toLowerCase()}`} placeholder="Cari nama, kode, atau kelas…" oninput={() => module === 'santri' ? cariSantri() : (santriPage = 1)} />
			</div>
		</div>
		<div class="master-cards" aria-label={`Daftar ${activeTitle}`}>
			{#each tableRows as row}
				{#if module === 'santri'}
					<article class="master-card">
						<header class="master-card-head">
							<div class="master-card-title">
								<strong>{row.nama}</strong>
								<span>{row.nis} · {row.kelas || '—'} · {row.program || '—'}</span>
							</div>
							<StatusBadge value={row.status || 'Belum diisi'} tone={row.status ? undefined : 'neutral'} />
						</header>
						<dl class="master-card-grid">
							<div><dt>Kelompok</dt><dd class:text-amber-700={!row.kelompok_id}>{row.nomor_kelompok || 'Belum dapat kelompok'}</dd></div>
							<div><dt>Mursyid</dt><dd>{row.nama_mursyid || '—'}</dd></div>
							<div><dt>Hafalan</dt><dd>{Number(row.posisi_kini_k) ? formatPosisi(row.posisi_kini_k) : 'Belum ada setoran'}</dd></div>
							<div><dt>Rolling</dt><dd>{Number(row.roling_posisi) ? formatPosisi(row.roling_posisi) : '-'}</dd></div>
							<div><dt>Kategori</dt><dd>{row.kategori || '—'}</dd></div>
							<div><dt>Asal</dt><dd>{row.asal || '—'}</dd></div>
						</dl>
						<footer class="master-card-actions">
							<Button variant="secondary" size="sm" onclick={() => lihatRiwayat(row)}>Riwayat</Button>
							<Button variant="secondary" size="sm" onclick={() => { edit(row); form._ada = true; }}>Edit</Button>
						</footer>
					</article>
				{:else if module === 'kelompok'}
					<article class="master-card">
						<header class="master-card-head">
							<div class="master-card-title">
								<strong>{row.nama || row.kode}</strong>
								<span>{row.tingkat_tampil || '—'} · {row.program || '—'} · {row.wilayah || 'Tanpa wilayah'}</span>
							</div>
							<StatusBadge value={row.aktif ? 'Aktif' : 'Nonaktif'} />
						</header>
						<dl class="master-card-grid">
							<div><dt>Muhaffidh</dt><dd>{row.nama_muhaffidh || '—'}</dd></div>
							<div><dt>Mursyid</dt><dd>{row.nama_mursyid || '—'}</dd></div>
							<div><dt>Santri</dt><dd>{row.jumlah_santri ?? 0} santri</dd></div>
							<div><dt>Nomor</dt><dd>{row.nomor ?? '—'}</dd></div>
						</dl>
						<footer class="master-card-actions">
							<Button variant="secondary" size="sm" onclick={() => { errorMessage = ''; groupDialog = { type: 'anggota', id: row.id }; }}>Buka</Button>
							<Button variant="secondary" size="sm" onclick={() => { edit(row); }}>Edit</Button>
							{#if user.peran.includes('super_admin')}
								<Button variant="secondary" size="sm" style="color:#b4233b" onclick={() => { errorMessage = ''; groupDialog = { type: 'bubar', id: row.id, alasan: '', pindahan: {} }; }}>Bubarkan</Button>
							{/if}
						</footer>
					</article>
				{:else}
					<article class="master-card">
						<header class="master-card-head">
							<div class="master-card-title">
								<strong>{row.nama}</strong>
								<span>NIA {row.id}</span>
							</div>
							<StatusBadge value={row.status} />
						</header>
						<dl class="master-card-grid">
							<div><dt>Peran</dt><dd>{row.peran?.join(', ') || '—'}</dd></div>
							<div><dt>Kontak</dt><dd>{[row.email, row.telepon].filter(Boolean).join(' · ') || '—'}</dd></div>
							<div><dt>Login</dt><dd>NIA {row.id}</dd></div>
						</dl>
						<footer class="master-card-actions">
							<Button variant="secondary" size="sm" onclick={() => ubahStatus(row)}>{row.status === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan'}</Button>
							<Button variant="secondary" size="sm" onclick={() => resetSandi(row)}>Reset sandi</Button>
						</footer>
					</article>
				{/if}
			{:else}
				{#if loading}
					{#each Array.from({ length: 3 }) as _}
						<article class="master-card master-card-skeleton" aria-hidden="true">
							<div class="master-card-skeleton-head"><Skeleton w="58%" h={14} /><Skeleton w={60} h={18} r={999} /></div>
							<Skeleton w="44%" h={11} />
							<Skeleton w="100%" h={46} r={8} />
						</article>
					{/each}
				{:else}
					<p class="master-card-empty">Belum ada data untuk ditampilkan.</p>
				{/if}
			{/each}
		</div>
		<div class="master-table-scroll overflow-x-auto" use:paginasiDinamis={{ onSize: (n) => { if (module === 'santri') return; santriPageSize = n; if (santriPage > santriPageCount) santriPage = santriPageCount; }, data: module === 'santri' ? santriTotal : visibleRows.length }}><table class="w-full min-w-[1000px] text-center text-sm" class:master-table-santri={module === 'santri'}><thead class="bg-cream text-xs uppercase tracking-wide text-muted"><tr>{#each columns() as column}<th class="px-4 py-3 text-center font-semibold">{column[1]}</th>{/each}<th class="px-4 py-3 text-center font-semibold">Aksi</th></tr></thead><tbody class="divide-y divide-line">{#each tableRows as row}<tr class="hover:bg-cream/70">{#each columns() as column}<td class="max-w-64 px-4 py-3 text-center text-ink" class:text-amber-700={module === 'santri' && column[0] === 'nomor_kelompok' && !row.kelompok_id}>{#if column[0] === 'status' || column[0] === 'aktif'}<StatusBadge value={column[0] === 'aktif' ? (row.aktif ? 'Aktif' : 'Nonaktif') : (row.status || 'Belum diisi')} tone={column[0] === 'aktif' || row.status ? undefined : 'neutral'} />{:else if module === 'santri' && column[0] === 'nis'}<span class="font-mono text-xs">{row.nis}</span>{:else if module === 'kelompok' && column[0] === 'tingkat_tampil'}<div class="w-full text-center"><div class="text-xs font-semibold" class:text-amber-700={String(row.tingkat_tampil || '').includes('&')}>{row.tingkat_tampil || '—'}</div>{#if String(row.tingkat_tampil || '').includes('&')}<div class="text-[10px] font-semibold text-amber-700">tidak seragam</div>{/if}</div>{:else if module === 'santri' && column[0] === 'kelas_program'}<div class="text-xs"><span class="font-semibold">{row.kelas || '—'}</span><span class="block text-[10px] text-muted">{row.program || '—'} · {row.kategori || '—'}</span></div>{:else if module === 'santri' && column[0] === 'posisi_kini_k'}{#if Number(row.posisi_kini_k)}<span class="font-medium">{formatPosisi(row.posisi_kini_k)}</span>{:else}<span class="text-muted">Belum ada setoran</span>{/if}{:else if module === 'santri' && column[0] === 'roling_posisi'}{#if Number(row.roling_posisi)}<span class="font-medium">{formatPosisi(row.roling_posisi)}</span>{:else}<span class="text-muted">-</span>{/if}{:else}{cell(row, column[0])}{/if}</td>{/each}<td class="px-4 py-3 text-center"><div class="flex flex-wrap justify-center gap-2">{#if module === 'santri'}<Button variant="secondary" size="sm" onclick={() => lihatRiwayat(row)}>Riwayat</Button>{/if}{#if module === 'kelompok'}<Button variant="secondary" size="sm" onclick={() => { errorMessage = ''; groupDialog = { type: 'anggota', id: row.id }; }}>Buka</Button>{/if}<Button variant="secondary" size="sm" onclick={() => { edit(row); if (module === 'santri') form._ada = true; }}>Edit</Button>{#if module === 'kelompok' && user.peran.includes('super_admin')}<Button variant="secondary" size="sm" style="color:#b4233b" onclick={() => { errorMessage = ''; groupDialog = { type: 'bubar', id: row.id, alasan: '', pindahan: {} }; }}>Bubarkan</Button>{/if}{#if module === 'asatidz' || module === 'staf'}<Button variant="secondary" size="sm" onclick={() => ubahStatus(row)}>{row.status === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan'}</Button><Button variant="secondary" size="sm" onclick={() => resetSandi(row)}>Reset sandi</Button>{/if}</div></td></tr>{:else}<tr><td colspan={columns().length + 1} class="p-4">{#if loading}<SkeletonTabel baris={6} kolom={columns().length + 1} />{:else}<p class="px-4 py-8 text-center text-sm text-muted">Belum ada data untuk ditampilkan.</p>{/if}</td></tr>{/each}</tbody></table></div>
		<div data-paginasi class="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm"><span class="text-muted">Menampilkan {infoHalaman.dari} - {infoHalaman.sampai} dari {infoHalaman.total} data</span><div class="flex items-center gap-2"><button type="button" disabled={santriPage <= 1} onclick={() => module === 'santri' ? gantiHalamanSantri(santriPage - 1) : santriPage--} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Sebelumnya</button><span class="pagination-active" aria-current="page">Halaman {santriPage} / {santriPageCount}</span><button type="button" disabled={santriPage >= santriPageCount} onclick={() => module === 'santri' ? gantiHalamanSantri(santriPage + 1) : santriPage++} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Berikutnya</button></div></div>
	</section>
	{/if}

{/if}

<style>
	/* Halaman Akun Saya. */
	.akun-card {
		min-width: 0;
		padding: var(--ds-space-5, 20px);
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-card, 0);
		background: var(--color-paper);
	}
	.akun-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
	.akun-head > div { min-width: 0; }
	.akun-head h3 { margin: 0; color: var(--color-ink); font-size: var(--ds-font-h3, 16px); font-weight: 600; line-height: var(--ds-line-height-tight, 1.25); }
	.akun-head p { margin: 4px 0 0; color: var(--color-muted); font-size: var(--ds-font-body, 13px); line-height: var(--ds-line-height-body, 1.5); }
	.akun-section { margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--color-line); }
	.akun-subhead {
		margin: 0 0 12px;
		color: var(--color-muted);
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.05em;
		text-transform: uppercase;
	}
	.akun-data { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 12px 16px; margin: 0; }
	.akun-data div { min-width: 0; }
	.akun-data dt { color: var(--color-muted); font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
	.akun-data dd { margin: 3px 0 0; color: var(--color-ink); font-size: var(--ds-font-body, 13px); font-weight: 500; line-height: 1.4; overflow-wrap: anywhere; }
	.akun-identitas { display: flex; flex-direction: column; align-items: center; margin-top: 6px; text-align: center; }
	.akun-nama {
		margin: 14px 0 0;
		color: var(--color-ink);
		font-size: var(--ds-font-h1, 22px);
		font-weight: 600;
		line-height: var(--ds-line-height-tight, 1.25);
		overflow-wrap: anywhere;
	}
	.akun-peran { margin: 3px 0 0; color: var(--color-muted); font-size: var(--ds-font-body, 13px); font-weight: 600; }
	.akun-data-tengah { display: block; margin-top: 12px; }
	.akun-data-tengah div { line-height: 1.75; }
	.akun-data-tengah dt {
		display: inline;
		font-size: var(--ds-font-body, 13px);
		font-weight: 600;
		letter-spacing: 0;
		text-transform: none;
	}
	.akun-data-tengah dt::after { content: ' : '; }
	.akun-data-tengah dd { display: inline; margin: 0; color: var(--color-ink); font-size: var(--ds-font-body, 13px); font-weight: 600; }
	.akun-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
	.akun-grid-2 label,
	.akun-field { display: block; min-width: 0; color: var(--color-ink); font-size: var(--ds-font-label, 12px); font-weight: 600; }
	.akun-field + .akun-field { margin-top: 14px; }
	.akun-head + .akun-field { margin-top: 18px; }
	.akun-input {
		display: block;
		width: 100%;
		min-height: var(--ds-control-height, 40px);
		margin-top: 6px;
		padding: 0 var(--ds-control-padding-x, 12px);
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-control, 0);
		background: var(--color-paper);
		color: var(--color-ink);
		font-size: var(--ds-font-body, 13px);
		font-weight: 400;
	}
	.akun-input:focus { outline: none; border-color: var(--color-leaf); box-shadow: var(--ds-focus-ring); }
	.akun-aksi { display: flex; justify-content: flex-end; margin-top: 14px; }
	.akun-aksi :global(button) { min-height: var(--ds-button-height-md, 40px); }
	.akun-tombol-penuh { width: 100%; justify-content: center; }
	.akun-notif-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; }
	.akun-notif-aksi { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; }
	.akun-notif-status { display: inline-flex; align-items: center; padding: 4px 10px; border: 1px solid var(--color-line); border-radius: 999px; background: var(--color-cream); color: var(--color-muted); font-size: 11px; font-weight: 600; }
	.akun-notif-status.aktif { border-color: #176a3c; background: #e8f7ed; color: #176a3c; }
	.akun-notif-catatan { margin: 10px 0 0; color: var(--color-muted); font-size: 11.5px; line-height: 1.5; }
	@media (max-width: 640px) {
		.akun-notif-aksi { width: 100%; justify-content: flex-start; }
		.akun-notif-aksi :global(button) { flex: 1 1 auto; }
	}

	/* Halaman Pengaturan. */
	.pengaturan-layout { display: flex; flex-direction: column; gap: var(--ds-section-gap, 16px); min-height: 0; }
	.pengaturan-card {
		min-width: 0;
		overflow: hidden;
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-card, 0);
		background: var(--color-paper);
	}
	.pengaturan-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 14px;
		padding: 12px 16px;
		border-bottom: 1px solid var(--color-line);
	}
	.pengaturan-judul { display: flex; align-items: center; gap: 12px; min-width: 0; }
	.pengaturan-judul > div { min-width: 0; }
	.pengaturan-ikon {
		display: grid;
		place-items: center;
		width: 38px;
		height: 38px;
		flex-shrink: 0;
		border-radius: var(--ds-radius-control, 0);
		background: #e5f5e9;
		color: var(--color-leaf);
		font-size: 18px;
	}
	.pengaturan-judul h3 { margin: 0; color: var(--color-ink); font-size: var(--ds-font-h3, 16px); font-weight: 600; line-height: 1.25; }
	.pengaturan-judul p { margin: 2px 0 0; color: var(--color-muted); font-size: 12px; line-height: 1.4; }
	.pengaturan-head-aksi { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin-left: auto; }
	.pengaturan-teks {
		height: auto !important;
		min-height: 0 !important;
		padding: 4px 2px !important;
		border: 0 !important;
		background: transparent !important;
		color: var(--color-muted) !important;
		font-size: 12px !important;
		font-weight: 600;
	}
	.pengaturan-teks:hover { color: var(--color-leaf) !important; text-decoration: underline; }
	.pengaturan-chip {
		display: inline-flex;
		align-items: center;
		padding: 3px 10px;
		border-radius: var(--ds-radius-badge, 999px);
		background: var(--color-cream);
		color: var(--color-muted);
		font-size: 11px;
		font-weight: 600;
	}
	.jadwal-dirty {
		padding: 3px 10px;
		border-radius: var(--ds-radius-badge, 999px);
		background: #fff4d6;
		color: #8a6100;
		font-size: 11px;
		font-weight: 600;
	}

	.jadwal-card { flex: 0 0 auto; }
	.jadwal-wrap { padding: 8px 16px 10px; overflow-x: auto; }
	.jadwal-matriks {
		display: grid;
		grid-template-columns: 112px repeat(7, minmax(40px, 1fr));
		gap: 4px;
		min-width: 540px;
		align-items: center;
	}
	.jadwal-baris { display: contents; }
	.jadwal-kepala > span {
		padding: 2px 0 2px;
		color: var(--color-muted);
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		text-align: center;
	}
	.jadwal-kepala > span:first-child { padding-left: 4px; text-align: left; }
	.sesi-nama {
		display: inline-flex !important;
		align-items: center;
		gap: 8px;
		justify-content: flex-start;
		height: 34px !important;
		min-height: 34px !important;
		padding: 0 8px !important;
		border: 1px solid transparent !important;
		border-radius: var(--ds-radius-control, 0) !important;
		background: transparent !important;
		color: var(--color-ink) !important;
		font-size: 12px !important;
		font-weight: 600;
		text-align: left;
		cursor: pointer;
	}
	.sesi-nama:hover { border-color: var(--color-line) !important; background: var(--color-cream) !important; }
	.sesi-nama.semua { color: var(--color-leaf) !important; }
	.sesi-ikon {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: var(--color-cream);
		color: var(--color-muted);
		font-size: 11px;
	}
	.sesi-nama.semua .sesi-ikon { background: #e5f5e9; color: var(--color-leaf); }
	.sesi-kotak {
		position: relative;
		display: grid;
		place-items: center;
		width: 100%;
		height: 34px;
		border: 1px solid var(--color-line);
		border-radius: 4px;
		background: var(--color-paper);
		cursor: pointer;
		transition: background 0.12s ease, border-color 0.12s ease;
	}
	.sesi-kotak:hover { border-color: var(--color-leaf); background: #f2fbf5; }
	.sesi-kotak input {
		position: absolute;
		inset: 0;
		width: 100% !important;
		height: 100% !important;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.sesi-kotak .sesi-tanda { color: transparent; font-size: 15px; font-weight: 700; line-height: 1; }
	.sesi-kotak:has(input:checked) { border-color: var(--color-leaf); background: var(--color-leaf); }
	.sesi-kotak:has(input:checked):hover { background: #008a2e; }
	.sesi-kotak:has(input:checked) .sesi-tanda { color: #ffffff; }
	.sesi-kotak:focus-within { box-shadow: var(--ds-focus-ring); }
	.jadwal-ringkas {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 4px 16px;
		padding: 7px 16px;
		border-top: 1px solid var(--color-line);
		background: var(--color-cream);
		color: var(--color-muted);
		font-size: 11.5px;
	}
	.jadwal-ringkas strong { color: var(--color-ink); font-size: 13px; }

	.wilayah-card { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
	.wilayah-isi {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 290px;
		gap: 14px;
		flex: 1 1 auto;
		min-height: 0;
		padding: 14px 16px;
	}
	.wilayah-daftar { min-height: 0; overflow: auto; border: 1px solid var(--color-line); }
	.wilayah-item {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 44px;
		padding: 6px 10px 6px 12px;
		border-bottom: 1px solid var(--color-line);
		background: var(--color-paper);
	}
	.wilayah-item:last-child { border-bottom: 0; }
	.wilayah-daftar > .wilayah-item:hover { background: var(--color-cream); }
	.wilayah-nama { flex: 1 1 auto; min-width: 0; color: var(--color-ink); font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }
	.wilayah-jumlah {
		flex-shrink: 0;
		padding: 2px 9px;
		border-radius: var(--ds-radius-badge, 999px);
		background: var(--color-cream);
		color: var(--color-muted);
		font-size: 11px;
		font-weight: 600;
	}
	.wilayah-aksi-grup { display: flex; gap: 4px; flex-shrink: 0; }
	.wilayah-ikon {
		display: inline-grid !important;
		place-items: center;
		width: 30px !important;
		min-width: 30px !important;
		height: 30px !important;
		min-height: 30px !important;
		padding: 0 !important;
		border: 1px solid var(--color-line) !important;
		border-radius: var(--ds-radius-control, 0) !important;
		background: var(--color-paper) !important;
		color: var(--color-muted) !important;
		font-size: 13px !important;
		font-weight: 700;
		cursor: pointer;
	}
	.wilayah-ikon:hover:not(:disabled) { border-color: var(--color-leaf) !important; background: #f2fbf5 !important; color: var(--color-leaf) !important; }
	.wilayah-ikon.bahaya:hover:not(:disabled) { border-color: #d98a8a !important; background: #fff6f6 !important; color: #b4233b !important; }
	.wilayah-ikon:disabled { opacity: 0.4; cursor: not-allowed; }
	.wilayah-edit { background: var(--color-cream); }
	.wilayah-edit input {
		flex: 1 1 auto;
		min-width: 0;
		min-height: 32px;
		padding: 0 10px;
		border: 1px solid var(--color-leaf);
		border-radius: 0;
		background: var(--color-paper);
		color: var(--color-ink);
		font-size: 13px;
	}
	.wilayah-edit input:focus { outline: none; box-shadow: var(--ds-focus-ring); }
	.wilayah-tambah {
		display: flex;
		flex-direction: column;
		gap: 8px;
		align-self: start;
		padding: 12px;
		border: 1px solid var(--color-line);
		background: var(--color-cream);
	}
	.wilayah-tambah input {
		min-height: 36px;
		padding: 0 10px;
		border: 1px solid var(--color-line);
		border-radius: 0;
		background: var(--color-paper);
		color: var(--color-ink);
		font-size: 13px;
	}
	.wilayah-tambah input:focus { outline: none; border-color: var(--color-leaf); box-shadow: var(--ds-focus-ring); }
	.wilayah-catatan { margin: 0; color: var(--color-muted); font-size: 11px; line-height: 1.45; }
	.wilayah-kosong { margin: 0; padding: 26px 12px; color: var(--color-muted); font-size: 13px; text-align: center; }
	@media (max-width: 900px) {
		.wilayah-isi { grid-template-columns: 1fr; }
		.wilayah-daftar { max-height: 300px; }
	}
	@media (max-width: 640px) {
		.jadwal-wrap { padding: 8px 10px; }
		.jadwal-matriks { min-width: 0; grid-template-columns: 72px repeat(7, minmax(30px, 1fr)); gap: 3px; }
		.jadwal-kepala > span { font-size: 9.5px; letter-spacing: 0.02em; }
		.sesi-nama { gap: 5px; padding: 0 4px !important; font-size: 11px !important; }
		.sesi-ikon { width: 18px; height: 18px; font-size: 9px; }
		.sesi-kotak { height: 30px; }
		.sesi-kotak .sesi-tanda { font-size: 13px; }
		.jadwal-ringkas { padding: 6px 10px; }
		.pengaturan-head { padding: 12px; }
		.wilayah-isi { padding: 12px; }
	}

	/* Foto profil opsional di halaman Akun Saya. */
	.foto-avatar {
		display: grid;
		place-items: center;
		width: 120px;
		height: 120px;
		flex-shrink: 0;
		overflow: hidden;
		border: 2px solid var(--color-line);
		border-radius: 50%;
		background: var(--color-cream);
		color: var(--color-leaf);
		font-size: 38px;
		font-weight: 600;
	}
	.foto-avatar.ada { border-color: var(--color-leaf); }
	.foto-avatar img { display: block; width: 100%; height: 100%; object-fit: cover; border-radius: 50%; }
	.foto-aksi { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; margin-top: 12px; }
	.foto-pilih {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: var(--ds-control-height-sm, 34px);
		padding: 0 12px;
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-control, 0);
		background: var(--color-paper);
		color: var(--color-ink);
		font-size: 12px;
		font-weight: 600;
		cursor: pointer;
	}
	.foto-pilih { border-color: var(--color-leaf); color: var(--color-leaf); }
	.foto-pilih:hover:not(:disabled) { background: #f2fbf5; }
	.foto-pilih:disabled { opacity: 0.6; cursor: progress; }
	.foto-petunjuk { display: block; margin-top: 6px; color: var(--color-muted); font-size: 11px; }
	.foto-galat { display: block; margin-top: 6px; color: #b4233b; font-size: 12px; }
	@media (max-width: 640px) {
		.foto-avatar { width: 96px; height: 96px; font-size: 30px; }
		.akun-grid-2 { grid-template-columns: 1fr; }
	}

	/* Tampilan kartu Data Master untuk tablet dan HP. Tabel tetap dipakai di desktop. */
	.master-cards { display: none; }
	.master-card {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
		padding: 14px;
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-card, 0);
		background: var(--color-paper);
	}
	.master-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
	.master-card-title { min-width: 0; }
	.master-card-title strong { display: block; color: var(--color-ink); font-size: 14px; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
	.master-card-title span { display: block; margin-top: 2px; color: var(--color-muted); font-size: 11.5px; line-height: 1.4; overflow-wrap: anywhere; }
	.sumber-badge {
		display: inline-flex;
		align-items: center;
		width: fit-content;
		margin-top: 4px;
		padding: 2px 8px;
		border: 1px solid var(--color-line);
		border-radius: 999px;
		background: var(--color-cream);
		color: var(--color-muted);
		font-size: 10px;
		font-weight: 700;
		letter-spacing: .02em;
		line-height: 1.45;
		white-space: nowrap;
	}
	.master-card-title .sumber-badge { display: inline-flex; margin-top: 5px; }
	.sumber-badge.api {
		border-color: color-mix(in srgb, var(--color-leaf) 38%, var(--color-line));
		background: color-mix(in srgb, var(--color-leaf) 10%, var(--color-paper));
		color: var(--color-leaf);
	}
	.santri-sumber-info {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 16px;
		padding: 12px 14px;
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-card, 0);
		background: var(--color-paper);
		color: var(--color-muted);
		font-size: 12px;
	}
	.santri-sumber-utama { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
	.santri-sumber-utama .sumber-badge { margin-top: 0; }
	.santri-sumber-utama strong { color: var(--color-ink); font-weight: 600; }
	.santri-sumber-pemisah { color: var(--color-line); }
	.santri-sumber-waktu { margin: 0; }
	.santri-sumber-catatan { flex-basis: 100%; margin: 0; color: var(--color-muted); font-size: 11.5px; line-height: 1.45; }
	.master-card-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 12px; margin: 0; }
	.master-card-grid div { min-width: 0; }
	.master-card-grid dt { color: var(--color-muted); font-size: 9.5px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; }
	.master-card-grid dd { margin: 2px 0 0; color: var(--color-ink); font-size: 12.5px; line-height: 1.35; overflow-wrap: anywhere; }
	.master-card-actions { display: flex; flex-wrap: wrap; gap: 8px; padding-top: 2px; }
	.master-card-actions :global(button) { min-height: 38px; }
	.master-card-empty { grid-column: 1 / -1; padding: 28px 12px; color: var(--color-muted); text-align: center; font-size: 13px; }
	.master-table-santri th:nth-child(2),
	.master-table-santri td:nth-child(2) { text-align: left; }
	@media (max-width: 1023px) {
		.master-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; padding: 0 0 4px; }
	}
	.master-page-actions { margin-left: auto; align-items: center; }
	.master-page-actions :global(button),
	.master-page-actions :global(.ui-button) { height: var(--ds-button-height-md, 40px); }
	@media (max-width: 767px) {
		.master-cards { grid-template-columns: 1fr; }
		.master-page-actions { width: 100%; margin-left: 0; }
		.master-page-actions :global(button),
		.master-page-actions :global(.ui-button) { flex: 1 1 calc(50% - 4px); min-height: 42px; justify-content: center; }
	}
</style>

{#if module === 'alihkan'}
	<section class="overflow-hidden rounded-2xl border border-line bg-white"><div class="overflow-x-auto"><table class="w-full min-w-[720px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">Kelompok</th><th class="px-4 py-3">Penerima</th><th class="px-4 py-3">Periode</th><th class="px-4 py-3">Sesi</th><th class="px-4 py-3">Status</th><th class="px-4 py-3"></th></tr></thead><tbody class="divide-y divide-line">{#each rows as row}<tr><td class="px-4 py-3">{row.nama || row.nomor || row.kelompok_id}</td><td class="px-4 py-3">{row.nama_penerima}</td><td class="px-4 py-3">{row.mulai ? formatTanggalSingkat(row.mulai) : '—'} – {row.selesai ? formatTanggalSingkat(row.selesai) : '—'}</td><td class="px-4 py-3">{row.sesi}</td><td class="px-4 py-3"><StatusBadge value={row.status} /></td><td class="px-4 py-3">{#if row.status === 'Aktif'}<button onclick={() => akhiri(row)} class="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold">Akhiri</button>{/if}</td></tr>{:else}<tr><td colspan="6" class="p-8 text-center text-muted">Belum ada alihan kelompok.</td></tr>{/each}</tbody></table></div></section>
{/if}
