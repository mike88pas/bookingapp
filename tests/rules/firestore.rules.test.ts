// Testy reguł Firestore w emulatorze. Uruchamianie: `npm run test:rules`
// (firebase emulators:exec --only firestore). Zwykłe `npm test` ich nie obejmuje.
//
// Dane testowe są zmyślone: żadnych realnych nazwisk ani numerów telefonów.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Model } from '@bookingapp/shared-types';

const { paths } = Model;
type Db = firebase.firestore.Firestore;

// Stały projekt demo: testy nie dotykają danych innego projektu w emulatorze.
const PROJECT_ID = 'demo-bookingapp-rules';

const A = 'salon-a';
const B = 'salon-b';
const SID = 'osoba-1';
const DATE = '2027-01-15';
const CLIENT_ID = 'c0ffee';

let env: RulesTestEnvironment;

// ---------- role ----------

type Actor = 'anonim' | 'personel A (staff)' | 'personel A (owner)' | 'personel B';

function db(actor: Actor): Db {
  switch (actor) {
    case 'anonim':
      return env.unauthenticatedContext().firestore();
    case 'personel A (staff)':
      return env
        .authenticatedContext('uid-staff-a', { tenantId: A, role: 'staff', staffId: SID })
        .firestore();
    case 'personel A (owner)':
      return env.authenticatedContext('uid-owner-a', { tenantId: A, role: 'owner' }).firestore();
    case 'personel B':
      return env
        .authenticatedContext('uid-staff-b', { tenantId: B, role: 'staff', staffId: SID })
        .firestore();
  }
}

const EVERYONE: Actor[] = ['anonim', 'personel A (staff)', 'personel A (owner)', 'personel B'];
const BROWSER_OF_A: Actor[] = ['anonim', 'personel A (staff)', 'personel A (owner)'];
const STAFF_OF_A: Actor[] = ['personel A (staff)', 'personel A (owner)'];

// ---------- dane ----------

const tenantDoc = (tid: string) => ({
  id: tid,
  slug: tid,
  displayName: `Salon ${tid}`,
  timezone: 'Europe/Warsaw',
  locale: 'pl',
  paymentMode: 'none',
  theme: 'nouve',
  domains: [`${tid}.example.test`],
  active: true,
});

const categoryDoc = { name: 'Koloryzacja', order: 1, active: true };

const serviceDoc = {
  name: 'Strzyżenie',
  description: 'Opis testowy',
  categoryId: 'kat-1',
  order: 1,
  active: true,
  staffIds: [SID],
  bookingMode: 'instant',
  variants: [
    {
      id: 'v1',
      label: 'Krótkie',
      segments: [{ kind: 'work', durationMin: 45 }],
      priceGr: null,
      priceType: 'from',
    },
  ],
  bufferAfterMin: 0,
};

const staffDoc = { displayName: 'Osoba Testowa', roleLabel: 'Fryzjerstwo', order: 1, active: true };

const weeklyDoc = {
  days: {
    mon: [{ startMin: 540, endMin: 1080 }],
    tue: [],
    wed: [],
    thu: [],
    fri: [],
    sat: [],
    sun: [],
  },
};

const exceptionDoc = { date: DATE, type: 'closed' };

const dayDoc = {
  date: DATE,
  staffId: SID,
  busy: [{ startMin: 600, endMin: 660, kind: 'work', ref: 'rez-1' }],
};

const clientDoc = {
  name: 'Klientka Testowa',
  phone: '+48000000000', // numer fikcyjny
  email: 'klientka@example.test',
  notes: 'notatka',
  noShowCount: 0,
  onlineBookingBlocked: false,
  source: 'online',
  upcomingBookings: [{ bookingId: 'rez-1', date: DATE, endMin: 660 }],
  createdAt: firebase.firestore.Timestamp.fromMillis(1_700_000_000_000),
  updatedAt: firebase.firestore.Timestamp.fromMillis(1_700_000_000_000),
};

