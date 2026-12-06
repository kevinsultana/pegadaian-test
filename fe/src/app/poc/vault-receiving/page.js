'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { QrCode, PlusCircle, PackageMinus, RefreshCw } from 'lucide-react';

export default function PocVaultReceivingPage() {
  const [tab, setTab] = useState('INBOUND'); // INBOUND | TOPUP | OUTBOUND
  const [boxes, setBoxes] = useState([]);
  const [seals, setSeals] = useState([]);

  // UC-03 Inbound Box Baru
  const [inForm, setInForm] = useState({
    boxCode: 'BOX-01',
    brandCode: 'A',
    weightGrams: 500,
    serialsText: 'SN-A500-0001\nSN-A500-0002\nSN-A500-0003\nSN-A500-0004\nSN-A500-0005',
    sealCode: 'SEAL-0001',
  });

  // UC-04 Top-Up Box Existing
  const [topForm, setTopForm] = useState({
    oldSealCode: '',
    newSealCode: 'SEAL-0002',
    addedText: 'SN-A500-0006\nSN-A500-0007\nSN-A500-0008\nSN-A500-0009\nSN-A500-0010',
  });

  // UC-08 & UC-09 Outbound
  const [outMode, setOutMode] = useState('ALL'); // ALL | PARTIAL
  const [outSealCode, setOutSealCode] = useState('');
  const [outReleaseSerials, setOutReleaseSerials] = useState([]);
  const [outNewSealCode, setOutNewSealCode] = useState('');

  const loadData = async () => {
    try {
      const [bRes, sRes] = await Promise.all([apiClient.get('/poc/boxes'), apiClient.get('/poc/seals')]);
      setBoxes(bRes.data || []);
      setSeals(sRes.data || []);
    } catch {
      showToast.error('Gagal memuat data box & segel');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleInbound = async (e) => {
    e.preventDefault();
    try {
      const serialNumbers = inForm.serialsText.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
      const res = await apiClient.post('/poc/vault/inbound-box', {
        boxCode: inForm.boxCode,
        brandCode: inForm.brandCode,
        weightGrams: Number(inForm.weightGrams),
        serialNumbers,
        sealCode: inForm.sealCode,
      });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Inbound gagal');
    }
  };

  const handleTopup = async (e) => {
    e.preventDefault();
    try {
      const addedSerialNumbers = topForm.addedText.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
      const res = await apiClient.post('/poc/vault/topup-box', {
        oldSealCode: topForm.oldSealCode,
        newSealCode: topForm.newSealCode,
        addedSerialNumbers,
      });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Top-Up gagal');
    }
  };

  const selectedOutBox = boxes.find((b) => b.seals?.some((s) => s.status === 'ACTIVE' && s.sealCode === outSealCode));

  const handleOutbound = async (e) => {
    e.preventDefault();
    try {
      if (outMode === 'ALL') {
        const res = await apiClient.post('/poc/vault/outbound-all', { sealCode: outSealCode });
        showToast.success(res.message);
      } else {
        const res = await apiClient.post('/poc/vault/outbound-partial', {
          oldSealCode: outSealCode,
          releaseSerialNumbers: outReleaseSerials,
          remainingNewSealCode: outNewSealCode || undefined,
        });
        showToast.success(res.message);
      }
      setOutReleaseSerials([]);
      setOutNewSealCode('');
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Outbound gagal');
    }
  };

  const activeSeals = seals.filter((s) => s.status === 'ACTIVE');
  const unusedSeals = seals.filter((s) => s.status === 'UNUSED');

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <QrCode className="w-6 h-6 text-emerald-700" />
              Petugas Penerimaan &amp; Pengeluaran Vault (ROLE_RCV)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              UC-03 Inbound Box Baru, UC-04 Top-Up (Unseal → Re-Seal), UC-08 Outbound All, &amp; UC-09 Partial Outbound.
            </p>
          </div>
          <div className="flex gap-2">
            {[
              { id: 'INBOUND', label: 'UC-03 Inbound Box Baru' },
              { id: 'TOPUP', label: 'UC-04 Top-Up (Re-Seal)' },
              { id: 'OUTBOUND', label: 'UC-08/09 Pengeluaran' },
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
            {tab === 'INBOUND' && (
              <form onSubmit={handleInbound} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <PlusCircle className="w-4 h-4 text-emerald-700" /> UC-03: Registrasi Box Baru &amp; Aktivasi Segel QR
                </h2>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Kode Box</label>
                    <input required value={inForm.boxCode} onChange={(e) => setInForm({ ...inForm, boxCode: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-xl border font-mono" />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Merek</label>
                    <select value={inForm.brandCode} onChange={(e) => setInForm({ ...inForm, brandCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                      <option value="A">Merk A (ANTAM)</option>
                      <option value="B">Merk B (UBS)</option>
                      <option value="C">Merk C (Galeri 24)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Denom (gr)</label>
                    <select value={inForm.weightGrams} onChange={(e) => setInForm({ ...inForm, weightGrams: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border">
                      <option value={100}>100 gr</option>
                      <option value={500}>500 gr</option>
                      <option value={1000}>1000 gr</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Scan / Input Serial Number Keping (1 per baris)</label>
                  <textarea rows={4} required value={inForm.serialsText} onChange={(e) => setInForm({ ...inForm, serialsText: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Scan Segel QR Fix (Belum Terpakai)</label>
                  <input required value={inForm.sealCode} onChange={(e) => setInForm({ ...inForm, sealCode: e.target.value.toUpperCase() })} list="unused-seals" className="w-full px-3 py-2 rounded-xl border font-mono" />
                  <datalist id="unused-seals">
                    {unusedSeals.map((s) => <option key={s.id} value={s.sealCode} />)}
                  </datalist>
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">
                  Aktifkan Segel QR &amp; Seal Box (SEALED)
                </button>
              </form>
            )}

            {tab === 'TOPUP' && (
              <form onSubmit={handleTopup} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-amber-600" /> UC-04: Top-Up ke Box Existing (Unseal → Tambah → Re-Seal)
                </h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Scan QR Segel Lama (Akan Di-VOID)</label>
                  <select required value={topForm.oldSealCode} onChange={(e) => setTopForm({ ...topForm, oldSealCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono">
                    <option value="">-- Pilih Segel Aktif --</option>
                    {activeSeals.map((s) => <option key={s.id} value={s.sealCode}>{s.sealCode}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Serial Number Tambahan (1 per baris)</label>
                  <textarea rows={4} required value={topForm.addedText} onChange={(e) => setTopForm({ ...topForm, addedText: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Scan QR Segel Baru</label>
                  <input required value={topForm.newSealCode} onChange={(e) => setTopForm({ ...topForm, newSealCode: e.target.value.toUpperCase() })} list="unused-seals" className="w-full px-3 py-2 rounded-xl border font-mono" />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-amber-600 text-white font-bold">
                  Unseal Segel Lama (VOID) &amp; Aktivasi Segel Baru
                </button>
              </form>
            )}

            {tab === 'OUTBOUND' && (
              <form onSubmit={handleOutbound} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <PackageMinus className="w-4 h-4 text-rose-600" /> UC-08 &amp; UC-09: Pengeluaran Penuh / Sebagian
                </h2>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setOutMode('ALL')} className={`flex-1 py-2 rounded-xl font-bold border ${outMode === 'ALL' ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-700'}`}>
                    UC-08: Outbound All (Penuh)
                  </button>
                  <button type="button" onClick={() => setOutMode('PARTIAL')} className={`flex-1 py-2 rounded-xl font-bold border ${outMode === 'PARTIAL' ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-700'}`}>
                    UC-09: Partial &amp; Re-Seal Sisa
                  </button>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Scan QR Segel Box</label>
                  <select required value={outSealCode} onChange={(e) => { setOutSealCode(e.target.value); setOutReleaseSerials([]); }} className="w-full px-3 py-2 rounded-xl border font-mono">
                    <option value="">-- Pilih Segel Aktif --</option>
                    {activeSeals.map((s) => <option key={s.id} value={s.sealCode}>{s.sealCode}</option>)}
                  </select>
                </div>

                {outMode === 'PARTIAL' && selectedOutBox && (
                  <>
                    <div className="p-3 rounded-xl bg-slate-50 border space-y-1.5">
                      <div className="font-bold text-slate-700">Pilih SN yang Dikeluarkan ({selectedOutBox.boxCode}):</div>
                      <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                        {(selectedOutBox.items || []).map((it) => (
                          <label key={it.id} className="flex items-center gap-1.5 p-1.5 rounded bg-white border font-mono text-[11px] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={outReleaseSerials.includes(it.id)}
                              onChange={() => {
                                setOutReleaseSerials((prev) =>
                                  prev.includes(it.id) ? prev.filter((x) => x !== it.id) : [...prev, it.id]
                                );
                              }}
                            />
                            <span>{it.id}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Scan Segel QR Baru untuk Sisa Keping (Wajib bila ada sisa)</label>
                      <input value={outNewSealCode} onChange={(e) => setOutNewSealCode(e.target.value.toUpperCase())} list="unused-seals" placeholder="SEAL-XXXX" className="w-full px-3 py-2 rounded-xl border font-mono" />
                    </div>
                  </>
                )}

                <button type="submit" className="w-full py-2.5 rounded-xl bg-rose-600 text-white font-bold">
                  Eksekusi Pengeluaran &amp; Void Segel Lama
                </button>
              </form>
            )}
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Daftar Box &amp; Status Segel QR Saat Ini</h3>
            <div className="space-y-2.5 max-h-[500px] overflow-y-auto">
              {boxes.length === 0 ? (
                <div className="py-8 text-center text-slate-400">Belum ada Box terdaftar. Mulai dengan UC-03 Inbound Box Baru.</div>
              ) : (
                boxes.map((b) => {
                  const activeSeal = b.seals?.find((s) => s.status === 'ACTIVE');
                  return (
                    <div key={b.id} className="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-sm text-slate-900">{b.boxCode}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${b.status === 'IN_VAULT' ? 'bg-emerald-100 text-emerald-800' : b.status === 'SEALED' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
                          {b.status}
                        </span>
                      </div>
                      <div className="text-slate-600">
                        Merk <b>{b.brandCode}</b> • {b.weightGrams}g × <b>{b.items?.length || 0} keping</b> • Lemari: <b>{b.cabinet?.code || 'Belum Put-Away'}</b>
                      </div>
                      <div className="font-mono text-[11px] text-emerald-700">
                        Segel Aktif: <b>{activeSeal?.sealCode || 'TIDAK ADA (EMPTY)'}</b>
                      </div>
                      <div className="flex flex-wrap gap-1 pt-1">
                        {(b.items || []).map((it) => (
                          <span key={it.id} className="px-1.5 py-0.5 rounded bg-slate-100 font-mono text-[10px]">{it.id}</span>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
