let antrean = Promise.resolve();

export function dalamAntrean(fn) {
	const pekerjaan = antrean.then(fn, fn);
	antrean = pekerjaan.then(() => undefined, () => undefined);
	return pekerjaan;
}
