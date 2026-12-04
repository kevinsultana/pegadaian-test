'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast, confirmAction } from '@/lib/alerts';
import {
  PageHeader,
  StatCard,
  StatusBadge,
  GoldEntityBadge,
  Modal,
  EmptyState,
} from '@/components/ui';
import { Layers, Snowflake, Plus, MapPin, Trash2, ArrowUpRight, ShieldAlert } from 'lucide-react';

export default function HubCabinetsPage() {
  const { user, isReadOnly, warehouseCode } = useAuth();
  const [zones, setZones] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeProduct, setActiveProduct] = useState('ALL');
  const [activeZoneCode, setActiveZoneCode] = useState('ALL');
  const [cabZoneTarget, setCabZoneTarget] = useState(null);
  const [cabForm, setCabForm] = useState({ cabinetNumber: '04', name: '' });
  const [submitting, setSubmitting] = useState(false);

  const canManage = !isReadOnly && ['SUPER_ADMIN', 'SUPERVISOR_HUB', 'KEPALA_HUB'].includes(user?.role);
  const whCode = warehouseCode || '20';

  const loadData = useCallback(
    async (prod = activeProduct) => {
      setLoading(true);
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
      } finally {
        setLoading(false);
      }
    },
    [activeProduct, whCode]
  );

  useEffect(() => {
    let active = true;
    const q = activeProduct !== 'ALL' ? `&productCode=${activeProduct}` : '';
    Promise.all([
      apiClient.get(`/master/zones?warehouseCode=${whCode}${q}`),
      apiClient.get('/master/products'),
    ])
      .then(([zRes, pRes]) => {
        if (!active) return;
        setZones(zRes.data?.zones || []);
        setProducts(pRes.data?.products || []);
      })
      .catch(() => {
        if (active) showToast.error('Gagal memuat zonasi & lemari Hub');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeProduct, whCode]);

  const handleCreateCabInZone = async (e) => {
    e.preventDefault();
    if (!cabZoneTarget) return;
    setSubmitting(true);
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
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteZone = async (zone) => {
    const ok = await confirmAction({
      title: `Hapus Zona ${zone.warehouseCode}-${zone.code}?`,
      text: 'Zona kosong yang belum memiliki lemari akan dihapus permanen.',
      confirmText: 'Ya, Hapus Zona',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      const res = await apiClient.delete(`/master/zones/${zone.id}`);
      showToast.success(res.message);
      loadData(activeProduct);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menghapus zonasi');
    }
  };

  const visibleZones = useMemo(
    () => zones.filter((z) => activeZoneCode === 'ALL' || z.code === activeZoneCode),
    [zones, activeZoneCode]
  );

  const summary = useMemo(() => {
    const allCabs = visibleZones.flatMap((z) => z.cabinets || []);
    const frozenCount = allCabs.filter((c) => c.isFrozen).length;
    const avgPct = allCabs.length
      ? Math.round(allCabs.reduce((acc, c) => acc + (c.weightUtilizationPct || 0), 0) / allCabs.length)
      : 0;
    return {
      zoneCount: visibleZones.length,
      cabCount: allCabs.length,
      frozenCount,
      avgPct,
    };
  }, [visibleZones]);

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <PageHeader
          title={`Zonasi & Lemari Hub (Gudang ${whCode})`}
          subtitle="Zona H (Brankas), D (Display), G (Gadai), N (Titipan), Q (Karantina) dengan pewarisan Produk & Kepemilikan."
          breadcrumbs={[{ label: 'Hub Operasional' }, { label: 'Zonasi & Lemari Hub' }]}
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <StatCard label="Zonasi Aktif" value={summary.zoneCount} icon={Layers} tone="default" />
          <StatCard label="Total Lemari" value={summary.cabCount} tone="green" />
          <StatCard label="Rata-rata Okupansi" value={`${summary.avgPct}%`} tone="gold" />
          <StatCard
            label="Status Frozen Opname"
            value={summary.frozenCount}
            icon={summary.frozenCount > 0 ? ShieldAlert : Snowflake}
            tone={summary.frozenCount > 0 ? 'warn' : 'default'}
          />
        </div>

        <div className="bg-white border border-[#e2e5e9] rounded-md p-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveProduct('ALL')}
              className={`min-h-[40px] sm:min-h-[36px] px-3.5 rounded-md text-xs font-semibold transition-colors ${
                activeProduct === 'ALL'
                  ? 'bg-[#006838] text-white'
                  : 'bg-slate-50 border border-[#e2e5e9] text-slate-700 hover:bg-slate-100'
              }`}
            >
              Semua Produk
            </button>
            {products.map((p) => (
              <button
                key={p.code}
                type="button"
                onClick={() => setActiveProduct(p.code)}
                className={`min-h-[40px] sm:min-h-[36px] px-3.5 rounded-md text-xs font-semibold transition-colors ${
                  activeProduct === p.code
                    ? 'bg-[#006838] text-white'
                    : 'bg-slate-50 border border-[#e2e5e9] text-slate-700 hover:bg-slate-100'
                }`}
              >
                Produk {p.code} ({p.brandName || p.name})
              </button>
            ))}
          </div>

          <select
            aria-label="Filter kode zona Hub"
            value={activeZoneCode}
            onChange={(e) => setActiveZoneCode(e.target.value)}
            className="min-h-[40px] sm:min-h-[36px] px-3 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]"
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
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
            Memuat zonasi dan kapasitas lemari Hub...
          </div>
        ) : visibleZones.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg">
            <EmptyState
              icon={Layers}
              title="Zonasi belum tersedia"
              description="Belum ada konfigurasi zonasi Hub yang sesuai filter produk atau kode zona."
            />
          </div>
        ) : (
          <div className="space-y-4">
            {visibleZones.map((z) => (
              <div key={z.id} className="bg-white rounded-md border border-[#e2e5e9] overflow-hidden">
                <div className="px-4 py-3 border-b border-[#e2e5e9] bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#006838] shrink-0" />
                    <span className="font-mono font-bold text-sm text-slate-900">
                      Zona {z.warehouseCode}-{z.code}
                    </span>
                    <GoldEntityBadge>
                      Produk {z.productCode}
                      {z.product?.brandName ? ` • ${z.product.brandName}` : ''}
                    </GoldEntityBadge>
                    <StatusBadge status={z.allowedOwnership} />
                    <span className="px-2 py-0.5 rounded border border-slate-200 bg-white text-[11px] font-medium text-slate-600">
                      {z.zoneType}
                    </span>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCabZoneTarget(z);
                          setCabForm({
                            cabinetNumber: String((z.cabinets?.length || 0) + 1).padStart(2, '0'),
                            name: '',
                          });
                        }}
                        className="inline-flex items-center gap-1 h-10 sm:h-8 px-3 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" /> Tambah Lemari
                      </button>
                      {(z.cabinets?.length || 0) === 0 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteZone(z)}
                          title="Hapus zonasi kosong"
                          className="h-10 sm:h-8 w-10 sm:w-8 inline-flex items-center justify-center rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="p-4">
                  {(z.cabinets || []).length === 0 ? (
                    <div className="text-xs text-slate-500 py-3">
                      Belum ada lemari terdaftar pada zona ini.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                      {(z.cabinets || []).map((cab) => {
                        const pct = Math.min(100, Math.max(0, Number(cab.weightUtilizationPct || 0)));
                        const barColor =
                          pct >= 90 ? 'bg-rose-600' : pct >= 70 ? 'bg-amber-500' : 'bg-[#006838]';
                        return (
                          <Link
                            key={cab.id}
                            href={`/outlet/cabinets/${encodeURIComponent(cab.code)}`}
                            className="group p-3.5 rounded-md border border-slate-200 bg-white hover:border-[#006838] transition-colors space-y-2.5 block"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-bold text-slate-900 group-hover:text-[#006838] flex items-center gap-1">
                                {cab.code}
                                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#006838]" />
                              </span>
                              <span className="font-mono font-semibold tabular-nums text-[#006838]">
                                {pct}%
                              </span>
                            </div>
                            <div className="text-slate-700 truncate font-medium">{cab.name || 'Lemari Hub'}</div>
                            <div className="space-y-1">
                              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                                <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
                              </div>
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                Beban: {(cab.currentWeightKg || 0).toFixed(2)} / {cab.maxCabinetWeightKg || 400} kg
                              </div>
                            </div>
                            {cab.isFrozen && (
                              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-sky-200 bg-sky-50 text-[10px] text-sky-800 font-semibold">
                                <Snowflake className="w-3 h-3" /> FROZEN OPNAME
                              </div>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <Modal
          isOpen={Boolean(cabZoneTarget)}
          onClose={() => setCabZoneTarget(null)}
          title={cabZoneTarget ? `Tambah Lemari di Zona ${cabZoneTarget.code}` : ''}
          subtitle={
            cabZoneTarget
              ? `Mewarisi Produk ${cabZoneTarget.productCode} & Kepemilikan ${cabZoneTarget.allowedOwnership}.`
              : ''
          }
          size="sm"
        >
          <form onSubmit={handleCreateCabInZone} className="space-y-3.5 text-xs">
            <div>
              <label htmlFor="hub-cab-number" className="block font-semibold text-slate-700 mb-1">
                Nomor Lemari (2 digit)
              </label>
              <input
                id="hub-cab-number"
                required
                placeholder="Misal: 04"
                value={cabForm.cabinetNumber}
                onChange={(e) => setCabForm({ ...cabForm, cabinetNumber: e.target.value })}
                className="w-full min-h-[40px] sm:min-h-[36px] px-3 rounded-md border border-slate-300 font-mono focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]"
              />
            </div>
            <div>
              <label htmlFor="hub-cab-name" className="block font-semibold text-slate-700 mb-1">
                Nama Lemari (opsional)
              </label>
              <input
                id="hub-cab-name"
                placeholder="Misal: Brankas Utama Hub"
                value={cabForm.name}
                onChange={(e) => setCabForm({ ...cabForm, name: e.target.value })}
                className="w-full min-h-[40px] sm:min-h-[36px] px-3 rounded-md border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCabZoneTarget(null)}
                className="min-h-[40px] sm:min-h-[36px] px-4 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[40px] sm:min-h-[36px] px-4 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold disabled:opacity-60"
              >
                {submitting ? 'Menyimpan...' : 'Buat Lemari'}
              </button>
            </div>
          </form>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
