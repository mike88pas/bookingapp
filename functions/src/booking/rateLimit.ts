// ============================================================
// Request limits of the public booking functions (finding W7).
//
// Fixed-window counters in Firestore, in the root collection `rateLimits`,
// which no browser can read or write (firestore.rules). One document per
// subject and window; its id is an HMAC, so the database holds neither IP
// addresses nor phone numbers nor booking ids - and nothing here is logged.
//
// One atomic increment and one read per rule, no transaction: a burst from
// one address must not queue behind a lock on its own counter.
//
// Old windows: each document carries `expiresAt`; a Firestore TTL policy on
// that field deletes them (cloud configuration - task 8, not set up here).
// ============================================================
import { createHmac } from 'node:crypto';
import { isIPv6 } from 'node:net';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { BookingError } from './errors';
import { MIN_HMAC_KEY_LENGTH } from './identifiers';

export const RATE_LIMIT_COLLECTION = 'rateLimits';

export interface RateRule {
  /** Part of the counter key; also the only thing about a counter that may be logged. */
  name: string;
  /** Calls allowed per window. The call number `max + 1` is refused. */
  max: number;
  windowSec: number;
  /**
   * `'salon'`: the limit is the salon's, not the caller's - the refusal says so
   * (`details.scope`), because waiting a few minutes will not help the client.
   */
  scope?: 'salon';
}

/**
 * A refusal by a request limit. `rule` is the rule's name - for the log only,
 * it is not part of `details`.
 */
export class RateLimitError extends BookingError {
  readonly rule: string;

  constructor(rule: RateRule) {
    super(
      rule.scope === 'salon'
        ? { code: 'too_many_attempts', scope: 'salon' }
        : { code: 'too_many_attempts' },
    );
    this.name = 'RateLimitError';
    this.rule = rule.name;
  }
}

/**
 * The rate-limit subject for a caller's address.
 *
 * - IPv4: the address itself (also when it arrives IPv4-mapped, `::ffff:a.b.c.d`).
 * - IPv6: the /64 prefix. One subscriber normally owns a whole /64 and can
 *   change the lower 64 bits freely, so counting full addresses would give a
 *   script 2^64 separate counters.
 * - No address, or something that is not an address: one shared bucket each
 *   (`unknown`, or the raw text) - never an error.
 */
