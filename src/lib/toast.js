// Notifikasi heads-up global untuk seluruh aplikasi (berhasil / gagal / info).
import { writable } from 'svelte/store';

let urutan = 1;
export const toasts = writable([]);

function tambah(type, message, duration) {
	const teks = String(message ?? '').trim();
	if (!teks) return 0;
	const id = urutan++;
	const lama = type === 'error' ? 7000 : 5000;
	const ms = Number.isFinite(duration) ? Number(duration) : lama;
	toasts.update((daftar) => [...daftar.slice(-3), { id, type, message: teks }]);
	if (ms > 0) setTimeout(() => hapusToast(id), ms);
	return id;
}

export function hapusToast(id) {
	toasts.update((daftar) => daftar.filter((item) => item.id !== id));
}

export const toast = {
	success: (message, duration) => tambah('success', message, duration),
	error: (message, duration) => tambah('error', message, duration),
	info: (message, duration) => tambah('info', message, duration),
	dismiss: hapusToast,
};
