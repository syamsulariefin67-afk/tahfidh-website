<script lang="ts">
	import { tick } from 'svelte';

	type Props = {
		value?: string;
		placeholder?: string;
		ariaLabel?: string;
		class?: string;
		oninput?: (event: Event) => void;
	};

	let {
		value = $bindable(''),
		placeholder = 'Cari…',
		ariaLabel = 'Cari data',
		class: className = '',
		oninput
	}: Props = $props();

	let expanded = $state(Boolean(value));
	let wrapper = $state<HTMLDivElement | null>(null);

	function clearSearch() {
		if (!value) return;
		value = '';
		oninput?.(new Event('input'));
	}

	function toggle(event: MouseEvent) {
		if (expanded) {
			clearSearch();
			expanded = false;
			return;
		}
		expanded = true;
		const wrapper = (event.currentTarget as HTMLButtonElement).parentElement;
		void tick().then(() => wrapper?.querySelector('input')?.focus());
	}

	function keydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			clearSearch();
			expanded = false;
		}
	}

	/**
	 * Kembalikan ke ikon saja saat kolom kosong ditinggalkan. Jika masih ada
	 * teks/filter aktif, kolom tetap terbuka agar pengguna tahu data disaring.
	 * Fokus yang berpindah ke tombol ikon tidak menutup kolom lebih dulu supaya
	 * klik pada ikon tetap menjalankan aksi hapus + tutup.
	 */
	function blur(event: FocusEvent) {
		const next = event.relatedTarget as Node | null;
		if (next && wrapper?.contains(next)) return;
		if (!value.trim()) expanded = false;
	}
</script>

<div bind:this={wrapper} class={`search-field ${expanded ? 'expanded' : ''} ${className}`}>
	<button
		type="button"
		class="search-field-trigger"
		aria-label={expanded ? 'Tutup pencarian' : 'Buka pencarian'}
		aria-expanded={expanded}
		title={expanded ? 'Tutup pencarian' : 'Cari'}
		onclick={toggle}
	>
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<circle cx="10.8" cy="10.8" r="6.8"></circle>
			<path d="m16 16 4.2 4.2"></path>
		</svg>
	</button>
	{#if expanded}
		<input
			bind:value
			{placeholder}
			aria-label={ariaLabel}
			oninput={oninput}
			onkeydown={keydown}
			onblur={blur}
		/>
	{/if}
</div>
