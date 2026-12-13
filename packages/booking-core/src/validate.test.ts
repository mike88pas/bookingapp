import { describe, expect, it } from 'vitest';
import { clone, hm, range } from './testing';
import {
  hasErrors,
  validateAvailabilityException,
  validateService,
  validateWeeklyAvailability,
} from './validate';

// Dokumenty „prosto z bazy" — celowo luźno typowane, żeby dało się je psuć.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Doc = any;
type Case = [name: string, mutate: (doc: Doc) => void, path: string, code: string];

const SERVICE = {
  id: 'koloryzacja',
  name: 'Koloryzacja całościowa',
  description: '',
  categoryId: 'koloryzacje',
  order: 1,
  active: true,
  staffIds: ['kinga'],
  bookingMode: 'instant',
  bufferAfterMin: 15,
  variants: [
    {
      id: 'short',
      label: 'Krótkie — do brody',
      segments: [
        { kind: 'work', durationMin: 30 },
        { kind: 'processing', durationMin: 45 },
        { kind: 'work', durationMin: 30 },
      ],
      priceGr: null,
      priceType: 'from',
    },
    {
      id: 'long',
      label: 'Długie — za ramiona',
      segments: [{ kind: 'work', durationMin: 90 }],
      priceGr: 25000,
      priceType: 'fixed',
    },
  ],
};

function broken(mutate: (doc: Doc) => void): Doc {
  const doc: Doc = clone(SERVICE);
  mutate(doc);
  return doc;
}

const err = (path: string, code: string) => ({ path, code, severity: 'error' });

const SEG0 = 'variants[0].segments[0].durationMin';

describe('validateService — poprawne dokumenty', () => {
  it('poprawna usługa instant nie ma uwag', () => {
    expect(validateService(SERVICE)).toEqual([]);
  });

  it('usługa request może nie mieć wariantów', () => {
    const doc = broken((d) => {
      d.bookingMode = 'request';
      d.variants = [];
    });
    expect(validateService(doc)).toEqual([]);
  });

  it('cena 0 i bufor 0 są poprawne; pola spoza silnika nie są sprawdzane', () => {
    const doc = broken((d) => {
      d.variants[1].priceGr = 0;
      d.bufferAfterMin = 0;
      delete d.description;
      d.preVisitNote = 'bez makijażu';
    });
    expect(validateService(doc)).toEqual([]);
  });

  it('wizyta trwająca dokładnie dobę jest jeszcze poprawna', () => {
    const doc = broken((d) => {
      d.variants[1].segments[0].durationMin = 1440;
    });
    expect(validateService(doc)).toEqual([]);
  });
});

