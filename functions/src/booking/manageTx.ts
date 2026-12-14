// ============================================================
// Managing a visit with the token from the link: read, cancel, reschedule.
// No HTTP layer and no firebase-functions here (tested against the Firestore
// emulator in functions/test/).
//
// Access: the booking is read by its path (`tenants/{tid}/bookings/{bid}`),
// never by a query, and the SHA-256 of the presented token is compared with
// `manageTokenHash` in constant time. A wrong token, a booking of another
// salon, a missing booking and a missing salon all give `booking_not_found`.
//
// Every mutation updates the booking, the day document(s) and the client
// card in ONE transaction (finding W5).
// ============================================================
import { timingSafeEqual } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type {
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
  Firestore,
} from 'firebase-admin/firestore';
import { planBooking, planBookingAnyStaff } from '@bookingapp/booking-core';
import type { BookingAttemptResult, StaffDocs } from '@bookingapp/booking-core';
import { Model } from '@bookingapp/shared-types';
import {
  candidateIds,
  GRPC_ABORTED,
  isRecord,
  readBusy,
  readTenant,
  tryReadBusy,
  upcomingOf,
} from './createBookingTx';
import type { TenantSettings, WarnFn } from './createBookingTx';
import { BookingConfigError, BookingError, refusalToError } from './errors';
import { hashManageToken } from './identifiers';
import { parseManageAccess, parseRescheduleInput } from './manageInput';
import type { ManageAccessInput } from './manageInput';

const { paths } = Model;
const MS_PER_MINUTE = 60_000;
const STATUSES: readonly string[] = ['confirmed', 'cancelled', 'completed', 'no_show'];

export interface ManageDeps {
  db: Firestore;
  warn?: WarnFn;
  /** Server clock in ms; a parameter only for tests. */
  now?: () => number;
  maxAttempts?: number;
}

/** Ids and codes only - safe to log. */
export interface ManageOutcome {
  response: Model.ManagedBooking;
  log: {
    tenantId: string;
    bookingId: string;
    /** `false`: the request was already satisfied (idempotent repeat), nothing written. */
    changed: boolean;
    attempts: number;
    status: Model.BookingStatus;
    staffId: string;
    date: string;
    startMin: number;
  };
}

function notFound(): BookingError {
  return new BookingError({ code: 'booking_not_found' });
}

/** The fields of a stored booking that these functions rely on, checked once. */
interface StoredBooking {
  status: Model.BookingStatus;
  cancelledBy: 'client' | 'staff' | null;
  clientId: string | null;
  staffId: string;
  staffName: string;
  serviceId: string;
  serviceName: string;
  variantId: string | null;
  variantLabel: string | null;
  segments: Model.BookingSegment[];
  bufferAfterMin: number;
  priceGr: number | null;
  priceType: Model.PriceType;
  date: string;
  startMin: number;
  endMin: number;
  startAtMs: number;
  endAtMs: number;
}

function readStored(data: DocumentData): StoredBooking {
  const text = (v: unknown): v is string => typeof v === 'string' && v !== '';
  const segments: unknown = data.segments;
  if (
    !STATUSES.includes(data.status) ||
    !text(data.staffId) ||
    !text(data.staffName) ||
    !text(data.serviceId) ||
    !text(data.serviceName) ||
    !text(data.date) ||
    !Number.isInteger(data.startMin) ||
    !Number.isInteger(data.endMin) ||
    !Number.isInteger(data.bufferAfterMin) ||
    !(data.startAt instanceof Timestamp) ||
    !(data.endAt instanceof Timestamp) ||
    !Array.isArray(segments) ||
    segments.length === 0 ||
    !segments.every(
      (s: unknown) =>
        isRecord(s) &&
        (s.kind === 'work' || s.kind === 'processing') &&
        Number.isInteger(s.startMin) &&
        Number.isInteger(s.endMin),
    ) ||
    (data.priceType !== 'fixed' && data.priceType !== 'from')
  ) {
    throw new BookingConfigError('stored_booking_invalid');
  }
  return {
    status: data.status,
    cancelledBy:
      data.status === 'cancelled' && (data.cancelledBy === 'client' || data.cancelledBy === 'staff')
        ? data.cancelledBy
        : null,
    clientId: text(data.clientId) ? data.clientId : null,
    staffId: data.staffId,
    staffName: data.staffName,
    serviceId: data.serviceId,
    serviceName: data.serviceName,
    variantId: text(data.variantId) ? data.variantId : null,
    variantLabel: text(data.variantLabel) ? data.variantLabel : null,
    segments: segments as Model.BookingSegment[],
    bufferAfterMin: data.bufferAfterMin,
    priceGr: typeof data.priceGr === 'number' ? data.priceGr : null,
    priceType: data.priceType,
    date: data.date,
    startMin: data.startMin,
    endMin: data.endMin,
    startAtMs: data.startAt.toMillis(),
    endAtMs: data.endAt.toMillis(),
  };
}

