const express = require('express');
const { authenticate } = require('../middlewares/auth.middleware');
const {
  blockAuditorMutations,
  enforceLocationIsolation,
  requireRoles,
} = require('../middlewares/rbac.middleware');
const ctrl = require('../controllers/stockOpname.controller');

const router = express.Router();

router.use(authenticate, blockAuditorMutations, enforceLocationIsolation);

router.get('/', ctrl.listPlans);
router.get('/:id', ctrl.getPlanById);
router.post('/', requireRoles(['INVENTORY_CONTROLLER', 'INTERNAL_AUDITOR', 'KEPALA_VAULT', 'KEPALA_HUB']), ctrl.createPlan);
router.post('/:id/approve', requireRoles(['KEPALA_VAULT', 'KEPALA_HUB']), ctrl.approvePlan);
router.post('/:id/freeze', requireRoles(['INVENTORY_CONTROLLER', 'KEPALA_VAULT', 'KEPALA_HUB']), ctrl.startFreezeAndSnapshot);
router.post('/:id/count', ctrl.recordCount);
router.get('/:id/variance', ctrl.analyzeVariance);
router.post('/:id/adjustment', requireRoles(['INVENTORY_CONTROLLER']), ctrl.createAdjustment);
router.post('/adjustments/:adjId/approve', requireRoles(['KEPALA_VAULT', 'KEPALA_HUB', 'FINANCE_OFFICER']), ctrl.approveAdjustment);
router.post('/:id/close', requireRoles(['INVENTORY_CONTROLLER', 'KEPALA_VAULT', 'KEPALA_HUB']), ctrl.closeOpnameAndGenerateBaso);

module.exports = router;
