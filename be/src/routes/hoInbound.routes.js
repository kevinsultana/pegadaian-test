const express = require('express');
const {
  getInboundOrders,
  getInboundOrderById,
  createInboundOrder,
  submitInboundOrder,
  approveInboundOrder,
  rejectInboundOrder,
  receiveInboundGoods,
  tagInboundItemQr,
  inspectInboundItemQc,
  postGrnForPassedItems,
  getDrawerRecommendations,
  putAwayItem,
  handoverDefectToProducer,
} = require('../controllers/hoInbound.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const { blockAuditorMutations, requireHeadOffice, requireRoles } = require('../middlewares/rbac.middleware');

const router = express.Router();

router.use(authenticate, blockAuditorMutations, requireHeadOffice);

// Rekomendasi putaway berbasis beban lemari 400kg/80kg (PAV-001)
router.get('/recommendations', getDrawerRecommendations);

// Tagging QR & Quality Check (TQV-001..007)
router.post('/qc/tag', requireRoles(['PETUGAS_TAGGING_QC_VAULT', 'SUPERVISOR_VAULT', 'KEPALA_VAULT']), tagInboundItemQr);
router.post('/qc/inspect', requireRoles(['PETUGAS_TAGGING_QC_VAULT', 'SUPERVISOR_VAULT', 'KEPALA_VAULT']), inspectInboundItemQc);

// Penyerahan Defect ke Produsen (DFV-003..005)
router.post('/defect/handover', requireRoles(['PETUGAS_VAULT', 'SUPERVISOR_VAULT', 'SECURITY_HEAD']), handoverDefectToProducer);

// Inbound Orders CRUD & Workflow
router.get('/', getInboundOrders);
router.post('/', requireRoles(['TREASURY_PENGADAAN', 'PETUGAS_VAULT', 'SUPERVISOR_VAULT']), createInboundOrder);
router.get('/:id', getInboundOrderById);

// Workflow state transitions
router.patch('/:id/submit', submitInboundOrder);
router.patch('/:id/approve', requireRoles(['SUPERVISOR_VAULT', 'KEPALA_VAULT']), approveInboundOrder);
router.patch('/:id/reject', requireRoles(['SUPERVISOR_VAULT', 'KEPALA_VAULT']), rejectInboundOrder);

// Tahap 1: Receiving Area (10-R1x)
router.patch('/:id/receive', requireRoles(['PETUGAS_VAULT', 'SUPERVISOR_VAULT', 'SECURITY_HEAD']), receiveInboundGoods);

// Tahap 2C: Posting GRN untuk item QC PASSED
router.post('/:id/grn', requireRoles(['SUPERVISOR_VAULT', 'KEPALA_VAULT']), postGrnForPassedItems);

// Tahap 3: Put-away item per keping ke 10-V1x
router.post('/:id/put-away', requireRoles(['PETUGAS_VAULT', 'SUPERVISOR_VAULT']), putAwayItem);

module.exports = router;
