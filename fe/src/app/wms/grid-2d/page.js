'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Grid } from 'lucide-react';

export default function WmsGrid2dPage() {
  const [cabinets, setCabinets] = useState([]);
  const [whFilter, setWhFilter] = useState('');
  const [zoneFilter, setZoneFilter] = useState('');

  const loadData = async () => {
    try {
      const params = new URLSearchParams();
      if (whFilter) params.set('warehouseCode', whFilter);
      if (zoneFilter) params.set('zoneType', zoneFilter);
      const res = await apiClient.get(`/wms/grid-2d?${params.toString()}`);
      setCabinets(res.data || []);
    } catch {
      showToast.error('Gagal memuat Grid Okupansi 2D');
    }
  };

  useEffect(() => {
    loadData();
  }, [whFilter, zoneFilter]);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Grid className="w-6 h-6 text-emerald-700" />
              Grid Okupansi Lemari / Laci 2D (Lokasi 10-Digit Opsi 1A)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Matriks visual per Gudang → Zona → Lemari dengan daftar Box Bersegel QR (Vault) &amp; RFID (Hub).
            </p>
          </div>
          <div className="flex gap-2 text-xs">
            <select value={whFilter} onChange={(e) => setWhFilter(e.target.value)} className="px-3 py-2 rounded-xl border bg-white font-semibold">
              <option value="">Semua Gudang (10 &amp; 20)</option>
              <option value="10">WH 10 — Vault Utama</option>
              <option value="20">WH 20 — Vault Hub</option>
            </select>
            <select value={zoneFilter} onChange={(e) => setZoneFilter(e.target.value)} className="px-3 py-2 rounded-xl border bg-white font-semibold">
              <option value="">Semua Zona</option>
              <option value="V">Zona V (Vault Utama)</option>
              <option value="Q">Zona Q (Karantina &amp; Hold)</option>
              <option value="H">Zona H (Hub RFID)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {cabinets.map((cab) => (
            <div key={cab.id} className="bg-white rounded-2xl border-2 border-slate-200 p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b pb-2">
                <div>
                  <div className="font-mono font-bold text-sm text-emerald-700">{cab.code}</div>
                  <div className="text-[10px] font-mono text-slate-400">10-Digit: {cab.locationCode10} | QR: {cab.qrCode}</div>
                </div>
                <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">
                  WH {cab.warehouseCode} • Zona {cab.zoneType}
                </span>
              </div>
              <div className="font-semibold text-slate-800">{cab.name}</div>
              <div className="p-2 rounded-lg bg-slate-50 border font-mono text-[10px] text-slate-600">
                Filter Dinamis: {JSON.stringify(cab.allowedRules)}
              </div>

              <div className="space-y-1.5">
                {(cab.boxes || []).map((b) => (
                  <div key={b.id} className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 space-y-1">
                    <div className="flex justify-between font-mono font-bold text-emerald-900">
                      <span>{b.boxCode} ({b.seals?.[0]?.sealCode || '-'})</span>
                      <span>{b.items?.length || 0} pcs</span>
                    </div>
                    <div className="text-[10px] text-emerald-700">
                      {b.ownershipType} {b.customer ? `(${b.customer.name})` : ''} • Merk {b.brandCode} {b.weightGrams}g
                    </div>
                  </div>
                ))}
                {(cab.items || []).length > 0 && (
                  <div className="p-2 rounded-lg bg-indigo-50 border border-indigo-200">
                    <div className="font-bold text-indigo-900">{cab.items.length} keping RFID IN_HUB</div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {cab.items.map((it) => (
                        <span key={it.id} className="px-1.5 py-0.5 rounded bg-white border font-mono text-[10px]">{it.id}</span>
                      ))}
                    </div>
                  </div>
                )}
                {(cab.boxes || []).length === 0 && (cab.items || []).length === 0 && (
                  <div className="text-center py-3 text-slate-400 italic">Lemari kosong</div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}
