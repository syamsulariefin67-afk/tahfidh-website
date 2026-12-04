<script lang="ts">
	import HomePage from '#lib/components/pages/HomePage.svelte';
	import MasterPage from '#lib/components/pages/MasterPage.svelte';
	import OperationsPage from '#lib/components/pages/OperationsPage.svelte';
	import SetoranPage from '#lib/components/pages/SetoranPage.svelte';
	import AcademicPage from '#lib/components/pages/AcademicPage.svelte';
	import ReportingPage from '#lib/components/pages/ReportingPage.svelte';
	import SoonPage from '#lib/components/pages/SoonPage.svelte';
	let { module, user } = $props();
	const soonTitles: Record<string, string> = {
		'uhq-nonformal': 'UHQ Non-Formal',
		'target-uhq': 'Target UHQ',
		'hasil-uhq': 'Hasil UHQ'
	};
</script>

{#if module === 'beranda'}
	<HomePage {user} />
{:else if ['asatidz', 'staf', 'santri', 'kelompok', 'alihkan', 'pengaturan', 'akun'].includes(module)}
	<MasterPage {module} {user} />
{:else if module === 'setoran'}
	<SetoranPage />
{:else if ['roling', 'rekap', 'target', 'rubrik', 'koreksi'].includes(module)}
	<OperationsPage {module} {user} />
{:else if ['uhq-nonformal', 'target-uhq', 'hasil-uhq'].includes(module)}
	<SoonPage title={soonTitles[module]} />
{:else if ['tahun', 'uhq'].includes(module)}
	<AcademicPage {module} {user} />
{:else}
	<ReportingPage {module} {user} />
{/if}
