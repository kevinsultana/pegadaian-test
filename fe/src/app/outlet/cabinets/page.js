'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Layers, Snowflake, Plus, MapPin, Trash2 } from 'lucide-react';

export default function HubCabinetsPage() {
  const { user, isReadOnly, warehouseCode } = useAuth();
  const [zones, setZones] = useState([]);
  const [products, setProducts] = useState([]);
  const [activeProduct, setActiveProduct] = useState('ALL');
  const [activeZoneCode, setActiveZoneCode] = useState('ALL');
  const [cabZoneTarget, setCabZoneTarget] = useState(null);
  const [cabForm, setCabForm] = useState({ cabinetNumber: '04', name: '' });

  const canManage = !isReadOnly && ['SUPER_ADMIN', 'SUPERVISOR_HUB', 'KEPALA_HUB'].includes(user?.role);
  const whCode = warehouseCode || '20';

  const loadData = async (prod = activeProduct) => {
    try {
      const q = prod !== 'ALL' ? `&productCode=${prod}` : '';
      const [zRes, pRes] = await Promise.all([
        apiClient.get(`/master/zones?warehouseCode=${whCode}${q}`),
        apiClient.get('/master/products'),
      ]);
      setZones(zRes.data?.zones || []);
      setProducts(pRes.data?.products || []);
    } catch {
      showToast.error('Gagal memuat zonasi & lemari Hub');
    }
  };

  useEffect(() => {
    loadData(activeProduct);
  }, [activeProduct, whCode]);

  const handleCreateCabInZone = async (e) => {
    e.preventDefault();
    if (!cabZoneTarget) return;
    try {
      const res = await apiClient.post(`/master/zones/${cabZoneTarget.code}/cabinets`, {
        warehouseCode: whCode,
        cabinetNumber: cabForm.cabinetNumber,
        name: cabForm.name,
        levels: 3,
      });
      showToast.success(res.message);
      setCabZoneTarget(null);
      loadData(activeProduct);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menambah lemari Hub');
    }
  };

  const handleDeleteZone = async (id) => {
    try {
      const res = await apiClient.delete(`/master/zones/${id}`);
      showToast.success(res.message);
      loadData(activeProduct);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menghapus zonasi');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-6 h-6 text-emerald-700" />
            Zonasi & Lemari Hub per Produk (Gudang {whCode})
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Zona H (Brankas), D (Display), G (Gadai), N (Titipan), Q (Karantina) dengan pewarisan Produk & Kepemilikan
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setActiveProduct('ALL')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${activeProduct === 'ALL' ? 'bg-emerald-700 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
          >
            Semua Produk
          </button>
          {products.map((p) => (
            <button
              key={p.code}
              onClick={() => setActiveProduct(p.code)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${activeProduct === p.code ? 'bg-emerald-700 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              Produk {p.code} ({p.brandName || p.name})
            </button>
          ))}
          <select
            value={activeZoneCode}
            onChange={(e) => setActiveZoneCode(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
          >
            <option value="ALL">Semua Kode Zona ({zones.length})</option>
            {zones.map((z) => (
              <option key={z.id} value={z.code}>{z.code} — {z.name}</option>
            ))}
          </select>
        </div>

        <div className="space-y-5">
          {zones.filter((z) => activeZoneCode === 'ALL' || z.code === activeZoneCode).map((z) => (
            <div key={z.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-emerald-700" />
                  <span className="font-mono font-bold text-sm">Zona {z.warehouseCode}-{z.code}</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-bold">
                    Produk {z.productCode} ({z.product?.brandName || ''})
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                    {z.zoneType} • {z.allowedOwnership}
                  </span>
                </div>
                {canManage && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setCabZoneTarget(z);
                        setCabForm({ cabinetNumber: String((z.cabinets?.length || 0) + 1).padStart(2, '0'), name: '' });
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> + Tambah Lemari di Zonasi Ini
                    </button>
                    {z.cabinets?.length === 0 && (
                      <button onClick={() => handleDeleteZone(z.id)} className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                {(z.cabinets || []).map((cab) => (
                  <div key={cab.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-1.5">
                    <div className="flex justify-between font-bold">
                      <span className="font-mono">{cab.code}</span>
                      <span className="text-emerald-700">{cab.weightUtilizationPct || 0}%</span>
                    </div>
                    <div className="text-slate-700 truncate font-medium">{cab.name}</div>
                    <div className="text-[11px] text-slate-500">
                      Beban: {(cab.currentWeightKg || 0).toFixed(2)} / {cab.maxCabinetWeightKg || 400} kg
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

        {cabZoneTarget && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <form onSubmit={handleCreateCabInZone} className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900">Tambah Lemari di Zona {cabZoneTarget.code}</h3>
              <p className="text-xs text-slate-500">
                Mewarisi <b>Produk {cabZoneTarget.productCode}</b> & <b>{cabZoneTarget.allowedOwnership}</b>.
              </p>
              <div className="space-y-3 text-xs">
                <input required placeholder="No. Lemari (04)" value={cabForm.cabinetNumber} onChange={(e) => setCabForm({ ...cabForm, cabinetNumber: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono" />
                <input placeholder="Nama Lemari (opsional)" value={cabForm.name} onChange={(e) => setCabForm({ ...cabForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCabZoneTarget(null)} className="px-4 py-2 rounded-xl border text-xs font-semibold">Batal</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold">Buat Lemari</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
