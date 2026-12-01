const crypto = require('crypto');
const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');

const getOutboundOrders = async (req, res) => {
  try {
    const locationId = req.user.locationId;
    const [sales, workOrders] = await Promise.all([
      prisma.customerSale.findMany({
        where: { outletLocationId: locationId },
        include: { item: true },
        orderBy: { soldAt: 'desc' },
        take: 50,
      }),
      prisma.workOrder.findMany({
        where: {
          locationId,
          woType: { in: ['WO_RCH', 'WO_ISH', 'WO_INT', 'WO_RTV'] },
        },
        include: { items: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    return sendSuccess(res, { sales, workOrders }, 'Daftar transaksi Hub berhasil diambil');
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal mengambil daftar transaksi Hub', 500);
  }
};

const getAvailableOutletItems = async (req, res) => {
  try {
    const locationId = req.user.locationId;
    const { ownershipType, productCode, forSale } = req.query;

    const where = {
      drawer: { slot: { cabinet: { locationId } } },
      currentStatus: { in: ['IN_HUB', 'IN_OUTLET'] },
    };

    if (forSale === 'true') {
      where.ownershipType = 'COMPANY';
      where.qcStatus = 'PASSED';
    } else if (ownershipType) {
      where.ownershipType = ownershipType;
    }

    if (productCode) {
      where.productCode = productCode.toUpperCase();
    }

    const items = await prisma.item.findMany({
      where,
      include: { drawer: { include: { slot: { include: { cabinet: true } } } } },
      orderBy: { createdAt: 'asc' },
    });

    return sendSuccess(res, items, 'Daftar stok tersedia di Hub berhasil diambil');
  } catch (err) {
    return sendError(res, 'Gagal mengambil stok tersedia Hub', 500);
  }
};

/**
 * WO-RCH: Penerimaan dari Nasabah (CIH-001..CIH-006)
 * - BUYBACK -> COMPANY -> 20-S1x (Cek konflik serial aktif/hilang)
 * - PAWN (Gadai) -> PAWN -> 20-G1x (Wajib sbgNumber)
 * - CUSTODY (Titipan) -> CUSTODY -> 20-N1x (Wajib custodyNumber)
 * - Ditolak QC -> dikembalikan ke nasabah, RFID dilepas (RELEASED)
 */
const createCustomerInboundRch = async (req, res) => {
  try {
    const {
      transactionType, // 'BUYBACK' | 'PAWN' | 'CUSTODY'
      serialNumber,
      productCode: rawProduct,
      skuCode,
      epc,
      actualWeight,
      actualPurity,
      cifNumber,
      sbgNumber,
      custodyNumber,
      qcPassed = true,
      woNumber,
      rejectionReason,
    } = req.body;

    const locationId = req.user.locationId;
    const txType = String(transactionType || '').toUpperCase();
    if (!['BUYBACK', 'PAWN', 'CUSTODY'].includes(txType)) {
      return sendError(res, 'transactionType wajib BUYBACK, PAWN, atau CUSTODY', 400);
    }

    const productCode = String(rawProduct || '').toUpperCase();
    if (!['A', 'B', 'C'].includes(productCode)) {
      return sendError(res, 'Produk tidak terdaftar (CIH-006): Hanya Produk A, B, atau C yang dapat diproses', 400);
    }

    if (!serialNumber || !skuCode || !cifNumber) {
      return sendError(res, 'serialNumber, skuCode, dan cifNumber nasabah wajib diisi', 400);
    }
    if (txType === 'PAWN' && !sbgNumber) {
      return sendError(res, 'Nomor SBG (sbgNumber) wajib diisi untuk Agunan Gadai (CIH-004)', 400);
    }
    if (txType === 'CUSTODY' && !custodyNumber) {
      return sendError(res, 'Nomor Akad Titipan (custodyNumber) wajib diisi untuk Titipan Nasabah (CIH-005)', 400);
    }

    const serialId = String(serialNumber).trim().toUpperCase();
    const existingItem = await prisma.item.findUnique({ where: { id: serialId } });

    // Buyback Serial Conflict Check (CIH-003)
    if (txType === 'BUYBACK' && existingItem) {
      const conflictStatuses = ['IN_VAULT', 'IN_HO', 'IN_HUB', 'IN_OUTLET', 'IN_TRANSIT', 'RESERVED', 'ALLOCATED_PO', 'MISSING'];
      if (conflictStatuses.includes(existingItem.currentStatus)) {
        await prisma.auditTrail.create({
          data: {
            action: 'SECURITY_VIOLATION_SERIAL_CONFLICT',
            actor: req.user.username,
            locationCode: req.user.location?.code || 'HUB-20',
            details: `Konflik Serial Buyback (CIH-003): Serial ${serialId} masih berstatus ${existingItem.currentStatus} di sistem!`,
            ipAddress: req.ip,
          },
        });
        return sendError(
          res,
          `Transaksi Buyback Diblokir (CIH-003): Serial ${serialId} masih tercatat berstatus ${existingItem.currentStatus} di sistem perusahaan`,
          409
        );
      }
    }

    // Jika gagal QC/penaksiran (CIH-002): kembalikan ke nasabah, tidak masuk stok/karantina, RFID RELEASED
    if (!qcPassed) {
      if (epc) {
        await prisma.rfidTagPool.updateMany({
          where: { epc, locationId },
          data: { status: 'RELEASED', assignedItemId: null, releasedAt: new Date() },
        });
      }
      await prisma.auditTrail.create({
        data: {
          action: 'RCH_REJECTED_RETURNED_TO_CUSTOMER',
          actor: req.user.username,
          locationCode: req.user.location?.code || 'HUB-20',
          details: `Penerimaan ${txType} serial ${serialId} ditolak QC (${rejectionReason || 'kadar/berat tidak sesuai'}) dan dikembalikan ke nasabah.`,
          ipAddress: req.ip,
        },
      });
      return sendSuccess(
        res,
        { accepted: false, serialNumber: serialId, status: 'RETURNED_TO_CUSTOMER', rejectionReason },
        `Barang ${serialId} ditolak dan dikembalikan ke nasabah (Berita Acara Penolakan)`
      );
    }

    const sku = await prisma.skuMaster.findUnique({ where: { code: skuCode } });
    if (!sku || sku.productCode !== productCode) {
      return sendError(res, `SKU ${skuCode} tidak valid untuk Produk ${productCode}`, 400);
    }

    const ownershipMap = { BUYBACK: 'COMPANY', PAWN: 'PAWN', CUSTODY: 'CUSTODY' };
    const zoneTypeMap = { BUYBACK: 'STAGING', PAWN: 'PAWN_COLLATERAL', CUSTODY: 'CUSTODY' };
    const statusMap = { BUYBACK: 'PASSED_STAGING', PAWN: 'IN_HUB', CUSTODY: 'IN_HUB' };

    const targetDrawer = await prisma.drawer.findFirst({
      where: {
        slot: { cabinet: { locationId, zoneType: zoneTypeMap[txType], lockedProduct: productCode } },
      },
      include: { slot: { include: { cabinet: true } } },
    });
    if (!targetDrawer) {
      return sendError(res, `Lokasi zona ${zoneTypeMap[txType]} Produk ${productCode} tidak ditemukan di Hub ini`, 404);
    }

    const result = await prisma.$transaction(async (tx) => {
      if (epc) {
        const tag = await tx.rfidTagPool.findUnique({ where: { epc } });
        if (!tag || tag.locationId !== locationId || tag.status !== 'AVAILABLE') {
          throw new Error(`Tag RFID ${epc} tidak tersedia untuk Hub ini`);
        }
      }

      const qrHash = crypto
        .createHash('sha256')
        .update(`${serialId}|${skuCode}|${productCode}|${sku.nominalWeight}|999.9`)
        .digest('hex')
        .slice(0, 16)
        .toUpperCase();

      const itemData = {
        qrCode: existingItem?.qrCode || `QR|${serialId}|${skuCode}|${productCode}|${sku.nominalWeight}|999.9|${qrHash}`,
        qrHash: existingItem?.qrHash || qrHash,
        rfidTag: epc || existingItem?.rfidTag || null,
        productCode,
        skuCode,
        brand: sku.name,
        weight: sku.nominalWeight,
        actualWeight: actualWeight ? Number(actualWeight) : sku.nominalWeight,
        purity: '999.9',
        actualPurity: actualPurity ? String(actualPurity) : '999.9',
        ownershipType: ownershipMap[txType],
        qcStatus: 'PASSED',
        sbgNumber: txType === 'PAWN' ? sbgNumber : null,
        custodyNumber: txType === 'CUSTODY' ? custodyNumber : null,
        cifNumber,
        currentStatus: statusMap[txType],
        drawerId: targetDrawer.id,
        slotPosition: targetDrawer.code,
        notes: `WO-RCH ${txType} CIF ${cifNumber}`,
      };

      const savedItem = existingItem
        ? await tx.item.update({ where: { id: serialId }, data: itemData })
        : await tx.item.create({ data: { id: serialId, ...itemData } });

      if (epc) {
        await tx.rfidTagPool.update({
          where: { epc },
          data: { status: 'ASSIGNED', assignedItemId: savedItem.id, assignedAt: new Date() },
        });
      }

      const addKg = sku.nominalWeight / 1000;
      await tx.drawer.update({ where: { id: targetDrawer.id }, data: { currentWeightKg: { increment: addKg } } });
      await tx.cabinet.update({ where: { id: targetDrawer.slot.cabinetId }, data: { currentWeightKg: { increment: addKg } } });

      await tx.itemHistory.create({
        data: {
          itemId: savedItem.id,
          event: `HUB_RCH_${txType}`,
          actor: req.user.username,
          locationCode: targetDrawer.code,
          woNumber: woNumber || null,
          details: `Penerimaan nasabah (${txType}) CIF ${cifNumber} disimpan di ${targetDrawer.code}`,
        },
      });

      return savedItem;
    });

    return sendSuccess(res, result, `Penerimaan ${txType} serial ${serialId} berhasil disimpan ke ${targetDrawer.code}`, 201);
  } catch (err) {
    if (err.message?.includes('Tag RFID')) return sendError(res, err.message, 400);
    console.error(err);
    return sendError(res, 'Gagal memproses penerimaan dari nasabah (WO-RCH)', 500);
  }
};

/**
 * WO-ISH: Penyerahan ke Nasabah (OBH-001..OBH-004)
 * - SALE: hanya COMPANY & PASSED (memblokir PAWN, CUSTODY, VENDOR_DEFECT, QUARANTINE)
 * - PAWN_REDEMPTION: hanya PAWN (wajib sbgPaid === true)
 * - CUSTODY_RELEASE: hanya CUSTODY
 */
const handoverToCustomerIsh = async (req, res) => {
  try {
    const {
      handoverType = 'SALE', // 'SALE' | 'PAWN_REDEMPTION' | 'CUSTODY_RELEASE'
      itemId,
      invoiceNumber,
      customerName,
      customerNik,
      customerPhone,
      salePrice = 0,
      sbgPaid = false,
      woNumber,
    } = req.body;

    if (!itemId || !customerName) {
      return sendError(res, 'itemId dan customerName wajib diisi', 400);
    }

    const item = await prisma.item.findUnique({
      where: { id: itemId },
      include: { drawer: { include: { slot: true } } },
    });
    if (!item) return sendError(res, `Serial ${itemId} tidak ditemukan`, 404);

    const hType = String(handoverType).toUpperCase();

    // Validasi Segregasi Kepemilikan (OBH-004)
    if (hType === 'SALE') {
      if (item.ownershipType !== 'COMPANY' || item.currentStatus === 'QUARANTINE' || item.qcStatus === 'DEFECT') {
        await prisma.auditTrail.create({
          data: {
            action: 'SECURITY_VIOLATION_NON_SALEABLE',
            actor: req.user.username,
            locationCode: req.user.location?.code || 'HUB-20',
            details: `Upaya penjualan (OBH-004) barang non-jual ${item.id} (${item.ownershipType} / ${item.currentStatus}) diblokir.`,
            ipAddress: req.ip,
          },
        });
        return sendError(
          res,
          `Penjualan Diblokir (OBH-004): Serial ${item.id} berstatus ${item.ownershipType}/${item.currentStatus} dan tidak dapat dijual`,
          403
        );
      }
    } else if (hType === 'PAWN_REDEMPTION') {
      if (item.ownershipType !== 'PAWN') {
        return sendError(res, `Serial ${item.id} bukan Agunan Gadai`, 400);
      }
      if (!sbgPaid) {
        return sendError(res, `Penebusan Gadai Diblokir (OBH-002): Status SBG ${item.sbgNumber || ''} belum Lunas`, 400);
      }
    } else if (hType === 'CUSTODY_RELEASE') {
      if (item.ownershipType !== 'CUSTODY') {
        return sendError(res, `Serial ${item.id} bukan Titipan Nasabah`, 400);
      }
    } else {
      return sendError(res, 'handoverType wajib SALE, PAWN_REDEMPTION, atau CUSTODY_RELEASE', 400);
    }

    const nextStatus = hType === 'SALE' ? 'SOLD' : 'RETURNED_TO_CUSTOMER';

    const result = await prisma.$transaction(async (tx) => {
      if (item.drawerId) {
        const subKg = item.weight / 1000;
        await tx.drawer.update({ where: { id: item.drawerId }, data: { currentWeightKg: { decrement: subKg } } });
        if (item.drawer?.slot?.cabinetId) {
          await tx.cabinet.update({ where: { id: item.drawer.slot.cabinetId }, data: { currentWeightKg: { decrement: subKg } } });
        }
      }

      if (item.rfidTag) {
        await tx.rfidTagPool.updateMany({
          where: { epc: item.rfidTag },
          data: { status: 'RELEASED', assignedItemId: null, releasedAt: new Date() },
        });
      }

      const updatedItem = await tx.item.update({
        where: { id: item.id },
        data: { currentStatus: nextStatus, drawerId: null, rfidTag: null },
      });

      let saleRecord = null;
      if (hType === 'SALE') {
        const inv = invoiceNumber || `SO-${Date.now()}`;
        saleRecord = await tx.customerSale.create({
          data: {
            invoiceNumber: inv,
            itemId: item.id,
            outletLocationId: req.user.locationId,
            customerName,
            customerNik: customerNik || '-',
            customerPhone: customerPhone || null,
            salePrice: Number(salePrice),
            totalWeight: item.weight,
            soldBy: req.user.username,
          },
        });
      }

      await tx.itemHistory.create({
        data: {
          itemId: item.id,
          event: `HUB_ISH_${hType}`,
          actor: req.user.username,
          locationCode: 'NASABAH',
          woNumber: woNumber || null,
          details: `Penyerahan ke nasabah ${customerName} (${hType})`,
        },
      });

      return { item: updatedItem, sale: saleRecord };
    });

    return sendSuccess(res, result, `Penyerahan ${hType} untuk ${item.id} berhasil diproses`);
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal memproses penyerahan ke nasabah (WO-ISH)', 500);
  }
};

// Alias kompatibilitas route lama /customer-sale
const createCustomerSale = async (req, res) => {
  req.body.handoverType = req.body.handoverType || 'SALE';
  return handoverToCustomerIsh(req, res);
};

/**
 * WO-INT Hub: Opening / EOD Display & Perpindahan Internal (IMH-001..004)
 */
const createInternalMutation = async (req, res) => {
  try {
    const { itemId, destDrawerCode, woNumber } = req.body;
    if (!itemId || !destDrawerCode) {
      return sendError(res, 'itemId dan destDrawerCode wajib diisi', 400);
    }

    if (woNumber) {
      const wo = await prisma.workOrder.findUnique({ where: { woNumber } });
      if (!wo || !['APPROVED', 'IN_EXECUTION'].includes(wo.status)) {
        return sendError(res, `WO-INT ${woNumber} tidak valid atau belum APPROVED`, 400);
      }
    }

    const [item, destDrawer] = await Promise.all([
      prisma.item.findUnique({ where: { id: itemId }, include: { drawer: { include: { slot: true } } } }),
      prisma.drawer.findFirst({
        where: { OR: [{ code: destDrawerCode }, { unotekCode: destDrawerCode }] },
        include: { slot: { include: { cabinet: true } } },
      }),
    ]);

    if (!item) return sendError(res, 'Serial tidak ditemukan', 404);
    if (!destDrawer) return sendError(res, 'Lokasi tujuan tidak ditemukan', 404);
    if (destDrawer.isFrozen || destDrawer.slot.cabinet.isFrozen) {
      return sendError(res, `Lokasi ${destDrawer.code} sedang di-FREEZE`, 400);
    }
    if (destDrawer.lockedProduct && item.productCode && destDrawer.lockedProduct !== item.productCode) {
      return sendError(
        res,
        `Konflik Produk (IMH-004): Serial Produk ${item.productCode} dilarang dipindahkan ke lemari Produk ${destDrawer.lockedProduct}`,
        400
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const weightKg = item.weight / 1000;
      if (item.drawerId) {
        await tx.drawer.update({ where: { id: item.drawerId }, data: { currentWeightKg: { decrement: weightKg } } });
        if (item.drawer?.slot?.cabinetId) {
          await tx.cabinet.update({ where: { id: item.drawer.slot.cabinetId }, data: { currentWeightKg: { decrement: weightKg } } });
        }
      }
      await tx.drawer.update({ where: { id: destDrawer.id }, data: { currentWeightKg: { increment: weightKg } } });
      await tx.cabinet.update({ where: { id: destDrawer.slot.cabinetId }, data: { currentWeightKg: { increment: weightKg } } });

      const resItem = await tx.item.update({
        where: { id: item.id },
        data: { drawerId: destDrawer.id, slotPosition: destDrawer.code },
      });

      await tx.itemHistory.create({
        data: {
          itemId: item.id,
          event: 'HUB_INTERNAL_MOVE',
          actor: req.user.username,
          locationCode: destDrawer.code,
          woNumber: woNumber || null,
          details: `Mutasi internal Hub ke ${destDrawer.code}`,
        },
      });
      return resItem;
    });

    return sendSuccess(res, updated, `Serial ${item.id} dipindahkan ke ${destDrawer.code}`);
  } catch (err) {
    return sendError(res, 'Gagal melakukan mutasi internal Hub', 500);
  }
};

/**
 * Rekonsiliasi EOD Display vs Brankas (IMH-002 & IMH-003)
 */
const reconcileEodDisplay = async (req, res) => {
  try {
    const { scannedEpcs = [] } = req.body;
    const locationId = req.user.locationId;

    const displayItems = await prisma.item.findMany({
      where: {
        drawer: { slot: { cabinet: { locationId, zoneType: 'DISPLAY' } } },
        currentStatus: { in: ['IN_HUB', 'IN_OUTLET'] },
      },
      select: { id: true, rfidTag: true, productCode: true, weight: true },
    });

    const scannedSet = new Set(scannedEpcs.map((e) => String(e).trim().toUpperCase()));
    const missingItems = displayItems.filter((it) => !it.rfidTag || !scannedSet.has(it.rfidTag));

    if (missingItems.length > 0) {
      await prisma.auditTrail.create({
        data: {
          action: 'HUB_EOD_VARIANCE_ALERT',
          actor: req.user.username,
          locationCode: req.user.location?.code || 'HUB-20',
          details: `Selisih EOD Display (IMH-003): ${missingItems.length} keping tidak terbaca (${missingItems.map((m) => m.id).join(', ')})`,
          ipAddress: req.ip,
        },
      });
      return sendError(
        res,
        `EOD Variance Terdeteksi (IMH-003): ${missingItems.length} keping di display tidak terbaca reader RFID. Wajib investigasi sebelum tutup hari.`,
        400,
        { missingItems }
      );
    }

    return sendSuccess(
      res,
      { expectedCount: displayItems.length, scannedCount: displayItems.length, status: 'MATCH' },
      'Rekonsiliasi EOD Display 100% cocok'
    );
  } catch (err) {
    return sendError(res, 'Gagal rekonsiliasi EOD', 500);
  }
};

/**
 * WO-RTV: Retur Hub ke Vault (THV-001..THV-007)
 * - Hanya COMPANY (atau VENDOR_DEFECT di 20-Q1x); melarang keras PAWN & CUSTODY
 * - Otomatis melepas tag RFID (RELEASED) dan mengosongkan rfidTag pada Item
 */
const createReturnToVaultRtv = async (req, res) => {
  try {
    const { itemIds = [], productCode: rawProduct, sealNo, securityBagNo, woNumber, reason } = req.body;
    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      return sendError(res, 'itemIds wajib diisi minimal 1 keping', 400);
    }

    const items = await prisma.item.findMany({
      where: { id: { in: itemIds } },
      include: { drawer: { include: { slot: true } } },
    });
    if (items.length !== itemIds.length) {
      return sendError(res, 'Sebagian serial tidak ditemukan', 404);
    }

    const productCode = rawProduct ? String(rawProduct).toUpperCase() : items[0].productCode;
    for (const it of items) {
      if (it.productCode && it.productCode !== productCode) {
        return sendError(res, `Pelanggaran segregasi: 1 WO-RTV = 1 Produk (${it.id} adalah Produk ${it.productCode})`, 400);
      }
      if (it.ownershipType === 'PAWN' || it.ownershipType === 'CUSTODY') {
        return sendError(
          res,
          `Segregasi Kepemilikan (THV-002): Serial ${it.id} (${it.ownershipType}) dilarang dikirim kembali ke Vault`,
          403
        );
      }
    }

    const releasedEpcs = [];
    await prisma.$transaction(async (tx) => {
      for (const it of items) {
        if (it.drawerId) {
          const subKg = it.weight / 1000;
          await tx.drawer.update({ where: { id: it.drawerId }, data: { currentWeightKg: { decrement: subKg } } });
          if (it.drawer?.slot?.cabinetId) {
            await tx.cabinet.update({ where: { id: it.drawer.slot.cabinetId }, data: { currentWeightKg: { decrement: subKg } } });
          }
        }

        if (it.rfidTag) {
          releasedEpcs.push(it.rfidTag);
          await tx.rfidTagPool.updateMany({
            where: { epc: it.rfidTag },
            data: { status: 'RELEASED', assignedItemId: null, releasedAt: new Date() },
          });
        }

        await tx.item.update({
          where: { id: it.id },
          data: {
            currentStatus: 'IN_TRANSIT',
            rfidTag: null, // Tag RFID dilepas saat kembali ke Vault (THV-004)
            drawerId: null,
            slotPosition: 'TRANSIT-20-10',
          },
        });

        await tx.itemHistory.create({
          data: {
            itemId: it.id,
            event: 'HUB_RTV_DISPATCHED',
            actor: req.user.username,
            locationCode: 'TRANSIT-20-10',
            woNumber: woNumber || null,
            details: `Retur ke Vault (WO-RTV, Bag: ${securityBagNo || '-'}, Seal: ${sealNo || '-'}). RFID dilepas (RELEASED). Alasan: ${reason || '-'}`,
          },
        });
      }

      await tx.auditTrail.create({
        data: {
          action: 'HUB_RTV_DISPATCHED',
          actor: req.user.username,
          locationCode: 'TRANSIT-20-10',
          details: `WO-RTV ${woNumber || ''} mengirim ${items.length} keping Produk ${productCode} ke Vault. ${releasedEpcs.length} tag RFID berstatus RELEASED.`,
          ipAddress: req.ip,
        },
      });
    });

    return sendSuccess(
      res,
      { returnedCount: items.length, releasedRfids: releasedEpcs, transitLocation: 'TRANSIT-20-10' },
      `Retur ${items.length} keping ke Vault diproses (TRANSIT-20-10) dan ${releasedEpcs.length} tag RFID dilepas (RELEASED)`
    );
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal memproses retur ke Vault (WO-RTV)', 500);
  }
};

module.exports = {
  getOutboundOrders,
  getAvailableOutletItems,
  createCustomerInboundRch,
  createCustomerSale,
  handoverToCustomerIsh,
  createInternalMutation,
  reconcileEodDisplay,
  createReturnToVaultRtv,
};
