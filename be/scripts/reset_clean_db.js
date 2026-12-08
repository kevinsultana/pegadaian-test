require('dotenv').config();
const bcrypt = require('bcryptjs');
const prisma = require('../src/config/prisma');

const ALL_TABLES = [
  'audit_trails',
  'wms_opnames',
  'stock_card_ledger',
  'item_histories',
  'rfid_tag_pool',
  'items',
  'qr_seals',
  'vault_boxes',
  'delivery_notes',
  'work_orders',
  'vault_sale_orders',
  'customer_orders',
  'procurement_orders',
  'document_sequences',
  'cabinets',
  'master_cabinets',
  'zone_types',
  'gold_denominations',
  'sku_masters',
  'products',
  'customers',
  'suppliers',
  'users',
  'role_masters',
  'locations',
];

async function main() {
  console.log('====================================================');
  console.log('RESET TOTAL DATABASE (SISAKAN SUPER_ADMIN) - WMS v4.0');
  console.log('====================================================');

  const truncateSql = `TRUNCATE TABLE ${ALL_TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE;`;
  await prisma.$executeRawUnsafe(truncateSql);
  console.log('[OK] Seluruh tabel berhasil dikosongkan (TRUNCATE CASCADE).');

  await prisma.roleMaster.create({
    data: {
      code: 'SUPER_ADMIN',
      name: 'Super Administrator',
      description: 'Akses penuh seluruh modul, workflow, dan master data',
      permissions: ['ALL_ACCESS'],
      isSystem: true,
    },
  });
  console.log('[OK] Role SUPER_ADMIN dibuat.');

  const vaultLocation = await prisma.location.create({
    data: {
      code: 'OUTLET-VAULT',
      warehouseCode: '10',
      name: 'Warehouse 10 — Vault Pusat',
      type: 'VAULT',
      address: 'Kantor Pusat Pegadaian',
    },
  });
  console.log(`[OK] Lokasi minimal dibuat: ${vaultLocation.code} (WH ${vaultLocation.warehouseCode}).`);

  const passwordHash = await bcrypt.hash('Password123!', 10);
  const adminUser = await prisma.user.create({
    data: {
      userCode: 'SA-01',
      username: 'admin',
      passwordHash,
      fullName: 'Super Administrator',
      role: 'SUPER_ADMIN',
      locationId: vaultLocation.id,
      isActive: true,
    },
  });
  console.log(`[OK] User SUPER_ADMIN dibuat: username="${adminUser.username}", password="Password123!".`);

  console.log('\n--- VERIFIKASI JUMLAH BARIS PER TABEL ---');
  for (const tbl of ALL_TABLES) {
    const res = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS cnt FROM "${tbl}";`);
    console.log(`  - ${tbl}: ${res[0].cnt}`);
  }
}

main()
  .catch((err) => {
    console.error('Reset DB gagal:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
