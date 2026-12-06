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

module.exports = {
  nextSequenceNumber,
  requireActiveWorkOrder,
  isCabinetRuleAllowed,
  appendStockCardLedger,
  logAudit,
  normalizeSerials,
};