const LEGACY_ROOT = [
  'bookings',
  'trainers',
  'roles',
  'packages',
  'services',
  'availability',
  'availabilityExceptions',
  'vouchers',
  'clients',
  'payments',
  'trainerTokens',
];

/** Dokumenty, do których nikt z przeglądarki nie ma prawa pisać. */
const SERVER_ONLY = [
  { name: 'dokument salonu', path: paths.tenant(A) },
  { name: 'rezerwacja', path: paths.booking(A, 'rez-1') },
  { name: 'dokument dnia', path: paths.day(A, SID, DATE) },
  { name: 'blokada', path: paths.block(A, 'blok-1') },
  { name: 'staffPrivate', path: paths.staffPrivate(A, SID) },
  { name: 'staffSecrets', path: paths.staffSecret(A, SID) },
];

/** Dokumenty prywatne salonu, czytelne tylko dla jego personelu. */
const PRIVATE_READABLE = [
  { name: 'rezerwacja', path: (t: string) => paths.booking(t, 'rez-1') },
  { name: 'klientka', path: (t: string) => paths.client(t, CLIENT_ID) },
  { name: 'blokada', path: (t: string) => paths.block(t, 'blok-1') },
  { name: 'staffPrivate', path: (t: string) => paths.staffPrivate(t, SID) },
];

const PRIVATE_COLLECTIONS = [
  { name: 'rezerwacje', path: (t: string) => paths.bookings(t) },
  { name: 'klientki', path: (t: string) => paths.clients(t) },
  { name: 'blokady', path: (t: string) => paths.blocks(t) },
  { name: 'staffPrivate', path: (t: string) => `tenants/${t}/staffPrivate` },
  { name: 'staffSecrets', path: (t: string) => `tenants/${t}/staffSecrets` },
];

const PUBLIC_DOCS = [
  { name: 'salon', path: paths.tenant(A) },
  { name: 'kategoria', path: paths.category(A, 'kat-1') },
  { name: 'usługa', path: paths.service(A, 'usl-1') },
  { name: 'personel', path: paths.staff(A, SID) },
  { name: 'dostępność tygodniowa', path: paths.weeklyAvailability(A, SID) },
  { name: 'wyjątek', path: paths.exception(A, SID, DATE) },
  { name: 'dokument dnia', path: paths.day(A, SID, DATE) },
];

const PUBLIC_COLLECTIONS = [
  { name: 'kategorie', path: paths.categories(A) },
  { name: 'usługi', path: paths.services(A) },
  { name: 'personel', path: paths.staffList(A) },
  { name: 'wyjątki', path: paths.exceptions(A, SID) },
  { name: 'dokumenty dni', path: paths.days(A, SID) },
];

async function seed(): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const admin = ctx.firestore();
    const batch = admin.batch();
    for (const tid of [A, B]) {
      batch.set(admin.doc(paths.tenant(tid)), tenantDoc(tid));
      batch.set(admin.doc(paths.category(tid, 'kat-1')), categoryDoc);
      batch.set(admin.doc(paths.service(tid, 'usl-1')), serviceDoc);
      batch.set(admin.doc(paths.staff(tid, SID)), staffDoc);
      batch.set(admin.doc(paths.weeklyAvailability(tid, SID)), weeklyDoc);
      batch.set(admin.doc(paths.exception(tid, SID, DATE)), exceptionDoc);
      batch.set(admin.doc(paths.day(tid, SID, DATE)), dayDoc);
      batch.set(admin.doc(paths.staffPrivate(tid, SID)), {
        uid: null,
        loginEmail: 'osoba@example.test',
      });
      batch.set(admin.doc(paths.staffSecret(tid, SID)), { googleRefreshToken: 'fikcyjny-token' });
      batch.set(admin.doc(paths.booking(tid, 'rez-1')), {
        staffId: SID,
        date: DATE,
        clientId: CLIENT_ID,
        status: 'confirmed',
      });
      batch.set(admin.doc(paths.block(tid, 'blok-1')), {
        staffId: SID,
        date: DATE,
        startMin: 720,
        endMin: 750,
      });
      batch.set(admin.doc(paths.client(tid, CLIENT_ID)), clientDoc);
      // Ścieżki, których model nie przewiduje — muszą pozostać zamknięte.
      batch.set(admin.doc(`tenants/${tid}/staff/${SID}/notatki/n1`), { text: 'x' });
      batch.set(admin.doc(`tenants/${tid}/staff/${SID}/availability/inny`), weeklyDoc);
      batch.set(admin.doc(`tenants/${tid}/sekrety/s1`), { text: 'x' });
    }
    for (const col of LEGACY_ROOT) {
      batch.set(admin.doc(`${col}/stary-1`), { tenantId: A, clientId: 'uid-staff-a' });
    }
    batch.set(admin.doc('roles/uid-staff-a'), { tenantId: A, role: 'tenant_admin' });
    batch.set(admin.doc('roles/uid-owner-a'), { tenantId: A, role: 'super_admin' });
    await batch.commit();
  });
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      // FIRESTORE_RULES_FILE: inny plik reguł, np. celowo zepsuta kopia do sprawdzenia,
      // że testy naprawdę wykrywają błąd.
      rules: readFileSync(
        path.resolve(process.cwd(), process.env.FIRESTORE_RULES_FILE ?? 'firestore.rules'),
        'utf8',
      ),
    },
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await seed();
});

