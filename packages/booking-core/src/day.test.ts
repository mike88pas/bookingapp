import { describe, expect, it } from 'vitest';
import type { Model } from '@bookingapp/shared-types';
import { listDaySlots } from './day';
import type { DaySlotsInput } from './day';
import { clone, hm, LIMITS, range, utc, WARSAW, WEEKLY } from './testing';

/** Piątek 2027-01-15, „teraz" = poniedziałek 2027-01-11 12:00 w Warszawie. */
const BASE: DaySlotsInput = {
  date: '2027-01-15',
  timezone: WARSAW,
  now: utc('2027-01-11T11:00:00Z'),
  limits: LIMITS,
  weekly: WEEKLY,
  durationMin: 60,
};

function custom(date: string, startMin: number, endMin: number): Model.AvailabilityException[] {
  return [{ date, type: 'custom', ranges: [range(startMin, endMin)] }];
}

describe('listDaySlots — grafik i zajętość', () => {
  it('wolny dzień roboczy: terminy co 15 min od otwarcia, ostatni kończy się z zamknięciem', () => {
    const slots = listDaySlots(BASE);
    expect(slots).toHaveLength(29);
    expect(slots[0]).toBe(hm(9));
    expect(slots.at(-1)).toBe(hm(16));
  });

  it('pusty grafik i brak grafiku nie dają terminów', () => {
    expect(listDaySlots({ ...BASE, weekly: null })).toEqual([]);
    expect(listDaySlots({ ...BASE, date: '2027-01-17' })).toEqual([]); // niedziela
  });

  it('wyjątek closed zamyka dzień', () => {
    expect(
      listDaySlots({ ...BASE, exceptions: [{ date: '2027-01-15', type: 'closed' }] }),
    ).toEqual([]);
  });

  it('wyjątek custom zmienia godziny', () => {
    expect(
      listDaySlots({ ...BASE, exceptions: custom('2027-01-15', hm(12), hm(13, 30)) }),
    ).toEqual([hm(12), hm(12, 15), hm(12, 30)]);
  });

  it('zajętość z indeksu dnia wycina terminy, które by na nią nachodziły', () => {
    const busy: Model.BusyInterval[] = [
      { startMin: hm(10), endMin: hm(11), kind: 'work', ref: 'b1' },
      { startMin: hm(11), endMin: hm(11, 45), kind: 'processing', ref: 'b1' },
      { startMin: hm(11, 30), endMin: hm(12), kind: 'work', ref: 'b2' },
      { startMin: hm(12, 30), endMin: hm(16, 30), kind: 'block', ref: 'blk' },
    ];
    // wolne: 9:00–10:00 (jeden termin), 12:00–12:30 i 16:30–17:00 (za krótkie)
    expect(listDaySlots({ ...BASE, busy })).toEqual([hm(9)]);
  });

  it('termin może zaczynać się równo z końcem zajętości i kończyć równo z jej początkiem', () => {
    const busy = [range(hm(10), hm(11)), range(hm(12), hm(17))];
    expect(listDaySlots({ ...BASE, busy })).toEqual([hm(9), hm(11)]);
  });

  it('zajętość wychodząca poza godziny pracy nie psuje wyniku', () => {
    const busy = [range(hm(7), hm(9, 15)), range(hm(15, 45), hm(19))];
    const slots = listDaySlots({ ...BASE, busy });
    expect(slots[0]).toBe(hm(9, 15));
    expect(slots.at(-1)).toBe(hm(14, 45));
  });

  it('usługa dłuższa niż dzień pracy nie ma terminów', () => {
    expect(listDaySlots({ ...BASE, durationMin: 8 * 60 + 15 })).toEqual([]);
    expect(listDaySlots({ ...BASE, durationMin: 8 * 60 })).toEqual([hm(9)]);
  });

  it('nie zmienia danych wejściowych', () => {
    const input = clone({ ...BASE, busy: [range(hm(11), hm(12)), range(hm(10), hm(11, 30))] });
    const copy = clone(input);
    listDaySlots(input);
    expect(input).toEqual(copy);
  });
});

