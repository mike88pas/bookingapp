import { describe, expect, it } from 'vitest';
import type { Model } from '@bookingapp/shared-types';
import {
  findConsultationFor,
  formatAmount,
  formatDuration,
  groupServicesByCategory,
  isBookableOnline,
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

  it('pokazuje zakres, gdy warianty trwają różnie', () => {
    const s = service({
      variants: [variant('short', [45]), variant('medium', [60]), variant('long', [75])],
    });
    expect(serviceDurationLabel(s)).toBe('45 min – 1 godz. 15 min');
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

  it('przy samych nieznanych kwotach: cena ustalana w salonie', () => {
    const s = service({
      variants: [variant('a', [45], null, 'from'), variant('b', [60], null, 'from')],
    });
    expect(servicePriceLabel(s)).toBe('cena ustalana w salonie');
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

describe('odesłanie do konsultacji', () => {
  const korekta = service({ id: 'korekta', bookingMode: 'request', variants: [], categoryId: 'kolor' });

  it('znajduje konsultację z tej samej kategorii', () => {
    const found = findConsultationFor(korekta, [
      korekta,
      service({ id: 'farbowanie', name: 'Farbowanie odrostu', categoryId: 'kolor' }),
      service({ id: 'kons-styl', name: 'Konsultacja stylu', categoryId: 'styl' }),
      service({ id: 'kons-kolor', name: 'Konsultacja koloru', categoryId: 'kolor', order: 9 }),
    ]);
    expect(found?.id).toBe('kons-kolor');
  });

  it('zwraca null, gdy w kategorii nie ma konsultacji rezerwowanej online', () => {
    expect(
      findConsultationFor(korekta, [
        korekta,
        service({ id: 'kons', name: 'Konsultacja koloru', categoryId: 'kolor', bookingMode: 'request', variants: [] }),
      ])
    ).toBeNull();
  });
});
