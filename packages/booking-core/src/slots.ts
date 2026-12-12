// Siatka terminów.
import { normalizeRanges } from './ranges';
import type { MinuteOfDay, MinuteRange } from './types';

function requirePositiveInteger(value: number, name: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} musi być dodatnią liczbą całkowitą minut: ${value}.`);
  }
}

/**
 * Kandydaci startu wizyty: minuty na siatce co `stepMin` liczonej OD PÓŁNOCY
 * (nie od początku okna), dla których cały przedział
 * `[start, start + durationMin)` mieści się w jednym z podanych przedziałów.
 * Wizyta może kończyć się równo z końcem przedziału.
 *
 * Przedziały stykające się są scalane, więc wizyta może przejść przez ich
 * granicę. Wynik rosnący, bez powtórzeń.
 */
export function slotStarts(
  ranges: readonly MinuteRange[],
  durationMin: number,
  stepMin: number,
): MinuteOfDay[] {
  requirePositiveInteger(durationMin, 'Długość wizyty');
  requirePositiveInteger(stepMin, 'Krok siatki');
  const starts: MinuteOfDay[] = [];
  for (const range of normalizeRanges(ranges)) {
    const first = Math.ceil(range.startMin / stepMin) * stepMin;
    for (let start = first; start + durationMin <= range.endMin; start += stepMin) {
      starts.push(start);
    }
  }
  return starts;
}
