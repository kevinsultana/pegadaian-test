'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast, confirmAction } from '@/lib/alerts';
import { WO_TYPES, getWoTypeLabel } from '@/lib/woLabels';
import WorkOrderLinesEditor from '@/components/wo/WorkOrderLinesEditor';
import WorkOrderPrintModal from '@/components/wo/WorkOrderPrintModal';
import {
  PageHeader,
  StatCard,
  FilterBar,
  DataTable,
  StatusBadge,
  GoldEntityBadge,
  Modal,
  EmptyState,
} from '@/components/ui';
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
} from 'lucide-react';

const OWNERSHIPS = ['COMPANY', 'PAWN', 'CUSTODY', 'VENDOR_DEFECT'];
const WO_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'VERIFIED',
  'APPROVED',
  'IN_EXECUTION',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
  'EXPIRED',
  'SUSPENDED',
];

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
  const [searchTerm, setSearchTerm] = useState('');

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

  const effectiveWh = userWhCode || '10';
  const effectiveUserId = user?.id || '';

  const fetchLineRec = useCallback(
    async (productCode, weight) => {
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
    },
    [recCache]
  );

  const reloadData = useCallback(async () => {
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
  }, [filterType, filterStatus]);

  const reloadWod = useCallback(async () => {
    try {
      const res = await apiClient.get('/work-orders/emergency/register');
      setWodList(res.data || []);
    } catch {
      setWodList([]);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (filterType) params.set('woType', filterType);
    if (filterStatus) params.set('status', filterStatus);

    apiClient
      .get(`/work-orders?${params.toString()}`)
      .then((res) => {
        if (active) setWorkOrders(res.data || []);
      })
      .catch((err) => {
        if (active) showToast.error(err.response?.data?.message || 'Gagal memuat Work Order');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filterType, filterStatus]);

  useEffect(() => {
    let active = true;
    if (typeof window !== 'undefined') {
      const urlTab = new URLSearchParams(window.location.search).get('tab');
      if (urlTab && urlTab.toUpperCase() === 'EMERGENCY') {
        Promise.resolve().then(() => {
          if (active) setTab('EMERGENCY');
        });
      }
    }

    apiClient
      .get('/master/products')
      .then(async (res) => {
        if (!active) return;
        const list = res.data?.products || [];
        setProducts(list);
        if (list.length > 0) {
          const firstProd = list[0];
          const firstSku = firstProd.skus?.[0];
          let recDrawer = '';
          try {
            const recRes = await apiClient.get(
              `/ho/inbound/recommendations?productCode=${encodeURIComponent(firstProd.code)}&weight=${Number(firstSku?.nominalWeight || 100)}`
            );
            recDrawer = recRes.data?.bestMatch?.drawerCode || '';
          } catch {
            recDrawer = '';
          }
          if (!active) return;
          const defaultLine = {
            productCode: firstProd.code,
            skuCode: firstSku?.code || '',
            nominalWeight: firstSku?.nominalWeight || 100,
            qty: 1,
            destDrawerCode: recDrawer,
          };
          setForm((prev) => ({
            ...prev,
            warehouseCode: userWhCode || prev.warehouseCode,
            productCode: firstProd.code,
            skuCode: firstSku?.code || '',
            estimatedWeightGrams: firstSku?.nominalWeight || 100,
            lines: [defaultLine],
          }));
          setWodForm((prev) => ({
            ...prev,
            warehouseCode: userWhCode || prev.warehouseCode,
            productCode: firstProd.code,
            lines: [defaultLine],
          }));
          if (userWhCode) {
            setWodRegForm((prev) => ({ ...prev, warehouseCode: userWhCode }));
          }
        }
      })
      .catch(() => {
        if (active) setProducts([]);
      });

    return () => {
      active = false;
    };
  }, [userWhCode]);

  useEffect(() => {
    let active = true;
    if (tab !== 'EMERGENCY') return () => {};
    apiClient
      .get('/work-orders/emergency/register')
      .then((res) => {
        if (active) setWodList(res.data || []);
      })
      .catch(() => {
        if (active) setWodList([]);
      });
    return () => {
      active = false;
    };
  }, [tab]);

  const handleOpenCreateModal = () => {
    setForm((prev) => ({ ...prev, warehouseCode: effectiveWh }));
    setShowCreate(true);
  };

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
      reloadData();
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
      reloadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'E-Sign gagal');
    }
  };

  const openExecModal = async (wo) => {
    setExecModal({ id: wo.id, woNumber: wo.woNumber, warehouseCode: wo.warehouseCode });
    setExec1Id(effectiveUserId);
    setExec2Id('');
    try {
      const res = await apiClient.get(`/work-orders/executors?warehouseCode=${encodeURIComponent(wo.warehouseCode || '')}`);
      const list = res.data || [];
      setExecutors(list);
      if (!effectiveUserId && list.length > 0) setExec1Id(list[0].id);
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
      reloadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Eksekusi WO gagal');
    }
  };

  const handleSimpleAction = async (id, action, body = {}) => {
    if (action === 'cancel' || action === 'reject') {
      const ok = await confirmAction({
        title: action === 'cancel' ? 'Batalkan Work Order?' : 'Tolak Work Order?',
        text:
          action === 'cancel'
            ? 'WO yang dibatalkan sebelum eksekusi tidak dapat dilanjutkan lagi.'
            : 'WO akan dikembalikan ke pembuat untuk direvisi.',
        confirmText: action === 'cancel' ? 'Ya, Batalkan' : 'Ya, Tolak',
        tone: 'danger',
      });
      if (!ok) return;
    }

    try {
      const method = action === 'revise' ? 'put' : 'post';
      const res = await apiClient[method](`/work-orders/${id}/${action}`, body);
      showToast.success(res.message || `Aksi ${action} berhasil`);
      reloadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || `Gagal ${action}`);
    }
  };

  const handlePrint = async (id) => {
    try {
      const res = await apiClient.get(`/work-orders/${id}/print`);
      setPrintPreview(res.data);
      reloadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal memuat preview cetak');
    }
  };

  const handleRegisterWod = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/work-orders/emergency/register', wodRegForm);
      showToast.success(res.message);
      reloadWod();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal registrasi seri WOD');
    }
  };

  const handleWodBackEntry = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/work-orders/emergency/back-entry', wodForm);
      showToast.success(res.message || 'Back-entry WOD berhasil');
      setWodForm((prev) => ({ ...prev, wodNumber: '', scanAttachmentUrl: '', lateReason: '' }));
      reloadWod();
      reloadData();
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

  const filteredWorkOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return workOrders;
    return workOrders.filter(
      (wo) =>
        String(wo.woNumber || '').toLowerCase().includes(q) ||
        String(wo.referenceDoc || '').toLowerCase().includes(q) ||
        String(wo.warehouseCode || '').toLowerCase().includes(q) ||
        getWoTypeLabel(wo.woType).toLowerCase().includes(q)
    );
  }, [workOrders, searchTerm]);

  const woStats = useMemo(() => {
    return {
      total: workOrders.length,
      pending: workOrders.filter((w) => ['SUBMITTED', 'VERIFIED'].includes(w.status)).length,
      ready: workOrders.filter((w) => w.status === 'APPROVED').length,
      emergency: workOrders.filter((w) => w.isEmergency).length,
    };
  }, [workOrders]);

  const woColumns = [
    {
      key: 'woNumber',
      label: 'No. WO',
      render: (wo) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono font-semibold text-slate-900">{wo.woNumber}</span>
          {wo.isEmergency && (
            <span className="px-1.5 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-800 text-[10px] font-semibold">
              WOD
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'woType',
      label: 'Jenis',
      render: (wo) => <span className="block max-w-60 text-slate-700">{getWoTypeLabel(wo.woType)}</span>,
    },
    {
      key: 'warehouseCode',
      label: 'Gudang',
      render: (wo) => <span className="font-mono font-semibold text-slate-700">{wo.warehouseCode}</span>,
    },
    {
      key: 'product',
      label: 'Produk & Gramasi',
      render: (wo) => (
        <div className="max-w-65 space-y-1">
          <div className="font-medium text-slate-800">{formatWoLinesSummary(wo)}</div>
          <GoldEntityBadge className="text-[10px]">
            {wo.totalPieces || 0} keping • {Number(wo.totalWeightGrams || 0).toLocaleString('id-ID')} g
          </GoldEntityBadge>
        </div>
      ),
    },
    {
      key: 'ownershipType',
      label: 'Kepemilikan',
      render: (wo) => <StatusBadge status={wo.ownershipType} />,
    },
    {
      key: 'status',
      label: 'Status',
      render: (wo) => <StatusBadge status={wo.status} />,
    },
    {
      key: 'rev',
      label: 'Rev / Cetak',
      render: (wo) => (
        <span className="font-mono text-xs text-slate-500 tabular-nums">
          v{wo.revisionNo} / {wo.printCount}x
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Aksi',
      align: 'right',
      render: (wo) => {
        const isMaker = effectiveUserId && effectiveUserId === wo.makerId;
        const isVerifier = effectiveUserId && effectiveUserId === wo.verifierId;
        const sodBlockedVerify = !isSuperAdmin && isMaker;
        const sodBlockedApprove = !isSuperAdmin && (isMaker || isVerifier);

        return (
          <div className="flex flex-wrap justify-end gap-1.5 whitespace-nowrap">
            {!isReadOnly && wo.status === 'SUBMITTED' && (
              <button
                type="button"
                disabled={sodBlockedVerify}
                title={sodBlockedVerify ? 'Pembuat tidak boleh memverifikasi WO yang sama' : 'Verifikasi Tanda Tangan Elektronik'}
                onClick={() => setSignModal({ id: wo.id, woNumber: wo.woNumber, action: 'verify' })}
                className="min-h-[34px] sm:min-h-[28px] px-2.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed text-[11px] font-semibold"
              >
                {sodBlockedVerify ? 'SoD Terkunci' : 'Verifikasi'}
              </button>
            )}
            {!isReadOnly && ['SUBMITTED', 'VERIFIED'].includes(wo.status) && (
              <>
                <button
                  type="button"
                  disabled={sodBlockedApprove}
                  title={sodBlockedApprove ? 'SoD: Pembuat/Verifikator tidak boleh menyetujui WO yang sama' : 'Setujui E-Sign'}
                  onClick={() => setSignModal({ id: wo.id, woNumber: wo.woNumber, action: 'approve' })}
                  className="h-9 sm:h-7 px-2.5 rounded-md bg-[#006838] hover:bg-[#00522c] text-white disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed text-[11px] font-semibold"
                >
                  {sodBlockedApprove ? 'SoD Terkunci' : 'Setujui'}
                </button>
                {!sodBlockedApprove && (
                  <button
                    type="button"
                    onClick={() => handleSimpleAction(wo.id, 'reject', { reason: 'Revisi diperlukan' })}
                    className="h-9 sm:h-7 px-2.5 rounded-md border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-[11px] font-semibold"
                  >
                    Tolak
                  </button>
                )}
              </>
            )}
            {!isReadOnly && wo.status === 'REJECTED' && (isMaker || isSuperAdmin) && (
              <button
                type="button"
                onClick={() => handleSimpleAction(wo.id, 'revise', { submitImmediately: true })}
                className="h-9 sm:h-7 px-2.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" /> Revisi v{wo.revisionNo + 1}
              </button>
            )}
            {!isReadOnly && wo.status === 'APPROVED' && (
              <>
                <button
                  type="button"
                  onClick={() => openExecModal(wo)}
                  className="h-9 sm:h-7 px-2.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <Play className="w-3 h-3" /> Eksekusi (2 Pelaksana)
                </button>
                <button
                  type="button"
                  onClick={() => handleSimpleAction(wo.id, 'cancel', { reason: 'Dibatalkan sebelum eksekusi' })}
                  className="h-9 sm:h-7 px-2.5 rounded-md border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <XCircle className="w-3 h-3" /> Batal
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => handlePrint(wo.id)}
              className="h-9 sm:h-7 px-2.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <Printer className="w-3 h-3" /> Cetak
            </button>
          </div>
        );
      },
    },
  ];

  const inputCls =
    'w-full h-11 sm:h-9 px-3 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]';

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <PageHeader
          title="Work Order Center &amp; Mode Darurat"
          subtitle="Pembuatan perintah kerja mutasi emas, verifikasi dan persetujuan berjenjang, eksekusi dual control, serta pencatatan WOD."
          breadcrumbs={[{ label: 'Operasional' }, { label: 'Work Order Center' }]}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div className="bg-white border border-[#e2e5e9] rounded-md p-1 flex gap-1">
                <button
                  type="button"
                  onClick={() => setTab('LIST')}
                  className={`min-h-[36px] sm:min-h-[32px] px-3 rounded-md text-xs font-semibold transition-colors ${
                    tab === 'LIST' ? 'bg-[#006838] text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Daftar Work Order
                </button>
                <button
                  type="button"
                  onClick={() => setTab('EMERGENCY')}
                  className={`min-h-[36px] sm:min-h-[32px] px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    tab === 'EMERGENCY' ? 'bg-amber-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Mode Darurat (WOD)
                </button>
              </div>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={handleOpenCreateModal}
                  className="min-h-[40px] sm:min-h-[36px] px-3.5 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="w-4 h-4" /> Buat WO Baru
                </button>
              )}
            </div>
          }
        />

        {tab === 'LIST' && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <StatCard label="Total Work Order" value={woStats.total} icon={ClipboardList} tone="default" />
              <StatCard label="Menunggu Verify / Approve" value={woStats.pending} tone={woStats.pending > 0 ? 'warn' : 'default'} />
              <StatCard label="Siap Eksekusi (APPROVED)" value={woStats.ready} tone="green" />
              <StatCard label="WO Darurat (WOD)" value={woStats.emergency} tone={woStats.emergency > 0 ? 'gold' : 'default'} />
            </div>

            <FilterBar
              searchValue={searchTerm}
              onSearchChange={setSearchTerm}
              searchPlaceholder="Cari nomor WO, dokumen referensi, atau gudang..."
            >
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="h-11 sm:h-9 px-3 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]"
              >
                <option value="">Semua Jenis WO</option>
                {WO_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {getWoTypeLabel(t)}
                  </option>
                ))}
              </select>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="h-11 sm:h-9 px-3 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]"
              >
                <option value="">Semua Status</option>
                {WO_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </FilterBar>

            <DataTable
              columns={woColumns}
              rows={filteredWorkOrders}
              rowKey="id"
              loading={loading}
              emptyState={
                <EmptyState
                  icon={ClipboardList}
                  title="Belum ada Work Order"
                  description="Buat Work Order baru atau sesuaikan filter jenis/status di atas."
                />
              }
            />
          </>
        )}

        {tab === 'EMERGENCY' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            <div className="space-y-5">
              {!isReadOnly && (
                <form onSubmit={handleWodBackEntry} className="bg-white p-5 rounded-lg border border-slate-200 space-y-4 text-xs">
                  <div className="pb-2.5 border-b border-slate-100">
                    <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      Back-Entry WO Darurat (Maks 1×24 Jam)
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">Nomor Seri WOD</label>
                      <input
                        required
                        placeholder="WOD-10-0001"
                        value={wodForm.wodNumber}
                        onChange={(e) => setWodForm({ ...wodForm, wodNumber: e.target.value })}
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">Jenis WO</label>
                      <select
                        value={wodForm.woType}
                        onChange={(e) => setWodForm({ ...wodForm, woType: e.target.value })}
                        className={inputCls}
                      >
                        {WO_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {getWoTypeLabel(t)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">Gudang</label>
                      <input
                        value={wodForm.warehouseCode}
                        onChange={(e) => setWodForm({ ...wodForm, warehouseCode: e.target.value })}
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                    <div className="hidden sm:block" />

                    <WorkOrderLinesEditor
                      linesList={wodForm.lines}
                      products={products}
                      onFetchRecommendation={fetchLineRec}
                      onChangeLines={(newLines) => setWodForm((prev) => ({ ...prev, lines: newLines }))}
                    />

                    <div className="sm:col-span-2">
                      <label className="block text-slate-700 font-semibold mb-1">Waktu Eksekusi Aktual</label>
                      <input
                        required
                        type="datetime-local"
                        value={wodForm.actualExecutedAt}
                        onChange={(e) => setWodForm({ ...wodForm, actualExecutedAt: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-slate-700 font-semibold mb-1">
                        URL / Path Scan Form Bertanda Tangan Basah
                      </label>
                      <input
                        required
                        placeholder="/uploads/wod/WOD-10-0001.pdf"
                        value={wodForm.scanAttachmentUrl}
                        onChange={(e) => setWodForm({ ...wodForm, scanAttachmentUrl: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-slate-700 font-semibold mb-1">
                        Alasan Keterlambatan (jika &gt; 24 jam)
                      </label>
                      <input
                        placeholder="Opsional jika < 24 jam"
                        value={wodForm.lateReason}
                        onChange={(e) => setWodForm({ ...wodForm, lateReason: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full h-11 sm:h-9 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                  >
                    Posting Back-Entry WOD
                  </button>
                </form>
              )}

              {!isReadOnly && (
                <form onSubmit={handleRegisterWod} className="bg-white p-5 rounded-md border border-[#e2e5e9] space-y-3 text-xs">
                  <h2 className="text-sm font-semibold text-slate-900">Registrasi Buku Seri WOD Baru</h2>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      aria-label="Kode gudang WOD"
                      value={wodRegForm.warehouseCode}
                      onChange={(e) => setWodRegForm({ ...wodRegForm, warehouseCode: e.target.value })}
                      placeholder="Gudang (10)"
                      className={`${inputCls} font-mono`}
                    />
                    <input
                      aria-label="Nomor seri awal WOD"
                      type="number"
                      value={wodRegForm.startNumber}
                      onChange={(e) => setWodRegForm({ ...wodRegForm, startNumber: e.target.value })}
                      placeholder="Mulai"
                      className={`${inputCls} font-mono tabular-nums`}
                    />
                    <input
                      aria-label="Nomor seri akhir WOD"
                      type="number"
                      value={wodRegForm.endNumber}
                      onChange={(e) => setWodRegForm({ ...wodRegForm, endNumber: e.target.value })}
                      placeholder="Akhir"
                      className={`${inputCls} font-mono tabular-nums`}
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[40px] sm:min-h-[36px] px-4 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                  >
                    Daftarkan Seri WOD
                  </button>
                </form>
              )}
            </div>

            <div className="bg-white p-5 rounded-lg border border-slate-200">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 mb-3">
                <h2 className="text-sm font-semibold text-slate-900">Register Nomor Seri WOD</h2>
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">{wodList.length} seri</span>
              </div>
              {wodList.length === 0 ? (
                <EmptyState
                  icon={AlertTriangle}
                  title="Belum ada seri WOD terdaftar"
                  description="Daftarkan buku seri formulir WOD darurat terlebih dahulu."
                />
              ) : (
                <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 text-xs">
                  {wodList.slice(0, 40).map((w) => (
                    <div key={w.id} className="py-2.5 flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900">{w.wodNumber}</span>
                      <div className="flex items-center gap-1.5">
                        {w.isLateBackEntry && (
                          <span className="px-2 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-800 text-[10px] font-semibold">
                            LATE EXCEPTION
                          </span>
                        )}
                        <StatusBadge status={w.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Modal Create WO */}
        <Modal
          isOpen={showCreate}
          onClose={() => setShowCreate(false)}
          title="Buat Work Order Baru (Multi-Produk & Qty)"
          subtitle="Setiap Work Order wajib memilih kepemilikan sesuai aturan segregasi zona dan produk."
          size="lg"
        >
          <form onSubmit={handleCreateWo} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Jenis WO</label>
                <select
                  value={form.woType}
                  onChange={(e) => setForm({ ...form, woType: e.target.value })}
                  className={inputCls}
                >
                  {WO_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {getWoTypeLabel(t)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Kepemilikan</label>
                <select
                  value={form.ownershipType}
                  onChange={(e) => setForm({ ...form, ownershipType: e.target.value })}
                  className={inputCls}
                >
                  {OWNERSHIPS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Kode Gudang</label>
                <input
                  value={form.warehouseCode}
                  onChange={(e) => setForm({ ...form, warehouseCode: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Dokumen Referensi (PO/ASN/SBG/SO)</label>
                <input
                  value={form.referenceDoc}
                  onChange={(e) => setForm({ ...form, referenceDoc: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>

              <WorkOrderLinesEditor
                linesList={form.lines}
                products={products}
                onFetchRecommendation={fetchLineRec}
                onChangeLines={(newLines) => setForm((prev) => ({ ...prev, lines: newLines }))}
              />

              {form.woType === 'WO_DFR' && (
                <>
                  <div className="sm:col-span-2 pt-2 border-t border-slate-200 font-semibold text-slate-800">
                    Informasi Surat & Petugas Produsen (Wajib WO-DFR)
                  </div>
                  <input
                    required
                    placeholder="No. Surat (PA/QA/112/2026)"
                    value={form.letterNumber}
                    onChange={(e) => setForm({ ...form, letterNumber: e.target.value })}
                    className={inputCls}
                  />
                  <input
                    required
                    placeholder="Instansi (PT Produsen A)"
                    value={form.externalOrg}
                    onChange={(e) => setForm({ ...form, externalOrg: e.target.value })}
                    className={inputCls}
                  />
                  <input
                    required
                    placeholder="Nama Pengambil"
                    value={form.externalPartyName}
                    onChange={(e) => setForm({ ...form, externalPartyName: e.target.value })}
                    className={inputCls}
                  />
                  <input
                    required
                    placeholder="No. KTP / Identitas"
                    value={form.externalPartyIdNo}
                    onChange={(e) => setForm({ ...form, externalPartyIdNo: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Surat Dikirim</label>
                    <input
                      required
                      type="datetime-local"
                      value={form.letterSentAt}
                      onChange={(e) => setForm({ ...form, letterSentAt: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Surat Diterima</label>
                    <input
                      required
                      type="datetime-local"
                      value={form.letterReceivedAt}
                      onChange={(e) => setForm({ ...form, letterReceivedAt: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                </>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="h-11 sm:h-9 px-4 rounded-md border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="h-11 sm:h-9 px-4 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold"
              >
                Simpan & Ajukan
              </button>
            </div>
          </form>
        </Modal>

        {/* Modal E-Sign MFA (PIN + OTP) */}
        <Modal
          isOpen={Boolean(signModal)}
          onClose={() => setSignModal(null)}
          title={signModal ? `E-Sign MFA: ${signModal.woNumber}` : ''}
          subtitle={
            signModal
              ? `Masukkan PIN E-Sign dan kode OTP 6 digit untuk ${signModal.action === 'verify' ? 'Verifikasi' : 'Persetujuan'}.`
              : ''
          }
          size="sm"
        >
          <form onSubmit={handleESignSubmit} className="space-y-3.5 text-xs">
            <div className="flex items-center gap-2 text-[#006838] font-semibold bg-emerald-50/70 border border-[#b8dfc8] rounded-md px-3 py-2">
              <Lock className="w-4 h-4 shrink-0" />
              Otorisasi Tanda Tangan Elektronik Berjenjang
            </div>
            <div>
              <label htmlFor="wo-esign-pin" className="block font-semibold text-slate-700 mb-1">
                PIN Tanda Tangan Elektronik
              </label>
              <input
                id="wo-esign-pin"
                name="pin"
                required
                type="password"
                autoComplete="off"
                placeholder="Masukkan PIN pribadi"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label htmlFor="wo-esign-otp" className="block font-semibold text-slate-700 mb-1">
                Kode OTP (6 Digit)
              </label>
              <input
                id="wo-esign-otp"
                name="otp"
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="6 digit kode OTP"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSignModal(null)}
                className="min-h-[40px] sm:min-h-[36px] px-4 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[40px] sm:min-h-[36px] px-4 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold"
              >
                Tanda Tangani
              </button>
            </div>
          </form>
        </Modal>

        {/* Modal Dual Control Eksekusi (2 Pelaksana Berbeda) */}
        <Modal
          isOpen={Boolean(execModal)}
          onClose={() => setExecModal(null)}
          title={execModal ? `Eksekusi Dual Control: ${execModal.woNumber}` : ''}
          subtitle="Wajib melibatkan 2 petugas pelaksana berbeda pada unit gudang terkait."
          size="sm"
        >
          <form onSubmit={handleExecuteDualControl} className="space-y-3.5 text-xs">
            <div className="flex items-center gap-2 text-slate-800 font-semibold bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
              <Users className="w-4 h-4 text-[#006838] shrink-0" />
              Unit Gudang {execModal?.warehouseCode || '-'}
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Pelaksana 1</label>
              <select
                required
                value={exec1Id}
                onChange={(e) => setExec1Id(e.target.value)}
                className={inputCls}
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
              <label className="block font-semibold text-slate-700 mb-1">
                Pelaksana 2 {isSuperAdmin ? '(Opsional untuk SUPER_ADMIN)' : '(Wajib Berbeda)'}
              </label>
              <select
                required={!isSuperAdmin}
                value={exec2Id}
                onChange={(e) => setExec2Id(e.target.value)}
                className={inputCls}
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
              <label className="block font-semibold text-slate-700 mb-1">Mode Tanda Tangan</label>
              <select
                value={signMode}
                onChange={(e) => setSignMode(e.target.value)}
                className={inputCls}
              >
                <option value="E_SIGN">E-Sign Aplikasi</option>
                <option value="WET_SIGN">Tanda Tangan Basah (Offline)</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setExecModal(null)}
                className="h-11 sm:h-9 px-4 rounded-md border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="h-11 sm:h-9 px-4 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                Konfirmasi Selesai
              </button>
            </div>
          </form>
        </Modal>

        <WorkOrderPrintModal
          printPreview={printPreview}
          products={products}
          onClose={() => setPrintPreview(null)}
        />
      </div>
    </DashboardLayout>
  );
}
