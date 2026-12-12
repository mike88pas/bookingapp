// Dowód niezależności od strefy procesu: te same obliczenia przy różnych
// wartościach zmiennej TZ dają identyczne wyniki. Każdy przebieg ładuje
// moduły silnika od nowa (pusta pamięć podręczna formaterów) i najpierw
// sprawdza, że zmiana TZ naprawdę zadziałała w tym procesie — inaczej test
// niczego by nie dowodził.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Model } from '@bookingapp/shared-types';
import { hm, LIMITS, range, utc, WARSAW, WEEKLY } from './testing';

// Pakiet nie ma typów Node (czysty TS), więc `process` opisujemy lokalnie.
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } })
  .process.env;
const originalTz = env.TZ;

/** Przesunięcie strefy PROCESU (minuty, znak jak w getTimezoneOffset) zimą i latem. */
function processOffsets(): [number, number] {
  return [
    new Date(2027, 0, 15, 12).getTimezoneOffset(),
    new Date(2027, 6, 15, 12).getTimezoneOffset(),
  ];
}

function night(date: string): Model.AvailabilityException[] {
  return [{ date, type: 'custom', ranges: [range(0, hm(6))] }];
}

async function compute() {
  vi.resetModules();
  const core = await import('./index');
  const base = { timezone: WARSAW, limits: LIMITS, weekly: WEEKLY, durationMin: 60 };
  return {
    winter: core.zonedToInstant('2027-01-15', hm(10), WARSAW),
    summer: core.zonedToInstant('2027-07-15', hm(10), WARSAW),
    midnight: core.zonedToInstant('2027-01-15', 0, WARSAW),
    gap: core.resolveZonedTime('2027-03-28', hm(2, 30), WARSAW),
    ambiguous: core.resolveZonedTime('2027-10-31', hm(2, 30), WARSAW),
    back: core.instantToZoned(utc('2027-01-15T23:30:00Z'), WARSAW),
    backSummer: core.instantToZoned(utc('2027-07-15T22:00:00Z'), WARSAW),
    lengths: ['2027-01-15', '2027-03-28', '2027-10-31'].map((d) => core.dayLengthMin(d, WARSAW)),
    weekdays: ['2027-01-15', '2027-01-17', '2027-03-28'].map((d) => core.dayOfWeek(d)),
    nextDay: core.addDays('2027-03-27', 1),
    window: core.bookingWindow(utc('2027-01-15T23:30:00Z'), LIMITS, WARSAW),
    today: core.listDaySlots({ ...base, date: '2027-01-15', now: utc('2027-01-15T09:10:00Z') }),
    acrossMidnight: core.listDaySlots({
      ...base,
      date: '2027-01-15',
      now: utc('2027-01-14T22:00:00Z'),
      exceptions: night('2027-01-15'),
    }),
    springNight: core.listDaySlots({
      ...base,
      date: '2027-03-28',
      now: utc('2027-03-20T11:00:00Z'),
      exceptions: night('2027-03-28'),
      durationMin: 30,
    }),
    autumnNight: core.listDaySlots({
      ...base,
      date: '2027-10-31',
      now: utc('2027-10-31T01:15:00Z'),
      limits: { ...LIMITS, minLeadMin: 0 },
      exceptions: night('2027-10-31'),
      durationMin: 30,
    }),
  };
}

afterEach(() => {
  if (originalTz === undefined) delete env.TZ;
  else env.TZ = originalTz;
});

describe('niezależność od strefy procesu (zmienna TZ)', () => {
  // [strefa procesu, przesunięcie zimą, przesunięcie latem]
  const zones: Array<[string, number, number]> = [
    ['UTC', 0, 0],
    ['America/New_York', 300, 240],
    ['Asia/Kolkata', -330, -330],
    ['Pacific/Auckland', -780, -720],
    ['Europe/Warsaw', -60, -120],
  ];

  it('przy strefie procesu America/New_York wyniki zgadzają się z policzonymi ręcznie', async () => {
    env.TZ = 'America/New_York';
    expect(processOffsets()).toEqual([300, 240]);
    const result = await compute();
    expect(result.winter).toBe(utc('2027-01-15T09:00:00Z'));
    expect(result.summer).toBe(utc('2027-07-15T08:00:00Z'));
    expect(result.midnight).toBe(utc('2027-01-14T23:00:00Z'));
    expect(result.gap).toEqual({ instant: utc('2027-03-28T01:30:00Z'), kind: 'gap' });
    expect(result.ambiguous).toEqual({ instant: utc('2027-10-31T00:30:00Z'), kind: 'ambiguous' });
    expect(result.back).toEqual({ date: '2027-01-16', minuteOfDay: 30 });
    expect(result.backSummer).toEqual({ date: '2027-07-16', minuteOfDay: 0 });
    expect(result.lengths).toEqual([1440, 1380, 1500]);
    expect(result.weekdays).toEqual(['fri', 'sun', 'sun']);
    expect(result.nextDay).toBe('2027-03-28');
    expect(result.window.lastDate).toBe('2027-03-17');
    expect(result.today[0]).toBe(hm(12, 15));
    expect(result.acrossMidnight[0]).toBe(hm(1));
    expect(result.springNight).toHaveLength(19);
    expect(result.autumnNight[0]).toBe(hm(3));
  });

  it('wynik jest identyczny przy każdej strefie procesu', async () => {
    const results = [];
    for (const [zone, winterOffset, summerOffset] of zones) {
      env.TZ = zone;
      // Warunek wstępny: strefa procesu naprawdę się zmieniła.
      expect(processOffsets(), `strefa procesu ${zone}`).toEqual([winterOffset, summerOffset]);
      results.push(await compute());
    }
    for (const result of results.slice(1)) {
      expect(result).toEqual(results[0]);
    }
  });
});
