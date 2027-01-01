// Skema MySQL InnoDB untuk database aplikasi Ketahfidhan.
export const SCHEMA_SQL = String.raw`-- ============================================================
-- Skema Aplikasi Ketahfidhan (MySQL / XAMPP)
-- ============================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE IF NOT EXISTS peran (
  kode        VARCHAR(64) PRIMARY KEY,
  nama        VARCHAR(128) NOT NULL,
  grup        VARCHAR(16) NOT NULL,
  urutan      INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS orang (
  id            VARCHAR(16) PRIMARY KEY,
  nama          VARCHAR(255) NOT NULL,
  email         VARCHAR(255),
  telepon       VARCHAR(64),
  status        VARCHAR(16) NOT NULL DEFAULT 'Aktif',
  tanda_tangan  LONGTEXT,
  created_at    VARCHAR(40) NOT NULL,
  updated_at    VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS orang_peran (
  orang_id    VARCHAR(16) NOT NULL,
  peran_kode  VARCHAR(64) NOT NULL,
  PRIMARY KEY (orang_id, peran_kode),
  FOREIGN KEY (orang_id) REFERENCES orang(id) ON DELETE CASCADE,
  FOREIGN KEY (peran_kode) REFERENCES peran(kode) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Foto profil disimpan terpisah agar daftar orang tidak ikut menarik gambar.
CREATE TABLE IF NOT EXISTS foto_profil (
  orang_id   VARCHAR(16) PRIMARY KEY,
  foto       LONGTEXT NOT NULL,
  updated_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS akun (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  orang_id            VARCHAR(16) NOT NULL UNIQUE,
  username            VARCHAR(128) NOT NULL UNIQUE,
  password_hash       VARCHAR(255) NOT NULL,
  sandi_terlihat      VARCHAR(255),
  must_change_password TINYINT NOT NULL DEFAULT 1,
  failed_attempts     INT NOT NULL DEFAULT 0,
  locked              TINYINT NOT NULL DEFAULT 0,
  sistem              TINYINT NOT NULL DEFAULT 0,
  last_login          VARCHAR(40),
  created_at          VARCHAR(40) NOT NULL,
  updated_at          VARCHAR(40) NOT NULL,
  FOREIGN KEY (orang_id) REFERENCES orang(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sessi (
  token       VARCHAR(128) PRIMARY KEY,
  akun_id     INT NOT NULL,
  peran_aktif VARCHAR(32) NULL,
  expires_at  VARCHAR(40) NOT NULL,
  created_at  VARCHAR(40) NOT NULL,
  FOREIGN KEY (akun_id) REFERENCES akun(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tahun_ajaran (
  id            VARCHAR(32) PRIMARY KEY,
  nama          VARCHAR(32) NOT NULL UNIQUE,
  mulai         VARCHAR(16) NOT NULL,
  status        VARCHAR(16) NOT NULL DEFAULT 'Persiapan',
  mulai_mid     INT NOT NULL DEFAULT 1,
  ditutup_pada  VARCHAR(16),
  ditutup_oleh  VARCHAR(255),
  catatan       TEXT,
  created_at    VARCHAR(40) NOT NULL,
  updated_at    VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS kelompok (
  id            VARCHAR(32) PRIMARY KEY,
  kode          VARCHAR(64) NOT NULL UNIQUE,
  nama          VARCHAR(255) NOT NULL,
  nomor         INT NOT NULL DEFAULT 0,
  jenis         VARCHAR(16) NOT NULL DEFAULT 'Tasmi''',
  tingkat       VARCHAR(32),
  program       VARCHAR(32),
  wilayah       VARCHAR(128),
  tahun_id      VARCHAR(32),
  muhaffidh_id  VARCHAR(16),
  mursyid_id    VARCHAR(16),
  aktif         TINYINT NOT NULL DEFAULT 1,
  terhapus      TINYINT NOT NULL DEFAULT 0,
  created_at    VARCHAR(40) NOT NULL,
  updated_at    VARCHAR(40) NOT NULL,
  FOREIGN KEY (tahun_id) REFERENCES tahun_ajaran(id),
  FOREIGN KEY (muhaffidh_id) REFERENCES orang(id),
  FOREIGN KEY (mursyid_id) REFERENCES orang(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS santri (
  nis             VARCHAR(32) PRIMARY KEY,
  nama            VARCHAR(255) NOT NULL,
  kelas           VARCHAR(64) NOT NULL,
  tingkat         VARCHAR(16),
  jurusan         VARCHAR(64),
  rombel          VARCHAR(8),
  asal            VARCHAR(255),
  program         VARCHAR(16),
  kategori        VARCHAR(16),
  status          VARCHAR(16),
  kelompok_id     VARCHAR(32),
  tahun_id        VARCHAR(32),
  mursyid_id      VARCHAR(16),
  posisi_awal_k   INT NOT NULL DEFAULT 0,
  posisi_kini_k   INT NOT NULL DEFAULT 0,
  terhapus        TINYINT NOT NULL DEFAULT 0,
  sumber_data     VARCHAR(16) NOT NULL DEFAULT 'manual',
  sinkron_terakhir VARCHAR(40),
  created_at      VARCHAR(40) NOT NULL,
  updated_at      VARCHAR(40) NOT NULL,
  FOREIGN KEY (kelompok_id) REFERENCES kelompok(id),
  FOREIGN KEY (tahun_id) REFERENCES tahun_ajaran(id),
  FOREIGN KEY (mursyid_id) REFERENCES orang(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


-- Salinan kabupaten/kota alamat KK dari ekspor Buku Induk, dipakai sebagai sumber field Asal.
CREATE TABLE IF NOT EXISTS data_induk_asal (
  nis             VARCHAR(32) PRIMARY KEY,
  kabupaten_kota  VARCHAR(255) NOT NULL DEFAULT '',
  updated_at      VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS wilayah (
  nama        VARCHAR(128) PRIMARY KEY,
  created_at  VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS penempatan (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  nis         VARCHAR(32) NOT NULL,
  tahun_id    VARCHAR(32) NOT NULL,
  kelompok_id VARCHAR(32),
  mursyid_id  VARCHAR(16),
  mulai       VARCHAR(16) NOT NULL,
  selesai     VARCHAR(16),
  alasan      TEXT,
  oleh        VARCHAR(255),
  created_at  VARCHAR(40) NOT NULL,
  KEY idx_penempatan_nis_tahun (nis, tahun_id, selesai),
  FOREIGN KEY (nis) REFERENCES santri(nis),
  FOREIGN KEY (tahun_id) REFERENCES tahun_ajaran(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS alihan_kelompok (
  id          VARCHAR(32) PRIMARY KEY,
  kelompok_id VARCHAR(32) NOT NULL,
  penerima_id VARCHAR(16) NOT NULL,
  mulai       VARCHAR(16) NOT NULL,
  selesai     VARCHAR(16) NOT NULL,
  alasan      TEXT,
  oleh        VARCHAR(255),
  tahun_id    VARCHAR(32),
  status      VARCHAR(16) NOT NULL DEFAULT 'Aktif',
  sesi        VARCHAR(16) NOT NULL DEFAULT 'pagi,sore',
  created_at  VARCHAR(40) NOT NULL,
  KEY idx_alihan_penerima (penerima_id, status, mulai, selesai),
  FOREIGN KEY (kelompok_id) REFERENCES kelompok(id),
  FOREIGN KEY (penerima_id) REFERENCES orang(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pengaturan (
  kunci       VARCHAR(64) PRIMARY KEY,
  nilai       LONGTEXT NOT NULL,
  updated_at  VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS periode (
  id              VARCHAR(32) PRIMARY KEY,
  jenis           VARCHAR(16) NOT NULL,
  nama            VARCHAR(128) NOT NULL,
  tahun_ajaran    VARCHAR(32) NOT NULL,
  tahun_id        VARCHAR(32),
  urutan          INT NOT NULL,
  tanggal_mulai   VARCHAR(16) NOT NULL DEFAULT '',
  tanggal_selesai VARCHAR(16) NOT NULL DEFAULT '',
  mids            TEXT,
  status          VARCHAR(16) NOT NULL DEFAULT 'rencana',
  sesi_acuan      INT NOT NULL DEFAULT 0,
  dibuka_oleh     VARCHAR(255),
  dibuka_pada     VARCHAR(16),
  dikunci_oleh    VARCHAR(255),
  dikunci_pada    VARCHAR(16),
  catatan         TEXT,
  aturan_beku     LONGTEXT,
  created_at      VARCHAR(40) NOT NULL,
  updated_at      VARCHAR(40) NOT NULL,
  FOREIGN KEY (tahun_id) REFERENCES tahun_ajaran(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS kalender_efektif (
  tanggal     VARCHAR(16) PRIMARY KEY,
  efektif     TINYINT NOT NULL DEFAULT 1,
  sesi        INT NOT NULL DEFAULT 2,
  sesi_pagi   TINYINT NOT NULL DEFAULT 1,
  sesi_sore   TINYINT NOT NULL DEFAULT 1,
  sesi_malam  TINYINT NOT NULL DEFAULT 0,
  keterangan  VARCHAR(128),
  alasan      TEXT,
  sumber      VARCHAR(32) NOT NULL DEFAULT 'otomatis',
  updated_at  VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sesi (
  id          VARCHAR(64) PRIMARY KEY,
  tahun_id    VARCHAR(32),
  periode_id  VARCHAR(32),
  tanggal     VARCHAR(16) NOT NULL,
  shift       VARCHAR(8) NOT NULL,
  kelompok_id VARCHAR(32) NOT NULL,
  muhaffidh_id VARCHAR(16),
  status      VARCHAR(16) NOT NULL DEFAULT 'Rencana',
  alasan      TEXT,
  created_at  VARCHAR(40) NOT NULL,
  UNIQUE KEY uq_sesi (periode_id, tanggal, kelompok_id, shift),
  FOREIGN KEY (tahun_id) REFERENCES tahun_ajaran(id),
  FOREIGN KEY (periode_id) REFERENCES periode(id),
  FOREIGN KEY (kelompok_id) REFERENCES kelompok(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS setoran_harian (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  tanggal       VARCHAR(16) NOT NULL,
  periode_id    VARCHAR(32) NULL,
  nis           VARCHAR(32) NOT NULL,
  kelompok_id   VARCHAR(32) NOT NULL,
  hadir_pagi    VARCHAR(4) NOT NULL DEFAULT 'H',
  hadir_sore    VARCHAR(4) NOT NULL DEFAULT 'H',
  hadir_malam   VARCHAR(4) NOT NULL DEFAULT 'H',
  ziyadah       INT NOT NULL DEFAULT 0,
  ziyadah_pagi  INT NOT NULL DEFAULT 0,
  ziyadah_sore  INT NOT NULL DEFAULT 0,
  ziyadah_malam INT NOT NULL DEFAULT 0,
  murajaah      TEXT,
  murajaah_pagi TEXT,
  murajaah_sore TEXT,
  murajaah_malam TEXT,
  absen_pagi    TINYINT NOT NULL DEFAULT 0,
  absen_sore    TINYINT NOT NULL DEFAULT 0,
  absen_malam   TINYINT NOT NULL DEFAULT 0,
  dicatat_oleh  VARCHAR(255),
  created_at    VARCHAR(40) NOT NULL,
  updated_at    VARCHAR(40) NOT NULL,
  UNIQUE KEY uq_setoran (tanggal, nis),
  KEY idx_setoran_nis_tanggal (nis, tanggal, id),
  FOREIGN KEY (nis) REFERENCES santri(nis),
  FOREIGN KEY (kelompok_id) REFERENCES kelompok(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS permintaan_edit_setoran (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  tanggal           VARCHAR(16) NOT NULL,
  kelompok_id       VARCHAR(32) NOT NULL,
  sesi              VARCHAR(16) NULL,
  alasan            TEXT NOT NULL,
  diajukan_oleh     VARCHAR(255) NOT NULL,
  diajukan_username VARCHAR(64),
  status            VARCHAR(16) NOT NULL DEFAULT 'diajukan',
  diputuskan_oleh   VARCHAR(255),
  diputuskan_at     VARCHAR(40),
  catatan           TEXT,
  digunakan_at      VARCHAR(40),
  dilihat_sesi      VARCHAR(64) NULL,
  dilihat_at        VARCHAR(40) NULL,
  dibuka_at         VARCHAR(40) NULL,
  selesai_at        VARCHAR(40) NULL,
  created_at        VARCHAR(40) NOT NULL,
  KEY idx_permintaan_edit (tanggal, kelompok_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS permintaan_edit_roling (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  tanggal           VARCHAR(16) NOT NULL,
  kelompok_id       VARCHAR(32) NOT NULL,
  alasan            TEXT NOT NULL,
  diajukan_oleh     VARCHAR(255) NOT NULL,
  diajukan_username VARCHAR(64),
  status            VARCHAR(16) NOT NULL DEFAULT 'diajukan',
  diputuskan_oleh   VARCHAR(255),
  diputuskan_at     VARCHAR(40),
  catatan           TEXT,
  digunakan_at      VARCHAR(40),
  dilihat_sesi      VARCHAR(64) NULL,
  dilihat_at        VARCHAR(40) NULL,
  dibuka_at         VARCHAR(40) NULL,
  selesai_at        VARCHAR(40) NULL,
  created_at        VARCHAR(40) NOT NULL,
  KEY idx_permintaan_edit_roling (tanggal, kelompok_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS roling (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  tanggal       VARCHAR(16) NOT NULL,
  periode_id    VARCHAR(32) NULL,
  nis           VARCHAR(32) NOT NULL,
  mursyid_id    VARCHAR(16) NOT NULL,
  sesi          VARCHAR(16) NULL,
  posisi_dari   INT NOT NULL,
  posisi_sampai INT NOT NULL,
  hasil         VARCHAR(255),
  kelancaran    VARCHAR(20) NOT NULL,
  fashohah      VARCHAR(20) NOT NULL,
  tajwid        VARCHAR(20) NOT NULL,
  kualitas      DOUBLE NOT NULL,
  catatan       TEXT,
  catatan_kelancaran TEXT,
  catatan_fashohah   TEXT,
  catatan_tajwid     TEXT,
  created_at    VARCHAR(40) NOT NULL,
  KEY idx_roling_nis_tanggal (nis, tanggal, id),
  FOREIGN KEY (nis) REFERENCES santri(nis),
  FOREIGN KEY (mursyid_id) REFERENCES orang(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS target_santri (
  nis         VARCHAR(32) NOT NULL,
  periode_id  VARCHAR(32) NOT NULL,
  target      INT NOT NULL,
  PRIMARY KEY (nis, periode_id),
  FOREIGN KEY (nis) REFERENCES santri(nis),
  FOREIGN KEY (periode_id) REFERENCES periode(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS penilaian_mid (
  nis            VARCHAR(32) NOT NULL,
  periode_id     VARCHAR(32) NOT NULL,
  responsivitas  TEXT NOT NULL,
  afektif        TEXT NOT NULL,
  lengkap        TINYINT NOT NULL DEFAULT 0,
  dinilai_oleh   VARCHAR(255),
  updated_at     VARCHAR(40) NOT NULL,
  PRIMARY KEY (nis, periode_id),
  FOREIGN KEY (nis) REFERENCES santri(nis),
  FOREIGN KEY (periode_id) REFERENCES periode(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS penutupan_kelompok (
  kelompok_id   VARCHAR(32) NOT NULL,
  periode_id    VARCHAR(32) NOT NULL,
  ditutup_oleh  VARCHAR(255),
  ditutup_at    VARCHAR(40),
  dibuka_oleh   VARCHAR(255),
  dibuka_at     VARCHAR(40),
  alasan        TEXT,
  PRIMARY KEY (kelompok_id, periode_id),
  FOREIGN KEY (kelompok_id) REFERENCES kelompok(id),
  FOREIGN KEY (periode_id) REFERENCES periode(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS hasil_periode (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  nis               VARCHAR(32) NOT NULL,
  jenis             VARCHAR(16) NOT NULL,
  ref               VARCHAR(32) NOT NULL,
  tahun_ajaran      VARCHAR(32) NOT NULL,
  ziyadah           INT NOT NULL DEFAULT 0,
  target            INT NOT NULL DEFAULT 0,
  persen_capaian    DOUBLE NOT NULL DEFAULT 0,
  skor_kuantitas    DOUBLE,
  skor_kualitas     DOUBLE,
  skor_konsistensi  DOUBLE,
  skor_responsivitas DOUBLE,
  skor_afektif      DOUBLE,
  tanpa             VARCHAR(255) NOT NULL DEFAULT '',
  nilai_proses      DOUBLE,
  predikat          VARCHAR(8),
  status_capai      VARCHAR(32),
  nilai_uhq         DOUBLE,
  nilai_gabungan    DOUBLE,
  narasi_e          TEXT,
  narasi_f          TEXT,
  status_narasi     VARCHAR(16) NOT NULL DEFAULT 'draft',
  no_dokumen        VARCHAR(64),
  revisi            INT NOT NULL DEFAULT 0,
  jumlah_cetak      INT NOT NULL DEFAULT 0,
  aturan_beku       LONGTEXT,
  dihitung_at       VARCHAR(40) NOT NULL,
  updated_at        VARCHAR(40) NOT NULL,
  UNIQUE KEY uq_hasil (nis, jenis, ref),
  FOREIGN KEY (nis) REFERENCES santri(nis)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS raport_terbit (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  jenis           VARCHAR(16) NOT NULL,
  ref             VARCHAR(32) NOT NULL,
  tahun_ajaran    VARCHAR(32) NOT NULL,
  label_cakupan   VARCHAR(255),
  tanggal_terbit  VARCHAR(16) NOT NULL,
  disahkan_oleh   VARCHAR(255),
  disahkan_at     VARCHAR(40),
  created_at      VARCHAR(40) NOT NULL,
  UNIQUE KEY uq_terbit (jenis, ref)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS uhq (
  id              VARCHAR(32) PRIMARY KEY,
  periode_id      VARCHAR(32) NOT NULL,
  nama            VARCHAR(255) NOT NULL,
  tanggal_mulai   VARCHAR(16),
  tanggal_selesai VARCHAR(16),
  status          VARCHAR(16) NOT NULL DEFAULT 'persiapan',
  created_at      VARCHAR(40) NOT NULL,
  updated_at      VARCHAR(40) NOT NULL,
  FOREIGN KEY (periode_id) REFERENCES periode(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS uhq_kelompok (
  id            VARCHAR(32) PRIMARY KEY,
  uhq_id        VARCHAR(32) NOT NULL,
  penguji_id    VARCHAR(16),
  kode          VARCHAR(32) NOT NULL,
  target_awal   VARCHAR(16),
  target_akhir  VARCHAR(16),
  created_at    VARCHAR(40) NOT NULL,
  FOREIGN KEY (uhq_id) REFERENCES uhq(id) ON DELETE CASCADE,
  FOREIGN KEY (penguji_id) REFERENCES orang(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS uhq_peserta (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  uhq_kelompok_id   VARCHAR(32) NOT NULL,
  nis               VARCHAR(32) NOT NULL,
  target_awal       VARCHAR(16),
  target_akhir      VARCHAR(16),
  pra_uhq           VARCHAR(32),
  udzur             TINYINT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_peserta (uhq_kelompok_id, nis),
  FOREIGN KEY (uhq_kelompok_id) REFERENCES uhq_kelompok(id) ON DELETE CASCADE,
  FOREIGN KEY (nis) REFERENCES santri(nis)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS uhq_setoran (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  peserta_id    INT NOT NULL,
  tanggal       VARCHAR(10) NOT NULL,
  sesi          VARCHAR(4) NOT NULL,
  jenis         VARCHAR(16) NOT NULL,
  nilai         VARCHAR(4) NOT NULL,
  a             VARCHAR(4) NOT NULL DEFAULT 'A',
  b             VARCHAR(4) NOT NULL DEFAULT 'A',
  c             VARCHAR(4) NOT NULL DEFAULT 'A',
  rt            DOUBLE NOT NULL,
  halaman_dari  INT,
  halaman_sampai INT,
  urut          INT NOT NULL,
  catatan       TEXT,
  created_at    VARCHAR(40) NOT NULL,
  FOREIGN KEY (peserta_id) REFERENCES uhq_peserta(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS uhq_absen_sesi (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  uhq_kelompok_id VARCHAR(32) NOT NULL,
  tanggal         VARCHAR(10) NOT NULL,
  sesi            VARCHAR(4) NOT NULL,
  hadir           TINYINT NOT NULL DEFAULT 1,
  keterangan      TEXT,
  UNIQUE KEY uq_absen_hari (uhq_kelompok_id, tanggal, sesi),
  FOREIGN KEY (uhq_kelompok_id) REFERENCES uhq_kelompok(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS uhq_evaluasi (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  uhq_id      VARCHAR(32) NOT NULL,
  hari        INT NOT NULL,
  catatan     TEXT NOT NULL,
  oleh        VARCHAR(255),
  created_at  VARCHAR(40) NOT NULL,
  FOREIGN KEY (uhq_id) REFERENCES uhq(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS uhq_hasil (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  peserta_id    INT NOT NULL UNIQUE,
  nilai_uhq     DOUBLE,
  nilai_proses  DOUBLE,
  gabungan      DOUBLE,
  status        VARCHAR(32),
  keterangan    TEXT,
  updated_at    VARCHAR(40) NOT NULL,
  FOREIGN KEY (peserta_id) REFERENCES uhq_peserta(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Langganan Web Push per akun/perangkat dan kotak notifikasi dalam aplikasi.
CREATE TABLE IF NOT EXISTS push_langganan (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  orang_id    VARCHAR(16) NOT NULL,
  endpoint    VARCHAR(768) NOT NULL,
  p256dh      VARCHAR(255) NOT NULL,
  auth        VARCHAR(255) NOT NULL,
  user_agent  VARCHAR(255),
  created_at  VARCHAR(40) NOT NULL,
  updated_at  VARCHAR(40) NOT NULL,
  UNIQUE KEY uq_push_endpoint (endpoint),
  KEY idx_push_orang (orang_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notifikasi (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  orang_id    VARCHAR(16) NOT NULL,
  jenis       VARCHAR(32) NOT NULL DEFAULT 'umum',
  judul       VARCHAR(255) NOT NULL,
  pesan       TEXT NOT NULL,
  tautan      VARCHAR(255),
  dibaca_at   VARCHAR(40),
  created_at  VARCHAR(40) NOT NULL,
  KEY idx_notifikasi_orang (orang_id, dibaca_at, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS log_perubahan (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  tabel       VARCHAR(64) NOT NULL,
  ref_id      VARCHAR(64),
  aksi        VARCHAR(64) NOT NULL,
  detail      LONGTEXT,
  alasan      TEXT,
  oleh        VARCHAR(255),
  created_at  VARCHAR(40) NOT NULL,
  KEY idx_log_created (created_at),
  KEY idx_log_tabel (tabel),
  KEY idx_log_oleh (oleh)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`;
