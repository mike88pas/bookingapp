import { describe, expect, it } from 'vitest';
import {
  addDays,
  dateInZone,
  dayLengthMin,
  dayOfWeek,
  instantToZoned,
  isValidDate,
  resolveZonedTime,
  zonedToInstant,
} from './time';
import { hm, utc, WARSAW } from './testing';

describe('zonedToInstant — zwykłe dni w Europe/Warsaw', () => {
  it('zimą Warszawa jest godzinę przed UTC', () => {
    expect(zonedToInstant('2027-01-15', hm(10), WARSAW)).toBe(utc('2027-01-15T09:00:00Z'));
  });

  it('latem Warszawa jest dwie godziny przed UTC', () => {
    expect(zonedToInstant('2027-07-15', hm(10), WARSAW)).toBe(utc('2027-07-15T08:00:00Z'));
  });

  it('północ należy do poprzedniej doby UTC', () => {
    expect(zonedToInstant('2027-01-15', 0, WARSAW)).toBe(utc('2027-01-14T23:00:00Z'));
  });

  it('minuta 1440 to północ następnego dnia', () => {
    expect(zonedToInstant('2027-01-15', 1440, WARSAW)).toBe(
      zonedToInstant('2027-01-16', 0, WARSAW),
    );
  });

  it('ostatnia minuta roku i pierwsza następnego różnią się o minutę', () => {
    const last = zonedToInstant('2026-12-31', 1439, WARSAW);
    const first = zonedToInstant('2027-01-01', 0, WARSAW);
    expect(first - last).toBe(60_000);
    expect(first).toBe(utc('2026-12-31T23:00:00Z'));
  });

  it('zwykła minuta ma rodzaj unique', () => {
    expect(resolveZonedTime('2027-01-15', hm(10), WARSAW).kind).toBe('unique');
  });

  it('działa dla innych stref, także z przesunięciem o pół godziny i na półkuli południowej', () => {
    expect(zonedToInstant('2027-01-15', hm(10), 'UTC')).toBe(utc('2027-01-15T10:00:00Z'));
    expect(zonedToInstant('2027-01-15', hm(10), 'America/New_York')).toBe(
      utc('2027-01-15T15:00:00Z'),
    );
    expect(zonedToInstant('2027-01-15', hm(10), 'Asia/Kolkata')).toBe(
      utc('2027-01-15T04:30:00Z'),
    );
    expect(zonedToInstant('2027-01-15', hm(10), 'Australia/Sydney')).toBe(
      utc('2027-01-14T23:00:00Z'),
    );
  });
});

describe('zonedToInstant — 2027-03-28, przejście na czas letni (02:00 → 03:00)', () => {
  const day = '2027-03-28';

  it('01:59 to jeszcze czas zimowy', () => {
    expect(resolveZonedTime(day, hm(1, 59), WARSAW)).toEqual({
      instant: utc('2027-03-28T00:59:00Z'),
      kind: 'unique',
    });
  });

  it('03:00 to już czas letni, minutę po 01:59', () => {
    expect(resolveZonedTime(day, hm(3), WARSAW)).toEqual({
      instant: utc('2027-03-28T01:00:00Z'),
      kind: 'unique',
    });
  });

  it('nieistniejąca 02:30 jest przesuwana do przodu na 03:30 czasu letniego', () => {
    const resolved = resolveZonedTime(day, hm(2, 30), WARSAW);
    expect(resolved).toEqual({ instant: utc('2027-03-28T01:30:00Z'), kind: 'gap' });
    expect(instantToZoned(resolved.instant, WARSAW)).toEqual({ date: day, minuteOfDay: hm(3, 30) });
  });

  it('cała godzina 02:00–02:59 jest oznaczona jako gap, a jej sąsiedzi nie', () => {
    const kinds = [hm(1, 45), hm(2), hm(2, 15), hm(2, 45), hm(2, 59), hm(3)].map(
      (minute) => resolveZonedTime(day, minute, WARSAW).kind,
    );
    expect(kinds).toEqual(['unique', 'gap', 'gap', 'gap', 'gap', 'unique']);
  });

  it('doba ma 23 godziny', () => {
    expect(dayLengthMin(day, WARSAW)).toBe(1380);
  });

  it('godziny pracy tego dnia są już w czasie letnim', () => {
    expect(zonedToInstant(day, hm(10), WARSAW)).toBe(utc('2027-03-28T08:00:00Z'));
  });
});

