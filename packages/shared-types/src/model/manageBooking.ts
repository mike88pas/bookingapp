// ============================================================
// Kontrakt funkcji callable do zarządzania wizytą przez klientkę:
// `getBooking`, `cancelBooking`, `rescheduleBooking` (europe-central2).
//
// Link do wizyty: `/b/:tenantSlug/wizyta/:bookingId#t=<token>` — id wizyty
// w ścieżce, token WYŁĄCZNIE we fragmencie (nie trafia do logów serwera ani
// do nagłówka Referer). Aplikacja zamienia slug na `tenantId` tak jak przy
// rezerwacji.
//
// Wszystkie trzy funkcje zwracają ten sam kształt `ManagedBooking` — aktualny
// stan wizyty po operacji. Błąd rozpoznajemy WYŁĄCZNIE po
// `error.details.code` (typ `ManageBookingErrorDetails`).
//
// Zły token, wizyta z innego salonu, nieistniejąca wizyta i nieistniejący
// salon dają ten sam błąd `booking_not_found` — nie da się ich odróżnić.
// ============================================================
import type { BookingStatus } from './booking';
import type { DateString, Grosze, MinuteOfDay } from './common';
import type { PriceType } from './service';

export const GET_BOOKING_FUNCTION = 'getBooking';
export const CANCEL_BOOKING_FUNCTION = 'cancelBooking';
export const RESCHEDULE_BOOKING_FUNCTION = 'rescheduleBooking';

/** Wspólna część każdego żądania: która wizyta i dowód, że wolno nią zarządzać. */
export interface ManageBookingAccess {
  /** Id dokumentu salonu (`Tenant.id`), nie slug. */
  tenantId: string;
  /** Z adresu `/wizyta/:bookingId`. */
  bookingId: string;
  /** Token z fragmentu adresu (`#t=...`), dokładnie taki, jaki zwróciło `createBooking`. */
  manageToken: string;
}

export type GetBookingRequest = ManageBookingAccess;

/** Idempotentne: odwołanie już odwołanej wizyty to sukces z tym samym stanem. */
export type CancelBookingRequest = ManageBookingAccess;

/**
 * Zmiana terminu. Usługa, wariant, czas trwania i cena NIE zmieniają się —
 * zostają kopią z chwili rezerwacji. Idempotentne: zmiana na termin, który
 * wizyta już ma, to sukces bez zapisu.
 */
export interface RescheduleBookingRequest extends ManageBookingAccess {
  /** Nowy dzień w strefie salonu. */
  date: DateString;
  /** Nowy początek: minuta dnia w strefie salonu, na siatce salonu. */
  startMin: MinuteOfDay;
  /**
   * - pole pominięte — ta sama osoba co dotąd (domyślnie);
   * - id osoby — zmiana na wskazaną osobę (musi wykonywać tę usługę);
   * - `null` — „dowolna osoba": serwer wybiera spośród osób wykonujących usługę.
   */
  staffId?: string | null;
}

/**
 * Dlaczego klientka nie może sama odwołać albo zmienić wizyty:
 * - `already_cancelled` — wizyta jest odwołana;
 * - `visit_closed` — wizyta rozliczona przez salon (odbyła się albo nieobecność);
 * - `visit_started` — wizyta już się zaczęła albo minęła;
 * - `free_cancel_deadline_passed` — minął termin bezpłatnego odwołania
 *   (`freeCancelUntilMs`); zostaje telefon do salonu.
 */
export type ManageBlockedReason =
  | 'already_cancelled'
  | 'visit_closed'
  | 'visit_started'
  | 'free_cancel_deadline_passed';

/**
 * Położenie wizyty względem „teraz" na serwerze: `upcoming` — jeszcze się nie
 * zaczęła; `in_progress` — trwa; `past` — już się skończyła. Niezależne od
 * `status` (wizyta `confirmed` + `past` = „Ta wizyta już się odbyła").
 */
export type ManagedBookingTiming = 'upcoming' | 'in_progress' | 'past';

/**
 * Stan wizyty dla klientki. Bez danych osobowych: nie ma tu imienia,
 * telefonu, e-maila ani uwagi — link może zostać komuś przekazany.
 */
export interface ManagedBooking {
  bookingId: string;
  /** `confirmed` — umówiona; `cancelled` — odwołana; `completed` / `no_show` — rozliczona. */
  status: BookingStatus;
  timing: ManagedBookingTiming;
  /** Kto odwołał; `null`, gdy wizyta nie jest odwołana. */
  cancelledBy: 'client' | 'staff' | null;

