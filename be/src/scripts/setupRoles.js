const prisma = require('../config/prisma');

/**
 * Hak Akses Menu & Modul Dinamis WMS Gold Vault & Hub V2.1
 * Selaras dengan 16 Role V2.1 + SUPER_ADMIN pada UAT_Script_WMS_Gold_Vault_Hub_V2.1.xlsx
 */
const ALL_PERMISSIONS = [
  // ==========================================
  // MODUL 1: WORK ORDER & MODE DARURAT
  // ==========================================
  {
    key: 'MENU_WO_MANAGEMENT',
    module: 'Work Order',
    category: 'WO',
    name: 'Manajemen Work Order (WO)',
    description: 'Pembuatan, verifikasi, approval e-sign MFA, eksekusi, dan cetak WO mutasi emas',
    path: '/work-orders',
    badge: 'Work Order',
  },
  {
    key: 'MENU_WO_EMERGENCY',
    module: 'Work Order',
    category: 'WO',
    name: 'Mode Darurat (WOD & Back-Entry)',
    description: 'Registrasi seri Form WO Darurat dan back-entry transaksi saat sistem pulih',
    path: '/work-orders?tab=emergency',
    badge: 'WOD Darurat',
  },

  // ==========================================
  // MODUL 2: VAULT OPERATIONS (GUDANG 10)
  // ==========================================
  {
    key: 'MENU_HO_DASHBOARD',
    legacyKey: 'DASHBOARD_HO',
    module: 'Vault Operations (10)',
    category: 'VAULT',
    name: 'Dashboard Operasional Vault',
    description: 'Monitoring KPI Vault, antrean WO, staging aging, dan beban lemari',
    path: '/ho/dashboard',
    badge: 'Vault',
  },
  {
    key: 'MENU_HO_INBOUND',
    legacyKey: 'HO_INBOUND',
    module: 'Vault Operations (10)',
    category: 'VAULT',
    name: 'Penerimaan & Putaway Vault (WO-RCV / WO-PTW)',
    description: 'Penerimaan dari Produsen, Tagging QR & QC, Quarantine Defect, dan Putaway Vault',
    path: '/ho/inbound',
    badge: 'Vault Inbound',
  },
  {
    key: 'MENU_VAULT_QC',
    module: 'Vault Operations (10)',
    category: 'VAULT',
    name: 'Tagging QR & Quality Vault (TQV)',
    description: 'Cetak label QR, timbang, uji kadar XRF, dan penentuan Passed/Defect',
    path: '/vault/qc',
    badge: 'Vault QC',
  },
  {
    key: 'MENU_HO_CABINETS',
    legacyKey: 'HO_CABINETS',
    module: 'Vault Operations (10)',
    category: 'VAULT',
    name: 'Digital Twin & Lemari Vault',
    description: 'Visualisasi layout 2D/3D Vault per produk A/B/C dan distribusi beban 400kg/80kg',
    path: '/ho/cabinets',
    badge: 'Vault Fisik',
  },
  {
    key: 'MENU_HO_INVENTORY',
    legacyKey: 'HO_INVENTORY',
    module: 'Vault Operations (10)',
    category: 'VAULT',
    name: 'Inventori & QR Emas Vault',
    description: 'Katalog stok keping emas Vault per produk dan cetak label QR',
    path: '/ho/inventory',
    badge: 'Vault Stok',
  },
  {
    key: 'MENU_HO_ORDERS',
    legacyKey: 'HO_ORDERS',
    module: 'Vault Operations (10)',
    category: 'VAULT',
    name: 'Transfer Vault ke Hub (WO-TRF / WO-DFR)',
    description: 'Approval transfer ke Hub, picking FIFO, packing, dan pengambilan Defect produsen',
    path: '/ho/orders',
    badge: 'Vault Distribusi',
  },
  {
    key: 'MENU_HO_HISTORY',
    legacyKey: 'HO_HISTORY',
    module: 'Vault Operations (10)',
    category: 'VAULT',
    name: 'Traceability Serial Vault',
    description: 'Jejak audit lengkap keping emas per serial dan nomor WO',
    path: '/ho/history',
    badge: 'Traceability',
  },

  // ==========================================
  // MODUL 3: HUB / CABANG OPERATIONS (20, 21, dst.)
  // ==========================================
  {
    key: 'MENU_OUTLET_DASHBOARD',
    legacyKey: 'DASHBOARD_OUTLET',
    module: 'Hub Operations',
    category: 'HUB',
    name: 'Dashboard Hub',
    description: 'Monitoring stok Hub vs min-max, limit asuransi, status EOD, dan reader RFID',
    path: '/outlet/dashboard',
    badge: 'Hub',
  },
  {
    key: 'MENU_OUTLET_INVENTORY',
    legacyKey: 'OUTLET_INVENTORY',
    module: 'Hub Operations',
    category: 'HUB',
    name: 'Inventori Emas Hub',
    description: 'Stok Hub per kepemilikan (Perusahaan, Gadai, Titipan) dan bulk read RFID',
    path: '/outlet/inventory',
    badge: 'Hub Stok',
  },
  {
    key: 'MENU_OUTLET_CABINETS',
    legacyKey: 'OUTLET_CABINETS',
    module: 'Hub Operations',
    category: 'HUB',
    name: 'Lemari & Zona Hub (H, D, G, N, Q)',
    description: 'Visualisasi lemari khusus per produk dan zona kepemilikan di Hub',
    path: '/outlet/cabinets',
    badge: 'Hub Fisik',
  },
  {
    key: 'MENU_OUTLET_ORDERS',
    legacyKey: 'OUTLET_ORDERS',
    module: 'Hub Operations',
    category: 'HUB',
    name: 'Transfer & Retur Hub (WO-TRF / WO-RTV)',
    description: 'Pengajuan WO-TRF ke Vault, receiving, pairing RFID, dan retur WO-RTV ke Vault',
    path: '/outlet/orders',
    badge: 'Hub Transfer',
  },
  {
    key: 'MENU_OUTLET_OUTBOUND',
    legacyKey: 'OUTLET_OUTBOUND',
    module: 'Hub Operations',
    category: 'HUB',
    name: 'Transaksi Nasabah & Internal Hub (WO-RCH / WO-ISH / WO-INT)',
    description: 'Buyback, Gadai, Titipan, Penjualan, Opening/EOD display',
    path: '/outlet/outbound',
    badge: 'Hub Layanan',
  },
  {
    key: 'MENU_OUTLET_HISTORY',
    legacyKey: 'OUTLET_HISTORY',
    module: 'Hub Operations',
    category: 'HUB',
    name: 'Riwayat Transaksi Hub',
    description: 'Jejak mutasi emas di Hub terkait (RLS)',
    path: '/outlet/history',
    badge: 'Hub Traceability',
  },

  // ==========================================
  // MODUL 4: STOCK OPNAME & KONTROL
  // ==========================================
  {
    key: 'MENU_STOCK_OPNAME',
    module: 'Stock Opname',
    category: 'OPNAME',
    name: 'Stock Opname, Freeze & BASO',
    description: 'Perencanaan opname (Full, Cycle, Surprise, Exception), blind count, recount, adjustment',
    path: '/stock-opname',
    badge: 'Opname',
  },
  {
    key: 'MENU_TRANSIT_LOGISTICS',
    module: 'Logistik & Transit',
    category: 'LOGISTICS',
    name: 'Monitoring Transit & CIT',
    description: 'Pelacakan kiriman In-Transit (TRANSIT-10-20 / 20-10), SLA 6 jam, dan insiden seal',
    path: '/logistics/transit',
    badge: 'CIT Transit',
  },
  {
    key: 'MENU_FINANCE_VALUATION',
    module: 'Finance & Treasury',
    category: 'FINANCE',
    name: 'Valuasi Persediaan, PO/ASN & Rekonsiliasi GL',
    description: 'Valuasi Milik Perusahaan, rekonsiliasi GL/SBG/Titipan, dan master produsen',
    path: '/finance',
    badge: 'Finance',
  },
  {
    key: 'MENU_RISK_SECURITY',
    module: 'Risk & Security',
    category: 'RISK',
    name: 'Monitoring Risiko, Limit & Keamanan',
    description: 'Exception WO, pelanggaran segregasi, alarm pintu, lockout, dan kepatuhan limit',
    path: '/risk-security',
    badge: 'Risk & Security',
  },

  // ==========================================
  // MODUL 5: LAPORAN, DASHBOARD MANAJEMEN & ADMIN
  // ==========================================
  {
    key: 'MENU_REPORTS',
    module: 'Laporan & Dashboard',
    category: 'REPORT',
    name: 'Pusat Laporan Unit & Konsolidasi',
    description: 'Akses laporan operasional, register WO, keuangan, dan ekspor ber-watermark',
    path: '/reports',
    badge: 'Laporan',
  },
  {
    key: 'MENU_ADMIN_DASHBOARD',
    legacyKey: 'DASHBOARD_ADMIN',
    module: 'Administrasi Sistem',
    category: 'ADMIN',
    name: 'Dashboard System Admin',
    description: 'Overview konfigurasi sistem, lokasi, parameter, dan pengguna',
    path: '/admin/dashboard',
    badge: 'Admin',
  },
  {
    key: 'MENU_ADMIN_PRODUCTS',
    module: 'Administrasi Sistem',
    category: 'ADMIN',
    name: 'Master Produk (A/B/C) & SKU',
    description: 'Kelola Master Produk A/B/C, SKU, kadar 999.9, dan toleransi berat QC',
    path: '/admin/products',
    badge: 'Master Produk',
  },
  {
    key: 'MENU_ADMIN_USERS',
    legacyKey: 'MASTER_USERS',
    module: 'Administrasi Sistem',
    category: 'ADMIN',
    name: 'Master Pengguna (Users)',
    description: 'Kelola akun pengguna, MFA, dan penugasan lokasi',
    path: '/admin/users',
    badge: 'Master User',
  },
  {
    key: 'MENU_ADMIN_LOCATIONS',
    legacyKey: 'MASTER_LOCATIONS',
    module: 'Administrasi Sistem',
    category: 'ADMIN',
    name: 'Master Lokasi Unotek & Lemari',
    description: 'Konfigurasi kode lokasi Unotek 10-karakter, parameter beban, dan zona',
    path: '/admin/locations',
    badge: 'Master Lokasi',
  },
  {
    key: 'MENU_ADMIN_ROLES',
    legacyKey: 'MASTER_ROLES',
    module: 'Administrasi Sistem',
    category: 'ADMIN',
    name: 'Master Role & SoD Matrix',
    description: 'Kelola peran V2.1 dan validasi Segregation of Duties',
    path: '/admin/roles',
    badge: 'Master RBAC',
  },
  {
    key: 'MENU_AUDIT_LOG',
    legacyKey: 'AUDIT_LOG',
    module: 'Audit & Kepatuhan',
    category: 'AUDIT',
    name: 'Audit Trail & Log Keamanan (Read-Only)',
    description: 'Penelusuran jejak audit immutable per serial, WO, dan master data',
    path: '/audit',
    badge: 'Audit',
  },
];

