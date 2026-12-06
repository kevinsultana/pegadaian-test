'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { ArrowLeftRight, Radio } from 'lucide-react';

export default function PocTransitionRfidPage() {
  const [items, setItems] = useState([]);
  const [rfidTags, setRfidTags] = useState([]);
  const [bindings, setBindings] = useState([{ serialNumber: '', rfidEpc: '' }]);

  const loadData = async () => {
    try {
      const [aRes, rRes] = await Promise.all([apiClient.get('/poc/audit'), apiClient.get('/poc/rfid-tags')]);
      setItems((aRes.data?.items || []).filter((i) => i.currentStatus !== 'IN_HUB'));
      setRfidTags((rRes.data || []).filter((t) => t.status === 'AVAILABLE'));
    } catch {
      showToast.error('Gagal memuat data transisi RFID');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAutoFillFromReleasedOrVault = () => {
    const candidates = items.filter((i) => !i.rfidTag).slice(0, 5);
    if (candidates.length === 0) {
      showToast.error('Tidak ada SN tanpa RFID tag');
      return;
    }
    setBindings(
      candidates.map((it, idx) => ({
        serialNumber: it.id,
        rfidEpc: rfidTags[idx]?.epc || '',
      }))
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const clean = bindings.filter((b) => b.serialNumber && b.rfidEpc);
      const res = await apiClient.post('/poc/transition/encode-rfid', { bindings: clean });
      showToast.success(res.message);
      setBindings([{ serialNumber: '', rfidEpc: '' }]);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal encode RFID');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <ArrowLeftRight className="w-6 h-6 text-emerald-700" />
              UC-10: Transisi Vault → Hub (Tagging &amp; Encoding RFID 1-to-1)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Mengikat Serial Number keping emas dengan RFID EPC secara 1-to-1 sebelum dikirim ke Hub (status IN-TRANSIT).
            </p>
          </div>
          <button
            type="button"
            onClick={handleAutoFillFromReleasedOrVault}
            className="px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold"
          >
            Auto-Pasangkan SN Tersedia ↔ Tag RFID
          </button>
        </div>

        <form onSubmit={handleSubmit} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
          {bindings.map((row, idx) => (
            <div key={idx} className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Serial Number Keping Emas</label>
                <input
                  required
                  value={row.serialNumber}
                  onChange={(e) => {
                    const next = [...bindings];
                    next[idx].serialNumber = e.target.value.toUpperCase();
                    setBindings(next);
                  }}
                  list="sn-candidates"
                  placeholder="SN-A500-0001"
                  className="w-full px-3 py-2 rounded-xl border font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">RFID EPC Tag (AVAILABLE)</label>
                <input
                  required
                  value={row.rfidEpc}
                  onChange={(e) => {
                    const next = [...bindings];
                    next[idx].rfidEpc = e.target.value.toUpperCase();
                    setBindings(next);
                  }}
                  list="epc-candidates"
                  placeholder="E28011606000020A1B000001"
                  className="w-full px-3 py-2 rounded-xl border font-mono"
                />
              </div>
            </div>
          ))}
          <datalist id="sn-candidates">
            {items.filter((i) => !i.rfidTag).map((i) => <option key={i.id} value={i.id} />)}
          </datalist>
          <datalist id="epc-candidates">
            {rfidTags.map((t) => <option key={t.id} value={t.epc} />)}
          </datalist>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setBindings([...bindings, { serialNumber: '', rfidEpc: '' }])}
              className="px-3.5 py-2 rounded-xl border border-slate-200 font-semibold"
            >
              + Tambah Baris Binding
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-700 text-white font-bold flex items-center gap-1.5">
              <Radio className="w-4 h-4" /> Encode &amp; Kirim ke Hub (IN_TRANSIT)
            </button>
          </div>
        </form>
      </div>
    </DashboardLayout>
  );
}