export function addressBucket(ip: string | undefined): string {
  if (typeof ip !== 'string') return 'unknown';
  let address = ip.trim().toLowerCase();
  if (address.startsWith('[') && address.endsWith(']')) address = address.slice(1, -1);
  const zone = address.indexOf('%');
  if (zone >= 0) address = address.slice(0, zone);
  if (address === '') return 'unknown';
  if (!isIPv6(address)) return address;

  // A dotted IPv4 tail (`::ffff:203.0.113.7`) becomes two hex groups.
  const lastColon = address.lastIndexOf(':');
  const tail = address.slice(lastColon + 1);
  if (tail.includes('.')) {
    const [a, b, c, d] = tail.split('.').map(Number);
    address = `${address.slice(0, lastColon + 1)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, rest] = address.split('::');
  const left = head === '' ? [] : head.split(':');
  const right = rest === undefined || rest === '' ? [] : rest.split(':');
  const groups = (
    rest === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right]
  ).map((group) => parseInt(group, 16));

  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return `${groups[6] >> 8}.${groups[6] & 0xff}.${groups[7] >> 8}.${groups[7] & 0xff}`;
  }
  return `${groups
    .slice(0, 4)
    .map((g) => g.toString(16))
    .join(':')}::/64`;
}

/**
 * Thresholds. Every call counts, successful or not. TEMPORARY values chosen
 * without traffic data - review after the first weeks on production.
 *
 * - createPerIp: one person books 1-3 visits and may hit a taken slot a few
 *   times; 20 per 10 minutes leaves room for a household behind one address
 *   and stops a script after 20 writes.
 * - createPerPhone: the salon allows 3 upcoming visits per number; 8 attempts
 *   per 10 minutes covers retries and blocks hammering one number (which
 *   would otherwise probe `phone_limit_reached` / `online_booking_blocked`).
 * - createPerTenantHour: a ceiling on NEW online bookings of one salon per
 *   hour, whatever the addresses and numbers - the brake on a distributed
 *   script filling the calendar. Only bookings that were actually created
 *   count (refusals and retries do not), so nobody can lock a salon out by
 *   sending junk. Two people working 9 hours cannot receive anywhere near 30
 *   real bookings in an hour; a salon with more staff needs a higher value
 *   (make it a field of `Tenant.bookingLimits` then).
 * - managePerIp: the visit page calls getBooking on every load and the
 *   reschedule screen may retry; 120 per 10 minutes is far above normal use.
 * - managePerBooking: 40 per 10 minutes for one booking id FROM ONE ADDRESS
 *   (key: salon + booking + address bucket). Booking ids are public (they are
 *   the `ref` of busy entries in day documents), so a counter shared by all
 *   addresses would let anyone lock the owner out of her visit page with 40
 *   wrong calls. Per address it still slows guessing a token for a known id;
 *   the real barrier is the 256-bit token, and `managePerIp` caps an address
 *   across all bookings.
 */
export const RATE_LIMITS = {
  createPerIp: { name: 'create-ip', max: 20, windowSec: 600 },
  createPerPhone: { name: 'create-phone', max: 8, windowSec: 600 },
  createPerTenantHour: { name: 'create-tenant', max: 30, windowSec: 3600, scope: 'salon' },
  managePerIp: { name: 'manage-ip', max: 120, windowSec: 600 },
  managePerBooking: { name: 'manage-booking', max: 40, windowSec: 600 },
} as const satisfies Record<string, RateRule>;

/** How long a finished window is kept before the TTL policy may delete it. */
const KEEP_AFTER_WINDOW_MS = 60 * 60 * 1000;

/** Counter document id: keyed hash of rule + subject, then the window number. */
export function rateLimitDocId(
  rule: RateRule,
  subject: string,
  hmacKey: string,
  now: number,
): string {
  if (typeof hmacKey !== 'string' || hmacKey.length < MIN_HMAC_KEY_LENGTH) {
    throw new RangeError('The booking HMAC key is missing or too short.');
  }
  const subKey = createHmac('sha256', hmacKey).update('bookingapp/rate-limit/v1', 'utf8').digest();
  const hash = createHmac('sha256', subKey)
    .update(`${rule.name.length}:${rule.name}|${subject.length}:${subject}`, 'utf8')
    .digest('hex')
    .slice(0, 32);
  return `${hash}_${Math.floor(now / (rule.windowSec * 1000))}`;
}

/**
 * Counts one call for `subject` under `rule` and throws
 * `RateLimitError` (`too_many_attempts`) when the window is used up.
 * `subject` is the raw value (IP, E.164 phone, booking id); it never leaves
 * this function except as a keyed hash.
 */
export async function consumeRateLimit(
  db: Firestore,
  hmacKey: string,
  rule: RateRule,
  subject: string,
  now: number,
): Promise<void> {
  const windowMs = rule.windowSec * 1000;
  const windowEnd = (Math.floor(now / windowMs) + 1) * windowMs;
  const ref = db.collection(RATE_LIMIT_COLLECTION).doc(rateLimitDocId(rule, subject, hmacKey, now));
  await ref.set(
    {
      rule: rule.name,
      count: FieldValue.increment(1),
      expiresAt: Timestamp.fromMillis(windowEnd + KEEP_AFTER_WINDOW_MS),
    },
    { merge: true },
  );
  const count: unknown = (await ref.get()).get('count');
  if (typeof count !== 'number' || count > rule.max) throw new RateLimitError(rule);
}

function counterRef(db: Firestore, hmacKey: string, rule: RateRule, subject: string, now: number) {
  return db.collection(RATE_LIMIT_COLLECTION).doc(rateLimitDocId(rule, subject, hmacKey, now));
}

/**
 * Refuses when the window of `rule` is already used up, WITHOUT counting this
 * call. Pair with `recordRateLimit` after the thing being limited happened
 * (used for the hourly ceiling of created bookings). Two calls racing past
 * the check can overshoot `max` by a few - acceptable for a ceiling.
 */
export async function checkRateLimit(
  db: Firestore,
  hmacKey: string,
  rule: RateRule,
  subject: string,
  now: number,
): Promise<void> {
  const count: unknown = (await counterRef(db, hmacKey, rule, subject, now).get()).get('count');
  if (typeof count === 'number' && count >= rule.max) throw new RateLimitError(rule);
}

/** Counts one event under `rule` (see `checkRateLimit`). Never refuses. */
export async function recordRateLimit(
  db: Firestore,
  hmacKey: string,
  rule: RateRule,
  subject: string,
  now: number,
): Promise<void> {
  const windowMs = rule.windowSec * 1000;
  const windowEnd = (Math.floor(now / windowMs) + 1) * windowMs;
  await counterRef(db, hmacKey, rule, subject, now).set(
    {
      rule: rule.name,
      count: FieldValue.increment(1),
      expiresAt: Timestamp.fromMillis(windowEnd + KEEP_AFTER_WINDOW_MS),
    },
    { merge: true },
  );
}
