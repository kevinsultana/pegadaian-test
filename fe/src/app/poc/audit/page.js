'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { FileText, Search } from 'lucide-react';

export default function PocAuditPage() {
  const [auditTrails, setAuditTrails] = useState([]);
  const [items, setItems] = useState([]);
  const [serialFilter, setSerialFilter] = useState('');

  const loadData = async (sn = '') => {
    try {
      const q = sn ? `?serial=${encodeURIComponent(sn)}` : '';
      const res = await apiClient.get(`/poc/audit${q}`);
      setAuditTrails(res.data?.auditTrails || []);
      setItems(res.data?.items || []);
    } catch {
      showToast.error('Gagal memuat Audit Trail & Traceability');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-6 h-6 text-emerald-700" />
              UC-12: Audit Trail &amp; Traceability Kronologis (Vault QR → Hub RFID)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Menampilkan riwayat penuh tiap Serial Number dari segel QR box di Vault hingga RFID EPC di Hub beserta User, Outlet, dan Scanner ID.
            </p>
          </div>
          <div className="flex gap-2 text-xs">
            <input
              placeholder="Cari Serial Number..."
              value={serialFilter}
              onChange={(e) => setSerialFilter(e.target.value.toUpperCase())}
              className="px-3 py-1.5 rounded-xl border font-mono"
            />
            <button onClick={() => loadData(serialFilter)} className="px-3.5 py-1.5 rounded-xl bg-emerald-700 text-white font-semibold flex items-center gap-1">
              <Search className="w-3.5 h-3.5" /> Cari SN
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
            <h2 className="text-sm font-bold text-slate-900">Kronologi Per Keping Emas ({items.length})</h2>
            <div className="space-y-3 max-h-[520px] overflow-y-auto">
              {items.map((it) => (
                <div key={it.id} className="p-3.5 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-sm text-emerald-700">{it.id}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">{it.currentStatus}</span>
                  </div>
                  <div className="text-slate-600">
                    Merk {it.productCode} ({it.weight}g) • Outlet: <b>{it.outletCode}</b> • RFID: <span className="font-mono">{it.rfidTag || '-'}</span>
                  </div>
                  <div className="space-y-1 pl-2 border-l-2 border-emerald-200">
                    {(it.histories || []).map((h) => (
                      <div key={h.id} className="text-[11px]">
                        <span className="font-bold text-slate-800">{h.event}</span> — {h.details}
                        <div className="text-[10px] text-slate-400 font-mono">
                          {new Date(h.timestamp).toLocaleString('id-ID')} • {h.actor} ({h.actorRole}) • {h.outletCode} • {h.scannerId}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
            <h2 className="text-sm font-bold text-slate-900">Log Audit Trail Sistem ({auditTrails.length})</h2>
            <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
              {auditTrails.map((a) => (
                <div key={a.id} className="py-2.5 space-y-0.5">
                  <div className="flex justify-between">
                    <span className="font-bold text-slate-800">{a.action}</span>
                    <span className="font-mono text-[10px] text-slate-400">{new Date(a.timestamp).toLocaleString('id-ID')}</span>
                  </div>
                  <div className="text-slate-600">{a.details}</div>
                  <div className="font-mono text-[10px] text-slate-400">
                    {a.actor} ({a.actorRole}) • {a.outletCode} • {a.scannerId}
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
