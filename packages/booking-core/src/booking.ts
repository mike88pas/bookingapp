// ============================================================
// Pojedyncza próba rezerwacji — to samo złożenie wykonuje serwer w transakcji
// (`createBooking`, `rescheduleBooking`) i, przez `listDaySlots`, przeglądarka.
//
//   walidacja usługi → wariant → osoba → siatka → okno rezerwacji
//   → walidacja grafiku → planVisit → checkPlacement → busyForVisit
//   → startAt / endAt z zonedToInstant
// ============================================================
import { workWindowsForDate } from './availability';
import { pickStaffForSlot } from './day';
import { bookingWindow, checkStart } from './limits';
import { checkPlacement } from './placement';
import type { CollisionMode, PlacementWarning } from './placement';
import { resolveZonedTime, zonedToInstant } from './time';
import type {
  AvailabilityException,
  BookingLimits,
  BusyInterval,
  DateString,
  Instant,
  MinuteOfDay,
  Service,
  ServiceVariant,
  WeeklyAvailability,
} from './types';
import { MINUTES_PER_DAY } from './types';
import {
  hasErrors,
  validateAvailabilityException,
  validateService,
  validateWeeklyAvailability,
} from './validate';
import type { ValidationIssue } from './validate';
import { busyForVisit, planVisit } from './visit';
import type { VisitPlan } from './visit';

/**
 * - `invalid_service` — dokument usługi nie przechodzi `validateService`;
 * - `service_not_bookable` — tylko tryb `online`: usługa nieaktywna albo
 *   „na zapytanie" (`bookingMode: 'request'`);
 * - `unknown_variant` — brak wariantu o tym `id`;
 * - `staff_not_allowed` — osoby nie ma w `Service.staffIds`;
 * - `off_grid` — początek poza siatką albo nie jest minutą dnia 0–1439;
 * - `too_soon`, `beyond_horizon` — tylko tryb `online` (limity salonu);
 * - `nonexistent_time` — minuta wycięta zmianą czasu (oba tryby);
 * - `invalid_schedule` — grafik albo wyjątek nie przechodzi walidacji;
 * - `outside_hours` — wizyta poza godzinami pracy (w trybie `panel` tylko
 *   wizyta wychodząca poza północ; reszta to ostrzeżenie);
 * - `collision` — termin zajęty.
 */
export type BookingRefusalCode =
  | 'invalid_service'
  | 'service_not_bookable'
  | 'unknown_variant'
  | 'staff_not_allowed'
  | 'off_grid'
  | 'too_soon'
  | 'beyond_horizon'
  | 'nonexistent_time'
  | 'invalid_schedule'
  | 'outside_hours'
  | 'collision';

/** Dokumenty jednej osoby odczytane w transakcji. */
export interface StaffDocs {
  staffId: string;
  /** Dokument `availability/weekly` prosto z bazy; `null` = brak dokumentu. */
  weekly: unknown;
  /** Dokument `exceptions/{date}` prosto z bazy; `null` = brak dokumentu. */
  exception?: unknown;
  /** `DayIndex.busy` z dokumentu dnia; brak dokumentu = pusta lista. */
  busy?: readonly BusyInterval[];
}

interface AttemptBase {
  /** `online` — klientka; `panel` — personel (bez wyprzedzenia i horyzontu). */
  mode: CollisionMode;
  /** Chwila „teraz" — na serwerze czas serwera, nigdy z żądania. */
  now: Instant;
  /** `Tenant.timezone`. */
  timezone: string;
  /** `Tenant.bookingLimits`. */
  limits: Pick<BookingLimits, 'slotStepMin' | 'minLeadMin' | 'horizonDays'>;
  /** Dokument usługi prosto z bazy (jeszcze niezaufany). */
  service: unknown;
  variantId: string;
  /** Dzień w strefie salonu; musi być poprawną datą (inaczej `RangeError`). */
  date: DateString;
  startMin: MinuteOfDay;
  /** Id nowej rezerwacji — trafia do `busy[].ref`. */
  ref: string;
}

