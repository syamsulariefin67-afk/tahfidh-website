<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	let { user } = $props();
	let summary = $state<any>(null);
	let errorMessage = $state('');
	let loading = $state(true);
	const shortcuts = [
		{ name: 'Data Induk', description: 'Asatidz, Staf, Santri, dan Kelompok', href: '/app/asatidz', icon: '◍' },
		{ name: 'Kalender Pendidikan', description: 'Tahun ajaran, Mid, dan hari efektif', href: '/app/tahun', icon: '▤' },
		{ name: 'Setoran Harian', description: 'Kehadiran, ziyadah, dan murajaah', href: '/app/setoran', icon: '✎' },
		{ name: 'Roling', description: 'Posisi hafalan dan kualitas', href: '/app/roling', icon: '↗' },
		{ name: 'UHQ', description: "Ujian Hifdz Al-Qur'an", href: '/app/uhq', icon: '❖' },
		{ name: 'Hasil & Raport', description: 'Nilai Proses, narasi, dan cetak', href: '/app/hasil', icon: '▣' }
	];

	async function muat() {
		try {
			const [diagnosis, years, students, groups, people, periods, uhq] = await Promise.all([
				api('/master/diagnosa'), api('/master/tahun'), api('/santri'), api('/master/kelompok'),
				api('/orang'), api('/periode'), api('/uhq').catch(() => [])
			]);
			const counts = Object.fromEntries(diagnosis.tabel.map((table: any) => [table.tabel, table.jumlah]));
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
		['Santri aktif', summary.activeStudents], ['Total santri', summary.students], ['Kelompok', summary.groups],
		['Belum berkelompok', summary.unassigned], ['Asatidz', summary.teachers], ['Staf BMTK', summary.staff],
		['Setoran tercatat', summary.setoran], ['Roling', summary.roling], ['Mid / periode', summary.periods], ['UHQ', summary.uhq]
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
		<div class="text-right">
			<p class="text-[11px] uppercase tracking-wide text-muted">Tahun ajaran</p>
			<p class="mt-1 text-lg font-bold text-ink">{summary?.year?.nama || 'Belum ada'}</p>
			<p class="mt-1 text-xs font-semibold text-leaf">{summary?.year?.status || '—'}</p>
		</div>
	</div>
</section>

{#if errorMessage}<p role="alert" class="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{errorMessage}</p>{/if}
<section class="stats">
	{#each cards as [label, value]}
		<div class="stat"><p>{label}</p><strong>{loading ? '—' : value}</strong></div>
	{/each}
</section>

<section class="home-card">
	<h3>Akses cepat</h3>
	<div class="shortcuts">
		{#each shortcuts as item}
			<a href={item.href} class="shortcut">
				<span class="shortcut-icon">{item.icon}</span>
				<span><strong>{item.name}</strong><small>{item.description}</small></span>
			</a>
		{/each}
	</div>
</section>

<section class="home-card">
	<h3>Tentang aplikasi</h3>
	<p class="about">Aplikasi Ketahfidhan membantu Ma'had mencatat setoran dan roling harian, menghitung Nilai Proses per Mid dan Semester, mengelola Ujian Hifdz Al-Qur'an, lalu menerbitkan Raport Ketahfidhan. Setiap angka dapat ditelusuri kembali ke catatan harian.</p>
</section>

<style>
	.home-card { margin-bottom:14px; padding:16px; border:1px solid #dfe5e0; border-radius:10px; background:var(--color-paper); box-shadow:0 1px 2px rgba(20,35,27,.04); }
	.greeting :global(h2) { font-size:20px; font-weight:650; }
	.greeting :global(p) { font-size:12.5px; }
	.stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:10px; margin-bottom:14px; }
	.stat { padding:12px 14px; border:1px solid #dfe5e0; border-radius:8px; background:var(--color-paper); }
	.stat p { color:#68746d; font-size:9.5px; font-weight:650; text-transform:uppercase; letter-spacing:.06em; }
	.stat strong { display:block; margin-top:3px; color:#1f5c48; font-size:22px; font-weight:650; }
	h3 { margin:0 0 12px; font-size:14px; font-weight:650; }
	.shortcuts { display:grid; grid-template-columns:repeat(auto-fit,minmax(215px,1fr)); gap:8px; }
	.shortcut { display:flex; align-items:center; gap:10px; padding:10px; border:1px solid #dfe5e0; border-radius:8px; color:var(--color-ink); }
	.shortcut:hover { background:#f6f8f6; border-color:#ccd6cf; }
	.shortcut-icon { display:grid; place-items:center; width:34px; height:34px; flex-shrink:0; border-radius:7px; background:#eaf2ed; color:#1f5c48; }
	.shortcut strong { display:block; font-size:12.5px; font-weight:650; }
	.shortcut small { display:block; color:#68746d; font-size:10.5px; }
	.about { color:#68746d; font-size:12px; }
	@media (max-width:767px) { .stats { grid-template-columns:repeat(2,1fr); gap:8px; } .home-card { padding:12px; } }
</style>
