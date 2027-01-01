<script lang="ts">
	import { onMount } from 'svelte';
	import './layout.css';
	import './design-system.css';
	import './dark-theme.css';
	import ToastHost from '#lib/components/ui/ToastHost.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	onMount(() => {
		try {
			const savedTheme = localStorage.getItem('ktf-tema');
			document.documentElement.setAttribute('data-tema', savedTheme === 'gelap' ? 'gelap' : 'terang');
		} catch {
			document.documentElement.setAttribute('data-tema', 'terang');
		}
		if ('serviceWorker' in navigator) {
			navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
				// Notifikasi HP tidak tersedia bila service worker gagal didaftarkan.
			});
		}
	});
</script>

<svelte:head>
	<link rel="icon" href="/favicon-32x32.png?v=7" sizes="32x32" type="image/png" />
	<link rel="icon" href="/favicon-16x16.png?v=7" sizes="16x16" type="image/png" />
	<link rel="icon" href="/favicon.png?v=7" sizes="192x192" type="image/png" />
	<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=7" />
	<link rel="manifest" href="/manifest.webmanifest" />
	<meta name="theme-color" content="#0a5c2e" />
	<title>Halaqah</title>
	<meta name="description" content="Halaqah — sistem pengelolaan kegiatan Ketahfidhan Ma'had Tahfidh Al-Qur'an." />
</svelte:head>

{@render children()}
<ToastHost />
