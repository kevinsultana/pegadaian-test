const express = require('express');
const { authenticate } = require('../middlewares/auth.middleware');
const { enforceLocationIsolation } = require('../middlewares/rbac.middleware');
const ctrl = require('../controllers/report.controller');

const router = express.Router();

router.use(authenticate, enforceLocationIsolation);

router.get('/work-orders', ctrl.getWorkOrderRegister);
router.get('/emergency-wo', ctrl.getEmergencyWoReport);
router.get('/quarantine-defect', ctrl.getQuarantineDefectReport);
router.get('/cabinet-load', ctrl.getCabinetLoadReport);
router.get('/stock-ownership', ctrl.getStockPositionByOwnership);
router.get('/hub-eod', ctrl.getHubEodReconciliation);
router.get('/gl-valuation', ctrl.getGlValuationReport);
router.get('/export', ctrl.exportReport);

module.exports = router;
