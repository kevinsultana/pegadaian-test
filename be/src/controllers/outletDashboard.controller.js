const prisma = require('../config/prisma');
const { sendSuccess, sendError } = require('../utils/response');

const DEFAULT_GOLD_PRICE_PER_GRAM = 1500000;

const getOutletDashboard = async (req, res) => {
  try {
    const locationId = req.user.locationId;
    const location = await prisma.location.findUnique({ where: { id: locationId } });

    const items = await prisma.item.findMany({
      where: {
        drawer: { slot: { cabinet: { locationId } } },
        currentStatus: { in: ['IN_HUB', 'IN_OUTLET', 'RESERVED', 'QUARANTINE', 'PASSED_STAGING', 'TAGGED', 'RECEIVED_UNTAGGED'] },
      },
      include: { drawer: { include: { slot: { include: { cabinet: true } } } } },
    });

    const byOwnership = { COMPANY: 0, PAWN: 0, CUSTODY: 0, VENDOR_DEFECT: 0 };
    const byProduct = { A: 0, B: 0, C: 0 };
    let companyWeightGrams = 0;

    for (const it of items) {
      if (byOwnership[it.ownershipType] !== undefined) byOwnership[it.ownershipType]++;
      if (it.productCode && byProduct[it.productCode] !== undefined) byProduct[it.productCode]++;
      if (it.ownershipType === 'COMPANY') companyWeightGrams += it.weight;
    }

    const companyValuationIdr = companyWeightGrams * DEFAULT_GOLD_PRICE_PER_GRAM;
    const insuranceLimitIdr = location?.insuranceLimit || 5000000000;
    const insuranceUtilizationPct = Number(((companyValuationIdr / insuranceLimitIdr) * 100).toFixed(2));

    const openWorkOrders = await prisma.workOrder.count({
      where: {
        locationId,
        status: { in: ['DRAFT', 'SUBMITTED', 'VERIFIED', 'APPROVED', 'IN_EXECUTION'] },
      },
    });

    return sendSuccess(
      res,
      {
        location,
        totalPieces: items.length,
        byOwnership,
        byProduct,
        companyWeightGrams,
        companyValuationIdr,
        insuranceLimitIdr,
        insuranceUtilizationPct,
        openWorkOrders,
      },
      'Dashboard Hub V2.1 berhasil diambil'
    );
  } catch (err) {
    console.error(err);
    return sendError(res, 'Gagal mengambil dashboard Hub', 500);
  }
};

/**
 * Simulasi / Event Pembacaan Sensor RFID (termasuk Exit Gate Alarm OBH-005)
 */
const simulateRfidScan = async (req, res) => {
  try {
    const { epc, readerType = 'CABINET', drawerCode } = req.body;
    if (!epc) return sendError(res, 'epc wajib diisi', 400);

    const item = await prisma.item.findUnique({
      where: { rfidTag: String(epc).trim().toUpperCase() },
      include: { drawer: true },
    });

    if (!item) {
      return sendSuccess(res, { detected: false, epc }, 'EPC tidak terikat pada keping aktif');
    }

    // OBH-005: Exit Gate Sensor Alarm jika barang aktif dibawa keluar tanpa WO-ISH selesai
    if (readerType === 'EXIT_GATE' && !['SOLD', 'RETURNED_TO_CUSTOMER', 'IN_TRANSIT'].includes(item.currentStatus)) {
      await prisma.auditTrail.create({
        data: {
          action: 'EXIT_GATE_ALARM',
          actor: req.user.username,
          locationCode: req.user.location?.code || 'HUB-20',
          details: `ALARM PINTU KELUAR (OBH-005): Serial ${item.id} (EPC ${epc}, status ${item.currentStatus}) terdeteksi melewati pintu keluar Hub tanpa WO-ISH selesai!`,
          ipAddress: req.ip,
        },
      });
      return sendSuccess(
        res,
        { alarmTriggered: true, event: 'EXIT_GATE_ALARM', item },
        'PERINGATAN: Barang aktif melewati pintu keluar tanpa WO-ISH selesai!'
      );
    }

    // IMH-005: Deteksi pergerakan tanpa WO jika terbaca di lokasi berbeda
    if (drawerCode && item.drawer?.code && drawerCode !== item.drawer.code) {
      await prisma.auditTrail.create({
        data: {
          action: 'UNAUTHORIZED_MOVEMENT_RFID',
          actor: req.user.username,
          locationCode: req.user.location?.code || 'HUB-20',
          details: `Pergerakan tanpa WO (IMH-005): Serial ${item.id} tercatat di ${item.drawer.code} tetapi terbaca di ${drawerCode}.`,
          ipAddress: req.ip,
        },
      });
      return sendSuccess(
        res,
        { alarmTriggered: true, event: 'UNAUTHORIZED_MOVEMENT', recordedLocation: item.drawer.code, detectedLocation: drawerCode, item },
        'PERINGATAN: Pergerakan fisik terdeteksi di luar lokasi tercatat!'
      );
    }

    return sendSuccess(res, { alarmTriggered: false, detected: true, item }, 'RFID terbaca sesuai sistem');
  } catch (err) {
    return sendError(res, 'Gagal memproses pembacaan RFID', 500);
  }
};

module.exports = {
  getOutletDashboard,
  simulateRfidScan,
};
