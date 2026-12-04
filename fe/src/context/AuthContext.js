'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest } from '@/lib/api';
import { showToast } from '@/lib/alerts';

const AuthContext = createContext(null);

const IDLE_TIMEOUT_MS = 10 * 60 * 1000; // SEC-008: 10 menit idle timeout

const CENTRAL_OVERSIGHT_ROLES = new Set([
  'SUPER_ADMIN',
  'TREASURY_PENGADAAN',
  'LOGISTIK_CIT',
  'SECURITY_HEAD',
  'INVENTORY_CONTROLLER',
  'FINANCE_OFFICER',
  'RISK_OFFICER',
  'INTERNAL_AUDITOR',
]);

export function getHomeRouteForUser(u) {
  if (!u) return '/login';
  if (u.role === 'SUPER_ADMIN') return '/admin/dashboard';
  if (u.role === 'PETUGAS_TAGGING_QC_VAULT') return '/vault/qc';
  if (u.role === 'INVENTORY_CONTROLLER') return '/stock-opname';
  if (['INTERNAL_AUDITOR', 'RISK_OFFICER', 'FINANCE_OFFICER', 'SECURITY_HEAD'].includes(u.role)) {
    return '/reports';
  }
  if (u.role === 'LOGISTIK_CIT') return '/work-orders';
  if (u.location?.type === 'HEAD_OFFICE' || u.role?.includes('VAULT') || u.role === 'TREASURY_PENGADAAN') {
    return '/ho/dashboard';
  }
  return '/outlet/dashboard';
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  const logout = useCallback((reason = null) => {
    setToken(null);
    setUser(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('pegadaian_token');
      localStorage.removeItem('pegadaian_user');
    }
    if (reason) {
      showToast.error(reason);
    }
    router.push('/login');
  }, [router]);

  useEffect(() => {
    let active = true;

    Promise.resolve().then(() => {
      if (!active) return;
      const savedToken = localStorage.getItem('pegadaian_token');
      const savedUser = localStorage.getItem('pegadaian_user');

      if (!savedToken) {
        setLoading(false);
        return;
      }

      if (savedUser) {
        try {
          setToken(savedToken);
          setUser(JSON.parse(savedUser));
        } catch {
          localStorage.removeItem('pegadaian_token');
          localStorage.removeItem('pegadaian_user');
          setLoading(false);
          return;
        }
      }

      apiRequest('/auth/me')
        .then((res) => {
          if (active && res?.success && res?.data?.user) {
            setUser(res.data.user);
            localStorage.setItem('pegadaian_user', JSON.stringify(res.data.user));
          }
        })
        .catch((err) => {
          if (err?.status !== 401) {
            console.error('Gagal memuat profil pengguna:', err);
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    });

    return () => {
      active = false;
    };
  }, []);

  // Auto-logout saat sesi idle > 10 menit
  useEffect(() => {
    if (!token || !user) return;

    let idleTimer;
    const resetTimer = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        logout('Sesi berakhir otomatis karena tidak ada aktivitas selama 10 menit.');
      }, IDLE_TIMEOUT_MS);
    };

    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      clearTimeout(idleTimer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [token, user, logout]);

  const login = async (username, password) => {
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });

    if (res.success && res.data) {
      const { token: receivedToken, user: receivedUser } = res.data;
      setToken(receivedToken);
      setUser(receivedUser);
      localStorage.setItem('pegadaian_token', receivedToken);
      localStorage.setItem('pegadaian_user', JSON.stringify(receivedUser));
      router.push(getHomeRouteForUser(receivedUser));
      return res.data;
    }
    throw new Error(res.message || 'Login gagal');
  };

  const isReadOnly = user?.role === 'INTERNAL_AUDITOR';
  const isCentralOversight = CENTRAL_OVERSIGHT_ROLES.has(user?.role);
  const warehouseCode = user?.location?.warehouseCode || (user?.location?.type === 'HEAD_OFFICE' ? '10' : '20');

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        logout,
        isReadOnly,
        isCentralOversight,
        warehouseCode,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
