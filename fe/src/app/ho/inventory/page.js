'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import DashboardLayout from '@/components/DashboardLayout';
import { PageHeader, FilterBar, DataTable, StatusBadge, GoldEntityBadge, EmptyState } from '@/components/ui';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { QrCode, History } from 'lucide-react';

export default function VaultInventoryPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [productFilter, setProductFilter] = useState('');

  useEffect(() => {
    let active = true;
    apiClient
      .get('/ho/inventory')
      .then((res) => {
        if (active) setItems(res.data?.items || res.data || []);
      })
      .catch(() => {
        if (active) showToast.error('Gagal memuat inventori Vault');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = items.filter((it) => {
    if (productFilter && it.productCode !== productFilter) return false;
    const q = search.toLowerCase().trim();
    if (
      q &&
      !String(it.id || '').toLowerCase().includes(q) &&
      !String(it.skuCode || '').toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const columns = [
    {
      key: 'id',
      label: 'Serial',
      className: 'font-mono font-semibold text-slate-900 whitespace-nowrap',
    },
    {
      key: 'skuCode',
      label: 'Produk / SKU',
      className: 'whitespace-nowrap',
      render: (it) => (
        <div className="inline-flex items-center gap-1.5">
          <GoldEntityBadge>Produk {it.productCode || '-'}</GoldEntityBadge>
          <span className="font-mono text-xs text-slate-700">{it.skuCode || it.brand}</span>
        </div>
      ),
    },
    {
      key: 'weight',
      label: 'Berat / Kadar',
      className: 'tabular-nums whitespace-nowrap',
      render: (it) => (
        <span className="font-medium text-slate-800">
          {it.actualWeight || it.weight} g &bull; {it.actualPurity || it.purity}
        </span>
      ),
    },
    {
      key: 'ownershipType',
      label: 'Kepemilikan',
      className: 'whitespace-nowrap',
      render: (it) => <StatusBadge status={it.ownershipType || 'COMPANY'} />,
    },
    {
      key: 'qcStatus',
      label: 'QC',
      className: 'whitespace-nowrap',
      render: (it) => <StatusBadge status={it.qcStatus || 'PASSED'} />,
    },
    {
      key: 'location',
      label: 'Lokasi Rak / Bin',
      className: 'font-mono text-xs text-slate-700 whitespace-nowrap',
      render: (it) => it.drawer?.code || it.slotPosition || '-',
    },
    {
      key: 'currentStatus',
      label: 'Status',
      className: 'whitespace-nowrap',
      render: (it) => <StatusBadge status={it.currentStatus} />,
    },
  ];

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <PageHeader
          title="Inventori &amp; Identitas QR Vault (Gudang 10)"
          subtitle="Daftar stok per serial, SKU produk logam mulia, kepemilikan, dan posisi bin aktif di Vault Pusat."
          meta={
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 font-mono tabular-nums">
              {filtered.length} keping
            </span>
          }
          actions={
            <Link
              href="/ho/history"
              className="min-h-[40px] sm:min-h-[36px] px-3.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors"
            >
              <History className="w-3.5 h-3.5 text-[#006838]" />
              <span>Jejak Riwayat Emas</span>
            </Link>
          }
        />

        <FilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari Serial Number atau Kode SKU..."
          rightActions={
            <select
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              className="h-10 sm:h-9 px-3 rounded-md border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#006838]"
            >
              <option value="">Semua Produk</option>
              <option value="A">Produk A</option>
              <option value="B">Produk B</option>
              <option value="C">Produk C</option>
            </select>
          }
        />

        <DataTable
          columns={columns}
          rows={filtered}
          loading={loading}
          emptyState={
            <EmptyState
              title="Belum ada inventori"
              description="Tidak ada keping emas yang sesuai dengan filter saat ini."
              icon={QrCode}
            />
          }
        />
      </div>
    </DashboardLayout>
  );
}
