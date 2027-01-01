import mysql from 'mysql2';
import deasync from 'deasync';
import { SESI_DEFAULT } from '../lib/sesi-default.js';
import { databaseConfig, konfigurasiKoneksi } from './config.js';
import { SCHEMA_SQL } from './schema.js';
let connection = null;
let initialized = false;

function tunggu(callback) {
	let selesai = false;
	let hasil;
	let galat;
	callback((error, value) => {
		galat = error;
		hasil = value;
		selesai = true;
	});
	deasync.loopWhile(() => !selesai);
	if (galat) throw galat;
	return hasil;
}

function koneksi(database = databaseConfig.database) {
	const next = mysql.createConnection(konfigurasiKoneksi(database));
	tunggu((done) => next.connect(done));
	return next;
}

function queryDengan(conn, sql, params = []) {
	return tunggu((done) => {
		if (params.length) conn.query(sql, params, done);
		else conn.query(sql, done);
	});
}

function pastikanKoneksi() {
	if (connection) return connection;

	const server = koneksi(null);
	try {
		queryDengan(server, `CREATE DATABASE IF NOT EXISTS \`${databaseConfig.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
	} finally {
		tunggu((done) => server.end(done));
	}
	connection = koneksi(databaseConfig.database);
	return connection;
}

function sqlMySQL(sql) {
	return sql
		.replace(/\bINSERT\s+OR\s+IGNORE\s+INTO\b/gi, 'INSERT IGNORE INTO')
		.replace(/\bON\s+CONFLICT(?:\s*\([^)]*\))?\s+DO\s+UPDATE\s+SET\b/gi, 'ON DUPLICATE KEY UPDATE')
		.replace(/\bexcluded\.([A-Za-z_][\w]*)/gi, 'VALUES(`$1`)');
}

export function all(sql, params = []) {
	const rows = queryDengan(pastikanKoneksi(), sqlMySQL(sql), params);
	if (!Array.isArray(rows)) throw new Error('Query daftar tidak mengembalikan baris.');
	return rows;
}

export function get(sql, params = []) {
	return all(sql, params)[0];
}

export function run(sql, params = []) {
	const result = queryDengan(pastikanKoneksi(), sqlMySQL(sql), params);
	return {
		changes: result.affectedRows || 0,
		insertId: result.insertId || 0,
		lastInsertRowid: result.insertId || 0
	};
}

export function now() {
	return new Date().toISOString();
}

export function transaksi(fn) {
	const conn = pastikanKoneksi();
	queryDengan(conn, 'START TRANSACTION');
	try {
		const hasil = fn();
		queryDengan(conn, 'COMMIT');
		return hasil;
	} catch (error) {
		try { queryDengan(conn, 'ROLLBACK'); } catch { /* Pertahankan galat awal. */ }
		throw error;
	}
}

function pastikanKolom(tabel, nama, definisi) {
	const ada = get(
		`SELECT 1 AS ada FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`,
		[tabel, nama]
	);
	if (!ada) run(`ALTER TABLE \`${tabel}\` ADD COLUMN \`${nama}\` ${definisi}`);
	return Boolean(ada);
}

function pastikanIndeks(tabel, nama, kolom) {
	const ada = get(
		`SELECT 1 AS ada FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?`,
		[tabel, nama]
	);
	if (!ada) run(`ALTER TABLE \`${tabel}\` ADD UNIQUE KEY \`${nama}\` (${kolom.map((koluna) => `\`${koluna}\``).join(', ')})`);
}

function pastikanIndeksBiasa(tabel, nama, kolom) {
	const ada = get(
		`SELECT 1 AS ada FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?`,
		[tabel, nama]
	);
	if (!ada) run(`ALTER TABLE \`${tabel}\` ADD KEY \`${nama}\` (${kolom.map((koluna) => `\`${koluna}\``).join(', ')})`);
}

// Tabel yang pernah dibuat dengan COLLATE eksplisit bisa berbeda collation dari
// tabel lain di database yang sama. Perbandingan kolom antar-tabel (mis.
// `kelompok`.`id` = `permintaan_edit_setoran`.`kelompok_id`) lalu gagal dengan
// galat "Illegal mix of collations". Samakan collation tabel ke collation kolom
// pembandingnya agar JOIN tetap valid.
function pastikanCollationTabel(tabel, acuan = 'kelompok.id') {
	const [acuanTabel, acuanKolom] = acuan.split('.');
	const target = get(
		`SELECT COLLATION_NAME AS collation FROM information_schema.columns
		  WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`,
		[acuanTabel, acuanKolom]
	)?.collation;
	if (!target) return;
	const sekarang = get(
		`SELECT TABLE_COLLATION AS collation FROM information_schema.tables
		  WHERE table_schema = DATABASE() AND table_name = ?`,
		[tabel]
	)?.collation;
	if (sekarang && sekarang !== target) {
		run(`ALTER TABLE \`${tabel}\` CONVERT TO CHARACTER SET utf8mb4 COLLATE \`${target}\``);
	}
}

