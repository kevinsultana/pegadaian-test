'use client';

import React, { useEffect, useState, useCallback } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { PageHeader, StatusBadge, GoldEntityBadge, EmptyState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { ShoppingCart, Truck, ShieldAlert, CheckCircle2, PackageCheck } from 'lucide-react';

export default function VaultOrdersPage() {
  const { isReadOnly } = useAuth();
  const [orders, setOrders] = useState([]);
  const [woTransfers, setWoTransfers] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [fifoItems, setFifoItems] = useState({});
  const [riskApproved, setRiskApproved] = useState(false);

  const [pickForm, setPickForm] = useState({
    itemId: '',
    securityBagNo: 'SB-2612-0101',
    expectedProductCode: 'A',
  });
  const [dispatchForm, setDispatchForm] = useState({
    kurirName: 'Rudi CIT',
    vehicleNumber: 'B 7777 CIT',
    sealNo: 'SL-900101',
    securityBagNo: 'SB-2612-0101',
  });

  const reloadOrders = useCallback(async () => {
    try {
      const res = await apiClient.get('/ho/orders');
      setOrders(res.data?.orders || []);
      setWoTransfers(res.data?.woTransfers || []);
    } catch {
      setOrders([]);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiClient
      .get('/ho/orders')
      .then((res) => {
        if (!active) return;
        setOrders(res.data?.orders || []);
        setWoTransfers(res.data?.woTransfers || []);
      })
      .catch(() => {
        if (active) setOrders([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSelectOrder = async (id) => {
    try {
      const [detailRes, fifoRes] = await Promise.all([
        apiClient.get(`/ho/orders/${id}`),
        apiClient.get(`/ho/orders/${id}/available-items`),
      ]);
      setSelectedOrder(detailRes.data);
      setFifoItems(fifoRes.data || {});
    } catch {
      showToast.error('Gagal memuat detail order');
    }
  };

  const handleApprove = async (id) => {
    try {
      const res = await apiClient.patch(`/ho/orders/${id}/approve`, { riskApproved });
      showToast.success(res.message);
      reloadOrders();
      handleSelectOrder(id);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal approve WO-TRF');
    }
  };

  const handlePickScan = async (e) => {
    e.preventDefault();
    if (!selectedOrder) return;
    try {
      const res = await apiClient.patch(`/ho/orders/${selectedOrder.id}/scan-item`, pickForm);
      showToast.success(res.message);
      handleSelectOrder(selectedOrder.id);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal picking item');
    }
  };

  const handleDispatch = async (e) => {
    e.preventDefault();
    if (!selectedOrder) return;
    try {
      const res = await apiClient.patch(`/ho/orders/${selectedOrder.id}/dispatch`, dispatchForm);
      showToast.success(res.message);
      reloadOrders();
      handleSelectOrder(selectedOrder.id);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal dispatch CIT');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <PageHeader
          title="Transfer Vault ke Hub (WO-TRF) &amp; Transit CIT"
          subtitle="Validasi limit asuransi Hub (Rp 5 Miliar), alokasi FIFO per produk, 1 Security Bag = 1 Produk, & batas transit 6 jam."
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Queue */}
          <div className="lg:col-span-4 bg-white rounded-md border border-[#e2e5e9] p-4 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Daftar Permintaan Hub ({orders.length})
            </h2>
            <div className="space-y-2 max-h-[540px] overflow-y-auto">
              {orders.length === 0 ? (
                <EmptyState
                  title="Belum ada permintaan"
                  description="Permintaan transfer dari Hub cabang akan muncul di daftar ini."
                  icon={ShoppingCart}
                />
              ) : (
                orders.map((o) => {
                  const selected = selectedOrder?.id === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => handleSelectOrder(o.id)}
                      className={`w-full text-left p-3 rounded-md border text-xs transition-colors ${
                        selected
                          ? 'border-[#006838] bg-[#edf7f1]/50'
                          : 'border-[#e2e5e9] hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900">{o.id}</span>
                        <StatusBadge status={o.status} />
                      </div>
                      <div className="text-slate-600 mt-1">
                        Tujuan: {o.destLocation?.name || o.destLocId}
                      </div>
                      {o.hoNote && <div className="text-[11px] text-amber-800 mt-1">{o.hoNote}</div>}
                    </button>
                  );
                })
              )}

              {woTransfers.length > 0 && (
                <div className="pt-3 border-t border-slate-100">
                  <div className="text-[11px] font-semibold text-slate-500 uppercase mb-2">
                    WO-TRF Terdaftar
                  </div>
                  <div className="space-y-1.5">
                    {woTransfers.map((w) => (
                      <div
                        key={w.id}
                        className="p-2 rounded border border-[#e2e5e9] bg-slate-50 text-xs flex items-center justify-between gap-2"
                      >
                        <span className="font-mono font-semibold text-slate-800">{w.woNumber}</span>
                        <StatusBadge status={w.status} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Detail & Actions */}
          <div className="lg:col-span-8">
            {selectedOrder ? (
              <div className="bg-white rounded-md border border-[#e2e5e9] p-5 space-y-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <div className="text-base font-semibold font-mono text-slate-900">
                      {selectedOrder.id}
                    </div>
                    <div className="text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                      <span>Tujuan: {selectedOrder.destLocation?.name}</span>
                      <StatusBadge status={selectedOrder.status} />
                    </div>
                  </div>
                  {!isReadOnly && selectedOrder.status === 'SUBMITTED_TO_HO' && (
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-amber-800 font-semibold">
                        <input
                          type="checkbox"
                          checked={riskApproved}
                          onChange={(e) => setRiskApproved(e.target.checked)}
                          className="w-4 h-4 rounded border-slate-300"
                        />
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Eskalasi Risk (&gt; Rp 5M)</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => handleApprove(selectedOrder.id)}
                        className="h-10 sm:h-9 px-3.5 rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold"
                      >
                        Setujui (FIFO)
                      </button>
                    </div>
                  )}
                </div>

                {/* FIFO Suggestions */}
                <div className="space-y-2">
                  <div className="font-semibold text-slate-800">
                    Rekomendasi Serial FIFO per Produk
                  </div>
                  {Object.keys(fifoItems).length === 0 ? (
                    <div className="p-3 rounded-md bg-slate-50 border border-[#e2e5e9] text-slate-500">
                      Belum ada baris rekomendasi FIFO tersedia.
                    </div>
                  ) : (
                    Object.entries(fifoItems).map(([lineId, items]) => (
                      <div
                        key={lineId}
                        className="p-3 rounded-md bg-slate-50 border border-[#e2e5e9] flex flex-wrap gap-1.5"
                      >
                        {items.length === 0 ? (
                          <span className="text-rose-700 font-medium">Stok FIFO kosong</span>
                        ) : (
                          items.map((it) => (
                            <button
                              key={it.id}
                              type="button"
                              onClick={() =>
                                setPickForm({
                                  ...pickForm,
                                  itemId: it.id,
                                  expectedProductCode: it.productCode || 'A',
                                })
                              }
                              className="h-9 sm:h-8 px-2.5 rounded bg-white border border-slate-300 hover:border-[#006838] font-mono text-[11px] inline-flex items-center gap-1.5"
                            >
                              <GoldEntityBadge>P-{it.productCode || 'A'}</GoldEntityBadge>
                              <span>
                                {it.id} ({it.drawer?.code})
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Picking & Security Bag (Touch-Friendly for Tablet Scanner) */}
                {!isReadOnly && ['APPROVED_HO', 'PICKING'].includes(selectedOrder.status) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
                    <form
                      onSubmit={handlePickScan}
                      className="p-4 rounded-md bg-slate-50 border border-[#e2e5e9] space-y-2.5"
                    >
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <PackageCheck className="w-4 h-4 text-[#006838]" />
                        <span>Picking (1 Bag = 1 Produk)</span>
                      </div>
                      <input
                        required
                        placeholder="Serial Number"
                        value={pickForm.itemId}
                        onChange={(e) =>
                          setPickForm({ ...pickForm, itemId: e.target.value.toUpperCase() })
                        }
                        className="w-full h-11 sm:h-9 px-3 rounded-md border border-slate-300 bg-white font-mono"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          required
                          placeholder="No. Bag"
                          value={pickForm.securityBagNo}
                          onChange={(e) =>
                            setPickForm({ ...pickForm, securityBagNo: e.target.value })
                          }
                          className="h-11 sm:h-9 px-3 rounded-md border border-slate-300 bg-white font-mono"
                        />
                        <select
                          value={pickForm.expectedProductCode}
                          onChange={(e) =>
                            setPickForm({ ...pickForm, expectedProductCode: e.target.value })
                          }
                          className="h-11 sm:h-9 px-3 rounded-md border border-slate-300 bg-white"
                        >
                          <option value="A">Produk A</option>
                          <option value="B">Produk B</option>
                          <option value="C">Produk C</option>
                        </select>
                      </div>
                      <button
                        type="submit"
                        className="w-full h-11 sm:h-9 rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold"
                      >
                        Scan &amp; Masukkan Bag
                      </button>
                    </form>

                    <form
                      onSubmit={handleDispatch}
                      className="p-4 rounded-md bg-slate-50 border border-[#e2e5e9] space-y-2.5"
                    >
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <Truck className="w-4 h-4 text-slate-700" />
                        <span>Dispatch CIT (TRANSIT-10-20 &bull; 6 Jam)</span>
                      </div>
                      <input
                        required
                        placeholder="Nomor Seal (SL-900101)"
                        value={dispatchForm.sealNo}
                        onChange={(e) =>
                          setDispatchForm({ ...dispatchForm, sealNo: e.target.value })
                        }
                        className="w-full h-11 sm:h-9 px-3 rounded-md border border-slate-300 bg-white font-mono"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          placeholder="Petugas CIT"
                          value={dispatchForm.kurirName}
                          onChange={(e) =>
                            setDispatchForm({ ...dispatchForm, kurirName: e.target.value })
                          }
                          className="h-11 sm:h-9 px-3 rounded-md border border-slate-300 bg-white"
                        />
                        <input
                          placeholder="No. Kendaraan"
                          value={dispatchForm.vehicleNumber}
                          onChange={(e) =>
                            setDispatchForm({ ...dispatchForm, vehicleNumber: e.target.value })
                          }
                          className="h-11 sm:h-9 px-3 rounded-md border border-slate-300 bg-white font-mono"
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full h-11 sm:h-9 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                      >
                        Serah Terima ke CIT
                      </button>
                    </form>
                  </div>
                )}

                {selectedOrder.status === 'DISPATCHED' && (
                  <div className="p-3 rounded-md bg-[#edf7f1] border border-[#b8dfc8] text-[#00522c] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      Status: <strong>IN-TRANSIT</strong> (
                      <span className="font-mono">{selectedOrder.trackingNumber}</span>) &bull;{' '}
                      {selectedOrder.hoNote}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white rounded-md border border-[#e2e5e9]">
                <EmptyState
                  title="Pilih order transfer Hub"
                  description="Pilih order di panel kiri untuk memproses approval, picking FIFO, atau dispatch CIT."
                  icon={ShoppingCart}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
