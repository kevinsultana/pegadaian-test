'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { PageHeader, FilterBar, DataTable, StatusBadge, Modal, EmptyState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { showToast, confirmAction, alertSuccess, alertError } from '@/lib/alerts';
import {
  Users,
  Plus,
  MapPin,
  Loader2,
  AlertCircle,
  Edit2,
  Trash2,
  Eye,
  EyeOff,
} from 'lucide-react';

const DEFAULT_ROLES = [
  { value: 'SUPER_ADMIN', label: 'System Admin (SUPER_ADMIN)' },
  { value: 'PETUGAS_VAULT', label: 'Petugas Vault' },
  { value: 'SUPERVISOR_VAULT', label: 'Supervisor Vault' },
  { value: 'KEPALA_VAULT', label: 'Kepala Vault' },
  { value: 'PETUGAS_TAGGING_QC_VAULT', label: 'Petugas Tagging & QC Vault' },
  { value: 'PETUGAS_HUB', label: 'Petugas Hub' },
  { value: 'SUPERVISOR_HUB', label: 'Supervisor Hub' },
  { value: 'KEPALA_HUB', label: 'Kepala Hub' },
  { value: 'PENAKSIR_HUB', label: 'Penaksir Hub' },
  { value: 'KASIR_HUB', label: 'Kasir Hub' },
  { value: 'TREASURY_PENGADAAN', label: 'Treasury / Pengadaan' },
  { value: 'LOGISTIK_CIT', label: 'Logistik / CIT' },
  { value: 'SECURITY_HEAD', label: 'Security Head' },
  { value: 'INVENTORY_CONTROLLER', label: 'Inventory Controller' },
  { value: 'FINANCE_OFFICER', label: 'Finance Officer' },
  { value: 'RISK_OFFICER', label: 'Risk Officer' },
  { value: 'INTERNAL_AUDITOR', label: 'Internal Auditor (Read-Only)' },
];

const HUB_ROLE_SET = new Set([
  'PETUGAS_HUB',
  'SUPERVISOR_HUB',
  'KEPALA_HUB',
  'PENAKSIR_HUB',
  'KASIR_HUB',
]);

const isOutletRole = (roleCode = '') => {
  const code = String(roleCode).toUpperCase();
  return (
    HUB_ROLE_SET.has(code) ||
    code.endsWith('_HUB') ||
    code.startsWith('OUTLET_') ||
    code.includes('CABANG')
  );
};

