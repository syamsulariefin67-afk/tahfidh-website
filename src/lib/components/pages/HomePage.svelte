<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { formatTanggal, formatTanggalSingkat } from '#lib/tanggal.js';
	let { user } = $props();
	let summary = $state<any>(null);
	let pendingApprovals = $state<any[]>([]);
	let errorMessage = $state('');
	let loading = $state(true);
	const canApprove = $derived(user.peran.some((role: string) => ['admin', 'super_admin'].includes(role)));
	const isSuperAdmin = $derived(user.peran.includes('super_admin'));
	const shortcuts = [
		{ name: 'Pengguna', description: 'Asatidz, Staf, Santri, dan Kelompok', href: '/app/pengguna', icon: '◍' },
		{ name: 'Kalender Pendidikan', description: 'Tahun ajaran, Mid, dan hari efektif', href: '/app/tahun', icon: '▤' },
		{ name: 'Setoran Harian', description: 'Kehadiran, ziyadah, dan murajaah', href: '/app/setoran', icon: '✎' },
		{ name: 'Roling', description: 'Posisi hafalan dan kualitas', href: '/app/roling', icon: '↗' },
		{ name: 'UHQ', description: "Ujian Hifdz Al-Qur'an", href: '/app/uhq', icon: '❖', soon: true },
		{ name: 'Hasil & Raport', description: 'Nilai Proses, narasi, dan cetak', href: '/app/hasil', icon: '▣', soon: true }
	];
	const visibleShortcuts = $derived(shortcuts.filter((item) => !item.soon || isSuperAdmin));

	async function muat() {
		try {
			const [diagnosis, years, students, groups, people, periods, uhq] = await Promise.all([
				api('/master/diagnosa'), api('/master/tahun'), api('/santri'), api('/master/kelompok'),
				api('/orang'), api('/periode'), api('/uhq').catch(() => [])
			]);
			const counts = Object.fromEntries(diagnosis.tabel.map((table: any) => [table.tabel, table.jumlah]));
			if (canApprove) {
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
				uhq: uhq.length,
				year: years.find((year: any) => year.status === 'Aktif') || years[0] || null
			};
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Ringkasan belum dapat dimuat.';
		} finally { loading = false; }
	}

	onMount(() => { void muat(); });

	const cards = $derived(summary ? [
		{ label: 'Santri aktif', value: summary.activeStudents, icon: '◎' },
		{ label: 'Total santri', value: summary.students, icon: '◍' },
		{ label: 'Kelompok', value: summary.groups, icon: '▦' },
		{ label: 'Belum berkelompok', value: summary.unassigned, icon: '⌂' },
		{ label: 'Asatidz', value: summary.teachers, icon: '✎' },
		{ label: 'Staf BMTK', value: summary.staff, icon: '☰' },
		{ label: 'Setoran tercatat', value: summary.setoran, icon: '✓' },
		{ label: 'Roling', value: summary.roling, icon: '↗' },
		{ label: 'Mid / periode', value: summary.periods, icon: '▤' },
		{ label: 'UHQ', value: summary.uhq, icon: '❖' }
	] : []);
</script>

