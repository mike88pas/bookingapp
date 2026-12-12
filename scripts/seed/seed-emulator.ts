/**
 * Seed emulatora Firebase na nowym modelu danych (`tenants/{tid}/...`).
 *
 * Uruchomienie (emulatory Firestore i Auth muszą działać):
 *   npm run seed:emulator
 * albo jednorazowo razem z emulatorami:
 *   firebase emulators:exec --only firestore,auth "npm run seed:emulator"
 *
 * ZABEZPIECZENIE: skrypt pisze wyłącznie do emulatorów. Patrz
 * `lockToEmulators()` — adresy muszą być pętlą zwrotną, a pod każdym z nich
 * musi odpowiadać emulator; inaczej skrypt kończy się błędem przed
 * zainicjowaniem Admin SDK.
 *
 * Idempotentny: usuwa poddrzewa wszystkich salonów seeda i zapisuje je od nowa
 * jedną paczką; konta w emulatorze Auth mają stałe UID. Daty przykładowych wizyt
 * liczone są względem dnia uruchomienia (w strefie salonu).
 */
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
// Ta sama funkcja i ten sam stały klucz testowy, których używa `createBooking`
// w emulatorze — karta klientki z seeda ma id, pod którym znajdzie ją serwer.
import { clientIdFor, EMULATOR_HMAC_KEY } from '../../functions/src/booking/identifiers.ts';
import {
  addDays,
  dateInZone,
  dayOfWeek,
  hasErrors,
  validateService,
  validateWeeklyAvailability,
  zonedToInstant,
} from '../../packages/booking-core/src/index.ts';
import { paths, SLOT_STEP_MIN } from '../../packages/shared-types/src/model/index.ts';
import type {
  Booking,
  BookingSegment,
  BusyInterval,
  Client,
  DateString,
  DayIndex,
  MinuteRange,
  StaffClaims,
  StaffPrivate,
  TimeBlock,
  WeeklyAvailability,
} from '../../packages/shared-types/src/model/index.ts';
import { EMULATOR_TEST_SALONS, SALONS } from './seed-data.ts';
import type { SeedBooking, SeedSalon } from './seed-data.ts';

// ------------------------------------------------------------
// 1. Blokada: tylko emulator
// ------------------------------------------------------------

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Ustawia adres emulatora (domyślnie localhost) i odrzuca każdy inny host. */
function requireLoopback(envName: string, defaultPort: number): string {
  const value = process.env[envName]?.trim() || `127.0.0.1:${defaultPort}`;
  const match = /^(.+):(\d{2,5})$/.exec(value);
  if (!match || !LOOPBACK_HOSTS.has(match[1])) {
    throw new Error(
      `${envName}="${value}" nie wskazuje na lokalny emulator. ` +
        'Seed pisze wyłącznie do emulatorów na localhost — przerywam.',
    );
  }
  process.env[envName] = value;
  return value;
}

async function probe(url: string, what: string): Promise<Response> {
  try {
    return await fetch(url, { signal: AbortSignal.timeout(3000) });
  } catch {
    throw new Error(
      `Emulator ${what} nie odpowiada pod ${url}. Uruchom emulatory ` +
        '(`firebase emulators:start --only firestore,auth`) i ponów.',
    );
  }
}

/**
 * Wymusza pracę na emulatorach, ZANIM powstanie instancja Admin SDK:
 * - obie zmienne `*_EMULATOR_HOST` są ustawione na pętlę zwrotną
 *   (Admin SDK kieruje wtedy cały ruch Firestore i Auth pod te adresy);
 * - poświadczenia z otoczenia są usuwane z procesu;
 * - pod oboma adresami musi odpowiadać emulator (punkty końcowe, których
 *   produkcyjne usługi nie mają).
 */
async function lockToEmulators(projectId: string): Promise<void> {
  const firestoreHost = requireLoopback('FIRESTORE_EMULATOR_HOST', 8080);
  const authHost = requireLoopback('FIREBASE_AUTH_EMULATOR_HOST', 9099);
  delete process.env.GOOGLE_APPLICATION_CREDENTIALS;

  const firestore = await probe(`http://${firestoreHost}/`, 'Firestore');
  const body = (await firestore.text()).trim();
  if (!firestore.ok || body !== 'Ok') {
    throw new Error(`Pod ${firestoreHost} nie działa emulator Firestore — przerywam.`);
  }
  const auth = await probe(
    `http://${authHost}/emulator/v1/projects/${projectId}/config`,
    'Auth',
  );
  if (!auth.ok) {
    throw new Error(`Pod ${authHost} nie działa emulator Auth — przerywam.`);
  }
  console.log(`Emulatory: Firestore ${firestoreHost}, Auth ${authHost}, projekt ${projectId}`);
}