export default function MasterUsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const [formData, setFormData] = useState({
    username: '',
    password: '',
    fullName: '',
    role: 'PETUGAS_VAULT',
    locationId: '',
    isActive: true,
  });

  const [availableRoles, setAvailableRoles] = useState(DEFAULT_ROLES);

  const reloadUsersAndLocations = useCallback(async () => {
    try {
      const [uRes, lRes, rRes] = await Promise.all([
        apiRequest('/master/users'),
        apiRequest('/master/locations'),
        apiRequest('/master/roles').catch(() => null),
      ]);
      setUsers(uRes.data?.users || []);
      const locList = lRes.data?.locations || [];
      setLocations(locList);

      if (rRes?.data?.roles && Array.isArray(rRes.data.roles)) {
        const dynamicRoles = rRes.data.roles.map((r) => ({
          value: r.code,
          label: `${r.name} (${r.code})`,
        }));
        if (dynamicRoles.length > 0) {
          setAvailableRoles(dynamicRoles);
        }
      }

      if (locList.length > 0) {
        setFormData((prev) => {
          if (prev.locationId) return prev;
          const firstLoc = locList[0];
          const isFirstOut = firstLoc.type === 'OUTLET_HUB';
          return {
            ...prev,
            locationId: firstLoc.id,
            role: isFirstOut ? 'PETUGAS_HUB' : 'PETUGAS_VAULT',
          };
        });
      }
    } catch (err) {
      console.error(err);
      showToast.error('Gagal mengambil data pengguna');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const [uRes, lRes, rRes] = await Promise.all([
          apiRequest('/master/users'),
          apiRequest('/master/locations'),
          apiRequest('/master/roles').catch(() => null),
        ]);
        if (!active) return;
        setUsers(uRes.data?.users || []);
        const locList = lRes.data?.locations || [];
        setLocations(locList);

        if (rRes?.data?.roles && Array.isArray(rRes.data.roles)) {
          const dynamicRoles = rRes.data.roles.map((r) => ({
            value: r.code,
            label: `${r.name} (${r.code})`,
          }));
          if (dynamicRoles.length > 0) {
            setAvailableRoles(dynamicRoles);
          }
        }

        if (locList.length > 0) {
          const firstLoc = locList[0];
          const isFirstOut = firstLoc.type === 'OUTLET_HUB';
          setFormData((prev) =>
            prev.locationId
              ? prev
              : {
                  ...prev,
                  locationId: firstLoc.id,
                  role: isFirstOut ? 'PETUGAS_HUB' : 'PETUGAS_VAULT',
                }
          );
        }
      } catch (err) {
        console.error(err);
        if (active) showToast.error('Gagal mengambil data pengguna');
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  const selectedLocation = useMemo(() => {
    return locations.find((l) => l.id === formData.locationId) || locations[0] || null;
  }, [locations, formData.locationId]);

  const isOutletLocation = selectedLocation?.type === 'OUTLET_HUB';

  const filteredRolesForLocation = useMemo(() => {
    if (!selectedLocation) return availableRoles;
    return isOutletLocation
      ? availableRoles.filter((r) => isOutletRole(r.value))
      : availableRoles.filter((r) => !isOutletRole(r.value));
  }, [availableRoles, selectedLocation, isOutletLocation]);

  const handleLocationChange = (newLocId) => {
    const nextLoc = locations.find((l) => l.id === newLocId);
    const nextIsOutlet = nextLoc?.type === 'OUTLET_HUB';

    const validRoles = availableRoles.filter((r) => {
      const isOut = isOutletRole(r.value);
      return nextIsOutlet ? isOut : !isOut;
    });

    let nextRole = formData.role;
    const isCurrentRoleValid = validRoles.some((r) => r.value === formData.role);

    if (!isCurrentRoleValid && validRoles.length > 0) {
      if (nextIsOutlet) {
        nextRole = (validRoles.find((r) => r.value === 'PETUGAS_HUB') || validRoles[0]).value;
      } else {
        nextRole = (validRoles.find((r) => r.value === 'PETUGAS_VAULT') || validRoles[0]).value;
      }
    }

    setFormData((prev) => ({
      ...prev,
      locationId: newLocId,
      role: nextRole,
    }));
  };

  const openCreateModal = () => {
    setIsEditMode(false);
    setSelectedUserId(null);
    setShowPassword(false);

    const initialLoc = locations[0];
    const initialIsOutlet = initialLoc?.type === 'OUTLET_HUB';

    setFormData({
      username: '',
      password: 'Password123!',
      fullName: '',
      role: initialIsOutlet ? 'PETUGAS_HUB' : 'PETUGAS_VAULT',
      locationId: initialLoc?.id || '',
      isActive: true,
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const openEditModal = (u) => {
    setIsEditMode(true);
    setSelectedUserId(u.id);
    setShowPassword(false);
    setFormData({
      username: u.username,
      password: '',
      fullName: u.fullName,
      role: u.role,
      locationId: u.locationId,
      isActive: u.isActive,
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const handleDeleteUser = async (u) => {
    if (currentUser?.id === u.id) {
      alertError(
        'Tindakan Ditolak',
        'Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif digunakan.'
      );
      return;
    }

    const isConfirmed = await confirmAction(
      'Hapus Akun Pengguna?',
      `Pengguna "${u.fullName}" (@${u.username}) akan dihapus permanen.`,
      'Hapus Pengguna'
    );

    if (!isConfirmed) return;

    setDeletingId(u.id);
    const toastId = showToast.loading(`Menghapus akun ${u.fullName}...`);

    try {
      await apiRequest(`/master/users/${u.id}`, {
        method: 'DELETE',
      });
      showToast.dismiss(toastId);
      showToast.success(`Pengguna ${u.fullName} berhasil dihapus.`);
      alertSuccess('Berhasil', `Pengguna ${u.fullName} (@${u.username}) telah dihapus.`);
      reloadUsersAndLocations();
    } catch (err) {
      showToast.dismiss(toastId);
      const errMsg = err.message || 'Gagal menghapus pengguna';
      showToast.error(errMsg);
      alertError('Gagal Menghapus', errMsg);
    } finally {
      setDeletingId(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const targetLoc = locations.find((l) => l.id === formData.locationId);
    const isTargetOutlet = targetLoc?.type === 'OUTLET_HUB';
    const isRoleOutlet = isOutletRole(formData.role);

    if (isTargetOutlet && !isRoleOutlet) {
      setFormError(
        `Lokasi "${targetLoc?.name || 'Cabang'}" merupakan unit Hub Cabang. Pilih peran khusus Hub.`
      );
      return;
    }

    if (!isTargetOutlet && isRoleOutlet) {
      setFormError(
        `Lokasi "${targetLoc?.name || 'Vault'}" merupakan unit Vault Pusat. Peran Hub tidak dapat ditugaskan di unit Vault.`
      );
      return;
    }

    const isConfirmed = await confirmAction(
      isEditMode ? 'Simpan Perubahan Pengguna?' : 'Buat Akun Pengguna Baru?',
      `Akun ${formData.fullName} (${formData.username}) akan disimpan dengan peran ${formData.role} di ${targetLoc?.name || ''}.`,
      isEditMode ? 'Simpan' : 'Daftarkan'
    );

    if (!isConfirmed) return;

    setSubmitting(true);
    const toastId = showToast.loading(
      isEditMode ? 'Memperbarui data pengguna...' : 'Membuat pengguna baru...'
    );

    try {
      if (isEditMode) {
        await apiRequest(`/master/users/${selectedUserId}`, {
          method: 'PUT',
          body: JSON.stringify(formData),
        });
        showToast.dismiss(toastId);
        showToast.success(`Data ${formData.fullName} berhasil diperbarui.`);
        alertSuccess('Berhasil', `Data pengguna ${formData.fullName} telah diperbarui.`);
      } else {
        await apiRequest('/master/users', {
          method: 'POST',
          body: JSON.stringify(formData),
        });
        showToast.dismiss(toastId);
        showToast.success(`Pengguna ${formData.fullName} berhasil didaftarkan.`);
        alertSuccess('Berhasil', `Pengguna baru ${formData.fullName} (@${formData.username}) telah aktif.`);
      }
      setIsModalOpen(false);
      reloadUsersAndLocations();
    } catch (err) {
      showToast.dismiss(toastId);
      const errMsg = err.message || 'Terjadi kesalahan saat menyimpan data pengguna';
      setFormError(errMsg);
      showToast.error(errMsg);
      alertError('Gagal Menyimpan', errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q) ||
      (u.location?.name && u.location.name.toLowerCase().includes(q))
    );
  });

  const columns = [
    {
      key: 'fullName',
      label: 'Pengguna',
      render: (u) => (
        <div>
          <div className="font-semibold text-slate-900">{u.fullName}</div>
          <div className="text-[11px] text-slate-500 font-mono">@{u.username}</div>
        </div>
      ),
    },
    {
      key: 'role',
      label: 'Peran RBAC',
      className: 'whitespace-nowrap',
      render: (u) => (
        <span className="inline-block px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-[#edf7f1] text-[#006838] border border-[#b8dfc8]">
          {u.role}
        </span>
      ),
    },
    {
      key: 'location',
      label: 'Unit Penempatan',
      render: (u) => (
        <div>
          <div className="inline-flex items-center gap-1.5 font-medium text-slate-800">
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{u.location?.name || '-'}</span>
          </div>
          <div className="text-[11px] text-slate-500 font-mono ml-5">
            {u.location?.code || '-'}
          </div>
        </div>
      ),
    },
    {
      key: 'isActive',
      label: 'Status',
      className: 'whitespace-nowrap',
      render: (u) => (
        <span
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-medium ${
            u.isActive
              ? 'bg-emerald-50 text-[#006838] border-[#b8dfc8]'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${u.isActive ? 'bg-[#006838]' : 'bg-rose-500'}`}
          />
          {u.isActive ? 'Aktif' : 'Nonaktif'}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Aksi',
      align: 'right',
      className: 'whitespace-nowrap',
      render: (u) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => openEditModal(u)}
            className="h-9 sm:h-8 px-2.5 bg-white hover:bg-slate-50 text-slate-700 rounded-md text-xs font-medium border border-slate-300 transition-colors inline-flex items-center gap-1"
            title="Edit Pengguna"
          >
            <Edit2 className="w-3 h-3 text-slate-500" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={() => handleDeleteUser(u)}
            disabled={currentUser?.id === u.id || deletingId === u.id}
            className={`h-9 sm:h-8 px-2.5 rounded-md text-xs font-medium border transition-colors inline-flex items-center gap-1 ${
              currentUser?.id === u.id
                ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                : 'bg-white hover:bg-rose-50 text-rose-700 border-rose-200'
            }`}
            title={
              currentUser?.id === u.id
                ? 'Tidak dapat menghapus akun Anda sendiri'
                : 'Hapus Pengguna'
            }
          >
            {deletingId === u.id ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Trash2 className="w-3 h-3" />
            )}
            <span>Hapus</span>
          </button>
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <PageHeader
          title="Master Pengguna (RBAC)"
          subtitle="Kelola akun petugas, penetapan 16 peran V2.1, dan unit penugasan Vault Pusat atau Hub Cabang."
          meta={
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 font-mono tabular-nums">
              {users.length} akun
            </span>
          }
          actions={
            <button
              type="button"
              onClick={openCreateModal}
              className="h-10 sm:h-9 px-3.5 bg-[#006838] hover:bg-[#00522c] text-white font-semibold rounded-md text-xs inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Pengguna</span>
            </button>
          }
        />

        <FilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari nama, username, kode role, atau lokasi cabang..."
        />

        <DataTable
          columns={columns}
          rows={filteredUsers}
          loading={loading}
          emptyState={
            <EmptyState
              title="Pengguna tidak ditemukan"
              description={
                search
                  ? `Tidak ada pengguna yang cocok dengan "${search}".`
                  : 'Belum ada data pengguna terdaftar.'
              }
              icon={Users}
            />
          }
        />

        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title={isEditMode ? 'Edit Data Pengguna' : 'Tambah Pengguna Baru'}
          size="sm"
          footer={
            <>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="h-10 sm:h-9 px-4 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-md text-xs font-medium transition-colors"
              >
                Batal
              </button>
              <button
                type="submit"
                form="user-form"
                disabled={submitting}
                className="h-10 sm:h-9 px-4 bg-[#006838] hover:bg-[#00522c] text-white font-semibold rounded-md text-xs transition-colors inline-flex items-center gap-2 disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isEditMode ? 'Simpan Perubahan' : 'Buat Pengguna'}</span>
              </button>
            </>
          }
        >
          {formError && (
            <div className="mb-3.5 p-3 bg-rose-50 border border-rose-200 rounded-md text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <form id="user-form" onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            <div>
              <label className="block text-slate-700 font-medium mb-1">Nama Lengkap</label>
              <input
                type="text"
                required
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                placeholder="Contoh: Budi Santoso"
                className="w-full h-10 sm:h-9 px-3 bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#006838] focus:ring-2 focus:ring-[#006838]/15"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-medium mb-1">Username Akun</label>
              <input
                type="text"
                required
                disabled={isEditMode}
                value={formData.username}
                onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                placeholder="Contoh: pv02"
                className="w-full h-10 sm:h-9 px-3 bg-white border border-slate-300 rounded-md text-slate-900 font-mono focus:outline-none focus:border-[#006838] focus:ring-2 focus:ring-[#006838]/15 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-medium mb-1">
                {isEditMode ? 'Ganti Password (Opsional)' : 'Password Baru'}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required={!isEditMode}
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  placeholder={isEditMode ? 'Kosongkan jika tidak diubah' : 'Minimal 6 karakter'}
                  className="w-full h-10 sm:h-9 pl-3 pr-10 bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#006838] focus:ring-2 focus:ring-[#006838]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 w-10 flex items-center justify-center text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-slate-700 font-medium">Lokasi Penempatan</label>
                {selectedLocation && <StatusBadge status={selectedLocation.type} />}
              </div>
              <select
                value={formData.locationId}
                onChange={(e) => handleLocationChange(e.target.value)}
                className="w-full h-10 sm:h-9 px-3 bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#006838] focus:ring-2 focus:ring-[#006838]/15"
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name} ({loc.code} - {loc.type})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-slate-700 font-medium">Peran Akses (Role)</label>
                <span className="text-[11px] text-slate-500">
                  {isOutletLocation ? 'Filter: Peran Hub Cabang' : 'Filter: Peran Vault & Pusat'}
                </span>
              </div>
              <select
                value={formData.role}
                onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                className="w-full h-10 sm:h-9 px-3 bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#006838] focus:ring-2 focus:ring-[#006838]/15"
              >
                {filteredRolesForLocation.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            {isEditMode && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="isActive"
                  checked={formData.isActive}
                  onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-[#006838] focus:ring-0"
                />
                <label htmlFor="isActive" className="text-slate-700 font-medium">
                  Status Akun Aktif
                </label>
              </div>
            )}
          </form>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
