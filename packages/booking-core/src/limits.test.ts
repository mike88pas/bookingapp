import { describe, expect, it } from 'vitest';
import { bookingWindow, checkStart } from './limits';
import { hm, LIMITS, utc, WARSAW } from './testing';

describe('bookingWindow', () => {
  it('liczy wyprzedzenie od „teraz" i horyzont od dzisiejszej daty w strefie salonu', () => {
    // 2027-01-15 12:00 w Warszawie
    expect(bookingWindow(utc('2027-01-15T11:00:00Z'), LIMITS, WARSAW)).toEqual({
      earliestStartAt: utc('2027-01-15T13:00:00Z'),
      firstDate: '2027-01-15',
      lastDate: '2027-03-16',
    });
  });

  it('wyprzedzenie przecinające północ przenosi pierwszy dzień na jutro', () => {
    // 23:00 w Warszawie + 120 min = 01:00 następnego dnia
    const window = bookingWindow(utc('2027-01-15T22:00:00Z'), LIMITS, WARSAW);
    expect(window.firstDate).toBe('2027-01-16');
    expect(window.lastDate).toBe('2027-03-16');
  });

  it('„dziś" to data w strefie salonu, a nie w UTC', () => {
    // 00:30 w Warszawie 16 stycznia; w UTC wciąż 15 stycznia
    const window = bookingWindow(utc('2027-01-15T23:30:00Z'), LIMITS, WARSAW);
    expect(window.firstDate).toBe('2027-01-16');
    expect(window.lastDate).toBe('2027-03-17');
  });

  it('horyzont 0 = tylko dziś', () => {
    const window = bookingWindow(
      utc('2027-01-15T11:00:00Z'),
      { minLeadMin: 0, horizonDays: 0 },
      WARSAW,
    );
    expect(window.firstDate).toBe('2027-01-15');
    expect(window.lastDate).toBe('2027-01-15');
  });

  it('horyzont przechodzi przez zmianę czasu bez przesunięcia daty', () => {
    // 2027-03-01 + 60 dni = 2027-04-30, mimo doby 23-godzinnej po drodze
    expect(bookingWindow(utc('2027-03-01T11:00:00Z'), LIMITS, WARSAW).lastDate).toBe('2027-04-30');
    expect(bookingWindow(utc('2027-10-01T10:00:00Z'), LIMITS, WARSAW).lastDate).toBe('2027-11-30');
  });

  it('wyprzedzenie dłuższe niż horyzont daje puste okno (firstDate > lastDate)', () => {
    const window = bookingWindow(
      utc('2027-01-15T11:00:00Z'),
      { minLeadMin: 3 * 1440, horizonDays: 1 },
      WARSAW,
    );
    expect(window.firstDate > window.lastDate).toBe(true);
  });

  it('odrzuca złe limity i złą chwilę', () => {
    const now = utc('2027-01-15T11:00:00Z');
    expect(() => bookingWindow(now, { minLeadMin: -1, horizonDays: 60 }, WARSAW)).toThrow(
      RangeError,
    );
    expect(() => bookingWindow(now, { minLeadMin: 0, horizonDays: -1 }, WARSAW)).toThrow(
      RangeError,
    );
    expect(() => bookingWindow(now, { minLeadMin: 0, horizonDays: 1.5 }, WARSAW)).toThrow(
      RangeError,
    );
    expect(() => bookingWindow(Number.NaN, LIMITS, WARSAW)).toThrow(RangeError);
  });
});

describe('checkStart', () => {
  // 2027-01-15 12:00 w Warszawie; najwcześniejszy start 14:00
  const window = bookingWindow(utc('2027-01-15T11:00:00Z'), LIMITS, WARSAW);

  it('start dokładnie na granicy wyprzedzenia jest dozwolony, minutę wcześniej nie', () => {
    expect(checkStart('2027-01-15', hm(14), window, WARSAW)).toBe('ok');
    expect(checkStart('2027-01-15', hm(13, 59), window, WARSAW)).toBe('too_soon');
  });

  it('termin w przeszłości jest za wcześnie', () => {
    expect(checkStart('2027-01-15', hm(9), window, WARSAW)).toBe('too_soon');
    expect(checkStart('2027-01-14', hm(16), window, WARSAW)).toBe('too_soon');
  });

  it('ostatni dzień horyzontu jest dostępny w całości, następny już nie', () => {
    expect(checkStart('2027-03-16', 0, window, WARSAW)).toBe('ok');
    expect(checkStart('2027-03-16', hm(23, 45), window, WARSAW)).toBe('ok');
    expect(checkStart('2027-03-17', 0, window, WARSAW)).toBe('beyond_horizon');
  });

  it('nieistniejąca minuta w dniu zmiany czasu jest odrzucana, sąsiednie nie', () => {
    const march = bookingWindow(utc('2027-03-20T11:00:00Z'), LIMITS, WARSAW);
    expect(checkStart('2027-03-28', hm(2, 30), march, WARSAW)).toBe('nonexistent_time');
    expect(checkStart('2027-03-28', hm(1, 45), march, WARSAW)).toBe('ok');
    expect(checkStart('2027-03-28', hm(3), march, WARSAW)).toBe('ok');
  });

  it('dwuznaczna minuta jesienią jest dozwolona', () => {
    const october = bookingWindow(utc('2027-10-20T10:00:00Z'), LIMITS, WARSAW);
    expect(checkStart('2027-10-31', hm(2, 30), october, WARSAW)).toBe('ok');
  });

  it('wyprzedzenie liczone jest w rzeczywistych minutach także przez zmianę czasu', () => {
    // „teraz" = 2027-03-28 01:30 zimowego (00:30Z); +120 min = 02:30Z = 04:30 letniego
    const spring = bookingWindow(utc('2027-03-28T00:30:00Z'), LIMITS, WARSAW);
    expect(checkStart('2027-03-28', hm(4, 15), spring, WARSAW)).toBe('too_soon');
    expect(checkStart('2027-03-28', hm(4, 30), spring, WARSAW)).toBe('ok');
  });
});