describe('zonedToInstant — 2027-10-31, powrót na czas zimowy (03:00 → 02:00)', () => {
  const day = '2027-10-31';

  it('01:59 to jeszcze czas letni', () => {
    expect(resolveZonedTime(day, hm(1, 59), WARSAW)).toEqual({
      instant: utc('2027-10-30T23:59:00Z'),
      kind: 'unique',
    });
  });

  it('dwuznaczna 02:30 oznacza pierwsze wystąpienie (czas letni)', () => {
    expect(resolveZonedTime(day, hm(2, 30), WARSAW)).toEqual({
      instant: utc('2027-10-31T00:30:00Z'),
      kind: 'ambiguous',
    });
  });

  it('cała godzina 02:00–02:59 jest dwuznaczna, 03:00 już nie', () => {
    const kinds = [hm(1, 45), hm(2), hm(2, 59), hm(3)].map(
      (minute) => resolveZonedTime(day, minute, WARSAW).kind,
    );
    expect(kinds).toEqual(['unique', 'ambiguous', 'ambiguous', 'unique']);
  });

  it('03:00 jest dwie godziny rzeczywiste po pierwszej 02:00', () => {
    expect(zonedToInstant(day, hm(3), WARSAW)).toBe(utc('2027-10-31T02:00:00Z'));
    expect(zonedToInstant(day, hm(3), WARSAW) - zonedToInstant(day, hm(2), WARSAW)).toBe(
      2 * 3_600_000,
    );
  });

  it('obie chwile o 02:30 dają w strefie salonu tę samą datę i minutę', () => {
    const expected = { date: day, minuteOfDay: hm(2, 30) };
    expect(instantToZoned(utc('2027-10-31T00:30:00Z'), WARSAW)).toEqual(expected);
    expect(instantToZoned(utc('2027-10-31T01:30:00Z'), WARSAW)).toEqual(expected);
  });

  it('doba ma 25 godzin', () => {
    expect(dayLengthMin(day, WARSAW)).toBe(1500);
  });

  it('godziny pracy tego dnia są już w czasie zimowym', () => {
    expect(zonedToInstant(day, hm(10), WARSAW)).toBe(utc('2027-10-31T09:00:00Z'));
  });
});

describe('zonedToInstant — własności', () => {
  it.each(['2027-01-15', '2027-03-28', '2027-07-15', '2027-10-31'])(
    'wynik nie maleje w ciągu dnia %s (co 15 min, z pominięciem minut nieistniejących)',
    (date) => {
      let previous = -Infinity;
      for (let minute = 0; minute <= 1440; minute += 15) {
        const { instant, kind } = resolveZonedTime(date, minute, WARSAW);
        if (kind === 'gap') continue;
        expect(instant).toBeGreaterThanOrEqual(previous);
        previous = instant;
      }
    },
  );

  it.each(['2027-01-15', '2027-03-28', '2027-07-15', '2027-10-31'])(
    'instantToZoned odwraca zonedToInstant dla każdej istniejącej minuty dnia %s',
    (date) => {
      for (let minute = 0; minute < 1440; minute += 1) {
        const { instant, kind } = resolveZonedTime(date, minute, WARSAW);
        if (kind === 'gap') continue;
        expect(instantToZoned(instant, WARSAW)).toEqual({ date, minuteOfDay: minute });
      }
    },
  );

  it('minuty z luki wychodzą przed szereg: 02:45 wypada później niż 03:00', () => {
    expect(zonedToInstant('2027-03-28', hm(2, 45), WARSAW)).toBeGreaterThan(
      zonedToInstant('2027-03-28', hm(3), WARSAW),
    );
  });

  it('zwykła doba ma 1440 minut', () => {
    expect(dayLengthMin('2027-01-15', WARSAW)).toBe(1440);
    expect(dayLengthMin('2027-07-15', WARSAW)).toBe(1440);
  });
});

