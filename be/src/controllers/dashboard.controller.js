const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');

const DEFAULT_GOLD_PRICE_PER_GRAM = 1500000;

/**
 * DSB-U-009: Dashboard Monitoring Work Order
 */
const getWorkOrderMonitoring = async (req, res) => {
  try {
    const where = { ...(req.rlsFilter || {}) };
    const [wos, unusedWods, lateWods] = await Promise.all([
      prisma.workOrder.findMany({ where, select: { woType: true, status: true, isEmergency: true, createdAt: true } }),
      prisma.emergencyWoRegister.count({ where: { status: 'UNUSED' } }),
      prisma.emergencyWoRegister.count({ where: { isLateBackEntry: true } }),
    ]);

    const byStatus = {};
    const byType = {};
    for (const w of wos) {
      byStatus[w.status] = (byStatus[w.status] || 0) + 1;
      byType[w.woType] = (byType[w.woType] || 0) + 1;
    }

    return sendSuccess(
      res,
      {
        totalWorkOrders: wos.length,
        byStatus,
        byType,
        pendingApprovalCount: (byStatus.SUBMITTED || 0) + (byStatus.VERIFIED || 0),
        expiredCount: byStatus.EXPIRED || 0,
        suspendedCount: byStatus.SUSPENDED || 0,
        unusedWodCount: unusedWods,
        lateBackEntryCount: lateWods,
      },
      'Dashboard Monitoring Work Order berhasil diambil'
    );
  } catch (err) {
    return sendError(res, 'Gagal mengambil monitoring Work Order', 500);
  }
};

/**
 * DSB-U-002: Dashboard Digital Twin Layout Vault 2D/3D
 */
const getVaultDigitalTwin = async (req, res) => {
  try {
    const requestedWh = req.query.warehouseCode ? String(req.query.warehouseCode).trim() : null;
    const requestedZone = req.query.zoneCode ? String(req.query.zoneCode).trim().toUpperCase() : null;

    const locationsWhere = { isVirtual: false };
    if (req.rlsFilter?.locationId) {
      locationsWhere.id = req.rlsFilter.locationId;
    }

    const locations = await prisma.location.findMany({
      where: locationsWhere,
      select: { id: true, code: true, warehouseCode: true, name: true, type: true },
      orderBy: [{ warehouseCode: 'asc' }, { code: 'asc' }],
    });

    const warehouseCode = requestedWh || req.user.location?.warehouseCode || locations[0]?.warehouseCode || '10';
    if (req.rlsFilter?.locationId && req.user.location?.warehouseCode && req.user.location.warehouseCode !== warehouseCode) {
      return sendError(res, 'Akses ditolak (RLS): Tidak dapat melihat layout gudang lain', 403);
    }

    const [zones, cabinets] = await Promise.all([
      prisma.storageZone.findMany({
        where: { warehouseCode },
        include: { product: { select: { code: true, name: true, brandName: true } } },
        orderBy: { code: 'asc' },
      }),
      prisma.cabinet.findMany({
        where: {
          warehouseCode,
          ...(requestedZone ? { zoneCode: requestedZone } : {}),
        },
        include: {
          storageZone: {
            include: { product: { select: { code: true, name: true, brandName: true } } },
          },
          slots: {
            orderBy: { slotNumber: 'asc' },
            include: {
              drawers: {
                orderBy: [{ binX: 'asc' }, { binY: 'asc' }],
                include: {
                  items: {
                    where: { currentStatus: { in: ['IN_VAULT', 'IN_HO', 'IN_HUB', 'RESERVED', 'QUARANTINE', 'PASSED_STAGING'] } },
                    select: { id: true, skuCode: true, productCode: true, weight: true, ownershipType: true, qcStatus: true, currentStatus: true },
                  },
                },
              },
            },
          },
        },
        orderBy: { code: 'asc' },
      }),
    ]);

    const layout = cabinets.map((c) => {
      const utilPct = c.maxCabinetWeightKg > 0 ? Number(((c.currentWeightKg / c.maxCabinetWeightKg) * 100).toFixed(2)) : 0;
      let colorStatus = 'GREEN';
      if (c.isFrozen) colorStatus = 'BLUE_FROZEN';
      else if (c.zoneType === 'QUARANTINE') colorStatus = 'PURPLE_QUARANTINE';
      else if (utilPct >= 80) colorStatus = 'RED_OVER_THRESHOLD';
      else if (utilPct >= 60) colorStatus = 'AMBER_MEDIUM';

      const colSet = new Set();
      const rowSet = new Set();
      let totalBins = 0;

      c.slots.forEach((s) => {
        s.drawers.forEach((d) => {
          totalBins += 1;
          if (d.binX) colSet.add(d.binX);
          if (d.binY) rowSet.add(d.binY);
        });
      });

      const colLabels = [...colSet].sort();
      const rowLabels = [...rowSet].sort((a, b) => a - b);

      return {
        id: c.id,
        code: c.code,
        name: c.name,
        warehouseCode: c.warehouseCode,
        zoneCode: c.zoneCode,
        zoneType: c.zoneType,
        lockedProduct: c.lockedProduct,
        brandName: c.storageZone?.product?.brandName || null,
        allowedOwnership: c.allowedOwnership,
        currentWeightKg: c.currentWeightKg,
        maxCabinetWeightKg: c.maxCabinetWeightKg,
        utilizationPct: utilPct,
        colorStatus,
        isFrozen: c.isFrozen,
        posX: c.posX,
        posY: c.posY,
        posZ: c.posZ,
        totalLevels: c.slots.length,
        colsCount: colLabels.length,
        colLabels,
        rowsCount: rowLabels.length,
        rowLabels,
        totalBins,
        levels: c.slots.map((s) => ({
          level: s.slotNumber,
          bins: s.drawers.map((d) => ({
            id: d.id,
            code: d.code,
            unotekCode: d.unotekCode,
            binX: d.binX,
            binY: d.binY,
            isFrozen: d.isFrozen,
            currentWeightKg: d.currentWeightKg,
            maxLevelWeightKg: d.maxLevelWeightKg,
            itemCount: d.items.length,
            capacity: d.capacity,
            items: d.items,
          })),
        })),
      };
    });

    return sendSuccess(
      res,
      {
        warehouseCode,
        zoneCode: requestedZone,
        locations,
        zones,
        cabinets: layout,
      },
      'Data Digital Twin Layout berhasil diambil'
    );
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal mengambil Digital Twin Layout', 500);
  }
};

