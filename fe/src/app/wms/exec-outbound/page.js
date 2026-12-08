'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { AppSelect } from '@/components/ui';
import WoDetailPanel from '@/components/wo/WoDetailPanel';
import { Truck, Printer, X, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';

export default function WmsExecOutboundPage() {
  const { user, outletCode, warehouseCode } = useAuth();
  const isHubContext = user?.location?.type === 'HUB' || String(outletCode || '').includes('HUB');
  const activeHubWh = warehouseCode && warehouseCode !== '10' ? warehouseCode : '20';

  const [tab, setTab] = useState(isHubContext ? 'HUB' : 'TRF'); // TRF | HUB | SLS_WDR | SJ
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [wos, setWos] = useState([]);
  const [master, setMaster] = useState({ cabinets: [], seals: [], rfidTags: [], locations: [] });
  const [sjList, setSjList] = useState([]);
  const [previewSj, setPreviewSj] = useState(null);

  const [trfForm, setTrfForm] = useState({
    woNumber: '',
    targetWhCode: '20',
    oldSealCode: '',
    remainingNewSealCode: '',
    shippingSeal: 'SHIP-01',
    estimatedArrivalAt: '',
  });
  const [trfPairs, setTrfPairs] = useState([]); // [{ serialNumber, rfidEpc }]
  const [hubRcvWo, setHubRcvWo] = useState('');
  const [hubPtwWo, setHubPtwWo] = useState('');
  const [hubOutWo, setHubOutWo] = useState('');
  const [hubCab, setHubCab] = useState('');
  const [hubLevel, setHubLevel] = useState('');
  const [hubBinCode, setHubBinCode] = useState('');
  const [hubEpcs, setHubEpcs] = useState('');

  const syncTrfFromWo = (woObj) => {
    if (!woObj) return;
    const pl = woObj.payload || {};
    setTrfForm((p) => ({
      ...p,
      woNumber: woObj.woNumber,
      targetWhCode: pl.targetWhCode || p.targetWhCode || '20',
      oldSealCode: pl.sourceSealCode || '',
      remainingNewSealCode: '',
      estimatedArrivalAt: pl.estimatedArrivalAt ? String(pl.estimatedArrivalAt).slice(0, 10) : '',
    }));
    if (Array.isArray(pl.bindings) && pl.bindings.length > 0) {
      setTrfPairs(pl.bindings.map((b) => ({ serialNumber: b.serialNumber, rfidEpc: b.rfidEpc })));
    } else if (Array.isArray(pl.serialNumbers) && pl.serialNumbers.length > 0) {
      setTrfPairs(pl.serialNumbers.map((sn) => ({ serialNumber: sn, rfidEpc: '' })));
    } else {
      setTrfPairs([]);
    }
  };

  const getHubSlotOptions = (cabCode) => {
    const cab = (master.cabinets || []).find((c) => c.code === cabCode || c.qrCode === cabCode);
    const levels = Number(cab?.levels || cab?.masterCabinet?.levels) || 4;
    const cols = Array.isArray(cab?.binCols) && cab.binCols.length ? cab.binCols : (cab?.masterCabinet?.binCols || ['A', 'B', 'C', 'D']);
    const rows = Array.isArray(cab?.binRows) && cab.binRows.length ? cab.binRows : (cab?.masterCabinet?.binRows || [1, 2]);
    const levelOptions = Array.from({ length: levels }, (_, idx) => ({ value: String(idx + 1), label: `Level ${idx + 1}` }));
    const binOptions = [];
    rows.forEach((r) => {
      cols.forEach((col) => {
        const code = `${col}${r}`;
        binOptions.push({ value: code, label: `Bin ${code}` });
      });
    });
    return { levelOptions, binOptions };
  };

  const [slsWo, setSlsWo] = useState('');
  const [slsSeal, setSlsSeal] = useState('');
  const [slsSerials, setSlsSerials] = useState('');
  const [slsRemSeal, setSlsRemSeal] = useState('');
  const [wdrWo, setWdrWo] = useState('');
  const [wdrSeal, setWdrSeal] = useState('');
  const [wdrSerials, setWdrSerials] = useState('');
  const [wdrRemSeal, setWdrRemSeal] = useState('');

  const loadAll = async () => {
    try {
      const [wRes, mRes, sRes] = await Promise.all([
        apiClient.get('/wms/work-orders?status=RELEASED,IN_PROGRESS'),
        apiClient.get('/wms/master'),
        apiClient.get('/wms/delivery-notes'),
      ]);
      const list = wRes.data || [];
      setWos(list);
      setMaster(mRes.data || {});
      setSjList(sRes.data || []);

      const f = (t, wh) => list.find((w) => w.woType === t && (!wh || w.whCode === wh));
      if (f('WO_TRF')) {
        const current = list.find((w) => w.woType === 'WO_TRF' && w.woNumber === trfForm.woNumber) || f('WO_TRF');
        syncTrfFromWo(current);
      } else {
        setTrfForm((p) => ({ ...p, woNumber: '' }));
        setTrfPairs([]);
      }
      if (f('WO_RCV', activeHubWh)) {
        const w = f('WO_RCV', activeHubWh);
        setHubRcvWo(w.woNumber);
        if (w.payload?.rfidList) setHubEpcs(w.payload.rfidList.join('\n'));
      } else {
        setHubRcvWo('');
      }
      if (f('WO_PTW', activeHubWh)) {
        const w = f('WO_PTW', activeHubWh);
        setHubPtwWo(w.woNumber);
        if (w.payload?.epcList) setHubEpcs(w.payload.epcList.join('\n'));
      } else {
        setHubPtwWo('');
      }
      if (f('WO_OUT', activeHubWh)) setHubOutWo(f('WO_OUT', activeHubWh).woNumber);
      else setHubOutWo('');
      const firstHubCab = (mRes.data?.cabinets || []).find((c) => c.warehouseCode === activeHubWh);
      if (firstHubCab) setHubCab(firstHubCab.code);
      if (f('WO_SLS')) {
        const w = f('WO_SLS');
        setSlsWo(w.woNumber);
        if (w.payload?.serialNumbers) setSlsSerials(w.payload.serialNumbers.join('\n'));
      }
      if (f('WO_WDR')) setWdrWo(f('WO_WDR').woNumber);
    } catch {
      showToast.error('Gagal memuat data Outbound & Transisi');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outletCode]);

  const execPost = async (url, body, label = 'Memproses transaksi...') => {
    setBusyKey(url);
    try {
      const res = await apiClient.post(url, body, { loadingLabel: label });
      showToast.success(res.message);
      loadAll();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Eksekusi gagal');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Truck className="w-6 h-6 text-emerald-700" />
                Pengiriman &amp; Penjualan
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">Kirim stok ke Hub, penerimaan &amp; penyerahan di Hub, penjualan Vault, penarikan nasabah, dan Surat Jalan.</p>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setLoading(true);
                loadAll();
              }}
              className="px-3.5 py-2 rounded-xl border bg-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Memuat...' : 'Muat Ulang'}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'TRF', label: 'Transfer ke Hub' },
              { id: 'HUB', label: 'Operasional Hub' },
              { id: 'SLS_WDR', label: 'Penjualan & Penarikan' },
              { id: 'SJ', label: `Surat Jalan (${sjList.length})` },
            ].map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} className={`px-3 py-2 rounded-xl text-xs font-semibold ${tab === t.id ? 'bg-emerald-700 text-white' : 'bg-white border'}`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {tab === 'TRF' && (() => {
          const selectedTrfWo = wos.find((w) => w.woType === 'WO_TRF' && w.woNumber === trfForm.woNumber);
          const trfPl = selectedTrfWo?.payload || {};
          const isTagged = Boolean(trfPl.tagged);
          const availRfids = (master.rfidTags || []).filter((t) => t.status === 'AVAILABLE');
          const unusedSeals = (master.seals || []).filter((s) => s.status === 'UNUSED');
          const isPartialBox = Number(trfPl.sourceTotalPcs || 0) > trfPairs.length && trfPairs.length > 0;
          const usedEpcsInForm = new Set(trfPairs.map((p) => p.rfidEpc).filter(Boolean));

          const handleAutoAssignRfids = () => {
            if (trfPairs.length === 0) return showToast.error('Pilih WO-TRF terlebih dahulu');
            const pool = [...availRfids];
            let idx = 0;
            const next = trfPairs.map((p) => {
              if (p.rfidEpc) return p;
              while (idx < pool.length && usedEpcsInForm.has(pool[idx].epc)) idx += 1;
              if (idx < pool.length) {
                const picked = pool[idx].epc;
                usedEpcsInForm.add(picked);
                idx += 1;
                return { ...p, rfidEpc: picked };
              }
              return p;
            });
            setTrfPairs(next);
            showToast.success('Tag RFID tersedia berhasil dipasangkan otomatis');
          };

          return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <div className="bg-white p-5 rounded-2xl border space-y-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold">WO-TRF: Tagging RFID &amp; Kirim Stok Vault ke Hub</h2>
                {selectedTrfWo && (
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${isTagged ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                    {isTagged ? 'Tahap 1 Selesai • Siap Kirim Fisik' : 'Tahap 1: Menunggu Tagging RFID'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor WO Transfer</label>
                  <AppSelect
                    value={trfForm.woNumber}
                    onValueChange={(val) => {
                      const found = wos.find((w) => w.woType === 'WO_TRF' && w.woNumber === val);
                      if (found) syncTrfFromWo(found);
                      else setTrfForm({ ...trfForm, woNumber: val });
                    }}
                    options={wos.filter((w) => w.woType === 'WO_TRF').map((w) => ({
                      value: w.woNumber,
                      label: `${w.woNumber}${w.payload?.tagged ? ' [Siap Kirim]' : ''} (${w.payload?.sourceBoxCode || '-'} • ${w.qtyTarget} pcs)`,
                    }))}
                    placeholder="-- Pilih WO Transfer --"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Hub Tujuan (WH)</label>
                  <AppSelect
                    value={trfForm.targetWhCode}
                    onValueChange={(val) => setTrfForm({ ...trfForm, targetWhCode: val })}
                    options={(master.locations || [])
                      .filter((l) => l.type === 'HUB')
                      .map((l) => ({ value: l.warehouseCode, label: `${l.code} (WH ${l.warehouseCode}) — ${l.name}` }))}
                    placeholder="Pilih Hub tujuan..."
                  />
                </div>
              </div>

              {/* TAHAP 1: TAGGING RFID & UNSEAL DI VAULT */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!trfForm.woNumber) return showToast.error('Pilih WO-TRF aktif');
                  if (trfPairs.some((p) => !p.serialNumber || !p.rfidEpc)) {
                    return showToast.error('Lengkapi pasangan Tag RFID untuk setiap Serial Number');
                  }
                  execPost('/wms/exec/transfer-hub/tag', {
                    woNumber: trfForm.woNumber,
                    targetWhCode: trfForm.targetWhCode || '20',
                    oldSealCode: trfForm.oldSealCode || undefined,
                    remainingNewSealCode: trfForm.remainingNewSealCode || undefined,
                    bindings: trfPairs,
                  }, 'Menyimpan Tagging RFID & Unseal Box...');
                }}
                className={`p-3.5 rounded-xl border space-y-3 ${isTagged ? 'bg-emerald-50/40 border-emerald-200' : 'bg-slate-50 border-slate-200'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-slate-800">Tahap 1 — Tagging RFID &amp; Unseal Box di Vault</div>
                  {!isTagged && trfPairs.length > 0 && (
                    <button type="button" onClick={handleAutoAssignRfids} className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold text-[11px]">
                      Auto-Assign Tag RFID ({availRfids.length} tersedia)
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Segel Box Asal (Akan Di-VOID)</label>
                    <input
                      disabled={isTagged}
                      value={trfForm.oldSealCode}
                      onChange={(e) => setTrfForm({ ...trfForm, oldSealCode: e.target.value.toUpperCase() })}
                      placeholder="SEAL-0001 (opsional)"
                      className="w-full px-3 py-2 rounded-xl border font-mono bg-white disabled:bg-slate-100"
                    />
                  </div>
                  {isPartialBox && (
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Segel Baru Sisa Box Asal (Auto jika kosong)</label>
                      <AppSelect
                        isClearable
                        isDisabled={isTagged}
                        value={trfForm.remainingNewSealCode}
                        onValueChange={(val) => setTrfForm({ ...trfForm, remainingNewSealCode: val || '' })}
                        options={unusedSeals.map((s) => ({ value: s.sealCode, label: s.sealCode }))}
                        placeholder="Auto / Pilih Segel"
                      />
                    </div>
                  )}
                </div>

                {trfPairs.length > 0 ? (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {trfPairs.map((pair, idx) => (
                      <div key={pair.serialNumber} className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center bg-white p-2 rounded-xl border">
                        <div className="font-mono font-bold text-slate-800">
                          {idx + 1}. {pair.serialNumber}
                        </div>
                        <AppSelect
                          isDisabled={isTagged}
                          value={pair.rfidEpc}
                          onValueChange={(val) => {
                            setTrfPairs((prev) => prev.map((row, i) => (i === idx ? { ...row, rfidEpc: val } : row)));
                          }}
                          options={[
                            ...(pair.rfidEpc && !availRfids.some((t) => t.epc === pair.rfidEpc)
                              ? [{ value: pair.rfidEpc, label: `${pair.rfidEpc} (Terpasang)` }]
                              : []),
                            ...availRfids
                              .filter((t) => t.epc === pair.rfidEpc || !usedEpcsInForm.has(t.epc))
                              .slice(0, 100)
                              .map((t) => ({ value: t.epc, label: t.epc })),
                          ]}
                          placeholder="-- Pilih Tag RFID --"
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500 italic">Pilih WO-TRF untuk melihat daftar Serial Number yang akan di-tagging RFID.</div>
                )}

                <button
                  type="submit"
                  disabled={Boolean(busyKey) || isTagged || trfPairs.length === 0}
                  className="w-full py-2.5 rounded-xl bg-amber-600 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {busyKey === '/wms/exec/transfer-hub/tag' && <Loader2 className="w-4 h-4 animate-spin" />}
                  {isTagged ? 'Tagging RFID Sudah Tersimpan' : 'Tahap 1: Simpan Tagging RFID & Unseal Box'}
                </button>
              </form>

              {/* TAHAP 2: KIRIM FISIK & TERBIT SJ-TRF */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  execPost('/wms/exec/transfer-hub', {
                    woNumber: trfForm.woNumber,
                    targetWhCode: trfForm.targetWhCode || '20',
                    shippingSeal: trfForm.shippingSeal,
                    estimatedArrivalAt: trfForm.estimatedArrivalAt || undefined,
                  }, 'Mengirim fisik ke Hub & menerbitkan SJ-TRF...');
                }}
                className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/30 space-y-3"
              >
                <div className="font-bold text-emerald-900">Tahap 2 — Konfirmasi Kirim Fisik &amp; Terbit SJ-TRF</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Nomor Segel Pengiriman (Surat Jalan)</label>
                    <input
                      required
                      value={trfForm.shippingSeal}
                      onChange={(e) => setTrfForm({ ...trfForm, shippingSeal: e.target.value.toUpperCase() })}
                      placeholder="SHIP-01"
                      className="w-full px-3 py-2 rounded-xl border font-mono bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Tanggal Estimasi Tiba (Opsional)</label>
                    <input
                      type="date"
                      value={trfForm.estimatedArrivalAt}
                      onChange={(e) => setTrfForm({ ...trfForm, estimatedArrivalAt: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border font-mono bg-white"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={Boolean(busyKey) || !isTagged}
                  className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {busyKey === '/wms/exec/transfer-hub' && <Loader2 className="w-4 h-4 animate-spin" />}
                  {busyKey === '/wms/exec/transfer-hub' ? 'Mengirim ke Hub...' : 'Tahap 2: Kirim Fisik ke Hub & Terbit SJ-TRF'}
                </button>
              </form>
            </div>
            <WoDetailPanel
              wo={selectedTrfWo}
              title="Detail Work Order (WO-TRF)"
              emptyText="Pilih WO-TRF aktif untuk melihat detail barang yang akan dikirim ke Hub."
            />
          </div>
          );
        })()}

        {tab === 'HUB' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs items-start">
            <div className="space-y-4">
              <form onSubmit={(e) => { e.preventDefault(); execPost('/wms/exec/hub-receive', { woNumber: hubRcvWo, epcList: hubEpcs.split(/[\n,]+/) }); }} className="bg-white p-5 rounded-2xl border space-y-3">
                <h2 className="text-sm font-bold text-indigo-700">1. Penerimaan Hub (Scan RFID)</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor WO Penerimaan Hub</label>
                  <AppSelect
                    value={hubRcvWo}
                    onValueChange={(val) => {
                      setHubRcvWo(val);
                      const found = wos.find((w) => w.woType === 'WO_RCV' && w.whCode === activeHubWh && w.woNumber === val);
                      if (found?.payload?.rfidList) setHubEpcs(found.payload.rfidList.join('\n'));
                    }}
                    options={wos.filter((w) => w.woType === 'WO_RCV' && w.whCode === activeHubWh).map((w) => ({ value: w.woNumber, label: w.woNumber }))}
                    placeholder={`-- Pilih WO-RCV-${activeHubWh} --`}
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Daftar RFID EPC Terbaca (1 per baris)</label>
                  <textarea rows={4} required value={hubEpcs} onChange={(e) => setHubEpcs(e.target.value)} placeholder="E28011606000020A1B000001" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <button type="submit" disabled={Boolean(busyKey)} className="w-full py-2 rounded-xl bg-indigo-600 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                  {busyKey === '/wms/exec/hub-receive' && <Loader2 className="w-4 h-4 animate-spin" />}
                  {busyKey === '/wms/exec/hub-receive' ? 'Memproses...' : 'Konfirmasi Terima di Hub'}
                </button>
              </form>
              <WoDetailPanel compact wo={wos.find((w) => w.woType === 'WO_RCV' && w.whCode === activeHubWh && w.woNumber === hubRcvWo)} title={`Detail WO-RCV-${activeHubWh}`} emptyText={`Pilih WO-RCV-${activeHubWh} untuk melihat detail kiriman Hub.`} />
            </div>

            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  execPost('/wms/exec/putaway', {
                    woNumber: hubPtwWo,
                    cabinetQrOrCode: hubCab,
                    epcList: hubEpcs.split(/[\n,]+/),
                    level: hubLevel ? Number(hubLevel) : undefined,
                    binCode: hubBinCode || undefined,
                  });
                }}
                className="bg-white p-5 rounded-2xl border space-y-3"
              >
                <h2 className="text-sm font-bold text-emerald-700">2. Simpan ke Lemari Hub</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor WO Put-Away Hub</label>
                  <AppSelect
                    value={hubPtwWo}
                    onValueChange={(val) => {
                      setHubPtwWo(val);
                      const found = wos.find((w) => w.woType === 'WO_PTW' && w.whCode === activeHubWh && w.woNumber === val);
                      if (found?.payload?.epcList) setHubEpcs(found.payload.epcList.join('\n'));
                    }}
                    options={wos.filter((w) => w.woType === 'WO_PTW' && w.whCode === activeHubWh).map((w) => ({ value: w.woNumber, label: w.woNumber }))}
                    placeholder={`-- Pilih WO-PTW-${activeHubWh} --`}
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Lemari Hub Tujuan (WH {activeHubWh})</label>
                  <AppSelect
                    value={hubCab}
                    onValueChange={(val) => {
                      setHubCab(val);
                      setHubLevel('');
                      setHubBinCode('');
                    }}
                    options={(master.cabinets || []).filter((c) => c.warehouseCode === activeHubWh).map((c) => ({ value: c.code, label: `${c.code} — ${c.name}` }))}
                    placeholder="-- Pilih Lemari Hub --"
                  />
                </div>
                {(() => {
                  const { levelOptions, binOptions } = getHubSlotOptions(hubCab);
                  return (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Level Rak (Auto)</label>
                        <AppSelect
                          isClearable
                          value={hubLevel}
                          onValueChange={(val) => setHubLevel(val || '')}
                          options={levelOptions}
                          placeholder="Auto"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Bin X-Y (Auto)</label>
                        <AppSelect
                          isClearable
                          value={hubBinCode}
                          onValueChange={(val) => setHubBinCode(val || '')}
                          options={binOptions}
                          placeholder="Auto"
                        />
                      </div>
                    </div>
                  );
                })()}
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Daftar RFID EPC Disimpan (1 per baris)</label>
                  <textarea rows={4} required value={hubEpcs} onChange={(e) => setHubEpcs(e.target.value)} placeholder="E28011606000020A1B000001" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <button type="submit" disabled={Boolean(busyKey)} className="w-full py-2 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                  {busyKey === '/wms/exec/putaway' && <Loader2 className="w-4 h-4 animate-spin" />}
                  {busyKey === '/wms/exec/putaway' ? 'Menyimpan...' : 'Simpan ke Lemari Hub'}
                </button>
              </form>
              <WoDetailPanel compact wo={wos.find((w) => w.woType === 'WO_PTW' && w.whCode === activeHubWh && w.woNumber === hubPtwWo)} title={`Detail WO-PTW-${activeHubWh}`} emptyText={`Pilih WO-PTW-${activeHubWh} untuk melihat detail item put-away Hub.`} />
            </div>

            <div className="space-y-4">
              <form onSubmit={(e) => { e.preventDefault(); execPost('/wms/exec/hub-outbound', { woNumber: hubOutWo, epcList: hubEpcs.split(/[\n,]+/) }); }} className="bg-white p-5 rounded-2xl border space-y-3">
                <h2 className="text-sm font-bold text-rose-700">3. Penyerahan / Keluar Hub</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor WO Keluar Hub</label>
                  <AppSelect
                    value={hubOutWo}
                    onValueChange={(val) => setHubOutWo(val)}
                    options={wos.filter((w) => w.woType === 'WO_OUT' && w.whCode === activeHubWh).map((w) => ({ value: w.woNumber, label: w.woNumber }))}
                    placeholder={`-- Pilih WO-OUT-${activeHubWh} --`}
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Daftar RFID EPC Keluar (1 per baris)</label>
                  <textarea rows={4} required value={hubEpcs} onChange={(e) => setHubEpcs(e.target.value)} placeholder="E28011606000020A1B000001" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <button type="submit" disabled={Boolean(busyKey)} className="w-full py-2 rounded-xl bg-rose-600 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                  {busyKey === '/wms/exec/hub-outbound' && <Loader2 className="w-4 h-4 animate-spin" />}
                  {busyKey === '/wms/exec/hub-outbound' ? 'Memproses...' : 'Serahkan & Buat Surat Jalan'}
                </button>
              </form>
              <WoDetailPanel compact wo={wos.find((w) => w.woType === 'WO_OUT' && w.whCode === activeHubWh && w.woNumber === hubOutWo)} title={`Detail WO-OUT-${activeHubWh}`} emptyText={`Pilih WO-OUT-${activeHubWh} untuk melihat detail barang outbound Hub.`} />
            </div>
          </div>
        )}

        {tab === 'SLS_WDR' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs items-start">
            <div className="space-y-4">
              <form onSubmit={(e) => { e.preventDefault(); execPost('/wms/exec/vault-sale', { woNumber: slsWo, oldSealCode: slsSeal, releaseSerialNumbers: slsSerials.split(/[\n,]+/), remainingNewSealCode: slsRemSeal || undefined }); }} className="bg-white p-5 rounded-2xl border space-y-3">
                <h2 className="text-sm font-bold text-emerald-700">Penyerahan Penjualan Langsung Vault</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor WO Penjualan</label>
                  <AppSelect
                    value={slsWo}
                    onValueChange={(val) => setSlsWo(val)}
                    options={wos.filter((w) => w.woType === 'WO_SLS').map((w) => ({ value: w.woNumber, label: `${w.woNumber} (${w.rootDocRef})` }))}
                    placeholder="-- Pilih WO Penjualan --"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Segel Box Asal</label>
                  <input required value={slsSeal} onChange={(e) => setSlsSeal(e.target.value.toUpperCase())} placeholder="SEAL-0001" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Daftar Serial Number Terjual (1 per baris)</label>
                  <textarea rows={3} required value={slsSerials} onChange={(e) => setSlsSerials(e.target.value)} placeholder="SN-A500-0001" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Segel QR Baru Sisa Box (Wajib jika parsial)</label>
                  <input value={slsRemSeal} onChange={(e) => setSlsRemSeal(e.target.value.toUpperCase())} placeholder="SEAL-0003 (kosongkan jika habis)" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <button type="submit" disabled={Boolean(busyKey)} className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                  {busyKey === '/wms/exec/vault-sale' && <Loader2 className="w-4 h-4 animate-spin" />}
                  {busyKey === '/wms/exec/vault-sale' ? 'Memproses...' : 'Serahkan & Buat Surat Jalan'}
                </button>
              </form>
              <WoDetailPanel compact wo={wos.find((w) => w.woType === 'WO_SLS' && w.woNumber === slsWo)} title="Detail WO Penjualan" emptyText="Pilih WO penjualan aktif untuk melihat detail barang." />
            </div>

            <div className="space-y-4">
              <form onSubmit={(e) => { e.preventDefault(); execPost('/wms/exec/customer-withdraw', { woNumber: wdrWo, oldSealCode: wdrSeal, releaseSerialNumbers: wdrSerials.split(/[\n,]+/), remainingNewSealCode: wdrRemSeal || undefined }); }} className="bg-white p-5 rounded-2xl border space-y-3">
                <h2 className="text-sm font-bold text-purple-700">Penarikan Simpanan Nasabah</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor WO Penarikan</label>
                  <AppSelect
                    value={wdrWo}
                    onValueChange={(val) => setWdrWo(val)}
                    options={wos.filter((w) => w.woType === 'WO_WDR').map((w) => ({ value: w.woNumber, label: `${w.woNumber} (${w.rootDocRef})` }))}
                    placeholder="-- Pilih WO Penarikan --"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Segel Box Nasabah</label>
                  <input required value={wdrSeal} onChange={(e) => setWdrSeal(e.target.value.toUpperCase())} placeholder="SEAL-0010" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Daftar SN Ditarik (Kosongkan jika seluruh isi box)</label>
                  <textarea rows={3} value={wdrSerials} onChange={(e) => setWdrSerials(e.target.value)} placeholder="SN-CUST-0001" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Segel QR Baru Sisa Box (Wajib jika parsial)</label>
                  <input value={wdrRemSeal} onChange={(e) => setWdrRemSeal(e.target.value.toUpperCase())} placeholder="SEAL-0011 (kosongkan jika habis)" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <button type="submit" disabled={Boolean(busyKey)} className="w-full py-2.5 rounded-xl bg-purple-700 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                  {busyKey === '/wms/exec/customer-withdraw' && <Loader2 className="w-4 h-4 animate-spin" />}
                  {busyKey === '/wms/exec/customer-withdraw' ? 'Memproses...' : 'Serahkan ke Nasabah & Buat Surat Jalan'}
                </button>
              </form>
              <WoDetailPanel compact wo={wos.find((w) => w.woType === 'WO_WDR' && w.woNumber === wdrWo)} title="Detail WO Penarikan" emptyText="Pilih WO penarikan aktif untuk melihat detail titipan nasabah." />
            </div>
          </div>
        )}

        {tab === 'SJ' && (
          <div className="bg-white rounded-2xl border overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                <tr><th className="px-4 py-3">No. Surat Jalan</th><th className="px-4 py-3">WO / Sumber</th><th className="px-4 py-3">Asal → Tujuan</th><th className="px-4 py-3">Qty / Gram</th><th className="px-4 py-3">Estimasi Tiba</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Aksi</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sjList.map((sj) => {
                  const etaDate = sj.estimatedArrivalAt ? new Date(sj.estimatedArrivalAt) : null;
                  const isOverdue = etaDate && sj.status !== 'COMPLETED' && etaDate < new Date(new Date().toDateString());
                  return (
                  <tr key={sj.id}>
                    <td className="px-4 py-3 font-mono font-bold text-emerald-700">{sj.sjNumber}</td>
                    <td className="px-4 py-3 font-mono">{sj.woNumber}</td>
                    <td className="px-4 py-3">{sj.origin} → {sj.destination}</td>
                    <td className="px-4 py-3 font-bold">{sj.qty} keping / {sj.totalGrams} g</td>
                    <td className="px-4 py-3 font-mono">
                      {etaDate ? (
                        <div className="flex flex-wrap items-center gap-1">
                          <span>{etaDate.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                          {isOverdue && <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">Lewat</span>}
                        </div>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${sj.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                        {sj.status === 'COMPLETED' ? 'Selesai Diambil' : 'Menunggu Diambil'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {sj.status !== 'COMPLETED' && (
                          <button
                            type="button"
                            disabled={Boolean(busyKey)}
                            onClick={() => execPost(`/wms/delivery-notes/${sj.id}/complete`, {})}
                            className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-semibold inline-flex items-center gap-1 disabled:opacity-60"
                          >
                            {busyKey === `/wms/delivery-notes/${sj.id}/complete` ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                            {busyKey === `/wms/delivery-notes/${sj.id}/complete` ? 'Memproses...' : 'Selesai Diambil'}
                          </button>
                        )}
                        <button onClick={() => setPreviewSj(sj)} className="px-2.5 py-1 rounded-lg border font-semibold inline-flex items-center gap-1"><Printer className="w-3 h-3" /> Cetak SJ</button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {previewSj && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 text-xs">
              <div className="flex justify-between items-center border-b pb-3">
                <div>
                  <div className="text-[10px] font-bold text-slate-400">PT PEGADAIAN (PERSERO) • SURAT JALAN RESMI</div>
                  <div className="text-base font-bold font-mono text-emerald-700">{previewSj.sjNumber}</div>
                </div>
                <button onClick={() => setPreviewSj(null)}><X className="w-4 h-4" /></button>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border space-y-1">
                <div><b>No. WO:</b> <span className="font-mono">{previewSj.woNumber}</span> | <b>Sumber:</b> {previewSj.rootDocRef || '-'}</div>
                <div><b>Asal → Tujuan:</b> {previewSj.origin} → {previewSj.destination}</div>
                <div><b>Segel Kirim:</b> <span className="font-mono">{previewSj.shippingSeal || '-'}</span></div>
                <div><b>Total Emas:</b> Merk {previewSj.brandCode} ({previewSj.weightGrams}g) × {previewSj.qty} pcs = <b>{previewSj.totalGrams} gram</b></div>
                <div><b>Daftar SN:</b> <span className="font-mono">{previewSj.serialList?.join(', ')}</span></div>
                {previewSj.rfidList?.length > 0 && <div><b>RFID EPC:</b> <span className="font-mono">{previewSj.rfidList.join(', ')}</span></div>}
              </div>
              <div className="grid grid-cols-2 gap-4 pt-4 text-center text-[11px]">
                <div className="border-t pt-2">Petugas Penyerah ({previewSj.issuedBy})</div>
                <div className="border-t pt-2">Penerima ({previewSj.receiverName || '..................'})</div>
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={() => window.print()} className="px-4 py-2 rounded-xl bg-slate-900 text-white font-semibold">Cetak PDF</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
