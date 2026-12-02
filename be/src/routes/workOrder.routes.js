const express = require('express');
const { authenticate } = require('../middlewares/auth.middleware');
const {
  blockAuditorMutations,
  requireRoles,
  enforceLocationIsolation,
} = require('../middlewares/rbac.middleware');
const workOrderController = require('../controllers/workOrder.controller');

const router = express.Router();

// Seluruh endpoint Work Order wajib autentikasi, blokir mutasi auditor, & RLS lokasi
router.use(authenticate, blockAuditorMutations, enforceLocationIsolation);

// =====================================================================
// MODE DARURAT (WOD-GG-NNNN) — Ditaruh sebelum /:id
// =====================================================================
router.get(
  '/emergency/register',
  requireRoles([
    'SUPERVISOR_VAULT',
    'KEPALA_VAULT',
    'SUPERVISOR_HUB',
    'KEPALA_HUB',
    'INTERNAL_AUDITOR',
    'RISK_OFFICER',
  ]),
  workOrderController.listEmergencyRegisters
);

router.post(
  '/emergency/register',
  requireRoles(['SUPERVISOR_VAULT', 'KEPALA_VAULT', 'SUPERVISOR_HUB', 'KEPALA_HUB']),
  workOrderController.registerEmergencyWoSeries
);

router.post(
  '/emergency/back-entry',
  requireRoles([
    'SUPERVISOR_VAULT',
    'KEPALA_VAULT',
    'SUPERVISOR_HUB',
    'KEPALA_HUB',
    'PETUGAS_VAULT',
    'PETUGAS_HUB',
  ]),
  workOrderController.backEntryEmergencyWo
);

// =====================================================================
// CRUD & STATE MACHINE WORK ORDER (8 JENIS WO)
// =====================================================================
router.get('/executors', workOrderController.listExecutors);
router.get('/', workOrderController.listWorkOrders);
router.get('/:id', workOrderController.getWorkOrderById);

router.post(
  '/',
  requireRoles([
    'PETUGAS_VAULT',
    'SUPERVISOR_VAULT',
    'PETUGAS_HUB',
    'SUPERVISOR_HUB',
    'KASIR_HUB',
  ]),
  workOrderController.createWorkOrder
);

router.post(
  '/:id/submit',
  requireRoles([
    'PETUGAS_VAULT',
    'SUPERVISOR_VAULT',
    'PETUGAS_HUB',
    'SUPERVISOR_HUB',
    'KASIR_HUB',
  ]),
  workOrderController.submitWorkOrder
);

router.post(
  '/:id/verify',
  requireRoles([
    'SUPERVISOR_VAULT',
    'KEPALA_VAULT',
    'SUPERVISOR_HUB',
    'KEPALA_HUB',
    'PENAKSIR_HUB',
  ]),
  workOrderController.verifyWorkOrder
);

router.post(
  '/:id/approve',
  requireRoles(['SUPERVISOR_VAULT', 'KEPALA_VAULT', 'SUPERVISOR_HUB', 'KEPALA_HUB']),
  workOrderController.approveWorkOrder
);

router.post(
  '/:id/reject',
  requireRoles(['SUPERVISOR_VAULT', 'KEPALA_VAULT', 'SUPERVISOR_HUB', 'KEPALA_HUB']),
  workOrderController.rejectWorkOrder
);

router.put(
  '/:id/revise',
  requireRoles([
    'PETUGAS_VAULT',
    'SUPERVISOR_VAULT',
    'PETUGAS_HUB',
    'SUPERVISOR_HUB',
    'KASIR_HUB',
  ]),
  workOrderController.reviseWorkOrder
);

router.post(
  '/:id/execute',
  requireRoles([
    'PETUGAS_VAULT',
    'SUPERVISOR_VAULT',
    'PETUGAS_TAGGING_QC_VAULT',
    'PETUGAS_HUB',
    'SUPERVISOR_HUB',
    'PENAKSIR_HUB',
    'LOGISTIK_CIT',
    'SECURITY_HEAD',
  ]),
  workOrderController.executeWorkOrder
);

router.post(
  '/:id/cancel',
  requireRoles(['SUPERVISOR_VAULT', 'KEPALA_VAULT', 'SUPERVISOR_HUB', 'KEPALA_HUB']),
  workOrderController.cancelWorkOrder
);

router.get('/:id/print', workOrderController.printWorkOrder);

module.exports = router;
