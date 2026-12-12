import type { Model } from '@bookingapp/shared-types';

/**
 * Teksty, które zależą od salonu (zasada twarda 7: wspólne komponenty nie
 * mają treści jednego salonu na sztywno). Klucz to id dokumentu salonu.
 *
 * TODO: przenieść do dokumentu salonu (`Tenant`), gdy model dostanie pola na
 * teksty — do tego czasu konfiguracja żyje tutaj.
 */
interface SalonTexts {
  /** Przykład pod polem „Wiadomość dla salonu"; `null` = bez przykładu. */
  noteExample: string | null;
  /** Zdanie pod nagłówkiem „Wizyta odwołana", gdy odwołała klientka. */
  cancelThanks: string;
}

const DEFAULT_TEXTS: SalonTexts = {
  noteExample: null,
  // Forma bez rodzaju gramatycznego — nie wiemy, kto rezerwuje.
  cancelThanks: 'Dziękujemy za informację.',
};

const SALON_TEXTS: Record<string, Partial<SalonTexts>> = {
  'atelier-nouve': {
    noteExample: 'Np. przyniosę zdjęcie fryzury.',
    cancelThanks: 'Dziękujemy, że dałaś znać.',
  },
};

export function salonTexts(tenant: Pick<Model.Tenant, 'id'>): SalonTexts {
  return { ...DEFAULT_TEXTS, ...SALON_TEXTS[tenant.id] };
}
