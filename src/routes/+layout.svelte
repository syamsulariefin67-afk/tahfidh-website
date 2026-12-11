<script lang="ts">
	import { onMount } from 'svelte';
	import './layout.css';
	import './design-system.css';
	import './dark-theme.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	onMount(() => {
		try {
			const savedTheme = localStorage.getItem('ktf-tema');
			document.documentElement.setAttribute('data-tema', savedTheme === 'gelap' ? 'gelap' : 'terang');
		} catch {
			document.documentElement.setAttribute('data-tema', 'terang');
		}
	});
</script>

<svelte:head>
	<link rel="icon" href="/favicon-32x32.png" sizes="32x32" type="image/png" />
	<link rel="icon" href="/favicon-16x16.png" sizes="16x16" type="image/png" />
	<link rel="icon" href="/favicon.png" sizes="192x192" type="image/png" />
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
	<title>Sistem Ketahfidhan · Ma'had Tahfidh Al-Qur'an</title>
	<meta name="description" content="Sistem pengelolaan kegiatan Ketahfidhan Ma'had Tahfidh Al-Qur'an." />
</svelte:head>

{@render children()}
