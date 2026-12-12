// Callable functions (v2, europe-central2): the thin HTTP layer around
// handlers.ts. Contracts: packages/shared-types/src/model/createBooking.ts
// and manageBooking.ts.
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import type { CallableOptions, CallableRequest } from 'firebase-functions/v2/https';
import type { Model } from '@bookingapp/shared-types';
import {
  handleCancelBooking,
  handleCreateBooking,
  handleGetBooking,
  handleRescheduleBooking,
  PublicError,
} from './handlers';
import type { HandlerContext } from './handlers';
import { BOOKING_HMAC_KEY, bookingHmacKey } from './secret';

/**
 * App Check for all public booking functions - THE one switch (finding W7).
 * Set to `true` after the web app and its reCAPTCHA key are registered in the
 * Firebase console (Michal's decision, task 8) and the frontend initializes
 * App Check. The emulator never enforces it.
 */
export const ENFORCE_APP_CHECK = false;

const OPTIONS: CallableOptions = {
  region: 'europe-central2',
  memory: '256MiB',
  timeoutSeconds: 30,
  maxInstances: 10,
  secrets: [BOOKING_HMAC_KEY],
  enforceAppCheck: ENFORCE_APP_CHECK && process.env.FUNCTIONS_EMULATOR !== 'true',
  // CORS: the default allows every origin; restrict to the salon domains
  // when they exist (task 8).
};

function context(request: CallableRequest<unknown>): HandlerContext {
  return {
    db: getFirestore(),
    hmacKey: bookingHmacKey(),
    // Used only as a rate-limit key (hashed); never stored or logged.
    // To verify on the first cloud deploy (task 8): that this is the client
    // address and not a proxy, also behind a Hosting rewrite.
    ip: request.rawRequest.ip,
    log: (level, event, fields) => logger[level](event, fields),
  };
}

function callable<Req, Res>(handler: (ctx: HandlerContext, data: unknown) => Promise<Res>) {
  return onCall<Req, Promise<Res>>(OPTIONS, async (request) => {
    try {
      return await handler(context(request), request.data);
    } catch (error) {
      if (error instanceof PublicError) {
        throw new HttpsError(error.status, error.message, error.details);
      }
      // handlers.ts turns everything into PublicError; this is the last
      // resort for a failure before it (e.g. a missing secret).
      logger.error('booking.unhandled', { name: error instanceof Error ? error.name : typeof error });
      throw new HttpsError('internal', 'The operation could not be completed.');
    }
  });
}

export const createBooking = callable<Model.CreateBookingRequest, Model.CreateBookingResponse>(
  handleCreateBooking,
);
export const getBooking = callable<Model.GetBookingRequest, Model.GetBookingResponse>(
  handleGetBooking,
);
export const cancelBooking = callable<Model.CancelBookingRequest, Model.CancelBookingResponse>(
  handleCancelBooking,
);
export const rescheduleBooking = callable<
  Model.RescheduleBookingRequest,
  Model.RescheduleBookingResponse
>(handleRescheduleBooking);
