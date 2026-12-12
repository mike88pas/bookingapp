import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { stepPath } from '@/lib/bookingFlow';
import {
  PRICE_FROM_NOTE,
  isFromPrice,
  variantDurationMin,
  variantPriceLabel,
} from '@/lib/services';
import { weekStartOf } from '@/lib/slotCalendar';
import { formatDateFull, formatTimeRange } from '@/lib/slotLabels';
import { useGoBack } from '@/hooks/useGoBack';
import { useSiteLinks } from '@/hooks/useSiteLinks';
import { useSlotCalendar } from '@/hooks/useSlotCalendar';
import { StepLayout } from '@/components/flow/StepLayout';
import { BookingUnavailable } from '@/components/booking/BookingUnavailable';
import { card } from '@/components/ui/styles';
import type { StepScreenProps } from './flowContext';
import { useStepNavigation } from './useStepNavigation';

/**
 * Trasa `dane` — NA RAZIE samo zwarte podsumowanie wyboru i informacja, że
 * rezerwacja online jest chwilowo niedostępna. Formularz danych i wywołanie
 * `createBooking` dojdą w następnej części (kontrakt funkcji powstaje
 * w `packages/shared-types`); przeglądarka niczego tu nie zapisuje.
 *
 * Termin z adresu jest sprawdzany jeszcze raz na świeżych dokumentach dni:
 * jeśli godzina nie jest już wolna, wracamy na krok terminu, który pokaże
 * komunikat „Ta godzina właśnie została zajęta".
 */
export function DetailsStep({
  tenant,
  service,
  performers,
  steps,
  selection,
  choice,
}: StepScreenProps) {
  const nav = useStepNavigation(service.id, steps, 'dane');
  const links = useSiteLinks();
  const location = useLocation();
  const { variant, staff, date, startMin } = selection;
  const termHref = nav.backTo(choice);
  const changeTerm = useGoBack(termHref);

  const calendar = useSlotCalendar({
    tenant,
    service,
    variant,
    people: staff?.kind === 'person' ? [staff.person] : performers,
  });
  const { loadWeek } = calendar;
  const week = date !== null ? weekStartOf(date) : null;
  useEffect(() => {
    if (week !== null) loadWeek(week);
  }, [week, loadWeek]);

  if (!variant || !staff || date === null || startMin === null || week === null) return null;

  // Termin przestał być wolny (albo usługi nie da się już zarezerwować).
  const weekView = calendar.phase === 'unbookable' ? null : calendar.week(week);
  const verified = calendar.phase === 'ready' && weekView?.status === 'ready';
  const stillFree =
    weekView?.days.some((day) => day.date === date && day.slots.includes(startMin)) ?? false;
  if (calendar.phase === 'unbookable' || (verified && !stillFree)) {
    return (
      <Navigate
        to={links.to(stepPath(service.id, 'termin', choice))}
        replace
        state={location.state}
      />
    );
  }

  const heading = 'Podsumowanie';
  const showVariant = steps.includes('wariant');

  return (
    <StepLayout
      heading={heading}
      title={`${heading} — ${service.name}`}
      backTo={termHref}
      indicator={{ steps, current: 'dane' }}
    >
      <section aria-label="Twój wybór" className={`${card} p-card`} data-testid="booking-summary">
        <p className="type-support text-muted">Termin</p>
        <p className="type-section-title text-ink">{formatDateFull(date)}</p>
        <p className="type-numeric text-[1.625rem] leading-tight font-semibold text-ink">
          {formatTimeRange(startMin, variantDurationMin(variant))}
        </p>
        <a
          href={termHref}
          onClick={changeTerm}
          className="-ml-2 inline-flex min-h-touch items-center rounded-control px-2 type-body font-medium text-ink underline underline-offset-4"
        >
          Zmień termin
        </a>

        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t border-line pt-3 type-body">
          <dt className="text-muted">Usługa</dt>
          <dd className="text-ink">{service.name}</dd>
          {showVariant && (
            <>
              <dt className="text-muted">Wariant</dt>
              <dd className="text-ink">{variant.label}</dd>
            </>
          )}
          <dt className="text-muted">Osoba</dt>
          <dd className="text-ink">
            {staff.kind === 'any' ? 'dowolna osoba' : staff.person.displayName}
          </dd>
          <dt className="text-muted">Cena</dt>
          <dd className="type-numeric text-ink">{variantPriceLabel(variant)}</dd>
        </dl>
        {isFromPrice(variant) && (
          <p className="mt-2 type-support text-muted">{PRICE_FROM_NOTE}</p>
        )}
        {tenant.paymentMode === 'none' && (
          <p className="mt-3 type-support text-muted">Płatność w salonie.</p>
        )}
      </section>

      {service.preVisitNote && (
        <section
          aria-labelledby="przed-wizyta"
          className="mt-4 rounded-card bg-soft p-card"
          data-testid="pre-visit-note"
        >
          <h2 id="przed-wizyta" className="type-eyebrow text-muted">
            Przed wizytą
          </h2>
          <p className="mt-1 type-body text-ink">{service.preVisitNote}</p>
        </section>
      )}

      <div className="mt-6">
        <BookingUnavailable tenant={tenant} headingLevel="h2" />
      </div>
    </StepLayout>
  );
}
