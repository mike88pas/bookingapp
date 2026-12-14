// Testy jednostkowe seeda projektu dev: strażnik projektu, zestaw dokumentów,
// kodowanie wartości, klient REST na podstawionym `fetch`. Bez sieci.
import { describe, expect, it } from 'vitest';
import { atelierNouve, EMULATOR_TEST_SALONS, miloszMma, SALONS } from './seed-data.ts';
import {
  ALLOWED_PROJECTS,
  applyPrune,
  assertCloudTarget,
  assertPruneAllowed,
  buildDevPlan,
  createRestClient,
  encodeFields,
  encodeValue,
  FORBIDDEN_SEGMENTS,
  parseArgs,
  parsePrunablePath,
  planPrune,
  printPlan,
  PRUNABLE_COLLECTIONS,
  runSeedDev,
} from './seed-dev-lib.ts';
import type { BookingRef, RestClient } from './seed-dev-lib.ts';

const NOW = new Date('2026-12-13T10:00:00.000Z');

describe('strażnik projektu', () => {
  it('dozwolony jest wyłącznie bookingapp-dev', () => {
    expect(ALLOWED_PROJECTS).toEqual(['bookingapp-dev']);
    expect(assertCloudTarget('bookingapp-dev', {})).toBe('bookingapp-dev');
  });

  it.each([
    'bookingapp-prod',
    'bookingapp',
    'bookingapp-dev-2',
    'Bookingapp-Dev',
    ' bookingapp-dev',
    'bookingapp-dev ',
    'demo-bookingapp-dev',
    'demo-bookingapp-seed',
    'inny-projekt',
    '',
  ])('projekt "%s" jest odrzucony', (projectId) => {
    expect(() => assertCloudTarget(projectId, {})).toThrow(/nie jest dozwolony.*Przerywam bez połączenia/);
  });

  it.each([
    ['FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'],
    ['FIREBASE_AUTH_EMULATOR_HOST', '127.0.0.1:9099'],
    ['FIREBASE_STORAGE_EMULATOR_HOST', 'localhost:9199'],
    ['FIREBASE_EMULATOR_HUB', '127.0.0.1:4400'],
    ['FUNCTIONS_EMULATOR', 'true'],
  ])('zmienna emulatora %s → odmowa', (name, value) => {
    expect(() => assertCloudTarget('bookingapp-dev', { [name]: value })).toThrow(
      new RegExp(`zmienne emulatora \\(${name}\\)`),
    );
  });

  it('pusta zmienna emulatora nie przeszkadza; inna zmienna projektu — przeszkadza', () => {
    expect(assertCloudTarget('bookingapp-dev', { FIRESTORE_EMULATOR_HOST: '', GCLOUD_PROJECT: 'bookingapp-dev' })).toBe(
      'bookingapp-dev',
    );
    for (const name of ['GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT']) {
      expect(() => assertCloudTarget('bookingapp-dev', { [name]: 'bookingapp-prod' })).toThrow(/wskazuje inny projekt/);
    }
  });

  it('projekt jest sprawdzany przed zmiennymi emulatora (prod odrzucony zawsze)', () => {
    expect(() =>
      assertCloudTarget('bookingapp-prod', { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }),
    ).toThrow(/nie jest dozwolony/);
  });
});

