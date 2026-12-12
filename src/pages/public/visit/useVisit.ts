import { useCallback, useEffect, useState } from 'react';
import type { Model } from '@bookingapp/shared-types';
import { withRetries } from '@/lib/bookingForm';
import { getBooking } from '@/lib/manageApi';
import { interpretManageFailure, isManageRetryable, type ManageFailure } from '@/lib/visit';

export type VisitLoad =
  | { status: 'loading' }
  | { status: 'ready'; booking: Model.ManagedBooking }
  | { status: 'failed'; failure: ManageFailure };

interface Settled {
  key: string;
  result: Exclude<VisitLoad, { status: 'loading' }>;
}

/**
 * Wczytuje wizytę funkcją `getBooking` (token z fragmentu adresu jest jedynym
 * dowodem). Brak tokenu = zły link, bez pytania serwera. `set` pozwala
 * podmienić stan wynikiem odwołania albo zmiany terminu.
 */
export function useVisit(
  tenantId: string,
  bookingId: string,
  token: string | null,
  hasPhone: boolean
) {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled | null>(null);
  const key = `${tenantId}|${bookingId}|${token ?? ''}|${attempt}`;

  useEffect(() => {
    if (token === null) return;
    let cancelled = false;
    withRetries(() => getBooking({ tenantId, bookingId, manageToken: token }), {
      shouldRetry: isManageRetryable,
    }).then(
      (booking) => {
        if (!cancelled) setSettled({ key, result: { status: 'ready', booking } });
      },
      (error: unknown) => {
        // Bez treści błędu w logu: nic z żądania (token) nie może tam trafić.
        if (!cancelled) {
          setSettled({
            key,
            result: { status: 'failed', failure: interpretManageFailure(error, { hasPhone }) },
          });
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [tenantId, bookingId, token, key, hasPhone]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  const set = useCallback(
    (booking: Model.ManagedBooking) => setSettled({ key, result: { status: 'ready', booking } }),
    [key]
  );

  const load: VisitLoad =
    token === null
      ? { status: 'failed', failure: { kind: 'not_found' } }
      : settled && settled.key === key
        ? settled.result
        : { status: 'loading' };

  return { load, reload, set };
}
