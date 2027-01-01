import { json } from '@sveltejs/kit';
import { migrasi } from '#lib/server/ketahfidhan/db/index.js';
import { dalamAntrean } from '#lib/server/ketahfidhan/db/queue.js';
import { authRouter } from '#lib/server/ketahfidhan/routes/auth.js';
import { hasilRouter } from '#lib/server/ketahfidhan/routes/hasil.js';
import { logRouter } from '#lib/server/ketahfidhan/routes/log.js';
import { masterRouter } from '#lib/server/ketahfidhan/routes/master.js';
import { notifikasiRouter } from '#lib/server/ketahfidhan/routes/notifikasi.js';
import { operasionalRouter } from '#lib/server/ketahfidhan/routes/operasional.js';
import { orangRouter } from '#lib/server/ketahfidhan/routes/orang.js';
import { periodeRouter } from '#lib/server/ketahfidhan/routes/periode.js';
import { santriRouter } from '#lib/server/ketahfidhan/routes/santri.js';
import { uhqRouter } from '#lib/server/ketahfidhan/routes/uhq.js';
import { wajibLogin } from '#lib/server/ketahfidhan/middleware/auth.js';
import { jalankanMiddleware } from '#lib/server/ketahfidhan/lib/router.js';

const grup = [
	['/auth', authRouter],
	['/orang', orangRouter],
	['/santri', santriRouter],
	['/master', masterRouter],
	['/notifikasi', notifikasiRouter],
	['/log', logRouter],
	['/periode', periodeRouter],
	['/operasional', operasionalRouter],
	['/hasil', hasilRouter],
	['/uhq', uhqRouter]
];

function responseAdapter(cookies) {
	let statusCode = 200;
	let body = null;
	let headersSent = false;
	const headers = new Headers();
	const res = {
		get headersSent() {
			return headersSent;
		},
		status(code) {
			statusCode = code;
			return res;
		},
		json(value) {
			body = JSON.stringify(value);
			headers.set('content-type', 'application/json; charset=utf-8');
			headersSent = true;
			return res;
		},
		send(value) {
			body = value;
			headersSent = true;
			return res;
		},
		setHeader(name, value) {
			headers.set(name, String(value));
			return res;
		},
		cookie(name, value, options = {}) {
			cookies.set(name, value, { path: '/', ...options });
			return res;
		},
		clearCookie(name, options = {}) {
			cookies.delete(name, { path: '/', ...options });
			return res;
		}
	};
	return {
		res,
		toResponse() {
			if (!headersSent) res.json({ ok: true, data: null, pesan: null });
			return new Response(body, { status: statusCode, headers });
		}
	};
}

async function api(event) {
	return dalamAntrean(() => layaniApi(event));
}

async function layaniApi(event) {
	const path = event.url.pathname.replace(/^\/api/, '') || '/';
	if (path === '/kesehatan' && event.request.method === 'GET') {
		return json({ ok: true, aplikasi: 'Ketahfidhan', waktu: new Date().toISOString() });
	}

	const match = grup.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
	if (!match) return json({ ok: false, pesan: 'Endpoint tidak ditemukan.', detail: null }, { status: 404 });
	const [prefix, router] = match;
	const routePath = path.slice(prefix.length) || '/';
	const query = Object.fromEntries(event.url.searchParams.entries());
	let body = {};
	if (!['GET', 'HEAD'].includes(event.request.method)) {
		const raw = await event.request.text();
		if (raw) {
			try {
				body = JSON.parse(raw);
			} catch {
				return json({ ok: false, pesan: 'Body harus berupa JSON yang valid.', detail: null }, { status: 400 });
			}
		}
	}

	const req = {
		method: event.request.method,
		path: routePath,
		params: {},
		query,
		body,
		cookies: Object.fromEntries(event.cookies.getAll().map(({ name, value }) => [name, value])),
		user: null
	};
	const adapted = responseAdapter(event.cookies);

	try {
		migrasi();
		if (prefix !== '/auth') {
			await jalankanMiddleware([wajibLogin], req, adapted.res);
			if (adapted.res.headersSent) return adapted.toResponse();
		}

		const found = await router.handle(event.request.method, routePath, req, adapted.res);
		if (!found) return json({ ok: false, pesan: 'Endpoint tidak ditemukan.', detail: null }, { status: 404 });
		return adapted.toResponse();
	} catch (error) {
		const foreignKeyError = error?.errno === 1452 || error?.errno === 1451 || String(error?.code || '').startsWith('SQLITE_CONSTRAINT_FOREIGNKEY');
		if (['ECONNREFUSED', 'ETIMEDOUT', 'ER_ACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR'].includes(error?.code)) {
			return json({ ok: false, pesan: 'MySQL tidak dapat diakses. Pastikan layanan MySQL XAMPP berjalan dan konfigurasi basis data sudah benar.', detail: null }, { status: 503 });
		}
		const status = foreignKeyError ? 400 : Number(error?.status) || 500;
		const pesan = foreignKeyError
			? 'Data terkait tidak ditemukan. Periksa pilihan kelompok, tahun ajaran, atau mursyid, lalu simpan lagi.'
			: error?.message || 'Terjadi kesalahan pada server.';
		return json({ ok: false, pesan, detail: null }, { status });
	}
}

export const GET = api;
export const HEAD = api;
export const POST = api;
export const PUT = api;
export const PATCH = api;
export const DELETE = api;
