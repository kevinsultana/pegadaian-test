const { sendError } = require('../utils/response');

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const requireRoles = (allowedRoles = []) => {
  return (req, res, next) => {
    if (!req.user) {
      return sendError(res, 'Autentikasi diperlukan', 401);
    }

    // ROLE_AUD bersifat Read-Only mutlak (Section 7 BRD v4.0)
    if (req.user.role === 'ROLE_AUD' && MUTATION_METHODS.has(req.method.toUpperCase())) {
      return sendError(res, 'Akses ditolak: Role AUDITOR (ROLE_AUD) hanya memiliki hak akses baca (Read-Only)', 403);
    }

    if (req.user.role === 'SUPER_ADMIN') {
      return next();
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(req.user.role)) {
      return sendError(
        res,
        `Akses ditolak: Peran ${req.user.role} tidak memiliki izin untuk aksi ini`,
        403
      );
    }

    next();
  };
};

const requireScannerTech = (allowedTechTypes = []) => {
  return (req, res, next) => {
    if (!req.user) {
      return sendError(res, 'Autentikasi diperlukan', 401);
    }
    if (!req.scannerDevice) {
      return sendError(res, 'Perangkat scanner aktif tidak terdeteksi atau tidak terdaftar', 403);
    }
    if (req.user.role === 'SUPER_ADMIN') {
      return next();
    }
    if (allowedTechTypes.length > 0 && !allowedTechTypes.includes(req.scannerDevice.techType)) {
      return sendError(
        res,
        `Perangkat ${req.scannerDevice.scannerCode} (${req.scannerDevice.techType}) tidak kompatibel untuk operasi ini (membutuhkan: ${allowedTechTypes.join(', ')})`,
        403
      );
    }
    next();
  };
};

module.exports = {
  requireRoles,
  requireScannerTech,
};
