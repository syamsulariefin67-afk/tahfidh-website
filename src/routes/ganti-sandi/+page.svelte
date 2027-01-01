<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { toast } from '#lib/toast.js';
	import { perbaruiSandiDiingat } from '#lib/ingat-akun.js';
	import type { PageProps } from './$types';
	// Pakai gaya kartu yang sama dengan halaman login.
	import '../login/login.css';
	let { data }: PageProps = $props();
	let current = $state('');
	let next = $state('');
	let repeat = $state('');
	let errorMessage = $state('');
	let loading = $state(false);
	$effect(() => { if (errorMessage) { const pesan = errorMessage; errorMessage = ''; toast.error(pesan); } });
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
			perbaruiSandiDiingat(data.nia, next);
			await goto('/app/beranda');
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Sandi belum dapat disimpan.';
		} finally { loading = false; }
	}
</script>

<svelte:head><title>Ganti sandi · BMTK Tahfidh Al-Amien</title></svelte:head>
<main class="login-page">
	<div class="login-content">
		<div class="login-card">
			<div class="login-logo">
				<img src={temaLogo === 'gelap' ? '/logo-kufi-putih.png' : '/logo-kufi.png'} alt="Logo Ketahfidhan" />
			</div>
			<div class="login-heading">
				<p class="login-kicker">SISTEM KETAHFIDHAN</p>
				<h1>Ganti Sandi</h1>
				<p>Halo, {data.nama || data.nia}</p>
			</div>
			<div class="login-message info">Sandi awal wajib diganti sebelum membuka menu.</div>
			<form class="ganti-form" onsubmit={simpan}>
				<div class="ganti-field"><label for="sandi-lama">Sandi lama</label><input id="sandi-lama" type="password" bind:value={current} autocomplete="current-password" required /></div>
				<div class="ganti-field"><label for="sandi-baru">Sandi baru</label><input id="sandi-baru" type="password" bind:value={next} minlength="8" autocomplete="new-password" required /><p class="ganti-hint">Minimal 8 karakter, bukan password123, bukan NIA.</p></div>
				<div class="ganti-field"><label for="ulangi-sandi">Ulangi sandi baru</label><input id="ulangi-sandi" type="password" bind:value={repeat} minlength="8" autocomplete="new-password" required /></div>
				<button class="login-submit ganti-submit" disabled={loading}>{loading ? 'Menyimpan…' : 'Simpan Sandi'}</button>
			</form>
		</div>
	</div>
</main>

<style>
	.ganti-form { margin-top: 4px; }
	.ganti-field + .ganti-field { margin-top: 12px; }
	.ganti-field label {
		display: block;
		margin-bottom: 5px;
		color: #4d6655;
		font-size: 10.5px;
		font-weight: 600;
		letter-spacing: .03em;
	}
	.ganti-field input {
		width: 100%;
		height: 40px;
		padding: 0 12px;
		border: 1px solid #d8e3d9;
		border-radius: 9px;
		outline: 0;
		background: #fbfdf9;
		box-shadow: inset 0 1px 2px rgb(33 58 38 / .04);
		color: #20372a;
		font-size: 13px;
		letter-spacing: .02em;
		transition: border-color .16s, background .16s, box-shadow .16s;
	}
	.ganti-field input:focus {
		border-color: #16834a;
		background: #fff;
		box-shadow: 0 0 0 3px rgb(22 131 74 / .12);
	}
	.ganti-hint { margin: 5px 0 0; color: #748278; font-size: 10.5px; }
	.ganti-submit { margin-top: 18px; }
	:global(html[data-tema='gelap']) .ganti-field input {
		border-color: rgb(153 190 166 / .3);
		background: rgb(5 18 13 / .55);
		color: #eef5f0;
	}
	:global(html[data-tema='gelap']) .ganti-field label,
	:global(html[data-tema='gelap']) .ganti-hint { color: #b7c8bc; }
	:global(html[data-tema='gelap']) .ganti-field input:focus {
		border-color: #009933;
		background: rgb(6 28 18 / .75);
		box-shadow: 0 0 0 3px rgb(0 153 51 / .24);
	}
	@media (max-width: 767px) {
		.ganti-field input { font-size: 16px; }
	}
</style>
