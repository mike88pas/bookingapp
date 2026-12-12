import type { Model } from '@bookingapp/shared-types';

/**
 * Jak klientka może się skontaktować z salonem — od tego zależą zdania
 * „zadzwoń" / „napisz do nas": `phone` — salon podał telefon; `message` — jest
 * tylko e-mail albo Instagram; `none` — żadnego kanału, zostaje wizyta w salonie.
 */
export type ContactWay = 'phone' | 'message' | 'none';

export function contactWay(contact: Model.TenantContact | undefined): ContactWay {
  const channels = contactChannels(contact);
  if (channels.phone) return 'phone';
  return channels.hasDirectContact ? 'message' : 'none';
}

/** Zwykły odnośnik do map z adresem salonu (otwierany w nowej karcie). */
export function mapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

/** Publiczny kontakt salonu; puste napisy traktujemy jak brak danych. */
export function contactChannels(contact: Model.TenantContact | undefined) {
  const clean = (value: string | undefined) => {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
  };
  const phone = clean(contact?.phone);
  const email = clean(contact?.email);
  const instagram = clean(contact?.instagram)?.replace(/^@/, '') ?? null;
  const address = [clean(contact?.addressLine), clean(contact?.city)]
    .filter(Boolean)
    .join(', ');
  return {
    /** Czy salon podał jakikolwiek kanał bezpośredni (telefon, e-mail, Instagram). */
    hasDirectContact: Boolean(phone || email || instagram),
    phone,
    /** Numer do odnośnika `tel:` — bez spacji i myślników. */
    phoneHref: phone ? `tel:${phone.replace(/[^\d+]/g, '')}` : null,
    email,
    instagram,
    address: address || null,
  };
}
