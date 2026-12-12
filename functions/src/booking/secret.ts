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
 * NEVER rotate it casually: every client id is derived from it, so a new key
 * detaches returning clients from their cards and invalidates manage links.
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
