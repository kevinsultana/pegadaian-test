'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import WoDetailPanel from '@/components/wo/WoDetailPanel';
import { QrCode } from 'lucide-react';

export default function WmsExecReceivingPage() {
  const [tab, setTab] = useState('RCV'); // RCV | HLD_RSM | TQC | QRT_STG
  const [wos, setWos] = useState([]);
  const [seals, setSeals] = useState([]);

  const [rcvWo, setRcvWo] = useState('');
  const [rcvSerials, setRcvSerials] = useState('SN-A500-0001\nSN-A500-0002\nSN-A500-0003');
  const [isCutOff, setIsCutOff] = useState(false);

  const [hldWo, setHldWo] = useState('');
  const [hldBox, setHldBox] = useState('HLD-01');
  const [hldSeal, setHldSeal] = useState('SEAL-0049');
  const [hldSerials, setHldSerials] = useState('');
  const [rsmWo, setRsmWo] = useState('');
  const [rsmSeal, setRsmSeal] = useState('');

  const [tqcWo, setTqcWo] = useState('');
  const [passText, setPassText] = useState('');
  const [boxCode, setBoxCode] = useState('BOX-01');
  const [sealCode, setSealCode] = useState('SEAL-0001');
  const [defectText, setDefectText] = useState('');
  const [defectReason, setDefectReason] = useState('Berat di luar toleransi');
  const [defectPhoto, setDefectPhoto] = useState('/uploads/qc/defect-01.jpg');

  const [stgWo, setStgWo] = useState('');
  const [stgSeal, setStgSeal] = useState('');
  const [qrtWo, setQrtWo] = useState('');
  const [qrtAction, setQrtAction] = useState('RETURN_VENDOR');
  const [qrtSerials, setQrtSerials] = useState('');

  const loadData = async () => {
    try {
      const [wRes, mRes] = await Promise.all([apiClient.get('/wms/work-orders?status=RELEASED'), apiClient.get('/wms/master')]);
      const list = wRes.data || [];
      setWos(list);
      setSeals(mRes.data?.seals || []);
      const firstOf = (t, wh = '10') => list.find((w) => w.woType === t && w.whCode === wh);
      if (firstOf('WO_RCV')) setRcvWo(firstOf('WO_RCV').woNumber);
      if (firstOf('WO_HLD')) setHldWo(firstOf('WO_HLD').woNumber);
      if (firstOf('WO_RSM')) setRsmWo(firstOf('WO_RSM').woNumber);
      if (firstOf('WO_TQC')) {
        const w = firstOf('WO_TQC');
        setTqcWo(w.woNumber);
        if (w.payload?.serialNumbers) setPassText(w.payload.serialNumbers.join('\n'));
      }
      if (firstOf('WO_STG')) {
        const w = firstOf('WO_STG');
        setStgWo(w.woNumber);
        if (w.payload?.sealCode) setStgSeal(w.payload.sealCode);
      }
      if (firstOf('WO_QRT')) {
        const w = firstOf('WO_QRT');
        setQrtWo(w.woNumber);
        if (w.payload?.defectSerials) setQrtSerials(w.payload.defectSerials.join('\n'));
      }
    } catch {
      showToast.error('Gagal memuat WO aktif');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const execPost = async (url, body) => {
    try {
      const res = await apiClient.post(url, body);
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Eksekusi gagal');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <QrCode className="w-6 h-6 text-emerald-700" />
              Eksekusi Meja Preparasi Vault (ROLE-RCV — Wajib WO)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">WO-RCV → WO-HLD/WO-RSM → WO-TQC (Segel Box / Defect) → WO-STG / WO-QRT</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'RCV', label: '1. Terima (WO-RCV)' },
              { id: 'HLD_RSM', label: 'Hold Cut-Off & H+1' },
              { id: 'TQC', label: '2. QC & Segel Box (WO-TQC)' },
              { id: 'QRT_STG', label: '3. Staging & Karantina' },
            ].map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} className={`px-3 py-2 rounded-xl text-xs font-semibold ${tab === t.id ? 'bg-emerald-700 text-white' : 'bg-white border'}`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {tab === 'RCV' && (() => {
          const rcvWos = wos.filter((w) => w.woType === 'WO_RCV' && w.whCode === '10');
          const selectedRcvWo = rcvWos.find((w) => w.woNumber === rcvWo);
          const enteredSerialsCount = rcvSerials.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean).length;
          const targetQty = Number(selectedRcvWo?.qtyTarget || 0);
          const unitWeight = Number(selectedRcvWo?.weightGrams || 0);
          const totalTargetWeight = unitWeight * targetQty;

          return (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <form onSubmit={(e) => { e.preventDefault(); execPost('/wms/exec/receive', { woNumber: rcvWo, serialNumbers: rcvSerials.split(/[\n,]+/), isCutOffHold: isCutOff }); }} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                <h2 className="text-sm font-bold">Eksekusi WO-RCV (Vault 10)</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor Perintah Kerja (WO-RCV Aktif)</label>
                  <select required value={rcvWo} onChange={(e) => setRcvWo(e.target.value)} className="w-full px-3 py-2 rounded-xl border font-mono">
                    <option value="">-- Pilih WO-RCV Aktif --</option>
                    {rcvWos.map((w) => <option key={w.id} value={w.woNumber}>{w.woNumber} ({w.rootDocRef || w.ownershipType})</option>)}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-medium text-slate-600">Daftar Serial Number Keping Emas (1 per baris)</label>
                    <span className={`font-mono text-[11px] font-semibold ${targetQty > 0 && enteredSerialsCount === targetQty ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {enteredSerialsCount.toLocaleString('id-ID')} {targetQty > 0 ? `/ ${targetQty.toLocaleString('id-ID')} keping` : 'keping'}
                    </span>
                  </div>
                  <textarea rows={4} required value={rcvSerials} onChange={(e) => setRcvSerials(e.target.value)} placeholder="SN-A500-0001" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <label className="flex items-center gap-2 font-semibold text-amber-700">
                  <input type="checkbox" checked={isCutOff} onChange={(e) => setIsCutOff(e.target.checked)} />
                  Terpotong Jam Cut-Off Harian (Auto-Spawn WO-HLD)
                </label>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">Konfirmasi Terima Fisik</button>
              </form>

              <WoDetailPanel
                wo={selectedRcvWo}
                title="Detail Work Order (WO-RCV)"
                emptyText={
                  rcvWos.length === 0
                    ? 'Belum ada WO-RCV aktif (RELEASED) untuk Vault 10.'
                    : 'Pilih salah satu WO-RCV pada form di samping untuk melihat detailnya.'
                }
              />
            </div>
          );
        })()}

        {tab === 'HLD_RSM' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            <div className="space-y-4">
              <form onSubmit={(e) => { e.preventDefault(); execPost('/wms/exec/hold', { woNumber: hldWo, boxCode: hldBox, sealCode: hldSeal, serialNumbers: hldSerials.split(/[\n,]+/) }); }} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                <h2 className="text-sm font-bold text-amber-700">WO-HLD: Hold Cut-Off ke Quarantine</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor Perintah Hold (WO-HLD Aktif)</label>
                  <select required value={hldWo} onChange={(e) => setHldWo(e.target.value)} className="w-full px-3 py-2 rounded-xl border font-mono">
                    <option value="">-- Pilih WO-HLD Aktif --</option>
                    {wos.filter((w) => w.woType === 'WO_HLD').map((w) => <option key={w.id} value={w.woNumber}>{w.woNumber}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Kode Box Pending</label>
                    <input required value={hldBox} onChange={(e) => setHldBox(e.target.value.toUpperCase())} placeholder="HLD-01" className="w-full px-3 py-2 rounded-xl border font-mono" />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Segel QR Hold</label>
                    <input required value={hldSeal} onChange={(e) => setHldSeal(e.target.value.toUpperCase())} placeholder="SEAL-0049" className="w-full px-3 py-2 rounded-xl border font-mono" />
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Daftar Serial Number yang Di-Hold (1 per baris)</label>
                  <textarea rows={3} required value={hldSerials} onChange={(e) => setHldSerials(e.target.value)} placeholder="SN yang di-Hold" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-amber-600 text-white font-bold">Segel Hold &amp; Simpan Quarantine</button>
              </form>
              <WoDetailPanel compact wo={wos.find((w) => w.woType === 'WO_HLD' && w.woNumber === hldWo)} title="Detail WO-HLD" emptyText="Pilih WO-HLD aktif untuk melihat detail barang yang di-hold." />
            </div>

            <div className="space-y-4">
              <form onSubmit={(e) => { e.preventDefault(); execPost('/wms/exec/resume', { woNumber: rsmWo, holdSealCode: rsmSeal }); }} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                <h2 className="text-sm font-bold text-sky-700">WO-RSM: Resume H+1 (Unseal Hold VOID)</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor Perintah Resume (WO-RSM Aktif)</label>
                  <select required value={rsmWo} onChange={(e) => setRsmWo(e.target.value)} className="w-full px-3 py-2 rounded-xl border font-mono">
                    <option value="">-- Pilih WO-RSM Aktif --</option>
                    {wos.filter((w) => w.woType === 'WO_RSM').map((w) => <option key={w.id} value={w.woNumber}>{w.woNumber}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Scan Segel Hold yang Akan Dibuka (VOID)</label>
                  <input required value={rsmSeal} onChange={(e) => setRsmSeal(e.target.value.toUpperCase())} placeholder="Scan Segel Hold (HOLD_ACTIVE)" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-sky-600 text-white font-bold">Unseal Hold (VOID) &amp; Lanjut QC</button>
              </form>
              <WoDetailPanel compact wo={wos.find((w) => w.woType === 'WO_RSM' && w.woNumber === rsmWo)} title="Detail WO-RSM" emptyText="Pilih WO-RSM aktif untuk melihat detail segel hold & barang." />
            </div>
          </div>
        )}

        {tab === 'TQC' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <form onSubmit={(e) => { e.preventDefault(); execPost('/wms/exec/tag-qc', { woNumber: tqcWo, passedSerials: passText.split(/[\n,]+/), boxCode, sealCode, defectSerials: defectText.split(/[\n,]+/), defectReason, defectPhoto }); }} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
              <h2 className="text-sm font-bold">WO-TQC: Uji Fisik, Kemas Box &amp; Aktivasi Segel QR</h2>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Nomor Perintah QC (WO-TQC Aktif)</label>
                <select required value={tqcWo} onChange={(e) => setTqcWo(e.target.value)} className="w-full px-3 py-2 rounded-xl border font-mono">
                  <option value="">-- Pilih WO-TQC Aktif --</option>
                  {wos.filter((w) => w.woType === 'WO_TQC').map((w) => <option key={w.id} value={w.woNumber}>{w.woNumber}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="font-bold text-emerald-900">Lolos QC (Pass → Seal Box)</div>
                  <div>
                    <label className="block text-[11px] font-medium text-emerald-900 mb-0.5">Daftar SN Lolos QC (1 per baris)</label>
                    <textarea rows={3} value={passText} onChange={(e) => setPassText(e.target.value)} placeholder="SN Lolos QC" className="w-full px-2 py-1.5 rounded-lg border bg-white font-mono" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-emerald-900 mb-0.5">Kode Box Penyimpanan</label>
                    <input value={boxCode} onChange={(e) => setBoxCode(e.target.value.toUpperCase())} placeholder="BOX-01" className="w-full px-2 py-1.5 rounded-lg border bg-white font-mono" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-emerald-900 mb-0.5">Scan Segel QR Fix (UNUSED)</label>
                    <input value={sealCode} onChange={(e) => setSealCode(e.target.value.toUpperCase())} list="unused-seals-wms" placeholder="SEAL-0001" className="w-full px-2 py-1.5 rounded-lg border bg-white font-mono" />
                  </div>
                  <datalist id="unused-seals-wms">{seals.filter((s) => s.status === 'UNUSED').map((s) => <option key={s.id} value={s.sealCode} />)}</datalist>
                </div>
                <div className="space-y-2 p-3 rounded-xl bg-rose-50 border border-rose-200">
                  <div className="font-bold text-rose-900">Gagal QC (Defect → Karantina)</div>
                  <div>
                    <label className="block text-[11px] font-medium text-rose-900 mb-0.5">Daftar SN Defect (opsional)</label>
                    <textarea rows={3} value={defectText} onChange={(e) => setDefectText(e.target.value)} placeholder="SN Defect (opsional)" className="w-full px-2 py-1.5 rounded-lg border bg-white font-mono" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-rose-900 mb-0.5">Alasan Defect</label>
                    <input value={defectReason} onChange={(e) => setDefectReason(e.target.value)} placeholder="Alasan Defect" className="w-full px-2 py-1.5 rounded-lg border bg-white" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-rose-900 mb-0.5">URL / Path Foto Bukti QC</label>
                    <input value={defectPhoto} onChange={(e) => setDefectPhoto(e.target.value)} placeholder="/uploads/qc/defect-01.jpg" className="w-full px-2 py-1.5 rounded-lg border bg-white font-mono" />
                  </div>
                </div>
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">Submit Hasil QC &amp; Aktivasi Segel</button>
            </form>
            <WoDetailPanel wo={wos.find((w) => w.woType === 'WO_TQC' && w.woNumber === tqcWo)} title="Detail Work Order (WO-TQC)" emptyText="Pilih WO-TQC aktif untuk melihat detail barang yang diuji QC." />
          </div>
        )}

        {tab === 'QRT_STG' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            <div className="space-y-4">
              <form onSubmit={(e) => { e.preventDefault(); execPost('/wms/exec/staging', { woNumber: stgWo, sealCode: stgSeal }); }} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                <h2 className="text-sm font-bold">WO-STG: Staging Handover → Auto-Spawn WO-PTW</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor Perintah Staging (WO-STG Aktif)</label>
                  <select required value={stgWo} onChange={(e) => setStgWo(e.target.value)} className="w-full px-3 py-2 rounded-xl border font-mono">
                    <option value="">-- Pilih WO-STG Aktif --</option>
                    {wos.filter((w) => w.woType === 'WO_STG').map((w) => <option key={w.id} value={w.woNumber}>{w.woNumber}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Scan Segel QR Box</label>
                  <input required value={stgSeal} onChange={(e) => setStgSeal(e.target.value.toUpperCase())} placeholder="SEAL-0001" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">Serah Terima Staging → Terbit WO-PTW</button>
              </form>
              <WoDetailPanel compact wo={wos.find((w) => w.woType === 'WO_STG' && w.woNumber === stgWo)} title="Detail WO-STG" emptyText="Pilih WO-STG aktif untuk melihat detail box & segel serah terima." />
            </div>

            <div className="space-y-4">
              <form onSubmit={(e) => { e.preventDefault(); execPost('/wms/exec/quarantine', { woNumber: qrtWo, action: qrtAction, serialNumbers: qrtSerials.split(/[\n,]+/) }); }} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                <h2 className="text-sm font-bold text-rose-700">WO-QRT: Disposisi Karantina Defect</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nomor Perintah Karantina (WO-QRT Aktif)</label>
                  <select required value={qrtWo} onChange={(e) => setQrtWo(e.target.value)} className="w-full px-3 py-2 rounded-xl border font-mono">
                    <option value="">-- Pilih WO-QRT Aktif --</option>
                    {wos.filter((w) => w.woType === 'WO_QRT').map((w) => <option key={w.id} value={w.woNumber}>{w.woNumber}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Keputusan Disposisi Karantina</label>
                  <select value={qrtAction} onChange={(e) => setQrtAction(e.target.value)} className="w-full px-3 py-2 rounded-xl border font-semibold">
                    <option value="RETURN_VENDOR">Retur ke Produsen (Terbit SJ-RTR)</option>
                    <option value="RE_QC">Re-QC (Auto-Spawn WO-TQC Baru)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Daftar Serial Number Defect (1 per baris)</label>
                  <textarea rows={3} required value={qrtSerials} onChange={(e) => setQrtSerials(e.target.value)} placeholder="SN Defect" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-rose-600 text-white font-bold">Eksekusi Disposisi Karantina</button>
              </form>
              <WoDetailPanel compact wo={wos.find((w) => w.woType === 'WO_QRT' && w.woNumber === qrtWo)} title="Detail WO-QRT" emptyText="Pilih WO-QRT aktif untuk melihat detail barang defect." />
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
