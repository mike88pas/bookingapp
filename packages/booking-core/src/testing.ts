// Pomocnicze dane do testów pakietu (nie są eksportowane z index.ts).
import type { MinuteRange, WeeklyAvailability } from './types';

export const WARSAW = 'Europe/Warsaw';

/** Chwila z napisu ISO z jawnym `Z` — niezależna od strefy procesu. */
export function utc(iso: string): number {
  if (!iso.endsWith('Z')) throw new Error(`Chwila w testach musi kończyć się na Z: ${iso}`);
  return Date.parse(iso);
}

/** `hm(9, 30)` = 570 — minuta dnia. */
export function hm(hour: number, minute = 0): number {
  return hour * 60 + minute;
}

export function range(startMin: number, endMin: number): MinuteRange {
  return { startMin, endMin };
}

/** Pon.–pt. 9:00–17:00, sobota 9:00–13:00, niedziela wolna. */
export const WEEKLY: Pick<WeeklyAvailability, 'days'> = {
  days: {
    mon: [range(hm(9), hm(17))],
    tue: [range(hm(9), hm(17))],
    wed: [range(hm(9), hm(17))],
    thu: [range(hm(9), hm(17))],
    fri: [range(hm(9), hm(17))],
    sat: [range(hm(9), hm(13))],
    sun: [],
  },
};

export const LIMITS = { slotStepMin: 15, minLeadMin: 120, horizonDays: 60 };

/** Głęboka kopia danych testowych (pakiet nie ma typów DOM ani Node). */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

// --- część B: segmenty usług ---

export function work(durationMin: number): { kind: 'work'; durationMin: number } {
  return { kind: 'work', durationMin };
}

export function processing(durationMin: number): { kind: 'processing'; durationMin: number } {
  return { kind: 'processing', durationMin };
}

/** praca / działanie / praca — np. koloryzacja 30/45/30. */
export function wpw(a: number, b: number, c: number) {
  return { segments: [work(a), processing(b), work(c)] };
}

/** Jeden segment pracy, np. strzyżenie 45 min. */
export function solo(durationMin: number) {
  return { segments: [work(durationMin)] };
}
