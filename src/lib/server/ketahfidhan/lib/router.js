function matchPath(pattern, pathname) {
	const expected = pattern.split('/').filter(Boolean);
	const actual = pathname.split('/').filter(Boolean);
	if (expected.length !== actual.length) return null;

	const params = {};
	for (let i = 0; i < expected.length; i += 1) {
		if (expected[i].startsWith(':')) {
			params[expected[i].slice(1)] = decodeURIComponent(actual[i]);
		} else if (expected[i] !== decodeURIComponent(actual[i])) {
			return null;
		}
	}
	return params;
}

async function jalankan(handlers, req, res) {
	for (const handler of handlers) {
		let nextDipanggil = false;
		let nextError = null;
		await handler(req, res, (error) => {
			nextDipanggil = true;
			nextError = error || null;
		});
		if (nextError) throw nextError;
		if (res.headersSent || !nextDipanggil) return;
	}
}

export function Router() {
	const routes = [];
	const daftarkan = (method) => (pattern, ...handlers) => {
		routes.push({ method, pattern, handlers });
	};

	return {
		get: daftarkan('GET'),
		post: daftarkan('POST'),
		put: daftarkan('PUT'),
		patch: daftarkan('PATCH'),
		delete: daftarkan('DELETE'),
		async handle(method, pathname, req, res) {
			const route = routes.find((item) => {
				const methodCocok = item.method === method || (method === 'HEAD' && item.method === 'GET');
				return methodCocok && matchPath(item.pattern, pathname) !== null;
			});
			if (!route) return false;
			req.params = matchPath(route.pattern, pathname);
			await jalankan(route.handlers, req, res);
			return true;
		}
	};
}

export { jalankan as jalankanMiddleware };
