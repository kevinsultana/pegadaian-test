'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { confirmAction, showToast } from '@/lib/alerts';
import { Layers, Plus, Pencil, Trash2, MapPin } from 'lucide-react';

const ZONE_TYPES = [
  'VAULT_STORAGE',
  'STAGING',
  'QUARANTINE',
  'RECEIVING',
  'TAGGING_QC',
  'HUB_STORAGE',
  'DISPLAY',
  'PAWN_COLLATERAL',
  'CUSTODY',
];

const OWNERSHIPS = ['COMPANY', 'PAWN', 'CUSTODY', 'VENDOR_DEFECT'];

export default function MasterZonesPage() {
  const { isReadOnly } = useAuth();
  const [zones, setZones] = useState([]);
  const [locations, setLocations] = useState([]);
  const [products, setProducts] = useState([]);
  const [filterWh, setFilterWh] = useState('');
  const [loading, setLoading] = useState(true);

  const [showModal, setShowModal] = useState(false);
  const [editingZone, setEditingZone] = useState(null);
  const [form, setForm] = useState({
    locationId: '',
    warehouseCode: '10',
    code: 'V1A',
    name: '',
    zoneType: 'VAULT_STORAGE',
    productCode: 'A',
    allowedOwnership: 'COMPANY',
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [zRes, lRes, pRes] = await Promise.all([
        apiClient.get(`/master/zones${filterWh ? `?warehouseCode=${encodeURIComponent(filterWh)}` : ''}`),
        apiClient.get('/master/locations'),
        apiClient.get('/master/products'),
      ]);
      const locs = lRes.data?.locations || lRes.data || [];
      const prods = pRes.data?.products || [];
      setZones(zRes.data?.zones || []);
      setLocations(locs);
      setProducts(prods);
      if (locs.length > 0 && !form.locationId) {
        setForm((prev) => ({
          ...prev,
          locationId: locs[0].id,
          warehouseCode: locs[0].warehouseCode || '10',
        }));
      }
      if (prods.length > 0 && !form.productCode) {
        setForm((prev) => ({ ...prev, productCode: prods[0].code }));
      }
    } catch {
      showToast.error('Gagal memuat data Master Zonasi');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [filterWh]);

  const openCreate = () => {
    setEditingZone(null);
    const defaultLoc = locations[0];
    const defaultProd = products[0];
    setForm({
      locationId: defaultLoc?.id || '',
      warehouseCode: defaultLoc?.warehouseCode || '10',
      code: `V1${defaultProd?.code || 'A'}`,
      name: '',
      zoneType: 'VAULT_STORAGE',
      productCode: defaultProd?.code || 'A',
      allowedOwnership: 'COMPANY',
    });
    setShowModal(true);
  };

  const openEdit = (z) => {
    setEditingZone(z);
    const matchedLoc = locations.find((l) => l.warehouseCode === z.warehouseCode);
    setForm({
      locationId: matchedLoc?.id || '',
      warehouseCode: z.warehouseCode,
      code: z.code,
      name: z.name,
      zoneType: z.zoneType,
      productCode: z.productCode,
      allowedOwnership: z.allowedOwnership,
    });
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editingZone) {
        const res = await apiClient.put(`/master/zones/${editingZone.id}`, {
          name: form.name,
          zoneType: form.zoneType,
          allowedOwnership: form.allowedOwnership,
        });
        showToast.success(res.message || 'Zonasi diperbarui');
      } else {
        const res = await apiClient.post('/master/zones', form);
        showToast.success(res.message || 'Zonasi berhasil dibuat');
      }
      setShowModal(false);
      loadAll();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menyimpan zonasi');
    }
  };

  const handleDelete = async (z) => {
    const ok = await confirmAction(
      'Hapus Zonasi',
      `Hapus zonasi ${z.warehouseCode}-${z.code} (${z.name})?`,
      'Ya, Hapus'
    );
    if (!ok) return;
    try {
      const res = await apiClient.delete(`/master/zones/${z.id}`);
      showToast.success(res.message || 'Zonasi dihapus');
      loadAll();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menghapus zonasi');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-6 h-6 text-emerald-700" />
              Master Kode Zonasi (MD-001)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Pengelolaan zona 3 karakter per Lokasi Unit (Vault 10 / Hub 20+) dengan segregasi Produk (A/B/C) dan Kepemilikan.
            </p>
          </div>
          {!isReadOnly && (
            <button
              onClick={openCreate}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Tambah Zonasi
            </button>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <MapPin className="w-4 h-4 text-emerald-700" />
              <span>Filter Lokasi Unit:</span>
            </div>
            <select
              value={filterWh}
              onChange={(e) => setFilterWh(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
            >
              <option value="">Semua Lokasi Unit</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.warehouseCode}>
                  {loc.warehouseCode} — {loc.name} ({loc.type})
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Gudang</th>
                  <th className="px-4 py-3">Kode Zona</th>
                  <th className="px-4 py-3">Nama Zona</th>
                  <th className="px-4 py-3">Tipe Zona</th>
                  <th className="px-4 py-3">Produk Terkunci</th>
                  <th className="px-4 py-3">Kepemilikan</th>
                  <th className="px-4 py-3">Jumlah Lemari</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-400">Memuat Master Zonasi...</td>
                  </tr>
                ) : zones.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-400">Belum ada zonasi terdaftar</td>
                  </tr>
                ) : (
                  zones.map((z) => (
                    <tr key={z.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-bold text-slate-800">{z.warehouseCode}</td>
                      <td className="px-4 py-3 font-mono font-bold text-emerald-700">{z.code}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{z.name}</td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                          {z.zoneType}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                          Produk {z.productCode} ({z.product?.brandName || z.product?.name || '-'})
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">{z.allowedOwnership}</td>
                      <td className="px-4 py-3 font-bold text-slate-700">{z.cabinets?.length || 0} Lemari</td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        {!isReadOnly && (
                          <>
                            <button
                              onClick={() => openEdit(z)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1 text-[11px] font-semibold"
                            >
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                            <button
                              onClick={() => handleDelete(z)}
                              className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1 text-[11px] font-semibold"
                            >
                              <Trash2 className="w-3 h-3" /> Hapus
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {showModal && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <form onSubmit={handleSubmit} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 text-xs">
              <h2 className="text-base font-bold text-slate-900">
                {editingZone ? `Edit Zonasi ${editingZone.warehouseCode}-${editingZone.code}` : 'Tambah Zonasi Baru'}
              </h2>
              <div className="space-y-3">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Lokasi Unit</label>
                  <select
                    disabled={Boolean(editingZone)}
                    value={form.locationId}
                    onChange={(e) => {
                      const loc = locations.find((l) => l.id === e.target.value);
                      setForm({
                        ...form,
                        locationId: e.target.value,
                        warehouseCode: loc?.warehouseCode || '10',
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 disabled:bg-slate-100"
                  >
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.warehouseCode} — {loc.name}
                      </option>
                    ))}
                  </select>
                </div>

                {!editingZone && (
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="font-bold text-slate-700 text-[11px]">Builder Kode Zona 3 Karakter (Area + Blok + Produk)</div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Digit 1: Area</label>
                        <select
                          value={form.code.charAt(0) || 'V'}
                          onChange={(e) => {
                            const d1 = e.target.value;
                            const d2 = form.code.charAt(1) || '1';
                            const d3 = form.productCode || 'A';
                            setForm({ ...form, code: `${d1}${d2}${d3}` });
                          }}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-mono"
                        >
                          {[
                            { c: 'V', l: 'V - Vault Storage' },
                            { c: 'R', l: 'R - Receiving' },
                            { c: 'T', l: 'T - Tagging/QC' },
                            { c: 'S', l: 'S - Staging' },
                            { c: 'Q', l: 'Q - Quarantine' },
                            { c: 'H', l: 'H - Hub Storage' },
                            { c: 'D', l: 'D - Display' },
                            { c: 'G', l: 'G - Gadai (Pawn)' },
                            { c: 'N', l: 'N - Titipan' },
                          ].map((opt) => (
                            <option key={opt.c} value={opt.c}>{opt.l}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Digit 2: Blok (1..9)</label>
                        <select
                          value={form.code.charAt(1) || '1'}
                          onChange={(e) => {
                            const d1 = form.code.charAt(0) || 'V';
                            const d2 = e.target.value;
                            const d3 = form.productCode || 'A';
                            setForm({ ...form, code: `${d1}${d2}${d3}` });
                          }}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-mono"
                        >
                          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
                            <option key={n} value={n}>Blok {n}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Digit 3: Produk</label>
                        <div className="px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-100 font-mono font-bold text-emerald-700">
                          {form.productCode}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Kode Zona (3 Kar)</label>
                    <input
                      required
                      disabled={Boolean(editingZone)}
                      maxLength={3}
                      placeholder="V1A"
                      value={form.code}
                      onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono uppercase disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Produk Terkunci</label>
                    <select
                      disabled={Boolean(editingZone)}
                      value={form.productCode}
                      onChange={(e) => {
                        const prod = e.target.value;
                        const prefix = form.code.length >= 2 ? form.code.slice(0, 2) : 'V1';
                        setForm({ ...form, productCode: prod, code: `${prefix}${prod}` });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 disabled:bg-slate-100"
                    >
                      {products.map((p) => (
                        <option key={p.code} value={p.code}>
                          Produk {p.code} — {p.brandName || p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nama Zona</label>
                  <input
                    required
                    placeholder="Contoh: Vault Penyimpanan Produk A"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Tipe Zona</label>
                    <select
                      value={form.zoneType}
                      onChange={(e) => setForm({ ...form, zoneType: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    >
                      {ZONE_TYPES.map((zt) => <option key={zt} value={zt}>{zt}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Kepemilikan Diizinkan</label>
                    <select
                      value={form.allowedOwnership}
                      onChange={(e) => setForm({ ...form, allowedOwnership: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    >
                      {OWNERSHIPS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold">
                  Batal
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-semibold">
                  Simpan Zonasi
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
