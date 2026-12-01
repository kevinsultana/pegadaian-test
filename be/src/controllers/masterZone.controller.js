const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');
const { createCabinetWithRackAndBins } = require('./masterCabinet.controller');

/**
 * GET /api/master/zones
 */
const getAllZones = async (req, res) => {
  try {
    const { locationId, warehouseCode, productCode } = req.query;
    const where = {};
    if (locationId) {
      const loc = await prisma.location.findUnique({ where: { id: String(locationId) } });
      if (loc) where.warehouseCode = loc.warehouseCode;
    }
    if (warehouseCode) where.warehouseCode = String(warehouseCode);
    if (productCode && ['A', 'B', 'C'].includes(String(productCode).toUpperCase())) {
      where.productCode = String(productCode).toUpperCase();
    }

    const zones = await prisma.storageZone.findMany({
      where,
      include: {
        product: { select: { code: true, name: true, brandName: true } },
        cabinets: {
          orderBy: { code: 'asc' },
          include: {
            slots: {
              include: {
                drawers: {
                  include: {
                    _count: {
                      select: {
                        items: {
                          where: {
                            currentStatus: {
                              in: ['IN_VAULT', 'IN_HO', 'IN_HUB', 'IN_OUTLET', 'RESERVED', 'QUARANTINE', 'PASSED_STAGING'],
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: [{ warehouseCode: 'asc' }, { code: 'asc' }],
    });

    const formatted = zones.map((z) => ({
      ...z,
      cabinets: z.cabinets.map((c) => {
        let totalOccupied = 0;
        let totalCapacity = 0;
        c.slots.forEach((s) => s.drawers.forEach((d) => {
          totalOccupied += d._count.items;
          totalCapacity += d.capacity;
        }));
        return {
          ...c,
          totalOccupied,
          totalCapacity,
          weightUtilizationPct: c.maxCabinetWeightKg > 0 ? Number(((c.currentWeightKg / c.maxCabinetWeightKg) * 100).toFixed(2)) : 0,
        };
      }),
    }));

    return sendSuccess(res, { zones: formatted }, 'Daftar Master Zonasi berhasil diambil');
  } catch (err) {
    console.error('getAllZones error:', err);
    return sendError(res, 'Gagal mengambil Master Zonasi', 500);
  }
};

/**
 * POST /api/master/zones
 */
const createZone = async (req, res) => {
  try {
    const {
      code,
      locationId,
      warehouseCode = '10',
      name,
      zoneType = 'VAULT_STORAGE',
      productCode,
      allowedOwnership = 'COMPANY',
    } = req.body;

    if (!code || !name || !productCode) {
      return sendError(res, 'code, name, dan productCode wajib diisi', 400);
    }

    let resolvedWhCode = String(warehouseCode).trim();
    if (locationId) {
      const loc = await prisma.location.findUnique({ where: { id: String(locationId) } });
      if (!loc) return sendError(res, 'Lokasi Unit tidak ditemukan', 404);
      resolvedWhCode = loc.warehouseCode;
    }

    const zCode = String(code).trim().toUpperCase();
    const whCode = resolvedWhCode;
    const prodCode = String(productCode).trim().toUpperCase();

    if (!/^[A-Z]\d[A-Z]$/.test(zCode)) {
      return sendError(res, 'Format kode zona harus 3 karakter (contoh: V1A, H1B, G1C)', 400);
    }

    const product = await prisma.product.findUnique({ where: { code: prodCode } });
    if (!product) return sendError(res, `Master Produk ${prodCode} tidak ditemukan`, 404);

    if (zCode.charAt(2) !== prodCode) {
      return sendError(res, `Digit ke-3 kode zona (${zCode}) harus cocok dengan productCode (${prodCode})`, 400);
    }

    const existing = await prisma.storageZone.findUnique({
      where: { warehouseCode_code: { warehouseCode: whCode, code: zCode } },
    });
    if (existing) {
      return sendError(res, `Zona ${zCode} pada gudang ${whCode} sudah ada`, 409);
    }

    const created = await prisma.storageZone.create({
      data: {
        code: zCode,
        warehouseCode: whCode,
        name: name.trim(),
        zoneType,
        productCode: prodCode,
        allowedOwnership,
      },
      include: { product: true },
    });

    return sendSuccess(res, created, `Zonasi ${whCode}-${zCode} berhasil dibuat`, 201);
  } catch (err) {
    console.error('createZone error:', err);
    return sendError(res, 'Gagal membuat zonasi', 500);
  }
};

/**
 * PUT /api/master/zones/:id
 */
const updateZone = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, zoneType, allowedOwnership, isActive } = req.body;

    const existing = await prisma.storageZone.findUnique({ where: { id } });
    if (!existing) return sendError(res, 'Zonasi tidak ditemukan', 404);

    const updated = await prisma.storageZone.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name: name.trim() } : {}),
        ...(zoneType !== undefined ? { zoneType } : {}),
        ...(allowedOwnership !== undefined ? { allowedOwnership } : {}),
        ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
      },
    });

    return sendSuccess(res, updated, `Zonasi ${updated.code} diperbarui`);
  } catch (err) {
    return sendError(res, 'Gagal memperbarui zonasi', 500);
  }
};

/**
 * DELETE /api/master/zones/:id
 */
const deleteZone = async (req, res) => {
  try {
    const { id } = req.params;
    const zone = await prisma.storageZone.findUnique({
      where: { id },
      include: { _count: { select: { cabinets: true } } },
    });
    if (!zone) return sendError(res, 'Zonasi tidak ditemukan', 404);
    if (zone._count.cabinets > 0) {
      return sendError(res, `Zonasi ${zone.code} masih memiliki ${zone._count.cabinets} lemari. Hapus lemari terlebih dahulu.`, 400);
    }

    await prisma.storageZone.delete({ where: { id } });
    return sendSuccess(res, null, `Zonasi ${zone.code} dihapus`);
  } catch (err) {
    return sendError(res, 'Gagal menghapus zonasi', 500);
  }
};

/**
 * POST /api/master/zones/:zoneCode/cabinets
 * Membuat lemari baru di dalam zonasi tertentu (otomatis mewarisi lockedProduct & allowedOwnership)
 */
const createCabinetInZone = async (req, res) => {
  try {
    const { zoneCode } = req.params;
    const {
      locationId,
      warehouseCode = '10',
      cabinetNumber,
      name,
      description,
      levels = 5,
      binCols,
      binRows,
      capacityPerBin,
      maxCabinetWeightKg,
      maxLevelWeightKg,
    } = req.body;

    const zCode = String(zoneCode).trim().toUpperCase();
    const location = locationId
      ? await prisma.location.findUnique({ where: { id: String(locationId) } })
      : await prisma.location.findFirst({ where: { warehouseCode: String(warehouseCode).trim() } });
    if (!location) return sendError(res, `Lokasi gudang ${warehouseCode} tidak ditemukan`, 404);

    const zone = await prisma.storageZone.findUnique({
      where: { warehouseCode_code: { warehouseCode: location.warehouseCode, code: zCode } },
      include: { product: true },
    });
    if (!zone) {
      return sendError(res, `Zonasi ${zCode} pada gudang ${location.warehouseCode} tidak ditemukan`, 404);
    }

    const result = await createCabinetWithRackAndBins({
      location,
      zone,
      cabinetNumber,
      name,
      description,
      levels,
      binCols,
      binRows,
      capacityPerBin,
      maxCabinetWeightKg,
      maxLevelWeightKg,
      actorUsername: req.user?.username || 'SYSTEM',
      ipAddress: req.ip,
    });

    if (result.error) return sendError(res, result.error.message, result.error.status);
    return sendSuccess(res, result.cabinet, `Lemari ${result.cabinet.code} berhasil dibuat di zona ${zCode}`, 201);
  } catch (err) {
    console.error('createCabinetInZone error:', err);
    return sendError(res, 'Gagal membuat lemari di zonasi', 500);
  }
};

module.exports = {
  getAllZones,
  createZone,
  updateZone,
  deleteZone,
  createCabinetInZone,
};
