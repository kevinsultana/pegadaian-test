const crypto = require('crypto');
const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');
const { generateQrDataUrl, buildItemQrPayload } = require('../utils/qrcode');
const { withIdRetry } = require('../utils/withIdRetry');

async function generateInboundOrderId() {
  const date = new Date();
  const yearMonth = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}`;
  const prefix = `INB-${yearMonth}`;

  const lastOrder = await prisma.inboundOrder.findFirst({
    where: { id: { startsWith: prefix } },
    orderBy: { id: 'desc' },
    select: { id: true },
  });

  let nextSeq = 1;
  if (lastOrder && lastOrder.id) {
    const parts = lastOrder.id.split('-');
    if (parts.length === 3) {
      const lastSeq = parseInt(parts[2], 10);
      if (!Number.isNaN(lastSeq)) nextSeq = lastSeq + 1;
    }
  }

  return `${prefix}-${String(nextSeq).padStart(4, '0')}`;
}

function buildQrHash(serial, skuCode, productCode, weight, purity) {
  return crypto
    .createHash('sha256')
    .update(`${serial}|${skuCode}|${productCode}|${weight}|${purity}`)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
}

const getInboundOrders = async (req, res, next) => {
  try {
    const { status, search, page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const take = parseInt(limit, 10);

    const where = {};
    if (status && status !== 'ALL') where.status = status;
    if (search) {
      where.OR = [
        { id: { contains: search, mode: 'insensitive' } },
        { supplierName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [orders, totalCount] = await Promise.all([
      prisma.inboundOrder.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          lines: true,
          _count: { select: { items: true } },
        },
      }),
      prisma.inboundOrder.count({ where }),
    ]);

    return sendSuccess(
      res,
      {
        orders,
        pagination: {
          page: parseInt(page, 10),
          limit: take,
          totalCount,
          totalPages: Math.ceil(totalCount / take),
        },
      },
      'Daftar PO Inbound berhasil diambil'
    );
  } catch (err) {
    next(err);
  }
};

const getInboundOrderById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const order = await prisma.inboundOrder.findUnique({
      where: { id },
      include: {
        lines: true,
        items: {
          include: {
            drawer: { include: { slot: { include: { cabinet: true } } } },
          },
        },
      },
    });
    if (!order) return sendError(res, `PO Inbound ${id} tidak ditemukan`, 404);
    return sendSuccess(res, order, 'Detail PO Inbound berhasil diambil');
  } catch (err) {
    next(err);
  }
};

const createInboundOrder = async (req, res, next) => {
  try {
    const { supplierName, expectedDate, notes, lines, submitImmediately = false } = req.body;
    if (!supplierName || !Array.isArray(lines) || lines.length === 0) {
      return sendError(res, 'supplierName dan minimal 1 baris item wajib diisi', 400);
    }

    const status = submitImmediately ? 'PENDING_APPROVAL' : 'DRAFT';
    const requestedBy = req.user?.username || 'admin';

    const newOrder = await withIdRetry(
      () => generateInboundOrderId(),
      async (generatedId) =>
        prisma.$transaction(async (tx) => {
          const order = await tx.inboundOrder.create({
            data: {
              id: generatedId,
              supplierName: supplierName.trim(),
              status,
              expectedDate: expectedDate ? new Date(expectedDate) : null,
              notes: notes || null,
              requestedBy,
              lines: {
                create: lines.map((l) => ({
                  goldBrand: l.goldBrand || l.skuCode || 'A',
                  weightGrams: parseFloat(l.weightGrams || l.nominalWeight),
                  purity: l.purity || '999.9',
                  qtyRequested: parseInt(l.qtyRequested, 10),
                  notes: l.notes || null,
                })),
              },
            },
            include: { lines: true },
          });

          await tx.auditTrail.create({
            data: {
              action: 'CREATE_INBOUND_ORDER',
              actor: requestedBy,
              locationCode: req.user?.location?.code || 'VAULT-10',
              details: `Membuat ASN/PO Inbound ${generatedId} dari ${supplierName}`,
              ipAddress: req.ip,
            },
          });

          return order;
        })
    );

    return sendSuccess(res, newOrder, `PO Inbound ${newOrder.id} berhasil dibuat`, 201);
  } catch (err) {
    next(err);
  }
};

const submitInboundOrder = async (req, res, next) => {
  try {
    const { id } = req.params;
    const order = await prisma.inboundOrder.findUnique({ where: { id } });
    if (!order) return sendError(res, `PO Inbound ${id} tidak ditemukan`, 404);
    if (order.status !== 'DRAFT') {
      return sendError(res, `Hanya PO Inbound DRAFT yang dapat diajukan`, 400);
    }
    const updated = await prisma.inboundOrder.update({
      where: { id },
      data: { status: 'PENDING_APPROVAL' },
    });
    return sendSuccess(res, updated, `PO Inbound ${id} berhasil diajukan`);
  } catch (err) {
    next(err);
  }
};

const approveInboundOrder = async (req, res, next) => {
  try {
    const { id } = req.params;
    const actor = req.user?.username || 'supervisor';
    const order = await prisma.inboundOrder.findUnique({ where: { id } });
    if (!order) return sendError(res, `PO Inbound ${id} tidak ditemukan`, 404);
    if (!['DRAFT', 'PENDING_APPROVAL'].includes(order.status)) {
      return sendError(res, `PO Inbound berstatus ${order.status} tidak dapat disetujui`, 400);
    }
    const updated = await prisma.inboundOrder.update({
      where: { id },
      data: { status: 'APPROVED', approvedBy: actor },
    });
    return sendSuccess(res, updated, `PO Inbound ${id} disetujui`);
  } catch (err) {
    next(err);
  }
};

const rejectInboundOrder = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const order = await prisma.inboundOrder.findUnique({ where: { id } });
    if (!order) return sendError(res, `PO Inbound ${id} tidak ditemukan`, 404);
    const updated = await prisma.inboundOrder.update({
      where: { id },
      data: { status: 'REJECTED', notes: reason ? `${order.notes || ''}\n[Ditolak] ${reason}`.trim() : order.notes },
    });
    return sendSuccess(res, updated, `PO Inbound ${id} ditolak`);
  } catch (err) {
    next(err);
  }
};

/**
 * TAHAP 1 (IBV): Receiving Area (10-R1A/R1B/R1C)
 * Verifikasi kedatangan, dual control, segregasi produk, status RECEIVED_UNTAGGED.
 */
const receiveInboundGoods = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      woNumber,
      productCode: rawProduct,
      executor1Id,
      executor2Id,
      serials = [],
    } = req.body;

    const actor = req.user?.username || 'pv01';
    const order = await prisma.inboundOrder.findUnique({
      where: { id },
      include: { lines: true },
    });
    if (!order) return sendError(res, `PO Inbound ${id} tidak ditemukan`, 404);
    if (!['APPROVED', 'RECEIVING'].includes(order.status)) {
      return sendError(res, `Hanya PO Inbound APPROVED/RECEIVING yang dapat diterima di Receiving Area`, 400);
    }

    if (executor1Id && executor2Id && executor1Id === executor2Id) {
      return sendError(res, 'Pelanggaran Dual Control: Penerimaan di Receiving Area wajib 2 petugas berbeda', 400);
    }

    if (woNumber) {
      const wo = await prisma.workOrder.findUnique({ where: { woNumber } });
      if (!wo || !['APPROVED', 'IN_EXECUTION'].includes(wo.status)) {
        return sendError(res, `WO-RCV ${woNumber} tidak valid atau belum berstatus APPROVED`, 400);
      }
    }

    const productCode = rawProduct ? String(rawProduct).toUpperCase() : null;
    if (productCode && !['A', 'B', 'C'].includes(productCode)) {
      return sendError(res, 'Produk wajib A, B, atau C', 400);
    }

    const receivingDrawer = productCode
      ? await prisma.drawer.findFirst({
          where: {
            slot: { cabinet: { warehouseCode: '10', zoneType: 'RECEIVING', lockedProduct: productCode } },
          },
        })
      : null;

    const updated = await prisma.$transaction(async (tx) => {
      const updatedOrder = await tx.inboundOrder.update({
        where: { id },
        data: { status: 'RECEIVING', receivedBy: order.receivedBy || actor },
        include: { lines: true },
      });

      const createdItems = [];
      for (const s of serials) {
        const serialId = String(s.serialNumber || s.id).trim().toUpperCase();
        const sku = await tx.skuMaster.findUnique({ where: { code: s.skuCode } });
        if (!sku) {
          throw new Error(`SKU ${s.skuCode} tidak terdaftar di SkuMaster`);
        }
        if (productCode && sku.productCode !== productCode) {
          throw new Error(`Pelanggaran segregasi (IBV-007/008): Serial ${serialId} (${sku.productCode}) tidak boleh masuk tray Produk ${productCode}`);
        }

        const existing = await tx.item.findUnique({ where: { id: serialId } });
        if (existing) {
          throw new Error(`Serial ${serialId} sudah terdaftar di sistem`);
        }

        const item = await tx.item.create({
          data: {
            id: serialId,
            qrCode: `PENDING-QR-${serialId}`,
            productCode: sku.productCode,
            skuCode: sku.code,
            brand: sku.name,
            weight: sku.nominalWeight,
            purity: sku.purity,
            ownershipType: 'COMPANY',
            qcStatus: 'PENDING',
            currentStatus: 'RECEIVED_UNTAGGED',
            drawerId: receivingDrawer?.id || null,
            slotPosition: receivingDrawer?.code || null,
            inboundOrderId: id,
            notes: `Receiving ${id}${woNumber ? ` (${woNumber})` : ''}`,
          },
        });

        await tx.itemHistory.create({
          data: {
            itemId: serialId,
            event: 'VAULT_RECEIVING',
            actor,
            locationCode: receivingDrawer?.code || '10-R1',
            woNumber: woNumber || null,
            details: `Diterima di Receiving Area (${receivingDrawer?.code || '10-R1'}) - Menunggu Tagging QR`,
          },
        });
        createdItems.push(item);
      }

      await tx.auditTrail.create({
        data: {
          action: 'VAULT_RECEIVING_AREA',
          actor,
          locationCode: 'VAULT-10',
          details: `Receiving PO Inbound ${id}: ${createdItems.length} keping berstatus RECEIVED_UNTAGGED`,
          ipAddress: req.ip,
        },
      });

      return { order: updatedOrder, receivedItems: createdItems };
    });

    return sendSuccess(res, updated, `Tahap 1 Receiving selesai (${updated.receivedItems.length} keping siap Tagging QR)`, 200);
  } catch (err) {
    if (err.message?.includes('segregasi') || err.message?.includes('terdaftar')) {
      return sendError(res, err.message, 400);
    }
    next(err);
  }
};

/**
 * TAHAP 2A (TQV-001..003): Tagging QR di 10-T1x (wajib setelah Receiving)
 */
const tagInboundItemQr = async (req, res, next) => {
  try {
    const { itemId, qrCode: customQr } = req.body;
    if (!itemId) return sendError(res, 'itemId (serial) wajib diisi', 400);

    const item = await prisma.item.findUnique({ where: { id: itemId } });
    if (!item) return sendError(res, `Serial ${itemId} tidak ditemukan`, 404);

    if (item.currentStatus !== 'RECEIVED_UNTAGGED') {
      return sendError(
        res,
        `Urutan proses wajib dilanggar (TQV-006): Serial ${itemId} berstatus ${item.currentStatus}, harus RECEIVED_UNTAGGED untuk Tagging QR`,
        400
      );
    }

    const qrHash = buildQrHash(item.id, item.skuCode || item.brand, item.productCode || 'A', item.weight, item.purity);
    const qrPayload = customQr || `QR|${item.id}|${item.skuCode}|${item.productCode}|${item.weight}|${item.purity}|${qrHash}`;

    const duplicateQr = await prisma.item.findFirst({
      where: { qrCode: qrPayload, id: { not: item.id } },
    });
    if (duplicateQr) {
      return sendError(res, `QR Code sudah terdaftar untuk serial lain: ${duplicateQr.id}`, 409);
    }

    const taggingDrawer = item.productCode
      ? await prisma.drawer.findFirst({
          where: {
            slot: { cabinet: { warehouseCode: '10', zoneType: 'TAGGING_QC', lockedProduct: item.productCode } },
          },
        })
      : null;

    const updated = await prisma.$transaction(async (tx) => {
      const resItem = await tx.item.update({
        where: { id: item.id },
        data: {
          qrCode: qrPayload,
          qrHash,
          qcStatus: 'TAGGED',
          currentStatus: 'TAGGED',
          drawerId: taggingDrawer?.id || item.drawerId,
          slotPosition: taggingDrawer?.code || item.slotPosition,
        },
      });

      await tx.itemHistory.create({
        data: {
          itemId: item.id,
          event: 'VAULT_QR_TAGGED',
          actor: req.user?.username || 'qv01',
          locationCode: taggingDrawer?.code || '10-T1',
          details: `Label QR diregistrasi (${qrHash}) di Tagging & Quality Vault`,
        },
      });

      return resItem;
    });

    const qrDataUrl = await generateQrDataUrl(updated.qrCode);
    return sendSuccess(res, { item: updated, qrDataUrl }, `Serial ${item.id} berhasil di-tagging QR`);
  } catch (err) {
    next(err);
  }
};

/**
 * TAHAP 2B (TQV-004..007): Quality Check (Timbang & Uji Kadar) di 10-T1x
 * - PASSED -> 10-S1x (Staging), ownershipType = COMPANY, siap GRN & Putaway
 * - DEFECT -> 10-Q1x (Quarantine), ownershipType = VENDOR_DEFECT, tidak masuk GRN
 */
const inspectInboundItemQc = async (req, res, next) => {
  try {
    const { itemId, actualWeight, actualPurity } = req.body;
    if (!itemId || actualWeight === undefined || !actualPurity) {
      return sendError(res, 'itemId, actualWeight, dan actualPurity wajib diisi', 400);
    }

    const item = await prisma.item.findUnique({
      where: { id: itemId },
      include: { sku: true },
    });
    if (!item) return sendError(res, `Serial ${itemId} tidak ditemukan`, 404);

    if (item.currentStatus !== 'TAGGED' && item.qcStatus !== 'TAGGED') {
      return sendError(
        res,
        `Urutan proses wajib dilanggar (TQV-006): Serial ${itemId} belum di-tagging QR (status saat ini: ${item.currentStatus})`,
        400
      );
    }

    const weightNum = parseFloat(actualWeight);
    const purityNum = parseFloat(String(actualPurity).replace(',', '.'));
    const tolerance = item.sku?.weightTolerance ?? (item.weight <= 100 ? 0.01 : 0.05);
    const minPurity = 999.9;

    const weightDiff = Math.abs(weightNum - item.weight);
    const isWeightOk = weightDiff <= tolerance + 1e-9;
    const isPurityOk = !Number.isNaN(purityNum) && purityNum >= minPurity;
    const isPassed = isWeightOk && isPurityOk;

    const targetZoneType = isPassed ? 'STAGING' : 'QUARANTINE';
    const targetDrawer = item.productCode
      ? await prisma.drawer.findFirst({
          where: {
            slot: { cabinet: { warehouseCode: '10', zoneType: targetZoneType, lockedProduct: item.productCode } },
          },
        })
      : null;

    const updated = await prisma.$transaction(async (tx) => {
      const resItem = await tx.item.update({
        where: { id: item.id },
        data: {
          actualWeight: weightNum,
          actualPurity: String(actualPurity),
          qcStatus: isPassed ? 'PASSED' : 'DEFECT',
          ownershipType: isPassed ? 'COMPANY' : 'VENDOR_DEFECT',
          currentStatus: isPassed ? 'PASSED_STAGING' : 'QUARANTINE',
          drawerId: targetDrawer?.id || item.drawerId,
          slotPosition: targetDrawer?.code || item.slotPosition,
        },
      });

      await tx.itemHistory.create({
        data: {
          itemId: item.id,
          event: isPassed ? 'VAULT_QC_PASSED' : 'VAULT_QC_DEFECT',
          actor: req.user?.username || 'qv01',
          locationCode: targetDrawer?.code || (isPassed ? '10-S1' : '10-Q1'),
          details: isPassed
            ? `QC PASSED (Berat ${weightNum}g, Kadar ${actualPurity}) -> Staging ${targetDrawer?.code || ''}`
            : `QC DEFECT (Berat ${weightNum}g vs ${item.weight}g ±${tolerance}g, Kadar ${actualPurity}) -> Quarantine ${targetDrawer?.code || ''} (VENDOR_DEFECT)`,
        },
      });

      if (!isPassed) {
        await tx.auditTrail.create({
          data: {
            action: 'QC_DEFECT_QUARANTINE',
            actor: req.user?.username || 'qv01',
            locationCode: 'VAULT-10',
            details: `Serial ${item.id} ditetapkan DEFECT (VENDOR_DEFECT) dan masuk Quarantine ${targetDrawer?.code || ''}. Notifikasi klaim ke Treasury.`,
            ipAddress: req.ip,
          },
        });
      }

      return resItem;
    });

    return sendSuccess(
      res,
      {
        item: updated,
        qcResult: isPassed ? 'PASSED' : 'DEFECT',
        tolerance,
        weightDiff: Number(weightDiff.toFixed(4)),
        targetLocation: targetDrawer?.code || null,
      },
      isPassed
        ? `QC PASSED: ${item.id} diarahkan ke Staging (${targetDrawer?.code || '10-S1'})`
        : `QC DEFECT: ${item.id} ditetapkan VENDOR_DEFECT dan diarahkan ke Quarantine (${targetDrawer?.code || '10-Q1'})`
    );
  } catch (err) {
    next(err);
  }
};

/**
 * Rekomendasi Putaway V2.1 (PAV-001 & PAV-008)
 * - Hanya lemari Vault dengan lockedProduct === productCode & !isFrozen
 * - Mempertimbangkan batas 400kg/lemari, 80kg/level, selisih utilisasi <= 10 poin
 * - Keping >= 500g diprioritaskan ke level 1 atau 2
 * - Tidak pernah auto-expand dan tidak pernah merekomendasikan lemari produk lain
 */
const getDrawerRecommendations = async (req, res, next) => {
  try {
    const { productCode: rawProduct, brand = '', weight } = req.query;
    const weightGrams = parseFloat(weight) || 0;
    const weightKg = weightGrams / 1000;

    let productCode = rawProduct ? String(rawProduct).trim().toUpperCase() : '';
    if (!productCode && brand) {
      const b = brand.toUpperCase();
      if (b.includes('PRODUK A') || b.startsWith('PA')) productCode = 'A';
      else if (b.includes('PRODUK B') || b.startsWith('PB')) productCode = 'B';
      else if (b.includes('PRODUK C') || b.startsWith('PC')) productCode = 'C';
    }

    const whereDrawer = {
      isFrozen: false,
      slot: {
        cabinet: {
          warehouseCode: '10',
          zoneType: 'VAULT_STORAGE',
          isFrozen: false,
          ...(productCode ? { lockedProduct: productCode } : {}),
        },
      },
    };

    const drawers = await prisma.drawer.findMany({
      where: whereDrawer,
      include: {
        slot: {
          include: {
            cabinet: {
              include: {
                slots: {
                  include: {
                    drawers: { select: { currentWeightKg: true, level: true } },
                  },
                },
              },
            },
          },
        },
        _count: {
          select: {
            items: { where: { currentStatus: { in: ['IN_VAULT', 'IN_HO', 'RESERVED', 'ALLOCATED_PO'] } } },
          },
        },
      },
    });

    const isHeavy = weightGrams >= 500;
    const eligible = [];

    // Hitung utilisasi beban setiap lemari untuk produk yang sama
    const cabUtilMap = new Map();
    for (const d of drawers) {
      const cab = d.slot.cabinet;
      if (!cabUtilMap.has(cab.id)) {
        const cabUsedKg = cab.slots.reduce(
          (sSum, s) => sSum + s.drawers.reduce((dSum, dr) => dSum + (dr.currentWeightKg || 0), 0),
          0
        );
        const maxCabKg = cab.maxCabinetWeightKg || 400;
        cabUtilMap.set(cab.id, {
          usedKg: cabUsedKg,
          maxKg: maxCabKg,
          utilPct: (cabUsedKg / maxCabKg) * 100,
        });
      }
    }

    const minUtilPct = cabUtilMap.size > 0
      ? Math.min(...Array.from(cabUtilMap.values()).map((v) => v.utilPct))
      : 0;

    for (const d of drawers) {
      const cab = d.slot.cabinet;
      const usedItems = d._count.items;
      const availableCapacity = d.capacity - usedItems;
      if (availableCapacity <= 0) continue;

      const cabStats = cabUtilMap.get(cab.id);
      const levelUsedKg = cab.slots
        .filter((s) => s.slotNumber === d.level)
        .reduce((sum, s) => sum + s.drawers.reduce((ds, dr) => ds + (dr.currentWeightKg || 0), 0), 0);

      const maxLevelKg = d.maxLevelWeightKg || 80;
      const newCabKg = cabStats.usedKg + weightKg;
      const newLevelKg = levelUsedKg + weightKg;

      if (newCabKg > cabStats.maxKg || newLevelKg > maxLevelKg) continue;

      const newCabUtilPct = (newCabKg / cabStats.maxKg) * 100;
      if (newCabUtilPct - minUtilPct > 10 && cabStats.utilPct > minUtilPct) continue;

      let score = 100 - cabStats.utilPct;
      const reasons = [
        `Produk ${cab.lockedProduct} cocok`,
        `Utilisasi lemari ${cabStats.utilPct.toFixed(1)}% (maks 400 kg)`,
        `Sisa beban level ${d.level}: ${(maxLevelKg - levelUsedKg).toFixed(2)} kg`,
      ];

      if (isHeavy) {
        if (d.level <= 2) {
          score += 30;
          reasons.push('Prioritas level bawah (1-2) untuk keping >= 500g');
        } else {
          score -= 30;
        }
      }

      eligible.push({
        drawerId: d.id,
        drawerCode: d.code,
        unotekCode: d.unotekCode,
        drawerName: d.name,
        level: d.level,
        lockedProduct: cab.lockedProduct,
        capacity: d.capacity,
        usedCapacity: usedItems,
        availableCapacity,
        cabinetCode: cab.code,
        cabinetName: cab.name,
        cabinetUtilPct: Number(cabStats.utilPct.toFixed(2)),
        levelRemainingKg: Number((maxLevelKg - levelUsedKg).toFixed(3)),
        score: Number(score.toFixed(2)),
        reason: reasons.join(' • '),
      });
    }

    eligible.sort((a, b) => b.score - a.score || a.cabinetUtilPct - b.cabinetUtilPct || a.level - b.level);

    const capacityExhausted = eligible.length === 0;
    if (capacityExhausted && productCode) {
      await prisma.auditTrail.create({
        data: {
          action: 'VAULT_CAPACITY_EXHAUSTED_ALERT',
          actor: req.user?.username || 'SYSTEM',
          locationCode: 'VAULT-10',
          details: `Alert Kapasitas (PAV-008): Tidak ada lemari Produk ${productCode} yang memenuhi batas beban untuk putaway ${weightGrams}g. Barang tetap di Staging.`,
        },
      });
    }

    return sendSuccess(
      res,
      {
        recommendations: eligible.slice(0, 10),
        bestMatch: eligible[0] || null,
        capacityExhausted,
      },
      capacityExhausted
        ? `Peringatan: Seluruh lemari Produk ${productCode || ''} penuh atau melebihi batas beban. Barang tetap di Staging.`
        : 'Rekomendasi lemari & bin Vault V2.1 berhasil dihitung',
      200
    );
  } catch (err) {
    next(err);
  }
};

/**
 * TAHAP 3 (PAV-002..006): Put-away dari Staging (10-S1x) ke Lemari Vault (10-V1x)
 * - Hapus auto-expand kapasitas laci
 * - Validasi keras produk terkunci, status QC PASSED, freeze, & batas beban 400kg/80kg
 * - Override bin berbeda dalam produk sama wajib alasan & approval Supervisor/Kepala Vault
 */
const putAwayItem = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      lineId,
      serialNumber,
      itemId: bodyItemId,
      skuCode,
      brand,
      weight,
      weightGrams,
      purity = '999.9',
      drawerCode,
      slotPosition,
      woNumber,
      isOverride = false,
      overrideReason,
      overrideApprovedBy,
      notes,
    } = req.body;

    if (!drawerCode) {
      return sendError(res, 'Kode lokasi bin tujuan (10-V1x-LL-V-BB) wajib dipilih', 400);
    }

    const finalSerial = (bodyItemId || serialNumber || '').trim().toUpperCase();
    const drawer = await prisma.drawer.findFirst({
      where: {
        OR: [{ code: drawerCode }, { unotekCode: drawerCode }, { id: drawerCode }],
      },
      include: {
        slot: {
          include: {
            cabinet: {
              include: {
                slots: { include: { drawers: { select: { currentWeightKg: true, level: true } } } },
              },
            },
          },
        },
        items: { where: { currentStatus: { in: ['IN_VAULT', 'IN_HO', 'RESERVED', 'ALLOCATED_PO'] } } },
      },
    });

    if (!drawer) return sendError(res, `Lokasi bin ${drawerCode} tidak ditemukan`, 404);

    if (drawer.isFrozen || drawer.slot.cabinet.isFrozen) {
      return sendError(res, `Lokasi ${drawer.code} sedang di-FREEZE untuk Stock Opname (SOF-002)`, 400);
    }

    // Cek apakah item sudah ada (alur 3 tahap) atau dibuat dari lineId
    let existingItem = finalSerial
      ? await prisma.item.findUnique({ where: { id: finalSerial } })
      : null;

    if (existingItem) {
      if (existingItem.qcStatus === 'DEFECT' || existingItem.currentStatus === 'QUARANTINE') {
        return sendError(res, `Putaway ditolak (PAV-006): Serial ${existingItem.id} berstatus DEFECT/QUARANTINE`, 400);
      }
      if (existingItem.qcStatus !== 'PASSED') {
        return sendError(res, `Putaway ditolak (PAV-006): Serial ${existingItem.id} belum lulus QC (status: ${existingItem.qcStatus})`, 400);
      }
      if (drawer.lockedProduct && existingItem.productCode && drawer.lockedProduct !== existingItem.productCode) {
        return sendError(
          res,
          `Konflik Produk-Lokasi (PAV-003): Serial ${existingItem.id} (Produk ${existingItem.productCode}) dilarang masuk lemari Produk ${drawer.lockedProduct}`,
          400
        );
      }
    }

    if (isOverride && (!overrideReason || !overrideApprovedBy)) {
      return sendError(
        res,
        'Override lokasi putaway (PAV-004) wajib menyertakan alasan (overrideReason) dan persetujuan Supervisor (overrideApprovedBy)',
        400
      );
    }

    // Validasi kapasitas bin (TANPA auto-expand!)
    if (drawer.items.length >= drawer.capacity) {
      return sendError(
        res,
        `Kapasitas bin ${drawer.code} penuh (${drawer.items.length}/${drawer.capacity} keping). Pilih bin lain.`,
        400
      );
    }

    const itemWeightGrams = existingItem
      ? existingItem.weight
      : parseFloat(weight !== undefined ? weight : weightGrams);

    if (!itemWeightGrams || Number.isNaN(itemWeightGrams) || itemWeightGrams <= 0) {
      return sendError(res, 'Berat emas (gram) tidak valid', 400);
    }

    // Validasi batas beban 400kg/lemari & 80kg/level (PAV-005)
    const addKg = itemWeightGrams / 1000;
    const cab = drawer.slot.cabinet;
    const cabUsedKg = cab.slots.reduce(
      (sSum, s) => sSum + s.drawers.reduce((dSum, dr) => dSum + (dr.currentWeightKg || 0), 0),
      0
    );
    const levelUsedKg = cab.slots
      .filter((s) => s.slotNumber === drawer.level)
      .reduce((sum, s) => sum + s.drawers.reduce((ds, dr) => ds + (dr.currentWeightKg || 0), 0), 0);

    const maxCabKg = cab.maxCabinetWeightKg || 400;
    const maxLvlKg = drawer.maxLevelWeightKg || 80;

    if (levelUsedKg + addKg > maxLvlKg) {
      return sendError(
        res,
        `Hard Stop Beban Level (PAV-005): Level ${drawer.level} lemari ${cab.code} melebihi batas ${maxLvlKg} kg (sisa beban: ${(maxLvlKg - levelUsedKg).toFixed(3)} kg)`,
        400
      );
    }
    if (cabUsedKg + addKg > maxCabKg) {
      return sendError(
        res,
        `Hard Stop Beban Lemari (PAV-005): Lemari ${cab.code} melebihi batas ${maxCabKg} kg (sisa beban: ${(maxCabKg - cabUsedKg).toFixed(3)} kg)`,
        400
      );
    }

    const actor = req.user?.username || 'pv01';

    const result = await prisma.$transaction(async (tx) => {
      let itemRecord;

      if (existingItem) {
        itemRecord = await tx.item.update({
          where: { id: existingItem.id },
          data: {
            currentStatus: 'IN_VAULT',
            drawerId: drawer.id,
            slotPosition: drawer.code,
            notes: notes || existingItem.notes,
          },
          include: { drawer: { include: { slot: { include: { cabinet: true } } } } },
        });
      } else {
        const order = await tx.inboundOrder.findUnique({ where: { id }, include: { lines: true } });
        if (!order) throw new Error(`PO Inbound ${id} tidak ditemukan`);
        const line = lineId ? order.lines.find((l) => l.id === lineId) : order.lines[0];
        if (!line) throw new Error('Baris PO Inbound tidak ditemukan');

        const genSerial = finalSerial || `LM-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
        const prodCode = drawer.lockedProduct || 'A';
        const finalSku = skuCode || `${prodCode === 'A' ? 'PA' : prodCode === 'B' ? 'PB' : 'PC'}-${String(itemWeightGrams).padStart(3, '0')}G`;
        const qrPayload = buildItemQrPayload(genSerial, brand || line.goldBrand, itemWeightGrams, purity);
        const qrHash = buildQrHash(genSerial, finalSku, prodCode, itemWeightGrams, purity);

        itemRecord = await tx.item.create({
          data: {
            id: genSerial,
            qrCode: qrPayload,
            qrHash,
            productCode: prodCode,
            skuCode: finalSku,
            brand: brand || line.goldBrand,
            weight: itemWeightGrams,
            actualWeight: itemWeightGrams,
            purity,
            actualPurity: purity,
            ownershipType: 'COMPANY',
            qcStatus: 'PASSED',
            currentStatus: 'IN_VAULT',
            drawerId: drawer.id,
            slotPosition: slotPosition || drawer.code,
            inboundOrderId: id,
            notes: notes || `Putaway PO ${id}`,
          },
          include: { drawer: { include: { slot: { include: { cabinet: true } } } } },
        });

        await tx.inboundOrderLine.update({
          where: { id: line.id },
          data: { qtyReceived: { increment: 1 } },
        });
      }

      // Update berat aktual bin & lemari
      await tx.drawer.update({
        where: { id: drawer.id },
        data: { currentWeightKg: { increment: addKg } },
      });
      await tx.cabinet.update({
        where: { id: cab.id },
        data: { currentWeightKg: { increment: addKg } },
      });

      await tx.itemHistory.create({
        data: {
          itemId: itemRecord.id,
          event: 'VAULT_PUTAWAY',
          actor,
          locationCode: drawer.code,
          woNumber: woNumber || null,
          details: `Putaway ke ${drawer.code}${isOverride ? ` [OVERRIDE oleh ${overrideApprovedBy}: ${overrideReason}]` : ''}`,
        },
      });

      await tx.auditTrail.create({
        data: {
          action: isOverride ? 'PUTAWAY_OVERRIDE_APPROVED' : 'PUTAWAY_COMPLETED',
          actor,
          locationCode: 'VAULT-10',
          details: `Putaway ${itemRecord.id} (${itemWeightGrams}g) ke ${drawer.code} (Beban lemari +${addKg}kg)${isOverride ? ` | Override: ${overrideReason} (Approved: ${overrideApprovedBy})` : ''}`,
          ipAddress: req.ip,
        },
      });

      return itemRecord;
    });

    const qrDataUrl = await generateQrDataUrl(result.qrCode);
    return sendSuccess(
      res,
      { item: { ...result, qrDataUrl } },
      `Keping ${result.id} berhasil disimpan ke ${drawer.code}`,
      201
    );
  } catch (err) {
    if (err.message?.includes('tidak ditemukan')) {
      return sendError(res, err.message, 404);
    }
    next(err);
  }
};

