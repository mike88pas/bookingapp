import { describe, expect, it } from 'vitest';
import type { Model } from '@bookingapp/shared-types';
import { planBooking, planBookingAnyStaff } from './booking';
import type { BookingAttempt, BookingAttemptAnyStaff, BookingAttemptResult } from './booking';
import { listDaySlots } from './day';
import { clone, hm, LIMITS, range, solo, utc, WARSAW, WEEKLY, wpw } from './testing';
import { busyForVisit, planVisit } from './visit';

/** Dokumenty „prosto z bazy" — bez `updatedAt`, jak w seedzie. */
const ANALYSIS_SERVICE = {
  id: 'analiza-kolorystyczna',
  name: 'Analiza kolorystyczna',
  description: '',
  categoryId: 'analizy',
  order: 1,
  active: true,
  staffIds: ['kinga'],
  bookingMode: 'instant',
  bufferAfterMin: 15,
  variants: [
    { id: 'default', label: 'Standard', segments: [{ kind: 'work', durationMin: 90 }], priceGr: null, priceType: 'fixed' },
  ],
};

const HAIRCUT_SERVICE = {
  id: 'strzyzenie',
  name: 'Strzyżenie',
  description: '',
  categoryId: 'strzyzenia',
  order: 1,
  active: true,
  staffIds: ['aga', 'kinga'],
  bookingMode: 'instant',
  bufferAfterMin: 0,
  variants: [
    { id: 'short', label: 'Krótkie', segments: [{ kind: 'work', durationMin: 45 }], priceGr: 9000, priceType: 'from' },
    { id: 'long', label: 'Długie', segments: [{ kind: 'work', durationMin: 60 }], priceGr: 12000, priceType: 'from' },
  ],
};

const COLOR = busyForVisit(planVisit(wpw(30, 45, 30), 0, hm(9)), 'kolor');

/** Piątek 2027-01-15 10:00 u Kingi; „teraz" = poniedziałek 2027-01-11 12:00 w Warszawie. */
const BASE: BookingAttempt = {
  mode: 'online',
  now: utc('2027-01-11T11:00:00Z'),
  timezone: WARSAW,
  limits: LIMITS,
  service: ANALYSIS_SERVICE,
  variantId: 'default',
  staffId: 'kinga',
  date: '2027-01-15',
  startMin: hm(10),
  weekly: WEEKLY,
  ref: 'b-new',
};

const HAIRCUT: BookingAttempt = {
  ...BASE,
  service: HAIRCUT_SERVICE,
  variantId: 'short',
  staffId: 'aga',
};

function code(result: BookingAttemptResult): string {
  return result.ok ? 'ok' : result.code;
}

function planned(result: BookingAttemptResult) {
  if (!result.ok) throw new Error(`Oczekiwany plan, a jest odmowa: ${result.code}`);
  return result;
}

