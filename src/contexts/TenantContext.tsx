import { createContext, useCallback, type ReactNode } from 'react';
import type { Model } from '@bookingapp/shared-types';
import { db } from '@/lib/firebase';
import {
  fetchCategories,
  fetchServices,
  fetchStaff,
  fetchTenantBySlug,
} from '@/lib/tenantData';
import { useAsyncData } from '@/hooks/useAsyncData';

export type TenantLoadError = 'not-found' | 'load-failed';

export interface TenantContextState {
  /**
   * Adres strony salonu, od którego liczone są trasy rezerwacji: `/b/:slug`
   * albo pusty napis, gdy salon jest rozpoznany po hoście.
   */
  basePath: string;
  tenant: Model.Tenant | null;
  /** Wszystkie aktywne osoby salonu, w kolejności `order`. */
  staff: Model.Staff[];
  /** Aktywne kategorie, w kolejności `order`. */
  categories: Model.ServiceCategory[];
  /** Aktywne usługi, w kolejności `order` (w obrębie kategorii). */
  services: Model.Service[];
  loading: boolean;
  error: TenantLoadError | null;
}

// eslint-disable-next-line react-refresh/only-export-components
export const TenantContext = createContext<TenantContextState | null>(null);

/**
 * Publiczne dane salonu rozpoznanego po segmencie adresu `/b/:slug`
 * (pole `domains` jest na razie puste, więc hosta nie sprawdzamy).
 */
export function TenantProvider({
  slug,
  basePath,
  children,
}: {
  slug: string;
  basePath: string;
  children: ReactNode;
}) {
  const load = useCallback(async () => {
    const tenant = await fetchTenantBySlug(db, slug);
    if (!tenant) return null;
    const [staff, categories, services] = await Promise.all([
      fetchStaff(db, tenant.id),
      fetchCategories(db, tenant.id),
      fetchServices(db, tenant.id),
    ]);
    return { tenant, staff, categories, services };
  }, [slug]);

  const { data, loading, failed } = useAsyncData(slug || null, load);

  const error: TenantLoadError | null = loading
    ? null
    : failed
      ? 'load-failed'
      : data === null
        ? 'not-found'
        : null;

  return (
    <TenantContext.Provider
      value={{
        basePath,
        tenant: data?.tenant ?? null,
        staff: data?.staff ?? [],
        categories: data?.categories ?? [],
        services: data?.services ?? [],
        loading,
        error,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
}
