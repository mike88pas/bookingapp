import { MapPin } from 'lucide-react';
import { useTenant } from '@/hooks/useTenant';
import { useRouteScreen } from '@/hooks/useRouteScreen';
import { contactChannels } from '@/lib/contact';
import { salonTexts } from '@/lib/salonTexts';
import { StaffList } from '@/components/public/StaffList';
import { StaffHours } from '@/components/public/StaffHours';
import { ServiceCatalog } from '@/components/public/ServiceCatalog';
import { ContactActions } from '@/components/public/ContactActions';
import { card } from '@/components/ui/styles';

/**
 * Neutralna strona salonu dla motywów bez własnego wyglądu w aplikacji:
 * zwarty nagłówek, od razu usługi (krok 1 rezerwacji), a zespół, godziny
 * przyjęć i kontakt na dole. Wyłącznie tokeny motywu i dane z bazy — żadnych
 * treści konkretnego salonu. Projektowana na ekran 375 px.
 */
export function DefaultTenantPage() {
  const { tenant, staff, categories, services } = useTenant();
  const headingRef = useRouteScreen(tenant?.displayName ?? '');

  if (!tenant) return null;
  const { address, hasDirectContact } = contactChannels(tenant.contact);

  return (
    <div className="min-h-dvh bg-page text-ink">
      <header className="mx-auto max-w-content px-page-x pt-6">
        <h1
          ref={headingRef}
          tabIndex={-1}
          data-route-focus
          className="type-screen-title text-ink"
        >
          {tenant.displayName}
        </h1>
        {tenant.tagline && <p className="type-body text-muted">{tenant.tagline}</p>}
        {address && (
          <p className="mt-1 flex items-start gap-1.5 type-support text-muted">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {address}
          </p>
        )}
      </header>

      <main className="mx-auto max-w-content space-y-section px-page-x pt-6 pb-section">
        <section aria-labelledby="uslugi-naglowek">
          <h2 id="uslugi-naglowek" className="type-section-title text-ink">
            Usługi
          </h2>
          <ServiceCatalog
            staff={staff}
            categories={categories}
            services={services}
            hasPhone={Boolean(tenant.contact?.phone?.trim())}
            priceFromNote={salonTexts(tenant).priceFromNote}
          />
        </section>

        {staff.length > 0 && (
          <section aria-labelledby="zespol-naglowek">
            <h2 id="zespol-naglowek" className="type-section-title text-ink">
              {staff.length > 1 ? 'Zespół' : 'Kto Cię przyjmie'}
            </h2>
            <div className="mt-3">
              <StaffList staff={staff} />
            </div>
          </section>
        )}

        {staff.length > 0 && (
          <section aria-labelledby="godziny-naglowek">
            <h2 id="godziny-naglowek" className="type-section-title text-ink">
              Godziny przyjęć
            </h2>
            <div className={`${card} mt-3 divide-y divide-line`}>
              {staff.map((person) => (
                <div key={person.id} className="p-card">
                  <StaffHours tenant={tenant} person={person} showName={staff.length > 1} />
                </div>
              ))}
            </div>
          </section>
        )}

        {(hasDirectContact || address) && (
          <section aria-labelledby="kontakt-naglowek">
            <h2 id="kontakt-naglowek" className="type-section-title text-ink">
              Kontakt
            </h2>
            <div className={`${card} mt-3 space-y-4 p-card`}>
              <ContactActions tenant={tenant} />
              {address && (
                <p className="flex items-start gap-2 type-body text-ink">
                  <MapPin className="mt-1 size-4 shrink-0 text-muted" aria-hidden="true" />
                  {address}
                </p>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
