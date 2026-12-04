import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const envPath = resolve(process.cwd(), '.env');
if (existsSync(envPath)) {
	for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
		const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
		if (!match || process.env[match[1]] !== undefined) continue;
		let value = match[2];
		if (value.startsWith('"') && value.endsWith('"')) {
			try { value = JSON.parse(value); } catch { value = value.slice(1, -1); }
		} else if (value.startsWith("'") && value.endsWith("'")) {
			value = value.slice(1, -1);
		} else {
			value = value.replace(/\s+#.*$/, '').trim();
		}
		process.env[match[1]] = value;
	}
}

const databaseUrl = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;

if (databaseUrl && databaseUrl.protocol !== 'mysql:') {
	throw new Error('DATABASE_URL harus menggunakan protokol mysql://.');
}

const namaDariUrl = databaseUrl?.pathname.replace(/^\/+/, '');

export const databaseConfig = {
	host: process.env.DB_HOST || databaseUrl?.hostname || '127.0.0.1',
	port: Number(process.env.DB_PORT || databaseUrl?.port || 3306),
	user: process.env.DB_USER || (databaseUrl ? decodeURIComponent(databaseUrl.username) : '') || 'root',
	password: process.env.DB_PASSWORD ?? (databaseUrl ? decodeURIComponent(databaseUrl.password) : ''),
	database: process.env.DB_NAME || (namaDariUrl ? decodeURIComponent(namaDariUrl) : '') || 'app_ketahfidhan',
	charset: 'utf8mb4',
	multipleStatements: true,
	dateStrings: true
};

if (!/^[A-Za-z0-9_]+$/.test(databaseConfig.database)) {
	throw new Error('Nama database hanya boleh berisi huruf, angka, dan garis bawah.');
}

export function konfigurasiKoneksi(database = databaseConfig.database) {
	return { ...databaseConfig, database: database || undefined };
}
