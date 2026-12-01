'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { ClipboardCheck, Plus, Snowflake, ScanLine, FileCheck2, AlertTriangle, CheckCircle2 } from 'lucide-react';

export default function StockOpnamePage() {
  const { user, isReadOnly } = useAuth();
  const [plans, setPlans] = useState([]);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [variance, setVariance] = useState(null);
  const [showNew, setShowNew] = useState(false);

  const [newForm, setNewForm] = useState({
    method: 'FULL',
    isBlindCount: true,
    scopeProducts: ['A', 'B', 'C'],
    notes: '',
  });

  const [countForm, setCountForm] = useState({
    drawerCode: '10-V1A-02-3-B2',
    itemId: '',
    countRound: 1,
    scanMethod: 'QR',
    photoUrl: '',
  });

  const [adjForm, setAdjForm] = useState({
    itemId: '',
    varianceType: 'MISSING',
    amountIdr: 0,
    rootCauseCategory: 'SELISIH_FISIK',
    rootCauseDetails: '',
    evidenceUrl: '',
  });

  const loadPlans = async () => {
    try {
      const res = await apiClient.get('/stock-opname');
      setPlans(res.data || []);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal memuat rencana Stock Opname');
    }
  };

  const loadPlanDetail = async (id) => {
    try {
      const res = await apiClient.get(`/stock-opname/${id}`);
      setSelectedPlan(res.data);
      const vRes = await apiClient.get(`/stock-opname/${id}/variance`);
      setVariance(vRes.data);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal memuat detail opname');
    }
  };

  useEffect(() => {
    loadPlans();
  }, []);

  const handleCreatePlan = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/stock-opname', newForm);
      showToast.success(res.message);
      setShowNew(false);
      loadPlans();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal membuat rencana opname');
    }
  };

  const handleAction = async (id, action) => {
    try {
      const res = await apiClient.post(`/stock-opname/${id}/${action}`);
      showToast.success(res.message);
      loadPlans();
      loadPlanDetail(id);
    } catch (err) {
      showToast.error(err.response?.data?.message || `Gagal ${action}`);
    }
  };

  const handleRecordCount = async (e) => {
    e.preventDefault();
    if (!selectedPlan) return;
    if (countForm.scanMethod === 'MANUAL' && !countForm.photoUrl) {
      showToast.error('Fallback Manual wajib menyertakan URL/path foto bukti (SOC-004)');
      return;
    }
    try {
      const res = await apiClient.post(`/stock-opname/${selectedPlan.id}/count`, countForm);
      showToast.success(res.message);
      setCountForm({ ...countForm, itemId: '', photoUrl: '' });
      loadPlanDetail(selectedPlan.id);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal mencatat count');
    }
  };

  const handleCreateAdjustment = async (e) => {
    e.preventDefault();
    if (!selectedPlan) return;
    try {
      const res = await apiClient.post(`/stock-opname/${selectedPlan.id}/adjustment`, {
        ...adjForm,
        amountIdr: Number(adjForm.amountIdr),
      });
      showToast.success(res.message);
      setAdjForm({ ...adjForm, itemId: '', rootCauseDetails: '' });
      loadPlanDetail(selectedPlan.id);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal membuat adjustment');
    }
  };

  const handleApproveAdjustment = async (adjId) => {
    try {
      const res = await apiClient.post(`/stock-opname/adjustments/${adjId}/approve`);
      showToast.success(res.message);
      loadPlanDetail(selectedPlan.id);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menyetujui adjustment');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <ClipboardCheck className="w-6 h-6 text-emerald-700" />
              Stock Opname, Freeze & BASO (UAT-02)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              4 Metode (FULL, CYCLE_ABC, SURPRISE, EXCEPTION), Freeze & Suspend WO, Blind Count (QR/RFID/Manual+Foto), Recount, Adjustment Berjenjang, & BASO
            </p>
          </div>
          {!isReadOnly && (
            <button
              onClick={() => setShowNew(true)}
              className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Buat Rencana Opname
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Daftar Rencana Opname</h2>
            <div className="space-y-2">
              {plans.map((p) => (
                <div
                  key={p.id}
                  onClick={() => loadPlanDetail(p.id)}
                  className={`p-3 rounded-xl border cursor-pointer text-xs transition ${selectedPlan?.id === p.id ? 'border-emerald-600 bg-emerald-50/50' : 'border-slate-200 hover:bg-slate-50'}`}
                >
                  <div className="flex items-center justify-between font-bold text-slate-900">
                    <span>{p.planNumber}</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px]">{p.status}</span>
                  </div>
                  <div className="text-slate-500 mt-1">
                    Metode: {p.method} • Blind: {p.isBlindCount ? 'Ya' : 'Tidak'}
                  </div>
                  {p.basoNumber && <div className="text-emerald-700 font-semibold mt-1">BASO: {p.basoNumber}</div>}
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 space-y-4">
            {selectedPlan ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
                  <div>
                    <div className="text-base font-bold text-slate-900">{selectedPlan.planNumber}</div>
                    <div className="text-xs text-slate-500">
                      Status: <b>{selectedPlan.status}</b> • Gudang {selectedPlan.warehouseCode} • Blind Count: {selectedPlan.blindCountActive ? 'AKTIF (Saldo Disembunyikan)' : 'Terbuka'}
                    </div>
                  </div>
                  {!isReadOnly && (
                    <div className="flex flex-wrap gap-2">
                      {selectedPlan.status === 'DRAFT' && (
                        <button onClick={() => handleAction(selectedPlan.id, 'approve')} className="px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold">Approve</button>
                      )}
                      {['DRAFT', 'APPROVED'].includes(selectedPlan.status) && (
                        <button onClick={() => handleAction(selectedPlan.id, 'freeze')} className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold flex items-center gap-1">
                          <Snowflake className="w-3.5 h-3.5" /> Freeze & Snapshot
                        </button>
                      )}
                      {['IN_PROGRESS', 'RECOUNTING', 'COUNTING_DONE'].includes(selectedPlan.status) && (
                        <button onClick={() => handleAction(selectedPlan.id, 'close')} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1">
                          <FileCheck2 className="w-3.5 h-3.5" /> Close & Terbitkan BASO
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Form Blind Count / Recount */}
                {!isReadOnly && ['IN_PROGRESS', 'RECOUNTING'].includes(selectedPlan.status) && (
                  <form onSubmit={handleRecordCount} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <ScanLine className="w-4 h-4 text-emerald-700" />
                      Input Counting (Blind Count / Recount / Fallback Manual)
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <input required placeholder="Lokasi Bin (10-V1A-02-3-B2)" value={countForm.drawerCode} onChange={(e) => setCountForm({ ...countForm, drawerCode: e.target.value })} className="px-3 py-2 rounded-lg border bg-white" />
                      <input required placeholder="Serial Emas" value={countForm.itemId} onChange={(e) => setCountForm({ ...countForm, itemId: e.target.value.toUpperCase() })} className="px-3 py-2 rounded-lg border bg-white font-mono" />
                      <select value={countForm.countRound} onChange={(e) => setCountForm({ ...countForm, countRound: Number(e.target.value) })} className="px-3 py-2 rounded-lg border bg-white">
                        <option value={1}>Hitung Awal (Round 1)</option>
                        <option value={2}>Recount (Tim Berbeda)</option>
                      </select>
                      <select value={countForm.scanMethod} onChange={(e) => setCountForm({ ...countForm, scanMethod: e.target.value })} className="px-3 py-2 rounded-lg border bg-white">
                        <option value="QR">Scan QR (Vault)</option>
                        <option value="RFID">Bulk RFID (Hub)</option>
                        <option value="MANUAL">Manual Fallback (+Foto)</option>
                      </select>
                      {countForm.scanMethod === 'MANUAL' && (
                        <input required placeholder="URL Foto Bukti Label Rusak" value={countForm.photoUrl} onChange={(e) => setCountForm({ ...countForm, photoUrl: e.target.value })} className="col-span-2 sm:col-span-3 px-3 py-2 rounded-lg border bg-white" />
                      )}
                      <button type="submit" className="px-3 py-2 rounded-lg bg-emerald-700 text-white font-semibold">Simpan Scan</button>
                    </div>
                  </form>
                )}

                {/* Ringkasan Variance */}
                {variance && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-slate-50 border">
                      <div className="text-slate-500">Terhitung</div>
                      <div className="text-lg font-bold text-slate-900">{variance.totalCountedUnique}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                      <div className="text-amber-700">Misplaced</div>
                      <div className="text-lg font-bold text-amber-900">{variance.misplaced?.length || 0}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                      <div className="text-rose-700">Pelanggaran Segregasi</div>
                      <div className="text-lg font-bold text-rose-900">{variance.segregationBreaches?.length || 0}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200">
                      <div className="text-red-700">Missing (Selisih)</div>
                      <div className="text-lg font-bold text-red-900">{variance.missing?.length || 0}</div>
                    </div>
                  </div>
                )}

                {/* Adjustment & Root Cause (SOV-004 & SOA-001) */}
                {!isReadOnly && selectedPlan.status !== 'CLOSED' && (
                  <form onSubmit={handleCreateAdjustment} className="p-4 rounded-xl bg-amber-50/60 border border-amber-200 space-y-3 text-xs">
                    <div className="font-bold text-amber-900 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" />
                      Usulan Adjustment Berjenjang (Wajib Root Cause Analysis • &gt; Rp 50 Jt ke Direktur)
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <input placeholder="Serial Terdampak" value={adjForm.itemId} onChange={(e) => setAdjForm({ ...adjForm, itemId: e.target.value.toUpperCase() })} className="px-3 py-2 rounded-lg border bg-white font-mono" />
                      <input type="number" placeholder="Nilai Selisih (Rp)" value={adjForm.amountIdr} onChange={(e) => setAdjForm({ ...adjForm, amountIdr: e.target.value })} className="px-3 py-2 rounded-lg border bg-white" />
                      <input required placeholder="Kategori Root Cause" value={adjForm.rootCauseCategory} onChange={(e) => setAdjForm({ ...adjForm, rootCauseCategory: e.target.value })} className="px-3 py-2 rounded-lg border bg-white" />
                      <input required placeholder="Kronologi & Bukti (CCTV / Log WO)" value={adjForm.rootCauseDetails} onChange={(e) => setAdjForm({ ...adjForm, rootCauseDetails: e.target.value })} className="col-span-2 px-3 py-2 rounded-lg border bg-white" />
                      <button type="submit" className="px-3 py-2 rounded-lg bg-amber-600 text-white font-semibold">Ajukan Adjustment</button>
                    </div>
                  </form>
                )}

                {/* Daftar Adjustment */}
                {(selectedPlan.adjustments || []).length > 0 && (
                  <div className="space-y-2 text-xs">
                    <div className="font-bold text-slate-800">Daftar Adjustment Opname:</div>
                    {selectedPlan.adjustments.map((a) => (
                      <div key={a.id} className="p-3 rounded-xl border flex items-center justify-between">
                        <div>
                          <div className="font-mono font-bold">{a.adjustmentNumber} • Rp {Number(a.amountIdr).toLocaleString('id-ID')}</div>
                          <div className="text-slate-500">{a.rootCauseCategory}: {a.rootCauseDetails}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{a.status}</span>
                          {!isReadOnly && a.status === 'PENDING' && user?.id !== a.makerId && (
                            <button onClick={() => handleApproveAdjustment(a.id)} className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Approve
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
                Pilih rencana Stock Opname di sebelah kiri untuk melihat detail, melakukan Freeze, Blind Count, Adjustment, atau menerbitkan BASO.
              </div>
            )}
          </div>
        </div>

        {showNew && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <form onSubmit={handleCreatePlan} className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900">Buat Rencana Stock Opname</h3>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Metode Opname</label>
                  <select value={newForm.method} onChange={(e) => setNewForm({ ...newForm, method: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200">
                    <option value="FULL">FULL (Full Count)</option>
                    <option value="CYCLE_ABC">CYCLE_ABC (Cycle Count ABC)</option>
                    <option value="SURPRISE">SURPRISE (Surprise Count tanpa notif dini)</option>
                    <option value="EXCEPTION">EXCEPTION (Spot Check Insiden)</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 font-medium text-slate-700">
                  <input type="checkbox" checked={newForm.isBlindCount} onChange={(e) => setNewForm({ ...newForm, isBlindCount: e.target.checked })} />
                  Aktifkan Blind Count (Sembunyikan Saldo Sistem)
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowNew(false)} className="px-4 py-2 rounded-xl border text-xs font-semibold">Batal</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold">Simpan</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
