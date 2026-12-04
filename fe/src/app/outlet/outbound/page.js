'use client';

import React, { useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { PageHeader, GoldEntityBadge } from '@/components/ui';
import { UserPlus, ShoppingBag, RefreshCw, Undo2 } from 'lucide-react';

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

  const inputCls =
    'w-full h-11 sm:h-9 px-3 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]';

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <PageHeader
          title="Layanan Nasabah, Opening/EOD Display & Retur ke Vault"
          subtitle="WO-RCH (Buyback/Gadai/Titipan), WO-ISH (Penjualan/Tebus/Ambil), WO-INT Opening/EOD (20-H1x ↔ 20-D1x), & WO-RTV (Hanya COMPANY)."
          breadcrumbs={[{ label: 'Hub Operasional' }, { label: 'Layanan Nasabah & Outbound' }]}
        />

        <div className="bg-white border border-slate-200 rounded-lg p-1.5 flex flex-wrap gap-1.5">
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
                type="button"
                onClick={() => setTab(t.id)}
                className={`h-11 sm:h-9 px-3.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  tab === t.id
                    ? 'bg-[#006838] text-white'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        {tab === 'RCH' && (
          <form onSubmit={handleRchSubmit} className="bg-white p-5 rounded-lg border border-slate-200 max-w-2xl space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  WO-RCH: Penerimaan dari Nasabah
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Validasi konflik serial dan segregasi otomatis ke zona Staging, Gadai (20-G1x), atau Titipan (20-N1x).
                </p>
              </div>
              <GoldEntityBadge>Produk {rchForm.productCode}</GoldEntityBadge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Jenis Transaksi</label>
                <select
                  value={rchForm.transactionType}
                  onChange={(e) => setRchForm({ ...rchForm, transactionType: e.target.value })}
                  className={inputCls}
                >
                  <option value="BUYBACK">Buyback (→ Staging 20-S1x, Cek Konflik Serial)</option>
                  <option value="PAWN">Agunan Gadai (→ Zona 20-G1x)</option>
                  <option value="CUSTODY">Titipan Nasabah (→ Zona 20-N1x)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Produk Logam Mulia</label>
                <select
                  value={rchForm.productCode}
                  onChange={(e) => setRchForm({ ...rchForm, productCode: e.target.value })}
                  className={inputCls}
                >
                  <option value="A">Produk A</option>
                  <option value="B">Produk B</option>
                  <option value="C">Produk C</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Serial Number</label>
                <input
                  required
                  placeholder="PB050-25-0420"
                  value={rchForm.serialNumber}
                  onChange={(e) => setRchForm({ ...rchForm, serialNumber: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Kode SKU</label>
                <input
                  required
                  placeholder="PA-010G / PB-050G"
                  value={rchForm.skuCode}
                  onChange={(e) => setRchForm({ ...rchForm, skuCode: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">CIF Nasabah</label>
                <input
                  required
                  placeholder="0012345"
                  value={rchForm.cifNumber}
                  onChange={(e) => setRchForm({ ...rchForm, cifNumber: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">EPC Tag RFID (opsional)</label>
                <input
                  placeholder="E280..."
                  value={rchForm.epc}
                  onChange={(e) => setRchForm({ ...rchForm, epc: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              {rchForm.transactionType === 'PAWN' && (
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Nomor SBG</label>
                  <input
                    required
                    placeholder="20-2612-00088"
                    value={rchForm.sbgNumber}
                    onChange={(e) => setRchForm({ ...rchForm, sbgNumber: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              )}
              {rchForm.transactionType === 'CUSTODY' && (
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Nomor Akad Titipan</label>
                  <input
                    required
                    placeholder="TTP-20-2612-0015"
                    value={rchForm.custodyNumber}
                    onChange={(e) => setRchForm({ ...rchForm, custodyNumber: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              )}
              <label className="sm:col-span-2 flex items-center gap-2 font-semibold text-slate-800 py-1">
                <input
                  type="checkbox"
                  checked={rchForm.qcPassed}
                  onChange={(e) => setRchForm({ ...rchForm, qcPassed: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300"
                />
                Lolos Uji Penaksir (jika tidak dicentang, barang ditolak & langsung dikembalikan ke nasabah)
              </label>
            </div>
            {!isReadOnly && (
              <button
                type="submit"
                className="w-full h-11 sm:h-9 rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold"
              >
                Proses Penerimaan Nasabah (WO-RCH)
              </button>
            )}
          </form>
        )}

        {tab === 'ISH' && (
          <form onSubmit={handleIshSubmit} className="bg-white p-5 rounded-lg border border-slate-200 max-w-2xl space-y-4 text-xs">
            <div className="pb-2.5 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                WO-ISH: Penyerahan ke Nasabah
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Blokir otomatis penjualan untuk kepemilikan PAWN, CUSTODY, dan status QUARANTINE.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tipe Penyerahan</label>
                <select
                  value={ishForm.handoverType}
                  onChange={(e) => setIshForm({ ...ishForm, handoverType: e.target.value })}
                  className={inputCls}
                >
                  <option value="SALE">Penjualan (Hanya COMPANY & PASSED)</option>
                  <option value="PAWN_REDEMPTION">Tebus Gadai (Wajib SBG Lunas)</option>
                  <option value="CUSTODY_RELEASE">Ambil Titipan Nasabah</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Serial Number</label>
                <input
                  required
                  placeholder="Serial Number"
                  value={ishForm.itemId}
                  onChange={(e) => setIshForm({ ...ishForm, itemId: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nama Nasabah</label>
                <input
                  required
                  placeholder="Nama lengkap nasabah"
                  value={ishForm.customerName}
                  onChange={(e) => setIshForm({ ...ishForm, customerName: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">NIK Nasabah</label>
                <input
                  placeholder="NIK KTP"
                  value={ishForm.customerNik}
                  onChange={(e) => setIshForm({ ...ishForm, customerNik: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              {ishForm.handoverType === 'SALE' && (
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Harga Jual (Rp)</label>
                  <input
                    type="number"
                    placeholder="0"
                    value={ishForm.salePrice}
                    onChange={(e) => setIshForm({ ...ishForm, salePrice: e.target.value })}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
              )}
              {ishForm.handoverType === 'PAWN_REDEMPTION' && (
                <label className="sm:col-span-2 flex items-center gap-2 font-semibold text-[#006838] py-1">
                  <input
                    type="checkbox"
                    checked={ishForm.sbgPaid}
                    onChange={(e) => setIshForm({ ...ishForm, sbgPaid: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                  Status SBG Lunas di Sistem Gadai (OBH-002)
                </label>
              )}
            </div>
            {!isReadOnly && (
              <button
                type="submit"
                className="w-full h-11 sm:h-9 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold"
              >
                Konfirmasi Penyerahan (WO-ISH)
              </button>
            )}
          </form>
        )}

        {tab === 'INT_EOD' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
            <form onSubmit={handleIntSubmit} className="bg-white p-5 rounded-lg border border-slate-200 space-y-3.5">
              <div className="pb-2.5 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-900">
                  Opening / EOD Display (20-H1x ↔ 20-D1x via WO-INT)
                </h2>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Serial Number</label>
                <input
                  required
                  placeholder="Serial Number"
                  value={intForm.itemId}
                  onChange={(e) => setIntForm({ ...intForm, itemId: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Bin Tujuan</label>
                <input
                  required
                  placeholder="20-D1A-01-1-A1 / 20-H1A-01-1-A1"
                  value={intForm.destDrawerCode}
                  onChange={(e) => setIntForm({ ...intForm, destDrawerCode: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              {!isReadOnly && (
                <button
                  type="submit"
                  className="w-full h-11 sm:h-9 rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold"
                >
                  Pindahkan (WO-INT)
                </button>
              )}
            </form>

            <form onSubmit={handleEodReconcile} className="bg-white p-5 rounded-lg border border-slate-200 space-y-3.5">
              <div className="pb-2.5 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-900">
                  Rekonsiliasi Bulk Read RFID EOD (IMH-002 / IMH-003)
                </h2>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Daftar EPC Terbaca (pisahkan koma)</label>
                <textarea
                  rows={4}
                  placeholder="E280..., E280..."
                  value={eodEpcs}
                  onChange={(e) => setEodEpcs(e.target.value)}
                  className="w-full p-3 rounded-md border border-slate-200 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]"
                />
              </div>
              {!isReadOnly && (
                <button
                  type="submit"
                  className="w-full h-11 sm:h-9 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                >
                  Jalankan Rekonsiliasi EOD
                </button>
              )}
            </form>
          </div>
        )}

        {tab === 'RTV' && (
          <form onSubmit={handleRtvSubmit} className="bg-white p-5 rounded-lg border border-slate-200 max-w-2xl space-y-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">WO-RTV: Retur Hub ke Vault</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Khusus kepemilikan COMPANY. Tag RFID otomatis dilepas (RELEASED) saat retur dikirim.
                </p>
              </div>
              <GoldEntityBadge>Produk {rtvForm.productCode}</GoldEntityBadge>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Serial Number (pisahkan koma)</label>
              <input
                required
                placeholder="ANTAM-..., ..."
                value={rtvForm.itemIdsText}
                onChange={(e) => setRtvForm({ ...rtvForm, itemIdsText: e.target.value.toUpperCase() })}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Produk</label>
                <select
                  value={rtvForm.productCode}
                  onChange={(e) => setRtvForm({ ...rtvForm, productCode: e.target.value })}
                  className={inputCls}
                >
                  <option value="A">Produk A</option>
                  <option value="B">Produk B</option>
                  <option value="C">Produk C</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">No. Security Bag</label>
                <input
                  required
                  placeholder="SB-H01-2612-005"
                  value={rtvForm.securityBagNo}
                  onChange={(e) => setRtvForm({ ...rtvForm, securityBagNo: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">No. Seal</label>
                <input
                  required
                  placeholder="SL-H01-3301"
                  value={rtvForm.sealNo}
                  onChange={(e) => setRtvForm({ ...rtvForm, sealNo: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Alasan Retur</label>
              <input
                placeholder="Alasan retur ke Vault"
                value={rtvForm.reason}
                onChange={(e) => setRtvForm({ ...rtvForm, reason: e.target.value })}
                className={inputCls}
              />
            </div>
            {!isReadOnly && (
              <button
                type="submit"
                className="w-full h-11 sm:h-9 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold"
              >
                Kirim Retur ke Vault (TRANSIT-20-10)
              </button>
            )}
          </form>
        )}
      </div>
    </DashboardLayout>
  );
}
