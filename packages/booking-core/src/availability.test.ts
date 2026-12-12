import { describe, expect, it } from 'vitest';
import type { Model } from '@bookingapp/shared-types';
import { freeRanges, workWindowsForDate } from './availability';
import { hm, range, WEEKLY } from './testing';

describe('workWindowsForDate', () => {
  it('bierze godziny z dnia tygodnia wynikającego z daty', () => {
    expect(workWindowsForDate('2027-01-15', WEEKLY)).toEqual([range(hm(9), hm(17))]); // piątek
    expect(workWindowsForDate('2027-01-16', WEEKLY)).toEqual([range(hm(9), hm(13))]); // sobota
  });

  it('dzień bez przedziałów w grafiku jest wolny', () => {
    expect(workWindowsForDate('2027-01-17', WEEKLY)).toEqual([]); // niedziela
  });

  it('brak grafiku (brak dokumentu) = brak okien', () => {
    expect(workWindowsForDate('2027-01-15', null)).toEqual([]);
    expect(workWindowsForDate('2027-01-15', undefined)).toEqual([]);
  });

  it('grafik bez wpisu dla dnia tygodnia nie wywraca silnika', () => {
    const broken = { days: { mon: [range(540, 600)] } } as unknown as Model.WeeklyAvailability;
    expect(workWindowsForDate('2027-01-15', broken)).toEqual([]);
  });

  it('wyjątek closed zamyka dzień roboczy', () => {
    expect(
      workWindowsForDate('2027-01-15', WEEKLY, [{ date: '2027-01-15', type: 'closed' }]),
    ).toEqual([]);
  });

  it('wyjątek custom zastępuje godziny z grafiku', () => {
    expect(
      workWindowsForDate('2027-01-15', WEEKLY, [
        { date: '2027-01-15', type: 'custom', ranges: [range(hm(12), hm(20))] },
      ]),
    ).toEqual([range(hm(12), hm(20))]);
  });

  it('wyjątek custom otwiera dzień wolny w grafiku', () => {
    expect(
      workWindowsForDate('2027-01-17', WEEKLY, [
        { date: '2027-01-17', type: 'custom', ranges: [range(hm(10), hm(14))] },
      ]),
    ).toEqual([range(hm(10), hm(14))]);
  });

  it('wyjątek custom bez godzin albo z pustą listą zamyka dzień', () => {
    expect(
      workWindowsForDate('2027-01-15', WEEKLY, [{ date: '2027-01-15', type: 'custom' }]),
    ).toEqual([]);
    expect(
      workWindowsForDate('2027-01-15', WEEKLY, [
        { date: '2027-01-15', type: 'custom', ranges: [] },
      ]),
    ).toEqual([]);
  });

  it('wyjątki z innych dat są pomijane', () => {
    expect(
      workWindowsForDate('2027-01-15', WEEKLY, [
        { date: '2027-01-14', type: 'closed' },
        { date: '2027-01-22', type: 'closed' },
      ]),
    ).toEqual([range(hm(9), hm(17))]);
  });

  it('porządkuje godziny: sortuje, scala stykające się, zostawia przerwę', () => {
    const weekly = {
      days: {
        ...WEEKLY.days,
        fri: [range(hm(13), hm(17)), range(hm(8), hm(10)), range(hm(10), hm(12))],
      },
    };
    expect(workWindowsForDate('2027-01-15', weekly)).toEqual([
      range(hm(8), hm(12)),
      range(hm(13), hm(17)),
    ]);
  });

  it('dni zmiany czasu to zwykłe niedziele', () => {
    const weekly = { days: { ...WEEKLY.days, sun: [range(hm(10), hm(14))] } };
    expect(workWindowsForDate('2027-03-28', weekly)).toEqual([range(hm(10), hm(14))]);
    expect(workWindowsForDate('2027-10-31', weekly)).toEqual([range(hm(10), hm(14))]);
  });

  it('odrzuca złą datę, także gdy istnieje dla niej wyjątek', () => {
    expect(() => workWindowsForDate('2027-02-30', WEEKLY)).toThrow(RangeError);
    expect(() =>
      workWindowsForDate('2027-02-30', WEEKLY, [{ date: '2027-02-30', type: 'closed' }]),
    ).toThrow(RangeError);
  });
});

describe('freeRanges — okna pracy minus DayIndex.busy', () => {
  const windows = [range(hm(9), hm(17))];

  it('brak dokumentu dnia = całe okna wolne', () => {
    expect(freeRanges(windows)).toEqual(windows);
    expect(freeRanges(windows, [])).toEqual(windows);
  });

  it('przyjmuje wpisy indeksu dnia wszystkich rodzajów, także nakładające się', () => {
    const busy: Model.BusyInterval[] = [
      { startMin: hm(10), endMin: hm(10, 45), kind: 'work', ref: 'b1' },
      { startMin: hm(10, 45), endMin: hm(11, 30), kind: 'processing', ref: 'b1' },
      { startMin: hm(11), endMin: hm(11, 45), kind: 'work', ref: 'b2' }, // wpis z panelu w przerwie b1
      { startMin: hm(11, 30), endMin: hm(12, 15), kind: 'work', ref: 'b1' },
      { startMin: hm(13), endMin: hm(13, 30), kind: 'block', ref: 'blk1' },
    ];
    expect(freeRanges(windows, busy)).toEqual([
      range(hm(9), hm(10)),
      range(hm(12, 15), hm(13)),
      range(hm(13, 30), hm(17)),
    ]);
  });

  it('zajętość na granicach okna i wychodząca poza nie', () => {
    const busy = [range(hm(8, 30), hm(9, 30)), range(hm(16, 45), hm(17, 15))];
    expect(freeRanges(windows, busy)).toEqual([range(hm(9, 30), hm(16, 45))]);
  });

  it('dzień zamknięty pozostaje pusty niezależnie od zajętości', () => {
    expect(freeRanges([], [range(hm(10), hm(11))])).toEqual([]);
  });
});
