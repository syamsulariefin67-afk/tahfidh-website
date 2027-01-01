// Klien Buku Induk untuk sinkronisasi Data Master Santri (hanya baca / GET).
// API key hanya dibaca dari environment server, tidak pernah ditulis di kode.

const URL_BAWAAN = 'https://datainduk.tahfidzalamien.id/api.php';
const BATAS_HALAMAN = 200;
const BATAS_WAKTU_MS = 20000;
// Untuk saat ini Data Master hanya mengambil santri putra (pondok PA).
export const PONDOK_SANTRI_DIAMBIL = 'PA';

export function konfigurasiDataInduk() {
  return {
    url: String(process.env.DATA_INDUK_API_URL || URL_BAWAAN).trim(),
    kunci: String(process.env.DATA_INDUK_API_KEY || '').trim(),
  };
}

function alamatHalaman(url, halaman) {
  const alamat = new URL(url);
  alamat.searchParams.set('sumber', 'santri');
  alamat.searchParams.set('pondok', PONDOK_SANTRI_DIAMBIL);
  alamat.searchParams.set('halaman', String(halaman));
  return alamat.toString();
}

async function ambilHalaman(url, kunci, halaman, percobaan = 2) {
  let galatTerakhir = null;
  for (let ke = 1; ke <= percobaan; ke += 1) {
    const pengendali = new AbortController();
    const timer = setTimeout(() => pengendali.abort(), BATAS_WAKTU_MS);
    try {
      const respons = await fetch(alamatHalaman(url, halaman), {
        method: 'GET',
        headers: { 'X-Api-Key': kunci, Accept: 'application/json' },
        signal: pengendali.signal,
      });
      let isi;
      try {
        isi = await respons.json();
      } catch {
        throw new Error(`Respons Buku Induk tidak valid (HTTP ${respons.status}).`);
      }
      if (!respons.ok || isi?.ok !== true) {
        const pesan = String(isi?.galat || `HTTP ${respons.status}`).slice(0, 200);
        throw new Error(`Buku Induk menolak permintaan: ${pesan}.`);
      }
      return isi;
    } catch (error) {
      galatTerakhir = error?.name === 'AbortError'
        ? new Error('Koneksi ke Buku Induk melewati batas waktu.')
        : error;
      // Kesalahan autentikasi/izin tidak perlu diulang.
      if (/menolak permintaan: (Kunci|API|izin|Akses)/i.test(String(galatTerakhir?.message || ''))) break;
    } finally {
      clearTimeout(timer);
    }
  }
  throw galatTerakhir || new Error('Gagal menghubungi Buku Induk.');
}

/** Ambil seluruh halaman santri putra (pondok PA) dari Buku Induk. Gagal total bila ada halaman rusak/kosong. */
export async function ambilSemuaSantriApi(url, kunci) {
  if (!kunci) throw new Error('API key Buku Induk belum dikonfigurasi di environment server.');
  let halamanPertama;
  try {
    halamanPertama = await ambilHalaman(url, kunci, 1);
  } catch (error) {
    throw new Error(error?.message || 'Gagal menghubungi Buku Induk.');
  }
  if (halamanPertama?.sumber !== 'santri' || !Array.isArray(halamanPertama.data)) {
    throw new Error('Format respons Buku Induk tidak dikenali. Sinkronisasi dibatalkan.');
  }
  const total = Number(halamanPertama.total);
  const halamanAkhir = Number(halamanPertama.halaman_akhir);
  if (!Number.isFinite(total) || total <= 0) {
    throw new Error('Buku Induk tidak mengembalikan data santri. Sinkronisasi dibatalkan agar tidak mengarsipkan data.');
  }
  if (!Number.isInteger(halamanAkhir) || halamanAkhir < 1 || halamanAkhir > BATAS_HALAMAN) {
    throw new Error('Jumlah halaman Buku Induk tidak wajar. Sinkronisasi dibatalkan.');
  }

  const kumpulan = [...halamanPertama.data];
  for (let halaman = 2; halaman <= halamanAkhir; halaman += 1) {
    const isi = await ambilHalaman(url, kunci, halaman);
    if (isi?.sumber !== 'santri' || !Array.isArray(isi.data)) {
      throw new Error(`Format respons Buku Induk halaman ${halaman} tidak dikenali. Sinkronisasi dibatalkan.`);
    }
    if (Number(isi.total) !== total || Number(isi.halaman_akhir) !== halamanAkhir) {
      throw new Error('Data Buku Induk berubah saat sinkronisasi berlangsung. Coba lagi.');
    }
    if (!isi.data.length) {
      throw new Error(`Halaman ${halaman} dari Buku Induk kosong. Sinkronisasi dibatalkan.`);
    }
    kumpulan.push(...isi.data);
  }

  if (kumpulan.length !== total) {
    throw new Error(`Data Buku Induk tidak lengkap (${kumpulan.length} dari ${total}). Sinkronisasi dibatalkan.`);
  }

  const peta = new Map();
  for (const baris of kumpulan) {
    const santri = petakanSantriApi(baris);
    if (peta.has(santri.nis)) {
      throw new Error(`NIS ganda dari Buku Induk (${santri.nis}). Sinkronisasi dibatalkan.`);
    }
    peta.set(santri.nis, santri);
  }
  if (!peta.size) {
    throw new Error('Buku Induk tidak mengembalikan data santri. Sinkronisasi dibatalkan agar tidak mengarsipkan data.');
  }
  return [...peta.values()];
}

function statusDariApi(nilai) {
  const s = String(nilai ?? '').trim().toLowerCase();
  if (['nonaktif', 'tidak aktif', 'tidakaktif'].includes(s)) return 'Nonaktif';
  if (s === 'lulus') return 'Lulus';
  if (['keluar', 'pindah'].includes(s)) return 'Keluar';
  return 'Aktif';
}

function alamatKkDariApi(baris) {
  // API belum selalu mengirim alamat KK; dukung beberapa bentuk field bila tersedia.
  const kandidat = [
    baris?.keluarga?.kabupaten_kota,
    baris?.keluarga?.kab_kota,
    baris?.alamat_kk?.kabupaten_kota,
    baris?.alamat_kk?.kab_kota,
    baris?.alamat_kabupaten_kota,
    baris?.kabupaten_kota,
    baris?.kab_kota,
  ];
  for (const nilai of kandidat) {
    const teks = String(nilai ?? '').trim().slice(0, 255);
    if (teks) return teks;
  }
  return '';
}

/**
 * Petakan field Buku Induk ke Data Master Santri:
 * NIS = nis, Nama = nama, Kelas = rombel.nama.
 * Asal tidak lagi memakai rayon; diisi dari kabupaten/kota alamat KK
 * (tabel data_induk_asal hasil ekspor Buku Induk, atau field API bila tersedia).
 * Cakupan sinkronisasi saat ini: santri putra (pondok PA) saja.
 */
export function petakanSantriApi(baris) {
  const nis = String(baris?.nis ?? '').trim().slice(0, 32);
  const nama = String(baris?.nama ?? '').trim().slice(0, 255);
  const kelas = String(baris?.rombel?.nama ?? '').trim().slice(0, 64);
  const asalApi = alamatKkDariApi(baris);
  if (!nis || !nama || !kelas) {
    throw new Error(`Data santri dari Buku Induk tidak lengkap (NIS ${nis || 'kosong'}). Sinkronisasi dibatalkan.`);
  }
  return { nis, nama, kelas, asal_api: asalApi || null, status: statusDariApi(baris?.status) };
}
