const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');
const {
  nextSequenceNumber,
  nextAutoSealCode,
  activateOrCreateBox,
  allocateCabinetBin,
  setBoxBinPosition,
  setItemsBinPosition,
  getSizeCategoryFromWeight,
  getCabinetLevelSizeCategory,
  requireActiveWorkOrder,
  isCabinetRuleAllowed,
  appendStockCardLedger,
  logAudit,
  normalizeSerials,
} = require('../utils/wmsHelpers');

function handleErr(res, err, fallbackMsg) {
  console.error(fallbackMsg, err);
  return sendError(res, err.message || fallbackMsg, err.statusCode || 500);
}

const CUSTODIAN_ALLOWED_ZONES = ['V', 'H'];

function assertOutletWarehouseMatch(req, targetWhCode, contextLabel = 'Work Order') {
  if (!req.isAllOutlets && req.user?.role !== 'SUPER_ADMIN' && req.warehouseCode && targetWhCode && String(targetWhCode) !== String(req.warehouseCode)) {
    throw Object.assign(
      new Error(`${contextLabel} milik Gudang WH ${targetWhCode}, sedangkan sesi scanner aktif terkunci di ${req.outletCode} (WH ${req.warehouseCode})`),
      { statusCode: 403 }
    );
  }
}

function assertCustodianSingleOutlet(req, targetWhCode, contextLabel = 'Aksi Custodian') {
  if (req.isAllOutlets || !req.warehouseCode) {
    throw Object.assign(
      new Error(`Mode Semua Outlet (ALL) aktif. Silakan pilih 1 cabang/outlet spesifik di Top Bar sebelum eksekusi ${contextLabel}.`),
      { statusCode: 403 }
    );
  }
  if (targetWhCode && String(targetWhCode) !== String(req.warehouseCode)) {
    throw Object.assign(
      new Error(`${contextLabel} milik Gudang WH ${targetWhCode}, sedangkan sesi aktif terkunci di ${req.outletCode} (WH ${req.warehouseCode})`),
      { statusCode: 403 }
    );
  }
}

function assertVaultOrHubCabinet(cab, actionLabel = 'Operasi Custodian') {
  if (!cab || !CUSTODIAN_ALLOWED_ZONES.includes(cab.zoneType)) {
    throw Object.assign(
      new Error(`Ditolak Zona Lemari: ${cab?.code || '-'} berada di zona ${cab?.zoneType || '-'}, ${actionLabel} hanya mengizinkan lemari zona Vault (V) atau Hub (H)`),
      { statusCode: 400 }
    );
  }
}

function assertCustodianSourceBox(req, box, wo, actionLabel = 'Operasi Custodian') {
  if (!box || box.status !== 'IN_VAULT' || !box.cabinet) {
    throw Object.assign(
      new Error(`Ditolak: Box ${box?.boxCode || '-'} (${box?.status || 'UNKNOWN'}) belum tersimpan di dalam lemari zona Vault/Hub untuk ${actionLabel}`),
      { statusCode: 400 }
    );
  }
  assertVaultOrHubCabinet(box.cabinet, actionLabel);
  assertCustodianSingleOutlet(req, box.cabinet.warehouseCode || wo?.whCode, `Box ${box.boxCode}`);
}

async function createDeliveryNoteTx(tx, {
  sjType,
  whCode,
  woNumber,
  rootDocRef,
  origin,
  destination,
  shippingSeal,
  brandCode,
  weightGrams,
  serialList,
  rfidList = [],
  issuedBy,
  receiverName = null,
  estimatedArrivalAt = null,
}) {
  const sjNumber = await nextSequenceNumber(tx, `SJ-${sjType}`, whCode);
  const qty = serialList.length;
  const totalGrams = Number((qty * Number(weightGrams)).toFixed(4));
  const qrPayload = JSON.stringify({ sjNumber, sjType, woNumber, qty, totalGrams });

  const created = await tx.deliveryNote.create({
    data: {
      sjNumber,
      sjType,
      whCode,
      woNumber,
      rootDocRef,
      origin,
      destination,
      shippingSeal: shippingSeal || null,
      brandCode,
      weightGrams: Number(weightGrams),
      qty,
      totalGrams,
      serialList,
      rfidList,
      issuedBy,
      receiverName,
      qrPayload,
    },
  });
  const etaDate = estimatedArrivalAt ? new Date(`${String(estimatedArrivalAt).slice(0, 10)}T00:00:00.000Z`) : null;
  if (etaDate && !Number.isNaN(etaDate.getTime())) {
    await tx.$executeRaw`UPDATE "delivery_notes" SET "estimatedArrivalAt" = ${etaDate} WHERE "id" = ${created.id}`;
    created.estimatedArrivalAt = etaDate;
  }
  return created;
}

const REENTRY_ALLOWED_STATUSES = ['RELEASED', 'RETURNED'];

/**
 * Validasi daftar SN sebelum masuk box (Terima Fisik / Top-Up).
 * Menolak hanya SN yang masih aktif di inventori lain, sambil mengizinkan
 * SN berstatus IN_TRANSIT (khusus WO transfer) dan RELEASED/RETURNED (masuk ulang).
 */
async function resolveOrRejectExistingItems(tx, sns, { allowInTransit = false, allowReentry = true, actionLabel = 'Penerimaan' } = {}) {
  const existingItems = await tx.item.findMany({
    where: { id: { in: sns } },
    include: { box: true, cabinet: true },
  });
  const existingMap = new Map(existingItems.map((it) => [it.id, it]));
  const conflicts = [];

  for (const item of existingItems) {
    const canReenter = allowReentry && REENTRY_ALLOWED_STATUSES.includes(item.currentStatus);
    const canReceiveTransit = allowInTransit && item.currentStatus === 'IN_TRANSIT';
    if (!canReenter && !canReceiveTransit) {
      const locParts = [item.outletCode, item.cabinet?.code, item.box?.boxCode].filter(Boolean);
      const locLabel = locParts.length > 0 ? ` di ${locParts.join(' • ')}` : '';
      conflicts.push(`${item.id} (${item.currentStatus}${locLabel})`);
    }
  }

  if (conflicts.length > 0) {
    throw Object.assign(
      new Error(`SN masih aktif terdaftar di sistem (${actionLabel}): ${conflicts.join(', ')}`),
      { statusCode: 409 }
    );
  }

  return {
    existingMap,
    newSns: sns.filter((sn) => !existingMap.has(sn)),
    updatableItems: sns.map((sn) => existingMap.get(sn)).filter(Boolean),
  };
}

// =====================================================================
// 1. WO-RCV (VAULT): TERIMA FISIK -> AUTO-SPAWN WO-TQC (ATAU WO-HLD)
// =====================================================================

const execReceiveVault = async (req, res) => {
  try {
    const { woNumber, serialNumbers, boxCode, sealCode } = req.body;
    const sns = normalizeSerials(serialNumbers);
    const bCode = String(boxCode || '').trim().toUpperCase();
    const rawSeal = String(sealCode || '').trim().toUpperCase();
    if (sns.length === 0) return sendError(res, 'Minimal 1 serialNumbers wajib diisi', 400);
    if (!bCode) return sendError(res, 'Kode Box penerimaan wajib diisi', 400);

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_RCV']);
      const isTransferReceive = Boolean(wo.rootDocRef?.startsWith('SJ-TRF') || wo.payload?.sjNumber);
      const sCode = !rawSeal || rawSeal === 'AUTO' ? await nextAutoSealCode(tx) : rawSeal;
      const brandCode = wo.brandCode || 'A';
      const weight = Number(wo.weightGrams || 500);
      const itemSizeCat = getSizeCategoryFromWeight(weight);
      const existingBoxMeta = await tx.$queryRaw`SELECT "id", "sizeCategory" FROM "vault_boxes" WHERE "boxCode" = ${bCode} LIMIT 1`;
      if (existingBoxMeta[0]?.sizeCategory && existingBoxMeta[0].sizeCategory !== itemSizeCat) {
        throw Object.assign(
          new Error(`Box ${bCode} berkategori ${existingBoxMeta[0].sizeCategory}, tidak cocok untuk emas ${weight}g (kategori ${itemSizeCat})`),
          { statusCode: 400 }
        );
      }
      const product = await tx.product.findUnique({ where: { code: brandCode } });
      if (!product) throw Object.assign(new Error(`Produk ${brandCode} tidak ditemukan`), { statusCode: 404 });

      const { existingMap, newSns, updatableItems } = await resolveOrRejectExistingItems(tx, sns, {
        allowInTransit: isTransferReceive,
        allowReentry: true,
        actionLabel: 'Terima Fisik',
      });

      const sealCheck = await tx.qrSeal.findUnique({ where: { sealCode: sCode } });
      if (sealCheck && sealCheck.status !== 'UNUSED') {
        throw Object.assign(new Error(`Segel QR ${sCode} sudah terpakai (${sealCheck.status})`), { statusCode: 409 });
      }

      const seal = sealCheck
        ? await tx.qrSeal.update({ where: { id: sealCheck.id }, data: { status: 'ACTIVE', woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } })
        : await tx.qrSeal.create({ data: { sealCode: sCode, status: 'ACTIVE', woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } });

      const rCab = await tx.cabinet.findFirst({
        where: { warehouseCode: wo.whCode, zoneType: 'R' },
        include: { location: true },
      });
      const activeLoc = rCab?.location || (await tx.location.findFirst({ where: { warehouseCode: wo.whCode } }));
      const targetOutletCode = activeLoc?.code || req.outletCode || 'OUTLET-VAULT';

      const box = await activateOrCreateBox(tx, bCode, {
        brandCode,
        weightGrams: weight,
        ownershipType: wo.ownershipType,
        customerId: wo.customerId,
        status: 'SEALED',
        outletCode: targetOutletCode,
        cabinetId: rCab?.id || null,
        activeSealId: seal.id,
      });
      if (rCab) {
        const slot = await allocateCabinetBin(tx, rCab.id, null, null, box.id);
        await setBoxBinPosition(tx, box.id, slot.level, slot.binCode);
      } else {
        await setBoxBinPosition(tx, box.id, null, null);
      }
      await tx.qrSeal.update({ where: { id: seal.id }, data: { boxId: box.id } });

      if (newSns.length > 0) {
        await tx.item.createMany({
          data: newSns.map((sn) => ({
            id: sn,
            productCode: brandCode,
            brand: product.brandName,
            weight,
            ownershipType: wo.ownershipType,
            customerId: wo.customerId || null,
            currentStatus: 'IN_BOX',
            boxId: box.id,
            cabinetId: rCab?.id || null,
            outletCode: targetOutletCode,
          })),
        });
      }

      for (const existingItem of updatableItems) {
        await tx.item.update({
          where: { id: existingItem.id },
          data: {
            productCode: brandCode,
            brand: product.brandName,
            weight,
            ownershipType: wo.ownershipType,
            customerId: wo.customerId || null,
            currentStatus: 'IN_BOX',
            boxId: box.id,
            cabinetId: rCab?.id || null,
            outletCode: targetOutletCode,
          },
        });
      }

      await tx.itemHistory.createMany({
        data: sns.map((sn) => {
          const prev = existingMap.get(sn);
          const event =
            prev?.currentStatus === 'IN_TRANSIT'
              ? 'TRANSFER_RECEIVED_AT_BOX'
              : prev
                ? 'REENTRY_RECEIVED_AT_VAULT'
                : 'RECEIVED_AT_VAULT';
          return {
            itemId: sn,
            woNumber: wo.woNumber,
            event,
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: req.outletCode || targetOutletCode,
            scannerId: req.scannerId,
            boxCode: bCode,
            sealCode: sCode,
            details: `${prev ? `Pindah/Masuk ulang (${prev.currentStatus})` : 'Diterima fisik'} & masuk ke ${bCode} (${sCode}) (${wo.rootDocRef || wo.woNumber})`,
          };
        }),
      });

      // Update PO jika dari PO-GLD
      if (wo.rootDocRef && wo.rootDocRef.startsWith('PO-GLD')) {
        const po = await tx.procurementOrder.findUnique({ where: { docNumber: wo.rootDocRef } });
        if (po) {
          const newRec = po.qtyReceived + sns.length;
          await tx.procurementOrder.update({
            where: { id: po.id },
            data: { qtyReceived: newRec, status: newRec >= po.qtyOrdered ? 'COMPLETED' : 'PARTIAL' },
          });
        }
      }

      await tx.workOrder.update({
        where: { id: wo.id },
        data: {
          status: 'COMPLETED',
          executedBy: req.user.username,
          executedAt: new Date(),
          payload: { serialNumbers: sns, boxCode: bCode, sealCode: sCode },
        },
      });

      const nextWoNum = await nextSequenceNumber(tx, 'WO-TQC', wo.whCode);
      const spawnedWo = await tx.workOrder.create({
        data: {
          woNumber: nextWoNum,
          woType: 'WO_TQC',
          status: 'RELEASED',
          whCode: wo.whCode,
          ownershipType: wo.ownershipType,
          customerId: wo.customerId,
          parentWoId: wo.id,
          rootDocRef: wo.rootDocRef,
          brandCode,
          weightGrams: weight,
          qtyTarget: sns.length,
          payload: { serialNumbers: sns, boxCode: bCode, sealCode: sCode },
          createdBy: req.user.username,
          notes: `Auto-Spawn dari ${wo.woNumber} (${bCode} / ${sCode})`,
        },
      });

      await logAudit(tx, req, 'WO_RCV_EXECUTED', `${wo.woNumber} selesai (${sns.length} SN masuk ${bCode}/${sCode}) -> Auto-Spawn ${spawnedWo.woNumber}`, wo.woNumber);
      return { completedWo: wo.woNumber, spawnedWo, serialNumbers: sns, boxCode: bCode, sealCode: sCode };
    }, { maxWait: 10000, timeout: 30000 });

    return sendSuccess(res, result, `Penerimaan selesai (${result.serialNumbers.length} SN masuk ${result.boxCode} / ${result.sealCode}) & menerbitkan ${result.spawnedWo.woNumber}`);
  } catch (err) {
    return handleErr(res, err, 'Gagal eksekusi WO-RCV');
  }
};

// =====================================================================
// 2. WO-HLD (HOLD CUT-OFF) & WO-RSM (RESUME H+1)
// =====================================================================

