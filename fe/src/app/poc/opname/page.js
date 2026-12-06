'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { ClipboardCheck } from 'lucide-react';

export default function PocOpnamePage() {
  const [cabinets, setCabinets] = useState([]);
  const [opnames, setOpnames] = useState([]);
  const [mode, setMode] = useState('VAULT_QR'); // VAULT_QR | HUB_RFID
  const [cabinetCode, setCabinetCode] = useState('LEMARI-01');
  const [scannedText, setScannedText] = useState('');

  const loadData = async () => {
    try {
      const [cRes, oRes] = await Promise.all([apiClient.get('/poc/cabinets'), apiClient.get('/poc/opname')]);
      setCabinets(cRes.data || []);
      setOpnames(oRes.data || []);
    } catch {
      showToast.error('Gagal memuat data Stock Opname');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAutoFillExpected = () => {
    const cab = cabinets.find((c) => c.code === cabinetCode);
    if (!cab) return;
    if (mode === 'VAULT_QR') {
      const codes = (cab.boxes || []).map((b) => b.seals?.[0]?.sealCode).filter(Boolean);
      setScannedText(codes.join('\n'));
    } else {
      const epcs = (cab.items || []).map((i) => i.rfidTag).filter(Boolean);
      setScannedText(epcs.join('\n'));
    }
  };

  const handleRunOpname = async (e) => {
    e.preventDefault();
    try {
      const scannedCodes = scannedText.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
      const res = await apiClient.post('/poc/opname', {
        cabinetQrOrCode: cabinetCode,
        mode,
        scannedCodes,
      });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menjalankan Stock Opname');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ClipboardCheck className="w-6 h-6 text-emerald-700" />
            UC-12: Stock Opname (QR Segel Box Vault &amp; Sweep RFID Hub)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Deteksi otomatis MATCH, MISSING, atau MISPLACED antara hasil scan fisik dan saldo sistem.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleRunOpname} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
            <div className="flex gap-2">
              <button type="button" onClick={() => setMode('VAULT_QR')} className={`flex-1 py-2 rounded-xl font-bold border ${mode === 'VAULT_QR' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-slate-700'}`}>
                Vault (Scan QR Segel Box)
              </button>
              <button type="button" onClick={() => setMode('HUB_RFID')} className={`flex-1 py-2 rounded-xl font-bold border ${mode === 'HUB_RFID' ? 'bg-indigo-700 text-white border-indigo-700' : 'bg-white text-slate-700'}`}>
                Hub (Sweep Bulk RFID)
              </button>
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">Pilih / Scan QR Lemari</label>
              <select value={cabinetCode} onChange={(e) => setCabinetCode(e.target.value)} className="w-full px-3 py-2 rounded-xl border font-mono">
                {cabinets.map((c) => (
                  <option key={c.id} value={c.code}>{c.code} ({c.location?.code})</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={handleAutoFillExpected} className="text-sky-700 font-semibold underline">
                Simulasi Scan Sesuai Isi Lemari Saat Ini
              </button>
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">
                {mode === 'VAULT_QR' ? 'Daftar QR Segel Box Terbaca' : 'Daftar RFID EPC Terbaca'}
              </label>
              <textarea rows={5} value={scannedText} onChange={(e) => setScannedText(e.target.value)} placeholder="1 kode per baris" className="w-full px-3 py-2 rounded-xl border font-mono" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-slate-900 text-white font-bold">
              Bandingkan &amp; Simpan Hasil Opname
            </button>
          </form>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Riwayat &amp; Hasil Stock Opname</h3>
            <div className="space-y-2.5 max-h-96 overflow-y-auto">
              {opnames.map((op) => (
                <div key={op.id} className="p-3.5 rounded-xl border space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold">{op.cabinetCode} ({op.mode})</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${op.status === 'MATCH' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                      {op.status}
                    </span>
                  </div>
                  <div className="text-slate-600">
                    Match: <b>{op.matchedCodes?.length || 0}</b> • Missing: <b className="text-rose-700">{op.missingCodes?.length || 0}</b> • Misplaced: <b className="text-amber-700">{op.misplacedCodes?.length || 0}</b>
                  </div>
                  {op.missingCodes?.length > 0 && <div className="font-mono text-[10px] text-rose-700">Missing: {op.missingCodes.join(', ')}</div>}
                  {op.misplacedCodes?.length > 0 && <div className="font-mono text-[10px] text-amber-700">Misplaced: {op.misplacedCodes.join(', ')}</div>}
                  <div className="text-[10px] text-slate-400 font-mono">Petugas: {op.scannedBy} • Scanner: {op.scannerId}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
