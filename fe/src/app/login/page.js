'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth, getHomeRouteForUser } from '@/context/AuthContext';
import apiClient from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { ShieldCheck, Lock, User, ScanLine, MapPin } from 'lucide-react';

const POC_DEMO_ACCOUNTS = [
  { label: 'Penerimaan Vault (ROLE_RCV)', username: 'rcv_vault', outlet: 'OUTLET-VAULT', scanner: 'SCN-RCV-01' },
  { label: 'Penyimpan Vault (ROLE_CST)', username: 'cst_vault', outlet: 'OUTLET-VAULT', scanner: 'SCN-CST-01' },
  { label: 'Penyimpan Hub RFID (ROLE_CST)', username: 'cst_hub', outlet: 'OUTLET-HUB', scanner: 'SCN-HUB-01' },
  { label: 'Supervisor / Admin (ROLE_ADM)', username: 'adm_vault', outlet: 'OUTLET-VAULT', scanner: 'WEB-ADM-01' },
  { label: 'Super Admin (Testing All)', username: 'admin', outlet: 'OUTLET-VAULT', scanner: 'WEB-SUPER-01' },
];

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('Password123!');
  const [outletCode, setOutletCode] = useState('OUTLET-VAULT');
  const [scannerId, setScannerId] = useState('SCN-01');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiClient.post('/auth/login', {
        username,
        password,
        outletCode,
        scannerId,
      });
      const { token, user } = res.data;
      login(token, user);
      showToast.success(`Login berhasil: ${user.fullName} (${user.outletCode} • ${user.scannerId})`);
      router.push(getHomeRouteForUser(user));
    } catch (err) {
      showToast.error(err.response?.data?.message || 'Login gagal');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full p-7 shadow-2xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-700 text-white flex items-center justify-center shadow-md">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Pegadaian Digital Storage Vault</h1>
            <p className="text-xs font-semibold text-emerald-700">PoC Vault QR (Segel Box) &amp; Hub RFID (UC-01 s.d. UC-12)</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Username</label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-600 mb-1">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Kode Outlet (UC-01)</label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <select
                  value={outletCode}
                  onChange={(e) => setOutletCode(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                >
                  <option value="OUTLET-VAULT">OUTLET-VAULT (QR)</option>
                  <option value="OUTLET-HUB">OUTLET-HUB (RFID)</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">ID Scanner (UC-01)</label>
              <div className="relative">
                <ScanLine className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  required
                  value={scannerId}
                  onChange={(e) => setScannerId(e.target.value.toUpperCase())}
                  placeholder="SCN-01"
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 font-mono"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold shadow-sm transition"
          >
            {submitting ? 'Memproses...' : 'Masuk ke Aplikasi PoC'}
          </button>
        </form>

        <div className="pt-3 border-t border-slate-100 space-y-2">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Akun Cepat Pengujian PoC (Pass: Password123!):</div>
          <div className="grid grid-cols-1 gap-1.5">
            {POC_DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.username}
                type="button"
                onClick={() => {
                  setUsername(acc.username);
                  setPassword('Password123!');
                  setOutletCode(acc.outlet);
                  setScannerId(acc.scanner);
                }}
                className="text-left px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-[11px] flex justify-between items-center"
              >
                <span className="font-semibold text-slate-800">{acc.label}</span>
                <span className="font-mono text-emerald-700">{acc.username}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
