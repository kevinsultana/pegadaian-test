'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import {
  PageHeader,
  StatCard,
  GoldEntityBadge,
  Modal,
  EmptyState,
} from '@/components/ui';
import { BarChart3, Download, Snowflake, AlertTriangle, Layers, ExternalLink } from 'lucide-react';

const REPORT_COLUMN_LABELS = {
  cabinetCode: 'Kode Lemari',
  cabinetName: 'Nama Lemari',
  warehouseCode: 'Gudang',
  zoneCode: 'Zona',
  utilizationPct: 'Okupansi (%)',
  currentWeightKg: 'Beban (kg)',
  maxCabinetWeightKg: 'Batas (kg)',
  woNumber: 'No. WO',
  woType: 'Jenis WO',
  status: 'Status',
  ownershipType: 'Kepemilikan',
  productCode: 'Produk',
  totalPieces: 'Qty Keping',
  totalWeightGrams: 'Berat (g)',
  wodNumber: 'No. WOD',
  serialNumber: 'Serial Number',
  itemId: 'Serial Number',
  createdAt: 'Tanggal Dibuat',
};

function formatReportHeader(col) {
  if (REPORT_COLUMN_LABELS[col]) return REPORT_COLUMN_LABELS[col];
  return col
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

const REPORT_ENDPOINTS = [
  { key: 'cabinet-load', label: 'Distribusi Beban Lemari' },
  { key: 'work-orders', label: 'Register WO' },
  { key: 'emergency-wo', label: 'WO Darurat (WOD)' },
  { key: 'quarantine-defect', label: 'Karantina & Defect' },
  { key: 'stock-ownership', label: 'Stok per Kepemilikan' },
  { key: 'gl-valuation', label: 'Valuasi GL' },
  { key: 'hub-eod', label: 'Rekonsiliasi EOD Hub' },
];

export default function ReportsAndDigitalTwinPage() {
  const { isCentralOversight, warehouseCode } = useAuth();
  const [tab, setTab] = useState('DIGITAL_TWIN');
  const [twin, setTwin] = useState(null);
  const [selectedWh, setSelectedWh] = useState('');
  const [selectedZone, setSelectedZone] = useState('');
  const [selectedCab, setSelectedCab] = useState(null);
  const [selectedBin, setSelectedBin] = useState(null);
  const [reportData, setReportData] = useState(null);
  const [mgmtData, setMgmtData] = useState(null);
  const [selectedReport, setSelectedReport] = useState('cabinet-load');
  const [loadTimeMs, setLoadTimeMs] = useState(0);

  useEffect(() => {
    let active = true;

    if (tab === 'DIGITAL_TWIN') {
      const targetWh = selectedWh || (isCentralOversight ? '10' : warehouseCode || '10');
      const zoneParam = selectedZone ? `&zoneCode=${encodeURIComponent(selectedZone)}` : '';
      apiClient
        .get(`/dashboard/digital-twin?warehouseCode=${encodeURIComponent(targetWh)}${zoneParam}`)
        .then((res) => {
          if (!active) return;
          setTwin(res.data);
          if (!selectedWh && res.data?.warehouseCode) {
            setSelectedWh(res.data.warehouseCode);
          }
        })
        .catch((err) => {
          if (active) showToast.error(err.response?.data?.message || 'Gagal memuat Digital Twin Layout');
        });
    } else if (tab === 'REPORTS') {
      const t0 = performance.now();
      apiClient
        .get(`/reports/${selectedReport}`)
        .then((res) => {
          if (!active) return;
          setReportData(res.data);
          setLoadTimeMs(Math.round(performance.now() - t0));
        })
        .catch((err) => {
          if (active) showToast.error(err.response?.data?.message || 'Gagal memuat laporan');
        });
    } else if (tab === 'MANAGEMENT') {
      apiClient
        .get('/dashboard/management')
        .then((res) => {
          if (active) setMgmtData(res.data);
        })
        .catch(() => {
          if (active) setMgmtData(null);
        });
    }

    return () => {
      active = false;
    };
  }, [tab, selectedReport, selectedWh, selectedZone, isCentralOversight, warehouseCode]);

  const handleExport = async () => {
    try {
      const res = await apiClient.get(`/reports/export?reportType=${selectedReport}&format=PDF`);
      showToast.success(`Ekspor tercatat | Watermark: ${res.data?.watermark?.watermarkText}`);
    } catch {
      showToast.error('Gagal mengekspor laporan');
    }
  };

  const colorClass = (status) => {
    switch (status) {
      case 'BLUE_FROZEN':
        return 'bg-sky-50/70 border-sky-300 text-sky-950';
      case 'PURPLE_QUARANTINE':
        return 'bg-purple-50/70 border-purple-300 text-purple-950';
      case 'RED_OVER_THRESHOLD':
        return 'bg-rose-50/70 border-rose-300 text-rose-950';
      case 'AMBER_MEDIUM':
        return 'bg-amber-50/70 border-amber-300 text-amber-950';
      default:
        return 'bg-white border-slate-200 text-slate-900';
    }
  };

  const reportSummaryEntries = useMemo(() => {
    if (!reportData || typeof reportData !== 'object') return [];
    return Object.entries(reportData).filter(
      ([k, v]) => k !== 'watermark' && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
    );
  }, [reportData]);

  const reportArrayDataset = useMemo(() => {
    if (!reportData || typeof reportData !== 'object') return null;
    const found = Object.entries(reportData).find(
      ([, val]) => Array.isArray(val) && val.length > 0 && typeof val[0] === 'object'
    );
    return found ? { name: found[0], rows: found[1] } : null;
  }, [reportData]);

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <PageHeader
          title="Laporan Operasional, Digital Twin Vault & Management KPI"
          subtitle="Peta beban lemari 400kg/80kg, inspektor bin/serial, laporan ber-watermark RLS, & scorecard manajemen."
          breadcrumbs={[{ label: 'Kontrol & Audit' }, { label: 'Laporan & Digital Twin' }]}
          actions={
            <div className="bg-white border border-slate-200 rounded-lg p-1 flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setTab('DIGITAL_TWIN')}
                className={`h-10 sm:h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  tab === 'DIGITAL_TWIN' ? 'bg-[#006838] text-white' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Layers className="w-3.5 h-3.5" /> Digital Twin Layout
              </button>
              <button
                type="button"
                onClick={() => setTab('REPORTS')}
                className={`min-h-[40px] sm:min-h-[36px] px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  tab === 'REPORTS' ? 'bg-[#006838] text-white' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" /> Pusat Laporan
              </button>
              {isCentralOversight && (
                <button
                  type="button"
                  onClick={() => setTab('MANAGEMENT')}
                  className={`h-10 sm:h-8 px-3 rounded-md text-xs font-semibold transition-colors ${
                    tab === 'MANAGEMENT' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Management Scorecard
                </button>
              )}
            </div>
          }
        />

        {tab === 'DIGITAL_TWIN' && (
          <div className="space-y-4">
            <div className="bg-white p-3.5 rounded-lg border border-slate-200 flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-2">
                <label className="font-semibold text-slate-700">1. Vault / Hub:</label>
                <select
                  value={selectedWh || twin?.warehouseCode || '10'}
                  onChange={(e) => {
                    setSelectedWh(e.target.value);
                    setSelectedZone('');
                  }}
                  className="h-11 sm:h-9 px-3 rounded-md border border-slate-200 font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]"
                >
                  {(twin?.locations || []).length > 0 ? (
                    twin.locations.map((loc) => (
                      <option key={loc.id} value={loc.warehouseCode || loc.code}>
                        {loc.warehouseCode} — {loc.name}
                      </option>
                    ))
                  ) : (
                    <option value={twin?.warehouseCode || '10'}>
                      {twin?.warehouseCode || '10'} — Gudang Aktif
                    </option>
                  )}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label className="font-semibold text-slate-700">2. Kode Zona:</label>
                <select
                  value={selectedZone}
                  onChange={(e) => setSelectedZone(e.target.value)}
                  className="h-11 sm:h-9 px-3 rounded-md border border-slate-200 font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]"
                >
                  <option value="">Semua Zona ({(twin?.zones || []).length})</option>
                  {(twin?.zones || []).map((z) => (
                    <option key={z.id} value={z.code}>
                      {z.code} — {z.name} (Produk {z.productCode})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-[11px] font-medium">
              <span className="px-2.5 py-1 rounded border border-emerald-200 bg-emerald-50 text-[#006838]">
                Normal: Beban &lt; 60%
              </span>
              <span className="px-2.5 py-1 rounded border border-amber-200 bg-amber-50 text-amber-800">
                Sedang: Beban 60–79%
              </span>
              <span className="px-2.5 py-1 rounded border border-rose-200 bg-rose-50 text-rose-800">
                Kritis: &ge; 80% Threshold
              </span>
              <span className="px-2.5 py-1 rounded border border-sky-200 bg-sky-50 text-sky-800">
                Biru: Frozen Opname
              </span>
              <span className="px-2.5 py-1 rounded border border-purple-200 bg-purple-50 text-purple-800">
                Ungu: Quarantine
              </span>
            </div>

            {(twin?.cabinets || []).length === 0 ? (
              <div className="bg-white rounded-lg border border-slate-200">
                <EmptyState
                  icon={Layers}
                  title="Belum ada lemari pada filter ini"
                  description="Pilih Vault/Hub atau Zona lain untuk memeriksa peta kapasitas bin dan serial."
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {(twin?.cabinets || []).map((cab) => (
                  <div
                    key={cab.id}
                    className={`p-4 rounded-lg border space-y-3 transition-colors ${colorClass(cab.colorStatus)}`}
                  >
                    <div
                      onClick={() => {
                        setSelectedCab(cab);
                        setSelectedBin(null);
                      }}
                      className="cursor-pointer space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-xs text-slate-900">{cab.code}</span>
                        <GoldEntityBadge>
                          Zona {cab.zoneCode} • Produk {cab.lockedProduct || '-'}
                          {cab.brandName ? ` (${cab.brandName})` : ''}
                        </GoldEntityBadge>
                      </div>
                      <div className="text-xs font-semibold text-slate-800 truncate">{cab.name}</div>
                      <div className="text-[11px] font-medium text-slate-600 tabular-nums">
                        {cab.totalLevels || cab.levels?.length || 0} Tingkat • Grid {cab.colsCount || 1} ×{' '}
                        {cab.rowsCount || 1} = {cab.totalBins || 0} Bin
                      </div>
                      <div className="space-y-1">
                        <div className="text-[11px] text-slate-600 tabular-nums">
                          Beban: <span className="font-mono font-semibold text-slate-900">{cab.currentWeightKg.toFixed(2)}</span> /{' '}
                          {cab.maxCabinetWeightKg} kg (<span className="font-semibold">{cab.utilizationPct}%</span>)
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                          <div
                            className={`h-full ${
                              cab.utilizationPct >= 80
                                ? 'bg-rose-600'
                                : cab.utilizationPct >= 60
                                  ? 'bg-amber-500'
                                  : 'bg-[#006838]'
                            }`}
                            style={{ width: `${Math.min(100, cab.utilizationPct)}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Mini-Grid Tingkat & Bin */}
                    <div className="space-y-1 pt-2 border-t border-slate-200/80">
                      {[...(cab.levels || [])]
                        .sort((a, b) => b.level - a.level)
                        .map((lvl) => (
                          <div
                            key={lvl.level}
                            className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded border border-slate-200/70"
                          >
                            <span className="font-mono text-[10px] font-bold w-7 shrink-0 text-slate-600">
                              L{lvl.level}
                            </span>
                            <div className="flex flex-wrap gap-1 flex-1">
                              {lvl.bins.map((b) => (
                                <button
                                  key={b.id}
                                  type="button"
                                  title={`${b.code} — ${b.itemCount}/${b.capacity} keping`}
                                  onClick={() => {
                                    setSelectedCab(cab);
                                    setSelectedBin(b);
                                  }}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border transition-colors ${
                                    b.itemCount > 0
                                      ? 'bg-[#006838] text-white border-[#00522c]'
                                      : 'bg-white text-slate-600 border-slate-300 hover:border-[#006838]'
                                  }`}
                                >
                                  {b.binX || ''}
                                  {b.binY || ''} ({b.itemCount})
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                      <span>{cab.zoneType}</span>
                      {cab.isFrozen && (
                        <span className="flex items-center gap-1 font-semibold text-sky-700">
                          <Snowflake className="w-3 h-3" /> FROZEN
                        </span>
                      )}
                      {cab.utilizationPct >= 80 && !cab.isFrozen && (
                        <span className="flex items-center gap-1 font-semibold text-rose-700">
                          <AlertTriangle className="w-3 h-3" /> &ge;80%
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'REPORTS' && (
          <div className="bg-white rounded-lg border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex flex-wrap gap-1.5">
                {REPORT_ENDPOINTS.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => setSelectedReport(r.key)}
                    className={`h-10 sm:h-8 px-3 rounded-md text-xs font-semibold transition-colors ${
                      selectedReport === r.key
                        ? 'bg-[#006838] text-white'
                        : 'bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/audit"
                  className="h-10 sm:h-8 px-3 rounded-md border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 text-slate-700 hover:bg-slate-50"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Audit Trail
                </Link>
                <button
                  type="button"
                  onClick={handleExport}
                  className="h-10 sm:h-8 px-3.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Ekspor PDF Ber-Watermark
                </button>
              </div>
            </div>

            {reportData?.watermark && (
              <div className="text-[11px] text-slate-600 bg-slate-50 px-3.5 py-2 rounded-md border border-slate-200 flex flex-wrap justify-between gap-2">
                <span>
                  Watermark Aktif: <strong className="font-mono text-slate-800">{reportData.watermark.watermarkText}</strong>
                </span>
                <span className="tabular-nums">
                  Waktu Muat: <strong className="font-mono text-slate-800">{loadTimeMs} ms</strong> (&le; 10.000 ms)
                </span>
              </div>
            )}

            {reportSummaryEntries.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {reportSummaryEntries.slice(0, 8).map(([k, v]) => (
                  <div key={k} className="p-3 rounded-md border border-[#e2e5e9] bg-slate-50/60">
                    <div className="text-[11px] text-slate-500 truncate">{formatReportHeader(k)}</div>
                    <div className="font-mono text-xs font-semibold text-slate-900 mt-0.5 truncate tabular-nums">
                      {String(v)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {reportArrayDataset && (
              <div className="border border-[#e2e5e9] rounded-md overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-[#e2e5e9] text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Ringkasan Tabel Laporan ({reportArrayDataset.rows.length} baris)
                </div>
                <div className="overflow-x-auto scroll-stable max-h-96">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] text-slate-600 uppercase border-b border-[#e2e5e9]">
                      <tr>
                        {Object.keys(reportArrayDataset.rows[0])
                          .slice(0, 7)
                          .map((col) => (
                            <th key={col} scope="col" className="px-3 py-2 font-semibold whitespace-nowrap">
                              {formatReportHeader(col)}
                            </th>
                          ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {reportArrayDataset.rows.slice(0, 50).map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/70">
                          {Object.keys(reportArrayDataset.rows[0])
                            .slice(0, 7)
                            .map((col) => {
                              const cell = row[col];
                              const display =
                                cell === null || cell === undefined
                                  ? '-'
                                  : typeof cell === 'object'
                                    ? JSON.stringify(cell)
                                    : String(cell);
                              return (
                                <td key={col} className="px-3 py-2 font-mono text-[11px] text-slate-700 whitespace-nowrap max-w-xs truncate tabular-nums">
                                  {display}
                                </td>
                              );
                            })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {!reportArrayDataset && reportData && (
              <div className="p-4 rounded-md border border-[#e2e5e9] bg-slate-50 text-xs text-slate-600">
                Laporan ini berisikan ringkasan metrik di atas tanpa rincian baris tabular.
              </div>
            )}
          </div>
        )}

        {tab === 'MANAGEMENT' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <StatCard
              label="Valuasi Persediaan (COMPANY)"
              value={`Rp ${Number(mgmtData?.companyValuationIdr || 0).toLocaleString('id-ID')}`}
              subtext={`${mgmtData?.companyWeightGrams || 0} gram`}
              tone="green"
            />
            <StatCard
              label="Off-Balance (Gadai + Titipan)"
              value={`${mgmtData?.offBalanceWeightGrams || 0} gram`}
              subtext="Dikecualikan dari Neraca GL"
              tone="gold"
            />
            <StatCard
              label="Stock Opname Selesai (BASO)"
              value={mgmtData?.closedOpnamesCount ?? 0}
              tone="default"
            />
            <StatCard
              label="Pelanggaran SoD Tercatat"
              value={mgmtData?.sodViolationCount ?? 0}
              tone={(mgmtData?.sodViolationCount || 0) > 0 ? 'danger' : 'default'}
            />
          </div>
        )}

        <Modal
          isOpen={Boolean(selectedCab)}
          onClose={() => setSelectedCab(null)}
          title={selectedCab ? `${selectedCab.code} — ${selectedCab.name}` : ''}
          subtitle={
            selectedCab
              ? `Produk ${selectedCab.lockedProduct || '-'} • Beban ${selectedCab.currentWeightKg}/${selectedCab.maxCabinetWeightKg} kg`
              : ''
          }
          size="lg"
        >
          <div className="space-y-3 text-xs max-h-[65vh] overflow-y-auto pr-1">
            {(selectedCab?.levels || []).map((lvl) => (
              <div key={lvl.level} className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-2">
                <div className="font-semibold text-slate-800">Level {lvl.level} (Maks 80 kg)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {lvl.bins.map((b) => (
                    <div
                      key={b.id}
                      className={`p-2.5 rounded-md border ${
                        selectedBin?.id === b.id
                          ? 'bg-emerald-50/70 border-[#006838] ring-1 ring-[#006838]'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex justify-between font-mono font-bold text-slate-900">
                        <span>{b.code}</span>
                        <span className="tabular-nums">
                          {b.itemCount}/{b.capacity} keping
                        </span>
                      </div>
                      {b.items.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {b.items.map((it) => (
                            <GoldEntityBadge key={it.id} className="font-mono text-[10px]">
                              {it.id} ({it.weight}g)
                            </GoldEntityBadge>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