// ------------------------------------------------------------
// 2. Daty w strefie salonu — wyłącznie przez silnik `booking-core`
// ------------------------------------------------------------

/** N-ty dzień roboczy (pon.–pt.) po `from`; `n` liczone od 1. */
function nthWorkdayAfter(from: DateString, n: number): DateString {
  let date = from;
  let found = 0;
  while (found < n) {
    date = addDays(date, 1);
    const dow = dayOfWeek(date);
    if (dow !== 'sat' && dow !== 'sun') found += 1;
  }
  return date;
}

/**
 * Chwila odpowiadająca dacie i minucie dnia w strefie salonu. Liczona tą samą
 * funkcją, której używa serwer dla `startAt` / `endAt` (`zonedToInstant`).
 */
function zonedTimestamp(date: DateString, minuteOfDay: number, timezone: string): Timestamp {
  return Timestamp.fromMillis(zonedToInstant(date, minuteOfDay, timezone));
}

// ------------------------------------------------------------
// 3. Budowa dokumentów
// ------------------------------------------------------------

interface TenantDocs {
  /** ścieżka dokumentu → dane */
  docs: Map<string, object>;
  /** kolekcja (etykieta do raportu) → oczekiwana liczba dokumentów */
  expected: Record<string, number>;
  dates: DateString[];
}

function fail(message: string): never {
  throw new Error(`Błąd danych seeda: ${message}`);
}

function withinRanges(interval: MinuteRange, ranges: MinuteRange[]): boolean {
  return ranges.some((r) => interval.startMin >= r.startMin && interval.endMin <= r.endMin);
}

