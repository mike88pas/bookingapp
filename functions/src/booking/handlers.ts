// ============================================================
// The four public booking operations with everything except the HTTP
// transport: request limits, the Firestore logic, logging and the mapping of
// errors to what the client may see. No firebase-functions import - the
// logger and the caller's address are parameters, so functions/test/ can run
// these exactly as the callables do and inspect every log line.
//
// LOGGING RULE: log lines carry ids, codes and counts only. Never the name,
// phone, e-mail, note, manage token, idempotency key or IP address.
// ============================================================
import type { Firestore } from 'firebase-admin/firestore';
import type { Model } from '@bookingapp/shared-types';
import { createBookingInFirestore } from './createBookingTx';
import { BookingConfigError, BookingError, STATUS_BY_CODE } from './errors';
import type { BookingErrorCode, BookingErrorDetails } from './errors';
import { parseBookingInput } from './input';
import { parseManageAccess } from './manageInput';
import {
  cancelBookingInFirestore,
  getBookingFromFirestore,
  rescheduleBookingInFirestore,
} from './manageTx';
import type { ManageDeps, ManageOutcome } from './manageTx';
import {
  addressBucket,
  checkRateLimit,
  consumeRateLimit,
  RATE_LIMITS,
  RateLimitError,
  recordRateLimit,
} from './rateLimit';

export type LogFn = (
  level: 'info' | 'warn' | 'error',
  event: string,
  fields: Record<string, unknown>,
) => void;

export interface HandlerContext {
  db: Firestore;
  hmacKey: string;
  /** Caller's address as seen by the platform; used only as a rate-limit key. */
  ip: string | undefined;
  log: LogFn;
  /** Server clock in ms; a parameter only for tests. */
  now?: () => number;
}

type PublicStatus = (typeof STATUS_BY_CODE)[BookingErrorCode] | 'internal';

/** What the callable layer turns into an HttpsError. */
export class PublicError extends Error {
  readonly status: PublicStatus;
  readonly details: BookingErrorDetails | undefined;

  constructor(status: PublicStatus, message: string, details?: BookingErrorDetails) {
    super(message);
    this.name = 'PublicError';
    this.status = status;
    this.details = details;
  }
}

/** Messages are for developers; screens pick their text by `details.code`. */
const MESSAGE_BY_CODE: Record<BookingErrorCode, string> = {
  validation: 'The request is not valid.',
  slot_unavailable: 'This time is not available.',
  service_not_bookable: 'This service cannot be booked online.',
  phone_limit_reached: 'The limit of upcoming visits for this phone number is reached.',
  online_booking_blocked: 'Online booking is not available. Please contact the salon.',
  too_many_attempts: 'Too many attempts. Try again in a few minutes.',
  salon_unavailable: 'The salon is not available.',
  try_again: 'The operation could not be completed right now. Try again.',
  booking_not_found: 'The visit was not found.',
  change_not_allowed: 'This visit can no longer be changed online. Please contact the salon.',
};

