<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { api } from '#lib/api.js';
	import { toast } from '#lib/toast.js';
	import Skeleton from '../ui/Skeleton.svelte';
	import SkeletonTabel from '../ui/SkeletonTabel.svelte';
	import { batasTahunAktif } from '#lib/tahun-ajaran.js';
	import Button from '../ui/Button.svelte';
	import DateField from '../ui/DateField.svelte';
	import GroupPicker from '../ui/GroupPicker.svelte';
	import { formatBulan, formatTanggal, formatTanggalSingkat, hariIniJakarta } from '#lib/tanggal.js';
	import { BARIS_PER_HALAMAN, paginasiDinamis } from '#lib/actions/paginasi.js';
	import {
		daftarTargetRolling,
		halamanDariPosisiRolling as halamanDariPosisi,
		halamanTargetRollingSah,
		posisiHalamanRolling as posisiHalaman,
		targetRollingBerikutnya,
		targetRollingSah
	} from '#lib/rolling.js';

	let { user }: { user: { orang_id?: string; nama?: string; peran: string[] } } = $props();

	const today = hariIniJakarta();
	const sessionOrder = ['pagi', 'sore', 'malam'];
	const sessionNames: Record<string, string> = { pagi: 'Pagi', sore: 'Sore', malam: 'Malam' };
	const grades = [
		['Baik Sekali', 'Baik Sekali (9.9)'],
		['Baik', 'Baik (8)'],
		['Cukup', 'Cukup (6)'],
		['Kurang', 'Kurang (4)'],
		['Kurang Sekali', 'Kurang Sekali (2)']
	];

	let date = $state(today);
	let tanggalValid = today;
	let groupId = $state('');
	let groups = $state<any[]>([]);
	let students = $state<any[]>([]);
	let editRequests = $state<any[]>([]);
	let query = $state('');
	let searchOpen = $state(false);
	let highlightNis = $state('');
	let loading = $state(true);
	let saving = $state(false);
	let error = $state('');
	let notice = $state('');
	let batasTanggal = $state<{ min: string; max: string } | null>(null);
	$effect(() => { if (notice) { const pesan = notice; notice = ''; toast.success(pesan); } });
	$effect(() => { if (error) { const pesan = error; error = ''; toast.error(pesan); } });
	let detail = $state<any>(null);
	let history = $state<any>(null);
	let muatSeq = 0;
	let requestOpen = $state(false);
	let requestReason = $state('');
	let requestSaving = $state(false);
	let hiddenEditNoticeIds = $state<number[]>([]);
	let page = $state(1);
	let pageSize = $state(BARIS_PER_HALAMAN);
	let nowTick = $state(Date.now());
	let kalender = $state<any>(null);
	let sesiAktif = $state<string[]>([]);
	let selectedSession = $state('');
	let kelompokTerakhir = $state('');
	let highlightTimer: ReturnType<typeof setTimeout> | undefined;
	let catatanLainEl = $state<HTMLTextAreaElement | null>(null);

	const pengelola = $derived(user.peran.some((role) => ['admin', 'super_admin'].includes(role)));
	const canEdit = $derived(user.peran.some((role) => ['mursyid', 'admin', 'super_admin'].includes(role)));
	const tanggalAktif = $derived(kalender ? Boolean(kalender.efektif) && sesiAktif.length > 0 : true);
	const availableSessions = $derived(sesiAktif.map((id) => ({ id, nama: namaSesi(id) })));
	const placeholderSesi = $derived(availableSessions.length || !kalender || tanggalAktif ? 'Pilih sesi' : 'Tidak ada sesi');
	const kelompokAktif = $derived(groups.find((group) => String(group.id) === String(groupId)) || null);
	const visible = $derived(groupId ? students.filter((student) => String(student.kelompok_id) === String(groupId)) : []);
	const rollingBaruCount = $derived(visible.filter((student) => Number(student.rolling_baru) > 0).length);
	const pageRows = $derived(visible.slice((page - 1) * pageSize, page * pageSize));
	const pageCount = $derived(Math.max(1, Math.ceil(visible.length / pageSize)));
	const searchResults = $derived.by(() => {
		const q = query.trim().toLowerCase();
		if (!q || !searchOpen) return [];
		return students
			.filter((student) => Boolean(student.kelompok_id))
			.filter((student) => [student.nama, student.nis, student.kelas, student.nama_kelompok, student.nama_muhaffidh]
				.some((value) => String(value || '').toLowerCase().includes(q)))
			.slice(0, 12);
	});

	/** Izin edit rolling per tanggal + kelompok; berlaku satu jam setelah dibuka. */
	const izinEdit = $derived.by(() => {
		if (!groupId || !date) return null;
		const row = editRequests.find((item) => String(item.kelompok_id) === String(groupId)
			&& item.tanggal === date && item.status === 'disetujui' && !item.selesai_at) || null;
		if (!row || !row.dibuka_at) return null;
		const batas = waktuBatasEdit(row);
		if (!batas || batas <= nowTick) return null;
		return row;
	});
	const permintaanMenunggu = $derived(editRequests.find((row) => String(row.kelompok_id) === String(groupId)
		&& row.tanggal === date && row.status === 'diajukan') || null);
	const permintaanDitolak = $derived(editRequests.find((row) => String(row.kelompok_id) === String(groupId)
		&& row.tanggal === date && row.status === 'ditolak') || null);
	const dateLocked = $derived(Boolean(date) && !pengelola && date !== today && !izinEdit);
	const bisaAjukan = $derived(Boolean(groupId) && !pengelola
		&& String(kelompokAktif?.mursyid_id || '') === String(user.orang_id || ''));
	const ownEditNotices = $derived(editRequests.filter((row) => {
		if (pengelola || hiddenEditNoticeIds.includes(row.id)) return false;
		if (row.selesai_at) return false;
		// Notifikasi persetujuan cukup tampil sampai tombol Edit ditekan.
		if (row.status === 'disetujui' && row.dibuka_at) return false;
		return true;
	}).slice(0, 4));

	const posisiAcuan = $derived(detail ? Number(detail.acuan || 0) : 0);
	const posisiHafalan = $derived(detail ? Number(detail.posisi_kini_k || 0) : 0);
	const targetPosisi = $derived(detail ? posisiHalaman(detail.juz, detail.halaman) : 0);
	const selisihTarget = $derived(detail ? targetPosisi - posisiAcuan : 0);
	const targetTersedia = $derived(detail ? daftarTargetRolling(posisiAcuan, posisiHafalan) : []);
	const targetValid = $derived(Boolean(detail) && targetRollingSah(detail.juz, detail.halaman, posisiAcuan, posisiHafalan));
	const targetBerikutnya = $derived(detail ? targetRollingBerikutnya(posisiAcuan) : null);
	const alasanTarget = $derived.by(() => {
		if (!detail) return '';
		if (!detail.juz || !detail.halaman) return 'Pilih Juz dan Halaman target rolling.';
		if (!targetPosisi || !halamanTargetRollingSah(detail.halaman))
			return 'Titik target rolling harus berada di halaman 5, 10, 15, atau 20.';
		if (targetPosisi <= posisiAcuan)
			return `Target rolling harus melewati posisi acuan ${formatPosisi(posisiAcuan)}.`;
		if (!posisiHafalan) return 'Hafalan santri belum tersedia.';
		if (targetPosisi > posisiHafalan)
			return `Target ${formatPosisi(targetPosisi)} melebihi hafalan santri saat ini (${formatPosisi(posisiHafalan)}).`;
		return '';
	});
	const hasilEfektif = $derived(detail ? String(detail.hasil || '') : '');
	const hasilDipilih = $derived(hasilEfektif === 'Lulus' || hasilEfektif === 'Tidak Lulus');
	const penilaianLengkap = $derived(!detail || hasilEfektif !== 'Lulus'
		|| Boolean(detail.kelancaran && detail.fashohah && detail.tajwid));
	const pemilikSalah = $derived(Boolean(detail) && !pengelola
		&& String(detail.mursyid_efektif || '') !== String(user.orang_id || ''));
	const bolehSimpan = $derived(Boolean(detail) && !pemilikSalah && !dateLocked && tanggalAktif
		&& Boolean(selectedSession)
		&& Number(detail.acuan || 0) > 0 && targetValid && hasilDipilih && penilaianLengkap);

	/** Catatan lainnya: tinggi mengikuti isi, teks tetap rapi di tengah kolom. */
	function aturTinggiCatatan(el: HTMLTextAreaElement | null) {
		if (!el) return;
		el.style.setProperty('padding', '10px 12px', 'important');
		el.style.setProperty('line-height', '18px', 'important');
		el.style.setProperty('min-height', '40px', 'important');
		el.style.setProperty('box-sizing', 'border-box', 'important');
		el.style.setProperty('height', 'auto', 'important');
		const tinggi = Math.min(Math.max(el.scrollHeight, 40), 120);
		el.style.setProperty('height', `${tinggi}px`, 'important');
	}

	$effect(() => {
		if (!detail || !catatanLainEl) return;
		void tick().then(() => aturTinggiCatatan(catatanLainEl));
	});

	onMount(() => {
		void init();
		const timer = setInterval(() => { nowTick = Date.now(); }, 1_000);
		return () => {
			clearInterval(timer);
			if (highlightTimer) clearTimeout(highlightTimer);
		};
	});

	async function init() {
		loading = true;
		error = '';
		try {
			void batasTahunAktif().then((batas) => { batasTanggal = batas; });
			// Muat kelompok, permintaan izin, dan data sesi berjalan paralel agar
			// pilihan sesi tidak menunggu permintaan lain selesai.
			const [hasilGrup, hasilPermintaan] = await Promise.all([
				api('/master/kelompok'),
				api('/operasional/permintaan-edit-roling?notifikasi=1').catch(() => []),
				muatSesi(date)
			]);
			groups = hasilGrup;
			editRequests = hasilPermintaan;
		} catch (e) {
			error = e instanceof Error ? e.message : 'Data rolling belum dapat dimuat.';
		} finally {
			loading = false;
		}
	}

	/** Ambil kalender/sesi aktif dulu; data santri belum dimuat sebelum sesi dipilih. */
	async function muatSesi(tanggal = date) {
		if (!tanggal) { kalender = null; sesiAktif = []; selectedSession = ''; students = []; return; }
		const seq = ++muatSeq;
		loading = true;
		error = '';
		try {
			const result = await api(`/operasional/sesi-aktif?tanggal=${encodeURIComponent(tanggal)}`);
			if (seq !== muatSeq) return;
			kalender = result.kalender || null;
			sesiAktif = Array.isArray(result.sesi_aktif) ? result.sesi_aktif : [];
			students = [];
			if (!sesiAktif.includes(selectedSession)) selectedSession = '';
		} catch (e) {
			if (seq !== muatSeq) return;
			kalender = null;
			sesiAktif = [];
			error = e instanceof Error ? e.message : 'Sesi rolling belum dapat dimuat.';
		} finally {
			if (seq === muatSeq) loading = false;
		}
	}

	async function muatData() {
		if (!date || !selectedSession) { students = []; return; }
		const seq = ++muatSeq;
		loading = true;
		error = '';
		try {
			const kueri = new URLSearchParams({ tanggal: date, sesi: selectedSession });
			const result = await api(`/operasional/roling/santri?${kueri}`);
			if (seq !== muatSeq) return;
			students = Array.isArray(result.santri) ? result.santri : [];
			kalender = result.kalender || kalender;
			sesiAktif = Array.isArray(result.sesi_aktif) ? result.sesi_aktif : sesiAktif;
			if (!sesiAktif.includes(selectedSession)) { selectedSession = ''; students = []; }
		} catch (e) {
			if (seq !== muatSeq) return;
			error = e instanceof Error ? e.message : 'Data rolling belum dapat dimuat.';
		} finally {
			if (seq === muatSeq) loading = false;
		}
	}

	async function muatPermintaan() {
		try {
			editRequests = await api('/operasional/permintaan-edit-roling?notifikasi=1');
		} catch {
			editRequests = [];
		}
	}

	async function ubahTanggal() {
		// Mursyid tidak boleh memilih tanggal setelah hari ini (termasuk ketikan manual).
		if (date && !pengelola && date > today) {
			date = tanggalValid;
			error = 'Tanggal setelah hari ini tidak dapat dipilih.';
			return;
		}
		if (date) tanggalValid = date;
		detail = null;
		page = 1;
		highlightNis = '';
		query = '';
		searchOpen = false;
		selectedSession = '';
		students = [];
		kelompokTerakhir = groupId;
		await Promise.all([muatSesi(date), muatPermintaan()]);
	}

	async function ubahSesi() {
		detail = null;
		page = 1;
		highlightNis = '';
		query = '';
		searchOpen = false;
		error = '';
		if (!selectedSession) { students = []; return; }
		// Mursyid dengan satu kelompok langsung memakai kelompoknya setelah sesi dipilih.
		if (!pengelola && !groupId) {
			const milik = groups.filter((group) => String(group.mursyid_id || '') === String(user.orang_id || '') && Number(group.aktif ?? 1) !== 0);
			if (milik.length === 1) {
				groupId = String(milik[0].id);
				kelompokTerakhir = groupId;
			}
		}
		await muatData();
	}

	function ubahKelompok() {
		page = 1;
		highlightNis = '';
		query = '';
		searchOpen = false;
		if (!selectedSession) return;
		// Mengganti kelompok mengosongkan sesi; sesi wajib dipilih ulang.
		if (kelompokTerakhir && String(kelompokTerakhir) !== String(groupId)) {
			selectedSession = '';
			students = [];
			kelompokTerakhir = groupId;
			return;
		}
		kelompokTerakhir = groupId;
	}

	function sorotSementara(nis: string) {
		highlightNis = nis;
		if (highlightTimer) clearTimeout(highlightTimer);
		highlightTimer = setTimeout(() => { highlightNis = ''; }, 2000);
	}

	async function pilihSantri(student: any) {
		groupId = String(student.kelompok_id || '');
		kelompokTerakhir = groupId;
		query = '';
		searchOpen = false;
		sorotSementara(String(student.nis || ''));
		page = 1;
		await muatPermintaan();
	}

	function formatPosisi(value: unknown) {
		const n = Math.max(0, Math.min(600, Math.round(Number(value) || 0)));
		if (!n) return '—';
		if (n <= 20) return `30.${String(n).padStart(2, '0')}`;
		const rest = n - 20;
		return `${Math.min(29, Math.floor((rest - 1) / 20) + 1)}.${String(((rest - 1) % 20) + 1).padStart(2, '0')}`;
	}

	function juzAdaTarget(juz: unknown) {
		return targetTersedia.some((item) => item.juz === Number(juz));
	}

	function halamanAdaTarget(juz: unknown, halaman: unknown) {
		return targetTersedia.some((item) => item.juz === Number(juz) && item.halaman === Number(halaman));
	}

	function ubahJuz() {
		if (!detail) return;
		// Opsi A: Halaman dipertahankan bila masih sah untuk Juz baru; jika tidak, kembali ke "-".
		if (!halamanAdaTarget(detail.juz, detail.halaman)) detail.halaman = '';
	}

	function openDetail(student: any) {
		error = '';
		notice = '';
		if (!tanggalAktif) {
			error = pesanTanggalLibur();
			return;
		}
		if (!selectedSession) {
			error = 'Pilih sesi terlebih dahulu.';
			return;
		}
		const sudah = Number(student.sudah_input) === 1;
		const hafalan = Number(student.posisi_kini_k || 0);
		// Mode edit memakai isian tersimpan sesi ini; mode baru melanjutkan rolling sebelumnya.
		const acuan = sudah
			? Number(student.sesi_posisi_dari || 0)
			: Number(student.rolling_acuan || student.posisi_kini_k || 0);
		const tersimpan = sudah && Number(student.sesi_posisi_sampai)
			? halamanDariPosisi(Number(student.sesi_posisi_sampai))
			: null;
		// Rolling baru selalu mulai dari "-" (tidak memilih target otomatis), walaupun ada target sah.
		// Mode edit menampilkan target yang tersimpan.
		const bagian = sudah ? tersimpan : null;
		detail = {
			...student,
			acuan,
			hasil: sudah ? (student.sesi_hasil || '') : '',
			juz: bagian ? String(bagian.juz) : '',
			halaman: bagian ? String(bagian.halaman) : '',
			kelancaran: sudah ? (student.sesi_kelancaran || '') : '',
			fashohah: sudah ? (student.sesi_fashohah || '') : '',
			tajwid: sudah ? (student.sesi_tajwid || '') : '',
			catatan: sudah ? (student.sesi_catatan || '') : '',
			catatan_kelancaran: sudah ? (student.sesi_catatan_kelancaran || '') : '',
			catatan_fashohah: sudah ? (student.sesi_catatan_fashohah || '') : '',
			catatan_tajwid: sudah ? (student.sesi_catatan_tajwid || '') : ''
		};
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!detail || saving) return;
		if (!bolehSimpan) {
			error = !tanggalAktif
				? pesanTanggalLibur()
				: !selectedSession
					? 'Pilih sesi terlebih dahulu.'
					: pemilikSalah
					? `Santri ${detail.nama} terdata di mursyid ${detail.nama_mursyid || 'lain'}, bukan di akun Anda. Input rolling tidak dapat dilakukan.`
					: dateLocked
						? 'Tanggal ini terkunci. Ajukan izin edit rolling terlebih dahulu.'
						: alasanTarget || 'Posisi rolling belum valid.';
			return;
		}
		saving = true;
		error = '';
		try {
			await api('/operasional/roling', {
				method: 'POST',
				body: {
					nis: detail.nis,
					tanggal: date,
					sesi: selectedSession,
					posisi_dari: detail.acuan,
					posisi_sampai: targetPosisi,
					hasil: hasilEfektif,
					kelancaran: hasilEfektif === 'Lulus' ? detail.kelancaran : '',
					fashohah: hasilEfektif === 'Lulus' ? detail.fashohah : '',
					tajwid: hasilEfektif === 'Lulus' ? detail.tajwid : '',
					catatan: detail.catatan || '',
					catatan_kelancaran: detail.catatan_kelancaran || '',
					catatan_fashohah: detail.catatan_fashohah || '',
					catatan_tajwid: detail.catatan_tajwid || ''
				}
			});
			const nama = detail.nama;
			detail = null;
			await muatData();
			notice = `Rolling ${nama}${selectedSession ? ` sesi ${namaSesi(selectedSession)}` : ''} tersimpan${targetPosisi ? ` sampai ${formatPosisi(targetPosisi)}` : ''}.`;
		} catch (e) {
			error = e instanceof Error ? e.message : 'Rolling belum dapat disimpan.';
		} finally {
			saving = false;
		}
	}

	async function openHistory(student: any) {
		error = '';
		if (!tanggalAktif) {
			error = pesanTanggalLibur();
			return;
		}
		try {
			const result = await api(`/operasional/roling/riwayat?nis=${encodeURIComponent(student.nis)}&tanggal=${encodeURIComponent(date)}`);
			history = { ...student, ...result };
		} catch (e) {
			error = e instanceof Error ? e.message : 'Riwayat rolling belum dapat dimuat.';
		}
	}

	function sembunyikanEditNotice(id: number) {
		if (!hiddenEditNoticeIds.includes(id)) hiddenEditNoticeIds = [...hiddenEditNoticeIds, id];
	}

	async function bukaDariNotice(row: any) {
		sembunyikanEditNotice(row.id);
		error = '';
		try {
			await api(`/operasional/permintaan-edit-roling/${row.id}/buka`, { method: 'POST', body: {} });
			date = String(row.tanggal || date);
			await muatSesi(date);
			groupId = String(row.kelompok_id || '');
			kelompokTerakhir = groupId;
			selectedSession = row.sesi && sesiAktif.includes(String(row.sesi)) ? String(row.sesi) : '';
			page = 1;
			query = '';
			searchOpen = false;
			if (selectedSession) await muatData();
			await muatPermintaan();
			notice = 'Mode edit rolling dibuka. Akses edit berlaku satu jam sejak tombol Edit ditekan.';
		} catch (e) {
			error = e instanceof Error ? e.message : 'Mode edit rolling belum dapat dibuka.';
			await muatPermintaan();
		}
	}

	async function selesaikanEdit() {
		if (!izinEdit) return;
		error = '';
		try {
			await api(`/operasional/permintaan-edit-roling/${izinEdit.id}/selesai`, { method: 'POST', body: {} });
			notice = 'Edit rolling selesai. Akses edit ditutup.';
			await Promise.all([muatData(), muatPermintaan()]);
		} catch (e) {
			error = e instanceof Error ? e.message : 'Edit rolling belum dapat diselesaikan.';
		}
	}

	function bukaAjukan() {
		requestReason = '';
		requestOpen = true;
	}

	async function kirimAjukan(event: SubmitEvent) {
		event.preventDefault();
		if (requestSaving || !requestReason.trim()) return;
		requestSaving = true;
		error = '';
		try {
			await api('/operasional/permintaan-edit-roling', {
				method: 'POST',
				body: { tanggal: date, kelompok_id: groupId, alasan: requestReason.trim() }
			});
			requestOpen = false;
			notice = `Permintaan izin edit rolling ${formatTanggal(date)} dikirim. Menunggu persetujuan admin.`;
			await muatPermintaan();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Permintaan izin edit rolling belum dapat dikirim.';
		} finally {
			requestSaving = false;
		}
	}

	/** Batas waktu akses edit: satu jam sejak tombol Edit ditekan. */
	function waktuBatasEdit(row: any) {
		const mulai = Date.parse(row?.dibuka_at || '');
		return Number.isFinite(mulai) ? mulai + 3_600_000 : 0;
	}

	function sisaWaktu(row: any) {
		const batas = waktuBatasEdit(row);
		if (!batas) return '00:00';
		const sisa = batas - nowTick;
		if (sisa <= 0) return '00:00';
		const totalDetik = Math.floor(sisa / 1000);
		const menit = Math.floor(totalDetik / 60);
		const detik = totalDetik % 60;
		return `${String(menit).padStart(2, '0')}:${String(detik).padStart(2, '0')}`;
	}

	function namaSesi(sesi: string) {
		return sessionNames[sesi] || sesi;
	}

	function pesanTanggalLibur() {
		const ket = kalender?.keterangan ? ` (${kalender.keterangan})` : '';
		return `Tanggal ${formatTanggal(date)}${ket} tidak memiliki sesi Tasmi'. Rolling tidak dapat diakses atau diinput.`;
	}

	function tanggalMundur(tanggal: string, hari: number) {
		const [tahun, bulan, angka] = String(tanggal).split('-').map(Number);
		const dt = new Date(Date.UTC(tahun, bulan - 1, angka));
		dt.setUTCDate(dt.getUTCDate() - hari);
		return dt.toISOString().slice(0, 10);
	}

	function tigaHari(tanggal: string) {
		return [0, 1, 2].map((mundur) => tanggalMundur(tanggal, mundur));
	}

	function murojaahHari(hari: string) {
		return (history?.murojaah || []).find((row: any) => row.tanggal === hari) || null;
	}
