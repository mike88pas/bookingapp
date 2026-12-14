import type { FirestoreTimestamp, Grosze } from './common';

/**
 * Kategoria usług definiowana przez salon.
 * Ścieżka: `tenants/{tid}/categories/{cid}`. Publicznie czytelna.
 */
export interface ServiceCategory {
  /** Identyfikator dokumentu. */
  id: string;
  name: string;
  /** Np. „Nie wiesz, co wybrać? Umów konsultację koloru". */
  description?: string;
  order: number;
  active: boolean;
}

/** `instant` — klientka rezerwuje sama; `request` — tylko opis i kontakt. */
export type BookingMode = 'instant' | 'request';

/**
 * `work` — osoba zajęta przy klientce; `processing` — czas działania
 * (np. farby), osoba może w panelu przyjąć kogoś innego.
 */
export type SegmentKind = 'work' | 'processing';

/**
 * Odcinek usługi. Przerwa krótsza niż 30 min nie jest osobnym segmentem.
 * `durationMin` jest wielokrotnością kroku siatki (15).
 */
export interface ServiceSegment {
  kind: SegmentKind;
  durationMin: number;
}

/** `fixed` — cena stała; `from` — „od", ostateczną potwierdza salon. */
export type PriceType = 'fixed' | 'from';

/**
 * Wariant usługi: dowolna etykieta (np. „Krótkie — do brody"), nie stała
 * lista długości. Czas wizyty = suma `segments`; usługa nie ma `durationMin`.
 */
export interface ServiceVariant {
  /** Stałe w obrębie usługi; nie zmieniać po utworzeniu. */
  id: string;
  label: string;
  /** Podpowiedź pod etykietą, np. o gęstości włosów. */
  hint?: string;
  /** Co najmniej jeden segment. */
  segments: ServiceSegment[];
  /** `null` = „cena ustalana w salonie" (kwota nieznana); `0` = usługa bezpłatna. */
  priceGr: Grosze | null;
  priceType: PriceType;
}

/**
 * Usługa. Ścieżka: `tenants/{tid}/services/{id}`. Publicznie czytelna.
 *
 * Niezmienniki sprawdzane schematem po stronie serwera i w edytorze usług
 * (typ ich nie wymusza, bo dane z Firestore i tak trzeba walidować):
 * - `instant`: co najmniej jeden wariant, każdy z co najmniej jednym segmentem;
 * - `request`: `variants` może być puste; czas podaje personel w panelu;
 * - przy jednym wariancie krok wyboru wariantu znika;
 * - `staffIds` niepuste; przy jednej osobie krok wyboru osoby znika.
 */
export interface Service {
  /** Identyfikator dokumentu. */
  id: string;
  name: string;
  description: string;
  categoryId: string;
  /** Kolejność w kategorii (rosnąco). */
  order: number;
  active: boolean;
  /** Osoby wykonujące usługę (id z `staff`). */
  staffIds: string[];
  bookingMode: BookingMode;
  variants: ServiceVariant[];
  /** Czas na stanowisko po wizycie, niewidoczny dla klientki. Domyślnie 0. */
  bufferAfterMin: number;
  /** Informacja przed wizytą, np. „analiza kolorystyczna bez makijażu". */
  preVisitNote?: string;
  /**
   * Tylko dla `bookingMode: 'request'`: id usługi-konsultacji (`instant`, ten
   * sam salon), którą klientka może umówić zamiast usługi „na zapytanie".
   * Brak = głównym działaniem na ekranie usługi jest kontakt z salonem.
   * Pole wyłącznie do nawigacji w aplikacji — serwer rezerwacji go nie czyta.
   */
  consultationServiceId?: string;
  updatedAt: FirestoreTimestamp;
}
