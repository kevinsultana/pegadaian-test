'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Radio, ShieldAlert } from 'lucide-react';

export default function HubDashboardPage() {
  const { isReadOnly } = useAuth();
  const [data, setData] = useState(null);
  const [epcTest, setEpcTest] = useState('');
  const [alarmRes, setAlarmRes] = useState(null);

  useEffect(() => {
    apiClient
      .get('/outlet/dashboard')
      .then((res) => setData(res.data))
      .catch(() => showToast.error('Gagal memuat dashboard Hub'));
  }, []);

  const handleExitGateTest = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/outlet/dashboard/simulate-rfid-scan', {
        epc: epcTest,
        readerType: 'EXIT_GATE',
      });
      setAlarmRes(res.data);
      if (res.data?.alarmTriggered) showToast.error(res.message);
      else showToast.success(res.message);
    } catch {
      showToast.error('Gagal simulasi sensor RFID');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Radio className="w-6 h-6 text-emerald-700" />
            Dashboard Hub V2.1 (DSB-U-003)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Posisi stok per kepemilikan, utilisasi limit asuransi Rp 5 Miliar, & monitoring sensor pintu RFID
          </p>
        </div>

        {data && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
            <div className="bg-white p-4 rounded-2xl border">
              <div className="text-slate-500">Total Keping Hub</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">{data.totalPieces}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                A: {data.byProduct?.A || 0} • B: {data.byProduct?.B || 0} • C: {data.byProduct?.C || 0}
              </div>
            </div>
            <div className="bg-white p-4 rounded-2xl border">
              <div className="text-slate-500">Milik Perusahaan (COMPANY)</div>
              <div className="text-2xl font-bold text-emerald-700 mt-1">{data.byOwnership?.COMPANY || 0}</div>
              <div className="text-[11px] text-slate-500 mt-1">{data.companyWeightGrams} g</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border">
              <div className="text-slate-500">Off-Balance (Gadai / Titipan)</div>
              <div className="text-2xl font-bold text-amber-700 mt-1">
                {(data.byOwnership?.PAWN || 0) + (data.byOwnership?.CUSTODY || 0)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Gadai: {data.byOwnership?.PAWN || 0} • Titipan: {data.byOwnership?.CUSTODY || 0}
              </div>
            </div>
            <div className="bg-white p-4 rounded-2xl border">
              <div className="text-slate-500">Limit Asuransi Hub</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">{data.insuranceUtilizationPct}%</div>
              <div className="text-[11px] text-slate-500 mt-1">
                Batas: Rp {(data.insuranceLimitIdr / 1e9).toFixed(1)} Miliar
              </div>
            </div>
          </div>
        )}

        {!isReadOnly && (
          <form onSubmit={handleExitGateTest} className="bg-white p-5 rounded-2xl border max-w-lg space-y-3 text-xs">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-rose-600" />
              Uji Sensor Pintu Keluar RFID (Exit Gate Alarm OBH-005)
            </div>
            <div className="flex gap-2">
              <input required placeholder="Masukkan EPC Tag RFID" value={epcTest} onChange={(e) => setEpcTest(e.target.value.toUpperCase())} className="flex-1 px-3 py-2 rounded-xl border font-mono" />
              <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 text-white font-semibold">Simulasi Exit Gate</button>
            </div>
            {alarmRes && (
              <div className={`p-3 rounded-xl border ${alarmRes.alarmTriggered ? 'bg-rose-50 border-rose-200 text-rose-800 font-bold' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
                {alarmRes.alarmTriggered ? `ALARM: ${alarmRes.event} (${alarmRes.item?.id})` : 'Aman / Tidak terpicu alarm'}
              </div>
            )}
          </form>
        )}
      </div>
    </DashboardLayout>
  );
}
