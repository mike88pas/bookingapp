import { useId, useState } from 'react';
import type { Model } from '@bookingapp/shared-types';
import {
  formatDuration,
  variantDurationMin,
  variantPriceLabel,
} from '@/lib/services';
import { StaffHours } from '@/components/public/StaffHours';
import { BookingUnavailable } from './BookingUnavailable';

interface ServiceBookingPanelProps {
  tenant: Model.Tenant;
  service: Model.Service;
  /** Wszystkie aktywne osoby salonu. */
  staff: Model.Staff[];
}

const ANY_STAFF = '';

const optionClass =
  'flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface p-3 has-[:checked]:border-accent has-[:checked]:bg-soft';

/**
 * Kroki po wyborze usługi: wariant → osoba → podsumowanie. Wyboru terminu
 * jeszcze nie ma: wolne godziny policzy silnik `booking-core` (F1), a stary
 * kalendarz pokazywał terminy błędnie. Zamiast niego pokazujemy godziny pracy
 * i informację, jak umówić wizytę.
 */
export function ServiceBookingPanel({
  tenant,
  service,
  staff,
}: ServiceBookingPanelProps) {
  const groupId = useId();
  const variants = service.variants.filter((v) => variantDurationMin(v) > 0);
  const performers = staff.filter((p) => service.staffIds.includes(p.id));

  const [variantId, setVariantId] = useState<string>(variants[0]?.id ?? '');
  const [staffId, setStaffId] = useState<string>(
    performers.length === 1 ? performers[0].id : ANY_STAFF
  );

  const variant = variants.find((v) => v.id === variantId) ?? variants[0] ?? null;
  const person = performers.find((p) => p.id === staffId) ?? null;
  const shownStaff = person ? [person] : performers;

  return (
    <div className="space-y-5">
      {variants.length > 1 && (
        <fieldset>
          <legend className="text-sm font-semibold text-ink">Wybierz wariant</legend>
          <div className="mt-2 space-y-2">
            {variants.map((v) => (
              <label key={v.id} className={optionClass}>
                <input
                  type="radio"
                  name={`${groupId}-variant`}
                  value={v.id}
                  checked={variant?.id === v.id}
                  onChange={() => setVariantId(v.id)}
                  className="mt-1 h-4 w-4 accent-(--color-accent)"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink">{v.label}</span>
                  {v.hint && (
                    <span className="block text-sm text-muted">{v.hint}</span>
                  )}
                  <span className="block text-sm text-muted">
                    {formatDuration(variantDurationMin(v))} · {variantPriceLabel(v)}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {performers.length > 1 && (
        <fieldset>
          <legend className="text-sm font-semibold text-ink">Do kogo?</legend>
          <div className="mt-2 space-y-2">
            <label className={optionClass}>
              <input
                type="radio"
                name={`${groupId}-staff`}
                value={ANY_STAFF}
                checked={staffId === ANY_STAFF}
                onChange={() => setStaffId(ANY_STAFF)}
                className="mt-1 h-4 w-4 accent-(--color-accent)"
              />
              <span className="text-sm font-medium text-ink">Dowolna osoba</span>
            </label>
            {performers.map((p) => (
              <label key={p.id} className={optionClass}>
                <input
                  type="radio"
                  name={`${groupId}-staff`}
                  value={p.id}
                  checked={staffId === p.id}
                  onChange={() => setStaffId(p.id)}
                  className="mt-1 h-4 w-4 accent-(--color-accent)"
                />
                <span>
                  <span className="block text-sm font-medium text-ink">
                    {p.displayName}
                  </span>
                  {p.roleLabel && (
                    <span className="block text-sm text-muted">{p.roleLabel}</span>
                  )}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <section aria-label="Podsumowanie" className="rounded-2xl border border-line p-4">
        <h4 className="text-sm font-semibold text-ink">Twój wybór</h4>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted">Usługa</dt>
          <dd className="text-ink">{service.name}</dd>
          {variant && variants.length > 1 && (
            <>
              <dt className="text-muted">Wariant</dt>
              <dd className="text-ink">{variant.label}</dd>
            </>
          )}
          {performers.length > 0 && (
            <>
              <dt className="text-muted">Osoba</dt>
              <dd className="text-ink">
                {person ? person.displayName : 'dowolna osoba'}
              </dd>
            </>
          )}
          {variant && (
            <>
              <dt className="text-muted">Czas</dt>
              <dd className="text-ink">{formatDuration(variantDurationMin(variant))}</dd>
              <dt className="text-muted">Cena</dt>
              <dd className="text-ink">{variantPriceLabel(variant)}</dd>
            </>
          )}
        </dl>
        {service.preVisitNote && (
          <p className="mt-3 text-sm text-muted">{service.preVisitNote}</p>
        )}
      </section>

      {shownStaff.length > 0 && (
        <section aria-label="Godziny przyjęć">
          <h4 className="text-sm font-semibold text-ink">Godziny przyjęć</h4>
          <div className="mt-2 space-y-3">
            {shownStaff.map((p) => (
              <StaffHours
                key={p.id}
                tenant={tenant}
                person={p}
                showName={staff.length > 1}
              />
            ))}
          </div>
        </section>
      )}

      <BookingUnavailable tenant={tenant} />
    </div>
  );
}
