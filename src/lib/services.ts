// Prezentacja usług: czas, cena, grupowanie w kategorie. Czyste funkcje, bez Firebase.
// To NIE jest silnik terminów (ten powstanie w `packages/booking-core`) — tutaj
// wyłącznie sumujemy segmenty wariantu i formatujemy napisy dla klientki.
import type { Model } from '@bookingapp/shared-types';

/** Czas wizyty dla wariantu: suma segmentów (praca + czas działania). */
export function variantDurationMin(variant: Model.ServiceVariant): number {
  return (variant.segments ?? []).reduce(
    (sum, segment) => sum + segment.durationMin,
    0
  );
}

/** „45 min", „1 godz.", „1 godz. 30 min". */
export function formatDuration(totalMin: number): string {
  const hours = Math.floor(totalMin / 60);
  const minutes = totalMin % 60;
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} godz.`;
  return `${hours} godz. ${minutes} min`;
}

/**
 * Czas usługi do pokazania na liście: jeden czas albo zakres, gdy warianty
 * trwają różnie. `null`, gdy usługa nie ma wariantów (np. „na zapytanie").
 */
export function serviceDurationLabel(service: Model.Service): string | null {
  const durations = (service.variants ?? [])
    .map(variantDurationMin)
    .filter((d) => d > 0);
  if (durations.length === 0) return null;
  const min = Math.min(...durations);
  const max = Math.max(...durations);
  return min === max
    ? formatDuration(min)
    : `${formatDuration(min)} – ${formatDuration(max)}`;
}

/** Kwota w groszach jako „180 zł" albo „180,50 zł". */
export function formatAmount(amountGr: number): string {
  const zl = Math.floor(amountGr / 100);
  const gr = amountGr % 100;
  return gr === 0 ? `${zl} zł` : `${zl},${String(gr).padStart(2, '0')} zł`;
}

export const PRICE_IN_SALON = 'cena ustalana w salonie';

/** Cena wariantu: brak kwoty → „cena ustalana w salonie", `from` → „od …". */
export function variantPriceLabel(
  variant: Pick<Model.ServiceVariant, 'priceGr' | 'priceType'>
): string {
  if (variant.priceGr === null || variant.priceGr === undefined) {
    return PRICE_IN_SALON;
  }
  const amount = formatAmount(variant.priceGr);
  return variant.priceType === 'from' ? `od ${amount}` : amount;
}

/**
 * Cena usługi na liście. Przy kilku wariantach z różnymi kwotami pokazujemy
 * najniższą jako „od …". `null`, gdy usługa nie ma wariantów.
 */
export function servicePriceLabel(service: Model.Service): string | null {
  const variants = service.variants ?? [];
  if (variants.length === 0) return null;
  const priced = variants.filter(
    (v) => v.priceGr !== null && v.priceGr !== undefined
  );
  if (priced.length === 0) return PRICE_IN_SALON;
  const lowest = priced.reduce((a, b) =>
    (b.priceGr as number) < (a.priceGr as number) ? b : a
  );
  const allSame =
    priced.length === variants.length &&
    priced.every(
      (v) => v.priceGr === lowest.priceGr && v.priceType === lowest.priceType
    );
  if (allSame) return variantPriceLabel(lowest);
  return `od ${formatAmount(lowest.priceGr as number)}`;
}

/** Usługę „na zapytanie" klientka tylko ogląda; termin ustala salon. */
export function isRequestOnly(service: Model.Service): boolean {
  return service.bookingMode === 'request';
}

/** Czy usługę da się (docelowo) zarezerwować online: tryb `instant` i poprawny wariant. */
export function isBookableOnline(service: Model.Service): boolean {
  return (
    service.bookingMode === 'instant' &&
    (service.variants ?? []).some((v) => variantDurationMin(v) > 0)
  );
}

export interface CategoryGroup {
  /** `null` = usługi bez (aktywnej) kategorii, pokazywane na końcu. */
  category: Model.ServiceCategory | null;
  services: Model.Service[];
}

const byOrderThenName = <T extends { order: number; name: string }>(
  a: T,
  b: T
): number => a.order - b.order || a.name.localeCompare(b.name, 'pl');

/**
 * Aktywne usługi pogrupowane w aktywne kategorie, wszystko w kolejności `order`.
 * Kategorie bez usług są pomijane. Usługa wskazująca na nieistniejącą kategorię
 * trafia do grupy końcowej; usługa z kategorii wyłączonej jest ukryta.
 */
export function groupServicesByCategory(
  categories: Model.ServiceCategory[],
  services: Model.Service[]
): CategoryGroup[] {
  const activeServices = services.filter((s) => s.active).sort(byOrderThenName);
  const knownIds = new Set(categories.map((c) => c.id));

  const groups: CategoryGroup[] = categories
    .filter((c) => c.active)
    .sort(byOrderThenName)
    .map((category) => ({
      category,
      services: activeServices.filter((s) => s.categoryId === category.id),
    }))
    .filter((group) => group.services.length > 0);

  const orphans = activeServices.filter((s) => !knownIds.has(s.categoryId));
  if (orphans.length > 0) groups.push({ category: null, services: orphans });
  return groups;
}

/**
 * Konsultacja, do której odsyłamy z usługi „na zapytanie": pierwsza usługa
 * rezerwowana online z tej samej kategorii, której nazwa zaczyna się od
 * „Konsultacja". Model nie ma dziś jawnego powiązania (zgłoszone w raporcie
 * zadania 8) — to tymczasowa heurystyka po nazwie.
 */
export function findConsultationFor(
  service: Model.Service,
  services: Model.Service[]
): Model.Service | null {
  return (
    services
      .filter(
        (s) =>
          s.id !== service.id &&
          s.active &&
          s.categoryId === service.categoryId &&
          isBookableOnline(s) &&
          s.name.toLocaleLowerCase('pl').startsWith('konsultacja')
      )
      .sort(byOrderThenName)[0] ?? null
  );
}

/** Id elementu usługi na stronie salonu (cel przewijania i odnośników). */
export const serviceAnchorId = (serviceId: string): string => `usluga-${serviceId}`;
