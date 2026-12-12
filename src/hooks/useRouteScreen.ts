import { useEffect, useRef, type RefObject } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/**
 * Wspólne zachowanie ekranu po zmianie trasy:
 * - tytuł karty przeglądarki (przywracany po opuszczeniu ekranu);
 * - fokus na nagłówku ekranu (element z `tabIndex={-1}`), żeby czytnik ekranu
 *   i klawiatura zaczynały od nowej treści — poza pierwszym wczytaniem strony
 *   i poza powrotem „wstecz", gdzie przeglądarka sama przywraca miejsce;
 * - przewinięcie na górę przy przejściu naprzód (bez animacji).
 *
 * Zwraca ref dla nagłówka.
 */
export function useRouteScreen<T extends HTMLElement = HTMLHeadingElement>(
  title: string
): RefObject<T | null> {
  const headingRef = useRef<T>(null);
  const { pathname, key } = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);

  // Celowo zależne tylko od ścieżki: zmiana samych parametrów adresu (zapis
  // wyboru) nie jest zmianą ekranu.
  const navigation = useRef({ key, navigationType });
  useEffect(() => {
    navigation.current = { key, navigationType };
  });

  useEffect(() => {
    const { key: currentKey, navigationType: type } = navigation.current;
    const firstLoad = currentKey === 'default';
    if (firstLoad || type === 'POP') return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    headingRef.current?.focus({ preventScroll: true });
  }, [pathname]);

  return headingRef;
}
