const bcrypt = require('bcryptjs');
const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');
const { nextSequenceNumber, logAudit, normalizeSizeCategory, syncCabinetBuiltInBoxes } = require('../utils/wmsHelpers');

const WO_SHORT_MAP = {
  WO_RCV: 'WO-RCV',
  WO_HLD: 'WO-HLD',
  WO_RSM: 'WO-RSM',
  WO_TQC: 'WO-TQC',
  WO_QRT: 'WO-QRT',
  WO_STG: 'WO-STG',
  WO_PTW: 'WO-PTW',
  WO_TOP: 'WO-TOP',
  WO_MOV: 'WO-MOV',
  WO_TRF: 'WO-TRF',
  WO_SLS: 'WO-SLS',
  WO_WDR: 'WO-WDR',
  WO_OUT: 'WO-OUT',
  WO_OPN: 'WO-OPN',
};

// =====================================================================
// MASTER DATA (LOCATIONS, USERS, SUPPLIERS, CUSTOMERS, CABINETS)
// =====================================================================

const DEFAULT_GOLD_DENOMINATIONS = [1, 2, 3, 5, 10, 20, 25, 50, 100, 500, 1000];
const DEFAULT_ZONE_TYPES = [
  { code: 'V', name: 'Vault Utama', description: 'Lemari penyimpanan utama Vault 10', color: '#047857', isActive: true },
  { code: 'Q', name: 'Quarantine & Hold', description: 'Zona karantina defect & pending cut-off', color: '#d97706', isActive: true },
  { code: 'H', name: 'Hub RFID', description: 'Lemari penyimpanan bulk RFID Hub 20', color: '#4f46e5', isActive: true },
];

const normalizeHexColor = (val, fallback = '#047857') => {
  const s = String(val || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
};
const DEFAULT_PRODUCTS = [
  { code: 'A', name: 'Merk A - Logam Mulia ANTAM', brandName: 'Merk A (ANTAM)' },
  { code: 'B', name: 'Merk B - Logam Mulia UBS', brandName: 'Merk B (UBS)' },
  { code: 'C', name: 'Merk C - Logam Mulia Galeri 24', brandName: 'Merk C (Galeri 24)' },
];

const ensureDefaultDenominations = async () => {
  const count = await prisma.goldDenomination.count();
  if (count === 0) {
    await prisma.goldDenomination.createMany({
      data: DEFAULT_GOLD_DENOMINATIONS.map((w, idx) => ({
        weightGrams: w,
        label: `${w.toLocaleString('id-ID')} gram`,
        isActive: true,
        sortOrder: idx + 1,
      })),
      skipDuplicates: true,
    });
  }
};

const ensureDefaultZoneTypes = async () => {
  const count = await prisma.zoneType.count();
  if (count === 0) {
    await prisma.zoneType.createMany({
      data: DEFAULT_ZONE_TYPES.map(({ code, name, description, isActive }) => ({ code, name, description, isActive })),
      skipDuplicates: true,
    });
    for (const z of DEFAULT_ZONE_TYPES) {
      await prisma.$executeRaw`UPDATE "zone_types" SET "color" = ${z.color} WHERE "code" = ${z.code}`;
    }
  }
};

const ensureDefaultProducts = async () => {
  const count = await prisma.product.count();
  if (count === 0) {
    await prisma.product.createMany({ data: DEFAULT_PRODUCTS, skipDuplicates: true });
  }
};

const ensureDefaultLocations = async () => {
  const defaultVault = await prisma.location.findUnique({ where: { warehouseCode: '10' } });
  if (!defaultVault) {
    await prisma.location.create({
      data: {
        code: 'OUTLET-VAULT',
        warehouseCode: '10',
        name: 'Warehouse 10 — Vault Utama',
        type: 'VAULT',
        address: 'Kantor Pusat Pegadaian',
      },
    });
  }
};

const ensureDefaultMasterCabinets = async () => {
  const countRows = await prisma.$queryRaw`SELECT COUNT(*)::int AS cnt FROM "master_cabinets"`;
  if ((countRows[0]?.cnt || 0) === 0) {
    const defaultConfigs = [1, 2, 3, 4].map((lvl) => ({ level: lvl, widthType: 'SINGLE', capacity: 8 }));
    for (let i = 1; i <= 10; i++) {
      const code = `LEMARI-${String(i).padStart(2, '0')}`;
      const name = `Lemari Fisik ${String(i).padStart(2, '0')}`;
      await prisma.$executeRaw`
        INSERT INTO "master_cabinets" ("id", "code", "name", "levels", "binCols", "binRows", "maxBoxPerLevel", "levelConfigs", "description", "createdAt", "updatedAt")
        VALUES (
          gen_random_uuid()::text,
          ${code},
          ${name},
          4,
          ARRAY['A','B','C','D']::text[],
          ARRAY[1,2]::int[],
          8,
          ${JSON.stringify(defaultConfigs)}::jsonb,
          '4 Level, Axis X (A-D) x Axis Y (1-2), kapasitas 8 box per level',
          NOW(),
          NOW()
        )
        ON CONFLICT ("code") DO NOTHING
      `;
    }
  }
};

let defaultsInitialized = false;

const ensureAllMasterDefaults = async () => {
  if (defaultsInitialized) return;
  await ensureDefaultDenominations();
  await ensureDefaultZoneTypes();
  await ensureDefaultProducts();
  await ensureDefaultLocations();
  await ensureDefaultMasterCabinets();
  defaultsInitialized = true;
};

const isTransientDbError = (err) =>
  ['P1001', 'P1002', 'P1017'].includes(err?.code) ||
  String(err?.message || '').includes("Can't reach database server");

const withDbRetry = async (fn, retries = 2) => {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isTransientDbError(err) || i === retries) throw err;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw lastErr;
};

const CUSTODIAN_ZONES = ['V', 'H'];

const listMasterBundle = async (req, res) => {
  try {
    const scope = String(req.query.scope || '').toLowerCase();
    const isCustodianScope = scope === 'custodian';

    const data = await withDbRetry(async () => {
      await ensureAllMasterDefaults();

      const locations = await prisma.location.findMany({
        include: { _count: { select: { cabinets: true, users: true, rfidTags: true } } },
        orderBy: { warehouseCode: 'asc' },
      });
      const suppliers = await prisma.supplier.findMany({ orderBy: { code: 'asc' } });
      const customers = await prisma.customer.findMany({ orderBy: { code: 'asc' } });
      const products = await prisma.product.findMany({
        include: { skus: { orderBy: { nominalWeight: 'asc' } } },
        orderBy: { code: 'asc' },
      });
      const denominations = await prisma.goldDenomination.findMany({ orderBy: [{ weightGrams: 'asc' }] });
      const zoneTypes = await prisma.$queryRaw`
        SELECT "code", "name", "description", "color", "isActive", "createdAt", "updatedAt"
        FROM "zone_types"
        ORDER BY "code" ASC
      `;

      const blockAllViewCustodian = isCustodianScope && (req.isAllOutlets || !req.warehouseCode);
      const allowedEmptyOutlets = Array.from(new Set([req.outletCode, 'OUTLET-VAULT'].filter(Boolean)));
      const custodianVaultCabinetFilter = {
        warehouseCode: req.warehouseCode,
        zoneType: { in: CUSTODIAN_ZONES },
      };

      const cabinets = blockAllViewCustodian
        ? []
        : await prisma.cabinet.findMany({
            where: isCustodianScope ? custodianVaultCabinetFilter : undefined,
            include: {
              location: true,
              boxes: { include: { items: true, seals: { where: { status: { in: ['ACTIVE', 'HOLD_ACTIVE'] } } } } },
              items: { where: { currentStatus: 'IN_HUB' } },
            },
            orderBy: { code: 'asc' },
          });

      const seals = blockAllViewCustodian
        ? []
        : await prisma.qrSeal.findMany({
            where: isCustodianScope
              ? {
                  OR: [
                    { status: 'UNUSED' },
                    {
                      status: 'ACTIVE',
                      box: {
                        status: 'IN_VAULT',
                        cabinet: custodianVaultCabinetFilter,
                      },
                    },
                  ],
                }
              : undefined,
            include: {
              box: {
                include: {
                  cabinet: { include: { location: true } },
                },
              },
            },
            orderBy: { sealCode: 'asc' },
          });

      const boxes = blockAllViewCustodian
        ? []
        : await prisma.vaultBox.findMany({
            where: isCustodianScope
              ? {
                  OR: [
                    {
                      status: 'IN_VAULT',
                      cabinet: custodianVaultCabinetFilter,
                    },
                    {
                      status: 'EMPTY',
                      outletCode: { in: allowedEmptyOutlets },
                    },
                  ],
                }
              : undefined,
            include: {
              cabinet: { include: { location: true } },
              seals: { where: { status: { in: ['ACTIVE', 'HOLD_ACTIVE'] } } },
              _count: { select: { items: true } },
            },
            orderBy: { boxCode: 'asc' },
          });
      const rfidTags = await prisma.rfidTagPool.findMany({
        include: { assignedItem: true, location: true },
        orderBy: { epc: 'asc' },
      });
      const scanners = await prisma.scannerDevice.findMany({
        include: { location: true },
        orderBy: { scannerCode: 'asc' },
      });
      const roles = await prisma.roleMaster.findMany({
        orderBy: { code: 'asc' },
      });
      const masterCabinets = await prisma.$queryRaw`
        SELECT mc.*,
               (SELECT c."code" FROM "cabinets" c WHERE c."masterCabinetId" = mc."id" LIMIT 1) AS "placedCabinetCode",
               (SELECT c."id" FROM "cabinets" c WHERE c."masterCabinetId" = mc."id" LIMIT 1) AS "placedCabinetId"
        FROM "master_cabinets" mc
        ORDER BY mc."code" ASC
      `;

      const boxExtraRows = await prisma.$queryRaw`SELECT "id", "sizeCategory", "homeCabinetId", "level", "binCode" FROM "vault_boxes"`;
      const boxExtraMap = new Map(boxExtraRows.map((b) => [b.id, b]));
      const cabExtraRows = await prisma.$queryRaw`SELECT "id", "sizeCategory", "masterCabinetId" FROM "cabinets"`;
      const cabExtraMap = new Map(cabExtraRows.map((c) => [c.id, c]));
      const masterCabMap = new Map(masterCabinets.map((mc) => [mc.id, mc]));

      const enrichedCabinets = cabinets.map((c) => {
        const extra = cabExtraMap.get(c.id);
        const mId = extra?.masterCabinetId || c.masterCabinetId;
        return {
          ...c,
          sizeCategory: extra?.sizeCategory || c.sizeCategory || 'SEDANG',
          masterCabinet: mId ? masterCabMap.get(mId) || null : null,
        };
      });

      const enrichedBoxes = boxes.map((b) => {
        const extra = boxExtraMap.get(b.id);
        const homeCabId = extra?.homeCabinetId || null;
        const homeCab = homeCabId ? enrichedCabinets.find((c) => c.id === homeCabId) : null;
        return {
          ...b,
          sizeCategory: extra?.sizeCategory || 'SEDANG',
          homeCabinetId: homeCabId,
          homeCabinetCode: homeCab?.code || null,
          level: extra?.level ?? b.level ?? null,
          binCode: extra?.binCode ?? b.binCode ?? null,
        };
      });

      return { locations, suppliers, customers, products, cabinets: enrichedCabinets, masterCabinets, boxes: enrichedBoxes, seals, rfidTags, denominations, zoneTypes, scanners, roles };
    });

    return sendSuccess(res, data, 'Master data WMS v4.0 berhasil diambil');
  } catch (err) {
    console.error('listMasterBundle error:', err);
    return sendError(res, 'Gagal mengambil master data', 500);
  }
};

