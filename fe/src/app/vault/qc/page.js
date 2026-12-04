'use client';

import React, { useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { PageHeader, GoldEntityBadge, StatusBadge } from '@/components/ui';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { QrCode, Scale, CheckCircle2, AlertOctagon } from 'lucide-react';

export default function VaultTaggingQcPage() {
  const [itemId, setItemId] = useState('');
  const [actualWeight, setActualWeight] = useState('');
  const [actualPurity, setActualPurity] = useState('999.9');
  const [qrResult, setQrResult] = useState(null);
  const [qcResult, setQcResult] = useState(null);
  const [submittingTag, setSubmittingTag] = useState(false);
  const [submittingQc, setSubmittingQc] = useState(false);

  const handleTagQr = async (e) => {
    e.preventDefault();
    setSubmittingTag(true);
    try {
      const res = await apiClient.post('/ho/inbound/qc/tag', { itemId });
      setQrResult(res.data);
      showToast.success(res.message || 'QR Code berhasil diregistrasi');
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal registrasi QR Code');
    } finally {
      setSubmittingTag(false);
    }
  };

  const handleInspectQc = async (e) => {
    e.preventDefault();
    setSubmittingQc(true);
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
    } finally {
      setSubmittingQc(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <PageHeader
          title="Tagging QR &amp; Quality Control Vault"
          subtitle="Registrasi label QR dan pengujian berat serta kadar XRF untuk penentuan status Staging atau Quarantine."
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Tahap 2A: Tagging QR */}
          <form
            onSubmit={handleTagQr}
            className="bg-white p-5 rounded-md border border-[#e2e5e9] space-y-4"
          >
            <div className="pb-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <QrCode className="w-4 h-4 text-[#006838]" />
                <span>Tahap 2A: Cetak &amp; Registrasi Label QR</span>
              </h2>
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">
                1 Serial : 1 QR
              </span>
            </div>

            <div className="text-xs">
              <label htmlFor="qc-tag-serial" className="block font-medium text-slate-700 mb-1">
                Serial Number Keping Emas
              </label>
              <input
                id="qc-tag-serial"
                name="itemId"
                required
                placeholder="Misal: PA100-26-0001"
                value={itemId}
                onChange={(e) => setItemId(e.target.value.toUpperCase())}
                className="w-full min-h-[40px] sm:min-h-[36px] px-3 rounded-md border border-slate-300 font-mono text-slate-900 focus:outline-none focus:border-[#006838] focus:ring-2 focus:ring-[#006838]/15"
              />
            </div>

            <button
              type="submit"
              disabled={submittingTag}
              className="w-full min-h-[40px] sm:min-h-[36px] rounded-md bg-[#006838] hover:bg-[#00522c] text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {submittingTag ? 'Memproses...' : 'Generate & Registrasi QR Code'}
            </button>

            {qrResult && (
              <div className="p-3.5 rounded-md bg-[#edf7f1] border border-[#b8dfc8] flex items-center gap-4">
                {qrResult.qrDataUrl && (
                  <img
                    src={qrResult.qrDataUrl}
                    alt="QR Label"
                    className="w-20 h-20 rounded border border-slate-200 bg-white shrink-0"
                  />
                )}
                <div className="text-xs space-y-1 min-w-0">
                  <div className="font-mono font-semibold text-slate-900">{qrResult.item?.id}</div>
                  <div className="text-[#006838] font-mono text-[11px] truncate">
                    Hash: {qrResult.item?.qrHash}
                  </div>
                  <div>
                    <StatusBadge status={qrResult.item?.currentStatus} />
                  </div>
                </div>
              </div>
            )}
          </form>

          {/* Tahap 2B: Quality Check */}
          <form
            onSubmit={handleInspectQc}
            className="bg-white p-5 rounded-md border border-[#e2e5e9] space-y-4"
          >
            <div className="pb-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Scale className="w-4 h-4 text-[#9a6b16]" />
                <span>Tahap 2B: Timbang &amp; Uji Kadar XRF</span>
              </h2>
              <GoldEntityBadge>Min. Kadar 999.9</GoldEntityBadge>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label htmlFor="qc-inspect-serial" className="block font-medium text-slate-700 mb-1">
                  Serial Number
                </label>
                <input
                  id="qc-inspect-serial"
                  name="inspectItemId"
                  required
                  placeholder="Misal: PA100-26-0001"
                  value={itemId}
                  onChange={(e) => setItemId(e.target.value.toUpperCase())}
                  className="w-full min-h-[40px] sm:min-h-[36px] px-3 rounded-md border border-slate-300 font-mono text-slate-900 focus:outline-none focus:border-[#006838] focus:ring-2 focus:ring-[#006838]/15"
                />
              </div>
              <div>
                <label htmlFor="qc-actual-weight" className="block font-medium text-slate-700 mb-1">
                  Berat Aktual (gram)
                </label>
                <input
                  id="qc-actual-weight"
                  name="actualWeight"
                  required
                  type="number"
                  step="0.001"
                  placeholder="0.000"
                  value={actualWeight}
                  onChange={(e) => setActualWeight(e.target.value)}
                  className="w-full min-h-[40px] sm:min-h-[36px] px-3 rounded-md border border-slate-300 tabular-nums focus:outline-none focus:border-[#006838]"
                />
              </div>
              <div>
                <label htmlFor="qc-actual-purity" className="block font-medium text-slate-700 mb-1">
                  Kadar Karat
                </label>
                <input
                  id="qc-actual-purity"
                  name="actualPurity"
                  required
                  value={actualPurity}
                  onChange={(e) => setActualPurity(e.target.value)}
                  className="w-full min-h-[40px] sm:min-h-[36px] px-3 rounded-md border border-slate-300 tabular-nums focus:outline-none focus:border-[#006838]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submittingQc}
              className="w-full min-h-[40px] sm:min-h-[36px] rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {submittingQc ? 'Memproses...' : 'Submit Hasil Quality Check'}
            </button>

            {qcResult && (
              <div
                className={`p-3.5 rounded-md border flex items-start gap-2.5 text-xs ${
                  qcResult.qcResult === 'PASSED'
                    ? 'bg-[#edf7f1] border-[#b8dfc8] text-[#00522c]'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {qcResult.qcResult === 'PASSED' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertOctagon className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div className="tabular-nums space-y-0.5">
                  <div className="font-semibold">Hasil QC: {qcResult.qcResult}</div>
                  <div>
                    Selisih Berat: {qcResult.weightDiff} g (Toleransi: ±{qcResult.tolerance} g)
                  </div>
                  <div className="font-mono">Lokasi Tujuan: {qcResult.targetLocation || '-'}</div>
                </div>
              </div>
            )}
          </form>
        </div>
      </div>
    </DashboardLayout>
  );
}
