'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { PackageCheck, Plus, Award, Scale } from 'lucide-react';

export default function MasterProductsPage() {
  const { user, isReadOnly } = useAuth();
  const [products, setProducts] = useState([]);
  const [activeTab, setActiveTab] = useState('A');
  const [showSkuModal, setShowSkuModal] = useState(false);

  const [skuForm, setSkuForm] = useState({
    code: '',
    name: '',
    productCode: 'A',
    nominalWeight: 10,
    weightTolerance: 0.01,
    purity: '999.9',
    abcClass: 'B',
  });

  const canMutate = !isReadOnly && ['SUPER_ADMIN', 'TREASURY_PENGADAAN'].includes(user?.role);

  const loadProducts = async () => {
    try {
      const res = await apiClient.get('/master/products');
      setProducts(res.data?.products || []);
    } catch {
      showToast.error('Gagal memuat Master Produk & SKU');
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  const handleCreateSku = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/master/skus', skuForm);
      showToast.success(res.message);
      setShowSkuModal(false);
      setSkuForm({ ...skuForm, code: '', name: '' });
      loadProducts();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menambah SKU');
    }
  };

  const activeProduct = products.find((p) => p.code === activeTab) || products[0];

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <PackageCheck className="w-6 h-6 text-emerald-700" />
              Master Produk (A / B / C) & SKU (MD-004)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Pengikatan ketat 1 SKU = 1 Produk/Produsen, standar kadar 999.9 (24K), dan toleransi berat QC
            </p>
          </div>
          {canMutate && (
            <button
              onClick={() => {
                setSkuForm((p) => ({ ...p, productCode: activeTab }));
                setShowSkuModal(true);
              }}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Tambah SKU Produk {activeTab}
            </button>
          )}
        </div>

        {/* Kartu Ringkas Produk A, B, C */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {products.map((prod) => (
            <button
              key={prod.code}
              onClick={() => setActiveTab(prod.code)}
              className={`text-left p-5 rounded-2xl border-2 transition ${
                activeTab === prod.code
                  ? 'border-emerald-600 bg-emerald-50/50 shadow-sm'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-xs font-bold">
                  Produk {prod.code}
                </span>
                <span className="text-xs font-semibold text-slate-500">{prod.skus?.length || 0} SKU</span>
              </div>
              <div className="text-sm font-bold text-slate-900 mt-3">{prod.vendorName}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                Kadar Standar: <b>999.9 (24K)</b> • Lemari: <b>{prod._count?.cabinets || 0}</b> • Stok: <b>{prod._count?.items || 0} pcs</b>
              </div>
            </button>
          ))}
        </div>

        {/* Tabel SKU Produk Terpilih */}
        {activeProduct && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Award className="w-4 h-4 text-emerald-700" />
                Daftar SKU — {activeProduct.name} ({activeProduct.vendorName})
              </div>
              <span className="text-xs text-slate-500">Kode Tracking: SERIAL + QR (Vault) + RFID (Hub)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Kode SKU</th>
                    <th className="px-4 py-3">Nama SKU</th>
                    <th className="px-4 py-3">Berat Nominal</th>
                    <th className="px-4 py-3">Toleransi Berat QC</th>
                    <th className="px-4 py-3">Kadar</th>
                    <th className="px-4 py-3">Kelas ABC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(activeProduct.skus || []).map((sku) => (
                    <tr key={sku.code} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 font-mono font-bold text-emerald-800">{sku.code}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{sku.name}</td>
                      <td className="px-4 py-3 font-semibold flex items-center gap-1">
                        <Scale className="w-3.5 h-3.5 text-slate-400" /> {sku.nominalWeight} g
                      </td>
                      <td className="px-4 py-3 text-slate-600">&plusmn; {sku.weightTolerance} g</td>
                      <td className="px-4 py-3">{sku.purity} (24K)</td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">Kelas {sku.abcClass}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {showSkuModal && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <form onSubmit={handleCreateSku} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900">Tambah SKU Baru (MD-004 / MD-005)</h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Produk</label>
                  <select value={skuForm.productCode} onChange={(e) => setSkuForm({ ...skuForm, productCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                    <option value="A">Produk A</option>
                    <option value="B">Produk B</option>
                    <option value="C">Produk C</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kode SKU</label>
                  <input required placeholder="PA-250G" value={skuForm.code} onChange={(e) => setSkuForm({ ...skuForm, code: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <div className="col-span-2">
                  <label className="block font-medium text-slate-600 mb-1">Nama SKU</label>
                  <input required placeholder="Emas Produk A 250 g" value={skuForm.name} onChange={(e) => setSkuForm({ ...skuForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Berat Nominal (g)</label>
                  <input required type="number" step="0.01" min="0.1" value={skuForm.nominalWeight} onChange={(e) => setSkuForm({ ...skuForm, nominalWeight: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Toleransi Berat (g)</label>
                  <input required type="number" step="0.01" value={skuForm.weightTolerance} onChange={(e) => setSkuForm({ ...skuForm, weightTolerance: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowSkuModal(false)} className="px-4 py-2 rounded-xl border text-xs font-semibold">Batal</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold">Simpan SKU</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
