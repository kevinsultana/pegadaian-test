'use client';

import React from 'react';
import { Inbox } from 'lucide-react';

export default function EmptyState({
  title = 'Tidak ada data',
  description = 'Belum ada catatan yang sesuai dengan filter atau pencarian saat ini.',
  icon: Icon = Inbox,
  action,
}) {
  return (
    <div className="py-10 px-4 text-center flex flex-col items-center justify-center">
      <div className="w-10 h-10 rounded-md border border-[#e2e5e9] bg-slate-50 flex items-center justify-center text-slate-400 mb-3">
        <Icon className="w-5 h-5" />
      </div>
      <p className="text-sm font-medium text-slate-800">{title}</p>
      {description && <p className="text-xs text-slate-500 mt-1 max-w-md">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