describe('validateService — każdy błąd ma kod i ścieżkę', () => {
  const cases: Case[] = [
    ['puste staffIds', (d) => (d.staffIds = []), 'staffIds', 'staff_ids_empty'],
    ['brak staffIds', (d) => delete d.staffIds, 'staffIds', 'staff_ids_empty'],
    ['staffIds nie jest listą', (d) => (d.staffIds = 'kinga'), 'staffIds', 'staff_ids_empty'],
    ['pusty identyfikator osoby', (d) => (d.staffIds = ['kinga', '']), 'staffIds[1]', 'staff_id_invalid'],
    ['identyfikator osoby nie jest napisem', (d) => (d.staffIds = [7]), 'staffIds[0]', 'staff_id_invalid'],
    ['powtórzona osoba', (d) => (d.staffIds = ['kinga', 'kinga']), 'staffIds[1]', 'staff_id_duplicate'],
    ['nieznany bookingMode', (d) => (d.bookingMode = 'auto'), 'bookingMode', 'booking_mode_unknown'],
    ['brak bookingMode', (d) => delete d.bookingMode, 'bookingMode', 'booking_mode_unknown'],
    ['variants nie jest listą', (d) => (d.variants = { short: {} }), 'variants', 'variants_not_array'],
    ['brak variants', (d) => delete d.variants, 'variants', 'variants_not_array'],
    ['instant bez wariantu', (d) => (d.variants = []), 'variants', 'variants_missing'],
    ['wariant nie jest obiektem', (d) => (d.variants[1] = 'long'), 'variants[1]', 'variant_invalid'],
    ['wariant bez id', (d) => delete d.variants[0].id, 'variants[0].id', 'variant_id_invalid'],
    ['wariant z pustym id', (d) => (d.variants[0].id = ' '), 'variants[0].id', 'variant_id_invalid'],
    ['zduplikowane variant.id', (d) => (d.variants[1].id = 'short'), 'variants[1].id', 'variant_id_duplicate'],
    ['wariant bez etykiety', (d) => (d.variants[0].label = ''), 'variants[0].label', 'variant_label_invalid'],
    ['wariant bez segmentu', (d) => (d.variants[1].segments = []), 'variants[1].segments', 'segments_empty'],
    ['wariant bez pola segments', (d) => delete d.variants[1].segments, 'variants[1].segments', 'segments_empty'],
    ['segment nie jest obiektem', (d) => (d.variants[0].segments[1] = 45), 'variants[0].segments[1]', 'segment_invalid'],
    ['nieznany kind', (d) => (d.variants[0].segments[1].kind = 'break'), 'variants[0].segments[1].kind', 'segment_kind_unknown'],
    ['segment o długości 0', (d) => (d.variants[0].segments[0].durationMin = 0), SEG0, 'segment_duration_invalid'],
    ['segment o długości ujemnej', (d) => (d.variants[0].segments[0].durationMin = -30), SEG0, 'segment_duration_invalid'],
    ['segment o długości ułamkowej', (d) => (d.variants[0].segments[0].durationMin = 22.5), SEG0, 'segment_duration_invalid'],
    ['długość segmentu jako napis', (d) => (d.variants[0].segments[0].durationMin = '30'), SEG0, 'segment_duration_invalid'],
    ['długość segmentu NaN', (d) => (d.variants[0].segments[0].durationMin = Number.NaN), SEG0, 'segment_duration_invalid'],
    ['segment poza siatką 15 min', (d) => (d.variants[0].segments[0].durationMin = 40), SEG0, 'segment_duration_off_grid'],
    [
      'wizyta dłuższa niż doba',
      (d) =>
        (d.variants[1].segments = [
          { kind: 'work', durationMin: 720 },
          { kind: 'work', durationMin: 735 },
        ]),
      'variants[1].segments',
      'visit_too_long',
    ],
    ['cena ujemna', (d) => (d.variants[1].priceGr = -1), 'variants[1].priceGr', 'price_invalid'],
    ['cena niecałkowita', (d) => (d.variants[1].priceGr = 199.99), 'variants[1].priceGr', 'price_invalid'],
    ['cena jako napis', (d) => (d.variants[1].priceGr = '250'), 'variants[1].priceGr', 'price_invalid'],
    ['brak pola ceny (undefined to nie null)', (d) => delete d.variants[1].priceGr, 'variants[1].priceGr', 'price_invalid'],
    ['nieznany priceType', (d) => (d.variants[0].priceType = 'approx'), 'variants[0].priceType', 'price_type_unknown'],
    ['bufor ujemny', (d) => (d.bufferAfterMin = -15), 'bufferAfterMin', 'buffer_invalid'],
    ['bufor niecałkowity', (d) => (d.bufferAfterMin = 7.5), 'bufferAfterMin', 'buffer_invalid'],
    ['brak buforu', (d) => delete d.bufferAfterMin, 'bufferAfterMin', 'buffer_invalid'],
    ['bufor poza siatką', (d) => (d.bufferAfterMin = 10), 'bufferAfterMin', 'buffer_off_grid'],
  ];

  it.each(cases)('%s', (_name, mutate, path, code) => {
    const issues = validateService(broken(mutate));
    expect(issues).toEqual([err(path, code)]);
    expect(hasErrors(issues)).toBe(true);
  });

  it.each([null, undefined, 'usługa', 42, []])('dokument, który nie jest obiektem: %j', (doc) => {
    expect(validateService(doc)).toEqual([err('', 'not_an_object')]);
  });

  it('usługa request z wariantami: warianty są sprawdzane tak samo', () => {
    const doc = broken((d) => {
      d.bookingMode = 'request';
      d.variants[0].segments[0].durationMin = 0;
    });
    expect(validateService(doc)).toEqual([err(SEG0, 'segment_duration_invalid')]);
  });

  it('zgłasza wszystkie błędy naraz', () => {
    const doc = broken((d) => {
      d.staffIds = [];
      d.bufferAfterMin = -5;
      d.variants[0].segments[1].kind = 'pause';
      d.variants[1].priceGr = 1.5;
    });
    expect(validateService(doc).map((i) => i.code)).toEqual([
      'staff_ids_empty',
      'buffer_invalid',
      'segment_kind_unknown',
      'price_invalid',
    ]);
  });

  it('krok siatki pochodzi z ustawień salonu', () => {
    // przy kroku 10 min: 45 min działania i bufor 15 min są poza siatką
    expect(validateService(SERVICE, { slotStepMin: 10 }).map((i) => i.code)).toEqual([
      'buffer_off_grid',
      'segment_duration_off_grid',
    ]);
    expect(validateService(SERVICE, { slotStepMin: 5 })).toEqual([]);
    expect(() => validateService(SERVICE, { slotStepMin: 0 })).toThrow(RangeError);
  });
});

