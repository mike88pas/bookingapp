// Kalendarz kroku terminu: stan dni tygodnia (z powodem niedostępności),
// grupy godzin, najbliższy wolny termin i różnica stref. Czyste funkcje — bez
// Reacta, Firebase i zegara („teraz" i strefa salonu to zawsze parametry).
//
// To NIE jest drugi silnik terminów: wolne godziny liczy wyłącznie
// `@bookingapp/booking-core` (`listDaySlots`, `listDaySlotsAnyStaff`). Tutaj
// tylko składamy jego wyniki w to, co pokazuje ekran.
import {
  addDays,
  bookingWindow,
  dateInZone,
  dayOfWeek,
  hasErrors,
  instantToZoned,
  listDaySlots,
  listDaySlotsAnyStaff,
  validateAvailabilityException,
  validateBusy,
  validateService,
  validateWeeklyAvailability,
  workWindowsForDate,
  type BookingWindow,
  type BusyLike,
} from '@bookingapp/booking-core';
import { DAYS_OF_WEEK, type Model } from '@bookingapp/shared-types';

// ------------------------------------------------------------
// Dane wejściowe
// ------------------------------------------------------------

/** Grafik jednej osoby: to, co silnik potrzebuje poza zajętością dnia. */
export interface CalendarStaff {
  staffId: string;
  /** `Staff.order` — rozstrzyga remisy przy „dowolnej osobie". */
  order: number;
  /** `null` = osoba nie ma jeszcze ustawionych godzin (brak terminów). */
  weekly: Pick<Model.WeeklyAvailability, 'days'> | null;
  exceptions: Model.AvailabilityException[];
}

export type CalendarLimits = Pick<
  Model.BookingLimits,
  'slotStepMin' | 'minLeadMin' | 'horizonDays'
>;

/** Wszystko, co stałe dla kroku terminu: salon, wariant i osoby. */
export interface CalendarContext {
  /** `Tenant.timezone` — jedyne źródło strefy. */
  timezone: string;
  limits: CalendarLimits;
  segments: Model.ServiceSegment[];
  bufferAfterMin: number;
  /** Jedna osoba = wybrana osoba; kilka = „dowolna osoba". */
  staff: CalendarStaff[];
  /**
   * Zmiana terminu: id przenoszonej wizyty. Jej własne wpisy w dokumencie dnia
   * (`BusyInterval.ref`) nie blokują godzin — inaczej nie dałoby się przesunąć
   * wizyty np. o pół godziny.
   */
  ignoreRef?: string;
  /** Zmiana terminu: obecny termin wizyty — nie jest proponowany. */
  hiddenSlot?: { date: Model.DateString; startMin: number };
}

/**
 * Zajętość jednej osoby: data → wpisy `DayIndex.busy`. Brak daty = pusto.
 * `'invalid'` = dokument dnia jest zepsuty: nie wiemy, co jest zajęte, więc
 * osoba nie ma tego dnia żadnych terminów (nigdy „brak zajętości").
 */
export type StaffBusy = Record<Model.DateString, BusyLike[] | 'invalid'>;

/**
 * `DayIndex.busy` odczytane z bazy albo `'invalid'`, gdy nie przechodzi
 * `validateBusy` z silnika (to samo sprawdzenie robi serwer): tablica wpisów
 * z całkowitymi minutami `0 ≤ startMin < endMin ≤ 1440`, znanym `kind`
 * i niepustym `ref`.
 */
export function readDayBusy(value: unknown): BusyLike[] | 'invalid' {
  if (hasErrors(validateBusy(value))) return 'invalid';
  return (value as Model.BusyInterval[]).map(({ startMin, endMin, kind, ref }) => ({
    startMin,
    endMin,
    kind,
    ref,
  }));
}

/** Zajętość tygodnia: `staffId` → daty. Brak osoby = pusto. */
export type WeekBusy = Record<string, StaffBusy>;

// ------------------------------------------------------------
// Tygodnie
// ------------------------------------------------------------

/** Poniedziałek tygodnia, w którym leży data. */
export function weekStartOf(date: Model.DateString): Model.DateString {
  return addDays(date, -DAYS_OF_WEEK.indexOf(dayOfWeek(date)));
}

/** Siedem dat tygodnia, od poniedziałku do niedzieli. */
export function weekDates(weekStart: Model.DateString): Model.DateString[] {
  return DAYS_OF_WEEK.map((_, index) => addDays(weekStart, index));
}

/** Niedziela tygodnia zaczynającego się w `weekStart`. */
export function weekEndOf(weekStart: Model.DateString): Model.DateString {
  return addDays(weekStart, 6);
}

/**
 * Poniedziałki tygodni, w których da się cokolwiek zarezerwować: od tygodnia
 * z pierwszym dozwolonym dniem do tygodnia z końcem horyzontu. Pusta lista,
 * gdy okno rezerwacji jest puste.
 */
