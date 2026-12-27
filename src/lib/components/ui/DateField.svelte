<script lang="ts">
	import { formatBulan, formatTanggal } from '#lib/tanggal.js';

	type Props = {
		value?: string;
		type?: 'date' | 'month';
		min?: string;
		max?: string;
		disabled?: boolean;
		required?: boolean;
		name?: string;
		class?: string;
		onchange?: (event: Event) => void;
	};

	let {
		value = $bindable(''),
		type = 'date',
		min,
		max,
		disabled = false,
		required = false,
		name,
		class: className = '',
		onchange
	}: Props = $props();

	let input = $state<HTMLInputElement | null>(null);

	function bukaPicker() {
		if (disabled || !input) return;
		try {
			input.showPicker?.();
		} catch {
			// Browser lama atau picker sudah terbuka: biarkan input native bekerja.
		}
	}

	const teks = $derived(type === 'month' ? formatBulan(value) : formatTanggal(value));
	const kosong = $derived(!String(value || '').trim());
	const petunjuk = $derived(type === 'month' ? 'Pilih bulan' : 'Pilih tanggal');
</script>

<div class={`date-field ${className}`} class:disabled role="presentation" onclick={bukaPicker}>
	<div class="date-field-tampilan" class:kosong aria-hidden="true">
		<span class="date-field-teks">{kosong ? petunjuk : teks}</span>
	</div>
	<input
		bind:this={input}
		class="date-field-native"
		{type}
		bind:value
		{min}
		{max}
		{disabled}
		{required}
		{name}
		{onchange}
	/>
	<svg class="date-field-ikon" viewBox="0 0 24 24" aria-hidden="true">
		<rect x="3.5" y="5" width="17" height="15.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7" />
		<path d="M3.5 9.5h17M8 3.5v3M16 3.5v3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
	</svg>
</div>

<style>
	.date-field {
		position: relative;
		margin-top: 6px;
	}

	.date-field-tampilan {
		display: flex;
		align-items: center;
		width: 100%;
		height: var(--ds-control-height, 38px);
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-control, 8px);
		background: var(--ds-field-bg);
		padding: 0 36px 0 12px;
		font: inherit;
		color: var(--ds-field-text);
		cursor: pointer;
	}

	.date-field-teks {
		display: block;
		width: 100%;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.date-field-tampilan.kosong {
		color: var(--color-muted);
	}

	.date-field-native {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		opacity: 0;
		cursor: pointer;
	}

	.date-field:focus-within .date-field-tampilan {
		outline: 2px solid color-mix(in srgb, var(--color-leaf) 45%, transparent);
		outline-offset: 1px;
	}

	.date-field.disabled .date-field-tampilan {
		cursor: not-allowed;
		background: var(--ds-field-disabled-bg);
		border-color: var(--ds-field-disabled-border);
		color: var(--ds-field-disabled-text);
		opacity: 1;
	}

	.date-field.disabled .date-field-ikon {
		color: var(--ds-field-disabled-text);
	}

	.date-field.disabled .date-field-native {
		cursor: not-allowed;
	}

	.date-field-ikon {
		position: absolute;
		top: 50%;
		right: 11px;
		width: 16px;
		height: 16px;
		transform: translateY(-50%);
		color: var(--color-muted);
		pointer-events: none;
	}
</style>
