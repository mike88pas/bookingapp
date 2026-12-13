/**
 * Części seeda projektu dev (`seed-dev.ts`), bez efektów ubocznych przy
 * imporcie: strażnik projektu, zestaw dokumentów, klient REST Firestore,
 * próba na sucho, zapis i odczyt kontrolny.
 *
 * Dlaczego REST, a nie Admin SDK: `firebase-admin` 14.6 przyjmuje dla
 * Firestore wyłącznie poświadczenie konta usługi albo Application Default
 * Credentials (`getFirestoreOptions` w firestore-internal.js rzuca
 * `invalid-credential` dla każdego innego obiektu `credential`), więc tokenu
 * OAuth z `gcloud auth print-access-token` nie da się mu podać. REST API
 * przyjmuje ten token wprost, a skrypt potrzebuje czterech prostych wywołań.
 * Ten sam klient działa wobec emulatora Firestore (test `seed-dev.emu.test.ts`).
 */
import { paths } from '../../packages/shared-types/src/model/index.ts';
import { SALONS } from './seed-data.ts';
import type { SeedSalon } from './seed-data.ts';
import { buildPublicDocs } from './seed-public.ts';

// ------------------------------------------------------------
// 1. Strażnik projektu
// ------------------------------------------------------------

/** Jedyne projekty, do których ten skrypt może pisać. NIE dopisuj tu prod. */
export const ALLOWED_PROJECTS: readonly string[] = ['bookingapp-dev'];
export const DEFAULT_PROJECT = 'bookingapp-dev';

export interface SeedDevArgs {
  projectId: string;
  apply: boolean;
}

/** `--apply` i `--project <id>` / `--project=<id>`; cokolwiek innego to błąd. */
export function parseArgs(argv: readonly string[]): SeedDevArgs {
  let projectId = DEFAULT_PROJECT;
  let apply = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') apply = true;
    else if (arg === '--project') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new Error('Po --project podaj id projektu.');
      projectId = value;
      i += 1;
    } else if (arg.startsWith('--project=')) projectId = arg.slice('--project='.length);
    else throw new Error(`Nieznany argument "${arg}". Dozwolone: --apply, --project <id>.`);
  }
  return { projectId, apply };
}

/**
 * Rzuca, jeśli cel nie jest dokładnie dozwolonym projektem chmurowym.
 * Wywoływane PRZED jakimkolwiek połączeniem. Sprawdza:
 * - projekt z twardej listy (żadnych wzorców: `bookingapp-prod`, literówki,
 *   projekty demo — wszystko odrzucone);
 * - brak zmiennych emulatora (żeby nie pomylić z `seed:emulator`);
 * - zmienne projektu z otoczenia, jeśli są, wskazują na ten sam projekt.
 */
export function assertCloudTarget(
  projectId: string,
  env: Record<string, string | undefined>,
): string {
  if (!ALLOWED_PROJECTS.includes(projectId)) {
    throw new Error(
      `Projekt "${projectId}" nie jest dozwolony. Ten skrypt pisze wyłącznie do: ` +
        `${ALLOWED_PROJECTS.join(', ')}. Przerywam bez połączenia.`,
    );
  }
  const emulatorVars = Object.keys(env)
    .filter(
      (name) =>
        (/_EMULATOR_HOST$/.test(name) || name === 'FIREBASE_EMULATOR_HUB' || name === 'FUNCTIONS_EMULATOR') &&
        (env[name] ?? '').trim() !== '',
    )
    .sort();
  if (emulatorVars.length > 0) {
    throw new Error(
      `Ustawione są zmienne emulatora (${emulatorVars.join(', ')}). seed:dev pisze do chmury — ` +
        'do emulatora służy `npm run seed:emulator`. Przerywam bez połączenia.',
    );
  }
  for (const name of ['GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT']) {
    const value = env[name]?.trim();
    if (value && value !== projectId) {
      throw new Error(
        `Zmienna ${name}="${value}" wskazuje inny projekt niż "${projectId}". Przerywam bez połączenia.`,
      );
    }
  }
  return projectId;
}

// ------------------------------------------------------------
// 2. Zestaw dokumentów
// ------------------------------------------------------------

export interface SalonPlan {
  tenantId: string;
  /** ścieżka → dane; wyłącznie dokumenty publiczne */
  docs: Map<string, object>;
  /** etykieta kolekcji → oczekiwana liczba dokumentów */
  expected: Record<string, number>;
  /** ścieżki kolekcji, w których leżą dokumenty seeda (do odczytu kontrolnego) */
  collections: Map<string, string[]>;
}

