/** Helper respons & validasi untuk rute Express. */

export function sukses(res, data = null, pesan = null) {
  return res.json({ ok: true, data, pesan });
}

export function gagal(res, status, pesan, detail = null) {
  return res.status(status).json({ ok: false, pesan, detail });
}

/** Bungkus handler async sehingga error dilempar ke middleware error. */
export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

/** Parsing body JSON sudah done oleh express.json. */
export function body(req) {
  return req.body && typeof req.body === 'object' ? req.body : {};
}

/** Validasi sederhana: kembalikan pesan galat pertama atau null. */
export function validasi(obj, aturan) {
  for (const [kunci, aturanField] of Object.entries(aturan)) {
    const nilai = obj?.[kunci];
    if (aturanField.wajib && (nilai === undefined || nilai === null || nilai === '')) {
      return `${aturanField.label || kunci} wajib diisi.`;
    }
    if (aturanField.pilihan && nilai !== undefined && nilai !== '' && !aturanField.pilihan.includes(nilai)) {
      return `${aturanField.label || kunci} harus salah satu dari: ${aturanField.pilihan.join(', ')}.`;
    }
    if (aturanField.tipe === 'integer' && nilai !== undefined && nilai !== '' && !Number.isInteger(Number(nilai))) {
      return `${aturanField.label || kunci} harus berupa bilangan bulat.`;
    }
  }
  return null;
}

export function parseJson(teks, fallback) {
  try {
    return typeof teks === 'string' ? JSON.parse(teks) : teks ?? fallback;
  } catch {
    return fallback;
  }
}
