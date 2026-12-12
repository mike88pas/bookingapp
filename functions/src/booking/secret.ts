// The booking HMAC key. This module is imported ONLY by the booking entry
// point (src/booking/index.ts -> lib/booking.js). The deploy probe `ping`
// lives in the other bundle (lib/index.js), which never loads this file - see
// functions/build.mjs for why that matters.
import { defineSecret } from 'firebase-functions/params';
import { EMULATOR_HMAC_KEY, MIN_HMAC_KEY_LENGTH } from './identifiers';

/**
 * Secret Manager secret used for client ids, booking ids and manage tokens.
 *
 * Before the first deploy (needs the Secret Manager API - Michal's decision):
 *   firebase functions:secrets:set BOOKING_HMAC_KEY --project <project>
 * with a random value, e.g. `openssl rand -base64 48`.
 *
 * NEVER rotate it casually. What a new key does:
 * - client ids change: a returning client no longer finds her card (a second
 *   card is created, the limit per phone number and the online-booking block
 *   start from zero);
 * - retries stop working: a request repeated with an old idempotency key is
 *   treated as a new booking attempt;
 * - request-limit counters start from zero.
 * Existing manage links keep working - a link is verified against the stored
 * SHA-256 of the token, without the key.
 * A rotation therefore needs a migration script that re-keys the client
 * cards (new id from the phone on the card, `clientId` in bookings rewritten)
 * in the same maintenance window. No such script exists yet.
 */
export const BOOKING_HMAC_KEY = defineSecret('BOOKING_HMAC_KEY');

/**
 * The key for the current environment.
 *
 * - Cloud: the secret value. A missing, short or test value is an error -
 *   there is no fallback, so a misconfigured deploy fails loudly instead of
 *   writing client ids that anyone could recompute.
 * - Functions emulator (`FUNCTIONS_EMULATOR=true`, set by the emulator only):
 *   the value from functions/.secret.local if present, otherwise the fixed
 *   test key - the same one the seed uses.
 */
export function bookingHmacKey(): string {
  const inEmulator = process.env.FUNCTIONS_EMULATOR === 'true';
  let value = '';
  try {
    value = BOOKING_HMAC_KEY.value();
  } catch {
    value = '';
  }
  if (inEmulator) return value.length >= MIN_HMAC_KEY_LENGTH ? value : EMULATOR_HMAC_KEY;
  if (value.length < MIN_HMAC_KEY_LENGTH || value === EMULATOR_HMAC_KEY) {
    throw new Error('BOOKING_HMAC_KEY is not configured for this environment.');
  }
  return value;
}
