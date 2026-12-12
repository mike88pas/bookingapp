// Wolne terminy w jednym dniu — złożenie pozostałych modułów. Każdy
// proponowany termin przechodzi przez `checkPlacement`, czyli przez tę samą
// regułę, którą serwer stosuje w transakcji rezerwacji.
import { workWindowsForDate } from './availability';
import { bookingWindow, checkStart } from './limits';
import type { BookingWindow } from './limits';
import { checkPlacement } from './placement';
import type { CollisionMode } from './placement';
import { normalizeRanges } from './ranges';
import { slotStarts } from './slots';
import { dayLengthMin, resolveZonedTime } from './time';
import type {
  AvailabilityException,
  BookingLimits,
  BusyLike,
  DateString,
  Instant,
  MinuteOfDay,
  ServiceSegment,
  WeeklyAvailability,
} from './types';
import { MINUTES_PER_DAY } from './types';
import { hasErrors, validateAvailabilityException, validateWeeklyAvailability } from './validate';
import { planVisit, variantDurationMin } from './visit';

/** Co rezerwujemy — wspólne dla jednej osoby i „dowolnej osoby". */
export interface VisitSpec {
  /**
   * Segmenty wariantu (`ServiceVariant.segments`). Mają pierwszeństwo przed
   * `durationMin`; potrzebne w trybie `panel`, gdzie liczą się tylko odcinki
   * `work`.
   */
  segments?: readonly ServiceSegment[];
  /**
   * Łączna długość wizyty, gdy segmenty nie są znane — traktowana jak jeden
   * segment `work`. Wymagane jest `segments` albo `durationMin`.
   */
  durationMin?: number;
  /** `Service.bufferAfterMin`; domyślnie 0. */
  bufferAfterMin?: number;
  /** Reguła kolizji; domyślnie `online`. */
  mode?: CollisionMode;
}

/** Zegar i limity salonu — wspólne dla wszystkich osób. */
export interface DayContext {
  /** Dzień w strefie salonu. */
  date: DateString;
  /** `Tenant.timezone` — jedyne źródło strefy. */
  timezone: string;
  /** Chwila „teraz" (ms od epoki), zawsze przekazywana z zewnątrz. */
  now: Instant;
  /** `Tenant.bookingLimits`. */
  limits: Pick<BookingLimits, 'slotStepMin' | 'minLeadMin' | 'horizonDays'>;
}

/** Dane jednej osoby na dany dzień. */
export interface StaffDay {
  /** Grafik tygodniowy osoby; `null` = brak dokumentu = brak terminów. */
  weekly: Pick<WeeklyAvailability, 'days'> | null | undefined;
  /** Wyjątki osoby (dowolny zakres dat; używany jest wpis z tą datą). */
  exceptions?: readonly AvailabilityException[];
  /** Zajętość dnia: `DayIndex.busy`; brak dokumentu dnia = pusta lista. */
  busy?: readonly BusyLike[];
}

export interface DaySlotsInput extends DayContext, StaffDay, VisitSpec {}

function segmentsOf(spec: VisitSpec): readonly ServiceSegment[] {
  if (spec.segments !== undefined) return spec.segments;
  if (spec.durationMin === undefined) {
    throw new RangeError('Podaj `segments` albo `durationMin` wizyty.');
  }
  return [{ kind: 'work', durationMin: spec.durationMin }];
}

/**
 * Minuty startu dla jednej osoby przy już policzonym oknie rezerwacji.
 * `window: null` = bez limitu wyprzedzenia i horyzontu (tryb `panel`).
 */
function staffDayStarts(
  context: DayContext,
  staff: StaffDay,
  spec: VisitSpec,
  window: BookingWindow | null,
): MinuteOfDay[] {
  const { date, timezone } = context;
  const stepMin = context.limits.slotStepMin;
  const mode = spec.mode ?? 'online';
  const variant = { segments: segmentsOf(spec) as ServiceSegment[] };
  const bufferAfterMin = spec.bufferAfterMin ?? 0;

  // Zepsuty grafik albo wyjątek = brak terminów: serwer odrzuci taką
  // rezerwację kodem `invalid_schedule`, więc nie ma czego proponować.
  const exception = staff.exceptions?.find((e) => e.date === date);
  const scheduleBroken =
    (staff.weekly != null && hasErrors(validateWeeklyAvailability(staff.weekly))) ||
    (exception !== undefined && hasErrors(validateAvailabilityException(exception)));
  const windows = scheduleBroken ? [] : workWindowsForDate(date, staff.weekly, staff.exceptions);

  // Kandydaci: wizyta (bez buforu) w całości w oknie pracy. `slotStarts`
  // waliduje też długość wizyty i krok siatki.
  const candidates = slotStarts(windows, variantDurationMin(variant), stepMin);
  if (window && (date < window.firstDate || date > window.lastDate)) return [];

  const busy = staff.busy ?? [];
  const placed = candidates.filter(
    (startMin) =>
      checkPlacement({
        plan: planVisit(variant, bufferAfterMin, startMin),
        windows,
        busy,
        mode,
        stepMin,
      }).code === 'ok',
  );
  if (placed.length === 0) return placed;

  // Zamiana na chwile kosztuje, a jest potrzebna tylko w dniu, w którym wypada
  // granica wyprzedzenia, oraz w dniu zmiany czasu. W pozostałych dniach okna
  // każdy termin z siatki jest dozwolony.
  const dstDay = dayLengthMin(date, timezone) !== MINUTES_PER_DAY;
  if (!window) {
    // Panel: bez wyprzedzenia i horyzontu, ale nadal bez nieistniejącej godziny.
    if (!dstDay) return placed;
    return placed.filter((start) => resolveZonedTime(date, start, timezone).kind !== 'gap');
  }
  if (!dstDay && date !== window.firstDate) return placed;
  return placed.filter((start) => checkStart(date, start, window, timezone) === 'ok');
}

