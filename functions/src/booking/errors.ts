// Domain errors of the booking functions. No firebase-functions import here:
// the transaction logic stays testable without the callable layer, and the
// wrapper (createBooking.ts) maps these to HttpsError.
import type { BookingRefusalCode } from '@bookingapp/booking-core';
import type { Model } from '@bookingapp/shared-types';

/** `details` of a createBooking error, with engine codes from booking-core. */
export type BookingErrorDetails = Model.CreateBookingErrorDetails<BookingRefusalCode>;

/**
 * A refusal that the client is told about. `details` never contains personal
 * data: only codes, field names and counts - it is safe to log as is.
 */
export class BookingError extends Error {
  readonly details: BookingErrorDetails;

  constructor(details: BookingErrorDetails) {
    super(`Booking refused: ${details.code}`);
    this.name = 'BookingError';
    this.details = details;
  }
}

/**
 * Broken server-side data (salon document, day index): not the client's
 * fault, reported as `internal`. `reason` is a short code for the log.
 */
export class BookingConfigError extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(`Booking configuration error: ${reason}`);
    this.name = 'BookingConfigError';
    this.reason = reason;
  }
}

/** Callable status for each `details.code` (see the contract in shared-types). */
export const STATUS_BY_CODE = {
  validation: 'invalid-argument',
  slot_unavailable: 'failed-precondition',
  service_not_bookable: 'failed-precondition',
  phone_limit_reached: 'failed-precondition',
  online_booking_blocked: 'permission-denied',
  too_many_attempts: 'resource-exhausted',
  salon_unavailable: 'not-found',
  try_again: 'aborted',
} as const satisfies Record<Model.CreateBookingErrorCode, string>;

/** Engine refusals that mean "this service cannot be booked online at all". */
const SERVICE_REFUSALS: readonly BookingRefusalCode[] = [
  'invalid_service',
  'service_not_bookable',
  'unknown_variant',
];

/** Turns an engine refusal code into the contract error. */
export function refusalToError(code: BookingRefusalCode): BookingError {
  return new BookingError(
    SERVICE_REFUSALS.includes(code)
      ? { code: 'service_not_bookable', reason: code }
      : { code: 'slot_unavailable', reason: code },
  );
}
