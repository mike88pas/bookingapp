// Dane seeda — bez Firebase, same stałe.
//
// Atelier Nouvé: prawdziwa oferta salonu. Usługi, czasy i ceny pochodzą
// z profilu Booksy (docs/booksy-profil.md, stan 2026-12-13), a godziny pracy
// i reguły rezerwacji z odpowiedzi salonu z 2026-12-14. Tam, gdzie odpowiedź
// różni się od Booksy, wygrywa odpowiedź. Niczego tu nie zmyślamy; miejsca
// niepewne są opisane komentarzem „DO POTWIERDZENIA".
//
// Żadnych realnych danych osobowych: klientki i telefony są fikcyjne
// (pula +48 500 000 00x), adresy kont w domenie example.com.
import {
  DEFAULT_BOOKING_LIMITS,
  DEFAULT_TIMEZONE,
} from '../../packages/shared-types/src/model/index.ts';
import type {
  BookingLimits,
  BookingStatus,
  DayOfWeek,
  MinuteRange,
  PriceType,
  RecordSource,
  Service,
  ServiceCategory,
  ServiceSegment,
  ServiceVariant,
  Staff,
  StaffRole,
  Tenant,
} from '../../packages/shared-types/src/model/index.ts';

// ------------------------------------------------------------
// Kształty danych seeda (znaczniki czasu dokłada skrypt)
// ------------------------------------------------------------

export type SeedTenant = Omit<Tenant, 'createdAt' | 'updatedAt'>;
export type SeedService = Omit<Service, 'updatedAt'>;

export interface SeedAccount {
  /** Stały UID w emulatorze Auth — dzięki temu seed jest idempotentny. */
  uid: string;
  email: string;
  /** Hasło testowe, jawne celowo: konto istnieje wyłącznie w emulatorze. */
  password: string;
  displayName: string;
  role: StaffRole;
  /**
   * Id dokumentu `staff/{sid}` tej osoby. Brak = konto bez własnego profilu
   * i grafiku: nie powstaje dla niego ani `staff`, ani `staffPrivate`.
   */
  staffId?: string;
}

export interface SeedClient {
  /** Klucz lokalny do powiązania z rezerwacjami; id dokumentu liczy skrypt. */
  key: string;
  name: string;
  /** E.164, pula fikcyjna. */
  phone: string;
  notes?: string;
  source: RecordSource;
}

export interface SeedBooking {
  id: string;
  /** Który z kolei dzień roboczy (pon.–pt.) po dniu uruchomienia: 1, 2, 3… */
  workdayOffset: number;
  staffId: string;
  serviceId: string;
  variantId: string;
  startMin: number;
  /** Klucz z `clients`; `null` = wpis z panelu bez numeru telefonu. */
  clientKey: string | null;
  /** Wymagane, gdy `clientKey` jest `null`. */
  walkInName?: string;
  status: BookingStatus;
  source: RecordSource;
  clientNote?: string;
  staffNote?: string;
  cancelledBy?: 'client' | 'staff';
}

export interface SeedBlock {
  id: string;
  workdayOffset: number;
  staffId: string;
  startMin: number;
  endMin: number;
  note?: string;
}

export interface SeedSalon {
  tenant: SeedTenant;
  staff: Staff[];
  accounts: SeedAccount[];
  categories: ServiceCategory[];
  services: SeedService[];
  /** Godziny tygodniowe per osoba (`staffId` → dni). */
  weekly: Record<string, Record<DayOfWeek, MinuteRange[]>>;
  clients: SeedClient[];
  bookings: SeedBooking[];
  blocks: SeedBlock[];
}

// ------------------------------------------------------------
// Pomocnicze konstruktory
// ------------------------------------------------------------

const h = (hours: number, minutes = 0): number => hours * 60 + minutes;

const work = (durationMin: number): ServiceSegment => ({ kind: 'work', durationMin });

/** Jedyny wariant usługi — krok wyboru wariantu znika we flow. */
function single(
  segments: ServiceSegment[],
  priceGr: number | null = null,
  priceType: PriceType = 'fixed',
): ServiceVariant[] {
  return [{ id: 'default', label: 'Standard', segments, priceGr, priceType }];
}

/** Złote → grosze. */
const zl = (amount: number): number => amount * 100;

