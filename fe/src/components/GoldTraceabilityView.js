'use client';

import React, { useState, useEffect, useCallback } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { showToast } from '@/lib/alerts';
import {
  PageHeader,
  StatCard,
  FilterBar,
  DataTable,
  StatusBadge,
  GoldEntityBadge,
  Modal,
  EmptyState,
} from '@/components/ui';
import {
  History,
  Radio,
  RefreshCw,
  Coins,
  Building2,
  MapPin,
  ExternalLink,
  Loader2,
  Package,
  Truck,
  CheckCircle2,
} from 'lucide-react';

const TRACE_STATUS_LABELS = {
  IN_VAULT: 'Di Vault Pusat (10)',
  IN_HUB: 'Di Hub Cabang (20+)',
  RESERVED: 'Ter-reservasi WO',
  QUARANTINE: 'Karantina / Defect',
  PASSED_STAGING: 'QC Passed (Staging)',
  IN_HO: 'Tersimpan di Vault HO',
  ALLOCATED_PO: 'Dialokasikan untuk PO',
  IN_TRANSIT: 'Dalam Pengiriman (In Transit)',
  IN_OUTLET: 'Tersimpan di Vault Cabang',
  SOLD: 'Terjual ke Nasabah',
  DITEBUS_NASABAH: 'Ditebus Nasabah',
};

