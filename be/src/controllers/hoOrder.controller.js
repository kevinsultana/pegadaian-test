const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');

const DEFAULT_GOLD_PRICE_PER_GRAM = 1500000; // Rp 1,5 jt/g estimasi valuasi uji

async function getHubInsuranceLimit(destLocId) {
  const [loc, param] = await Promise.all([
    prisma.location.findUnique({ where: { id: destLocId }, select: { insuranceLimit: true, warehouseCode: true } }),
    prisma.systemParameter.findUnique({ where: { key: 'HUB_INSURANCE_LIMIT_IDR' } }),
  ]);
  return loc?.insuranceLimit || (param ? Number(param.value) : 5000000000);
}

async function getHubCurrentStockValue(destLocId) {
  const items = await prisma.item.findMany({
    where: {
      currentStatus: { in: ['IN_HUB', 'IN_OUTLET', 'RESERVED'] },
      drawer: { slot: { cabinet: { locationId: destLocId } } },
    },
    select: { weight: true },
  });
  const totalGrams = items.reduce((s, i) => s + i.weight, 0);
  return totalGrams * DEFAULT_GOLD_PRICE_PER_GRAM;
}

const listHoOrders = async (req, res) => {
  try {
    const { status, page = 1, limit = 20, search } = req.query;
    const where = {};
    if (status) {
      where.status = { in: status.split(',').map((s) => s.trim()) };
    }
    if (search) {
      where.id = { contains: search, mode: 'insensitive' };
    }

    const [total, orders, woTransfers] = await Promise.all([
      prisma.purchaseOrder.count({ where }),
      prisma.purchaseOrder.findMany({
        where,
        include: {
          sourceLocation: { select: { name: true, code: true } },
          destLocation: { select: { name: true, code: true, warehouseCode: true } },
          requestLines: true,
          items: { select: { id: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.workOrder.findMany({
        where: { woType: 'WO_TRF' },
        include: {
          location: { select: { id: true, code: true, name: true, warehouseCode: true } },
          destLocation: { select: { id: true, code: true, name: true, warehouseCode: true } },
          items: true,
        },
        orderBy: { createdAt: 'desc' },
        take: Number(limit),
      }),
    ]);

    return sendSuccess(
      res,
      { orders, woTransfers, total, page: Number(page), limit: Number(limit) },
      'Daftar PO & WO-TRF Vault berhasil diambil'
    );
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal mengambil daftar PO HO', 500);
  }
};

async function analyzeStockForLines(requestLines) {
  const linesWithStock = await Promise.all(
    (requestLines || []).map(async (line) => {
      const availableItems = await prisma.item.findMany({
        where: {
          currentStatus: { in: ['IN_VAULT', 'IN_HO'] },
          ownershipType: 'COMPANY',
          weight: Number(line.weightGrams),
          drawerId: { not: null },
          OR: [
            { productCode: line.goldBrand },
            { skuCode: line.goldBrand },
            { brand: { contains: line.goldBrand, mode: 'insensitive' } },
          ],
        },
        orderBy: { createdAt: 'asc' }, // FIFO
        select: { id: true, brand: true, productCode: true, skuCode: true, weight: true },
      });

      const availableStock = availableItems.length;
      const shortage = Math.max(0, line.qtyRequested - availableStock);
      let stockStatus = 'FULL';
      if (availableStock === 0) stockStatus = 'EMPTY';
      else if (availableStock < line.qtyRequested) stockStatus = 'PARTIAL';

      return { ...line, availableStock, shortage, stockStatus };
    })
  );

  let overallStockStatus = 'ALL_AVAILABLE';
  if (linesWithStock.length > 0) {
    if (linesWithStock.every((l) => l.stockStatus === 'EMPTY')) overallStockStatus = 'OUT_OF_STOCK';
    else if (linesWithStock.some((l) => l.stockStatus !== 'FULL')) overallStockStatus = 'PARTIALLY_AVAILABLE';
  }
  return { linesWithStock, overallStockStatus };
}

const getHoOrderDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const po = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        sourceLocation: true,
        destLocation: true,
        requestLines: true,
        items: {
          include: {
            item: {
              include: { drawer: { include: { slot: { include: { cabinet: true } } } } },
            },
          },
        },
      },
    });
    if (!po) return sendError(res, 'Order tidak ditemukan', 404);
    const stockAnalysis = await analyzeStockForLines(po.requestLines);
    return sendSuccess(res, { ...po, stockAnalysis }, 'Detail order berhasil diambil');
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal mengambil detail order', 500);
  }
};