const execHoldCutoff = async (req, res) => {
  try {
    const { woNumber, boxCode, sealCode, serialNumbers, quarantineCabinetCode = '10Q1A01' } = req.body;
    const sns = normalizeSerials(serialNumbers);
    const bCode = String(boxCode || '').trim().toUpperCase();
    const rawSeal = String(sealCode || '').trim().toUpperCase();
    if (!bCode || sns.length === 0) {
      return sendError(res, 'boxCode dan serialNumbers wajib diisi', 400);
    }

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_HLD']);
      const sCode = !rawSeal || rawSeal === 'AUTO' ? await nextAutoSealCode(tx) : rawSeal;
      const cab = await tx.cabinet.findFirst({ where: { OR: [{ code: quarantineCabinetCode }, { qrCode: quarantineCabinetCode }] } });
      if (!cab) throw Object.assign(new Error(`Lemari Quarantine ${quarantineCabinetCode} tidak ditemukan`), { statusCode: 404 });

      const sealCheck = await tx.qrSeal.findUnique({ where: { sealCode: sCode } });
      if (sealCheck && sealCheck.status !== 'UNUSED') {
        throw Object.assign(new Error(`Segel ${sCode} sudah terpakai (${sealCheck.status})`), { statusCode: 409 });
      }

      const seal = sealCheck
        ? await tx.qrSeal.update({ where: { id: sealCheck.id }, data: { status: 'HOLD_ACTIVE', woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } })
        : await tx.qrSeal.create({ data: { sealCode: sCode, status: 'HOLD_ACTIVE', woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } });

      const box = await activateOrCreateBox(tx, bCode, {
        brandCode: wo.brandCode || 'A',
        weightGrams: Number(wo.weightGrams || 500),
        ownershipType: wo.ownershipType,
        customerId: wo.customerId,
        status: 'HOLD',
        outletCode: 'OUTLET-VAULT',
        cabinetId: cab.id,
        activeSealId: seal.id,
      });
      await tx.qrSeal.update({ where: { id: seal.id }, data: { boxId: box.id } });

      await tx.item.updateMany({
        where: { id: { in: sns } },
        data: { currentStatus: 'HOLD_QUARANTINE', boxId: box.id, cabinetId: cab.id },
      });

      for (const sn of sns) {
        await tx.itemHistory.create({
          data: {
            itemId: sn,
            woNumber: wo.woNumber,
            event: 'HOLD_CUTOFF_SEALED',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: req.outletCode || 'OUTLET-VAULT',
            scannerId: req.scannerId,
            boxCode: bCode,
            sealCode: sCode,
            cabinetCode: cab.code,
            details: `Hold Cut-Off harian ke ${bCode} (${sCode}) di ${cab.code}`,
          },
        });
      }

      await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });

      const rsmNum = await nextSequenceNumber(tx, 'WO-RSM', wo.whCode);
      const spawnedRsm = await tx.workOrder.create({
        data: {
          woNumber: rsmNum,
          woType: 'WO_RSM',
          status: 'RELEASED',
          whCode: wo.whCode,
          ownershipType: wo.ownershipType,
          customerId: wo.customerId,
          parentWoId: wo.id,
          rootDocRef: wo.rootDocRef,
          brandCode: wo.brandCode,
          weightGrams: wo.weightGrams,
          qtyTarget: sns.length,
          payload: { sealCode: sCode, boxCode: bCode, serialNumbers: sns },
          createdBy: req.user.username,
          notes: `Auto-Spawn Resume H+1 dari ${wo.woNumber}`,
        },
      });

      await logAudit(tx, req, 'WO_HLD_EXECUTED', `${wo.woNumber}: Hold ${bCode} (${sCode}) ke ${cab.code} -> ${spawnedRsm.woNumber}`, wo.woNumber);
      return { box, spawnedWo: spawnedRsm };
    });

    return sendSuccess(res, result, `Hold Cut-Off berhasil -> menerbitkan ${result.spawnedWo.woNumber} untuk H+1`);
  } catch (err) {
    return handleErr(res, err, 'Gagal eksekusi Hold Cut-Off');
  }
};

const execResumeHold = async (req, res) => {
  try {
    const { woNumber, holdSealCode } = req.body;
    const sCode = String(holdSealCode || '').trim().toUpperCase();
    if (!sCode) return sendError(res, 'holdSealCode wajib discan', 400);

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_RSM']);
      const seal = await tx.qrSeal.findUnique({ where: { sealCode: sCode }, include: { box: { include: { items: true } } } });
      if (!seal || seal.status !== 'HOLD_ACTIVE' || !seal.box) {
        throw Object.assign(new Error(`Segel Hold ${sCode} tidak aktif (${seal?.status || 'NOT_FOUND'})`), { statusCode: 400 });
      }

      const sns = seal.box.items.map((i) => i.id);
      await tx.qrSeal.update({
        where: { id: seal.id },
        data: { status: 'VOID', voidedBy: req.user.username, voidReason: 'RESUME_HOLD_H1', voidedAt: new Date() },
      });
      await tx.vaultBox.update({
        where: { id: seal.box.id },
        data: { status: 'EMPTY', cabinetId: null, activeSealId: null },
      });
      await tx.item.updateMany({
        where: { id: { in: sns } },
        data: { currentStatus: 'PENDING_RCV', boxId: null, cabinetId: null },
      });

      for (const sn of sns) {
        await tx.itemHistory.create({
          data: {
            itemId: sn,
            woNumber: wo.woNumber,
            event: 'HOLD_RESUMED_H1',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: req.outletCode || 'OUTLET-VAULT',
            scannerId: req.scannerId,
            sealCode: sCode,
            details: `Resume H+1: Segel Hold ${sCode} VOID, lanjut uji QC`,
          },
        });
      }

      await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });

      const tqcNum = await nextSequenceNumber(tx, 'WO-TQC', wo.whCode);
      const spawnedTqc = await tx.workOrder.create({
        data: {
          woNumber: tqcNum,
          woType: 'WO_TQC',
          status: 'RELEASED',
          whCode: wo.whCode,
          ownershipType: wo.ownershipType,
          customerId: wo.customerId,
          parentWoId: wo.id,
          rootDocRef: wo.rootDocRef,
          brandCode: wo.brandCode,
          weightGrams: wo.weightGrams,
          qtyTarget: sns.length,
          payload: { serialNumbers: sns },
          createdBy: req.user.username,
          notes: `Lanjutan QC H+1 dari ${wo.woNumber}`,
        },
      });

      await logAudit(tx, req, 'WO_RSM_EXECUTED', `${wo.woNumber}: Segel Hold ${sCode} VOID -> ${spawnedTqc.woNumber}`, wo.woNumber);
      return { voidedSeal: sCode, spawnedWo: spawnedTqc };
    });

    return sendSuccess(res, result, `Resume H+1 selesai (${result.voidedSeal} VOID) -> menerbitkan ${result.spawnedWo.woNumber}`);
  } catch (err) {
    return handleErr(res, err, 'Gagal eksekusi Resume Hold');
  }
};

// =====================================================================
// 3. WO-TQC (QC PASS -> SEAL BOX + WO-STG | DEFECT -> FOTO + WO-QRT)
// =====================================================================

const execTagQc = async (req, res) => {
  try {
    const {
      woNumber,
      sourceSealCode,
      passedSerials = [],
      boxCode,
      sealCode,
      stagingCabinetCode,
      defectSerials = [],
      defectBoxCode,
      defectSealCode,
      quarantineCabinetCode,
      defectReason = 'Cacat fisik / berat di luar toleransi',
      defectPhoto = '',
      holdSerials = [],
      holdBoxCode,
      holdSealCode,
      qcCabinetCode,
    } = req.body;

    const passSns = normalizeSerials(passedSerials);
    const defSns = normalizeSerials(defectSerials);
    const holdSns = normalizeSerials(holdSerials);
    if (passSns.length === 0 && defSns.length === 0 && holdSns.length === 0) {
      return sendError(res, 'Minimal isi salah satu: item lolos QC, defect, atau hold H+1', 400);
    }

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_TQC']);
      const spawned = [];

      // Buka (VOID) segel box sumber yang sedang di-QC jika ada
      const srcSealStr = String(sourceSealCode || wo.payload?.sealCode || '').trim().toUpperCase();
      if (srcSealStr) {
        const srcSeal = await tx.qrSeal.findUnique({ where: { sealCode: srcSealStr }, include: { box: true } });
        if (srcSeal && (srcSeal.status === 'ACTIVE' || srcSeal.status === 'HOLD_ACTIVE')) {
          await tx.qrSeal.update({
            where: { id: srcSeal.id },
            data: { status: 'VOID', voidedBy: req.user.username, voidReason: 'OPENED_FOR_QC', voidedAt: new Date() },
          });
          if (srcSeal.box) {
            await tx.vaultBox.update({
              where: { id: srcSeal.box.id },
              data: { status: 'EMPTY', cabinetId: null, activeSealId: null },
            });
          }
        }
      }

      if (passSns.length > 0) {
        const bCode = String(boxCode || '').trim().toUpperCase();
        const rawPassSeal = String(sealCode || '').trim().toUpperCase();
        if (!bCode) throw Object.assign(new Error('Kode Box Lolos QC wajib diisi'), { statusCode: 400 });
        const sCode = !rawPassSeal || rawPassSeal === 'AUTO' ? await nextAutoSealCode(tx) : rawPassSeal;

        const sealCheck = await tx.qrSeal.findUnique({ where: { sealCode: sCode } });
        if (sealCheck && sealCheck.status !== 'UNUSED') {
          throw Object.assign(new Error(`Segel QR ${sCode} sudah terpakai (${sealCheck.status})`), { statusCode: 409 });
        }

        const sCab = stagingCabinetCode
          ? await tx.cabinet.findFirst({ where: { OR: [{ code: stagingCabinetCode }, { qrCode: stagingCabinetCode }] } })
          : await tx.cabinet.findFirst({ where: { warehouseCode: wo.whCode, zoneType: 'S' } });

        const seal = sealCheck
          ? await tx.qrSeal.update({ where: { id: sealCheck.id }, data: { status: 'ACTIVE', woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } })
          : await tx.qrSeal.create({ data: { sealCode: sCode, status: 'ACTIVE', woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } });

        const box = await activateOrCreateBox(tx, bCode, {
          brandCode: wo.brandCode || 'A',
          weightGrams: Number(wo.weightGrams || 500),
          ownershipType: wo.ownershipType,
          customerId: wo.customerId,
          status: 'SEALED',
          outletCode: 'OUTLET-VAULT',
          cabinetId: sCab?.id || null,
          activeSealId: seal.id,
        });
        if (sCab) {
          const slot = await allocateCabinetBin(tx, sCab.id, null, null, box.id);
          await setBoxBinPosition(tx, box.id, slot.level, slot.binCode);
        } else {
          await setBoxBinPosition(tx, box.id, null, null);
        }
        await tx.qrSeal.update({ where: { id: seal.id }, data: { boxId: box.id } });

        await tx.item.updateMany({
          where: { id: { in: passSns } },
          data: { currentStatus: 'IN_BOX', boxId: box.id, cabinetId: sCab?.id || null },
        });

        for (const sn of passSns) {
          await tx.itemHistory.create({
            data: {
              itemId: sn,
              woNumber: wo.woNumber,
              event: 'QC_PASSED_BOX_SEALED',
              actor: req.user.username,
              actorRole: req.user.role,
              outletCode: req.outletCode || 'OUTLET-VAULT',
              scannerId: req.scannerId,
              boxCode: bCode,
              sealCode: sCode,
              details: `Lolos QC, dikemas ke ${bCode} dengan Segel QR ${sCode}`,
            },
          });
        }

        const stgNum = await nextSequenceNumber(tx, 'WO-STG', wo.whCode);
        const stgWo = await tx.workOrder.create({
          data: {
            woNumber: stgNum,
            woType: 'WO_STG',
            status: 'RELEASED',
            whCode: wo.whCode,
            ownershipType: wo.ownershipType,
            customerId: wo.customerId,
            parentWoId: wo.id,
            rootDocRef: wo.rootDocRef,
            brandCode: wo.brandCode,
            weightGrams: wo.weightGrams,
            qtyTarget: passSns.length,
            payload: { boxCode: bCode, sealCode: sCode, serialNumbers: passSns },
            createdBy: req.user.username,
            notes: `Auto-Spawn Staging dari ${wo.woNumber}`,
          },
        });
        spawned.push(stgWo);
      }

      if (defSns.length > 0) {
        const dbCode = String(defectBoxCode || '').trim().toUpperCase();
        const rawDefSeal = String(defectSealCode || '').trim().toUpperCase();
        if (!dbCode) {
          throw Object.assign(new Error('Kode Box Defect wajib diisi untuk keping tidak lolos QC'), { statusCode: 400 });
        }
        const dsCode = !rawDefSeal || rawDefSeal === 'AUTO' ? await nextAutoSealCode(tx) : rawDefSeal;

        const defSealCheck = await tx.qrSeal.findUnique({ where: { sealCode: dsCode } });
        if (defSealCheck && defSealCheck.status !== 'UNUSED') {
          throw Object.assign(new Error(`Segel QR Defect ${dsCode} sudah terpakai (${defSealCheck.status})`), { statusCode: 409 });
        }

        const qCab = quarantineCabinetCode
          ? await tx.cabinet.findFirst({ where: { OR: [{ code: quarantineCabinetCode }, { qrCode: quarantineCabinetCode }] } })
          : await tx.cabinet.findFirst({ where: { warehouseCode: wo.whCode, zoneType: 'Q' } });

        const defSeal = defSealCheck
          ? await tx.qrSeal.update({ where: { id: defSealCheck.id }, data: { status: 'ACTIVE', woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } })
          : await tx.qrSeal.create({ data: { sealCode: dsCode, status: 'ACTIVE', woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } });

        const defBox = await activateOrCreateBox(tx, dbCode, {
          brandCode: wo.brandCode || 'A',
          weightGrams: Number(wo.weightGrams || 500),
          ownershipType: wo.ownershipType,
          customerId: wo.customerId,
          status: 'QUARANTINE',
          outletCode: 'OUTLET-VAULT',
          cabinetId: qCab?.id || null,
          activeSealId: defSeal.id,
        });
        if (qCab) {
          const slot = await allocateCabinetBin(tx, qCab.id, null, null, defBox.id);
          await setBoxBinPosition(tx, defBox.id, slot.level, slot.binCode);
        } else {
          await setBoxBinPosition(tx, defBox.id, null, null);
        }
        await tx.qrSeal.update({ where: { id: defSeal.id }, data: { boxId: defBox.id } });

        await tx.item.updateMany({
          where: { id: { in: defSns } },
          data: {
            currentStatus: 'QC_DEFECT',
            boxId: defBox.id,
            cabinetId: qCab?.id || null,
            defectReason,
            defectPhoto: defectPhoto || null,
          },
        });
        for (const sn of defSns) {
          await tx.itemHistory.create({
            data: {
              itemId: sn,
              woNumber: wo.woNumber,
              event: 'QC_DEFECT_ISOLATED',
              actor: req.user.username,
              actorRole: req.user.role,
              outletCode: req.outletCode || 'OUTLET-VAULT',
              scannerId: req.scannerId,
              boxCode: dbCode,
              sealCode: dsCode,
              cabinetCode: qCab?.code || null,
              details: `Gagal QC (Defect): ${defectReason} → masuk ${dbCode} (${dsCode})${qCab ? ` di ${qCab.code}` : ''}`,
            },
          });
        }

        const qrtNum = await nextSequenceNumber(tx, 'WO-QRT', wo.whCode);
        const qrtWo = await tx.workOrder.create({
          data: {
            woNumber: qrtNum,
            woType: 'WO_QRT',
            status: 'RELEASED',
            whCode: wo.whCode,
            ownershipType: wo.ownershipType,
            customerId: wo.customerId,
            parentWoId: wo.id,
            rootDocRef: wo.rootDocRef,
            brandCode: wo.brandCode,
            weightGrams: wo.weightGrams,
            qtyTarget: defSns.length,
            targetCabinetCode: qCab?.code || null,
            payload: { boxCode: dbCode, sealCode: dsCode, defectSerials: defSns, defectReason },
            createdBy: req.user.username,
            notes: `Auto-Spawn Karantina Defect dari ${wo.woNumber}`,
          },
        });
        spawned.push(qrtWo);
      }

      if (holdSns.length > 0) {
        const hbCode = String(holdBoxCode || '').trim().toUpperCase();
        const rawHoldSeal = String(holdSealCode || '').trim().toUpperCase();
        if (!hbCode) {
          throw Object.assign(new Error('Kode Box Hold QC wajib diisi untuk keping yang di-Hold sampai besok'), { statusCode: 400 });
        }
        const hsCode = !rawHoldSeal || rawHoldSeal === 'AUTO' ? await nextAutoSealCode(tx) : rawHoldSeal;

        const holdSealCheck = await tx.qrSeal.findUnique({ where: { sealCode: hsCode } });
        if (holdSealCheck && holdSealCheck.status !== 'UNUSED') {
          throw Object.assign(new Error(`Segel Hold ${hsCode} sudah terpakai (${holdSealCheck.status})`), { statusCode: 409 });
        }

        const qcCab = qcCabinetCode
          ? await tx.cabinet.findFirst({ where: { OR: [{ code: qcCabinetCode }, { qrCode: qcCabinetCode }] } })
          : await tx.cabinet.findFirst({ where: { warehouseCode: wo.whCode, zoneType: { in: ['C', 'Q'] } } });

        const holdSeal = holdSealCheck
          ? await tx.qrSeal.update({ where: { id: holdSealCheck.id }, data: { status: 'HOLD_ACTIVE', woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } })
          : await tx.qrSeal.create({ data: { sealCode: hsCode, status: 'HOLD_ACTIVE', woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } });

        const holdBox = await activateOrCreateBox(tx, hbCode, {
          brandCode: wo.brandCode || 'A',
          weightGrams: Number(wo.weightGrams || 500),
          ownershipType: wo.ownershipType,
          customerId: wo.customerId,
          status: 'HOLD',
          outletCode: 'OUTLET-VAULT',
          cabinetId: qcCab?.id || null,
          activeSealId: holdSeal.id,
        });
        if (qcCab) {
          const slot = await allocateCabinetBin(tx, qcCab.id, null, null, holdBox.id);
          await setBoxBinPosition(tx, holdBox.id, slot.level, slot.binCode);
        } else {
          await setBoxBinPosition(tx, holdBox.id, null, null);
        }
        await tx.qrSeal.update({ where: { id: holdSeal.id }, data: { boxId: holdBox.id } });

        await tx.item.updateMany({
          where: { id: { in: holdSns } },
          data: { currentStatus: 'HOLD_QUARANTINE', boxId: holdBox.id, cabinetId: qcCab?.id || null },
        });

        for (const sn of holdSns) {
          await tx.itemHistory.create({
            data: {
              itemId: sn,
              woNumber: wo.woNumber,
              event: 'QC_HOLD_SEALED',
              actor: req.user.username,
              actorRole: req.user.role,
              outletCode: req.outletCode || 'OUTLET-VAULT',
              scannerId: req.scannerId,
              boxCode: hbCode,
              sealCode: hsCode,
              cabinetCode: qcCab?.code || null,
              details: `Hold QC H+1: dikemas ke ${hbCode} (${hsCode})${qcCab ? ` di lemari ${qcCab.code}` : ''}`,
            },
          });
        }

        const rsmNum = await nextSequenceNumber(tx, 'WO-RSM', wo.whCode);
        const rsmWo = await tx.workOrder.create({
          data: {
            woNumber: rsmNum,
            woType: 'WO_RSM',
            status: 'RELEASED',
            whCode: wo.whCode,
            ownershipType: wo.ownershipType,
            customerId: wo.customerId,
            parentWoId: wo.id,
            rootDocRef: wo.rootDocRef,
            brandCode: wo.brandCode,
            weightGrams: wo.weightGrams,
            qtyTarget: holdSns.length,
            targetCabinetCode: qcCab?.code || null,
            payload: { boxCode: hbCode, sealCode: hsCode, serialNumbers: holdSns },
            createdBy: req.user.username,
            notes: `Auto-Spawn Hold QC H+1 dari ${wo.woNumber}`,
          },
        });
        spawned.push(rsmWo);
      }

      await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });
      await logAudit(
        tx,
        req,
        'WO_TQC_EXECUTED',
        `${wo.woNumber}: Pass ${passSns.length}, Defect ${defSns.length}, Hold H+1 ${holdSns.length}`,
        wo.woNumber
      );
      return { spawnedWos: spawned };
    }, { maxWait: 10000, timeout: 30000 });

    return sendSuccess(res, result, `QC selesai, menerbitkan ${result.spawnedWos.map((w) => w.woNumber).join(', ')}`);
  } catch (err) {
    return handleErr(res, err, 'Gagal eksekusi WO-TQC');
  }
};

