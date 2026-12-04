'use client';

import React, { useState, useEffect } from 'react';
import { useAuth, getHomeRouteForUser } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { showToast, alertError } from '@/lib/alerts';
import {
  ShieldCheck,
  Lock,
  User,
  AlertCircle,
  Loader2,
  ArrowRight,
  Eye,
  EyeOff,
} from 'lucide-react';

export default function LoginPage() {
  const { user, login } = useAuth();
  const router = useRouter();

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('Password123!');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Quick switch role preset untuk akun uji V2.1 (Master Data Uji)
  const presets = [
    { label: 'System Admin (AD01)', u: 'admin', desc: 'Konfigurasi Sistem, Lokasi Unotek, & 16 Role' },
    { label: 'Kepala Vault (KV01)', u: 'kv01', desc: 'Approver MFA WO-RCV, WO-TRF, WO-RTV, WO-DFR' },
    { label: 'Supervisor Vault (SV01)', u: 'sv01', desc: 'Verifikator WO Vault & Approver Putaway/Internal' },
    { label: 'Petugas Vault (PV01)', u: 'pv01', desc: 'Maker WO & Pelaksana Operasional Gudang 10' },
    { label: 'QC Vault (QV01)', u: 'qv01', desc: 'Tagging QR & Quality Check (10-T1x)' },
    { label: 'Kepala Hub H01 (KH01)', u: 'kh01', desc: 'Pengesahan WO-TRF/WO-RTV & EOD Hub (20)' },
    { label: 'Kasir Hub H01 (KS01)', u: 'ks01', desc: 'WO-RCH (Buyback/Gadai/Titipan) & WO-ISH' },
    { label: 'Internal Auditor (IA01)', u: 'ia01', desc: 'Akses Baca Penuh (Read-Only) & Audit Trail' },
  ];

  useEffect(() => {
    if (user) {
      router.push(getHomeRouteForUser(user));
    }
  }, [user, router]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    const toastId = showToast.loading('Memverifikasi kredensial...');

    try {
      const res = await login(username, password);
      showToast.dismiss(toastId);
      showToast.success(`Selamat datang, ${res.user?.fullName || username}`);
    } catch (err) {
      showToast.dismiss(toastId);
      const errMsg = err.message || 'Gagal masuk. Periksa username dan password.';
      setError(errMsg);
      showToast.error(errMsg);
      alertError('Autentikasi Gagal', errMsg);
    } finally {
      setLoading(false);
    }
  };

  const selectPreset = (presetUsername) => {
    setUsername(presetUsername);
    setPassword('Password123!');
    setError('');
  };

  return (
    <div className="min-h-screen bg-[#f4f6f8] flex flex-col justify-center items-center px-4 py-6 sm:py-10">
      <div className="w-full max-w-5xl bg-white border border-[#e2e5e9] rounded-lg shadow-xs overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Brand & System Context Panel */}
        <div className="lg:col-span-5 bg-[#00522c] text-white p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2.5 mb-6">
              <div className="w-9 h-9 rounded-md bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="text-xs font-mono uppercase tracking-wider text-emerald-200">
                  PT Pegadaian
                </div>
                <div className="text-sm font-semibold text-white">Smart Vault</div>
              </div>
            </div>

            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-white">
              Sistem Khazanah Emas Terintegrasi
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/85 mt-2 leading-relaxed">
              Portal operasional penyimpanan logam mulia Vault Pusat (QR Code) dan Hub Cabang (RFID UHF) dengan kontrol Work Order &amp; Audit Trail terpadu.
            </p>
          </div>

          <div className="hidden lg:block pt-6 mt-8 border-t border-white/15 space-y-2 text-xs text-emerald-100/80">
            <div className="flex items-center justify-between">
              <span>Vault Sentral (10)</span>
              <span className="font-mono text-white">QR + QC XRF</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Hub Cabang (20+)</span>
              <span className="font-mono text-white">RFID UHF + Exit Gate</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Kontrol Transaksi</span>
              <span className="font-mono text-white">Work Order &amp; BASO</span>
            </div>
            <div className="pt-3 text-[11px] text-emerald-200/70">
              &copy; 2026 PT Pegadaian &bull; Internal Enterprise Portal
            </div>
          </div>
        </div>

        {/* Right Form & Quick Demo Role Picker */}
        <div className="lg:col-span-7 p-6 sm:p-8">
          <div className="mb-5">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900">
              Masuk Akun Petugas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Gunakan kredensial sesuai lokasi unit dan peran RBAC Anda.
            </p>
          </div>

          {error && (
            <div className="mb-4 flex items-center gap-2.5 bg-rose-50 border border-rose-200 text-rose-700 px-3.5 py-2.5 rounded-md text-xs sm:text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-username" className="block text-xs font-medium text-slate-700 mb-1.5">
                Username
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <User className="w-4 h-4" />
                </div>
                <input
                  id="login-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username"
                  className="w-full min-h-[44px] pl-9 pr-3.5 bg-white border border-slate-300 rounded-md placeholder-slate-400 text-sm text-slate-900 focus:outline-none focus:border-[#006838] focus:ring-2 focus:ring-[#006838]/15"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full min-h-[44px] pl-9 pr-11 bg-white border border-slate-300 rounded-md placeholder-slate-400 text-sm text-slate-900 focus:outline-none focus:border-[#006838] focus:ring-2 focus:ring-[#006838]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 px-4 bg-[#006838] hover:bg-[#00522c] text-white text-sm font-semibold rounded-md flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Memverifikasi Akses...</span>
                </>
              ) : (
                <>
                  <span>Masuk ke Sistem</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Quick Demo Role Picker */}
          <div className="mt-6 pt-5 border-t border-[#e2e5e9]">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2.5">
              Simulasi Akses Cepat (Akun Demo)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {presets.map((p) => {
                const selected = username === p.u;
                return (
                  <button
                    key={p.u}
                    type="button"
                    onClick={() => selectPreset(p.u)}
                    className={`text-left px-3 py-2 min-h-[44px] rounded-md border text-xs transition-colors flex items-center justify-between gap-2 ${
                      selected
                        ? 'bg-[#edf7f1] border-[#006838] text-slate-900'
                        : 'bg-slate-50 border-[#e2e5e9] hover:border-slate-300 text-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{p.label}</div>
                      <div className="text-[11px] text-slate-500 truncate">{p.desc}</div>
                    </div>
                    <span className="text-[10px] font-mono bg-white text-slate-700 px-1.5 py-0.5 rounded border border-slate-200 shrink-0">
                      {p.u}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="lg:hidden text-center mt-4 text-[11px] text-slate-400">
        &copy; 2026 PT Pegadaian &bull; Sistem Khazanah Emas Terintegrasi
      </div>
    </div>
  );
}
