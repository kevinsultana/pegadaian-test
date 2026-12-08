'use client';

import React from 'react';

export default function WoDetailPanel({
  wo,
  title = 'Detail Work Order',
  emptyText = 'Pilih salah satu WO aktif untuk melihat detail barang dan instruksi.',
  compact = false,
}) {
  if (!wo) {
    return (
      <div className="bg-slate-50 p-4 rounded-2xl border border-dashed text-center text-xs text-slate-500">
        {emptyText}
      </div>
    );
  }

  const unitWeight = Number(wo.weightGrams || 0);
  const targetQty = Number(wo.qtyTarget || 0);
  const totalWeight = unitWeight * targetQty;
  const payload = wo.payload && typeof wo.payload === 'object' ? wo.payload : {};

  const serialList = Array.isArray(payload.serialNumbers)
    ? payload.serialNumbers
    : Array.isArray(payload.defectSerials)
      ? payload.defectSerials
      : Array.isArray(payload.passedSerials)
        ? payload.passedSerials
        : [];

  const epcList = Array.isArray(payload.epcList) ? payload.epcList : [];

  const etaFormatted = payload.estimatedArrivalAt
    ? new Date(payload.estimatedArrivalAt).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
    : null;
  const planFormatted = wo.plannedAt
    ? new Date(wo.plannedAt).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
    : wo.createdAt
    ? new Date(wo.createdAt).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
    : null;
  const actualFormatted = wo.executedAt
    ? new Date(wo.executedAt).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : null;

  const payloadMeta = [
    planFormatted && { label: 'Tanggal Planning', value: planFormatted },
    actualFormatted && { label: 'Tanggal Actual', value: actualFormatted },
    etaFormatted && { label: 'Estimasi Tiba', value: etaFormatted },
    payload.boxCode && { label: 'Kode Box', value: payload.boxCode },
    payload.sealCode && { label: 'Segel QR', value: payload.sealCode },
    payload.holdSealCode && { label: 'Segel Hold', value: payload.holdSealCode },
    payload.sjNumber && { label: 'No. Surat Jalan', value: payload.sjNumber },
    payload.shippingSeal && { label: 'Segel Kirim', value: payload.shippingSeal },
    payload.defectReason && { label: 'Alasan Defect', value: payload.defectReason },
  ].filter(Boolean);

  return (
    <div className={`bg-white ${compact ? 'p-4' : 'p-5'} rounded-2xl border space-y-3 text-xs`}>
      <div className="flex items-center justify-between gap-2 border-b pb-2.5">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          <p className="text-[11px] text-slate-500 font-mono">{wo.woNumber} • {wo.woType}</p>
        </div>
        <span
          className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${
            wo.status === 'COMPLETED'
              ? 'bg-emerald-100 text-emerald-800'
              : wo.status === 'RELEASED'
                ? 'bg-amber-100 text-amber-800'
                : 'bg-slate-100 text-slate-700'
          }`}
        >
          {wo.status}
        </span>
      </div>

      <div className={`grid ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'} gap-2.5`}>
        <div className="p-2.5 rounded-xl bg-slate-50 border">
          <div className="text-[10px] text-slate-500">Dokumen Sumber</div>
          <div className="font-mono font-bold text-slate-900 mt-0.5 truncate">{wo.rootDocRef || '-'}</div>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 border">
          <div className="text-[10px] text-slate-500">Gudang &amp; Kepemilikan</div>
          <div className="font-semibold text-slate-900 mt-0.5">WH {wo.whCode} • {wo.ownershipType}</div>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 border">
          <div className="text-[10px] text-slate-500">Merek Emas</div>
          <div className="font-semibold text-slate-900 mt-0.5">{wo.brandCode ? `Merk ${wo.brandCode}` : '-'}</div>
        </div>
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
          <div className="text-[10px] text-emerald-700">Denominasi / Keping</div>
          <div className="font-mono font-bold text-emerald-900 mt-0.5">
            {unitWeight > 0 ? `${unitWeight.toLocaleString('id-ID')} gram` : '-'}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
          <div className="text-[10px] text-emerald-700">Target Qty</div>
          <div className="font-mono font-bold text-emerald-900 mt-0.5">
            {targetQty > 0 ? `${targetQty.toLocaleString('id-ID')} keping` : serialList.length > 0 ? `${serialList.length.toLocaleString('id-ID')} keping` : '-'}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
          <div className="text-[10px] text-emerald-700">Total Berat Target</div>
          <div className="font-mono font-bold text-emerald-900 mt-0.5">
            {totalWeight > 0 ? `${totalWeight.toLocaleString('id-ID')} gram` : '-'}
          </div>
        </div>
      </div>

      {(wo.targetCabinetCode || payloadMeta.length > 0) && (
        <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-wrap gap-x-4 gap-y-1.5">
          {wo.targetCabinetCode && (
            <div>
              <span className="text-[10px] text-amber-800 block">Lemari Target</span>
              <span className="font-mono font-bold text-amber-950">{wo.targetCabinetCode}</span>
            </div>
          )}
          {payloadMeta.map((m) => (
            <div key={m.label}>
              <span className="text-[10px] text-amber-800 block">{m.label}</span>
              <span className="font-mono font-bold text-amber-950">{m.value}</span>
            </div>
          ))}
        </div>
      )}

      {serialList.length > 0 && (
        <div className="p-2.5 rounded-xl bg-slate-50 border space-y-1">
          <div className="flex justify-between items-center text-[11px] font-semibold text-slate-700">
            <span>Daftar Serial Number ({serialList.length.toLocaleString('id-ID')} keping)</span>
          </div>
          <div className="max-h-24 overflow-y-auto font-mono text-[11px] text-slate-800 flex flex-wrap gap-1.5">
            {serialList.map((sn, i) => (
              <span key={i} className="px-2 py-0.5 rounded bg-white border border-slate-200">{sn}</span>
            ))}
          </div>
        </div>
      )}

      {epcList.length > 0 && (
        <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 space-y-1">
          <div className="text-[11px] font-semibold text-indigo-800">
            Daftar RFID EPC ({epcList.length.toLocaleString('id-ID')} tag)
          </div>
          <div className="max-h-24 overflow-y-auto font-mono text-[10px] text-indigo-900 flex flex-wrap gap-1.5">
            {epcList.map((epc, i) => (
              <span key={i} className="px-2 py-0.5 rounded bg-white border border-indigo-200">{epc}</span>
            ))}
          </div>
        </div>
      )}

      <div className="p-2.5 rounded-xl bg-slate-50 border space-y-1 text-[11px]">
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Dibuat / Disetujui:</span>
          <span className="font-medium text-slate-800">{wo.createdBy} / {wo.approvedBy || '-'}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Tanggal Rilis:</span>
          <span className="font-mono text-slate-800">{new Date(wo.createdAt).toLocaleString('id-ID')}</span>
        </div>
        {wo.notes && (
          <div className="pt-1 border-t border-slate-200">
            <span className="text-slate-500 block">Catatan:</span>
            <span className="text-slate-800">{wo.notes}</span>
          </div>
        )}
      </div>
    </div>
  );
}