describe('planBooking — udana próba', () => {
  it('zwraca plan, wpisy busy do zapisania i chwile startAt / endAt ze strefy salonu', () => {
    const result = planned(planBooking(BASE));
    expect(result.staffId).toBe('kinga');
    expect(result.plan).toEqual({
      startMin: hm(10),
      endMin: hm(11, 30),
      bufferAfterMin: 15,
      segments: [{ kind: 'work', startMin: hm(10), endMin: hm(11, 30) }],
    });
    expect(result.busy).toEqual([
      { startMin: hm(10), endMin: hm(11, 30), kind: 'work', ref: 'b-new' },
      { startMin: hm(11, 30), endMin: hm(11, 45), kind: 'work', ref: 'b-new' },
    ]);
    // styczeń: Warszawa = UTC+1; endAt to koniec wizyty, bez buforu
    expect(result.startAt).toBe(utc('2027-01-15T09:00:00Z'));
    expect(result.endAt).toBe(utc('2027-01-15T10:30:00Z'));
    expect(result.warnings).toEqual([]);
  });

  it('oddaje sprawdzoną usługę i wariant — źródło kopii ceny i etykiety', () => {
    const result = planned(planBooking({ ...HAIRCUT, variantId: 'long' }));
    expect(result.variant).toEqual(HAIRCUT_SERVICE.variants[1]);
    expect(result.service).toBe(HAIRCUT_SERVICE);
    expect(result.plan.endMin).toBe(hm(11));
  });

  it('latem chwile liczone są w czasie letnim, a w dniu zmiany czasu z właściwym przesunięciem', () => {
    const summer = planned(
      planBooking({ ...BASE, date: '2027-07-16', now: utc('2027-07-12T10:00:00Z') }),
    );
    expect(summer.startAt).toBe(utc('2027-07-16T08:00:00Z'));
    // 2027-10-31 (niedziela): 01:30–03:00 czasu ściennego trwa 150 minut rzeczywistych
    const autumn = planned(
      planBooking({
        ...BASE,
        date: '2027-10-31',
        startMin: hm(1, 30),
        now: utc('2027-10-25T10:00:00Z'),
        exception: { date: '2027-10-31', type: 'custom', ranges: [range(0, hm(6))] },
      }),
    );
    expect(autumn.startAt).toBe(utc('2027-10-30T23:30:00Z'));
    expect(autumn.endAt).toBe(utc('2027-10-31T02:00:00Z'));
  });

  it('wizyta kończąca się o północy: endAt to północ następnego dnia', () => {
    const result = planned(
      planBooking({
        ...HAIRCUT,
        variantId: 'long',
        startMin: hm(23),
        exception: { date: '2027-01-15', type: 'custom', ranges: [range(hm(20), 1440)] },
      }),
    );
    expect(result.plan.endMin).toBe(1440);
    expect(result.endAt).toBe(utc('2027-01-15T23:00:00Z'));
  });

  it('wyjątek custom zmienia godziny, brak dokumentu dnia = brak zajętości', () => {
    const exception = { date: '2027-01-15', type: 'custom', ranges: [range(hm(18), hm(21))] };
    expect(code(planBooking({ ...BASE, exception, startMin: hm(18) }))).toBe('ok');
    expect(code(planBooking({ ...BASE, exception }))).toBe('outside_hours');
    expect(code(planBooking({ ...BASE, exception: null, busy: undefined }))).toBe('ok');
  });

  it('nie zmienia wejścia', () => {
    const input = clone({ ...HAIRCUT, busy: COLOR, startMin: hm(10, 45) });
    const copy = clone(input);
    expect(code(planBooking(input))).toBe('ok');
    expect(input).toEqual(copy);
  });
});

