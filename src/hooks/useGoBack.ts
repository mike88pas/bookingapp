import type { MouseEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { isInAppState } from './useSiteLinks';

/**
 * Obsługa kliknięcia odnośnika prowadzącego na POPRZEDNI ekran (strzałka
 * „Wstecz", „Zmień termin").
 *
 * Wejście z wnętrza aplikacji: robimy to samo co „wstecz" przeglądarki, więc
 * historia się nie rozrasta. Wejście z linku bezpośredniego: w historii nie ma
 * poprzedniego ekranu, więc zastępujemy bieżący wpis adresem `backTo`.
 * Kliknięcie z klawiszem modyfikującym (nowa karta) zostawiamy przeglądarce.
 */
export function useGoBack(backTo: string) {
  const location = useLocation();
  const navigate = useNavigate();

  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (isInAppState(location.state)) navigate(-1);
    else navigate(backTo, { replace: true });
  };
}