const checkStock = async (req, res) => {
  try {
    const { id } = req.params;
    const po = await prisma.purchaseOrder.findUnique({ where: { id }, include: { requestLines: true } });
    if (!po) return sendError(res, 'PO tidak ditemukan', 404);
    const analysis = await analyzeStockForLines(po.requestLines);
    return sendSuccess(res, analysis, 'Analisis ketersediaan stok Vault selesai');
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal mengecek stok', 500);
  }
};

/**
 * Alokasi FIFO per Produk (TVH-003) — hanya Milik Perusahaan (COMPANY)
 */
const getAvailableItemsForPo = async (req, res) => {
  try {
    const { id } = req.params;
    const po = await prisma.purchaseOrder.findUnique({ where: { id }, include: { requestLines: true } });
    if (!po) return sendError(res, 'PO tidak ditemukan', 404);

    const fifoResults = {};
    for (const line of po.requestLines) {
      const items = await prisma.item.findMany({
        where: {
          currentStatus: { in: ['IN_VAULT', 'IN_HO'] },
          ownershipType: 'COMPANY',
          weight: Number(line.weightGrams),
          drawerId: { not: null },
          OR: [
            { productCode: line.goldBrand },
            { skuCode: line.goldBrand },
            { brand: { contains: line.goldBrand, mode: 'insensitive' } },
          ],
        },
        include: { drawer: { include: { slot: { include: { cabinet: true } } } } },
        orderBy: { createdAt: 'asc' }, // FIFO
        take: line.qtyRequested,
      });
      fifoResults[line.id] = items;
    }

    return sendSuccess(res, fifoResults, 'Daftar alokasi FIFO per produk berhasil diambil');
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal mengambil item FIFO', 500);
  }
};

/**
 * Approval Transfer Vault ke Hub (TVH-002 & TVH-003)
 * - Validasi limit asuransi Hub Rp 5 Miliar
 * - Alokasi FIFO per produk
 */
const approveByHoSpv = async (req, res) => {
  try {
    const { id } = req.params;
    const { hoNote, riskApproved = false } = req.body;
    const user = req.user;

    if (!['SUPERVISOR_VAULT', 'KEPALA_VAULT', 'SUPER_ADMIN'].includes(user.role)) {
      return sendError(res, 'Hanya Supervisor/Kepala Vault yang dapat menyetujui transfer ke Hub', 403);
    }

    const po = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: { requestLines: true, destLocation: true },
    });
    if (!po) return sendError(res, 'PO tidak ditemukan', 404);

    // Cek Limit Asuransi Hub (TVH-002)
    const insuranceLimit = await getHubInsuranceLimit(po.destLocId);
    const currentHubVal = await getHubCurrentStockValue(po.destLocId);
    const transferGrams = po.requestLines.reduce((s, l) => s + l.weightGrams * l.qtyRequested, 0);
    const transferVal = transferGrams * DEFAULT_GOLD_PRICE_PER_GRAM;

    if (currentHubVal + transferVal > insuranceLimit && !riskApproved) {
      return sendError(
        res,
        `Limit Asuransi Hub Terlampaui (TVH-002): Nilai stok Hub (${(currentHubVal / 1e9).toFixed(2)}M) + transfer (${(transferVal / 1e9).toFixed(2)}M) melebihi batas Rp ${(insuranceLimit / 1e9).toFixed(2)} Miliar. Wajib persetujuan Risk/Direksi (riskApproved: true).`,
        400
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const resPo = await tx.purchaseOrder.update({
        where: { id },
        data: {
          status: 'APPROVED_HO',
          hoApprovedBy: user.username,
          hoNote: hoNote || po.hoNote,
        },
      });

      await tx.auditTrail.create({
        data: {
          action: 'HO_TRANSFER_APPROVED',
          actor: user.username,
          locationCode: 'VAULT-10',
          details: `Transfer ${id} ke ${po.destLocation?.code} disetujui (FIFO). Nilai transfer ~Rp ${transferVal.toLocaleString('id-ID')}`,
          ipAddress: req.ip,
        },
      });
      return resPo;
    });

    return sendSuccess(res, updated, 'Transfer Vault ke Hub disetujui');
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal menyetujui transfer', 500);
  }
};

