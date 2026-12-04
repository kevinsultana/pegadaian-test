'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { PageHeader, StatCard, FilterBar, EmptyState } from '@/components/ui';
import RoleMatrixTable from '@/components/admin/RoleMatrixTable';
import RoleFormModal from '@/components/admin/RoleFormModal';
import {
  getRoleMenuStats,
  hasMenuPermission,
  mapPermissionCategory,
} from '@/components/admin/roleMeta';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { showToast, confirmAction, alertSuccess, alertError } from '@/lib/alerts';
import {
  KeyRound,
  Plus,
  Shield,
  ShieldCheck,
  Loader2,
  Edit2,
  Trash2,
  Users,
  Lock,
  Building2,
  Radio,
  FileText,
  LayoutGrid,
  Table as TableIcon,
} from 'lucide-react';

export default function MasterRolesPage() {
  const { user } = useAuth();
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState('CARDS');
  const [activeTabCategory, setActiveTabCategory] = useState('ALL');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [selectedRoleId, setSelectedRoleId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [formError, setFormError] = useState('');
  const [modalActiveCategory, setModalActiveCategory] = useState('HO');

  const [formData, setFormData] = useState({
    code: '',
    name: '',
    description: '',
    permissions: [],
  });

  const reloadData = useCallback(async () => {
    try {
      const [roleRes, permRes] = await Promise.all([
        apiRequest('/master/roles'),
        apiRequest('/master/roles/permissions'),
      ]);
      setRoles(roleRes.data?.roles || []);
      setPermissions(permRes.data || []);
    } catch (err) {
      console.error(err);
      showToast.error('Gagal mengambil data peran');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const [roleRes, permRes] = await Promise.all([
          apiRequest('/master/roles'),
          apiRequest('/master/roles/permissions'),
        ]);
        if (!active) return;
        setRoles(roleRes.data?.roles || []);
        setPermissions(permRes.data || []);
      } catch (err) {
        console.error(err);
        if (active) showToast.error('Gagal mengambil data peran');
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  const categorizedPermissions = useMemo(() => {
    const groups = { HO: [], OUTLET: [], ADMIN: [], AUDIT: [] };
    permissions.forEach((p) => {
      const cat = mapPermissionCategory(p);
      groups[cat].push(p);
    });
    return groups;
  }, [permissions]);

  const totalMenus = permissions.length;
  const hoTotal = categorizedPermissions.HO.length;
  const outletTotal = categorizedPermissions.OUTLET.length;
  const adminTotal = categorizedPermissions.ADMIN.length;
  const auditTotal = categorizedPermissions.AUDIT.length;

  const openCreateModal = () => {
    setIsEditMode(false);
    setSelectedRoleId(null);
    setFormData({
      code: '',
      name: '',
      description: '',
      permissions: ['MENU_HO_DASHBOARD'],
    });
    setFormError('');
    setModalActiveCategory('HO');
    setIsModalOpen(true);
  };

  const openEditModal = (r) => {
    setIsEditMode(true);
    setSelectedRoleId(r.id);
    const rolePerms = Array.isArray(r.permissions) ? r.permissions : [];
    setFormData({
      code: r.code,
      name: r.name,
      description: r.description || '',
      permissions: rolePerms,
    });
    setFormError('');
    const hoCount = rolePerms.filter((k) => k.includes('HO')).length;
    const outletCount = rolePerms.filter((k) => k.includes('OUTLET')).length;
    setModalActiveCategory(outletCount > hoCount ? 'OUTLET' : 'HO');
    setIsModalOpen(true);
  };

  const togglePermission = (permKey, legacyKey) => {
    setFormData((prev) => {
      const isChecked =
        prev.permissions.includes(permKey) ||
        (legacyKey && prev.permissions.includes(legacyKey));
      let nextPerms = [...prev.permissions];

      if (isChecked) {
        nextPerms = nextPerms.filter((k) => k !== permKey && k !== legacyKey);
      } else {
        nextPerms.push(permKey);
        if (legacyKey && !nextPerms.includes(legacyKey)) nextPerms.push(legacyKey);
      }

      return { ...prev, permissions: nextPerms };
    });
  };

  const toggleCategory = (catKey, forceState) => {
    const catPerms = categorizedPermissions[catKey] || [];
    const catKeys = catPerms.flatMap((p) => [p.key, p.legacyKey].filter(Boolean));

    setFormData((prev) => {
      const allSelected = catPerms.every((p) => hasMenuPermission(prev.permissions, p));
      const shouldSelect = forceState !== undefined ? forceState : !allSelected;

      let nextPerms = [...prev.permissions];
      if (shouldSelect) {
        catKeys.forEach((k) => {
          if (!nextPerms.includes(k)) nextPerms.push(k);
        });
      } else {
        nextPerms = nextPerms.filter((k) => !catKeys.includes(k));
      }

      return { ...prev, permissions: nextPerms };
    });
  };

  const toggleAllPermissions = () => {
    const allMenuKeys = permissions.flatMap((p) => [p.key, p.legacyKey].filter(Boolean));
    const allSelected = permissions.every((p) => hasMenuPermission(formData.permissions, p));
    setFormData((prev) => ({ ...prev, permissions: allSelected ? [] : allMenuKeys }));
  };

  const handleDeleteRole = async (r) => {
    if (r.isSystem || r.code === 'SUPER_ADMIN') {
      alertError('Ditolak', `Peran bawaan sistem "${r.name}" tidak dapat dihapus.`);
      return;
    }

    if (r.userCount > 0) {
      alertError(
        'Peran Masih Digunakan',
        `Peran "${r.name}" masih digunakan oleh ${r.userCount} akun pengguna.`
      );
      return;
    }

    const isConfirmed = await confirmAction(
      'Hapus Peran Pengguna?',
      `Definisi peran "${r.name}" (${r.code}) akan dihapus permanen.`,
      'Hapus Peran'
    );

    if (!isConfirmed) return;

    setDeletingId(r.id);
    const toastId = showToast.loading(`Menghapus peran ${r.name}...`);

    try {
      await apiRequest(`/master/roles/${r.id}`, { method: 'DELETE' });
      showToast.dismiss(toastId);
      showToast.success(`Peran ${r.name} berhasil dihapus.`);
      alertSuccess('Berhasil', `Peran ${r.name} telah dihapus.`);
      reloadData();
    } catch (err) {
      showToast.dismiss(toastId);
      const errMsg = err.message || 'Gagal menghapus peran';
      showToast.error(errMsg);
      alertError('Gagal Menghapus', errMsg);
    } finally {
      setDeletingId(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (formData.permissions.length === 0) {
      setFormError('Pilih minimal 1 menu akses untuk peran ini.');
      return;
    }

    const selectedMenuCount = permissions.filter((p) =>
      hasMenuPermission(formData.permissions, p)
    ).length;

    const isConfirmed = await confirmAction(
      isEditMode ? 'Simpan Perubahan Peran?' : 'Buat Peran Baru?',
      `Peran "${formData.name}" akan memiliki akses ke ${selectedMenuCount} menu sistem.`,
      isEditMode ? 'Simpan Perubahan' : 'Daftarkan Peran'
    );

    if (!isConfirmed) return;

    setSubmitting(true);
    const toastId = showToast.loading(
      isEditMode ? 'Menyimpan konfigurasi hak akses...' : 'Mendaftarkan peran baru...'
    );

    try {
      if (isEditMode) {
        await apiRequest(`/master/roles/${selectedRoleId}`, {
          method: 'PUT',
          body: JSON.stringify(formData),
        });
        showToast.dismiss(toastId);
        showToast.success(`Hak akses peran ${formData.name} berhasil diperbarui.`);
        alertSuccess('Berhasil', `Konfigurasi menu untuk "${formData.name}" telah disimpan.`);
      } else {
        await apiRequest('/master/roles', {
          method: 'POST',
          body: JSON.stringify(formData),
        });
        showToast.dismiss(toastId);
        showToast.success(`Peran ${formData.name} berhasil dibuat.`);
        alertSuccess('Berhasil', `Peran baru "${formData.name}" (${formData.code}) telah aktif.`);
      }
      setIsModalOpen(false);
      reloadData();
    } catch (err) {
      showToast.dismiss(toastId);
      const errMsg = err.message || 'Gagal menyimpan data peran';
      setFormError(errMsg);
      showToast.error(errMsg);
      alertError('Gagal Menyimpan', errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredRoles = roles.filter((r) => {
    const q = search.toLowerCase().trim();
    const matchText =
      !q ||
      r.name.toLowerCase().includes(q) ||
      r.code.toLowerCase().includes(q) ||
      (r.description && r.description.toLowerCase().includes(q));

    if (!matchText) return false;
    if (activeTabCategory === 'ALL') return true;
    const stats = getRoleMenuStats(r.permissions, categorizedPermissions);
    if (activeTabCategory === 'HO') return stats.ho > 0;
    if (activeTabCategory === 'OUTLET') return stats.outlet > 0;
    if (activeTabCategory === 'ADMIN') return stats.admin > 0;
    if (activeTabCategory === 'AUDIT') return stats.audit > 0;
    return true;
  });

  if (user && user.role !== 'SUPER_ADMIN') {
    return (
      <DashboardLayout>
        <div className="bg-white border border-[#e2e5e9] rounded-md my-6">
          <EmptyState
            title="Akses Terbatas"
            description="Modul Master Peran & Hak Akses hanya dapat diakses oleh Super Administrator."
            icon={Lock}
          />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <PageHeader
          title="Master Peran &amp; Hak Akses Menu"
          subtitle="Konfigurasi izin akses dinamis untuk seluruh modul operasional Vault, Hub, Kontrol, dan Audit."
          meta={
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 font-mono tabular-nums">
              {roles.length} peran
            </span>
          }
          actions={
            <>
              <div className="bg-slate-100 p-0.5 rounded-md flex items-center border border-[#e2e5e9]">
                <button
                  type="button"
                  onClick={() => setViewMode('CARDS')}
                  className={`h-9 sm:h-8 flex items-center gap-1.5 px-2.5 rounded text-xs font-medium transition-colors ${
                    viewMode === 'CARDS'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Kartu</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('MATRIX')}
                  className={`h-9 sm:h-8 flex items-center gap-1.5 px-2.5 rounded text-xs font-medium transition-colors ${
                    viewMode === 'MATRIX'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <TableIcon className="w-3.5 h-3.5" />
                  <span>Matriks</span>
                </button>
              </div>

              <button
                type="button"
                onClick={openCreateModal}
                className="h-10 sm:h-9 px-3.5 bg-[#006838] hover:bg-[#00522c] text-white font-semibold rounded-md text-xs inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Peran</span>
              </button>
            </>
          }
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard label="Vault Pusat (10)" value={`${hoTotal} Menu`} subtext="Inbound, QC, Lemari & Transfer" icon={Building2} loading={loading} />
          <StatCard label="Hub Cabang (20+)" value={`${outletTotal} Menu`} subtext="RFID, Retur & Layanan" icon={Radio} loading={loading} />
          <StatCard label="Kontrol & Admin" value={`${adminTotal} Menu`} subtext="WO, Opname, Finance & Master" icon={ShieldCheck} loading={loading} />
          <StatCard label="Pengawasan" value={`${auditTotal} Menu`} subtext="Audit Trail Sistem" icon={FileText} loading={loading} />
        </div>

        <FilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari nama peran atau kode (misal: KEPALA_VAULT)..."
          rightActions={
            <div className="flex items-center gap-1 overflow-x-auto">
              {[
                { key: 'ALL', label: `Semua (${roles.length})` },
                { key: 'HO', label: 'Akses Vault' },
                { key: 'OUTLET', label: 'Akses Hub' },
                { key: 'ADMIN', label: 'Kontrol/Admin' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTabCategory(tab.key)}
                  className={`h-9 sm:h-8 px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    activeTabCategory === tab.key
                      ? 'bg-[#006838] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          }
        />

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-56 bg-white border border-[#e2e5e9] rounded-md animate-pulse" />
            ))}
          </div>
        ) : filteredRoles.length === 0 ? (
          <div className="bg-white border border-[#e2e5e9] rounded-md">
            <EmptyState
              title="Peran tidak ditemukan"
              description={`Tidak ada peran yang cocok dengan pencarian "${search}".`}
              icon={KeyRound}
            />
          </div>
        ) : viewMode === 'MATRIX' ? (
          <RoleMatrixTable
            roles={filteredRoles}
            categorizedPermissions={categorizedPermissions}
            totalMenus={totalMenus}
            onEditRole={openEditModal}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredRoles.map((r) => {
              const stats = getRoleMenuStats(r.permissions, categorizedPermissions);
              const isSuper = r.code === 'SUPER_ADMIN';

              return (
                <div
                  key={r.id}
                  className={`p-4 rounded-md border bg-white flex flex-col justify-between transition-colors ${
                    isSuper ? 'border-[#006838]' : 'border-[#e2e5e9] hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="w-8 h-8 rounded border border-[#e2e5e9] bg-slate-50 flex items-center justify-center shrink-0">
                        {isSuper ? (
                          <ShieldCheck className="w-4 h-4 text-[#006838]" />
                        ) : (
                          <Shield className="w-4 h-4 text-slate-600" />
                        )}
                      </div>
                      <span
                        className={`text-[10px] font-medium px-2 py-0.5 rounded border ${
                          r.isSystem
                            ? 'bg-slate-100 text-slate-700 border-slate-200'
                            : 'bg-[#edf7f1] text-[#006838] border-[#b8dfc8]'
                        }`}
                      >
                        {r.isSystem ? 'Bawaan Sistem' : 'Kustom'}
                      </span>
                    </div>

                    <h3 className="font-semibold text-slate-900 text-sm mt-3">{r.name}</h3>
                    <div className="text-xs font-mono text-[#006838] font-semibold mt-0.5">
                      {r.code}
                    </div>
                    <p className="text-xs text-slate-500 mt-1.5 line-clamp-2">
                      {r.description || 'Tidak ada keterangan wewenang.'}
                    </p>

                    <div className="mt-3.5 pt-3 border-t border-slate-100">
                      <div className="flex items-center justify-between text-[11px] mb-2">
                        <span className="text-slate-500 font-medium">Cakupan Menu</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {stats.total}/{totalMenus}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-[11px] tabular-nums">
                        <div className="px-2 py-1 rounded border border-slate-200 bg-slate-50 flex items-center justify-between">
                          <span className="text-slate-600">Vault</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {stats.ho}/{hoTotal}
                          </span>
                        </div>
                        <div className="px-2 py-1 rounded border border-slate-200 bg-slate-50 flex items-center justify-between">
                          <span className="text-slate-600">Hub</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {stats.outlet}/{outletTotal}
                          </span>
                        </div>
                        <div className="px-2 py-1 rounded border border-slate-200 bg-slate-50 flex items-center justify-between">
                          <span className="text-slate-600">Kontrol</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {stats.admin}/{adminTotal}
                          </span>
                        </div>
                        <div className="px-2 py-1 rounded border border-slate-200 bg-slate-50 flex items-center justify-between">
                          <span className="text-slate-600">Audit</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {stats.audit}/{auditTotal}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <div className="inline-flex items-center gap-1.5 text-slate-500 tabular-nums">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      <span>{r.userCount || 0} pengguna</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(r)}
                        className="h-9 sm:h-8 px-2.5 bg-white hover:bg-slate-50 text-slate-700 rounded-md text-xs font-medium border border-slate-300 transition-colors inline-flex items-center gap-1"
                      >
                        <Edit2 className="w-3 h-3 text-slate-500" />
                        <span>Atur Menu</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRole(r)}
                        disabled={r.isSystem || r.userCount > 0 || deletingId === r.id}
                        className={`h-9 sm:h-8 px-2.5 rounded-md text-xs font-medium border transition-colors inline-flex items-center justify-center ${
                          r.isSystem || r.userCount > 0
                            ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                            : 'bg-white hover:bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                        title={
                          r.isSystem
                            ? 'Peran bawaan sistem tidak dapat dihapus'
                            : r.userCount > 0
                              ? 'Peran masih digunakan oleh pengguna'
                              : 'Hapus Peran'
                        }
                      >
                        {deletingId === r.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Trash2 className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <RoleFormModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          isEditMode={isEditMode}
          formData={formData}
          setFormData={setFormData}
          formError={formError}
          submitting={submitting}
          onSubmit={handleSubmit}
          permissions={permissions}
          categorizedPermissions={categorizedPermissions}
          modalActiveCategory={modalActiveCategory}
          setModalActiveCategory={setModalActiveCategory}
          onTogglePermission={togglePermission}
          onToggleCategory={toggleCategory}
          onToggleAllPermissions={toggleAllPermissions}
        />
      </div>
    </DashboardLayout>
  );
}
