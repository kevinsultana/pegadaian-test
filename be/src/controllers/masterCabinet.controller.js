const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');
const { buildCabinetQrPayload } = require('../utils/qrcode');

/**
 * Normalize binCols (array or comma string like "A,B,C") into unique uppercase labels.
 */
function parseBinCols(input) {
  const raw = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(',')
      : ['A', 'B', 'C'];
  const cleaned = [...new Set(raw.map((c) => String(c).trim().toUpperCase()).filter(Boolean))];
  return cleaned.length > 0 ? cleaned : ['A', 'B', 'C'];
}

/**
 * Normalize binRows (array, comma string "1,2,3", or integer count 3 -> [1,2,3]).
 */
function parseBinRows(input) {
  if (typeof input === 'number' || (/^\d+$/.test(String(input || '').trim()) && !String(input).includes(','))) {
    const count = Math.min(20, Math.max(1, Number(input) || 3));
    return Array.from({ length: count }, (_, i) => i + 1);
  }
  const raw = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(',')
      : [1, 2, 3];
  const cleaned = [...new Set(raw.map((r) => Number(String(r).trim())).filter((n) => Number.isInteger(n) && n > 0))];
  return cleaned.length > 0 ? cleaned : [1, 2, 3];
}

/**
 * Shared helper to create a Cabinet with its Levels (Slots) and X/Y Bins (Drawers).
 */
async function createCabinetWithRackAndBins({
  location,
  zone,
  cabinetNumber,
  name,
  description,
  levels = 5,
  binCols,
  binRows,
  capacityPerBin = 25,
  maxCabinetWeightKg = 400,
  maxLevelWeightKg = 80,
  actorUsername = 'SYSTEM',
  ipAddress = null,
}) {
  const cabNum = String(cabinetNumber || '').trim().padStart(2, '0');
  if (!/^\d{2}$/.test(cabNum)) {
    return { error: { message: 'cabinetNumber wajib 2 digit angka (contoh: 01..32)', status: 400 } };
  }

  const whCode = location.warehouseCode;
  const zCode = zone.code;
  const cabCode = `${whCode}-${zCode}-${cabNum}`;

  const existingCab = await prisma.cabinet.findUnique({ where: { code: cabCode } });
  if (existingCab) {
    return { error: { message: `Lemari ${cabCode} sudah terdaftar`, status: 409 } };
  }

  const cols = parseBinCols(binCols);
  const rows = parseBinRows(binRows);
  const lvlCount = Math.min(10, Math.max(1, Number(levels) || 5));
  const capBin = Math.max(1, Number(capacityPerBin) || 25);
  const maxCabKg = Math.max(1, Number(maxCabinetWeightKg) || 400);
  const maxLvlKg = Math.max(1, Number(maxLevelWeightKg) || 80);
  const cabName = name && name.trim() ? name.trim() : `${zone.name} - Lemari ${cabNum}`;
  const cabDesc = description && description.trim()
    ? description.trim()
    : `${cabName} (${zone.product?.brandName || zone.productCode})`;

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
        lockedProduct: zone.productCode,
        allowedOwnership: zone.allowedOwnership,
        maxCabinetWeightKg: maxCabKg,
        maxLevelWeightKg: maxLvlKg,
        currentWeightKg: 0.0,
        status: 'ACTIVE',
        qrCode: buildCabinetQrPayload(cabCode),
        totalSlots: lvlCount,
        description: cabDesc,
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
      for (const binX of cols) {
        for (const binY of rows) {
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
            maxCabinetWeightKg: maxCabKg,
            maxLevelWeightKg: maxLvlKg,
            currentWeightKg: 0.0,
            status: 'ACTIVE',
            qrCode: `QR-${displayCode}`,
            rfidAntenna: whCode !== '10' ? `ANT-${unotekCode}` : null,
            category: `Produk ${zone.productCode} - ${zone.zoneType}`,
            capacity: capBin,
            rows: rows.length,
            cols: cols.length,
          });
        }
      }
      await tx.drawer.createMany({ data: drawerData });
    }

    await tx.auditTrail.create({
      data: {
        action: 'CABINET_CREATED',
        actor: actorUsername,
        locationCode: location.code,
        details: `Lemari ${cabCode} dibuat di zona ${zCode} (${lvlCount} Level x ${cols.length * rows.length} Bin [${cols[0]}${rows[0]}..${cols[cols.length - 1]}${rows[rows.length - 1]}])`,
        ipAddress,
      },
    });

    return cab;
  });

  const fullCabinet = await prisma.cabinet.findUnique({
    where: { id: created.id },
    include: {
      location: { select: { id: true, code: true, name: true, warehouseCode: true } },
      storageZone: { select: { id: true, code: true, name: true, zoneType: true, productCode: true, allowedOwnership: true } },
      slots: {
        orderBy: { slotNumber: 'asc' },
        include: { drawers: { orderBy: [{ binX: 'asc' }, { binY: 'asc' }] } },
      },
    },
  });

  return { cabinet: fullCabinet };
}