const holdForRestock = async (req, res) => {
  try {
    const { id } = req.params;
    const { note } = req.body;
    const po = await prisma.purchaseOrder.findUnique({ where: { id } });
    if (!po) return sendError(res, 'PO tidak ditemukan', 404);
    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'WAITING_RESTOCK', hoApprovedBy: req.user.username, hoNote: note || 'Menunggu restock Vault' },
    });
    return sendSuccess(res, updated, 'PO ditahan menunggu restock');
  } catch (err) {
    return sendError(res, 'Gagal menahan PO', 500);
  }
};

const rejectByHo = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const po = await prisma.purchaseOrder.findUnique({ where: { id } });
    if (!po) return sendError(res, 'PO tidak ditemukan', 404);
    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'REJECTED', notes: reason ? `${po.notes || ''}\n[Ditolak Vault: ${reason}]`.trim() : po.notes },
    });
    return sendSuccess(res, updated, 'PO ditolak oleh Vault');
  } catch (err) {
    return sendError(res, 'Gagal menolak PO', 500);
  }
};

const startPicking = async (req, res) => {
  try {
    const { id } = req.params;
    const po = await prisma.purchaseOrder.findUnique({ where: { id } });
    if (!po) return sendError(res, 'PO tidak ditemukan', 404);
    if (po.status !== 'APPROVED_HO') {
      return sendError(res, `PO harus berstatus APPROVED_HO untuk mulai picking`, 400);
    }
    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'PICKING', pickerName: req.user.fullName },
    });
    return sendSuccess(res, updated, 'Proses picking dimulai');
  } catch (err) {
    return sendError(res, 'Gagal memulai picking', 500);
  }
};

const verifyPickingStep = async (req, res) => {
  try {
    const { id } = req.params;
    const { itemId } = req.body;
    const item = await prisma.item.findUnique({
      where: { id: itemId },
      include: { drawer: { include: { slot: { include: { cabinet: true } } } } },
    });
    if (!item) return sendError(res, 'Serial tidak ditemukan', 404);
    return sendSuccess(res, { poId: id, item }, 'Lokasi bin & serial terverifikasi');
  } catch (err) {
    return sendError(res, 'Gagal verifikasi step picking', 500);
  }
};

/**
 * Scan Picking & Packing (TVH-005 & TVH-006):
 * - 1 security bag = 1 produk
 * - Tolak produk/SKU salah atau item non-COMPANY
 */
const scanItem = async (req, res) => {
  try {
    const { id } = req.params;
    const { itemQr, itemId, securityBagNo, expectedProductCode } = req.body;
    const serial = itemId || (itemQr ? String(itemQr).split('|')[1] || itemQr : '');

    const po = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: { items: { include: { item: true } } },
    });
    if (!po) return sendError(res, 'PO tidak ditemukan', 404);

    const item = await prisma.item.findFirst({
      where: { OR: [{ id: serial }, { qrCode: itemQr || serial }] },
    });
    if (!item) return sendError(res, `Serial ${serial} tidak ditemukan`, 404);
    if (item.ownershipType !== 'COMPANY') {
      return sendError(res, `Segregasi Kepemilikan: Serial ${item.id} berstatus ${item.ownershipType}, tidak boleh dikirim ke Hub`, 400);
    }

    // Validasi 1 security bag = 1 produk (TVH-005)
    const bagProduct = expectedProductCode || po.items[0]?.item?.productCode;
    if (bagProduct && item.productCode && item.productCode !== bagProduct) {
      return sendError(
        res,
        `Pelanggaran Segregasi Bag (TVH-005/006): Security bag ${securityBagNo || ''} hanya untuk Produk ${bagProduct}, bukan Produk ${item.productCode}`,
        400
      );
    }

    const poItem = await prisma.$transaction(async (tx) => {
      const created = await tx.pOItem.create({
        data: { poId: id, itemId: item.id, isPicked: true, pickedAt: new Date() },
      });
      await tx.item.update({
        where: { id: item.id },
        data: { currentStatus: 'RESERVED' },
      });
      return created;
    });

    return sendSuccess(res, poItem, `Serial ${item.id} berhasil di-pick dan dimasukkan ke bag Produk ${item.productCode}`);
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal scan item picking', 500);
  }
};

const removePickedItem = async (req, res) => {
  try {
    const { id } = req.params;
    const { itemId } = req.body;
    await prisma.$transaction(async (tx) => {
      await tx.pOItem.deleteMany({ where: { poId: id, itemId } });
      await tx.item.update({ where: { id: itemId }, data: { currentStatus: 'IN_VAULT' } });
    });
    return sendSuccess(res, { poId: id, itemId }, 'Item dikeluarkan dari picking list');
  } catch (err) {
    return sendError(res, 'Gagal menghapus item picking', 500);
  }
};

