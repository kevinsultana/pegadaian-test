'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth, getHomeRouteForUser } from '@/context/AuthContext';
import { confirmAction, showToast } from '@/lib/alerts';
import {
  ShieldCheck,
  LayoutDashboard,
  Users,
  MapPin,
  Layers,
  QrCode,
  FileText,
  LogOut,
  Box,
  ShoppingCart,
  KeyRound,
  ArrowLeftRight,
  ClipboardCheck,
  ScanLine,
  BarChart3,
  ClipboardList,
  PackageCheck,
  Menu,
  X,
} from 'lucide-react';

const VAULT_ROLES = new Set([
  'PETUGAS_VAULT',
  'SUPERVISOR_VAULT',
  'KEPALA_VAULT',
  'PETUGAS_TAGGING_QC_VAULT',
  'TREASURY_PENGADAAN',
]);

const HUB_ROLES = new Set([
  'PETUGAS_HUB',
  'SUPERVISOR_HUB',
  'KEPALA_HUB',
  'PENAKSIR_HUB',
  'KASIR_HUB',
]);

const ROLE_MENU_FALLBACK = {
  PETUGAS_VAULT: ['MENU_WO_MANAGEMENT', 'MENU_HO_DASHBOARD', 'MENU_HO_INBOUND', 'MENU_HO_CABINETS', 'MENU_HO_INVENTORY', 'MENU_HO_ORDERS'],
  SUPERVISOR_VAULT: ['MENU_WO_MANAGEMENT', 'MENU_HO_DASHBOARD', 'MENU_HO_INBOUND', 'MENU_VAULT_QC', 'MENU_HO_CABINETS', 'MENU_HO_INVENTORY', 'MENU_HO_ORDERS', 'MENU_REPORTS', 'MENU_AUDIT_LOG'],
  KEPALA_VAULT: ['MENU_WO_MANAGEMENT', 'MENU_HO_DASHBOARD', 'MENU_HO_INBOUND', 'MENU_VAULT_QC', 'MENU_HO_CABINETS', 'MENU_HO_INVENTORY', 'MENU_HO_ORDERS', 'MENU_STOCK_OPNAME', 'MENU_REPORTS', 'MENU_AUDIT_LOG'],
  PETUGAS_TAGGING_QC_VAULT: ['MENU_HO_DASHBOARD', 'MENU_VAULT_QC', 'MENU_HO_INBOUND', 'MENU_HO_INVENTORY'],
  PETUGAS_HUB: ['MENU_WO_MANAGEMENT', 'MENU_OUTLET_DASHBOARD', 'MENU_OUTLET_INVENTORY', 'MENU_OUTLET_CABINETS', 'MENU_OUTLET_ORDERS', 'MENU_OUTLET_OUTBOUND'],
  SUPERVISOR_HUB: ['MENU_WO_MANAGEMENT', 'MENU_OUTLET_DASHBOARD', 'MENU_OUTLET_INVENTORY', 'MENU_OUTLET_CABINETS', 'MENU_OUTLET_ORDERS', 'MENU_OUTLET_OUTBOUND', 'MENU_REPORTS', 'MENU_AUDIT_LOG'],
  KEPALA_HUB: ['MENU_WO_MANAGEMENT', 'MENU_OUTLET_DASHBOARD', 'MENU_OUTLET_INVENTORY', 'MENU_OUTLET_CABINETS', 'MENU_OUTLET_ORDERS', 'MENU_OUTLET_OUTBOUND', 'MENU_STOCK_OPNAME', 'MENU_REPORTS', 'MENU_AUDIT_LOG'],
  PENAKSIR_HUB: ['MENU_WO_MANAGEMENT', 'MENU_OUTLET_DASHBOARD', 'MENU_OUTLET_INVENTORY', 'MENU_OUTLET_ORDERS', 'MENU_OUTLET_OUTBOUND'],
  KASIR_HUB: ['MENU_WO_MANAGEMENT', 'MENU_OUTLET_DASHBOARD', 'MENU_OUTLET_INVENTORY', 'MENU_OUTLET_OUTBOUND'],
  TREASURY_PENGADAAN: ['MENU_HO_DASHBOARD', 'MENU_HO_INBOUND', 'MENU_ADMIN_PRODUCTS', 'MENU_REPORTS'],
  LOGISTIK_CIT: ['MENU_WO_MANAGEMENT', 'MENU_REPORTS'],
  SECURITY_HEAD: ['MENU_WO_MANAGEMENT', 'MENU_REPORTS', 'MENU_AUDIT_LOG'],
  INVENTORY_CONTROLLER: ['MENU_STOCK_OPNAME', 'MENU_HO_INVENTORY', 'MENU_REPORTS'],
  FINANCE_OFFICER: ['MENU_STOCK_OPNAME', 'MENU_REPORTS'],
  RISK_OFFICER: ['MENU_REPORTS', 'MENU_AUDIT_LOG'],
  INTERNAL_AUDITOR: ['MENU_AUDIT_LOG', 'MENU_HO_DASHBOARD', 'MENU_STOCK_OPNAME', 'MENU_REPORTS', 'MENU_ADMIN_PRODUCTS'],
};

