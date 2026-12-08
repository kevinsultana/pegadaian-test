const crypto = require('crypto');
const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');
const {
  allocateCabinetBin,
  setBoxBinPosition,
  setItemsBinPosition,
  isCabinetRuleAllowed,
  appendStockCardLedger,
  logAudit,
  normalizeSizeCategory,
  syncCabinetBuiltInBoxes,
} = require('../utils/wmsHelpers');

const ALL_AXIS_X = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

function parseBinCols(raw) {
  if (Array.isArray(raw)) {
    return raw.map((c) => String(c).trim().toUpperCase()).filter((c) => ALL_AXIS_X.includes(c));
  }
  const s = String(raw || 'A-D').trim().toUpperCase();
  const rangeMatch = s.match(/^([A-J])\s*[-–]\s*([A-J])$/);
  if (rangeMatch) {
    const i1 = ALL_AXIS_X.indexOf(rangeMatch[1]);
    const i2 = ALL_AXIS_X.indexOf(rangeMatch[2]);
    if (i1 !== -1 && i2 !== -1 && i1 <= i2) return ALL_AXIS_X.slice(i1, i2 + 1);
  }
  const list = s
    .split(/[\s,;]+/)
    .map((c) => c.trim().toUpperCase())
    .filter((c) => ALL_AXIS_X.includes(c));
  return list.length > 0 ? Array.from(new Set(list)) : ['A', 'B', 'C', 'D'];
}

function parseBinRows(raw) {
  if (Array.isArray(raw)) {
    return raw.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 10);
  }
  const s = String(raw || '1-2').trim();
  const rangeMatch = s.match(/^(\d+)\s*[-–]\s*(\d+)$/);
  if (rangeMatch) {
    const start = Math.max(1, Number(rangeMatch[1]));
    const end = Math.min(10, Number(rangeMatch[2]));
    if (start <= end) return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }
  const list = s
    .split(/[\s,;]+/)
    .map((n) => Number(n.trim()))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 10);
  return list.length > 0 ? Array.from(new Set(list)).sort((a, b) => a - b) : [1, 2];
}

function parseDoubleLevels(raw) {
  if (Array.isArray(raw)) return new Set(raw.map(Number));
  const s = String(raw || '').trim();
  if (!s) return new Set();
  return new Set(
    s
      .split(/[\s,;]+/)
      .map((n) => Number(n.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1)
  );
}

function parseAllowedRules(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  const s = String(raw).trim();
  if (!s) return [];
  if (s.startsWith('[')) {
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // fall through to shorthand parser
    }
  }
  // Format: "A:1,2,5; U:5"
  return s
    .split(/[;|]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [brandPart, weightsPart] = part.split(':');
      const brand = String(brandPart || '').trim().toUpperCase();
      const weights = String(weightsPart || '')
        .split(',')
        .map((w) => Number(w.trim()))
        .filter((w) => Number.isFinite(w) && w > 0)
        .sort((a, b) => a - b);
      return brand ? { brand, weights } : null;
    })
    .filter(Boolean);
}

