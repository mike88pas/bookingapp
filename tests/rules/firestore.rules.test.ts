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
/** Druga osoba w każdym salonie — „cudzy" profil i grafik dla konta z `staffId == SID`. */
const OTHER_SID = 'osoba-2';
const DATE = '2027-01-15';
const CLIENT_ID = 'c0ffee';

let env: RulesTestEnvironment;

// ---------- role ----------

type Actor =
  | 'anonim'
  | 'personel A (staff)'
  | 'personel A (owner)'
  | 'personel B'
  | 'personel A (staff bez staffId)'
  | 'właścicielka B';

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
    case 'personel A (staff bez staffId)':
      return env.authenticatedContext('uid-staff-a2', { tenantId: A, role: 'staff' }).firestore();
    case 'właścicielka B':
      // To samo `staffId` co osoba w salonie A — nie może dawać praw w A.
      return env
        .authenticatedContext('uid-owner-b', { tenantId: B, role: 'owner', staffId: SID })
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
  allergyNotes: 'notatka testowa o alergii',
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
      batch.set(admin.doc(paths.staff(tid, OTHER_SID)), { ...staffDoc, displayName: 'Druga Osoba' });
      batch.set(admin.doc(paths.weeklyAvailability(tid, OTHER_SID)), weeklyDoc);
      batch.set(admin.doc(paths.exception(tid, OTHER_SID, DATE)), exceptionDoc);
      batch.set(admin.doc(paths.staffPrivate(tid, OTHER_SID)), {
        uid: null,
        loginEmail: 'druga@example.test',
      });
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

const NEW_SID = 'osoba-3';
const customException = {
  date: '2027-02-10',
  type: 'custom',
  ranges: [{ startMin: 600, endMin: 840 }],
};

