const bcrypt = require('bcryptjs');
const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');

const VALID_ROLES = new Set([
  'SUPER_ADMIN',
  'ROLE_SPV',
  'ROLE_ADM',
  'ROLE_RCV',
  'ROLE_CST',
  'ROLE_AUD',
]);

const VALID_SCANNER_TECHS = new Set([
  'QR_OFFLINE',
  'RFID_HANDHELD',
  'RFID_GATE',
  'RFID_PRINTER_ENCODER',
  'WEB_BROWSER',
]);

function normalizeLocationAssignments(locationIdsInput, fallbackLocationId, defaultLocationIdInput) {
  const rawList = Array.isArray(locationIdsInput)
    ? locationIdsInput.map((v) => String(v || '').trim()).filter(Boolean)
    : [];

  const uniqueIds = [...new Set(rawList.length > 0 ? rawList : fallbackLocationId ? [String(fallbackLocationId).trim()] : [])];
  if (uniqueIds.length === 0) return { uniqueIds: [], primaryId: null };

  const defaultCandidate = defaultLocationIdInput
    ? String(defaultLocationIdInput).trim()
    : fallbackLocationId
      ? String(fallbackLocationId).trim()
      : uniqueIds[0];

  const primaryId = uniqueIds.includes(defaultCandidate) ? defaultCandidate : uniqueIds[0];
  return { uniqueIds, primaryId };
}

function serializeUserRow(u) {
  const outlets = Array.isArray(u.userLocations)
    ? u.userLocations
        .filter((ul) => ul.location)
        .map((ul) => ({
          id: ul.location.id,
          code: ul.location.code,
          warehouseCode: ul.location.warehouseCode,
          name: ul.location.name,
          type: ul.location.type,
          isDefault: Boolean(ul.isDefault),
        }))
    : u.location
      ? [{
          id: u.location.id,
          code: u.location.code,
          warehouseCode: u.location.warehouseCode,
          name: u.location.name,
          type: u.location.type,
          isDefault: true,
        }]
      : [];

  return {
    id: u.id,
    userCode: u.userCode,
    username: u.username,
    fullName: u.fullName,
    role: u.role,
    isActive: u.isActive,
    locationId: u.locationId,
    location: u.location,
    assignedOutlets: outlets,
    locationIds: outlets.map((o) => o.id),
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

// =====================================================================
// USERS & MULTI-OUTLET ASSIGNMENT
// =====================================================================

const listUsers = async (req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      include: {
        location: true,
        userLocations: {
          include: { location: true },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        },
      },
      orderBy: [{ role: 'asc' }, { username: 'asc' }],
    });

    return sendSuccess(res, users.map(serializeUserRow), 'Daftar user & assignment multi-outlet berhasil diambil');
  } catch (err) {
    next(err);
  }
};

