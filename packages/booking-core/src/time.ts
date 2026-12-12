// ============================================================
// Czas w strefie salonu.
//
// Jedyne miejsce w repo, które zamienia „data + minuta dnia w strefie
// salonu" na chwilę i odwrotnie. Bez bibliotek: przesunięcie strefy czytamy
// z `Intl.DateTimeFormat` z jawnym `timeZone`, a obiektu `Date` używamy
// wyłącznie przez metody UTC. Wynik nie zależy od strefy procesu ani
// przeglądarki (dowodzi tego test `time.tz.test.ts`).
// ============================================================
import { DAYS_OF_WEEK } from '@bookingapp/shared-types';
import type { DateString, DayOfWeek, Instant, MinuteOfDay } from './types';
import { MINUTES_PER_DAY, MS_PER_MINUTE } from './types';

const MS_PER_DAY = MINUTES_PER_DAY * MS_PER_MINUTE;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

// ------------------------------------------------------------
// Daty kalendarzowe (bez strefy)
// ------------------------------------------------------------

/** Północ UTC danej daty kalendarzowej; rzuca `RangeError` dla złej daty. */
function dateToUtcMs(date: DateString): number {
  const match = DATE_PATTERN.exec(date);
  if (match) {
    const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    // Odrzuca daty typu 2027-02-30 (Date.UTC po cichu przenosi je na marzec).
    if (new Date(ms).toISOString().slice(0, 10) === date) return ms;
  }
  throw new RangeError(`Niepoprawna data "${date}" — oczekiwany format YYYY-MM-DD.`);
}

function utcMsToDate(ms: number): DateString {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Czy napis jest poprawną datą kalendarzową `YYYY-MM-DD`. */
export function isValidDate(date: string): boolean {
  try {
    dateToUtcMs(date);
    return true;
  } catch {
    return false;
  }
}

/** Data przesunięta o `days` dni kalendarzowych (także ujemnie). */
export function addDays(date: DateString, days: number): DateString {
  if (!Number.isInteger(days)) throw new RangeError(`Liczba dni musi być całkowita: ${days}.`);
  return utcMsToDate(dateToUtcMs(date) + days * MS_PER_DAY);
}

/**
 * Dzień tygodnia daty kalendarzowej. Liczony z samej daty — nie zależy od
 * żadnej strefy (data `YYYY-MM-DD` w strefie salonu ma jeden dzień tygodnia).
 */
export function dayOfWeek(date: DateString): DayOfWeek {
  // getUTCDay: 0 = niedziela; DAYS_OF_WEEK zaczyna się od poniedziałku.
  return DAYS_OF_WEEK[(new Date(dateToUtcMs(date)).getUTCDay() + 6) % 7];
}

// ------------------------------------------------------------
// Przesunięcie strefy
// ------------------------------------------------------------

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timezone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        calendar: 'gregory',
        numberingSystem: 'latn',
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      throw new RangeError(`Nieznana strefa czasowa "${timezone}".`);
    }
    formatters.set(timezone, formatter);
  }
  return formatter;
}

/** Czas ścienny w strefie zapisany jako „udawane" milisekundy UTC. */
function wallClockAsUtcMs(instant: Instant, timezone: string): number {
  if (!Number.isFinite(instant)) throw new RangeError(`Niepoprawna chwila: ${instant}.`);
  const fields: Record<string, number> = {};
  for (const part of formatterFor(timezone).formatToParts(new Date(instant))) {
    if (part.type !== 'literal') fields[part.type] = Number(part.value);
  }
  return Date.UTC(
    fields.year,
    fields.month - 1,
    fields.day,
    fields.hour,
    fields.minute,
    fields.second,
  );
}

/** Przesunięcie strefy względem UTC w danej chwili, w ms (Warszawa zimą: +3 600 000). */
function offsetMsAt(instant: Instant, timezone: string): number {
  const wholeSeconds = Math.floor(instant / 1000) * 1000;
  return wallClockAsUtcMs(wholeSeconds, timezone) - wholeSeconds;
}

// ------------------------------------------------------------
// Data + minuta w strefie salonu  <->  chwila
// ------------------------------------------------------------

/**
 * `unique` — zwykła minuta; `gap` — minuta nie istnieje (wiosenne
 * przestawienie zegara); `ambiguous` — minuta występuje dwa razy (jesienne).
 */
export type ZonedTimeKind = 'unique' | 'gap' | 'ambiguous';

export interface ResolvedZonedTime {
  instant: Instant;
  kind: ZonedTimeKind;
}

