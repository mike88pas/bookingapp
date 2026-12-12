import type {
  DateString,
  FirestoreTimestamp,
  Grosze,
  MinuteOfDay,
} from './common';
import type { RecordSource } from './client';
import type { PriceType, SegmentKind } from './service';

export type BookingStatus = 'confirmed' | 'cancelled' | 'completed' | 'no_show';

/**
 * Segment wizyty z godzinami bezwzględnymi (kopia z chwili rezerwacji).
 * Segmenty przylegają do siebie i są posortowane.
 */
export interface BookingSegment {
  kind: SegmentKind;
  startMin: MinuteOfDay;
  endMin: MinuteOfDay;
}

/**
 * Rezerwacja — źródło prawdy o wizycie. Ścieżka: `tenants/{tid}/bookings/{bid}`.
 * Zapisuje WYŁĄCZNIE serwer (callable, w transakcji z dokumentem dnia).
 * Czyta personel własnego salonu; nigdy publicznie.
 *
 * Nazwa usługi, wariant, segmenty i cena to kopie z chwili rezerwacji —
 * późniejsza edycja usługi nie zmienia istniejących wizyt.
 */
export interface Booking {
  /** Identyfikator dokumentu; trafia do `BusyInterval.ref`. */
  id: string;
  /** Kopia ze ścieżki — do zapytań `collectionGroup` (skan przypomnień). */
  tenantId: string;

  staffId: string;
  staffName: string;

  /** `null` przy wpisie z panelu bez numeru telefonu. */
  clientId: string | null;
  clientName: string;
  /** E.164; `null` przy wpisie z panelu bez numeru. */
  clientPhone: string | null;
  clientEmail?: string;

  serviceId: string;
  serviceName: string;
  /** Brak przy usłudze „na zapytanie" wpisanej ręcznie w panelu. */
  variantId?: string;
  variantLabel?: string;
  segments: BookingSegment[];
  /** Kopia buforu usługi; zajmuje osobę po `endMin`. */
  bufferAfterMin: number;
  /** `null` = „cena ustalana w salonie". */
  priceGr: Grosze | null;
  priceType: PriceType;

  /** Dzień wizyty w strefie salonu. */
  date: DateString;
  /** Początek pierwszego segmentu. */
  startMin: MinuteOfDay;
  /** Koniec ostatniego segmentu (bez buforu). */
  endMin: MinuteOfDay;
  /** Te same chwile jako znaczniki — do zapytań ponad dniami i przypomnień. */
  startAt: FirestoreTimestamp;
  endAt: FirestoreTimestamp;

  status: BookingStatus;
  source: RecordSource;
  /** Wiadomość od klientki z formularza. */
  clientNote?: string;
  /** Notatka personelu; nie trafia do klientki. */
  staffNote?: string;
  /** Kliknięcie „Potwierdzam" w przypomnieniu. */
  clientConfirmedAt?: FirestoreTimestamp;

  cancelledAt?: FirestoreTimestamp;
  cancelledBy?: 'client' | 'staff';

  /**
   * Skrót tokenu z linku odwołania / zmiany terminu. Sam token istnieje
   * tylko w wiadomości do klientki. Brak przy wpisach bez powiadomień.
   */
  manageTokenHash?: string;

  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}
