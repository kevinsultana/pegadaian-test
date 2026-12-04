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
    cifNumber: '',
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
  const [intForm, setIntForm] = useState({ itemId: '', destDrawerCode: '', woNumber: '' });
  const [eodEpcs, setEodEpcs] = useState('');

  // WO-RTV (Retur Hub ke Vault)
  const [rtvForm, setRtvForm] = useState({
    itemIdsText: '',
    productCode: 'A',
    sealNo: '',
    securityBagNo: '',
    reason: '',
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
      showToast.error(err.response?.data?.message || 'Gagal memproses penerimaan nasabah');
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
      showToast.error(err.response?.data?.message || 'Gagal memproses penyerahan ke nasabah');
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
      showToast.error(err.response?.data?.message || 'Selisih EOD Display terdeteksi');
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
      showToast.error(err.response?.data?.message || 'Gagal memproses retur ke Vault');
    }
  };

  const inputCls =
    'w-full min-h-[40px] sm:min-h-[36px] px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]';

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <PageHeader
          title="Layanan Nasabah, Opening/EOD Display &amp; Retur Vault"
          subtitle="Pengelolaan transaksi buyback, gadai, titipan, penjualan ke nasabah, rekonsiliasi etalase harian, dan pengembalian stok ke Vault Pusat."
          breadcrumbs={[{ label: 'Hub Operasional' }, { label: 'Layanan Nasabah & Outbound' }]}
        />

        <div className="bg-white border border-[#e2e5e9] rounded-md p-1.5 flex flex-wrap gap-1.5">
          {[
            { id: 'RCH', label: 'Terima Nasabah (WO-RCH)', icon: UserPlus },
            { id: 'ISH', label: 'Serah Nasabah (WO-ISH)', icon: ShoppingBag },
            { id: 'INT_EOD', label: 'Opening & EOD Display (WO-INT)', icon: RefreshCw },
            { id: 'RTV', label: 'Retur ke Vault (WO-RTV)', icon: Undo2 },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`min-h-[40px] sm:min-h-[36px] px-3.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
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
          <form onSubmit={handleRchSubmit} className="bg-white p-5 rounded-md border border-[#e2e5e9] max-w-2xl space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Penerimaan dari Nasabah (WO-RCH)
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Pemeriksaan konflik serial dan pemisahan otomatis ke zona Staging, Gadai (20-G1x), atau Titipan (20-N1x).
                </p>
              </div>
              <GoldEntityBadge>Produk {rchForm.productCode}</GoldEntityBadge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="rch-tx-type" className="block font-semibold text-slate-700 mb-1">
                  Jenis Transaksi
                </label>
                <select
                  id="rch-tx-type"
                  value={rchForm.transactionType}
                  onChange={(e) => setRchForm({ ...rchForm, transactionType: e.target.value })}
                  className={inputCls}
                >
                  <option value="BUYBACK">Buyback (Staging 20-S1x, Cek Konflik Serial)</option>
                  <option value="PAWN">Agunan Gadai (Zona 20-G1x)</option>
                  <option value="CUSTODY">Titipan Nasabah (Zona 20-N1x)</option>
                </select>
              </div>
              <div>
                <label htmlFor="rch-product" className="block font-semibold text-slate-700 mb-1">
                  Produk Logam Mulia
                </label>
                <select
                  id="rch-product"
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
                <label htmlFor="rch-serial" className="block font-semibold text-slate-700 mb-1">
                  Serial Number
                </label>
                <input
                  id="rch-serial"
                  required
                  placeholder="Misal: PB050-25-0420"
                  value={rchForm.serialNumber}
                  onChange={(e) => setRchForm({ ...rchForm, serialNumber: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="rch-sku" className="block font-semibold text-slate-700 mb-1">
                  Kode SKU
                </label>
                <input
                  id="rch-sku"
                  required
                  placeholder="Misal: PA-010G / PB-050G"
                  value={rchForm.skuCode}
                  onChange={(e) => setRchForm({ ...rchForm, skuCode: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="rch-cif" className="block font-semibold text-slate-700 mb-1">
                  CIF Nasabah
                </label>
                <input
                  id="rch-cif"
                  required
                  placeholder="Nomor CIF Nasabah"
                  value={rchForm.cifNumber}
                  onChange={(e) => setRchForm({ ...rchForm, cifNumber: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="rch-epc" className="block font-semibold text-slate-700 mb-1">
                  EPC Tag RFID (opsional)
                </label>
                <input
                  id="rch-epc"
                  placeholder="Misal: E280..."
                  value={rchForm.epc}
                  onChange={(e) => setRchForm({ ...rchForm, epc: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              {rchForm.transactionType === 'PAWN' && (
                <div className="sm:col-span-2">
                  <label htmlFor="rch-sbg" className="block font-semibold text-slate-700 mb-1">
                    Nomor SBG
                  </label>
                  <input
                    id="rch-sbg"
                    required
                    placeholder="Misal: 20-2612-00088"
                    value={rchForm.sbgNumber}
                    onChange={(e) => setRchForm({ ...rchForm, sbgNumber: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              )}
              {rchForm.transactionType === 'CUSTODY' && (
                <div className="sm:col-span-2">
                  <label htmlFor="rch-custody" className="block font-semibold text-slate-700 mb-1">
                    Nomor Akad Titipan
                  </label>
                  <input
                    id="rch-custody"
                    required
                    placeholder="Misal: TTP-20-2612-0015"
                    value={rchForm.custodyNumber}
                    onChange={(e) => setRchForm({ ...rchForm, custodyNumber: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              )}
              <label htmlFor="rch-qc-passed" className="sm:col-span-2 flex items-center gap-2 font-semibold text-slate-800 py-1">
                <input
                  id="rch-qc-passed"
                  type="checkbox"
                  checked={rchForm.qcPassed}
                  onChange={(e) => setRchForm({ ...rchForm, qcPassed: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300"
                />
                Lolos Uji Penaksir (jika tidak dicentang, barang ditolak &amp; langsung dikembalikan ke nasabah)
              </label>
            </div>
            {!isReadOnly && (
              <button
                type="submit"
                className="w-full min-h-[40px] sm:min-h-[36px] rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold"
              >
                Proses Penerimaan Nasabah (WO-RCH)
              </button>
            )}
          </form>
        )}

        {tab === 'ISH' && (
          <form onSubmit={handleIshSubmit} className="bg-white p-5 rounded-md border border-[#e2e5e9] max-w-2xl space-y-4 text-xs">
            <div className="pb-2.5 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                Penyerahan ke Nasabah (WO-ISH)
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Blokir otomatis untuk transaksi penjualan pada barang kepemilikan Gadai, Titipan, dan Karantina.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ish-type" className="block font-semibold text-slate-700 mb-1">
                  Tipe Penyerahan
                </label>
                <select
                  id="ish-type"
                  value={ishForm.handoverType}
                  onChange={(e) => setIshForm({ ...ishForm, handoverType: e.target.value })}
                  className={inputCls}
                >
                  <option value="SALE">Penjualan (Khusus COMPANY &amp; Lolos QC)</option>
                  <option value="PAWN_REDEMPTION">Tebus Gadai (Wajib SBG Lunas)</option>
                  <option value="CUSTODY_RELEASE">Ambil Titipan Nasabah</option>
                </select>
              </div>
              <div>
                <label htmlFor="ish-serial" className="block font-semibold text-slate-700 mb-1">
                  Serial Number
                </label>
                <input
                  id="ish-serial"
                  required
                  placeholder="Serial Number"
                  value={ishForm.itemId}
                  onChange={(e) => setIshForm({ ...ishForm, itemId: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="ish-cust-name" className="block font-semibold text-slate-700 mb-1">
                  Nama Nasabah
                </label>
                <input
                  id="ish-cust-name"
                  required
                  placeholder="Nama lengkap nasabah"
                  value={ishForm.customerName}
                  onChange={(e) => setIshForm({ ...ishForm, customerName: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="ish-cust-nik" className="block font-semibold text-slate-700 mb-1">
                  NIK Nasabah
                </label>
                <input
                  id="ish-cust-nik"
                  placeholder="Nomor Induk Kependudukan"
                  value={ishForm.customerNik}
                  onChange={(e) => setIshForm({ ...ishForm, customerNik: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              {ishForm.handoverType === 'SALE' && (
                <div className="sm:col-span-2">
                  <label htmlFor="ish-sale-price" className="block font-semibold text-slate-700 mb-1">
                    Harga Jual (Rp)
                  </label>
                  <input
                    id="ish-sale-price"
                    type="number"
                    placeholder="0"
                    value={ishForm.salePrice}
                    onChange={(e) => setIshForm({ ...ishForm, salePrice: e.target.value })}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
              )}
              {ishForm.handoverType === 'PAWN_REDEMPTION' && (
                <label htmlFor="ish-sbg-paid" className="sm:col-span-2 flex items-center gap-2 font-semibold text-[#006838] py-1">
                  <input
                    id="ish-sbg-paid"
                    type="checkbox"
                    checked={ishForm.sbgPaid}
                    onChange={(e) => setIshForm({ ...ishForm, sbgPaid: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                  Status SBG Telah Lunas di Sistem Gadai
                </label>
              )}
            </div>
            {!isReadOnly && (
              <button
                type="submit"
                className="w-full min-h-[40px] sm:min-h-[36px] rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold"
              >
                Konfirmasi Penyerahan (WO-ISH)
              </button>
            )}
          </form>
        )}

        {tab === 'INT_EOD' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
            <form onSubmit={handleIntSubmit} className="bg-white p-5 rounded-md border border-[#e2e5e9] space-y-3.5">
              <div className="pb-2.5 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-900">
                  Opening &amp; Closing Display (Brankas 20-H1x &harr; Etalase 20-D1x)
                </h2>
              </div>
              <div>
                <label htmlFor="int-serial" className="block font-semibold text-slate-700 mb-1">
                  Serial Number
                </label>
                <input
                  id="int-serial"
                  required
                  placeholder="Serial Number"
                  value={intForm.itemId}
                  onChange={(e) => setIntForm({ ...intForm, itemId: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="int-drawer" className="block font-semibold text-slate-700 mb-1">
                  Bin Tujuan
                </label>
                <input
                  id="int-drawer"
                  required
                  placeholder="Misal: 20-D1A-01-1-A1 atau 20-H1A-01-1-A1"
                  value={intForm.destDrawerCode}
                  onChange={(e) => setIntForm({ ...intForm, destDrawerCode: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              {!isReadOnly && (
                <button
                  type="submit"
                  className="w-full min-h-[40px] sm:min-h-[36px] rounded-md bg-[#006838] hover:bg-[#00522c] text-white font-semibold"
                >
                  Pindahkan Unit (WO-INT)
                </button>
              )}
            </form>

            <form onSubmit={handleEodReconcile} className="bg-white p-5 rounded-md border border-[#e2e5e9] space-y-3.5">
              <div className="pb-2.5 border-b border-slate-100">
                <h2 className="text-sm font-semibold text-slate-900">
                  Rekonsiliasi Bulk Read RFID Akhir Hari (EOD)
                </h2>
              </div>
              <div>
                <label htmlFor="eod-epcs" className="block font-semibold text-slate-700 mb-1">
                  Daftar EPC Terbaca (pisahkan koma)
                </label>
                <textarea
                  id="eod-epcs"
                  rows={4}
                  placeholder="Masukkan daftar kode EPC terbaca..."
                  value={eodEpcs}
                  onChange={(e) => setEodEpcs(e.target.value)}
                  className="w-full p-3 rounded-md border border-slate-300 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]"
                />
              </div>
              {!isReadOnly && (
                <button
                  type="submit"
                  className="w-full min-h-[40px] sm:min-h-[36px] rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                >
                  Jalankan Rekonsiliasi EOD
                </button>
              )}
            </form>
          </div>
        )}

        {tab === 'RTV' && (
          <form onSubmit={handleRtvSubmit} className="bg-white p-5 rounded-md border border-[#e2e5e9] max-w-2xl space-y-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Retur Stok Hub ke Vault Pusat (WO-RTV)</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Khusus kepemilikan COMPANY. Tag RFID otomatis dilepas saat pengiriman retur dikonfirmasi.
                </p>
              </div>
              <GoldEntityBadge>Produk {rtvForm.productCode}</GoldEntityBadge>
            </div>
            <div>
              <label htmlFor="rtv-items" className="block font-semibold text-slate-700 mb-1">
                Serial Number (pisahkan koma)
              </label>
              <input
                id="rtv-items"
                required
                placeholder="Masukkan daftar serial yang dikembalikan..."
                value={rtvForm.itemIdsText}
                onChange={(e) => setRtvForm({ ...rtvForm, itemIdsText: e.target.value.toUpperCase() })}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="rtv-product" className="block font-semibold text-slate-700 mb-1">
                  Produk
                </label>
                <select
                  id="rtv-product"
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
                <label htmlFor="rtv-bag" className="block font-semibold text-slate-700 mb-1">
                  No. Security Bag
                </label>
                <input
                  id="rtv-bag"
                  required
                  placeholder="Nomor Security Bag"
                  value={rtvForm.securityBagNo}
                  onChange={(e) => setRtvForm({ ...rtvForm, securityBagNo: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="rtv-seal" className="block font-semibold text-slate-700 mb-1">
                  No. Seal
                </label>
                <input
                  id="rtv-seal"
                  required
                  placeholder="Nomor Seal"
                  value={rtvForm.sealNo}
                  onChange={(e) => setRtvForm({ ...rtvForm, sealNo: e.target.value.toUpperCase() })}
                  className={`${inputCls} font-mono`}
                />
              </div>
            </div>
            <div>
              <label htmlFor="rtv-reason" className="block font-semibold text-slate-700 mb-1">
                Alasan Retur
              </label>
              <input
                id="rtv-reason"
                placeholder="Misal: Kelebihan stok / barang buyback / barang defect"
                value={rtvForm.reason}
                onChange={(e) => setRtvForm({ ...rtvForm, reason: e.target.value })}
                className={inputCls}
              />
            </div>
            {!isReadOnly && (
              <button
                type="submit"
                className="w-full min-h-[40px] sm:min-h-[36px] rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold"
              >
                Kirim Retur ke Vault Pusat
              </button>
            )}
          </form>
        )}
      </div>
    </DashboardLayout>
  );
}
