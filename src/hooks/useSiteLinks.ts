import { useMemo } from 'react';
import { joinBasePath } from '@/lib/bookingFlow';
import { useTenant } from './useTenant';

/** Znacznik w `location.state`: wejście na ekran nastąpiło z wnętrza aplikacji. */
export const IN_APP_STATE = { inApp: true } as const;

export function isInAppState(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    (state as { inApp?: unknown }).inApp === true
  );
}

/**
 * Adresy bezwzględne stron salonu. Trasy rezerwacji są względne wobec adresu
 * salonu (`/b/:slug` dziś, pusty prefiks przy rozpoznaniu po hoście), więc
 * żaden komponent nie skleja `/b/...` samodzielnie.
 */
export function useSiteLinks() {
  const { basePath } = useTenant();
  return useMemo(
    () => ({
      /** Strona salonu z katalogiem usług. */
      home: joinBasePath(basePath, ''),
      /** Adres bezwzględny dla adresu względnego z `lib/bookingFlow`. */
      to: (relative: string) => joinBasePath(basePath, relative),
    }),
    [basePath]
  );
}
