<script lang="ts">
	import HomePage from '#lib/components/pages/HomePage.svelte';
	import MasterPage from '#lib/components/pages/MasterPage.svelte';
	import OrangPage from '#lib/components/pages/OrangPage.svelte';
	import OperationsPage from '#lib/components/pages/OperationsPage.svelte';
	import SetoranPage from '#lib/components/pages/SetoranPage.svelte';
	import RolingPage from '#lib/components/pages/RolingPage.svelte';
	import AlihanPage from '#lib/components/pages/AlihanPage.svelte';
	import RubrikPage from '#lib/components/pages/RubrikPage.svelte';
	import AcademicPage from '#lib/components/pages/AcademicPage.svelte';
	import ReportingPage from '#lib/components/pages/ReportingPage.svelte';
	import SoonPage from '#lib/components/pages/SoonPage.svelte';
	import PantauPage from '#lib/components/pages/PantauPage.svelte';
	import PenutupanPage from '#lib/components/pages/PenutupanPage.svelte';
	import DiagnosaPage from '#lib/components/pages/DiagnosaPage.svelte';
	let { module, user } = $props();
	const soonTitles: Record<string, string> = {
		'uhq-nonformal': 'UHQ Non-Formal',
		'target-uhq': 'Target UHQ',
		'hasil-uhq': 'Hasil UHQ'
	};
</script>

{#if module === 'beranda'}
	<HomePage {user} />
{:else if ['asatidz', 'staf'].includes(module)}
	<OrangPage {user} initialGroup={module} />
{:else if module === 'pengguna'}
	<OrangPage {user} initialGroup="pengguna" />
{:else if module === 'alihkan'}
	<AlihanPage {user} />
{:else if ['santri', 'kelompok', 'pengaturan', 'akun'].includes(module)}
	<MasterPage {module} {user} />
{:else if module === 'setoran'}
	<SetoranPage {user} />
{:else if module === 'pantau'}
	<PantauPage />
{:else if module === 'tutup-mid'}
	<PenutupanPage {user} />
{:else if module === 'diagnosa'}
	<DiagnosaPage />
{:else if module === 'roling'}
	<RolingPage {user} />
{:else if module === 'rubrik'}
	<RubrikPage {user} />
{:else if ['rekap', 'target', 'koreksi'].includes(module)}
	<OperationsPage {module} {user} />
{:else if ['uhq-nonformal', 'target-uhq', 'hasil-uhq'].includes(module)}
	<SoonPage title={soonTitles[module]} />
{:else if module === 'raport'}
	<ReportingPage module="hasil" {user} titleOverride="Raport Ketahfidhan" />
{:else if ['tahun', 'uhq'].includes(module)}
	<AcademicPage {module} {user} />
{:else}
	<ReportingPage {module} {user} />
{/if}
