import { describe, expect, it } from 'vitest';
import { isWithinRanges, normalizeRanges, rangesOverlap, subtractRanges } from './ranges';
import { clone, hm, range } from './testing';

describe('normalizeRanges', () => {
  it('sortuje i scala przedziały nakładające się oraz stykające', () => {
    expect(
      normalizeRanges([range(600, 720), range(480, 540), range(540, 600), range(700, 800)]),
    ).toEqual([range(480, 800)]);
  });

  it('zostawia osobno przedziały z przerwą', () => {
    expect(normalizeRanges([range(780, 1020), range(540, 720)])).toEqual([
      range(540, 720),
      range(780, 1020),
    ]);
  });

  it('odrzuca przedziały puste, odwrócone i nieliczbowe', () => {
    expect(
      normalizeRanges([
        range(600, 600),
        range(700, 650),
        range(Number.NaN, 700),
        range(100, Number.POSITIVE_INFINITY),
      ]),
    ).toEqual([]);
  });

  it('przycina do zakresu doby', () => {
    expect(normalizeRanges([range(-30, 60), range(1400, 1500)])).toEqual([
      range(0, 60),
      range(1400, 1440),
    ]);
  });

  it('nie zmienia wejścia i gubi dodatkowe pola', () => {
    const input = [{ startMin: 600, endMin: 660, kind: 'work', ref: 'b1' }];
    const copy = clone(input);
    expect(normalizeRanges(input)).toEqual([{ startMin: 600, endMin: 660 }]);
    expect(input).toEqual(copy);
  });
});

describe('subtractRanges', () => {
  const day = [range(hm(9), hm(17))];

  it('bez zajętości zwraca okno', () => {
    expect(subtractRanges(day, [])).toEqual(day);
  });

  it('wycina zajętość ze środka okna', () => {
    expect(subtractRanges(day, [range(hm(11), hm(12))])).toEqual([
      range(hm(9), hm(11)),
      range(hm(12), hm(17)),
    ]);
  });

  it('zajętość na początku i na końcu okna skraca je z obu stron', () => {
    expect(subtractRanges(day, [range(hm(9), hm(10)), range(hm(16), hm(17))])).toEqual([
      range(hm(10), hm(16)),
    ]);
  });

  it('zajętość stykająca się z oknem z zewnątrz niczego nie zabiera', () => {
    expect(subtractRanges(day, [range(hm(8), hm(9)), range(hm(17), hm(18))])).toEqual(day);
  });

  it('zajętość wychodząca poza okno jest przycinana do okna', () => {
    expect(subtractRanges(day, [range(hm(8), hm(9, 30)), range(hm(16, 30), hm(18))])).toEqual([
      range(hm(9, 30), hm(16, 30)),
    ]);
  });

  it('nakładające się i nieposortowane wpisy zajętości działają jak ich suma', () => {
    expect(
      subtractRanges(day, [
        range(hm(12), hm(14)),
        range(hm(10), hm(11, 30)),
        range(hm(11), hm(12, 30)),
        range(hm(10, 15), hm(10, 45)),
      ]),
    ).toEqual([range(hm(9), hm(10)), range(hm(14), hm(17))]);
  });

  it('zajętość pokrywająca całe okno nie zostawia nic', () => {
    expect(subtractRanges(day, [range(hm(8), hm(18))])).toEqual([]);
    expect(subtractRanges(day, [range(hm(9), hm(17))])).toEqual([]);
  });

  it('jedna zajętość obejmująca przerwę wycina oba okna', () => {
    const split = [range(hm(9), hm(12)), range(hm(13), hm(17))];
    expect(subtractRanges(split, [range(hm(11), hm(14))])).toEqual([
      range(hm(9), hm(11)),
      range(hm(14), hm(17)),
    ]);
  });

  it('puste okno daje pusty wynik', () => {
    expect(subtractRanges([], [range(hm(9), hm(10))])).toEqual([]);
  });
});

describe('rangesOverlap i isWithinRanges', () => {
  it('styk przedziałów to nie kolizja', () => {
    expect(rangesOverlap(range(540, 600), range(600, 660))).toBe(false);
    expect(rangesOverlap(range(600, 660), range(540, 600))).toBe(false);
  });

  it('wspólna minuta to kolizja', () => {
    expect(rangesOverlap(range(540, 601), range(600, 660))).toBe(true);
    expect(rangesOverlap(range(540, 720), range(600, 660))).toBe(true);
  });

  it('przedział mieści się w oknie także wtedy, gdy kończy się równo z nim', () => {
    expect(isWithinRanges(range(hm(16), hm(17)), [range(hm(9), hm(17))])).toBe(true);
    expect(isWithinRanges(range(hm(16), hm(17, 15)), [range(hm(9), hm(17))])).toBe(false);
  });

  it('przedział może przejść przez styk dwóch okien, ale nie przez przerwę', () => {
    expect(isWithinRanges(range(690, 750), [range(540, 720), range(720, 1020)])).toBe(true);
    expect(isWithinRanges(range(690, 800), [range(540, 720), range(780, 1020)])).toBe(false);
  });

  it('pusty przedział nigdzie się nie mieści', () => {
    expect(isWithinRanges(range(600, 600), [range(540, 1020)])).toBe(false);
  });
});