export function windowWeeks(window: BookingWindow): Model.DateString[] {
  if (window.firstDate > window.lastDate) return [];
  const weeks: Model.DateString[] = [];
  const last = weekStartOf(window.lastDate);
  for (let week = weekStartOf(window.firstDate); week <= last; week = addDays(week, 7)) {
    weeks.push(week);
  }
  return weeks;
}

// ------------------------------------------------------------
// Stan dnia
// ------------------------------------------------------------

/**
 * `available` — są wolne godziny; pozostałe to powody niedostępności:
 * `past` — dzień minął; `beyond` — dalej niż horyzont rezerwacji;
 * `closed` — nikt z wybranych osób tego dnia nie pracuje;
 * `full` — pracuje, ale nie ma wolnej godziny (zajęte albo za późno na dziś);
 * `pending` — zajętość dnia jeszcze się wczytuje.
 */
export type DayStatus = 'available' | 'past' | 'beyond' | 'closed' | 'full' | 'pending';

export interface DayState {
  date: Model.DateString;
  status: DayStatus;
  /** Dzisiejszy dzień w strefie salonu. */
  isToday: boolean;
  /** Minuty startu w strefie salonu, rosnąco; niepuste tylko dla `available`. */
  slots: number[];
}

/** Czy osoba ma tego dnia godziny pracy (zepsuty grafik = nie pracuje). */
function worksOn(person: CalendarStaff, date: Model.DateString): boolean {
  if (!person.weekly) {
    // Bez grafiku tygodniowego dzień otwiera tylko wyjątek z własnymi godzinami.
    if (!person.exceptions.some((e) => e.date === date)) return false;
  } else if (hasErrors(validateWeeklyAvailability(person.weekly))) {
    return false;
  }
  const exception = person.exceptions.find((e) => e.date === date);
  if (exception && hasErrors(validateAvailabilityException(exception))) return false;
  return workWindowsForDate(date, person.weekly, person.exceptions).length > 0;
}

/** Wolne godziny dnia z silnika: jedna osoba albo „dowolna osoba". */
function engineSlots(
  context: CalendarContext,
  date: Model.DateString,
  now: number,
  busy: WeekBusy
): number[] {
  const day = { date, timezone: context.timezone, now, limits: context.limits };
  const visit = { segments: context.segments, bufferAfterMin: context.bufferAfterMin };
  const people = context.staff.flatMap((person) => {
    const dayBusy = busy[person.staffId]?.[date] ?? [];
    // Zepsuty dokument dnia: ta osoba nie ma tego dnia terminów.
    if (dayBusy === 'invalid') return [];
    return [
      {
        staffId: person.staffId,
        order: person.order,
        weekly: person.weekly,
        exceptions: person.exceptions,
        busy: dayBusy.filter(
          (entry) => context.ignoreRef === undefined || entry.ref !== context.ignoreRef
        ),
      },
    ];
  });
  if (people.length === 0) return [];
  const slots =
    people.length === 1
      ? listDaySlots({ ...day, ...visit, ...people[0] })
      : listDaySlotsAnyStaff({ ...day, ...visit, staff: people }).map((slot) => slot.startMin);
  const hidden = context.hiddenSlot;
  return hidden && hidden.date === date
    ? slots.filter((startMin) => startMin !== hidden.startMin)
    : slots;
}

/**
 * Stan jednego dnia. `busy: null` = zajętość jeszcze nieznana — dni, które
 * mogłyby mieć terminy, dostają `pending`.
 *
 * Rzuca `RangeError` z silnika przy zepsutych limitach salonu albo zepsutych
 * segmentach wariantu — wywołujący łapie i pokazuje komunikat.
 */
export function dayState(
  context: CalendarContext,
  date: Model.DateString,
  now: number,
  busy: WeekBusy | null
): DayState {
  const window = bookingWindow(now, context.limits, context.timezone);
  const today = dateInZone(now, context.timezone);
  const state = (status: DayStatus, slots: number[] = []): DayState => ({
    date,
    status,
    isToday: date === today,
    slots,
  });

  if (date < today) return state('past');
  if (date > window.lastDate) return state('beyond');
  if (!context.staff.some((person) => worksOn(person, date))) return state('closed');
  if (busy === null) return state('pending');
  const slots = engineSlots(context, date, now, busy);
  return slots.length > 0 ? state('available', slots) : state('full');
}

/** Stany siedmiu dni tygodnia (poniedziałek–niedziela). */
export function weekStates(
  context: CalendarContext,
  weekStart: Model.DateString,
  now: number,
  busy: WeekBusy | null
): DayState[] {
  return weekDates(weekStart).map((date) => dayState(context, date, now, busy));
}

/**
 * Tydzień, zanim wczytają się grafiki: same daty, wszystko `pending`
 * (pasek dni jest widoczny od razu).
 */
