'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import WoDetailPanel from '@/components/wo/WoDetailPanel';
import { getOfflineQueue, enqueueOfflineTx, clearOfflineQueue } from '@/lib/offlineQueue';
import { Layers, Wifi, WifiOff, RefreshCw } from 'lucide-react';

export default function WmsExecCustodianPage() {
  const { scannerId } = useAuth();
  const [tab, setTab] = useState('PTW'); // PTW | TOP | MOV
  const [offlineMode, setOfflineMode] = useState(false);
  const [queue, setQueue] = useState([]);
  const [wos, setWos] = useState([]);
  const [cabinets, setCabinets] = useState([]);
  const [seals, setSeals] = useState([]);

  const [ptwForm, setPtwForm] = useState({ woNumber: '', cabinetQrOrCode: '10V3A01', sealCode: '' });
  const [topForm, setTopForm] = useState({ woNumber: '', oldSealCode: '', newSealCode: '', addedText: '' });
  const [movForm, setMovForm] = useState({
    woNumber: '',
    mode: 'FULL',
    sealCode: '',
    destCabinetQrOrCode: '10V3A02',
    moveText: '',
    targetBoxCode: 'BOX-02',
    targetSealCode: '',
    remainingNewSealCode: '',
  });

  const loadData = async () => {
    setQueue(getOfflineQueue());
    try {
      const [wRes, mRes] = await Promise.all([apiClient.get('/wms/work-orders?status=RELEASED'), apiClient.get('/wms/master')]);
      const list = wRes.data || [];
      setWos(list);
      setCabinets((mRes.data?.cabinets || []).filter((c) => c.warehouseCode === '10'));
      setSeals(mRes.data?.seals || []);
      const firstPtw = list.find((w) => w.woType === 'WO_PTW' && w.whCode === '10');
      if (firstPtw) {
        setPtwForm((p) => ({ ...p, woNumber: firstPtw.woNumber, sealCode: firstPtw.payload?.sealCode || p.sealCode }));
      }
      const firstTop = list.find((w) => w.woType === 'WO_TOP');
      if (firstTop) setTopForm((p) => ({ ...p, woNumber: firstTop.woNumber }));
      const firstMov = list.find((w) => w.woType === 'WO_MOV');
      if (firstMov) setMovForm((p) => ({ ...p, woNumber: firstMov.woNumber }));
    } catch {
      showToast.error('Gagal memuat data Custodian');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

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
      const res = await apiClient.post('/wms/exec/putaway', ptwForm);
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
    const payload = { ...movForm, moveSerialNumbers: movForm.moveText.split(/[\n,]+/) };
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
              Eksekusi Penyimpanan, Top-Up &amp; Mutasi Vault (ROLE-CST)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">Mendukung Mode Offline-First Vault (FR-08) &amp; Sinkronisasi FIFO saat kembali online.</p>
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
            { id: 'PTW', label: 'WO-PTW (Put-Away Box)' },
            { id: 'TOP', label: 'WO-TOP (Top-Up Box)' },
            { id: 'MOV', label: 'WO-MOV (Mutasi Lemari)' },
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
                <select required value={ptwForm.woNumber} onChange={(e) => setPtwForm({ ...ptwForm, woNumber: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono">
                  <option value="">-- Pilih WO-PTW Vault --</option>
                  {wos.filter((w) => w.woType === 'WO_PTW' && w.whCode === '10').map((w) => <option key={w.id} value={w.woNumber}>{w.woNumber} ({w.payload?.boxCode || '-'})</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Scan QR / Pilih Lemari Tujuan</label>
                <select value={ptwForm.cabinetQrOrCode} onChange={(e) => setPtwForm({ ...ptwForm, cabinetQrOrCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono">
                  {cabinets.map((c) => <option key={c.id} value={c.code}>{c.code} ({c.qrCode}) — {JSON.stringify(c.allowedRules)}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Scan QR Segel Box</label>
                <input required value={ptwForm.sealCode} onChange={(e) => setPtwForm({ ...ptwForm, sealCode: e.target.value.toUpperCase() })} placeholder="SEAL-0001" className="w-full px-3 py-2 rounded-xl border font-mono" />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">
                {offlineMode ? 'Simpan ke Antrian Offline' : 'Eksekusi Put-Away (IN-VAULT)'}
              </button>
            </form>
            <WoDetailPanel
              wo={wos.find((w) => w.woType === 'WO_PTW' && w.whCode === '10' && w.woNumber === ptwForm.woNumber)}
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
                <select required value={topForm.woNumber} onChange={(e) => setTopForm({ ...topForm, woNumber: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono">
                  <option value="">-- Pilih WO-TOP Aktif --</option>
                  {wos.filter((w) => w.woType === 'WO_TOP').map((w) => <option key={w.id} value={w.woNumber}>{w.woNumber}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Scan Segel Lama Aktif (Akan Di-VOID)</label>
                <select required value={topForm.oldSealCode} onChange={(e) => setTopForm({ ...topForm, oldSealCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono">
                  <option value="">-- Pilih Segel Lama Aktif --</option>
                  {seals.filter((s) => s.status === 'ACTIVE').map((s) => <option key={s.id} value={s.sealCode}>{s.sealCode}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Daftar Serial Number Tambahan (1 per baris)</label>
                <textarea rows={3} required value={topForm.addedText} onChange={(e) => setTopForm({ ...topForm, addedText: e.target.value })} placeholder="SN-A500-0006" className="w-full px-3 py-2 rounded-xl border font-mono" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Scan Segel QR Baru (UNUSED)</label>
                <input required value={topForm.newSealCode} onChange={(e) => setTopForm({ ...topForm, newSealCode: e.target.value.toUpperCase() })} placeholder="SEAL-0002" className="w-full px-3 py-2 rounded-xl border font-mono" />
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

        {tab === 'MOV' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <form onSubmit={handleMove} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
              <h2 className="text-sm font-bold">WO-MOV: Mutasi Antar-Lemari (Penuh / Sebagian)</h2>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Nomor Perintah Mutasi (WO-MOV Aktif)</label>
                <select required value={movForm.woNumber} onChange={(e) => setMovForm({ ...movForm, woNumber: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono">
                  <option value="">-- Pilih WO-MOV Aktif --</option>
                  {wos.filter((w) => w.woType === 'WO_MOV').map((w) => <option key={w.id} value={w.woNumber}>{w.woNumber}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Metode Mutasi</label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setMovForm({ ...movForm, mode: 'FULL' })} className={`flex-1 py-2 rounded-xl border font-bold ${movForm.mode === 'FULL' ? 'bg-sky-600 text-white' : ''}`}>Penuh (Tanpa Rusak Segel)</button>
                  <button type="button" onClick={() => setMovForm({ ...movForm, mode: 'PARTIAL' })} className={`flex-1 py-2 rounded-xl border font-bold ${movForm.mode === 'PARTIAL' ? 'bg-amber-600 text-white' : ''}`}>Sebagian (Re-Seal)</button>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Scan Segel QR Box Sumber</label>
                <select required value={movForm.sealCode} onChange={(e) => setMovForm({ ...movForm, sealCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono">
                  <option value="">-- Pilih Segel Box Aktif --</option>
                  {seals.filter((s) => s.status === 'ACTIVE').map((s) => <option key={s.id} value={s.sealCode}>{s.sealCode}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Lemari Tujuan Mutasi</label>
                <select value={movForm.destCabinetQrOrCode} onChange={(e) => setMovForm({ ...movForm, destCabinetQrOrCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono">
                  {cabinets.map((c) => <option key={c.id} value={c.code}>{c.code} — {JSON.stringify(c.allowedRules)}</option>)}
                </select>
              </div>
              {movForm.mode === 'PARTIAL' && (
                <>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Daftar Serial Number yang Dipindah (1 per baris)</label>
                    <textarea rows={2} value={movForm.moveText} onChange={(e) => setMovForm({ ...movForm, moveText: e.target.value })} placeholder="SN-A500-0001" className="w-full px-3 py-2 rounded-xl border font-mono" />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Kode Box Tujuan</label>
                      <input value={movForm.targetBoxCode} onChange={(e) => setMovForm({ ...movForm, targetBoxCode: e.target.value.toUpperCase() })} placeholder="BOX-02" className="w-full px-2 py-2 rounded-xl border font-mono" />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Segel Baru Box Tujuan</label>
                      <input value={movForm.targetSealCode} onChange={(e) => setMovForm({ ...movForm, targetSealCode: e.target.value.toUpperCase() })} placeholder="SEAL-0003" className="w-full px-2 py-2 rounded-xl border font-mono" />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Segel Baru Sisa Box Asal</label>
                      <input value={movForm.remainingNewSealCode} onChange={(e) => setMovForm({ ...movForm, remainingNewSealCode: e.target.value.toUpperCase() })} placeholder="SEAL-0004" className="w-full px-2 py-2 rounded-xl border font-mono" />
                    </div>
                  </div>
                </>
              )}
              <button type="submit" className="w-full py-2.5 rounded-xl bg-sky-600 text-white font-bold">Eksekusi Mutasi</button>
            </form>
            <WoDetailPanel
              wo={wos.find((w) => w.woType === 'WO_MOV' && w.woNumber === movForm.woNumber)}
              title="Detail Work Order (WO-MOV)"
              emptyText="Pilih WO-MOV aktif untuk melihat detail barang dan lemari tujuan mutasi."
            />
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
