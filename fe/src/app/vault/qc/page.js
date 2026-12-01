'use client';

import React, { useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { ScanLine, QrCode, Scale, CheckCircle2, AlertOctagon } from 'lucide-react';

export default function VaultTaggingQcPage() {
  const [itemId, setItemId] = useState('');
  const [actualWeight, setActualWeight] = useState('');
  const [actualPurity, setActualPurity] = useState('999.9');
  const [qrResult, setQrResult] = useState(null);
  const [qcResult, setQcResult] = useState(null);

  const handleTagQr = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/ho/inbound/qc/tag', { itemId });
      setQrResult(res.data);
      showToast.success(res.message || 'QR Code berhasil diregistrasi');
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal registrasi QR Code');
    }
  };

  const handleInspectQc = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/ho/inbound/qc/inspect', {
        itemId,
        actualWeight: parseFloat(actualWeight),
        actualPurity,
      });
      setQcResult(res.data);
      showToast.success(res.message || 'Inspeksi QC selesai');
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal memproses QC');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ScanLine className="w-6 h-6 text-emerald-700" />
            Tagging QR & Quality Control Vault (10-T1x)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Urutan wajib: Receiving (10-R1x) → Tagging QR (10-T1x) → Timbang & Uji Kadar → Staging (10-S1x) atau Quarantine (10-Q1x)
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Tahap 2A: Tagging QR */}
          <form onSubmit={handleTagQr} className="bg-white p-6 rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <QrCode className="w-4 h-4 text-emerald-700" />
              Tahap 2A: Cetak & Registrasi Label QR (1 Serial : 1 QR)
            </h2>
            <div className="text-xs">
              <label className="block font-medium text-slate-600 mb-1">Serial Number Keping Emas</label>
              <input
                required
                placeholder="Contoh: PA100-26-0001"
                value={itemId}
                onChange={(e) => setItemId(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
              />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold">
              Generate & Registrasi QR Code
            </button>

            {qrResult && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-4">
                {qrResult.qrDataUrl && <img src={qrResult.qrDataUrl} alt="QR Label" className="w-20 h-20 rounded-lg border bg-white" />}
                <div className="text-xs space-y-1">
                  <div className="font-bold text-emerald-900">{qrResult.item?.id}</div>
                  <div className="text-emerald-700 font-mono">Hash: {qrResult.item?.qrHash}</div>
                  <div className="text-slate-600">Status: {qrResult.item?.currentStatus}</div>
                </div>
              </div>
            )}
          </form>

          {/* Tahap 2B: Quality Check */}
          <form onSubmit={handleInspectQc} className="bg-white p-6 rounded-2xl border border-slate-200 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Scale className="w-4 h-4 text-emerald-700" />
              Tahap 2B: Timbang & Uji Kadar XRF
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block font-medium text-slate-600 mb-1">Serial Number</label>
                <input
                  required
                  placeholder="PA100-26-0001"
                  value={itemId}
                  onChange={(e) => setItemId(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Berat Aktual (gram)</label>
                <input
                  required
                  type="number"
                  step="0.001"
                  placeholder="100.004"
                  value={actualWeight}
                  onChange={(e) => setActualWeight(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Kadar Karat (min 999.9)</label>
                <input
                  required
                  value={actualPurity}
                  onChange={(e) => setActualPurity(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold">
              Submit Hasil Quality Check
            </button>

            {qcResult && (
              <div className={`p-4 rounded-xl border flex items-start gap-3 text-xs ${qcResult.qcResult === 'PASSED' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
                {qcResult.qcResult === 'PASSED' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <AlertOctagon className="w-5 h-5 shrink-0" />}
                <div>
                  <div className="font-bold">Hasil QC: {qcResult.qcResult}</div>
                  <div>Selisih Berat: {qcResult.weightDiff} g (Toleransi: ±{qcResult.tolerance} g)</div>
                  <div>Lokasi Tujuan: {qcResult.targetLocation || '-'}</div>
                </div>
              </div>
            )}
          </form>
        </div>
      </div>
    </DashboardLayout>
  );
}
