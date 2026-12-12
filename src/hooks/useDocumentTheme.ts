import { useEffect } from 'react';

/**
 * Ustawia `data-theme` na `<html>` (tokeny motywu obejmują wtedy także tło
 * strony) i tytuł karty. Po opuszczeniu strony salonu przywraca stan sprzed wejścia.
 */
export function useDocumentTheme(themeId: string | null, title: string | null) {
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
    if (!title) return;
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