const listUsers = async (req, res) => {
  const users = await prisma.user.findMany({
    select: { id: true, userCode: true, username: true, fullName: true, role: true, isActive: true, locationId: true, location: true },
    orderBy: { username: 'asc' },
  });
  return sendSuccess(res, users, 'Daftar user berhasil diambil');
};

const createUser = async (req, res) => {
  try {
    const { userCode, username, password = 'Password123!', fullName, role, locationId } = req.body;
    if (!username || !fullName || !role || !locationId) {
      return sendError(res, 'username, fullName, role, dan locationId wajib diisi', 400);
    }
    const dup = await prisma.user.findUnique({ where: { username } });
    if (dup) return sendError(res, `Username ${username} sudah ada`, 409);
    const passwordHash = await bcrypt.hash(password, 10);
    const created = await prisma.user.create({
      data: { userCode: userCode || null, username, passwordHash, fullName, role, locationId, isActive: true },
      include: { location: true },
    });
    return sendSuccess(res, created, `User ${username} berhasil dibuat`, 201);
  } catch (err) {
    return sendError(res, 'Gagal membuat user', 500);
  }
};

const createCustomer = async (req, res) => {
  try {
    const { code, name, idNumber, phone } = req.body;
    if (!code || !name) return sendError(res, 'code dan name customer wajib diisi', 400);
    const created = await prisma.customer.create({
      data: { code: code.toUpperCase(), name, idNumber: idNumber || null, phone: phone || null },
    });
    return sendSuccess(res, created, `Customer ${created.name} berhasil ditambahkan`, 201);
  } catch (err) {
    return sendError(res, 'Gagal menambah customer', 400);
  }
};

const createCabinet10Digit = async (req, res) => {
  try {
    const {
      masterCabinetId,
      warehouseCode = '10',
      zoneType = 'V',
      subZone = '1',
      productCode = '0',
      cabinetNumber = '01',
      levels = 4,
      binCols,
      binRows,
      name,
      allowedRules = [],
    } = req.body;

    const loc = await prisma.location.findUnique({ where: { warehouseCode: String(warehouseCode) } });
    if (!loc) return sendError(res, `Gudang ${warehouseCode} tidak ditemukan`, 404);

    let mc = null;
    if (masterCabinetId) {
      const mcRows = await prisma.$queryRaw`SELECT * FROM "master_cabinets" WHERE "id" = ${masterCabinetId} LIMIT 1`;
      mc = mcRows[0];
      if (!mc) return sendError(res, 'Master Lemari tidak ditemukan', 404);
      const alreadyPlaced = await prisma.$queryRaw`SELECT "code" FROM "cabinets" WHERE "masterCabinetId" = ${masterCabinetId} LIMIT 1`;
      if (alreadyPlaced[0]) {
        return sendError(res, `Master Lemari ${mc.code} sudah ditempatkan di ${alreadyPlaced[0].code}`, 409);
      }
    }

    const cabNum = String(cabinetNumber).padStart(2, '0');
    const cleanProd = String(productCode || '0').trim().toUpperCase();
    const code = `${warehouseCode}${zoneType.toUpperCase()}${subZone}${cleanProd}${cabNum}`;
    const locationCode10 = `${code}1A1`;
    const qrCode = `QR-${code}`;

    const dup = await prisma.cabinet.findUnique({ where: { code } });
    if (dup) return sendError(res, `Lemari ${code} sudah terdaftar`, 409);

    const created = await prisma.$transaction(async (tx) => {
      const cab = await tx.cabinet.create({
        data: {
          code,
          locationCode10,
          warehouseCode: String(warehouseCode),
          zoneType: zoneType.toUpperCase(),
          subZone: String(subZone),
          productCode: cleanProd,
          cabinetNumber: cabNum,
          levels: mc ? Number(mc.levels) : Number(levels) || 4,
          binCols: mc?.binCols || (Array.isArray(binCols) ? binCols : ['A', 'B', 'C', 'D']),
          binRows: mc?.binRows || (Array.isArray(binRows) ? binRows.map(Number) : [1, 2]),
          name: name?.trim() || mc?.name || `Lemari ${code}`,
          qrCode,
          locationId: loc.id,
          allowedRules: Array.isArray(allowedRules) && allowedRules.length > 0 ? allowedRules : (Array.isArray(mc?.allowedRules) ? mc.allowedRules : []),
        },
        include: { location: true },
      });
      const cabSizeCat = mc ? normalizeSizeCategory(mc.sizeCategory, 'SEDANG') : normalizeSizeCategory(req.body.sizeCategory, 'SEDANG');
      if (mc) {
        await tx.$executeRaw`UPDATE "cabinets" SET "masterCabinetId" = ${mc.id}, "sizeCategory" = ${cabSizeCat} WHERE "id" = ${cab.id}`;
      } else {
        await tx.$executeRaw`UPDATE "cabinets" SET "sizeCategory" = ${cabSizeCat} WHERE "id" = ${cab.id}`;
      }
      const createdBoxesCount = await syncCabinetBuiltInBoxes(tx, { ...cab, sizeCategory: cabSizeCat }, mc);
      await logAudit(tx, req, 'CABINET_10DIGIT_CREATED', `Lemari 10-Digit ${cab.locationCode10} (${cab.qrCode}, ${cabSizeCat}) dibuat + ${createdBoxesCount} box bawaan`);
      return { ...cab, sizeCategory: cabSizeCat };
    });

    return sendSuccess(res, created, `Lemari ${created.code} berhasil ditempatkan`, 201);
  } catch (err) {
    console.error('createCabinet10Digit error:', err);
    return sendError(res, 'Gagal menempatkan lemari 10-digit', 500);
  }
};

