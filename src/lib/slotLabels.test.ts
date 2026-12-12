import { describe, expect, it } from 'vitest';
import {
  dayLabel,
  dayOfMonth,
  formatDateFull,
  formatDateShort,
  formatSlotRange,
  formatSlotShort,
  formatSlotTime,
  formatTimeRange,
  freeHoursAnnouncement,
  freeHoursCount,
  weekTitle,
} from './slotLabels';

describe('daty i godziny', () => {
  it('data krótka i pełna', () => {
    expect(formatDateShort('2026-12-15')).toBe('wt. 15 grudnia');
    expect(formatDateFull('2026-12-15')).toBe('wtorek, 15 grudnia');
    expect(formatDateFull('2027-01-03')).toBe('niedziela, 3 stycznia');
    expect(dayOfMonth('2026-12-05')).toBe(5);
  });

  it('godzina w formacie 24-godzinnym z minuty startu', () => {
    expect(formatSlotTime(9 * 60)).toBe('9:00');
    expect(formatSlotTime(10 * 60 + 30)).toBe('10:30');
    expect(formatSlotTime(17 * 60 + 5)).toBe('17:05');
  });

  it('zakres wizyty i linia dolnego paska', () => {
    expect(formatTimeRange(10 * 60 + 30, 60)).toBe('10:30–11:30');
    expect(formatSlotRange('2026-12-15', 10 * 60 + 30, 60)).toBe('wt. 15 grudnia, 10:30–11:30');
    expect(formatSlotShort('2026-12-15', 10 * 60 + 30)).toBe('wt. 15 grudnia, 10:30');
  });

  it('nazwa miesiąca nad paskiem tygodnia', () => {
    expect(weekTitle('2026-12-14', '2026-12-20')).toBe('Grudzień 2026');
    expect(weekTitle('2026-11-30', '2026-12-06')).toBe('Listopad – grudzień 2026');
    expect(weekTitle('2026-12-28', '2027-01-03')).toBe('Grudzień 2026 – styczeń 2027');
  });
});

describe('etykieta dnia dla czytnika ekranu', () => {
  const day = (status: Parameters<typeof dayLabel>[0]['status'], isToday = false) => ({
    date: '2026-12-15',
    status,
    isToday,
  });

  it('dzień dostępny: pełna nazwa', () => {
    expect(dayLabel(day('available'))).toBe('wtorek, 15 grudnia');
    expect(dayLabel(day('available', true))).toBe('dziś, wtorek, 15 grudnia');
  });

  it('dzień niedostępny: nazwa z powodem', () => {
    expect(dayLabel(day('closed'))).toBe('wtorek, 15 grudnia — nie przyjmujemy');
    expect(dayLabel(day('full'))).toBe('wtorek, 15 grudnia — brak wolnych godzin');
    expect(dayLabel(day('past'))).toBe('wtorek, 15 grudnia — termin minął');
    expect(dayLabel(day('beyond'))).toBe('wtorek, 15 grudnia — rezerwacja jeszcze niedostępna');
    expect(dayLabel(day('pending'))).toBe('wtorek, 15 grudnia — wczytuję wolne godziny');
  });
});

describe('ogłoszenie liczby wolnych godzin', () => {
  it('odmiana liczebnika', () => {
    expect(freeHoursCount(1)).toBe('1 wolna godzina');
    expect(freeHoursCount(2)).toBe('2 wolne godziny');
    expect(freeHoursCount(4)).toBe('4 wolne godziny');
    expect(freeHoursCount(5)).toBe('5 wolnych godzin');
    expect(freeHoursCount(12)).toBe('12 wolnych godzin');
    expect(freeHoursCount(14)).toBe('14 wolnych godzin');
    expect(freeHoursCount(22)).toBe('22 wolne godziny');
    expect(freeHoursCount(25)).toBe('25 wolnych godzin');
  });

  it('dzień tygodnia z przyimkiem', () => {
    expect(freeHoursAnnouncement(8, '2026-12-15')).toBe('8 wolnych godzin we wtorek 15 grudnia');
    expect(freeHoursAnnouncement(1, '2026-12-16')).toBe('1 wolna godzina w środę 16 grudnia');
    expect(freeHoursAnnouncement(3, '2026-12-19')).toBe('3 wolne godziny w sobotę 19 grudnia');
  });
});