describe('rola owner: zarządzanie salonem', () => {
  const d = () => db('personel A (owner)');

  it('tworzy, edytuje i usuwa usługę', async () => {
    const ref = d().doc(paths.service(A, 'usl-nowa'));
    await assertSucceeds(ref.set({ ...serviceDoc, id: 'usl-nowa' }));
    await assertSucceeds(ref.update({ name: 'Nowa nazwa', bookingMode: 'request' }));
    await assertSucceeds(
      ref.update({ updatedAt: firebase.firestore.FieldValue.serverTimestamp() }),
    );
    await assertSucceeds(ref.delete());
  });

  it('usługa bezpłatna: wariant z ceną 0 zapisuje się i wraca do anonima jako liczba 0, nie null', async () => {
    const free = {
      ...serviceDoc,
      id: 'usl-bezplatna',
      variants: [{ ...serviceDoc.variants[0], priceGr: 0, priceType: 'fixed' }],
    };
    const ref = d().doc(paths.service(A, 'usl-bezplatna'));
    await assertSucceeds(ref.set(free));
    // Zmiana ceny nieznanej (null) na bezpłatną (0) w istniejącej usłudze.
    await assertSucceeds(d().doc(paths.service(A, 'usl-1')).update({ variants: free.variants }));
    for (const id of ['usl-bezplatna', 'usl-1']) {
      const snap = await assertSucceeds(db('anonim').doc(paths.service(A, id)).get());
      expect(snap.data()?.variants[0].priceGr).toBe(0);
      expect(snap.data()?.variants[0].priceType).toBe('fixed');
    }
  });

  it('tworzy, edytuje i usuwa kategorię', async () => {
    const ref = d().doc(paths.category(A, 'kat-nowa'));
    await assertSucceeds(ref.set(categoryDoc));
    await assertSucceeds(ref.update({ name: 'Pielęgnacja', order: 2 }));
    await assertSucceeds(ref.delete());
  });

  it('tworzy i edytuje publiczny dokument dowolnej osoby', async () => {
    const ref = d().doc(paths.staff(A, NEW_SID));
    await assertSucceeds(ref.set(staffDoc));
    await assertSucceeds(ref.update({ bio: 'Opis' }));
    await assertSucceeds(d().doc(paths.staff(A, SID)).update({ roleLabel: 'Koloryzacja' }));
    await assertSucceeds(d().doc(paths.staff(A, OTHER_SID)).update({ order: 5 }));
  });

  it('dezaktywuje osobę przez active: false', async () => {
    await assertSucceeds(d().doc(paths.staff(A, SID)).update({ active: false }));
  });

  it('zmienia active i order dowolnej osoby, także razem z polami opisowymi', async () => {
    for (const sid of [SID, OTHER_SID]) {
      const ref = d().doc(paths.staff(A, sid));
      await assertSucceeds(ref.update({ active: false }));
      await assertSucceeds(ref.update({ order: 9 }));
      await assertSucceeds(ref.update({ active: true, order: 2, bio: 'Opis' }));
    }
  });

  it('owner z własnym staffId zmienia active i order we własnym profilu', async () => {
    const own = env
      .authenticatedContext('uid-owner-a2', { tenantId: A, role: 'owner', staffId: OTHER_SID })
      .firestore();
    const ref = own.doc(paths.staff(A, OTHER_SID));
    await assertSucceeds(ref.update({ active: false }));
    await assertSucceeds(ref.update({ active: true, order: 3, displayName: 'Nowe Imię' }));
  });

  it('nie usuwa twardo dokumentu personelu', async () => {
    await assertFails(d().doc(paths.staff(A, SID)).delete());
    await assertFails(d().doc(paths.staff(A, OTHER_SID)).delete());
  });

  it('tworzy, edytuje i usuwa dostępność tygodniową dowolnej osoby', async () => {
    const ref = d().doc(paths.weeklyAvailability(A, NEW_SID));
    await assertSucceeds(ref.set(weeklyDoc));
    await assertSucceeds(ref.delete());
    await assertSucceeds(
      d()
        .doc(paths.weeklyAvailability(A, SID))
        .update({ 'days.tue': [{ startMin: 600, endMin: 960 }] }),
    );
    await assertSucceeds(d().doc(paths.weeklyAvailability(A, OTHER_SID)).set(weeklyDoc));
  });

  it('tworzy, edytuje i usuwa wyjątek dowolnej osoby', async () => {
    for (const sid of [SID, OTHER_SID]) {
      const ref = d().doc(paths.exception(A, sid, '2027-02-10'));
      await assertSucceeds(ref.set({ date: '2027-02-10', type: 'closed' }));
      await assertSucceeds(ref.set(customException));
      await assertSucceeds(ref.delete());
    }
  });

  it('owner z własnym staffId edytuje także profil i grafik innej osoby', async () => {
    // Układ z Atelier Nouvé: dwie współwłaścicielki, każda ze swoim staffId.
    const own = env
      .authenticatedContext('uid-owner-a2', { tenantId: A, role: 'owner', staffId: OTHER_SID })
      .firestore();
    await assertSucceeds(own.doc(paths.staff(A, SID)).update({ bio: 'Opis' }));
    await assertSucceeds(own.doc(paths.weeklyAvailability(A, SID)).set(weeklyDoc));
    await assertSucceeds(own.doc(paths.exception(A, SID, '2027-02-10')).set(customException));
    await assertSucceeds(own.doc(paths.service(A, 'usl-1')).update({ name: 'Zmiana' }));
    await assertFails(own.doc(paths.staff(A, OTHER_SID)).delete());
  });
});

