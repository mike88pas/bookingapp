// Adres ekranu wizyty: `wizyta/:bookingId#t=<token>`. Token zarządzania stoi
// WYŁĄCZNIE we fragmencie adresu (po `#`): fragment nie jest wysyłany do
// serwera, więc nie trafia do logów ani do nagłówka Referer. Nie wolno go
// przenosić do ścieżki ani parametrów, ani nigdzie logować.

/** Segment trasy ekranu wizyty. */
export const VISIT_SEGMENT = 'wizyta';

/** Adres ekranu wizyty względem adresu salonu (bez tokenu). */
export function visitPath(bookingId: string): string {
  return `${VISIT_SEGMENT}/${encodeURIComponent(bookingId)}`;
}

/** Fragment adresu z tokenem: `#t=…`. */
export function visitHash(token: string): string {
  return `#t=${encodeURIComponent(token)}`;
}

/** Token z fragmentu adresu albo `null`, gdy go nie ma. */
export function parseVisitToken(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const token = params.get('t')?.trim();
  return token ? token : null;
}

/** Pełny link do wizyty (do skopiowania i udostępnienia). */
export function visitUrl(origin: string, visitPathname: string, token: string): string {
  return `${origin}${visitPathname}${visitHash(token)}`;
}