const deleteCabinet = async (req, res) => {
  try {
    const { id } = req.params;
    const cab = await prisma.cabinet.findUnique({ where: { id } });
    if (!cab) return sendError(res, 'Penempatan lemari tidak ditemukan', 404);

    const [activeBoxes, activeItems] = await Promise.all([
      prisma.vaultBox.count({ where: { cabinetId: id, status: { not: 'EMPTY' } } }),
      prisma.item.count({ where: { cabinetId: id } }),
    ]);
    if (activeBoxes > 0 || activeItems > 0) {
      return sendError(
        res,
        `Lemari ${cab.code} tidak dapat dilepas/dihapus karena masih berisi ${activeBoxes} box aktif dan ${activeItems} keping emas`,
        409
      );
    }

    await prisma.$transaction(async (tx) => {
      // Hapus box bawaan kosong yang tertaut ke lemari ini (tanpa segel aktif)
      await tx.$executeRaw`
        DELETE FROM "vault_boxes"
        WHERE ("homeCabinetId" = ${id} OR "cabinetId" = ${id})
          AND "status" = 'EMPTY'
          AND "activeSealId" IS NULL
      `;
      await tx.cabinet.delete({ where: { id } });
      await logAudit(
        tx,
        req,
        'CABINET_UNPLACED',
        `Penempatan lemari ${cab.code} dihapus/dilepas dari WH ${cab.warehouseCode} Zona ${cab.zoneType}`
      );
    });

    return sendSuccess(
      res,
      { id: cab.id, code: cab.code },
      `Penempatan lemari ${cab.code} berhasil dihapus. Unit Master Lemari kini tersedia untuk ditempatkan ulang.`
    );
  } catch (err) {
    console.error('deleteCabinet error:', err);
    return sendError(res, 'Gagal menghapus penempatan lemari', 500);
  }
};

const updateCabinetFilter = async (req, res) => {
  try {
    const { id } = req.params;
    const { allowedRules, name } = req.body;
    if (!Array.isArray(allowedRules)) return sendError(res, 'allowedRules wajib berupa array', 400);

    const updated = await prisma.$transaction(async (tx) => {
      const cab = await tx.cabinet.update({
        where: { id },
        data: { allowedRules, ...(name ? { name } : {}) },
        include: { location: true },
      });
      await logAudit(tx, req, 'CABINET_FILTER_UPDATED', `Filter dinamis ${cab.code} (${cab.qrCode}) diperbarui: ${JSON.stringify(allowedRules)}`);
      return cab;
    });

    return sendSuccess(res, updated, `Filter lemari ${updated.code} diperbarui real-time`);
  } catch (err) {
    return sendError(res, 'Gagal memperbarui filter lemari', 500);
  }
};

// =====================================================================
// PENGADAAN EMAS PRODUSEN (PR-GLD / PO-GLD) -> AUTO-SPAWN WO-RCV-10
// =====================================================================

const listProcurementOrders = async (req, res) => {
  const [orders, etaRows] = await Promise.all([
    prisma.procurementOrder.findMany({
      include: { supplier: true },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.$queryRaw`SELECT "id", "estimatedArrivalAt" FROM "procurement_orders"`,
  ]);
  const etaMap = new Map(etaRows.map((r) => [r.id, r.estimatedArrivalAt]));
  const enriched = orders.map((o) => ({
    ...o,
    estimatedArrivalAt: etaMap.get(o.id) ?? o.estimatedArrivalAt ?? null,
  }));
  return sendSuccess(res, enriched, 'Daftar PO Emas berhasil diambil');
};

const createProcurementOrder = async (req, res) => {
  try {
    const { supplierId, brandCode, weightGrams, qtyOrdered, notes, estimatedArrivalAt } = req.body;
    if (!supplierId || !brandCode || !weightGrams || !qtyOrdered) {
      return sendError(res, 'supplierId, brandCode, weightGrams, dan qtyOrdered wajib diisi', 400);
    }

    const etaDate = estimatedArrivalAt ? new Date(`${String(estimatedArrivalAt).slice(0, 10)}T00:00:00.000Z`) : null;
    if (etaDate && Number.isNaN(etaDate.getTime())) {
      return sendError(res, 'Format tanggal estimasi tiba tidak valid', 400);
    }

    const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier) return sendError(res, 'Produsen tidak ditemukan', 404);
    const cleanBrand = brandCode.toUpperCase();
    if (Array.isArray(supplier.productCodes) && supplier.productCodes.length > 0 && !supplier.productCodes.includes(cleanBrand)) {
      return sendError(
        res,
        `Produsen ${supplier.name} hanya melayani merek: ${supplier.productCodes.join(', ')}`,
        400
      );
    }

    const created = await prisma.$transaction(async (tx) => {
      const prNumber = await nextSequenceNumber(tx, 'PR-GLD', '10');
      const docNumber = await nextSequenceNumber(tx, 'PO-GLD', '10');
      const po = await tx.procurementOrder.create({
        data: {
          docNumber,
          prNumber,
          supplierId,
          whCode: '10',
          brandCode: brandCode.toUpperCase(),
          weightGrams: Number(weightGrams),
          qtyOrdered: Number(qtyOrdered),
          status: 'SUBMITTED',
          createdBy: req.user.username,
          notes: notes || null,
        },
        include: { supplier: true },
      });
      if (etaDate) {
        await tx.$executeRaw`UPDATE "procurement_orders" SET "estimatedArrivalAt" = ${etaDate} WHERE "id" = ${po.id}`;
      }
      await logAudit(
        tx,
        req,
        'PO_GLD_CREATED',
        `Order Pengadaan ${po.docNumber} (${po.qtyOrdered} x Merk ${po.brandCode} ${po.weightGrams}g${etaDate ? `, Estimasi Tiba ${etaDate.toISOString().slice(0, 10)}` : ''}) diajukan`
      );
      return { ...po, estimatedArrivalAt: etaDate };
    });

    return sendSuccess(res, created, `PO ${created.docNumber} berhasil diajukan ke Admin untuk Approval`, 201);
  } catch (err) {
    console.error('createProcurementOrder error:', err);
    return sendError(res, 'Gagal membuat PO Pengadaan', 500);
  }
};

const approveProcurementOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const po = await prisma.procurementOrder.findUnique({ where: { id }, include: { supplier: true } });
    if (!po) return sendError(res, 'PO tidak ditemukan', 404);
    if (po.status !== 'SUBMITTED') return sendError(res, `PO berstatus ${po.status}, tidak dapat disetujui`, 400);

    const etaRows = await prisma.$queryRaw`SELECT "estimatedArrivalAt" FROM "procurement_orders" WHERE "id" = ${id} LIMIT 1`;
    const poEta = etaRows[0]?.estimatedArrivalAt || null;

    const result = await prisma.$transaction(async (tx) => {
      const updatedPo = await tx.procurementOrder.update({
        where: { id },
        data: { status: 'APPROVED', approvedBy: req.user.username, approvedAt: new Date() },
      });

      const woNumber = await nextSequenceNumber(tx, 'WO-RCV', po.whCode);
      const wo = await tx.workOrder.create({
        data: {
          woNumber,
          woType: 'WO_RCV',
          status: 'RELEASED',
          whCode: po.whCode,
          ownershipType: 'COMPANY',
          rootDocRef: po.docNumber,
          brandCode: po.brandCode,
          weightGrams: po.weightGrams,
          qtyTarget: po.qtyOrdered,
          payload: poEta ? { estimatedArrivalAt: poEta.toISOString().slice(0, 10) } : {},
          createdBy: req.user.username,
          approvedBy: req.user.username,
          notes: `Auto-Spawn dari Approval ${po.docNumber} (${po.supplier.name})`,
        },
      });

      await logAudit(tx, req, 'PO_GLD_APPROVED', `PO ${po.docNumber} disetujui -> Auto-Spawn ${wo.woNumber}`, wo.woNumber);
      const woPlanDate = poEta || new Date();
      await tx.$executeRaw`UPDATE "work_orders" SET "plannedAt" = ${woPlanDate} WHERE "id" = ${wo.id}`;
      return { po: { ...updatedPo, estimatedArrivalAt: poEta }, spawnedWo: { ...wo, plannedAt: woPlanDate } };
    });

    return sendSuccess(res, result, `PO ${po.docNumber} disetujui & menerbitkan ${result.spawnedWo.woNumber}`);
  } catch (err) {
    console.error('approveProcurementOrder error:', err);
    return sendError(res, 'Gagal menyetujui PO', 500);
  }
};

// =====================================================================
// CUSTOMER SIMPAN (DEP-CST) & AMBIL (WDR-CST) -> AUTO-SPAWN WO
// =====================================================================

const listCustomerOrders = async (req, res) => {
  const orders = await prisma.customerOrder.findMany({
    include: { customer: true },
    orderBy: { createdAt: 'desc' },
  });
  return sendSuccess(res, orders, 'Daftar Order Customer berhasil diambil');
};

