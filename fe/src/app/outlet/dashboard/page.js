'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import DashboardLayout from '@/components/DashboardLayout';
import { PageHeader, StatCard } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import {
  Radio,
  ShieldAlert,
  Box,
  ShieldCheck,
  RefreshCw,
  ShoppingCart,
  ArrowLeftRight,
} from 'lucide-react';

export default function HubDashboardPage() {
  const { isReadOnly } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [epcTest, setEpcTest] = useState('');
  const [alarmRes, setAlarmRes] = useState(null);
  const [testingGate, setTestingGate] = useState(false);

  const loadHubData = useCallback(async () => {
    try {
      const res = await apiClient.get('/outlet/dashboard');
      setData(res.data);
    } catch {
      showToast.error('Gagal memuat dashboard Hub');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiClient
      .get('/outlet/dashboard')
      .then((res) => {
        if (active) setData(res.data);
      })
      .catch(() => {
        if (active) showToast.error('Gagal memuat dashboard Hub');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRefresh = () => {
    setLoading(true);
    loadHubData();
  };

  const handleExitGateTest = async (e) => {
    e.preventDefault();
    setTestingGate(true);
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
    } finally {
      setTestingGate(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <PageHeader
          title="Ringkasan Hub Cabang"
          subtitle="Posisi stok emas per kepemilikan, utilisasi limit asuransi, dan pengujian sensor Exit Gate RFID."
          actions={
            <>
              <button
                type="button"
                onClick={handleRefresh}
                className="min-h-[40px] sm:min-h-[36px] px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Muat Ulang</span>
              </button>
              <Link
                href="/outlet/orders"
                className="h-10 sm:h-9 px-3.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <ShoppingCart className="w-3.5 h-3.5 text-slate-500" />
                <span>Terima &amp; Retur Hub</span>
              </Link>
              <Link
                href="/outlet/outbound"
                className="h-10 sm:h-9 px-3.5 bg-[#006838] hover:bg-[#00522c] text-white rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Layanan Nasabah &amp; EOD</span>
              </Link>
            </>
          }
        />

        {/* Hub KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            label="Total Keping Hub"
            value={`${data?.totalPieces ?? 0} Keping`}
            subtext={`Produk A: ${data?.byProduct?.A || 0} • B: ${data?.byProduct?.B || 0} • C: ${data?.byProduct?.C || 0}`}
            icon={Box}
            tone="gold"
            href="/outlet/inventory"
            loading={loading}
          />
          <StatCard
            label="Milik Perusahaan (COMPANY)"
            value={`${data?.byOwnership?.COMPANY || 0} Keping`}
            subtext={`Total Berat: ${data?.companyWeightGrams || 0} g`}
            icon={Box}
            tone="gold"
            loading={loading}
          />
          <StatCard
            label="Off-Balance (Gadai / Titipan)"
            value={`${(data?.byOwnership?.PAWN || 0) + (data?.byOwnership?.CUSTODY || 0)} Keping`}
            subtext={`Gadai: ${data?.byOwnership?.PAWN || 0} • Titipan: ${data?.byOwnership?.CUSTODY || 0}`}
            icon={ShieldCheck}
            tone="gold"
            loading={loading}
          />
          <StatCard
            label="Utilisasi Limit Asuransi"
            value={`${data?.insuranceUtilizationPct ?? 0}%`}
            subtext={
              data?.insuranceLimitIdr
                ? `Batas: Rp ${(data.insuranceLimitIdr / 1e9).toFixed(1)} Miliar`
                : 'Limit Asuransi Hub'
            }
            icon={Radio}
            tone={(data?.insuranceUtilizationPct || 0) >= 85 ? 'warn' : 'green'}
            loading={loading}
          />
        </div>

        {/* Exit Gate RFID Sensor Test */}
        {!isReadOnly && (
          <div className="bg-white border border-[#e2e5e9] rounded-md p-4 max-w-xl space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <div className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Uji Sensor Pintu Keluar RFID (Exit Gate)</span>
              </div>
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                UHF GATE
              </span>
            </div>

            <form onSubmit={handleExitGateTest} className="flex flex-col sm:flex-row gap-2 text-xs">
              <label htmlFor="exit-gate-epc" className="sr-only">
                EPC Tag RFID
              </label>
              <input
                id="exit-gate-epc"
                name="epc"
                required
                placeholder="Masukkan kode EPC Tag RFID"
                value={epcTest}
                onChange={(e) => setEpcTest(e.target.value.toUpperCase())}
                className="flex-1 min-h-[40px] sm:min-h-[36px] px-3 rounded-md border border-slate-300 font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#006838] focus:ring-2 focus:ring-[#006838]/15"
              />
              <button
                type="submit"
                disabled={testingGate}
                className="h-11 sm:h-9 px-4 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold transition-colors disabled:opacity-50 shrink-0"
              >
                {testingGate ? 'Memindai...' : 'Simulasi Exit Gate'}
              </button>
            </form>

            {alarmRes && (
              <div
                className={`p-3 rounded-md border text-xs ${
                  alarmRes.alarmTriggered
                    ? 'bg-rose-50 border-rose-200 text-rose-800 font-semibold'
                    : 'bg-[#edf7f1] border-[#b8dfc8] text-[#006838] font-medium'
                }`}
              >
                {alarmRes.alarmTriggered
                  ? `ALARM TERPICU: ${alarmRes.event} (${alarmRes.item?.id || '-'})`
                  : 'Aman — Tidak terpicu alarm Exit Gate'}
              </div>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
