'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast, confirmAction } from '@/lib/alerts';
import { AppSelect } from '@/components/ui';
import WoDetailPanel from '@/components/wo/WoDetailPanel';
import { getOfflineQueue, enqueueOfflineTx, clearOfflineQueue } from '@/lib/offlineQueue';
import { Layers, Wifi, WifiOff, RefreshCw, Loader2, AlertTriangle } from 'lucide-react';

const CUSTODIAN_ZONES = ['V', 'H'];

export default function WmsExecCustodianPage() {
  const { scannerId, outletCode, warehouseCode, isAllView } = useAuth();
  const hasActiveOutlet = Boolean(!isAllView && warehouseCode);
  const activeWh = hasActiveOutlet ? warehouseCode : null;
  const [tab, setTab] = useState('PTW'); // PTW | TOP | MOV
  const [offlineMode, setOfflineMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [queue, setQueue] = useState([]);
  const [wos, setWos] = useState([]);
  const [cabinets, setCabinets] = useState([]);
  const [boxes, setBoxes] = useState([]);
  const [seals, setSeals] = useState([]);

  const [ptwForm, setPtwForm] = useState({ woNumber: '', cabinetQrOrCode: '', sealCode: '', level: '', binCode: '' });
  const [topForm, setTopForm] = useState({ woNumber: '', oldSealCode: '', newSealCode: '', addedText: '' });
  const [movForm, setMovForm] = useState({
    woNumber: '',
    mode: 'FULL',
    sealCode: '',
    destCabinetQrOrCode: '',
    moveText: '',
    targetType: 'NEW_BOX',
    targetBoxCode: '',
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
      label: `Rak ${idx + 1}`,
    }));
    const binOptions = [];
    rows.forEach((r) => {
      cols.forEach((col) => {
        const code = `${col}${r}`;
        binOptions.push({ value: code, label: `Sekat ${code}` });
      });
    });
    return { levelOptions, binOptions };
  };

  const syncMovFromWo = (woObj, fallbackCabCode = '', fallbackBoxCode = '') => {
    if (!woObj) return;
    const pl = woObj.payload || {};
    setMovForm((prev) => ({
      ...prev,
      woNumber: woObj.woNumber,
      mode: pl.moveMode || 'FULL',
      sealCode: pl.sourceSealCode || '',
      destCabinetQrOrCode: pl.destCabinetCode || woObj.targetCabinetCode || fallbackCabCode,
      moveText: Array.isArray(pl.moveSerialNumbers) ? pl.moveSerialNumbers.join('\n') : '',
      targetType: pl.targetType === 'EXISTING_BOX' ? 'EXISTING_BOX' : 'NEW_BOX',
      targetBoxCode: pl.targetBoxCode || fallbackBoxCode,
      targetSealCode: '',
      remainingNewSealCode: '',
      level: pl.level ? String(pl.level) : '',
      binCode: pl.binCode || '',
    }));
  };

  const loadData = async () => {
    setQueue(getOfflineQueue());
    if (!hasActiveOutlet || !activeWh) {
      setWos([]);
      setCabinets([]);
      setBoxes([]);
      setSeals([]);
      setLoading(false);
      return;
    }

    try {
      const [wRes, mRes] = await Promise.all([
        apiClient.get('/wms/work-orders?status=RELEASED'),
        apiClient.get('/wms/master?scope=custodian'),
      ]);
      const list = (wRes.data || []).filter((w) => w.whCode === activeWh);
      const filteredCabs = (mRes.data?.cabinets || []).filter(
        (c) => c.warehouseCode === activeWh && CUSTODIAN_ZONES.includes(c.zoneType)
      );
      const filteredBoxes = (mRes.data?.boxes || []).filter(
        (b) =>
          (b.status === 'IN_VAULT' &&
            b.cabinet?.warehouseCode === activeWh &&
            CUSTODIAN_ZONES.includes(b.cabinet?.zoneType)) ||
          (b.status === 'EMPTY' && (b.outletCode === outletCode || b.outletCode === 'OUTLET-VAULT'))
      );
      const filteredSeals = (mRes.data?.seals || []).filter(
        (s) =>
          s.status === 'UNUSED' ||
          (s.status === 'ACTIVE' &&
            s.box?.status === 'IN_VAULT' &&
            s.box?.cabinet?.warehouseCode === activeWh &&
            CUSTODIAN_ZONES.includes(s.box?.cabinet?.zoneType))
      );

      setWos(list);
      setCabinets(filteredCabs);
      setBoxes(filteredBoxes);
      setSeals(filteredSeals);

      const defaultPtwCab = filteredCabs[0]?.code || '';
      const defaultMovCab = filteredCabs[1]?.code || filteredCabs[0]?.code || '';
      const defaultEmptyBox = filteredBoxes.find((b) => b.status === 'EMPTY')?.boxCode || '';

      const firstPtw = list.find((w) => w.woType === 'WO_PTW');
      setPtwForm((p) => {
        const cabStillValid = filteredCabs.some((c) => c.code === p.cabinetQrOrCode || c.qrCode === p.cabinetQrOrCode);
        return {
          ...p,
          woNumber: firstPtw?.woNumber || '',
          cabinetQrOrCode: cabStillValid ? p.cabinetQrOrCode : defaultPtwCab,
          sealCode: firstPtw?.payload?.sealCode || '',
          level: cabStillValid ? p.level : '',
          binCode: cabStillValid ? p.binCode : '',
        };
      });

      const firstTop = list.find((w) => w.woType === 'WO_TOP');
      setTopForm((p) => {
        const sealStillValid = filteredSeals.some((s) => s.status === 'ACTIVE' && s.sealCode === p.oldSealCode);
        return {
          ...p,
          woNumber: firstTop?.woNumber || '',
          oldSealCode: sealStillValid ? p.oldSealCode : '',
        };
      });

      const firstMov = list.find((w) => w.woType === 'WO_MOV');
      if (firstMov) {
        syncMovFromWo(firstMov, defaultMovCab, defaultEmptyBox);
      } else {
        setMovForm((p) => {
          const cabStillValid = filteredCabs.some((c) => c.code === p.destCabinetQrOrCode || c.qrCode === p.destCabinetQrOrCode);
          const sealStillValid = filteredSeals.some((s) => s.status === 'ACTIVE' && s.sealCode === p.sealCode);
          const boxStillValid = filteredBoxes.some((b) => b.status === 'EMPTY' && b.boxCode === p.targetBoxCode);
          return {
            ...p,
            woNumber: '',
            sealCode: sealStillValid ? p.sealCode : '',
            destCabinetQrOrCode: cabStillValid ? p.destCabinetQrOrCode : defaultMovCab,
            targetBoxCode: boxStillValid ? p.targetBoxCode : defaultEmptyBox,
            level: cabStillValid ? p.level : '',
            binCode: cabStillValid ? p.binCode : '',
          };
        });
      }
    } catch {
      showToast.error('Gagal memuat data Custodian');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [outletCode, warehouseCode, isAllView]);

  const handleSyncOffline = async () => {
    const q = getOfflineQueue();
    if (q.length === 0) return showToast.error('Antrian offline kosong');
    setBusyKey('SYNC');
    try {
      const res = await apiClient.post('/wms/sync/offline-queue', { queue: q }, { loadingLabel: 'Mengirim antrian offline...' });
      clearOfflineQueue();
      setQueue([]);
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal sinkronisasi offline');
    } finally {
      setBusyKey(null);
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
    setBusyKey('PUTAWAY');
    try {
      const res = await apiClient.post('/wms/exec/putaway', {
        ...ptwForm,
        level: ptwForm.level ? Number(ptwForm.level) : undefined,
        binCode: ptwForm.binCode || undefined,
      }, { loadingLabel: 'Menyimpan box ke lemari...' });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Put-Away ditolak');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTopup = async (e) => {
    e.preventDefault();
    setBusyKey('TOPUP');
    try {
      const res = await apiClient.post('/wms/exec/topup', {
        ...topForm,
        addedSerialNumbers: topForm.addedText.split(/[\n,]+/),
      }, { loadingLabel: 'Menambah isi box & segel baru...' });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Top-Up gagal');
    } finally {
      setBusyKey(null);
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
    setBusyKey('MOVE');
    try {
      const res = await apiClient.post('/wms/exec/move', payload, { loadingLabel: 'Memproses pindah lemari...' });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Mutasi gagal');
    } finally {
      setBusyKey(null);
    }
  };

  const activeVaultHubSeals = seals.filter(
    (s) =>
      s.status === 'ACTIVE' &&
      s.box?.status === 'IN_VAULT' &&
      s.box?.cabinet?.warehouseCode === activeWh &&
      CUSTODIAN_ZONES.includes(s.box?.cabinet?.zoneType)
  );
  const unusedSeals = seals.filter((s) => s.status === 'UNUSED');
  const emptyBoxes = boxes.filter(
    (b) => b.status === 'EMPTY' && (b.outletCode === outletCode || b.outletCode === 'OUTLET-VAULT')
  );
  const ptwWos = wos.filter((w) => w.woType === 'WO_PTW' && w.whCode === activeWh);
  const topWos = wos.filter((w) => w.woType === 'WO_TOP' && w.whCode === activeWh);
  const movWos = wos.filter((w) => w.woType === 'WO_MOV' && w.whCode === activeWh);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-6 h-6 text-emerald-700" />
              Penyimpanan Vault
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Simpan box bersegel ke lemari zona Vault/Hub, tambah isi box, atau pindah lemari pada cabang aktif ({hasActiveOutlet ? `${outletCode} • WH ${activeWh}` : 'Semua Outlet / Belum Dipilih'}).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setLoading(true);
                loadData();
              }}
              className="px-3 py-2 rounded-xl border bg-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Memuat...' : 'Muat Ulang'}
            </button>
            <button
              type="button"
              onClick={() => setOfflineMode(!offlineMode)}
              className={`px-3 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 border ${offlineMode ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-emerald-700 border-emerald-300'}`}
            >
              {offlineMode ? <WifiOff className="w-4 h-4" /> : <Wifi className="w-4 h-4" />}
              {offlineMode ? 'Mode Offline Aktif' : 'Mode Online'}
            </button>
            {queue.length > 0 && (
              <button type="button" disabled={Boolean(busyKey)} onClick={handleSyncOffline} className="px-3 py-2 rounded-xl bg-indigo-600 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-60">
                <RefreshCw className={`w-3.5 h-3.5 ${busyKey === 'SYNC' ? 'animate-spin' : ''}`} />
                {busyKey === 'SYNC' ? 'Mengirim...' : `Kirim Antrian Offline (${queue.length})`}
              </button>
            )}
          </div>
        </div>

        {!hasActiveOutlet ? (
          <div className="p-5 rounded-2xl border border-amber-300 bg-amber-50 text-amber-950 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <div className="font-bold text-sm">Pilih 1 Outlet / Cabang Spesifik di Top Bar</div>
              <p>
                Mode <b>Semua Outlet (ALL)</b> sedang aktif. Untuk menjaga keakuratan stok lemari dan box zona Vault/Hub, halaman eksekusi Custodian dikunci pada satu cabang aktif. Silakan ganti pemilih lokasi di bagian atas ke outlet cabang tertentu terlebih dahulu.
              </p>
            </div>
          </div>
        ) : (
          <>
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
                  <h2 className="text-sm font-bold">Simpan Box Bersegel ke Lemari</h2>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Nomor WO Put-Away</label>
                    <AppSelect
                      value={ptwForm.woNumber}
                      onValueChange={(val) => setPtwForm({ ...ptwForm, woNumber: val })}
                      options={ptwWos.map((w) => ({ value: w.woNumber, label: `${w.woNumber} (${w.payload?.boxCode || '-'})` }))}
                      placeholder="-- Pilih WO Put-Away --"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Scan QR / Pilih Lemari Tujuan (Zona Vault / Hub)</label>
                    <AppSelect
                      value={ptwForm.cabinetQrOrCode}
                      onValueChange={(val) => setPtwForm({ ...ptwForm, cabinetQrOrCode: val, level: '', binCode: '' })}
                      options={cabinets.map((c) => ({ value: c.code, label: `${c.code} [Zona ${c.zoneType}] (${c.qrCode})` }))}
                      placeholder="-- Pilih Lemari Vault / Hub --"
                    />
                  </div>
                  {(() => {
                    const { levelOptions, binOptions } = getCabinetSlotOptions(ptwForm.cabinetQrOrCode);
                    return (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Posisi Rak (Opsional / Otomatis)</label>
                          <AppSelect
                            isClearable
                            value={ptwForm.level}
                            onValueChange={(val) => setPtwForm({ ...ptwForm, level: val || '' })}
                            options={levelOptions}
                            placeholder="Otomatis"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Sekat / Slot (Opsional / Otomatis)</label>
                          <AppSelect
                            isClearable
                            value={ptwForm.binCode}
                            onValueChange={(val) => setPtwForm({ ...ptwForm, binCode: val || '' })}
                            options={binOptions}
                            placeholder="Otomatis"
                          />
                        </div>
                      </div>
                    );
                  })()}
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Scan QR Segel Box</label>
                    <input required value={ptwForm.sealCode} onChange={(e) => setPtwForm({ ...ptwForm, sealCode: e.target.value.toUpperCase() })} placeholder="SEAL-0001" className="w-full px-3 py-2 rounded-xl border font-mono" />
                  </div>
                  <button type="submit" disabled={Boolean(busyKey)} className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                    {busyKey === 'PUTAWAY' && <Loader2 className="w-4 h-4 animate-spin" />}
                    {busyKey === 'PUTAWAY' ? 'Menyimpan...' : (offlineMode ? 'Simpan ke Antrian Offline' : 'Simpan Box ke Vault')}
                  </button>
                </form>
                <WoDetailPanel
                  wo={ptwWos.find((w) => w.woNumber === ptwForm.woNumber)}
                  title="Detail Work Order (WO-PTW)"
                  emptyText="Pilih WO-PTW aktif untuk melihat detail box, segel, dan barang yang akan disimpan."
                />
              </div>
            )}

            {tab === 'TOP' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                <form onSubmit={handleTopup} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                  <h2 className="text-sm font-bold">Tambah Isi Box (Ganti Segel Baru)</h2>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Nomor WO Top-Up</label>
                    <AppSelect
                      value={topForm.woNumber}
                      onValueChange={(val) => setTopForm({ ...topForm, woNumber: val })}
                      options={topWos.map((w) => ({ value: w.woNumber, label: w.woNumber }))}
                      placeholder="-- Pilih WO Top-Up --"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Segel Lama Aktif di Vault/Hub (Akan Dibuka)</label>
                    <AppSelect
                      value={topForm.oldSealCode}
                      onValueChange={(val) => setTopForm({ ...topForm, oldSealCode: val })}
                      options={activeVaultHubSeals.map((s) => ({ value: s.sealCode, label: `${s.sealCode} (${s.box?.boxCode || '-'} • ${s.box?.cabinet?.code || '-'})` }))}
                      placeholder="-- Pilih Segel Box di Lemari V/H --"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Daftar Serial Number Tambahan (1 per baris)</label>
                    <textarea rows={3} required value={topForm.addedText} onChange={(e) => setTopForm({ ...topForm, addedText: e.target.value })} placeholder="SN-A500-0006" className="w-full px-3 py-2 rounded-xl border font-mono" />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Segel QR Baru Tersedia</label>
                    <AppSelect
                      value={topForm.newSealCode}
                      onValueChange={(val) => setTopForm({ ...topForm, newSealCode: val })}
                      options={unusedSeals.map((s) => ({ value: s.sealCode, label: s.sealCode }))}
                      placeholder="-- Pilih Segel Baru --"
                    />
                  </div>
                  <button type="submit" disabled={Boolean(busyKey)} className="w-full py-2.5 rounded-xl bg-amber-600 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                    {busyKey === 'TOPUP' && <Loader2 className="w-4 h-4 animate-spin" />}
                    {busyKey === 'TOPUP' ? 'Menyimpan...' : 'Simpan & Pasang Segel Baru'}
                  </button>
                </form>
                <WoDetailPanel
                  wo={topWos.find((w) => w.woNumber === topForm.woNumber)}
                  title="Detail Work Order (WO-TOP)"
                  emptyText="Pilih WO-TOP aktif untuk melihat detail target penambahan isi box."
                />
              </div>
            )}

            {tab === 'MOV' && (() => {
              const selectedMovWo = movWos.find((w) => w.woNumber === movForm.woNumber);
              const movPl = selectedMovWo?.payload || {};
              const movedCount = movForm.moveText.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean).length;
              const srcBefore = Number(movPl.sourceTotalPcs || movedCount);
              const srcAfter = Math.max(0, srcBefore - movedCount);
              const tgtBefore = Number(movPl.targetBeforePcs || 0);
              const tgtAfter = tgtBefore + movedCount;

              return (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                  <form onSubmit={handleMove} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                    <h2 className="text-sm font-bold">Pindah Antar-Lemari / Gabung Box</h2>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Nomor WO Mutasi</label>
                      <AppSelect
                        value={movForm.woNumber}
                        onValueChange={(val) => {
                          const found = movWos.find((w) => w.woNumber === val);
                          if (found) syncMovFromWo(found);
                          else setMovForm({ ...movForm, woNumber: val });
                        }}
                        options={movWos.map((w) => ({ value: w.woNumber, label: `${w.woNumber} (${w.payload?.sourceBoxCode || '-'} → ${w.payload?.targetBoxCode || w.targetCabinetCode || '-'})` }))}
                        placeholder="-- Pilih WO Mutasi --"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Metode Pindah</label>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setMovForm({ ...movForm, mode: 'FULL' })} className={`flex-1 py-2 rounded-xl border font-bold ${movForm.mode === 'FULL' ? 'bg-sky-600 text-white' : ''}`}>Pindah Box Utuh</button>
                        <button type="button" onClick={() => setMovForm({ ...movForm, mode: 'PARTIAL' })} className={`flex-1 py-2 rounded-xl border font-bold ${movForm.mode === 'PARTIAL' ? 'bg-amber-600 text-white' : ''}`}>Per Keping / Gabung Box</button>
                      </div>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Segel QR Box Asal (Zona Vault / Hub)</label>
                      <AppSelect
                        value={movForm.sealCode}
                        onValueChange={(val) => setMovForm({ ...movForm, sealCode: val })}
                        options={activeVaultHubSeals.map((s) => ({ value: s.sealCode, label: `${s.sealCode} (${s.box?.boxCode || '-'} • ${s.box?.cabinet?.code || '-'})` }))}
                        placeholder="-- Pilih Segel Box Aktif (V/H) --"
                      />
                    </div>
                    {movForm.mode === 'PARTIAL' && (
                      <>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Tujuan Pengemasan</label>
                          <div className="flex gap-2">
                            <button type="button" onClick={() => setMovForm({ ...movForm, targetType: 'EXISTING_BOX' })} className={`flex-1 py-1.5 rounded-xl border font-semibold ${movForm.targetType === 'EXISTING_BOX' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white'}`}>Gabung ke Box Lain</button>
                            <button type="button" onClick={() => setMovForm({ ...movForm, targetType: 'NEW_BOX' })} className={`flex-1 py-1.5 rounded-xl border font-semibold ${movForm.targetType === 'NEW_BOX' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white'}`}>Pakai Box Kosong</button>
                          </div>
                        </div>
                        {movForm.targetType === 'NEW_BOX' && (
                          <div className="space-y-2">
                            <div>
                              <label className="block font-medium text-slate-600 mb-1">Lemari Tujuan Mutasi (Zona Vault / Hub)</label>
                              <AppSelect
                                value={movForm.destCabinetQrOrCode}
                                onValueChange={(val) => setMovForm({ ...movForm, destCabinetQrOrCode: val, level: '', binCode: '' })}
                                options={cabinets.map((c) => ({ value: c.code, label: `${c.code} — ${c.name} [Zona ${c.zoneType}]` }))}
                                placeholder="-- Pilih Lemari Vault / Hub --"
                              />
                            </div>
                            {(() => {
                              const { levelOptions, binOptions } = getCabinetSlotOptions(movForm.destCabinetQrOrCode);
                              return (
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label className="block font-medium text-slate-600 mb-1">Rak Tujuan (Otomatis)</label>
                                    <AppSelect
                                      isClearable
                                      value={movForm.level}
                                      onValueChange={(val) => setMovForm({ ...movForm, level: val || '' })}
                                      options={levelOptions}
                                      placeholder="Otomatis"
                                    />
                                  </div>
                                  <div>
                                    <label className="block font-medium text-slate-600 mb-1">Sekat Tujuan (Otomatis)</label>
                                    <AppSelect
                                      isClearable
                                      value={movForm.binCode}
                                      onValueChange={(val) => setMovForm({ ...movForm, binCode: val || '' })}
                                      options={binOptions}
                                      placeholder="Otomatis"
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
                                options={emptyBoxes.map((b) => ({ value: b.boxCode, label: b.boxCode }))}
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
                              options={unusedSeals.map((s) => ({ value: s.sealCode, label: s.sealCode }))}
                              placeholder="Auto / Pilih"
                            />
                          </div>
                          <div>
                            <label className="block font-medium text-slate-600 mb-1">Segel Baru Sisa Box Asal</label>
                            <AppSelect
                              isClearable
                              value={movForm.remainingNewSealCode}
                              onValueChange={(val) => setMovForm({ ...movForm, remainingNewSealCode: val })}
                              options={unusedSeals.map((s) => ({ value: s.sealCode, label: s.sealCode }))}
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
                          <label className="block font-medium text-slate-600 mb-1">Lemari Tujuan Mutasi (Zona Vault / Hub)</label>
                          <AppSelect
                            value={movForm.destCabinetQrOrCode}
                            onValueChange={(val) => setMovForm({ ...movForm, destCabinetQrOrCode: val, level: '', binCode: '' })}
                            options={cabinets.map((c) => ({ value: c.code, label: `${c.code} — ${c.name} [Zona ${c.zoneType}]` }))}
                            placeholder="-- Pilih Lemari Vault / Hub --"
                          />
                        </div>
                        {(() => {
                          const { levelOptions, binOptions } = getCabinetSlotOptions(movForm.destCabinetQrOrCode);
                          return (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block font-medium text-slate-600 mb-1">Rak Tujuan (Otomatis)</label>
                                <AppSelect
                                  isClearable
                                  value={movForm.level}
                                  onValueChange={(val) => setMovForm({ ...movForm, level: val || '' })}
                                  options={levelOptions}
                                  placeholder="Otomatis"
                                />
                              </div>
                              <div>
                                <label className="block font-medium text-slate-600 mb-1">Sekat Tujuan (Otomatis)</label>
                                <AppSelect
                                  isClearable
                                  value={movForm.binCode}
                                  onValueChange={(val) => setMovForm({ ...movForm, binCode: val || '' })}
                                  options={binOptions}
                                  placeholder="Otomatis"
                                />
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                    <button type="submit" disabled={Boolean(busyKey)} className="w-full py-2.5 rounded-xl bg-sky-600 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                      {busyKey === 'MOVE' && <Loader2 className="w-4 h-4 animate-spin" />}
                      {busyKey === 'MOVE' ? 'Memindahkan...' : 'Simpan Mutasi Lemari'}
                    </button>
                  </form>
                  <WoDetailPanel
                    wo={selectedMovWo}
                    title="Detail Work Order (WO-MOV)"
                    emptyText="Pilih WO-MOV aktif untuk melihat detail barang dan lemari tujuan mutasi."
                  />
                </div>
              );
            })()}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
