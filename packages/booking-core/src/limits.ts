// Limity salonu: minimalne wyprzedzenie i horyzont rezerwacji.
import { addDays, dateInZone, resolveZonedTime } from './time';
import type { BookingLimits, DateString, Instant, MinuteOfDay } from './types';
import { MS_PER_MINUTE } from './types';

/** Zakres, w którym wolno zacząć wizytę rezerwowaną online. */
export interface BookingWindow {
  /** Najwcześniejsza dozwolona chwila startu: `now + minLeadMin` (włącznie). */
  earliestStartAt: Instant;
  /** Data w strefie salonu, w której wypada `earliestStartAt`. */
  firstDate: DateString;
  /** Ostatni dzień, na który można rezerwować (włącznie, cały dzień). */
  lastDate: DateString;
}

/**
 * Wylicza okno rezerwacji z limitów salonu względem przekazanej chwili
 * „teraz" (silnik nigdy sam nie czyta zegara).
 *
 * - Wyprzedzenie liczone jest w rzeczywistych minutach na osi czasu:
 *   termin jest dozwolony, gdy `start >= now + minLeadMin`.
 * - Horyzont liczony jest w dniach kalendarzowych strefy salonu:
 *   ostatni dzień = dzisiejsza data w strefie salonu + `horizonDays`,
 *   dostępny w całości. `horizonDays: 0` = tylko dziś.
 *
 * Gdy `firstDate > lastDate`, żaden termin nie jest dostępny.
 */
export function bookingWindow(
  now: Instant,
  limits: Pick<BookingLimits, 'minLeadMin' | 'horizonDays'>,
  timezone: string,
): BookingWindow {
  if (!Number.isFinite(now)) throw new RangeError(`Niepoprawna chwila „teraz": ${now}.`);
  const { minLeadMin, horizonDays } = limits;
  if (!Number.isFinite(minLeadMin) || minLeadMin < 0) {
    throw new RangeError(`minLeadMin musi być liczbą nieujemną: ${minLeadMin}.`);
  }
  if (!Number.isInteger(horizonDays) || horizonDays < 0) {
    throw new RangeError(`horizonDays musi być nieujemną liczbą całkowitą: ${horizonDays}.`);
  }
  const earliestStartAt = now + minLeadMin * MS_PER_MINUTE;
  return {
    earliestStartAt,
    firstDate: dateInZone(earliestStartAt, timezone),
    lastDate: addDays(dateInZone(now, timezone), horizonDays),
  };
}

/**
 * `too_soon` — przed minimalnym wyprzedzeniem (także w przeszłości);
 * `beyond_horizon` — dalej niż horyzont; `nonexistent_time` — minuta, której
 * w tym dniu nie ma (przestawienie zegara do przodu).
 */
export type StartCheck = 'ok' | 'too_soon' | 'beyond_horizon' | 'nonexistent_time';

/**
 * Sprawdza pojedynczy start wizyty względem okna rezerwacji. Dla serwera
 * (czytelny kod odmowy w `createBooking`) i jako filtr w `listDaySlots`.
 */
export function checkStart(
  date: DateString,
  startMin: MinuteOfDay,
  window: BookingWindow,
  timezone: string,
): StartCheck {
  // Daty `YYYY-MM-DD` porównują się poprawnie jako napisy.
  if (date > window.lastDate) return 'beyond_horizon';
  const { instant, kind } = resolveZonedTime(date, startMin, timezone);
  if (instant < window.earliestStartAt) return 'too_soon';
  if (kind === 'gap') return 'nonexistent_time';
  return 'ok';
}
