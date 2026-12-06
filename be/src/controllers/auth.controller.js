const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const { JWT_SECRET, JWT_EXPIRES_IN } = require('../config/env');
const { sendSuccess, sendError } = require('../utils/response');

const login = async (req, res, next) => {
  try {
    const { username, password, scannerId = 'WEB-SCANNER-01', outletCode } = req.body;

    if (!username || !password) {
      return sendError(res, 'Username dan password wajib diisi', 400);
    }

    const user = await prisma.user.findUnique({
      where: { username },
      include: { location: true },
    });

    if (!user || !user.isActive) {
      return sendError(res, 'Username atau password salah', 401);
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return sendError(res, 'Username atau password salah', 401);
    }

    // Jika non-SUPER_ADMIN memilih outlet login yang tidak sesuai outlet user, tolak
    if (outletCode && user.role !== 'SUPER_ADMIN' && user.location?.code !== outletCode) {
      return sendError(
        res,
        `Akun ${user.username} terdaftar di ${user.location?.code}, tidak dapat login di ${outletCode}`,
        403
      );
    }

    const activeOutletCode =
      user.role === 'SUPER_ADMIN' && outletCode ? outletCode : user.location?.code || 'OUTLET-VAULT';

    const token = jwt.sign(
      {
        userId: user.id,
        username: user.username,
        role: user.role,
        locationId: user.locationId,
        outletCode: activeOutletCode,
        scannerId,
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
        scannerId,
        details: `Login berhasil: ${user.fullName} (${user.role}) di ${activeOutletCode} via ${scannerId}`,
        ipAddress: req.ip,
      },
    });

    const roleRow = await prisma.roleMaster.findUnique({ where: { code: user.role } });
    const permissions = roleRow?.permissions || [];

    return sendSuccess(
      res,
      {
        token,
        user: {
          id: user.id,
          userCode: user.userCode,
          username: user.username,
          fullName: user.fullName,
          role: user.role,
          outletCode: activeOutletCode,
          scannerId,
          location: user.location,
          permissions,
        },
      },
      'Login berhasil'
    );
  } catch (err) {
    next(err);
  }
};

const getMe = async (req, res) => {
  const roleRow = await prisma.roleMaster.findUnique({ where: { code: req.user.role } });
  return sendSuccess(
    res,
    {
      id: req.user.id,
      userCode: req.user.userCode,
      username: req.user.username,
      fullName: req.user.fullName,
      role: req.user.role,
      outletCode: req.outletCode,
      scannerId: req.scannerId,
      location: req.user.location,
      permissions: roleRow?.permissions || [],
    },
    'Profil pengguna aktif'
  );
};

module.exports = {
  login,
  getMe,
};