afterAll(async () => {
  await env?.cleanup();
});

// ============================================================

describe('odczyt publiczny', () => {
  it.each(PUBLIC_DOCS)('anonim czyta: $name', async ({ path: p }) => {
    const snap = await assertSucceeds(db('anonim').doc(p).get());
    expect(snap.exists).toBe(true);
  });

  it.each(PUBLIC_COLLECTIONS)('anonim listuje: $name', async ({ path: p }) => {
    const snap = await assertSucceeds(db('anonim').collection(p).get());
    expect(snap.size).toBeGreaterThan(0);
  });

  it('anonim znajduje salon po domenie (array-contains)', async () => {
    const snap = await assertSucceeds(
      db('anonim')
        .collection('tenants')
        .where('domains', 'array-contains', `${A}.example.test`)
        .get(),
    );
    expect(snap.docs.map((d) => d.id)).toEqual([A]);
  });

  it('anonim czyta dokumenty dni zapytaniem zakresowym po dacie', async () => {
    const snap = await assertSucceeds(
      db('anonim')
        .collection(paths.days(A, SID))
        .where('date', '>=', '2027-01-01')
        .where('date', '<=', '2027-01-31')
        .get(),
    );
    expect(snap.size).toBe(1);
  });

  it('personel obcego salonu też czyta dane publiczne', async () => {
    await assertSucceeds(db('personel B').doc(paths.service(A, 'usl-1')).get());
    await assertSucceeds(db('personel B').doc(paths.day(A, SID, DATE)).get());
  });
});

describe('odczyt danych prywatnych', () => {
  it.each(PRIVATE_READABLE)('anonim nie czyta: $name', async ({ path: p }) => {
    await assertFails(db('anonim').doc(p(A)).get());
  });

  it.each(PRIVATE_COLLECTIONS)('anonim nie listuje: $name', async ({ path: p }) => {
    await assertFails(db('anonim').collection(p(A)).get());
  });

  it.each(PRIVATE_READABLE)('personel czyta we własnym salonie: $name', async ({ path: p }) => {
    for (const actor of STAFF_OF_A) {
      const snap = await assertSucceeds(db(actor).doc(p(A)).get());
      expect(snap.exists).toBe(true);
    }
  });

  it('personel listuje rezerwacje, klientki i blokady własnego salonu', async () => {
    for (const actor of STAFF_OF_A) {
      await assertSucceeds(db(actor).collection(paths.bookings(A)).get());
      await assertSucceeds(db(actor).collection(paths.clients(A)).get());
      await assertSucceeds(db(actor).collection(paths.blocks(A)).get());
    }
  });

  it.each(EVERYONE)('staffSecrets nie czyta nikt: %s', async (actor) => {
    await assertFails(db(actor).doc(paths.staffSecret(A, SID)).get());
    await assertFails(db(actor).doc(paths.staffSecret(B, SID)).get());
    await assertFails(db(actor).collection(`tenants/${A}/staffSecrets`).get());
  });

  it.each(EVERYONE)('zapytania collectionGroup są zamknięte: %s', async (actor) => {
    for (const group of ['bookings', 'clients', 'staffPrivate', 'staffSecrets', 'blocks']) {
      await assertFails(db(actor).collectionGroup(group).get());
    }
  });
});

