const express = require('express');
const { authenticate } = require('../middlewares/auth.middleware');
const { requireRoles } = require('../middlewares/rbac.middleware');
const orderCtrl = require('../controllers/wmsOrder.controller');
const execCtrl = require('../controllers/wmsExecution.controller');
const reportCtrl = require('../controllers/wmsReport.controller');
const importCtrl = require('../controllers/wmsImport.controller');

const router = express.Router();

router.use(authenticate);

// Master & Monitoring (Read-Only boleh untuk semua role termasuk ROLE_AUD)
router.get('/master', orderCtrl.listMasterBundle);
router.get('/dashboard', reportCtrl.getDashboard);
router.get('/grid-2d', reportCtrl.getGridOccupancy2D);
router.get('/stock-card', reportCtrl.getStockCard);
router.get('/delivery-notes', reportCtrl.listDeliveryNotes);
router.get('/audit', reportCtrl.getAuditAndTraceability);

// Pengaturan & Master Data (ROLE_ADM & SUPER_ADMIN)
const accessCtrl = require('../controllers/wmsAccess.controller');
const { requireScannerTech } = require('../middlewares/rbac.middleware');

router.get('/users', requireRoles(['ROLE_ADM', 'ROLE_SPV', 'ROLE_AUD', 'SUPER_ADMIN']), accessCtrl.listUsers);
router.post('/users', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), accessCtrl.createUser);
router.put('/users/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), accessCtrl.updateUser);
router.delete('/users/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), accessCtrl.deleteUser);

router.get('/roles', requireRoles(['ROLE_ADM', 'ROLE_SPV', 'ROLE_AUD', 'SUPER_ADMIN']), accessCtrl.listRoles);
router.put('/roles/:code', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), accessCtrl.updateRole);

router.get('/scanners', requireRoles(['ROLE_ADM', 'ROLE_SPV', 'ROLE_AUD', 'SUPER_ADMIN']), accessCtrl.listScanners);
router.post('/scanners', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), accessCtrl.createScanner);
router.put('/scanners/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), accessCtrl.updateScanner);
router.delete('/scanners/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), accessCtrl.deleteScanner);
router.post('/customers', requireRoles(['ROLE_ADM', 'ROLE_SPV', 'SUPER_ADMIN']), orderCtrl.createCustomer);
router.post('/cabinets', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.createCabinet10Digit);
router.put('/cabinets/:id/filter', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.updateCabinetFilter);
router.delete('/cabinets/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.deleteCabinet);
router.get('/master-cabinets', orderCtrl.listMasterCabinets);
router.post('/master-cabinets', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.createMasterCabinet);
router.put('/master-cabinets/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.updateMasterCabinet);
router.delete('/master-cabinets/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.deleteMasterCabinet);
router.get('/denominations', orderCtrl.listDenominations);
router.post('/denominations', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.createDenomination);
router.put('/denominations/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.updateDenomination);
router.delete('/denominations/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.deleteDenomination);
router.get('/zone-types', orderCtrl.listZoneTypes);
router.post('/zone-types', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.createZoneType);
router.put('/zone-types/:code', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.updateZoneType);
router.delete('/zone-types/:code', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.deleteZoneType);
router.get('/products', orderCtrl.listProducts);
router.post('/products', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.createProduct);
router.put('/products/:code', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.updateProduct);
router.delete('/products/:code', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.deleteProduct);
router.get('/locations', orderCtrl.listLocations);
router.post('/locations', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.createLocation);
router.put('/locations/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.updateLocation);
router.delete('/locations/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.deleteLocation);
router.get('/suppliers', orderCtrl.listSuppliers);
router.post('/suppliers', requireRoles(['ROLE_ADM', 'ROLE_SPV', 'SUPER_ADMIN']), orderCtrl.createSupplier);
router.put('/suppliers/:id', requireRoles(['ROLE_ADM', 'ROLE_SPV', 'SUPER_ADMIN']), orderCtrl.updateSupplier);
router.delete('/suppliers/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.deleteSupplier);
router.post('/boxes/generate', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.generateBoxes);
router.delete('/boxes/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.deleteBox);
router.post('/seals/generate', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.generateSeals);
router.delete('/seals/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.deleteSeal);
router.post('/rfid-tags/generate', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.generateRfidTags);
router.delete('/rfid-tags/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.deleteRfidTag);

// Order Hulu (PO-GLD, DEP-CST/WDR-CST, SO-VLT) & WO Center
router.get('/procurement', orderCtrl.listProcurementOrders);
router.post('/procurement', requireRoles(['ROLE_SPV', 'ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.createProcurementOrder);
router.post('/procurement/:id/approve', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.approveProcurementOrder);

router.get('/customer-orders', orderCtrl.listCustomerOrders);
router.post('/customer-orders', requireRoles(['ROLE_SPV', 'ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.createCustomerOrder);

router.get('/vault-sales', orderCtrl.listVaultSaleOrders);
router.get('/vault-sales/available-stock', orderCtrl.getAvailableCompanyStock);
router.post('/vault-sales', requireRoles(['ROLE_SPV', 'ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.createVaultSaleOrder);
router.post('/vault-sales/:id/pay', requireRoles(['ROLE_SPV', 'ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.confirmVaultSalePayment);

router.get('/work-orders', orderCtrl.listWorkOrders);
router.post('/work-orders', requireRoles(['ROLE_SPV', 'ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.createRootWorkOrder);
router.post('/work-orders/:id/cancel', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.cancelWorkOrder);

// Eksekusi Operasional Command-Driven (No WO, No Movement + Dual Control + Tech Lock)
router.post('/exec/receive', requireRoles(['ROLE_RCV', 'SUPER_ADMIN']), requireScannerTech(['QR_OFFLINE', 'RFID_PRINTER_ENCODER']), execCtrl.execReceiveVault);
router.post('/exec/hold', requireRoles(['ROLE_RCV', 'ROLE_CST', 'SUPER_ADMIN']), requireScannerTech(['QR_OFFLINE']), execCtrl.execHoldCutoff);
router.post('/exec/resume', requireRoles(['ROLE_RCV', 'SUPER_ADMIN']), requireScannerTech(['QR_OFFLINE']), execCtrl.execResumeHold);
router.post('/exec/tag-qc', requireRoles(['ROLE_RCV', 'SUPER_ADMIN']), requireScannerTech(['QR_OFFLINE']), execCtrl.execTagQc);
router.post('/exec/quarantine', requireRoles(['ROLE_RCV', 'ROLE_CST', 'SUPER_ADMIN']), requireScannerTech(['QR_OFFLINE']), execCtrl.execQuarantine);
router.post('/delivery-notes/:id/complete', requireRoles(['ROLE_RCV', 'ROLE_CST', 'SUPER_ADMIN']), execCtrl.completeDeliveryNote);
router.post('/exec/staging', requireRoles(['ROLE_RCV', 'SUPER_ADMIN']), requireScannerTech(['QR_OFFLINE']), execCtrl.execStaging);

router.post('/exec/putaway', requireRoles(['ROLE_CST', 'SUPER_ADMIN']), requireScannerTech(['QR_OFFLINE', 'RFID_HANDHELD', 'RFID_GATE', 'RFID_PRINTER_ENCODER']), execCtrl.execPutaway);
router.post('/exec/topup', requireRoles(['ROLE_RCV', 'ROLE_CST', 'SUPER_ADMIN']), requireScannerTech(['QR_OFFLINE']), execCtrl.execTopupBox);
router.post('/exec/move', requireRoles(['ROLE_CST', 'ROLE_RCV', 'SUPER_ADMIN']), requireScannerTech(['QR_OFFLINE']), execCtrl.execMoveBox);

router.post('/exec/transfer-hub/tag', requireRoles(['ROLE_RCV', 'ROLE_CST', 'SUPER_ADMIN']), requireScannerTech(['RFID_PRINTER_ENCODER', 'QR_OFFLINE', 'WEB_BROWSER']), execCtrl.execTagTransferToHub);
router.post('/exec/transfer-hub', requireRoles(['ROLE_RCV', 'ROLE_CST', 'SUPER_ADMIN']), requireScannerTech(['RFID_PRINTER_ENCODER', 'QR_OFFLINE', 'WEB_BROWSER']), execCtrl.execTransferToHub);
router.post('/exec/hub-receive', requireRoles(['ROLE_CST', 'ROLE_RCV', 'SUPER_ADMIN']), requireScannerTech(['RFID_HANDHELD', 'RFID_GATE', 'RFID_PRINTER_ENCODER']), execCtrl.execHubReceive);
router.post('/exec/hub-outbound', requireRoles(['ROLE_CST', 'ROLE_RCV', 'SUPER_ADMIN']), requireScannerTech(['RFID_HANDHELD', 'RFID_GATE', 'RFID_PRINTER_ENCODER']), execCtrl.execHubOutbound);

router.post('/exec/vault-sale', requireRoles(['ROLE_RCV', 'ROLE_CST', 'SUPER_ADMIN']), requireScannerTech(['QR_OFFLINE']), execCtrl.execVaultSale);
router.post('/exec/customer-withdraw', requireRoles(['ROLE_RCV', 'ROLE_CST', 'SUPER_ADMIN']), requireScannerTech(['QR_OFFLINE']), execCtrl.execCustomerWithdraw);

router.get('/opname', execCtrl.listOpnames);
router.post('/exec/opname', requireRoles(['ROLE_CST', 'SUPER_ADMIN']), requireScannerTech(['QR_OFFLINE', 'RFID_HANDHELD', 'RFID_GATE']), execCtrl.execOpname);
router.post('/opname/:id/approve', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), execCtrl.approveOpname);

router.post('/sync/offline-queue', requireRoles(['ROLE_CST', 'ROLE_RCV', 'SUPER_ADMIN']), requireScannerTech(['QR_OFFLINE', 'RFID_HANDHELD', 'RFID_GATE', 'RFID_PRINTER_ENCODER']), execCtrl.syncOfflineQueue);

// Migrasi / Import Data Awal (ROLE_ADM & SUPER_ADMIN)
router.post('/import/cabinets/preview', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), importCtrl.previewCabinetImport);
router.post('/import/cabinets/commit', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), importCtrl.commitCabinetImport);
router.post('/import/gold/preview', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), importCtrl.previewGoldImport);
router.post('/import/gold/commit', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), importCtrl.commitGoldImport);

module.exports = router;
