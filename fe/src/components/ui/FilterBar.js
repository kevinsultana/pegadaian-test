'use client';

import React from 'react';
import { Search, X } from 'lucide-react';

export default function FilterBar({
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Cari data...',
  children,
  rightActions,
}) {
  return (
    <div className="bg-white border border-[#e2e5e9] rounded-md p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
        {onSearchChange && (
          <search className="relative flex-1 min-w-0 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label={searchPlaceholder}
              value={searchValue}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full min-h-[40px] sm:min-h-[36px] pl-9 pr-8 py-1.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder-slate-400 [&::-webkit-search-cancel-button]:appearance-none focus:outline-none focus:border-[#006838] focus:ring-2 focus:ring-[#006838]/15"
            />
            {searchValue && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Bersihkan pencarian"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </search>
        )}
        {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
      </div>

      {rightActions && <div className="flex flex-wrap items-center gap-2 shrink-0">{rightActions}</div>}
    </div>
  );
}
