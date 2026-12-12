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

export function resolveThemeId(theme: Model.ThemeId | undefined): ResolvedThemeId {
  return (THEMES_WITH_OWN_PAGE as readonly string[]).includes(theme ?? '')
    ? (theme as ThemedPageId)
    : DEFAULT_THEME;
}
