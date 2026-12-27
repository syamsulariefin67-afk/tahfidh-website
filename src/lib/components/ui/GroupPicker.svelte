<script lang="ts">
	import { tick } from 'svelte';

	type Grup = {
		id: string | number;
		nama?: string;
		kode?: string;
		nama_muhaffidh?: string;
		program?: string;
	};

	type Props = {
		groups?: Grup[];
		value?: string;
		placeholder?: string;
		disabled?: boolean;
		onchange?: (group: Grup | null) => void;
	};

	let {
		groups = [],
		value = $bindable(''),
		placeholder = 'Pilih kelompok',
		disabled = false,
		onchange
	}: Props = $props();

	let terbuka = $state(false);
	let teks = $state('');
	let sorot = $state(-1);
	let root = $state<HTMLDivElement | null>(null);
	let inputEl = $state<HTMLInputElement | null>(null);
	let daftarEl = $state<HTMLUListElement | null>(null);

	function label(g: Grup | null) {
		if (!g) return '';
		const nama = g.nama || g.kode || '—';
		return `${nama} - ${g.nama_muhaffidh || 'Belum ada muhaffidh'}`;
	}

	const terpilih = $derived(groups.find((g) => String(g.id) === String(value)) || null);
	const labelTerpilih = $derived(label(terpilih));
	const hasil = $derived.by(() => {
		const kueri = teks.trim().toLowerCase();
		if (!kueri || kueri === labelTerpilih.toLowerCase()) return groups;
		return groups.filter((g) =>
			[g.nama, g.kode, g.nama_muhaffidh].some((nilai) => String(nilai || '').toLowerCase().includes(kueri))
		);
	});

	// Saat dropdown tertutup, kolom menampilkan pilihan aktif (atau kosong).
	$effect(() => {
		if (!terbuka) teks = labelTerpilih;
	});

	function gulirSorot() {
		daftarEl?.querySelector<HTMLElement>('[data-sorot="true"]')?.scrollIntoView({ block: 'nearest' });
	}

	function buka() {
		if (disabled || terbuka) return;
		terbuka = true;
		const posisi = hasil.findIndex((g) => String(g.id) === String(value));
		sorot = hasil.length ? Math.max(0, posisi) : -1;
		void tick().then(() => {
			inputEl?.select();
			gulirSorot();
		});
	}

	function tutup(kembalikan = true) {
		if (!terbuka) return;
		terbuka = false;
		sorot = -1;
		if (kembalikan) teks = labelTerpilih;
	}

	function pilih(g: Grup) {
		value = String(g.id);
		teks = label(g);
		terbuka = false;
		sorot = -1;
		onchange?.(g);
		inputEl?.blur();
	}

	function hapus(event: MouseEvent) {
		event.preventDefault();
		event.stopPropagation();
		if (disabled) return;
		value = '';
		teks = '';
		terbuka = false;
		sorot = -1;
		onchange?.(null);
	}

	function saatInput(event: Event) {
		teks = (event.currentTarget as HTMLInputElement).value;
		if (!terbuka) terbuka = true;
		sorot = hasil.length ? 0 : -1;
		void tick().then(gulirSorot);
	}

	function saatKunci(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			if (!terbuka) buka();
			else if (hasil.length) {
				sorot = (sorot + 1) % hasil.length;
				void tick().then(gulirSorot);
			}
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			if (!terbuka) buka();
			else if (hasil.length) {
				sorot = sorot <= 0 ? hasil.length - 1 : sorot - 1;
				void tick().then(gulirSorot);
			}
		} else if (event.key === 'Enter') {
			if (!terbuka) return;
			event.preventDefault();
			const pilihan = hasil[sorot];
			if (pilihan) pilih(pilihan);
			else tutup();
		} else if (event.key === 'Escape') {
			if (!terbuka) return;
			event.preventDefault();
			tutup();
		} else if (event.key === 'Tab') {
			tutup();
		}
	}

	function klikLuar(event: MouseEvent) {
		if (!terbuka) return;
		const target = event.target as Node | null;
		if (root && target && !root.contains(target)) tutup();
	}
</script>

<svelte:window onclick={klikLuar} />