/**
 * NIA akun sistem berubah dari kode lama ke kode numerik. Pindahkan seluruh
 * referensi (akun, peran, dan tabel lain yang merujuk orang.id) lalu ganti
 * primary key-nya. Aman dijalankan berulang: dilewati bila NIA lama sudah
 * tidak ada atau NIA baru sudah terpakai.
 */
function gantiNiaAkunSistem() {
	const peta = [
		['SYS-0001', '99000001'],
		['PGBD-0001', '88000001'],
		['SYS-0002', '77000001'],
	];
	const perlu = peta.filter(([lama, baru]) =>
		get('SELECT 1 AS ada FROM orang WHERE id = ?', [lama])
		&& get('SELECT 1 AS ada FROM akun WHERE orang_id = ?', [lama])
		&& !get('SELECT 1 AS ada FROM orang WHERE id = ?', [baru])
	);
	if (!perlu.length) return;
	const rujukan = all(
		`SELECT table_name AS tabel, column_name AS kolom
		   FROM information_schema.key_column_usage
		  WHERE table_schema = DATABASE() AND referenced_table_name = 'orang'
		    AND NOT (table_name = 'orang' AND column_name = 'id')`
	);
	run('SET FOREIGN_KEY_CHECKS = 0');
	try {
		transaksi(() => {
			for (const [lama, baru] of perlu) {
				for (const { tabel, kolom } of rujukan) {
					run(`UPDATE \`${tabel}\` SET \`${kolom}\` = ? WHERE \`${kolom}\` = ?`, [baru, lama]);
				}
				run('UPDATE orang SET id = ? WHERE id = ?', [baru, lama]);
			}
		});
	} finally {
		run('SET FOREIGN_KEY_CHECKS = 1');
	}
}