describe('planBooking — każdy kod odmowy (tryb online)', () => {
  it('too_soon: przed minimalnym wyprzedzeniem i w przeszłości', () => {
    // 9:00 w Warszawie, wyprzedzenie 120 min → najwcześniej 11:00
    const now = utc('2027-01-15T08:00:00Z');
    expect(code(planBooking({ ...BASE, now }))).toBe('too_soon');
    expect(code(planBooking({ ...BASE, now, startMin: hm(11) }))).toBe('ok');
    expect(code(planBooking({ ...BASE, now: utc('2027-01-20T08:00:00Z') }))).toBe('too_soon');
  });

  it('beyond_horizon: dzień po horyzoncie; ostatni dzień horyzontu jest dostępny w całości', () => {
    // „teraz" 2027-01-11 → ostatni dzień 2027-03-12 (piątek)
    expect(code(planBooking({ ...BASE, date: '2027-03-12', startMin: hm(15, 30) }))).toBe('ok');
    expect(code(planBooking({ ...BASE, date: '2027-03-15' }))).toBe('beyond_horizon');
  });

  it('nonexistent_time: godzina wycięta zmianą czasu 2027-03-28', () => {
    const input = {
      ...HAIRCUT,
      date: '2027-03-28',
      now: utc('2027-03-20T11:00:00Z'),
      exception: { date: '2027-03-28', type: 'custom', ranges: [range(0, hm(6))] },
    };
    expect(code(planBooking({ ...input, startMin: hm(2, 30) }))).toBe('nonexistent_time');
    expect(code(planBooking({ ...input, startMin: hm(2, 30), mode: 'panel' }))).toBe(
      'nonexistent_time',
    );
    expect(code(planBooking({ ...input, startMin: hm(3) }))).toBe('ok');
  });

  it('outside_hours: wizyta wystaje poza zamknięcie, dzień wolny, brak grafiku, wyjątek closed', () => {
    expect(code(planBooking({ ...BASE, startMin: hm(15, 30) }))).toBe('ok'); // bufor poza zamknięciem
    expect(code(planBooking({ ...BASE, startMin: hm(15, 45) }))).toBe('outside_hours');
    expect(code(planBooking({ ...BASE, date: '2027-01-17' }))).toBe('outside_hours'); // niedziela
    expect(code(planBooking({ ...BASE, weekly: null }))).toBe('outside_hours');
    expect(
      code(planBooking({ ...BASE, exception: { date: '2027-01-15', type: 'closed' } })),
    ).toBe('outside_hours');
  });

  it('collision: termin zajęty, także przez bufor i przez cudzy processing; zwraca konflikty', () => {
    const taken = planned(planBooking(BASE)).busy;
    const second = planBooking({ ...BASE, ref: 'b-2', busy: taken, startMin: hm(11, 30) });
    expect(second).toEqual({
      ok: false,
      code: 'collision',
      issues: [],
      conflicts: [{ startMin: hm(11, 30), endMin: hm(11, 45), kind: 'work', ref: 'b-new' }],
    });
    expect(code(planBooking({ ...BASE, ref: 'b-2', busy: taken, startMin: hm(11, 45) }))).toBe('ok');
    expect(code(planBooking({ ...HAIRCUT, busy: COLOR, startMin: hm(9, 30) }))).toBe('collision');
  });

  it('off_grid: start poza siatką albo niebędący minutą dnia', () => {
    for (const startMin of [hm(10, 10), 600.5, 1440, -15, Number.NaN]) {
      expect(code(planBooking({ ...BASE, startMin }))).toBe('off_grid');
    }
    // siatka pochodzi z limitów salonu
    const fine = { ...LIMITS, slotStepMin: 5 };
    expect(code(planBooking({ ...BASE, startMin: hm(10, 5) }))).toBe('off_grid');
    expect(code(planBooking({ ...BASE, limits: fine, startMin: hm(10, 5) }))).toBe('ok');
  });

  it('invalid_service: zepsuty dokument usługi, z listą usterek', () => {
    const service = clone(ANALYSIS_SERVICE);
    service.variants[0].segments[0].durationMin = 80;
    const result = planBooking({ ...BASE, service });
    expect(result).toEqual({
      ok: false,
      code: 'invalid_service',
      conflicts: [],
      issues: [
        {
          path: 'variants[0].segments[0].durationMin',
          code: 'segment_duration_off_grid',
          severity: 'error',
        },
      ],
    });
    expect(code(planBooking({ ...BASE, service: null }))).toBe('invalid_service');
    expect(code(planBooking({ ...BASE, service: { ...ANALYSIS_SERVICE, staffIds: [] } }))).toBe(
      'invalid_service',
    );
    // zepsuty jest INNY wariant niż rezerwowany — usługa i tak jest odrzucana
    const other = clone(HAIRCUT_SERVICE);
    other.variants[1].priceGr = -1;
    expect(code(planBooking({ ...HAIRCUT, service: other }))).toBe('invalid_service');
  });

  it('usługa z samym ostrzeżeniem (processing < 30 min) jest rezerwowalna', () => {
    const service = clone(HAIRCUT_SERVICE) as Model.Service;
    service.variants[0].segments = [
      { kind: 'work', durationMin: 15 },
      { kind: 'processing', durationMin: 15 },
      { kind: 'work', durationMin: 15 },
    ];
    expect(code(planBooking({ ...HAIRCUT, service }))).toBe('ok');
  });

  it('invalid_schedule: zepsuty grafik albo wyjątek, z listą usterek', () => {
    const weekly = { days: { ...WEEKLY.days, mon: [range(hm(17), hm(9))] } };
    const result = planBooking({ ...BASE, weekly });
    expect(result).toEqual({
      ok: false,
      code: 'invalid_schedule',
      conflicts: [],
      issues: [{ path: 'days.mon[0]', code: 'range_empty', severity: 'error' }],
    });
    expect(code(planBooking({ ...BASE, weekly: 'pon-pt 9-17' }))).toBe('invalid_schedule');
    expect(code(planBooking({ ...BASE, exception: { date: '2027-01-15', type: 'custom' } }))).toBe(
      'invalid_schedule',
    );
    // dokument wyjątku z inną datą w środku niż w ścieżce
    expect(code(planBooking({ ...BASE, exception: { date: '2027-01-16', type: 'closed' } }))).toBe(
      'invalid_schedule',
    );
  });

  it('unknown_variant: wariant, którego usługa nie ma', () => {
    expect(code(planBooking({ ...HAIRCUT, variantId: 'medium' }))).toBe('unknown_variant');
    expect(code(planBooking({ ...HAIRCUT, variantId: '' }))).toBe('unknown_variant');
  });

  it('staff_not_allowed: osoba spoza staffIds usługi', () => {
    expect(code(planBooking({ ...BASE, staffId: 'aga' }))).toBe('staff_not_allowed');
  });

  it('service_not_bookable: usługa „na zapytanie" albo nieaktywna', () => {
    const request = { ...HAIRCUT_SERVICE, bookingMode: 'request' };
    expect(code(planBooking({ ...HAIRCUT, service: request }))).toBe('service_not_bookable');
    expect(code(planBooking({ ...HAIRCUT, service: { ...request, variants: [] } }))).toBe(
      'service_not_bookable',
    );
    expect(code(planBooking({ ...HAIRCUT, service: { ...HAIRCUT_SERVICE, active: false } }))).toBe(
      'service_not_bookable',
    );
  });

  it('kolejność sprawdzeń: usługa → wariant → siatka → okno rezerwacji → osoba → grafik → położenie', () => {
    const everythingWrong: BookingAttempt = {
      ...BASE,
      service: { ...ANALYSIS_SERVICE, staffIds: [] },
      variantId: 'x',
      startMin: hm(10, 10),
      date: '2027-03-15',
      staffId: 'aga',
      weekly: 'x',
    };
    expect(code(planBooking(everythingWrong))).toBe('invalid_service');
    const step2 = { ...everythingWrong, service: ANALYSIS_SERVICE };
    expect(code(planBooking(step2))).toBe('unknown_variant');
    const step3 = { ...step2, variantId: 'default' };
    expect(code(planBooking(step3))).toBe('off_grid');
    const step4 = { ...step3, startMin: hm(10) };
    expect(code(planBooking(step4))).toBe('beyond_horizon');
    const step5 = { ...step4, date: '2027-01-15' };
    expect(code(planBooking(step5))).toBe('staff_not_allowed');
    const step6 = { ...step5, staffId: 'kinga' };
    expect(code(planBooking(step6))).toBe('invalid_schedule');
  });

  it('błąd wywołania (nie dokumentu) to wyjątek: data, strefa, limity, tryb, ref', () => {
    expect(() => planBooking({ ...BASE, date: '2027-02-30' })).toThrow(RangeError);
    expect(() => planBooking({ ...BASE, timezone: 'Mars/Olympus' })).toThrow(RangeError);
    expect(() => planBooking({ ...BASE, limits: { ...LIMITS, minLeadMin: -1 } })).toThrow(RangeError);
    expect(() => planBooking({ ...BASE, limits: { ...LIMITS, slotStepMin: 0 } })).toThrow(RangeError);
    expect(() => planBooking({ ...BASE, mode: 'admin' as 'panel' })).toThrow(RangeError);
    expect(() => planBooking({ ...BASE, ref: '' })).toThrow(RangeError);
  });
});

