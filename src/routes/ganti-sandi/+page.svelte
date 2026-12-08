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
<main class="login-wrap">
	<div class="login-kartu">
		<div class="brand">
			<img src={temaLogo === 'gelap' ? '/logo-kufi-putih.png' : '/logo-kufi.png'} alt="Logo Ketahfidhan" />
			<div><h1>Ganti Sandi</h1><p class="sub">Halo, {data.nama || data.username}</p></div>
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
</main>

<style>
	.login-wrap { min-height: 100vh; min-height: 100dvh; display: grid; place-items: center; padding: 24px; background: #f1f5f3; color: #1c2a23; font-size: 13.5px; }
	.login-kartu { width: 100%; max-width: 420px; padding: 28px; border: 1px solid #e4ebe7; border-radius: 10px; background: #fff; box-shadow: 0 10px 30px rgba(20, 35, 27, .08); }
	.brand { display: flex; align-items: center; gap: 11px; margin-bottom: 22px; }
	.brand img { width: 30px; height: 30px; border-radius: 6px; object-fit: cover; background: #fff; }
	h1 { margin: 0 0 4px; font-size: 21px; font-weight: 650; letter-spacing: -.02em; }
	.sub { margin: 0; color: #7b8a81; font-size: 12.5px; }
	.pesan { padding: 9px 12px; margin-bottom: 12px; border-radius: 6px; font-size: 12.5px; }
	.info { background: #e5f5e9; color: #007a29; }
	.galat { background: rgba(180, 35, 59, .1); color: #b4233b; }
	.form-field + .form-field { margin-top: 12px; }
	label { display: block; margin-bottom: 4px; color: #7b8a81; font-size: 11px; font-weight: 650; }
	input { width: 100%; height: 38px; padding: 0 10px; border: 1px solid #d6e3db; border-radius: 7px; outline: none; font-size: 12.5px; }
	input:focus { border-color: #009933; box-shadow: 0 0 0 3px rgba(0, 153, 51, .13); }
	.hint { margin: 4px 0 0; color: #7b8a81; font-size: 12px; }
	button { display: flex; justify-content: center; width: 100%; margin-top: 20px; padding: 7px 12px; border: 1px solid transparent; border-radius: 7px; background: #009933; color: white; font-size: 12.5px; font-weight: 650; cursor: pointer; }
	button:hover { filter: brightness(1.05); }
	button:disabled { opacity: .5; cursor: not-allowed; }
</style>