const createCustomerOrder = async (req, res) => {
  try {
    const { orderType, customerId, whCode = '10', brandCode, weightGrams, qty, serialNotes } = req.body;
    if (!['DEPOSIT', 'WITHDRAWAL'].includes(orderType) || !customerId || !brandCode || !weightGrams || !qty) {
      return sendError(res, 'orderType (DEPOSIT/WITHDRAWAL), customerId, brandCode, weightGrams, dan qty wajib diisi', 400);
    }

    const customer = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) return sendError(res, 'Customer tidak ditemukan', 404);

    const result = await prisma.$transaction(async (tx) => {
      const prefix = orderType === 'DEPOSIT' ? 'DEP-CST' : 'WDR-CST';
      const docNumber = await nextSequenceNumber(tx, prefix, whCode);
      const order = await tx.customerOrder.create({
        data: {
          docNumber,
          orderType,
          customerId,
          whCode,
          brandCode: brandCode.toUpperCase(),
          weightGrams: Number(weightGrams),
          qty: Number(qty),
          serialNotes: serialNotes || null,
          status: 'RELEASED',
          createdBy: req.user.username,
        },
        include: { customer: true },
      });

      const woType = orderType === 'DEPOSIT' ? 'WO_RCV' : 'WO_WDR';
      const woPrefix = orderType === 'DEPOSIT' ? 'WO-RCV' : 'WO-WDR';
      const woNumber = await nextSequenceNumber(tx, woPrefix, whCode);
      const wo = await tx.workOrder.create({
        data: {
          woNumber,
          woType,
          status: 'RELEASED',
          whCode,
          ownershipType: 'CUSTOMER',
          customerId,
          rootDocRef: docNumber,
          brandCode: brandCode.toUpperCase(),
          weightGrams: Number(weightGrams),
          qtyTarget: Number(qty),
          createdBy: req.user.username,
          approvedBy: req.user.username,
          notes: `${orderType === 'DEPOSIT' ? 'Simpan' : 'Ambil'} Emas Customer: ${customer.name}`,
        },
      });

      await logAudit(tx, req, `${prefix}_CREATED`, `${docNumber} untuk ${customer.name} -> Auto-Spawn ${woNumber}`, woNumber);
      return { order, spawnedWo: wo };
    });

    return sendSuccess(res, result, `${result.order.docNumber} & ${result.spawnedWo.woNumber} berhasil diterbitkan`, 201);
  } catch (err) {
    console.error('createCustomerOrder error:', err);
    return sendError(res, 'Gagal membuat Order Customer', 500);
  }
};

// =====================================================================
// PENJUALAN LANGSUNG VAULT (SO-VLT-10) — KHUSUS COMPANY
// =====================================================================

const listVaultSaleOrders = async (req, res) => {
  const orders = await prisma.vaultSaleOrder.findMany({
    include: { customer: true },
    orderBy: { createdAt: 'desc' },
  });
  return sendSuccess(res, orders, 'Daftar Penjualan Langsung Vault berhasil diambil');
};

const getAvailableCompanyStock = async (req, res) => {
  const outletFilter = req.isAllOutlets ? 'OUTLET-VAULT' : (req.outletCode || 'OUTLET-VAULT');
  const items = await prisma.item.findMany({
    where: {
      ownershipType: 'COMPANY',
      currentStatus: 'IN_VAULT',
      outletCode: outletFilter,
    },
    include: { box: { include: { seals: { where: { status: 'ACTIVE' } } } }, cabinet: true },
    orderBy: { id: 'asc' },
  });
  return sendSuccess(res, items, `Stok COMPANY tersedia di ${outletFilter}`);
};

const createVaultSaleOrder = async (req, res) => {
  try {
    const { customerId, serialNumbers } = req.body;
    if (!customerId || !Array.isArray(serialNumbers) || serialNumbers.length === 0) {
      return sendError(res, 'customerId dan minimal 1 serialNumbers wajib dipilih', 400);
    }

    const sns = [...new Set(serialNumbers.map((s) => String(s).trim().toUpperCase()))];
    const items = await prisma.item.findMany({ where: { id: { in: sns } } });
    if (items.length !== sns.length) {
      return sendError(res, 'Sebagian Serial Number tidak ditemukan', 404);
    }

    // Segregasi Mutlak: Blokir stok CUSTOMER dari penjualan langsung!
    const customerOwned = items.find((i) => i.ownershipType !== 'COMPANY');
    if (customerOwned) {
      return sendError(res, `Ditolak (Segregasi Kepemilikan): ${customerOwned.id} adalah milik CUSTOMER, dilarang dijual pada SO-VLT`, 403);
    }
    const notAvail = items.find((i) => i.currentStatus !== 'IN_VAULT');
    if (notAvail) {
      return sendError(res, `Item ${notAvail.id} berstatus ${notAvail.currentStatus}, harus IN_VAULT`, 400);
    }

    const result = await prisma.$transaction(async (tx) => {
      const docNumber = await nextSequenceNumber(tx, 'SO-VLT', '10');
      const so = await tx.vaultSaleOrder.create({
        data: {
          docNumber,
          customerId,
          whCode: '10',
          brandCode: items[0].productCode,
          weightGrams: items[0].weight,
          qty: items.length,
          reservedSerials: sns,
          paymentStatus: 'UNPAID',
          status: 'RESERVED',
          createdBy: req.user.username,
        },
        include: { customer: true },
      });

      await tx.item.updateMany({
        where: { id: { in: sns } },
        data: { currentStatus: 'RESERVED' },
      });

      await logAudit(tx, req, 'SO_VLT_CREATED', `Penjualan Vault ${docNumber} (${sns.length} keping COMPANY) status RESERVED`);
      return so;
    });

    return sendSuccess(res, result, `Order Penjualan ${result.docNumber} dibuat (RESERVED). Konfirmasi bayar PAID untuk menerbitkan WO-SLS-10.`, 201);
  } catch (err) {
    console.error('createVaultSaleOrder error:', err);
    return sendError(res, 'Gagal membuat Order Penjualan Vault', 500);
  }
};

const confirmVaultSalePayment = async (req, res) => {
  try {
    const { id } = req.params;
    const so = await prisma.vaultSaleOrder.findUnique({ where: { id }, include: { customer: true } });
    if (!so) return sendError(res, 'Order penjualan tidak ditemukan', 404);
    if (so.paymentStatus === 'PAID') return sendError(res, 'Order sudah berstatus PAID', 400);

    const result = await prisma.$transaction(async (tx) => {
      const updatedSo = await tx.vaultSaleOrder.update({
        where: { id },
        data: { paymentStatus: 'PAID', status: 'PAID', paidAt: new Date() },
      });

      const woNumber = await nextSequenceNumber(tx, 'WO-SLS', '10');
      const wo = await tx.workOrder.create({
        data: {
          woNumber,
          woType: 'WO_SLS',
          status: 'RELEASED',
          whCode: '10',
          ownershipType: 'COMPANY',
          customerId: so.customerId,
          rootDocRef: so.docNumber,
          brandCode: so.brandCode,
          weightGrams: so.weightGrams,
          qtyTarget: so.qty,
          payload: { serialNumbers: so.reservedSerials },
          createdBy: req.user.username,
          approvedBy: req.user.username,
          notes: `Auto-Spawn Penjualan Langsung ${so.docNumber} ke ${so.customer.name}`,
        },
      });

      await logAudit(tx, req, 'SO_VLT_PAID', `Pembayaran ${so.docNumber} PAID -> Auto-Spawn ${wo.woNumber}`, wo.woNumber);
      return { so: updatedSo, spawnedWo: wo };
    });

    return sendSuccess(res, result, `Pembayaran lunas & menerbitkan ${result.spawnedWo.woNumber}`);
  } catch (err) {
    console.error('confirmVaultSalePayment error:', err);
    return sendError(res, 'Gagal konfirmasi pembayaran', 500);
  }
};

// =====================================================================
// WORK ORDER CENTER (LIST, RILIS ROOT WO, BATAL)
// =====================================================================

const listWorkOrders = async (req, res) => {
  const { woType, status, whCode } = req.query;
  const where = {};
  if (woType) where.woType = woType;
  if (status) {
    const statuses = String(status).split(',').map((s) => s.trim()).filter(Boolean);
    if (statuses.length > 1) where.status = { in: statuses };
    else if (statuses.length === 1) where.status = statuses[0];
  }
  if (whCode) {
    where.whCode = String(whCode);
  } else if (!req.isAllOutlets && req.warehouseCode) {
    where.whCode = req.warehouseCode;
  }

  const [wos, planRows] = await Promise.all([
    prisma.workOrder.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.$queryRaw`SELECT "id", "plannedAt" FROM "work_orders"`,
  ]);
  const planMap = new Map(planRows.map((r) => [r.id, r.plannedAt]));
  const enriched = wos.map((w) => ({
    ...w,
    plannedAt: planMap.get(w.id) ?? w.plannedAt ?? w.createdAt,
  }));
  return sendSuccess(res, enriched, 'Daftar Work Order berhasil diambil');
};

