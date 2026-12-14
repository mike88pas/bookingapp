import { describe, expect, it } from 'vitest';
import { bookingWindow, listDaySlots, type BusyLike } from '@bookingapp/booking-core';
import type { Model } from '@bookingapp/shared-types';
import {
  dayPartOf,
  dayState,
  firstAvailableDay,
  groupSlots,
  isServiceBookable,
  nearestFreeSlot,
  pendingWeek,
  readDayBusy,
  timezonesDiffer,
  weekDates,
  weekEndOf,
  weekStartOf,
  weekStates,
  windowWeeks,
  type CalendarContext,
  type CalendarStaff,
  type DayState,
  type WeekBusy,
} from './slotCalendar';

const WARSAW = 'Europe/Warsaw';
const h = (hours: number, minutes = 0) => hours * 60 + minutes;

/** Stałe „teraz": sobota 12 grudnia 2026, 11:00 w Warszawie (10:00 UTC). */
const NOW = Date.UTC(2026, 11, 12, 10, 0);

const LIMITS = { slotStepMin: 15, minLeadMin: 120, horizonDays: 60 };

const WEEKDAYS_9_18: Model.WeeklyAvailability['days'] = {
  mon: [{ startMin: h(9), endMin: h(18) }],
  tue: [{ startMin: h(9), endMin: h(18) }],
  wed: [{ startMin: h(9), endMin: h(18) }],
  thu: [{ startMin: h(9), endMin: h(18) }],
  fri: [{ startMin: h(9), endMin: h(18) }],
  sat: [],
  sun: [],
};

function person(overrides: Partial<CalendarStaff> = {}): CalendarStaff {
  return {
    staffId: 'kinga',
    order: 2,
    weekly: { days: WEEKDAYS_9_18 },
    exceptions: [],
    ...overrides,
  };
}

function context(overrides: Partial<CalendarContext> = {}): CalendarContext {
  return {
    timezone: WARSAW,
    limits: LIMITS,
    segments: [{ kind: 'work', durationMin: 60 }],
    bufferAfterMin: 0,
    staff: [person()],
    ...overrides,
  };
}

/** Zajętość z seeda: poniedziałek 14 grudnia u Kingi. */
const MONDAY_BUSY: WeekBusy = {
  kinga: {
    '2026-12-14': [
      { startMin: h(9), endMin: h(9, 45), kind: 'work', ref: 'b1' },
      { startMin: h(9, 45), endMin: h(10, 30), kind: 'processing', ref: 'b1' },
      { startMin: h(10, 30), endMin: h(11, 15), kind: 'work', ref: 'b1' },
      { startMin: h(12), endMin: h(12, 30), kind: 'block', ref: 'blk' },
      { startMin: h(13), endMin: h(13, 45), kind: 'work', ref: 'b2' },
    ],
  },
};

