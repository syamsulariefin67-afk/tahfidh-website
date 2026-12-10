// Helpers untuk Data Induk (Konsep Terkunci v1.0).

export const GELAR = ['Ustadzah', 'Ustadz', 'KH.', 'Ust.', 'KH', 'Ust', 'Hj.', 'H.', 'Drs.', 'Dr.', 'M.', 'Sdri.', 'Sdr.'];

/** Kata pertama nama setelah gelar dibuang → username unik. */
export function usernameDariNama(nama, yangDipakai = new Set()) {
  let s = String(nama || '').trim();
  for (const g of GELAR) {
    if (s.toLowerCase().startsWith(g.toLowerCase())) {
      s = s.slice(g.length).trim();
      break;
    }
  }
  let dasar = s.split(/\s+/)[0]?.toLowerCase().replace(/[^a-z0-9]/g, '') || '';
  if (!dasar) dasar = 'pengguna';
  let username = dasar;
  let i = 1;
  while (yangDipakai.has(username)) username = `${dasar}${++i}`;
  return username;
}

/** Parsing kelas longgar: teks bebas diterima, tingkat/jurusan/rombel hanya deteksi otomatis. */
export function parseKelas(teks) {
  const asli = String(teks ?? '').trim();
  if (!asli) return { ok: false, error: 'Kelas wajib diisi.' };
  const upper = asli.toUpperCase();
  if (upper.startsWith('TAKMILI')) {
    const sisa = asli.slice(7).trim();
    return { ok: true, tingkat: 'Takmili', jurusan: '', rombel: sisa };
  }
  // Angka 1–6, diikuti opsional jurusan (huruf), opsional rombel (huruf tunggal)
  const m = asli.match(/^([1-6])\s*([A-Za-z]+)?\s*([A-Za-z])?$/);
  if (m) {
    const [, angka, menengah, akhir] = m;
    if (menengah && akhir) return { ok: true, tingkat: angka, jurusan: menengah.toUpperCase(), rombel: akhir.toUpperCase() };
    if (menengah && menengah.length === 1) return { ok: true, tingkat: angka, jurusan: '', rombel: menengah.toUpperCase() };
    if (menengah) return { ok: true, tingkat: angka, jurusan: menengah.toUpperCase(), rombel: '' };
    return { ok: true, tingkat: angka, jurusan: '', rombel: '' };
  }
  // Format bebas tetap diterima; kolom kelas asli disimpan utuh.
  return { ok: true, tingkat: asli.split(/\s+/)[0].slice(0, 16), jurusan: '', rombel: '' };
}

/** Parser CSV sederhana dengan pemisah titik koma, menghormati kutipan ganda. */
export function parseCsv(teks, pemisah = ';') {
  const baris = [];
  let field = '';
  let barisSekarang = [];
  let dalamKutip = false;
  const s = String(teks || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (dalamKutip) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') dalamKutip = false;
      else field += c;
    } else if (c === '"') dalamKutip = true;
    else if (c === pemisah) { barisSekarang.push(field.trim()); field = ''; }
    else if (c === '\n') { barisSekarang.push(field.trim()); baris.push(barisSekarang); barisSekarang = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || barisSekarang.length) { barisSekarang.push(field.trim()); baris.push(barisSekarang); }
  return baris.filter((b) => b.some((x) => x !== ''));
}

export function keCsv(baris, pemisah = ';') {
  return baris
    .map((b) => b.map((v) => {
      const s = String(v ?? '');
      return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(pemisah))
    .join('\r\n');
}

export const PILIHAN_PROGRAM = ['Biasa', 'Takhassus', 'MAK'];
export const PILIHAN_KATEGORI = ['Reguler', 'Akselerasi', 'Intensif'];
export const PILIHAN_STATUS_SANTRI = ['Aktif', 'Nonaktif', 'Lulus', 'Keluar'];

/** Kelompok program/jenis Khotimin menerima santri dari program apa pun. */
export function kelompokKhotimin(kelompok) {
  const program = String(kelompok?.program || '').trim().toLowerCase();
  const jenis = String(kelompok?.jenis || '').trim().toLowerCase();
  const ejaan = ['khotimin', 'khatimin', 'khodimin', 'khadimin'];
  return ejaan.includes(program) || ejaan.includes(jenis);
}

/** Program santri wajib sama dengan program kelompok, kecuali kelompok Khotimin. */
export function programKelompokCocok(programSantri, kelompok) {
  if (!kelompok) return true;
  if (kelompokKhotimin(kelompok)) return true;
  return String(programSantri || '').trim().toLowerCase() === String(kelompok.program || '').trim().toLowerCase();
}

export function pesanProgramKelompok(programSantri, kelompok) {
  const nama = kelompok?.nama || kelompok?.kode || 'tujuan';
  return `Program santri (${programSantri || '—'}) harus sama dengan program kelompok ${nama} (${kelompok?.program || '—'}). Hanya kelompok Khotimin yang boleh menerima semua program.`;
}

/** Aturan peran dari dokumen terkunci. */
export function validasiPeran(peranLama, peranBaru) {
  const set = new Set(peranBaru);
  if (set.has('super_admin') && set.size > 1) return 'Super Admin tidak boleh digabung dengan peran lain.';
  if (set.has('muhaffidh') && (set.has('mursyid') || set.has('mudir_aam') || set.has('mudir_ketahfidhan')))
    return 'Muhaffidh tidak boleh merangkap Mursyid atau Mudir.';
  if (set.has('mudir_aam') && set.has('mudir_ketahfidhan')) return 'Mudir Aam dan Mudir Ketahfidhan harus orang berbeda.';
  return null;
}

export function butuhSatu(peran, orangId, semuaOrangPeran) {
  if (!peran.includes('admin') && !peran.includes('super_admin') && !peran.includes('mudir_aam') && !peran.includes('mudir_ketahfidhan')) return null;
  const cek = ['admin', 'super_admin', 'mudir_aam', 'mudir_ketahfidhan'];
  for (const p of cek) {
    if (peran.includes(p)) {
      const lain = semuaOrangPeran.filter((o) => o.id !== orangId && o.peran.includes(p));
      if (lain.length) return `Hanya boleh satu ${p} (saat ini: ${lain.map((o) => o.nama).join(', ')}).`;
    }
  }
  return null;
}
