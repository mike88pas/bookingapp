import type { ReactNode } from 'react';
import type { Model } from '@bookingapp/shared-types';
import { PRICE_FROM_NOTE, isFreePrice, isFromPrice, variantPriceLabel } from '@/lib/services';
import { formatDateFull, formatTimeRange } from '@/lib/slotLabels';

/** Twarda spacja przed „·": separator nie zostaje sam na końcu linii. */
const SEPARATOR = ' · ';

interface VisitSummaryProps {
  date: Model.DateString;
  startMin: number;
  /** Koniec wizyty dla klientki (bez buforu salonu). */
  endMin: number;
  serviceName: string;
  /** Pomijany, gdy usługa ma jeden wariant. */
  variantLabel?: string | null;
  /** Imię osoby albo „dowolna osoba". */
  staffName: string;
  price: Pick<Model.ServiceVariant, 'priceGr' | 'priceType'>;
  /** `Tenant.paymentMode === 'none'`. */
  payInSalon: boolean;
  /**
   * Zdanie salonu o płatności (np. czym można zapłacić). Zastępuje krótkie
   * „płatność w salonie" przy cenie i stoi w osobnej linii. Pomijane przy
   * usłudze bezpłatnej.
   */
  paymentNote?: string | null;
  /** Działanie po prawej stronie godzin, np. „Zmień termin". */
  action?: ReactNode;
  /**
   * Godziny 2 rem (ekran wizyty) zamiast 1,625 rem (formularz). Zakres się nie
   * łamie, więc przy bardzo dużym tekście rozmiar ogranicza szerokość ekranu.
   */
  large?: boolean;
  /** Wizyta odwołana albo miniona: termin w kolorze `muted`, bez przekreślenia. */
  muted?: boolean;
}

/**
 * Zwarte szczegóły wizyty — to samo w formularzu danych i na ekranie wizyty:
 * dzień z datą, zakres godzin (największy element) z działaniem po prawej,
 * „Usługa · wariant" i „Osoba · cena · płatność w salonie".
 * Godziny to minuty w strefie salonu, nigdy `Date` przeglądarki.
 */
export function VisitSummary({
  date,
  startMin,
  endMin,
  serviceName,
  variantLabel,
  staffName,
  price,
  payInSalon,
  paymentNote = null,
  action,
  large = false,
  muted = false,
}: VisitSummaryProps) {
  const tone = muted ? 'text-muted' : 'text-ink';
  const priced = price.priceGr !== null && price.priceGr !== undefined;
  // Przy usłudze bezpłatnej o płatności nie piszemy wcale.
  const payable = payInSalon && !isFreePrice(price);
  const details = [
    staffName,
    variantPriceLabel(price),
    // Przy cenie ustalanej w salonie drugi raz „w salonie" niczego nie dodaje.
    payable && priced && !paymentNote ? 'płatność w salonie' : null,
  ].filter((part): part is string => part !== null);

  return (
    <div data-testid="visit-summary">
      <p className={`type-date ${tone}`}>{formatDateFull(date)}</p>
      <div className="flex min-h-touch flex-wrap items-center justify-between gap-x-3">
        <p
          className={`type-numeric leading-tight font-semibold whitespace-nowrap ${
            large ? 'text-[min(2rem,10vw)]' : 'text-[min(1.625rem,9.5vw)]'
          } ${tone}`}
        >
          {formatTimeRange(startMin, endMin - startMin)}
        </p>
        {action}
      </div>
      <p className="mt-1 type-body text-ink">
        {variantLabel ? `${serviceName}${SEPARATOR}${variantLabel}` : serviceName}
      </p>
      <p className="type-body type-numeric text-muted">{details.join(SEPARATOR)}</p>
      {isFromPrice(price) && <p className="mt-1 type-support text-muted">{PRICE_FROM_NOTE}</p>}
      {payable && paymentNote && (
        <p className="mt-1 type-support text-muted" data-testid="payment-note">
          {paymentNote}
        </p>
      )}
    </div>
  );
}
