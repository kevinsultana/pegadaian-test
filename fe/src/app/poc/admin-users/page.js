'use client';

import React, { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { Users, Plus } from 'lucide-react';

export default function PocAdminUsersPage() {
  const [users, setUsers] = useState([]);
  const [locations, setLocations] = useState([]);
  const [form, setForm] = useState({
    userCode: '',
    username: '',
    password: 'Password123!',
    fullName: '',
    role: 'ROLE_RCV',
    locationId: '',
  });

  const loadData = async () => {
    try {
      const [uRes, lRes] = await Promise.all([
        apiClient.get('/poc/users'),
        apiClient.get('/poc/locations'),
      ]);
      setUsers(uRes.data || []);
      const locs = lRes.data || [];
      setLocations(locs);
      if (locs.length > 0 && !form.locationId) {
        setForm((p) => ({ ...p, locationId: locs[0].id }));
      }
    } catch {
      showToast.error('Gagal memuat daftar user PoC');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/poc/users', form);
      showToast.success(res.message);
      setForm({ ...form, userCode: '', username: '', fullName: '' });
      loadData();
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Gagal membuat user');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-6 h-6 text-emerald-700" />
            Master User &amp; Outlet PoC (UC-01)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Konfigurasi 3 Peran PoC (ROLE_RCV, ROLE_CST, ROLE_ADM) dan keterikatan Outlet (OUTLET-VAULT / OUTLET-HUB).
          </p>
        </div>

        <form onSubmit={handleCreate} className="bg-white p-4 rounded-2xl border border-slate-200 grid grid-cols-1 md:grid-cols-6 gap-2.5 text-xs">
          <input placeholder="Kode (RCV-02)" value={form.userCode} onChange={(e) => setForm({ ...form, userCode: e.target.value })} className="px-3 py-2 rounded-xl border font-mono" />
          <input required placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="px-3 py-2 rounded-xl border" />
          <input required placeholder="Nama Lengkap" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="px-3 py-2 rounded-xl border" />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="px-3 py-2 rounded-xl border">
            <option value="ROLE_RCV">ROLE_RCV (Penerimaan/Pengeluaran)</option>
            <option value="ROLE_CST">ROLE_CST (Penyimpan/Custodian)</option>
            <option value="ROLE_ADM">ROLE_ADM (Supervisor/Admin)</option>
            <option value="SUPER_ADMIN">SUPER_ADMIN</option>
          </select>
          <select value={form.locationId} onChange={(e) => setForm({ ...form, locationId: e.target.value })} className="px-3 py-2 rounded-xl border">
            {locations.map((l) => <option key={l.id} value={l.id}>{l.code}</option>)}
          </select>
          <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-semibold flex items-center justify-center gap-1">
            <Plus className="w-4 h-4" /> Tambah User
          </button>
        </form>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Kode</th>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Nama Lengkap</th>
                <th className="px-4 py-3">Role PoC</th>
                <th className="px-4 py-3">Outlet Terikat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-mono font-bold">{u.userCode || '-'}</td>
                  <td className="px-4 py-3 font-mono text-emerald-700 font-semibold">{u.username}</td>
                  <td className="px-4 py-3 font-semibold">{u.fullName}</td>
                  <td className="px-4 py-3"><span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">{u.role}</span></td>
                  <td className="px-4 py-3 font-mono">{u.location?.code}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardLayout>
  );
}
