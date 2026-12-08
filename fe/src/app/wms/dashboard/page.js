'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { LayoutDashboard, RefreshCw } from 'lucide-react';

export default function WmsDashboardPage() {
  const { outletCode } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/wms/dashboard');
      setData(res.data);
    } catch {
      showToast.error('Gagal memuat dashboard WMS v4.0');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [outletCode]);

  const s = data?.summary || {};

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <LayoutDashboard className="w-6 h-6 text-emerald-700" />
              Dashboard Operasional
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Pantauan PO terbuka, antrian Work Order aktif, stok Vault, In-Transit, dan Hub RFID.
            </p>
          </div>
          <button onClick={loadData} className="px-3.5 py-2 rounded-xl border bg-white text-xs font-semibold flex items-center gap-1.5">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Muat Ulang
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          {[
            { label: 'PO Terbuka', val: s.openProcurementOrders ?? 0, cls: 'bg-sky-50 border-sky-200 text-sky-800' },
            { label: 'WO Aktif', val: s.activeWorkOrders ?? 0, cls: 'bg-amber-50 border-amber-200 text-amber-800' },
            { label: 'Vault COMPANY (Pcs)', val: s.vaultCompanyPcs ?? 0, cls: 'bg-emerald-50 border-emerald-200 text-emerald-800' },
            { label: 'Vault CUSTOMER (Pcs)', val: s.vaultCustomerPcs ?? 0, cls: 'bg-purple-50 border-purple-200 text-purple-800' },
            { label: 'In-Transit WH 90 (Pcs)', val: s.inTransitPcs ?? 0, cls: 'bg-cyan-50 border-cyan-200 text-cyan-800' },
            { label: 'Hub RFID WH 20 (Pcs)', val: s.inHubPcs ?? 0, cls: 'bg-indigo-50 border-indigo-200 text-indigo-800' },
            { label: 'Hold & Karantina', val: s.holdOrDefectPcs ?? 0, cls: 'bg-rose-50 border-rose-200 text-rose-800' },
            { label: 'Sudah Keluar', val: s.releasedPcs ?? 0, cls: 'bg-slate-100 border-slate-200 text-slate-700' },
          ].map((c) => (
            <div key={c.label} className={`p-4 rounded-2xl border ${c.cls}`}>
              <div className="text-[11px] font-semibold">{c.label}</div>
              <div className="text-2xl font-bold mt-1">{c.val}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Daftar Work Order Aktif</h2>
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto text-xs">
              {(data?.activeWos || []).length === 0 ? (
                <div className="py-8 text-center text-slate-400">Tidak ada WO aktif saat ini.</div>
              ) : (
                data.activeWos.map((w) => (
                  <div key={w.id} className="py-2.5 flex justify-between items-center">
                    <div>
                      <div className="font-mono font-bold text-emerald-700">{w.woNumber}</div>
                      <div className="text-slate-600">{w.woType} • WH {w.whCode} • {w.ownershipType} • Target {w.qtyTarget} pcs</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">{w.status}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Log Aktivitas Terbaru</h2>
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto text-xs">
              {(data?.recentLogs || []).map((l) => (
                <div key={l.id} className="py-2 space-y-0.5">
                  <div className="flex justify-between">
                    <span className="font-bold text-slate-800">{l.action} {l.woNumber ? `(${l.woNumber})` : ''}</span>
                    <span className="font-mono text-[10px] text-slate-400">{new Date(l.timestamp).toLocaleString('id-ID')}</span>
                  </div>
                  <div className="text-slate-600">{l.details}</div>
                  <div className="font-mono text-[10px] text-slate-400">{l.actor} ({l.actorRole}) • {l.outletCode} • {l.scannerId}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
