'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth, getHomeRouteForUser } from '@/context/AuthContext';

export default function HomePage() {
  const { user, loading, isAuthenticated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading) {
      if (isAuthenticated && user) {
        router.replace(getHomeRouteForUser(user));
      } else {
        router.replace('/login');
      }
    }
  }, [loading, isAuthenticated, user, router]);

  return (
    <div className="h-screen flex items-center justify-center bg-slate-50 text-xs text-slate-500">
      Mengalihkan ke halaman PoC...
    </div>
  );
}
