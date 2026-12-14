/**
 * Części seeda projektu dev (`seed-dev.ts`), bez efektów ubocznych przy
 * imporcie: strażnik projektu, zestaw dokumentów, klient REST Firestore,
 * próba na sucho, zapis i odczyt kontrolny, sprzątanie starych kategorii
 * i usług (`--prune`).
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
  /** Usuwanie kategorii i usług spoza seeda; bez `--apply` tylko je wypisuje. */
  prune: boolean;
}

/** `--apply`, `--prune` i `--project <id>` / `--project=<id>`; cokolwiek innego to błąd. */
export function parseArgs(argv: readonly string[]): SeedDevArgs {
  let projectId = DEFAULT_PROJECT;
  let apply = false;
  let prune = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') apply = true;
    else if (arg === '--prune') prune = true;
    else if (arg === '--project') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new Error('Po --project podaj id projektu.');
      projectId = value;
      i += 1;
    } else if (arg.startsWith('--project=')) projectId = arg.slice('--project='.length);
    else throw new Error(`Nieznany argument "${arg}". Dozwolone: --apply, --prune, --project <id>.`);
  }
  return { projectId, apply, prune };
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
  /**
   * Rezerwacje salonu, których pole `serviceId` jest jednym z podanych
   * (dowolny status). Najwyżej `BOOKING_SAMPLE` na paczkę 30 usług — to
   * bezpiecznik, nie raport. Zapytanie po jednym polu: korzysta z indeksu
   * automatycznego, nie wymaga indeksu złożonego.
   */
  bookingsForServices(tenantId: string, serviceIds: readonly string[]): Promise<BookingRef[]>;
  /**
   * Usuwa dokumenty. Przyjmuje WYŁĄCZNIE ścieżki `tenants/{tid}/categories/{id}`
   * i `tenants/{tid}/services/{id}` — każda inna kończy się błędem przed
   * jakimkolwiek żądaniem.
   */
  deletePrunable(docPaths: readonly string[]): Promise<number>;
}

/** Rezerwacja wskazująca usługę — bez danych osobowych (tylko ścieżka, usługa, status, data). */
export interface BookingRef {
  path: string;
  serviceId: string;
  status: string;
  date: string;
}

/** Jedyne kolekcje salonu, z których `--prune` może cokolwiek usunąć. */
export const PRUNABLE_COLLECTIONS: readonly string[] = ['categories', 'services'];

const PRUNABLE_PATH = /^tenants\/([A-Za-z0-9_-]+)\/(categories|services)\/([^/]+)$/;

/** Rozkłada ścieżkę usuwalnego dokumentu albo rzuca. Jedyna brama do usuwania. */
export function parsePrunablePath(path: string): { tenantId: string; collection: string; id: string } {
  const match = PRUNABLE_PATH.exec(path);
  if (!match || !PRUNABLE_COLLECTIONS.includes(match[2])) {
    throw new Error(
      `Odmowa usunięcia ${path}: --prune usuwa wyłącznie dokumenty tenants/{salon}/categories/* ` +
        'i tenants/{salon}/services/*.',
    );
  }
  return { tenantId: match[1], collection: match[2], id: match[3] };
}

