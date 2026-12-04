'use client';

import React, { useCallback, useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import {
  PageHeader,
  DataTable,
  StatusBadge,
  GoldEntityBadge,
  EmptyState,
} from '@/components/ui';
import { ShoppingCart, Radio, CheckCircle2, Layers, Plus, RefreshCw } from 'lucide-react';

export default function HubOrdersPage() {
  const { isReadOnly } = useAuth();
  const [tab, setTab] = useState('ORDERS'); // ORDERS | RECEIVE_RFID | QC_PUTAWAY
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [newReq, setNewReq] = useState({ productCode: 'A', weightGrams: 10, qtyRequested: 30, notes: '' });

  const [rcvForm, setRcvForm] = useState({
    orderId: '',
    sealNo: '',
    sealBroken: false,
    executor1Id: '',
    executor2Id: '',
  });
  const [rfidForm, setRfidForm] = useState({
    orderId: '',
    itemId: '',
    epc: '',
  });
  const [qcForm, setQcForm] = useState({ itemId: '', actualWeight: '', actualPurity: '999.9' });
  const [putawayForm, setPutawayForm] = useState({
    itemId: '',
    drawerCode: '',
    woNumber: '',
  });

  const reloadOrders = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const res = await apiClient.get('/outlet/orders');
      const list = res.data?.orders || [];
      setOrders(list);
      if (list.length > 0) {
        setRcvForm((p) => (p.orderId ? p : { ...p, orderId: list[0].id }));
        setRfidForm((p) => (p.orderId ? p : { ...p, orderId: list[0].id }));
      }
    } catch {
      setOrders([]);
    } finally {
      setLoadingOrders(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiClient
      .get('/outlet/orders')
      .then((res) => {
        if (!active) return;
        const list = res.data?.orders || [];
        setOrders(list);
        if (list.length > 0) {
          setRcvForm((p) => (p.orderId ? p : { ...p, orderId: list[0].id }));
          setRfidForm((p) => (p.orderId ? p : { ...p, orderId: list[0].id }));
        }
      })
      .catch(() => {
        if (active) setOrders([]);
      })
      .finally(() => {
        if (active) setLoadingOrders(false);
      });
    return () => {
      active = false;
    };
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
      reloadOrders();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal membuat permintaan stok');
    }
  };

  const handleAction = async (id, action) => {
    try {
      const res = await apiClient.patch(`/outlet/orders/${id}/${action}`);
      showToast.success(res.message);
      reloadOrders();
    } catch (err) {
      showToast.error(err.response?.data?.message || `Gagal ${action}`);
    }
  };

  const handleReceive = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.patch(`/outlet/orders/${rcvForm.orderId}/receive`, rcvForm);
      showToast.success(res.message);
      reloadOrders();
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

  const orderColumns = [
    {
      key: 'id',
      label: 'No. Order / WO-TRF',
      render: (o) => <span className="font-mono font-semibold text-slate-900">{o.id}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (o) => <StatusBadge status={o.status} />,
    },
    {
      key: 'actions',
      label: 'Aksi',
      align: 'right',
      render: (o) => (
        <div className="flex justify-end gap-2">
          {!isReadOnly && o.status === 'DRAFT' && (
            <button
              type="button"
              onClick={() => handleAction(o.id, 'submit-to-spv')}
              className="min-h-[36px] sm:min-h-[32px] px-3 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
            >
              Ajukan ke Kepala Hub
            </button>
          )}
          {!isReadOnly && o.status === 'PENDING_OUTLET_SPV' && (
            <button
              type="button"
              onClick={() => handleAction(o.id, 'approve-outlet')}
              className="min-h-[36px] sm:min-h-[32px] px-3 rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold"
            >
              Sahkan & Kirim ke Vault
            </button>
          )}
        </div>
      ),
    },
  ];

  const inputCls =
    'w-full min-h-[40px] sm:min-h-[36px] px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]';

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <PageHeader
          title="Transfer Vault, Pairing RFID &amp; QC Hub"
          subtitle="Pengelolaan permintaan stok ke Vault Pusat, penerimaan kiriman, pemasangan tag RFID, dan penyimpanan ke brankas Hub."
          breadcrumbs={[{ label: 'Hub Operasional' }, { label: 'Order Transfer & QC Hub' }]}
          actions={
            <button
              type="button"
              onClick={reloadOrders}
              className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-3.5 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingOrders ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>
          }
        />

        <div className="bg-white border border-[#e2e5e9] rounded-md p-1.5 flex flex-wrap gap-1.5">
          {[
            { id: 'ORDERS', label: '1. Permintaan WO-TRF ke Vault', icon: ShoppingCart },
            { id: 'RECEIVE_RFID', label: '2. Receiving (20-R1x) & Pairing RFID', icon: Radio },
            { id: 'QC_PUTAWAY', label: '3. QC Hub (20-T1x) & Putaway (20-H1x)', icon: CheckCircle2 },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`min-h-[40px] sm:min-h-[36px] px-3.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  active ? 'bg-[#006838] text-white' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {tab === 'ORDERS' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
            {!isReadOnly && (
              <form onSubmit={handleCreateDraft} className="bg-white p-5 rounded-md border border-[#e2e5e9] space-y-3.5 text-xs">
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                  <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-[#006838]" /> Buat Permintaan Stok
                  </h2>
                  <GoldEntityBadge>1 WO = 1 Produk</GoldEntityBadge>
                </div>

                <div>
                  <label htmlFor="hub-req-product" className="block font-semibold text-slate-700 mb-1">
                    Produk Logam Mulia
                  </label>
                  <select
                    id="hub-req-product"
                    value={newReq.productCode}
                    onChange={(e) => setNewReq({ ...newReq, productCode: e.target.value })}
                    className={inputCls}
                  >
                    <option value="A">Produk A</option>
                    <option value="B">Produk B</option>
                    <option value="C">Produk C</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="hub-req-weight" className="block font-semibold text-slate-700 mb-1">
                      Gramasi (g)
                    </label>
                    <input
                      id="hub-req-weight"
                      type="number"
                      min={1}
                      value={newReq.weightGrams}
                      onChange={(e) => setNewReq({ ...newReq, weightGrams: e.target.value })}
                      placeholder="10"
                      className={`${inputCls} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label htmlFor="hub-req-qty" className="block font-semibold text-slate-700 mb-1">
                      Qty Unit
                    </label>
                    <input
                      id="hub-req-qty"
                      type="number"
                      min={1}
                      value={newReq.qtyRequested}
                      onChange={(e) => setNewReq({ ...newReq, qtyRequested: e.target.value })}
                      placeholder="30"
                      className={`${inputCls} font-mono tabular-nums`}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="hub-req-notes" className="block font-semibold text-slate-700 mb-1">
                    Catatan
                  </label>
                  <input
                    id="hub-req-notes"
                    placeholder="Kebutuhan stok harian / display"
                    value={newReq.notes}
                    onChange={(e) => setNewReq({ ...newReq, notes: e.target.value })}
                    className={inputCls}
                  />
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[40px] sm:min-h-[36px] rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold transition-colors"
                >
                  Buat Draft WO-TRF
                </button>
              </form>
            )}

            <div className={isReadOnly ? 'lg:col-span-3' : 'lg:col-span-2'}>
              <DataTable
                columns={orderColumns}
                rows={orders}
                rowKey="id"
                loading={loadingOrders}
                emptyState={
                  <EmptyState
                    icon={ShoppingCart}
                    title="Belum ada order WO-TRF"
                    description="Buat permintaan stok draft ke Vault Pusat melalui formulir di samping."
                  />
                }
              />
            </div>
          </div>
        )}

        {tab === 'RECEIVE_RFID' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
            <form onSubmit={handleReceive} className="bg-white p-5 rounded-md border border-[#e2e5e9] space-y-3.5">
              <div className="pb-2.5 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-900">
                  Receiving Hub (20-R1x) &mdash; Verifikasi Seal &amp; Dual Control
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Verifikasi integritas seal security bag sebelum membuka isi pengiriman Vault.
                </p>
              </div>
              <div>
                <label htmlFor="hub-rcv-order" className="block font-semibold text-slate-700 mb-1">
                  No. Order / WO-TRF
                </label>
                <input
                  id="hub-rcv-order"
                  required
                  placeholder="Pilih atau masukkan No. Order"
                  value={rcvForm.orderId}
                  onChange={(e) => setRcvForm({ ...rcvForm, orderId: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="hub-rcv-seal" className="block font-semibold text-slate-700 mb-1">
                  Nomor Seal Security Bag
                </label>
                <input
                  id="hub-rcv-seal"
                  required
                  placeholder="Misal: SL-900101"
                  value={rcvForm.sealNo}
                  onChange={(e) => setRcvForm({ ...rcvForm, sealNo: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="hub-rcv-exec1" className="block font-semibold text-slate-700 mb-1">
                    ID Petugas Penerima 1
                  </label>
                  <input
                    id="hub-rcv-exec1"
                    placeholder="Kode / ID Petugas 1"
                    value={rcvForm.executor1Id}
                    onChange={(e) => setRcvForm({ ...rcvForm, executor1Id: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="hub-rcv-exec2" className="block font-semibold text-slate-700 mb-1">
                    ID Petugas Penerima 2
                  </label>
                  <input
                    id="hub-rcv-exec2"
                    placeholder="Kode / ID Petugas 2"
                    value={rcvForm.executor2Id}
                    onChange={(e) => setRcvForm({ ...rcvForm, executor2Id: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
              <label htmlFor="hub-rcv-broken" className="flex items-center gap-2 text-rose-700 font-semibold py-1">
                <input
                  id="hub-rcv-broken"
                  type="checkbox"
                  checked={rcvForm.sealBroken}
                  onChange={(e) => setRcvForm({ ...rcvForm, sealBroken: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300"
                />
                Laporkan Seal Rusak / Indikasi Insiden Transit
              </label>
              {!isReadOnly && (
                <button
                  type="submit"
                  className="w-full min-h-[40px] sm:min-h-[36px] rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold"
                >
                  Konfirmasi Terima di 20-R1x
                </button>
              )}
            </form>

            <form onSubmit={handlePairRfid} className="bg-white p-5 rounded-md border border-[#e2e5e9] space-y-3.5">
              <div className="pb-2.5 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <Radio className="w-4 h-4 text-[#006838]" /> Pairing Tag RFID (1 Serial : 1 QR : 1 EPC)
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Hubungkan serial emas fisik dengan tag EPC dari pool Hub sebelum dipindahkan ke 20-T1x.
                </p>
              </div>
              <div>
                <label htmlFor="hub-pair-serial" className="block font-semibold text-slate-700 mb-1">
                  Serial Number
                </label>
                <input
                  id="hub-pair-serial"
                  required
                  placeholder="Scan atau masukkan Serial Number"
                  value={rfidForm.itemId}
                  onChange={(e) => setRfidForm({ ...rfidForm, itemId: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="hub-pair-epc" className="block font-semibold text-slate-700 mb-1">
                  EPC Tag RFID (Pool Hub)
                </label>
                <input
                  id="hub-pair-epc"
                  required
                  placeholder="Misal: E28011606000020A1B000001"
                  value={rfidForm.epc}
                  onChange={(e) => setRfidForm({ ...rfidForm, epc: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              {!isReadOnly && (
                <button
                  type="submit"
                  className="w-full min-h-[40px] sm:min-h-[36px] rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                >
                  Pair RFID &amp; Pindah ke 20-T1x
                </button>
              )}
            </form>
          </div>
        )}

        {tab === 'QC_PUTAWAY' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
            <form onSubmit={handleHubQc} className="bg-white p-5 rounded-md border border-[#e2e5e9] space-y-3.5">
              <div className="pb-2.5 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#006838]" /> Quality Check Hub (20-T1x)
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Lolos QC diteruskan ke Staging 20-S1x; item cacat dipindahkan ke Karantina 20-Q1x.
                </p>
              </div>
              <div>
                <label htmlFor="hub-qc-serial" className="block font-semibold text-slate-700 mb-1">
                  Serial Number
                </label>
                <input
                  id="hub-qc-serial"
                  required
                  placeholder="Serial Number"
                  value={qcForm.itemId}
                  onChange={(e) => setQcForm({ ...qcForm, itemId: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="hub-qc-weight" className="block font-semibold text-slate-700 mb-1">
                    Berat Aktual (g)
                  </label>
                  <input
                    id="hub-qc-weight"
                    required
                    type="number"
                    step="0.001"
                    placeholder="0.000"
                    value={qcForm.actualWeight}
                    onChange={(e) => setQcForm({ ...qcForm, actualWeight: e.target.value })}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label htmlFor="hub-qc-purity" className="block font-semibold text-slate-700 mb-1">
                    Kadar (‰)
                  </label>
                  <input
                    id="hub-qc-purity"
                    required
                    placeholder="999.9"
                    value={qcForm.actualPurity}
                    onChange={(e) => setQcForm({ ...qcForm, actualPurity: e.target.value })}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
              </div>
              {!isReadOnly && (
                <button
                  type="submit"
                  className="w-full min-h-[40px] sm:min-h-[36px] rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold"
                >
                  Simpan Hasil Quality Check Hub
                </button>
              )}
            </form>

            <form onSubmit={handleHubPutaway} className="bg-white p-5 rounded-md border border-[#e2e5e9] space-y-3.5">
              <div className="pb-2.5 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-[#006838]" /> Putaway Hub (20-S1x ke Brankas 20-H1x)
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Tempatkan item lolos QC ke bin brankas Hub sesuai produk dan kepemilikan zona.
                </p>
              </div>
              <div>
                <label htmlFor="hub-ptw-serial" className="block font-semibold text-slate-700 mb-1">
                  Serial Number
                </label>
                <input
                  id="hub-ptw-serial"
                  required
                  placeholder="Serial Number"
                  value={putawayForm.itemId}
                  onChange={(e) => setPutawayForm({ ...putawayForm, itemId: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="hub-ptw-drawer" className="block font-semibold text-slate-700 mb-1">
                  Bin Tujuan
                </label>
                <input
                  id="hub-ptw-drawer"
                  required
                  placeholder="Misal: 20-H1A-01-1-A1"
                  value={putawayForm.drawerCode}
                  onChange={(e) => setPutawayForm({ ...putawayForm, drawerCode: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="hub-ptw-wo" className="block font-semibold text-slate-700 mb-1">
                  No. WO-PTW (opsional)
                </label>
                <input
                  id="hub-ptw-wo"
                  placeholder="Nomor Work Order Putaway"
                  value={putawayForm.woNumber}
                  onChange={(e) => setPutawayForm({ ...putawayForm, woNumber: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              {!isReadOnly && (
                <button
                  type="submit"
                  className="w-full min-h-[40px] sm:min-h-[36px] rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                >
                  Simpan ke Brankas Hub
                </button>
              )}
            </form>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
