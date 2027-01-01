<script lang="ts">
	import { onMount, onDestroy, tick } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import { page as halamanApp } from '$app/state';
	import { api } from '#lib/api.js';
	import { uraikanRentangMurojaah, gabungRentangMurojaah, pesanRentangMurojaah } from '#lib/murojaah.js';
	import { BARIS_PER_HALAMAN, paginasiDinamis } from '#lib/actions/paginasi.js';
	import { batasTahunAktif } from '#lib/tahun-ajaran.js';
	import Button from '../ui/Button.svelte';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import DateField from '../ui/DateField.svelte';
	import GroupPicker from '../ui/GroupPicker.svelte';
	import SkeletonTabel from '../ui/SkeletonTabel.svelte';
	import { formatTanggal, formatTanggalSingkat, hariIniJakarta } from '#lib/tanggal.js';
	import { labelSesiAlihan, sesiAlihanMencakup } from '#lib/alihan.js';
	let { user }: { user: { orang_id: string; peran: string[] } } = $props();

	const today = hariIniJakarta();
	const sessionOrder = ['pagi', 'sore', 'malam'];
	const sessionNames: Record<string, string> = { pagi: 'Pagi', sore: 'Sore', malam: 'Malam' };
	const attendance = ['H', 'A', 'I', 'S'];
	const labelHadir: Record<string, string> = { H: 'Hadir', A: 'Alpa', I: 'Izin', S: 'Sakit' };
	const pilihanJuz = Array.from({ length: 30 }, (_, i) => i + 1);
	const pilihanHalaman = Array.from({ length: 20 }, (_, i) => i + 1);
	type Tone = 'green' | 'red' | 'amber' | 'blue' | 'neutral';
	type InputBaris = {
		hadir: string;
		ziyadah: string;
		murajaahJuzAwal: string | number | null;
		murajaahHalAwal: string | number | null;
		murajaahJuzAkhir: string | number | null;
		murajaahHalAkhir: string | number | null;
	};
	const inputBarisKosong = (): InputBaris => ({
		hadir: '',
		ziyadah: '',
		murajaahJuzAwal: '',
		murajaahHalAwal: '',
		murajaahJuzAkhir: '',
		murajaahHalAkhir: ''
	});

	let rows = $state<any[]>([]);
	let page = $state(1);
	let pageSize = $state(BARIS_PER_HALAMAN);
	let groups = $state<any[]>([]);
	let groupId = $state('');
	let date = $state(today);
	let tanggalValid = today;
	let sessionConfig = $state<any>(null);
	let availableIds = $state<string[]>([]);
	let sesiTermuat = $state(false);
	let kelompokTerakhir = $state('');
	let selectedSession = $state('');
	let initialValues = $state<Record<string, any>>({});
	let saving = $state('');
	let loading = $state(true);
	let errorMessage = $state('');
	let notice = $state('');
	let transfers = $state<any[]>([]);
	let batasTanggal = $state<{ min: string; max: string } | null>(null);
	let editRequests = $state<any[]>([]);
	let editDialogOpen = $state(false);
	let editReason = $state('');
	let editSaving = $state(false);
	let editSelesaiBusy = $state(false);
	let hiddenEditNoticeIds = $state<number[]>([]);
	let flashSetoran = $state(false);
	let nowTick = $state(Date.now());
	const noticeTimers: ReturnType<typeof setTimeout>[] = [];
	const scheduledRejectIds = new Set<number>();
	let inputStudent = $state<any>(null);
	let inputForm = $state<InputBaris>(inputBarisKosong());
	let inputSesi = $state('');
	let inputRef = $state<{ ada: boolean; posisi: number }>({ ada: false, posisi: 0 });
	let inputSaving = $state(false);
	let inputError = $state('');
	const aksesSemua = $derived(user.peran.some((role) => ['super_admin', 'admin', 'sekretaris', 'operator'].includes(role)));
	const ownGroupOnly = $derived(user.peran.includes('muhaffidh') && !aksesSemua);
	const bebasTanggal = $derived(aksesSemua);
	const canApproveEdit = $derived(user.peran.some((role) => ['super_admin', 'admin'].includes(role)));
	const transferHari = $derived(transfers.find((item) => String(item.kelompok_id) === String(groupId) && item.status === 'Aktif' && item.mulai <= date && item.selesai >= date) || null);
	const transferSesi = $derived(transferHari && sesiAlihanMencakup(transferHari.sesi, selectedSession) ? transferHari : null);
	const groupSendiri = $derived(groups.some((group) => String(group.id) === String(groupId) && String(group.muhaffidh_id) === String(user.orang_id)));
	const transferSaya = $derived(Boolean(transferSesi) && String(transferSesi!.penerima_id) === String(user.orang_id));
	const sesiAktifLabel = $derived(selectedSession ? labelSesiAlihan(selectedSession) : 'ini');
	const alihanMemblokir = $derived(Boolean(transferHari) && !aksesSemua && !transferSaya && (groupSendiri ? Boolean(transferSesi) : true));
	function pesanAlihanBlokir() {
		if (!transferHari) return 'Input setoran tidak dapat dilakukan saat ini.';
		if (groupSendiri && transferSesi)
			return `Kelompok sedang dialihkan kepada ${transferHari.nama_penerima || 'muhaffidh lain'} untuk sesi ${labelSesiAlihan(transferHari.sesi)} sampai ${formatTanggalSingkat(transferHari.selesai)}. Input sesi tersebut tidak dapat dilakukan.`;
		if (!groupSendiri && !transferSaya)
			return `Alihan yang Anda terima hanya mencakup sesi ${labelSesiAlihan(transferHari.sesi)}. Sesi ${sesiAktifLabel} tidak dapat diisi dari alihan ini.`;
		return 'Input setoran tidak dapat dilakukan selama masa alihan.';
	}
	const alihanSaya = $derived(transfers.filter((item) => String(item.penerima_id) === String(user.orang_id) && item.status === 'Aktif' && item.mulai <= date && item.selesai >= date));
	const accessibleGroups = $derived.by(() => {
		if (!ownGroupOnly) return groups;
		const idAlihan = new Set(alihanSaya.map((item) => String(item.kelompok_id)));
		return groups.filter((group) => Number(group.aktif) !== 0 &&
			(String(group.muhaffidh_id) === String(user.orang_id) || idAlihan.has(String(group.id))));
	});
	const kelompokAktif = $derived(groups.find((group) => String(group.id) === String(groupId)) || null);
	const isKhotiminGroup = $derived(
		String(kelompokAktif?.program || '').toLowerCase() === 'khotimin' ||
		String(kelompokAktif?.jenis || '').toLowerCase() === 'khotimin'
	);
	const needsEditPermission = $derived(Boolean(date) && !bebasTanggal && date !== today);
	const izinEdit = $derived.by(() => {
		const row = editRequests.find((item) => String(item.kelompok_id) === String(groupId)
			&& item.tanggal === date && item.status === 'disetujui' && !item.selesai_at) || null;
		if (!row || !row.dibuka_at) return null;
		// Akses edit berakhir satu jam setelah tombol Edit ditekan.
		const batas = waktuBatasEdit(row);
		if (!batas || batas <= nowTick) return null;
		return row;
	});
	const permintaanMenunggu = $derived(editRequests.find((row) => String(row.kelompok_id) === String(groupId) && row.tanggal === date && row.status === 'diajukan') || null);
	const permintaanDitolak = $derived(editRequests.find((row) => String(row.kelompok_id) === String(groupId) && row.tanggal === date && row.status === 'ditolak') || null);
	const dateLocked = $derived(needsEditPermission && !izinEdit);
	const ownEditNotices = $derived(editRequests.filter((row) => {
		if (canApproveEdit || hiddenEditNoticeIds.includes(row.id)) return false;
		if (row.selesai_at) return false;
		// Notifikasi persetujuan cukup tampil sampai tombol Edit ditekan.
		if (row.status === 'disetujui' && row.dibuka_at) return false;
		return true;
	}).slice(0, 4));
	const activeSessions = $derived((sessionConfig?.katalog || []).filter((item: any) => Boolean(item.aktif)).sort((a: any, b: any) => a.urutan - b.urutan));
	const availableSessions = $derived(availableIds.map((id) => ({ id, nama: namaSesi(id) })));
	const incompleteStudents = $derived(isKhotiminGroup ? [] : rows.filter((row) => !Number(row.posisi_kini_k) || !Number(row.roling_posisi)));
	const belumPresensi = $derived(selectedSession ? rows.filter((row) => !Number(row[`absen_${selectedSession}`])) : []);
	const filteredRows = $derived(rows);
	const pageRows = $derived(filteredRows.slice((page - 1) * pageSize, page * pageSize));
	const pageCount = $derived(Math.max(1, Math.ceil(filteredRows.length / pageSize)));

	// Info perubahan tampil sebagai toast di kanan bawah dan hilang otomatis
	// setelah 5 detik. Berhasil (notice) hijau, gagal (error) merah.
	let toast = $state<{ type: 'success' | 'error'; text: string; detail?: string } | null>(null);
	let noticeDetail = $state('');

	$effect(() => {
		const pesan = errorMessage || notice;
		if (!pesan) return;
		toast = { type: errorMessage ? 'error' : 'success', text: pesan, detail: errorMessage ? '' : noticeDetail };
		const timer = setTimeout(() => {
			toast = null;
			errorMessage = '';
			notice = '';
			noticeDetail = '';
		}, 5000);
		return () => clearTimeout(timer);
	});

	onMount(() => {
		void init();
		const jam = setInterval(() => { nowTick = Date.now(); }, 1_000);
		return () => clearInterval(jam);
	});
	onDestroy(() => { for (const timer of noticeTimers) clearTimeout(timer); });

	function sembunyikanEditNotice(id: number) {
		if (!hiddenEditNoticeIds.includes(id)) hiddenEditNoticeIds = [...hiddenEditNoticeIds, id];
	}

	/** Pengajuan yang ditolak hanya tampil 5 detik, lalu kotak informasi hilang. */
	function jadwalkanSembunyiDitolak(rows: any[]) {
		for (const row of rows) {
			if (row.status !== 'ditolak' || scheduledRejectIds.has(row.id)) continue;
			scheduledRejectIds.add(row.id);
			noticeTimers.push(setTimeout(() => sembunyikanEditNotice(row.id), 5000));
		}
	}

	/** Buka langsung tanggal, kelompok, dan tabel setoran yang diizinkan untuk diedit. */
	async function editDariNotice(row: any) {
		sembunyikanEditNotice(row.id);
		// Catat bahwa notifikasi sudah dibuka agar tidak muncul lagi setelah reload.
		try { await api(`/operasional/permintaan-edit/${row.id}/buka`, { method: 'POST', body: {} }); }
		catch { /* Tetap lanjut membuka halaman edit. */ }
		await muatPermintaanEdit();
		date = String(row.tanggal);
		await muatSesi(date);
		if (row.kelompok_id) groupId = String(row.kelompok_id);
		kelompokTerakhir = groupId;
		selectedSession = row.sesi && availableIds.includes(String(row.sesi)) ? String(row.sesi) : '';
		if (selectedSession && groupId) {
			await muatSetoran();
			await tick();
			gulirKeDaftarSetoran();
			flashSetoran = false;
			await tick();
			flashSetoran = true;
			noticeTimers.push(setTimeout(() => { flashSetoran = false; }, 1800));
		}
	}

	/** Batas waktu akses edit: satu jam sejak tombol Edit ditekan. */
	function waktuBatasEdit(row: any) {
		const mulai = Date.parse(row?.dibuka_at || '');
		return Number.isFinite(mulai) ? mulai + 3_600_000 : 0;
	}

	/** Sisa waktu akses edit dalam format mm:ss. */
	function sisaWaktuIzin(row: any) {
		const batas = waktuBatasEdit(row);
		if (!batas) return '—';
		const sisa = batas - nowTick;
		if (sisa <= 0) return '00:00';
		const totalDetik = Math.floor(sisa / 1000);
		const menit = Math.floor(totalDetik / 60);
		const detik = totalDetik % 60;
		return `${String(menit).padStart(2, '0')}:${String(detik).padStart(2, '0')}`;
	}

	/** Tutup masa edit: notifikasi dan akses edit tanggal tersebut berakhir. */
	async function selesaikanEdit() {
		if (!izinEdit || editSelesaiBusy) return;
		editSelesaiBusy = true;
		errorMessage = '';
		try {
			await api(`/operasional/permintaan-edit/${izinEdit.id}/selesai`, { method: 'POST', body: {} });
			noticeDetail = `${formatTanggal(date)} · ${kelompokAktif?.nama || '—'}`;
			notice = 'Edit selesai. Akses edit untuk tanggal ini telah ditutup.';
			await muatPermintaanEdit();
			await muatSetoran();
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Edit belum dapat diselesaikan.';
		} finally { editSelesaiBusy = false; }
	}

	/**
	 * Gulir hanya wadah halaman setoran. `scrollIntoView` tidak dipakai karena
	 * ikut menggulir `.shell` yang ber-overflow tersembunyi sehingga topbar dan
	 * sidebar bergeser (layout tampak rusak).
	 */
	function gulirKeDaftarSetoran() {
		const target = document.getElementById('setoran-daftar-santri');
		const halaman = target?.closest('.halaman') as HTMLElement | null;
		if (!target || !halaman) return;
		const batasAtas = halaman.getBoundingClientRect().top;
		const posisi = target.getBoundingClientRect().top - batasAtas + halaman.scrollTop - 8;
		if (posisi > 0) halaman.scrollTo({ top: posisi, behavior: 'smooth' });
	}

	async function init() {
		loading = true; errorMessage = '';
		try {
			const kueri = halamanApp.url.searchParams;
			const qTanggal = String(kueri.get('tanggal') || '').trim();
			if (/^\d{4}-\d{2}-\d{2}$/.test(qTanggal) && (bebasTanggal || qTanggal <= today)) {
				date = qTanggal;
				tanggalValid = qTanggal;
			}
			const qKelompok = String(kueri.get('kelompok') || '').trim();
			const qSesi = String(kueri.get('sesi') || '').trim();
			void batasTahunAktif().then((batas) => { batasTanggal = batas; });
			[groups, transfers] = await Promise.all([api('/master/kelompok'), api('/master/alihan').catch(() => [])]);
			if (qKelompok && groups.some((group) => String(group.id) === qKelompok)) {
				groupId = qKelompok;
				kelompokTerakhir = qKelompok;
			}
			await Promise.all([muatPermintaanEdit(), muatSesi(date)]);
			if (qSesi && availableIds.includes(qSesi)) {
				selectedSession = qSesi;
				if (groupId) await muatSetoran();
			}
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Kelompok belum dapat dimuat.'; }
		finally { loading = false; }
	}

	/** Sesi aktif diambil per tanggal, sebelum kelompok dipilih. */
	async function muatSesi(tanggal = date) {
		errorMessage = '';
		try {
			const result = await api(`/operasional/sesi-aktif?tanggal=${encodeURIComponent(tanggal)}`);
			if (tanggal !== date) return;
			sessionConfig = result.config || sessionConfig;
			availableIds = Array.isArray(result.sesi_aktif) ? result.sesi_aktif : [];
			if (selectedSession && !availableIds.includes(selectedSession)) selectedSession = '';
		} catch (error) {
			availableIds = [];
			errorMessage = error instanceof Error ? error.message : 'Sesi aktif belum dapat dimuat.';
		} finally {
			if (tanggal === date) sesiTermuat = true;
		}
	}

	async function ubahTanggal() {
		// Muhaffidh tidak boleh memilih tanggal setelah hari ini (termasuk ketikan manual).
		if (date && !bebasTanggal && date > today) {
			date = tanggalValid;
			errorMessage = 'Tanggal setelah hari ini tidak dapat dipilih.';
			return;
		}
		if (date) tanggalValid = date;
		selectedSession = '';
		rows = [];
		inputStudent = null;
		page = 1;
		sesiTermuat = false;
		await muatSesi(date);
	}

	async function ubahSesi() {
		page = 1;
		inputStudent = null;
		errorMessage = '';
		if (!selectedSession) { rows = []; return; }
		if (ownGroupOnly && !groupId) {
			const milikSendiri = groups.find((group) => String(group.muhaffidh_id) === String(user.orang_id) && Number(group.aktif) !== 0);
			groupId = String(milikSendiri?.id || accessibleGroups[0]?.id || '');
		}
		if (groupId) {
			kelompokTerakhir = groupId;
			await muatSetoran();
		} else {
			rows = [];
		}
	}

	async function ubahKelompok() {
		page = 1;
		inputStudent = null;
		if (!selectedSession) return;
		// Mengganti kelompok setelah tabel dimuat mengosongkan sesi agar dipilih ulang.
		if (kelompokTerakhir && String(kelompokTerakhir) !== String(groupId)) {
			selectedSession = '';
			rows = [];
			kelompokTerakhir = groupId;
			return;
		}
		kelompokTerakhir = groupId;
		if (groupId) await muatSetoran();
	}

	async function muatSetoran() {
		if (!date || !groupId || !selectedSession) { rows = []; return; }
		if (ownGroupOnly && !accessibleGroups.some((group) => String(group.id) === String(groupId))) {
			groupId = String(accessibleGroups[0]?.id || '');
			if (!groupId) { rows = []; return; }
		}
		loading = true; errorMessage = '';
		inputStudent = null;
		try {
			const result = await api(`/operasional/setoran?tanggal=${encodeURIComponent(date)}&kelompok=${encodeURIComponent(groupId)}`);
			sessionConfig = result.config || sessionConfig;
			const hasilSesi = Array.isArray(result.sesi_aktif) ? result.sesi_aktif : availableIds;
			availableIds = hasilSesi;
			if (!hasilSesi.includes(selectedSession)) {
				selectedSession = '';
				rows = [];
				return;
			}
			rows = (result.santri || []).map((row: any) => {
				const next = { ...row };
				const khotimin = String(next.program_kelompok || '').toLowerCase() === 'khotimin' || String(next.jenis_kelompok || '').toLowerCase() === 'khotimin';
				next.hafalan_lama = Math.max(0, Number(row.hafalan_lama || 0));
				// Ziyadah 0 berarti tidak ada setoran; tabel menampilkannya sebagai "-".
				next.ziyadah = khotimin ? 0 : (row.ziyadah ?? 0);
				for (const sesi of sessionOrder) {
					if (!Number(row[`absen_${sesi}`])) next[`hadir_${sesi}`] = '';
					next[`ziyadah_${sesi}`] = khotimin ? 0 : (row[`ziyadah_${sesi}`] ?? 0);
					next[`murajaah_${sesi}`] = row[`murajaah_${sesi}`] || '';
				}
				return next;
			});
			// Siapkan nilai form data awal supaya pilihan Juz/Halaman terikat ke state
			// dan tidak hilang setelah dipilih.
			const nilaiAwal: Record<string, any> = {};
			for (const row of rows) {
				if (Number(row.posisi_kini_k) && Number(row.roling_posisi)) continue;
				const lama = initialValues[row.nis] || {};
				nilaiAwal[row.nis] = {
					posisi_juz: lama.posisi_juz ?? '',
					posisi_hal: lama.posisi_hal ?? '',
					rolling_juz: lama.rolling_juz ?? '',
					rolling_hal: lama.rolling_hal ?? ''
				};
			}
			initialValues = nilaiAwal;
			page = 1;
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Data setoran belum dapat dimuat.'; }
		finally { loading = false; }
	}

	async function muatPermintaanEdit() {
		try { editRequests = await api('/operasional/permintaan-edit?notifikasi=1'); jadwalkanSembunyiDitolak(editRequests); }
		catch { editRequests = []; }
	}

	function bukaAjukanEdit() {
		editReason = '';
		editDialogOpen = true;
	}

	async function kirimAjukanEdit(event: SubmitEvent) {
		event.preventDefault();
		if (editSaving || !editReason.trim()) return;
		editSaving = true;
		errorMessage = '';
		try {
			await api('/operasional/permintaan-edit', { method: 'POST', body: { tanggal: date, kelompok_id: groupId, sesi: selectedSession || null, alasan: editReason.trim() } });
			editDialogOpen = false;
			noticeDetail = '';
			notice = `Permintaan edit ${formatTanggal(date)} dikirim. Menunggu persetujuan admin.`;
			await muatPermintaanEdit();
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Permintaan edit belum dapat dikirim.';
		} finally { editSaving = false; }
	}

	function posisiHalaman(juz: unknown, halaman: unknown) {
		const j = Number(juz);
		const h = Number(halaman);
		if (!Number.isInteger(j) || !Number.isInteger(h) || h < 1 || h > 20) return 0;
		if (j === 30) return h;
		if (j >= 1 && j <= 29) return 21 + (j - 1) * 20 + (h - 1);
		return 0;
	}
	function formatPosisi(value: unknown) {
		const n = Math.min(Math.max(Math.round(Number(value) || 0), 0), 600);
		if (!n) return '—';
		if (n <= 20) return `30.${String(n).padStart(2, '0')}`;
		const rest = n - 20;
		const juz = Math.min(29, Math.floor((rest - 1) / 20) + 1);
		const halaman = juz === 29 && rest > 580 ? 20 : ((rest - 1) % 20) + 1;
		return `${juz}.${String(halaman).padStart(2, '0')}`;
	}
	function namaSesi(id: string) { return activeSessions.find((item: any) => item.id === id)?.nama || sessionNames[id] || id; }

	/**
	 * Acuan Hafalan Lama untuk satu sesi.
	 * Pagi memakai posisi awal hari (hafalan baru sesi terakhir hari sebelumnya),
	 * Sore memakai hafalan baru Pagi, Malam memakai hafalan baru Sore.
	 * Bila sesi prasyarat belum tercatat, acuan dianggap belum tersedia.
	 */
	function acuanSesi(row: any, sesi: string) {
		const awal = Math.max(0, Number(row.posisi_awal_hari ?? row.hafalan_lama ?? 0));
		const index = sessionOrder.indexOf(sesi);
		if (index < 0) return { ada: false, posisi: 0 };
		if (index === 0) return { ada: Number(row.pagi_tersedia) === 1, posisi: awal };
		let posisi = awal;
		for (let i = 0; i < index; i++) {
			const id = sessionOrder[i];
			if (!Number(row[`absen_${id}`])) return { ada: false, posisi };
			posisi += isKhotiminGroup ? 0 : Number(row[`ziyadah_${id}`] || 0);
		}
		return { ada: awal > 0, posisi };
	}

	/** Posisi dasar perhitungan ziyadah sesi ini (posisi awal hari + ziyadah sesi sebelumnya). */
	function basisSesi(row: any, sesi: string) {
		const awal = Math.max(0, Number(row.posisi_awal_hari ?? 0));
		const index = sessionOrder.indexOf(sesi);
		let posisi = awal;
		if (!isKhotiminGroup) {
			for (let i = 0; i < index; i++) posisi += Number(row[`ziyadah_${sessionOrder[i]}`] || 0);
		}
		return posisi;
	}

	function labelPresensi(row: any, id: string) {
		if (!Number(row[`absen_${id}`])) return 'Belum';
		return row[`hadir_${id}`] || 'Belum';
	}
	function tonePresensi(nilai: string): Tone {
		if (nilai === 'H') return 'green';
		if (nilai === 'A') return 'red';
		if (nilai === 'S') return 'blue';
		if (nilai === 'I') return 'amber';
		if (nilai === 'Belum') return 'red';
		return 'neutral';
	}
	function namaSesiSebelum(sesi: string) {
		const index = sessionOrder.indexOf(sesi);
		if (index <= 0) return '';
		return namaSesi(sessionOrder[index - 1]);
	}

	function bukaInput(row: any) {
		if (alihanMemblokir) { errorMessage = pesanAlihanBlokir(); return; }
		if (dateLocked) { errorMessage = `Tanggal ${formatTanggal(date)} terkunci. Ajukan edit dan tunggu persetujuan admin.`; return; }
		if (!selectedSession) { errorMessage = 'Pilih sesi terlebih dahulu.'; return; }
		inputError = '';
		const sesi = selectedSession;
		const sudah = Number(row[`absen_${sesi}`]) === 1;
		inputRef = acuanSesi(row, sesi);
		inputSesi = sesi;
		const ziyadahTersimpan = Number(row[`ziyadah_${sesi}`]);
		const rentang = uraikanRentangMurojaah(row[`murajaah_${sesi}`] || '');
		inputForm = {
			hadir: sudah ? (row[`hadir_${sesi}`] || 'H') : '',
			ziyadah: sudah && ziyadahTersimpan > 0 ? String(ziyadahTersimpan) : '',
			murajaahJuzAwal: rentang.juzAwal,
			murajaahHalAwal: rentang.halAwal,
			murajaahJuzAkhir: rentang.juzAkhir,
			murajaahHalAkhir: rentang.halAkhir
		};
		inputStudent = row;
	}

	function tutupInput() {
		if (inputSaving) return;
		inputStudent = null;
		inputForm = inputBarisKosong();
		inputError = '';
	}

	// Ziyadah tidak wajib. Kosong (atau 0) berarti tidak ada setoran ziyadah,
	// sehingga disimpan null dan ditampilkan sebagai "-", bukan 0 halaman.
	function bacaZiyadah() {
		const teks = String(inputForm.ziyadah ?? '').trim();
		if (teks === '') return { nilai: null };
		const nilai = Number(teks);
		if (!Number.isFinite(nilai) || !Number.isInteger(nilai) || nilai < 0) return null;
		return { nilai: nilai > 0 ? nilai : null };
	}

	async function simpanInput(event: SubmitEvent) {
		event.preventDefault();
		if (!inputStudent || inputSaving) return;
		const student = inputStudent;
		const sesi = inputSesi;
		inputError = '';
		try {
			if (!attendance.includes(inputForm.hadir)) throw new Error(`Pilih presensi sesi ${namaSesi(sesi)} untuk ${student.nama}.`);
			const rentang = gabungRentangMurojaah(
				inputForm.murajaahJuzAwal,
				inputForm.murajaahHalAwal,
				inputForm.murajaahJuzAkhir,
				inputForm.murajaahHalAkhir
			);
			if (rentang.galat) throw new Error(rentang.galat);
			const murajaah = rentang.teks;
			const murajaahGalat = pesanRentangMurojaah(murajaah, Number(student.posisi_kini_k || 0));
			if (murajaahGalat) throw new Error(murajaahGalat);
			let ziyadah: number | null = null;
			if (!isKhotiminGroup) {
				const hasil = bacaZiyadah();
				if (!hasil) throw new Error('Ziyadah harus bilangan bulat positif, atau dikosongkan.');
				ziyadah = hasil.nilai;
				if (ziyadah !== null && inputForm.hadir !== 'H')
					throw new Error('Presensi bukan H, tetapi ziyadah masih lebih dari 0. Ziyadah hanya boleh bila hadir (H).');
			}
			inputSaving = true;
			await api('/operasional/setoran/satu', { method: 'POST', body: {
				tanggal: date,
				nis: student.nis,
				kelompok_id: groupId,
				sesi,
				hadir: inputForm.hadir,
				ziyadah: isKhotiminGroup ? 0 : (ziyadah ?? 0),
				murajaah
			} });
			const rincian = [`Presensi: ${labelHadir[inputForm.hadir] || inputForm.hadir}`];
			if (!isKhotiminGroup && ziyadah !== null && ziyadah > 0) rincian.push(`Ziyadah: ${ziyadah} halaman`);
			if (murajaah) rincian.push(`Muroja'ah: ${murajaah}`);
			noticeDetail = rincian.join(' · ');
			notice = `Setoran ${student.nama} · ${formatTanggal(date)} · sesi ${namaSesi(sesi)} tersimpan.`;
			inputStudent = null;
			await muatSetoran();
		} catch (error) {
			inputError = error instanceof Error ? error.message : 'Setoran belum dapat disimpan.';
		} finally { inputSaving = false; }
	}

	async function simpanDataAwal(student: any) {
		if (alihanMemblokir) { errorMessage = pesanAlihanBlokir(); return; }
		if (dateLocked) { errorMessage = `Tanggal ${formatTanggal(date)} terkunci. Ajukan edit dan tunggu persetujuan admin.`; return; }
		const values = initialValues[student.nis] || {};
		const perluPosisi = !Number(student.posisi_kini_k);
		const perluRoling = !Number(student.roling_posisi);
		const posisi = perluPosisi ? posisiHalaman(values.posisi_juz, values.posisi_hal) : 0;
		const roling = perluRoling ? posisiHalaman(values.rolling_juz, values.rolling_hal) : 0;
		if (perluPosisi && !posisi) { errorMessage = `Pilih juz dan halaman hafalan akhir untuk ${student.nama}.`; return; }
		if (perluRoling && !roling) { errorMessage = `Pilih juz dan halaman roling awal untuk ${student.nama}.`; return; }
		saving = student.nis; errorMessage = '';
		try {
			if (perluPosisi) await api(`/santri/${encodeURIComponent(student.nis)}`, { method: 'PUT', body: { posisi_awal_k: posisi, posisi_kini_k: posisi } });
			if (perluRoling) await api('/operasional/roling', { method: 'POST', body: { nis: student.nis, tanggal: date, posisi_dari: roling, posisi_sampai: roling, hasil: 'Awal', kelancaran: 'A', fashohah: 'A', tajwid: 'A', catatan: 'Data awal' } });
			const rincian = [];
			if (perluPosisi) rincian.push(`Hafalan akhir: ${formatPosisi(posisi)}`);
			if (perluRoling) rincian.push(`Rolling awal: ${formatPosisi(roling)}`);
			noticeDetail = rincian.join(' · ');
			notice = `Data awal ${student.nama} tersimpan.`; await muatSetoran();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Data awal belum dapat disimpan.'; }
		finally { saving = ''; }
	}
</script>

<div class="mb-5"><h2 class="text-xl font-semibold text-white">Setoran Harian</h2><p class="mt-1 text-sm text-white">Pilih tanggal, kelompok, dan sesi. Tabel menampilkan data santri; input setoran dilakukan lewat tombol Input pada setiap baris.</p></div>
{#if toast}
	<div
		class="setoran-toast"
		class:setoran-toast--success={toast.type === 'success'}
		class:setoran-toast--error={toast.type === 'error'}
		role={toast.type === 'error' ? 'alert' : 'status'}
		in:fly={{ x: 24, duration: 220 }}
		out:fade={{ duration: 180 }}
	>
		<span class="setoran-toast-icon" aria-hidden="true">{toast.type === 'success' ? '✓' : '!'}</span>
		<div class="setoran-toast-body">
			<p class="setoran-toast-title">{toast.type === 'success' ? 'Berhasil' : 'Gagal'}</p>
			<p class="setoran-toast-text">{toast.text}</p>
			{#if toast.detail}<p class="setoran-toast-detail">{toast.detail}</p>{/if}
		</div>
	</div>
{/if}

{#if !canApproveEdit && ownEditNotices.length}
	<div class="mb-4 grid gap-2">
		{#each ownEditNotices as row}
			{@const disetujui = row.status === 'disetujui'}
			{@const ditolak = row.status === 'ditolak'}
			<div class={`edit-notice ${disetujui ? 'is-approved' : ditolak ? 'is-rejected' : 'is-pending'}`} role="status">
				<span class="edit-notice-icon" aria-hidden="true">{disetujui ? '✓' : ditolak ? '!' : '…'}</span>
				<div class="edit-notice-copy">
					<p class="edit-notice-title">{disetujui ? 'Permintaan edit disetujui' : ditolak ? 'Permintaan edit ditolak' : 'Menunggu persetujuan admin'}</p>
					<p class="edit-notice-detail">{formatTanggal(row.tanggal)}{row.sesi ? ` · Sesi ${namaSesi(row.sesi)}` : ''} · {row.nama_kelompok || row.kode_kelompok || '—'}{row.diputuskan_oleh ? ` · oleh ${row.diputuskan_oleh}` : ''}</p>
					<p class="edit-notice-reason">Alasan: {row.alasan}{row.catatan ? ` · Catatan admin: ${row.catatan}` : ''}</p>
				</div>
				{#if disetujui}
					<Button size="sm" onclick={() => editDariNotice(row)}>Edit</Button>
				{/if}
			</div>
		{/each}
	</div>
{/if}

<section class="mb-4 grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
	<label class="text-sm font-medium">Tanggal
		<DateField bind:value={date} min={batasTanggal?.min} max={ownGroupOnly ? today : batasTanggal?.max} onchange={ubahTanggal} />
	</label>
	{#if selectedSession}
		<label class="text-sm font-medium">Kelompok
			{#if ownGroupOnly}
				{#if accessibleGroups.length > 1}
					<div class="mt-1.5"><GroupPicker bind:value={groupId} groups={accessibleGroups} onchange={ubahKelompok} /></div>
				{:else}
					<span
						class="setoran-group-static mt-1.5"
						title={kelompokAktif ? `${kelompokAktif.nama || kelompokAktif.kode || '—'} - ${kelompokAktif.nama_muhaffidh || 'Belum ada muhaffidh'}` : 'Kelompok Anda belum ditemukan'}
					>{#if kelompokAktif}{kelompokAktif.nama || kelompokAktif.kode || '—'} - {kelompokAktif.nama_muhaffidh || 'Belum ada muhaffidh'}{:else}Kelompok Anda belum ditemukan{/if}</span>
				{/if}
			{:else}
				<div class="mt-1.5"><GroupPicker bind:value={groupId} groups={groups} onchange={ubahKelompok} /></div>
			{/if}
		</label>
	{/if}
	<label class="text-sm font-medium">Sesi
		<select bind:value={selectedSession} onchange={ubahSesi} disabled={!availableSessions.length} class="field mt-1.5" class:is-placeholder={!selectedSession}>
			{#if !availableSessions.length}
				<option value="">Tidak ada sesi</option>
			{:else}
				<option value="" disabled>Pilih sesi</option>
				{#each availableSessions as s}<option value={s.id}>{s.nama}</option>{/each}
			{/if}
		</select>
	</label>
</section>
{#if ownGroupOnly && alihanSaya.length}
	<p class="-mt-2 mb-4 text-xs font-medium text-emerald-700">Termasuk {alihanSaya.length} kelompok alihan yang Anda terima pada tanggal ini. Input mengikuti sesi yang dialihkan.</p>
{/if}

{#if needsEditPermission}
	{#if izinEdit}
		<div class="edit-aktif mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
			<div>
				<strong>Edit disetujui.</strong> Perubahan setoran tanggal {formatTanggal(date)} sudah diizinkan{izinEdit.diputuskan_oleh ? ` oleh ${izinEdit.diputuskan_oleh}` : ''}.
				<p class="mt-1 text-xs opacity-80">Sisa waktu edit: <strong class="edit-countdown" role="timer" aria-live="polite">{sisaWaktuIzin(izinEdit)}</strong>. Akses ditutup otomatis satu jam setelah tombol Edit ditekan; setelah itu ajukan izin edit baru untuk mengubah data lagi.</p>
			</div>
		</div>
	{:else if permintaanMenunggu}
		<div class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"><strong>Menunggu persetujuan admin.</strong> Permintaan edit tanggal {formatTanggal(date)} diajukan {formatTanggalSingkat(permintaanMenunggu.created_at)}. Alasan: {permintaanMenunggu.alasan}</div>
	{:else}
		<div class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
			<div class="flex flex-wrap items-start justify-between gap-3">
				<div>
					<strong>Tanggal ini sudah lewat.</strong>
					<p class="mt-1">Muhaffidh hanya dapat mengisi setoran hari ini ({formatTanggal(today)}). Minta izin admin untuk mengedit tanggal {formatTanggal(date)}.</p>
					{#if permintaanDitolak}<p class="mt-1 text-rose-800">Permintaan sebelumnya ditolak: {permintaanDitolak.catatan || 'tanpa catatan'}.</p>{/if}
				</div>
				<Button size="sm" onclick={bukaAjukanEdit}>Ajukan edit</Button>
			</div>
		</div>
	{/if}
{/if}

{#if editDialogOpen}
	<div role="dialog" aria-modal="true" aria-label="Ajukan edit setoran" tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4">
		<form onsubmit={kirimAjukanEdit} class="dialog-panel w-full max-w-lg rounded-2xl bg-white p-5">
			<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => (editDialogOpen = false)}>×</button>
			<h3 class="text-lg font-semibold text-ink">Ajukan edit setoran</h3>
			<p class="mt-2 text-sm text-muted">Tanggal <strong class="text-ink">{formatTanggal(date)}</strong> · {kelompokAktif?.nama || '—'}</p>
			<label class="mt-4 block text-sm font-medium">Alasan pengajuan<textarea bind:value={editReason} required rows="3" placeholder="mis. lupa mencatat setoran karena sesi terlewat" class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5"></textarea></label>
			<div class="mt-4 flex justify-end gap-2"><Button type="button" variant="secondary" onclick={() => (editDialogOpen = false)} disabled={editSaving}>Batal</Button><Button type="submit" disabled={editSaving || !editReason.trim()}>{editSaving ? 'Mengirim…' : 'Kirim permintaan'}</Button></div>
		</form>
	</div>
{/if}

{#if inputStudent}
	<div role="dialog" aria-modal="true" aria-label={`Input setoran ${inputStudent.nama}`} tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4">
		<form onsubmit={simpanInput} class="dialog-panel setoran-dialog max-h-[90dvh] w-full max-w-xl overflow-auto rounded-2xl bg-white p-5">
			<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={tutupInput} disabled={inputSaving}>×</button>
			<div class="setoran-head">
				<p class="setoran-eyebrow">Setoran harian</p>
				<h3 class="text-lg font-semibold text-ink">Input setoran · Sesi {namaSesi(inputSesi)}</h3>
				<p class="mt-1 text-sm font-medium text-ink">{inputStudent.nama} · {inputStudent.nis} · {inputStudent.kelas || '—'}</p>
				<p class="mt-0.5 text-xs text-muted">{formatTanggal(date)} · {kelompokAktif?.nama || '—'}</p>
			</div>

			<div class="setoran-info">
				<div class="setoran-summary setoran-summary--leaf">
					<p class="setoran-summary-label">Hafalan lama</p>
					{#if isKhotiminGroup}
						<p class="setoran-summary-value is-muted">-</p>
						<p class="setoran-summary-note">Tidak berlaku</p>
					{:else if inputRef.ada && inputRef.posisi > 0}
						<p class="setoran-summary-value">{formatPosisi(inputRef.posisi)}</p>
						<p class="setoran-summary-note">{inputSesi === 'pagi' ? 'Data hafalan terakhir' : `Dari sesi ${namaSesiSebelum(inputSesi)}`}</p>
					{:else}
						<p class="setoran-summary-value is-muted">Belum tersedia</p>
						<p class="setoran-summary-note">Acuan belum tercatat</p>
					{/if}
				</div>
				<div class="setoran-summary setoran-summary--leaf">
					<p class="setoran-summary-label">Hafalan baru</p>
					{#if isKhotiminGroup}
						<p class="setoran-summary-value is-muted">-</p>
						<p class="setoran-summary-note">Tidak berlaku</p>
					{:else}
						<p class="setoran-summary-value">{formatPosisi(basisSesi(inputStudent, inputSesi) + Math.max(0, Number(inputForm.ziyadah) || 0))}</p>
						<p class="setoran-summary-note">Setelah ziyadah sesi ini</p>
					{/if}
				</div>
				<div class="setoran-summary">
					<p class="setoran-summary-label">Rolling terbaru</p>
					{#if Number(inputStudent.roling_posisi)}
						<p class="setoran-summary-value">{formatPosisi(inputStudent.roling_posisi)}</p>
						<p class="setoran-summary-note">Input Mursyid · hanya lihat</p>
					{:else}
						<p class="setoran-summary-value is-muted">-</p>
						<p class="setoran-summary-note">Belum ada rolling</p>
					{/if}
				</div>
			</div>
			{#if !isKhotiminGroup && !inputRef.ada}
				<p class="mt-2 text-[11px] leading-4 text-muted">Acuan sesi sebelumnya belum tercatat. Hafalan baru dihitung dari posisi terkini {formatPosisi(basisSesi(inputStudent, inputSesi))}.</p>
			{/if}

			{#if inputError}<div role="alert" class="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{inputError}</div>{/if}
			{#if isKhotiminGroup}<p class="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">Kelompok Khatimin: cukup isi presensi dan muroja'ah; ziyadah tidak diwajibkan.</p>{/if}

			<div class="mt-4 grid gap-4 sm:grid-cols-2">
				<!-- Memakai div, bukan label: klik di teks/keterangan tidak boleh mengaktifkan kolom isian. -->
				<div class="setoran-label">
					<span id="setoran-presensi-label">Presensi</span>
					<select required bind:value={inputForm.hadir} class="field setoran-field" aria-labelledby="setoran-presensi-label">
						<option value="">Pilih presensi</option>
						<option value="H">H · Hadir</option>
						<option value="A">A · Alpa</option>
						<option value="I">I · Izin</option>
						<option value="S">S · Sakit</option>
					</select>
				</div>
				{#if isKhotiminGroup}
					<div class="setoran-label">
						<span id="setoran-ziyadah-label">Ziyadah</span>
						<input value="-" disabled class="field setoran-field" aria-labelledby="setoran-ziyadah-label" />
						<span class="setoran-hint">Tidak berlaku untuk kelompok Khatimin.</span>
					</div>
				{:else}
					<div class="setoran-label">
						<span id="setoran-ziyadah-label">Ziyadah (halaman)</span>
						<input type="number" min="0" step="1" inputmode="numeric" bind:value={inputForm.ziyadah} placeholder="-" class="field setoran-field" aria-labelledby="setoran-ziyadah-label" />
						<span class="setoran-hint">Kosongkan bila tidak ada setoran; ditampilkan sebagai -.</span>
					</div>
				{/if}
				<div class="setoran-label sm:col-span-2">
					<span id="setoran-murajaah-label">Muroja'ah</span>
					<div class="setoran-rentang" role="group" aria-labelledby="setoran-murajaah-label">
						<div class="setoran-rentang-sisi">
							<span id="setoran-murojaah-awal" class="setoran-rentang-judul">Awal</span>
							<div class="setoran-rentang-isian">
								<div class="setoran-rentang-kolom">
									<span id="setoran-murojaah-juz-awal" class="setoran-rentang-sub">Juz</span>
									<select bind:value={inputForm.murajaahJuzAwal} class="field setoran-field setoran-rentang-field" aria-labelledby="setoran-murojaah-awal setoran-murojaah-juz-awal">
										<option value="">-</option>
										{#each pilihanJuz as juz}<option value={String(juz)}>{juz}</option>{/each}
									</select>
								</div>
								<div class="setoran-rentang-kolom">
									<span id="setoran-murojaah-hal-awal" class="setoran-rentang-sub">Halaman</span>
									<select bind:value={inputForm.murajaahHalAwal} class="field setoran-field setoran-rentang-field" aria-labelledby="setoran-murojaah-awal setoran-murojaah-hal-awal">
										<option value="">-</option>
										{#each pilihanHalaman as halaman}<option value={String(halaman)}>{String(halaman).padStart(2, '0')}</option>{/each}
									</select>
								</div>
							</div>
						</div>
						<span class="setoran-rentang-dash" aria-hidden="true">–</span>
						<div class="setoran-rentang-sisi">
							<span id="setoran-murojaah-akhir" class="setoran-rentang-judul">Akhir</span>
							<div class="setoran-rentang-isian">
								<div class="setoran-rentang-kolom">
									<span id="setoran-murojaah-juz-akhir" class="setoran-rentang-sub">Juz</span>
									<select bind:value={inputForm.murajaahJuzAkhir} class="field setoran-field setoran-rentang-field" aria-labelledby="setoran-murojaah-akhir setoran-murojaah-juz-akhir">
										<option value="">-</option>
										{#each pilihanJuz as juz}<option value={String(juz)}>{juz}</option>{/each}
									</select>
								</div>
								<div class="setoran-rentang-kolom">
									<span id="setoran-murojaah-hal-akhir" class="setoran-rentang-sub">Halaman</span>
									<select bind:value={inputForm.murajaahHalAkhir} class="field setoran-field setoran-rentang-field" aria-labelledby="setoran-murojaah-akhir setoran-murojaah-hal-akhir">
										<option value="">-</option>
										{#each pilihanHalaman as halaman}<option value={String(halaman)}>{String(halaman).padStart(2, '0')}</option>{/each}
									</select>
								</div>
							</div>
						</div>
					</div>
					<span class="setoran-hint">Kosongkan semua kotak bila tidak ada setoran; ditampilkan sebagai -.</span>
				</div>
			</div>

			<p class="setoran-note"><strong>Presensi saja boleh disimpan.</strong> Ziyadah dan muroja'ah boleh dikosongkan. Bila target mingguan tidak terpenuhi, kekurangan tersebut tetap tercatat pada Rekap BMTK.</p>

			<div class="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
				<Button type="button" variant="secondary" onclick={tutupInput} disabled={inputSaving}>Batal</Button>
				<Button type="submit" disabled={inputSaving || !attendance.includes(inputForm.hadir)}>{inputSaving ? 'Menyimpan…' : 'Simpan setoran'}</Button>
			</div>
		</form>
	</div>
{/if}

{#if transferHari}
	<div class={`mb-4 rounded-xl border px-4 py-3 text-sm ${transferSaya ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-950'}`}>
		{#if transferSaya}
			Anda menerima alihan kelompok ini untuk sesi <strong>{labelSesiAlihan(transferHari.sesi)}</strong> sampai {formatTanggalSingkat(transferHari.selesai)}. Input sesi tersebut dapat dilakukan.
		{:else if groupSendiri}
			Kelompok ini dialihkan{transferHari.nama_penerima ? ` kepada ${transferHari.nama_penerima}` : ''} untuk sesi <strong>{labelSesiAlihan(transferHari.sesi)}</strong> sampai {formatTanggalSingkat(transferHari.selesai)}.
			{#if alihanMemblokir}
				Input sesi {sesiAktifLabel} tidak dapat dilakukan selama masa alihan.
			{:else}
				Sesi {sesiAktifLabel} tetap dapat Anda isi.
			{/if}
		{:else}
			Alihan untuk kelompok ini hanya mencakup sesi <strong>{labelSesiAlihan(transferHari.sesi)}</strong> sampai {formatTanggalSingkat(transferHari.selesai)}. Sesi {sesiAktifLabel} tidak dapat diisi dari alihan ini.
		{/if}
	</div>
{/if}

{#if !sesiTermuat || (loading && Boolean(selectedSession))}
	<section class="rounded-2xl border border-line bg-white p-5"><SkeletonTabel baris={6} kolom={7} /></section>
{:else if !availableSessions.length}
	<section class="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950"><h3 class="font-semibold">Tidak ada sesi aktif untuk tanggal ini</h3><p class="mt-1">Periksa kalender tanggal {formatTanggal(date)} atau pengaturan sesi Tasmi'.</p></section>
{:else if !selectedSession}
	<section class="rounded-2xl border border-line bg-white">
		<div class="setoran-empty">
			<strong>Pilih sesi untuk menampilkan setoran.</strong>
			<p>Pilih sesi terlebih dahulu. Setelah itu kolom kelompok muncul dan tabel setoran dapat ditampilkan.</p>
		</div>
	</section>
{:else if !groupId}
	<section class="rounded-2xl border border-line bg-white">
		<div class="setoran-empty">
			<strong>Pilih kelompok untuk menampilkan setoran.</strong>
			<p>Kolom kelompok menampilkan seluruh santri satu kelompok. Pilih kelompok terlebih dahulu untuk mulai mengisi setoran harian.</p>
		</div>
	</section>
{:else if incompleteStudents.length}
	<section class="data-awal">
		<header class="data-awal-head">
			<div>
				<h3>Lengkapi data awal santri</h3>
				<p>Hafalan akhir dan roling awal wajib diisi sebelum setoran harian dapat dimulai.</p>
			</div>
			<span class="data-awal-pill">{incompleteStudents.length} santri</span>
		</header>
		<div class="data-awal-list">
			{#each incompleteStudents as student}
				<div class="data-awal-row">
					<div class="data-awal-ident">
						<p class="data-awal-name">{student.nama}</p>
						<p class="data-awal-meta">{student.nis} · {student.kelas || '—'}</p>
					</div>
					<div class="data-awal-block">
						<span class="data-awal-label">Hafalan akhir</span>
						{#if Number(student.posisi_kini_k)}
							<span class="data-awal-static">{formatPosisi(student.posisi_kini_k)}</span>
						{:else}
							<div class="data-awal-pair">
								<select aria-label={`Juz hafalan akhir ${student.nama}`} bind:value={initialValues[student.nis].posisi_juz} class="data-awal-select">
									<option value="">Juz</option>
									{#each Array.from({ length: 30 }, (_, index) => String(index + 1)) as juz}<option value={juz}>{juz}</option>{/each}
								</select>
								<select aria-label={`Halaman hafalan akhir ${student.nama}`} bind:value={initialValues[student.nis].posisi_hal} class="data-awal-select">
									<option value="">Hal</option>
									{#each Array.from({ length: 20 }, (_, index) => String(index + 1)) as halaman}<option value={halaman}>{halaman}</option>{/each}
								</select>
							</div>
						{/if}
					</div>
					<div class="data-awal-block">
						<span class="data-awal-label">Rolling awal</span>
						{#if Number(student.roling_posisi)}
							<span class="data-awal-static">{formatPosisi(student.roling_posisi)}</span>
						{:else}
							<div class="data-awal-pair">
								<select aria-label={`Juz rolling awal ${student.nama}`} bind:value={initialValues[student.nis].rolling_juz} class="data-awal-select">
									<option value="">Juz</option>
									{#each Array.from({ length: 30 }, (_, index) => String(index + 1)) as juz}<option value={juz}>{juz}</option>{/each}
								</select>
								<select aria-label={`Halaman rolling awal ${student.nama}`} bind:value={initialValues[student.nis].rolling_hal} class="data-awal-select">
									<option value="">Hal</option>
									{#each ['1', '5', '10', '15', '20'] as halaman}<option value={halaman}>{halaman}</option>{/each}
								</select>
							</div>
						{/if}
					</div>
					<div class="data-awal-action">
						<Button size="sm" onclick={() => simpanDataAwal(student)} disabled={saving === student.nis || alihanMemblokir || dateLocked}>{saving === student.nis ? 'Menyimpan…' : 'Simpan'}</Button>
					</div>
				</div>
			{/each}
		</div>
	</section>
{:else}
	<section id="setoran-daftar-santri" class="overflow-hidden rounded-2xl border border-line bg-white" class:edit-target-flash={flashSetoran}>
		<div class="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
			<div>
				<h3 class="font-semibold text-ink">Daftar santri · {filteredRows.length}</h3>
				<p class="mt-1 text-xs text-muted">
					{#if isKhotiminGroup}<span class="font-semibold text-leaf">Kelompok Khatimin</span> · cukup isi presensi dan muroja'ah; ziyadah tidak diwajibkan.
					{:else}Sesi dipilih: <strong class="text-ink">{namaSesi(selectedSession)}</strong>. Muhaffidh mengisi presensi, ziyadah, dan muroja'ah; rolling berasal dari input Mursyid dan hanya ditampilkan.{/if}
				</p>
			</div>
			<div class="setoran-head-right">
				{#if belumPresensi.length}
					<p class="presensi-warning-text" role="status">{belumPresensi.length} santri belum diisi presensinya.</p>
				{/if}
				{#if izinEdit}
					<span class="edit-countdown-inline" role="timer" aria-live="polite">Sisa edit {sisaWaktuIzin(izinEdit)}</span>
					<Button size="sm" class="is-green" onclick={selesaikanEdit} disabled={editSelesaiBusy}>{editSelesaiBusy ? 'Menyelesaikan…' : 'Edit selesai'}</Button>
				{/if}
			</div>
		</div>
		<div class="overflow-x-auto" use:paginasiDinamis={{ onSize: (n: number) => { pageSize = n; if (page > pageCount) page = pageCount; }, data: filteredRows.length }}>
			<table class="w-full min-w-[1160px] text-left text-sm">
				<thead class="bg-cream text-xs uppercase text-muted">
					<tr>
						<th class="w-14 px-3 py-3 text-center font-semibold">No</th>
						<th class="px-3 py-3 font-semibold">NIS</th>
						<th class="px-3 py-3 font-semibold">Nama</th>
						<th class="px-3 py-3 font-semibold">Kelas</th>
						<th class="px-3 py-3 font-semibold">Presensi</th>
						<th class="px-3 py-3 font-semibold">Hafalan Lama</th>
						<th class="px-3 py-3 font-semibold">Ziyadah</th>
						<th class="px-3 py-3 font-semibold">Muroja'ah</th>
						<th class="px-3 py-3 font-semibold">Rolling</th>
						<th class="w-24 px-3 py-3 text-center font-semibold">Aksi</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-line">
					{#each pageRows as row, index}
						<tr>
							<td class="px-3 py-3 text-center text-muted" data-label="No">{(page - 1) * pageSize + index + 1}</td>
							<td class="whitespace-nowrap px-3 py-3 font-medium text-ink" data-label="NIS">{row.nis}</td>
							<td class="px-3 py-3" data-label="Nama"><div class="font-medium text-ink">{row.nama}</div></td>
							<td class="whitespace-nowrap px-3 py-3 text-muted" data-label="Kelas">{row.kelas || '—'}</td>
							<td class="px-3 py-3" data-label="Presensi">
								{#if !Number(row[`absen_${selectedSession}`])}
									<StatusBadge value="Wajib diisi" tone="red" />
								{:else}
									<StatusBadge value={labelPresensi(row, selectedSession)} tone={tonePresensi(labelPresensi(row, selectedSession))} />
								{/if}
							</td>
							<td class="whitespace-nowrap px-3 py-3 font-medium text-ink" data-label="Hafalan Lama">
								{#if isKhotiminGroup}—
								{:else if acuanSesi(row, selectedSession).ada && acuanSesi(row, selectedSession).posisi > 0}{formatPosisi(acuanSesi(row, selectedSession).posisi)}
								{:else}<span class="text-xs italic text-muted">Belum tersedia</span>{/if}
							</td>
							<td class="whitespace-nowrap px-3 py-3 font-medium text-ink" data-label="Ziyadah">
								{#if isKhotiminGroup || !Number(row[`absen_${selectedSession}`])}—
								{:else if !Number(row[`ziyadah_${selectedSession}`])}<span class="text-muted">-</span>
								{:else}{formatPosisi(basisSesi(row, selectedSession) + Number(row[`ziyadah_${selectedSession}`]))}{/if}
							</td>
							<td class="px-3 py-3" data-label="Muroja'ah">
								{#if Number(row[`absen_${selectedSession}`]) && String(row[`murajaah_${selectedSession}`] || '').trim()}
									<span class="whitespace-nowrap text-xs font-medium text-ink">{String(row[`murajaah_${selectedSession}`]).trim()}</span>
								{:else}<span class="text-muted">—</span>{/if}
							</td>
							<td class="px-3 py-3 align-top" data-label="Rolling">
								{#if Number(row.roling_posisi)}
									<div class="whitespace-nowrap text-[11px] font-medium text-ink" title="Rolling terbaru">{formatPosisi(row.roling_posisi)}</div>
								{:else}<span class="text-muted">-</span>{/if}
							</td>
							<td class="px-3 py-3 text-center" data-label="Aksi">
								<Button size="sm" variant="secondary" class={Number(row[`absen_${selectedSession}`]) ? 'is-changed' : ''} onclick={() => bukaInput(row)} disabled={dateLocked || alihanMemblokir || !selectedSession}>{Number(row[`absen_${selectedSession}`]) ? 'Edit' : 'Input'}</Button>
							</td>
						</tr>
					{:else}
						<tr><td colspan="10" class="p-8 text-center text-muted">{rows.length ? 'Tidak ada santri yang cocok dengan pencarian/filter.' : 'Belum ada santri di kelompok ini.'}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		{#if pageCount > 1}
			<div data-paginasi class="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted"><span>Menampilkan {filteredRows.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filteredRows.length)} dari {filteredRows.length} santri</span><div class="flex items-center gap-2"><button type="button" disabled={page <= 1} onclick={() => page--} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Sebelumnya</button><span class="pagination-active" aria-current="page">Halaman {page}/{pageCount}</span><button type="button" disabled={page >= pageCount} onclick={() => page++} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Berikutnya</button></div></div>
		{/if}
	</section>
{/if}

<style>
	/* Kolom kelompok muhaffidh: satu baris ringkas seperti picker kelompok super admin. */
	.setoran-group-static {
		box-sizing: border-box;
		display: block;
		width: 100%;
		height: var(--ds-control-height, 38px);
		overflow: hidden;
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-control, 0);
		background: var(--color-paper);
		padding: 8px var(--ds-control-padding-x, 12px);
		color: var(--color-ink);
		font-weight: 500;
		line-height: 20px;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	/* Kotak informasi status permintaan edit: hijau disetujui, merah ditolak, kuning menunggu. */
	.edit-aktif { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
	.edit-countdown { display: inline-block; min-width: 52px; padding: 1px 6px; border: 1px solid #bbf7d0; background: #ecfdf5; color: #065f46; font-variant-numeric: tabular-nums; text-align: center; }
	.edit-countdown-inline { display: inline-flex; align-items: center; min-height: var(--ds-button-height-sm); padding: 4px 10px; border: 1px solid #bbf7d0; background: #f0fdf4; color: #166534; font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
	#setoran-daftar-santri :global(.ui-button.is-green) { border-color: #15803d !important; background: #16a34a !important; color: #fff !important; }
	.setoran-head-right { display: flex; align-items: center; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }
	#setoran-daftar-santri { scroll-margin-top: 12px; }
	.edit-notice {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		padding: 10px 14px;
		border: 1px solid;
	}
	.edit-notice-icon {
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		flex-shrink: 0;
		border-radius: 50%;
		font-size: 11px;
		font-weight: 800;
	}
	.edit-notice-copy { flex: 1; min-width: 0; }
	.edit-notice-title { font-size: 12px; font-weight: 700; }
	.edit-notice-detail { margin-top: 1px; font-size: 11px; }
	.edit-notice-reason { margin-top: 2px; font-size: 10.5px; line-height: 1.45; opacity: .82; }
	.edit-notice :global(.ui-button) { flex-shrink: 0; }
	.edit-notice.is-approved { border-color: #bfe3cb; background: #effaf2; color: #0a5c2e; }
	.edit-notice.is-approved .edit-notice-icon { background: #d7f2e3; color: #0a5c2e; }
	.edit-notice.is-rejected { border-color: #f3c7cf; background: #fdf2f4; color: #9f1f35; }
	.edit-notice.is-rejected .edit-notice-icon { background: #f9dde2; color: #9f1f35; }
	.edit-notice.is-pending { border-color: #f0d3a4; background: #fdf6e7; color: #8a5a12; }
	.edit-notice.is-pending .edit-notice-icon { background: #f7e2b8; color: #8a5a12; }
	#setoran-daftar-santri.edit-target-flash { animation: edit-target-flash 1.8s ease; }
	@keyframes edit-target-flash {
		0% { box-shadow: 0 0 0 3px rgb(0 153 51 / .32); }
		100% { box-shadow: 0 0 0 0 rgb(0 153 51 / 0); }
	}

	/* Info perubahan: kartu lembut di kanan bawah, hijau bila berhasil, merah bila gagal. */
	.setoran-toast {
		position: fixed;
		right: 18px;
		bottom: 18px;
		z-index: 80;
		display: flex;
		align-items: flex-start;
		gap: 10px;
		width: max-content;
		max-width: min(380px, calc(100vw - 32px));
		padding: 11px 15px 11px 12px;
		border: 1px solid var(--toast-border);
		border-left: 3px solid var(--toast-accent);
		border-radius: 0;
		background: var(--toast-bg);
		box-shadow: 0 14px 34px rgb(16 58 36 / .13), 0 2px 6px rgb(16 58 36 / .06);
	}
	.setoran-toast--success {
		--toast-bg: #f3fbf6;
		--toast-border: #cdeed9;
		--toast-accent: #16a34a;
		--toast-icon-bg: #dcfce7;
		--toast-title: #166534;
		--toast-text: #335f45;
	}
	.setoran-toast--error {
		--toast-bg: #fff6f7;
		--toast-border: #f6d0d6;
		--toast-accent: #e11d48;
		--toast-icon-bg: #ffe4e6;
		--toast-title: #9f1239;
		--toast-text: #7d3a47;
	}
	.setoran-toast-icon {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		flex: none;
		margin-top: 1px;
		border-radius: 50%;
		background: var(--toast-icon-bg);
		color: var(--toast-accent);
		font-size: 13px;
		font-weight: 800;
		line-height: 1;
	}
	.setoran-toast-body {
		min-width: 0;
	}
	.setoran-toast-title {
		margin: 0;
		font-size: 11.5px;
		font-weight: 750;
		letter-spacing: .01em;
		color: var(--toast-title);
	}
	.setoran-toast-text {
		margin: 1px 0 0;
		font-size: 12.5px;
		font-weight: 500;
		line-height: 1.4;
		color: var(--toast-text);
	}
	.setoran-toast-detail {
		margin: 5px 0 0;
		padding-top: 5px;
		border-top: 1px solid var(--toast-border);
		font-size: 11.5px;
		font-weight: 600;
		line-height: 1.4;
		color: var(--toast-title);
	}
	:global(html[data-tema='gelap'] .setoran-toast--success) {
		--toast-bg: #0d2a1c;
		--toast-border: #1d5a3a;
		--toast-accent: #22c55e;
		--toast-icon-bg: #14532d;
		--toast-title: #86efac;
		--toast-text: #c8f0d8;
	}
	:global(html[data-tema='gelap'] .setoran-toast--error) {
		--toast-bg: #2a1118;
		--toast-border: #5c2330;
		--toast-accent: #fb7185;
		--toast-icon-bg: #4c1320;
		--toast-title: #fda4af;
		--toast-text: #f7c6cf;
	}
	@media (max-width: 640px) {
		.setoran-toast {
			right: 12px;
			bottom: 12px;
			max-width: calc(100vw - 24px);
		}
	}

	/* Data awal: satu baris ringkas per santri. */
	.data-awal {
		border: 1px solid #f1d9a8;
		background: #fffbeb;
		padding: 14px;
	}
	.data-awal-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 10px;
	}
	.data-awal-head h3 {
		margin: 0;
		font-size: 15px;
		font-weight: 600;
		color: #7c4a03;
	}
	.data-awal-head p {
		margin: 2px 0 0;
		font-size: 11.5px;
		line-height: 1.4;
		color: #92580a;
	}
	.data-awal-pill {
		flex: none;
		padding: 2px 9px;
		background: #fdecc8;
		font-size: 10.5px;
		font-weight: 700;
		color: #7c4a03;
		white-space: nowrap;
	}
	.data-awal-list {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.data-awal-row {
		display: grid;
		grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 1fr) auto;
		align-items: center;
		gap: 10px;
		border: 1px solid #f3e4c2;
		background: #fff;
		padding: 7px 10px;
	}
	.data-awal-ident { min-width: 0; }
	.data-awal-name {
		margin: 0;
		font-size: 13px;
		font-weight: 600;
		color: var(--color-ink);
		overflow-wrap: anywhere;
	}
	.data-awal-meta {
		margin: 1px 0 0;
		font-size: 11.5px;
		color: var(--color-muted);
	}
	.data-awal-block { min-width: 0; }
	.data-awal-label {
		display: block;
		margin-bottom: 3px;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: .05em;
		text-transform: uppercase;
		color: var(--color-muted);
	}
	.data-awal-pair {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 5px;
	}
	.data-awal-select {
		width: 100%;
		min-width: 0;
	}
	.data-awal-static {
		display: inline-block;
		padding-top: 7px;
		font-size: 13px;
		font-weight: 600;
		color: var(--color-ink);
	}
	.data-awal-action {
		display: flex;
		justify-content: flex-end;
	}
	@media (max-width: 767px) {
		.data-awal-row {
			grid-template-columns: minmax(0, 1fr);
			align-items: stretch;
		}
		.data-awal-action { justify-content: flex-start; }
	}

	/* Peringatan presensi: teks kecil di kanan atas kartu. */
	.presensi-warning-text {
		margin: 0 0 0 auto;
		font-size: 11px;
		font-weight: 600;
		line-height: 1.3;
		color: #b4233b;
		text-align: right;
	}
	@media (max-width: 640px) {
		.presensi-warning-text {
			margin-left: 0;
			text-align: left;
		}
	}

	.setoran-dialog {
		--setoran-field-bg: #ffffff;
		--setoran-field-border: #b9cec2;
		--setoran-field-hover: #7fa992;
		--setoran-field-text: #111827;
		--ds-border: 1px solid var(--setoran-field-border);
	}
	.setoran-dialog .setoran-eyebrow {
		margin: 0 0 2px;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: .05em;
		text-transform: uppercase;
		color: #007a29;
	}
	.setoran-dialog .setoran-head h3 {
		margin: 0;
	}
	.setoran-dialog .setoran-label {
		display: flex;
		flex-direction: column;
		gap: 5px;
		font-size: var(--ds-font-label);
		font-weight: 600;
		line-height: 1.3;
		color: var(--color-muted);
	}
	.setoran-dialog .setoran-field {
		width: 100%;
		background: var(--setoran-field-bg) !important;
		color: var(--setoran-field-text) !important;
		box-shadow: inset 0 1px 2px rgb(15 36 26 / .06);
		transition: border-color .15s ease, box-shadow .15s ease, background-color .15s ease;
	}
	.setoran-dialog .setoran-field:hover {
		--ds-border: 1px solid var(--setoran-field-hover);
	}
	.setoran-dialog .setoran-field:focus,
	.setoran-dialog .setoran-field:focus-visible {
		--ds-border: 1px solid #009933;
		outline: none;
		box-shadow: 0 0 0 4px rgb(0 153 51 / .14) !important;
	}
	.setoran-dialog .setoran-field:disabled,
	.setoran-dialog .setoran-field[readonly] {
		background: var(--ds-field-disabled-bg) !important;
		color: var(--ds-field-disabled-text) !important;
		border-color: var(--ds-field-disabled-border) !important;
		-webkit-text-fill-color: var(--ds-field-disabled-text) !important;
		opacity: 1 !important;
		cursor: not-allowed !important;
	}
	.setoran-dialog .setoran-field::placeholder {
		color: #93a59a;
	}
	.setoran-dialog .setoran-hint {
		margin-top: -1px;
		font-size: 11px;
		font-weight: 400;
		line-height: 1.35;
		color: var(--color-muted);
	}
	.setoran-dialog .setoran-rentang {
		display: flex;
		align-items: flex-end;
		gap: 10px;
	}
	.setoran-dialog .setoran-rentang-sisi {
		display: flex;
		flex: 1 1 0;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}
	.setoran-dialog .setoran-rentang-judul {
		font-size: 10px;
		font-weight: 700;
		letter-spacing: .05em;
		line-height: 1.2;
		text-transform: uppercase;
		color: #007a29;
	}
	.setoran-dialog .setoran-rentang-isian {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr);
		gap: 8px;
	}
	.setoran-dialog .setoran-rentang-kolom {
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-width: 0;
	}
	.setoran-dialog .setoran-rentang-sub {
		font-size: 11px;
		font-weight: 500;
		line-height: 1.2;
		color: var(--color-muted);
	}
	.setoran-dialog .setoran-rentang-field {
		min-width: 0;
	}
	.setoran-dialog .setoran-rentang-dash {
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		justify-content: center;
		height: var(--ds-control-height);
		font-size: 16px;
		font-weight: 700;
		color: var(--color-muted);
	}
	@media (max-width: 479px) {
		.setoran-dialog .setoran-rentang {
			flex-direction: column;
			align-items: stretch;
			gap: 8px;
		}
		.setoran-dialog .setoran-rentang-dash {
			display: none;
		}
	}
	.setoran-dialog .setoran-info {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 10px;
		margin-top: 16px;
	}
	@media (min-width: 640px) {
		.setoran-dialog .setoran-info {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	.setoran-dialog .setoran-summary {
		display: flex;
		flex-direction: column;
		min-width: 0;
		border: 1px solid var(--color-line);
		border-left: 4px solid var(--color-leaf);
		border-radius: var(--ds-radius-control);
		background: var(--color-paper);
		padding: 10px 12px;
	}
	.setoran-dialog .setoran-summary--leaf {
		border-color: var(--color-line);
		border-left-color: #176a3c;
		background: var(--color-paper);
	}
	.setoran-dialog .setoran-summary-label {
		display: block;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: .05em;
		text-transform: uppercase;
		color: var(--color-muted);
	}
	.setoran-dialog .setoran-summary-value {
		display: block;
		margin-top: 2px;
		font-size: 19px;
		font-weight: 600;
		line-height: 1.15;
		color: var(--color-ink);
		overflow-wrap: anywhere;
	}
	.setoran-dialog .setoran-summary-value.is-muted {
		font-size: 14px;
		font-style: italic;
		font-weight: 600;
		color: var(--color-muted);
	}
	.setoran-dialog .setoran-summary-note {
		margin-top: 2px;
		font-size: 11.5px;
		line-height: 1.35;
		color: var(--color-muted);
	}
	.setoran-dialog .setoran-note {
		margin-top: 14px;
		padding: 10px 12px;
		border-left: 3px solid #009933;
		background: #f0faf3;
		font-size: 13px;
		line-height: 1.45;
		color: #24513a;
	}
	:global(html[data-tema='gelap'] .setoran-dialog) {
		--setoran-field-bg: #0c1711;
		--setoran-field-border: #3c5a48;
		--setoran-field-hover: #567a63;
		--setoran-field-text: #e9f1ec;
	}
	:global(html[data-tema='gelap'] .setoran-dialog .setoran-summary--leaf),
	:global(html[data-tema='gelap'] .setoran-dialog .setoran-note) {
		background: #0f2318;
		color: #cfe9d9;
	}
	:global(html[data-tema='gelap'] .data-awal) {
		border-color: #4a3b1c;
		background: #1c2413;
	}
	:global(html[data-tema='gelap'] .data-awal-head h3),
	:global(html[data-tema='gelap'] .data-awal-head p),
	:global(html[data-tema='gelap'] .data-awal-pill) {
		color: #e6d3a3;
	}
	:global(html[data-tema='gelap'] .data-awal-pill) {
		background: #3a3117;
	}
	:global(html[data-tema='gelap'] .data-awal-row) {
		background: #101c16;
		border-color: #33402a;
	}
	:global(html[data-tema='gelap'] .presensi-warning-text) {
		color: #f0b6c1;
	}

	/* Di HP dan tablet tabel setoran berubah menjadi kartu per santri agar input tetap nyaman. */
	@media (max-width: 1023px) {
		#setoran-daftar-santri > .overflow-x-auto {
			overflow: visible !important;
		}

		#setoran-daftar-santri table {
			display: block;
			min-width: 0 !important;
		}

		#setoran-daftar-santri thead {
			display: none;
		}

		#setoran-daftar-santri tbody {
			display: grid;
			gap: 10px;
			padding: 10px;
		}

		@media (min-width: 768px) {
			#setoran-daftar-santri tbody {
				grid-template-columns: repeat(2, minmax(0, 1fr));
			}
		}

		#setoran-daftar-santri tbody tr {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			grid-template-areas:
				'nama nama'
				'nis kelas'
				'presensi hafalan'
				'ziyadah murojaah'
				'rolling aksi';
			gap: 10px 12px;
			height: auto !important;
			padding: 12px;
			border: 1px solid var(--color-line);
			background: var(--color-paper);
		}

		#setoran-daftar-santri tbody td {
			display: flex;
			flex-direction: column;
			gap: 3px;
			min-width: 0 !important;
			height: auto !important;
			padding: 0 !important;
			border: 0 !important;
			text-align: left !important;
			white-space: normal !important;
		}

		#setoran-daftar-santri tbody td::before {
			content: attr(data-label);
			color: var(--color-muted);
			font-size: 10px;
			font-weight: 700;
			letter-spacing: .05em;
			line-height: 1.2;
			text-transform: uppercase;
		}

		#setoran-daftar-santri tbody td:nth-child(1) { display: none; }
		#setoran-daftar-santri tbody td:nth-child(2) { grid-area: nis; }
		#setoran-daftar-santri tbody td:nth-child(3) { grid-area: nama; font-size: 14px; }
		#setoran-daftar-santri tbody td:nth-child(4) { grid-area: kelas; align-items: flex-end; text-align: right !important; }
		#setoran-daftar-santri tbody td:nth-child(5) { grid-area: presensi; }
		#setoran-daftar-santri tbody td:nth-child(6) { grid-area: hafalan; align-items: flex-end; text-align: right !important; }
		#setoran-daftar-santri tbody td:nth-child(7) { grid-area: ziyadah; }
		#setoran-daftar-santri tbody td:nth-child(8) { grid-area: murojaah; align-items: flex-end; text-align: right !important; }
		#setoran-daftar-santri tbody td:nth-child(9) { grid-area: rolling; }
		#setoran-daftar-santri tbody td:nth-child(10) { grid-area: aksi; align-items: stretch; }
		#setoran-daftar-santri tbody td:nth-child(3)::before,
		#setoran-daftar-santri tbody td:nth-child(10)::before { display: none; }
		#setoran-daftar-santri tbody td:nth-child(10) :global(.ui-button) { width: 100%; }
		#setoran-daftar-santri tbody td[colspan] {
			grid-column: 1 / -1;
			align-items: center;
			text-align: center !important;
		}
	}

	/* Baris yang sudah pernah diisi (termasuk presensi) ditandai tombol orange. */
	#setoran-daftar-santri :global(.ui-button.is-changed) {
		border-color: #d97706 !important;
		background: #f59e0b !important;
		color: #fff !important;
	}

	.field.is-placeholder:not(:disabled) { color: var(--color-muted) !important; }
	.setoran-empty { padding: 40px 20px; text-align: center; }
	.setoran-empty strong { display: block; color: var(--color-ink); font-size: 15px; }
	.setoran-empty p { max-width: 520px; margin: 6px auto 0; color: var(--color-muted); font-size: 12px; line-height: 1.55; }
</style>