function windowFor(context: DayContext, mode: CollisionMode | undefined): BookingWindow | null {
  // Limity są walidowane zawsze, także gdy tryb `panel` ich nie stosuje.
  const window = bookingWindow(context.now, context.limits, context.timezone);
  return mode === 'panel' ? null : window;
}

/**
 * Minuty startu, które można zaproponować w danym dniu u jednej osoby:
 * na siatce `slotStepMin`, wizyta w całości w godzinach pracy, bez kolizji
 * według `mode` (bufor po wizycie zajmuje osobę, ale może wyjść poza godzinę
 * zamknięcia).
 *
 * Tryb `online` (domyślny): dodatkowo nie wcześniej niż `now + minLeadMin`
 * i nie dalej niż horyzont. Tryb `panel`: bez wyprzedzenia i horyzontu
 * (personel wpisuje wizyty „na już", wstecz i daleko w przód); zwracane są
 * terminy bez twardej kolizji — ostrzeżenia dla wybranego terminu daje
 * `checkPlacement` / `planBooking`.
 *
 * W dniu przestawienia zegara do przodu terminy zaczynające się
 * w nieistniejącej godzinie są pomijane. Długość wizyty liczona jest zawsze
 * w minutach zegara ściennego (tak jak `startMin`/`endMin` w rezerwacji).
 */
export function listDaySlots(input: DaySlotsInput): MinuteOfDay[] {
  return staffDayStarts(input, input, input, windowFor(input, input.mode));
}

// ------------------------------------------------------------
// „Dowolna osoba"
// ------------------------------------------------------------

/** Osoba-kandydatka do usługi (z `Service.staffIds`, aktywna). */
export interface StaffCandidate extends StaffDay {
  staffId: string;
  /** `Staff.order` — rozstrzyga remisy. */
  order: number;
}

export interface AnyStaffSlotsInput extends DayContext, VisitSpec {
  staff: readonly StaffCandidate[];
}

export interface AnyStaffSlot {
  startMin: MinuteOfDay;
  /**
   * Osoby, które mają ten termin wolny, w kolejności wyboru:
   * `staffIds[0]` to osoba, którą wskaże `pickStaffForSlot`.
   */
  staffIds: string[];
}

/** Obciążenie osoby w dniu — wejście reguły wyboru. */
export type StaffLoad = Pick<StaffCandidate, 'staffId' | 'order' | 'busy'>;

/** Zajęte minuty `work` w dniu (praca i bufory; nakładające się liczone raz). */
function workMinutes(busy: readonly BusyLike[] = []): number {
  const work = busy.filter((b) => (b.kind ?? 'work') === 'work');
  return normalizeRanges(work).reduce((sum, r) => sum + (r.endMin - r.startMin), 0);
}

function byPickOrder<T extends StaffLoad>(candidates: readonly T[]): T[] {
  return candidates
    .map((candidate) => ({ candidate, load: workMinutes(candidate.busy) }))
    .sort(
      (a, b) =>
        a.load - b.load ||
        a.candidate.order - b.candidate.order ||
        (a.candidate.staffId < b.candidate.staffId ? -1 : 1),
    )
    .map(({ candidate }) => candidate);
}

/**
 * Deterministyczny wybór osoby dla terminu spośród osób, które mają go wolny:
 * najmniej zajętych minut `work` w tym dniu (stan SPRZED nowej rezerwacji:
 * segmenty pracy i bufory; `processing` i blokady się nie liczą), remis →
 * mniejsze `order`, potem `staffId` alfabetycznie. `null` dla pustej listy.
 *
 * TYMCZASOWE: reguła „najmniej pracy w dniu" jest przyjęta bez pytania salonu.
 */
export function pickStaffForSlot(candidates: readonly StaffLoad[]): string | null {
  return byPickOrder(candidates)[0]?.staffId ?? null;
}

/**
 * Terminy dla „dowolnej osoby": suma terminów wszystkich kandydatek; przy
 * każdym lista osób, które go mają. Wynik rosnąco po `startMin`.
 * Kandydatki przekazuje wywołujący: osoby z `Service.staffIds`, aktywne.
 */
export function listDaySlotsAnyStaff(input: AnyStaffSlotsInput): AnyStaffSlot[] {
  const window = windowFor(input, input.mode);
  const byStart = new Map<MinuteOfDay, string[]>();
  // Kolejność wyboru nie zależy od terminu (liczy się zajętość całego dnia),
  // więc wystarczy raz posortować osoby.
  for (const candidate of byPickOrder(input.staff)) {
    for (const startMin of staffDayStarts(input, candidate, input, window)) {
      const staffIds = byStart.get(startMin);
      if (staffIds) staffIds.push(candidate.staffId);
      else byStart.set(startMin, [candidate.staffId]);
    }
  }
  return [...byStart.entries()]
    .sort(([a], [b]) => a - b)
    .map(([startMin, staffIds]) => ({ startMin, staffIds }));
}
