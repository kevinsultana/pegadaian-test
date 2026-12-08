const prisma = require('../config/prisma');

function getPeriodYm(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}${m}`;
}

/**
 * Generate nomor dokumen terurut bulanan via DocumentSequence (zero-hardcode)
 * Format: [docType]-[whCode]-[YYYYMM]-[SEQ:4]
 */
async function nextSequenceNumber(tx, docType, whCode = '10') {
  const periodYm = getPeriodYm();
  const existing = await tx.documentSequence.findUnique({
    where: { docType_whCode_periodYm: { docType, whCode, periodYm } },
  });

  const nextSeq = existing ? existing.lastSeq + 1 : 1;
  await tx.documentSequence.upsert({
    where: { docType_whCode_periodYm: { docType, whCode, periodYm } },
    update: { lastSeq: nextSeq },
    create: { docType, whCode, periodYm, lastSeq: nextSeq },
  });

  return `${docType}-${whCode}-${periodYm}-${String(nextSeq).padStart(4, '0')}`;
}

/**
 * Generate nomor segel QR berurutan otomatis: SEAL-0001, SEAL-0002, ...
 */
async function nextAutoSealCode(tx) {
  const docType = 'SEAL';
  const whCode = 'ALL';
  const periodYm = 'ALL';
  const existing = await tx.documentSequence.findUnique({
    where: { docType_whCode_periodYm: { docType, whCode, periodYm } },
  });
  let seq = existing ? existing.lastSeq + 1 : 1;
  let candidate = `SEAL-${String(seq).padStart(4, '0')}`;
  while (await tx.qrSeal.findUnique({ where: { sealCode: candidate } })) {
    seq += 1;
    candidate = `SEAL-${String(seq).padStart(4, '0')}`;
  }
  await tx.documentSequence.upsert({
    where: { docType_whCode_periodYm: { docType, whCode, periodYm } },
    update: { lastSeq: seq },
    create: { docType, whCode, periodYm, lastSeq: seq },
  });
  return candidate;
}

/**
 * Aturan Mutlak BRD v4.0: 100% Gold Action = 1 Command Document (No WO, No Movement)
 */
async function requireActiveWorkOrder(tx, woNumberOrId, expectedTypes = []) {
  if (!woNumberOrId) {
    throw Object.assign(new Error('Ditolak (No WO, No Movement): Nomor Work Order (woNumber) wajib disertakan'), { statusCode: 400 });
  }
  const key = String(woNumberOrId).trim().toUpperCase();
  const wo = await tx.workOrder.findFirst({
    where: { OR: [{ id: woNumberOrId }, { woNumber: key }] },
  });
  if (!wo) {
    throw Object.assign(new Error(`Dokumen Perintah ${key} tidak ditemukan`), { statusCode: 404 });
  }
  if (!['RELEASED', 'IN_PROGRESS'].includes(wo.status)) {
    throw Object.assign(new Error(`Dokumen Perintah ${wo.woNumber} berstatus ${wo.status}, tidak aktif untuk dieksekusi`), { statusCode: 400 });
  }
  if (expectedTypes.length > 0 && !expectedTypes.includes(wo.woType)) {
    throw Object.assign(new Error(`WO ${wo.woNumber} bertipe ${wo.woType}, bukan ${expectedTypes.join(' / ')}`), { statusCode: 400 });
  }
  return wo;
}

/**
 * Validasi Filter Dinamis Merek & Denominasi pada Lemari (UC-02 / FR-01)
 */
function isCabinetRuleAllowed(cabinet, brandCode, weightGrams) {
  const rules = Array.isArray(cabinet.allowedRules) ? cabinet.allowedRules : [];
  if (rules.length === 0) return true;
  const wt = Number(weightGrams);
  return rules.some((rule) => {
    const brandMatch = String(rule.brand || '').toUpperCase() === String(brandCode || '').toUpperCase();
    const weights = Array.isArray(rule.weights) ? rule.weights.map(Number) : [];
    const weightMatch = weights.length === 0 || weights.includes(wt);
    return brandMatch && weightMatch;
  });
}

/**
 * Catat mutasi Stock Card Dual-Unit (Pcs & Gram fixed-point NUMERIC(18,4))
 */
async function appendStockCardLedger(tx, {
  woNumber,
  sourceDocNumber = null,
  sealOrRfid = null,
  ownershipType = 'COMPANY',
  customerId = null,
  customerName = null,
  whCode = '10',
  cabinetCode = null,
  brandCode,
  weightPerPcs,
  mutationType,
  inPcs = 0,
  outPcs = 0,
  officerRcv = null,
  officerCst = null,
  notes = null,
}) {
  const wPerPcs = Number(weightPerPcs);
  const lastEntry = await tx.stockCardLedger.findFirst({
    where: {
      whCode,
      ownershipType,
      customerId: customerId || null,
      brandCode,
      weightPerPcs: wPerPcs,
    },
    orderBy: { timestamp: 'desc' },
  });

  const openingPcs = lastEntry ? lastEntry.closingPcs : 0;
  const openingGrams = lastEntry ? Number(lastEntry.closingGrams) : 0;
  const inGrams = Number((inPcs * wPerPcs).toFixed(4));
  const outGrams = Number((outPcs * wPerPcs).toFixed(4));
  const closingPcs = openingPcs + inPcs - outPcs;
  const closingGrams = Number((openingGrams + inGrams - outGrams).toFixed(4));

  return tx.stockCardLedger.create({
    data: {
      woNumber,
      sourceDocNumber,
      sealOrRfid,
      ownershipType,
      customerId,
      customerName,
      whCode,
      cabinetCode,
      brandCode,
      weightPerPcs: wPerPcs,
      mutationType,
      openingPcs,
      openingGrams,
      inPcs,
      inGrams,
      outPcs,
      outGrams,
      closingPcs,
      closingGrams,
      officerRcv,
      officerCst,
      notes,
    },
  });
}

async function logAudit(tx, req, action, details, woNumber = null) {
  await tx.auditTrail.create({
    data: {
      woNumber,
      action,
      actor: req.user?.username || 'SYSTEM',
      actorRole: req.user?.role || null,
      outletCode: req.outletCode || req.user?.location?.code || 'OUTLET-VAULT',
      scannerId: req.scannerId || 'WEB-SCANNER-01',
      details,
      ipAddress: req.ip,
    },
  });
}

function normalizeSerials(arr) {
  if (!Array.isArray(arr)) return [];
  return [...new Set(arr.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))];
}

/**
 * Pakai ulang VaultBox berstatus EMPTY dari Master Box, atau buat baru jika belum ada.
 */
async function activateOrCreateBox(tx, boxCode, data) {
  const bCode = String(boxCode || '').trim().toUpperCase();
  const existing = await tx.vaultBox.findUnique({ where: { boxCode: bCode } });
  if (existing) {
    if (existing.status !== 'EMPTY') {
      throw Object.assign(new Error(`Box ${bCode} sedang digunakan (${existing.status})`), { statusCode: 409 });
    }
    return tx.vaultBox.update({ where: { id: existing.id }, data });
  }
  return tx.vaultBox.create({ data: { boxCode: bCode, ...data } });
}

/**
 * Alokasi koordinat Level & Bin (X-Y, misal Level 1, Bin A1) di dalam lemari.
 * Jika preferredLevel & preferredBinCode diisi, validasi agar tidak bentrok dengan box aktif lain.
 */
async function allocateCabinetBin(tx, cabinetId, preferredLevel = null, preferredBinCode = null, excludeBoxId = null) {
  if (!cabinetId) return { level: null, binCode: null };
  const cab = await tx.cabinet.findUnique({
    where: { id: cabinetId },
    select: { id: true, levels: true, binCols: true, binRows: true },
  });
  if (!cab) return { level: null, binCode: null };

  const cols = Array.isArray(cab.binCols) && cab.binCols.length > 0 ? cab.binCols : ['A', 'B', 'C', 'D'];
  const rows = Array.isArray(cab.binRows) && cab.binRows.length > 0 ? cab.binRows : [1, 2];
  const levelsCount = Number(cab.levels) || 4;

  const occupiedBoxes = await tx.$queryRaw`
    SELECT "id", "level", "binCode"
    FROM "vault_boxes"
    WHERE "cabinetId" = ${cabinetId}
      AND "status" IN ('SEALED', 'IN_VAULT', 'HOLD', 'QUARANTINE')
  `;

  const occupiedItems = await tx.$queryRaw`
    SELECT "id", "level", "binCode"
    FROM "items"
    WHERE "cabinetId" = ${cabinetId}
      AND "currentStatus" = 'IN_HUB'
      AND "level" IS NOT NULL
      AND "binCode" IS NOT NULL
  `;

  const occupiedSet = new Set([
    ...occupiedBoxes
      .filter((b) => (!excludeBoxId || b.id !== excludeBoxId) && b.level && b.binCode)
      .map((b) => `${b.level}-${String(b.binCode).toUpperCase()}`),
    ...occupiedItems.map((it) => `${it.level}-${String(it.binCode).toUpperCase()}`),
  ]);

  if (preferredLevel && preferredBinCode) {
    const lvl = Number(preferredLevel);
    const bin = String(preferredBinCode).trim().toUpperCase();
    const key = `${lvl}-${bin}`;
    if (occupiedSet.has(key)) {
      throw Object.assign(new Error(`Slot Rak ${lvl} Sekat ${bin} di lemari tersebut sudah terisi`), { statusCode: 409 });
    }
    return { level: lvl, binCode: bin };
  }

  const startLvl = preferredLevel ? Number(preferredLevel) : 1;
  const endLvl = preferredLevel ? Number(preferredLevel) : levelsCount;
  for (let lvl = startLvl; lvl <= endLvl; lvl++) {
    for (const r of rows) {
      for (const c of cols) {
        const bin = `${String(c).toUpperCase()}${r}`;
        if (preferredBinCode && String(preferredBinCode).trim().toUpperCase() !== bin) continue;
        if (!occupiedSet.has(`${lvl}-${bin}`)) {
          return { level: lvl, binCode: bin };
        }
      }
    }
  }
  return {
    level: preferredLevel ? Number(preferredLevel) : 1,
    binCode: preferredBinCode ? String(preferredBinCode).trim().toUpperCase() : `${cols[0]}${rows[0]}`,
  };
}

const crypto = require('crypto');

const SIZE_CATEGORIES = ['KECIL', 'SEDANG', 'BESAR'];

function normalizeSizeCategory(val, fallback = 'SEDANG') {
  const clean = String(val || '').trim().toUpperCase();
  return SIZE_CATEGORIES.includes(clean) ? clean : fallback;
}

function getSizeCategoryFromWeight(weightGrams) {
  const w = Number(weightGrams);
  if (!Number.isFinite(w) || w <= 0) return 'SEDANG';
  if (w <= 10) return 'KECIL';
  if (w <= 100) return 'SEDANG';
  return 'BESAR';
}

function getCabinetLevelSizeCategory(cabinet, masterCabinet, levelNum) {
  const configs = Array.isArray(masterCabinet?.levelConfigs)
    ? masterCabinet.levelConfigs
    : Array.isArray(cabinet?.masterCabinet?.levelConfigs)
    ? cabinet.masterCabinet.levelConfigs
    : [];
  const found = configs.find((c) => Number(c.level) === Number(levelNum));
  if (found?.sizeCategory) return normalizeSizeCategory(found.sizeCategory);
  if (cabinet?.sizeCategory) return normalizeSizeCategory(cabinet.sizeCategory);
  if (masterCabinet?.sizeCategory) return normalizeSizeCategory(masterCabinet.sizeCategory);
  return 'SEDANG';
}

async function syncCabinetBuiltInBoxes(tx, cabinet, masterCabinet = null) {
  if (!cabinet?.id || !cabinet?.code) return 0;
  const levels = Number(cabinet.levels || masterCabinet?.levels) || 4;
  const cols = Array.isArray(cabinet.binCols) && cabinet.binCols.length
    ? cabinet.binCols
    : Array.isArray(masterCabinet?.binCols) && masterCabinet.binCols.length
    ? masterCabinet.binCols
    : ['A', 'B', 'C', 'D'];
  const rows = Array.isArray(cabinet.binRows) && cabinet.binRows.length
    ? cabinet.binRows
    : Array.isArray(masterCabinet?.binRows) && masterCabinet.binRows.length
    ? masterCabinet.binRows
    : [1, 2];
  const outletCode = cabinet.location?.code || 'OUTLET-VAULT';
  let synced = 0;

  for (let lvl = 1; lvl <= levels; lvl++) {
    const lvlSize = getCabinetLevelSizeCategory(cabinet, masterCabinet, lvl);
    for (const r of rows) {
      for (const c of cols) {
        const binCode = `${String(c).toUpperCase()}${r}`;
        const boxCode = `${cabinet.code}-L${lvl}-${binCode}`;
        const newId = crypto.randomUUID();
        await tx.$executeRaw`
          INSERT INTO "vault_boxes" (
            "id", "boxCode", "brandCode", "weightGrams", "ownershipType", "status",
            "outletCode", "homeCabinetId", "sizeCategory", "level", "binCode", "createdAt", "updatedAt"
          )
          VALUES (
            ${newId}, ${boxCode}, '0', 0, 'COMPANY'::"OwnershipType", 'EMPTY'::"BoxStatus",
            ${outletCode}, ${cabinet.id}, ${lvlSize}, ${lvl}, ${binCode}, NOW(), NOW()
          )
          ON CONFLICT ("boxCode") DO UPDATE SET
            "homeCabinetId" = EXCLUDED."homeCabinetId",
            "sizeCategory" = EXCLUDED."sizeCategory",
            "outletCode" = CASE WHEN "vault_boxes"."status" = 'EMPTY' THEN EXCLUDED."outletCode" ELSE "vault_boxes"."outletCode" END,
            "level" = CASE WHEN "vault_boxes"."status" = 'EMPTY' THEN EXCLUDED."level" ELSE "vault_boxes"."level" END,
            "binCode" = CASE WHEN "vault_boxes"."status" = 'EMPTY' THEN EXCLUDED."binCode" ELSE "vault_boxes"."binCode" END,
            "updatedAt" = NOW()
        `;
        synced += 1;
      }
    }
  }
  return synced;
}

async function setBoxBinPosition(tx, boxId, level, binCode) {
  if (!level && !binCode) {
    await tx.$executeRaw`
      UPDATE "vault_boxes"
      SET "level" = CASE WHEN "homeCabinetId" IS NOT NULL THEN "level" ELSE NULL END,
          "binCode" = CASE WHEN "homeCabinetId" IS NOT NULL THEN "binCode" ELSE NULL END
      WHERE "id" = ${boxId}
    `;
    return;
  }
  await tx.$executeRaw`
    UPDATE "vault_boxes"
    SET "level" = ${level ? Number(level) : null},
        "binCode" = ${binCode ? String(binCode).toUpperCase() : null}
    WHERE "id" = ${boxId}
  `;
}

async function setItemsBinPosition(tx, itemIds, level, binCode) {
  if (!Array.isArray(itemIds) || itemIds.length === 0) return;
  const lvl = level ? Number(level) : null;
  const bin = binCode ? String(binCode).toUpperCase() : null;
  for (const id of itemIds) {
    await tx.$executeRaw`
      UPDATE "items"
      SET "level" = ${lvl},
          "binCode" = ${bin}
      WHERE "id" = ${id}
    `;
  }
}

module.exports = {
  nextSequenceNumber,
  nextAutoSealCode,
  activateOrCreateBox,
  allocateCabinetBin,
  setBoxBinPosition,
  setItemsBinPosition,
  normalizeSizeCategory,
  getSizeCategoryFromWeight,
  getCabinetLevelSizeCategory,
  syncCabinetBuiltInBoxes,
  requireActiveWorkOrder,
  isCabinetRuleAllowed,
  appendStockCardLedger,
  logAudit,
  normalizeSerials,
};
