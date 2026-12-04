'use client';

import React, { useId } from 'react';

export default function FormField({
  id: customId,
  label,
  required = false,
  hint,
  error,
  className = '',
  children,
}) {
  const autoId = useId();
  const childId = React.isValidElement(children) ? children.props.id : undefined;
  const fieldId = customId || childId || autoId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  const enhancedChild = React.isValidElement(children)
    ? React.cloneElement(children, {
        id: fieldId,
        'aria-describedby': children.props['aria-describedby'] || describedBy,
        'aria-invalid': error ? 'true' : children.props['aria-invalid'],
      })
    : children;

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {label && (
        <label htmlFor={fieldId} className="text-xs font-medium text-slate-700">
          {label}
          {required && (
            <span aria-hidden="true" className="text-rose-600 ml-0.5">
              *
            </span>
          )}
        </label>
      )}
      {enhancedChild}
      {hint && (
        <p id={hintId} className="text-[11px] text-slate-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-[11px] font-medium text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}
