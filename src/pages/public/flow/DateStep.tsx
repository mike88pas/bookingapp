import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  FLOW_STEP_HEADINGS,
  buildFlowSearch,
  formatTimeParam,
  type RawFlowChoice,
} from '@/lib/bookingFlow';
import { formatDuration, variantDurationMin } from '@/lib/services';
import {
  firstAvailableDay,
  groupSlots,
  timezonesDiffer,
  weekEndOf,
  weekStartOf,
} from '@/lib/slotCalendar';
import {
  formatDateFull,
  formatSlotRange,
  formatSlotShort,
  freeHoursAnnouncement,
  weekTitle,
} from '@/lib/slotLabels';
import { addDays } from '@bookingapp/booking-core';
import { contactChannels } from '@/lib/contact';
import { IN_APP_STATE } from '@/hooks/useSiteLinks';
import { useSlotCalendar } from '@/hooks/useSlotCalendar';
import { StepLayout } from '@/components/flow/StepLayout';
import { DayStrip } from '@/components/flow/DayStrip';
import { TimeGrid, TimeGridSkeleton } from '@/components/flow/TimeGrid';
import { ContactActions } from '@/components/public/ContactActions';
import {
  compactSecondaryButton,
  primaryButton,
  secondaryButton,
} from '@/components/ui/styles';
import type { Model } from '@bookingapp/shared-types';
import type { StepScreenProps } from './flowContext';
import { useStepNavigation } from './useStepNavigation';

/** Twarda spacja przed „·": separator nie zostaje sam na końcu linii. */
const SEPARATOR = ' · ';

/** Strefa przeglądarki — wyłącznie do podpowiedzi o czasie salonu. */
function browserTimezone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/**
 * Spokojny komunikat z kontaktem do salonu (brak terminów, usługa nie do
 * rezerwacji). `children` to zdanie dla salonu, który podał telefon, e-mail
 * albo Instagram; bez takich kanałów nie obiecujemy „napisz albo zadzwoń".
 */
function ContactNotice({
  tenant,
  title,
  headingId,
  children,
}: {
  tenant: Model.Tenant;
  title: string;
  headingId?: string;
  children: string;
}) {
  const { hasDirectContact } = contactChannels(tenant.contact);
  return (
    <div role="status" className="rounded-card border border-line bg-soft p-card">
      <h2 id={headingId} className="type-item-title text-ink">
        {title}
      </h2>
      <p className="mt-1 type-support text-muted">
        {hasDirectContact ? children : 'Zapraszamy do umówienia się osobiście.'}
      </p>
      {hasDirectContact && (
        <div className="mt-4">
          <ContactActions tenant={tenant} />
        </div>
      )}
    </div>
  );
}

/**
 * Krok „Wybierz termin": pasek tygodnia i siatka godzin na prawdziwych danych.
 *
 * Wolne godziny liczy wyłącznie `packages/booking-core` (przez
 * `lib/slotCalendar`) na publicznych dokumentach dni, w strefie salonu —
 * godziny na ekranie to minuty startu z silnika, nie `Date` przeglądarki.
 * Stuknięcie dnia albo godziny tylko zaznacza i zapisuje `data` i `godzina`
 * w adresie (wpis historii jest zastępowany); dalej prowadzi „Dalej" w dolnym
 * pasku, który pojawia się po wyborze godziny.
 */
