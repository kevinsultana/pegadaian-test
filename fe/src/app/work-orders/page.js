'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { WO_TYPES, getWoTypeLabel } from '@/lib/woLabels';
import {
  ClipboardList,
  Plus,
  Printer,
  AlertTriangle,
  Lock,
  Play,
  XCircle,
  RotateCcw,
  Users,
  Trash2,
} from 'lucide-react';

const PRODUCTS = ['A', 'B', 'C'];
const OWNERSHIPS = ['COMPANY', 'PAWN', 'CUSTODY', 'VENDOR_DEFECT'];

export default function WorkOrderCenterPage() {
  const { user, isReadOnly, warehouseCode: userWhCode } = useAuth();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const [tab, setTab] = useState('LIST');
  const [workOrders, setWorkOrders] = useState([]);
  const [wodList, setWodList] = useState([]);
  const [products, setProducts] = useState([]);
  const [recCache, setRecCache] = useState({});
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  // Create WO Modal
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    woType: 'WO_INT',
    productCode: 'A',
    skuCode: '',
    estimatedWeightGrams: 100,
    ownershipType: 'COMPANY',
    warehouseCode: '10',
    sourceZoneCode: 'V1A',
    destZoneCode: 'V1A',
    referenceDoc: '',
    plannedStart: '',
    plannedEnd: '',
    letterNumber: '',
    letterSentAt: '',
    letterReceivedAt: '',
    externalPartyName: '',
    externalPartyIdNo: '',
    externalOrg: '',
    notes: '',
    submitImmediately: true,
    lines: [{ productCode: 'A', skuCode: '', nominalWeight: 100, qty: 1, destDrawerCode: '' }],
  });

  // E-Sign MFA Modal
  const [signModal, setSignModal] = useState(null); // { id, woNumber, action: 'verify' | 'approve' }
  const [pin, setPin] = useState('');
  const [otp, setOtp] = useState('');

  // Dual Control Execution Modal
  const [execModal, setExecModal] = useState(null); // { id, woNumber, warehouseCode }
  const [executors, setExecutors] = useState([]);
  const [exec1Id, setExec1Id] = useState('');
  const [exec2Id, setExec2Id] = useState('');
  const [signMode, setSignMode] = useState('E_SIGN');

  // Print Modal (Form WMS-F-01 Rev.1)
  const [printPreview, setPrintPreview] = useState(null);

  // WOD Back-Entry & Register Forms
  const [wodRegForm, setWodRegForm] = useState({ warehouseCode: '10', startNumber: 51, endNumber: 60 });
  const [wodForm, setWodForm] = useState({
    wodNumber: '',
    woType: 'WO_PTW',
    warehouseCode: '10',
    productCode: 'A',
    actualExecutedAt: '',
    scanAttachmentUrl: '',
    lateReason: '',
    lines: [{ productCode: 'A', skuCode: '', nominalWeight: 100, qty: 1, destDrawerCode: '' }],
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlTab = new URLSearchParams(window.location.search).get('tab');
      if (urlTab && urlTab.toUpperCase() === 'EMERGENCY') {
        setTab('EMERGENCY');
      }
    }
  }, []);

  useEffect(() => {
    if (userWhCode) {
      setForm((prev) => ({ ...prev, warehouseCode: userWhCode }));
      setWodForm((prev) => ({ ...prev, warehouseCode: userWhCode }));
      setWodRegForm((prev) => ({ ...prev, warehouseCode: userWhCode }));
    }
    if (user?.id) setExec1Id(user.id);
  }, [userWhCode, user?.id]);

  const loadData = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterType) params.set('woType', filterType);
      if (filterStatus) params.set('status', filterStatus);
      const res = await apiClient.get(`/work-orders?${params.toString()}`);
      setWorkOrders(res.data || []);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal memuat Work Order');
    } finally {
      setLoading(false);
    }
  };

  const loadWod = async () => {
    try {
      const res = await apiClient.get('/work-orders/emergency/register');
      setWodList(res.data || []);
    } catch {
      setWodList([]);
    }
  };

  useEffect(() => {
    loadData();
  }, [filterType, filterStatus]);

  const fetchLineRec = async (productCode, weight) => {
    if (!productCode) return '';
    const key = `${productCode}-${Number(weight || 100)}`;
    if (recCache[key]) return recCache[key];
    try {
      const res = await apiClient.get(
        `/ho/inbound/recommendations?productCode=${encodeURIComponent(productCode)}&weight=${Number(weight || 100)}`
      );
      const code = res.data?.bestMatch?.drawerCode || '';
      setRecCache((prev) => ({ ...prev, [key]: code }));
      return code;
    } catch {
      return '';
    }
  };

  useEffect(() => {
    apiClient
      .get('/master/products')
      .then(async (res) => {
        const list = res.data?.products || [];
        setProducts(list);
        if (list.length > 0) {
          const firstProd = list[0];
          const firstSku = firstProd.skus?.[0];
          const recDrawer = await fetchLineRec(firstProd.code, firstSku?.nominalWeight || 100);
          const defaultLine = {
            productCode: firstProd.code,
            skuCode: firstSku?.code || '',
            nominalWeight: firstSku?.nominalWeight || 100,
            qty: 1,
            destDrawerCode: recDrawer,
          };
          setForm((prev) => ({
            ...prev,
            productCode: firstProd.code,
            skuCode: firstSku?.code || '',
            estimatedWeightGrams: firstSku?.nominalWeight || 100,
            lines: [defaultLine],
          }));
          setWodForm((prev) => ({
            ...prev,
            productCode: firstProd.code,
            lines: [defaultLine],
          }));
        }
      })
      .catch(() => setProducts([]));
  }, []);

  useEffect(() => {
    if (tab === 'EMERGENCY') loadWod();
  }, [tab]);

  const handleCreateWo = async (e) => {
    e.preventDefault();
    if (['WO_TRF', 'WO_RTV'].includes(form.woType) && form.ownershipType !== 'COMPANY') {
      showToast.error('Segregasi Kepemilikan: WO-TRF & WO-RTV hanya mengizinkan COMPANY (Milik Perusahaan)');
      return;
    }
    if (form.woType === 'WO_DFR' && form.ownershipType !== 'VENDOR_DEFECT') {
      showToast.error('Segregasi Kepemilikan: WO-DFR wajib memilih kepemilikan VENDOR_DEFECT');
      return;
    }
    try {
      const payload = {
        ...form,
        lines: (form.lines || []).map((l) => ({
          productCode: l.productCode,
          skuCode: l.skuCode || undefined,
          nominalWeight: Number(l.nominalWeight || 0),
          qty: Number(l.qty || 1),
          destDrawerCode: l.destDrawerCode || undefined,
        })),
      };
      const res = await apiClient.post('/work-orders', payload);
      showToast.success(res.message || 'Work Order berhasil dibuat');
      setShowCreate(false);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal membuat Work Order');
    }
  };

  const handleESignSubmit = async (e) => {
    e.preventDefault();
    if (!signModal) return;
    try {
      const res = await apiClient.post(`/work-orders/${signModal.id}/${signModal.action}`, { pin, otp });
      showToast.success(res.message || 'E-Sign berhasil');
      setSignModal(null);
      setPin('');
      setOtp('');
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'E-Sign gagal');
    }
  };

  const openExecModal = async (wo) => {
    setExecModal({ id: wo.id, woNumber: wo.woNumber, warehouseCode: wo.warehouseCode });
    setExec1Id(user?.id || '');
    setExec2Id('');
    try {
      const res = await apiClient.get(`/work-orders/executors?warehouseCode=${encodeURIComponent(wo.warehouseCode || '')}`);
      const list = res.data || [];
      setExecutors(list);
      if (!user?.id && list.length > 0) setExec1Id(list[0].id);
    } catch {
      setExecutors([]);
    }
  };

  const handleExecuteDualControl = async (e) => {
    e.preventDefault();
    if (!execModal) return;
    if (!isSuperAdmin && (!exec2Id || exec1Id === exec2Id)) {
      showToast.error('Dual Control: Pelaksana 1 dan Pelaksana 2 wajib 2 user yang berbeda');
      return;
    }
    try {
      const res = await apiClient.post(`/work-orders/${execModal.id}/execute`, {
        executor1Id: exec1Id,
        executor2Id: exec2Id || undefined,
        signMode,
      });
      showToast.success(res.message || 'WO selesai dieksekusi');
      setExecModal(null);
      setExec2Id('');
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Eksekusi WO gagal');
    }
  };

  const handleSimpleAction = async (id, action, body = {}) => {
    try {
      const method = action === 'revise' ? 'put' : 'post';
      const res = await apiClient[method](`/work-orders/${id}/${action}`, body);
      showToast.success(res.message || `Aksi ${action} berhasil`);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || `Gagal ${action}`);
    }
  };

  const handlePrint = async (id) => {
    try {
      const res = await apiClient.get(`/work-orders/${id}/print`);
      setPrintPreview(res.data);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal memuat preview cetak');
    }
  };

  const handleRegisterWod = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/work-orders/emergency/register', wodRegForm);
      showToast.success(res.message);
      loadWod();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal registrasi seri WOD');
    }
  };

  const handleWodBackEntry = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/work-orders/emergency/back-entry', wodForm);
      showToast.success(res.message || 'Back-entry WOD berhasil');
      setWodForm({ ...wodForm, wodNumber: '', scanAttachmentUrl: '', lateReason: '' });
      loadWod();
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Back-entry WOD gagal');
    }
  };

  const formatWoLinesSummary = (wo) => {
    const lines = wo.lines || [];
    if (lines.length === 0) {
      return `Produk ${wo.productCode || '-'}`;
    }
    return lines
      .map((l) => {
        const prod = products.find((p) => p.code === l.productCode);
        const brand = prod?.brandName || `Produk ${l.productCode}`;
        return `${brand} ${l.skuCode || ''} × ${l.qty} keping`.trim();
      })
      .join(', ');
  };

  const renderLinesEditor = (linesList, onChangeLines) => {
    const updateRow = async (idx, patch) => {
      const next = linesList.map((row, i) => (i === idx ? { ...row, ...patch } : row));
      onChangeLines(next);
      const updated = next[idx];
      if (patch.productCode !== undefined || patch.nominalWeight !== undefined) {
        const drawer = await fetchLineRec(updated.productCode, updated.nominalWeight);
        onChangeLines(next.map((row, i) => (i === idx ? { ...row, destDrawerCode: drawer } : row)));
      }
    };

    const addRow = async () => {
      const firstProd = products[0] || { code: 'A', skus: [] };
      const firstSku = firstProd.skus?.[0];
      const drawer = await fetchLineRec(firstProd.code, firstSku?.nominalWeight || 100);
      onChangeLines([
        ...linesList,
        {
          productCode: firstProd.code,
          skuCode: firstSku?.code || '',
          nominalWeight: firstSku?.nominalWeight || 100,
          qty: 1,
          destDrawerCode: drawer,
        },
      ]);
    };

    const removeRow = (idx) => {
      if (linesList.length <= 1) return;
      onChangeLines(linesList.filter((_, i) => i !== idx));
    };

    const totalKinds = new Set(linesList.map((l) => l.productCode)).size;
    const totalQty = linesList.reduce((s, l) => s + Number(l.qty || 0), 0);
    const totalWeight = linesList.reduce((s, l) => s + Number(l.nominalWeight || 0) * Number(l.qty || 0), 0);

    return (
      <div className="col-span-2 space-y-2.5 pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-700 text-xs">Daftar Item / Produk Kebutuhan WO (Multi-Baris)</span>
          <button
            type="button"
            onClick={addRow}
            className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-emerald-100"
          >
            <Plus className="w-3 h-3" /> Tambah Baris Produk
          </button>
        </div>

        <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
          {linesList.map((row, idx) => {
            const rowProd = products.find((p) => p.code === row.productCode);
            const rowSkus = rowProd?.skus || [];
            const rowSubtotal = Number(row.nominalWeight || 0) * Number(row.qty || 0);
            return (
              <div key={idx} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-4">
                    <label className="block text-[10px] text-slate-500 mb-0.5">Produk / Merek</label>
                    <select
                      value={row.productCode}
                      onChange={(e) => {
                        const code = e.target.value;
                        const prod = products.find((p) => p.code === code);
                        const firstSku = prod?.skus?.[0];
                        updateRow(idx, {
                          productCode: code,
                          skuCode: firstSku?.code || '',
                          nominalWeight: firstSku?.nominalWeight || row.nominalWeight,
                        });
                      }}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px]"
                    >
                      {products.length > 0 ? (
                        products.map((p) => (
                          <option key={p.code} value={p.code}>
                            Produk {p.code} — {p.brandName || p.name}
                          </option>
                        ))
                      ) : (
                        PRODUCTS.map((p) => <option key={p} value={p}>Produk {p}</option>)
                      )}
                    </select>
                  </div>

                  <div className="col-span-4">
                    <label className="block text-[10px] text-slate-500 mb-0.5">SKU / Pecahan</label>
                    <select
                      value={row.skuCode}
                      onChange={(e) => {
                        const sCode = e.target.value;
                        const sku = rowSkus.find((s) => s.code === sCode);
                        updateRow(idx, {
                          skuCode: sCode,
                          nominalWeight: sku?.nominalWeight || row.nominalWeight,
                        });
                      }}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-[11px]"
                    >
                      <option value="">-- Pilih SKU --</option>
                      {rowSkus.map((s) => (
                        <option key={s.code} value={s.code}>
                          {s.code} ({s.nominalWeight}g)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-span-3">
                    <label className="block text-[10px] text-slate-500 mb-0.5">Qty (Keping)</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={row.qty}
                      onChange={(e) => updateRow(idx, { qty: Math.max(1, Number(e.target.value) || 1) })}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px]"
                    />
                  </div>

                  <div className="col-span-1 flex justify-end pt-4">
                    {linesList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                        title="Hapus Baris"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between text-[10px] text-slate-600 px-1">
                  <span>Subtotal: <b>{rowSubtotal.toLocaleString('id-ID')} gram</b> ({row.qty} × {row.nominalWeight}g)</span>
                  {row.destDrawerCode && (
                    <span className="font-mono text-emerald-700 font-semibold">
                      Rekomendasi Bin: {row.destDrawerCode}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between text-[11px] font-semibold text-emerald-900">
          <span>Total Jenis Produk: <b>{totalKinds}</b></span>
          <span>Total Qty: <b>{totalQty} keping</b></span>
          <span>Total Berat: <b>{totalWeight.toLocaleString('id-ID')} gram</b></span>
        </div>
      </div>
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <ClipboardList className="w-6 h-6 text-emerald-700" />
              Work Order Center & Mode Darurat (V2.1)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              8 Jenis WO (1 WO = 1 Produk), SoD (Maker ≠ Verifier ≠ Approver), Dual Control, E-Sign MFA (PIN + OTP), & WOD
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setTab('LIST')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${tab === 'LIST' ? 'bg-emerald-700 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              Daftar Work Order
            </button>
            <button
              onClick={() => setTab('EMERGENCY')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${tab === 'EMERGENCY' ? 'bg-amber-600 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Mode Darurat (WOD)
            </button>
            {!isReadOnly && (
              <button
                onClick={() => setShowCreate(true)}
                className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs"
              >
                <Plus className="w-4 h-4" /> Buat WO Baru
              </button>
            )}
          </div>
        </div>

        {tab === 'LIST' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap gap-3">
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
              >
                <option value="">Semua Jenis WO</option>
                {WO_TYPES.map((t) => <option key={t} value={t}>{getWoTypeLabel(t)}</option>)}
              </select>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
              >
                <option value="">Semua Status</option>
                {['DRAFT', 'SUBMITTED', 'VERIFIED', 'APPROVED', 'IN_EXECUTION', 'COMPLETED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'SUSPENDED'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">No. WO</th>
                    <th className="px-4 py-3">Jenis</th>
                    <th className="px-4 py-3">Gudang</th>
                    <th className="px-4 py-3">Produk</th>
                    <th className="px-4 py-3">Kepemilikan</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Rev / Cetak</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">Memuat Work Order...</td></tr>
                  ) : workOrders.length === 0 ? (
                    <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">Belum ada Work Order</td></tr>
                  ) : (
                    workOrders.map((wo) => {
                      const isMaker = user?.id && user.id === wo.makerId;
                      const isVerifier = user?.id && user.id === wo.verifierId;
                      const sodBlockedVerify = !isSuperAdmin && isMaker;
                      const sodBlockedApprove = !isSuperAdmin && (isMaker || isVerifier);

                      return (
                        <tr key={wo.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                            {wo.woNumber}
                            {wo.isEmergency && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">WOD</span>}
                          </td>
                          <td className="px-4 py-3 max-w-60">{getWoTypeLabel(wo.woType)}</td>
                          <td className="px-4 py-3">{wo.warehouseCode}</td>
                          <td className="px-4 py-3 font-semibold text-slate-800 max-w-65">
                            <div>{formatWoLinesSummary(wo)}</div>
                            <div className="text-[10px] text-slate-500 font-normal">
                              Total: {wo.totalPieces || 0} keping / {Number(wo.totalWeightGrams || 0).toLocaleString('id-ID')} g
                            </div>
                          </td>
                          <td className="px-4 py-3">{wo.ownershipType}</td>
                          <td className="px-4 py-3">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                              {wo.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-500">v{wo.revisionNo} / {wo.printCount}x</td>
                          <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                            {!isReadOnly && wo.status === 'SUBMITTED' && (
                              <button
                                disabled={sodBlockedVerify}
                                title={sodBlockedVerify ? 'SoD: Pembuat tidak boleh memverifikasi WO sendiri (WO-004)' : 'Verifikasi E-Sign'}
                                onClick={() => setSignModal({ id: wo.id, woNumber: wo.woNumber, action: 'verify' })}
                                className="px-2.5 py-1 rounded-lg bg-sky-600 disabled:text-slate-400 text-[11px] font-semibold"
                              >
                                {sodBlockedVerify ? 'SoD Terkunci' : 'Verifikasi'}
                              </button>
                            )}
                            {!isReadOnly && ['SUBMITTED', 'VERIFIED'].includes(wo.status) && (
                              <>
                                <button
                                  disabled={sodBlockedApprove}
                                  title={sodBlockedApprove ? 'SoD: Pembuat/Verifikator tidak boleh menyetujui WO yang sama' : 'Setujui E-Sign'}
                                  onClick={() => setSignModal({ id: wo.id, woNumber: wo.woNumber, action: 'approve' })}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-700 disabled:text-slate-400 text-[11px] font-semibold"
                                >
                                  {sodBlockedApprove ? 'SoD Terkunci' : 'Setujui'}
                                </button>
                                {!sodBlockedApprove && (
                                  <button
                                    onClick={() => handleSimpleAction(wo.id, 'reject', { reason: 'Revisi diperlukan' })}
                                    className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 text-[11px] font-semibold"
                                  >
                                    Tolak
                                  </button>
                                )}
                              </>
                            )}
                            {!isReadOnly && wo.status === 'REJECTED' && (isMaker || isSuperAdmin) && (
                              <button
                                onClick={() => handleSimpleAction(wo.id, 'revise', { submitImmediately: true })}
                                className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <RotateCcw className="w-3 h-3" /> Revisi v{wo.revisionNo + 1}
                              </button>
                            )}
                            {!isReadOnly && wo.status === 'APPROVED' && (
                              <>
                                <button
                                  onClick={() => openExecModal(wo)}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                                >
                                  <Play className="w-3 h-3" /> Eksekusi (2 Pelaksana)
                                </button>
                                <button
                                  onClick={() => handleSimpleAction(wo.id, 'cancel', { reason: 'Dibatalkan sebelum eksekusi' })}
                                  className="px-2 py-1 rounded-lg border border-rose-200 text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1"
                                >
                                  <XCircle className="w-3 h-3" /> Batal
                                </button>
                              </>
                            )}
                            <button
                              onClick={() => handlePrint(wo.id)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <Printer className="w-3 h-3" /> Cetak
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'EMERGENCY' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-6">
              {!isReadOnly && (
                <form onSubmit={handleWodBackEntry} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Back-Entry WO Darurat (Maks 1x24 Jam)
                  </h2>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-slate-600 font-medium mb-1">Nomor Seri WOD</label>
                      <input
                        required
                        placeholder="WOD-10-0001"
                        value={wodForm.wodNumber}
                        onChange={(e) => setWodForm({ ...wodForm, wodNumber: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 font-medium mb-1">Jenis WO</label>
                      <select value={wodForm.woType} onChange={(e) => setWodForm({ ...wodForm, woType: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200">
                        {WO_TYPES.map((t) => <option key={t} value={t}>{getWoTypeLabel(t)}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-600 font-medium mb-1">Gudang</label>
                      <input value={wodForm.warehouseCode} onChange={(e) => setWodForm({ ...wodForm, warehouseCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
                    </div>
                    {renderLinesEditor(wodForm.lines, (newLines) => setWodForm((prev) => ({ ...prev, lines: newLines })))}
                    <div className="col-span-2">
                      <label className="block text-slate-600 font-medium mb-1">Waktu Eksekusi Aktual</label>
                      <input required type="datetime-local" value={wodForm.actualExecutedAt} onChange={(e) => setWodForm({ ...wodForm, actualExecutedAt: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-slate-600 font-medium mb-1">URL / Path Scan Form Bertanda Tangan Basah</label>
                      <input required placeholder="/uploads/wod/WOD-10-0001.pdf" value={wodForm.scanAttachmentUrl} onChange={(e) => setWodForm({ ...wodForm, scanAttachmentUrl: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-slate-600 font-medium mb-1">Alasan Keterlambatan (jika &gt; 24 jam)</label>
                      <input placeholder="Opsional jika < 24 jam" value={wodForm.lateReason} onChange={(e) => setWodForm({ ...wodForm, lateReason: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
                    </div>
                  </div>
                  <button type="submit" className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold">
                    Posting Back-Entry WOD
                  </button>
                </form>
              )}

              {!isReadOnly && (
                <form onSubmit={handleRegisterWod} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
                  <h2 className="text-sm font-bold text-slate-900">Registrasi Buku Seri WOD Baru (MD-012)</h2>
                  <div className="grid grid-cols-3 gap-2">
                    <input value={wodRegForm.warehouseCode} onChange={(e) => setWodRegForm({ ...wodRegForm, warehouseCode: e.target.value })} placeholder="Gudang (10)" className="px-3 py-2 rounded-xl border border-slate-200" />
                    <input type="number" value={wodRegForm.startNumber} onChange={(e) => setWodRegForm({ ...wodRegForm, startNumber: e.target.value })} placeholder="Mulai" className="px-3 py-2 rounded-xl border border-slate-200" />
                    <input type="number" value={wodRegForm.endNumber} onChange={(e) => setWodRegForm({ ...wodRegForm, endNumber: e.target.value })} placeholder="Akhir" className="px-3 py-2 rounded-xl border border-slate-200" />
                  </div>
                  <button type="submit" className="px-4 py-2 rounded-xl bg-slate-900 text-white font-semibold">Daftarkan Seri WOD</button>
                </form>
              )}
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200">
              <h2 className="text-sm font-bold text-slate-900 mb-3">Register Nomor Seri WOD</h2>
              <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 text-xs">
                {wodList.slice(0, 40).map((w) => (
                  <div key={w.id} className="py-2 flex items-center justify-between">
                    <span className="font-mono font-semibold">{w.wodNumber}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${w.status === 'UNUSED' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                      {w.status} {w.isLateBackEntry ? '(LATE EXCEPTION)' : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Modal Create WO */}
        {showCreate && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <form onSubmit={handleCreateWo} className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
              <h3 className="text-base font-bold text-slate-900">Buat Work Order Baru (Multi-Produk &amp; Qty)</h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Jenis WO</label>
                  <select value={form.woType} onChange={(e) => setForm({ ...form, woType: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200">
                    {WO_TYPES.map((t) => <option key={t} value={t}>{getWoTypeLabel(t)}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kepemilikan</label>
                  <select value={form.ownershipType} onChange={(e) => setForm({ ...form, ownershipType: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200">
                    {OWNERSHIPS.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Kode Gudang</label>
                  <input value={form.warehouseCode} onChange={(e) => setForm({ ...form, warehouseCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Dokumen Referensi (PO/ASN/SBG/SO)</label>
                  <input value={form.referenceDoc} onChange={(e) => setForm({ ...form, referenceDoc: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
                </div>

                {renderLinesEditor(form.lines, (newLines) => setForm((prev) => ({ ...prev, lines: newLines })))}

                {form.woType === 'WO_DFR' && (
                  <>
                    <div className="col-span-2 pt-2 border-t font-bold text-slate-700">Informasi Surat & Petugas Produsen (Wajib WO-DFR)</div>
                    <input required placeholder="No. Surat (PA/QA/112/2026)" value={form.letterNumber} onChange={(e) => setForm({ ...form, letterNumber: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200" />
                    <input required placeholder="Instansi (PT Produsen A)" value={form.externalOrg} onChange={(e) => setForm({ ...form, externalOrg: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200" />
                    <input required placeholder="Nama Pengambil" value={form.externalPartyName} onChange={(e) => setForm({ ...form, externalPartyName: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200" />
                    <input required placeholder="No. KTP / Identitas" value={form.externalPartyIdNo} onChange={(e) => setForm({ ...form, externalPartyIdNo: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-200" />
                    <div>
                      <label className="block text-[10px] text-slate-500">Surat Dikirim</label>
                      <input required type="datetime-local" value={form.letterSentAt} onChange={(e) => setForm({ ...form, letterSentAt: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500">Surat Diterima</label>
                      <input required type="datetime-local" value={form.letterReceivedAt} onChange={(e) => setForm({ ...form, letterReceivedAt: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
                    </div>
                  </>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold">Batal</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold">Simpan & Ajukan</button>
              </div>
            </form>
          </div>
        )}

        {/* Modal E-Sign MFA (PIN + OTP) */}
        {signModal && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <form onSubmit={handleESignSubmit} className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4">
              <div className="flex items-center gap-2 text-emerald-700 font-bold text-sm">
                <Lock className="w-5 h-5" />
                E-Sign MFA: {signModal.woNumber}
              </div>
              <p className="text-xs text-slate-500">Masukkan PIN E-Sign dan kode OTP 6 digit untuk {signModal.action === 'verify' ? 'Verifikasi' : 'Persetujuan'}.</p>
              <div className="space-y-3 text-xs">
                <input required type="password" placeholder="PIN E-Sign (seed: 123456)" value={pin} onChange={(e) => setPin(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
                <input required placeholder="Kode OTP 6 digit (contoh: 123456)" value={otp} onChange={(e) => setOtp(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSignModal(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold">Batal</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold">Tanda Tangani</button>
              </div>
            </form>
          </div>
        )}

        {/* Modal Dual Control Eksekusi (2 Pelaksana Berbeda) */}
        {execModal && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <form onSubmit={handleExecuteDualControl} className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4">
              <div className="flex items-center gap-2 text-indigo-700 font-bold text-sm">
                <Users className="w-5 h-5" />
                Eksekusi Dual Control: {execModal.woNumber}
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    Pelaksana 1 (Unit {execModal.warehouseCode || '-'})
                  </label>
                  <select
                    required
                    value={exec1Id}
                    onChange={(e) => setExec1Id(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="">-- Pilih Pelaksana 1 --</option>
                    {executors.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName} ({u.userCode || u.username} • {u.role})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    Pelaksana 2 {isSuperAdmin ? '(Opsional untuk SUPER_ADMIN)' : '(Wajib Berbeda)'}
                  </label>
                  <select
                    required={!isSuperAdmin}
                    value={exec2Id}
                    onChange={(e) => setExec2Id(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="">
                      {isSuperAdmin ? '-- Gunakan 1 Akun SUPER_ADMIN --' : '-- Pilih Pelaksana 2 --'}
                    </option>
                    {executors
                      .filter((u) => isSuperAdmin || u.id !== exec1Id)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName} ({u.userCode || u.username} • {u.role})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Mode Tanda Tangan</label>
                  <select value={signMode} onChange={(e) => setSignMode(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200">
                    <option value="E_SIGN">E-Sign Aplikasi</option>
                    <option value="WET_SIGN">Tanda Tangan Basah (Offline)</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setExecModal(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold">Batal</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold">Konfirmasi Selesai</button>
              </div>
            </form>
          </div>
        )}

        {/* Modal Print Preview Form WMS-F-01 Rev.1 */}
        {printPreview && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b pb-3">
                <div>
                  <div className="text-[11px] font-bold text-slate-400">WORK ORDER MUTASI EMAS • {printPreview.formCode}</div>
                  <div className="text-lg font-bold text-slate-900 font-mono">{printPreview.workOrder?.woNumber}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`px-3 py-1 rounded-full text-xs font-bold ${printPreview.isCopy ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                    {printPreview.watermark}
                  </span>
                  {printPreview.qrVerificationDataUrl && (
                    <img src={printPreview.qrVerificationDataUrl} alt="QR Verifikasi WO" className="w-20 h-20 border rounded-xl" />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl border">
                <div><b>Jenis WO:</b> {getWoTypeLabel(printPreview.workOrder?.woType)}</div>
                <div><b>Gudang:</b> {printPreview.workOrder?.warehouseCode}</div>
                <div><b>Produk:</b> {printPreview.workOrder?.productCode ? `Produk ${printPreview.workOrder.productCode}` : 'MULTI-PRODUK'}</div>
                <div><b>Kepemilikan:</b> {printPreview.workOrder?.ownershipType}</div>
                <div><b>Status:</b> {printPreview.workOrder?.status} (Rev {printPreview.workOrder?.revisionNo})</div>
                <div><b>Total:</b> {printPreview.workOrder?.totalPieces} keping / {printPreview.workOrder?.totalWeightGrams} g</div>
              </div>

              {(printPreview.workOrder?.lines || []).length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-700">Rincian Kebutuhan Produk / SKU:</div>
                  <table className="w-full text-left text-[11px] border rounded-lg overflow-hidden">
                    <thead className="bg-slate-100 text-slate-600">
                      <tr>
                        <th className="px-2.5 py-1.5">Produk / Merek</th>
                        <th className="px-2.5 py-1.5">SKU</th>
                        <th className="px-2.5 py-1.5">Qty</th>
                        <th className="px-2.5 py-1.5">Total Berat</th>
                        <th className="px-2.5 py-1.5">Bin Tujuan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {printPreview.workOrder.lines.map((l) => {
                        const prod = products.find((p) => p.code === l.productCode);
                        return (
                          <tr key={l.id}>
                            <td className="px-2.5 py-1.5 font-semibold">Produk {l.productCode} ({prod?.brandName || '-'})</td>
                            <td className="px-2.5 py-1.5 font-mono">{l.skuCode || '-'}</td>
                            <td className="px-2.5 py-1.5 font-bold">{l.qty} keping</td>
                            <td className="px-2.5 py-1.5">{l.totalWeightGrams} g</td>
                            <td className="px-2.5 py-1.5 font-mono text-emerald-700">{l.destDrawerCode || '-'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-xs font-bold text-slate-700">Blok Tanda Tangan (E-Sign / Basah):</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  {(printPreview.workOrder?.signatures || []).map((s) => (
                    <div key={s.id} className="p-2 rounded-lg border bg-white">
                      <div className="font-bold text-emerald-700">{s.signRole}</div>
                      <div className="font-semibold text-slate-900 truncate">{s.userName}</div>
                      <div className="text-slate-400">{s.signMode}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => window.print()} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold">Cetak Browser</button>
                <button onClick={() => setPrintPreview(null)} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold">Tutup</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
