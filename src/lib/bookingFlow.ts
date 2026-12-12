// Logika kroków rezerwacji klientki: które kroki istnieją dla usługi, numeracja,
// wybór zapisany w adresie i pierwszy brakujący krok. Czyste funkcje, bez Reacta,
// routera i Firebase. To NIE jest silnik terminów — dostępności dnia i godziny
// tu nie sprawdzamy (zrobi to `packages/booking-core`), tylko ich zapis w adresie.
import type { Model } from '@bookingapp/shared-types';
import { isBookableOnline, variantDurationMin } from './services';

/** Kroki w kolejności briefu. `usluga` to katalog na stronie salonu. */
export type FlowStepId = 'usluga' | 'wariant' | 'osoba' | 'termin' | 'dane';

/** Kroki mające własną trasę pod adresem usługi. */
export type FlowRouteStepId = Exclude<FlowStepId, 'usluga'>;

export const FLOW_STEP_ORDER: readonly FlowStepId[] = [
  'usluga',
  'wariant',
  'osoba',
  'termin',
  'dane',
];

/** Nazwa kroku we wskaźniku. */
export const FLOW_STEP_LABELS: Record<FlowStepId, string> = {
  usluga: 'Usługa',
  wariant: 'Wariant',
  osoba: 'Osoba',
  termin: 'Termin',
  dane: 'Twoje dane',
};

/** Nagłówek ekranu kroku. */
export const FLOW_STEP_HEADINGS: Record<FlowRouteStepId, string> = {
  wariant: 'Wybierz wariant',
  osoba: 'Do kogo?',
  termin: 'Wybierz termin',
  dane: 'Twoje dane',
};

/** Nazwy parametrów adresu. Dane osobowe nigdy tu nie trafiają. */
export const FLOW_PARAMS = {
  variant: 'wariant',
  staff: 'osoba',
  date: 'data',
  time: 'godzina',
} as const;

/** Wartość parametru `osoba` dla „Dowolnej osoby". */
export const ANY_STAFF = 'dowolna';

/** Wybór tak, jak stoi w adresie — jeszcze niesprawdzony z danymi usługi. */
export interface RawFlowChoice {
  variantId: string | null;
  /** Id osoby albo `ANY_STAFF`. */
  staffId: string | null;
  /** `YYYY-MM-DD` w strefie salonu. */
  date: string | null;
  /** `HH:MM` w strefie salonu. */
  time: string | null;
}

export const EMPTY_CHOICE: RawFlowChoice = {
  variantId: null,
  staffId: null,
  date: null,
  time: null,
};

export type StaffChoice =
  | { kind: 'any' }
  | { kind: 'person'; person: Model.Staff };

/** Wybór sprawdzony z danymi usługi; `null` = brak albo wartość nieważna. */
export interface FlowSelection {
  variant: Model.ServiceVariant | null;
  staff: StaffChoice | null;
  date: Model.DateString | null;
  /** Minuta od północy w strefie salonu. */
  startMin: number | null;
}

/** Warianty, które da się zarezerwować (mają czas trwania). */
export function bookableVariants(service: Model.Service): Model.ServiceVariant[] {
  return (service.variants ?? []).filter((v) => variantDurationMin(v) > 0);
}

/**
 * Osoby wykonujące usługę: tylko aktywne, w kolejności listy personelu.
 * Id z `staffIds`, którego nie ma wśród aktywnych osób, jest pomijane.
 */
export function servicePerformers(
  service: Model.Service,
  staff: Model.Staff[]
): Model.Staff[] {
  const ids = new Set(service.staffIds ?? []);
  return staff.filter((person) => person.active && ids.has(person.id));
}

/** Czy flow rezerwacji ma dla tej usługi sens: tryb `instant`, wariant i osoba. */
export function canStartFlow(service: Model.Service, staff: Model.Staff[]): boolean {
  return isBookableOnline(service) && servicePerformers(service, staff).length > 0;
}

/**
 * Kroki istniejące dla usługi, w kolejności. Krok wariantu znika przy jednym
 * wariancie, krok osoby przy jednej osobie; pozostałe są zawsze.
 */
export function flowSteps(service: Model.Service, staff: Model.Staff[]): FlowStepId[] {
  const steps: FlowStepId[] = ['usluga'];
  if (bookableVariants(service).length > 1) steps.push('wariant');
  if (servicePerformers(service, staff).length > 1) steps.push('osoba');
  steps.push('termin', 'dane');
  return steps;
}

