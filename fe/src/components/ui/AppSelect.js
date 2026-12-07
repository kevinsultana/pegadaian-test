'use client';

import React, { useId } from 'react';
import Select from 'react-select';

export default function AppSelect({
  options = [],
  value,
  onValueChange,
  isMulti = false,
  isClearable = false,
  isSearchable = true,
  isDisabled = false,
  placeholder = '-- Pilih --',
  noOptionsMessage = () => 'Tidak ada pilihan',
  className = '',
  menuPlacement = 'auto',
}) {
  const instanceId = useId();

  const selectedOption = isMulti
    ? options.filter((opt) => Array.isArray(value) && value.includes(opt.value))
    : options.find((opt) => opt.value === value) ?? null;

  const handleChange = (selected) => {
    if (isMulti) {
      onValueChange?.(Array.isArray(selected) ? selected.map((s) => s.value) : []);
    } else {
      onValueChange?.(selected ? selected.value : '');
    }
  };

  return (
    <Select
      instanceId={instanceId}
      options={options}
      value={selectedOption}
      onChange={handleChange}
      isMulti={isMulti}
      isClearable={isClearable}
      isSearchable={isSearchable}
      isDisabled={isDisabled}
      placeholder={placeholder}
      noOptionsMessage={noOptionsMessage}
      menuPlacement={menuPlacement}
      menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
      className={`text-xs ${className}`}
      styles={{
        control: (base, state) => ({
          ...base,
          minHeight: '36px',
          borderRadius: '0.75rem',
          borderColor: state.isFocused ? '#047857' : '#e2e8f0',
          boxShadow: state.isFocused ? '0 0 0 2px rgba(4, 120, 87, 0.15)' : 'none',
          backgroundColor: state.isDisabled ? '#f1f5f9' : '#ffffff',
          '&:hover': {
            borderColor: state.isFocused ? '#047857' : '#cbd5e1',
          },
          fontSize: '0.75rem',
          lineHeight: '1rem',
        }),
        valueContainer: (base) => ({
          ...base,
          padding: '2px 10px',
          gap: '4px',
        }),
        input: (base) => ({
          ...base,
          margin: 0,
          padding: 0,
          color: '#0f172a',
        }),
        singleValue: (base) => ({
          ...base,
          color: '#0f172a',
          fontWeight: 500,
        }),
        placeholder: (base) => ({
          ...base,
          color: '#94a3b8',
        }),
        multiValue: (base) => ({
          ...base,
          backgroundColor: '#ecfdf5',
          borderRadius: '0.5rem',
          border: '1px solid #a7f3d0',
        }),
        multiValueLabel: (base) => ({
          ...base,
          color: '#065f46',
          fontWeight: 600,
          fontSize: '0.7rem',
        }),
        multiValueRemove: (base) => ({
          ...base,
          color: '#047857',
          '&:hover': {
            backgroundColor: '#d1fae5',
            color: '#064e3b',
          },
        }),
        option: (base, state) => ({
          ...base,
          fontSize: '0.75rem',
          backgroundColor: state.isSelected
            ? '#047857'
            : state.isFocused
              ? '#ecfdf5'
              : '#ffffff',
          color: state.isSelected ? '#ffffff' : '#0f172a',
          cursor: 'pointer',
        }),
        menu: (base) => ({
          ...base,
          borderRadius: '0.75rem',
          overflow: 'hidden',
          boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.15)',
          border: '1px solid #e2e8f0',
          zIndex: 60,
        }),
        menuPortal: (base) => ({
          ...base,
          zIndex: 9999,
        }),
        indicatorSeparator: () => ({ display: 'none' }),
        dropdownIndicator: (base) => ({
          ...base,
          padding: '4px 6px',
          color: '#64748b',
        }),
        clearIndicator: (base) => ({
          ...base,
          padding: '4px 4px',
          color: '#64748b',
        }),
      }}
    />
  );
}
