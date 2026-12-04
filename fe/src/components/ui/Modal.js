'use client';

import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

const SIZE_CLASSES = {
  sm: 'w-full sm:w-[28rem] max-w-md',
  md: 'w-full sm:w-[36rem] max-w-xl',
  lg: 'w-full sm:w-[48rem] max-w-3xl',
  xl: 'w-full sm:w-[64rem] max-w-5xl',
  'fullscreen-mobile':
    'w-full h-dvh sm:h-auto sm:w-[42rem] max-w-2xl sm:max-h-[90dvh] rounded-none sm:rounded-md',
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
  const dialogRef = useRef(null);
  const pressedOutsideRef = useRef(false);
  const titleId = useId();
  const isFullMobile = size === 'fullscreen-mobile';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }

    return () => {
      if (dialog.open) {
        dialog.close();
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const isOutsideRect = (e, el) => {
    const r = el.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      onPointerDown={(e) => {
        if (!closeOnBackdrop || !dialogRef.current) return;
        pressedOutsideRef.current = isOutsideRect(e, dialogRef.current);
      }}
      onPointerUp={(e) => {
        if (!closeOnBackdrop || !dialogRef.current) return;
        if (pressedOutsideRef.current && isOutsideRect(e, dialogRef.current)) {
          onClose?.();
        }
        pressedOutsideRef.current = false;
      }}
      className={SIZE_CLASSES[size] || SIZE_CLASSES.md}
    >
      <div
        className={`w-full bg-white border border-[#e2e5e9] shadow-xl flex flex-col overflow-hidden ${
          isFullMobile ? 'h-full sm:max-h-[90dvh] rounded-none sm:rounded-md' : 'max-h-[90dvh] rounded-md'
        }`}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#e2e5e9] flex items-start justify-between gap-3 shrink-0 bg-white">
          <div className="min-w-0">
            <h1 id={titleId} className="text-sm sm:text-base font-semibold text-slate-900">
              {title}
            </h1>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="min-w-[40px] min-h-[40px] sm:min-w-[32px] sm:min-h-[32px] -mr-1.5 -mt-1 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto scroll-stable px-4 sm:px-5 py-4">{children}</div>

        {footer && (
          <div className="px-4 sm:px-5 py-3 border-t border-[#e2e5e9] bg-slate-50 flex flex-wrap items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </dialog>
  );
}
