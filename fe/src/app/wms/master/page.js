'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { NumericInput } from '@/components/ui';
import { Settings, Plus, Save, Pencil, Trash2, X } from 'lucide-react';

const BRANDS = ['A', 'B', 'C'];

export default function WmsMasterPage() {
  const [tab, setTab] = useState('CABINETS'); // CABINETS | DENOMINATIONS | CUSTOMERS | USERS
  const [master, setMaster] = useState({ cabinets: [], customers: [], locations: [], denominations: [] });
  const [users, setUsers] = useState([]);
  const [editingRules, setEditingRules] = useState({});
  const [editingDenomId, setEditingDenomId] = useState(null);
  const [denomForm, setDenomForm] = useState({ weightGrams: '', label: '', isActive: true });

  const [cabForm, setCabForm] = useState({ warehouseCode: '10', zoneType: 'V', subZone: '3', productCode: 'A', cabinetNumber: '04', name: '' });
  const [custForm, setCustForm] = useState({ code: 'CUST-003', name: '', idNumber: '', phone: '' });
  const [userForm, setUserForm] = useState({ userCode: '', username: '', fullName: '', role: 'ROLE_RCV', locationId: '' });

  const loadData = async () => {
    try {
      const [mRes, uRes] = await Promise.all([apiClient.get('/wms/master'), apiClient.get('/wms/users')]);
      const m = mRes.data || {};
      setMaster(m);
      setUsers(uRes.data || []);
      const map = {};
      (m.cabinets || []).forEach((c) => {
        map[c.id] = Array.isArray(c.allowedRules) ? c.allowedRules : [];
      });
      setEditingRules(map);
      if (m.locations?.[0] && !userForm.locationId) {
        setUserForm((p) => ({ ...p, locationId: m.locations[0].id }));
      }
    } catch {
      showToast.error('Gagal memuat Master Data');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const toggleRule = (cabId, brand, weight) => {
    setEditingRules((prev) => {
      const cur = [...(prev[cabId] || [])];
      const idx = cur.findIndex((r) => r.brand === brand);
      if (idx === -1) cur.push({ brand, weights: [weight] });
      else {
        const s = new Set(cur[idx].weights || []);
        if (s.has(weight)) s.delete(weight);
        else s.add(weight);
        const w = [...s].sort((a, b) => a - b);
        if (w.length === 0) cur.splice(idx, 1);
        else cur[idx] = { brand, weights: w };
      }
      return { ...prev, [cabId]: cur };
    });
  };

  const isChecked = (cabId, brand, weight) => {
    const found = (editingRules[cabId] || []).find((r) => r.brand === brand);
    return found ? (found.weights || []).includes(weight) : false;
  };

  const activeWeights = (master.denominations || [])
    .filter((d) => d.isActive)
    .map((d) => Number(d.weightGrams))
    .filter((w) => Number.isFinite(w) && w > 0)
    .sort((a, b) => a - b);

  const resetDenomForm = () => {
    setEditingDenomId(null);
    setDenomForm({ weightGrams: '', label: '', isActive: true });
  };

  const handleSaveDenom = async (e) => {
    e.preventDefault();
    try {
      if (!denomForm.weightGrams || Number(denomForm.weightGrams) <= 0) {
        return showToast.error('Berat denominasi harus lebih dari 0 gram');
      }
      if (editingDenomId) {
        const res = await apiClient.put(`/wms/denominations/${editingDenomId}`, denomForm);
        showToast.success(res.message);
      } else {
        const res = await apiClient.post('/wms/denominations', denomForm);
        showToast.success(res.message);
      }
      resetDenomForm();
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menyimpan denominasi');
    }
  };

  const handleToggleDenomActive = async (d) => {
    try {
      const res = await apiClient.put(`/wms/denominations/${d.id}`, { isActive: !d.isActive });
      showToast.success(res.message);
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal mengubah status denominasi');
    }
  };

  const handleDeleteDenom = async (d) => {
    if (!window.confirm(`Hapus denominasi ${Number(d.weightGrams).toLocaleString('id-ID')} gram?`)) return;
    try {
      const res = await apiClient.delete(`/wms/denominations/${d.id}`);
      showToast.success(res.message);
      if (editingDenomId === d.id) resetDenomForm();
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal menghapus denominasi');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Settings className="w-6 h-6 text-emerald-700" />
              Pengaturan &amp; Master Data (Lokasi 10-Digit Opsi 1A, Filter, Customer, User)
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'CABINETS', label: 'Lemari 10-Digit & Filter' },
              { id: 'DENOMINATIONS', label: 'Master Denominasi (Gram)' },
              { id: 'CUSTOMERS', label: 'Master Customer' },
              { id: 'USERS', label: 'User & Role' },
            ].map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${tab === t.id ? 'bg-emerald-700 text-white' : 'bg-white border'}`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {tab === 'CABINETS' && (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await apiClient.post('/wms/cabinets', cabForm);
                  showToast.success(res.message);
                  loadData();
                } catch (err) {
                  showToast.error(err.response?.data?.message || 'Gagal buat lemari');
                }
              }}
              className="bg-white p-4 rounded-2xl border space-y-3 text-xs"
            >
              <div className="font-bold text-slate-800">Tambah Lemari Baru (Kode 10-Digit Opsi 1A)</div>
              <div className="grid grid-cols-2 md:grid-cols-7 gap-2 items-end">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Gudang (WH)</label>
                  <select value={cabForm.warehouseCode} onChange={(e) => setCabForm({ ...cabForm, warehouseCode: e.target.value })} className="w-full px-2 py-2 rounded-xl border"><option value="10">WH 10</option><option value="20">WH 20</option></select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Tipe Zona</label>
                  <select value={cabForm.zoneType} onChange={(e) => setCabForm({ ...cabForm, zoneType: e.target.value })} className="w-full px-2 py-2 rounded-xl border"><option value="V">V (Vault)</option><option value="Q">Q (Quarantine)</option><option value="H">H (Hub)</option></select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Sub-Zona (1-9)</label>
                  <input value={cabForm.subZone} onChange={(e) => setCabForm({ ...cabForm, subZone: e.target.value })} placeholder="3" className="w-full px-2 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Produk</label>
                  <select value={cabForm.productCode} onChange={(e) => setCabForm({ ...cabForm, productCode: e.target.value })} className="w-full px-2 py-2 rounded-xl border"><option value="A">Produk A</option><option value="B">Produk B</option><option value="C">Produk C</option></select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">No. Lemari (2 digit)</label>
                  <input value={cabForm.cabinetNumber} onChange={(e) => setCabForm({ ...cabForm, cabinetNumber: e.target.value })} placeholder="04" className="w-full px-2 py-2 rounded-xl border font-mono" />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Nama Lemari</label>
                  <input value={cabForm.name} onChange={(e) => setCabForm({ ...cabForm, name: e.target.value })} placeholder="Lemari Vault 04" className="w-full px-2 py-2 rounded-xl border" />
                </div>
                <button type="submit" className="px-3 py-2 rounded-xl bg-emerald-700 text-white font-semibold flex items-center justify-center gap-1"><Plus className="w-3.5 h-3.5" /> Buat</button>
              </div>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {(master.cabinets || []).map((cab) => (
                <div key={cab.id} className="bg-white p-4 rounded-2xl border space-y-2.5">
                  <div className="flex justify-between items-center border-b pb-2">
                    <div>
                      <div className="font-mono font-bold text-sm text-emerald-700">{cab.code} ({cab.locationCode10})</div>
                      <div className="text-slate-600">{cab.name} • QR: {cab.qrCode}</div>
                    </div>
                    <button
                      onClick={async () => {
                        const res = await apiClient.put(`/wms/cabinets/${cab.id}/filter`, { allowedRules: editingRules[cab.id] || [] });
                        showToast.success(res.message);
                        loadData();
                      }}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 text-white font-semibold inline-flex items-center gap-1"
                    >
                      <Save className="w-3 h-3" /> Simpan Filter
                    </button>
                  </div>
                  {BRANDS.map((b) => (
                    <div key={b} className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 p-2 rounded-xl bg-slate-50 border">
                      <span className="font-bold shrink-0">Merk {b}</span>
                      <div className="flex flex-wrap gap-1.5 justify-end">
                        {activeWeights.length > 0 ? activeWeights.map((w) => (
                          <label key={w} className="inline-flex items-center gap-1 px-2 py-0.5 bg-white rounded border cursor-pointer">
                            <input type="checkbox" checked={isChecked(cab.id, b, w)} onChange={() => toggleRule(cab.id, b, w)} />
                            <span>{w.toLocaleString('id-ID')}g</span>
                          </label>
                        )) : (
                          <span className="text-slate-400 italic">Belum ada denominasi aktif</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'DENOMINATIONS' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
            <form onSubmit={handleSaveDenom} className="bg-white p-5 rounded-2xl border space-y-3 h-fit">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">{editingDenomId ? 'Edit Denominasi Emas' : 'Tambah Denominasi Baru'}</h2>
                {editingDenomId && (
                  <button type="button" onClick={resetDenomForm} className="text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 text-[11px]">
                    <X className="w-3.5 h-3.5" /> Batal
                  </button>
                )}
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Berat Denominasi (Gram)</label>
                <NumericInput
                  allowDecimal
                  min={0.001}
                  required
                  value={denomForm.weightGrams}
                  onValueChange={(val) => setDenomForm({ ...denomForm, weightGrams: val })}
                  placeholder="Contoh: 25 atau 1.000"
                  className="w-full px-3 py-2 rounded-xl border font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Label Tampilan (Opsional)</label>
                <input
                  value={denomForm.label}
                  onChange={(e) => setDenomForm({ ...denomForm, label: e.target.value })}
                  placeholder="Otomatis misal: 25 gram"
                  className="w-full px-3 py-2 rounded-xl border"
                />
              </div>
              <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={denomForm.isActive}
                  onChange={(e) => setDenomForm({ ...denomForm, isActive: e.target.checked })}
                />
                Aktif (Tampilkan di Filter Lemari)
              </label>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5">
                <Save className="w-3.5 h-3.5" />
                {editingDenomId ? 'Perbarui Denominasi' : 'Simpan Denominasi'}
              </button>
            </form>

            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Berat (Gram)</th>
                    <th className="px-4 py-3">Label</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(master.denominations || []).map((d) => {
                    const weightNum = Number(d.weightGrams);
                    return (
                      <tr key={d.id}>
                        <td className="px-4 py-3 font-mono font-bold text-emerald-700">
                          {weightNum.toLocaleString('id-ID')} g
                        </td>
                        <td className="px-4 py-3 text-slate-700">{d.label || `${weightNum.toLocaleString('id-ID')} gram`}</td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => handleToggleDenomActive(d)}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${d.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}
                          >
                            {d.isActive ? 'AKTIF' : 'NONAKTIF'}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDenomId(d.id);
                                setDenomForm({
                                  weightGrams: weightNum,
                                  label: d.label || '',
                                  isActive: Boolean(d.isActive),
                                });
                              }}
                              className="px-2.5 py-1 rounded-lg border text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDenom(d)}
                              className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {(master.denominations || []).length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                        Belum ada data denominasi emas.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'CUSTOMERS' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await apiClient.post('/wms/customers', custForm);
                  showToast.success(res.message);
                  setCustForm({ code: '', name: '', idNumber: '', phone: '' });
                  loadData();
                } catch (err) {
                  showToast.error(err.response?.data?.message || 'Gagal tambah customer');
                }
              }}
              className="bg-white p-5 rounded-2xl border space-y-3"
            >
              <h2 className="text-sm font-bold">Tambah Customer Baru</h2>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Kode Customer</label>
                <input required value={custForm.code} onChange={(e) => setCustForm({ ...custForm, code: e.target.value.toUpperCase() })} placeholder="CUST-003" className="w-full px-3 py-2 rounded-xl border font-mono" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Nama Lengkap Customer</label>
                <input required value={custForm.name} onChange={(e) => setCustForm({ ...custForm, name: e.target.value })} placeholder="Nama Lengkap" className="w-full px-3 py-2 rounded-xl border" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">NIK / Nomor Identitas</label>
                <input value={custForm.idNumber} onChange={(e) => setCustForm({ ...custForm, idNumber: e.target.value })} placeholder="NIK / KTP" className="w-full px-3 py-2 rounded-xl border" />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Nomor HP / Telepon</label>
                <input value={custForm.phone} onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })} placeholder="0812xxxxxxxx" className="w-full px-3 py-2 rounded-xl border" />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold">Simpan Customer</button>
            </form>
            <div className="lg:col-span-2 bg-white rounded-2xl border overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                  <tr><th className="px-4 py-3">Kode</th><th className="px-4 py-3">Nama</th><th className="px-4 py-3">NIK</th><th className="px-4 py-3">HP</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(master.customers || []).map((c) => (
                    <tr key={c.id}><td className="px-4 py-3 font-mono font-bold">{c.code}</td><td className="px-4 py-3">{c.name}</td><td className="px-4 py-3 font-mono">{c.idNumber || '-'}</td><td className="px-4 py-3">{c.phone || '-'}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'USERS' && (
          <div className="bg-white rounded-2xl border overflow-hidden text-xs">
            <table className="w-full text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                <tr><th className="px-4 py-3">Kode</th><th className="px-4 py-3">Username</th><th className="px-4 py-3">Nama</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Outlet / WH</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}><td className="px-4 py-3 font-mono font-bold">{u.userCode}</td><td className="px-4 py-3 font-mono text-emerald-700">{u.username}</td><td className="px-4 py-3 font-semibold">{u.fullName}</td><td className="px-4 py-3"><span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">{u.role}</span></td><td className="px-4 py-3 font-mono">{u.location?.code} (WH {u.location?.warehouseCode})</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
