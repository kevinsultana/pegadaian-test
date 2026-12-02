const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const QRCode = require('qrcode');
const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');
const { computePutawayRecommendation } = require('../utils/putawayRecommendation');

const WO_TYPE_MAP = {
  WO_RCV: 'WO_RCV',
  'WO-RCV': 'WO_RCV',
  RCV: 'WO_RCV',
  WO_PTW: 'WO_PTW',
  'WO-PTW': 'WO_PTW',
  PTW: 'WO_PTW',
  WO_INT: 'WO_INT',
  'WO-INT': 'WO_INT',
  INT: 'WO_INT',
  WO_TRF: 'WO_TRF',
  'WO-TRF': 'WO_TRF',
  TRF: 'WO_TRF',
  WO_RTV: 'WO_RTV',
  'WO-RTV': 'WO_RTV',
  RTV: 'WO_RTV',
  WO_DFR: 'WO_DFR',
  'WO-DFR': 'WO_DFR',
  DFR: 'WO_DFR',
  WO_RCH: 'WO_RCH',
  'WO-RCH': 'WO_RCH',
  RCH: 'WO_RCH',
  WO_ISH: 'WO_ISH',
  'WO-ISH': 'WO_ISH',
  ISH: 'WO_ISH',
};

const WO_SHORT_CODE = {
  WO_RCV: 'RCV',
  WO_PTW: 'PTW',
  WO_INT: 'INT',
  WO_TRF: 'TRF',
  WO_RTV: 'RTV',
  WO_DFR: 'DFR',
  WO_RCH: 'RCH',
  WO_ISH: 'ISH',
};

const WO_MATRIX = {
  WO_RCV: {
    name: 'Penerimaan Barang dari Produsen',
    requiresVerifier: true,
    makers: ['PETUGAS_VAULT', 'SUPERVISOR_VAULT'],
    verifiers: ['SUPERVISOR_VAULT'],
    approvers: ['KEPALA_VAULT'],
  },
  WO_PTW: {
    name: 'Penyimpanan (Putaway)',
    requiresVerifier: false,
    makers: ['PETUGAS_VAULT', 'PETUGAS_HUB', 'SUPERVISOR_VAULT', 'SUPERVISOR_HUB'],
    verifiers: ['SUPERVISOR_VAULT', 'SUPERVISOR_HUB'],
    approvers: ['SUPERVISOR_VAULT', 'SUPERVISOR_HUB', 'KEPALA_VAULT', 'KEPALA_HUB'],
  },
  WO_INT: {
    name: 'Perpindahan Internal',
    requiresVerifier: false,
    makers: ['PETUGAS_VAULT', 'PETUGAS_HUB', 'SUPERVISOR_VAULT', 'SUPERVISOR_HUB'],
    verifiers: ['SUPERVISOR_VAULT', 'SUPERVISOR_HUB'],
    approvers: ['SUPERVISOR_VAULT', 'SUPERVISOR_HUB', 'KEPALA_VAULT', 'KEPALA_HUB'],
  },
  WO_TRF: {
    name: 'Transfer Vault ke Hub',
    requiresVerifier: true,
    makers: ['PETUGAS_HUB', 'SUPERVISOR_HUB'],
    verifiers: ['KEPALA_HUB', 'SUPERVISOR_VAULT'],
    approvers: ['KEPALA_VAULT'],
  },
  WO_RTV: {
    name: 'Retur Hub ke Vault',
    requiresVerifier: true,
    makers: ['PETUGAS_HUB', 'SUPERVISOR_HUB'],
    verifiers: ['KEPALA_HUB', 'SUPERVISOR_VAULT'],
    approvers: ['KEPALA_VAULT'],
  },
  WO_DFR: {
    name: 'Pengambilan Barang Defect oleh Produsen',
    requiresVerifier: true,
    makers: ['PETUGAS_VAULT', 'SUPERVISOR_VAULT'],
    verifiers: ['SUPERVISOR_VAULT'],
    approvers: ['KEPALA_VAULT'],
  },
  WO_RCH: {
    name: 'Penerimaan dari Nasabah (Buyback / Gadai / Titipan)',
    requiresVerifier: true,
    makers: ['KASIR_HUB', 'PETUGAS_HUB'],
    verifiers: ['PENAKSIR_HUB'],
    approvers: ['SUPERVISOR_HUB', 'KEPALA_HUB'],
  },
  WO_ISH: {
    name: 'Penyerahan ke Nasabah (Penjualan / Tebus Gadai / Ambil Titipan)',
    requiresVerifier: false,
    makers: ['KASIR_HUB', 'PETUGAS_HUB'],
    verifiers: ['SUPERVISOR_HUB'],
    approvers: ['SUPERVISOR_HUB', 'KEPALA_HUB'],
  },
};

const VALID_PRODUCTS = new Set(['A', 'B', 'C']);

function normalizeWoType(rawType) {
  if (!rawType) return null;
  return WO_TYPE_MAP[String(rawType).trim().toUpperCase()] || null;
}

