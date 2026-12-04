'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import {
  PageHeader,
  StatCard,
  FilterBar,
  DataTable,
  StatusBadge,
  GoldEntityBadge,
  EmptyState,
} from '@/components/ui';
import { Package, RefreshCw, ShieldCheck, Radio } from 'lucide-react';

export default function HubInventoryPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [ownershipFilter, setOwnershipFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  const reloadInventory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/outlet/outbound/available-items');
      setItems(res.data || []);
    } catch {
      showToast.error('Gagal memuat inventori Hub');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiClient
      .get('/outlet/outbound/available-items')
      .then((res) => {
        if (active) setItems(res.data || []);
      })
      .catch(() => {
        if (active) showToast.error('Gagal memuat inventori Hub');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((it) => {
      if (ownershipFilter && it.ownershipType !== ownershipFilter) return false;
      if (!q) return true;
      return (
        String(it.id || '').toLowerCase().includes(q) ||
        String(it.rfidTag || '').toLowerCase().includes(q) ||
        String(it.skuCode || '').toLowerCase().includes(q) ||
        String(it.brand || '').toLowerCase().includes(q) ||
        String(it.drawer?.code || it.slotPosition || '').toLowerCase().includes(q)
      );
    });
  }, [items, ownershipFilter, searchTerm]);

  const stats = useMemo(() => {
    return {
      total: items.length,
      company: items.filter((it) => it.ownershipType === 'COMPANY').length,
      pawn: items.filter((it) => it.ownershipType === 'PAWN').length,
      custody: items.filter((it) => it.ownershipType === 'CUSTODY').length,
    };
  }, [items]);

  const columns = [
    {
      key: 'id',
      header: 'Serial Number',
      render: (it) => <span className="font-mono font-semibold text-slate-900">{it.id}</span>,
    },
    {
      key: 'rfidTag',
      header: 'EPC RFID',
      render: (it) => (
        <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-700">
          <Radio className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          {it.rfidTag || '-'}
        </span>
      ),
    },
    {
      key: 'product',
      header: 'Entitas Emas / SKU',
      render: (it) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <GoldEntityBadge>Produk {it.productCode || '-'}</GoldEntityBadge>
          <span className="text-xs font-medium text-slate-700">{it.skuCode || it.brand || '-'}</span>
        </div>
      ),
    },
    {
      key: 'ownershipType',
      header: 'Kepemilikan',
      render: (it) => <StatusBadge status={it.ownershipType} />,
    },
    {
      key: 'location',
      header: 'Lokasi / Bin',
      render: (it) => (
        <span className="font-mono text-xs text-slate-700">{it.drawer?.code || it.slotPosition || '-'}</span>
      ),
    },
    {
      key: 'currentStatus',
      header: 'Status',
      render: (it) => <StatusBadge status={it.currentStatus} />,
    },
  ];

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <PageHeader
          title="Inventori Emas Hub per Kepemilikan"
          subtitle="Pemisahan stok Milik Perusahaan (COMPANY), Agunan Gadai (PAWN), Titipan Nasabah (CUSTODY), dan Karantina."
          breadcrumbs={[{ label: 'Hub Operasional' }, { label: 'Inventori Hub' }]}
          actions={
            <button
              type="button"
              onClick={reloadInventory}
              className="inline-flex items-center justify-center gap-1.5 h-11 sm:h-9 px-3.5 rounded-md border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Muat Ulang
            </button>
          }
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <StatCard label="Total Unit Tersedia" value={stats.total} icon={Package} tone="default" />
          <StatCard label="COMPANY (Perusahaan)" value={stats.company} icon={ShieldCheck} tone="green" />
          <StatCard label="PAWN (Agunan Gadai)" value={stats.pawn} tone="gold" />
          <StatCard label="CUSTODY (Titipan)" value={stats.custody} tone="default" />
        </div>

        <FilterBar
          searchValue={searchTerm}
          onSearchChange={setSearchTerm}
          searchPlaceholder="Cari serial, EPC RFID, SKU, brand, atau kode bin..."
        >
          <select
            value={ownershipFilter}
            onChange={(e) => setOwnershipFilter(e.target.value)}
            className="h-11 sm:h-9 px-3 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#006838]/20 focus:border-[#006838]"
          >
            <option value="">Semua Kepemilikan</option>
            <option value="COMPANY">COMPANY (Milik Perusahaan)</option>
            <option value="PAWN">PAWN (Agunan Gadai)</option>
            <option value="CUSTODY">CUSTODY (Titipan Nasabah)</option>
            <option value="VENDOR_DEFECT">VENDOR_DEFECT (Karantina)</option>
          </select>
        </FilterBar>

        <DataTable
          columns={columns}
          rows={filtered}
          rowKey="id"
          loading={loading}
          emptyState={
            <EmptyState
              icon={Package}
              title="Belum ada stok tersedia"
              description={
                ownershipFilter || searchTerm
                  ? 'Tidak ada unit emas yang cocok dengan filter pencarian saat ini.'
                  : 'Inventori Hub untuk status tersedia belum tercatat.'
              }
            />
          }
        />
      </div>
    </DashboardLayout>
  );
}