describe('rola staff: tylko własny profil i grafik', () => {
  const d = () => db('personel A (staff)');

  it('nie tworzy, nie edytuje ani nie usuwa usługi', async () => {
    await assertFails(d().doc(paths.service(A, 'usl-nowa')).set({ ...serviceDoc, id: 'usl-nowa' }));
    await assertFails(d().doc(paths.service(A, 'usl-1')).update({ name: 'Zmiana' }));
    await assertFails(d().doc(paths.service(A, 'usl-1')).update({ active: false }));
    await assertFails(d().doc(paths.service(A, 'usl-1')).set(serviceDoc));
    await assertFails(d().doc(paths.service(A, 'usl-1')).delete());
  });

  it('nie tworzy, nie edytuje ani nie usuwa kategorii', async () => {
    await assertFails(d().doc(paths.category(A, 'kat-nowa')).set(categoryDoc));
    await assertFails(d().doc(paths.category(A, 'kat-1')).update({ name: 'Zmiana' }));
    await assertFails(d().doc(paths.category(A, 'kat-1')).set(categoryDoc));
    await assertFails(d().doc(paths.category(A, 'kat-1')).delete());
  });

  it('edytuje własny profil', async () => {
    const ref = d().doc(paths.staff(A, SID));
    await assertSucceeds(ref.update({ bio: 'Mój opis', photoUrl: 'https://example.test/ja.jpg' }));
    await assertSucceeds(ref.update({ displayName: 'Nowe Imię', roleLabel: 'Koloryzacja' }));
  });

  it('własny profil: zmienia bio i displayName, także pełnym zapisem bez zmiany active i order', async () => {
    const ref = d().doc(paths.staff(A, SID));
    await assertSucceeds(ref.update({ bio: 'Mój opis' }));
    await assertSucceeds(ref.update({ displayName: 'Nowe Imię' }));
    await assertSucceeds(ref.update({ bio: 'Inny opis', displayName: 'Jeszcze Inne Imię' }));
    // Te same wartości `active` i `order` co w bazie to nie jest zmiana.
    await assertSucceeds(ref.update({ bio: 'Opis', active: staffDoc.active, order: staffDoc.order }));
    await assertSucceeds(ref.set({ ...staffDoc, bio: 'Opis po pełnym zapisie' }));
  });

  it('własny profil: nie zmienia active', async () => {
    const ref = d().doc(paths.staff(A, SID));
    await assertFails(ref.update({ active: false }));
    await assertFails(ref.update({ bio: 'Mój opis', active: false }));
    await assertFails(ref.update({ displayName: 'Nowe Imię', active: false }));
    await assertFails(ref.set({ ...staffDoc, bio: 'Mój opis', active: false }));
  });

  it('własny profil: nie zmienia order', async () => {
    const ref = d().doc(paths.staff(A, SID));
    await assertFails(ref.update({ order: 0 }));
    await assertFails(ref.update({ bio: 'Mój opis', order: 0 }));
    await assertFails(ref.update({ displayName: 'Nowe Imię', order: 0 }));
    await assertFails(ref.update({ bio: 'Mój opis', active: false, order: 0 }));
    await assertFails(ref.set({ ...staffDoc, bio: 'Mój opis', order: 0 }));
  });

  it('własny profil: osoba zdezaktywowana przez właścicielkę nie reaktywuje się sama', async () => {
    await assertSucceeds(
      db('personel A (owner)').doc(paths.staff(A, SID)).update({ active: false, order: 7 }),
    );
    const ref = d().doc(paths.staff(A, SID));
    await assertFails(ref.update({ active: true }));
    await assertFails(ref.update({ bio: 'Wracam', active: true }));
    await assertFails(ref.update({ bio: 'Wracam', order: 1 }));
    await assertFails(ref.set(staffDoc));
    // Pola opisowe nadal wolno jej zmieniać; `active` i `order` zostają po staremu.
    await assertSucceeds(ref.update({ bio: 'Opis', displayName: 'Nowe Imię' }));
    const snap = await assertSucceeds(ref.get());
    expect(snap.get('active')).toBe(false);
    expect(snap.get('order')).toBe(7);
  });

  it('nie edytuje cudzego profilu', async () => {
    const ref = d().doc(paths.staff(A, OTHER_SID));
    await assertFails(ref.update({ bio: 'Cudzy opis' }));
    await assertFails(ref.update({ active: false }));
    await assertFails(ref.set(staffDoc));
  });

  it('nie tworzy dokumentu personelu, także pod własnym staffId', async () => {
    await assertFails(d().doc(paths.staff(A, NEW_SID)).set(staffDoc));
    const bezProfilu = env
      .authenticatedContext('uid-staff-a3', { tenantId: A, role: 'staff', staffId: NEW_SID })
      .firestore();
    await assertFails(bezProfilu.doc(paths.staff(A, NEW_SID)).set(staffDoc));
  });

  it('nie usuwa dokumentu personelu, także własnego', async () => {
    await assertFails(d().doc(paths.staff(A, SID)).delete());
    await assertFails(d().doc(paths.staff(A, OTHER_SID)).delete());
  });

  it('edytuje własną dostępność tygodniową', async () => {
    const ref = d().doc(paths.weeklyAvailability(A, SID));
    await assertSucceeds(ref.update({ 'days.tue': [{ startMin: 600, endMin: 960 }] }));
    await assertSucceeds(
      ref.set({ ...weeklyDoc, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }),
    );
    await assertSucceeds(ref.delete());
    await assertSucceeds(ref.set(weeklyDoc));
  });

  it('tworzy, edytuje i usuwa własny wyjątek', async () => {
    const ref = d().doc(paths.exception(A, SID, '2027-02-10'));
    await assertSucceeds(ref.set({ date: '2027-02-10', type: 'closed' }));
    await assertSucceeds(ref.set(customException));
    await assertSucceeds(ref.delete());
  });

  it('nie edytuje cudzej dostępności tygodniowej', async () => {
    const ref = d().doc(paths.weeklyAvailability(A, OTHER_SID));
    await assertFails(ref.update({ 'days.tue': [{ startMin: 600, endMin: 960 }] }));
    await assertFails(ref.set(weeklyDoc));
    await assertFails(ref.delete());
    await assertFails(d().doc(paths.weeklyAvailability(A, NEW_SID)).set(weeklyDoc));
  });

  it('nie tworzy, nie edytuje ani nie usuwa cudzego wyjątku', async () => {
    await assertFails(d().doc(paths.exception(A, OTHER_SID, '2027-02-10')).set(customException));
    await assertFails(d().doc(paths.exception(A, OTHER_SID, DATE)).update({ type: 'closed' }));
    await assertFails(d().doc(paths.exception(A, OTHER_SID, DATE)).delete());
  });

  it('staff bez claimu staffId nie edytuje żadnego profilu ani grafiku', async () => {
    const bez = db('personel A (staff bez staffId)');
    for (const sid of [SID, OTHER_SID]) {
      await assertFails(bez.doc(paths.staff(A, sid)).update({ bio: 'Opis' }));
      await assertFails(bez.doc(paths.staff(A, sid)).delete());
      await assertFails(bez.doc(paths.weeklyAvailability(A, sid)).set(weeklyDoc));
      await assertFails(bez.doc(paths.weeklyAvailability(A, sid)).delete());
      await assertFails(bez.doc(paths.exception(A, sid, '2027-02-10')).set(customException));
      await assertFails(bez.doc(paths.exception(A, sid, DATE)).delete());
    }
    await assertFails(bez.doc(paths.staff(A, NEW_SID)).set(staffDoc));
    await assertFails(bez.doc(paths.service(A, 'usl-1')).update({ name: 'Zmiana' }));
  });

  it('staff bez claimu staffId nadal czyta rezerwacje i edytuje kartę klientki', async () => {
    const bez = db('personel A (staff bez staffId)');
    await assertSucceeds(bez.doc(paths.booking(A, 'rez-1')).get());
    await assertSucceeds(bez.doc(paths.client(A, CLIENT_ID)).update({ notes: 'notatka' }));
  });

  it.each(['personel B', 'właścicielka B'] as Actor[])(
    '%s z tym samym staffId nie edytuje profilu ani grafiku w salonie A',
    async (actor) => {
      const obcy = db(actor);
      await assertFails(obcy.doc(paths.staff(A, SID)).update({ bio: 'Opis' }));
      await assertFails(obcy.doc(paths.staff(A, NEW_SID)).set(staffDoc));
      await assertFails(obcy.doc(paths.weeklyAvailability(A, SID)).set(weeklyDoc));
      await assertFails(obcy.doc(paths.exception(A, SID, '2027-02-10')).set(customException));
      await assertFails(obcy.doc(paths.exception(A, SID, DATE)).delete());
      await assertFails(obcy.doc(paths.service(A, 'usl-1')).update({ name: 'Zmiana' }));
      await assertFails(obcy.doc(paths.category(A, 'kat-1')).delete());
    },
  );
});

