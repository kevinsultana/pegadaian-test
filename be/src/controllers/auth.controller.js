const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const { JWT_SECRET, JWT_EXPIRES_IN } = require('../config/env');
const { sendSuccess, sendError } = require('../utils/response');
const {
  resolveActiveLocation,
  validateScannerAccess,
  formatUserSessionPayload,
} = require('../services/accessGuard.service');

const getLoginOptions = async (req, res, next) => {
  try {
    const [locations, scanners] = await Promise.all([
      prisma.location.findMany({
        where: { isActive: true, type: { not: 'VIRTUAL' } },
        select: {
          id: true,
          code: true,
          warehouseCode: true,
          name: true,
          type: true,
        },
        orderBy: [{ warehouseCode: 'asc' }, { code: 'asc' }],
      }),
      prisma.scannerDevice.findMany({
        where: { isActive: true },
        select: {
          id: true,
          scannerCode: true,
          name: true,
          techType: true,
          locationId: true,
          allowedRoles: true,
          location: {
            select: { id: true, code: true, warehouseCode: true, name: true, type: true },
          },
        },
        orderBy: [{ scannerCode: 'asc' }],
      }),
    ]);

    return sendSuccess(res, { locations, scanners }, 'Opsi outlet dan scanner login');
  } catch (err) {
    next(err);
  }
};

const login = async (req, res, next) => {
  try {
    const { username, password, scannerId, outletCode } = req.body;

    if (!username || !password) {
      return sendError(res, 'Username dan password wajib diisi', 400);
    }

    const user = await prisma.user.findUnique({
      where: { username },
      include: {
        location: true,
        userLocations: {
          include: { location: true },
        },
      },
    });

    if (!user || !user.isActive) {
      return sendError(res, 'Username atau password salah', 401);
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return sendError(res, 'Username atau password salah', 401);
    }

    const outletResult = await resolveActiveLocation({
      prisma,
      user,
      requestedOutletCode: outletCode,
      allowAllView: true,
    });
    if (outletResult.error) {
      return sendError(res, outletResult.error.message, outletResult.error.status);
    }

    const activeOutletCode = outletResult.outletCode;
    const requestedScanner =
      scannerId ||
      (['SUPER_ADMIN', 'ROLE_SPV', 'ROLE_ADM', 'ROLE_AUD'].includes(user.role)
        ? 'WEB-OFFICE-01'
        : '');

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

    const activeScannerCode = scannerCheck.scanner.scannerCode;

    const token = jwt.sign(
      {
        userId: user.id,
        username: user.username,
        role: user.role,
        locationId: outletResult.activeLocation?.id || user.locationId,
        outletCode: activeOutletCode,
        warehouseCode: outletResult.warehouseCode,
        scannerId: activeScannerCode,
      },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    await prisma.auditTrail.create({
      data: {
        action: 'USER_LOGIN',
        actor: user.username,
        actorRole: user.role,
        outletCode: activeOutletCode,
        scannerId: activeScannerCode,
        details: `Login berhasil: ${user.fullName} (${user.role}) di ${activeOutletCode} via ${activeScannerCode} (${scannerCheck.scanner.techType})`,
        ipAddress: req.ip,
      },
    });

    const roleRow = await prisma.roleMaster.findUnique({ where: { code: user.role } });
    const permissions = roleRow?.permissions || [];

    return sendSuccess(
      res,
      {
        token,
        user: formatUserSessionPayload({
          user,
          assignedOutlets: outletResult.assignedOutlets,
          activeLocation: outletResult.activeLocation,
          isAllView: outletResult.isAllView,
          outletCode: activeOutletCode,
          scanner: scannerCheck.scanner,
          permissions,
        }),
      },
      'Login berhasil'
    );
  } catch (err) {
    next(err);
  }
};

const getMe = async (req, res, next) => {
  try {
    const roleRow = await prisma.roleMaster.findUnique({ where: { code: req.user.role } });
    const permissions = roleRow?.permissions || [];
    return sendSuccess(
      res,
      req.formatSessionPayload(permissions),
      'Profil pengguna aktif'
    );
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getLoginOptions,
  login,
  getMe,
};
