<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { toast } from '#lib/toast.js';
	import { hitungAngka } from '#lib/actions/number-counter.js';
	import Skeleton from '../ui/Skeleton.svelte';
	import { formatTanggal, formatTanggalSingkat } from '#lib/tanggal.js';
	import { MENU_ITEMS, idMenuBawaan } from '#lib/menu-akses.js';
	let { user } = $props();
	let summary = $state<any>(null);
	let pendingApprovals = $state<any[]>([]);
	let errorMessage = $state('');
	let loading = $state(true);
	$effect(() => { if (errorMessage) { const pesan = errorMessage; errorMessage = ''; toast.error(pesan); } });
	const canApprove = $derived(user.peran.some((role: string) => ['admin', 'super_admin'].includes(role)));
	const menuAkses = $derived(new Set(user.menu_akses ?? idMenuBawaan(user.peran)));
	// Hanya menu aktif (bukan "segera hadir") yang boleh tampil sebagai pintasan.
	const menuAktif = $derived(MENU_ITEMS.filter((item) => menuAkses.has(item.id) && !item.segera).map((item) => item.id));
	const aktif = (idMenu: string) => menuAktif.includes(idMenu);
	// Ringkasan singkat per menu; menu tanpa ringkasan tidak dimasukkan ke Akses cepat.
	const ringkasanMenu: Record<string, string> = {
		pengguna: 'Asatidz, Staf, Santri, dan Kelompok',
		santri: 'Data induk dan status santri',
		kelompok: "Kelompok Tasmi' dan muhaffidh",
		setoran: 'Kehadiran, ziyadah, dan murajaah',
		roling: 'Posisi hafalan dan kualitas',
		pantau: 'Pantau kelengkapan input setoran',
		rekap: 'Rekap BMTK',
		alihkan: 'Alihkan kelompok',
		pengaturan: 'Sesi, wilayah, dan pengaturan aplikasi',
		tahun: 'Tahun ajaran, Mid, dan hari efektif',
		koreksi: 'Setujui koreksi input setoran'
	};
	const visibleShortcuts = $derived(MENU_ITEMS
		.filter((item) => aktif(item.id) && ringkasanMenu[item.id])
		.map((item) => ({ name: item.name, description: ringkasanMenu[item.id], href: item.href, icon: item.icon })));
	const bisaKoreksi = $derived(aktif('koreksi'));
	// Dua peran mudir belum punya menu sendiri; untuk sementara Beranda tetap
	// menampilkan ringkasan agar dashboard tidak kosong.
	const peranMudir = $derived(user.peran.some((role: string) => ['mudir_aam', 'mudir_ketahfidhan'].includes(role)));
	const peranMuhaffidh = $derived(user.peran.includes('muhaffidh'));
	const peranMursyid = $derived(user.peran.includes('mursyid'));
	const tampilRingkasan = (idMenu: string) => peranMudir || aktif(idMenu);
	function toneStat(label: string) {
		if (/belum/i.test(label)) return 'tint-sand';
		if (/setoran|roling|mid/i.test(label)) return 'tint-mint';
		return 'tint-sage';
	}
	function toneAkses(href: string) {
		if (/santri|kelompok|pengguna/.test(href)) return 'tint-sage';
		if (/setoran|roling|pantau/.test(href)) return 'tint-mint';
		if (/rekap|alihkan|koreksi/.test(href)) return 'tint-sand';
		return 'tint-sage';
	}
	const jumlahKartu = $derived(
		(tampilRingkasan('santri') ? 3 : 0)
		+ (tampilRingkasan('kelompok') ? 1 : 0)
		+ (tampilRingkasan('pengguna') ? 2 : 0)
		+ (tampilRingkasan('setoran') ? 1 : 0)
		+ (tampilRingkasan('roling') ? 1 : 0)
		+ (tampilRingkasan('tahun') ? 1 : 0)
		+ (peranMuhaffidh ? 1 : 0)
		+ (peranMursyid ? 2 : 0)
	);

	async function muat() {
		try {
			// Hanya ambil data yang menunjang kartu ringkasan yang boleh dilihat peran ini.
			const perluHitung = tampilRingkasan('setoran') || tampilRingkasan('roling');
			const perluPribadi = peranMuhaffidh || peranMursyid;
			const [diagnosis, years, students, groups, people, periods, pribadi] = await Promise.all([
				perluHitung ? api('/master/diagnosa') : Promise.resolve({ tabel: [] }),
				tampilRingkasan('tahun') ? api('/master/tahun') : Promise.resolve([]),
				tampilRingkasan('santri') ? api('/santri') : Promise.resolve([]),
				tampilRingkasan('kelompok') ? api('/master/kelompok') : Promise.resolve([]),
				tampilRingkasan('pengguna') ? api('/orang') : Promise.resolve([]),
				tampilRingkasan('tahun') ? api('/periode') : Promise.resolve([]),
				perluPribadi ? api('/operasional/ringkasan-pribadi').catch(() => null) : Promise.resolve(null)
			]);
			const counts = Object.fromEntries(diagnosis.tabel.map((table: any) => [table.tabel, table.jumlah]));
			if (canApprove && bisaKoreksi) {
				const [setoran, rolling] = await Promise.all([
					api('/operasional/permintaan-edit').catch(() => []),
					api('/operasional/permintaan-edit-roling').catch(() => [])
				]);
				pendingApprovals = [
					...(Array.isArray(setoran) ? setoran.map((row: any) => ({ ...row, jenis: 'setoran' })) : []),
					...(Array.isArray(rolling) ? rolling.map((row: any) => ({ ...row, jenis: 'rolling' })) : [])
				].filter((row: any) => row.status === 'diajukan');
			}
			summary = {
				students: students.length,
				activeStudents: students.filter((student: any) => student.status === 'Aktif').length,
				unassigned: students.filter((student: any) => !student.kelompok_id).length,
				groups: groups.length,
				teachers: people.filter((person: any) => person.peran.some((role: string) => ['muhaffidh', 'mursyid', 'mudir_aam', 'mudir_ketahfidhan'].includes(role))).length,
				staff: people.filter((person: any) => person.peran.some((role: string) => ['admin', 'sekretaris', 'operator', 'super_admin'].includes(role))).length,
				setoran: counts.setoran_harian || 0,
				roling: counts.roling || 0,
				periods: periods.length,
				year: years.find((year: any) => year.status === 'Aktif') || years[0] || null,
				pribadi: pribadi || {}
			};
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Ringkasan belum dapat dimuat.';
		} finally { loading = false; }
	}

	onMount(() => { void muat(); });

	const cards = $derived(summary ? [
		...(peranMuhaffidh && summary.pribadi?.muhaffidh ? [
			{ label: 'Anggota kelompok', value: summary.pribadi.muhaffidh.anggota, icon: '◉' }
		] : []),
		...(peranMursyid && summary.pribadi?.mursyid ? [
			{ label: "Kelompok tasmi' rolling", value: summary.pribadi.mursyid.kelompok, icon: '▤' },
			{ label: 'Santri anggota rolling', value: summary.pribadi.mursyid.santri, icon: '◉' }
		] : []),
		...(tampilRingkasan('santri') ? [
			{ label: 'Santri aktif', value: summary.activeStudents, icon: '◎' },
			{ label: 'Total santri', value: summary.students, icon: '◍' },
			{ label: 'Belum berkelompok', value: summary.unassigned, icon: '⌂' }
		] : []),
		...(tampilRingkasan('kelompok') ? [{ label: 'Kelompok', value: summary.groups, icon: '▦' }] : []),
		...(tampilRingkasan('pengguna') ? [
			{ label: 'Asatidz', value: summary.teachers, icon: '✎' },
			{ label: 'Staf BMTK', value: summary.staff, icon: '☰' }
		] : []),
		...(tampilRingkasan('setoran') ? [{ label: 'Setoran tercatat', value: summary.setoran, icon: '✓' }] : []),
		...(tampilRingkasan('roling') ? [{ label: 'Roling', value: summary.roling, icon: '↗' }] : []),
		...(tampilRingkasan('tahun') ? [{ label: 'Mid / periode', value: summary.periods, icon: '▤' }] : [])
	] : []);