describe('staffPrivate: właścicielka albo osoba, której dotyczy', () => {
  it('owner czyta dokument każdej osoby i listuje kolekcję', async () => {
    const d = db('personel A (owner)');
    await assertSucceeds(d.doc(paths.staffPrivate(A, SID)).get());
    await assertSucceeds(d.doc(paths.staffPrivate(A, OTHER_SID)).get());
    const snap = await assertSucceeds(d.collection(`tenants/${A}/staffPrivate`).get());
    expect(snap.size).toBe(2);
  });

  it('staff czyta własny dokument', async () => {
    const snap = await assertSucceeds(
      db('personel A (staff)').doc(paths.staffPrivate(A, SID)).get(),
    );
    expect(snap.exists).toBe(true);
  });

  it('staff nie czyta cudzego dokumentu ani nie listuje kolekcji', async () => {
    const d = db('personel A (staff)');
    await assertFails(d.doc(paths.staffPrivate(A, OTHER_SID)).get());
    await assertFails(d.collection(`tenants/${A}/staffPrivate`).get());
  });

  it('staff bez claimu staffId nie czyta żadnego dokumentu', async () => {
    const d = db('personel A (staff bez staffId)');
    await assertFails(d.doc(paths.staffPrivate(A, SID)).get());
    await assertFails(d.doc(paths.staffPrivate(A, OTHER_SID)).get());
    await assertFails(d.collection(`tenants/${A}/staffPrivate`).get());
  });

  it.each(['personel B', 'właścicielka B'] as Actor[])(
    '%s nie czyta staffPrivate salonu A mimo tego samego staffId',
    async (actor) => {
      await assertFails(db(actor).doc(paths.staffPrivate(A, SID)).get());
      await assertFails(db(actor).collection(`tenants/${A}/staffPrivate`).get());
    },
  );

  it.each(['personel A (owner)', 'personel A (staff)'] as Actor[])(
    '%s nie zapisuje staffPrivate, także własnego',
    async (actor) => {
      await assertFails(db(actor).doc(paths.staffPrivate(A, SID)).update({ phone: '+48000000002' }));
      await assertFails(db(actor).doc(paths.staffPrivate(A, SID)).delete());
    },
  );
});

