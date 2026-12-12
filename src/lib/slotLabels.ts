// Napisy kroku terminu: daty, zakres godzin, etykiety dni dla czytnika ekranu
// i ogłoszenie liczby wolnych godzin. Czyste funkcje; nazwy miesięcy i dni są
// wpisane wprost, żeby wynik nie zależał od danych językowych środowiska.
// Data `YYYY-MM-DD` to dzień w strefie salonu — nigdy nie przechodzi przez
// `Date` w strefie przeglądarki.
import { dayOfWeek } from '@bookingapp/booking-core';
import type { DayOfWeek, Model } from '@bookingapp/shared-types';
import { DAY_SHORT_LABELS, formatMinuteOfDay } from './schedule';
import type { DayState, DayStatus } from './slotCalendar';

const MONTHS_GENITIVE = [
  'stycznia',
  'lutego',
  'marca',
  'kwietnia',
  'maja',
  'czerwca',
  'lipca',
  'sierpnia',
  'września',
  'października',
  'listopada',
  'grudnia',
];

const MONTHS_NOMINATIVE = [
  'styczeń',
  'luty',
  'marzec',
  'kwiecień',
  'maj',
  'czerwiec',
  'lipiec',
  'sierpień',
  'wrzesień',
  'październik',
  'listopad',
  'grudzień',
];

const WEEKDAY_NAMES: Record<DayOfWeek, string> = {
  mon: 'poniedziałek',
  tue: 'wtorek',
  wed: 'środa',
  thu: 'czwartek',
  fri: 'piątek',
  sat: 'sobota',
  sun: 'niedziela',
};

/** „w poniedziałek", „we wtorek", „w środę"… */
const WEEKDAY_ON: Record<DayOfWeek, string> = {
  mon: 'w poniedziałek',
  tue: 'we wtorek',
  wed: 'w środę',
  thu: 'w czwartek',
  fri: 'w piątek',
  sat: 'w sobotę',
  sun: 'w niedzielę',
};

/** Dwuliterowe skróty do paska dni (pole dnia ma ok. 45 px szerokości). */
export const WEEKDAY_STRIP_LABELS: Record<DayOfWeek, string> = {
  mon: 'pn',
  tue: 'wt',
  wed: 'śr',
  thu: 'cz',
  fri: 'pt',
  sat: 'sb',
  sun: 'nd',
};

function parts(date: Model.DateString): { year: number; month: number; day: number } {
  const [year, month, day] = date.split('-').map(Number);
  return { year, month, day };
}

/** Numer dnia miesiąca bez zera wiodącego: `2026-12-05` → 5. */
export function dayOfMonth(date: Model.DateString): number {
  return parts(date).day;
}

/** „15 grudnia". */
export function formatDayMonth(date: Model.DateString): string {
  const { month, day } = parts(date);
  return `${day} ${MONTHS_GENITIVE[month - 1]}`;
}

/** „wt. 15 grudnia". */
export function formatDateShort(date: Model.DateString): string {
  return `${DAY_SHORT_LABELS[dayOfWeek(date)]} ${formatDayMonth(date)}`;
}

/** „wtorek, 15 grudnia". */
export function formatDateFull(date: Model.DateString): string {
  return `${WEEKDAY_NAMES[dayOfWeek(date)]}, ${formatDayMonth(date)}`;
}

/** Godzina z minuty startu w strefie salonu: „9:00", „10:30". */
export function formatSlotTime(startMin: number): string {
  return formatMinuteOfDay(startMin);
}

/** „10:30–11:30" — czas wizyty bez buforu po wizycie. */
export function formatTimeRange(startMin: number, durationMin: number): string {
  return `${formatSlotTime(startMin)}–${formatSlotTime(startMin + durationMin)}`;
}

/** „wt. 15 grudnia, 10:30" — skrót najbliższego terminu. */
export function formatSlotShort(date: Model.DateString, startMin: number): string {
  return `${formatDateShort(date)}, ${formatSlotTime(startMin)}`;
}

/** „wt. 15 grudnia, 10:30–11:30" — linia dolnego paska. */
export function formatSlotRange(
  date: Model.DateString,
  startMin: number,
  durationMin: number
): string {
  return `${formatDateShort(date)}, ${formatTimeRange(startMin, durationMin)}`;
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Nazwa miesiąca nad paskiem tygodnia: „Grudzień 2026"; gdy tydzień łączy dwa
 * miesiące — „Listopad – grudzień 2026" albo „Grudzień 2026 – styczeń 2027".
 */
export function weekTitle(weekStart: Model.DateString, weekEnd: Model.DateString): string {
  const from = parts(weekStart);
  const to = parts(weekEnd);
  const fromName = capitalize(MONTHS_NOMINATIVE[from.month - 1]);
  if (from.year === to.year && from.month === to.month) return `${fromName} ${from.year}`;
  const toName = MONTHS_NOMINATIVE[to.month - 1];
  return from.year === to.year
    ? `${fromName} – ${toName} ${to.year}`
    : `${fromName} ${from.year} – ${toName} ${to.year}`;
}

/** Powód niedostępności dnia — dopisek etykiety dla czytnika ekranu. */
export const DAY_UNAVAILABLE_REASON: Record<Exclude<DayStatus, 'available'>, string> = {
  past: 'termin minął',
  beyond: 'rezerwacja jeszcze niedostępna',
  closed: 'nie przyjmujemy',
  full: 'brak wolnych godzin',
  pending: 'wczytuję wolne godziny',
};

/**
 * Pełna etykieta dnia: „wtorek, 15 grudnia", dziś z dopiskiem „dziś", dzień
 * niedostępny z powodem („sobota, 19 grudnia — nie przyjmujemy").
 */
export function dayLabel(day: Pick<DayState, 'date' | 'status' | 'isToday'>): string {
  const name = `${day.isToday ? 'dziś, ' : ''}${formatDateFull(day.date)}`;
  return day.status === 'available'
    ? name
    : `${name} — ${DAY_UNAVAILABLE_REASON[day.status]}`;
}

/** „we wtorek 15 grudnia" — do pytań i ogłoszeń. */
export function formatDateOn(date: Model.DateString): string {
  return `${WEEKDAY_ON[dayOfWeek(date)]} ${formatDayMonth(date)}`;
}

/** „1 wolna godzina", „3 wolne godziny", „8 wolnych godzin", „22 wolne godziny". */
export function freeHoursCount(count: number): string {
  const lastTwo = count % 100;
  const last = count % 10;
  if (count === 1) return '1 wolna godzina';
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) {
    return `${count} wolne godziny`;
  }
  return `${count} wolnych godzin`;
}

/** Ogłoszenie po zmianie dnia: „8 wolnych godzin we wtorek 15 grudnia". */
export function freeHoursAnnouncement(count: number, date: Model.DateString): string {
  return `${freeHoursCount(count)} ${formatDateOn(date)}`;
}
