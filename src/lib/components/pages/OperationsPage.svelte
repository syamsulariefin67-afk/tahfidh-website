<script lang="ts">
	import { onMount } from 'svelte';
	import { api, unduhCsv } from '#lib/api.js';
	import { batasTahunAktif } from '#lib/tahun-ajaran.js';
	import { BARIS_PER_HALAMAN, paginasiDinamis } from '#lib/actions/paginasi.js';
	import Button from '../ui/Button.svelte';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import DateField from '../ui/DateField.svelte';
	import SearchField from '../ui/SearchField.svelte';
	import { formatBulan, formatTanggalSingkat, hariIni, hariIniJakarta, pekanBmtk, daftarPekanBmtk, tambahHari } from '#lib/tanggal.js';
	let { module, user } = $props();
	const today = hariIni();
	const BARIS_REKAP = 6;
	function tanggalKey(value: Date) {
		return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
	}
	const pekanAwal = pekanBmtk(hariIniJakarta());
	let rows = $state<any[]>([]);
	let students = $state<any[]>([]);
	let groups = $state<any[]>([]);
	let periods = $state<any[]>([]);
	let criteria = $state<any>({ responsivitas: [], afektif: [] });
	let rekap = $state<any>(null);
	let rekapMode = $state('mingguan');
	let tabRekap = $state('kurang');
	let pekanList = $state<any[]>([]);
	let rekapToken = 0;
	let rekapDetailBusy = $state(false);
	let exportOpen = $state(false);
	let exportEl = $state<HTMLDetailsElement | null>(null);
	let freeMid = $state('');
	let bulanBebas = $state(today.slice(0, 7));
	let rekapPage = $state(1);
	let rekapSearch = $state('');
	/** Rekap BMTK sengaja dibatasi 6 baris agar bagian filter/ringkasan tetap lega. */
	const rekapPageSize = BARIS_REKAP;
	let dari = $state(pekanAwal.dari);
	let sampai = $state(pekanAwal.sampai);
	let date = $state(today);
	let month = $state(today.slice(0, 7));
	let groupId = $state('');
	let rolingGroup = $state('');
	let rolingSearch = $state('');
	let periodId = $state('');
	let batasTanggal = $state<{ min: string; max: string } | null>(null);
	let loading = $state(true);
	let errorMessage = $state('');
	let notice = $state('');
	let form = $state<any>({ tanggal: today, hasil: 'Lulus', posisi_dari: '', posisi_sampai: '', kelancaran: 'Baik', fashohah: 'Baik', tajwid: 'Baik', catatan: '' });
	let correction = $state<any>({ nis: '', posisi_baru: '', alasan: '' });
	let correctionSearch = $state('');
	let targetSearch = $state('');
	const canEditTarget = $derived(user.peran.some((role: string) => ['admin', 'sekretaris', 'super_admin'].includes(role)));
	let selectedStudent = $state('');
	let historyStudent = $state<any>(null);
	let historyRows = $state<any[]>([]);
	let rolingFormOpen = $state(false);
	let koreksiPage = $state(1);
	let koreksiPageSize = $state(BARIS_PER_HALAMAN);
	const koreksiFiltered = $derived(rows.filter((row) => JSON.stringify(row).toLowerCase().includes(correctionSearch.trim().toLowerCase())));
	const koreksiPageRows = $derived(koreksiFiltered.slice((koreksiPage - 1) * koreksiPageSize, koreksiPage * koreksiPageSize));
	const koreksiPageCount = $derived(Math.max(1, Math.ceil(koreksiFiltered.length / koreksiPageSize)));
	const titles: Record<string, string> = { setoran: 'Setoran Harian', roling: 'Roling', rekap: 'Rekap BMTK', target: 'Target Santri', rubrik: 'Rubrik Mid', koreksi: 'Koreksi Posisi' };
	const attendance = ['H', 'A', 'I', 'S'];
	const gradeOptions = [
		{ value: 'Baik Sekali', label: 'Baik Sekali (9.9)' },
		{ value: 'Baik', label: 'Baik (8)' },
		{ value: 'Cukup', label: 'Cukup (6)' },
		{ value: 'Kurang', label: 'Kurang (4)' },
		{ value: 'Kurang Sekali', label: 'Kurang Sekali (2)' }
	];
	const rolingRecordsThisMonth = $derived(rows.filter((row) => row.hasil !== 'Awal'));
	const studentsForRolling = $derived(students.filter((student) => {
		const query = rolingSearch.trim().toLowerCase();
		if (query) return [student.nis, student.nama, student.nama_muhaffidh].some((value) => String(value || '').toLowerCase().includes(query));
		return !rolingGroup || String(student.kelompok_id) === String(rolingGroup);
	}).sort((a, b) => Number(rolingRecordsThisMonth.some((row) => row.nis === a.nis)) - Number(rolingRecordsThisMonth.some((row) => row.nis === b.nis)) || String(a.nama).localeCompare(String(b.nama))));
	const rolingStudentsInGroup = $derived(students.filter((student) => !rolingGroup || String(student.kelompok_id) === String(rolingGroup)));
	const rolingStudentIdsInGroup = $derived(new Set(rolingRecordsThisMonth.filter((row) => rolingStudentsInGroup.some((student) => student.nis === row.nis)).map((row) => row.nis)));

	onMount(() => { void muat(); });

	async function muat() {
		loading = true; errorMessage = '';
		try {
			void batasTahunAktif().then((batas) => { batasTanggal = batas; });
			if (module === 'setoran') {
				groups = await api('/master/kelompok');
				if (!groupId && groups.length) groupId = groups[0].id;
				const result = await api(`/operasional/setoran?tanggal=${date}${groupId ? `&kelompok=${groupId}` : ''}`);
				rows = result.santri || [];
			} else if (module === 'roling') {
				[students, groups] = await Promise.all([api('/santri?status=Aktif'), api('/master/kelompok')]);
				const year = Number(month.slice(0, 4));
				const monthNumber = Number(month.slice(5, 7));
				const dariBulan = `${month}-01`;
				const sampaiBulan = `${month}-${String(new Date(year, monthNumber, 0).getDate()).padStart(2, '0')}`;
				rows = await api(`/operasional/roling?dari=${dariBulan}&sampai=${sampaiBulan}`);
			} else if (module === 'target') {
				periods = (await api('/periode')).filter((period: any) => period.jenis === 'mid');
				if (!periodId) periodId = periods[0]?.id || '';
				rows = periodId ? await api(`/operasional/target?periode_id=${periodId}`) : [];
			} else if (module === 'rubrik') {
				[periods, students, criteria] = await Promise.all([api('/periode'), api('/santri?status=Aktif'), api('/master/pengaturan/rubrik')]);
				if (!periodId) periodId = periods[0]?.id || '';
				rows = periodId ? await api(`/operasional/penilaian?periode_id=${periodId}`) : [];
			} else if (module === 'rekap') {
				const [semuaPeriode, berjalan] = await Promise.all([
					api('/periode'),
					api('/periode/berjalan').catch(() => null)
				]);
				periods = semuaPeriode || [];
				const pekanSekarang = pekanBmtk(hariIniJakarta());
				const mulai = berjalan?.tahun?.mulai || tambahHari(pekanSekarang.dari, -25 * 7);
				const daftar = daftarPekanBmtk(mulai, hariIniJakarta());
				pekanList = daftar.length ? daftar : [pekanSekarang];
				dari = pekanSekarang.dari;
				sampai = pekanSekarang.sampai;
				await muatRekap(dari, sampai);
				return;
			} else if (module === 'koreksi') {
				rows = await api('/operasional/koreksi');
			}
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Data belum dapat dimuat.'; }
		finally { loading = false; }
	}

	async function simpanSetoran() {
		errorMessage = ''; notice = '';
		try {
			const entries = rows.map((row) => ({ nis: row.nis, hadir_pagi: row.hadir_pagi || 'H', hadir_sore: row.hadir_sore || 'H', ziyadah: row.ziyadah === null || row.ziyadah === '' || row.ziyadah === undefined ? null : Number(row.ziyadah), murajaah: row.murajaah || '' }));
			const result = await api('/operasional/setoran/simpan', { method: 'POST', body: { tanggal: date, kelompok_id: groupId, entries } });
			notice = `${result.tersimpan} setoran berhasil disimpan.`; await muat();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Setoran belum dapat disimpan.'; }
	}

	async function simpanRoling(event: SubmitEvent) {
		event.preventDefault(); errorMessage = ''; notice = '';
		try { await api('/operasional/roling', { method: 'POST', body: form }); notice = 'Roling tersimpan.'; rolingFormOpen = false; form = { ...form, posisi_dari: '', posisi_sampai: '', catatan: '' }; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Roling belum dapat disimpan.'; }
	}

	function pilihSantriRoling(student: any) {
		const posisi = student.posisi_kini_k || '';
		form = { ...form, nis: student.nis, posisi_dari: posisi, posisi_sampai: posisi };
		rolingFormOpen = true;
	}

	async function bukaRiwayatRoling(student: any) {
		historyStudent = student;
		try {
			const result = await api(`/operasional/roling?nis=${encodeURIComponent(student.nis)}`);
			historyRows = result.filter((row: any) => row.hasil !== 'Awal').slice(0, 8);
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Riwayat roling belum dapat dimuat.'; }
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

	async function bangkitTarget() {
		try { await api('/operasional/target/bangkitkan', { method: 'POST', body: { periode_id: periodId } }); notice = 'Target bawaan untuk santri aktif berhasil dibuat.'; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Target belum dapat dibangkitkan.'; }
	}

	async function simpanTarget(row: any) {
		try { await api('/operasional/target', { method: 'PUT', body: { nis: row.nis, periode_id: periodId, target: Number(row.target) } }); notice = `Target ${row.nama} tersimpan.`; }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Target belum dapat disimpan.'; }
	}

	function nilaiRubrik(row: any, group: string) {
		try { return typeof row[group] === 'string' ? JSON.parse(row[group]) : row[group] || {}; } catch { return {}; }
	}

	async function simpanRubrik(student: any) {
		const row = rows.find((item) => item.nis === student.nis) || {};
		try {
			await api('/operasional/penilaian', { method: 'PUT', body: { nis: student.nis, periode_id: periodId, responsivitas: nilaiRubrik(row, 'responsivitas'), afektif: nilaiRubrik(row, 'afektif') } });
			notice = `Rubrik ${student.nama} tersimpan.`; rows = await api(`/operasional/penilaian?periode_id=${periodId}`);
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Rubrik belum dapat disimpan.'; }
	}

	function ubahRubrik(student: any, group: string, item: string, checked: boolean) {
		const current = rows.find((row) => row.nis === student.nis) || { nis: student.nis, responsivitas: {}, afektif: {} };
		const first = nilaiRubrik(current, group);
		const updated = { ...first, [item]: checked };
		rows = [...rows.filter((row) => row.nis !== student.nis), { ...current, [group]: updated }];
	}

	async function ajukanKoreksi(event: SubmitEvent) {
		event.preventDefault();
		try { await api('/operasional/koreksi', { method: 'POST', body: correction }); correction = { nis: '', posisi_baru: '', alasan: '' }; notice = 'Koreksi diajukan dan menunggu persetujuan orang lain.'; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Koreksi belum dapat diajukan.'; }
	}

	async function setujui(row: any) {
		try { await api(`/operasional/koreksi/${row.id}/setujui`, { method: 'POST', body: {} }); notice = 'Koreksi disetujui.'; await muat(); }
		catch (error) { errorMessage = error instanceof Error ? error.message : 'Koreksi belum dapat disetujui.'; }
	}
	const rekapCollator = new Intl.Collator('id', { numeric: true, sensitivity: 'base' });
	function urutKelasNama(a: any, b: any) {
		return rekapCollator.compare(String(a.kelas || ''), String(b.kelas || ''))
			|| rekapCollator.compare(String(a.nama || ''), String(b.nama || ''));
	}
	function totalSesiRekap(row: any) {
		return Number(row.hadir_h || 0) + Number(row.hadir_a || 0)
			+ Number(row.hadir_i || 0) + Number(row.hadir_s || 0);
	}
	const rekapAlpaRows = $derived((rekap?.santri || []).filter((row: any) => Number(row.hadir_a || 0) > 0).sort(urutKelasNama));
	const rekapMuhaffidhRows = $derived(rekap?.muhaffidh_tidak_memenuhi || []);
	const rekapSumber = $derived(
		rekapMode === 'bebas'
			? (tabRekap === 'alpa' ? rekapAlpaRows : (rekap?.santri || []))
			: tabRekap === 'kurang' ? (rekap?.tidak_tercapai || [])
				: tabRekap === 'alpa' ? rekapAlpaRows
					: tabRekap === 'muhaffidh' ? rekapMuhaffidhRows
						: (rekap?.santri || [])
	);
	function teksCariRekap(row: any) {
		return [
			row.nis, row.nama, row.kelas, row.program, row.muhaffidh, row.kelompok,
			...(row.anggota || []).flatMap((item: any) => [item.nis, item.nama, item.kelas])
		].filter(Boolean).join(' ').toLowerCase();
	}
	const rekapFilteredRows = $derived(rekapSumber.filter((row: any) => teksCariRekap(row).includes(rekapSearch.trim().toLowerCase())));
	const rekapPageRows = $derived(rekapFilteredRows.slice((rekapPage - 1) * rekapPageSize, rekapPage * rekapPageSize));
	const rekapPageCount = $derived(Math.max(1, Math.ceil(rekapFilteredRows.length / rekapPageSize)));
	const rekapRowCount = $derived(rekapFilteredRows.length);
	$effect(() => {
		if (rekapPage > rekapPageCount) rekapPage = rekapPageCount;
	});
	const pekanIndex = $derived(pekanList.findIndex((item: any) => item.dari === dari));
	const midList = $derived((periods || []).filter((item: any) => item.jenis === 'mid' && item.tanggal_mulai && item.tanggal_selesai));
	const tabAktifRekap = $derived(rekapMode === 'bebas' ? ['semua', 'alpa'] : ['kurang', 'semua', 'alpa', 'muhaffidh']);

	function pilihModeRekap(mode: string) {
		if (rekapMode === mode) return;
		rekapMode = mode;
		tabRekap = mode === 'bebas' ? 'semua' : 'kurang';
		rekapPage = 1;
		rekapSearch = '';
		if (mode === 'mingguan') {
			const pekan = pekanBmtk(hariIniJakarta());
			dari = pekan.dari;
			sampai = pekan.sampai;
		} else {
			const sekarang = new Date();
			bulanBebas = `${sekarang.getFullYear()}-${String(sekarang.getMonth() + 1).padStart(2, '0')}`;
			dari = `${bulanBebas}-01`;
			sampai = `${bulanBebas}-${String(new Date(sekarang.getFullYear(), sekarang.getMonth() + 1, 0).getDate()).padStart(2, '0')}`;
		}
		void muatRekap(dari, sampai);
	}

	function pilihPekan(nilai: string, langsung = true) {
		const pekan = pekanList.find((item: any) => item.dari === nilai) || pekanBmtk(nilai);
		if (!pekanList.some((item: any) => item.dari === pekan.dari)) {
			pekanList = [...pekanList, pekan].sort((a: any, b: any) => String(a.dari).localeCompare(String(b.dari)));
		}
		dari = pekan.dari;
		sampai = pekan.sampai;
		rekapPage = 1;
		if (langsung) void muatRekap(dari, sampai);
	}

	function geserPekan(arah: number) {
		const index = pekanList.findIndex((item: any) => item.dari === dari);
		const tujuan = pekanList[index + arah];
		if (tujuan) pilihPekan(tujuan.dari);
	}

	function presetPekan(jenis: string) {
		const pekan = pekanBmtk(hariIniJakarta());
		pilihPekan(jenis === 'lalu' ? tambahHari(pekan.dari, -7) : pekan.dari);
	}

	function presetBebas(jenis: string) {
		const now = new Date();
		let tanggalDari = dari;
		let tanggalSampai = sampai;
		if (jenis === '7hari') {
			const akhir = new Date(now.getFullYear(), now.getMonth(), now.getDate());
			const awal = new Date(akhir);
			awal.setDate(awal.getDate() - 6);
			tanggalDari = tanggalKey(awal);
			tanggalSampai = tanggalKey(akhir);
		} else if (jenis === 'bulan') {
			tanggalDari = tanggalKey(new Date(now.getFullYear(), now.getMonth(), 1));
			tanggalSampai = tanggalKey(new Date(now.getFullYear(), now.getMonth() + 1, 0));
			bulanBebas = tanggalDari.slice(0, 7);
		}
		dari = tanggalDari;
		sampai = tanggalSampai;
		void muatRekap(tanggalDari, tanggalSampai);
	}

	function pakaiBulan() {
		const [tahun, bulan] = bulanBebas.split('-').map(Number);
		if (!tahun || !bulan) return;
		dari = `${bulanBebas}-01`;
		sampai = `${bulanBebas}-${String(new Date(tahun, bulan, 0).getDate()).padStart(2, '0')}`;
		void muatRekap(dari, sampai);
	}

	function pakaiMid() {
		const mid = midList.find((item: any) => item.id === freeMid);
		if (!mid) return;
		dari = mid.tanggal_mulai;
		sampai = mid.tanggal_selesai;
		void muatRekap(dari, sampai);
	}

	function rapikanRekap(data: any) {
		return {
			...data,
			santri: [...(data?.santri || [])].sort(urutKelasNama),
			tidak_tercapai: [...(data?.tidak_tercapai || [])].sort(urutKelasNama),
			muhaffidh_tidak_memenuhi: [...(data?.muhaffidh_tidak_memenuhi || [])]
				.sort((a: any, b: any) => rekapCollator.compare(String(a.muhaffidh || ''), String(b.muhaffidh || ''))
					|| rekapCollator.compare(String(a.kelompok || ''), String(b.kelompok || '')))
		};
	}

	async function muatRekap(tanggalDari = dari, tanggalSampai = sampai) {
		errorMessage = '';
		if (!tanggalDari || !tanggalSampai) {
			rekap = null;
			errorMessage = 'Pilih tanggal dari dan sampai terlebih dahulu.';
			return;
		}
		const jarak = Math.round((Date.parse(tanggalSampai) - Date.parse(tanggalDari)) / 86_400_000);
		if (!Number.isFinite(jarak) || jarak < 0) {
			rekap = null;
			errorMessage = 'Tanggal dari tidak boleh melebihi sampai.';
			return;
		}
		if (rekapMode === 'mingguan' && jarak !== 5) {
			rekap = null;
			errorMessage = 'Pekan baku BMTK harus Sabtu sampai Kamis.';
			return;
		}
		if (rekapMode === 'bebas' && jarak > 365) {
			rekap = null;
			errorMessage = 'Rentang bebas maksimal 366 hari.';
			return;
		}
		loading = true;
		const token = ++rekapToken;
		try {
			const data = await api(`/operasional/rekap-bmtk?mode=${rekapMode}&dari=${encodeURIComponent(tanggalDari)}&sampai=${encodeURIComponent(tanggalSampai)}`);
			if (token === rekapToken) rekap = rapikanRekap(data);
		} catch (error) {
			if (token === rekapToken) {
				rekap = null;
				errorMessage = error instanceof Error ? error.message : 'Rekap BMTK belum dapat dimuat.';
			}
		} finally {
			if (token === rekapToken) loading = false;
		}
	}

	function nilaiCsv(value: unknown) {
		const text = String(value ?? '');
		return /[;"\n\r]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
	}

	function csvRekap(header: string[], records: unknown[][]) {
		return '\uFEFFsep=;\r\n' + [header, ...records].map((row) => row.map(nilaiCsv).join(';')).join('\r\n');
	}

	function ringkasAnggota(row: any) {
		const anggota = row.anggota || [];
		const teks = anggota.slice(0, 3).map((item: any) => `${item.nis} - ${item.nama} (${item.kelas} - ${item.ziyadah}/${item.target})`).join(' | ');
		return anggota.length > 3 ? `${teks} | +${anggota.length - 3} lainnya` : teks;
	}

	function labelStatusRekap(row: any) {
		return row.status || (row.tercapai ? 'Tercapai' : row.dinilai === false ? 'Dikecualikan' : 'Tidak tercapai');
	}

	async function unduhRekap(jenis: string) {
		if (!rekap) return;
		const rentang = `${rekap.dari || dari}-sd-${rekap.sampai || sampai}`;
		if (jenis === 'alpa') {
			rekapDetailBusy = true;
			errorMessage = '';
			try {
				const detail = await api(`/operasional/rekap-bmtk/alpa-detail?dari=${encodeURIComponent(rekap.dari || dari)}&sampai=${encodeURIComponent(rekap.sampai || sampai)}`);
				const info = new Map((rekap.santri || []).map((row: any) => [row.nis, row]));
				const urutan = new Map();
				const records = (detail.kejadian || []).map((kejadian: any) => {
					const santri = info.get(kejadian.nis) || {};
					const ke = (urutan.get(kejadian.nis) || 0) + 1;
					urutan.set(kejadian.nis, ke);
					return [
						kejadian.nis, kejadian.nama, kejadian.kelas,
						kejadian.muhaffidh || '—', kejadian.kelompok || '—',
						santri.hadir_a ?? ke, santri.total_sesi ?? totalSesiRekap(santri),
						ke, kejadian.tanggal, kejadian.hari, kejadian.sesi_nama, kejadian.waktu_input || '—'
					];
				});
				const header = ['NIS', 'Nama', 'Kelas', 'Muhaffidh', 'Kelompok', 'Jumlah Alpa', 'Total Sesi', 'Kejadian Ke', 'Tanggal', 'Hari', 'Sesi', 'Waktu Input'];
				unduhCsv(`rekap-bmtk-alpa-detail-${rentang}.csv`, csvRekap(header, records));
			} catch (error) {
				errorMessage = error instanceof Error ? error.message : 'Rincian alpa belum dapat diunduh.';
			} finally {
				rekapDetailBusy = false;
			}
			return;
		}
		let header: string[];
		let records: unknown[][];
		let nama: string;
		if (jenis === 'muhaffidh') {
			header = ['Muhaffidh', 'Kelompok', 'Jumlah Anggota Tidak Memenuhi', 'Daftar Anggota (NIS - Nama - Kelas - Ziyadah/Target)'];
			records = (rekap.muhaffidh_tidak_memenuhi || []).map((row: any) => [
				row.muhaffidh || '—',
				row.kelompok || '—',
				row.jumlah_anggota,
				(row.anggota || []).map((item: any) => `${item.nis} - ${item.nama} (${item.kelas} - ${item.ziyadah}/${item.target})`).join(' | ')
			]);
			nama = 'rekap-bmtk-mingguan-muhaffidh';
		} else if (jenis === 'kurang') {
			header = ['NIS', 'Nama', 'Kelas', 'Program', 'Muhaffidh', 'Kelompok', 'Ziyadah (halaman)', 'Target (halaman)', 'Kekurangan (halaman)', 'Sesi Presensi Saja'];
			records = [...(rekap.tidak_tercapai || [])].sort(urutKelasNama).map((row: any) => [row.nis, row.nama, row.kelas, row.program, row.muhaffidh || '—', row.kelompok || '—', row.total_ziyadah, row.target_ziyadah, row.kurang, row.sesi_tanpa_ziyadah || 0]);
			nama = 'rekap-bmtk-mingguan-tidak-tercapai';
		} else if (rekapMode === 'bebas' || jenis === 'akumulasi') {
			header = ['NIS', 'Nama', 'Kelas', 'Program', 'Muhaffidh', 'Kelompok', 'Ziyadah', 'Hadir', 'Alpa', 'Izin', 'Sakit', 'Total Sesi', 'Hari Setor'];
			records = [...(rekap.santri || [])].sort(urutKelasNama).map((row: any) => [row.nis, row.nama, row.kelas, row.program, row.muhaffidh || '—', row.kelompok || '—', row.total_ziyadah, row.hadir_h, row.hadir_a, row.hadir_i, row.hadir_s, row.total_sesi ?? totalSesiRekap(row), row.hari_setor]);
			nama = 'rekap-bmtk-bebas-akumulasi';
		} else {
			header = ['NIS', 'Nama', 'Kelas', 'Program', 'Muhaffidh', 'Kelompok', 'Total Ziyadah (halaman)', 'Target (halaman)', 'Sesi Presensi Saja', 'Status', 'Hadir (H)', 'Alpa (A)', 'Izin (I)', 'Sakit (S)'];
			records = [...(rekap.santri || [])].sort(urutKelasNama).map((row: any) => [row.nis, row.nama, row.kelas, row.program, row.muhaffidh || '—', row.kelompok || '—', row.total_ziyadah, row.target_ziyadah ?? '—', row.sesi_tanpa_ziyadah || 0, labelStatusRekap(row), row.hadir_h, row.hadir_a, row.hadir_i, row.hadir_s]);
			nama = 'rekap-bmtk-mingguan-semua';
		}
		unduhCsv(`${nama}-${rentang}.csv`, csvRekap(header, records));
	}

	function pilihTabRekap(tab: string) {
		if (!tabAktifRekap.includes(tab)) return;
		tabRekap = tab;
		rekapPage = 1;
		rekapSearch = '';
	}

	function kelasTab(tab: string) {
		return 'rekap-tab' + (tabRekap === tab ? ' is-active' : '');
	}

	$effect(() => {
		if (!exportOpen) return;
		function tutup(event: MouseEvent) {
			if (exportEl && !exportEl.contains(event.target as Node)) exportOpen = false;
		}
		document.addEventListener('click', tutup);
		return () => document.removeEventListener('click', tutup);
	});
</script>

<div class={module === 'rekap' ? 'mb-2' : 'mb-5'}><h2 class="text-xl font-semibold text-white">{titles[module]}</h2><p class="mt-1 text-sm text-white">Catat kegiatan dan pantau tindak lanjut berdasarkan data aplikasi.</p></div>
{#if errorMessage}<div role="alert" class="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{errorMessage}</div>{/if}
{#if notice}<div class="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>{/if}

{#if module === 'setoran'}
	<section class="mb-4 grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-[200px_minmax(240px,1fr)_auto] sm:items-end">
		<label class="text-sm font-medium">Tanggal<DateField bind:value={date} min={batasTanggal?.min} max={batasTanggal?.max} onchange={muat} /></label>
		<label class="text-sm font-medium">Kelompok<select bind:value={groupId} onchange={muat} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Semua kelompok</option>{#each groups as group}<option value={group.id}>{group.nama || group.kode}</option>{/each}</select></label>
		<Button onclick={simpanSetoran} disabled={!rows.length}>Simpan setoran</Button>
	</section>
	<section class="overflow-hidden rounded-2xl border border-line bg-white"><div class="border-b border-line p-4"><h3 class="font-semibold text-ink">Daftar santri · {rows.length}</h3><p class="mt-1 text-xs text-muted">Ziyadah hanya dicatat bila kehadiran pagi berstatus H. Murajaah menggunakan format Juz.Hal - Juz.Hal.</p></div><div class="overflow-x-auto"><table class="w-full min-w-[900px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">NIS / Nama</th><th class="px-4 py-3">Pagi</th><th class="px-4 py-3">Sore</th><th class="px-4 py-3">Ziyadah</th><th class="px-4 py-3">Murajaah</th><th class="px-4 py-3">Status</th></tr></thead><tbody class="divide-y divide-line">{#each rows as row}<tr><td class="px-4 py-3"><span class="block font-medium text-ink">{row.nama}</span><span class="text-xs text-muted">{row.nis} · {row.kelas}</span></td><td class="px-4 py-3"><select bind:value={row.hadir_pagi} class="rounded-lg border border-line bg-white px-2 py-1.5">{#each attendance as value}<option>{value}</option>{/each}</select></td><td class="px-4 py-3"><select bind:value={row.hadir_sore} class="rounded-lg border border-line bg-white px-2 py-1.5">{#each attendance as value}<option>{value}</option>{/each}</select></td><td class="px-4 py-3"><input type="number" min="0" bind:value={row.ziyadah} class="w-24 rounded-lg border border-line px-2 py-1.5" /></td><td class="px-4 py-3"><input bind:value={row.murajaah} placeholder="1.01 - 1.05" class="w-40 rounded-lg border border-line px-2 py-1.5" /></td><td class="px-4 py-3 text-xs text-muted"><StatusBadge value={row.terisi ? 'Sudah dicatat' : 'Belum dicatat'} /></td></tr>{:else}<tr><td colspan="6" class="p-10 text-center text-sm text-muted">{loading ? 'Memuat santri…' : 'Tidak ada santri aktif pada pilihan ini.'}</td></tr>{/each}</tbody></table></div></section>
{/if}

{#if module === 'roling'}
	<section class="mb-4 grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-3 sm:items-end">
		<label class="text-sm font-medium">Kelompok<select bind:value={rolingGroup} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Semua kelompok</option>{#each groups as group}<option value={group.id}>{group.nama || group.kode}</option>{/each}</select></label>
		<label class="text-sm font-medium">Bulan<DateField type="month" bind:value={month} onchange={muat} /></label>
		<label class="text-sm font-medium">Cari santri / muhaffidh<input aria-label="Cari santri atau muhaffidh" bind:value={rolingSearch} placeholder="Nama atau NIS" class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label>
		<p class="text-xs text-muted sm:col-span-3">Bulan {formatBulan(month)}: {rolingStudentIdsInGroup.size} dari {rolingStudentsInGroup.length} santri sudah diroling. Santri yang belum diroling bulan ini ditampilkan lebih dulu.</p>
		<Button type="button" size="sm" class="justify-self-start" onclick={() => rolingFormOpen = true}>Catat roling</Button>
	</section>
	<section class="mb-5 overflow-hidden rounded-2xl border border-line bg-white"><div class="overflow-x-auto"><table class="w-full min-w-[850px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">Santri</th><th class="px-4 py-3">Muhaffidh</th><th class="px-4 py-3">Posisi hafalan</th><th class="px-4 py-3">Roling bulan ini</th><th class="px-4 py-3">Roling terakhir lulus</th><th class="px-4 py-3">Aksi</th></tr></thead><tbody class="divide-y divide-line">{#each studentsForRolling as student}<tr><td class="px-4 py-3"><strong>{student.nama}</strong><span class="mt-1 block text-xs text-muted">{student.nis} · {student.program}</span></td><td class="px-4 py-3">{student.nama_muhaffidh || '—'}</td><td class="px-4 py-3">{formatPosisi(student.posisi_kini_k)}</td><td class="px-4 py-3">{rolingRecordsThisMonth.filter((row) => row.nis === student.nis).length}</td><td class="px-4 py-3">{student.roling_posisi ? formatPosisi(student.roling_posisi) : '-'}</td><td class="px-4 py-3"><div class="flex gap-2"><button type="button" onclick={() => pilihSantriRoling(student)} class="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold">Roling</button><button type="button" onclick={() => bukaRiwayatRoling(student)} class="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold">Riwayat</button></div></td></tr>{:else}<tr><td colspan="6" class="p-8 text-center text-sm text-muted">Tidak ada santri yang cocok.</td></tr>{/each}</tbody></table></div></section>
	{#if historyStudent}
	<section class="mb-5 overflow-hidden rounded-2xl border border-line bg-white"><div class="flex items-center justify-between border-b border-line p-4"><h3 class="font-semibold text-ink">Riwayat roling · {historyStudent.nama}</h3><button type="button" onclick={() => historyStudent = null} class="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold">Tutup</button></div><div class="overflow-x-auto"><table class="w-full min-w-[760px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">Tanggal</th><th class="px-4 py-3">Posisi</th><th class="px-4 py-3">Hasil</th><th class="px-4 py-3">Kelancaran / Fashohah / Tajwid</th><th class="px-4 py-3">Kualitas</th></tr></thead><tbody class="divide-y divide-line">{#each historyRows as item}<tr><td class="px-4 py-3">{formatTanggalSingkat(item.tanggal)}</td><td class="px-4 py-3">{formatPosisi(item.posisi_dari)} – {formatPosisi(item.posisi_sampai)}</td><td class="px-4 py-3">{item.hasil || '—'}</td><td class="px-4 py-3">{item.kelancaran} / {item.fashohah} / {item.tajwid}</td><td class="px-4 py-3">{item.kualitas}</td></tr>{:else}<tr><td colspan="5" class="p-6 text-center text-sm text-muted">Belum ada riwayat roling.</td></tr>{/each}</tbody></table></div></section>
	{/if}
	{#if rolingFormOpen}<div class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4">	<form id="form-roling" onsubmit={simpanRoling} class="dialog-panel max-h-[90dvh] w-full max-w-4xl overflow-auto rounded-2xl border border-line bg-white p-5"><button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => rolingFormOpen = false}>×</button><div class="flex items-center justify-between"><h3 class="font-semibold text-ink">Catat roling santri</h3></div><div class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><label class="text-sm font-medium">Tanggal<DateField bind:value={form.tanggal} min={batasTanggal?.min} max={batasTanggal?.max} required /></label><label class="text-sm font-medium">Santri<select bind:value={form.nis} required class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option value="">Pilih santri</option>{#each students as student}<option value={student.nis}>{student.nis} · {student.nama}</option>{/each}</select></label><label class="text-sm font-medium">Posisi dari<input type="number" step="0.01" bind:value={form.posisi_dari} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Posisi sampai<input type="number" step="0.01" bind:value={form.posisi_sampai} required class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label><label class="text-sm font-medium">Hasil<select bind:value={form.hasil} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5"><option>Lulus</option><option>Tidak Lulus</option></select></label>{#each [['kelancaran','Kelancaran'],['fashohah','Fashohah'],['tajwid','Tajwid']] as [key,label]}<label class="text-sm font-medium">{label}<select bind:value={form[key]} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5">{#each gradeOptions as grade}<option value={grade.value}>{grade.label}</option>{/each}</select></label>{/each}<label class="text-sm font-medium sm:col-span-2 xl:col-span-4">Catatan<input bind:value={form.catatan} class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" /></label></div><Button type="submit" class="mt-4">Simpan roling</Button></form> </div>{/if}
	<section class="overflow-hidden rounded-2xl border border-line bg-white"><div class="overflow-x-auto"><table class="w-full min-w-[720px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">Tanggal</th><th class="px-4 py-3">Santri</th><th class="px-4 py-3">Posisi</th><th class="px-4 py-3">Kualitas</th><th class="px-4 py-3">Mursyid</th></tr></thead><tbody class="divide-y divide-line">{#each rows as row}<tr><td class="px-4 py-3">{formatTanggalSingkat(row.tanggal)}</td><td class="px-4 py-3">{row.nama_santri || row.nis}</td><td class="px-4 py-3">{row.posisi_dari} – {row.posisi_sampai}</td><td class="px-4 py-3">{row.kualitas}</td><td class="px-4 py-3">{row.nama_mursyid}</td></tr>{:else}<tr><td colspan="5" class="p-8 text-center text-muted">Belum ada data roling pada tanggal ini.</td></tr>{/each}</tbody></table></div></section>
{/if}

{#if module === 'target'}
	<section class="mb-4 flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-white p-4"><label class="min-w-64 flex-1 text-sm font-medium">Periode<select bind:value={periodId} onchange={muat} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5">{#each periods as period}<option value={period.id}>{period.nama} · {period.tahun_ajaran || period.nama_tahun}</option>{/each}</select></label><Button onclick={bangkitTarget} disabled={!periodId || !canEditTarget}>Bangkitkan target bawaan</Button></section>
	<section class="overflow-hidden rounded-2xl border border-line bg-white"><div class="border-b border-line p-3"><label class="text-xs text-muted">Cari NIS atau nama<input bind:value={targetSearch} placeholder="cari..." class="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm" /></label></div><div class="overflow-x-auto"><table class="w-full min-w-[620px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">Santri</th><th class="px-4 py-3">Kelas</th><th class="px-4 py-3">Program</th><th class="px-4 py-3">Target halaman</th><th class="px-4 py-3">Aksi</th></tr></thead><tbody class="divide-y divide-line">{#each rows.filter((row) => `${row.nis} ${row.nama}`.toLowerCase().includes(targetSearch.trim().toLowerCase())) as row}<tr><td class="px-4 py-3"><span class="block font-medium">{row.nama}</span><small class="text-muted">{row.nis}</small></td><td class="px-4 py-3">{row.kelas}</td><td class="px-4 py-3">{row.program}</td><td class="px-4 py-3"><input type="number" min="0" disabled={!canEditTarget} bind:value={row.target} class="w-32 rounded-lg border border-line px-2.5 py-1.5" /></td><td class="px-4 py-3"><button disabled={!canEditTarget} onclick={() => simpanTarget(row)} class="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold">Simpan</button></td></tr>{:else}<tr><td colspan="5" class="p-8 text-center text-muted">{loading ? 'Memuat target…' : 'Belum ada target. Gunakan tombol bangkitkan target bawaan.'}</td></tr>{/each}</tbody></table></div></section>
{/if}

{#if module === 'rubrik'}
	<section class="mb-4 rounded-2xl border border-line bg-white p-4"><label class="max-w-xl text-sm font-medium">Periode<select bind:value={periodId} onchange={muat} class="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5">{#each periods as period}<option value={period.id}>{period.nama} · {period.tahun_ajaran || period.nama_tahun}</option>{/each}</select></label></section>
	<section class="space-y-4">{#each students as student}<article class="rounded-2xl border border-line bg-white p-5"><div class="flex flex-wrap items-start justify-between gap-3"><div><h3 class="font-semibold text-ink">{student.nama}</h3><p class="mt-1 text-xs text-muted">{student.nis} · {student.kelas} · {student.program}</p></div><Button size="sm" onclick={() => simpanRubrik(student)}>Simpan rubrik</Button></div><div class="mt-4 grid gap-5 lg:grid-cols-2">{#each [['responsivitas','Responsivitas'],['afektif','Afektif']] as [key,label]}<fieldset><legend class="text-xs font-bold uppercase tracking-wide text-muted">{label}</legend><div class="mt-2 grid gap-2 sm:grid-cols-2">{#each criteria[key] || [] as item}<label class="flex items-center gap-2 rounded-xl bg-cream px-3 py-2 text-sm"><input type="checkbox" checked={Boolean(nilaiRubrik(rows.find((row) => row.nis === student.nis) || {}, key)[item])} onchange={(event) => ubahRubrik(student, key, item, event.currentTarget.checked)} class="accent-leaf" />{item}</label>{/each}</div></fieldset>{/each}</div></article>{:else}<div class="rounded-2xl border border-line bg-white p-10 text-center text-sm text-muted">Belum ada santri untuk dinilai.</div>{/each}</section>
{/if}

{#if module === 'rekap'}
	<div class="rekap-layout">
	<section class="rekap-topbar border border-line bg-white">
		<div class="rekap-topbar-main">
			<div class="rekap-mode" role="tablist" aria-label="Mode rekap BMTK">
				<button type="button" class:is-active={rekapMode === 'mingguan'} onclick={() => pilihModeRekap('mingguan')}>Mingguan BMTK</button>
				<button type="button" class:is-active={rekapMode === 'bebas'} onclick={() => pilihModeRekap('bebas')}>Rentang bebas</button>
			</div>
			{#if rekapMode === 'mingguan'}
				<div class="rekap-free-fields">
					<div class="rekap-presets">
						<button type="button" class="rekap-preset" onclick={() => presetPekan('ini')}>Pekan ini</button>
						<button type="button" class="rekap-preset" onclick={() => presetPekan('lalu')}>Pekan lalu</button>
					</div>
					<div class="rekap-field rekap-field-week">
						<span>Pekan</span>
						<div class="rekap-week-nav">
							<button type="button" class="rekap-nav" aria-label="Pekan sebelumnya" disabled={pekanIndex <= 0} onclick={() => geserPekan(-1)}>‹</button>
							<select class="rekap-select" value={dari} onchange={(event) => pilihPekan((event.currentTarget as HTMLSelectElement).value)} aria-label="Pilih pekan BMTK">
								{#each pekanList as pekan}
									<option value={pekan.dari}>{pekan.label}</option>
								{/each}
							</select>
							<button type="button" class="rekap-nav" aria-label="Pekan berikutnya" disabled={pekanIndex < 0 || pekanIndex >= pekanList.length - 1} onclick={() => geserPekan(1)}>›</button>
						</div>
					</div>
				</div>
			{:else}
				<div class="rekap-free-fields">
					<div class="rekap-presets">
						<button type="button" class="rekap-preset" onclick={() => presetBebas('7hari')}>7 hari terakhir</button>
						<button type="button" class="rekap-preset" onclick={() => presetBebas('bulan')}>Bulan ini</button>
					</div>
					<label class="rekap-field">Bulan<input type="month" class="rekap-input" bind:value={bulanBebas} onchange={pakaiBulan} /></label>
					<label class="rekap-field">Mid<select class="rekap-select" bind:value={freeMid} onchange={pakaiMid}><option value="">Pilih Mid…</option>{#each midList as mid}<option value={mid.id}>{mid.nama} · {formatTanggalSingkat(mid.tanggal_mulai)}–{formatTanggalSingkat(mid.tanggal_selesai)}</option>{/each}</select></label>
					<label class="rekap-field">Dari<DateField bind:value={dari} /></label>
					<label class="rekap-field">Sampai<DateField bind:value={sampai} /></label>
				</div>
				<div class="rekap-submit"><Button onclick={() => void muatRekap()} disabled={loading || !dari || !sampai}>{loading ? 'Memuat…' : 'Tampilkan'}</Button></div>
			{/if}
		</div>
		<details class="rekap-info">
			<summary>Ketentuan & rentang BMTK</summary>
			<p class="rekap-hint">
				{#if rekapMode === 'mingguan'}
					Pekan baku BMTK: Sabtu sampai Kamis (Jumat tidak dihitung). Target: Biasa minimal 2 halaman; Takhassus dan MAK minimal 5 halaman per pekan. Khatimin hanya murajaah sehingga tidak dinilai ziyadah. Sesi presensi saja tidak menambah halaman.
				{:else}
					Mode informasi akumulasi. Target mingguan tidak dihitung. Pilih bulan, Mid, atau rentang tanggal sendiri; maksimal 366 hari.
				{/if}
			</p>
		</details>
	</section>

	{#if rekap}
		<section class="rekap-summary" aria-label="Ringkasan rekap BMTK">
			{#if rekapMode === 'mingguan'}
				<div class="rekap-stat"><p>Total santri</p><strong>{rekap.ringkasan.total_santri}</strong></div>
				<div class="rekap-stat"><p>Dinilai</p><strong>{rekap.ringkasan.dinilai}</strong></div>
				<div class="rekap-stat"><p>Tercapai</p><strong class="is-ok">{rekap.ringkasan.tercapai}</strong></div>
				<div class="rekap-stat"><p>Belum tercapai</p><strong class="is-warn">{rekap.ringkasan.tidak_tercapai}</strong></div>
				<div class="rekap-stat"><p>Total ziyadah</p><strong>{rekap.ringkasan.total_ziyadah}</strong></div>
				<div class="rekap-stat"><p>Muhaffidh ≥3</p><strong class="is-warn">{rekap.ringkasan.muhaffidh_bermasalah}</strong></div>
			{:else}
				<div class="rekap-stat"><p>Total santri</p><strong>{rekap.ringkasan.total_santri}</strong></div>
				<div class="rekap-stat"><p>Total ziyadah</p><strong>{rekap.ringkasan.total_ziyadah}</strong></div>
				<div class="rekap-stat"><p>Total alpa</p><strong class="is-warn">{rekap.ringkasan.total_alpa}</strong></div>
				<div class="rekap-stat"><p>Total izin</p><strong>{rekap.ringkasan.total_izin}</strong></div>
				<div class="rekap-stat"><p>Total sakit</p><strong>{rekap.ringkasan.total_sakit}</strong></div>
				<div class="rekap-stat"><p>Santri alpa</p><strong>{rekap.ringkasan.santri_alpa}</strong></div>
			{/if}
		</section>
	{/if}

	<section class="rekap-card overflow-hidden border border-line bg-white">
		<div class="rekap-toolbar">
			<div class="rekap-tabs" role="tablist" aria-label="Tab rekap BMTK">
				{#if rekapMode === 'mingguan'}
					<button type="button" role="tab" aria-selected={tabRekap === 'kurang'} onclick={() => pilihTabRekap('kurang')} class={kelasTab('kurang')}>Tidak mencapai target</button>
					<button type="button" role="tab" aria-selected={tabRekap === 'semua'} onclick={() => pilihTabRekap('semua')} class={kelasTab('semua')}>Seluruh santri</button>
					<button type="button" role="tab" aria-selected={tabRekap === 'alpa'} onclick={() => pilihTabRekap('alpa')} class={kelasTab('alpa')}>Presensi alpa</button>
					<button type="button" role="tab" aria-selected={tabRekap === 'muhaffidh'} onclick={() => pilihTabRekap('muhaffidh')} class={kelasTab('muhaffidh')}>Muhaffidh ≥3</button>
				{:else}
					<button type="button" role="tab" aria-selected={tabRekap === 'semua'} onclick={() => pilihTabRekap('semua')} class={kelasTab('semua')}>Akumulasi santri</button>
					<button type="button" role="tab" aria-selected={tabRekap === 'alpa'} onclick={() => pilihTabRekap('alpa')} class={kelasTab('alpa')}>Presensi alpa</button>
				{/if}
			</div>
			<div class="rekap-actions">
				<SearchField bind:value={rekapSearch} ariaLabel="Cari data rekap BMTK" placeholder={tabRekap === 'muhaffidh' ? 'Muhaffidh, kelompok, atau anggota...' : 'NIS, nama, kelas, program...'} oninput={() => rekapPage = 1} />
				<details class="rekap-download" bind:this={exportEl} bind:open={exportOpen}>
					<summary aria-label="Buka menu unduhan">Unduh <svg class="rekap-caret" viewBox="0 0 12 8" aria-hidden="true"><path d="M1.5 1.5 6 6l4.5-4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg></summary>
					<div class="rekap-download-menu" role="menu">
						{#if rekapMode === 'mingguan'}
							<button type="button" role="menuitem" class="rekap-download-item" onclick={() => { exportOpen = false; void unduhRekap('kurang'); }} disabled={!rekap?.tidak_tercapai?.length}>Tidak mencapai target</button>
							<button type="button" role="menuitem" class="rekap-download-item" onclick={() => { exportOpen = false; void unduhRekap('muhaffidh'); }} disabled={!rekap?.muhaffidh_tidak_memenuhi?.length}>Muhaffidh ≥3</button>
							<button type="button" role="menuitem" class="rekap-download-item" onclick={() => { exportOpen = false; void unduhRekap('semua'); }} disabled={!rekap?.santri?.length}>Seluruh santri</button>
						{:else}
							<button type="button" role="menuitem" class="rekap-download-item" onclick={() => { exportOpen = false; void unduhRekap('akumulasi'); }} disabled={!rekap?.santri?.length}>Akumulasi santri</button>
						{/if}
						<div class="rekap-download-sep" role="separator"></div>
						<button type="button" role="menuitem" class="rekap-download-item" onclick={() => { exportOpen = false; void unduhRekap('alpa'); }} disabled={!rekapAlpaRows.length || rekapDetailBusy}>{rekapDetailBusy ? 'Menyiapkan rincian alpa…' : 'Rincian alpa (per kejadian)'}</button>
					</div>
				</details>
			</div>
		</div>
		<div class="ops-cards" aria-label="Daftar rekap BMTK">
			{#each rekapPageRows as row}
				<article class="ops-card">
					<header class="ops-card-head">
						{#if tabRekap === 'muhaffidh'}
							<div class="ops-card-title"><strong>{row.muhaffidh || '—'}</strong><span>{row.kelompok || '—'} · {row.jumlah_anggota} anggota tidak memenuhi</span></div>
							<span class="ops-tag ops-tag-danger">≥3</span>
						{:else}
							<div class="ops-card-title"><strong>{row.nama}</strong><span>{row.nis} · {row.kelas || '—'} · {row.program || '—'}</span></div>
							{#if rekapMode === 'mingguan' && tabRekap === 'kurang'}<span class="ops-tag ops-tag-danger">Kurang {row.kurang} hlm</span>
							{:else if rekapMode === 'mingguan' && tabRekap === 'semua'}<StatusBadge value={labelStatusRekap(row)} />
							{:else if tabRekap === 'alpa'}<span class="ops-tag ops-tag-danger">Alpa {row.hadir_a}×</span>{/if}
						{/if}
					</header>
					{#if tabRekap === 'muhaffidh'}
						<dl class="ops-card-grid">
							<div class="ops-card-wide"><dt>Anggota tidak memenuhi</dt><dd>{ringkasAnggota(row)}</dd></div>
						</dl>
					{:else}
						<dl class="ops-card-grid">
							<div><dt>Muhaffidh</dt><dd>{row.muhaffidh || '—'}</dd></div>
							<div><dt>Kelompok</dt><dd>{row.kelompok || '—'}</dd></div>
							{#if tabRekap === 'alpa'}
								<div><dt>Alpa</dt><dd class="ops-danger">{row.hadir_a}</dd></div>
								<div><dt>Total sesi</dt><dd>{row.total_sesi ?? totalSesiRekap(row)}</dd></div>
							{:else if rekapMode === 'bebas'}
								<div><dt>Ziyadah</dt><dd>{row.total_ziyadah ? row.total_ziyadah + ' hlm' : '-'}</dd></div>
								<div><dt>Hadir</dt><dd>{row.hadir_h}</dd></div>
								<div><dt>Alpa</dt><dd class="ops-danger">{row.hadir_a}</dd></div>
								<div><dt>Izin</dt><dd>{row.hadir_i}</dd></div>
								<div><dt>Sakit</dt><dd>{row.hadir_s}</dd></div>
								<div><dt>Total sesi</dt><dd>{row.total_sesi ?? totalSesiRekap(row)}</dd></div>
								<div><dt>Hari setor</dt><dd>{row.hari_setor}</dd></div>
							{:else}
								<div><dt>Ziyadah</dt><dd>{row.total_ziyadah ? row.total_ziyadah + ' hlm' : '-'}</dd></div>
								<div><dt>Target</dt><dd>{row.target_ziyadah ?? '—'} hlm</dd></div>
								<div><dt>Presensi saja</dt><dd>{row.sesi_tanpa_ziyadah || 0} sesi</dd></div>
								{#if tabRekap === 'kurang'}
									<div><dt>Kekurangan</dt><dd class="ops-danger">{row.kurang} hlm</dd></div>
								{:else}
									<div class="ops-card-wide"><dt>Kehadiran H/A/I/S</dt><dd>H:{row.hadir_h} A:{row.hadir_a} I:{row.hadir_i} S:{row.hadir_s}</dd></div>
								{/if}
							{/if}
						</dl>
					{/if}
				</article>
			{:else}
				<p class="ops-cards-empty">{loading ? 'Memuat rekap…' : rekap ? (tabRekap === 'alpa' ? 'Tidak ada santri dengan alpa pada rentang ini.' : 'Tidak ada data pada tab ini.') : 'Pilih pekan atau rentang tanggal lalu tekan Tampilkan.'}</p>
			{/each}
		</div>
		<div class="rekap-table-scroll ops-table-scroll overflow-x-auto">
			<table class="w-full min-w-[980px] text-left text-sm">
				{#if tabRekap === 'muhaffidh'}
					<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">Muhaffidh</th><th class="px-4 py-3">Kelompok</th><th class="px-4 py-3">Jumlah</th><th class="px-4 py-3">Anggota tidak memenuhi</th></tr></thead>
					<tbody class="divide-y divide-line">{#each rekapPageRows as row}<tr><td class="px-4 py-3 font-medium">{row.muhaffidh || '—'}</td><td class="px-4 py-3">{row.kelompok || '—'}</td><td class="px-4 py-3 font-semibold text-rose-700">{row.jumlah_anggota}</td><td class="px-4 py-3 text-xs leading-5">{ringkasAnggota(row)}</td></tr>{:else}<tr><td colspan="4" class="p-8 text-center text-muted">{loading ? 'Memuat rekap…' : rekap ? 'Tidak ada kelompok dengan ≥3 anggota tidak memenuhi.' : 'Pilih pekan lalu tekan Tampilkan.'}</td></tr>{/each}</tbody>
				{:else if tabRekap === 'alpa'}
					<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">NIS</th><th class="px-4 py-3">Nama</th><th class="px-4 py-3">Kelas</th><th class="px-4 py-3">Muhaffidh</th><th class="px-4 py-3">Kelompok</th><th class="px-4 py-3">Alpa</th><th class="px-4 py-3">Total sesi</th></tr></thead>
					<tbody class="divide-y divide-line">{#each rekapPageRows as row}<tr><td class="px-4 py-3">{row.nis}</td><td class="px-4 py-3 font-medium">{row.nama}</td><td class="px-4 py-3">{row.kelas}</td><td class="px-4 py-3">{row.muhaffidh || '—'}</td><td class="px-4 py-3">{row.kelompok || '—'}</td><td class="px-4 py-3 font-semibold text-rose-700">{row.hadir_a}</td><td class="px-4 py-3">{row.total_sesi ?? totalSesiRekap(row)}</td></tr>{:else}<tr><td colspan="7" class="p-8 text-center text-muted">{loading ? 'Memuat rekap…' : rekap ? 'Tidak ada santri dengan alpa pada rentang ini.' : 'Pilih pekan atau rentang lalu tekan Tampilkan.'}</td></tr>{/each}</tbody>
				{:else if rekapMode === 'bebas'}
					<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">NIS</th><th class="px-4 py-3">Nama</th><th class="px-4 py-3">Kelas</th><th class="px-4 py-3">Program</th><th class="px-4 py-3">Muhaffidh</th><th class="px-4 py-3">Kelompok</th><th class="px-4 py-3">Ziyadah</th><th class="px-4 py-3">Hadir</th><th class="px-4 py-3">Alpa</th><th class="px-4 py-3">Izin</th><th class="px-4 py-3">Sakit</th><th class="px-4 py-3">Total sesi</th><th class="px-4 py-3">Hari setor</th></tr></thead>
					<tbody class="divide-y divide-line">{#each rekapPageRows as row}<tr><td class="px-4 py-3">{row.nis}</td><td class="px-4 py-3 font-medium">{row.nama}</td><td class="px-4 py-3">{row.kelas}</td><td class="px-4 py-3">{row.program}</td><td class="px-4 py-3">{row.muhaffidh || '—'}</td><td class="px-4 py-3">{row.kelompok || '—'}</td><td class="px-4 py-3">{row.total_ziyadah ? row.total_ziyadah + ' hlm' : '-'}</td><td class="px-4 py-3">{row.hadir_h}</td><td class="px-4 py-3 font-semibold text-rose-700">{row.hadir_a}</td><td class="px-4 py-3">{row.hadir_i}</td><td class="px-4 py-3">{row.hadir_s}</td><td class="px-4 py-3">{row.total_sesi ?? totalSesiRekap(row)}</td><td class="px-4 py-3">{row.hari_setor}</td></tr>{:else}<tr><td colspan="13" class="p-8 text-center text-muted">{loading ? 'Memuat rekap…' : rekap ? 'Tidak ada data pada rentang ini.' : 'Pilih rentang lalu tekan Tampilkan.'}</td></tr>{/each}</tbody>
				{:else if tabRekap === 'kurang'}
					<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">NIS</th><th class="px-4 py-3">Nama</th><th class="px-4 py-3">Kelas</th><th class="px-4 py-3">Program</th><th class="px-4 py-3">Muhaffidh</th><th class="px-4 py-3">Kelompok</th><th class="px-4 py-3">Ziyadah</th><th class="px-4 py-3">Target</th><th class="px-4 py-3">Kekurangan</th><th class="px-4 py-3">Presensi saja</th></tr></thead>
					<tbody class="divide-y divide-line">{#each rekapPageRows as row}<tr><td class="px-4 py-3">{row.nis}</td><td class="px-4 py-3 font-medium">{row.nama}</td><td class="px-4 py-3">{row.kelas}</td><td class="px-4 py-3">{row.program}</td><td class="px-4 py-3">{row.muhaffidh || '—'}</td><td class="px-4 py-3">{row.kelompok || '—'}</td><td class="px-4 py-3">{row.total_ziyadah ? row.total_ziyadah + ' hlm' : '-'}</td><td class="px-4 py-3">{row.target_ziyadah} hlm</td><td class="px-4 py-3 font-semibold text-rose-700">{row.kurang} hlm</td><td class="px-4 py-3">{row.sesi_tanpa_ziyadah || 0} sesi</td></tr>{:else}<tr><td colspan="10" class="p-8 text-center text-muted">{loading ? 'Memuat rekap…' : rekap ? 'Semua santri mencapai ketentuan pada pekan ini.' : 'Pilih pekan lalu tekan Tampilkan.'}</td></tr>{/each}</tbody>
				{:else}
					<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">NIS</th><th class="px-4 py-3">Nama</th><th class="px-4 py-3">Kelas</th><th class="px-4 py-3">Program</th><th class="px-4 py-3">Muhaffidh</th><th class="px-4 py-3">Kelompok</th><th class="px-4 py-3">Ziyadah</th><th class="px-4 py-3">Target</th><th class="px-4 py-3">Presensi saja</th><th class="px-4 py-3">Kehadiran H/A/I/S</th><th class="px-4 py-3">Status</th></tr></thead>
					<tbody class="divide-y divide-line">{#each rekapPageRows as row}<tr><td class="px-4 py-3">{row.nis}</td><td class="px-4 py-3 font-medium">{row.nama}</td><td class="px-4 py-3">{row.kelas}</td><td class="px-4 py-3">{row.program}</td><td class="px-4 py-3">{row.muhaffidh || '—'}</td><td class="px-4 py-3">{row.kelompok || '—'}</td><td class="px-4 py-3">{row.total_ziyadah ? row.total_ziyadah + ' hlm' : '-'}</td><td class="px-4 py-3">{row.target_ziyadah ?? '—'} hlm</td><td class="px-4 py-3">{row.sesi_tanpa_ziyadah || 0} sesi</td><td class="px-4 py-3">H:{row.hadir_h} A:{row.hadir_a} I:{row.hadir_i} S:{row.hadir_s}</td><td class="px-4 py-3"><StatusBadge value={labelStatusRekap(row)} /></td></tr>{:else}<tr><td colspan="11" class="p-8 text-center text-muted">{loading ? 'Memuat rekap…' : rekap ? 'Tidak ada data santri.' : 'Pilih pekan lalu tekan Tampilkan.'}</td></tr>{/each}</tbody>
				{/if}
			</table>
		</div>
		<div data-paginasi class="rekap-pagination flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-2 text-sm"><span class="text-muted">Menampilkan {rekapRowCount ? (rekapPage - 1) * rekapPageSize + 1 : 0} - {Math.min(rekapPage * rekapPageSize, rekapRowCount)} dari {rekapRowCount} data</span><div class="flex items-center gap-2"><button type="button" disabled={rekapPage <= 1} onclick={() => rekapPage--} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Sebelumnya</button><span>Halaman {rekapPage} / {rekapPageCount}</span><button type="button" disabled={rekapPage >= rekapPageCount} onclick={() => rekapPage++} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Berikutnya</button></div></div>
	</section>
	</div>
{/if}


{#if module === 'koreksi'}
	<form onsubmit={ajukanKoreksi} class="mb-5 rounded-2xl border border-line bg-white p-5"><div class="grid gap-3 sm:grid-cols-3"><label class="text-sm">NIS<input bind:value={correction.nis} required class="mt-1.5 w-full rounded-lg border border-line px-3 py-2" /></label><label class="text-sm">Posisi baru (hlm)<input type="number" min="1" bind:value={correction.posisi_baru} required class="mt-1.5 w-full rounded-lg border border-line px-3 py-2" /></label><label class="text-sm">Alasan<input bind:value={correction.alasan} required class="mt-1.5 w-full rounded-lg border border-line px-3 py-2" /></label></div><Button type="submit" size="sm" class="mt-3">Ajukan koreksi</Button></form>
	<section class="overflow-hidden rounded-2xl border border-line bg-white"><div class="flex flex-wrap items-center justify-between gap-3 border-b border-line p-3 pl-4"><span class="text-sm font-medium">Pengajuan koreksi</span><SearchField bind:value={correctionSearch} ariaLabel="Cari koreksi posisi" placeholder="Cari NIS, nama, posisi, atau alasan..." oninput={() => (koreksiPage = 1)} /></div><div class="ops-cards" aria-label="Daftar koreksi posisi">{#each koreksiPageRows as row}<article class="ops-card"><header class="ops-card-head"><div class="ops-card-title"><strong>{row.nama_santri}</strong><span>{row.nis} · ID {row.id}</span></div><StatusBadge value={row.status} /></header><dl class="ops-card-grid"><div><dt>Posisi lama</dt><dd>{row.posisi_lama}</dd></div><div><dt>Posisi baru</dt><dd>{row.posisi_baru}</dd></div><div><dt>Diajukan oleh</dt><dd>{row.diajukan_oleh}</dd></div><div><dt>Alasan</dt><dd>{row.alasan}</dd></div></dl>{#if row.status === 'diajukan' && row.diajukan_oleh !== user.nama}<footer class="ops-card-actions"><button type="button" onclick={() => setujui(row)} class="ops-action-btn">Setujui</button></footer>{/if}</article>{:else}<p class="ops-cards-empty">Belum ada pengajuan koreksi.</p>{/each}</div><div class="ops-table-scroll overflow-x-auto" use:paginasiDinamis={{ onSize: (n) => { koreksiPageSize = n; if (koreksiPage > koreksiPageCount) koreksiPage = koreksiPageCount; }, data: koreksiFiltered.length }}><table class="w-full min-w-[850px] text-left text-sm"><thead class="bg-cream text-xs uppercase text-muted"><tr><th class="p-3">ID</th><th class="p-3">NIS</th><th class="p-3">Nama</th><th class="p-3">Lama</th><th class="p-3">Baru</th><th class="p-3">Alasan</th><th class="p-3">Diajukan</th><th class="p-3">Status</th><th class="p-3">Aksi</th></tr></thead><tbody class="divide-y divide-line">{#each koreksiPageRows as row}<tr><td class="p-3">{row.id}</td><td class="p-3">{row.nis}</td><td class="p-3">{row.nama_santri}</td><td class="p-3">{row.posisi_lama}</td><td class="p-3">{row.posisi_baru}</td><td class="p-3">{row.alasan}</td><td class="p-3">{row.diajukan_oleh}</td><td class="p-3"><StatusBadge value={row.status} /></td><td class="p-3">{#if row.status === 'diajukan' && row.diajukan_oleh !== user.nama}<button onclick={() => setujui(row)} class="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold">Setujui</button>{:else}-{/if}</td></tr>{:else}<tr><td colspan="9" class="p-8 text-center text-muted">Belum ada pengajuan koreksi.</td></tr>{/each}</tbody></table></div><div data-paginasi class="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm"><span class="text-muted">Menampilkan {koreksiFiltered.length ? (koreksiPage - 1) * koreksiPageSize + 1 : 0} - {Math.min(koreksiPage * koreksiPageSize, koreksiFiltered.length)} dari {koreksiFiltered.length} pengajuan</span><div class="flex items-center gap-2"><button type="button" disabled={koreksiPage <= 1} onclick={() => koreksiPage--} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Sebelumnya</button><span>Halaman {koreksiPage} / {koreksiPageCount}</span><button type="button" disabled={koreksiPage >= koreksiPageCount} onclick={() => koreksiPage++} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Berikutnya</button></div></div></section>
{/if}

<style>
	/* Rekap BMTK dan Koreksi Posisi: kartu menggantikan tabel lebar pada tablet/HP. */
	.ops-cards { display: none; }
	.ops-card {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
		padding: 14px;
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-card, 0);
		background: var(--color-paper);
	}
	.ops-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
	.ops-card-title { min-width: 0; }
	.ops-card-title strong { display: block; color: var(--color-ink); font-size: var(--ds-font-h3); font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
	.ops-card-title span { display: block; margin-top: 2px; color: var(--color-muted); font-size: var(--ds-font-caption); line-height: 1.4; overflow-wrap: anywhere; }
	.ops-card-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 12px; margin: 0; }
	.ops-card-grid div { min-width: 0; }
	.ops-card-grid dt { color: var(--color-muted); font-size: var(--ds-font-label); font-weight: 600; letter-spacing: .03em; text-transform: uppercase; }
	.ops-card-grid dd { margin: 2px 0 0; color: var(--color-ink); font-size: var(--ds-font-body); line-height: 1.35; overflow-wrap: anywhere; }
	.ops-card-wide { grid-column: 1 / -1; }
	.ops-danger { color: #b4233b; font-weight: 600; }
	.ops-tag { flex-shrink: 0; padding: 3px 8px; border-radius: 999px; font-size: var(--ds-font-caption); font-weight: 600; white-space: nowrap; }
	.ops-tag-danger { border: 1px solid #f2c7ce; background: #fdecef; color: #b4233b; }
	.ops-card-actions { display: flex; flex-wrap: wrap; gap: 8px; padding-top: 2px; }
	.ops-action-btn { min-height: 34px; padding: 6px 14px; border: 1px solid var(--color-line); border-radius: var(--ds-radius-control); background: var(--color-paper); color: var(--color-ink); font-size: var(--ds-font-body); font-weight: 600; cursor: pointer; }
	.ops-cards-empty { grid-column: 1 / -1; padding: 28px 12px; color: var(--color-muted); text-align: center; font-size: var(--ds-font-body); }
	/* Rekap BMTK mengisi tinggi layar di desktop; isi tabel menyesuaikan otomatis. */
	.rekap-layout { display: flex; flex-direction: column; gap: 8px; flex: 1 1 auto; min-height: 0; }

	/* Toolbar atas ringkas: satu tier kontrol 34px, semua kontrol sejajar. */
	.rekap-topbar {
		--ds-control-height: 34px;
		--ds-control-height-sm: 34px;
		--ds-button-height-md: 34px;
		--ds-button-height-sm: 34px;
		--ds-button-padding-x: 10px;
		flex: 0 0 auto;
		padding: 8px 10px;
	}
	.rekap-topbar-main { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px 10px; }
	@media (min-width: 1024px) { .rekap-topbar-main { min-height: 56px; } }
	.rekap-submit { margin-left: auto; }
	.rekap-mode {
		--ds-button-height-md: 30px;
		display: flex;
		flex: 0 0 auto;
		gap: 3px;
		padding: 2px;
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-control);
		background: var(--color-paper);
	}
	.rekap-mode button { padding: 0 12px; border: 0; border-radius: var(--ds-radius-control) !important; background: transparent; color: var(--color-muted); font-weight: 600; white-space: nowrap; cursor: pointer; }
	.rekap-mode button.is-active { background: var(--color-leaf); color: #fff; }

	.rekap-week-nav { display: flex; flex: 1 1 auto; align-items: center; gap: 0; min-width: 0; }
	.rekap-week-nav .rekap-select { flex: 1 1 auto; min-width: 0; }
	.rekap-nav { flex: 0 0 auto; width: 34px !important; min-width: 34px !important; padding: 0 !important; border: 1px solid var(--color-line); background: var(--color-paper); color: var(--color-ink); font-size: 18px; line-height: 1; cursor: pointer; }
	.rekap-week-nav .rekap-nav:first-child { border-radius: var(--ds-radius-control) 0 0 var(--ds-radius-control) !important; }
	.rekap-week-nav .rekap-nav:last-child { border-radius: 0 var(--ds-radius-control) var(--ds-radius-control) 0 !important; }
	.rekap-week-nav .rekap-select { border-right: 0; border-left: 0; border-radius: 0 !important; }
	.rekap-nav:disabled { opacity: .35; cursor: not-allowed; }

	.rekap-presets { display: flex; flex-wrap: wrap; gap: 6px; }
	.rekap-preset { padding: 0 11px; border: 1px solid var(--color-line); border-radius: var(--ds-radius-control); background: var(--color-paper); color: var(--color-ink); font-weight: 600; white-space: nowrap; cursor: pointer; }
	.rekap-preset:hover { background: var(--color-cream); }

	.rekap-free-fields { display: flex; flex: 1 1 620px; flex-wrap: wrap; align-items: flex-end; gap: 8px; min-width: 0; }
	.rekap-field { flex: 1 1 128px; min-width: 0; color: var(--color-muted); font-size: var(--ds-font-label) !important; font-weight: 600; line-height: 1.3; letter-spacing: normal; text-transform: none; }
	.rekap-field .rekap-input, .rekap-field .rekap-select, .rekap-field :global(.date-field) { font-weight: 500 !important; letter-spacing: normal !important; text-transform: none !important; color: var(--color-ink); }
	.rekap-field :global(.date-field) { margin-top: 6px; }
	.rekap-field-week { flex: 0 1 340px; max-width: 380px; }
	.rekap-field-week > span { display: block; }
	.rekap-field-week .rekap-week-nav { margin-top: 6px; }
	.rekap-select, .rekap-input { width: 100%; padding: 0 10px; border: 1px solid var(--color-line); border-radius: var(--ds-radius-control); background: var(--color-paper); color: var(--color-ink); font-size: var(--ds-font-body); }

	.rekap-info { margin-top: 6px; }
	.rekap-info summary { display: inline-flex; align-items: center; gap: 4px; list-style: none; color: var(--color-muted); font-size: var(--ds-font-label); font-weight: 500; cursor: pointer; }
	.rekap-info summary::-webkit-details-marker { display: none; }
	.rekap-info summary::after { content: ''; width: 6px; height: 6px; margin-top: -3px; border-right: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor; transform: rotate(45deg); transition: transform .15s ease, margin .15s ease; }
	.rekap-info[open] summary::after { margin-top: 2px; transform: rotate(225deg); }
	.rekap-hint { margin: 5px 0 0; font-size: var(--ds-font-caption); line-height: 1.5; color: var(--color-muted); }

	/* Semua kontainer utama memakai radius kartu token. */
	.rekap-topbar, .rekap-summary, .rekap-card { border-radius: var(--ds-radius-card); }

	/* Ringkasan memakai ukuran kartu statistik menu Pengguna. */
	.rekap-summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; flex: 0 0 auto; }
	.rekap-stat { padding: 16px; border: 1px solid #e4ebe7; border-radius: var(--ds-radius-card); background: var(--color-paper); }
	.rekap-stat p { margin: 0; color: #7b8a81; font-size: var(--ds-font-label); font-weight: 600; line-height: 1.4; letter-spacing: .03em; text-transform: uppercase; }
	.rekap-stat strong { display: block; margin-top: 2px; color: #009933; font-size: 19px; font-weight: 600; line-height: 1.55; }
	.rekap-stat strong.is-ok { color: #009933; }
	.rekap-stat strong.is-warn { color: #b4233b; }

	.rekap-card { display: flex; flex-direction: column; flex: 0 0 auto; min-height: 0; }

	/* Tab gaya underline + aksi (cari & unduh) dalam satu baris, tier 34px. */
	.rekap-toolbar {
		--ds-control-height: 34px;
		--ds-control-height-sm: 34px;
		--ds-button-height-md: 34px;
		--ds-button-height-sm: 34px;
		--ds-button-padding-x: 10px;
		display: flex;
		flex: 0 0 auto;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 6px 12px;
		min-height: 56px;
		padding: 8px 12px;
		border-bottom: 1px solid var(--color-line);
	}
	.rekap-tabs { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; }
	.rekap-tab { position: relative; display: inline-flex; align-items: center; gap: 6px; padding: 11px 10px; border: 0; background: transparent; color: var(--color-muted); font: inherit; font-size: var(--ds-font-body); font-weight: 600; white-space: nowrap; cursor: pointer; }
	.rekap-tab:hover { color: var(--color-ink); }
	.rekap-tab.is-active { color: var(--color-ink); }
	.rekap-tab.is-active::after { content: ''; position: absolute; right: 8px; bottom: 0; left: 8px; height: 2px; border-radius: 0; background: var(--color-leaf); }

	.rekap-actions { display: flex; align-items: center; gap: 8px; margin-left: auto; }
	.rekap-download { position: relative; }
	.rekap-download summary { display: inline-flex; align-items: center; gap: 6px; height: 34px; min-height: 34px; padding: 0 12px; border: 1px solid var(--color-line); border-radius: var(--ds-radius-control); background: var(--color-paper); color: var(--color-ink); font-size: var(--ds-font-body); font-weight: 600; white-space: nowrap; list-style: none; cursor: pointer; }
	.rekap-download summary::-webkit-details-marker { display: none; }
	.rekap-download summary:hover { background: var(--color-cream); }
	.rekap-download[open] summary { border-color: color-mix(in srgb, var(--color-leaf) 40%, var(--color-line)); }
	.rekap-caret { width: 10px; height: 7px; color: var(--color-muted); transition: transform .15s ease; }
	.rekap-download[open] .rekap-caret { transform: rotate(180deg); }
	.rekap-download-menu { position: absolute; top: calc(100% + 6px); right: 0; z-index: 30; display: flex; flex-direction: column; min-width: 228px; padding: 4px; border: 1px solid var(--color-line); border-radius: var(--ds-radius-card); background: var(--color-paper); box-shadow: 0 12px 30px rgb(23 40 30 / .16); }
	.rekap-download-item { width: 100%; padding: 9px 12px; border: 0; border-radius: var(--ds-radius-control); background: transparent; color: var(--color-ink); font: inherit; font-size: var(--ds-font-body); font-weight: 600; text-align: left; white-space: nowrap; cursor: pointer; }
	.rekap-download-item:hover:not(:disabled) { background: var(--color-cream); }
	.rekap-download-item:disabled { opacity: .45; cursor: not-allowed; }
	.rekap-download-sep { height: 1px; margin: 4px 6px; background: var(--color-line); }

	.rekap-table-scroll { --ds-table-row-height: 42px; --ds-table-cell-y: 6px; flex: 0 0 auto !important; min-height: 0 !important; overflow: auto; }
	.rekap-table-scroll thead th { position: sticky; top: 0; z-index: 1; background: var(--color-cream); }
	.rekap-pagination { flex: 0 0 auto; }

	@media (max-width: 1023px) {
		.ops-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; padding: 0 0 4px; }
		.ops-table-scroll { display: none !important; }
		.rekap-layout { display: block; }
		.rekap-card { display: block; }
		.rekap-topbar, .rekap-summary, .rekap-card { margin-bottom: 12px; }
		.rekap-mode { width: 100%; }
		.rekap-mode button { flex: 1 1 0; text-align: center; }
		.rekap-week-nav { flex: 1 1 100%; }
		.rekap-free-fields { flex: 1 1 100%; }
		.rekap-submit { flex: 1 1 100%; margin-left: 0; }
		.rekap-submit :global(.ui-button) { width: 100%; }
		.rekap-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
	@media (max-width: 767px) {
		.ops-cards { grid-template-columns: 1fr; }
		.rekap-mode { flex-direction: column; border-radius: var(--ds-radius-card); }
		.rekap-week-nav { flex-wrap: nowrap; }
		.rekap-toolbar { padding: 8px 10px; }
		.rekap-actions { width: 100%; justify-content: space-between; margin-left: 0; padding-bottom: 8px; }
		.rekap-tab { padding: 9px 7px; font-size: var(--ds-font-body); }
		.rekap-download-menu { right: auto; left: 0; }
	}

</style>