/**
 * Salon + booking, or `booking_not_found`. The token hash is computed and
 * compared on every path, so that a missing booking takes the same work as a
 * wrong token.
 */
function authorize(
  tenantSnap: DocumentSnapshot,
  bookingSnap: DocumentSnapshot,
  input: ManageAccessInput,
): { tenant: TenantSettings; booking: StoredBooking } {
  const presented = Buffer.from(hashManageToken(input.manageToken), 'hex');
  const data = bookingSnap.data();
  const storedHash: unknown = data?.manageTokenHash;
  const stored =
    typeof storedHash === 'string' && /^[0-9a-f]{64}$/.test(storedHash)
      ? Buffer.from(storedHash, 'hex')
      : Buffer.alloc(presented.length); // no hash (or no booking): compare with zeros
  const matches = timingSafeEqual(presented, stored);
  if (!bookingSnap.exists || !data || typeof storedHash !== 'string' || !matches) throw notFound();

  let tenant: TenantSettings;
  try {
    tenant = readTenant(tenantSnap);
  } catch (error) {
    // A missing or switched-off salon is not told apart from a missing booking.
    if (error instanceof BookingError) throw notFound();
    throw error;
  }
  return { tenant, booking: readStored(data) };
}

function freeCancelUntil(booking: StoredBooking, tenant: TenantSettings): number {
  return booking.startAtMs - tenant.limits.freeCancelMin * MS_PER_MINUTE;
}

/**
 * Why the client cannot change the visit herself, or `null`.
 *
 * After `startAt - freeCancelMin` the client can neither cancel nor reschedule
 * online and has to call. A visit booked later than that deadline can
 * therefore never be changed online. With `freeCancelMin: 0` (Atelier Nouvé,
 * confirmed by the salon on 2026-12-14) the deadline is the start of the
 * visit: everything is allowed up to the last millisecond before `startAt`,
 * and from `startAt` on the reason is `visit_started`.
 */
function blockedReason(
  booking: StoredBooking,
  tenant: TenantSettings,
  now: number,
): Model.ManageBlockedReason | null {
  if (booking.status === 'cancelled') return 'already_cancelled';
  if (booking.status !== 'confirmed') return 'visit_closed';
  if (now >= booking.startAtMs) return 'visit_started';
  if (now > freeCancelUntil(booking, tenant)) return 'free_cancel_deadline_passed';
  return null;
}

function stateOf(
  bookingId: string,
  booking: StoredBooking,
  tenant: TenantSettings,
  service: DocumentData | undefined,
  now: number,
): Model.ManagedBooking {
  const reason = blockedReason(booking, tenant, now);
  const note: unknown = service?.preVisitNote;
  return {
    bookingId,
    status: booking.status,
    timing: now < booking.startAtMs ? 'upcoming' : now < booking.endAtMs ? 'in_progress' : 'past',
    cancelledBy: booking.cancelledBy,
    serviceId: booking.serviceId,
    serviceName: booking.serviceName,
    variantId: booking.variantId,
    variantLabel: booking.variantLabel,
    staffId: booking.staffId,
    staffName: booking.staffName,
    date: booking.date,
    startMin: booking.startMin,
    endMin: booking.endMin,
    priceGr: booking.priceGr,
    priceType: booking.priceType,
    freeCancelUntilMs: freeCancelUntil(booking, tenant),
    preVisitNote: typeof note === 'string' && note.trim() !== '' ? note : null,
    canCancel: reason === null,
    cancelBlockedReason: reason,
    canReschedule: reason === null,
    rescheduleBlockedReason: reason,
  };
}

function outcome(
  tenantId: string,
  response: Model.ManagedBooking,
  changed: boolean,
  attempts: number,
): ManageOutcome {
  return {
    response,
    log: {
      tenantId,
      bookingId: response.bookingId,
      changed,
      attempts,
      status: response.status,
      staffId: response.staffId,
      date: response.date,
      startMin: response.startMin,
    },
  };
}

