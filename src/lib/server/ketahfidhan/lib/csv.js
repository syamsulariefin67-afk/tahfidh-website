// Pembaca CSV toleran: mendeteksi pemisah (; , tab), judul kolom berbeda-beda,
// dan menormalkan nilai — mengikuti konsep asatidz-input.html.

export const HEAD_ALIAS = {
  jenis: ['jenis', 'tipe', 'jeniskelompok'],
  kelas: ['kelas', 'tingkat', 'tingkatkelas'],
  program: ['program', 'programstudi', 'programbelajar'],
  muhaffidh: ['muhaffidh', 'muhafidh', 'muhaffizh', 'muhafizh', 'muhaffid', 'pembimbing', 'ustadzmuhaffidh'],
  mursyid: ['mursyid', 'mursid', 'musyrif', 'pembinamursyid'],
  wilayah: ['wilayah', 'wilayahgedung', 'gedung', 'tempat', 'lokasi', 'asrama'],
  nis: ['nis', 'nomorinduk', 'nomorinduksantri', 'nomorsantri', 'noinduk'],
  nama: ['nama', 'namasantri', 'namalengkap'],
  status: ['status', 'statussantri', 'keadaan', 'statuskeanggotaan'],
  kategori: ['kategori', 'kategorisantri', 'jalur', 'jalursantri'],
  asal: ['asal', 'asalsantri', 'daerah', 'kota', 'kabupaten'],
  kelompok: ['kelompok', 'namakelompok', 'nomorkelompok', 'kodekelompok', 'grup', 'group'],
  id: ['id', 'idpengabdi', 'idorang', 'nia', 'niasiswa'],
  peran: ['peran', 'role', 'roles'],
  email: ['email', 'surel'],
  telepon: ['telepon', 'telp', 'nohp', 'hp', 'handphone'],
};

export const LABEL_KOLOM = {
  jenis: 'Jenis', kelas: 'Kelas', program: 'Program', muhaffidh: 'Muhaffidh',
  mursyid: 'Mursyid', wilayah: 'Wilayah', nis: 'NIS', nama: 'Nama',
  status: 'Status', kategori: 'Kategori', asal: 'Asal', id: 'NIA',
  peran: 'Peran', email: 'Email', telepon: 'Telepon', kelompok: 'Kelompok',
};

export function normCell(v) {
  return String(v ?? '').replace(/^\uFEFF/, '').trim();
}

function normHead(s) {
  return normCell(s).toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Kembalikan { recs, head, ix, delim, error }. */
export function bacaTabel(teks) {
  const s = String(teks ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!s.trim()) return { error: 'Berkas kosong.' };
  const barisPertama = s.split('\n').filter((l) => l.trim())[0] || '';
  let delim = ';', terbaik = 0;
  for (const d of [';', ',', '\t']) {
    const n = barisPertama.split(d).length - 1;
    if (n > terbaik) { terbaik = n; delim = d; }
  }
  const recs = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); recs.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(cell); recs.push(row);
  const bersih = recs.filter((r) => r.some((x) => String(x).trim()));
  if (!bersih.length) return { error: 'Berkas kosong.' };
  const headRaw = bersih.shift().map(normCell);
  const head = headRaw.map(normHead);
  const ix = {};
  for (const k of Object.keys(HEAD_ALIAS)) {
    ix[k] = -1;
    for (let j = 0; j < head.length; j++) {
      if (HEAD_ALIAS[k].includes(head[j])) { ix[k] = j; break; }
    }
  }
  return { recs: bersih, head: headRaw, ix, delim };
}

export function kolomHilang(t, perlu) {
  const hilang = perlu.filter((k) => t.ix[k] < 0);
  if (!hilang.length) return null;
  const namaPemisah = t.delim === '\t' ? 'tab' : t.delim === ',' ? 'koma (,)' : 'titik koma (;)';
  return `Kolom ${hilang.map((k) => LABEL_KOLOM[k]).join(' dan ')} tidak ditemukan. ` +
    `Judul terbaca: ${t.head.join(', ') || '(tidak ada)'}. Pemisah terbaca: ${namaPemisah}.`;
}

/** Nama kolom standar → array objek. */
export function barisKeObjek(t) {
  return t.recs.map((c, i) => {
    const o = { no: i + 2 };
    for (const k of Object.keys(HEAD_ALIAS)) o[k] = t.ix[k] >= 0 ? normCell(c[t.ix[k]]) : '';
    return o;
  });
}

/** Nama peran dari teks CSV (boleh dipisah koma / pipe / titik koma), diterima juga kode. */
export const PERAN_ALIAS = {
  muhaffidh: 'muhaffidh', muhafidh: 'muhaffidh', muhaffizh: 'muhaffidh', muhafizh: 'muhaffidh',
  mursyid: 'mursyid', mursid: 'mursyid', musyrif: 'mursyid',
  mudiraam: 'mudir_aam', mudirka: 'mudir_aam', 'mudir aam': 'mudir_aam',
  mudirketahfidhan: 'mudir_ketahfidhan', 'mudir ketahfidhan': 'mudir_ketahfidhan',
  admin: 'admin', sekretaris: 'sekretaris', operator: 'operator',
  superadmin: 'super_admin', 'super admin': 'super_admin',
};

export function parsePeran(teks) {
  const hasil = [];
  const bagian = String(teks || '').split(/[,|;]/).map((x) => x.trim()).filter(Boolean);
  for (const b of bagian) {
    const kunci = b.toLowerCase().replace(/\s+/g, ' ').replace(/[._-]/g, ' ').trim();
    const kode = PERAN_ALIAS[kunci.replace(/\s/g, '')] || PERAN_ALIAS[kunci] ||
      (Object.keys(PERAN_ALIAS).includes(b.toLowerCase()) ? PERAN_ALIAS[b.toLowerCase()] : null);
    if (kode && !hasil.includes(kode)) hasil.push(kode);
    else if (!kode) hasil.push({ tidakDikenal: b });
  }
  return hasil;
}

export function keCsv(baris, pemisah = ';') {
  return baris.map((b) => b.map((v) => {
    const s = String(v ?? '');
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(pemisah)).join('\r\n');
}
