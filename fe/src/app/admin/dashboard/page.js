'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import DashboardLayout from '@/components/DashboardLayout';
import { PageHeader, StatCard, EmptyState } from '@/components/ui';
import { apiRequest } from '@/lib/api';
import {
  Users,
  MapPin,
  Layers,
  Activity,
  Plus,
  ArrowRight,
  KeyRound,
  FileText,
  BarChart3,
  PackageCheck,
  ClipboardCheck,
  Box,
  ShieldAlert,
  Coins,
  Scale,
} from 'lucide-react';

export default function AdminDashboardPage() {
  const [stats, setStats] = useState({
    totalUsers: 0,
    totalLocations: 0,
    totalCabinets: 32,
    recentAudits: [],
    management: null,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadData() {
      try {
        const [usersRes, locsRes, auditRes, mgmtRes] = await Promise.all([
          apiRequest('/master/users'),
          apiRequest('/master/locations'),
          apiRequest('/audit/logs?limit=6'),
          apiRequest('/dashboard/management').catch(() => ({ data: null })),
        ]);

        if (!active) return;
        setStats({
          totalUsers: usersRes.data?.total || 0,
          totalLocations: locsRes.data?.locations?.length || 0,
          totalCabinets: 32,
          recentAudits: auditRes.data?.logs || [],
          management: mgmtRes.data || null,
        });
      } catch (err) {
        console.error('Failed to load admin stats:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadData();
    return () => {
      active = false;
    };
  }, []);

  const quickLinks = [
    {
      title: 'Master Produk & SKU',
      desc: 'Produk A/B/C, kadar 999.9 & toleransi QC',
      href: '/admin/products',
      icon: PackageCheck,
    },
    {
      title: 'Master Kode Zonasi',
      desc: 'Segregasi zona 3 karakter per unit & kepemilikan',
      href: '/admin/zones',
      icon: Layers,
    },
    {
      title: 'Master Lemari & Bin',
      desc: 'Konfigurasi rak (Z) & koordinat bin (X/Y)',
      href: '/admin/cabinets',
      icon: Box,
    },
    {
      title: 'Pengguna & RBAC',
      desc: 'Kelola akun petugas & unit penempatan',
      href: '/admin/users',
      icon: Users,
    },
    {
      title: 'Peran & Hak Akses',
      desc: 'Matriks izin dinamis 16 peran sistem',
      href: '/admin/roles',
      icon: KeyRound,
    },
    {
      title: 'Stock Opname & BASO',
      desc: 'Monitoring opname, freeze & rekonsiliasi',
      href: '/stock-opname',
      icon: ClipboardCheck,
    },
  ];

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <PageHeader
          title="Pusat Kendali Administrasi"
          subtitle="Ringkasan valuasi konsolidasi, master data, unit lokasi vault, dan jejak audit sistem."
          actions={
            <>
              <Link
                href="/admin/locations"
                className="h-10 sm:h-9 px-3.5 bg-white hover:bg-slate-50 text-slate-700 font-medium rounded-md text-xs border border-slate-300 inline-flex items-center gap-1.5 transition-colors"
              >
                <MapPin className="w-3.5 h-3.5 text-slate-500" />
                <span>Master Lokasi</span>
              </Link>
              <Link
                href="/reports"
                className="h-10 sm:h-9 px-3.5 bg-white hover:bg-slate-50 text-slate-700 font-medium rounded-md text-xs border border-slate-300 inline-flex items-center gap-1.5 transition-colors"
              >
                <BarChart3 className="w-3.5 h-3.5 text-slate-500" />
                <span>Digital Twin &amp; Laporan</span>
              </Link>
              <Link
                href="/admin/users"
                className="h-10 sm:h-9 px-3.5 bg-[#006838] hover:bg-[#00522c] text-white font-semibold rounded-md text-xs inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Pengguna</span>
              </Link>
            </>
          }
        />

        {/* Management KPI Scorecard V2.1 (DSB-M-001..007) */}
        {stats.management && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              label="Valuasi Emas Perusahaan"
              value={`Rp ${Number(stats.management.companyValuationIdr || 0).toLocaleString('id-ID')}`}
              subtext={`Berat total: ${stats.management.companyWeightGrams || 0} gram`}
              icon={Coins}
              tone="gold"
              href="/reports"
            />
            <StatCard
              label="Off-Balance (Gadai & Titipan)"
              value={`${stats.management.offBalanceWeightGrams || 0} g`}
              subtext="Kepemilikan PAWN & CUSTODY"
              icon={Scale}
              tone="gold"
            />
            <StatCard
              label="Opname Selesai (BASO)"
              value={`${stats.management.closedOpnamesCount || 0}`}
              subtext="Berita Acara Stock Opname"
              icon={ClipboardCheck}
              href="/stock-opname"
            />
            <StatCard
              label="Pelanggaran SoD"
              value={`${stats.management.sodViolationCount || 0}`}
              subtext="Segregation of Duties"
              icon={ShieldAlert}
              tone={(stats.management.sodViolationCount || 0) > 0 ? 'danger' : 'default'}
              href="/audit"
            />
          </div>
        )}

        {/* System Infrastructure Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            label="Total Pengguna"
            value={`${stats.totalUsers} Akun`}
            subtext="Terproteksi RBAC"
            icon={Users}
            href="/admin/users"
            loading={loading}
          />
          <StatCard
            label="Unit Lokasi Vault"
            value={`${stats.totalLocations} Titik`}
            subtext="Vault Pusat (10) & Hub (20+)"
            icon={MapPin}
            href="/admin/locations"
            loading={loading}
          />
          <StatCard
            label="Lemari Vault Pusat"
            value={`${stats.totalCabinets} Lemari`}
            subtext="Konfigurasi Rak & Bin Modular"
            icon={Layers}
            href="/admin/cabinets"
            loading={loading}
          />
          <StatCard
            label="Identifikasi Fisik"
            value="QR & RFID"
            subtext="Vault (QR) • Hub (UHF + Gate)"
            icon={Activity}
            tone="green"
            loading={loading}
          />
        </div>

        {/* Two-Column Operational Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Quick Module Shortcuts */}
          <div className="lg:col-span-5 bg-white border border-[#e2e5e9] rounded-md p-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Pintasan Master &amp; Kontrol
              </h2>
              <Link
                href="/ho/dashboard"
                className="text-xs font-medium text-[#006838] hover:underline inline-flex items-center gap-1"
              >
                <span>Vault Pusat</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {quickLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="p-3 rounded-md border border-[#e2e5e9] bg-slate-50/50 hover:bg-white hover:border-slate-300 transition-colors flex items-start gap-2.5 group"
                  >
                    <Icon className="w-4 h-4 text-slate-400 group-hover:text-[#006838] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 group-hover:text-[#006838] truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                        {item.desc}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Recent Audit Logs */}
          <div className="lg:col-span-7 bg-white border border-[#e2e5e9] rounded-md overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-[#e2e5e9] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-slate-500" />
                <span>Aktivitas Audit Terakhir</span>
              </h2>
              <Link
                href="/audit"
                className="text-xs font-medium text-[#006838] hover:underline inline-flex items-center gap-1"
              >
                <span>Semua Log</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            {loading ? (
              <div className="p-4 space-y-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-9 bg-slate-100 rounded animate-pulse" />
                ))}
              </div>
            ) : stats.recentAudits.length === 0 ? (
              <EmptyState
                title="Belum ada log audit"
                description="Catatan aktivitas transaksi dan perubahan sistem akan muncul di sini."
                icon={FileText}
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {stats.recentAudits.map((log) => (
                  <div
                    key={log.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] font-semibold text-[#006838] bg-[#edf7f1] px-1.5 py-0.5 rounded border border-[#b8dfc8]">
                          {log.action}
                        </span>
                        <span className="text-slate-700 truncate">{log.details}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-[11px] font-medium text-slate-700">
                        {log.actor}
                      </div>
                      <div className="text-[10px] text-slate-400 tabular-nums">
                        {log.timestamp
                          ? new Date(log.timestamp).toLocaleTimeString('id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '-'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
