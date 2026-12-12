// ============================================================
// createBooking without the HTTP layer: validation, one Firestore transaction,
// the response. Imports firebase-admin only (no firebase-functions), so it is
// tested directly against the Firestore emulator (functions/test/).
//
// The transaction (all reads first, then all writes):
//   read 1  tenant, service, client card, booking under the derived id
//   read 2  for each candidate: staff, availability/weekly, exceptions/{date},
//           days/{date}  (one person, or every id in service.staffIds)
//   decide  planBooking / planBookingAnyStaff (mode 'online', server clock),
//           then the client block flag and the limit per phone number
//   write   bookings/{id} (create), staff/{sid}/days/{date}, clients/{clientId}
//
// Firestore retries the function when a document it read changes before the
// commit, so two attempts for one slot can never both see it free.
// ============================================================
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type {
  DocumentData,
  DocumentSnapshot,
  Firestore,
  WithFieldValue,
} from 'firebase-admin/firestore';
import {
  hasErrors,
  isValidDate,
  MINUTES_PER_DAY,
  planBooking,
  planBookingAnyStaff,
  validateBusy,
  zonedToInstant,
} from '@bookingapp/booking-core';
import type { BookingAttemptResult, StaffDocs } from '@bookingapp/booking-core';
import { Model } from '@bookingapp/shared-types';
import { BookingConfigError, BookingError, refusalToError } from './errors';
import { bookingIdFor, clientIdFor, hashManageToken, manageTokenFor } from './identifiers';
import { parseBookingInput } from './input';
import type { BookingInput } from './input';

const { paths } = Model;
const MS_PER_MINUTE = 60_000;
/** Same cap as `validService` in firestore.rules. */
const MAX_CANDIDATES = 20;
export const STAFF_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
/** gRPC ABORTED: the transaction lost to concurrent writers on every attempt. */
export const GRPC_ABORTED = 10;

/**
 * Sink for warnings about data that was skipped or cleaned up. Fields are ids,
 * codes and counts only - never personal data.
 */
export type WarnFn = (event: string, fields: Record<string, unknown>) => void;

export interface CreateBookingDeps {
  db: Firestore;
  warn?: WarnFn;
  /** Booking HMAC key (see identifiers.ts). */
  hmacKey: string;
  /** Server clock in ms; a parameter only for tests. Never taken from the request. */
  now?: () => number;
  /**
   * Attempts of the transaction under contention (default 8; the SDK default
   * of 5 is tight for a burst on one day document).
   */
  maxAttempts?: number;
  /**
   * Called inside the transaction once it is known that the request is NOT a
   * retry of an existing booking, before anything else is decided. Throwing
   * refuses the request. Used for the salon's hourly ceiling: a retry must
   * still get the link to the visit that exists (finding W-B).
   */
  beforeNewBooking?: () => Promise<void>;
}

/** What happened - ids and codes only, safe to log. */
export interface CreateBookingOutcome {
  response: Model.CreateBookingResponse;
  /** `true` when the idempotency key matched an existing booking: nothing was written. */
  replayed: boolean;
  log: {
    tenantId: string;
    bookingId: string;
    serviceId: string;
    variantId: string;
    staffId: string;
    anyStaff: boolean;
    date: string;
    startMin: number;
    attempts: number;
  };
}