const NO_DAYS: Record<DayOfWeek, MinuteRange[]> = {
  mon: [],
  tue: [],
  wed: [],
  thu: [],
  fri: [],
  sat: [],
  sun: [],
};

// ------------------------------------------------------------
// Atelier Nouvé
// ------------------------------------------------------------

const NOUVE = 'atelier-nouve';
const KINGA = 'kinga';
const AGA = 'aga';

/**
 * Godziny pracy z odpowiedzi salonu z 2026-12-14 (zastępują godziny z profilu
 * Booksy): wt. i śr. 8:00–18:00; pon., czw., pt. 8:00–16:00; sob. 8:00–13:00;
 * niedziela zamknięte. Wizyta musi się w całości zmieścić w godzinach pracy
 * (reguła silnika, potwierdzona przez salon).
 *
 * DO POTWIERDZENIA: salon podał jedne godziny; czy Aga przyjmuje w tych samych
 * — nie wiemy. Do czasu odpowiedzi obie osoby mają ten sam grafik.
 */
const NOUVE_WEEK: Record<DayOfWeek, MinuteRange[]> = {
  ...NO_DAYS,
  mon: [{ startMin: h(8), endMin: h(16) }],
  tue: [{ startMin: h(8), endMin: h(18) }],
  wed: [{ startMin: h(8), endMin: h(18) }],
  thu: [{ startMin: h(8), endMin: h(16) }],
  fri: [{ startMin: h(8), endMin: h(16) }],
  sat: [{ startMin: h(8), endMin: h(13) }],
};

/**
 * Limity rezerwacji Atelier Nouvé (odpowiedzi salonu z 2026-12-14).
 * Siatka 15 min i wyprzedzenie 2 h — bez zmian.
 */
const NOUVE_LIMITS: BookingLimits = {
  ...DEFAULT_BOOKING_LIMITS,
  // Rezerwacje do 6 miesięcy naprzód.
  horizonDays: 180,
  // Salon nie ma kar ani przedpłat i chce, żeby klientka odwoływała i zmieniała
  // termin sama, także w ostatniej chwili: 0 = do samego początku wizyty
  // (po starcie serwer odmawia — `visit_started`).
  freeCancelMin: 0,
  // Salon NIE chce limitu wizyt na klientkę. 10 to wyłącznie bezpiecznik przed
  // nadużyciem (jeden numer blokujący cały grafik), nie reguła salonu.
  maxActiveBookingsPerPhone: 10,
};

interface ServiceInput {
  id: string;
  name: string;
  /**
   * Pusty napis = brak opisu (gdy opis tylko powtarzałby nazwę usługi). Pole
   * zostaje w dokumencie, bo `Model.Service.description` jest wymagane.
   */
  description: string;
  variants: ServiceVariant[];
  bookingMode?: 'instant' | 'request';
  bufferAfterMin?: number;
  preVisitNote?: string;
  /** Tylko przy `request`: usługa-konsultacja, którą klientka umawia zamiast tej. */
  consultationServiceId?: string;
}

/** Nadaje kolejność w kategorii i pola wspólne. */
function inCategory(
  categoryId: string,
  staffId: string,
  inputs: ServiceInput[],
): SeedService[] {
  return inputs.map((input, index) => ({
    id: input.id,
    name: input.name,
    description: input.description,
    categoryId,
    order: index + 1,
    active: true,
    staffIds: [staffId],
    bookingMode: input.bookingMode ?? 'instant',
    variants: input.variants,
    bufferAfterMin: input.bufferAfterMin ?? 0,
    ...(input.preVisitNote ? { preVisitNote: input.preVisitNote } : {}),
    ...(input.consultationServiceId
      ? { consultationServiceId: input.consultationServiceId }
      : {}),
  }));
}

/**
 * Usługa Atelier Nouvé — jedna pozycja cennika Booksy:
 * - JEDEN wariant (Booksy nie ma wariantów długości włosów; rozrzut jest w „od");
 * - JEDEN segment `work` o pełnym czasie z cennika: fryzjerka nie przyjmuje
 *   innej klientki w czasie działania farby, więc segmentów `processing` nie ma;
 * - tryb `instant` (salon przyjmuje dziś wszystkie usługi w Booksy bez zapytania);
 * - bufor po wizycie 0 (salon nie podał żadnego);
 * - opis pusty — salon przyśle własne.
 *
 * Cena w złotych: `fixed` — stała, `from` — „od" (w Booksy z plusem), `free` —
 * usługa bezpłatna, zapisywana jako `priceGr: 0` i `fixed` (0 to nie „brak
 * ceny" — brak ceny to `null`).
 */