async function generateWoNumber(tx, woType, warehouseCode) {
  const shortType = WO_SHORT_CODE[woType];
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const prefix = `WO-${shortType}-${warehouseCode}-${yy}${mm}-`;

  const latest = await tx.workOrder.findFirst({
    where: { woNumber: { startsWith: prefix } },
    orderBy: { woNumber: 'desc' },
    select: { woNumber: true },
  });

  let nextSeq = 1;
  if (latest?.woNumber) {
    const parts = latest.woNumber.split('-');
    const lastSeq = parseInt(parts[parts.length - 1], 10);
    if (!Number.isNaN(lastSeq)) nextSeq = lastSeq + 1;
  }

  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

async function logAudit(tx, { action, actor, locationCode, details, ipAddress }) {
  await tx.auditTrail.create({
    data: {
      action,
      actor: actor || 'SYSTEM',
      locationCode: locationCode || 'CENTRAL',
      details,
      ipAddress: ipAddress || null,
    },
  });
}

async function validateESignMfa(user, pin, otp) {
  if (!pin || !otp) {
    return { valid: false, message: 'PIN E-Sign dan kode OTP wajib diisi' };
  }

  if (!/^\d{6}$/.test(String(otp).trim())) {
    return { valid: false, message: 'Format kode OTP tidak valid (harus 6 digit angka)' };
  }

  if (user.eSignPinHash) {
    const pinMatch = await bcrypt.compare(String(pin), user.eSignPinHash);
    if (!pinMatch) {
      return { valid: false, message: 'PIN E-Sign tidak sesuai' };
    }
  }

  return { valid: true };
}

function validateZoneProductLetter(zoneCode, productCode) {
  if (!zoneCode || zoneCode.length < 3) return true;
  const thirdChar = zoneCode.charAt(2).toUpperCase();
  if (['A', 'B', 'C'].includes(thirdChar) && thirdChar !== productCode) {
    return false;
  }
  return true;
}

/**
 * Validasi Segregasi Kepemilikan & Item (mendukung multi-produk dalam 1 WO)
 */
async function validateItemsAndSegregation({
  woType,
  productCode,
  ownershipType,
  items = [],
  sourceZoneCode,
  destZoneCode,
}) {
  if (productCode) {
    if (!VALID_PRODUCTS.has(productCode)) {
      return 'Produk wajib salah satu dari A, B, atau C';
    }
    if (!validateZoneProductLetter(sourceZoneCode, productCode)) {
      return `Konflik produk pada lokasi asal (${sourceZoneCode}): tidak sesuai dengan Produk ${productCode}`;
    }
    if (!validateZoneProductLetter(destZoneCode, productCode)) {
      return `Konflik produk pada lokasi tujuan (${destZoneCode}): tidak sesuai dengan Produk ${productCode}`;
    }
  }

  if (['WO_TRF', 'WO_RTV'].includes(woType) && ownershipType !== 'COMPANY') {
    return `Segregasi kepemilikan: ${WO_SHORT_CODE[woType]} hanya diizinkan untuk stok Milik Perusahaan (COMPANY). Agunan Gadai / Titipan dilarang ditransfer ke/dari Vault.`;
  }

  if (woType === 'WO_DFR' && ownershipType !== 'VENDOR_DEFECT') {
    return 'WO-DFR hanya diperuntukkan bagi barang Defect (VENDOR_DEFECT)';
  }

  if (items.length === 0) return null;

  const itemIds = items.map((i) => i.itemId || i.id).filter(Boolean);

  if (itemIds.length > 0) {
    const dbItems = await prisma.item.findMany({
      where: { id: { in: itemIds } },
      select: { id: true, productCode: true, ownershipType: true, currentStatus: true },
    });

    for (const dbItem of dbItems) {
      if (['WO_TRF', 'WO_RTV'].includes(woType) && dbItem.ownershipType !== 'COMPANY') {
        return `Segregasi kepemilikan: Serial ${dbItem.id} berstatus ${dbItem.ownershipType}, tidak dapat dikirim melalui ${WO_SHORT_CODE[woType]}`;
      }
      if (woType === 'WO_ISH' && ownershipType === 'COMPANY' && dbItem.ownershipType !== 'COMPANY') {
        return `Segregasi kepemilikan: Serial ${dbItem.id} (${dbItem.ownershipType}) tidak dapat dijual sebagai stok perusahaan`;
      }
      if (woType === 'WO_ISH' && dbItem.currentStatus === 'QUARANTINE') {
        return `Serial ${dbItem.id} berstatus QUARANTINE dan tidak dapat diserahkan ke nasabah`;
      }
    }
  }

  return null;
}

/**
 * Validasi & bangun baris kebutuhan produk/SKU (multi-produk) pada Work Order
 */
async function validateAndBuildWorkOrderLines({ lines = [], warehouseCode = '10' }) {
  if (!Array.isArray(lines) || lines.length === 0) {
    return { builtLines: [], headerProductCode: null, totalPieces: 0, totalWeightGrams: 0 };
  }

  const [products, skus] = await Promise.all([
    prisma.product.findMany({ select: { code: true, name: true, brandName: true } }),
    prisma.skuMaster.findMany({ select: { code: true, productCode: true, nominalWeight: true } }),
  ]);
  const productMap = Object.fromEntries(products.map((p) => [p.code, p]));
  const skuMap = Object.fromEntries(skus.map((s) => [s.code, s]));

  const builtLines = [];
  for (let idx = 0; idx < lines.length; idx++) {
    const raw = lines[idx];
    const pCode = String(raw.productCode || '').trim().toUpperCase();
    if (!pCode || !productMap[pCode]) {
      return { error: `Baris ke-${idx + 1}: Master Produk "${pCode}" tidak terdaftar` };
    }

    const qty = Number(raw.qty ?? 1);
    if (!Number.isInteger(qty) || qty < 1) {
      return { error: `Baris ke-${idx + 1}: Qty minimal 1 keping` };
    }

    const sCode = raw.skuCode ? String(raw.skuCode).trim().toUpperCase() : null;
    if (sCode) {
      const sku = skuMap[sCode];
      if (!sku) return { error: `Baris ke-${idx + 1}: SKU "${sCode}" tidak ditemukan di SkuMaster` };
      if (sku.productCode !== pCode) {
        return { error: `Baris ke-${idx + 1}: SKU ${sCode} milik Produk ${sku.productCode}, bukan Produk ${pCode}` };
      }
    }

    const nominalWeight = Number(raw.nominalWeight || (sCode ? skuMap[sCode]?.nominalWeight : 0) || 0);
    const totalWeightGrams = Number((nominalWeight * qty).toFixed(3));

    const rec = await computePutawayRecommendation({
      productCode: pCode,
      weightGrams: nominalWeight || 100,
      warehouseCode,
      zoneType: warehouseCode === '10' ? 'VAULT_STORAGE' : 'HUB_STORAGE',
    });

    builtLines.push({
      productCode: pCode,
      skuCode: sCode,
      nominalWeight,
      qty,
      totalWeightGrams,
      destDrawerCode: raw.destDrawerCode || rec?.bestMatch?.drawerCode || null,
      notes: raw.notes || null,
    });
  }

  const uniqueProducts = [...new Set(builtLines.map((l) => l.productCode))];
  const headerProductCode = uniqueProducts.length === 1 ? uniqueProducts[0] : null;
  const totalPieces = builtLines.reduce((s, l) => s + l.qty, 0);
  const totalWeightGrams = Number(builtLines.reduce((s, l) => s + l.totalWeightGrams, 0).toFixed(3));

  return { builtLines, headerProductCode, totalPieces, totalWeightGrams };
}

// =====================================================================
// 1. LIST & DETAIL WORK ORDER
// =====================================================================

const listExecutors = async (req, res) => {
  try {
    const warehouseCode = req.query.warehouseCode ? String(req.query.warehouseCode).trim() : null;
    const where = { isActive: true };
    if (warehouseCode) {
      where.OR = [
        { location: { warehouseCode } },
        { role: 'SUPER_ADMIN' },
      ];
    }

    const users = await prisma.user.findMany({
      where,
      select: {
        id: true,
        userCode: true,
        username: true,
        fullName: true,
        role: true,
        location: { select: { id: true, code: true, warehouseCode: true, name: true, type: true } },
      },
      orderBy: [{ role: 'asc' }, { fullName: 'asc' }],
    });

    return sendSuccess(res, users, 'Daftar pelaksana berhasil diambil');
  } catch (err) {
    console.error('listExecutors error:', err);
    return sendError(res, 'Gagal mengambil daftar pelaksana', 500);
  }
};

const listWorkOrders = async (req, res) => {
  try {
    const { woType, status, warehouseCode, productCode, isEmergency, search } = req.query;
    const where = { ...(req.rlsFilter || {}) };

    if (woType) {
      const normalized = normalizeWoType(woType);
      if (normalized) where.woType = normalized;
    }
    if (status) where.status = status;
    if (warehouseCode) where.warehouseCode = warehouseCode;
    if (productCode) where.productCode = productCode.toUpperCase();
    if (isEmergency !== undefined) where.isEmergency = isEmergency === 'true';
    if (search) {
      where.OR = [
        { woNumber: { contains: search, mode: 'insensitive' } },
        { referenceDoc: { contains: search, mode: 'insensitive' } },
        { wodNumber: { contains: search, mode: 'insensitive' } },
      ];
    }

    const workOrders = await prisma.workOrder.findMany({
      where,
      include: {
        location: { select: { id: true, code: true, warehouseCode: true, name: true } },
        destLocation: { select: { id: true, code: true, warehouseCode: true, name: true } },
        lines: true,
        items: true,
        signatures: { orderBy: { signedAt: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return sendSuccess(res, workOrders, 'Daftar Work Order berhasil diambil');
  } catch (err) {
    console.error('listWorkOrders error:', err);
    return sendError(res, 'Gagal mengambil daftar Work Order', 500);
  }
};

const getWorkOrderById = async (req, res) => {
  try {
    const { id } = req.params;
    const wo = await prisma.workOrder.findFirst({
      where: {
        OR: [{ id }, { woNumber: id }],
      },
      include: {
        location: true,
        destLocation: true,
        product: true,
        lines: true,
        items: { include: { item: true } },
        signatures: { orderBy: { signedAt: 'asc' } },
        emergencyRegister: true,
      },
    });

    if (!wo) {
      return sendError(res, 'Work Order tidak ditemukan', 404);
    }

    // Row-Level Security check
    if (req.rlsFilter?.locationId && wo.locationId !== req.rlsFilter.locationId && wo.destLocationId !== req.rlsFilter.locationId) {
      return sendError(res, 'Akses ditolak (RLS): Work Order milik gudang lain', 403);
    }

    return sendSuccess(res, wo, 'Detail Work Order berhasil diambil');
  } catch (err) {
    console.error('getWorkOrderById error:', err);
    return sendError(res, 'Gagal mengambil detail Work Order', 500);
  }
};

// =====================================================================
// 2. CREATE WORK ORDER (8 JENIS WO)
// =====================================================================

const createWorkOrder = async (req, res) => {
  try {
    const {
      woType: rawType,
      warehouseCode: bodyWhCode,
      locationId: bodyLocId,
      destLocationId,
      productCode: rawProduct,
      ownershipType = 'COMPANY',
      referenceDoc,
      sourceZoneCode,
      destZoneCode,
      plannedStart,
      plannedEnd,
      lines = [],
      items = [],
      submitImmediately = false,
      externalPartyName,
      externalPartyIdNo,
      externalOrg,
      letterNumber,
      letterSentAt,
      letterReceivedAt,
      securityBagNo,
      sealNo,
      notes,
    } = req.body;

    const woType = normalizeWoType(rawType);
    if (!woType) {
      return sendError(res, 'Jenis WO tidak valid. Gunakan: WO_RCV, WO_PTW, WO_INT, WO_TRF, WO_RTV, WO_DFR, WO_RCH, atau WO_ISH', 400);
    }

    const locationId = bodyLocId || req.user.locationId;
    const location = await prisma.location.findUnique({ where: { id: locationId } });
    if (!location) {
      return sendError(res, 'Lokasi gudang tidak ditemukan', 404);
    }

    const warehouseCode = bodyWhCode || location.warehouseCode || '10';

    let headerProductCode = null;
    let builtLines = [];
    let totalPieces = 0;
    let totalWeightGrams = 0;

    if (Array.isArray(lines) && lines.length > 0) {
      const lineResult = await validateAndBuildWorkOrderLines({ lines, warehouseCode });
      if (lineResult.error) {
        return sendError(res, lineResult.error, 400);
      }
      builtLines = lineResult.builtLines;
      headerProductCode = lineResult.headerProductCode;
      totalPieces = lineResult.totalPieces;
      totalWeightGrams = lineResult.totalWeightGrams;
    } else {
      const pCode = String(rawProduct || '').trim().toUpperCase();
      if (pCode && pCode !== 'MULTI') {
        const productMaster = await prisma.product.findUnique({ where: { code: pCode } });
        if (!productMaster) {
          return sendError(res, `Master Produk ${pCode} tidak terdaftar di tabel Product`, 400);
        }
        headerProductCode = pCode;
      }
      totalPieces = items.length;
      totalWeightGrams = items.reduce((sum, i) => sum + Number(i.nominalWeight || i.weight || 0), 0);
    }

    if (woType === 'WO_DFR') {
      if (!letterNumber || !letterSentAt || !letterReceivedAt || !externalPartyName || !externalPartyIdNo) {
        return sendError(
          res,
          'WO-DFR wajib memuat nomor surat, waktu surat dikirim & diterima, nama dan identitas pengambil produsen',
          400
        );
      }
    }

    const segError = await validateItemsAndSegregation({
      woType,
      productCode: headerProductCode,
      ownershipType,
      items,
      sourceZoneCode,
      destZoneCode,
    });
    if (segError) {
      return sendError(res, segError, 400);
    }

    const created = await prisma.$transaction(async (tx) => {
      const woNumber = await generateWoNumber(tx, woType, warehouseCode);
      const initialStatus = submitImmediately ? 'SUBMITTED' : 'DRAFT';

      const wo = await tx.workOrder.create({
        data: {
          woNumber,
          woType,
          status: initialStatus,
          warehouseCode,
          locationId: location.id,
          destLocationId: destLocationId || null,
          productCode: headerProductCode,
          ownershipType,
          referenceDoc: referenceDoc || null,
          sourceZoneCode: sourceZoneCode || null,
          destZoneCode: destZoneCode || null,
          plannedStart: plannedStart ? new Date(plannedStart) : null,
          plannedEnd: plannedEnd ? new Date(plannedEnd) : null,
          totalPieces,
          totalWeightGrams,
          makerId: req.user.id,
          externalPartyName: externalPartyName || null,
          externalPartyIdNo: externalPartyIdNo || null,
          externalOrg: externalOrg || null,
          letterNumber: letterNumber || null,
          letterSentAt: letterSentAt ? new Date(letterSentAt) : null,
          letterReceivedAt: letterReceivedAt ? new Date(letterReceivedAt) : null,
          securityBagNo: securityBagNo || null,
          sealNo: sealNo || null,
          notes: notes || null,
          lines: builtLines.length > 0 ? { create: builtLines } : undefined,
          items: {
            create: items
              .filter((i) => i.itemId || i.id)
              .map((i) => ({
                itemId: i.itemId || i.id,
                skuCode: i.skuCode || '',
                nominalWeight: Number(i.nominalWeight || i.weight || 0),
                sourceDrawerCode: i.sourceDrawerCode || null,
                destDrawerCode: i.destDrawerCode || null,
                notes: i.notes || null,
              })),
          },
          signatures: {
            create: {
              userId: req.user.id,
              userName: req.user.fullName,
              userRole: req.user.role,
              signRole: 'MAKER',
              signMode: 'E_SIGN',
              signatureHash: crypto
                .createHash('sha256')
                .update(`${woNumber}|MAKER|${req.user.id}|${Date.now()}`)
                .digest('hex'),
            },
          },
        },
        include: {
          lines: true,
          items: true,
          signatures: true,
        },
      });

      await logAudit(tx, {
        action: `WO_CREATE_${initialStatus}`,
        actor: req.user.username,
        locationCode: location.code,
        details: `Work Order ${wo.woNumber} (${WO_SHORT_CODE[woType]}, Produk ${headerProductCode || 'MULTI'}, ${totalPieces} keping / ${totalWeightGrams}g) dibuat oleh ${req.user.username}`,
        ipAddress: req.ip,
      });

      return wo;
    });

    let recommendation = null;
    if (['WO_RCV', 'WO_PTW'].includes(woType) && headerProductCode) {
      recommendation = await computePutawayRecommendation({
        productCode: headerProductCode,
        weightGrams: totalWeightGrams || Number(req.body.estimatedWeightGrams || 0),
        warehouseCode,
        zoneType: warehouseCode === '10' ? 'VAULT_STORAGE' : 'HUB_STORAGE',
      });
    }

    return sendSuccess(
      res,
      {
        ...created,
        recommendedCabinet: recommendation?.recommendedCabinet || null,
        recommendedDrawer: recommendation?.recommendedDrawer || null,
      },
      `Work Order ${created.woNumber} berhasil dibuat`,
      201
    );
  } catch (err) {
    console.error('createWorkOrder error:', err);
    return sendError(res, err.message || 'Gagal membuat Work Order', 500);
  }
};

// =====================================================================
// 3. STATE MACHINE: SUBMIT, VERIFY, APPROVE, REJECT, REVISE, EXECUTE, CANCEL
// =====================================================================

const submitWorkOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const wo = await prisma.workOrder.findUnique({ where: { id } });
    if (!wo) return sendError(res, 'Work Order tidak ditemukan', 404);
    if (wo.status !== 'DRAFT') {
      return sendError(res, `WO berstatus ${wo.status}, hanya status DRAFT yang dapat diajukan`, 400);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const resWo = await tx.workOrder.update({
        where: { id },
        data: { status: 'SUBMITTED' },
      });
      await logAudit(tx, {
        action: 'WO_SUBMITTED',
        actor: req.user.username,
        locationCode: wo.warehouseCode,
        details: `WO ${wo.woNumber} diajukan untuk verifikasi/approval`,
        ipAddress: req.ip,
      });
      return resWo;
    });

    return sendSuccess(res, updated, `WO ${updated.woNumber} berhasil diajukan`);
  } catch (err) {
    console.error('submitWorkOrder error:', err);
    return sendError(res, 'Gagal mengajukan Work Order', 500);
  }
};

const verifyWorkOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const { pin, otp, deviceId } = req.body;

    const wo = await prisma.workOrder.findUnique({ where: { id } });
    if (!wo) return sendError(res, 'Work Order tidak ditemukan', 404);
    if (wo.status !== 'SUBMITTED') {
      return sendError(res, `WO berstatus ${wo.status}, harus berstatus SUBMITTED untuk diverifikasi`, 400);
    }

    // Segregation of Duties (SoD) — SUPER_ADMIN bypass
    if (req.user.id === wo.makerId && req.user.role !== 'SUPER_ADMIN') {
      await logAudit(prisma, {
        action: 'SECURITY_VIOLATION_SOD',
        actor: req.user.username,
        locationCode: wo.warehouseCode,
        details: `Pelanggaran SoD: Pembuat WO ${wo.woNumber} (${req.user.username}) mencoba memverifikasi WO sendiri`,
        ipAddress: req.ip,
      });
      return sendError(res, 'Pelanggaran SoD: Pembuat WO tidak boleh memverifikasi WO sendiri', 403);
    }

    const mfa = await validateESignMfa(req.user, pin, otp);
    if (!mfa.valid) return sendError(res, mfa.message, 400);

    const updated = await prisma.$transaction(async (tx) => {
      const sigHash = crypto
        .createHash('sha256')
        .update(`${wo.woNumber}|VERIFIER|${req.user.id}|${wo.revisionNo}|${Date.now()}`)
        .digest('hex');

      const resWo = await tx.workOrder.update({
        where: { id },
        data: {
          status: 'VERIFIED',
          verifierId: req.user.id,
        },
      });

      await tx.workOrderSignature.create({
        data: {
          workOrderId: id,
          userId: req.user.id,
          userName: req.user.fullName,
          userRole: req.user.role,
          signRole: 'VERIFIER',
          signMode: 'E_SIGN',
          deviceId: deviceId || req.headers['user-agent'] || 'WEB',
          otpVerified: true,
          pinVerified: true,
          signatureHash: sigHash,
        },
      });

      await logAudit(tx, {
        action: 'WO_VERIFIED',
        actor: req.user.username,
        locationCode: wo.warehouseCode,
        details: `WO ${wo.woNumber} diverifikasi (E-Sign MFA) oleh ${req.user.fullName}`,
        ipAddress: req.ip,
      });

      return resWo;
    });

    return sendSuccess(res, updated, `WO ${updated.woNumber} berhasil diverifikasi`);
  } catch (err) {
    console.error('verifyWorkOrder error:', err);
    return sendError(res, 'Gagal memverifikasi Work Order', 500);
  }
};

const approveWorkOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const { pin, otp, deviceId } = req.body;

    const wo = await prisma.workOrder.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!wo) return sendError(res, 'Work Order tidak ditemukan', 404);

    const matrix = WO_MATRIX[wo.woType];
    if (matrix?.requiresVerifier && wo.status !== 'VERIFIED') {
      return sendError(
        res,
        `Jenis ${WO_SHORT_CODE[wo.woType]} wajib diverifikasi (VERIFIED) terlebih dahulu sebelum disetujui`,
        400
      );
    }

    if (!['SUBMITTED', 'VERIFIED'].includes(wo.status)) {
      return sendError(res, `WO berstatus ${wo.status} tidak dapat disetujui`, 400);
    }

    // Segregation of Duties (SoD): maker !== verifier !== approver — SUPER_ADMIN bypass
    if ((req.user.id === wo.makerId || (wo.verifierId && req.user.id === wo.verifierId)) && req.user.role !== 'SUPER_ADMIN') {
      await logAudit(prisma, {
        action: 'SECURITY_VIOLATION_SOD',
        actor: req.user.username,
        locationCode: wo.warehouseCode,
        details: `Pelanggaran SoD: ${req.user.username} mencoba menyetujui WO ${wo.woNumber} yang dibuat/diverifikasinya sendiri`,
        ipAddress: req.ip,
      });
      return sendError(res, 'Pelanggaran SoD: Pembuat atau Verifikator tidak boleh menyetujui WO yang sama', 403);
    }

    const mfa = await validateESignMfa(req.user, pin, otp);
    if (!mfa.valid) return sendError(res, mfa.message, 400);

    const updated = await prisma.$transaction(async (tx) => {
      const sigHash = crypto
        .createHash('sha256')
        .update(`${wo.woNumber}|APPROVER|${req.user.id}|${wo.revisionNo}|${Date.now()}`)
        .digest('hex');

      const resWo = await tx.workOrder.update({
        where: { id },
        data: {
          status: 'APPROVED',
          approverId: req.user.id,
          isLocked: true,
        },
        include: { items: true, signatures: true },
      });

      await tx.workOrderSignature.create({
        data: {
          workOrderId: id,
          userId: req.user.id,
          userName: req.user.fullName,
          userRole: req.user.role,
          signRole: 'APPROVER',
          signMode: 'E_SIGN',
          deviceId: deviceId || req.headers['user-agent'] || 'WEB',
          otpVerified: true,
          pinVerified: true,
          signatureHash: sigHash,
        },
      });

      // Reservasi serial untuk WO mutasi stok yang sudah ada di gudang
      if (['WO_PTW', 'WO_INT', 'WO_TRF', 'WO_RTV', 'WO_DFR', 'WO_ISH'].includes(wo.woType) && wo.items.length > 0) {
        const itemIds = wo.items.map((i) => i.itemId);
        await tx.item.updateMany({
          where: { id: { in: itemIds } },
          data: { currentStatus: 'RESERVED' },
        });
      }

      await logAudit(tx, {
        action: 'WO_APPROVED',
        actor: req.user.username,
        locationCode: wo.warehouseCode,
        details: `WO ${wo.woNumber} disetujui (E-Sign MFA) oleh ${req.user.fullName} dan dokumen dikunci`,
        ipAddress: req.ip,
      });

      return resWo;
    });

    return sendSuccess(res, updated, `WO ${updated.woNumber} disetujui dan terkunci`);
  } catch (err) {
    console.error('approveWorkOrder error:', err);
    return sendError(res, 'Gagal menyetujui Work Order', 500);
  }
};

const rejectWorkOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    if (!reason || !String(reason).trim()) {
      return sendError(res, 'Alasan penolakan wajib diisi', 400);
    }

    const wo = await prisma.workOrder.findUnique({ where: { id } });
    if (!wo) return sendError(res, 'Work Order tidak ditemukan', 404);
    if (!['SUBMITTED', 'VERIFIED'].includes(wo.status)) {
      return sendError(res, `WO berstatus ${wo.status} tidak dapat ditolak`, 400);
    }
    if (req.user.id === wo.makerId && req.user.role !== 'SUPER_ADMIN') {
      return sendError(res, 'Pelanggaran SoD: Pembuat tidak dapat menolak WO sendiri', 403);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const resWo = await tx.workOrder.update({
        where: { id },
        data: {
          status: 'REJECTED',
          rejectedReason: String(reason).trim(),
          isLocked: false,
        },
      });
      await logAudit(tx, {
        action: 'WO_REJECTED',
        actor: req.user.username,
        locationCode: wo.warehouseCode,
        details: `WO ${wo.woNumber} ditolak oleh ${req.user.username}: ${reason}`,
        ipAddress: req.ip,
      });
      return resWo;
    });

    return sendSuccess(res, updated, `WO ${updated.woNumber} ditolak dan dikembalikan ke pembuat`);
  } catch (err) {
    console.error('rejectWorkOrder error:', err);
    return sendError(res, 'Gagal menolak Work Order', 500);
  }
};

const reviseWorkOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const { destZoneCode, plannedStart, plannedEnd, notes, submitImmediately = true } = req.body;

    const wo = await prisma.workOrder.findUnique({ where: { id } });
    if (!wo) return sendError(res, 'Work Order tidak ditemukan', 404);
    if (wo.status !== 'REJECTED') {
      return sendError(res, 'Hanya WO berstatus REJECTED yang dapat direvisi menjadi versi baru', 400);
    }
    if (req.user.id !== wo.makerId && req.user.role !== 'SUPER_ADMIN') {
      return sendError(res, 'Hanya pembuat WO yang dapat merevisi WO yang ditolak', 403);
    }

    const updated = await prisma.$transaction(async (tx) => {
      // Hapus e-sign lama (selain MAKER) agar wajib melalui approval ulang
      await tx.workOrderSignature.deleteMany({
        where: { workOrderId: id, signRole: { not: 'MAKER' } },
      });

      const nextStatus = submitImmediately ? 'SUBMITTED' : 'DRAFT';
      const resWo = await tx.workOrder.update({
        where: { id },
        data: {
          status: nextStatus,
          revisionNo: wo.revisionNo + 1,
          verifierId: null,
          approverId: null,
          rejectedReason: null,
          isLocked: false,
          destZoneCode: destZoneCode !== undefined ? destZoneCode : wo.destZoneCode,
          plannedStart: plannedStart ? new Date(plannedStart) : wo.plannedStart,
          plannedEnd: plannedEnd ? new Date(plannedEnd) : wo.plannedEnd,
          notes: notes !== undefined ? notes : wo.notes,
        },
        include: { signatures: true },
      });

      await logAudit(tx, {
        action: 'WO_REVISED',
        actor: req.user.username,
        locationCode: wo.warehouseCode,
        details: `WO ${wo.woNumber} direvisi menjadi versi ${resWo.revisionNo} (${nextStatus})`,
        ipAddress: req.ip,
      });

      return resWo;
    });

    return sendSuccess(res, updated, `WO ${updated.woNumber} berhasil direvisi ke versi ${updated.revisionNo}`);
  } catch (err) {
    console.error('reviseWorkOrder error:', err);
    return sendError(res, 'Gagal merevisi Work Order', 500);
  }
};

const executeWorkOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      executor1Id,
      executor2Id,
      scannedItemIds = [],
      signMode = 'E_SIGN',
      deviceId,
      notes,
    } = req.body;

    const wo = await prisma.workOrder.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!wo) return sendError(res, 'Work Order tidak ditemukan', 404);

    if (wo.status === 'SUSPENDED') {
      return sendError(res, 'WO ditangguhkan (SUSPENDED) karena lokasi terkait sedang di-freeze untuk Stock Opname', 400);
    }

    if (!['APPROVED', 'IN_EXECUTION'].includes(wo.status)) {
      await logAudit(prisma, {
        action: 'SECURITY_VIOLATION_NO_WO',
        actor: req.user.username,
        locationCode: wo.warehouseCode,
        details: `Upaya eksekusi mutasi dengan WO ${wo.woNumber} berstatus ${wo.status} (bukan APPROVED)`,
        ipAddress: req.ip,
      });
      return sendError(res, `Mutasi ditolak: WO berstatus ${wo.status}, wajib berstatus APPROVED`, 400);
    }

    // Cek kedaluwarsa jendela eksekusi (WO-008)
    if (wo.plannedEnd && new Date() > new Date(wo.plannedEnd)) {
      await prisma.workOrder.update({
        where: { id },
        data: { status: 'EXPIRED' },
      });
      return sendError(res, 'WO telah kedaluwarsa (EXPIRED) karena melewati jendela waktu eksekusi. Silakan ajukan ulang.', 400);
    }

    // Validasi Dual Control: 2 pelaksana berbeda (WO-007) — SUPER_ADMIN boleh eksekusi dengan 1 akun
    const isSuperAdmin = req.user.role === 'SUPER_ADMIN';
    const exec1Key = String(executor1Id || req.user.id).trim();
    const exec2Key = executor2Id ? String(executor2Id).trim() : (isSuperAdmin ? exec1Key : '');
    if (!exec2Key) {
      return sendError(res, 'Dual Control: Pelaksana 2 (executor2Id) wajib diisi untuk eksekusi WO', 400);
    }

    const user1 = await prisma.user.findFirst({
      where: { OR: [{ id: exec1Key }, { userCode: exec1Key }, { username: exec1Key }] },
    });
    const user2 =
      exec2Key === exec1Key
        ? user1
        : await prisma.user.findFirst({
            where: { OR: [{ id: exec2Key }, { userCode: exec2Key }, { username: exec2Key }] },
          });

    if (!user1 || !user2) {
      return sendError(res, 'Data pelaksana 1 atau pelaksana 2 tidak ditemukan', 404);
    }
    if (user1.id === user2.id && !isSuperAdmin) {
      return sendError(res, 'Pelanggaran Dual Control: Pelaksana 1 dan Pelaksana 2 harus dua petugas yang berbeda', 400);
    }

    // Validasi serial yang di-scan harus ada di daftar WO (WO-006 / IMV-004)
    if (scannedItemIds.length > 0 && wo.items.length > 0) {
      const allowedIds = new Set(wo.items.map((i) => i.itemId));
      const extra = scannedItemIds.find((sid) => !allowedIds.has(sid));
      if (extra) {
        return sendError(res, `Serial ${extra} tidak terdaftar dalam WO ${wo.woNumber}`, 400);
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const now = new Date();
      const resWo = await tx.workOrder.update({
        where: { id },
        data: {
          status: 'COMPLETED',
          executor1Id: user1.id,
          executor2Id: user2.id,
          actualStart: wo.actualStart || now,
          actualEnd: now,
          notes: notes ? `${wo.notes || ''}\n[Eksekusi] ${notes}`.trim() : wo.notes,
        },
        include: { items: true, signatures: true },
      });

      await tx.workOrderSignature.createMany({
        data: [
          {
            workOrderId: id,
            userId: user1.id,
            userName: user1.fullName,
            userRole: user1.role,
            signRole: 'EXECUTOR_1',
            signMode,
            deviceId: deviceId || 'HANDHELD',
            signatureHash: crypto.createHash('sha256').update(`${wo.woNumber}|EXEC1|${user1.id}|${now.toISOString()}`).digest('hex'),
          },
          {
            workOrderId: id,
            userId: user2.id,
            userName: user2.fullName,
            userRole: user2.role,
            signRole: 'EXECUTOR_2',
            signMode,
            deviceId: deviceId || 'HANDHELD',
            signatureHash: crypto.createHash('sha256').update(`${wo.woNumber}|EXEC2|${user2.id}|${now.toISOString()}`).digest('hex'),
          },
        ],
      });

      await logAudit(tx, {
        action: 'WO_COMPLETED',
        actor: req.user.username,
        locationCode: wo.warehouseCode,
        details: `WO ${wo.woNumber} selesai dieksekusi oleh ${user1.fullName} & ${user2.fullName} (${signMode})`,
        ipAddress: req.ip,
      });

      return resWo;
    });

    return sendSuccess(res, updated, `WO ${updated.woNumber} selesai dieksekusi (COMPLETED)`);
  } catch (err) {
    console.error('executeWorkOrder error:', err);
    return sendError(res, 'Gagal mengeksekusi Work Order', 500);
  }
};

const cancelWorkOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    if (!reason || !String(reason).trim()) {
      return sendError(res, 'Alasan pembatalan wajib diisi', 400);
    }

    const wo = await prisma.workOrder.findUnique({
      where: { id },
      include: { items: { include: { item: true } } },
    });
    if (!wo) return sendError(res, 'Work Order tidak ditemukan', 404);

    if (['IN_EXECUTION', 'COMPLETED', 'CANCELLED'].includes(wo.status)) {
      return sendError(res, `WO berstatus ${wo.status} tidak dapat dibatalkan`, 400);
    }

    const hasInTransit = wo.items.some((i) => i.item?.currentStatus === 'IN_TRANSIT');
    if (hasInTransit) {
      return sendError(res, 'Pembatalan ditolak: Barang sudah berstatus IN_TRANSIT / dispatch', 400);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const resWo = await tx.workOrder.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          cancelledReason: String(reason).trim(),
        },
      });

      // Lepaskan reservasi stok
      const itemIds = wo.items.map((i) => i.itemId);
      if (itemIds.length > 0) {
        const restoreStatus = wo.warehouseCode === '10' ? 'IN_VAULT' : 'IN_HUB';
        await tx.item.updateMany({
          where: { id: { in: itemIds }, currentStatus: 'RESERVED' },
          data: { currentStatus: restoreStatus },
        });
      }

      await logAudit(tx, {
        action: 'WO_CANCELLED',
        actor: req.user.username,
        locationCode: wo.warehouseCode,
        details: `WO ${wo.woNumber} dibatalkan oleh ${req.user.username}: ${reason}`,
        ipAddress: req.ip,
      });

      return resWo;
    });

    return sendSuccess(res, updated, `WO ${updated.woNumber} berhasil dibatalkan dan reservasi dilepas`);
  } catch (err) {
    console.error('cancelWorkOrder error:', err);
    return sendError(res, 'Gagal membatalkan Work Order', 500);
  }
};

