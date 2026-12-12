import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { Model } from '@bookingapp/shared-types';
import {
  buildFlowSearch,
  formatTimeParam,
  parseDateParam,
  parseFlowSearch,
  parseTimeParam,
} from '@/lib/bookingFlow';
import { freeCancelUntilMs, slotNoticeMessage, withRetries } from '@/lib/bookingForm';
import { contactChannels } from '@/lib/contact';
import { rescheduleBooking } from '@/lib/manageApi';
import { formatSlotRange, formatSlotShort } from '@/lib/slotLabels';
import {
  MANAGE_MESSAGES,
  RESCHEDULE_LOSES_CANCEL,
  actionFailureNotice,
  interpretManageFailure,
  isManageRetryable,
  losesFreeCancel,
  visitPhase,
} from '@/lib/visit';
import { parseVisitToken, visitHash, visitPath } from '@/lib/visitLink';
import { useTenant } from '@/hooks/useTenant';
import { useSiteLinks } from '@/hooks/useSiteLinks';
import { StepLayout } from '@/components/flow/StepLayout';
import { ContactNotice, SlotPicker } from '@/components/flow/SlotPicker';
import { ContactActions } from '@/components/public/ContactActions';
import { primaryButton, secondaryButton } from '@/components/ui/styles';
import { useVisit } from './useVisit';
import { VisitNotFound, VisitSkeleton } from './VisitShell';

/**
 * Zmiana terminu wizyty (`wizyta/:bookingId/termin#t=<token>`): ten sam wybór
 * dnia i godziny co w kroku terminu, z ramką „Obecny termin" i przyciskiem
 * „Zmień na: …". Usługa, wariant, osoba i cena zostają bez zmian — zmienia je
 * tylko salon. Zapis robi wyłącznie funkcja `rescheduleBooking`.
 */