describe('planBooking — tryb panel (TYMCZASOWE do odpowiedzi salonu)', () => {
  const PANEL: BookingAttempt = { ...HAIRCUT, mode: 'panel' };

  it('nie podlega wyprzedzeniu ani horyzontowi', () => {
    // wizyta „na już" i wstecz
    const now = utc('2027-01-15T09:05:00Z');
    expect(code(planBooking({ ...PANEL, now }))).toBe('ok');
    expect(code(planBooking({ ...PANEL, now, startMin: hm(9) }))).toBe('ok');
    expect(code(planBooking({ ...PANEL, date: '2027-09-17' }))).toBe('ok');
    expect(code(planBooking({ ...PANEL, mode: 'online', date: '2027-09-17' }))).toBe(
      'beyond_horizon',
    );
  });

  it('siatka obowiązuje także w panelu', () => {
    expect(code(planBooking({ ...PANEL, startMin: hm(10, 5) }))).toBe('off_grid');
  });

  it('wyjście poza godziny pracy jest ostrzeżeniem, nie odmową', () => {
    const result = planned(planBooking({ ...PANEL, startMin: hm(16, 30) }));
    expect(result.warnings).toEqual([{ code: 'outside_hours' }]);
    expect(planned(planBooking({ ...PANEL, weekly: null })).warnings).toEqual([
      { code: 'outside_hours' },
    ]);
  });

  it('wizyta wychodząca poza północ jest odmową także w panelu', () => {
    expect(code(planBooking({ ...PANEL, startMin: hm(23, 30) }))).toBe('outside_hours');
  });

  it('strzyżenie w przerwie na kolor: plan z ostrzeżeniem i wpisami busy', () => {
    const result = planned(planBooking({ ...PANEL, busy: COLOR, startMin: hm(9, 30) }));
    expect(result.warnings.map((w) => w.code)).toEqual(['in_processing']);
    expect(result.busy).toEqual([
      { startMin: hm(9, 30), endMin: hm(10, 15), kind: 'work', ref: 'b-new' },
    ]);
  });

  it('cudza praca i bufor blokują; blokada tylko ostrzega', () => {
    expect(code(planBooking({ ...PANEL, busy: COLOR, startMin: hm(9) }))).toBe('collision');
    expect(code(planBooking({ ...PANEL, busy: COLOR, startMin: hm(9, 45) }))).toBe('collision');
    const block: Model.BusyInterval[] = [
      { startMin: hm(10), endMin: hm(11), kind: 'block', ref: 'blk' },
    ];
    expect(planned(planBooking({ ...PANEL, busy: block })).warnings).toEqual([
      { code: 'overlaps_block', kind: 'block', ref: 'blk', startMin: hm(10), endMin: hm(11) },
    ]);
    expect(code(planBooking({ ...PANEL, mode: 'online', busy: block }))).toBe('collision');
  });

  it('personel może wpisać usługę „na zapytanie" z wariantem i usługę nieaktywną', () => {
    const service = { ...HAIRCUT_SERVICE, bookingMode: 'request', active: false };
    expect(code(planBooking({ ...PANEL, service }))).toBe('ok');
    expect(code(planBooking({ ...PANEL, service: { ...service, variants: [] } }))).toBe(
      'unknown_variant',
    );
  });

  it('zepsuty dokument odrzuca także panel', () => {
    expect(code(planBooking({ ...PANEL, service: { ...HAIRCUT_SERVICE, bufferAfterMin: -5 } }))).toBe(
      'invalid_service',
    );
    expect(code(planBooking({ ...PANEL, weekly: { days: { monday: [] } } }))).toBe(
      'invalid_schedule',
    );
    expect(code(planBooking({ ...PANEL, staffId: 'ola' }))).toBe('staff_not_allowed');
  });
});