const createRootWorkOrder = async (req, res) => {
  try {
    const {
      woType,
      whCode: requestedWhCode,
      ownershipType = 'COMPANY',
      customerId,
      brandCode,
      weightGrams,
      qtyTarget = 0,
      targetCabinetCode,
      rootDocRef,
      notes,
      payload,
      plannedAt,
    } = req.body;
    const whCode = requestedWhCode || req.warehouseCode || '10';

    if (!woType || !WO_SHORT_MAP[woType]) {
      return sendError(res, 'woType tidak valid', 400);
    }

    if (woType === 'WO_TRF' && ownershipType !== 'COMPANY') {
      return sendError(res, 'Ditolak (Segregasi Kepemilikan): WO-TRF hanya untuk stok COMPANY', 403);
    }

    const rawPlan = plannedAt || payload?.estimatedArrivalAt || null;
    const planDate = rawPlan ? new Date(`${String(rawPlan).slice(0, 10)}T00:00:00.000Z`) : new Date();
    if (Number.isNaN(planDate.getTime())) {
      return sendError(res, 'Format tanggal planning tidak valid', 400);
    }

    const wo = await prisma.$transaction(async (tx) => {
      const woNumber = await nextSequenceNumber(tx, WO_SHORT_MAP[woType], whCode);
      const created = await tx.workOrder.create({
        data: {
          woNumber,
          woType,
          status: 'RELEASED',
          whCode,
          ownershipType,
          customerId: customerId || null,
          rootDocRef: rootDocRef || null,
          brandCode: brandCode ? brandCode.toUpperCase() : null,
          weightGrams: weightGrams ? Number(weightGrams) : null,
          qtyTarget: Number(qtyTarget) || 0,
          targetCabinetCode: targetCabinetCode || null,
          payload: payload && typeof payload === 'object' ? payload : {},
          createdBy: req.user.username,
          approvedBy: req.user.username,
          notes: notes || `Root WO diterbitkan oleh ${req.user.username}`,
        },
      });
      await tx.$executeRaw`UPDATE "work_orders" SET "plannedAt" = ${planDate} WHERE "id" = ${created.id}`;
      await logAudit(
        tx,
        req,
        'ROOT_WO_RELEASED',
        `Root WO ${created.woNumber} (${woType}) dirilis oleh ${req.user.username} • Planning: ${planDate.toISOString().slice(0, 10)}`,
        created.woNumber
      );
      return { ...created, plannedAt: planDate };
    });

    return sendSuccess(res, wo, `Work Order ${wo.woNumber} berhasil dirilis`, 201);
  } catch (err) {
    console.error('createRootWorkOrder error:', err);
    return sendError(res, 'Gagal merilis Root WO', 500);
  }
};

const cancelWorkOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const wo = await prisma.workOrder.findUnique({ where: { id } });
    if (!wo) return sendError(res, 'WO tidak ditemukan', 404);
    if (wo.status === 'COMPLETED') return sendError(res, 'WO sudah COMPLETED, tidak bisa dibatalkan', 400);

    const updated = await prisma.$transaction(async (tx) => {
      const resWo = await tx.workOrder.update({ where: { id }, data: { status: 'CANCELLED' } });
      await logAudit(tx, req, 'WO_CANCELLED', `WO ${wo.woNumber} dibatalkan oleh ${req.user.username}`, wo.woNumber);
      return resWo;
    });
    return sendSuccess(res, updated, `WO ${updated.woNumber} dibatalkan`);
  } catch (err) {
    return sendError(res, 'Gagal membatalkan WO', 500);
  }
};

const listDenominations = async (req, res) => {
  try {
    await ensureDefaultDenominations();
    const list = await prisma.goldDenomination.findMany({ orderBy: [{ weightGrams: 'asc' }] });
    return sendSuccess(res, list, 'Daftar denominasi emas berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal mengambil daftar denominasi emas', 500);
  }
};

const createDenomination = async (req, res) => {
  try {
    const { weightGrams, label, isActive = true, sortOrder = 0 } = req.body;
    const weight = Number(weightGrams);
    if (!Number.isFinite(weight) || weight <= 0) {
      return sendError(res, 'Berat denominasi (gram) harus lebih dari 0', 400);
    }

    const dup = await prisma.goldDenomination.findUnique({ where: { weightGrams: weight } });
    if (dup) return sendError(res, `Denominasi ${weight} gram sudah ada`, 409);

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.goldDenomination.create({
        data: {
          weightGrams: weight,
          label: label?.trim() || `${weight.toLocaleString('id-ID')} gram`,
          isActive: Boolean(isActive),
          sortOrder: Number(sortOrder) || 0,
        },
      });
      await logAudit(tx, req, 'DENOMINATION_CREATED', `Denominasi emas ${weight} gram ditambahkan`);
      return row;
    });

    return sendSuccess(res, created, `Denominasi ${weight} gram berhasil ditambahkan`, 201);
  } catch (err) {
    console.error('createDenomination error:', err);
    return sendError(res, 'Gagal menambahkan denominasi emas', 500);
  }
};

const updateDenomination = async (req, res) => {
  try {
    const { id } = req.params;
    const { weightGrams, label, isActive, sortOrder } = req.body;
    const data = {};

    if (weightGrams !== undefined) {
      const weight = Number(weightGrams);
      if (!Number.isFinite(weight) || weight <= 0) {
        return sendError(res, 'Berat denominasi (gram) harus lebih dari 0', 400);
      }
      data.weightGrams = weight;
    }
    if (label !== undefined) {
      data.label = label?.trim() || (data.weightGrams ? `${data.weightGrams.toLocaleString('id-ID')} gram` : null);
    }
    if (isActive !== undefined) data.isActive = Boolean(isActive);
    if (sortOrder !== undefined) data.sortOrder = Number(sortOrder) || 0;

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.goldDenomination.update({ where: { id }, data });
      await logAudit(tx, req, 'DENOMINATION_UPDATED', `Denominasi emas ${row.weightGrams} gram diperbarui`);
      return row;
    });

    return sendSuccess(res, updated, `Denominasi ${updated.weightGrams} gram berhasil diperbarui`);
  } catch (err) {
    if (err?.code === 'P2002') {
      return sendError(res, 'Berat denominasi tersebut sudah terdaftar', 409);
    }
    return sendError(res, 'Gagal memperbarui denominasi emas', 500);
  }
};

const deleteDenomination = async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await prisma.$transaction(async (tx) => {
      const row = await tx.goldDenomination.delete({ where: { id } });
      await logAudit(tx, req, 'DENOMINATION_DELETED', `Denominasi emas ${row.weightGrams} gram dihapus`);
      return row;
    });
    return sendSuccess(res, deleted, `Denominasi ${deleted.weightGrams} gram berhasil dihapus`);
  } catch (err) {
    return sendError(res, 'Gagal menghapus denominasi emas', 500);
  }
};

const listZoneTypes = async (req, res) => {
  try {
    await ensureDefaultZoneTypes();
    const list = await prisma.$queryRaw`
      SELECT "code", "name", "description", "color", "isActive", "createdAt", "updatedAt"
      FROM "zone_types"
      ORDER BY "code" ASC
    `;
    return sendSuccess(res, list, 'Daftar tipe zona berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal mengambil daftar tipe zona', 500);
  }
};

const createZoneType = async (req, res) => {
  try {
    const { code, name, description, color, isActive = true } = req.body;
    const cleanCode = String(code || '').trim().toUpperCase();
    if (!cleanCode || !name?.trim()) {
      return sendError(res, 'Kode dan nama tipe zona wajib diisi', 400);
    }
    const dup = await prisma.zoneType.findUnique({ where: { code: cleanCode } });
    if (dup) return sendError(res, `Tipe zona ${cleanCode} sudah terdaftar`, 409);

    const safeColor = normalizeHexColor(color, '#047857');
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.zoneType.create({
        data: {
          code: cleanCode,
          name: name.trim(),
          description: description?.trim() || null,
          isActive: Boolean(isActive),
        },
      });
      await tx.$executeRaw`UPDATE "zone_types" SET "color" = ${safeColor} WHERE "code" = ${cleanCode}`;
      await logAudit(tx, req, 'ZONE_TYPE_CREATED', `Tipe zona ${row.code} (${row.name}) ditambahkan`);
      return { ...row, color: safeColor };
    });
    return sendSuccess(res, created, `Tipe zona ${created.code} berhasil ditambahkan`, 201);
  } catch (err) {
    console.error('createZoneType error:', err);
    return sendError(res, 'Gagal menambahkan tipe zona', 500);
  }
};

const updateZoneType = async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const { name, description, color, isActive } = req.body;
    const data = {};
    if (name !== undefined) {
      if (!name.trim()) return sendError(res, 'Nama tipe zona tidak boleh kosong', 400);
      data.name = name.trim();
    }
    if (description !== undefined) data.description = description?.trim() || null;
    if (isActive !== undefined) data.isActive = Boolean(isActive);
    const hasColor = color !== undefined;
    const safeColor = hasColor ? normalizeHexColor(color, '#047857') : null;

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.zoneType.update({ where: { code }, data });
      if (hasColor) {
        await tx.$executeRaw`UPDATE "zone_types" SET "color" = ${safeColor} WHERE "code" = ${code}`;
      }
      const rows = await tx.$queryRaw`SELECT "color" FROM "zone_types" WHERE "code" = ${code} LIMIT 1`;
      await logAudit(tx, req, 'ZONE_TYPE_UPDATED', `Tipe zona ${row.code} diperbarui`);
      return { ...row, color: rows[0]?.color || '#047857' };
    });
    return sendSuccess(res, updated, `Tipe zona ${updated.code} berhasil diperbarui`);
  } catch (err) {
    return sendError(res, 'Gagal memperbarui tipe zona', 500);
  }
};

