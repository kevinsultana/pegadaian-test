'use client';

import React, { useEffect, useState, useCallback } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { PageHeader, DataTable, GoldEntityBadge, Modal, EmptyState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast, confirmAction } from '@/lib/alerts';
import { PackageCheck, Plus, Award, Scale, Edit3, Trash2 } from 'lucide-react';

export default function MasterProductsPage() {
  const { user, isReadOnly } = useAuth();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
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

  const reloadProducts = useCallback(async () => {
    try {
      const res = await apiClient.get('/master/products');
      const list = res.data?.products || [];
      setProducts(list);
      if (list.length > 0) {
        setActiveTab((prev) => (list.some((p) => p.code === prev) ? prev : list[0].code));
      }
    } catch {
      showToast.error('Gagal memuat Master Produk & SKU');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiClient
      .get('/master/products')
      .then((res) => {
        if (!active) return;
        const list = res.data?.products || [];
        setProducts(list);
        if (list.length > 0) {
          setActiveTab((prev) => (list.some((p) => p.code === prev) ? prev : list[0].code));
        }
      })
      .catch(() => {
        if (active) showToast.error('Gagal memuat Master Produk & SKU');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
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
      reloadProducts();
    } catch (err) {
      showToast.error(err.response?.data?.message || err.message || 'Gagal menyimpan Produk');
    }
  };

  const handleDeleteProduct = async (code) => {
    const ok = await confirmAction(
      'Hapus Produk?',
      `Produk ${code} akan dihapus dari master data.`,
      'Hapus Produk'
    );
    if (!ok) return;
    try {
      const res = await apiClient.delete(`/master/products/${code}`);
      showToast.success(res.message);
      reloadProducts();
    } catch (err) {
      showToast.error(err.response?.data?.message || err.message || 'Gagal menghapus Produk');
    }
  };

  const handleCreateSku = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/master/skus', skuForm);
      showToast.success(res.message);
      setShowSkuModal(false);
      setSkuForm((prev) => ({ ...prev, code: '', name: '' }));
      reloadProducts();
    } catch (err) {
      showToast.error(err.response?.data?.message || err.message || 'Gagal menambah SKU');
    }
  };

  const handleDeleteSku = async (code) => {
    const ok = await confirmAction('Hapus SKU?', `SKU ${code} akan dihapus.`, 'Hapus SKU');
    if (!ok) return;
    try {
      const res = await apiClient.delete(`/master/skus/${code}`);
      showToast.success(res.message);
      reloadProducts();
    } catch (err) {
      showToast.error(err.response?.data?.message || err.message || 'Gagal menghapus SKU');
    }
  };

  const activeProduct = products.find((p) => p.code === activeTab) || products[0];

  const skuColumns = [
    {
      key: 'code',
      label: 'Kode SKU',
      className: 'font-mono font-semibold text-[#006838] whitespace-nowrap',
    },
    {
      key: 'name',
      label: 'Nama SKU',
      className: 'font-medium text-slate-900',
    },
    {
      key: 'nominalWeight',
      label: 'Berat Nominal',
      className: 'whitespace-nowrap tabular-nums',
      render: (sku) => (
        <GoldEntityBadge>
          <Scale className="w-3 h-3 mr-1" />
          {sku.nominalWeight} g
        </GoldEntityBadge>
      ),
    },
    {
      key: 'weightTolerance',
      label: 'Toleransi QC',
      className: 'text-slate-600 tabular-nums whitespace-nowrap',
      render: (sku) => `± ${sku.weightTolerance} g`,
    },
    {
      key: 'purity',
      label: 'Kadar',
      className: 'tabular-nums whitespace-nowrap',
      render: (sku) => `${sku.purity} (24K)`,
    },
    {
      key: 'abcClass',
      label: 'Kelas ABC',
      className: 'whitespace-nowrap',
      render: (sku) => (
        <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px] font-semibold text-slate-700">
          Kelas {sku.abcClass}
        </span>
      ),
    },
    ...(canMutate
      ? [
          {
            key: 'actions',
            label: 'Aksi',
            align: 'right',
            className: 'whitespace-nowrap',
            render: (sku) => (
              <button
                type="button"
                onClick={() => handleDeleteSku(sku.code)}
                className="h-8 px-2.5 rounded border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-medium transition-colors"
              >
                Hapus
              </button>
            ),
          },
        ]
      : []),
  ];

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <PageHeader
          title="Master Produk &amp; SKU Emas (MD-004)"
          subtitle="Kelola merek logam mulia (A/B/C), produsen, kadar 999.9 (24K), dan toleransi timbang QC."
          actions={
            canMutate && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingProd(null);
                    setProdForm({ code: '', name: '', brandName: '', vendorName: '' });
                    setShowProdModal(true);
                  }}
                  className="h-10 sm:h-9 px-3.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Produk</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSkuForm((p) => ({ ...p, productCode: activeTab }));
                    setShowSkuModal(true);
                  }}
                  className="h-10 sm:h-9 px-3.5 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah SKU ({activeTab})</span>
                </button>
              </>
            )
          }
        />

        {/* Product Selector Cards */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-28 bg-white border border-[#e2e5e9] rounded-md animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {products.map((prod) => {
              const selected = activeTab === prod.code;
              return (
                <div
                  key={prod.code}
                  onClick={() => setActiveTab(prod.code)}
                  className={`cursor-pointer p-4 rounded-md border transition-colors ${
                    selected
                      ? 'border-[#006838] bg-[#edf7f1]/45'
                      : 'border-[#e2e5e9] bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-[#006838] text-white text-[11px] font-mono font-semibold">
                        Produk {prod.code}
                      </span>
                      {prod.brandName && <GoldEntityBadge>{prod.brandName}</GoldEntityBadge>}
                    </div>
                    {canMutate && (
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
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
                          className="p-1.5 rounded hover:bg-slate-200/70 text-slate-600"
                          title="Edit Produk & Merek"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(prod.code)}
                          className="p-1.5 rounded hover:bg-rose-100 text-rose-600"
                          title="Hapus Produk"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-slate-900 mt-2.5">{prod.name}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{prod.vendorName}</div>
                  <div className="text-[11px] text-slate-500 mt-2 tabular-nums">
                    <strong className="text-slate-800">{prod.skus?.length || 0}</strong> SKU &bull;{' '}
                    <strong className="text-slate-800">{prod._count?.cabinets || 0}</strong> Lemari &bull;{' '}
                    <strong className="text-slate-800">{prod._count?.items || 0}</strong> keping
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Active Product SKU Table */}
        {activeProduct && (
          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
              <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <Award className="w-4 h-4 text-[#9a6b16]" />
                <span>
                  Daftar SKU &mdash; {activeProduct.name} ({activeProduct.brandName || activeProduct.vendorName})
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                SERIAL + QR (Vault) + RFID (Hub)
              </span>
            </div>

            <DataTable
              columns={skuColumns}
              rows={activeProduct.skus || []}
              rowKey="code"
              emptyState={
                <EmptyState
                  title="Belum ada SKU"
                  description={`Tambahkan varian berat SKU untuk Produk ${activeProduct.code}.`}
                  icon={PackageCheck}
                />
              }
            />
          </div>
        )}

        {/* Modal Create / Edit Product */}
        <Modal
          isOpen={showProdModal}
          onClose={() => setShowProdModal(false)}
          title={editingProd ? `Edit Produk ${editingProd.code}` : 'Tambah Master Produk & Merek'}
          size="sm"
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowProdModal(false)}
                className="h-10 sm:h-9 px-4 rounded-md border border-slate-300 bg-white text-slate-700 text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="submit"
                form="product-form"
                className="h-10 sm:h-9 px-4 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold"
              >
                Simpan Produk
              </button>
            </>
          }
        >
          <form id="product-form" onSubmit={handleSaveProduct} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kode Produk (1 huruf: A/B/C)</label>
              <input
                required
                disabled={Boolean(editingProd)}
                placeholder="A"
                value={prodForm.code}
                onChange={(e) => setProdForm({ ...prodForm, code: e.target.value.toUpperCase() })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 font-mono disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Merek Emas (Brand)</label>
              <input
                required
                placeholder="ANTAM / UBS / GALERI 24"
                value={prodForm.brandName}
                onChange={(e) => setProdForm({ ...prodForm, brandName: e.target.value.toUpperCase() })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nama Produk</label>
              <input
                required
                placeholder="Produk A - Logam Mulia ANTAM"
                value={prodForm.name}
                onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nama Produsen / Vendor</label>
              <input
                required
                placeholder="PT ANTAM Tbk"
                value={prodForm.vendorName}
                onChange={(e) => setProdForm({ ...prodForm, vendorName: e.target.value })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300"
              />
            </div>
          </form>
        </Modal>

        {/* Modal Create SKU */}
        <Modal
          isOpen={showSkuModal}
          onClose={() => setShowSkuModal(false)}
          title="Tambah SKU Baru (MD-004 / MD-005)"
          size="sm"
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowSkuModal(false)}
                className="h-10 sm:h-9 px-4 rounded-md border border-slate-300 bg-white text-slate-700 text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="submit"
                form="sku-form"
                className="h-10 sm:h-9 px-4 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold"
              >
                Simpan SKU
              </button>
            </>
          }
        >
          <form id="sku-form" onSubmit={handleCreateSku} className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Produk</label>
              <select
                value={skuForm.productCode}
                onChange={(e) => setSkuForm({ ...skuForm, productCode: e.target.value })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 bg-white"
              >
                {products.map((p) => (
                  <option key={p.code} value={p.code}>
                    Produk {p.code} ({p.brandName || p.name})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kode SKU</label>
              <input
                required
                placeholder="PA-250G"
                value={skuForm.code}
                onChange={(e) => setSkuForm({ ...skuForm, code: e.target.value.toUpperCase() })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 font-mono"
              />
            </div>
            <div className="col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Nama SKU</label>
              <input
                required
                placeholder="Emas Produk A 250 g"
                value={skuForm.name}
                onChange={(e) => setSkuForm({ ...skuForm, name: e.target.value })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Berat Nominal (g)</label>
              <input
                required
                type="number"
                step="0.01"
                min="0.1"
                value={skuForm.nominalWeight}
                onChange={(e) => setSkuForm({ ...skuForm, nominalWeight: e.target.value })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Toleransi Berat (g)</label>
              <input
                required
                type="number"
                step="0.01"
                value={skuForm.weightTolerance}
                onChange={(e) => setSkuForm({ ...skuForm, weightTolerance: e.target.value })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 tabular-nums"
              />
            </div>
          </form>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
