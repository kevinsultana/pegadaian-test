'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import DashboardLayout from '@/components/DashboardLayout';
import { PageHeader, GoldEntityBadge, StatusBadge, Modal, EmptyState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast, confirmAction } from '@/lib/alerts';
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

  const canManage =
    !isReadOnly && ['SUPER_ADMIN', 'SUPERVISOR_VAULT', 'KEPALA_VAULT'].includes(user?.role);

  const reloadData = useCallback(async (prod) => {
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
  }, []);

  useEffect(() => {
    let active = true;
    const q = activeProduct !== 'ALL' ? `&productCode=${activeProduct}` : '';
    Promise.all([
      apiClient.get(`/master/zones?warehouseCode=10${q}`),
      apiClient.get('/master/products'),
    ])
      .then(([zRes, pRes]) => {
        if (!active) return;
        setZones(zRes.data?.zones || []);
        setProducts(pRes.data?.products || []);
      })
      .catch(() => {
        if (active) showToast.error('Gagal memuat data zonasi & lemari Vault');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeProduct]);

  const handleCreateZone = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/master/zones', zoneForm);
      showToast.success(res.message);
      setShowZoneModal(false);
      reloadData(activeProduct);
    } catch (err) {
      showToast.error(err.response?.data?.message || err.message || 'Gagal membuat zonasi');
    }
  };

  const handleDeleteZone = async (z) => {
    const ok = await confirmAction('Hapus Zonasi?', `Zonasi ${z.code} akan dihapus.`, 'Hapus');
    if (!ok) return;
    try {
      const res = await apiClient.delete(`/master/zones/${z.id}`);
      showToast.success(res.message);
      reloadData(activeProduct);
    } catch (err) {
      showToast.error(err.response?.data?.message || err.message || 'Gagal menghapus zonasi');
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
      reloadData(activeProduct);
    } catch (err) {
      showToast.error(
        err.response?.data?.message || err.message || 'Gagal menambah lemari di zonasi'
      );
    }
  };

  const visibleZones = zones.filter((z) => activeZoneCode === 'ALL' || z.code === activeZoneCode);

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <PageHeader
          title="Zonasi &amp; Lemari Vault per Produk (Gudang 10)"
          subtitle="Kelola zonasi (V1A/V1B/V1C/S1x/Q1x) beserta lemari di dalamnya dengan pewarisan produk & kepemilikan."
          actions={
            canManage && (
              <button
                type="button"
                onClick={() => setShowZoneModal(true)}
                className="h-10 sm:h-9 px-3.5 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Zonasi</span>
              </button>
            )
          }
        />

        {/* Filter Tabs */}
        <div className="bg-white border border-[#e2e5e9] rounded-md p-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setActiveProduct('ALL');
              }}
              className={`h-9 sm:h-8 px-3 rounded-md text-xs font-medium transition-colors ${
                activeProduct === 'ALL'
                  ? 'bg-[#006838] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Semua Produk
            </button>
            {products.map((p) => (
              <button
                key={p.code}
                type="button"
                onClick={() => {
                  setLoading(true);
                  setActiveProduct(p.code);
                }}
                className={`h-9 sm:h-8 px-3 rounded-md text-xs font-medium transition-colors ${
                  activeProduct === p.code
                    ? 'bg-[#006838] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Produk {p.code} ({p.brandName || p.name})
              </button>
            ))}
          </div>

          <select
            value={activeZoneCode}
            onChange={(e) => setActiveZoneCode(e.target.value)}
            className="h-9 sm:h-8 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-800"
          >
            <option value="ALL">Semua Kode Zona ({zones.length})</option>
            {zones.map((z) => (
              <option key={z.id} value={z.code}>
                {z.code} — {z.name}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-40 bg-white border border-[#e2e5e9] rounded-md animate-pulse" />
            ))}
          </div>
        ) : visibleZones.length === 0 ? (
          <div className="bg-white border border-[#e2e5e9] rounded-md">
            <EmptyState
              title="Belum ada zonasi &amp; lemari"
              description="Tambahkan zonasi baru atau ubah filter produk di atas."
              icon={Layers}
            />
          </div>
        ) : (
          <div className="space-y-4">
            {visibleZones.map((z) => (
              <div
                key={z.id}
                className="bg-white rounded-md border border-[#e2e5e9] p-4 space-y-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2 flex-wrap">
                    <MapPin className="w-4 h-4 text-[#006838] shrink-0" />
                    <span className="font-mono font-semibold text-sm text-slate-900">
                      Zona {z.warehouseCode}-{z.code}
                    </span>
                    <GoldEntityBadge>
                      Produk {z.productCode} ({z.product?.brandName || '-'})
                    </GoldEntityBadge>
                    <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-mono text-[10px]">
                      {z.zoneType}
                    </span>
                    <StatusBadge status={z.allowedOwnership} />
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCabZoneTarget(z);
                          setCabForm({
                            cabinetNumber: String((z.cabinets?.length || 0) + 1).padStart(2, '0'),
                            name: '',
                          });
                        }}
                        className="h-9 sm:h-8 px-3 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-medium inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tambah Lemari</span>
                      </button>
                      {z.cabinets?.length === 0 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteZone(z)}
                          className="h-9 sm:h-8 w-9 sm:w-8 rounded-md border border-rose-200 hover:bg-rose-50 text-rose-600 flex items-center justify-center"
                          title="Hapus Zonasi"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {z.cabinets?.length === 0 ? (
                  <div className="text-xs text-slate-400 py-2">Belum ada lemari di zonasi ini.</div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {z.cabinets.map((cab) => {
                      const pct = Math.min(100, cab.weightUtilizationPct || 0);
                      const highLoad = (cab.weightUtilizationPct || 0) >= 80;

                      return (
                        <Link
                          key={cab.id}
                          href={`/ho/cabinets/${cab.code}`}
                          className="p-3.5 rounded-md border border-[#e2e5e9] hover:border-[#006838] bg-slate-50/40 hover:bg-white transition-colors space-y-2 block"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-xs text-slate-900">
                              {cab.code}
                            </span>
                            <span
                              className={`text-[11px] font-mono font-semibold tabular-nums ${
                                highLoad ? 'text-rose-700' : 'text-[#006838]'
                              }`}
                            >
                              {cab.weightUtilizationPct || 0}%
                            </span>
                          </div>
                          <div className="text-xs font-medium text-slate-700 truncate">
                            {cab.name}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            Beban:{' '}
                            <strong className="text-slate-800">
                              {(cab.currentWeightKg || 0).toFixed(2)}
                            </strong>{' '}
                            / {cab.maxCabinetWeightKg || 400} kg
                          </div>
                          <div className="w-full h-1.5 rounded-xs bg-slate-200 overflow-hidden">
                            <div
                              className={`h-full ${highLoad ? 'bg-rose-500' : 'bg-[#006838]'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="flex justify-between text-[10px] text-slate-500 tabular-nums">
                            <span>
                              {cab.totalOccupied}/{cab.totalCapacity} slot
                            </span>
                            {cab.isFrozen && (
                              <span className="text-sky-700 font-semibold inline-flex items-center gap-0.5">
                                <Snowflake className="w-3 h-3" /> FROZEN
                              </span>
                            )}
                            {highLoad && !cab.isFrozen && (
                              <span className="text-rose-600 font-semibold inline-flex items-center gap-0.5">
                                <AlertTriangle className="w-3 h-3" /> &ge;80%
                              </span>
                            )}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Modal Tambah Zonasi */}
        <Modal
          isOpen={showZoneModal}
          onClose={() => setShowZoneModal(false)}
          title="Tambah Zonasi Vault (Gudang 10)"
          size="sm"
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowZoneModal(false)}
                className="h-10 sm:h-9 px-4 rounded-md border border-slate-300 bg-white text-slate-700 text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="submit"
                form="vault-zone-form"
                className="h-10 sm:h-9 px-4 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold"
              >
                Simpan Zonasi
              </button>
            </>
          }
        >
          <form id="vault-zone-form" onSubmit={handleCreateZone} className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Produk / Merek</label>
              <select
                value={zoneForm.productCode}
                onChange={(e) => {
                  const p = e.target.value;
                  setZoneForm({
                    ...zoneForm,
                    productCode: p,
                    code: `${zoneForm.code.slice(0, 2)}${p}`,
                  });
                }}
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
              <label className="block font-medium text-slate-700 mb-1">Kode Zona (3 char)</label>
              <input
                required
                placeholder="V2A"
                value={zoneForm.code}
                onChange={(e) => setZoneForm({ ...zoneForm, code: e.target.value.toUpperCase() })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tipe Zona</label>
              <select
                value={zoneForm.zoneType}
                onChange={(e) => setZoneForm({ ...zoneForm, zoneType: e.target.value })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 bg-white"
              >
                <option value="VAULT_STORAGE">VAULT_STORAGE</option>
                <option value="STAGING">STAGING</option>
                <option value="QUARANTINE">QUARANTINE</option>
                <option value="RECEIVING">RECEIVING</option>
                <option value="TAGGING_QC">TAGGING_QC</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kepemilikan</label>
              <select
                value={zoneForm.allowedOwnership}
                onChange={(e) => setZoneForm({ ...zoneForm, allowedOwnership: e.target.value })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 bg-white"
              >
                <option value="COMPANY">COMPANY</option>
                <option value="VENDOR_DEFECT">VENDOR_DEFECT</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Nama Zonasi</label>
              <input
                required
                placeholder="Vault Blok 2 Produk A (ANTAM)"
                value={zoneForm.name}
                onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300"
              />
            </div>
          </form>
        </Modal>

        {/* Modal Tambah Lemari di Zonasi */}
        <Modal
          isOpen={Boolean(cabZoneTarget)}
          onClose={() => setCabZoneTarget(null)}
          title={cabZoneTarget ? `Tambah Lemari di Zona ${cabZoneTarget.code}` : ''}
          subtitle={
            cabZoneTarget
              ? `Mewarisi Produk ${cabZoneTarget.productCode} (${cabZoneTarget.product?.brandName || '-'}) & ${cabZoneTarget.allowedOwnership}`
              : ''
          }
          size="sm"
          footer={
            <>
              <button
                type="button"
                onClick={() => setCabZoneTarget(null)}
                className="h-10 sm:h-9 px-4 rounded-md border border-slate-300 bg-white text-slate-700 text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="submit"
                form="zone-cab-form"
                className="h-10 sm:h-9 px-4 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold"
              >
                Buat Lemari
              </button>
            </>
          }
        >
          <form id="zone-cab-form" onSubmit={handleCreateCabInZone} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nomor Lemari (2 digit)</label>
              <input
                required
                value={cabForm.cabinetNumber}
                onChange={(e) => setCabForm({ ...cabForm, cabinetNumber: e.target.value })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nama Lemari (opsional)</label>
              <input
                placeholder="Lemari Tambahan"
                value={cabForm.name}
                onChange={(e) => setCabForm({ ...cabForm, name: e.target.value })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300"
              />
            </div>
          </form>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