export interface BookingAttempt extends AttemptBase, StaffDocs {}

export interface BookingAttemptAnyStaff extends AttemptBase {
  /** Kandydatki: aktywne osoby z `Service.staffIds`, z `Staff.order`. */
  staff: readonly (StaffDocs & { order: number })[];
}

export interface BookingPlanned {
  ok: true;
  staffId: string;
  /** Sprawdzona usługa i wybrany wariant — źródło kopii do rezerwacji. */
  service: Service;
  variant: ServiceVariant;
  /** `startMin`, `endMin`, `bufferAfterMin`, `segments` do dokumentu rezerwacji. */
  plan: VisitPlan;
  /** Wpisy do DOPISANIA do `DayIndex.busy` tej osoby (potem sortowanie po `startMin`). */
  busy: BusyInterval[];
  /** `Booking.startAt` / `endAt` jako ms od epoki (`Timestamp.fromMillis`). */
  startAt: Instant;
  endAt: Instant;
  /** Ostrzeżenia trybu `panel`; w trybie `online` zawsze puste. */
  warnings: PlacementWarning[];
}

export interface BookingRefused {
  ok: false;
  code: BookingRefusalCode;
  /** Przy `invalid_service` / `invalid_schedule`: co jest nie tak (do logu, bez danych osobowych). */
  issues: ValidationIssue[];
  /** Przy `collision`: zajęte odcinki (tylko `ref` rezerwacji lub blokady). */
  conflicts: BusyInterval[];
}

export type BookingAttemptResult = BookingPlanned | BookingRefused;

function refused(
  code: BookingRefusalCode,
  extra: Partial<Pick<BookingRefused, 'issues' | 'conflicts'>> = {},
): BookingRefused {
  return { ok: false, code, issues: extra.issues ?? [], conflicts: extra.conflicts ?? [] };
}

/** Kroki niezależne od osoby: usługa, wariant, siatka, okno rezerwacji. */
function resolveVisit(
  input: AttemptBase,
): BookingRefused | { service: Service; variant: ServiceVariant } {
  const { mode, date, startMin, timezone, limits } = input;
  if (mode !== 'online' && mode !== 'panel') {
    throw new RangeError(`Nieznany tryb kolizji: ${String(mode)}.`);
  }
  if (typeof input.ref !== 'string' || input.ref === '') {
    throw new RangeError('Próba rezerwacji wymaga niepustego `ref` (id rezerwacji).');
  }
  // Limity pochodzą z dokumentu salonu zapisywanego przez serwer — zły limit
  // to błąd konfiguracji (wyjątek), nie odmowa dla klientki.
  const window = bookingWindow(input.now, limits, timezone);

  const serviceIssues = validateService(input.service, { slotStepMin: limits.slotStepMin });
  if (hasErrors(serviceIssues)) return refused('invalid_service', { issues: serviceIssues });
  const service = input.service as Service;

  if (mode === 'online' && (service.active !== true || service.bookingMode !== 'instant')) {
    return refused('service_not_bookable');
  }
  const variant = service.variants.find((v) => v.id === input.variantId);
  if (!variant) return refused('unknown_variant');

  if (
    !Number.isInteger(startMin) ||
    startMin < 0 ||
    startMin >= MINUTES_PER_DAY ||
    startMin % limits.slotStepMin !== 0
  ) {
    return refused('off_grid');
  }

  if (mode === 'online') {
    const startCheck = checkStart(date, startMin, window, timezone);
    if (startCheck !== 'ok') return refused(startCheck);
  } else if (resolveZonedTime(date, startMin, timezone).kind === 'gap') {
    return refused('nonexistent_time');
  }
  return { service, variant };
}

