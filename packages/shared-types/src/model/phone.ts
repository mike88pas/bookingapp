// Normalizacja telefonu klientki do E.164 — ta sama funkcja w formularzu
// (podpowiedź błędu) i na serwerze (klucz karty klientki). Czysty kod.

const SEPARATORS = /[\s\-().]/g;
const POLISH_NATIONAL = /^[1-9]\d{8}$/;
/** E.164 bez plusa: kod kraju nie zaczyna się od zera, łącznie 8–15 cyfr. */
const INTERNATIONAL = /^[1-9]\d{7,14}$/;

/**
 * Zwraca numer w E.164 (`+48600100200`) albo `null`, gdy napisu nie da się
 * jednoznacznie odczytać jako numeru telefonu.
 *
 * - separatory (spacje, myślniki, nawiasy, kropki) są pomijane;
 * - 9 cyfr bez przedrostka = numer polski → `+48…`;
 * - `+48…`, `0048…` i `48…` (razem 11 cyfr) = numer polski, po przedrostku
 *   musi zostać dokładnie 9 cyfr, pierwsza różna od zera;
 * - inny numer zaczynający się od `+` albo `00` jest przyjmowany jako E.164
 *   (8–15 cyfr z kodem kraju), bez sprawdzania planu numeracji tego kraju;
 * - litery i inne znaki = `null`.
 */
export function normalizePhoneE164(input: string): string | null {
  if (typeof input !== 'string') return null;
  let digits = input.replace(SEPARATORS, '');
  let international = false;
  if (digits.startsWith('+')) {
    international = true;
    digits = digits.slice(1);
  } else if (digits.startsWith('00')) {
    international = true;
    digits = digits.slice(2);
  }
  if (!/^\d+$/.test(digits)) return null;

  if (!international) {
    if (POLISH_NATIONAL.test(digits)) return `+48${digits}`;
    // „48 600 100 200" — 11 cyfr nie jest numerem krajowym, więc to przedrostek.
    if (digits.length === 11 && digits.startsWith('48') && POLISH_NATIONAL.test(digits.slice(2))) {
      return `+${digits}`;
    }
    return null;
  }
  if (digits.startsWith('48')) {
    return POLISH_NATIONAL.test(digits.slice(2)) ? `+${digits}` : null;
  }
  return INTERNATIONAL.test(digits) ? `+${digits}` : null;
}
