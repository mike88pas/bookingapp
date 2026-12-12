import type {
  DateString,
  DayOfWeek,
  FirestoreTimestamp,
  MinuteOfDay,
  MinuteRange,
} from './common';

// ------------------------------------------------------------
// Godziny pracy — pisze personel własnego salonu, czyta każdy.
// ------------------------------------------------------------

/**
 * Tygodniowe godziny pracy osoby.
 * Ścieżka: `tenants/{tid}/staff/{sid}/availability/weekly` (jeden dokument).
 * Brak przedziałów w danym dniu = dzień wolny.
 */
export interface WeeklyAvailability {
  days: Record<DayOfWeek, MinuteRange[]>;
  updatedAt: FirestoreTimestamp;
}

/**
 * Wyjątek od godzin tygodniowych na konkretną datę.
 * Ścieżka: `tenants/{tid}/staff/{sid}/exceptions/{YYYY-MM-DD}`.
 * Publicznie czytelny, więc bez pola z powodem nieobecności.
 */
export interface AvailabilityException {
  date: DateString;
  /** `closed` — cały dzień wolny; `custom` — inne godziny (`ranges`). */
  type: 'closed' | 'custom';
  ranges?: MinuteRange[];
}

// ------------------------------------------------------------
// Indeks zajętości — pisze WYŁĄCZNIE serwer w transakcji z rezerwacją.
// ------------------------------------------------------------

/**
 * `work` — osoba zajęta (segment pracy albo bufor po wizycie);
 * `processing` — czas działania w trakcie wizyty;
 * `block` — przerwa, urlop częściowy, blokada ręczna.
 *
 * Rezerwacja online koliduje z każdym rodzajem.
 * Wpis z panelu koliduje tylko z `work` tej samej osoby
 * (`docs/model-uslug.md`, „Segmenty i zajętość").
 */
export type BusyKind = 'work' | 'processing' | 'block';

/** Zajęty przedział `[startMin, endMin)`. */
export interface BusyInterval {
  startMin: MinuteOfDay;
  endMin: MinuteOfDay;
  kind: BusyKind;
  /**
   * Id rezerwacji (`work`, `processing`) albo blokady (`block`).
   * Nigdy dane klientki ani nic, z czego da się je odtworzyć.
   */
  ref: string;
}

/**
 * Dokument dnia. Ścieżka: `tenants/{tid}/staff/{sid}/days/{YYYY-MM-DD}`.
 * Publicznie czytelny, BEZ danych osobowych. To indeks — źródłem prawdy są
 * rezerwacje i blokady; `rebuildDayIndex` odtwarza go z nich.
 * Brak dokumentu = dzień bez zajętości.
 */
export interface DayIndex {
  /** Kopia id dokumentu — do zapytań zakresowych. */
  date: DateString;
  staffId: string;
  /** Posortowane rosnąco po `startMin`. */
  busy: BusyInterval[];
  updatedAt: FirestoreTimestamp;
}

/**
 * Blokada czasu z panelu (przerwa, wyjście, urlop częściowy).
 * Ścieżka: `tenants/{tid}/blocks/{blockId}`. Czyta personel salonu,
 * zapisuje serwer (callable) razem z dokumentem dnia.
 * Blokada dotyczy jednego dnia; dłuższa nieobecność = wyjątki `closed`.
 */
export interface TimeBlock {
  /** Identyfikator dokumentu; trafia do `BusyInterval.ref`. */
  id: string;
  staffId: string;
  date: DateString;
  startMin: MinuteOfDay;
  endMin: MinuteOfDay;
  /** Notatka dla personelu; nie trafia do dokumentu dnia. */
  note?: string;
  /** UID konta, które utworzyło blokadę. */
  createdBy: string;
  createdAt: FirestoreTimestamp;
}