describe('tygodnie', () => {
  it('weekStartOf zwraca poniedziałek tygodnia', () => {
    expect(weekStartOf('2026-12-12')).toBe('2026-12-07'); // sobota
    expect(weekStartOf('2026-12-13')).toBe('2026-12-07'); // niedziela
    expect(weekStartOf('2026-12-14')).toBe('2026-12-14'); // poniedziałek
    expect(weekStartOf('2027-01-01')).toBe('2026-12-28'); // przełom roku
  });

  it('weekDates daje siedem dat od poniedziałku do niedzieli', () => {
    expect(weekDates('2026-12-28')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
    expect(weekEndOf('2026-12-28')).toBe('2027-01-03');
  });

  it('windowWeeks obejmuje tygodnie od pierwszego dozwolonego dnia do końca horyzontu', () => {
    const window = bookingWindow(NOW, LIMITS, WARSAW);
    expect(window.firstDate).toBe('2026-12-12');
    expect(window.lastDate).toBe('2027-02-10');
    const weeks = windowWeeks(window);
    expect(weeks[0]).toBe('2026-12-07');
    expect(weeks[weeks.length - 1]).toBe('2027-02-08');
    expect(weeks).toHaveLength(10);
  });

  it('windowWeeks: puste okno rezerwacji = brak tygodni', () => {
    // Wyprzedzenie dłuższe niż horyzont: pierwszy dozwolony dzień jest po ostatnim.
    const window = bookingWindow(NOW, { minLeadMin: 3 * 24 * 60, horizonDays: 1 }, WARSAW);
    expect(windowWeeks(window)).toEqual([]);
  });
});

describe('dayState — powód niedostępności dnia', () => {
  const ctx = context();

  it('dzień miniony', () => {
    expect(dayState(ctx, '2026-12-11', NOW, {})).toEqual({
      date: '2026-12-11',
      status: 'past',
      isToday: false,
      slots: [],
    });
  });

  it('dziś zamknięte (sobota) — oznaczone jako dziś', () => {
    const today = dayState(ctx, '2026-12-12', NOW, {});
    expect(today.status).toBe('closed');
    expect(today.isToday).toBe(true);
  });

  it('dzień poza horyzontem', () => {
    expect(dayState(ctx, '2027-02-10', NOW, {}).status).toBe('available');
    expect(dayState(ctx, '2027-02-11', NOW, {}).status).toBe('beyond');
  });

  it('dzień zamknięty wyjątkiem i otwarty wyjątkiem', () => {
    const closed = context({
      staff: [person({ exceptions: [{ date: '2026-12-15', type: 'closed' }] })],
    });
    expect(dayState(closed, '2026-12-15', NOW, {}).status).toBe('closed');

    const openSaturday = context({
      staff: [
        person({
          exceptions: [
            { date: '2026-12-19', type: 'custom', ranges: [{ startMin: h(10), endMin: h(12) }] },
          ],
        }),
      ],
    });
    expect(dayState(openSaturday, '2026-12-19', NOW, {}).slots).toEqual([
      h(10),
      h(10, 15),
      h(10, 30),
      h(10, 45),
      h(11),
    ]);
  });

  it('osoba bez grafiku albo z zepsutym grafikiem = zamknięte', () => {
    const noSchedule = context({ staff: [person({ weekly: null })] });
    expect(dayState(noSchedule, '2026-12-14', NOW, {}).status).toBe('closed');

    const broken = context({
      staff: [
        person({
          weekly: {
            days: { ...WEEKDAYS_9_18, mon: [{ startMin: h(18), endMin: h(9) }] },
          },
        }),
      ],
    });
    expect(dayState(broken, '2026-12-14', NOW, {}).status).toBe('closed');
  });

  it('dzień pełny: pracuje, ale wszystko zajęte', () => {
    const busy: WeekBusy = {
      kinga: { '2026-12-14': [{ startMin: h(9), endMin: h(18), kind: 'block', ref: 'x' }] },
    };
    expect(dayState(ctx, '2026-12-14', NOW, busy).status).toBe('full');
  });

  it('dziś po godzinach: za późno na rezerwację = pełny, nie zamknięty', () => {
    // Poniedziałek 14 grudnia 16:30 w Warszawie; wyprzedzenie 2 godz. → nic przed 18:30.
    const now = Date.UTC(2026, 11, 14, 15, 30);
    const state = dayState(ctx, '2026-12-14', now, {});
    expect(state.status).toBe('full');
    expect(state.isToday).toBe(true);
  });

  it('dziś z wyprzedzeniem: godziny wcześniejsze niż teraz + 2 godz. znikają', () => {
    // Poniedziałek 14 grudnia 10:10 w Warszawie → najwcześniej 12:15.
    const now = Date.UTC(2026, 11, 14, 9, 10);
    const state = dayState(ctx, '2026-12-14', now, {});
    expect(state.status).toBe('available');
    expect(state.slots[0]).toBe(h(12, 15));
  });

  it('zajętość jeszcze nieznana: dni robocze czekają, pozostałe mają powód od razu', () => {
    const days = weekStates(ctx, '2026-12-07', NOW, null);
    expect(days.map((d) => d.status)).toEqual([
      'past',
      'past',
      'past',
      'past',
      'past',
      'closed',
      'closed',
    ]);
    const next = weekStates(ctx, '2026-12-14', NOW, null);
    expect(next.map((d) => d.status)).toEqual([
      'pending',
      'pending',
      'pending',
      'pending',
      'pending',
      'closed',
      'closed',
    ]);
  });

  it('pendingWeek: same daty, dziś oznaczone', () => {
    const days = pendingWeek('2026-12-07', NOW, WARSAW);
    expect(days).toHaveLength(7);
    expect(days.every((d) => d.status === 'pending' && d.slots.length === 0)).toBe(true);
    expect(days.filter((d) => d.isToday).map((d) => d.date)).toEqual(['2026-12-12']);
  });

  it('zepsute limity salonu: RangeError z silnika wychodzi na zewnątrz', () => {
    const broken = context({ limits: { ...LIMITS, horizonDays: -1 } });
    expect(() => dayState(broken, '2026-12-14', NOW, {})).toThrow(RangeError);
  });
});

describe('dayState — godziny z silnika', () => {
  it('zajęte terminy z dokumentu dnia nie są oferowane (strzyżenie 60 min u Kingi)', () => {
    const state = dayState(context(), '2026-12-14', NOW, MONDAY_BUSY);
    // Wolne okna: 11:15–12:00 (za krótkie), 12:30–13:00 (za krótkie), 13:45–18:00.
    expect(state.slots[0]).toBe(h(13, 45));
    expect(state.slots[state.slots.length - 1]).toBe(h(17));
    expect(state.slots).toHaveLength(14);
    // Czas działania farby (9:45–10:30) też blokuje rezerwację online.
    expect(state.slots).not.toContain(h(9, 45));
  });

  it('wynik jest dokładnie wynikiem listDaySlots', () => {
    const ctx = context({
      segments: [
        { kind: 'work', durationMin: 45 },
        { kind: 'processing', durationMin: 45 },
        { kind: 'work', durationMin: 45 },
      ],
    });
    const expected = listDaySlots({
      date: '2026-12-14',
      timezone: WARSAW,
      now: NOW,
      limits: LIMITS,
      weekly: { days: WEEKDAYS_9_18 },
      exceptions: [],
      busy: MONDAY_BUSY.kinga['2026-12-14'] as BusyLike[],
      segments: ctx.segments,
      bufferAfterMin: 0,
    });
    expect(dayState(ctx, '2026-12-14', NOW, MONDAY_BUSY).slots).toEqual(expected);
    expect(expected.length).toBeGreaterThan(0);
  });

  it('bufor po wizycie zajmuje osobę: 90 min + 15 min buforu nie wchodzi przed zajęty termin', () => {
    const busy: WeekBusy = {
      aga: { '2026-12-14': [{ startMin: h(11), endMin: h(12), kind: 'work', ref: 'b' }] },
    };
    const ctx = context({
      segments: [{ kind: 'work', durationMin: 90 }],
      bufferAfterMin: 15,
      staff: [person({ staffId: 'aga', order: 1 })],
    });
    const slots = dayState(ctx, '2026-12-14', NOW, busy).slots;
    // 9:15 + 90 min = 10:45, bufor do 11:00 — mieści się; 9:30 już nie.
    expect(slots).toContain(h(9, 15));
    expect(slots).not.toContain(h(9, 30));
    // Bufor może wyjść poza godzinę zamknięcia: ostatni start 16:30 (koniec 18:00).
    expect(slots[slots.length - 1]).toBe(h(16, 30));
  });

  it('dowolna osoba: suma terminów obu osób, bez powtórzeń, rosnąco', () => {
    const ctx = context({
      staff: [person({ staffId: 'aga', order: 1 }), person({ staffId: 'kinga', order: 2 })],
    });
    const busy: WeekBusy = {
      aga: { '2026-12-14': [{ startMin: h(9), endMin: h(13), kind: 'work', ref: 'k' }] },
      kinga: { '2026-12-14': [{ startMin: h(13), endMin: h(18), kind: 'work', ref: 'a' }] },
    };
    const slots = dayState(ctx, '2026-12-14', NOW, busy).slots;
    expect(slots[0]).toBe(h(9)); // Kinga rano
    expect(slots[slots.length - 1]).toBe(h(17)); // Aga po południu
    expect(new Set(slots).size).toBe(slots.length);
    expect([...slots].sort((a, b) => a - b)).toEqual(slots);
    // Jedna z osób ma wolne także wtedy, gdy druga jest zajęta.
    expect(slots).toContain(h(12));
    expect(slots).toContain(h(13));
  });

  it('dowolna osoba: dzień zamknięty tylko wtedy, gdy nie pracuje nikt', () => {
    const ctx = context({
      staff: [
        person({ staffId: 'aga', order: 1, weekly: null }),
        person({ staffId: 'kinga', order: 2 }),
      ],
    });
    expect(dayState(ctx, '2026-12-14', NOW, {}).status).toBe('available');
    expect(dayState(ctx, '2026-12-19', NOW, {}).status).toBe('closed');
  });
});

describe('isServiceBookable', () => {
  const service = {
    staffIds: ['kinga'],
    bookingMode: 'instant',
    bufferAfterMin: 0,
    variants: [
      {
        id: 'default',
        label: 'Standard',
        segments: [{ kind: 'work', durationMin: 60 }],
        priceGr: null,
        priceType: 'fixed',
      },
    ],
  };

  it('poprawna usługa przechodzi', () => {
    expect(isServiceBookable(service, 15)).toBe(true);
  });

  it('czas poza siatką salonu, brak osób albo zepsuty krok siatki = nie do rezerwacji', () => {
    expect(isServiceBookable(service, 25)).toBe(false);
    expect(isServiceBookable({ ...service, staffIds: [] }, 15)).toBe(false);
    expect(isServiceBookable(service, 0)).toBe(false);
    expect(isServiceBookable(null, 15)).toBe(false);
  });
});

describe('groupSlots', () => {
  it('granice pór dnia: 12:00 to już popołudnie, 18:00 to już wieczór', () => {
    expect(dayPartOf(h(11, 45))).toBe('morning');
    expect(dayPartOf(h(12))).toBe('afternoon');
    expect(dayPartOf(h(17))).toBe('afternoon');
    expect(dayPartOf(h(17, 45))).toBe('afternoon');
    expect(dayPartOf(h(18))).toBe('evening');
  });

  it('grupuje godziny i pomija puste grupy', () => {
    expect(groupSlots([h(9), h(11, 45), h(12), h(17), h(18), h(18, 30)])).toEqual([
      { part: 'morning', label: 'Przed południem', slots: [h(9), h(11, 45)] },
      { part: 'afternoon', label: 'Po południu', slots: [h(12), h(17)] },
      { part: 'evening', label: 'Wieczorem', slots: [h(18), h(18, 30)] },
    ]);
    expect(groupSlots([h(13, 45), h(14)]).map((g) => g.label)).toEqual(['Po południu']);
    expect(groupSlots([])).toEqual([]);
  });
});

describe('nearestFreeSlot', () => {
  const day = (date: string, slots: number[]): DayState => ({
    date,
    status: slots.length > 0 ? 'available' : 'full',
    isToday: false,
    slots,
  });
  const weeks = ['2026-12-07', '2026-12-14', '2026-12-21'];

  it('pierwszy dzień z wolną godziną w pierwszym tygodniu, który go ma', () => {
    const data: Record<string, DayState[]> = {
      '2026-12-07': [day('2026-12-11', [])],
      '2026-12-14': [day('2026-12-14', []), day('2026-12-15', [h(10, 30), h(11)])],
    };
    expect(nearestFreeSlot(weeks, (w) => data[w])).toEqual({
      status: 'found',
      date: '2026-12-15',
      startMin: h(10, 30),
    });
  });

  it('wskazuje następny tydzień do wczytania i nie zagląda dalej', () => {
    const asked: string[] = [];
    const result = nearestFreeSlot(weeks, (w) => {
      asked.push(w);
      return w === '2026-12-07' ? [day('2026-12-11', [])] : undefined;
    });
    expect(result).toEqual({ status: 'searching', week: '2026-12-14' });
    expect(asked).toEqual(['2026-12-07', '2026-12-14']);
  });

  it('po znalezieniu terminu nie pyta o dalsze tygodnie', () => {
    const asked: string[] = [];
    nearestFreeSlot(weeks, (w) => {
      asked.push(w);
      return [day(w, [h(9)])];
    });
    expect(asked).toEqual(['2026-12-07']);
  });

  it('brak terminu w całym horyzoncie', () => {
    expect(nearestFreeSlot(weeks, (w) => [day(w, [])])).toEqual({ status: 'none' });
    expect(nearestFreeSlot([], () => undefined)).toEqual({ status: 'none' });
  });

  it('błąd wczytania tygodnia zatrzymuje szukanie', () => {
    expect(
      nearestFreeSlot(weeks, (w) => (w === '2026-12-07' ? [day(w, [])] : 'error'))
    ).toEqual({ status: 'error', week: '2026-12-14' });
  });

  it('firstAvailableDay pomija dni niedostępne', () => {
    expect(firstAvailableDay([day('2026-12-14', []), day('2026-12-15', [h(9)])])?.date).toBe(
      '2026-12-15'
    );
    expect(firstAvailableDay([day('2026-12-14', [])])).toBeNull();
  });
});

describe('timezonesDiffer', () => {
  it('ta sama strefa albo strefa o tym samym zegarze: bez podpowiedzi', () => {
    expect(timezonesDiffer(WARSAW, WARSAW, NOW, 60)).toBe(false);
    expect(timezonesDiffer('Europe/Berlin', WARSAW, NOW, 60)).toBe(false);
  });

  it('inna godzina na zegarze: podpowiedź', () => {
    expect(timezonesDiffer('America/New_York', WARSAW, NOW, 60)).toBe(true);
    expect(timezonesDiffer('Europe/London', WARSAW, NOW, 60)).toBe(true);
    expect(timezonesDiffer('UTC', WARSAW, NOW, 60)).toBe(true);
  });

  it('strefy zgodne dziś, ale rozjeżdżające się przed końcem horyzontu', () => {
    // Algieria ma zimą ten sam czas co Warszawa i nie przechodzi na czas letni.
    const march = Date.UTC(2027, 2, 1, 10, 0);
    expect(timezonesDiffer('Africa/Algiers', WARSAW, march, 0)).toBe(false);
    expect(timezonesDiffer('Africa/Algiers', WARSAW, march, 60)).toBe(true);
  });

  it('nieznana albo brakująca strefa przeglądarki: podpowiedź', () => {
    expect(timezonesDiffer(null, WARSAW, NOW, 60)).toBe(true);
    expect(timezonesDiffer('', WARSAW, NOW, 60)).toBe(true);
    expect(timezonesDiffer('Nie/Istnieje', WARSAW, NOW, 60)).toBe(true);
  });
});

describe('zmiana terminu wizyty', () => {
  const busy: WeekBusy = {
    kinga: {
      '2026-12-14': [
        { startMin: h(10), endMin: h(11), kind: 'work', ref: 'wizyta-1' },
        { startMin: h(12), endMin: h(13), kind: 'work', ref: 'wizyta-2' },
      ],
    },
  };

  it('własna zajętość przenoszonej wizyty nie blokuje godzin, cudza blokuje', () => {
    const plain = dayState(context(), '2026-12-14', NOW, busy).slots;
    expect(plain).not.toContain(h(10, 30));
    const moving = dayState(context({ ignoreRef: 'wizyta-1' }), '2026-12-14', NOW, busy).slots;
    expect(moving).toContain(h(10));
    expect(moving).toContain(h(10, 30));
    expect(moving).toContain(h(11));
    expect(moving).not.toContain(h(11, 15)); // koliduje z wizytą-2
    expect(moving).not.toContain(h(12));
  });

  it('obecny termin wizyty nie jest proponowany, ale tylko w swoim dniu', () => {
    const ctx = context({
      ignoreRef: 'wizyta-1',
      hiddenSlot: { date: '2026-12-14', startMin: h(10) },
    });
    expect(dayState(ctx, '2026-12-14', NOW, busy).slots).not.toContain(h(10));
    expect(dayState(ctx, '2026-12-14', NOW, busy).slots).toContain(h(10, 15));
    expect(dayState(ctx, '2026-12-15', NOW, busy).slots).toContain(h(10));
  });
});

describe('zepsuty dokument dnia', () => {
  it('readDayBusy: poprawne wpisy przechodzą, cokolwiek innego to „invalid"', () => {
    expect(readDayBusy([])).toEqual([]);
    expect(readDayBusy([{ startMin: 540, endMin: 600, kind: 'work', ref: 'b1' }])).toEqual([
      { startMin: 540, endMin: 600, kind: 'work', ref: 'b1' },
    ]);
    // Nakładające się wpisy są dozwolone (wpis z panelu na cudzym „processing").
    expect(
      readDayBusy([
        { startMin: 540, endMin: 600, kind: 'processing', ref: 'b1' },
        { startMin: 550, endMin: 590, kind: 'block', ref: 'blk' },
      ])
    ).toHaveLength(2);
    for (const broken of [
      undefined,
      null,
      'zajęte',
      {},
      [null],
      ['9:00'],
      [{ startMin: 540, kind: 'work', ref: 'b1' }],
      [{ startMin: '540', endMin: 600, kind: 'work', ref: 'b1' }],
      [{ startMin: 600, endMin: 540, kind: 'work', ref: 'b1' }],
      [{ startMin: 540, endMin: 540, kind: 'work', ref: 'b1' }],
      [{ startMin: -15, endMin: 60, kind: 'work', ref: 'b1' }],
      [{ startMin: 540, endMin: 1500, kind: 'work', ref: 'b1' }],
      [{ startMin: 540.5, endMin: 600, kind: 'work', ref: 'b1' }],
      [{ startMin: 540, endMin: 600, kind: 'przerwa', ref: 'b1' }],
      [{ startMin: 540, endMin: 600, ref: 'b1' }],
      [{ startMin: 540, endMin: 600, kind: 'work' }],
      [{ startMin: 540, endMin: 600, kind: 'work', ref: '' }],
      [
        { startMin: 540, endMin: 600, kind: 'work', ref: 'b1' },
        { startMin: 700, endMin: 650, kind: 'work', ref: 'b2' },
      ],
    ]) {
      expect(readDayBusy(broken)).toBe('invalid');
    }
  });

  it('zepsuty dzień jest niedostępny, a nie „bez zajętości"', () => {
    const busy: WeekBusy = { kinga: { '2026-12-14': 'invalid' } };
    const state = dayState(context(), '2026-12-14', NOW, busy);
    expect(state.status).toBe('full');
    expect(state.slots).toEqual([]);
    // Sąsiedni dzień bez dokumentu dnia działa dalej.
    expect(dayState(context(), '2026-12-15', NOW, busy).status).toBe('available');
  });

  it('dowolna osoba: osoba z zepsutym dniem odpada, pozostałe zostają', () => {
    const ctx = context({
      staff: [person({ staffId: 'aga', order: 1 }), person({ staffId: 'kinga', order: 2 })],
    });
    const busy: WeekBusy = {
      aga: { '2026-12-14': 'invalid' },
      kinga: { '2026-12-14': [{ startMin: h(9), endMin: h(17), kind: 'work', ref: 'a' }] },
    };
    expect(dayState(ctx, '2026-12-14', NOW, busy).slots).toEqual([h(17)]);
    const bothBroken: WeekBusy = {
      aga: { '2026-12-14': 'invalid' },
      kinga: { '2026-12-14': 'invalid' },
    };
    expect(dayState(ctx, '2026-12-14', NOW, bothBroken).status).toBe('full');
  });
});

describe('długa usługa i daleki horyzont (godziny Atelier Nouvé)', () => {
  /** Wt. i śr. 8–18, pon., czw., pt. 8–16, sob. 8–13. */
  const NOUVE_HOURS: Model.WeeklyAvailability['days'] = {
    mon: [{ startMin: h(8), endMin: h(16) }],
    tue: [{ startMin: h(8), endMin: h(18) }],
    wed: [{ startMin: h(8), endMin: h(18) }],
    thu: [{ startMin: h(8), endMin: h(16) }],
    fri: [{ startMin: h(8), endMin: h(16) }],
    sat: [{ startMin: h(8), endMin: h(13) }],
    sun: [],
  };
  const LIMITS_180 = { slotStepMin: 15, minLeadMin: 120, horizonDays: 180 };
  const long = context({
    limits: LIMITS_180,
    segments: [{ kind: 'work', durationMin: 390 }],
    staff: [person({ staffId: 'aga', weekly: { days: NOUVE_HOURS } })],
  });

  it('usługa 6 godz. 30 min: mało godzin w dni 8–16 i 8–18, sobota 8–13 bez terminu', () => {
    const week = weekStates(long, '2026-12-14', NOW, {});
    const byDate = Object.fromEntries(week.map((day) => [day.date, day]));
    // Poniedziałek 8–16: start najpóźniej o 9:30.
    expect(byDate['2026-12-14'].slots).toEqual([h(8), h(8, 15), h(8, 30), h(8, 45), h(9), h(9, 15), h(9, 30)]);
    // Wtorek 8–18: start najpóźniej o 11:30.
    expect(byDate['2026-12-15'].slots[0]).toBe(h(8));
    expect(byDate['2026-12-15'].slots.at(-1)).toBe(h(11, 30));
    // Sobota pracująca, ale za krótka: „brak wolnych godzin", nie „nie przyjmujemy".
    expect(byDate['2026-12-19'].status).toBe('full');
    expect(byDate['2026-12-20'].status).toBe('closed');
  });

  it('jedna wizyta w środku dnia zamyka cały dzień dla długiej usługi', () => {
    const busy: WeekBusy = {
      aga: { '2026-12-14': [{ startMin: h(11), endMin: h(12), kind: 'work', ref: 'b1' }] },
    };
    expect(dayState(long, '2026-12-14', NOW, busy).status).toBe('full');
    expect(dayState(long, '2026-12-15', NOW, busy).status).toBe('available');
  });

  it('tydzień bez terminu: najbliższy wolny termin wskazuje dzień w następnym tygodniu', () => {
    const blockedDay = (date: string) => ({
      [date]: [{ startMin: h(11), endMin: h(12), kind: 'block' as const, ref: 'blk' }],
    });
    const busy: WeekBusy = {
      aga: Object.assign(
        {},
        ...['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'].map(blockedDay)
      ),
    };
    const first = weekStates(long, '2026-12-14', NOW, busy);
    expect(firstAvailableDay(first)).toBeNull();
    const weeks: Record<string, DayState[]> = {
      '2026-12-07': weekStates(long, '2026-12-07', NOW, busy),
      '2026-12-14': first,
      '2026-12-21': weekStates(long, '2026-12-21', NOW, busy),
    };
    expect(
      nearestFreeSlot(['2026-12-07', '2026-12-14', '2026-12-21'], (week) => weeks[week])
    ).toEqual({ status: 'found', date: '2026-12-21', startMin: h(8) });
  });

  it('horyzont 180 dni: 27 tygodni do przejrzenia, ostatni dzień rezerwacji i dzień za nim', () => {
    const window = bookingWindow(NOW, LIMITS_180, WARSAW);
    expect(window.lastDate).toBe('2027-06-10');
    const weeks = windowWeeks(window);
    expect(weeks).toHaveLength(27);
    expect(weeks.at(-1)).toBe('2027-06-07');
    const short = context({ limits: LIMITS_180, staff: long.staff });
    expect(dayState(short, '2027-06-10', NOW, {}).status).toBe('available');
    expect(dayState(short, '2027-06-11', NOW, {}).status).toBe('beyond');
  });
});
