const express = require('express');
const { authenticate } = require('../middlewares/auth.middleware');
const { requireRoles } = require('../middlewares/rbac.middleware');
const orderCtrl = require('../controllers/wmsOrder.controller');
const execCtrl = require('../controllers/wmsExecution.controller');
const reportCtrl = require('../controllers/wmsReport.controller');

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
router.get('/users', requireRoles(['ROLE_ADM', 'ROLE_SPV', 'SUPER_ADMIN']), orderCtrl.listUsers);
router.post('/users', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.createUser);
router.post('/customers', requireRoles(['ROLE_ADM', 'ROLE_SPV', 'SUPER_ADMIN']), orderCtrl.createCustomer);
router.post('/cabinets', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.createCabinet10Digit);
router.put('/cabinets/:id/filter', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.updateCabinetFilter);
router.get('/denominations', orderCtrl.listDenominations);
router.post('/denominations', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.createDenomination);
router.put('/denominations/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.updateDenomination);
router.delete('/denominations/:id', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), orderCtrl.deleteDenomination);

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

// Eksekusi Operasional Command-Driven (No WO, No Movement)
router.post('/exec/receive', requireRoles(['ROLE_RCV', 'SUPER_ADMIN']), execCtrl.execReceiveVault);
router.post('/exec/hold', requireRoles(['ROLE_RCV', 'ROLE_CST', 'SUPER_ADMIN']), execCtrl.execHoldCutoff);
router.post('/exec/resume', requireRoles(['ROLE_RCV', 'SUPER_ADMIN']), execCtrl.execResumeHold);
router.post('/exec/tag-qc', requireRoles(['ROLE_RCV', 'SUPER_ADMIN']), execCtrl.execTagQc);
router.post('/exec/quarantine', requireRoles(['ROLE_RCV', 'ROLE_CST', 'ROLE_ADM', 'SUPER_ADMIN']), execCtrl.execQuarantine);
router.post('/exec/staging', requireRoles(['ROLE_RCV', 'SUPER_ADMIN']), execCtrl.execStaging);

router.post('/exec/putaway', requireRoles(['ROLE_CST', 'SUPER_ADMIN']), execCtrl.execPutaway);
router.post('/exec/topup', requireRoles(['ROLE_RCV', 'ROLE_CST', 'SUPER_ADMIN']), execCtrl.execTopupBox);
router.post('/exec/move', requireRoles(['ROLE_CST', 'ROLE_RCV', 'SUPER_ADMIN']), execCtrl.execMoveBox);

router.post('/exec/transfer-hub', requireRoles(['ROLE_RCV', 'ROLE_CST', 'SUPER_ADMIN']), execCtrl.execTransferToHub);
router.post('/exec/hub-receive', requireRoles(['ROLE_CST', 'ROLE_RCV', 'SUPER_ADMIN']), execCtrl.execHubReceive);
router.post('/exec/hub-outbound', requireRoles(['ROLE_CST', 'ROLE_RCV', 'SUPER_ADMIN']), execCtrl.execHubOutbound);

router.post('/exec/vault-sale', requireRoles(['ROLE_RCV', 'ROLE_CST', 'SUPER_ADMIN']), execCtrl.execVaultSale);
router.post('/exec/customer-withdraw', requireRoles(['ROLE_RCV', 'ROLE_CST', 'SUPER_ADMIN']), execCtrl.execCustomerWithdraw);

router.get('/opname', execCtrl.listOpnames);
router.post('/exec/opname', requireRoles(['ROLE_CST', 'ROLE_ADM', 'SUPER_ADMIN']), execCtrl.execOpname);
router.post('/opname/:id/approve', requireRoles(['ROLE_ADM', 'SUPER_ADMIN']), execCtrl.approveOpname);

router.post('/sync/offline-queue', requireRoles(['ROLE_CST', 'ROLE_RCV', 'SUPER_ADMIN']), execCtrl.syncOfflineQueue);

module.exports = router;
