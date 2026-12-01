'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Layers, Snowflake, AlertTriangle } from 'lucide-react';

export default function VaultCabinetsPage() {
  const [cabinets, setCabinets] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient
      .get('/ho/cabinets')
      .then((res) => setCabinets(res.data || []))
      .catch(() => showToast.error('Gagal memuat daftar lemari Vault'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-6 h-6 text-emerald-700" />
            Lemari & Zona Vault Unotek (Gudang 10)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Segregasi Produk A/B/C, Batas Beban 400 kg/lemari & 80 kg/level, serta Status Freeze Stock Opname
          </p>
        </div>

        {loading ? (
          <div className="text-xs text-slate-400 py-10 text-center">Memuat lemari Vault...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {cabinets.map((cab) => (
              <Link
                key={cab.id}
                href={`/ho/cabinets/${cab.code}`}
                className="bg-white p-4 rounded-2xl border border-slate-200 hover:border-emerald-600 transition shadow-2xs space-y-2 block"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-xs text-slate-900">{cab.code}</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-bold">
                    Produk {cab.lockedProduct || '-'}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-700 truncate">{cab.name}</div>
                <div className="text-[11px] text-slate-500">
                  Beban: <b>{(cab.currentWeightKg || 0).toFixed(2)}</b> / {cab.maxCabinetWeightKg || 400} kg ({cab.weightUtilizationPct || 0}%)
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full ${cab.isOverWarningThreshold ? 'bg-rose-500' : 'bg-emerald-600'}`}
                    style={{ width: `${Math.min(100, cab.weightUtilizationPct || 0)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1">
                  <span>{cab.zoneType || 'VAULT'} ({cab.totalOccupied}/{cab.totalCapacity} slot)</span>
                  {cab.isFrozen && <span className="text-sky-700 font-bold flex items-center gap-0.5"><Snowflake className="w-3 h-3" /> FROZEN</span>}
                  {cab.isOverWarningThreshold && !cab.isFrozen && <span className="text-rose-600 font-bold flex items-center gap-0.5"><AlertTriangle className="w-3 h-3" /> &ge;80%</span>}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
