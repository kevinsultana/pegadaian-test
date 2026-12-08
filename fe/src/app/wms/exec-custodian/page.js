'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast, confirmAction } from '@/lib/alerts';
import { AppSelect } from '@/components/ui';
import WoDetailPanel from '@/components/wo/WoDetailPanel';
import { getOfflineQueue, enqueueOfflineTx, clearOfflineQueue } from '@/lib/offlineQueue';
import { Layers, Wifi, WifiOff, RefreshCw } from 'lucide-react';

export default function WmsExecCustodianPage() {
  const { scannerId, outletCode, warehouseCode } = useAuth();
  const activeWh = warehouseCode || '10';
  const [tab, setTab] = useState('PTW'); // PTW | TOP | MOV
  const [offlineMode, setOfflineMode] = useState(false);
  const [queue, setQueue] = useState([]);
  const [wos, setWos] = useState([]);
  const [cabinets, setCabinets] = useState([]);
  const [boxes, setBoxes] = useState([]);
  const [seals, setSeals] = useState([]);

  const [ptwForm, setPtwForm] = useState({ woNumber: '', cabinetQrOrCode: '10V1A01', sealCode: '', level: '', binCode: '' });
  const [topForm, setTopForm] = useState({ woNumber: '', oldSealCode: '', newSealCode: '', addedText: '' });
  const [movForm, setMovForm] = useState({
    woNumber: '',
    mode: 'FULL',
    sealCode: '',
    destCabinetQrOrCode: '10V1A02',
    moveText: '',
    targetType: 'NEW_BOX',
    targetBoxCode: 'BOX-02',
    targetSealCode: '',
    remainingNewSealCode: '',
    level: '',
    binCode: '',
  });

  const getCabinetSlotOptions = (cabCode) => {
    const cab = cabinets.find((c) => c.code === cabCode || c.qrCode === cabCode);
    const levels = Number(cab?.levels || cab?.masterCabinet?.levels) || 4;
    const cols = Array.isArray(cab?.binCols) && cab.binCols.length ? cab.binCols : (cab?.masterCabinet?.binCols || ['A', 'B', 'C', 'D']);
    const rows = Array.isArray(cab?.binRows) && cab.binRows.length ? cab.binRows : (cab?.masterCabinet?.binRows || [1, 2]);
    const levelOptions = Array.from({ length: levels }, (_, idx) => ({
      value: String(idx + 1),
      label: `Level ${idx + 1}`,
    }));
    const binOptions = [];
    rows.forEach((r) => {
      cols.forEach((col) => {
        const code = `${col}${r}`;
        binOptions.push({ value: code, label: `Bin ${code}` });
      });
    });
    return { levelOptions, binOptions };
  };

  const syncMovFromWo = (woObj) => {
    if (!woObj) return;
    const pl = woObj.payload || {};
    setMovForm((prev) => ({
      ...prev,
      woNumber: woObj.woNumber,
      mode: pl.moveMode || 'FULL',
      sealCode: pl.sourceSealCode || prev.sealCode,
      destCabinetQrOrCode: pl.destCabinetCode || woObj.targetCabinetCode || prev.destCabinetQrOrCode,
      moveText: Array.isArray(pl.moveSerialNumbers) ? pl.moveSerialNumbers.join('\n') : prev.moveText,
      targetType: pl.targetType === 'EXISTING_BOX' ? 'EXISTING_BOX' : 'NEW_BOX',
      targetBoxCode: pl.targetBoxCode || prev.targetBoxCode,
      targetSealCode: '',
      remainingNewSealCode: '',
      level: pl.level ? String(pl.level) : '',
      binCode: pl.binCode || '',
    }));
  };

  const loadData = async () => {
    setQueue(getOfflineQueue());
    try {
      const [wRes, mRes] = await Promise.all([apiClient.get('/wms/work-orders?status=RELEASED'), apiClient.get('/wms/master')]);
      const list = wRes.data || [];
      setWos(list);
      setCabinets((mRes.data?.cabinets || []).filter((c) => c.warehouseCode === activeWh));
      setBoxes(mRes.data?.boxes || []);
      setSeals(mRes.data?.seals || []);
      const firstPtw = list.find((w) => w.woType === 'WO_PTW' && w.whCode === activeWh);
      if (firstPtw) {
        setPtwForm((p) => ({ ...p, woNumber: firstPtw.woNumber, sealCode: firstPtw.payload?.sealCode || p.sealCode }));
      }
      const firstTop = list.find((w) => w.woType === 'WO_TOP');
      if (firstTop) setTopForm((p) => ({ ...p, woNumber: firstTop.woNumber }));
      const firstMov = list.find((w) => w.woType === 'WO_MOV');
      if (firstMov) syncMovFromWo(firstMov);
    } catch {
      showToast.error('Gagal memuat data Custodian');
    }
  };

  useEffect(() => {
    loadData();
  }, [outletCode]);

  const handleSyncOffline = async () => {
    const q = getOfflineQueue();
    if (q.length === 0) return showToast.error('Antrian offline kosong');
    try {
      const res = await apiClient.post('/wms/sync/offline-queue', { queue: q });
      clearOfflineQueue();
      setQueue([]);
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal sinkronisasi offline');
    }
  };

  const handlePutaway = async (e) => {
    e.preventDefault();
    if (offlineMode) {
      enqueueOfflineTx('PUTAWAY', ptwForm, scannerId);
      setQueue(getOfflineQueue());
      showToast.success('Mode Offline Vault: Transaksi Put-Away disimpan ke Antrian Lokal (SQLite/Storage)');
      return;
    }
    try {
      const res = await apiClient.post('/wms/exec/putaway', {
        ...ptwForm,
        level: ptwForm.level ? Number(ptwForm.level) : undefined,
        binCode: ptwForm.binCode || undefined,
      });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Put-Away ditolak');
    }
  };

  const handleTopup = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/wms/exec/topup', {
        ...topForm,
        addedSerialNumbers: topForm.addedText.split(/[\n,]+/),
      });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Top-Up gagal');
    }
  };

  const handleMove = async (e) => {
    e.preventDefault();
    const moveSerialNumbers = movForm.moveText.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
    const payload = {
      ...movForm,
      moveSerialNumbers,
      level: movForm.level ? Number(movForm.level) : undefined,
      binCode: movForm.binCode || undefined,
    };

    if (movForm.mode === 'PARTIAL') {
      const selectedWo = wos.find((w) => w.woType === 'WO_MOV' && w.woNumber === movForm.woNumber);
      const pl = selectedWo?.payload || {};
      const srcCode = pl.sourceBoxCode || 'Box Asal';
      const srcBefore = Number(pl.sourceTotalPcs || moveSerialNumbers.length);
      const srcAfter = Math.max(0, srcBefore - moveSerialNumbers.length);
      const tgtBefore = Number(pl.targetBeforePcs || 0);
      const tgtAfter = tgtBefore + moveSerialNumbers.length;

      const msg =
        movForm.targetType === 'EXISTING_BOX'
          ? `Segel ${movForm.sealCode} (${srcCode}) dan segel lama ${pl.targetOldSealCode || movForm.targetBoxCode} akan dirusak (VOID).\n\nPerubahan isi:\n• ${srcCode}: ${srcBefore} pcs → ${srcAfter} pcs${srcAfter === 0 ? ' (Box kosong & dilepas dari lemari)' : ''}\n• ${movForm.targetBoxCode}: ${tgtBefore} pcs → ${tgtAfter} pcs (Disegel baru otomatis)`
          : `Segel ${movForm.sealCode} (${srcCode}) akan dirusak (VOID).\n\nPerubahan isi:\n• ${srcCode}: ${srcBefore} pcs → ${srcAfter} pcs${srcAfter === 0 ? ' (Box kosong & dilepas dari lemari)' : ''}\n• ${movForm.targetBoxCode}: ${moveSerialNumbers.length} pcs di lemari ${movForm.destCabinetQrOrCode}`;

      const ok = await confirmAction('Konfirmasi Rusak Segel & Perubahan Isi Box', msg, 'Ya, Rusak Segel & Mutasi');
      if (!ok) return;
    }

    if (offlineMode) {
      enqueueOfflineTx('MOVE', payload, scannerId);
      setQueue(getOfflineQueue());
      showToast.success('Mode Offline Vault: Transaksi Mutasi disimpan ke Antrian Lokal');
      return;
    }
    try {
      const res = await apiClient.post('/wms/exec/move', payload);
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Mutasi gagal');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-6 h-6 text-emerald-700" />
              Penyimpanan &amp; Mutasi Vault
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">Put-away box bersegel, tambah isi box, dan mutasi antar-lemari (mendukung mode offline).</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setOfflineMode(!offlineMode)}
              className={`px-3 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 border ${offlineMode ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-emerald-700 border-emerald-300'}`}
            >
              {offlineMode ? <WifiOff className="w-4 h-4" /> : <Wifi className="w-4 h-4" />}
              {offlineMode ? 'Mode Offline Vault AKTIF' : 'Mode Online'}
            </button>
            {queue.length > 0 && (
              <button type="button" onClick={handleSyncOffline} className="px-3 py-2 rounded-xl bg-indigo-600 text-white font-bold inline-flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5" /> Sync FIFO ({queue.length})
              </button>
            )}
          </div>
        </div>

        <div className="flex gap-2">
          {[
            { id: 'PTW', label: 'Simpan Box' },
            { id: 'TOP', label: 'Tambah Isi Box' },
            { id: 'MOV', label: 'Mutasi Lemari' },
          ].map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${tab === t.id ? 'bg-emerald-700 text-white' : 'bg-white border'}`}>
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'PTW' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <form onSubmit={handlePutaway} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
              <h2 className="text-sm font-bold">WO-PTW: Put-Away Box Bersegel ke Lemari Vault</h2>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Nomor Perintah Put-Away (WO-PTW Aktif)</label>
                <AppSelect
                  value={ptwForm.woNumber}
                  onValueChange={(val) => setPtwForm({ ...ptwForm, woNumber: val })}
                  options={wos.filter((w) => w.woType === 'WO_PTW' && w.whCode === activeWh).map((w) => ({ value: w.woNumber, label: `${w.woNumber} (${w.payload?.boxCode || '-'})` }))}
                  placeholder="-- Pilih WO-PTW Vault --"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Scan QR / Pilih Lemari Tujuan</label>
                <AppSelect
                  value={ptwForm.cabinetQrOrCode}
                  onValueChange={(val) => setPtwForm({ ...ptwForm, cabinetQrOrCode: val, level: '', binCode: '' })}
                  options={cabinets.map((c) => ({ value: c.code, label: `${c.code} (${c.qrCode})` }))}
                  placeholder="-- Pilih Lemari --"
                />
              </div>
              {(() => {
                const { levelOptions, binOptions } = getCabinetSlotOptions(ptwForm.cabinetQrOrCode);
                return (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Level Rak (Opsional / Auto)</label>
                      <AppSelect
                        isClearable
                        value={ptwForm.level}
                        onValueChange={(val) => setPtwForm({ ...ptwForm, level: val || '' })}
                        options={levelOptions}
                        placeholder="Auto"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Bin X-Y (Opsional / Auto)</label>
                      <AppSelect
                        isClearable
                        value={ptwForm.binCode}
                        onValueChange={(val) => setPtwForm({ ...ptwForm, binCode: val || '' })}
                        options={binOptions}
                        placeholder="Auto"
                      />
                    </div>
                  </div>
                );
              })()}
              <div>
                <label className="block font-medium text-slate-600 mb-1">Scan QR Segel Box</label>
                <input required value={ptwForm.sealCode} onChange={(e) => setPtwForm({ ...ptwForm, sealCode: e.target.value.toUpperCase() })} placeholder="SEAL-0001" className="w-full px-3 py-2 rounded-xl border font-mono" />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">
                {offlineMode ? 'Simpan ke Antrian Offline' : 'Simpan Box ke Lemari'}
              </button>
            </form>
            <WoDetailPanel
              wo={wos.find((w) => w.woType === 'WO_PTW' && w.whCode === activeWh && w.woNumber === ptwForm.woNumber)}
              title="Detail Work Order (WO-PTW)"
              emptyText="Pilih WO-PTW aktif untuk melihat detail box, segel, dan barang yang akan disimpan."
            />
          </div>
        )}

        {tab === 'TOP' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <form onSubmit={handleTopup} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
              <h2 className="text-sm font-bold">WO-TOP: Top-Up Box Eksisting (Unseal VOID → Re-Seal Baru)</h2>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Nomor Perintah Top-Up (WO-TOP Aktif)</label>
                <AppSelect
                  value={topForm.woNumber}
                  onValueChange={(val) => setTopForm({ ...topForm, woNumber: val })}
                  options={wos.filter((w) => w.woType === 'WO_TOP').map((w) => ({ value: w.woNumber, label: w.woNumber }))}
                  placeholder="-- Pilih WO-TOP Aktif --"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Scan Segel Lama Aktif (Akan Di-VOID)</label>
                <AppSelect
                  value={topForm.oldSealCode}
                  onValueChange={(val) => setTopForm({ ...topForm, oldSealCode: val })}
                  options={seals.filter((s) => s.status === 'ACTIVE').map((s) => ({ value: s.sealCode, label: s.sealCode }))}
                  placeholder="-- Pilih Segel Lama Aktif --"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Daftar Serial Number Tambahan (1 per baris)</label>
                <textarea rows={3} required value={topForm.addedText} onChange={(e) => setTopForm({ ...topForm, addedText: e.target.value })} placeholder="SN-A500-0006" className="w-full px-3 py-2 rounded-xl border font-mono" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Scan Segel QR Baru (UNUSED)</label>
                <AppSelect
                  value={topForm.newSealCode}
                  onValueChange={(val) => setTopForm({ ...topForm, newSealCode: val })}
                  options={seals.filter((s) => s.status === 'UNUSED').map((s) => ({ value: s.sealCode, label: s.sealCode }))}
                  placeholder="-- Pilih Segel Baru --"
                />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-amber-600 text-white font-bold">Unseal Segel Lama &amp; Aktivasi Segel Baru</button>
            </form>
            <WoDetailPanel
              wo={wos.find((w) => w.woType === 'WO_TOP' && w.woNumber === topForm.woNumber)}
              title="Detail Work Order (WO-TOP)"
              emptyText="Pilih WO-TOP aktif untuk melihat detail target penambahan isi box."
            />
          </div>
        )}

        {tab === 'MOV' && (() => {
          const selectedMovWo = wos.find((w) => w.woType === 'WO_MOV' && w.woNumber === movForm.woNumber);
          const movPl = selectedMovWo?.payload || {};
          const movedCount = movForm.moveText.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean).length;
          const srcBefore = Number(movPl.sourceTotalPcs || movedCount);
          const srcAfter = Math.max(0, srcBefore - movedCount);
          const tgtBefore = Number(movPl.targetBeforePcs || 0);
          const tgtAfter = tgtBefore + movedCount;

          return (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <form onSubmit={handleMove} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                <h2 className="text-sm font-bold">WO-MOV: Mutasi Antar-Lemari (Penuh / Per Keping)</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor Perintah Mutasi (WO-MOV Aktif)</label>
                  <AppSelect
                    value={movForm.woNumber}
                    onValueChange={(val) => {
                      const found = wos.find((w) => w.woType === 'WO_MOV' && w.woNumber === val);
                      if (found) syncMovFromWo(found);
                      else setMovForm({ ...movForm, woNumber: val });
                    }}
                    options={wos.filter((w) => w.woType === 'WO_MOV').map((w) => ({ value: w.woNumber, label: `${w.woNumber} (${w.payload?.sourceBoxCode || '-'} → ${w.payload?.targetBoxCode || w.targetCabinetCode || '-'})` }))}
                    placeholder="-- Pilih WO-MOV Aktif --"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Metode Mutasi</label>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setMovForm({ ...movForm, mode: 'FULL' })} className={`flex-1 py-2 rounded-xl border font-bold ${movForm.mode === 'FULL' ? 'bg-sky-600 text-white' : ''}`}>Penuh (Tanpa Rusak Segel)</button>
                    <button type="button" onClick={() => setMovForm({ ...movForm, mode: 'PARTIAL' })} className={`flex-1 py-2 rounded-xl border font-bold ${movForm.mode === 'PARTIAL' ? 'bg-amber-600 text-white' : ''}`}>Per Keping / Gabung Box</button>
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Segel QR Box Sumber (Akan Di-VOID jika Per Keping)</label>
                  <AppSelect
                    value={movForm.sealCode}
                    onValueChange={(val) => setMovForm({ ...movForm, sealCode: val })}
                    options={seals.filter((s) => s.status === 'ACTIVE').map((s) => ({ value: s.sealCode, label: s.sealCode }))}
                    placeholder="-- Pilih Segel Box Aktif --"
                  />
                </div>
                {movForm.mode === 'PARTIAL' && (
                  <>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Tujuan Pengemasan</label>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setMovForm({ ...movForm, targetType: 'EXISTING_BOX' })} className={`flex-1 py-1.5 rounded-xl border font-semibold ${movForm.targetType === 'EXISTING_BOX' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white'}`}>Gabung Box Eksisting</button>
                        <button type="button" onClick={() => setMovForm({ ...movForm, targetType: 'NEW_BOX' })} className={`flex-1 py-1.5 rounded-xl border font-semibold ${movForm.targetType === 'NEW_BOX' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white'}`}>Box Baru / Pakai Ulang</button>
                      </div>
                    </div>
                    {movForm.targetType === 'NEW_BOX' && (
                      <div className="space-y-2">
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Lemari Tujuan Mutasi</label>
                          <AppSelect
                            value={movForm.destCabinetQrOrCode}
                            onValueChange={(val) => setMovForm({ ...movForm, destCabinetQrOrCode: val, level: '', binCode: '' })}
                            options={cabinets.map((c) => ({ value: c.code, label: `${c.code} — ${c.name}` }))}
                            placeholder="-- Pilih Lemari --"
                          />
                        </div>
                        {(() => {
                          const { levelOptions, binOptions } = getCabinetSlotOptions(movForm.destCabinetQrOrCode);
                          return (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block font-medium text-slate-600 mb-1">Level Tujuan (Auto)</label>
                                <AppSelect
                                  isClearable
                                  value={movForm.level}
                                  onValueChange={(val) => setMovForm({ ...movForm, level: val || '' })}
                                  options={levelOptions}
                                  placeholder="Auto"
                                />
                              </div>
                              <div>
                                <label className="block font-medium text-slate-600 mb-1">Bin X-Y Tujuan (Auto)</label>
                                <AppSelect
                                  isClearable
                                  value={movForm.binCode}
                                  onValueChange={(val) => setMovForm({ ...movForm, binCode: val || '' })}
                                  options={binOptions}
                                  placeholder="Auto"
                                />
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Daftar Serial Number yang Dipindah (1 per baris)</label>
                      <textarea rows={2} value={movForm.moveText} onChange={(e) => setMovForm({ ...movForm, moveText: e.target.value })} placeholder="SN-A500-0001" className="w-full px-3 py-2 rounded-xl border font-mono" />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Kode Box Tujuan</label>
                        {movForm.targetType === 'NEW_BOX' ? (
                          <AppSelect
                            value={movForm.targetBoxCode}
                            onValueChange={(val) => setMovForm({ ...movForm, targetBoxCode: val })}
                            options={boxes.filter((b) => b.status === 'EMPTY').map((b) => ({ value: b.boxCode, label: b.boxCode }))}
                            placeholder="-- Pilih Box Kosong --"
                          />
                        ) : (
                          <input readOnly value={movForm.targetBoxCode} className="w-full px-2 py-2 rounded-xl border bg-slate-50 font-mono" />
                        )}
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Segel Baru Box Tujuan</label>
                        <AppSelect
                          isClearable
                          value={movForm.targetSealCode}
                          onValueChange={(val) => setMovForm({ ...movForm, targetSealCode: val })}
                          options={seals.filter((s) => s.status === 'UNUSED').map((s) => ({ value: s.sealCode, label: s.sealCode }))}
                          placeholder="Auto / Pilih"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Segel Baru Sisa Box Asal</label>
                        <AppSelect
                          isClearable
                          value={movForm.remainingNewSealCode}
                          onValueChange={(val) => setMovForm({ ...movForm, remainingNewSealCode: val })}
                          options={seals.filter((s) => s.status === 'UNUSED').map((s) => ({ value: s.sealCode, label: s.sealCode }))}
                          placeholder="Auto / Pilih"
                        />
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1 text-[11px]">
                      <div className="font-bold">Konfirmasi Perubahan Isi &amp; Segel Box:</div>
                      <div>
                        • Box Asal (<span className="font-mono font-bold">{movPl.sourceBoxCode || '-'}</span>):{' '}
                        <span className="font-mono">{srcBefore} pcs → {srcAfter} pcs</span>{' '}
                        {srcAfter === 0 ? '(Kosong & dilepas dari lemari)' : '(Disegel ulang otomatis)'}
                      </div>
                      <div>
                        • Box Tujuan (<span className="font-mono font-bold">{movForm.targetBoxCode || '-'}</span>):{' '}
                        {movForm.targetType === 'EXISTING_BOX' ? (
                          <span className="font-mono">{tgtBefore} pcs → {tgtAfter} pcs (Segel lama di-VOID &amp; disegel baru)</span>
                        ) : (
                          <span className="font-mono">{movedCount} pcs di {movForm.destCabinetQrOrCode}</span>
                        )}
                      </div>
                    </div>
                  </>
                )}
                {movForm.mode === 'FULL' && (
                  <div className="space-y-2">
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Lemari Tujuan Mutasi</label>
                      <AppSelect
                        value={movForm.destCabinetQrOrCode}
                        onValueChange={(val) => setMovForm({ ...movForm, destCabinetQrOrCode: val, level: '', binCode: '' })}
                        options={cabinets.map((c) => ({ value: c.code, label: `${c.code} — ${c.name}` }))}
                        placeholder="-- Pilih Lemari --"
                      />
                    </div>
                    {(() => {
                      const { levelOptions, binOptions } = getCabinetSlotOptions(movForm.destCabinetQrOrCode);
                      return (
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block font-medium text-slate-600 mb-1">Level Tujuan (Auto)</label>
                            <AppSelect
                              isClearable
                              value={movForm.level}
                              onValueChange={(val) => setMovForm({ ...movForm, level: val || '' })}
                              options={levelOptions}
                              placeholder="Auto"
                            />
                          </div>
                          <div>
                            <label className="block font-medium text-slate-600 mb-1">Bin X-Y Tujuan (Auto)</label>
                            <AppSelect
                              isClearable
                              value={movForm.binCode}
                              onValueChange={(val) => setMovForm({ ...movForm, binCode: val || '' })}
                              options={binOptions}
                              placeholder="Auto"
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
                <button type="submit" className="w-full py-2.5 rounded-xl bg-sky-600 text-white font-bold">Simpan Mutasi Lemari</button>
              </form>
              <WoDetailPanel
                wo={selectedMovWo}
                title="Detail Work Order (WO-MOV)"
                emptyText="Pilih WO-MOV aktif untuk melihat detail barang dan lemari tujuan mutasi."
              />
            </div>
          );
        })()}
      </div>
    </DashboardLayout>
  );
}
