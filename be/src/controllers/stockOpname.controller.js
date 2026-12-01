const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');

const ADJUSTMENT_TIER_LIMIT_IDR = 50000000; // Rp 50 Juta (SOA-001)

const listPlans = async (req, res) => {
  try {
    const where = { ...(req.rlsFilter || {}) };
    const plans = await prisma.stockOpnamePlan.findMany({
      where,
      include: {
        location: { select: { id: true, code: true, name: true, warehouseCode: true } },
        _count: { select: { snapshots: true, counts: true, adjustments: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return sendSuccess(res, plans, 'Daftar rencana Stock Opname berhasil diambil');
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal mengambil daftar Stock Opname', 500);
  }
};

const getPlanById = async (req, res) => {
  try {
    const { id } = req.params;
    const plan = await prisma.stockOpnamePlan.findFirst({
      where: { OR: [{ id }, { planNumber: id }] },
      include: {
        location: true,
        counts: { orderBy: { countedAt: 'desc' } },
        adjustments: { orderBy: { createdAt: 'desc' } },
        snapshots: true,
      },
    });
    if (!plan) return sendError(res, 'Rencana Stock Opname tidak ditemukan', 404);

    if (req.rlsFilter?.locationId && plan.locationId !== req.rlsFilter.locationId) {
      return sendError(res, 'Akses ditolak (RLS): Opname milik gudang lain', 403);
    }

    // Blind Count (SOC-002): sembunyikan snapshot saldo sistem untuk petugas hitung
    const isBlindHidden =
      plan.isBlindCount &&
      ['IN_PROGRESS', 'COUNTING_DONE', 'RECOUNTING'].includes(plan.status) &&
      !['INVENTORY_CONTROLLER', 'KEPALA_VAULT', 'KEPALA_HUB', 'INTERNAL_AUDITOR', 'SUPER_ADMIN'].includes(req.user.role);

    const payload = {
      ...plan,
      snapshots: isBlindHidden ? [] : plan.snapshots,
      blindCountActive: isBlindHidden,
    };

    return sendSuccess(res, payload, 'Detail Stock Opname berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal mengambil detail Stock Opname', 500);
  }
};

const createPlan = async (req, res) => {
  try {
    const {
      locationId: bodyLocId,
      warehouseCode: bodyWhCode,
      method = 'FULL',
      isBlindCount = true,
      scopeZones = [],
      scopeProducts = ['A', 'B', 'C'],
      cutoffAt,
      notes,
    } = req.body;

    if (!['FULL', 'CYCLE_ABC', 'SURPRISE', 'EXCEPTION'].includes(method)) {
      return sendError(res, 'Metode opname wajib FULL, CYCLE_ABC, SURPRISE, atau EXCEPTION', 400);
    }

    const locationId = bodyLocId || req.user.locationId;
    const location = await prisma.location.findUnique({ where: { id: locationId } });
    if (!location) return sendError(res, 'Lokasi gudang tidak ditemukan', 404);
    const warehouseCode = bodyWhCode || location.warehouseCode || '10';

    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prefix = `SO-${warehouseCode}-${ym}`;
    const countExisting = await prisma.stockOpnamePlan.count({ where: { planNumber: { startsWith: prefix } } });
    const planNumber = countExisting === 0 ? prefix : `${prefix}-${String(countExisting + 1).padStart(2, '0')}`;

    const plan = await prisma.$transaction(async (tx) => {
      const created = await tx.stockOpnamePlan.create({
        data: {
          planNumber,
          warehouseCode,
          locationId: location.id,
          method,
          status: method === 'SURPRISE' ? 'APPROVED' : 'DRAFT',
          isBlindCount: Boolean(isBlindCount),
          scopeZones,
          scopeProducts,
          cutoffAt: cutoffAt ? new Date(cutoffAt) : now,
          makerId: req.user.id,
          auditorId: req.user.role === 'INTERNAL_AUDITOR' ? req.user.id : null,
          notes: notes || null,
        },
      });

      await tx.auditTrail.create({
        data: {
          action: 'OPNAME_PLAN_CREATED',
          actor: req.user.username,
          locationCode: location.code,
          details: `Rencana Stock Opname ${planNumber} (${method}) dibuat${method === 'SURPRISE' ? ' [SURPRISE - tanpa notifikasi dini]' : ''}`,
          ipAddress: req.ip,
        },
      });
      return created;
    });

    return sendSuccess(res, plan, `Rencana Stock Opname ${plan.planNumber} berhasil dibuat`, 201);
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal membuat rencana Stock Opname', 500);
  }
};

const approvePlan = async (req, res) => {
  try {
    const { id } = req.params;
    const plan = await prisma.stockOpnamePlan.findUnique({ where: { id } });
    if (!plan) return sendError(res, 'Rencana opname tidak ditemukan', 404);
    if (plan.makerId === req.user.id && req.user.role !== 'SUPER_ADMIN') {
      return sendError(res, 'Pelanggaran SoD: Pembuat rencana opname tidak boleh menyetujui sendiri', 403);
    }
    const updated = await prisma.stockOpnamePlan.update({
      where: { id },
      data: { status: 'APPROVED', approverId: req.user.id },
    });
    return sendSuccess(res, updated, `Rencana opname ${updated.planNumber} disetujui`);
  } catch (err) {
    return sendError(res, 'Gagal menyetujui rencana opname', 500);
  }
};

/**
 * Cut-Off, Freeze Lokasi & Tangguhkan WO Terbuka (SOF-001..SOF-004)
 */
const startFreezeAndSnapshot = async (req, res) => {
  try {
    const { id } = req.params;
    const plan = await prisma.stockOpnamePlan.findUnique({ where: { id } });
    if (!plan) return sendError(res, 'Rencana opname tidak ditemukan', 404);
    if (!['APPROVED', 'DRAFT'].includes(plan.status)) {
      return sendError(res, `Opname berstatus ${plan.status} tidak dapat memulai freeze`, 400);
    }

    const result = await prisma.$transaction(async (tx) => {
      // 1. Freeze seluruh lemari & laci di gudang target
      const cabinetWhere = {
        locationId: plan.locationId,
        ...(plan.scopeProducts.length > 0 ? { lockedProduct: { in: plan.scopeProducts } } : {}),
      };
      const cabinets = await tx.cabinet.findMany({ where: cabinetWhere, select: { id: true } });
      const cabIds = cabinets.map((c) => c.id);

      await tx.cabinet.updateMany({ where: { id: { in: cabIds } }, data: { isFrozen: true } });
      await tx.drawer.updateMany({
        where: { slot: { cabinetId: { in: cabIds } } },
        data: { isFrozen: true },
      });

      // 2. Tangguhkan WO terbuka di lokasi tersebut (SOF-004)
      const suspendedWos = await tx.workOrder.updateMany({
        where: {
          locationId: plan.locationId,
          status: { in: ['SUBMITTED', 'VERIFIED', 'APPROVED'] },
        },
        data: { status: 'SUSPENDED' },
      });

      // 3. Snapshot saldo sistem (read-only)
      const items = await tx.item.findMany({
        where: {
          drawer: { slot: { cabinetId: { in: cabIds } } },
          currentStatus: { in: ['IN_VAULT', 'IN_HO', 'IN_HUB', 'IN_OUTLET', 'RESERVED', 'QUARANTINE', 'PASSED_STAGING'] },
        },
        include: { drawer: true },
      });

      if (items.length > 0) {
        await tx.stockOpnameSnapshot.createMany({
          data: items.map((it) => ({
            planId: plan.id,
            itemId: it.id,
            qrCode: it.qrCode,
            rfidTag: it.rfidTag,
            productCode: it.productCode || 'A',
            skuCode: it.skuCode || it.brand,
            ownershipType: it.ownershipType,
            drawerCode: it.drawer?.code || it.slotPosition || '-',
            weightGrams: it.weight,
            valuationIdr: it.ownershipType === 'COMPANY' ? it.weight * 1500000 : 0,
            itemStatus: it.currentStatus,
          })),
          skipDuplicates: true,
        });
      }

      const updatedPlan = await tx.stockOpnamePlan.update({
        where: { id: plan.id },
        data: { status: 'IN_PROGRESS', cutoffAt: new Date() },
      });

      await tx.auditTrail.create({
        data: {
          action: 'OPNAME_FREEZE_SNAPSHOT',
          actor: req.user.username,
          locationCode: plan.warehouseCode,
          details: `Freeze & Cut-off ${plan.planNumber}: ${cabIds.length} lemari di-freeze, ${suspendedWos.count} WO ditangguhkan, ${items.length} serial di-snapshot.`,
          ipAddress: req.ip,
        },
      });

      return {
        plan: updatedPlan,
        frozenCabinets: cabIds.length,
        suspendedWorkOrders: suspendedWos.count,
        snapshotItems: items.length,
      };
    });

    return sendSuccess(res, result, `Freeze & Snapshot ${plan.planNumber} aktif`);
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal memulai freeze & snapshot opname', 500);
  }
};

/**
 * Input Counting (SOC-001..SOC-009 & SOV-002):
 * - Blind Count: tidak membocorkan saldo sistem
 * - Recount (countRound >= 2): wajib petugas berbeda dari hitungan sebelumnya (SOV-002)
 * - Deteksi otomatis MATCH, MISPLACED (SOC-008), atau SEGREGATION_BREACH (SOC-009)
 */
const recordCount = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      drawerCode,
      itemId,
      countRound = 1,
      scanMethod = 'QR',
      actualWeight,
      deviceId,
      photoUrl,
      notes,
    } = req.body;

    if (!drawerCode || !itemId) {
      return sendError(res, 'drawerCode dan itemId wajib diisi', 400);
    }

    const plan = await prisma.stockOpnamePlan.findUnique({ where: { id } });
    if (!plan) return sendError(res, 'Rencana opname tidak ditemukan', 404);
    if (!['IN_PROGRESS', 'RECOUNTING'].includes(plan.status)) {
      return sendError(res, `Opname berstatus ${plan.status}, tidak dapat menerima input counting`, 400);
    }

    // Recount validation (SOV-002): wajib oleh tim/petugas berbeda
    if (Number(countRound) > 1) {
      const prevCount = await prisma.stockOpnameCount.findFirst({
        where: { planId: id, drawerCode, countRound: 1 },
      });
      if (prevCount && prevCount.countedBy === req.user.username && req.user.role !== 'SUPER_ADMIN') {
        return sendError(
          res,
          'Pelanggaran SoD Recount (SOV-002): Recount wajib dilakukan oleh petugas/tim yang berbeda dari penghitung pertama',
          403
        );
      }
    }

    const [snapshot, scannedDrawer, dbItem] = await Promise.all([
      prisma.stockOpnameSnapshot.findUnique({ where: { planId_itemId: { planId: id, itemId } } }),
      prisma.drawer.findFirst({
        where: { OR: [{ code: drawerCode }, { unotekCode: drawerCode }] },
        include: { slot: { include: { cabinet: true } } },
      }),
      prisma.item.findUnique({ where: { id: itemId } }),
    ]);

    let varianceType = 'MATCH';
    if (!snapshot) {
      varianceType = 'SURPLUS';
    } else if (scannedDrawer?.lockedProduct && snapshot.productCode !== scannedDrawer.lockedProduct) {
      varianceType = 'SEGREGATION_BREACH'; // SOC-009
    } else if (snapshot.drawerCode !== (scannedDrawer?.code || drawerCode)) {
      varianceType = 'MISPLACED'; // SOC-008
    }

    const countRecord = await prisma.$transaction(async (tx) => {
      const created = await tx.stockOpnameCount.create({
        data: {
          planId: id,
          drawerCode: scannedDrawer?.code || drawerCode,
          itemId,
          countedBy: req.user.username,
          countRound: Number(countRound),
          scanMethod,
          actualWeight: actualWeight ? Number(actualWeight) : dbItem?.weight || null,
          varianceType,
          deviceId: deviceId || null,
          photoUrl: photoUrl || null,
          notes: notes || null,
        },
      });

      if (varianceType === 'SEGREGATION_BREACH') {
        await tx.auditTrail.create({
          data: {
            action: 'OPNAME_SEGREGATION_BREACH',
            actor: req.user.username,
            locationCode: plan.warehouseCode,
            details: `Pelanggaran Segregasi (SOC-009): Serial ${itemId} (Produk ${snapshot?.productCode}) ditemukan di lemari Produk ${scannedDrawer?.lockedProduct} (${drawerCode})`,
            ipAddress: req.ip,
          },
        });
      }

      return created;
    });

    return sendSuccess(
      res,
      {
        id: countRecord.id,
        drawerCode: countRecord.drawerCode,
        itemId: countRecord.itemId,
        countRound: countRecord.countRound,
        varianceType: plan.isBlindCount ? 'RECORDED' : varianceType,
      },
      `Serial ${itemId} berhasil dicatat pada ${countRecord.drawerCode}`
    );
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal mencatat hasil counting', 500);
  }
};

/**
 * Analisis Selisih / Variance (SOV-001)
 */
const analyzeVariance = async (req, res) => {
  try {
    const { id } = req.params;
    const [snapshots, counts] = await Promise.all([
      prisma.stockOpnameSnapshot.findMany({ where: { planId: id } }),
      prisma.stockOpnameCount.findMany({ where: { planId: id } }),
    ]);

    const countedMap = new Map();
    for (const c of counts) {
      countedMap.set(c.itemId, c);
    }

    const missing = snapshots.filter((s) => !countedMap.has(s.itemId));
    const misplaced = counts.filter((c) => c.varianceType === 'MISPLACED');
    const segregationBreaches = counts.filter((c) => c.varianceType === 'SEGREGATION_BREACH');
    const surplus = counts.filter((c) => c.varianceType === 'SURPLUS');

    return sendSuccess(
      res,
      {
        totalSnapshot: snapshots.length,
        totalCountedUnique: countedMap.size,
        missing,
        misplaced,
        segregationBreaches,
        surplus,
      },
      'Analisis selisih Stock Opname berhasil dihitung'
    );
  } catch (err) {
    return sendError(res, 'Gagal menganalisis selisih opname', 500);
  }
};

/**
 * Buat Usulan Adjustment (SOV-004 & SOA-001): wajib Root Cause Analysis
 */
const createAdjustment = async (req, res) => {
  try {
    const { id } = req.params;
    const { itemId, varianceType, amountIdr = 0, rootCauseCategory, rootCauseDetails, evidenceUrl } = req.body;

    if (!rootCauseCategory || !rootCauseDetails) {
      return sendError(res, 'Analisis akar masalah (rootCauseCategory & rootCauseDetails) wajib diisi sebelum adjustment (SOV-004)', 400);
    }

    const adjNum = `ADJ-${Date.now()}`;
    const requiresDirector = Number(amountIdr) > ADJUSTMENT_TIER_LIMIT_IDR;

    const adj = await prisma.stockOpnameAdjustment.create({
      data: {
        planId: id,
        adjustmentNumber: adjNum,
        itemId: itemId || null,
        varianceType: varianceType || 'MISSING',
        amountIdr: Number(amountIdr),
        rootCauseCategory,
        rootCauseDetails,
        evidenceUrl: evidenceUrl || null,
        status: 'PENDING',
        makerId: req.user.id,
      },
    });

    return sendSuccess(
      res,
      { ...adj, approvalTier: requiresDirector ? 'DIREKTUR_KEUANGAN' : 'KEPALA_UNIT' },
      `Usulan adjustment ${adjNum} dibuat (Routing: ${requiresDirector ? 'Direktur (> Rp 50 jt)' : 'Kepala Vault/Hub'})`,
      201
    );
  } catch (err) {
    return sendError(res, 'Gagal membuat adjustment opname', 500);
  }
};

/**
 * Approval Adjustment dengan SoD (SOA-003)
 */
const approveAdjustment = async (req, res) => {
  try {
    const { adjId } = req.params;
    const adj = await prisma.stockOpnameAdjustment.findUnique({ where: { id: adjId } });
    if (!adj) return sendError(res, 'Dokumen adjustment tidak ditemukan', 404);

    if (adj.makerId === req.user.id && req.user.role !== 'SUPER_ADMIN') {
      return sendError(res, 'Pelanggaran SoD (SOA-003): Pembuat adjustment tidak dapat menyetujui adjustment sendiri', 403);
    }

    const updated = await prisma.stockOpnameAdjustment.update({
      where: { id: adjId },
      data: { status: 'POSTED', approverId: req.user.id, approvedAt: new Date(), postedAt: new Date() },
    });

    return sendSuccess(res, updated, `Adjustment ${updated.adjustmentNumber} disetujui & diposting`);
  } catch (err) {
    return sendError(res, 'Gagal menyetujui adjustment', 500);
  }
};

/**
 * Tutup Opname, Unfreeze Lokasi, Resume WO & Terbitkan BASO (SOF-005 & SOA-004/005)
 */
const closeOpnameAndGenerateBaso = async (req, res) => {
  try {
    const { id } = req.params;
    const plan = await prisma.stockOpnamePlan.findUnique({
      where: { id },
      include: { adjustments: true, snapshots: true, counts: true },
    });
    if (!plan) return sendError(res, 'Rencana opname tidak ditemukan', 404);

    const openAdj = plan.adjustments.filter((a) => a.status === 'PENDING');
    if (openAdj.length > 0) {
      return sendError(res, `Tidak dapat menutup opname (SOA-005): masih ada ${openAdj.length} adjustment berstatus PENDING`, 400);
    }

    const basoNumber = `BASO-${plan.planNumber}`;

    const result = await prisma.$transaction(async (tx) => {
      // Unfreeze lemari & laci
      const cabinets = await tx.cabinet.findMany({ where: { locationId: plan.locationId }, select: { id: true } });
      const cabIds = cabinets.map((c) => c.id);

      await tx.cabinet.updateMany({ where: { id: { in: cabIds } }, data: { isFrozen: false } });
      await tx.drawer.updateMany({ where: { slot: { cabinetId: { in: cabIds } } }, data: { isFrozen: false } });

      // Aktifkan kembali WO yang ditangguhkan (SOF-005)
      await tx.workOrder.updateMany({
        where: { locationId: plan.locationId, status: 'SUSPENDED' },
        data: { status: 'APPROVED' },
      });

      const closedPlan = await tx.stockOpnamePlan.update({
        where: { id },
        data: { status: 'CLOSED', closedAt: new Date(), basoNumber },
      });

      await tx.auditTrail.create({
        data: {
          action: 'OPNAME_CLOSED_BASO',
          actor: req.user.username,
          locationCode: plan.warehouseCode,
          details: `Stock Opname ${plan.planNumber} ditutup. BASO ${basoNumber} diterbitkan. Seluruh lokasi di-unfreeze.`,
          ipAddress: req.ip,
        },
      });

      return closedPlan;
    });

    return sendSuccess(res, result, `Stock Opname ditutup & BASO ${basoNumber} diterbitkan`);
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal menutup opname', 500);
  }
};

module.exports = {
  listPlans,
  getPlanById,
  createPlan,
  approvePlan,
  startFreezeAndSnapshot,
  recordCount,
  analyzeVariance,
  createAdjustment,
  approveAdjustment,
  closeOpnameAndGenerateBaso,
};