const createUser = async (req, res) => {
  try {
    const {
      userCode,
      username,
      password = 'Password123!',
      fullName,
      role,
      locationId,
      locationIds,
      defaultLocationId,
      isActive = true,
    } = req.body;

    if (!username || !fullName || !role) {
      return sendError(res, 'username, fullName, dan role wajib diisi', 400);
    }
    if (!VALID_ROLES.has(role)) {
      return sendError(res, `Role ${role} tidak valid`, 400);
    }

    const { uniqueIds, primaryId } = normalizeLocationAssignments(locationIds, locationId, defaultLocationId);
    if (!primaryId) {
      return sendError(res, 'Minimal satu outlet tugas (locationIds / locationId) wajib dipilih', 400);
    }

    const dup = await prisma.user.findUnique({ where: { username: String(username).trim() } });
    if (dup) return sendError(res, `Username ${username} sudah terdaftar`, 409);

    if (userCode) {
      const dupCode = await prisma.user.findUnique({ where: { userCode: String(userCode).trim() } });
      if (dupCode) return sendError(res, `User Code ${userCode} sudah terdaftar`, 409);
    }

    const validLocs = await prisma.location.findMany({
      where: { id: { in: uniqueIds }, isActive: true, type: { not: 'VIRTUAL' } },
    });
    if (validLocs.length !== uniqueIds.length) {
      return sendError(res, 'Sebagian outlet yang dipilih tidak valid atau nonaktif', 400);
    }

    const passwordHash = await bcrypt.hash(String(password), 10);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          userCode: userCode ? String(userCode).trim().toUpperCase() : null,
          username: String(username).trim(),
          passwordHash,
          fullName: String(fullName).trim(),
          role,
          locationId: primaryId,
          isActive: Boolean(isActive),
          userLocations: {
            create: uniqueIds.map((locId) => ({
              locationId: locId,
              isDefault: locId === primaryId,
            })),
          },
        },
        include: {
          location: true,
          userLocations: { include: { location: true } },
        },
      });

      await tx.auditTrail.create({
        data: {
          action: 'USER_CREATED',
          actor: req.user?.username || 'SYSTEM',
          actorRole: req.user?.role || 'SUPER_ADMIN',
          outletCode: req.outletCode || 'OUTLET-VAULT',
          scannerId: req.scannerId || 'WEB-OFFICE-01',
          details: `User ${user.username} (${user.role}) dibuat dengan ${uniqueIds.length} outlet`,
        },
      });

      return user;
    });

    return sendSuccess(res, serializeUserRow(created), `User ${created.username} berhasil dibuat`, 201);
  } catch (err) {
    console.error('createUser error:', err);
    return sendError(res, 'Gagal membuat user', 500);
  }
};

const updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      userCode,
      fullName,
      role,
      password,
      locationId,
      locationIds,
      defaultLocationId,
      isActive,
    } = req.body;

    const existing = await prisma.user.findUnique({
      where: { id },
      include: { userLocations: true },
    });
    if (!existing) return sendError(res, 'User tidak ditemukan', 404);

    if (role && !VALID_ROLES.has(role)) {
      return sendError(res, `Role ${role} tidak valid`, 400);
    }

    if (existing.username === 'admin' && isActive === false) {
      return sendError(res, 'Akun bawaan SUPER_ADMIN tidak boleh dinonaktifkan', 400);
    }

    const { uniqueIds, primaryId } = normalizeLocationAssignments(
      locationIds,
      locationId || existing.locationId,
      defaultLocationId || locationId || existing.locationId
    );
    if (!primaryId) {
      return sendError(res, 'Minimal satu outlet tugas wajib dimiliki user', 400);
    }

    const validLocs = await prisma.location.findMany({
      where: { id: { in: uniqueIds }, isActive: true, type: { not: 'VIRTUAL' } },
    });
    if (validLocs.length !== uniqueIds.length) {
      return sendError(res, 'Sebagian outlet yang dipilih tidak valid atau nonaktif', 400);
    }

    const dataToUpdate = {
      userCode: userCode !== undefined ? (userCode ? String(userCode).trim().toUpperCase() : null) : existing.userCode,
      fullName: fullName !== undefined ? String(fullName).trim() : existing.fullName,
      role: role || existing.role,
      locationId: primaryId,
      isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
    };

    if (password && String(password).trim().length >= 4) {
      dataToUpdate.passwordHash = await bcrypt.hash(String(password).trim(), 10);
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.userLocation.deleteMany({ where: { userId: id } });
      const u = await tx.user.update({
        where: { id },
        data: {
          ...dataToUpdate,
          userLocations: {
            create: uniqueIds.map((locId) => ({
              locationId: locId,
              isDefault: locId === primaryId,
            })),
          },
        },
        include: {
          location: true,
          userLocations: { include: { location: true } },
        },
      });

      await tx.auditTrail.create({
        data: {
          action: 'USER_UPDATED',
          actor: req.user?.username || 'SYSTEM',
          actorRole: req.user?.role || 'SUPER_ADMIN',
          outletCode: req.outletCode || 'OUTLET-VAULT',
          scannerId: req.scannerId || 'WEB-OFFICE-01',
          details: `User ${u.username} diperbarui (${u.role}, aktif=${u.isActive}, ${uniqueIds.length} outlet)`,
        },
      });

      return u;
    });

    return sendSuccess(res, serializeUserRow(updated), `User ${updated.username} berhasil diperbarui`);
  } catch (err) {
    console.error('updateUser error:', err);
    return sendError(res, 'Gagal memperbarui user', 500);
  }
};