// =====================================================================
// 4. WO-QRT (KARANTINA & DISPOSISI RETUR SJ-RTR ATAU RE-QC)
// =====================================================================

const execQuarantine = async (req, res) => {
  try {
    const { woNumber, action = 'RETURN_VENDOR', serialNumbers, quarantineCabinetCode = '10Q1A01', receiverName = 'Petugas Produsen' } = req.body;
    const sns = normalizeSerials(serialNumbers);
    if (sns.length === 0) return sendError(res, 'serialNumbers wajib diisi', 400);

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_QRT']);
      const cab = await tx.cabinet.findFirst({ where: { code: quarantineCabinetCode } });

      // Catat box asal dari item sebelum dikeluarkan/disposisi
      const itemsBefore = await tx.item.findMany({
        where: { id: { in: sns } },
        select: { id: true, boxId: true },
      });
      const affectedBoxIds = Array.from(new Set(itemsBefore.map((i) => i.boxId).filter(Boolean)));
      // Sertakan juga boxCode dari payload WO-QRT jika ada
      if (wo.payload?.boxCode) {
        const payloadBox = await tx.vaultBox.findUnique({ where: { boxCode: wo.payload.boxCode } });
        if (payloadBox && !affectedBoxIds.includes(payloadBox.id)) affectedBoxIds.push(payloadBox.id);
      }

      if (action === 'RE_QC') {
        await tx.item.updateMany({
          where: { id: { in: sns } },
          data: { currentStatus: 'PENDING_RCV', boxId: null, cabinetId: cab?.id || null },
        });

        // Buka segel box (VOID permanen) & dispose box jika sudah kosong
        for (const bId of affectedBoxIds) {
          const activeSeals = await tx.qrSeal.findMany({
            where: { boxId: bId, status: { in: ['ACTIVE', 'HOLD_ACTIVE'] } },
          });
          for (const sl of activeSeals) {
            await tx.qrSeal.update({
              where: { id: sl.id },
              data: {
                status: 'VOID',
                voidedBy: req.user.username,
                voidReason: 'QUARANTINE_RE_QC',
                voidedAt: new Date(),
              },
            });
          }
          const remainingCount = await tx.item.count({ where: { boxId: bId } });
          if (remainingCount === 0) {
            await tx.vaultBox.update({
              where: { id: bId },
              data: { status: 'EMPTY', cabinetId: null, activeSealId: null },
            });
            await setBoxBinPosition(tx, bId, null, null);
          } else {
            const newSealCode = await nextAutoSealCode(tx);
            const newSeal = await tx.qrSeal.create({
              data: {
                sealCode: newSealCode,
                boxId: bId,
                status: 'ACTIVE',
                woNumber: wo.woNumber,
                activatedBy: req.user.username,
                activatedAt: new Date(),
              },
            });
            await tx.vaultBox.update({
              where: { id: bId },
              data: { activeSealId: newSeal.id },
            });
          }
        }

        const tqcNum = await nextSequenceNumber(tx, 'WO-TQC', wo.whCode);
        const reTqc = await tx.workOrder.create({
          data: {
            woNumber: tqcNum,
            woType: 'WO_TQC',
            status: 'RELEASED',
            whCode: wo.whCode,
            ownershipType: wo.ownershipType,
            customerId: wo.customerId,
            parentWoId: wo.id,
            rootDocRef: wo.rootDocRef,
            brandCode: wo.brandCode,
            weightGrams: wo.weightGrams,
            qtyTarget: sns.length,
            payload: { serialNumbers: sns },
            createdBy: req.user.username,
            notes: `Re-QC dari ${wo.woNumber}`,
          },
        });
        await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });
        await logAudit(tx, req, 'WO_QRT_REQC', `${wo.woNumber}: Disposisi Re-QC (segel VOID) -> ${reTqc.woNumber}`, wo.woNumber);
        return { spawnedWo: reTqc };
      }

      // RETURN_VENDOR -> Terbitkan SJ-RTR (Menunggu Diambil); box & item tetap di Lemari Karantina sampai SJ selesai diambil
      const sj = await createDeliveryNoteTx(tx, {
        sjType: 'RTR',
        whCode: wo.whCode,
        woNumber: wo.woNumber,
        rootDocRef: wo.rootDocRef,
        origin: `${req.outletCode || 'OUTLET-VAULT'} (Karantina ${wo.targetCabinetCode || quarantineCabinetCode})`,
        destination: receiverName,
        brandCode: wo.brandCode || 'A',
        weightGrams: Number(wo.weightGrams || 500),
        serialList: sns,
        issuedBy: req.user.username,
        receiverName,
      });

      await tx.itemHistory.createMany({
        data: sns.map((sn) => ({
          itemId: sn,
          woNumber: wo.woNumber,
          event: 'QUARANTINE_SJ_ISSUED',
          actor: req.user.username,
          actorRole: req.user.role,
          outletCode: req.outletCode || 'OUTLET-VAULT',
          scannerId: req.scannerId,
          details: `Menunggu pengambilan produsen via ${sj.sjNumber} (stok tetap di lemari karantina sampai SJ Selesai Diambil)`,
        })),
      });

      await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });
      await logAudit(tx, req, 'WO_QRT_RETURN_ISSUED', `${wo.woNumber}: Terbit ${sj.sjNumber} (${sns.length} keping, menunggu diambil produsen)`, wo.woNumber);
      return { deliveryNote: sj };
    }, { maxWait: 10000, timeout: 30000 });

    return sendSuccess(
      res,
      result,
      result.deliveryNote
        ? `Surat Jalan ${result.deliveryNote.sjNumber} terbit (Menunggu Diambil). Lemari karantina akan berkurang saat SJ ditandai Selesai Diambil.`
        : `Re-QC dijadwalkan (${result.spawnedWo.woNumber})`
    );
  } catch (err) {
    return handleErr(res, err, 'Gagal eksekusi Karantina');
  }
};

// =====================================================================
// 5. WO-STG (STAGING -> AUTO-SPAWN WO-PTW) & WO-PTW (PUT-AWAY)
// =====================================================================

const execStaging = async (req, res) => {
  try {
    const { woNumber, sealCode } = req.body;
    const sCode = String(sealCode || '').trim().toUpperCase();
    if (!sCode) return sendError(res, 'sealCode wajib discan', 400);

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_STG']);
      const seal = await tx.qrSeal.findUnique({ where: { sealCode: sCode }, include: { box: { include: { items: true } } } });
      if (!seal || seal.status !== 'ACTIVE' || !seal.box) {
        throw Object.assign(new Error(`Segel ${sCode} tidak aktif`), { statusCode: 400 });
      }

      await tx.item.updateMany({ where: { boxId: seal.box.id }, data: { currentStatus: 'IN_STAGING' } });
      await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });

      const ptwNum = await nextSequenceNumber(tx, 'WO-PTW', wo.whCode);
      const spawnedPtw = await tx.workOrder.create({
        data: {
          woNumber: ptwNum,
          woType: 'WO_PTW',
          status: 'RELEASED',
          whCode: wo.whCode,
          ownershipType: seal.box.ownershipType,
          customerId: seal.box.customerId,
          parentWoId: wo.id,
          rootDocRef: wo.rootDocRef,
          brandCode: seal.box.brandCode,
          weightGrams: seal.box.weightGrams,
          qtyTarget: seal.box.items.length,
          payload: { boxCode: seal.box.boxCode, sealCode: sCode },
          createdBy: req.user.username,
          notes: `Auto-Spawn Put-Away Vault dari ${wo.woNumber}`,
        },
      });

      await logAudit(tx, req, 'WO_STG_EXECUTED', `${wo.woNumber}: ${seal.box.boxCode} (${sCode}) siap di Staging -> ${spawnedPtw.woNumber}`, wo.woNumber);
      return { spawnedWo: spawnedPtw };
    });

    return sendSuccess(res, result, `Staging selesai -> menerbitkan ${result.spawnedWo.woNumber}`);
  } catch (err) {
    return handleErr(res, err, 'Gagal eksekusi Staging');
  }
};