describe('zapis tylko przez serwer', () => {
  describe.each(BROWSER_OF_A)('%s', (actor) => {
    it.each(SERVER_ONLY)('nie nadpisuje: $name', async ({ path: p }) => {
      await assertFails(db(actor).doc(p).set({ x: 1 }));
    });

    it.each(SERVER_ONLY)('nie aktualizuje: $name', async ({ path: p }) => {
      await assertFails(db(actor).doc(p).update({ x: 1 }));
    });

    it.each(SERVER_ONLY)('nie usuwa: $name', async ({ path: p }) => {
      await assertFails(db(actor).doc(p).delete());
    });

    it('nie tworzy nowych dokumentów w kolekcjach serwera', async () => {
      await assertFails(db(actor).doc(paths.tenant('nowy-salon')).set(tenantDoc('nowy-salon')));
      await assertFails(db(actor).collection(paths.bookings(A)).add({ staffId: SID, date: DATE }));
      await assertFails(db(actor).doc(paths.day(A, SID, '2027-02-01')).set(dayDoc));
      await assertFails(db(actor).collection(paths.blocks(A)).add({ staffId: SID, date: DATE }));
      await assertFails(db(actor).doc(paths.staffPrivate(A, 'nowa')).set({ loginEmail: 'x' }));
      await assertFails(db(actor).doc(paths.staffSecret(A, 'nowa')).set({ t: 'x' }));
      await assertFails(db(actor).doc(paths.client(A, 'nowa')).set(clientDoc));
    });
  });
});

describe('izolacja salonów', () => {
  it.each(PRIVATE_READABLE)('personel A nie czyta w salonie B: $name', async ({ path: p }) => {
    for (const actor of STAFF_OF_A) {
      await assertFails(db(actor).doc(p(B)).get());
    }
  });

  it.each(PRIVATE_COLLECTIONS)('personel A nie listuje w salonie B: $name', async ({ path: p }) => {
    for (const actor of STAFF_OF_A) {
      await assertFails(db(actor).collection(p(B)).get());
    }
  });

  it.each(STAFF_OF_A)('%s nie pisze niczego w salonie B', async (actor) => {
    const d = db(actor);
    await assertFails(d.doc(paths.service(B, 'usl-1')).update({ name: 'Przejęta' }));
    await assertFails(d.doc(paths.service(B, 'usl-nowa')).set(serviceDoc));
    await assertFails(d.doc(paths.service(B, 'usl-1')).delete());
    await assertFails(d.doc(paths.category(B, 'kat-1')).update({ name: 'Przejęta' }));
    await assertFails(d.doc(paths.category(B, 'kat-nowa')).set(categoryDoc));
    await assertFails(d.doc(paths.staff(B, SID)).update({ displayName: 'Przejęta' }));
    await assertFails(d.doc(paths.weeklyAvailability(B, SID)).set(weeklyDoc));
    await assertFails(d.doc(paths.exception(B, SID, DATE)).set(exceptionDoc));
    await assertFails(d.doc(paths.exception(B, SID, DATE)).delete());
    await assertFails(d.doc(paths.client(B, CLIENT_ID)).update({ notes: 'obca notatka' }));
    await assertFails(d.doc(paths.booking(B, 'rez-1')).update({ status: 'cancelled' }));
    await assertFails(d.doc(paths.day(B, SID, DATE)).set(dayDoc));
    await assertFails(d.doc(paths.block(B, 'blok-1')).delete());
    await assertFails(d.doc(paths.tenant(B)).update({ displayName: 'Przejęty' }));
  });
});

