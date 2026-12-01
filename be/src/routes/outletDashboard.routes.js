const express = require('express');
const {
  getOutletDashboard,
  simulateRfidScan,
} = require('../controllers/outletDashboard.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const {
  blockAuditorMutations,
  enforceLocationIsolation,
  requireHub,
} = require('../middlewares/rbac.middleware');

const router = express.Router();

router.use(authenticate, blockAuditorMutations, enforceLocationIsolation, requireHub);

router.get('/', getOutletDashboard);
router.post('/simulate-rfid-scan', simulateRfidScan);

module.exports = router;
