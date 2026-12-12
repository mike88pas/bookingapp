import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { TenantProvider } from '@/contexts/TenantContext';
import { useTenant } from '@/hooks/useTenant';
import { useDocumentTheme } from '@/hooks/useDocumentTheme';
import { useSiteLinks } from '@/hooks/useSiteLinks';
import { SERVICE_SEGMENT } from '@/lib/bookingFlow';
import { DATA_INFO_SEGMENT } from '@/lib/consent';
import { VISIT_SEGMENT } from '@/lib/visitLink';
import { DEFAULT_THEME, resolveThemeId } from '@/themes/registry';
import { ThemedTenantPage } from '@/themes/ThemedTenantPage';
import { LoadingSpinner } from '@/components/guards/LoadingSpinner';
import { primaryButton, secondaryButton } from '@/components/ui/styles';
import { DefaultTenantPage } from './DefaultTenantPage';
import { ServiceEntry, ServiceStep } from './flow/ServiceRoutes';
import { DataInfoPage } from './DataInfoPage';
import { RESCHEDULE_SEGMENT, VisitPage } from './visit/VisitPage';
import { VisitReschedulePage } from './visit/VisitReschedulePage';

/**
 * Trasy salonu — wszystkie WZGLĘDNE wobec miejsca zamontowania, więc ten sam
 * zestaw działa pod `/b/:slug/*` i (docelowo) pod `/*` na domenie salonu:
 *
 *   (pusty)                      katalog usług na stronie salonu (krok 1)
 *   usluga/:serviceId            link do usługi: ekran „na zapytanie" albo
 *                                przeniesienie na pierwszy brakujący krok
 *   usluga/:serviceId/wariant    krok wariantu
 *   usluga/:serviceId/osoba      krok osoby          ?wariant=
 *   usluga/:serviceId/termin     krok terminu        ?wariant=&osoba=
 *   usluga/:serviceId/dane       krok danych         ?wariant=&osoba=&data=&godzina=
 *                                (formularz; rezerwację zapisuje `createBooking`)
 *   wizyta/:bookingId            ekran wizyty: po rezerwacji i z linku   #t=<token>
 *   wizyta/:bookingId/termin     zmiana terminu wizyty  ?data=&godzina=  #t=<token>
 *   informacja-o-danych          informacja o przetwarzaniu danych (zaślepka)
 *
 * Token zarządzania wizytą stoi wyłącznie we fragmencie adresu (po `#`).
 *
 * Każdy inny adres (stare linki do voucherów i powrotu z płatności — kod
 * uśpiony, zasada twarda 8) prowadzi na stronę salonu.
 */
function TenantRoutes() {
  const { tenant, loading, error } = useTenant();
  const links = useSiteLinks();
  const themeId = tenant ? resolveThemeId(tenant.theme) : null;
  const themeReady = useDocumentTheme(themeId);

  if (loading) return <LoadingSpinner />;

  if (error || !tenant || !themeId) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-page-x">
        <div className="w-full max-w-sm text-center">
          <h1 className="type-section-title text-ink">
            {error === 'load-failed'
              ? 'Nie udało się wczytać strony'
              : 'Nie znaleźliśmy takiego salonu'}
          </h1>
          <p className="mt-2 type-support text-muted">
            {error === 'load-failed'
              ? 'Sprawdź połączenie z internetem i spróbuj ponownie.'
              : 'Sprawdź, czy adres strony jest wpisany poprawnie.'}
          </p>
          {error === 'load-failed' ? (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className={`${primaryButton} mt-5`}
            >
              Spróbuj ponownie
            </button>
          ) : (
            <Link to="/" className={`${secondaryButton} mt-5`}>
              Strona główna
            </Link>
          )}
        </div>
      </main>
    );
  }

  if (!themeReady) return <LoadingSpinner />;

  return (
    <Routes>
      <Route
        index
        element={
          themeId === DEFAULT_THEME ? (
            <DefaultTenantPage />
          ) : (
            <ThemedTenantPage themeId={themeId} />
          )
        }
      />
      <Route path={`${SERVICE_SEGMENT}/:serviceId`} element={<ServiceEntry />} />
      <Route path={`${SERVICE_SEGMENT}/:serviceId/:step`} element={<ServiceStep />} />
      <Route path={`${VISIT_SEGMENT}/:bookingId`} element={<VisitPage />} />
      <Route
        path={`${VISIT_SEGMENT}/:bookingId/${RESCHEDULE_SEGMENT}`}
        element={<VisitReschedulePage />}
      />
      <Route path={DATA_INFO_SEGMENT} element={<DataInfoPage />} />
      <Route path="*" element={<Navigate to={links.home} replace />} />
    </Routes>
  );
}

interface TenantSiteProps {
  slug: string;
  /** Adres, pod którym zamontowano trasy salonu: `/b/:slug` albo pusty napis. */
  basePath: string;
}

/** Publiczne strony jednego salonu: dane, motyw i trasy rezerwacji. */
export function TenantSite({ slug, basePath }: TenantSiteProps) {
  return (
    <TenantProvider slug={slug} basePath={basePath}>
      <TenantRoutes />
    </TenantProvider>
  );
}

/** Salon rozpoznany po segmencie adresu: `/b/:tenantSlug/*`. */
export function SlugTenantSite() {
  const { tenantSlug = '' } = useParams<{ tenantSlug: string }>();
  return <TenantSite slug={tenantSlug} basePath={`/b/${tenantSlug}`} />;
}