export function migrasi() {
	if (initialized) return;
	const conn = pastikanKoneksi();
	try {
		queryDengan(conn, SCHEMA_SQL);

		// Konsep Koreksi Posisi sudah dihapus; tabel lama dibersihkan bila masih ada.
		// Cek dulu agar database baru tidak memerlukan hak DROP hanya untuk migrasi.
		if (get("SELECT 1 AS ada FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'koreksi_posisi'")) {
			run('DROP TABLE IF EXISTS koreksi_posisi');
		}

		pastikanKolom('tahun_ajaran', 'mulai_mid', 'INT NOT NULL DEFAULT 1');
		const adaSesiMalam = pastikanKolom('kalender_efektif', 'sesi_malam', 'TINYINT NOT NULL DEFAULT 0');
		pastikanKolom('sessi', 'peran_aktif', 'VARCHAR(32) NULL');
		pastikanKolom('akun', 'sistem', 'TINYINT NOT NULL DEFAULT 0');
		pastikanKolom('akun', 'sandi_terlihat', 'VARCHAR(255) NULL');
		gantiNiaAkunSistem();
		// Sandi yang sudah diganti pengguna tidak disimpan dalam teks biasa.
		run('UPDATE akun SET sandi_terlihat = NULL WHERE must_change_password = 0 AND sandi_terlihat IS NOT NULL');
		pastikanKolom('santri', 'terhapus', 'TINYINT NOT NULL DEFAULT 0');
		pastikanKolom('santri', 'sumber_data', "VARCHAR(16) NOT NULL DEFAULT 'manual'");
		pastikanKolom('santri', 'sinkron_terakhir', 'VARCHAR(40) NULL');
		// Data lokal santri dari Data Induk boleh kosong sampai diisi lewat impor data lokal.
		const nullableSantri = get(
			`SELECT SUM(IS_NULLABLE = 'YES') AS jumlah FROM information_schema.columns
			  WHERE table_schema = DATABASE() AND table_name = 'santri' AND column_name IN ('program','kategori','status')`
		)?.jumlah;
		if (Number(nullableSantri || 0) < 3) {
			run('ALTER TABLE santri MODIFY program VARCHAR(16) NULL, MODIFY kategori VARCHAR(16) NULL, MODIFY status VARCHAR(16) NULL');
		}
		pastikanKolom('kelompok', 'terhapus', 'TINYINT NOT NULL DEFAULT 0');
		run("UPDATE akun SET sandi_terlihat='password123' WHERE must_change_password=1 AND sandi_terlihat IS NULL");
		pastikanKolom('setoran_harian', 'hadir_malam', "VARCHAR(4) NOT NULL DEFAULT 'H'");
		pastikanKolom('setoran_harian', 'ziyadah_pagi', 'INT NOT NULL DEFAULT 0');
		pastikanKolom('setoran_harian', 'ziyadah_sore', 'INT NOT NULL DEFAULT 0');
		pastikanKolom('setoran_harian', 'ziyadah_malam', 'INT NOT NULL DEFAULT 0');
		pastikanKolom('setoran_harian', 'murajaah_pagi', 'TEXT NULL');
		pastikanKolom('setoran_harian', 'murajaah_sore', 'TEXT NULL');
		pastikanKolom('setoran_harian', 'murajaah_malam', 'TEXT NULL');
		pastikanKolom('setoran_harian', 'absen_pagi', 'TINYINT NOT NULL DEFAULT 0');
		pastikanKolom('setoran_harian', 'absen_sore', 'TINYINT NOT NULL DEFAULT 0');
		pastikanKolom('setoran_harian', 'absen_malam', 'TINYINT NOT NULL DEFAULT 0');
		pastikanKolom('permintaan_edit_setoran', 'sesi', 'VARCHAR(16) NULL');
		pastikanKolom('permintaan_edit_setoran', 'dilihat_sesi', 'VARCHAR(64) NULL');
		pastikanKolom('permintaan_edit_setoran', 'dilihat_at', 'VARCHAR(40) NULL');
		pastikanKolom('permintaan_edit_setoran', 'dibuka_at', 'VARCHAR(40) NULL');
		pastikanKolom('permintaan_edit_setoran', 'selesai_at', 'VARCHAR(40) NULL');
		pastikanCollationTabel('permintaan_edit_setoran');
		pastikanCollationTabel('permintaan_edit_roling');
		pastikanCollationTabel('push_langganan', 'orang.id');
		pastikanCollationTabel('notifikasi', 'orang.id');
		pastikanKolom('setoran_harian', 'periode_id', 'VARCHAR(32) NULL');
		pastikanKolom('roling', 'periode_id', 'VARCHAR(32) NULL');
		pastikanKolom('roling', 'sesi', 'VARCHAR(16) NULL');
		pastikanKolom('roling', 'catatan_kelancaran', 'TEXT NULL');
		pastikanKolom('roling', 'catatan_fashohah', 'TEXT NULL');
		pastikanKolom('roling', 'catatan_tajwid', 'TEXT NULL');
		// Nilai rubrik seperti "Baik Sekali" butuh lebih dari 4 karakter.
		const panjangPenilaian = get(
			`SELECT CHARACTER_MAXIMUM_LENGTH n FROM information_schema.columns
			  WHERE table_schema = DATABASE() AND table_name = 'roling' AND column_name = 'kelancaran'`
		)?.n;
		if (Number(panjangPenilaian || 0) < 20) {
			run('ALTER TABLE roling MODIFY kelancaran VARCHAR(20) NOT NULL, MODIFY fashohah VARCHAR(20) NOT NULL, MODIFY tajwid VARCHAR(20) NOT NULL');
		}
		pastikanKolom('alihan_kelompok', 'sesi', "VARCHAR(16) NOT NULL DEFAULT 'pagi,sore'");
		// Konsep bentuk rolling (Maju/Duduk) sudah dihapus.
		if (get("SELECT 1 AS ada FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'roling' AND column_name = 'bentuk'")) {
			run('ALTER TABLE roling DROP COLUMN bentuk');
		}
		// Lengkapi periode_id data lama berdasarkan rentang tanggal Mid yang memuatnya.
		run(`UPDATE setoran_harian sh SET sh.periode_id = (
			SELECT p.id FROM periode p WHERE p.jenis='mid' AND p.tanggal_mulai<>''
				AND p.tanggal_mulai<=sh.tanggal AND (p.tanggal_selesai='' OR p.tanggal_selesai>=sh.tanggal)
			ORDER BY p.urutan DESC LIMIT 1)
			WHERE sh.periode_id IS NULL`);
		run(`UPDATE roling r SET r.periode_id = (
			SELECT p.id FROM periode p WHERE p.jenis='mid' AND p.tanggal_mulai<>''
				AND p.tanggal_mulai<=r.tanggal AND (p.tanggal_selesai='' OR p.tanggal_selesai>=r.tanggal)
			ORDER BY p.urutan DESC LIMIT 1)
			WHERE r.periode_id IS NULL`);
		pastikanKolom('uhq_setoran', 'tanggal', "VARCHAR(10) NOT NULL DEFAULT ''");
		pastikanKolom('uhq_absen_sesi', 'tanggal', "VARCHAR(10) NOT NULL DEFAULT ''");
		run("UPDATE uhq_setoran SET tanggal=LEFT(created_at,10) WHERE tanggal=''");
		run(`UPDATE uhq_absen_sesi a
			JOIN uhq_kelompok k ON k.id=a.uhq_kelompok_id
			JOIN uhq u ON u.id=k.uhq_id
			SET a.tanggal=COALESCE(NULLIF(u.tanggal_mulai,''),'')
			WHERE a.tanggal=''`);
		if (get("SELECT 1 AS ada FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='uhq_absen_sesi' AND index_name='uq_absen'")) {
			run('ALTER TABLE uhq_absen_sesi DROP INDEX uq_absen');
		}
		pastikanIndeks('uhq_absen_sesi', 'uq_absen_hari', ['uhq_kelompok_id', 'tanggal', 'sesi']);
		pastikanIndeksBiasa('log_perubahan', 'idx_log_created', ['created_at']);
		pastikanIndeksBiasa('log_perubahan', 'idx_log_tabel', ['tabel']);
		pastikanIndeksBiasa('log_perubahan', 'idx_log_oleh', ['oleh']);
		// Indeks gabungan untuk query "terbaru per santri" dan tampilan tabel.
		pastikanIndeksBiasa('roling', 'idx_roling_nis_tanggal', ['nis', 'tanggal', 'id']);
		pastikanIndeksBiasa('setoran_harian', 'idx_setoran_nis_tanggal', ['nis', 'tanggal', 'id']);
		pastikanIndeksBiasa('penempatan', 'idx_penempatan_nis_tahun', ['nis', 'tahun_id', 'selesai']);
		pastikanIndeksBiasa('alihan_kelompok', 'idx_alihan_penerima', ['penerima_id', 'status', 'mulai', 'selesai']);

		if (!get("SELECT nilai FROM pengaturan WHERE kunci = 'sesi_tasmi'")) {
			setPengaturan('sesi_tasmi', SESI_DEFAULT);
		}

		if (!adaSesiMalam) {
			run(`UPDATE kalender_efektif SET sesi_malam = 1, sesi_sore = 0, sesi = 2
				WHERE sumber = 'otomatis' AND efektif = 1
				AND DAYOFWEEK(tanggal) = 3 AND sesi_sore = 1`);
		}
		initialized = true;
	} catch (error) {
		initialized = false;
		throw error;
	}
}

