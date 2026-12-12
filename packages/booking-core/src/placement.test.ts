import { describe, expect, it } from 'vitest';
import type { Model } from '@bookingapp/shared-types';
import { checkPlacement } from './placement';
import type { CollisionMode, PlacementResult } from './placement';
import { clone, hm, processing, range, solo, work, wpw } from './testing';
import { busyForVisit, planVisit } from './visit';
import type { VariantSegments } from './visit';

const DAY = [range(hm(9), hm(17))];

/** Koloryzacja 30/45/30 od 9:00: praca 9:00–9:30, działanie 9:30–10:15, praca 10:15–10:45. */
const COLOR = busyForVisit(planVisit(wpw(30, 45, 30), 0, hm(9)), 'kolor');
/** Analiza 90 min + bufor 15 od 10:00: praca 10:00–11:30, bufor 11:30–11:45. */
const ANALYSIS = busyForVisit(planVisit(solo(90), 15, hm(10)), 'analiza');
const BLOCK: Model.BusyInterval[] = [
  { startMin: hm(12), endMin: hm(12, 30), kind: 'block', ref: 'blk' },
];

function place(
  mode: CollisionMode,
  variant: VariantSegments,
  startMin: number,
  busy: readonly Model.BusyInterval[] = [],
  options: { buffer?: number; windows?: Model.MinuteRange[]; stepMin?: number } = {},
): PlacementResult {
  return checkPlacement({
    plan: planVisit(variant, options.buffer ?? 0, startMin),
    windows: options.windows ?? DAY,
    busy,
    mode,
    stepMin: options.stepMin ?? 15,
  });
}

const OK: PlacementResult = { code: 'ok', warnings: [], conflicts: [] };

describe('checkPlacement — koloryzacja 30/45/30 i przerwa na kolor', () => {
  it('online: kolejna wizyta nie mieści się w przerwie, nawet gdy pasuje co do minuty', () => {
    const result = place('online', solo(45), hm(9, 30), COLOR);
    expect(result.code).toBe('collision');
    expect(result.conflicts).toEqual([
      { startMin: hm(9, 30), endMin: hm(10, 15), kind: 'processing', ref: 'kolor' },
    ]);
    expect(place('online', solo(15), hm(9, 45), COLOR).code).toBe('collision');
  });

  it('online: pierwszy wolny start to koniec wykończenia (styk nie jest kolizją)', () => {
    expect(place('online', solo(45), hm(10, 30), COLOR).code).toBe('collision');
    expect(place('online', solo(45), hm(10, 45), COLOR)).toEqual(OK);
  });

  it('online: nowa koloryzacja nie może zacząć się w cudzym processing („na zakładkę" tylko z panelu)', () => {
    expect(place('online', wpw(30, 45, 30), hm(9, 30), COLOR).code).toBe('collision');
  });

  it('panel: strzyżenie 45 min mieści się w przerwie i dostaje ostrzeżenie in_processing z ref wizyty', () => {
    expect(place('panel', solo(45), hm(9, 30), COLOR)).toEqual({
      code: 'ok',
      conflicts: [],
      warnings: [
        {
          code: 'in_processing',
          kind: 'processing',
          ref: 'kolor',
          startMin: hm(9, 30),
          endMin: hm(10, 15),
        },
      ],
    });
  });

  it('panel: wpis wystający poza przerwę bez wejścia na cudzą pracę dostaje exceeds_processing', () => {
    // Druga koloryzacja „na zakładkę": nakładanie 9:30–10:00 w cudzej przerwie,
    // jej działanie 10:00–10:45 trwa podczas cudzego wykończenia, praca 10:45–11:15.
    const result = place('panel', wpw(30, 45, 30), hm(9, 30), COLOR);
    expect(result.code).toBe('ok');
    expect(result.warnings).toEqual([
      {
        code: 'exceeds_processing',
        kind: 'processing',
        ref: 'kolor',
        startMin: hm(9, 30),
        endMin: hm(10, 15),
      },
    ]);
  });

  it('panel: wpis wystający z przerwy na cudzy segment work jest kolizją (TYMCZASOWE — pytanie 5)', () => {
    // Strzyżenie 60 min od 9:30 kończy się 10:30, a wykończenie koloru zaczyna 10:15.
    const result = place('panel', solo(60), hm(9, 30), COLOR);
    expect(result.code).toBe('collision');
    expect(result.warnings).toEqual([]);
    expect(result.conflicts).toEqual([
      { startMin: hm(10, 15), endMin: hm(10, 45), kind: 'work', ref: 'kolor' },
    ]);
  });

  it('panel: praca na pracę jest kolizją', () => {
    expect(place('panel', solo(30), hm(9), COLOR).code).toBe('collision');
    expect(place('panel', solo(30), hm(10, 15), COLOR).code).toBe('collision');
  });

  it('panel: bufor nowego wpisu liczy się jak praca', () => {
    // praca 10:00–10:15 mieści się w przerwie, ale bufor 10:15–10:30 wchodzi na wykończenie
    expect(place('panel', solo(15), hm(10), COLOR, { buffer: 15 }).code).toBe('collision');
    expect(place('panel', solo(15), hm(9, 45), COLOR, { buffer: 15 }).code).toBe('ok');
  });

  it('panel: wpis poza cudzą wizytą nie ma ostrzeżeń', () => {
    expect(place('panel', solo(45), hm(10, 45), COLOR)).toEqual(OK);
  });
});

