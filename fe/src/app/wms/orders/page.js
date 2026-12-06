'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { NumericInput } from '@/components/ui';
import { ClipboardList, Plus, CheckCircle2, CreditCard, Printer, X } from 'lucide-react';

export default function WmsOrdersAndWoCenterPage() {
  const { user, isReadOnly } = useAuth();
  const [tab, setTab] = useState('WO_CENTER'); // PO_GLD | CUSTOMER | VAULT_SALES | WO_CENTER
  const [master, setMaster] = useState({ suppliers: [], customers: [], products: [], cabinets: [] });
  const [pos, setPos] = useState([]);
  const [custOrders, setCustOrders] = useState([]);
  const [sales, setSales] = useState([]);
  const [availStock, setAvailStock] = useState([]);
  const [wos, setWos] = useState([]);
  const [printWo, setPrintWo] = useState(null);

  const [poForm, setPoForm] = useState({ supplierId: '', brandCode: 'A', weightGrams: 500, qtyOrdered: 5, notes: '' });
  const [custForm, setCustForm] = useState({ orderType: 'DEPOSIT', customerId: '', whCode: '10', brandCode: 'A', weightGrams: 500, qty: 2 });
  const [saleForm, setSaleForm] = useState({ customerId: '', serialNumbers: [] });
  const [rootWoForm, setRootWoForm] = useState({ woType: 'WO_TOP', whCode: '10', ownershipType: 'COMPANY', brandCode: 'A', weightGrams: 500, qtyTarget: 5, notes: '' });

  const canApprove = !isReadOnly && ['ROLE_ADM', 'SUPER_ADMIN'].includes(user?.role);

  const loadAll = async () => {
    try {
      const [mRes, pRes, cRes, sRes, stRes, wRes] = await Promise.all([
        apiClient.get('/wms/master'),
        apiClient.get('/wms/procurement'),
        apiClient.get('/wms/customer-orders'),
        apiClient.get('/wms/vault-sales'),
        apiClient.get('/wms/vault-sales/available-stock'),
        apiClient.get('/wms/work-orders'),
      ]);
      const m = mRes.data || {};
      setMaster(m);
      setPos(pRes.data || []);
      setCustOrders(cRes.data || []);
      setSales(sRes.data || []);
      setAvailStock(stRes.data || []);
      setWos(wRes.data || []);
      if (m.suppliers?.[0] && !poForm.supplierId) setPoForm((p) => ({ ...p, supplierId: m.suppliers[0].id }));
      if (m.customers?.[0] && !custForm.customerId) {
        setCustForm((p) => ({ ...p, customerId: m.customers[0].id }));
        setSaleForm((p) => ({ ...p, customerId: m.customers[0].id }));
      }
    } catch {
      showToast.error('Gagal memuat data Order & WO Center');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCreatePo = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/wms/procurement', poForm);
      showToast.success(res.message);
      loadAll();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal buat PO');
    }
  };

  const handleApprovePo = async (id) => {
    try {
      const res = await apiClient.post(`/wms/procurement/${id}/approve`);
      showToast.success(res.message);
      loadAll();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal approve PO');
    }
  };

  const handleCreateCustOrder = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/wms/customer-orders', custForm);
      showToast.success(res.message);
      loadAll();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal buat Order Customer');
    }
  };

  const handleCreateSale = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/wms/vault-sales', saleForm);
      showToast.success(res.message);
      setSaleForm((p) => ({ ...p, serialNumbers: [] }));
      loadAll();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal buat SO-VLT');
    }
  };

  const handlePaySale = async (id) => {
    try {
      const res = await apiClient.post(`/wms/vault-sales/${id}/pay`);
      showToast.success(res.message);
      loadAll();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal konfirmasi bayar');
    }
  };

  const handleCreateRootWo = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/wms/work-orders', rootWoForm);
      showToast.success(res.message);
      loadAll();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal merilis Root WO');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <ClipboardList className="w-6 h-6 text-emerald-700" />
              Order Sumber &amp; Pusat Work Order (No WO, No Movement)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Pengadaan Produsen (PO-GLD), Simpan/Ambil Customer (DEP/WDR-CST), Penjualan Vault (SO-VLT), &amp; Rilis Root WO.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'WO_CENTER', label: 'Pusat Work Order (WO)' },
              { id: 'PO_GLD', label: 'Pengadaan (PO-GLD)' },
              { id: 'CUSTOMER', label: 'Customer (DEP / WDR)' },
              { id: 'VAULT_SALES', label: 'Beli Langsung (SO-VLT)' },
            ].map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${tab === t.id ? 'bg-emerald-700 text-white' : 'bg-white border text-slate-700'}`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {tab === 'WO_CENTER' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {!isReadOnly && (
              <form onSubmit={handleCreateRootWo} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5"><Plus className="w-4 h-4 text-emerald-700" /> Rilis Manual Root WO</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Jenis Work Order (WO)</label>
                  <select value={rootWoForm.woType} onChange={(e) => setRootWoForm({ ...rootWoForm, woType: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                    <option value="WO_TOP">WO-TOP (Top-Up Box Eksisting)</option>
                    <option value="WO_MOV">WO-MOV (Mutasi Antar-Lemari)</option>
                    <option value="WO_TRF">WO-TRF (Transfer Vault 10 → Hub 20)</option>
                    <option value="WO_OUT">WO-OUT (Outbound Hub 20)</option>
                    <option value="WO_OPN">WO-OPN (Stock Opname Lemari)</option>
                    <option value="WO_HLD">WO-HLD (Hold Cut-Off)</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Gudang (WH)</label>
                    <select value={rootWoForm.whCode} onChange={(e) => setRootWoForm({ ...rootWoForm, whCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                      <option value="10">WH 10 (Vault)</option>
                      <option value="20">WH 20 (Hub)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Kepemilikan Aset</label>
                    <select value={rootWoForm.ownershipType} onChange={(e) => setRootWoForm({ ...rootWoForm, ownershipType: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                      <option value="COMPANY">COMPANY</option>
                      <option value="CUSTOMER">CUSTOMER</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Merek Emas</label>
                    <select value={rootWoForm.brandCode} onChange={(e) => setRootWoForm({ ...rootWoForm, brandCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                      <option value="A">Merk A</option>
                      <option value="B">Merk B</option>
                      <option value="C">Merk C</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Denominasi (Gram)</label>
                    <NumericInput allowDecimal min={0} required value={rootWoForm.weightGrams} onValueChange={(val) => setRootWoForm({ ...rootWoForm, weightGrams: val })} placeholder="500" className="w-full px-3 py-2 rounded-xl border" />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Target Qty (Pcs)</label>
                    <NumericInput min={1} required value={rootWoForm.qtyTarget} onValueChange={(val) => setRootWoForm({ ...rootWoForm, qtyTarget: val })} placeholder="5" className="w-full px-3 py-2 rounded-xl border" />
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Catatan Perintah</label>
                  <input placeholder="Catatan perintah (opsional)" value={rootWoForm.notes} onChange={(e) => setRootWoForm({ ...rootWoForm, notes: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">Rilis Root WO (RELEASED)</button>
              </form>
            )}
            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">No. WO</th>
                    <th className="px-4 py-3">Tipe / Sumber</th>
                    <th className="px-4 py-3">WH / Kepemilikan</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Cetak</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {wos.map((w) => (
                    <tr key={w.id}>
                      <td className="px-4 py-3 font-mono font-bold text-emerald-700">{w.woNumber}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{w.woType}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{w.rootDocRef || '-'}</div>
                      </td>
                      <td className="px-4 py-3">WH {w.whCode} • {w.ownershipType}</td>
                      <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${w.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : w.status === 'RELEASED' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100'}`}>{w.status}</span></td>
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => setPrintWo(w)} className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1"><Printer className="w-3 h-3" /> QR WO</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'PO_GLD' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {!isReadOnly && (
              <form onSubmit={handleCreatePo} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                <h2 className="text-sm font-bold">Buat PO Pengadaan Emas (PO-GLD)</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Produsen / Supplier Emas</label>
                  <select value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                    {master.suppliers?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Merek</label>
                    <select value={poForm.brandCode} onChange={(e) => setPoForm({ ...poForm, brandCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                      <option value="A">Merk A</option>
                      <option value="B">Merk B</option>
                      <option value="C">Merk C</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Denom (Gram)</label>
                    <NumericInput allowDecimal min={0} required value={poForm.weightGrams} onValueChange={(val) => setPoForm({ ...poForm, weightGrams: val })} className="w-full px-3 py-2 rounded-xl border" />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Qty Order (Pcs)</label>
                    <NumericInput min={1} required value={poForm.qtyOrdered} onValueChange={(val) => setPoForm({ ...poForm, qtyOrdered: val })} className="w-full px-3 py-2 rounded-xl border" />
                  </div>
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">Ajukan PO-GLD</button>
              </form>
            )}
            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr><th className="px-4 py-3">No. PO</th><th className="px-4 py-3">Produsen</th><th className="px-4 py-3">Detail</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Aksi</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pos.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono font-bold">{p.docNumber}</td>
                      <td className="px-4 py-3">{p.supplier?.name}</td>
                      <td className="px-4 py-3">Merk {p.brandCode} {p.weightGrams}g ({p.qtyReceived}/{p.qtyOrdered})</td>
                      <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{p.status}</span></td>
                      <td className="px-4 py-3 text-right">
                        {canApprove && p.status === 'SUBMITTED' && (
                          <button onClick={() => handleApprovePo(p.id)} className="px-3 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Approve &amp; Rilis WO-RCV
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'CUSTOMER' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {!isReadOnly && (
              <form onSubmit={handleCreateCustOrder} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                <h2 className="text-sm font-bold">Order Simpan / Ambil Customer</h2>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Jenis Transaksi Customer</label>
                  <select value={custForm.orderType} onChange={(e) => setCustForm({ ...custForm, orderType: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-bold">
                    <option value="DEPOSIT">DEP-CST (Simpan / Titip Emas)</option>
                    <option value="WITHDRAWAL">WDR-CST (Ambil / Tarik Emas)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nama Customer / Nasabah</label>
                  <select value={custForm.customerId} onChange={(e) => setCustForm({ ...custForm, customerId: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                    {master.customers?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Gudang</label>
                    <select value={custForm.whCode} onChange={(e) => setCustForm({ ...custForm, whCode: e.target.value })} className="w-full px-2 py-2 rounded-xl border"><option value="10">WH 10</option><option value="20">WH 20</option></select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Merek</label>
                    <select value={custForm.brandCode} onChange={(e) => setCustForm({ ...custForm, brandCode: e.target.value })} className="w-full px-2 py-2 rounded-xl border"><option value="A">A</option><option value="B">B</option><option value="C">C</option></select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Gram</label>
                    <NumericInput allowDecimal min={0} required value={custForm.weightGrams} onValueChange={(val) => setCustForm({ ...custForm, weightGrams: val })} className="w-full px-2 py-2 rounded-xl border" />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Qty</label>
                    <NumericInput min={1} required value={custForm.qty} onValueChange={(val) => setCustForm({ ...custForm, qty: val })} className="w-full px-2 py-2 rounded-xl border" />
                  </div>
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-purple-700 text-white font-bold">Terbitkan Order &amp; Auto-Spawn WO</button>
              </form>
            )}
            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr><th className="px-4 py-3">No. Dokumen</th><th className="px-4 py-3">Customer</th><th className="px-4 py-3">Jenis</th><th className="px-4 py-3">Detail</th><th className="px-4 py-3">Status</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {custOrders.map((o) => (
                    <tr key={o.id}>
                      <td className="px-4 py-3 font-mono font-bold">{o.docNumber}</td>
                      <td className="px-4 py-3">{o.customer?.name}</td>
                      <td className="px-4 py-3">{o.orderType} (WH {o.whCode})</td>
                      <td className="px-4 py-3">Merk {o.brandCode} {o.weightGrams}g × {o.qty}</td>
                      <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">{o.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'VAULT_SALES' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {!isReadOnly && (
              <form onSubmit={handleCreateSale} className="bg-white p-5 rounded-2xl border space-y-3 text-xs">
                <h2 className="text-sm font-bold">Penjualan Langsung Vault (SO-VLT-10)</h2>
                <p className="text-[11px] text-emerald-700 font-semibold">Hanya menampilkan stok COMPANY di Vault 10 (CUSTOMER terblokir).</p>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Customer Pembeli</label>
                  <select value={saleForm.customerId} onChange={(e) => setSaleForm({ ...saleForm, customerId: e.target.value })} className="w-full px-3 py-2 rounded-xl border">
                    {master.customers?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Pilih Serial Number Stok COMPANY Tersedia</label>
                  <div className="max-h-44 overflow-y-auto border rounded-xl p-2 space-y-1 bg-slate-50">
                    {availStock.length === 0 ? <div className="text-slate-400 text-center py-4">Belum ada stok COMPANY IN_VAULT</div> : availStock.map((it) => (
                      <label key={it.id} className="flex items-center gap-2 p-1.5 rounded bg-white border font-mono text-[11px] cursor-pointer">
                        <input type="checkbox" checked={saleForm.serialNumbers.includes(it.id)} onChange={() => setSaleForm((p) => ({ ...p, serialNumbers: p.serialNumbers.includes(it.id) ? p.serialNumbers.filter((x) => x !== it.id) : [...p.serialNumbers, it.id] }))} />
                        <span>{it.id} (Merk {it.productCode} {it.weight}g • {it.box?.boxCode})</span>
                      </label>
                    ))}
                  </div>
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">Buat SO-VLT (Reserve Stok)</button>
              </form>
            )}
            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr><th className="px-4 py-3">No. SO</th><th className="px-4 py-3">Pembeli</th><th className="px-4 py-3">Serial Reserved</th><th className="px-4 py-3">Bayar</th><th className="px-4 py-3 text-right">Aksi</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sales.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-mono font-bold">{s.docNumber}</td>
                      <td className="px-4 py-3">{s.customer?.name}</td>
                      <td className="px-4 py-3 font-mono text-[11px]">{s.reservedSerials?.join(', ')}</td>
                      <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${s.paymentStatus === 'PAID' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{s.paymentStatus}</span></td>
                      <td className="px-4 py-3 text-right">
                        {!isReadOnly && s.paymentStatus === 'UNPAID' && (
                          <button onClick={() => handlePaySale(s.id)} className="px-3 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold inline-flex items-center gap-1">
                            <CreditCard className="w-3 h-3" /> Lunas (PAID) → Terbit WO-SLS
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {printWo && (
          <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 text-xs">
              <div className="flex justify-between items-center border-b pb-2">
                <span className="font-bold text-sm">Lembar Perintah Kerja (WMS-PGD v4.0)</span>
                <button onClick={() => setPrintWo(null)}><X className="w-4 h-4" /></button>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border space-y-1.5 font-mono">
                <div className="text-base font-bold text-emerald-700">{printWo.woNumber}</div>
                <div>Tipe: {printWo.woType} | WH: {printWo.whCode}</div>
                <div>Kepemilikan: {printWo.ownershipType} | Root: {printWo.rootDocRef || '-'}</div>
                <div>Target: Merk {printWo.brandCode || '-'} {printWo.weightGrams || '-'}g × {printWo.qtyTarget} pcs</div>
                <div>Status: {printWo.status}</div>
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={() => window.print()} className="px-4 py-2 rounded-xl bg-slate-900 text-white font-semibold">Cetak PDF</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
