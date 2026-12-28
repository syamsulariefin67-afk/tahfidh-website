/**
 * Animasi angka naik (Number Counter) yang ringan.
 * Hanya mengubah textContent lewat requestAnimationFrame; tidak memicu
 * re-render Svelte dan berhenti otomatis saat elemen dilepas.
 */
const formatter = new Intl.NumberFormat('id-ID');

function formatAngka(nilai) {
	return formatter.format(Math.max(0, Math.round(nilai)));
}

export function hitungAngka(node, target = 0) {
	let tujuan = Number(target) || 0;
	let tampil = 0;
	let frame = 0;
	let mulai = 0;
	let awal = 0;
	const durasi = 450;

	const kurangiGerak = () =>
		typeof window !== 'undefined'
		&& window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	const hentikan = () => {
		if (frame) cancelAnimationFrame(frame);
		frame = 0;
	};

	const gambar = () => {
		frame = 0;
		const progres = Math.min(1, (performance.now() - mulai) / durasi);
		const mudah = 1 - Math.pow(1 - progres, 3);
		const nilai = awal + (tujuan - awal) * mudah;
		tampil = nilai;
		node.textContent = formatAngka(nilai);
		if (progres < 1) frame = requestAnimationFrame(gambar);
		else { tampil = tujuan; node.textContent = formatAngka(tujuan); }
	};

	const jalankan = () => {
		hentikan();
		if (kurangiGerak() || tujuan === tampil) {
			tampil = tujuan;
			node.textContent = formatAngka(tujuan);
			return;
		}
		awal = tampil;
		mulai = performance.now();
		frame = requestAnimationFrame(gambar);
	};

	node.textContent = formatAngka(0);
	jalankan();

	return {
		update(next) {
			const baru = Number(next) || 0;
			if (baru === tujuan) return;
			tujuan = baru;
			jalankan();
		},
		destroy() {
			hentikan();
		},
	};
}