const INITIAL_ROLES = [
  {
    code: 'SUPER_ADMIN',
    name: 'System Admin (IT)',
    description: 'Konfigurasi sistem, master lokasi, user, role, parameter sistem; tidak melakukan transaksi stok',
    permissions: [
      ...ALL_PERMISSIONS.map((p) => p.key),
      ...ALL_PERMISSIONS.map((p) => p.legacyKey).filter(Boolean),
    ],
    isSystem: true,
  },
  {
    code: 'PETUGAS_VAULT',
    name: 'Petugas Vault',
    description: 'Maker dan pelaksana WO operasional di Gudang Vault (10); tidak boleh menyetujui WO sendiri',
    permissions: [
      'MENU_HO_DASHBOARD',
      'MENU_WO_MANAGEMENT',
      'MENU_HO_INBOUND',
      'MENU_HO_CABINETS',
      'MENU_HO_INVENTORY',
      'MENU_HO_ORDERS',
      'MENU_HO_HISTORY',
      'DASHBOARD_HO',
      'HO_INBOUND',
      'HO_CABINETS',
      'HO_INVENTORY',
      'HO_ORDERS',
      'HO_HISTORY',
    ],
    isSystem: true,
  },
  {
    code: 'SUPERVISOR_VAULT',
    name: 'Supervisor Vault',
    description: 'Verifikator WO Vault, approver WO-PTW/WO-INT rutin, pengelola WOD & re-label QR',
    permissions: [
      'MENU_HO_DASHBOARD',
      'MENU_WO_MANAGEMENT',
      'MENU_WO_EMERGENCY',
      'MENU_HO_INBOUND',
      'MENU_VAULT_QC',
      'MENU_HO_CABINETS',
      'MENU_HO_INVENTORY',
      'MENU_HO_ORDERS',
      'MENU_HO_HISTORY',
      'MENU_REPORTS',
      'MENU_AUDIT_LOG',
      'DASHBOARD_HO',
      'HO_INBOUND',
      'HO_CABINETS',
      'HO_INVENTORY',
      'HO_ORDERS',
      'HO_HISTORY',
      'AUDIT_LOG',
    ],
    isSystem: true,
  },
  {
    code: 'KEPALA_VAULT',
    name: 'Kepala Vault',
    description: 'Approver MFA (E-Sign) untuk WO-RCV, WO-TRF, WO-RTV, WO-DFR, karantina, dan master Vault',
    permissions: [
      'MENU_HO_DASHBOARD',
      'MENU_WO_MANAGEMENT',
      'MENU_WO_EMERGENCY',
      'MENU_HO_INBOUND',
      'MENU_VAULT_QC',
      'MENU_HO_CABINETS',
      'MENU_HO_INVENTORY',
      'MENU_HO_ORDERS',
      'MENU_HO_HISTORY',
      'MENU_STOCK_OPNAME',
      'MENU_REPORTS',
      'MENU_AUDIT_LOG',
      'DASHBOARD_HO',
      'HO_INBOUND',
      'HO_CABINETS',
      'HO_INVENTORY',
      'HO_ORDERS',
      'HO_HISTORY',
      'AUDIT_LOG',
    ],
    isSystem: true,
  },
  {
    code: 'PETUGAS_TAGGING_QC_VAULT',
    name: 'Petugas Tagging & Quality Vault',
    description: 'Cetak & registrasi QR Code, timbang, uji kadar XRF, dan penentuan Passed/Defect di Vault',
    permissions: [
      'MENU_HO_DASHBOARD',
      'MENU_VAULT_QC',
      'MENU_HO_INBOUND',
      'MENU_HO_INVENTORY',
      'MENU_HO_HISTORY',
      'DASHBOARD_HO',
      'HO_INBOUND',
      'HO_INVENTORY',
      'HO_HISTORY',
    ],
    isSystem: true,
  },
  {
    code: 'PETUGAS_HUB',
    name: 'Petugas Hub',
    description: 'Maker WO-TRF/WO-RTV dan pelaksana mutasi fisik di Gudang Hub terkait (RLS)',
    permissions: [
      'MENU_OUTLET_DASHBOARD',
      'MENU_WO_MANAGEMENT',
      'MENU_OUTLET_INVENTORY',
      'MENU_OUTLET_CABINETS',
      'MENU_OUTLET_ORDERS',
      'MENU_OUTLET_OUTBOUND',
      'MENU_OUTLET_HISTORY',
      'DASHBOARD_OUTLET',
      'OUTLET_INVENTORY',
      'OUTLET_CABINETS',
      'OUTLET_ORDERS',
      'OUTLET_OUTBOUND',
      'OUTLET_HISTORY',
    ],
    isSystem: true,
  },
  {
    code: 'SUPERVISOR_HUB',
    name: 'Supervisor Hub',
    description: 'Approver WO-PTW, WO-INT, WO-RCH, WO-ISH, dan kontrol operasional Hub terkait (RLS)',
    permissions: [
      'MENU_OUTLET_DASHBOARD',
      'MENU_WO_MANAGEMENT',
      'MENU_WO_EMERGENCY',
      'MENU_OUTLET_INVENTORY',
      'MENU_OUTLET_CABINETS',
      'MENU_OUTLET_ORDERS',
      'MENU_OUTLET_OUTBOUND',
      'MENU_OUTLET_HISTORY',
      'MENU_REPORTS',
      'MENU_AUDIT_LOG',
      'DASHBOARD_OUTLET',
      'OUTLET_INVENTORY',
      'OUTLET_CABINETS',
      'OUTLET_ORDERS',
      'OUTLET_OUTBOUND',
      'OUTLET_HISTORY',
      'AUDIT_LOG',
    ],
    isSystem: true,
  },
  {
    code: 'KEPALA_HUB',
    name: 'Kepala Hub',
    description: 'Pengesahan MFA (E-Sign) WO-TRF, WO-RTV, EOD Hub, dan persetujuan lokasi Hub terkait (RLS)',
    permissions: [
      'MENU_OUTLET_DASHBOARD',
      'MENU_WO_MANAGEMENT',
      'MENU_WO_EMERGENCY',
      'MENU_OUTLET_INVENTORY',
      'MENU_OUTLET_CABINETS',
      'MENU_OUTLET_ORDERS',
      'MENU_OUTLET_OUTBOUND',
      'MENU_OUTLET_HISTORY',
      'MENU_STOCK_OPNAME',
      'MENU_REPORTS',
      'MENU_AUDIT_LOG',
      'DASHBOARD_OUTLET',
      'OUTLET_INVENTORY',
      'OUTLET_CABINETS',
      'OUTLET_ORDERS',
      'OUTLET_OUTBOUND',
      'OUTLET_HISTORY',
      'AUDIT_LOG',
    ],
    isSystem: true,
  },
  {
    code: 'PENAKSIR_HUB',
    name: 'Penaksir Hub',
    description: 'Pairing tag RFID, timbang, uji kadar, dan verifikasi penaksiran nasabah di Hub terkait (RLS)',
    permissions: [
      'MENU_OUTLET_DASHBOARD',
      'MENU_WO_MANAGEMENT',
      'MENU_OUTLET_INVENTORY',
      'MENU_OUTLET_ORDERS',
      'MENU_OUTLET_OUTBOUND',
      'MENU_OUTLET_HISTORY',
      'DASHBOARD_OUTLET',
      'OUTLET_INVENTORY',
      'OUTLET_ORDERS',
      'OUTLET_OUTBOUND',
      'OUTLET_HISTORY',
    ],
    isSystem: true,
  },
  {
    code: 'KASIR_HUB',
    name: 'Kasir / Front Office Hub',
    description: 'Maker WO-RCH (Buyback/Gadai/Titipan) dan WO-ISH (Penjualan/Tebus/Ambil) di Hub (RLS)',
    permissions: [
      'MENU_OUTLET_DASHBOARD',
      'MENU_WO_MANAGEMENT',
      'MENU_OUTLET_INVENTORY',
      'MENU_OUTLET_OUTBOUND',
      'MENU_OUTLET_HISTORY',
      'DASHBOARD_OUTLET',
      'OUTLET_INVENTORY',
      'OUTLET_OUTBOUND',
      'OUTLET_HISTORY',
    ],
    isSystem: true,
  },
  {
    code: 'TREASURY_PENGADAAN',
    name: 'Treasury / Pengadaan',
    description: 'Pengelolaan PO, ASN, master produsen & SKU, klaim Defect, dan laporan posisi emas konsolidasi',
    permissions: [
      'MENU_HO_DASHBOARD',
      'MENU_HO_INBOUND',
      'MENU_ADMIN_PRODUCTS',
      'MENU_FINANCE_VALUATION',
      'MENU_REPORTS',
      'DASHBOARD_HO',
      'HO_INBOUND',
    ],
    isSystem: true,
  },
  {
    code: 'LOGISTIK_CIT',
    name: 'Logistik / CIT',
    description: 'Monitoring pengiriman In-Transit Vault-Hub, seal, handover, dan laporan SLA CIT',
    permissions: [
      'MENU_TRANSIT_LOGISTICS',
      'MENU_WO_MANAGEMENT',
      'MENU_REPORTS',
    ],
    isSystem: true,
  },
  {
    code: 'SECURITY_HEAD',
    name: 'Security Head',
    description: 'Gate-in Receiving, monitoring alarm pintu, pergerakan tanpa WO, lockout, dan saksi serah terima',
    permissions: [
      'MENU_RISK_SECURITY',
      'MENU_WO_MANAGEMENT',
      'MENU_REPORTS',
      'MENU_AUDIT_LOG',
      'AUDIT_LOG',
    ],
    isSystem: true,
  },
  {
    code: 'INVENTORY_CONTROLLER',
    name: 'Inventory Controller',
    description: 'Perencanaan & monitoring Stock Opname, freeze, variance, dan usulan adjustment (SoD)',
    permissions: [
      'MENU_STOCK_OPNAME',
      'MENU_HO_INVENTORY',
      'MENU_OUTLET_INVENTORY',
      'MENU_REPORTS',
      'HO_INVENTORY',
      'OUTLET_INVENTORY',
    ],
    isSystem: true,
  },
  {
    code: 'FINANCE_OFFICER',
    name: 'Finance Officer',
    description: 'Valuasi persediaan Milik Perusahaan, rekonsiliasi GL/SBG/Titipan, dan approval aturan kepemilikan',
    permissions: [
      'MENU_FINANCE_VALUATION',
      'MENU_REPORTS',
      'MENU_STOCK_OPNAME',
    ],
    isSystem: true,
  },
  {
    code: 'RISK_OFFICER',
    name: 'Risk Officer',
    description: 'Monitoring exception WO, pelanggaran segregasi, keterlambatan WOD, dan kepatuhan limit asuransi',
    permissions: [
      'MENU_RISK_SECURITY',
      'MENU_REPORTS',
      'MENU_AUDIT_LOG',
      'AUDIT_LOG',
    ],
    isSystem: true,
  },
  {
    code: 'INTERNAL_AUDITOR',
    name: 'Internal Auditor',
    description: 'Akses baca penuh (Read-Only) untuk audit trail, traceability serial, opname, dan laporan kepatuhan',
    permissions: [
      'MENU_AUDIT_LOG',
      'MENU_HO_DASHBOARD',
      'MENU_HO_HISTORY',
      'MENU_OUTLET_DASHBOARD',
      'MENU_OUTLET_HISTORY',
      'MENU_STOCK_OPNAME',
      'MENU_REPORTS',
      'AUDIT_LOG',
      'DASHBOARD_HO',
      'HO_HISTORY',
      'DASHBOARD_OUTLET',
      'OUTLET_HISTORY',
    ],
    isSystem: true,
  },
];