describe('claims', () => {
  const attempt = async (d: Db) => {
    await assertFails(d.doc(paths.booking(A, 'rez-1')).get());
    await assertFails(d.doc(paths.client(A, CLIENT_ID)).get());
    await assertFails(d.doc(paths.staffPrivate(A, SID)).get());
    await assertFails(d.doc(paths.service(A, 'usl-1')).update({ name: 'Zmiana' }));
    await assertFails(d.doc(paths.client(A, CLIENT_ID)).update({ notes: 'x' }));
  };

  it('zalogowany bez claims nie ma uprawnień personelu', async () => {
    await attempt(env.authenticatedContext('uid-bez-claims').firestore());
  });

  it('claim tenantId bez roli nie wystarcza', async () => {
    await attempt(env.authenticatedContext('uid-x', { tenantId: A }).firestore());
  });

  it('rola bez tenantId nie wystarcza', async () => {
    await attempt(env.authenticatedContext('uid-x', { role: 'owner' }).firestore());
  });

  it.each(['client', 'trainer', 'tenant_admin', 'super_admin', ''])(
    'nieznana rola „%s" nie daje dostępu',
    async (role) => {
      await attempt(env.authenticatedContext('uid-x', { tenantId: A, role }).firestore());
    },
  );

  it('dokument roles/{uid} ze starego modelu nie nadaje uprawnień', async () => {
    // W seedzie istnieje roles/uid-staff-a z rolą tenant_admin; konto bez claims.
    await attempt(env.authenticatedContext('uid-staff-a').firestore());
  });
});

describe.each(STAFF_OF_A)('edycja we własnym salonie: %s', (actor) => {
  it('tworzy, edytuje i usuwa usługę', async () => {
    const ref = db(actor).doc(paths.service(A, 'usl-nowa'));
    await assertSucceeds(ref.set({ ...serviceDoc, id: 'usl-nowa' }));
    await assertSucceeds(ref.update({ name: 'Nowa nazwa', bookingMode: 'request' }));
    await assertSucceeds(
      ref.update({ updatedAt: firebase.firestore.FieldValue.serverTimestamp() }),
    );
    await assertSucceeds(ref.delete());
  });

  it('tworzy, edytuje i usuwa kategorię', async () => {
    const ref = db(actor).doc(paths.category(A, 'kat-nowa'));
    await assertSucceeds(ref.set(categoryDoc));
    await assertSucceeds(ref.update({ name: 'Pielęgnacja', order: 2 }));
    await assertSucceeds(ref.delete());
  });

  it('tworzy i edytuje publiczny dokument personelu', async () => {
    const ref = db(actor).doc(paths.staff(A, 'osoba-2'));
    await assertSucceeds(ref.set(staffDoc));
    await assertSucceeds(ref.update({ bio: 'Opis', active: false }));
  });

  it('tworzy i edytuje dostępność tygodniową', async () => {
    const ref = db(actor).doc(paths.weeklyAvailability(A, 'osoba-2'));
    await assertSucceeds(ref.set(weeklyDoc));
    await assertSucceeds(
      db(actor)
        .doc(paths.weeklyAvailability(A, SID))
        .update({ 'days.tue': [{ startMin: 600, endMin: 960 }] }),
    );
  });

  it('tworzy, edytuje i usuwa wyjątek', async () => {
    const ref = db(actor).doc(paths.exception(A, SID, '2027-02-10'));
    await assertSucceeds(ref.set({ date: '2027-02-10', type: 'closed' }));
    await assertSucceeds(
      ref.set({ date: '2027-02-10', type: 'custom', ranges: [{ startMin: 600, endMin: 840 }] }),
    );
    await assertSucceeds(ref.delete());
  });
});