/**
 * GET /api/master/cabinets
 */
const getAllMasterCabinets = async (req, res) => {
  try {
    const { locationId, warehouseCode, zoneCode } = req.query;
    const where = {};
    if (locationId) where.locationId = String(locationId);
    if (warehouseCode) where.warehouseCode = String(warehouseCode);
    if (zoneCode) where.zoneCode = String(zoneCode).toUpperCase();

    const cabinets = await prisma.cabinet.findMany({
      where,
      orderBy: [{ warehouseCode: 'asc' }, { code: 'asc' }],
      include: {
        location: { select: { id: true, code: true, name: true, warehouseCode: true, type: true } },
        storageZone: {
          include: { product: { select: { code: true, name: true, brandName: true } } },
        },
        slots: {
          orderBy: { slotNumber: 'asc' },
          include: {
            drawers: {
              orderBy: [{ binX: 'asc' }, { binY: 'asc' }],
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
    });

    const formatted = cabinets.map((c) => {
      let totalBins = 0;
      let totalCapacity = 0;
      let totalOccupied = 0;
      const colSet = new Set();
      const rowSet = new Set();

      c.slots.forEach((s) => {
        s.drawers.forEach((d) => {
          totalBins += 1;
          totalCapacity += d.capacity;
          totalOccupied += d._count.items;
          if (d.binX) colSet.add(d.binX);
          if (d.binY) rowSet.add(d.binY);
        });
      });

      return {
        ...c,
        totalLevels: c.slots.length,
        totalBins,
        totalCapacity,
        totalOccupied,
        binCols: [...colSet].sort(),
        binRows: [...rowSet].sort((a, b) => a - b),
      };
    });

    return sendSuccess(res, { cabinets: formatted }, 'Daftar Master Lemari berhasil diambil');
  } catch (err) {
    console.error('getAllMasterCabinets error:', err);
    return sendError(res, 'Gagal mengambil Master Lemari', 500);
  }
};

/**
 * POST /api/master/cabinets
 */
const createMasterCabinet = async (req, res) => {
  try {
    const {
      locationId,
      warehouseCode,
      zoneCode,
      cabinetNumber,
      name,
      description,
      levels = 5,
      binCols = ['A', 'B', 'C'],
      binRows = [1, 2, 3],
      capacityPerBin = 25,
      maxCabinetWeightKg = 400,
      maxLevelWeightKg = 80,
    } = req.body;

    if ((!locationId && !warehouseCode) || !zoneCode || !cabinetNumber) {
      return sendError(res, 'locationId (atau warehouseCode), zoneCode, dan cabinetNumber wajib diisi', 400);
    }

    const location = locationId
      ? await prisma.location.findUnique({ where: { id: locationId } })
      : await prisma.location.findFirst({ where: { warehouseCode: String(warehouseCode).trim() } });

    if (!location) return sendError(res, 'Lokasi Unit tidak ditemukan', 404);

    const zCode = String(zoneCode).trim().toUpperCase();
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
    return sendSuccess(res, result.cabinet, `Lemari ${result.cabinet.code} berhasil dibuat`, 201);
  } catch (err) {
    console.error('createMasterCabinet error:', err);
    return sendError(res, 'Gagal membuat Master Lemari', 500);
  }
};

/**
 * PUT /api/master/cabinets/:id
 */
const updateMasterCabinet = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, status, maxCabinetWeightKg, maxLevelWeightKg } = req.body;

    const existing = await prisma.cabinet.findUnique({ where: { id } });
    if (!existing) return sendError(res, 'Lemari tidak ditemukan', 404);

    const updated = await prisma.$transaction(async (tx) => {
      const cab = await tx.cabinet.update({
        where: { id },
        data: {
          ...(name !== undefined ? { name: name.trim() } : {}),
          ...(description !== undefined ? { description: description.trim() } : {}),
          ...(status !== undefined ? { status } : {}),
          ...(maxCabinetWeightKg !== undefined ? { maxCabinetWeightKg: Number(maxCabinetWeightKg) } : {}),
          ...(maxLevelWeightKg !== undefined ? { maxLevelWeightKg: Number(maxLevelWeightKg) } : {}),
        },
      });

      if (maxCabinetWeightKg !== undefined || maxLevelWeightKg !== undefined) {
        const slots = await tx.cabinetSlot.findMany({ where: { cabinetId: id }, select: { id: true } });
        const slotIds = slots.map((s) => s.id);
        if (slotIds.length > 0) {
          await tx.drawer.updateMany({
            where: { slotId: { in: slotIds } },
            data: {
              ...(maxCabinetWeightKg !== undefined ? { maxCabinetWeightKg: Number(maxCabinetWeightKg) } : {}),
              ...(maxLevelWeightKg !== undefined ? { maxLevelWeightKg: Number(maxLevelWeightKg) } : {}),
            },
          });
        }
      }

      return cab;
    });

    return sendSuccess(res, updated, `Lemari ${updated.code} berhasil diperbarui`);
  } catch (err) {
    console.error('updateMasterCabinet error:', err);
    return sendError(res, 'Gagal memperbarui lemari', 500);
  }
};

/**
 * DELETE /api/master/cabinets/:id
 */
const deleteMasterCabinet = async (req, res) => {
  try {
    const { id } = req.params;
    const cabinet = await prisma.cabinet.findUnique({
      where: { id },
      include: {
        location: { select: { code: true } },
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
    });

    if (!cabinet) return sendError(res, 'Lemari tidak ditemukan', 404);

    let activeItems = 0;
    const drawerIds = [];
    cabinet.slots.forEach((s) => s.drawers.forEach((d) => {
      activeItems += d._count.items;
      drawerIds.push(d.id);
    }));

    if (activeItems > 0) {
      return sendError(res, `Lemari ${cabinet.code} masih berisi ${activeItems} item aktif dan tidak dapat dihapus`, 400);
    }

    await prisma.$transaction(async (tx) => {
      if (drawerIds.length > 0) {
        await tx.drawer.deleteMany({ where: { id: { in: drawerIds } } });
      }
      await tx.cabinetSlot.deleteMany({ where: { cabinetId: id } });
      await tx.cabinet.delete({ where: { id } });
      await tx.auditTrail.create({
        data: {
          action: 'CABINET_DELETED',
          actor: req.user?.username || 'SYSTEM',
          locationCode: cabinet.location?.code || cabinet.warehouseCode || 'SYSTEM',
          details: `Lemari ${cabinet.code} dihapus dari Master Lemari`,
          ipAddress: req.ip,
        },
      });
    });

    return sendSuccess(res, null, `Lemari ${cabinet.code} berhasil dihapus`);
  } catch (err) {
    console.error('deleteMasterCabinet error:', err);
    return sendError(res, 'Gagal menghapus lemari (kemungkinan masih memiliki riwayat transaksi)', 400);
  }
};

module.exports = {
  createCabinetWithRackAndBins,
  getAllMasterCabinets,
  createMasterCabinet,
  updateMasterCabinet,
  deleteMasterCabinet,
};
