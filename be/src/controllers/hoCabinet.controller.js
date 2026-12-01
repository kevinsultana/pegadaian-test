const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');
const {
  generateQrDataUrl,
  buildCabinetQrPayload,
  buildDrawerQrPayload,
} = require('../utils/qrcode');

/**
 * Get all 32 cabinets in HO with stats
 */
const getAllCabinets = async (req, res, next) => {
  try {
    const { productCode } = req.query;
    const hoLocation = await prisma.location.findFirst({
      where: { type: 'HEAD_OFFICE' },
    });

    if (!hoLocation) {
      return sendError(res, 'Lokasi Head Office tidak ditemukan', 404);
    }

    const cabWhere = { locationId: hoLocation.id };
    if (productCode && ['A', 'B', 'C'].includes(String(productCode).toUpperCase())) {
      cabWhere.lockedProduct = String(productCode).toUpperCase();
    }

    const cabinets = await prisma.cabinet.findMany({
      where: cabWhere,
      orderBy: { code: 'asc' },
      include: {
        slots: {
          include: {
            drawers: {
              include: {
                _count: {
                  select: {
                    items: {
                      where: {
                        currentStatus: {
                          in: ['IN_VAULT', 'IN_HO', 'RESERVED', 'ALLOCATED_PO', 'PASSED_STAGING', 'QUARANTINE'],
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    const summaryByProduct = {
      A: { productCode: 'A', cabinetCount: 0, totalPieces: 0, totalWeightKg: 0, maxWeightKg: 0, utilizationPct: 0 },
      B: { productCode: 'B', cabinetCount: 0, totalPieces: 0, totalWeightKg: 0, maxWeightKg: 0, utilizationPct: 0 },
      C: { productCode: 'C', cabinetCount: 0, totalPieces: 0, totalWeightKg: 0, maxWeightKg: 0, utilizationPct: 0 },
    };

    const formatted = await Promise.all(
      cabinets.map(async (cab) => {
        let totalCapacity = 0;
        let totalOccupied = 0;
        let totalDrawers = 0;
        let bigDrawersCount = 0;
        let smallDrawersCount = 0;

        cab.slots.forEach((slot) => {
          slot.drawers.forEach((drw) => {
            totalDrawers++;
            totalCapacity += drw.capacity;
            totalOccupied += drw._count.items;
            if (slot.modularType === 'BIG_DRAWER') bigDrawersCount++;
            else smallDrawersCount++;
          });
        });

        const prodKey = cab.lockedProduct;
        if (prodKey && summaryByProduct[prodKey]) {
          summaryByProduct[prodKey].cabinetCount++;
          summaryByProduct[prodKey].totalPieces += totalOccupied;
          summaryByProduct[prodKey].totalWeightKg += cab.currentWeightKg || 0;
          summaryByProduct[prodKey].maxWeightKg += cab.maxCabinetWeightKg || 400;
        }

        const qrDataUrl = await generateQrDataUrl(cab.qrCode);

        return {
          id: cab.id,
          code: cab.code,
          name: cab.name,
          warehouseCode: cab.warehouseCode,
          zoneCode: cab.zoneCode,
          zoneType: cab.zoneType,
          lockedProduct: cab.lockedProduct,
          allowedOwnership: cab.allowedOwnership,
          maxCabinetWeightKg: cab.maxCabinetWeightKg,
          maxLevelWeightKg: cab.maxLevelWeightKg,
          currentWeightKg: cab.currentWeightKg,
          weightUtilizationPct: cab.maxCabinetWeightKg > 0 ? Number(((cab.currentWeightKg / cab.maxCabinetWeightKg) * 100).toFixed(2)) : 0,
          isOverWarningThreshold: cab.maxCabinetWeightKg > 0 ? (cab.currentWeightKg / cab.maxCabinetWeightKg) * 100 >= 80 : false,
          isFrozen: cab.isFrozen,
          posX: cab.posX,
          posY: cab.posY,
          posZ: cab.posZ,
          qrCode: cab.qrCode,
          qrDataUrl,
          totalSlots: cab.totalSlots,
          totalDrawers,
          bigDrawersCount,
          smallDrawersCount,
          totalCapacity,
          totalOccupied,
          totalFree: Math.max(0, totalCapacity - totalOccupied),
          occupancyRate: totalCapacity > 0 ? `${((totalOccupied / totalCapacity) * 100).toFixed(1)}%` : '0.0%',
          metrics: {
            totalCapacity,
            totalOccupied,
            totalFree: Math.max(0, totalCapacity - totalOccupied),
            occupancyRate: totalCapacity > 0 ? `${((totalOccupied / totalCapacity) * 100).toFixed(1)}%` : '0.0%',
          },
        };
      })
    );

    Object.values(summaryByProduct).forEach((s) => {
      s.totalWeightKg = Number(s.totalWeightKg.toFixed(3));
      s.utilizationPct = s.maxWeightKg > 0 ? Number(((s.totalWeightKg / s.maxWeightKg) * 100).toFixed(2)) : 0;
    });

    return sendSuccess(res, { cabinets: formatted, summaryByProduct }, 'Daftar Lemari Vault V2.1 berhasil diambil');
  } catch (err) {
    next(err);
  }
};

/**
 * Get specific Cabinet details by Code e.g. "HO-CAB-01"
 */
const getCabinetByCode = async (req, res, next) => {
  try {
    const { code } = req.params;

    const cabinet = await prisma.cabinet.findFirst({
      where: {
        OR: [
          { code: code.toUpperCase() },
          { id: code }
        ]
      },
      include: {
        location: true,
        slots: {
          orderBy: { slotNumber: 'asc' },
          include: {
            drawers: {
              orderBy: { code: 'asc' },
              include: {
                items: {
                  where: {
                    currentStatus: { in: ['IN_HO', 'ALLOCATED_PO'] },
                  },
                  orderBy: { slotPosition: 'asc' },
                },
              },
            },
          },
        },
      },
    });

    if (!cabinet) {
      return sendError(res, `Lemari dengan kode atau ID ${code} tidak ditemukan`, 404);
    }

    // Compute metrics, drawer counts, and QR Data URLs for slots and drawers
    let totalCapacity = 0;
    let totalOccupied = 0;
    for (const slot of cabinet.slots) {
      const standardSlotQr = slot.qrCode || `QR-${cabinet.code}-SLOT-${String(slot.slotNumber).padStart(2, '0')}`;
      slot.qrCode = standardSlotQr;
      slot.qrDataUrl = await generateQrDataUrl(standardSlotQr);

      for (const drw of slot.drawers) {
        totalCapacity += drw.capacity;
        const itemCount = drw.items ? drw.items.length : 0;
        totalOccupied += itemCount;
        drw._count = { items: itemCount };
        const drwQrPayload = drw.qrCode || buildDrawerQrPayload(drw.code);
        drw.qrDataUrl = await generateQrDataUrl(drwQrPayload);
      }
    }

    const metrics = {
      totalCapacity,
      totalOccupied,
      totalFree: Math.max(0, totalCapacity - totalOccupied),
      occupancyRate: totalCapacity > 0 ? `${((totalOccupied / totalCapacity) * 100).toFixed(1)}%` : '0.0%',
    };

    // QR Data URL
    const qrDataUrl = await generateQrDataUrl(cabinet.qrCode);

    return sendSuccess(
      res,
      {
        ...cabinet,
        metrics,
        totalCapacity,
        totalOccupied,
        totalFree: metrics.totalFree,
        occupancyRate: metrics.occupancyRate,
        cabinet: {
          ...cabinet,
          metrics,
          totalCapacity,
          totalOccupied,
          totalFree: metrics.totalFree,
          occupancyRate: metrics.occupancyRate,
        },
        qrDataUrl,
      },
      `Detail Lemari ${cabinet.code}`
    );
  } catch (err) {
    next(err);
  }
};

/**
 * Supervisor only: Switch a slot's modular type (BIG_DRAWER <-> SMALL_CLUSTER)
 */
const switchSlotModularType = async (req, res, next) => {
  try {
    const { cabinetCode, slotNumber } = req.params;
    const { targetModularType } = req.body; // 'BIG_DRAWER' | 'SMALL_CLUSTER'

    if (!['BIG_DRAWER', 'SMALL_CLUSTER'].includes(targetModularType)) {
      return sendError(res, 'Tipe modular tidak valid. Gunakan BIG_DRAWER atau SMALL_CLUSTER', 400);
    }

    const cabinet = await prisma.cabinet.findUnique({
      where: { code: cabinetCode.toUpperCase() },
      include: {
        slots: {
          where: { slotNumber: parseInt(slotNumber, 10) },
          include: {
            drawers: {
              include: {
                items: {
                  where: { currentStatus: { in: ['IN_HO', 'ALLOCATED_PO'] } },
                },
              },
            },
          },
        },
      },
    });

    if (!cabinet || cabinet.slots.length === 0) {
      return sendError(res, `Slot ${slotNumber} pada lemari ${cabinetCode} tidak ditemukan`, 404);
    }

    const slot = cabinet.slots[0];

    // Check if any drawer contains active items
    const hasItems = slot.drawers.some((d) => d.items.length > 0);
    if (hasItems) {
      return sendError(
        res,
        `Tidak dapat mengubah tipe modular slot ${slotNumber} karena masih memuat keping emas aktif. Pindahkan keping emas terlebih dahulu.`,
        400
      );
    }

    // If changing, delete old drawers and create new drawers matching targetModularType
    await prisma.$transaction(async (tx) => {
      // Delete old drawers
      await tx.drawer.deleteMany({
        where: { slotId: slot.id },
      });

      // Update modularType
      await tx.cabinetSlot.update({
        where: { id: slot.id },
        data: { modularType: targetModularType },
      });

      if (targetModularType === 'BIG_DRAWER') {
        // Create 1 Big Drawer
        await tx.drawer.create({
          data: {
            code: `${cabinet.code}-SL0${slotNumber}-DRW-BIG`,
            name: `Laci Besar S0${slotNumber} (${cabinet.code})`,
            slotId: slot.id,
            qrCode: `QR-${cabinet.code}-SL0${slotNumber}-BIG`,
            category: 'Emas Batangan Besar (>= 25g)',
            capacity: 24,
            rows: 4,
            cols: 6,
          },
        });
      } else {
        // Create 8 Small Drawers
        for (let k = 1; k <= 8; k++) {
          await tx.drawer.create({
            data: {
              code: `${cabinet.code}-SL0${slotNumber}-DRW-S0${k}`,
              name: `Laci Kecil S0${slotNumber} Cluster ${k} (${cabinet.code})`,
              slotId: slot.id,
              qrCode: `QR-${cabinet.code}-SL0${slotNumber}-S0${k}`,
              category: 'Emas Pecahan Retail (0.5g - 10g)',
              capacity: 12,
              rows: 3,
              cols: 4,
            },
          });
        }
      }

      // Audit log
      await tx.auditTrail.create({
        data: {
          action: 'MODULAR_SLOT_CONVERT',
          actor: req.user.username,
          locationCode: 'HO-CENTRAL',
          details: `Supervisor mengubah konfigurasi modular slot ${slotNumber} pada ${cabinet.code} menjadi ${targetModularType}`,
          ipAddress: req.ip,
        },
      });
    });

    return sendSuccess(
      res,
      { cabinetCode, slotNumber, modularType: targetModularType },
      `Slot ${slotNumber} pada ${cabinetCode} berhasil diubah ke ${targetModularType}`
    );
  } catch (err) {
    next(err);
  }
};

/**
 * Get Drawer Details with QR Code
 */
const getDrawerDetails = async (req, res, next) => {
  try {
    const { drawerCode } = req.params;

    const drawer = await prisma.drawer.findUnique({
      where: { code: drawerCode },
      include: {
        slot: {
          include: { cabinet: true },
        },
        items: {
          where: { currentStatus: { in: ['IN_HO', 'ALLOCATED_PO'] } },
          orderBy: { slotPosition: 'asc' },
        },
      },
    });

    if (!drawer) {
      return sendError(res, `Laci ${drawerCode} tidak ditemukan`, 404);
    }

    const qrDataUrl = drawer.qrCode ? await generateQrDataUrl(drawer.qrCode) : null;

    return sendSuccess(res, { ...drawer, qrDataUrl }, `Detail Laci ${drawer.code}`);
  } catch (err) {
    next(err);
  }
};

/**
 * Update Drawer Capacity and Grid Dimensions (Supervisor only)
 */
const updateDrawerCapacity = async (req, res, next) => {
  try {
    const { drawerCode } = req.params;
    const { capacity, rows, cols, category } = req.body;

    const drawer = await prisma.drawer.findUnique({
      where: { code: drawerCode },
      include: {
        _count: {
          select: {
            items: {
              where: { currentStatus: { in: ['IN_HO', 'ALLOCATED_PO'] } },
            },
          },
        },
      },
    });

    if (!drawer) {
      return sendError(res, `Laci ${drawerCode} tidak ditemukan`, 404);
    }

    const currentCount = drawer._count.items;
    const newCapacity = capacity !== undefined ? parseInt(capacity, 10) : drawer.capacity;

    if (newCapacity < currentCount) {
      return sendError(
        res,
        `Kapasitas baru (${newCapacity}) tidak boleh lebih kecil dari jumlah keping emas yang ada saat ini (${currentCount})`,
        400
      );
    }

    const updateData = {};
    if (capacity !== undefined) updateData.capacity = parseInt(capacity, 10);
    if (rows !== undefined) updateData.rows = parseInt(rows, 10);
    if (cols !== undefined) updateData.cols = parseInt(cols, 10);
    if (category !== undefined) updateData.category = category;

    const updatedDrawer = await prisma.drawer.update({
      where: { code: drawerCode },
      data: updateData,
    });

    await prisma.auditTrail.create({
      data: {
        action: 'UPDATE_DRAWER_CAPACITY',
        actor: req.user.username,
        locationCode: 'HO-CENTRAL',
        details: `Supervisor mengubah konfigurasi laci ${drawerCode}: kapasitas=${updatedDrawer.capacity}, grid=${updatedDrawer.rows}x${updatedDrawer.cols}`,
        ipAddress: req.ip,
      },
    });

    return sendSuccess(res, 'Kapasitas laci berhasil diperbarui', { drawer: updatedDrawer });
  } catch (err) {
    next(err);
  }
};

/**
 * Create a new Cabinet with 8 modular slots
 */
const createCabinet = async (req, res, next) => {
  try {
    const {
      warehouseCode = '10',
      zoneCode,
      cabinetNumber,
      lockedProduct,
      zoneType = 'VAULT_STORAGE',
      allowedOwnership = 'COMPANY',
      name,
      description,
      posX = 0,
      posY = 0,
      posZ = 0,
    } = req.body;

    const prodCode = String(lockedProduct || '').trim().toUpperCase();
    const zCode = String(zoneCode || `V1${prodCode}`).trim().toUpperCase();
    const cabNum = String(cabinetNumber || '').trim().padStart(2, '0');

    if (!['A', 'B', 'C'].includes(prodCode)) {
      return sendError(res, 'lockedProduct wajib dipilih: A, B, atau C (MD-001)', 400);
    }
    if (!/^[A-Z]\d[A-C]$/.test(zCode)) {
      return sendError(res, `Format zoneCode tidak valid (${zCode}). Contoh valid: V1A, V1B, V1C, Q1A`, 400);
    }
    if (zCode.charAt(2) !== prodCode) {
      return sendError(
        res,
        `Konflik Produk Zona (MD-002): Zona ${zCode} untuk Produk ${zCode.charAt(2)}, tidak cocok dengan lockedProduct ${prodCode}`,
        400
      );
    }
    if (!/^\d{2}$/.test(cabNum)) {
      return sendError(res, 'cabinetNumber wajib 2 digit angka (contoh: 01 s.d. 32)', 400);
    }

    const hoLocation = await prisma.location.findFirst({ where: { type: 'HEAD_OFFICE' } });
    if (!hoLocation) return sendError(res, 'Lokasi Vault Pusat (10) tidak ditemukan', 404);

    const cabCode = `${warehouseCode}-${zCode}-${cabNum}`;
    const existing = await prisma.cabinet.findUnique({ where: { code: cabCode } });
    if (existing) {
      return sendError(res, `Duplikasi Lokasi (MD-002): Lemari ${cabCode} sudah terdaftar`, 409);
    }

    const cabName = name && name.trim() ? name.trim() : `Vault Lemari ${cabNum} (Produk ${prodCode})`;
    const qrCode = buildCabinetQrPayload(cabCode);
    const binCols = ['A', 'B', 'C'];
    const binRows = [1, 2, 3];

    const newCabinet = await prisma.$transaction(async (tx) => {
      const cab = await tx.cabinet.create({
        data: {
          code: cabCode,
          name: cabName,
          description: description || `${cabName} - ${zoneType}`,
          locationId: hoLocation.id,
          warehouseCode: String(warehouseCode),
          zoneCode: zCode,
          cabinetNumber: cabNum,
          zoneType,
          lockedProduct: prodCode,
          allowedOwnership,
          maxCabinetWeightKg: 400.0,
          maxLevelWeightKg: 80.0,
          currentWeightKg: 0.0,
          posX: Number(posX),
          posY: Number(posY),
          posZ: Number(posZ),
          status: 'ACTIVE',
          qrCode,
          totalSlots: 5,
        },
      });

      for (let lvl = 1; lvl <= 5; lvl++) {
        const slot = await tx.cabinetSlot.create({
          data: {
            cabinetId: cab.id,
            slotNumber: lvl,
            modularType: lvl <= 2 ? 'BIG_DRAWER' : 'SMALL_CLUSTER',
            qrCode: `QR-${cabCode}-L${lvl}`,
          },
        });

        const drawerData = [];
        for (let xi = 0; xi < binCols.length; xi++) {
          const binX = binCols[xi];
          for (const binY of binRows) {
            const binCode = `${binX}${binY}`;
            const displayCode = `${warehouseCode}-${zCode}-${cabNum}-${lvl}-${binCode}`;
            const unotekCode = `${warehouseCode}${zCode}${cabNum}${lvl}${binCode}`;
            drawerData.push({
              code: displayCode,
              unotekCode,
              displayCode,
              name: `Bin ${binCode} Level ${lvl} (${cabCode})`,
              slotId: slot.id,
              level: lvl,
              binX,
              binY,
              lockedProduct: prodCode,
              allowedOwnership,
              maxCabinetWeightKg: 400.0,
              maxLevelWeightKg: 80.0,
              currentWeightKg: 0.0,
              posX: Number(posX) + xi * 0.4,
              posY: Number(posY) + (binY - 1) * 0.3,
              posZ: lvl * 0.35,
              status: 'ACTIVE',
              qrCode: `QR-${displayCode}`,
              category: `Produk ${prodCode} - ${zoneType}`,
              capacity: 25,
              rows: 3,
              cols: 3,
            });
          }
        }
        await tx.drawer.createMany({ data: drawerData });
      }

      await tx.auditTrail.create({
        data: {
          action: 'CABINET_CREATE_UNOTEK',
          actor: req.user?.username || 'SYSTEM',
          locationCode: 'VAULT-10',
          details: `Membuat lemari Unotek ${cabCode} (Produk ${prodCode}, 5 level x 9 bin, maks 400kg/80kg)`,
          ipAddress: req.ip,
        },
      });

      return cab;
    });

    const qrDataUrl = await generateQrDataUrl(newCabinet.qrCode);
    return sendSuccess(res, { ...newCabinet, qrDataUrl }, `Lemari ${cabCode} berhasil dibuat`, 201);
  } catch (err) {
    next(err);
  }
};

/**
 * Update Cabinet details (name, description)
 */
const updateCabinet = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, description } = req.body;

    const cabinet = await prisma.cabinet.findFirst({
      where: {
        OR: [{ id }, { code: id.toUpperCase() }],
      },
    });

    if (!cabinet) {
      return sendError(res, `Lemari tidak ditemukan`, 404);
    }

    const updated = await prisma.cabinet.update({
      where: { id: cabinet.id },
      data: {
        name: name !== undefined ? name.trim() : cabinet.name,
        description: description !== undefined ? description.trim() : cabinet.description,
      },
    });

    await prisma.auditTrail.create({
      data: {
        action: 'CABINET_UPDATE',
        actor: req.user?.username || 'SYSTEM',
        locationCode: 'HO-CENTRAL',
        details: `User memperbarui data lemari ${cabinet.code}`,
        ipAddress: req.ip,
      },
    });

    return sendSuccess(res, updated, `Lemari ${cabinet.code} berhasil diperbarui`);
  } catch (err) {
    next(err);
  }
};

/**
 * Delete a Cabinet and its slots/drawers if empty
 */
const deleteCabinet = async (req, res, next) => {
  try {
    const { id } = req.params;

    const cabinet = await prisma.cabinet.findFirst({
      where: {
        OR: [{ id }, { code: id.toUpperCase() }],
      },
      include: {
        slots: {
          include: {
            drawers: {
              include: {
                items: {
                  where: {
                    currentStatus: { in: ['IN_HO', 'ALLOCATED_PO'] },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!cabinet) {
      return sendError(res, `Lemari tidak ditemukan`, 404);
    }

    // Check if cabinet has active items
    let totalItems = 0;
    cabinet.slots.forEach((slot) => {
      slot.drawers.forEach((drw) => {
        totalItems += drw.items.length;
      });
    });

    if (totalItems > 0) {
      return sendError(
        res,
        `Lemari ${cabinet.code} tidak dapat dihapus karena masih memuat ${totalItems} keping emas aktif. Kosongkan atau pindahkan keping emas terlebih dahulu.`,
        400
      );
    }

    // Cascade delete: delete drawers -> slots -> cabinet
    await prisma.$transaction(async (tx) => {
      for (const slot of cabinet.slots) {
        await tx.drawer.deleteMany({ where: { slotId: slot.id } });
      }
      await tx.cabinetSlot.deleteMany({ where: { cabinetId: cabinet.id } });
      await tx.cabinet.delete({ where: { id: cabinet.id } });

      await tx.auditTrail.create({
        data: {
          action: 'CABINET_DELETE',
          actor: req.user?.username || 'SYSTEM',
          locationCode: 'HO-CENTRAL',
          details: `User menghapus lemari besi ${cabinet.code} (${cabinet.name})`,
          ipAddress: req.ip,
        },
      });
    });

    return sendSuccess(res, null, `Lemari ${cabinet.code} berhasil dihapus`);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getAllCabinets,
  getCabinetByCode,
  switchSlotModularType,
  getDrawerDetails,
  updateDrawerCapacity,
  createCabinet,
  updateCabinet,
  deleteCabinet,
};