  serviceId: string;
  serviceName: string;
  /** `null` przy wpisie z panelu bez wariantu. */
  variantId: string | null;
  variantLabel: string | null;
  staffId: string;
  staffName: string;

  date: DateString;
  startMin: MinuteOfDay;
  /** Koniec wizyty dla klientki (bez buforu salonu). */
  endMin: MinuteOfDay;
  /** `null` = „cena ustalana w salonie". Kopia z chwili rezerwacji. */
  priceGr: Grosze | null;
  priceType: PriceType;

  /**
   * Do tej chwili (ms od epoki) klientka sama odwoła lub zmieni termin.
   * Liczone z aktualnych ustawień salonu: `startAt − freeCancelMin`.
   */
  freeCancelUntilMs: number;
  /** Aktualne `Service.preVisitNote` albo `null`. */
  preVisitNote: string | null;

  canCancel: boolean;
  /** Powód, gdy `canCancel` jest `false`; inaczej `null`. */
  cancelBlockedReason: ManageBlockedReason | null;
  canReschedule: boolean;
  /** Powód, gdy `canReschedule` jest `false`; inaczej `null`. */
  rescheduleBlockedReason: ManageBlockedReason | null;
}

export type GetBookingResponse = ManagedBooking;
export type CancelBookingResponse = ManagedBooking;
export type RescheduleBookingResponse = ManagedBooking;

// ------------------------------------------------------------
// Błędy
// ------------------------------------------------------------

/** Pole żądania wskazane w błędzie walidacji. */
export type ManageBookingField =
  | 'request'
  | 'tenantId'
  | 'bookingId'
  | 'manageToken'
  | 'date'
  | 'startMin'
  | 'staffId';

/** Wartości `details.code` — lista do `switch` i testów. */
export const MANAGE_BOOKING_ERROR_CODES = [
  'validation',
  'booking_not_found',
  'change_not_allowed',
  'slot_unavailable',
  'service_not_bookable',
  'too_many_attempts',
  'try_again',
] as const;

export type ManageBookingErrorCode = (typeof MANAGE_BOOKING_ERROR_CODES)[number];

/**
 * `details` błędu `getBooking` / `cancelBooking` / `rescheduleBooking`.
 * `EngineCode` — jak w `CreateBookingErrorDetails`: `BookingRefusalCode`
 * z `@bookingapp/booking-core`.
 *
 * | `code` | status callable | funkcje | znaczenie | co robi ekran |
 * |---|---|---|---|---|
 * | `validation` | `invalid-argument` | wszystkie | złe pole żądania (`field`, `issue`) | błąd programisty albo uszkodzony link → jak „zły link" |
 * | `booking_not_found` | `not-found` | wszystkie | brak wizyty, zły token, inny salon — nieodróżnialne | „Nie znaleźliśmy wizyty pod tym linkiem" |
 * | `change_not_allowed` | `failed-precondition` | cancel, reschedule | klientka nie może już sama zmienić wizyty (`reason`, `freeCancelUntilMs`) | notatka z telefonem do salonu; odświeżyć stan |
 * | `slot_unavailable` | `failed-precondition` | reschedule | nowy termin zajęty albo niedostępny; `reason` jak w `createBooking` | odświeżyć godziny, komunikat o zajętym terminie; stara wizyta jest nienaruszona |
 * | `service_not_bookable` | `failed-precondition` | reschedule | usługi nie da się już umówić online (wyłączona, „na zapytanie", usunięta, zepsuta) | „zadzwoń do salonu" |
 * | `too_many_attempts` | `resource-exhausted` | wszystkie | limit zapytań | „Spróbuj ponownie za kilka minut." |
 * | `try_again` | `aborted` | cancel, reschedule | tłok na tym samym dniu; nic nie zapisano | ponowić to samo żądanie |
 *
 * Błąd bez `details.code` (`internal`, brak sieci): ponowić — `cancelBooking`
 * i `rescheduleBooking` na ten sam termin są idempotentne.
 */
export type ManageBookingErrorDetails<EngineCode extends string = string> =
  | {
      code: 'validation';
      field: ManageBookingField;
      issue: 'required' | 'invalid';
    }
  | { code: 'booking_not_found' }
  | {
      code: 'change_not_allowed';
      reason: ManageBlockedReason;
      /** Jak w `ManagedBooking` — do komunikatu „bezpłatnie można było odwołać do…". */
      freeCancelUntilMs: number;
    }
  | { code: 'slot_unavailable'; reason: EngineCode }
  | { code: 'service_not_bookable'; reason: EngineCode }
  | { code: 'too_many_attempts' }
  | { code: 'try_again' };
