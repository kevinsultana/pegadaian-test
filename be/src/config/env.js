require('dotenv').config();
const crypto = require('crypto');

const isProd = process.env.NODE_ENV === 'production';
const JWT_SECRET = process.env.JWT_SECRET;

// Jangan pernah fallback ke secret hardcoded: kalau lupa di-set di produksi,
// siapa pun bisa memalsukan token. Gagal cepat agar salah konfigurasi terlihat.
if (isProd && !JWT_SECRET) {
  throw new Error(
    'FATAL: JWT_SECRET wajib di-set pada environment production. ' +
      'Set variabel JWT_SECRET pada file .env / konfigurasi server sebelum menjalankan aplikasi.'
  );
}

module.exports = {
  PORT: process.env.PORT || 5000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  DATABASE_URL: process.env.DATABASE_URL,
  // ponytail: dev-only secret acak per proses; produksi selalu pakai JWT_SECRET dari env.
  JWT_SECRET: JWT_SECRET || crypto.randomBytes(32).toString('hex'),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '1d',
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:3000',
};
