const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');

const listOutletOrders = async (req, res) => {
  try {
    const locationId = req.user.locationId;
    const { status, page = 1, limit = 20 } = req.query;
    const where = { ...(req.rlsFilter?.locationId ? { destLocId: req.rlsFilter.locationId } : { destLocId: locationId }) };
    if (status) {
      where.status = { in: status.split(',').map((s) => s.trim()) };
    }

    const [total, orders] = await Promise.all([
      prisma.purchaseOrder.count({ where }),
      prisma.purchaseOrder.findMany({
        where,
        include: {
          sourceLocation: { select: { id: true, code: true, name: true } },
          destLocation: { select: { id: true, code: true, name: true, warehouseCode: true } },
          requestLines: true,
          items: { include: { item: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
    ]);

    return sendSuccess(res, { orders, total, page: Number(page), limit: Number(limit) }, 'Daftar order Hub berhasil diambil');
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal mengambil daftar order Hub', 500);
  }
};

const getOutletOrderDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const po = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        sourceLocation: true,
        destLocation: true,
        requestLines: true,
        items: { include: { item: true } },
      },
    });
    if (!po) return sendError(res, 'Order tidak ditemukan', 404);
    if (req.rlsFilter?.locationId && po.destLocId !== req.rlsFilter.locationId) {
      return sendError(res, 'Akses ditolak (RLS): Order milik Hub lain', 403);
    }
    return sendSuccess(res, po, 'Detail order Hub berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal mengambil detail order Hub', 500);
  }
};

const createDraftOrder = async (req, res) => {
  try {
    const { requestLines = [], notes } = req.body;
    const destLocId = req.user.locationId;
    const vault = await prisma.location.findFirst({ where: { warehouseCode: '10' } });
    if (!vault) return sendError(res, 'Lokasi Vault (10) tidak ditemukan', 404);

    if (requestLines.length === 0) {
      return sendError(res, 'Minimal 1 baris permintaan stok wajib diisi', 400);
    }

    // 1 WO/Order = 1 Produk check
    const products = new Set(requestLines.map((l) => String(l.productCode || l.goldBrand || '').charAt(0).toUpperCase()));
    if (products.size > 1) {
      return sendError(res, 'Pelanggaran segregasi: 1 Permintaan Transfer hanya boleh berisi 1 Produk (A/B/C)', 400);
    }

    const prefix = `PO-${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}-`;
    const latest = await prisma.purchaseOrder.findFirst({
      where: { id: { startsWith: prefix } },
      orderBy: { id: 'desc' },
    });
    const seq = latest ? parseInt(latest.id.split('-').pop(), 10) + 1 : 1;
    const id = `${prefix}${String(seq).padStart(4, '0')}`;

    const created = await prisma.purchaseOrder.create({
      data: {
        id,
        sourceLocId: vault.id,
        destLocId,
        status: 'DRAFT',
        requestedBy: req.user.username,
        notes: notes || null,
        requestLines: {
          create: requestLines.map((l) => ({
            goldBrand: l.productCode || l.goldBrand,
            weightGrams: Number(l.weightGrams),
            qtyRequested: parseInt(l.qtyRequested, 10),
            notes: l.notes || null,
          })),
        },
      },
      include: { requestLines: true },
    });

    return sendSuccess(res, created, `Draft permintaan transfer ${id} berhasil dibuat`, 201);
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal membuat draft order Hub', 500);
  }
};

const updateDraftOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;
    const updated = await prisma.purchaseOrder.update({ where: { id }, data: { notes } });
    return sendSuccess(res, updated, 'Draft order diperbarui');
  } catch (err) {
    return sendError(res, 'Gagal memperbarui draft order', 500);
  }
};

const deleteDraftOrder = async (req, res) => {
  try {
    const { id } = req.params;
    await prisma.purchaseOrder.delete({ where: { id } });
    return sendSuccess(res, null, 'Draft order dihapus');
  } catch (err) {
    return sendError(res, 'Gagal menghapus draft order', 500);
  }
};

const submitToOutletSpv = async (req, res) => {
  try {
    const { id } = req.params;
    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'PENDING_OUTLET_SPV' },
    });
    return sendSuccess(res, updated, 'Order diajukan ke Kepala/Supervisor Hub');
  } catch (err) {
    return sendError(res, 'Gagal mengajukan order', 500);
  }
};

