'use client';

import React, { useCallback, useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast, confirmAction } from '@/lib/alerts';
import {
  PageHeader,
  StatCard,
  StatusBadge,
  Modal,
  EmptyState,
} from '@/components/ui';
import {
  ClipboardCheck,
  Plus,
  Snowflake,
  ScanLine,
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  RefreshCw,
} from 'lucide-react';

export default function StockOpnamePage() {
  const { user, isReadOnly } = useAuth();
  const [plans, setPlans] = useState([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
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

  const reloadPlans = useCallback(async () => {
    setLoadingPlans(true);
    try {
      const res = await apiClient.get('/stock-opname');
      setPlans(res.data || []);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal memuat rencana Stock Opname');
    } finally {
      setLoadingPlans(false);
    }
  }, []);

  const loadPlanDetail = useCallback(async (id) => {
    try {
      const [res, vRes] = await Promise.all([
        apiClient.get(`/stock-opname/${id}`),
        apiClient.get(`/stock-opname/${id}/variance`),
      ]);
      setSelectedPlan(res.data);
      setVariance(vRes.data);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal memuat detail opname');
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiClient
      .get('/stock-opname')
      .then((res) => {
        if (active) setPlans(res.data || []);
      })
      .catch((err) => {
        if (active) showToast.error(err.response?.data?.message || 'Gagal memuat rencana Stock Opname');
      })
      .finally(() => {
        if (active) setLoadingPlans(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCreatePlan = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/stock-opname', newForm);
      showToast.success(res.message);
      setShowNew(false);
      reloadPlans();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal membuat rencana opname');
    }
  };

  const handleAction = async (id, action) => {
    if (action === 'freeze') {
      const ok = await confirmAction({
        title: 'Freeze & Ambil Snapshot Opname?',
        text: 'Mutasi pada lemari ruang lingkup opname akan dibekukan sementara hingga opname selesai.',
        confirmText: 'Freeze & Snapshot',
        tone: 'warn',
      });
      if (!ok) return;
    } else if (action === 'close') {
      const ok = await confirmAction({
        title: 'Tutup Opname & Terbitkan BASO?',
        text: 'Pastikan seluruh selisih/adjustment telah disetujui sebelum menerbitkan BASO.',
        confirmText: 'Close & Terbitkan BASO',
        tone: 'primary',
      });
      if (!ok) return;
    }

    try {
      const res = await apiClient.post(`/stock-opname/${id}/${action}`);
      showToast.success(res.message);
      reloadPlans();
      loadPlanDetail(id);
    } catch (err) {
      showToast.error(err.response?.data?.message || `Gagal ${action}`);
    }
  };

  const handleRecordCount = async (e) => {
    e.preventDefault();
    if (!selectedPlan) return;
    if (countForm.scanMethod === 'MANUAL' && !countForm.photoUrl) {
      showToast.error('Pencatatan manual wajib menyertakan URL/path foto bukti.');
      return;
    }
    try {
      const res = await apiClient.post(`/stock-opname/${selectedPlan.id}/count`, countForm);
      showToast.success(res.message);
      setCountForm((prev) => ({ ...prev, itemId: '', photoUrl: '' }));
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
      setAdjForm((prev) => ({ ...prev, itemId: '', rootCauseDetails: '' }));
      loadPlanDetail(selectedPlan.id);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal mengajukan adjustment');
    }
  };

  const handleApproveAdjustment = async (adjId) => {
    try {
      const res = await apiClient.post(`/stock-opname/adjustments/${adjId}/approve`);
      showToast.success(res.message);
      if (selectedPlan) loadPlanDetail(selectedPlan.id);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal approve adjustment');
    }
  };

  const inputCls =
    'w-full min-h-[40px] sm:min-h-[36px] px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]';

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <PageHeader
          title="Stock Opname, Blind Count &amp; BASO"
          subtitle="Perencanaan opname berkala, pembekuan mutasi sementara, penghitungan fisik, dan penerbitan berita acara."
          breadcrumbs={[{ label: 'Kontrol & Audit' }, { label: 'Stock Opname' }]}
          actions={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={reloadPlans}
                className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-3 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingPlans ? 'animate-spin' : ''}`} />
                <span>Muat Ulang</span>
              </button>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => setShowNew(true)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-3.5 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold transition-colors"
                >
                  <Plus className="w-4 h-4" /> Buat Rencana Opname
                </button>
              )}
            </div>
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          {/* Daftar Rencana Opname */}
          <div className="bg-white rounded-md border border-[#e2e5e9] p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <ClipboardCheck className="w-4 h-4 text-[#006838]" /> Daftar Rencana Opname
              </h2>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">{plans.length} rencana</span>
            </div>

            {loadingPlans ? (
              <div className="py-8 text-center text-xs text-slate-500">Memuat daftar opname...</div>
            ) : plans.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="Belum ada rencana opname"
                description="Buat rencana opname baru untuk memulai siklus pencacahan fisik."
              />
            ) : (
              <div className="space-y-2 max-h-[65vh] overflow-y-auto pr-0.5">
                {plans.map((p) => {
                  const selected = selectedPlan?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => loadPlanDetail(p.id)}
                      className={`w-full text-left p-3 rounded-md border text-xs transition-colors ${
                        selected
                          ? 'border-[#006838] bg-emerald-50/40 ring-1 ring-[#006838]/30'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-slate-900">{p.planNumber}</span>
                        <StatusBadge status={p.status} />
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        Metode: <span className="font-medium text-slate-700">{p.method}</span> • Blind:{' '}
                        <span className="font-medium text-slate-700">{p.isBlindCount ? 'Ya' : 'Tidak'}</span>
                      </div>
                      {p.basoNumber && (
                        <div className="text-[11px] font-mono text-[#006838] font-semibold mt-1">
                          BASO: {p.basoNumber}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detail & Eksekusi Plan */}
          <div className="lg:col-span-2 space-y-4">
            {selectedPlan ? (
              <div className="bg-white rounded-lg border border-slate-200 p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-bold text-slate-900">{selectedPlan.planNumber}</span>
                      <StatusBadge status={selectedPlan.status} />
                    </div>
                    <div className="text-xs text-slate-500">
                      Gudang <span className="font-mono font-semibold text-slate-700">{selectedPlan.warehouseCode}</span> • Blind Count:{' '}
                      <span className="font-semibold text-slate-700">
                        {selectedPlan.blindCountActive ? 'AKTIF (Saldo Sistem Disembunyikan)' : 'Terbuka'}
                      </span>
                    </div>
                  </div>
                  {!isReadOnly && (
                    <div className="flex flex-wrap gap-2">
                      {selectedPlan.status === 'DRAFT' && (
                        <button
                          type="button"
                          onClick={() => handleAction(selectedPlan.id, 'approve')}
                          className="h-10 sm:h-8 px-3 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
                        >
                          Approve
                        </button>
                      )}
                      {['DRAFT', 'APPROVED'].includes(selectedPlan.status) && (
                        <button
                          type="button"
                          onClick={() => handleAction(selectedPlan.id, 'freeze')}
                          className="h-10 sm:h-8 px-3 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Snowflake className="w-3.5 h-3.5" /> Freeze & Snapshot
                        </button>
                      )}
                      {['IN_PROGRESS', 'RECOUNTING', 'COUNTING_DONE'].includes(selectedPlan.status) && (
                        <button
                          type="button"
                          onClick={() => handleAction(selectedPlan.id, 'close')}
                          className="h-10 sm:h-8 px-3 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" /> Close & Terbitkan BASO
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Form Blind Count / Recount */}
                {!isReadOnly && ['IN_PROGRESS', 'RECOUNTING'].includes(selectedPlan.status) && (
                  <form onSubmit={handleRecordCount} className="p-4 rounded-md bg-slate-50 border border-slate-200 space-y-3">
                    <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                      <ScanLine className="w-4 h-4 text-[#006838]" />
                      Input Counting (Blind Count / Recount / Fallback Manual)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                      <input
                        required
                        placeholder="Lokasi Bin (10-V1A-02-3-B2)"
                        value={countForm.drawerCode}
                        onChange={(e) => setCountForm({ ...countForm, drawerCode: e.target.value })}
                        className={`${inputCls} font-mono`}
                      />
                      <input
                        required
                        placeholder="Serial Emas"
                        value={countForm.itemId}
                        onChange={(e) => setCountForm({ ...countForm, itemId: e.target.value.toUpperCase() })}
                        className={`${inputCls} font-mono`}
                      />
                      <select
                        value={countForm.countRound}
                        onChange={(e) => setCountForm({ ...countForm, countRound: Number(e.target.value) })}
                        className={inputCls}
                      >
                        <option value={1}>Hitung Awal (Round 1)</option>
                        <option value={2}>Recount (Tim Berbeda)</option>
                      </select>
                      <select
                        value={countForm.scanMethod}
                        onChange={(e) => setCountForm({ ...countForm, scanMethod: e.target.value })}
                        className={inputCls}
                      >
                        <option value="QR">Scan QR (Vault)</option>
                        <option value="RFID">Bulk RFID (Hub)</option>
                        <option value="MANUAL">Manual Fallback (+Foto)</option>
                      </select>
                      {countForm.scanMethod === 'MANUAL' && (
                        <input
                          required
                          placeholder="URL Foto Bukti Label Rusak"
                          value={countForm.photoUrl}
                          onChange={(e) => setCountForm({ ...countForm, photoUrl: e.target.value })}
                          className={`sm:col-span-2 lg:col-span-3 ${inputCls}`}
                        />
                      )}
                      <button
                        type="submit"
                        className="h-11 sm:h-9 px-3 rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold"
                      >
                        Simpan Scan
                      </button>
                    </div>
                  </form>
                )}

                {/* Ringkasan Variance */}
                {variance && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <StatCard label="Terhitung Unik" value={variance.totalCountedUnique ?? 0} tone="default" />
                    <StatCard
                      label="Misplaced"
                      value={variance.misplaced?.length || 0}
                      tone={(variance.misplaced?.length || 0) > 0 ? 'warn' : 'default'}
                    />
                    <StatCard
                      label="Pelanggaran Segregasi"
                      value={variance.segregationBreaches?.length || 0}
                      tone={(variance.segregationBreaches?.length || 0) > 0 ? 'danger' : 'default'}
                    />
                    <StatCard
                      label="Missing (Selisih)"
                      value={variance.missing?.length || 0}
                      tone={(variance.missing?.length || 0) > 0 ? 'danger' : 'green'}
                    />
                  </div>
                )}

                {/* Adjustment & Root Cause (SOV-004 & SOA-001) */}
                {!isReadOnly && selectedPlan.status !== 'CLOSED' && (
                  <form onSubmit={handleCreateAdjustment} className="p-4 rounded-md bg-amber-50/70 border border-amber-200 space-y-3 text-xs">
                    <div className="font-semibold text-amber-900 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Usulan Adjustment Berjenjang (Wajib Root Cause Analysis • &gt; Rp 50 Jt ke Direktur)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        placeholder="Serial Terdampak"
                        value={adjForm.itemId}
                        onChange={(e) => setAdjForm({ ...adjForm, itemId: e.target.value.toUpperCase() })}
                        className={`${inputCls} font-mono`}
                      />
                      <input
                        type="number"
                        placeholder="Nilai Selisih (Rp)"
                        value={adjForm.amountIdr}
                        onChange={(e) => setAdjForm({ ...adjForm, amountIdr: e.target.value })}
                        className={`${inputCls} font-mono tabular-nums`}
                      />
                      <input
                        required
                        placeholder="Kategori Root Cause"
                        value={adjForm.rootCauseCategory}
                        onChange={(e) => setAdjForm({ ...adjForm, rootCauseCategory: e.target.value })}
                        className={inputCls}
                      />
                      <input
                        required
                        placeholder="Kronologi & Bukti (CCTV / Log WO)"
                        value={adjForm.rootCauseDetails}
                        onChange={(e) => setAdjForm({ ...adjForm, rootCauseDetails: e.target.value })}
                        className={`sm:col-span-2 ${inputCls}`}
                      />
                      <button
                        type="submit"
                        className="h-11 sm:h-9 px-3 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                      >
                        Ajukan Adjustment
                      </button>
                    </div>
                  </form>
                )}

                {/* Daftar Adjustment */}
                {(selectedPlan.adjustments || []).length > 0 && (
                  <div className="space-y-2 text-xs">
                    <div className="font-semibold text-slate-900">Daftar Adjustment Opname</div>
                    {selectedPlan.adjustments.map((a) => (
                      <div key={a.id} className="p-3 rounded-md border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="font-mono font-bold text-slate-900 tabular-nums">
                            {a.adjustmentNumber} • Rp {Number(a.amountIdr).toLocaleString('id-ID')}
                          </div>
                          <div className="text-slate-600 mt-0.5">
                            <span className="font-medium">{a.rootCauseCategory}:</span> {a.rootCauseDetails}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={a.status} />
                          {!isReadOnly && a.status === 'PENDING' && user?.id !== a.makerId && (
                            <button
                              type="button"
                              onClick={() => handleApproveAdjustment(a.id)}
                              className="h-9 sm:h-8 px-3 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white rounded-lg border border-slate-200">
                <EmptyState
                  icon={ClipboardCheck}
                  title="Pilih Rencana Stock Opname"
                  description="Klik salah satu rencana opname di panel kiri untuk melihat ringkasan variance, melakukan Freeze, Blind Count, Adjustment, atau menerbitkan BASO."
                />
              </div>
            )}
          </div>
        </div>

        <Modal
          isOpen={showNew}
          onClose={() => setShowNew(false)}
          title="Buat Rencana Stock Opname"
          subtitle="Tentukan metode pencacahan dan mode Blind Count untuk menjaga integritas opname."
          size="sm"
        >
          <form onSubmit={handleCreatePlan} className="space-y-4 text-xs">
            <div>
              <label htmlFor="opname-method" className="block font-semibold text-slate-700 mb-1">
                Metode Opname
              </label>
              <select
                id="opname-method"
                value={newForm.method}
                onChange={(e) => setNewForm({ ...newForm, method: e.target.value })}
                className={inputCls}
              >
                <option value="FULL">FULL (Full Count)</option>
                <option value="CYCLE_ABC">CYCLE_ABC (Cycle Count ABC)</option>
                <option value="SURPRISE">SURPRISE (Surprise Count tanpa notif dini)</option>
                <option value="EXCEPTION">EXCEPTION (Spot Check Insiden)</option>
              </select>
            </div>
            <label htmlFor="opname-blind" className="flex items-center gap-2 font-medium text-slate-700 py-1">
              <input
                id="opname-blind"
                type="checkbox"
                checked={newForm.isBlindCount}
                onChange={(e) => setNewForm({ ...newForm, isBlindCount: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300"
              />
              Aktifkan Blind Count (Sembunyikan Saldo Sistem)
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="min-h-[40px] sm:min-h-[36px] px-4 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[40px] sm:min-h-[36px] px-4 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold"
              >
                Simpan
              </button>
            </div>
          </form>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