export default function GoldTraceabilityView({ scope = 'HO' }) {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const userLocationId = user?.locationId;
  const isHO = scope === 'HO';

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [brandFilter, setBrandFilter] = useState('ALL');

  const [locations, setLocations] = useState([]);
  const [selectedLocationId, setSelectedLocationId] = useState('');

  const [selectedItem, setSelectedItem] = useState(null);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [itemDetail, setItemDetail] = useState(null);
  const [activeDetailTab, setActiveDetailTab] = useState('MILESTONES'); // 'MILESTONES' | 'RAW'

  useEffect(() => {
    let active = true;
    apiRequest('/master/locations')
      .then((res) => {
        if (!active) return;
        const all = res.data?.locations || (Array.isArray(res.data) ? res.data : []);
        setLocations(all);
        if (!isHO) {
          const defaultOutlet = all.find((l) => l.type === 'OUTLET_HUB');
          if (defaultOutlet) {
            setSelectedLocationId((prev) => prev || defaultOutlet.id);
          }
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [isHO]);

  const reloadItems = useCallback(async () => {
    setLoading(true);
    try {
      const params = { scope, search, status: statusFilter, brand: brandFilter };
      if (!isHO) {
        params.outletLocationId = isSuperAdmin ? selectedLocationId : userLocationId;
      } else if (selectedLocationId) {
        params.outletLocationId = selectedLocationId;
      }
      const res = await apiRequest('/traceability/items', { params });
      if (res && res.data) {
        setItems(res.data.items || []);
      }
    } catch {
      showToast.error('Gagal memuat daftar riwayat keping emas');
    } finally {
      setLoading(false);
    }
  }, [scope, isHO, search, statusFilter, brandFilter, selectedLocationId, isSuperAdmin, userLocationId]);

  useEffect(() => {
    let active = true;
    const params = { scope, search, status: statusFilter, brand: brandFilter };
    if (!isHO) {
      params.outletLocationId = isSuperAdmin ? selectedLocationId : userLocationId;
    } else if (selectedLocationId) {
      params.outletLocationId = selectedLocationId;
    }

    apiRequest('/traceability/items', { params })
      .then((res) => {
        if (active && res && res.data) {
          setItems(res.data.items || []);
        }
      })
      .catch(() => {
        if (active) showToast.error('Gagal memuat daftar riwayat keping emas');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [scope, isHO, search, statusFilter, brandFilter, selectedLocationId, isSuperAdmin, userLocationId]);

  const handleOpenItemTimeline = async (serialNumber) => {
    setSelectedItem(serialNumber);
    setTimelineLoading(true);
    setItemDetail(null);
    setActiveDetailTab('MILESTONES');

    try {
      const res = await apiRequest(`/traceability/items/${encodeURIComponent(serialNumber)}`);
      if (res && res.data) {
        setItemDetail(res.data);
      }
    } catch (err) {
      showToast.error(err.message || 'Gagal memuat rekam jejak keping emas');
      setSelectedItem(null);
    } finally {
      setTimelineLoading(false);
    }
  };

  const totalItemsCount = items.length;
  const inHOCount = items.filter((it) => ['IN_HO', 'IN_VAULT'].includes(it.currentStatus)).length;
  const inTransitCount = items.filter((it) => it.currentStatus === 'IN_TRANSIT').length;
  const inOutletCount = items.filter((it) => ['IN_OUTLET', 'IN_HUB'].includes(it.currentStatus)).length;

  const columns = [
    {
      key: 'id',
      label: 'No. Seri Keping',
      render: (it) => (
        <button
          type="button"
          onClick={() => handleOpenItemTimeline(it.id)}
          className="font-mono font-bold text-slate-900 hover:text-[#006838] hover:underline inline-flex items-center gap-1 group text-left"
          title="Klik untuk membuka riwayat jejak keping"
        >
          <span>{it.id}</span>
          <ExternalLink className="w-3 h-3 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
        </button>
      ),
    },
    {
      key: 'gold',
      label: 'Brand & Gramatur',
      render: (it) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-900">{it.brand}</span>
            <GoldEntityBadge>{it.weight} g</GoldEntityBadge>
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">Kadar {it.purity || '999.9'}</div>
        </div>
      ),
    },
    {
      key: 'digital',
      label: 'Identitas Digital (QR & RFID)',
      render: (it) => (
        <div className="font-mono text-[11px] space-y-0.5">
          {it.rfidTag ? (
            <div className="text-[#006838] font-semibold flex items-center gap-1">
              <Radio className="w-3 h-3 shrink-0" />
              <span>{it.rfidTag}</span>
            </div>
          ) : (
            <div className="text-slate-400 text-[10px]">Belum pairing RFID</div>
          )}
          <div className="text-slate-500 text-[10px] truncate max-w-xs">QR: {it.qrCode || '-'}</div>
        </div>
      ),
    },
    {
      key: 'location',
      label: 'Posisi Fisik Terkini',
      render: (it) => (
        <div>
          <div className="font-medium text-slate-800">{it.currentLocation?.fullDisplay || '-'}</div>
          {it.slotPosition && it.slotPosition !== '-' && (
            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded border border-[#e2e5e9] bg-slate-50 text-[10px] font-mono text-slate-700">
              Slot: {it.slotPosition}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (it) => (
        <StatusBadge
          status={it.currentStatus}
          label={TRACE_STATUS_LABELS[it.currentStatus] || it.currentStatus}
        />
      ),
    },
    {
      key: 'events',
      label: 'Riwayat',
      render: (it) => (
        <span className="font-mono font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded text-[11px] tabular-nums">
          {it.totalEvents || 1} Event
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Aksi',
      align: 'right',
      render: (it) => (
        <button
          type="button"
          onClick={() => handleOpenItemTimeline(it.id)}
          className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-[32px] px-3 rounded-md border border-[#b8dfc8] bg-emerald-50 text-[#006838] hover:bg-emerald-100/70 text-xs font-semibold transition-colors"
        >
          <History className="w-3.5 h-3.5" />
          Jejak Emas
        </button>
      ),
    },
  ];

  const selectCls =
    'min-h-[40px] sm:min-h-[36px] px-3 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]';

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <PageHeader
          title={
            isHO
              ? 'Jejak & Riwayat Keping Emas Nasional'
              : 'Jejak & Riwayat Keping Emas Hub Cabang'
          }
          subtitle={
            isHO
              ? 'Catatan perjalanan keping emas dari penerimaan Vault Pusat hingga distribusi Hub Cabang dan penyerahan nasabah.'
              : 'Rekam jejak fisik keping emas yang tersimpan atau pernah diproses di brankas Hub cabang ini.'
          }
          breadcrumbs={[
            { label: isHO ? 'Vault Pusat' : 'Hub Cabang' },
            { label: 'Jejak Riwayat Emas' },
          ]}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {(!isHO || isSuperAdmin) && locations.length > 0 && (
                <div className="flex items-center gap-1.5 bg-white px-2.5 min-h-[40px] sm:min-h-[36px] rounded-md border border-slate-300">
                  <Building2 className="w-4 h-4 text-[#006838] shrink-0" />
                  <select
                    id="traceLocSelect"
                    aria-label="Filter unit lokasi"
                    value={selectedLocationId}
                    onChange={(e) => setSelectedLocationId(e.target.value)}
                    className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
                  >
                    {isHO && <option value="">Semua Lokasi Nasional</option>}
                    {locations
                      .filter((l) => (isHO ? true : l.type === 'OUTLET_HUB'))
                      .map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name} ({loc.code})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={reloadItems}
                disabled={loading}
                className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-3.5 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Muat Ulang</span>
              </button>
            </div>
          }
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <StatCard label="Total Keping Terlacak" value={totalItemsCount} icon={Coins} tone="gold" />
          <StatCard label="Tersimpan di Vault" value={inHOCount} icon={Package} tone="green" />
          <StatCard label="Dalam Pengiriman" value={inTransitCount} icon={Truck} tone="default" />
          <StatCard label="Tersimpan di Hub" value={inOutletCount} icon={CheckCircle2} tone="default" />
        </div>

        <FilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari Nomor Seri Emas, QR Payload, EPC Tag RFID, atau Brand..."
        >
          <select
            aria-label="Filter status keping emas"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={selectCls}
          >
            <option value="ALL">Semua Status</option>
            <option value="IN_VAULT">Di Vault Pusat (10)</option>
            <option value="IN_HO">Tersimpan di HO</option>
            <option value="IN_TRANSIT">Dalam Pengiriman</option>
            <option value="IN_HUB">Di Hub Cabang (20+)</option>
            <option value="IN_OUTLET">Tersimpan di Cabang</option>
            <option value="QUARANTINE">Karantina / Defect</option>
            <option value="SOLD">Terjual ke Nasabah</option>
          </select>

          <select
            aria-label="Filter brand logam mulia"
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className={selectCls}
          >
            <option value="ALL">Semua Brand</option>
            <option value="ANTAM">ANTAM</option>
            <option value="UBS">UBS</option>
            <option value="LOTUS ARCHI">LOTUS ARCHI</option>
            <option value="GALERI 24">GALERI 24</option>
          </select>
        </FilterBar>

        <DataTable
          columns={columns}
          rows={items}
          rowKey="id"
          loading={loading}
          emptyState={
            <EmptyState
              icon={Coins}
              title="Tidak ada keping emas ditemukan"
              description="Coba sesuaikan kata kunci pencarian atau filter status & brand di atas."
            />
          }
        />

        {/* MODAL: DETAIL TIMELINE JEJAK KEPING EMAS */}
        <Modal
          isOpen={Boolean(selectedItem)}
          onClose={() => setSelectedItem(null)}
          title="Buku Riwayat & Jejak Fisik Keping Emas"
          subtitle="Rekam jejak komprehensif dari pengadaan awal HO, distribusi, pairing RFID, hingga lokasi fisik terkini."
          size="xl"
        >
          <div className="max-h-[72vh] overflow-y-auto space-y-5 pr-1">
            {timelineLoading ? (
              <div className="py-16 flex flex-col items-center justify-center text-slate-500">
                <Loader2 className="w-7 h-7 animate-spin text-[#006838] mb-2.5" />
                <span className="text-xs font-medium">Memuat riwayat jejak keping {selectedItem}...</span>
              </div>
            ) : itemDetail ? (
              <>
                {/* Item Profile Card (Clean Enterprise Light Header) */}
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-[10px] uppercase font-semibold tracking-wider text-[#006838]">
                        Sertifikat Keping Terverifikasi
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-mono font-bold text-slate-900">{itemDetail.item.id}</h2>
                        <GoldEntityBadge>
                          {itemDetail.item.brand} • {itemDetail.item.weight}g • {itemDetail.item.purity || '999.9'}
                        </GoldEntityBadge>
                      </div>
                    </div>

                    <div className="md:text-right space-y-1">
                      <StatusBadge
                        status={itemDetail.item.currentStatus}
                        label={
                          TRACE_STATUS_LABELS[itemDetail.item.currentStatus] ||
                          itemDetail.item.currentStatus
                        }
                      />
                      <div className="font-mono text-[11px] text-slate-600">
                        RFID: {itemDetail.item.rfidTag || 'Belum Pairing RFID'}
                      </div>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between text-xs text-slate-600 gap-2">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#006838] shrink-0" />
                      <span>
                        Lokasi Terkini:{' '}
                        <strong className="text-slate-900">
                          {itemDetail.item.currentLocation?.locationName} •{' '}
                          {itemDetail.item.currentLocation?.cabinetName ||
                            itemDetail.item.currentLocation?.cabinetCode}{' '}
                          › {itemDetail.item.currentLocation?.drawerName}
                        </strong>
                      </span>
                    </div>
                    {itemDetail.item.currentLocation?.slotPosition && (
                      <div className="font-mono bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-800 text-[11px]">
                        Slot: {itemDetail.item.currentLocation.slotPosition}
                      </div>
                    )}
                  </div>
                </div>

                {/* Tabs View (Milestones vs Raw Event Logs) */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setActiveDetailTab('MILESTONES')}
                      className={`h-9 sm:h-8 px-3 rounded-md text-xs font-semibold transition-colors ${
                        activeDetailTab === 'MILESTONES'
                          ? 'bg-[#006838] text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Tahapan Perjalanan Fisik ({itemDetail.milestones.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveDetailTab('RAW')}
                      className={`h-9 sm:h-8 px-3 rounded-md text-xs font-semibold transition-colors ${
                        activeDetailTab === 'RAW'
                          ? 'bg-[#006838] text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Log Audit Trail ({itemDetail.rawHistories.length})
                    </button>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Terdaftar sejak:{' '}
                    {new Date(itemDetail.item.createdAt).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </span>
                </div>

                {/* TAB 1: MILESTONES LIFECYCLE */}
                {activeDetailTab === 'MILESTONES' && (
                  <div className="space-y-4 relative before:absolute before:inset-0 before:left-4 before:w-0.5 before:bg-slate-200">
                    {itemDetail.milestones.map((ms, idx) => (
                      <div key={idx} className="relative flex items-start gap-3.5">
                        <div className="w-8 h-8 rounded-md bg-white border-2 border-[#006838] flex items-center justify-center text-[#006838] shrink-0 z-10 font-mono font-bold text-xs">
                          {idx + 1}
                        </div>

                        <div className="flex-1 bg-white p-3.5 rounded-lg border border-slate-200 space-y-2">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-100 pb-2">
                            <h4 className="font-semibold text-slate-900 text-xs">{ms.title}</h4>
                            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                              {new Date(ms.timestamp).toLocaleString('id-ID', {
                                dateStyle: 'medium',
                                timeStyle: 'short',
                              })}
                            </span>
                          </div>

                          <div className="text-xs text-slate-600 space-y-1.5">
                            {ms.code === 'HO_INBOUND' && (
                              <div className="space-y-1">
                                <div className="flex justify-between gap-2">
                                  <span className="text-slate-500">No. PO Inbound Supplier:</span>
                                  <span className="font-mono font-semibold text-slate-900">{ms.details.poNumber}</span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-slate-500">Supplier:</span>
                                  <span className="font-semibold text-[#006838]">{ms.details.supplier}</span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-slate-500">Pembuat Order / Approval:</span>
                                  <span>
                                    {ms.details.orderedBy} • Approved: {ms.details.approvedBy}
                                  </span>
                                </div>
                                <div className="p-2 bg-slate-50 rounded-md border border-slate-200 text-[11px]">
                                  <strong>Peletakan Fisik (Put-Away):</strong> {ms.details.initialPlacement} (oleh:{' '}
                                  {ms.details.putAwayBy})
                                </div>
                              </div>
                            )}

                            {ms.code === 'DISTRIBUTION_DISPATCH' && (
                              <div className="space-y-1">
                                <div className="flex justify-between gap-2">
                                  <span className="text-slate-500">No. PO Distribusi Cabang:</span>
                                  <span className="font-mono font-semibold text-slate-900">{ms.details.poNumber}</span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-slate-500">Cabang Tujuan:</span>
                                  <span className="font-semibold text-sky-800">
                                    {ms.details.targetOutlet} ({ms.details.targetOutletCode})
                                  </span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-slate-500">Pemesan & Approval HO:</span>
                                  <span>
                                    Diminta: {ms.details.requestedBy} • Approved: {ms.details.approvedBy}
                                  </span>
                                </div>
                                <div className="p-2 bg-sky-50/60 rounded-md border border-sky-200 text-[11px] text-sky-950 space-y-0.5">
                                  <div>
                                    <strong>Picking Lemari HO:</strong> Diambil oleh {ms.details.pickedBy}
                                  </div>
                                  <div>
                                    <strong>Pengiriman:</strong> No. Surat Jalan / Resi {ms.details.trackingNumber}
                                  </div>
                                  <div>
                                    <strong>Ekspedisi:</strong> {ms.details.courier} ({ms.details.vehicle})
                                  </div>
                                </div>
                              </div>
                            )}

                            {ms.code === 'OUTLET_RECEIVED_PAIRED' && (
                              <div className="space-y-1">
                                <div className="flex justify-between gap-2">
                                  <span className="text-slate-500">Lokasi Penerimaan Cabang:</span>
                                  <span className="font-semibold text-indigo-800">{ms.details.outletName}</span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-slate-500">Petugas Penerima:</span>
                                  <span className="font-semibold text-slate-900">{ms.details.receivedBy}</span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-slate-500">Tag RFID (EPC):</span>
                                  <span className="font-mono font-semibold text-[#006838]">{ms.details.rfidTag}</span>
                                </div>
                                <div className="p-2 bg-indigo-50/60 rounded-md border border-indigo-200 text-[11px] text-indigo-950">
                                  <strong>Penempatan di Brankas Cabang:</strong> {ms.details.initialPlacement}
                                </div>
                              </div>
                            )}

                            {ms.code.startsWith('INTERNAL_MUTATION') && (
                              <div className="p-2 bg-slate-50 rounded-md border border-slate-200 text-[11px] text-slate-800 space-y-1">
                                <div>
                                  <strong>Rincian Pemindahan Baki/Row:</strong> {ms.details.description}
                                </div>
                                <div className="text-slate-500">Petugas: {ms.actor}</div>
                              </div>
                            )}

                            {ms.code.startsWith('EXTERNAL_MUTATION') && (
                              <div className="p-2 bg-sky-50/50 rounded-md border border-sky-200 text-[11px] text-sky-950 space-y-1">
                                <div>
                                  <strong>Rincian Mutasi Cabang:</strong> {ms.details.description}
                                </div>
                                <div className="text-slate-500">Petugas: {ms.actor}</div>
                              </div>
                            )}

                            {ms.code === 'CUSTOMER_SALE' && (
                              <div className="p-2 bg-[#fef9ec] rounded-md border border-[#ead7a7] text-[11px] text-[#7c530e] space-y-1">
                                <div className="font-semibold">
                                  Penjualan Selesai ke Nasabah: {ms.details.customerName} (NIK: {ms.details.customerNik})
                                </div>
                                <div>{ms.details.description}</div>
                                <div className="opacity-80">Petugas Kasir: {ms.actor}</div>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* TAB 2: RAW EVENT LOGS */}
                {activeDetailTab === 'RAW' && (
                  <div className="border border-slate-200 rounded-md overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                        <tr>
                          <th className="p-3">Waktu</th>
                          <th className="p-3">Event Key</th>
                          <th className="p-3">Aktor</th>
                          <th className="p-3">Lokasi Unit</th>
                          <th className="p-3">Keterangan Aktivitas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {itemDetail.rawHistories.map((h) => (
                          <tr key={h.id} className="hover:bg-slate-50">
                            <td className="p-3 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                              {new Date(h.timestamp).toLocaleString('id-ID')}
                            </td>
                            <td className="p-3">
                              <span className="font-mono font-semibold text-[10px] bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded border border-slate-200">
                                {h.event}
                              </span>
                            </td>
                            <td className="p-3 font-semibold text-slate-800">{h.actor}</td>
                            <td className="p-3 font-mono text-slate-600">{h.locationCode}</td>
                            <td className="p-3 text-slate-600">{h.details}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : null}
          </div>

          <div className="pt-3 mt-4 border-t border-[#e2e5e9] flex items-center justify-between">
            <span className="text-xs text-slate-500 font-mono">
              {itemDetail ? `ID Keping: ${itemDetail.item.id} • Terdaftar pada Jejak Audit` : ''}
            </span>
            <button
              type="button"
              onClick={() => setSelectedItem(null)}
              className="min-h-[36px] px-4 border border-slate-300 text-slate-700 rounded-md text-xs font-semibold hover:bg-slate-50"
            >
              Tutup
            </button>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
