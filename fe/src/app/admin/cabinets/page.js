'use client';

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { PageHeader, GoldEntityBadge, StatusBadge, EmptyState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { confirmAction, showToast } from '@/lib/alerts';
import { Box, Plus, Pencil, Trash2, Layers, ChevronDown, ChevronRight } from 'lucide-react';

export default function MasterCabinetsPage() {
  const { isReadOnly } = useAuth();
  const [locations, setLocations] = useState([]);
  const [zones, setZones] = useState([]);
  const [cabinets, setCabinets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);

  const [filterLocationId, setFilterLocationId] = useState('');
  const [editingCab, setEditingCab] = useState(null);

  const [form, setForm] = useState({
    locationId: '',
    zoneCode: '',
    cabinetNumber: '09',
    name: '',
    description: '',
    levels: 5,
    binColsText: 'A,B,C',
    binRowsText: '1,2,3',
    capacityPerBin: 25,
    maxCabinetWeightKg: 400,
    maxLevelWeightKg: 80,
  });

  const reloadCabinets = useCallback(async () => {
    try {
      const [locRes, zoneRes, cabRes] = await Promise.all([
        apiClient.get('/master/locations'),
        apiClient.get('/master/zones'),
        apiClient.get('/master/cabinets'),
      ]);
      const locs = locRes.data?.locations || locRes.data || [];
      const zns = zoneRes.data?.zones || [];
      const cabs = cabRes.data?.cabinets || [];
      setLocations(locs);
      setZones(zns);
      setCabinets(cabs);
    } catch {
      showToast.error('Gagal memuat data Master Lemari');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.get('/master/locations'),
      apiClient.get('/master/zones'),
      apiClient.get('/master/cabinets'),
    ])
      .then(([locRes, zoneRes, cabRes]) => {
        if (!active) return;
        const locs = locRes.data?.locations || locRes.data || [];
        const zns = zoneRes.data?.zones || [];
        const cabs = cabRes.data?.cabinets || [];
        setLocations(locs);
        setZones(zns);
        setCabinets(cabs);

        if (locs.length > 0) {
          const firstLoc = locs[0];
          const locZones = zns.filter((z) => z.warehouseCode === firstLoc.warehouseCode);
          setForm((prev) =>
            prev.locationId
              ? prev
              : {
                  ...prev,
                  locationId: firstLoc.id,
                  zoneCode: locZones[0]?.code || '',
                }
          );
        }
      })
      .catch(() => {
        if (active) showToast.error('Gagal memuat data Master Lemari');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === form.locationId),
    [locations, form.locationId]
  );

  const availableZones = useMemo(() => {
    if (!selectedLocation) return zones;
    return zones.filter((z) => z.warehouseCode === selectedLocation.warehouseCode);
  }, [zones, selectedLocation]);

  const selectedZone = useMemo(
    () => availableZones.find((z) => z.code === form.zoneCode) || availableZones[0] || null,
    [availableZones, form.zoneCode]
  );

  const parsedCols = useMemo(() => {
    const cols = form.binColsText
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    return cols.length > 0 ? [...new Set(cols)] : ['A', 'B', 'C'];
  }, [form.binColsText]);

  const parsedRows = useMemo(() => {
    const rows = form.binRowsText
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
    return rows.length > 0 ? [...new Set(rows)] : [1, 2, 3];
  }, [form.binRowsText]);

  const previewInfo = useMemo(() => {
    const wh = selectedLocation?.warehouseCode || '10';
    const zn = selectedZone?.code || 'V1A';
    const num = String(form.cabinetNumber || '01').padStart(2, '0');
    const lvls = Math.min(10, Math.max(1, Number(form.levels) || 5));
    const binsPerLevel = parsedCols.length * parsedRows.length;
    const totalBins = lvls * binsPerLevel;
    const firstBin = `${parsedCols[0]}${parsedRows[0]}`;
    return {
      cabCode: `${wh}-${zn}-${num}`,
      lvls,
      totalBins,
      firstBin,
      sampleDisplay: `${wh}-${zn}-${num}-1-${firstBin}`,
      sampleUnotek: `${wh}${zn}${num}1${firstBin}`,
    };
  }, [selectedLocation, selectedZone, form.cabinetNumber, form.levels, parsedCols, parsedRows]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editingCab) {
        const res = await apiClient.put(`/master/cabinets/${editingCab.id}`, {
          name: form.name,
          description: form.description,
          maxCabinetWeightKg: Number(form.maxCabinetWeightKg),
          maxLevelWeightKg: Number(form.maxLevelWeightKg),
        });
        showToast.success(res.message || 'Master Lemari diperbarui');
        setEditingCab(null);
      } else {
        if (!selectedZone) {
          showToast.error('Pilih zonasi yang tersedia pada lokasi unit ini');
          return;
        }
        const res = await apiClient.post('/master/cabinets', {
          locationId: form.locationId,
          zoneCode: selectedZone.code,
          cabinetNumber: form.cabinetNumber,
          name: form.name,
          description: form.description,
          levels: Number(form.levels),
          binCols: parsedCols,
          binRows: parsedRows,
          capacityPerBin: Number(form.capacityPerBin),
          maxCabinetWeightKg: Number(form.maxCabinetWeightKg),
          maxLevelWeightKg: Number(form.maxLevelWeightKg),
        });
        showToast.success(res.message || `Lemari ${previewInfo.cabCode} berhasil dibuat`);
      }
      reloadCabinets();
    } catch (err) {
      showToast.error(err.response?.data?.message || err.message || 'Gagal menyimpan Master Lemari');
    }
  };

  const handleDelete = async (cab) => {
    const ok = await confirmAction(
      'Hapus Lemari',
      `Hapus lemari ${cab.code} beserta seluruh level rak & bin-nya?`,
      'Hapus'
    );
    if (!ok) return;
    try {
      const res = await apiClient.delete(`/master/cabinets/${cab.id}`);
      showToast.success(res.message || 'Lemari dihapus');
      reloadCabinets();
    } catch (err) {
      showToast.error(err.response?.data?.message || err.message || 'Gagal menghapus lemari');
    }
  };

  const filteredCabinets = useMemo(() => {
    if (!filterLocationId) return cabinets;
    return cabinets.filter((c) => c.locationId === filterLocationId);
  }, [cabinets, filterLocationId]);

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <PageHeader
          title="Master Lemari, Rak &amp; Koordinat Bin"
          subtitle="Konfigurasi struktur lemari Unotek per Lokasi Unit & Zonasi dengan auto-generate level rak (Z) dan bin (X/Y)."
          meta={
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 font-mono tabular-nums">
              {filteredCabinets.length} lemari
            </span>
          }
        />

        {!isReadOnly && (
          <form
            onSubmit={handleSubmit}
            className="bg-white p-4 rounded-md border border-[#e2e5e9] space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-[#006838]" />
                <span>{editingCab ? `Edit Lemari ${editingCab.code}` : 'Tambah Lemari Baru'}</span>
              </h2>
              {editingCab && (
                <button
                  type="button"
                  onClick={() => setEditingCab(null)}
                  className="h-8 px-3 rounded border border-slate-300 text-slate-700 font-medium"
                >
                  Batal Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">1. Lokasi Unit</label>
                <select
                  disabled={Boolean(editingCab)}
                  value={form.locationId}
                  onChange={(e) => {
                    const locId = e.target.value;
                    const loc = locations.find((l) => l.id === locId);
                    const locZones = zones.filter((z) => z.warehouseCode === loc?.warehouseCode);
                    setForm({
                      ...form,
                      locationId: locId,
                      zoneCode: locZones[0]?.code || '',
                    });
                  }}
                  className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 bg-white disabled:bg-slate-100"
                >
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.warehouseCode} — {l.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">2. Zonasi Unit</label>
                <select
                  disabled={Boolean(editingCab)}
                  value={selectedZone?.code || ''}
                  onChange={(e) => setForm({ ...form, zoneCode: e.target.value })}
                  className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 bg-white disabled:bg-slate-100"
                >
                  {availableZones.length === 0 ? (
                    <option value="">Belum ada zonasi di lokasi ini</option>
                  ) : (
                    availableZones.map((z) => (
                      <option key={z.id} value={z.code}>
                        {z.code} — {z.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="flex flex-col justify-end">
                {selectedZone && (
                  <div className="flex flex-wrap gap-1.5 p-2 rounded-md bg-slate-50 border border-[#e2e5e9]">
                    <GoldEntityBadge>
                      Produk {selectedZone.productCode} ({selectedZone.product?.brandName || selectedZone.productCode})
                    </GoldEntityBadge>
                    <StatusBadge status={selectedZone.allowedOwnership} />
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nomor Lemari (2 digit)</label>
                <input
                  required
                  disabled={Boolean(editingCab)}
                  maxLength={2}
                  placeholder="09"
                  value={form.cabinetNumber}
                  onChange={(e) => setForm({ ...form, cabinetNumber: e.target.value })}
                  className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 font-mono disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Lemari</label>
                <input
                  placeholder="Otomatis jika kosong"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Deskripsi</label>
                <input
                  placeholder="Keterangan lemari / produk"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 pt-3 border-t border-slate-100">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Level (Z)</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  disabled={Boolean(editingCab)}
                  value={form.levels}
                  onChange={(e) => setForm({ ...form, levels: e.target.value })}
                  className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 tabular-nums disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kolom (X)</label>
                <input
                  disabled={Boolean(editingCab)}
                  placeholder="A,B,C atau 3"
                  value={form.binColsText}
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase();
                    if (/^\d+$/.test(val.trim())) {
                      const cnt = Math.min(10, Math.max(1, Number(val)));
                      const letters = Array.from({ length: cnt }, (_, i) =>
                        String.fromCharCode(65 + i)
                      ).join(',');
                      setForm({ ...form, binColsText: letters });
                    } else {
                      setForm({ ...form, binColsText: val });
                    }
                  }}
                  className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 font-mono disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Baris (Y)</label>
                <input
                  disabled={Boolean(editingCab)}
                  placeholder="1,2,3 atau 3"
                  value={form.binRowsText}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (/^\d+$/.test(val.trim()) && !val.includes(',')) {
                      const cnt = Math.min(10, Math.max(1, Number(val)));
                      const nums = Array.from({ length: cnt }, (_, i) => i + 1).join(',');
                      setForm({ ...form, binRowsText: nums });
                    } else {
                      setForm({ ...form, binRowsText: val });
                    }
                  }}
                  className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 font-mono disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kapasitas/Bin</label>
                <input
                  type="number"
                  min={1}
                  disabled={Boolean(editingCab)}
                  value={form.capacityPerBin}
                  onChange={(e) => setForm({ ...form, capacityPerBin: e.target.value })}
                  className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 tabular-nums disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Maks Lemari (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  value={form.maxCabinetWeightKg}
                  onChange={(e) => setForm({ ...form, maxCabinetWeightKg: e.target.value })}
                  className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Maks Tingkat (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  value={form.maxLevelWeightKg}
                  onChange={(e) => setForm({ ...form, maxLevelWeightKg: e.target.value })}
                  className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300 tabular-nums"
                />
              </div>
            </div>

            {!editingCab ? (
              <div className="p-3 rounded-md bg-[#edf7f1] border border-[#b8dfc8] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <div className="font-semibold text-[#00522c] tabular-nums">
                    Preview: <span className="font-mono">{previewInfo.cabCode}</span> &bull;{' '}
                    {previewInfo.lvls} Tingkat &times; {parsedCols.length} Kolom ({parsedCols[0]}-
                    {parsedCols[parsedCols.length - 1]}) &times; {parsedRows.length} Baris (
                    {parsedRows[0]}-{parsedRows[parsedRows.length - 1]}) = {previewInfo.totalBins} Bin
                  </div>
                  <div className="text-[11px] text-[#006838] font-mono mt-0.5">
                    Contoh Bin: {previewInfo.sampleDisplay} (Unotek 10-kar: {previewInfo.sampleUnotek})
                  </div>
                </div>
                <button
                  type="submit"
                  className="h-10 sm:h-9 px-4 rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold shrink-0"
                >
                  Generate &amp; Simpan Lemari
                </button>
              </div>
            ) : (
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="h-10 sm:h-9 px-4 rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold"
                >
                  Simpan Perubahan Lemari
                </button>
              </div>
            )}
          </form>
        )}

        {/* Cabinets Table */}
        <div className="bg-white rounded-md border border-[#e2e5e9] overflow-hidden">
          <div className="p-3.5 border-b border-[#e2e5e9] flex flex-wrap items-center justify-between gap-3">
            <div className="font-semibold text-sm text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#006838]" />
              <span>Daftar Master Lemari ({filteredCabinets.length})</span>
            </div>
            <select
              value={filterLocationId}
              onChange={(e) => setFilterLocationId(e.target.value)}
              className="h-10 sm:h-9 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-800"
            >
              <option value="">Semua Lokasi Unit</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.warehouseCode} — {l.name}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-[#e2e5e9] text-[11px] font-semibold text-slate-600 uppercase tracking-wide">
                <tr>
                  <th className="px-3.5 py-2.5">Kode Lemari</th>
                  <th className="px-3.5 py-2.5">Lokasi / Zona</th>
                  <th className="px-3.5 py-2.5">Produk / Kepemilikan</th>
                  <th className="px-3.5 py-2.5">Struktur Rak &amp; Bin</th>
                  <th className="px-3.5 py-2.5">Beban &amp; Isi</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={idx}>
                      <td colSpan={6} className="px-3.5 py-3">
                        <div className="h-5 bg-slate-100 rounded animate-pulse" />
                      </td>
                    </tr>
                  ))
                ) : filteredCabinets.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <EmptyState
                        title="Belum ada lemari terdaftar"
                        description="Tambahkan master lemari melalui formulir di atas."
                        icon={Box}
                      />
                    </td>
                  </tr>
                ) : (
                  filteredCabinets.map((c) => {
                    const isOpen = expandedId === c.id;
                    return (
                      <React.Fragment key={c.id}>
                        <tr className="hover:bg-slate-50/70">
                          <td className="px-3.5 py-2.5">
                            <button
                              type="button"
                              onClick={() => setExpandedId(isOpen ? null : c.id)}
                              className="inline-flex items-center gap-1.5 font-mono font-semibold text-[#006838]"
                            >
                              {isOpen ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                              <span>{c.code}</span>
                            </button>
                            <div className="text-[11px] text-slate-500 ml-5">{c.name}</div>
                          </td>
                          <td className="px-3.5 py-2.5">
                            <div className="font-medium text-slate-800">
                              {c.location?.name || c.warehouseCode}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              Zona {c.zoneCode} ({c.zoneType})
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 space-y-1">
                            <div>
                              <GoldEntityBadge>Produk {c.lockedProduct}</GoldEntityBadge>
                            </div>
                            <div>
                              <StatusBadge status={c.allowedOwnership} />
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 tabular-nums">
                            <div className="font-medium text-slate-800">
                              {c.totalLevels} Level &bull; {c.totalBins} Bin
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              X: [{c.binCols?.join(',')}] &bull; Y: [{c.binRows?.join(',')}]
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 font-mono tabular-nums">
                            <div className="text-slate-800">
                              {c.currentWeightKg} / {c.maxCabinetWeightKg} kg
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Isi: {c.totalOccupied}/{c.totalCapacity} pcs
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap space-x-1.5">
                            {!isReadOnly && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCab(c);
                                    setForm({
                                      locationId: c.locationId,
                                      zoneCode: c.zoneCode || '',
                                      cabinetNumber: c.cabinetNumber || '01',
                                      name: c.name,
                                      description: c.description || '',
                                      levels: c.totalLevels || 5,
                                      binColsText: (c.binCols || ['A', 'B', 'C']).join(','),
                                      binRowsText: (c.binRows || [1, 2, 3]).join(','),
                                      capacityPerBin: 25,
                                      maxCabinetWeightKg: c.maxCabinetWeightKg,
                                      maxLevelWeightKg: c.maxLevelWeightKg,
                                    });
                                  }}
                                  className="h-8 px-2.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 text-xs font-medium"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(c)}
                                  className="h-8 px-2.5 rounded border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1 text-xs font-medium"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Hapus</span>
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={6} className="px-5 py-3.5">
                              <div className="text-[11px] font-semibold text-slate-700 mb-2">
                                Detail Level Rak &amp; Koordinat Bin ({c.code})
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
                                {c.slots.map((s) => (
                                  <div
                                    key={s.id}
                                    className="bg-white p-2.5 rounded-md border border-[#e2e5e9]"
                                  >
                                    <div className="font-semibold text-slate-800 text-[11px] mb-1.5">
                                      Level {s.slotNumber} ({s.modularType})
                                    </div>
                                    <div className="flex flex-wrap gap-1">
                                      {s.drawers.map((d) => (
                                        <span
                                          key={d.id}
                                          title={`${d.code} (${d.unotekCode}) — ${d._count?.items || 0}/${d.capacity} keping`}
                                          className="px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200 font-mono text-[10px] tabular-nums"
                                        >
                                          {d.binX}{d.binY} ({d._count?.items || 0}/{d.capacity})
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
