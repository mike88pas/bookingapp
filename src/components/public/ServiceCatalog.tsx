import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Model } from '@bookingapp/shared-types';
import {
  categoryAnchorId,
  categoryPerformer,
  groupServicesByCategory,
  hasFromPriceService,
  hasServiceWithoutPrice,
  isRequestOnly,
  PRICE_IN_SALON_NOTE,
  requestBadge,
  serviceDurationLabel,
  servicePriceLabel,
} from '@/lib/services';
import { serviceEntryPath, servicePerformers } from '@/lib/bookingFlow';
import { IN_APP_STATE, useSiteLinks } from '@/hooks/useSiteLinks';
import { card } from '@/components/ui/styles';
import { CategoryNav } from './CategoryNav';

interface ServiceCatalogProps {
  staff: Model.Staff[];
  categories: Model.ServiceCategory[];
  services: Model.Service[];
  /** Czy salon podał telefon — od tego zależy etykieta usług bez rezerwacji online. */
  hasPhone: boolean;
  /** Objaśnienie cen „od" z tekstów salonu; pokazywane, gdy któraś usługa ma cenę „od". */
  priceFromNote?: string | null;
}

/** Twarda spacja przed „·": separator nigdy nie zostaje sam na końcu linii. */
const SEPARATOR = ' · ';

/**
 * Krok 1 rezerwacji: jedna przewijana lista usług w kategoriach salonu
 * (kolejność `order`), z przyklejonym paskiem kategorii. Cały wiersz usługi
 * jest celem dotyku i prowadzi do flow.
 */
export function ServiceCatalog({
  staff,
  categories,
  services,
  hasPhone,
  priceFromNote = null,
}: ServiceCatalogProps) {
  const groups = groupServicesByCategory(categories, services);

  if (groups.length === 0) {
    return (
      <p className={`${card} p-card type-body text-muted`}>
        Lista usług pojawi się tutaj wkrótce.
      </p>
    );
  }

  const showPerformers = staff.length > 1;

  return (
    <>
      {hasServiceWithoutPrice(services) && (
        <p className="mt-1 type-support text-muted">{PRICE_IN_SALON_NOTE}</p>
      )}
      {priceFromNote && hasFromPriceService(services) && (
        <p className="mt-1 type-support text-muted" data-testid="price-from-note">
          {priceFromNote}
        </p>
      )}

      {/* Pasek musi być bezpośrednim dzieckiem sekcji usług — inaczej się nie przyklei. */}
      <CategoryNav
        items={groups.map((group) => ({
          sectionId: categoryAnchorId(group.category?.id ?? null),
          label: group.category?.name ?? 'Pozostałe',
        }))}
      />

      <div className="mt-5 space-y-6">
        {groups.map((group) => {
          const sectionId = categoryAnchorId(group.category?.id ?? null);
          const headingId = `${sectionId}-naglowek`;
          const performer = showPerformers
            ? categoryPerformer(group.services, staff)
            : null;
          return (
            <section
              key={sectionId}
              id={sectionId}
              aria-labelledby={headingId}
              className="scroll-mt-[calc(var(--spacing-touch)+1.5rem)]"
            >
              <h3
                id={headingId}
                tabIndex={-1}
                data-section-heading
                data-route-focus
                className="type-section-title text-ink"
              >
                {group.category?.name ?? 'Pozostałe usługi'}
              </h3>
              {performer && (
                <p className="mt-0.5 type-support text-muted">
                  Przyjmuje: {performer.displayName}
                </p>
              )}
              {group.category?.description && (
                <p className="mt-1 type-support text-muted">
                  {group.category.description}
                </p>
              )}
              <ul className={`${card} mt-2.5 divide-y divide-line`}>
                {group.services.map((service) => (
                  <ServiceRow
                    key={service.id}
                    service={service}
                    staff={staff}
                    hasPhone={hasPhone}
                    showPerformers={showPerformers && !performer}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}

interface ServiceRowProps {
  service: Model.Service;
  staff: Model.Staff[];
  /** Osoby w wierszu — tylko gdy kategorii nie wykonuje jedna osoba. */
  showPerformers: boolean;
  hasPhone: boolean;
}

function ServiceRow({ service, staff, showPerformers, hasPhone }: ServiceRowProps) {
  const links = useSiteLinks();
  const request = isRequestOnly(service);
  const meta = request
    ? []
    : [serviceDurationLabel(service), servicePriceLabel(service)].filter(
        (part): part is string => part !== null
      );
  const performers = showPerformers ? servicePerformers(service, staff) : [];

  return (
    <li className="first:[&>a]:rounded-t-card last:[&>a]:rounded-b-card">
      <Link
        to={links.to(serviceEntryPath(service, staff))}
        state={IN_APP_STATE}
        className="flex min-h-touch items-center gap-3 px-card py-2.5 -outline-offset-2 transition-colors duration-fast ease-standard hover:bg-soft"
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className="type-item-title text-ink">{service.name}</span>
            {request && (
              <span className="mt-0.5 shrink-0 rounded-pill bg-soft px-2.5 py-0.5 type-support font-medium text-ink">
                {requestBadge(service, hasPhone)}
              </span>
            )}
          </span>
          {meta.length > 0 && (
            <span className="block type-body type-numeric text-ink">
              {meta.join(SEPARATOR)}
            </span>
          )}
          {service.description && (
            <span className="mt-0.5 line-clamp-2 type-support text-muted">
              {service.description}
            </span>
          )}
          {performers.length > 0 && (
            <span className="mt-0.5 block type-support text-muted">
              Przyjmuje: {performers.map((p) => p.displayName).join(', ')}
            </span>
          )}
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
      </Link>
    </li>
  );
}
