'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { confirmAction, showToast } from '@/lib/alerts';
import { setRoutePending } from '@/lib/loadingTracker';
import { AppSelect } from '@/components/ui';
import {
  ShieldCheck,
  LayoutDashboard,
  Grid,
  ClipboardList,
  QrCode,
  Layers,
  Truck,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  Settings,
  LogOut,
  ScanLine,
  MapPin,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
} from 'lucide-react';

const SIDEBAR_STORAGE_KEY = 'wms_sidebar_collapsed';
const SIDEBAR_EVENT = 'wms-sidebar-collapsed-change';

function subscribeSidebarState(listener) {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener();
  window.addEventListener('storage', handler);
  window.addEventListener(SIDEBAR_EVENT, handler);
  return () => {
    window.removeEventListener('storage', handler);
    window.removeEventListener(SIDEBAR_EVENT, handler);
  };
}

function getSidebarSnapshot() {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
}

function getSidebarServerSnapshot() {
  return false;
}

export default function DashboardLayout({ children }) {
  const {
    user,
    loading,
    isAuthenticated,
    logout,
    switchOutlet,
    outletCode,
    canViewAllOutlets,
    assignedOutlets,
    scannerId,
    scanner,
    isReadOnly,
  } = useAuth();
  const [registeredScanners, setRegisteredScanners] = useState([]);
  const [switching, setSwitching] = useState(false);
  const [navigatingTarget, setNavigatingTarget] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isCollapsed = useSyncExternalStore(
    subscribeSidebarState,
    getSidebarSnapshot,
    getSidebarServerSnapshot
  );
  const pathname = usePathname();
  const router = useRouter();

  const toggleSidebarCollapsed = () => {
    if (typeof window === 'undefined') return;
    const next = !isCollapsed;
    localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
    window.dispatchEvent(new Event(SIDEBAR_EVENT));
  };

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      router.push('/login');
    }
  }, [loading, isAuthenticated, router]);

  useEffect(() => {
    let active = true;
    if (!user) return undefined;
    apiRequest('/auth/login-options')
      .then((res) => {
        if (active && res?.success && res?.data?.scanners) {
          setRegisteredScanners(res.data.scanners);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  if (loading || !user) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50 text-xs text-slate-500 gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
        <span>Memuat sistem...</span>
      </div>
    );
  }

  const r = user.role;
  const isSuper = r === 'SUPER_ADMIN';
  const canMonitor = isSuper || ['ROLE_ADM', 'ROLE_SPV', 'ROLE_AUD'].includes(r);
  const canOrders = isSuper || ['ROLE_SPV', 'ROLE_ADM', 'ROLE_AUD'].includes(r);
  const canExecRcv = isSuper || r === 'ROLE_RCV';
  const canExecCst = isSuper || r === 'ROLE_CST';
  const canExecOut = isSuper || ['ROLE_RCV', 'ROLE_CST'].includes(r);
  const canOpname = isSuper || ['ROLE_CST', 'ROLE_ADM'].includes(r);
  const canMaster = isSuper || r === 'ROLE_ADM';

  const menuSections = [
    {
      title: 'Monitoring',
      items: [
        ...(canMonitor ? [{ name: 'Dashboard', href: '/wms/dashboard', icon: LayoutDashboard }] : []),
        ...(canMonitor ? [{ name: 'Peta Lemari', href: '/wms/grid-2d', icon: Grid }] : []),
      ],
    },
    {
      title: 'Order & Work Order',
      items: [
        ...(canOrders ? [{ name: 'Order & WO', href: '/wms/orders', icon: ClipboardList }] : []),
      ],
    },
    {
      title: 'Operasional',
      items: [
        ...(canExecRcv ? [{ name: 'Penerimaan & QC', href: '/wms/exec-receiving', icon: QrCode }] : []),
        ...(canExecCst ? [{ name: 'Penyimpanan Vault', href: '/wms/exec-custodian', icon: Layers }] : []),
        ...(canExecOut ? [{ name: 'Pengiriman & Penjualan', href: '/wms/exec-outbound', icon: Truck }] : []),
        ...(canOpname ? [{ name: 'Stock Opname', href: '/wms/opname', icon: ClipboardCheck }] : []),
      ],
    },
    {
      title: 'Laporan & Audit',
      items: [
        { name: 'Kartu Stok', href: '/wms/stock-card', icon: FileSpreadsheet },
        { name: 'Jejak Audit', href: '/wms/audit', icon: FileText },
      ],
    },
    {
      title: 'Pengaturan',
      items: [
        ...(canMaster ? [{ name: 'Master Data', href: '/wms/master', icon: Settings }] : []),
      ],
    },
  ].filter((sec) => sec.items.length > 0);

  const initials = String(user.fullName || user.username || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  const handleSwitchOutlet = async (nextCode) => {
    if (!nextCode || nextCode === outletCode) return;
    setSwitching(true);
    const currentIsGlobalWeb = scanner?.techType === 'WEB_BROWSER' && !scanner?.locationId;
    let nextScanner = null;
    if (nextCode !== 'ALL' && !currentIsGlobalWeb) {
      const match = registeredScanners.find(
        (s) =>
          s.location?.code === nextCode &&
          (user.role === 'SUPER_ADMIN' || (s.allowedRoles || []).includes(user.role))
      );
      if (match) nextScanner = match.scannerCode;
    }
    await switchOutlet(nextCode, nextScanner);
    setSwitching(false);
  };

  const handleLogout = async () => {
    const ok = await confirmAction('Keluar Akun', 'Yakin ingin keluar dari sesi saat ini?', 'Ya, Keluar');
    if (ok) {
      showToast.success('Berhasil keluar');
      logout();
    }
  };

  const showOutletSwitcher = assignedOutlets.length > 1 || canViewAllOutlets;
  const contextBadges = [
    {
      key: 'outlet',
      Icon: MapPin,
      text: outletCode,
      colorCls: 'bg-sky-50 text-sky-800 border-sky-200 font-mono font-semibold',
      headerVisibilityCls: showOutletSwitcher ? 'hidden sm:inline-flex' : 'inline-flex',
    },
    {
      key: 'scanner',
      Icon: ScanLine,
      text: scannerId,
      colorCls: 'bg-amber-50 text-amber-800 border-amber-200 font-mono font-semibold',
      headerVisibilityCls: 'inline-flex',
    },
    ...(scanner?.techType
      ? [
          {
            key: 'tech',
            Icon: null,
            text: scanner.techType,
            colorCls: 'bg-indigo-50 text-indigo-800 border-indigo-200 font-mono text-[10px] font-bold',
            headerVisibilityCls: 'hidden sm:inline-flex shrink-0',
          },
        ]
      : []),
    ...(isReadOnly
      ? [
          {
            key: 'readOnly',
            Icon: null,
            text: 'READ-ONLY',
            colorCls: 'bg-amber-100 text-amber-800 border-amber-200 text-[10px] font-bold',
            headerVisibilityCls: 'hidden sm:inline-flex shrink-0',
          },
        ]
      : []),
  ];

  const renderContextBadges = ({ inDrawer = false } = {}) =>
    contextBadges.map(({ key, Icon, text, colorCls, headerVisibilityCls }) => (
      <span
        key={key}
        title={text}
        className={`px-2 py-1 rounded-lg border items-center gap-1 ${colorCls} ${
          inDrawer ? 'inline-flex max-w-full' : `${headerVisibilityCls} min-w-0 max-w-full`
        }`}
      >
        {Icon && <Icon className="w-3 h-3 shrink-0" />}
        <span className={inDrawer ? 'break-all' : 'truncate'}>{text}</span>
      </span>
    ));

  return (
    <div className="h-screen overflow-hidden bg-slate-50 text-slate-800 flex flex-col md:flex-row font-sans">
      {mobileMenuOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-[1px] md:hidden print:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 w-72 h-full bg-white border-r border-slate-200 flex flex-col shrink-0 transition-all duration-200 ease-out md:static print:hidden ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        } ${isCollapsed ? 'md:w-[74px]' : 'md:w-72'}`}
      >
        <div
          className={`h-14 shrink-0 border-b border-slate-100 flex items-center ${
            isCollapsed ? 'md:justify-center md:px-2 px-4 justify-between' : 'px-4 justify-between gap-2'
          }`}
        >
          <div className={`flex items-center gap-2.5 min-w-0 ${isCollapsed ? 'md:hidden' : ''}`}>
            <div className="w-8 h-8 rounded-xl bg-emerald-700 text-white flex items-center justify-center font-bold shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">Khazanah Pegadaian</div>
              <div className="text-[10px] text-emerald-700 font-semibold truncate">Manajemen Stok &amp; Vault</div>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            title={isCollapsed ? 'Perluas Side Menu' : 'Perkecil Side Menu'}
            aria-label={isCollapsed ? 'Perluas Side Menu' : 'Perkecil Side Menu'}
            aria-expanded={!isCollapsed}
            className="hidden md:inline-flex w-8 h-8 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900 items-center justify-center shrink-0 transition"
          >
            {isCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Tutup Menu"
            className="md:hidden w-8 h-8 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 inline-flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="md:hidden px-3 py-2.5 border-b border-slate-100 bg-slate-50/80 flex flex-wrap items-center gap-1.5 text-[11px]">
          {renderContextBadges({ inDrawer: true })}
        </div>

        <nav className={`flex-1 py-3 space-y-4 overflow-y-auto ${isCollapsed ? 'md:px-2 px-3' : 'px-3'}`}>
          {menuSections.map((sec, idx) => (
            <div key={sec.title} className="space-y-1">
              {isCollapsed ? (
                <div className="hidden md:block">
                  {idx > 0 && <div className="my-2 border-t border-slate-100 mx-1" />}
                </div>
              ) : null}
              <div
                className={`px-2 pt-1 pb-0.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider ${
                  isCollapsed ? 'md:hidden' : ''
                }`}
              >
                {sec.title}
              </div>
              {sec.items.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                const isNavigating =
                  navigatingTarget?.href === item.href && navigatingTarget?.from === pathname && !active;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={isCollapsed ? item.name : undefined}
                    aria-label={item.name}
                    onClick={() => {
                      setMobileMenuOpen(false);
                      if (item.href !== pathname) {
                        setNavigatingTarget({ href: item.href, from: pathname });
                        setRoutePending(true);
                      }
                    }}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition ${
                      isCollapsed ? 'md:justify-center md:px-0 md:h-10' : ''
                    } ${
                      active
                        ? 'bg-emerald-700 text-white font-semibold shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {isNavigating ? (
                      <Loader2
                        className={`w-4 h-4 shrink-0 animate-spin ${active ? 'text-white' : 'text-emerald-700'}`}
                      />
                    ) : (
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                    )}
                    <span className={`truncate ${isCollapsed ? 'md:hidden' : ''}`}>{item.name}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-100 bg-slate-50/70">
          <div
            title={`${user.fullName} (${user.role})`}
            className={`flex items-center gap-2.5 ${isCollapsed ? 'md:justify-center' : ''}`}
          >
            <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className={`min-w-0 flex-1 ${isCollapsed ? 'md:hidden' : ''}`}>
              <div className="text-xs font-bold text-slate-900 truncate">{user.fullName}</div>
              <div className="flex items-center gap-1 mt-0.5">
                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                  {user.role}
                </span>
                {isReadOnly && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">
                    READ-ONLY
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 h-full flex flex-col">
        <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-3 sm:px-4 md:px-6 flex items-center justify-between gap-2 sm:gap-3 overflow-hidden print:hidden">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka Menu Navigasi"
              className="md:hidden w-9 h-9 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title={isCollapsed ? 'Perluas Side Menu' : 'Perkecil Side Menu'}
              aria-label={isCollapsed ? 'Perluas Side Menu' : 'Perkecil Side Menu'}
              className="hidden md:inline-flex w-8 h-8 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 items-center justify-center shrink-0 transition"
            >
              {isCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>

            <div className="flex items-center gap-1.5 min-w-0 flex-1 flex-nowrap overflow-hidden text-[11px]">
              {renderContextBadges()}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {showOutletSwitcher && (
              <div className="flex items-center gap-1.5 sm:gap-2">
                {switching && <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700 shrink-0" />}
                <div className="w-36 sm:w-56 text-xs">
                  <AppSelect
                    isDisabled={switching}
                    isSearchable={false}
                    value={outletCode}
                    onValueChange={handleSwitchOutlet}
                    options={[
                      ...(canViewAllOutlets ? [{ value: 'ALL', label: 'Semua Outlet' }] : []),
                      ...assignedOutlets.map((o) => ({
                        value: o.code,
                        label: `${o.code} (WH ${o.warehouseCode})${o.isDefault ? ' ★' : ''}`,
                      })),
                    ]}
                    placeholder="Cabang Aktif"
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleLogout}
              title="Keluar Akun"
              className="h-9 px-2.5 sm:px-3 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto p-5 md:p-7">{children}</main>
      </div>
    </div>
  );
}