function buildTenantDocs(salon: SeedSalon, now: Timestamp): TenantDocs {
  const tid = salon.tenant.id;
  const timezone = salon.tenant.timezone;
  const today = dateInZone(Date.now(), timezone);
  const docs = new Map<string, object>();

  docs.set(paths.tenant(tid), { ...salon.tenant, createdAt: now, updatedAt: now });

  for (const category of salon.categories) {
    docs.set(paths.category(tid, category.id), category);
  }

  const categoryIds = new Set(salon.categories.map((c) => c.id));
  const staffById = new Map(salon.staff.map((s) => [s.id, s]));
  for (const service of salon.services) {
    if (!categoryIds.has(service.categoryId)) fail(`${service.id}: nieznana kategoria`);
    if (service.staffIds.length === 0) fail(`${service.id}: brak osób`);
    for (const sid of service.staffIds) {
      if (!staffById.has(sid)) fail(`${service.id}: nieznana osoba ${sid}`);
    }
    if (service.bookingMode === 'instant' && service.variants.length === 0) {
      fail(`${service.id}: usługa instant bez wariantu`);
    }
    if (service.bufferAfterMin % SLOT_STEP_MIN !== 0) fail(`${service.id}: bufor poza siatką`);
    for (const variant of service.variants) {
      if (variant.segments.length === 0) fail(`${service.id}/${variant.id}: brak segmentów`);
      for (const segment of variant.segments) {
        if (segment.durationMin <= 0 || segment.durationMin % SLOT_STEP_MIN !== 0) {
          fail(`${service.id}/${variant.id}: czas poza siatką ${SLOT_STEP_MIN} min`);
        }
      }
    }
    // Te same walidatory, przez które dokument przejdzie w transakcji rezerwacji.
    const issues = validateService(service, { slotStepMin: salon.tenant.bookingLimits.slotStepMin });
    if (hasErrors(issues)) {
      fail(`${service.id}: ${issues.map((i) => `${i.path} ${i.code}`).join(', ')}`);
    }
    docs.set(paths.service(tid, service.id), { ...service, updatedAt: now });
  }
  const serviceById = new Map(salon.services.map((s) => [s.id, s]));

  // `consultationServiceId`: tylko przy usłudze „na zapytanie" i tylko na
  // aktywną usługę `instant` tego samego salonu.
  for (const service of salon.services) {
    const targetId = service.consultationServiceId;
    if (targetId === undefined) continue;
    if (service.bookingMode !== 'request') {
      fail(`${service.id}: consultationServiceId przy usłudze, która nie jest „na zapytanie"`);
    }
    const target = serviceById.get(targetId) ?? fail(`${service.id}: nieznana konsultacja ${targetId}`);
    if (target.bookingMode !== 'instant' || !target.active) {
      fail(`${service.id}: konsultacja ${targetId} nie jest rezerwowalna online`);
    }
  }

  for (const person of salon.staff) {
    docs.set(paths.staff(tid, person.id), person);
    const days = salon.weekly[person.id] ?? fail(`${person.id}: brak godzin pracy`);
    if (hasErrors(validateWeeklyAvailability({ days }))) fail(`${person.id}: zepsute godziny pracy`);
    const weekly: WeeklyAvailability = { days, updatedAt: now };
    docs.set(paths.weeklyAvailability(tid, person.id), weekly);
  }

  // Konto bez `staffId` (testowe konto roli `staff`) nie ma profilu ani
  // dokumentu `staffPrivate` — istnieje tylko w emulatorze Auth.
  const accountByStaff = new Map(
    salon.accounts.flatMap((a) => (a.staffId ? [[a.staffId, a] as const] : [])),
  );
  for (const account of accountByStaff.values()) {
    if (!account.staffId) continue;
    if (!staffById.has(account.staffId)) fail(`konto ${account.email}: nieznana osoba`);
    const priv: StaffPrivate = {
      id: account.staffId,
      uid: account.uid,
      loginEmail: account.email,
      updatedAt: now,
    };
    docs.set(paths.staffPrivate(tid, account.staffId), priv);
  }

  // --- klientki ---
  const clients = new Map<string, Client>();
  for (const c of salon.clients) {
    clients.set(c.key, {
      id: clientIdFor(tid, c.phone, EMULATOR_HMAC_KEY),
      name: c.name,
      phone: c.phone,
      ...(c.notes ? { notes: c.notes } : {}),
      noShowCount: 0,
      onlineBookingBlocked: false,
      source: c.source,
      upcomingBookings: [],
      createdAt: now,
      updatedAt: now,
    });
  }

  // --- rezerwacje i blokady → zajętość dni ---
  interface DayEntry extends BusyInterval {
    /** Wpis z panelu może nachodzić na `processing` innej wizyty. */
    fromPanel: boolean;
  }
  const dayEntries = new Map<string, { staffId: string; date: DateString; busy: DayEntry[] }>();
  const dayOf = (staffId: string, date: DateString) => {
    const key = `${staffId}|${date}`;
    let entry = dayEntries.get(key);
    if (!entry) {
      entry = { staffId, date, busy: [] };
      dayEntries.set(key, entry);
    }
    return entry;
  };
  const workingRanges = (staffId: string, date: DateString): MinuteRange[] =>
    salon.weekly[staffId]?.[dayOfWeek(date)] ?? [];

  const toBooking = (seed: SeedBooking): Booking => {
    const service = serviceById.get(seed.serviceId) ?? fail(`${seed.id}: nieznana usługa`);
    const variant =
      service.variants.find((v) => v.id === seed.variantId) ?? fail(`${seed.id}: nieznany wariant`);
    const person = staffById.get(seed.staffId) ?? fail(`${seed.id}: nieznana osoba`);
    if (!service.staffIds.includes(seed.staffId)) fail(`${seed.id}: osoba nie wykonuje usługi`);
    if (seed.startMin % SLOT_STEP_MIN !== 0) fail(`${seed.id}: początek poza siatką`);

    const client = seed.clientKey === null ? null : clients.get(seed.clientKey);
    if (client === undefined) fail(`${seed.id}: nieznana klientka`);
    const clientName = client?.name ?? seed.walkInName ?? fail(`${seed.id}: brak imienia`);

    const date = nthWorkdayAfter(today, seed.workdayOffset);
    const segments: BookingSegment[] = [];
    let cursor = seed.startMin;
    for (const segment of variant.segments) {
      segments.push({ kind: segment.kind, startMin: cursor, endMin: cursor + segment.durationMin });
      cursor += segment.durationMin;
    }
    const endMin = cursor;
    if (!withinRanges({ startMin: seed.startMin, endMin }, workingRanges(seed.staffId, date))) {
      fail(`${seed.id}: wizyta poza godzinami pracy (${date})`);
    }

    return {
      id: seed.id,
      tenantId: tid,
      staffId: seed.staffId,
      staffName: person.displayName,
      clientId: client?.id ?? null,
      clientName,
      clientPhone: client?.phone ?? null,
      serviceId: service.id,
      serviceName: service.name,
      variantId: variant.id,
      variantLabel: variant.label,
      segments,
      bufferAfterMin: service.bufferAfterMin,
      priceGr: variant.priceGr,
      priceType: variant.priceType,
      date,
      startMin: seed.startMin,
      endMin,
      startAt: zonedTimestamp(date, seed.startMin, timezone),
      endAt: zonedTimestamp(date, endMin, timezone),
      status: seed.status,
      source: seed.source,
      ...(seed.clientNote ? { clientNote: seed.clientNote } : {}),
      ...(seed.staffNote ? { staffNote: seed.staffNote } : {}),
      ...(seed.status === 'cancelled'
        ? { cancelledAt: now, cancelledBy: seed.cancelledBy ?? 'staff' }
        : {}),
      createdAt: now,
      updatedAt: now,
    };
  };

  for (const seed of salon.bookings) {
    const booking = toBooking(seed);
    docs.set(paths.booking(tid, booking.id), booking);
    if (booking.status !== 'confirmed') continue; // odwołane nie zajmują czasu

    const day = dayOf(booking.staffId, booking.date);
    const fromPanel = booking.source === 'panel';
    for (const segment of booking.segments) {
      day.busy.push({ ...segment, ref: booking.id, fromPanel });
    }
    if (booking.bufferAfterMin > 0) {
      // Bufor po wizycie zajmuje osobę — w indeksie jako `work`.
      day.busy.push({
        kind: 'work',
        startMin: booking.endMin,
        endMin: booking.endMin + booking.bufferAfterMin,
        ref: booking.id,
        fromPanel,
      });
    }
    if (seed.clientKey !== null) {
      clients.get(seed.clientKey)?.upcomingBookings.push({
        bookingId: booking.id,
        date: booking.date,
        endMin: booking.endMin,
      });
    }
  }

  for (const seed of salon.blocks) {
    if (!staffById.has(seed.staffId)) fail(`${seed.id}: nieznana osoba`);
    const date = nthWorkdayAfter(today, seed.workdayOffset);
    const block: TimeBlock = {
      id: seed.id,
      staffId: seed.staffId,
      date,
      startMin: seed.startMin,
      endMin: seed.endMin,
      ...(seed.note ? { note: seed.note } : {}),
      createdBy: accountByStaff.get(seed.staffId)?.uid ?? salon.accounts[0].uid,
      createdAt: now,
    };
    docs.set(paths.block(tid, block.id), block);
    dayOf(seed.staffId, date).busy.push({
      kind: 'block',
      startMin: seed.startMin,
      endMin: seed.endMin,
      ref: seed.id,
      fromPanel: false,
    });
  }

  for (const client of clients.values()) {
    docs.set(paths.client(tid, client.id), client);
  }

  for (const { staffId, date, busy } of dayEntries.values()) {
    busy.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
    // Kontrola nakładania według docs/model-uslug.md: wpis z panelu może
    // nachodzić tylko na `processing` innej wizyty; reszta to błąd danych.
    for (let i = 0; i < busy.length; i += 1) {
      for (let j = i + 1; j < busy.length; j += 1) {
        const a = busy[i];
        const b = busy[j];
        if (a.ref === b.ref || b.startMin >= a.endMin) continue;
        const allowed =
          (a.fromPanel && b.kind === 'processing') || (b.fromPanel && a.kind === 'processing');
        if (!allowed) fail(`nakładanie ${a.ref} i ${b.ref} (${staffId}, ${date})`);
      }
    }
    const index: DayIndex = {
      date,
      staffId,
      busy: busy.map(({ startMin, endMin, kind, ref }) => ({ startMin, endMin, kind, ref })),
      updatedAt: now,
    };
    docs.set(paths.day(tid, staffId, date), index);
  }

  return {
    docs,
    expected: {
      'tenant (dokument salonu)': 1,
      categories: salon.categories.length,
      services: salon.services.length,
      staff: salon.staff.length,
      staffPrivate: accountByStaff.size,
      'staff/*/availability': salon.staff.length,
      'staff/*/days': dayEntries.size,
      bookings: salon.bookings.length,
      blocks: salon.blocks.length,
      clients: salon.clients.length,
    },
    dates: [...new Set([...dayEntries.values()].map((d) => d.date))].sort(),
  };
}

