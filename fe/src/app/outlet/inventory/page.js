'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Package } from 'lucide-react';

export default function HubInventoryPage() {
  const [items, setItems] = useState([]);
  const [ownershipFilter, setOwnershipFilter] = useState('');

  useEffect(() => {
    apiClient
      .get('/outlet/outbound/available-items')
      .then((res) => setItems(res.data || []))
      .catch(() => showToast.error('Gagal memuat inventori Hub'));
  }, []);

  const filtered = items.filter((it) => !ownershipFilter || it.ownershipType === ownershipFilter);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Package className="w-6 h-6 text-emerald-700" />
            Inventori Emas Hub per Kepemilikan (RFID & QR)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Pemisahan stok Milik Perusahaan (COMPANY), Agunan Gadai (PAWN), dan Titipan Nasabah (CUSTODY)
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b flex gap-3">
            <select value={ownershipFilter} onChange={(e) => setOwnershipFilter(e.target.value)} className="px-3 py-1.5 rounded-lg border text-xs">
              <option value="">Semua Kepemilikan</option>
              <option value="COMPANY">COMPANY (Milik Perusahaan)</option>
              <option value="PAWN">PAWN (Agunan Gadai)</option>
              <option value="CUSTODY">CUSTODY (Titipan Nasabah)</option>
              <option value="VENDOR_DEFECT">VENDOR_DEFECT (Karantina)</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Serial</th>
                  <th className="px-4 py-3">EPC RFID</th>
                  <th className="px-4 py-3">Produk / SKU</th>
                  <th className="px-4 py-3">Kepemilikan</th>
                  <th className="px-4 py-3">Lokasi</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((it) => (
                  <tr key={it.id}>
                    <td className="px-4 py-3 font-mono font-bold">{it.id}</td>
                    <td className="px-4 py-3 font-mono text-[11px]">{it.rfidTag || '-'}</td>
                    <td className="px-4 py-3">Produk {it.productCode} • {it.skuCode || it.brand}</td>
                    <td className="px-4 py-3 font-semibold">{it.ownershipType}</td>
                    <td className="px-4 py-3 font-mono">{it.drawer?.code || it.slotPosition || '-'}</td>
                    <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{it.currentStatus}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