<section class="home-card greeting">
	<div class="flex flex-wrap items-center justify-between gap-5">
		<div class="min-w-0">
			<p class="text-xs text-muted">Beranda · Ringkasan aplikasi</p>
			<h2 class="mt-1 text-xl font-semibold text-ink sm:text-2xl">Selamat datang, {user.nama}</h2>
			<p class="mt-1 max-w-2xl text-sm leading-6 text-muted">Satu sumber data dari setoran harian, roling, UHQ, sampai Raport Ketahfidhan.</p>
			<div class="mt-3 flex flex-wrap gap-2">{#each user.peran as role}<span class="rounded-full bg-cream px-2.5 py-1 text-[11px] text-muted">{role.replaceAll('_', ' ')}</span>{/each}</div>
		</div>
		<div class="greeting-year text-right">
			<p class="text-[11px] uppercase tracking-wide text-muted">Tahun ajaran</p>
			<p class="mt-1 text-lg font-bold text-ink">{summary?.year?.nama || 'Belum ada'}</p>
			<p class="mt-1 text-xs font-semibold text-leaf">{summary?.year?.status || '—'}</p>
		</div>
	</div>
</section>

{#if canApprove}
	<section class="home-card approval-card" class:has-pending={pendingApprovals.length > 0}>
		<div class="approval-head">
			<div>
				<h3>Persetujuan edit setoran &amp; rolling</h3>
				{#if pendingApprovals.length}
					<p class="approval-lead"><strong>{pendingApprovals.length} permintaan</strong> menunggu persetujuan Anda.</p>
				{:else}
					<p class="approval-lead">Tidak ada permintaan edit yang menunggu.</p>
				{/if}
			</div>
			<a href="/app/pantau" class="approval-manage">Kelola di Pantau Input →</a>
		</div>
		{#if pendingApprovals.length}
			<div class="approval-messages">
				{#each pendingApprovals as row}
					<a href="/app/pantau" class="approval-message">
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

{#if errorMessage}<p role="alert" class="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{errorMessage}</p>{/if}
<section class="stats">
	{#each cards as item}
		<div class="stat"><div><p>{item.label}</p><strong>{loading ? '—' : item.value}</strong></div><span class="stat-icon" aria-hidden="true">{item.icon}</span></div>
	{/each}
</section>

<section class="home-card">
	<h3>Akses cepat</h3>
	<div class="shortcuts">
		{#each visibleShortcuts as item}
			<a href={item.href} class="shortcut">
				<span class="shortcut-icon">{item.icon}</span>
				<span class="shortcut-copy"><strong>{item.name}</strong><small>{item.description}</small></span>
				{#if item.soon}<span class="shortcut-soon">Soon</span>{/if}
			</a>
		{/each}
	</div>
</section>

<section class="home-card">
	<h3>Tentang aplikasi</h3>
	<p class="about">Aplikasi Ketahfidhan membantu Ma'had mencatat setoran dan roling harian, menghitung Nilai Proses per Mid dan Semester, mengelola Ujian Hifdz Al-Qur'an, lalu menerbitkan Raport Ketahfidhan. Setiap angka dapat ditelusuri kembali ke catatan harian.</p>
</section>

<style>
	.home-card { margin-bottom:14px; padding:18px; border:1px solid #e4ebe7; border-radius:12px; background:var(--color-paper); box-shadow:0 1px 2px rgba(20,35,27,.035); }
	.greeting :global(h2) { font-size:20px; font-weight:700; }
	.greeting :global(p) { font-size:12.5px; }
	.stats { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:10px; margin-bottom:14px; }
	.stat { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; padding:14px 16px; border:1px solid #e4ebe7; border-radius:12px; background:var(--color-paper); }
	.stat p { color:#7b8a81; font-size:9.5px; font-weight:650; text-transform:uppercase; letter-spacing:.06em; }
	.stat strong { display:block; margin-top:4px; color:var(--color-ink); font-size:21px; font-weight:650; }
	.stat-icon { display:grid; place-items:center; width:32px; height:32px; flex-shrink:0; border-radius:9px; background:#e5f5e9; color:#009933; font-size:15px; }
	h3 { margin:0 0 12px; font-size:14px; font-weight:650; }
	.shortcuts { display:grid; grid-template-columns:repeat(auto-fit,minmax(215px,1fr)); gap:8px; }
	.shortcut { display:flex; align-items:center; gap:10px; padding:11px; border:1px solid #e4ebe7; border-radius:10px; color:var(--color-ink); transition:background .15s ease, border-color .15s ease; }
	.shortcut:hover { background:#f5f9f6; border-color:#d6e3db; }
	.shortcut-icon { display:grid; place-items:center; width:34px; height:34px; flex-shrink:0; border-radius:9px; background:#e5f5e9; color:#009933; }
	.shortcut-copy { min-width:0; flex:1; }
	.shortcut-soon { flex-shrink:0; padding:1px 5px; border:1px solid #f0d3a4; border-radius:999px; background:#fff8ea; color:#8a5a12; font-size:9px; font-weight:700; letter-spacing:.03em; text-transform:uppercase; }
	.shortcut strong { display:block; font-size:12.5px; font-weight:600; }
	.shortcut small { display:block; color:#7b8a81; font-size:10.5px; }
	.about { color:#7b8a81; font-size:12px; }
	.approval-card { border-color:#f0d3a4; background:#fffdf7; }
	.approval-card.has-pending { box-shadow:0 2px 10px rgb(138 90 18 / .08); }
	.approval-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap; }
	.approval-lead { margin:0; color:#7b8a81; font-size:12px; }
	.approval-lead strong { color:#8a5a12; }
	.approval-manage { flex-shrink:0; border:1px solid #f0d3a4; border-radius:8px; background:#fff; padding:6px 10px; font-size:11.5px; font-weight:650; color:#8a5a12; text-decoration:none; }
	.approval-manage:hover { background:#fdf6e7; }
	.approval-messages { display:grid; gap:6px; margin-top:10px; max-height:190px; overflow:auto; }
	.approval-message { display:flex; align-items:flex-start; gap:9px; padding:8px 10px; border:1px solid #f0e0bf; border-radius:9px; background:#fff; color:var(--color-ink); text-decoration:none; }
	.approval-message:hover { background:#fff9ee; }
	.approval-dot { display:grid; place-items:center; width:20px; height:20px; flex-shrink:0; border-radius:50%; background:#f7e2b8; color:#8a5a12; font-size:11px; font-weight:800; }
	.approval-message-copy { min-width:0; flex:1; }
	.approval-message-copy strong { display:block; font-size:12px; font-weight:650; }
	.approval-message-copy small { display:block; margin-top:1px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:#7b8a81; font-size:10.5px; }
	.approval-since { flex-shrink:0; color:#9a8a70; font-size:10px; }
	@media (max-width:1023px) {
		.stats { grid-template-columns:repeat(4,minmax(0,1fr)); }
	}
	@media (max-width:767px) {
		.stats { grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
		.stat { min-width:0; }
		.stat p { overflow-wrap:anywhere; }
		.home-card { padding:14px; }
		.greeting-year { width:100%; text-align:left; }
		.approval-head { align-items:flex-start; }
		.approval-manage { width:100%; text-align:center; }
		.approval-messages { max-height:none; }
		.approval-message-copy small { white-space:normal; }
		.approval-since { display:none; }
	}
</style>