describe('lista dozwolonych pól w dokumentach publicznych', () => {
  const owner = () => db('personel A (owner)');
  const self = () => db('personel A (staff)');
  const now = () => firebase.firestore.FieldValue.serverTimestamp();

  it('personel: odrzuca phone i inne pola spoza modelu', async () => {
    for (const d of [owner(), self()]) {
      const ref = d.doc(paths.staff(A, SID));
      await assertFails(ref.update({ phone: '+48000000002' }));
      await assertFails(ref.update({ bio: 'Opis', phone: '+48000000002' }));
      await assertFails(ref.update({ email: 'osoba@example.test' }));
      await assertFails(ref.update({ loginEmail: 'osoba@example.test' }));
      await assertFails(ref.set({ ...staffDoc, phone: '+48000000002' }));
      await assertFails(ref.update({ updatedAt: now() }));
    }
    await assertFails(
      owner().doc(paths.staff(A, NEW_SID)).set({ ...staffDoc, phone: '+48000000002' }),
    );
  });

  it('personel: przyjmuje komplet pól typu Staff', async () => {
    await assertSucceeds(
      owner()
        .doc(paths.staff(A, NEW_SID))
        .set({
          ...staffDoc,
          id: NEW_SID,
          bio: 'Opis',
          photoUrl: 'https://example.test/zdjecie.jpg',
        }),
    );
  });

  it('wyjątek: odrzuca reason i inne pola spoza modelu', async () => {
    for (const d of [owner(), self()]) {
      const ref = d.doc(paths.exception(A, SID, '2027-02-10'));
      await assertFails(ref.set({ date: '2027-02-10', type: 'closed', reason: 'powód testowy' }));
      await assertFails(ref.set({ ...customException, reason: 'powód testowy' }));
      await assertFails(ref.set({ date: '2027-02-10', type: 'closed', note: 'x' }));
      await assertFails(d.doc(paths.exception(A, SID, DATE)).update({ reason: 'powód testowy' }));
    }
  });

  it('wyjątek: ranges, jeśli jest, musi być listą także przy closed', async () => {
    const ref = owner().doc(paths.exception(A, SID, '2027-02-10'));
    await assertFails(ref.set({ date: '2027-02-10', type: 'closed', ranges: 'cały dzień' }));
    await assertSucceeds(ref.set({ date: '2027-02-10', type: 'closed', ranges: [] }));
  });

  it('dostępność tygodniowa: odrzuca pola spoza modelu, przyjmuje updatedAt', async () => {
    for (const d of [owner(), self()]) {
      const ref = d.doc(paths.weeklyAvailability(A, SID));
      await assertFails(ref.set({ ...weeklyDoc, note: 'urlop' }));
      await assertFails(ref.update({ reason: 'powód testowy' }));
      await assertFails(ref.update({ updatedAt: 'wczoraj' }));
      await assertSucceeds(ref.set({ ...weeklyDoc, updatedAt: now() }));
    }
  });

  it('usługa: odrzuca pola spoza modelu', async () => {
    const ref = owner().doc(paths.service(A, 'usl-1'));
    await assertFails(ref.update({ durationMin: 60 }));
    await assertFails(ref.update({ priceGr: 10000 }));
    await assertFails(ref.update({ name: 'Zmiana', internalNote: 'x' }));
    await assertFails(owner().doc(paths.service(A, 'usl-nowa')).set({ ...serviceDoc, tenantId: A }));
    await assertFails(ref.update({ updatedAt: 'wczoraj' }));
  });

  it('usługa: przyjmuje komplet pól typu Service', async () => {
    await assertSucceeds(
      owner()
        .doc(paths.service(A, 'usl-nowa'))
        .set({
          ...serviceDoc,
          id: 'usl-nowa',
          preVisitNote: 'Przyjdź bez makijażu.',
          consultationServiceId: 'usl-konsultacja',
          updatedAt: now(),
        }),
    );
  });

  it('usługa: consultationServiceId wolno ustawić i usunąć', async () => {
    const ref = owner().doc(paths.service(A, 'usl-1'));
    await assertSucceeds(
      ref.update({ bookingMode: 'request', consultationServiceId: 'usl-konsultacja' }),
    );
    await assertSucceeds(
      ref.update({ consultationServiceId: firebase.firestore.FieldValue.delete() }),
    );
    // Pole należy do usługi: osoba z rolą `staff` i anonim nadal nie zmieniają usług.
    await assertFails(self().doc(paths.service(A, 'usl-1')).update({ consultationServiceId: 'x' }));
    await assertFails(
      db('anonim').doc(paths.service(A, 'usl-1')).update({ consultationServiceId: 'x' }),
    );
  });

  it('kategoria: odrzuca pola spoza modelu, przyjmuje komplet pól typu', async () => {
    const ref = owner().doc(paths.category(A, 'kat-1'));
    await assertFails(ref.update({ color: '#fff' }));
    await assertFails(ref.update({ updatedAt: now() }));
    await assertFails(owner().doc(paths.category(A, 'kat-nowa')).set({ ...categoryDoc, icon: 'x' }));
    await assertSucceeds(
      owner()
        .doc(paths.category(A, 'kat-nowa'))
        .set({ ...categoryDoc, id: 'kat-nowa', description: 'Opis kategorii' }),
    );
  });
});