</script>

<section class="home-card greeting home-hero">
	<div class="flex flex-wrap items-center justify-between gap-5">
		<div class="min-w-0">
			<p class="text-xs text-muted">Beranda · Ringkasan aplikasi</p>
			<h2 class="mt-1 text-xl font-semibold text-ink sm:text-2xl">Selamat datang, {user.nama}</h2>
			<p class="mt-1 max-w-2xl text-sm leading-6 text-muted">Satu sumber data dari setoran harian, roling, UHQ, sampai Raport Ketahfidhan.</p>
			<div class="mt-3 flex flex-wrap gap-2">{#each user.peran as role}<span class="rounded-full bg-cream px-2.5 py-1 text-[11px] text-muted">{role.replaceAll('_', ' ')}</span>{/each}</div>
		</div>
		{#if tampilRingkasan('tahun')}
			<div class="greeting-year hero-year text-right">
				<p class="text-[11px] uppercase tracking-wide text-muted">Tahun ajaran</p>
				{#if loading}
					<p class="mt-1 flex justify-end"><Skeleton w={110} h={18} /></p>
					<p class="mt-1 flex justify-end"><Skeleton w={64} h={10} /></p>
				{:else}
					<p class="mt-1 text-lg font-bold text-ink">{summary?.year?.nama || 'Belum ada'}</p>
					<p class="mt-1 text-xs font-semibold text-leaf">{summary?.year?.status || '—'}</p>
				{/if}
			</div>
		{/if}
	</div>
</section>

{#if canApprove && bisaKoreksi}
	<section class="home-card approval-card" class:has-pending={pendingApprovals.length > 0}>
		<div class="approval-head">
			<div>
				<h3>Persetujuan edit setoran &amp; rolling</h3>
				{#if loading}
					<p class="approval-lead"><Skeleton w={220} h={12} /></p>
				{:else if pendingApprovals.length}
					<p class="approval-lead"><strong>{pendingApprovals.length} permintaan</strong> menunggu persetujuan Anda.</p>
				{:else}
					<p class="approval-lead">Tidak ada permintaan edit yang menunggu.</p>
				{/if}
			</div>
			<a href="/app/koreksi" class="approval-manage">Kelola di Koreksi Input →</a>
		</div>
		{#if pendingApprovals.length}
			<div class="approval-messages">
				{#each pendingApprovals as row}
					<a href="/app/koreksi" class="approval-message">
						<span class="approval-dot" aria-hidden="true">!</span>
						<span class="approval-message-copy">
							<strong>{row.nama_kelompok || row.kode_kelompok || '—'} · {formatTanggal(row.tanggal)}</strong>
							<small>{row.jenis === 'rolling' ? 'Rolling' : 'Setoran'} · {row.diajukan_oleh || '—'} mengajukan: {row.alasan}</small>
						</span>
						<span class="approval-since">{formatTanggalSingkat(row.created_at)}</span>
					</a>
				{/each}
			</div>
		{/if}
	</section>
{/if}

{#if loading && jumlahKartu}
	<section class="stats" aria-label="Memuat ringkasan" aria-busy="true">
		{#each Array.from({ length: jumlahKartu }) as _, i}
			<div class={`stat stat-skeleton ${['tint-sage', 'tint-mint', 'tint-sand'][i % 3]}`}>
				<div class="stat-skeleton-copy">
					<Skeleton w={72} h={10} />
					<Skeleton w={54} h={22} kelas="mt-2" />
				</div>
				<Skeleton w={32} h={32} r={9} />
			</div>
		{/each}
	</section>
{:else if cards.length}
	<section class={`stats${peranMuhaffidh || peranMursyid ? ' stats-pribadi' : ''}`}>
		{#each cards as item}
			<div class={`stat ${toneStat(item.label)}`}><div><p>{item.label}</p><strong><span use:hitungAngka={item.value}>{item.value}</span></strong></div><span class="stat-icon" aria-hidden="true">{item.icon}</span></div>
		{/each}
	</section>
{/if}

{#if visibleShortcuts.length}
	<section class="home-card">
		<h3>Akses cepat</h3>
		<div class="shortcuts">
			{#each visibleShortcuts as item}
				<a href={item.href} class={`shortcut ${toneAkses(item.href)}`}>
					<span class="shortcut-icon">{item.icon}</span>
					<span class="shortcut-copy"><strong>{item.name}</strong><small>{item.description}</small></span>
				</a>
			{/each}
		</div>
	</section>
{/if}

<section class="home-card">
	<h3>Tentang aplikasi</h3>
	<p class="about">Aplikasi Halaqah membantu Ma'had mencatat setoran dan roling harian, menghitung Nilai Proses per Mid dan Semester, mengelola Ujian Hifdz Al-Qur'an, lalu menerbitkan Raport Ketahfidhan. Setiap angka dapat ditelusuri kembali ke catatan harian.</p>
</section>

<style>
	.home-card { margin-bottom:14px; padding:18px; border:1px solid #e4ebe7; border-radius:12px; background:var(--color-paper); box-shadow:0 1px 2px rgba(20,35,27,.035); }
	.home-card.home-hero { position:relative; min-height:166px; display:flex; align-items:center; overflow:hidden; padding:24px 26px; border:1px solid #287447; border-left:5px solid #d9bd69; background:linear-gradient(112deg,#155b37 0%,#1d7043 58%,#327e4b 100%); }
	.home-hero::after { position:absolute; top:-92px; right:20%; width:270px; height:270px; border:24px solid rgb(255 255 255 / .07); border-radius:50%; box-shadow:inset 0 0 0 1px rgb(255 255 255 / .1),0 0 0 22px rgb(255 255 255 / .035); content:''; pointer-events:none; }
	.home-hero > div { position:relative; z-index:1; width:100%; }
	.home-hero :global(h2) { color:#fff; font-size:clamp(23px,2.2vw,30px); letter-spacing:-.035em; }
	.home-hero :global(p) { color:rgb(255 255 255 / .84) !important; }
	.home-hero .hero-year { min-width:172px; padding:13px 16px; border:1px solid rgb(255 255 255 / .55); border-radius:14px; background:rgb(255 255 255 / .94); }
	.home-hero .hero-year p:nth-child(2) { color:var(--color-ink) !important; }
	.home-hero .hero-year p:first-child { color:#617567 !important; }
	.home-hero .hero-year p:last-child { color:var(--color-ember) !important; }
	.home-hero .rounded-full { border-color:rgb(255 255 255 / .28); background:rgb(255 255 255 / .15) !important; color:#fff !important; }
	.greeting :global(h2) { font-size:20px; font-weight:700; }
	.greeting :global(p) { font-size:13px; }
	.stats { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:10px; margin-bottom:14px; }
	.stats.stats-pribadi { grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); }
	.stat { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; padding:14px 16px; border:1px solid #e4ebe7; border-radius:12px; background:var(--color-paper); }
	.stat-skeleton { align-items:center; min-height:76px; }
	.stat-skeleton-copy { flex:1; min-width:0; }
	.stat.tint-sage { border-color:var(--color-line) !important; border-left:4px solid #176a3c !important; background:var(--color-paper) !important; }
	.stat.tint-mint { border-color:var(--color-line) !important; border-left:4px solid #348252 !important; background:var(--color-paper) !important; }
	.stat.tint-sand { border-color:#d6b354 !important; border-left:4px solid #b77c13 !important; background:var(--color-paper) !important; }
	.stat p { color:#7b8a81; font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.05em; }
	.stat strong { display:block; margin-top:4px; color:var(--color-ember); font-size:19px; font-weight:650; }
	.stat-icon { display:grid; place-items:center; width:32px; height:32px; flex-shrink:0; border-radius:10px; background:#176a3c; color:#fff; font-size:15px; }
	.stat.tint-mint .stat-icon { background:#348252; color:#fff; }
	.stat.tint-sand .stat-icon { background:#b77c13; color:#fff; }
	h3 { margin:0 0 12px; font-size:15px; font-weight: 600; }
	.shortcuts { display:grid; grid-template-columns:repeat(auto-fit,minmax(215px,1fr)); gap:8px; }
	.shortcut { display:flex; align-items:center; gap:10px; padding:11px; border:1px solid #e4ebe7; border-radius:12px; color:var(--color-ink); transition:transform .16s ease,background .16s ease,border-color .16s ease,box-shadow .16s ease; }
	.shortcut.tint-sage { background:var(--color-paper); border-color:var(--color-line); border-left:4px solid #176a3c; }
	.shortcut.tint-mint { background:var(--color-paper); border-color:var(--color-line); border-left:4px solid #348252; }
	.shortcut.tint-sand { background:var(--color-paper); border-color:var(--color-line); border-left:4px solid #b77c13; }
	.shortcut:hover { transform:translateY(-2px); background:color-mix(in srgb,var(--color-leaf) 5%,var(--color-paper)); border-color:color-mix(in srgb,var(--color-leaf) 25%,var(--color-line)); box-shadow:0 6px 16px rgb(23 61 43 / .08); }
	.shortcut-icon { display:grid; place-items:center; width:34px; height:34px; flex-shrink:0; border-radius:10px; background:#176a3c; color:#fff; }
	.shortcut.tint-mint .shortcut-icon { background:#348252; color:#fff; }
	.shortcut.tint-sand .shortcut-icon { background:#b77c13; color:#fff; }
	.shortcut-copy { min-width:0; flex:1; }
	.shortcut strong { display:block; font-size:13px; font-weight: 600; }
	.shortcut small { display:block; color:#7b8a81; font-size:11.5px; }
	.about { color:#7b8a81; font-size:13px; }
	.approval-card { border-color:#f0d3a4; background:#fffdf7; }
	.approval-card.has-pending { box-shadow:0 2px 10px rgb(138 90 18 / .08); }
	.approval-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap; }
	.approval-lead { margin:0; color:#7b8a81; font-size:13px; }
	.approval-lead strong { color:#8a5a12; }
	.approval-manage { flex-shrink:0; border:1px solid #f0d3a4; border-radius:var(--ds-radius-control); background:#fff; padding:6px 10px; font-size:12px; font-weight: 600; color:#8a5a12; text-decoration:none; }
	.approval-manage:hover { background:#fdf6e7; }
	.approval-messages { display:grid; gap:6px; margin-top:10px; max-height:190px; overflow:auto; }
	.approval-message { display:flex; align-items:flex-start; gap:9px; padding:8px 10px; border:1px solid #f0e0bf; border-radius:9px; background:#fff; color:var(--color-ink); text-decoration:none; }
	.approval-message:hover { background:#fff9ee; }
	.approval-dot { display:grid; place-items:center; width:20px; height:20px; flex-shrink:0; border-radius:50%; background:#f7e2b8; color:#8a5a12; font-size:11px; font-weight:800; }
	.approval-message-copy { min-width:0; flex:1; }
	.approval-message-copy strong { display:block; font-size:13px; font-weight: 600; }
	.approval-message-copy small { display:block; margin-top:1px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:#7b8a81; font-size:11.5px; }
	.approval-since { flex-shrink:0; color:#9a8a70; font-size:11px; }
	@media (max-width:1023px) {
		.stats { grid-template-columns:repeat(4,minmax(0,1fr)); }
	}
	@media (max-width:767px) {
		.stats { grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
		.stats.stats-pribadi { grid-template-columns:repeat(2,minmax(0,1fr)); }
		.stat { min-width:0; }
		.stat p { overflow-wrap:anywhere; }
		.home-card { padding:14px; }
		.greeting-year { width:100%; text-align:left; }
		.home-hero { padding:18px; }
		.home-hero::after { top:auto; right:-74px; bottom:-150px; width:210px; height:210px; }
		.home-hero .hero-year { min-width:0; }
		.approval-head { align-items:flex-start; }
		.approval-manage { width:100%; text-align:center; }
		.approval-messages { max-height:none; }
		.approval-message-copy small { white-space:normal; }
		.approval-since { display:none; }
	}
	@media (prefers-reduced-motion: reduce) {
		.shortcut { transition:none; }
		.shortcut:hover { transform:none; }
	}
</style>
