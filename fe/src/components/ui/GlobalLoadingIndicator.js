'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getLoadingSnapshot, subscribeLoading, setRoutePending } from '@/lib/loadingTracker';

export default function GlobalLoadingIndicator() {
  const [status, setStatus] = useState(getLoadingSnapshot);
  const pathname = usePathname();

  useEffect(() => {
    return subscribeLoading(setStatus);
  }, []);

  useEffect(() => {
    setRoutePending(false);
  }, [pathname]);

  return (
    <>
      {status.isLoading && (
        <div
          aria-hidden="true"
          className="fixed top-0 left-0 right-0 z-[70] h-1 bg-emerald-100/90 overflow-hidden pointer-events-none print:hidden"
        >
          <div className="h-full w-1/3 bg-gradient-to-r from-emerald-500 via-emerald-700 to-emerald-500 animate-wms-progress rounded-r-full" />
        </div>
      )}

      {status.isMutating && (
        <div
          role="status"
          aria-live="polite"
          aria-busy="true"
          className="fixed inset-0 z-[65] bg-slate-900/20 backdrop-blur-[1.5px] flex items-center justify-center p-4 cursor-wait print:hidden"
        >
          <div className="bg-white border border-slate-200 shadow-xl rounded-2xl px-5 py-4 flex items-center gap-3.5 max-w-xs w-full">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <Loader2 className="w-5 h-5 text-emerald-700 animate-spin" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 truncate">
                {status.activeLabel || 'Sedang memproses...'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Mohon tunggu hingga proses selesai.
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