async function setupRolesTable() {
  console.log('1. Memastikan tabel role_masters siap...');
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS role_masters (
      id VARCHAR(255) PRIMARY KEY,
      code VARCHAR(100) UNIQUE NOT NULL,
      name VARCHAR(255) NOT NULL,
      description TEXT,
      permissions TEXT[] NOT NULL DEFAULT '{}',
      "isSystem" BOOLEAN NOT NULL DEFAULT FALSE,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  console.log('2. Mendaftarkan & menyinkronkan 16 role V2.1 + SUPER_ADMIN...');
  for (const role of INITIAL_ROLES) {
    const existing = await prisma.$queryRawUnsafe(
      'SELECT id, permissions FROM role_masters WHERE code = $1 LIMIT 1',
      role.code
    );

    if (existing.length === 0) {
      const id = 'role-' + role.code.toLowerCase().replace(/_/g, '-');
      await prisma.$executeRawUnsafe(
        `INSERT INTO role_masters (id, code, name, description, permissions, "isSystem", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())`,
        id,
        role.code,
        role.name,
        role.description,
        role.permissions,
        role.isSystem
      );
      console.log(` - Role ${role.code} dibuat.`);
    } else {
      await prisma.$executeRawUnsafe(
        `UPDATE role_masters
         SET name = $1, description = $2, permissions = $3, "updatedAt" = NOW()
         WHERE code = $4`,
        role.name,
        role.description,
        role.permissions,
        role.code
      );
      console.log(` - Role ${role.code} disinkronkan.`);
    }
  }

  console.log('Setup Role Masters V2.1 selesai dengan sukses!');
}

if (require.main === module) {
  setupRolesTable()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Error setup roles:', err);
      process.exit(1);
    });
}

// Daftar peran sah V2.1 — sinkron dengan enum Role di prisma/schema.prisma
const VALID_ROLE_CODES = [
  'SUPER_ADMIN',
  'PETUGAS_VAULT',
  'SUPERVISOR_VAULT',
  'KEPALA_VAULT',
  'PETUGAS_TAGGING_QC_VAULT',
  'PETUGAS_HUB',
  'SUPERVISOR_HUB',
  'KEPALA_HUB',
  'PENAKSIR_HUB',
  'KASIR_HUB',
  'TREASURY_PENGADAAN',
  'LOGISTIK_CIT',
  'SECURITY_HEAD',
  'INVENTORY_CONTROLLER',
  'FINANCE_OFFICER',
  'RISK_OFFICER',
  'INTERNAL_AUDITOR',
];

module.exports = {
  ALL_PERMISSIONS,
  INITIAL_ROLES,
  VALID_ROLE_CODES,
  setupRolesTable,
};