const deleteZoneType = async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const usedCount = await prisma.cabinet.count({ where: { zoneType: code } });
    if (usedCount > 0) {
      return sendError(res, `Tipe zona ${code} tidak dapat dihapus karena masih digunakan oleh ${usedCount} lemari`, 409);
    }
    const deleted = await prisma.$transaction(async (tx) => {
      const row = await tx.zoneType.delete({ where: { code } });
      await logAudit(tx, req, 'ZONE_TYPE_DELETED', `Tipe zona ${row.code} dihapus`);
      return row;
    });
    return sendSuccess(res, deleted, `Tipe zona ${deleted.code} berhasil dihapus`);
  } catch (err) {
    return sendError(res, 'Gagal menghapus tipe zona', 500);
  }
};

const listProducts = async (req, res) => {
  try {
    await ensureDefaultProducts();
    const list = await prisma.product.findMany({
      include: { skus: { orderBy: { nominalWeight: 'asc' } } },
      orderBy: { code: 'asc' },
    });
    return sendSuccess(res, list, 'Daftar produk berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal mengambil daftar produk', 500);
  }
};

const createProduct = async (req, res) => {
  try {
    const { code, name, brandName } = req.body;
    const cleanCode = String(code || '').trim().toUpperCase();
    if (!cleanCode || !name?.trim() || !brandName?.trim()) {
      return sendError(res, 'Kode, nama produk, dan nama merek wajib diisi', 400);
    }
    const dup = await prisma.product.findUnique({ where: { code: cleanCode } });
    if (dup) return sendError(res, `Produk ${cleanCode} sudah terdaftar`, 409);

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.product.create({
        data: { code: cleanCode, name: name.trim(), brandName: brandName.trim() },
      });
      await logAudit(tx, req, 'PRODUCT_CREATED', `Produk ${row.code} (${row.brandName}) ditambahkan`);
      return row;
    });
    return sendSuccess(res, created, `Produk ${created.code} berhasil ditambahkan`, 201);
  } catch (err) {
    console.error('createProduct error:', err);
    return sendError(res, 'Gagal menambahkan produk', 500);
  }
};

const updateProduct = async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const { name, brandName } = req.body;
    const data = {};
    if (name !== undefined) {
      if (!name.trim()) return sendError(res, 'Nama produk tidak boleh kosong', 400);
      data.name = name.trim();
    }
    if (brandName !== undefined) {
      if (!brandName.trim()) return sendError(res, 'Nama merek tidak boleh kosong', 400);
      data.brandName = brandName.trim();
    }

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.product.update({ where: { code }, data });
      await logAudit(tx, req, 'PRODUCT_UPDATED', `Produk ${row.code} (${row.brandName}) diperbarui`);
      return row;
    });
    return sendSuccess(res, updated, `Produk ${updated.code} berhasil diperbarui`);
  } catch (err) {
    return sendError(res, 'Gagal memperbarui produk', 500);
  }
};

const deleteProduct = async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const cabCount = await prisma.cabinet.count({ where: { productCode: code } });
    if (cabCount > 0) {
      return sendError(res, `Produk ${code} tidak dapat dihapus karena masih digunakan oleh ${cabCount} lemari`, 409);
    }
    const deleted = await prisma.$transaction(async (tx) => {
      const row = await tx.product.delete({ where: { code } });
      await logAudit(tx, req, 'PRODUCT_DELETED', `Produk ${row.code} dihapus`);
      return row;
    });
    return sendSuccess(res, deleted, `Produk ${deleted.code} berhasil dihapus`);
  } catch (err) {
    if (err?.code === 'P2003') {
      return sendError(res, 'Produk tidak dapat dihapus karena masih digunakan oleh data keping emas atau SKU', 409);
    }
    return sendError(res, 'Gagal menghapus produk', 500);
  }
};

const listLocations = async (req, res) => {
  try {
    await ensureDefaultLocations();
    const list = await prisma.location.findMany({
      include: { _count: { select: { cabinets: true, users: true, rfidTags: true } } },
      orderBy: { warehouseCode: 'asc' },
    });
    return sendSuccess(res, list, 'Daftar gudang berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal mengambil daftar gudang', 500);
  }
};

const createLocation = async (req, res) => {
  try {
    const { code, warehouseCode, name, type = 'HUB', address } = req.body;
    const cleanCode = String(code || '').trim().toUpperCase();
    const cleanWh = String(warehouseCode || '').trim();
    if (!cleanCode || !cleanWh || !name?.trim()) {
      return sendError(res, 'Kode lokasi, kode WH, dan nama lokasi wajib diisi', 400);
    }
    if (!['VAULT', 'HUB', 'VIRTUAL_TRANSIT'].includes(type)) {
      return sendError(res, 'Tipe lokasi harus VAULT, HUB, atau VIRTUAL_TRANSIT', 400);
    }

    const dup = await prisma.location.findFirst({
      where: { OR: [{ code: cleanCode }, { warehouseCode: cleanWh }] },
    });
    if (dup) {
      return sendError(res, `Kode lokasi ${cleanCode} atau WH ${cleanWh} sudah terdaftar`, 409);
    }

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.location.create({
        data: {
          code: cleanCode,
          warehouseCode: cleanWh,
          name: name.trim(),
          type,
          address: address?.trim() || null,
        },
        include: { _count: { select: { cabinets: true, users: true, rfidTags: true } } },
      });
      await logAudit(tx, req, 'LOCATION_CREATED', `Gudang WH ${row.warehouseCode} (${row.name}) ditambahkan`);
      return row;
    });

    return sendSuccess(res, created, `Gudang WH ${created.warehouseCode} berhasil ditambahkan`, 201);
  } catch (err) {
    console.error('createLocation error:', err);
    return sendError(res, 'Gagal menambahkan gudang', 500);
  }
};

const updateLocation = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await prisma.location.findUnique({ where: { id } });
    if (!existing) return sendError(res, 'Gudang tidak ditemukan', 404);

    const { code, warehouseCode, name, type, address } = req.body;
    const isDefaultVault = existing.warehouseCode === '10';
    const data = {};

    if (name !== undefined) {
      if (!name.trim()) return sendError(res, 'Nama lokasi tidak boleh kosong', 400);
      data.name = name.trim();
    }
    if (address !== undefined) {
      data.address = address?.trim() || null;
    }

    if (!isDefaultVault) {
      if (code !== undefined) data.code = String(code).trim().toUpperCase();
      if (warehouseCode !== undefined) data.warehouseCode = String(warehouseCode).trim();
      if (type !== undefined) {
        if (!['VAULT', 'HUB', 'VIRTUAL_TRANSIT'].includes(type)) {
          return sendError(res, 'Tipe lokasi tidak valid', 400);
        }
        data.type = type;
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.location.update({
        where: { id },
        data,
        include: { _count: { select: { cabinets: true, users: true, rfidTags: true } } },
      });
      await logAudit(tx, req, 'LOCATION_UPDATED', `Gudang WH ${row.warehouseCode} (${row.name}) diperbarui`);
      return row;
    });

    return sendSuccess(res, updated, `Gudang WH ${updated.warehouseCode} berhasil diperbarui`);
  } catch (err) {
    if (err?.code === 'P2002') {
      return sendError(res, 'Kode lokasi atau kode WH sudah digunakan', 409);
    }
    return sendError(res, 'Gagal memperbarui gudang', 500);
  }
};

const deleteLocation = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await prisma.location.findUnique({
      where: { id },
      include: { _count: { select: { cabinets: true, users: true, rfidTags: true } } },
    });
    if (!existing) return sendError(res, 'Gudang tidak ditemukan', 404);

    if (existing.warehouseCode === '10' || existing.code === 'OUTLET-VAULT') {
      return sendError(res, 'Gudang Vault Utama (WH 10) adalah master default wajib dan tidak dapat dihapus', 403);
    }

    const totalUsed = (existing._count?.cabinets || 0) + (existing._count?.users || 0) + (existing._count?.rfidTags || 0);
    if (totalUsed > 0) {
      return sendError(
        res,
        `Gudang WH ${existing.warehouseCode} tidak dapat dihapus karena masih digunakan oleh lemari, pengguna, atau tag RFID`,
        409
      );
    }

    const deleted = await prisma.$transaction(async (tx) => {
      const row = await tx.location.delete({ where: { id } });
      await logAudit(tx, req, 'LOCATION_DELETED', `Gudang WH ${row.warehouseCode} (${row.name}) dihapus`);
      return row;
    });

    return sendSuccess(res, deleted, `Gudang WH ${deleted.warehouseCode} berhasil dihapus`);
  } catch (err) {
    return sendError(res, 'Gagal menghapus gudang', 500);
  }
};

const listSuppliers = async (req, res) => {
  try {
    const list = await prisma.supplier.findMany({ orderBy: { code: 'asc' } });
    return sendSuccess(res, list, 'Daftar produsen berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal mengambil daftar produsen', 500);
  }
};

