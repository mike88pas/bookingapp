import type { Model } from '@bookingapp/shared-types';
import { Clock, Phone, Scissors, User } from 'lucide-react';
import { formatDateLong, formatMinuteOfDay } from '@/lib/schedule';

interface BookingCardProps {
  booking: Model.Booking;
  /** Pokaż, do kogo jest wizyta (widok całego salonu). */
  showStaff?: boolean;
}

const STATUS_LABELS: Record<Model.BookingStatus, string> = {
  confirmed: 'Potwierdzona',
  cancelled: 'Odwołana',
  completed: 'Zakończona',
  no_show: 'Nieobecność',
};

/** Karta wizyty w panelu. Tylko odczyt — zmiany wizyt pójdą przez funkcje serwera. */
export function BookingCard({ booking, showStaff = false }: BookingCardProps) {
  return (
    <article className="rounded-card border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm text-muted">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {formatDateLong(booking.date)},{' '}
              <span className="font-medium text-ink">
                {formatMinuteOfDay(booking.startMin)}–{formatMinuteOfDay(booking.endMin)}
              </span>
            </span>
          </div>
          <h3 className="mt-1 font-semibold text-ink">
            {booking.serviceName}
            {booking.variantLabel && (
              <span className="font-normal text-muted"> · {booking.variantLabel}</span>
            )}
          </h3>
        </div>
        <span className="shrink-0 rounded-pill bg-soft px-2.5 py-1 text-xs font-medium text-ink">
          {STATUS_LABELS[booking.status] ?? booking.status}
        </span>
      </div>

      <div className="mt-3 space-y-1 text-sm text-ink">
        <div className="flex items-center gap-2">
          <User className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          {booking.clientName}
        </div>
        {booking.clientPhone && (
          <a
            href={`tel:${booking.clientPhone}`}
            className="flex min-h-11 items-center gap-2 underline underline-offset-2"
          >
            <Phone className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
            {booking.clientPhone}
          </a>
        )}
        {showStaff && (
          <div className="flex items-center gap-2 text-muted">
            <Scissors className="h-4 w-4 shrink-0" aria-hidden="true" />
            Przyjmuje: {booking.staffName}
          </div>
        )}
        {booking.clientNote && (
          <p className="text-muted">Wiadomość od klientki: {booking.clientNote}</p>
        )}
        {booking.staffNote && <p className="text-muted">Notatka: {booking.staffNote}</p>}
      </div>
    </article>
  );
}
