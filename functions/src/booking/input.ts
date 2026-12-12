// Validation of the createBooking request. Runs BEFORE the transaction and
// trusts nothing: every field is checked for type, length and format, the
// phone number is normalized to E.164, and anything not listed in the
// contract (a price, a duration, a staff name...) is dropped.
import { isValidDate, MINUTES_PER_DAY } from '@bookingapp/booking-core';
import { Model } from '@bookingapp/shared-types';
import { BookingError } from './errors';

const LIMITS = Model.CREATE_BOOKING_INPUT_LIMITS;

/** Document ids as they appear in paths: no slashes, no dots-only, bounded. */
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]+$/;
const MIN_DISTINCT_KEY_CHARS = 10;
/** Deliberately loose: one @, no spaces, a dot in the domain. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_EXCEPT_NEWLINE = /[\u0000-\u0009\u000b-\u001f\u007f]/;

/** The request after validation: trimmed, normalized, nothing else. */
export interface BookingInput {
  tenantId: string;
  serviceId: string;
  variantId: string;
  /** `null` = any staff member. */
  staffId: string | null;
  date: string;
  startMin: number;
  clientName: string;
  /** E.164. */
  clientPhone: string;
  clientEmail?: string;
  clientNote?: string;
  idempotencyKey: string;
}

function fail(field: Model.CreateBookingField, issue: Model.CreateBookingFieldIssue): never {
  throw new BookingError({ code: 'validation', field, issue });
}

function requiredId(value: unknown, field: Model.CreateBookingField): string {
  if (value === undefined || value === null || value === '') fail(field, 'required');
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) fail(field, 'invalid');
  return value;
}

function optionalText(
  value: unknown,
  field: Model.CreateBookingField,
  max: number,
  forbidden: RegExp,
): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') fail(field, 'invalid');
  const text = value.trim();
  if (text === '') return undefined;
  if (text.length > max) fail(field, 'too_long');
  if (forbidden.test(text)) fail(field, 'invalid');
  return text;
}

/**
 * Checks the raw callable payload and returns the normalized input, or throws
 * `BookingError` with `{ code: 'validation', field, issue }` for the first
 * bad field (in the order of the form, so the focus lands on the first one).
 */
export function parseBookingInput(raw: unknown): BookingInput {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) fail('request', 'invalid');
  const data = raw as Record<string, unknown>;

  const tenantId = requiredId(data.tenantId, 'tenantId');
  const serviceId = requiredId(data.serviceId, 'serviceId');
  const variantId = requiredId(data.variantId, 'variantId');

  // `null` is the explicit "any staff member"; a missing field is an error.
  if (data.staffId === undefined || data.staffId === '') fail('staffId', 'required');
  const staffId = data.staffId === null ? null : requiredId(data.staffId, 'staffId');

  if (data.date === undefined || data.date === null || data.date === '') fail('date', 'required');
  if (typeof data.date !== 'string' || !isValidDate(data.date)) fail('date', 'invalid');
  const date = data.date;

  if (data.startMin === undefined || data.startMin === null) fail('startMin', 'required');
  const startMin = data.startMin;
  if (
    typeof startMin !== 'number' ||
    !Number.isInteger(startMin) ||
    startMin < 0 ||
    startMin >= MINUTES_PER_DAY
  ) {
    fail('startMin', 'invalid');
  }

  // --- client name ---
  if (data.clientName === undefined || data.clientName === null) fail('clientName', 'required');
  if (typeof data.clientName !== 'string') fail('clientName', 'invalid');
  const clientName = data.clientName.trim().replace(/\s+/g, ' ');
  if (clientName === '') fail('clientName', 'required');
  if (clientName.length < LIMITS.clientNameMin) fail('clientName', 'too_short');
  if (clientName.length > LIMITS.clientNameMax) fail('clientName', 'too_long');
  if (CONTROL_CHARS.test(clientName)) fail('clientName', 'invalid');

  // --- phone ---
  if (data.clientPhone === undefined || data.clientPhone === null) fail('clientPhone', 'required');
  if (typeof data.clientPhone !== 'string') fail('clientPhone', 'invalid');
  if (data.clientPhone.trim() === '') fail('clientPhone', 'required');
  if (data.clientPhone.length > LIMITS.clientPhoneMax) fail('clientPhone', 'too_long');
  const clientPhone = Model.normalizePhoneE164(data.clientPhone);
  if (clientPhone === null) fail('clientPhone', 'invalid');

  // --- optional fields ---
  const clientEmail = optionalText(
    data.clientEmail,
    'clientEmail',
    LIMITS.clientEmailMax,
    CONTROL_CHARS,
  );
  if (clientEmail !== undefined && !EMAIL_PATTERN.test(clientEmail)) fail('clientEmail', 'invalid');
  const clientNote = optionalText(
    data.clientNote,
    'clientNote',
    LIMITS.clientNoteMax,
    CONTROL_CHARS_EXCEPT_NEWLINE,
  );

  // --- consent: exactly `true`, not a truthy value ---
  if (data.consent === undefined || data.consent === null || data.consent === false) {
    fail('consent', 'required');
  }
  if (data.consent !== true) fail('consent', 'invalid');

  // --- idempotency key ---
  const key = data.idempotencyKey;
  if (key === undefined || key === null || key === '') fail('idempotencyKey', 'required');
  if (typeof key !== 'string' || !IDEMPOTENCY_KEY_PATTERN.test(key)) {
    fail('idempotencyKey', 'invalid');
  }
  if (key.length < LIMITS.idempotencyKeyMin) fail('idempotencyKey', 'too_short');
  if (key.length > LIMITS.idempotencyKeyMax) fail('idempotencyKey', 'too_long');
  // The key is a credential for the manage token of the visit it created, so
  // it has to look random: "aaaaaaaaaaaaaaaaaaaaaa" or a zero-padded counter
  // is refused. A UUID has at least 10 distinct characters in practice
  // (17 symbols drawn 32 times).
  if (new Set(key).size < MIN_DISTINCT_KEY_CHARS) fail('idempotencyKey', 'invalid');

  return {
    tenantId,
    serviceId,
    variantId,
    staffId,
    date,
    startMin,
    clientName,
    clientPhone,
    ...(clientEmail !== undefined ? { clientEmail } : {}),
    ...(clientNote !== undefined ? { clientNote } : {}),
    idempotencyKey: key,
  };
}
