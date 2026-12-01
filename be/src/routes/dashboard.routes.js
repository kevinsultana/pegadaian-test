const express = require('express');
const { authenticate } = require('../middlewares/auth.middleware');
const { enforceLocationIsolation } = require('../middlewares/rbac.middleware');
const ctrl = require('../controllers/dashboard.controller');

const router = express.Router();

router.use(authenticate, enforceLocationIsolation);

router.get('/work-orders', ctrl.getWorkOrderMonitoring);
router.get('/digital-twin', ctrl.getVaultDigitalTwin);
router.get('/management', ctrl.getManagementOverview);

module.exports = router;
