'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { AppSelect } from '@/components/ui';
import WoDetailPanel from '@/components/wo/WoDetailPanel';
import { ClipboardCheck, CheckCircle2, Loader2 } from 'lucide-react';

export default function WmsOpnamePage() {
  const { user } = useAuth();
  const [wos, setWos] = useState([]);
  const [cabinets, setCabinets] = useState([]);
  const [opnames, setOpnames] = useState([]);
  const [woNumber, setWoNumber] = useState('');
  const [mode, setMode] = useState('VAULT_QR');
  const [cabinetCode, setCabinetCode] = useState('10V3A01');
  const [scannedText, setScannedText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [approvingId, setApprovingId] = useState(null);

  const canApprove = ['ROLE_ADM', 'SUPER_ADMIN'].includes(user?.role);

  const loadData = async () => {
    try {
      const [wRes, mRes, oRes] = await Promise.all([
        apiClient.get('/wms/work-orders?status=RELEASED&woType=WO_OPN'),
        apiClient.get('/wms/master'),
        apiClient.get('/wms/opname'),
      ]);
      const list = wRes.data || [];
      setWos(list);
      setCabinets(mRes.data?.cabinets || []);
      setOpnames(oRes.data || []);
      if (list[0]) setWoNumber(list[0].woNumber);
    } catch {
      showToast.error('Gagal memuat data Stock Opname');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiClient.post(
        '/wms/exec/opname',
        {
          woNumber,
          cabinetQrOrCode: cabinetCode,
          mode,
          scannedCodes: scannedText.split(/[\n,]+/),
        },
        { loadingLabel: 'Menyimpan hasil stock opname...' }
      );
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Opname gagal');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (id) => {
    setApprovingId(id);
    try {
      const res = await apiClient.post(`/wms/opname/${id}/approve`, {}, { loadingLabel: 'Menyetujui penyesuaian opname...' });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menyetujui penyesuaian opname');
    } finally {
      setApprovingId(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ClipboardCheck className="w-6 h-6 text-emerald-700" />
            Stock Opname
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">Pilih WO Opname aktif sebelum memindai segel QR Vault atau RFID Hub.</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
          <form onSubmit={handleSubmit} className="bg-white p-5 rounded-2xl border space-y-3">
            <div>
              <label className="block font-medium text-slate-600 mb-1">Nomor WO Opname</label>
              <AppSelect
                value={woNumber}
                onValueChange={(val) => setWoNumber(val)}
                options={wos.map((w) => ({ value: w.woNumber, label: `${w.woNumber} (WH ${w.whCode})` }))}
                placeholder="-- Pilih WO Opname --"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">Metode Pemindaian</label>
              <div className="flex gap-2">
                <button type="button" onClick={() => setMode('VAULT_QR')} className={`flex-1 py-2 rounded-xl border font-bold ${mode === 'VAULT_QR' ? 'bg-emerald-700 text-white' : ''}`}>Segel QR Vault</button>
                <button type="button" onClick={() => setMode('HUB_RFID')} className={`flex-1 py-2 rounded-xl border font-bold ${mode === 'HUB_RFID' ? 'bg-indigo-700 text-white' : ''}`}>Sweep RFID Hub</button>
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">Scan QR / Pilih Lemari</label>
              <AppSelect
                value={cabinetCode}
                onValueChange={(val) => setCabinetCode(val)}
                options={cabinets.map((c) => ({ value: c.code, label: `${c.code} (${c.qrCode})` }))}
                placeholder="-- Pilih Lemari --"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">
                {mode === 'VAULT_QR' ? 'Daftar Segel QR Terbaca (1 per baris)' : 'Daftar RFID EPC Terbaca (1 per baris)'}
              </label>
              <textarea rows={5} value={scannedText} onChange={(e) => setScannedText(e.target.value)} placeholder="1 kode per baris" className="w-full px-3 py-2 rounded-xl border font-mono" />
            </div>
            <button type="submit" disabled={submitting} className="w-full py-2.5 rounded-xl bg-slate-900 text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60">
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? 'Mengirim Opname...' : 'Kirim Hasil Opname'}
            </button>
          </form>

          <div className="space-y-4">
            <WoDetailPanel
              wo={wos.find((w) => w.woNumber === woNumber)}
              title="Detail Work Order (WO-OPN)"
              emptyText="Pilih WO Opname aktif untuk melihat instruksi dan target lemari."
            />
            <div className="bg-white p-5 rounded-2xl border space-y-2.5 max-h-96 overflow-y-auto">
              <h2 className="text-sm font-bold">Hasil Stock Opname</h2>
            {opnames.map((op) => (
              <div key={op.id} className="p-3 rounded-xl border space-y-1">
                <div className="flex justify-between">
                  <span className="font-mono font-bold">{op.woNumber} • {op.cabinetCode}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${op.status === 'MATCH' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>{op.status}</span>
                </div>
                <div>Sesuai: {op.matchedCodes?.length || 0} | Hilang: {op.missingCodes?.length || 0} | Salah Lemari: {op.misplacedCodes?.length || 0}</div>
                {canApprove && op.approvalStatus === 'PENDING' && (
                  <button
                    type="button"
                    disabled={approvingId === op.id}
                    onClick={() => handleApprove(op.id)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-60"
                  >
                    {approvingId === op.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                    {approvingId === op.id ? 'Menyetujui...' : 'Setujui Penyesuaian'}
                  </button>
                )}
              </div>
            ))}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
