'use client';

import React, { useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { ArrowLeftRight, UserPlus, ShoppingBag, RefreshCw, Undo2 } from 'lucide-react';

export default function HubOutboundAndCustomerPage() {
  const { isReadOnly } = useAuth();
  const [tab, setTab] = useState('RCH'); // RCH | ISH | INT_EOD | RTV

  // WO-RCH (Penerimaan dari Nasabah: Buyback / Gadai / Titipan)
  const [rchForm, setRchForm] = useState({
    transactionType: 'BUYBACK',
    serialNumber: '',
    productCode: 'A',
    skuCode: 'PA-010G',
    epc: '',
    actualWeight: '',
    actualPurity: '999.9',
    cifNumber: '0012345',
    sbgNumber: '',
    custodyNumber: '',
    qcPassed: true,
    rejectionReason: '',
  });

  // WO-ISH (Penyerahan ke Nasabah: Penjualan / Tebus Gadai / Ambil Titipan)
  const [ishForm, setIshForm] = useState({
    handoverType: 'SALE',
    itemId: '',
    customerName: '',
    customerNik: '',
    salePrice: '',
    sbgPaid: false,
    woNumber: '',
  });

  // WO-INT & EOD Display
  const [intForm, setIntForm] = useState({ itemId: '', destDrawerCode: '20-D1A-01-1-A1', woNumber: '' });
  const [eodEpcs, setEodEpcs] = useState('');

  // WO-RTV (Retur Hub ke Vault)
  const [rtvForm, setRtvForm] = useState({
    itemIdsText: '',
    productCode: 'A',
    sealNo: 'SL-H01-3301',
    securityBagNo: 'SB-H01-2612-005',
    reason: 'Stok berlebih / Buyback / Defect Hub',
  });

  const handleRchSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/outlet/outbound/customer-inbound', {
        ...rchForm,
        actualWeight: rchForm.actualWeight ? parseFloat(rchForm.actualWeight) : undefined,
      });
      showToast.success(res.message);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal memproses WO-RCH');
    }
  };

  const handleIshSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/outlet/outbound/customer-outbound', {
        ...ishForm,
        salePrice: ishForm.salePrice ? Number(ishForm.salePrice) : 0,
      });
      showToast.success(res.message);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal memproses WO-ISH');
    }
  };

  const handleIntSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/outlet/outbound/internal-mutation', intForm);
      showToast.success(res.message);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal mutasi internal Hub');
    }
  };

  const handleEodReconcile = async (e) => {
    e.preventDefault();
    try {
      const scannedEpcs = eodEpcs.split(',').map((s) => s.trim()).filter(Boolean);
      const res = await apiClient.post('/outlet/outbound/eod-reconcile', { scannedEpcs });
      showToast.success(res.message);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'EOD Variance terdeteksi');
    }
  };

  const handleRtvSubmit = async (e) => {
    e.preventDefault();
    try {
      const itemIds = rtvForm.itemIdsText.split(',').map((s) => s.trim()).filter(Boolean);
      const res = await apiClient.post('/outlet/outbound/return-to-vault', {
        itemIds,
        productCode: rtvForm.productCode,
        sealNo: rtvForm.sealNo,
        securityBagNo: rtvForm.securityBagNo,
        reason: rtvForm.reason,
      });
      showToast.success(res.message);
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal memproses WO-RTV');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ArrowLeftRight className="w-6 h-6 text-emerald-700" />
            Layanan Nasabah, Opening/EOD Display & Retur ke Vault (V2.1)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            WO-RCH (Buyback/Gadai/Titipan), WO-ISH (Penjualan/Tebus/Ambil), WO-INT Opening/EOD (20-H1x ↔ 20-D1x), & WO-RTV (Hanya COMPANY, lepas RFID)
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'RCH', label: 'WO-RCH: Terima Nasabah (CIH)', icon: UserPlus },
            { id: 'ISH', label: 'WO-ISH: Serah Nasabah (OBH)', icon: ShoppingBag },
            { id: 'INT_EOD', label: 'WO-INT: Opening & EOD Display (IMH)', icon: RefreshCw },
            { id: 'RTV', label: 'WO-RTV: Retur ke Vault (THV)', icon: Undo2 },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${tab === t.id ? 'bg-emerald-700 text-white' : 'bg-white border border-slate-200'}`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        {tab === 'RCH' && (
          <form onSubmit={handleRchSubmit} className="bg-white p-6 rounded-2xl border border-slate-200 max-w-2xl space-y-4 text-xs">
            <h2 className="text-sm font-bold">WO-RCH: Penerimaan dari Nasabah (Cek Konflik Serial & Segregasi Zona)</h2>
            <div className="grid grid-cols-2 gap-3">
              <select value={rchForm.transactionType} onChange={(e) => setRchForm({ ...rchForm, transactionType: e.target.value })} className="px-3 py-2 rounded-xl border">
                <option value="BUYBACK">Buyback (→ Staging 20-S1x, Cek Konflik Serial)</option>
                <option value="PAWN">Agunan Gadai (→ Zona 20-G1x)</option>
                <option value="CUSTODY">Titipan Nasabah (→ Zona 20-N1x)</option>
              </select>
              <select value={rchForm.productCode} onChange={(e) => setRchForm({ ...rchForm, productCode: e.target.value })} className="px-3 py-2 rounded-xl border">
                <option value="A">Produk A</option>
                <option value="B">Produk B</option>
                <option value="C">Produk C</option>
              </select>
              <input required placeholder="Serial Number (PB050-25-0420)" value={rchForm.serialNumber} onChange={(e) => setRchForm({ ...rchForm, serialNumber: e.target.value.toUpperCase() })} className="px-3 py-2 rounded-xl border font-mono" />
              <input required placeholder="Kode SKU (PA-010G / PB-050G)" value={rchForm.skuCode} onChange={(e) => setRchForm({ ...rchForm, skuCode: e.target.value.toUpperCase() })} className="px-3 py-2 rounded-xl border font-mono" />
              <input required placeholder="CIF Nasabah" value={rchForm.cifNumber} onChange={(e) => setRchForm({ ...rchForm, cifNumber: e.target.value })} className="px-3 py-2 rounded-xl border" />
              <input placeholder="EPC Tag RFID (opsional)" value={rchForm.epc} onChange={(e) => setRchForm({ ...rchForm, epc: e.target.value.toUpperCase() })} className="px-3 py-2 rounded-xl border font-mono" />
              {rchForm.transactionType === 'PAWN' && (
                <input required placeholder="Nomor SBG (20-2612-00088)" value={rchForm.sbgNumber} onChange={(e) => setRchForm({ ...rchForm, sbgNumber: e.target.value })} className="col-span-2 px-3 py-2 rounded-xl border font-mono" />
              )}
              {rchForm.transactionType === 'CUSTODY' && (
                <input required placeholder="Nomor Akad Titipan (TTP-20-2612-0015)" value={rchForm.custodyNumber} onChange={(e) => setRchForm({ ...rchForm, custodyNumber: e.target.value })} className="col-span-2 px-3 py-2 rounded-xl border font-mono" />
              )}
              <label className="col-span-2 flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={rchForm.qcPassed} onChange={(e) => setRchForm({ ...rchForm, qcPassed: e.target.checked })} />
                Lolos Uji Penaksir (Jika tidak dicentang, barang ditolak & langsung dikembalikan ke nasabah)
              </label>
            </div>
            {!isReadOnly && <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">Proses Penerimaan Nasabah (WO-RCH)</button>}
          </form>
        )}

        {tab === 'ISH' && (
          <form onSubmit={handleIshSubmit} className="bg-white p-6 rounded-2xl border border-slate-200 max-w-2xl space-y-4 text-xs">
            <h2 className="text-sm font-bold">WO-ISH: Penyerahan ke Nasabah (Blokir Penjualan PAWN / CUSTODY / QUARANTINE)</h2>
            <div className="grid grid-cols-2 gap-3">
              <select value={ishForm.handoverType} onChange={(e) => setIshForm({ ...ishForm, handoverType: e.target.value })} className="px-3 py-2 rounded-xl border">
                <option value="SALE">Penjualan (Hanya COMPANY & PASSED)</option>
                <option value="PAWN_REDEMPTION">Tebus Gadai (Wajib SBG Lunas)</option>
                <option value="CUSTODY_RELEASE">Ambil Titipan Nasabah</option>
              </select>
              <input required placeholder="Serial Number" value={ishForm.itemId} onChange={(e) => setIshForm({ ...ishForm, itemId: e.target.value.toUpperCase() })} className="px-3 py-2 rounded-xl border font-mono" />
              <input required placeholder="Nama Nasabah" value={ishForm.customerName} onChange={(e) => setIshForm({ ...ishForm, customerName: e.target.value })} className="px-3 py-2 rounded-xl border" />
              <input placeholder="NIK Nasabah" value={ishForm.customerNik} onChange={(e) => setIshForm({ ...ishForm, customerNik: e.target.value })} className="px-3 py-2 rounded-xl border" />
              {ishForm.handoverType === 'SALE' && (
                <input type="number" placeholder="Harga Jual (Rp)" value={ishForm.salePrice} onChange={(e) => setIshForm({ ...ishForm, salePrice: e.target.value })} className="col-span-2 px-3 py-2 rounded-xl border" />
              )}
              {ishForm.handoverType === 'PAWN_REDEMPTION' && (
                <label className="col-span-2 flex items-center gap-2 font-semibold text-emerald-800">
                  <input type="checkbox" checked={ishForm.sbgPaid} onChange={(e) => setIshForm({ ...ishForm, sbgPaid: e.target.checked })} />
                  Status SBG Lunas di Sistem Gadai (OBH-002)
                </label>
              )}
            </div>
            {!isReadOnly && <button type="submit" className="w-full py-2.5 rounded-xl bg-slate-900 text-white font-bold">Konfirmasi Penyerahan (WO-ISH)</button>}
          </form>
        )}

        {tab === 'INT_EOD' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <form onSubmit={handleIntSubmit} className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3">
              <h2 className="text-sm font-bold">Opening / EOD Display (20-H1x ↔ 20-D1x via WO-INT)</h2>
              <input required placeholder="Serial Number" value={intForm.itemId} onChange={(e) => setIntForm({ ...intForm, itemId: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-xl border font-mono" />
              <input required placeholder="Bin Tujuan (20-D1A-01-1-A1 / 20-H1A-01-1-A1)" value={intForm.destDrawerCode} onChange={(e) => setIntForm({ ...intForm, destDrawerCode: e.target.value })} className="w-full px-3 py-2 rounded-xl border font-mono" />
              {!isReadOnly && <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">Pindahkan (WO-INT)</button>}
            </form>

            <form onSubmit={handleEodReconcile} className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3">
              <h2 className="text-sm font-bold">Rekonsiliasi Bulk Read RFID EOD (IMH-002 / IMH-003)</h2>
              <textarea rows={3} placeholder="Daftar EPC terbaca (pisahkan koma)" value={eodEpcs} onChange={(e) => setEodEpcs(e.target.value)} className="w-full px-3 py-2 rounded-xl border font-mono" />
              {!isReadOnly && <button type="submit" className="w-full py-2.5 rounded-xl bg-indigo-600 text-white font-bold">Jalankan Rekonsiliasi EOD</button>}
            </form>
          </div>
        )}

        {tab === 'RTV' && (
          <form onSubmit={handleRtvSubmit} className="bg-white p-6 rounded-2xl border border-slate-200 max-w-2xl space-y-3 text-xs">
            <h2 className="text-sm font-bold">WO-RTV: Retur Hub ke Vault (Hanya COMPANY, Otomatis Lepas RFID → RELEASED)</h2>
            <input required placeholder="Serial Number (pisahkan koma)" value={rtvForm.itemIdsText} onChange={(e) => setRtvForm({ ...rtvForm, itemIdsText: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-xl border font-mono" />
            <div className="grid grid-cols-3 gap-2">
              <select value={rtvForm.productCode} onChange={(e) => setRtvForm({ ...rtvForm, productCode: e.target.value })} className="px-3 py-2 rounded-xl border">
                <option value="A">Produk A</option>
                <option value="B">Produk B</option>
                <option value="C">Produk C</option>
              </select>
              <input required placeholder="No. Bag" value={rtvForm.securityBagNo} onChange={(e) => setRtvForm({ ...rtvForm, securityBagNo: e.target.value })} className="px-3 py-2 rounded-xl border" />
              <input required placeholder="No. Seal" value={rtvForm.sealNo} onChange={(e) => setRtvForm({ ...rtvForm, sealNo: e.target.value })} className="px-3 py-2 rounded-xl border" />
            </div>
            <input placeholder="Alasan Retur" value={rtvForm.reason} onChange={(e) => setRtvForm({ ...rtvForm, reason: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
            {!isReadOnly && <button type="submit" className="w-full py-2.5 rounded-xl bg-rose-600 text-white font-bold">Kirim Retur ke Vault (TRANSIT-20-10)</button>}
          </form>
        )}
      </div>
    </DashboardLayout>
  );
}
