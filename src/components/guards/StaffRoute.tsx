import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { LoadingSpinner } from './LoadingSpinner';

/**
 * Wpuszcza do panelu wyłącznie konta z custom claims personelu
 * (`tenantId` + rola `owner` albo `staff`).
 */
export function StaffRoute({ children }: { children: ReactNode }) {
  const { user, role, tenantId, loading, logout } = useAuth();

  if (loading) return <LoadingSpinner />;
  if (!user) return <Navigate to="/login" replace />;

  if (!role || !tenantId) {
    return (
      <main className="min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-card border border-line bg-surface p-6 text-center">
          <h1 className="text-xl font-semibold text-ink">Brak dostępu do panelu</h1>
          <p className="mt-2 text-sm text-muted">
            Konto {user.email} nie jest przypisane do żadnego salonu. Jeśli to
            pomyłka, skontaktuj się z osobą, która zakładała Ci konto.
          </p>
          <button
            type="button"
            onClick={logout}
            className="mt-5 min-h-11 w-full rounded-control border border-line-strong px-4 font-medium text-ink hover:bg-soft"
          >
            Wyloguj
          </button>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
