import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { bookingWindow, dateInZone } from '@bookingapp/booking-core';
import type { Model } from '@bookingapp/shared-types';
import { db } from '@/lib/firebase';
import { fetchCalendarStaff, fetchWeekBusy } from '@/lib/slotData';
import {
  isServiceBookable,
  nearestFreeSlot,
  pendingWeek,
  weekStartOf,
  weekStates,
  windowWeeks,
  type CalendarContext,
  type CalendarStaff,
  type DayState,
  type NearestSlot,
  type WeekBusy,
} from '@/lib/slotCalendar';

/** Co ile odświeżamy „teraz" (godziny za blisko znikają same, bez odczytów). */
const NOW_TICK_MS = 30_000;

interface Store {
  /** Rośnie przy „Spróbuj ponownie"; spóźnione odpowiedzi ze starej próby są pomijane. */
  attempt: number;
  staff: CalendarStaff[] | 'error' | null;
  weeks: Record<string, WeekBusy | 'error'>;
}

const emptyStore = (attempt: number): Store => ({ attempt, staff: null, weeks: {} });

export interface CalendarWeek {
  /** `loading` — dni mają jeszcze stan `pending`. */
  status: 'loading' | 'ready' | 'error';
  days: DayState[];
}

export interface SlotCalendar {
  /**
   * `unbookable` — usługa albo limity salonu są zepsute, terminów nie da się
   * policzyć (serwer i tak odmówiłby rezerwacji);
   * `error` — nie udało się wczytać grafików.
   */
  phase: 'unbookable' | 'error' | 'loading' | 'ready';
  /** Chwila, dla której policzono stany dni. */
  now: number;
  /** Dziś w strefie salonu. */
  today: Model.DateString;
  /** Ostatni dzień, na który można rezerwować. */
  lastDate: Model.DateString;
  /** Pierwszy i ostatni tydzień (poniedziałki), które da się pokazać. */
  firstWeek: Model.DateString;
  lastWeek: Model.DateString;
  /** Stan tygodnia; niewczytany tydzień ma dni `pending`. */
  week: (weekStart: Model.DateString) => CalendarWeek;
  nearest: NearestSlot;
  /** Wczytuje zajętość tygodnia (raz; kolejne wywołania nic nie robią). */
  loadWeek: (weekStart: Model.DateString) => void;
  /** Porzuca wczytane dane i zaczyna od nowa. */
  retry: () => void;
}

interface SlotCalendarInput {
  tenant: Model.Tenant;
  service: Model.Service;
  variant: Model.ServiceVariant | null;
  /** Jedna osoba = wybrana; kilka = „dowolna osoba". */
  people: Model.Staff[];
  /** Zmiana terminu: id wizyty, której własna zajętość nie blokuje godzin. */
  ignoreRef?: string;
  /** Zmiana terminu: obecny termin wizyty — nie jest proponowany. */
  hiddenSlot?: { date: Model.DateString; startMin: number };
}

/**
 * Dane kroku terminu. Odczyty:
 * - raz na wejście: godziny tygodniowe i wyjątki każdej osoby;
 * - na tydzień: jedno zapytanie o dokumenty dni na osobę — dla tygodnia
 *   pokazywanego i, po kolei, dla tygodni przeszukiwanych w poszukiwaniu
 *   najbliższego wolnego terminu (szukanie kończy się na pierwszym tygodniu
 *   z terminem).
 * Wolne godziny liczy `booking-core` (przez `lib/slotCalendar`) w strefie
 * salonu; „teraz" jest odświeżane co pół minuty.
 */