const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) return sendError(res, 'User tidak ditemukan', 404);
    if (existing.username === 'admin' || existing.id === req.user?.id) {
      return sendError(res, 'Tidak dapat menonaktifkan/menghapus akun ini saat sedang aktif', 400);
    }

    const disabled = await prisma.user.update({
      where: { id },
      data: { isActive: false },
      include: { location: true, userLocations: { include: { location: true } } },
    });

    return sendSuccess(res, serializeUserRow(disabled), `User ${disabled.username} berhasil dinonaktifkan`);
  } catch (err) {
    console.error('deleteUser error:', err);
    return sendError(res, 'Gagal menonaktifkan user', 500);
  }
};

// =====================================================================
// ROLE MASTER (LIST & UPDATE PERMISSION / DESCRIPTION)
// =====================================================================

const listRoles = async (req, res, next) => {
  try {
    const roles = await prisma.roleMaster.findMany({
      orderBy: { code: 'asc' },
    });
    return sendSuccess(res, roles, 'Daftar Role Master berhasil diambil');
  } catch (err) {
    next(err);
  }
};

const updateRole = async (req, res) => {
  try {
    const { code } = req.params;
    const { name, description, permissions } = req.body;

    const existing = await prisma.roleMaster.findUnique({ where: { code } });
    if (!existing) return sendError(res, `Role ${code} tidak ditemukan`, 404);

    const updated = await prisma.roleMaster.update({
      where: { code },
      data: {
        name: name !== undefined ? String(name).trim() : existing.name,
        description: description !== undefined ? String(description).trim() : existing.description,
        permissions: Array.isArray(permissions) ? permissions.map(String) : existing.permissions,
      },
    });

    return sendSuccess(res, updated, `Role ${updated.code} berhasil diperbarui`);
  } catch (err) {
    console.error('updateRole error:', err);
    return sendError(res, 'Gagal memperbarui Role Master', 500);
  }
};

// =====================================================================
// SCANNER DEVICE MASTER (CRUD & ROLE-OUTLET LOCK)
// =====================================================================

const listScanners = async (req, res, next) => {
  try {
    const scanners = await prisma.scannerDevice.findMany({
      include: { location: true },
      orderBy: [{ scannerCode: 'asc' }],
    });
    return sendSuccess(res, scanners, 'Daftar perangkat scanner berhasil diambil');
  } catch (err) {
    next(err);
  }
};

