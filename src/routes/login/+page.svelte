<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { toast } from '#lib/toast.js';
	import { bacaAkunDiingat, hapusAkunDiingat, simpanAkunDiingat } from '#lib/ingat-akun.js';
	import './login.css';
	let nia = $state('');
	let password = $state('');
	let ingat = $state(false);
	let lihat = $state(false);
	let info = $state('');
	let err = $state('');
	let loading = $state(false);
	$effect(() => { if (info) { const pesan = info; info = ''; toast.info(pesan); } });
	$effect(() => { if (err) { const pesan = err; err = ''; toast.error(pesan); } });
	let temaLogo = $state<'terang' | 'gelap'>('terang');
	let saranAkun = $state<{ nia: string; password: string } | null>(null);
	let popoverAkun = $state(false);
	let wadahUsername: HTMLDivElement;
	let itemAkun: HTMLButtonElement;
	let inputSandi: HTMLInputElement;

	// "Ingat saya" menyimpan akun di perangkat ini agar kolom NIA dan
	// sandi terisi otomatis. Login tetap hanya terjadi saat tombol Masuk ditekan.
	function ubahIngat(event: Event) {
		// Saat pilihan dilepas, akun yang tersimpan langsung dilupakan.
		ingat = (event.currentTarget as HTMLInputElement).checked;
		if (!ingat) {
			hapusAkunDiingat();
			saranAkun = null;
			popoverAkun = false;
		}
	}

	function bukaSaranAkun() {
		popoverAkun = Boolean(saranAkun);
	}

	function tutupSaranAkun(event: FocusEvent) {
		if (!wadahUsername?.contains(event.relatedTarget as Node | null)) popoverAkun = false;
	}

	function tombolUsername(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			popoverAkun = false;
			return;
		}
		if (event.key === 'ArrowDown' && popoverAkun) {
			event.preventDefault();
			itemAkun?.focus();
		}
	}

	function pakaiAkunTersimpan() {
		if (!saranAkun) return;
		nia = saranAkun.nia;
		password = saranAkun.password;
		popoverAkun = false;
		inputSandi?.focus();
	}

	onMount(() => {
		try {
			temaLogo = localStorage.getItem('ktf-tema') === 'gelap' ? 'gelap' : 'terang';
		} catch {
			temaLogo = 'terang';
		}
		const tersimpan = bacaAkunDiingat();
		if (tersimpan) {
			nia = tersimpan.nia;
			password = tersimpan.password;
			ingat = true;
			saranAkun = tersimpan;
		}
		const tutupDiLuar = (event: MouseEvent) => {
			if (!wadahUsername?.contains(event.target as Node)) popoverAkun = false;
		};
		document.addEventListener('click', tutupDiLuar);
		return () => document.removeEventListener('click', tutupDiLuar);
	});

	async function masuk(event: SubmitEvent) {
		event.preventDefault();
		err = '';
		info = '';
		loading = true;
		try {
			const data = await api('/auth/login', {
				method: 'POST',
				body: { nia: nia.trim(), password }
			});
			const kunciDiingat = String(data.user?.orang_id || nia.trim());
			if (ingat) {
				simpanAkunDiingat(kunciDiingat, password);
				saranAkun = { nia: kunciDiingat, password };
			} else {
				hapusAkunDiingat();
				saranAkun = null;
			}
			await goto(data.user.must_change_password ? '/ganti-sandi' : '/app/beranda');
		} catch (error) {
			err = error instanceof Error ? error.message : 'Tidak dapat masuk.';
		} finally {
			loading = false;
		}
	}
</script>

<svelte:head><title>Masuk · BMTK Tahfidh Al-Amien</title></svelte:head>

