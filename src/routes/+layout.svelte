<script lang="ts">
	import { onMount } from 'svelte';
	import './layout.css';
	import './design-system.css';
	import './dark-theme.css';
	import favicon from '#lib/assets/favicon.svg';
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
	<link rel="icon" href={favicon} />
	<title>Sistem Ketahfidhan · Ma'had Tahfidh Al-Qur'an</title>
	<meta name="description" content="Sistem pengelolaan kegiatan Ketahfidhan Ma'had Tahfidh Al-Qur'an." />
</svelte:head>

{@render children()}
