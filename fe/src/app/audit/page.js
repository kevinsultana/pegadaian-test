'use client';

import React, { useState, useEffect } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { PageHeader, FilterBar, DataTable, EmptyState } from '@/components/ui';
import { apiRequest } from '@/lib/api';
import { FileText, User } from 'lucide-react';

export default function AuditPage() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    async function loadLogs() {
      try {
        const res = await apiRequest('/audit/logs?limit=100');
        if (!active) return;
        setLogs(res.data?.logs || []);
      } catch (err) {
        console.error('Failed to load audit logs:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadLogs();
    return () => {
      active = false;
    };
  }, []);

  const filteredLogs = logs.filter((l) => {
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      String(l.action || '').toLowerCase().includes(q) ||
      String(l.actor || '').toLowerCase().includes(q) ||
      String(l.details || '').toLowerCase().includes(q) ||
      String(l.locationCode || '').toLowerCase().includes(q)
    );
  });

  const columns = [
    {
      key: 'timestamp',
      label: 'Waktu (WIB)',
      className: 'font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums',
      render: (log) => new Date(log.timestamp).toLocaleString('id-ID'),
    },
    {
      key: 'action',
      label: 'Tindakan / Aksi',
      className: 'whitespace-nowrap',
      render: (log) => (
        <span className="font-mono font-semibold text-[#006838] bg-[#edf7f1] px-2 py-0.5 rounded border border-[#b8dfc8] text-[11px]">
          {log.action}
        </span>
      ),
    },
    {
      key: 'actor',
      label: 'Petugas',
      className: 'whitespace-nowrap font-medium text-slate-900',
      render: (log) => (
        <div className="inline-flex items-center gap-1.5">
          <User className="w-3.5 h-3.5 text-slate-400" />
          <span className="font-mono text-xs">{log.actor}</span>
        </div>
      ),
    },
    {
      key: 'locationCode',
      label: 'Unit Lokasi',
      className: 'font-mono text-xs text-slate-600 whitespace-nowrap',
    },
    {
      key: 'details',
      label: 'Rincian Aktivitas',
      className: 'text-slate-700 max-w-md',
    },
  ];

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <PageHeader
          title="Audit Trail Sistem"
          subtitle="Catatan kronologis aktivitas autentikasi, Work Order, konfigurasi slot, dan mutasi emas."
          meta={
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 font-mono tabular-nums">
              {filteredLogs.length} catatan
            </span>
          }
        />

        <FilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari aksi, username petugas, kode lokasi, atau rincian..."
        />

        <DataTable
          columns={columns}
          rows={filteredLogs}
          loading={loading}
          emptyState={
            <EmptyState
              title="Belum ada log audit"
              description={
                search
                  ? `Tidak ada catatan audit yang cocok dengan "${search}".`
                  : 'Belum ada aktivitas sistem yang tercatat.'
              }
              icon={FileText}
            />
          }
        />
      </div>
    </DashboardLayout>
  );
}
