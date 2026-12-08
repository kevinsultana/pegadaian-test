'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { AppSelect } from '@/components/ui';
import WoDetailPanel from '@/components/wo/WoDetailPanel';
import { QrCode, CheckCircle2, Printer, X, Loader2, RefreshCw, Truck } from 'lucide-react';

const isTransferRcvWo = (w) =>
  w?.woType === 'WO_RCV' && (String(w.rootDocRef || '').startsWith('SJ-TRF') || Boolean(w.payload?.sjNumber));

export default function WmsExecReceivingPage() {
  const { outletCode, warehouseCode } = useAuth();
  const activeWh = warehouseCode || '10';
  const [tab, setTab] = useState('RCV'); // RCV | TQC | HLD_RSM | STG | QRT | RTR_SJ
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [wos, setWos] = useState([]);
  const [seals, setSeals] = useState([]);
  const [boxes, setBoxes] = useState([]);
  const [cabinets, setCabinets] = useState([]);
  const [returnSjs, setReturnSjs] = useState([]);
  const [previewSj, setPreviewSj] = useState(null);

  // 1. Terima Fisik (WO-RCV -> Masuk Box)
  const [rcvWo, setRcvWo] = useState('');
  const [rcvBoxCode, setRcvBoxCode] = useState('');
  const [rcvSealCode, setRcvSealCode] = useState('');
  const [rcvSerials, setRcvSerials] = useState('');

  // 2. Uji Kualitas 1-per-1 (WO-TQC -> Lolos / Defect / Hold H+1)
  const [tqcWo, setTqcWo] = useState('');
  const [tqcSourceSeal, setTqcSourceSeal] = useState('');
  const [qcStatuses, setQcStatuses] = useState({}); // { [sn]: 'PASS' | 'DEFECT' | 'HOLD' }
  const [boxCode, setBoxCode] = useState('');
  const [sealCode, setSealCode] = useState('');
  const [defectBoxCode, setDefectBoxCode] = useState('');
  const [defectSealCode, setDefectSealCode] = useState('');
  const [quarantineCabinetCode, setQuarantineCabinetCode] = useState('');
  const [defectReason, setDefectReason] = useState('Berat / fisik di luar toleransi');
  const [defectPhoto, setDefectPhoto] = useState('/uploads/qc/defect-01.jpg');
  const [holdBoxCode, setHoldBoxCode] = useState('');
  const [holdSealCode, setHoldSealCode] = useState('');
  const [qcCabinetCode, setQcCabinetCode] = useState('');

  // 3. Lanjut QC H+1 (WO-RSM) & Hold Manual (WO-HLD)
  const [rsmWo, setRsmWo] = useState('');
  const [rsmSeal, setRsmSeal] = useState('');
  const [hldWo, setHldWo] = useState('');
  const [hldBox, setHldBox] = useState('');
  const [hldSeal, setHldSeal] = useState('');
  const [hldSerials, setHldSerials] = useState('');

  // 4. Staging & Karantina
  const [stgWo, setStgWo] = useState('');
  const [stgSeal, setStgSeal] = useState('');
  const [qrtWo, setQrtWo] = useState('');
  const [qrtAction, setQrtAction] = useState('RETURN_VENDOR');
  const [qrtSerials, setQrtSerials] = useState('');

  const syncTqcSelection = (woObj) => {
    if (!woObj) return;
    setTqcSourceSeal(woObj.payload?.sealCode || '');
    const sns = Array.isArray(woObj.payload?.serialNumbers) ? woObj.payload.serialNumbers : [];
    const map = {};
    sns.forEach((sn) => {
      map[sn] = 'PASS';
    });
    setQcStatuses(map);
  };

  const loadData = async () => {
    try {
      const [wRes, mRes, sjRes] = await Promise.all([
        apiClient.get('/wms/work-orders?status=RELEASED'),
        apiClient.get('/wms/master'),
        apiClient.get('/wms/delivery-notes'),
      ]);
      const list = wRes.data || [];
      const sealList = mRes.data?.seals || [];
      const boxList = mRes.data?.boxes || [];
      const cabList = mRes.data?.cabinets || [];
      setWos(list);
      setSeals(sealList);
      setBoxes(boxList);
      setCabinets(cabList);
      setReturnSjs((sjRes.data || []).filter((s) => s.sjType === 'RTR'));

      const emptyBoxes = boxList.filter((b) => b.status === 'EMPTY');
      const unusedSeals = sealList.filter((s) => s.status === 'UNUSED');
      if (emptyBoxes[0] && !rcvBoxCode) setRcvBoxCode(emptyBoxes[0].boxCode);
      if (emptyBoxes[1] && !boxCode) setBoxCode(emptyBoxes[1].boxCode);
      if (emptyBoxes[2] && !defectBoxCode) setDefectBoxCode(emptyBoxes[2].boxCode);
      if (emptyBoxes[3] && !holdBoxCode) setHoldBoxCode(emptyBoxes[3].boxCode);
      if (unusedSeals[0] && !rcvSealCode) setRcvSealCode(unusedSeals[0].sealCode);
      if (unusedSeals[1] && !sealCode) setSealCode(unusedSeals[1].sealCode);
      if (unusedSeals[2] && !defectSealCode) setDefectSealCode(unusedSeals[2].sealCode);
      if (unusedSeals[3] && !holdSealCode) setHoldSealCode(unusedSeals[3].sealCode);

      const qCab = cabList.find((c) => c.zoneType === 'Q') || cabList[0];
      const cCab = cabList.find((c) => c.zoneType === 'C') || qCab;
      if (qCab && !quarantineCabinetCode) setQuarantineCabinetCode(qCab.code);
      if (cCab && !qcCabinetCode) setQcCabinetCode(cCab.code);

      const firstOf = (t, wh = activeWh) =>
        list.find((w) => w.woType === t && w.whCode === wh && (t !== 'WO_RCV' || !isTransferRcvWo(w)));
      const wRcv = firstOf('WO_RCV');
      setRcvWo(wRcv ? wRcv.woNumber : '');

      const wHld = firstOf('WO_HLD');
      setHldWo(wHld ? wHld.woNumber : '');

      const wRsm = firstOf('WO_RSM');
      setRsmWo(wRsm ? wRsm.woNumber : '');
      setRsmSeal(wRsm?.payload?.sealCode || '');

      const wTqc = firstOf('WO_TQC');
      setTqcWo(wTqc ? wTqc.woNumber : '');
      syncTqcSelection(wTqc);

      const wStg = firstOf('WO_STG');
      setStgWo(wStg ? wStg.woNumber : '');
      setStgSeal(wStg?.payload?.sealCode || '');

      const wQrt = firstOf('WO_QRT');
      setQrtWo(wQrt ? wQrt.woNumber : '');
      setQrtSerials(wQrt?.payload?.defectSerials ? wQrt.payload.defectSerials.join('\n') : '');
    } catch {
      showToast.error('Gagal memuat WO aktif');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [outletCode]);

  const execPost = async (url, body, label = 'Memproses aksi...') => {
    setBusyKey(url);
    try {
      const res = await apiClient.post(url, body, { loadingLabel: label });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Eksekusi gagal');
    } finally {
      setBusyKey(null);
    }
  };

  const selectedRcvForFilter = wos.find((w) => w.woNumber === rcvWo);
  const targetWeightForBox = Number(selectedRcvForFilter?.weightGrams || 0);
  const targetSizeCatForBox = targetWeightForBox > 0 ? (targetWeightForBox <= 10 ? 'KECIL' : targetWeightForBox <= 100 ? 'SEDANG' : 'BESAR') : null;

  const emptyBoxOptions = boxes
    .filter((b) => b.status === 'EMPTY' && (!targetSizeCatForBox || !b.sizeCategory || b.sizeCategory === targetSizeCatForBox))
    .map((b) => ({
      value: b.boxCode,
      label: `${b.boxCode} [${b.sizeCategory || 'SEDANG'}]${b.homeCabinetCode ? ` • ${b.homeCabinetCode}` : ''}`,
    }));

  const unusedSealOptions = seals
    .filter((s) => s.status === 'UNUSED')
    .map((s) => ({ value: s.sealCode, label: s.sealCode }));

  const cabinetOptions = cabinets.map((c) => ({
    value: c.code,
    label: `${c.name} (${c.code} • Zona ${c.zoneType})`,
  }));

  const rcvWos = wos.filter((w) => w.woType === 'WO_RCV' && w.whCode === activeWh && !isTransferRcvWo(w));
  const transferRcvWos = wos.filter((w) => isTransferRcvWo(w) && w.whCode === activeWh);
  const tqcWos = wos.filter((w) => w.woType === 'WO_TQC');
  const hldRsmCount = wos.filter((w) => w.woType === 'WO_RSM' || w.woType === 'WO_HLD').length;
  const stgWos = wos.filter((w) => w.woType === 'WO_STG');
  const qrtWos = wos.filter((w) => w.woType === 'WO_QRT');
  const pendingRtrCount = returnSjs.filter((sj) => sj.status !== 'COMPLETED').length;

  const tabs = [
    { id: 'RCV', label: 'Terima Fisik', count: rcvWos.length },
    { id: 'TQC', label: 'Uji Kualitas & Segel', count: tqcWos.length },
    { id: 'HLD_RSM', label: 'Lanjut QC (H+1)', count: hldRsmCount },
    { id: 'STG', label: 'Staging', count: stgWos.length },
    { id: 'QRT', label: 'Karantina', count: qrtWos.length },
    { id: 'RTR_SJ', label: 'Retur Produsen', count: pendingRtrCount },
  ];

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <QrCode className="w-6 h-6 text-emerald-700" />
                Penerimaan &amp; QC
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Terima fisik ke dalam box, uji kualitas per keping, lanjutkan hold H+1, staging, karantina, dan retur produsen.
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
          <div className="flex flex-wrap gap-2">
            {tabs.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                    active ? 'bg-emerald-700 text-white shadow-sm' : 'bg-white border text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{t.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : t.count > 0
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {tab === 'RCV' && (() => {
          const selectedRcvWo = rcvWos.find((w) => w.woNumber === rcvWo);
          const enteredSerialsCount = rcvSerials.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean).length;
          const targetQty = Number(selectedRcvWo?.qtyTarget || 0);

          return (
            <div className="space-y-4">
              {transferRcvWos.length > 0 && (
                <div className="p-4 rounded-2xl border border-indigo-200 bg-indigo-50 text-indigo-950 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-start gap-2.5">
                    <Truck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">
                        {transferRcvWos.length} WO Penerimaan Kiriman Transfer HO → Hub ({transferRcvWos.map((w) => w.woNumber).join(', ')})
                      </div>
                      <p className="text-indigo-800 mt-0.5">
                        Kiriman transfer antar-gudang menggunakan RFID dan tidak dicatat sebagai SN baru di sini, agar SN fisik yang sama dari HO tidak bentrok.
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/wms/exec-outbound"
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shrink-0 transition"
                  >
                    Buka Operasional Hub →
                  </Link>
                </div>
              )}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  execPost('/wms/exec/receive', {
                    woNumber: rcvWo,
                    boxCode: rcvBoxCode,
                    sealCode: rcvSealCode,
                    serialNumbers: rcvSerials.split(/[\n,]+/),
                  });
                }}
                className="bg-white p-5 rounded-2xl border space-y-3 text-xs"
              >
                <h2 className="text-sm font-bold">Terima Fisik &amp; Kemas Box</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor WO Penerimaan</label>
                  <AppSelect
                    value={rcvWo}
                    onValueChange={(val) => setRcvWo(val)}
                    options={rcvWos.map((w) => ({ value: w.woNumber, label: `${w.woNumber} (${w.rootDocRef || w.ownershipType})` }))}
                    placeholder="-- Pilih WO Penerimaan --"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Box Kosong</label>
                    <AppSelect
                      value={rcvBoxCode}
                      onValueChange={(val) => setRcvBoxCode(val)}
                      options={emptyBoxOptions}
                      placeholder="-- Pilih Box Kosong --"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Segel QR Tersedia</label>
                    <AppSelect
                      value={rcvSealCode}
                      onValueChange={(val) => setRcvSealCode(val)}
                      options={unusedSealOptions}
                      placeholder="-- Pilih Segel QR --"
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-medium text-slate-600">Daftar Serial Number Emas (1 per baris)</label>
                    <span className={`font-mono text-[11px] font-semibold ${targetQty > 0 && enteredSerialsCount === targetQty ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {enteredSerialsCount.toLocaleString('id-ID')} {targetQty > 0 ? `/ ${targetQty.toLocaleString('id-ID')} keping` : 'keping'}
                    </span>
                  </div>
                  <textarea rows={5} required value={rcvSerials} onChange={(e) => setRcvSerials(e.target.value)} placeholder="SN-A500-0001&#10;SN-A500-0002" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <button type="submit" disabled={Boolean(busyKey)} className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                  {busyKey === '/wms/exec/receive' && <Loader2 className="w-4 h-4 animate-spin" />}
                  {busyKey === '/wms/exec/receive' ? 'Menyimpan...' : 'Simpan ke Box & Lanjut QC'}
                </button>
              </form>

              <WoDetailPanel
                wo={selectedRcvWo}
                title="Detail Work Order (WO-RCV)"
                emptyText={
                  rcvWos.length === 0
                    ? 'Belum ada WO-RCV stok baru aktif (RELEASED) di cabang ini.'
                    : 'Pilih salah satu WO-RCV pada form di samping untuk melihat detailnya.'
                }
              />
            </div>
            </div>
          );
        })()}

        {tab === 'TQC' && (() => {
          const tqcWos = wos.filter((w) => w.woType === 'WO_TQC');
          const selectedTqcWo = tqcWos.find((w) => w.woNumber === tqcWo);
          const snList = Object.keys(qcStatuses);
          const passedSerials = snList.filter((sn) => qcStatuses[sn] === 'PASS');
          const defectSerials = snList.filter((sn) => qcStatuses[sn] === 'DEFECT');
          const holdSerials = snList.filter((sn) => qcStatuses[sn] === 'HOLD');

          const setAllStatus = (status) => {
            const next = {};
            snList.forEach((sn) => {
              next[sn] = status;
            });
            setQcStatuses(next);
          };

          return (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  execPost('/wms/exec/tag-qc', {
                    woNumber: tqcWo,
                    sourceSealCode: tqcSourceSeal,
                    passedSerials,
                    boxCode,
                    sealCode,
                    defectSerials,
                    defectBoxCode,
                    defectSealCode,
                    quarantineCabinetCode,
                    defectReason,
                    defectPhoto,
                    holdSerials,
                    holdBoxCode,
                    holdSealCode,
                    qcCabinetCode,
                  });
                }}
                className="bg-white p-5 rounded-2xl border space-y-3 text-xs"
              >
                <h2 className="text-sm font-bold">Uji Kualitas per Keping</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Nomor WO Uji Kualitas</label>
                    <AppSelect
                      value={tqcWo}
                      onValueChange={(val) => {
                        setTqcWo(val);
                        syncTqcSelection(tqcWos.find((w) => w.woNumber === val));
                      }}
                      options={tqcWos.map((w) => ({ value: w.woNumber, label: `${w.woNumber} (${w.payload?.boxCode || '-'})` }))}
                      placeholder="-- Pilih WO Uji Kualitas --"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Segel Box Asal (Dibuka)</label>
                    <input
                      value={tqcSourceSeal}
                      onChange={(e) => setTqcSourceSeal(e.target.value.toUpperCase())}
                      placeholder="SEAL-XXXX"
                      className="w-full px-3 py-2 rounded-xl border font-mono"
                    />
                  </div>
                </div>

                {snList.length > 0 && (
                  <div className="p-3 rounded-xl bg-slate-50 border space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-800">Pemeriksaan Keping 1 per 1 ({snList.length} item)</span>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => setAllStatus('PASS')} className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">Lolos Semua</button>
                        <button type="button" onClick={() => setAllStatus('HOLD')} className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">Hold Semua</button>
                      </div>
                    </div>
                    <div className="max-h-56 overflow-y-auto rounded-lg border bg-white">
                      <table className="w-full text-left">
                        <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] sticky top-0 border-b">
                          <tr>
                            <th className="px-2.5 py-2 w-10 text-center">No</th>
                            <th className="px-2.5 py-2">Serial Number</th>
                            <th className="px-2.5 py-2 text-right">Hasil Uji</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {snList.map((sn, idx) => {
                            const st = qcStatuses[sn];
                            return (
                              <tr key={sn}>
                                <td className="px-2.5 py-2 text-center font-mono text-slate-500 font-semibold">{idx + 1}</td>
                                <td className="px-2.5 py-2 font-mono font-bold text-slate-800">{sn}</td>
                                <td className="px-2.5 py-2 text-right">
                                  <div className="inline-flex gap-1">
                                    {[
                                      { id: 'PASS', label: 'Lolos', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                                      { id: 'DEFECT', label: 'Defect', activeCls: 'bg-rose-600 text-white border-rose-600' },
                                      { id: 'HOLD', label: 'Hold H+1', activeCls: 'bg-amber-600 text-white border-amber-600' },
                                    ].map((opt) => (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => setQcStatuses((prev) => ({ ...prev, [sn]: opt.id }))}
                                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${st === opt.id ? opt.activeCls : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
                                      >
                                        {opt.label}
                                      </button>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-semibold">
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">Lolos → WO-STG: {passedSerials.length}</span>
                      <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800">Defect → WO-QRT: {defectSerials.length}</span>
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800">Hold H+1 → WO-RSM: {holdSerials.length}</span>
                    </div>
                  </div>
                )}

                {passedSerials.length > 0 && (
                  <div className="space-y-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                    <div className="font-bold text-emerald-900">Lolos QC ({passedSerials.length} keping) → Staging</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-emerald-900 mb-0.5">Box Kosong (Lolos QC)</label>
                        <AppSelect value={boxCode} onValueChange={(val) => setBoxCode(val)} options={emptyBoxOptions} placeholder="-- Pilih Box --" />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-emerald-900 mb-0.5">Segel QR Baru</label>
                        <AppSelect value={sealCode} onValueChange={(val) => setSealCode(val)} options={unusedSealOptions} placeholder="-- Pilih Segel --" />
                      </div>
                    </div>
                  </div>
                )}

                {defectSerials.length > 0 && (
                  <div className="space-y-2 p-3 rounded-xl bg-rose-50 border border-rose-200">
                    <div className="font-bold text-rose-900">Cacat / Defect ({defectSerials.length} keping) → Karantina</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-rose-900 mb-0.5">Box Kosong (Defect)</label>
                        <AppSelect value={defectBoxCode} onValueChange={(val) => setDefectBoxCode(val)} options={emptyBoxOptions} placeholder="-- Pilih Box --" />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-rose-900 mb-0.5">Segel QR Defect</label>
                        <AppSelect value={defectSealCode} onValueChange={(val) => setDefectSealCode(val)} options={unusedSealOptions} placeholder="-- Pilih Segel --" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-rose-900 mb-0.5">Lemari Karantina</label>
                      <AppSelect value={quarantineCabinetCode} onValueChange={(val) => setQuarantineCabinetCode(val)} options={cabinetOptions} placeholder="-- Pilih Lemari Karantina --" />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-rose-900 mb-0.5">Alasan Defect</label>
                        <input value={defectReason} onChange={(e) => setDefectReason(e.target.value)} placeholder="Alasan Defect" className="w-full px-2 py-1.5 rounded-lg border bg-white" />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-rose-900 mb-0.5">Foto Bukti (URL / Path)</label>
                        <input value={defectPhoto} onChange={(e) => setDefectPhoto(e.target.value)} placeholder="/uploads/qc/defect-01.jpg" className="w-full px-2 py-1.5 rounded-lg border bg-white font-mono" />
                      </div>
                    </div>
                  </div>
                )}

                {holdSerials.length > 0 && (
                  <div className="space-y-2 p-3 rounded-xl bg-amber-50 border border-amber-200">
                    <div className="font-bold text-amber-900">Hold QC sampai Besok ({holdSerials.length} keping) → Zona QC</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-amber-900 mb-0.5">Box Kosong (Hold QC)</label>
                        <AppSelect value={holdBoxCode} onValueChange={(val) => setHoldBoxCode(val)} options={emptyBoxOptions} placeholder="-- Pilih Box --" />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-amber-900 mb-0.5">Segel QR Hold Baru</label>
                        <AppSelect value={holdSealCode} onValueChange={(val) => setHoldSealCode(val)} options={unusedSealOptions} placeholder="-- Pilih Segel --" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-amber-900 mb-0.5">Lemari Zona QC</label>
                      <AppSelect value={qcCabinetCode} onValueChange={(val) => setQcCabinetCode(val)} options={cabinetOptions} placeholder="-- Pilih Lemari Zona QC --" />
                    </div>
                  </div>
                )}

                <button type="submit" disabled={Boolean(busyKey)} className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                  {busyKey === '/wms/exec/tag-qc' && <Loader2 className="w-4 h-4 animate-spin" />}
                  {busyKey === '/wms/exec/tag-qc' ? 'Menyimpan QC...' : 'Simpan Hasil QC'}
                </button>
              </form>

              <WoDetailPanel
                wo={selectedTqcWo}
                title="Detail Work Order (WO-TQC)"
                emptyText="Pilih WO-TQC aktif untuk melihat detail box dan daftar barang yang akan diuji."
              />
            </div>
          );
        })()}

        {tab === 'HLD_RSM' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <div className="space-y-4">
              <form onSubmit={(e) => { e.preventDefault(); execPost('/wms/exec/resume', { woNumber: rsmWo, holdSealCode: rsmSeal }); }} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                <h2 className="text-sm font-bold text-sky-700">Lanjut QC H+1 (Buka Segel Hold)</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor WO Lanjut QC</label>
                  <AppSelect
                    value={rsmWo}
                    onValueChange={(val) => {
                      setRsmWo(val);
                      const found = wos.find((w) => w.woType === 'WO_RSM' && w.woNumber === val);
                      if (found?.payload?.sealCode) setRsmSeal(found.payload.sealCode);
                    }}
                    options={wos.filter((w) => w.woType === 'WO_RSM').map((w) => ({ value: w.woNumber, label: `${w.woNumber} (${w.payload?.boxCode || '-'})` }))}
                    placeholder="-- Pilih WO Lanjut QC --"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Segel Hold yang Dibuka</label>
                  <input required value={rsmSeal} onChange={(e) => setRsmSeal(e.target.value.toUpperCase())} placeholder="Scan segel hold" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <button type="submit" disabled={Boolean(busyKey)} className="w-full py-2.5 rounded-xl bg-sky-600 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                  {busyKey === '/wms/exec/resume' && <Loader2 className="w-4 h-4 animate-spin" />}
                  {busyKey === '/wms/exec/resume' ? 'Memproses...' : 'Buka Segel Hold & Lanjut QC'}
                </button>
              </form>
              <WoDetailPanel compact wo={wos.find((w) => w.woType === 'WO_RSM' && w.woNumber === rsmWo)} title="Detail WO-RSM" emptyText="Pilih WO-RSM aktif untuk melihat detail box hold yang akan dilanjutkan QC-nya." />
            </div>

            <div className="space-y-4">
              <form onSubmit={(e) => { e.preventDefault(); execPost('/wms/exec/hold', { woNumber: hldWo, boxCode: hldBox, sealCode: hldSeal, serialNumbers: hldSerials.split(/[\n,]+/) }); }} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                <h2 className="text-sm font-bold text-amber-700">Tahan QC Manual (Hold)</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor WO Hold</label>
                  <AppSelect
                    value={hldWo}
                    onValueChange={(val) => setHldWo(val)}
                    options={wos.filter((w) => w.woType === 'WO_HLD').map((w) => ({ value: w.woNumber, label: w.woNumber }))}
                    placeholder="-- Pilih WO Hold --"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Box Kosong</label>
                    <AppSelect value={hldBox} onValueChange={(val) => setHldBox(val)} options={emptyBoxOptions} placeholder="-- Pilih Box --" />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Segel QR Hold</label>
                    <AppSelect value={hldSeal} onValueChange={(val) => setHldSeal(val)} options={unusedSealOptions} placeholder="-- Pilih Segel --" />
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Daftar Serial Number yang Di-Hold (1 per baris)</label>
                  <textarea rows={3} required value={hldSerials} onChange={(e) => setHldSerials(e.target.value)} placeholder="SN yang di-Hold" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <button type="submit" disabled={Boolean(busyKey)} className="w-full py-2.5 rounded-xl bg-amber-600 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                  {busyKey === '/wms/exec/hold' && <Loader2 className="w-4 h-4 animate-spin" />}
                  {busyKey === '/wms/exec/hold' ? 'Menyimpan...' : 'Segel Hold & Simpan'}
                </button>
              </form>
              <WoDetailPanel compact wo={wos.find((w) => w.woType === 'WO_HLD' && w.woNumber === hldWo)} title="Detail WO-HLD" emptyText="Tidak ada WO-HLD manual yang dipilih." />
            </div>
          </div>
        )}

        {tab === 'STG' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <form onSubmit={(e) => { e.preventDefault(); execPost('/wms/exec/staging', { woNumber: stgWo, sealCode: stgSeal }, 'Memproses serah terima staging...'); }} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
              <h2 className="text-sm font-bold">Serah Terima ke Staging</h2>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Nomor WO Staging</label>
                <AppSelect
                  value={stgWo}
                  onValueChange={(val) => {
                    setStgWo(val);
                    const found = stgWos.find((w) => w.woNumber === val);
                    if (found?.payload?.sealCode) setStgSeal(found.payload.sealCode);
                  }}
                  options={stgWos.map((w) => ({ value: w.woNumber, label: `${w.woNumber} (${w.payload?.boxCode || '-'})` }))}
                  placeholder="-- Pilih WO Staging --"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Segel QR Box</label>
                <input required value={stgSeal} onChange={(e) => setStgSeal(e.target.value.toUpperCase())} placeholder="SEAL-0001" className="w-full px-3 py-2 rounded-xl border font-mono" />
              </div>
              <button type="submit" disabled={Boolean(busyKey)} className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                {busyKey === '/wms/exec/staging' && <Loader2 className="w-4 h-4 animate-spin" />}
                {busyKey === '/wms/exec/staging' ? 'Memproses...' : 'Terima ke Staging'}
              </button>
            </form>
            <WoDetailPanel
              wo={stgWos.find((w) => w.woNumber === stgWo)}
              title="Detail Work Order (WO-STG)"
              emptyText="Pilih WO-STG aktif untuk melihat detail box & segel serah terima."
            />
          </div>
        )}

        {tab === 'QRT' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <form onSubmit={(e) => { e.preventDefault(); execPost('/wms/exec/quarantine', { woNumber: qrtWo, action: qrtAction, serialNumbers: qrtSerials.split(/[\n,]+/) }, 'Menyimpan tindak lanjut karantina...'); }} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
              <h2 className="text-sm font-bold text-rose-700">Tindak Lanjut Karantina Defect</h2>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Nomor WO Karantina</label>
                <AppSelect
                  value={qrtWo}
                  onValueChange={(val) => {
                    setQrtWo(val);
                    const found = qrtWos.find((w) => w.woNumber === val);
                    if (found?.payload?.defectSerials) setQrtSerials(found.payload.defectSerials.join('\n'));
                  }}
                  options={qrtWos.map((w) => ({ value: w.woNumber, label: w.woNumber }))}
                  placeholder="-- Pilih WO Karantina --"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Tindakan Karantina</label>
                <AppSelect
                  isSearchable={false}
                  value={qrtAction}
                  onValueChange={(val) => setQrtAction(val)}
                  options={[
                    { value: 'RETURN_VENDOR', label: 'Retur ke Produsen (Terbitkan Surat Jalan)' },
                    { value: 'RE_QC', label: 'Uji Kualitas Ulang (Re-QC)' },
                  ]}
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Daftar Serial Number Defect (1 per baris)</label>
                <textarea rows={3} required value={qrtSerials} onChange={(e) => setQrtSerials(e.target.value)} placeholder="SN Defect" className="w-full px-3 py-2 rounded-xl border font-mono" />
              </div>
              <button type="submit" disabled={Boolean(busyKey)} className="w-full py-2.5 rounded-xl bg-rose-600 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
                {busyKey === '/wms/exec/quarantine' && <Loader2 className="w-4 h-4 animate-spin" />}
                {busyKey === '/wms/exec/quarantine' ? 'Menyimpan...' : 'Simpan Tindak Lanjut'}
              </button>
            </form>
            <WoDetailPanel
              wo={qrtWos.find((w) => w.woNumber === qrtWo)}
              title="Detail Work Order (WO-QRT)"
              emptyText="Pilih WO-QRT aktif untuk melihat detail barang defect."
            />
          </div>
        )}

        {tab === 'RTR_SJ' && (
          <div className="bg-white rounded-2xl border overflow-hidden text-xs">
            <div className="px-4 py-3 border-b bg-slate-50 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Surat Jalan Retur Produsen ({returnSjs.length})
                </h2>
                <p className="text-[11px] text-slate-500">Konfirmasi pengambilan barang retur oleh pihak produsen.</p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">No. Surat Jalan</th>
                    <th className="px-4 py-3">WO Karantina</th>
                    <th className="px-4 py-3">Tujuan / Penerima</th>
                    <th className="px-4 py-3">Item Retur</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {returnSjs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        Belum ada Surat Jalan Retur (SJ-RTR).
                      </td>
                    </tr>
                  ) : (
                    returnSjs.map((sj) => (
                      <tr key={sj.id}>
                        <td className="px-4 py-3 font-mono font-bold text-rose-700">{sj.sjNumber}</td>
                        <td className="px-4 py-3 font-mono">{sj.woNumber}</td>
                        <td className="px-4 py-3">{sj.destination}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold">{sj.qty} keping / {Number(sj.totalGrams).toLocaleString('id-ID')} g</div>
                          <div className="font-mono text-[10px] text-slate-500">{(sj.serialList || []).join(', ')}</div>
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
                                onClick={() => execPost(`/wms/delivery-notes/${sj.id}/complete`, {}, 'Mengonfirmasi pengambilan retur...')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center gap-1 disabled:opacity-60"
                              >
                                {busyKey === `/wms/delivery-notes/${sj.id}/complete` ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                                {busyKey === `/wms/delivery-notes/${sj.id}/complete` ? 'Memproses...' : 'Selesai Diambil'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setPreviewSj(sj)}
                              className="px-2.5 py-1 rounded-lg border font-semibold inline-flex items-center gap-1"
                            >
                              <Printer className="w-3 h-3" /> Cetak SJ
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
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
                <div><b>Total Emas:</b> Merk {previewSj.brandCode} ({Number(previewSj.weightGrams).toLocaleString('id-ID')}g) × {previewSj.qty} pcs = <b>{Number(previewSj.totalGrams).toLocaleString('id-ID')} gram</b></div>
                <div><b>Daftar SN:</b> <span className="font-mono">{previewSj.serialList?.join(', ')}</span></div>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-4 text-center text-[11px]">
                <div className="border-t pt-2">Petugas Penyerah ({previewSj.issuedBy})</div>
                <div className="border-t pt-2">Penerima ({previewSj.receiverName || '..................'})</div>
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={() => window.print()} className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center gap-1"><Printer className="w-3.5 h-3.5" /> Cetak</button>
                <button onClick={() => setPreviewSj(null)} className="px-4 py-2 rounded-xl border font-semibold">Tutup</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