/**
 * Penerbitan GRN (TQV-007): hanya untuk item QC PASSED
 */
const postGrnForPassedItems = async (req, res, next) => {
  try {
    const { id } = req.params;
    const order = await prisma.inboundOrder.findUnique({
      where: { id },
      include: { items: true, lines: true },
    });
    if (!order) return sendError(res, `PO Inbound ${id} tidak ditemukan`, 404);

    const passedItems = order.items.filter((i) => i.qcStatus === 'PASSED');
    const defectItems = order.items.filter((i) => i.qcStatus === 'DEFECT');

    if (passedItems.length === 0) {
      return sendError(res, 'Tidak ada item berstatus QC PASSED untuk diterbitkan GRN', 400);
    }

    const grnNumber = `GRN-${id.replace('INB-', '')}`;
    const totalPassedWeight = passedItems.reduce((sum, i) => sum + (i.actualWeight || i.weight), 0);

    await prisma.$transaction(async (tx) => {
      await tx.inboundOrder.update({
        where: { id },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });

      await tx.auditTrail.create({
        data: {
          action: 'GRN_POSTED',
          actor: req.user?.username || 'kv01',
          locationCode: 'VAULT-10',
          details: `GRN ${grnNumber} diposting: ${passedItems.length} keping PASSED (${totalPassedWeight}g). ${defectItems.length} keping DEFECT dikecualikan dari valuasi.`,
          ipAddress: req.ip,
        },
      });
    });

    return sendSuccess(
      res,
      {
        grnNumber,
        inboundOrderId: id,
        passedCount: passedItems.length,
        totalPassedWeight,
        defectExcludedCount: defectItems.length,
        passedSerials: passedItems.map((i) => i.id),
      },
      `GRN ${grnNumber} berhasil diposting (${passedItems.length} keping PASSED, ${defectItems.length} Defect dikecualikan)`
    );
  } catch (err) {
    next(err);
  }
};

