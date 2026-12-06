'use client';

import React, { useEffect, useState } from 'react';

function formatNumberId(val, allowDecimal) {
  if (val === '' || val === null || val === undefined) return '';
  const num = typeof val === 'number' ? val : Number(String(val).replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(num)) return '';
  if (!allowDecimal) {
    return Math.trunc(num).toLocaleString('id-ID');
  }
  const [intPart, decPart] = String(num).split('.');
  const formattedInt = Number(intPart || 0).toLocaleString('id-ID');
  return decPart !== undefined ? `${formattedInt},${decPart}` : formattedInt;
}

export default function NumericInput({
  value,
  onValueChange,
  allowDecimal = false,
  min,
  max,
  placeholder,
  className = '',
  required = false,
  disabled = false,
  ...rest
}) {
  const [display, setDisplay] = useState(() => formatNumberId(value, allowDecimal));

  useEffect(() => {
    const currentParsed =
      display === ''
        ? ''
        : Number(display.replace(/\./g, '').replace(',', '.'));
    const propParsed =
      value === '' || value === null || value === undefined
        ? ''
        : Number(value);

    // Avoid overwriting user's in-progress decimal typing like "1.000," or "1.000,0"
    if (allowDecimal && (display.endsWith(',') || /,\d*0$/.test(display))) {
      if (currentParsed === propParsed) return;
    }

    if (currentParsed !== propParsed) {
      setDisplay(formatNumberId(value, allowDecimal));
    }
  }, [value, allowDecimal]);

  const handleKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const allowedKeys = [
      'Backspace',
      'Delete',
      'Tab',
      'Escape',
      'Enter',
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Home',
      'End',
    ];
    if (allowedKeys.includes(e.key)) return;
    if (/^[0-9]$/.test(e.key)) return;
    if (allowDecimal && e.key === ',' && !display.includes(',')) return;
    e.preventDefault();
  };

  const handleChange = (e) => {
    const raw = e.target.value;

    if (!allowDecimal) {
      const digitsOnly = raw.replace(/\D/g, '');
      if (digitsOnly === '') {
        setDisplay('');
        onValueChange?.('');
        return;
      }
      let num = Number(digitsOnly);
      if (max !== undefined && num > max) num = max;
      setDisplay(num.toLocaleString('id-ID'));
      onValueChange?.(num);
      return;
    }

    // Decimal mode (id-ID: '.' thousand, ',' decimal)
    const cleaned = raw.replace(/[^0-9,]/g, '');
    const commaIdx = cleaned.indexOf(',');
    const normalizedStr =
      commaIdx === -1
        ? cleaned
        : `${cleaned.slice(0, commaIdx)},${cleaned.slice(commaIdx + 1).replace(/,/g, '')}`;

    if (normalizedStr === '' || normalizedStr === ',') {
      setDisplay(normalizedStr === ',' ? '0,' : '');
      onValueChange?.(normalizedStr === ',' ? 0 : '');
      return;
    }

    const [intRaw, decRaw] = normalizedStr.split(',');
    const intNum = intRaw ? Number(intRaw) : 0;
    const formattedInt = intNum.toLocaleString('id-ID');
    const nextDisplay = decRaw !== undefined ? `${formattedInt},${decRaw}` : formattedInt;
    setDisplay(nextDisplay);

    const parsed = Number(`${intNum}.${decRaw ?? ''}`);
    if (Number.isFinite(parsed)) {
      const clamped = max !== undefined && parsed > max ? max : parsed;
      onValueChange?.(clamped);
    }
  };

  const handleBlur = () => {
    if (display === '') {
      if (min !== undefined && required) {
        setDisplay(formatNumberId(min, allowDecimal));
        onValueChange?.(min);
      }
      return;
    }
    let num = Number(display.replace(/\./g, '').replace(',', '.'));
    if (!Number.isFinite(num)) {
      setDisplay('');
      onValueChange?.('');
      return;
    }
    if (min !== undefined && num < min) num = min;
    if (max !== undefined && num > max) num = max;
    setDisplay(formatNumberId(num, allowDecimal));
    onValueChange?.(num);
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      value={display}
      onKeyDown={handleKeyDown}
      onChange={handleChange}
      onBlur={handleBlur}
      placeholder={placeholder}
      required={required}
      disabled={disabled}
      className={className}
    />
  );
}