export interface StepPosition {
  /** Numer kroku liczony od 1, wśród kroków istniejących dla usługi. */
  number: number;
  total: number;
}

/** „Krok N z M". `null`, gdy krok dla tej usługi nie istnieje. */
export function stepPosition(steps: FlowStepId[], step: FlowStepId): StepPosition | null {
  const index = steps.indexOf(step);
  return index === -1 ? null : { number: index + 1, total: steps.length };
}

export function stepIndicatorText(position: StepPosition): string {
  return `Krok ${position.number} z ${position.total}`;
}

// ------------------------------------------------------------
// Parametry adresu
// ------------------------------------------------------------

const clean = (value: string | null): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

/** Czyta wybór z parametrów adresu. Nieznane parametry są ignorowane. */
export function parseFlowSearch(search: string | URLSearchParams): RawFlowChoice {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  return {
    variantId: clean(params.get(FLOW_PARAMS.variant)),
    staffId: clean(params.get(FLOW_PARAMS.staff)),
    date: clean(params.get(FLOW_PARAMS.date)),
    time: clean(params.get(FLOW_PARAMS.time)),
  };
}

/** Zapis wyboru jako parametry adresu (z `?` albo pusty napis), w stałej kolejności. */
export function buildFlowSearch(choice: RawFlowChoice): string {
  const params = new URLSearchParams();
  if (choice.variantId) params.set(FLOW_PARAMS.variant, choice.variantId);
  if (choice.staffId) params.set(FLOW_PARAMS.staff, choice.staffId);
  if (choice.date) params.set(FLOW_PARAMS.date, choice.date);
  if (choice.time) params.set(FLOW_PARAMS.time, choice.time);
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** `YYYY-MM-DD` będące prawdziwą datą kalendarzową (bez 2026-02-30). */
export function parseDateParam(value: string | null): Model.DateString | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const real =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
  return real ? value : null;
}

