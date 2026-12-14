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
 * Czas usługi w wierszu katalogu: jeden czas albo „od …", gdy warianty trwają
 * różnie (pełna tabela wariantów żyje tylko w kroku wariantu).
 * `null`, gdy usługa nie ma wariantów (np. „na zapytanie").
 */
export function serviceDurationLabel(service: Model.Service): string | null {
  const durations = (service.variants ?? [])
    .map(variantDurationMin)
    .filter((d) => d > 0);
  if (durations.length === 0) return null;
  const min = Math.min(...durations);
  const max = Math.max(...durations);
  return min === max ? formatDuration(min) : `od ${formatDuration(min)}`;
}

/** Kwota w groszach jako „180 zł" albo „180,50 zł". */
export function formatAmount(amountGr: number): string {
  const zl = Math.floor(amountGr / 100);
  const gr = amountGr % 100;
  return gr === 0 ? `${zl} zł` : `${zl},${String(gr).padStart(2, '0')} zł`;
}

export const PRICE_IN_SALON = 'cena ustalana w salonie';

/** Usługa bezpłatna (`priceGr: 0`) — nigdy „0 zł" ani „od 0 zł". */
export const PRICE_FREE = 'Bezpłatnie';

type Priced = Pick<Model.ServiceVariant, 'priceGr' | 'priceType'>;

/** Czy wariant jest bezpłatny: kwota podana i równa zero (brak kwoty to NIE zero). */
export function isFreePrice(variant: Pick<Model.ServiceVariant, 'priceGr'>): boolean {
  return variant.priceGr === 0;
}

/**
 * Cena wariantu: brak kwoty → „cena ustalana w salonie", zero → „Bezpłatnie",
 * `from` → „od …".
 */
export function variantPriceLabel(variant: Priced): string {
  if (variant.priceGr === null || variant.priceGr === undefined) {
    return PRICE_IN_SALON;
  }
  if (isFreePrice(variant)) return PRICE_FREE;
  const amount = formatAmount(variant.priceGr);
  return variant.priceType === 'from' ? `od ${amount}` : amount;
}

/**
 * Cena usługi w wierszu katalogu: kwota stała „180 zł"; typ `from` albo różne
 * kwoty wariantów „od 180 zł"; „Bezpłatnie", gdy wszystkie warianty są
 * bezpłatne. `null`, gdy żaden wariant nie ma kwoty — wtedy
 * w wierszu nie ma nic o cenie, a katalog pokazuje jedno wspólne zdanie
 * (`PRICE_IN_SALON_NOTE`). W kroku wariantu cena jest zawsze: `variantPriceLabel`.
 */
export function servicePriceLabel(service: Model.Service): string | null {
  const variants = service.variants ?? [];
  const priced = variants.filter(
    (v) => v.priceGr !== null && v.priceGr !== undefined
  );
  if (priced.length === 0) return null;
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

/** Jedno zdanie pod nagłówkiem „Usługi", gdy któraś usługa nie ma podanej ceny. */
export const PRICE_IN_SALON_NOTE =
  'Przy usługach bez podanej ceny kwotę ustalamy w salonie.';

/**
 * Dopisek przy cenie „od" w kroku wariantu i w podsumowaniu wizyty. Ogólny —
 * objaśnienie, od czego cena zależy, jest tekstem salonu (`priceFromNote`
 * w `lib/salonTexts`) i stoi w katalogu.
 */
export const PRICE_FROM_NOTE =
  'Dokładną cenę podamy w salonie, zanim zaczniemy.';

/** Czy wśród usług rezerwowanych online jest taka bez żadnej podanej kwoty. */
export function hasServiceWithoutPrice(services: Model.Service[]): boolean {
  return services.some(
    (s) => s.active && isBookableOnline(s) && servicePriceLabel(s) === null
  );
}

/**
 * Czy wariant ma cenę „od" z podaną kwotą większą od zera (wtedy pokazujemy
 * `PRICE_FROM_NOTE`). Usługa bezpłatna nie jest ceną „od".
 */
export function isFromPrice(variant: Priced): boolean {
  return (
    variant.priceType === 'from' &&
    variant.priceGr !== null &&
    variant.priceGr !== undefined &&
    variant.priceGr > 0
  );
}

/**
 * Czy wśród usług rezerwowanych online jest taka, której cena w katalogu
 * zaczyna się od „od" — wtedy katalog pokazuje objaśnienie salonu.
 */
export function hasFromPriceService(services: Model.Service[]): boolean {
  return services.some(
    (s) => s.active && isBookableOnline(s) && (servicePriceLabel(s)?.startsWith('od ') ?? false)
  );
}

/** Usługę „na zapytanie" klientka tylko ogląda; termin ustala salon. */
export function isRequestOnly(service: Model.Service): boolean {
  return service.bookingMode === 'request';
}

/**
 * Etykieta usługi „na zapytanie": z konsultacją — „Po konsultacji"; bez niej
 * termin ustala się bezpośrednio (telefonicznie tylko, gdy salon ma telefon).
 */
export function requestBadge(service: Model.Service, hasPhone: boolean): string {
  if (service.consultationServiceId) return 'Po konsultacji';
  return hasPhone ? 'Termin ustalamy telefonicznie' : 'Termin ustalamy indywidualnie';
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
 * Jedyna osoba wykonująca wszystkie usługi kategorii — wtedy imię stoi raz pod
 * nagłówkiem kategorii. `null`, gdy usługi robią różne osoby, któraś usługa ma
 * kilka osób albo osoby nie ma wśród aktywnych.
 */
export function categoryPerformer(
  services: Model.Service[],
  staff: Model.Staff[]
): Model.Staff | null {
  if (services.length === 0) return null;
  const [first, ...rest] = services;
  if (first.staffIds.length !== 1) return null;
  const id = first.staffIds[0];
  if (!rest.every((s) => s.staffIds.length === 1 && s.staffIds[0] === id)) return null;
  return staff.find((p) => p.id === id) ?? null;
}

/**
 * Konsultacja, do której odsyłamy z usługi „na zapytanie".
 *
 * 1. Jeśli usługa ma pole `consultationServiceId`, czytamy je w pierwszej
 *    kolejności i NIE zgadujemy: wskazana usługa musi być aktywna i rezerwowana
 *    online, inaczej wynik to `null` (głównym działaniem zostaje kontakt).
 * 2. Bez pola — tymczasowa heurystyka: pierwsza usługa rezerwowana online z tej
 *    samej kategorii, której nazwa zaczyna się od „Konsultacja". Do usunięcia,
 *    gdy wszystkie usługi „na zapytanie" dostaną pole.
 */
export function consultationFor(
  service: Model.Service,
  services: Model.Service[]
): Model.Service | null {
  const usable = (s: Model.Service) =>
    s.id !== service.id && s.active && isBookableOnline(s);

  const explicitId = service.consultationServiceId;
  if (explicitId !== undefined && explicitId !== null) {
    return services.find((s) => s.id === explicitId && usable(s)) ?? null;
  }

  return (
    services
      .filter(
        (s) =>
          usable(s) &&
          s.categoryId === service.categoryId &&
          s.name.toLocaleLowerCase('pl').startsWith('konsultacja')
      )
      .sort(byOrderThenName)[0] ?? null
  );
}

/** Id sekcji kategorii na stronie salonu (cel paska kategorii). */
export const categoryAnchorId = (categoryId: string | null): string =>
  `kategoria-${categoryId ?? 'pozostale'}`;
