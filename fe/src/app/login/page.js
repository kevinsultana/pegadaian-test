'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, LogIn, User, ScanLine, Building2, ShieldCheck, Loader2 } from 'lucide-react';
import { useAuth, getHomeRouteForUser } from '@/context/AuthContext';
import { apiRequest } from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { AppSelect } from '@/components/ui';

const DEMO_ACCOUNTS = [
  { label: 'Super Admin (All Access)', username: 'admin', role: 'SUPER_ADMIN', outlet: 'OUTLET-VAULT', scanner: 'WEB-OFFICE-01' },
  { label: 'SPV Ops & Procurement — Multi-Outlet (ROLE_SPV)', username: 'spv_ops', role: 'ROLE_SPV', outlet: 'OUTLET-VAULT', scanner: 'WEB-OFFICE-01' },
  { label: 'Kepala Gudang / Admin — Multi-Outlet (ROLE_ADM)', username: 'adm_vault', role: 'ROLE_ADM', outlet: 'OUTLET-VAULT', scanner: 'WEB-OFFICE-01' },
  { label: 'Petugas Preparasi Vault (ROLE_RCV)', username: 'rcv_vault', role: 'ROLE_RCV', outlet: 'OUTLET-VAULT', scanner: 'SCN-RCV-01' },
  { label: 'Petugas Penyimpan Vault (ROLE_CST)', username: 'cst_vault', role: 'ROLE_CST', outlet: 'OUTLET-VAULT', scanner: 'SCN-CST-01' },
  { label: 'Petugas Penyimpan Hub RFID — Multi-Hub (ROLE_CST)', username: 'cst_hub', role: 'ROLE_CST', outlet: 'JKT-HUB', scanner: 'SCN-HUB-01' },
  { label: 'Internal Auditor Read-Only (ROLE_AUD)', username: 'auditor', role: 'ROLE_AUD', outlet: 'OUTLET-VAULT', scanner: 'WEB-OFFICE-01' },
];

