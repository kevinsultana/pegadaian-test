const { sendError } = require('../utils/response');

const requireRoles = (allowedRoles = []) => {
  return (req, res, next) => {
    if (!req.user) {
      return sendError(res, 'Autentikasi diperlukan', 401);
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

module.exports = {
  requireRoles,
};
