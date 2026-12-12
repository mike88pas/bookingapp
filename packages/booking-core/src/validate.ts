// ============================================================
// Walidatory dokumentów czytanych z bazy (ustalenie W3).
//
// Reguły Firestore sprawdzają tylko typy pól najwyższego poziomu, a usługi
// i grafiki personel zapisuje z przeglądarki — dlatego transakcja rezerwacji
// (i przeglądarka przed pokazaniem terminów) sama odrzuca zepsute dokumenty.
// Bez bibliotek: pakiet jest bundlowany do Functions i ładowany w przeglądarce,
// a reguł jest na tyle mało, że własny kod jest krótszy niż schemat.
//
// Wejście ma typ `unknown`: dokument z Firestore nie jest jeszcze `Service`.
// ============================================================
import { Model } from '@bookingapp/shared-types';
import { isValidDate } from './time';
import { MINUTES_PER_DAY } from './types';

export type ServiceIssueCode =
  | 'not_an_object'
  | 'staff_ids_empty'
  | 'staff_id_invalid'
  | 'staff_id_duplicate'
  | 'booking_mode_unknown'
  | 'variants_not_array'
  | 'variants_missing'
  | 'variant_invalid'
  | 'variant_id_invalid'
  | 'variant_id_duplicate'
  | 'variant_label_invalid'
  | 'segments_empty'
  | 'segment_invalid'
  | 'segment_kind_unknown'
  | 'segment_duration_invalid'
  | 'segment_duration_off_grid'
  | 'visit_too_long'
  | 'price_invalid'
  | 'price_type_unknown'
  | 'buffer_invalid'
  | 'buffer_off_grid'
  | 'processing_shorter_than_30';

export type ScheduleIssueCode =
  | 'not_an_object'
  | 'days_missing'
  | 'day_unknown'
  | 'ranges_not_array'
  | 'range_invalid'
  | 'range_out_of_bounds'
  | 'range_empty'
  | 'range_overlap'
  | 'date_invalid'
  | 'date_mismatch'
  | 'type_unknown'
  | 'custom_without_ranges';

export type BusyIssueCode =
  | 'busy_not_array'
  | 'busy_entry_invalid'
  | 'busy_range_invalid'
  | 'busy_kind_unknown'
  | 'busy_ref_invalid';

export type IssueCode = ServiceIssueCode | ScheduleIssueCode | BusyIssueCode;

export interface ValidationIssue<Code extends IssueCode = IssueCode> {
  /** Ścieżka pola w dokumencie, np. `variants[1].segments[0].durationMin`; `''` = cały dokument. */
  path: string;
  code: Code;
  /** `error` — dokumentu nie wolno użyć do rezerwacji; `warning` — tylko uwaga dla edytora. */
  severity: 'error' | 'warning';
}

/** Czy lista zawiera choć jeden błąd (ostrzeżenia nie blokują rezerwacji). */
export function hasErrors(issues: readonly ValidationIssue[]): boolean {
  return issues.some((issue) => issue.severity === 'error');
}

/**
 * Reguła dla danych, nie dla silnika (docs/model-uslug.md): przerwa krótsza
 * niż 30 min nie powinna być osobnym segmentem. Walidator tylko ostrzega.
 */
const MIN_PROCESSING_MIN = 30;

type Bag = Record<string, unknown>;