describe('walidacja kształtu przy zapisach personelu', () => {
  const d = () => db('personel A (owner)');

  it('usługa: odrzuca złe typy pól', async () => {
    const ref = d().doc(paths.service(A, 'usl-1'));
    await assertFails(ref.update({ staffIds: 'osoba-1' }));
    await assertFails(ref.update({ bookingMode: 'auto' }));
    await assertFails(ref.update({ variants: {} }));
    await assertFails(ref.update({ name: '' }));
    await assertFails(ref.update({ active: 'tak' }));
    await assertFails(ref.update({ bufferAfterMin: -15 }));
    await assertFails(ref.update({ bufferAfterMin: 7.5 }));
    await assertFails(ref.update({ id: 'inne-id' }));
    await assertFails(d().doc(paths.service(A, 'usl-pusta')).set({ name: 'Tylko nazwa' }));
  });

  it('kategoria i personel: odrzuca złe typy pól', async () => {
    await assertFails(d().doc(paths.category(A, 'kat-1')).update({ name: 5 }));
    await assertFails(d().doc(paths.category(A, 'kat-1')).update({ active: null }));
    await assertFails(d().doc(paths.staff(A, SID)).update({ displayName: '' }));
    await assertFails(d().doc(paths.staff(A, SID)).update({ order: 'pierwsza' }));
  });

  it('dostępność: tylko dokument „weekly" z mapą dni tygodnia', async () => {
    await assertFails(d().doc(paths.weeklyAvailability(A, SID)).set({ days: [] }));
    await assertFails(d().doc(paths.weeklyAvailability(A, SID)).set({ days: { poniedzialek: [] } }));
    await assertFails(d().doc(`tenants/${A}/staff/${SID}/availability/inny`).set(weeklyDoc));
  });

  it('wyjątek: data w id i w polu musi być zgodna, typ z listy', async () => {
    await assertFails(
      d().doc(paths.exception(A, SID, '2027-02-10')).set({ date: '2027-02-11', type: 'closed' }),
    );
    await assertFails(d().doc(paths.exception(A, SID, 'jutro')).set({ date: 'jutro', type: 'closed' }));
    await assertFails(
      d().doc(paths.exception(A, SID, '2027-02-10')).set({ date: '2027-02-10', type: 'urlop' }),
    );
    await assertFails(
      d().doc(paths.exception(A, SID, '2027-02-10')).set({ date: '2027-02-10', type: 'custom' }),
    );
  });
});

describe('karta klientki', () => {
  describe.each(STAFF_OF_A)('%s', (actor) => {
    const ref = () => db(actor).doc(paths.client(A, CLIENT_ID));

    it('aktualizuje pola name, email, notes, allergyNotes', async () => {
      await assertSucceeds(ref().update({ name: 'Nowe Imię' }));
      await assertSucceeds(ref().update({ email: 'nowy@example.test' }));
      await assertSucceeds(ref().update({ notes: 'nowa notatka' }));
      await assertSucceeds(ref().update({ allergyNotes: 'notatka testowa' }));
      await assertSucceeds(
        ref().update({ name: 'A', email: 'a@example.test', notes: 'n', allergyNotes: 'a' }),
      );
    });

    it('usuwa pole opcjonalne (email)', async () => {
      await assertSucceeds(ref().update({ email: firebase.firestore.FieldValue.delete() }));
    });

    it('ustawia updatedAt wyłącznie na czas serwera', async () => {
      await assertSucceeds(
        ref().update({
          notes: 'z czasem serwera',
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        }),
      );
      await assertFails(
        ref().update({
          notes: 'z własnym czasem',
          updatedAt: firebase.firestore.Timestamp.fromMillis(1_800_000_000_000),
        }),
      );
    });

    it.each([
      ['phone', { phone: '+48000000001' }],
      ['noShowCount', { noShowCount: 5 }],
      ['upcomingBookings', { upcomingBookings: [] }],
      ['onlineBookingBlocked', { onlineBookingBlocked: true }],
      ['source', { source: 'panel' }],
      ['createdAt', { createdAt: firebase.firestore.FieldValue.serverTimestamp() }],
      ['pole spoza modelu', { vip: true }],
    ])('nie zmienia pola: %s', async (_name, patch) => {
      await assertFails(ref().update(patch));
      // Także przemycone razem z polem dozwolonym.
      await assertFails(ref().update({ notes: 'x', ...patch }));
    });

    it('nie usuwa pól serwera ani nazwy', async () => {
      await assertFails(ref().update({ phone: firebase.firestore.FieldValue.delete() }));
      await assertFails(ref().update({ upcomingBookings: firebase.firestore.FieldValue.delete() }));
      await assertFails(ref().update({ name: firebase.firestore.FieldValue.delete() }));
    });

    it('nie zapisuje złych typów w polach dozwolonych', async () => {
      await assertFails(ref().update({ name: '' }));
      await assertFails(ref().update({ name: 7 }));
      await assertFails(ref().update({ notes: ['a'] }));
      await assertFails(ref().update({ allergyNotes: { a: 1 } }));
      await assertFails(ref().update({ email: 1 }));
    });

    it('nie nadpisuje całej karty przez set() ze zmienionym telefonem', async () => {
      await assertFails(ref().set({ ...clientDoc, phone: '+48000000001' }));
    });

    it('nie tworzy ani nie usuwa klientki', async () => {
      await assertFails(db(actor).doc(paths.client(A, 'nowa')).set(clientDoc));
      await assertFails(ref().delete());
    });
  });

  it('anonim nie aktualizuje klientki', async () => {
    await assertFails(db('anonim').doc(paths.client(A, CLIENT_ID)).update({ notes: 'x' }));
  });
});

