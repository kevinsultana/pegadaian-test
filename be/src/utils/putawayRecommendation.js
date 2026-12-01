const prisma = require('../config/prisma');

/**
 * Shared Putaway Recommendation Engine (PAV-001 & PAV-008)
 * - Hanya lemari pada zona penyimpanan dengan lockedProduct === productCode & !isFrozen
 * - Mempertimbangkan batas 400kg/lemari, 80kg/level, selisih utilisasi <= 10 poin
 * - Keping >= 500g diprioritaskan ke level 1 atau 2
 */
async function computePutawayRecommendation({
  productCode,
  weightGrams = 0,
  warehouseCode = '10',
  zoneType = 'VAULT_STORAGE',
}) {
  const weightKg = Number(weightGrams) / 1000;
  const prodCode = productCode ? String(productCode).trim().toUpperCase() : '';

  const drawers = await prisma.drawer.findMany({
    where: {
      isFrozen: false,
      slot: {
        cabinet: {
          warehouseCode: String(warehouseCode),
          zoneType,
          isFrozen: false,
          ...(prodCode ? { lockedProduct: prodCode } : {}),
        },
      },
    },
    include: {
      slot: {
        include: {
          cabinet: {
            include: {
              product: { select: { code: true, name: true, brandName: true } },
              slots: {
                include: {
                  drawers: { select: { currentWeightKg: true, level: true } },
                },
              },
            },
          },
        },
      },
      _count: {
        select: {
          items: { where: { currentStatus: { in: ['IN_VAULT', 'IN_HO', 'IN_HUB', 'RESERVED', 'ALLOCATED_PO'] } } },
        },
      },
    },
  });

  const isHeavy = Number(weightGrams) >= 500;
  const eligible = [];

  const cabUtilMap = new Map();
  for (const d of drawers) {
    const cab = d.slot.cabinet;
    if (!cabUtilMap.has(cab.id)) {
      const cabUsedKg = cab.slots.reduce(
        (sSum, s) => sSum + s.drawers.reduce((dSum, dr) => dSum + (dr.currentWeightKg || 0), 0),
        0
      );
      const maxCabKg = cab.maxCabinetWeightKg || 400;
      cabUtilMap.set(cab.id, {
        usedKg: cabUsedKg,
        maxKg: maxCabKg,
        utilPct: (cabUsedKg / maxCabKg) * 100,
      });
    }
  }

  const minUtilPct = cabUtilMap.size > 0
    ? Math.min(...Array.from(cabUtilMap.values()).map((v) => v.utilPct))
    : 0;

  for (const d of drawers) {
    const cab = d.slot.cabinet;
    const usedItems = d._count.items;
    const availableCapacity = d.capacity - usedItems;
    if (availableCapacity <= 0) continue;

    const cabStats = cabUtilMap.get(cab.id);
    const levelUsedKg = cab.slots
      .filter((s) => s.slotNumber === d.level)
      .reduce((sum, s) => sum + s.drawers.reduce((ds, dr) => ds + (dr.currentWeightKg || 0), 0), 0);

    const maxLevelKg = d.maxLevelWeightKg || 80;
    const newCabKg = cabStats.usedKg + weightKg;
    const newLevelKg = levelUsedKg + weightKg;

    if (newCabKg > cabStats.maxKg || newLevelKg > maxLevelKg) continue;

    const newCabUtilPct = (newCabKg / cabStats.maxKg) * 100;
    if (newCabUtilPct - minUtilPct > 10 && cabStats.utilPct > minUtilPct) continue;

    let score = 100 - cabStats.utilPct;
    const brandLabel = cab.product?.brandName || `Produk ${cab.lockedProduct}`;
    const reasons = [
      `Cocok ${brandLabel} (Produk ${cab.lockedProduct})`,
      `Utilisasi lemari ${cabStats.utilPct.toFixed(1)}% (maks 400 kg)`,
      `Sisa beban level ${d.level}: ${(maxLevelKg - levelUsedKg).toFixed(2)} kg`,
    ];

    if (isHeavy) {
      if (d.level <= 2) {
        score += 30;
        reasons.push('Prioritas level bawah (1-2) untuk keping >= 500g');
      } else {
        score -= 30;
      }
    }

    eligible.push({
      drawerId: d.id,
      drawerCode: d.code,
      unotekCode: d.unotekCode,
      drawerName: d.name,
      level: d.level,
      lockedProduct: cab.lockedProduct,
      brandName: cab.product?.brandName || '',
      capacity: d.capacity,
      usedCapacity: usedItems,
      availableCapacity,
      cabinetId: cab.id,
      cabinetCode: cab.code,
      cabinetName: cab.name,
      zoneCode: cab.zoneCode,
      cabinetUtilPct: Number(cabStats.utilPct.toFixed(2)),
      cabinetCurrentWeightKg: Number(cabStats.usedKg.toFixed(3)),
      cabinetMaxWeightKg: cabStats.maxKg,
      levelRemainingKg: Number((maxLevelKg - levelUsedKg).toFixed(3)),
      score: Number(score.toFixed(2)),
      reason: reasons.join(' • '),
    });
  }

  eligible.sort((a, b) => b.score - a.score || a.cabinetUtilPct - b.cabinetUtilPct || a.level - b.level);

  const bestMatch = eligible[0] || null;
  return {
    recommendations: eligible.slice(0, 10),
    bestMatch,
    recommendedCabinet: bestMatch
      ? {
          id: bestMatch.cabinetId,
          code: bestMatch.cabinetCode,
          name: bestMatch.cabinetName,
          zoneCode: bestMatch.zoneCode,
          lockedProduct: bestMatch.lockedProduct,
          brandName: bestMatch.brandName,
          utilizationPct: bestMatch.cabinetUtilPct,
          currentWeightKg: bestMatch.cabinetCurrentWeightKg,
          maxWeightKg: bestMatch.cabinetMaxWeightKg,
        }
      : null,
    recommendedDrawer: bestMatch
      ? {
          id: bestMatch.drawerId,
          code: bestMatch.drawerCode,
          unotekCode: bestMatch.unotekCode,
          level: bestMatch.level,
          levelRemainingKg: bestMatch.levelRemainingKg,
          reason: bestMatch.reason,
        }
      : null,
    capacityExhausted: eligible.length === 0,
  };
}

module.exports = {
  computePutawayRecommendation,
};
