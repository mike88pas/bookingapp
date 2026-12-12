// ============================================================
// Typy wspólne nowego modelu (tenants/{tid}/...).
// Pakiet nie importuje niczego z Firebase — ma działać tak samo
// w przeglądarce (firebase/firestore) i w Functions (firebase-admin).
// ============================================================

/**
 * Znacznik czasu Firestore opisany strukturalnie.
 *
 * Spełnia go zarówno `Timestamp` z `firebase/firestore`, jak i z
 * `firebase-admin/firestore`, więc dokument odczytany dowolnym SDK pasuje
 * do typów bez rzutowania i bez importu SDK w tym pakiecie.
 *
 * Uwaga: wynik funkcji callable NIE zachowuje metod (`toDate`, `toMillis`) —
 * przez callable przesyłamy czas jako `YYYY-MM-DD` + minuty albo milisekundy.
 * Przy zapisie z `serverTimestamp()` używaj `WithFieldValue<T>` z danego SDK.
 */
export interface FirestoreTimestamp {
  readonly seconds: number;
  readonly nanoseconds: number;
  toDate(): Date;
  toMillis(): number;
}

/** Data w strefie salonu, format `YYYY-MM-DD`. */
export type DateString = string;

/** Minuty od północy w strefie salonu (0–1440). */
export type MinuteOfDay = number;

/** Kwota w groszach, liczba całkowita. */
export type Grosze = number;

/** Przedział czasu w obrębie jednego dnia: `[startMin, endMin)`. */
export interface MinuteRange {
  startMin: MinuteOfDay;
  endMin: MinuteOfDay;
}

export type DayOfWeek = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export const DAYS_OF_WEEK: DayOfWeek[] = [
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
  'sun',
];

export const DEFAULT_TIMEZONE = 'Europe/Warsaw';

/** Krok siatki terminów; wszystkie czasy usług są jego wielokrotnością. */
export const SLOT_STEP_MIN = 15;