export function useSlotCalendar({
  tenant,
  service,
  variant,
  people,
  ignoreRef,
  hiddenSlot,
}: SlotCalendarInput): SlotCalendar {
  const [now, setNow] = useState(() => Date.now());
  const [store, setStore] = useState<Store>(() => emptyStore(0));
  const inFlight = useRef(new Set<string>());

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, NOW_TICK_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const tid = tenant.id;
  const { timezone, bookingLimits: limits } = tenant;
  const { attempt } = store;
  const staffKey = people.map((person) => `${person.id}:${person.order}`).join('|');

  // Okno rezerwacji i tygodnie do pokazania. Zepsute limity salonu albo strefa
  // dają `RangeError` z silnika — wtedy `frame` jest `null`.
  const frame = useMemo(() => {
    try {
      const window = bookingWindow(now, limits, timezone);
      const today = dateInZone(now, timezone);
      return {
        today,
        lastDate: window.lastDate,
        // Bieżący tydzień jest widoczny zawsze, także gdy nic w nim już nie ma.
        firstWeek: weekStartOf(today),
        lastWeek: weekStartOf(window.lastDate < today ? today : window.lastDate),
        searchWeeks: windowWeeks(window),
      };
    } catch {
      return null;
    }
  }, [now, limits, timezone]);

  const bookable =
    frame !== null && variant !== null && isServiceBookable(service, limits.slotStepMin);
  const today = frame?.today ?? null;

  // Grafiki osób: raz na wejście (i po „Spróbuj ponownie").
  useEffect(() => {
    if (!bookable || today === null) return;
    const ids = staffKey.split('|').map((entry) => {
      const [id, order] = entry.split(':');
      return { id, order: Number(order) };
    });
    fetchCalendarStaff(db, tid, ids, today).then(
      (staff) => setStore((prev) => (prev.attempt === attempt ? { ...prev, staff } : prev)),
      (error: unknown) => {
        console.error('Nie udało się wczytać grafików', error);
        setStore((prev) => (prev.attempt === attempt ? { ...prev, staff: 'error' } : prev));
      }
    );
    // `today` celowo poza zależnościami: zmiana daty o północy nie wymaga
    // ponownego wczytania grafików (wyjątki z przeszłości są po prostu pomijane).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookable, tid, staffKey, attempt]);

  const loadWeek = useCallback(
    (weekStart: Model.DateString) => {
      const key = `${attempt}|${tid}|${staffKey}|${weekStart}`;
      if (inFlight.current.has(key)) return;
      inFlight.current.add(key);
      const staffIds = staffKey.split('|').map((entry) => entry.split(':')[0]);
      const settle = (value: WeekBusy | 'error') =>
        setStore((prev) =>
          prev.attempt === attempt
            ? { ...prev, weeks: { ...prev.weeks, [weekStart]: value } }
            : prev
        );
      fetchWeekBusy(db, tid, staffIds, weekStart).then(settle, (error: unknown) => {
        console.error('Nie udało się wczytać terminów tygodnia', weekStart, error);
        settle('error');
      });
    },
    [attempt, tid, staffKey]
  );

  const retry = useCallback(() => {
    setNow(Date.now());
    setStore((prev) => emptyStore(prev.attempt + 1));
  }, []);

  const hiddenDate = hiddenSlot?.date;
  const hiddenStartMin = hiddenSlot?.startMin;
  const context = useMemo<CalendarContext | null>(() => {
    if (!bookable || variant === null || !Array.isArray(store.staff)) return null;
    return {
      timezone,
      limits,
      segments: variant.segments,
      bufferAfterMin: service.bufferAfterMin ?? 0,
      staff: store.staff,
      ignoreRef,
      hiddenSlot:
        hiddenDate !== undefined && hiddenStartMin !== undefined
          ? { date: hiddenDate, startMin: hiddenStartMin }
          : undefined,
    };
  }, [
    bookable,
    variant,
    store.staff,
    timezone,
    limits,
    service.bufferAfterMin,
    ignoreRef,
    hiddenDate,
    hiddenStartMin,
  ]);

  // Stany dni wszystkich wczytanych tygodni. `null` = silnik odrzucił dane.
  const computed = useMemo(() => {
    if (!context) return {};
    const out: Record<string, DayState[] | 'error'> = {};
    try {
      for (const [weekStart, busy] of Object.entries(store.weeks)) {
        out[weekStart] = busy === 'error' ? 'error' : weekStates(context, weekStart, now, busy);
      }
      return out;
    } catch (error) {
      console.error('Silnik terminów odrzucił dane salonu', error);
      return null;
    }
  }, [context, store.weeks, now]);

  const nearest = useMemo<NearestSlot>(() => {
    if (!frame || !bookable || !computed) return { status: 'none' };
    // Grafiki jeszcze się wczytują: zajętość pierwszego tygodnia pobieramy równolegle.
    if (!context) {
      return frame.searchWeeks.length > 0
        ? { status: 'searching', week: frame.searchWeeks[0] }
        : { status: 'none' };
    }
    return nearestFreeSlot(frame.searchWeeks, (weekStart) => computed[weekStart]);
  }, [frame, bookable, context, computed]);

  // Szukanie najbliższego terminu: wczytujemy po jednym tygodniu naraz, a wynik
  // każdego odczytu decyduje, czy potrzebny jest następny.
  const searchWeek = nearest.status === 'searching' ? nearest.week : null;
  useEffect(() => {
    if (searchWeek !== null) loadWeek(searchWeek);
  }, [searchWeek, loadWeek]);

  const week = useCallback(
    (weekStart: Model.DateString): CalendarWeek => {
      const loaded = computed?.[weekStart];
      if (loaded === 'error') {
        return { status: 'error', days: pendingWeek(weekStart, now, timezone) };
      }
      if (loaded) return { status: 'ready', days: loaded };
      let days: DayState[];
      try {
        // Grafiki już są, zajętość jeszcze nie: dni zamknięte, przeszłe i poza
        // horyzontem znamy od razu.
        days = context
          ? weekStates(context, weekStart, now, null)
          : pendingWeek(weekStart, now, timezone);
      } catch {
        days = pendingWeek(weekStart, now, timezone);
      }
      return { status: 'loading', days };
    },
    [computed, context, now, timezone]
  );

  const phase: SlotCalendar['phase'] =
    !bookable || computed === null
      ? 'unbookable'
      : store.staff === 'error'
        ? 'error'
        : store.staff === null
          ? 'loading'
          : 'ready';

  return {
    phase,
    now,
    today: frame?.today ?? '',
    lastDate: frame?.lastDate ?? '',
    firstWeek: frame?.firstWeek ?? '',
    lastWeek: frame?.lastWeek ?? '',
    week,
    nearest,
    loadWeek,
    retry,
  };
}