export interface TenantSettings {
  timezone: string;
  limits: Model.BookingLimits;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The salon document is written by the server only, so a bad one is a config error. */
export function readTenant(snap: DocumentSnapshot): TenantSettings {
  const data = snap.data();
  if (!snap.exists || !data || data.active !== true) {
    throw new BookingError({ code: 'salon_unavailable' });
  }
  const limits: unknown = data.bookingLimits;
  if (typeof data.timezone !== 'string' || data.timezone === '' || !isRecord(limits)) {
    throw new BookingConfigError('tenant_settings_invalid');
  }
  const { slotStepMin, minLeadMin, horizonDays, freeCancelMin, maxActiveBookingsPerPhone } = limits;
  const nonNegative = (v: unknown): v is number =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (
    !Number.isInteger(slotStepMin) ||
    (slotStepMin as number) <= 0 ||
    !nonNegative(minLeadMin) ||
    !nonNegative(horizonDays) ||
    !Number.isInteger(horizonDays) ||
    !nonNegative(freeCancelMin) ||
    !Number.isInteger(maxActiveBookingsPerPhone) ||
    (maxActiveBookingsPerPhone as number) < 1
  ) {
    throw new BookingConfigError('tenant_limits_invalid');
  }
  return {
    timezone: data.timezone,
    limits: {
      slotStepMin: slotStepMin as number,
      minLeadMin,
      horizonDays,
      freeCancelMin,
      maxActiveBookingsPerPhone: maxActiveBookingsPerPhone as number,
    },
  };
}

/**
 * `DayIndex.busy` of a day document, or `null` when the document cannot be
 * trusted (`validateBusy` from booking-core). A missing document is an empty
 * day. Callers must fail closed on `null`: guessing which minutes are free
 * could double book, and `rebuildDayIndex` can restore the index.
 */
export function tryReadBusy(snap: DocumentSnapshot): Model.BusyInterval[] | null {
  if (!snap.exists) return [];
  const busy: unknown = snap.get('busy');
  if (hasErrors(validateBusy(busy))) return null;
  return (busy as Model.BusyInterval[]).map(({ startMin, endMin, kind, ref }) => ({
    startMin,
    endMin,
    kind,
    ref,
  }));
}

/** As `tryReadBusy`, but a broken index is a `BookingConfigError`. */
export function readBusy(snap: DocumentSnapshot): Model.BusyInterval[] {
  const busy = tryReadBusy(snap);
  if (busy === null) throw new BookingConfigError('day_index_invalid');
  return busy;
}

/**
 * `Client.upcomingBookings` without malformed and past entries. An entry is
 * "upcoming" until the visit ends, in the salon's time zone.
 */
export function upcomingOf(
  card: DocumentData | undefined,
  timezone: string,
  now: number,
  /** Called with the number of malformed entries that were dropped (if any). */
  onMalformed?: (count: number) => void,
): Model.ClientUpcomingBooking[] {
  const list: unknown = card?.upcomingBookings;
  if (!Array.isArray(list)) {
    if (card !== undefined && list !== undefined) onMalformed?.(1);
    return [];
  }
  let malformed = 0;
  const result: Model.ClientUpcomingBooking[] = [];
  for (const entry of list as unknown[]) {
    if (
      !isRecord(entry) ||
      typeof entry.bookingId !== 'string' ||
      entry.bookingId === '' ||
      typeof entry.date !== 'string' ||
      !isValidDate(entry.date) ||
      !Number.isInteger(entry.endMin) ||
      (entry.endMin as number) < 0 ||
      (entry.endMin as number) > MINUTES_PER_DAY
    ) {
      malformed += 1;
      continue;
    }
    const endMin = entry.endMin as number;
    if (zonedToInstant(entry.date, endMin, timezone) > now) {
      result.push({ bookingId: entry.bookingId, date: entry.date, endMin });
    }
  }
  if (malformed > 0) onMalformed?.(malformed);
  return result;
}

/** Ids of the people who may perform the service, straight from the raw document. */
export function candidateIds(service: DocumentData): string[] {
  const ids: unknown = service.staffIds;
  if (!Array.isArray(ids)) return [];
  const unique = new Set<string>();
  for (const id of ids as unknown[]) {
    if (typeof id === 'string' && STAFF_ID_PATTERN.test(id)) unique.add(id);
  }
  return [...unique].slice(0, MAX_CANDIDATES);
}

interface Candidate extends StaffDocs {
  order: number;
  displayName: string;
  busy: Model.BusyInterval[];
}

/** The answer for a retried request: rebuilt from the stored booking, nothing is written. */
function replayResponse(
  stored: DocumentData,
  expected: { bookingId: string; clientId: string; manageToken: string },
  input: BookingInput,
  tenant: TenantSettings,
  service: DocumentData | undefined,
  now: number,
): Model.CreateBookingResponse {
  // A different client can never derive this id, and the hash only differs
  // after a key rotation - in both cases refuse rather than hand out a token.
  if (
    stored.clientId !== expected.clientId ||
    stored.manageTokenHash !== hashManageToken(expected.manageToken)
  ) {
    throw new BookingConfigError('replay_mismatch');
  }
  // The key belongs to a visit that is no longer active (cancelled, done):
  // the form must start a new attempt with a new key.
  if (stored.status !== 'confirmed') {
    throw new BookingError({ code: 'validation', field: 'idempotencyKey', issue: 'invalid' });
  }
  const startAt: unknown = stored.startAt;
  if (!(startAt instanceof Timestamp)) throw new BookingConfigError('stored_booking_invalid');
  // A retry repeats the SAME request. The same key with another service,
  // variant, person or time is a client bug (the key must be new for every
  // new attempt) and must not be answered with a visit the client did not
  // ask for. "Any person" matches whoever was assigned.
  if (
    stored.serviceId !== input.serviceId ||
    stored.variantId !== input.variantId ||
    stored.date !== input.date ||
    stored.startMin !== input.startMin ||
    !(input.staffId === null || input.staffId === stored.staffId)
  ) {
    throw new BookingError({ code: 'validation', field: 'idempotencyKey', issue: 'invalid' });
  }
  // The idempotency key works as a credential for the manage token. It is
  // useful only while the answer to the original request may still be on its
  // way; once the visit has started the token is no longer handed out.
  if (startAt.toMillis() <= now) {
    throw new BookingError({ code: 'validation', field: 'idempotencyKey', issue: 'invalid' });
  }
  const note: unknown = service?.preVisitNote;
  return {
    bookingId: expected.bookingId,
    manageToken: expected.manageToken,
    staffId: stored.staffId,
    staffName: stored.staffName,
    serviceId: stored.serviceId,
    serviceName: stored.serviceName,
    variantId: stored.variantId,
    variantLabel: stored.variantLabel,
    date: stored.date,
    startMin: stored.startMin,
    endMin: stored.endMin,
    priceGr: stored.priceGr ?? null,
    priceType: stored.priceType,
    freeCancelUntilMs: startAt.toMillis() - tenant.limits.freeCancelMin * MS_PER_MINUTE,
    preVisitNote: typeof note === 'string' && note.trim() !== '' ? note : null,
  };
}

/**
 * Validates the raw request and books the visit in one transaction.
 *
 * Throws `BookingError` (a refusal from the contract; nothing was written),
 * `BookingConfigError` (broken salon data) or the Firestore error.
 */
export async function createBookingInFirestore(
  deps: CreateBookingDeps,
  raw: unknown,
): Promise<CreateBookingOutcome> {
  const input: BookingInput = parseBookingInput(raw);
  const { db, hmacKey } = deps;
  const clock = deps.now ?? Date.now;
  const tid = input.tenantId;

  const clientId = clientIdFor(tid, input.clientPhone, hmacKey);
  const bookingId = bookingIdFor(tid, clientId, input.idempotencyKey, hmacKey);
  const manageToken = manageTokenFor(tid, bookingId, input.idempotencyKey, hmacKey);

  const tenantRef = db.doc(paths.tenant(tid));
  const serviceRef = db.doc(paths.service(tid, input.serviceId));
  const clientRef = db.doc(paths.client(tid, clientId));
  const bookingRef = db.doc(paths.booking(tid, bookingId));

  let attempts = 0;
  try {
    return await db.runTransaction(
      async (tx) => {
        attempts += 1;
        // The clock is read on every attempt: a retried transaction must not
        // accept a start that became "too soon" in the meantime.
        const now = clock();

        // ---------- read 1 ----------
        const [tenantSnap, serviceSnap, clientSnap, existingSnap] = await tx.getAll(
          tenantRef,
          serviceRef,
          clientRef,
          bookingRef,
        );
        const tenant = readTenant(tenantSnap);
        const serviceDoc = serviceSnap.data();

        const stored = existingSnap.data();
        if (existingSnap.exists && stored) {
          const response = replayResponse(
            stored,
            { bookingId, clientId, manageToken },
            input,
            tenant,
            serviceDoc,
            now,
          );
          return {
            response,
            replayed: true,
            log: {
              tenantId: tid,
              bookingId,
              serviceId: response.serviceId,
              variantId: response.variantId,
              staffId: response.staffId,
              anyStaff: input.staffId === null,
              date: response.date,
              startMin: response.startMin,
              attempts,
            },
          };
        }

        await deps.beforeNewBooking?.();

        // A service id from another salon simply does not exist under this one.
        if (!serviceSnap.exists || !serviceDoc) throw refusalToError('service_not_bookable');

        // ---------- read 2 ----------
        const staffIds = input.staffId === null ? candidateIds(serviceDoc) : [input.staffId];
        const refs = staffIds.flatMap((sid) => [
          db.doc(paths.staff(tid, sid)),
          db.doc(paths.weeklyAvailability(tid, sid)),
          db.doc(paths.exception(tid, sid, input.date)),
          db.doc(paths.day(tid, sid, input.date)),
        ]);
        const snaps = refs.length > 0 ? await tx.getAll(...refs) : [];

        const candidates: Candidate[] = [];
        let brokenDays = 0;
        staffIds.forEach((sid, i) => {
          const [staffSnap, weeklySnap, exceptionSnap, daySnap] = snaps.slice(i * 4, i * 4 + 4);
          const staff = staffSnap.data();
          // Missing or switched off = not a candidate (the engine does not see `Staff.active`).
          if (!staffSnap.exists || !staff || staff.active !== true) return;
          if (typeof staff.displayName !== 'string' || staff.displayName.trim() === '') return;
          const busy = tryReadBusy(daySnap);
          if (busy === null) {
            // A broken index is never guessed around. For a chosen person the
            // request fails; with "any person" only this candidate drops out.
            deps.warn?.('day_index_invalid', { tenantId: tid, staffId: sid, date: input.date });
            if (input.staffId !== null) throw new BookingConfigError('day_index_invalid');
            brokenDays += 1;
            return;
          }
          candidates.push({
            staffId: sid,
            displayName: staff.displayName,
            order:
              typeof staff.order === 'number' && Number.isFinite(staff.order)
                ? staff.order
                : Number.MAX_SAFE_INTEGER,
            // Raw documents on purpose: the engine validates them (finding W3).
            weekly: weeklySnap.exists ? weeklySnap.data() : null,
            exception: exceptionSnap.exists ? exceptionSnap.data() : null,
            busy,
          });
        });
        // Every active candidate has a broken index: nobody's day is known.
        if (candidates.length === 0 && brokenDays > 0) {
          throw new BookingConfigError('day_index_invalid');
        }

        // ---------- decide ----------
        const attempt = {
          mode: 'online' as const,
          now,
          timezone: tenant.timezone,
          limits: tenant.limits,
          service: serviceDoc as unknown,
          variantId: input.variantId,
          date: input.date,
          startMin: input.startMin,
          ref: bookingId,
        };
        let planned: BookingAttemptResult;
        try {
          // A chosen person who is missing or inactive goes through the
          // any-staff path with an empty list: service and slot problems are
          // still reported first, then `staff_not_allowed`.
          planned =
            input.staffId !== null && candidates.length === 1
              ? planBooking({ ...attempt, ...candidates[0] })
              : planBookingAnyStaff({ ...attempt, staff: candidates });
        } catch (error) {
          // The request is validated, so a RangeError here means bad salon
          // settings (time zone, limits) - not something the client can fix.
          if (error instanceof RangeError) throw new BookingConfigError('engine_rejected_settings');
          throw error;
        }
        if (!planned.ok) throw refusalToError(planned.code);

        const { service, variant, plan } = planned;
        // `validateService` covers what the engine reads; the copies below
        // also need a name.
        if (typeof service.name !== 'string' || service.name.trim() === '') {
          throw refusalToError('invalid_service');
        }
        const person = candidates.find((c) => c.staffId === planned.staffId);
        if (!person) throw new BookingConfigError('planned_staff_missing');

        const card = clientSnap.exists ? clientSnap.data() : undefined;
        if (card?.onlineBookingBlocked === true) {
          throw new BookingError({ code: 'online_booking_blocked' });
        }
        const upcoming = upcomingOf(card, tenant.timezone, now, (count) =>
          deps.warn?.('upcoming_bookings_malformed', { tenantId: tid, bookingId, count }),
        );
        const limit = tenant.limits.maxActiveBookingsPerPhone;
        if (upcoming.length >= limit) {
          throw new BookingError({ code: 'phone_limit_reached', limit });
        }

        // ---------- write ----------
        const stamp = FieldValue.serverTimestamp();
        const booking: WithFieldValue<Model.Booking> = {
          id: bookingId,
          tenantId: tid,
          staffId: person.staffId,
          staffName: person.displayName,
          clientId,
          clientName: input.clientName,
          clientPhone: input.clientPhone,
          ...(input.clientEmail !== undefined ? { clientEmail: input.clientEmail } : {}),
          serviceId: input.serviceId,
          serviceName: service.name,
          variantId: variant.id,
          variantLabel: variant.label,
          segments: plan.segments,
          bufferAfterMin: plan.bufferAfterMin,
          priceGr: variant.priceGr,
          priceType: variant.priceType,
          date: input.date,
          startMin: plan.startMin,
          endMin: plan.endMin,
          // Only ever from the engine (`zonedToInstant`), never a second way.
          startAt: Timestamp.fromMillis(planned.startAt),
          endAt: Timestamp.fromMillis(planned.endAt),
          status: 'confirmed',
          source: 'online',
          ...(input.clientNote !== undefined ? { clientNote: input.clientNote } : {}),
          manageTokenHash: hashManageToken(manageToken),
          createdAt: stamp,
          updatedAt: stamp,
        };
        // `create` fails if the document exists - a second guard next to the read above.
        tx.create(bookingRef, booking);

        const day: WithFieldValue<Model.DayIndex> = {
          date: input.date,
          staffId: person.staffId,
          busy: [...person.busy, ...planned.busy].sort(
            (a, b) => a.startMin - b.startMin || a.endMin - b.endMin,
          ),
          updatedAt: stamp,
        };
        tx.set(db.doc(paths.day(tid, person.staffId, input.date)), day);

        const upcomingBookings = [
          ...upcoming,
          { bookingId, date: input.date, endMin: plan.endMin },
        ];
        if (card) {
          // A returning client: the card keeps what is on it (name, e-mail,
          // notes). The request is not verified - anyone can type someone
          // else's phone number - so nothing from it is written onto an
          // existing card. The e-mail typed now lives in `booking.clientEmail`;
          // notifications (F4) must go to the e-mail OF THE BOOKING, not of the card.
          tx.update(clientRef, { upcomingBookings, updatedAt: stamp });
        } else {
          const client: WithFieldValue<Model.Client> = {
            id: clientId,
            name: input.clientName,
            phone: input.clientPhone,
            ...(input.clientEmail !== undefined ? { email: input.clientEmail } : {}),
            noShowCount: 0,
            onlineBookingBlocked: false,
            source: 'online',
            upcomingBookings,
            createdAt: stamp,
            updatedAt: stamp,
          };
          tx.set(clientRef, client);
        }

        const note = service.preVisitNote;
        return {
          response: {
            bookingId,
            manageToken,
            staffId: person.staffId,
            staffName: person.displayName,
            serviceId: input.serviceId,
            serviceName: service.name,
            variantId: variant.id,
            variantLabel: variant.label,
            date: input.date,
            startMin: plan.startMin,
            endMin: plan.endMin,
            priceGr: variant.priceGr,
            priceType: variant.priceType,
            freeCancelUntilMs: planned.startAt - tenant.limits.freeCancelMin * MS_PER_MINUTE,
            preVisitNote: typeof note === 'string' && note.trim() !== '' ? note : null,
          },
          replayed: false,
          log: {
            tenantId: tid,
            bookingId,
            serviceId: input.serviceId,
            variantId: variant.id,
            staffId: person.staffId,
            anyStaff: input.staffId === null,
            date: input.date,
            startMin: plan.startMin,
            attempts,
          },
        };
      },
      { maxAttempts: deps.maxAttempts ?? 8 },
    );
  } catch (error) {
    // Every attempt lost to concurrent writers. Nothing was written; the
    // client retries with the same idempotency key.
    if (isRecord(error) && error.code === GRPC_ABORTED) {
      throw new BookingError({ code: 'try_again' });
    }
    throw error;
  }
}
