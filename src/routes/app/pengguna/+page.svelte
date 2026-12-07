<script lang="ts">
	import type { PageProps } from './$types';
	import ModulePage from '#lib/components/ModulePage.svelte';
	let { data }: PageProps = $props();
</script>

<ModulePage module="pengguna" user={data.user} />