export function log({ tabel, ref_id = null, aksi, detail = null, alasan = null, oleh = null }) {
	run(`INSERT INTO log_perubahan (tabel, ref_id, aksi, detail, alasan, oleh, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)`,
	[tabel, ref_id, aksi || 'tindakan', detail ? JSON.stringify(detail) : null, alasan, oleh, now()]);
}

export function getPengaturan(kunci, fallback = null) {
	const baris = get('SELECT nilai FROM pengaturan WHERE kunci = ?', [kunci]);
	return baris ? JSON.parse(baris.nilai) : fallback;
}

export function setPengaturan(kunci, nilai) {
	run(`INSERT INTO pengaturan (kunci, nilai, updated_at) VALUES (?, ?, ?)
		ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai, updated_at = excluded.updated_at`,
	[kunci, JSON.stringify(nilai), now()]);
}

export function tutup() {
	if (!connection) return;
	const oldConnection = connection;
	connection = null;
	initialized = false;
	tunggu((done) => oldConnection.end(done));
}

export const db = {
	exec(sql) { return queryDengan(pastikanKoneksi(), sql); },
	prepare(sql) {
		return {
			all(...params) { return all(sql, params); },
			get(...params) { return get(sql, params); },
			run(...params) { return run(sql, params); }
		};
	}
};

export const DB_NAME = databaseConfig.database;
