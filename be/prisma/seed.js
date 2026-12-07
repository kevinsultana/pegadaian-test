const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  console.log('--- Seeding Database BRD WMS-PGD v4.0 (MVP) ---');

  await prisma.auditTrail.deleteMany();
  await prisma.wmsOpname.deleteMany();
  await prisma.stockCardLedger.deleteMany();
  await prisma.itemHistory.deleteMany();
  await prisma.rfidTagPool.deleteMany();
  await prisma.item.deleteMany();
  await prisma.qrSeal.deleteMany();
  await prisma.vaultBox.deleteMany();
  await prisma.deliveryNote.deleteMany();
  await prisma.workOrder.deleteMany();
  await prisma.vaultSaleOrder.deleteMany();
  await prisma.customerOrder.deleteMany();
  await prisma.procurementOrder.deleteMany();
  await prisma.documentSequence.deleteMany();
  await prisma.cabinet.deleteMany();
  await prisma.zoneType.deleteMany();
  await prisma.goldDenomination.deleteMany();
  await prisma.skuMaster.deleteMany();
  await prisma.product.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.user.deleteMany();
  await prisma.roleMaster.deleteMany();
  await prisma.location.deleteMany();

  // 1. Role Masters (Section 7 BRD v4.0)
  const roles = [
    {
      code: 'SUPER_ADMIN',
      name: 'Super Admin (Testing)',
      description: 'Akses penuh seluruh modul BRD v4.0 untuk pengujian end-to-end.',
      permissions: ['ALL'],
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
    await prisma.roleMaster.create({ data: r });
  }

  // 2. Locations (10 Vault, 20 Hub, 90 Virtual In-Transit)
  const locVault = await prisma.location.create({
    data: {
      code: 'OUTLET-VAULT',
      warehouseCode: '10',
      name: 'Vault Utama Pusat (WH 10 - QR Box)',
      type: 'VAULT',
      address: 'Kantor Pusat Pegadaian — Divisi Bisnis Bulion',
    },
  });

  const locHub = await prisma.location.create({
    data: {
      code: 'OUTLET-HUB',
      warehouseCode: '20',
      name: 'Vault Hub Distribusi (WH 20 - Full RFID)',
      type: 'HUB',
      address: 'Kantor Cabang Hub Bulion Pegadaian',
    },
  });

  await prisma.location.create({
    data: {
      code: 'VIRTUAL-TRANSIT',
      warehouseCode: '90',
      name: 'Lokasi Virtual In-Transit (WH 90)',
      type: 'VIRTUAL_TRANSIT',
      address: 'Jalur Pengiriman Vault 10 -> Hub 20',
    },
  });

  // 3. Users Uji (Password: Password123!)
  const passwordHash = await bcrypt.hash('Password123!', 10);
  const users = [
    { userCode: 'ADM-00', username: 'admin', fullName: 'Super Admin (Testing All)', role: 'SUPER_ADMIN', locationId: locVault.id },
    { userCode: 'RCV-01', username: 'rcv_vault', fullName: 'Andi (ROLE-RCV Preparasi Vault)', role: 'ROLE_RCV', locationId: locVault.id },
    { userCode: 'CST-01', username: 'cst_vault', fullName: 'Budi (ROLE-CST Penyimpan Vault)', role: 'ROLE_CST', locationId: locVault.id },
    { userCode: 'CST-02', username: 'cst_hub', fullName: 'Candra (ROLE-CST Penyimpan Hub)', role: 'ROLE_CST', locationId: locHub.id },
    { userCode: 'SPV-01', username: 'spv_ops', fullName: 'Dewi (ROLE-SPV Operasional & Procurement)', role: 'ROLE_SPV', locationId: locVault.id },
    { userCode: 'ADM-01', username: 'adm_vault', fullName: 'Hendra (ROLE-ADM Kepala Gudang)', role: 'ROLE_ADM', locationId: locVault.id },
    { userCode: 'AUD-01', username: 'auditor', fullName: 'Irwan (ROLE-AUD Internal Control)', role: 'ROLE_AUD', locationId: locVault.id },
  ];
  for (const u of users) {
    await prisma.user.create({ data: { ...u, passwordHash, isActive: true } });
  }

  // 4. Master Produsen, Customer, Merek & Denominasi
  await prisma.supplier.createMany({
    data: [
      { code: 'SUP-ANTAM', name: 'PT ANTAM Tbk (Produsen A)', contact: '021-7891234' },
      { code: 'SUP-UBS', name: 'PT Untung Bersama Sejahtera (Produsen B)', contact: '031-8432100' },
    ],
  });

  await prisma.customer.createMany({
    data: [
      { code: 'CUST-001', name: 'Budi Santoso', idNumber: '3175010101850001', phone: '081234567890' },
      { code: 'CUST-002', name: 'Siti Aminah', idNumber: '3174020202880002', phone: '081298765432' },
    ],
  });

  await prisma.zoneType.createMany({
    data: [
      { code: 'V', name: 'Vault Utama', description: 'Lemari penyimpanan utama Vault 10', isActive: true },
      { code: 'Q', name: 'Quarantine & Hold', description: 'Zona karantina defect & pending cut-off', isActive: true },
      { code: 'H', name: 'Hub RFID', description: 'Lemari penyimpanan bulk RFID Hub 20', isActive: true },
    ],
  });

  await prisma.product.createMany({
    data: [
      { code: 'A', name: 'Merk A - Logam Mulia ANTAM', brandName: 'Merk A (ANTAM)' },
      { code: 'B', name: 'Merk B - Logam Mulia UBS', brandName: 'Merk B (UBS)' },
      { code: 'C', name: 'Merk C - Logam Mulia Galeri 24', brandName: 'Merk C (Galeri 24)' },
    ],
  });

  await prisma.skuMaster.createMany({
    data: [
      { code: 'PA-100G', name: 'Merk A 100 gr', productCode: 'A', nominalWeight: 100 },
      { code: 'PA-500G', name: 'Merk A 500 gr', productCode: 'A', nominalWeight: 500 },
      { code: 'PA-1000G', name: 'Merk A 1000 gr', productCode: 'A', nominalWeight: 1000 },
      { code: 'PB-100G', name: 'Merk B 100 gr', productCode: 'B', nominalWeight: 100 },
      { code: 'PB-500G', name: 'Merk B 500 gr', productCode: 'B', nominalWeight: 500 },
      { code: 'PC-500G', name: 'Merk C 500 gr', productCode: 'C', nominalWeight: 500 },
    ],
  });

  await prisma.goldDenomination.createMany({
    data: [1, 2, 3, 5, 10, 20, 25, 50, 100, 500, 1000].map((w, idx) => ({
      weightGrams: w,
      label: `${w.toLocaleString('id-ID')} gram`,
      isActive: true,
      sortOrder: idx + 1,
    })),
  });

  // 5. Master Lemari Lokasi 10-Digit (Opsi 1A) + Filter Dinamis
  await prisma.cabinet.createMany({
    data: [
      {
        code: '10Q1A01',
        locationCode10: '10Q1A011A1',
        warehouseCode: '10',
        zoneType: 'Q',
        subZone: '1',
        productCode: 'A',
        cabinetNumber: '01',
        name: 'Lemari Karantina & Hold Vault (10Q1A01)',
        qrCode: 'QR-10Q1A01',
        locationId: locVault.id,
        allowedRules: [],
      },
      {
        code: '10V3A01',
        locationCode10: '10V3A011A1',
        warehouseCode: '10',
        zoneType: 'V',
        subZone: '3',
        productCode: 'A',
        cabinetNumber: '01',
        name: 'Lemari Vault 01 — Khusus Merk A 500gr',
        qrCode: 'QR-10V3A01',
        locationId: locVault.id,
        allowedRules: [{ brand: 'A', weights: [500] }],
      },
      {
        code: '10V3A02',
        locationCode10: '10V3A021A1',
        warehouseCode: '10',
        zoneType: 'V',
        subZone: '3',
        productCode: 'A',
        cabinetNumber: '02',
        name: 'Lemari Vault 02 — Merk A 500gr & 1000gr',
        qrCode: 'QR-10V3A02',
        locationId: locVault.id,
        allowedRules: [{ brand: 'A', weights: [500, 1000] }],
      },
      {
        code: '10V3B03',
        locationCode10: '10V3B031A1',
        warehouseCode: '10',
        zoneType: 'V',
        subZone: '3',
        productCode: 'B',
        cabinetNumber: '03',
        name: 'Lemari Vault 03 — Khusus Merk B 500gr',
        qrCode: 'QR-10V3B03',
        locationId: locVault.id,
        allowedRules: [{ brand: 'B', weights: [500] }],
      },
      {
        code: '20H1A01',
        locationCode10: '20H1A011A1',
        warehouseCode: '20',
        zoneType: 'H',
        subZone: '1',
        productCode: 'A',
        cabinetNumber: '01',
        name: 'Lemari Hub 01 — RFID Bulk (Merk A & B)',
        qrCode: 'QR-20H1A01',
        locationId: locHub.id,
        allowedRules: [
          { brand: 'A', weights: [100, 500, 1000] },
          { brand: 'B', weights: [100, 500] },
        ],
      },
    ],
  });

  // 6. Pool Segel QR & Tag RFID
  await prisma.qrSeal.createMany({
    data: Array.from({ length: 50 }, (_, i) => ({
      sealCode: `SEAL-${String(i + 1).padStart(4, '0')}`,
      status: 'UNUSED',
    })),
  });

  await prisma.rfidTagPool.createMany({
    data: Array.from({ length: 50 }, (_, i) => ({
      epc: `E28011606000020A1B${String(i + 1).padStart(6, '0')}`,
      batchCode: 'BATCH-MVP-01',
      locationId: locHub.id,
      status: 'AVAILABLE',
    })),
  });

  await prisma.auditTrail.create({
    data: {
      action: 'WMS_MVP_V4_INITIALIZED',
      actor: 'admin',
      actorRole: 'SUPER_ADMIN',
      outletCode: 'OUTLET-VAULT',
      scannerId: 'SYSTEM',
      details: 'Inisialisasi WMS-PGD BRD v4.0 (5 Role + SUPER_ADMIN, Lokasi 10-Digit Opsi 1A, 50 Segel QR, 50 Tag RFID).',
    },
  });

  console.log('=== SEEDING BRD WMS-PGD v4.0 SELESAI! ===');
}

main()
  .catch((e) => {
    console.error('Error seeding BRD v4.0:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
