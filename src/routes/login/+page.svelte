<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';

	let username = $state('');
	let password = $state('');
	let remember = $state(true);
	let showPassword = $state(false);
	let loading = $state(false);
	let errorMessage = $state('');
	let tema = $state<'terang' | 'gelap'>('terang');

	const tahunAjaran = '2026/2027';
	const tanggal = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: '2-digit', year: '2-digit' }).format(new Date());

	onMount(() => {
		try {
			const savedTheme = localStorage.getItem('ktf-tema');
			if (savedTheme === 'gelap') tema = 'gelap';
		} catch {
			// Keep the default theme when storage is unavailable.
		}
	});

	function toggleTema() {
		tema = tema === 'gelap' ? 'terang' : 'gelap';
		document.documentElement.setAttribute('data-tema', tema);
		try {
			localStorage.setItem('ktf-tema', tema);
		} catch {
			// The theme still applies for this visit.
		}
	}

	async function masuk(event: SubmitEvent) {
		event.preventDefault();
		loading = true;
		errorMessage = '';
		try {
			const result = await api('/auth/login', {
				method: 'POST',
				body: { username: username.trim(), password, ingat_saya: remember }
			});
			await goto(result.user.must_change_password ? '/ganti-sandi' : '/app/beranda');
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Tidak dapat masuk.';
		} finally {
			loading = false;
		}
	}
</script>

<svelte:head>
	<title>Masuk · Sistem Ketahfidhan</title>
</svelte:head>

