import { Clock } from 'lucide-react';
import type { Model } from '@bookingapp/shared-types';
import {
  findConsultationFor,
  formatDuration,
  groupServicesByCategory,
  isBookableOnline,
  isRequestOnly,
  serviceAnchorId,
  serviceDurationLabel,
  servicePriceLabel,
  variantDurationMin,
  variantPriceLabel,
} from '@/lib/services';
import { ServiceBookingPanel } from '@/components/booking/ServiceBookingPanel';
import { BookingUnavailable } from '@/components/booking/BookingUnavailable';

interface ServiceCatalogProps {
  tenant: Model.Tenant;
  staff: Model.Staff[];
  categories: Model.ServiceCategory[];
  services: Model.Service[];
  /** Usługa z rozwiniętymi krokami rezerwacji. */
  openServiceId: string | null;
  onOpenChange: (serviceId: string | null) => void;
}

/** Lista usług pogrupowana w kategorie salonu, w kolejności `order`. */
export function ServiceCatalog({
  tenant,
  staff,
  categories,
  services,
  openServiceId,
  onOpenChange,
}: ServiceCatalogProps) {
  const groups = groupServicesByCategory(categories, services);

  if (groups.length === 0) {
    return (
      <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">
        Lista usług pojawi się tutaj wkrótce.
      </p>
    );
  }

  return (
    <div className="space-y-8">
      {groups.map((group) => (
        <section
          key={group.category?.id ?? 'pozostale'}
          aria-labelledby={`kategoria-${group.category?.id ?? 'pozostale'}`}
        >
          <h3
            id={`kategoria-${group.category?.id ?? 'pozostale'}`}
            className="font-display text-lg font-semibold text-ink"
          >
            {group.category?.name ?? 'Pozostałe usługi'}
          </h3>
          {group.category?.description && (
            <p className="mt-1 text-sm text-muted">{group.category.description}</p>
          )}
          <ul className="mt-3 space-y-3">
            {group.services.map((service) => (
              <ServiceCard
                key={service.id}
                tenant={tenant}
                staff={staff}
                service={service}
                consultation={
                  isRequestOnly(service)
                    ? findConsultationFor(service, services)
                    : null
                }
                open={openServiceId === service.id}
                onOpenChange={onOpenChange}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

interface ServiceCardProps {
  tenant: Model.Tenant;
  staff: Model.Staff[];
  service: Model.Service;
  consultation: Model.Service | null;
  open: boolean;
  onOpenChange: (serviceId: string | null) => void;
}

const primaryButton =
  'min-h-11 w-full rounded-xl bg-accent px-4 font-medium text-on-accent hover:bg-accent-hover';
const secondaryButton =
  'min-h-11 w-full rounded-xl border border-line-strong bg-surface px-4 font-medium text-ink hover:bg-soft';

function ServiceCard({
  tenant,
  staff,
  service,
  consultation,
  open,
  onOpenChange,
}: ServiceCardProps) {
  const request = isRequestOnly(service);
  const bookable = isBookableOnline(service);
  const duration = serviceDurationLabel(service);
  const price = servicePriceLabel(service);
  const variants = service.variants.filter((v) => variantDurationMin(v) > 0);
  const anyVariantPriced = variants.some((v) => v.priceGr !== null);
  const performers = staff.filter((p) => service.staffIds.includes(p.id));
  const panelId = `${serviceAnchorId(service.id)}-rezerwacja`;

  return (
    <li
      id={serviceAnchorId(service.id)}
      className="scroll-mt-4 rounded-2xl border border-line bg-surface p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <h4 className="font-semibold text-ink">{service.name}</h4>
        {request && (
          <span className="shrink-0 rounded-full bg-soft px-2.5 py-1 text-xs font-medium text-ink">
            Na zapytanie
          </span>
        )}
      </div>

      {service.description && (
        <p className="mt-1 text-sm text-muted">{service.description}</p>
      )}

      {(duration || price) && (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">
          {duration && (
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-muted" aria-hidden="true" />
              <span className="sr-only">Czas: </span>
              {duration}
            </span>
          )}
          {duration && price && <span aria-hidden="true">·</span>}
          {price && (
            <span>
              <span className="sr-only">Cena: </span>
              {price}
            </span>
          )}
        </p>
      )}

      {variants.length > 1 && (
        <ul className="mt-2 space-y-1 text-sm text-muted">
          {variants.map((v) => (
            <li key={v.id} className="flex justify-between gap-3">
              <span>{v.label}</span>
              <span className="shrink-0 text-right">
                {formatDuration(variantDurationMin(v))}
                {anyVariantPriced && ` · ${variantPriceLabel(v)}`}
              </span>
            </li>
          ))}
        </ul>
      )}

      {staff.length > 1 && performers.length > 0 && (
        <p className="mt-2 text-sm text-muted">
          Wykonuje: {performers.map((p) => p.displayName).join(', ')}
        </p>
      )}

      {request ? (
        <div className="mt-3 space-y-2">
          {consultation ? (
            <>
              <p className="text-sm text-ink">
                Termin ustalamy indywidualnie — zacznij od konsultacji.
              </p>
              <button
                type="button"
                className={secondaryButton}
                onClick={() => onOpenChange(consultation.id)}
              >
                Przejdź do: {consultation.name}
              </button>
            </>
          ) : (
            <>
              <p className="text-sm text-ink">
                Termin ustalamy indywidualnie — skontaktuj się z nami.
              </p>
              <button
                type="button"
                className={secondaryButton}
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => onOpenChange(open ? null : service.id)}
              >
                {open ? 'Zwiń' : 'Jak się umówić?'}
              </button>
              {open && (
                <div id={panelId}>
                  <BookingUnavailable tenant={tenant} />
                </div>
              )}
            </>
          )}
        </div>
      ) : bookable ? (
        <div className="mt-3">
          <button
            type="button"
            className={open ? secondaryButton : primaryButton}
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => onOpenChange(open ? null : service.id)}
          >
            {open ? 'Zwiń' : 'Umów wizytę'}
          </button>
          {open && (
            <div id={panelId} className="mt-4">
              <ServiceBookingPanel tenant={tenant} service={service} staff={staff} />
            </div>
          )}
        </div>
      ) : null}
    </li>
  );
}
