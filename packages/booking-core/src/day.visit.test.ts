// listDaySlots — część B: segmenty, bufor, tryb kolizji, „dowolna osoba".
import { describe, expect, it } from 'vitest';
import type { Model } from '@bookingapp/shared-types';
import { listDaySlots, listDaySlotsAnyStaff, pickStaffForSlot } from './day';
import type { AnyStaffSlotsInput, DaySlotsInput, StaffCandidate } from './day';
import { clone, hm, LIMITS, range, solo, utc, WARSAW, WEEKLY, wpw } from './testing';
import { busyForVisit, planVisit } from './visit';

/** Piątek 2027-01-15 (9:00–17:00), „teraz" = poniedziałek 2027-01-11 12:00 w Warszawie. */
const BASE: Omit<DaySlotsInput, 'durationMin' | 'segments'> = {
  date: '2027-01-15',
  timezone: WARSAW,
  now: utc('2027-01-11T11:00:00Z'),
  limits: LIMITS,
  weekly: WEEKLY,
};

const COLOR = busyForVisit(planVisit(wpw(30, 45, 30), 0, hm(9)), 'kolor');
const ANALYSIS = busyForVisit(planVisit(solo(90), 15, hm(10)), 'analiza');

function workBusy(startMin: number, endMin: number, ref = 'b'): Model.BusyInterval {
  return { startMin, endMin, kind: 'work', ref };
}

describe('listDaySlots — segmenty i tryb kolizji', () => {
  it('online: przerwa na kolor nie daje terminów', () => {
    const slots = listDaySlots({ ...BASE, ...solo(45), busy: COLOR });
    expect(slots[0]).toBe(hm(10, 45));
    expect(slots.at(-1)).toBe(hm(16, 15));
    expect(slots).toHaveLength(23);
  });

  it('panel: strzyżenie 45 min dostaje termin w przerwie na kolor', () => {
    const slots = listDaySlots({ ...BASE, ...solo(45), busy: COLOR, mode: 'panel' });
    expect(slots.slice(0, 2)).toEqual([hm(9, 30), hm(10, 45)]);
    expect(slots).toHaveLength(24);
  });

  it('panel: druga koloryzacja „na zakładkę" ma terminy, których online nie ma', () => {
    const online = listDaySlots({ ...BASE, ...wpw(30, 45, 30), busy: COLOR });
    const panel = listDaySlots({ ...BASE, ...wpw(30, 45, 30), busy: COLOR, mode: 'panel' });
    expect(online[0]).toBe(hm(10, 45));
    // 9:30: nakładanie w cudzej przerwie; 9:45: nakładanie 9:45–10:15, wykończenie 11:00–11:30
    expect(panel.slice(0, 3)).toEqual([hm(9, 30), hm(9, 45), hm(10, 45)]);
  });

  it('segments mają pierwszeństwo przed durationMin; samo durationMin działa jak jeden segment work', () => {
    expect(listDaySlots({ ...BASE, ...solo(60), durationMin: 480 })).toHaveLength(29);
    expect(listDaySlots({ ...BASE, durationMin: 60, mode: 'panel', busy: COLOR })[0]).toBe(
      hm(10, 45),
    );
  });

  it('brak segments i durationMin oraz zepsute segmenty to błąd wywołania', () => {
    expect(() => listDaySlots({ ...BASE })).toThrow(RangeError);
    expect(() => listDaySlots({ ...BASE, segments: [] })).toThrow(RangeError);
    expect(() => listDaySlots({ ...BASE, ...solo(60), bufferAfterMin: -15 })).toThrow(RangeError);
  });
});

