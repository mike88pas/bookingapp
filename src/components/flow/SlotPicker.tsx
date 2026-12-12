import { useEffect, useRef, useState, type ReactNode } from 'react';
import { addDays } from '@bookingapp/booking-core';
import type { Model } from '@bookingapp/shared-types';
import { contactChannels, contactWay } from '@/lib/contact';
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
  formatSlotShort,
  freeHoursAnnouncement,
  weekTitle,
} from '@/lib/slotLabels';
import { useSlotCalendar } from '@/hooks/useSlotCalendar';
import { ContactActions } from '@/components/public/ContactActions';
import { compactSecondaryButton, secondaryButton } from '@/components/ui/styles';
import { BottomBar } from './BottomBar';
import { DayStrip } from './DayStrip';
import { TimeGrid, TimeGridSkeleton } from './TimeGrid';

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
export function ContactNotice({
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

export interface PickedSlot {
  date: Model.DateString;
  startMin: number;
  /** Czas wizyty bez buforu po wizycie. */
  durationMin: number;
  /** Chwila bieżąca kalendarza (ms od epoki) — do porównań z terminami. */
  now: number;
}

interface SlotPickerProps {
  tenant: Model.Tenant;
  service: Model.Service;
  variant: Model.ServiceVariant;
  /** Jedna osoba = wybrana; kilka = „dowolna osoba". */
  people: Model.Staff[];
  /** Wybór z adresu: dzień i minuta startu w strefie salonu. */
  date: Model.DateString | null;
  startMin: number | null;
  /** Zapisuje wybór w adresie (zastępując wpis historii). */
  onChoose: (date: Model.DateString | null, startMin: number | null) => void;
  /** Komunikat po konflikcie terminu przy wysyłce; dostaje fokus po wejściu. */
  notice?: ReactNode;
  /** Treść nad paskiem dni, np. „Obecny termin: …" przy zmianie terminu. */
  intro?: ReactNode;
  /** Zmiana terminu: id wizyty, której własna zajętość nie blokuje godzin. */
  ignoreRef?: string;
  /** Zmiana terminu: obecny termin wizyty — nie jest proponowany. */
  hiddenSlot?: { date: Model.DateString; startMin: number };
  /** Nazwa dolnego paska dla czytnika ekranu. */
  barLabel: string;
  /** Zawartość dolnego paska dla wybranej godziny (linia z terminem i główna akcja). */
  bar: (slot: PickedSlot) => ReactNode;
}

/**
 * Wybór dnia i godziny: pasek tygodnia i siatka godzin na prawdziwych danych.
 * Używany w kroku terminu rezerwacji i przy zmianie terminu wizyty.
 *
 * Wolne godziny liczy wyłącznie `packages/booking-core` (przez
 * `lib/slotCalendar`) na publicznych dokumentach dni, w strefie salonu —
 * godziny na ekranie to minuty startu z silnika, nie `Date` przeglądarki.
 * Stuknięcie dnia albo godziny tylko zaznacza i oddaje wybór przez `onChoose`;
 * dalej prowadzi akcja w dolnym pasku, który pojawia się po wyborze godziny.
 */
export function SlotPicker({
  tenant,
  service,
  variant,
  people,
  date,
  startMin,
  onChoose,
  notice,
  intro,
  ignoreRef,
  hiddenSlot,
  barLabel,
  bar,
}: SlotPickerProps) {
  const calendar = useSlotCalendar({ tenant, service, variant, people, ignoreRef, hiddenSlot });
  const { nearest, loadWeek } = calendar;

  /** Tydzień wybrany strzałkami albo skrótem; `null` = wynika z adresu lub najbliższego terminu. */
  const [weekOverride, setWeekOverride] = useState<string | null>(null);

  // Po konflikcie terminu fokus idzie na komunikat.
  const noticeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  const usable = calendar.phase !== 'unbookable';
  // Data z adresu wyznacza tydzień tylko wtedy, gdy leży w zakresie rezerwacji.
  const urlDate =
    usable && date !== null && date >= calendar.today && date <= calendar.lastDate ? date : null;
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
  const durationMin = variantDurationMin(variant);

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
    startMin !== null &&
    selectedDay.date === date &&
    selectedDay.slots.includes(startMin)
      ? startMin
      : null;
  // Godzina z adresu, której już nie ma wśród wolnych.
  const slotTaken = ready && startMin !== null && selectedStartMin === null;

  const showWeek = (weekStart: string) => {
    setWeekOverride(weekStart);
    if (date !== null || startMin !== null) onChoose(null, null);
  };

  const showNearestDay = () => {
    if (nearest.status !== 'found') return;
    setWeekOverride(weekStartOf(nearest.date));
    onChoose(nearest.date, null);
  };

  const pickNearest = () => {
    if (nearest.status !== 'found') return;
    setWeekOverride(weekStartOf(nearest.date));
    onChoose(nearest.date, nearest.startMin);
  };

  // Skrót pokazujemy tylko wtedy, gdy klientka patrzy na inny dzień niż dzień
  // najbliższego terminu — po wejściu (zaznaczony właśnie ten dzień) karty nie
  // ma, więc układ nie skacze po wczytaniu.
  const showNearestCard =
    nearest.status === 'found' && selectedDay !== null && selectedDay.date !== nearest.date;

  const showZoneNote =
    usable &&
    timezonesDiffer(
      browserTimezone(),
      tenant.timezone,
      calendar.now,
      tenant.bookingLimits.horizonDays
    );

  const noticeBox = notice ? (
    <div
      ref={noticeRef}
      tabIndex={-1}
      role="alert"
      className="mb-4 rounded-control border border-danger bg-danger-soft px-3 py-2 type-body text-ink"
      data-testid="slot-notice"
    >
      {notice}
    </div>
  ) : null;

  if (!usable || week === null || visibleWeek === null) {
    return (
      <div className="mt-5">
        {noticeBox}
        <ContactNotice tenant={tenant} title="Tej usługi nie umówimy teraz online">
          Skontaktuj się z nami — dobierzemy termin bezpośrednio.
        </ContactNotice>
      </div>
    );
  }

  return (
    <div className="mt-5" data-testid="date-step-slot">
      {noticeBox}
      {intro}

      {showNearestCard && nearest.status === 'found' && (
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
        onSelect={(day) => onChoose(day, null)}
        onPrevWeek={
          visibleWeek > calendar.firstWeek ? () => showWeek(addDays(visibleWeek, -7)) : null
        }
        onNextWeek={
          visibleWeek < calendar.lastWeek ? () => showWeek(addDays(visibleWeek, 7)) : null
        }
      />

      {showZoneNote && (
        <p className="mt-3 type-support text-muted" data-testid="zone-note">
          {tenant.timezone === 'Europe/Warsaw'
            ? 'Godziny według czasu w Polsce.'
            : 'Godziny podajemy według czasu salonu.'}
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
            <button type="button" onClick={calendar.retry} className={`${secondaryButton} mt-4`}>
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
            <h2 id="termin-godziny" className="type-date text-ink">
              {formatDateFull(selectedDay.date)}
            </h2>
            <p className="mt-1 type-body type-numeric text-muted">
              {/* „1 godz." kończy się kropką skrótu — drugiej nie dokładamy. */}
              Wizyta potrwa około {formatDuration(durationMin).replace(/\.$/, '')}.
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
                onSelect={(minute) => onChoose(selectedDay.date, minute)}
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
            {contactWay(tenant.contact) === 'phone'
              ? 'Napisz albo zadzwoń — poszukamy terminu razem.'
              : 'Napisz do nas — poszukamy terminu razem.'}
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
              <>
                <p className="mt-1 type-body type-numeric text-ink" data-testid="nearest-line">
                  Najbliższy: {formatSlotShort(nearest.date, nearest.startMin)}
                </p>
                <button type="button" onClick={showNearestDay} className={`${secondaryButton} mt-4`}>
                  Pokaż najbliższy wolny termin
                </button>
              </>
            )}
            {nearest.status === 'searching' && (
              <p className="mt-1 type-support text-muted">Szukamy najbliższego terminu…</p>
            )}
            {nearest.status === 'error' && (
              <button type="button" onClick={calendar.retry} className={`${secondaryButton} mt-4`}>
                Spróbuj ponownie
              </button>
            )}
          </div>
        )}
      </section>

      {selectedDay !== null && selectedStartMin !== null && (
        <BottomBar label={barLabel}>
          {bar({
            date: selectedDay.date,
            startMin: selectedStartMin,
            durationMin,
            now: calendar.now,
          })}
        </BottomBar>
      )}
    </div>
  );
}
