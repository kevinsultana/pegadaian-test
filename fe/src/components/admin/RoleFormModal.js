'use client';

import React from 'react';
import { Modal } from '@/components/ui';
import { AlertCircle, Check, CheckSquare, FileText, Loader2, Square } from 'lucide-react';
import { CATEGORY_META, MENU_ICONS, hasMenuPermission } from './roleMeta';

export default function RoleFormModal({
  isOpen,
  onClose,
  isEditMode,
  formData,
  setFormData,
  formError,
  submitting,
  onSubmit,
  permissions,
  categorizedPermissions,
  modalActiveCategory,
  setModalActiveCategory,
  onTogglePermission,
  onToggleCategory,
  onToggleAllPermissions,
}) {
  const totalMenus = permissions.length;
  const selectedMenuCount = permissions.filter((p) =>
    hasMenuPermission(formData.permissions, p)
  ).length;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditMode ? `Pengaturan Hak Akses: ${formData.name}` : 'Buat Peran RBAC Baru'}
      subtitle="Tentukan modul & menu operasional yang dapat diakses oleh pemegang peran ini."
      size="lg"
      footer={
        <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="text-xs text-slate-600 tabular-nums">
            Total menu aktif:{' '}
            <strong className="font-mono text-[#006838]">
              {selectedMenuCount} / {totalMenus}
            </strong>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 sm:h-9 px-4 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-md text-xs font-medium transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              form="role-form"
              disabled={submitting}
              className="h-10 sm:h-9 px-4 bg-[#006838] hover:bg-[#00522c] text-white font-semibold rounded-md text-xs transition-colors inline-flex items-center gap-2 disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isEditMode ? 'Simpan Konfigurasi' : 'Daftarkan Peran'}</span>
            </button>
          </div>
        </div>
      }
    >
      {formError && (
        <div className="mb-3.5 p-3 bg-rose-50 border border-rose-200 rounded-md text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      <form id="role-form" onSubmit={onSubmit} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-md border border-[#e2e5e9]">
          <div>
            <label className="block text-slate-700 font-medium mb-1">Kode Peran</label>
            <input
              type="text"
              required
              disabled={isEditMode}
              value={formData.code}
              onChange={(e) =>
                setFormData({
                  ...formData,
                  code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
                })
              }
              placeholder="Contoh: VAULT_OPERATOR"
              className="w-full h-10 sm:h-9 px-3 bg-white border border-slate-300 rounded-md text-slate-900 font-mono uppercase focus:outline-none focus:border-[#006838] disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>

          <div>
            <label className="block text-slate-700 font-medium mb-1">Nama Peran</label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="Contoh: Petugas Vault"
              className="w-full h-10 sm:h-9 px-3 bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#006838]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-slate-700 font-medium mb-1">Keterangan Wewenang</label>
            <input
              type="text"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Jelaskan ruang lingkup tugas peran ini..."
              className="w-full h-10 sm:h-9 px-3 bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#006838]"
            />
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[#e2e5e9]">
            <div className="text-slate-900 font-semibold text-xs">
              Pilihan Hak Akses Menu ({selectedMenuCount}/{totalMenus} aktif)
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleAllPermissions}
                className="h-8 px-2.5 text-[11px] font-medium text-[#006838] bg-[#edf7f1] hover:bg-[#dff1e6] rounded border border-[#b8dfc8] inline-flex items-center gap-1"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>Pilih Semua</span>
              </button>
              <button
                type="button"
                onClick={() => setFormData((prev) => ({ ...prev, permissions: [] }))}
                className="h-8 px-2.5 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded border border-slate-200 inline-flex items-center gap-1"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Kosongkan</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md border border-[#e2e5e9] overflow-x-auto">
            {['HO', 'OUTLET', 'ADMIN', 'AUDIT'].map((catKey) => {
              const meta = CATEGORY_META[catKey];
              const catPerms = categorizedPermissions[catKey] || [];
              const selectedCount = catPerms.filter((p) =>
                hasMenuPermission(formData.permissions, p)
              ).length;
              const Icon = meta.icon;

              return (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => setModalActiveCategory(catKey)}
                  className={`flex-1 min-w-[125px] h-9 flex items-center justify-between px-2.5 rounded text-xs font-medium transition-colors ${
                    modalActiveCategory === catKey
                      ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{meta.short}</span>
                  </span>
                  <span
                    className={`ml-1 text-[10px] font-mono px-1.5 py-0.5 rounded tabular-nums ${
                      selectedCount > 0
                        ? 'bg-[#edf7f1] text-[#006838] font-semibold'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {selectedCount}/{catPerms.length}
                  </span>
                </button>
              );
            })}
          </div>

          {['HO', 'OUTLET', 'ADMIN', 'AUDIT'].map((catKey) => {
            if (modalActiveCategory !== catKey) return null;
            const meta = CATEGORY_META[catKey];
            const catPerms = categorizedPermissions[catKey] || [];

            return (
              <div key={catKey} className="bg-slate-50 border border-[#e2e5e9] rounded-md p-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200">
                  <div>
                    <div className="font-semibold text-slate-900 text-xs">{meta.title}</div>
                    <div className="text-[11px] text-slate-500">{meta.desc}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleCategory(catKey, true)}
                      className="h-8 px-2.5 text-[11px] font-medium text-[#006838] bg-white hover:bg-slate-50 rounded border border-[#b8dfc8]"
                    >
                      Pilih Kategori
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleCategory(catKey, false)}
                      className="h-8 px-2.5 text-[11px] font-medium text-slate-600 bg-white hover:bg-slate-50 rounded border border-slate-300"
                    >
                      Bersihkan
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-0.5">
                  {catPerms.map((p) => {
                    const isChecked = hasMenuPermission(formData.permissions, p);
                    const MenuIcon = MENU_ICONS[p.key] || FileText;

                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => onTogglePermission(p.key, p.legacyKey)}
                        className={`p-2.5 rounded-md border text-left transition-colors flex items-start gap-2.5 ${
                          isChecked
                            ? 'bg-white border-[#006838] ring-1 ring-[#006838]'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <div
                          className={`w-4 h-4 rounded flex items-center justify-center shrink-0 mt-0.5 ${
                            isChecked
                              ? 'bg-[#006838] text-white'
                              : 'border border-slate-300 bg-white text-transparent'
                          }`}
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-xs text-slate-900 truncate">
                              <MenuIcon
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isChecked ? 'text-[#006838]' : 'text-slate-400'
                                }`}
                              />
                              <span className="truncate">{p.name}</span>
                            </span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                              {p.path}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                            {p.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </form>
    </Modal>
  );
}