async function validateCabinetRows(rows) {
  const [locations, zoneTypes, existingMasters, existingCabinets] = await Promise.all([
    prisma.location.findMany(),
    prisma.zoneType.findMany(),
    prisma.$queryRaw`SELECT "id", "code" FROM "master_cabinets"`,
    prisma.cabinet.findMany({ select: { id: true, code: true, locationCode10: true } }),
  ]);

  const locByWh = new Map(locations.map((l) => [String(l.warehouseCode), l]));
  const zoneMap = new Map(zoneTypes.map((z) => [String(z.code).toUpperCase(), z]));
  const masterCodeSet = new Set(existingMasters.map((m) => String(m.code).toUpperCase()));
  const cabCodeSet = new Set(existingCabinets.map((c) => String(c.code).toUpperCase()));

  const seenMasterCodes = new Set();
  const seenCabCodes = new Set();

  return (Array.isArray(rows) ? rows : []).map((rawRow, idx) => {
    const errors = [];
    const masterCode = String(rawRow.masterCode || rawRow.kodeMaster || '').trim().toUpperCase();
    const name = String(rawRow.name || rawRow.namaLemari || '').trim();
    const levels = Math.max(1, Math.min(10, Number(rawRow.levels || 4) || 4));
    const maxBoxPerLevel = Math.max(1, Math.min(20, Number(rawRow.maxBoxPerLevel || 8) || 8));
    const binCols = parseBinCols(rawRow.binCols);
    const binRows = parseBinRows(rawRow.binRows);
    const doubleSet = parseDoubleLevels(rawRow.doubleLevels);
    const sizeCategory = normalizeSizeCategory(rawRow.sizeCategory || rawRow.kategori, 'SEDANG');
    const levelConfigs = Array.from({ length: levels }, (_, i) => ({
      level: i + 1,
      widthType: doubleSet.has(i + 1) ? 'DOUBLE' : 'SINGLE',
      capacity: maxBoxPerLevel,
      sizeCategory,
    }));
    const description = rawRow.description ? String(rawRow.description).trim() : null;

    const warehouseCode = rawRow.warehouseCode !== undefined && rawRow.warehouseCode !== null ? String(rawRow.warehouseCode).trim() : '';
    const zoneType = rawRow.zoneType ? String(rawRow.zoneType).trim().toUpperCase() : '';
    const subZone = rawRow.subZone !== undefined && rawRow.subZone !== null ? String(rawRow.subZone).trim() : '1';
    const cabinetNumber = rawRow.cabinetNumber ? String(rawRow.cabinetNumber).trim().padStart(2, '0') : '01';
    const allowedRules = parseAllowedRules(rawRow.allowedRules);

    if (!masterCode) errors.push('masterCode wajib diisi');
    if (!name) errors.push('name wajib diisi');
    if (masterCode && seenMasterCodes.has(masterCode)) errors.push(`Duplikat masterCode ${masterCode} di file`);
    if (masterCode) seenMasterCodes.add(masterCode);

    const hasPlacement = Boolean(warehouseCode || zoneType);
    let cabinetCode = null;
    let locationId = null;

    if (hasPlacement) {
      const loc = locByWh.get(warehouseCode);
      if (!loc) errors.push(`Gudang WH "${warehouseCode}" tidak ditemukan`);
      else locationId = loc.id;

      if (!zoneType || !zoneMap.has(zoneType)) {
        errors.push(`Tipe Zona "${zoneType}" tidak ditemukan`);
      }

      if (warehouseCode && zoneType) {
        cabinetCode = `${warehouseCode}${zoneType}${subZone}0${cabinetNumber}`;
        if (seenCabCodes.has(cabinetCode)) errors.push(`Duplikat kode lemari ${cabinetCode} di file`);
        seenCabCodes.add(cabinetCode);
      }
    }

    const isUpdate = masterCodeSet.has(masterCode) || (cabinetCode && cabCodeSet.has(cabinetCode));
    const status = errors.length > 0 ? 'ERROR' : isUpdate ? 'UPDATE' : 'NEW';

    return {
      rowNumber: idx + 1,
      status,
      errors,
      normalized: {
        masterCode,
        name,
        levels,
        maxBoxPerLevel,
        sizeCategory,
        binCols,
        binRows,
        levelConfigs,
        description,
        hasPlacement,
        warehouseCode,
        zoneType,
        subZone,
        cabinetNumber,
        cabinetCode,
        locationId,
        allowedRules,
      },
    };
  });
}

const previewCabinetImport = async (req, res) => {
  try {
    const { rows } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return sendError(res, 'Data baris lemari kosong', 400);
    }
    const evaluated = await validateCabinetRows(rows);
    const summary = {
      total: evaluated.length,
      newCount: evaluated.filter((r) => r.status === 'NEW').length,
      updateCount: evaluated.filter((r) => r.status === 'UPDATE').length,
      errorCount: evaluated.filter((r) => r.status === 'ERROR').length,
    };
    return sendSuccess(res, { summary, rows: evaluated }, 'Preview validasi import lemari selesai');
  } catch (err) {
    console.error('previewCabinetImport error:', err);
    return sendError(res, 'Gagal memvalidasi data import lemari', 500);
  }
};

