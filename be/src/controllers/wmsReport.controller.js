const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');

const getDashboard = async (req, res) => {
  try {
    const [openPos, activeWos, boxes, items, recentLogs] = await Promise.all([
      prisma.procurementOrder.count({ where: { status: { in: ['SUBMITTED', 'APPROVED', 'PARTIAL'] } } }),
      prisma.workOrder.findMany({ where: { status: { in: ['RELEASED', 'IN_PROGRESS'] } }, orderBy: { createdAt: 'desc' }, take: 15 }),
      prisma.vaultBox.findMany({ include: { cabinet: true, items: true, seals: { where: { status: { in: ['ACTIVE', 'HOLD_ACTIVE'] } } } } }),
      prisma.item.findMany(),
      prisma.auditTrail.findMany({ orderBy: { timestamp: 'desc' }, take: 20 }),
    ]);

    const summary = {
      openProcurementOrders: openPos,
      activeWorkOrders: activeWos.length,
      vaultCompanyPcs: items.filter((i) => i.ownershipType === 'COMPANY' && i.currentStatus === 'IN_VAULT').length,
      vaultCustomerPcs: items.filter((i) => i.ownershipType === 'CUSTOMER' && i.currentStatus === 'IN_VAULT').length,
      inTransitPcs: items.filter((i) => i.currentStatus === 'IN_TRANSIT').length,
      inHubPcs: items.filter((i) => i.currentStatus === 'IN_HUB').length,
      holdOrDefectPcs: items.filter((i) => ['HOLD_QUARANTINE', 'QC_DEFECT'].includes(i.currentStatus)).length,
      releasedPcs: items.filter((i) => i.currentStatus === 'RELEASED').length,
    };

    return sendSuccess(res, { summary, activeWos, boxes, recentLogs }, 'Dashboard WMS v4.0 berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal memuat dashboard', 500);
  }
};

const getGridOccupancy2D = async (req, res) => {
  try {
    const { warehouseCode, zoneType } = req.query;
    const where = {};
    if (warehouseCode) where.warehouseCode = String(warehouseCode);
    if (zoneType) where.zoneType = String(zoneType).toUpperCase();

    const cabinets = await prisma.cabinet.findMany({
      where,
      include: {
        location: true,
        boxes: {
          where: { status: { in: ['SEALED', 'IN_VAULT', 'HOLD', 'QUARANTINE'] } },
          include: {
            customer: true,
            items: true,
            seals: { where: { status: { in: ['ACTIVE', 'HOLD_ACTIVE'] } } },
          },
        },
        items: {
          where: { currentStatus: 'IN_HUB' },
          include: { customer: true },
        },
      },
      orderBy: [{ warehouseCode: 'asc' }, { code: 'asc' }],
    });

    // Lampirkan level & binCode terbaru dari vault_boxes serta master_cabinets
    const binRows = await prisma.$queryRaw`SELECT "id", "level", "binCode" FROM "vault_boxes" WHERE "cabinetId" IS NOT NULL`;
    const binMap = new Map(binRows.map((b) => [b.id, { level: b.level, binCode: b.binCode }]));
    const enriched = cabinets.map((c) => ({
      ...c,
      boxes: (c.boxes || []).map((b) => ({
        ...b,
        level: binMap.get(b.id)?.level ?? b.level ?? null,
        binCode: binMap.get(b.id)?.binCode ?? b.binCode ?? null,
      })),
    }));

    return sendSuccess(res, enriched, 'Grid Okupansi 2D berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal memuat Grid 2D', 500);
  }
};

const getStockCard = async (req, res) => {
  try {
    const { whCode, ownershipType, customerId, brandCode, cabinetCode, startDate, endDate } = req.query;
    const where = {};
    if (whCode) where.whCode = String(whCode);
    if (ownershipType) where.ownershipType = String(ownershipType);
    if (customerId) where.customerId = String(customerId);
    if (brandCode) where.brandCode = String(brandCode).toUpperCase();
    if (cabinetCode) where.cabinetCode = String(cabinetCode).toUpperCase();
    if (startDate || endDate) {
      where.timestamp = {};
      if (startDate) where.timestamp.gte = new Date(startDate);
      if (endDate) where.timestamp.lte = new Date(endDate);
    }

    const rows = await prisma.stockCardLedger.findMany({
      where,
      orderBy: { timestamp: 'desc' },
    });

    return sendSuccess(res, rows, 'Report Stock Card Dual-Unit berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal memuat Stock Card', 500);
  }
};

const listDeliveryNotes = async (req, res) => {
  const rows = await prisma.$queryRaw`SELECT * FROM "delivery_notes" ORDER BY "createdAt" DESC`;
  return sendSuccess(res, rows, 'Daftar Surat Jalan berhasil diambil');
};

const getAuditAndTraceability = async (req, res) => {
  const { serial, whCode } = req.query;
  const [auditTrails, items, seals] = await Promise.all([
    prisma.auditTrail.findMany({ orderBy: { timestamp: 'desc' }, take: 100 }),
    prisma.item.findMany({
      where: serial ? { id: { contains: String(serial).trim().toUpperCase() } } : {},
      include: { customer: true, box: true, cabinet: true, histories: { orderBy: { timestamp: 'asc' } } },
      orderBy: { updatedAt: 'desc' },
      take: 60,
    }),
    prisma.qrSeal.findMany({ include: { box: true }, orderBy: { updatedAt: 'desc' }, take: 60 }),
  ]);

  return sendSuccess(res, { auditTrails, items, seals }, 'Audit Trail & Traceability berhasil diambil');
};

module.exports = {
  getDashboard,
  getGridOccupancy2D,
  getStockCard,
  listDeliveryNotes,
  getAuditAndTraceability,
};
