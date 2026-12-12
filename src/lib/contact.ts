import type { Model } from '@bookingapp/shared-types';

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