/** Kroki zależne od osoby: uprawnienie, grafik, godziny pracy, zajętość. */
function placeForStaff(
  input: AttemptBase,
  staff: StaffDocs,
  service: Service,
  variant: ServiceVariant,
): BookingAttemptResult {
  const { date, timezone } = input;
  if (!service.staffIds.includes(staff.staffId)) return refused('staff_not_allowed');

  const issues: ValidationIssue[] = [];
  if (staff.weekly != null) issues.push(...validateWeeklyAvailability(staff.weekly));
  if (staff.exception != null) {
    issues.push(...validateAvailabilityException(staff.exception, { expectedDate: date }));
  }
  if (hasErrors(issues)) return refused('invalid_schedule', { issues });

  const windows = workWindowsForDate(
    date,
    staff.weekly as Pick<WeeklyAvailability, 'days'> | null | undefined,
    staff.exception != null ? [staff.exception as AvailabilityException] : [],
  );
  const plan = planVisit(variant, service.bufferAfterMin, input.startMin);
  const placement = checkPlacement({
    plan,
    windows,
    busy: staff.busy,
    mode: input.mode,
    stepMin: input.limits.slotStepMin,
  });
  if (placement.code !== 'ok') return refused(placement.code, { conflicts: placement.conflicts });

  return {
    ok: true,
    staffId: staff.staffId,
    service,
    variant,
    plan,
    busy: busyForVisit(plan, input.ref),
    startAt: zonedToInstant(date, plan.startMin, timezone),
    endAt: zonedToInstant(date, plan.endMin, timezone),
    warnings: placement.warnings,
  };
}

/**
 * Jedna próba rezerwacji u wskazanej osoby. Zwraca plan z wpisami `busy` do
 * zapisania albo kod odmowy; nie rzuca wyjątku dla złych DOKUMENTÓW z bazy.
 * Wyjątek (`RangeError`) oznacza błąd wywołania: zła data, strefa, limity,
 * tryb albo puste `ref` — wejście z przeglądarki waliduj przed wywołaniem.
 *
 * Funkcja jest czysta: wywołana ponownie w ponowionej transakcji na świeżo
 * odczytanych dokumentach daje świeży wynik.
 *
 * Poza zakresem (sprawdza wywołujący): `Tenant.active`, `Staff.active`,
 * limit rezerwacji na numer, blokada klientki, App Check.
 */
export function planBooking(input: BookingAttempt): BookingAttemptResult {
  const visit = resolveVisit(input);
  if ('ok' in visit) return visit;
  return placeForStaff(input, input, visit.service, visit.variant);
}

/** Od najbardziej do najmniej użytecznego komunikatu, gdy nikt nie ma terminu. */
const REFUSAL_PRIORITY: readonly BookingRefusalCode[] = [
  'collision',
  'outside_hours',
  'invalid_schedule',
  'staff_not_allowed',
];

/**
 * Próba rezerwacji u „dowolnej osoby": sprawdza każdą kandydatkę tą samą
 * regułą co `planBooking` i spośród tych, które mają termin, wybiera osobę
 * przez `pickStaffForSlot` (najmniej minut `work` w dniu, potem `order`).
 * Dokumenty dni WSZYSTKICH kandydatek muszą być odczytane w tej samej
 * transakcji.
 *
 * Gdy nikt nie ma terminu: `collision`, jeśli choć jedna osoba jest po prostu
 * zajęta; w dalszej kolejności `outside_hours`, `invalid_schedule`,
 * `staff_not_allowed` (także dla pustej listy kandydatek).
 */
export function planBookingAnyStaff(input: BookingAttemptAnyStaff): BookingAttemptResult {
  const visit = resolveVisit(input);
  if ('ok' in visit) return visit;

  const results = input.staff.map((staff) => ({
    staff,
    result: placeForStaff(input, staff, visit.service, visit.variant),
  }));
  const available = results.filter(({ result }) => result.ok);
  if (available.length > 0) {
    const picked = pickStaffForSlot(available.map(({ staff }) => staff));
    return available.find(({ staff }) => staff.staffId === picked)!.result;
  }
  for (const code of REFUSAL_PRIORITY) {
    const hit = results.find(({ result }) => !result.ok && result.code === code);
    if (hit) return hit.result;
  }
  return refused('staff_not_allowed');
}
