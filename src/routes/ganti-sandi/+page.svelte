<script lang="ts">
	import { goto } from '$app/navigation';
	import { api } from '#lib/api.js';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	let current = $state('');
	let next = $state('');
	let repeat = $state('');
	let errorMessage = $state('');
	let loading = $state(false);

	async function simpan(event: SubmitEvent) {
		event.preventDefault();
		errorMessage = '';
		if (next !== repeat) { errorMessage = 'Ulangan sandi baru belum sama.'; return; }
		loading = true;
		try {
			await api('/auth/ganti-sandi', { method: 'POST', body: { sandi_lama: current, sandi_baru: next } });
			await goto('/app/beranda');
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Sandi belum dapat disimpan.';
		} finally { loading = false; }
	}
</script>

<svelte:head><title>Ganti sandi · Sistem Ketahfidhan</title></svelte:head>
<main class="grid min-h-screen place-items-center bg-sand p-5">
	<form onsubmit={simpan} class="w-full max-w-[440px] rounded-2xl border border-line bg-white p-7 shadow-md sm:p-9">
		<div class="mb-7 flex items-center gap-3">
			<img src="/logo-kufi.png" alt="Logo Ketahfidhan" class="h-10 w-10 bg-white object-cover" />
			<div><strong class="block text-sm font-extrabold leading-tight text-ink">Sistem Ketahfidhan</strong><span class="text-[11px] text-muted">Ma'had Tahfidh Al-Qur'an</span></div>
		</div>
		<h1 class="text-2xl font-semibold tracking-[-.02em] text-ink">Buat sandi baru</h1>
		<p class="mt-1.5 text-sm leading-6 text-muted">Halo {data.nama || data.username}. Sandi awal harus diganti sebelum melanjutkan.</p>
		{#if errorMessage}<p role="alert" class="mt-5 rounded-lg bg-[#c02b451a] px-3 py-2.5 text-xs text-bahaya">{errorMessage}</p>{/if}
		<label class="mt-6 block text-xs font-bold text-ink">Sandi saat ini<input type="password" bind:value={current} autocomplete="current-password" required class="mt-1.5 w-full rounded-lg border border-line px-3 py-3 text-[13px] outline-none transition focus:border-leaf focus:ring-[3px] focus:ring-leaf/10" /></label>
		<label class="mt-4 block text-xs font-bold text-ink">Sandi baru<input type="password" bind:value={next} minlength="8" autocomplete="new-password" required class="mt-1.5 w-full rounded-lg border border-line px-3 py-3 text-[13px] outline-none transition focus:border-leaf focus:ring-[3px] focus:ring-leaf/10" /></label>
		<p class="mt-1.5 text-[11px] text-muted">Minimal 8 karakter, bukan password123, bukan username.</p>
		<label class="mt-4 block text-xs font-bold text-ink">Ulangi sandi baru<input type="password" bind:value={repeat} minlength="8" autocomplete="new-password" required class="mt-1.5 w-full rounded-lg border border-line px-3 py-3 text-[13px] outline-none transition focus:border-leaf focus:ring-[3px] focus:ring-leaf/10" /></label>
		<button disabled={loading} class="mt-6 w-full rounded-lg bg-leaf px-4 py-3 text-sm font-extrabold text-white disabled:opacity-60">{loading ? 'Menyimpan…' : 'Simpan sandi baru'}</button>
		<p class="mt-4 text-center text-[11px] text-muted">Sandi awal akun baru adalah password123.</p>
	</form>
</main>