describe('argumenty', () => {
  it('domyślnie próba na sucho na bookingapp-dev', () => {
    expect(parseArgs([])).toEqual({ projectId: 'bookingapp-dev', apply: false, prune: false });
    expect(parseArgs(['--apply'])).toEqual({ projectId: 'bookingapp-dev', apply: true, prune: false });
    expect(parseArgs(['--project', 'x', '--apply'])).toEqual({ projectId: 'x', apply: true, prune: false });
    expect(parseArgs(['--project=bookingapp-prod'])).toEqual({
      projectId: 'bookingapp-prod',
      apply: false,
      prune: false,
    });
  });

  it('sprzątanie wymaga jawnego --prune; samo --prune niczego nie zapisuje', () => {
    expect(parseArgs(['--prune'])).toEqual({ projectId: 'bookingapp-dev', apply: false, prune: true });
    expect(parseArgs(['--apply', '--prune'])).toEqual({ projectId: 'bookingapp-dev', apply: true, prune: true });
    expect(parseArgs(['--prune', '--apply'])).toEqual({ projectId: 'bookingapp-dev', apply: true, prune: true });
    for (const typo of ['--prun', 'prune', '--prune=true', '--delete', '--purge']) {
      expect(() => parseArgs([typo])).toThrow(/Nieznany argument/);
    }
  });

  it('nieznany argument i brak wartości to błąd (literówka w --apply nie zapisuje po cichu ani nie jest ignorowana)', () => {
    expect(() => parseArgs(['--aply'])).toThrow(/Nieznany argument/);
    expect(() => parseArgs(['apply'])).toThrow(/Nieznany argument/);
    expect(() => parseArgs(['--project'])).toThrow(/podaj id projektu/);
    expect(() => parseArgs(['--project', '--apply'])).toThrow(/podaj id projektu/);
  });
});

describe('zestaw dokumentów', () => {
  const plans = buildDevPlan(NOW);
  const allPaths = plans.flatMap((p) => [...p.docs.keys()]);

  it('obejmuje dokładnie salony z SALONS, bez salonu testowego', () => {
    expect(plans.map((p) => p.tenantId)).toEqual(['atelier-nouve', 'milosz-mma']);
    expect(SALONS).toEqual([atelierNouve, miloszMma]);
    for (const test of EMULATOR_TEST_SALONS) {
      expect(allPaths.some((path) => path.includes(test.tenant.id))).toBe(false);
    }
    expect(allPaths.every((path) => /^tenants\/(atelier-nouve|milosz-mma)(\/|$)/.test(path))).toBe(true);
  });

  it('zawiera tylko dokument salonu, kategorie, usługi, personel i grafik tygodniowy', () => {
    const shapes = new Set(
      allPaths.map((path) =>
        path
          .split('/')
          .map((segment, i) => (i % 2 === 0 ? segment : '*'))
          .join('/'),
      ),
    );
    expect([...shapes].sort()).toEqual([
      'tenants/*',
      'tenants/*/categories/*',
      'tenants/*/services/*',
      'tenants/*/staff/*',
      'tenants/*/staff/*/availability/*',
    ]);
    for (const path of allPaths) {
      const collections = path.split('/').filter((_, i) => i % 2 === 0);
      for (const forbidden of [...FORBIDDEN_SEGMENTS, 'exceptions']) {
        expect(collections, path).not.toContain(forbidden);
      }
    }
    expect(FORBIDDEN_SEGMENTS).toEqual(
      expect.arrayContaining(['clients', 'bookings', 'blocks', 'days', 'staffPrivate', 'staffSecrets']),
    );
  });

  it('liczby dokumentów zgadzają się z danymi seeda', () => {
    for (const [plan, salon] of [
      [plans[0], atelierNouve],
      [plans[1], miloszMma],
    ] as const) {
      expect(plan.expected).toEqual({
        'tenant (dokument salonu)': 1,
        categories: salon.categories.length,
        services: salon.services.length,
        staff: salon.staff.length,
        'staff/*/availability': salon.staff.length,
      });
      const total = Object.values(plan.expected).reduce((a, b) => a + b, 0);
      expect(plan.docs.size).toBe(total);
      expect([...plan.collections.values()].flat().length).toBe(total - 1);
    }
  });

  it('nie zawiera danych kont, klientek ani niczego, co wygląda na telefon lub e-mail', () => {
    const text = JSON.stringify(plans.map((p) => [...p.docs]));
    for (const salon of [...SALONS, ...EMULATOR_TEST_SALONS]) {
      for (const account of salon.accounts) {
        for (const secret of [account.email, account.password, account.uid, account.displayName]) {
          expect(text, secret).not.toContain(secret);
        }
      }
      for (const client of salon.clients) {
        expect(text).not.toContain(client.phone);
        expect(text).not.toContain(client.name);
        if (client.notes) expect(text).not.toContain(client.notes);
      }
      for (const booking of salon.bookings) expect(text).not.toContain(`"${booking.id}"`);
    }
    // Żadnego adresu e-mail, numeru w E.164 ani dziewięciu cyfr z rzędu.
    expect(text).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/);
    expect(text).not.toMatch(/\+\d{8,15}/);
    expect(text).not.toMatch(/\d{3}[ -]?\d{3}[ -]?\d{3}/);
    for (const field of ['"uid"', '"loginEmail"', '"password"', '"clientPhone"', '"upcomingBookings"', '"busy"']) {
      expect(text).not.toContain(field);
    }
  });

  it('dokument personelu to dokładnie profil publiczny z seeda', () => {
    for (const salon of SALONS) {
      const plan = plans.find((p) => p.tenantId === salon.tenant.id)!;
      for (const person of salon.staff) {
        expect(plan.docs.get(`tenants/${salon.tenant.id}/staff/${person.id}`)).toEqual(person);
      }
    }
  });

  it('błędne dane przerywają budowę (te same kontrole co seed emulatora)', () => {
    const broken = structuredClone(atelierNouve);
    broken.services[0].variants[0].segments[0].durationMin = 50;
    expect(() => buildDevPlan(NOW, [broken])).toThrow(/Błąd danych seeda/);
    const noHours = structuredClone(atelierNouve);
    delete noHours.weekly[noHours.staff[0].id];
    expect(() => buildDevPlan(NOW, [noHours])).toThrow(/brak godzin pracy/);
  });

  it('wydruk planu wymienia każdą ścieżkę i sumę', () => {
    const lines: string[] = [];
    printPlan(plans, (line) => lines.push(line));
    const text = lines.join('\n');
    for (const path of allPaths) expect(text).toContain(path);
    expect(text).toContain(`Razem: ${allPaths.length} dokumentów w 2 salonach.`);
  });
});