/** Podkolekcje, których seed dev nigdy nie zapisuje (dane prywatne i przykładowe). */
export const FORBIDDEN_SEGMENTS: readonly string[] = [
  'clients',
  'bookings',
  'blocks',
  'days',
  'staffPrivate',
  'staffSecrets',
];

function collectionOf(path: string): string {
  return path.slice(0, path.lastIndexOf('/'));
}

/**
 * Publiczne dokumenty salonów produkcyjnych seeda (`SALONS`): salon,
 * kategorie, usługi, personel, grafik tygodniowy. Wyjątków grafiku seed nie
 * zawiera, więc żadne nie powstają.
 *
 * Czego tu celowo NIE ma: kont Auth (hasła emulatora są w repo), `staffPrivate`
 * i `staffSecrets`, klientek, rezerwacji, blokad, dokumentów dni, salonu
 * testowego `EMULATOR_TEST_SALONS`. Dokument `staff/{sid}` nie ma pól zależnych
 * od konta (uid i e-mail logowania żyją w `staffPrivate`), więc idzie bez zmian.
 */
export function buildDevPlan(now: Date, salons: readonly SeedSalon[] = SALONS): SalonPlan[] {
  return salons.map((salon) => {
    const { docs, expected } = buildPublicDocs(salon, now);
    const collections = new Map<string, string[]>();
    for (const path of docs.keys()) {
      const segments = path.split('/');
      const forbidden = segments.find((s, i) => i % 2 === 0 && FORBIDDEN_SEGMENTS.includes(s));
      if (forbidden) throw new Error(`Seed dev nie może zapisać ${path} (kolekcja ${forbidden}).`);
      if (segments[0] !== 'tenants' || segments[1] !== salon.tenant.id) {
        throw new Error(`Seed dev nie może zapisać ${path} (poza tenants/${salon.tenant.id}).`);
      }
      if (segments.length === 2) continue; // dokument salonu
      const collection = collectionOf(path);
      collections.set(collection, [...(collections.get(collection) ?? []), path]);
    }
    return { tenantId: salon.tenant.id, docs, expected: { ...expected }, collections };
  });
}

// ------------------------------------------------------------
// 3. Kodowanie wartości na format REST Firestore
// ------------------------------------------------------------

export type RestValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { timestampValue: string }
  | { arrayValue: { values: RestValue[] } }
  | { mapValue: { fields: Record<string, RestValue> } };

export function encodeValue(value: unknown, where = 'wartość'): RestValue {
  if (value === null) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`${where}: liczba nieskończona albo NaN.`);
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map((v, i) => encodeValue(v, `${where}[${i}]`)) } };
  }
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return { mapValue: { fields: encodeFields(value as Record<string, unknown>, where) } };
  }
  throw new Error(`${where}: typu ${typeof value} nie da się zapisać w Firestore.`);
}

export function encodeFields(data: object, where = 'dokument'): Record<string, RestValue> {
  const fields: Record<string, RestValue> = {};
  for (const [key, value] of Object.entries(data)) {
    // Jak `ignoreUndefinedProperties`: pole bez wartości nie jest zapisywane.
    if (value === undefined) continue;
    fields[key] = encodeValue(value, `${where}.${key}`);
  }
  return fields;
}

// ------------------------------------------------------------
// 4. Klient REST
// ------------------------------------------------------------

export const CLOUD_BASE_URL = 'https://firestore.googleapis.com/v1';

export interface RestClientOptions {
  /** `CLOUD_BASE_URL` albo `http://<host emulatora>/v1` (tylko testy). */
  baseUrl: string;
  projectId: string;
  /** Token OAuth. Nigdy nie jest wypisywany ani dołączany do komunikatów błędów. */
  accessToken: string;
  fetchFn?: typeof fetch;
}

export interface RestClient {
  /** Które z podanych ścieżek dokumentów istnieją. */
  existing(docPaths: readonly string[]): Promise<Set<string>>;
  /** Identyfikatory podkolekcji dokumentu (działa też, gdy dokumentu nie ma). */
  subcollections(docPath: string): Promise<string[]>;
  /** Identyfikatory dokumentów kolekcji (bez treści). */
  documentIds(collectionPath: string): Promise<string[]>;
  /** `set` pełnych dokumentów, w paczkach. */
  setAll(docs: ReadonlyMap<string, object>): Promise<number>;
}

const WRITE_BATCH = 200;
const READ_BATCH = 100;

