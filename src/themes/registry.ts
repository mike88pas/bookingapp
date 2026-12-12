import type { Model } from '@bookingapp/shared-types';

/** Wartość atrybutu `data-theme`, gdy salon nie ma własnego motywu w aplikacji. */
export const DEFAULT_THEME = 'default';

/**
 * Motywy z własną stroną salonu (komponenty: `ThemedTenantPage.tsx`).
 * Motyw spoza tej listy (np. `nouve`, który powstanie w F3) dostaje neutralny
 * wygląd domyślny na tokenach z `src/index.css`.
 */
export const THEMES_WITH_OWN_PAGE = ['cage'] as const;

export type ThemedPageId = (typeof THEMES_WITH_OWN_PAGE)[number];
export type ResolvedThemeId = ThemedPageId | typeof DEFAULT_THEME;

/**
 * Style motywu (tokeny pod `[data-theme]`, fonty) jako osobna, leniwa paczka.
 * Potrzebne także poza stroną salonu — kroki rezerwacji używają wspólnych
 * komponentów i samych tokenów. Motyw domyślny nie ma nic do wczytania.
 */
const THEME_STYLE_LOADERS: Record<ThemedPageId, () => Promise<unknown>> = {
  cage: () => import('./cage/cage.css'),
};

export function loadThemeStyles(themeId: ResolvedThemeId): Promise<void> {
  if (themeId === DEFAULT_THEME) return Promise.resolve();
  return THEME_STYLE_LOADERS[themeId]().then(() => undefined);
}

export function resolveThemeId(theme: Model.ThemeId | undefined): ResolvedThemeId {
  return (THEMES_WITH_OWN_PAGE as readonly string[]).includes(theme ?? '')
    ? (theme as ThemedPageId)
    : DEFAULT_THEME;
}
