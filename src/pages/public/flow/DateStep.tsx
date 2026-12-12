import { FLOW_STEP_HEADINGS } from '@/lib/bookingFlow';
import {
  PRICE_FROM_NOTE,
  formatDuration,
  isFromPrice,
  variantDurationMin,
  variantPriceLabel,
} from '@/lib/services';
import { StepLayout } from '@/components/flow/StepLayout';
import { BookingUnavailable } from '@/components/booking/BookingUnavailable';
import { card } from '@/components/ui/styles';
import type { StepScreenProps } from './flowContext';
import { useStepNavigation } from './useStepNavigation';

/**
 * Krok „Wybierz termin" — SZKIELET. Jest trasa, nagłówek, wskaźnik i zwarte
 * podsumowanie wyboru (nazwa usługi stoi nad nagłówkiem); w miejscu paska dni
 * i siatki godzin stoi na razie informacja o niedostępnej rezerwacji
 * z kontaktem do salonu.
 *
 * Wolne terminy policzy wyłącznie `packages/booking-core` na publicznych
 * dokumentach dni — tutaj nie ma i nie może być własnej logiki terminów.
 * Wybrany dzień i godzina trafią do parametrów `data` i `godzina`
 * (`lib/bookingFlow`), a dolny pasek z przyciskiem „Dalej" pojawi się dopiero
 * po wyborze godziny.
 */
export function DateStep({ tenant, service, steps, selection, choice }: StepScreenProps) {
  const nav = useStepNavigation(service.id, steps, 'termin');
  const heading = FLOW_STEP_HEADINGS.termin;
  const { variant, staff } = selection;
  const showVariant = steps.includes('wariant') && variant !== null;

  return (
    <StepLayout
      heading={heading}
      title={`${heading} — ${service.name}`}
      backTo={nav.backTo(choice)}
      indicator={{ steps, current: 'termin' }}
      context={service.name}
    >
      <section aria-label="Twój wybór" className={`${card} p-card`}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 type-body">
          {showVariant && (
            <>
              <dt className="text-muted">Wariant</dt>
              <dd className="text-ink">{variant.label}</dd>
            </>
          )}
          {staff && (
            <>
              <dt className="text-muted">Osoba</dt>
              <dd className="text-ink">
                {staff.kind === 'any' ? 'dowolna osoba' : staff.person.displayName}
              </dd>
            </>
          )}
          {variant && (
            <>
              <dt className="text-muted">Cena</dt>
              <dd className="type-numeric text-ink">{variantPriceLabel(variant)}</dd>
            </>
          )}
        </dl>
        {variant && isFromPrice(variant) && (
          <p className="mt-2 type-support text-muted">{PRICE_FROM_NOTE}</p>
        )}
      </section>

      {/* Miejsce na wybór dnia (pasek tygodnia) i godzin (siatka) z booking-core. */}
      <section aria-labelledby="termin-wybor" className="mt-6" data-testid="date-step-slot">
        <h2 id="termin-wybor" className="type-section-title text-ink">
          Dzień i godzina
        </h2>
        {variant && (
          <p className="mt-1 type-body type-numeric text-ink">
            {/* „1 godz." kończy się kropką skrótu — drugiej nie dokładamy. */}
            Wizyta potrwa {formatDuration(variantDurationMin(variant)).replace(/\.$/, '')}.
          </p>
        )}
        <div className="mt-3">
          <BookingUnavailable tenant={tenant} headingLevel="h3" />
        </div>
      </section>
    </StepLayout>
  );
}
