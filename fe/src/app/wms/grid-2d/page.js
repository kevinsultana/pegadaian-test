'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { AppSelect } from '@/components/ui';
import { Grid, Search, ChevronDown, ChevronUp, X, RefreshCw, Loader2, Box } from 'lucide-react';

const Cabinet3DViewer = dynamic(() => import('@/components/wms/Cabinet3DViewer'), {
  ssr: false,
  loading: () => (
    <div className="h-[55vh] min-h-[340px] flex items-center justify-center rounded-2xl border bg-slate-50 text-xs text-slate-500 gap-2">
      <Loader2 className="w-5 h-5 animate-spin text-emerald-700" /> Memuat modul 3D Three.js...
    </div>
  ),
});

const BOX_STATUS_BADGE = {
  IN_VAULT: 'bg-emerald-100 text-emerald-800',
  SEALED: 'bg-sky-100 text-sky-800',
  HOLD: 'bg-amber-100 text-amber-800',
  QUARANTINE: 'bg-rose-100 text-rose-800',
};

const ZONE_STYLE_MAP = {
  V: {
    card: 'border-emerald-200 border-l-4 border-l-emerald-600 bg-emerald-50/30',
    badge: 'bg-emerald-100 text-emerald-800',
    title: 'text-emerald-800',
  },
  Q: {
    card: 'border-rose-200 border-l-4 border-l-rose-600 bg-rose-50/30',
    badge: 'bg-rose-100 text-rose-800',
    title: 'text-rose-800',
  },
  H: {
    card: 'border-indigo-200 border-l-4 border-l-indigo-600 bg-indigo-50/30',
    badge: 'bg-indigo-100 text-indigo-800',
    title: 'text-indigo-800',
  },
  C: {
    card: 'border-amber-200 border-l-4 border-l-amber-500 bg-amber-50/30',
    badge: 'bg-amber-100 text-amber-800',
    title: 'text-amber-800',
  },
  S: {
    card: 'border-sky-200 border-l-4 border-l-sky-600 bg-sky-50/30',
    badge: 'bg-sky-100 text-sky-800',
    title: 'text-sky-800',
  },
  R: {
    card: 'border-teal-200 border-l-4 border-l-teal-600 bg-teal-50/30',
    badge: 'bg-teal-100 text-teal-800',
    title: 'text-teal-800',
  },
};

const FALLBACK_ZONE_STYLES = [
  {
    card: 'border-purple-200 border-l-4 border-l-purple-600 bg-purple-50/30',
    badge: 'bg-purple-100 text-purple-800',
    title: 'text-purple-800',
  },
  {
    card: 'border-cyan-200 border-l-4 border-l-cyan-600 bg-cyan-50/30',
    badge: 'bg-cyan-100 text-cyan-800',
    title: 'text-cyan-800',
  },
];

function getZoneCardStyle(zoneType, customColor) {
  if (/^#[0-9a-fA-F]{6}$/.test(String(customColor || '').trim())) {
    const hex = String(customColor).trim().toLowerCase();
    return {
      card: 'border border-l-4',
      badge: '',
      title: '',
      cardStyle: { borderColor: `${hex}38`, borderLeftColor: hex, backgroundColor: `${hex}10` },
      badgeStyle: { backgroundColor: `${hex}22`, color: hex },
      titleStyle: { color: hex },
    };
  }
  const key = String(zoneType || '').toUpperCase();
  if (ZONE_STYLE_MAP[key]) return ZONE_STYLE_MAP[key];
  const hash = [...key].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return FALLBACK_ZONE_STYLES[hash % FALLBACK_ZONE_STYLES.length];
}

