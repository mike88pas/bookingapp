// ============================================================
// Kontrakt funkcji callable `createBooking` (europe-central2).
//
// Jedno źródło prawdy dla przeglądarki (`httpsCallable`) i dla Functions.
// Przez callable przechodzi zwykły JSON: bez znaczników Firestore, czas jako
// `YYYY-MM-DD` + minuty dnia w strefie salonu albo milisekundy od epoki.
//
//   const call = httpsCallable<Model.CreateBookingRequest, Model.CreateBookingResponse>(
//     functions, Model.CREATE_BOOKING_FUNCTION);
//
// Błąd przychodzi jako `FunctionsError`; rodzaj rozpoznajemy WYŁĄCZNIE po
// `error.details.code` (typ `CreateBookingErrorDetails`), nie po treści
// komunikatu ani po statusie.
// ============================================================
import type { DateString, Grosze, MinuteOfDay } from './common';
import type { PriceType } from './service';

/** Nazwa funkcji callable. */
export const CREATE_BOOKING_FUNCTION = 'createBooking';

/**
 * Limity pól formularza — te same liczby egzekwuje serwer. Długości liczone
 * jak `String.length` po przycięciu białych znaków z obu stron.
 */
export const CREATE_BOOKING_INPUT_LIMITS = {
  clientNameMin: 2,
  clientNameMax: 100,
  clientPhoneMax: 30,
  clientEmailMax: 254,
  clientNoteMax: 300,
  idempotencyKeyMin: 22,
  idempotencyKeyMax: 64,
} as const;

/**
 * Żądanie rezerwacji online. Serwer NIE przyjmuje ceny, czasu trwania, nazwy
 * usługi ani imienia osoby — czyta je z bazy; pola spoza tej listy ignoruje.
 */
export interface CreateBookingRequest {
  /**
   * Id dokumentu salonu (`Tenant.id`), NIE slug. Aplikacja i tak ma wczytany
   * dokument salonu (po slugu albo po hoście), a wszystkie ścieżki danych
   * zaczynają się od id; slug wymagałby zapytania w transakcji i może się
   * zmienić razem z adresem strony.
   */
  tenantId: string;
  serviceId: string;
  /** `ServiceVariant.id`; przy usłudze z jednym wariantem — id tego wariantu. */
  variantId: string;
  /**
   * Id osoby (`Staff.id`) albo `null` = „dowolna osoba" — serwer sam wybiera
   * osobę i zwraca ją w odpowiedzi. Pole jest wymagane: brak pola to błąd
   * walidacji, żeby literówka nie zamieniła wyboru osoby w „dowolną".
   */
  staffId: string | null;
  /** Dzień wizyty w strefie salonu. */
  date: DateString;
  /** Początek wizyty: minuta dnia w strefie salonu, na siatce salonu. */
  startMin: MinuteOfDay;
  /** Imię (i ewentualnie nazwisko), 2–100 znaków. */
  clientName: string;
  /**
   * Telefon tak, jak wpisała klientka: 9 cyfr polskiego numeru, także ze
   * spacjami, myślnikami, `+48`, `0048`; numer innego kraju z `+` i kodem
   * kraju. Serwer normalizuje do E.164 (`normalizePhoneE164`).
   */
  clientPhone: string;
  /** Opcjonalny; pusty napis = brak. */
  clientEmail?: string;
  /** Uwaga dla salonu, do 300 znaków; pusty napis = brak. */
  clientNote?: string;
  /** Zaznaczona zgoda z formularza. Musi być dokładnie `true`. */
  consent: boolean;
  /**
   * Klucz idempotencji: LOSOWY napis wygenerowany RAZ dla jednej próby
   * rezerwacji — `crypto.randomUUID()` (36 znaków). Wymagania serwera:
   * 22–64 znaki z `[A-Za-z0-9_-]`, co najmniej 10 różnych znaków (klucz
   * z powtórzonej litery albo licznika jest odrzucany jako `invalid`).
   * Ponowienie po błędzie sieci wysyła TEN SAM klucz z TYMI SAMYMI danymi —
   * serwer zwraca wtedy tę samą wizytę i ten sam token zamiast tworzyć drugą.
   * Nowy klucz jest potrzebny po KAŻDEJ zmianie usługi, wariantu, osoby,
   * terminu albo numeru telefonu oraz po udanej rezerwacji: ten sam klucz
   * z innymi danymi serwer odrzuca (`validation` / `idempotencyKey` /
   * `invalid`). Klucz działa jak hasło do tokenu wizyty — nie zapisywać go
   * trwale i nie wysyłać nigdzie poza tę funkcję.
   */
  idempotencyKey: string;
}

/** Odpowiedź po udanej rezerwacji (także przy ponowieniu z tym samym kluczem). */
export interface CreateBookingResponse {
  bookingId: string;
  /**
   * Token zarządzania wizytą (odwołanie, zmiana terminu). Istnieje tylko w tej
   * odpowiedzi — w bazie jest wyłącznie jego skrót. Trzymać we fragmencie
   * adresu (po `#`), nie w ścieżce ani parametrach.
   */
  manageToken: string;
  /** Osoba przypisana do wizyty (przy „dowolnej" — wybrana przez serwer). */
  staffId: string;
  staffName: string;
  serviceId: string;
  serviceName: string;
  variantId: string;
  variantLabel: string;
  date: DateString;
  startMin: MinuteOfDay;
  /** Koniec wizyty dla klientki (bez buforu salonu). */
  endMin: MinuteOfDay;
  /** `null` = „cena ustalana w salonie". */
  priceGr: Grosze | null;
  priceType: PriceType;
  /**
   * Do tej chwili klientka sama odwoła lub zmieni termin: milisekundy od
   * epoki (`startAt − freeCancelMin`). Może być w przeszłości przy rezerwacji
   * „na ostatnią chwilę". Na ekranie pokazywać w strefie salonu
   * (`instantToZoned` z `booking-core`).
   */
  freeCancelUntilMs: number;
  /** `Service.preVisitNote` albo `null`. */
  preVisitNote: string | null;
}