const approveByOutletSpv = async (req, res) => {
  try {
    const { id } = req.params;
    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'SUBMITTED_TO_HO', outletApprovedBy: req.user.username },
    });
    return sendSuccess(res, updated, 'Order disahkan Hub dan dikirim ke Vault');
  } catch (err) {
    return sendError(res, 'Gagal menyetujui order Hub', 500);
  }
};

const rejectByOutletSpv = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'REJECTED', notes: reason || 'Ditolak Hub' },
    });
    return sendSuccess(res, updated, 'Order ditolak');
  } catch (err) {
    return sendError(res, 'Gagal menolak order', 500);
  }
};

/**
 * Penerimaan Barang dari Vault di Hub (TVH-009 & TVH-010):
 * - Verifikasi seal & dual control (2 petugas Hub berbeda)
 * - Masuk ke 20-R1x (Receiving Hub sesuai produk) status RECEIVED_UNTAGGED
 */
const receiveOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      sealNo,
      sealBroken = false,
      executor1Id,
      executor2Id,
      receivedItemIds = [],
      incidentNotes,
    } = req.body;

    if (executor1Id && executor2Id && executor1Id === executor2Id && req.user.role !== 'SUPER_ADMIN') {
      return sendError(res, 'Pelanggaran Dual Control: Penerimaan di Hub wajib 2 petugas berbeda', 400);
    }

    const po = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: { items: { include: { item: true } }, destLocation: true },
    });
    if (!po) return sendError(res, 'Order tidak ditemukan', 404);
    if (req.rlsFilter?.locationId && po.destLocId !== req.rlsFilter.locationId) {
      return sendError(res, 'Akses ditolak (RLS): Order milik Hub lain', 403);
    }

    const warehouseCode = po.destLocation?.warehouseCode || '20';
    const expectedIds = po.items.map((pi) => pi.itemId);
    const actualIds = receivedItemIds.length > 0 ? receivedItemIds : expectedIds;
    const missingIds = expectedIds.filter((eid) => !actualIds.includes(eid));

    const result = await prisma.$transaction(async (tx) => {
      const updatedPo = await tx.purchaseOrder.update({
        where: { id },
        data: {
          status: 'RECEIVED',
          receivedBy: req.user.username,
          partialDispatchNote: sealBroken || missingIds.length > 0
            ? `INSIDEN SEAL/SELISIH: ${incidentNotes || ''} | Hilang: ${missingIds.join(', ')}`
            : null,
        },
      });

      for (const itemId of actualIds) {
        const pi = po.items.find((x) => x.itemId === itemId);
        if (!pi) continue;
        const prodCode = pi.item.productCode || 'A';
        const rcvDrawer = await tx.drawer.findFirst({
          where: {
            slot: { cabinet: { locationId: po.destLocId, zoneType: 'RECEIVING', lockedProduct: prodCode } },
          },
        });

        await tx.item.update({
          where: { id: itemId },
          data: {
            currentStatus: 'RECEIVED_UNTAGGED',
            qcStatus: 'PENDING',
            drawerId: rcvDrawer?.id || null,
            slotPosition: rcvDrawer?.code || `${warehouseCode}-R1${prodCode}`,
          },
        });

        await tx.itemHistory.create({
          data: {
            itemId,
            event: 'HUB_RECEIVED_FROM_VAULT',
            actor: req.user.username,
            locationCode: rcvDrawer?.code || `${warehouseCode}-R1${prodCode}`,
            woNumber: id,
            details: `Diterima di Receiving Hub (Seal: ${sealNo || '-'}) - Menunggu Tagging RFID & QC Hub`,
          },
        });
      }

      if (missingIds.length > 0 || sealBroken) {
        await tx.item.updateMany({
          where: { id: { in: missingIds } },
          data: { currentStatus: 'MISSING' },
        });
        await tx.auditTrail.create({
          data: {
            action: 'HUB_RECEIPT_INCIDENT',
            actor: req.user.username,
            locationCode: po.destLocation?.code || 'HUB-20',
            details: `Insiden penerimaan ${id}: SealRusak=${sealBroken}, Missing=${missingIds.join(', ')}. ${incidentNotes || ''}`,
            ipAddress: req.ip,
          },
        });
      }

      return { order: updatedPo, receivedCount: actualIds.length, missingIds };
    });

    return sendSuccess(res, result, `Penerimaan Hub selesai (${result.receivedCount} keping di 20-R1x)`);
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal memproses penerimaan barang di Hub', 500);
  }
};