function rethrowAborted(error: unknown): never {
  if (isRecord(error) && error.code === GRPC_ABORTED) throw new BookingError({ code: 'try_again' });
  throw error;
}

const sortBusy = (busy: Model.BusyInterval[]): Model.BusyInterval[] =>
  [...busy].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

// ------------------------------------------------------------
// getBooking
// ------------------------------------------------------------

/** Current state of the visit. Reads three documents, writes nothing. */
export async function getBookingFromFirestore(
  deps: ManageDeps,
  raw: unknown,
): Promise<ManageOutcome> {
  const input = parseManageAccess(raw);
  const { db } = deps;
  const now = (deps.now ?? Date.now)();
  const [tenantSnap, bookingSnap] = await db.getAll(
    db.doc(paths.tenant(input.tenantId)),
    db.doc(paths.booking(input.tenantId, input.bookingId)),
  );
  const { tenant, booking } = authorize(tenantSnap, bookingSnap, input);
  const serviceSnap = await db.doc(paths.service(input.tenantId, booking.serviceId)).get();
  const response = stateOf(input.bookingId, booking, tenant, serviceSnap.data(), now);
  return outcome(input.tenantId, response, false, 1);
}

// ------------------------------------------------------------
// cancelBooking
// ------------------------------------------------------------

/**
 * Cancels the visit as the client: status, `cancelledAt`, `cancelledBy`, the
 * busy entries with `ref` = booking id removed from the day document, the
 * entry removed from the client's `upcomingBookings` - one transaction.
 * Cancelling a cancelled visit succeeds without writing.
 */
export async function cancelBookingInFirestore(
  deps: ManageDeps,
  raw: unknown,
): Promise<ManageOutcome> {
  const input = parseManageAccess(raw);
  const { db } = deps;
  const clock = deps.now ?? Date.now;
  const tid = input.tenantId;
  const tenantRef = db.doc(paths.tenant(tid));
  const bookingRef = db.doc(paths.booking(tid, input.bookingId));

  let attempts = 0;
  try {
    return await db.runTransaction(
      async (tx) => {
        attempts += 1;
        const now = clock();
        const [tenantSnap, bookingSnap] = await tx.getAll(tenantRef, bookingRef);
        const { tenant, booking } = authorize(tenantSnap, bookingSnap, input);

        const serviceRef = db.doc(paths.service(tid, booking.serviceId));
        const dayRef = db.doc(paths.day(tid, booking.staffId, booking.date));
        const clientRef = booking.clientId ? db.doc(paths.client(tid, booking.clientId)) : null;
        const [serviceSnap, daySnap, clientSnap] = await tx.getAll(
          serviceRef,
          dayRef,
          ...(clientRef ? [clientRef] : []),
        );
        const service = serviceSnap.data();

        if (booking.status === 'cancelled') {
          return outcome(tid, stateOf(input.bookingId, booking, tenant, service, now), false, attempts);
        }
        const reason = blockedReason(booking, tenant, now);
        if (reason !== null) {
          throw new BookingError({
            code: 'change_not_allowed',
            reason,
            freeCancelUntilMs: freeCancelUntil(booking, tenant),
          });
        }

        const stamp = FieldValue.serverTimestamp();
        tx.update(bookingRef, {
          status: 'cancelled',
          cancelledAt: stamp,
          cancelledBy: 'client',
          updatedAt: stamp,
        });
        if (daySnap.exists) {
          tx.update(dayRef, {
            busy: readBusy(daySnap).filter((b) => b.ref !== input.bookingId),
            updatedAt: stamp,
          });
        }
        if (clientRef && clientSnap?.exists) {
          tx.update(clientRef, {
            upcomingBookings: upcomingOf(clientSnap.data(), tenant.timezone, now, (count) =>
              deps.warn?.('upcoming_bookings_malformed', {
                tenantId: tid,
                bookingId: input.bookingId,
                count,
              }),
            ).filter((u) => u.bookingId !== input.bookingId),
            updatedAt: stamp,
          });
        }
        const cancelled: StoredBooking = { ...booking, status: 'cancelled', cancelledBy: 'client' };
        return outcome(tid, stateOf(input.bookingId, cancelled, tenant, service, now), true, attempts);
      },
      { maxAttempts: deps.maxAttempts ?? 8 },
    );
  } catch (error) {
    rethrowAborted(error);
  }
}

// ------------------------------------------------------------
// rescheduleBooking
// ------------------------------------------------------------