function toPublicError(operation: string, error: unknown, log: LogFn): PublicError {
  if (error instanceof BookingError) {
    // `details` holds codes, field names, counts and one timestamp (errors.ts).
    // A limit refusal also names the rule that refused (a constant, see rateLimit.ts).
    log('info', `${operation}.refused`, {
      details: error.details,
      ...(error instanceof RateLimitError ? { rule: error.rule } : {}),
    });
    return new PublicError(
      STATUS_BY_CODE[error.details.code],
      MESSAGE_BY_CODE[error.details.code],
      error.details,
    );
  }
  if (error instanceof BookingConfigError) {
    log('error', `${operation}.config`, { reason: error.reason });
    return new PublicError('internal', 'The operation could not be completed.');
  }
  // Unknown failure: the error class, the gRPC code and the stack frames.
  // The message is left out on purpose - it is the one part of an error that
  // can quote values from the request.
  const code = (error as { code?: unknown } | null)?.code;
  log('error', `${operation}.failed`, {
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
  return new PublicError('internal', 'The operation could not be completed.');
}

function clock(ctx: HandlerContext): number {
  return (ctx.now ?? Date.now)();
}

/** Address bucket (IPv6: the /64 prefix); callers without a visible address share one. */
function ipSubject(ctx: HandlerContext): string {
  return addressBucket(ctx.ip);
}

export async function handleCreateBooking(
  ctx: HandlerContext,
  data: unknown,
): Promise<Model.CreateBookingResponse> {
  try {
    await consumeRateLimit(ctx.db, ctx.hmacKey, RATE_LIMITS.createPerIp, ipSubject(ctx), clock(ctx));
    // Validated here to get the normalized phone for the second limit; a
    // request that fails validation has already been counted for its address.
    const input = parseBookingInput(data);
    await consumeRateLimit(
      ctx.db,
      ctx.hmacKey,
      RATE_LIMITS.createPerPhone,
      `${input.tenantId}|${input.clientPhone}`,
      clock(ctx),
    );
    const outcome = await createBookingInFirestore(
      {
        db: ctx.db,
        hmacKey: ctx.hmacKey,
        warn: (event, fields) => ctx.log('warn', `createBooking.${event}`, fields),
        // Hourly ceiling of new bookings per salon: checked only for a request
        // that is not a retry (a client whose answer was lost must still get
        // her link), counted only when a booking was really created.
        beforeNewBooking: () =>
          checkRateLimit(
            ctx.db,
            ctx.hmacKey,
            RATE_LIMITS.createPerTenantHour,
            input.tenantId,
            clock(ctx),
          ),
        ...(ctx.now ? { now: ctx.now } : {}),
      },
      data,
    );
    if (!outcome.replayed) {
      await recordRateLimit(
        ctx.db,
        ctx.hmacKey,
        RATE_LIMITS.createPerTenantHour,
        input.tenantId,
        clock(ctx),
      ).catch(() => {
        // The booking exists; a counter that failed to move must not turn
        // the answer into an error (the client would retry a done booking).
        ctx.log('warn', 'createBooking.tenant_counter_failed', { tenantId: input.tenantId });
      });
    }
    ctx.log('info', outcome.replayed ? 'createBooking.replayed' : 'createBooking.created', outcome.log);
    return outcome.response;
  } catch (error) {
    throw toPublicError('createBooking', error, ctx.log);
  }
}

async function handleManage(
  operation: 'getBooking' | 'cancelBooking' | 'rescheduleBooking',
  run: (deps: ManageDeps, raw: unknown) => Promise<ManageOutcome>,
  ctx: HandlerContext,
  data: unknown,
): Promise<Model.ManagedBooking> {
  try {
    await consumeRateLimit(ctx.db, ctx.hmacKey, RATE_LIMITS.managePerIp, ipSubject(ctx), clock(ctx));
    const access = parseManageAccess(data);
    await consumeRateLimit(
      ctx.db,
      ctx.hmacKey,
      RATE_LIMITS.managePerBooking,
      // Per booking AND address: a stranger's calls must not use up the owner's allowance.
      `${access.tenantId}|${access.bookingId}|${ipSubject(ctx)}`,
      clock(ctx),
    );
    const outcome = await run(
      {
        db: ctx.db,
        warn: (event, fields) => ctx.log('warn', `${operation}.${event}`, fields),
        ...(ctx.now ? { now: ctx.now } : {}),
      },
      data,
    );
    ctx.log('info', `${operation}.ok`, outcome.log);
    return outcome.response;
  } catch (error) {
    throw toPublicError(operation, error, ctx.log);
  }
}

export const handleGetBooking = (ctx: HandlerContext, data: unknown) =>
  handleManage('getBooking', getBookingFromFirestore, ctx, data);

export const handleCancelBooking = (ctx: HandlerContext, data: unknown) =>
  handleManage('cancelBooking', cancelBookingInFirestore, ctx, data);

export const handleRescheduleBooking = (ctx: HandlerContext, data: unknown) =>
  handleManage('rescheduleBooking', rescheduleBookingInFirestore, ctx, data);
