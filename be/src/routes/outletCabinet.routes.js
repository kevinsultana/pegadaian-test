const express = require('express');
const {
  getOutletCabinets,
  getOutletCabinetDetail,
  createOutletCabinet,
  updateOutletDrawer,
  deleteOutletCabinet,
} = require('../controllers/outletCabinet.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const {
  blockAuditorMutations,
  enforceLocationIsolation,
  requireHub,
  requireRoles,
} = require('../middlewares/rbac.middleware');

const router = express.Router();

router.use(authenticate, blockAuditorMutations, enforceLocationIsolation, requireHub);

router.get('/', getOutletCabinets);
router.post('/', requireRoles(['SUPERVISOR_HUB', 'KEPALA_HUB']), createOutletCabinet);
router.get('/:code', getOutletCabinetDetail);
router.put('/drawers/:drawerId', requireRoles(['SUPERVISOR_HUB', 'KEPALA_HUB']), updateOutletDrawer);
router.delete('/:id', requireRoles(['KEPALA_HUB']), deleteOutletCabinet);

module.exports = router;