describe('validateService — ostrzeżenia', () => {
  it('processing krótszy niż 30 min to ostrzeżenie, nie błąd (reguła dla danych)', () => {
    const doc = broken((d) => {
      d.variants[0].segments[1].durationMin = 15;
    });
    const issues = validateService(doc);
    expect(issues).toEqual([
      {
        path: 'variants[0].segments[1].durationMin',
        code: 'processing_shorter_than_30',
        severity: 'warning',
      },
    ]);
    expect(hasErrors(issues)).toBe(false);
  });

  it('processing 30 min i krótki segment work nie dają ostrzeżenia', () => {
    const doc = broken((d) => {
      d.variants[0].segments[1].durationMin = 30;
      d.variants[0].segments[0].durationMin = 15;
    });
    expect(validateService(doc)).toEqual([]);
  });
});

// ------------------------------------------------------------

const WEEK = {
  days: {
    mon: [range(hm(9), hm(12)), range(hm(15), hm(19))],
    tue: [range(hm(9), hm(17))],
    wed: [],
    thu: [range(0, 1440)],
    fri: [range(hm(9), hm(12)), range(hm(12), hm(17))], // styk jest dozwolony
    sat: [],
    sun: [],
  },
};

function brokenWeek(mutate: (doc: Doc) => void): Doc {
  const doc: Doc = clone(WEEK);
  mutate(doc);
  return doc;
}

describe('validateWeeklyAvailability', () => {
  it('poprawny grafik (dwa okna, dzień wolny, cała doba, okna stykające się) nie ma uwag', () => {
    expect(validateWeeklyAvailability(WEEK)).toEqual([]);
  });

  it('brak wpisu dla dnia tygodnia = dzień wolny, nie błąd', () => {
    expect(validateWeeklyAvailability(brokenWeek((d) => delete d.days.sun))).toEqual([]);
  });

  const cases: Case[] = [
    ['brak days', (d) => delete d.days, 'days', 'days_missing'],
    ['days jako lista', (d) => (d.days = []), 'days', 'days_missing'],
    ['nieznany dzień tygodnia', (d) => (d.days.monday = []), 'days.monday', 'day_unknown'],
    ['dzień nie jest listą', (d) => (d.days.tue = range(540, 1020)), 'days.tue', 'ranges_not_array'],
    ['dzień null', (d) => (d.days.tue = null), 'days.tue', 'ranges_not_array'],
    ['przedział nie jest obiektem', (d) => (d.days.tue = ['9-17']), 'days.tue[0]', 'range_invalid'],
    ['przedział bez końca', (d) => (d.days.tue = [{ startMin: 540 }]), 'days.tue[0]', 'range_invalid'],
    ['minuty ułamkowe', (d) => (d.days.tue = [range(540.5, 1020)]), 'days.tue[0]', 'range_invalid'],
    ['minuty jako napis', (d) => (d.days.tue = [{ startMin: '540', endMin: 1020 }]), 'days.tue[0]', 'range_invalid'],
    ['początek ujemny', (d) => (d.days.tue = [range(-60, 600)]), 'days.tue[0]', 'range_out_of_bounds'],
    ['koniec po 1440', (d) => (d.days.tue = [range(1200, 1500)]), 'days.tue[0]', 'range_out_of_bounds'],
    ['początek po końcu', (d) => (d.days.tue = [range(1020, 540)]), 'days.tue[0]', 'range_empty'],
    ['początek równy końcowi', (d) => (d.days.tue = [range(540, 540)]), 'days.tue[0]', 'range_empty'],
    ['nakładające się przedziały', (d) => (d.days.mon = [range(540, 780), range(720, 1020)]), 'days.mon[1]', 'range_overlap'],
    ['nakładanie niezależne od kolejności', (d) => (d.days.mon = [range(720, 1020), range(540, 780)]), 'days.mon[0]', 'range_overlap'],
    ['przedział zawarty w innym', (d) => (d.days.mon = [range(540, 1020), range(600, 660)]), 'days.mon[1]', 'range_overlap'],
  ];

  it.each(cases)('%s', (_name, mutate, path, code) => {
    expect(validateWeeklyAvailability(brokenWeek(mutate))).toEqual([err(path, code)]);
  });

  it.each([null, undefined, 'grafik', []])('dokument, który nie jest obiektem: %j', (doc) => {
    expect(validateWeeklyAvailability(doc)).toEqual([err('', 'not_an_object')]);
  });

  it('przedział jednocześnie poza zakresem i odwrócony zgłasza oba błędy', () => {
    const doc = brokenWeek((d) => (d.days.tue = [range(1500, 1450)]));
    expect(validateWeeklyAvailability(doc).map((i) => i.code)).toEqual([
      'range_out_of_bounds',
      'range_empty',
    ]);
  });
});

