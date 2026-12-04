'use client';

import React, { useEffect, useState, useCallback } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { PageHeader, DataTable, StatusBadge, GoldEntityBadge, EmptyState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Box, ScanLine, Layers, AlertOctagon, Plus, CheckCircle2, Truck } from 'lucide-react';

export default function VaultInboundPage() {
  const { isReadOnly } = useAuth();
  const [tab, setTab] = useState('ORDERS');
  const [orders, setOrders] = useState([]);
  const [defects, setDefects] = useState([]);
  const [products, setProducts] = useState([]);
  const [recommendations, setRecommendations] = useState(null);
  const [loadingRec, setLoadingRec] = useState(false);

  const [newOrder, setNewOrder] = useState({
    supplierName: 'PT Produsen A',
    goldBrand: 'A',
    weightGrams: 100,
    qtyRequested: 10,
  });

  const [rcvForm, setRcvForm] = useState({
    orderId: '',
    woNumber: '',
    productCode: 'A',
    executor1Id: '',
    executor2Id: '',
    serialNumber: 'PA100-26-0001',
    skuCode: 'PA-100G',
  });

  const [qcForm, setQcForm] = useState({ itemId: '', actualWeight: '', actualPurity: '999.9' });
  const [qcResult, setQcResult] = useState(null);

  const [putawayForm, setPutawayForm] = useState({
    orderId: '',
    itemId: '',
    productCode: 'A',
    weight: 100,
    drawerCode: '',
    recommendedDrawerCode: '',
    woNumber: '',
    isOverride: false,
    overrideReason: '',
    overrideApprovedBy: '',
  });

  const [dfrForm, setDfrForm] = useState({
    woNumber: '',
    itemIdsText: '',
    pickerName: 'Budi Santoso',
    pickerIdNo: 'KTP 3175xxxxxxxx',
    letterNumber: 'PA/QA/112/2026',
    letterSentAt: '',
    letterReceivedAt: '',
    plannedStart: '',
  });

  const reloadOrders = useCallback(async () => {
    try {
      const res = await apiClient.get('/ho/inbound');
      const list = res.data?.orders || [];
      setOrders(list);
      if (list.length > 0) {
        setRcvForm((p) => (p.orderId ? p : { ...p, orderId: list[0].id }));
        setPutawayForm((p) => (p.orderId ? p : { ...p, orderId: list[0].id }));
      }
    } catch {
      setOrders([]);
    }
  }, []);

  const reloadDefects = useCallback(async () => {
    try {
      const res = await apiClient.get('/reports/quarantine-defect');
      setDefects(res.data?.rows || []);
    } catch {
      setDefects([]);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiClient.get('/ho/inbound').catch(() => ({ data: { orders: [] } })),
      apiClient.get('/reports/quarantine-defect').catch(() => ({ data: { rows: [] } })),
      apiClient.get('/master/products').catch(() => ({ data: { products: [] } })),
    ]).then(([inbRes, defRes, prodRes]) => {
      if (!active) return;
      const orderList = inbRes.data?.orders || [];
      setOrders(orderList);
      if (orderList.length > 0) {
        setRcvForm((p) => (p.orderId ? p : { ...p, orderId: orderList[0].id }));
        setPutawayForm((p) => (p.orderId ? p : { ...p, orderId: orderList[0].id }));
      }
      setDefects(defRes.data?.rows || []);
      const prodList = prodRes.data?.products || [];
      setProducts(prodList);
      if (prodList.length > 0) {
        const firstProd = prodList[0];
        const firstSku = firstProd.skus?.[0];
        setNewOrder((p) => ({
          ...p,
          goldBrand: firstProd.code,
          supplierName: firstProd.vendorName || p.supplierName,
          weightGrams: firstSku?.nominalWeight || p.weightGrams,
        }));
        setRcvForm((p) => ({
          ...p,
          productCode: firstProd.code,
          skuCode: firstSku?.code || p.skuCode,
        }));
        setPutawayForm((p) => ({
          ...p,
          productCode: firstProd.code,
          weight: firstSku?.nominalWeight || p.weight,
        }));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const fetchRecommendations = useCallback(async (prodCode, wt) => {
    if (!prodCode) return;
    setLoadingRec(true);
    try {
      const res = await apiClient.get(
        `/ho/inbound/recommendations?productCode=${encodeURIComponent(prodCode)}&weight=${Number(wt || 0)}`
      );
      setRecommendations(res.data);
      if (res.data?.bestMatch) {
        setPutawayForm((p) => ({
          ...p,
          drawerCode: res.data.bestMatch.drawerCode,
          recommendedDrawerCode: res.data.bestMatch.drawerCode,
          isOverride: false,
        }));
      } else {
        setPutawayForm((p) => ({
          ...p,
          recommendedDrawerCode: '',
        }));
      }
    } catch {
      setRecommendations(null);
    } finally {
      setLoadingRec(false);
    }
  }, []);

  useEffect(() => {
    if (tab !== 'PUTAWAY' || !putawayForm.productCode) return undefined;
    let active = true;
    apiClient
      .get(
        `/ho/inbound/recommendations?productCode=${encodeURIComponent(putawayForm.productCode)}&weight=${Number(
          putawayForm.weight || 0
        )}`
      )
      .then((res) => {
        if (!active) return;
        setRecommendations(res.data);
        if (res.data?.bestMatch) {
          setPutawayForm((p) => ({
            ...p,
            drawerCode: res.data.bestMatch.drawerCode,
            recommendedDrawerCode: res.data.bestMatch.drawerCode,
            isOverride: false,
          }));
        } else {
          setPutawayForm((p) => ({ ...p, recommendedDrawerCode: '' }));
        }
      })
      .catch(() => {
        if (active) setRecommendations(null);
      });
    return () => {
      active = false;
    };
  }, [tab, putawayForm.productCode, putawayForm.weight]);

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/ho/inbound', {
        supplierName: newOrder.supplierName,
        submitImmediately: true,
        lines: [
          {
            goldBrand: newOrder.goldBrand,
            weightGrams: Number(newOrder.weightGrams),
            qtyRequested: Number(newOrder.qtyRequested),
          },
        ],
      });
      showToast.success(res.message);
      reloadOrders();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal membuat PO Inbound');
    }
  };

  const handleApproveOrder = async (id) => {
    try {
      const res = await apiClient.patch(`/ho/inbound/${id}/approve`);
      showToast.success(res.message);
      reloadOrders();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal approve PO Inbound');
    }
  };

  const handleReceive = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.patch(`/ho/inbound/${rcvForm.orderId}/receive`, {
        woNumber: rcvForm.woNumber || undefined,
        productCode: rcvForm.productCode,
        executor1Id: rcvForm.executor1Id || undefined,
        executor2Id: rcvForm.executor2Id || undefined,
        serials: [{ serialNumber: rcvForm.serialNumber, skuCode: rcvForm.skuCode }],
      });
      showToast.success(res.message);
      setQcForm((p) => ({ ...p, itemId: rcvForm.serialNumber }));
      reloadOrders();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal proses Receiving 10-R1x');
    }
  };

  const handleTagQr = async () => {
    try {
      const res = await apiClient.post('/ho/inbound/qc/tag', { itemId: qcForm.itemId });
      showToast.success(res.message);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal Tagging QR');
    }
  };

  const handleInspectQc = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/ho/inbound/qc/inspect', {
        itemId: qcForm.itemId,
        actualWeight: parseFloat(qcForm.actualWeight),
        actualPurity: qcForm.actualPurity,
      });
      setQcResult(res.data);
      showToast.success(res.message);
      reloadDefects();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal inspeksi QC');
    }
  };

  const handlePostGrn = async (id) => {
    try {
      const res = await apiClient.post(`/ho/inbound/${id}/grn`);
      showToast.success(res.message);
      reloadOrders();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal posting GRN');
    }
  };

  const handlePutAway = async (e) => {
    e.preventDefault();
    const isOverride =
      putawayForm.recommendedDrawerCode &&
      putawayForm.drawerCode !== putawayForm.recommendedDrawerCode;
    try {
      const res = await apiClient.post(`/ho/inbound/${putawayForm.orderId || 'INB-MANUAL'}/put-away`, {
        itemId: putawayForm.itemId,
        drawerCode: putawayForm.drawerCode,
        woNumber: putawayForm.woNumber || undefined,
        weightGrams: Number(putawayForm.weight),
        isOverride: Boolean(isOverride),
        overrideReason: putawayForm.overrideReason,
        overrideApprovedBy: putawayForm.overrideApprovedBy,
      });
      showToast.success(res.message);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal putaway ke Vault');
    }
  };

  const handleDefectHandover = async (e) => {
    e.preventDefault();
    try {
      const itemIds = dfrForm.itemIdsText.split(',').map((s) => s.trim()).filter(Boolean);
      const res = await apiClient.post('/ho/inbound/defect/handover', {
        woNumber: dfrForm.woNumber,
        itemIds,
        pickerName: dfrForm.pickerName,
        pickerIdNo: dfrForm.pickerIdNo,
      });
      showToast.success(res.message);
      reloadDefects();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal serah terima Defect (WO-DFR)');
    }
  };

  const orderColumns = [
    { key: 'id', label: 'No. Inbound', className: 'font-mono font-semibold text-slate-900 whitespace-nowrap' },
    { key: 'supplierName', label: 'Produsen', className: 'text-slate-700' },
    {
      key: 'status',
      label: 'Status',
      className: 'whitespace-nowrap',
      render: (o) => <StatusBadge status={o.status} />,
    },
    {
      key: 'actions',
      label: 'Aksi',
      align: 'right',
      className: 'whitespace-nowrap',
      render: (o) => (
        <div className="inline-flex items-center gap-1.5">
          {!isReadOnly && ['DRAFT', 'PENDING_APPROVAL'].includes(o.status) && (
            <button
              type="button"
              onClick={() => handleApproveOrder(o.id)}
              className="h-8 px-2.5 rounded bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold"
            >
              Approve
            </button>
          )}
          {!isReadOnly && o.status === 'RECEIVING' && (
            <button
              type="button"
              onClick={() => handlePostGrn(o.id)}
              className="h-8 px-2.5 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
            >
              Post GRN (PASSED)
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <PageHeader
          title="Penerimaan Vault 3 Tahap, QC &amp; Putaway"
          subtitle="Alur V2.1: Receiving (10-R1x) → Tagging QR & QC (10-T1x) → Staging/GRN (10-S1x) / Quarantine (10-Q1x) → Putaway (10-V1x)."
        />

        {/* Step Tabs */}
        <div className="bg-white border border-[#e2e5e9] rounded-md p-2 flex flex-wrap gap-1.5">
          {[
            { id: 'ORDERS', label: '0. Daftar ASN / PO Inbound' },
            { id: 'RECEIVING', label: '1. Receiving (10-R1x)' },
            { id: 'QC', label: '2. Tagging QR & QC (10-T1x)' },
            { id: 'PUTAWAY', label: '3. Putaway & Beban (10-V1x)' },
            { id: 'DEFECT_DFR', label: '4. Quarantine & WO-DFR (10-Q1x)' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`h-9 px-3 rounded text-xs font-medium transition-colors ${
                tab === t.id
                  ? 'bg-[#006838] text-white'
                  : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'ORDERS' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {!isReadOnly && (
              <form
                onSubmit={handleCreateOrder}
                className="lg:col-span-4 bg-white p-4 rounded-md border border-[#e2e5e9] space-y-3 text-xs self-start"
              >
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5 pb-2 border-b border-slate-100">
                  <Plus className="w-4 h-4 text-[#006838]" />
                  <span>Buat ASN / PO Inbound</span>
                </h2>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Produsen / Supplier</label>
                  <input
                    required
                    value={newOrder.supplierName}
                    onChange={(e) => setNewOrder({ ...newOrder, supplierName: e.target.value })}
                    placeholder="Produsen"
                    className="w-full h-10 sm:h-9 px-3 rounded-md border border-slate-300"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Produk</label>
                    <select
                      value={newOrder.goldBrand}
                      onChange={(e) => {
                        const code = e.target.value;
                        const prod = products.find((p) => p.code === code);
                        setNewOrder({
                          ...newOrder,
                          goldBrand: code,
                          supplierName: prod?.vendorName || newOrder.supplierName,
                          weightGrams: prod?.skus?.[0]?.nominalWeight || newOrder.weightGrams,
                        });
                      }}
                      className="w-full h-10 sm:h-9 px-2 rounded-md border border-slate-300 bg-white"
                    >
                      {products.length > 0 ? (
                        products.map((p) => (
                          <option key={p.code} value={p.code}>
                            {p.code} — {p.brandName || p.name}
                          </option>
                        ))
                      ) : (
                        <>
                          <option value="A">Produk A</option>
                          <option value="B">Produk B</option>
                          <option value="C">Produk C</option>
                        </>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Gram</label>
                    <input
                      type="number"
                      value={newOrder.weightGrams}
                      onChange={(e) => setNewOrder({ ...newOrder, weightGrams: e.target.value })}
                      className="w-full h-10 sm:h-9 px-2.5 rounded-md border border-slate-300 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Qty</label>
                    <input
                      type="number"
                      value={newOrder.qtyRequested}
                      onChange={(e) => setNewOrder({ ...newOrder, qtyRequested: e.target.value })}
                      className="w-full h-10 sm:h-9 px-2.5 rounded-md border border-slate-300 tabular-nums"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full h-10 sm:h-9 rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold"
                >
                  Simpan ASN
                </button>
              </form>
            )}

            <div className={isReadOnly ? 'lg:col-span-12' : 'lg:col-span-8'}>
              <DataTable
                columns={orderColumns}
                rows={orders}
                emptyState={
                  <EmptyState
                    title="Belum ada PO Inbound"
                    description="Buat ASN / PO Inbound baru untuk memulai proses penerimaan."
                    icon={Box}
                  />
                }
              />
            </div>
          </div>
        )}

        {tab === 'RECEIVING' && (
          <form
            onSubmit={handleReceive}
            className="bg-white p-5 rounded-md border border-[#e2e5e9] max-w-xl space-y-4 text-xs"
          >
            <h2 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
              Tahap 1: Receiving Area (10-R1A/R1B/R1C) &mdash; Dual Control
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                placeholder="ID Inbound (INB-...)"
                value={rcvForm.orderId}
                onChange={(e) => setRcvForm({ ...rcvForm, orderId: e.target.value })}
                className="h-11 sm:h-9 px-3 rounded-md border border-slate-300 font-mono"
              />
              <input
                placeholder="No. WO-RCV (opsional)"
                value={rcvForm.woNumber}
                onChange={(e) => setRcvForm({ ...rcvForm, woNumber: e.target.value })}
                className="h-11 sm:h-9 px-3 rounded-md border border-slate-300 font-mono"
              />
              <select
                value={rcvForm.productCode}
                onChange={(e) => {
                  const code = e.target.value;
                  const prod = products.find((p) => p.code === code);
                  const firstSku = prod?.skus?.[0]?.code || rcvForm.skuCode;
                  setRcvForm({ ...rcvForm, productCode: code, skuCode: firstSku });
                }}
                className="h-11 sm:h-9 px-3 rounded-md border border-slate-300 bg-white"
              >
                {products.length > 0 ? (
                  products.map((p) => (
                    <option key={p.code} value={p.code}>
                      Produk {p.code} — {p.brandName || p.name} (10-R1{p.code})
                    </option>
                  ))
                ) : (
                  <>
                    <option value="A">Produk A (10-R1A)</option>
                    <option value="B">Produk B (10-R1B)</option>
                    <option value="C">Produk C (10-R1C)</option>
                  </>
                )}
              </select>
              {(() => {
                const prodSkus = products.find((p) => p.code === rcvForm.productCode)?.skus || [];
                return prodSkus.length > 0 ? (
                  <select
                    value={rcvForm.skuCode}
                    onChange={(e) => setRcvForm({ ...rcvForm, skuCode: e.target.value })}
                    className="h-11 sm:h-9 px-3 rounded-md border border-slate-300 bg-white font-mono"
                  >
                    {prodSkus.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} ({s.nominalWeight}g)
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    required
                    placeholder="SKU (PA-100G)"
                    value={rcvForm.skuCode}
                    onChange={(e) =>
                      setRcvForm({ ...rcvForm, skuCode: e.target.value.toUpperCase() })
                    }
                    className="h-11 sm:h-9 px-3 rounded-md border border-slate-300 font-mono"
                  />
                );
              })()}
              <input
                required
                placeholder="Serial Number (PA100-26-0001)"
                value={rcvForm.serialNumber}
                onChange={(e) =>
                  setRcvForm({ ...rcvForm, serialNumber: e.target.value.toUpperCase() })
                }
                className="sm:col-span-2 h-11 sm:h-9 px-3 rounded-md border border-slate-300 font-mono"
              />
              <input
                placeholder="ID Pelaksana 1"
                value={rcvForm.executor1Id}
                onChange={(e) => setRcvForm({ ...rcvForm, executor1Id: e.target.value })}
                className="h-11 sm:h-9 px-3 rounded-md border border-slate-300"
              />
              <input
                placeholder="ID Pelaksana 2 (Berbeda)"
                value={rcvForm.executor2Id}
                onChange={(e) => setRcvForm({ ...rcvForm, executor2Id: e.target.value })}
                className="h-11 sm:h-9 px-3 rounded-md border border-slate-300"
              />
            </div>
            {!isReadOnly && (
              <button
                type="submit"
                className="w-full h-11 sm:h-9 rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold"
              >
                Konfirmasi Terima (RECEIVED_UNTAGGED)
              </button>
            )}
          </form>
        )}

        {tab === 'QC' && (
          <div className="bg-white p-5 rounded-md border border-[#e2e5e9] max-w-xl space-y-4 text-xs">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2 pb-2 border-b border-slate-100">
              <ScanLine className="w-4 h-4 text-[#006838]" />
              <span>Tahap 2: Tagging QR &amp; Quality Check (10-T1x)</span>
            </h2>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                placeholder="Serial Number"
                value={qcForm.itemId}
                onChange={(e) =>
                  setQcForm({ ...qcForm, itemId: e.target.value.toUpperCase() })
                }
                className="flex-1 h-11 sm:h-9 px-3 rounded-md border border-slate-300 font-mono"
              />
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={handleTagQr}
                  className="h-11 sm:h-9 px-4 rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold shrink-0"
                >
                  1. Tag QR
                </button>
              )}
            </div>
            <form onSubmit={handleInspectQc} className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100">
              <input
                required
                type="number"
                step="0.001"
                placeholder="Berat Aktual (g)"
                value={qcForm.actualWeight}
                onChange={(e) => setQcForm({ ...qcForm, actualWeight: e.target.value })}
                className="h-11 sm:h-9 px-3 rounded-md border border-slate-300 tabular-nums"
              />
              <input
                required
                placeholder="Kadar (999.9)"
                value={qcForm.actualPurity}
                onChange={(e) => setQcForm({ ...qcForm, actualPurity: e.target.value })}
                className="h-11 sm:h-9 px-3 rounded-md border border-slate-300 tabular-nums"
              />
              {!isReadOnly && (
                <button
                  type="submit"
                  className="col-span-2 h-11 sm:h-9 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                >
                  2. Submit Hasil QC
                </button>
              )}
            </form>
            {qcResult && (
              <div
                className={`p-3 rounded-md border flex items-center gap-2 ${
                  qcResult.qcResult === 'PASSED'
                    ? 'bg-[#edf7f1] border-[#b8dfc8] text-[#00522c]'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Hasil: <strong>{qcResult.qcResult}</strong> (Selisih {qcResult.weightDiff}g, Tol ±
                  {qcResult.tolerance}g) &rarr; <span className="font-mono">{qcResult.targetLocation}</span>
                </span>
              </div>
            )}
          </div>
        )}

        {tab === 'PUTAWAY' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form
              onSubmit={handlePutAway}
              className="bg-white p-5 rounded-md border border-[#e2e5e9] space-y-3 text-xs self-start"
            >
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2 pb-2 border-b border-slate-100">
                <Layers className="w-4 h-4 text-[#006838]" />
                <span>Tahap 3: Putaway Staging (10-S1x) &rarr; Vault (10-V1x)</span>
              </h2>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  required
                  placeholder="Serial Number"
                  value={putawayForm.itemId}
                  onChange={(e) =>
                    setPutawayForm({ ...putawayForm, itemId: e.target.value.toUpperCase() })
                  }
                  className="h-11 sm:h-9 px-3 rounded-md border border-slate-300 font-mono"
                />
                <select
                  value={putawayForm.productCode}
                  onChange={(e) => {
                    const code = e.target.value;
                    const prod = products.find((p) => p.code === code);
                    setPutawayForm({
                      ...putawayForm,
                      productCode: code,
                      weight: prod?.skus?.[0]?.nominalWeight || putawayForm.weight,
                    });
                  }}
                  className="h-11 sm:h-9 px-3 rounded-md border border-slate-300 bg-white"
                >
                  {products.length > 0 ? (
                    products.map((p) => (
                      <option key={p.code} value={p.code}>
                        Produk {p.code} — {p.brandName || p.name}
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="A">Produk A</option>
                      <option value="B">Produk B</option>
                      <option value="C">Produk C</option>
                    </>
                  )}
                </select>
                <input
                  type="number"
                  placeholder="Berat (g)"
                  value={putawayForm.weight}
                  onChange={(e) => setPutawayForm({ ...putawayForm, weight: e.target.value })}
                  className="h-11 sm:h-9 px-3 rounded-md border border-slate-300 tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => fetchRecommendations(putawayForm.productCode, putawayForm.weight)}
                  className="h-11 sm:h-9 px-3 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium"
                >
                  {loadingRec ? 'Menghitung...' : 'Refresh Rekomendasi'}
                </button>
              </div>
              <input
                required
                placeholder="Kode Bin Tujuan (10-V1A-02-3-B2)"
                value={putawayForm.drawerCode}
                onChange={(e) => setPutawayForm({ ...putawayForm, drawerCode: e.target.value })}
                className="w-full h-11 sm:h-9 px-3 rounded-md border border-slate-300 font-mono"
              />
              {putawayForm.recommendedDrawerCode &&
                putawayForm.drawerCode !== putawayForm.recommendedDrawerCode && (
                  <div className="p-3 rounded-md bg-amber-50 border border-amber-200 space-y-2">
                    <div className="font-semibold text-amber-800">
                      Override Lokasi (PAV-004): Wajib Alasan &amp; Approval Supervisor
                    </div>
                    <input
                      required
                      placeholder="Alasan Override"
                      value={putawayForm.overrideReason}
                      onChange={(e) =>
                        setPutawayForm({ ...putawayForm, overrideReason: e.target.value })
                      }
                      className="w-full h-9 px-3 rounded border border-amber-300 bg-white"
                    />
                    <input
                      required
                      placeholder="Disetujui Oleh (SV01 / KV01)"
                      value={putawayForm.overrideApprovedBy}
                      onChange={(e) =>
                        setPutawayForm({ ...putawayForm, overrideApprovedBy: e.target.value })
                      }
                      className="w-full h-9 px-3 rounded border border-amber-300 bg-white"
                    />
                  </div>
                )}
              {!isReadOnly && (
                <button
                  type="submit"
                  className="w-full h-11 sm:h-9 rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold"
                >
                  Eksekusi Putaway (400kg/80kg Check)
                </button>
              )}
            </form>

            <div className="bg-white p-5 rounded-md border border-[#e2e5e9] space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
                Rekomendasi Lemari &amp; Bin Otomatis (PAV-001)
              </h3>
              {recommendations?.recommendedCabinet && recommendations?.recommendedDrawer && (
                <div className="p-3.5 rounded-md bg-[#edf7f1] border border-[#b8dfc8] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#00522c]">
                      Lemari: <span className="font-mono">{recommendations.recommendedCabinet.code}</span> (
                      {recommendations.recommendedCabinet.zoneCode || 'VAULT'})
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#006838] text-white text-[10px] font-mono font-semibold tabular-nums">
                      {recommendations.recommendedCabinet.utilizationPct}% Terpakai
                    </span>
                  </div>
                  <div className="text-[#006838] tabular-nums">
                    Merek:{' '}
                    <strong>
                      {recommendations.recommendedCabinet.brandName ||
                        `Produk ${putawayForm.productCode}`}
                    </strong>{' '}
                    &bull; Beban: {recommendations.recommendedCabinet.currentWeightKg}/
                    {recommendations.recommendedCabinet.maxWeightKg} kg
                  </div>
                  <div className="text-slate-900 font-mono font-semibold">
                    Bin Otomatis: {recommendations.recommendedDrawer.code} (Level{' '}
                    {recommendations.recommendedDrawer.level}, sisa{' '}
                    {recommendations.recommendedDrawer.levelRemainingKg} kg)
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {recommendations.recommendedDrawer.reason}
                  </div>
                </div>
              )}
              {recommendations?.capacityExhausted && (
                <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-800 font-medium">
                  Alert Kapasitas (PAV-008): Semua lemari Produk {putawayForm.productCode} melebihi
                  ambang 80%. Barang tetap di Staging.
                </div>
              )}
              <div className="space-y-1.5 max-h-72 overflow-y-auto">
                {(recommendations?.recommendations || []).map((r) => (
                  <button
                    key={r.drawerId}
                    type="button"
                    onClick={() => setPutawayForm((p) => ({ ...p, drawerCode: r.drawerCode }))}
                    className="w-full text-left p-2.5 rounded-md border border-[#e2e5e9] hover:border-[#006838] transition-colors"
                  >
                    <div className="flex justify-between font-semibold">
                      <span className="font-mono text-slate-900">{r.drawerCode}</span>
                      <span className="text-[#006838] font-mono tabular-nums">
                        Utilisasi {r.cabinetUtilPct}%
                      </span>
                    </div>
                    <div className="text-slate-500 mt-0.5">{r.reason}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'DEFECT_DFR' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {!isReadOnly && (
              <form
                onSubmit={handleDefectHandover}
                className="bg-white p-5 rounded-md border border-[#e2e5e9] space-y-3 text-xs self-start"
              >
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2 pb-2 border-b border-slate-100">
                  <Truck className="w-4 h-4 text-rose-600" />
                  <span>Serah Terima Barang Defect ke Produsen (WO-DFR)</span>
                </h2>
                <input
                  required
                  placeholder="No. WO-DFR (WO-DFR-10-2612-0001)"
                  value={dfrForm.woNumber}
                  onChange={(e) => setDfrForm({ ...dfrForm, woNumber: e.target.value })}
                  className="w-full h-11 sm:h-9 px-3 rounded-md border border-slate-300 font-mono"
                />
                <input
                  required
                  placeholder="Serial Defect (pisahkan koma, mis: PA025-26-0007)"
                  value={dfrForm.itemIdsText}
                  onChange={(e) => setDfrForm({ ...dfrForm, itemIdsText: e.target.value })}
                  className="w-full h-11 sm:h-9 px-3 rounded-md border border-slate-300 font-mono"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    placeholder="Nama Pengambil"
                    value={dfrForm.pickerName}
                    onChange={(e) => setDfrForm({ ...dfrForm, pickerName: e.target.value })}
                    className="h-11 sm:h-9 px-3 rounded-md border border-slate-300"
                  />
                  <input
                    required
                    placeholder="No. Identitas"
                    value={dfrForm.pickerIdNo}
                    onChange={(e) => setDfrForm({ ...dfrForm, pickerIdNo: e.target.value })}
                    className="h-11 sm:h-9 px-3 rounded-md border border-slate-300"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full h-11 sm:h-9 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                >
                  Serahkan ke Petugas Produsen
                </button>
              </form>
            )}

            <div className="bg-white p-5 rounded-md border border-[#e2e5e9] space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2 pb-2 border-b border-slate-100">
                <AlertOctagon className="w-4 h-4 text-rose-600" />
                <span>Daftar Barang Quarantine / VENDOR_DEFECT (10-Q1x)</span>
              </h3>
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {defects.length === 0 ? (
                  <div className="py-6 text-center text-slate-400">
                    Tidak ada barang Defect di Quarantine
                  </div>
                ) : (
                  defects.map((d) => (
                    <div key={d.serial} className="py-2.5 flex justify-between items-center gap-2">
                      <div>
                        <div className="font-mono font-semibold text-slate-900">
                          {d.serial}{' '}
                          <GoldEntityBadge className="ml-1">Produk {d.productCode}</GoldEntityBadge>
                        </div>
                        <div className="text-slate-500 mt-0.5 font-mono text-[11px]">
                          {d.locationCode} &bull; {d.ownershipType}
                        </div>
                      </div>
                      <span className="text-rose-700 font-semibold tabular-nums">
                        {d.actualWeight || d.nominalWeight} g
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
