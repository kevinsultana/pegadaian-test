const bcrypt = require('bcryptjs');
const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');
const { nextSequenceNumber, logAudit } = require('../utils/wmsHelpers');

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

const listMasterBundle = async (req, res) => {
  try {
    await ensureDefaultDenominations();
    const [locations, suppliers, customers, products, cabinets, seals, rfidTags, denominations] = await Promise.all([
      prisma.location.findMany({ orderBy: { warehouseCode: 'asc' } }),
      prisma.supplier.findMany({ orderBy: { code: 'asc' } }),
      prisma.customer.findMany({ orderBy: { code: 'asc' } }),
      prisma.product.findMany({ include: { skus: { orderBy: { nominalWeight: 'asc' } } }, orderBy: { code: 'asc' } }),
      prisma.cabinet.findMany({
        include: {
          location: true,
          boxes: { include: { items: true, seals: { where: { status: { in: ['ACTIVE', 'HOLD_ACTIVE'] } } } } },
          items: { where: { currentStatus: 'IN_HUB' } },
        },
        orderBy: { code: 'asc' },
      }),
      prisma.qrSeal.findMany({ orderBy: { sealCode: 'asc' } }),
      prisma.rfidTagPool.findMany({ include: { assignedItem: true }, orderBy: { epc: 'asc' } }),
      prisma.goldDenomination.findMany({ orderBy: [{ weightGrams: 'asc' }] }),
    ]);

    return sendSuccess(res, { locations, suppliers, customers, products, cabinets, seals, rfidTags, denominations }, 'Master data WMS v4.0 berhasil diambil');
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
      warehouseCode = '10',
      zoneType = 'V',
      subZone = '3',
      productCode = 'A',
      cabinetNumber = '04',
      levels = 5,
      name,
      allowedRules = [],
    } = req.body;

    const loc = await prisma.location.findUnique({ where: { warehouseCode: String(warehouseCode) } });
    if (!loc) return sendError(res, `Gudang ${warehouseCode} tidak ditemukan`, 404);

    const cabNum = String(cabinetNumber).padStart(2, '0');
    const code = `${warehouseCode}${zoneType.toUpperCase()}${subZone}${productCode.toUpperCase()}${cabNum}`;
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
          productCode: productCode.toUpperCase(),
          cabinetNumber: cabNum,
          levels: Number(levels) || 5,
          name: name || `Lemari ${code}`,
          qrCode,
          locationId: loc.id,
          allowedRules,
        },
        include: { location: true },
      });
      await logAudit(tx, req, 'CABINET_10DIGIT_CREATED', `Lemari 10-Digit ${cab.locationCode10} (${cab.qrCode}) dibuat`);
      return cab;
    });

    return sendSuccess(res, created, `Lemari ${created.code} berhasil dibuat`, 201);
  } catch (err) {
    console.error('createCabinet10Digit error:', err);
    return sendError(res, 'Gagal membuat lemari 10-digit', 500);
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
  const orders = await prisma.procurementOrder.findMany({
    include: { supplier: true },
    orderBy: { createdAt: 'desc' },
  });
  return sendSuccess(res, orders, 'Daftar PO Emas berhasil diambil');
};

const createProcurementOrder = async (req, res) => {
  try {
    const { supplierId, brandCode, weightGrams, qtyOrdered, notes } = req.body;
    if (!supplierId || !brandCode || !weightGrams || !qtyOrdered) {
      return sendError(res, 'supplierId, brandCode, weightGrams, dan qtyOrdered wajib diisi', 400);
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
      await logAudit(tx, req, 'PO_GLD_CREATED', `Order Pengadaan ${po.docNumber} (${po.qtyOrdered} x Merk ${po.brandCode} ${po.weightGrams}g) diajukan`);
      return po;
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
          createdBy: req.user.username,
          approvedBy: req.user.username,
          notes: `Auto-Spawn dari Approval ${po.docNumber} (${po.supplier.name})`,
        },
      });

      await logAudit(tx, req, 'PO_GLD_APPROVED', `PO ${po.docNumber} disetujui -> Auto-Spawn ${wo.woNumber}`, wo.woNumber);
      return { po: updatedPo, spawnedWo: wo };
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
  const items = await prisma.item.findMany({
    where: {
      ownershipType: 'COMPANY',
      currentStatus: 'IN_VAULT',
      outletCode: 'OUTLET-VAULT',
    },
    include: { box: { include: { seals: { where: { status: 'ACTIVE' } } } }, cabinet: true },
    orderBy: { id: 'asc' },
  });
  return sendSuccess(res, items, 'Stok COMPANY tersedia di Vault 10');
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
  if (status) where.status = status;
  if (whCode) where.whCode = String(whCode);

  const wos = await prisma.workOrder.findMany({
    where,
    orderBy: { createdAt: 'desc' },
  });
  return sendSuccess(res, wos, 'Daftar Work Order berhasil diambil');
};

const createRootWorkOrder = async (req, res) => {
  try {
    const {
      woType,
      whCode = '10',
      ownershipType = 'COMPANY',
      customerId,
      brandCode,
      weightGrams,
      qtyTarget = 0,
      targetCabinetCode,
      rootDocRef,
      notes,
    } = req.body;

    if (!woType || !WO_SHORT_MAP[woType]) {
      return sendError(res, 'woType tidak valid', 400);
    }

    if (woType === 'WO_TRF' && ownershipType !== 'COMPANY') {
      return sendError(res, 'Ditolak (Segregasi Kepemilikan): WO-TRF hanya untuk stok COMPANY', 403);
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
          createdBy: req.user.username,
          approvedBy: req.user.username,
          notes: notes || `Root WO diterbitkan oleh ${req.user.username}`,
        },
      });
      await logAudit(tx, req, 'ROOT_WO_RELEASED', `Root WO ${created.woNumber} (${woType}) dirilis oleh ${req.user.username}`, created.woNumber);
      return created;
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

module.exports = {
  listMasterBundle,
  listDenominations,
  createDenomination,
  updateDenomination,
  deleteDenomination,
  listUsers,
  createUser,
  createCustomer,
  createCabinet10Digit,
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
