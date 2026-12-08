/** Fixed page capacity shared by every data table. */
export const BARIS_PER_HALAMAN = 11;

/**
 * Keep each page's data slice synchronized to the global 11-row standard.
 * The page components render only the slice; this action does not fake-hide
 * rows or calculate capacity from viewport dimensions.
 */
export function paginasiDinamis(_node, options) {
	let current = options;
	let frame = 0;

	const apply = () => {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => current?.onSize?.(BARIS_PER_HALAMAN));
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
