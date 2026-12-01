'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { ShoppingCart, Radio, CheckCircle2, Layers, Plus } from 'lucide-react';

export default function HubOrdersPage() {
  const { isReadOnly } = useAuth();
  const [tab, setTab] = useState('ORDERS'); // ORDERS | RECEIVE_RFID | QC_PUTAWAY
  const [orders, setOrders] = useState([]);
  const [newReq, setNewReq] = useState({ productCode: 'A', weightGrams: 10, qtyRequested: 30, notes: '' });

  const [rcvForm, setRcvForm] = useState({ orderId: '', sealNo: 'SL-900101', sealBroken: false, executor1Id: '', executor2Id: '' });
  const [rfidForm, setRfidForm] = useState({ orderId: '', itemId: '', epc: 'E28011606000020A1B000001' });
  const [qcForm, setQcForm] = useState({ itemId: '', actualWeight: '', actualPurity: '999.9' });
  const [putawayForm, setPutawayForm] = useState({ itemId: '', drawerCode: '20-H1A-01-1-A1', woNumber: '' });

  const loadOrders = async () => {
    try {
      const res = await apiClient.get('/outlet/orders');
      const list = res.data?.orders || [];
      setOrders(list);
      if (list.length > 0 && !rcvForm.orderId) {
        setRcvForm((p) => ({ ...p, orderId: list[0].id }));
        setRfidForm((p) => ({ ...p, orderId: list[0].id }));
      }
    } catch {
      setOrders([]);
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const handleCreateDraft = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/outlet/orders', {
        notes: newReq.notes,
        requestLines: [
          {
            productCode: newReq.productCode,
            weightGrams: Number(newReq.weightGrams),
            qtyRequested: Number(newReq.qtyRequested),
          },
        ],
      });
      showToast.success(res.message);
      loadOrders();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal membuat permintaan stok');
    }
  };

  const handleAction = async (id, action) => {
    try {
      const res = await apiClient.patch(`/outlet/orders/${id}/${action}`);
      showToast.success(res.message);
      loadOrders();
    } catch (err) {
      showToast.error(err.response?.data?.message || `Gagal ${action}`);
    }
  };

  const handleReceive = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.patch(`/outlet/orders/${rcvForm.orderId}/receive`, rcvForm);
      showToast.success(res.message);
      loadOrders();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menerima barang di Hub');
    }
  };

  const handlePairRfid = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post(`/outlet/orders/${rfidForm.orderId || 'PO'}/pair-item-rfid`, {
        itemId: rfidForm.itemId,
        epc: rfidForm.epc,
      });
      showToast.success(res.message);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal pairing RFID');
    }
  };

  const handleHubQc = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/outlet/orders/qc/inspect', {
        itemId: qcForm.itemId,
        actualWeight: parseFloat(qcForm.actualWeight),
        actualPurity: qcForm.actualPurity,
      });
      showToast.success(res.message);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal QC Hub');
    }
  };

  const handleHubPutaway = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/outlet/orders/put-away', putawayForm);
      showToast.success(res.message);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal putaway Hub');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ShoppingCart className="w-6 h-6 text-emerald-700" />
            Transfer dari Vault (WO-TRF), Pairing RFID & QC Hub (TVH / TQH)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Permintaan stok ke Vault → Receiving Hub (20-R1x) → Pairing RFID 1:1:1 (20-T1x) → QC Hub → Putaway Brankas (20-H1x)
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'ORDERS', label: '1. Permintaan WO-TRF ke Vault' },
            { id: 'RECEIVE_RFID', label: '2. Receiving (20-R1x) & Pairing RFID' },
            { id: 'QC_PUTAWAY', label: '3. QC Hub (20-T1x) & Putaway (20-H1x)' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${tab === t.id ? 'bg-emerald-700 text-white' : 'bg-white border border-slate-200'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'ORDERS' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {!isReadOnly && (
              <form onSubmit={handleCreateDraft} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
                <h2 className="text-sm font-bold flex items-center gap-1.5"><Plus className="w-4 h-4 text-emerald-700" /> Buat Permintaan Stok (1 WO = 1 Produk)</h2>
                <select value={newReq.productCode} onChange={(e) => setNewReq({ ...newReq, productCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                  <option value="A">Produk A</option>
                  <option value="B">Produk B</option>
                  <option value="C">Produk C</option>
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" value={newReq.weightGrams} onChange={(e) => setNewReq({ ...newReq, weightGrams: e.target.value })} placeholder="Gram" className="px-3 py-2 rounded-xl border" />
                  <input type="number" value={newReq.qtyRequested} onChange={(e) => setNewReq({ ...newReq, qtyRequested: e.target.value })} placeholder="Qty" className="px-3 py-2 rounded-xl border" />
                </div>
                <input placeholder="Catatan" value={newReq.notes} onChange={(e) => setNewReq({ ...newReq, notes: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
                <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-semibold">Buat Draft WO-TRF</button>
              </form>
            )}

            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">No. Order</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="px-4 py-3 font-mono font-bold">{o.id}</td>
                      <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{o.status}</span></td>
                      <td className="px-4 py-3 text-right space-x-2">
                        {!isReadOnly && o.status === 'DRAFT' && (
                          <button onClick={() => handleAction(o.id, 'submit-to-spv')} className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[11px] font-semibold">Ajukan ke Kepala Hub</button>
                        )}
                        {!isReadOnly && o.status === 'PENDING_OUTLET_SPV' && (
                          <button onClick={() => handleAction(o.id, 'approve-outlet')} className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold">Sahkan & Kirim ke Vault</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'RECEIVE_RFID' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <form onSubmit={handleReceive} className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3">
              <h2 className="text-sm font-bold">Receiving Hub (20-R1x) — Dual Control & Verifikasi Seal</h2>
              <input required placeholder="No. Order / WO-TRF" value={rcvForm.orderId} onChange={(e) => setRcvForm({ ...rcvForm, orderId: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono" />
              <input required placeholder="No. Seal (SL-900101)" value={rcvForm.sealNo} onChange={(e) => setRcvForm({ ...rcvForm, sealNo: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
              <div className="grid grid-cols-2 gap-2">
                <input placeholder="ID Pelaksana 1" value={rcvForm.executor1Id} onChange={(e) => setRcvForm({ ...rcvForm, executor1Id: e.target.value })} className="px-3 py-2 rounded-xl border" />
                <input placeholder="ID Pelaksana 2" value={rcvForm.executor2Id} onChange={(e) => setRcvForm({ ...rcvForm, executor2Id: e.target.value })} className="px-3 py-2 rounded-xl border" />
              </div>
              <label className="flex items-center gap-2 text-rose-700 font-semibold">
                <input type="checkbox" checked={rcvForm.sealBroken} onChange={(e) => setRcvForm({ ...rcvForm, sealBroken: e.target.checked })} />
                Laporkan Seal Rusak / Insiden (TVH-010)
              </label>
              {!isReadOnly && <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">Terima di 20-R1x</button>}
            </form>

            <form onSubmit={handlePairRfid} className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3">
              <h2 className="text-sm font-bold flex items-center gap-1.5"><Radio className="w-4 h-4 text-emerald-700" /> Pairing Tag RFID (1 Serial : 1 QR : 1 EPC)</h2>
              <input required placeholder="Serial Number" value={rfidForm.itemId} onChange={(e) => setRfidForm({ ...rfidForm, itemId: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-xl border font-mono" />
              <input required placeholder="EPC Tag RFID (dari RfidTagPool Hub)" value={rfidForm.epc} onChange={(e) => setRfidForm({ ...rfidForm, epc: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-xl border font-mono" />
              {!isReadOnly && <button type="submit" className="w-full py-2.5 rounded-xl bg-slate-900 text-white font-bold">Pair RFID & Pindah ke 20-T1x</button>}
            </form>
          </div>
        )}

        {tab === 'QC_PUTAWAY' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <form onSubmit={handleHubQc} className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3">
              <h2 className="text-sm font-bold flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-700" /> Quality Check Hub (20-T1x)</h2>
              <input required placeholder="Serial Number" value={qcForm.itemId} onChange={(e) => setQcForm({ ...qcForm, itemId: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-xl border font-mono" />
              <div className="grid grid-cols-2 gap-2">
                <input required type="number" step="0.001" placeholder="Berat Aktual (g)" value={qcForm.actualWeight} onChange={(e) => setQcForm({ ...qcForm, actualWeight: e.target.value })} className="px-3 py-2 rounded-xl border" />
                <input required placeholder="Kadar (999.9)" value={qcForm.actualPurity} onChange={(e) => setQcForm({ ...qcForm, actualPurity: e.target.value })} className="px-3 py-2 rounded-xl border" />
              </div>
              {!isReadOnly && <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">Submit QC Hub (PASSED → 20-S1x / DEFECT → 20-Q1x)</button>}
            </form>

            <form onSubmit={handleHubPutaway} className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3">
              <h2 className="text-sm font-bold flex items-center gap-1.5"><Layers className="w-4 h-4 text-indigo-700" /> Putaway Hub (20-S1x → Brankas 20-H1x)</h2>
              <input required placeholder="Serial Number" value={putawayForm.itemId} onChange={(e) => setPutawayForm({ ...putawayForm, itemId: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-xl border font-mono" />
              <input required placeholder="Bin Tujuan (20-H1A-01-1-A1)" value={putawayForm.drawerCode} onChange={(e) => setPutawayForm({ ...putawayForm, drawerCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono" />
              <input placeholder="No. WO-PTW (opsional)" value={putawayForm.woNumber} onChange={(e) => setPutawayForm({ ...putawayForm, woNumber: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono" />
              {!isReadOnly && <button type="submit" className="w-full py-2.5 rounded-xl bg-indigo-600 text-white font-bold">Simpan ke Brankas Hub</button>}
            </form>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