export function VisitReschedulePage() {
  const { bookingId = '' } = useParams<{ bookingId: string }>();
  const { tenant, services, staff } = useTenant();
  const location = useLocation();
  const navigate = useNavigate();
  const links = useSiteLinks();
  const token = parseVisitToken(location.hash);
  const hasPhone = tenant ? contactChannels(tenant.contact).phone !== null : false;
  const { load, reload } = useVisit(tenant?.id ?? '', bookingId, token, hasPhone);

  const [working, setWorking] = useState(false);
  const sending = useRef(false);
  const [notice, setNotice] = useState<ReactNode>(null);
  // Po odmowie serwera wybór godzin zaczyna od nowa (świeże dokumenty dni).
  const [round, setRound] = useState(0);

  const booking = load.status === 'ready' ? load.booking : null;
  const durationMin = booking ? booking.endMin - booking.startMin : 0;
  // Czas wizyty zostaje kopią z chwili rezerwacji. Rezerwacja online koliduje
  // z każdym rodzajem zajętości, więc jeden odcinek `work` tej długości daje
  // te same wolne godziny co oryginalne segmenty.
  const variant = useMemo<Model.ServiceVariant | null>(
    () =>
      booking && durationMin > 0
        ? {
            id: booking.variantId ?? 'wizyta',
            label: booking.variantLabel ?? booking.serviceName,
            segments: [{ kind: 'work', durationMin }],
            priceGr: booking.priceGr,
            priceType: booking.priceType,
          }
        : null,
    [booking, durationMin]
  );

  if (!tenant) return null;

  const hash = token !== null ? visitHash(token) : '';
  const visitHref = `${links.to(visitPath(bookingId))}${hash}`;
  const heading = 'Zmiana terminu';
  const layout = {
    heading,
    title: booking ? `${heading} — ${booking.serviceName}` : heading,
    backTo: visitHref,
    context: booking?.serviceName,
  };

  if (!booking || !variant) {
    return (
      <StepLayout {...layout}>
        {load.status === 'loading' ? (
          <VisitSkeleton />
        ) : load.status === 'failed' && load.failure.kind === 'not_found' ? (
          <>
            <p className="type-item-title text-ink">Nie znaleźliśmy wizyty pod tym linkiem</p>
            <div className="mt-2">
              <VisitNotFound tenant={tenant} />
            </div>
          </>
        ) : (
          <div role="alert">
            <p className="type-body text-muted">
              {load.status === 'failed' && load.failure.kind === 'message'
                ? load.failure.message
                : MANAGE_MESSAGES.network}
            </p>
            <button type="button" onClick={reload} className={`${secondaryButton} mt-5`}>
              Spróbuj ponownie
            </button>
          </div>
        )}
      </StepLayout>
    );
  }

  const service = services.find((item) => item.id === booking.serviceId) ?? null;
  const person = staff.find((item) => item.id === booking.staffId) ?? null;
  const movable =
    visitPhase(booking) === 'scheduled' && booking.canReschedule && service && person;

  if (!movable || !service || !person) {
    return (
      <StepLayout {...layout}>
        <ContactNotice tenant={tenant} title="Tej wizyty nie przeniesiemy online">
          Skontaktuj się z nami — znajdziemy nowy termin razem.
        </ContactNotice>
        <Link to={visitHref} className={`${secondaryButton} mt-5`}>
          Wróć do wizyty
        </Link>
      </StepLayout>
    );
  }

  const raw = parseFlowSearch(location.search);
  const date = parseDateParam(raw.date);
  const startMin = date ? parseTimeParam(raw.time) : null;

  // Wybór w adresie (odświeżenie go zachowuje); fragment z tokenem zostaje.
  const choose = (nextDate: string | null, nextStartMin: number | null) =>
    navigate(
      {
        pathname: location.pathname,
        search: buildFlowSearch({
          variantId: null,
          staffId: null,
          date: nextDate,
          time:
            nextDate !== null && nextStartMin !== null ? formatTimeParam(nextStartMin) : null,
        }),
        hash: location.hash,
      },
      { replace: true, state: location.state }
    );

  const submit = async (newDate: string, newStartMin: number) => {
    if (token === null || sending.current) return;
    sending.current = true;
    setWorking(true);
    setNotice(null);
    try {
      // Bez `staffId`: ta sama osoba co dotąd. Ponowienie na ten sam termin jest idempotentne.
      const updated = await withRetries(
        () =>
          rescheduleBooking({
            tenantId: tenant.id,
            bookingId,
            manageToken: token,
            date: newDate,
            startMin: newStartMin,
          }),
        { shouldRetry: isManageRetryable }
      );
      // Ekran wizyty pokaże stan z odpowiedzi serwera; wpis historii zastępujemy.
      navigate(
        { pathname: links.to(visitPath(bookingId)), hash: location.hash },
        { replace: true, state: { updated, flash: 'rescheduled' } }
      );
      return;
    } catch (error) {
      const failure = interpretManageFailure(error, { hasPhone });
      if (failure.kind === 'slot') {
        // Stara wizyta jest nienaruszona; godziny wczytujemy od nowa.
        setNotice(slotNoticeMessage(failure.notice).replace(' — Twoje dane są zapamiętane', ''));
        setRound((value) => value + 1);
        choose(newDate, null);
      } else if (failure.kind === 'message') {
        const shown = actionFailureNotice(failure);
        setNotice(
          <>
            <p>{shown.message}</p>
            {shown.contact && contactChannels(tenant.contact).hasDirectContact && (
              <div className="mt-3">
                <ContactActions tenant={tenant} />
              </div>
            )}
          </>
        );
      } else {
        // Wizyty nie da się już zmienić (albo link stracił ważność) — pokaż aktualny stan.
        reload();
      }
    } finally {
      sending.current = false;
      setWorking(false);
    }
  };

  return (
    <StepLayout {...layout}>
      <SlotPicker
        key={round}
        tenant={tenant}
        service={service}
        variant={variant}
        people={[person]}
        date={date}
        startMin={startMin}
        onChoose={choose}
        notice={notice}
        ignoreRef={booking.bookingId}
        hiddenSlot={{ date: booking.date, startMin: booking.startMin }}
        intro={
          <p className="mb-4 rounded-card bg-soft p-card type-body type-numeric text-ink" data-testid="current-term">
            <span className="block type-support text-muted">Obecny termin</span>
            {formatSlotRange(booking.date, booking.startMin, durationMin)}
            <span className="block type-support text-muted">{booking.staffName}</span>
          </p>
        }
        barLabel="Nowy termin"
        bar={(slot) => (
          <>
            {losesFreeCancel(
              freeCancelUntilMs(
                slot.date,
                slot.startMin,
                tenant.timezone,
                tenant.bookingLimits.freeCancelMin
              ),
              slot.now
            ) && (
              <p
                role="status"
                className="mb-2 type-support text-ink"
                data-testid="reschedule-warning"
              >
                {RESCHEDULE_LOSES_CANCEL}
              </p>
            )}
          <button
            type="button"
            onClick={() => submit(slot.date, slot.startMin)}
            aria-disabled={working || undefined}
            className={`${primaryButton} h-auto py-2.5 aria-disabled:opacity-80`}
          >
            {working ? 'Zmieniam termin…' : `Zmień na: ${formatSlotShort(slot.date, slot.startMin)}`}
          </button>
          </>
        )}
      />
    </StepLayout>
  );
}
