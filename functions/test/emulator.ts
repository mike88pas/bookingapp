// Wspólne zaplecze testów funkcji wobec emulatora Firestore (`npm run test:functions`).
// Dane są zmyślone: żadnych realnych nazwisk ani numerów telefonów.
import { randomUUID } from 'node:crypto';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import type { App } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import type { CollectionReference, DocumentData, Firestore } from 'firebase-admin/firestore';
import { expect } from 'vitest';
import { busyForVisit, listDaySlots, zonedToInstant } from '@bookingapp/booking-core';
import { Model } from '@bookingapp/shared-types';
import { createBookingInFirestore } from '../src/booking/createBookingTx';
import type { CreateBookingOutcome, WarnFn } from '../src/booking/createBookingTx';
import { BookingError } from '../src/booking/errors';
import type { BookingErrorDetails } from '../src/booking/errors';
import { EMULATOR_HMAC_KEY } from '../src/booking/identifiers';

const { paths } = Model;

export const KEY = EMULATOR_HMAC_KEY;
export const TZ = 'Europe/Warsaw';

// ---------- emulator ----------

const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\]):\d{2,5}$/;

/** Testy czyszczą całą bazę — wolno im działać tylko na emulatorze i projekcie `demo-`. */
function emulatorTarget(): { host: string; projectId: string } {
  const host = process.env.FIRESTORE_EMULATOR_HOST ?? '';
  const projectId = process.env.GCLOUD_PROJECT ?? '';
  if (!LOOPBACK.test(host)) {
    throw new Error(`FIRESTORE_EMULATOR_HOST="${host}" nie wskazuje na lokalny emulator.`);
  }
  if (!projectId.startsWith('demo-')) {
    throw new Error(`Testy funkcji wymagają projektu demo-*, a jest "${projectId}".`);
  }
  return { host, projectId };
}

let app: App | undefined;

export function db(): Firestore {
  if (!app) {
    const { projectId } = emulatorTarget();
    app = initializeApp({ projectId }, 'functions-emulator-tests');
  }
  return getFirestore(app);
}

export async function closeDb(): Promise<void> {
  if (app) await deleteApp(app);
  app = undefined;
}

