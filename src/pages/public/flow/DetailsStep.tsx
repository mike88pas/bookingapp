import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { FLOW_STEP_HEADINGS, stepPath } from '@/lib/bookingFlow';
import {
  NOTE_COUNTER_FROM,
  NOTE_MAX,
  bookingSignature,
  changeDeadlineLine,
  browserSessionStore,
  buildBookingRequest,
  clearBookingSession,
  dropIdempotencyKey,
  firstErrorField,
  formatInstantInZone,
  formatPhoneField,
  freeCancelUntilMs,
  idempotencyKeyFor,
  interpretFailure,
  lastMinuteLine,
  loadDraft,
  newIdempotencyKey,
  noteHint,
  saveDraft,
  validateField,
  validateForm,
  withRetries,
  type BookingTarget,
  type FormErrors,
  type FormField,
  type FormValues,
  type SubmitFailure,
} from '@/lib/bookingForm';
import { createBooking } from '@/lib/bookingApi';
import { consentConfig } from '@/lib/consent';
import { contactChannels, contactWay } from '@/lib/contact';
import { salonTexts } from '@/lib/salonTexts';
import { variantDurationMin } from '@/lib/services';
import { weekStartOf } from '@/lib/slotCalendar';
import { visitHash, visitPath } from '@/lib/visitLink';
import { useGoBack } from '@/hooks/useGoBack';
import { useSiteLinks } from '@/hooks/useSiteLinks';
import { useSlotCalendar } from '@/hooks/useSlotCalendar';
import { StepLayout } from '@/components/flow/StepLayout';
import { VisitSummary } from '@/components/booking/VisitSummary';
import { ConsentField, TextAreaField, TextField } from '@/components/form/Field';
import { ContactActions } from '@/components/public/ContactActions';
import { card, primaryButton, secondaryButton } from '@/components/ui/styles';
import type { StepScreenProps } from './flowContext';
import { useStepNavigation } from './useStepNavigation';

/** Id pól formularza — cel fokusu po błędzie. */
const FIELD_IDS: Record<FormField, string> = {
  name: 'pole-imie',
  phone: 'pole-telefon',
  email: 'pole-email',
  note: 'pole-uwaga',
  consent: 'pole-zgoda',
};

type MessageFailure = Extract<SubmitFailure, { kind: 'message' }>;

/**
 * Krok „Twoje dane": zwarte podsumowanie wyboru, notatka „Przed wizytą",
 * pola, zgoda i przycisk „Umawiam wizytę".
 *
 * Rezerwację zapisuje wyłącznie funkcja `createBooking` (zasada twarda 1);
 * cenę i czas serwer czyta z bazy. Dane osobowe żyją w pamięci sesji
 * przeglądarki (nigdy w adresie) i znikają po udanej rezerwacji. Po sukcesie
 * przechodzimy na ekran wizyty, ZASTĘPUJĄC wpis historii — „wstecz" nie
 * wyśle formularza drugi raz.
 */
