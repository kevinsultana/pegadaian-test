const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { setupRolesTable } = require('../src/scripts/setupRoles');

const prisma = new PrismaClient();

function buildQrHash(serial, skuCode, productCode, weight, purity) {
  return crypto
    .createHash('sha256')
    .update(`${serial}|${skuCode}|${productCode}|${weight}|${purity}`)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
}

function buildSigHash(woNumber, role, userId) {
  return crypto
    .createHash('sha256')
    .update(`${woNumber}|${role}|${userId}|SEED`)
    .digest('hex');
}

/**
 * Helper membuat StorageZone + Cabinet + Level (CabinetSlot) + Bin (Drawer)
 * dengan format Unotek 10-karakter: GG-ZZZ-LL-V-BB (disimpan 10 char: GGZZZLLVBB)
 */
async function createUnotekCabinet({
  locationId,
  warehouseCode,
  zoneCode,
  cabinetNumber,
  zoneType,
  name,
  lockedProduct,
  allowedOwnership,
  levels = 1,
  binCols = ['A'],
  binRows = [1],
  posX = 0,
  posY = 0,
  posZ = 0,
}) {
  const zone = await prisma.storageZone.upsert({
    where: { warehouseCode_code: { warehouseCode, code: zoneCode } },
    update: {},
    create: {
      code: zoneCode,
      warehouseCode,
      name: `${warehouseCode === '10' ? 'Vault' : 'Hub H01'} Zona ${zoneCode} (${zoneType})`,
      zoneType,
      productCode: lockedProduct || 'A',
      allowedOwnership: allowedOwnership || 'COMPANY',
    },
  });

  const cabCode = `${warehouseCode}-${zoneCode}-${cabinetNumber}`;
  const cabinet = await prisma.cabinet.create({
    data: {
      code: cabCode,
      name,
      locationId,
      warehouseCode,
      zoneCode,
      storageZoneId: zone.id,
      cabinetNumber,
      zoneType,
      lockedProduct,
      allowedOwnership,
      maxCabinetWeightKg: 400.0,
      maxLevelWeightKg: 80.0,
      currentWeightKg: 0.0,
      isFrozen: false,
      posX,
      posY,
      posZ,
      status: 'ACTIVE',
      qrCode: `QR-${cabCode}`,
      totalSlots: levels,
      description: `${name} (${zoneType}) - Produk ${lockedProduct || 'ALL'}`,
    },
  });

  for (let lvl = 1; lvl <= levels; lvl++) {
    const slot = await prisma.cabinetSlot.create({
      data: {
        slotNumber: lvl,
        cabinetId: cabinet.id,
        modularType: lvl <= 2 ? 'BIG_DRAWER' : 'SMALL_CLUSTER',
        qrCode: `QR-${cabCode}-L${lvl}`,
      },
    });

    const drawerData = [];
    for (let xi = 0; xi < binCols.length; xi++) {
      const binX = binCols[xi];
      for (const binY of binRows) {
        const binCode = `${binX}${binY}`;
        const displayCode = `${warehouseCode}-${zoneCode}-${cabinetNumber}-${lvl}-${binCode}`;
        const unotekCode = `${warehouseCode}${zoneCode}${cabinetNumber}${lvl}${binCode}`;
        drawerData.push({
          code: displayCode,
          unotekCode,
          displayCode,
          name: `Bin ${binCode} Level ${lvl} (${cabCode})`,
          slotId: slot.id,
          level: lvl,
          binX,
          binY,
          lockedProduct,
          allowedOwnership,
          maxCabinetWeightKg: 400.0,
          maxLevelWeightKg: 80.0,
          currentWeightKg: 0.0,
          isFrozen: false,
          posX: posX + xi * 0.4,
          posY: posY + (binY - 1) * 0.3,
          posZ: lvl * 0.35,
          status: 'ACTIVE',
          qrCode: `QR-${displayCode}`,
          rfidAntenna: warehouseCode !== '10' ? `ANT-${unotekCode}` : null,
          category: `Produk ${lockedProduct || 'Umum'} - ${zoneType}`,
          capacity: 25,
          rows: binRows.length,
          cols: binCols.length,
        });
      }
    }

    await prisma.drawer.createMany({ data: drawerData });
  }

  return cabinet;
}

