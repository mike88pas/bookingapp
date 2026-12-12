import type { FirestoreTimestamp } from './common';

/**
 * Rola personelu w custom claims. `owner` zarządza salonem (usługi, personel),
 * `staff` pracuje na własnym grafiku i rezerwacjach salonu.
 */
export type StaffRole = 'owner' | 'staff';

/**
 * Custom claims konta personelu (Firebase Auth). Klientki nie mają kont.
 * Reguły Firestore porównują `tenantId` ze ścieżką `tenants/{tid}/...`.
 */
export interface StaffClaims {
  tenantId: string;
  role: StaffRole;
  /** Id dokumentu `staff/{sid}` tej osoby; brak = konto bez własnego grafiku. */
  staffId?: string;
}

/**
 * Osoba wykonująca usługi. Ścieżka: `tenants/{tid}/staff/{sid}`.
 * Dokument PUBLICZNIE czytelny: tylko to, co klientka widzi przy wyborze osoby.
 * E-mail logowania, telefon i integracje są w `StaffPrivate` / `StaffSecret`.
 */
export interface Staff {
  /** Identyfikator dokumentu. */
  id: string;
  displayName: string;
  /** Podpis pod imieniem, np. „Fryzjerstwo", „Styl i moda". */
  roleLabel: string;
  bio?: string;
  photoUrl?: string;
  /** Kolejność na liście (rosnąco). */
  order: number;
  active: boolean;
}

/**
 * Prywatne dane osoby z personelu. Ścieżka: `tenants/{tid}/staffPrivate/{sid}`
 * (to samo `sid` co w `staff`). Czyta wyłącznie rola `owner` własnego salonu
 * oraz sama osoba (claim `staffId` równy `sid`) — nie cały personel.
 * Bez tokenów — te są w `StaffSecret`.
 */
export interface StaffPrivate {
  /** Identyfikator dokumentu = id z `staff/{sid}`. */
  id: string;
  /** UID konta Firebase Auth; `null`, dopóki konto nie zostało założone. */
  uid: string | null;
  loginEmail: string;
  /** Telefon prywatny w E.164 — do powiadomień dla personelu, nie dla klientek. */
  phone?: string;
  /** Adres na powiadomienia o rezerwacjach, jeśli inny niż `loginEmail`. */
  notificationEmail?: string;
  googleCalendar?: {
    connected: boolean;
    calendarId?: string;
  };
  updatedAt: FirestoreTimestamp;
}

/**
 * Sekrety integracji osoby. Ścieżka: `tenants/{tid}/staffSecrets/{sid}`.
 * Reguły: brak dostępu z przeglądarki dla kogokolwiek — czyta i pisze
 * wyłącznie serwer (Admin SDK). Zastępuje kolekcję główną `trainerTokens`.
 */
export interface StaffSecret {
  /** Identyfikator dokumentu = id z `staff/{sid}`. */
  id: string;
  googleRefreshToken?: string;
  updatedAt: FirestoreTimestamp;
}
