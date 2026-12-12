// Godziny pracy: formatowanie i walidacja formularza grafiku. Czyste funkcje.
// To NIE jest silnik wolnych terminów (ten powstanie w `packages/booking-core`).
import { DAYS_OF_WEEK, Model } from '@bookingapp/shared-types';
import type { DayOfWeek } from '@bookingapp/shared-types';

export const DAY_LABELS: Record<DayOfWeek, string> = {
  mon: 'Poniedziałek',
  tue: 'Wtorek',
  wed: 'Środa',
  thu: 'Czwartek',
  fri: 'Piątek',
  sat: 'Sobota',
  sun: 'Niedziela',
};

export const DAY_SHORT_LABELS: Record<DayOfWeek, string> = {
  mon: 'pon.',
  tue: 'wt.',
  wed: 'śr.',
  thu: 'czw.',
  fri: 'pt.',
  sat: 'sob.',
  sun: 'niedz.',
};

/** Minuty od północy jako „9:00", „17:30". */
export function formatMinuteOfDay(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

/** „9:00–12:00, 15:00–19:00". Pusta lista → pusty napis. */
export function formatRanges(ranges: Model.MinuteRange[]): string {
  return [...ranges]
    .sort((a, b) => a.startMin - b.startMin)
    .map((r) => `${formatMinuteOfDay(r.startMin)}–${formatMinuteOfDay(r.endMin)}`)
    .join(', ');
}

/** Minuty od północy → wartość pola `<input type="time">` („09:00"). */
export function minuteToTimeInput(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Wartość pola `<input type="time">` → minuty od północy; `null`, gdy niepoprawna. */
export function timeInputToMinute(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 24 || m > 59 || (h === 24 && m > 0)) return null;
  return h * 60 + m;
}

export interface WeekSummaryRow {
  /** „pon.–pt." albo „sob." */
  days: string;
  /** „9:00–18:00" albo `null`, gdy w te dni osoba nie przyjmuje. */
  hours: string | null;
}

/**
 * Tydzień w skrócie: kolejne dni z tymi samymi godzinami łączymy w jeden wiersz,
 * np. „pon.–pt. 9:00–18:00", „sob.–niedz. —".
 */
export function summarizeWeek(
  days: Partial<Record<DayOfWeek, Model.MinuteRange[]>> | null | undefined
): WeekSummaryRow[] {
  const rows: { from: DayOfWeek; to: DayOfWeek; hours: string }[] = [];
  for (const day of DAYS_OF_WEEK) {
    const hours = formatRanges(days?.[day] ?? []);
    const last = rows[rows.length - 1];
    if (last && last.hours === hours) {
      last.to = day;
    } else {
      rows.push({ from: day, to: day, hours });
    }
  }
  return rows.map((row) => ({
    days:
      row.from === row.to
        ? DAY_SHORT_LABELS[row.from]
        : `${DAY_SHORT_LABELS[row.from]}–${DAY_SHORT_LABELS[row.to]}`,
    hours: row.hours === '' ? null : row.hours,
  }));
}

/** Czy w tygodniu jest choć jeden dzień z godzinami pracy. */
export function hasAnyHours(
  days: Partial<Record<DayOfWeek, Model.MinuteRange[]>> | null | undefined
): boolean {
  return DAYS_OF_WEEK.some((day) => (days?.[day] ?? []).length > 0);
}

/**
 * Sprawdza przedziały jednego dnia w formularzu grafiku. Zwraca komunikat dla
 * personelu albo `null`, gdy wszystko w porządku. Wymaga wielokrotności kroku
 * siatki (15 min), bo na tej siatce silnik będzie liczył terminy.
 */
/** Limit z reguł Firestore: najwyżej tyle przedziałów na dzień tygodnia i na wyjątek. */
export const MAX_RANGES_PER_DAY = 12;

export function validateDayRanges(
  ranges: Model.MinuteRange[],
  stepMin: number = Model.SLOT_STEP_MIN
): string | null {
  if (ranges.length > MAX_RANGES_PER_DAY) {
    return `W jednym dniu może być najwyżej ${MAX_RANGES_PER_DAY} przedziałów.`;
  }
  for (const r of ranges) {
    if (
      !Number.isInteger(r.startMin) ||
      !Number.isInteger(r.endMin) ||
      r.startMin < 0 ||
      r.endMin > 24 * 60
    ) {
      return 'Podaj godziny w zakresie doby.';
    }
    if (r.startMin >= r.endMin) {
      return 'Godzina zakończenia musi być późniejsza niż rozpoczęcia.';
    }
    if (r.startMin % stepMin !== 0 || r.endMin % stepMin !== 0) {
      return `Godziny ustawiamy co ${stepMin} minut (np. 9:00, 9:15, 9:30).`;
    }
  }
  const sorted = [...ranges].sort((a, b) => a.startMin - b.startMin);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].startMin < sorted[i - 1].endMin) {
      return 'Przedziały godzin nie mogą na siebie nachodzić.';
    }
  }
  return null;
}

/** Przedziały gotowe do zapisu: posortowane, stykające się połączone w jeden. */
export function normalizeRanges(ranges: Model.MinuteRange[]): Model.MinuteRange[] {
  const sorted = [...ranges].sort((a, b) => a.startMin - b.startMin);
  const out: Model.MinuteRange[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && last.endMin === r.startMin) {
      last.endMin = r.endMin;
    } else {
      out.push({ startMin: r.startMin, endMin: r.endMin });
    }
  }
  return out;
}

/**
 * Dzisiejsza data (`YYYY-MM-DD`) w strefie salonu — nigdy w strefie przeglądarki.
 */
export function todayInTimeZone(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * Data `YYYY-MM-DD` jako „wtorek, 15 grudnia". Dzień kalendarzowy nie zależy
 * od strefy, więc formatujemy go w UTC, żeby przeglądarka go nie przesunęła.
 */
export function formatDateLong(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat('pl-PL', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}
