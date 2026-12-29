<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	export type ButtonVariant = 'solid' | 'secondary' | 'danger';
	type ButtonSize = 'sm' | 'md' | 'lg';

	type Props = Omit<HTMLButtonAttributes, 'class' | 'children'> & {
		variant?: ButtonVariant;
		size?: ButtonSize;
		class?: string;
		children?: Snippet;
	};

	let {
		variant = 'solid',
		size = 'md',
		class: className = '',
		type = 'button',
		children,
		...attributes
	}: Props = $props();
</script>

<button
	{...attributes}
	{type}
	class={`ui-button ui-button--${variant} ui-button--${size} ${className}`}
>
	{@render children?.()}
</button>

<style>
	.ui-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 7px;
		border: 1px solid transparent;
		font: inherit;
		font-weight: 600;
		line-height: 1.2;
		text-align: center;
		text-decoration: none;
		cursor: pointer;
		transition:
			transform 160ms ease,
			box-shadow 160ms ease,
			background-color 160ms ease,
			border-color 160ms ease,
			color 160ms ease;
	}

	.ui-button:hover:not(:disabled) {
		transform: translateY(-1px);
		box-shadow: 0 5px 14px rgb(23 40 30 / 0.13);
	}

	.ui-button:active:not(:disabled) {
		transform: translateY(0) scale(0.98);
		box-shadow: none;
	}

	.ui-button:focus-visible {
		outline: 2px solid var(--color-leaf);
		outline-offset: 2px;
	}

	.ui-button:disabled {
		opacity: 0.52;
		cursor: not-allowed;
		box-shadow: none;
		transform: none;
	}

	.ui-button--solid {
		background: var(--color-leaf);
		color: #fff;
	}

	.ui-button--solid:hover:not(:disabled) {
		background: var(--color-ember);
	}

	.ui-button--secondary {
		border-color: var(--color-line);
		background: var(--color-paper);
		color: var(--color-ink);
	}

	.ui-button--secondary:hover:not(:disabled) {
		border-color: color-mix(in srgb, var(--color-leaf) 35%, var(--color-line));
		background: color-mix(in srgb, var(--color-leaf) 6%, var(--color-paper));
	}

	.ui-button--danger {
		border-color: #b43a4d;
		background: #c94359;
		color: #fff;
	}

	.ui-button--danger:hover:not(:disabled) {
		border-color: #9e2e40;
		background: #ad3548;
		box-shadow: 0 4px 11px rgb(157 46 64 / .2);
	}

	.ui-button--danger:focus-visible {
		outline-color: #c94359;
	}

	:global(html[data-tema='gelap']) .ui-button--solid {
		color: #fff;
	}

	@media (prefers-reduced-motion: reduce) {
		.ui-button,
		.ui-button:hover,
		.ui-button:active {
			transition: none;
			transform: none;
		}
	}

	.ui-button--sm {
		min-height: var(--ds-button-height-sm, 32px);
		padding: 6px 10px;
		border-radius: 0;
		font-size: var(--ds-font-caption, 11px);
	}

	.ui-button--md {
		min-height: var(--ds-button-height-md, 36px);
		padding: 8px var(--ds-button-padding-x, 12px);
		border-radius: 0;
		font-size: var(--ds-font-label, 12px);
	}

	.ui-button--lg {
		min-height: var(--ds-button-height-lg, 42px);
		padding: 10px 16px;
		border-radius: 0;
		font-size: var(--ds-font-body, 13px);
	}
</style>
