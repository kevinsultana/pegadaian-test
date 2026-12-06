'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Radio, CheckCircle2 } from 'lucide-react';

export default function PocHubRfidPage() {
  const [hubCabinets, setHubCabinets] = useState([]);
  const [inTransitItems, setInTransitItems] = useState([]);
  const [inHubItems, setInHubItems] = useState([]);
  const [cabinetCode, setCabinetCode] = useState('LEMARI-HUB-01');
  const [epcText, setEpcText] = useState('');

  const loadData = async () => {
    try {
      const [cRes, aRes] = await Promise.all([
        apiClient.get('/poc/cabinets?outletCode=OUTLET-HUB'),
        apiClient.get('/poc/audit'),
      ]);
      const cabs = cRes.data || [];
      setHubCabinets(cabs);
      if (cabs.length > 0 && !cabinetCode) setCabinetCode(cabs[0].code);
      const allItems = aRes.data?.items || [];
      setInTransitItems(allItems.filter((i) => i.currentStatus === 'IN_TRANSIT'));
      setInHubItems(allItems.filter((i) => i.currentStatus === 'IN_HUB'));
    } catch {
      showToast.error('Gagal memuat data Hub RFID');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleBulkReadSim = () => {
    if (inTransitItems.length === 0) {
      showToast.error('Tidak ada barang IN_TRANSIT untuk di-bulk scan');
      return;
    }
    setEpcText(inTransitItems.map((i) => i.rfidTag).filter(Boolean).join('\n'));
  };

  const handleBulkPutaway = async (e) => {
    e.preventDefault();
    try {
      const epcList = epcText.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
      const res = await apiClient.post('/poc/hub/bulk-putaway', {
        cabinetQrOrCode: cabinetCode,
        epcList,
      });
      showToast.success(res.message);
      setEpcText('');
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal Bulk RFID Put-Away');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Radio className="w-6 h-6 text-indigo-700" />
              UC-11: Penerimaan &amp; Penyimpanan Massal Hub (Bulk RFID Put-Away)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Bulk scan tag RFID sekaligus saat kiriman tiba di OUTLET-HUB dan simpan serentak ke lemari Hub (IN_HUB).
            </p>
          </div>
          <button
            type="button"
            onClick={handleBulkReadSim}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
          >
            Simulasi Bulk Read RFID ({inTransitItems.length} EPC In-Transit)
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleBulkPutaway} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
            <h2 className="text-sm font-bold text-slate-900">1. Bulk Scan RFID &amp; Scan Lemari Hub</h2>
            <div>
              <label className="block font-medium text-slate-600 mb-1">Pilih / Scan QR Lemari Hub Tujuan</label>
              <select value={cabinetCode} onChange={(e) => setCabinetCode(e.target.value)} className="w-full px-3 py-2 rounded-xl border font-mono">
                {hubCabinets.map((c) => (
                  <option key={c.id} value={c.code}>
                    {c.code} ({c.qrCode}) — Filter: {JSON.stringify(c.allowedRules)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">Daftar RFID EPC Terbaca (Massal / 1 per baris)</label>
              <textarea
                rows={6}
                required
                value={epcText}
                onChange={(e) => setEpcText(e.target.value)}
                placeholder="E28011606000020A1B000001"
                className="w-full px-3 py-2 rounded-xl border font-mono"
              />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">
              Konfirmasi Terima Massal &amp; Put-Away (IN_HUB)
            </button>
          </form>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              Stok Aktif di OUTLET-HUB ({inHubItems.length} keping IN_HUB)
            </h3>
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {inHubItems.length === 0 ? (
                <div className="py-8 text-center text-slate-400">Belum ada stok IN_HUB. Lakukan Bulk Read RFID di sebelah kiri.</div>
              ) : (
                inHubItems.map((it) => (
                  <div key={it.id} className="py-2 flex justify-between items-center">
                    <div>
                      <div className="font-mono font-bold text-slate-900">{it.id} (Merk {it.productCode} • {it.weight}g)</div>
                      <div className="font-mono text-[10px] text-indigo-700">RFID: {it.rfidTag}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono text-[10px] font-bold">
                      {it.cabinet?.code || 'IN_HUB'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