const commitCabinetImport = async (req, res) => {
  try {
    const { rows } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return sendError(res, 'Data baris lemari kosong', 400);
    }
    const evaluated = await validateCabinetRows(rows);
    const errorRows = evaluated.filter((r) => r.status === 'ERROR');
    if (errorRows.length > 0) {
      return sendError(res, `Masih ada ${errorRows.length} baris error pada file lemari. Perbaiki sebelum import.`, 400);
    }

    const result = await prisma.$transaction(async (tx) => {
      let masterCreated = 0;
      let masterUpdated = 0;
      let cabinetUpserted = 0;

      for (const item of evaluated) {
        const d = item.normalized;
        const existingMaster = await tx.$queryRaw`SELECT "id" FROM "master_cabinets" WHERE "code" = ${d.masterCode} LIMIT 1`;
        let masterId = existingMaster[0]?.id;

        if (masterId) {
          await tx.$executeRaw`
            UPDATE "master_cabinets"
            SET "name" = ${d.name},
                "levels" = ${d.levels},
                "binCols" = ${d.binCols}::text[],
                "binRows" = ${d.binRows}::int4[],
                "maxBoxPerLevel" = ${d.maxBoxPerLevel},
                "sizeCategory" = ${d.sizeCategory},
                "levelConfigs" = ${JSON.stringify(d.levelConfigs)}::jsonb,
                "description" = ${d.description},
                "updatedAt" = NOW()
            WHERE "id" = ${masterId}
          `;
          masterUpdated += 1;
        } else {
          masterId = crypto.randomUUID();
          await tx.$executeRaw`
            INSERT INTO "master_cabinets" ("id", "code", "name", "levels", "binCols", "binRows", "maxBoxPerLevel", "sizeCategory", "levelConfigs", "description", "createdAt", "updatedAt")
            VALUES (${masterId}, ${d.masterCode}, ${d.name}, ${d.levels}, ${d.binCols}::text[], ${d.binRows}::int4[], ${d.maxBoxPerLevel}, ${d.sizeCategory}, ${JSON.stringify(d.levelConfigs)}::jsonb, ${d.description}, NOW(), NOW())
          `;
          masterCreated += 1;
        }

        if (d.hasPlacement && d.cabinetCode && d.locationId) {
          const loc10 = `${d.cabinetCode}1A1`;
          const qrCode = `QR-${d.cabinetCode}`;
          const existingCab = await tx.cabinet.findFirst({
            where: { OR: [{ code: d.cabinetCode }, { locationCode10: loc10 }] },
          });

          const savedCab = existingCab
            ? await tx.cabinet.update({
                where: { id: existingCab.id },
                data: {
                  code: d.cabinetCode,
                  locationCode10: loc10,
                  warehouseCode: d.warehouseCode,
                  zoneType: d.zoneType,
                  subZone: d.subZone,
                  productCode: '0',
                  cabinetNumber: d.cabinetNumber,
                  name: d.name,
                  qrCode,
                  locationId: d.locationId,
                  allowedRules: d.allowedRules,
                  status: 'ACTIVE',
                },
              })
            : await tx.cabinet.create({
                data: {
                  code: d.cabinetCode,
                  locationCode10: loc10,
                  warehouseCode: d.warehouseCode,
                  zoneType: d.zoneType,
                  subZone: d.subZone,
                  productCode: '0',
                  cabinetNumber: d.cabinetNumber,
                  name: d.name,
                  qrCode,
                  locationId: d.locationId,
                  allowedRules: d.allowedRules,
                  status: 'ACTIVE',
                },
              });

          await tx.$executeRaw`
            UPDATE "cabinets"
            SET "levels" = ${d.levels},
                "binCols" = ${d.binCols}::text[],
                "binRows" = ${d.binRows}::int4[],
                "sizeCategory" = ${d.sizeCategory},
                "masterCabinetId" = ${masterId},
                "updatedAt" = NOW()
            WHERE "id" = ${savedCab.id}
          `;
          await syncCabinetBuiltInBoxes(
            tx,
            { ...savedCab, levels: d.levels, binCols: d.binCols, binRows: d.binRows, sizeCategory: d.sizeCategory },
            { sizeCategory: d.sizeCategory, levelConfigs: d.levelConfigs }
          );
          cabinetUpserted += 1;
        }
      }

      await logAudit(
        tx,
        req,
        'MIGRATION_IMPORT_CABINETS',
        `Import Lemari: ${masterCreated} master baru, ${masterUpdated} master diperbarui, ${cabinetUpserted} penempatan lemari aktif`
      );
      return { masterCreated, masterUpdated, cabinetUpserted };
    });

    return sendSuccess(
      res,
      result,
      `Import lemari berhasil: ${result.masterCreated} master baru, ${result.masterUpdated} diperbarui, ${result.cabinetUpserted} penempatan zona.`
    );
  } catch (err) {
    console.error('commitCabinetImport error:', err);
    return sendError(res, err.message || 'Gagal melakukan import data lemari', err.statusCode || 500);
  }
};

