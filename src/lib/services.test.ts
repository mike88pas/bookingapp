import { describe, expect, it } from 'vitest';
import type { Model } from '@bookingapp/shared-types';
import {
  categoryPerformer,
  consultationFor,
  formatAmount,
  formatDuration,
  groupServicesByCategory,
  hasFromPriceService,
  hasServiceWithoutPrice,
  isBookableOnline,
  isFreePrice,
  isFromPrice,
  serviceDurationLabel,
  servicePriceLabel,
  variantDurationMin,
  variantPriceLabel,
} from './services';

const ts = {} as Model.FirestoreTimestamp;

function variant(
  id: string,
  durations: number[],
  priceGr: number | null = null,
  priceType: Model.PriceType = 'fixed'
): Model.ServiceVariant {
  return {
    id,
    label: id,
    segments: durations.map((durationMin, i) => ({
      kind: i % 2 === 0 ? 'work' : 'processing',
      durationMin,
    })),
    priceGr,
    priceType,
  };
}

function service(overrides: Partial<Model.Service>): Model.Service {
  return {
    id: 's',
    name: 'Usługa',
    description: '',
    categoryId: 'c1',
    order: 1,
    active: true,
    staffIds: ['a'],
    bookingMode: 'instant',
    variants: [variant('default', [60])],
    bufferAfterMin: 0,
    updatedAt: ts,
    ...overrides,
  };
}

describe('czas usługi', () => {
  it('sumuje segmenty wariantu razem z czasem działania', () => {
    expect(variantDurationMin(variant('v', [30, 45, 30]))).toBe(105);
  });

  it('formatuje minuty po polsku', () => {
    expect(formatDuration(15)).toBe('15 min');
    expect(formatDuration(60)).toBe('1 godz.');
    expect(formatDuration(105)).toBe('1 godz. 45 min');
  });

  it('pokazuje jeden czas przy jednym wariancie', () => {
    expect(serviceDurationLabel(service({}))).toBe('1 godz.');
  });

  it('pokazuje „od" z najkrótszym czasem, gdy warianty trwają różnie', () => {
    const s = service({
      variants: [variant('short', [45]), variant('medium', [60]), variant('long', [75])],
    });
    expect(serviceDurationLabel(s)).toBe('od 45 min');
  });

  it('nie powtarza czasu, gdy warianty trwają tyle samo', () => {
    const s = service({ variants: [variant('a', [90]), variant('b', [90])] });
    expect(serviceDurationLabel(s)).toBe('1 godz. 30 min');
  });

  it('nie podaje czasu usługi bez wariantów (na zapytanie)', () => {
    expect(serviceDurationLabel(service({ bookingMode: 'request', variants: [] }))).toBeNull();
  });
});

describe('cena usługi', () => {
  it('formatuje grosze', () => {
    expect(formatAmount(18000)).toBe('180 zł');
    expect(formatAmount(18050)).toBe('180,50 zł');
    expect(formatAmount(7005)).toBe('70,05 zł');
  });

  it('brak kwoty to cena ustalana w salonie, także przy typie „od"', () => {
    expect(variantPriceLabel(variant('v', [60], null, 'fixed'))).toBe('cena ustalana w salonie');
    expect(variantPriceLabel(variant('v', [60], null, 'from'))).toBe('cena ustalana w salonie');
  });

  it('typ „od" dostaje przedrostek', () => {
    expect(variantPriceLabel(variant('v', [60], 12000, 'from'))).toBe('od 120 zł');
    expect(variantPriceLabel(variant('v', [60], 12000, 'fixed'))).toBe('120 zł');
  });

  it('przy różnych kwotach wariantów pokazuje najniższą jako „od"', () => {
    const s = service({
      variants: [variant('a', [45], 15000), variant('b', [60], 12000), variant('c', [75], 20000)],
    });
    expect(servicePriceLabel(s)).toBe('od 120 zł');
  });

  it('przy częściowo nieznanych kwotach też pokazuje „od"', () => {
    const s = service({ variants: [variant('a', [45], 15000), variant('b', [60], null)] });
    expect(servicePriceLabel(s)).toBe('od 150 zł');
  });

  it('przy samych nieznanych kwotach w wierszu nie ma nic o cenie', () => {
    const s = service({
      variants: [variant('a', [45], null, 'from'), variant('b', [60], null, 'from')],
    });
    expect(servicePriceLabel(s)).toBeNull();
    expect(servicePriceLabel(service({}))).toBeNull();
  });

  it('jedna kwota typu „od" dostaje przedrostek', () => {
    expect(
      servicePriceLabel(service({ variants: [variant('d', [60], 18000, 'from')] }))
    ).toBe('od 180 zł');
  });

  it('zdanie o cenie w salonie pojawia się tylko przy usłudze online bez kwoty', () => {
    const priced = service({ id: 'p', variants: [variant('d', [60], 18000)] });
    const unpriced = service({ id: 'u' });
    const request = service({ id: 'r', bookingMode: 'request', variants: [] });
    expect(hasServiceWithoutPrice([priced, request])).toBe(false);
    expect(hasServiceWithoutPrice([priced, unpriced])).toBe(true);
    expect(hasServiceWithoutPrice([{ ...unpriced, active: false }])).toBe(false);
  });

  it('dopisek o cenie „od" tylko przy podanej kwocie', () => {
    expect(isFromPrice(variant('v', [60], 12000, 'from'))).toBe(true);
    expect(isFromPrice(variant('v', [60], 12000, 'fixed'))).toBe(false);
    expect(isFromPrice(variant('v', [60], null, 'from'))).toBe(false);
  });

  it('jedna stała kwota bez przedrostka', () => {
    expect(servicePriceLabel(service({ variants: [variant('d', [60], 18000)] }))).toBe('180 zł');
  });

  it('usługa bez wariantów nie ma ceny do pokazania', () => {
    expect(servicePriceLabel(service({ bookingMode: 'request', variants: [] }))).toBeNull();
  });
});

