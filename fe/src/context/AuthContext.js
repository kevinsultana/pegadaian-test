'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest } from '@/lib/api';
import { showToast } from '@/lib/alerts';
import { startRequestLoading, finishRequestLoading } from '@/lib/loadingTracker';

const AuthContext = createContext(null);

export function getHomeRouteForUser(u) {
  if (!u) return '/login';
  if (u.role === 'ROLE_RCV') return '/wms/exec-receiving';
  if (u.role === 'ROLE_CST') {
    const out = String(u.outletCode || u.location?.code || '').toUpperCase();
    const isHub = u.location?.type === 'HUB' || out.includes('HUB');
    return isHub ? '/wms/exec-outbound' : '/wms/exec-custodian';
  }
  if (u.role === 'ROLE_SPV') return '/wms/orders';
  if (u.role === 'ROLE_AUD') return '/wms/stock-card';
  return '/wms/dashboard';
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
      localStorage.removeItem('pegadaian_scanner_id');
      localStorage.removeItem('pegadaian_outlet_code');
    }
    if (reason) showToast.error(reason);
    router.push('/login');
  }, [router]);

  useEffect(() => {
    let active = true;
    const savedToken = typeof window !== 'undefined' ? localStorage.getItem('pegadaian_token') : null;
    const savedUser = typeof window !== 'undefined' ? localStorage.getItem('pegadaian_user') : null;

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
        if (active && res?.success && res?.data) {
          setUser(res.data);
          localStorage.setItem('pegadaian_user', JSON.stringify(res.data));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const login = (newToken, newUser) => {
    setToken(newToken);
    setUser(newUser);
    if (typeof window !== 'undefined') {
      localStorage.setItem('pegadaian_token', newToken);
      localStorage.setItem('pegadaian_user', JSON.stringify(newUser));
      if (newUser.scannerId) localStorage.setItem('pegadaian_scanner_id', newUser.scannerId);
      if (newUser.outletCode) localStorage.setItem('pegadaian_outlet_code', newUser.outletCode);
    }
  };

  const switchOutlet = async (nextOutletCode, nextScannerId = null) => {
    if (typeof window === 'undefined') return { success: false };
    const prevOutlet = localStorage.getItem('pegadaian_outlet_code');
    const prevScanner = localStorage.getItem('pegadaian_scanner_id');
    const loadingToken = startRequestLoading('POST', 'Mengganti cabang aktif...');

    try {
      if (nextOutletCode) localStorage.setItem('pegadaian_outlet_code', nextOutletCode);
      if (nextScannerId) localStorage.setItem('pegadaian_scanner_id', nextScannerId);

      const res = await apiRequest('/auth/me');
      if (res?.success && res?.data) {
        setUser(res.data);
        localStorage.setItem('pegadaian_user', JSON.stringify(res.data));
        if (res.data.outletCode) localStorage.setItem('pegadaian_outlet_code', res.data.outletCode);
        if (res.data.scannerId) localStorage.setItem('pegadaian_scanner_id', res.data.scannerId);
        showToast.success(`Cabang aktif: ${res.data.outletCode} (${res.data.scannerId})`);
        router.refresh();
        return { success: true, user: res.data };
      }
      throw new Error('Gagal mengganti konteks outlet');
    } catch (err) {
      if (prevOutlet) localStorage.setItem('pegadaian_outlet_code', prevOutlet);
      else localStorage.removeItem('pegadaian_outlet_code');
      if (prevScanner) localStorage.setItem('pegadaian_scanner_id', prevScanner);
      else localStorage.removeItem('pegadaian_scanner_id');
      return { success: false, message: err.message };
    } finally {
      finishRequestLoading(loadingToken);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        logout,
        switchOutlet,
        isAuthenticated: Boolean(token && user),
        isSuperAdmin: user?.role === 'SUPER_ADMIN',
        isReadOnly: user?.role === 'ROLE_AUD',
        outletCode: user?.outletCode || user?.location?.code || 'OUTLET-VAULT',
        warehouseCode: user?.warehouseCode ?? user?.location?.warehouseCode ?? null,
        isAllView: Boolean(user?.isAllView),
        canViewAllOutlets: Boolean(user?.canViewAllOutlets),
        assignedOutlets: user?.assignedOutlets || [],
        scannerId: user?.scannerId || 'WEB-OFFICE-01',
        scanner: user?.scanner || null,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