describe('limity rozmiaru w dokumentach publicznych', () => {
  const owner = () => db('personel A (owner)');
  const text = (n: number) => 'x'.repeat(n);
  const variant = (i: number) => ({ ...serviceDoc.variants[0], id: `v${i}` });
  const many = <T>(n: number, make: (i: number) => T): T[] =>
    Array.from({ length: n }, (_, i) => make(i));
  const range = (i: number) => ({ startMin: i * 30, endMin: i * 30 + 15 });

  it('usługa: najwyżej 20 wariantów i 20 osób, nazwa do 120 znaków', async () => {
    const ref = owner().doc(paths.service(A, 'usl-1'));
    await assertSucceeds(ref.update({ variants: many(20, variant) }));
    await assertFails(ref.update({ variants: many(21, variant) }));
    await assertSucceeds(ref.update({ staffIds: many(20, (i) => `osoba-${i}`) }));
    await assertFails(ref.update({ staffIds: many(21, (i) => `osoba-${i}`) }));
    await assertSucceeds(ref.update({ name: text(120) }));
    await assertFails(ref.update({ name: text(121) }));
  });

  it('usługa: limity opisu, informacji przed wizytą i bufora', async () => {
    const ref = owner().doc(paths.service(A, 'usl-1'));
    await assertSucceeds(ref.update({ description: text(2000) }));
    await assertFails(ref.update({ description: text(2001) }));
    await assertSucceeds(ref.update({ preVisitNote: text(1000) }));
    await assertFails(ref.update({ preVisitNote: text(1001) }));
    await assertFails(ref.update({ categoryId: text(101) }));
    await assertSucceeds(ref.update({ bufferAfterMin: 1440 }));
    await assertFails(ref.update({ bufferAfterMin: 1441 }));
    await assertSucceeds(ref.update({ consultationServiceId: text(100) }));
    await assertFails(ref.update({ consultationServiceId: text(101) }));
  });

  it('kategoria: nazwa do 120 znaków, opis do 500', async () => {
    const ref = owner().doc(paths.category(A, 'kat-1'));
    await assertSucceeds(ref.update({ name: text(120) }));
    await assertFails(ref.update({ name: text(121) }));
    await assertSucceeds(ref.update({ description: text(500) }));
    await assertFails(ref.update({ description: text(501) }));
  });

  it('personel: limity imienia, podpisu, opisu i adresu zdjęcia', async () => {
    const ref = owner().doc(paths.staff(A, SID));
    await assertSucceeds(ref.update({ displayName: text(120) }));
    await assertFails(ref.update({ displayName: text(121) }));
    await assertFails(ref.update({ roleLabel: text(121) }));
    await assertSucceeds(ref.update({ bio: text(2000) }));
    await assertFails(ref.update({ bio: text(2001) }));
    await assertFails(ref.update({ photoUrl: text(2001) }));
    await assertFails(ref.update({ bio: 5 }));
  });

  it('grafik: najwyżej 12 przedziałów na dzień i na wyjątek', async () => {
    const weekly = owner().doc(paths.weeklyAvailability(A, SID));
    await assertSucceeds(weekly.update({ 'days.mon': many(12, range) }));
    await assertFails(weekly.update({ 'days.mon': many(13, range) }));
    await assertFails(weekly.update({ 'days.sun': 'wolne' }));
    const exception = owner().doc(paths.exception(A, SID, '2027-02-10'));
    await assertSucceeds(
      exception.set({ date: '2027-02-10', type: 'custom', ranges: many(12, range) }),
    );
    await assertFails(
      exception.set({ date: '2027-02-10', type: 'custom', ranges: many(13, range) }),
    );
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
    await assertFails(ref.update({ consultationServiceId: 5 }));
    await assertFails(ref.update({ consultationServiceId: null }));
    await assertFails(ref.update({ consultationServiceId: ['usl-konsultacja'] }));
    await assertFails(ref.update({ consultationServiceId: { id: 'usl-konsultacja' } }));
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

    it('usuwa pole allergyNotes', async () => {
      await assertSucceeds(ref().update({ allergyNotes: firebase.firestore.FieldValue.delete() }));
      const snap = await ref().get();
      expect(snap.data()).not.toHaveProperty('allergyNotes');
      expect(snap.get('phone')).toBe(clientDoc.phone);
    });

    it('set z merge: dozwolone pola przechodzą, pola serwera nie', async () => {
      await assertSucceeds(ref().set({ notes: 'scalona notatka' }, { merge: true }));
      await assertSucceeds(
        ref().set(
          {
            name: 'Nowe Imię',
            email: 'nowy@example.test',
            allergyNotes: 'notatka testowa',
            updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true },
        ),
      );
      const snap = await ref().get();
      expect(snap.get('notes')).toBe('scalona notatka');
      expect(snap.get('noShowCount')).toBe(0);

      await assertFails(ref().set({ noShowCount: 5 }, { merge: true }));
      await assertFails(ref().set({ onlineBookingBlocked: true }, { merge: true }));
      await assertFails(ref().set({ notes: 'x', phone: '+48000000001' }, { merge: true }));
      await assertFails(ref().set({ notes: 'x', upcomingBookings: [] }, { merge: true }));
      await assertFails(ref().set({ notes: 'x', vip: true }, { merge: true }));
    });

    it('nie przekracza limitów rozmiaru pól', async () => {
      const text = (n: number) => 'x'.repeat(n);
      await assertSucceeds(ref().update({ name: text(200) }));
      await assertFails(ref().update({ name: text(201) }));
      await assertSucceeds(ref().update({ email: text(320) }));
      await assertFails(ref().update({ email: text(321) }));
      await assertSucceeds(ref().update({ notes: text(4000) }));
      await assertFails(ref().update({ notes: text(4001) }));
      await assertSucceeds(ref().update({ allergyNotes: text(4000) }));
      await assertFails(ref().update({ allergyNotes: text(4001) }));
      await assertFails(ref().set({ allergyNotes: text(4001) }, { merge: true }));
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

// Liczniki limitu zapytań funkcji rezerwacji (functions/src/booking/rateLimit.ts):
// pisze i czyta je wyłącznie serwer (Admin SDK omija reguły).
describe('liczniki limitu zapytań (rateLimits)', () => {
  const COUNTER = 'rateLimits/0123456789abcdef0123456789abcdef_2795000';

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(COUNTER).set({ rule: 'create-ip', count: 3 });
    });
  });

  const ACTORS: Actor[] = [...EVERYONE, 'właścicielka B', 'personel A (staff bez staffId)'];

  it.each(ACTORS)('%s: nie czyta, nie listuje i nie zapisuje', async (actor) => {
    const d = db(actor);
    await assertFails(d.doc(COUNTER).get());
    await assertFails(d.collection('rateLimits').get());
    await assertFails(d.collection('rateLimits').where('rule', '==', 'create-ip').get());
    await assertFails(d.collection('rateLimits').limit(1).get());
    await assertFails(d.doc(COUNTER).update({ count: 0 }));
    await assertFails(d.doc(COUNTER).set({ rule: 'create-ip', count: 0 }));
    await assertFails(d.doc(COUNTER).delete());
    await assertFails(d.doc('rateLimits/nowy').set({ rule: 'create-ip', count: 1 }));
    await assertFails(
      d.doc(COUNTER).update({ count: firebase.firestore.FieldValue.increment(-100) }),
    );
  });

  it('licznik pozostaje nietknięty po próbach z przeglądarki', async () => {
    for (const actor of ACTORS) {
      await assertFails(db(actor).doc(COUNTER).delete());
    }
    await env.withSecurityRulesDisabled(async (ctx) => {
      const snap = await ctx.firestore().doc(COUNTER).get();
      expect(snap.data()).toEqual({ rule: 'create-ip', count: 3 });
    });
  });
});