/** Limit wartości w filtrze `IN` Firestore. */
const IN_LIMIT = 30;
/** Ile rezerwacji wypisać na paczkę usług (wystarczy jedna, żeby przerwać). */
export const BOOKING_SAMPLE = 20;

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

    async bookingsForServices(tenantId, serviceIds) {
      const found: BookingRef[] = [];
      const text = (value: RestValue | undefined): string =>
        value && 'stringValue' in value ? value.stringValue : '';
      for (let i = 0; i < serviceIds.length; i += IN_LIMIT) {
        const chunk = serviceIds.slice(i, i + IN_LIMIT);
        const rows = (await call('POST', `${baseUrl}/${nameOf(paths.tenant(tenantId))}:runQuery`, {
          structuredQuery: {
            from: [{ collectionId: 'bookings' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'serviceId' },
                op: 'IN',
                value: { arrayValue: { values: chunk.map((id) => ({ stringValue: id })) } },
              },
            },
            // Tylko pola bez danych osobowych.
            select: { fields: [{ fieldPath: 'serviceId' }, { fieldPath: 'status' }, { fieldPath: 'date' }] },
            limit: BOOKING_SAMPLE,
          },
        })) as { document?: { name: string; fields?: Record<string, RestValue> } }[];
        for (const row of rows) {
          if (!row.document) continue;
          const fields = row.document.fields ?? {};
          found.push({
            path: pathOf(row.document.name),
            serviceId: text(fields.serviceId),
            status: text(fields.status),
            date: text(fields.date),
          });
        }
      }
      return found;
    },

    async deletePrunable(docPaths) {
      // Kontrola WSZYSTKICH ścieżek przed pierwszym żądaniem.
      for (const path of docPaths) parsePrunablePath(path);
      for (let i = 0; i < docPaths.length; i += WRITE_BATCH) {
        await call('POST', `${baseUrl}/${root}:commit`, {
          writes: docPaths.slice(i, i + WRITE_BATCH).map((path) => ({ delete: nameOf(path) })),
        });
      }
      return docPaths.length;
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
 * seeda (stare dane) są wypisane osobno i nie są błędem — zapis niczego nie
 * usuwa (stare kategorie i usługi sprząta osobno `--prune`).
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

// ------------------------------------------------------------
// 6. Sprzątanie starych kategorii i usług (`--prune`)
// ------------------------------------------------------------

export interface PrunePlan {
  /** Kategorie i usługi salonów seeda, których seed nie zawiera — do usunięcia. */
  targets: string[];
  /** Rezerwacje wskazujące usuwane usługi. Choć jedna wstrzymuje całe sprzątanie. */
  blockers: BookingRef[];
  /** Usuwane dokumenty z podkolekcjami (usunięcie zostawiłoby osierocone dane). */
  withSubcollections: string[];
}

/**
 * Co usunęłoby `--prune`. Tylko odczyty.
 *
 * Zakres jest zamknięty: wyłącznie kolekcje `categories` i `services` salonów
 * z planu, wyłącznie dokumenty, których id nie ma w seedzie. Personel, grafiki,
 * dokumenty dni, rezerwacje, blokady, klientki, inne podkolekcje i kolekcje
 * główne nie są nawet listowane jako kandydaci.
 *
 * Bezpieczniki:
 * - seed bez żadnego dokumentu w kolekcji → odmowa (pusty seed skasowałby całą
 *   ofertę salonu);
 * - rezerwacja z `serviceId` usuwanej usługi → `blockers` (przeniesienie takiej
 *   wizyty przez klientkę kończy się odmową, gdy usługi nie ma);
 * - dokument z podkolekcjami → `withSubcollections`.
 *
 * Ograniczenia kontroli rezerwacji: sprawdzana jest tylko kolekcja
 * `tenants/{tid}/bookings` po polu `serviceId` (zapytanie po jednym polu, bez
 * indeksu złożonego); rezerwacje ze starego modelu z kwietnia, które nie mają
 * tego pola albo leżą gdzie indziej, nie są widziane. Rezerwacja utworzona
 * między kontrolą a usunięciem też nie — dlatego `applyPrune` powtarza kontrolę
 * tuż przed usunięciem, co skraca to okno do pojedynczych sekund, ale go nie
 * zamyka.
 */
export async function planPrune(
  client: RestClient,
  plans: readonly SalonPlan[],
  print: Print,
): Promise<PrunePlan> {
  const result: PrunePlan = { targets: [], blockers: [], withSubcollections: [] };
  for (const plan of plans) {
    const tenantPath = paths.tenant(plan.tenantId);
    print(`\n${tenantPath} — sprzątanie (--prune):`);
    const staleServices: string[] = [];
    for (const name of PRUNABLE_COLLECTIONS) {
      const collection = `${tenantPath}/${name}`;
      const seedIds = new Set(
        (plan.collections.get(collection) ?? []).map((p) => p.slice(p.lastIndexOf('/') + 1)),
      );
      if (seedIds.size === 0) {
        throw new Error(
          `Seed nie zawiera żadnego dokumentu w ${collection} — odmawiam sprzątania, ` +
            'bo usunęłoby całą kolekcję.',
        );
      }
      for (const id of await client.documentIds(collection)) {
        if (seedIds.has(id)) continue;
        const path = `${collection}/${id}`;
        parsePrunablePath(path);
        result.targets.push(path);
        if (name === 'services') staleServices.push(id);
        print(`  DO USUNIĘCIA: ${path}`);
        if ((await client.subcollections(path)).length > 0) {
          result.withSubcollections.push(path);
          print(`  WSTRZYMANE: ${path} ma podkolekcje`);
        }
      }
    }
    if (staleServices.length > 0) {
      for (const booking of await client.bookingsForServices(plan.tenantId, staleServices)) {
        result.blockers.push(booking);
        print(
          `  WSTRZYMANE: rezerwacja ${booking.path} (status ${booking.status || '?'}, ` +
            `data ${booking.date || '?'}) wskazuje usuwaną usługę ${booking.serviceId}`,
        );
      }
    }
    if (!result.targets.some((path) => path.startsWith(`${tenantPath}/`))) {
      print('  nic do usunięcia');
    }
  }
  return result;
}

/** Rzuca, jeśli sprzątanie jest wstrzymane. Wywoływane PRZED jakimkolwiek zapisem. */
export function assertPruneAllowed(plan: PrunePlan): void {
  if (plan.blockers.length === 0 && plan.withSubcollections.length === 0) return;
  const lines = [
    ...plan.blockers.map((b) => `  rezerwacja ${b.path} → usługa ${b.serviceId}`),
    ...plan.withSubcollections.map((path) => `  podkolekcje pod ${path}`),
  ];
  throw new Error(
    'Sprzątanie (--prune) wstrzymane — nic nie zapisano i nic nie usunięto:\n' +
      `${lines.join('\n')}\n` +
      'Usuń albo przenieś te rezerwacje (na dev: rekordy testowe) i ponów.',
  );
}

/**
 * Usuwa stare kategorie i usługi. Plan jest liczony od nowa tuż przed
 * usunięciem (stan bazy mógł się zmienić od próby na sucho), a każda ścieżka
 * przechodzi przez `parsePrunablePath` — tu i jeszcze raz w kliencie.
 */
export async function applyPrune(
  client: RestClient,
  plans: readonly SalonPlan[],
  print: Print,
): Promise<string[]> {
  const plan = await planPrune(client, plans, print);
  assertPruneAllowed(plan);
  const tenants = new Set(plans.map((p) => p.tenantId));
  const seedPaths = new Set(plans.flatMap((p) => [...p.docs.keys()]));
  for (const path of plan.targets) {
    const { tenantId } = parsePrunablePath(path);
    if (!tenants.has(tenantId)) throw new Error(`Odmowa usunięcia ${path}: salon spoza seeda.`);
    if (seedPaths.has(path)) throw new Error(`Odmowa usunięcia ${path}: to dokument seeda.`);
  }
  if (plan.targets.length > 0) await client.deletePrunable(plan.targets);
  print(`\nUsunięto ${plan.targets.length} starych dokumentów (kategorie i usługi spoza seeda).`);
  return plan.targets;
}

/**
 * Odczyt kontrolny po sprzątaniu: usunięte dokumenty nie istnieją, a kolekcje
 * `categories` i `services` każdego salonu zawierają dokładnie dokumenty seeda.
 */
export async function verifyPrune(
  client: RestClient,
  plans: readonly SalonPlan[],
  deleted: readonly string[],
  print: Print,
): Promise<boolean> {
  let ok = true;
  const stillThere = await client.existing(deleted);
  for (const path of stillThere) {
    ok = false;
    print(`  ZLE dokument nadal istnieje: ${path}`);
  }
  for (const plan of plans) {
    const tenantPath = paths.tenant(plan.tenantId);
    print(`\n${tenantPath} — odczyt kontrolny po sprzątaniu:`);
    for (const name of PRUNABLE_COLLECTIONS) {
      const collection = `${tenantPath}/${name}`;
      const want = (plan.collections.get(collection) ?? [])
        .map((p) => p.slice(p.lastIndexOf('/') + 1))
        .sort();
      const got = await client.documentIds(collection);
      const fine = got.length === want.length && got.every((id, i) => id === want[i]);
      if (!fine) ok = false;
      print(`  ${fine ? 'OK ' : 'ZLE'} ${collection}  ${got.length} dokumentów, w seedzie ${want.length}`);
    }
  }
  return ok;
}

// ------------------------------------------------------------
// 7. Cały przebieg (po uzyskaniu poświadczeń)
// ------------------------------------------------------------

export interface RunOptions {
  apply: boolean;
  prune: boolean;
}

export interface RunResult {
  written: number;
  deleted: string[];
}

/**
 * Próba na sucho albo zapis. Kolejność przy `--apply --prune`: kontrola
 * sprzątania (przed jakimkolwiek zapisem) → zapis → odczyt kontrolny →
 * ponowna kontrola i usunięcie → odczyt kontrolny po sprzątaniu.
 */
export async function runSeedDev(
  client: RestClient,
  plans: readonly SalonPlan[],
  options: RunOptions,
  print: Print,
): Promise<RunResult> {
  const before = await inspect(client, plans, print);
  print(
    `\nIstniejące dokumenty do nadpisania: ${before.overwritten.length}; ` +
      `stare dokumenty w kolekcjach seeda: ${before.strangers.length}; ` +
      `podkolekcje spoza zakresu: ${before.otherSubcollections.length}.`,
  );

  if (options.prune) {
    const plan = await planPrune(client, plans, print);
    print(
      `\nSprzątanie (--prune): ${plan.targets.length} dokumentów do usunięcia ` +
        '(wyłącznie stare kategorie i usługi).',
    );
    assertPruneAllowed(plan);
  }

  if (!options.apply) {
    print(
      options.prune
        ? '\nPróba na sucho: nic nie zapisano i nic nie usunięto. ' +
            'Zapis ze sprzątaniem: npm run seed:dev -- --apply --prune'
        : '\nPróba na sucho: nic nie zapisano. Zapis: npm run seed:dev -- --apply' +
            (before.strangers.length > 0
              ? '\nStare kategorie i usługi usuwa dopiero opcja --prune (lista: npm run seed:dev -- --prune).'
              : ''),
    );
    return { written: 0, deleted: [] };
  }

  let written = 0;
  for (const plan of plans) {
    const count = await client.setAll(plan.docs);
    written += count;
    print(`\nZapisano ${count} dokumentów pod tenants/${plan.tenantId}.`);
  }
  if (!(await verify(client, plans, print))) {
    throw new Error('Stan bazy po zapisie nie zgadza się z oczekiwanym.');
  }

  let deleted: string[] = [];
  if (options.prune) {
    deleted = await applyPrune(client, plans, print);
    if (!(await verifyPrune(client, plans, deleted, print))) {
      throw new Error('Stan bazy po sprzątaniu nie zgadza się z oczekiwanym.');
    }
  }
  print('\nSeed dev OK.');
  return { written, deleted };
}
