import { useCallback } from 'react';
import type { Model } from '@bookingapp/shared-types';
import { db } from '@/lib/firebase';
import { fetchExceptions, fetchWeeklyAvailability } from '@/lib/tenantData';
import { todayInTimeZone } from '@/lib/schedule';
import { useAsyncData } from './useAsyncData';

export interface AvailabilityData {
  /** `null` = osoba nie ma jeszcze ustawionych godzin. */
  weekly: Model.WeeklyAvailability | null;
  /** Wyjątki od dziś (w strefie salonu), rosnąco po dacie. */
  exceptions: Model.AvailabilityException[];
  loading: boolean;
  error: string | null;
}

/**
 * Godziny pracy jednej osoby: dokument `availability/weekly` i nadchodzące
 * wyjątki. Strefa czasowa zawsze z ustawień salonu, nie z przeglądarki.
 */
export function useAvailability(
  tenantId: string | null,
  staffId: string | null,
  timeZone: string | null
): AvailabilityData {
  const ready = tenantId && staffId && timeZone;
  const key = ready ? `${tenantId}/${staffId}/${timeZone}` : null;

  const load = useCallback(async () => {
    if (!tenantId || !staffId || !timeZone) {
      return { weekly: null, exceptions: [] };
    }
    const [weekly, exceptions] = await Promise.all([
      fetchWeeklyAvailability(db, tenantId, staffId),
      fetchExceptions(db, tenantId, staffId, todayInTimeZone(timeZone)),
    ]);
    return { weekly, exceptions };
  }, [tenantId, staffId, timeZone]);

  const { data, loading, failed } = useAsyncData(key, load);

  return {
    weekly: data?.weekly ?? null,
    exceptions: data?.exceptions ?? [],
    loading,
    error: failed ? 'Nie udało się wczytać godzin pracy.' : null,
  };
}