/**
 * Pairing Tag RFID Hub (TQH-001 & TQH-002):
 * - Relasi ketat 1 Serial : 1 QR : 1 EPC dari RfidTagPool milik Hub ini
 */
const pairItemRfid = async (req, res) => {
  try {
    const { itemId, epc } = req.body;
    if (!itemId || !epc) {
      return sendError(res, 'itemId dan epc (RFID tag) wajib diisi', 400);
    }

    const locationId = req.user.locationId;
    const [item, tag] = await Promise.all([
      prisma.item.findUnique({ where: { id: itemId } }),
      prisma.rfidTagPool.findUnique({ where: { epc: String(epc).trim().toUpperCase() } }),
    ]);

    if (!item) return sendError(res, `Serial ${itemId} tidak ditemukan`, 404);
    if (!tag) return sendError(res, `Tag RFID EPC ${epc} tidak terdaftar di RfidTagPool`, 404);
    if (tag.locationId !== locationId && req.user.role !== 'SUPER_ADMIN') {
      return sendError(res, `Tag RFID ${epc} bukan milik Hub ini (MD-007)`, 403);
    }
    if (tag.status !== 'AVAILABLE') {
      return sendError(
        res,
        `Tag RFID ${epc} sudah berstatus ${tag.status} (pemilik: ${tag.assignedItemId || '-'}) dan tidak dapat dipakai ulang (TQH-002)`,
        409
      );
    }

    const taggingDrawer = item.productCode
      ? await prisma.drawer.findFirst({
          where: {
            slot: { cabinet: { locationId, zoneType: 'TAGGING_QC', lockedProduct: item.productCode } },
          },
        })
      : null;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.rfidTagPool.update({
        where: { id: tag.id },
        data: { status: 'ASSIGNED', assignedItemId: item.id, assignedAt: new Date() },
      });

      const resItem = await tx.item.update({
        where: { id: item.id },
        data: {
          rfidTag: tag.epc,
          currentStatus: 'TAGGED',
          qcStatus: 'TAGGED',
          drawerId: taggingDrawer?.id || item.drawerId,
          slotPosition: taggingDrawer?.code || item.slotPosition,
        },
      });

      await tx.itemHistory.create({
        data: {
          itemId: item.id,
          event: 'HUB_RFID_PAIRED',
          actor: req.user.username,
          locationCode: taggingDrawer?.code || '20-T1',
          details: `Pairing 1:1:1 -> Serial ${item.id} | QR ${item.qrHash || '-'} | EPC ${tag.epc}`,
        },
      });

      return resItem;
    });

    return sendSuccess(res, updated, `Tag RFID ${tag.epc} berhasil di-pairing ke ${item.id}`);
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal melakukan pairing RFID', 500);
  }
};

/**
 * QC Hub (TQH-003 & TQH-004):
 * - PASSED -> 20-S1x (Staging Hub)
 * - DEFECT -> 20-Q1x (Quarantine Hub) -> wajib retur ke Vault via WO-RTV
 */
const inspectHubItemQc = async (req, res) => {
  try {
    const { itemId, actualWeight, actualPurity } = req.body;
    if (!itemId || actualWeight === undefined || !actualPurity) {
      return sendError(res, 'itemId, actualWeight, dan actualPurity wajib diisi', 400);
    }

    const item = await prisma.item.findUnique({ where: { id: itemId }, include: { sku: true } });
    if (!item) return sendError(res, `Serial ${itemId} tidak ditemukan`, 404);
    if (!item.rfidTag) {
      return sendError(res, `Serial ${itemId} belum di-pairing tag RFID`, 400);
    }

    const weightNum = parseFloat(actualWeight);
    const purityNum = parseFloat(String(actualPurity).replace(',', '.'));
    const tolerance = item.sku?.weightTolerance ?? (item.weight <= 100 ? 0.01 : 0.05);
    const isPassed = Math.abs(weightNum - item.weight) <= tolerance + 1e-9 && purityNum >= 999.9;

    const targetZone = isPassed ? 'STAGING' : 'QUARANTINE';
    const targetDrawer = item.productCode
      ? await prisma.drawer.findFirst({
          where: {
            slot: { cabinet: { locationId: req.user.locationId, zoneType: targetZone, lockedProduct: item.productCode } },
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
          ownershipType: isPassed ? item.ownershipType : 'VENDOR_DEFECT',
          currentStatus: isPassed ? 'PASSED_STAGING' : 'QUARANTINE',
          drawerId: targetDrawer?.id || item.drawerId,
          slotPosition: targetDrawer?.code || item.slotPosition,
        },
      });

      await tx.itemHistory.create({
        data: {
          itemId: item.id,
          event: isPassed ? 'HUB_QC_PASSED' : 'HUB_QC_DEFECT',
          actor: req.user.username,
          locationCode: targetDrawer?.code || '20-T1',
          details: isPassed
            ? `QC Hub PASSED (${weightNum}g, ${actualPurity}) -> Staging Hub`
            : `QC Hub DEFECT (${weightNum}g, ${actualPurity}) -> Quarantine Hub (usulan WO-RTV ke Vault)`,
        },
      });

      return resItem;
    });

    return sendSuccess(
      res,
      { item: updated, qcResult: isPassed ? 'PASSED' : 'DEFECT', suggestRtv: !isPassed },
      isPassed ? 'QC Hub PASSED -> Staging Hub' : 'QC Hub DEFECT -> Quarantine Hub (siap WO-RTV ke Vault)'
    );
  } catch (err) {
    return sendError(res, 'Gagal memproses QC Hub', 500);
  }
};

