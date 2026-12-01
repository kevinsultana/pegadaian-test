'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Layers, Snowflake, AlertTriangle, Plus, Trash2, MapPin } from 'lucide-react';

export default function VaultCabinetsPage() {
  const { user, isReadOnly } = useAuth();
  const [zones, setZones] = useState([]);
  const [products, setProducts] = useState([]);
  const [activeProduct, setActiveProduct] = useState('ALL');
  const [activeZoneCode, setActiveZoneCode] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const [showZoneModal, setShowZoneModal] = useState(false);
  const [zoneForm, setZoneForm] = useState({
    code: 'V2A',
    warehouseCode: '10',
    name: '',
    zoneType: 'VAULT_STORAGE',
    productCode: 'A',
    allowedOwnership: 'COMPANY',
  });

  const [cabZoneTarget, setCabZoneTarget] = useState(null);
  const [cabForm, setCabForm] = useState({ cabinetNumber: '09', name: '' });

  const canManage = !isReadOnly && ['SUPER_ADMIN', 'SUPERVISOR_VAULT', 'KEPALA_VAULT'].includes(user?.role);

  const loadData = async (prod = activeProduct) => {
    setLoading(true);
    try {
      const q = prod !== 'ALL' ? `&productCode=${prod}` : '';
      const [zRes, pRes] = await Promise.all([
        apiClient.get(`/master/zones?warehouseCode=10${q}`),
        apiClient.get('/master/products'),
      ]);
      setZones(zRes.data?.zones || []);
      setProducts(pRes.data?.products || []);
    } catch {
      showToast.error('Gagal memuat data zonasi & lemari Vault');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(activeProduct);
  }, [activeProduct]);

  const handleCreateZone = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/master/zones', zoneForm);
      showToast.success(res.message);
      setShowZoneModal(false);
      loadData(activeProduct);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal membuat zonasi');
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

  const handleCreateCabInZone = async (e) => {
    e.preventDefault();
    if (!cabZoneTarget) return;
    try {
      const res = await apiClient.post(`/master/zones/${cabZoneTarget.code}/cabinets`, {
        warehouseCode: '10',
        cabinetNumber: cabForm.cabinetNumber,
        name: cabForm.name,
      });
      showToast.success(res.message);
      setCabZoneTarget(null);
      loadData(activeProduct);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menambah lemari di zonasi');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-6 h-6 text-emerald-700" />
              Master Zonasi & Lemari Vault per Produk (Gudang 10)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Kelola Zonasi (V1A/V1B/V1C/S1x/Q1x) beserta lemari di dalamnya (otomatis mewarisi Produk/Merek & Kepemilikan)
            </p>
          </div>
          {canManage && (
            <button
              onClick={() => setShowZoneModal(true)}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Tambah Zonasi Baru
            </button>
          )}
        </div>

        {/* Tab Filter Produk */}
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

        {loading ? (
          <div className="text-xs text-slate-400 py-10 text-center">Memuat zonasi & lemari Vault...</div>
        ) : (
          <div className="space-y-5">
            {zones.filter((z) => activeZoneCode === 'ALL' || z.code === activeZoneCode).map((z) => (
              <div key={z.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
                  <div className="flex items-center gap-2.5">
                    <MapPin className="w-4 h-4 text-emerald-700" />
                    <span className="font-mono font-bold text-sm text-slate-900">Zona {z.warehouseCode}-{z.code}</span>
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
                        <button onClick={() => handleDeleteZone(z.id)} className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600" title="Hapus Zonasi">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {z.cabinets?.length === 0 ? (
                  <div className="text-xs text-slate-400 py-3">Belum ada lemari di zonasi ini.</div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                    {z.cabinets.map((cab) => (
                      <Link
                        key={cab.id}
                        href={`/ho/cabinets/${cab.code}`}
                        className="p-3.5 rounded-xl border border-slate-200 hover:border-emerald-600 bg-slate-50/40 hover:bg-white transition space-y-2 block"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-xs text-slate-900">{cab.code}</span>
                          <span className="text-[10px] font-bold text-emerald-700">{cab.weightUtilizationPct || 0}%</span>
                        </div>
                        <div className="text-xs font-medium text-slate-700 truncate">{cab.name}</div>
                        <div className="text-[11px] text-slate-500">
                          Beban: <b>{(cab.currentWeightKg || 0).toFixed(2)}</b> / {cab.maxCabinetWeightKg || 400} kg
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div className={`h-full ${cab.weightUtilizationPct >= 80 ? 'bg-rose-500' : 'bg-emerald-600'}`} style={{ width: `${Math.min(100, cab.weightUtilizationPct || 0)}%` }} />
                        </div>
                        <div className="flex justify-between text-[10px] text-slate-500">
                          <span>{cab.totalOccupied}/{cab.totalCapacity} slot</span>
                          {cab.isFrozen && <span className="text-sky-700 font-bold flex items-center gap-0.5"><Snowflake className="w-3 h-3" /> FROZEN</span>}
                          {cab.weightUtilizationPct >= 80 && !cab.isFrozen && <span className="text-rose-600 font-bold flex items-center gap-0.5"><AlertTriangle className="w-3 h-3" /> &ge;80%</span>}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Modal Tambah Zonasi */}
        {showZoneModal && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <form onSubmit={handleCreateZone} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900">Tambah Zonasi Vault (Gudang 10)</h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Produk / Merek</label>
                  <select
                    value={zoneForm.productCode}
                    onChange={(e) => {
                      const p = e.target.value;
                      setZoneForm({ ...zoneForm, productCode: p, code: `${zoneForm.code.slice(0, 2)}${p}` });
                    }}
                    className="w-full px-3 py-2 rounded-xl border"
                  >
                    {products.map((p) => (
                      <option key={p.code} value={p.code}>Produk {p.code} ({p.brandName || p.name})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kode Zona (3 char)</label>
                  <input required placeholder="V2A" value={zoneForm.code} onChange={(e) => setZoneForm({ ...zoneForm, code: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Tipe Zona</label>
                  <select value={zoneForm.zoneType} onChange={(e) => setZoneForm({ ...zoneForm, zoneType: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                    <option value="VAULT_STORAGE">VAULT_STORAGE</option>
                    <option value="STAGING">STAGING</option>
                    <option value="QUARANTINE">QUARANTINE</option>
                    <option value="RECEIVING">RECEIVING</option>
                    <option value="TAGGING_QC">TAGGING_QC</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kepemilikan</label>
                  <select value={zoneForm.allowedOwnership} onChange={(e) => setZoneForm({ ...zoneForm, allowedOwnership: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                    <option value="COMPANY">COMPANY</option>
                    <option value="VENDOR_DEFECT">VENDOR_DEFECT</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block font-medium text-slate-600 mb-1">Nama Zonasi</label>
                  <input required placeholder="Vault Blok 2 Produk A (ANTAM)" value={zoneForm.name} onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowZoneModal(false)} className="px-4 py-2 rounded-xl border text-xs font-semibold">Batal</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold">Simpan Zonasi</button>
              </div>
            </form>
          </div>
        )}

        {/* Modal Tambah Lemari di Zonasi */}
        {cabZoneTarget && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <form onSubmit={handleCreateCabInZone} className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900">
                Tambah Lemari di Zona {cabZoneTarget.code}
              </h3>
              <p className="text-xs text-slate-500">
                Otomatis mewarisi <b>Produk {cabZoneTarget.productCode} ({cabZoneTarget.product?.brandName})</b> & <b>{cabZoneTarget.allowedOwnership}</b> (400 kg/lemari, 80 kg/level).
              </p>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor Lemari (2 digit)</label>
                  <input required value={cabForm.cabinetNumber} onChange={(e) => setCabForm({ ...cabForm, cabinetNumber: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nama Lemari (opsional)</label>
                  <input placeholder="Lemari Tambahan" value={cabForm.name} onChange={(e) => setCabForm({ ...cabForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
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
