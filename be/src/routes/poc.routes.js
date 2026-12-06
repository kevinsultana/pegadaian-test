const express = require('express');
const { authenticate } = require('../middlewares/auth.middleware');
const { requireRoles } = require('../middlewares/rbac.middleware');
const pocController = require('../controllers/poc.controller');

const router = express.Router();

router.use(authenticate);

// Dashboard & Master Data
router.get('/dashboard', pocController.getDashboardSummary);
router.get('/locations', pocController.listLocations);
router.get('/products', pocController.listProducts);
router.get('/cabinets', pocController.listCabinets);
router.get('/boxes', pocController.listBoxes);
router.get('/seals', pocController.listAvailableSeals);
router.get('/rfid-tags', pocController.listAvailableRfidTags);

// UC-01 & UC-02: Admin Vault (User, Outlet, Master Lemari & Filter Dinamis)
router.get('/users', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), pocController.listUsers);
router.post('/users', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), pocController.createUser);
router.put('/users/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), pocController.updateUser);
router.post('/cabinets', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), pocController.createCabinet);
router.put('/cabinets/:id/filter', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), pocController.updateCabinetFilter);

// UC-03, UC-04, UC-08, UC-09, UC-10: ROLE_RCV (Petugas Penerimaan & Pengeluaran)
router.post('/vault/inbound-box', requireRoles(['ROLE_RCV', 'SUPER_ADMIN']), pocController.inboundNewBox);
router.post('/vault/topup-box', requireRoles(['ROLE_RCV', 'SUPER_ADMIN']), pocController.topupExistingBox);
router.post('/vault/outbound-all', requireRoles(['ROLE_RCV', 'SUPER_ADMIN']), pocController.outboundAllBox);
router.post('/vault/outbound-partial', requireRoles(['ROLE_RCV', 'SUPER_ADMIN']), pocController.outboundPartialBox);
router.post('/transition/encode-rfid', requireRoles(['ROLE_RCV', 'SUPER_ADMIN']), pocController.encodeRfidTransition);

// UC-05, UC-06, UC-11: ROLE_CST (Petugas Penyimpan / Custodian)
router.post('/vault/putaway-box', requireRoles(['ROLE_CST', 'SUPER_ADMIN']), pocController.putawayBox);
router.post('/vault/mutate-full', requireRoles(['ROLE_CST', 'SUPER_ADMIN']), pocController.mutateBoxFull);
router.post('/hub/bulk-putaway', requireRoles(['ROLE_CST', 'SUPER_ADMIN']), pocController.hubBulkPutaway);

// UC-07: Mutasi Sebagian (boleh dilakukan oleh ROLE_RCV atau ROLE_CST / SUPER_ADMIN saat simulasi dual-control)
router.post('/vault/mutate-partial', requireRoles(['ROLE_RCV', 'ROLE_CST', 'SUPER_ADMIN']), pocController.mutateBoxPartial);

// UC-12: Stock Opname & Audit Trail
router.get('/opname', requireRoles(['ROLE_CST', 'ROLE_ADM', 'SUPER_ADMIN']), pocController.listOpnames);
router.post('/opname', requireRoles(['ROLE_CST', 'ROLE_ADM', 'SUPER_ADMIN']), pocController.runOpname);
router.get('/audit', pocController.getAuditAndTraceability);

module.exports = router;
