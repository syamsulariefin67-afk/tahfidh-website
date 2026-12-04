<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	let { user } = $props();
	let summary = $state<any>(null);
	let errorMessage = $state('');
	let loading = $state(true);
	const shortcuts = [
		{ name: 'Data Induk', description: 'Asatidz, santri, dan kelompok', href: '/app/santri', icon: '◉' },
		{ name: 'Kalender Pendidikan', description: 'Tahun ajaran, Mid, dan hari efektif', href: '/app/tahun', icon: '▤' },
		{ name: 'Setoran Harian', description: 'Kehadiran, ziyadah, dan murajaah', href: '/app/setoran', icon: '✎' },
		{ name: 'Roling', description: 'Posisi hafalan dan kualitas', href: '/app/roling', icon: '↗' },
		{ name: 'Rekap BMTK', description: 'Target ziyadah dan kehadiran santri', href: '/app/rekap', icon: '◉' },
		{ name: 'UHQ', description: "Ujian Hifdz Al-Qur'an", href: '/app/uhq', icon: '❖' },
		{ name: 'Hasil & Raport', description: 'Nilai proses, narasi, dan penerbitan', href: '/app/hasil', icon: '▣' }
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

<section class="rounded-2xl border border-line bg-white p-5 sm:p-6">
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
<section class="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
	{#each cards as [label, value]}
		<div class="rounded-xl border border-line bg-white p-4"><p class="text-[11px] uppercase tracking-wide text-muted">{label}</p><p class="mt-1.5 text-2xl font-extrabold text-leaf">{loading ? '—' : value}</p></div>
	{/each}
</section>

<section class="mt-4 rounded-2xl border border-line bg-white p-5 sm:p-6">
	<div class="mb-4"><h3 class="text-base font-bold text-ink">Akses cepat</h3><p class="mt-1 text-xs text-muted">Buka pekerjaan yang sering digunakan.</p></div>
	<div class="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
		{#each shortcuts as item}
			<a href={item.href} class="group flex items-center gap-3 rounded-xl border border-line bg-white p-3 transition hover:border-leaf/30 hover:bg-cream">
				<span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-leaf/10 text-sm text-leaf">{item.icon}</span>
				<span><strong class="block text-[13px] text-ink group-hover:text-leaf">{item.name}</strong><small class="mt-0.5 block text-[11px] leading-4 text-muted">{item.description}</small></span>
			</a>
		{/each}
	</div>
</section>

<section class="mt-4 rounded-2xl border border-line bg-white p-5 sm:p-6">
	<h3 class="text-base font-bold text-ink">Tentang aplikasi</h3>
	<p class="mt-2 max-w-4xl text-sm leading-7 text-muted">Aplikasi Ketahfidhan membantu Ma'had mencatat setoran dan roling harian, menghitung Nilai Proses per Mid dan Semester, mengelola Ujian Hifdz Al-Qur'an, lalu menerbitkan Raport Ketahfidhan. Setiap angka dapat ditelusuri kembali ke catatan harian.</p>
</section>