describe('checkPlacement — bufor po wizycie (TYMCZASOWE — pytanie 17)', () => {
  it('bufor po analizie blokuje start następnej wizyty w obu trybach', () => {
    expect(place('online', solo(30), hm(11, 30), ANALYSIS).code).toBe('collision');
    expect(place('panel', solo(30), hm(11, 30), ANALYSIS).code).toBe('collision');
    expect(place('online', solo(30), hm(11, 45), ANALYSIS)).toEqual(OK);
    expect(place('panel', solo(30), hm(11, 45), ANALYSIS)).toEqual(OK);
  });

  it('bufor nowej wizyty nie może nachodzić na kolejną zajętość', () => {
    const next: Model.BusyInterval[] = [
      { startMin: hm(12), endMin: hm(13), kind: 'work', ref: 'next' },
    ];
    // koniec 12:00, bufor 12:00–12:15
    expect(place('online', solo(90), hm(10, 30), next, { buffer: 15 }).code).toBe('collision');
    // koniec 11:45, bufor do 12:00 — styk
    expect(place('online', solo(90), hm(10, 15), next, { buffer: 15 })).toEqual(OK);
  });

  it('bufor może wyjść poza godzinę zamknięcia, wizyta nie', () => {
    // 15:30–17:00, bufor 17:00–17:15
    expect(place('online', solo(90), hm(15, 30), [], { buffer: 15 })).toEqual(OK);
    expect(place('online', solo(90), hm(15, 45), [], { buffer: 15 }).code).toBe('outside_hours');
  });

  it('bufor może przejść przez przerwę między oknami pracy', () => {
    const windows = [range(hm(9), hm(12)), range(hm(15), hm(19))];
    expect(place('online', solo(60), hm(11), [], { buffer: 15, windows })).toEqual(OK);
  });
});

describe('checkPlacement — godziny pracy', () => {
  it('wizyta kończąca się równo z zamknięciem jest dozwolona', () => {
    expect(place('online', solo(60), hm(16))).toEqual(OK);
    expect(place('online', solo(60), hm(16, 15)).code).toBe('outside_hours');
  });

  it('wizyta przed otwarciem i usługa dłuższa niż okno pracy są odrzucane', () => {
    expect(place('online', solo(60), hm(8, 45)).code).toBe('outside_hours');
    expect(place('online', solo(8 * 60 + 15), hm(9)).code).toBe('outside_hours');
    expect(place('online', solo(8 * 60), hm(9))).toEqual(OK);
  });

  it('dzień wolny: każda wizyta online jest poza godzinami', () => {
    expect(place('online', solo(30), hm(10), [], { windows: [] }).code).toBe('outside_hours');
  });

  it('wizyta nie może przejść przez przerwę między oknami, ale przez styk okien tak', () => {
    const split = [range(hm(9), hm(12)), range(hm(15), hm(19))];
    expect(place('online', solo(60), hm(11, 30), [], { windows: split }).code).toBe(
      'outside_hours',
    );
    const touching = [range(hm(9), hm(12)), range(hm(12), hm(15))];
    expect(place('online', solo(60), hm(11, 30), [], { windows: touching })).toEqual(OK);
  });

  it('wykończenie po przerwie na kolor też musi zmieścić się przed zamknięciem', () => {
    expect(place('online', wpw(30, 45, 30), hm(15, 15))).toEqual(OK); // koniec 17:00
    expect(place('online', wpw(30, 45, 30), hm(15, 30)).code).toBe('outside_hours');
  });

  it('processing na końcu dnia: czas działania też musi zmieścić się w godzinach pracy', () => {
    const endsWithProcessing = { segments: [work(30), processing(45)] };
    expect(place('online', endsWithProcessing, hm(15, 45))).toEqual(OK); // działanie do 17:00
    expect(place('online', endsWithProcessing, hm(16)).code).toBe('outside_hours');
  });

  it('panel: wyjście poza godziny pracy jest ostrzeżeniem, nie odmową', () => {
    const warning = { code: 'ok', conflicts: [], warnings: [{ code: 'outside_hours' }] };
    expect(place('panel', solo(60), hm(16, 30))).toEqual(warning);
    expect(place('panel', solo(60), hm(7))).toEqual(warning);
    expect(place('panel', solo(60), hm(10), [], { windows: [] })).toEqual(warning);
    expect(place('panel', { segments: [work(30), processing(45)] }, hm(16))).toEqual(warning);
  });

  it('wizyta wychodząca poza północ jest odmową w obu trybach', () => {
    const allDay = { windows: [range(0, 1440)] };
    expect(place('online', solo(90), hm(23), [], allDay).code).toBe('outside_hours');
    expect(place('panel', solo(90), hm(23), [], allDay).code).toBe('outside_hours');
    expect(place('online', solo(60), hm(23), [], allDay)).toEqual(OK);
  });
});