<main class="flex min-h-screen flex-col bg-krim lg:flex-row">
	<section class="relative hidden w-[46%] shrink-0 flex-col overflow-hidden bg-[#0c2b21] px-9 py-8 text-[#f2f6f0] lg:flex lg:px-11 lg:py-9">
		<div aria-hidden="true" class="pointer-events-none absolute right-[-330px] bottom-[-210px] h-[620px] w-[620px] rounded-full border border-white/[.07]"></div>
		<div aria-hidden="true" class="pointer-events-none absolute right-[-480px] bottom-[-330px] h-[900px] w-[900px] rounded-full border border-white/[.07]"></div>

		<p class="relative z-10 text-[22px] font-extrabold tracking-[-.03em]">Login.</p>
		<span class="relative z-10 mt-16 inline-flex self-start rounded-full bg-lime/15 px-3.5 py-1.5 text-[11px] font-bold tracking-[.08em] text-[#d6f07a] xl:mt-[92px]">Ahlan Wa Sahlan</span>
		<h1 class="relative z-10 mt-5 text-[clamp(2.1rem,3.5vw,3.375rem)] font-semibold leading-[1.12] tracking-[-.035em]">Sistem Ketahfidhan<br />Ma'had Tahfidh<br />Al-Qur'an</h1>
		<div class="relative z-10 mt-5 text-xs leading-7 text-[#a9bcb0]">
			<p>Pondok Pesantren Al-Amien Prenduan</p>
			<p>Sumenep - Madura</p>
			<p class="text-[#cfe0d5]">Tahun Ajaran : {tahunAjaran}</p>
		</div>
		<div class="relative z-10 mt-auto w-full max-w-[400px] rounded-2xl bg-[#f7f5ec] px-5 py-5 text-[#16261e] shadow-[0_18px_40px_#0000002e]">
			<p class="text-[10px] font-extrabold tracking-[.1em] text-[#6c7a70]">FOKUS HARI INI</p>
			<h3 class="mt-2 text-xl tracking-[-.02em]">Persentase Kelulusan Santri</h3>
			<p class="mb-4 mt-0.5 text-xs text-[#6c7a70]">Ujian Hifdz Al-Qur'an Semester I</p>
			<div class="h-[7px] overflow-hidden rounded-full bg-[#dfe3d5]"><span class="block h-full w-3/4 rounded-full bg-[#2f7d4f]"></span></div>
			<div class="mt-2.5 flex justify-between text-xs text-[#6c7a70]"><span>Update, {tanggal}</span><strong class="text-[#16261e]">75%</strong></div>
		</div>
		<div class="relative z-10 mt-6 flex items-center justify-between gap-4 text-[11px] text-[#8ba196]">
			<span>Beriman Sempurna, Berilmu Luas, Beramal Sejati</span><span>Ketahfidhan</span>
		</div>
	</section>

	<section class="flex flex-1 flex-col bg-krim px-5 py-5 sm:px-10 lg:px-12 lg:py-7">
		<div class="flex items-center justify-between gap-3">
			<div class="flex items-center gap-2.5 lg:hidden">
				<img src="/logo-kufi.png" alt="Logo Ketahfidhan" class="h-9 w-9 bg-white object-cover" />
				<div><strong class="block text-xs font-extrabold leading-tight">Sistem Ketahfidhan</strong><span class="text-[10px] text-muted">Ma'had Tahfidh Al-Qur'an</span></div>
			</div>
			<button type="button" onclick={toggleTema} class="ml-auto rounded-lg border border-line bg-paper px-2.5 py-1.5 text-[11px] font-bold text-muted transition hover:text-leaf">{tema === 'gelap' ? '☀ Mode terang' : '☾ Mode gelap'}</button>
		</div>

		<form class="mx-auto my-auto w-full max-w-[390px] py-8" onsubmit={masuk}>
			<h2 class="text-[28px] font-semibold tracking-[-.03em] text-ink">Selamat datang kembali</h2>
			<p class="mb-6 mt-1.5 text-[13px] text-muted">Masuk dan lanjutkan hal baik yang kamu mulai.</p>

			{#if errorMessage}<div role="alert" class="mb-4 rounded-lg bg-[#c02b451a] px-3 py-2.5 text-xs text-bahaya">{errorMessage}</div>{/if}

			<label class="mb-4 block text-xs font-bold text-ink">Username
				<input bind:value={username} autocomplete="username" required placeholder="Masukkan username Anda" class="mt-1.5 w-full rounded-lg border border-line px-3 py-3 text-[13px] outline-none transition focus:border-leaf focus:ring-[3px] focus:ring-leaf/10" />
			</label>

			<label class="mb-4 block text-xs font-bold text-ink">Kata sandi
				<span class="relative mt-1.5 block">
					<input bind:value={password} type={showPassword ? 'text' : 'password'} autocomplete="current-password" required placeholder="Masukkan kata sandi" class="w-full rounded-lg border border-line px-3 py-3 pr-16 text-[13px] outline-none transition focus:border-leaf focus:ring-[3px] focus:ring-leaf/10" />
					<button type="button" aria-label={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'} aria-pressed={showPassword} onclick={() => showPassword = !showPassword} class="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-[11px] font-bold text-muted hover:bg-cream">{showPassword ? 'Sembunyi' : 'Lihat'}</button>
				</span>
			</label>

			<div class="mb-5 mt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
				<label class="flex items-center gap-2 text-muted"><input bind:checked={remember} type="checkbox" class="accent-leaf" /> Ingat saya</label>
				<span class="font-bold text-leaf">Lupa kata sandi? Hubungi Admin</span>
			</div>

			<button disabled={loading} class="flex w-full items-center justify-center gap-2 rounded-lg bg-leaf px-4 py-3.5 text-sm font-extrabold text-white disabled:cursor-wait disabled:opacity-60">{loading ? 'Memeriksa…' : 'Masuk →'}</button>

			<p class="mt-6 text-center text-[10px] leading-6 text-muted">Dengan masuk, Anda menyetujui penggunaan data untuk keperluan ketahfidhan.<br />Belum punya akun? Hubungi Admin BMTK untuk mendapatkan akses.</p>
		</form>

		<div class="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3.5 text-[10px] text-muted">
			<span>© {new Date().getFullYear()} Sistem Ketahfidhan</span>
			<span>Butuh bantuan? Hubungi BMTK</span>
		</div>
	</section>
</main>