async function validateGoldRows(rows) {
  const [products, customers, cabinets, existingItems, existingRfids] = await Promise.all([
    prisma.product.findMany(),
    prisma.customer.findMany(),
    prisma.cabinet.findMany({ include: { location: true } }),
    prisma.item.findMany({ select: { id: true } }),
    prisma.rfidTagPool.findMany({ select: { epc: true, status: true, assignedItemId: true } }),
  ]);

  const prodMap = new Map(products.map((p) => [String(p.code).toUpperCase(), p]));
  const custMap = new Map(customers.map((c) => [String(c.code).toUpperCase(), c]));
  const cabMap = new Map(cabinets.map((c) => [String(c.code).toUpperCase(), c]));
  const existingSnSet = new Set(existingItems.map((i) => String(i.id).toUpperCase()));
  const rfidMap = new Map(existingRfids.map((r) => [String(r.epc).toUpperCase(), r]));

  const seenSn = new Set();
  const seenEpc = new Set();
  const boxSealCheck = new Map();

  return (Array.isArray(rows) ? rows : []).map((rawRow, idx) => {
    const errors = [];
    const serialNumber = String(rawRow.serialNumber || rawRow.sn || '').trim().toUpperCase();
    const productCode = String(rawRow.productCode || rawRow.brandCode || rawRow.merk || '').trim().toUpperCase();
    const weightGrams = Number(rawRow.weightGrams || rawRow.weight || rawRow.berat || 0);
    const ownershipType = String(rawRow.ownershipType || 'COMPANY').trim().toUpperCase();
    const customerCode = rawRow.customerCode ? String(rawRow.customerCode).trim().toUpperCase() : null;
    const warehouseCode = rawRow.warehouseCode !== undefined && rawRow.warehouseCode !== null ? String(rawRow.warehouseCode).trim() : '';
    const cabinetCode = String(rawRow.cabinetCode || '').trim().toUpperCase();
    const level = rawRow.level ? Number(rawRow.level) : null;
    const binCode = rawRow.binCode ? String(rawRow.binCode).trim().toUpperCase() : null;
    const boxCode = rawRow.boxCode ? String(rawRow.boxCode).trim().toUpperCase() : null;
    const sealCode = rawRow.sealCode ? String(rawRow.sealCode).trim().toUpperCase() : null;
    const rfidEpc = rawRow.rfidEpc ? String(rawRow.rfidEpc).trim().toUpperCase() : null;

    if (!serialNumber) errors.push('serialNumber wajib diisi');
    if (serialNumber && seenSn.has(serialNumber)) errors.push(`Duplikat serialNumber ${serialNumber} di file`);
    if (serialNumber) seenSn.add(serialNumber);

    const prod = prodMap.get(productCode);
    if (!prod) errors.push(`productCode "${productCode}" tidak ditemukan di Master Produk`);

    if (!Number.isFinite(weightGrams) || weightGrams <= 0) {
      errors.push('weightGrams harus > 0');
    }

    if (!['COMPANY', 'CUSTOMER'].includes(ownershipType)) {
      errors.push('ownershipType harus COMPANY atau CUSTOMER');
    }

    let customerId = null;
    if (ownershipType === 'CUSTOMER') {
      if (!customerCode || !custMap.has(customerCode)) {
        errors.push(`customerCode "${customerCode || '-'}" tidak ditemukan untuk aset CUSTOMER`);
      } else {
        customerId = custMap.get(customerCode).id;
      }
    }

    const cab = cabMap.get(cabinetCode);
    let isHub = false;
    if (!cab) {
      errors.push(`cabinetCode "${cabinetCode}" tidak ditemukan`);
    } else {
      if (warehouseCode && String(cab.warehouseCode) !== String(warehouseCode)) {
        errors.push(`Lemari ${cabinetCode} berada di WH ${cab.warehouseCode}, bukan WH ${warehouseCode}`);
      }
      isHub = cab.location?.type === 'HUB' || String(cab.warehouseCode) !== '10';
      if (prod && weightGrams > 0 && !isCabinetRuleAllowed(cab, productCode, weightGrams)) {
        errors.push(`Filter lemari ${cabinetCode} menolak Merk ${productCode} ${weightGrams}g`);
      }
    }

    if (cab && !isHub) {
      if (!boxCode) errors.push('boxCode wajib diisi untuk penyimpanan Vault (WH 10)');
      if (!sealCode) errors.push('sealCode wajib diisi untuk penyimpanan Vault (WH 10)');
      if (boxCode && sealCode) {
        const prevSeal = boxSealCheck.get(boxCode);
        if (prevSeal && prevSeal !== sealCode) {
          errors.push(`Box ${boxCode} memiliki sealCode berbeda (${prevSeal} vs ${sealCode})`);
        } else {
          boxSealCheck.set(boxCode, sealCode);
        }
      }
    } else if (cab && isHub) {
      if (ownershipType !== 'COMPANY') errors.push('Hub hanya menerima aset COMPANY');
      if (!rfidEpc) errors.push('rfidEpc wajib diisi untuk penyimpanan Hub');
      if (rfidEpc) {
        if (seenEpc.has(rfidEpc)) errors.push(`Duplikat rfidEpc ${rfidEpc} di file`);
        seenEpc.add(rfidEpc);
        const existingTag = rfidMap.get(rfidEpc);
        if (existingTag && existingTag.status !== 'AVAILABLE' && existingTag.assignedItemId !== serialNumber) {
          errors.push(`RFID ${rfidEpc} sudah terpakai (${existingTag.status})`);
        }
      }
    }

    const isDuplicateDb = serialNumber && existingSnSet.has(serialNumber);
    const status = errors.length > 0 ? 'ERROR' : isDuplicateDb ? 'DUPLICATE' : 'VALID';

    return {
      rowNumber: idx + 1,
      status,
      errors,
      normalized: {
        serialNumber,
        productCode,
        brand: prod?.brandName || prod?.name || productCode,
        weightGrams,
        ownershipType,
        customerCode,
        customerId,
        warehouseCode: cab?.warehouseCode || warehouseCode || '10',
        outletCode: cab?.location?.code || (isHub ? 'JKT-HUB' : 'OUTLET-VAULT'),
        locationId: cab?.locationId || null,
        cabinetId: cab?.id || null,
        cabinetCode: cab?.code || cabinetCode,
        isHub,
        level,
        binCode,
        boxCode,
        sealCode,
        rfidEpc,
      },
    };
  });
}