describe('checkPlacement — blokada (block)', () => {
  it('online: blokada koliduje', () => {
    const result = place('online', solo(30), hm(12), BLOCK);
    expect(result.code).toBe('collision');
    expect(result.conflicts).toEqual(BLOCK);
    expect(place('online', solo(30), hm(12, 15), BLOCK).code).toBe('collision');
    expect(place('online', solo(30), hm(11, 30), BLOCK)).toEqual(OK);
    expect(place('online', solo(30), hm(12, 30), BLOCK)).toEqual(OK);
  });

  it('panel: blokada nie blokuje, ale jest ostrzeżeniem z ref blokady (TYMCZASOWE)', () => {
    expect(place('panel', solo(30), hm(12), BLOCK)).toEqual({
      code: 'ok',
      conflicts: [],
      warnings: [
        { code: 'overlaps_block', kind: 'block', ref: 'blk', startMin: hm(12), endMin: hm(12, 30) },
      ],
    });
  });

  it('panel: ostrzeżenie o blokadzie także wtedy, gdy na blokadę wypada czas działania wpisu', () => {
    // 11:15–11:45 praca, 11:45–12:30 działanie, 12:30–13:00 praca
    const result = place('panel', wpw(30, 45, 30), hm(11, 15), BLOCK);
    expect(result.code).toBe('ok');
    expect(result.warnings.map((w) => w.code)).toEqual(['overlaps_block']);
  });

  it('panel: kilka ostrzeżeń naraz', () => {
    const busy = [...COLOR, ...BLOCK];
    const result = place('panel', solo(30), hm(9, 30), busy, { windows: [range(hm(10), hm(17))] });
    expect(result.warnings.map((w) => w.code)).toEqual(['outside_hours', 'in_processing']);
  });
});

describe('checkPlacement — siatka', () => {
  it('początek poza siatką jest odrzucany w obu trybach', () => {
    expect(place('online', solo(30), hm(9, 10)).code).toBe('off_grid');
    expect(place('panel', solo(30), hm(9, 10)).code).toBe('off_grid');
    expect(place('online', solo(30), hm(9, 15))).toEqual(OK);
  });

  it('siatka pochodzi z ustawień salonu i liczy się od północy', () => {
    expect(place('online', solo(30), hm(9, 15), [], { stepMin: 30 }).code).toBe('off_grid');
    expect(place('online', solo(30), hm(9, 30), [], { stepMin: 30 })).toEqual(OK);
    // okno od 9:10 nie przesuwa siatki
    const windows = [range(hm(9, 10), hm(17))];
    expect(place('online', solo(30), hm(9, 10), [], { windows }).code).toBe('off_grid');
    expect(place('online', solo(30), hm(9, 15), [], { windows })).toEqual(OK);
  });

  it('siatka jest sprawdzana przed godzinami pracy i zajętością', () => {
    expect(place('online', solo(30), hm(7, 5), COLOR).code).toBe('off_grid');
  });

  it('zły krok siatki i nieznany tryb to błąd wywołania', () => {
    expect(() => place('online', solo(30), hm(9), [], { stepMin: 0 })).toThrow(RangeError);
    expect(() => place('online', solo(30), hm(9), [], { stepMin: 7.5 })).toThrow(RangeError);
    expect(() => place('admin' as CollisionMode, solo(30), hm(9))).toThrow(RangeError);
  });
});

describe('checkPlacement — dane zajętości', () => {
  it('wpis bez kind jest traktowany jak work (najostrożniej)', () => {
    const plan = planVisit(solo(30), 0, hm(10));
    const busy = [range(hm(10), hm(11))];
    for (const mode of ['online', 'panel'] as const) {
      const result = checkPlacement({ plan, windows: DAY, busy, mode, stepMin: 15 });
      expect(result.code).toBe('collision');
      expect(result.conflicts).toEqual([
        { startMin: hm(10), endMin: hm(11), kind: 'work', ref: '' },
      ]);
    }
  });

  it('wpisy odwrócone, puste i nieliczbowe niczego nie zajmują', () => {
    const busy = [range(hm(11), hm(10)), range(hm(10), hm(10)), range(Number.NaN, hm(12))];
    expect(
      checkPlacement({
        plan: planVisit(solo(60), 0, hm(10)),
        windows: DAY,
        busy,
        mode: 'online',
        stepMin: 15,
      }),
    ).toEqual(OK);
  });

  it('brak listy busy = dzień bez zajętości; wejście nie jest zmieniane', () => {
    const plan = planVisit(wpw(30, 45, 30), 15, hm(9));
    expect(checkPlacement({ plan, windows: DAY, mode: 'online', stepMin: 15 })).toEqual(OK);
    const input = clone({ plan, windows: DAY, busy: [...ANALYSIS, ...BLOCK], stepMin: 15 });
    const copy = clone(input);
    checkPlacement({ ...input, mode: 'panel' });
    expect(input).toEqual(copy);
  });
});
