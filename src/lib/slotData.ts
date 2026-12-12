// Odczyty kroku terminu: grafiki osób i zajętość tygodnia. Wyłącznie publiczne
// dokumenty (godziny tygodniowe, wyjątki, dokumenty dni bez danych osobowych);
// ten moduł niczego nie zapisuje (zasada twarda 1).
import type { Firestore } from 'firebase/firestore';
import type { Model } from '@bookingapp/shared-types';
import type { CalendarStaff, WeekBusy } from './slotCalendar';
import { readDayBusy, weekEndOf } from './slotCalendar';
import { fetchDayIndexes, fetchExceptions, fetchWeeklyAvailability } from './tenantData';

/** Najwyżej tyle odczytów Firestore naraz w kroku terminu. */
export const MAX_PARALLEL_READS = 4;

/**
 * `Promise.all` z ograniczeniem liczby zadań naraz. Wyniki w kolejności
 * wejścia; pierwszy błąd odrzuca całość (kolejne zadania już nie startują).
 */
export async function mapLimited<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < items.length) {
      const index = next++;
      try {
        results[index] = await task(items[index], index);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  const workers = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker);
  await Promise.all(workers);
  return results;
}

/**
 * Grafiki osób: godziny tygodniowe i wyjątki od `fromDate`. Dwa odczyty na
 * osobę (dokument `availability/weekly` i zapytanie o wyjątki), raz na wejście
 * w krok.
 */
export async function fetchCalendarStaff(
  db: Firestore,
  tid: string,
  people: readonly Pick<Model.Staff, 'id' | 'order'>[],
  fromDate: Model.DateString
): Promise<CalendarStaff[]> {
  type Read = () => Promise<Model.WeeklyAvailability | Model.AvailabilityException[] | null>;
  const reads = people.flatMap((person): Read[] => [
    () => fetchWeeklyAvailability(db, tid, person.id),
    () => fetchExceptions(db, tid, person.id, fromDate),
  ]);
  const results = await mapLimited(reads, MAX_PARALLEL_READS, (read) => read());
  return people.map((person, index) => ({
    staffId: person.id,
    order: person.order,
    weekly: results[index * 2] as Model.WeeklyAvailability | null,
    exceptions: results[index * 2 + 1] as Model.AvailabilityException[],
  }));
}

/**
 * Zajętość jednego tygodnia (poniedziałek–niedziela): jedno zapytanie
 * zakresowe o dokumenty dni na osobę. Brak dokumentu = dzień bez zajętości.
 */
export async function fetchWeekBusy(
  db: Firestore,
  tid: string,
  staffIds: readonly string[],
  weekStart: Model.DateString
): Promise<WeekBusy> {
  const weekEnd = weekEndOf(weekStart);
  const perStaff = await mapLimited(staffIds, MAX_PARALLEL_READS, (sid) =>
    fetchDayIndexes(db, tid, sid, weekStart, weekEnd)
  );
  const busy: WeekBusy = {};
  staffIds.forEach((sid, index) => {
    busy[sid] = {};
    for (const [date, day] of perStaff[index]) {
      // Zepsuty dokument dnia = dzień niedostępny, nigdy „brak zajętości".
      busy[sid][date] = readDayBusy((day as { busy?: unknown }).busy);
    }
  });
  return busy;
}