const execPutaway = async (req, res) => {
  try {
    const { woNumber, cabinetQrOrCode, sealCode, epcList = [], level, binCode } = req.body;
    const cabKey = String(cabinetQrOrCode || '').trim().toUpperCase();
    if (!cabKey) return sendError(res, 'QR/Kode Lemari tujuan wajib diisi', 400);

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_PTW']);
      const cab = await tx.cabinet.findFirst({ where: { OR: [{ code: cabKey }, { qrCode: cabKey }] }, include: { location: true } });
      if (!cab) throw Object.assign(new Error(`Lemari ${cabKey} tidak ditemukan`), { statusCode: 404 });

      assertCustodianSingleOutlet(req, cab.warehouseCode || wo.whCode, `Put-Away ke Lemari ${cab.code}`);
      if (wo.whCode && cab.warehouseCode && String(wo.whCode) !== String(cab.warehouseCode)) {
        throw Object.assign(new Error(`Lemari ${cab.code} (WH ${cab.warehouseCode}) tidak sesuai dengan Gudang WO ${wo.woNumber} (WH ${wo.whCode})`), { statusCode: 400 });
      }
      assertVaultOrHubCabinet(cab, 'Put-Away');

      // HUB RFID PUTAWAY (WH != 10 / HUB)
      if (cab.location?.type === 'HUB' || (cab.warehouseCode && cab.warehouseCode !== '10') || (wo.whCode && wo.whCode !== '10')) {
        const hubWh = cab.warehouseCode || wo.whCode || req.warehouseCode || '20';
        const hubOutletCode = cab.location?.code || req.outletCode || 'JKT-HUB';
        const epcs = normalizeSerials(epcList);
        if (epcs.length === 0) throw Object.assign(new Error('Daftar EPC RFID wajib diisi untuk Put-Away Hub'), { statusCode: 400 });

        const items = await tx.item.findMany({ where: { rfidTag: { in: epcs } } });
        if (items.length === 0) throw Object.assign(new Error('Tag RFID tidak ditemukan'), { statusCode: 404 });

        for (const it of items) {
          if (!isCabinetRuleAllowed(cab, it.productCode, it.weight)) {
            throw Object.assign(new Error(`Ditolak Filter Lemari Hub ${cab.code}: tidak mengizinkan Merk ${it.productCode} ${it.weight}g`), { statusCode: 400 });
          }
        }

        const binSlot = await allocateCabinetBin(tx, cab.id, level, binCode);
        const slotLevel = binSlot.level;
        const slotBin = binSlot.binCode;
        const hubCabMeta = await tx.$queryRaw`
          SELECT c."sizeCategory" AS "cabSize", mc."sizeCategory" AS "mcSize", mc."levelConfigs" AS "levelConfigs"
          FROM "cabinets" c
          LEFT JOIN "master_cabinets" mc ON mc."id" = c."masterCabinetId"
          WHERE c."id" = ${cab.id} LIMIT 1
        `;
        const hubLevelSize = getCabinetLevelSizeCategory(
          { sizeCategory: hubCabMeta[0]?.cabSize },
          { sizeCategory: hubCabMeta[0]?.mcSize, levelConfigs: hubCabMeta[0]?.levelConfigs },
          slotLevel
        );
        const hubItemSize = getSizeCategoryFromWeight(items[0].weight);
        if (hubItemSize !== hubLevelSize) {
          throw Object.assign(
            new Error(`Ditolak Kategori Ukuran: Emas ${items[0].weight}g berkategori ${hubItemSize}, sedangkan Rak ${slotLevel} di ${cab.code} berkategori ${hubLevelSize}`),
            { statusCode: 400 }
          );
        }
        const slotLabel = slotLevel || slotBin ? ` [Rak ${slotLevel || '-'} • ${slotBin || '-'}]` : '';

        await tx.item.updateMany({
          where: { id: { in: items.map((i) => i.id) } },
          data: { currentStatus: 'IN_HUB', outletCode: hubOutletCode, cabinetId: cab.id },
        });
        await setItemsBinPosition(tx, items.map((i) => i.id), slotLevel, slotBin);

        for (const it of items) {
          await tx.itemHistory.create({
            data: {
              itemId: it.id,
              woNumber: wo.woNumber,
              event: 'HUB_PUTAWAY_IN_HUB',
              actor: req.user.username,
              actorRole: req.user.role,
              outletCode: hubOutletCode,
              scannerId: req.scannerId,
              cabinetCode: cab.code,
              rfidEpc: it.rfidTag,
              details: `Bulk Put-Away RFID masuk ${cab.code}${slotLabel} (${hubOutletCode} / IN_HUB)`,
            },
          });
        }

        await appendStockCardLedger(tx, {
          woNumber: wo.woNumber,
          sourceDocNumber: wo.rootDocRef,
          sealOrRfid: `${items.length} RFID Tags`,
          ownershipType: items[0].ownershipType,
          customerId: items[0].customerId,
          whCode: hubWh,
          cabinetCode: cab.code,
          brandCode: items[0].productCode,
          weightPerPcs: items[0].weight,
          mutationType: 'HUB_IN',
          inPcs: items.length,
          officerCst: req.user.username,
        });

        await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });
        await logAudit(tx, req, 'WO_PTW_HUB_EXECUTED', `${wo.woNumber}: ${items.length} RFID masuk ${cab.code}${slotLabel} (${hubOutletCode})`, wo.woNumber);
        return { mode: 'HUB_RFID', cabinetCode: cab.code, level: slotLevel, binCode: slotBin, outletCode: hubOutletCode, count: items.length };
      }

      // VAULT QR BOX PUTAWAY (WH 10)
      if (!['QR_OFFLINE', 'RFID_PRINTER_ENCODER'].includes(req.scannerDevice?.techType) && req.user.role !== 'SUPER_ADMIN') {
        throw Object.assign(
          new Error(`Perangkat ${req.scannerId} (${req.scannerDevice?.techType}) tidak kompatibel untuk Put-Away QR Vault`),
          { statusCode: 403 }
        );
      }
      const vaultOutletCode = cab.location?.code || req.outletCode || 'OUTLET-VAULT';
      const vaultWh = cab.warehouseCode || wo.whCode || '10';
      const sCode = String(sealCode || '').trim().toUpperCase();
      if (!sCode) throw Object.assign(new Error('sealCode wajib discan untuk Put-Away Vault'), { statusCode: 400 });

      const seal = await tx.qrSeal.findUnique({ where: { sealCode: sCode }, include: { box: { include: { items: true } } } });
      if (!seal || seal.status !== 'ACTIVE' || !seal.box) {
        throw Object.assign(new Error(`Segel ${sCode} tidak aktif (${seal?.status || 'NOT_FOUND'})`), { statusCode: 400 });
      }
      const box = seal.box;
      if (box.outletCode && box.outletCode !== 'OUTLET-VAULT' && box.outletCode !== vaultOutletCode) {
        throw Object.assign(
          new Error(`Box ${box.boxCode} terdaftar milik outlet ${box.outletCode}, bukan ${vaultOutletCode}`),
          { statusCode: 403 }
        );
      }
      if (!isCabinetRuleAllowed(cab, box.brandCode, box.weightGrams)) {
        throw Object.assign(
          new Error(`Ditolak Filter Lemari (UC-02): ${cab.code} hanya mengizinkan ${JSON.stringify(cab.allowedRules)}, tidak cocok untuk Merk ${box.brandCode} ${box.weightGrams}g`),
          { statusCode: 400 }
        );
      }

      const [boxMetaRows, cabMetaRows] = await Promise.all([
        tx.$queryRaw`SELECT "sizeCategory", "homeCabinetId", "level", "binCode" FROM "vault_boxes" WHERE "id" = ${box.id} LIMIT 1`,
        tx.$queryRaw`
          SELECT c."sizeCategory" AS "cabSize", mc."sizeCategory" AS "mcSize", mc."levelConfigs" AS "levelConfigs"
          FROM "cabinets" c
          LEFT JOIN "master_cabinets" mc ON mc."id" = c."masterCabinetId"
          WHERE c."id" = ${cab.id} LIMIT 1
        `,
      ]);
      const boxMeta = boxMetaRows[0] || {};
      const prefLevel = level || (boxMeta.homeCabinetId === cab.id ? boxMeta.level : null);
      const prefBin = binCode || (boxMeta.homeCabinetId === cab.id ? boxMeta.binCode : null);

      const slot = await allocateCabinetBin(tx, cab.id, prefLevel, prefBin, box.id);
      const boxSizeCat = boxMeta.sizeCategory || getSizeCategoryFromWeight(box.weightGrams);
      const targetLevelSize = getCabinetLevelSizeCategory(
        { sizeCategory: cabMetaRows[0]?.cabSize },
        { sizeCategory: cabMetaRows[0]?.mcSize, levelConfigs: cabMetaRows[0]?.levelConfigs },
        slot.level
      );
      if (boxSizeCat !== targetLevelSize) {
        throw Object.assign(
          new Error(`Ditolak Kategori Ukuran: Box ${box.boxCode} berkategori ${boxSizeCat}, sedangkan Rak ${slot.level} di ${cab.code} berkategori ${targetLevelSize}`),
          { statusCode: 400 }
        );
      }
      await tx.vaultBox.update({ where: { id: box.id }, data: { status: 'IN_VAULT', outletCode: vaultOutletCode, cabinetId: cab.id } });
      await setBoxBinPosition(tx, box.id, slot.level, slot.binCode);
      await tx.item.updateMany({ where: { boxId: box.id }, data: { currentStatus: 'IN_VAULT', outletCode: vaultOutletCode, cabinetId: cab.id } });

      for (const it of box.items) {
        await tx.itemHistory.create({
          data: {
            itemId: it.id,
            woNumber: wo.woNumber,
            event: 'VAULT_PUTAWAY_IN_VAULT',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: vaultOutletCode,
            scannerId: req.scannerId,
            boxCode: box.boxCode,
            sealCode: sCode,
            cabinetCode: cab.code,
            details: `Put-Away ${box.boxCode} (${sCode}) ke ${cab.code}`,
          },
        });
      }

      await appendStockCardLedger(tx, {
        woNumber: wo.woNumber,
        sourceDocNumber: wo.rootDocRef,
        sealOrRfid: sCode,
        ownershipType: box.ownershipType,
        customerId: box.customerId,
        whCode: vaultWh,
        cabinetCode: cab.code,
        brandCode: box.brandCode,
        weightPerPcs: box.weightGrams,
        mutationType: 'PUTAWAY_IN',
        inPcs: box.items.length,
        officerCst: req.user.username,
      });

      await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });
      await logAudit(tx, req, 'WO_PTW_VAULT_EXECUTED', `${wo.woNumber}: ${box.boxCode} (${sCode}) disimpan di ${cab.code}`, wo.woNumber);
      return { mode: 'VAULT_QR', cabinetCode: cab.code, boxCode: box.boxCode, count: box.items.length };
    });

    return sendSuccess(res, result, `Put-Away berhasil ke ${result.cabinetCode} (${result.count} keping)`);
  } catch (err) {
    return handleErr(res, err, 'Gagal eksekusi Put-Away');
  }
};

// =====================================================================
// 6. WO-TOP (TOP-UP BOX) & WO-MOV (MUTASI PENUH / SEBAGIAN)
// =====================================================================

const execTopupBox = async (req, res) => {
  try {
    const { woNumber, oldSealCode, newSealCode, addedSerialNumbers, cabinetQrOrCode } = req.body;
    const oldCode = String(oldSealCode || '').trim().toUpperCase();
    const newCode = String(newSealCode || '').trim().toUpperCase();
    const addedSns = normalizeSerials(addedSerialNumbers);
    if (!oldCode || !newCode || addedSns.length === 0) {
      return sendError(res, 'oldSealCode, newSealCode, dan addedSerialNumbers wajib diisi', 400);
    }

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_TOP']);
      const oldSeal = await tx.qrSeal.findUnique({
        where: { sealCode: oldCode },
        include: { box: { include: { items: true, cabinet: { include: { location: true } } } } },
      });
      if (!oldSeal || oldSeal.status !== 'ACTIVE' || !oldSeal.box) {
        throw Object.assign(new Error(`Segel lama ${oldCode} tidak aktif`), { statusCode: 400 });
      }
      const newCheck = await tx.qrSeal.findUnique({ where: { sealCode: newCode } });
      if (newCheck && newCheck.status !== 'UNUSED') {
        throw Object.assign(new Error(`Segel baru ${newCode} sudah dipakai (${newCheck.status})`), { statusCode: 409 });
      }

      const box = oldSeal.box;
      assertCustodianSourceBox(req, box, wo, 'Top-Up Box');
      const prod = await tx.product.findUnique({ where: { code: box.brandCode } });
      const targetCab = cabinetQrOrCode
        ? await tx.cabinet.findFirst({ where: { OR: [{ code: cabinetQrOrCode }, { qrCode: cabinetQrOrCode }] }, include: { location: true } })
        : box.cabinet;
      if (!targetCab) throw Object.assign(new Error(`Lemari tujuan ${cabinetQrOrCode || '-'} tidak ditemukan`), { statusCode: 404 });
      assertVaultOrHubCabinet(targetCab, 'Top-Up Box');
      assertCustodianSingleOutlet(req, targetCab.warehouseCode || wo.whCode, `Top-Up Box ${box.boxCode}`);
      const activeOutlet = targetCab.location?.code || box.outletCode || req.outletCode || 'OUTLET-VAULT';
      const activeWh = targetCab.warehouseCode || wo.whCode || req.warehouseCode || '10';

      await tx.qrSeal.update({
        where: { id: oldSeal.id },
        data: { status: 'VOID', voidedBy: req.user.username, voidReason: `TOPUP_${wo.woNumber}`, voidedAt: new Date() },
      });

      const newSeal = newCheck
        ? await tx.qrSeal.update({ where: { id: newCheck.id }, data: { status: 'ACTIVE', boxId: box.id, woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } })
        : await tx.qrSeal.create({ data: { sealCode: newCode, status: 'ACTIVE', boxId: box.id, woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } });

      await tx.vaultBox.update({
        where: { id: box.id },
        data: { activeSealId: newSeal.id, status: 'IN_VAULT', outletCode: activeOutlet, cabinetId: targetCab.id },
      });

      const { existingMap: topupExistingMap } = await resolveOrRejectExistingItems(tx, addedSns, {
        allowInTransit: false,
        allowReentry: true,
        actionLabel: 'Top-Up Box',
      });

      for (const sn of addedSns) {
        const existingItem = topupExistingMap.get(sn);
        const itemData = {
          productCode: box.brandCode,
          brand: prod?.brandName || box.brandCode,
          weight: box.weightGrams,
          ownershipType: box.ownershipType,
          customerId: box.customerId,
          currentStatus: 'IN_VAULT',
          outletCode: activeOutlet,
          boxId: box.id,
          cabinetId: targetCab.id,
        };
        if (existingItem) {
          await tx.item.update({ where: { id: sn }, data: itemData });
        } else {
          await tx.item.create({ data: { id: sn, ...itemData } });
        }
        await tx.itemHistory.create({
          data: {
            itemId: sn,
            woNumber: wo.woNumber,
            event: 'TOPUP_BOX_ADDED',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: activeOutlet,
            scannerId: req.scannerId,
            boxCode: box.boxCode,
            sealCode: newCode,
            cabinetCode: targetCab.code,
            details: `Top-up ke ${box.boxCode} (${oldCode} VOID -> ${newCode})${existingItem ? ` [Masuk ulang dari ${existingItem.currentStatus}]` : ''}`,
          },
        });
      }

      await appendStockCardLedger(tx, {
        woNumber: wo.woNumber,
        sourceDocNumber: wo.rootDocRef,
        sealOrRfid: newCode,
        ownershipType: box.ownershipType,
        customerId: box.customerId,
        whCode: activeWh,
        cabinetCode: targetCab.code,
        brandCode: box.brandCode,
        weightPerPcs: box.weightGrams,
        mutationType: 'TOPUP_IN',
        inPcs: addedSns.length,
        officerRcv: req.user.username,
      });

      await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });
      await logAudit(tx, req, 'WO_TOP_EXECUTED', `${wo.woNumber}: Top-up ${box.boxCode} (+${addedSns.length}), ${oldCode} VOID -> ${newCode}`, wo.woNumber);
      return { boxCode: box.boxCode, totalItems: box.items.length + addedSns.length, newSealCode: newCode };
    });

    return sendSuccess(res, result, `Top-Up ${result.boxCode} berhasil (total ${result.totalItems} keping, segel ${result.newSealCode})`);
  } catch (err) {
    return handleErr(res, err, 'Gagal eksekusi Top-Up Box');
  }
};

