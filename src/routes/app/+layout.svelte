<script lang="ts">
	import AppShell from '#lib/components/AppShell.svelte';
	import type { LayoutProps } from './$types';
	let { children, data }: LayoutProps = $props();
</script>

<svelte:head><title>Halaqah</title></svelte:head>

<AppShell user={data.user}>
	{@render children()}
</AppShell>
