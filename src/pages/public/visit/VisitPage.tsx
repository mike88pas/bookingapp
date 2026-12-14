import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { CalendarCheck, Check, MapPin } from 'lucide-react';
import type { Model } from '@bookingapp/shared-types';
import { withRetries } from '@/lib/bookingForm';
import {
  CALENDAR_FILE_NAME,
  CALENDAR_MIME,
  buildIcs,
  visitCalendarEvent,
} from '@/lib/calendarFile';
import { contactChannels, contactWay, mapsUrl } from '@/lib/contact';
import { goodToKnow, salonTexts } from '@/lib/salonTexts';
import { cancelBooking } from '@/lib/manageApi';
import {
  MANAGE_MESSAGES,
  RESCHEDULED_FLASH,
  actionFailureNotice,
  bookedToManaged,
  cancelQuestion,
  interpretManageFailure,
  isClosedPhase,
  isManageRetryable,
  linkNote,
  readBookedState,
  visitBlockedNote,
  visitChangeLine,
  visitPhase,
  visitTexts,
} from '@/lib/visit';
import { parseVisitToken, visitHash, visitPath, visitUrl } from '@/lib/visitLink';
import { useTenant } from '@/hooks/useTenant';
import { useRouteScreen } from '@/hooks/useRouteScreen';
import { IN_APP_STATE, useSiteLinks } from '@/hooks/useSiteLinks';
import { VisitSummary } from '@/components/booking/VisitSummary';
import { ContactActions } from '@/components/public/ContactActions';
import { card, primaryButton, secondaryButton } from '@/components/ui/styles';
import { useVisit } from './useVisit';
import { VisitNotFound, VisitShell, VisitSkeleton } from './VisitShell';

/** Segment trasy zmiany terminu pod adresem wizyty. */
export const RESCHEDULE_SEGMENT = 'termin';

/** Dwa działania obok siebie na 375 px, jedno pod drugim na 320 px i przy dużym tekście. */
const actionPair = 'grid gap-2 grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))]';

const dangerButton =
  'inline-flex min-h-action w-full items-center justify-center gap-2 rounded-control border border-danger bg-surface px-4 text-center type-body font-medium text-danger transition-colors duration-fast ease-standard hover:bg-danger-soft';

/** Komunikat po zmianie terminu przekazany w `location.state`. */
function readFlash(state: unknown): 'rescheduled' | null {
  return (state as { flash?: unknown } | null)?.flash === 'rescheduled' ? 'rescheduled' : null;
}

/** Wynik zmiany terminu (aktualny stan wizyty z serwera) przekazany w `location.state`. */
function readUpdatedState(state: unknown, bookingId: string): Model.ManagedBooking | null {
  const updated = (state as { updated?: Partial<Model.ManagedBooking> } | null)?.updated;
  return updated && updated.bookingId === bookingId && typeof updated.date === 'string'
    ? (updated as Model.ManagedBooking)
    : null;
}

/**
 * Ekran wizyty pod adresem `wizyta/:bookingId#t=<token>` — jeden ekran
 * w kilku stanach: tuż po rezerwacji („Wizyta umówiona"), wejście z linku
 * („Twoja wizyta"), odwołana, miniona, zły link.
 *
 * Tuż po rezerwacji pokazujemy od razu dane z odpowiedzi `createBooking`
 * (wyłącznie z odpowiedzi serwera), a w tle pobieramy aktualny stan funkcją
 * `getBooking`. Token żyje tylko we fragmencie adresu; nie trafia do
 * parametrów, logów ani tytułu strony.
 */
