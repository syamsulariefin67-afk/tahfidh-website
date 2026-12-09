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
