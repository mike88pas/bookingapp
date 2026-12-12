import type { Model } from '@bookingapp/shared-types';
import { useAvailability } from '@/hooks/useAvailability';
import {
  formatDateLong,
  formatRanges,
  hasAnyHours,
  summarizeWeek,
} from '@/lib/schedule';

interface StaffHoursProps {
  tenant: Model.Tenant;
  person: Model.Staff;
  /** Pokaż imię nad godzinami (gdy na ekranie jest kilka osób). */
  showName?: boolean;
}

/** Ile najbliższych wyjątków (dni wolnych, innych godzin) pokazujemy. */
const MAX_EXCEPTIONS = 5;

/**
 * Godziny pracy osoby z dokumentu `availability/weekly` i najbliższe wyjątki.
 * To godziny PRACY, nie wolne terminy — tych bez silnika terminów nie pokazujemy.
 */
export function StaffHours({ tenant, person, showName = false }: StaffHoursProps) {
  const { weekly, exceptions, loading, error } = useAvailability(
    tenant.id,
    person.id,
    tenant.timezone
  );

  return (
    <div>
      {showName && (
        <h3 className="type-item-title text-ink">{person.displayName}</h3>
      )}
      {loading ? (
        <p role="status" className="type-support text-muted">
          Wczytujemy godziny…
        </p>
      ) : error ? (
        <p role="alert" className="type-support text-danger">
          {error} Odśwież stronę, żeby spróbować ponownie.
        </p>
      ) : !hasAnyHours(weekly?.days) ? (
        <p className="type-support text-muted">Godziny przyjęć nie zostały jeszcze podane.</p>
      ) : (
        <>
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 type-body type-numeric">
            {summarizeWeek(weekly?.days).map((row) => (
              <div key={row.days} className="contents">
                <dt className="text-muted">{row.days}</dt>
                <dd className="text-ink">{row.hours ?? 'nie przyjmuje'}</dd>
              </div>
            ))}
          </dl>
          {exceptions.length > 0 && (
            <ul className="mt-2 space-y-1 type-support type-numeric text-muted">
              {exceptions.slice(0, MAX_EXCEPTIONS).map((ex) => (
                <li key={ex.date}>
                  {formatDateLong(ex.date)}:{' '}
                  {ex.type === 'custom' && ex.ranges && ex.ranges.length > 0
                    ? `wyjątkowo ${formatRanges(ex.ranges)}`
                    : 'dzień wolny'}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