describe('listDaySlots — minimalne wyprzedzenie', () => {
  it('dziś: pierwszy termin to pierwsza kratka siatki nie wcześniej niż teraz + 120 min', () => {
    // 2027-01-15 10:10 w Warszawie → najwcześniej 12:10 → kratka 12:15
    const slots = listDaySlots({ ...BASE, now: utc('2027-01-15T09:10:00Z') });
    expect(slots[0]).toBe(hm(12, 15));
    expect(slots.at(-1)).toBe(hm(16));
  });

  it('termin dokładnie na granicy wyprzedzenia jest dostępny', () => {
    // 10:00 + 120 min = 12:00
    expect(listDaySlots({ ...BASE, now: utc('2027-01-15T09:00:00Z') })[0]).toBe(hm(12));
    // sekundę później już nie
    expect(listDaySlots({ ...BASE, now: utc('2027-01-15T09:00:01Z') })[0]).toBe(hm(12, 15));
  });

  it('dzień, który już minął, nie ma terminów', () => {
    expect(listDaySlots({ ...BASE, now: utc('2027-01-16T08:00:00Z') })).toEqual([]);
  });

  it('pod koniec dnia pracy dzisiejsze terminy znikają', () => {
    // 14:01 + 120 min = 16:01, ostatni start 16:00
    expect(listDaySlots({ ...BASE, now: utc('2027-01-15T13:01:00Z') })).toEqual([]);
  });

  it('wyprzedzenie przecinające północ zabiera początek następnego dnia', () => {
    // „teraz" 2027-01-14 23:00 w Warszawie; wyprzedzenie kończy się 15 stycznia o 01:00
    const now = utc('2027-01-14T22:00:00Z');
    expect(listDaySlots({ ...BASE, now, exceptions: custom('2027-01-15', 0, hm(3)) })).toEqual([
      hm(1),
      hm(1, 15),
      hm(1, 30),
      hm(1, 45),
      hm(2),
    ]);
    // a wieczorne godziny dnia bieżącego są już niedostępne
    expect(
      listDaySlots({
        ...BASE,
        date: '2027-01-14',
        now,
        exceptions: custom('2027-01-14', hm(22), 1440),
      }),
    ).toEqual([]);
  });

  it('wyprzedzenie 0: liczy się tylko to, czy termin jeszcze się nie zaczął', () => {
    const limits = { ...LIMITS, minLeadMin: 0 };
    // 13:07 w Warszawie
    expect(listDaySlots({ ...BASE, limits, now: utc('2027-01-15T12:07:00Z') })[0]).toBe(hm(13, 15));
  });

  it('wyprzedzenie wielodniowe wyłącza całe dni', () => {
    const limits = { ...LIMITS, minLeadMin: 48 * 60 };
    // „teraz" środa 2027-01-13 12:00 → najwcześniej piątek 12:00
    const now = utc('2027-01-13T11:00:00Z');
    expect(listDaySlots({ ...BASE, limits, now, date: '2027-01-14' })).toEqual([]);
    expect(listDaySlots({ ...BASE, limits, now })[0]).toBe(hm(12));
  });
});

describe('listDaySlots — horyzont', () => {
  // „teraz" 2027-01-11 12:00 → ostatni dzień 2027-03-12 (piątek)
  it('ostatni dzień horyzontu jest dostępny w całości', () => {
    expect(listDaySlots({ ...BASE, date: '2027-03-12' })).toHaveLength(29);
  });

  it('dzień po horyzoncie nie ma terminów', () => {
    expect(listDaySlots({ ...BASE, date: '2027-03-15' })).toEqual([]); // poniedziałek
    expect(
      listDaySlots({
        ...BASE,
        date: '2027-03-13',
        exceptions: custom('2027-03-13', hm(9), hm(17)),
      }),
    ).toEqual([]);
  });

  it('o tym, który dzień jest ostatni, decyduje data w strefie salonu', () => {
    // 2027-01-11 23:30Z to w Warszawie już 12 stycznia 00:30 → ostatni dzień 13 marca
    const now = utc('2027-01-11T23:30:00Z');
    expect(
      listDaySlots({
        ...BASE,
        now,
        date: '2027-03-13',
        exceptions: custom('2027-03-13', hm(9), hm(17)),
      }),
    ).toHaveLength(29);
  });
});

