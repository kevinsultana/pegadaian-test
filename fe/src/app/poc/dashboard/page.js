'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { LayoutDashboard, Box, QrCode, Radio, Truck, CheckCircle2, RefreshCw } from 'lucide-react';

export default function PocDashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/poc/dashboard');
      setData(res.data);
    } catch {
      showToast.error('Gagal memuat dashboard PoC');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const s = data?.summary || {};

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <LayoutDashboard className="w-6 h-6 text-emerald-700" />
              Dashboard Monitoring PoC (Vault QR &amp; Hub RFID)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Pantau status real-time Box bersegel QR di Vault, barang In-Transit ber-RFID, dan stok di Outlet Hub.
            </p>
          </div>
          <button
            onClick={loadData}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          {[
            { label: 'Box SEALED (Siap Put-Away)', val: s.totalBoxesSealed ?? 0, icon: QrCode, color: 'text-amber-700 bg-amber-50 border-amber-200' },
            { label: 'Box IN-VAULT', val: s.totalBoxesInVault ?? 0, icon: Box, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
            { label: 'Keping di Vault', val: s.totalItemsInVault ?? 0, icon: CheckCircle2, color: 'text-teal-700 bg-teal-50 border-teal-200' },
            { label: 'IN-TRANSIT (RFID)', val: s.totalItemsInTransit ?? 0, icon: Truck, color: 'text-sky-700 bg-sky-50 border-sky-200' },
            { label: 'Keping IN-HUB (RFID)', val: s.totalItemsInHub ?? 0, icon: Radio, color: 'text-indigo-700 bg-indigo-50 border-indigo-200' },
            { label: 'RELEASED (Outbound)', val: s.totalItemsReleased ?? 0, icon: CheckCircle2, color: 'text-slate-700 bg-slate-100 border-slate-200' },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className={`p-4 rounded-2xl border ${card.color} space-y-1.5`}>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold">{card.label}</span>
                  <Icon className="w-4 h-4 opacity-80" />
                </div>
                <div className="text-2xl font-bold">{card.val}</div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Posisi Lemari &amp; Filter Dinamis (UC-02)</h2>
            <div className="space-y-2.5 text-xs">
              {(data?.cabinets || []).map((cab) => (
                <div key={cab.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-emerald-700">{cab.code} ({cab.qrCode})</span>
                    <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                      {cab.location?.code}
                    </span>
                  </div>
                  <div className="text-slate-700 font-medium">{cab.name}</div>
                  <div className="text-[11px] text-slate-500">
                    Filter: <span className="font-mono">{JSON.stringify(cab.allowedRules)}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(cab.boxes || []).map((b) => (
                      <span key={b.id} className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono text-[10px] font-bold">
                        {b.boxCode} ({b.seals?.[0]?.sealCode || '-'}) • {b.items?.length || 0} keping
                      </span>
                    ))}
                    {(cab.items || []).length > 0 && (
                      <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-mono text-[10px] font-bold">
                        {cab.items.length} keping RFID IN-HUB
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Log Aktivitas &amp; Scanner Terbaru</h2>
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto text-xs">
              {(data?.recentLogs || []).map((log) => (
                <div key={log.id} className="py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">{log.action}</span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {new Date(log.timestamp).toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="text-slate-600">{log.details}</div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    Actor: {log.actor} ({log.actorRole}) • {log.outletCode} • {log.scannerId || '-'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
