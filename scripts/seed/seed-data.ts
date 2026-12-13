// Dane seeda emulatora — bez Firebase, same stałe.
//
// UWAGA: wszystkie czasy usług Atelier Nouvé są TYMCZASOWE (tabela „Usługi do
// seeda" w docs/model-uslug.md) i czekają na potwierdzenie Kingi i Agi.
// Cen salon nie podał — wszędzie `priceGr: null`. Niczego tu nie zmyślamy
// ponad to, co jest w docs/model-uslug.md i docs/salon-atelier-nouve.md.
//
// Żadnych realnych danych osobowych: klientki i telefony są fikcyjne
// (pula +48 500 000 00x), adresy kont w domenie example.com.
import {
  DEFAULT_BOOKING_LIMITS,
  DEFAULT_TIMEZONE,
} from '../../packages/shared-types/src/model/index.ts';
import type {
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
const processing = (durationMin: number): ServiceSegment => ({
  kind: 'processing',
  durationMin,
});

/** praca / działanie / praca */
const wpw = (a: number, b: number, c: number): ServiceSegment[] => [
  work(a),
  processing(b),
  work(c),
];

/** Jedyny wariant usługi — krok wyboru wariantu znika we flow. */
function single(segments: ServiceSegment[], priceGr: number | null = null): ServiceVariant[] {
  return [
    { id: 'default', label: 'Standard', segments, priceGr, priceType: 'fixed' },
  ];
}

/**
 * Trzy warianty długości włosów (nazwy z docs/model-uslug.md).
 * Cena „od", bo gęstość włosów nie jest osobną osią — ale kwoty nie znamy.
 */
function byLength(
  short: ServiceSegment[],
  medium: ServiceSegment[],
  long: ServiceSegment[],
): ServiceVariant[] {
  const priceType: PriceType = 'from';
  return [
    { id: 'short', label: 'Krótkie — do brody', segments: short, priceGr: null, priceType },
    { id: 'medium', label: 'Średnie — do ramion', segments: medium, priceGr: null, priceType },
    { id: 'long', label: 'Długie — za ramiona', segments: long, priceGr: null, priceType },
  ];
}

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

/** 9:00–18:00 pon.–pt. Założenie do potwierdzenia (sobota nieznana). */
const NOUVE_WEEK: Record<DayOfWeek, MinuteRange[]> = {
  ...NO_DAYS,
  mon: [{ startMin: h(9), endMin: h(18) }],
  tue: [{ startMin: h(9), endMin: h(18) }],
  wed: [{ startMin: h(9), endMin: h(18) }],
  thu: [{ startMin: h(9), endMin: h(18) }],
  fri: [{ startMin: h(9), endMin: h(18) }],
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

// Usługi „na zapytanie": opis mówi tylko o usłudze. Zdanie o ustalaniu terminu
// i przycisk „Umów konsultację" dokłada aplikacja na podstawie
// `consultationServiceId` (bez niego głównym działaniem jest kontakt z salonem).

// Wszystkie czasy poniżej: TYMCZASOWE, do potwierdzenia przez salon.
const nouveServices: SeedService[] = [
  ...inCategory('strzyzenia', KINGA, [
    {
      id: 'strzyzenie-damskie',
      name: 'Strzyżenie damskie z modelowaniem',
      description: '',
      variants: byLength([work(45)], [work(60)], [work(75)]),
    },
    {
      id: 'podciecie-grzywki',
      name: 'Podcięcie grzywki',
      description: '',
      variants: single([work(15)]),
    },
    {
      // Do potwierdzenia, czy salon w ogóle strzyże mężczyzn (pytanie 9).
      id: 'strzyzenie-meskie',
      name: 'Strzyżenie męskie',
      description: '',
      variants: single([work(30)]),
    },
  ]),
  ...inCategory('koloryzacje', KINGA, [
    // Konsultacja na pierwszej pozycji, jak w pozostałych kategoriach.
    {
      id: 'konsultacja-koloru',
      name: 'Konsultacja koloru',
      description: 'Rozmowa o kolorze i ocena włosów przed koloryzacją.',
      variants: single([work(30)]),
    },
    {
      id: 'farbowanie-odrostu',
      name: 'Farbowanie odrostu',
      description: 'Koloryzacja samego odrostu w dotychczasowym kolorze.',
      variants: byLength(wpw(30, 45, 30), wpw(30, 45, 45), wpw(30, 45, 60)),
    },
    {
      id: 'koloryzacja-calosciowa',
      name: 'Koloryzacja całościowa',
      description: 'Jednolity kolor na całej długości włosów.',
      variants: byLength(wpw(30, 45, 30), wpw(45, 45, 45), wpw(60, 45, 60)),
    },
    {
      id: 'tonowanie',
      name: 'Tonowanie / odświeżenie koloru',
      description: 'Odświeżenie odcienia i blasku bez zmiany koloru.',
      // Przerwa krótsza niż 30 min nie jest segmentem — jeden segment pracy.
      variants: byLength([work(60)], [work(75)], [work(90)]),
    },
    {
      // Tryb `instant` do potwierdzenia (pytanie 7).
      id: 'refleksy-balayage',
      name: 'Refleksy / balayage',
      description: 'Rozjaśnienia i refleksy z naturalnym przejściem koloru.',
      variants: byLength(wpw(90, 30, 60), wpw(120, 30, 75), wpw(150, 30, 90)),
    },
    {
      // Tryb `instant` do potwierdzenia (pytanie 7).
      id: 'odswiezenie-blondu',
      name: 'Odświeżenie blondu (odrost z tonowaniem)',
      description: 'Rozjaśnienie odrostu i tonowanie całości.',
      variants: byLength(wpw(45, 45, 60), wpw(45, 45, 75), wpw(45, 45, 90)),
    },
    {
      // Jak koloryzacja całościowa, ostatni segment +30 min.
      id: 'koloryzacja-ze-strzyzeniem',
      name: 'Koloryzacja ze strzyżeniem',
      description: 'Jeden kolor na całej długości, strzyżenie i modelowanie.',
      variants: byLength(wpw(30, 45, 60), wpw(45, 45, 75), wpw(60, 45, 90)),
    },
    {
      id: 'korekta-koloru',
      name: 'Korekta koloru / dekoloryzacja',
      description: 'Zmiana lub naprawa koloru wymaga obejrzenia włosów.',
      bookingMode: 'request',
      variants: [],
      consultationServiceId: 'konsultacja-koloru',
    },
  ]),
  ...inCategory('pielegnacja', KINGA, [
    {
      id: 'zabieg-regenerujacy',
      name: 'Zabieg regenerujący z modelowaniem',
      description: '',
      variants: byLength([work(60)], [work(75)], [work(90)]),
    },
  ]),
  ...inCategory('hair-spa', KINGA, [
    {
      id: 'rytual-hair-spa',
      name: 'Rytuał Hair Spa',
      description: '',
      variants: byLength([work(75)], [work(90)], [work(90)]),
    },
  ]),
  ...inCategory('przedluzanie', KINGA, [
    {
      id: 'konsultacja-przedluzanie',
      name: 'Konsultacja przed przedłużaniem',
      description: 'Dobór metody, długości i koloru pasm.',
      variants: single([work(30)]),
    },
    {
      id: 'przedluzanie-zakladanie',
      name: 'Przedłużanie — zakładanie',
      description: 'Metodę, długość i liczbę pasm dobieramy na konsultacji.',
      bookingMode: 'request',
      variants: [],
      consultationServiceId: 'konsultacja-przedluzanie',
    },
    {
      id: 'przedluzanie-podciagniecie',
      name: 'Przedłużanie — podciągnięcie / zdjęcie',
      description: '',
      bookingMode: 'request',
      // Celowo BEZ `consultationServiceId`: to obsługa pasm już założonych,
      // a „Konsultacja przed przedłużaniem" dotyczy doboru nowych. Czy salon
      // chce tu konsultacji — do potwierdzenia (pytanie 10 w docs/model-uslug.md).
      // Przy okazji jedyny w seedzie przypadek ekranu „na zapytanie" bez konsultacji.
      variants: [],
    },
  ]),
  ...inCategory('analizy', AGA, [
    {
      id: 'analiza-kolorystyczna',
      name: 'Analiza kolorystyczna',
      description: 'Dobór palety kolorów, które podkreślają Twoją urodę.',
      variants: single([work(90)]),
      bufferAfterMin: 15,
      preVisitNote: 'Przyjdź bez makijażu.',
    },
    {
      id: 'analiza-sylwetki',
      name: 'Analiza sylwetki',
      description: 'Określenie typu sylwetki i fasonów, które jej służą.',
      variants: single([work(90)]),
      bufferAfterMin: 15,
    },
  ]),
  ...inCategory('stylizacje', AGA, [
    {
      id: 'konsultacja-stylu',
      name: 'Konsultacja stylu (w salonie)',
      description: 'Rozmowa o Twoim stylu i kierunku zmian.',
      variants: single([work(60)]),
    },
    {
      id: 'kapsula-garderoby',
      name: 'Kapsuła garderoby',
      description: 'Spójna garderoba dopasowana do Twojego stylu.',
      bookingMode: 'request',
      variants: [],
      consultationServiceId: 'konsultacja-stylu',
    },
  ]),
  ...inCategory('metamorfozy', AGA, [
    {
      id: 'konsultacja-metamorfoza',
      name: 'Konsultacja przed metamorfozą',
      description: 'Ustalenie zakresu i etapów metamorfozy.',
      variants: single([work(30)]),
    },
    {
      id: 'metamorfoza-wizerunkowa',
      name: 'Metamorfoza wizerunkowa',
      description: '',
      bookingMode: 'request',
      variants: [],
      consultationServiceId: 'konsultacja-metamorfoza',
    },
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
    bookingLimits: { ...DEFAULT_BOOKING_LIMITS },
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
  staff: [
    {
      id: AGA,
      displayName: 'Aga',
      roleLabel: 'Styl i moda',
      bio: 'Moda to coś więcej niż ubrania – to sposób wyrażania siebie. Pomagam odkrywać indywidualny styl. Tworzę stylizacje, które podkreślają osobowość, urodę i pewność siebie.',
      order: 1,
      active: true,
    },
    {
      id: KINGA,
      displayName: 'Kinga',
      roleLabel: 'Fryzjerstwo',
      bio: 'Specjalizuję się w koloryzacjach, blondach, strzyżeniach i świadomej pielęgnacji włosów. Wierzę, że piękne włosy są częścią spójnego stylu.',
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
  categories: [
    { id: 'strzyzenia', name: 'Strzyżenia', order: 1, active: true },
    {
      id: 'koloryzacje',
      name: 'Koloryzacje',
      description: 'Nie wiesz, co wybrać? Umów konsultację koloru.',
      order: 2,
      active: true,
    },
    { id: 'pielegnacja', name: 'Pielęgnacja i regeneracja', order: 3, active: true },
    { id: 'hair-spa', name: 'Hair Spa', order: 4, active: true },
    { id: 'przedluzanie', name: 'Przedłużanie', order: 5, active: true },
    { id: 'analizy', name: 'Analizy', order: 6, active: true },
    { id: 'stylizacje', name: 'Stylizacje', order: 7, active: true },
    { id: 'metamorfozy', name: 'Metamorfozy', order: 8, active: true },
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
  bookings: [
    // --- 1. dzień roboczy ---
    {
      // Koloryzacja z segmentem `processing`: 9:00–9:45 / 9:45–10:30 / 10:30–11:15
      id: 'seed-nouve-01',
      workdayOffset: 1,
      staffId: KINGA,
      serviceId: 'koloryzacja-calosciowa',
      variantId: 'medium',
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
      variantId: 'short',
      startMin: h(13),
      clientKey: 'c2',
      status: 'confirmed',
      source: 'online',
    },
    {
      // Bufor 15 min po analizie: 11:30–11:45 jako `work` w dokumencie dnia.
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
      // Odrost: 14:00–14:30 / 14:30–15:15 / 15:15–16:15
      id: 'seed-nouve-04',
      workdayOffset: 2,
      staffId: KINGA,
      serviceId: 'farbowanie-odrostu',
      variantId: 'long',
      startMin: h(14),
      clientKey: 'c3',
      status: 'confirmed',
      source: 'panel',
      staffNote: 'Notatka przykładowa personelu.',
    },
    {
      // Wpis z panelu „na zakładkę" w czasie działania farby (14:30–14:45),
      // bez numeru telefonu — `clientId` i `clientPhone` są `null`.
      id: 'seed-nouve-05',
      workdayOffset: 2,
      staffId: KINGA,
      serviceId: 'podciecie-grzywki',
      variantId: 'default',
      startMin: h(14, 30),
      clientKey: null,
      walkInName: 'Testowa Franciszka',
      status: 'confirmed',
      source: 'panel',
    },
    {
      id: 'seed-nouve-06',
      workdayOffset: 2,
      staffId: AGA,
      serviceId: 'konsultacja-stylu',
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
      serviceId: 'rytual-hair-spa',
      variantId: 'medium',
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
      serviceId: 'konsultacja-koloru',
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
      startMin: h(15),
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