function isRecord(value: unknown): value is Bag {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

// ------------------------------------------------------------
// Usługa
// ------------------------------------------------------------

export interface ValidateServiceOptions {
  /** `Tenant.bookingLimits.slotStepMin`; domyślnie 15. */
  slotStepMin?: number;
}

/**
 * Sprawdza dokument usługi. Pusta lista (albo same ostrzeżenia) oznacza, że
 * silnik może bezpiecznie czytać `staffIds`, `bookingMode`, `variants[]`
 * (`id`, `label`, `segments`, `priceGr`, `priceType`) i `bufferAfterMin`.
 *
 * Błędy:
 * - `staffIds`: niepusta lista niepustych, niepowtarzających się napisów;
 * - `bookingMode`: `instant` albo `request`;
 * - `instant` wymaga co najmniej jednego wariantu; `request` może mieć pustą
 *   listę, ale podane warianty muszą być poprawne;
 * - wariant: niepuste, unikalne `id`; niepusta `label`; co najmniej jeden
 *   segment; `priceGr` całkowite nieujemne albo `null`; `priceType`
 *   `fixed`/`from`;
 * - segment: `kind` `work`/`processing`; `durationMin` dodatnie, całkowite,
 *   wielokrotność kroku siatki; suma segmentów najwyżej doba;
 * - `bufferAfterMin`: całkowite nieujemne, wielokrotność kroku siatki.
 *
 * Ostrzeżenie: segment `processing` krótszy niż 30 min.
 */
export function validateService(
  doc: unknown,
  options: ValidateServiceOptions = {},
): ValidationIssue<ServiceIssueCode>[] {
  const step = options.slotStepMin ?? Model.SLOT_STEP_MIN;
  if (!Number.isInteger(step) || step <= 0) {
    throw new RangeError(`Krok siatki musi być dodatnią liczbą całkowitą minut: ${step}.`);
  }
  const issues: ValidationIssue<ServiceIssueCode>[] = [];
  const error = (path: string, code: ServiceIssueCode) =>
    issues.push({ path, code, severity: 'error' });

  if (!isRecord(doc)) {
    error('', 'not_an_object');
    return issues;
  }

  // --- staffIds ---
  if (!Array.isArray(doc.staffIds) || doc.staffIds.length === 0) {
    error('staffIds', 'staff_ids_empty');
  } else {
    const seen = new Set<unknown>();
    doc.staffIds.forEach((id: unknown, i) => {
      if (!isNonEmptyString(id)) error(`staffIds[${i}]`, 'staff_id_invalid');
      else if (seen.has(id)) error(`staffIds[${i}]`, 'staff_id_duplicate');
      seen.add(id);
    });
  }

  // --- bookingMode ---
  const mode = doc.bookingMode;
  if (mode !== 'instant' && mode !== 'request') error('bookingMode', 'booking_mode_unknown');

  // --- bufferAfterMin ---
  const buffer = doc.bufferAfterMin;
  if (typeof buffer !== 'number' || !Number.isInteger(buffer) || buffer < 0) {
    error('bufferAfterMin', 'buffer_invalid');
  } else if (buffer % step !== 0) {
    error('bufferAfterMin', 'buffer_off_grid');
  }

  // --- variants ---
  if (!Array.isArray(doc.variants)) {
    error('variants', 'variants_not_array');
    return issues;
  }
  if (doc.variants.length === 0 && mode === 'instant') error('variants', 'variants_missing');

  const variantIds = new Set<string>();
  doc.variants.forEach((variant: unknown, vi) => {
    const vPath = `variants[${vi}]`;
    if (!isRecord(variant)) {
      error(vPath, 'variant_invalid');
      return;
    }
    if (!isNonEmptyString(variant.id)) {
      error(`${vPath}.id`, 'variant_id_invalid');
    } else if (variantIds.has(variant.id)) {
      error(`${vPath}.id`, 'variant_id_duplicate');
    } else {
      variantIds.add(variant.id);
    }
    if (!isNonEmptyString(variant.label)) error(`${vPath}.label`, 'variant_label_invalid');

    const price = variant.priceGr;
    if (price !== null && (typeof price !== 'number' || !Number.isInteger(price) || price < 0)) {
      error(`${vPath}.priceGr`, 'price_invalid');
    }
    if (variant.priceType !== 'fixed' && variant.priceType !== 'from') {
      error(`${vPath}.priceType`, 'price_type_unknown');
    }

    if (!Array.isArray(variant.segments) || variant.segments.length === 0) {
      error(`${vPath}.segments`, 'segments_empty');
      return;
    }
    let total = 0;
    variant.segments.forEach((segment: unknown, si) => {
      const sPath = `${vPath}.segments[${si}]`;
      if (!isRecord(segment)) {
        error(sPath, 'segment_invalid');
        return;
      }
      const kind = segment.kind;
      if (kind !== 'work' && kind !== 'processing') error(`${sPath}.kind`, 'segment_kind_unknown');

      const duration = segment.durationMin;
      if (typeof duration !== 'number' || !Number.isInteger(duration) || duration <= 0) {
        error(`${sPath}.durationMin`, 'segment_duration_invalid');
        return;
      }
      total += duration;
      if (duration % step !== 0) error(`${sPath}.durationMin`, 'segment_duration_off_grid');
      if (kind === 'processing' && duration < MIN_PROCESSING_MIN) {
        issues.push({
          path: `${sPath}.durationMin`,
          code: 'processing_shorter_than_30',
          severity: 'warning',
        });
      }
    });
    if (total > MINUTES_PER_DAY) error(`${vPath}.segments`, 'visit_too_long');
  });

  return issues;
}

// ------------------------------------------------------------
// Grafik
// ------------------------------------------------------------

/**
 * Lista przedziałów jednego dnia: liczby całkowite w 0–1440, początek przed
 * końcem, bez nakładania (styk 12:00/12:00 jest dozwolony).
 */
function validateRanges(
  value: unknown,
  path: string,
  issues: ValidationIssue<ScheduleIssueCode>[],
): void {
  const error = (p: string, code: ScheduleIssueCode) =>
    issues.push({ path: p, code, severity: 'error' });
  if (!Array.isArray(value)) {
    error(path, 'ranges_not_array');
    return;
  }
  const valid: { startMin: number; endMin: number; index: number }[] = [];
  value.forEach((range: unknown, index) => {
    const rPath = `${path}[${index}]`;
    if (
      !isRecord(range) ||
      typeof range.startMin !== 'number' ||
      typeof range.endMin !== 'number' ||
      !Number.isInteger(range.startMin) ||
      !Number.isInteger(range.endMin)
    ) {
      error(rPath, 'range_invalid');
      return;
    }
    const { startMin, endMin } = range;
    let ok = true;
    if (startMin < 0 || endMin > MINUTES_PER_DAY) {
      error(rPath, 'range_out_of_bounds');
      ok = false;
    }
    if (startMin >= endMin) {
      error(rPath, 'range_empty');
      ok = false;
    }
    if (ok) valid.push({ startMin, endMin, index });
  });

  valid.sort((a, b) => a.startMin - b.startMin || a.index - b.index);
  let reach = -1;
  for (const range of valid) {
    if (range.startMin < reach) error(`${path}[${range.index}]`, 'range_overlap');
    reach = Math.max(reach, range.endMin);
  }
}

/**
 * Sprawdza grafik tygodniowy. Brak wpisu dla dnia tygodnia = dzień wolny
 * (tak samo czyta go `workWindowsForDate`), więc nie jest błędem; nieznany
 * klucz dnia jest.
 */
export function validateWeeklyAvailability(doc: unknown): ValidationIssue<ScheduleIssueCode>[] {
  const issues: ValidationIssue<ScheduleIssueCode>[] = [];
  if (!isRecord(doc)) {
    issues.push({ path: '', code: 'not_an_object', severity: 'error' });
    return issues;
  }
  if (!isRecord(doc.days)) {
    issues.push({ path: 'days', code: 'days_missing', severity: 'error' });
    return issues;
  }
  const known: readonly string[] = Model.DAYS_OF_WEEK;
  for (const [day, ranges] of Object.entries(doc.days)) {
    if (!known.includes(day)) {
      issues.push({ path: `days.${day}`, code: 'day_unknown', severity: 'error' });
      continue;
    }
    validateRanges(ranges, `days.${day}`, issues);
  }
  return issues;
}

export interface ValidateExceptionOptions {
  /**
   * Data ze ścieżki dokumentu (`exceptions/{YYYY-MM-DD}`). Silnik dopasowuje
   * wyjątek po polu `date`, więc dokument z inną datą w środku zostałby po
   * cichu pominięty (zamknięty dzień wyglądałby na otwarty).
   */
  expectedDate?: string;
}

/**
 * Sprawdza wyjątek od grafiku: poprawna `date`, `type` `closed`/`custom`,
 * a przy `custom` niepusta, poprawna lista `ranges`. Dzień wolny zapisuje się
 * jako `closed`, nie jako `custom` z pustą listą.
 */
export function validateAvailabilityException(
  doc: unknown,
  options: ValidateExceptionOptions = {},
): ValidationIssue<ScheduleIssueCode>[] {
  const issues: ValidationIssue<ScheduleIssueCode>[] = [];
  const error = (path: string, code: ScheduleIssueCode) =>
    issues.push({ path, code, severity: 'error' });
  if (!isRecord(doc)) {
    error('', 'not_an_object');
    return issues;
  }
  if (typeof doc.date !== 'string' || !isValidDate(doc.date)) {
    error('date', 'date_invalid');
  } else if (options.expectedDate !== undefined && doc.date !== options.expectedDate) {
    error('date', 'date_mismatch');
  }
  if (doc.type === 'custom') {
    if (!Array.isArray(doc.ranges) || doc.ranges.length === 0) {
      error('ranges', 'custom_without_ranges');
    } else {
      validateRanges(doc.ranges, 'ranges', issues);
    }
  } else if (doc.type !== 'closed') {
    error('type', 'type_unknown');
  }
  return issues;
}

// ------------------------------------------------------------
// Indeks zajętości dnia
// ------------------------------------------------------------

const BUSY_KINDS: readonly unknown[] = ['work', 'processing', 'block'];

/**
 * Sprawdza `DayIndex.busy` odczytane z bazy: lista wpisów z całkowitymi
 * `startMin < endMin` w zakresie 0–1440, `kind` z listy i niepustym `ref`.
 *
 * Po co: `checkPlacement` po cichu pomija wpisy, których nie rozumie, więc
 * zepsuty indeks wyglądałby jak wolny dzień. Serwer nie może wtedy zgadywać —
 * dzień z błędami nie nadaje się do rezerwacji, dopóki `rebuildDayIndex` go
 * nie odtworzy. Nakładanie się wpisów NIE jest błędem (wpis z panelu może
 * leżeć na cudzym `processing`).
 */
export function validateBusy(value: unknown): ValidationIssue<BusyIssueCode>[] {
  const issues: ValidationIssue<BusyIssueCode>[] = [];
  const error = (path: string, code: BusyIssueCode) =>
    issues.push({ path, code, severity: 'error' });
  if (!Array.isArray(value)) {
    error('busy', 'busy_not_array');
    return issues;
  }
  value.forEach((entry: unknown, index) => {
    const path = `busy[${index}]`;
    if (!isRecord(entry)) {
      error(path, 'busy_entry_invalid');
      return;
    }
    const { startMin, endMin } = entry;
    if (
      typeof startMin !== 'number' ||
      typeof endMin !== 'number' ||
      !Number.isInteger(startMin) ||
      !Number.isInteger(endMin) ||
      startMin < 0 ||
      endMin > MINUTES_PER_DAY ||
      startMin >= endMin
    ) {
      error(path, 'busy_range_invalid');
    }
    if (!BUSY_KINDS.includes(entry.kind)) error(`${path}.kind`, 'busy_kind_unknown');
    if (!isNonEmptyString(entry.ref)) error(`${path}.ref`, 'busy_ref_invalid');
  });
  return issues;
}
