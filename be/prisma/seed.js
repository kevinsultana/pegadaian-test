const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { syncCabinetBuiltInBoxes } = require('../src/utils/wmsHelpers');

const prisma = new PrismaClient();

function buildDefaultLevelConfigs(levels = 4, capacity = 8, sizeCategory = 'SEDANG') {
  return Array.from({ length: levels }, (_, idx) => ({
    level: idx + 1,
    widthType: 'SINGLE',
    capacity,
    sizeCategory,
  }));
}

async function main() {
  console.log('--- Seeding Master Data WMS-PGD (Snapshot Localhost) ---');

  // 1. Role Masters
  const roles = [
    {
      code: 'SUPER_ADMIN',
      name: 'Super Administrator',
      description: 'Akses penuh seluruh modul, workflow, dan master data',
      permissions: ['ALL_ACCESS'],
      isSystem: true,
    },
    {
      code: 'ROLE_RCV',
      name: 'Petugas Penerimaan & Pengeluaran',
      description: 'Eksekusi WO-RCV, WO-HLD, WO-RSM, WO-TQC, WO-QRT, WO-STG, Unseal/Re-Seal, & Encode RFID.',
      permissions: ['EXEC_RCV'],
      isSystem: true,
    },
    {
      code: 'ROLE_CST',
      name: 'Petugas Penyimpan (Custodian)',
      description: 'Eksekusi WO-PTW, WO-MOV, Picking Box/RFID, & WO-OPN (Stock Opname).',
      permissions: ['EXEC_CST', 'OPNAME'],
      isSystem: true,
    },
    {
      code: 'ROLE_SPV',
      name: 'SPV Operasional & Procurement',
      description: 'Buat PO-GLD, DEP-CST/WDR-CST, SO-VLT, Rilis Root WO, & Pantau Stock Card.',
      permissions: ['ORDERS', 'WO_CENTER', 'STOCK_CARD'],
      isSystem: true,
    },
    {
      code: 'ROLE_ADM',
      name: 'Supervisor / Kepala Gudang / Admin',
      description: 'Approval PO-GLD, Disposisi WO-QRT, Approval Opname, Master Lokasi 10-Digit & Filter Dinamis.',
      permissions: ['APPROVE', 'MASTER', 'ORDERS', 'WO_CENTER', 'STOCK_CARD'],
      isSystem: true,
    },
    {
      code: 'ROLE_AUD',
      name: 'Auditor / Internal Control (Read-Only)',
      description: 'Akses baca penuh Stock Card, Audit Trail, Surat Jalan, & Riwayat WO.',
      permissions: ['READ_ONLY', 'STOCK_CARD', 'AUDIT'],
      isSystem: true,
    },
  ];
  for (const r of roles) {
    await prisma.roleMaster.upsert({
      where: { code: r.code },
      update: { name: r.name, description: r.description, permissions: r.permissions, isSystem: r.isSystem },
      create: r,
    });
  }

  // 2. Locations (Gudang / WH)
  const locationsData = [
    {
      code: 'OUTLET-VAULT',
      warehouseCode: '10',
      name: 'HO',
      type: 'VAULT',
      address: 'Kantor Pusat Pegadaian',
    },
    {
      code: 'JKT-HUB',
      warehouseCode: '20',
      name: 'Jakarta Hub',
      type: 'HUB',
      address: 'jakarta',
    },
    {
      code: 'SBY-HUB',
      warehouseCode: '21',
      name: 'Surabaya Hub',
      type: 'HUB',
      address: 'surabaya',
    },
  ];

  const locationMap = {};
  for (const loc of locationsData) {
    const existingLoc = await prisma.location.findFirst({
      where: { OR: [{ code: loc.code }, { warehouseCode: loc.warehouseCode }] },
    });
    const saved = existingLoc
      ? await prisma.location.update({
          where: { id: existingLoc.id },
          data: {
            code: loc.code,
            warehouseCode: loc.warehouseCode,
            name: loc.name,
            type: loc.type,
            address: loc.address,
          },
        })
      : await prisma.location.create({ data: loc });
    locationMap[loc.code] = saved;
  }

  // 3. Users & Penugasan Multi-Outlet (UserLocation)
  const defaultPasswordHash = await bcrypt.hash('Password123!', 10);
  const usersData = [
    {
      userCode: 'SA-01',
      username: 'admin',
      fullName: 'Super Administrator',
      role: 'SUPER_ADMIN',
      passwordHash: '$2a$10$EiQMNVg6FREH392Ys2gN6.X6wr5jKk5t5SL/En9yxNc8ZOzWYVNJy',
      isActive: true,
      locationId: locationMap['OUTLET-VAULT'].id,
      outletCodes: ['OUTLET-VAULT', 'JKT-HUB', 'SBY-HUB'],
    },
    {
      userCode: 'SPV-01',
      username: 'spv_ops',
      fullName: 'Dewi (SPV Operasional & Procurement)',
      role: 'ROLE_SPV',
      passwordHash: defaultPasswordHash,
      isActive: true,
      locationId: locationMap['OUTLET-VAULT'].id,
      outletCodes: ['OUTLET-VAULT', 'JKT-HUB', 'SBY-HUB'],
    },
    {
      userCode: 'ADM-01',
      username: 'adm_vault',
      fullName: 'Hendra (Kepala Gudang / Admin)',
      role: 'ROLE_ADM',
      passwordHash: defaultPasswordHash,
      isActive: true,
      locationId: locationMap['OUTLET-VAULT'].id,
      outletCodes: ['OUTLET-VAULT', 'JKT-HUB', 'SBY-HUB'],
    },
    {
      userCode: 'RCV-01',
      username: 'rcv_vault',
      fullName: 'Andi (Petugas Penerimaan & Segel Vault)',
      role: 'ROLE_RCV',
      passwordHash: defaultPasswordHash,
      isActive: true,
      locationId: locationMap['OUTLET-VAULT'].id,
      outletCodes: ['OUTLET-VAULT'],
    },
    {
      userCode: 'CST-01',
      username: 'cst_vault',
      fullName: 'Budi (Petugas Penyimpan Vault)',
      role: 'ROLE_CST',
      passwordHash: defaultPasswordHash,
      isActive: true,
      locationId: locationMap['OUTLET-VAULT'].id,
      outletCodes: ['OUTLET-VAULT'],
    },
    {
      userCode: 'CST-02',
      username: 'cst_hub',
      fullName: 'Candra (Petugas Penyimpan Jakarta Hub)',
      role: 'ROLE_CST',
      passwordHash: defaultPasswordHash,
      isActive: true,
      locationId: locationMap['JKT-HUB'].id,
      outletCodes: ['JKT-HUB', 'SBY-HUB'],
    },
    {
      userCode: 'AUD-01',
      username: 'auditor',
      fullName: 'Irwan (Auditor Internal)',
      role: 'ROLE_AUD',
      passwordHash: defaultPasswordHash,
      isActive: true,
      locationId: locationMap['OUTLET-VAULT'].id,
      outletCodes: ['OUTLET-VAULT', 'JKT-HUB', 'SBY-HUB'],
    },
  ];

  for (const u of usersData) {
    const existingUser = await prisma.user.findFirst({
      where: { OR: [{ username: u.username }, { userCode: u.userCode }] },
    });
    const savedUser = existingUser
      ? await prisma.user.update({
          where: { id: existingUser.id },
          data: {
            userCode: u.userCode,
            username: u.username,
            fullName: u.fullName,
            role: u.role,
            passwordHash: u.passwordHash,
            isActive: u.isActive,
            locationId: u.locationId,
          },
        })
      : await prisma.user.create({
          data: {
            userCode: u.userCode,
            username: u.username,
            fullName: u.fullName,
            role: u.role,
            passwordHash: u.passwordHash,
            isActive: u.isActive,
            locationId: u.locationId,
          },
        });

    for (const oCode of u.outletCodes) {
      const loc = locationMap[oCode];
      if (!loc) continue;
      await prisma.userLocation.upsert({
        where: { userId_locationId: { userId: savedUser.id, locationId: loc.id } },
        update: { isDefault: loc.id === u.locationId },
        create: { userId: savedUser.id, locationId: loc.id, isDefault: loc.id === u.locationId },
      });
    }
  }

  // 3b. Master Perangkat Scanner & Kunci Hak Akses Peran
  const scannersData = [
    {
      scannerCode: 'SCN-RCV-01',
      name: 'Tablet QR Meja QC & Segel Vault 10',
      techType: 'QR_OFFLINE',
      locationId: locationMap['OUTLET-VAULT'].id,
      allowedRoles: ['ROLE_RCV'],
      isActive: true,
    },
    {
      scannerCode: 'SCN-TRF-01',
      name: 'Encoder RFID & QR Pengeluaran Vault 10',
      techType: 'RFID_PRINTER_ENCODER',
      locationId: locationMap['OUTLET-VAULT'].id,
      allowedRoles: ['ROLE_RCV'],
      isActive: true,
    },
    {
      scannerCode: 'SCN-CST-01',
      name: 'Tablet QR Brankas Custodian Vault 10',
      techType: 'QR_OFFLINE',
      locationId: locationMap['OUTLET-VAULT'].id,
      allowedRoles: ['ROLE_CST'],
      isActive: true,
    },
    {
      scannerCode: 'SCN-HUB-01',
      name: 'Gerbang & Handheld RFID Jakarta Hub (20)',
      techType: 'RFID_GATE',
      locationId: locationMap['JKT-HUB'].id,
      allowedRoles: ['ROLE_CST'],
      isActive: true,
    },
    {
      scannerCode: 'SCN-SBY-01',
      name: 'Handheld RFID Surabaya Hub (21)',
      techType: 'RFID_HANDHELD',
      locationId: locationMap['SBY-HUB'].id,
      allowedRoles: ['ROLE_CST'],
      isActive: true,
    },
    {
      scannerCode: 'WEB-OFFICE-01',
      name: 'Terminal Browser Kantor (SPV / Admin / Auditor)',
      techType: 'WEB_BROWSER',
      locationId: null,
      allowedRoles: ['SUPER_ADMIN', 'ROLE_SPV', 'ROLE_ADM', 'ROLE_AUD'],
      isActive: true,
    },
  ];
  for (const sc of scannersData) {
    await prisma.scannerDevice.upsert({
      where: { scannerCode: sc.scannerCode },
      update: {
        name: sc.name,
        techType: sc.techType,
        locationId: sc.locationId,
        allowedRoles: sc.allowedRoles,
        isActive: sc.isActive,
      },
      create: sc,
    });
  }

  // 4. Tipe Zona
  const zoneTypesData = [
    { code: 'C', name: 'Quality Control', description: 'QC barang', color: '#0284c7', isActive: true },
    { code: 'H', name: 'Hub RFID', description: 'Lemari penyimpanan bulk RFID Hub 20', color: '#4f46e5', isActive: true },
    { code: 'Q', name: 'Quarantine & Hold', description: 'Zona karantina defect & pending cut-off', color: '#d97706', isActive: true },
    { code: 'R', name: 'Receiving', description: 'penerimaan barang', color: '#0d9488', isActive: true },
    { code: 'S', name: 'Staging', description: 'Staging barang sebelum masuk vault', color: '#9333ea', isActive: true },
    { code: 'V', name: 'Vault Utama', description: 'Lemari penyimpanan utama Vault 10', color: '#047857', isActive: true },
  ];
  for (const z of zoneTypesData) {
    await prisma.zoneType.upsert({
      where: { code: z.code },
      update: { name: z.name, description: z.description, isActive: z.isActive },
      create: { code: z.code, name: z.name, description: z.description, isActive: z.isActive },
    });
    await prisma.$executeRaw`UPDATE "zone_types" SET "color" = ${z.color} WHERE "code" = ${z.code}`;
  }

  // 5. Produk & Merek
  const productsData = [
    { code: 'A', name: 'ANTAM', brandName: 'Merk ANTAM' },
    { code: 'G', name: 'Galeri24', brandName: 'Merk Galeri 24' },
    { code: 'H', name: 'Harta Dinata', brandName: 'Merk Harta Dinata' },
    { code: 'L', name: 'Lotus Archi', brandName: 'Merk Lotus Archi' },
    { code: 'U', name: 'UBS', brandName: 'Merk UBS' },
  ];
  for (const p of productsData) {
    await prisma.product.upsert({
      where: { code: p.code },
      update: { name: p.name, brandName: p.brandName },
      create: p,
    });
  }

  // 6. Denominasi Emas
  const denominationsData = [
    { weightGrams: 1, label: '1 gram', sortOrder: 1 },
    { weightGrams: 2, label: '2 gram', sortOrder: 2 },
    { weightGrams: 2.5, label: '2,5 gram', sortOrder: 0 },
    { weightGrams: 3, label: '3 gram', sortOrder: 3 },
    { weightGrams: 5, label: '5 gram', sortOrder: 4 },
    { weightGrams: 10, label: '10 gram', sortOrder: 5 },
    { weightGrams: 25, label: '25 gram', sortOrder: 7 },
    { weightGrams: 50, label: '50 gram', sortOrder: 8 },
    { weightGrams: 100, label: '100 gram', sortOrder: 9 },
    { weightGrams: 250, label: '250 gram', sortOrder: 6 },
    { weightGrams: 500, label: '500 gram', sortOrder: 10 },
    { weightGrams: 1000, label: '1.000 gram', sortOrder: 11 },
  ];
  for (const d of denominationsData) {
    await prisma.goldDenomination.upsert({
      where: { weightGrams: d.weightGrams },
      update: { label: d.label, isActive: true, sortOrder: d.sortOrder },
      create: { weightGrams: d.weightGrams, label: d.label, isActive: true, sortOrder: d.sortOrder },
    });
  }

  // 7. Produsen (Suppliers)
  const suppliersData = [
    { code: 'ANTAM', name: 'PT Aneka Tambang Tbk', contact: null, productCodes: ['A'] },
    { code: 'GALERI24', name: 'PT Pegadaian', contact: null, productCodes: ['G'] },
    { code: 'HARTADINATA', name: 'Hartadinata Abadi Tbk', contact: null, productCodes: ['H'] },
    { code: 'LOTUS', name: 'Lotus lingga Pratama', contact: null, productCodes: ['L'] },
    { code: 'UBS GOLD', name: 'PT Untung Bersama Sejahtera', contact: null, productCodes: ['U'] },
  ];
  for (const s of suppliersData) {
    await prisma.supplier.upsert({
      where: { code: s.code },
      update: { name: s.name, contact: s.contact, productCodes: s.productCodes },
      create: s,
    });
  }

  // 8. Master Lemari (MasterCabinet) dengan Kategori Ukuran & Aturan Merek
  const masterCabinetsData = [
    {
      code: 'LEMARI-01',
      name: 'Lemari Receiving Vault 01 (Kecil)',
      levels: 4,
      binCols: ['A', 'B', 'C', 'D'],
      binRows: [1, 2],
      maxBoxPerLevel: 8,
      sizeCategory: 'KECIL',
      levelConfigs: buildDefaultLevelConfigs(4, 8, 'KECIL'),
      allowedRules: [],
      description: '4 Lantai, Kolom A-D x Baris 1-2, kategori KECIL (0,5-10g), semua merek',
    },
    {
      code: 'LEMARI-02',
      name: 'Lemari QC Vault 01 (Kecil)',
      levels: 4,
      binCols: ['A', 'B', 'C', 'D'],
      binRows: [1, 2],
      maxBoxPerLevel: 8,
      sizeCategory: 'KECIL',
      levelConfigs: buildDefaultLevelConfigs(4, 8, 'KECIL'),
      allowedRules: [],
      description: '4 Lantai, Kolom A-D x Baris 1-2, kategori KECIL (0,5-10g), semua merek',
    },
    {
      code: 'LEMARI-03',
      name: 'Lemari Staging Vault 01 (Kecil)',
      levels: 4,
      binCols: ['A', 'B', 'C', 'D'],
      binRows: [1, 2],
      maxBoxPerLevel: 8,
      sizeCategory: 'KECIL',
      levelConfigs: buildDefaultLevelConfigs(4, 8, 'KECIL'),
      allowedRules: [],
      description: '4 Lantai, Kolom A-D x Baris 1-2, kategori KECIL (0,5-10g), semua merek',
    },
    {
      code: 'LEMARI-04',
      name: 'Lemari Karantina Vault 01 (Kecil)',
      levels: 4,
      binCols: ['A', 'B', 'C', 'D'],
      binRows: [1, 2],
      maxBoxPerLevel: 8,
      sizeCategory: 'KECIL',
      levelConfigs: buildDefaultLevelConfigs(4, 8, 'KECIL'),
      allowedRules: [],
      description: '4 Lantai, Kolom A-D x Baris 1-2, kategori KECIL (0,5-10g), semua merek',
    },
    {
      code: 'LEMARI-05',
      name: 'Lemari Vault 01 (Kecil • Antam & UBS)',
      levels: 4,
      binCols: ['A', 'B', 'C', 'D'],
      binRows: [1, 2],
      maxBoxPerLevel: 8,
      sizeCategory: 'KECIL',
      levelConfigs: buildDefaultLevelConfigs(4, 8, 'KECIL'),
      allowedRules: [{ brand: 'A', weights: [] }, { brand: 'U', weights: [] }],
      description: '4 Lantai, Kolom A-D x Baris 1-2, kategori KECIL, khusus Merk A & U',
    },
    {
      code: 'LEMARI-06',
      name: 'Lemari Vault 02 (Sedang • Antam)',
      levels: 4,
      binCols: ['A', 'B', 'C', 'D'],
      binRows: [1, 2],
      maxBoxPerLevel: 8,
      sizeCategory: 'SEDANG',
      levelConfigs: buildDefaultLevelConfigs(4, 8, 'SEDANG'),
      allowedRules: [{ brand: 'A', weights: [] }],
      description: '4 Lantai, Kolom A-D x Baris 1-2, kategori SEDANG (25-100g), khusus Merk A',
    },
    {
      code: 'LEMARI-07',
      name: 'Lemari Hub Jakarta 01 (Besar • Antam)',
      levels: 4,
      binCols: ['A', 'B', 'C', 'D'],
      binRows: [1, 2],
      maxBoxPerLevel: 8,
      sizeCategory: 'BESAR',
      levelConfigs: buildDefaultLevelConfigs(4, 8, 'BESAR'),
      allowedRules: [{ brand: 'A', weights: [] }],
      description: '4 Lantai, Kolom A-D x Baris 1-2, kategori BESAR (250-1000g), khusus Merk A',
    },
    {
      code: 'LEMARI-08',
      name: 'Lemari Cadangan 08 (Sedang)',
      levels: 4,
      binCols: ['A', 'B', 'C', 'D'],
      binRows: [1, 2],
      maxBoxPerLevel: 8,
      sizeCategory: 'SEDANG',
      levelConfigs: buildDefaultLevelConfigs(4, 8, 'SEDANG'),
      allowedRules: [],
      description: 'Unit siap ditempatkan • kategori SEDANG (25-100g)',
    },
    {
      code: 'LEMARI-09',
      name: 'Lemari Cadangan 09 (Besar)',
      levels: 4,
      binCols: ['A', 'B', 'C', 'D'],
      binRows: [1, 2],
      maxBoxPerLevel: 8,
      sizeCategory: 'BESAR',
      levelConfigs: buildDefaultLevelConfigs(4, 8, 'BESAR'),
      allowedRules: [],
      description: 'Unit siap ditempatkan • kategori BESAR (250-1000g)',
    },
    {
      code: 'LEMARI-10',
      name: 'Lemari Cadangan 10 (Kecil)',
      levels: 4,
      binCols: ['A', 'B', 'C', 'D'],
      binRows: [1, 2],
      maxBoxPerLevel: 8,
      sizeCategory: 'KECIL',
      levelConfigs: buildDefaultLevelConfigs(4, 8, 'KECIL'),
      allowedRules: [],
      description: 'Unit siap ditempatkan • kategori KECIL (0,5-10g)',
    },
  ];

  const masterCabinetMap = {};
  const masterCabinetObjMap = {};
  for (const mc of masterCabinetsData) {
    const id = crypto.randomUUID();
    await prisma.$executeRawUnsafe(
      `INSERT INTO master_cabinets (id, code, name, levels, "binCols", "binRows", "maxBoxPerLevel", "sizeCategory", "levelConfigs", "allowedRules", description, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5::text[], $6::int4[], $7, $8, $9::jsonb, $10::jsonb, $11, NOW(), NOW())
       ON CONFLICT (code) DO UPDATE SET
         name = EXCLUDED.name,
         levels = EXCLUDED.levels,
         "binCols" = EXCLUDED."binCols",
         "binRows" = EXCLUDED."binRows",
         "maxBoxPerLevel" = EXCLUDED."maxBoxPerLevel",
         "sizeCategory" = EXCLUDED."sizeCategory",
         "levelConfigs" = EXCLUDED."levelConfigs",
         "allowedRules" = EXCLUDED."allowedRules",
         description = EXCLUDED.description,
         "updatedAt" = NOW()`,
      id,
      mc.code,
      mc.name,
      mc.levels,
      mc.binCols,
      mc.binRows,
      mc.maxBoxPerLevel,
      mc.sizeCategory,
      JSON.stringify(mc.levelConfigs),
      JSON.stringify(mc.allowedRules),
      mc.description
    );
    const rows = await prisma.$queryRawUnsafe(`SELECT id, code FROM master_cabinets WHERE code = $1 LIMIT 1`, mc.code);
    masterCabinetMap[mc.code] = rows[0]?.id || id;
    masterCabinetObjMap[mc.code] = mc;
  }

  // 9. Penempatan Lemari (Cabinets) — semua terrelasi ke MasterCabinet LEMARI-01..07 (LEMARI-08..10 tersedia)
  const cabinetsData = [
    {
      code: '10R1A01',
      locationCode10: '10R1A011A1',
      warehouseCode: '10',
      zoneType: 'R',
      subZone: '1',
      productCode: '0',
      cabinetNumber: '01',
      locationCode: 'OUTLET-VAULT',
      masterCabinetCode: 'LEMARI-01',
    },
    {
      code: '10C1A01',
      locationCode10: '10C1A011A1',
      warehouseCode: '10',
      zoneType: 'C',
      subZone: '1',
      productCode: '0',
      cabinetNumber: '01',
      locationCode: 'OUTLET-VAULT',
      masterCabinetCode: 'LEMARI-02',
    },
    {
      code: '10S1A01',
      locationCode10: '10S1A011A1',
      warehouseCode: '10',
      zoneType: 'S',
      subZone: '1',
      productCode: '0',
      cabinetNumber: '01',
      locationCode: 'OUTLET-VAULT',
      masterCabinetCode: 'LEMARI-03',
    },
    {
      code: '10Q1A01',
      locationCode10: '10Q1A011A1',
      warehouseCode: '10',
      zoneType: 'Q',
      subZone: '1',
      productCode: '0',
      cabinetNumber: '01',
      locationCode: 'OUTLET-VAULT',
      masterCabinetCode: 'LEMARI-04',
    },
    {
      code: '10V1A01',
      locationCode10: '10V1A011A1',
      warehouseCode: '10',
      zoneType: 'V',
      subZone: '1',
      productCode: '0',
      cabinetNumber: '01',
      locationCode: 'OUTLET-VAULT',
      masterCabinetCode: 'LEMARI-05',
    },
    {
      code: '10V1A02',
      locationCode10: '10V1A021A1',
      warehouseCode: '10',
      zoneType: 'V',
      subZone: '1',
      productCode: '0',
      cabinetNumber: '02',
      locationCode: 'OUTLET-VAULT',
      masterCabinetCode: 'LEMARI-06',
    },
    {
      code: '20H1A01',
      locationCode10: '20H1A011A1',
      warehouseCode: '20',
      zoneType: 'H',
      subZone: '1',
      productCode: '0',
      cabinetNumber: '01',
      locationCode: 'JKT-HUB',
      masterCabinetCode: 'LEMARI-07',
    },
  ];

  for (const cab of cabinetsData) {
    const locId = locationMap[cab.locationCode].id;
    const masterId = masterCabinetMap[cab.masterCabinetCode];
    const mcObj = masterCabinetObjMap[cab.masterCabinetCode];
    const qrCode = `QR-${cab.code}`;
    const existingCab = await prisma.cabinet.findFirst({
      where: { OR: [{ code: cab.code }, { locationCode10: cab.locationCode10 }, { qrCode }] },
    });
    const cabPayload = {
      code: cab.code,
      locationCode10: cab.locationCode10,
      warehouseCode: cab.warehouseCode,
      zoneType: cab.zoneType,
      subZone: cab.subZone,
      productCode: cab.productCode,
      cabinetNumber: cab.cabinetNumber,
      name: mcObj.name,
      qrCode,
      locationId: locId,
      allowedRules: mcObj.allowedRules,
      status: 'ACTIVE',
    };
    const savedCab = existingCab
      ? await prisma.cabinet.update({ where: { id: existingCab.id }, data: cabPayload })
      : await prisma.cabinet.create({ data: cabPayload });
    await prisma.$executeRawUnsafe(
      `UPDATE cabinets
       SET levels = $1, "binCols" = $2::text[], "binRows" = $3::int4[], "sizeCategory" = $4, "masterCabinetId" = $5, "updatedAt" = NOW()
       WHERE id = $6`,
      mcObj.levels,
      mcObj.binCols,
      mcObj.binRows,
      mcObj.sizeCategory,
      masterId,
      savedCab.id
    );
  }

  // 10. Box Bawaan Lemari (Otomatis dari Lantai x Kesamping x Kedalam setiap Lemari Terpasang)
  const placedCabinets = await prisma.cabinet.findMany({ include: { location: true } });
  const masterCabRows = await prisma.$queryRawUnsafe(`SELECT * FROM master_cabinets`);
  const mcById = new Map(masterCabRows.map((m) => [m.id, m]));
  const cabSizeRows = await prisma.$queryRawUnsafe(`SELECT id, "sizeCategory", "masterCabinetId" FROM cabinets`);
  const cabSizeMap = new Map(cabSizeRows.map((r) => [r.id, r]));
  let totalBuiltInBoxes = 0;
  for (const pc of placedCabinets) {
    const extra = cabSizeMap.get(pc.id);
    const mcObj = extra?.masterCabinetId ? mcById.get(extra.masterCabinetId) : null;
    totalBuiltInBoxes += await syncCabinetBuiltInBoxes(prisma, { ...pc, sizeCategory: extra?.sizeCategory || 'KECIL' }, mcObj);
  }

  // 11. Master Segel QR (100 Segel: SEAL-0001 .. SEAL-0100)
  await prisma.qrSeal.createMany({
    data: Array.from({ length: 100 }, (_, i) => ({
      sealCode: `SEAL-${String(i + 1).padStart(4, '0')}`,
      status: 'UNUSED',
    })),
    skipDuplicates: true,
  });

  // 12. Master Tag RFID (500 Tag: E28011606000020A1B000001 .. E28011606000020A1B000500)
  await prisma.rfidTagPool.createMany({
    data: Array.from({ length: 500 }, (_, i) => ({
      epc: `E28011606000020A1B${String(i + 1).padStart(6, '0')}`,
      batchCode: 'BATCH-MASTER-01',
      locationId: locationMap['JKT-HUB'].id,
      status: 'AVAILABLE',
    })),
    skipDuplicates: true,
  });

  console.log('=== SEEDING MASTER DATA SELESAI ===');
  console.log(`Ringkasan: 3 Gudang, 6 Tipe Zona, 5 Produk, 12 Denominasi, 5 Produsen, ${masterCabinetsData.length} Master Lemari, ${placedCabinets.length} Lemari Terpasang (${totalBuiltInBoxes} Box Bawaan), 100 Segel, 500 Tag RFID.`);
}

main()
  .catch((e) => {
    console.error('Error seeding master data:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
