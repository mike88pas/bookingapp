import { describe, expect, it } from 'vitest';
import {
  formatDateLong,
  formatMinuteOfDay,
  formatRanges,
  hasAnyHours,
  minuteToTimeInput,
  normalizeRanges,
  summarizeWeek,
  timeInputToMinute,
  todayInTimeZone,
  validateDayRanges,
} from './schedule';

const r = (startMin: number, endMin: number) => ({ startMin, endMin });
const h = (hours: number, minutes = 0) => hours * 60 + minutes;

describe('formatowanie godzin', () => {
  it('zamienia minuty od północy na godzinę', () => {
    expect(formatMinuteOfDay(540)).toBe('9:00');
    expect(formatMinuteOfDay(h(17, 30))).toBe('17:30');
    expect(formatMinuteOfDay(0)).toBe('0:00');
  });

  it('łączy przedziały w kolejności rosnącej', () => {
    expect(formatRanges([r(h(15), h(19)), r(h(9), h(12))])).toBe('9:00–12:00, 15:00–19:00');
    expect(formatRanges([])).toBe('');
  });

  it('konwertuje wartość pola time w obie strony', () => {
    expect(minuteToTimeInput(h(9))).toBe('09:00');
    expect(timeInputToMinute('09:15')).toBe(555);
    expect(timeInputToMinute('24:00')).toBe(1440);
    expect(timeInputToMinute('')).toBeNull();
    expect(timeInputToMinute('25:00')).toBeNull();
    expect(timeInputToMinute('9:75')).toBeNull();
  });
});

describe('tydzień w skrócie', () => {
  it('łączy kolejne dni z tymi samymi godzinami (Atelier Nouvé: 9–18 pon.–pt.)', () => {
    const day = [r(h(9), h(18))];
    expect(
      summarizeWeek({ mon: day, tue: day, wed: day, thu: day, fri: day, sat: [], sun: [] })
    ).toEqual([
      { days: 'pon.–pt.', hours: '9:00–18:00' },
      { days: 'sob.–niedz.', hours: null },
    ]);
  });

  it('obsługuje dwa przedziały w dniu i osobną sobotę (milosz-mma)', () => {
    const weekday = [r(h(9), h(12)), r(h(15), h(19))];
    expect(
      summarizeWeek({
        mon: weekday,
        tue: weekday,
        wed: weekday,
        thu: weekday,
        fri: weekday,
        sat: [r(h(10), h(14))],
        sun: [],
      })
    ).toEqual([
      { days: 'pon.–pt.', hours: '9:00–12:00, 15:00–19:00' },
      { days: 'sob.', hours: '10:00–14:00' },
      { days: 'niedz.', hours: null },
    ]);
  });

  it('brak dokumentu albo brak dni to tydzień bez godzin', () => {
    expect(summarizeWeek(null)).toEqual([{ days: 'pon.–niedz.', hours: null }]);
    expect(hasAnyHours(null)).toBe(false);
    expect(hasAnyHours({ mon: [] })).toBe(false);
    expect(hasAnyHours({ sat: [r(h(10), h(14))] })).toBe(true);
  });
});

describe('walidacja przedziałów dnia', () => {
  it('przyjmuje poprawne przedziały, także stykające się', () => {
    expect(validateDayRanges([r(h(9), h(12)), r(h(12), h(18))])).toBeNull();
    expect(validateDayRanges([])).toBeNull();
  });

  it('odrzuca koniec przed początkiem', () => {
    expect(validateDayRanges([r(h(12), h(9))])).toMatch(/późniejsza/);
    expect(validateDayRanges([r(h(9), h(9))])).toMatch(/późniejsza/);
  });

  it('odrzuca godziny spoza siatki 15 minut', () => {
    expect(validateDayRanges([r(h(9, 10), h(12))])).toMatch(/co 15 minut/);
  });

  it('odrzuca nakładające się przedziały', () => {
    expect(validateDayRanges([r(h(9), h(13)), r(h(12), h(18))])).toMatch(/nachodzić/);
  });

  it('odrzuca godziny spoza doby', () => {
    expect(validateDayRanges([r(-15, h(9))])).toMatch(/doby/);
    expect(validateDayRanges([r(h(9), h(25))])).toMatch(/doby/);
  });

  it('odrzuca więcej niż 12 przedziałów w dniu (limit z reguł Firestore)', () => {
    const many = Array.from({ length: 13 }, (_, i) => r(i * 60, i * 60 + 30));
    expect(validateDayRanges(many)).toMatch(/najwyżej 12/);
    expect(validateDayRanges(many.slice(0, 12))).toBeNull();
  });

  it('normalizacja sortuje i łączy stykające się przedziały', () => {
    expect(normalizeRanges([r(h(12), h(18)), r(h(9), h(12)), r(h(19), h(20))])).toEqual([
      r(h(9), h(18)),
      r(h(19), h(20)),
    ]);
  });
});

describe('daty w strefie salonu', () => {
  it('liczy dzisiejszą datę w strefie salonu, nie w UTC', () => {
    // 23:30 UTC 31 grudnia to już 1 stycznia w Warszawie (zima, UTC+1).
    const now = new Date('2026-12-31T23:30:00Z');
    expect(todayInTimeZone('Europe/Warsaw', now)).toBe('2027-01-01');
    expect(todayInTimeZone('UTC', now)).toBe('2026-12-31');
  });

  it('uwzględnia czas letni', () => {
    // 22:30 UTC 30 czerwca to 0:30 1 lipca w Warszawie (lato, UTC+2).
    expect(todayInTimeZone('Europe/Warsaw', new Date('2026-06-30T22:30:00Z'))).toBe('2026-07-01');
  });

  it('formatuje datę po polsku bez przesunięcia dnia', () => {
    expect(formatDateLong('2026-12-15')).toBe('wtorek, 15 grudnia');
  });
});