const execMoveBox = async (req, res) => {
  try {
    const {
      woNumber,
      mode = 'FULL', // FULL | PARTIAL
      sealCode,
      destCabinetQrOrCode,
      moveSerialNumbers = [],
      targetType = 'NEW_BOX', // NEW_BOX | EXISTING_BOX
      targetBoxCode,
      targetSealCode,
      remainingNewSealCode,
      level,
      binCode,
    } = req.body;

    const sCode = String(sealCode || '').trim().toUpperCase();
    const dstKey = String(destCabinetQrOrCode || '').trim().toUpperCase();
    if (!sCode) return sendError(res, 'sealCode box asal wajib diisi', 400);

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_MOV']);
      const seal = await tx.qrSeal.findUnique({
        where: { sealCode: sCode },
        include: { box: { include: { items: true, cabinet: { include: { location: true } } } } },
      });
      if (!seal || seal.status !== 'ACTIVE' || !seal.box) {
        throw Object.assign(new Error(`Segel ${sCode} tidak aktif`), { statusCode: 400 });
      }
      const box = seal.box;
      assertCustodianSourceBox(req, box, wo, 'Mutasi Lemari');

      if (mode === 'FULL') {
        if (!dstKey) throw Object.assign(new Error('Lemari tujuan wajib dipilih'), { statusCode: 400 });
        const dstCab = await tx.cabinet.findFirst({ where: { OR: [{ code: dstKey }, { qrCode: dstKey }] }, include: { location: true } });
        if (!dstCab) throw Object.assign(new Error(`Lemari tujuan ${dstKey} tidak ditemukan`), { statusCode: 404 });
        assertVaultOrHubCabinet(dstCab, 'Mutasi Lemari');
        assertCustodianSingleOutlet(req, dstCab.warehouseCode || wo.whCode, `Lemari tujuan ${dstCab.code}`);
        if (!isCabinetRuleAllowed(dstCab, box.brandCode, box.weightGrams)) {
          throw Object.assign(new Error(`Ditolak Filter Lemari: ${dstCab.code} tidak mengizinkan Merk ${box.brandCode} ${box.weightGrams}g`), { statusCode: 400 });
        }

        const activeOutlet = dstCab.location?.code || box.outletCode || req.outletCode || 'OUTLET-VAULT';
        const slot = await allocateCabinetBin(tx, dstCab.id, level, binCode, box.id);
        await tx.vaultBox.update({ where: { id: box.id }, data: { cabinetId: dstCab.id, status: 'IN_VAULT', outletCode: activeOutlet } });
        await setBoxBinPosition(tx, box.id, slot.level, slot.binCode);
        await tx.item.updateMany({ where: { boxId: box.id }, data: { cabinetId: dstCab.id, currentStatus: 'IN_VAULT', outletCode: activeOutlet } });
        if (box.items.length > 0) {
          await tx.itemHistory.createMany({
            data: box.items.map((it) => ({
              itemId: it.id,
              woNumber: wo.woNumber,
              event: 'MUTATE_FULL_BOX',
              actor: req.user.username,
              actorRole: req.user.role,
              outletCode: activeOutlet,
              scannerId: req.scannerId,
              boxCode: box.boxCode,
              sealCode: sCode,
              cabinetCode: dstCab.code,
              details: `Mutasi penuh ke ${dstCab.code} (Segel ${sCode} tetap ACTIVE)`,
            })),
          });
        }
        await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });
        await logAudit(tx, req, 'WO_MOV_FULL', `${wo.woNumber}: ${box.boxCode} pindah ke ${dstCab.code} (Segel ${sCode} ACTIVE)`, wo.woNumber);
        return { mode: 'FULL', boxCode: box.boxCode, destCabinet: dstCab.code };
      }

      // PARTIAL MOVE / MERGE (Wajib rusak segel lama -> pindah per keping -> segel baru)
      const moveSns = normalizeSerials(moveSerialNumbers);
      const tgtBox = String(targetBoxCode || '').trim().toUpperCase();
      if (moveSns.length === 0 || !tgtBox) {
        throw Object.assign(new Error('Pilih minimal 1 keping (SN) dan targetBoxCode untuk mutasi per keping'), { statusCode: 400 });
      }
      if (tgtBox === box.boxCode) {
        throw Object.assign(new Error('Box tujuan tidak boleh sama dengan box asal'), { statusCode: 400 });
      }

      const sourceIds = new Set(box.items.map((i) => i.id));
      const invalidSns = moveSns.filter((sn) => !sourceIds.has(sn));
      if (invalidSns.length > 0) {
        throw Object.assign(new Error(`SN berikut tidak berada di ${box.boxCode}: ${invalidSns.join(', ')}`), { statusCode: 400 });
      }

      const rawTgtSeal = String(targetSealCode || '').trim().toUpperCase();
      const rawRemSeal = String(remainingNewSealCode || '').trim().toUpperCase();
      const remainingCount = box.items.length - moveSns.length;

      const tgtSeal = !rawTgtSeal || rawTgtSeal === 'AUTO' ? await nextAutoSealCode(tx) : rawTgtSeal;
      const tCheck = await tx.qrSeal.findUnique({ where: { sealCode: tgtSeal } });
      if (tCheck && tCheck.status !== 'UNUSED') {
        throw Object.assign(new Error(`Segel tujuan ${tgtSeal} sudah dipakai`), { statusCode: 409 });
      }

      // Rusak (VOID) segel lama box asal
      await tx.qrSeal.update({
        where: { id: seal.id },
        data: { status: 'VOID', voidedBy: req.user.username, voidReason: `MOV_${wo.woNumber}`, voidedAt: new Date() },
      });

      let finalBox = null;
      let finalCabinet = null;
      let mergedOldSeal = null;

      if (targetType === 'EXISTING_BOX') {
        const existingTarget = await tx.vaultBox.findUnique({
          where: { boxCode: tgtBox },
          include: {
            cabinet: { include: { location: true } },
            items: true,
            seals: { where: { status: { in: ['ACTIVE', 'HOLD_ACTIVE'] } } },
          },
        });
        if (!existingTarget || existingTarget.status !== 'IN_VAULT') {
          throw Object.assign(new Error(`Box tujuan ${tgtBox} tidak berstatus tersimpan di brankas (IN_VAULT) untuk penggabungan`), { statusCode: 404 });
        }
        assertCustodianSourceBox(req, existingTarget, wo, 'Penggabungan Box');
        if (
          existingTarget.brandCode !== box.brandCode ||
          Number(existingTarget.weightGrams) !== Number(box.weightGrams) ||
          existingTarget.ownershipType !== box.ownershipType ||
          (box.ownershipType === 'CUSTOMER' && existingTarget.customerId !== box.customerId)
        ) {
          throw Object.assign(
            new Error(
              `Ditolak Penggabungan: ${tgtBox} (Merk ${existingTarget.brandCode} ${Number(existingTarget.weightGrams)}g • ${existingTarget.ownershipType}) tidak cocok dengan ${box.boxCode} (Merk ${box.brandCode} ${Number(box.weightGrams)}g • ${box.ownershipType})`
            ),
            { statusCode: 400 }
          );
        }
        finalCabinet = existingTarget.cabinet;

        // Rusak (VOID) segel lama box tujuan sebelum digabung & disegel ulang
        for (const oldTgtSeal of existingTarget.seals) {
          await tx.qrSeal.update({
            where: { id: oldTgtSeal.id },
            data: { status: 'VOID', voidedBy: req.user.username, voidReason: `MERGE_${wo.woNumber}`, voidedAt: new Date() },
          });
          mergedOldSeal = oldTgtSeal.sealCode;
        }

        const newTgtSeal = tCheck
          ? await tx.qrSeal.update({ where: { id: tCheck.id }, data: { status: 'ACTIVE', boxId: existingTarget.id, woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } })
          : await tx.qrSeal.create({ data: { sealCode: tgtSeal, status: 'ACTIVE', boxId: existingTarget.id, woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } });

        finalBox = await tx.vaultBox.update({
          where: { id: existingTarget.id },
          data: { activeSealId: newTgtSeal.id, status: 'IN_VAULT' },
        });
      } else {
        // NEW_BOX (atau pakai ulang boxCode yang sebelumnya berstatus EMPTY)
        if (!dstKey) throw Object.assign(new Error('Lemari tujuan wajib dipilih'), { statusCode: 400 });
        const dstCab = await tx.cabinet.findFirst({ where: { OR: [{ code: dstKey }, { qrCode: dstKey }] }, include: { location: true } });
        if (!dstCab) throw Object.assign(new Error(`Lemari tujuan ${dstKey} tidak ditemukan`), { statusCode: 404 });
        assertVaultOrHubCabinet(dstCab, 'Mutasi Lemari');
        assertCustodianSingleOutlet(req, dstCab.warehouseCode || wo.whCode, `Lemari tujuan ${dstCab.code}`);
        if (!isCabinetRuleAllowed(dstCab, box.brandCode, box.weightGrams)) {
          throw Object.assign(new Error(`Ditolak Filter Lemari: ${dstCab.code} tidak mengizinkan Merk ${box.brandCode} ${box.weightGrams}g`), { statusCode: 400 });
        }
        finalCabinet = dstCab;

        const existingByCode = await tx.vaultBox.findUnique({ where: { boxCode: tgtBox } });
        if (existingByCode && existingByCode.status !== 'EMPTY') {
          throw Object.assign(new Error(`Kode box ${tgtBox} masih aktif digunakan (${existingByCode.status}). Pilih mode Gabung Box Eksisting atau pakai kode box lain.`), { statusCode: 409 });
        }
        const dstOutlet = dstCab.location?.code || req.outletCode || 'OUTLET-VAULT';
        if (existingByCode && existingByCode.outletCode && existingByCode.outletCode !== 'OUTLET-VAULT' && existingByCode.outletCode !== dstOutlet) {
          throw Object.assign(new Error(`Box kosong ${tgtBox} terdaftar milik outlet ${existingByCode.outletCode}, bukan ${dstOutlet}`), { statusCode: 403 });
        }

        const newTgtSeal = tCheck
          ? await tx.qrSeal.update({ where: { id: tCheck.id }, data: { status: 'ACTIVE', woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } })
          : await tx.qrSeal.create({ data: { sealCode: tgtSeal, status: 'ACTIVE', woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } });

        if (existingByCode && existingByCode.status === 'EMPTY') {
          finalBox = await tx.vaultBox.update({
            where: { id: existingByCode.id },
            data: {
              brandCode: box.brandCode,
              weightGrams: box.weightGrams,
              ownershipType: box.ownershipType,
              customerId: box.customerId,
              status: 'IN_VAULT',
              outletCode: dstCab.location?.code || req.outletCode || 'OUTLET-VAULT',
              cabinetId: dstCab.id,
              activeSealId: newTgtSeal.id,
            },
          });
        } else {
          finalBox = await tx.vaultBox.create({
            data: {
              boxCode: tgtBox,
              brandCode: box.brandCode,
              weightGrams: box.weightGrams,
              ownershipType: box.ownershipType,
              customerId: box.customerId,
              status: 'IN_VAULT',
              outletCode: dstCab.location?.code || req.outletCode || 'OUTLET-VAULT',
              cabinetId: dstCab.id,
              activeSealId: newTgtSeal.id,
            },
          });
        }
        await tx.qrSeal.update({ where: { id: newTgtSeal.id }, data: { boxId: finalBox.id } });
        const slot = await allocateCabinetBin(tx, dstCab.id, level, binCode, finalBox.id);
        await setBoxBinPosition(tx, finalBox.id, slot.level, slot.binCode);
      }

      // Pindahkan item ke box tujuan
      await tx.item.updateMany({
        where: { id: { in: moveSns } },
        data: { boxId: finalBox.id, cabinetId: finalCabinet.id, currentStatus: 'IN_VAULT' },
      });

      await tx.itemHistory.createMany({
        data: moveSns.map((sn) => ({
          itemId: sn,
          woNumber: wo.woNumber,
          event: targetType === 'EXISTING_BOX' ? 'MUTATE_MERGE_BOX' : 'MUTATE_PARTIAL_BOX',
          actor: req.user.username,
          actorRole: req.user.role,
          outletCode: finalCabinet.location?.code || req.outletCode || 'OUTLET-VAULT',
          scannerId: req.scannerId,
          boxCode: finalBox.boxCode,
          sealCode: tgtSeal,
          cabinetCode: finalCabinet.code,
          details:
            targetType === 'EXISTING_BOX'
              ? `Digabung dari ${box.boxCode} (${sCode} VOID) ke ${finalBox.boxCode} (${mergedOldSeal || '-'} VOID -> ${tgtSeal})`
              : `Dipindah dari ${box.boxCode} (${sCode} VOID) ke ${finalBox.boxCode} (${tgtSeal}) di ${finalCabinet.code}`,
        })),
      });

      let remSealUsed = null;
      if (remainingCount > 0) {
        remSealUsed = !rawRemSeal || rawRemSeal === 'AUTO' ? await nextAutoSealCode(tx) : rawRemSeal;
        const rCheck = await tx.qrSeal.findUnique({ where: { sealCode: remSealUsed } });
        if (rCheck && rCheck.status !== 'UNUSED') throw Object.assign(new Error(`Segel sisa ${remSealUsed} sudah dipakai`), { statusCode: 409 });
        const newRemSeal = rCheck
          ? await tx.qrSeal.update({ where: { id: rCheck.id }, data: { status: 'ACTIVE', boxId: box.id, woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } })
          : await tx.qrSeal.create({ data: { sealCode: remSealUsed, status: 'ACTIVE', boxId: box.id, woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } });
        await tx.vaultBox.update({ where: { id: box.id }, data: { activeSealId: newRemSeal.id } });
      } else {
        // Box asal kosong -> lepas dari lemari & set EMPTY agar bisa dipakai ulang lain waktu
        await tx.vaultBox.update({ where: { id: box.id }, data: { activeSealId: null, status: 'EMPTY', cabinetId: null } });
        await setBoxBinPosition(tx, box.id, null, null);
      }

      await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });
      await logAudit(
        tx,
        req,
        targetType === 'EXISTING_BOX' ? 'WO_MOV_MERGE' : 'WO_MOV_PARTIAL',
        `${wo.woNumber}: ${moveSns.length} keping dari ${box.boxCode} (${sCode} VOID) -> ${finalBox.boxCode}/${finalCabinet.code} (${tgtSeal}), sisa ${box.boxCode}: ${remainingCount} (${remSealUsed || 'EMPTY/DISPOSED'})`,
        wo.woNumber
      );

      return {
        mode: 'PARTIAL',
        targetType,
        moved: moveSns.length,
        remainingCount,
        sourceBoxCode: box.boxCode,
        targetBoxCode: finalBox.boxCode,
        targetSealCode: tgtSeal,
        remainingNewSealCode: remSealUsed,
      };
    }, { maxWait: 10000, timeout: 30000 });

    return sendSuccess(
      res,
      result,
      `Mutasi ${result.targetType === 'EXISTING_BOX' ? 'gabung box' : 'sebagian'} berhasil (${result.moved} keping → ${result.targetBoxCode}, segel ${result.targetSealCode})`
    );
  } catch (err) {
    return handleErr(res, err, 'Gagal eksekusi Mutasi');
  }
};

