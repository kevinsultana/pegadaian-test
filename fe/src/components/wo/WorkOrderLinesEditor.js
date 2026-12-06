'use client';

import React from 'react';
import { GoldEntityBadge, NumericInput } from '@/components/ui';
import { Plus, Trash2 } from 'lucide-react';

const FALLBACK_PRODUCTS = ['A', 'B', 'C'];

export default function WorkOrderLinesEditor({ linesList, onChangeLines, products = [], onFetchRecommendation }) {
  const updateRow = async (idx, patch) => {
    const next = linesList.map((row, i) => (i === idx ? { ...row, ...patch } : row));
    onChangeLines(next);
    const updated = next[idx];
    if ((patch.productCode !== undefined || patch.nominalWeight !== undefined) && onFetchRecommendation) {
      const drawer = await onFetchRecommendation(updated.productCode, updated.nominalWeight);
      onChangeLines(next.map((row, i) => (i === idx ? { ...row, destDrawerCode: drawer } : row)));
    }
  };

  const addRow = async () => {
    const firstProd = products[0] || { code: 'A', skus: [] };
    const firstSku = firstProd.skus?.[0];
    const drawer = onFetchRecommendation
      ? await onFetchRecommendation(firstProd.code, firstSku?.nominalWeight || 100)
      : '';
    onChangeLines([
      ...linesList,
      {
        productCode: firstProd.code,
        skuCode: firstSku?.code || '',
        nominalWeight: firstSku?.nominalWeight || 100,
        qty: 1,
        destDrawerCode: drawer,
      },
    ]);
  };

  const removeRow = (idx) => {
    if (linesList.length <= 1) return;
    onChangeLines(linesList.filter((_, i) => i !== idx));
  };

  const totalKinds = new Set(linesList.map((l) => l.productCode)).size;
  const totalQty = linesList.reduce((s, l) => s + Number(l.qty || 0), 0);
  const totalWeight = linesList.reduce((s, l) => s + Number(l.nominalWeight || 0) * Number(l.qty || 0), 0);

  return (
    <div className="col-span-2 space-y-2.5 pt-3 border-t border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-slate-800 text-xs">Daftar Item / Produk Kebutuhan WO (Multi-Baris)</span>
        <button
          type="button"
          onClick={addRow}
          className="h-9 sm:h-8 px-3 rounded-md bg-emerald-50 border border-[#b8dfc8] text-[#006838] text-xs font-semibold inline-flex items-center gap-1 hover:bg-emerald-100/70 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" /> Tambah Baris Produk
        </button>
      </div>

      <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
        {linesList.map((row, idx) => {
          const rowProd = products.find((p) => p.code === row.productCode);
          const rowSkus = rowProd?.skus || [];
          const rowSubtotal = Number(row.nominalWeight || 0) * Number(row.qty || 0);
          return (
            <div key={idx} className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Produk / Merek</label>
                  <select
                    value={row.productCode}
                    onChange={(e) => {
                      const code = e.target.value;
                      const prod = products.find((p) => p.code === code);
                      const firstSku = prod?.skus?.[0];
                      updateRow(idx, {
                        productCode: code,
                        skuCode: firstSku?.code || '',
                        nominalWeight: firstSku?.nominalWeight || row.nominalWeight,
                      });
                    }}
                    className="w-full h-10 sm:h-8 px-2.5 rounded-md border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#006838]/20"
                  >
                    {products.length > 0 ? (
                      products.map((p) => (
                        <option key={p.code} value={p.code}>
                          Produk {p.code} — {p.brandName || p.name}
                        </option>
                      ))
                    ) : (
                      FALLBACK_PRODUCTS.map((p) => (
                        <option key={p} value={p}>
                          Produk {p}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">SKU / Pecahan</label>
                  <select
                    value={row.skuCode}
                    onChange={(e) => {
                      const sCode = e.target.value;
                      const sku = rowSkus.find((s) => s.code === sCode);
                      updateRow(idx, {
                        skuCode: sCode,
                        nominalWeight: sku?.nominalWeight || row.nominalWeight,
                      });
                    }}
                    className="w-full h-10 sm:h-8 px-2.5 rounded-md border border-slate-200 bg-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#006838]/20"
                  >
                    <option value="">-- Pilih SKU --</option>
                    {rowSkus.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} ({s.nominalWeight}g)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Qty (Keping)</label>
                  <NumericInput
                    min={1}
                    required
                    value={row.qty}
                    onValueChange={(val) => updateRow(idx, { qty: val === '' ? '' : Math.max(1, Number(val)) })}
                    className="w-full h-10 sm:h-8 px-2.5 rounded-md border border-slate-200 bg-white font-mono tabular-nums text-xs focus:outline-none focus:ring-2 focus:ring-[#006838]/20"
                  />
                </div>

                <div className="sm:col-span-1 flex justify-end">
                  {linesList.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      className="h-10 sm:h-8 w-10 sm:w-8 inline-flex items-center justify-center rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50"
                      title="Hapus Baris"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                <span>
                  Subtotal: <strong className="font-mono tabular-nums text-slate-900">{rowSubtotal.toLocaleString('id-ID')} g</strong>{' '}
                  ({Number(row.qty || 0).toLocaleString('id-ID')} × {Number(row.nominalWeight || 0).toLocaleString('id-ID')}g)
                </span>
                {row.destDrawerCode && (
                  <span className="font-mono text-[#006838] font-semibold">
                    Rekomendasi Bin: {row.destDrawerCode}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="p-2.5 rounded-md bg-[#fef9ec] border border-[#ead7a7] flex flex-wrap items-center justify-between gap-2 text-xs text-[#7c530e]">
        <span>
          Total Jenis Produk: <strong className="tabular-nums">{totalKinds}</strong>
        </span>
        <span>
          Total Qty: <strong className="font-mono tabular-nums">{totalQty.toLocaleString('id-ID')} keping</strong>
        </span>
        <GoldEntityBadge>Total Berat: {totalWeight.toLocaleString('id-ID')} gram</GoldEntityBadge>
      </div>
    </div>
  );
}