export default function DashboardLayout({ children }) {
  const { user, logout, isReadOnly } = useAuth();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    const isConfirmed = await confirmAction(
      'Konfirmasi Keluar',
      'Apakah Anda yakin ingin mengakhiri sesi Pegadaian Smart Vault?',
      'Keluar'
    );
    if (isConfirmed) {
      showToast.success('Sesi berakhir. Anda berhasil keluar.');
      logout();
    }
  };

  const role = user?.role || '';
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const isVaultUser = isSuperAdmin || VAULT_ROLES.has(role);
  const isHubUser = isSuperAdmin || HUB_ROLES.has(role);
  const isHubOnly = HUB_ROLES.has(role);
  const userPerms = Array.isArray(user?.permissions) ? user.permissions : [];

  const hasPerm = (menuKey, legacyKey) => {
    if (isSuperAdmin) return true;
    if (userPerms.length > 0) {
      if (userPerms.includes(menuKey)) return true;
      if (legacyKey && userPerms.includes(legacyKey)) return true;
    }
    return (ROLE_MENU_FALLBACK[role] || []).includes(menuKey);
  };

  const dashboardHref = getHomeRouteForUser(user);
  const cabinetHref = isHubOnly ? '/outlet/cabinets' : '/ho/cabinets';
  const inventoryHref = isHubOnly ? '/outlet/inventory' : '/ho/inventory';
  const historyHref = isHubOnly ? '/outlet/history' : '/ho/history';

  const menuSections = [
    {
      title: 'OPERASIONAL',
      items: [
        { name: 'Dashboard', href: dashboardHref, icon: LayoutDashboard },
        ...(hasPerm('MENU_WO_MANAGEMENT')
          ? [{ name: 'Work Order & Darurat', href: '/work-orders', icon: ClipboardList }]
          : []),
        ...(isVaultUser && hasPerm('MENU_HO_INBOUND', 'HO_INBOUND')
          ? [{ name: 'Inbound & Putaway', href: '/ho/inbound', icon: Box }]
          : []),
        ...(isVaultUser && hasPerm('MENU_VAULT_QC')
          ? [{ name: 'Tagging QR & QC', href: '/vault/qc', icon: ScanLine }]
          : []),
        ...(isVaultUser && hasPerm('MENU_HO_ORDERS', 'HO_ORDERS')
          ? [{ name: 'Transfer & Defect', href: '/ho/orders', icon: ShoppingCart }]
          : []),
        ...(isHubUser && hasPerm('MENU_OUTLET_ORDERS', 'OUTLET_ORDERS')
          ? [{ name: 'Terima & Retur Hub', href: '/outlet/orders', icon: ShoppingCart }]
          : []),
        ...(isHubUser && hasPerm('MENU_OUTLET_OUTBOUND', 'OUTLET_OUTBOUND')
          ? [{ name: 'Layanan Nasabah & EOD', href: '/outlet/outbound', icon: ArrowLeftRight }]
          : []),
      ],
    },
    {
      title: 'INVENTORI & LEMARI',
      items: [
        ...(hasPerm('MENU_HO_CABINETS', 'HO_CABINETS') || hasPerm('MENU_OUTLET_CABINETS', 'OUTLET_CABINETS')
          ? [{ name: 'Zonasi & Lemari', href: cabinetHref, icon: Layers }]
          : []),
        ...(hasPerm('MENU_HO_INVENTORY', 'HO_INVENTORY') || hasPerm('MENU_OUTLET_INVENTORY', 'OUTLET_INVENTORY')
          ? [
              { name: 'Inventori Unit', href: inventoryHref, icon: QrCode },
              { name: 'Jejak Riwayat Emas', href: historyHref, icon: FileText },
            ]
          : []),
        ...(hasPerm('MENU_STOCK_OPNAME')
          ? [{ name: 'Stock Opname & BASO', href: '/stock-opname', icon: ClipboardCheck }]
          : []),
      ],
    },
    {
      title: 'KONTROL & MASTER',
      items: [
        ...(hasPerm('MENU_REPORTS')
          ? [{ name: 'Laporan & Digital Twin', href: '/reports', icon: BarChart3 }]
          : []),
        ...(hasPerm('MENU_AUDIT_LOG', 'AUDIT_LOG')
          ? [{ name: 'Audit Trail', href: '/audit', icon: FileText }]
          : []),
        ...(hasPerm('MENU_ADMIN_PRODUCTS')
          ? [{ name: 'Master Produk & SKU', href: '/admin/products', icon: PackageCheck }]
          : []),
        ...(hasPerm('MENU_ADMIN_ZONES', 'MENU_ADMIN_LOCATIONS', 'MENU_HO_CABINETS', 'MENU_OUTLET_CABINETS')
          ? [{ name: 'Master Kode Zonasi', href: '/admin/zones', icon: Layers }]
          : []),
        ...(hasPerm('MENU_ADMIN_CABINETS', 'MENU_ADMIN_LOCATIONS', 'MENU_HO_CABINETS', 'MENU_OUTLET_CABINETS')
          ? [{ name: 'Master Lemari', href: '/admin/cabinets', icon: Box }]
          : []),
        ...(hasPerm('MENU_ADMIN_LOCATIONS', 'MASTER_LOCATIONS')
          ? [{ name: 'Unit & Lokasi', href: '/admin/locations', icon: MapPin }]
          : []),
        ...(hasPerm('MENU_ADMIN_USERS', 'MASTER_USERS')
          ? [{ name: 'Pengguna', href: '/admin/users', icon: Users }]
          : []),
        ...(hasPerm('MENU_ADMIN_ROLES', 'MASTER_ROLES')
          ? [{ name: 'Peran & Hak Akses', href: '/admin/roles', icon: KeyRound }]
          : []),
      ],
    },
  ].filter((section) => section.items.length > 0);

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-[#f4f6f8] text-slate-900 flex font-sans">
      {/* Mobile / Tablet Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Navigation Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 lg:w-60 lg:static bg-white border-r border-[#e2e5e9] flex flex-col shrink-0 transition-transform duration-200 ease-out ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-14 shrink-0 px-4 border-b border-[#e2e5e9] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-[#006838] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-tight text-slate-900 truncate">
                Pegadaian Vault
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                Sistem Khazanah Emas
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Tutup navigasi"
            className="lg:hidden w-10 h-10 -mr-2 flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-2.5 py-3 space-y-4 overflow-y-auto scroll-stable">
          {menuSections.map((section) => (
            <div key={section.title}>
              <div className="px-2.5 pb-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                {section.title}
              </div>
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    pathname === item.href ||
                    (item.href !== '/' && pathname.startsWith(item.href + '/'));
                  return (
                    <Link
                      key={`${section.title}-${item.name}`}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-2.5 px-2.5 min-h-[40px] lg:min-h-[34px] rounded-md text-[13px] transition-colors ${
                        active
                          ? 'bg-[#edf7f1] text-[#006838] font-semibold border-l-2 border-[#006838] rounded-l-none'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 font-medium'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#006838]' : 'text-slate-400'
                        }`}
                      />
                      <span className="truncate">{item.name}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-[#e2e5e9] shrink-0 bg-slate-50/70">
          <button
            type="button"
            onClick={handleLogout}
            className="w-full h-10 lg:h-9 flex items-center justify-center gap-2 px-3 rounded-md border border-slate-300 bg-white hover:bg-rose-50 hover:border-rose-300 hover:text-rose-700 text-xs font-medium text-slate-700 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar Sistem</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 lg:h-full lg:overflow-hidden">
        <header className="h-14 shrink-0 border-b border-[#e2e5e9] bg-white px-3 sm:px-5 flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden w-11 h-11 -ml-1.5 flex items-center justify-center rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs text-slate-400 hidden sm:inline shrink-0">Lokasi:</span>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#e2e5e9] bg-slate-50 text-xs min-w-0">
                <span className="font-mono font-semibold text-[#006838] shrink-0">
                  {user?.location?.code || 'VAULT-10'}
                </span>
                <span className="text-slate-300 hidden md:inline">|</span>
                <span className="text-slate-700 font-medium truncate hidden md:inline max-w-[240px]">
                  {user?.location?.name || 'Gudang Vault Pusat'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isReadOnly && (
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                READ-ONLY
              </span>
            )}
            <div className="text-right hidden sm:block">
              <div className="text-xs font-semibold text-slate-900 leading-tight truncate max-w-[180px]">
                {user?.fullName || user?.username || 'Petugas'}
              </div>
              <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                {user?.role || 'GUEST'}
              </div>
            </div>
            <div className="w-8 h-8 rounded-md bg-[#006838] text-white flex items-center justify-center font-semibold text-xs uppercase shrink-0">
              {(user?.fullName || user?.username || 'U').charAt(0)}
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto scroll-stable p-4 sm:p-5 lg:p-6">
          <div className="max-w-7xl mx-auto">
            {isReadOnly && (
              <div className="mb-4 px-3.5 py-2.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-between gap-2">
                <span>
                  <strong>Mode Akses Baca (Auditor Internal):</strong> Seluruh data operasional, laporan, dan jejak audit dapat ditinjau tanpa izin perubahan data.
                </span>
                <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 font-mono text-[10px] font-semibold shrink-0">
                  AKSES BACA
                </span>
              </div>
            )}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
