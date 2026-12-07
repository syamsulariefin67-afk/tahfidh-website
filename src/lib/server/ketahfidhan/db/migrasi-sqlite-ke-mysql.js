import { DatabaseSync } from 'node:sqlite';
import mysql from 'mysql2/promise';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { databaseConfig } from './config.js';
import { migrasi, tutup } from './index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const sqlitePath = process.env.SQLITE_PATH || resolve(__dirname, '..', '..', '..', '..', '..', '..', 'ketahfidhan-app', 'data', 'ketahfidhan.db');

if (!existsSync(sqlitePath)) {
	throw new Error(`Database SQLite tidak ditemukan di ${sqlitePath}. Atur SQLITE_PATH ke file sumber.`);
}

const urutanTabel = [
	'peran', 'orang', 'orang_peran', 'akun', 'sessi',
	'tahun_ajaran', 'wilayah', 'kelompok', 'santri', 'penempatan',
	'alihan_kelompok', 'pengaturan', 'periode', 'kalender_efektif', 'sesi',
	'setoran_harian', 'roling', 'target_santri', 'penilaian_mid',
	'penutupan_kelompok', 'koreksi_posisi', 'hasil_periode', 'raport_terbit',
	'uhq', 'uhq_kelompok', 'uhq_peserta', 'uhq_setoran', 'uhq_absen_sesi',
	'uhq_evaluasi', 'uhq_hasil', 'log_perubahan'
];

function identifier(value) {
	return `\`${String(value).replaceAll('`', '``')}\``;
}

function bersihkan(nilai) {
	if (nilai === undefined) return null;
	if (typeof nilai === 'bigint') return Number(nilai);
	return nilai;
}

const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
let connection;
try {
	migrasi();
	connection = await mysql.createConnection({
		host: databaseConfig.host,
		port: databaseConfig.port,
		user: databaseConfig.user,
		password: databaseConfig.password,
		database: databaseConfig.database,
		charset: databaseConfig.charset,
		dateStrings: true
	});
	await connection.query('SET FOREIGN_KEY_CHECKS = 0');
	await connection.beginTransaction();

	const tabelSQLite = new Set(sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((row) => row.name));
	const [tabelMySQLRows] = await connection.query('SHOW TABLES');
	const tabelMySQL = new Set(tabelMySQLRows.map((row) => Object.values(row)[0]));
	const tanggalMulaiKelompokUhq = tabelSQLite.has('uhq_kelompok') && tabelSQLite.has('uhq')
		? new Map(sqlite.prepare(`SELECT uk.id, u.tanggal_mulai FROM uhq_kelompok uk JOIN uhq u ON u.id=uk.uhq_id`).all()
			.map((row) => [row.id, row.tanggal_mulai || '']))
		: new Map();
	const ringkasan = [];

	for (const tabel of urutanTabel) {
		if (!tabelSQLite.has(tabel)) continue;
		if (!tabelMySQL.has(tabel)) throw new Error(`Tabel tujuan ${tabel} tidak tersedia di MySQL.`);

		const kolomSQLite = sqlite.prepare(`PRAGMA table_info(${identifier(tabel)})`).all().map((row) => row.name);
		const [kolomMySQLRows] = await connection.query(`SHOW COLUMNS FROM ${identifier(tabel)}`);
		const kolomMySQL = new Set(kolomMySQLRows.map((row) => row.Field));
		const kolomTidakDidukung = kolomSQLite.filter((nama) => !kolomMySQL.has(nama));
		if (kolomTidakDidukung.length) {
			throw new Error(`Kolom ${tabel} belum tersedia di MySQL: ${kolomTidakDidukung.join(', ')}.`);
		}

		const kolomTujuan = [...kolomSQLite];
		const tambahTanggal = ['uhq_setoran', 'uhq_absen_sesi'].includes(tabel) && !kolomSQLite.includes('tanggal') && kolomMySQL.has('tanggal');
		if (tambahTanggal) kolomTujuan.push('tanggal');
		const baris = sqlite.prepare(`SELECT * FROM ${identifier(tabel)}`).all();
		if (!baris.length) {
			ringkasan.push({ tabel, sumber: 0, masuk: 0, dilewati: 0 });
			continue;
		}

		const sql = `INSERT IGNORE INTO ${identifier(tabel)} (${kolomTujuan.map(identifier).join(', ')}) VALUES ?`;
		let masuk = 0;
		for (let offset = 0; offset < baris.length; offset += 250) {
			const bagian = baris.slice(offset, offset + 250).map((row) => kolomTujuan.map((kolom) => {
				if (kolom !== 'tanggal' || kolomSQLite.includes('tanggal')) return bersihkan(row[kolom]);
				if (tabel === 'uhq_setoran') return String(row.created_at || '').slice(0, 10);
				if (tabel === 'uhq_absen_sesi') return tanggalMulaiKelompokUhq.get(row.uhq_kelompok_id) || '';
				return null;
			}));
			const [result] = await connection.query(sql, [bagian]);
			masuk += result.affectedRows;
		}
		ringkasan.push({ tabel, sumber: baris.length, masuk, dilewati: baris.length - masuk });
	}

	await connection.commit();
	await connection.query('SET FOREIGN_KEY_CHECKS = 1');
	console.log(JSON.stringify(ringkasan, null, 2));
	console.log('Migrasi SQLite ke MySQL selesai. Baris dengan kunci duplikat dilewati; tidak ada data tujuan yang dihapus.');
} catch (error) {
	if (connection) {
		try { await connection.rollback(); } catch { /* Pertahankan galat awal. */ }
		try { await connection.query('SET FOREIGN_KEY_CHECKS = 1'); } catch { /* Koneksi akan ditutup. */ }
	}
	throw error;
} finally {
	sqlite.close();
	if (connection) await connection.end();
	tutup();
}
