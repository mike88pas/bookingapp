import type { FirestoreTimestamp } from './common';
import { SLOT_STEP_MIN } from './common';

/**
 * Tryb płatności salonu. `'none'` = płatność w salonie (Atelier Nouvé).
 * `'stripe'` to bramka do uśpionego kodu Stripe — nie rozwijamy go
 * bez decyzji Michała (zasada twarda nr 8).
 */
export type PaymentMode = 'none' | 'stripe';

/**
 * Identyfikator motywu (`[data-theme]`), np. `'cage'`, `'nouve'`.
 * Celowo `string`: lista motywów należy do aplikacji, nie do typów danych.
 */
export type ThemeId = string;

/** Limity rezerwacji online. Egzekwuje je serwer; przeglądarka tylko podpowiada. */
export interface BookingLimits {
  /** Krok siatki terminów w minutach (15). */
  slotStepMin: number;
  /** Minimalne wyprzedzenie rezerwacji online, w minutach. */
  minLeadMin: number;
  /** Horyzont rezerwacji: ile dni naprzód można rezerwować. */
  horizonDays: number;
  /**
   * Do ilu minut przed wizytą klientka odwołuje lub zmienia termin sama.
   * `0` = do samego początku wizyty (Atelier Nouvé); po starcie już nie.
   */
  freeCancelMin: number;
  /** Limit aktywnych przyszłych rezerwacji na jeden numer telefonu. */
  maxActiveBookingsPerPhone: number;
}

/**
 * Publiczne dane kontaktowe SALONU (z ulotki / wizytówki).
 * Nie wpisujemy tu prywatnych numerów personelu — te są w `StaffPrivate`.
 */
export interface TenantContact {
  phone?: string;
  email?: string;
  instagram?: string;
  addressLine?: string;
  city?: string;
}

/**
 * Salon. Ścieżka: `tenants/{tid}`. Zapisuje wyłącznie serwer.
 *
 * UWAGA: dokument jest PUBLICZNIE czytelny i LISTOWALNY — każdy, także bez
 * logowania, może pobrać całą kolekcję `tenants` (reguła `allow read: if true`,
 * potrzebna do rozpoznania salonu po domenie). Dlatego nigdy nie może zawierać
 * niczego prywatnego: adresów e-mail do powiadomień, prywatnych telefonów,
 * identyfikatorów Stripe, kluczy ani ustawień integracji. Takie dane mają
 * swoje miejsce w `staffPrivate` / `staffSecrets` albo w osobnej, zamkniętej
 * regułami kolekcji. Każde nowe pole tutaj = pytanie „czy może to zobaczyć
 * każdy?".
 */
export interface Tenant {
  /** Identyfikator dokumentu. */
  id: string;
  /** Segment adresu `/b/:slug`, np. `atelier-nouve`. */
  slug: string;
  displayName: string;
  tagline?: string;
  /** Strefa IANA, np. `Europe/Warsaw`. Jedyne źródło strefy dla silnika terminów. */
  timezone: string;
  locale: 'pl' | 'en';
  paymentMode: PaymentMode;
  theme: ThemeId;
  /**
   * Hosty, po których aplikacja rozpoznaje salon, np. `rezerwacja.example.pl`.
   * Małe litery, bez protokołu i portu. Zapytanie: `array-contains`.
   */
  domains: string[];
  bookingLimits: BookingLimits;
  contact: TenantContact;
  logoUrl?: string;
  coverUrl?: string;
  active: boolean;
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

/**
 * Wartości startowe limitów. TYMCZASOWE — wyprzedzenie i termin odwołania
 * czekają na odpowiedź salonu (pytanie 19 w `docs/model-uslug.md`).
 */
export const DEFAULT_BOOKING_LIMITS: BookingLimits = {
  slotStepMin: SLOT_STEP_MIN,
  minLeadMin: 120,
  horizonDays: 60,
  freeCancelMin: 24 * 60,
  maxActiveBookingsPerPhone: 3,
};