/** `HH:MM` (24 h) jako minuta od północy. Siatkę terminów sprawdza silnik, nie my. */
export function parseTimeParam(value: string | null): number | null {
  if (!value) return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** Minuta od północy jako `HH:MM` do parametru adresu. */
export function formatTimeParam(startMin: number): string {
  const hours = String(Math.floor(startMin / 60)).padStart(2, '0');
  const minutes = String(startMin % 60).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Sprawdza wybór z adresu z danymi usługi. Wartość nieważna (nieistniejący
 * wariant, osoba spoza usługi albo nieaktywna, zła data) staje się `null`.
 * Przy jednym wariancie i jednej osobie wybór jest znany bez parametru.
 * Godzina bez ważnej daty jest odrzucana.
 */
export function resolveSelection(
  service: Model.Service,
  staff: Model.Staff[],
  raw: RawFlowChoice
): FlowSelection {
  const variants = bookableVariants(service);
  const performers = servicePerformers(service, staff);

  const variant =
    variants.length === 1
      ? variants[0]
      : (variants.find((v) => v.id === raw.variantId) ?? null);

  let staffChoice: StaffChoice | null = null;
  if (performers.length === 1) {
    staffChoice = { kind: 'person', person: performers[0] };
  } else if (performers.length > 1) {
    const person = performers.find((p) => p.id === raw.staffId);
    if (person) staffChoice = { kind: 'person', person };
    else if (raw.staffId === ANY_STAFF) staffChoice = { kind: 'any' };
  }

  const date = parseDateParam(raw.date);
  const startMin = date ? parseTimeParam(raw.time) : null;

  return { variant, staff: staffChoice, date, startMin };
}

/**
 * Wybór do zapisania w adresie: tylko wartości ważne i tylko dla kroków, które
 * dla tej usługi istnieją (wariant i osoba wynikające z danych usługi nie są
 * powtarzane w adresie).
 */
export function selectionToChoice(
  service: Model.Service,
  staff: Model.Staff[],
  selection: FlowSelection
): RawFlowChoice {
  const steps = flowSteps(service, staff);
  return {
    variantId:
      steps.includes('wariant') && selection.variant ? selection.variant.id : null,
    staffId:
      steps.includes('osoba') && selection.staff
        ? selection.staff.kind === 'any'
          ? ANY_STAFF
          : selection.staff.person.id
        : null,
    date: selection.date,
    time:
      selection.date !== null && selection.startMin !== null
        ? formatTimeParam(selection.startMin)
        : null,
  };
}

function isStepComplete(step: FlowStepId, selection: FlowSelection): boolean {
  switch (step) {
    case 'usluga':
      return true;
    case 'wariant':
      return selection.variant !== null;
    case 'osoba':
      return selection.staff !== null;
    case 'termin':
      return selection.date !== null && selection.startMin !== null;
    case 'dane':
      return false;
  }
}

/**
 * Pierwszy krok bez ważnego wyboru. Dla kompletnego wyboru to `dane`
 * (formularz nie ma wyboru w adresie, więc zawsze jest „do zrobienia").
 */
export function firstMissingStep(
  steps: FlowStepId[],
  selection: FlowSelection
): FlowStepId {
  return steps.find((step) => !isStepComplete(step, selection)) ?? 'dane';
}

/**
 * Krok, który wolno pokazać, gdy adres prosi o `requested`: sam `requested`,
 * jeśli istnieje dla usługi i wszystkie wcześniejsze kroki mają ważny wybór;
 * inaczej pierwszy brakujący krok. Cofnięcie się na wcześniejszy krok jest
 * zawsze dozwolone (zmiana wyboru).
 */
export function resolveStep(
  steps: FlowStepId[],
  selection: FlowSelection,
  requested: FlowStepId
): FlowStepId {
  const missing = firstMissingStep(steps, selection);
  const requestedIndex = steps.indexOf(requested);
  if (requestedIndex === -1) return missing;
  return requestedIndex <= steps.indexOf(missing) ? requested : missing;
}

/** Poprzedni istniejący krok (cel strzałki „Wstecz"); przed pierwszym jest katalog. */
export function previousStep(steps: FlowStepId[], step: FlowStepId): FlowStepId {
  const index = steps.indexOf(step);
  return index > 0 ? steps[index - 1] : 'usluga';
}

/** Następny istniejący krok; po ostatnim zostaje ostatni. */
export function nextStep(steps: FlowStepId[], step: FlowStepId): FlowStepId {
  const index = steps.indexOf(step);
  return index === -1 || index === steps.length - 1
    ? steps[steps.length - 1]
    : steps[index + 1];
}

/**
 * Wybór po zmianie wariantu albo osoby. Dzień i godzina przepadają, bo zależą
 * od czasu trwania wariantu i od grafiku osoby.
 */
export function withVariant(choice: RawFlowChoice, variantId: string): RawFlowChoice {
  return choice.variantId === variantId
    ? choice
    : { ...choice, variantId, date: null, time: null };
}

export function withStaff(choice: RawFlowChoice, staffId: string): RawFlowChoice {
  return choice.staffId === staffId
    ? choice
    : { ...choice, staffId, date: null, time: null };
}

// ------------------------------------------------------------
// Adresy (względne wobec adresu salonu, bez początkowego ukośnika)
// ------------------------------------------------------------

/** Segment trasy usługi. */
export const SERVICE_SEGMENT = 'usluga';

/** Adres usługi: ekran „na zapytanie" albo wejście do flow. */
export function servicePath(serviceId: string): string {
  return `${SERVICE_SEGMENT}/${encodeURIComponent(serviceId)}`;
}

/** Adres kroku z wyborem w parametrach; krok `usluga` to katalog (pusty adres). */
export function stepPath(
  serviceId: string,
  step: FlowStepId,
  choice: RawFlowChoice = EMPTY_CHOICE
): string {
  if (step === 'usluga') return '';
  return `${servicePath(serviceId)}/${step}${buildFlowSearch(choice)}`;
}

/**
 * Adres, pod który prowadzi wiersz usługi w katalogu: od razu pierwszy
 * istniejący krok, żeby kroki pomijane nie zostawiały wpisu w historii.
 * Usługa „na zapytanie" (albo bez wariantu lub osoby) prowadzi na swój ekran.
 */
export function serviceEntryPath(service: Model.Service, staff: Model.Staff[]): string {
  if (!canStartFlow(service, staff)) return servicePath(service.id);
  return stepPath(service.id, flowSteps(service, staff)[1]);
}

/** Składa adres bezwzględny z adresu salonu (`/b/slug` albo pusty) i adresu względnego. */
export function joinBasePath(basePath: string, relative: string): string {
  const base = basePath.replace(/\/+$/, '');
  if (!relative) return base || '/';
  return `${base}/${relative}`;
}
