'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Layers, ArrowRightLeft, PackageCheck } from 'lucide-react';

export default function PocVaultCustodianPage() {
  const [tab, setTab] = useState('PUTAWAY'); // PUTAWAY | MUTATE_FULL | MUTATE_PARTIAL
  const [cabinets, setCabinets] = useState([]);
  const [boxes, setBoxes] = useState([]);
  const [seals, setSeals] = useState([]);

  // UC-05 Putaway
  const [putForm, setPutForm] = useState({ cabinetQrOrCode: 'LEMARI-01', sealCode: '' });

  // UC-06 Mutasi Penuh
  const [mutFull, setMutFull] = useState({ sourceCabinetQrOrCode: 'LEMARI-01', destCabinetQrOrCode: 'LEMARI-02', sealCode: '' });

  // UC-07 Mutasi Sebagian
  const [mutPart, setMutPart] = useState({
    oldSealCode: '',
    moveSerialNumbers: [],
    targetBoxCode: 'BOX-02',
    targetSealCode: 'SEAL-0003',
    remainingNewSealCode: 'SEAL-0004',
    destCabinetQrOrCode: 'LEMARI-02',
  });

  const loadData = async () => {
    try {
      const [cRes, bRes, sRes] = await Promise.all([
        apiClient.get('/poc/cabinets?outletCode=OUTLET-VAULT'),
        apiClient.get('/poc/boxes'),
        apiClient.get('/poc/seals'),
      ]);
      setCabinets(cRes.data || []);
      setBoxes(bRes.data || []);
      setSeals(sRes.data || []);
    } catch {
      showToast.error('Gagal memuat data lemari & box');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handlePutaway = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/poc/vault/putaway-box', putForm);
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Put-Away ditolak');
    }
  };

  const handleMutateFull = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/poc/vault/mutate-full', mutFull);
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Mutasi penuh gagal');
    }
  };

  const handleMutatePartial = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/poc/vault/mutate-partial', mutPart);
      showToast.success(res.message);
      setMutPart((p) => ({ ...p, moveSerialNumbers: [] }));
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Mutasi sebagian gagal');
    }
  };

  const activeSeals = seals.filter((s) => s.status === 'ACTIVE');
  const unusedSeals = seals.filter((s) => s.status === 'UNUSED');
  const selectedPartBox = boxes.find((b) => b.seals?.some((s) => s.status === 'ACTIVE' && s.sealCode === mutPart.oldSealCode));

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-6 h-6 text-emerald-700" />
              Petugas Penyimpan Vault / Custodian (ROLE_CST)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              UC-05 Put-Away Box ke Lemari, UC-06 Mutasi Antar-Lemari Penuh (tanpa rusak segel), &amp; UC-07 Mutasi Sebagian (Re-Seal).
            </p>
          </div>
          <div className="flex gap-2">
            {[
              { id: 'PUTAWAY', label: 'UC-05 Put-Away Box' },
              { id: 'MUTATE_FULL', label: 'UC-06 Mutasi Penuh' },
              { id: 'MUTATE_PARTIAL', label: 'UC-07 Mutasi Sebagian' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${tab === t.id ? 'bg-emerald-700 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div>
            {tab === 'PUTAWAY' && (
              <form onSubmit={handlePutaway} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <PackageCheck className="w-4 h-4 text-emerald-700" /> UC-05: Put-Away Box ke Lemari Penyimpanan
                </h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">1. Scan QR / Pilih Lemari Tujuan</label>
                  <select value={putForm.cabinetQrOrCode} onChange={(e) => setPutForm({ ...putForm, cabinetQrOrCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono">
                    {cabinets.map((c) => (
                      <option key={c.id} value={c.code}>
                        {c.code} ({c.qrCode}) — Filter: {JSON.stringify(c.allowedRules)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">2. Scan QR Segel Box (Status SEALED)</label>
                  <select required value={putForm.sealCode} onChange={(e) => setPutForm({ ...putForm, sealCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono">
                    <option value="">-- Pilih Segel Box Aktif --</option>
                    {activeSeals.map((s) => <option key={s.id} value={s.sealCode}>{s.sealCode}</option>)}
                  </select>
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">
                  Simpan Box ke Lemari (IN-VAULT)
                </button>
              </form>
            )}

            {tab === 'MUTATE_FULL' && (
              <form onSubmit={handleMutateFull} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-sky-600" /> UC-06: Mutasi Antar-Lemari Penuh (Tanpa Rusak Segel)
                </h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Lemari Asal</label>
                  <select value={mutFull.sourceCabinetQrOrCode} onChange={(e) => setMutFull({ ...mutFull, sourceCabinetQrOrCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono">
                    {cabinets.map((c) => <option key={c.id} value={c.code}>{c.code}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Scan QR Segel Box</label>
                  <select required value={mutFull.sealCode} onChange={(e) => setMutFull({ ...mutFull, sealCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono">
                    <option value="">-- Pilih Segel Aktif --</option>
                    {activeSeals.map((s) => <option key={s.id} value={s.sealCode}>{s.sealCode}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Lemari Tujuan</label>
                  <select value={mutFull.destCabinetQrOrCode} onChange={(e) => setMutFull({ ...mutFull, destCabinetQrOrCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono">
                    {cabinets.map((c) => <option key={c.id} value={c.code}>{c.code} — Filter: {JSON.stringify(c.allowedRules)}</option>)}
                  </select>
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-sky-600 text-white font-bold">
                  Pindahkan Box (Segel Tetap ACTIVE)
                </button>
              </form>
            )}

            {tab === 'MUTATE_PARTIAL' && (
              <form onSubmit={handleMutatePartial} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
                <h2 className="text-sm font-bold text-slate-900">UC-07: Mutasi Sebagian Antar-Lemari (Re-Seal)</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Segel Box Asal (Akan VOID)</label>
                  <select required value={mutPart.oldSealCode} onChange={(e) => setMutPart({ ...mutPart, oldSealCode: e.target.value, moveSerialNumbers: [] })} className="w-full px-3 py-2 rounded-xl border font-mono">
                    <option value="">-- Pilih Segel Aktif --</option>
                    {activeSeals.map((s) => <option key={s.id} value={s.sealCode}>{s.sealCode}</option>)}
                  </select>
                </div>
                {selectedPartBox && (
                  <div className="p-3 rounded-xl bg-slate-50 border space-y-1.5">
                    <div className="font-bold">Pilih SN untuk Dipindah ({selectedPartBox.boxCode}):</div>
                    <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
                      {(selectedPartBox.items || []).map((it) => (
                        <label key={it.id} className="flex items-center gap-1.5 p-1.5 rounded bg-white border font-mono text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={mutPart.moveSerialNumbers.includes(it.id)}
                            onChange={() => {
                              setMutPart((prev) => ({
                                ...prev,
                                moveSerialNumbers: prev.moveSerialNumbers.includes(it.id)
                                  ? prev.moveSerialNumbers.filter((x) => x !== it.id)
                                  : [...prev.moveSerialNumbers, it.id],
                              }));
                            }}
                          />
                          <span>{it.id}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <input required placeholder="Box Tujuan (BOX-02)" value={mutPart.targetBoxCode} onChange={(e) => setMutPart({ ...mutPart, targetBoxCode: e.target.value.toUpperCase() })} className="px-3 py-2 rounded-xl border font-mono" />
                  <input required placeholder="Segel Baru Box Tujuan" value={mutPart.targetSealCode} onChange={(e) => setMutPart({ ...mutPart, targetSealCode: e.target.value.toUpperCase() })} list="unused-seals-cst" className="px-3 py-2 rounded-xl border font-mono" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input placeholder="Segel Baru Sisa Box Asal" value={mutPart.remainingNewSealCode} onChange={(e) => setMutPart({ ...mutPart, remainingNewSealCode: e.target.value.toUpperCase() })} list="unused-seals-cst" className="px-3 py-2 rounded-xl border font-mono" />
                  <select value={mutPart.destCabinetQrOrCode} onChange={(e) => setMutPart({ ...mutPart, destCabinetQrOrCode: e.target.value })} className="px-3 py-2 rounded-xl border font-mono">
                    {cabinets.map((c) => <option key={c.id} value={c.code}>{c.code}</option>)}
                  </select>
                </div>
                <datalist id="unused-seals-cst">
                  {unusedSeals.map((s) => <option key={s.id} value={s.sealCode} />)}
                </datalist>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-amber-600 text-white font-bold">
                  Eksekusi Mutasi Sebagian &amp; Re-Seal
                </button>
              </form>
            )}
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Peta Isi Lemari Vault Saat Ini</h3>
            <div className="space-y-2.5 max-h-[500px] overflow-y-auto">
              {cabinets.map((c) => (
                <div key={c.id} className="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-emerald-700">{c.code} ({c.qrCode})</span>
                    <span className="text-[10px] font-bold bg-slate-100 px-2 py-0.5 rounded">{c.boxes?.length || 0} Box</span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">Filter: {JSON.stringify(c.allowedRules)}</div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(c.boxes || []).map((b) => (
                      <span key={b.id} className="px-2 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 font-mono text-[10px]">
                        {b.boxCode} | {b.seals?.[0]?.sealCode || '-'} | {b.items?.length || 0} keping
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
