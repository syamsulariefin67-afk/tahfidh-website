<script lang="ts">
	import Skeleton from './Skeleton.svelte';
	let { baris = 5, kolom = 6, kelas = '' }: { baris?: number; kolom?: number; kelas?: string } = $props();
</script>

<div class={`ds-skeleton-tabel ${kelas}`} role="status" aria-label="Memuat data">
	{#each Array.from({ length: baris }) as _, i}
		<div class="ds-skeleton-baris" style={`grid-template-columns:repeat(${kolom}, minmax(0, 1fr))`}>
			{#each Array.from({ length: kolom }) as _, j}
				<Skeleton w={j === 0 ? '72%' : j === kolom - 1 ? '58%' : '86%'} h={12} />
			{/each}
		</div>
	{/each}
</div>
