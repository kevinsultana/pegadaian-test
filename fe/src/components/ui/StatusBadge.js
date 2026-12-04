'use client';

import React from 'react';

export const STATUS_MAP = {
  // ItemStatus (legacy & V2.1)
  IN_HO: { label: 'Di Vault HO', style: 'bg-emerald-50 text-[#006838] border-[#b8dfc8]' },
  IN_VAULT: { label: 'Di Vault Pusat', style: 'bg-emerald-50 text-[#006838] border-[#b8dfc8]' },
  ALLOCATED_PO: { label: 'Dialokasikan PO', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  RESERVED: { label: 'Direservasi', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  IN_TRANSIT: { label: 'Dalam Pengiriman', style: 'bg-sky-50 text-sky-800 border-sky-200' },
  IN_OUTLET: { label: 'Di Hub Cabang', style: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  IN_HUB: { label: 'Di Hub Cabang', style: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  QUARANTINE: { label: 'Karantina DFR', style: 'bg-rose-50 text-rose-700 border-rose-200' },
  PASSED_STAGING: { label: 'Lolos QC Staging', style: 'bg-teal-50 text-teal-800 border-teal-200' },
  DITEBUS_NASABAH: { label: 'Ditebus Nasabah', style: 'bg-teal-50 text-teal-800 border-teal-200' },
  RELOKASI_KELUAR: { label: 'Relokasi Keluar', style: 'bg-slate-100 text-slate-700 border-slate-300' },
  SOLD: { label: 'Terjual / Keluar', style: 'bg-slate-100 text-slate-700 border-slate-300' },

  // POStatus, InboundStatus, WorkOrderStatus, OpnameStatus, WODStatus, QCStatus
  DRAFT: { label: 'Draft', style: 'bg-slate-100 text-slate-600 border-slate-200' },
  PENDING_OUTLET_SPV: { label: 'Menunggu SPV Hub', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  PENDING_APPROVAL: { label: 'Menunggu Approval', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  SUBMITTED: { label: 'Diajukan', style: 'bg-sky-50 text-sky-800 border-sky-200' },
  SUBMITTED_TO_HO: { label: 'Diajukan ke Vault', style: 'bg-sky-50 text-sky-800 border-sky-200' },
  VERIFIED: { label: 'Terverifikasi', style: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  WAITING_RESTOCK: { label: 'Menunggu Restock', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  APPROVED_HO: { label: 'Disetujui Vault', style: 'bg-emerald-50 text-[#006838] border-[#b8dfc8]' },
  APPROVED: { label: 'Disetujui', style: 'bg-emerald-50 text-[#006838] border-[#b8dfc8]' },
  IN_EXECUTION: { label: 'Dalam Eksekusi', style: 'bg-violet-50 text-violet-800 border-violet-200' },
  RECEIVING: { label: 'Proses Put-Away', style: 'bg-sky-50 text-sky-800 border-sky-200' },
  PICKING: { label: 'Proses Picking', style: 'bg-violet-50 text-violet-800 border-violet-200' },
  PARTIAL_HOLD: { label: 'Kirim Sebagian', style: 'bg-orange-50 text-orange-800 border-orange-200' },
  DISPATCHED: { label: 'Dikirim', style: 'bg-sky-50 text-sky-800 border-sky-200' },
  RECEIVED: { label: 'Diterima', style: 'bg-emerald-50 text-[#006838] border-[#b8dfc8]' },
  COMPLETED: { label: 'Selesai', style: 'bg-emerald-50 text-[#006838] border-[#b8dfc8]' },
  REJECTED: { label: 'Ditolak', style: 'bg-rose-50 text-rose-700 border-rose-200' },
  CANCELLED: { label: 'Dibatalkan', style: 'bg-slate-100 text-slate-600 border-slate-300' },
  EXPIRED: { label: 'Kedaluwarsa', style: 'bg-orange-50 text-orange-800 border-orange-200' },
  SUSPENDED: { label: 'Ditangguhkan', style: 'bg-rose-50 text-rose-700 border-rose-200' },
  REQUESTED: { label: 'Diajukan', style: 'bg-sky-50 text-sky-800 border-sky-200' },
  PASSED: { label: 'Lolos QC', style: 'bg-emerald-50 text-[#006838] border-[#b8dfc8]' },
  DEFECT: { label: 'Cacat (DFR)', style: 'bg-rose-50 text-rose-700 border-rose-200' },
  UNUSED: { label: 'Belum Terpakai', style: 'bg-emerald-50 text-[#006838] border-[#b8dfc8]' },
  USED: { label: 'Sudah Terpakai', style: 'bg-slate-100 text-slate-600 border-slate-300' },
  OPEN: { label: 'Terbuka', style: 'bg-sky-50 text-sky-800 border-sky-200' },
  IN_PROGRESS: { label: 'Berjalan', style: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  FROZEN: { label: 'Stok Dibekukan', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  PENDING_ADJUSTMENT_APPROVAL: { label: 'Menunggu Approval Selisih', style: 'bg-orange-50 text-orange-800 border-orange-200' },
  CLOSED: { label: 'Ditutup', style: 'bg-emerald-50 text-[#006838] border-[#b8dfc8]' },

  // LocationType & Ownership
  HEAD_OFFICE: { label: 'Vault Pusat (10)', style: 'bg-emerald-50 text-[#006838] border-[#b8dfc8]' },
  OUTLET_HUB: { label: 'Hub Cabang (20+)', style: 'bg-slate-100 text-slate-700 border-slate-300' },
  COMPANY: { label: 'COMPANY', style: 'bg-emerald-50 text-[#006838] border-[#b8dfc8]' },
  PAWN: { label: 'PAWN', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  CUSTODY: { label: 'CUSTODY', style: 'bg-sky-50 text-sky-800 border-sky-200' },
  VENDOR_DEFECT: { label: 'VENDOR_DEFECT', style: 'bg-rose-50 text-rose-700 border-rose-200' },
};

/**
 * Unified operational status badge.
 */
export default function StatusBadge({ status, label: customLabel, className = '' }) {
  const cfg = STATUS_MAP[status] || {
    label: status || '-',
    style: 'bg-slate-100 text-slate-700 border-slate-200',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-medium leading-tight whitespace-nowrap ${cfg.style} ${className}`}
    >
      {customLabel || cfg.label}
    </span>
  );
}

/**
 * Badge khusus penanda entitas logam mulia (produk A/B/C, brand, berat gram, kadar kemurnian).
 */
export function GoldEntityBadge({ children, className = '' }) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded border border-[#ead7a7] bg-[#fef9ec] text-[#7c530e] text-[11px] font-semibold tabular-nums whitespace-nowrap ${className}`}
    >
      {children}
    </span>
  );
}
