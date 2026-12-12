import { describe, expect, it } from 'vitest';
import { slotStarts } from './slots';
import { hm, range } from './testing';

describe('slotStarts', () => {
  it('daje starty co 15 min, ostatni kończy się równo z końcem okna', () => {
    expect(slotStarts([range(hm(9), hm(10, 30))], 60, 15)).toEqual([hm(9), hm(9, 15), hm(9, 30)]);
  });

  it('wizyta równa długości okna ma dokładnie jeden termin', () => {
    expect(slotStarts([range(hm(9), hm(10))], 60, 15)).toEqual([hm(9)]);
  });

  it('wizyta dłuższa niż okno nie ma terminu', () => {
    expect(slotStarts([range(hm(9), hm(10))], 75, 15)).toEqual([]);
  });

  it('brak okien = brak terminów', () => {
    expect(slotStarts([], 30, 15)).toEqual([]);
  });

  it('nie proponuje terminu przechodzącego przez przerwę między oknami', () => {
    const ranges = [range(hm(9), hm(10)), range(hm(10, 30), hm(12))];
    expect(slotStarts(ranges, 60, 15)).toEqual([hm(9), hm(10, 30), hm(10, 45), hm(11)]);
  });

  it('okna stykające się traktuje jak jedno', () => {
    expect(slotStarts([range(hm(9), hm(10)), range(hm(10), hm(11))], 90, 15)).toEqual([
      hm(9),
      hm(9, 15),
      hm(9, 30),
    ]);
  });

  it('siatka liczona jest od północy, nie od początku okna', () => {
    expect(slotStarts([range(hm(9, 10), hm(10, 5))], 30, 15)).toEqual([hm(9, 15), hm(9, 30)]);
  });

  it('obsługuje okno do północy i od północy', () => {
    expect(slotStarts([range(hm(23), 1440)], 30, 15)).toEqual([hm(23), hm(23, 15), hm(23, 30)]);
    expect(slotStarts([range(0, 45)], 30, 15)).toEqual([0, 15]);
  });

  it('działa dla innego kroku siatki', () => {
    expect(slotStarts([range(hm(9), hm(11))], 60, 30)).toEqual([hm(9), hm(9, 30), hm(10)]);
  });

  it('pełny dzień 9–17 dla wizyty 60 min to 29 terminów', () => {
    const starts = slotStarts([range(hm(9), hm(17))], 60, 15);
    expect(starts).toHaveLength(29);
    expect(starts[0]).toBe(hm(9));
    expect(starts.at(-1)).toBe(hm(16));
  });

  it.each([0, -15, 7.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'odrzuca długość wizyty i krok siatki równe %s (bez pętli nieskończonej)',
    (value) => {
      expect(() => slotStarts([range(540, 600)], value, 15)).toThrow(RangeError);
      expect(() => slotStarts([range(540, 600)], 30, value)).toThrow(RangeError);
    },
  );
});
