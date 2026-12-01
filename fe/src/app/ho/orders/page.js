'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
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

  const [pickForm, setPickForm] = useState({ itemId: '', securityBagNo: 'SB-2612-0101', expectedProductCode: 'A' });
  const [dispatchForm, setDispatchForm] = useState({ kurirName: 'Rudi CIT', vehicleNumber: 'B 7777 CIT', sealNo: 'SL-900101', securityBagNo: 'SB-2612-0101' });

  const loadOrders = async () => {
    try {
      const res = await apiClient.get('/ho/orders');
      setOrders(res.data?.orders || []);
      setWoTransfers(res.data?.woTransfers || []);
    } catch {
      setOrders([]);
    }
  };

  useEffect(() => {
    loadOrders();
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
      loadOrders();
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
      loadOrders();
      handleSelectOrder(selectedOrder.id);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal dispatch CIT');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ShoppingCart className="w-6 h-6 text-emerald-700" />
            Transfer Vault ke Hub (WO-TRF / TVH) & Transit CIT
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Validasi Limit Asuransi Hub (Rp 5 Miliar), Alokasi FIFO per Produk, 1 Security Bag = 1 Produk, & Batas Transit 6 Jam (TRANSIT-10-20)
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Daftar Permintaan Hub</h2>
            <div className="space-y-2 max-h-[520px] overflow-y-auto">
              {orders.map((o) => (
                <div
                  key={o.id}
                  onClick={() => handleSelectOrder(o.id)}
                  className={`p-3 rounded-xl border cursor-pointer text-xs ${selectedOrder?.id === o.id ? 'border-emerald-600 bg-emerald-50/50' : 'border-slate-200 hover:bg-slate-50'}`}
                >
                  <div className="flex justify-between font-bold">
                    <span className="font-mono">{o.id}</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px]">{o.status}</span>
                  </div>
                  <div className="text-slate-500 mt-1">Tujuan: {o.destLocation?.name || o.destLocId}</div>
                  {o.hoNote && <div className="text-[11px] text-amber-700 mt-1">{o.hoNote}</div>}
                </div>
              ))}
              {woTransfers.length > 0 && (
                <div className="pt-3 border-t">
                  <div className="text-[11px] font-bold text-slate-400 uppercase mb-2">WO-TRF Terdaftar</div>
                  {woTransfers.map((w) => (
                    <div key={w.id} className="p-2 rounded-lg bg-slate-50 border text-xs mb-1.5 flex justify-between">
                      <span className="font-mono font-semibold">{w.woNumber}</span>
                      <span className="font-bold">{w.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-2">
            {selectedOrder ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
                  <div>
                    <div className="text-base font-bold font-mono">{selectedOrder.id}</div>
                    <div className="text-slate-500">Tujuan: {selectedOrder.destLocation?.name} • Status: <b>{selectedOrder.status}</b></div>
                  </div>
                  {!isReadOnly && selectedOrder.status === 'SUBMITTED_TO_HO' && (
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1.5 text-[11px] text-amber-800 font-semibold">
                        <input type="checkbox" checked={riskApproved} onChange={(e) => setRiskApproved(e.target.checked)} />
                        <ShieldAlert className="w-3.5 h-3.5" /> Eskalasi Risk (&gt; Rp 5M)
                      </label>
                      <button onClick={() => handleApprove(selectedOrder.id)} className="px-3.5 py-2 rounded-xl bg-emerald-700 text-white font-semibold">
                        Setujui (FIFO)
                      </button>
                    </div>
                  )}
                </div>

                {/* FIFO Suggestions */}
                <div className="space-y-2">
                  <div className="font-bold text-slate-800">Rekomendasi Serial FIFO per Produk:</div>
                  {Object.entries(fifoItems).map(([lineId, items]) => (
                    <div key={lineId} className="p-3 rounded-xl bg-slate-50 border flex flex-wrap gap-1.5">
                      {items.length === 0 ? <span className="text-rose-600">Stok FIFO kosong</span> : items.map((it) => (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => setPickForm({ ...pickForm, itemId: it.id, expectedProductCode: it.productCode || 'A' })}
                          className="px-2 py-1 rounded bg-white border font-mono text-[11px] hover:border-emerald-600"
                        >
                          {it.id} ({it.drawer?.code})
                        </button>
                      ))}
                    </div>
                  ))}
                </div>

                {/* Picking & Security Bag */}
                {!isReadOnly && ['APPROVED_HO', 'PICKING'].includes(selectedOrder.status) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t">
                    <form onSubmit={handlePickScan} className="p-4 rounded-xl bg-slate-50 border space-y-2.5">
                      <div className="font-bold flex items-center gap-1.5"><PackageCheck className="w-4 h-4 text-emerald-700" /> Picking (1 Bag = 1 Produk)</div>
                      <input required placeholder="Serial Number" value={pickForm.itemId} onChange={(e) => setPickForm({ ...pickForm, itemId: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-lg border bg-white font-mono" />
                      <div className="grid grid-cols-2 gap-2">
                        <input required placeholder="No. Bag" value={pickForm.securityBagNo} onChange={(e) => setPickForm({ ...pickForm, securityBagNo: e.target.value })} className="px-3 py-2 rounded-lg border bg-white" />
                        <select value={pickForm.expectedProductCode} onChange={(e) => setPickForm({ ...pickForm, expectedProductCode: e.target.value })} className="px-3 py-2 rounded-lg border bg-white">
                          <option value="A">Produk A</option>
                          <option value="B">Produk B</option>
                          <option value="C">Produk C</option>
                        </select>
                      </div>
                      <button type="submit" className="w-full py-2 rounded-lg bg-emerald-700 text-white font-semibold">Scan & Masukkan Bag</button>
                    </form>

                    <form onSubmit={handleDispatch} className="p-4 rounded-xl bg-slate-50 border space-y-2.5">
                      <div className="font-bold flex items-center gap-1.5"><Truck className="w-4 h-4 text-indigo-700" /> Dispatch CIT (TRANSIT-10-20 • 6 Jam)</div>
                      <input required placeholder="Nomor Seal (SL-900101)" value={dispatchForm.sealNo} onChange={(e) => setDispatchForm({ ...dispatchForm, sealNo: e.target.value })} className="w-full px-3 py-2 rounded-lg border bg-white" />
                      <div className="grid grid-cols-2 gap-2">
                        <input placeholder="Petugas CIT" value={dispatchForm.kurirName} onChange={(e) => setDispatchForm({ ...dispatchForm, kurirName: e.target.value })} className="px-3 py-2 rounded-lg border bg-white" />
                        <input placeholder="No. Kendaraan" value={dispatchForm.vehicleNumber} onChange={(e) => setDispatchForm({ ...dispatchForm, vehicleNumber: e.target.value })} className="px-3 py-2 rounded-lg border bg-white" />
                      </div>
                      <button type="submit" className="w-full py-2 rounded-lg bg-indigo-600 text-white font-semibold">Serah Terima ke CIT</button>
                    </form>
                  </div>
                )}

                {selectedOrder.status === 'DISPATCHED' && (
                  <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Status: <b>IN-TRANSIT</b> ({selectedOrder.trackingNumber}) • {selectedOrder.hoNote}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs text-slate-400">
                Pilih order transfer Hub di sebelah kiri untuk memproses approval, picking FIFO, atau dispatch CIT.
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