function priced(
  id: string,
  name: string,
  durationMin: number,
  price: { fixed: number } | { from: number } | 'free',
  extra: Pick<ServiceInput, 'preVisitNote'> = {},
): ServiceInput {
  const variants =
    price === 'free'
      ? single([work(durationMin)], 0, 'fixed')
      : 'from' in price
        ? single([work(durationMin)], zl(price.from), 'from')
        : single([work(durationMin)], zl(price.fixed), 'fixed');
  return { id, name, description: '', variants, ...extra };
}

/** Jedyna informacja przed wizytą w ofercie: analizy u Agi (odpowiedź salonu). */
const ANALYSIS_NOTE = 'Przyjdź bez makijażu i w prostym ubraniu, np. w legginsach i koszulce.';

// 32 usługi z docs/booksy-profil.md, w kolejności z cennika. Nazwy jak w Booksy
// (poprawiona tylko pisownia „Balayage").
//
// Czasy poza siatką 15 min: silnik i walidacja (`validateService`) przyjmują
// wyłącznie wielokrotności kroku siatki, więc trzy czasy z cennika są
// zaokrąglone W GÓRĘ do siatki (10 → 15, 40 → 45, 80 → 90 min). Zaokrąglenie
// w górę nigdy nie zabiera salonowi czasu. DO POTWIERDZENIA u salonu.
const nouveServices: SeedService[] = [
  ...inCategory('konsultacja', KINGA, [
    // Booksy: 10 min — poza siatką, stąd 15.
    priced('konsultacja-fryzjerska', 'Bezpłatna konsultacja fryzjerska', 15, 'free'),
  ]),
  ...inCategory('strzyzenia', KINGA, [
    priced('strzyzenie-damskie', 'Strzyżenie damskie', 30, { from: 60 }),
    priced('strzyzenie-meskie', 'Strzyżenie męskie', 30, { from: 50 }),
    priced('strzyzenie-mycie-stylizacja', 'Strzyżenie damskie + mycie + stylizacja', 45, { fixed: 100 }),
    priced(
      'strzyzenie-pielegnacja-stylizacja',
      'Strzyżenie + Pielęgnacja Indywidualna + Stylizacja',
      60,
      { fixed: 130 },
    ),
  ]),
  ...inCategory('koloryzacja', KINGA, [
    priced('koloryzacja-jednolita', 'Koloryzacja jednolita / pokrycie siwizny / odrost', 90, { from: 180 }),
    priced('refleksy-front-blond', 'Refleksy / Front Blond + tonowanie', 150, { from: 300 }),
    priced('balayage-airtouch-shatush', 'Balayage / AirTouch / Shatush + Tonowanie', 210, { from: 450 }),
    priced('tonowanie', 'Tonowanie (odświeżenie koloru)', 75, { fixed: 160 }),
    priced('dekoloryzacja-kwasowa', 'Dekoloryzacja kwasowa + pigmentacja docelowa', 180, { fixed: 450 }),
  ]),
  ...inCategory('stylizacja', KINGA, [
    // Booksy: 40 min — poza siatką, stąd 45.
    priced('mycie-stylizacja', 'Mycie + Stylizacja — fale, prostowanie, modelowanie', 45, { fixed: 80 }),
  ]),
  ...inCategory('hair-spa', KINGA, [
    // Booksy: 1 h 20 min — poza siatką, stąd 90.
    priced('hair-head-spa', 'Hair & Head Spa', 90, { fixed: 180 }),
    priced('masaz-shiatsu', 'Japoński Masaż Shiatsu', 30, { fixed: 80 }),
    priced('masaz-tao-tao-gua-sha', 'Masaż Głowy Tao Tao & Gua Sha', 30, { fixed: 80 }),
  ]),
  ...inCategory('pielegnacja', KINGA, [
    priced('odbudowa-k18', 'Odbudowa K18 REPAIR', 30, { from: 100 }),
    priced('regeneracja-olaplex', 'Regeneracja Olaplex', 30, { from: 100 }),
    priced('sauna-ozonowa', 'Sauna Ozonowa', 30, { fixed: 90 }),
    priced('botox-na-wlosy', 'Botox na włosy', 120, { from: 250 }),
    priced('keratynowe-prostowanie', 'Keratynowe prostowanie włosów', 180, { from: 450 }),
    priced('nanoplastia', 'Nanoplastia włosów', 210, { from: 500 }),
  ]),
  ...inCategory('przedluzanie', KINGA, [
    priced('rekonstrukcja-bokow', 'Rekonstrukcja wykruszonych boków', 120, { from: 700 }),
    priced('przedluzanie-zageszczanie', 'Przedłużanie i zagęszczanie włosów', 210, { from: 1000 }),
    priced('sciagniecie-wlosow', 'Ściągnięcie włosów doczepianych', 90, { from: 150 }),
  ]),
  // Wszystkie usługi Agi w JEDNEJ kategorii — salon potwierdził jedną grupę.
  ...inCategory('styl-i-wizerunek', AGA, [
    priced('analiza-kolorystyczna', 'Analiza kolorystyczna', 60, { fixed: 150 }, {
      preVisitNote: ANALYSIS_NOTE,
    }),
    priced('zakupy-w-atelier', 'Indywidualne zakupy ze stylistką w Atelier', 30, 'free'),
    priced('analiza-sylwetki', 'Analiza sylwetki', 60, { fixed: 150 }, {
      preVisitNote: ANALYSIS_NOTE,
    }),
    priced('przeglad-szafy', 'Przegląd szafy / Szafa kapsułowa', 180, { from: 300 }),
    // W Booksy z dopiskiem „(multiusługa)" — to rodzaj pozycji w Booksy, nie
    // część nazwy dla klientki.
    priced(
      'analiza-kolorystyczna-i-sylwetki',
      'Analiza kolorystyczna & Analiza sylwetki',
      120,
      { fixed: 250 },
      { preVisitNote: ANALYSIS_NOTE },
    ),
    priced('zakupy-ze-stylistka', 'Zakupy ze stylistką', 180, { from: 300 }),
    priced('metamorfoza-wizerunkowa', 'Metamorfoza wizerunkowa', 180, { from: 400 }),
    priced('metamorfoza-atelier', 'Metamorfoza Atelier', 240, { from: 550 }),
    // DO POTWIERDZENIA: na zrzucie z Booksy końcówkę ceny zasłania przycisk —
    // nie wiadomo, czy to „800 zł", czy „od 800 zł". Przyjęte „od", jak przy
    // pozostałych metamorfozach. 6 h 30 min mieści się tylko w dniach 8:00–16:00
    // i 8:00–18:00 (w sobotę nie ma terminów).
    priced('metamorfoza-atelier-premium', 'Metamorfoza Atelier Premium', 390, { from: 800 }),
  ]),
];

