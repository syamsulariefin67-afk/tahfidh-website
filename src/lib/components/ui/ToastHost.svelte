<script lang="ts">
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import { toasts, toast } from '#lib/toast.js';

	let gerakDikurangi = $state(false);

	onMount(() => {
		const media = window.matchMedia('(prefers-reduced-motion: reduce)');
		const perbarui = () => { gerakDikurangi = media.matches; };
		perbarui();
		media.addEventListener('change', perbarui);
		return () => media.removeEventListener('change', perbarui);
	});

	const judul: Record<string, string> = { success: 'Berhasil', error: 'Gagal', info: 'Informasi' };
</script>

<div class="toast-wadah" aria-live="polite" aria-atomic="false">
	{#each $toasts as item (item.id)}
		<div
			class={`toast-kartu toast-${item.type}`}
			role={item.type === 'error' ? 'alert' : 'status'}
			transition:fly={{ x: gerakDikurangi ? 0 : 22, y: gerakDikurangi ? 0 : -6, duration: gerakDikurangi ? 0 : 200 }}
		>
			<span class="toast-ikon" aria-hidden="true">{item.type === 'success' ? '✓' : item.type === 'error' ? '!' : 'i'}</span>
			<div class="toast-isi">
				<p class="toast-judul">{judul[item.type] || 'Informasi'}</p>
				<p class="toast-pesan">{item.message}</p>
			</div>
			<button type="button" class="toast-tutup" aria-label="Tutup notifikasi" title="Tutup" onclick={() => toast.dismiss(item.id)}>×</button>
		</div>
	{/each}
</div>

<style>
	.toast-wadah {
		position: fixed;
		top: calc(var(--ds-topbar-height, 64px) + 12px);
		right: 18px;
		z-index: 400;
		display: flex;
		flex-direction: column;
		gap: 10px;
		width: min(400px, calc(100vw - 24px));
		pointer-events: none;
	}
	.toast-kartu {
		--toast-bg: var(--color-paper, #fff);
		--toast-border: var(--color-line, #dbe5dc);
		--toast-aksen: var(--color-leaf, #009933);
		--toast-ikon-bg: color-mix(in srgb, var(--color-leaf, #009933) 14%, var(--color-paper, #fff));
		--toast-judul: var(--color-leaf, #007a29);
		--toast-teks: var(--color-ink, #1c2a23);
		display: flex;
		align-items: flex-start;
		gap: 10px;
		width: 100%;
		padding: 11px 10px 11px 12px;
		border: 1px solid var(--toast-border);
		border-left: 3px solid var(--toast-aksen);
		border-radius: var(--ds-radius-card, 10px);
		background: var(--toast-bg);
		box-shadow: 0 16px 36px rgb(16 58 36 / .18), 0 2px 6px rgb(16 58 36 / .08);
		pointer-events: auto;
	}
	.toast-kartu.toast-error {
		--toast-aksen: #e11d48;
		--toast-ikon-bg: #ffe4e6;
		--toast-judul: #9f1239;
		border-color: #f6d0d6;
		border-left-color: var(--toast-aksen);
		background: #fff6f7;
	}
	.toast-kartu.toast-success {
		--toast-aksen: #16a34a;
		--toast-ikon-bg: #dcfce7;
		--toast-judul: #166534;
		border-color: #cdeed9;
		border-left-color: var(--toast-aksen);
		background: #f3fbf6;
	}
	.toast-kartu.toast-info {
		--toast-aksen: #2563eb;
		--toast-ikon-bg: #dbeafe;
		--toast-judul: #1d4ed8;
		border-color: #cfe0fb;
		border-left-color: var(--toast-aksen);
		background: #f4f8ff;
	}
	.toast-ikon {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		flex: 0 0 auto;
		margin-top: 1px;
		border-radius: 50%;
		background: var(--toast-ikon-bg);
		color: var(--toast-aksen);
		font-size: 13px;
		font-weight: 800;
		line-height: 1;
	}
	.toast-isi { flex: 1 1 auto; min-width: 0; }
	.toast-judul {
		margin: 0;
		color: var(--toast-judul);
		font-size: 11.5px;
		font-weight: 750;
		letter-spacing: .01em;
		line-height: 1.3;
	}
	.toast-pesan {
		margin: 2px 0 0;
		color: var(--toast-teks);
		font-size: 12.5px;
		font-weight: 500;
		line-height: 1.45;
		overflow-wrap: anywhere;
	}
	.toast-tutup {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		flex: 0 0 auto;
		padding: 0;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--toast-teks);
		font-size: 18px;
		line-height: 1;
		opacity: .6;
		cursor: pointer;
	}
	.toast-tutup:hover { opacity: 1; background: rgb(0 0 0 / .05); }
	:global(html[data-tema='gelap']) .toast-kartu.toast-success {
		background: #0d2a1c;
		border-color: #1d5a3a;
		border-left-color: #22c55e;
		--toast-ikon-bg: #14532d;
		--toast-judul: #86efac;
		--toast-teks: #d4f3e1;
	}
	:global(html[data-tema='gelap']) .toast-kartu.toast-error {
		background: #2a1118;
		border-color: #5c2330;
		border-left-color: #fb7185;
		--toast-ikon-bg: #4c1320;
		--toast-judul: #fda4af;
		--toast-teks: #f9d4da;
	}
	:global(html[data-tema='gelap']) .toast-kartu.toast-info {
		background: #10203a;
		border-color: #28446e;
		border-left-color: #60a5fa;
		--toast-ikon-bg: #1e3a5f;
		--toast-judul: #93c5fd;
		--toast-teks: #dbeafe;
	}
	@media (max-width: 767px) {
		.toast-wadah {
			top: calc(var(--ds-topbar-height-mobile, 58px) + 10px);
			right: 12px;
			left: 12px;
			width: auto;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.toast-kartu { transition: none; }
	}
</style>
