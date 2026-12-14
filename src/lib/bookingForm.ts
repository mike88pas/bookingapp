// Formularz danych klientki (krok „Twoje dane"): walidacja pól, żądanie
// `createBooking`, odczyt błędów serwera, ponowienia, klucz idempotencji
// i zapamiętanie wpisanych danych na czas sesji. Czyste funkcje — bez Reacta
// i bez Firebase; pamięć sesji i zegar przychodzą jako parametry.
//
// Przeglądarka niczego tu nie zapisuje do bazy: rezerwację tworzy wyłącznie
// funkcja `createBooking` (zasada twarda 1), a cenę i czas czyta serwer.
import { instantToZoned, zonedToInstant } from '@bookingapp/booking-core';
import { Model } from '@bookingapp/shared-types';
import type { ContactWay } from './contact';
import { formatSlotShort } from './slotLabels';

const LIMITS = Model.CREATE_BOOKING_INPUT_LIMITS;

// ------------------------------------------------------------
// Pola i walidacja
// ------------------------------------------------------------

export interface FormValues {
  name: string;
  /** Tak, jak wpisała klientka (bez stałego przedrostka „+48"). */
  phone: string;
  email: string;
  note: string;
  consent: boolean;
}

export type FormField = keyof FormValues;

/** Kolejność pól na ekranie — fokus idzie na pierwsze błędne. */
export const FORM_FIELD_ORDER: readonly FormField[] = ['name', 'phone', 'email', 'note', 'consent'];

export type FormErrors = Partial<Record<FormField, string>>;

export const EMPTY_FORM: FormValues = { name: '', phone: '', email: '', note: '', consent: false };

export const FORM_MESSAGES = {
  name: 'Wpisz imię.',
  nameTooShort: 'Wpisz co najmniej 2 litery.',
  nameTooLong: `Imię i nazwisko mogą mieć najwyżej ${LIMITS.clientNameMax} znaków.`,
  phone: 'Wpisz numer telefonu — 9 cyfr.',
  /** Numer przeszedł walidację w przeglądarce, ale odrzucił go serwer. */
  phoneRejected: 'Sprawdź numer telefonu — nie udało się go przyjąć.',
  email: 'Sprawdź adres e-mail.',
  noteTooLong: `Uwaga może mieć najwyżej ${LIMITS.clientNoteMax} znaków.`,
  noteInvalid: 'Usuń z uwagi nietypowe znaki.',
  consent: 'Zaznacz pole powyżej, żeby umówić wizytę.',
} as const;

/** Od tylu znaków pod polem uwagi pojawia się licznik. */
export const NOTE_COUNTER_FROM = 250;
export const NOTE_MAX = LIMITS.clientNoteMax;

/** Ten sam, celowo luźny wzorzec co na serwerze: jedna małpa, kropka w domenie. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Polski numer w E.164 (`+48600100200`) albo `null`. Pole ma stały przedrostek
 * „+48", więc przyjmujemy 9 cyfr oraz wklejone „+48…", „0048…", „48…", ze
 * spacjami i myślnikami. Numeru innego kraju formularz nie przyjmuje (serwer
 * by go przyjął) — taka klientka umawia się bezpośrednio w salonie.
 */
export function polishPhoneE164(input: string): string | null {
  const phone = Model.normalizePhoneE164(input.trim());
  return phone !== null && /^\+48\d{9}$/.test(phone) ? phone : null;
}

/**
 * Numer do pokazania w polu po jego opuszczeniu: poprawny zapisujemy jako
 * „600 100 200" (bez przedrostka, który stoi obok); niepoprawny zostaje,
 * jak był, żeby klientka mogła go poprawić.
 */
export function formatPhoneField(input: string): string {
  const phone = polishPhoneE164(input);
  if (phone === null) return input;
  const digits = phone.slice(3);
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}

/** Imię tak, jak policzy je serwer: bez skrajnych spacji, spacje pojedyncze. */
const cleanName = (name: string): string => name.trim().replace(/\s+/g, ' ');

