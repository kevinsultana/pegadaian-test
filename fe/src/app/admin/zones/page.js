'use client';

import React, { useEffect, useState, useCallback } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { PageHeader, FilterBar, DataTable, GoldEntityBadge, StatusBadge, Modal, EmptyState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { confirmAction, showToast } from '@/lib/alerts';
import { Layers, Plus, Pencil, Trash2 } from 'lucide-react';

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
  const [search, setSearch] = useState('');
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

  const reloadZones = useCallback(async () => {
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
    } catch {
      showToast.error('Gagal memuat data Master Zonasi');
    } finally {
      setLoading(false);
    }
  }, [filterWh]);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.get(`/master/zones${filterWh ? `?warehouseCode=${encodeURIComponent(filterWh)}` : ''}`),
      apiClient.get('/master/locations'),
      apiClient.get('/master/products'),
    ])
      .then(([zRes, lRes, pRes]) => {
        if (!active) return;
        const locs = lRes.data?.locations || lRes.data || [];
        const prods = pRes.data?.products || [];
        setZones(zRes.data?.zones || []);
        setLocations(locs);
        setProducts(prods);
        if (locs.length > 0) {
          setForm((prev) =>
            prev.locationId
              ? prev
              : {
                  ...prev,
                  locationId: locs[0].id,
                  warehouseCode: locs[0].warehouseCode || '10',
                }
          );
        }
        if (prods.length > 0) {
          setForm((prev) => (prev.productCode ? prev : { ...prev, productCode: prods[0].code }));
        }
      })
      .catch(() => {
        if (active) showToast.error('Gagal memuat data Master Zonasi');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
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
      reloadZones();
    } catch (err) {
      showToast.error(err.response?.data?.message || err.message || 'Gagal menyimpan zonasi');
    }
  };

  const handleDelete = async (z) => {
    const ok = await confirmAction(
      'Hapus Zonasi',
      `Hapus zonasi ${z.warehouseCode}-${z.code} (${z.name})?`,
      'Hapus'
    );
    if (!ok) return;
    try {
      const res = await apiClient.delete(`/master/zones/${z.id}`);
      showToast.success(res.message || 'Zonasi dihapus');
      reloadZones();
    } catch (err) {
      showToast.error(err.response?.data?.message || err.message || 'Gagal menghapus zonasi');
    }
  };

  const filteredZones = zones.filter((z) => {
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      String(z.code || '').toLowerCase().includes(q) ||
      String(z.name || '').toLowerCase().includes(q) ||
      String(z.zoneType || '').toLowerCase().includes(q) ||
      String(z.warehouseCode || '').toLowerCase().includes(q)
    );
  });

  const columns = [
    {
      key: 'warehouseCode',
      label: 'Gudang',
      className: 'font-mono font-semibold text-slate-800 whitespace-nowrap',
    },
    {
      key: 'code',
      label: 'Kode Zona',
      className: 'font-mono font-semibold text-[#006838] whitespace-nowrap',
    },
    {
      key: 'name',
      label: 'Nama Zona',
      className: 'font-medium text-slate-900',
    },
    {
      key: 'zoneType',
      label: 'Tipe Zona',
      className: 'whitespace-nowrap',
      render: (z) => (
        <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-mono text-[11px]">
          {z.zoneType}
        </span>
      ),
    },
    {
      key: 'productCode',
      label: 'Produk Terkunci',
      className: 'whitespace-nowrap',
      render: (z) => (
        <GoldEntityBadge>
          Produk {z.productCode} ({z.product?.brandName || z.product?.name || '-'})
        </GoldEntityBadge>
      ),
    },
    {
      key: 'allowedOwnership',
      label: 'Kepemilikan',
      className: 'whitespace-nowrap',
      render: (z) => <StatusBadge status={z.allowedOwnership} />,
    },
    {
      key: 'cabinets',
      label: 'Lemari',
      align: 'right',
      className: 'tabular-nums whitespace-nowrap font-medium text-slate-700',
      render: (z) => `${z.cabinets?.length || 0}`,
    },
    ...(!isReadOnly
      ? [
          {
            key: 'actions',
            label: 'Aksi',
            align: 'right',
            className: 'whitespace-nowrap',
            render: (z) => (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openEdit(z)}
                  className="h-8 px-2.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 text-xs font-medium"
                >
                  <Pencil className="w-3 h-3" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(z)}
                  className="h-8 px-2.5 rounded border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1 text-xs font-medium"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Hapus</span>
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <PageHeader
          title="Master Kode Zonasi (MD-001)"
          subtitle="Pengelolaan zona 3 karakter per Lokasi Unit (Vault 10 / Hub 20+) dengan segregasi Produk (A/B/C) dan Kepemilikan."
          meta={
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 font-mono tabular-nums">
              {filteredZones.length} zona
            </span>
          }
          actions={
            !isReadOnly && (
              <button
                type="button"
                onClick={openCreate}
                className="h-10 sm:h-9 px-3.5 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Zonasi</span>
              </button>
            )
          }
        />

        <FilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari kode zona, nama zona, atau tipe..."
          rightActions={
            <select
              value={filterWh}
              onChange={(e) => {
                setLoading(true);
                setFilterWh(e.target.value);
              }}
              className="h-10 sm:h-9 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#006838]"
            >
              <option value="">Semua Lokasi Unit</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.warehouseCode}>
                  {loc.warehouseCode} — {loc.name} ({loc.type})
                </option>
              ))}
            </select>
          }
        />

        <DataTable
          columns={columns}
          rows={filteredZones}
          loading={loading}
          emptyState={
            <EmptyState
              title="Belum ada zonasi terdaftar"
              description="Tambahkan kode zonasi 3 karakter untuk lokasi unit terkait."
              icon={Layers}
            />
          }
        />

        <Modal
          isOpen={showModal}
          onClose={() => setShowModal(false)}
          title={
            editingZone
              ? `Edit Zonasi ${editingZone.warehouseCode}-${editingZone.code}`
              : 'Tambah Zonasi Baru'
          }
          size="sm"
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="h-10 sm:h-9 px-4 rounded-md border border-slate-300 bg-white text-slate-700 text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="submit"
                form="zone-form"
                className="h-10 sm:h-9 px-4 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold"
              >
                Simpan Zonasi
              </button>
            </>
          }
        >
          <form id="zone-form" onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Lokasi Unit</label>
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
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 bg-white disabled:bg-slate-100"
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.warehouseCode} — {loc.name}
                  </option>
                ))}
              </select>
            </div>

            {!editingZone && (
              <div className="p-3 rounded-md bg-slate-50 border border-[#e2e5e9] space-y-2">
                <div className="font-semibold text-slate-700 text-[11px]">
                  Builder Kode Zona 3 Karakter (Area + Blok + Produk)
                </div>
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
                      className="w-full h-9 px-2 rounded border border-slate-300 bg-white font-mono"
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
                        <option key={opt.c} value={opt.c}>
                          {opt.l}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Digit 2: Blok</label>
                    <select
                      value={form.code.charAt(1) || '1'}
                      onChange={(e) => {
                        const d1 = form.code.charAt(0) || 'V';
                        const d2 = e.target.value;
                        const d3 = form.productCode || 'A';
                        setForm({ ...form, code: `${d1}${d2}${d3}` });
                      }}
                      className="w-full h-9 px-2 rounded border border-slate-300 bg-white font-mono"
                    >
                      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
                        <option key={n} value={n}>
                          Blok {n}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Digit 3: Produk</label>
                    <div className="h-9 px-2.5 flex items-center rounded border border-slate-200 bg-slate-100 font-mono font-semibold text-[#006838]">
                      {form.productCode}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kode Zona (3 Kar)</label>
                <input
                  required
                  disabled={Boolean(editingZone)}
                  maxLength={3}
                  placeholder="V1A"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                  className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 font-mono uppercase disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Produk Terkunci</label>
                <select
                  disabled={Boolean(editingZone)}
                  value={form.productCode}
                  onChange={(e) => {
                    const prod = e.target.value;
                    const prefix = form.code.length >= 2 ? form.code.slice(0, 2) : 'V1';
                    setForm({ ...form, productCode: prod, code: `${prefix}${prod}` });
                  }}
                  className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 bg-white disabled:bg-slate-100"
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
              <label className="block font-medium text-slate-700 mb-1">Nama Zona</label>
              <input
                required
                placeholder="Contoh: Vault Penyimpanan Produk A"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Tipe Zona</label>
                <select
                  value={form.zoneType}
                  onChange={(e) => setForm({ ...form, zoneType: e.target.value })}
                  className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 bg-white"
                >
                  {ZONE_TYPES.map((zt) => (
                    <option key={zt} value={zt}>
                      {zt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kepemilikan</label>
                <select
                  value={form.allowedOwnership}
                  onChange={(e) => setForm({ ...form, allowedOwnership: e.target.value })}
                  className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 bg-white"
                >
                  {OWNERSHIPS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </form>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
