import { Link, useParams } from 'react-router-dom';
import { TenantProvider } from '@/contexts/TenantContext';
import { useTenant } from '@/hooks/useTenant';
import { useDocumentTheme } from '@/hooks/useDocumentTheme';
import { DEFAULT_THEME, resolveThemeId } from '@/themes/registry';
import { ThemedTenantPage } from '@/themes/ThemedTenantPage';
import { LoadingSpinner } from '@/components/guards/LoadingSpinner';
import { DefaultTenantPage } from './DefaultTenantPage';

function TenantContent() {
  const { tenant, loading, error } = useTenant();
  const themeId = tenant ? resolveThemeId(tenant.theme) : null;
  useDocumentTheme(themeId, tenant?.displayName ?? null);

  if (loading) return <LoadingSpinner />;

  if (error || !tenant || !themeId) {
    return (
      <main className="min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-sm text-center">
          <h1 className="text-xl font-semibold text-ink">
            {error === 'load-failed'
              ? 'Nie udało się wczytać strony'
              : 'Nie znaleźliśmy takiego salonu'}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {error === 'load-failed'
              ? 'Sprawdź połączenie z internetem i spróbuj ponownie.'
              : 'Sprawdź, czy adres strony jest wpisany poprawnie.'}
          </p>
          {error === 'load-failed' ? (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 min-h-11 rounded-xl bg-accent px-5 font-medium text-on-accent hover:bg-accent-hover"
            >
              Spróbuj ponownie
            </button>
          ) : (
            <Link
              to="/"
              className="mt-5 inline-flex min-h-11 items-center rounded-xl border border-line-strong px-5 font-medium text-ink hover:bg-soft"
            >
              Strona główna
            </Link>
          )}
        </div>
      </main>
    );
  }

  if (themeId === DEFAULT_THEME) return <DefaultTenantPage />;
  return <ThemedTenantPage themeId={themeId} />;
}

export function TenantPage() {
  const { tenantSlug = '' } = useParams<{ tenantSlug: string }>();
  return (
    <TenantProvider slug={tenantSlug}>
      <TenantContent />
    </TenantProvider>
  );
}
