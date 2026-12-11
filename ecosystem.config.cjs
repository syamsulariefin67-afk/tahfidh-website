/**
 * Konfigurasi PM2 untuk aplikasi Ketahfidhan (SvelteKit + adapter-node).
 *
 * PM2 tidak membaca `.env` otomatis, sedangkan adapter-node butuh HOST,
 * PORT, ORIGIN, dan BODY_SIZE_LIMIT saat server start. File ini memuat
 * `.env` produksi lebih dulu, lalu menyerahkannya ke proses aplikasi.
 *
 * Variabel yang sudah di-set di environment shell tidak ditimpa.
 *
 * Pakai:
 *   pm2 start ecosystem.config.cjs
 *   pm2 save
 */
const { existsSync, readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const root = __dirname;

/** Baca `.env` dengan aturan yang sama seperti src/lib/server/.../db/config.js. */
function muatEnv(file) {
	const hasil = {};
	if (!existsSync(file)) return hasil;

	for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
		const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
		if (!match) continue;

		const [, kunci, mentah] = match;
		// Jangan timpa nilai yang sudah ada dari environment shell.
		if (process.env[kunci] !== undefined || hasil[kunci] !== undefined) continue;

		let nilai = mentah;
		if (nilai.startsWith('"') && nilai.endsWith('"')) {
			try {
				nilai = JSON.parse(nilai);
			} catch {
				nilai = nilai.slice(1, -1);
			}
		} else if (nilai.startsWith("'") && nilai.endsWith("'")) {
			nilai = nilai.slice(1, -1);
		} else {
			nilai = nilai.replace(/\s+#.*$/, '').trim();
		}
		hasil[kunci] = nilai;
	}

	return hasil;
}

const dariEnv = muatEnv(resolve(root, '.env'));

module.exports = {
	apps: [
		{
			name: 'ketahfidhan',
			script: resolve(root, 'build', 'index.js'),
			cwd: root,
			instances: 1,
			exec_mode: 'fork',
			autorestart: true,
			watch: false,
			max_memory_restart: '512M',
			restart_delay: 3000,
			kill_timeout: 20000,
			time: true,
			env: {
				...dariEnv,
				// Produksi selalu memakai mode production.
				NODE_ENV: 'production',
				PORT: dariEnv.PORT ?? '3000',
				HOST: dariEnv.HOST ?? '127.0.0.1'
			}
		}
	]
};
