'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { confirmAction, showToast } from '@/lib/alerts';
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
} from 'lucide-react';

export default function DashboardLayout({ children }) {
  const { user, loading, isAuthenticated, logout, outletCode, scannerId, isReadOnly } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      router.push('/login');
    }
  }, [loading, isAuthenticated, router]);

  if (loading || !user) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50 text-xs text-slate-500">
        Memuat Pegadaian WMS-PGD v4.0...
      </div>
    );
  }

  const r = user.role;
  const isSuper = r === 'SUPER_ADMIN';
  const canMonitor = isSuper || ['ROLE_ADM', 'ROLE_SPV', 'ROLE_AUD'].includes(r);
  const canOrders = isSuper || ['ROLE_SPV', 'ROLE_ADM', 'ROLE_AUD'].includes(r);
  const canExecRcv = isSuper || r === 'ROLE_RCV';
  const canExecCst = isSuper || r === 'ROLE_CST';
  const canExecOut = isSuper || ['ROLE_RCV', 'ROLE_CST', 'ROLE_SPV', 'ROLE_ADM'].includes(r);
  const canOpname = isSuper || ['ROLE_CST', 'ROLE_ADM'].includes(r);
  const canMaster = isSuper || r === 'ROLE_ADM';

  const menuSections = [
    {
      title: '1. MONITORING',
      items: [
        ...(canMonitor ? [{ name: 'Dashboard Operasional', href: '/wms/dashboard', icon: LayoutDashboard }] : []),
        ...(canMonitor ? [{ name: 'Grid Okupansi Lemari 2D', href: '/wms/grid-2d', icon: Grid }] : []),
      ],
    },
    {
      title: '2. ORDER & PERINTAH KERJA',
      items: [
        ...(canOrders ? [{ name: 'PO, Customer, Sales & WO Center', href: '/wms/orders', icon: ClipboardList }] : []),
      ],
    },
    {
      title: '3. EKSEKUSI (COMMAND-DRIVEN)',
      items: [
        ...(canExecRcv ? [{ name: 'Penerimaan, Hold, QC & Karantina', href: '/wms/exec-receiving', icon: QrCode }] : []),
        ...(canExecCst ? [{ name: 'Put-Away, Top-Up & Mutasi Vault', href: '/wms/exec-custodian', icon: Layers }] : []),
        ...(canExecOut ? [{ name: 'Transfer RFID, Hub, Sales & SJ', href: '/wms/exec-outbound', icon: Truck }] : []),
        ...(canOpname ? [{ name: 'Stock Opname (WO-OPN)', href: '/wms/opname', icon: ClipboardCheck }] : []),
      ],
    },
    {
      title: '4. LAPORAN & JEJAK AUDIT',
      items: [
        { name: 'Report Stock Card (Pcs & Gram)', href: '/wms/stock-card', icon: FileSpreadsheet },
        { name: 'Audit Trail & Traceability', href: '/wms/audit', icon: FileText },
      ],
    },
    {
      title: '5. PENGATURAN & MASTER',
      items: [
        ...(canMaster ? [{ name: 'Master 10-Digit, Filter & User', href: '/wms/master', icon: Settings }] : []),
      ],
    },
  ].filter((sec) => sec.items.length > 0);

  const handleLogout = async () => {
    const ok = await confirmAction('Keluar Sistem', 'Yakin ingin keluar dari WMS-PGD v4.0?', 'Ya, Keluar');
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
            <div className="text-sm font-bold text-slate-900 truncate">Pegadaian WMS-PGD</div>
            <div className="text-[11px] text-emerald-700 font-semibold truncate">MVP v4.0 • No WO, No Movement</div>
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
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition ${
                      active
                        ? 'bg-emerald-700 text-white font-semibold shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                    <span className="truncate">{item.name}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-3.5 border-t border-slate-100 space-y-2 bg-slate-50/70 text-[11px]">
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
          </div>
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
