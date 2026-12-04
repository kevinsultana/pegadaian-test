'use client';

import React from 'react';
import { Modal, StatusBadge, GoldEntityBadge } from '@/components/ui';
import { getWoTypeLabel } from '@/lib/woLabels';
import { Printer } from 'lucide-react';

export default function WorkOrderPrintModal({ printPreview, products = [], onClose }) {
  return (
    <Modal
      isOpen={Boolean(printPreview)}
      onClose={onClose}
      title={printPreview ? printPreview.workOrder?.woNumber : ''}
      subtitle={printPreview ? `WORK ORDER MUTASI EMAS • ${printPreview.formCode}` : ''}
      size="lg"
    >
      {printPreview && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-1 rounded border text-xs font-semibold ${
                  printPreview.isCopy
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-emerald-50 border-[#b8dfc8] text-[#006838]'
                }`}
              >
                {printPreview.watermark}
              </span>
              <StatusBadge status={printPreview.workOrder?.status} />
            </div>
            {printPreview.qrVerificationDataUrl && (
              <img
                src={printPreview.qrVerificationDataUrl}
                alt="QR Verifikasi WO"
                className="w-20 h-20 border border-slate-200 rounded-md"
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 p-3.5 rounded-md border border-slate-200">
            <div>
              <span className="text-slate-500">Jenis WO:</span>{' '}
              <span className="font-semibold text-slate-900">{getWoTypeLabel(printPreview.workOrder?.woType)}</span>
            </div>
            <div>
              <span className="text-slate-500">Gudang:</span>{' '}
              <span className="font-mono font-semibold text-slate-900">{printPreview.workOrder?.warehouseCode}</span>
            </div>
            <div>
              <span className="text-slate-500">Produk:</span>{' '}
              <GoldEntityBadge>
                {printPreview.workOrder?.productCode ? `Produk ${printPreview.workOrder.productCode}` : 'MULTI-PRODUK'}
              </GoldEntityBadge>
            </div>
            <div>
              <span className="text-slate-500">Kepemilikan:</span>{' '}
              <StatusBadge status={printPreview.workOrder?.ownershipType} />
            </div>
            <div>
              <span className="text-slate-500">Revisi:</span>{' '}
              <span className="font-mono font-semibold text-slate-900">Rev {printPreview.workOrder?.revisionNo}</span>
            </div>
            <div>
              <span className="text-slate-500">Total:</span>{' '}
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {printPreview.workOrder?.totalPieces} keping / {printPreview.workOrder?.totalWeightGrams} g
              </span>
            </div>
          </div>

          {(printPreview.workOrder?.lines || []).length > 0 && (
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-800">Rincian Kebutuhan Produk / SKU</div>
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Produk / Merek</th>
                      <th className="px-3 py-2 font-semibold">SKU</th>
                      <th className="px-3 py-2 font-semibold">Qty</th>
                      <th className="px-3 py-2 font-semibold">Total Berat</th>
                      <th className="px-3 py-2 font-semibold">Bin Tujuan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {printPreview.workOrder.lines.map((l) => {
                      const prod = products.find((p) => p.code === l.productCode);
                      return (
                        <tr key={l.id}>
                          <td className="px-3 py-2 font-semibold text-slate-800">
                            Produk {l.productCode} ({prod?.brandName || '-'})
                          </td>
                          <td className="px-3 py-2 font-mono">{l.skuCode || '-'}</td>
                          <td className="px-3 py-2 font-mono font-semibold tabular-nums">{l.qty} keping</td>
                          <td className="px-3 py-2 font-mono tabular-nums">{l.totalWeightGrams} g</td>
                          <td className="px-3 py-2 font-mono text-[#006838]">{l.destDrawerCode || '-'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="font-semibold text-slate-800">Blok Tanda Tangan (E-Sign / Basah)</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              {(printPreview.workOrder?.signatures || []).map((s) => (
                <div key={s.id} className="p-2.5 rounded-md border border-slate-200 bg-white">
                  <div className="font-semibold text-[#006838]">{s.signRole}</div>
                  <div className="font-semibold text-slate-900 truncate mt-0.5">{s.userName}</div>
                  <div className="text-slate-500 text-[10px]">{s.signMode}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => window.print()}
              className="h-11 sm:h-9 px-4 rounded-md border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" /> Cetak Browser
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-11 sm:h-9 px-4 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