/** Błąd jednego pola albo `null`. */
export function validateField(field: FormField, values: FormValues): string | null {
  switch (field) {
    case 'name': {
      const name = cleanName(values.name);
      if (name.length === 0) return FORM_MESSAGES.name;
      if (name.length < LIMITS.clientNameMin) return FORM_MESSAGES.nameTooShort;
      return name.length > LIMITS.clientNameMax ? FORM_MESSAGES.nameTooLong : null;
    }
    case 'phone':
      return values.phone.length <= LIMITS.clientPhoneMax && polishPhoneE164(values.phone) !== null
        ? null
        : FORM_MESSAGES.phone;
    case 'email': {
      const email = values.email.trim();
      if (email === '') return null;
      return email.length <= LIMITS.clientEmailMax && EMAIL_PATTERN.test(email)
        ? null
        : FORM_MESSAGES.email;
    }
    case 'note':
      return values.note.trim().length > LIMITS.clientNoteMax ? FORM_MESSAGES.noteTooLong : null;
    case 'consent':
      return values.consent ? null : FORM_MESSAGES.consent;
  }
}

/** Błędy wszystkich pól (tylko pola z błędem). */
export function validateForm(values: FormValues): FormErrors {
  const errors: FormErrors = {};
  for (const field of FORM_FIELD_ORDER) {
    const message = validateField(field, values);
    if (message !== null) errors[field] = message;
  }
  return errors;
}

/** Pierwsze błędne pole w kolejności ekranu. */
export function firstErrorField(errors: FormErrors): FormField | null {
  return FORM_FIELD_ORDER.find((field) => errors[field] !== undefined) ?? null;
}

// ------------------------------------------------------------
// Żądanie
// ------------------------------------------------------------

/** Co rezerwujemy — z wyboru w adresie. `staffId: null` = dowolna osoba. */
export interface BookingTarget {
  tenantId: string;
  serviceId: string;
  variantId: string;
  staffId: string | null;
  date: Model.DateString;
  startMin: number;
}

/**
 * Żądanie `createBooking` z poprawnych wartości formularza. Ceny, czasu ani
 * nazw nie wysyłamy — serwer czyta je z bazy.
 */
export function buildBookingRequest(
  target: BookingTarget,
  values: FormValues,
  idempotencyKey: string
): Model.CreateBookingRequest {
  const email = values.email.trim();
  const note = values.note.trim();
  return {
    tenantId: target.tenantId,
    serviceId: target.serviceId,
    variantId: target.variantId,
    staffId: target.staffId,
    date: target.date,
    startMin: target.startMin,
    clientName: cleanName(values.name),
    clientPhone: polishPhoneE164(values.phone) ?? values.phone.trim(),
    ...(email !== '' ? { clientEmail: email } : {}),
    ...(note !== '' ? { clientNote: note } : {}),
    consent: values.consent,
    idempotencyKey,
  };
}

/**
 * Podpis jednej próby rezerwacji. Ten sam podpis = ten sam klucz idempotencji
 * (ponowienie po błędzie sieci); zmiana terminu, usługi, osoby albo numeru
 * telefonu = nowy klucz.
 */
export function bookingSignature(target: BookingTarget, values: FormValues): string {
  return [
    target.tenantId,
    target.serviceId,
    target.variantId,
    target.staffId ?? '*',
    target.date,
    target.startMin,
    polishPhoneE164(values.phone) ?? '',
  ].join('|');
}

// ------------------------------------------------------------
// Pamięć sesji: wpisane dane i klucz idempotencji
// ------------------------------------------------------------

/** Minimalny kształt `sessionStorage`; `null` = pamięć niedostępna. */
export type SessionStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;

