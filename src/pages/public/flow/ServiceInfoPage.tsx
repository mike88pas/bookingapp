import { Link } from 'react-router-dom';
import type { Model } from '@bookingapp/shared-types';
import {
  consultationFor,
  isRequestOnly,
  requestBadge,
  serviceDurationLabel,
  servicePriceLabel,
} from '@/lib/services';
import { serviceEntryPath } from '@/lib/bookingFlow';
import { contactChannels } from '@/lib/contact';
import { useTenant } from '@/hooks/useTenant';
import { IN_APP_STATE, useSiteLinks } from '@/hooks/useSiteLinks';
import { StepLayout } from '@/components/flow/StepLayout';
import { ContactActions } from '@/components/public/ContactActions';
import { card, primaryButton } from '@/components/ui/styles';

const INDIVIDUAL_TERMS = 'Termin, czas i cenę ustalamy indywidualnie.';

/** „30 min" albo „30 min · 120 zł" — tekst nad przyciskiem konsultacji. */
function consultationSummary(consultation: Model.Service): string {
  return [serviceDurationLabel(consultation), servicePriceLabel(consultation)]
    .filter((part): part is string => part !== null)
    .join('\u00A0· ');
}

/**
 * Ekran usługi bez wskaźnika kroków: usługa „na zapytanie" (pełny opis,
 * konsultacja jako główne działanie, niżej kontakt) albo usługa, której teraz
 * nie da się umówić online (brak wariantu lub aktywnej osoby) — wtedy głównym
 * działaniem jest kontakt.
 */
export function ServiceInfoPage({ service }: { service: Model.Service }) {
  const { tenant, staff, services } = useTenant();
  const links = useSiteLinks();
  if (!tenant) return null;

  const request = isRequestOnly(service);
  const consultation = request ? consultationFor(service, services) : null;
  const { hasDirectContact, phone } = contactChannels(tenant.contact);
  // Opis z bazy może już zawierać takie zdanie — nie powtarzamy go.
  const termsInDescription = service.description
    .toLocaleLowerCase('pl')
    .includes('ustalamy indywidualnie');

  return (
    <StepLayout heading={service.name} title={service.name} backTo={links.home}>
      {request && (
        <p className="-mt-2 mb-4">
          <span className="rounded-pill bg-soft px-2.5 py-1 type-support font-medium text-ink">
            {requestBadge(service, phone !== null)}
          </span>
        </p>
      )}

      {service.description && (
        <p className="type-body text-ink">{service.description}</p>
      )}
      {request
        ? !termsInDescription && (
            <p className={`type-body text-ink ${service.description ? 'mt-3' : ''}`}>
              {INDIVIDUAL_TERMS}
            </p>
          )
        : (
            <p className={`type-body text-ink ${service.description ? 'mt-3' : ''}`}>
              Tej usługi nie umówisz teraz online — skontaktuj się z nami.
            </p>
          )}

      {consultation && (
        <section aria-labelledby="konsultacja-naglowek" className={`${card} mt-6 p-card`}>
          <h2 id="konsultacja-naglowek" className="type-support text-muted">
            Zacznij od konsultacji
          </h2>
          <p className="mt-1 type-item-title text-ink">{consultation.name}</p>
          <p className="type-body type-numeric text-ink">
            {consultationSummary(consultation)}
          </p>
          <Link
            to={links.to(serviceEntryPath(consultation, staff))}
            state={IN_APP_STATE}
            className={`${primaryButton} mt-4`}
          >
            Umów konsultację
          </Link>
        </section>
      )}

      <section aria-labelledby="kontakt-uslugi-naglowek" className="mt-6">
        <h2 id="kontakt-uslugi-naglowek" className="type-section-title text-ink">
          {consultation ? 'Albo napisz do nas' : 'Skontaktuj się z nami'}
        </h2>
        <div className="mt-3">
          {hasDirectContact ? (
            <ContactActions
              tenant={tenant}
              emphasis={consultation ? 'secondary' : 'primary'}
            />
          ) : (
            <p className="type-body text-muted">Zapraszamy do salonu — umówimy się na miejscu.</p>
          )}
        </div>
      </section>
    </StepLayout>
  );
}