const createSupplier = async (req, res) => {
  try {
    const { code, name, contact, productCodes = [] } = req.body;
    const cleanCode = String(code || '').trim().toUpperCase();
    if (!cleanCode || !name?.trim()) {
      return sendError(res, 'Kode dan nama produsen wajib diisi', 400);
    }
    const cleanProductCodes = Array.isArray(productCodes)
      ? Array.from(new Set(productCodes.map((p) => String(p).trim().toUpperCase()).filter(Boolean)))
      : [];
    const dup = await prisma.supplier.findUnique({ where: { code: cleanCode } });
    if (dup) return sendError(res, `Kode produsen ${cleanCode} sudah terdaftar`, 409);

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.supplier.create({
        data: { code: cleanCode, name: name.trim(), contact: contact?.trim() || null, productCodes: cleanProductCodes },
      });
      await logAudit(tx, req, 'SUPPLIER_CREATED', `Produsen ${row.code} (${row.name}) ditambahkan`);
      return row;
    });
    return sendSuccess(res, created, `Produsen ${created.name} berhasil ditambahkan`, 201);
  } catch (err) {
    console.error('createSupplier error:', err);
    return sendError(res, 'Gagal menambahkan produsen', 500);
  }
};

const updateSupplier = async (req, res) => {
  try {
    const { id } = req.params;
    const { code, name, contact, productCodes } = req.body;
    const data = {};
    if (code !== undefined) data.code = String(code).trim().toUpperCase();
    if (name !== undefined) {
      if (!name.trim()) return sendError(res, 'Nama produsen tidak boleh kosong', 400);
      data.name = name.trim();
    }
    if (contact !== undefined) data.contact = contact?.trim() || null;
    if (productCodes !== undefined) {
      data.productCodes = Array.isArray(productCodes)
        ? Array.from(new Set(productCodes.map((p) => String(p).trim().toUpperCase()).filter(Boolean)))
        : [];
    }

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.supplier.update({ where: { id }, data });
      await logAudit(tx, req, 'SUPPLIER_UPDATED', `Produsen ${row.code} (${row.name}) diperbarui`);
      return row;
    });
    return sendSuccess(res, updated, `Produsen ${updated.name} berhasil diperbarui`);
  } catch (err) {
    if (err?.code === 'P2002') {
      return sendError(res, 'Kode produsen sudah digunakan', 409);
    }
    return sendError(res, 'Gagal memperbarui produsen', 500);
  }
};

const deleteSupplier = async (req, res) => {
  try {
    const { id } = req.params;
    const usedCount = await prisma.procurementOrder.count({ where: { supplierId: id } });
    if (usedCount > 0) {
      return sendError(res, `Produsen tidak dapat dihapus karena masih digunakan oleh ${usedCount} PO Pengadaan`, 409);
    }
    const deleted = await prisma.$transaction(async (tx) => {
      const row = await tx.supplier.delete({ where: { id } });
      await logAudit(tx, req, 'SUPPLIER_DELETED', `Produsen ${row.code} (${row.name}) dihapus`);
      return row;
    });
    return sendSuccess(res, deleted, `Produsen ${deleted.name} berhasil dihapus`);
  } catch (err) {
    return sendError(res, 'Gagal menghapus produsen', 500);
  }
};

const generateBoxes = async (req, res) => {
  try {
    const count = Math.min(500, Math.max(1, Number(req.body?.count || 10)));
    const prefix = String(req.body?.prefix || 'BOX-').trim().toUpperCase();
    const existing = await prisma.vaultBox.findMany({
      where: { boxCode: { startsWith: prefix } },
      select: { boxCode: true },
    });
    const usedSet = new Set(existing.map((b) => b.boxCode));
    let seq = 1;
    const toCreate = [];
    while (toCreate.length < count) {
      const code = `${prefix}${String(seq).padStart(4, '0')}`;
      seq += 1;
      if (!usedSet.has(code)) {
        usedSet.add(code);
        toCreate.push({
          boxCode: code,
          brandCode: 'A',
          weightGrams: 0,
          ownershipType: 'COMPANY',
          status: 'EMPTY',
          outletCode: 'OUTLET-VAULT',
        });
      }
    }
    await prisma.vaultBox.createMany({ data: toCreate });
    return sendSuccess(res, { created: toCreate.length }, `${toCreate.length} Master Box (${toCreate[0].boxCode} s/d ${toCreate[toCreate.length - 1].boxCode}) berhasil ditambahkan`, 201);
  } catch (err) {
    return sendError(res, 'Gagal generate Master Box', 500);
  }
};

const deleteBox = async (req, res) => {
  try {
    const box = await prisma.vaultBox.findUnique({ where: { id: req.params.id }, include: { _count: { select: { items: true } } } });
    if (!box) return sendError(res, 'Box tidak ditemukan', 404);
    if (box.status !== 'EMPTY' || box._count.items > 0) {
      return sendError(res, `Box ${box.boxCode} sedang dipakai (${box.status}) dan tidak dapat dihapus`, 409);
    }
    await prisma.vaultBox.delete({ where: { id: box.id } });
    return sendSuccess(res, box, `Box ${box.boxCode} berhasil dihapus`);
  } catch (err) {
    return sendError(res, 'Gagal menghapus box', 500);
  }
};

const generateSeals = async (req, res) => {
  try {
    const count = Math.min(500, Math.max(1, Number(req.body?.count || 20)));
    const prefix = String(req.body?.prefix || 'SEAL-').trim().toUpperCase();
    const existing = await prisma.qrSeal.findMany({
      where: { sealCode: { startsWith: prefix } },
      select: { sealCode: true },
    });
    const usedSet = new Set(existing.map((s) => s.sealCode));
    let seq = 1;
    const toCreate = [];
    while (toCreate.length < count) {
      const code = `${prefix}${String(seq).padStart(4, '0')}`;
      seq += 1;
      if (!usedSet.has(code)) {
        usedSet.add(code);
        toCreate.push({ sealCode: code, status: 'UNUSED' });
      }
    }
    await prisma.qrSeal.createMany({ data: toCreate });
    return sendSuccess(res, { created: toCreate.length }, `${toCreate.length} Segel QR (${toCreate[0].sealCode} s/d ${toCreate[toCreate.length - 1].sealCode}) berhasil ditambahkan`, 201);
  } catch (err) {
    return sendError(res, 'Gagal generate Segel QR', 500);
  }
};

const deleteSeal = async (req, res) => {
  try {
    const seal = await prisma.qrSeal.findUnique({ where: { id: req.params.id } });
    if (!seal) return sendError(res, 'Segel tidak ditemukan', 404);
    if (seal.status !== 'UNUSED') {
      return sendError(res, `Segel ${seal.sealCode} berstatus ${seal.status} dan tidak dapat dihapus`, 409);
    }
    await prisma.qrSeal.delete({ where: { id: seal.id } });
    return sendSuccess(res, seal, `Segel ${seal.sealCode} berhasil dihapus`);
  } catch (err) {
    return sendError(res, 'Gagal menghapus segel', 500);
  }
};

const generateRfidTags = async (req, res) => {
  try {
    const count = Math.min(1000, Math.max(1, Number(req.body?.count || 50)));
    const batchCode = String(req.body?.batchCode || 'BATCH-MASTER-01').trim().toUpperCase();
    let locationId = req.body?.locationId;
    if (!locationId) {
      const loc =
        (await prisma.location.findFirst({ where: { warehouseCode: '20' } })) ||
        (await prisma.location.findFirst({ orderBy: { warehouseCode: 'asc' } }));
      locationId = loc?.id;
    }
    if (!locationId) return sendError(res, 'Lokasi gudang tidak ditemukan', 400);

    const prefix = 'E28011606000020A1B';
    const existing = await prisma.rfidTagPool.findMany({
      where: { epc: { startsWith: prefix } },
      select: { epc: true },
    });
    const usedSet = new Set(existing.map((t) => t.epc));
    let seq = 1;
    const toCreate = [];
    while (toCreate.length < count) {
      const epc = `${prefix}${String(seq).padStart(6, '0')}`;
      seq += 1;
      if (!usedSet.has(epc)) {
        usedSet.add(epc);
        toCreate.push({ epc, batchCode, locationId, status: 'AVAILABLE' });
      }
    }
    await prisma.rfidTagPool.createMany({ data: toCreate });
    return sendSuccess(res, { created: toCreate.length }, `${toCreate.length} Tag RFID berhasil ditambahkan`, 201);
  } catch (err) {
    return sendError(res, 'Gagal generate Tag RFID', 500);
  }
};

const deleteRfidTag = async (req, res) => {
  try {
    const tag = await prisma.rfidTagPool.findUnique({ where: { id: req.params.id } });
    if (!tag) return sendError(res, 'Tag RFID tidak ditemukan', 404);
    if (tag.status !== 'AVAILABLE') {
      return sendError(res, `Tag RFID ${tag.epc} berstatus ${tag.status} dan tidak dapat dihapus`, 409);
    }
    await prisma.rfidTagPool.delete({ where: { id: tag.id } });
    return sendSuccess(res, tag, `Tag RFID ${tag.epc} berhasil dihapus`);
  } catch (err) {
    return sendError(res, 'Gagal menghapus Tag RFID', 500);
  }
};

