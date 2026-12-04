'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import DashboardLayout from '@/components/DashboardLayout';
import { PageHeader, StatCard, EmptyState } from '@/components/ui';
import { apiRequest } from '@/lib/api';
import {
  Layers,
  QrCode,
  PackageCheck,
  Boxes,
  ArrowRight,
  SlidersHorizontal,
  BarChart3,
  ClipboardList,
} from 'lucide-react';

export default function HODashboardPage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadHOData() {
      try {
        const [cabRes, invRes, woRes] = await Promise.all([
          apiRequest('/ho/cabinets'),
          apiRequest('/ho/stats'),
          apiRequest('/dashboard/work-orders').catch(() => ({ data: {} })),
        ]);

        if (!active) return;
        const cabs = cabRes.data?.cabinets || (Array.isArray(cabRes.data) ? cabRes.data : []);
        setStats({
          cabinets: cabs,
          totalCabinets: cabs.length || 32,
          inventorySummary: invRes.data || {},
          woMonitoring: woRes.data || {},
        });
      } catch (err) {
        console.error('Failed to load HO dashboard stats:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadHOData();
    return () => {
      active = false;
    };
  }, []);

  const totalPieces =
    stats?.inventorySummary?.totalPieces ?? stats?.inventorySummary?.totalCount ?? 0;
  const totalWeight =
    stats?.inventorySummary?.totalWeightGram ?? stats?.inventorySummary?.totalWeightGrams ?? 0;
  const allocatedCount = stats?.inventorySummary?.allocatedPoCount ?? 0;
  const allocatedWeight = stats?.inventorySummary?.allocatedWeightGram ?? 0;
  const wo = stats?.woMonitoring;

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <PageHeader
          title="Ringkasan Vault Pusat (10)"
          subtitle="Pemantauan antrean Work Order, kapasitas lemari besi, stok logam mulia, dan alokasi transfer Hub."
          actions={
            <>
              <Link
                href="/ho/inventory"
                className="h-10 sm:h-9 px-3.5 bg-white hover:bg-slate-50 text-slate-700 font-medium rounded-md text-xs border border-slate-300 inline-flex items-center gap-1.5 transition-colors"
              >
                <QrCode className="w-3.5 h-3.5 text-slate-500" />
                <span>Inventori &amp; QR</span>
              </Link>
              <Link
                href="/reports"
                className="h-10 sm:h-9 px-3.5 bg-white hover:bg-slate-50 text-slate-700 font-medium rounded-md text-xs border border-slate-300 inline-flex items-center gap-1.5 transition-colors"
              >
                <BarChart3 className="w-3.5 h-3.5 text-slate-500" />
                <span>Digital Twin Vault</span>
              </Link>
              <Link
                href="/ho/cabinets"
                className="h-10 sm:h-9 px-3.5 bg-[#006838] hover:bg-[#00522c] text-white font-semibold rounded-md text-xs inline-flex items-center gap-1.5 transition-colors"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Kelola Lemari</span>
              </Link>
            </>
          }
        />

        {/* Monitoring Work Order V2.1 (DSB-U-009) */}
        {wo && (
          <div className="bg-white border border-[#e2e5e9] rounded-md p-3.5">
            <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-100">
              <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <ClipboardList className="w-4 h-4 text-[#006838]" />
                <span>Antrean Work Order (DSB-U-009)</span>
              </div>
              <Link
                href="/work-orders"
                className="text-xs font-medium text-[#006838] hover:underline inline-flex items-center gap-1"
              >
                <span>Buka Work Order</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <StatCard label="Total WO" value={wo.totalWorkOrders || 0} />
              <StatCard
                label="Menunggu E-Sign"
                value={wo.pendingApprovalCount || 0}
                tone={(wo.pendingApprovalCount || 0) > 0 ? 'warn' : 'default'}
              />
              <StatCard
                label="WO Kedaluwarsa"
                value={wo.expiredCount || 0}
                tone={(wo.expiredCount || 0) > 0 ? 'danger' : 'default'}
              />
              <StatCard label="WO Ditangguhkan" value={wo.suspendedCount || 0} />
              <StatCard label="WOD Belum Back-Entry" value={wo.unusedWodCount || 0} />
            </div>
          </div>
        )}

        {/* Vault Stock Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            label="Total Lemari Besi"
            value={`${stats?.totalCabinets || 32} Unit`}
            subtext="Lemari per Produk (A/B/C)"
            icon={Layers}
            href="/ho/cabinets"
            loading={loading}
          />
          <StatCard
            label="Stok Emas di Vault"
            value={`${totalPieces} Keping`}
            subtext={`Total Berat: ${totalWeight} g`}
            icon={Boxes}
            tone="gold"
            href="/ho/inventory"
            loading={loading}
          />
          <StatCard
            label="Terkunci Proses PO"
            value={`${allocatedCount} Keping`}
            subtext={`Berat Alokasi: ${allocatedWeight} g`}
            icon={PackageCheck}
            tone="gold"
            href="/ho/orders"
            loading={loading}
          />
          <StatCard
            label="Metode Penandaan"
            value="QR Code"
            subtext="Lemari, Laci & Keping Emas"
            icon={QrCode}
            tone="green"
            loading={loading}
          />
        </div>

        {/* Cabinets Occupancy Matrix */}
        <div className="bg-white border border-[#e2e5e9] rounded-md p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#006838]" />
                <span>Peta Okupansi Lemari Besi Vault</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Klik kode lemari untuk melihat level rak, koordinat bin, dan isi keping emas.
              </p>
            </div>

            <div className="flex items-center gap-4 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#fef9ec] border border-[#ead7a7]" />
                Terisi Emas
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-50 border border-slate-300" />
                Kosong
              </span>
              <Link
                href="/ho/cabinets"
                className="text-xs font-medium text-[#006838] hover:underline inline-flex items-center gap-1"
              >
                <span>Semua Lemari</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
              {Array.from({ length: 16 }).map((_, idx) => (
                <div key={idx} className="h-16 rounded-md bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : !stats?.cabinets || stats.cabinets.length === 0 ? (
            <EmptyState
              title="Data lemari belum tersedia"
              description="Belum ada konfigurasi lemari besi Vault yang terdeteksi."
              icon={Layers}
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
              {stats.cabinets.map((cab) => {
                const occ = cab.metrics?.totalOccupied ?? cab.totalOccupied ?? 0;
                const hasGold = occ > 0;

                return (
                  <Link
                    key={cab.id}
                    href={`/ho/cabinets/${cab.code}`}
                    className={`p-2.5 rounded-md border transition-colors ${
                      hasGold
                        ? 'bg-[#fef9ec]/75 border-[#ead7a7] hover:border-[#9a6b16]'
                        : 'bg-slate-50/50 border-[#e2e5e9] hover:bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[11px] font-semibold font-mono truncate ${
                          hasGold ? 'text-[#7c530e]' : 'text-slate-700'
                        }`}
                      >
                        {cab.code.replace('HO-CAB-', 'CAB-')}
                      </span>
                      <QrCode
                        className={`w-3.5 h-3.5 shrink-0 ${
                          hasGold ? 'text-[#9a6b16]' : 'text-slate-400'
                        }`}
                      />
                    </div>
                    <div className="mt-2 flex items-baseline justify-between text-[11px] tabular-nums">
                      <span className="text-slate-400">Isi</span>
                      <span className={`font-semibold ${hasGold ? 'text-[#7c530e]' : 'text-slate-600'}`}>
                        {occ} pcs
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
