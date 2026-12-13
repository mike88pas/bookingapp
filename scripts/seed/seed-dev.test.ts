// Testy jednostkowe seeda projektu dev: strażnik projektu, zestaw dokumentów,
// kodowanie wartości, klient REST na podstawionym `fetch`. Bez sieci.
import { describe, expect, it } from 'vitest';
import { atelierNouve, EMULATOR_TEST_SALONS, miloszMma, SALONS } from './seed-data.ts';
import {
  ALLOWED_PROJECTS,
  assertCloudTarget,
  buildDevPlan,
  createRestClient,
  encodeFields,
  encodeValue,
  FORBIDDEN_SEGMENTS,
  parseArgs,
  printPlan,
} from './seed-dev-lib.ts';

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
    expect(parseArgs([])).toEqual({ projectId: 'bookingapp-dev', apply: false });
    expect(parseArgs(['--apply'])).toEqual({ projectId: 'bookingapp-dev', apply: true });
    expect(parseArgs(['--project', 'x', '--apply'])).toEqual({ projectId: 'x', apply: true });
    expect(parseArgs(['--project=bookingapp-prod'])).toEqual({ projectId: 'bookingapp-prod', apply: false });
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