// =====================================================================
// 7. WO-TRF (TAHAP 1: TAGGING RFID & UNSEAL DI VAULT, TAHAP 2: KIRIM FISIK + SJ-TRF + WH 90 + AUTO-SPAWN WO-RCV-HUB)
// =====================================================================

const execTagTransferToHub = async (req, res) => {
  try {
    const { woNumber, oldSealCode, remainingNewSealCode, bindings, targetWhCode } = req.body;
    const oldCode = oldSealCode ? String(oldSealCode).trim().toUpperCase() : null;
    if (!Array.isArray(bindings) || bindings.length === 0) {
      return sendError(res, 'bindings [{ serialNumber, rfidEpc }] wajib diisi', 400);
    }

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_TRF']);
      if (wo.ownershipType !== 'COMPANY') {
        throw Object.assign(new Error('Ditolak (Segregasi Kepemilikan): Transfer Hub hanya untuk stok COMPANY'), { statusCode: 403 });
      }
      const originWh = wo.whCode || req.warehouseCode || '10';
      assertOutletWarehouseMatch(req, originWh, `Tagging Transfer ${wo.woNumber}`);

      const cleanBindings = [];
      const serialList = [];
      const rfidList = [];
      const affectedBoxIds = new Set();
      let sampleBrand = wo.brandCode || 'A';
      let sampleWeight = Number(wo.weightGrams || 500);

      for (const pair of bindings) {
        const sn = String(pair.serialNumber || '').trim().toUpperCase();
        const epc = String(pair.rfidEpc || '').trim().toUpperCase();
        if (!sn || !epc) {
          throw Object.assign(new Error('Setiap baris pairing wajib memiliki Serial Number dan Tag RFID'), { statusCode: 400 });
        }
        const item = await tx.item.findUnique({ where: { id: sn } });
        if (!item) throw Object.assign(new Error(`SN ${sn} tidak ditemukan`), { statusCode: 404 });
        if (item.ownershipType !== 'COMPANY') {
          throw Object.assign(new Error(`Ditolak (Segregasi): ${sn} milik CUSTOMER, dilarang ditransfer ke Hub`), { statusCode: 403 });
        }
        if (['IN_TRANSIT', 'IN_HUB', 'RELEASED', 'RETURNED'].includes(item.currentStatus)) {
          throw Object.assign(new Error(`Item ${sn} berstatus ${item.currentStatus}, tidak dapat di-tagging ulang untuk dikirim`), { statusCode: 400 });
        }

        const tag = await tx.rfidTagPool.findUnique({ where: { epc } });
        if (!tag || (tag.status !== 'AVAILABLE' && !(tag.status === 'ASSIGNED' && tag.assignedItemId === sn))) {
          throw Object.assign(new Error(`RFID ${epc} tidak tersedia (status: ${tag?.status || 'NOT_FOUND'})`), { statusCode: 409 });
        }

        if (item.boxId) affectedBoxIds.add(item.boxId);
        sampleBrand = item.productCode;
        sampleWeight = Number(item.weight);
        serialList.push(sn);
        rfidList.push(epc);
        cleanBindings.push({ serialNumber: sn, rfidEpc: epc });

        await tx.item.update({
          where: { id: sn },
          data: { rfidTag: epc, currentStatus: 'IN_STAGING', boxId: null, cabinetId: null },
        });
        if (tag.status === 'AVAILABLE') {
          await tx.rfidTagPool.update({
            where: { id: tag.id },
            data: { status: 'ASSIGNED', assignedItemId: sn, assignedAt: new Date() },
          });
        }
        await tx.itemHistory.create({
          data: {
            itemId: sn,
            woNumber: wo.woNumber,
            event: 'TRF_RFID_TAGGED',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: req.outletCode || 'OUTLET-VAULT',
            scannerId: req.scannerId,
            sealCode: oldCode,
            rfidEpc: epc,
            details: `Tagging RFID ${epc} di Vault sebelum kirim fisik ke Hub`,
          },
        });
      }

      if (oldCode) {
        const sealByCode = await tx.qrSeal.findUnique({ where: { sealCode: oldCode }, include: { box: true } });
        if (sealByCode?.box?.id) affectedBoxIds.add(sealByCode.box.id);
      }

      let disposedBoxes = [];
      let resealedBoxes = [];
      for (const boxId of affectedBoxIds) {
        const box = await tx.vaultBox.findUnique({ where: { id: boxId } });
        if (!box) continue;
        const activeSeals = await tx.qrSeal.findMany({ where: { boxId: box.id, status: { in: ['ACTIVE', 'HOLD_ACTIVE'] } } });
        for (const s of activeSeals) {
          await tx.qrSeal.update({
            where: { id: s.id },
            data: { status: 'VOID', voidedBy: req.user.username, voidReason: `TRF_TAG_${wo.woNumber}`, voidedAt: new Date() },
          });
        }
        const remainingCount = await tx.item.count({ where: { boxId: box.id } });
        if (remainingCount === 0) {
          await tx.vaultBox.update({
            where: { id: box.id },
            data: { status: 'EMPTY', cabinetId: null, activeSealId: null },
          });
          await setBoxBinPosition(tx, box.id, null, null);
          disposedBoxes.push(box.boxCode);
        } else {
          let newSeal = null;
          if (remainingNewSealCode) {
            newSeal = await tx.qrSeal.findUnique({ where: { sealCode: String(remainingNewSealCode).trim().toUpperCase() } });
            if (!newSeal || newSeal.status !== 'UNUSED') {
              throw Object.assign(new Error(`Segel baru ${remainingNewSealCode} tidak tersedia / bukan UNUSED`), { statusCode: 409 });
            }
          } else {
            newSeal = await tx.qrSeal.findFirst({ where: { status: 'UNUSED' }, orderBy: { sealCode: 'asc' } });
            if (!newSeal) {
              throw Object.assign(new Error('Tidak ada Segel QR UNUSED tersisa untuk menyegel ulang box asal'), { statusCode: 409 });
            }
          }
          await tx.qrSeal.update({
            where: { id: newSeal.id },
            data: { status: 'ACTIVE', boxId: box.id, woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() },
          });
          await tx.vaultBox.update({
            where: { id: box.id },
            data: { activeSealId: newSeal.id },
          });
          resealedBoxes.push(`${box.boxCode} (${newSeal.sealCode}, sisa ${remainingCount} pcs)`);
        }
      }

      const destWh = String(targetWhCode || wo.payload?.targetWhCode || '20').trim();
      const updatedPayload = {
        ...(wo.payload && typeof wo.payload === 'object' ? wo.payload : {}),
        tagged: true,
        taggedAt: new Date().toISOString(),
        taggedBy: req.user.username,
        targetWhCode: destWh,
        bindings: cleanBindings,
        serialNumbers: serialList,
        rfidList,
        disposedBoxes,
        resealedBoxes,
      };

      const updatedWo = await tx.workOrder.update({
        where: { id: wo.id },
        data: {
          status: 'IN_PROGRESS',
          brandCode: sampleBrand,
          weightGrams: sampleWeight,
          qtyTarget: serialList.length,
          payload: updatedPayload,
        },
      });

      await logAudit(
        tx,
        req,
        'WO_TRF_TAGGED',
        `${wo.woNumber}: ${serialList.length} keping di-tagging RFID (${rfidList.join(', ')}) di Vault, siap kirim fisik ke WH ${destWh}`,
        wo.woNumber
      );

      return { workOrder: updatedWo, taggedCount: serialList.length, disposedBoxes, resealedBoxes };
    });

    return sendSuccess(res, result, `Tahap 1 selesai: ${result.taggedCount} keping berhasil di-tagging RFID & siap dikirim ke Hub.`);
  } catch (err) {
    return handleErr(res, err, 'Gagal melakukan tagging RFID Transfer Hub');
  }
};

