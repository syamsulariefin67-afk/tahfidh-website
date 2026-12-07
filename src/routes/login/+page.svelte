<script lang="ts">
	import { goto } from '$app/navigation';
	import { api } from '#lib/api.js';
	import './login.css';
	let username = $state('');
	let password = $state('');
	let ingat = $state(true);
	let lihat = $state(false);
	let info = $state('');
	let err = $state('');
	let loading = $state(false);

	async function masuk(event: SubmitEvent) {
		event.preventDefault();
		err = '';
		info = '';
		loading = true;
		try {
			const data = await api('/auth/login', {
				method: 'POST',
				body: { username: username.trim(), password, ingat_saya: ingat }
			});
			await goto(data.user.must_change_password ? '/ganti-sandi' : '/app/beranda');
		} catch (error) {
			err = error instanceof Error ? error.message : 'Tidak dapat masuk.';
		} finally {
			loading = false;
		}
	}
</script>
<svelte:head><title>Masuk · Tahfidh App</title></svelte:head>

<main class="login-page">
	<div class="background-glow glow-left" aria-hidden="true"></div>
	<div class="background-glow glow-right" aria-hidden="true"></div>
	<div class="background-glow glow-bottom" aria-hidden="true"></div>

	<section class="login-content" aria-labelledby="login-title">
		<div class="login-card">
			<div class="login-logo">
				<img src="/logo-kufi.png" alt="Logo Ma'had Tahfidh Al-Qur'an Al-Amien" />
			</div>
			<div class="login-heading">
				<p class="login-kicker">PONDOK PESANTREN AL-AMIEN PRENDUAN</p>
				<h1 id="login-title">Selamat datang</h1>
				<p>Masuk ke akun Tahfidh App</p>
			</div>

			{#if err}<div class="login-message error" role="alert">{err}</div>{/if}
			{#if info}<div class="login-message info" role="status">{info}</div>{/if}

			<form onsubmit={masuk}>
				<label class="sr-only" for="login-username">Username</label>
				<div class="login-field">
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z" /></svg>
					<input id="login-username" bind:value={username} placeholder="Username" autocomplete="username" required />
				</div>

				<label class="sr-only" for="login-password">Kata sandi</label>
				<div class="login-field">
					<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 1 1 8 0v3M12 14v3" /></svg>
					<input id="login-password" type={lihat ? 'text' : 'password'} bind:value={password} placeholder="Kata sandi" autocomplete="current-password" required />
					<button class="password-toggle" type="button" aria-label={lihat ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'} onclick={() => (lihat = !lihat)}>{lihat ? 'Sembunyikan' : 'Lihat'}</button>
				</div>

				<div class="login-options">
					<label class="remember-option"><input type="checkbox" bind:checked={ingat} /><span>Ingat saya</span></label>
					<button type="button" class="text-action" onclick={() => (info = 'Hubungi Admin BMTK untuk bantuan akun atau reset kata sandi.')}>Lupa kata sandi?</button>
				</div>

				<button class="login-submit" disabled={loading}>{loading ? 'Memeriksa…' : 'Masuk'}</button>
			</form>

			<div class="login-help">
				<span>Butuh bantuan?</span>
				<button type="button" class="text-action" onclick={() => (info = 'Gunakan username dan kata sandi yang diberikan oleh pengelola Tahfidh App.')}>Panduan akses</button>
			</div>
		</div>

		<footer class="login-footer">
			<strong>Tahfidh App</strong><span>·</span><span>v0.0.1</span><span>·</span><span>Pondok Pesantren Al-Amien Prenduan</span>
		</footer>
	</section>
</main>