describe('planBooking a listDaySlots — ta sama reguła', () => {
  it.each(['online', 'panel'] as const)(
    'tryb %s: serwer przyjmuje dokładnie te starty, które pokazuje lista terminów',
    (mode) => {
      const busy: Model.BusyInterval[] = [
        ...COLOR,
        { startMin: hm(12), endMin: hm(12, 30), kind: 'block', ref: 'blk' },
        ...busyForVisit(planVisit(solo(90), 15, hm(14)), 'analiza'),
      ];
      // dzień rezerwacji = dzień „teraz" (10:10), żeby zadziałało też wyprzedzenie
      const now = utc('2027-01-15T09:10:00Z');
      for (const variantId of ['short', 'long']) {
        const variant = HAIRCUT_SERVICE.variants.find((v) => v.id === variantId)!;
        const slots = listDaySlots({
          date: '2027-01-15',
          timezone: WARSAW,
          now,
          limits: LIMITS,
          weekly: WEEKLY,
          busy,
          segments: variant.segments as Model.ServiceSegment[],
          bufferAfterMin: HAIRCUT_SERVICE.bufferAfterMin,
          mode,
        });
        expect(slots.length).toBeGreaterThan(0);
        const accepted: number[] = [];
        for (let startMin = 0; startMin < 1440; startMin += 15) {
          const result = planBooking({ ...HAIRCUT, mode, now, busy, variantId, startMin });
          // w panelu serwer przyjmuje też wpisy poza godzinami (z ostrzeżeniem) — lista ich nie proponuje
          const outside = result.ok && result.warnings.some((w) => w.code === 'outside_hours');
          if (result.ok && !outside) accepted.push(startMin);
        }
        expect(accepted).toEqual(slots);
      }
    },
  );
});

// ------------------------------------------------------------

const KINGA = { staffId: 'kinga', order: 1, weekly: WEEKLY };
const AGA = { staffId: 'aga', order: 2, weekly: WEEKLY };

const ANY: BookingAttemptAnyStaff = {
  mode: 'online',
  now: BASE.now,
  timezone: WARSAW,
  limits: LIMITS,
  service: HAIRCUT_SERVICE,
  variantId: 'short',
  date: '2027-01-15',
  startMin: hm(10),
  ref: 'b-new',
  staff: [AGA, KINGA],
};

function workBusy(startMin: number, endMin: number): Model.BusyInterval[] {
  return [{ startMin, endMin, kind: 'work', ref: 'x' }];
}

