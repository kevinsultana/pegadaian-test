const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');

const getDashboard = async (req, res) => {
  try {
    const isScoped = !req.isAllOutlets && Boolean(req.outletCode);
    const woWhere = { status: { in: ['RELEASED', 'IN_PROGRESS'] } };
    if (isScoped && req.warehouseCode) woWhere.whCode = req.warehouseCode;

    const boxWhere = isScoped ? { outletCode: req.outletCode } : {};
    const itemWhere = isScoped ? { outletCode: req.outletCode } : {};
    const auditWhere = isScoped ? { outletCode: req.outletCode } : {};

    const [openPos, activeWos, boxes, items, recentLogs] = await Promise.all([
      prisma.procurementOrder.count({
        where: {
          status: { in: ['SUBMITTED', 'APPROVED', 'PARTIAL'] },
          ...(isScoped && req.warehouseCode ? { whCode: req.warehouseCode } : {}),
        },
      }),
      prisma.workOrder.findMany({ where: woWhere, orderBy: { createdAt: 'desc' }, take: 15 }),
      prisma.vaultBox.findMany({
        where: boxWhere,
        include: { cabinet: true, items: true, seals: { where: { status: { in: ['ACTIVE', 'HOLD_ACTIVE'] } } } },
      }),
      prisma.item.findMany({ where: itemWhere }),
      prisma.auditTrail.findMany({ where: auditWhere, orderBy: { timestamp: 'desc' }, take: 20 }),
    ]);

    const summary = {
      activeOutletCode: req.outletCode || 'ALL',
      activeWarehouseCode: req.warehouseCode || null,
      isAllView: Boolean(req.isAllOutlets),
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
    if (warehouseCode) {
      where.warehouseCode = String(warehouseCode);
    } else if (!req.isAllOutlets && req.warehouseCode) {
      where.warehouseCode = req.warehouseCode;
    }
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

    // Lampirkan level & binCode terbaru dari vault_boxes dan items (Hub)
    const [binRows, itemBinRows] = await Promise.all([
      prisma.$queryRaw`SELECT "id", "level", "binCode" FROM "vault_boxes" WHERE "cabinetId" IS NOT NULL`,
      prisma.$queryRaw`SELECT "id", "level", "binCode" FROM "items" WHERE "cabinetId" IS NOT NULL AND "currentStatus" = 'IN_HUB'`,
    ]);
    const binMap = new Map(binRows.map((b) => [b.id, { level: b.level, binCode: b.binCode }]));
    const itemBinMap = new Map(itemBinRows.map((it) => [it.id, { level: it.level, binCode: it.binCode }]));
    const enriched = cabinets.map((c) => ({
      ...c,
      boxes: (c.boxes || []).map((b) => ({
        ...b,
        level: binMap.get(b.id)?.level ?? b.level ?? null,
        binCode: binMap.get(b.id)?.binCode ?? b.binCode ?? null,
      })),
      items: (c.items || []).map((it) => ({
        ...it,
        level: itemBinMap.get(it.id)?.level ?? it.level ?? null,
        binCode: itemBinMap.get(it.id)?.binCode ?? it.binCode ?? null,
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
    if (whCode) {
      where.whCode = String(whCode);
    } else if (!req.isAllOutlets && req.warehouseCode) {
      where.whCode = req.warehouseCode;
    }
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
  const isScoped = !req.isAllOutlets && Boolean(req.warehouseCode);
  const [rows, etaRows] = await Promise.all([
    isScoped
      ? prisma.deliveryNote.findMany({
          where: {
            OR: [
              { whCode: req.warehouseCode },
              { origin: { contains: req.outletCode } },
              { destination: { contains: req.outletCode } },
            ],
          },
          orderBy: { createdAt: 'desc' },
        })
      : prisma.deliveryNote.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.$queryRaw`SELECT "id", "estimatedArrivalAt" FROM "delivery_notes"`,
  ]);
  const etaMap = new Map(etaRows.map((r) => [r.id, r.estimatedArrivalAt]));
  const enriched = rows.map((r) => ({
    ...r,
    estimatedArrivalAt: etaMap.get(r.id) ?? r.estimatedArrivalAt ?? null,
  }));
  return sendSuccess(res, enriched, 'Daftar Surat Jalan berhasil diambil');
};

const getAuditAndTraceability = async (req, res) => {
  const { serial } = req.query;
  const isScoped = !req.isAllOutlets && Boolean(req.outletCode);
  const itemWhere = {
    ...(serial ? { id: { contains: String(serial).trim().toUpperCase() } } : {}),
    ...(isScoped ? { outletCode: req.outletCode } : {}),
  };
  const [auditTrails, items, seals, rawWorkOrders] = await Promise.all([
    prisma.auditTrail.findMany({
      where: isScoped ? { outletCode: req.outletCode } : {},
      orderBy: { timestamp: 'desc' },
      take: 100,
    }),
    prisma.item.findMany({
      where: itemWhere,
      include: { customer: true, box: true, cabinet: true, histories: { orderBy: { timestamp: 'asc' } } },
      orderBy: { updatedAt: 'desc' },
      take: 60,
    }),
    prisma.qrSeal.findMany({ include: { box: true }, orderBy: { updatedAt: 'desc' }, take: 60 }),
    isScoped && req.warehouseCode
      ? prisma.$queryRaw`
          SELECT "id", "woNumber", "woType", "status", "whCode", "rootDocRef", "plannedAt", "executedAt", "executedBy", "createdAt", "createdBy"
          FROM "work_orders"
          WHERE "whCode" = ${String(req.warehouseCode)}
          ORDER BY "createdAt" DESC
          LIMIT 100
        `
      : prisma.$queryRaw`
          SELECT "id", "woNumber", "woType", "status", "whCode", "rootDocRef", "plannedAt", "executedAt", "executedBy", "createdAt", "createdBy"
          FROM "work_orders"
          ORDER BY "createdAt" DESC
          LIMIT 100
        `,
  ]);

  const workOrders = rawWorkOrders.map((w) => ({
    ...w,
    plannedAt: w.plannedAt || w.createdAt,
  }));
  const woMap = new Map(workOrders.map((w) => [w.woNumber, w]));
  const enrichedTrails = auditTrails.map((a) => {
    const wo = a.woNumber ? woMap.get(a.woNumber) : null;
    return {
      ...a,
      woPlannedAt: wo ? wo.plannedAt : null,
      woActualAt: wo ? wo.executedAt : null,
      woStatus: wo ? wo.status : null,
    };
  });

  return sendSuccess(res, { auditTrails: enrichedTrails, workOrders, items, seals }, 'Audit Trail & Traceability berhasil diambil');
};

module.exports = {
  getDashboard,
  getGridOccupancy2D,
  getStockCard,
  listDeliveryNotes,
  getAuditAndTraceability,
};
