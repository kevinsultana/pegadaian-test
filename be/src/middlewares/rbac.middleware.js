const { sendError } = require('../utils/response');

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const VAULT_ROLES = new Set([
  'PETUGAS_VAULT',
  'SUPERVISOR_VAULT',
  'KEPALA_VAULT',
  'PETUGAS_TAGGING_QC_VAULT',
]);

const HUB_ROLES = new Set([
  'PETUGAS_HUB',
  'SUPERVISOR_HUB',
  'KEPALA_HUB',
  'PENAKSIR_HUB',
  'KASIR_HUB',
]);

const CENTRAL_OVERSIGHT_ROLES = new Set([
  'SUPER_ADMIN',
  'TREASURY_PENGADAAN',
  'LOGISTIK_CIT',
  'SECURITY_HEAD',
  'INVENTORY_CONTROLLER',
  'FINANCE_OFFICER',
  'RISK_OFFICER',
  'INTERNAL_AUDITOR',
]);

const ALL_V2_ROLES = new Set([
  ...VAULT_ROLES,
  ...HUB_ROLES,
  ...CENTRAL_OVERSIGHT_ROLES,
]);

/**
 * Blokir seluruh request mutasi (POST, PUT, PATCH, DELETE) untuk role INTERNAL_AUDITOR (SEC-004).
 */
const blockAuditorMutations = (req, res, next) => {
  if (!req.user) {
    return sendError(res, 'Autentikasi diperlukan', 401);
  }

  if (
    req.user.role === 'INTERNAL_AUDITOR' &&
    MUTATION_METHODS.has(req.method.toUpperCase())
  ) {
    return sendError(
      res,
      'Akses ditolak: Role INTERNAL_AUDITOR hanya memiliki hak akses baca (Read-Only)',
      403
    );
  }

  next();
};

/**
 * RBAC Role Check Middleware (V2.1)
 * Sekaligus memblokir mutasi untuk INTERNAL_AUDITOR sebagai defense-in-depth.
 * @param {string[]} allowedRoles - Array of roles permitted to access
 */
const requireRoles = (allowedRoles = []) => {
  return (req, res, next) => {
    if (!req.user) {
      return sendError(res, 'Autentikasi diperlukan', 401);
    }

    if (
      req.user.role === 'INTERNAL_AUDITOR' &&
      MUTATION_METHODS.has(req.method.toUpperCase())
    ) {
      return sendError(
        res,
        'Akses ditolak: Role INTERNAL_AUDITOR hanya memiliki hak akses baca (Read-Only)',
        403
      );
    }

    // SUPER_ADMIN has global privileges
    if (req.user.role === 'SUPER_ADMIN') {
      return next();
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(req.user.role)) {
      return sendError(
        res,
        `Akses terbatas: Peran ${req.user.role} tidak memiliki izin untuk aksi ini`,
        403
      );
    }

    next();
  };
};

/**
 * Row-Level Security (RLS) — Isolasi locationId & warehouseCode (SEC-003, DSB-T-003).
 * User unit Hub (misal Hub 20) atau Vault (10) hanya boleh mengakses data unitnya sendiri.
 * Role pusat/pengawas (SUPER_ADMIN, TREASURY_PENGADAAN, LOGISTIK_CIT, SECURITY_HEAD,
 * INVENTORY_CONTROLLER, FINANCE_OFFICER, RISK_OFFICER, INTERNAL_AUDITOR) dapat membaca lintas unit.
 */
const enforceLocationIsolation = (req, res, next) => {
  if (!req.user) {
    return sendError(res, 'Autentikasi diperlukan', 401);
  }

  const isCentral = CENTRAL_OVERSIGHT_ROLES.has(req.user.role);
  req.rlsFilter = isCentral ? {} : { locationId: req.user.locationId };

  if (isCentral) {
    return next();
  }

  const requestedLocationId =
    req.params?.locationId || req.query?.locationId || req.body?.locationId;

  if (requestedLocationId && requestedLocationId !== req.user.locationId) {
    return sendError(
      res,
      'Akses ditolak (RLS): Anda tidak berwenang mengakses atau memutasi data lokasi lain',
      403
    );
  }

  const requestedWarehouseCode =
    req.params?.warehouseCode ||
    req.query?.warehouseCode ||
    req.body?.warehouseCode;

  if (
    requestedWarehouseCode &&
    req.user.location?.warehouseCode &&
    requestedWarehouseCode !== req.user.location.warehouseCode
  ) {
    return sendError(
      res,
      `Akses ditolak (RLS): Pengguna gudang ${req.user.location.warehouseCode} tidak dapat mengakses gudang ${requestedWarehouseCode}`,
      403
    );
  }

  next();
};

/**
 * Require Head Office / Vault affiliation
 */
const requireHeadOffice = (req, res, next) => {
  if (!req.user) {
    return sendError(res, 'Autentikasi diperlukan', 401);
  }

  if (req.user.role === 'SUPER_ADMIN') {
    return next();
  }

  if (req.user.location?.type !== 'HEAD_OFFICE') {
    return sendError(
      res,
      'Modul ini hanya dapat diakses dari Gudang Vault Pusat (10)',
      403
    );
  }

  next();
};

/**
 * Require Hub / Outlet affiliation
 */
const requireHub = (req, res, next) => {
  if (!req.user) {
    return sendError(res, 'Autentikasi diperlukan', 401);
  }

  if (req.user.role === 'SUPER_ADMIN') {
    return next();
  }

  if (req.user.location?.type !== 'OUTLET_HUB') {
    return sendError(
      res,
      'Modul ini hanya dapat diakses dari Gudang Hub / Kantor Cabang',
      403
    );
  }

  next();
};

module.exports = {
  ALL_V2_ROLES,
  VAULT_ROLES,
  HUB_ROLES,
  CENTRAL_OVERSIGHT_ROLES,
  blockAuditorMutations,
  requireRoles,
  enforceLocationIsolation,
  requireHeadOffice,
  requireHub,
};
