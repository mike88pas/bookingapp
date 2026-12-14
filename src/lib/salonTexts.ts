import type { Model } from '@bookingapp/shared-types';

/**
 * Teksty, które zależą od salonu (zasada twarda 7: wspólne komponenty nie
 * mają treści jednego salonu na sztywno). Klucz to id dokumentu salonu.
 *
 * TODO: przenieść do dokumentu salonu (`Tenant`), gdy model dostanie pola na
 * teksty — do tego czasu konfiguracja żyje tutaj.
 */
export interface SalonTexts {
  /** Przykład pod polem „Wiadomość dla salonu"; `null` = bez przykładu. */
  noteExample: string | null;
  /** Zdanie pod nagłówkiem „Wizyta odwołana", gdy odwołała klientka. */
  cancelThanks: string;
  /**
   * Jak się płaci (podsumowanie przed wysłaniem, „Dobrze wiedzieć"). `null` =
   * samo „płatność w salonie" przy cenie. Nie pokazujemy przy usłudze bezpłatnej.
   */
  paymentNote: string | null;
  /** Co się dzieje przy spóźnieniu („Dobrze wiedzieć"); `null` = bez zdania. */
  lateNote: string | null;
  /** Dojazd i parkowanie („Dobrze wiedzieć"); `null` = bez zdania. */
  arrivalNote: string | null;
  /** Objaśnienie cen „od" w katalogu usług; `null` = bez objaśnienia. */
  priceFromNote: string | null;
}

const DEFAULT_TEXTS: SalonTexts = {
  noteExample: null,
  // Forma bez rodzaju gramatycznego — nie wiemy, kto rezerwuje.
  cancelThanks: 'Dziękujemy za informację.',
  paymentNote: null,
  lateNote: null,
  arrivalNote: null,
  priceFromNote: null,
};

const SALON_TEXTS: Record<string, Partial<SalonTexts>> = {
  'atelier-nouve': {
    // Salon nie łączy usług w jednej rezerwacji — dodatki zgłasza się notatką.
    noteExample: 'Np. chcę dodatkowo Olaplex, K18, masaż głowy albo saunę ozonową.',
    cancelThanks: 'Dziękujemy, że dałaś znać.',
    paymentNote: 'Płatność w salonie: gotówką albo BLIK-iem. Bez przedpłat.',
    lateNote: 'Jeśli spóźnisz się więcej niż 10 minut, wizyta może się nie odbyć.',
    arrivalNote: 'Najwygodniej zaparkować na parkingu przy ul. Legionów.',
    // Ceny „od" mają też usługi stylistki, nie tylko fryzjerskie. Twarde spacje
    // trzymają „a u" i „w" przy następnym słowie.
    priceFromNote:
      'Cena „od” zależy od długości i gęstości włosów, a\u00A0u\u00A0stylistki — od zakresu usługi. Ostateczną kwotę podamy w\u00A0salonie.',
  },
};

export function salonTexts(tenant: Pick<Model.Tenant, 'id'>): SalonTexts {
  return { ...DEFAULT_TEXTS, ...SALON_TEXTS[tenant.id] };
}

/**
 * Zdania bloku „Dobrze wiedzieć" na ekranie wizyty: płatność (pomijana przy
 * usłudze bezpłatnej), spóźnienie, dojazd. Pusta lista = bloku nie ma.
 */
export function goodToKnow(
  texts: Pick<SalonTexts, 'paymentNote' | 'lateNote' | 'arrivalNote'>,
  price: Pick<Model.ServiceVariant, 'priceGr'>
): string[] {
  return [price.priceGr === 0 ? null : texts.paymentNote, texts.lateNote, texts.arrivalNote].filter(
    (line): line is string => line !== null && line.trim() !== ''
  );
}
