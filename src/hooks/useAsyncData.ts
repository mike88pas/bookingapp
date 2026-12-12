import { useEffect, useState } from 'react';

export interface AsyncData<T> {
  data: T | null;
  loading: boolean;
  /** `true`, gdy ostatnie ładowanie się nie powiodło. */
  failed: boolean;
}

interface Settled<T> {
  key: string;
  data: T | null;
  failed: boolean;
}

/**
 * Ładuje dane dla klucza `key`. `key === null` = nic do załadowania.
 * Stan „ładuję" wynika z porównania klucza, więc efekt nie ustawia stanu
 * synchronicznie, a spóźniona odpowiedź dla starego klucza jest ignorowana.
 * `load` musi być stabilne (useCallback) — zmiana powoduje ponowne ładowanie.
 */
export function useAsyncData<T>(
  key: string | null,
  load: () => Promise<T>
): AsyncData<T> {
  const [settled, setSettled] = useState<Settled<T> | null>(null);

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    load().then(
      (data) => {
        if (!cancelled) setSettled({ key, data, failed: false });
      },
      (error: unknown) => {
        console.error('Błąd ładowania danych', key, error);
        if (!cancelled) setSettled({ key, data: null, failed: true });
      }
    );
    return () => {
      cancelled = true;
    };
  }, [key, load]);

  if (key === null) return { data: null, loading: false, failed: false };
  if (!settled || settled.key !== key) {
    return { data: null, loading: true, failed: false };
  }
  return { data: settled.data, loading: false, failed: settled.failed };
}
