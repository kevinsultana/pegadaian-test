const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');

const getOutletCabinets = async (req, res) => {
  try {
    const locationId = req.user.locationId;
    const cabinets = await prisma.cabinet.findMany({
      where: { locationId },
      include: {
        slots: {
          include: {
            drawers: {
              include: {
                _count: {
                  select: {
                    items: { where: { currentStatus: { in: ['IN_HUB', 'IN_OUTLET', 'RESERVED', 'QUARANTINE'] } } },
                  },
                },
              },
            },
          },
          orderBy: { slotNumber: 'asc' },
        },
      },
      orderBy: { code: 'asc' },
    });

    const formatted = cabinets.map((c) => ({
      ...c,
      weightUtilizationPct: c.maxCabinetWeightKg > 0 ? Number(((c.currentWeightKg / c.maxCabinetWeightKg) * 100).toFixed(2)) : 0,
    }));

    return sendSuccess(res, formatted, 'Daftar lemari Hub berhasil diambil');
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal mengambil daftar lemari Hub', 500);
  }
};

const getOutletCabinetDetail = async (req, res) => {
  try {
    const { code } = req.params;
    const locationId = req.user.locationId;
    const cabinet = await prisma.cabinet.findFirst({
      where: {
        locationId,
        OR: [{ code }, { id: code }],
      },
      include: {
        slots: {
          include: {
            drawers: {
              include: {
                items: { where: { currentStatus: { in: ['IN_HUB', 'IN_OUTLET', 'RESERVED', 'QUARANTINE', 'PASSED_STAGING'] } } },
              },
            },
          },
          orderBy: { slotNumber: 'asc' },
        },
      },
    });

    if (!cabinet) return sendError(res, `Lemari Hub ${code} tidak ditemukan`, 404);
    return sendSuccess(res, cabinet, 'Detail lemari Hub berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal mengambil detail lemari Hub', 500);
  }
};

const createOutletCabinet = async (req, res) => {
  try {
    const {
      code,
      name,
      zoneCode,
      cabinetNumber,
      zoneType = 'HUB_STORAGE',
      lockedProduct,
      allowedOwnership = 'COMPANY',
      levels = 3,
    } = req.body;

    if (!code || !name || !lockedProduct) {
      return sendError(res, 'code, name, dan lockedProduct (A/B/C) wajib diisi (MD-003)', 400);
    }

    if (!['A', 'B', 'C'].includes(String(lockedProduct).toUpperCase())) {
      return sendError(res, 'lockedProduct wajib A, B, atau C', 400);
    }

    if (zoneCode?.startsWith('G') && allowedOwnership !== 'PAWN') {
      return sendError(res, 'Zona G (Agunan Gadai) hanya mengizinkan kepemilikan PAWN (MD-003)', 400);
    }
    if (zoneCode?.startsWith('N') && allowedOwnership !== 'CUSTODY') {
      return sendError(res, 'Zona N (Titipan Nasabah) hanya mengizinkan kepemilikan CUSTODY (MD-003)', 400);
    }

    const locationId = req.user.locationId;
    const warehouseCode = req.user.location?.warehouseCode || '20';

    const cabinet = await prisma.cabinet.create({
      data: {
        code: code.toUpperCase(),
        name,
        locationId,
        warehouseCode,
        zoneCode: zoneCode || null,
        cabinetNumber: cabinetNumber || null,
        zoneType,
        lockedProduct: lockedProduct.toUpperCase(),
        allowedOwnership,
        maxCabinetWeightKg: 400.0,
        maxLevelWeightKg: 80.0,
        qrCode: `QR-${code.toUpperCase()}`,
        totalSlots: Number(levels),
      },
    });

    return sendSuccess(res, cabinet, `Lemari Hub ${cabinet.code} berhasil dibuat`, 201);
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal membuat lemari Hub', 500);
  }
};

const updateOutletDrawer = async (req, res) => {
  try {
    const { drawerId } = req.params;
    const { name, capacity, rfidAntenna } = req.body;
    const updated = await prisma.drawer.update({
      where: { id: drawerId },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(capacity !== undefined ? { capacity: Number(capacity) } : {}),
        ...(rfidAntenna !== undefined ? { rfidAntenna } : {}),
      },
    });
    return sendSuccess(res, updated, 'Data bin/laci Hub diperbarui');
  } catch (err) {
    return sendError(res, 'Gagal memperbarui bin Hub', 500);
  }
};

const deleteOutletCabinet = async (req, res) => {
  try {
    const { id } = req.params;
    await prisma.cabinet.delete({ where: { id } });
    return sendSuccess(res, null, 'Lemari Hub dihapus');
  } catch (err) {
    return sendError(res, 'Gagal menghapus lemari Hub', 500);
  }
};

module.exports = {
  getOutletCabinets,
  getOutletCabinetDetail,
  createOutletCabinet,
  updateOutletDrawer,
  deleteOutletCabinet,
};
