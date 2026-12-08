const express = require('express');
const { getLoginOptions, login, getMe } = require('../controllers/auth.controller');
const { authenticate } = require('../middlewares/auth.middleware');

const router = express.Router();

/**
 * @openapi
 * /auth/login-options:
 *   get:
 *     summary: Ambil daftar outlet dan perangkat scanner aktif untuk form login
 *     tags: [Autentikasi]
 *     security: []
 *     responses:
 *       200:
 *         description: Daftar outlet dan scanner aktif
 */
router.get('/login-options', getLoginOptions);

/**
 * @openapi
 * /auth/login:
 *   post:
 *     summary: Autentikasi Pengguna & Dapatkan Token JWT
 *     tags: [Autentikasi]
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/LoginRequest'
 *     responses:
 *       200:
 *         description: Login berhasil, mengembalikan token JWT dan profil pengguna
 *       401:
 *         description: Username atau password salah
 */
router.post('/login', login);

/**
 * @openapi
 * /auth/me:
 *   get:
 *     summary: Ambil profil data pengguna aktif
 *     tags: [Autentikasi]
 *     responses:
 *       200:
 *         description: Informasi profil dan wewenang pengguna
 *       401:
 *         description: Belum terautentikasi
 */
router.get('/me', authenticate, getMe);

module.exports = router;