const execTransferToHub = async (req, res) => {
  try {
    const { woNumber, oldSealCode, bindings: rawBindings, shippingSeal = 'SHIP-SEAL-01', estimatedArrivalAt } = req.body;
    const oldCode = oldSealCode ? String(oldSealCode).trim().toUpperCase() : null;

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_TRF']);
      if (wo.ownershipType !== 'COMPANY') {
        throw Object.assign(new Error('Ditolak (Segregasi Kepemilikan): Transfer Hub hanya untuk stok COMPANY'), { statusCode: 403 });
      }

      const bindings =
        Array.isArray(rawBindings) && rawBindings.length > 0
          ? rawBindings
          : Array.isArray(wo.payload?.bindings)
          ? wo.payload.bindings
          : [];

      if (bindings.length === 0) {
        throw Object.assign(new Error('Belum ada data pairing SN & RFID. Jalankan Tahap 1 (Tagging RFID) terlebih dahulu.'), { statusCode: 400 });
      }

      if (!wo.payload?.tagged && oldCode) {
        const seal = await tx.qrSeal.findUnique({ where: { sealCode: oldCode }, include: { box: true } });
        if (seal && seal.status === 'ACTIVE') {
          await tx.qrSeal.update({
            where: { id: seal.id },
            data: { status: 'VOID', voidedBy: req.user.username, voidReason: `TRF_${wo.woNumber}`, voidedAt: new Date() },
          });
          if (seal.box) {
            await tx.vaultBox.update({ where: { id: seal.box.id }, data: { status: 'EMPTY', cabinetId: null, activeSealId: null } });
            await setBoxBinPosition(tx, seal.box.id, null, null);
          }
        }
      }

      const serialList = [];
      const rfidList = [];
      let sampleBrand = wo.brandCode || 'A';
      let sampleWeight = Number(wo.weightGrams || 500);

      for (const pair of bindings) {
        const sn = String(pair.serialNumber || '').trim().toUpperCase();
        const epc = String(pair.rfidEpc || '').trim().toUpperCase();
        const item = await tx.item.findUnique({ where: { id: sn } });
        if (!item) throw Object.assign(new Error(`SN ${sn} tidak ditemukan`), { statusCode: 404 });
        if (item.ownershipType !== 'COMPANY') {
          throw Object.assign(new Error(`Ditolak (Segregasi): ${sn} milik CUSTOMER, dilarang ditransfer ke Hub`), { statusCode: 403 });
        }
        const tag = await tx.rfidTagPool.findUnique({ where: { epc } });
        if (!tag || (tag.status !== 'AVAILABLE' && !(tag.status === 'ASSIGNED' && tag.assignedItemId === sn))) {
          throw Object.assign(new Error(`RFID ${epc} tidak tersedia`), { statusCode: 409 });
        }

        sampleBrand = item.productCode;
        sampleWeight = Number(item.weight);
        serialList.push(sn);
        rfidList.push(epc);

        await tx.item.update({
          where: { id: sn },
          data: { rfidTag: epc, currentStatus: 'IN_TRANSIT', outletCode: 'VIRTUAL-TRANSIT', boxId: null, cabinetId: null },
        });
        if (tag.status === 'AVAILABLE') {
          await tx.rfidTagPool.update({
            where: { id: tag.id },
            data: { status: 'ASSIGNED', assignedItemId: sn, assignedAt: new Date() },
          });
        }
        await tx.itemHistory.create({
          data: {
            itemId: sn,
            woNumber: wo.woNumber,
            event: 'TRF_RFID_ENCODED_IN_TRANSIT',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: 'VIRTUAL-TRANSIT',
            scannerId: req.scannerId,
            sealCode: oldCode,
            rfidEpc: epc,
            details: `Kirim Fisik RFID ${epc} -> In-Transit Virtual 90 (${shippingSeal})`,
          },
        });
      }

      const originWh = wo.whCode || req.warehouseCode || '10';
      const targetWhCode = String(req.body?.targetWhCode || wo.payload?.targetWhCode || '20').trim();
      assertOutletWarehouseMatch(req, originWh, `Transfer ${wo.woNumber}`);

      const [origLoc, destLoc] = await Promise.all([
        tx.location.findFirst({ where: { warehouseCode: originWh } }),
        tx.location.findFirst({ where: { warehouseCode: targetWhCode } }),
      ]);
      const originLabel = origLoc ? `${origLoc.code} (WH ${origLoc.warehouseCode})` : `OUTLET-VAULT (WH ${originWh})`;
      const destWh = destLoc?.warehouseCode || targetWhCode;
      const destLabel = destLoc ? `${destLoc.code} (WH ${destLoc.warehouseCode})` : `HUB (WH ${destWh})`;

      const etaStr = estimatedArrivalAt
        ? String(estimatedArrivalAt).slice(0, 10)
        : wo.payload?.estimatedArrivalAt
        ? String(wo.payload.estimatedArrivalAt).slice(0, 10)
        : null;

      const sj = await createDeliveryNoteTx(tx, {
        sjType: 'TRF',
        whCode: originWh,
        woNumber: wo.woNumber,
        rootDocRef: wo.rootDocRef,
        origin: originLabel,
        destination: destLabel,
        shippingSeal,
        brandCode: sampleBrand,
        weightGrams: sampleWeight,
        serialList,
        rfidList,
        issuedBy: req.user.username,
        estimatedArrivalAt: etaStr,
      });

      await appendStockCardLedger(tx, {
        woNumber: wo.woNumber,
        sourceDocNumber: sj.sjNumber,
        sealOrRfid: `${rfidList.length} RFID`,
        ownershipType: 'COMPANY',
        whCode: originWh,
        brandCode: sampleBrand,
        weightPerPcs: sampleWeight,
        mutationType: 'TRANSIT_OUT',
        outPcs: serialList.length,
        officerRcv: req.user.username,
      });
      await appendStockCardLedger(tx, {
        woNumber: wo.woNumber,
        sourceDocNumber: sj.sjNumber,
        sealOrRfid: `${rfidList.length} RFID`,
        ownershipType: 'COMPANY',
        whCode: '90',
        brandCode: sampleBrand,
        weightPerPcs: sampleWeight,
        mutationType: 'TRANSIT_IN',
        inPcs: serialList.length,
        officerRcv: req.user.username,
      });

      const updatedTrfPayload = {
        ...(wo.payload && typeof wo.payload === 'object' ? wo.payload : {}),
        ...(etaStr ? { estimatedArrivalAt: etaStr } : {}),
      };
      await tx.workOrder.update({
        where: { id: wo.id },
        data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date(), payload: updatedTrfPayload },
      });

      const rcvHubNum = await nextSequenceNumber(tx, 'WO-RCV', destWh);
      const spawnedRcv20 = await tx.workOrder.create({
        data: {
          woNumber: rcvHubNum,
          woType: 'WO_RCV',
          status: 'RELEASED',
          whCode: destWh,
          ownershipType: 'COMPANY',
          parentWoId: wo.id,
          rootDocRef: sj.sjNumber,
          brandCode: sampleBrand,
          weightGrams: sampleWeight,
          qtyTarget: serialList.length,
          payload: {
            sjNumber: sj.sjNumber,
            rfidList,
            targetWhCode: destWh,
            ...(etaStr ? { estimatedArrivalAt: etaStr } : {}),
          },
          createdBy: req.user.username,
          notes: `Auto-Spawn Penerimaan Hub (${destLabel}) dari ${sj.sjNumber}`,
        },
      });

      const rcvPlanDate = etaStr ? new Date(`${etaStr}T00:00:00.000Z`) : new Date();
      await tx.$executeRaw`UPDATE "work_orders" SET "plannedAt" = ${rcvPlanDate} WHERE "id" = ${spawnedRcv20.id}`;
      spawnedRcv20.plannedAt = rcvPlanDate;

      await logAudit(tx, req, 'WO_TRF_EXECUTED', `${wo.woNumber}: ${serialList.length} keping -> ${sj.sjNumber} -> ${spawnedRcv20.woNumber} (${destLabel})`, wo.woNumber);
      return { deliveryNote: sj, spawnedWo: spawnedRcv20 };
    });

    return sendSuccess(res, result, `Transfer ke Hub dikirim (${result.deliveryNote.sjNumber}) -> menerbitkan ${result.spawnedWo.woNumber}`);
  } catch (err) {
    return handleErr(res, err, 'Gagal eksekusi Transfer ke Hub');
  }
};

// =====================================================================
// 8. HUB RECEIVING (WO-RCV HUB) & OUTBOUND HUB (WO-OUT HUB)
// =====================================================================

const execHubReceive = async (req, res) => {
  try {
    const { woNumber, epcList } = req.body;
    const epcs = normalizeSerials(epcList);
    if (epcs.length === 0) return sendError(res, 'epcList hasil bulk read wajib diisi', 400);

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_RCV']);
      const hubWh = wo.whCode && wo.whCode !== '10' ? wo.whCode : (req.warehouseCode || '20');
      assertOutletWarehouseMatch(req, hubWh, `Penerimaan Hub ${wo.woNumber}`);

      const items = await tx.item.findMany({ where: { rfidTag: { in: epcs }, currentStatus: 'IN_TRANSIT' } });
      if (items.length === 0) throw Object.assign(new Error('Tidak ada EPC berstatus IN_TRANSIT yang cocok'), { statusCode: 404 });

      await appendStockCardLedger(tx, {
        woNumber: wo.woNumber,
        sourceDocNumber: wo.rootDocRef,
        sealOrRfid: `${items.length} RFID`,
        ownershipType: items[0].ownershipType,
        customerId: items[0].customerId,
        whCode: '90',
        brandCode: items[0].productCode,
        weightPerPcs: items[0].weight,
        mutationType: 'TRANSIT_OUT',
        outPcs: items.length,
        officerRcv: req.user.username,
      });

      await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });

      const ptwHubNum = await nextSequenceNumber(tx, 'WO-PTW', hubWh);
      const spawnedPtw20 = await tx.workOrder.create({
        data: {
          woNumber: ptwHubNum,
          woType: 'WO_PTW',
          status: 'RELEASED',
          whCode: hubWh,
          ownershipType: items[0].ownershipType,
          customerId: items[0].customerId,
          parentWoId: wo.id,
          rootDocRef: wo.rootDocRef,
          brandCode: items[0].productCode,
          weightGrams: items[0].weight,
          qtyTarget: items.length,
          payload: { epcList: items.map((i) => i.rfidTag) },
          createdBy: req.user.username,
          notes: `Auto-Spawn Put-Away Hub (WH ${hubWh}) dari ${wo.woNumber}`,
        },
      });

      await logAudit(tx, req, 'WO_RCV_HUB_EXECUTED', `${wo.woNumber}: Bulk Read ${items.length} EPC di Hub WH ${hubWh} -> ${spawnedPtw20.woNumber}`, wo.woNumber);
      return { receivedCount: items.length, spawnedWo: spawnedPtw20 };
    });

    return sendSuccess(res, result, `Penerimaan Hub selesai (${result.receivedCount} EPC) -> menerbitkan ${result.spawnedWo.woNumber}`);
  } catch (err) {
    return handleErr(res, err, 'Gagal penerimaan Hub');
  }
};

const execHubOutbound = async (req, res) => {
  try {
    const { woNumber, epcList, destination = 'Distribusi Hub / Pelanggan' } = req.body;
    const epcs = normalizeSerials(epcList);
    if (epcs.length === 0) return sendError(res, 'epcList hasil bulk read wajib diisi', 400);

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_OUT']);
      const hubWh = wo.whCode && wo.whCode !== '10' ? wo.whCode : (req.warehouseCode || '20');
      assertOutletWarehouseMatch(req, hubWh, `Outbound Hub ${wo.woNumber}`);

      const hubLoc = await tx.location.findFirst({ where: { warehouseCode: hubWh } });
      const hubOutletCode = hubLoc?.code || req.outletCode || 'JKT-HUB';

      const items = await tx.item.findMany({ where: { rfidTag: { in: epcs }, currentStatus: 'IN_HUB' } });
      if (items.length === 0) throw Object.assign(new Error('Tidak ada item IN_HUB yang cocok dengan EPC'), { statusCode: 404 });

      await tx.item.updateMany({ where: { id: { in: items.map((i) => i.id) } }, data: { currentStatus: 'RELEASED', cabinetId: null } });
      await setItemsBinPosition(tx, items.map((i) => i.id), null, null);

      for (const it of items) {
        await tx.itemHistory.create({
          data: {
            itemId: it.id,
            woNumber: wo.woNumber,
            event: 'HUB_OUTBOUND_RELEASED',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: hubOutletCode,
            scannerId: req.scannerId,
            rfidEpc: it.rfidTag,
            details: `Outbound Hub (${hubOutletCode}) ke ${destination}`,
          },
        });
      }

      const sj = await createDeliveryNoteTx(tx, {
        sjType: 'OUT',
        whCode: hubWh,
        woNumber: wo.woNumber,
        rootDocRef: wo.rootDocRef,
        origin: `${hubOutletCode} (WH ${hubWh})`,
        destination,
        brandCode: items[0].productCode,
        weightGrams: items[0].weight,
        serialList: items.map((i) => i.id),
        rfidList: items.map((i) => i.rfidTag),
        issuedBy: req.user.username,
      });

      await appendStockCardLedger(tx, {
        woNumber: wo.woNumber,
        sourceDocNumber: sj.sjNumber,
        sealOrRfid: `${items.length} RFID`,
        ownershipType: items[0].ownershipType,
        whCode: hubWh,
        brandCode: items[0].productCode,
        weightPerPcs: items[0].weight,
        mutationType: 'HUB_OUT',
        outPcs: items.length,
        officerCst: req.user.username,
      });

      await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });
      await logAudit(tx, req, 'WO_OUT_HUB_EXECUTED', `${wo.woNumber}: Outbound Hub ${items.length} keping -> ${sj.sjNumber} (${hubOutletCode})`, wo.woNumber);
      return { deliveryNote: sj };
    });

    return sendSuccess(res, result, `Outbound Hub selesai (${result.deliveryNote.sjNumber})`);
  } catch (err) {
    return handleErr(res, err, 'Gagal eksekusi Outbound Hub');
  }
};

// =====================================================================
// 9. WO-SLS (PENJUALAN LANGSUNG VAULT) & WO-WDR (PENARIKAN CUSTOMER)
// =====================================================================

const execVaultSale = async (req, res) => {
  try {
    const { woNumber, oldSealCode, releaseSerialNumbers, remainingNewSealCode, buyerName = 'Customer Pembeli' } = req.body;
    const oldCode = String(oldSealCode || '').trim().toUpperCase();
    const relSns = normalizeSerials(releaseSerialNumbers);
    const remSeal = remainingNewSealCode ? String(remainingNewSealCode).trim().toUpperCase() : null;
    if (!oldCode || relSns.length === 0) return sendError(res, 'oldSealCode dan releaseSerialNumbers wajib diisi', 400);

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_SLS']);
      const seal = await tx.qrSeal.findUnique({ where: { sealCode: oldCode }, include: { box: { include: { items: true, cabinet: true } } } });
      if (!seal || seal.status !== 'ACTIVE' || !seal.box) throw Object.assign(new Error(`Segel ${oldCode} tidak aktif`), { statusCode: 400 });

      const box = seal.box;
      if (box.ownershipType !== 'COMPANY') throw Object.assign(new Error('Ditolak: Box ini milik CUSTOMER, tidak boleh dijual'), { statusCode: 403 });
      const remainingCount = box.items.length - relSns.length;
      if (remainingCount > 0 && !remSeal) throw Object.assign(new Error('Wajib aktivasi remainingNewSealCode untuk sisa box'), { statusCode: 400 });

      await tx.qrSeal.update({ where: { id: seal.id }, data: { status: 'VOID', voidedBy: req.user.username, voidReason: `SLS_${wo.woNumber}`, voidedAt: new Date() } });
      await tx.item.updateMany({ where: { id: { in: relSns } }, data: { currentStatus: 'RELEASED', boxId: null, cabinetId: null } });

      if (remainingCount > 0) {
        const rCheck = await tx.qrSeal.findUnique({ where: { sealCode: remSeal } });
        if (rCheck && rCheck.status !== 'UNUSED') throw Object.assign(new Error(`Segel sisa ${remSeal} sudah dipakai`), { statusCode: 409 });
        const newRem = rCheck
          ? await tx.qrSeal.update({ where: { id: rCheck.id }, data: { status: 'ACTIVE', boxId: box.id, woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } })
          : await tx.qrSeal.create({ data: { sealCode: remSeal, status: 'ACTIVE', boxId: box.id, woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } });
        await tx.vaultBox.update({ where: { id: box.id }, data: { activeSealId: newRem.id } });
      } else {
        await tx.vaultBox.update({ where: { id: box.id }, data: { activeSealId: null, status: 'EMPTY', cabinetId: null } });
      }

      if (wo.rootDocRef) {
        await tx.vaultSaleOrder.updateMany({ where: { docNumber: wo.rootDocRef }, data: { status: 'COMPLETED' } });
      }

      const sj = await createDeliveryNoteTx(tx, {
        sjType: 'SLS',
        whCode: '10',
        woNumber: wo.woNumber,
        rootDocRef: wo.rootDocRef,
        origin: 'OUTLET-VAULT (WH 10)',
        destination: buyerName,
        brandCode: box.brandCode,
        weightGrams: box.weightGrams,
        serialList: relSns,
        issuedBy: req.user.username,
        receiverName: buyerName,
      });

      await appendStockCardLedger(tx, {
        woNumber: wo.woNumber,
        sourceDocNumber: sj.sjNumber,
        sealOrRfid: oldCode,
        ownershipType: 'COMPANY',
        whCode: '10',
        cabinetCode: box.cabinet?.code || null,
        brandCode: box.brandCode,
        weightPerPcs: box.weightGrams,
        mutationType: 'SLS_OUT',
        outPcs: relSns.length,
        officerRcv: req.user.username,
      });

      await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });
      await logAudit(tx, req, 'WO_SLS_EXECUTED', `${wo.woNumber}: Penjualan ${relSns.length} keping -> ${sj.sjNumber}`, wo.woNumber);
      return { deliveryNote: sj, remainingCount, newSealCode: remSeal };
    });

    return sendSuccess(res, result, `Penjualan Vault selesai (${result.deliveryNote.sjNumber})`);
  } catch (err) {
    return handleErr(res, err, 'Gagal eksekusi Penjualan Vault');
  }
};

