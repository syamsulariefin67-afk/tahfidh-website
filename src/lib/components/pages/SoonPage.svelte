<script lang="ts">
	let { title }: { title: string } = $props();
</script>

<section class="grid min-h-72 place-items-center rounded-2xl border border-line bg-white p-8 text-center">
	<div class="max-w-xl">
		<div aria-hidden="true" class="text-4xl">🚧</div>
		<h2 class="mt-3 text-xl font-semibold text-ink">{title}</h2>
		<p class="mt-2 text-sm leading-6 text-muted">Menu ini belum dibangun. Konsepnya tersedia di halaman UHQ yang sudah ada. Gunakan sebagai acuan saat aplikasi final dibuat.</p>
	</div>
</section>