export const atelierNouve: SeedSalon = {
  tenant: {
    id: NOUVE,
    slug: NOUVE,
    displayName: 'Atelier Nouvé',
    tagline: 'Hair & Style Boutique',
    timezone: DEFAULT_TIMEZONE,
    locale: 'pl',
    paymentMode: 'none',
    theme: 'nouve',
    domains: [],
    bookingLimits: NOUVE_LIMITS,
    contact: {
      // Numery z ulotki celowo nie trafiają do repo (zasada twarda 5).
      phone: '',
      instagram: '@atelier.nouve',
      addressLine: 'ul. Słowackiego 1, Rynek',
      city: 'Krosno',
    },
    active: true,
  },
  // Role potwierdzone przez Michała 2026-12-13 (docs/salon-atelier-nouve.md):
  // Aga = styl i moda, Kinga = fryzjerstwo. Kolejność jak w dokumencie.
  // Opisy oparte na opisie profilu Booksy (docs/booksy-profil.md) — salon może
  // przysłać własne.
  staff: [
    {
      id: AGA,
      displayName: 'Aga',
      roleLabel: 'Personalna stylistka',
      bio: 'Pomagam odkryć własny styl: analiza kolorystyczna, analiza sylwetki i indywidualne konsultacje wizerunkowe. Do dyspozycji jest kameralna przymierzalnia i zaplecze stylistyczne.',
      order: 1,
      active: true,
    },
    {
      id: KINGA,
      displayName: 'Kinga',
      roleLabel: 'Fryzjerka',
      bio: 'Od ponad 8 lat pracuję w zawodzie fryzjera — w Polsce i w Norwegii, także jako szkoleniowiec. Stawiam na piękne włosy, świadomą pielęgnację i indywidualne podejście do każdej osoby.',
      order: 2,
      active: true,
    },
  ],
  accounts: [
    {
      uid: 'seed-nouve-kinga',
      email: 'kinga.nouve@example.com',
      password: 'emulator-kinga-123',
      displayName: 'Kinga (test)',
      role: 'owner',
      staffId: KINGA,
    },
    {
      uid: 'seed-nouve-aga',
      email: 'aga.nouve@example.com',
      password: 'emulator-aga-123',
      displayName: 'Aga (test)',
      // Kinga i Aga są współwłaścicielkami — obie mają rolę `owner`.
      role: 'owner',
      staffId: AGA,
    },
    {
      // Konto WYŁĄCZNIE do testów roli `staff` w emulatorze. Celowo bez
      // `staffId`: nie ma dokumentu `staff/{sid}`, więc nie pojawia się na
      // stronie salonu ani przy wyborze osoby. Reguły pozwalają mu czytać
      // rezerwacje, blokady i klientki oraz edytować opisowe pola karty
      // klientki; usług, kategorii, profili i grafików nie zmienia.
      uid: 'seed-nouve-staff-test',
      email: 'personel.test@example.com',
      password: 'emulator-personel-123',
      displayName: 'Konto testowe roli staff',
      role: 'staff',
    },
  ],
  // Fryzjerstwo: grupy z cennika Booksy. Bezpłatna konsultacja (w Booksy „bez
  // kategorii") ma własną kategorię na początku — klientka, która nie wie, co
  // wybrać, widzi ją jako pierwszą. Opisów kategorii nie ma (salon ich nie podał).
  categories: [
    { id: 'konsultacja', name: 'Konsultacja', order: 1, active: true },
    { id: 'strzyzenia', name: 'Strzyżenia', order: 2, active: true },
    { id: 'koloryzacja', name: 'Koloryzacja, blond, refleksy', order: 3, active: true },
    { id: 'stylizacja', name: 'Stylizacja', order: 4, active: true },
    { id: 'hair-spa', name: 'Head & Hair Spa', order: 5, active: true },
    { id: 'pielegnacja', name: 'Pielęgnacja i odbudowa', order: 6, active: true },
    { id: 'przedluzanie', name: 'Przedłużanie i zagęszczanie', order: 7, active: true },
    { id: 'styl-i-wizerunek', name: 'Styl i wizerunek', order: 8, active: true },
  ],
  services: nouveServices,
  weekly: { [KINGA]: NOUVE_WEEK, [AGA]: NOUVE_WEEK },
  // Klientki FIKCYJNE: imiona zmyślone, telefony z puli +48 500 000 00x.
  clients: [
    { key: 'c1', name: 'Testowa Alicja', phone: '+48500000001', source: 'online' },
    { key: 'c2', name: 'Testowa Beata', phone: '+48500000002', source: 'online' },
    {
      key: 'c3',
      name: 'Testowa Celina',
      phone: '+48500000003',
      notes: 'Klientka przykładowa z seeda (wpis z panelu).',
      source: 'panel',
    },
    { key: 'c4', name: 'Testowa Dorota', phone: '+48500000004', source: 'online' },
    { key: 'c5', name: 'Testowa Ewa', phone: '+48500000005', source: 'online' },
  ],
  // Przykładowe wizyty emulatora. Dni robocze to pon.–pt., więc każda wizyta
  // mieści się w najkrótszym z tych dni (8:00–16:00).
  bookings: [
    // --- 1. dzień roboczy ---
    {
      // Koloryzacja: jeden segment `work` 9:00–10:30 (bez czasu działania farby).
      id: 'seed-nouve-01',
      workdayOffset: 1,
      staffId: KINGA,
      serviceId: 'koloryzacja-jednolita',
      variantId: 'default',
      startMin: h(9),
      clientKey: 'c1',
      status: 'confirmed',
      source: 'online',
      clientNote: 'Wiadomość przykładowa: chciałabym cieplejszy odcień.',
    },
    {
      id: 'seed-nouve-02',
      workdayOffset: 1,
      staffId: KINGA,
      serviceId: 'strzyzenie-damskie',
      variantId: 'default',
      startMin: h(13),
      clientKey: 'c2',
      status: 'confirmed',
      source: 'online',
    },
    {
      id: 'seed-nouve-03',
      workdayOffset: 1,
      staffId: AGA,
      serviceId: 'analiza-kolorystyczna',
      variantId: 'default',
      startMin: h(10),
      clientKey: 'c4',
      status: 'confirmed',
      source: 'online',
    },
    // --- 2. dzień roboczy ---
    {
      // Tonowanie: 13:00–14:15, wpis z panelu z notatką personelu.
      id: 'seed-nouve-04',
      workdayOffset: 2,
      staffId: KINGA,
      serviceId: 'tonowanie',
      variantId: 'default',
      startMin: h(13),
      clientKey: 'c3',
      status: 'confirmed',
      source: 'panel',
      staffNote: 'Notatka przykładowa personelu.',
    },
    {
      // Wpis z panelu bez numeru telefonu — `clientId` i `clientPhone` są `null`.
      // Zaraz po poprzedniej wizycie (14:30–15:00), bez nakładania: w ofercie
      // salonu nie ma segmentów `processing`, na które można by wejść „na zakładkę".
      id: 'seed-nouve-05',
      workdayOffset: 2,
      staffId: KINGA,
      serviceId: 'strzyzenie-meskie',
      variantId: 'default',
      startMin: h(14, 30),
      clientKey: null,
      walkInName: 'Testowa Franciszka',
      status: 'confirmed',
      source: 'panel',
    },
    {
      // Usługa bezpłatna: w rezerwacji `priceGr: 0`, nie `null`.
      id: 'seed-nouve-06',
      workdayOffset: 2,
      staffId: AGA,
      serviceId: 'zakupy-w-atelier',
      variantId: 'default',
      startMin: h(12),
      clientKey: 'c1',
      status: 'confirmed',
      source: 'online',
    },
    // --- 3. dzień roboczy ---
    {
      id: 'seed-nouve-07',
      workdayOffset: 3,
      staffId: KINGA,
      serviceId: 'hair-head-spa',
      variantId: 'default',
      startMin: h(10),
      clientKey: 'c5',
      status: 'confirmed',
      source: 'online',
    },
    {
      // Odwołana — istnieje jako rezerwacja, ale NIE ma jej w dokumencie dnia.
      id: 'seed-nouve-08',
      workdayOffset: 3,
      staffId: KINGA,
      serviceId: 'konsultacja-fryzjerska',
      variantId: 'default',
      startMin: h(15),
      clientKey: 'c2',
      status: 'cancelled',
      source: 'online',
      cancelledBy: 'client',
    },
    {
      id: 'seed-nouve-09',
      workdayOffset: 3,
      staffId: AGA,
      serviceId: 'analiza-sylwetki',
      variantId: 'default',
      startMin: h(14),
      clientKey: 'c4',
      status: 'confirmed',
      source: 'online',
    },
  ],
  blocks: [
    {
      id: 'seed-nouve-block-01',
      workdayOffset: 1,
      staffId: KINGA,
      startMin: h(12),
      endMin: h(12, 30),
      note: 'Przerwa (blokada przykładowa)',
    },
  ],
};