export default function LoginPage() {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('Password123!');
  const [outletCode, setOutletCode] = useState('OUTLET-VAULT');
  const [scannerId, setScannerId] = useState('WEB-OFFICE-01');
  const [loginOptions, setLoginOptions] = useState({ locations: [], scanners: [] });
  const [submitting, setSubmitting] = useState(false);
  const { login } = useAuth();
  const router = useRouter();

  useEffect(() => {
    let active = true;
    apiRequest('/auth/login-options')
      .then((res) => {
        if (!active || !res?.success || !res?.data) return;
        const locs = res.data.locations || [];
        const scns = res.data.scanners || [];
        setLoginOptions({ locations: locs, scanners: scns });
        if (locs.length > 0) {
          setOutletCode((prev) => (locs.some((l) => l.code === prev) ? prev : locs[0].code));
        }
        if (scns.length > 0) {
          setScannerId((prev) => (scns.some((s) => s.scannerCode === prev) ? prev : scns[0].scannerCode));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const outletOptions = useMemo(() => {
    if (loginOptions.locations.length > 0) {
      return loginOptions.locations.map((l) => ({
        value: l.code,
        label: `${l.code} (WH ${l.warehouseCode}) — ${l.name}`,
      }));
    }
    return [
      { value: 'OUTLET-VAULT', label: 'OUTLET-VAULT (WH 10)' },
      { value: 'JKT-HUB', label: 'JKT-HUB (WH 20)' },
      { value: 'SBY-HUB', label: 'SBY-HUB (WH 21)' },
    ];
  }, [loginOptions.locations]);

  const scannerOptions = useMemo(() => {
    if (loginOptions.scanners.length === 0) {
      return [
        { value: 'WEB-OFFICE-01', label: 'WEB-OFFICE-01 [WEB_BROWSER] — Semua Outlet' },
        { value: 'SCN-RCV-01', label: 'SCN-RCV-01 [QR_OFFLINE] — OUTLET-VAULT' },
        { value: 'SCN-TRF-01', label: 'SCN-TRF-01 [RFID_PRINTER_ENCODER] — OUTLET-VAULT' },
        { value: 'SCN-CST-01', label: 'SCN-CST-01 [QR_OFFLINE] — OUTLET-VAULT' },
        { value: 'SCN-HUB-01', label: 'SCN-HUB-01 [RFID_HANDHELD] — JKT-HUB' },
        { value: 'SCN-SBY-01', label: 'SCN-SBY-01 [RFID_GATE] — SBY-HUB' },
      ];
    }

    const matching = loginOptions.scanners.filter(
      (s) => !s.location || s.location.code === outletCode
    );
    const others = loginOptions.scanners.filter(
      (s) => s.location && s.location.code !== outletCode
    );

    const toOpt = (s, mismatch = false) => ({
      value: s.scannerCode,
      label: `${s.scannerCode} [${s.techType}] — ${s.location ? s.location.code : 'Semua Outlet'} (${(s.allowedRoles || []).join('/')})${mismatch ? ' • Beda Outlet' : ''}`,
    });

    return [
      ...matching.map((s) => toOpt(s, false)),
      ...others.map((s) => toOpt(s, true)),
    ];
  }, [loginOptions.scanners, outletCode]);

  const handleOutletChange = (nextCode) => {
    setOutletCode(nextCode);
    const matchedDemo = DEMO_ACCOUNTS.find((a) => a.username === username);
    const targetRole = matchedDemo?.role || null;
    const candidate = loginOptions.scanners.find((s) => {
      const outletOk = !s.location || s.location.code === nextCode;
      const roleOk = !targetRole || targetRole === 'SUPER_ADMIN' || (s.allowedRoles || []).includes(targetRole);
      const isOfficeRole = targetRole && ['SUPER_ADMIN', 'ROLE_SPV', 'ROLE_ADM', 'ROLE_AUD'].includes(targetRole);
      if (isOfficeRole) return s.techType === 'WEB_BROWSER';
      return outletOk && s.location && roleOk;
    });
    if (candidate) setScannerId(candidate.scannerCode);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password, outletCode, scannerId }),
      });

      if (res?.success && res?.data?.token) {
        login(res.data.token, res.data.user);
        showToast.success(`Selamat datang, ${res.data.user.fullName} (${res.data.user.outletCode} • ${res.data.user.scannerId})`);
        router.push(getHomeRouteForUser(res.data.user));
      } else {
        showToast.error(res?.message || 'Login gagal');
      }
    } catch (err) {
      showToast.error(err.message || 'Username / password / outlet / scanner ditolak');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-white/95 backdrop-blur rounded-3xl shadow-2xl border border-emerald-100 overflow-hidden grid grid-cols-1 md:grid-cols-5">
        <div className="md:col-span-3 p-7">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shadow-lg">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 leading-tight">Khazanah Emas Pegadaian</h1>
              <p className="text-xs text-slate-500">Masuk dengan akun, cabang, dan perangkat scanner</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Username</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-600 focus:outline-none"
                  placeholder="username"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-600 focus:outline-none"
                  placeholder="Password123!"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5" /> Cabang / Outlet
                </label>
                <AppSelect
                  value={outletCode}
                  onValueChange={handleOutletChange}
                  options={outletOptions}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1">
                  <ScanLine className="w-3.5 h-3.5" /> Perangkat Scanner
                </label>
                <AppSelect
                  value={scannerId}
                  onValueChange={(val) => setScannerId(val)}
                  options={scannerOptions}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60 shadow-lg shadow-emerald-700/20"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
              {submitting ? 'Memeriksa akses...' : 'Masuk'}
            </button>
          </form>
        </div>

        <div className="md:col-span-2 bg-slate-50 border-t md:border-t-0 md:border-l border-slate-200 p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Akun Demo
            </h2>
            <div className="space-y-1.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.username}
                  type="button"
                  onClick={() => {
                    setUsername(acc.username);
                    setPassword('Password123!');
                    setOutletCode(acc.outlet);
                    setScannerId(acc.scanner);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl border text-xs transition ${
                    username === acc.username
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-900 font-semibold'
                      : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <div className="truncate">{acc.label}</div>
                  <div className="text-[10px] text-slate-500 font-mono truncate">
                    {acc.username} • {acc.outlet} • {acc.scanner}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-200 text-[11px] text-slate-500">
            Default password semua akun demo: <code className="font-mono font-bold text-slate-700">Password123!</code>
          </div>
        </div>
      </div>
    </div>
  );
}
