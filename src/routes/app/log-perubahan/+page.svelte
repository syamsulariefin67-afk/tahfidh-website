<script lang="ts">
	import type { PageProps } from './$types';
	import ModulePage from '#lib/components/ModulePage.svelte';
	let { data }: PageProps = $props();
</script>

<ModulePage module="log-perubahan" user={data.user} />