export function DetailsStep({
  tenant,
  service,
  performers,
  steps,
  selection,
  choice,
}: StepScreenProps) {
  const nav = useStepNavigation(service.id, steps, 'dane');
  const links = useSiteLinks();
  const location = useLocation();
  const navigate = useNavigate();
  const { variant, staff, date, startMin } = selection;
  const termHref = nav.backTo(choice);
  const changeTerm = useGoBack(termHref);

  const [values, setValues] = useState<FormValues>(() =>
    loadDraft(browserSessionStore(), tenant.id)
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<MessageFailure | null>(null);
  const failureRef = useRef<HTMLDivElement>(null);
  // Blokada drugiego stuknięcia działa od razu, zanim React przerysuje przycisk.
  const sending = useRef(false);
  // Klucz idempotencji, gdy pamięć sesji jest niedostępna.
  const memoryKey = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    saveDraft(browserSessionStore(), tenant.id, values);
  }, [tenant.id, values]);

  useEffect(() => {
    if (failure) failureRef.current?.focus();
  }, [failure]);

  // Termin z adresu sprawdzamy jeszcze raz na świeżych dokumentach dni.
  const calendar = useSlotCalendar({
    tenant,
    service,
    variant,
    people: staff?.kind === 'person' ? [staff.person] : performers,
  });
  const { loadWeek } = calendar;
  const week = date !== null ? weekStartOf(date) : null;
  useEffect(() => {
    if (week !== null) loadWeek(week);
  }, [week, loadWeek]);

  if (!variant || !staff || date === null || startMin === null || week === null) return null;

  // Termin przestał być wolny (albo usługi nie da się już zarezerwować):
  // krok terminu pokaże komunikat. W trakcie wysyłki nie przerywamy.
  const weekView = calendar.phase === 'unbookable' ? null : calendar.week(week);
  const verified = calendar.phase === 'ready' && weekView?.status === 'ready';
  const stillFree =
    weekView?.days.some((day) => day.date === date && day.slots.includes(startMin)) ?? false;
  if (!submitting && (calendar.phase === 'unbookable' || (verified && !stillFree))) {
    return (
      <Navigate
        to={links.to(stepPath(service.id, 'termin', choice))}
        replace
        state={location.state}
      />
    );
  }

  const heading = FLOW_STEP_HEADINGS.dane;
  const durationMin = variantDurationMin(variant);
  const contact = contactChannels(tenant.contact);
  const consent = consentConfig(tenant);
  const way = contactWay(tenant.contact);
  const target: BookingTarget = {
    tenantId: tenant.id,
    serviceId: service.id,
    variantId: variant.id,
    // `null` = dowolna osoba: serwer sam wybiera i zwraca ją w odpowiedzi.
    staffId: staff.kind === 'person' ? staff.person.id : null,
    date,
    startMin,
  };

  const cancelUntil = freeCancelUntilMs(
    date,
    startMin,
    tenant.timezone,
    tenant.bookingLimits.freeCancelMin
  );

  const setField = <K extends FormField>(field: K, value: FormValues[K]) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    // Błąd znika, gdy klientka zaczyna poprawiać pole.
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const validateOnBlur = (field: FormField, current: FormValues = values) => {
    const message = validateField(field, current);
    setErrors((prev) => ({ ...prev, [field]: message ?? undefined }));
  };

  const focusField = (field: FormField) => {
    const element = document.getElementById(FIELD_IDS[field]);
    element?.focus();
    element?.scrollIntoView({ block: 'center' });
  };

  const keyFor = (signature: string): string => {
    const store = browserSessionStore();
    if (store) return idempotencyKeyFor(store, tenant.id, signature, newIdempotencyKey);
    if (memoryKey.current?.signature !== signature) {
      memoryKey.current = { signature, key: newIdempotencyKey() };
    }
    return memoryKey.current.key;
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending.current) return;

    const found = validateForm(values);
    setErrors(found);
    const firstError = firstErrorField(found);
    if (firstError) {
      focusField(firstError);
      return;
    }

    sending.current = true;
    setSubmitting(true);
    setFailure(null);
    // Ponowienia (automatyczne i ręczne) wysyłają to samo żądanie z tym samym kluczem.
    const request = buildBookingRequest(target, values, keyFor(bookingSignature(target, values)));
    try {
      const response = await withRetries(() => createBooking(request));
      clearBookingSession(browserSessionStore(), tenant.id);
      // Token idzie do fragmentu adresu; ekran wizyty pokazuje dane z odpowiedzi serwera.
      navigate(
        { pathname: links.to(visitPath(response.bookingId)), hash: visitHash(response.manageToken) },
        { replace: true, state: { booked: response } }
      );
      return;
    } catch (error) {
      const result = interpretFailure(error, { hasPhone: contact.phone !== null });
      if (result.kind === 'slot') {
        // Krok terminu wczyta godziny od nowa i pokaże komunikat; dane zostają w pamięci sesji.
        navigate(links.to(stepPath(service.id, 'termin', { ...choice, time: null })), {
          replace: true,
          state: { slotNotice: result.notice },
        });
        return;
      }
      if (result.kind === 'field') {
        setErrors((prev) => ({ ...prev, [result.field]: result.message }));
        focusField(result.field);
      } else {
        if (result.newKey) {
          dropIdempotencyKey(browserSessionStore(), tenant.id);
          memoryKey.current = null;
        }
        setFailure(result);
      }
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  };

  const noteLength = values.note.trim().length;

  return (
    <StepLayout
      heading={heading}
      title={`${heading} — ${service.name}`}
      backTo={termHref}
      indicator={{ steps, current: 'dane' }}
    >
      <section aria-label="Twój wybór" className={`${card} p-card`} data-testid="booking-summary">
        <VisitSummary
          date={date}
          startMin={startMin}
          endMin={startMin + durationMin}
          serviceName={service.name}
          variantLabel={steps.includes('wariant') ? variant.label : null}
          staffName={staff.kind === 'any' ? 'dowolna osoba' : staff.person.displayName}
          price={variant}
          payInSalon={tenant.paymentMode === 'none'}
          action={
            <a
              href={termHref}
              onClick={changeTerm}
              className="-mx-2 inline-flex min-h-touch shrink-0 items-center rounded-control px-2 type-body font-medium text-ink underline underline-offset-4"
            >
              Zmień termin
            </a>
          }
        />
      </section>
      {cancelUntil !== null && (
        <p className="mt-2 px-card type-support type-numeric text-muted" data-testid="free-cancel">
          {cancelUntil > calendar.now
            ? changeDeadlineLine(formatInstantInZone(cancelUntil, tenant.timezone), way)
            : lastMinuteLine(tenant.bookingLimits.freeCancelMin, way)}
        </p>
      )}

      {service.preVisitNote && (
        <section
          aria-labelledby="przed-wizyta"
          className="mt-4 rounded-card bg-soft p-card"
          data-testid="pre-visit-note"
        >
          <h2 id="przed-wizyta" className="type-eyebrow text-muted">
            Przed wizytą
          </h2>
          <p className="mt-1 type-body text-ink">{service.preVisitNote}</p>
        </section>
      )}

      <form onSubmit={submit} noValidate className="mt-6" aria-label="Twoje dane">
        <div className="space-y-5">
          <TextField
            id={FIELD_IDS.name}
            label="Imię i nazwisko"
            name="name"
            autoComplete="name"
            autoCapitalize="words"
            required
            value={values.name}
            onChange={(event) => setField('name', event.target.value)}
            onBlur={() => validateOnBlur('name')}
            error={errors.name}
            hint="Wystarczy imię."
          />
          <TextField
            id={FIELD_IDS.phone}
            label="Telefon"
            name="tel"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            required
            prefix="+48"
            value={values.phone}
            onChange={(event) => setField('phone', event.target.value)}
            onBlur={() => {
              // Poprawny numer zapisujemy w polu jako „600 100 200".
              const next = { ...values, phone: formatPhoneField(values.phone) };
              setValues(next);
              validateOnBlur('phone', next);
            }}
            error={errors.phone}
            hint="Zadzwonimy, gdyby coś się zmieniło."
          />
          <TextField
            id={FIELD_IDS.email}
            label="E-mail"
            optional
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={values.email}
            onChange={(event) => setField('email', event.target.value)}
            onBlur={() => validateOnBlur('email')}
            error={errors.email}
            hint="Na razie nie wysyłamy potwierdzeń e-mailem."
          />
          <TextAreaField
            id={FIELD_IDS.note}
            label="Wiadomość dla salonu"
            optional
            name="note"
            rows={2}
            value={values.note}
            onChange={(event) => setField('note', event.target.value)}
            onBlur={() => validateOnBlur('note')}
            error={errors.note}
            hint={noteHint(way, salonTexts(tenant).noteExample)}
            aside={
              noteLength >= NOTE_COUNTER_FROM ? (
                <p
                  className={`shrink-0 type-support type-numeric ${
                    noteLength > NOTE_MAX ? 'text-danger' : 'text-muted'
                  }`}
                  data-testid="note-counter"
                >
                  <span className="sr-only">Liczba znaków: </span>
                  {noteLength}/{NOTE_MAX}
                </p>
              ) : undefined
            }
          />
        </div>

        <div className="mt-6">
          <ConsentField
            id={FIELD_IDS.consent}
            checked={values.consent}
            onChange={(checked) => setField('consent', checked)}
            error={errors.consent}
          >
            {/* TODO(Michał): tekst tymczasowy — ostateczną treść zgody zatwierdza Michał. */}
            Wiem, do kiedy mogę zmienić lub odwołać wizytę. {consent.administratorName} użyje
            mojego imienia i telefonu tylko do umówienia tej wizyty i kontaktu w jej sprawie.
            Więcej:{' '}
            <a
              href={links.to(consent.infoPath)}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
            >
              Informacja o danych
            </a>
            .
          </ConsentField>
        </div>

        {failure && (
          <div
            ref={failureRef}
            tabIndex={-1}
            role="alert"
            className="mt-6 rounded-control border border-danger bg-danger-soft px-3 py-2"
            data-testid="submit-error"
          >
            <p className="type-body text-ink">{failure.message}</p>
            {failure.contact && contact.hasDirectContact && (
              <div className="mt-3">
                <ContactActions tenant={tenant} />
              </div>
            )}
            {failure.home && (
              <Link to={links.home} className={`${secondaryButton} mt-3`}>
                Zobacz usługi
              </Link>
            )}
          </div>
        )}

        <button
          type="submit"
          aria-disabled={submitting || undefined}
          className={`${primaryButton} mt-6 aria-disabled:opacity-80`}
        >
          {submitting ? 'Umawiam…' : failure?.retry ? 'Spróbuj ponownie' : 'Umawiam wizytę'}
        </button>
      </form>
    </StepLayout>
  );
}
