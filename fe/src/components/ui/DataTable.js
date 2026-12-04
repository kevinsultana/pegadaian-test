'use client';

import React from 'react';
import EmptyState from './EmptyState';

export default function DataTable({
  columns = [],
  rows = [],
  rowKey = 'id',
  loading = false,
  onRowClick,
  emptyState,
}) {
  const getKey = (row, idx) => {
    if (typeof rowKey === 'function') return rowKey(row, idx);
    return row?.[rowKey] ?? idx;
  };

  const resolveAlign = (col) => {
    if (col.align) return col.align;
    if (col.className?.includes('text-right')) return 'right';
    if (col.className?.includes('text-center')) return 'center';
    return 'left';
  };

  const alignClass = (align) => {
    if (align === 'right') return 'text-right';
    if (align === 'center') return 'text-center';
    return 'text-left';
  };

  return (
    <div className="bg-white border border-[#e2e5e9] rounded-md overflow-hidden">
      <div className="overflow-x-auto scroll-stable">
        <table className="w-full text-left border-collapse">
          <thead className="bg-slate-50 border-b border-[#e2e5e9]">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`px-3.5 py-2.5 text-[11px] font-semibold text-slate-600 uppercase tracking-wide whitespace-nowrap ${alignClass(
                    resolveAlign(col)
                  )} ${col.headerClassName || ''}`}
                >
                  {col.label ?? col.header ?? ''}
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 text-xs sm:text-[13px]">
            {loading ? (
              Array.from({ length: 5 }).map((_, rIdx) => (
                <tr key={`skel-${rIdx}`}>
                  {columns.map((col) => (
                    <td key={col.key} className="px-3.5 py-3">
                      <div className="h-4 bg-slate-100 rounded animate-pulse w-4/5" />
                    </td>
                  ))}
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length}>{emptyState || <EmptyState />}</td>
              </tr>
            ) : (
              rows.map((row, idx) => (
                <tr
                  key={getKey(row, idx)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`transition-colors ${
                    onRowClick ? 'cursor-pointer hover:bg-slate-50/90' : 'hover:bg-slate-50/60'
                  }`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-3.5 py-2.5 text-slate-700 align-middle ${alignClass(
                        resolveAlign(col)
                      )} ${col.className || ''}`}
                    >
                      {col.render ? col.render(row, idx) : row?.[col.key] ?? '-'}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
