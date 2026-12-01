'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Layers, Snowflake } from 'lucide-react';

export default function HubCabinetsPage() {
  const [cabinets, setCabinets] = useState([]);

  useEffect(() => {
    apiClient
      .get('/outlet/cabinets')
      .then((res) => setCabinets(res.data || []))
      .catch(() => showToast.error('Gagal memuat lemari Hub'));
  }, []);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-6 h-6 text-emerald-700" />
            Lemari & Zona Hub (H: Brankas, D: Display, G: Gadai, N: Titipan, Q: Karantina)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Segregasi produk A/B/C dan segregasi kepemilikan (COMPANY, PAWN, CUSTODY, VENDOR_DEFECT)
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {cabinets.map((cab) => (
            <div key={cab.id} className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-slate-900">{cab.code}</span>
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-bold">
                  Produk {cab.lockedProduct || '-'}
                </span>
              </div>
              <div className="font-semibold text-slate-700 truncate">{cab.name}</div>
              <div className="text-[11px] text-slate-500">
                Zona: <b>{cab.zoneType}</b> • Izin: <b>{cab.allowedOwnership || 'COMPANY'}</b>
              </div>
              {cab.isFrozen && (
                <div className="text-[10px] text-sky-700 font-bold flex items-center gap-1">
                  <Snowflake className="w-3 h-3" /> FROZEN OPNAME
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}
