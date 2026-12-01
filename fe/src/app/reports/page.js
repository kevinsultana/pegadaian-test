'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { BarChart3, Layers, Download, Snowflake, AlertTriangle, X, ExternalLink } from 'lucide-react';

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

  const loadDigitalTwin = async (whOverride = selectedWh, zoneOverride = selectedZone) => {
    try {
      const targetWh = whOverride || (isCentralOversight ? '10' : warehouseCode || '10');
      const zoneParam = zoneOverride ? `&zoneCode=${encodeURIComponent(zoneOverride)}` : '';
      const res = await apiClient.get(`/dashboard/digital-twin?warehouseCode=${encodeURIComponent(targetWh)}${zoneParam}`);
      setTwin(res.data);
      if (!selectedWh && res.data?.warehouseCode) {
        setSelectedWh(res.data.warehouseCode);
      }
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal memuat Digital Twin Layout');
    }
  };

  const loadReport = async (endpoint) => {
    const t0 = performance.now();
    try {
      const res = await apiClient.get(`/reports/${endpoint}`);
      setReportData(res.data);
      setLoadTimeMs(Math.round(performance.now() - t0));
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal memuat laporan');
    }
  };

  const loadManagement = async () => {
    try {
      const res = await apiClient.get('/dashboard/management');
      setMgmtData(res.data);
    } catch {
      setMgmtData(null);
    }
  };

  useEffect(() => {
    if (tab === 'DIGITAL_TWIN') loadDigitalTwin(selectedWh, selectedZone);
    else if (tab === 'REPORTS') loadReport(selectedReport);
    else if (tab === 'MANAGEMENT') loadManagement();
  }, [tab, selectedReport, selectedWh, selectedZone]);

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
      case 'BLUE_FROZEN': return 'bg-sky-50 border-sky-400 text-sky-900';
      case 'PURPLE_QUARANTINE': return 'bg-purple-50 border-purple-400 text-purple-900';
      case 'RED_OVER_THRESHOLD': return 'bg-rose-50 border-rose-400 text-rose-900';
      case 'AMBER_MEDIUM': return 'bg-amber-50 border-amber-400 text-amber-900';
      default: return 'bg-emerald-50 border-emerald-300 text-emerald-900';
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-emerald-700" />
              Laporan UAT-03, Digital Twin Vault & Management KPI (UAT-04)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Peta beban 400kg/80kg, klik lemari/bin untuk daftar serial, laporan RLS ber-watermark, & scorecard manajemen
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setTab('DIGITAL_TWIN')} className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${tab === 'DIGITAL_TWIN' ? 'bg-emerald-700 text-white' : 'bg-white border border-slate-200'}`}>
              <Layers className="w-4 h-4" /> Digital Twin Layout
            </button>
            <button onClick={() => setTab('REPORTS')} className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${tab === 'REPORTS' ? 'bg-emerald-700 text-white' : 'bg-white border border-slate-200'}`}>
              <BarChart3 className="w-4 h-4" /> Pusat Laporan (UAT-03)
            </button>
            {isCentralOversight && (
              <button onClick={() => setTab('MANAGEMENT')} className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${tab === 'MANAGEMENT' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'}`}>
                Management Scorecard
              </button>
            )}
          </div>
        </div>

        {tab === 'DIGITAL_TWIN' && (
          <div className="space-y-4">
            {/* Bar Filter Berjenjang: Pilih Vault/Hub -> Pilih Kode Zona */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center gap-4 text-xs">
              <div className="flex items-center gap-2">
                <label className="font-bold text-slate-700">1. Vault / Hub:</label>
                <select
                  value={selectedWh || twin?.warehouseCode || '10'}
                  onChange={(e) => {
                    setSelectedWh(e.target.value);
                    setSelectedZone('');
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 font-semibold bg-slate-50"
                >
                  {(twin?.locations || []).length > 0 ? (
                    twin.locations.map((loc) => (
                      <option key={loc.id} value={loc.warehouseCode || loc.code}>
                        {loc.warehouseCode} — {loc.name}
                      </option>
                    ))
                  ) : (
                    <option value={twin?.warehouseCode || '10'}>{twin?.warehouseCode || '10'} — Gudang Aktif</option>
                  )}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label className="font-bold text-slate-700">2. Kode Zona:</label>
                <select
                  value={selectedZone}
                  onChange={(e) => setSelectedZone(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 font-semibold bg-slate-50"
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

            <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
              <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">Hijau: Beban &lt; 60%</span>
              <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">Kuning: Beban 60–79%</span>
              <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800">Merah: &ge; 80% Threshold</span>
              <span className="px-2.5 py-1 rounded-full bg-sky-100 text-sky-800">Biru: Frozen Opname</span>
              <span className="px-2.5 py-1 rounded-full bg-purple-100 text-purple-800">Ungu: Quarantine</span>
            </div>

            {(twin?.cabinets || []).length === 0 ? (
              <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
                Belum ada lemari pada filter Vault/Hub &amp; Zona yang dipilih.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {(twin?.cabinets || []).map((cab) => (
                  <div
                    key={cab.id}
                    className={`p-4 rounded-2xl border-2 space-y-2.5 transition ${colorClass(cab.colorStatus)}`}
                  >
                    <div
                      onClick={() => { setSelectedCab(cab); setSelectedBin(null); }}
                      className="cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-xs">{cab.code}</span>
                        <span className="px-2 py-0.5 rounded bg-white/80 text-[10px] font-bold">
                          Zona {cab.zoneCode} • Produk {cab.lockedProduct || '-'}{cab.brandName ? ` (${cab.brandName})` : ''}
                        </span>
                      </div>
                      <div className="text-xs font-semibold truncate">{cab.name}</div>
                      <div className="px-2 py-1 rounded-lg bg-white/75 text-[10px] font-bold text-slate-700 inline-block">
                        {cab.totalLevels || cab.levels?.length || 0} Tingkat • Grid {cab.colsCount || 1} Kolom (X) × {cab.rowsCount || 1} Baris (Y) = {cab.totalBins || 0} Bin
                      </div>
                      <div className="text-[11px]">Beban: <b>{cab.currentWeightKg.toFixed(2)}</b> / {cab.maxCabinetWeightKg} kg ({cab.utilizationPct}%)</div>
                      <div className="w-full h-2 rounded-full bg-white/70 overflow-hidden">
                        <div className="h-full bg-current transition-all" style={{ width: `${Math.min(100, cab.utilizationPct)}%` }} />
                      </div>
                    </div>

                    {/* Mini-Grid Tingkat (Level N..1 dari atas ke bawah, sehingga Level 1 di bawah) & Matriks Sel Bin */}
                    <div className="space-y-1 pt-1 border-t border-black/10">
                      {[...(cab.levels || [])]
                        .sort((a, b) => b.level - a.level)
                        .map((lvl) => (
                          <div key={lvl.level} className="flex items-center gap-1.5 bg-white/70 px-2 py-1 rounded-lg">
                            <span className="font-mono text-[10px] font-bold w-8 shrink-0">L{lvl.level}</span>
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
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border transition ${
                                    b.itemCount > 0
                                      ? 'bg-emerald-700 text-white border-emerald-800'
                                      : 'bg-white text-slate-600 border-slate-300 hover:border-emerald-600'
                                  }`}
                                >
                                  {b.binX || ''}{b.binY || ''} ({b.itemCount})
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                    </div>

                    <div className="flex items-center justify-between text-[10px] opacity-80 pt-0.5">
                      <span>{cab.zoneType}</span>
                      {cab.isFrozen && <span className="flex items-center gap-0.5 font-bold"><Snowflake className="w-3 h-3" /> FROZEN</span>}
                      {cab.utilizationPct >= 80 && !cab.isFrozen && <span className="flex items-center gap-0.5 font-bold"><AlertTriangle className="w-3 h-3" /> &ge;80%</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'REPORTS' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {[
                  { key: 'cabinet-load', label: 'Distribusi Beban Lemari' },
                  { key: 'work-orders', label: 'Register WO' },
                  { key: 'emergency-wo', label: 'WO Darurat (WOD)' },
                  { key: 'quarantine-defect', label: 'Karantina & Defect' },
                  { key: 'stock-ownership', label: 'Stok per Kepemilikan' },
                  { key: 'gl-valuation', label: 'Valuasi GL' },
                  { key: 'hub-eod', label: 'Rekonsiliasi EOD Hub' },
                ].map((r) => (
                  <button key={r.key} onClick={() => setSelectedReport(r.key)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${selectedReport === r.key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}>
                    {r.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Link href="/audit" className="px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 text-slate-700">
                  <ExternalLink className="w-3.5 h-3.5" /> Audit Trail
                </Link>
                <button onClick={handleExport} className="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5">
                  <Download className="w-4 h-4" /> Ekspor PDF Ber-Watermark
                </button>
              </div>
            </div>

            {reportData?.watermark && (
              <div className="text-[11px] text-slate-500 bg-slate-50 px-3 py-2 rounded-lg border flex justify-between">
                <span>Watermark Aktif: <b>{reportData.watermark.watermarkText}</b></span>
                <span>Waktu Muat: <b>{loadTimeMs} ms</b> (&le; 10.000 ms)</span>
              </div>
            )}

            <pre className="bg-slate-950 text-emerald-300 p-4 rounded-xl text-[11px] overflow-x-auto max-h-96">
              {JSON.stringify(reportData, null, 2)}
            </pre>
          </div>
        )}

        {tab === 'MANAGEMENT' && mgmtData && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="bg-white p-5 rounded-2xl border">
              <div className="text-slate-500">Valuasi Persediaan (COMPANY)</div>
              <div className="text-xl font-bold text-emerald-700 mt-1">Rp {Number(mgmtData.companyValuationIdr || 0).toLocaleString('id-ID')}</div>
              <div className="text-[11px] text-slate-400 mt-1">{mgmtData.companyWeightGrams} gram</div>
            </div>
            <div className="bg-white p-5 rounded-2xl border">
              <div className="text-slate-500">Off-Balance (Gadai + Titipan)</div>
              <div className="text-xl font-bold text-amber-700 mt-1">{mgmtData.offBalanceWeightGrams} gram</div>
              <div className="text-[11px] text-slate-400 mt-1">Dikecualikan dari Neraca GL</div>
            </div>
            <div className="bg-white p-5 rounded-2xl border">
              <div className="text-slate-500">Stock Opname Selesai (BASO)</div>
              <div className="text-xl font-bold text-slate-900 mt-1">{mgmtData.closedOpnamesCount}</div>
            </div>
            <div className="bg-white p-5 rounded-2xl border">
              <div className="text-slate-500">Pelanggaran SoD Tercatat</div>
              <div className="text-xl font-bold text-rose-700 mt-1">{mgmtData.sodViolationCount}</div>
            </div>
          </div>
        )}

        {/* Modal Bin & Serial Inspector pada Digital Twin */}
        {selectedCab && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b pb-3">
                <div>
                  <div className="font-mono font-bold text-base">{selectedCab.code} — {selectedCab.name}</div>
                  <div className="text-xs text-slate-500">Produk {selectedCab.lockedProduct} • Beban {selectedCab.currentWeightKg}/{selectedCab.maxCabinetWeightKg} kg</div>
                </div>
                <button onClick={() => setSelectedCab(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
              </div>
              <div className="space-y-3 text-xs">
                {(selectedCab.levels || []).map((lvl) => (
                  <div key={lvl.level} className="p-3 rounded-xl bg-slate-50 border space-y-2">
                    <div className="font-bold text-slate-700">Level {lvl.level} (Maks 80 kg)</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {lvl.bins.map((b) => (
                        <div
                          key={b.id}
                          className={`p-2.5 rounded-lg border ${selectedBin?.id === b.id ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-200' : 'bg-white'}`}
                        >
                          <div className="flex justify-between font-mono font-bold">
                            <span>{b.code}</span>
                            <span>{b.itemCount}/{b.capacity} keping</span>
                          </div>
                          {b.items.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {b.items.map((it) => (
                                <span key={it.id} className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 font-mono text-[10px]">
                                  {it.id} ({it.weight}g)
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