export function VisitPage() {
  const { bookingId = '' } = useParams<{ bookingId: string }>();
  const { tenant, services } = useTenant();
  const location = useLocation();
  const links = useSiteLinks();
  const token = parseVisitToken(location.hash);

  const booked = readBookedState(location.state, bookingId);
  const updated = readUpdatedState(location.state, bookingId);
  const flash = readFlash(location.state);
  // Chwila wejścia na ekran — tylko do stanu „tuż po rezerwacji", zanim odpowie serwer.
  const [enteredAt] = useState(() => Date.now());

  const hasPhone = tenant ? contactChannels(tenant.contact).phone !== null : false;
  const { load, reload, set } = useVisit(tenant?.id ?? '', bookingId, token, hasPhone);

  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const [actionError, setActionError] = useState<{ message: string; contact?: boolean } | null>(
    null
  );
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  const questionRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (confirming) questionRef.current?.focus();
  }, [confirming]);

  useEffect(() => {
    if (copied !== 'copied') return;
    const timer = window.setTimeout(() => setCopied('idle'), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  // Stan do pokazania: świeży z serwera, a zanim przyjdzie — wynik rezerwacji
  // albo zmiany terminu przekazany z poprzedniego ekranu.
  const fallback = updated ?? (booked ? bookedToManaged(booked, enteredAt) : null);
  const booking = load.status === 'ready' ? load.booking : token !== null ? fallback : null;
  const phase = booking ? visitPhase(booking) : null;
  const justBooked = booked !== null && phase === 'scheduled' && flash === null;
  const notFound =
    !booking && load.status === 'failed' && load.failure.kind === 'not_found';
  const texts = phase ? visitTexts(phase, justBooked) : null;

  const heading = texts
    ? texts.heading
    : notFound
      ? 'Nie znaleźliśmy wizyty pod tym linkiem'
      : load.status === 'failed'
        ? 'Nie udało się wczytać wizyty'
        : 'Twoja wizyta';
  const headingRef = useRouteScreen(tenant ? `${heading} — ${tenant.displayName}` : heading);

  if (!tenant) return null;

  const contact = contactChannels(tenant.contact);
  const way = contactWay(tenant.contact);
  const visitPathname = links.to(visitPath(bookingId));
  const hash = token !== null ? visitHash(token) : '';

  const copyLink = async () => {
    if (token === null) return;
    try {
      await navigator.clipboard.writeText(visitUrl(window.location.origin, visitPathname, token));
      setCopied('copied');
    } catch {
      setCopied('failed');
    }
  };

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const shareLink = async () => {
    if (token === null) return;
    try {
      await navigator.share({
        title: `Wizyta — ${tenant.displayName}`,
        url: visitUrl(window.location.origin, visitPathname, token),
      });
    } catch {
      // Zamknięcie okna udostępniania to nie błąd.
    }
  };

  // Plik .ics powstaje wyłącznie tutaj, w przeglądarce (opis zawiera link z tokenem).
  const addToCalendar = () => {
    if (token === null || !booking) return;
    const ics = buildIcs(
      visitCalendarEvent({
        booking,
        salonName: tenant.displayName,
        address: contact.address,
        timezone: tenant.timezone,
        visitUrl: visitUrl(window.location.origin, visitPathname, token),
        host: window.location.hostname,
        nowMs: Date.now(),
      })
    );
    const href = URL.createObjectURL(new Blob([ics], { type: CALENDAR_MIME }));
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = CALENDAR_FILE_NAME;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  const confirmCancel = async () => {
    if (token === null || working) return;
    setWorking(true);
    setActionError(null);
    try {
      const result = await withRetries(
        () => cancelBooking({ tenantId: tenant.id, bookingId, manageToken: token }),
        { shouldRetry: isManageRetryable }
      );
      set(result);
      setConfirming(false);
      headingRef.current?.focus();
    } catch (error) {
      const failure = interpretManageFailure(error, { hasPhone });
      setConfirming(false);
      if (failure.kind === 'not_found' || failure.kind === 'not_allowed') {
        // Stan wizyty się zmienił (albo link stracił ważność) — pokazujemy aktualny.
        reload();
      } else if (failure.kind === 'message') {
        setActionError(actionFailureNotice(failure));
      } else {
        setActionError({ message: MANAGE_MESSAGES.actionFailed, contact: true });
      }
    } finally {
      setWorking(false);
    }
  };

  const title = (
    <h1
      ref={headingRef}
      tabIndex={-1}
      data-route-focus
      className="type-screen-title text-ink"
    >
      {heading}
    </h1>
  );

  if (!booking || !phase || !texts) {
    return (
      <VisitShell tenant={tenant}>
        {load.status === 'loading' ? (
          <>
            <h1 className="sr-only">Twoja wizyta</h1>
            <VisitSkeleton />
          </>
        ) : notFound ? (
          <>
            {title}
            <div className="mt-3">
              <VisitNotFound tenant={tenant} />
            </div>
          </>
        ) : (
          <>
            {title}
            <div role="alert" className="mt-3" data-testid="visit-load-error">
              <p className="type-body text-muted">
                {load.status === 'failed' && load.failure.kind === 'message'
                  ? load.failure.message
                  : MANAGE_MESSAGES.network}
              </p>
              <button type="button" onClick={reload} className={`${primaryButton} mt-5`}>
                Spróbuj ponownie
              </button>
              {contact.hasDirectContact && (
                <div className="mt-5 rounded-card border border-line bg-surface p-card">
                  <ContactActions tenant={tenant} />
                </div>
              )}
            </div>
          </>
        )}
      </VisitShell>
    );
  }

  const active = phase === 'scheduled';
  // Nazwę wariantu pomijamy, gdy usługa ma tylko jeden (np. „Standard") —
  // tak samo jak w formularzu. Sama nazwa pochodzi z odpowiedzi serwera.
  const bookedService = services.find((item) => item.id === booking.serviceId);
  const variantLabel =
    bookedService && bookedService.variants.length <= 1 ? null : booking.variantLabel;
  const blocked = active
    ? visitBlockedNote(
        booking,
        booking.cancelBlockedReason ?? booking.rescheduleBlockedReason,
        tenant.timezone,
        way
      )
    : phase === 'in_progress'
      ? visitBlockedNote(booking, 'visit_started', tenant.timezone, way)
      : null;
  const salon = salonTexts(tenant);
  // Płatność, spóźnienie, dojazd — tylko przy wizycie przyszłej i nieodwołanej.
  const notes = active ? goodToKnow(salon, booking) : [];

  return (
    <VisitShell tenant={tenant}>
      {justBooked && (
        <span
          aria-hidden="true"
          className="appear mb-3 flex size-12 items-center justify-center rounded-pill bg-success-soft text-success"
        >
          <Check className="size-6" />
        </span>
      )}
      {title}

      {/* W stanach końcowych (odwołana, odbyła się) nagłówek mówi wszystko. */}
      {!justBooked && (active || phase === 'in_progress') && (
        <p
          className="mt-3 inline-flex min-h-8 items-center gap-1.5 rounded-pill bg-success-soft px-3 type-support font-medium text-ink"
          data-testid="visit-status"
        >
          <CalendarCheck className="size-4 text-success" aria-hidden="true" />
          {texts.status}
        </p>
      )}

      {flash === 'rescheduled' && active && (
        <p role="status" className="mt-3 type-body text-ink" data-testid="visit-flash">
          {RESCHEDULED_FLASH}
        </p>
      )}

      {phase === 'cancelled' && booking.cancelledBy !== 'staff' && (
        <p className="mt-2 type-body text-muted" data-testid="cancel-thanks">
          {salon.cancelThanks}
        </p>
      )}

      <section aria-label="Szczegóły wizyty" className={`${card} mt-4 p-card`}>
        <VisitSummary
          date={booking.date}
          startMin={booking.startMin}
          endMin={booking.endMin}
          serviceName={booking.serviceName}
          variantLabel={variantLabel}
          staffName={booking.staffName}
          price={booking}
          // Zdanie salonu o płatności stoi niżej, w „Dobrze wiedzieć" — bez powtórki.
          // Przy wizycie odwołanej albo minionej o płatności nie przypominamy.
          payInSalon={
            tenant.paymentMode === 'none' &&
            !isClosedPhase(phase) &&
            !(active && salon.paymentNote)
          }
          large
          muted={isClosedPhase(phase)}
        />
        {contact.address && (
          <div className="mt-3 border-t border-line pt-3">
            <p className="flex items-start gap-2 type-body text-ink">
              <MapPin className="mt-1 size-4 shrink-0 text-muted" aria-hidden="true" />
              {contact.address}
            </p>
            <a
              href={mapsUrl(contact.address)}
              target="_blank"
              rel="noopener noreferrer"
              className="-my-1 ml-4 inline-flex min-h-touch items-center rounded-control px-2 type-support font-medium text-ink underline underline-offset-4"
            >
              Pokaż na mapie
            </a>
          </div>
        )}
        {active && booking.canCancel && (
          <p className="mt-2 type-support type-numeric text-muted" data-testid="free-cancel">
            {visitChangeLine(booking, tenant.timezone, way)}
          </p>
        )}
      </section>

      {active && booking.preVisitNote && (
        <section aria-labelledby="przed-wizyta" className="mt-4 rounded-card bg-soft p-card">
          <h2 id="przed-wizyta" className="type-eyebrow text-muted">
            Przed wizytą
          </h2>
          <p className="mt-1 type-body text-ink">{booking.preVisitNote}</p>
        </section>
      )}

      {active && (
        <section aria-label="Link do wizyty" className="mt-6">
          <div className="grid gap-2">
            <button type="button" onClick={copyLink} className={primaryButton}>
              {copied === 'copied' ? 'Skopiowano' : 'Skopiuj link do wizyty'}
            </button>
            {canShare && (
              <button type="button" onClick={shareLink} className={secondaryButton}>
                Udostępnij
              </button>
            )}
            <button type="button" onClick={addToCalendar} className={secondaryButton}>
              Dodaj do kalendarza
            </button>
          </div>
          <p role="status" className="sr-only">
            {copied === 'copied' ? 'Link do wizyty skopiowany.' : ''}
          </p>
          {copied === 'failed' && (
            <p role="alert" className="mt-2 type-support text-ink">
              Nie udało się skopiować. Skopiuj adres tej strony z paska przeglądarki.
            </p>
          )}
          <p className="mt-3 rounded-card bg-soft p-card type-support text-ink">
            {linkNote(booking.canCancel || booking.canReschedule)}
          </p>
        </section>
      )}

      {notes.length > 0 && (
        <section
          aria-labelledby="dobrze-wiedziec"
          className="mt-6 rounded-card bg-soft p-card"
          data-testid="good-to-know"
        >
          <h2 id="dobrze-wiedziec" className="type-eyebrow text-muted">
            Dobrze wiedzieć
          </h2>
          <ul className="mt-1 space-y-1.5">
            {notes.map((note) => (
              <li key={note} className="type-body text-ink">
                {note}
              </li>
            ))}
          </ul>
        </section>
      )}

      {blocked && (
        <section className="mt-6 rounded-card bg-soft p-card" data-testid="visit-blocked">
          <p className="type-body text-ink">{blocked}</p>
          {contact.hasDirectContact && (
            <div className="mt-4">
              <ContactActions tenant={tenant} />
            </div>
          )}
        </section>
      )}

      {actionError && (
        <div
          role="alert"
          className="mt-6 rounded-control border border-danger bg-danger-soft px-3 py-2"
          data-testid="visit-action-error"
        >
          <p className="type-body text-ink">{actionError.message}</p>
          {actionError.contact && contact.hasDirectContact && (
            <div className="mt-3">
              <ContactActions tenant={tenant} />
            </div>
          )}
        </div>
      )}

      {active && (booking.canReschedule || booking.canCancel) && (
        <section aria-label="Zmiana wizyty" className="mt-6 border-t border-line pt-6">
          {confirming ? (
            <div data-testid="cancel-confirm">
              <p ref={questionRef} tabIndex={-1} className="type-item-title text-ink outline-none">
                {cancelQuestion(booking)}
              </p>
              <div className={`mt-4 ${actionPair}`}>
                <button
                  type="button"
                  onClick={confirmCancel}
                  aria-disabled={working || undefined}
                  className={dangerButton}
                >
                  {working ? 'Odwołuję…' : 'Tak, odwołaj'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  disabled={working}
                  className={secondaryButton}
                >
                  Nie, zostaw
                </button>
              </div>
            </div>
          ) : (
            <div className={actionPair}>
              {booking.canReschedule && (
                <Link
                  to={{ pathname: `${visitPathname}/${RESCHEDULE_SEGMENT}`, hash }}
                  state={IN_APP_STATE}
                  className={secondaryButton}
                >
                  Zmień termin
                </Link>
              )}
              {booking.canCancel && (
                <button
                  type="button"
                  onClick={() => {
                    setActionError(null);
                    setConfirming(true);
                  }}
                  className={dangerButton}
                >
                  Odwołaj wizytę
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {isClosedPhase(phase) && (
        <Link to={links.home} className={`${primaryButton} mt-6`}>
          {phase === 'past' ? 'Umów kolejną' : 'Umów nową wizytę'}
        </Link>
      )}
    </VisitShell>
  );
}
