'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { AppSelect } from '@/components/ui';
import { Grid, Search, ChevronDown, ChevronUp, X, RefreshCw, Loader2 } from 'lucide-react';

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

                  <button
                    type="button"
                    onClick={() => setExpandedCabinets((prev) => ({ ...prev, [cab.id]: !prev[cab.id] }))}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-left transition"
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
                              const lvlBoxes = (cab.boxes || []).filter((b) => Number(b.level) === lvl);
                              return (
                                <div key={lvl} className="p-2 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5">
                                  <div className="flex items-center justify-between text-[10px]">
                                    <span className="font-bold text-slate-700">
                                      Rak {lvl}{' '}
                                      <span className={`px-1.5 py-0.5 rounded font-mono ${isDouble ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-200/70 text-slate-600'}`}>
                                        {isDouble ? 'Lebar Ganda 2x' : 'Standar 1x'}
                                      </span>
                                    </span>
                                    <span className="font-mono text-slate-500">{lvlBoxes.length} box</span>
                                  </div>
                                  <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${Math.max(1, cabCols.length)}, minmax(0, 1fr))` }}>
                                    {cabRows.map((row) =>
                                      cabCols.map((col) => {
                                        const binCode = `${col}${row}`;
                                        const slotBoxes = lvlBoxes.filter((b) => String(b.binCode || '').toUpperCase() === binCode);
                                        const firstBox = slotBoxes[0];
                                        const slotHighlighted =
                                          firstBox &&
                                          query &&
                                          (matchesBox(firstBox));
                                        return (
                                          <div
                                            key={binCode}
                                            title={firstBox ? `Rak ${lvl} • Sekat ${binCode}: ${firstBox.boxCode} (${firstBox.items?.length || 0} keping)` : `Rak ${lvl} • Sekat ${binCode}: Kosong`}
                                            className={`px-1 py-1 rounded border text-center font-mono text-[9px] leading-tight ${firstBox
                                              ? slotHighlighted
                                                ? 'bg-amber-100 border-amber-500 text-amber-950 font-bold'
                                                : 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                                              : 'bg-white border-dashed border-slate-200 text-slate-400'
                                              }`}
                                          >
                                            <div>{binCode}</div>
                                            <div className="truncate text-[8px]">
                                              {firstBox ? `${firstBox.boxCode}${slotBoxes.length > 1 ? ` +${slotBoxes.length - 1}` : ''}` : '—'}
                                            </div>
                                          </div>
                                        );
                                      })
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {visibleBoxes.map((b) => {
                          const sealLabel = b.seals?.[0]?.sealCode || '-';
                          const boxHighlighted =
                            query &&
                            (String(b.boxCode || '').toUpperCase().includes(query) ||
                              String(sealLabel).toUpperCase().includes(query));
                          return (
                            <div
                              key={b.id}
                              className={`p-2.5 rounded-xl bg-white border space-y-1.5 ${boxHighlighted ? 'border-emerald-500 ring-2 ring-emerald-500/20' : 'border-slate-200'
                                }`}
                            >
                              <div className="flex items-center justify-between gap-2 font-mono font-bold text-slate-900">
                                <span>{b.boxCode} ({sealLabel})</span>
                                <div className="flex items-center gap-1.5">
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px]">
                                    L{b.level || '-'} • {b.binCode || '-'}
                                  </span>
                                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${BOX_STATUS_BADGE[b.status] || 'bg-slate-100 text-slate-700'}`}>
                                    {b.status}
                                  </span>
                                  <span>{b.items?.length || 0} pcs</span>
                                </div>
                              </div>
                              <div className="text-[10px] text-slate-600">
                                {b.ownershipType} {b.customer ? `(${b.customer.name})` : ''} • Merk {b.brandCode} {Number(b.weightGrams).toLocaleString('id-ID')}g
                              </div>
                              {(b.items || []).length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-1 border-t border-slate-100">
                                  {b.items.map((it) => {
                                    const snHighlighted = query && String(it.id || '').toUpperCase().includes(query);
                                    return (
                                      <span
                                        key={it.id}
                                        className={`px-1.5 py-0.5 rounded border font-mono text-[10px] ${snHighlighted
                                          ? 'bg-amber-100 border-amber-400 text-amber-950 font-bold'
                                          : 'bg-slate-50 border-slate-200 text-slate-800'
                                          }`}
                                      >
                                        {it.id}
                                      </span>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {visibleItems.length > 0 && (
                          <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200">
                            <div className="font-bold text-indigo-900">{visibleItems.length} keping RFID IN_HUB</div>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {visibleItems.map((it) => (
                                <span key={it.id} className="px-1.5 py-0.5 rounded bg-white border font-mono text-[10px]">
                                  {it.id}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout >
  );
}
