const express = require('express');
const router = express.Router();
const { authenticate } = require('../middlewares/auth.middleware');
const {
  blockAuditorMutations,
  enforceLocationIsolation,
  requireHub,
  requireRoles,
} = require('../middlewares/rbac.middleware');
const {
  getOutboundOrders,
  getAvailableOutletItems,
  createCustomerInboundRch,
  createCustomerSale,
  handoverToCustomerIsh,
  createInternalMutation,
  reconcileEodDisplay,
  createReturnToVaultRtv,
} = require('../controllers/outletOutbound.controller');

// Semua route Hub wajib autentikasi, blokir mutasi auditor, & RLS lokasi
router.use(authenticate, blockAuditorMutations, enforceLocationIsolation, requireHub);

router.get('/', getOutboundOrders);
router.get('/available-items', getAvailableOutletItems);

// WO-RCH: Penerimaan dari Nasabah (Buyback, Gadai, Titipan) - CIH
router.post('/customer-inbound', requireRoles(['KASIR_HUB', 'PENAKSIR_HUB', 'SUPERVISOR_HUB']), createCustomerInboundRch);

// WO-ISH: Penyerahan ke Nasabah (Penjualan, Tebus Gadai, Ambil Titipan) - OBH
router.post('/customer-sale', requireRoles(['KASIR_HUB', 'SUPERVISOR_HUB']), createCustomerSale);
router.post('/customer-outbound', requireRoles(['KASIR_HUB', 'PETUGAS_HUB', 'SUPERVISOR_HUB']), handoverToCustomerIsh);

// WO-INT: Opening / EOD Display & Mutasi Internal Hub - IMH
router.post('/internal-mutation', requireRoles(['PETUGAS_HUB', 'SUPERVISOR_HUB']), createInternalMutation);
router.post('/eod-reconcile', requireRoles(['PETUGAS_HUB', 'SUPERVISOR_HUB', 'KEPALA_HUB']), reconcileEodDisplay);

// WO-RTV: Retur Hub ke Vault (hanya COMPANY, melepas RFID) - THV
router.post('/return-to-vault', requireRoles(['PETUGAS_HUB', 'SUPERVISOR_HUB', 'KEPALA_HUB']), createReturnToVaultRtv);

module.exports = router;