export function createRestClient(options: RestClientOptions): RestClient {
  const { baseUrl, projectId, accessToken } = options;
  const fetchFn = options.fetchFn ?? fetch;
  const database = `projects/${projectId}/databases/(default)`;
  const root = `${database}/documents`;
  const nameOf = (path: string): string => `${root}/${path}`;
  const pathOf = (name: string): string => name.slice(root.length + 1);
  let quotaHeader = false;

  async function call(method: 'GET' | 'POST', url: string, body?: unknown): Promise<unknown> {
    for (;;) {
      const response = await fetchFn(url, {
        method,
        headers: {
          authorization: `Bearer ${accessToken}`,
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(quotaHeader ? { 'x-goog-user-project': projectId } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(30_000),
      });
      const text = await response.text();
      if (response.ok) return text === '' ? {} : JSON.parse(text);
      // Token użytkownika (gcloud) bywa odrzucany bez wskazania projektu do
      // rozliczenia limitów — wtedy jedno ponowienie z nagłówkiem projektu.
      if (response.status === 403 && !quotaHeader && /quota project|x-goog-user-project/i.test(text)) {
        quotaHeader = true;
        continue;
      }
      let message = text.slice(0, 300);
      try {
        const parsed = JSON.parse(text) as { error?: { message?: string; status?: string } } | [{ error?: { message?: string; status?: string } }];
        const error = Array.isArray(parsed) ? parsed[0]?.error : parsed.error;
        if (error?.message) message = `${error.status ?? ''} ${error.message}`.trim();
      } catch {
        // odpowiedź nie jest JSON-em — zostaje początek tekstu
      }
      const hint =
        response.status === 401
          ? ' Token wygasł albo jest nieprawidłowy — pobierz nowy: gcloud auth print-access-token.'
          : response.status === 403
            ? ' Konto z tokenu nie ma uprawnień do Firestore w tym projekcie.'
            : '';
      throw new Error(`Firestore REST ${response.status}: ${message}.${hint}`);
    }
  }

  return {
    async existing(docPaths) {
      const found = new Set<string>();
      for (let i = 0; i < docPaths.length; i += READ_BATCH) {
        const chunk = docPaths.slice(i, i + READ_BATCH);
        const rows = (await call('POST', `${baseUrl}/${root}:batchGet`, {
          documents: chunk.map(nameOf),
          // Sama informacja o istnieniu: maska z polem, którego nie ma.
          mask: { fieldPaths: ['seedProbeNoSuchField'] },
        })) as { found?: { name: string } }[];
        for (const row of rows) if (row.found) found.add(pathOf(row.found.name));
      }
      return found;
    },

    async subcollections(docPath) {
      const ids: string[] = [];
      let pageToken: string | undefined;
      do {
        const page = (await call('POST', `${baseUrl}/${nameOf(docPath)}:listCollectionIds`, {
          pageSize: 100,
          ...(pageToken ? { pageToken } : {}),
        })) as { collectionIds?: string[]; nextPageToken?: string };
        ids.push(...(page.collectionIds ?? []));
        pageToken = page.nextPageToken;
      } while (pageToken);
      return ids.sort();
    },

    async documentIds(collectionPath) {
      const ids: string[] = [];
      let pageToken: string | undefined;
      do {
        const query = new URLSearchParams({ pageSize: '300', 'mask.fieldPaths': 'seedProbeNoSuchField' });
        if (pageToken) query.set('pageToken', pageToken);
        const page = (await call('GET', `${baseUrl}/${nameOf(collectionPath)}?${query}`)) as {
          documents?: { name: string }[];
          nextPageToken?: string;
        };
        for (const doc of page.documents ?? []) ids.push(doc.name.slice(doc.name.lastIndexOf('/') + 1));
        pageToken = page.nextPageToken;
      } while (pageToken);
      return ids.sort();
    },

    async setAll(docs) {
      const entries = [...docs];
      for (let i = 0; i < entries.length; i += WRITE_BATCH) {
        await call('POST', `${baseUrl}/${root}:commit`, {
          // `update` bez maski = zastąpienie całego dokumentu (odpowiednik `set`).
          writes: entries.slice(i, i + WRITE_BATCH).map(([path, data]) => ({
            update: { name: nameOf(path), fields: encodeFields(data, path) },
          })),
        });
      }
      return entries.length;
    },
  };
}

// ------------------------------------------------------------
// 5. Próba na sucho, zapis, odczyt kontrolny
// ------------------------------------------------------------

export type Print = (line: string) => void;

/** Część próby na sucho, która nie wymaga połączenia: ścieżki i liczby. */
export function printPlan(plans: readonly SalonPlan[], print: Print): void {
  for (const plan of plans) {
    print(`\n${paths.tenant(plan.tenantId)} — ${plan.docs.size} dokumentów:`);
    for (const [name, count] of Object.entries(plan.expected)) {
      print(`  ${name.padEnd(26)} ${count}`);
    }
    for (const path of plan.docs.keys()) print(`    ${path}`);
  }
  const total = plans.reduce((sum, plan) => sum + plan.docs.size, 0);
  print(`\nRazem: ${total} dokumentów w ${plans.length} salonach.`);
}

export interface Inspection {
  /** Dokumenty seeda, które już istnieją w bazie i zostaną zastąpione. */
  overwritten: string[];
  /** Dokumenty w kolekcjach seeda, których seed nie zawiera (zostają nietknięte). */
  strangers: string[];
  /** Podkolekcje salonu spoza zakresu seeda (zostają nietknięte). */
  otherSubcollections: string[];
}

/** Co już leży w bazie pod ścieżkami seeda. Tylko odczyty. */
export async function inspect(
  client: RestClient,
  plans: readonly SalonPlan[],
  print: Print,
): Promise<Inspection> {
  const result: Inspection = { overwritten: [], strangers: [], otherSubcollections: [] };
  for (const plan of plans) {
    const tenantPath = paths.tenant(plan.tenantId);
    print(`\n${tenantPath} — stan bazy:`);
    const existing = await client.existing([...plan.docs.keys()]);
    const fresh = plan.docs.size - existing.size;
    for (const path of plan.docs.keys()) {
      if (existing.has(path)) {
        result.overwritten.push(path);
        print(`  NADPISANIE istniejącego dokumentu: ${path}`);
      }
    }
    print(`  nowe dokumenty: ${fresh}, nadpisania: ${existing.size}`);

    const seedSubcollections = new Set(
      [...plan.collections.keys()]
        .filter((c) => c.split('/').length === 3)
        .map((c) => c.slice(c.lastIndexOf('/') + 1)),
    );
    for (const id of await client.subcollections(tenantPath)) {
      if (seedSubcollections.has(id)) continue;
      result.otherSubcollections.push(`${tenantPath}/${id}`);
      print(`  podkolekcja spoza zakresu seeda (nietknięta): ${tenantPath}/${id}`);
    }
    for (const [collection, seedPaths] of plan.collections) {
      const seedIds = new Set(seedPaths.map((p) => p.slice(p.lastIndexOf('/') + 1)));
      for (const id of await client.documentIds(collection)) {
        if (seedIds.has(id)) continue;
        result.strangers.push(`${collection}/${id}`);
        print(`  STARY dokument w kolekcji seeda (nie nadpisuję i nie usuwam): ${collection}/${id}`);
      }
    }
  }
  return result;
}

/**
 * Odczyt kontrolny po zapisie: każdy dokument seeda istnieje, a liczba
 * dokumentów w każdej kolekcji seeda zgadza się z oczekiwaną. Dokumenty spoza
 * seeda (stare dane) są wypisane osobno i nie są błędem — skrypt niczego nie
 * usuwa.
 */
export async function verify(
  client: RestClient,
  plans: readonly SalonPlan[],
  print: Print,
): Promise<boolean> {
  let ok = true;
  for (const plan of plans) {
    print(`\n${paths.tenant(plan.tenantId)} — odczyt kontrolny:`);
    const existing = await client.existing([...plan.docs.keys()]);
    const missing = [...plan.docs.keys()].filter((path) => !existing.has(path));
    for (const path of missing) print(`  ZLE brak dokumentu: ${path}`);

    let seedDocsFound = existing.has(paths.tenant(plan.tenantId)) ? 1 : 0;
    let strangers = 0;
    for (const [collection, seedPaths] of plan.collections) {
      const ids = new Set(await client.documentIds(collection));
      const found = seedPaths.filter((p) => ids.has(p.slice(p.lastIndexOf('/') + 1))).length;
      seedDocsFound += found;
      strangers += ids.size - found;
      const fine = found === seedPaths.length;
      print(
        `  ${fine ? 'OK ' : 'ZLE'} ${collection}  ${found}/${seedPaths.length}` +
          (ids.size > found ? `  (+${ids.size - found} spoza seeda)` : ''),
      );
    }
    const fine = missing.length === 0 && seedDocsFound === plan.docs.size;
    if (!fine) ok = false;
    print(
      `  ${fine ? 'OK ' : 'ZLE'} dokumenty seeda: ${seedDocsFound}/${plan.docs.size}` +
        (strangers > 0 ? `; dokumenty spoza seeda w tych kolekcjach: ${strangers}` : ''),
    );
  }
  return ok;
}
