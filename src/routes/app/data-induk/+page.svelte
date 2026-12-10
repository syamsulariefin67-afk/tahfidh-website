<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';

	// "Data Induk" bukan menu terpisah. Alias lama diarahkan ke Pengguna agar
	// bookmark lama tetap berfungsi tanpa menduplikasi halaman.
	onMount(() => {
		void goto('/app/pengguna', { replaceState: true });
	});
</script>

<p class="p-6 text-sm text-muted" role="status">Mengalihkan ke Pengguna…</p>
