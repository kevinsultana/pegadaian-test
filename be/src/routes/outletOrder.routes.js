const express = require('express');
const { authenticate } = require('../middlewares/auth.middleware');
const {
  blockAuditorMutations,
  enforceLocationIsolation,
  requireHub,
  requireRoles,
} = require('../middlewares/rbac.middleware');
const {
  listOutletOrders,
  getOutletOrderDetail,
  createDraftOrder,
  submitToOutletSpv,
  approveByOutletSpv,
  rejectByOutletSpv,
  receiveOrder,
  updateDraftOrder,
  deleteDraftOrder,
  getOutletDrawers,
  pairItemRfid,
  inspectHubItemQc,
  putAwayHubItem,
} = require('../controllers/outletOrder.controller');

const router = express.Router();

router.use(authenticate, blockAuditorMutations, enforceLocationIsolation);

router.get('/drawers', getOutletDrawers);
router.get('/', listOutletOrders);
router.get('/:id', getOutletOrderDetail);
router.post('/', requireHub, createDraftOrder);
router.put('/:id', requireHub, updateDraftOrder);
router.delete('/:id', requireHub, deleteDraftOrder);
router.patch('/:id/submit-to-spv', requireHub, submitToOutletSpv);
router.patch('/:id/approve-outlet', requireRoles(['SUPERVISOR_HUB', 'KEPALA_HUB']), approveByOutletSpv);
router.patch('/:id/reject-outlet', requireRoles(['SUPERVISOR_HUB', 'KEPALA_HUB']), rejectByOutletSpv);
router.patch('/:id/receive', requireRoles(['PETUGAS_HUB', 'SUPERVISOR_HUB']), receiveOrder);
router.post('/:id/pair-item-rfid', requireRoles(['PENAKSIR_HUB', 'PETUGAS_HUB', 'SUPERVISOR_HUB']), pairItemRfid);
router.post('/qc/inspect', requireRoles(['PENAKSIR_HUB', 'SUPERVISOR_HUB']), inspectHubItemQc);
router.post('/put-away', requireRoles(['PETUGAS_HUB', 'SUPERVISOR_HUB']), putAwayHubItem);

module.exports = router;