describe('zapis publicznych danych przez anonima', () => {
  it('anonim nie pisze do usług, kategorii, personelu ani grafiku', async () => {
    const d = db('anonim');
    await assertFails(d.doc(paths.service(A, 'usl-1')).update({ name: 'x' }));
    await assertFails(d.doc(paths.service(A, 'usl-nowa')).set(serviceDoc));
    await assertFails(d.doc(paths.service(A, 'usl-1')).delete());
    await assertFails(d.doc(paths.category(A, 'kat-nowa')).set(categoryDoc));
    await assertFails(d.doc(paths.staff(A, SID)).update({ displayName: 'x' }));
    await assertFails(d.doc(paths.weeklyAvailability(A, SID)).set(weeklyDoc));
    await assertFails(d.doc(paths.exception(A, SID, '2027-02-10')).set(exceptionDoc));
  });
});

describe('domyślna odmowa', () => {
  describe.each(EVERYONE)('%s', (actor) => {
    it.each(LEGACY_ROOT)('stara kolekcja główna „%s" jest zamknięta', async (col) => {
      const d = db(actor);
      await assertFails(d.doc(`${col}/stary-1`).get());
      await assertFails(d.collection(col).get());
      await assertFails(d.collection(col).where('tenantId', '==', A).get());
      await assertFails(d.doc(`${col}/nowy`).set({ tenantId: A, status: 'pending_payment' }));
      await assertFails(d.doc(`${col}/stary-1`).update({ x: 1 }));
      await assertFails(d.doc(`${col}/stary-1`).delete());
    });

    it('nie czyta własnego dokumentu roles/{uid}', async () => {
      await assertFails(db(actor).doc('roles/uid-staff-a').get());
      await assertFails(db(actor).doc('roles/uid-owner-a').get());
    });

    it('ścieżki spoza modelu wewnątrz salonu są zamknięte', async () => {
      const d = db(actor);
      await assertFails(d.doc(`tenants/${A}/staff/${SID}/notatki/n1`).get());
      await assertFails(d.doc(`tenants/${A}/staff/${SID}/notatki/n2`).set({ text: 'x' }));
      await assertFails(d.doc(`tenants/${A}/staff/${SID}/availability/inny`).get());
      await assertFails(d.collection(`tenants/${A}/staff/${SID}/availability`).get());
      await assertFails(d.doc(`tenants/${A}/sekrety/s1`).get());
      await assertFails(d.doc(`tenants/${A}/sekrety/s2`).set({ text: 'x' }));
      await assertFails(d.doc('inna-kolekcja/x').set({ text: 'x' }));
    });
  });
});
