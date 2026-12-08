const ALL_OUTLETS_CODE = 'ALL';
const GLOBAL_ALL_VIEW_ROLES = new Set(['SUPER_ADMIN', 'ROLE_SPV', 'ROLE_ADM', 'ROLE_AUD']);
const FIELD_ROLES = new Set(['ROLE_RCV', 'ROLE_CST']);

/**
 * Resolve all active non-virtual outlets a user may access.
 * SUPER_ADMIN automatically receives all active non-virtual outlets.
 */
async function resolveUserOutlets(prisma, user) {
  if (!user) return [];

  if (user.role === 'SUPER_ADMIN') {
    const allLocations = await prisma.location.findMany({
      where: {
        isActive: true,
        type: { not: 'VIRTUAL' },
      },
      orderBy: [{ warehouseCode: 'asc' }, { code: 'asc' }],
    });
    return allLocations.map((loc) => ({
      id: loc.id,
      code: loc.code,
      warehouseCode: loc.warehouseCode,
      name: loc.name,
      type: loc.type,
      isDefault: user.locationId ? loc.id === user.locationId : loc.code === 'OUTLET-VAULT',
    }));
  }

  const byId = new Map();

  if (Array.isArray(user.userLocations)) {
    for (const ul of user.userLocations) {
      const loc = ul.location;
      if (!loc || !loc.isActive || loc.type === 'VIRTUAL') continue;
      byId.set(loc.id, {
        id: loc.id,
        code: loc.code,
        warehouseCode: loc.warehouseCode,
        name: loc.name,
        type: loc.type,
        isDefault: Boolean(ul.isDefault),
      });
    }
  }

  if (user.location && user.location.isActive && user.location.type !== 'VIRTUAL') {
    const existing = byId.get(user.location.id);
    byId.set(user.location.id, {
      id: user.location.id,
      code: user.location.code,
      warehouseCode: user.location.warehouseCode,
      name: user.location.name,
      type: user.location.type,
      isDefault: existing ? existing.isDefault : byId.size === 0,
    });
  }

  return Array.from(byId.values()).sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return String(a.code).localeCompare(String(b.code));
  });
}

/**
 * Determine active outlet location for the current login/request.
 * Allows `'ALL'` when `allowAllView` is true and the role is permitted.
 */
async function resolveActiveLocation({ prisma, user, requestedOutletCode, allowAllView = false }) {
  const assignedOutlets = await resolveUserOutlets(prisma, user);
  const rawCode = requestedOutletCode ? String(requestedOutletCode).trim() : '';

  if (rawCode === ALL_OUTLETS_CODE) {
    if (!allowAllView || !GLOBAL_ALL_VIEW_ROLES.has(user.role)) {
      return {
        assignedOutlets,
        error: {
          status: 403,
          message: `Peran ${user.role} tidak diizinkan mengakses mode Semua Outlet`,
        },
      };
    }

    const defaultOutlet =
      assignedOutlets.find((o) => o.isDefault) || assignedOutlets[0] || user.location || null;
    return {
      assignedOutlets,
      isAllView: true,
      outletCode: ALL_OUTLETS_CODE,
      warehouseCode: null,
      activeLocation: defaultOutlet,
    };
  }

  if (rawCode) {
    const matched = assignedOutlets.find(
      (o) => o.code === rawCode || o.warehouseCode === rawCode
    );
    if (!matched) {
      const assignedList = assignedOutlets.map((o) => o.code).join(', ') || '-';
      return {
        assignedOutlets,
        error: {
          status: 403,
          message: `Akun ${user.username} hanya terdaftar pada outlet [${assignedList}], tidak dapat mengakses outlet ${rawCode}`,
        },
      };
    }

    return {
      assignedOutlets,
      isAllView: false,
      outletCode: matched.code,
      warehouseCode: matched.warehouseCode,
      activeLocation: matched,
    };
  }

  const fallback =
    assignedOutlets.find((o) => o.isDefault) || assignedOutlets[0] || user.location || null;

  if (!fallback) {
    return {
      assignedOutlets,
      error: {
        status: 403,
        message: `Akun ${user.username} belum memiliki outlet aktif yang ditugaskan`,
      },
    };
  }

  return {
    assignedOutlets,
    isAllView: false,
    outletCode: fallback.code,
    warehouseCode: fallback.warehouseCode,
    activeLocation: fallback,
  };
}

/**
 * Validate scanner device existence, active state, outlet lock, and role allowlist.
 */
async function validateScannerAccess({ prisma, scannerCode, user, activeLocation, isAllView = false }) {
  const normalizedCode = scannerCode ? String(scannerCode).trim() : '';
  if (!normalizedCode) {
    return {
      error: {
        status: 403,
        message: 'Perangkat scanner wajib dipilih dan terdaftar di master scanner',
      },
    };
  }

  const scanner = await prisma.scannerDevice.findUnique({
    where: { scannerCode: normalizedCode },
    include: { location: true },
  });

  if (!scanner) {
    return {
      error: {
        status: 403,
        message: `Perangkat scanner ${normalizedCode} tidak terdaftar di master perangkat`,
      },
    };
  }

  if (!scanner.isActive) {
    return {
      error: {
        status: 403,
        message: `Perangkat scanner ${scanner.scannerCode} sedang dinonaktifkan`,
      },
    };
  }

  if (FIELD_ROLES.has(user.role) && scanner.techType === 'WEB_BROWSER') {
    return {
      error: {
        status: 403,
        message: `Petugas lapangan (${user.role}) wajib menggunakan perangkat scanner fisik terdaftar, bukan ${scanner.scannerCode}`,
      },
    };
  }

  if (
    user.role !== 'SUPER_ADMIN' &&
    Array.isArray(scanner.allowedRoles) &&
    !scanner.allowedRoles.includes(user.role)
  ) {
    return {
      error: {
        status: 403,
        message: `Peran ${user.role} tidak diizinkan menggunakan perangkat scanner ${scanner.scannerCode}`,
      },
    };
  }

  if (!isAllView && scanner.locationId && activeLocation && scanner.locationId !== activeLocation.id) {
    return {
      error: {
        status: 403,
        message: `Scanner ${scanner.scannerCode} terkunci di outlet ${scanner.location?.code || scanner.locationId}, tidak berlaku di outlet ${activeLocation.code}`,
      },
    };
  }

  return { scanner };
}

function formatUserSessionPayload({
  user,
  assignedOutlets,
  activeLocation,
  isAllView,
  outletCode,
  scanner,
  permissions,
}) {
  return {
    id: user.id,
    userCode: user.userCode,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    outletCode,
    warehouseCode: isAllView ? null : activeLocation?.warehouseCode || null,
    isAllView: Boolean(isAllView),
    canViewAllOutlets: GLOBAL_ALL_VIEW_ROLES.has(user.role),
    scannerId: scanner.scannerCode,
    scanner: {
      id: scanner.id,
      scannerCode: scanner.scannerCode,
      name: scanner.name,
      techType: scanner.techType,
      locationId: scanner.locationId,
      locationCode: scanner.location?.code || null,
      allowedRoles: scanner.allowedRoles,
    },
    location: activeLocation || user.location || null,
    assignedOutlets,
    permissions,
  };
}

module.exports = {
  ALL_OUTLETS_CODE,
  GLOBAL_ALL_VIEW_ROLES,
  FIELD_ROLES,
  resolveUserOutlets,
  resolveActiveLocation,
  validateScannerAccess,
  formatUserSessionPayload,
};
