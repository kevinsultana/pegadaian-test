const express = require('express');
const {
  getHoInventory,
  registerInboundItem,
  getItemByQrCode,
  getItemPrintableLabel,
  getHoDashboardStats,
  updateItem,
  deleteItem,
} = require('../controllers/hoInventory.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const { requireRoles, requireHeadOffice } = require('../middlewares/rbac.middleware');

const router = express.Router();

router.use(authenticate, requireHeadOffice);

/**
 * @openapi
 * /ho/stats:
 *   get:
 *     summary: Ambil statistik KPI inventori vault HO
 *     tags: [Inventori Emas HO]
 *     responses:
 *       200:
 *         description: Ringkasan statistik
 */
router.get('/stats', getHoDashboardStats);
router.get('/inventory/summary', getHoDashboardStats);

/**
 * @openapi
 * /ho/inventory:
 *   get:
 *     summary: Ambil daftar seluruh keping emas di lemari HO
 *     tags: [Inventori Emas HO]
 *     responses:
 *       200:
 *         description: Daftar inventori keping emas
 */
router.get('/inventory', getHoInventory);

// Scan / cari keping emas via QR Code (?qr=...)
router.get('/inventory/scan', getItemByQrCode);

// Detail & label cetak stiker QR keping emas
router.get('/inventory/:itemId/label', getItemPrintableLabel);
router.get('/inventory/:itemId', getItemPrintableLabel);

/**
 * @openapi
 * /ho/inventory/inbound:
 *   post:
 *     summary: Inbound pendaftaran keping emas baru masuk ke laci lemari HO
 *     tags: [Inventori Emas HO]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/InboundGoldRequest'
 *     responses:
 *       201:
 *         description: Keping emas berhasil didaftarkan
 */
router.post(
  '/inventory/inbound',
  requireRoles(['PETUGAS_VAULT', 'SUPERVISOR_VAULT', 'KEPALA_VAULT', 'SUPER_ADMIN']),
  registerInboundItem
);

router.put(
  '/inventory/:id',
  requireRoles(['PETUGAS_VAULT', 'SUPERVISOR_VAULT', 'KEPALA_VAULT', 'SUPER_ADMIN']),
  updateItem
);
router.delete(
  '/inventory/:id',
  requireRoles(['SUPERVISOR_VAULT', 'KEPALA_VAULT', 'SUPER_ADMIN']),
  deleteItem
);

module.exports = router;