describe('kodowanie wartości REST', () => {
  it('koduje typy używane w dokumentach publicznych', () => {
    expect(
      encodeFields({
        s: 'ą',
        i: 45,
        d: 1.5,
        b: false,
        n: null,
        t: NOW,
        a: [1, 'x', { k: [] }],
        m: { x: 0 },
        skip: undefined,
      }),
    ).toEqual({
      s: { stringValue: 'ą' },
      i: { integerValue: '45' },
      d: { doubleValue: 1.5 },
      b: { booleanValue: false },
      n: { nullValue: null },
      t: { timestampValue: '2026-12-13T10:00:00.000Z' },
      a: {
        arrayValue: {
          values: [
            { integerValue: '1' },
            { stringValue: 'x' },
            { mapValue: { fields: { k: { arrayValue: { values: [] } } } } },
          ],
        },
      },
      m: { mapValue: { fields: { x: { integerValue: '0' } } } },
    });
  });

  it('odrzuca to, czego nie umie zapisać, zamiast zgadywać', () => {
    expect(() => encodeValue(Number.NaN)).toThrow();
    expect(() => encodeValue(() => 1)).toThrow();
    expect(() => encodeValue(new Map())).toThrow();
    expect(() => encodeValue(undefined)).toThrow();
  });

  it('każdy dokument planu daje się zakodować', () => {
    for (const plan of buildDevPlan(NOW)) {
      for (const [path, data] of plan.docs) expect(() => encodeFields(data, path)).not.toThrow();
    }
  });
});