export function pendingWeek(
  weekStart: Model.DateString,
  now: number,
  timezone: string
): DayState[] {
  const today = dateInZone(now, timezone);
  return weekDates(weekStart).map((date) => ({
    date,
    status: 'pending',
    isToday: date === today,
    slots: [],
  }));
}

/** Pierwszy dzień z wolną godziną. */
export function firstAvailableDay(days: readonly DayState[]): DayState | null {
  return days.find((day) => day.status === 'available') ?? null;
}

/**
 * Czy usługę da się zarezerwować online: dokument przechodzi walidację silnika
 * (serwer odrzuci rezerwację usługi, która jej nie przechodzi). Zepsuty krok
 * siatki salonu też daje `false`.
 */
export function isServiceBookable(service: unknown, slotStepMin: number): boolean {
  try {
    return !hasErrors(validateService(service, { slotStepMin }));
  } catch {
    return false;
  }
}

// ------------------------------------------------------------
// Grupy godzin
// ------------------------------------------------------------

export type DayPart = 'morning' | 'afternoon' | 'evening';

export interface SlotGroup {
  part: DayPart;
  label: string;
  slots: number[];
}

const NOON = 12 * 60;
const EVENING = 18 * 60;

const DAY_PART_LABELS: Record<DayPart, string> = {
  morning: 'Przed południem',
  afternoon: 'Po południu',
  evening: 'Wieczorem',
};

/** Pora dnia dla minuty startu: przed południem do 12:00, po południu 12:00–18:00, potem wieczór. */
export function dayPartOf(startMin: number): DayPart {
  if (startMin < NOON) return 'morning';
  return startMin < EVENING ? 'afternoon' : 'evening';
}

/** Godziny w grupach „Przed południem" / „Po południu" / „Wieczorem"; pusta grupa znika. */
export function groupSlots(slots: readonly number[]): SlotGroup[] {
  const parts: DayPart[] = ['morning', 'afternoon', 'evening'];
  return parts
    .map((part) => ({
      part,
      label: DAY_PART_LABELS[part],
      slots: slots.filter((startMin) => dayPartOf(startMin) === part),
    }))
    .filter((group) => group.slots.length > 0);
}

// ------------------------------------------------------------
// Najbliższy wolny termin
// ------------------------------------------------------------

export type NearestSlot =
  | { status: 'found'; date: Model.DateString; startMin: number }
  /** Trzeba wczytać tydzień `week`, żeby szukać dalej. */
  | { status: 'searching'; week: Model.DateString }
  /** Nie ma wolnego terminu w całym horyzoncie. */
  | { status: 'none' }
  /** Tygodnia `week` nie udało się wczytać. */
  | { status: 'error'; week: Model.DateString };

/**
 * Najbliższy wolny termin wśród tygodni wczytanych po kolei. `getWeek` zwraca
 * stany dni tygodnia, `'error'` albo `undefined` (jeszcze niewczytany) —
 * wtedy wynik mówi, który tydzień wczytać jako następny. Dzięki temu szukanie
 * idzie tydzień po tygodniu i kończy się na pierwszym tygodniu z terminem.
 */
export function nearestFreeSlot(
  weeks: readonly Model.DateString[],
  getWeek: (weekStart: Model.DateString) => readonly DayState[] | 'error' | undefined
): NearestSlot {
  for (const week of weeks) {
    const days = getWeek(week);
    if (days === undefined) return { status: 'searching', week };
    if (days === 'error') return { status: 'error', week };
    const day = firstAvailableDay(days);
    if (day) return { status: 'found', date: day.date, startMin: day.slots[0] };
  }
  return { status: 'none' };
}

// ------------------------------------------------------------
// Strefy
// ------------------------------------------------------------

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Czy zegar w strefie przeglądarki pokazuje co innego niż zegar salonu —
 * teraz albo kiedykolwiek do końca horyzontu rezerwacji (strefy o tej samej
 * godzinie dziś mogą się rozjechać po zmianie czasu). Porównujemy wskazania
 * zegara, nie nazwy stref: `Europe/Berlin` i `Europe/Warsaw` się nie różnią.
 * Nieznana strefa przeglądarki = różni się (wolimy podpowiedzieć za dużo).
 */
export function timezonesDiffer(
  browserTimezone: string | null | undefined,
  salonTimezone: string,
  now: number,
  horizonDays: number
): boolean {
  if (!browserTimezone) return true;
  if (browserTimezone === salonTimezone) return false;
  const days = Number.isInteger(horizonDays) && horizonDays > 0 ? horizonDays : 0;
  try {
    for (let day = 0; day <= days + 1; day++) {
      const instant = now + day * MS_PER_DAY;
      const browser = instantToZoned(instant, browserTimezone);
      const salon = instantToZoned(instant, salonTimezone);
      if (browser.date !== salon.date || browser.minuteOfDay !== salon.minuteOfDay) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}
