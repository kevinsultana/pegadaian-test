require('dotenv').config();
const bcrypt = require('bcryptjs');
const prisma = require('../src/config/prisma');
const { ALL_PERMISSIONS } = require('../src/scripts/setupRoles');

const ALL_TABLES = [
  'stock_opname_adjustments',
  'stock_opname_counts',
  'stock_opname_snapshots',
  'stock_opname_plans',
  'emergency_wo_registers',
  'work_order_signatures',
  'work_order_items',
  'work_orders',
  'rfid_tag_pool',
  'customer_sales',
  'item_histories',
  'items',
  'po_items',
  'po_request_lines',
  'purchase_orders',
  'inbound_order_lines',
  'inbound_orders',
  'drawers',
  'cabinet_slots',
  'cabinets',
  'storage_zones',
  'sku_masters',
  'products',
  'system_parameters',
  'audit_trails',
  'users',
  'role_masters',
  'locations',
];

async function main() {
  console.log('====================================================');
  console.log('RESET TOTAL DATABASE (0 DATA MODE) - PEGADAIAN WMS');
  console.log('====================================================');

  // 1. Kosongkan 100% seluruh tabel
  const truncateSql = `TRUNCATE TABLE ${ALL_TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE;`;
  await prisma.$executeRawUnsafe(truncateSql);
  console.log('[OK] Seluruh tabel berhasil dikosongkan (TRUNCATE CASCADE).');

  // 2. Buat definisi role SUPER_ADMIN dengan seluruh permission aktif
  const allPermKeys = Array.from(
    new Set([
      ...ALL_PERMISSIONS.map((p) => p.key),
      'MENU_ADMIN_ZONES',
      'MENU_ADMIN_CABINETS',
    ])
  );

  await prisma.roleMaster.create({
    data: {
      code: 'SUPER_ADMIN',
      name: 'Super Administrator',
      description: 'Akses penuh seluruh modul, workflow, dan master data (bypass SoD & RLS)',
      permissions: allPermKeys,
      isSystem: true,
    },
  });
  console.log(`[OK] Role SUPER_ADMIN dibuat (${allPermKeys.length} permissions aktif).`);

  // 3. Buat tepat 1 lokasi minimal (wajib karena User.locationId non-nullable di schema.prisma)
  const hoLocation = await prisma.location.create({
    data: {
      code: 'HO-CENTRAL',
      warehouseCode: '10',
      name: 'Vault Pusat (HO-CENTRAL)',
      type: 'HEAD_OFFICE',
      isVirtual: false,
      address: 'Kantor Pusat Pegadaian',
    },
  });
  console.log(`[OK] Lokasi minimal dibuat: ${hoLocation.code} (id=${hoLocation.id}).`);

  // 4. Buat tepat 1 akun SUPER_ADMIN
  const passwordHash = await bcrypt.hash('Password123!', 10);
  const eSignPinHash = await bcrypt.hash('123456', 10);

  const adminUser = await prisma.user.create({
    data: {
      userCode: 'SA01',
      username: 'admin',
      passwordHash,
      eSignPinHash,
      fullName: 'Super Admin',
      role: 'SUPER_ADMIN',
      locationId: hoLocation.id,
      mfaEnabled: true,
      isActive: true,
    },
  });
  console.log(`[OK] User SUPER_ADMIN dibuat: username="${adminUser.username}", role="${adminUser.role}".`);

  // 5. Verifikasi COUNT(*) seluruh tabel
  console.log('\n--- VERIFIKASI JUMLAH BARIS PER TABEL ---');
  for (const table of ALL_TABLES) {
    const rows = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS count FROM "${table}";`);
    const count = rows[0]?.count ?? 0;
    console.log(`${table.padEnd(28, ' ')} : ${count}`);
  }
  console.log('====================================================');
}

main()
  .catch((err) => {
    console.error('Reset Clean DB gagal:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
