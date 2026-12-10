/** Fixed page capacity shared by every data table. */
export const BARIS_PER_HALAMAN = 10;

/**
 * Keep every data table synchronized to the shared page capacity.
 *
 * Tables size themselves to their actual rows (height auto), so no placeholder
 * rows are injected. Components still own their page slice; this action only
 * reports the shared page size to them.
 */
export function paginasiDinamis(_node, options) {
	let current = options;
	let frame = 0;

	const apply = () => {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => {
			current?.onSize?.(BARIS_PER_HALAMAN);
		});
	};

	apply();

	return {
		update(next) {
			current = next;
			apply();
		},
		destroy() {
			cancelAnimationFrame(frame);
		},
	};
}

/**
 * Size a desktop table to the height it actually has, so the page itself does
 * not need to scroll. On hidden/mobile tables (or while the layout is still
 * zero-height) it falls back to the shared page capacity.
 */
export function paginasiTinggi(node, options) {
	let current = options;
	let frame = 0;
	let last = 0;

	const terapkan = (jumlah) => {
		if (jumlah === last) return;
		last = jumlah;
		current?.onSize?.(jumlah);
	};

	const hitung = () => {
		frame = 0;
		const head = node.querySelector('thead')?.getBoundingClientRect().height || 0;
		const baris = node.querySelector('tbody tr')?.getBoundingClientRect().height || 0;
		if (!node.clientHeight || !baris) {
			terapkan(BARIS_PER_HALAMAN);
			return;
		}
		const muat = Math.floor((node.clientHeight - head) / baris);
		terapkan(Math.max(current?.min ?? 5, Math.min(current?.max ?? 20, muat)));
	};

	const apply = () => {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(hitung);
	};

	const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
	observer?.observe(node);
	apply();

	return {
		update(next) {
			current = next;
			apply();
		},
		destroy() {
			observer?.disconnect();
			cancelAnimationFrame(frame);
		},
	};
}
