// Wolne terminy jednej osoby w jednym dniu — złożenie pozostałych modułów.
import { freeRanges, workWindowsForDate } from './availability';
import { bookingWindow, checkStart } from './limits';
import { slotStarts } from './slots';
import { dayLengthMin } from './time';
import type {
  AvailabilityException,
  BookingLimits,
  DateString,
  Instant,
  MinuteOfDay,
  MinuteRange,
  WeeklyAvailability,
} from './types';
import { MINUTES_PER_DAY } from './types';

export interface DaySlotsInput {
  /** Dzień w strefie salonu. */
  date: DateString;
  /** `Tenant.timezone` — jedyne źródło strefy. */
  timezone: string;
  /** Chwila „teraz" (ms od epoki), zawsze przekazywana z zewnątrz. */
  now: Instant;
  /** `Tenant.bookingLimits`. */
  limits: Pick<BookingLimits, 'slotStepMin' | 'minLeadMin' | 'horizonDays'>;
  /** Grafik tygodniowy osoby; `null` = brak dokumentu = brak terminów. */
  weekly: Pick<WeeklyAvailability, 'days'> | null | undefined;
  /** Wyjątki osoby (dowolny zakres dat; używany jest wpis z tą datą). */
  exceptions?: readonly AvailabilityException[];
  /** Zajętość dnia, np. `DayIndex.busy`; brak dokumentu dnia = pusta lista. */
  busy?: readonly MinuteRange[];
  /** Łączna długość wizyty w minutach. */
  durationMin: number;
}

/**
 * Minuty startu, które można zaproponować klientce w danym dniu: na siatce
 * `slotStepMin`, w całości w godzinach pracy, poza zajętością, nie wcześniej
 * niż `now + minLeadMin` i nie dalej niż horyzont.
 *
 * W dniu przestawienia zegara do przodu terminy zaczynające się
 * w nieistniejącej godzinie są pomijane. Długość wizyty liczona jest zawsze
 * w minutach zegara ściennego (tak jak `startMin`/`endMin` w rezerwacji).
 */
export function listDaySlots(input: DaySlotsInput): MinuteOfDay[] {
  const { date, timezone, limits } = input;
  const window = bookingWindow(input.now, limits, timezone);

  const windows = workWindowsForDate(date, input.weekly, input.exceptions);
  const starts = slotStarts(
    freeRanges(windows, input.busy),
    input.durationMin,
    limits.slotStepMin,
  );
  if (starts.length === 0 || date < window.firstDate || date > window.lastDate) return [];

  // Zamiana na chwile kosztuje, a jest potrzebna tylko w dniu, w którym wypada
  // granica wyprzedzenia, oraz w dniu zmiany czasu. W pozostałych dniach okna
  // każdy termin z siatki jest dozwolony.
  const needsPerSlotCheck =
    date === window.firstDate || dayLengthMin(date, timezone) !== MINUTES_PER_DAY;
  if (!needsPerSlotCheck) return starts;
  return starts.filter((start) => checkStart(date, start, window, timezone) === 'ok');
}