describe('validateAvailabilityException', () => {
  const CUSTOM = { date: '2027-01-15', type: 'custom', ranges: [range(hm(12), hm(15))] };

  it('poprawne wyjątki closed i custom nie mają uwag', () => {
    expect(validateAvailabilityException({ date: '2027-01-15', type: 'closed' })).toEqual([]);
    expect(validateAvailabilityException(CUSTOM)).toEqual([]);
    expect(validateAvailabilityException(CUSTOM, { expectedDate: '2027-01-15' })).toEqual([]);
  });

  const cases: [name: string, doc: Doc, path: string, code: string][] = [
    ['brak daty', { type: 'closed' }, 'date', 'date_invalid'],
    ['data w złym formacie', { date: '15.01.2027', type: 'closed' }, 'date', 'date_invalid'],
    ['data, której nie ma w kalendarzu', { date: '2027-02-30', type: 'closed' }, 'date', 'date_invalid'],
    ['nieznany type', { date: '2027-01-15', type: 'open' }, 'type', 'type_unknown'],
    ['brak type', { date: '2027-01-15' }, 'type', 'type_unknown'],
    ['custom bez ranges', { date: '2027-01-15', type: 'custom' }, 'ranges', 'custom_without_ranges'],
    ['custom z pustą listą', { date: '2027-01-15', type: 'custom', ranges: [] }, 'ranges', 'custom_without_ranges'],
    ['custom z ranges, które nie są listą', { ...CUSTOM, ranges: range(540, 600) }, 'ranges', 'custom_without_ranges'],
    ['custom z odwróconym przedziałem', { ...CUSTOM, ranges: [range(900, 720)] }, 'ranges[0]', 'range_empty'],
    ['custom z przedziałem poza dobą', { ...CUSTOM, ranges: [range(900, 1441)] }, 'ranges[0]', 'range_out_of_bounds'],
    ['custom z zepsutym przedziałem', { ...CUSTOM, ranges: [{ startMin: 900 }] }, 'ranges[0]', 'range_invalid'],
    ['custom z nakładaniem', { ...CUSTOM, ranges: [range(540, 720), range(700, 900)] }, 'ranges[1]', 'range_overlap'],
  ];

  it.each(cases)('%s', (_name, doc, path, code) => {
    expect(validateAvailabilityException(doc)).toEqual([err(path, code)]);
  });

  it('data inna niż w ścieżce dokumentu', () => {
    expect(validateAvailabilityException(CUSTOM, { expectedDate: '2027-01-16' })).toEqual([
      err('date', 'date_mismatch'),
    ]);
  });

  it('closed z przypadkowym polem ranges jest poprawny (ranges jest ignorowane)', () => {
    expect(
      validateAvailabilityException({ date: '2027-01-15', type: 'closed', ranges: 'x' }),
    ).toEqual([]);
  });

  it.each([null, undefined, 'closed', []])('dokument, który nie jest obiektem: %j', (doc) => {
    expect(validateAvailabilityException(doc)).toEqual([err('', 'not_an_object')]);
  });
});