describe('zonedToInstant — złe wejście', () => {
  it.each(['2027-02-30', '2027-13-01', '2027-1-5', '15.01.2027', '', '2027-01-15T10:00'])(
    'odrzuca datę "%s"',
    (date) => {
      expect(() => zonedToInstant(date, 0, WARSAW)).toThrow(RangeError);
      expect(isValidDate(date)).toBe(false);
    },
  );

  it.each([-1, 1441, 10.5, Number.NaN])('odrzuca minutę %s', (minute) => {
    expect(() => zonedToInstant('2027-01-15', minute, WARSAW)).toThrow(RangeError);
  });

  it('odrzuca nieznaną strefę', () => {
    expect(() => zonedToInstant('2027-01-15', 0, 'Europe/Krosno')).toThrow(RangeError);
    expect(() => instantToZoned(0, 'Europe/Krosno')).toThrow(RangeError);
  });

  it('odrzuca chwilę, która nie jest liczbą', () => {
    expect(() => instantToZoned(Number.NaN, WARSAW)).toThrow(RangeError);
  });

  it('przyjmuje dzień przestępny', () => {
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('2027-02-29')).toBe(false);
  });
});

describe('instantToZoned i dateInZone', () => {
  it('tuż przed północą UTC w Warszawie jest już następny dzień', () => {
    expect(instantToZoned(utc('2027-01-15T23:30:00Z'), WARSAW)).toEqual({
      date: '2027-01-16',
      minuteOfDay: 30,
    });
    expect(dateInZone(utc('2027-01-15T23:30:00Z'), WARSAW)).toBe('2027-01-16');
  });

  it('latem dzień zmienia się o 22:00 UTC', () => {
    expect(dateInZone(utc('2027-07-15T21:59:59Z'), WARSAW)).toBe('2027-07-15');
    expect(dateInZone(utc('2027-07-15T22:00:00Z'), WARSAW)).toBe('2027-07-16');
  });

  it('obcina sekundy i milisekundy w dół', () => {
    expect(instantToZoned(utc('2027-01-15T09:00:59.999Z'), WARSAW)).toEqual({
      date: '2027-01-15',
      minuteOfDay: hm(10),
    });
  });

  it('północ w strefie salonu to minuta 0, nigdy 1440', () => {
    expect(instantToZoned(utc('2027-01-14T23:00:00Z'), WARSAW)).toEqual({
      date: '2027-01-15',
      minuteOfDay: 0,
    });
  });
});

describe('addDays i dayOfWeek', () => {
  it('przechodzi przez koniec miesiąca, roku i luty przestępny', () => {
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addDays('2027-01-15', 0)).toBe('2027-01-15');
  });

  it('dni zmiany czasu nie gubią ani nie dublują daty', () => {
    expect(addDays('2027-03-27', 1)).toBe('2027-03-28');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
    expect(addDays('2027-10-30', 1)).toBe('2027-10-31');
    expect(addDays('2027-10-31', 1)).toBe('2027-11-01');
  });

  it('odrzuca ułamek dnia', () => {
    expect(() => addDays('2027-01-15', 0.5)).toThrow(RangeError);
  });

  it('podaje dzień tygodnia z samej daty', () => {
    expect(dayOfWeek('2027-01-15')).toBe('fri');
    expect(dayOfWeek('2027-01-17')).toBe('sun');
    expect(dayOfWeek('2027-01-18')).toBe('mon');
    expect(dayOfWeek('2027-03-28')).toBe('sun');
    expect(dayOfWeek('2027-10-31')).toBe('sun');
    expect(dayOfWeek('2026-12-12')).toBe('sat');
  });
});