// =====================================================================
// 4. CETAK / PREVIEW FORM WO BER-QR VERIFIKASI (WO-009)
// =====================================================================

const printWorkOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const wo = await prisma.workOrder.findUnique({
      where: { id },
      include: {
        location: true,
        destLocation: true,
        product: true,
        lines: true,
        items: { include: { item: true } },
        signatures: { orderBy: { signedAt: 'asc' } },
      },
    });
    if (!wo) return sendError(res, 'Work Order tidak ditemukan', 404);

    const updated = await prisma.$transaction(async (tx) => {
      const resWo = await tx.workOrder.update({
        where: { id },
        data: { printCount: { increment: 1 } },
      });

      await logAudit(tx, {
        action: 'WO_PRINTED',
        actor: req.user.username,
        locationCode: wo.warehouseCode,
        details: `WO ${wo.woNumber} dicetak (cetakan ke-${resWo.printCount})`,
        ipAddress: req.ip,
      });

      return resWo;
    });

    const isCopy = updated.printCount > 1;
    const watermark = isCopy ? `SALINAN ke-${updated.printCount}` : 'ASLI';

    const qrPayload = JSON.stringify({
      woNumber: wo.woNumber,
      woType: WO_SHORT_CODE[wo.woType],
      status: wo.status,
      revisionNo: wo.revisionNo,
      productCode: wo.productCode,
      warehouseCode: wo.warehouseCode,
      printCount: updated.printCount,
    });
    const qrVerificationDataUrl = await QRCode.toDataURL(qrPayload);

    return sendSuccess(
      res,
      {
        formCode: 'WMS-F-01 Rev.1',
        watermark,
        isCopy,
        printCount: updated.printCount,
        qrVerificationDataUrl,
        workOrder: { ...wo, printCount: updated.printCount },
      },
      `Dokumen cetak WO ${wo.woNumber} siap (${watermark})`
    );
  } catch (err) {
    console.error('printWorkOrder error:', err);
    return sendError(res, 'Gagal membuat preview cetak Work Order', 500);
  }
};

// =====================================================================
// 5. MODE DARURAT: REGISTRASI WOD & BACK-ENTRY (MD-012, WO-010..013)
// =====================================================================

const listEmergencyRegisters = async (req, res) => {
  try {
    const { warehouseCode, status } = req.query;
    const where = {};
    if (warehouseCode) where.warehouseCode = warehouseCode;
    if (status) where.status = status;

    const list = await prisma.emergencyWoRegister.findMany({
      where,
      include: { workOrder: { select: { id: true, woNumber: true, status: true } } },
      orderBy: { wodNumber: 'asc' },
    });

    return sendSuccess(res, list, 'Daftar nomor seri WO Darurat (WOD) berhasil diambil');
  } catch (err) {
    console.error('listEmergencyRegisters error:', err);
    return sendError(res, 'Gagal mengambil daftar WOD', 500);
  }
};

const registerEmergencyWoSeries = async (req, res) => {
  try {
    const { warehouseCode, startNumber, endNumber, holderUserId, wodNumbers } = req.body;
    if (!warehouseCode) {
      return sendError(res, 'warehouseCode wajib diisi (contoh: 10 atau 20)', 400);
    }

    let targets = [];
    if (Array.isArray(wodNumbers) && wodNumbers.length > 0) {
      targets = wodNumbers.map((w) => String(w).trim().toUpperCase());
    } else if (startNumber !== undefined && endNumber !== undefined) {
      const start = parseInt(startNumber, 10);
      const end = parseInt(endNumber, 10);
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || end - start > 500) {
        return sendError(res, 'Rentang nomor seri WOD tidak valid (maksimal 500 nomor per batch)', 400);
      }
      for (let i = start; i <= end; i++) {
        targets.push(`WOD-${warehouseCode}-${String(i).padStart(4, '0')}`);
      }
    } else {
      return sendError(res, 'Berikan wodNumbers atau startNumber & endNumber', 400);
    }

    const existing = await prisma.emergencyWoRegister.findMany({
      where: { wodNumber: { in: targets } },
      select: { wodNumber: true },
    });
    if (existing.length > 0) {
      return sendError(
        res,
        `Nomor WOD duplikat ditemukan: ${existing.map((e) => e.wodNumber).join(', ')}`,
        409
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.emergencyWoRegister.createMany({
        data: targets.map((wodNumber) => ({
          wodNumber,
          warehouseCode,
          holderUserId: holderUserId || req.user.userCode || req.user.username,
          status: 'UNUSED',
        })),
      });

      await logAudit(tx, {
        action: 'WOD_SERIES_REGISTERED',
        actor: req.user.username,
        locationCode: warehouseCode,
        details: `Registrasi ${targets.length} nomor WOD (${targets[0]} s.d. ${targets[targets.length - 1]})`,
        ipAddress: req.ip,
      });
    });

    return sendSuccess(
      res,
      { count: targets.length, first: targets[0], last: targets[targets.length - 1] },
      `${targets.length} nomor seri WOD berhasil didaftarkan`,
      201
    );
  } catch (err) {
    console.error('registerEmergencyWoSeries error:', err);
    return sendError(res, 'Gagal mendaftarkan nomor seri WOD', 500);
  }
};

