// Ekran wizyty (po rezerwacji i zarządzanie z linku): stan do pokazania,
// komunikaty i odczyt błędów funkcji `getBooking` / `cancelBooking` /
// `rescheduleBooking`. Czyste funkcje; „teraz" jest parametrem.
import { Model } from '@bookingapp/shared-types';
import { isFunctionMissing, type SlotNotice } from './bookingForm';
import { formatDateOn, formatSlotTime } from './slotLabels';

/**
 * Stan wizyty tuż po rezerwacji — WYŁĄCZNIE z odpowiedzi `createBooking`
 * (nigdy z żądania ani z adresu). Wizyta jest umówiona i przyszła; samodzielna
 * zmiana jest możliwa do `freeCancelUntilMs`.
 */
export function bookedToManaged(
  response: Model.CreateBookingResponse,
  now: number
): Model.ManagedBooking {
  const open = now < response.freeCancelUntilMs;
  const blocked: Model.ManageBlockedReason | null = open ? null : 'free_cancel_deadline_passed';
  return {
    bookingId: response.bookingId,
    status: 'confirmed',
    timing: 'upcoming',
    cancelledBy: null,
    serviceId: response.serviceId,
    serviceName: response.serviceName,
    variantId: response.variantId,
    variantLabel: response.variantLabel,
    staffId: response.staffId,
    staffName: response.staffName,
    date: response.date,
    startMin: response.startMin,
    endMin: response.endMin,
    priceGr: response.priceGr,
    priceType: response.priceType,
    freeCancelUntilMs: response.freeCancelUntilMs,
    preVisitNote: response.preVisitNote,
    canCancel: open,
    cancelBlockedReason: blocked,
    canReschedule: open,
    rescheduleBlockedReason: blocked,
  };
}

/** Odpowiedź `createBooking` przekazana w `location.state` dla tej wizyty. */
export function readBookedState(
  state: unknown,
  bookingId: string
): Model.CreateBookingResponse | null {
  const booked = (state as { booked?: unknown } | null)?.booked;
  if (typeof booked !== 'object' || booked === null) return null;
  const response = booked as Partial<Model.CreateBookingResponse>;
  return response.bookingId === bookingId &&
    typeof response.date === 'string' &&
    typeof response.startMin === 'number' &&
    typeof response.endMin === 'number' &&
    typeof response.freeCancelUntilMs === 'number'
    ? (booked as Model.CreateBookingResponse)
    : null;
}

/**
 * `scheduled` — umówiona i jeszcze przed nami; `in_progress` — właśnie trwa;
 * `cancelled` — odwołana; `past` — odbyła się (albo minęła).
 */
export type VisitPhase = 'scheduled' | 'in_progress' | 'cancelled' | 'past';

export function visitPhase(booking: Pick<Model.ManagedBooking, 'status' | 'timing'>): VisitPhase {
  if (booking.status === 'cancelled') return 'cancelled';
  if (booking.status === 'completed' || booking.status === 'no_show') return 'past';
  if (booking.timing === 'past') return 'past';
  return booking.timing === 'in_progress' ? 'in_progress' : 'scheduled';
}

export interface VisitTexts {
  heading: string;
  /** Tekst pigułki statusu. */
  status: string;
}

/** Nagłówek i status; `justBooked` — ekran pokazany od razu po rezerwacji. */
export function visitTexts(phase: VisitPhase, justBooked: boolean): VisitTexts {
  switch (phase) {
    case 'cancelled':
      return { heading: 'Wizyta odwołana', status: 'Odwołana' };
    case 'past':
      return { heading: 'Ta wizyta już się odbyła', status: 'Odbyła się' };
    case 'in_progress':
      return { heading: 'Twoja wizyta', status: 'Trwa' };
    case 'scheduled':
      return { heading: justBooked ? 'Wizyta umówiona' : 'Twoja wizyta', status: 'Umówiona' };
  }
}

/** „Odwołać wizytę we wtorek 15 grudnia o 10:30?" */
export function cancelQuestion(booking: Pick<Model.ManagedBooking, 'date' | 'startMin'>): string {
  return `Odwołać wizytę ${formatDateOn(booking.date)} o ${formatSlotTime(booking.startMin)}?`;
}

// ------------------------------------------------------------
// Błędy
// ------------------------------------------------------------