/** `sessionStorage` albo `null` (tryb prywatny, wyłączone ciasteczka). */
export function browserSessionStore(): SessionStore {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

const draftKey = (tenantId: string) => `bookingapp:form:${tenantId}`;
const idempotencyStoreKey = (tenantId: string) => `bookingapp:idem:${tenantId}`;

type Draft = Omit<FormValues, 'consent'>;

/**
 * Dane wpisane wcześniej w tej sesji (imię, telefon, e-mail, uwaga). Zgody
 * nie pamiętamy — przy każdej rezerwacji jest zaznaczana świadomie.
 * Dane osobowe nigdy nie trafiają do adresu.
 */
export function loadDraft(store: SessionStore, tenantId: string): FormValues {
  try {
    const raw = store?.getItem(draftKey(tenantId));
    if (!raw) return EMPTY_FORM;
    const data = JSON.parse(raw) as Partial<Draft> | null;
    const text = (value: unknown) => (typeof value === 'string' ? value : '');
    return {
      name: text(data?.name),
      phone: text(data?.phone),
      email: text(data?.email),
      note: text(data?.note),
      consent: false,
    };
  } catch {
    return EMPTY_FORM;
  }
}

export function saveDraft(store: SessionStore, tenantId: string, values: FormValues): void {
  try {
    const draft: Draft = {
      name: values.name,
      phone: values.phone,
      email: values.email,
      note: values.note,
    };
    store?.setItem(draftKey(tenantId), JSON.stringify(draft));
  } catch {
    // Pamięć sesji pełna albo zablokowana — formularz działa dalej bez niej.
  }
}

/** Po udanej rezerwacji: wpisane dane i klucz idempotencji znikają. */
export function clearBookingSession(store: SessionStore, tenantId: string): void {
  try {
    store?.removeItem(draftKey(tenantId));
    store?.removeItem(idempotencyStoreKey(tenantId));
  } catch {
    // jak wyżej
  }
}

const KEY_PATTERN = /^[A-Za-z0-9_-]+$/;

function validKey(key: unknown): key is string {
  return (
    typeof key === 'string' &&
    key.length >= LIMITS.idempotencyKeyMin &&
    key.length <= LIMITS.idempotencyKeyMax &&
    KEY_PATTERN.test(key)
  );
}

/**
 * Klucz idempotencji dla podpisu próby: zapamiętany, jeśli podpis się nie
 * zmienił (ponowienie wysyła TEN SAM klucz, także po odświeżeniu strony),
 * inaczej nowy z `generate` (np. `crypto.randomUUID()`). Bez pamięci sesji
 * klucz żyje tylko u wywołującego.
 */
export function idempotencyKeyFor(
  store: SessionStore,
  tenantId: string,
  signature: string,
  generate: () => string
): string {
  try {
    const raw = store?.getItem(idempotencyStoreKey(tenantId));
    if (raw) {
      const saved = JSON.parse(raw) as { signature?: unknown; key?: unknown } | null;
      if (saved?.signature === signature && validKey(saved.key)) return saved.key;
    }
  } catch {
    // zepsuty wpis traktujemy jak brak
  }
  const key = generate();
  try {
    store?.setItem(idempotencyStoreKey(tenantId), JSON.stringify({ signature, key }));
  } catch {
    // jak wyżej
  }
  return key;
}

/** Serwer odrzucił klucz jako niepoprawny — następna próba dostanie nowy. */
export function dropIdempotencyKey(store: SessionStore, tenantId: string): void {
  try {
    store?.removeItem(idempotencyStoreKey(tenantId));
  } catch {
    // jak wyżej
  }
}

/** Serwer odrzuca klucze z mniej niż tyloma różnymi znakami. */
const KEY_MIN_DISTINCT = 10;

function randomKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID().replace(/-/g, '');
  // Starsze przeglądarki bez randomUUID (wymaga bezpiecznego kontekstu).
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Nowy klucz idempotencji: 32 znaki z `[a-f0-9]` (UUID bez myślników),
 * wyłącznie z generatora kryptograficznego. Serwer wymaga co najmniej 10
 * różnych znaków — losowy klucz spełnia to prawie zawsze, a w rzadkim
 * przeciwnym razie losujemy jeszcze raz.
 */
export function newIdempotencyKey(): string {
  for (;;) {
    const key = randomKey();
    if (new Set(key).size >= KEY_MIN_DISTINCT) return key;
  }
}

// ------------------------------------------------------------
// Błędy serwera
// ------------------------------------------------------------

/**
 * `details` błędu `createBooking` albo `null`, gdy błąd ich nie ma (brak
 * sieci, `internal`, `unavailable`). Rodzaj rozpoznajemy WYŁĄCZNIE po
 * `details.code` — nie po treści ani statusie.
 */
export function readErrorDetails(error: unknown): Model.CreateBookingErrorDetails | null {
  if (typeof error !== 'object' || error === null) return null;
  const details = (error as { details?: unknown }).details;
  if (typeof details !== 'object' || details === null) return null;
  const code = (details as { code?: unknown }).code;
  return typeof code === 'string' &&
    (Model.CREATE_BOOKING_ERROR_CODES as readonly string[]).includes(code)
    ? (details as Model.CreateBookingErrorDetails)
    : null;
}

/**
 * Funkcja rezerwacji nie istnieje w tym środowisku (status `not-found` albo
 * `unimplemented` BEZ `details.code` — np. funkcja niewdrożona w chmurze).
 * Ponawianie nic nie da.
 */
export function isFunctionMissing(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  // Jakikolwiek `details.code` znaczy, że odpowiedziała nasza funkcja (także
  // funkcje zarządzania wizytą, np. `booking_not_found` ze statusem not-found).
  const details = (error as { details?: unknown }).details;
  if (typeof (details as { code?: unknown } | null | undefined)?.code === 'string') return false;
  const code = (error as { code?: unknown }).code;
  return (
    code === 'functions/not-found' ||
    code === 'functions/unimplemented' ||
    code === 'not-found' ||
    code === 'unimplemented'
  );
}

/**
 * Czy wolno ponowić z tym samym kluczem: `try_again` albo błąd bez kodu
 * (brak sieci, `internal`) — ale nie brak samej funkcji.
 */
export function isRetryable(error: unknown): boolean {
  if (isFunctionMissing(error)) return false;
  const details = readErrorDetails(error);
  return details === null || details.code === 'try_again';
}

/** Odstępy automatycznych ponowień: najwyżej dwa, po ok. 1 s i 3 s. */
export const RETRY_DELAYS_MS: readonly number[] = [1000, 3000];

/**
 * Wywołuje `run`, a po błędzie, który wolno ponowić, próbuje jeszcze raz po
 * kolejnych odstępach z `delaysMs`. Ostatni błąd wychodzi na zewnątrz.
 * `run` musi za każdym razem wysyłać to samo żądanie (ten sam klucz).
 */
export async function withRetries<T>(
  run: () => Promise<T>,
  options: {
    delaysMs?: readonly number[];
    shouldRetry?: (error: unknown) => boolean;
    sleep?: (ms: number) => Promise<void>;
  } = {}
): Promise<T> {
  const delays = options.delaysMs ?? RETRY_DELAYS_MS;
  const shouldRetry = options.shouldRetry ?? isRetryable;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (attempt >= delays.length || !shouldRetry(error)) throw error;
      await sleep(delays[attempt]);
    }
  }
}

