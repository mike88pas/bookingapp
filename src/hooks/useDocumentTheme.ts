import { useEffect, useState } from 'react';
import { loadThemeStyles, type ResolvedThemeId } from '@/themes/registry';

/**
 * Ustawia `data-theme` na `<html>` (tokeny motywu obejmują wtedy także tło
 * strony) i wczytuje leniwą paczkę stylów motywu. Zwraca `true`, gdy style są
 * gotowe — wcześniej ekran nie powinien się rysować, żeby nie mignął wygląd
 * domyślny. Po opuszczeniu stron salonu przywraca stan sprzed wejścia.
 */
export function useDocumentTheme(themeId: ResolvedThemeId | null): boolean {
  const [loadedTheme, setLoadedTheme] = useState<ResolvedThemeId | null>(null);

  useEffect(() => {
    if (!themeId) return;
    const root = document.documentElement;
    const previous = root.dataset.theme;
    root.dataset.theme = themeId;
    return () => {
      if (previous === undefined) delete root.dataset.theme;
      else root.dataset.theme = previous;
    };
  }, [themeId]);

  useEffect(() => {
    if (!themeId) return;
    let cancelled = false;
    const done = () => {
      if (!cancelled) setLoadedTheme(themeId);
    };
    // Błąd wczytania stylów nie może zablokować strony: pokazujemy ją
    // w wyglądzie domyślnym.
    loadThemeStyles(themeId).then(done, (error: unknown) => {
      console.error('Nie udało się wczytać stylów motywu', themeId, error);
      done();
    });
    return () => {
      cancelled = true;
    };
  }, [themeId]);

  return themeId !== null && loadedTheme === themeId;
}