export function DateStep({
  tenant,
  service,
  performers,
  steps,
  selection,
  choice,
}: StepScreenProps) {
  const nav = useStepNavigation(service.id, steps, 'termin');
  const navigate = useNavigate();
  const location = useLocation();
  const heading = FLOW_STEP_HEADINGS.termin;
  const { variant, staff } = selection;

  const calendar = useSlotCalendar({
    tenant,
    service,
    variant,
    people: staff?.kind === 'person' ? [staff.person] : performers,
  });
  const { nearest, loadWeek } = calendar;

  /** Tydzień wybrany strzałkami albo skrótem; `null` = wynika z adresu lub najbliższego terminu. */
  const [weekOverride, setWeekOverride] = useState<string | null>(null);

  const usable = calendar.phase !== 'unbookable';
  // Data z adresu wyznacza tydzień tylko wtedy, gdy leży w zakresie rezerwacji.
  const urlDate =
    usable &&
    selection.date !== null &&
    selection.date >= calendar.today &&
    selection.date <= calendar.lastDate
      ? selection.date
      : null;
  const positioned = weekOverride !== null || urlDate !== null;
  const visibleWeek = !usable
    ? null
    : (weekOverride ??
      (urlDate ? weekStartOf(urlDate) : null) ??
      (nearest.status === 'found' ? weekStartOf(nearest.date) : calendar.firstWeek));

  useEffect(() => {
    if (visibleWeek !== null) loadWeek(visibleWeek);
  }, [visibleWeek, loadWeek]);

  const week = visibleWeek !== null ? calendar.week(visibleWeek) : null;
  const durationMin = variant ? variantDurationMin(variant) : 0;

  // Wejście bez daty w adresie: czekamy na najbliższy termin, żeby nie pokazać
  // na chwilę pustego bieżącego tygodnia.
  const settling = !positioned && nearest.status === 'searching';
  const failed =
    calendar.phase === 'error' ||
    week?.status === 'error' ||
    (!positioned && nearest.status === 'error');
  const ready = !failed && !settling && calendar.phase === 'ready' && week?.status === 'ready';

  // Zaznaczony dzień: data z adresu, jeśli ma wolne godziny; inaczej pierwszy
  // dzień tygodnia z wolnym terminem.
  const selectedDay =
    ready && week
      ? (week.days.find((day) => day.date === urlDate && day.status === 'available') ??
        firstAvailableDay(week.days))
      : null;
  const selectedStartMin =
    selectedDay !== null &&
    selection.startMin !== null &&
    selectedDay.date === selection.date &&
    selectedDay.slots.includes(selection.startMin)
      ? selection.startMin
      : null;
  // Godzina z adresu, której już nie ma wśród wolnych.
  const slotTaken = ready && selection.startMin !== null && selectedStartMin === null;

  const replaceChoice = (next: RawFlowChoice) =>
    navigate(
      { pathname: location.pathname, search: buildFlowSearch(next) },
      { replace: true, state: location.state }
    );

  const showWeek = (weekStart: string) => {
    setWeekOverride(weekStart);
    if (choice.date !== null || choice.time !== null) {
      replaceChoice({ ...choice, date: null, time: null });
    }
  };

  const showNearestDay = () => {
    if (nearest.status !== 'found') return;
    setWeekOverride(weekStartOf(nearest.date));
    replaceChoice({ ...choice, date: nearest.date, time: null });
  };

  const pickNearest = () => {
    if (nearest.status !== 'found') return;
    setWeekOverride(weekStartOf(nearest.date));
    replaceChoice({
      ...choice,
      date: nearest.date,
      time: formatTimeParam(nearest.startMin),
    });
  };

  const nearestIsSelected =
    nearest.status === 'found' &&
    selectedDay?.date === nearest.date &&
    selectedStartMin === nearest.startMin;

  const showZoneNote =
    usable &&
    timezonesDiffer(
      browserTimezone(),
      tenant.timezone,
      calendar.now,
      tenant.bookingLimits.horizonDays
    );

  const summary = [
    steps.includes('wariant') && variant ? variant.label : null,
    staff ? (staff.kind === 'any' ? 'dowolna osoba' : staff.person.displayName) : null,
  ].filter((part): part is string => part !== null);

  const bottomBar =
    selectedDay !== null && selectedStartMin !== null
      ? {
          label: 'Wybrany termin',
          content: (
            <>
              <p aria-live="polite" className="type-body type-numeric font-medium text-ink">
                {formatSlotRange(selectedDay.date, selectedStartMin, durationMin)}
              </p>
              <Link
                to={nav.nextHref(choice)}
                state={IN_APP_STATE}
                className={`${primaryButton} mt-2`}
              >
                Dalej
              </Link>
            </>
          ),
        }
      : undefined;

  return (
    <StepLayout
      heading={heading}
      title={`${heading} — ${service.name}`}
      backTo={nav.backTo(choice)}
      indicator={{ steps, current: 'termin' }}
      context={service.name}
      bottomBar={bottomBar}
    >
      {summary.length > 0 && (
        <p className="-mt-3 type-support text-muted" data-testid="date-step-summary">
          {summary.join(SEPARATOR)}
        </p>
      )}

      {!usable || week === null || visibleWeek === null ? (
        <div className="mt-5">
          <ContactNotice tenant={tenant} title="Tej usługi nie umówimy teraz online">
            Skontaktuj się z nami — dobierzemy termin bezpośrednio.
          </ContactNotice>
        </div>
      ) : (
        <div className="mt-5" data-testid="date-step-slot">
          {nearest.status === 'found' && !nearestIsSelected && (
            <div
              className="mb-4 flex items-center justify-between gap-3 rounded-card border border-line bg-surface py-2 pr-2 pl-card shadow-card"
              data-testid="nearest-slot"
            >
              <p className="min-w-0 type-support text-muted">
                Najbliższy wolny termin:{' '}
                <span className="block type-body type-numeric font-medium text-ink">
                  {formatSlotShort(nearest.date, nearest.startMin)}
                </span>
              </p>
              <button type="button" onClick={pickNearest} className={compactSecondaryButton}>
                Wybierz
              </button>
            </div>
          )}

          <DayStrip
            title={weekTitle(visibleWeek, weekEndOf(visibleWeek))}
            days={week.days}
            selectedDate={selectedDay?.date ?? null}
            onSelect={(date) => replaceChoice({ ...choice, date, time: null })}
            onPrevWeek={
              visibleWeek > calendar.firstWeek ? () => showWeek(addDays(visibleWeek, -7)) : null
            }
            onNextWeek={
              visibleWeek < calendar.lastWeek ? () => showWeek(addDays(visibleWeek, 7)) : null
            }
          />

          {showZoneNote && (
            <p className="mt-3 type-support text-muted" data-testid="zone-note">
              Godziny podajemy według czasu salonu.
            </p>
          )}

          <section aria-labelledby="termin-godziny" className="mt-6">
            {failed ? (
              <div role="alert" className="rounded-card border border-line bg-soft p-card">
                <h2 id="termin-godziny" className="type-item-title text-ink">
                  Nie udało się wczytać terminów
                </h2>
                <p className="mt-1 type-support text-muted">
                  Sprawdź połączenie z internetem i spróbuj jeszcze raz.
                </p>
                <button
                  type="button"
                  onClick={calendar.retry}
                  className={`${secondaryButton} mt-4`}
                >
                  Spróbuj ponownie
                </button>
              </div>
            ) : !ready ? (
              <>
                <h2 id="termin-godziny" className="sr-only">
                  Godziny
                </h2>
                <TimeGridSkeleton />
              </>
            ) : selectedDay ? (
              <>
                <h2 id="termin-godziny" className="type-section-title text-ink">
                  {formatDateFull(selectedDay.date)}
                </h2>
                <p className="mt-1 type-body type-numeric text-muted">
                  {/* „1 godz." kończy się kropką skrótu — drugiej nie dokładamy. */}
                  Wizyta potrwa {formatDuration(durationMin).replace(/\.$/, '')}.
                </p>
                {slotTaken && (
                  <p
                    role="alert"
                    className="mt-3 rounded-control border border-danger bg-danger-soft px-3 py-2 type-body text-ink"
                    data-testid="slot-taken"
                  >
                    Ta godzina właśnie została zajęta. Wybierz inną.
                  </p>
                )}
                <div className="mt-4">
                  <TimeGrid
                    groups={groupSlots(selectedDay.slots)}
                    selectedStartMin={selectedStartMin}
                    onSelect={(startMin) =>
                      replaceChoice({
                        ...choice,
                        date: selectedDay.date,
                        time: formatTimeParam(startMin),
                      })
                    }
                  />
                </div>
                <p role="status" className="sr-only" data-testid="slots-announcement">
                  {freeHoursAnnouncement(selectedDay.slots.length, selectedDay.date)}
                </p>
              </>
            ) : nearest.status === 'none' ? (
              <ContactNotice
                tenant={tenant}
                title="Nie mamy teraz wolnych terminów online"
                headingId="termin-godziny"
              >
                Napisz albo zadzwoń — poszukamy terminu razem.
              </ContactNotice>
            ) : (
              <div role="status" className="rounded-card border border-line bg-soft p-card">
                <h2 id="termin-godziny" className="type-item-title text-ink">
                  W tym tygodniu nie ma wolnych terminów
                </h2>
                {slotTaken && (
                  <p role="alert" className="mt-1 type-support text-ink" data-testid="slot-taken">
                    Ta godzina właśnie została zajęta.
                  </p>
                )}
                {nearest.status === 'found' && (
                  <button
                    type="button"
                    onClick={showNearestDay}
                    className={`${secondaryButton} mt-4`}
                  >
                    Pokaż najbliższy wolny termin
                  </button>
                )}
                {nearest.status === 'searching' && (
                  <p className="mt-1 type-support text-muted">Szukam najbliższego terminu…</p>
                )}
                {nearest.status === 'error' && (
                  <button
                    type="button"
                    onClick={calendar.retry}
                    className={`${secondaryButton} mt-4`}
                  >
                    Spróbuj ponownie
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </StepLayout>
  );
}
