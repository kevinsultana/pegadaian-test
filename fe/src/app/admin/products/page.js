'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { PackageCheck, Plus, Award, Scale, Edit3, Trash2 } from 'lucide-react';

export default function MasterProductsPage() {
  const { user, isReadOnly } = useAuth();
  const [products, setProducts] = useState([]);
  const [activeTab, setActiveTab] = useState('A');
  const [showSkuModal, setShowSkuModal] = useState(false);
  const [showProdModal, setShowProdModal] = useState(false);
  const [editingProd, setEditingProd] = useState(null);

  const [prodForm, setProdForm] = useState({ code: '', name: '', brandName: '', vendorName: '' });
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
      const list = res.data?.products || [];
      setProducts(list);
      if (list.length > 0 && !list.some((p) => p.code === activeTab)) {
        setActiveTab(list[0].code);
      }
    } catch {
      showToast.error('Gagal memuat Master Produk & SKU');
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    try {
      if (editingProd) {
        const res = await apiClient.put(`/master/products/${editingProd.code}`, prodForm);
        showToast.success(res.message);
      } else {
        const res = await apiClient.post('/master/products', prodForm);
        showToast.success(res.message);
      }
      setShowProdModal(false);
      setEditingProd(null);
      loadProducts();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menyimpan Produk');
    }
  };

  const handleDeleteProduct = async (code) => {
    try {
      const res = await apiClient.delete(`/master/products/${code}`);
      showToast.success(res.message);
      loadProducts();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menghapus Produk');
    }
  };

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

  const handleDeleteSku = async (code) => {
    try {
      const res = await apiClient.delete(`/master/skus/${code}`);
      showToast.success(res.message);
      loadProducts();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menghapus SKU');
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
              Master Produk / Merek (A, B, C) & SKU (MD-004)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Kelola Merek Emas (ANTAM, UBS, GALERI 24), Produsen, Kadar 999.9 (24K), dan daftar SKU
            </p>
          </div>
          {canMutate && (
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setEditingProd(null);
                  setProdForm({ code: '', name: '', brandName: '', vendorName: '' });
                  setShowProdModal(true);
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Tambah Produk / Merek
              </button>
              <button
                onClick={() => {
                  setSkuForm((p) => ({ ...p, productCode: activeTab }));
                  setShowSkuModal(true);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Tambah SKU Produk {activeTab}
              </button>
            </div>
          )}
        </div>

        {/* Kartu Ringkas Produk A, B, C */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {products.map((prod) => (
            <div
              key={prod.code}
              onClick={() => setActiveTab(prod.code)}
              className={`cursor-pointer p-5 rounded-2xl border-2 transition ${
                activeTab === prod.code
                  ? 'border-emerald-600 bg-emerald-50/50 shadow-sm'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-xs font-bold">
                    Produk {prod.code}
                  </span>
                  {prod.brandName && (
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                      {prod.brandName}
                    </span>
                  )}
                </div>
                {canMutate && (
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => {
                        setEditingProd(prod);
                        setProdForm({
                          code: prod.code,
                          name: prod.name,
                          brandName: prod.brandName || '',
                          vendorName: prod.vendorName,
                        });
                        setShowProdModal(true);
                      }}
                      className="p-1 rounded hover:bg-slate-200 text-slate-600"
                      title="Edit Produk & Merek"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteProduct(prod.code)}
                      className="p-1 rounded hover:bg-rose-100 text-rose-600"
                      title="Hapus Produk"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <div className="text-sm font-bold text-slate-900 mt-3">{prod.name}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{prod.vendorName}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                <b>{prod.skus?.length || 0} SKU</b> • Lemari: <b>{prod._count?.cabinets || 0}</b> • Stok: <b>{prod._count?.items || 0} pcs</b>
              </div>
            </div>
          ))}
        </div>

        {/* Tabel SKU Produk Terpilih */}
        {activeProduct && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Award className="w-4 h-4 text-emerald-700" />
                Daftar SKU — {activeProduct.name} ({activeProduct.brandName || activeProduct.vendorName})
              </div>
              <span className="text-xs text-slate-500">Tracking: SERIAL + QR (Vault) + RFID (Hub)</span>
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
                    {canMutate && <th className="px-4 py-3 text-right">Aksi</th>}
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
                      {canMutate && (
                        <td className="px-4 py-3 text-right">
                          <button onClick={() => handleDeleteSku(sku.code)} className="text-rose-600 hover:underline text-[11px]">Hapus</button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Modal Tambah / Edit Produk & Merek */}
        {showProdModal && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <form onSubmit={handleSaveProduct} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900">
                {editingProd ? `Edit Produk ${editingProd.code}` : 'Tambah Master Produk & Merek'}
              </h3>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kode Produk (1 huruf: A/B/C)</label>
                  <input required disabled={Boolean(editingProd)} placeholder="A" value={prodForm.code} onChange={(e) => setProdForm({ ...prodForm, code: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-xl border font-mono disabled:bg-slate-100" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Merek Emas (Brand)</label>
                  <input required placeholder="ANTAM / UBS / GALERI 24" value={prodForm.brandName} onChange={(e) => setProdForm({ ...prodForm, brandName: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-xl border" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nama Produk</label>
                  <input required placeholder="Produk A - Logam Mulia ANTAM" value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nama Produsen / Vendor</label>
                  <input required placeholder="PT ANTAM Tbk" value={prodForm.vendorName} onChange={(e) => setProdForm({ ...prodForm, vendorName: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowProdModal(false)} className="px-4 py-2 rounded-xl border text-xs font-semibold">Batal</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold">Simpan Produk</button>
              </div>
            </form>
          </div>
        )}

        {/* Modal Tambah SKU */}
        {showSkuModal && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <form onSubmit={handleCreateSku} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900">Tambah SKU Baru (MD-004 / MD-005)</h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Produk</label>
                  <select value={skuForm.productCode} onChange={(e) => setSkuForm({ ...skuForm, productCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                    {products.map((p) => (
                      <option key={p.code} value={p.code}>Produk {p.code} ({p.brandName || p.name})</option>
                    ))}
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
