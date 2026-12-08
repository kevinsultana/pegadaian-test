const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/env');
const prisma = require('../config/prisma');
const { sendError } = require('../utils/response');
const {
  resolveActiveLocation,
  validateScannerAccess,
  formatUserSessionPayload,
} = require('../services/accessGuard.service');

const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return sendError(res, 'Akses ditolak: Token autentikasi tidak ditemukan', 401);
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, JWT_SECRET);

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: {
        location: true,
        userLocations: {
          include: { location: true },
        },
      },
    });

    if (!user || !user.isActive) {
      return sendError(res, 'Sesi tidak valid atau pengguna dinonaktifkan', 401);
    }

    const requestedOutlet = req.headers['x-outlet-code'] || decoded.outletCode;
    const outletResult = await resolveActiveLocation({
      prisma,
      user,
      requestedOutletCode: requestedOutlet,
      allowAllView: true,
    });
    if (outletResult.error) {
      return sendError(res, outletResult.error.message, outletResult.error.status);
    }

    const requestedScanner = req.headers['x-scanner-id'] || decoded.scannerId;
    const scannerCheck = await validateScannerAccess({
      prisma,
      scannerCode: requestedScanner,
      user,
      activeLocation: outletResult.activeLocation,
      isAllView: outletResult.isAllView,
    });
    if (scannerCheck.error) {
      return sendError(res, scannerCheck.error.message, scannerCheck.error.status);
    }

    req.user = user;
    req.scannerDevice = scannerCheck.scanner;
    req.scannerId = scannerCheck.scanner.scannerCode;
    req.outletCode = outletResult.outletCode;
    req.warehouseCode = outletResult.warehouseCode;
    req.isAllOutlets = outletResult.isAllView;
    req.activeLocation = outletResult.activeLocation;
    req.assignedOutlets = outletResult.assignedOutlets;
    req.formatSessionPayload = (permissions = []) =>
      formatUserSessionPayload({
        user,
        assignedOutlets: outletResult.assignedOutlets,
        activeLocation: outletResult.activeLocation,
        isAllView: outletResult.isAllView,
        outletCode: outletResult.outletCode,
        scanner: scannerCheck.scanner,
        permissions,
      });

    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return sendError(res, 'Sesi login telah kedaluwarsa, silakan login kembali', 401);
    }
    return sendError(res, 'Token tidak valid', 401);
  }
};

module.exports = {
  authenticate,
};