/**
 * DSB-M-001 & DSB-T-003: Dashboard Manajemen Konsolidasi (diblokir untuk user unit Hub)
 */
const getManagementOverview = async (req, res) => {
  try {
    if (req.rlsFilter?.locationId) {
      return sendError(res, 'Akses ditolak (DSB-T-003): Dashboard Manajemen hanya untuk kantor pusat / Direksi / Pengawas', 403);
    }

    const [items, closedOpnames, sodViolations] = await Promise.all([
      prisma.item.findMany({
        where: { currentStatus: { in: ['IN_VAULT', 'IN_HO', 'IN_HUB', 'IN_OUTLET', 'IN_TRANSIT', 'RESERVED', 'QUARANTINE'] } },
        select: { productCode: true, ownershipType: true, weight: true },
      }),
      prisma.stockOpnamePlan.count({ where: { status: 'CLOSED' } }),
      prisma.auditTrail.count({ where: { action: 'SECURITY_VIOLATION_SOD' } }),
    ]);

    let companyGrams = 0;
    let offBalanceGrams = 0;
    for (const it of items) {
      if (it.ownershipType === 'COMPANY') companyGrams += it.weight;
      else offBalanceGrams += it.weight;
    }

    return sendSuccess(
      res,
      {
        companyWeightGrams: companyGrams,
        companyValuationIdr: companyGrams * DEFAULT_GOLD_PRICE_PER_GRAM,
        offBalanceWeightGrams: offBalanceGrams,
        totalActivePieces: items.length,
        closedOpnamesCount: closedOpnames,
        sodViolationCount: sodViolations,
      },
      'Executive Overview berhasil diambil'
    );
  } catch (err) {
    return sendError(res, 'Gagal mengambil Executive Overview', 500);
  }
};

module.exports = {
  getWorkOrderMonitoring,
  getVaultDigitalTwin,
  getManagementOverview,
};