<div bind:this={root} class={`group-picker ${disabled ? 'disabled' : ''}`}>
	<input
		bind:this={inputEl}
		class="group-picker-input"
		type="text"
		role="combobox"
		aria-expanded={terbuka}
		aria-autocomplete="list"
		aria-haspopup="listbox"
		aria-controls={terbuka ? 'daftar-kelompok' : undefined}
		autocomplete="off"
		spellcheck="false"
		{disabled}
		{placeholder}
		bind:value={teks}
		onclick={buka}
		onfocus={buka}
		oninput={saatInput}
		onkeydown={saatKunci}
	/>

	<span class="group-picker-ikon">
		{#if value && !disabled}
			<button
				type="button"
				class="group-picker-hapus"
				aria-label="Hapus pilihan kelompok"
				title="Hapus pilihan"
				onmousedown={(event) => event.preventDefault()}
				onclick={hapus}
			>×</button>
		{/if}
		<svg class="group-picker-panah" class:terbuka viewBox="0 0 20 20" aria-hidden="true">
			<path d="M5 7.5 10 12.5 15 7.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
		</svg>
	</span>

	{#if terbuka}
		<ul bind:this={daftarEl} id="daftar-kelompok" class="group-picker-daftar" role="listbox" aria-label="Daftar kelompok">
			{#each hasil as g, index (g.id)}
				<li>
					<button
						type="button"
						role="option"
						aria-selected={String(g.id) === String(value)}
						data-sorot={sorot === index}
						class="group-picker-opsi"
						class:terpilih={String(g.id) === String(value)}
						class:sorot={sorot === index}
						onmousedown={(event) => event.preventDefault()}
						onclick={() => pilih(g)}
					>{label(g)}</button>
				</li>
			{:else}
				<li class="group-picker-kosong">Tidak ada kelompok yang cocok.</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.group-picker {
		position: relative;
	}

	.group-picker-input {
		box-sizing: border-box;
		display: block;
		width: 100%;
		height: var(--ds-control-height, 38px);
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-control, 0);
		background: var(--ds-field-bg);
		padding: 8px 58px 8px var(--ds-control-padding-x, 12px);
		font-family: inherit;
		font-size: var(--ds-font-body, 13px);
		font-weight: 500;
		letter-spacing: normal;
		line-height: var(--ds-line-height-control, 1.2);
		color: var(--ds-field-text);
		text-overflow: ellipsis;
	}

	.group-picker-input::placeholder {
		color: var(--color-muted);
	}

	.group-picker-input:focus-visible {
		outline: none;
		border-color: var(--color-leaf);
		box-shadow: var(--ds-focus-ring);
	}

	.group-picker-input:disabled {
		cursor: not-allowed;
		background: var(--ds-field-disabled-bg);
		border-color: var(--ds-field-disabled-border);
		color: var(--ds-field-disabled-text);
		-webkit-text-fill-color: var(--ds-field-disabled-text);
		opacity: 1;
	}

	.group-picker.disabled .group-picker-ikon {
		color: var(--ds-field-disabled-text);
	}

	.group-picker-ikon {
		position: absolute;
		top: 50%;
		right: 10px;
		display: flex;
		align-items: center;
		gap: 6px;
		transform: translateY(-50%);
		color: var(--color-muted);
		pointer-events: none;
	}

	.group-picker-panah {
		width: 16px;
		height: 16px;
		transition: transform 160ms ease;
	}

	.group-picker-panah.terbuka {
		transform: rotate(180deg);
	}

	.group-picker-hapus {
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: var(--color-muted);
		font: inherit;
		font-size: 15px;
		line-height: 1;
		cursor: pointer;
		pointer-events: auto;
	}

	.group-picker-hapus:hover {
		background: var(--color-cream);
		color: var(--color-ink);
	}

	.group-picker-daftar {
		position: absolute;
		z-index: 40;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		max-height: 18rem;
		overflow-y: auto;
		margin: 0;
		padding: 4px 0;
		list-style: none;
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-control, 0);
		background: var(--color-paper);
		box-shadow: 0 12px 28px rgb(13 51 38 / 0.14);
	}

	.group-picker-opsi {
		display: block;
		width: 100%;
		border: 0;
		background: transparent;
		padding: 8px 12px;
		font: inherit;
		color: var(--color-ink);
		text-align: left;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		cursor: pointer;
	}

	.group-picker-opsi.sorot,
	.group-picker-opsi:hover {
		background: var(--color-cream);
	}

	.group-picker-opsi.terpilih {
		background: color-mix(in srgb, var(--color-leaf) 10%, var(--color-paper));
		font-weight: 600;
	}

	.group-picker-kosong {
		padding: 12px;
		font-size: 0.8125rem;
		color: var(--color-muted);
		text-align: center;
	}
</style>
