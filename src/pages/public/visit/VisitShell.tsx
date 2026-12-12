import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Model } from '@bookingapp/shared-types';
import { contactChannels } from '@/lib/contact';
import { useSiteLinks } from '@/hooks/useSiteLinks';
import { ContactActions } from '@/components/public/ContactActions';
import { secondaryButton } from '@/components/ui/styles';

/**
 * Rama ekranu wizyty: bez wskaźnika kroków i strzałki, u góry tylko nazwa
 * salonu jako link do jego strony.
 */
export function VisitShell({ tenant, children }: { tenant: Model.Tenant; children: ReactNode }) {
  const links = useSiteLinks();
  return (
    <div className="min-h-dvh bg-page text-ink">
      <div className="mx-auto max-w-content px-page-x pb-section">
        <header className="pt-2">
          <Link
            to={links.home}
            className="-ml-2 inline-flex min-h-touch items-center rounded-control px-2 type-support text-muted underline-offset-4 hover:underline"
          >
            {tenant.displayName}
          </Link>
        </header>
        <main className="mt-4">{children}</main>
      </div>
    </div>
  );
}

/** Szare prostokąty w miejscu szczegółów wizyty (wczytywanie po tokenie). */
export function VisitSkeleton() {
  return (
    <div role="status" className="appear-delayed">
      <p className="type-support text-muted">Wczytujemy wizytę…</p>
      <div aria-hidden="true" className="mt-4 space-y-3">
        <span className="block h-8 w-2/3 rounded-control bg-soft" />
        <span className="block h-40 rounded-card bg-soft" />
        <span className="block h-action rounded-control bg-soft" />
      </div>
    </div>
  );
}

/**
 * Zły albo nieważny link: spokojny komunikat, link do salonu i kontakt.
 * Nie zdradzamy, czy wizyta kiedykolwiek istniała.
 */
export function VisitNotFound({ tenant }: { tenant: Model.Tenant }) {
  const links = useSiteLinks();
  const { hasDirectContact } = contactChannels(tenant.contact);
  return (
    <div data-testid="visit-not-found">
      <p className="type-body text-muted">
        Sprawdź, czy link jest skopiowany w całości. Jeśli masz umówioną wizytę i chcesz ją
        zmienić, skontaktuj się z salonem.
      </p>
      {hasDirectContact && (
        <div className="mt-5 rounded-card border border-line bg-surface p-card">
          <ContactActions tenant={tenant} />
        </div>
      )}
      <Link to={links.home} className={`${secondaryButton} mt-5`}>
        Strona salonu
      </Link>
    </div>
  );
}
