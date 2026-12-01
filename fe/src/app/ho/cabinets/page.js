'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Layers, Snowflake, AlertTriangle, Plus } from 'lucide-react';

export default function VaultCabinetsPage() {
  const { user, isReadOnly } = useAuth();
  const [cabinets, setCabinets] = useState([]);
  const [summary, setSummary] = useState({});
  const [activeProduct, setActiveProduct] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);

  const [addForm, setAddForm] = useState({
    lockedProduct: 'A',
    zoneCode: 'V1A',
    cabinetNumber: '09',
    zoneType: 'VAULT_STORAGE',
    name: '',
  });

  const canCreate = !isReadOnly && ['SUPER_ADMIN', 'SUPERVISOR_VAULT', 'KEPALA_VAULT'].includes(user?.role);

  const loadCabinets = async (prod = activeProduct) => {
    setLoading(true);
    try {
      const q = prod !== 'ALL' ? `?productCode=${prod}` : '';
      const res = await apiClient.get(`/ho/cabinets${q}`);
      setCabinets(res.data?.cabinets || (Array.isArray(res.data) ? res.data : []));
      setSummary(res.data?.summaryByProduct || {});
    } catch {
      showToast.error('Gagal memuat daftar lemari Vault');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCabinets(activeProduct);
  }, [activeProduct]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/ho/cabinets', {
        warehouseCode: '10',
        ...addForm,
      });
      showToast.success(res.message);
      setShowAdd(false);
      loadCabinets(activeProduct);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menambah lemari Vault');
    }
  };

  const grouped = ['A', 'B', 'C'].reduce((acc, p) => {
    const list = cabinets.filter((c) => c.lockedProduct === p);
    if (list.length > 0) acc[p] = list;
    return acc;
  }, {});
  const ungrouped = cabinets.filter((c) => !['A', 'B', 'C'].includes(c.lockedProduct));

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-6 h-6 text-emerald-700" />
              Lemari & Zona Vault per Produk (A / B / C)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Kode Unotek 10-karakter (10-V1A-01), segregasi produk terkunci, batas 400 kg/lemari & 80 kg/level
            </p>
          </div>
          {canCreate && (
            <button
              onClick={() => setShowAdd(true)}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Tambah Lemari Unotek
            </button>
          )}
        </div>

        {/* Ringkasan Agregat per Produk */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {['A', 'B', 'C'].map((p) => {
            const s = summary[p] || { cabinetCount: 0, totalPieces: 0, totalWeightKg: 0, maxWeightKg: 0, utilizationPct: 0 };
            return (
              <div key={p} className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-900">Produk {p} ({s.cabinetCount} Lemari)</div>
                  <div className="text-slate-500 mt-0.5">{s.totalPieces} keping • {s.totalWeightKg} / {s.maxWeightKg} kg</div>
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

        {loading ? (
          <div className="text-xs text-slate-400 py-10 text-center">Memuat lemari Vault...</div>
        ) : (
          <div className="space-y-6">
            {Object.entries(grouped).map(([prod, list]) => (
              <div key={prod} className="space-y-3">
                <h2 className="text-sm font-bold text-slate-800 border-b pb-1.5">Kategori Produk {prod} ({list.length} unit)</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  {list.map((cab) => (
                    <Link
                      key={cab.id}
                      href={`/ho/cabinets/${cab.code}`}
                      className="bg-white p-4 rounded-2xl border border-slate-200 hover:border-emerald-600 transition shadow-2xs space-y-2 block"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-xs text-slate-900">{cab.code}</span>
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-bold">Produk {cab.lockedProduct}</span>
                      </div>
                      <div className="text-xs font-semibold text-slate-700 truncate">{cab.name}</div>
                      <div className="text-[11px] text-slate-500">
                        Beban: <b>{(cab.currentWeightKg || 0).toFixed(2)}</b> / {cab.maxCabinetWeightKg || 400} kg ({cab.weightUtilizationPct || 0}%)
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div className={`h-full ${cab.isOverWarningThreshold ? 'bg-rose-500' : 'bg-emerald-600'}`} style={{ width: `${Math.min(100, cab.weightUtilizationPct || 0)}%` }} />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1">
                        <span>{cab.zoneType || 'VAULT'} ({cab.totalOccupied}/{cab.totalCapacity} slot)</span>
                        {cab.isFrozen && <span className="text-sky-700 font-bold flex items-center gap-0.5"><Snowflake className="w-3 h-3" /> FROZEN</span>}
                        {cab.isOverWarningThreshold && !cab.isFrozen && <span className="text-rose-600 font-bold flex items-center gap-0.5"><AlertTriangle className="w-3 h-3" /> &ge;80%</span>}
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            {ungrouped.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {ungrouped.map((cab) => (
                  <Link key={cab.id} href={`/ho/cabinets/${cab.code}`} className="bg-white p-4 rounded-2xl border border-slate-200 block text-xs">
                    <div className="font-mono font-bold">{cab.code}</div>
                    <div className="text-slate-600 truncate">{cab.name}</div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {showAdd && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <form onSubmit={handleCreate} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900">Tambah Lemari Vault Unotek (MD-001)</h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Master Produk Terkunci</label>
                  <select
                    value={addForm.lockedProduct}
                    onChange={(e) => {
                      const p = e.target.value;
                      setAddForm({ ...addForm, lockedProduct: p, zoneCode: `${addForm.zoneCode.slice(0, 2)}${p}` });
                    }}
                    className="w-full px-3 py-2 rounded-xl border"
                  >
                    <option value="A">Produk A</option>
                    <option value="B">Produk B</option>
                    <option value="C">Produk C</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kode Zona (3 char)</label>
                  <input required placeholder="V1A" value={addForm.zoneCode} onChange={(e) => setAddForm({ ...addForm, zoneCode: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">No. Lemari (2 digit)</label>
                  <input required placeholder="09" value={addForm.cabinetNumber} onChange={(e) => setAddForm({ ...addForm, cabinetNumber: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Tipe Zona</label>
                  <select value={addForm.zoneType} onChange={(e) => setAddForm({ ...addForm, zoneType: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                    <option value="VAULT_STORAGE">VAULT_STORAGE</option>
                    <option value="QUARANTINE">QUARANTINE</option>
                    <option value="STAGING">STAGING</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block font-medium text-slate-600 mb-1">Nama Lemari (opsional)</label>
                  <input placeholder="Vault Lemari 09 (Produk A)" value={addForm.name} onChange={(e) => setAddForm({ ...addForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-xl border text-xs font-semibold">Batal</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold">Simpan Lemari (400kg/80kg)</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
