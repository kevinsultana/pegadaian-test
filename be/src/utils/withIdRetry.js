/**
 * Retry helper untuk pembuatan record ber-ID berurutan (PO-xxx, INB-xxx, MUT-xxx).
 * Race condition: dua request konkuren bisa menghitung nomor sama -> unique constraint error.
 * Helper ini men-generate ID lalu mengeksekusi `action`; jika kena konflik unique
 * (P2002) pada primary key, generate ID baru & coba lagi sampai MAX_ATTEMPTS.
 */
const MAX_ATTEMPTS = 5;

const isUniqueConflict = (err) =>
  err?.code === 'P2002' &&
  (err?.meta?.target?.includes('id') || err?.meta?.target === undefined || err?.meta?.target === 'PRIMARY');

async function withIdRetry(generateId, action) {
  let lastErr;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const id = await generateId();
    try {
      return await action(id);
    } catch (err) {
      if (isUniqueConflict(err)) {
        lastErr = err;
        continue; // ID bentrok -> generate ulang
      }
      throw err;
    }
  }
  throw lastErr || new Error('Gagal membuat ID unik setelah beberapa percobaan');
}

module.exports = { withIdRetry };
