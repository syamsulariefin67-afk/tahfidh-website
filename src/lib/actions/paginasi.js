/** Fixed page capacity shared by every data table. */
export const BARIS_PER_HALAMAN = 10;

const FILLER_ATTR = 'data-baris-kosong';

/**
 * Fill a table body with placeholder rows until it reaches the shared page
 * capacity. Keeping the rendered row count constant makes every table card the
 * same height and keeps the pagination footer aligned across pages.
 */
function lengkapiBarisTabel(root) {
	const table = root.matches?.('table') ? root : root.querySelector?.('table');
	if (!table) return;

	const tbody = table.tBodies?.[0];
	if (!tbody) return;

	for (const row of Array.from(tbody.querySelectorAll(`tr[${FILLER_ATTR}]`))) row.remove();

	const rows = Array.from(tbody.rows);
	if (!rows.length) return;

	const missing = BARIS_PER_HALAMAN - rows.length;
	if (missing <= 0) return;

	const columns = table.tHead?.rows?.[0]?.cells?.length || rows[0]?.cells?.length || 1;
	const fragment = document.createDocumentFragment();
	for (let index = 0; index < missing; index += 1) {
		const row = document.createElement('tr');
		row.setAttribute(FILLER_ATTR, '');
		row.setAttribute('aria-hidden', 'true');
		for (let column = 0; column < columns; column += 1) {
			const cell = document.createElement('td');
			cell.innerHTML = '&nbsp;';
			row.appendChild(cell);
		}
		fragment.appendChild(row);
	}
	tbody.appendChild(fragment);
}

function hanyaBarisKosong(records) {
	return records.every((record) => {
		const nodes = [...record.addedNodes, ...record.removedNodes];
		if (!nodes.length) return true;
		return nodes.every((node) => node.nodeType !== 1 || node.hasAttribute?.(FILLER_ATTR) || node.closest?.(`tr[${FILLER_ATTR}]`));
	});
}

/**
 * Keep each page's data slice synchronized to the global row standard and pad
 * short pages with empty rows. The page components still own the data slice;
 * this action only normalizes the rendered table body.
 */
export function paginasiDinamis(node, options) {
	let current = options;
	let frame = 0;
	let observer = null;
	let applying = false;

	const refresh = () => {
		if (applying) return;
		applying = true;
		observer?.disconnect();
		try {
			lengkapiBarisTabel(node);
		} finally {
			observer?.observe(node, { childList: true, subtree: true });
			applying = false;
		}
	};

	const apply = () => {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => {
			current?.onSize?.(BARIS_PER_HALAMAN);
			refresh();
		});
	};

	observer = new MutationObserver((records) => {
		if (hanyaBarisKosong(records)) return;
		refresh();
	});
	observer.observe(node, { childList: true, subtree: true });

	apply();

	return {
		update(next) {
			current = next;
			apply();
		},
		destroy() {
			cancelAnimationFrame(frame);
			observer?.disconnect();
		},
	};
}