describe('klient REST', () => {
  const TOKEN = 'ya29.tajny-token-testowy';

  function fakeFetch(responses: { status: number; body: unknown }[]) {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      const next = responses.shift() ?? { status: 200, body: {} };
      return new Response(typeof next.body === 'string' ? next.body : JSON.stringify(next.body), {
        status: next.status,
      });
    }) as typeof fetch;
    return { fetchFn, calls };
  }

  const client = (fetchFn: typeof fetch) =>
    createRestClient({ baseUrl: 'https://firestore.test/v1', projectId: 'bookingapp-dev', accessToken: TOKEN, fetchFn });

  it('zapisuje paczkami po 200 jako `update` bez maski, pod właściwą bazą', async () => {
    const { fetchFn, calls } = fakeFetch([]);
    const docs = new Map(Array.from({ length: 450 }, (_, i) => [`tenants/t/services/s${i}`, { order: i }] as const));
    expect(await client(fetchFn).setAll(docs)).toBe(450);
    expect(calls).toHaveLength(3);
    for (const call of calls) {
      expect(call.url).toBe(
        'https://firestore.test/v1/projects/bookingapp-dev/databases/(default)/documents:commit',
      );
      expect(call.init.method).toBe('POST');
      expect((call.init.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`);
    }
    const sizes = calls.map((c) => (JSON.parse(String(c.init.body)) as { writes: unknown[] }).writes.length);
    expect(sizes).toEqual([200, 200, 50]);
    const first = (JSON.parse(String(calls[0].init.body)) as { writes: Record<string, unknown>[] }).writes[0];
    expect(first).toEqual({
      update: {
        name: 'projects/bookingapp-dev/databases/(default)/documents/tenants/t/services/s0',
        fields: { order: { integerValue: '0' } },
      },
    });
    // Żadnego usuwania, transformacji ani warunków.
    expect(JSON.stringify(calls.map((c) => c.init.body))).not.toMatch(/delete|transform|currentDocument|updateMask/);
  });

  it('komunikat błędu podaje status i treść z API, ale nigdy tokenu', async () => {
    for (const [status, pattern] of [
      [401, /Firestore REST 401: UNAUTHENTICATED Request had invalid authentication credentials\..*gcloud auth print-access-token/],
      [403, /Firestore REST 403: PERMISSION_DENIED.*nie ma uprawnień/],
      [500, /Firestore REST 500/],
    ] as const) {
      const { fetchFn } = fakeFetch([
        {
          status,
          body: {
            error: {
              status: status === 401 ? 'UNAUTHENTICATED' : 'PERMISSION_DENIED',
              message: status === 401 ? 'Request had invalid authentication credentials.' : 'Missing or insufficient permissions.',
            },
          },
        },
      ]);
      const error = await client(fetchFn)
        .existing(['tenants/t'])
        .then(
          () => null,
          (e: Error) => e,
        );
      expect(error?.message).toMatch(pattern);
      expect(error?.message).not.toContain(TOKEN);
      expect(error?.message).not.toContain('ya29');
    }
  });

  it('403 z żądaniem projektu rozliczeniowego: jedno ponowienie z nagłówkiem projektu', async () => {
    const { fetchFn, calls } = fakeFetch([
      { status: 403, body: { error: { status: 'PERMISSION_DENIED', message: 'requires a quota project, set x-goog-user-project' } } },
      { status: 200, body: { collectionIds: ['services', 'staff'] } },
    ]);
    expect(await client(fetchFn).subcollections('tenants/t')).toEqual(['services', 'staff']);
    expect((calls[0].init.headers as Record<string, string>)['x-goog-user-project']).toBeUndefined();
    expect((calls[1].init.headers as Record<string, string>)['x-goog-user-project']).toBe('bookingapp-dev');
  });
});

describe('klient REST — sprzątanie', () => {
  function fakeFetch(responses: { status: number; body: unknown }[]) {
    const calls: { url: string; body: unknown }[] = [];
    const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const next = responses.shift() ?? { status: 200, body: {} };
      return new Response(JSON.stringify(next.body), { status: next.status });
    }) as typeof fetch;
    return { fetchFn, calls };
  }
  const client = (fetchFn: typeof fetch) =>
    createRestClient({ baseUrl: 'https://firestore.test/v1', projectId: 'bookingapp-dev', accessToken: 'x', fetchFn });
  const ROOT = 'projects/bookingapp-dev/databases/(default)/documents';

  it('usuwa wyłącznie kategorie i usługi salonu, jednym `commit` z samymi `delete`', async () => {
    const { fetchFn, calls } = fakeFetch([]);
    const targets = ['tenants/atelier-nouve/services/stara', 'tenants/atelier-nouve/categories/stara-kat'];
    expect(await client(fetchFn).deletePrunable(targets)).toBe(2);
    expect(calls).toEqual([
      {
        url: `https://firestore.test/v1/${ROOT}:commit`,
        body: { writes: targets.map((path) => ({ delete: `${ROOT}/${path}` })) },
      },
    ]);
  });

  it.each([
    'tenants/atelier-nouve',
    'tenants/atelier-nouve/staff/kinga',
    'tenants/atelier-nouve/staff/kinga/availability/weekly',
    'tenants/atelier-nouve/staff/kinga/days/2026-12-15',
    'tenants/atelier-nouve/bookings/b1',
    'tenants/atelier-nouve/clients/c1',
    'tenants/atelier-nouve/blocks/x',
    'tenants/atelier-nouve/staffPrivate/kinga',
    'tenants/atelier-nouve/rateLimits/r1',
    'tenants/atelier-nouve/services',
    'tenants/atelier-nouve/services/stara/notatki/n1',
    'tenants/atelier-nouve/services/',
    'tenants//services/stara',
    'tenants/a/b/services/stara',
    'services/s1',
    'categories/k1',
    'availability/a1',
    'trainers/milosz',
    'x/tenants/atelier-nouve/services/stara',
    '',
  ])('odmawia usunięcia "%s" i nie wysyła żadnego żądania', async (path) => {
    expect(() => parsePrunablePath(path)).toThrow(/Odmowa usunięcia/);
    const { fetchFn, calls } = fakeFetch([]);
    // Jedna zła ścieżka wstrzymuje całą listę, także poprawne pozycje przed nią.
    await expect(
      client(fetchFn).deletePrunable(['tenants/atelier-nouve/services/stara', path]),
    ).rejects.toThrow(/Odmowa usunięcia/);
    expect(calls).toEqual([]);
  });

  it('dozwolone kolekcje to dokładnie kategorie i usługi', () => {
    expect(PRUNABLE_COLLECTIONS).toEqual(['categories', 'services']);
    expect(parsePrunablePath('tenants/atelier-nouve/services/stara')).toEqual({
      tenantId: 'atelier-nouve',
      collection: 'services',
      id: 'stara',
    });
    expect(parsePrunablePath('tenants/milosz-mma/categories/k').collection).toBe('categories');
  });

  it('rezerwacje usuwanych usług: zapytanie po jednym polu, paczki po 30, bez danych osobowych', async () => {
    const ids = Array.from({ length: 65 }, (_, i) => `s${i}`);
    const { fetchFn, calls } = fakeFetch([
      {
        status: 200,
        body: [
          {
            document: {
              name: `${ROOT}/tenants/t/bookings/b1`,
              fields: {
                serviceId: { stringValue: 's3' },
                status: { stringValue: 'cancelled' },
                date: { stringValue: '2026-12-20' },
              },
            },
            readTime: 'x',
          },
        ],
      },
      { status: 200, body: [{ readTime: 'x' }] }, // pusty wynik zapytania
      { status: 200, body: [{ document: { name: `${ROOT}/tenants/t/bookings/b2` } }] },
    ]);
    expect(await client(fetchFn).bookingsForServices('t', ids)).toEqual([
      { path: 'tenants/t/bookings/b1', serviceId: 's3', status: 'cancelled', date: '2026-12-20' },
      { path: 'tenants/t/bookings/b2', serviceId: '', status: '', date: '' },
    ]);
    expect(calls.map((c) => c.url)).toEqual(Array(3).fill(`https://firestore.test/v1/${ROOT}/tenants/t:runQuery`));
    const queries = calls.map((c) => (c.body as { structuredQuery: Record<string, unknown> }).structuredQuery);
    expect(
      queries.map(
        (q) => (q.where as { fieldFilter: { value: { arrayValue: { values: unknown[] } } } }).fieldFilter.value.arrayValue.values.length,
      ),
    ).toEqual([30, 30, 5]);
    for (const query of queries) {
      expect(query.from).toEqual([{ collectionId: 'bookings' }]);
      expect(query.where).toMatchObject({ fieldFilter: { field: { fieldPath: 'serviceId' }, op: 'IN' } });
      // Jedno pole w filtrze i brak sortowania = bez indeksu złożonego.
      expect(Object.keys(query).sort()).toEqual(['from', 'limit', 'select', 'where']);
      expect(query.select).toEqual({
        fields: [{ fieldPath: 'serviceId' }, { fieldPath: 'status' }, { fieldPath: 'date' }],
      });
    }
  });
});

