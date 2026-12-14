/**
 * Seed danych PUBLICZNYCH salonów do chmurowego projektu `bookingapp-dev`.
 *
 *   npm run seed:dev                 próba na sucho: lista dokumentów, stan bazy, NIC nie zapisuje
 *   npm run seed:dev -- --apply      zapis + odczyt kontrolny
 *   npm run seed:dev -- --prune      jak próba na sucho + lista starych kategorii i usług do usunięcia
 *   npm run seed:dev -- --apply --prune   zapis, odczyt kontrolny, usunięcie starych kategorii i usług,
 *                                         odczyt kontrolny po sprzątaniu
 *
 * Poświadczenia (PowerShell):
 *   $env:GOOGLE_OAUTH_ACCESS_TOKEN = (gcloud auth print-access-token)
 * Bez tej zmiennej skrypt próbuje Application Default Credentials.
 * Tokenu skrypt nigdy nie wypisuje.
 *
 * Zakres: dokument salonu, kategorie, usługi, profile personelu i grafik
 * tygodniowy salonów z `SALONS` (atelier-nouve, milosz-mma). BEZ kont Auth,
 * `staffPrivate`, `staffSecrets`, klientek, rezerwacji, blokad, dokumentów dni
 * i salonu testowego — patrz `buildDevPlan` w seed-dev-lib.ts.
 *
 * Zapis jest idempotentny (`set` pełnego dokumentu) i sam niczego nie usuwa:
 * stare kolekcje główne z kwietnia (`availability`, `services`, `trainers`)
 * oraz dokumenty spoza seeda pod `tenants/{tid}` zostają nietknięte. Istniejący
 * dokument pod ścieżką seeda (np. `tenants/milosz-mma` w starym modelu) jest
 * ZASTĘPOWANY w całości — próba na sucho wypisuje każdy taki przypadek.
 *
 * `--prune` usuwa WYŁĄCZNIE dokumenty z `tenants/{tid}/categories` i
 * `tenants/{tid}/services`, których nie ma w seedzie (stara oferta salonu).
 * Nigdy personelu, grafików, dokumentów dni, rezerwacji, klientek ani kolekcji
 * głównych. Jeśli choć jedna rezerwacja salonu wskazuje usuwaną usługę, skrypt
 * przerywa przed jakimkolwiek zapisem i wypisuje te rezerwacje — zakres
 * i ograniczenia tej kontroli opisuje `planPrune` w seed-dev-lib.ts.
 *
 * ZABEZPIECZENIE: twarda lista projektów (`ALLOWED_PROJECTS`) i odmowa przy
 * zmiennych emulatora — sprawdzane przed jakimkolwiek połączeniem.
 */
import {
  assertCloudTarget,
  buildDevPlan,
  CLOUD_BASE_URL,
  createRestClient,
  parseArgs,
  printPlan,
  runSeedDev,
} from './seed-dev-lib.ts';

const print = (line: string): void => console.log(line);

/** Token ze zmiennej środowiskowej albo z ADC; `null`, gdy nie ma żadnego. */
async function accessToken(): Promise<{ token: string; source: string } | null> {
  const fromEnv = process.env.GOOGLE_OAUTH_ACCESS_TOKEN?.trim();
  if (fromEnv) return { token: fromEnv, source: 'zmienna GOOGLE_OAUTH_ACCESS_TOKEN' };
  try {
    const { applicationDefault } = await import('firebase-admin/app');
    const { access_token: token } = await applicationDefault().getAccessToken();
    return token ? { token, source: 'Application Default Credentials' } : null;
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const projectId = assertCloudTarget(args.projectId, process.env);

  // Budowa i kontrola danych w pamięci — błąd danych kończy przed połączeniem.
  const plans = buildDevPlan(new Date());

  print(
    `Projekt: ${projectId}   tryb: ${args.apply ? 'ZAPIS (--apply)' : 'próba na sucho'}` +
      (args.prune ? ' + sprzątanie starych kategorii i usług (--prune)' : ''),
  );
  printPlan(plans, print);

  const credentials = await accessToken();
  if (!credentials) {
    throw new Error(
      'Brak poświadczeń: nie ma zmiennej GOOGLE_OAUTH_ACCESS_TOKEN ani Application Default Credentials.\n' +
        'Lista powyżej powstała bez połączenia; stanu bazy nie sprawdzono i nic nie zapisano.\n' +
        'PowerShell:  $env:GOOGLE_OAUTH_ACCESS_TOKEN = (gcloud auth print-access-token); npm run seed:dev',
    );
  }
  print(`\nPoświadczenia: ${credentials.source}.`);
  const client = createRestClient({
    baseUrl: CLOUD_BASE_URL,
    projectId,
    accessToken: credentials.token,
  });

  await runSeedDev(client, plans, { apply: args.apply, prune: args.prune }, print);
}

main().catch((error: unknown) => {
  console.error(`\n${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
