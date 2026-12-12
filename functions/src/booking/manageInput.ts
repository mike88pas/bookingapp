// Validation of getBooking / cancelBooking / rescheduleBooking requests.
import { isValidDate, MINUTES_PER_DAY } from '@bookingapp/booking-core';
import type { Model } from '@bookingapp/shared-types';
import { BookingError } from './errors';

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
/** Real tokens have 43 characters; the bound only keeps junk out of the hash. */
const MAX_TOKEN_LENGTH = 200;

export interface ManageAccessInput {
  tenantId: string;
  bookingId: string;
  manageToken: string;
}

export interface RescheduleInput extends ManageAccessInput {
  date: string;
  startMin: number;
  /** `undefined` = keep the current person; `null` = any person. */
  staffId: string | null | undefined;
}

function fail(field: Model.ManageBookingField, issue: 'required' | 'invalid'): never {
  throw new BookingError({ code: 'validation', field, issue });
}

function requiredId(value: unknown, field: Model.ManageBookingField): string {
  if (value === undefined || value === null || value === '') fail(field, 'required');
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) fail(field, 'invalid');
  return value;
}

function record(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) fail('request', 'invalid');
  return raw as Record<string, unknown>;
}

/**
 * Which booking and the proof of access. Only the TYPE of the token is
 * validated here: a well-typed but wrong token must end as `booking_not_found`,
 * exactly like a missing booking.
 */
export function parseManageAccess(raw: unknown): ManageAccessInput {
  const data = record(raw);
  const tenantId = requiredId(data.tenantId, 'tenantId');
  const bookingId = requiredId(data.bookingId, 'bookingId');
  const token = data.manageToken;
  if (token === undefined || token === null || token === '') fail('manageToken', 'required');
  if (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) fail('manageToken', 'invalid');
  return { tenantId, bookingId, manageToken: token };
}

export function parseRescheduleInput(raw: unknown): RescheduleInput {
  const access = parseManageAccess(raw);
  const data = record(raw);

  if (data.date === undefined || data.date === null || data.date === '') fail('date', 'required');
  if (typeof data.date !== 'string' || !isValidDate(data.date)) fail('date', 'invalid');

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

  let staffId: string | null | undefined;
  if (data.staffId === undefined) staffId = undefined;
  else if (data.staffId === null) staffId = null;
  else staffId = requiredId(data.staffId, 'staffId');

  return { ...access, date: data.date, startMin, staffId };
}