const listMasterCabinets = async (req, res) => {
  try {
    await ensureDefaultMasterCabinets();
    const list = await prisma.$queryRaw`
      SELECT mc.*,
             (SELECT c."code" FROM "cabinets" c WHERE c."masterCabinetId" = mc."id" LIMIT 1) AS "placedCabinetCode",
             (SELECT c."id" FROM "cabinets" c WHERE c."masterCabinetId" = mc."id" LIMIT 1) AS "placedCabinetId"
      FROM "master_cabinets" mc
      ORDER BY mc."code" ASC
    `;
    return sendSuccess(res, list, 'Daftar Master Lemari berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal mengambil daftar Master Lemari', 500);
  }
};

const createMasterCabinet = async (req, res) => {
  try {
    const {
      code,
      name,
      levels = 4,
      binCols = ['A', 'B', 'C', 'D'],
      binRows = [1, 2],
      maxBoxPerLevel = 8,
      sizeCategory = 'SEDANG',
      levelConfigs = [],
      allowedRules = [],
      description = '',
    } = req.body;
    const cleanCode = String(code || '').trim().toUpperCase();
    if (!cleanCode || !name?.trim()) {
      return sendError(res, 'Kode dan nama Master Lemari wajib diisi', 400);
    }
    const defaultSize = normalizeSizeCategory(sizeCategory, 'SEDANG');
    const safeRules = Array.isArray(allowedRules) ? allowedRules : [];
    const cols = Array.isArray(binCols) ? binCols.map((c) => String(c).trim().toUpperCase()).filter(Boolean) : ['A', 'B', 'C', 'D'];
    const rows = Array.isArray(binRows) ? binRows.map((r) => Number(r)).filter((r) => Number.isFinite(r) && r > 0) : [1, 2];
    const lvlCount = Math.max(1, Number(levels) || 4);
    const configs = Array.from({ length: lvlCount }, (_, i) => {
      const prev = Array.isArray(levelConfigs) ? levelConfigs.find((c) => Number(c.level) === i + 1) : null;
      return {
        level: i + 1,
        widthType: prev?.widthType === 'DOUBLE' ? 'DOUBLE' : 'SINGLE',
        capacity: Number(prev?.capacity) > 0 ? Number(prev.capacity) : Number(maxBoxPerLevel) || 8,
        sizeCategory: normalizeSizeCategory(prev?.sizeCategory, defaultSize),
      };
    });

    const dup = await prisma.$queryRaw`SELECT "id" FROM "master_cabinets" WHERE "code" = ${cleanCode} LIMIT 1`;
    if (dup[0]) return sendError(res, `Master Lemari ${cleanCode} sudah terdaftar`, 409);

    const inserted = await prisma.$queryRaw`
      INSERT INTO "master_cabinets" ("id", "code", "name", "levels", "binCols", "binRows", "maxBoxPerLevel", "sizeCategory", "levelConfigs", "allowedRules", "description", "createdAt", "updatedAt")
      VALUES (
        gen_random_uuid()::text,
        ${cleanCode},
        ${name.trim()},
        ${lvlCount},
        ${cols}::text[],
        ${rows}::int[],
        ${Math.max(1, Number(maxBoxPerLevel) || 8)},
        ${defaultSize},
        ${JSON.stringify(configs)}::jsonb,
        ${JSON.stringify(safeRules)}::jsonb,
        ${description?.trim() || null},
        NOW(),
        NOW()
      )
      RETURNING *
    `;
    return sendSuccess(res, inserted[0], `Master Lemari ${cleanCode} berhasil ditambahkan`, 201);
  } catch (err) {
    console.error('createMasterCabinet error:', err);
    return sendError(res, 'Gagal menambahkan Master Lemari', 500);
  }
};

const updateMasterCabinet = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      name,
      levels = 4,
      binCols = ['A', 'B', 'C', 'D'],
      binRows = [1, 2],
      maxBoxPerLevel = 8,
      sizeCategory = 'SEDANG',
      levelConfigs = [],
      allowedRules = [],
      description = '',
    } = req.body;
    const defaultSize = normalizeSizeCategory(sizeCategory, 'SEDANG');
    const safeRules = Array.isArray(allowedRules) ? allowedRules : [];
    const cols = Array.isArray(binCols) ? binCols.map((c) => String(c).trim().toUpperCase()).filter(Boolean) : ['A', 'B', 'C', 'D'];
    const rows = Array.isArray(binRows) ? binRows.map((r) => Number(r)).filter((r) => Number.isFinite(r) && r > 0) : [1, 2];
    const lvlCount = Math.max(1, Number(levels) || 4);
    const configs = Array.from({ length: lvlCount }, (_, i) => {
      const prev = Array.isArray(levelConfigs) ? levelConfigs.find((c) => Number(c.level) === i + 1) : null;
      return {
        level: i + 1,
        widthType: prev?.widthType === 'DOUBLE' ? 'DOUBLE' : 'SINGLE',
        capacity: Number(prev?.capacity) > 0 ? Number(prev.capacity) : Number(maxBoxPerLevel) || 8,
        sizeCategory: normalizeSizeCategory(prev?.sizeCategory, defaultSize),
      };
    });

    const updated = await prisma.$queryRaw`
      UPDATE "master_cabinets"
      SET "name" = ${name?.trim() || 'Lemari'},
          "levels" = ${lvlCount},
          "binCols" = ${cols}::text[],
          "binRows" = ${rows}::int[],
          "maxBoxPerLevel" = ${Math.max(1, Number(maxBoxPerLevel) || 8)},
          "sizeCategory" = ${defaultSize},
          "levelConfigs" = ${JSON.stringify(configs)}::jsonb,
          "allowedRules" = ${JSON.stringify(safeRules)}::jsonb,
          "description" = ${description?.trim() || null},
          "updatedAt" = NOW()
      WHERE "id" = ${id}
      RETURNING *
    `;
    if (!updated[0]) return sendError(res, 'Master Lemari tidak ditemukan', 404);

    // Sinkronkan juga lemari & box bawaan yang sudah terpasang dari master ini
    await prisma.cabinet.updateMany({
      where: { masterCabinetId: id },
      data: { levels: lvlCount, binCols: cols, binRows: rows, allowedRules: safeRules },
    });
    await prisma.$executeRaw`UPDATE "cabinets" SET "sizeCategory" = ${defaultSize} WHERE "masterCabinetId" = ${id}`;
    const linkedCabinets = await prisma.cabinet.findMany({ where: { masterCabinetId: id }, include: { location: true } });
    for (const linked of linkedCabinets) {
      await syncCabinetBuiltInBoxes(prisma, { ...linked, sizeCategory: defaultSize }, updated[0]);
    }

    return sendSuccess(res, updated[0], `Master Lemari ${updated[0].code} berhasil diperbarui`);
  } catch (err) {
    console.error('updateMasterCabinet error:', err);
    return sendError(res, 'Gagal memperbarui Master Lemari', 500);
  }
};

const deleteMasterCabinet = async (req, res) => {
  try {
    const { id } = req.params;
    const used = await prisma.$queryRaw`SELECT "code" FROM "cabinets" WHERE "masterCabinetId" = ${id} LIMIT 1`;
    if (used[0]) {
      return sendError(res, `Master Lemari sedang terpasang pada ${used[0].code} dan tidak dapat dihapus`, 409);
    }
    const deleted = await prisma.$queryRaw`DELETE FROM "master_cabinets" WHERE "id" = ${id} RETURNING *`;
    if (!deleted[0]) return sendError(res, 'Master Lemari tidak ditemukan', 404);
    return sendSuccess(res, deleted[0], `Master Lemari ${deleted[0].code} berhasil dihapus`);
  } catch (err) {
    return sendError(res, 'Gagal menghapus Master Lemari', 500);
  }
};

module.exports = {
  listMasterBundle,
  listMasterCabinets,
  createMasterCabinet,
  updateMasterCabinet,
  deleteMasterCabinet,
  generateBoxes,
  deleteBox,
  generateSeals,
  deleteSeal,
  generateRfidTags,
  deleteRfidTag,
  listSuppliers,
  createSupplier,
  updateSupplier,
  deleteSupplier,
  listLocations,
  createLocation,
  updateLocation,
  deleteLocation,
  listZoneTypes,
  createZoneType,
  updateZoneType,
  deleteZoneType,
  listProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  listDenominations,
  createDenomination,
  updateDenomination,
  deleteDenomination,
  listUsers,
  createUser,
  createCustomer,
  createCabinet10Digit,
  deleteCabinet,
  updateCabinetFilter,
  listProcurementOrders,
  createProcurementOrder,
  approveProcurementOrder,
  listCustomerOrders,
  createCustomerOrder,
  listVaultSaleOrders,
  getAvailableCompanyStock,
  createVaultSaleOrder,
  confirmVaultSalePayment,
  listWorkOrders,
  createRootWorkOrder,
  cancelWorkOrder,
};