/** `details` błędu funkcji zarządzania albo `null` (brak sieci, `internal`). */
export function readManageDetails(error: unknown): Model.ManageBookingErrorDetails | null {
  if (typeof error !== 'object' || error === null) return null;
  const details = (error as { details?: unknown }).details;
  if (typeof details !== 'object' || details === null) return null;
  const code = (details as { code?: unknown }).code;
  return typeof code === 'string' &&
    (Model.MANAGE_BOOKING_ERROR_CODES as readonly string[]).includes(code)
    ? (details as Model.ManageBookingErrorDetails)
    : null;
}

/**
 * Czy wolno ponowić to samo żądanie: `try_again` albo błąd bez kodu (brak
 * sieci, `internal`) — odwołanie i zmiana na ten sam termin są idempotentne.
 * Brak samej funkcji (`not-found` / `unimplemented` bez kodu) nie jest ponawiany.
 */
export function isManageRetryable(error: unknown): boolean {
  if (isFunctionMissing(error)) return false;
  const details = readManageDetails(error);
  return details === null || details.code === 'try_again';
}

export const MANAGE_MESSAGES = {
  network: 'Nie udało się połączyć. Sprawdź połączenie i spróbuj ponownie.',
  tooManyAttempts: 'Spróbuj ponownie za kilka minut.',
  unavailable: 'Zarządzanie wizytą online jest chwilowo niedostępne — zadzwoń lub napisz do salonu.',
  serviceNotBookable: 'Tej wizyty nie przeniesiemy online — skontaktuj się z salonem.',
} as const;

export type ManageFailure =
  /** Zły albo nieważny link — nie zdradzamy, czy wizyta istniała. */
  | { kind: 'not_found' }
  /** Klientka nie może już sama zmienić wizyty; stan trzeba odświeżyć. */
  | { kind: 'not_allowed'; reason: Model.ManageBlockedReason }
  /** Nowy termin zajęty albo niedostępny; stara wizyta jest nienaruszona. */
  | { kind: 'slot'; notice: SlotNotice }
  | { kind: 'message'; message: string; contact?: boolean; retry?: boolean };

/** Zamienia błąd funkcji zarządzania na działanie ekranu. */
export function interpretManageFailure(error: unknown): ManageFailure {
  if (isFunctionMissing(error)) {
    return { kind: 'message', message: MANAGE_MESSAGES.unavailable, contact: true };
  }
  const details = readManageDetails(error);
  if (details === null) return { kind: 'message', message: MANAGE_MESSAGES.network, retry: true };
  switch (details.code) {
    case 'validation':
      // Uszkodzony link (albo błąd programisty) — jak zły link; data i godzina
      // spoza zakresu przy zmianie terminu to po prostu niedostępny termin.
      return details.field === 'date' || details.field === 'startMin'
        ? { kind: 'slot', notice: 'gone' }
        : { kind: 'not_found' };
    case 'booking_not_found':
      return { kind: 'not_found' };
    case 'change_not_allowed':
      return { kind: 'not_allowed', reason: details.reason };
    case 'slot_unavailable':
      return { kind: 'slot', notice: details.reason === 'collision' ? 'collision' : 'gone' };
    case 'service_not_bookable':
      return { kind: 'message', message: MANAGE_MESSAGES.serviceNotBookable, contact: true };
    case 'too_many_attempts':
      return { kind: 'message', message: MANAGE_MESSAGES.tooManyAttempts };
    case 'try_again':
      return { kind: 'message', message: MANAGE_MESSAGES.network, retry: true };
  }
}

/**
 * Notatka, gdy klientka nie może już sama odwołać ani zmienić wizyty.
 * `deadline` — termin bezpłatnego odwołania jako „wt. 15 grudnia, 10:30".
 * `null`, gdy nie ma czego tłumaczyć (wizyta odwołana albo zakończona).
 */
export function blockedNote(
  reason: Model.ManageBlockedReason | null,
  deadline: string
): string | null {
  switch (reason) {
    case 'free_cancel_deadline_passed':
      return `Bezpłatnie można było odwołać albo zmienić wizytę do: ${deadline}. Jeśli coś się zmieniło, skontaktuj się z salonem.`;
    case 'visit_started':
      return 'Wizyta już się zaczęła — online nie da się jej zmienić.';
    default:
      return null;
  }
}
