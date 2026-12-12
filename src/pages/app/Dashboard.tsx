import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Model } from '@bookingapp/shared-types';
import { useAuth } from '@/hooks/useAuth';
import { useBookings } from '@/hooks/useBookings';
import { useAsyncData } from '@/hooks/useAsyncData';
import { db } from '@/lib/firebase';
import { fetchStaff, fetchTenantById } from '@/lib/tenantData';
import { todayInTimeZone } from '@/lib/schedule';
import { BookingCard } from '@/components/dashboard/BookingCard';
import { AvailabilityManager } from '@/components/availability/AvailabilityManager';
import { LoadingSpinner } from '@/components/guards/LoadingSpinner';

const ROLE_LABELS: Record<Model.StaffRole, string> = {
  owner: 'właścicielka / właściciel salonu',
  staff: 'personel',
};

type Tab = 'bookings' | 'hours';

const tabClass = (active: boolean) =>
  `min-h-11 flex-1 rounded-control px-4 font-medium ${
    active
      ? 'bg-action text-on-action'
      : 'border border-line-strong bg-surface text-ink hover:bg-soft'
  }`;

/**
 * Panel personelu w wersji przejściowej (pełna agenda to F2): nadchodzące
 * wizyty salonu (tylko odczyt) i godziny pracy. Salon i rola pochodzą
 * z custom claims konta — `StaffRoute` gwarantuje, że tu są.
 */
export function Dashboard() {
  const { user, role, tenantId, staffId, logout } = useAuth();
  const [tab, setTab] = useState<Tab>('bookings');
  const [onlyMine, setOnlyMine] = useState(true);
  const [hoursStaffId, setHoursStaffId] = useState<string | null>(staffId);

  const load = useCallback(async () => {
    if (!tenantId) return null;
    const [tenant, staff] = await Promise.all([
      fetchTenantById(db, tenantId),
      fetchStaff(db, tenantId),
    ]);
    if (!tenant) return null;
    // „Dziś" liczymy w strefie salonu, nie przeglądarki.
    return { tenant, staff, today: todayInTimeZone(tenant.timezone) };
  }, [tenantId]);
  const salon = useAsyncData(tenantId, load);

  const { bookings, loading, error } = useBookings(
    tenantId,
    salon.data?.today ?? null
  );

  if (salon.loading) return <LoadingSpinner />;

  if (!salon.data || !tenantId || !role) {
    return (
      <main className="mx-auto max-w-2xl p-4">
        <p role="alert" className="text-sm text-danger">
          Nie udało się wczytać danych salonu. Odśwież stronę, żeby spróbować ponownie.
        </p>
        <button
          type="button"
          onClick={logout}
          className="mt-4 min-h-11 rounded-control border border-line-strong px-4 font-medium text-ink hover:bg-soft"
        >
          Wyloguj
        </button>
      </main>
    );
  }

  const { tenant, staff } = salon.data;
  const me = staff.find((p) => p.id === staffId) ?? null;
  const filterMine = onlyMine && me !== null;
  const upcoming = bookings.filter(
    (b) => b.status === 'confirmed' && (!filterMine || b.staffId === staffId)
  );

  // Właścicielka ustawia godziny każdej osoby, personel tylko własne (reguły Firestore).
  const editableStaff = role === 'owner' ? staff : me ? [me] : [];
  const hoursPerson =
    editableStaff.find((p) => p.id === hoursStaffId) ?? editableStaff[0] ?? null;

  return (
    <div className="min-h-screen bg-page text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-2xl items-start justify-between gap-3 px-4 py-4">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-ink">{tenant.displayName}</h1>
            <p className="truncate text-sm text-muted">
              {me ? me.displayName : user?.email}
              {' · '}
              <span data-testid="panel-role" data-role={role}>
                {ROLE_LABELS[role]}
              </span>
            </p>
            <Link
              to={`/b/${tenant.slug}`}
              className="inline-flex min-h-11 items-center text-sm underline underline-offset-2"
            >
              Zobacz stronę salonu
            </Link>
          </div>
          <button
            type="button"
            onClick={logout}
            className="min-h-11 shrink-0 rounded-control border border-line-strong px-4 font-medium text-ink hover:bg-soft"
          >
            Wyloguj
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-4">
        <div role="tablist" aria-label="Panel" className="flex gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'bookings'}
            className={tabClass(tab === 'bookings')}
            onClick={() => setTab('bookings')}
          >
            Wizyty
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'hours'}
            className={tabClass(tab === 'hours')}
            onClick={() => setTab('hours')}
          >
            Godziny pracy
          </button>
        </div>

        {tab === 'bookings' ? (
          <section aria-labelledby="wizyty" className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="wizyty" className="text-lg font-semibold text-ink">
                Nadchodzące wizyty
              </h2>
              {me && staff.length > 1 && (
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={onlyMine}
                    onChange={(e) => setOnlyMine(e.target.checked)}
                    className="h-5 w-5 accent-(--color-action)"
                  />
                  Tylko moje
                </label>
              )}
            </div>

            <div className="mt-3">
              {loading ? (
                <p role="status" className="text-sm text-muted">
                  Wczytuję wizyty…
                </p>
              ) : error ? (
                <p role="alert" className="text-sm text-danger">
                  {error} Odśwież stronę, żeby spróbować ponownie.
                </p>
              ) : upcoming.length === 0 ? (
                <p className="rounded-card border border-line bg-surface p-4 text-sm text-muted">
                  Brak nadchodzących wizyt.
                </p>
              ) : (
                <div className="space-y-3">
                  {upcoming.map((b) => (
                    <BookingCard key={b.id} booking={b} showStaff={!filterMine} />
                  ))}
                </div>
              )}
            </div>
          </section>
        ) : (
          <section aria-labelledby="godziny" className="mt-6">
            <h2 id="godziny" className="text-lg font-semibold text-ink">
              Godziny pracy
            </h2>
            {hoursPerson ? (
              <div className="mt-3 space-y-4">
                {editableStaff.length > 1 && (
                  <label className="block text-sm text-ink">
                    <span className="mb-1 block font-medium">Osoba</span>
                    <select
                      value={hoursPerson.id}
                      onChange={(e) => setHoursStaffId(e.target.value)}
                      className="min-h-11 w-full rounded-control border border-line-strong bg-surface px-3 text-ink"
                    >
                      {editableStaff.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.displayName}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <AvailabilityManager tenantId={tenantId} staffId={hoursPerson.id} />
              </div>
            ) : (
              <p className="mt-3 rounded-card border border-line bg-surface p-4 text-sm text-muted">
                To konto nie ma własnego grafiku. Godziny pracy ustawia właścicielka
                salonu albo osoba, której dotyczą.
              </p>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