describe('listDaySlots — bufor (TYMCZASOWE — pytanie 17)', () => {
  it('ostatni termin: wizyta kończy się z zamknięciem, bufor wychodzi poza nie', () => {
    const slots = listDaySlots({ ...BASE, ...solo(90), bufferAfterMin: 15 });
    expect(slots.at(-1)).toBe(hm(15, 30));
    expect(slots).toHaveLength(27);
  });

  it('bufor po analizie blokuje start następnej wizyty', () => {
    const slots = listDaySlots({ ...BASE, ...solo(30), busy: ANALYSIS });
    expect(slots.slice(0, 4)).toEqual([hm(9), hm(9, 15), hm(9, 30), hm(11, 45)]);
  });

  it('bufor nowej wizyty musi zmieścić się przed kolejną zajętością', () => {
    const busy = [workBusy(hm(12), hm(13))];
    const withBuffer = listDaySlots({ ...BASE, ...solo(60), bufferAfterMin: 15, busy });
    const without = listDaySlots({ ...BASE, ...solo(60), busy });
    expect(withBuffer.filter((s) => s < hm(12)).at(-1)).toBe(hm(10, 45));
    expect(without.filter((s) => s < hm(12)).at(-1)).toBe(hm(11));
  });
});

describe('listDaySlots — tryb panel a limity salonu', () => {
  // 2027-01-15 10:10 w Warszawie
  const now = utc('2027-01-15T09:10:00Z');

  it('panel nie podlega minimalnemu wyprzedzeniu (także godziny, które już minęły)', () => {
    expect(listDaySlots({ ...BASE, ...solo(60), now })[0]).toBe(hm(12, 15));
    expect(listDaySlots({ ...BASE, ...solo(60), now, mode: 'panel' })[0]).toBe(hm(9));
    expect(
      listDaySlots({ ...BASE, ...solo(60), now, mode: 'panel', date: '2027-01-14' }),
    ).toHaveLength(29);
  });

  it('panel nie podlega horyzontowi', () => {
    expect(listDaySlots({ ...BASE, ...solo(60), date: '2027-06-18' })).toEqual([]);
    expect(
      listDaySlots({ ...BASE, ...solo(60), date: '2027-06-18', mode: 'panel' }),
    ).toHaveLength(29);
  });

  it('panel też pomija nieistniejącą godzinę w dniu zmiany czasu', () => {
    const slots = listDaySlots({
      ...BASE,
      ...solo(30),
      mode: 'panel',
      date: '2027-03-28',
      exceptions: [{ date: '2027-03-28', type: 'custom', ranges: [range(0, hm(6))] }],
    });
    expect(slots).not.toContain(hm(2, 30));
    expect(slots).toHaveLength(23 - 4);
  });

  it('złe limity są błędem także w trybie panel', () => {
    expect(() =>
      listDaySlots({ ...BASE, ...solo(60), mode: 'panel', limits: { ...LIMITS, horizonDays: -1 } }),
    ).toThrow(RangeError);
  });
});

describe('listDaySlots — zepsuty grafik', () => {
  it('grafik albo wyjątek, który nie przechodzi walidacji, nie daje terminów', () => {
    const weekly = { days: { ...WEEKLY.days, mon: [range(hm(17), hm(9))] } };
    expect(listDaySlots({ ...BASE, ...solo(60), weekly })).toEqual([]);
    const exceptions = [
      { date: '2027-01-15', type: 'custom', ranges: [range(hm(9), hm(12)), range(hm(11), hm(15))] },
    ] as Model.AvailabilityException[];
    expect(listDaySlots({ ...BASE, ...solo(60), exceptions })).toEqual([]);
  });

  it('zepsuty wyjątek z innego dnia nie przeszkadza', () => {
    const exceptions = [{ date: '2027-01-18', type: 'custom' }] as Model.AvailabilityException[];
    expect(listDaySlots({ ...BASE, ...solo(60), exceptions })).toHaveLength(29);
  });
});

// ------------------------------------------------------------

const AGA: StaffCandidate = { staffId: 'aga', order: 1, weekly: WEEKLY };
const KINGA: StaffCandidate = { staffId: 'kinga', order: 2, weekly: WEEKLY };

const ANY: Omit<AnyStaffSlotsInput, 'staff'> = { ...BASE, ...solo(60) };

