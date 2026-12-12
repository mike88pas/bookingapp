// ============================================================
// Identifiers derived with the booking HMAC key. Pure node:crypto, no
// Firebase and no relative imports - the emulator seed imports this file
// directly (scripts/seed/seed-emulator.ts), so that seeded client cards get
// exactly the ids that createBooking computes.
//
// The key is a parameter everywhere. Where it comes from:
//   cloud      - secret BOOKING_HMAC_KEY (functions/src/booking/secret.ts)
//   emulator   - functions/.secret.local, or EMULATOR_HMAC_KEY as a fallback
//   tests/seed - EMULATOR_HMAC_KEY passed explicitly
// ============================================================
import { createHash, createHmac } from 'node:crypto';

/**
 * Fixed key for the emulator, the seed and tests. NOT a secret: it is in the
 * repository on purpose and must never be configured as the cloud secret
 * (secret.ts refuses it outside the emulator).
 */
export const EMULATOR_HMAC_KEY = 'bookingapp-emulator-only-hmac-key-do-not-use-in-cloud';

/** Shorter keys are rejected: a guessable key makes client ids reversible. */
export const MIN_HMAC_KEY_LENGTH = 32;

function requireKey(key: string): string {
  if (typeof key !== 'string' || key.length < MIN_HMAC_KEY_LENGTH) {
    throw new RangeError(
      `The booking HMAC key must be a string of at least ${MIN_HMAC_KEY_LENGTH} characters.`,
    );
  }
  return key;
}

function requirePart(name: string, value: string): string {
  if (typeof value !== 'string' || value === '') {
    throw new RangeError(`Cannot derive an identifier: "${name}" is empty.`);
  }
  return value;
}

function hmac(key: string | Buffer, message: string): Buffer {
  return createHmac('sha256', key).update(message, 'utf8').digest();
}

/**
 * Client card id (finding W4): HMAC-SHA256 over `tenantId + '|' + phoneE164`
 * with the `client-id` sub-key of the booking key, hex. Unlike a bare hash of the phone number it cannot be reversed by
 * hashing all phone numbers, and the same number gives unrelated ids in
 * different salons.
 */
export function clientIdFor(tenantId: string, phoneE164: string, key: string): string {
  requirePart('tenantId', tenantId);
  if (!/^\+[1-9]\d{7,14}$/.test(phoneE164)) {
    throw new RangeError('Cannot derive a client id: the phone number is not in E.164.');
  }
  return hmac(subKey(key, 'client-id'), `${tenantId}|${phoneE164}`).toString('hex');
}

// Every derivation uses its own sub-key, so that no input can make a client
// id, a booking id and a manage token collide with each other.
function subKey(key: string, purpose: string): Buffer {
  return hmac(requireKey(key), `bookingapp/${purpose}/v1`);
}

function joined(parts: readonly string[]): string {
  // Length-prefixed, so that ("a|b", "c") and ("a", "b|c") differ.
  return parts.map((part) => `${part.length}:${part}`).join('|');
}

/**
 * Booking id derived from the idempotency key of the request: the same client
 * retrying the same attempt always lands on the same document, so a retry can
 * never create a second visit. 32 hex characters (128 bits); the id is public
 * (`DayIndex.busy[].ref`) and reveals nothing about the client or the key.
 */
export function bookingIdFor(
  tenantId: string,
  clientId: string,
  idempotencyKey: string,
  key: string,
): string {
  requirePart('tenantId', tenantId);
  requirePart('clientId', clientId);
  requirePart('idempotencyKey', idempotencyKey);
  return hmac(subKey(key, 'booking-id'), joined([tenantId, clientId, idempotencyKey]))
    .toString('hex')
    .slice(0, 32);
}

/**
 * Manage token (cancel / reschedule link): 256 bits, base64url. It is the
 * output of a keyed pseudo-random function over the booking id and the
 * idempotency key, not a value from a random generator - that is what lets a
 * retried request get the SAME token back although the database keeps only
 * its hash. Without the server key it is indistinguishable from random; the
 * idempotency key is never stored.
 */
export function manageTokenFor(
  tenantId: string,
  bookingId: string,
  idempotencyKey: string,
  key: string,
): string {
  requirePart('tenantId', tenantId);
  requirePart('bookingId', bookingId);
  requirePart('idempotencyKey', idempotencyKey);
  return hmac(subKey(key, 'manage-token'), joined([tenantId, bookingId, idempotencyKey])).toString(
    'base64url',
  );
}

/** `Booking.manageTokenHash`: SHA-256 of the token, hex. The token has 256 bits, so no salt. */
export function hashManageToken(token: string): string {
  requirePart('token', token);
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
