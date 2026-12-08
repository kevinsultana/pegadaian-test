'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';

export default function ActionButton({
  type = 'button',
  loading = false,
  loadingText = null,
  disabled = false,
  icon = null,
  className = '',
  children,
  ...rest
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading}
      className={`inline-flex items-center justify-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : icon}
      <span>{loading && loadingText ? loadingText : children}</span>
    </button>
  );
}