/** „1 wizyta", „3 wizyty", „5 wizyt". */
function visitsCount(count: number): string {
  const lastTwo = count % 100;
  const last = count % 10;
  if (count === 1) return 'jest już umówiona 1 wizyta';
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) {
    return `są już umówione ${count} wizyty`;
  }
  return `jest już umówionych ${count} wizyt`;
}

export const SUBMIT_MESSAGES = {
  network: 'Nie udało się wysłać rezerwacji. Sprawdź połączenie i spróbuj ponownie.',
  tooManyAttempts: 'Spróbuj ponownie za kilka minut.',
  salonLimit: 'Rezerwacja online jest w tej chwili niedostępna — zadzwoń do salonu.',
  salonLimitNoPhone: 'Rezerwacja online jest w tej chwili niedostępna — napisz do salonu.',
  blocked: 'Tej wizyty nie umówimy online — skontaktuj się z salonem.',
  unavailable: 'Rezerwacja online jest chwilowo niedostępna — zadzwoń lub napisz do salonu.',
  /** To samo dla salonu bez telefonu. */
  unavailableNoPhone: 'Rezerwacja online jest chwilowo niedostępna — napisz do salonu.',
  serviceNotBookable: 'Tej usługi nie umówimy teraz online. Wybierz inną usługę z listy.',
  salonUnavailable: 'Rezerwacja online w tym salonie jest teraz niedostępna.',
  slotCollision:
    'Ten termin przed chwilą ktoś zarezerwował. Wybierz inną godzinę — Twoje dane są zapamiętane.',
  slotGone: 'Ten termin nie jest już dostępny. Wybierz inną godzinę — Twoje dane są zapamiętane.',
} as const;

/** Powód powrotu na krok terminu; trafia do `location.state`, nie do adresu. */
export type SlotNotice = 'collision' | 'gone';

export function slotNoticeMessage(notice: SlotNotice): string {
  return notice === 'collision' ? SUBMIT_MESSAGES.slotCollision : SUBMIT_MESSAGES.slotGone;
}

/** Co formularz robi po nieudanej wysyłce. */
export type SubmitFailure =
  /** Błąd pod polem; fokus na to pole. */
  | { kind: 'field'; field: FormField; message: string }
  /** Powrót na krok terminu z odświeżonymi godzinami i komunikatem. */
  | { kind: 'slot'; notice: SlotNotice }
  /** Komunikat nad przyciskiem; dane zostają. */
  | {
      kind: 'message';
      message: string;
      /** Pokaż kontakt do salonu. */
      contact?: boolean;
      /** Pokaż link do strony salonu (rezerwacji nie da się dokończyć). */
      home?: boolean;
      /** Przycisk wysyłki staje się „Spróbuj ponownie" (ten sam klucz). */
      retry?: boolean;
      /** Następna próba ma dostać nowy klucz idempotencji. */
      newKey?: boolean;
    };