<main class="login-page">
	<section class="login-content" aria-labelledby="login-title">
		<div class="login-card">
			<div class="login-logo">
				<img src={temaLogo === 'gelap' ? '/logo-kufi-putih.png' : '/logo-kufi.png'} alt="Logo Ma'had Tahfidh Al-Qur'an Al-Amien" />
			</div>
			<div class="login-heading">
				<p class="login-kicker">MA'HAD TAHFIDH AL-QUR'AN</p>
				<h1 id="login-title">Selamat datang</h1>
				<p>Masuk ke akun Tahfidh App</p>
			</div>

			<form onsubmit={masuk} autocomplete="off">
				<!-- Login memakai NIA, bukan username atau email. -->
				<label class="sr-only" for="login-nia">NIA pengguna</label>
				<div class="login-field-wrap" bind:this={wadahUsername} onfocusout={tutupSaranAkun}>
					<div class="login-field">
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<path d="M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z" />
						</svg>
						<input
							id="login-nia"
							name="nia"
							bind:value={nia}
							placeholder="NIA"
							autocomplete="off"
							autocapitalize="none"
							spellcheck="false"
							required
							aria-expanded={popoverAkun}
							aria-controls="saran-akun"
							onfocus={bukaSaranAkun}
							onclick={bukaSaranAkun}
							oninput={() => (popoverAkun = false)}
							onkeydown={tombolUsername}
						/>
					</div>
					{#if popoverAkun && saranAkun}
						<div class="akun-popover" id="saran-akun" role="listbox" aria-label="Akun tersimpan">
							<p class="akun-popover-label">Akun tersimpan</p>
							<button type="button" class="akun-item" role="option" aria-selected="false" bind:this={itemAkun} onclick={pakaiAkunTersimpan}>
								<span class="akun-avatar" aria-hidden="true">{saranAkun.nia.slice(0, 1).toUpperCase()}</span>
								<span class="akun-copy"><strong>{saranAkun.nia}</strong><small>•••••••• · sandi tersimpan</small></span>
								<span class="akun-pakai">Gunakan</span>
							</button>
						</div>
					{/if}
				</div>

				<label class="sr-only" for="login-password">Kata sandi</label>
				<div class="login-field">
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<rect x="4" y="10" width="16" height="11" rx="2" /><path
							d="M8 10V7a4 4 0 1 1 8 0v3M12 14v3"
						/>
					</svg>
					<input
						id="login-password"
						type={lihat ? 'text' : 'password'}
						bind:value={password}
						bind:this={inputSandi}
						placeholder="Kata sandi"
						autocomplete="current-password"
						required
					/>
					<button
						class="password-toggle"
						type="button"
						aria-label={lihat ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
						aria-pressed={lihat}
						onclick={() => (lihat = !lihat)}
					>
						{#if lihat}
							<svg viewBox="0 0 24 24" aria-hidden="true">
								<path d="M3 3l18 18" /><path d="M10.6 10.7a2 2 0 0 0 2.7 2.7" /><path
									d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a15.7 15.7 0 0 1-3.1 3.9M6.2 6.3C3.5 8.2 2 12 2 12s3.6 7 10 7c1 0 2-.2 2.8-.5"
								/>
							</svg>
						{:else}
							<svg viewBox="0 0 24 24" aria-hidden="true">
								<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle
									cx="12"
									cy="12"
									r="3"
								/>
							</svg>
						{/if}
					</button>
				</div>

				<div class="login-options">
					<label class="remember-option" title="NIA dan sandi disimpan di perangkat ini agar terisi otomatis">
						<input type="checkbox" checked={ingat} onchange={ubahIngat} /><span>Ingat saya</span>
					</label>
					<button
						type="button"
						class="text-action"
						onclick={() => (info = 'Hubungi Admin BMTK untuk bantuan akun atau reset kata sandi.')}
					>
						Lupa kata sandi?
					</button>
				</div>

				<button class="login-submit" disabled={loading}>{loading ? 'Memeriksa…' : 'Masuk'}</button>
			</form>

			<div class="login-help">
				<span>Butuh bantuan?</span>
				<button
					type="button"
					class="text-action"
					onclick={() =>
						(info = 'Gunakan NIA dan kata sandi yang diberikan oleh pengelola Tahfidh App.')}
				>
					Panduan akses
				</button>
			</div>
		</div>

		<footer class="login-footer">
			<strong>Tahfidh App</strong><span>·</span><span>v0.0.1</span><span>·</span><span>
				Pondok Pesantren Al-Amien Prenduan
			</span>
		</footer>
	</section>
</main>

<style>
	.login-field-wrap { position: relative; }
	.akun-popover {
		position: absolute;
		z-index: 5;
		top: calc(100% - 6px);
		right: 0;
		left: 0;
		padding: 7px;
		border: 1px solid rgb(255 255 255 / .55);
		border-radius: 0;
		background: rgb(255 255 255 / .97);
		box-shadow: 0 18px 40px rgb(6 45 34 / .24);
		backdrop-filter: blur(16px) saturate(120%);
		-webkit-backdrop-filter: blur(16px) saturate(120%);
		animation: akun-muncul .12s ease-out;
	}
	@keyframes akun-muncul {
		from { opacity: 0; transform: translateY(-4px); }
		to { opacity: 1; transform: none; }
	}
	@media (prefers-reduced-motion: reduce) {
		.akun-popover { animation: none; }
	}
	.akun-popover-label {
		margin: 2px 7px 6px;
		color: #6b7d73;
		font-size: 9px;
		font-weight: 700;
		letter-spacing: .13em;
		text-transform: uppercase;
	}
	.akun-item {
		display: flex;
		width: 100%;
		align-items: center;
		gap: 10px;
		padding: 9px 8px;
		border: 0;
		border-radius: 0;
		background: transparent;
		text-align: left;
		cursor: pointer;
	}
	.akun-item:hover,
	.akun-item:focus-visible { background: #eef6f1; outline: none; }
	.akun-avatar {
		display: grid;
		width: 30px;
		height: 30px;
		place-items: center;
		flex: 0 0 auto;
		border-radius: 50%;
		background: #e5f5e9;
		color: #007a29;
		font-size: 12px;
		font-weight: 700;
	}
	.akun-copy { min-width: 0; flex: 1; }
	.akun-copy strong {
		display: block;
		overflow: hidden;
		color: #1c2a23;
		font-size: 12.5px;
		font-weight: 650;
		line-height: 1.3;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.akun-copy small {
		display: block;
		margin-top: 1px;
		color: #7b8a81;
		font-size: 10.5px;
		letter-spacing: .03em;
	}
	.akun-pakai {
		flex: 0 0 auto;
		color: #009933;
		font-size: 9.5px;
		font-weight: 700;
		letter-spacing: .04em;
		text-transform: uppercase;
	}
</style>
