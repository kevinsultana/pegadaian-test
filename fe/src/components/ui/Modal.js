'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';

const SIZE_CLASSES = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-3xl',
  xl: 'max-w-5xl',
  'fullscreen-mobile': 'max-w-2xl h-full sm:h-auto sm:max-h-[90vh] rounded-none sm:rounded-lg',
};

export default function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  size = 'md',
  children,
  footer,
  closeOnBackdrop = true,
}) {
  useEffect(() => {
    if (!isOpen) return undefined;

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isFullMobile = size === 'fullscreen-mobile';

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 ${
        isFullMobile ? 'p-0 sm:p-4' : 'p-3 sm:p-4'
      }`}
      onClick={() => {
        if (closeOnBackdrop) onClose?.();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full bg-white border border-slate-200 shadow-xl flex flex-col overflow-hidden ${
          isFullMobile ? SIZE_CLASSES['fullscreen-mobile'] : `${SIZE_CLASSES[size] || SIZE_CLASSES.md} max-h-[90vh] rounded-lg`
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#e2e5e9] flex items-start justify-between gap-3 shrink-0 bg-white">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-slate-900 truncate">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="w-10 h-10 sm:w-8 sm:h-8 -mr-1.5 -mt-1 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4">{children}</div>

        {footer && (
          <div className="px-4 sm:px-5 py-3 border-t border-[#e2e5e9] bg-slate-50 flex flex-wrap items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