// ------------------------------------------------------------
// milosz-mma — dane przeniesione ze starych skryptów seed
// (seed-milosz.ts, seed-availability*.mjs) na nowy model.
// ------------------------------------------------------------

const MMA = 'milosz-mma';
const MILOSZ = 'milosz';

/** Stara usługa = jeden wariant z jednym segmentem `work`, cena stała. */
function mmaService(
  order: number,
  id: string,
  name: string,
  durationMin: number,
  priceGr: number,
  description: string,
): SeedService {
  return {
    id,
    name,
    description,
    categoryId: 'mma',
    order,
    active: true,
    staffIds: [MILOSZ],
    bookingMode: 'instant',
    variants: single([work(durationMin)], priceGr),
    bufferAfterMin: 0,
  };
}

const MMA_WEEKDAY: MinuteRange[] = [
  { startMin: h(9), endMin: h(12) },
  { startMin: h(15), endMin: h(19) },
];

export const miloszMma: SeedSalon = {
  tenant: {
    id: MMA,
    slug: MMA,
    displayName: 'Miłosz Kornasiewicz',
    timezone: DEFAULT_TIMEZONE,
    locale: 'pl',
    // Stary seed miał pola Stripe z `stripeOnboardingComplete: false`.
    // Nowy model ich nie ma, a kodu Stripe nie ruszamy (zasada twarda 8),
    // więc w emulatorze salon działa bez płatności online.
    paymentMode: 'none',
    theme: 'cage',
    domains: [],
    bookingLimits: { ...DEFAULT_BOOKING_LIMITS },
    contact: { phone: '', city: 'Krosno' },
    active: true,
  },
  staff: [
    {
      id: MILOSZ,
      displayName: 'Miłosz Kornasiewicz',
      roleLabel: 'Trener MMA / zawodnik',
      bio: 'Zawodowy zawodnik MMA i trener. Prowadzę treningi 1-on-1 oraz grupowe w klubie MMA Krosno.',
      order: 1,
      active: true,
    },
  ],
  accounts: [
    {
      uid: 'seed-mma-milosz',
      email: 'milosz.mma@example.com',
      password: 'emulator-milosz-123',
      displayName: 'Miłosz (test)',
      role: 'owner',
      staffId: MILOSZ,
    },
  ],
  categories: [{ id: 'mma', name: 'MMA', order: 1, active: true }],
  services: [
    mmaService(
      1,
      'svc-1on1',
      'Trening indywidualny 1-on-1',
      60,
      18000,
      'Indywidualny trening MMA dopasowany do Twojego poziomu.',
    ),
    mmaService(
      2,
      'svc-group-mma',
      'Grupowy trening MMA',
      90,
      7000,
      'Grupowe zajęcia MMA w klubie MMA Krosno.',
    ),
    mmaService(
      3,
      'svc-sparring',
      'Sparring kontrolowany',
      60,
      12000,
      'Sparring z kontrolowanym kontaktem pod okiem trenera.',
    ),
    // Stary seed nie miał opisu tej usługi.
    mmaService(4, 'svc-boks', 'Trening boksu 1-on-1', 60, 15000, ''),
  ],
  weekly: {
    [MILOSZ]: {
      mon: MMA_WEEKDAY,
      tue: MMA_WEEKDAY,
      wed: MMA_WEEKDAY,
      thu: MMA_WEEKDAY,
      fri: MMA_WEEKDAY,
      sat: [{ startMin: h(10), endMin: h(14) }],
      sun: [],
    },
  },
  clients: [
    { key: 'm1', name: 'Testowy Adam', phone: '+48500000006', source: 'online' },
    { key: 'm2', name: 'Testowy Bartek', phone: '+48500000007', source: 'online' },
  ],
  bookings: [
    {
      id: 'seed-mma-01',
      workdayOffset: 1,
      staffId: MILOSZ,
      serviceId: 'svc-1on1',
      variantId: 'default',
      startMin: h(9),
      clientKey: 'm1',
      status: 'confirmed',
      source: 'online',
    },
    {
      id: 'seed-mma-02',
      workdayOffset: 1,
      staffId: MILOSZ,
      serviceId: 'svc-sparring',
      variantId: 'default',
      startMin: h(16),
      clientKey: 'm2',
      status: 'confirmed',
      source: 'online',
    },
    {
      id: 'seed-mma-03',
      workdayOffset: 2,
      staffId: MILOSZ,
      serviceId: 'svc-boks',
      variantId: 'default',
      startMin: h(17),
      clientKey: 'm1',
      status: 'confirmed',
      source: 'online',
    },
  ],
  blocks: [],
};