interface Candidate extends StaffDocs {
  order: number;
  displayName: string;
  /** Day index of this person WITHOUT the entries of the booking being moved. */
  busy: Model.BusyInterval[];
}

/**
 * Moves the visit to a new time (and possibly day or person) in one
 * transaction: the old slot is freed and the new one taken together, so a
 * refused move leaves the old visit untouched.
 *
 * Decisions:
 * - Duration, buffer and price stay the copy made when the visit was booked
 *   (the client agreed to that offer); the service document is read only for
 *   what decides WHETHER the move is allowed today: `active`, `bookingMode`
 *   and `staffIds`.
 * - The new start obeys the same online rules as a new booking (lead time,
 *   horizon, working hours, collisions) - through the same engine call.
 * - The booking's own busy entries are ignored when checking collisions, so
 *   moving by 15 minutes into its own old slot works.
 * - The limit per phone number is not re-checked: the count does not change.
 */
export async function rescheduleBookingInFirestore(
  deps: ManageDeps,
  raw: unknown,
): Promise<ManageOutcome> {
  const input = parseRescheduleInput(raw);
  const { db } = deps;
  const clock = deps.now ?? Date.now;
  const tid = input.tenantId;
  const bookingId = input.bookingId;
  const tenantRef = db.doc(paths.tenant(tid));
  const bookingRef = db.doc(paths.booking(tid, bookingId));

  let attempts = 0;
  try {
    return await db.runTransaction(
      async (tx) => {
        attempts += 1;
        const now = clock();
        const [tenantSnap, bookingSnap] = await tx.getAll(tenantRef, bookingRef);
        const { tenant, booking } = authorize(tenantSnap, bookingSnap, input);

        const serviceRef = db.doc(paths.service(tid, booking.serviceId));
        const serviceSnap = await tx.get(serviceRef);
        const serviceDoc = serviceSnap.data();

        const reason = blockedReason(booking, tenant, now);
        if (reason !== null) {
          throw new BookingError({
            code: 'change_not_allowed',
            reason,
            freeCancelUntilMs: freeCancelUntil(booking, tenant),
          });
        }

        // Already there (a retried request, or "any person" on the same time).
        const samePerson =
          input.staffId === undefined || input.staffId === null || input.staffId === booking.staffId;
        if (input.date === booking.date && input.startMin === booking.startMin && samePerson) {
          return outcome(tid, stateOf(bookingId, booking, tenant, serviceDoc, now), false, attempts);
        }

        if (!serviceSnap.exists || !serviceDoc) throw refusalToError('service_not_bookable');

        // ---------- read: candidates on the new day, the old day, the client card ----------
        const staffIds =
          input.staffId === null
            ? candidateIds(serviceDoc)
            : [input.staffId === undefined ? booking.staffId : input.staffId];
        const refs = new Map<string, DocumentReference>();
        const want = (path: string): string => {
          if (!refs.has(path)) refs.set(path, db.doc(path));
          return path;
        };
        for (const sid of staffIds) {
          want(paths.staff(tid, sid));
          want(paths.weeklyAvailability(tid, sid));
          want(paths.exception(tid, sid, input.date));
          want(paths.day(tid, sid, input.date));
        }
        const oldDayPath = want(paths.day(tid, booking.staffId, booking.date));
        const clientPath = booking.clientId ? want(paths.client(tid, booking.clientId)) : null;
        const snaps = await tx.getAll(...refs.values());
        const snapAt = new Map([...refs.keys()].map((path, i) => [path, snaps[i]]));
        const snap = (path: string): DocumentSnapshot => snapAt.get(path)!;
        const withoutOwn = (path: string): Model.BusyInterval[] =>
          readBusy(snap(path)).filter((b) => b.ref !== bookingId);

        const candidates: Candidate[] = [];
        let brokenDays = 0;
        for (const sid of staffIds) {
          const staffSnap = snap(paths.staff(tid, sid));
          const staff = staffSnap.data();
          if (!staffSnap.exists || !staff || staff.active !== true) continue;
          if (typeof staff.displayName !== 'string' || staff.displayName.trim() === '') continue;
          const weeklySnap = snap(paths.weeklyAvailability(tid, sid));
          const exceptionSnap = snap(paths.exception(tid, sid, input.date));
          // Same rule as in createBooking: a broken day index fails the request
          // for a chosen person and only drops the candidate for "any person".
          const busy = tryReadBusy(snap(paths.day(tid, sid, input.date)));
          if (busy === null) {
            deps.warn?.('day_index_invalid', { tenantId: tid, staffId: sid, date: input.date });
            if (input.staffId !== null) throw new BookingConfigError('day_index_invalid');
            brokenDays += 1;
            continue;
          }
          candidates.push({
            staffId: sid,
            displayName: staff.displayName,
            order:
              typeof staff.order === 'number' && Number.isFinite(staff.order)
                ? staff.order
                : Number.MAX_SAFE_INTEGER,
            weekly: weeklySnap.exists ? weeklySnap.data() : null,
            exception: exceptionSnap.exists ? exceptionSnap.data() : null,
            busy: busy.filter((b) => b.ref !== bookingId),
          });
        }
        if (candidates.length === 0 && brokenDays > 0) {
          throw new BookingConfigError('day_index_invalid');
        }

        // ---------- decide ----------
        // The booked copy as a one-variant service: the engine validates it and
        // applies today's `active`, `bookingMode` and `staffIds`.
        const variantId = booking.variantId ?? 'booked';
        const bookedOffer: unknown = {
          ...serviceDoc,
          bufferAfterMin: booking.bufferAfterMin,
          variants: [
            {
              id: variantId,
              label: booking.variantLabel ?? booking.serviceName,
              segments: booking.segments.map((s) => ({
                kind: s.kind,
                durationMin: s.endMin - s.startMin,
              })),
              priceGr: booking.priceGr,
              priceType: booking.priceType,
            },
          ],
        };
        const attempt = {
          mode: 'online' as const,
          now,
          timezone: tenant.timezone,
          limits: tenant.limits,
          service: bookedOffer,
          variantId,
          date: input.date,
          startMin: input.startMin,
          ref: bookingId,
        };
        let planned: BookingAttemptResult;
        try {
          planned =
            input.staffId !== null && candidates.length === 1
              ? planBooking({ ...attempt, ...candidates[0] })
              : planBookingAnyStaff({ ...attempt, staff: candidates });
        } catch (error) {
          if (error instanceof RangeError) throw new BookingConfigError('engine_rejected_settings');
          throw error;
        }
        if (!planned.ok) throw refusalToError(planned.code);
        const person = candidates.find((c) => c.staffId === planned.staffId);
        if (!person) throw new BookingConfigError('planned_staff_missing');

        // ---------- write ----------
        const stamp = FieldValue.serverTimestamp();
        const { plan } = planned;
        tx.update(bookingRef, {
          staffId: person.staffId,
          staffName: person.displayName,
          date: input.date,
          startMin: plan.startMin,
          endMin: plan.endMin,
          segments: plan.segments,
          startAt: Timestamp.fromMillis(planned.startAt),
          endAt: Timestamp.fromMillis(planned.endAt),
          updatedAt: stamp,
        });

        const newDayPath = paths.day(tid, person.staffId, input.date);
        const newDay: Model.BusyInterval[] = sortBusy([...person.busy, ...planned.busy]);
        tx.set(db.doc(newDayPath), {
          date: input.date,
          staffId: person.staffId,
          busy: newDay,
          updatedAt: stamp,
        });
        if (oldDayPath !== newDayPath && snap(oldDayPath).exists) {
          tx.update(db.doc(oldDayPath), { busy: withoutOwn(oldDayPath), updatedAt: stamp });
        }

        if (clientPath && snap(clientPath).exists) {
          const upcoming = upcomingOf(snap(clientPath).data(), tenant.timezone, now, (count) =>
            deps.warn?.('upcoming_bookings_malformed', { tenantId: tid, bookingId, count }),
          ).filter((u) => u.bookingId !== bookingId);
          tx.update(db.doc(clientPath), {
            upcomingBookings: [...upcoming, { bookingId, date: input.date, endMin: plan.endMin }],
            updatedAt: stamp,
          });
        }

        const moved: StoredBooking = {
          ...booking,
          staffId: person.staffId,
          staffName: person.displayName,
          date: input.date,
          startMin: plan.startMin,
          endMin: plan.endMin,
          segments: plan.segments,
          startAtMs: planned.startAt,
          endAtMs: planned.endAt,
        };
        return outcome(tid, stateOf(bookingId, moved, tenant, serviceDoc, now), true, attempts);
      },
      { maxAttempts: deps.maxAttempts ?? 8 },
    );
  } catch (error) {
    rethrowAborted(error);
  }
}
