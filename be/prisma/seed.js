const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  console.log('--- Seeding Database PoC Digital Storage Vault (Vault QR & Hub RFID) ---');

  // 1. Bersihkan seluruh data lama
  await prisma.auditTrail.deleteMany();
  await prisma.pocOpname.deleteMany();
  await prisma.itemHistory.deleteMany();
  await prisma.rfidTagPool.deleteMany();
  await prisma.item.deleteMany();
  await prisma.qrSeal.deleteMany();
  await prisma.vaultBox.deleteMany();
  await prisma.cabinet.deleteMany();
  await prisma.skuMaster.deleteMany();
  await prisma.product.deleteMany();
  await prisma.user.deleteMany();
  await prisma.roleMaster.deleteMany();
  await prisma.location.deleteMany();

  // 2. Role Master PoC (3 Role + SUPER_ADMIN)
  const roles = [
    {
      code: 'SUPER_ADMIN',
      name: 'Super Admin (Testing)',
      description: 'Akses penuh seluruh modul PoC untuk pengujian end-to-end.',
      permissions: ['ALL'],
      isSystem: true,
    },
    {
      code: 'ROLE_RCV',
      name: 'Petugas Penerimaan & Pengeluaran',
      description: 'Inbound Box & Segel QR, Top-Up/Unseal & Re-Seal, Outbound All/Partial, dan Tagging RFID Transisi Hub. Terkunci dari Put-Away.',
      permissions: ['MENU_VAULT_RCV', 'MENU_TRANSITION_RFID', 'MENU_AUDIT'],
      isSystem: true,
    },
    {
      code: 'ROLE_CST',
      name: 'Petugas Penyimpan (Custodian)',
      description: 'Put-Away Box ke Lemari, Mutasi Antar-Lemari, Hub Bulk RFID Put-Away, & Stock Opname. Terkunci dari aktivasi/unseal segel.',
      permissions: ['MENU_VAULT_CST', 'MENU_HUB_RFID', 'MENU_OPNAME', 'MENU_AUDIT'],
      isSystem: true,
    },
    {
      code: 'ROLE_ADM',
      name: 'Supervisor / Admin Vault',
      description: 'Kelola Master Outlet, Master User, Master Merek/Denom, Filter Dinamis Lemari, & Audit Trail Rekonsiliasi.',
      permissions: ['MENU_DASHBOARD', 'MENU_MASTER_CABINETS', 'MENU_MASTER_USERS', 'MENU_OPNAME', 'MENU_AUDIT'],
      isSystem: true,
    },
  ];

  for (const r of roles) {
    await prisma.roleMaster.create({ data: r });
  }

  // 3. Outlet PoC (OUTLET-VAULT & OUTLET-HUB)
  const outletVault = await prisma.location.create({
    data: {
      code: 'OUTLET-VAULT',
      name: 'Vault Utama Pusat (QR Segel Box)',
      type: 'VAULT',
      address: 'Kantor Pusat Pegadaian — Divisi Bisnis Bulion',
    },
  });

  const outletHub = await prisma.location.create({
    data: {
      code: 'OUTLET-HUB',
      name: 'Outlet Hub Distribusi (Full RFID)',
      type: 'HUB',
      address: 'Kantor Cabang Hub Bulion Pegadaian',
    },
  });

  // 4. User Uji PoC (Password: Password123!)
  const passwordHash = await bcrypt.hash('Password123!', 10);
  const users = [
    { userCode: 'ADM-01', username: 'admin', fullName: 'Super Admin (Testing)', role: 'SUPER_ADMIN', locationId: outletVault.id },
    { userCode: 'RCV-01', username: 'rcv_vault', fullName: 'Petugas Penerimaan & Pengeluaran (Vault)', role: 'ROLE_RCV', locationId: outletVault.id },
    { userCode: 'CST-01', username: 'cst_vault', fullName: 'Petugas Penyimpan Vault (Custodian)', role: 'ROLE_CST', locationId: outletVault.id },
    { userCode: 'CST-02', username: 'cst_hub', fullName: 'Petugas Penyimpan Hub (RFID)', role: 'ROLE_CST', locationId: outletHub.id },
    { userCode: 'SPV-01', username: 'adm_vault', fullName: 'Supervisor / Admin Vault', role: 'ROLE_ADM', locationId: outletVault.id },
  ];

  for (const u of users) {
    await prisma.user.create({
      data: { ...u, passwordHash, isActive: true },
    });
  }

  // 5. Master Merek & Denominasi
  const products = [
    { code: 'A', name: 'Merk A - Logam Mulia ANTAM', brandName: 'Merk A (ANTAM)' },
    { code: 'B', name: 'Merk B - Logam Mulia UBS', brandName: 'Merk B (UBS)' },
    { code: 'C', name: 'Merk C - Logam Mulia Galeri 24', brandName: 'Merk C (Galeri 24)' },
  ];
  for (const p of products) {
    await prisma.product.create({ data: p });
  }

  const skus = [
    { code: 'PA-100G', name: 'Merk A 100 gr', productCode: 'A', nominalWeight: 100 },
    { code: 'PA-500G', name: 'Merk A 500 gr', productCode: 'A', nominalWeight: 500 },
    { code: 'PA-1000G', name: 'Merk A 1000 gr', productCode: 'A', nominalWeight: 1000 },
    { code: 'PB-100G', name: 'Merk B 100 gr', productCode: 'B', nominalWeight: 100 },
    { code: 'PB-500G', name: 'Merk B 500 gr', productCode: 'B', nominalWeight: 500 },
    { code: 'PC-100G', name: 'Merk C 100 gr', productCode: 'C', nominalWeight: 100 },
    { code: 'PC-500G', name: 'Merk C 500 gr', productCode: 'C', nominalWeight: 500 },
  ];
  await prisma.skuMaster.createMany({ data: skus });

  // 6. Master Lemari & Filter Dinamis (UC-02)
  await prisma.cabinet.createMany({
    data: [
      {
        code: 'LEMARI-01',
        name: 'Lemari Vault 01 (Khusus Merk A - 500gr)',
        qrCode: 'QR-LEMARI-01',
        locationId: outletVault.id,
        allowedRules: [{ brand: 'A', weights: [500] }],
      },
      {
        code: 'LEMARI-02',
        name: 'Lemari Vault 02 (Merk A - 500gr & 1000gr)',
        qrCode: 'QR-LEMARI-02',
        locationId: outletVault.id,
        allowedRules: [{ brand: 'A', weights: [500, 1000] }],
      },
      {
        code: 'LEMARI-03',
        name: 'Lemari Vault 03 (Merk B - 500gr)',
        qrCode: 'QR-LEMARI-03',
        locationId: outletVault.id,
        allowedRules: [{ brand: 'B', weights: [500] }],
      },
      {
        code: 'LEMARI-HUB-01',
        name: 'Lemari Hub 01 (RFID Bulk - Merk A & B)',
        qrCode: 'QR-LEMARI-HUB-01',
        locationId: outletHub.id,
        allowedRules: [
          { brand: 'A', weights: [100, 500, 1000] },
          { brand: 'B', weights: [100, 500] },
        ],
      },
    ],
  });

  // 7. Pool Segel QR Fix Kosong (SEAL-0001..SEAL-0050)
  const seals = Array.from({ length: 50 }, (_, i) => ({
    sealCode: `SEAL-${String(i + 1).padStart(4, '0')}`,
    status: 'UNUSED',
  }));
  await prisma.qrSeal.createMany({ data: seals });

  // 8. Pool Tag RFID Kosong untuk Transisi & Hub (EPC-0001..EPC-0050)
  const rfidTags = Array.from({ length: 50 }, (_, i) => ({
    epc: `E28011606000020A1B${String(i + 1).padStart(6, '0')}`,
    batchCode: 'BATCH-POC-01',
    locationId: outletHub.id,
    status: 'AVAILABLE',
  }));
  await prisma.rfidTagPool.createMany({ data: rfidTags });

  // 9. Audit Trail Awal
  await prisma.auditTrail.create({
    data: {
      action: 'POC_INITIALIZED',
      actor: 'admin',
      actorRole: 'SUPER_ADMIN',
      outletCode: 'OUTLET-VAULT',
      scannerId: 'SYSTEM',
      details: 'Inisialisasi PoC Digital Storage Vault (OUTLET-VAULT & OUTLET-HUB, 5 User, 4 Lemari, 50 Segel QR, 50 Tag RFID).',
    },
  });

  console.log('=== SEEDING PoC SELESAI DENGAN SUKSES! ===');
}

main()
  .catch((e) => {
    console.error('Error seeding PoC:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