function fieldFailure(
  details: Extract<Model.CreateBookingErrorDetails, { code: 'validation' }>
): SubmitFailure {
  switch (details.field) {
    case 'clientName':
      return {
        kind: 'field',
        field: 'name',
        message:
          details.issue === 'too_long'
            ? FORM_MESSAGES.nameTooLong
            : details.issue === 'too_short'
              ? FORM_MESSAGES.nameTooShort
              : FORM_MESSAGES.name,
      };
    case 'clientPhone':
      return { kind: 'field', field: 'phone', message: FORM_MESSAGES.phoneRejected };
    case 'clientEmail':
      return { kind: 'field', field: 'email', message: FORM_MESSAGES.email };
    case 'clientNote':
      return {
        kind: 'field',
        field: 'note',
        message:
          details.issue === 'too_long' ? FORM_MESSAGES.noteTooLong : FORM_MESSAGES.noteInvalid,
      };
    case 'consent':
      return { kind: 'field', field: 'consent', message: FORM_MESSAGES.consent };
    case 'idempotencyKey':
      return { kind: 'message', message: SUBMIT_MESSAGES.network, retry: true, newKey: true };
    case 'date':
    case 'startMin':
      return { kind: 'slot', notice: 'gone' };
    default:
      // Usługa, wariant, osoba albo salon z adresu nie przeszły walidacji —
      // z formularza nie da się tego poprawić.
      return { kind: 'message', message: SUBMIT_MESSAGES.serviceNotBookable, home: true };
  }
}

/**
 * Zamienia błąd `createBooking` na działanie formularza.
 * `hasPhone` — czy salon podał telefon (inaczej nie odsyłamy „telefonicznie").
 */
export function interpretFailure(error: unknown, options: { hasPhone: boolean }): SubmitFailure {
  if (isFunctionMissing(error)) {
    return {
      kind: 'message',
      message: options.hasPhone
        ? SUBMIT_MESSAGES.unavailable
        : SUBMIT_MESSAGES.unavailableNoPhone,
      contact: true,
    };
  }
  const details = readErrorDetails(error);
  if (details === null) return { kind: 'message', message: SUBMIT_MESSAGES.network, retry: true };
  switch (details.code) {
    case 'validation':
      return fieldFailure(details);
    case 'slot_unavailable':
      return { kind: 'slot', notice: details.reason === 'collision' ? 'collision' : 'gone' };
    case 'service_not_bookable':
      return { kind: 'message', message: SUBMIT_MESSAGES.serviceNotBookable, home: true };
    case 'salon_unavailable':
      return { kind: 'message', message: SUBMIT_MESSAGES.salonUnavailable, home: true };
    case 'phone_limit_reached':
      return {
        kind: 'message',
        message: `Na ten numer ${visitsCount(details.limit)}. Kolejną umówisz ${
          options.hasPhone ? 'telefonicznie' : 'bezpośrednio w salonie'
        }.`,
        contact: true,
      };
    case 'online_booking_blocked':
      return { kind: 'message', message: SUBMIT_MESSAGES.blocked, contact: true };
    case 'too_many_attempts':
      // `scope: 'salon'` — godzinny limit rezerwacji online salonu: czekanie
      // kilku minut nie pomoże, zostaje kontakt z salonem.
      return details.scope === 'salon'
        ? {
            kind: 'message',
            message: options.hasPhone
              ? SUBMIT_MESSAGES.salonLimit
              : SUBMIT_MESSAGES.salonLimitNoPhone,
            contact: true,
          }
        : { kind: 'message', message: SUBMIT_MESSAGES.tooManyAttempts };
    case 'try_again':
      return { kind: 'message', message: SUBMIT_MESSAGES.network, retry: true };
  }
}

// ------------------------------------------------------------
// Termin samodzielnej zmiany i odwołania
// ------------------------------------------------------------

/** Co klientka ma zrobić, gdy online już się nie da — zależnie od kontaktu salonu. */
const LATER: Record<ContactWay, string> = {
  phone: 'zadzwoń',
  message: 'napisz do nas',
  none: 'daj nam znać w salonie',
};