// ------------------------------------------------------------
// 4. Zapis i kontrola
// ------------------------------------------------------------

async function main(): Promise<void> {
  const projectId = process.env.GCLOUD_PROJECT?.trim() || 'bookingapp-dev';
  await lockToEmulators(projectId);

  const app = initializeApp({ projectId });
  const db = getFirestore(app);
  const auth = getAuth(app);
  const now = Timestamp.now();

  // Najpierw budujemy i sprawdzamy wszystko w pamięci — błąd danych nie
  // zostawia emulatora w stanie połowicznym.
  const built = [...SALONS, ...EMULATOR_TEST_SALONS].map((salon) => ({
    salon,
    ...buildTenantDocs(salon, now),
  }));

  // --- Auth: konta ze stałym UID i custom claims ---
  for (const { salon } of built) {
    for (const account of salon.accounts) {
      const props = {
        email: account.email,
        password: account.password,
        displayName: account.displayName,
        emailVerified: true,
      };
      const existing = await auth.getUserByEmail(account.email).catch(() => null);
      if (existing && existing.uid !== account.uid) await auth.deleteUser(existing.uid);
      try {
        await auth.updateUser(account.uid, props);
      } catch {
        await auth.createUser({ uid: account.uid, ...props });
      }
      const claims: StaffClaims = {
        tenantId: salon.tenant.id,
        role: account.role,
        ...(account.staffId ? { staffId: account.staffId } : {}),
      };
      await auth.setCustomUserClaims(account.uid, { ...claims });
    }
  }

  // --- Firestore: czyścimy poddrzewa salonów seeda, potem jedna paczka ---
  for (const { salon } of built) {
    await db.recursiveDelete(db.doc(paths.tenant(salon.tenant.id)));
  }
  const batch = db.batch();
  for (const { docs } of built) {
    for (const [path, data] of docs) batch.set(db.doc(path), data);
  }
  await batch.commit();

  // --- Kontrola: liczba dokumentów w emulatorze vs oczekiwana ---
  let mismatch = false;
  for (const { salon, expected, dates } of built) {
    const tid = salon.tenant.id;
    const count = async (path: string) => (await db.collection(path).count().get()).data().count;
    const perStaff = async (toPath: (sid: string) => string) => {
      let total = 0;
      for (const person of salon.staff) total += await count(toPath(person.id));
      return total;
    };
    const actual: Record<string, number> = {
      'tenant (dokument salonu)': (await db.doc(paths.tenant(tid)).get()).exists ? 1 : 0,
      categories: await count(paths.categories(tid)),
      services: await count(paths.services(tid)),
      staff: await count(paths.staffList(tid)),
      staffPrivate: await count(`${paths.tenant(tid)}/staffPrivate`),
      'staff/*/availability': await perStaff((sid) => `${paths.staff(tid, sid)}/availability`),
      'staff/*/days': await perStaff((sid) => paths.days(tid, sid)),
      bookings: await count(paths.bookings(tid)),
      blocks: await count(paths.blocks(tid)),
      clients: await count(paths.clients(tid)),
    };

    console.log(`\n${paths.tenant(tid)}  (dni z zajętością: ${dates.join(', ')})`);
    let total = 0;
    for (const [name, want] of Object.entries(expected)) {
      const got = actual[name];
      total += got;
      const ok = got === want;
      if (!ok) mismatch = true;
      console.log(`  ${ok ? 'OK ' : 'ZLE'} ${name.padEnd(26)} ${got}${ok ? '' : ` (oczekiwano ${want})`}`);
    }
    console.log(`  razem dokumentów: ${total}`);
  }

  console.log('\nKonta testowe (tylko emulator Auth):');
  for (const { salon } of built) {
    for (const account of salon.accounts) {
      const user = await auth.getUser(account.uid);
      const claims = JSON.stringify(user.customClaims ?? {});
      console.log(`  ${account.email}  hasło: ${account.password}  uid: ${user.uid}  claims: ${claims}`);
      const got = user.customClaims ?? {};
      if (
        got.tenantId !== salon.tenant.id ||
        got.role !== account.role ||
        got.staffId !== account.staffId
      ) {
        mismatch = true;
      }
    }
  }

  await deleteApp(app);
  if (mismatch) throw new Error('Stan emulatora nie zgadza się z oczekiwanym.');
  console.log('\nSeed OK.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
