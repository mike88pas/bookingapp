// Callable `createBooking` (v2, europe-central2): the thin HTTP layer around
// createBookingInFirestore. Contract: packages/shared-types/src/model/createBooking.ts
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import type { Model } from '@bookingapp/shared-types';
import { createBookingInFirestore } from './createBookingTx';
import { BookingConfigError, BookingError, STATUS_BY_CODE } from './errors';
import { BOOKING_HMAC_KEY, bookingHmacKey } from './secret';

const REGION = 'europe-central2';

/** Messages are for logs and developers; the form picks its text by `details.code`. */
const MESSAGE_BY_CODE: Record<Model.CreateBookingErrorCode, string> = {
  validation: 'The request is not valid.',
  slot_unavailable: 'This time is not available.',
  service_not_bookable: 'This service cannot be booked online.',
  phone_limit_reached: 'The limit of upcoming visits for this phone number is reached.',
  online_booking_blocked: 'Online booking is not available. Please contact the salon.',
  too_many_attempts: 'Too many attempts. Try again in a few minutes.',
  salon_unavailable: 'The salon is not available.',
  try_again: 'The booking could not be completed right now. Try again.',
};

export const createBooking = onCall<Model.CreateBookingRequest, Promise<Model.CreateBookingResponse>>(
  {
    region: REGION,
    memory: '256MiB',
    timeoutSeconds: 30,
    maxInstances: 10,
    secrets: [BOOKING_HMAC_KEY],
    // ---- Task 6 of Sprint 2 (finding W7) plugs in here ----
    // App Check: switch to `enforceAppCheck: true` (off only in the emulator)
    // once the web app is registered; consider `consumeAppCheckToken`.
    enforceAppCheck: false,
    // CORS: the default allows every origin; restrict to the salon domains
    // when they exist (task 8).
  },
  async (request) => {
    // ---- Task 6: the request limit per IP and per phone hash goes here, ----
    // ---- before the transaction, and throws `too_many_attempts`.        ----
    try {
      const outcome = await createBookingInFirestore(
        { db: getFirestore(), hmacKey: bookingHmacKey() },
        request.data,
      );
      // Ids and codes only - never the name, phone, e-mail or note.
      logger.info(outcome.replayed ? 'createBooking.replayed' : 'createBooking.created', outcome.log);
      return outcome.response;
    } catch (error) {
      if (error instanceof BookingError) {
        // `details` holds codes, field names and counts only (see errors.ts).
        logger.info('createBooking.refused', { details: error.details });
        throw new HttpsError(
          STATUS_BY_CODE[error.details.code],
          MESSAGE_BY_CODE[error.details.code],
          error.details,
        );
      }
      if (error instanceof BookingConfigError) {
        logger.error('createBooking.config', { reason: error.reason });
        throw new HttpsError('internal', 'The booking could not be completed.');
      }
      // Unknown failure: log the error class, the gRPC code and the stack
      // frames. The message is left out on purpose - it is the one part of an
      // error that can quote values from the request.
      const code = (error as { code?: unknown } | null)?.code;
      logger.error('createBooking.failed', {
        name: error instanceof Error ? error.name : typeof error,
        code: typeof code === 'number' || typeof code === 'string' ? code : undefined,
        frames:
          error instanceof Error && typeof error.stack === 'string'
            ? error.stack
                .split('\n')
                .filter((line) => line.trimStart().startsWith('at '))
                .slice(0, 8)
            : undefined,
      });
      throw new HttpsError('internal', 'The booking could not be completed.');
    }
  },
);
