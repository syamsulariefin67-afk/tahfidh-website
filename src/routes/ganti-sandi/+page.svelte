<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	let current = $state('');
	let next = $state('');
	let repeat = $state('');
	let errorMessage = $state('');
	let loading = $state(false);
	let temaLogo = $state<'terang' | 'gelap'>('terang');

	onMount(() => {
		try {
			temaLogo = localStorage.getItem('ktf-tema') === 'gelap' ? 'gelap' : 'terang';
		} catch {
			temaLogo = 'terang';
		}
	});

	async function simpan(event: SubmitEvent) {
		event.preventDefault();
		if (loading) return;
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
<main class="ganti-halaman">
	<div class="ganti-konten">
		<div class="ganti-kartu">
			<div class="ganti-logo">
				<img src={temaLogo === 'gelap' ? '/logo-kufi-putih.png' : '/logo-kufi.png'} alt="Logo Ketahfidhan" />
			</div>
			<div class="ganti-kepala">
				<h1>Ganti Sandi</h1>
				<p class="sub">Halo, {data.nama || data.username}</p>
			</div>
			<div class="pesan info">Sandi awal wajib diganti sebelum membuka menu.</div>
			{#if errorMessage}<div role="alert" class="pesan galat">{errorMessage}</div>{/if}
			<form onsubmit={simpan}>
				<div class="form-field"><label for="sandi-lama">Sandi lama</label><input id="sandi-lama" type="password" bind:value={current} autocomplete="current-password" required /></div>
				<div class="form-field"><label for="sandi-baru">Sandi baru</label><input id="sandi-baru" type="password" bind:value={next} minlength="8" autocomplete="new-password" required /><p class="hint">Minimal 8 karakter, bukan password123, bukan username.</p></div>
				<div class="form-field"><label for="ulangi-sandi">Ulangi sandi baru</label><input id="ulangi-sandi" type="password" bind:value={repeat} minlength="8" autocomplete="new-password" required /></div>
				<button disabled={loading}>{loading ? 'Menyimpan…' : 'Simpan Sandi'}</button>
			</form>
		</div>
	</div>
</main>

<style>
	.ganti-halaman {
		position: relative;
		isolation: isolate;
		display: grid;
		min-height: 100vh;
		min-height: 100dvh;
		place-items: center;
		overflow: hidden;
		padding: 56px 20px 28px;
		background: linear-gradient(112deg, #3558a8 0%, #4176b0 26%, #3f9690 50%, #2fa268 72%, #1f8f4d 100%);
		font-family: var(--font-sans);
	}
	/* Latar bergerak berputar, sama seperti halaman login. */
	.ganti-halaman::before {
		position: absolute;
		inset: -60%;
		z-index: 0;
		content: '';
		pointer-events: none;
		background: linear-gradient(112deg, #3558a8 0%, #4176b0 26%, #3f9690 50%, #2fa268 72%, #1f8f4d 100%);
		animation: ganti-latar-putar 36s linear infinite;
	}
	@keyframes ganti-latar-putar {
		from { transform: rotate(0deg); }
		to { transform: rotate(360deg); }
	}
	@media (prefers-reduced-motion: reduce) {
		.ganti-halaman::before { animation: none; }
	}
	.ganti-konten { position: relative; z-index: 1; width: min(100%, 430px); }
	.ganti-kartu {
		position: relative;
		padding: 18px 28px 26px;
		border: 1px solid rgb(255 255 255 / .55);
		border-radius: 22px;
		background: rgb(255 255 255 / .97);
		box-shadow: 0 24px 70px rgb(7 61 47 / .22);
		backdrop-filter: blur(20px) saturate(120%);
		-webkit-backdrop-filter: blur(20px) saturate(120%);
	}
	.ganti-logo {
		display: grid;
		width: 78px;
		height: 78px;
		place-items: center;
		margin: -56px auto 16px;
		border: 1px solid rgb(255 255 255 / .9);
		border-radius: 50%;
		background: rgb(255 255 255 / .98);
		box-shadow: 0 9px 24px rgb(9 59 44 / .24);
	}
	.ganti-logo img {
		width: 56px;
		height: 56px;
		padding: 6px;
		border-radius: 12px;
		object-fit: contain;
	}
	.ganti-kepala { margin-bottom: 18px; text-align: center; }
	h1 { margin: 0; color: #1c2a23; font-size: 23px; font-weight: 650; letter-spacing: -.03em; }
	.sub { margin: 4px 0 0; color: #7b8a81; font-size: 12.5px; }
	.pesan { padding: 10px 12px; margin-bottom: 14px; border-radius: 10px; font-size: 12px; }
	.info { background: #e5f5e9; color: #007a29; }
	.galat { background: rgba(180, 35, 59, .1); color: #b4233b; }
	.form-field + .form-field { margin-top: 13px; }
	label { display: block; margin-bottom: 5px; color: #5d6f65; font-size: 11.5px; font-weight: 600; }
	input {
		width: 100%;
		height: 44px;
		padding: 0 12px;
		border: 1px solid #d6e3db;
		border-radius: 10px;
		background: #fff;
		color: #1c2a23;
		outline: none;
		font-size: 13px;
	}
	input:focus { border-color: #009933; box-shadow: 0 0 0 3px rgba(0, 153, 51, .13); }
	.hint { margin: 5px 0 0; color: #7b8a81; font-size: 11px; }
	button {
		display: flex;
		width: 100%;
		height: 44px;
		align-items: center;
		justify-content: center;
		margin-top: 20px;
		padding: 0 12px;
		border: 1px solid transparent;
		border-radius: 10px;
		background: #009933;
		color: #fff;
		font-size: 13px;
		font-weight: 700;
		cursor: pointer;
	}
	button:hover { filter: brightness(1.05); }
	button:disabled { opacity: .6; cursor: not-allowed; }
	@media (max-width: 520px) {
		.ganti-halaman { padding: 44px 14px 22px; }
		.ganti-kartu { padding: 16px 19px 22px; border-radius: 18px; }
		.ganti-logo { width: 70px; height: 70px; margin-top: -50px; margin-bottom: 14px; }
		.ganti-logo img { width: 50px; height: 50px; }
		h1 { font-size: 21px; }
	}
</style>
