import { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import { useTenant } from '@/hooks/useTenant';
import { contactChannels } from '@/lib/contact';
import { serviceAnchorId } from '@/lib/services';
import { StaffList } from '@/components/public/StaffList';
import { ServiceCatalog } from '@/components/public/ServiceCatalog';

/**
 * Neutralna strona salonu dla motywów bez własnego wyglądu w aplikacji.
 * Wyłącznie tokeny motywu i dane z bazy — żadnych treści konkretnego salonu.
 * Projektowana na ekran 375 px.
 */
export function DefaultTenantPage() {
  const { tenant, staff, categories, services } = useTenant();
  const [openServiceId, setOpenServiceId] = useState<string | null>(null);

  // Po rozwinięciu usługi (także z odesłania „na zapytanie" → konsultacja)
  // przewijamy do jej karty. Płynność przewijania kontroluje CSS
  // (`scroll-behavior` z wyjątkiem dla `prefers-reduced-motion`).
  useEffect(() => {
    if (!openServiceId) return;
    document
      .getElementById(serviceAnchorId(openServiceId))
      ?.scrollIntoView({ block: 'start' });
  }, [openServiceId]);

  if (!tenant) return null;
  const { address } = contactChannels(tenant.contact);

  return (
    <div className="min-h-screen bg-page text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto max-w-2xl px-4 py-8">
          <h1 className="font-display text-3xl font-semibold text-ink">
            {tenant.displayName}
          </h1>
          {tenant.tagline && <p className="mt-1 text-muted">{tenant.tagline}</p>}
          {address && (
            <p className="mt-3 flex items-start gap-2 text-sm text-muted">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {address}
            </p>
          )}
          <a
            href="#uslugi"
            className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-medium text-on-accent hover:bg-accent-hover"
          >
            Zobacz usługi
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-10 px-4 py-8">
        {staff.length > 0 && (
          <section aria-labelledby="zespol">
            <h2 id="zespol" className="font-display text-2xl font-semibold text-ink">
              {staff.length > 1 ? 'Zespół' : 'Kto Cię przyjmie'}
            </h2>
            <div className="mt-4">
              <StaffList staff={staff} />
            </div>
          </section>
        )}

        <section id="uslugi" aria-labelledby="uslugi-naglowek" className="scroll-mt-4">
          <h2
            id="uslugi-naglowek"
            className="font-display text-2xl font-semibold text-ink"
          >
            Usługi
          </h2>
          <div className="mt-4">
            <ServiceCatalog
              tenant={tenant}
              staff={staff}
              categories={categories}
              services={services}
              openServiceId={openServiceId}
              onOpenChange={setOpenServiceId}
            />
          </div>
        </section>
      </main>
    </div>
  );
}
