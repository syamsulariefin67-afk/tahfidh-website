export async function api(path, { method = 'GET', body, ...options } = {}) {
	const response = await fetch(`/api${path}`, {
		method,
		credentials: 'same-origin',
		headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
		...options,
		...(body === undefined ? {} : { body: JSON.stringify(body) })
	});
	let result;
	try {
		result = await response.json();
	} catch {
		throw new Error(`Respons server tidak valid (${response.status}).`);
	}
	if (!response.ok || result.ok === false) {
		const error = new Error(result.pesan || `Galat ${response.status}.`);
		error.detail = result.detail;
		error.status = response.status;
		throw error;
	}
	return result.data;
}

export function unduhCsv(nama, isi) {
	const file = new Blob([isi], { type: 'text/csv;charset=utf-8' });
	const url = URL.createObjectURL(file);
	const link = document.createElement('a');
	link.href = url;
	link.download = nama;
	link.click();
	URL.revokeObjectURL(url);
}
