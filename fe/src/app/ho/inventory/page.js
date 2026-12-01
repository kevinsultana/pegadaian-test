'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { QrCode } from 'lucide-react';

export default function VaultInventoryPage() {
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [productFilter, setProductFilter] = useState('');

  useEffect(() => {
    apiClient
      .get('/ho/inventory')
      .then((res) => setItems(res.data?.items || res.data || []))
      .catch(() => showToast.error('Gagal memuat inventori Vault'));
  }, []);

  const filtered = items.filter((it) => {
    if (productFilter && it.productCode !== productFilter) return false;
    if (search && !it.id.toLowerCase().includes(search.toLowerCase()) && !(it.skuCode || '').toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <QrCode className="w-6 h-6 text-emerald-700" />
            Inventori & Identitas QR Vault (Gudang 10)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Pelacakan per serial, Produk A/B/C, SKU, Kepemilikan, & Status QC (Mutasi wajib melalui Work Order Center)
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b flex flex-wrap gap-3">
            <input
              placeholder="Cari Serial / SKU..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
            />
            <select value={productFilter} onChange={(e) => setProductFilter(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs">
              <option value="">Semua Produk</option>
              <option value="A">Produk A</option>
              <option value="B">Produk B</option>
              <option value="C">Produk C</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Serial</th>
                  <th className="px-4 py-3">Produk / SKU</th>
                  <th className="px-4 py-3">Berat / Kadar</th>
                  <th className="px-4 py-3">Kepemilikan</th>
                  <th className="px-4 py-3">QC</th>
                  <th className="px-4 py-3">Lokasi Unotek</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((it) => (
                  <tr key={it.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono font-bold">{it.id}</td>
                    <td className="px-4 py-3">Produk {it.productCode || '-'} • {it.skuCode || it.brand}</td>
                    <td className="px-4 py-3">{it.actualWeight || it.weight}g • {it.actualPurity || it.purity}</td>
                    <td className="px-4 py-3">{it.ownershipType || 'COMPANY'}</td>
                    <td className="px-4 py-3">{it.qcStatus || 'PASSED'}</td>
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