export async function clearFirestore(): Promise<void> {
  const { host, projectId } = emulatorTarget();
  const response = await fetch(
    `http://${host}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
    { method: 'DELETE' },
  );
  if (!response.ok) throw new Error(`Czyszczenie emulatora: HTTP ${response.status}`);
}

// ---------- dane ----------

export const SALON = 'salon-testowy';
export const OTHER_SALON = 'salon-obcy';
export const KINGA = 'kinga';
export const AGA = 'aga';
export const INACTIVE_STAFF = 'nieaktywna';

/** Poniedziałek 2027-01-11, 12:00 w Warszawie. */
export const NOW = Date.parse('2027-01-11T11:00:00Z');
/** Piątek. */
export const DATE = '2027-01-15';

export const hm = (hour: number, minute = 0): number => hour * 60 + minute;

const work = (durationMin: number) => ({ kind: 'work', durationMin });
const processing = (durationMin: number) => ({ kind: 'processing', durationMin });

export const LIMITS: Model.BookingLimits = { ...Model.DEFAULT_BOOKING_LIMITS };

export const WEEKLY = {
  days: {
    mon: [{ startMin: hm(9), endMin: hm(18) }],
    tue: [{ startMin: hm(9), endMin: hm(18) }],
    wed: [{ startMin: hm(9), endMin: hm(18) }],
    thu: [{ startMin: hm(9), endMin: hm(18) }],
    fri: [{ startMin: hm(9), endMin: hm(18) }],
    sat: [],
    sun: [],
  },
};

function service(id: string, staffIds: string[], extra: DocumentData = {}): DocumentData {
  return {
    id,
    name: `Usługa ${id}`,
    description: 'Opis testowy',
    categoryId: 'kat',
    order: 1,
    active: true,
    staffIds,
    bookingMode: 'instant',
    variants: [
      { id: 'default', label: 'Standard', segments: [work(60)], priceGr: null, priceType: 'fixed' },
    ],
    bufferAfterMin: 0,
    ...extra,
  };
}

export const SERVICES: Record<string, DocumentData> = {
  strzyzenie: service('strzyzenie', [KINGA], {
    name: 'Strzyżenie testowe',
    variants: [
      { id: 'short', label: 'Krótkie', segments: [work(45)], priceGr: 12000, priceType: 'fixed' },
      { id: 'long', label: 'Długie', segments: [work(75)], priceGr: null, priceType: 'from' },
    ],
  }),
  // praca 30 / działanie farby 45 / praca 30
  koloryzacja: service('koloryzacja', [KINGA], {
    name: 'Koloryzacja testowa',
    variants: [
      {
        id: 'default',
        label: 'Standard',
        segments: [work(30), processing(45), work(30)],
        priceGr: 25000,
        priceType: 'from',
      },
    ],
  }),
  // 90 min i 15 min buforu po wizycie
  analiza: service('analiza', [AGA], {
    name: 'Analiza testowa',
    variants: [
      { id: 'default', label: 'Standard', segments: [work(90)], priceGr: null, priceType: 'fixed' },
    ],
    bufferAfterMin: 15,
    preVisitNote: 'Przyjdź bez makijażu.',
  }),
  wspolna: service('wspolna', [KINGA, AGA], { name: 'Usługa dla dwóch osób' }),
  'z-nieaktywna': service('z-nieaktywna', [KINGA, AGA, INACTIVE_STAFF]),
  'tylko-nieaktywna': service('tylko-nieaktywna', [INACTIVE_STAFF]),
  'na-zapytanie': service('na-zapytanie', [KINGA], { bookingMode: 'request', variants: [] }),
  wylaczona: service('wylaczona', [KINGA], { active: false }),
  // segment 50 min — poza siatką 15 min
  zepsuta: service('zepsuta', [KINGA], {
    variants: [
      { id: 'default', label: 'Standard', segments: [work(50)], priceGr: null, priceType: 'fixed' },
    ],
  }),
  'bez-nazwy': service('bez-nazwy', [KINGA], { name: '' }),
};

const staffDoc = (id: string, displayName: string, order: number, active = true) => ({
  id,
  displayName,
  roleLabel: 'Rola testowa',
  order,
  active,
});

const tenantDoc = (id: string): DocumentData => ({
  id,
  slug: id,
  displayName: `Salon ${id}`,
  timezone: TZ,
  locale: 'pl',
  paymentMode: 'none',
  theme: 'default',
  domains: [],
  bookingLimits: LIMITS,
  contact: {},
  active: true,
});

/** Dwa salony: testowy (trzy osoby, w tym nieaktywna) i obcy (jedna usługa, jedna osoba). */
export async function seedSalons(): Promise<void> {
  const d = db();
  const batch = d.batch();
  batch.set(d.doc(paths.tenant(SALON)), tenantDoc(SALON));
  for (const [id, doc] of Object.entries(SERVICES)) batch.set(d.doc(paths.service(SALON, id)), doc);
  batch.set(d.doc(paths.staff(SALON, AGA)), staffDoc(AGA, 'Aga Testowa', 1));
  batch.set(d.doc(paths.staff(SALON, KINGA)), staffDoc(KINGA, 'Kinga Testowa', 2));
  batch.set(
    d.doc(paths.staff(SALON, INACTIVE_STAFF)),
    staffDoc(INACTIVE_STAFF, 'Osoba Nieaktywna', 3, false),
  );
  for (const sid of [AGA, KINGA, INACTIVE_STAFF]) {
    batch.set(d.doc(paths.weeklyAvailability(SALON, sid)), WEEKLY);
  }

  batch.set(d.doc(paths.tenant(OTHER_SALON)), tenantDoc(OTHER_SALON));
  batch.set(d.doc(paths.service(OTHER_SALON, 'obca')), service('obca', ['obca-osoba']));
  batch.set(d.doc(paths.staff(OTHER_SALON, 'obca-osoba')), staffDoc('obca-osoba', 'Obca Osoba', 1));
  batch.set(d.doc(paths.weeklyAvailability(OTHER_SALON, 'obca-osoba')), WEEKLY);
  await batch.commit();
}

// ---------- żądania ----------


/** Fikcyjny numer z puli 500 000 xxx. */
export function phone(n: number): string {
  return `500000${String(n).padStart(3, '0')}`;
}

/** Poprawne żądanie: strzyżenie krótkie u Kingi, piątek 10:00; każde ma nowy klucz idempotencji. */
export function request(
  overrides: Partial<Record<keyof Model.CreateBookingRequest, unknown>> = {},
): Model.CreateBookingRequest {
  return {
    tenantId: SALON,
    serviceId: 'strzyzenie',
    variantId: 'short',
    staffId: KINGA,
    date: DATE,
    startMin: hm(10),
    clientName: 'Testowa Alicja',
    clientPhone: phone(1),
    consent: true,
    // Jak w formularzu: losowy UUID na każdą próbę.
    idempotencyKey: randomUUID(),
    ...overrides,
  } as Model.CreateBookingRequest;
}

export interface CallOptions {
  now?: number;
  maxAttempts?: number;
  warn?: WarnFn;
}

export function call(raw: unknown, options: CallOptions = {}): Promise<CreateBookingOutcome> {
  return createBookingInFirestore(
    {
      db: db(),
      hmacKey: KEY,
      now: () => options.now ?? NOW,
      ...(options.maxAttempts !== undefined ? { maxAttempts: options.maxAttempts } : {}),
      ...(options.warn ? { warn: options.warn } : {}),
    },
    raw,
  );
}

/** Wywołanie, które ma zostać odrzucone — zwraca `details` z kontraktu. */
export async function refusal(raw: unknown, options: CallOptions = {}): Promise<BookingErrorDetails> {
  try {
    await call(raw, options);
  } catch (error) {
    if (error instanceof BookingError) return error.details;
    throw error;
  }
  throw new Error('Oczekiwano odmowy, a rezerwacja się udała.');
}

/**
 * Udana rezerwacja + kontrola wymagana po KAŻDEJ rezerwacji: `listDaySlots`
 * z `booking-core` na zapisanym dokumencie dnia nie proponuje już tego terminu.
 */
export async function book(
  raw: Model.CreateBookingRequest,
  options: CallOptions = {},
): Promise<Model.CreateBookingResponse> {
  const { response } = await call(raw, options);
  await expectSlotTaken(response, options.now ?? NOW);
  return response;
}

export async function expectSlotTaken(
  response: Model.CreateBookingResponse,
  now: number,
): Promise<void> {
  const d = db();
  const [daySnap, serviceSnap] = await d.getAll(
    d.doc(paths.day(SALON, response.staffId, response.date)),
    d.doc(paths.service(SALON, response.serviceId)),
  );
  const serviceDoc = serviceSnap.data() as Model.Service;
  const variant = serviceDoc.variants.find((v) => v.id === response.variantId)!;
  const slots = listDaySlots({
    date: response.date,
    timezone: TZ,
    now,
    limits: LIMITS,
    weekly: WEEKLY,
    busy: (daySnap.data() as Model.DayIndex).busy,
    segments: variant.segments,
    bufferAfterMin: serviceDoc.bufferAfterMin,
  });
  expect(slots, 'termin nadal proponowany po rezerwacji').not.toContain(response.startMin);
}

// ---------- odczyt i zgodność ----------

export async function bookingsOf(tid: string = SALON): Promise<Model.Booking[]> {
  const snap = await db().collection(paths.bookings(tid)).get();
  return snap.docs.map((doc) => doc.data() as Model.Booking);
}

export async function clientsOf(tid: string = SALON): Promise<Model.Client[]> {
  const snap = await db().collection(paths.clients(tid)).get();
  return snap.docs.map((doc) => doc.data() as Model.Client);
}

export async function dayOf(
  staffId: string,
  date: string = DATE,
  tid: string = SALON,
): Promise<Model.DayIndex | undefined> {
  const snap = await db().doc(paths.day(tid, staffId, date)).get();
  return snap.data() as Model.DayIndex | undefined;
}

export async function countDocs(tid: string = SALON): Promise<Record<string, number>> {
  const d = db();
  const [bookings, clients, days] = await Promise.all([
    d.collection(paths.bookings(tid)).count().get(),
    d.collection(paths.clients(tid)).count().get(),
    d.collectionGroup('days').count().get(),
  ]);
  return {
    bookings: bookings.data().count,
    clients: clients.data().count,
    days: days.data().count,
  };
}

const sortBusy = (busy: Model.BusyInterval[]): Model.BusyInterval[] =>
  [...busy].sort(
    (a, b) => a.startMin - b.startMin || a.endMin - b.endMin || a.ref.localeCompare(b.ref),
  );

/**
 * Kryterium zadania 4: po każdym teście dokument dnia, rezerwacja i karta
 * klientki są zgodne. Stan oczekiwany jest odtwarzany z samych rezerwacji
 * (źródło prawdy) — tak, jak zrobi to `rebuildDayIndex`.
 *
 * `now` — chwila, względem której wpis w `upcomingBookings` jest „przyszły".
 */
export async function expectConsistent(tid: string = SALON, now: number = NOW): Promise<void> {
  const d = db();
  const bookings = await bookingsOf(tid);

  // 1. Dokumenty dni = wpisy `busy` wyliczone z potwierdzonych rezerwacji.
  const expectedDays = new Map<string, Model.BusyInterval[]>();
  for (const b of bookings) {
    expect(b.tenantId).toBe(tid);
    expect(b.startAt.toMillis()).toBe(zonedToInstant(b.date, b.startMin, TZ));
    expect(b.endAt.toMillis()).toBe(zonedToInstant(b.date, b.endMin, TZ));
    expect(b.segments[0].startMin).toBe(b.startMin);
    expect(b.segments.at(-1)!.endMin).toBe(b.endMin);
    if (b.status !== 'confirmed') continue;
    const key = paths.day(tid, b.staffId, b.date);
    const busy = busyForVisit(
      {
        startMin: b.startMin,
        endMin: b.endMin,
        bufferAfterMin: b.bufferAfterMin,
        segments: b.segments,
      },
      b.id,
    );
    expectedDays.set(key, [...(expectedDays.get(key) ?? []), ...busy]);
  }
  const daySnap = await d.collectionGroup('days').get();
  const actualDays = new Map<string, Model.BusyInterval[]>();
  for (const doc of daySnap.docs) {
    if (!doc.ref.path.startsWith(`${paths.tenant(tid)}/`)) continue;
    const day = doc.data() as Model.DayIndex;
    expect(doc.ref.path).toBe(paths.day(tid, day.staffId, day.date));
    // posortowane rosnąco po `startMin`
    expect(day.busy.map((b) => b.startMin)).toEqual(
      [...day.busy.map((b) => b.startMin)].sort((a, b) => a - b),
    );
    // żadne dwa odcinki się nie nakładają (rezerwacje online)
    const sorted = sortBusy(day.busy);
    for (let i = 1; i < sorted.length; i += 1) {
      expect(sorted[i].startMin, `nakładanie w ${doc.ref.path}`).toBeGreaterThanOrEqual(
        sorted[i - 1].endMin,
      );
    }
    // Blokady z panelu nie pochodzą z rezerwacji — porównujemy bez nich.
    const fromBookings = sorted.filter((b) => b.kind !== 'block');
    if (fromBookings.length > 0) actualDays.set(doc.ref.path, fromBookings);
  }
  expect(Object.fromEntries(actualDays)).toEqual(
    Object.fromEntries([...expectedDays].map(([key, busy]) => [key, sortBusy(busy)])),
  );

  // 2. Karty klientek: `upcomingBookings` = przyszłe potwierdzone rezerwacje tej klientki.
  const clients = await clientsOf(tid);
  const clientIds = new Set(clients.map((c) => c.id));
  for (const b of bookings) {
    expect(clientIds.has(b.clientId ?? ''), `rezerwacja ${b.id} bez karty klientki`).toBe(true);
  }
  for (const client of clients) {
    const expected = bookings
      .filter(
        (b) =>
          b.clientId === client.id &&
          b.status === 'confirmed' &&
          zonedToInstant(b.date, b.endMin, TZ) > now,
      )
      .map((b) => ({ bookingId: b.id, date: b.date, endMin: b.endMin }))
      .sort((a, b) => a.bookingId.localeCompare(b.bookingId));
    const actual = [...client.upcomingBookings]
      .filter((u) => zonedToInstant(u.date, u.endMin, TZ) > now)
      .sort((a, b) => a.bookingId.localeCompare(b.bookingId));
    expect(actual, `upcomingBookings klientki ${client.id}`).toEqual(expected);
    expect(client.phone).toMatch(/^\+\d{8,15}$/);
  }
}

/** Cała zawartość bazy emulatora (wszystkie kolekcje, rekurencyjnie) jako jeden napis. */
export async function dumpDatabase(): Promise<string> {
  const out: Record<string, DocumentData> = {};
  const visit = async (collection: CollectionReference): Promise<void> => {
    for (const ref of await collection.listDocuments()) {
      const snap = await ref.get();
      if (snap.exists) out[ref.path] = snap.data()!;
      for (const sub of await ref.listCollections()) await visit(sub);
    }
  };
  for (const root of await db().listCollections()) await visit(root);
  return JSON.stringify(out);
}
