// Godziny pracy osoby w konkretnym dniu i wolne przedziały po odjęciu zajętości.
import { normalizeRanges, subtractRanges } from './ranges';
import { dayOfWeek } from './time';
import type {
  AvailabilityException,
  DateString,
  MinuteRange,
  WeeklyAvailability,
} from './types';

/**
 * Okna pracy osoby w danym dniu.
 *
 * - Wyjątek na tę datę ma pierwszeństwo przed grafikiem tygodniowym:
 *   `closed` — dzień wolny; `custom` — godziny z `ranges` (brak lub pusta
 *   lista = dzień wolny).
 * - Bez wyjątku: przedziały z grafiku dla dnia tygodnia wynikającego z samej
 *   daty (nie ze strefy procesu). Brak grafiku albo brak wpisu dla dnia =
 *   dzień wolny.
 * - Z listy `exceptions` brany jest tylko wpis z `date` równym `date`, więc
 *   można przekazać wyjątki z całego zakresu dat.
 *
 * Wynik jest uporządkowany i scalony (`normalizeRanges`).
 */
export function workWindowsForDate(
  date: DateString,
  weekly: Pick<WeeklyAvailability, 'days'> | null | undefined,
  exceptions: readonly AvailabilityException[] = [],
): MinuteRange[] {
  // Najpierw dzień tygodnia: waliduje datę także wtedy, gdy rozstrzyga wyjątek.
  const day = dayOfWeek(date);
  const exception = exceptions.find((e) => e.date === date);
  if (exception) {
    if (exception.type === 'closed') return [];
    return normalizeRanges(exception.ranges ?? []);
  }
  return normalizeRanges(weekly?.days?.[day] ?? []);
}

/**
 * Wolne przedziały: okna pracy minus zajętość. `busy` to np. `DayIndex.busy`
 * (wpisy mogą się nakładać, wychodzić poza okna i nie muszą być posortowane)
 * albo jego podzbiór wybrany regułą kolizji.
 */
export function freeRanges(
  windows: readonly MinuteRange[],
  busy: readonly MinuteRange[] = [],
): MinuteRange[] {
  return subtractRanges(windows, busy);
}