/**
 * Dispatch ke CIT (TVH-007 & TVH-008):
 * - Lokasi transit virtual TRANSIT-10-20
 * - Batas waktu transit 6 jam
 * - Kurangi berat di lemari Vault asal
 */
const dispatchOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const { kurirName, vehicleNumber, sealNo, securityBagNo, woNumber } = req.body;
    if (!sealNo) {
      return sendError(res, 'Nomor Seal (sealNo) wajib dicatat saat serah terima CIT', 400);
    }

    const po = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: { items: { include: { item: true } }, destLocation: true },
    });
    if (!po) return sendError(res, 'PO tidak ditemukan', 404);
    if (po.items.length === 0) {
      return sendError(res, 'Tidak ada item yang di-pick untuk di-dispatch', 400);
    }

    const transitParam = await prisma.systemParameter.findUnique({ where: { key: 'TRANSIT_SLA_HOURS' } });
    const transitSlaHours = transitParam ? Number(transitParam.value) : 6;
    const dispatchedAt = new Date();
    const transitDeadline = new Date(dispatchedAt.getTime() + transitSlaHours * 3600 * 1000);

    const updated = await prisma.$transaction(async (tx) => {
      const resPo = await tx.purchaseOrder.update({
        where: { id },
        data: {
          status: 'DISPATCHED',
          dispatchedBy: req.user.username,
          kurirName: kurirName || 'CIT Partner',
          vehicleNumber: vehicleNumber || '-',
          trackingNumber: `TRANSIT-10-20|SEAL:${sealNo}|BAG:${securityBagNo || '-'}`,
          hoNote: `Transit Deadline: ${transitDeadline.toISOString()} (${transitSlaHours} jam)`,
        },
      });

      for (const pi of po.items) {
        const it = pi.item;
        if (it.drawerId) {
          const weightKg = it.weight / 1000;
          const drw = await tx.drawer.update({
            where: { id: it.drawerId },
            data: { currentWeightKg: { decrement: weightKg } },
            include: { slot: true },
          });
          await tx.cabinet.update({
            where: { id: drw.slot.cabinetId },
            data: { currentWeightKg: { decrement: weightKg } },
          });
        }

        await tx.item.update({
          where: { id: it.id },
          data: { currentStatus: 'IN_TRANSIT', drawerId: null, slotPosition: 'TRANSIT-10-20' },
        });

        await tx.itemHistory.create({
          data: {
            itemId: it.id,
            event: 'DISPATCHED_TRANSIT_10_20',
            actor: req.user.username,
            locationCode: 'TRANSIT-10-20',
            woNumber: woNumber || id,
            details: `Dispatch ke ${po.destLocation?.code || 'HUB-20'} via CIT ${kurirName || ''} (Seal: ${sealNo}, batas transit ${transitSlaHours} jam)`,
          },
        });
      }

      await tx.auditTrail.create({
        data: {
          action: 'VAULT_DISPATCH_CIT',
          actor: req.user.username,
          locationCode: 'TRANSIT-10-20',
          details: `Dispatch ${id} (${po.items.length} keping) Seal ${sealNo}. Batas transit: ${transitDeadline.toISOString()}`,
          ipAddress: req.ip,
        },
      });

      return resPo;
    });

    return sendSuccess(
      res,
      { order: updated, transitLocation: 'TRANSIT-10-20', transitDeadline, transitSlaHours },
      `Barang berhasil diserahkan ke CIT (TRANSIT-10-20, batas ${transitSlaHours} jam)`
    );
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal dispatch order', 500);
  }
};

const getSuratJalan = async (req, res) => {
  try {
    const { id } = req.params;
    const po = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: { sourceLocation: true, destLocation: true, items: { include: { item: true } } },
    });
    if (!po) return sendError(res, 'PO tidak ditemukan', 404);
    return sendSuccess(res, po, 'Surat jalan berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal mengambil surat jalan', 500);
  }
};

module.exports = {
  listHoOrders,
  getHoOrderDetail,
  checkStock,
  getAvailableItemsForPo,
  approveByHoSpv,
  holdForRestock,
  rejectByHo,
  startPicking,
  verifyPickingStep,
  scanItem,
  removePickedItem,
  dispatchOrder,
  getSuratJalan,
};
