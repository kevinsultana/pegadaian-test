'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { AppSelect } from '@/components/ui';
import { FileSpreadsheet, Download, Printer, RefreshCw, Loader2 } from 'lucide-react';

export default function WmsStockCardPage() {
  const [rows, setRows] = useState([]);
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [whCode, setWhCode] = useState('');
  const [ownershipType, setOwnershipType] = useState('');
  const [brandCode, setBrandCode] = useState('');
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    try {
      const p = new URLSearchParams();
      if (whCode) p.set('whCode', whCode);
      if (ownershipType) p.set('ownershipType', ownershipType);
      if (brandCode) p.set('brandCode', brandCode);
      const [res, prodRes, locRes] = await Promise.all([
        apiClient.get(`/wms/stock-card?${p.toString()}`),
        apiClient.get('/wms/products'),
        apiClient.get('/wms/locations'),
      ]);
      setRows(res.data || []);
      setProducts(prodRes.data || []);
      setLocations(locRes.data || []);
    } catch {
      showToast.error('Gagal memuat Kartu Stok');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [whCode, ownershipType, brandCode]);

  const exportCsv = () => {
    const header = ['Tanggal', 'No. WO', 'Dokumen Sumber', 'Segel/RFID', 'Kepemilikan', 'Mutasi', 'WH', 'Lemari', 'Merek', 'Awal Pcs', 'Awal Gram', 'Masuk Pcs', 'Masuk Gram', 'Keluar Pcs', 'Keluar Gram', 'Akhir Pcs', 'Akhir Gram'];
    const lines = rows.map((r) => [
      new Date(r.timestamp).toISOString(),
      r.woNumber,
      r.sourceDocNumber || '',
      r.sealOrRfid || '',
      r.ownershipType,
      r.mutationType,
      r.whCode,
      r.cabinetCode || '',
      r.brandCode,
      r.openingPcs,
      r.openingGrams,
      r.inPcs,
      r.inGrams,
      r.outPcs,
      r.outGrams,
      r.closingPcs,
      r.closingGrams,
    ].join(','));
    const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stock-card-wms-v4-${Date.now()}.csv`;
    a.click();
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-6 h-6 text-emerald-700" />
              Kartu Stok
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">Mutasi masuk, keluar, dan saldo akhir per Work Order, segel QR/RFID, serta kepemilikan.</p>
          </div>
          <div className="flex gap-2 text-xs">
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setLoading(true);
                loadData();
              }}
              className="px-3.5 py-2 rounded-xl border bg-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Muat Ulang
            </button>
            <button onClick={exportCsv} className="px-3.5 py-2 rounded-xl bg-emerald-700 text-white font-semibold inline-flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5" /> Unduh CSV
            </button>
            <button onClick={() => window.print()} className="px-3.5 py-2 rounded-xl border bg-white font-semibold inline-flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5" /> Cetak Kartu Stok
            </button>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border flex flex-wrap gap-3 text-xs">
          <div className="min-w-[200px]">
            <AppSelect
              isClearable
              value={whCode}
              onValueChange={(val) => setWhCode(val)}
              options={locations.map((l) => ({ value: l.warehouseCode, label: `WH ${l.warehouseCode} — ${l.name}` }))}
              placeholder="Semua Gudang"
            />
          </div>
          <div className="min-w-[210px]">
            <AppSelect
              isClearable
              isSearchable={false}
              value={ownershipType}
              onValueChange={(val) => setOwnershipType(val)}
              options={[
                { value: 'COMPANY', label: 'COMPANY (Stok Perusahaan)' },
                { value: 'CUSTOMER', label: 'CUSTOMER (Titipan Nasabah)' },
              ]}
              placeholder="Semua Kepemilikan"
            />
          </div>
          <div className="min-w-[190px]">
            <AppSelect
              isClearable
              value={brandCode}
              onValueChange={(val) => setBrandCode(val)}
              options={products.map((p) => ({ value: p.code, label: `${p.code} — ${p.brandName || p.name}` }))}
              placeholder="Semua Merek"
            />
          </div>
        </div>

        <div className="bg-white rounded-2xl border overflow-x-auto">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-3 py-2.5">Tanggal</th>
                <th className="px-3 py-2.5">No. WO / Sumber</th>
                <th className="px-3 py-2.5">Segel / RFID</th>
                <th className="px-3 py-2.5">Kepemilikan</th>
                <th className="px-3 py-2.5">Mutasi / Lokasi</th>
                <th className="px-3 py-2.5">Awal (Pcs / g)</th>
                <th className="px-3 py-2.5 text-emerald-700">Masuk (Pcs / g)</th>
                <th className="px-3 py-2.5 text-rose-700">Keluar (Pcs / g)</th>
                <th className="px-3 py-2.5">Akhir (Pcs / g)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    <span className="inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin text-emerald-700" /> Memuat kartu stok...</span>
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-400">Belum ada mutasi kartu stok.</td></tr>
              ) : rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-mono text-[10px]">{new Date(r.timestamp).toLocaleString('id-ID')}</td>
                  <td className="px-3 py-2 font-mono font-bold">{r.woNumber}<div className="text-[10px] text-slate-400">{r.sourceDocNumber || '-'}</div></td>
                  <td className="px-3 py-2 font-mono">{r.sealOrRfid || '-'}</td>
                  <td className="px-3 py-2"><span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${r.ownershipType === 'COMPANY' ? 'bg-emerald-50 text-emerald-800' : 'bg-purple-50 text-purple-800'}`}>{r.ownershipType}</span></td>
                  <td className="px-3 py-2"><b>{r.mutationType}</b><div>WH {r.whCode} {r.cabinetCode ? `• ${r.cabinetCode}` : ''}</div></td>
                  <td className="px-3 py-2 font-mono">{r.openingPcs} / {Number(r.openingGrams).toFixed(2)}g</td>
                  <td className="px-3 py-2 font-mono text-emerald-700 font-bold">+{r.inPcs} / +{Number(r.inGrams).toFixed(2)}g</td>
                  <td className="px-3 py-2 font-mono text-rose-700 font-bold">-{r.outPcs} / -{Number(r.outGrams).toFixed(2)}g</td>
                  <td className="px-3 py-2 font-mono font-bold">{r.closingPcs} / {Number(r.closingGrams).toFixed(2)}g</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardLayout>
  );
}