function formatAllowedRules(allowedRules, products) {
  if (!Array.isArray(allowedRules) || allowedRules.length === 0) {
    return 'Semua merek & pecahan diperbolehkan';
  }
  return allowedRules
    .map((rule) => {
      const prod = products.find((p) => p.code === rule.brand);
      const brandLabel = prod ? `${prod.brandName || prod.name}` : `Merk ${rule.brand}`;
      const weights = Array.isArray(rule.weights) ? rule.weights : [];
      const weightsText =
        weights.length > 0
          ? weights.map((w) => `${Number(w).toLocaleString('id-ID')}g`).join(', ')
          : 'Semua pecahan';
      return `${brandLabel}: ${weightsText}`;
    })
    .join(' • ');
}

export default function WmsGrid2dPage() {
  const [cabinets, setCabinets] = useState([]);
  const [zoneTypes, setZoneTypes] = useState([]);
  const [locations, setLocations] = useState([]);
  const [products, setProducts] = useState([]);
  const [whFilter, setWhFilter] = useState('');
  const [zoneFilter, setZoneFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCabinets, setExpandedCabinets] = useState({});
  const [cabinet3DId, setCabinet3DId] = useState(null);
  const [selectedBinDetail, setSelectedBinDetail] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    try {
      const params = new URLSearchParams();
      if (whFilter) params.set('warehouseCode', whFilter);
      if (zoneFilter) params.set('zoneType', zoneFilter);
      const [gridRes, zoneRes, locRes, prodRes] = await Promise.all([
        apiClient.get(`/wms/grid-2d?${params.toString()}`),
        apiClient.get('/wms/zone-types'),
        apiClient.get('/wms/locations'),
        apiClient.get('/wms/products'),
      ]);
      setCabinets(gridRes.data || []);
      setZoneTypes(zoneRes.data || []);
      setLocations((locRes.data || []).filter((l) => l.type !== 'VIRTUAL_TRANSIT'));
      setProducts(prodRes.data || []);
    } catch {
      showToast.error('Gagal memuat Peta Okupansi Lemari');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [whFilter, zoneFilter]);

  const query = searchQuery.trim().toUpperCase();

  const matchesBox = (b) => {
    if (!query) return true;
    if (String(b.boxCode || '').toUpperCase().includes(query)) return true;
    if ((b.seals || []).some((s) => String(s.sealCode || '').toUpperCase().includes(query))) return true;
    if ((b.items || []).some((it) => String(it.id || '').toUpperCase().includes(query))) return true;
    return false;
  };

  const matchesItem = (it) => {
    if (!query) return true;
    return (
      String(it.id || '').toUpperCase().includes(query) ||
      String(it.rfidTag || '').toUpperCase().includes(query)
    );
  };

  const filteredCabinets = query
    ? cabinets.filter(
      (cab) =>
        (cab.boxes || []).some(matchesBox) ||
        (cab.items || []).some(matchesItem)
    )
    : cabinets;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Grid className="w-6 h-6 text-emerald-700" />
                Peta Lemari
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Daftar lemari per gudang dan zona beserta isi box bersegel QR dan keping RFID.
              </p>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setLoading(true);
                loadData();
              }}
              className="px-3.5 py-2 rounded-xl border bg-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Memuat...' : 'Muat Ulang'}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative flex-1 min-w-60 max-w-md">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari SN, No. Box, atau No. Segel..."
                className="w-full h-9 pl-8 pr-8 rounded-xl border border-slate-200 bg-white text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="min-w-47.5">
              <AppSelect
                isClearable
                value={whFilter}
                onValueChange={(val) => setWhFilter(val)}
                options={locations.map((l) => ({ value: l.warehouseCode, label: `WH ${l.warehouseCode} — ${l.name}` }))}
                placeholder="Semua Gudang"
              />
            </div>
            <div className="min-w-47.5">
              <AppSelect
                isClearable
                value={zoneFilter}
                onValueChange={(val) => setZoneFilter(val)}
                options={zoneTypes.map((z) => ({ value: z.code, label: `Zona ${z.code} — ${z.name}` }))}
                placeholder="Semua Zona"
              />
            </div>
          </div>
        </div>

        {loading && cabinets.length === 0 ? (
          <div className="bg-white rounded-2xl border p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
            <span>Memuat data lemari...</span>
          </div>
        ) : filteredCabinets.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed p-10 text-center text-xs text-slate-500">
            {query
              ? `Tidak ditemukan lemari dengan Serial Number, Box, atau Segel "${searchQuery}".`
              : 'Belum ada data lemari pada filter gudang/zona ini.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
            {filteredCabinets.map((cab) => {
              const zoneMeta = zoneTypes.find((z) => z.code === cab.zoneType);
              const style = getZoneCardStyle(cab.zoneType, zoneMeta?.color);
              const visibleBoxes = query ? (cab.boxes || []).filter(matchesBox) : cab.boxes || [];
              const visibleItems = query ? (cab.items || []).filter(matchesItem) : cab.items || [];
              const totalBoxCount = visibleBoxes.length;
              const totalBoxPieces = visibleBoxes.reduce((sum, b) => sum + (b.items?.length || 0), 0);
              const totalHubPieces = visibleItems.length;
              const isExpanded = query ? true : Boolean(expandedCabinets[cab.id]);

              let summaryText = 'Lemari kosong';
              if (totalBoxCount > 0 && totalHubPieces > 0) {
                summaryText = `${totalBoxCount} Box (${totalBoxPieces.toLocaleString('id-ID')} keping) • ${totalHubPieces.toLocaleString('id-ID')} keping RFID`;
              } else if (totalBoxCount > 0) {
                summaryText = `${totalBoxCount} Box (${totalBoxPieces.toLocaleString('id-ID')} keping)`;
              } else if (totalHubPieces > 0) {
                summaryText = `${totalHubPieces.toLocaleString('id-ID')} keping RFID`;
              }

              return (
                <div key={cab.id} style={style.cardStyle} className={`rounded-2xl border p-4 space-y-3 text-xs ${style.card}`}>
                  <div className="flex items-start justify-between gap-2 border-b border-slate-200/80 pb-2">
                    <div className="min-w-0">
                      <div style={style.titleStyle} className={`font-bold text-sm truncate ${style.title}`}>{cab.name}</div>
                      <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                        {cab.code} ({cab.locationCode10}) • QR: {cab.qrCode}
                      </div>
                    </div>
                    <span style={style.badgeStyle} className={`px-2 py-0.5 rounded-full font-bold text-[10px] shrink-0 ${style.badge}`}>
                      WH {cab.warehouseCode} • Zona {cab.zoneType}{zoneMeta ? ` (${zoneMeta.name})` : ''}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white/80 border border-slate-200 text-[11px] text-slate-700">
                    <span className="font-semibold text-slate-900">Aturan Isi: </span>
                    <span>{formatAllowedRules(cab.allowedRules, products)}</span>
                  </div>

                  <div className="flex items-stretch gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedCabinets((prev) => ({ ...prev, [cab.id]: !prev[cab.id] }))}
                      className="flex-1 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-left transition"
                    >
                      <span className="font-semibold text-slate-800">{summaryText}</span>
                      {(totalBoxCount > 0 || totalHubPieces > 0) && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 shrink-0">
                          {isExpanded ? (
                            <>
                              Tutup <ChevronUp className="w-3.5 h-3.5" />
                            </>
                          ) : (
                            <>
                              Lihat Isi <ChevronDown className="w-3.5 h-3.5" />
                            </>
                          )}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCabinet3DId(cab.id)}
                      title="Buka Visualisasi Lemari 3D"
                      className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold inline-flex items-center gap-1.5 shrink-0 transition"
                    >
                      <Box className="w-3.5 h-3.5" /> 3D
                    </button>
                  </div>

                  {isExpanded && (totalBoxCount > 0 || totalHubPieces > 0) && (() => {
                    const cabLevels = Number(cab.levels || cab.masterCabinet?.levels) || 4;
                    const cabCols = Array.isArray(cab.binCols) && cab.binCols.length ? cab.binCols : (cab.masterCabinet?.binCols || ['A', 'B', 'C', 'D']);
                    const cabRows = Array.isArray(cab.binRows) && cab.binRows.length ? cab.binRows : (cab.masterCabinet?.binRows || [1, 2]);
                    const cabLevelConfigs = Array.isArray(cab.masterCabinet?.levelConfigs) ? cab.masterCabinet.levelConfigs : [];
                    return (
                      <div className="space-y-2.5">
                        <div className="p-2.5 rounded-xl bg-white/90 border border-slate-200 space-y-2">
                          <div className="flex items-center justify-between text-[10px] font-bold text-slate-600 uppercase">
                            <span>Denah Rak &amp; Sekat ({cabCols[0]}-{cabCols[cabCols.length - 1]} × {cabRows[0]}-{cabRows[cabRows.length - 1]})</span>
                            <span>{cabLevels} Rak</span>
                          </div>
                          <div className="space-y-2">
                            {Array.from({ length: cabLevels }, (_, idx) => {
                              const lvl = idx + 1;
                              const lvlCfg = cabLevelConfigs.find((c) => Number(c.level) === lvl);
                              const isDouble = lvlCfg?.widthType === 'DOUBLE';
                              const lvlSize = lvlCfg?.sizeCategory || cab.sizeCategory || cab.masterCabinet?.sizeCategory || 'SEDANG';
                              const lvlBoxes = (cab.boxes || []).filter((b) => Number(b.level) === lvl);
                              const lvlHubItems = (cab.items || []).filter((it) => Number(it.level) === lvl);
                              return (
                                <div key={lvl} className="p-2 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5">
                                  <div className="flex items-center justify-between text-[10px]">
                                    <span className="font-bold text-slate-700 flex flex-wrap items-center gap-1">
                                      <span>Rak {lvl}</span>
                                      <span className={`px-1.5 py-0.5 rounded font-mono ${isDouble ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-200/70 text-slate-600'}`}>
                                        {isDouble ? 'Lebar Ganda 2x' : 'Standar 1x'}
                                      </span>
                                      <span className={`px-1.5 py-0.5 rounded font-mono font-bold ${
                                        lvlSize === 'KECIL' ? 'bg-sky-100 text-sky-800' : lvlSize === 'BESAR' ? 'bg-purple-100 text-purple-800' : 'bg-amber-100 text-amber-800'
                                      }`}>
                                        {lvlSize}
                                      </span>
                                    </span>
                                    <span className="font-mono text-slate-500">
                                      {lvlBoxes.length > 0 && lvlHubItems.length > 0
                                        ? `${lvlBoxes.length} box • ${lvlHubItems.length} pcs`
                                        : lvlHubItems.length > 0
                                        ? `${lvlHubItems.length} pcs RFID`
                                        : `${lvlBoxes.length} box`}
                                    </span>
                                  </div>
                                  <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${Math.max(1, cabCols.length)}, minmax(0, 1fr))` }}>
                                    {cabRows.map((row) =>
                                      cabCols.map((col) => {
                                        const binCode = `${col}${row}`;
                                        const slotBoxes = lvlBoxes.filter((b) => String(b.binCode || '').toUpperCase() === binCode);
                                        const slotItems = lvlHubItems.filter((it) => String(it.binCode || '').toUpperCase() === binCode);
                                        const firstBox = slotBoxes[0];
                                        const hasItems = slotItems.length > 0;
                                        const hasContent = Boolean(firstBox) || hasItems;
                                        const slotHighlighted =
                                          (firstBox && query && matchesBox(firstBox)) ||
                                          (hasItems && query && slotItems.some(matchesItem));
                                        const titleText = firstBox
                                          ? `Rak ${lvl} • Sekat ${binCode}: ${firstBox.boxCode} (${firstBox.items?.length || 0} keping)`
                                          : hasItems
                                          ? `Rak ${lvl} • Sekat ${binCode}: ${slotItems.length} keping (${slotItems.map((it) => it.id).join(', ')})`
                                          : `Rak ${lvl} • Sekat ${binCode}: Kosong`;
                                        return (
                                          <button
                                            key={binCode}
                                            type="button"
                                            disabled={!hasContent}
                                            onClick={() => hasContent && setSelectedBinDetail({ cabinet: cab, level: lvl, binCode, boxes: slotBoxes, items: slotItems })}
                                            title={titleText}
                                            className={`px-1 py-1 rounded border text-center font-mono text-[9px] leading-tight transition ${hasContent
                                              ? slotHighlighted
                                                ? 'bg-amber-100 border-amber-500 text-amber-950 font-bold cursor-pointer hover:ring-2 hover:ring-amber-400'
                                                : 'bg-[#808080] border-[#666666] text-white font-semibold cursor-pointer hover:ring-2 hover:ring-slate-400'
                                              : 'bg-white border-dashed border-slate-200 text-slate-400 cursor-default'
                                              }`}
                                          >
                                            <div>{binCode}</div>
                                            <div className="truncate text-[8px]">
                                              {firstBox
                                                ? `${firstBox.boxCode}${slotBoxes.length > 1 ? ` +${slotBoxes.length - 1}` : ''}`
                                                : hasItems
                                                ? `${slotItems.length} pcs`
                                                : '—'}
                                            </div>
                                          </button>
                                        );
                                      })
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        )}

        {selectedBinDetail && (() => {
          const { cabinet, level, binCode, boxes: slotBoxes, items: slotItems } = selectedBinDetail;
          const getBrandName = (code) => {
            const found = products.find((p) => String(p.code).toUpperCase() === String(code).toUpperCase());
            return found ? `${found.brandName || found.name} (${found.code})` : `Merk ${code}`;
          };
          const isItemMatch = (it) =>
            Boolean(
              query &&
                (String(it.id || '').toUpperCase().includes(query) ||
                  String(it.rfidTag || '').toUpperCase().includes(query))
            );
          return (
            <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 p-5 space-y-4 max-h-[88vh] overflow-y-auto text-xs">
                <div className="flex items-start justify-between gap-3 border-b pb-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Detail Isi Sekat — Rak {level} • {binCode}
                    </h2>
                    <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                      {cabinet.name} ({cabinet.code}) • WH {cabinet.warehouseCode} • Zona {cabinet.zoneType}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedBinDetail(null)}
                    className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {(slotBoxes || []).map((b) => {
                  const sealLabel = b.seals?.[0]?.sealCode || '-';
                  const boxMatch =
                    query &&
                    (String(b.boxCode || '').toUpperCase().includes(query) ||
                      String(sealLabel).toUpperCase().includes(query));
                  return (
                    <div key={b.id} className={`rounded-xl border overflow-hidden ${boxMatch ? 'border-amber-400 ring-2 ring-amber-300/40' : 'border-slate-200'}`}>
                      <div className="p-3 bg-slate-50 border-b flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-mono font-bold text-slate-900 text-sm">
                            {b.boxCode} • Segel: {sealLabel}
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            {b.ownershipType}{b.customer ? ` (${b.customer.name})` : ''} • {getBrandName(b.brandCode)} • {Number(b.weightGrams).toLocaleString('id-ID')} gram
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${BOX_STATUS_BADGE[b.status] || 'bg-slate-100 text-slate-700'}`}>
                          {b.status} • {(b.items || []).length} pcs
                        </span>
                      </div>
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50/70 text-slate-500 uppercase text-[10px] border-b">
                          <tr>
                            <th className="px-3 py-2">#</th>
                            <th className="px-3 py-2">Serial Number</th>
                            <th className="px-3 py-2">Merek</th>
                            <th className="px-3 py-2">Berat</th>
                            <th className="px-3 py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(b.items || []).map((it, idx) => {
                            const matched = isItemMatch(it);
                            return (
                              <tr key={it.id} className={matched ? 'bg-amber-100/90 font-semibold' : ''}>
                                <td className="px-3 py-2 font-mono text-slate-400">{idx + 1}</td>
                                <td className="px-3 py-2 font-mono font-bold text-slate-900">
                                  {it.id}
                                  {matched && (
                                    <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-400/50 text-amber-950 text-[9px] font-bold">
                                      Dicari
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2">{getBrandName(it.productCode)}</td>
                                <td className="px-3 py-2 font-mono">{Number(it.weight).toLocaleString('id-ID')} g</td>
                                <td className="px-3 py-2 font-mono text-[10px]">{it.currentStatus}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  );
                })}

                {(slotItems || []).length > 0 && (
                  <div className="rounded-xl border border-indigo-200 overflow-hidden">
                    <div className="p-3 bg-indigo-50 border-b border-indigo-200 flex items-center justify-between">
                      <div className="font-bold text-indigo-950">Keping Emas RFID IN_HUB</div>
                      <span className="px-2 py-0.5 rounded-full bg-white border border-indigo-200 font-mono text-[10px] font-bold text-indigo-800">
                        {slotItems.length} pcs
                      </span>
                    </div>
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] border-b">
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">Serial Number</th>
                          <th className="px-3 py-2">Merek</th>
                          <th className="px-3 py-2">Berat</th>
                          <th className="px-3 py-2">RFID EPC</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {slotItems.map((it, idx) => {
                          const matched = isItemMatch(it);
                          return (
                            <tr key={it.id} className={matched ? 'bg-amber-100/90 font-semibold' : ''}>
                              <td className="px-3 py-2 font-mono text-slate-400">{idx + 1}</td>
                              <td className="px-3 py-2 font-mono font-bold text-slate-900">
                                {it.id}
                                {matched && (
                                  <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-400/50 text-amber-950 text-[9px] font-bold">
                                    Dicari
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2">{getBrandName(it.productCode)}</td>
                              <td className="px-3 py-2 font-mono">{Number(it.weight).toLocaleString('id-ID')} g</td>
                              <td className="px-3 py-2 font-mono text-[10px] text-indigo-700">{it.rfidTag || '-'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {cabinet3DId && (() => {
          const active3DCab = filteredCabinets.find((c) => c.id === cabinet3DId) || cabinets.find((c) => c.id === cabinet3DId);
          if (!active3DCab) return null;
          const active3DZone = zoneTypes.find((z) => z.code === active3DCab.zoneType);
          return (
            <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
              <div className="bg-white w-full max-w-6xl rounded-2xl shadow-2xl border border-slate-200 p-4 sm:p-5 space-y-4 max-h-[94vh] overflow-y-auto">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <Box className="w-5 h-5 text-emerald-700" />
                        Visualisasi 3D — {active3DCab.name}
                      </h2>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 font-mono text-[11px] font-bold text-slate-700">
                        {active3DCab.code} • WH {active3DCab.warehouseCode} • Zona {active3DCab.zoneType}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Aturan Isi: {formatAllowedRules(active3DCab.allowedRules, products)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="min-w-[220px]">
                      <AppSelect
                        value={active3DCab.id}
                        onValueChange={(val) => setCabinet3DId(val)}
                        options={filteredCabinets.map((c) => ({
                          value: c.id,
                          label: `${c.code} — ${c.name}`,
                        }))}
                        placeholder="Ganti Lemari..."
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setCabinet3DId(null)}
                      className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <Cabinet3DViewer
                  cabinet={active3DCab}
                  zoneColor={active3DZone?.color}
                  searchQuery={searchQuery}
                />
              </div>
            </div>
          );
        })()}
      </div>
    </DashboardLayout >
  );
}
