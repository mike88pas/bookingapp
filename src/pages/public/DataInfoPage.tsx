import { Link } from 'react-router-dom';
import { useTenant } from '@/hooks/useTenant';
import { useRouteScreen } from '@/hooks/useRouteScreen';
import { useSiteLinks } from '@/hooks/useSiteLinks';
import { contactChannels } from '@/lib/contact';
import { ContactActions } from '@/components/public/ContactActions';
import { secondaryButton } from '@/components/ui/styles';
import { VisitShell } from './visit/VisitShell';

/**
 * „Informacja o danych" — ZAŚLEPKA.
 *
 * TODO(Michał): właściwą treść (administrator danych z nazwą prawną, cel
 * i podstawa przetwarzania, okres przechowywania, prawa osoby, kontakt)
 * dostarcza salon i zatwierdza Michał. Do tego czasu strona mówi wprost, że
 * treść jest w przygotowaniu, i odsyła do salonu. Patrz `lib/consent.ts`.
 */
export function DataInfoPage() {
  const { tenant } = useTenant();
  const links = useSiteLinks();
  const heading = 'Informacja o danych';
  const headingRef = useRouteScreen(tenant ? `${heading} — ${tenant.displayName}` : heading);
  if (!tenant) return null;
  const { hasDirectContact } = contactChannels(tenant.contact);

  return (
    <VisitShell tenant={tenant}>
      <h1 ref={headingRef} tabIndex={-1} data-route-focus className="type-screen-title text-ink">
        {heading}
      </h1>
      <p className="mt-4 type-body text-ink">
        Pełna informacja o przetwarzaniu danych osobowych jest w przygotowaniu.
      </p>
      <p className="mt-3 type-body text-muted">
        Dane z formularza rezerwacji (imię, telefon, opcjonalnie e-mail i uwaga) służą wyłącznie
        do umówienia i obsługi wizyty w salonie {tenant.displayName}. W sprawach dotyczących
        Twoich danych skontaktuj się z salonem.
      </p>
      {hasDirectContact && (
        <div className="mt-5 rounded-card border border-line bg-surface p-card">
          <ContactActions tenant={tenant} />
        </div>
      )}
      <Link to={links.home} className={`${secondaryButton} mt-5`}>
        Strona salonu
      </Link>
    </VisitShell>
  );
}
