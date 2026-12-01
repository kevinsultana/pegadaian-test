'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Layers, Snowflake, Plus } from 'lucide-react';

export default function HubCabinetsPage() {
  const { user, isReadOnly } = useAuth();
  const [cabinets, setCabinets] = useState([]);
  const [summary, setSummary] = useState({});
  const [activeProduct, setActiveProduct] = useState('ALL');
  const [showAdd, setShowAdd] = useState(false);

  const [addForm, setAddForm] = useState({
    lockedProduct: 'A',
    zoneCode: 'H1A',
    cabinetNumber: '04',
    zoneType: 'HUB_STORAGE',
    allowedOwnership: 'COMPANY',
    name: '',
  });

  const canCreate = !isReadOnly && ['SUPER_ADMIN', 'SUPERVISOR_HUB', 'KEPALA_HUB'].includes(user?.role);

  const loadCabinets = async (prod = activeProduct) => {
    try {
      const q = prod !== 'ALL' ? `?productCode=${prod}` : '';
      const res = await apiClient.get(`/outlet/cabinets${q}`);
      setCabinets(res.data?.cabinets || (Array.isArray(res.data) ? res.data : []));
      setSummary(res.data?.summaryByProduct || {});
    } catch {
      showToast.error('Gagal memuat lemari Hub');
    }
  };

  useEffect(() => {
    loadCabinets(activeProduct);
  }, [activeProduct]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      const code = `20-${addForm.zoneCode}-${addForm.cabinetNumber}`;
      const res = await apiClient.post('/outlet/cabinets', {
        ...addForm,
        code,
        name: addForm.name || `Hub ${addForm.zoneType} Produk ${addForm.lockedProduct}`,
      });
      showToast.success(res.message);
      setShowAdd(false);
      loadCabinets(activeProduct);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menambah lemari Hub');
    }
  };

  const grouped = ['A', 'B', 'C'].reduce((acc, p) => {
    const list = cabinets.filter((c) => c.lockedProduct === p);
    if (list.length > 0) acc[p] = list;
    return acc;
  }, {});

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-6 h-6 text-emerald-700" />
              Lemari & Zona Hub per Produk (A / B / C)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Zona H (Brankas), D (Display), G (Gadai), N (Titipan), Q (Karantina) dengan segregasi produk & kepemilikan
            </p>
          </div>
          {canCreate && (
            <button onClick={() => setShowAdd(true)} className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Tambah Lemari Hub
            </button>
          )}
        </div>

        {/* Ringkasan per Produk */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {['A', 'B', 'C'].map((p) => {
            const s = summary[p] || { cabinetCount: 0, totalPieces: 0, totalWeightKg: 0, maxWeightKg: 0, utilizationPct: 0 };
            return (
              <div key={p} className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-900">Produk {p} ({s.cabinetCount} Lemari)</div>
                  <div className="text-slate-500 mt-0.5">{s.totalPieces} keping • {s.totalWeightKg} kg</div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-bold">{s.utilizationPct}%</span>
              </div>
            );
          })}
        </div>

        {/* Tab Kategori Produk */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'ALL', label: 'Semua Produk' },
            { id: 'A', label: 'Produk A' },
            { id: 'B', label: 'Produk B' },
            { id: 'C', label: 'Produk C' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveProduct(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${activeProduct === t.id ? 'bg-emerald-700 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="space-y-6">
          {Object.entries(grouped).map(([prod, list]) => (
            <div key={prod} className="space-y-3">
              <h2 className="text-sm font-bold text-slate-800 border-b pb-1.5">Kategori Produk {prod} ({list.length} unit)</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {list.map((cab) => (
                  <div key={cab.id} className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-slate-900">{cab.code}</span>
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-bold">Produk {cab.lockedProduct}</span>
                    </div>
                    <div className="font-semibold text-slate-700 truncate">{cab.name}</div>
                    <div className="text-[11px] text-slate-500">
                      Zona: <b>{cab.zoneType}</b> • Izin: <b>{cab.allowedOwnership || 'COMPANY'}</b>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Beban: <b>{(cab.currentWeightKg || 0).toFixed(2)}</b> / {cab.maxCabinetWeightKg || 400} kg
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
          ))}
        </div>

        {showAdd && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <form onSubmit={handleCreate} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900">Tambah Lemari Hub (MD-003)</h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Master Produk</label>
                  <select value={addForm.lockedProduct} onChange={(e) => setAddForm({ ...addForm, lockedProduct: e.target.value, zoneCode: `${addForm.zoneCode.slice(0, 2)}${e.target.value}` })} className="w-full px-3 py-2 rounded-xl border">
                    <option value="A">Produk A</option>
                    <option value="B">Produk B</option>
                    <option value="C">Produk C</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kode Zona</label>
                  <input required value={addForm.zoneCode} onChange={(e) => setAddForm({ ...addForm, zoneCode: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">No. Lemari</label>
                  <input required value={addForm.cabinetNumber} onChange={(e) => setAddForm({ ...addForm, cabinetNumber: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kepemilikan Diizinkan</label>
                  <select value={addForm.allowedOwnership} onChange={(e) => setAddForm({ ...addForm, allowedOwnership: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                    <option value="COMPANY">COMPANY</option>
                    <option value="PAWN">PAWN (Zona G)</option>
                    <option value="CUSTODY">CUSTODY (Zona N)</option>
                    <option value="VENDOR_DEFECT">VENDOR_DEFECT (Zona Q)</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-xl border text-xs font-semibold">Batal</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold">Simpan Lemari</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