const execCustomerWithdraw = async (req, res) => {
  try {
    const { woNumber, oldSealCode, releaseSerialNumbers, remainingNewSealCode, epcList = [], receiverName = 'Customer Pemilik' } = req.body;
    const relSns = normalizeSerials(releaseSerialNumbers);
    const epcs = normalizeSerials(epcList);

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_WDR']);
      let targetItems = [];
      let brand = wo.brandCode || 'A';
      let wt = Number(wo.weightGrams || 500);
      let sealOrRfid = '';

      if (wo.whCode === '20' && epcs.length > 0) {
        targetItems = await tx.item.findMany({ where: { rfidTag: { in: epcs }, currentStatus: 'IN_HUB' } });
        if (targetItems.length === 0) throw Object.assign(new Error('Item Hub tidak ditemukan'), { statusCode: 404 });
        sealOrRfid = `${targetItems.length} RFID`;
        await tx.item.updateMany({ where: { id: { in: targetItems.map((i) => i.id) } }, data: { currentStatus: 'RELEASED', cabinetId: null } });
      } else {
        const oldCode = String(oldSealCode || '').trim().toUpperCase();
        const seal = await tx.qrSeal.findUnique({ where: { sealCode: oldCode }, include: { box: { include: { items: true } } } });
        if (!seal || seal.status !== 'ACTIVE' || !seal.box) throw Object.assign(new Error(`Segel ${oldCode} tidak aktif`), { statusCode: 400 });
        const box = seal.box;
        if (wo.customerId && box.customerId && box.customerId !== wo.customerId) {
          throw Object.assign(new Error('Ditolak: Box ini milik Customer lain!'), { statusCode: 403 });
        }
        const chosen = relSns.length > 0 ? relSns : box.items.map((i) => i.id);
        const remainingCount = box.items.length - chosen.length;
        const remSeal = remainingNewSealCode ? String(remainingNewSealCode).trim().toUpperCase() : null;
        if (remainingCount > 0 && !remSeal) throw Object.assign(new Error('Wajib aktivasi remainingNewSealCode untuk sisa box'), { statusCode: 400 });

        await tx.qrSeal.update({ where: { id: seal.id }, data: { status: 'VOID', voidedBy: req.user.username, voidReason: `WDR_${wo.woNumber}`, voidedAt: new Date() } });
        await tx.item.updateMany({ where: { id: { in: chosen } }, data: { currentStatus: 'RELEASED', boxId: null, cabinetId: null } });

        if (remainingCount > 0) {
          const rCheck = await tx.qrSeal.findUnique({ where: { sealCode: remSeal } });
          const newRem = rCheck
            ? await tx.qrSeal.update({ where: { id: rCheck.id }, data: { status: 'ACTIVE', boxId: box.id, woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } })
            : await tx.qrSeal.create({ data: { sealCode: remSeal, status: 'ACTIVE', boxId: box.id, woNumber: wo.woNumber, activatedBy: req.user.username, activatedAt: new Date() } });
          await tx.vaultBox.update({ where: { id: box.id }, data: { activeSealId: newRem.id } });
        } else {
          await tx.vaultBox.update({ where: { id: box.id }, data: { activeSealId: null, status: 'EMPTY', cabinetId: null } });
        }

        targetItems = box.items.filter((i) => chosen.includes(i.id));
        brand = box.brandCode;
        wt = Number(box.weightGrams);
        sealOrRfid = oldCode;
      }

      if (wo.rootDocRef) {
        await tx.customerOrder.updateMany({ where: { docNumber: wo.rootDocRef }, data: { status: 'COMPLETED' } });
      }

      const sj = await createDeliveryNoteTx(tx, {
        sjType: 'WDR',
        whCode: wo.whCode,
        woNumber: wo.woNumber,
        rootDocRef: wo.rootDocRef,
        origin: wo.whCode === '20' ? 'OUTLET-HUB (WH 20)' : 'OUTLET-VAULT (WH 10)',
        destination: receiverName,
        brandCode: brand,
        weightGrams: wt,
        serialList: targetItems.map((i) => i.id),
        issuedBy: req.user.username,
        receiverName,
      });

      await appendStockCardLedger(tx, {
        woNumber: wo.woNumber,
        sourceDocNumber: sj.sjNumber,
        sealOrRfid,
        ownershipType: 'CUSTOMER',
        customerId: wo.customerId,
        customerName: receiverName,
        whCode: wo.whCode,
        brandCode: brand,
        weightPerPcs: wt,
        mutationType: 'WDR_OUT',
        outPcs: targetItems.length,
        officerRcv: req.user.username,
      });

      await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });
      await logAudit(tx, req, 'WO_WDR_EXECUTED', `${wo.woNumber}: Penarikan Customer ${targetItems.length} keping -> ${sj.sjNumber}`, wo.woNumber);
      return { deliveryNote: sj };
    });

    return sendSuccess(res, result, `Penarikan Customer selesai (${result.deliveryNote.sjNumber})`);
  } catch (err) {
    return handleErr(res, err, 'Gagal eksekusi Penarikan Customer');
  }
};

// =====================================================================
// 10. WO-OPN (STOCK OPNAME VAULT QR & HUB RFID) & OFFLINE FIFO SYNC
// =====================================================================

const execOpname = async (req, res) => {
  try {
    const { woNumber, cabinetQrOrCode, mode = 'VAULT_QR', scannedCodes = [] } = req.body;
    const cabKey = String(cabinetQrOrCode || '').trim().toUpperCase();
    const scanned = normalizeSerials(scannedCodes);
    if (!cabKey) return sendError(res, 'cabinetQrOrCode wajib diisi', 400);

    const result = await prisma.$transaction(async (tx) => {
      const wo = await requireActiveWorkOrder(tx, woNumber, ['WO_OPN']);
      const cab = await tx.cabinet.findFirst({
        where: { OR: [{ code: cabKey }, { qrCode: cabKey }] },
        include: {
          location: true,
          boxes: { include: { seals: { where: { status: { in: ['ACTIVE', 'HOLD_ACTIVE'] } } } } },
          items: { where: { currentStatus: 'IN_HUB' } },
        },
      });
      if (!cab) throw Object.assign(new Error(`Lemari ${cabKey} tidak ditemukan`), { statusCode: 404 });

      const expected = mode === 'VAULT_QR'
        ? cab.boxes.map((b) => b.seals[0]?.sealCode).filter(Boolean)
        : cab.items.map((i) => i.rfidTag).filter(Boolean);

      const expSet = new Set(expected);
      const scnSet = new Set(scanned);
      const matchedCodes = scanned.filter((c) => expSet.has(c));
      const missingCodes = expected.filter((c) => !scnSet.has(c));
      const misplacedCodes = scanned.filter((c) => !expSet.has(c));
      const status = missingCodes.length === 0 && misplacedCodes.length === 0 ? 'MATCH' : 'VARIANCE';

      const op = await tx.wmsOpname.create({
        data: {
          woNumber: wo.woNumber,
          outletCode: cab.location?.code || req.outletCode || 'OUTLET-VAULT',
          cabinetCode: cab.code,
          mode,
          scannedBy: req.user.username,
          scannerId: req.scannerId,
          scannedCodes: scanned,
          matchedCodes,
          missingCodes,
          misplacedCodes,
          status,
          approvalStatus: status === 'MATCH' ? 'APPROVED' : 'PENDING',
        },
      });

      await tx.workOrder.update({ where: { id: wo.id }, data: { status: 'COMPLETED', executedBy: req.user.username, executedAt: new Date() } });
      await logAudit(tx, req, 'WO_OPN_EXECUTED', `${wo.woNumber}: Opname ${cab.code} (${mode}) -> ${status}`, wo.woNumber);
      return op;
    });

    return sendSuccess(res, result, `Stock Opname selesai: ${result.status}`);
  } catch (err) {
    return handleErr(res, err, 'Gagal eksekusi Stock Opname');
  }
};

const listOpnames = async (req, res) => {
  const rows = await prisma.wmsOpname.findMany({ orderBy: { createdAt: 'desc' } });
  return sendSuccess(res, rows, 'Riwayat Stock Opname berhasil diambil');
};

const approveOpname = async (req, res) => {
  const { id } = req.params;
  const updated = await prisma.wmsOpname.update({
    where: { id },
    data: { approvalStatus: 'APPROVED', approvedBy: req.user.username },
  });
  return sendSuccess(res, updated, `Opname ${updated.woNumber} disetujui`);
};

/**
 * FR-08: Sinkronisasi Antrian Offline-First SQLite/Local secara berurutan (FIFO)
 */
const syncOfflineQueue = async (req, res) => {
  try {
    const { queue = [] } = req.body;
    if (!Array.isArray(queue) || queue.length === 0) {
      return sendSuccess(res, { synced: 0, results: [] }, 'Tidak ada antrian offline untuk disinkronkan');
    }

    const actionMap = {
      PUTAWAY: execPutaway,
      MOVE: execMoveBox,
      OPNAME: execOpname,
      STAGING: execStaging,
    };

    const results = [];
    for (const item of queue) {
      const handler = actionMap[item.actionType];
      if (!handler) {
        results.push({ clientTxId: item.clientTxId, status: 'SKIPPED', message: 'Aksi tidak dikenal' });
        continue;
      }
      const fakeReq = {
        ...req,
        body: item.payload || {},
        scannerId: item.scannerId || req.scannerId,
      };
      let capturedStatus = 200;
      let capturedBody = null;
      const fakeRes = {
        status(code) { capturedStatus = code; return this; },
        json(body) { capturedBody = body; return this; },
      };
      await handler(fakeReq, fakeRes);
      results.push({
        clientTxId: item.clientTxId,
        actionType: item.actionType,
        httpStatus: capturedStatus,
        success: Boolean(capturedBody?.success),
        message: capturedBody?.message,
      });
    }

    return sendSuccess(res, { synced: results.filter((r) => r.success).length, results }, 'Sinkronisasi FIFO antrian offline selesai');
  } catch (err) {
    return sendError(res, 'Gagal sinkronisasi offline queue', 500);
  }
};

const completeDeliveryNote = async (req, res) => {
  try {
    const { id } = req.params;
    const { receiverName } = req.body || {};

    const result = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw`SELECT * FROM "delivery_notes" WHERE "id" = ${id} LIMIT 1`;
      const sj = rows[0];
      if (!sj) throw Object.assign(new Error('Surat Jalan tidak ditemukan'), { statusCode: 404 });
      if (sj.status === 'COMPLETED') {
        throw Object.assign(new Error(`Surat Jalan ${sj.sjNumber} sudah ditandai selesai diambil`), { statusCode: 400 });
      }

      const finalReceiver = receiverName?.trim() ? receiverName.trim() : sj.receiverName;
      const now = new Date();
      await tx.$executeRaw`
        UPDATE "delivery_notes"
        SET "status" = 'COMPLETED',
            "completedBy" = ${req.user.username},
            "completedAt" = ${now},
            "receiverName" = ${finalReceiver}
        WHERE "id" = ${id}
      `;
      const updated = { ...sj, status: 'COMPLETED', completedBy: req.user.username, completedAt: now, receiverName: finalReceiver };

      if (sj.sjType === 'RTR' && Array.isArray(sj.serialList) && sj.serialList.length > 0) {
        const itemsBefore = await tx.item.findMany({
          where: { id: { in: sj.serialList } },
          select: { id: true, boxId: true },
        });
        const affectedBoxIds = Array.from(new Set(itemsBefore.map((i) => i.boxId).filter(Boolean)));

        await tx.item.updateMany({
          where: { id: { in: sj.serialList } },
          data: { currentStatus: 'RETURNED', cabinetId: null, boxId: null },
        });

        for (const bId of affectedBoxIds) {
          const activeSeals = await tx.qrSeal.findMany({
            where: { boxId: bId, status: { in: ['ACTIVE', 'HOLD_ACTIVE'] } },
          });
          for (const sl of activeSeals) {
            await tx.qrSeal.update({
              where: { id: sl.id },
              data: {
                status: 'VOID',
                voidedBy: req.user.username,
                voidReason: `QUARANTINE_RETURN_${sj.sjNumber}`,
                voidedAt: now,
              },
            });
          }
          const remainingCount = await tx.item.count({ where: { boxId: bId } });
          if (remainingCount === 0) {
            await tx.vaultBox.update({
              where: { id: bId },
              data: { status: 'EMPTY', cabinetId: null, activeSealId: null },
            });
            await setBoxBinPosition(tx, bId, null, null);
          } else {
            const newSealCode = await nextAutoSealCode(tx);
            const newSeal = await tx.qrSeal.create({
              data: {
                sealCode: newSealCode,
                boxId: bId,
                status: 'ACTIVE',
                woNumber: sj.woNumber,
                activatedBy: req.user.username,
                activatedAt: now,
              },
            });
            await tx.vaultBox.update({
              where: { id: bId },
              data: { activeSealId: newSeal.id },
            });
          }
        }
      }

      if (Array.isArray(sj.serialList) && sj.serialList.length > 0) {
        await tx.itemHistory.createMany({
          data: sj.serialList.map((sn) => ({
            itemId: sn,
            woNumber: sj.woNumber,
            event: 'SJ_PICKED_UP_COMPLETED',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: req.outletCode || 'OUTLET-VAULT',
            scannerId: req.scannerId,
            details: `Surat Jalan ${sj.sjNumber} selesai diambil oleh ${updated.receiverName || sj.destination}`,
          })),
        });
      }

      await logAudit(
        tx,
        req,
        'SJ_COMPLETED',
        `Surat Jalan ${sj.sjNumber} (${sj.qty} pcs) selesai diambil oleh ${updated.receiverName || sj.destination}`,
        sj.woNumber
      );
      return updated;
    }, { maxWait: 10000, timeout: 20000 });

    return sendSuccess(res, result, `Surat Jalan ${result.sjNumber} ditandai selesai diambil`);
  } catch (err) {
    return handleErr(res, err, 'Gagal menyelesaikan Surat Jalan');
  }
};

module.exports = {
  execReceiveVault,
  execHoldCutoff,
  execResumeHold,
  execTagQc,
  execQuarantine,
  completeDeliveryNote,
  execStaging,
  execPutaway,
  execTopupBox,
  execMoveBox,
  execTagTransferToHub,
  execTransferToHub,
  execHubReceive,
  execHubOutbound,
  execVaultSale,
  execCustomerWithdraw,
  execOpname,
  listOpnames,
  approveOpname,
  syncOfflineQueue,
};
