import {
  Building2,
  Box,
  Layers,
  QrCode,
  ShoppingCart,
  History,
  Radio,
  Package,
  ArrowLeftRight,
  LayoutDashboard,
  Users,
  MapPin,
  KeyRound,
  FileText,
  ShieldCheck,
  ClipboardList,
  ScanLine,
  ClipboardCheck,
  Truck,
  Coins,
  ShieldAlert,
  BarChart3,
  PackageCheck,
} from 'lucide-react';

export const MENU_ICONS = {
  MENU_WO_MANAGEMENT: ClipboardList,
  MENU_WO_EMERGENCY: ClipboardList,

  MENU_HO_DASHBOARD: Building2,
  MENU_HO_INBOUND: Box,
  MENU_VAULT_QC: ScanLine,
  MENU_HO_CABINETS: Layers,
  MENU_HO_INVENTORY: QrCode,
  MENU_HO_ORDERS: ShoppingCart,
  MENU_HO_HISTORY: History,

  MENU_OUTLET_DASHBOARD: Radio,
  MENU_OUTLET_INVENTORY: Package,
  MENU_OUTLET_CABINETS: Layers,
  MENU_OUTLET_ORDERS: ShoppingCart,
  MENU_OUTLET_OUTBOUND: ArrowLeftRight,
  MENU_OUTLET_HISTORY: History,

  MENU_STOCK_OPNAME: ClipboardCheck,
  MENU_TRANSIT_LOGISTICS: Truck,
  MENU_FINANCE_VALUATION: Coins,
  MENU_RISK_SECURITY: ShieldAlert,
  MENU_REPORTS: BarChart3,

  MENU_ADMIN_DASHBOARD: LayoutDashboard,
  MENU_ADMIN_PRODUCTS: PackageCheck,
  MENU_ADMIN_USERS: Users,
  MENU_ADMIN_LOCATIONS: MapPin,
  MENU_ADMIN_ROLES: KeyRound,

  MENU_AUDIT_LOG: FileText,
};

export const CATEGORY_META = {
  HO: {
    title: 'Vault Operations (10)',
    short: 'Vault Pusat',
    desc: 'Operasional Gudang Vault, Inbound, Tagging QC, Lemari & Transfer',
    icon: Building2,
  },
  OUTLET: {
    title: 'Hub / Cabang Operations (20+)',
    short: 'Hub Cabang',
    desc: 'Brankas Hub, RFID, Penerimaan/Retur & Layanan Nasabah',
    icon: Radio,
  },
  ADMIN: {
    title: 'Work Order, Kontrol & Administrasi',
    short: 'Kontrol & Admin',
    desc: 'Work Order, Opname, CIT, Finance, Risk, Laporan & Master Data',
    icon: ShieldCheck,
  },
  AUDIT: {
    title: 'Audit & Kepatuhan',
    short: 'Audit',
    desc: 'Log audit trail kronologis dan pengawasan transaksi',
    icon: FileText,
  },
};

export function mapPermissionCategory(p) {
  const raw = String(p?.category || '').toUpperCase();
  if (raw === 'VAULT' || raw === 'HO') return 'HO';
  if (raw === 'HUB' || raw === 'OUTLET') return 'OUTLET';
  if (raw === 'AUDIT') return 'AUDIT';
  if (['ADMIN', 'WO', 'OPNAME', 'LOGISTICS', 'FINANCE', 'RISK', 'REPORT'].includes(raw)) {
    return 'ADMIN';
  }
  const mod = String(p?.module || '').toLowerCase();
  if (mod.includes('vault') || mod.includes('head office') || mod.includes('ho')) return 'HO';
  if (mod.includes('hub') || mod.includes('outlet')) return 'OUTLET';
  if (mod.includes('audit')) return 'AUDIT';
  return 'ADMIN';
}

export function hasMenuPermission(rolePerms = [], perm) {
  return (
    rolePerms.includes(perm.key) ||
    (perm.legacyKey ? rolePerms.includes(perm.legacyKey) : false)
  );
}

export function getRoleMenuStats(rolePerms, categorizedPermissions) {
  const list = Array.isArray(rolePerms) ? rolePerms : [];
  const checkKey = (p) => hasMenuPermission(list, p);

  const ho = (categorizedPermissions.HO || []).filter(checkKey).length;
  const outlet = (categorizedPermissions.OUTLET || []).filter(checkKey).length;
  const admin = (categorizedPermissions.ADMIN || []).filter(checkKey).length;
  const audit = (categorizedPermissions.AUDIT || []).filter(checkKey).length;

  return { ho, outlet, admin, audit, total: ho + outlet + admin + audit };
}