describe('planBookingAnyStaff', () => {
  it('obie wolne i bez zajętości: remis rozstrzyga order', () => {
    expect(planned(planBookingAnyStaff(ANY)).staffId).toBe('kinga');
  });

  it('różna zajętość: wygrywa osoba z mniejszą liczbą minut work w dniu', () => {
    const result = planned(
      planBookingAnyStaff({
        ...ANY,
        staff: [
          { ...KINGA, busy: workBusy(hm(13), hm(16)) },
          { ...AGA, busy: workBusy(hm(15), hm(16)) },
        ],
      }),
    );
    expect(result.staffId).toBe('aga');
    expect(result.busy).toEqual([
      { startMin: hm(10), endMin: hm(10, 45), kind: 'work', ref: 'b-new' },
    ]);
  });

  it('jedna osoba zajęta w tym terminie: rezerwację dostaje druga, nawet bardziej obciążona', () => {
    const result = planBookingAnyStaff({
      ...ANY,
      staff: [
        { ...KINGA, busy: workBusy(hm(10), hm(11)) },
        { ...AGA, busy: workBusy(hm(12), hm(17)) },
      ],
    });
    expect(planned(result).staffId).toBe('aga');
  });

  it('wybór zgadza się z kolejnością z listy terminów', () => {
    const staff = [
      { ...KINGA, busy: workBusy(hm(13), hm(16)) },
      { ...AGA, busy: workBusy(hm(15), hm(16)) },
    ];
    // (sprawdzane pośrednio w day.visit.test.ts; tu: wynik nie zależy od kolejności wejścia)
    const a = planned(planBookingAnyStaff({ ...ANY, staff })).staffId;
    const b = planned(planBookingAnyStaff({ ...ANY, staff: [...staff].reverse() })).staffId;
    expect(a).toBe(b);
  });

  it('wszystkie zajęte: collision', () => {
    const staff = [
      { ...KINGA, busy: workBusy(hm(10), hm(11)) },
      { ...AGA, busy: COLOR },
    ];
    expect(code(planBookingAnyStaff({ ...ANY, staff }))).toBe('collision');
  });

  it('jedna zajęta, druga ma wolne: collision ma pierwszeństwo przed outside_hours', () => {
    const staff = [
      { ...KINGA, exception: { date: '2027-01-15', type: 'closed' } },
      { ...AGA, busy: workBusy(hm(10), hm(11)) },
    ];
    expect(code(planBookingAnyStaff({ ...ANY, staff }))).toBe('collision');
    expect(code(planBookingAnyStaff({ ...ANY, staff: [staff[0]] }))).toBe('outside_hours');
  });

  it('osoba z zepsutym grafikiem jest pomijana, gdy inna ma termin; sama daje invalid_schedule', () => {
    const brokenKinga = { ...KINGA, weekly: { days: 'x' } };
    expect(planned(planBookingAnyStaff({ ...ANY, staff: [brokenKinga, AGA] })).staffId).toBe('aga');
    expect(code(planBookingAnyStaff({ ...ANY, staff: [brokenKinga] }))).toBe('invalid_schedule');
  });

  it('kandydatka spoza staffIds usługi nie dostaje rezerwacji; brak kandydatek = staff_not_allowed', () => {
    const outsider = { staffId: 'ola', order: 0, weekly: WEEKLY };
    expect(planned(planBookingAnyStaff({ ...ANY, staff: [outsider, AGA] })).staffId).toBe('aga');
    expect(code(planBookingAnyStaff({ ...ANY, staff: [outsider] }))).toBe('staff_not_allowed');
    expect(code(planBookingAnyStaff({ ...ANY, staff: [] }))).toBe('staff_not_allowed');
  });

  it('odmowy niezależne od osoby są takie same jak w planBooking', () => {
    expect(code(planBookingAnyStaff({ ...ANY, variantId: 'x' }))).toBe('unknown_variant');
    expect(code(planBookingAnyStaff({ ...ANY, startMin: hm(10, 5) }))).toBe('off_grid');
    expect(code(planBookingAnyStaff({ ...ANY, date: '2027-03-15' }))).toBe('beyond_horizon');
    expect(code(planBookingAnyStaff({ ...ANY, now: utc('2027-01-15T08:30:00Z') }))).toBe('too_soon');
    expect(code(planBookingAnyStaff({ ...ANY, service: {} }))).toBe('invalid_service');
  });
});
