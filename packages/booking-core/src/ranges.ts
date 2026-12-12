// Arytmetyka przedziałów minut `[startMin, endMin)` w obrębie jednego dnia.
import type { MinuteRange } from './types';
import { MINUTES_PER_DAY } from './types';

/**
 * Porządkuje listę przedziałów: przycina do 0–1440, odrzuca puste, odwrócone
 * i nieliczbowe, sortuje i scala przedziały nakładające się oraz stykające
 * (8:00–12:00 i 12:00–16:00 dają 8:00–16:00). Wynik zawiera tylko
 * `startMin` i `endMin`, nawet jeśli wejście miało dodatkowe pola.
 */
export function normalizeRanges(ranges: readonly MinuteRange[]): MinuteRange[] {
  const cleaned: MinuteRange[] = [];
  for (const range of ranges) {
    if (!Number.isFinite(range.startMin) || !Number.isFinite(range.endMin)) continue;
    const startMin = Math.max(0, range.startMin);
    const endMin = Math.min(MINUTES_PER_DAY, range.endMin);
    if (startMin < endMin) cleaned.push({ startMin, endMin });
  }
  cleaned.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  const merged: MinuteRange[] = [];
  for (const range of cleaned) {
    const last = merged[merged.length - 1];
    if (last && range.startMin <= last.endMin) {
      last.endMin = Math.max(last.endMin, range.endMin);
    } else {
      merged.push(range);
    }
  }
  return merged;
}

/**
 * `base` minus `remove`. Oba wejścia mogą być nieposortowane i mogą się
 * nakładać; wynik jest uporządkowany jak w `normalizeRanges`.
 * Przedziały są półotwarte, więc zajętość kończąca się o 10:00 nie zabiera
 * minuty 10:00.
 */
export function subtractRanges(
  base: readonly MinuteRange[],
  remove: readonly MinuteRange[],
): MinuteRange[] {
  const holes = normalizeRanges(remove);
  const result: MinuteRange[] = [];
  for (const range of normalizeRanges(base)) {
    let cursor = range.startMin;
    for (const hole of holes) {
      if (hole.endMin <= cursor) continue;
      if (hole.startMin >= range.endMin) break;
      if (hole.startMin > cursor) result.push({ startMin: cursor, endMin: hole.startMin });
      cursor = Math.max(cursor, hole.endMin);
      if (cursor >= range.endMin) break;
    }
    if (cursor < range.endMin) result.push({ startMin: cursor, endMin: range.endMin });
  }
  return result;
}

/** Czy dwa przedziały półotwarte mają wspólną minutę (styk to nie kolizja). */
export function rangesOverlap(a: MinuteRange, b: MinuteRange): boolean {
  return a.startMin < b.endMin && b.startMin < a.endMin;
}

/** Czy `range` mieści się w całości w którymś z przedziałów (po scaleniu). */
export function isWithinRanges(range: MinuteRange, ranges: readonly MinuteRange[]): boolean {
  if (!(range.startMin < range.endMin)) return false;
  return normalizeRanges(ranges).some(
    (r) => range.startMin >= r.startMin && range.endMin <= r.endMin,
  );
}
