// Testy cienkiej warstwy HTTP (callables.ts): wywołanie funkcji tak, jak robi to
// środowisko Functions (`.run(request)`), mapowanie na HttpsError i treść logów
// pisanych przez `logger` z firebase-functions. Zegar jest prawdziwy, więc termin
// wizyty liczony jest od dzisiejszej daty.
// Uruchamianie: `npm run test:functions`.
import { deleteApp, initializeApp } from 'firebase-admin/app';
import type { App } from 'firebase-admin/app';
import { logger } from 'firebase-functions/v2';
import { HttpsError } from 'firebase-functions/v2/https';
import type { CallableRequest } from 'firebase-functions/v2/https';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Model } from '@bookingapp/shared-types';
import * as bookingModule from '../src/booking';
import {
  cancelBooking,
  createBooking,
  ENFORCE_APP_CHECK,
  getBooking,
  rescheduleBooking,
} from '../src/booking/callables';
import { KINGA, clearFirestore, closeDb, db, hm, request, SALON, seedSalons, TZ } from './emulator';

const { paths } = Model;
const ADDRESS = '203.0.113.9';

/** Najbliższy dzień roboczy za co najmniej 3 dni, w strefie salonu. */
function workday(): string {
  for (let ahead = 3; ahead < 10; ahead += 1) {
    const at = new Date(Date.now() + ahead * 86_400_000);
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' }).format(at);
    if (weekday !== 'Sat' && weekday !== 'Sun') {
      return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(at);
    }
  }
  throw new Error('Brak dnia roboczego.');
}

const DAY = workday();
const PII = {
  clientName: 'Żaneta Tajemnicza',
  clientPhone: '500 000 001',
  clientEmail: 'zaneta.tajemnicza@example.test',
  clientNote: 'Uczulenie na amoniak',
};

function fake<T>(data: T): CallableRequest<T> {
  return { data, rawRequest: { ip: ADDRESS }, acceptsStreaming: false } as unknown as CallableRequest<T>;
}

async function httpsError(promise: Promise<unknown> | unknown): Promise<HttpsError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpsError) return error;
    throw error;
  }
  throw new Error('Oczekiwano HttpsError, a wywołanie się udało.');
}

let defaultApp: App;
let previousEmulatorFlag: string | undefined;
let previousSecret: string | undefined;
const spies = {
  info: vi.spyOn(logger, 'info'),
  warn: vi.spyOn(logger, 'warn'),
  error: vi.spyOn(logger, 'error'),
};
const logged = (): string =>
  JSON.stringify([spies.info.mock.calls, spies.warn.mock.calls, spies.error.mock.calls]);
const events = (level: keyof typeof spies): unknown[] => spies[level].mock.calls.map((c) => c[0]);

beforeAll(() => {
  // callables.ts używa domyślnej aplikacji Admin SDK — jak w chmurze.
  defaultApp = initializeApp({ projectId: process.env.GCLOUD_PROJECT });
  previousEmulatorFlag = process.env.FUNCTIONS_EMULATOR;
  previousSecret = process.env.BOOKING_HMAC_KEY;
});

beforeEach(async () => {
  process.env.FUNCTIONS_EMULATOR = 'true';
  delete process.env.BOOKING_HMAC_KEY;
  for (const spy of Object.values(spies)) spy.mockClear().mockImplementation(() => undefined);
  await clearFirestore();
  await seedSalons();
});

afterEach(() => {
  if (previousEmulatorFlag === undefined) delete process.env.FUNCTIONS_EMULATOR;
  else process.env.FUNCTIONS_EMULATOR = previousEmulatorFlag;
  if (previousSecret === undefined) delete process.env.BOOKING_HMAC_KEY;
  else process.env.BOOKING_HMAC_KEY = previousSecret;
});

afterAll(async () => {
  for (const spy of Object.values(spies)) spy.mockRestore();
  await deleteApp(defaultApp);
  await closeDb();
});