function at(slots: { startMin: number; staffIds: string[] }[], startMin: number) {
  return slots.find((s) => s.startMin === startMin)?.staffIds;
}

function everyQuarter(fromMin: number, toMin: number): number[] {
  const result: number[] = [];
  for (let minute = fromMin; minute <= toMin; minute += 15) result.push(minute);
  return result;
}

describe('listDaySlotsAnyStaff', () => {
  it('jedna osoba zajęta: termin jest dostępny dzięki drugiej', () => {
    const slots = listDaySlotsAnyStaff({
      ...ANY,
      staff: [AGA, { ...KINGA, busy: [workBusy(hm(9), hm(12))] }],
    });
    expect(at(slots, hm(9))).toEqual(['aga']);
    expect(at(slots, hm(11, 15))).toEqual(['aga']);
    expect(at(slots, hm(12))).toEqual(['aga', 'kinga']);
    expect(slots).toHaveLength(29);
  });

  it('suma terminów: godzina, której nie ma nikt, znika; wynik rosnący i bez powtórzeń', () => {
    const slots = listDaySlotsAnyStaff({
      ...ANY,
      staff: [
        { ...AGA, busy: [workBusy(hm(9), hm(13))] },
        { ...KINGA, busy: [workBusy(hm(12), hm(17))] },
      ],
    });
    // Kinga 9:00–11:00 (wizyta do 12:00), Aga 13:00–16:00; 11:15–12:45 nie ma nikt
    expect(slots.map((s) => s.startMin)).toEqual([
      ...everyQuarter(hm(9), hm(11)),
      ...everyQuarter(hm(13), hm(16)),
    ]);
    expect(at(slots, hm(9))).toEqual(['kinga']);
    expect(at(slots, hm(13))).toEqual(['aga']);
  });

  it('różna zajętość: pierwsza na liście jest osoba z mniejszą liczbą minut work, mimo gorszego order', () => {
    const slots = listDaySlotsAnyStaff({
      ...ANY,
      staff: [
        { ...AGA, busy: [workBusy(hm(13), hm(16))] },
        { ...KINGA, busy: [workBusy(hm(9), hm(10))] },
      ],
    });
    expect(at(slots, hm(11))).toEqual(['kinga', 'aga']);
  });

  it('remis zajętości: rozstrzyga order', () => {
    const free = listDaySlotsAnyStaff({ ...ANY, staff: [KINGA, AGA] });
    expect(at(free, hm(11))).toEqual(['aga', 'kinga']);
    const equal = listDaySlotsAnyStaff({
      ...ANY,
      staff: [
        { ...KINGA, busy: [workBusy(hm(9), hm(10))] },
        { ...AGA, busy: [workBusy(hm(15), hm(16))] },
      ],
    });
    expect(at(equal, hm(11))).toEqual(['aga', 'kinga']);
  });

  it('osoba z dniem wolnym albo bez grafiku nie pojawia się przy terminach', () => {
    const slots = listDaySlotsAnyStaff({
      ...ANY,
      staff: [
        { ...AGA, exceptions: [{ date: '2027-01-15', type: 'closed' }] },
        KINGA,
        { staffId: 'nowa', order: 3, weekly: null },
      ],
    });
    expect(slots).toHaveLength(29);
    expect(slots.every((s) => s.staffIds.join() === 'kinga')).toBe(true);
  });

  it('różne godziny pracy osób dają sumę godzin', () => {
    const early = { days: { ...WEEKLY.days, fri: [range(hm(7), hm(11))] } };
    const slots = listDaySlotsAnyStaff({ ...ANY, staff: [{ ...AGA, weekly: early }, KINGA] });
    expect(slots[0]).toEqual({ startMin: hm(7), staffIds: ['aga'] });
    expect(at(slots, hm(9))).toEqual(['aga', 'kinga']);
    expect(at(slots, hm(10, 15))).toEqual(['kinga']);
  });

  it('reguła kolizji, bufor i limity działają jak dla jednej osoby', () => {
    const staff = [{ ...KINGA, busy: COLOR }];
    expect(listDaySlotsAnyStaff({ ...ANY, ...solo(45), staff })[0].startMin).toBe(hm(10, 45));
    expect(listDaySlotsAnyStaff({ ...ANY, ...solo(45), staff, mode: 'panel' })[0].startMin).toBe(
      hm(9, 30),
    );
    expect(listDaySlotsAnyStaff({ ...ANY, staff, date: '2027-06-18' })).toEqual([]);
    for (const candidate of [AGA, { ...KINGA, busy: COLOR }]) {
      expect(listDaySlotsAnyStaff({ ...ANY, staff: [candidate] }).map((s) => s.startMin)).toEqual(
        listDaySlots({ ...ANY, ...candidate }),
      );
    }
  });

  it('brak kandydatek = brak terminów; wejście nie jest zmieniane', () => {
    expect(listDaySlotsAnyStaff({ ...ANY, staff: [] })).toEqual([]);
    const input = clone({ ...ANY, staff: [{ ...KINGA, busy: COLOR }, AGA] });
    const copy = clone(input);
    listDaySlotsAnyStaff(input);
    expect(input).toEqual(copy);
  });
});