describe('listDaySlots — zmiana czasu w Europe/Warsaw', () => {
  it('2027-03-28: w godzinach pracy dzień wygląda zwyczajnie', () => {
    const weekly = { days: { ...WEEKLY.days, sun: [range(hm(9), hm(17))] } };
    const slots = listDaySlots({
      ...BASE,
      weekly,
      date: '2027-03-28',
      now: utc('2027-03-20T11:00:00Z'),
    });
    expect(slots).toHaveLength(29);
    expect(slots[0]).toBe(hm(9));
  });

  it('2027-03-28: terminy zaczynające się w nieistniejącej godzinie 02:00–02:59 są pomijane', () => {
    const slots = listDaySlots({
      ...BASE,
      date: '2027-03-28',
      now: utc('2027-03-20T11:00:00Z'),
      exceptions: custom('2027-03-28', 0, hm(6)),
      durationMin: 30,
    });
    expect(slots).not.toContain(hm(2));
    expect(slots).not.toContain(hm(2, 45));
    expect(slots).toContain(hm(1, 45));
    expect(slots).toContain(hm(3));
    expect(slots).toHaveLength(23 - 4);
  });

  it('2027-10-31: podwójna godzina nie dubluje ani nie gubi terminów', () => {
    const slots = listDaySlots({
      ...BASE,
      date: '2027-10-31',
      now: utc('2027-10-20T10:00:00Z'),
      exceptions: custom('2027-10-31', 0, hm(6)),
      durationMin: 30,
    });
    expect(slots).toHaveLength(23);
    expect(new Set(slots).size).toBe(23);
    expect(slots).toContain(hm(2, 30));
  });

  it('2027-10-31: wyprzedzenie w podwójnej godzinie liczy pierwsze wystąpienie minuty', () => {
    const input = {
      ...BASE,
      date: '2027-10-31',
      limits: { ...LIMITS, minLeadMin: 0 },
      exceptions: custom('2027-10-31', 0, hm(6)),
      durationMin: 30,
    };
    // 02:15 czasu letniego (pierwsze wystąpienie)
    expect(listDaySlots({ ...input, now: utc('2027-10-31T00:15:00Z') })[0]).toBe(hm(2, 15));
    // 02:15 czasu zimowego (drugie wystąpienie): godzina 02:xx jest już traktowana jako miniona
    expect(listDaySlots({ ...input, now: utc('2027-10-31T01:15:00Z') })[0]).toBe(hm(3));
  });

  it('dzień po zmianie czasu liczy wyprzedzenie w nowym przesunięciu', () => {
    // poniedziałek 2027-03-29, 08:00 czasu letniego = 06:00Z → najwcześniej 10:00
    expect(
      listDaySlots({ ...BASE, date: '2027-03-29', now: utc('2027-03-29T06:00:00Z') })[0],
    ).toBe(hm(10));
    // poniedziałek 2027-11-01, 08:00 czasu zimowego = 07:00Z → najwcześniej 10:00
    expect(
      listDaySlots({ ...BASE, date: '2027-11-01', now: utc('2027-11-01T07:00:00Z') })[0],
    ).toBe(hm(10));
  });
});

describe('listDaySlots — strefa salonu inna niż Europe/Warsaw', () => {
  it('te same dane dają inne terminy dla salonu w Nowym Jorku', () => {
    // „teraz" = 2027-01-15 15:00Z: w Warszawie 16:00, w Nowym Jorku 10:00
    const now = utc('2027-01-15T15:00:00Z');
    expect(listDaySlots({ ...BASE, now })).toEqual([]);
    expect(listDaySlots({ ...BASE, now, timezone: 'America/New_York' })[0]).toBe(hm(12));
  });
});

describe('listDaySlots — złe wejście', () => {
  it('odrzuca złą datę, strefę, długość wizyty i krok siatki', () => {
    expect(() => listDaySlots({ ...BASE, date: '2027-02-30' })).toThrow(RangeError);
    expect(() => listDaySlots({ ...BASE, timezone: 'Mars/Olympus' })).toThrow(RangeError);
    expect(() => listDaySlots({ ...BASE, durationMin: 0 })).toThrow(RangeError);
    expect(() => listDaySlots({ ...BASE, limits: { ...LIMITS, slotStepMin: 0 } })).toThrow(
      RangeError,
    );
  });
});