/**
 * Zamienia datę i minutę dnia w strefie salonu na chwilę oraz mówi, czy ta
 * minuta jest zwykła, nieistniejąca czy dwuznaczna.
 *
 * Zasada (taka sama jak tryb „compatible" w Temporal i jak w java.time):
 * - minuta NIEISTNIEJĄCA (2027-03-28 02:00–02:59 w Europe/Warsaw) jest
 *   przesuwana do przodu o długość luki: 02:30 → chwila 03:30 czasu letniego;
 * - minuta DWUZNACZNA (2027-10-31 02:00–02:59) oznacza PIERWSZE wystąpienie,
 *   czyli jeszcze czas letni.
 * Dla minut istniejących wynik jest niemalejący względem (data, minuta).
 * Minuty z luki wychodzą przed szereg (02:45 daje chwilę późniejszą niż
 * 03:00), dlatego silnik nie proponuje startu wizyty w luce (`kind: 'gap'`).
 *
 * `minuteOfDay` to liczba całkowita 0–1440; 1440 = północ następnego dnia
 * (koniec przedziału `[start, end)`).
 */
export function resolveZonedTime(
  date: DateString,
  minuteOfDay: MinuteOfDay,
  timezone: string,
): ResolvedZonedTime {
  if (!Number.isInteger(minuteOfDay) || minuteOfDay < 0 || minuteOfDay > MINUTES_PER_DAY) {
    throw new RangeError(`Minuta dnia poza zakresem 0–${MINUTES_PER_DAY}: ${minuteOfDay}.`);
  }
  // Czas ścienny potraktowany jak UTC; prawdziwa chwila = naive − przesunięcie.
  const naive = dateToUtcMs(date) + minuteOfDay * MS_PER_MINUTE;

  // Przesunięcia obowiązujące na pewno przed i na pewno po szukanej chwili
  // (przesunięcia stref mieszczą się w ±14 h, więc doba zapasu wystarcza).
  const before = offsetMsAt(naive - MS_PER_DAY, timezone);
  const after = offsetMsAt(naive + MS_PER_DAY, timezone);
  const candidates = before === after ? [before] : [before, after];
  const matching = candidates
    .map((offset) => ({ offset, instant: naive - offset }))
    .filter(({ offset, instant }) => offsetMsAt(instant, timezone) === offset)
    .map(({ instant }) => instant);

  if (matching.length === 1) return { instant: matching[0], kind: 'unique' };
  if (matching.length === 2) return { instant: Math.min(...matching), kind: 'ambiguous' };
  // Luka: liczymy przesunięciem sprzed zmiany, co przesuwa czas ścienny do przodu.
  return { instant: naive - before, kind: 'gap' };
}

/**
 * Chwila odpowiadająca dacie i minucie dnia w strefie salonu. Jedyna funkcja,
 * którą wolno liczyć `startAt` / `endAt` rezerwacji. Zachowanie przy zmianie
 * czasu: patrz `resolveZonedTime`.
 */
export function zonedToInstant(
  date: DateString,
  minuteOfDay: MinuteOfDay,
  timezone: string,
): Instant {
  return resolveZonedTime(date, minuteOfDay, timezone).instant;
}

export interface ZonedDateTime {
  date: DateString;
  /** 0–1439; sekundy i milisekundy są obcinane w dół. */
  minuteOfDay: MinuteOfDay;
}

/**
 * Funkcja odwrotna: data i minuta dnia w strefie salonu dla danej chwili.
 * Zawsze jednoznaczna. Uwaga na dwuznaczną godzinę jesienią: obie chwile
 * (02:30 letnie i 02:30 zimowe) dają tę samą parę, więc
 * `zonedToInstant(instantToZoned(x))` zwraca wtedy pierwsze wystąpienie.
 */
export function instantToZoned(instant: Instant, timezone: string): ZonedDateTime {
  const wall = wallClockAsUtcMs(instant, timezone);
  const midnight = Math.floor(wall / MS_PER_DAY) * MS_PER_DAY;
  return {
    date: utcMsToDate(midnight),
    minuteOfDay: Math.floor((wall - midnight) / MS_PER_MINUTE),
  };
}

/** Dzisiejsza data w strefie salonu dla podanej chwili „teraz". */
export function dateInZone(instant: Instant, timezone: string): DateString {
  return instantToZoned(instant, timezone).date;
}

/**
 * Rzeczywista długość doby w strefie salonu, w minutach: zwykle 1440,
 * 1380 w dniu przejścia na czas letni, 1500 w dniu powrotu na zimowy.
 */
export function dayLengthMin(date: DateString, timezone: string): number {
  const start = zonedToInstant(date, 0, timezone);
  const end = zonedToInstant(addDays(date, 1), 0, timezone);
  return (end - start) / MS_PER_MINUTE;
}
