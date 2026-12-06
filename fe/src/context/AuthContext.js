'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest } from '@/lib/api';
import { showToast } from '@/lib/alerts';

const AuthContext = createContext(null);

export function getHomeRouteForUser(u) {
  if (!u) return '/login';
  if (u.role === 'ROLE_RCV') return '/wms/exec-receiving';
  if (u.role === 'ROLE_CST') {
    const out = u.outletCode || u.location?.code;
    return out === 'OUTLET-HUB' ? '/wms/exec-outbound' : '/wms/exec-custodian';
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

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        logout,
        isAuthenticated: Boolean(token && user),
        isSuperAdmin: user?.role === 'SUPER_ADMIN',
        isReadOnly: user?.role === 'ROLE_AUD',
        outletCode: user?.outletCode || user?.location?.code || 'OUTLET-VAULT',
        scannerId: user?.scannerId || 'WEB-SCANNER-01',
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