/**
 * Penyerahan Barang Defect ke Petugas Produsen (DFV-003..005) via WO-DFR
 */
const handoverDefectToProducer = async (req, res, next) => {
  try {
    const { woNumber, itemIds = [], pickerName, pickerIdNo } = req.body;
    if (!woNumber || itemIds.length === 0) {
      return sendError(res, 'woNumber (WO-DFR) dan itemIds wajib diisi', 400);
    }

    const wo = await prisma.workOrder.findUnique({
      where: { woNumber },
      include: { product: true },
    });
    if (!wo || wo.woType !== 'WO_DFR') {
      return sendError(res, `WO-DFR ${woNumber} tidak ditemukan`, 404);
    }
    if (!['APPROVED', 'IN_EXECUTION'].includes(wo.status)) {
      return sendError(res, `WO-DFR ${woNumber} belum berstatus APPROVED`, 400);
    }

    if (pickerName && wo.externalPartyName && pickerName.toLowerCase() !== wo.externalPartyName.toLowerCase()) {
      return sendError(res, `Identitas pengambil (${pickerName}) tidak sesuai dengan WO-DFR (${wo.externalPartyName})`, 403);
    }

    const items = await prisma.item.findMany({ where: { id: { in: itemIds } } });
    for (const it of items) {
      if (it.ownershipType !== 'VENDOR_DEFECT' || it.productCode !== wo.productCode) {
        return sendError(
          res,
          `Serial ${it.id} bukan barang DEFECT milik Produsen ${wo.productCode} (DFV-005)`,
          400
        );
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.item.updateMany({
        where: { id: { in: itemIds } },
        data: { currentStatus: 'RETURNED_TO_VENDOR', drawerId: null },
      });

      for (const it of items) {
        await tx.itemHistory.create({
          data: {
            itemId: it.id,
            event: 'DEFECT_RETURNED_TO_PRODUCER',
            actor: req.user?.username || 'pv01',
            locationCode: 'PRODUSEN',
            woNumber,
            details: `Barang Defect diserahkan ke ${pickerName || wo.externalPartyName} (${pickerIdNo || wo.externalPartyIdNo}) sesuai ${woNumber}`,
          },
        });
      }

      await tx.workOrder.update({
        where: { id: wo.id },
        data: { status: 'COMPLETED', actualEnd: new Date() },
      });
    });

    return sendSuccess(res, { woNumber, returnedCount: items.length }, `Barang Defect berhasil diserahkan ke Produsen (${woNumber})`);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getInboundOrders,
  getInboundOrderById,
  createInboundOrder,
  submitInboundOrder,
  approveInboundOrder,
  rejectInboundOrder,
  receiveInboundGoods,
  tagInboundItemQr,
  inspectInboundItemQc,
  postGrnForPassedItems,
  getDrawerRecommendations,
  putAwayItem,
  handoverDefectToProducer,
};
