import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Model } from '@bookingapp/shared-types';
import { db } from '@/lib/firebase';

export interface BookingsResult {
  bookings: Model.Booking[];
  loading: boolean;
  error: string | null;
}

interface Snapshot {
  key: string;
  bookings: Model.Booking[];
  failed: boolean;
}

/**
 * Rezerwacje salonu od dnia `fromDate` (w strefie salonu), na żywo.
 * Wyłącznie ODCZYT i wyłącznie dla zalogowanego personelu własnego salonu —
 * reguły nie pozwalają czytać rezerwacji publicznie ani zapisywać ich
 * z przeglądarki. Strona publiczna z tego hooka nie korzysta: zajętość
 * dla klientek jest w dokumentach dni.
 *
 * Zapytanie po jednym polu (`date`), reszta w przeglądarce — bez indeksów złożonych.
 */
export function useBookings(
  tenantId: string | null,
  fromDate: Model.DateString | null
): BookingsResult {
  const key = tenantId && fromDate ? `${tenantId}/${fromDate}` : null;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    if (!tenantId || !fromDate) return;
    const requestKey = `${tenantId}/${fromDate}`;
    return onSnapshot(
      query(
        collection(db, Model.paths.bookings(tenantId)),
        where('date', '>=', fromDate)
      ),
      (snap) => {
        const bookings = snap.docs
          .map((d) => ({ ...d.data(), id: d.id }) as Model.Booking)
          .sort(
            (a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin
          );
        setSnapshot({ key: requestKey, bookings, failed: false });
      },
      (error) => {
        console.error('Błąd ładowania rezerwacji', error);
        setSnapshot({ key: requestKey, bookings: [], failed: true });
      }
    );
  }, [tenantId, fromDate]);

  if (key === null) return { bookings: [], loading: false, error: null };
  if (!snapshot || snapshot.key !== key) {
    return { bookings: [], loading: true, error: null };
  }
  return {
    bookings: snapshot.bookings,
    loading: false,
    error: snapshot.failed ? 'Nie udało się wczytać wizyt.' : null,
  };
}
