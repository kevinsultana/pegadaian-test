'use client';

import React from 'react';
import Link from 'next/link';

const TONE_STYLES = {
  default: 'border-[#e2e5e9] bg-white',
  green: 'border-[#b8dfc8] bg-[#edf7f1]/40',
  // Khusus metrik entitas emas (valuasi emas, gramatur, keping emas)
  gold: 'border-[#ead7a7] bg-[#fef9ec]/60',
  warn: 'border-amber-200 bg-amber-50/40',
  danger: 'border-rose-200 bg-rose-50/40',
};

const VALUE_STYLES = {
  default: 'text-slate-900',
  green: 'text-[#006838]',
  gold: 'text-[#7c530e]',
  warn: 'text-amber-800',
  danger: 'text-rose-700',
};

/**
 * High-density KPI card for operational dashboards and summary strips.
 */
export default function StatCard({
  label,
  value,
  subtext,
  tone = 'default',
  icon: Icon,
  href,
  loading = false,
}) {
  const content = (
    <div
      className={`rounded-md border px-4 py-3.5 transition-colors ${TONE_STYLES[tone] || TONE_STYLES.default} ${
        href ? 'hover:border-slate-300' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
          {label}
        </span>
        {Icon && (
          <Icon
            className={`w-4 h-4 shrink-0 ${
              tone === 'gold'
                ? 'text-[#9a6b16]'
                : tone === 'green'
                  ? 'text-[#006838]'
                  : tone === 'danger'
                    ? 'text-rose-600'
                    : 'text-slate-400'
            }`}
          />
        )}
      </div>

      {loading ? (
        <div className="h-7 w-24 bg-slate-200/80 rounded animate-pulse mt-1.5" />
      ) : (
        <div className={`text-xl font-semibold mt-1 tabular-nums ${VALUE_STYLES[tone] || VALUE_STYLES.default}`}>
          {value}
        </div>
      )}

      {subtext && (
        <div className="text-xs text-slate-500 mt-1 tabular-nums truncate">
          {subtext}
        </div>
      )}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block focus:outline-none focus:ring-2 focus:ring-[#006838]/30 rounded-md">
        {content}
      </Link>
    );
  }

  return content;
}