export const SALONS: SeedSalon[] = [atelierNouve, miloszMma];

// ------------------------------------------------------------
// Salon testowy — WYŁĄCZNIE dane testowe, nie oferta żadnego salonu.
//
// Po co: krok „Do kogo?" i „Dowolna osoba" pojawiają się tylko przy usłudze,
// którą wykonują co najmniej dwie osoby. W Atelier Nouvé Kinga i Aga nie mają
// wspólnych usług, a dopisanie takiej usługi sfałszowałoby ofertę salonu.
// Dlatego jest osobny, jawnie testowy salon `/b/salon-testowy`.
//
// Celowo poza `SALONS`: ta lista to salony rzeczywiste (sprawdza ją
// packages/booking-core/src/seed.test.ts); salon testowy trafia tylko do
// emulatora i nigdy nie może zostać załadowany na dev ani prod.
// ------------------------------------------------------------

const TEST_SALON = 'salon-testowy';
const OSOBA_A = 'osoba-a';
const OSOBA_B = 'osoba-b';

/** Usługa testowa dla dwóch osób. */
function sharedService(order: number, input: ServiceInput): SeedService {
  return { ...inCategory('testowe', OSOBA_A, [input])[0], order, staffIds: [OSOBA_A, OSOBA_B] };
}

export const salonTestowy: SeedSalon = {
  tenant: {
    id: TEST_SALON,
    slug: TEST_SALON,
    displayName: 'Salon Testowy (emulator)',
    tagline: 'Dane wyłącznie testowe',
    timezone: DEFAULT_TIMEZONE,
    locale: 'pl',
    paymentMode: 'none',
    theme: 'default',
    domains: [],
    bookingLimits: { ...DEFAULT_BOOKING_LIMITS },
    contact: { phone: '', city: 'Emulator' },
    active: true,
  },
  staff: [
    { id: OSOBA_A, displayName: 'Osoba Testowa A', roleLabel: 'Rola testowa', order: 1, active: true },
    { id: OSOBA_B, displayName: 'Osoba Testowa B', roleLabel: 'Rola testowa', order: 2, active: true },
  ],
  accounts: [
    {
      uid: 'seed-test-owner',
      email: 'wlascicielka.test@example.com',
      password: 'emulator-test-123',
      displayName: 'Właścicielka salonu testowego',
      role: 'owner',
      staffId: OSOBA_A,
    },
  ],
  categories: [{ id: 'testowe', name: 'Usługi testowe', order: 1, active: true }],
  services: [
    // Jeden wariant, dwie osoby: kroki usługa → osoba → termin → dane.
    sharedService(1, {
      id: 'usluga-dwie-osoby',
      name: 'Usługa testowa dla dwóch osób',
      description: 'Dane testowe: jedną usługę wykonują dwie osoby.',
      variants: single([work(45)], 10000),
    }),
    // Dwa warianty i dwie osoby: pełne pięć kroków.
    sharedService(2, {
      id: 'usluga-warianty-dwie-osoby',
      name: 'Usługa testowa z wariantami dla dwóch osób',
      description: 'Dane testowe: dwa warianty i dwie osoby — pełne pięć kroków.',
      variants: [
        { id: 'krotki', label: 'Wariant krótki', segments: [work(30)], priceGr: 8000, priceType: 'fixed' },
        { id: 'dlugi', label: 'Wariant długi', segments: [work(60)], priceGr: 15000, priceType: 'from' },
      ],
      preVisitNote: 'Informacja testowa przed wizytą.',
    }),
  ],
  // Różne godziny, żeby „Dowolna osoba" miała więcej terminów niż każda z osobna:
  // A pracuje 9:00–14:00, B 12:00–18:00 (pon.–pt.).
  weekly: {
    [OSOBA_A]: {
      ...NO_DAYS,
      mon: [{ startMin: h(9), endMin: h(14) }],
      tue: [{ startMin: h(9), endMin: h(14) }],
      wed: [{ startMin: h(9), endMin: h(14) }],
      thu: [{ startMin: h(9), endMin: h(14) }],
      fri: [{ startMin: h(9), endMin: h(14) }],
    },
    [OSOBA_B]: {
      ...NO_DAYS,
      mon: [{ startMin: h(12), endMin: h(18) }],
      tue: [{ startMin: h(12), endMin: h(18) }],
      wed: [{ startMin: h(12), endMin: h(18) }],
      thu: [{ startMin: h(12), endMin: h(18) }],
      fri: [{ startMin: h(12), endMin: h(18) }],
    },
  },
  clients: [{ key: 't1', name: 'Testowa Grażyna', phone: '+48500000008', source: 'online' }],
  bookings: [
    {
      // Osoba A zajęta 12:00–12:45: w tym czasie „dowolna" proponuje termin u B.
      id: 'seed-test-01',
      workdayOffset: 1,
      staffId: OSOBA_A,
      serviceId: 'usluga-dwie-osoby',
      variantId: 'default',
      startMin: h(12),
      clientKey: 't1',
      status: 'confirmed',
      source: 'online',
    },
  ],
  blocks: [],
};

/** Salony istniejące tylko w emulatorze (patrz komentarz wyżej). */
export const EMULATOR_TEST_SALONS: SeedSalon[] = [salonTestowy];
