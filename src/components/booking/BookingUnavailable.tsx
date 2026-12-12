import { MapPin } from 'lucide-react';
import type { Model } from '@bookingapp/shared-types';
import { contactChannels } from '@/lib/contact';
import { ContactActions } from '@/components/public/ContactActions';

interface BookingUnavailableProps {
  tenant: Model.Tenant;
  /** Poziom nagłówka zależny od miejsca na stronie. */
  headingLevel?: 'h2' | 'h3';
}

/**
 * Koniec ścieżki rezerwacji do czasu funkcji `createBooking` (F1): spokojna
 * informacja i kontakt do salonu — tylko te kanały, które salon podał.
 * Przeglądarka niczego tu nie zapisuje.
 */
export function BookingUnavailable({ tenant, headingLevel = 'h2' }: BookingUnavailableProps) {
  const { hasDirectContact, address } = contactChannels(tenant.contact);
  const Heading = headingLevel;

  return (
    <div
      role="status"
      className="rounded-card border border-line bg-soft p-card"
      data-testid="booking-unavailable"
    >
      <Heading className="type-item-title text-ink">
        Rezerwacja online jest chwilowo niedostępna
      </Heading>
      <p className="mt-1 type-support text-muted">
        {hasDirectContact
          ? 'Właśnie ją przygotowujemy. Do tego czasu umów się bezpośrednio — chętnie dobierzemy termin.'
          : 'Właśnie ją przygotowujemy. Do tego czasu zapraszamy do umówienia się osobiście.'}
      </p>

      {hasDirectContact && (
        <div className="mt-4">
          <ContactActions tenant={tenant} emphasis="primary" />
        </div>
      )}

      {address && (
        <p className="mt-4 flex items-start gap-2 type-support text-muted">
          <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {address}
        </p>
      )}
    </div>
  );
}
