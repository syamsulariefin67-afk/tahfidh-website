import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { resolve } from 'node:path';

const baseUrl = 'http://127.0.0.1:4173';
const preview = spawn(
	process.execPath,
	[resolve('node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', '4173'],
	{ stdio: 'ignore' }
);

async function tungguPreview() {
	const batasWaktu = Date.now() + 30_000;
	while (Date.now() < batasWaktu) {
		if (preview.exitCode !== null) throw new Error(`Preview berhenti dengan kode ${preview.exitCode}.`);
		try {
			const response = await fetch(baseUrl, { redirect: 'manual' });
			if (response.status < 500) return;
		} catch {
			// Vite belum siap menerima koneksi.
		}
		await delay(250);
	}
	throw new Error('Preview tidak siap dalam 30 detik.');
}

let kodeKeluar = 1;
try {
	await tungguPreview();
	const runner = spawn(
		process.execPath,
		[resolve('node_modules/playwright/cli.js'), 'test', ...process.argv.slice(2)],
		{ stdio: 'inherit' }
	);
	const [kode] = await once(runner, 'exit');
	kodeKeluar = kode ?? 1;
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
} finally {
	if (preview.exitCode === null) {
		preview.kill();
		await Promise.race([once(preview, 'exit'), delay(2_000)]);
		if (preview.exitCode === null) preview.kill('SIGKILL');
	}
}

process.exitCode = kodeKeluar;
