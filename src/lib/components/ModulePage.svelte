<script lang="ts">
	import HomePage from '#lib/components/pages/HomePage.svelte';
	import MasterPage from '#lib/components/pages/MasterPage.svelte';
	import OrangPage from '#lib/components/pages/OrangPage.svelte';
	import OperationsPage from '#lib/components/pages/OperationsPage.svelte';
	import SetoranPage from '#lib/components/pages/SetoranPage.svelte';
	import RolingPage from '#lib/components/pages/RolingPage.svelte';
	import AlihanPage from '#lib/components/pages/AlihanPage.svelte';
	import AcademicPage from '#lib/components/pages/AcademicPage.svelte';
	import SoonPage from '#lib/components/pages/SoonPage.svelte';
	import PantauPage from '#lib/components/pages/PantauPage.svelte';
	import KoreksiInputPage from '#lib/components/pages/KoreksiInputPage.svelte';
	import HakAksesPage from '#lib/components/pages/HakAksesPage.svelte';
	import LogPerubahanPage from '#lib/components/pages/LogPerubahanPage.svelte';
	let { module, user } = $props();

	// Menu di luar alur validasi Login → Koreksi Input dinonaktifkan sementara.
	// Halaman dan API tetap tersimpan; hanya tampilan menu yang dialihkan ke coming soon.
	const segeraHadir: Record<string, string> = {
		'tutup-mid': 'Tutup Mid',
		diagnosa: 'Diagnosa',
		uhq: "Ujian Hifdz Al-Qur'an",
		'uhq-nonformal': 'UHQ Non-Formal',
		'target-uhq': 'Target UHQ',
		'hasil-uhq': 'Hasil UHQ',
		rubrik: 'Rubrik Mid',
		target: 'Target Santri',
		hasil: 'Hasil Periode',
		raport: 'Raport Ketahfidhan',
		evaluasi: 'Evaluasi'
	};
</script>

{#if module === 'beranda'}
	<HomePage {user} />
{:else if segeraHadir[module]}
	<SoonPage title={segeraHadir[module]} />
{:else if ['asatidz', 'staf'].includes(module)}
	<OrangPage {user} initialGroup={module} />
{:else if module === 'pengguna'}
	<OrangPage {user} initialGroup="pengguna" judul="Pengguna" />
{:else if module === 'alihkan'}
	<AlihanPage {user} />
{:else if ['santri', 'kelompok', 'pengaturan', 'akun'].includes(module)}
	<MasterPage {module} {user} />
{:else if module === 'setoran'}
	<SetoranPage {user} />
{:else if module === 'pantau'}
	<PantauPage {user} />
{:else if module === 'koreksi'}
	<KoreksiInputPage {user} />
{:else if module === 'hak-akses'}
	<HakAksesPage />
{:else if module === 'log-perubahan'}
	<LogPerubahanPage />
{:else if module === 'roling'}
	<RolingPage {user} />
{:else if module === 'rekap'}
	<OperationsPage {module} {user} />
{:else if module === 'tahun'}
	<AcademicPage {module} {user} />
{:else}
	<SoonPage title={module} />
{/if}