const createScanner = async (req, res) => {
  try {
    const {
      scannerCode,
      name,
      techType,
      locationId,
      allowedRoles = [],
      notes,
      isActive = true,
    } = req.body;

    if (!scannerCode || !name || !techType) {
      return sendError(res, 'scannerCode, name, dan techType wajib diisi', 400);
    }
    if (!VALID_SCANNER_TECHS.has(techType)) {
      return sendError(res, `techType ${techType} tidak valid`, 400);
    }

    const rolesArr = Array.isArray(allowedRoles) ? allowedRoles.filter((r) => VALID_ROLES.has(r)) : [];
    if (rolesArr.length === 0) {
      return sendError(res, 'Minimal satu role yang diizinkan (allowedRoles) wajib dipilih', 400);
    }

    if (techType !== 'WEB_BROWSER' && !locationId) {
      return sendError(res, 'Scanner fisik wajib dikunci ke satu Outlet (locationId)', 400);
    }

    const codeNorm = String(scannerCode).trim().toUpperCase();
    const dup = await prisma.scannerDevice.findUnique({ where: { scannerCode: codeNorm } });
    if (dup) return sendError(res, `Kode scanner ${codeNorm} sudah terdaftar`, 409);

    const created = await prisma.scannerDevice.create({
      data: {
        scannerCode: codeNorm,
        name: String(name).trim(),
        techType,
        locationId: locationId || null,
        allowedRoles: rolesArr,
        notes: notes ? String(notes).trim() : null,
        isActive: Boolean(isActive),
      },
      include: { location: true },
    });

    await prisma.auditTrail.create({
      data: {
        action: 'SCANNER_CREATED',
        actor: req.user?.username || 'SYSTEM',
        actorRole: req.user?.role || 'SUPER_ADMIN',
        outletCode: req.outletCode || 'OUTLET-VAULT',
        scannerId: req.scannerId || 'WEB-OFFICE-01',
        details: `Scanner ${created.scannerCode} (${created.techType}) dibuat untuk roles [${rolesArr.join(', ')}]`,
      },
    });

    return sendSuccess(res, created, `Perangkat scanner ${created.scannerCode} berhasil dibuat`, 201);
  } catch (err) {
    console.error('createScanner error:', err);
    return sendError(res, 'Gagal membuat perangkat scanner', 500);
  }
};

const updateScanner = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, techType, locationId, allowedRoles, notes, isActive } = req.body;

    const existing = await prisma.scannerDevice.findUnique({ where: { id } });
    if (!existing) return sendError(res, 'Perangkat scanner tidak ditemukan', 404);

    const nextTech = techType || existing.techType;
    if (!VALID_SCANNER_TECHS.has(nextTech)) {
      return sendError(res, `techType ${nextTech} tidak valid`, 400);
    }

    const nextLoc = locationId !== undefined ? (locationId || null) : existing.locationId;
    if (nextTech !== 'WEB_BROWSER' && !nextLoc) {
      return sendError(res, 'Scanner fisik wajib dikunci ke satu Outlet', 400);
    }

    let nextRoles = existing.allowedRoles;
    if (allowedRoles !== undefined) {
      nextRoles = Array.isArray(allowedRoles) ? allowedRoles.filter((r) => VALID_ROLES.has(r)) : [];
      if (nextRoles.length === 0) {
        return sendError(res, 'Minimal satu role yang diizinkan wajib dipilih', 400);
      }
    }

    const updated = await prisma.scannerDevice.update({
      where: { id },
      data: {
        name: name !== undefined ? String(name).trim() : existing.name,
        techType: nextTech,
        locationId: nextLoc,
        allowedRoles: nextRoles,
        notes: notes !== undefined ? (notes ? String(notes).trim() : null) : existing.notes,
        isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
      },
      include: { location: true },
    });

    return sendSuccess(res, updated, `Perangkat scanner ${updated.scannerCode} berhasil diperbarui`);
  } catch (err) {
    console.error('updateScanner error:', err);
    return sendError(res, 'Gagal memperbarui perangkat scanner', 500);
  }
};

const deleteScanner = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await prisma.scannerDevice.findUnique({ where: { id } });
    if (!existing) return sendError(res, 'Perangkat scanner tidak ditemukan', 404);
    if (existing.scannerCode === 'WEB-OFFICE-01') {
      return sendError(res, 'Perangkat default WEB-OFFICE-01 tidak boleh dihapus', 400);
    }

    const deleted = await prisma.scannerDevice.delete({ where: { id } });
    return sendSuccess(res, deleted, `Perangkat scanner ${deleted.scannerCode} berhasil dihapus`);
  } catch (err) {
    console.error('deleteScanner error:', err);
    return sendError(res, 'Gagal menghapus perangkat scanner', 500);
  }
};

module.exports = {
  listUsers,
  createUser,
  updateUser,
  deleteUser,
  listRoles,
  updateRole,
  listScanners,
  createScanner,
  updateScanner,
  deleteScanner,
};