describe('sprzątanie (--prune) na bazie w pamięci', () => {
  const plans = buildDevPlan(NOW);
  const seedPaths = plans.flatMap((p) => [...p.docs.keys()]);

  /** Wszystko, czego sprzątanie NIE może ruszyć, choć nie ma tego w seedzie. */
  const UNTOUCHABLE = [
    'availability/a1',
    'services/s1',
    'categories/k1',
    'trainers/milosz',
    'tenants/atelier-nouve/staff/dawna-osoba',
    'tenants/atelier-nouve/staff/dawna-osoba/availability/weekly',
    'tenants/atelier-nouve/staff/kinga/availability/dodatkowy',
    'tenants/atelier-nouve/staff/kinga/days/2026-12-15',
    'tenants/atelier-nouve/bookings/b-seed-service',
    'tenants/atelier-nouve/clients/c1',
    'tenants/atelier-nouve/blocks/x1',
    'tenants/atelier-nouve/staffPrivate/kinga',
    'tenants/milosz-mma/vouchers/v1',
    'tenants/inny-salon',
    'tenants/inny-salon/services/cudza-usluga',
    'tenants/inny-salon/categories/cudza-kategoria',
  ];
  const STALE = [
    'tenants/atelier-nouve/categories/metamorfozy',
    'tenants/atelier-nouve/services/podciecie-grzywki',
    'tenants/atelier-nouve/services/korekta-koloru',
    'tenants/milosz-mma/services/stara-usluga',
  ];

  function memory(
    initial: readonly string[],
    bookings: BookingRef[] = [],
    lateBookings: BookingRef[] = [],
  ) {
    const docs = new Set(initial);
    const log: string[] = [];
    let bookingQueries = 0;
    const client: RestClient = {
      async existing(docPaths) {
        return new Set(docPaths.filter((path) => docs.has(path)));
      },
      async subcollections(docPath) {
        const ids = new Set<string>();
        for (const path of docs) {
          if (path.startsWith(`${docPath}/`)) ids.add(path.slice(docPath.length + 1).split('/')[0]);
        }
        return [...ids].sort();
      },
      async documentIds(collectionPath) {
        return [...docs]
          .filter((path) => path.slice(0, path.lastIndexOf('/')) === collectionPath)
          .map((path) => path.slice(path.lastIndexOf('/') + 1))
          .sort();
      },
      async setAll(map) {
        for (const path of map.keys()) docs.add(path);
        log.push(`set ${map.size}`);
        return map.size;
      },
      async bookingsForServices(tenantId, serviceIds) {
        bookingQueries += 1;
        // `lateBookings` pojawiają się dopiero po zapisie (rezerwacja w trakcie przebiegu).
        const visible = log.some((entry) => entry.startsWith('set')) ? [...bookings, ...lateBookings] : bookings;
        return visible.filter(
          (b) => b.path.startsWith(`tenants/${tenantId}/bookings/`) && serviceIds.includes(b.serviceId),
        );
      },
      async deletePrunable(docPaths) {
        for (const path of docPaths) parsePrunablePath(path);
        for (const path of docPaths) {
          docs.delete(path);
          log.push(`delete ${path}`);
        }
        return docPaths.length;
      },
    };
    return { client, docs, log, bookingQueries: () => bookingQueries };
  }

  const silent = (): void => undefined;
  const booking = (id: string, serviceId: string, tid = 'atelier-nouve'): BookingRef => ({
    path: `tenants/${tid}/bookings/${id}`,
    serviceId,
    status: 'confirmed',
    date: '2026-12-20',
  });

  it('plan obejmuje wyłącznie stare kategorie i usługi salonów seeda', async () => {
    const { client } = memory([...seedPaths, ...UNTOUCHABLE, ...STALE]);
    const lines: string[] = [];
    const plan = await planPrune(client, plans, (line) => lines.push(line));
    expect([...plan.targets].sort()).toEqual([...STALE].sort());
    expect(plan.blockers).toEqual([]);
    expect(plan.withSubcollections).toEqual([]);
    for (const path of STALE) expect(lines.join('\n')).toContain(`DO USUNIĘCIA: ${path}`);
    expect(lines.filter((line) => line.includes('DO USUNIĘCIA'))).toHaveLength(STALE.length);
    expect(() => assertPruneAllowed(plan)).not.toThrow();
  });

  it('baza zgodna z seedem: nic do usunięcia, zapytanie o rezerwacje nie jest wysyłane', async () => {
    const { client, bookingQueries } = memory(seedPaths);
    const lines: string[] = [];
    expect((await planPrune(client, plans, (line) => lines.push(line))).targets).toEqual([]);
    expect(lines.filter((line) => line.includes('nic do usunięcia'))).toHaveLength(2);
    expect(bookingQueries()).toBe(0);
  });

  it('samo --prune (bez --apply) niczego nie zapisuje i niczego nie usuwa', async () => {
    const initial = [...UNTOUCHABLE, ...STALE];
    const { client, docs, log } = memory(initial);
    const lines: string[] = [];
    const result = await runSeedDev(client, plans, { apply: false, prune: true }, (line) => lines.push(line));
    expect(result).toEqual({ written: 0, deleted: [] });
    expect(log).toEqual([]);
    expect([...docs].sort()).toEqual([...initial].sort());
    expect(lines.join('\n')).toContain('Sprzątanie (--prune): 4 dokumentów do usunięcia');
    expect(lines.join('\n')).toContain('nic nie zapisano i nic nie usunięto');
  });

  it('--apply bez --prune niczego nie usuwa', async () => {
    const { client, docs, log } = memory([...UNTOUCHABLE, ...STALE]);
    const result = await runSeedDev(client, plans, { apply: true, prune: false }, silent);
    expect(result).toEqual({ written: seedPaths.length, deleted: [] });
    expect(log.filter((entry) => entry.startsWith('delete'))).toEqual([]);
    for (const path of [...UNTOUCHABLE, ...STALE, ...seedPaths]) expect(docs.has(path), path).toBe(true);
  });

  it('--apply --prune: usuwa po zapisie dokładnie stare kategorie i usługi, reszta nietknięta', async () => {
    const { client, docs, log } = memory([...UNTOUCHABLE, ...STALE], [
      // Rezerwacja usługi, która ZOSTAJE w seedzie, niczego nie wstrzymuje.
      booking('b-seed-service', 'strzyzenie-damskie'),
      // Rezerwacja starej usługi w INNYM salonie też nie.
      booking('b-obca', 'podciecie-grzywki', 'inny-salon'),
    ]);
    const lines: string[] = [];
    const result = await runSeedDev(client, plans, { apply: true, prune: true }, (line) => lines.push(line));
    expect([...result.deleted].sort()).toEqual([...STALE].sort());
    expect([...docs].sort()).toEqual([...UNTOUCHABLE, ...seedPaths].sort());
    // Najpierw wszystkie zapisy, dopiero potem usunięcia.
    const firstDelete = log.findIndex((entry) => entry.startsWith('delete'));
    expect(log.slice(0, firstDelete).every((entry) => entry.startsWith('set'))).toBe(true);
    expect(log.slice(firstDelete).every((entry) => entry.startsWith('delete'))).toBe(true);
    expect(log.slice(firstDelete).map((entry) => entry.slice('delete '.length)).sort()).toEqual([...STALE].sort());
    const text = lines.join('\n');
    expect(text).toContain('Usunięto 4 starych dokumentów');
    expect(text).toContain('OK  tenants/atelier-nouve/services  32 dokumentów, w seedzie 32');
    expect(text).toContain('Seed dev OK.');
    expect(text).not.toContain('ZLE');

    // Ponowne uruchomienie: nic do usunięcia, stan bez zmian.
    const again = await runSeedDev(client, plans, { apply: true, prune: true }, silent);
    expect(again.deleted).toEqual([]);
    expect([...docs].sort()).toEqual([...UNTOUCHABLE, ...seedPaths].sort());
  });

  it('rezerwacja wskazująca usuwaną usługę przerywa PRZED zapisem — także odwołana', async () => {
    const blocker: BookingRef = { ...booking('b-stara', 'korekta-koloru'), status: 'cancelled' };
    for (const apply of [false, true]) {
      const initial = [...UNTOUCHABLE, ...STALE];
      const { client, docs, log } = memory(initial, [blocker]);
      const lines: string[] = [];
      await expect(
        runSeedDev(client, plans, { apply, prune: true }, (line) => lines.push(line)),
      ).rejects.toThrow(
        /wstrzymane — nic nie zapisano i nic nie usunięto:\n {2}rezerwacja tenants\/atelier-nouve\/bookings\/b-stara → usługa korekta-koloru/,
      );
      expect(log).toEqual([]);
      expect([...docs].sort()).toEqual([...initial].sort());
      expect(lines.join('\n')).toContain(
        'WSTRZYMANE: rezerwacja tenants/atelier-nouve/bookings/b-stara (status cancelled, data 2026-12-20) wskazuje usuwaną usługę korekta-koloru',
      );
    }
  });

  it('rezerwacja, która pojawiła się po zapisie, wstrzymuje usuwanie (kontrola powtórzona tuż przed)', async () => {
    const { client, docs, log } = memory([...STALE], [], [booking('b-nowa', 'podciecie-grzywki')]);
    await expect(runSeedDev(client, plans, { apply: true, prune: true }, silent)).rejects.toThrow(/wstrzymane/);
    expect(log.filter((entry) => entry.startsWith('delete'))).toEqual([]);
    for (const path of STALE) expect(docs.has(path), path).toBe(true);
  });

  it('stary dokument z podkolekcją nie jest usuwany', async () => {
    const { client, docs, log } = memory([...STALE, 'tenants/atelier-nouve/services/korekta-koloru/notatki/n1']);
    const plan = await planPrune(client, plans, silent);
    expect(plan.withSubcollections).toEqual(['tenants/atelier-nouve/services/korekta-koloru']);
    await expect(applyPrune(client, plans, silent)).rejects.toThrow(/podkolekcje pod tenants\/atelier-nouve\/services\/korekta-koloru/);
    expect(log).toEqual([]);
    expect(docs.size).toBe(STALE.length + 1);
  });

  it('seed bez dokumentów w kolekcji: odmowa zamiast skasowania całej oferty', async () => {
    const withoutServices = plans.map((plan) => ({
      ...plan,
      collections: new Map([...plan.collections].filter(([collection]) => !collection.endsWith('/services'))),
    }));
    const { client, docs, log } = memory(seedPaths);
    await expect(planPrune(client, withoutServices, silent)).rejects.toThrow(/odmawiam sprzątania/);
    await expect(applyPrune(client, withoutServices, silent)).rejects.toThrow(/odmawiam sprzątania/);
    expect(log).toEqual([]);
    expect(docs.size).toBe(seedPaths.length);
  });
});
