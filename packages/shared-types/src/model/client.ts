import type { DateString, FirestoreTimestamp, MinuteOfDay } from './common';

/** Skąd pochodzi wpis: rezerwacja online, panel personelu, import. */
export type RecordSource = 'online' | 'panel' | 'import';

/** Odnośnik do przyszłej rezerwacji klientki — do limitu na numer. */
export interface ClientUpcomingBooking {
  bookingId: string;
  date: DateString;
  endMin: MinuteOfDay;
}

/**
 * Karta klientki. Ścieżka: `tenants/{tid}/clients/{clientId}`,
 * gdzie `clientId` = skrót ze znormalizowanego telefonu (liczy serwer).
 * Czyta i edytuje wyłącznie personel własnego salonu; nigdy publicznie.
 */
export interface Client {
  /** Identyfikator dokumentu. */
  id: string;
  name: string;
  /** E.164, np. `+48...`. Klucz deduplikacji. */
  phone: string;
  email?: string;
  /** Notatki ogólne personelu. */
  notes?: string;
  /**
   * Notatki o alergiach — DANE O ZDROWIU, osobne pole. Wpisuje personel.
   * Nie kopiować do rezerwacji, powiadomień, logów ani dokumentów dni.
   */
  allergyNotes?: string;
  noShowCount: number;
  /** Blokada rezerwacji online dla tego numeru (ustawia personel). */
  onlineBookingBlocked: boolean;
  source: RecordSource;
  /**
   * Aktywne przyszłe rezerwacje. Utrzymuje serwer w transakcji rezerwacji;
   * wpisy przeszłe usuwa przy następnym zapisie. Służy do limitu
   * `maxActiveBookingsPerPhone` bez zapytania w transakcji.
   */
  upcomingBookings: ClientUpcomingBooking[];
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}