const backEntryEmergencyWo = async (req, res) => {
  try {
    const {
      wodNumber,
      woType: rawType,
      warehouseCode: bodyWhCode,
      locationId: bodyLocId,
      productCode: rawProduct,
      ownershipType = 'COMPANY',
      referenceDoc,
      sourceZoneCode,
      destZoneCode,
      actualExecutedAt,
      scanAttachmentUrl,
      lines = [],
      items = [],
      executor1Id,
      executor2Id,
      approverId,
      lateReason,
      notes,
    } = req.body;

    if (!wodNumber || !actualExecutedAt || !scanAttachmentUrl) {
      return sendError(
        res,
        'wodNumber, actualExecutedAt, dan scanAttachmentUrl (lampiran scan form bertanda tangan basah) wajib diisi',
        400
      );
    }

    const woType = normalizeWoType(rawType);
    if (!woType) {
      return sendError(res, 'Jenis WO tidak valid', 400);
    }

    const wodReg = await prisma.emergencyWoRegister.findUnique({
      where: { wodNumber: String(wodNumber).trim().toUpperCase() },
    });
    if (!wodReg) {
      return sendError(res, `Nomor WOD ${wodNumber} tidak terdaftar pada register`, 404);
    }
    if (wodReg.status !== 'UNUSED') {
      return sendError(res, `Nomor WOD ${wodNumber} sudah berstatus ${wodReg.status} dan tidak dapat dipakai ulang`, 409);
    }

    const locationId = bodyLocId || req.user.locationId;
    const location = await prisma.location.findUnique({ where: { id: locationId } });
    if (!location) return sendError(res, 'Lokasi gudang tidak ditemukan', 404);
    const warehouseCode = bodyWhCode || wodReg.warehouseCode || location.warehouseCode || '10';

    let headerProductCode = null;
    let builtLines = [];
    let totalPieces = items.length;
    let totalWeightGrams = items.reduce((sum, i) => sum + Number(i.nominalWeight || i.weight || 0), 0);

    if (Array.isArray(lines) && lines.length > 0) {
      const lineResult = await validateAndBuildWorkOrderLines({ lines, warehouseCode });
      if (lineResult.error) return sendError(res, lineResult.error, 400);
      builtLines = lineResult.builtLines;
      headerProductCode = lineResult.headerProductCode;
      totalPieces = lineResult.totalPieces;
      totalWeightGrams = lineResult.totalWeightGrams;
    } else if (rawProduct) {
      headerProductCode = String(rawProduct).trim().toUpperCase();
    }

    const segError = await validateItemsAndSegregation({
      woType,
      productCode: headerProductCode,
      ownershipType,
      items,
      sourceZoneCode,
      destZoneCode,
    });
    if (segError) return sendError(res, segError, 400);

    const execTime = new Date(actualExecutedAt);
    const now = new Date();
    const param = await prisma.systemParameter.findUnique({
      where: { key: 'WOD_BACK_ENTRY_MAX_HOURS' },
    });
    const maxHours = param ? Number(param.value) : 24;
    const hoursDiff = (now.getTime() - execTime.getTime()) / (1000 * 60 * 60);
    const isLateBackEntry = hoursDiff > maxHours;

    if (isLateBackEntry && (!lateReason || !String(lateReason).trim())) {
      return sendError(
        res,
        `Back-entry melewati batas ${maxHours} jam (${hoursDiff.toFixed(1)} jam). Wajib mengisi lateReason untuk pelaporan Risk Officer.`,
        400
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const woNumber = await generateWoNumber(tx, woType, warehouseCode);

      const wo = await tx.workOrder.create({
        data: {
          woNumber,
          woType,
          status: 'COMPLETED',
          warehouseCode,
          locationId: location.id,
          productCode: headerProductCode,
          ownershipType,
          referenceDoc: referenceDoc || wodReg.wodNumber,
          sourceZoneCode: sourceZoneCode || null,
          destZoneCode: destZoneCode || null,
          actualStart: execTime,
          actualEnd: execTime,
          totalPieces,
          totalWeightGrams,
          makerId: req.user.id,
          approverId: approverId || null,
          executor1Id: executor1Id || null,
          executor2Id: executor2Id || null,
          isLocked: true,
          isEmergency: true,
          wodNumber: wodReg.wodNumber,
          notes: notes || (isLateBackEntry ? `Terlambat back-entry: ${lateReason}` : null),
          lines: builtLines.length > 0 ? { create: builtLines } : undefined,
          items: {
            create: items
              .filter((i) => i.itemId || i.id)
              .map((i) => ({
                itemId: i.itemId || i.id,
                skuCode: i.skuCode || '',
                nominalWeight: Number(i.nominalWeight || i.weight || 0),
                sourceDrawerCode: i.sourceDrawerCode || null,
                destDrawerCode: i.destDrawerCode || null,
              })),
          },
          signatures: {
            create: {
              userId: req.user.id,
              userName: req.user.fullName,
              userRole: req.user.role,
              signRole: 'MAKER',
              signMode: 'WET_SIGN',
              signatureHash: crypto.createHash('sha256').update(`${woNumber}|WOD|${wodReg.wodNumber}`).digest('hex'),
            },
          },
        },
        include: { items: true, signatures: true },
      });

      const updatedWod = await tx.emergencyWoRegister.update({
        where: { id: wodReg.id },
        data: {
          status: 'USED',
          workOrderId: wo.id,
          actualExecutedAt: execTime,
          backEntryAt: now,
          isLateBackEntry,
          scanAttachmentUrl,
          notes: lateReason || notes || null,
        },
      });

      await logAudit(tx, {
        action: isLateBackEntry ? 'WOD_LATE_BACK_ENTRY_EXCEPTION' : 'WOD_BACK_ENTRY',
        actor: req.user.username,
        locationCode: warehouseCode,
        details: `Back-entry WOD ${wodReg.wodNumber} -> ${wo.woNumber} (${hoursDiff.toFixed(1)} jam setelah eksekusi${isLateBackEntry ? ', TERLAMBAT - Exception Risk' : ''})`,
        ipAddress: req.ip,
      });

      return { workOrder: wo, emergencyRegister: updatedWod };
    });

    return sendSuccess(
      res,
      result,
      isLateBackEntry
        ? `Back-entry ${wodReg.wodNumber} berhasil diposting dengan flag EXCEPTION keterlambatan (> ${maxHours} jam)`
        : `Back-entry ${wodReg.wodNumber} berhasil diposting sebagai ${result.workOrder.woNumber}`,
      201
    );
  } catch (err) {
    console.error('backEntryEmergencyWo error:', err);
    return sendError(res, 'Gagal memproses back-entry WO Darurat', 500);
  }
};

module.exports = {
  listExecutors,
  listWorkOrders,
  getWorkOrderById,
  createWorkOrder,
  submitWorkOrder,
  verifyWorkOrder,
  approveWorkOrder,
  rejectWorkOrder,
  reviseWorkOrder,
  executeWorkOrder,
  cancelWorkOrder,
  printWorkOrder,
  listEmergencyRegisters,
  registerEmergencyWoSeries,
  backEntryEmergencyWo,
};
