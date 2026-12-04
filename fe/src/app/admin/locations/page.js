'use client';

import React, { useState, useEffect, useCallback } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { PageHeader, FilterBar, StatusBadge, Modal, EmptyState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { showToast, confirmAction, alertSuccess, alertError } from '@/lib/alerts';
import {
  MapPin,
  Plus,
  Building2,
  Loader2,
  AlertCircle,
  Radio,
  Layers,
  Edit2,
  Trash2,
} from 'lucide-react';

export default function MasterLocationsPage() {
  const { user: currentUser } = useAuth();
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [selectedLocationId, setSelectedLocationId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [formError, setFormError] = useState('');

  const [formData, setFormData] = useState({
    code: '',
    name: '',
    type: 'OUTLET_HUB',
    address: '',
  });

  const fetchLocations = useCallback(async () => {
    try {
      const res = await apiRequest('/master/locations');
      setLocations(res.data?.locations || []);
    } catch (err) {
      console.error(err);
      showToast.error('Gagal mengambil daftar lokasi');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const res = await apiRequest('/master/locations');
        if (active) setLocations(res.data?.locations || []);
      } catch (err) {
        console.error(err);
        if (active) showToast.error('Gagal mengambil daftar lokasi');
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  const openCreateModal = () => {
    setIsEditMode(false);
    setSelectedLocationId(null);
    setFormData({
      code: '',
      name: '',
      type: 'OUTLET_HUB',
      address: '',
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const openEditModal = (loc) => {
    setIsEditMode(true);
    setSelectedLocationId(loc.id);
    setFormData({
      code: loc.code,
      name: loc.name,
      type: loc.type,
      address: loc.address || '',
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const handleDeleteLocation = async (loc) => {
    const currentUserLocId = currentUser?.location?.id || currentUser?.locationId;
    if (currentUserLocId === loc.id) {
      alertError(
        'Tindakan Ditolak',
        'Anda tidak dapat menghapus lokasi unit tempat akun Anda bertugas saat ini.'
      );
      return;
    }

    const cabinetsCount = loc._count?.cabinets || 0;
    const usersCount = loc._count?.users || 0;

    if (cabinetsCount > 0 || usersCount > 0) {
      alertError(
        'Lokasi Tidak Dapat Dihapus',
        `Unit "${loc.name}" masih memiliki ${cabinetsCount} lemari vault dan ${usersCount} akun petugas terdaftar.`
      );
      return;
    }

    const isConfirmed = await confirmAction(
      'Hapus Unit Vault?',
      `Unit lokasi "${loc.name}" (${loc.code}) akan dihapus permanen.`,
      'Hapus Lokasi'
    );

    if (!isConfirmed) return;

    setDeletingId(loc.id);
    const toastId = showToast.loading(`Menghapus unit lokasi ${loc.name}...`);

    try {
      await apiRequest(`/master/locations/${loc.id}`, {
        method: 'DELETE',
      });
      showToast.dismiss(toastId);
      showToast.success(`Lokasi ${loc.name} berhasil dihapus.`);
      alertSuccess('Berhasil', `Unit lokasi ${loc.name} (${loc.code}) telah dihapus.`);
      fetchLocations();
    } catch (err) {
      showToast.dismiss(toastId);
      const errMsg = err.message || 'Gagal menghapus lokasi';
      showToast.error(errMsg);
      alertError('Gagal Menghapus', errMsg);
    } finally {
      setDeletingId(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const isConfirmed = await confirmAction(
      isEditMode ? 'Simpan Perubahan Lokasi?' : 'Daftarkan Titik Vault Baru?',
      `Unit ${formData.name} (${formData.code}) akan disimpan sebagai ${formData.type}.`,
      isEditMode ? 'Simpan Perubahan' : 'Daftarkan'
    );

    if (!isConfirmed) return;

    setSubmitting(true);
    const toastId = showToast.loading(
      isEditMode ? 'Memperbarui data unit lokasi...' : 'Mendaftarkan unit vault baru...'
    );

    try {
      if (isEditMode) {
        await apiRequest(`/master/locations/${selectedLocationId}`, {
          method: 'PUT',
          body: JSON.stringify(formData),
        });
        showToast.dismiss(toastId);
        showToast.success(`Data lokasi ${formData.name} berhasil diperbarui.`);
        alertSuccess('Berhasil', `Informasi unit lokasi ${formData.name} telah disimpan.`);
      } else {
        await apiRequest('/master/locations', {
          method: 'POST',
          body: JSON.stringify(formData),
        });
        showToast.dismiss(toastId);
        showToast.success(`Lokasi ${formData.name} berhasil didaftarkan.`);
        alertSuccess('Berhasil', `Unit vault ${formData.name} (${formData.code}) telah aktif.`);
      }
      setIsModalOpen(false);
      fetchLocations();
    } catch (err) {
      showToast.dismiss(toastId);
      const errMsg = err.message || 'Gagal menyimpan lokasi';
      setFormError(errMsg);
      showToast.error(errMsg);
      alertError('Gagal Menyimpan', errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredLocations = locations.filter((loc) => {
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      loc.name.toLowerCase().includes(q) ||
      loc.code.toLowerCase().includes(q) ||
      (loc.address && loc.address.toLowerCase().includes(q))
    );
  });

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <PageHeader
          title="Master Unit & Titik Vault"
          subtitle="Daftar lokasi Vault Pusat (10) dan seluruh Hub Cabang (20+) Pegadaian."
          meta={
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 font-mono tabular-nums">
              {locations.length} unit
            </span>
          }
          actions={
            <button
              type="button"
              onClick={openCreateModal}
              className="h-10 sm:h-9 px-3.5 bg-[#006838] hover:bg-[#00522c] text-white font-semibold rounded-md text-xs inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Daftarkan Unit</span>
            </button>
          }
        />

        <FilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari nama lokasi, kode unit, atau alamat..."
        />

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-44 bg-white border border-[#e2e5e9] rounded-md animate-pulse" />
            ))}
          </div>
        ) : filteredLocations.length === 0 ? (
          <div className="bg-white border border-[#e2e5e9] rounded-md">
            <EmptyState
              title="Lokasi tidak ditemukan"
              description={
                search
                  ? `Tidak ada unit yang cocok dengan pencarian "${search}".`
                  : 'Belum ada unit lokasi yang terdaftar.'
              }
              icon={MapPin}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredLocations.map((loc) => {
              const currentUserLocId = currentUser?.location?.id || currentUser?.locationId;
              const isHO = loc.type === 'HEAD_OFFICE';
              const isUserLocation = currentUserLocId === loc.id;
              const hasRelations = (loc._count?.cabinets || 0) > 0 || (loc._count?.users || 0) > 0;

              return (
                <div
                  key={loc.id}
                  className="p-4 rounded-md border border-[#e2e5e9] bg-white hover:border-slate-300 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="w-8 h-8 rounded border border-[#e2e5e9] bg-slate-50 text-[#006838] flex items-center justify-center shrink-0">
                        {isHO ? <Building2 className="w-4 h-4" /> : <Radio className="w-4 h-4" />}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap justify-end">
                        {isUserLocation && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#fef9ec] text-[#7c530e] border border-[#ead7a7]">
                            Unit Aktif
                          </span>
                        )}
                        <StatusBadge status={loc.type} />
                      </div>
                    </div>

                    <h3 className="font-semibold text-slate-900 text-sm mt-3">{loc.name}</h3>
                    <div className="text-xs font-mono text-[#006838] font-semibold mt-0.5">
                      {loc.code}
                      {loc.warehouseCode ? ` • WH-${loc.warehouseCode}` : ''}
                    </div>

                    <p className="text-xs text-slate-500 mt-2 line-clamp-2">
                      {loc.address || 'Alamat fisik belum diatur'}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 text-xs text-slate-500 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Layers className="w-3.5 h-3.5 text-slate-400" />
                        <strong className="text-slate-700 font-medium">{loc._count?.cabinets || 0}</strong> Lemari
                      </span>
                      <span>
                        <strong className="text-slate-700 font-medium">{loc._count?.users || 0}</strong> Petugas
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(loc)}
                        className="h-9 sm:h-8 px-2.5 bg-white hover:bg-slate-50 text-slate-700 rounded-md text-xs font-medium border border-slate-300 transition-colors inline-flex items-center gap-1"
                        title="Edit Data Lokasi"
                      >
                        <Edit2 className="w-3 h-3 text-slate-500" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteLocation(loc)}
                        disabled={isUserLocation || deletingId === loc.id}
                        className={`h-9 sm:h-8 px-2.5 rounded-md text-xs font-medium border transition-colors inline-flex items-center gap-1 ${
                          isUserLocation
                            ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                            : 'bg-white hover:bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                        title={
                          isUserLocation
                            ? 'Tidak dapat menghapus lokasi tugas akun Anda'
                            : hasRelations
                              ? 'Lokasi memiliki data lemari / petugas terhubung'
                              : 'Hapus Unit Lokasi'
                        }
                      >
                        {deletingId === loc.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Trash2 className="w-3 h-3" />
                        )}
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title={isEditMode ? 'Edit Unit / Titik Vault' : 'Daftarkan Unit Vault Baru'}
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
                form="location-form"
                disabled={submitting}
                className="h-10 sm:h-9 px-4 bg-[#006838] hover:bg-[#00522c] text-white font-semibold rounded-md text-xs transition-colors inline-flex items-center gap-2 disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isEditMode ? 'Simpan Perubahan' : 'Simpan Lokasi'}</span>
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

          <form id="location-form" onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            <div>
              <label className="block text-slate-700 font-medium mb-1">Kode Unit / Lokasi</label>
              <input
                type="text"
                required
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                placeholder="Contoh: HUB-RAWAMANGUN"
                className="w-full h-10 sm:h-9 px-3 bg-white border border-slate-300 rounded-md text-slate-900 uppercase font-mono focus:outline-none focus:border-[#006838] focus:ring-2 focus:ring-[#006838]/15"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-medium mb-1">Nama Lokasi Unit</label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Contoh: Pegadaian Hub Rawamangun"
                className="w-full h-10 sm:h-9 px-3 bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#006838] focus:ring-2 focus:ring-[#006838]/15"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-medium mb-1">Tipe Lokasi</label>
              <select
                value={formData.type}
                onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                className="w-full h-10 sm:h-9 px-3 bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#006838] focus:ring-2 focus:ring-[#006838]/15"
              >
                <option value="OUTLET_HUB">OUTLET_HUB (Hub Cabang - RFID Tracking)</option>
                <option value="HEAD_OFFICE">HEAD_OFFICE (Vault Pusat - QR Code)</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-700 font-medium mb-1">Alamat Lengkap</label>
              <textarea
                rows={3}
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                placeholder="Alamat kantor / hub..."
                className="w-full p-2.5 bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#006838] focus:ring-2 focus:ring-[#006838]/15 resize-none"
              />
            </div>
          </form>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
