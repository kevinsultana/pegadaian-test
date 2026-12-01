const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');
const { buildCabinetQrPayload } = require('../utils/qrcode');

/**
 * GET /api/master/zones
 */
const getAllZones = async (req, res) => {
  try {
    const { warehouseCode, productCode } = req.query;
    const where = {};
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
      warehouseCode = '10',
      name,
      zoneType = 'VAULT_STORAGE',
      productCode,
      allowedOwnership = 'COMPANY',
    } = req.body;

    if (!code || !name || !productCode) {
      return sendError(res, 'code, name, dan productCode wajib diisi', 400);
    }

    const zCode = String(code).trim().toUpperCase();
    const whCode = String(warehouseCode).trim();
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
    const { warehouseCode = '10', cabinetNumber, name, levels = 5 } = req.body;

    const zCode = String(zoneCode).trim().toUpperCase();
    const whCode = String(warehouseCode).trim();

    const zone = await prisma.storageZone.findUnique({
      where: { warehouseCode_code: { warehouseCode: whCode, code: zCode } },
      include: { product: true },
    });
    if (!zone) {
      return sendError(res, `Zonasi ${zCode} pada gudang ${whCode} tidak ditemukan`, 404);
    }

    const location = await prisma.location.findFirst({ where: { warehouseCode: whCode } });
    if (!location) return sendError(res, `Lokasi gudang ${whCode} tidak ditemukan`, 404);

    const cabNum = String(cabinetNumber || '').trim().padStart(2, '0');
    if (!/^\d{2}$/.test(cabNum)) {
      return sendError(res, 'cabinetNumber wajib 2 digit angka (contoh: 09)', 400);
    }

    const cabCode = `${whCode}-${zCode}-${cabNum}`;
    const existingCab = await prisma.cabinet.findUnique({ where: { code: cabCode } });
    if (existingCab) {
      return sendError(res, `Lemari ${cabCode} sudah terdaftar`, 409);
    }

    const cabName = name && name.trim() ? name.trim() : `${zone.name} - Lemari ${cabNum}`;
    const binCols = ['A', 'B', 'C'];
    const binRows = [1, 2, 3];
    const lvlCount = Math.min(5, Math.max(1, Number(levels) || 5));

    const created = await prisma.$transaction(async (tx) => {
      const cab = await tx.cabinet.create({
        data: {
          code: cabCode,
          name: cabName,
          locationId: location.id,
          warehouseCode: whCode,
          zoneCode: zCode,
          storageZoneId: zone.id,
          cabinetNumber: cabNum,
          zoneType: zone.zoneType,
          lockedProduct: zone.productCode, // Warisi otomatis dari zonasi
          allowedOwnership: zone.allowedOwnership, // Warisi otomatis dari zonasi
          maxCabinetWeightKg: 400.0,
          maxLevelWeightKg: 80.0,
          currentWeightKg: 0.0,
          status: 'ACTIVE',
          qrCode: buildCabinetQrPayload(cabCode),
          totalSlots: lvlCount,
          description: `${cabName} (${zone.product?.brandName || zone.productCode})`,
        },
      });

      for (let lvl = 1; lvl <= lvlCount; lvl++) {
        const slot = await tx.cabinetSlot.create({
          data: {
            cabinetId: cab.id,
            slotNumber: lvl,
            modularType: lvl <= 2 ? 'BIG_DRAWER' : 'SMALL_CLUSTER',
            qrCode: `QR-${cabCode}-L${lvl}`,
          },
        });

        const drawerData = [];
        for (let xi = 0; xi < binCols.length; xi++) {
          const binX = binCols[xi];
          for (const binY of binRows) {
            const binCode = `${binX}${binY}`;
            const displayCode = `${whCode}-${zCode}-${cabNum}-${lvl}-${binCode}`;
            const unotekCode = `${whCode}${zCode}${cabNum}${lvl}${binCode}`;
            drawerData.push({
              code: displayCode,
              unotekCode,
              displayCode,
              name: `Bin ${binCode} Level ${lvl} (${cabCode})`,
              slotId: slot.id,
              level: lvl,
              binX,
              binY,
              lockedProduct: zone.productCode,
              allowedOwnership: zone.allowedOwnership,
              maxCabinetWeightKg: 400.0,
              maxLevelWeightKg: 80.0,
              currentWeightKg: 0.0,
              status: 'ACTIVE',
              qrCode: `QR-${displayCode}`,
              rfidAntenna: whCode !== '10' ? `ANT-${unotekCode}` : null,
              category: `Produk ${zone.productCode} - ${zone.zoneType}`,
              capacity: 25,
              rows: 3,
              cols: 3,
            });
          }
        }
        await tx.drawer.createMany({ data: drawerData });
      }

      await tx.auditTrail.create({
        data: {
          action: 'CABINET_CREATED_IN_ZONE',
          actor: req.user?.username || 'SYSTEM',
          locationCode: location.code,
          details: `Lemari ${cabCode} dibuat di zona ${zCode} (mewarisi Produk ${zone.productCode} & ${zone.allowedOwnership})`,
          ipAddress: req.ip,
        },
      });

      return cab;
    });

    return sendSuccess(res, created, `Lemari ${cabCode} berhasil dibuat di zona ${zCode}`, 201);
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