// ------------------------------------------------------------
// Błędy
// ------------------------------------------------------------

/** Pole żądania wskazane w błędzie walidacji. */
export type CreateBookingField =
  | 'request'
  | 'tenantId'
  | 'serviceId'
  | 'variantId'
  | 'staffId'
  | 'date'
  | 'startMin'
  | 'clientName'
  | 'clientPhone'
  | 'clientEmail'
  | 'clientNote'
  | 'consent'
  | 'idempotencyKey';

/** Co jest nie tak z polem. */
export type CreateBookingFieldIssue = 'required' | 'invalid' | 'too_short' | 'too_long';

/** Wartości `details.code` — lista do `switch` i testów. */
export const CREATE_BOOKING_ERROR_CODES = [
  'validation',
  'slot_unavailable',
  'service_not_bookable',
  'phone_limit_reached',
  'online_booking_blocked',
  'too_many_attempts',
  'salon_unavailable',
  'try_again',
] as const;

export type CreateBookingErrorCode = (typeof CREATE_BOOKING_ERROR_CODES)[number];

/**
 * `details` błędu `createBooking`.
 *
 * `EngineCode` to kod odmowy silnika terminów. Lista kodów ma JEDNO źródło —
 * `BookingRefusalCode` w `@bookingapp/booking-core` (ten pakiet nie może
 * importować silnika), więc typ konkretny składa się u użytkownika:
 *
 *   import type { BookingRefusalCode } from '@bookingapp/booking-core';
 *   type Details = Model.CreateBookingErrorDetails<BookingRefusalCode>;
 *
 * | `code` | status callable | znaczenie | co robi formularz |
 * |---|---|---|---|
 * | `validation` | `invalid-argument` | złe pole żądania (`field`, `issue`) | błąd pod polem |
 * | `slot_unavailable` | `failed-precondition` | termin zajęty albo niedostępny; `reason`: `collision`, `outside_hours`, `too_soon`, `beyond_horizon`, `nonexistent_time`, `off_grid`, `staff_not_allowed`, `invalid_schedule` | powrót na krok terminu, odświeżenie godzin |
 * | `service_not_bookable` | `failed-precondition` | usługi nie da się zarezerwować online; `reason`: `service_not_bookable` (brak usługi, nieaktywna, „na zapytanie"), `unknown_variant`, `invalid_service` | powrót do katalogu |
 * | `phone_limit_reached` | `failed-precondition` | limit aktywnych wizyt na numer | komunikat z liczbą |
 * | `online_booking_blocked` | `permission-denied` | numer ma wyłączoną rezerwację online; powodu nie podajemy | komunikat „zadzwoń do salonu" |
 * | `too_many_attempts` | `resource-exhausted` | limit zapytań: na adres albo na numer telefonu (bez `scope`) lub godzinny limit rezerwacji online salonu (`scope: 'salon'`) | bez `scope`: „Spróbuj ponownie za kilka minut."; `scope: 'salon'`: „zadzwoń do salonu" |
 * | `salon_unavailable` | `not-found` | brak salonu albo salon nieaktywny | komunikat ogólny |
 * | `try_again` | `aborted` | serwer nie rozstrzygnął rezerwacji przez tłok na tym samym dniu; nic nie zostało zapisane | ponowić z TYM SAMYM kluczem idempotencji |
 *
 * Błąd bez `details.code` (status `internal`, `unavailable`, brak sieci)
 * formularz traktuje jak „nie udało się wysłać" i też ponawia z tym samym
 * kluczem idempotencji.
 */
export type CreateBookingErrorDetails<EngineCode extends string = string> =
  | { code: 'validation'; field: CreateBookingField; issue: CreateBookingFieldIssue }
  | { code: 'slot_unavailable'; reason: EngineCode }
  | { code: 'service_not_bookable'; reason: EngineCode }
  | {
      code: 'phone_limit_reached';
      /**
       * `Tenant.bookingLimits.maxActiveBookingsPerPhone` — liczba do komunikatu.
       * Serwer celowo NIE podaje, ile wizyt ma dziś ten numer.
       */
      limit: number;
    }
  | { code: 'online_booking_blocked' }
  | {
      code: 'too_many_attempts';
      /**
       * Obecne (`'salon'`) tylko wtedy, gdy wyczerpany jest godzinny limit
       * rezerwacji online CAŁEGO SALONU — czekanie kilku minut nie pomoże,
       * formularz pokazuje „zadzwoń do salonu". Brak pola: limit dotyczy
       * tej osoby (adres albo numer telefonu) — „spróbuj za kilka minut".
       */
      scope?: 'salon';
    }
  | { code: 'salon_unavailable' }
  | { code: 'try_again' };