/**
 * Putaway Hub (TQH-005): 20-S1x -> 20-H1x (Brankas Stok Hub)
 */
const putAwayHubItem = async (req, res) => {
  try {
    const { itemId, drawerCode, woNumber } = req.body;
    if (!itemId || !drawerCode) {
      return sendError(res, 'itemId dan drawerCode tujuan wajib diisi', 400);
    }

    const [item, drawer] = await Promise.all([
      prisma.item.findUnique({ where: { id: itemId } }),
      prisma.drawer.findFirst({
        where: { OR: [{ code: drawerCode }, { unotekCode: drawerCode }] },
        include: { slot: { include: { cabinet: true } } },
      }),
    ]);

    if (!item) return sendError(res, 'Serial tidak ditemukan', 404);
    if (!drawer) return sendError(res, 'Lokasi bin Hub tidak ditemukan', 404);
    if (drawer.isFrozen || drawer.slot.cabinet.isFrozen) {
      return sendError(res, `Lokasi ${drawer.code} sedang di-FREEZE`, 400);
    }
    if (item.qcStatus !== 'PASSED') {
      return sendError(res, `Serial ${item.id} belum lulus QC Hub`, 400);
    }
    if (drawer.lockedProduct && item.productCode && drawer.lockedProduct !== item.productCode) {
      return sendError(res, `Konflik produk: Serial Produk ${item.productCode} dilarang masuk lemari Produk ${drawer.lockedProduct}`, 400);
    }

    const addKg = item.weight / 1000;
    const updated = await prisma.$transaction(async (tx) => {
      const resItem = await tx.item.update({
        where: { id: item.id },
        data: { currentStatus: 'IN_HUB', drawerId: drawer.id, slotPosition: drawer.code },
      });

      await tx.drawer.update({ where: { id: drawer.id }, data: { currentWeightKg: { increment: addKg } } });
      await tx.cabinet.update({ where: { id: drawer.slot.cabinetId }, data: { currentWeightKg: { increment: addKg } } });

      await tx.itemHistory.create({
        data: {
          itemId: item.id,
          event: 'HUB_PUTAWAY',
          actor: req.user.username,
          locationCode: drawer.code,
          woNumber: woNumber || null,
          details: `Putaway Hub ke ${drawer.code}`,
        },
      });
      return resItem;
    });

    return sendSuccess(res, updated, `Serial ${item.id} tersimpan di ${drawer.code}`);
  } catch (err) {
    return sendError(res, 'Gagal melakukan putaway Hub', 500);
  }
};

const getOutletDrawers = async (req, res) => {
  try {
    const drawers = await prisma.drawer.findMany({
      where: { slot: { cabinet: { locationId: req.user.locationId } } },
      include: { slot: { include: { cabinet: true } } },
      orderBy: { code: 'asc' },
    });
    return sendSuccess(res, drawers, 'Daftar laci/bin Hub berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal mengambil daftar bin Hub', 500);
  }
};

module.exports = {
  listOutletOrders,
  getOutletOrderDetail,
  createDraftOrder,
  submitToOutletSpv,
  approveByOutletSpv,
  rejectByOutletSpv,
  receiveOrder,
  updateDraftOrder,
  deleteDraftOrder,
  getOutletDrawers,
  pairItemRfid,
  inspectHubItemQc,
  putAwayHubItem,
};