async function main() {
  console.log('--- Memulai Master Seeding Terintegrasi WMS Gold Vault & Hub V2.1 ---');

  // 0. Sinkronisasi Role Master (16 Role V2.1 + SUPER_ADMIN)
  console.log('0. Menjalankan setupRolesTable()...');
  await setupRolesTable();

  // 1. Bersihkan data lama sesuai urutan relasi foreign key
  console.log('1. Membersihkan data lama sesuai urutan relasi...');
  await prisma.stockOpnameAdjustment.deleteMany();
  await prisma.stockOpnameCount.deleteMany();
  await prisma.stockOpnameSnapshot.deleteMany();
  await prisma.stockOpnamePlan.deleteMany();
  await prisma.emergencyWoRegister.deleteMany();
  await prisma.workOrderSignature.deleteMany();
  await prisma.workOrderItem.deleteMany();
  await prisma.workOrder.deleteMany();
  await prisma.rfidTagPool.deleteMany();
  await prisma.customerSale.deleteMany();
  await prisma.auditTrail.deleteMany();
  await prisma.itemHistory.deleteMany();
  await prisma.pOItem.deleteMany();
  await prisma.pORequestLine.deleteMany();
  await prisma.purchaseOrder.deleteMany();
  await prisma.inboundOrderLine.deleteMany();
  await prisma.item.deleteMany();
  await prisma.inboundOrder.deleteMany();
  await prisma.drawer.deleteMany();
  await prisma.cabinetSlot.deleteMany();
  await prisma.cabinet.deleteMany();
  await prisma.storageZone.deleteMany();
  await prisma.skuMaster.deleteMany();
  await prisma.product.deleteMany();
  await prisma.systemParameter.deleteMany();
  await prisma.user.deleteMany();
  await prisma.location.deleteMany();

  // 2. Lokasi Gudang V2.1
  console.log('2. Mendaftarkan Gudang Vault (10), Hub H01 (20), Hub H02 (21) & Transit Virtual...');
  const vault10 = await prisma.location.create({
    data: {
      id: 'loc-vault-10',
      code: 'VAULT-10',
      warehouseCode: '10',
      name: 'Gudang Vault Pusat (10)',
      type: 'HEAD_OFFICE',
      isVirtual: false,
      address: 'Jl. Kramat Raya No. 162, Jakarta Pusat 10430',
    },
  });

  const hub20 = await prisma.location.create({
    data: {
      id: 'loc-hub-20',
      code: 'HUB-20',
      warehouseCode: '20',
      name: 'Gudang Hub H01 - Kantor Cabang (20)',
      type: 'OUTLET_HUB',
      isVirtual: false,
      insuranceLimit: 5000000000,
      address: 'Jl. Kramat Raya No. 164, Jakarta Pusat',
    },
  });

  const hub21 = await prisma.location.create({
    data: {
      id: 'loc-hub-21',
      code: 'HUB-21',
      warehouseCode: '21',
      name: 'Gudang Hub H02 - Kantor Cabang (21)',
      type: 'OUTLET_HUB',
      isVirtual: false,
      insuranceLimit: 5000000000,
      address: 'Jl. Senen Raya No. 12, Jakarta Pusat',
    },
  });

  await prisma.location.createMany({
    data: [
      {
        id: 'loc-transit-10-20',
        code: 'TRANSIT-10-20',
        name: 'Virtual Transit Vault (10) ke Hub H01 (20)',
        type: 'VIRTUAL_TRANSIT',
        isVirtual: true,
      },
      {
        id: 'loc-transit-20-10',
        code: 'TRANSIT-20-10',
        name: 'Virtual Transit Hub H01 (20) ke Vault (10)',
        type: 'VIRTUAL_TRANSIT',
        isVirtual: true,
      },
    ],
  });

  // 3. Master Produk A, B, C & 17 SKU
  console.log('3. Mendaftarkan Master Produk A/B/C (ANTAM/UBS/GALERI 24) & 17 SKU...');
  await prisma.product.create({
    data: {
      code: 'A',
      name: 'Produk A - Logam Mulia ANTAM',
      brandName: 'ANTAM',
      vendorName: 'PT ANTAM Tbk',
      vendorCode: 'PROD-A',
      authorizedPickers: [
        { name: 'Budi Santoso', idNo: 'KTP 3175010101850001', org: 'PT ANTAM Tbk' },
      ],
    },
  });

  await prisma.product.create({
    data: {
      code: 'B',
      name: 'Produk B - Logam Mulia UBS',
      brandName: 'UBS',
      vendorName: 'PT Untung Bersama Sejahtera',
      vendorCode: 'PROD-B',
      authorizedPickers: [
        { name: 'Agus Wijaya', idNo: 'KTP 3174020202860002', org: 'PT UBS' },
      ],
    },
  });

  await prisma.product.create({
    data: {
      code: 'C',
      name: 'Produk C - Logam Mulia Galeri 24',
      brandName: 'GALERI 24',
      vendorName: 'PT Pegadaian Galeri Dua Empat',
      vendorCode: 'PROD-C',
      authorizedPickers: [
        { name: 'Rudi Hartono', idNo: 'KTP 3173030303870003', org: 'PT Galeri 24' },
      ],
    },
  });

  const skus = [
    // Produk A (ANTAM)
    { code: 'PA-005G', name: 'Emas ANTAM 5 g', productCode: 'A', nominalWeight: 5, purity: '999.9', weightTolerance: 0.01, abcClass: 'C' },
    { code: 'PA-010G', name: 'Emas ANTAM 10 g', productCode: 'A', nominalWeight: 10, purity: '999.9', weightTolerance: 0.01, abcClass: 'B' },
    { code: 'PA-025G', name: 'Emas ANTAM 25 g', productCode: 'A', nominalWeight: 25, purity: '999.9', weightTolerance: 0.01, abcClass: 'B' },
    { code: 'PA-050G', name: 'Emas ANTAM 50 g', productCode: 'A', nominalWeight: 50, purity: '999.9', weightTolerance: 0.01, abcClass: 'B' },
    { code: 'PA-100G', name: 'Emas ANTAM 100 g', productCode: 'A', nominalWeight: 100, purity: '999.9', weightTolerance: 0.01, abcClass: 'B' },
    { code: 'PA-500G', name: 'Emas ANTAM 500 g', productCode: 'A', nominalWeight: 500, purity: '999.9', weightTolerance: 0.05, abcClass: 'A' },
    { code: 'PA-1000G', name: 'Emas ANTAM 1000 g', productCode: 'A', nominalWeight: 1000, purity: '999.9', weightTolerance: 0.05, abcClass: 'A' },
    // Produk B (UBS)
    { code: 'PB-005G', name: 'Emas UBS 5 g', productCode: 'B', nominalWeight: 5, purity: '999.9', weightTolerance: 0.01, abcClass: 'C' },
    { code: 'PB-010G', name: 'Emas UBS 10 g', productCode: 'B', nominalWeight: 10, purity: '999.9', weightTolerance: 0.01, abcClass: 'B' },
    { code: 'PB-025G', name: 'Emas UBS 25 g', productCode: 'B', nominalWeight: 25, purity: '999.9', weightTolerance: 0.01, abcClass: 'B' },
    { code: 'PB-050G', name: 'Emas UBS 50 g', productCode: 'B', nominalWeight: 50, purity: '999.9', weightTolerance: 0.01, abcClass: 'B' },
    { code: 'PB-100G', name: 'Emas UBS 100 g', productCode: 'B', nominalWeight: 100, purity: '999.9', weightTolerance: 0.01, abcClass: 'B' },
    // Produk C (GALERI 24)
    { code: 'PC-010G', name: 'Emas Galeri 24 10 g', productCode: 'C', nominalWeight: 10, purity: '999.9', weightTolerance: 0.01, abcClass: 'B' },
    { code: 'PC-025G', name: 'Emas Galeri 24 25 g', productCode: 'C', nominalWeight: 25, purity: '999.9', weightTolerance: 0.01, abcClass: 'B' },
    { code: 'PC-050G', name: 'Emas Galeri 24 50 g', productCode: 'C', nominalWeight: 50, purity: '999.9', weightTolerance: 0.01, abcClass: 'B' },
    { code: 'PC-100G', name: 'Emas Galeri 24 100 g', productCode: 'C', nominalWeight: 100, purity: '999.9', weightTolerance: 0.01, abcClass: 'B' },
    { code: 'PC-500G', name: 'Emas Galeri 24 500 g', productCode: 'C', nominalWeight: 500, purity: '999.9', weightTolerance: 0.05, abcClass: 'A' },
  ];
  await prisma.skuMaster.createMany({ data: skus });

  // 4. Parameter Sistem (MD-009)
  console.log('4. Menginisialisasi Parameter Sistem V2.1 (MD-009)...');
  await prisma.systemParameter.createMany({
    data: [
      { key: 'MAX_CABINET_WEIGHT_KG', value: '400', dataType: 'NUMBER', description: 'Beban maksimum per lemari (kg)', updatedBy: 'AD01', approvedBy: 'KV01' },
      { key: 'MAX_LEVEL_WEIGHT_KG', value: '80', dataType: 'NUMBER', description: 'Beban maksimum per level rak (kg)', updatedBy: 'AD01', approvedBy: 'KV01' },
      { key: 'LOAD_WARNING_THRESHOLD_PCT', value: '80', dataType: 'NUMBER', description: 'Ambang peringatan beban lemari (%)', updatedBy: 'AD01', approvedBy: 'KV01' },
      { key: 'MAX_CABINET_UTIL_DIFF_PTS', value: '10', dataType: 'NUMBER', description: 'Selisih utilisasi antar lemari maksimal (poin)', updatedBy: 'AD01', approvedBy: 'KV01' },
      { key: 'STAGING_SLA_HOURS', value: '2', dataType: 'NUMBER', description: 'SLA Staging sebelum putaway (jam)', updatedBy: 'AD01', approvedBy: 'KV01' },
      { key: 'TRANSIT_SLA_HOURS', value: '6', dataType: 'NUMBER', description: 'Batas waktu In-Transit Vault-Hub (jam)', updatedBy: 'AD01', approvedBy: 'KV01' },
      { key: 'HUB_INSURANCE_LIMIT_IDR', value: '5000000000', dataType: 'NUMBER', description: 'Limit nilai asuransi stok Hub (Rp 5 Miliar)', updatedBy: 'AD01', approvedBy: 'KV01' },
      { key: 'WOD_BACK_ENTRY_MAX_HOURS', value: '24', dataType: 'NUMBER', description: 'Batas back-entry WO Darurat setelah sistem pulih (jam)', updatedBy: 'AD01', approvedBy: 'KV01' },
      { key: 'MIN_PURITY', value: '999.9', dataType: 'NUMBER', description: 'Standar kadar minimum emas (24K)', updatedBy: 'AD01', approvedBy: 'KV01' },
      { key: 'WEIGHT_TOLERANCE_LE_100G', value: '0.01', dataType: 'NUMBER', description: 'Toleransi berat nominal <= 100g (gram)', updatedBy: 'AD01', approvedBy: 'KV01' },
      { key: 'WEIGHT_TOLERANCE_500_1000G', value: '0.05', dataType: 'NUMBER', description: 'Toleransi berat nominal 500g dan 1000g (gram)', updatedBy: 'AD01', approvedBy: 'KV01' },
      { key: 'IDLE_TIMEOUT_MINUTES', value: '10', dataType: 'NUMBER', description: 'Batas idle logout otomatis (menit)', updatedBy: 'AD01', approvedBy: 'KV01' },
      { key: 'MAX_LOGIN_ATTEMPTS', value: '5', dataType: 'NUMBER', description: 'Batas gagal login sebelum lockout akun', updatedBy: 'AD01', approvedBy: 'KV01' },
    ],
  });

  // 5. 16 Role & 20 User Uji V2.1 (PV01..AD01)
  console.log('5. Mendaftarkan User Uji V2.1 (PV01..AD01)...');
  const salt = await bcrypt.genSalt(10);
  const defaultPasswordHash = await bcrypt.hash('Password123!', salt);
  const defaultPinHash = await bcrypt.hash('123456', salt);

  const testUsers = [
    { userCode: 'PV01', username: 'pv01', fullName: 'Andi P. (Petugas Vault 1)', role: 'PETUGAS_VAULT', locationId: vault10.id, mfaEnabled: false },
    { userCode: 'PV02', username: 'pv02', fullName: 'Dedi K. (Petugas Vault 2)', role: 'PETUGAS_VAULT', locationId: vault10.id, mfaEnabled: false },
    { userCode: 'SV01', username: 'sv01', fullName: 'Rina A. (Supervisor Vault)', role: 'SUPERVISOR_VAULT', locationId: vault10.id, mfaEnabled: true },
    { userCode: 'KV01', username: 'kv01', fullName: 'Hendra W. (Kepala Vault)', role: 'KEPALA_VAULT', locationId: vault10.id, mfaEnabled: true },
    { userCode: 'QV01', username: 'qv01', fullName: 'Sari M. (Petugas Tagging & QC Vault)', role: 'PETUGAS_TAGGING_QC_VAULT', locationId: vault10.id, mfaEnabled: false },
    { userCode: 'PH01', username: 'ph01', fullName: 'Budi H. (Petugas Hub H01 - 1)', role: 'PETUGAS_HUB', locationId: hub20.id, mfaEnabled: false },
    { userCode: 'PH02', username: 'ph02', fullName: 'Eko S. (Petugas Hub H01 - 2)', role: 'PETUGAS_HUB', locationId: hub20.id, mfaEnabled: false },
    { userCode: 'SH01', username: 'sh01', fullName: 'Wahyudi P. (Supervisor Hub H01)', role: 'SUPERVISOR_HUB', locationId: hub20.id, mfaEnabled: true },
    { userCode: 'KH01', username: 'kh01', fullName: 'Dewi K. (Kepala Hub H01)', role: 'KEPALA_HUB', locationId: hub20.id, mfaEnabled: true },
    { userCode: 'PN01', username: 'pn01', fullName: 'Rizky F. (Penaksir Hub H01)', role: 'PENAKSIR_HUB', locationId: hub20.id, mfaEnabled: false },
    { userCode: 'KS01', username: 'ks01', fullName: 'Siti R. (Kasir Hub H01)', role: 'KASIR_HUB', locationId: hub20.id, mfaEnabled: false },
    { userCode: 'PH21', username: 'ph21', fullName: 'Fajar N. (Petugas Hub H02)', role: 'PETUGAS_HUB', locationId: hub21.id, mfaEnabled: false },
    { userCode: 'TR01', username: 'tr01', fullName: 'Maya L. (Treasury / Pengadaan)', role: 'TREASURY_PENGADAAN', locationId: vault10.id, mfaEnabled: false },
    { userCode: 'LG01', username: 'lg01', fullName: 'Rudi C. (Logistik / CIT)', role: 'LOGISTIK_CIT', locationId: vault10.id, mfaEnabled: false },
    { userCode: 'SC01', username: 'sc01', fullName: 'Bambang S. (Security Head)', role: 'SECURITY_HEAD', locationId: vault10.id, mfaEnabled: false },
    { userCode: 'IC01', username: 'ic01', fullName: 'Nadia I. (Inventory Controller)', role: 'INVENTORY_CONTROLLER', locationId: vault10.id, mfaEnabled: false },
    { userCode: 'FA01', username: 'fa01', fullName: 'Taufik F. (Finance Officer)', role: 'FINANCE_OFFICER', locationId: vault10.id, mfaEnabled: false },
    { userCode: 'RK01', username: 'rk01', fullName: 'Lestari R. (Risk Officer)', role: 'RISK_OFFICER', locationId: vault10.id, mfaEnabled: false },
    { userCode: 'IA01', username: 'ia01', fullName: 'Ir. Hendra G. (Internal Auditor)', role: 'INTERNAL_AUDITOR', locationId: vault10.id, mfaEnabled: false },
    { userCode: 'AD01', username: 'admin', fullName: 'System Administrator (AD01)', role: 'SUPER_ADMIN', locationId: vault10.id, mfaEnabled: true },
  ];

  const userByCode = {};
  for (const u of testUsers) {
    const createdUser = await prisma.user.create({
      data: {
        ...u,
        passwordHash: defaultPasswordHash,
        eSignPinHash: defaultPinHash,
      },
    });
    userByCode[u.userCode] = createdUser;
  }

  // 6. Struktur Zonasi & Lemari Unotek 10-karakter (Vault 10 & Hub 20)
  console.log('6. Membangun Master Zonasi & Lemari Unotek Vault (10) & Hub H01 (20)...');
  for (const prod of ['A', 'B', 'C']) {
    const numMap = { A: '01', B: '02', C: '03' };
    await createUnotekCabinet({
      locationId: vault10.id,
      warehouseCode: '10',
      zoneCode: `R1${prod}`,
      cabinetNumber: '01',
      zoneType: 'RECEIVING',
      name: `Vault Receiving Area Produk ${prod}`,
      lockedProduct: prod,
      allowedOwnership: 'COMPANY',
      levels: 1,
      binCols: ['A'],
      binRows: [1],
      posX: 0,
      posY: ['A', 'B', 'C'].indexOf(prod) * 1.5,
    });
    await createUnotekCabinet({
      locationId: vault10.id,
      warehouseCode: '10',
      zoneCode: `T1${prod}`,
      cabinetNumber: '01',
      zoneType: 'TAGGING_QC',
      name: `Vault Tagging & Quality Produk ${prod}`,
      lockedProduct: prod,
      allowedOwnership: 'COMPANY',
      levels: 1,
      binCols: ['A'],
      binRows: [1],
      posX: 2,
      posY: ['A', 'B', 'C'].indexOf(prod) * 1.5,
    });
    await createUnotekCabinet({
      locationId: vault10.id,
      warehouseCode: '10',
      zoneCode: `S1${prod}`,
      cabinetNumber: numMap[prod],
      zoneType: 'STAGING',
      name: `Vault Staging Room Produk ${prod}`,
      lockedProduct: prod,
      allowedOwnership: 'COMPANY',
      levels: 1,
      binCols: ['A'],
      binRows: [1],
      posX: 4,
      posY: ['A', 'B', 'C'].indexOf(prod) * 1.5,
    });
    await createUnotekCabinet({
      locationId: vault10.id,
      warehouseCode: '10',
      zoneCode: `Q1${prod}`,
      cabinetNumber: numMap[prod],
      zoneType: 'QUARANTINE',
      name: `Vault Quarantine Produsen ${prod}`,
      lockedProduct: prod,
      allowedOwnership: 'VENDOR_DEFECT',
      levels: 1,
      binCols: ['A'],
      binRows: [1],
      posX: 6,
      posY: ['A', 'B', 'C'].indexOf(prod) * 1.5,
    });
  }

  const vaultStorageDefs = [
    { zone: 'V1A', cab: '01', prod: 'A', posX: 10, posY: 0 },
    { zone: 'V1A', cab: '02', prod: 'A', posX: 12, posY: 0 },
    { zone: 'V1A', cab: '03', prod: 'A', posX: 14, posY: 0 },
    { zone: 'V1B', cab: '04', prod: 'B', posX: 10, posY: 3 },
    { zone: 'V1B', cab: '05', prod: 'B', posX: 12, posY: 3 },
    { zone: 'V1C', cab: '06', prod: 'C', posX: 10, posY: 6 },
    { zone: 'V1C', cab: '07', prod: 'C', posX: 12, posY: 6 },
    { zone: 'V1C', cab: '08', prod: 'C', posX: 14, posY: 6 },
  ];

  for (const def of vaultStorageDefs) {
    await createUnotekCabinet({
      locationId: vault10.id,
      warehouseCode: '10',
      zoneCode: def.zone,
      cabinetNumber: def.cab,
      zoneType: 'VAULT_STORAGE',
      name: `Vault Lemari ${def.cab} (Produk ${def.prod})`,
      lockedProduct: def.prod,
      allowedOwnership: 'COMPANY',
      levels: 5,
      binCols: ['A', 'B', 'C'],
      binRows: [1, 2, 3],
      posX: def.posX,
      posY: def.posY,
    });
  }

  const hubZoneConfigs = [
    { prefix: 'R1', zoneType: 'RECEIVING', ownership: 'COMPANY', levels: 1, cols: ['A'], rows: [1] },
    { prefix: 'T1', zoneType: 'TAGGING_QC', ownership: 'COMPANY', levels: 1, cols: ['A'], rows: [1] },
    { prefix: 'S1', zoneType: 'STAGING', ownership: 'COMPANY', levels: 1, cols: ['A'], rows: [1] },
    { prefix: 'Q1', zoneType: 'QUARANTINE', ownership: 'VENDOR_DEFECT', levels: 1, cols: ['A'], rows: [1] },
    { prefix: 'H1', zoneType: 'HUB_STORAGE', ownership: 'COMPANY', levels: 3, cols: ['A', 'B'], rows: [1, 2, 3] },
    { prefix: 'D1', zoneType: 'DISPLAY', ownership: 'COMPANY', levels: 1, cols: ['A', 'B'], rows: [1, 2] },
    { prefix: 'G1', zoneType: 'PAWN_COLLATERAL', ownership: 'PAWN', levels: 2, cols: ['A', 'B'], rows: [1, 2] },
    { prefix: 'N1', zoneType: 'CUSTODY', ownership: 'CUSTODY', levels: 2, cols: ['A', 'B'], rows: [1, 2] },
  ];

  for (const cfg of hubZoneConfigs) {
    for (const [idx, prod] of ['A', 'B', 'C'].entries()) {
      const cabNum = `0${idx + 1}`;
      await createUnotekCabinet({
        locationId: hub20.id,
        warehouseCode: '20',
        zoneCode: `${cfg.prefix}${prod}`,
        cabinetNumber: cabNum,
        zoneType: cfg.zoneType,
        name: `Hub H01 ${cfg.zoneType} Produk ${prod}`,
        lockedProduct: prod,
        allowedOwnership: cfg.ownership,
        levels: cfg.levels,
        binCols: cfg.cols,
        binRows: cfg.rows,
        posX: idx * 2,
        posY: hubZoneConfigs.indexOf(cfg) * 2,
      });
    }
  }

  // Ambil referensi drawer yang dibutuhkan
  const drawerCodes = [
    '10-V1A-01-1-A1',
    '10-V1A-02-3-B2',
    '10-V1B-04-1-A1',
    '10-V1C-06-1-A1',
    '10-R1A-01-1-A1',
    '10-S1A-01-1-A1',
    '10-Q1A-01-1-A1',
    '20-H1A-01-1-A1',
    '20-G1C-03-1-A1',
    '20-N1A-01-1-A1',
  ];
  const drawerRows = await prisma.drawer.findMany({
    where: { code: { in: drawerCodes } },
    include: { slot: { include: { cabinet: true } } },
  });
  const drawerMap = Object.fromEntries(drawerRows.map((d) => [d.code, d]));

  // 7. Transaksi Uji End-to-End Saling Terhubung
  console.log('7. Mengisi Data Transaksi Uji End-to-End UAT V2.1...');

  // 7a. Stok Tersimpan di Vault (IN_VAULT)
  const vaultItems = [
    { id: 'PA100-26-0001', productCode: 'A', skuCode: 'PA-100G', brand: 'ANTAM', weight: 100, actualWeight: 100.004, drawerCode: '10-V1A-01-1-A1' },
    { id: 'PA100-26-0002', productCode: 'A', skuCode: 'PA-100G', brand: 'ANTAM', weight: 100, actualWeight: 100.002, drawerCode: '10-V1A-02-3-B2' },
    { id: 'PA010-26-0001', productCode: 'A', skuCode: 'PA-010G', brand: 'ANTAM', weight: 10, actualWeight: 10.001, drawerCode: '10-V1A-01-1-A1' },
    { id: 'PB010-26-0001', productCode: 'B', skuCode: 'PB-010G', brand: 'UBS', weight: 10, actualWeight: 10.002, drawerCode: '10-V1B-04-1-A1' },
    { id: 'PC025-26-0001', productCode: 'C', skuCode: 'PC-025G', brand: 'GALERI 24', weight: 25, actualWeight: 25.003, drawerCode: '10-V1C-06-1-A1' },
  ];

  for (const it of vaultItems) {
    const drw = drawerMap[it.drawerCode];
    const qrHash = buildQrHash(it.id, it.skuCode, it.productCode, it.weight, '999.9');
    await prisma.item.create({
      data: {
        id: it.id,
        qrCode: `QR|${it.id}|${it.skuCode}|${it.productCode}|${it.weight}|999.9|${qrHash}`,
        qrHash,
        productCode: it.productCode,
        skuCode: it.skuCode,
        brand: it.brand,
        weight: it.weight,
        actualWeight: it.actualWeight,
        purity: '999.9',
        actualPurity: '999.9',
        ownershipType: 'COMPANY',
        qcStatus: 'PASSED',
        currentStatus: 'IN_VAULT',
        drawerId: drw.id,
        slotPosition: drw.code,
        notes: 'Stok awal tersimpan di Vault (IN_VAULT)',
      },
    });
    await prisma.itemHistory.create({
      data: {
        itemId: it.id,
        event: 'PUTAWAY_VAULT',
        actor: 'PV01',
        locationCode: 'VAULT-10',
        details: `Item ${it.id} (${it.skuCode} - ${it.brand}) tersimpan di bin ${drw.code}`,
      },
    });
  }

  // 7b. Alur Inbound 3 Tahap & Quarantine (INB-202612-0001 + WO-RCV-10-2612-0001)
  const inboundOrder = await prisma.inboundOrder.create({
    data: {
      id: 'INB-202612-0001',
      supplierName: 'PT ANTAM Tbk',
      status: 'RECEIVING',
      notes: 'ASN Uji Inbound 3 Tahap & Quarantine V2.1',
      requestedBy: 'TR01',
      approvedBy: 'KV01',
      receivedBy: 'PV01',
      expectedDate: new Date(),
      lines: {
        create: [
          { goldBrand: 'A', weightGrams: 100, purity: '999.9', qtyRequested: 2, qtyReceived: 2 },
          { goldBrand: 'A', weightGrams: 25, purity: '999.9', qtyRequested: 1, qtyReceived: 1 },
        ],
      },
    },
  });

  const woRcv = await prisma.workOrder.create({
    data: {
      woNumber: 'WO-RCV-10-2612-0001',
      woType: 'WO_RCV',
      status: 'APPROVED',
      warehouseCode: '10',
      locationId: vault10.id,
      productCode: 'A',
      ownershipType: 'COMPANY',
      referenceDoc: inboundOrder.id,
      sourceZoneCode: 'R1A',
      destZoneCode: 'S1A',
      plannedStart: new Date(),
      plannedEnd: new Date(Date.now() + 24 * 60 * 60 * 1000),
      totalPieces: 3,
      totalWeightGrams: 225,
      makerId: userByCode.PV01.id,
      verifierId: userByCode.SV01.id,
      approverId: userByCode.KV01.id,
      isLocked: true,
      notes: 'WO Penerimaan Barang Produsen A (ANTAM) terkait INB-202612-0001',
      signatures: {
        create: [
          {
            userId: userByCode.PV01.id,
            userName: userByCode.PV01.fullName,
            userRole: userByCode.PV01.role,
            signRole: 'MAKER',
            signMode: 'E_SIGN',
            otpVerified: true,
            pinVerified: true,
            signatureHash: buildSigHash('WO-RCV-10-2612-0001', 'MAKER', userByCode.PV01.id),
          },
          {
            userId: userByCode.SV01.id,
            userName: userByCode.SV01.fullName,
            userRole: userByCode.SV01.role,
            signRole: 'VERIFIER',
            signMode: 'E_SIGN',
            otpVerified: true,
            pinVerified: true,
            signatureHash: buildSigHash('WO-RCV-10-2612-0001', 'VERIFIER', userByCode.SV01.id),
          },
          {
            userId: userByCode.KV01.id,
            userName: userByCode.KV01.fullName,
            userRole: userByCode.KV01.role,
            signRole: 'APPROVER',
            signMode: 'E_SIGN',
            otpVerified: true,
            pinVerified: true,
            signatureHash: buildSigHash('WO-RCV-10-2612-0001', 'APPROVER', userByCode.KV01.id),
          },
        ],
      },
    },
  });

  const inboundItems = [
    {
      id: 'PA100-26-0010',
      productCode: 'A',
      skuCode: 'PA-100G',
      brand: 'ANTAM',
      weight: 100,
      actualWeight: null,
      actualPurity: null,
      ownershipType: 'COMPANY',
      qcStatus: 'PENDING',
      currentStatus: 'RECEIVED_UNTAGGED',
      drawerCode: '10-R1A-01-1-A1',
      notes: 'Siap uji Tagging QR & QC (10-T1A)',
      event: 'RECEIVED_AT_VAULT',
    },
    {
      id: 'PA100-26-0011',
      productCode: 'A',
      skuCode: 'PA-100G',
      brand: 'ANTAM',
      weight: 100,
      actualWeight: 100.002,
      actualPurity: '999.9',
      ownershipType: 'COMPANY',
      qcStatus: 'PASSED',
      currentStatus: 'PASSED_STAGING',
      drawerCode: '10-S1A-01-1-A1',
      notes: 'Lolos QC di Staging 10-S1A, siap uji Putaway WO-PTW',
      event: 'QC_PASSED_STAGING',
    },
    {
      id: 'PA025-26-0007',
      productCode: 'A',
      skuCode: 'PA-025G',
      brand: 'ANTAM',
      weight: 25,
      actualWeight: 24.970,
      actualPurity: '999.9',
      ownershipType: 'VENDOR_DEFECT',
      qcStatus: 'DEFECT',
      currentStatus: 'QUARANTINE',
      drawerCode: '10-Q1A-01-1-A1',
      notes: 'Defect berat (-0.030g) di Quarantine 10-Q1A, siap uji WO-DFR (Surat PA/QA/112/2026)',
      event: 'QC_DEFECT_QUARANTINE',
    },
  ];

  for (const it of inboundItems) {
    const drw = drawerMap[it.drawerCode];
    const qrHash = buildQrHash(it.id, it.skuCode, it.productCode, it.weight, '999.9');
    await prisma.item.create({
      data: {
        id: it.id,
        qrCode: `QR|${it.id}|${it.skuCode}|${it.productCode}|${it.weight}|999.9|${qrHash}`,
        qrHash,
        productCode: it.productCode,
        skuCode: it.skuCode,
        brand: it.brand,
        weight: it.weight,
        actualWeight: it.actualWeight,
        purity: '999.9',
        actualPurity: it.actualPurity,
        ownershipType: it.ownershipType,
        qcStatus: it.qcStatus,
        currentStatus: it.currentStatus,
        drawerId: drw.id,
        slotPosition: drw.code,
        inboundOrderId: inboundOrder.id,
        notes: it.notes,
      },
    });
    await prisma.workOrderItem.create({
      data: {
        workOrderId: woRcv.id,
        itemId: it.id,
        skuCode: it.skuCode,
        nominalWeight: it.weight,
        actualWeight: it.actualWeight,
        destDrawerCode: drw.code,
      },
    });
    await prisma.itemHistory.create({
      data: {
        itemId: it.id,
        event: it.event,
        actor: 'PV01',
        locationCode: 'VAULT-10',
        woNumber: woRcv.woNumber,
        details: it.notes,
      },
    });
  }

  // 7c. Alur Transfer Vault ke Hub (PO-202612-0001 + WO-TRF-20-2612-0001)
  const poTransfer = await prisma.purchaseOrder.create({
    data: {
      id: 'PO-202612-0001',
      sourceLocId: vault10.id,
      destLocId: hub20.id,
      status: 'SUBMITTED_TO_HO',
      requestedBy: 'KH01',
      outletApprovedBy: 'KH01',
      notes: 'Permintaan transfer 2 x PA-010G (ANTAM) dari Vault 10 ke Hub H01 (20)',
      requestLines: {
        create: [
          {
            goldBrand: 'A',
            weightGrams: 10,
            qtyRequested: 2,
            qtyFulfilled: 0,
          },
        ],
      },
    },
  });

  await prisma.workOrder.create({
    data: {
      woNumber: 'WO-TRF-20-2612-0001',
      woType: 'WO_TRF',
      status: 'APPROVED',
      warehouseCode: '20',
      locationId: vault10.id,
      destLocationId: hub20.id,
      productCode: 'A',
      ownershipType: 'COMPANY',
      referenceDoc: poTransfer.id,
      sourceZoneCode: 'V1A',
      destZoneCode: 'R1A',
      plannedStart: new Date(),
      plannedEnd: new Date(Date.now() + 24 * 60 * 60 * 1000),
      totalPieces: 2,
      totalWeightGrams: 20,
      makerId: userByCode.PH01.id,
      verifierId: userByCode.SH01.id,
      approverId: userByCode.KH01.id,
      isLocked: true,
      notes: 'WO Transfer 2 x PA-010G (ANTAM) Vault 10 -> Hub H01 (20)',
      signatures: {
        create: [
          {
            userId: userByCode.PH01.id,
            userName: userByCode.PH01.fullName,
            userRole: userByCode.PH01.role,
            signRole: 'MAKER',
            signMode: 'E_SIGN',
            otpVerified: true,
            pinVerified: true,
            signatureHash: buildSigHash('WO-TRF-20-2612-0001', 'MAKER', userByCode.PH01.id),
          },
          {
            userId: userByCode.SH01.id,
            userName: userByCode.SH01.fullName,
            userRole: userByCode.SH01.role,
            signRole: 'VERIFIER',
            signMode: 'E_SIGN',
            otpVerified: true,
            pinVerified: true,
            signatureHash: buildSigHash('WO-TRF-20-2612-0001', 'VERIFIER', userByCode.SH01.id),
          },
          {
            userId: userByCode.KH01.id,
            userName: userByCode.KH01.fullName,
            userRole: userByCode.KH01.role,
            signRole: 'APPROVER',
            signMode: 'E_SIGN',
            otpVerified: true,
            pinVerified: true,
            signatureHash: buildSigHash('WO-TRF-20-2612-0001', 'APPROVER', userByCode.KH01.id),
          },
        ],
      },
    },
  });

  // 7d. 50 Pool Tag RFID Hub H01 & 3 Item Aktif Ter-Pairing 1:1:1
  console.log('8. Mendaftarkan 50 Tag RFID Hub H01 & 3 Item Aktif Ter-Pairing...');
  const rfidBatch = Array.from({ length: 50 }, (_, i) => ({
    epc: `E28011606000020A1B${String(i + 1).padStart(6, '0')}`,
    batchCode: 'TAG-H01-2612-01',
    locationId: hub20.id,
    status: 'AVAILABLE',
  }));
  await prisma.rfidTagPool.createMany({ data: rfidBatch });

  const hubItems = [
    {
      id: 'PA010-26-0050',
      rfcEpc: 'E28011606000020A1B000001',
      productCode: 'A',
      skuCode: 'PA-010G',
      brand: 'ANTAM',
      weight: 10,
      actualWeight: 10.001,
      ownershipType: 'COMPANY',
      sbgNumber: null,
      custodyNumber: null,
      cifNumber: null,
      drawerCode: '20-H1A-01-1-A1',
      notes: 'Stok COMPANY Hub H01 (siap uji Opening Display WO-INT, Penjualan WO-ISH, dan Retur WO-RTV)',
    },
    {
      id: 'PC025-26-0088',
      rfcEpc: 'E28011606000020A1B000002',
      productCode: 'C',
      skuCode: 'PC-025G',
      brand: 'GALERI 24',
      weight: 25,
      actualWeight: 25.002,
      ownershipType: 'PAWN',
      sbgNumber: '20-2612-00088',
      custodyNumber: null,
      cifNumber: '0012345',
      drawerCode: '20-G1C-03-1-A1',
      notes: 'Agunan Gadai SBG 20-2612-00088 (siap uji blokir jual & tebus gadai)',
    },
    {
      id: 'PA005-26-0015',
      rfcEpc: 'E28011606000020A1B000003',
      productCode: 'A',
      skuCode: 'PA-005G',
      brand: 'ANTAM',
      weight: 5,
      actualWeight: 5.001,
      ownershipType: 'CUSTODY',
      sbgNumber: null,
      custodyNumber: 'TTP-20-2612-0015',
      cifNumber: '0012345',
      drawerCode: '20-N1A-01-1-A1',
      notes: 'Titipan Nasabah TTP-20-2612-0015 (siap uji ambil titipan)',
    },
  ];

  for (const it of hubItems) {
    const drw = drawerMap[it.drawerCode];
    const qrHash = buildQrHash(it.id, it.skuCode, it.productCode, it.weight, '999.9');
    await prisma.item.create({
      data: {
        id: it.id,
        qrCode: `QR|${it.id}|${it.skuCode}|${it.productCode}|${it.weight}|999.9|${qrHash}`,
        qrHash,
        rfidTag: it.rfcEpc,
        productCode: it.productCode,
        skuCode: it.skuCode,
        brand: it.brand,
        weight: it.weight,
        actualWeight: it.actualWeight,
        purity: '999.9',
        actualPurity: '999.9',
        ownershipType: it.ownershipType,
        qcStatus: 'PASSED',
        sbgNumber: it.sbgNumber,
        custodyNumber: it.custodyNumber,
        cifNumber: it.cifNumber,
        currentStatus: 'IN_HUB',
        drawerId: drw.id,
        slotPosition: drw.code,
        notes: it.notes,
      },
    });

    await prisma.rfidTagPool.update({
      where: { epc: it.rfcEpc },
      data: {
        status: 'ASSIGNED',
        assignedItemId: it.id,
        assignedAt: new Date(),
      },
    });

    await prisma.itemHistory.create({
      data: {
        itemId: it.id,
        event: 'HUB_PUTAWAY_RFID_PAIRED',
        actor: 'PH01',
        locationCode: 'HUB-20',
        details: `Item ${it.id} (${it.ownershipType}) ter-pairing RFID ${it.rfcEpc} di bin ${drw.code}`,
      },
    });
  }

  // 8. Sinkronisasi currentWeightKg pada Drawer & Cabinet berdasarkan item aktif
  console.log('9. Menyinkronkan currentWeightKg pada Drawer dan Cabinet...');
  const activeItems = await prisma.item.findMany({
    where: { drawerId: { not: null } },
    select: { drawerId: true, weight: true, actualWeight: true },
  });

  const weightByDrawer = {};
  for (const item of activeItems) {
    const wtKg = Number(item.actualWeight || item.weight || 0) / 1000;
    weightByDrawer[item.drawerId] = (weightByDrawer[item.drawerId] || 0) + wtKg;
  }

  for (const [drawerId, totalKg] of Object.entries(weightByDrawer)) {
    await prisma.drawer.update({
      where: { id: drawerId },
      data: { currentWeightKg: Number(totalKg.toFixed(6)) },
    });
  }

  const allCabinets = await prisma.cabinet.findMany({
    include: { slots: { include: { drawers: { select: { currentWeightKg: true } } } } },
  });
  for (const cab of allCabinets) {
    let cabWeight = 0;
    cab.slots.forEach((s) => s.drawers.forEach((d) => {
      cabWeight += Number(d.currentWeightKg || 0);
    }));
    if (cabWeight > 0) {
      await prisma.cabinet.update({
        where: { id: cab.id },
        data: { currentWeightKg: Number(cabWeight.toFixed(6)) },
      });
    }
  }

  // 9. Register Nomor Seri Form WO Darurat (MD-012: WOD-10-0001..0050 & WOD-20-0001..0050)
  console.log('10. Mendaftarkan 100 Buku Seri Form WO Darurat (WOD-10 & WOD-20)...');
  const wodVault = Array.from({ length: 50 }, (_, i) => ({
    wodNumber: `WOD-10-${String(i + 1).padStart(4, '0')}`,
    warehouseCode: '10',
    holderUserId: 'SV01',
    status: 'UNUSED',
  }));
  const wodHub = Array.from({ length: 50 }, (_, i) => ({
    wodNumber: `WOD-20-${String(i + 1).padStart(4, '0')}`,
    warehouseCode: '20',
    holderUserId: 'SH01',
    status: 'UNUSED',
  }));
  await prisma.emergencyWoRegister.createMany({ data: [...wodVault, ...wodHub] });

  // 10. Audit Trail Perdana
  await prisma.auditTrail.create({
    data: {
      action: 'SYSTEM_INITIALIZATION_V2',
      actor: 'AD01',
      locationCode: 'VAULT-10',
      details: 'Master Seeder Terintegrasi UAT V2.1: 17 Role, 20 User, 3 Produk (ANTAM/UBS/GALERI 24), 17 SKU, Zonasi & Lemari Unotek, Inbound INB-202612-0001 + WO-RCV, Transfer PO-202612-0001 + WO-TRF, 50 Tag RFID, 11 Item Uji, & 100 Form WOD.',
    },
  });

  console.log('=== MASTER SEEDING TERINTEGRASI WMS V2.1 SELESAI DENGAN SUKSES! ===');
}

main()
  .catch((e) => {
    console.error('Error saat seeding database:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
