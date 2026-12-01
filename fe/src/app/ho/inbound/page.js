'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Box, ScanLine, Layers, AlertOctagon, Plus, CheckCircle2, Truck } from 'lucide-react';

export default function VaultInboundPage() {
  const { isReadOnly } = useAuth();
  const [tab, setTab] = useState('ORDERS'); // ORDERS | RECEIVING | QC | PUTAWAY | DEFECT_DFR
  const [orders, setOrders] = useState([]);
  const [defects, setDefects] = useState([]);
  const [products, setProducts] = useState([]);
  const [recommendations, setRecommendations] = useState(null);
  const [loadingRec, setLoadingRec] = useState(false);

  // Create ASN / Inbound Order
  const [newOrder, setNewOrder] = useState({
    supplierName: 'PT Produsen A',
    goldBrand: 'A',
    weightGrams: 100,
    qtyRequested: 10,
  });

  // Tahap 1: Receiving 10-R1x
  const [rcvForm, setRcvForm] = useState({
    orderId: '',
    woNumber: '',
    productCode: 'A',
    executor1Id: '',
    executor2Id: '',
    serialNumber: 'PA100-26-0001',
    skuCode: 'PA-100G',
  });

  // Tahap 2: Tagging QR & QC 10-T1x
  const [qcForm, setQcForm] = useState({ itemId: '', actualWeight: '', actualPurity: '999.9' });
  const [qcResult, setQcResult] = useState(null);

  // Tahap 3: Putaway 10-S1x -> 10-V1x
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

  // Tahap DFV: Pengambilan Defect via WO-DFR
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

  const loadOrders = async () => {
    try {
      const res = await apiClient.get('/ho/inbound');
      const list = res.data?.orders || [];
      setOrders(list);
      if (list.length > 0 && !rcvForm.orderId) {
        setRcvForm((p) => ({ ...p, orderId: list[0].id }));
        setPutawayForm((p) => ({ ...p, orderId: list[0].id }));
      }
    } catch {
      setOrders([]);
    }
  };

  const loadDefects = async () => {
    try {
      const res = await apiClient.get('/reports/quarantine-defect');
      setDefects(res.data?.rows || []);
    } catch {
      setDefects([]);
    }
  };

  const loadProducts = async () => {
    try {
      const res = await apiClient.get('/master/products');
      const list = res.data?.products || [];
      setProducts(list);
      if (list.length > 0) {
        const firstProd = list[0];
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
    } catch {
      setProducts([]);
    }
  };

  useEffect(() => {
    loadOrders();
    loadDefects();
    loadProducts();
  }, []);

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
      loadOrders();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal membuat PO Inbound');
    }
  };

  const handleApproveOrder = async (id) => {
    try {
      const res = await apiClient.patch(`/ho/inbound/${id}/approve`);
      showToast.success(res.message);
      loadOrders();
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
      loadOrders();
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
      loadDefects();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal inspeksi QC');
    }
  };

  const handlePostGrn = async (id) => {
    try {
      const res = await apiClient.post(`/ho/inbound/${id}/grn`);
      showToast.success(res.message);
      loadOrders();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal posting GRN');
    }
  };

  const fetchRecommendations = async (prodCode = putawayForm.productCode, wt = putawayForm.weight) => {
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
  };

  useEffect(() => {
    if (tab === 'PUTAWAY' && putawayForm.productCode) {
      fetchRecommendations(putawayForm.productCode, putawayForm.weight);
    }
  }, [tab, putawayForm.productCode, putawayForm.weight]);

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
      loadDefects();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal serah terima Defect (WO-DFR)');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Box className="w-6 h-6 text-emerald-700" />
              Penerimaan Vault 3 Tahap, QC & Putaway (IBV / TQV / PAV / DFV)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Alur V2.1: Receiving (10-R1x) → Tagging QR & QC (10-T1x) → Staging/GRN (10-S1x) atau Quarantine (10-Q1x) → Putaway (10-V1x)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'ORDERS', label: '0. Daftar ASN / PO Inbound' },
            { id: 'RECEIVING', label: '1. Receiving (10-R1x)' },
            { id: 'QC', label: '2. Tagging QR & QC (10-T1x)' },
            { id: 'PUTAWAY', label: '3. Putaway & Beban (10-V1x)' },
            { id: 'DEFECT_DFR', label: '4. Quarantine & WO-DFR (10-Q1x)' },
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

        {tab === 'ORDERS' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {!isReadOnly && (
              <form onSubmit={handleCreateOrder} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-emerald-700" /> Buat ASN / PO Inbound Baru
                </h2>
                <input required value={newOrder.supplierName} onChange={(e) => setNewOrder({ ...newOrder, supplierName: e.target.value })} placeholder="Produsen" className="w-full px-3 py-2 rounded-xl border" />
                <div className="grid grid-cols-3 gap-2">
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
                    className="px-3 py-2 rounded-xl border"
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
                  <input type="number" value={newOrder.weightGrams} onChange={(e) => setNewOrder({ ...newOrder, weightGrams: e.target.value })} placeholder="Gram" className="px-3 py-2 rounded-xl border" />
                  <input type="number" value={newOrder.qtyRequested} onChange={(e) => setNewOrder({ ...newOrder, qtyRequested: e.target.value })} placeholder="Qty" className="px-3 py-2 rounded-xl border" />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-semibold">Simpan ASN</button>
              </form>
            )}

            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">No. Inbound</th>
                    <th className="px-4 py-3">Produsen</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="px-4 py-3 font-mono font-bold">{o.id}</td>
                      <td className="px-4 py-3">{o.supplierName}</td>
                      <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{o.status}</span></td>
                      <td className="px-4 py-3 text-right space-x-2">
                        {!isReadOnly && ['DRAFT', 'PENDING_APPROVAL'].includes(o.status) && (
                          <button onClick={() => handleApproveOrder(o.id)} className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold">Approve</button>
                        )}
                        {!isReadOnly && o.status === 'RECEIVING' && (
                          <button onClick={() => handlePostGrn(o.id)} className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold">Post GRN (PASSED)</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'RECEIVING' && (
          <form onSubmit={handleReceive} className="bg-white p-6 rounded-2xl border border-slate-200 max-w-xl space-y-4 text-xs">
            <h2 className="text-sm font-bold text-slate-900">Tahap 1: Receiving Area (10-R1A/R1B/R1C) — Dual Control</h2>
            <div className="grid grid-cols-2 gap-3">
              <input required placeholder="ID Inbound (INB-...)" value={rcvForm.orderId} onChange={(e) => setRcvForm({ ...rcvForm, orderId: e.target.value })} className="px-3 py-2 rounded-xl border font-mono" />
              <input placeholder="No. WO-RCV (opsional)" value={rcvForm.woNumber} onChange={(e) => setRcvForm({ ...rcvForm, woNumber: e.target.value })} className="px-3 py-2 rounded-xl border font-mono" />
              <select
                value={rcvForm.productCode}
                onChange={(e) => {
                  const code = e.target.value;
                  const prod = products.find((p) => p.code === code);
                  const firstSku = prod?.skus?.[0]?.code || rcvForm.skuCode;
                  setRcvForm({ ...rcvForm, productCode: code, skuCode: firstSku });
                }}
                className="px-3 py-2 rounded-xl border"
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
                    className="px-3 py-2 rounded-xl border font-mono"
                  >
                    {prodSkus.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} ({s.nominalWeight}g)
                      </option>
                    ))}
                  </select>
                ) : (
                  <input required placeholder="SKU (PA-100G)" value={rcvForm.skuCode} onChange={(e) => setRcvForm({ ...rcvForm, skuCode: e.target.value.toUpperCase() })} className="px-3 py-2 rounded-xl border font-mono" />
                );
              })()}
              <input required placeholder="Serial Number (PA100-26-0001)" value={rcvForm.serialNumber} onChange={(e) => setRcvForm({ ...rcvForm, serialNumber: e.target.value.toUpperCase() })} className="col-span-2 px-3 py-2 rounded-xl border font-mono" />
              <input placeholder="ID Pelaksana 1" value={rcvForm.executor1Id} onChange={(e) => setRcvForm({ ...rcvForm, executor1Id: e.target.value })} className="px-3 py-2 rounded-xl border" />
              <input placeholder="ID Pelaksana 2 (Berbeda)" value={rcvForm.executor2Id} onChange={(e) => setRcvForm({ ...rcvForm, executor2Id: e.target.value })} className="px-3 py-2 rounded-xl border" />
            </div>
            {!isReadOnly && <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">Konfirmasi Terima (RECEIVED_UNTAGGED)</button>}
          </form>
        )}

        {tab === 'QC' && (
          <div className="bg-white p-6 rounded-2xl border border-slate-200 max-w-xl space-y-4 text-xs">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ScanLine className="w-4 h-4 text-emerald-700" />
              Tahap 2: Tagging QR & Quality Check (10-T1x)
            </h2>
            <div className="flex gap-2">
              <input placeholder="Serial Number" value={qcForm.itemId} onChange={(e) => setQcForm({ ...qcForm, itemId: e.target.value.toUpperCase() })} className="flex-1 px-3 py-2 rounded-xl border font-mono" />
              {!isReadOnly && <button type="button" onClick={handleTagQr} className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-semibold">1. Tag QR</button>}
            </div>
            <form onSubmit={handleInspectQc} className="grid grid-cols-2 gap-3 pt-2 border-t">
              <input required type="number" step="0.001" placeholder="Berat Aktual (g)" value={qcForm.actualWeight} onChange={(e) => setQcForm({ ...qcForm, actualWeight: e.target.value })} className="px-3 py-2 rounded-xl border" />
              <input required placeholder="Kadar (999.9)" value={qcForm.actualPurity} onChange={(e) => setQcForm({ ...qcForm, actualPurity: e.target.value })} className="px-3 py-2 rounded-xl border" />
              {!isReadOnly && <button type="submit" className="col-span-2 py-2.5 rounded-xl bg-slate-900 text-white font-bold">2. Submit Hasil QC</button>}
            </form>
            {qcResult && (
              <div className={`p-3 rounded-xl border flex items-center gap-2 ${qcResult.qcResult === 'PASSED' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
                <CheckCircle2 className="w-4 h-4" />
                <span>Hasil: <b>{qcResult.qcResult}</b> (Selisih {qcResult.weightDiff}g, Tol ±{qcResult.tolerance}g) → {qcResult.targetLocation}</span>
              </div>
            )}
          </div>
        )}

        {tab === 'PUTAWAY' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handlePutAway} className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3 text-xs">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-700" />
                Tahap 3: Putaway Staging (10-S1x) → Vault (10-V1x)
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="Serial Number" value={putawayForm.itemId} onChange={(e) => setPutawayForm({ ...putawayForm, itemId: e.target.value.toUpperCase() })} className="px-3 py-2 rounded-xl border font-mono" />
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
                  className="px-3 py-2 rounded-xl border"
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
                <input type="number" placeholder="Berat (g)" value={putawayForm.weight} onChange={(e) => setPutawayForm({ ...putawayForm, weight: e.target.value })} className="px-3 py-2 rounded-xl border" />
                <button type="button" onClick={() => fetchRecommendations()} className="px-3 py-2 rounded-xl bg-sky-600 text-white font-semibold">
                  {loadingRec ? 'Menghitung...' : 'Refresh Rekomendasi'}
                </button>
              </div>
              <input required placeholder="Kode Bin Tujuan (10-V1A-02-3-B2)" value={putawayForm.drawerCode} onChange={(e) => setPutawayForm({ ...putawayForm, drawerCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono" />
              {putawayForm.recommendedDrawerCode && putawayForm.drawerCode !== putawayForm.recommendedDrawerCode && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                  <div className="font-bold text-amber-800">Override Lokasi Terdeteksi (PAV-004): Wajib Alasan & Approval Supervisor</div>
                  <input required placeholder="Alasan Override" value={putawayForm.overrideReason} onChange={(e) => setPutawayForm({ ...putawayForm, overrideReason: e.target.value })} className="w-full px-3 py-1.5 rounded-lg border bg-white" />
                  <input required placeholder="Disetujui Oleh (SV01 / KV01)" value={putawayForm.overrideApprovedBy} onChange={(e) => setPutawayForm({ ...putawayForm, overrideApprovedBy: e.target.value })} className="w-full px-3 py-1.5 rounded-lg border bg-white" />
                </div>
              )}
              {!isReadOnly && <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">Eksekusi Putaway (400kg/80kg Check)</button>}
            </form>

            <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900">Rekomendasi Lemari & Bin Otomatis (PAV-001)</h3>
              {recommendations?.recommendedCabinet && recommendations?.recommendedDrawer && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-900">
                      Lemari Terpilih: {recommendations.recommendedCabinet.code} ({recommendations.recommendedCabinet.zoneCode || 'VAULT'})
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-700 text-white text-[10px] font-bold">
                      {recommendations.recommendedCabinet.utilizationPct}% Terpakai
                    </span>
                  </div>
                  <div className="text-emerald-800">
                    Merek: <b>{recommendations.recommendedCabinet.brandName || `Produk ${putawayForm.productCode}`}</b> • Beban: {recommendations.recommendedCabinet.currentWeightKg}/{recommendations.recommendedCabinet.maxWeightKg} kg
                  </div>
                  <div className="text-emerald-900 font-mono font-semibold">
                    Bin Otomatis: {recommendations.recommendedDrawer.code} (Level {recommendations.recommendedDrawer.level}, sisa {recommendations.recommendedDrawer.levelRemainingKg} kg)
                  </div>
                  <div className="text-[11px] text-emerald-700">{recommendations.recommendedDrawer.reason}</div>
                </div>
              )}
              {recommendations?.capacityExhausted && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  Alert Kapasitas (PAV-008): Semua lemari Produk {putawayForm.productCode} penuh/melebihi ambang 80%. Barang tetap di Staging!
                </div>
              )}
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {(recommendations?.recommendations || []).map((r) => (
                  <div key={r.drawerId} onClick={() => setPutawayForm((p) => ({ ...p, drawerCode: r.drawerCode }))} className="p-3 rounded-xl border hover:border-emerald-500 cursor-pointer">
                    <div className="flex justify-between font-bold">
                      <span className="font-mono">{r.drawerCode}</span>
                      <span className="text-emerald-700">Utilisasi {r.cabinetUtilPct}%</span>
                    </div>
                    <div className="text-slate-500 mt-1">{r.reason}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'DEFECT_DFR' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {!isReadOnly && (
              <form onSubmit={handleDefectHandover} className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3 text-xs">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-rose-600" />
                  Serah Terima Barang Defect ke Produsen (WO-DFR)
                </h2>
                <input required placeholder="No. WO-DFR (WO-DFR-10-2612-0001)" value={dfrForm.woNumber} onChange={(e) => setDfrForm({ ...dfrForm, woNumber: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono" />
                <input required placeholder="Serial Defect (pisahkan koma, mis: PA025-26-0007)" value={dfrForm.itemIdsText} onChange={(e) => setDfrForm({ ...dfrForm, itemIdsText: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono" />
                <div className="grid grid-cols-2 gap-2">
                  <input required placeholder="Nama Pengambil" value={dfrForm.pickerName} onChange={(e) => setDfrForm({ ...dfrForm, pickerName: e.target.value })} className="px-3 py-2 rounded-xl border" />
                  <input required placeholder="No. Identitas" value={dfrForm.pickerIdNo} onChange={(e) => setDfrForm({ ...dfrForm, pickerIdNo: e.target.value })} className="px-3 py-2 rounded-xl border" />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-rose-600 text-white font-bold">Serahkan ke Petugas Produsen</button>
              </form>
            )}

            <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <AlertOctagon className="w-4 h-4 text-purple-600" />
                Daftar Barang Quarantine / VENDOR_DEFECT (10-Q1x)
              </h3>
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {defects.length === 0 ? (
                  <div className="py-6 text-center text-slate-400">Tidak ada barang Defect di Quarantine</div>
                ) : (
                  defects.map((d) => (
                    <div key={d.serial} className="py-2 flex justify-between">
                      <div>
                        <div className="font-mono font-bold">{d.serial} (Produk {d.productCode})</div>
                        <div className="text-slate-500">{d.locationCode} • {d.ownershipType}</div>
                      </div>
                      <span className="text-rose-700 font-semibold">{d.actualWeight || d.nominalWeight}g</span>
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
