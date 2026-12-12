import { AtSign, Mail, MapPin, Phone } from 'lucide-react';
import type { Model } from '@bookingapp/shared-types';
import { contactChannels } from '@/lib/contact';

const actionClass =
  'flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-center font-medium';

/**
 * Koniec ścieżki rezerwacji do czasu funkcji `createBooking` (F1): spokojna
 * informacja i kontakt do salonu — tylko te kanały, które salon podał.
 * Przeglądarka niczego tu nie zapisuje.
 */
export function BookingUnavailable({ tenant }: { tenant: Model.Tenant }) {
  const { phone, phoneHref, email, instagram, address } = contactChannels(
    tenant.contact
  );
  const hasDirectContact = Boolean(phone || email || instagram);

  return (
    <div
      role="status"
      className="rounded-2xl border border-line bg-soft p-4"
      data-testid="booking-unavailable"
    >
      <h4 className="font-semibold text-ink">
        Rezerwacja online jest chwilowo niedostępna
      </h4>
      <p className="mt-1 text-sm text-muted">
        {hasDirectContact
          ? 'Właśnie ją przygotowujemy. Do tego czasu umów się bezpośrednio — chętnie dobierzemy termin.'
          : 'Właśnie ją przygotowujemy. Do tego czasu zapraszamy do umówienia się osobiście.'}
      </p>

      {hasDirectContact && (
        <div className="mt-3 space-y-2">
          {phone && phoneHref && (
            <a
              href={phoneHref}
              className={`${actionClass} bg-accent text-on-accent hover:bg-accent-hover`}
            >
              <Phone className="h-4 w-4" aria-hidden="true" />
              Zadzwoń: {phone}
            </a>
          )}
          {instagram && (
            <a
              href={`https://www.instagram.com/${encodeURIComponent(instagram)}/`}
              target="_blank"
              rel="noopener noreferrer"
              className={`${actionClass} border border-line-strong bg-surface text-ink hover:bg-soft`}
            >
              <AtSign className="h-4 w-4" aria-hidden="true" />
              Napisz na Instagramie: @{instagram}
            </a>
          )}
          {email && (
            <a
              href={`mailto:${email}`}
              className={`${actionClass} border border-line-strong bg-surface text-ink hover:bg-soft`}
            >
              <Mail className="h-4 w-4" aria-hidden="true" />
              {email}
            </a>
          )}
        </div>
      )}

      {address && (
        <p className="mt-3 flex items-start gap-2 text-sm text-muted">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {address}
        </p>
      )}
    </div>
  );
}