const previewGoldImport = async (req, res) => {
  try {
    const { rows } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return sendError(res, 'Data baris stok emas kosong', 400);
    }
    const evaluated = await validateGoldRows(rows);
    const summary = {
      total: evaluated.length,
      validCount: evaluated.filter((r) => r.status === 'VALID').length,
      duplicateCount: evaluated.filter((r) => r.status === 'DUPLICATE').length,
      errorCount: evaluated.filter((r) => r.status === 'ERROR').length,
    };
    return sendSuccess(res, { summary, rows: evaluated }, 'Preview validasi import stok emas selesai');
  } catch (err) {
    console.error('previewGoldImport error:', err);
    return sendError(res, 'Gagal memvalidasi data import stok emas', 500);
  }
};

const commitGoldImport = async (req, res) => {
  try {
    const { rows, skipDuplicates = true } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return sendError(res, 'Data baris stok emas kosong', 400);
    }
    const evaluated = await validateGoldRows(rows);
    const errorRows = evaluated.filter((r) => r.status === 'ERROR');
    if (errorRows.length > 0) {
      return sendError(res, `Masih ada ${errorRows.length} baris error. Perbaiki sebelum import.`, 400);
    }

    const dupRows = evaluated.filter((r) => r.status === 'DUPLICATE');
    if (dupRows.length > 0 && !skipDuplicates) {
      return sendError(res, `Ditemukan ${dupRows.length} Serial Number duplikat di database.`, 409);
    }

    const toInsert = evaluated.filter((r) => r.status === 'VALID').map((r) => r.normalized);
    if (toInsert.length === 0) {
      return sendError(res, 'Tidak ada baris baru (VALID) untuk diimport.', 400);
    }

    const batchRef = `MIG-INIT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

    const result = await prisma.$transaction(async (tx) => {
      const vaultRows = toInsert.filter((r) => !r.isHub);
      const hubRows = toInsert.filter((r) => r.isHub);

      // 1. Vault Items grouped by boxCode
      const boxGroups = new Map();
      for (const r of vaultRows) {
        if (!boxGroups.has(r.boxCode)) boxGroups.set(r.boxCode, []);
        boxGroups.get(r.boxCode).push(r);
      }

      let boxesProcessed = 0;
      for (const [boxCode, itemsInBox] of boxGroups.entries()) {
        const first = itemsInBox[0];
        let box = await tx.vaultBox.findUnique({ where: { boxCode } });
        const slot = await allocateCabinetBin(tx, first.cabinetId, first.level, first.binCode, box?.id || null);

        if (box) {
          box = await tx.vaultBox.update({
            where: { id: box.id },
            data: {
              brandCode: first.productCode,
              weightGrams: first.weightGrams,
              ownershipType: first.ownershipType,
              customerId: first.customerId,
              status: 'IN_VAULT',
              outletCode: first.outletCode,
              cabinetId: first.cabinetId,
            },
          });
        } else {
          box = await tx.vaultBox.create({
            data: {
              boxCode,
              brandCode: first.productCode,
              weightGrams: first.weightGrams,
              ownershipType: first.ownershipType,
              customerId: first.customerId,
              status: 'IN_VAULT',
              outletCode: first.outletCode,
              cabinetId: first.cabinetId,
            },
          });
        }
        await setBoxBinPosition(tx, box.id, slot.level, slot.binCode);

        let seal = await tx.qrSeal.findUnique({ where: { sealCode: first.sealCode } });
        if (seal) {
          seal = await tx.qrSeal.update({
            where: { id: seal.id },
            data: {
              status: 'ACTIVE',
              boxId: box.id,
              woNumber: batchRef,
              activatedBy: req.user.username,
              activatedAt: new Date(),
            },
          });
        } else {
          seal = await tx.qrSeal.create({
            data: {
              sealCode: first.sealCode,
              status: 'ACTIVE',
              boxId: box.id,
              woNumber: batchRef,
              activatedBy: req.user.username,
              activatedAt: new Date(),
            },
          });
        }

        await tx.vaultBox.update({ where: { id: box.id }, data: { activeSealId: seal.id } });
        boxesProcessed += 1;

        for (const it of itemsInBox) {
          await tx.item.create({
            data: {
              id: it.serialNumber,
              productCode: it.productCode,
              brand: it.brand,
              weight: it.weightGrams,
              ownershipType: it.ownershipType,
              customerId: it.customerId,
              currentStatus: 'IN_VAULT',
              outletCode: it.outletCode,
              boxId: box.id,
              cabinetId: it.cabinetId,
            },
          });
          await tx.itemHistory.create({
            data: {
              itemId: it.serialNumber,
              woNumber: batchRef,
              event: 'MIGRATION_INITIAL_VAULT',
              actor: req.user.username,
              actorRole: req.user.role,
              outletCode: it.outletCode,
              scannerId: req.scannerId,
              cabinetCode: it.cabinetCode,
              boxCode,
              sealCode: first.sealCode,
              details: `Migrasi Saldo Awal Vault: Box ${boxCode} (${first.sealCode}) di ${it.cabinetCode} [Rak ${slot.level} • ${slot.binCode}]`,
            },
          });
        }

        await appendStockCardLedger(tx, {
          woNumber: batchRef,
          sourceDocNumber: `MIG-BOX-${boxCode}`,
          sealOrRfid: first.sealCode,
          ownershipType: first.ownershipType,
          customerId: first.customerId,
          whCode: first.warehouseCode,
          cabinetCode: first.cabinetCode,
          brandCode: first.productCode,
          weightPerPcs: first.weightGrams,
          mutationType: 'MIGRATION_IN',
          inPcs: itemsInBox.length,
          officerRcv: req.user.username,
          officerCst: req.user.username,
        });
      }

      // 2. Hub RFID Items grouped by cabinet + level + bin
      const hubGroups = new Map();
      for (const r of hubRows) {
        const key = `${r.cabinetId}|${r.level || ''}|${r.binCode || ''}`;
        if (!hubGroups.has(key)) hubGroups.set(key, []);
        hubGroups.get(key).push(r);
      }

      for (const itemsInSlot of hubGroups.values()) {
        const first = itemsInSlot[0];
        const slot = await allocateCabinetBin(tx, first.cabinetId, first.level, first.binCode);
        const createdIds = [];

        for (const it of itemsInSlot) {
          await tx.item.create({
            data: {
              id: it.serialNumber,
              productCode: it.productCode,
              brand: it.brand,
              weight: it.weightGrams,
              ownershipType: it.ownershipType,
              customerId: null,
              currentStatus: 'IN_HUB',
              outletCode: it.outletCode,
              cabinetId: it.cabinetId,
              rfidTag: it.rfidEpc,
            },
          });
          createdIds.push(it.serialNumber);

          const existingTag = await tx.rfidTagPool.findUnique({ where: { epc: it.rfidEpc } });
          if (existingTag) {
            await tx.rfidTagPool.update({
              where: { id: existingTag.id },
              data: { status: 'ASSIGNED', assignedItemId: it.serialNumber, assignedAt: new Date() },
            });
          } else {
            await tx.rfidTagPool.create({
              data: {
                epc: it.rfidEpc,
                batchCode: batchRef,
                locationId: it.locationId,
                status: 'ASSIGNED',
                assignedItemId: it.serialNumber,
                assignedAt: new Date(),
              },
            });
          }

          await tx.itemHistory.create({
            data: {
              itemId: it.serialNumber,
              woNumber: batchRef,
              event: 'MIGRATION_INITIAL_HUB',
              actor: req.user.username,
              actorRole: req.user.role,
              outletCode: it.outletCode,
              scannerId: req.scannerId,
              cabinetCode: it.cabinetCode,
              rfidEpc: it.rfidEpc,
              details: `Migrasi Saldo Awal Hub: RFID ${it.rfidEpc} di ${it.cabinetCode} [Rak ${slot.level} • ${slot.binCode}]`,
            },
          });
        }

        await setItemsBinPosition(tx, createdIds, slot.level, slot.binCode);

        await appendStockCardLedger(tx, {
          woNumber: batchRef,
          sourceDocNumber: batchRef,
          sealOrRfid: `${itemsInSlot.length} RFID Tags`,
          ownershipType: 'COMPANY',
          whCode: first.warehouseCode,
          cabinetCode: first.cabinetCode,
          brandCode: first.productCode,
          weightPerPcs: first.weightGrams,
          mutationType: 'HUB_IN',
          inPcs: itemsInSlot.length,
          officerCst: req.user.username,
        });
      }

      await logAudit(
        tx,
        req,
        'MIGRATION_IMPORT_GOLD',
        `Import Stok Emas Awal (${batchRef}): ${vaultRows.length} keping Vault (${boxesProcessed} box) & ${hubRows.length} keping Hub (${dupRows.length} duplikat dilewati)`
      );

      return {
        importedVaultPcs: vaultRows.length,
        importedHubPcs: hubRows.length,
        boxesProcessed,
        skippedDuplicates: dupRows.length,
      };
    });

    return sendSuccess(
      res,
      result,
      `Import stok emas selesai: ${result.importedVaultPcs} keping Vault (${result.boxesProcessed} box) + ${result.importedHubPcs} keping Hub berhasil masuk.`
    );
  } catch (err) {
    console.error('commitGoldImport error:', err);
    return sendError(res, err.message || 'Gagal melakukan import stok emas', err.statusCode || 500);
  }
};

module.exports = {
  previewCabinetImport,
  commitCabinetImport,
  previewGoldImport,
  commitGoldImport,
};