</script>

<div class="mb-5">
	<h2 class="text-xl font-semibold text-white">Roling Mursyid</h2>
	<p class="mt-1 text-sm text-white">Pilih tanggal dan sesi terlebih dahulu, lalu pilih kelompok atau cari santri. Target rolling harus berada di halaman 5, 10, 15, atau 20, melewati rolling terakhir yang lulus, dan tidak melebihi hafalan santri saat ini.</p>
</div>


{#if !pengelola && ownEditNotices.length}
	<div class="mb-4 grid gap-2">
		{#each ownEditNotices as row}
			{@const disetujui = row.status === 'disetujui'}
			{@const ditolak = row.status === 'ditolak'}
			<div class={`edit-notice ${disetujui ? 'is-approved' : ditolak ? 'is-rejected' : 'is-pending'}`} role="status">
				<span class="edit-notice-icon" aria-hidden="true">{disetujui ? '✓' : ditolak ? '!' : '…'}</span>
				<div class="edit-notice-copy">
					<p class="edit-notice-title">{disetujui ? 'Izin edit rolling disetujui' : ditolak ? 'Izin edit rolling ditolak' : 'Menunggu persetujuan admin'}</p>
					<p class="edit-notice-detail">{formatTanggal(row.tanggal)} · {row.nama_kelompok || row.kode_kelompok || '—'}{row.diputuskan_oleh ? ` · oleh ${row.diputuskan_oleh}` : ''}</p>
					<p class="edit-notice-reason">Alasan: {row.alasan}{row.catatan ? ` · Catatan admin: ${row.catatan}` : ''}</p>
				</div>
				{#if disetujui}
					<Button size="sm" onclick={() => bukaDariNotice(row)}>Edit</Button>
				{/if}
			</div>
		{/each}
	</div>
{/if}

<section class={`roling-controls mb-4 grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2 ${selectedSession ? 'lg:grid-cols-4' : 'lg:grid-cols-2'}`}>
	<label class="text-sm font-medium">Tanggal roling
		<DateField bind:value={date} min={batasTanggal?.min} max={pengelola ? batasTanggal?.max : today} onchange={ubahTanggal} />
	</label>
	<label class="text-sm font-medium">Sesi
		<select bind:value={selectedSession} onchange={ubahSesi} disabled={!availableSessions.length} class="field mt-1.5" class:is-placeholder={!selectedSession}>
			<option value="" disabled={availableSessions.length > 0}>{placeholderSesi}</option>
			{#each availableSessions as s}<option value={s.id}>{s.nama}</option>{/each}
		</select>
	</label>
	{#if selectedSession}
		<label class="text-sm font-medium">Kelompok tasmi'
			<div class="mt-1.5">
				<GroupPicker bind:value={groupId} groups={groups} onchange={ubahKelompok} />
			</div>
		</label>
		<div class="roling-search-field text-sm font-medium">
			<label for="roling-cari">Cari santri</label>
			<input
				id="roling-cari"
				aria-label="Santri semua kelompok"
				bind:value={query}
				onfocus={() => (searchOpen = true)}
				oninput={() => { searchOpen = true; highlightNis = ''; }}
				placeholder="Nama, NIS, kelompok, atau muhaffidh..."
				autocomplete="off"
				class="field roling-search-input"
			/>
			{#if searchOpen && query.trim()}
				<div class="roling-search-results" role="listbox" aria-label="Hasil pencarian santri">
					{#each searchResults as student}
						<button type="button" role="option" aria-selected={highlightNis === student.nis} class="roling-search-item" onclick={() => pilihSantri(student)}>
							<span class="roling-search-name">{student.nama}</span>
							<span class="roling-search-meta">{student.kelas || '—'} · {student.nama_kelompok || 'Tanpa kelompok'}</span>
						</button>
					{:else}
						<p class="roling-search-empty">Santri tidak ditemukan. Coba nama, NIS, atau kelompok lain.</p>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</section>

{#if kalender && !tanggalAktif}
	<div class="roling-libur mb-4" role="status">
		<strong>Tanggal {formatTanggal(date)} tidak memiliki sesi Tasmi'{kalender.keterangan ? ` (${kalender.keterangan})` : ''}.</strong>
		<p>Rolling mengikuti kalender Setoran Harian. Pada hari libur atau tanggal tanpa sesi, data rolling tidak dapat diakses dan input ditolak.</p>
	</div>
{/if}

{#if !pengelola}
	{#if izinEdit}
		<div class="edit-aktif mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
			<div>
				<strong>Izin edit rolling aktif.</strong> Perubahan tanggal {formatTanggal(date)} untuk {kelompokAktif?.nama || 'kelompok ini'} diizinkan{izinEdit.diputuskan_oleh ? ` oleh ${izinEdit.diputuskan_oleh}` : ''}.
				<p class="mt-1 text-xs opacity-80">Sisa waktu edit: <strong class="edit-countdown" role="timer" aria-live="polite">{sisaWaktu(izinEdit)}</strong>. Akses ditutup otomatis satu jam setelah tombol Edit ditekan; setelah itu ajukan izin edit baru untuk mengubah rolling lagi.</p>
			</div>
			<span class="edit-countdown-inline" role="timer" aria-live="polite">Sisa edit {sisaWaktu(izinEdit)}</span>
			<Button size="sm" class="is-green" onclick={selesaikanEdit}>Edit selesai</Button>
		</div>
	{:else if permintaanMenunggu}
		<div class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"><strong>Menunggu persetujuan admin.</strong> Permintaan izin edit rolling tanggal {formatTanggal(date)} diajukan {formatTanggalSingkat(permintaanMenunggu.created_at)}. Alasan: {permintaanMenunggu.alasan}</div>
	{:else if dateLocked && groupId}
		<div class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
			<div class="edit-aktif">
				<div>
					<strong>Tanggal rolling ini sudah lewat.</strong>
					<p class="mt-1">Mursyid hanya dapat mengisi rolling hari ini ({formatTanggal(today)}). Minta izin admin untuk tanggal {formatTanggal(date)}.</p>
					{#if permintaanDitolak}<p class="mt-1 text-rose-800">Permintaan sebelumnya ditolak: {permintaanDitolak.catatan || 'tanpa catatan'}.</p>{/if}
				</div>
				{#if bisaAjukan}<Button size="sm" onclick={bukaAjukan}>Ajukan izin edit</Button>{/if}
			</div>
		</div>
	{/if}
{/if}

<section class="roling-table-card overflow-hidden rounded-none border border-line bg-white">
	{#if !tanggalAktif}
		<div class="roling-empty">
			<strong>Tidak ada sesi Tasmi' pada {formatTanggal(date)}.</strong>
			<p>{kalender?.keterangan ? `Tanggal ini ditandai ${kalender.keterangan}. ` : ''}Rolling hanya dapat diakses pada tanggal yang memiliki sesi pada kalender, sama seperti Setoran Harian.</p>
		</div>
	{:else if !selectedSession}
		<div class="roling-empty">
			<strong>Pilih sesi untuk menampilkan data rolling.</strong>
			<p>Pilih sesi terlebih dahulu. Setelah itu kolom kelompok dan pencarian santri muncul, lalu tabel data dapat ditampilkan.</p>
		</div>
	{:else if !groupId}
		<div class="roling-empty">
			<strong>Pilih kelompok atau cari santri.</strong>
			<p>Kolom kelompok menampilkan seluruh santri satu kelompok. Kolom pencarian mencari ke semua santri; klik hasil untuk membuka kelompok santri tersebut.</p>
		</div>
	{:else}
		<div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 text-xs text-muted">
			<span><strong class="text-ink">{kelompokAktif?.nama || 'Kelompok'}</strong> · {kelompokAktif?.nama_muhaffidh || 'Belum ada muhaffidh'} · {selectedSession ? `Sesi ${namaSesi(selectedSession)}` : 'Sesi belum dipilih'} · {formatBulan(date)}</span>
			<span>{#if selectedSession}<strong class="text-ink">{rollingBaruCount}</strong> dari {visible.length} santri sudah memiliki rolling baru pada sesi ini.{:else}Pilih sesi terlebih dahulu untuk mengisi rolling.{/if}</span>
		</div>

		<div class="roling-cards" aria-label="Daftar santri rolling">
			{#each pageRows as student}
				<article class="roling-card" class:is-highlighted={highlightNis === student.nis}>
					<header class="roling-card-head">
						<div class="roling-card-title">
							<strong>{student.nama}</strong>
							<span>{student.nis} · {student.kelas || '—'}</span>
						</div>
					</header>
					<dl class="roling-card-grid">
						<div><dt>Hafalan</dt><dd>{formatPosisi(student.posisi_kini_k)}</dd></div>
						<div><dt>Rolling Akhir</dt><dd>{Number(student.rolling_akhir) ? formatPosisi(student.rolling_akhir) : '-'}</dd></div>
						<div><dt>Rolling Baru</dt><dd>{Number(student.rolling_baru) ? formatPosisi(student.rolling_baru) : '-'}</dd></div>
					</dl>
					<footer class="roling-card-actions">
						<Button type="button" size="sm" variant="secondary" class={Number(student.sudah_input) ? 'is-changed' : ''} disabled={!canEdit || !selectedSession || dateLocked} onclick={() => openDetail(student)}>{Number(student.sudah_input) ? 'Edit' : 'Input'}</Button>
						<Button type="button" size="sm" variant="secondary" onclick={() => openHistory(student)}>Riwayat</Button>
					</footer>
				</article>
			{:else}
				{#if loading}
					{#each Array.from({ length: 3 }) as _}
						<article class="roling-card roling-card-skeleton" aria-hidden="true">
							<div class="roling-card-skeleton-head"><Skeleton w="55%" h={14} /><Skeleton w={56} h={18} r={999} /></div>
							<Skeleton w="42%" h={11} />
							<div class="roling-card-skeleton-grid">
								<div><Skeleton w={52} h={9} /><Skeleton w={64} h={12} kelas="mt-1.5" /></div>
								<div><Skeleton w={52} h={9} /><Skeleton w={64} h={12} kelas="mt-1.5" /></div>
								<div><Skeleton w={52} h={9} /><Skeleton w={64} h={12} kelas="mt-1.5" /></div>
							</div>
						</article>
					{/each}
				{:else}
					<p class="roling-cards-empty">Belum ada santri di kelompok ini.</p>
				{/if}
			{/each}
		</div>

		<div class="roling-table-scroll overflow-x-auto" use:paginasiDinamis={{ onSize: (n: number) => { pageSize = n; if (page > pageCount) page = pageCount; }, data: visible.length }}>
			<table class="w-full min-w-[900px] text-left text-sm">
				<thead class="bg-cream text-xs uppercase text-muted">
					<tr>
						<th class="w-14 px-3 py-3 text-center font-semibold">No</th>
						<th class="px-3 py-3 font-semibold">NIS</th>
						<th class="px-3 py-3 font-semibold">Nama</th>
						<th class="px-3 py-3 font-semibold">Kelas</th>
						<th class="px-3 py-3 font-semibold">Hafalan</th>
						<th class="px-3 py-3 font-semibold">Rolling Akhir</th>
						<th class="px-3 py-3 font-semibold">Rolling Baru</th>
						<th class="w-40 px-3 py-3 text-center font-semibold">Aksi</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-line">
					{#each pageRows as student, index}
						<tr class:is-highlighted={highlightNis === student.nis}>
							<td class="px-3 py-3 text-center text-muted" data-label="No">{(page - 1) * pageSize + index + 1}</td>
							<td class="whitespace-nowrap px-3 py-3 font-medium text-ink" data-label="NIS">{student.nis}</td>
							<td class="px-3 py-3" data-label="Nama">
								<div class="font-medium text-ink">{student.nama}</div>
							</td>
							<td class="whitespace-nowrap px-3 py-3 text-muted" data-label="Kelas">{student.kelas || '—'}</td>
							<td class="whitespace-nowrap px-3 py-3 font-medium text-ink" data-label="Hafalan">{formatPosisi(student.posisi_kini_k)}</td>
							<td class="whitespace-nowrap px-3 py-3 font-medium text-ink" data-label="Rolling Akhir">{#if Number(student.rolling_akhir)}{formatPosisi(student.rolling_akhir)}{:else}<span class="text-muted">-</span>{/if}</td>
							<td class="whitespace-nowrap px-3 py-3 font-medium text-ink" data-label="Rolling Baru">{#if Number(student.rolling_baru)}{formatPosisi(student.rolling_baru)}{:else}<span class="text-muted">-</span>{/if}</td>
							<td class="px-3 py-3 text-center" data-label="Aksi">
								<div class="roling-actions">
									<Button type="button" size="sm" variant="secondary" class={Number(student.sudah_input) ? 'is-changed' : ''} disabled={!canEdit || !selectedSession || dateLocked} onclick={() => openDetail(student)}>{Number(student.sudah_input) ? 'Edit' : 'Input'}</Button>
									<Button type="button" size="sm" variant="secondary" onclick={() => openHistory(student)}>Riwayat</Button>
								</div>
							</td>
						</tr>
					{:else}
						<tr>
							<td colspan="8" class="p-4">
								{#if loading}<SkeletonTabel baris={5} kolom={8} />
								{:else}<p class="p-4 text-center text-muted">Belum ada santri di kelompok ini.</p>{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		{#if pageCount > 1}
			<div data-paginasi class="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
				<span>Menampilkan {visible.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, visible.length)} dari {visible.length} santri</span>
				<div class="flex items-center gap-2">
					<button type="button" disabled={page <= 1} onclick={() => page--} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Sebelumnya</button>
					<span class="pagination-active" aria-current="page">Halaman {page}/{pageCount}</span>
					<button type="button" disabled={page >= pageCount} onclick={() => page++} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Berikutnya</button>
				</div>
			</div>
		{/if}
	{/if}
</section>

{#if detail}
	<div role="dialog" aria-modal="true" aria-label={`Input rolling ${detail.nama}`} tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4">
		<form onsubmit={save} class="dialog-panel max-h-[90dvh] w-full max-w-xl overflow-auto rounded-xl bg-white p-5">
			<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => { detail = null; error = ''; }} disabled={saving}>×</button>
			<h3 class="text-lg font-semibold text-ink">Input rolling · {detail.nama}</h3>
			<p class="mt-1 text-xs text-muted">Mursyid: {detail.nama_mursyid || '—'} · Sesi {namaSesi(selectedSession)} · {formatTanggal(date)}</p>

			{#if pemilikSalah}
				<p role="alert" class="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
					Santri ini terdata di <strong>mursyid {detail.nama_mursyid || 'lain'}</strong>, bukan di akun Anda{user.nama ? ` (${user.nama})` : ''}. Input rolling tidak dapat dilakukan.
				</p>
			{:else if dateLocked}
				<p role="alert" class="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
					Tanggal {formatTanggal(date)} sudah lewat. Ajukan izin edit rolling dan tunggu persetujuan admin sebelum mengisi.
				</p>
			{/if}

			<div class="roll-summary mt-4">
				<div><span>Hafalan</span><strong>{formatPosisi(detail.posisi_kini_k)}</strong></div>
				<div><span>Rolling Akhir</span><strong>{Number(detail.rolling_akhir) ? formatPosisi(detail.rolling_akhir) : '-'}</strong></div>
				<div><span>Acuan input</span><strong>{detail.acuan ? formatPosisi(detail.acuan) : 'Belum ada'}</strong></div>
			</div>

			{#if !Number(detail.acuan)}
				<p class="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Santri ini belum memiliki acuan rolling. Lengkapi rolling awal melalui Setoran Harian terlebih dahulu.</p>
			{:else if !targetTersedia.length}
				<p role="alert" class="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
					Belum ada target rolling yang sah. Target harus berada di halaman 5, 10, 15, atau 20, melewati acuan {formatPosisi(detail.acuan)}, dan tidak melebihi hafalan santri saat ini ({formatPosisi(detail.posisi_kini_k)}).
					{#if targetBerikutnya && posisiHafalan < targetBerikutnya.posisi}
						Target berikutnya setelah acuan yang harus dicapai: {formatPosisi(targetBerikutnya.posisi)}.
					{/if}
				</p>
			{/if}

			<div class="mt-4 grid gap-3 sm:grid-cols-2">
				<!-- Memakai div, bukan label: klik di teks label tidak boleh mengaktifkan kolom isian. -->
				<div class="roll-field">
					<span id="roll-juz-label">Juz</span>
					<select bind:value={detail.juz} required class="field" aria-labelledby="roll-juz-label" onchange={ubahJuz} class:is-placeholder={!detail.juz}>
						<option value="">-</option>
						{#each Array.from({ length: 30 }, (_, i) => i + 1) as juz}
							<option value={String(juz)} disabled={!juzAdaTarget(juz)}>{juz}</option>
						{/each}
					</select>
				</div>
				<div class="roll-field">
					<span id="roll-halaman-label">Halaman</span>
					<select bind:value={detail.halaman} required class="field" aria-labelledby="roll-halaman-label" class:is-placeholder={!detail.halaman}>
						<option value="">-</option>
						{#each [5, 10, 15, 20] as halaman}
							<option value={String(halaman)} disabled={!halamanAdaTarget(detail.juz, halaman)}>{halaman}</option>
						{/each}
					</select>
				</div>
				<div class="roll-field sm:col-span-2">
					<span id="roll-hasil-label">Hasil</span>
					<select bind:value={detail.hasil} required class="field" aria-labelledby="roll-hasil-label" class:is-placeholder={!detail.hasil}>
						<option value="" disabled>Pilih hasil</option>
						<option>Lulus</option>
						<option>Tidak Lulus</option>
					</select>
				</div>
				{#if !hasilDipilih}
					<p class="rounded-lg bg-cream p-3 text-xs text-muted sm:col-span-2">Pilih hasil rolling terlebih dahulu.</p>
				{:else}
					{#each [['kelancaran', 'Kelancaran'], ['fashohah', 'Fashohah'], ['tajwid', 'Tajwid']] as [key, label]}
						<div class="roll-kategori sm:col-span-2" class:tanpa-nilai={hasilEfektif !== 'Lulus'}>
							{#if hasilEfektif === 'Lulus'}
								<div class="roll-field">
									<span id={`roll-${key}-label`}>{label}</span>
									<select bind:value={detail[key]} required class="field" aria-labelledby={`roll-${key}-label`}>
										<option value="">Pilih nilai...</option>
										{#each grades as [value, text]}
											<option value={value}>{text}</option>
										{/each}
									</select>
								</div>
							{/if}
							<div class="roll-field">
								<span id={`roll-catatan-${key}-label`}>Catatan {label} <em class="roll-opsional">(opsional)</em></span>
								<input
									type="text"
									bind:value={detail[`catatan_${key}`]}
									maxlength="300"
									placeholder={`Tulis catatan ${label.toLowerCase()} bila perlu...`}
									class="field"
									aria-labelledby={`roll-catatan-${key}-label`}
								/>
							</div>
						</div>
					{/each}
					{#if hasilEfektif !== 'Lulus'}
						<p class="rounded-lg bg-cream p-3 text-xs text-muted sm:col-span-2">Hasil tidak lulus tidak memerlukan nilai dan tidak mengubah rolling baru. Catatan per aspek tetap boleh diisi.</p>
					{/if}
				{/if}
				<div class="roll-field sm:col-span-2">
					<span id="roll-catatan-label">Catatan lainnya <em class="roll-opsional">(opsional)</em></span>
					<textarea bind:this={catatanLainEl} bind:value={detail.catatan} rows="1" maxlength="300" placeholder="Catatan umum di luar ketiga penilaian..." class="field roll-catatan-lain" aria-labelledby="roll-catatan-label" oninput={(event) => aturTinggiCatatan(event.currentTarget)}></textarea>
				</div>
			</div>

			{#if Number(detail.acuan)}
				{#if detail.juz && detail.halaman}
					<div class="roll-target mt-3" class:is-invalid={!targetValid}>
						<span>Dari <strong>{formatPosisi(detail.acuan)}</strong> ke <strong>{formatPosisi(targetPosisi)}</strong> · jarak <strong>{selisihTarget} halaman</strong></span>
						{#if targetValid}
							<span class="roll-target-ok">Sesuai aturan: target di halaman 5/10/15/20 dan tidak melebihi hafalan {formatPosisi(posisiHafalan)}.</span>
						{:else}
							<span class="roll-target-bad">{alasanTarget}</span>
						{/if}
					</div>
				{:else if targetTersedia.length}
					<div class="roll-target mt-3"><span>Pilih Juz dan Halaman target rolling.</span></div>
				{/if}
			{/if}


			<div class="mt-4 flex justify-end gap-2">
				<Button type="button" variant="secondary" onclick={() => { detail = null; error = ''; }} disabled={saving}>Batal</Button>
				<Button type="submit" disabled={saving || !bolehSimpan}>{saving ? 'Menyimpan…' : 'Simpan rolling'}</Button>
			</div>
		</form>
	</div>
{/if}

{#if history}
	<div class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4">
		<div role="dialog" aria-modal="true" aria-label={`Riwayat rolling ${history.nama}`} class="dialog-panel max-h-[90dvh] w-full max-w-3xl overflow-auto rounded-xl bg-white p-5">
			<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => (history = null)}>×</button>
			<h3 class="text-lg font-semibold text-ink">Riwayat · {history.nama}</h3>
			<p class="mt-1 text-xs text-muted">{history.nis} · {history.kelas || '—'} · {formatTanggal(date)}</p>

			<section class="history-block">
				<h4>Rolling sebelumnya</h4>
				{#if history.rolling}
					<div class="history-rolling">
						<div><span>Tanggal</span><strong>{formatTanggalSingkat(history.rolling.tanggal)}</strong></div>
						{#if history.rolling.sesi}<div><span>Sesi</span><strong>{namaSesi(history.rolling.sesi)}</strong></div>{/if}
						<div><span>Dari</span><strong>{formatPosisi(history.rolling.posisi_dari)}</strong></div>
						<div><span>Sampai</span><strong>{formatPosisi(history.rolling.posisi_sampai)}</strong></div>
						<div><span>Hasil</span><strong>{history.rolling.hasil || '—'}</strong></div>
						<div><span>Kualitas</span><strong>{history.rolling.kualitas ?? '—'}</strong></div>
					</div>
					<p class="history-note">Mursyid: {history.rolling.nama_mursyid || '—'}</p>
					{#if history.rolling.catatan_kelancaran || history.rolling.catatan_fashohah || history.rolling.catatan_tajwid || history.rolling.catatan}
						<div class="history-notes">
							{#each [['kelancaran', 'Kelancaran'], ['fashohah', 'Fashohah'], ['tajwid', 'Tajwid']] as [key, label]}
								{#if history.rolling[`catatan_${key}`]}
									<p><strong>{label}{history.rolling[key] ? ` (${history.rolling[key]})` : ''}:</strong> {history.rolling[`catatan_${key}`]}</p>
								{/if}
							{/each}
							{#if history.rolling.catatan}
								<p><strong>Catatan lainnya:</strong> {history.rolling.catatan}</p>
							{/if}
						</div>
					{/if}
				{:else}
					<p class="history-empty">Belum ada rolling sebelumnya.</p>
				{/if}
			</section>

			<section class="history-block">
				<h4>Muroja'ah H, H-1, H-2</h4>
				<p class="history-note">Informasi muroja'ah dari Setoran Harian. Tidak membatasi input rolling.</p>
				{#each tigaHari(history.sampai) as hari}
					{@const dataHari = murojaahHari(hari)}
					<div class="history-day" class:is-empty={!dataHari}>
						<strong>{formatTanggal(hari)}</strong>
						<div class="history-sessions">
							{#each sessionOrder as sesi}
								<div>
									<span>{namaSesi(sesi)}</span>
									<strong>{dataHari?.[`murajaah_${sesi}`] || '—'}</strong>
								</div>
							{/each}
						</div>
					</div>
				{/each}
			</section>
		</div>
	</div>
{/if}

{#if requestOpen}
	<div role="dialog" aria-modal="true" aria-label="Ajukan izin edit rolling" tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4">
		<form onsubmit={kirimAjukan} class="dialog-panel w-full max-w-lg rounded-2xl bg-white p-5">
			<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => (requestOpen = false)}>×</button>
			<h3 class="text-lg font-semibold text-ink">Ajukan izin edit rolling</h3>
			<p class="mt-2 text-sm text-muted">Tanggal <strong class="text-ink">{formatTanggal(date)}</strong> · {kelompokAktif?.nama || '—'}</p>
			<div class="mt-4 block text-sm font-medium"><span id="roll-alasan-label">Alasan pengajuan</span>
				<textarea bind:value={requestReason} required rows="3" placeholder="mis. rolling lupa dicatat pada hari tersebut" class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5" aria-labelledby="roll-alasan-label"></textarea>
			</div>
			<div class="mt-4 flex justify-end gap-2">
				<Button type="button" variant="secondary" onclick={() => (requestOpen = false)} disabled={requestSaving}>Batal</Button>
				<Button type="submit" disabled={requestSaving || !requestReason.trim()}>{requestSaving ? 'Mengirim…' : 'Kirim permintaan'}</Button>
			</div>
		</form>
	</div>
{/if}

<style>
	.field { display:block; width:100%; margin-top:4px; padding:8px 12px; border:1px solid var(--color-line); border-radius:8px; background:var(--color-paper); }
	.roling-controls select.is-placeholder:not(:disabled),
	.roll-field select.is-placeholder:not(:disabled) { color:var(--color-muted) !important; }
	.roling-controls select option,
	.roll-field select option { color:var(--ds-field-text); }
	.roling-controls select option[value=''],
	.roll-field select option[value=''] { color:var(--color-muted); }
	.roll-field select option:not(:disabled) { font-weight:600; }
	.roll-field select option:disabled { color:var(--color-muted) !important; opacity:.55; }
	.roll-field { display:block; font-size:var(--ds-font-label); font-weight:600; line-height:1.3; color:var(--color-ink); }
	.roll-opsional { font-style:normal; font-weight:500; color:var(--color-muted); }
	.dialog-panel textarea.roll-catatan-lain.field {
		height: 40px !important;
		min-height: 40px !important;
		max-height: 120px !important;
		padding: 10px 12px !important;
		line-height: 18px !important;
		resize: none;
		overflow-y: auto;
	}
	.roll-kategori { display:grid; gap:10px 12px; }
	@media (min-width:640px) {
		.roll-kategori:not(.tanpa-nilai) { grid-template-columns:minmax(0, 11rem) minmax(0, 1fr); align-items:end; }
	}
	.roling-search-field { position:relative; min-width:0; }
	.roling-search-input { display:block !important; width:100% !important; min-width:0 !important; }
	.roling-search-results { position:absolute; z-index:30; left:0; right:0; top:calc(100% + 4px); max-height:260px; overflow:auto; border:1px solid var(--color-line); border-radius:0; background:var(--color-paper); box-shadow:0 14px 30px rgba(20,35,27,.16); }
	.roling-search-item { display:flex; align-items:center; justify-content:space-between; gap:12px; width:100%; padding:9px 12px; border:0; border-bottom:1px solid var(--color-line); background:transparent; text-align:left; }
	.roling-search-item:last-child { border-bottom:0; }
	.roling-search-item:hover, .roling-search-item[aria-selected='true'] { background:color-mix(in srgb, var(--color-leaf) 10%, transparent); }
	.roling-search-name { min-width:0; overflow:hidden; color:var(--color-ink); font-size:12.5px; font-weight: 600; text-overflow:ellipsis; white-space:nowrap; }
	.roling-search-meta { flex:0 0 auto; color:var(--color-muted); font-size:11px; white-space:nowrap; }
	.roling-search-empty { margin:0; padding:12px; color:var(--color-muted); font-size:12px; }
	.roling-libur { padding:12px 14px; border:1px solid #f1ddb0; background:#fdf4e3; color:#7c5a12; }
	.roling-libur strong { display:block; font-size:13px; }
	.roling-libur p { margin:3px 0 0; font-size:12px; line-height:1.5; }
	.roling-empty { padding:40px 20px; text-align:center; }
	.roling-empty strong { display:block; color:var(--color-ink); font-size:15px; }
	.roling-empty p { max-width:520px; margin:6px auto 0; color:var(--color-muted); font-size:12px; line-height:1.55; }
	.roling-card-skeleton { display:grid; gap:10px; }
	.roling-card-skeleton-head { display:flex; align-items:center; justify-content:space-between; gap:12px; }
	.roling-card-skeleton-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; padding-top:8px; border-top:1px solid var(--color-line); }
	.roling-cards { display:none; }
	.roling-table-scroll tbody tr { transition:background-color 600ms ease; }
	.roling-card { display:flex; flex-direction:column; gap:10px; min-width:0; padding:14px; border:1px solid var(--color-line); border-radius:var(--ds-radius-card,0); background:var(--color-paper); transition:background-color 600ms ease; }
	.roling-card.is-highlighted, .roling-table-scroll tbody tr.is-highlighted { background:color-mix(in srgb, var(--color-leaf) 14%, var(--color-paper)); }
	.roling-card-head { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; }
	.roling-card-title { min-width:0; }
	.roling-card-title strong { display:block; color:var(--color-ink); font-size:14px; font-weight: 600; line-height:1.3; overflow-wrap:anywhere; }
	.roling-card-title span { display:block; margin-top:2px; color:var(--color-muted); font-size:11.5px; line-height:1.4; }
	.roling-card-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px 12px; margin:0; }
	.roling-card-grid div { min-width:0; }
	.roling-card-grid dt { color:var(--color-muted); font-size:9.5px; font-weight:700; letter-spacing:.05em; text-transform:uppercase; }
	.roling-card-grid dd { margin:2px 0 0; color:var(--color-ink); font-size:12.5px; line-height:1.35; overflow-wrap:anywhere; }
	.roling-card-actions { display:flex; flex-wrap:wrap; gap:8px; padding-top:2px; }
	.roling-card-actions :global(.ui-button),
	.roling-actions :global(.ui-button) { min-width:82px; }
	.roling-card-actions :global(.ui-button.is-changed),
	.roling-actions :global(.ui-button.is-changed) { border-color:#d97706 !important; background:#f59e0b !important; color:#fff !important; }
	.roling-actions { display:flex; justify-content:center; gap:8px; }
	.roling-cards-empty { grid-column:1/-1; padding:28px 12px; color:var(--color-muted); text-align:center; font-size:13px; }
	.edit-aktif { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
	.edit-countdown { display:inline-block; min-width:52px; padding:1px 6px; border:1px solid #bbf7d0; background:#ecfdf5; color:#065f46; font-variant-numeric:tabular-nums; text-align:center; }
	.edit-countdown-inline { display:inline-flex; align-items:center; min-height:var(--ds-button-height-sm); padding:4px 10px; border:1px solid #bbf7d0; background:#f0fdf4; color:#166534; font-size:11px; font-weight:700; font-variant-numeric:tabular-nums; white-space:nowrap; }
	.edit-aktif :global(.ui-button.is-green) { border-color:#15803d !important; background:#16a34a !important; color:#fff !important; }
	.edit-notice { display:flex; align-items:flex-start; gap:10px; padding:10px 12px; border:1px solid var(--color-line); border-radius:10px; }
	.edit-notice-icon { display:grid; place-items:center; flex-shrink:0; width:26px; height:26px; border-radius:999px; font-size:13px; font-weight:700; }
	.edit-notice-copy { flex:1; min-width:0; }
	.edit-notice-title { font-size:12px; font-weight:700; }
	.edit-notice-detail { margin-top:1px; font-size:11px; }
	.edit-notice-reason { margin-top:2px; font-size:10.5px; line-height:1.45; opacity:.82; }
	.edit-notice :global(.ui-button) { flex-shrink:0; }
	.edit-notice.is-approved { border-color:#bfe3cb; background:#effaf2; color:#0a5c2e; }
	.edit-notice.is-approved .edit-notice-icon { background:#d7f2e3; color:#0a5c2e; }
	.edit-notice.is-rejected { border-color:#f3c7cf; background:#fdf2f4; color:#9f1f35; }
	.edit-notice.is-rejected .edit-notice-icon { background:#f9dde2; color:#9f1f35; }
	.edit-notice.is-pending { border-color:#f0d3a4; background:#fdf6e7; color:#8a5a12; }
	.edit-notice.is-pending .edit-notice-icon { background:#f7e2b8; color:#8a5a12; }
	.roll-summary { display:flex; flex-wrap:wrap; gap:8px; padding:0; border:0; border-radius:0; background:transparent; }
	.roll-summary > div { flex:1 1 72px; min-width:0; padding:10px; border:1px solid var(--color-line); border-left:3px solid var(--color-leaf); border-radius:var(--ds-radius-control); background:var(--color-paper); }
	.roll-summary span { display:block; color:var(--color-muted); font-size:10px; font-weight:700; letter-spacing:.05em; text-transform:uppercase; }
	.roll-summary strong { display:block; margin-top:2px; color:var(--color-ink); font-size:13px; }
	.roll-target { display:flex; flex-wrap:wrap; align-items:center; gap:6px 14px; padding:9px 11px; border:1px solid #bfe3cb; border-radius:9px; background:#f2fbf5; font-size:12px; color:#0a5c2e; }
	.roll-target.is-invalid { border-color:#f3c7cf; background:#fdf2f4; color:#9f1f35; }
	.roll-target-ok { font-weight:600; }
	.roll-target-bad { font-weight:600; }
	.history-block { margin-top:16px; padding-top:14px; border-top:1px solid var(--color-line); }
	.history-block h4 { font-size:13px; font-weight:700; color:var(--color-ink); }
	.history-rolling { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; margin-top:10px; }
	.history-rolling div { padding:8px 10px; border:1px solid var(--color-line); border-radius:8px; background:var(--color-paper); }
	.history-rolling span { display:block; color:var(--color-muted); font-size:10px; font-weight:700; letter-spacing:.05em; text-transform:uppercase; }
	.history-rolling strong { display:block; margin-top:2px; font-size:13px; color:var(--color-ink); }
	.history-note { margin-top:6px; color:var(--color-muted); font-size:11.5px; line-height:1.45; }
	.history-notes { display:grid; gap:4px; margin-top:8px; padding:9px 10px; border:1px solid var(--color-line); background:var(--color-cream, #f7f5ef); }
	.history-notes p { margin:0; color:var(--color-muted); font-size:11.5px; line-height:1.45; overflow-wrap:anywhere; }
	.history-notes strong { color:var(--color-ink); font-weight:600; }
	.history-empty { margin-top:8px; color:var(--color-muted); font-size:13px; }
	.history-day { margin-top:8px; padding:10px; border:1px solid var(--color-line); border-radius:9px; }
	.history-day.is-empty { opacity:.7; }
	.history-day > strong { display:block; font-size:12px; color:var(--color-ink); }
	.history-sessions { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; margin-top:6px; }
	.history-sessions div { min-width:0; }
	.history-sessions span { display:block; color:var(--color-muted); font-size:10px; font-weight:700; letter-spacing:.05em; text-transform:uppercase; }
	.history-sessions strong { display:block; margin-top:1px; font-size:13px; font-weight:600; color:var(--color-ink); overflow-wrap:anywhere; }
	@media (max-width:1023px) {
		.roling-cards { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; padding:0 0 4px; }
		.roling-table-scroll { display:none; }
	}
	@media (max-width:767px) {
		.roling-cards { grid-template-columns:1fr; }
		.roling-card-actions :global(button) { flex:1 1 calc(50% - 4px); min-height:42px; justify-content:center; }
		.history-rolling { grid-template-columns:1fr 1fr; }
		.history-sessions { grid-template-columns:1fr; }
	}
</style>
