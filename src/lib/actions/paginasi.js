/**
 * Hitung kapasitas baris tabel berdasarkan ruang yang terlihat.
 * Dipakai oleh tabel yang memiliki pagination.
 */
function ukur(node, opsi) {
	const tabel = node.querySelector('table');
	const penuh = tabel?.classList.contains('penuh');
	if (penuh) tabel.style.minHeight = 'auto';
	const thead = node.querySelector('thead');
	const baris = node.querySelector('tbody tr');
	const tinggiKepala = thead?.getBoundingClientRect().height || 32;
	const tinggiBaris = baris?.getBoundingClientRect().height || 38;
	const footer = node.closest('section')?.querySelector('[data-paginasi]')
		|| node.parentElement?.querySelector('[data-paginasi]');
	const kotak = node.getBoundingClientRect();
	// Ruang tabel yang tersedia adalah jarak sampai area pagination di bawahnya.
	// Ini bekerja baik untuk kartu penuh maupun tabel yang mengisi sisa halaman.
	const ruangFooter = footer ? footer.getBoundingClientRect().top - kotak.top : 0;
	const ruang = ruangFooter > 40
		? ruangFooter
		: Math.max(0, window.innerHeight - kotak.top - (footer?.getBoundingClientRect().height || 44) - 24);
	const jumlah = Math.max(1, Math.floor((ruang - tinggiKepala) / Math.max(tinggiBaris, 24)));
	if (penuh) tabel.style.minHeight = '';
	opsi?.onSize?.(jumlah);
}

export function paginasiDinamis(node, opsi) {
	let current = opsi;
	const jalankan = () => ukur(node, current);
	const padaResize = () => setTimeout(jalankan, 80);
	window.addEventListener('resize', padaResize);
	const wadah = node.closest('.table-card') || node.closest('section') || node.parentElement;
	const pengamat = wadah ? new ResizeObserver(() => setTimeout(jalankan, 60)) : null;
	if (pengamat) pengamat.observe(wadah);
	const jeda = setTimeout(jalankan, 80);
	return {
		update(next) {
			current = next;
			setTimeout(jalankan, 0);
		},
		destroy() {
			window.removeEventListener('resize', padaResize);
			pengamat?.disconnect();
			clearTimeout(jeda);
		},
	};
}
