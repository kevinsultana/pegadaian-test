const bcrypt = require('bcryptjs');
const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');

/**
 * Validasi apakah Merek & Denominasi diizinkan masuk ke Lemari (UC-02)
 * allowedRules format: [{ brand: "A", weights: [500, 1000] }]
 */
function isCabinetRuleAllowed(cabinet, brandCode, weightGrams) {
  const rules = Array.isArray(cabinet.allowedRules) ? cabinet.allowedRules : [];
  if (rules.length === 0) return true; // jika belum diset filter, izinkan semua
  return rules.some((rule) => {
    const brandMatch = String(rule.brand || '').toUpperCase() === String(brandCode || '').toUpperCase();
    const weights = Array.isArray(rule.weights) ? rule.weights.map(Number) : [];
    const weightMatch = weights.length === 0 || weights.includes(Number(weightGrams));
    return brandMatch && weightMatch;
  });
}

async function logPocAudit(tx, req, action, details) {
  await tx.auditTrail.create({
    data: {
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

// =====================================================================
// DASHBOARD & MASTER DATA (UC-01, UC-02)
// =====================================================================

const getDashboardSummary = async (req, res) => {
  try {
    const [locations, cabinets, boxes, items, recentLogs] = await Promise.all([
      prisma.location.findMany({ orderBy: { code: 'asc' } }),
      prisma.cabinet.findMany({
        include: {
          location: true,
          boxes: { include: { items: true, seals: { where: { status: 'ACTIVE' } } } },
          items: true,
        },
        orderBy: { code: 'asc' },
      }),
      prisma.vaultBox.findMany({
        include: {
          cabinet: true,
          items: true,
          seals: { orderBy: { createdAt: 'desc' } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.item.findMany({ orderBy: { updatedAt: 'desc' } }),
      prisma.auditTrail.findMany({ orderBy: { timestamp: 'desc' }, take: 20 }),
    ]);

    const summary = {
      totalBoxesSealed: boxes.filter((b) => b.status === 'SEALED').length,
      totalBoxesInVault: boxes.filter((b) => b.status === 'IN_VAULT').length,
      totalItemsInVault: items.filter((i) => ['IN_BOX', 'IN_VAULT'].includes(i.currentStatus)).length,
      totalItemsInTransit: items.filter((i) => i.currentStatus === 'IN_TRANSIT').length,
      totalItemsInHub: items.filter((i) => i.currentStatus === 'IN_HUB').length,
      totalItemsReleased: items.filter((i) => i.currentStatus === 'RELEASED').length,
    };

    return sendSuccess(res, { summary, locations, cabinets, boxes, recentLogs }, 'Dashboard PoC berhasil diambil');
  } catch (err) {
    console.error('getDashboardSummary error:', err);
    return sendError(res, 'Gagal mengambil dashboard PoC', 500);
  }
};

const listLocations = async (req, res) => {
  const locations = await prisma.location.findMany({ orderBy: { code: 'asc' } });
  return sendSuccess(res, locations, 'Daftar outlet berhasil diambil');
};

const listUsers = async (req, res) => {
  const users = await prisma.user.findMany({
    select: {
      id: true,
      userCode: true,
      username: true,
      fullName: true,
      role: true,
      isActive: true,
      locationId: true,
      location: true,
    },
    orderBy: { username: 'asc' },
  });
  return sendSuccess(res, users, 'Daftar user PoC berhasil diambil');
};

const createUser = async (req, res) => {
  try {
    const { userCode, username, password, fullName, role, locationId } = req.body;
    if (!username || !password || !fullName || !role || !locationId) {
      return sendError(res, 'username, password, fullName, role, dan locationId wajib diisi', 400);
    }
    const existing = await prisma.user.findUnique({ where: { username } });
    if (existing) return sendError(res, `Username ${username} sudah terdaftar`, 409);

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await prisma.user.create({
      data: {
        userCode: userCode || null,
        username,
        passwordHash,
        fullName,
        role,
        locationId,
        isActive: true,
      },
      include: { location: true },
    });
    return sendSuccess(res, created, `User ${username} berhasil dibuat`, 201);
  } catch (err) {
    console.error('createUser error:', err);
    return sendError(res, 'Gagal membuat user', 500);
  }
};

const updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { fullName, role, locationId, isActive, password } = req.body;
    const data = {};
    if (fullName !== undefined) data.fullName = fullName;
    if (role !== undefined) data.role = role;
    if (locationId !== undefined) data.locationId = locationId;
    if (isActive !== undefined) data.isActive = Boolean(isActive);
    if (password) data.passwordHash = await bcrypt.hash(password, 10);

    const updated = await prisma.user.update({
      where: { id },
      data,
      include: { location: true },
    });
    return sendSuccess(res, updated, `User ${updated.username} diperbarui`);
  } catch (err) {
    return sendError(res, 'Gagal memperbarui user', 500);
  }
};

const listProducts = async (req, res) => {
  const products = await prisma.product.findMany({
    include: { skus: { orderBy: { nominalWeight: 'asc' } } },
    orderBy: { code: 'asc' },
  });
  return sendSuccess(res, products, 'Master Merek & Denominasi berhasil diambil');
};

const listCabinets = async (req, res) => {
  const { outletCode } = req.query;
  const where = {};
  if (outletCode) {
    where.location = { code: String(outletCode) };
  }
  const cabinets = await prisma.cabinet.findMany({
    where,
    include: {
      location: true,
      boxes: {
        include: {
          items: true,
          seals: { where: { status: 'ACTIVE' } },
        },
      },
      items: { where: { currentStatus: 'IN_HUB' } },
    },
    orderBy: { code: 'asc' },
  });
  return sendSuccess(res, cabinets, 'Daftar lemari berhasil diambil');
};

const createCabinet = async (req, res) => {
  try {
    const { code, name, qrCode, locationId, outletCode, allowedRules = [] } = req.body;
    if (!code || !name) {
      return sendError(res, 'code dan name lemari wajib diisi', 400);
    }

    let locId = locationId;
    if (!locId && outletCode) {
      const loc = await prisma.location.findUnique({ where: { code: outletCode } });
      if (!loc) return sendError(res, `Outlet ${outletCode} tidak ditemukan`, 404);
      locId = loc.id;
    }
    if (!locId) return sendError(res, 'locationId atau outletCode wajib diisi', 400);

    const cabCode = String(code).trim().toUpperCase();
    const staticQr = qrCode ? String(qrCode).trim().toUpperCase() : `QR-${cabCode}`;

    const existing = await prisma.cabinet.findFirst({
      where: { OR: [{ code: cabCode }, { qrCode: staticQr }] },
    });
    if (existing) return sendError(res, `Lemari ${cabCode} atau QR ${staticQr} sudah ada`, 409);

    const created = await prisma.$transaction(async (tx) => {
      const cab = await tx.cabinet.create({
        data: {
          code: cabCode,
          name: name.trim(),
          qrCode: staticQr,
          locationId: locId,
          allowedRules,
        },
        include: { location: true },
      });
      await logPocAudit(
        tx,
        req,
        'CABINET_CREATED',
        `Lemari ${cab.code} (${cab.qrCode}) dibuat di ${cab.location.code} dengan filter ${JSON.stringify(allowedRules)}`
      );
      return cab;
    });

    return sendSuccess(res, created, `Lemari ${created.code} berhasil dibuat`, 201);
  } catch (err) {
    console.error('createCabinet error:', err);
    return sendError(res, 'Gagal membuat lemari', 500);
  }
};

/**
 * UC-02: Update Filter Dinamis Merek & Denominasi Lemari (real-time tanpa ganti QR fisik)
 */
const updateCabinetFilter = async (req, res) => {
  try {
    const { id } = req.params;
    const { allowedRules, name } = req.body;
    if (!Array.isArray(allowedRules)) {
      return sendError(res, 'allowedRules wajib berupa array [{ brand, weights }]', 400);
    }

    const existing = await prisma.cabinet.findUnique({ where: { id }, include: { location: true } });
    if (!existing) return sendError(res, 'Lemari tidak ditemukan', 404);

    const updated = await prisma.$transaction(async (tx) => {
      const cab = await tx.cabinet.update({
        where: { id },
        data: {
          allowedRules,
          ...(name ? { name: name.trim() } : {}),
        },
        include: { location: true },
      });
      await logPocAudit(
        tx,
        req,
        'CABINET_FILTER_UPDATED',
        `Filter lemari ${cab.code} (QR tetap ${cab.qrCode}) diperbarui menjadi ${JSON.stringify(allowedRules)}`
      );
      return cab;
    });

    return sendSuccess(res, updated, `Filter lemari ${updated.code} berhasil diperbarui secara real-time`);
  } catch (err) {
    console.error('updateCabinetFilter error:', err);
    return sendError(res, 'Gagal memperbarui filter lemari', 500);
  }
};

const listBoxes = async (req, res) => {
  const boxes = await prisma.vaultBox.findMany({
    include: {
      cabinet: true,
      items: { orderBy: { id: 'asc' } },
      seals: { orderBy: { createdAt: 'desc' } },
    },
    orderBy: { updatedAt: 'desc' },
  });
  return sendSuccess(res, boxes, 'Daftar Vault Box berhasil diambil');
};

const listAvailableSeals = async (req, res) => {
  const seals = await prisma.qrSeal.findMany({
    orderBy: { sealCode: 'asc' },
  });
  return sendSuccess(res, seals, 'Daftar Segel QR berhasil diambil');
};

const listAvailableRfidTags = async (req, res) => {
  const tags = await prisma.rfidTagPool.findMany({
    include: { assignedItem: true },
    orderBy: { epc: 'asc' },
  });
  return sendSuccess(res, tags, 'Daftar Tag RFID berhasil diambil');
};

// =====================================================================
// UC-03: INBOUND BOX BARU & AKTIVASI SEGEL QR (ROLE_RCV)
// =====================================================================

const inboundNewBox = async (req, res) => {
  try {
    const { boxCode, brandCode, weightGrams, serialNumbers, sealCode } = req.body;
    const bCode = String(boxCode || '').trim().toUpperCase();
    const pCode = String(brandCode || '').trim().toUpperCase();
    const sCode = String(sealCode || '').trim().toUpperCase();
    const wt = Number(weightGrams);
    const sns = normalizeSerials(serialNumbers);

    if (!bCode || !pCode || !wt || !sCode || sns.length === 0) {
      return sendError(res, 'boxCode, brandCode, weightGrams, sealCode, dan minimal 1 serialNumbers wajib diisi', 400);
    }

    const [product, existingBox, existingSeal, existingItems] = await Promise.all([
      prisma.product.findUnique({ where: { code: pCode } }),
      prisma.vaultBox.findUnique({ where: { boxCode: bCode } }),
      prisma.qrSeal.findUnique({ where: { sealCode: sCode } }),
      prisma.item.findMany({ where: { id: { in: sns } } }),
    ]);

    if (!product) return sendError(res, `Merek ${pCode} tidak ditemukan`, 404);
    if (existingBox) return sendError(res, `Box ${bCode} sudah terdaftar. Gunakan menu Top-Up untuk menambah isi box existing.`, 409);
    if (existingSeal && existingSeal.status !== 'UNUSED') {
      return sendError(res, `Ditolak: Segel QR ${sCode} sudah pernah terdaftar dengan status ${existingSeal.status}`, 409);
    }
    if (existingItems.length > 0) {
      return sendError(res, `Serial Number sudah terdaftar di sistem: ${existingItems.map((i) => i.id).join(', ')}`, 409);
    }

    const result = await prisma.$transaction(async (tx) => {
      const seal = existingSeal
        ? await tx.qrSeal.update({
            where: { id: existingSeal.id },
            data: {
              status: 'ACTIVE',
              activatedBy: req.user.username,
              activatedAt: new Date(),
            },
          })
        : await tx.qrSeal.create({
            data: {
              sealCode: sCode,
              status: 'ACTIVE',
              activatedBy: req.user.username,
              activatedAt: new Date(),
            },
          });

      const box = await tx.vaultBox.create({
        data: {
          boxCode: bCode,
          brandCode: pCode,
          weightGrams: wt,
          status: 'SEALED',
          outletCode: req.outletCode || 'OUTLET-VAULT',
          activeSealId: seal.id,
        },
      });

      await tx.qrSeal.update({
        where: { id: seal.id },
        data: { boxId: box.id },
      });

      for (const sn of sns) {
        await tx.item.create({
          data: {
            id: sn,
            productCode: pCode,
            brand: product.brandName,
            weight: wt,
            currentStatus: 'IN_BOX',
            outletCode: req.outletCode || 'OUTLET-VAULT',
            boxId: box.id,
          },
        });
        await tx.itemHistory.create({
          data: {
            itemId: sn,
            event: 'INBOUND_BOX_SEALED',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: req.outletCode || 'OUTLET-VAULT',
            scannerId: req.scannerId,
            boxCode: bCode,
            sealCode: sCode,
            details: `Inbound ${sn} (Merk ${pCode} ${wt}g) ke ${bCode} dengan Segel QR ${sCode}`,
          },
        });
      }

      await logPocAudit(
        tx,
        req,
        'INBOUND_BOX_SEALED',
        `Inbound ${bCode} (${sns.length} keping Merk ${pCode} ${wt}g) disegel dengan ${sCode}`
      );

      return tx.vaultBox.findUnique({
        where: { id: box.id },
        include: { items: true, seals: true },
      });
    });

    return sendSuccess(res, result, `Box ${bCode} berstatus SEALED dengan ${sns.length} keping`, 201);
  } catch (err) {
    console.error('inboundNewBox error:', err);
    return sendError(res, 'Gagal memproses Inbound Box Baru', 500);
  }
};

// =====================================================================
// UC-04: INBOUND TOP-UP KE BOX EXISTING (UNSEAL -> TAMBAH -> RE-SEAL)
// =====================================================================

const topupExistingBox = async (req, res) => {
  try {
    const { oldSealCode, newSealCode, addedSerialNumbers } = req.body;
    const oldCode = String(oldSealCode || '').trim().toUpperCase();
    const newCode = String(newSealCode || '').trim().toUpperCase();
    const addedSns = normalizeSerials(addedSerialNumbers);

    if (!oldCode || !newCode || addedSns.length === 0) {
      return sendError(res, 'oldSealCode, newSealCode, dan minimal 1 addedSerialNumbers wajib diisi', 400);
    }
    if (oldCode === newCode) {
      return sendError(res, 'Ditolak: Segel QR baru tidak boleh sama dengan segel lama', 400);
    }

    const oldSeal = await prisma.qrSeal.findUnique({
      where: { sealCode: oldCode },
      include: { box: { include: { items: true, cabinet: true } } },
    });
    if (!oldSeal || oldSeal.status !== 'ACTIVE' || !oldSeal.box) {
      return sendError(res, `Segel lama ${oldCode} tidak valid atau sudah berstatus ${oldSeal?.status || 'TIDAK DITEMUKAN'}`, 400);
    }

    const [newSealExisting, dupItems, product] = await Promise.all([
      prisma.qrSeal.findUnique({ where: { sealCode: newCode } }),
      prisma.item.findMany({ where: { id: { in: addedSns } } }),
      prisma.product.findUnique({ where: { code: oldSeal.box.brandCode } }),
    ]);

    if (newSealExisting && newSealExisting.status !== 'UNUSED') {
      return sendError(res, `Ditolak: Segel QR baru ${newCode} sudah pernah dipakai (${newSealExisting.status})`, 409);
    }
    if (dupItems.length > 0) {
      return sendError(res, `Serial Number sudah terdaftar: ${dupItems.map((i) => i.id).join(', ')}`, 409);
    }

    const result = await prisma.$transaction(async (tx) => {
      const box = oldSeal.box;
      await tx.qrSeal.update({
        where: { id: oldSeal.id },
        data: {
          status: 'VOID',
          voidedBy: req.user.username,
          voidReason: 'TOPUP_UNSEAL',
          voidedAt: new Date(),
        },
      });

      const newSeal = newSealExisting
        ? await tx.qrSeal.update({
            where: { id: newSealExisting.id },
            data: {
              status: 'ACTIVE',
              boxId: box.id,
              activatedBy: req.user.username,
              activatedAt: new Date(),
            },
          })
        : await tx.qrSeal.create({
            data: {
              sealCode: newCode,
              status: 'ACTIVE',
              boxId: box.id,
              activatedBy: req.user.username,
              activatedAt: new Date(),
            },
          });

      await tx.vaultBox.update({
        where: { id: box.id },
        data: {
          activeSealId: newSeal.id,
          status: 'SEALED', // siap Put-Away kembali ke lemari
          cabinetId: null,
        },
      });

      // Update status item lama kembali IN_BOX menunggu Put-Away dengan segel baru
      await tx.item.updateMany({
        where: { boxId: box.id },
        data: { currentStatus: 'IN_BOX', cabinetId: null },
      });

      for (const sn of addedSns) {
        await tx.item.create({
          data: {
            id: sn,
            productCode: box.brandCode,
            brand: product?.brandName || box.brandCode,
            weight: box.weightGrams,
            currentStatus: 'IN_BOX',
            outletCode: req.outletCode || 'OUTLET-VAULT',
            boxId: box.id,
          },
        });
        await tx.itemHistory.create({
          data: {
            itemId: sn,
            event: 'TOPUP_BOX_ADDED',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: req.outletCode || 'OUTLET-VAULT',
            scannerId: req.scannerId,
            boxCode: box.boxCode,
            sealCode: newCode,
            details: `Top-up ${sn} ke ${box.boxCode} (Segel lama ${oldCode} VOID -> Segel baru ${newCode})`,
          },
        });
      }

      await logPocAudit(
        tx,
        req,
        'TOPUP_RESEAL_BOX',
        `Top-up ${box.boxCode}: +${addedSns.length} keping. Segel ${oldCode} VOID -> Segel baru ${newCode}`
      );

      return tx.vaultBox.findUnique({
        where: { id: box.id },
        include: { items: true, seals: { orderBy: { createdAt: 'desc' } } },
      });
    });

    return sendSuccess(res, result, `Top-up berhasil: ${oldCode} menjadi VOID, ${result.boxCode} aktif dengan segel ${newCode} (${result.items.length} keping)`);
  } catch (err) {
    console.error('topupExistingBox error:', err);
    return sendError(res, 'Gagal memproses Top-Up Box', 500);
  }
};

// =====================================================================
// UC-05: PUT-AWAY BOX KE LEMARI PENYIMPANAN (ROLE_CST)
// =====================================================================

const putawayBox = async (req, res) => {
  try {
    const { cabinetQrOrCode, sealCode } = req.body;
    const cabKey = String(cabinetQrOrCode || '').trim().toUpperCase();
    const sCode = String(sealCode || '').trim().toUpperCase();

    if (!cabKey || !sCode) {
      return sendError(res, 'QR/Kode Lemari dan QR Segel Box wajib discan/diisi', 400);
    }

    const [cabinet, seal] = await Promise.all([
      prisma.cabinet.findFirst({
        where: { OR: [{ code: cabKey }, { qrCode: cabKey }] },
        include: { location: true },
      }),
      prisma.qrSeal.findUnique({
        where: { sealCode: sCode },
        include: { box: { include: { items: true } } },
      }),
    ]);

    if (!cabinet) return sendError(res, `Lemari "${cabKey}" tidak ditemukan`, 404);
    if (!seal || seal.status !== 'ACTIVE' || !seal.box) {
      return sendError(res, `Ditolak: Segel QR ${sCode} tidak aktif (${seal?.status || 'NOT_FOUND'}). Pastikan box memiliki segel QR aktif!`, 400);
    }

    const box = seal.box;
    if (!isCabinetRuleAllowed(cabinet, box.brandCode, box.weightGrams)) {
      return sendError(
        res,
        `Ditolak Filter Lemari (UC-02): ${cabinet.code} hanya mengizinkan ${JSON.stringify(cabinet.allowedRules)}, tidak cocok untuk Merk ${box.brandCode} - ${box.weightGrams}g`,
        400
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const updatedBox = await tx.vaultBox.update({
        where: { id: box.id },
        data: {
          status: 'IN_VAULT',
          cabinetId: cabinet.id,
        },
        include: { cabinet: true, items: true, seals: { where: { status: 'ACTIVE' } } },
      });

      await tx.item.updateMany({
        where: { boxId: box.id },
        data: { currentStatus: 'IN_VAULT', cabinetId: cabinet.id },
      });

      for (const it of box.items) {
        await tx.itemHistory.create({
          data: {
            itemId: it.id,
            event: 'PUTAWAY_IN_VAULT',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: req.outletCode || cabinet.location?.code || 'OUTLET-VAULT',
            scannerId: req.scannerId,
            boxCode: box.boxCode,
            sealCode: sCode,
            cabinetCode: cabinet.code,
            details: `Put-Away ${box.boxCode} (Segel ${sCode}) ke ${cabinet.code}`,
          },
        });
      }

      await logPocAudit(
        tx,
        req,
        'PUTAWAY_BOX',
        `Box ${box.boxCode} (Segel ${sCode}) disimpan ke ${cabinet.code}`
      );

      return updatedBox;
    });

    return sendSuccess(res, result, `Box ${result.boxCode} berhasil disimpan ke ${cabinet.code} (IN-VAULT)`);
  } catch (err) {
    console.error('putawayBox error:', err);
    return sendError(res, 'Gagal memproses Put-Away Box', 500);
  }
};

// =====================================================================
// UC-06: MUTASI ANTAR-LEMARI PENUH (TANPA MERUSAK SEGEL) (ROLE_CST)
// =====================================================================

const mutateBoxFull = async (req, res) => {
  try {
    const { sourceCabinetQrOrCode, destCabinetQrOrCode, sealCode } = req.body;
    const srcKey = String(sourceCabinetQrOrCode || '').trim().toUpperCase();
    const dstKey = String(destCabinetQrOrCode || '').trim().toUpperCase();
    const sCode = String(sealCode || '').trim().toUpperCase();

    if (!srcKey || !dstKey || !sCode) {
      return sendError(res, 'Lemari asal, Lemari tujuan, dan Segel QR Box wajib diisi', 400);
    }

    const [srcCab, dstCab, seal] = await Promise.all([
      prisma.cabinet.findFirst({ where: { OR: [{ code: srcKey }, { qrCode: srcKey }] } }),
      prisma.cabinet.findFirst({ where: { OR: [{ code: dstKey }, { qrCode: dstKey }] } }),
      prisma.qrSeal.findUnique({
        where: { sealCode: sCode },
        include: { box: { include: { items: true, cabinet: true } } },
      }),
    ]);

    if (!srcCab || !dstCab) return sendError(res, 'Lemari asal atau tujuan tidak ditemukan', 404);
    if (!seal || seal.status !== 'ACTIVE' || !seal.box) {
      return sendError(res, `Segel ${sCode} tidak aktif`, 400);
    }
    if (seal.box.cabinetId !== srcCab.id) {
      return sendError(res, `Box ${seal.box.boxCode} saat ini tidak berada di ${srcCab.code}`, 400);
    }
    if (!isCabinetRuleAllowed(dstCab, seal.box.brandCode, seal.box.weightGrams)) {
      return sendError(
        res,
        `Ditolak Filter Lemari: ${dstCab.code} tidak mengizinkan Merk ${seal.box.brandCode} - ${seal.box.weightGrams}g`,
        400
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const box = await tx.vaultBox.update({
        where: { id: seal.box.id },
        data: { cabinetId: dstCab.id, status: 'IN_VAULT' },
        include: { cabinet: true, items: true, seals: { where: { status: 'ACTIVE' } } },
      });

      await tx.item.updateMany({
        where: { boxId: box.id },
        data: { cabinetId: dstCab.id },
      });

      for (const it of seal.box.items) {
        await tx.itemHistory.create({
          data: {
            itemId: it.id,
            event: 'MUTATE_FULL_BOX',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: req.outletCode || 'OUTLET-VAULT',
            scannerId: req.scannerId,
            boxCode: box.boxCode,
            sealCode: sCode,
            cabinetCode: dstCab.code,
            details: `Mutasi penuh ${box.boxCode} dari ${srcCab.code} ke ${dstCab.code} (Segel ${sCode} tetap ACTIVE)`,
          },
        });
      }

      await logPocAudit(
        tx,
        req,
        'MUTATE_BOX_FULL',
        `Mutasi penuh ${box.boxCode} dari ${srcCab.code} -> ${dstCab.code} (Segel ${sCode} tetap sah)`
      );

      return box;
    });

    return sendSuccess(res, updated, `Box ${updated.boxCode} berpindah ke ${dstCab.code} tanpa merusak segel ${sCode}`);
  } catch (err) {
    console.error('mutateBoxFull error:', err);
    return sendError(res, 'Gagal mutasi penuh antar-lemari', 500);
  }
};

// =====================================================================
// UC-07: MUTASI ANTAR-LEMARI SEBAGIAN (UNSEAL -> PISAH -> RE-SEAL)
// =====================================================================

const mutateBoxPartial = async (req, res) => {
  try {
    const {
      oldSealCode,
      moveSerialNumbers,
      targetBoxCode,
      targetSealCode,
      remainingNewSealCode,
      destCabinetQrOrCode,
    } = req.body;

    const oldCode = String(oldSealCode || '').trim().toUpperCase();
    const moveSns = normalizeSerials(moveSerialNumbers);
    const tgtBoxCode = String(targetBoxCode || '').trim().toUpperCase();
    const tgtSealCode = String(targetSealCode || '').trim().toUpperCase();
    const remSealCode = String(remainingNewSealCode || '').trim().toUpperCase();
    const dstCabKey = destCabinetQrOrCode ? String(destCabinetQrOrCode).trim().toUpperCase() : null;

    if (!oldCode || moveSns.length === 0 || !tgtBoxCode || !tgtSealCode) {
      return sendError(res, 'oldSealCode, moveSerialNumbers, targetBoxCode, dan targetSealCode wajib diisi', 400);
    }

    const oldSeal = await prisma.qrSeal.findUnique({
      where: { sealCode: oldCode },
      include: { box: { include: { items: true, cabinet: true } } },
    });
    if (!oldSeal || oldSeal.status !== 'ACTIVE' || !oldSeal.box) {
      return sendError(res, `Segel lama ${oldCode} tidak aktif`, 400);
    }

    const box = oldSeal.box;
    const boxItemIds = new Set(box.items.map((i) => i.id));
    const invalidSn = moveSns.find((sn) => !boxItemIds.has(sn));
    if (invalidSn) {
      return sendError(res, `Serial ${invalidSn} tidak berada di dalam ${box.boxCode}`, 400);
    }

    const remainingCount = box.items.length - moveSns.length;
    if (remainingCount > 0 && !remSealCode) {
      return sendError(res, `Masih ada ${remainingCount} keping sisa di ${box.boxCode}. Wajib menyegel ulang dengan remainingNewSealCode!`, 400);
    }

    const dstCab = dstCabKey
      ? await prisma.cabinet.findFirst({ where: { OR: [{ code: dstCabKey }, { qrCode: dstCabKey }] } })
      : null;
    if (dstCab && !isCabinetRuleAllowed(dstCab, box.brandCode, box.weightGrams)) {
      return sendError(res, `Ditolak Filter Lemari: ${dstCab.code} tidak mengizinkan Merk ${box.brandCode} - ${box.weightGrams}g`, 400);
    }

    const existingTgtSeal = await prisma.qrSeal.findUnique({ where: { sealCode: tgtSealCode } });
    if (existingTgtSeal && existingTgtSeal.status !== 'UNUSED') {
      return sendError(res, `Segel tujuan ${tgtSealCode} sudah pernah dipakai (${existingTgtSeal.status})`, 409);
    }
    if (remSealCode) {
      const existingRemSeal = await prisma.qrSeal.findUnique({ where: { sealCode: remSealCode } });
      if (existingRemSeal && existingRemSeal.status !== 'UNUSED') {
        return sendError(res, `Segel sisa ${remSealCode} sudah pernah dipakai (${existingRemSeal.status})`, 409);
      }
      if (remSealCode === tgtSealCode || remSealCode === oldCode) {
        return sendError(res, 'Segel sisa harus unik dan berbeda dari segel tujuan/lama', 400);
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      // 1. VOID segel lama
      await tx.qrSeal.update({
        where: { id: oldSeal.id },
        data: { status: 'VOID', voidedBy: req.user.username, voidReason: 'MUTATE_PARTIAL', voidedAt: new Date() },
      });

      // 2. Buat box & segel baru untuk keping yang dimutasi
      const tgtSeal = existingTgtSeal
        ? await tx.qrSeal.update({
            where: { id: existingTgtSeal.id },
            data: { status: 'ACTIVE', activatedBy: req.user.username, activatedAt: new Date() },
          })
        : await tx.qrSeal.create({
            data: { sealCode: tgtSealCode, status: 'ACTIVE', activatedBy: req.user.username, activatedAt: new Date() },
          });

      const tgtBox = await tx.vaultBox.create({
        data: {
          boxCode: tgtBoxCode,
          brandCode: box.brandCode,
          weightGrams: box.weightGrams,
          status: dstCab ? 'IN_VAULT' : 'SEALED',
          outletCode: box.outletCode,
          cabinetId: dstCab ? dstCab.id : null,
          activeSealId: tgtSeal.id,
        },
      });
      await tx.qrSeal.update({ where: { id: tgtSeal.id }, data: { boxId: tgtBox.id } });

      await tx.item.updateMany({
        where: { id: { in: moveSns } },
        data: {
          boxId: tgtBox.id,
          currentStatus: dstCab ? 'IN_VAULT' : 'IN_BOX',
          cabinetId: dstCab ? dstCab.id : null,
        },
      });

      // 3. Re-seal sisa keping di box lama (jika ada)
      if (remainingCount > 0) {
        const remSealCheck = await tx.qrSeal.findUnique({ where: { sealCode: remSealCode } });
        const remSeal = remSealCheck
          ? await tx.qrSeal.update({
              where: { id: remSealCheck.id },
              data: { status: 'ACTIVE', boxId: box.id, activatedBy: req.user.username, activatedAt: new Date() },
            })
          : await tx.qrSeal.create({
              data: { sealCode: remSealCode, status: 'ACTIVE', boxId: box.id, activatedBy: req.user.username, activatedAt: new Date() },
            });
        await tx.vaultBox.update({
          where: { id: box.id },
          data: { activeSealId: remSeal.id, status: box.cabinetId ? 'IN_VAULT' : 'SEALED' },
        });
      } else {
        await tx.vaultBox.update({
          where: { id: box.id },
          data: { activeSealId: null, status: 'EMPTY', cabinetId: null },
        });
      }

      for (const sn of moveSns) {
        await tx.itemHistory.create({
          data: {
            itemId: sn,
            event: 'MUTATE_PARTIAL_MOVED',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: req.outletCode || 'OUTLET-VAULT',
            scannerId: req.scannerId,
            boxCode: tgtBoxCode,
            sealCode: tgtSealCode,
            cabinetCode: dstCab?.code || null,
            details: `Mutasi sebagian dari ${box.boxCode} (${oldCode} VOID) ke ${tgtBoxCode} (${tgtSealCode})`,
          },
        });
      }

      await logPocAudit(
        tx,
        req,
        'MUTATE_BOX_PARTIAL',
        `Mutasi sebagian ${box.boxCode}: ${moveSns.length} keping -> ${tgtBoxCode} (${tgtSealCode}); sisa ${remainingCount} keping re-seal ${remSealCode || '-'}`
      );

      return { movedCount: moveSns.length, remainingCount, targetBoxCode: tgtBoxCode, targetSealCode: tgtSealCode, remainingNewSealCode: remSealCode || null };
    });

    return sendSuccess(res, result, `Mutasi sebagian berhasil: ${moveSns.length} keping dipindah ke ${tgtBoxCode}, sisa ${remainingCount} keping tersegel ulang`);
  } catch (err) {
    console.error('mutateBoxPartial error:', err);
    return sendError(res, 'Gagal memproses mutasi sebagian', 500);
  }
};

// =====================================================================
// UC-08 & UC-09: PENGELUARAN PENUH (ALL) & SEBAGIAN (PARTIAL & RE-SEAL)
// =====================================================================

const outboundAllBox = async (req, res) => {
  try {
    const { sealCode, reason = 'Pengeluaran penuh dari Vault' } = req.body;
    const sCode = String(sealCode || '').trim().toUpperCase();
    if (!sCode) return sendError(res, 'sealCode wajib discan/diisi', 400);

    const seal = await prisma.qrSeal.findUnique({
      where: { sealCode: sCode },
      include: { box: { include: { items: true, cabinet: true } } },
    });
    if (!seal || seal.status !== 'ACTIVE' || !seal.box) {
      return sendError(res, `Segel ${sCode} tidak aktif atau sudah VOID/RELEASED`, 400);
    }

    const box = seal.box;
    const result = await prisma.$transaction(async (tx) => {
      await tx.qrSeal.update({
        where: { id: seal.id },
        data: { status: 'VOID', voidedBy: req.user.username, voidReason: 'OUTBOUND_ALL', voidedAt: new Date() },
      });

      await tx.vaultBox.update({
        where: { id: box.id },
        data: { status: 'EMPTY', cabinetId: null, activeSealId: null },
      });

      await tx.item.updateMany({
        where: { boxId: box.id },
        data: { currentStatus: 'RELEASED', boxId: null, cabinetId: null },
      });

      for (const it of box.items) {
        await tx.itemHistory.create({
          data: {
            itemId: it.id,
            event: 'OUTBOUND_ALL_RELEASED',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: req.outletCode || 'OUTLET-VAULT',
            scannerId: req.scannerId,
            boxCode: box.boxCode,
            sealCode: sCode,
            cabinetCode: box.cabinet?.code || null,
            details: `Outbound penuh ${box.boxCode} (Segel ${sCode} VOID): ${reason}`,
          },
        });
      }

      await logPocAudit(
        tx,
        req,
        'OUTBOUND_ALL_BOX',
        `Outbound All ${box.boxCode} (${box.items.length} keping keluar, segel ${sCode} VOID)`
      );

      return { boxCode: box.boxCode, releasedCount: box.items.length, voidedSeal: sCode };
    });

    return sendSuccess(res, result, `Outbound All selesai: ${result.releasedCount} keping keluar, segel ${sCode} menjadi VOID`);
  } catch (err) {
    console.error('outboundAllBox error:', err);
    return sendError(res, 'Gagal memproses Outbound All', 500);
  }
};

const outboundPartialBox = async (req, res) => {
  try {
    const { oldSealCode, releaseSerialNumbers, remainingNewSealCode, reason = 'Pengeluaran sebagian dari Vault' } = req.body;
    const oldCode = String(oldSealCode || '').trim().toUpperCase();
    const relSns = normalizeSerials(releaseSerialNumbers);
    const remSealCode = String(remainingNewSealCode || '').trim().toUpperCase();

    if (!oldCode || relSns.length === 0) {
      return sendError(res, 'oldSealCode dan minimal 1 releaseSerialNumbers wajib diisi', 400);
    }

    const oldSeal = await prisma.qrSeal.findUnique({
      where: { sealCode: oldCode },
      include: { box: { include: { items: true, cabinet: true } } },
    });
    if (!oldSeal || oldSeal.status !== 'ACTIVE' || !oldSeal.box) {
      return sendError(res, `Segel lama ${oldCode} tidak aktif`, 400);
    }

    const box = oldSeal.box;
    const boxItemIds = new Set(box.items.map((i) => i.id));
    const invalidSn = relSns.find((sn) => !boxItemIds.has(sn));
    if (invalidSn) return sendError(res, `Serial ${invalidSn} tidak berada di dalam ${box.boxCode}`, 400);

    const remainingCount = box.items.length - relSns.length;
    if (remainingCount > 0 && !remSealCode) {
      return sendError(res, `Wajib menempel & scan remainingNewSealCode untuk ${remainingCount} keping sisa sebelum dikembalikan ke lemari`, 400);
    }
    if (remSealCode) {
      const checkRem = await prisma.qrSeal.findUnique({ where: { sealCode: remSealCode } });
      if (checkRem && checkRem.status !== 'UNUSED') {
        return sendError(res, `Segel QR baru ${remSealCode} sudah pernah dipakai (${checkRem.status})`, 409);
      }
      if (remSealCode === oldCode) {
        return sendError(res, 'Segel baru tidak boleh sama dengan segel lama', 400);
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.qrSeal.update({
        where: { id: oldSeal.id },
        data: { status: 'VOID', voidedBy: req.user.username, voidReason: 'OUTBOUND_PARTIAL', voidedAt: new Date() },
      });

      await tx.item.updateMany({
        where: { id: { in: relSns } },
        data: { currentStatus: 'RELEASED', boxId: null, cabinetId: null },
      });

      if (remainingCount > 0) {
        const remCheck = await tx.qrSeal.findUnique({ where: { sealCode: remSealCode } });
        const remSeal = remCheck
          ? await tx.qrSeal.update({
              where: { id: remCheck.id },
              data: { status: 'ACTIVE', boxId: box.id, activatedBy: req.user.username, activatedAt: new Date() },
            })
          : await tx.qrSeal.create({
              data: { sealCode: remSealCode, status: 'ACTIVE', boxId: box.id, activatedBy: req.user.username, activatedAt: new Date() },
            });

        await tx.vaultBox.update({
          where: { id: box.id },
          data: { activeSealId: remSeal.id, status: 'SEALED', cabinetId: null },
        });
        await tx.item.updateMany({
          where: { boxId: box.id },
          data: { currentStatus: 'IN_BOX', cabinetId: null },
        });
      } else {
        await tx.vaultBox.update({
          where: { id: box.id },
          data: { activeSealId: null, status: 'EMPTY', cabinetId: null },
        });
      }

      for (const sn of relSns) {
        await tx.itemHistory.create({
          data: {
            itemId: sn,
            event: 'OUTBOUND_PARTIAL_RELEASED',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: req.outletCode || 'OUTLET-VAULT',
            scannerId: req.scannerId,
            boxCode: box.boxCode,
            sealCode: oldCode,
            details: `Outbound sebagian ${sn} dari ${box.boxCode} (${oldCode} VOID). Sisa ${remainingCount} keping re-seal ${remSealCode || '-'}: ${reason}`,
          },
        });
      }

      await logPocAudit(
        tx,
        req,
        'OUTBOUND_PARTIAL_BOX',
        `Outbound sebagian ${box.boxCode}: ${relSns.length} keping keluar, ${remainingCount} keping sisa tersegel ${remSealCode || '-'}`
      );

      return { boxCode: box.boxCode, releasedSerials: relSns, remainingCount, newSealCode: remSealCode || null };
    });

    return sendSuccess(res, result, `Outbound sebagian berhasil (${relSns.length} keluar, ${remainingCount} sisa tersegel ${remSealCode || 'kosong'})`);
  } catch (err) {
    console.error('outboundPartialBox error:', err);
    return sendError(res, 'Gagal memproses Outbound Sebagian', 500);
  }
};

// =====================================================================
// UC-10: TRANSISI VAULT -> HUB (TAGGING & ENCODING RFID 1-TO-1)
// =====================================================================

const encodeRfidTransition = async (req, res) => {
  try {
    const { bindings } = req.body; // [{ serialNumber, rfidEpc }]
    if (!Array.isArray(bindings) || bindings.length === 0) {
      return sendError(res, 'bindings [{ serialNumber, rfidEpc }] wajib diisi', 400);
    }

    const results = [];
    await prisma.$transaction(async (tx) => {
      for (const pair of bindings) {
        const sn = String(pair.serialNumber || '').trim().toUpperCase();
        const epc = String(pair.rfidEpc || '').trim().toUpperCase();
        if (!sn || !epc) throw new Error('Setiap baris binding wajib memiliki serialNumber dan rfidEpc');

        const item = await tx.item.findUnique({ where: { id: sn }, include: { box: true } });
        if (!item) throw new Error(`Serial Number ${sn} tidak ditemukan di sistem`);
        if (item.currentStatus === 'IN_HUB') throw new Error(`Serial ${sn} sudah berada di Hub`);

        const tag = await tx.rfidTagPool.findUnique({ where: { epc } });
        if (!tag || tag.status !== 'AVAILABLE') {
          throw new Error(`Tag RFID ${epc} tidak tersedia atau sudah terpakai (${tag?.status || 'NOT_FOUND'})`);
        }

        // Jika item masih di dalam box, keluarkan dari box (untuk persiapan kirim ke Hub)
        await tx.item.update({
          where: { id: sn },
          data: {
            rfidTag: epc,
            currentStatus: 'IN_TRANSIT',
            boxId: null,
            cabinetId: null,
          },
        });

        await tx.rfidTagPool.update({
          where: { id: tag.id },
          data: {
            status: 'ASSIGNED',
            assignedItemId: sn,
            assignedAt: new Date(),
          },
        });

        await tx.itemHistory.create({
          data: {
            itemId: sn,
            event: 'RFID_ENCODED_IN_TRANSIT',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: req.outletCode || 'OUTLET-VAULT',
            scannerId: req.scannerId,
            boxCode: item.box?.boxCode || null,
            rfidEpc: epc,
            details: `Transisi Vault -> Hub: SN ${sn} diikat 1-to-1 ke RFID EPC ${epc} (status IN_TRANSIT)`,
          },
        });

        results.push({ serialNumber: sn, rfidEpc: epc, status: 'IN_TRANSIT' });
      }

      await logPocAudit(
        tx,
        req,
        'TRANSITION_RFID_ENCODED',
        `Encoding RFID ${results.length} keping untuk pengiriman Vault -> Hub: ${results.map((r) => `${r.serialNumber}<->${r.rfidEpc}`).join(', ')}`
      );
    });

    return sendSuccess(res, { encoded: results }, `${results.length} keping berhasil di-encode RFID & berstatus IN_TRANSIT`);
  } catch (err) {
    console.error('encodeRfidTransition error:', err);
    return sendError(res, err.message || 'Gagal encode RFID transisi', 400);
  }
};

// =====================================================================
// UC-11: OPERASIONAL HUB — BULK SCAN RFID & PUT-AWAY KE LEMARI HUB
// =====================================================================

const hubBulkPutaway = async (req, res) => {
  try {
    const { cabinetQrOrCode, epcList } = req.body;
    const cabKey = String(cabinetQrOrCode || '').trim().toUpperCase();
    const epcs = normalizeSerials(epcList);

    if (!cabKey || epcs.length === 0) {
      return sendError(res, 'Lemari Hub dan daftar EPC hasil bulk scan RFID wajib diisi', 400);
    }

    const cabinet = await prisma.cabinet.findFirst({
      where: { OR: [{ code: cabKey }, { qrCode: cabKey }] },
      include: { location: true },
    });
    if (!cabinet) return sendError(res, `Lemari Hub "${cabKey}" tidak ditemukan`, 404);

    const items = await prisma.item.findMany({
      where: { rfidTag: { in: epcs } },
    });

    if (items.length === 0) {
      return sendError(res, 'Tidak ada tag RFID yang cocok dengan barang IN_TRANSIT', 404);
    }

    for (const it of items) {
      if (it.currentStatus !== 'IN_TRANSIT') {
        return sendError(res, `Item ${it.id} (${it.rfidTag}) berstatus ${it.currentStatus}, bukan IN_TRANSIT`, 400);
      }
      if (!isCabinetRuleAllowed(cabinet, it.productCode, it.weight)) {
        return sendError(
          res,
          `Ditolak Filter Lemari Hub: ${cabinet.code} tidak mengizinkan Merk ${it.productCode} - ${it.weight}g (${it.id})`,
          400
        );
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.item.updateMany({
        where: { id: { in: items.map((i) => i.id) } },
        data: {
          currentStatus: 'IN_HUB',
          outletCode: cabinet.location?.code || 'OUTLET-HUB',
          cabinetId: cabinet.id,
        },
      });

      for (const it of items) {
        await tx.itemHistory.create({
          data: {
            itemId: it.id,
            event: 'HUB_BULK_RFID_PUTAWAY',
            actor: req.user.username,
            actorRole: req.user.role,
            outletCode: req.outletCode || cabinet.location?.code || 'OUTLET-HUB',
            scannerId: req.scannerId,
            cabinetCode: cabinet.code,
            rfidEpc: it.rfidTag,
            details: `Bulk Scan RFID diterima di ${cabinet.location?.code || 'OUTLET-HUB'} dan disimpan ke ${cabinet.code} (status IN_HUB)`,
          },
        });
      }

      await logPocAudit(
        tx,
        req,
        'HUB_BULK_PUTAWAY',
        `Bulk Read ${items.length} RFID EPC masuk ke ${cabinet.code} (${cabinet.location?.code || 'OUTLET-HUB'})`
      );
    });

    return sendSuccess(
      res,
      {
        cabinetCode: cabinet.code,
        receivedCount: items.length,
        items: items.map((i) => ({ serialNumber: i.id, rfidEpc: i.rfidTag, status: 'IN_HUB' })),
      },
      `${items.length} keping RFID berhasil diterima massal & disimpan ke ${cabinet.code} (IN-HUB)`
    );
  } catch (err) {
    console.error('hubBulkPutaway error:', err);
    return sendError(res, 'Gagal memproses Bulk RFID Put-Away Hub', 500);
  }
};

// =====================================================================
// UC-12: STOCK OPNAME (VAULT QR & HUB RFID) & AUDIT TRAIL KRONOLOGIS
// =====================================================================

const runOpname = async (req, res) => {
  try {
    const { cabinetQrOrCode, mode, scannedCodes } = req.body; // mode: VAULT_QR | HUB_RFID
    const cabKey = String(cabinetQrOrCode || '').trim().toUpperCase();
    const scanned = normalizeSerials(scannedCodes);

    if (!cabKey || !mode) {
      return sendError(res, 'cabinetQrOrCode dan mode (VAULT_QR / HUB_RFID) wajib diisi', 400);
    }

    const cabinet = await prisma.cabinet.findFirst({
      where: { OR: [{ code: cabKey }, { qrCode: cabKey }] },
      include: {
        location: true,
        boxes: { include: { seals: { where: { status: 'ACTIVE' } } } },
        items: { where: { currentStatus: 'IN_HUB' } },
      },
    });
    if (!cabinet) return sendError(res, `Lemari "${cabKey}" tidak ditemukan`, 404);

    let expected = [];
    if (mode === 'VAULT_QR') {
      expected = cabinet.boxes.map((b) => b.seals[0]?.sealCode).filter(Boolean);
    } else {
      expected = cabinet.items.map((i) => i.rfidTag).filter(Boolean);
    }

    const expectedSet = new Set(expected);
    const scannedSet = new Set(scanned);

    const matchedCodes = scanned.filter((c) => expectedSet.has(c));
    const missingCodes = expected.filter((c) => !scannedSet.has(c));
    const misplacedCodes = scanned.filter((c) => !expectedSet.has(c));
    const status = missingCodes.length === 0 && misplacedCodes.length === 0 ? 'MATCH' : 'VARIANCE';

    const record = await prisma.$transaction(async (tx) => {
      const op = await tx.pocOpname.create({
        data: {
          outletCode: cabinet.location?.code || req.outletCode || 'OUTLET-VAULT',
          cabinetCode: cabinet.code,
          mode,
          scannedBy: req.user.username,
          scannerId: req.scannerId,
          scannedCodes: scanned,
          matchedCodes,
          missingCodes,
          misplacedCodes,
          status,
          notes: `Match: ${matchedCodes.length}, Missing: ${missingCodes.length}, Misplaced: ${misplacedCodes.length}`,
        },
      });

      await logPocAudit(
        tx,
        req,
        'POC_STOCK_OPNAME',
        `Stock Opname ${mode} pada ${cabinet.code}: ${status} (Match ${matchedCodes.length}, Missing ${missingCodes.length}, Misplaced ${misplacedCodes.length})`
      );

      return op;
    });

    return sendSuccess(res, record, `Stock Opname ${cabinet.code} selesai dengan hasil ${status}`);
  } catch (err) {
    console.error('runOpname error:', err);
    return sendError(res, 'Gagal menjalankan Stock Opname', 500);
  }
};

const listOpnames = async (req, res) => {
  const opnames = await prisma.pocOpname.findMany({ orderBy: { createdAt: 'desc' } });
  return sendSuccess(res, opnames, 'Riwayat Stock Opname PoC berhasil diambil');
};

const getAuditAndTraceability = async (req, res) => {
  const { outletCode, serial } = req.query;
  const auditWhere = {};
  if (outletCode) auditWhere.outletCode = String(outletCode);

  const [auditTrails, items] = await Promise.all([
    prisma.auditTrail.findMany({ where: auditWhere, orderBy: { timestamp: 'desc' }, take: 100 }),
    prisma.item.findMany({
      where: serial ? { id: { contains: String(serial).trim().toUpperCase() } } : {},
      include: {
        box: true,
        cabinet: true,
        histories: { orderBy: { timestamp: 'asc' } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    }),
  ]);

  return sendSuccess(res, { auditTrails, items }, 'Data Audit Trail & Traceability PoC berhasil diambil');
};

module.exports = {
  getDashboardSummary,
  listLocations,
  listUsers,
  createUser,
  updateUser,
  listProducts,
  listCabinets,
  createCabinet,
  updateCabinetFilter,
  listBoxes,
  listAvailableSeals,
  listAvailableRfidTags,
  inboundNewBox,
  topupExistingBox,
  putawayBox,
  mutateBoxFull,
  mutateBoxPartial,
  outboundAllBox,
  outboundPartialBox,
  encodeRfidTransition,
  hubBulkPutaway,
  runOpname,
  listOpnames,
  getAuditAndTraceability,
};