/** „24 godziny", „1 godzinę", „36 godzin"; niepełne godziny jako „1 godz. 30 min". */
export function hoursPhrase(totalMin: number): string {
  const hours = Math.floor(totalMin / 60);
  const minutes = totalMin % 60;
  if (minutes !== 0) return hours === 0 ? `${minutes} min` : `${hours} godz. ${minutes} min`;
  const lastTwo = hours % 100;
  const last = hours % 10;
  if (hours === 1) return '1 godzinę';
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return `${hours} godziny`;
  return `${hours} godzin`;
}

/** „Termin zmienisz albo odwołasz online do: niedz. 13 grudnia, 14:00. Później zadzwoń." */
export function changeDeadlineLine(deadline: string, way: ContactWay): string {
  const later = LATER[way];
  return `Termin zmienisz albo odwołasz online do: ${deadline}. Później ${later}.`;
}

/**
 * Wizyta bliżej niż termin samodzielnej zmiany (`freeCancelMin` salonu):
 * „To wizyta na najbliższe 24 godziny — online nie da się jej już zmienić ani
 * odwołać. W razie czego zadzwoń."
 */
export function lastMinuteLine(freeCancelMin: number, way: ContactWay): string {
  return `To wizyta na najbliższe ${hoursPhrase(freeCancelMin)} — online nie da się jej już zmienić ani odwołać. W razie czego ${LATER[way]}.`;
}

/**
 * Salon z `freeCancelMin: 0`: klientka odwoła i przełoży wizytę online do
 * samego jej początku — nie ma osobnego terminu do podania.
 */
export const CHANGE_UNTIL_START =
  'Wizytę możesz odwołać albo przełożyć do chwili jej rozpoczęcia.';

/**
 * Zdanie o samodzielnej zmianie wizyty pod podsumowaniem przed wysłaniem:
 * - `freeCancelMin: 0` — do chwili rozpoczęcia (`CHANGE_UNTIL_START`), bez daty;
 * - wartość dodatnia — termin jako data i godzina w strefie salonu, a gdy już
 *   minął (wizyta „na ostatnią chwilę") — `lastMinuteLine`;
 * - brak albo zepsuta wartość — `null` (niczego nie obiecujemy).
 */
export function selfChangeLine(input: {
  date: Model.DateString;
  startMin: number;
  timezone: string;
  freeCancelMin: unknown;
  now: number;
  way: ContactWay;
}): string | null {
  if (input.freeCancelMin === 0) return CHANGE_UNTIL_START;
  const until = freeCancelUntilMs(input.date, input.startMin, input.timezone, input.freeCancelMin);
  if (until === null) return null;
  return until > input.now
    ? changeDeadlineLine(formatInstantInZone(until, input.timezone), input.way)
    : lastMinuteLine(input.freeCancelMin as number, input.way);
}

/** Podpowiedź pod polem „Wiadomość dla salonu"; `example` to zdanie z konfiguracji salonu. */
export function noteHint(way: ContactWay, example: string | null): string {
  const health =
    way === 'phone'
      ? 'O alergiach i zdrowiu nie pisz tutaj — zadzwoń przed wizytą albo powiedz nam w salonie.'
      : way === 'message'
        ? 'O alergiach i zdrowiu nie pisz tutaj — napisz do nas przed wizytą albo powiedz nam w salonie.'
        : 'O alergiach i zdrowiu nie pisz tutaj — powiedz nam o nich w salonie.';
  return example ? `${example} ${health}` : health;
}

const MS_PER_MINUTE = 60_000;

/**
 * Chwila, do której klientka sama odwoła wizytę: początek wizyty minus
 * `freeCancelMin` (tak samo liczy serwer: `freeCancelUntilMs`). `null`, gdy
 * salon nie ma osobnego terminu odwołania (zero = do początku wizyty, patrz
 * `selfChangeLine`) albo dane są zepsute.
 */
export function freeCancelUntilMs(
  date: Model.DateString,
  startMin: number,
  timezone: string,
  freeCancelMin: unknown
): number | null {
  if (typeof freeCancelMin !== 'number' || !Number.isFinite(freeCancelMin) || freeCancelMin <= 0) {
    return null;
  }
  try {
    return zonedToInstant(date, startMin, timezone) - freeCancelMin * MS_PER_MINUTE;
  } catch {
    return null;
  }
}

/** Chwila jako „wt. 15 grudnia, 10:30" w strefie salonu. */
export function formatInstantInZone(instant: number, timezone: string): string {
  const { date, minuteOfDay } = instantToZoned(instant, timezone);
  return formatSlotShort(date, minuteOfDay);
}
