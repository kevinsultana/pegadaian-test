const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');

const DEFAULT_GOLD_PRICE_PER_GRAM = 1500000;

function buildWatermark(user) {
  return {
    printedBy: user?.username || 'SYSTEM',
    printedByName: user?.fullName || 'System',
    printedAt: new Date().toISOString(),
    watermarkText: `${user?.username || 'SYSTEM'} | ${new Date().toISOString()}`,
  };
}

/**
 * RPT-WO-001: Register Work Order
 */
const getWorkOrderRegister = async (req, res) => {
  try {
    const { woType, status, warehouseCode } = req.query;
    const where = { ...(req.rlsFilter || {}) };
    if (woType) where.woType = woType;
    if (status) where.status = status;
    if (warehouseCode) where.warehouseCode = warehouseCode;

    const orders = await prisma.workOrder.findMany({
      where,
      include: {
        location: { select: { code: true, name: true } },
        signatures: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    return sendSuccess(
      res,
      { rows: orders, watermark: buildWatermark(req.user) },
      'Register Work Order berhasil diambil'
    );
  } catch (err) {
    return sendError(res, 'Gagal mengambil Register Work Order', 500);
  }
};

/**
 * RPT-WO-002: Laporan WO Darurat (WOD) & Back-entry
 */
const getEmergencyWoReport = async (req, res) => {
  try {
    const { warehouseCode, status } = req.query;
    const where = {};
    if (req.rlsFilter?.locationId && req.user.location?.warehouseCode) {
      where.warehouseCode = req.user.location.warehouseCode;
    } else if (warehouseCode) {
      where.warehouseCode = warehouseCode;
    }
    if (status) where.status = status;

    const rows = await prisma.emergencyWoRegister.findMany({
      where,
      include: { workOrder: true },
      orderBy: { wodNumber: 'asc' },
    });

    return sendSuccess(
      res,
      { rows, watermark: buildWatermark(req.user) },
      'Laporan WO Darurat berhasil diambil'
    );
  } catch (err) {
    return sendError(res, 'Gagal mengambil laporan WO Darurat', 500);
  }
};

/**
 * RPT-QC-002: Laporan Karantina, Defect & Pengambilan oleh Produsen
 */
const getQuarantineDefectReport = async (req, res) => {
  try {
    const items = await prisma.item.findMany({
      where: {
        OR: [{ qcStatus: 'DEFECT' }, { currentStatus: 'QUARANTINE' }, { ownershipType: 'VENDOR_DEFECT' }],
      },
      include: {
        drawer: { include: { slot: { include: { cabinet: true } } } },
        workOrderItems: { include: { workOrder: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const now = Date.now();
    const rows = items.map((it) => ({
      serial: it.id,
      productCode: it.productCode,
      skuCode: it.skuCode,
      nominalWeight: it.weight,
      actualWeight: it.actualWeight,
      actualPurity: it.actualPurity,
      ownershipType: it.ownershipType,
      locationCode: it.drawer?.code || it.slotPosition || '-',
      quarantineAgeDays: Math.floor((now - new Date(it.updatedAt).getTime()) / (1000 * 60 * 60 * 24)),
      dfrWo: it.workOrderItems.find((w) => w.workOrder.woType === 'WO_DFR')?.workOrder || null,
    }));

    return sendSuccess(res, { rows, watermark: buildWatermark(req.user) }, 'Laporan Karantina & Defect berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal mengambil laporan Karantina & Defect', 500);
  }
};

/**
 * RPT-VO-006: Laporan Utilisasi Kapasitas & Distribusi Beban Lemari Vault
 */
const getCabinetLoadReport = async (req, res) => {
  try {
    const where = { ...(req.rlsFilter || {}) };
    if (req.query.productCode) where.lockedProduct = req.query.productCode.toUpperCase();

    const cabinets = await prisma.cabinet.findMany({
      where,
      include: {
        location: { select: { code: true, warehouseCode: true } },
        slots: { include: { drawers: true } },
      },
      orderBy: { code: 'asc' },
    });

    const rows = cabinets.map((c) => {
      const utilPct = c.maxCabinetWeightKg > 0 ? Number(((c.currentWeightKg / c.maxCabinetWeightKg) * 100).toFixed(2)) : 0;
      return {
        code: c.code,
        name: c.name,
        warehouseCode: c.warehouseCode,
        zoneType: c.zoneType,
        lockedProduct: c.lockedProduct,
        currentWeightKg: c.currentWeightKg,
        maxCabinetWeightKg: c.maxCabinetWeightKg,
        utilizationPct: utilPct,
        isOverThreshold80: utilPct >= 80,
        isFrozen: c.isFrozen,
      };
    });

    return sendSuccess(res, { rows, watermark: buildWatermark(req.user) }, 'Laporan distribusi beban lemari berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal mengambil laporan distribusi beban lemari', 500);
  }
};

/**
 * RPT-VO-001 & RPT-HO-001: Posisi Stok per Kepemilikan
 */
const getStockPositionByOwnership = async (req, res) => {
  try {
    const where = {
      currentStatus: { in: ['IN_VAULT', 'IN_HO', 'IN_HUB', 'IN_OUTLET', 'RESERVED', 'QUARANTINE', 'PASSED_STAGING'] },
    };
    if (req.rlsFilter?.locationId) {
      where.drawer = { slot: { cabinet: { locationId: req.rlsFilter.locationId } } };
    }

    const items = await prisma.item.findMany({
      where,
      include: { drawer: { include: { slot: { include: { cabinet: { include: { location: true } } } } } } },
    });

    const summary = {};
    for (const it of items) {
      const key = `${it.drawer?.slot?.cabinet?.location?.code || 'TRANSIT'}|${it.productCode || '-'}|${it.ownershipType}`;
      if (!summary[key]) {
        summary[key] = {
          locationCode: it.drawer?.slot?.cabinet?.location?.code || 'TRANSIT',
          productCode: it.productCode || '-',
          ownershipType: it.ownershipType,
          pieces: 0,
          totalWeightGrams: 0,
          valuationIdr: 0,
        };
      }
      summary[key].pieces++;
      summary[key].totalWeightGrams += it.weight;
      if (it.ownershipType === 'COMPANY') {
        summary[key].valuationIdr += it.weight * DEFAULT_GOLD_PRICE_PER_GRAM;
      }
    }

    return sendSuccess(
      res,
      { rows: Object.values(summary), watermark: buildWatermark(req.user) },
      'Laporan posisi stok per kepemilikan berhasil diambil'
    );
  } catch (err) {
    return sendError(res, 'Gagal mengambil laporan posisi stok', 500);
  }
};

/**
 * RPT-HO-002: Laporan Rekonsiliasi Harian Hub (Opening/EOD)
 */
const getHubEodReconciliation = async (req, res) => {
  try {
    const locationId = req.rlsFilter?.locationId || req.query.locationId || req.user.locationId;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const [workOrdersToday, salesToday, currentHubStock] = await Promise.all([
      prisma.workOrder.findMany({
        where: { locationId, createdAt: { gte: todayStart } },
        select: { woNumber: true, woType: true, status: true, totalPieces: true, totalWeightGrams: true },
      }),
      prisma.customerSale.findMany({
        where: { outletLocationId: locationId, soldAt: { gte: todayStart } },
      }),
      prisma.item.count({
        where: {
          drawer: { slot: { cabinet: { locationId } } },
          currentStatus: { in: ['IN_HUB', 'IN_OUTLET'] },
        },
      }),
    ]);

    return sendSuccess(
      res,
      {
        date: todayStart.toISOString().slice(0, 10),
        currentHubStockPieces: currentHubStock,
        workOrdersToday,
        salesTodayCount: salesToday.length,
        watermark: buildWatermark(req.user),
      },
      'Laporan rekonsiliasi EOD Hub berhasil diambil'
    );
  } catch (err) {
    return sendError(res, 'Gagal mengambil rekonsiliasi EOD Hub', 500);
  }
};

/**
 * RPT-FA-001 & RPT-FA-002: Laporan Valuasi Persediaan GL (Hanya COMPANY)
 */
const getGlValuationReport = async (req, res) => {
  try {
    const companyItems = await prisma.item.findMany({
      where: {
        ownershipType: 'COMPANY',
        currentStatus: { in: ['IN_VAULT', 'IN_HO', 'IN_HUB', 'IN_OUTLET', 'IN_TRANSIT', 'RESERVED', 'PASSED_STAGING'] },
      },
      include: { drawer: { include: { slot: { include: { cabinet: { include: { location: true } } } } } } },
    });

    const totalWeightGrams = companyItems.reduce((s, i) => s + i.weight, 0);
    const totalValuationIdr = totalWeightGrams * DEFAULT_GOLD_PRICE_PER_GRAM;

    return sendSuccess(
      res,
      {
        totalPieces: companyItems.length,
        totalWeightGrams,
        totalValuationIdr,
        note: 'Agunan Gadai (PAWN), Titipan (CUSTODY), dan Defect Produsen (VENDOR_DEFECT) dikecualikan dari valuasi GL.',
        watermark: buildWatermark(req.user),
      },
      'Laporan valuasi persediaan GL berhasil diambil'
    );
  } catch (err) {
    return sendError(res, 'Gagal mengambil laporan valuasi GL', 500);
  }
};

/**
 * RPT-GN-003: Ekspor Laporan Ber-Watermark (CSV/JSON) + Log AuditTrail
 */
const exportReport = async (req, res) => {
  try {
    const { reportType = 'WO_REGISTER', format = 'JSON' } = req.query;
    const watermark = buildWatermark(req.user);

    await prisma.auditTrail.create({
      data: {
        action: 'REPORT_EXPORTED',
        actor: req.user.username,
        locationCode: req.user.location?.code || 'CENTRAL',
        details: `Ekspor laporan ${reportType} format ${format} | Watermark: ${watermark.watermarkText}`,
        ipAddress: req.ip,
      },
    });

    return sendSuccess(res, { reportType, format, watermark }, `Ekspor laporan ${reportType} tercatat dengan watermark`);
  } catch (err) {
    return sendError(res, 'Gagal mengekspor laporan', 500);
  }
};

module.exports = {
  getWorkOrderRegister,
  getEmergencyWoReport,
  getQuarantineDefectReport,
  getCabinetLoadReport,
  getStockPositionByOwnership,
  getHubEodReconciliation,
  getGlValuationReport,
  exportReport,
};