describe('funkcje callable', () => {
  it('moduł eksportuje dokładnie cztery funkcje, w europe-central2, z sekretem, App Check wyłączony', () => {
    expect(Object.keys(bookingModule).sort()).toEqual([
      Model.CANCEL_BOOKING_FUNCTION,
      Model.CREATE_BOOKING_FUNCTION,
      Model.GET_BOOKING_FUNCTION,
      Model.RESCHEDULE_BOOKING_FUNCTION,
    ]);
    expect(ENFORCE_APP_CHECK).toBe(false);
    for (const fn of [createBooking, getBooking, cancelBooking, rescheduleBooking]) {
      const endpoint = fn.__endpoint;
      expect(endpoint.region).toEqual(['europe-central2']);
      expect(endpoint.secretEnvironmentVariables).toEqual([{ key: 'BOOKING_HMAC_KEY' }]);
      expect(endpoint.callableTrigger).toBeDefined();
    }
  });

  it('pełna ścieżka: rezerwacja, odczyt, zmiana, odwołanie; logi bez danych osobowych', async () => {
    const body = request({ ...PII, date: DAY });
    const created = await createBooking.run(fake(body));
    expect(created).toMatchObject({ date: DAY, startMin: hm(10), staffId: KINGA });
    const access = { tenantId: SALON, bookingId: created.bookingId, manageToken: created.manageToken };

    expect(await getBooking.run(fake(access))).toMatchObject({ status: 'confirmed', canCancel: true });
    expect(
      await rescheduleBooking.run(fake({ ...access, date: DAY, startMin: hm(14) })),
    ).toMatchObject({ startMin: hm(14) });
    expect(await cancelBooking.run(fake(access))).toMatchObject({ status: 'cancelled', cancelledBy: 'client' });

    // Zapis poszedł przez domyślną aplikację do tej samej bazy emulatora.
    const stored = await db().doc(paths.booking(SALON, created.bookingId)).get();
    expect(stored.get('status')).toBe('cancelled');

    expect(events('info')).toEqual([
      'createBooking.created',
      'getBooking.ok',
      'rescheduleBooking.ok',
      'cancelBooking.ok',
    ]);
    expect(spies.info.mock.calls[0][1]).toMatchObject({ tenantId: SALON, bookingId: created.bookingId });
    expect(spies.error).not.toHaveBeenCalled();
    const text = logged();
    for (const secret of [
      'Żaneta', 'Tajemnicza', '500000001', '500 000 001', '+48', 'zaneta', 'example.test', 'amoniak',
      created.manageToken, body.idempotencyKey, ADDRESS,
    ]) {
      expect(text.includes(secret), `log zawiera „${secret}"`).toBe(false);
    }
  });

  it('odmowy stają się HttpsError z kodem statusu i `details` z kontraktu', async () => {
    const created = await createBooking.run(fake(request({ date: DAY })));
    const access = { tenantId: SALON, bookingId: created.bookingId, manageToken: created.manageToken };

    const collision = await httpsError(
      createBooking.run(fake(request({ date: DAY, clientPhone: '500000002' }))),
    );
    expect(collision.code).toBe('failed-precondition');
    expect(collision.details).toEqual({ code: 'slot_unavailable', reason: 'collision' });
    expect(collision.message).toBe('This time is not available.');

    const invalid = await httpsError(
      createBooking.run(fake({ ...request({ date: DAY }), ...PII, clientPhone: '500 000 00' })),
    );
    expect(invalid.code).toBe('invalid-argument');
    expect(invalid.details).toEqual({ code: 'validation', field: 'clientPhone', issue: 'invalid' });

    const wrongToken = await httpsError(getBooking.run(fake({ ...access, manageToken: 'nie-ten' })));
    expect(wrongToken.code).toBe('not-found');
    expect(wrongToken.details).toEqual({ code: 'booking_not_found' });

    const taken = await httpsError(
      rescheduleBooking.run(fake({ ...access, date: DAY, startMin: hm(8) })),
    );
    expect(taken.code).toBe('failed-precondition');
    expect(taken.details).toEqual({ code: 'slot_unavailable', reason: 'outside_hours' });

    expect(events('info').filter((e) => String(e).endsWith('.refused'))).toHaveLength(4);
    expect(spies.error).not.toHaveBeenCalled();
    const text = logged();
    for (const secret of ['Żaneta', '500 000 00', 'zaneta', 'amoniak', 'nie-ten', created.manageToken, ADDRESS]) {
      expect(text.includes(secret), `log zawiera „${secret}"`).toBe(false);
    }
  });

  it('błąd konfiguracji → internal bez `details`, wpis error z samym kodem przyczyny', async () => {
    await db().doc(paths.day(SALON, KINGA, DAY)).set({ date: DAY, staffId: KINGA, busy: 'zepsute' });
    const error = await httpsError(createBooking.run(fake(request({ ...PII, date: DAY }))));
    expect(error.code).toBe('internal');
    expect(error.details).toBeUndefined();
    expect(error.message).toBe('The operation could not be completed.');
    expect(spies.error.mock.calls).toEqual([['createBooking.config', { reason: 'day_index_invalid' }]]);
  });

  it('brak sekretu poza emulatorem → internal, nic nie jest zapisywane, log bez treści żądania', async () => {
    delete process.env.FUNCTIONS_EMULATOR;
    for (const [fn, data] of [
      [createBooking, request({ ...PII, date: DAY })],
      [getBooking, { tenantId: SALON, bookingId: 'b1', manageToken: 'tajny-token-testowy' }],
    ] as const) {
      const error = await httpsError((fn as typeof getBooking).run(fake(data as Model.GetBookingRequest)));
      expect(error.code).toBe('internal');
      expect(error.details).toBeUndefined();
    }
    expect(spies.error.mock.calls).toEqual([
      ['booking.unhandled', { name: 'Error' }],
      ['booking.unhandled', { name: 'Error' }],
    ]);
    expect((await db().collection(paths.bookings(SALON)).get()).size).toBe(0);
    expect((await db().collection('rateLimits').get()).size).toBe(0);
    expect(logged()).not.toContain('tajny-token');

    // Klucz testowy z repozytorium nie jest przyjmowany poza emulatorem.
    process.env.BOOKING_HMAC_KEY = 'bookingapp-emulator-only-hmac-key-do-not-use-in-cloud';
    expect((await httpsError(createBooking.run(fake(request({ date: DAY }))))).code).toBe('internal');
  });
});
