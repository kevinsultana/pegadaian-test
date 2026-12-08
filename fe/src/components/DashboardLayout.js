'use client';

import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';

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
  const pathname = usePathname();
  const router = useRouter();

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

  const handleLogout = async () => {
    const ok = await confirmAction('Keluar Akun', 'Yakin ingin keluar dari sesi saat ini?', 'Ya, Keluar');
    if (ok) {
      showToast.success('Berhasil keluar');
      logout();
    }
  };

  return (
    <div className="h-screen overflow-hidden bg-slate-50 text-slate-800 flex flex-col md:flex-row font-sans">
      <aside className="w-full md:w-72 h-full bg-white border-r border-slate-200 flex flex-col shrink-0">
        <div className="h-16 shrink-0 px-5 border-b border-slate-100 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center font-bold shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 truncate">Khazanah Pegadaian</div>
            <div className="text-[11px] text-emerald-700 font-semibold truncate">Manajemen Stok &amp; Vault</div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-3 space-y-4 overflow-y-auto">
          {menuSections.map((sec) => (
            <div key={sec.title} className="space-y-1">
              <div className="px-2 pt-1 pb-0.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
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
                    onClick={() => {
                      if (item.href !== pathname) {
                        setNavigatingTarget({ href: item.href, from: pathname });
                        setRoutePending(true);
                      }
                    }}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition ${
                      active
                        ? 'bg-emerald-700 text-white font-semibold shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {isNavigating ? (
                      <Loader2 className="w-4 h-4 shrink-0 animate-spin text-emerald-700" />
                    ) : (
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                    )}
                    <span className="truncate">{item.name}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-3.5 border-t border-slate-100 space-y-2.5 bg-slate-50/70 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900 truncate">{user.fullName}</span>
            {isReadOnly && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">READ-ONLY</span>}
          </div>
          <div className="flex flex-wrap gap-1">
            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">{user.role}</span>
            <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-800 font-mono font-semibold inline-flex items-center gap-1">
              <MapPin className="w-3 h-3" /> {outletCode}
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-mono font-semibold inline-flex items-center gap-1">
              <ScanLine className="w-3 h-3" /> {scannerId}
            </span>
            {scanner?.techType && (
              <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-mono text-[9px] font-bold">
                {scanner.techType}
              </span>
            )}
          </div>

          {(assignedOutlets.length > 1 || canViewAllOutlets) && (
            <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
              <label className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <span>Cabang / Outlet Aktif</span>
                {switching && (
                  <span className="inline-flex items-center gap-1 text-emerald-700 normal-case font-semibold">
                    <Loader2 className="w-3 h-3 animate-spin" /> Memindahkan...
                  </span>
                )}
              </label>
              <AppSelect
                isDisabled={switching}
                value={outletCode}
                onValueChange={async (nextCode) => {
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
                }}
                options={[
                  ...(canViewAllOutlets
                    ? [{ value: 'ALL', label: 'Semua Outlet' }]
                    : []),
                  ...assignedOutlets.map((o) => ({
                    value: o.code,
                    label: `${o.code} (WH ${o.warehouseCode})${o.isDefault ? ' ★' : ''}`,
                  })),
                ]}
              />
            </div>
          )}

          <button
            onClick={handleLogout}
            className="w-full py-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 font-semibold flex items-center justify-center gap-1.5 transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Keluar
          </button>
        </div>
      </aside>

      <main className="flex-1 h-full overflow-y-auto p-5 md:p-7">{children}</main>
    </div>
  );
}