describe('pickStaffForSlot (TYMCZASOWE: najmniej pracy w dniu)', () => {
  it('wybiera osobę z najmniejszą liczbą zajętych minut work', () => {
    expect(
      pickStaffForSlot([
        { staffId: 'aga', order: 1, busy: [workBusy(hm(13), hm(16))] },
        { staffId: 'kinga', order: 2, busy: [workBusy(hm(9), hm(10))] },
      ]),
    ).toBe('kinga');
  });

  it('remis: mniejsze order, potem staffId alfabetycznie; kolejność wejścia nie ma znaczenia', () => {
    expect(
      pickStaffForSlot([
        { staffId: 'kinga', order: 2 },
        { staffId: 'aga', order: 1 },
      ]),
    ).toBe('aga');
    expect(
      pickStaffForSlot([
        { staffId: 'zofia', order: 1 },
        { staffId: 'ala', order: 1 },
      ]),
    ).toBe('ala');
    expect(
      pickStaffForSlot([
        { staffId: 'ala', order: 1 },
        { staffId: 'zofia', order: 1 },
      ]),
    ).toBe('ala');
  });

  it('processing i blokady nie liczą się do obciążenia, bufor (work) tak', () => {
    const blockOnly: Model.BusyInterval[] = [
      { startMin: hm(9), endMin: hm(15), kind: 'block', ref: 'urlop' },
      { startMin: hm(15), endMin: hm(16), kind: 'processing', ref: 'x' },
    ];
    expect(
      pickStaffForSlot([
        { staffId: 'aga', order: 1, busy: [workBusy(hm(9), hm(9, 15))] },
        { staffId: 'kinga', order: 2, busy: blockOnly },
      ]),
    ).toBe('kinga');
    // analiza 90 + bufor 15 = 105 min pracy; koloryzacja 30/45/30 = 60 min pracy
    expect(
      pickStaffForSlot([
        { staffId: 'aga', order: 1, busy: ANALYSIS },
        { staffId: 'kinga', order: 2, busy: COLOR },
      ]),
    ).toBe('kinga');
  });

  it('nakładające się wpisy work liczone są raz, a wpis bez kind jak work', () => {
    expect(
      pickStaffForSlot([
        // 9:00–10:00 i 9:30–10:00 = 60 min, nie 90
        { staffId: 'aga', order: 2, busy: [workBusy(hm(9), hm(10)), workBusy(hm(9, 30), hm(10))] },
        { staffId: 'kinga', order: 1, busy: [range(hm(9), hm(10, 15))] },
      ]),
    ).toBe('aga');
  });

  it('pusta lista daje null', () => {
    expect(pickStaffForSlot([])).toBeNull();
  });
});