describe('rezerwowalność', () => {
  it('usługa na zapytanie nie jest rezerwowana online', () => {
    expect(isBookableOnline(service({ bookingMode: 'request', variants: [] }))).toBe(false);
  });

  it('usługa instant bez poprawnego wariantu nie jest rezerwowana online', () => {
    expect(isBookableOnline(service({ variants: [] }))).toBe(false);
    expect(isBookableOnline(service({ variants: [variant('pusty', [])] }))).toBe(false);
    expect(isBookableOnline(service({}))).toBe(true);
  });
});

describe('grupowanie w kategorie', () => {
  const categories: Model.ServiceCategory[] = [
    { id: 'c2', name: 'Koloryzacje', order: 2, active: true },
    { id: 'c1', name: 'Strzyżenia', order: 1, active: true },
    { id: 'c3', name: 'Wyłączona', order: 3, active: false },
    { id: 'c4', name: 'Pusta', order: 4, active: true },
  ];

  it('układa kategorie i usługi według pola order, pomija puste i wyłączone', () => {
    const groups = groupServicesByCategory(categories, [
      service({ id: 'b', categoryId: 'c1', order: 2 }),
      service({ id: 'k', categoryId: 'c2', order: 1 }),
      service({ id: 'a', categoryId: 'c1', order: 1 }),
      service({ id: 'ukryta', categoryId: 'c3', order: 1 }),
      service({ id: 'nieaktywna', categoryId: 'c1', order: 0, active: false }),
    ]);
    expect(groups.map((g) => g.category?.name)).toEqual(['Strzyżenia', 'Koloryzacje']);
    expect(groups[0].services.map((s) => s.id)).toEqual(['a', 'b']);
    expect(groups[1].services.map((s) => s.id)).toEqual(['k']);
  });

  it('usługę z nieistniejącą kategorią pokazuje w grupie końcowej', () => {
    const groups = groupServicesByCategory(categories, [
      service({ id: 'a', categoryId: 'c1' }),
      service({ id: 'sierota', categoryId: 'brak' }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[1].category).toBeNull();
    expect(groups[1].services.map((s) => s.id)).toEqual(['sierota']);
  });
});

describe('osoba wykonująca kategorię', () => {
  const person = (id: string): Model.Staff => ({
    id,
    displayName: id,
    roleLabel: '',
    order: 1,
    active: true,
  });
  const staff = [person('kinga'), person('aga')];

  it('zwraca osobę, gdy wszystkie usługi kategorii robi ta sama', () => {
    const services = [service({ id: 'a', staffIds: ['kinga'] }), service({ id: 'b', staffIds: ['kinga'] })];
    expect(categoryPerformer(services, staff)?.id).toBe('kinga');
  });

  it('zwraca null przy różnych osobach albo usłudze dla dwóch osób', () => {
    expect(
      categoryPerformer(
        [service({ id: 'a', staffIds: ['kinga'] }), service({ id: 'b', staffIds: ['aga'] })],
        staff
      )
    ).toBeNull();
    expect(
      categoryPerformer([service({ id: 'a', staffIds: ['kinga', 'aga'] })], staff)
    ).toBeNull();
  });

  it('zwraca null, gdy osoby nie ma wśród aktywnych albo kategoria jest pusta', () => {
    expect(categoryPerformer([service({ staffIds: ['ola'] })], staff)).toBeNull();
    expect(categoryPerformer([], staff)).toBeNull();
  });
});

describe('odesłanie do konsultacji', () => {
  const korekta = service({ id: 'korekta', bookingMode: 'request', variants: [], categoryId: 'kolor' });
  const konsKolor = service({ id: 'kons-kolor', name: 'Konsultacja koloru', categoryId: 'kolor', order: 9 });
  const konsStyl = service({ id: 'kons-styl', name: 'Konsultacja stylu', categoryId: 'styl' });

  it('bez pola: znajduje konsultację z tej samej kategorii po nazwie', () => {
    const found = consultationFor(korekta, [
      korekta,
      service({ id: 'farbowanie', name: 'Farbowanie odrostu', categoryId: 'kolor' }),
      konsStyl,
      konsKolor,
    ]);
    expect(found?.id).toBe('kons-kolor');
  });

  it('bez pola: zwraca null, gdy w kategorii nie ma konsultacji rezerwowanej online', () => {
    expect(
      consultationFor(korekta, [
        korekta,
        service({ id: 'kons', name: 'Konsultacja koloru', categoryId: 'kolor', bookingMode: 'request', variants: [] }),
      ])
    ).toBeNull();
  });

  it('pole consultationServiceId ma pierwszeństwo przed heurystyką', () => {
    const withField = { ...korekta, consultationServiceId: 'kons-styl' } as Model.Service;
    expect(consultationFor(withField, [withField, konsKolor, konsStyl])?.id).toBe('kons-styl');
  });

  it('pole wskazujące usługę nieistniejącą, wyłączoną albo nierezerwowaną online daje null, bez zgadywania', () => {
    const missing = { ...korekta, consultationServiceId: 'brak' } as Model.Service;
    expect(consultationFor(missing, [missing, konsKolor])).toBeNull();

    const inactive = { ...korekta, consultationServiceId: 'kons-styl' } as Model.Service;
    expect(
      consultationFor(inactive, [inactive, konsKolor, { ...konsStyl, active: false }])
    ).toBeNull();

    const self = { ...korekta, consultationServiceId: 'korekta' } as Model.Service;
    expect(consultationFor(self, [self, konsKolor])).toBeNull();
  });

  it('puste pole (null) oznacza brak wskazania i wraca do heurystyki', () => {
    const empty = { ...korekta, consultationServiceId: null } as unknown as Model.Service;
    expect(consultationFor(empty, [empty, konsKolor])?.id).toBe('kons-kolor');
  });
});

describe('cennik salonu: ceny stałe, „od" i usługi bezpłatne', () => {
  const free = service({ id: 'konsultacja', variants: [variant('d', [10], 0)] });
  const fixed = service({ id: 'strzyzenie', variants: [variant('d', [45], 10000)] });
  const from = service({ id: 'koloryzacja', variants: [variant('d', [90], 18000, 'from')] });

  it('kwota zero to „Bezpłatnie" — nigdy „0 zł" ani cena ustalana w salonie', () => {
    expect(variantPriceLabel(variant('v', [10], 0, 'fixed'))).toBe('Bezpłatnie');
    expect(variantPriceLabel(variant('v', [10], 0, 'from'))).toBe('Bezpłatnie');
    expect(servicePriceLabel(free)).toBe('Bezpłatnie');
    expect(isFreePrice({ priceGr: 0 })).toBe(true);
    expect(isFreePrice({ priceGr: null })).toBe(false);
    expect(isFreePrice({ priceGr: 100 })).toBe(false);
  });

  it('usługa bezpłatna nie jest ceną „od" ani usługą bez ceny', () => {
    expect(isFromPrice(variant('v', [10], 0, 'from'))).toBe(false);
    expect(hasServiceWithoutPrice([free, fixed, from])).toBe(false);
  });

  it('ceny z cennika: stała i „od", kwoty z groszy', () => {
    expect(servicePriceLabel(fixed)).toBe('100 zł');
    expect(servicePriceLabel(from)).toBe('od 180 zł');
    expect(
      servicePriceLabel(service({ variants: [variant('d', [210], 100000, 'from')] }))
    ).toBe('od 1000 zł');
  });

  it('objaśnienie cen „od" tylko wtedy, gdy jakaś usługa online ma cenę „od"', () => {
    expect(hasFromPriceService([free, fixed])).toBe(false);
    expect(hasFromPriceService([free, fixed, from])).toBe(true);
    expect(hasFromPriceService([{ ...from, active: false }])).toBe(false);
    expect(hasFromPriceService([{ ...from, bookingMode: 'request' }])).toBe(false);
    expect(hasFromPriceService([service({ id: 'bez-ceny' })])).toBe(false);
    // Różne kwoty wariantów też dają „od" w katalogu.
    expect(
      hasFromPriceService([
        service({ variants: [variant('a', [45], 15000), variant('b', [60], 12000)] }),
      ])
    ).toBe(true);
  });

  it('czasy z cennika: 10 min, 1 godz. 20 min, 6 godz. 30 min', () => {
    expect(formatDuration(10)).toBe('10 min');
    expect(formatDuration(80)).toBe('1 godz. 20 min');
    expect(formatDuration(390)).toBe('6 godz. 30 min');
    expect(formatDuration(210)).toBe('3 godz. 30 min');
    expect(serviceDurationLabel(service({ variants: [variant('d', [390], 80000)] }))).toBe(
      '6 godz. 30 min'
    );
  });
});
