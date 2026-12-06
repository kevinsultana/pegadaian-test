'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { FileText, Search } from 'lucide-react';

export default function WmsAuditPage() {
  const [data, setData] = useState({ auditTrails: [], items: [], seals: [] });
  const [serial, setSerial] = useState('');

  const loadData = async (sn = '') => {
    try {
      const res = await apiClient.get(`/wms/audit${sn ? `?serial=${encodeURIComponent(sn)}` : ''}`);
      setData(res.data || { auditTrails: [], items: [], seals: [] });
    } catch {
      showToast.error('Gagal memuat Audit Trail');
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
              Audit Trail &amp; Traceability End-to-End (SN ↔ Segel QR ↔ RFID EPC)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">Jejak kronologis immutable terikat Work Order, Outlet, &amp; Scanner ID.</p>
          </div>
          <div className="flex gap-2 text-xs">
            <input value={serial} onChange={(e) => setSerial(e.target.value.toUpperCase())} placeholder="Cari Serial Number..." className="px-3 py-1.5 rounded-xl border font-mono" />
            <button onClick={() => loadData(serial)} className="px-3.5 py-1.5 rounded-xl bg-emerald-700 text-white font-semibold inline-flex items-center gap-1"><Search className="w-3.5 h-3.5" /> Cari</button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
          <div className="bg-white p-5 rounded-2xl border space-y-3 max-h-[540px] overflow-y-auto">
            <h2 className="text-sm font-bold">Kronologi Keping Emas ({data.items?.length || 0})</h2>
            {(data.items || []).map((it) => (
              <div key={it.id} className="p-3 rounded-xl border space-y-1.5">
                <div className="flex justify-between">
                  <span className="font-mono font-bold text-emerald-700">{it.id}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">{it.currentStatus} • {it.ownershipType}</span>
                </div>
                <div className="text-[11px] text-slate-600">Merk {it.productCode} ({it.weight}g) • RFID: <span className="font-mono">{it.rfidTag || '-'}</span></div>
                <div className="pl-2 border-l-2 border-emerald-200 space-y-1">
                  {(it.histories || []).map((h) => (
                    <div key={h.id} className="text-[11px]">
                      <b>{h.event}</b> [{h.woNumber}] — {h.details}
                      <div className="text-[10px] font-mono text-slate-400">{new Date(h.timestamp).toLocaleString('id-ID')} • {h.actor} • {h.outletCode} • {h.scannerId}</div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white p-5 rounded-2xl border space-y-2 max-h-[540px] overflow-y-auto">
            <h2 className="text-sm font-bold">Log Audit Trail &amp; Segel VOID</h2>
            {(data.auditTrails || []).map((a) => (
              <div key={a.id} className="py-2 border-b border-slate-100 space-y-0.5">
                <div className="flex justify-between">
                  <span className="font-bold">{a.action} {a.woNumber ? `(${a.woNumber})` : ''}</span>
                  <span className="font-mono text-[10px] text-slate-400">{new Date(a.timestamp).toLocaleString('id-ID')}</span>
                </div>
                <div className="text-slate-600">{a.details}</div>
                <div className="font-mono text-[10px] text-slate-400">{a.actor} ({a.actorRole}) • {a.outletCode} • {a.scannerId}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
