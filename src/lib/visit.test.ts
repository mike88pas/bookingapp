import { describe, expect, it } from 'vitest';
import type { Model } from '@bookingapp/shared-types';
import {
  MANAGE_MESSAGES,
  RESCHEDULE_LOSES_CANCEL,
  actionFailureNotice,
  blockedNote,
  bookedToManaged,
  cancelQuestion,
  interpretManageFailure,
  isClosedPhase,
  isManageRetryable,
  linkNote,
  losesFreeCancel,
  readBookedState,
  readManageDetails,
  visitPhase,
  visitTexts,
  changeOpenUntilStart,
  visitBlockedNote,
  visitChangeLine,
} from './visit';
import { parseVisitToken, visitHash, visitPath, visitUrl } from './visitLink';

const response: Model.CreateBookingResponse = {
  bookingId: 'b-1',
  manageToken: 'tok_en-123',
  staffId: 'kinga',
  staffName: 'Kinga',
  serviceId: 'strzyzenie-damskie',
  serviceName: 'Strzyżenie damskie z modelowaniem',
  variantId: 'medium',
  variantLabel: 'Średnie — do ramion',
  date: '2026-12-15',
  startMin: 630,
  endMin: 690,
  priceGr: null,
  priceType: 'from',
  freeCancelUntilMs: Date.UTC(2026, 11, 14, 9, 30),
  preVisitNote: null,
};

const interpret = (failure: unknown, hasPhone = true) =>
  interpretManageFailure(failure, { hasPhone });

const error = (details: unknown, code = 'functions/failed-precondition') => ({ code, details });

describe('link do wizyty', () => {
  it('id w ścieżce, token wyłącznie we fragmencie', () => {
    expect(visitPath('b-1')).toBe('wizyta/b-1');
    expect(visitHash('tok_en-123')).toBe('#t=tok_en-123');
    const url = visitUrl('https://example.com', '/b/atelier-nouve/wizyta/b-1', 'tok_en-123');
    expect(url).toBe('https://example.com/b/atelier-nouve/wizyta/b-1#t=tok_en-123');
    const parsed = new URL(url);
    expect(parsed.search).toBe('');
    expect(parsed.pathname).not.toContain('tok_en-123');
    expect(parsed.hash).toBe('#t=tok_en-123');
  });

  it('token z fragmentu wraca bez zmian; brak albo pusty = null', () => {
    expect(parseVisitToken('#t=tok_en-123')).toBe('tok_en-123');
    expect(parseVisitToken(visitHash('a+b/c='))).toBe('a+b/c=');
    expect(parseVisitToken('')).toBeNull();
    expect(parseVisitToken('#')).toBeNull();
    expect(parseVisitToken('#t=')).toBeNull();
    expect(parseVisitToken('#inne=1')).toBeNull();
  });
});

describe('stan tuż po rezerwacji', () => {
  it('pochodzi wyłącznie z odpowiedzi serwera', () => {
    const booking = bookedToManaged(response, Date.UTC(2026, 11, 12, 10, 0));
    expect(booking).toMatchObject({
      bookingId: 'b-1',
      status: 'confirmed',
      timing: 'upcoming',
      staffName: 'Kinga',
      serviceName: 'Strzyżenie damskie z modelowaniem',
      variantLabel: 'Średnie — do ramion',
      date: '2026-12-15',
      startMin: 630,
      endMin: 690,
      priceGr: null,
      canCancel: true,
      canReschedule: true,
      cancelBlockedReason: null,
      rescheduleBlockedReason: null,
    });
    // Token nie jest częścią stanu ekranu — żyje tylko we fragmencie adresu.
    expect(JSON.stringify(booking)).not.toContain('tok_en-123');
  });

  it('rezerwacja na ostatnią chwilę: termin odwołania już minął', () => {
    const booking = bookedToManaged(response, Date.UTC(2026, 11, 15, 7, 0));
    expect(booking.canCancel).toBe(false);
    expect(booking.canReschedule).toBe(false);
    expect(booking.cancelBlockedReason).toBe('free_cancel_deadline_passed');
    expect(booking.rescheduleBlockedReason).toBe('free_cancel_deadline_passed');
  });

  it('odpowiedź z location.state tylko dla tej samej wizyty i w poprawnym kształcie', () => {
    expect(readBookedState({ booked: response }, 'b-1')).toBe(response);
    expect(readBookedState({ booked: response }, 'b-2')).toBeNull();
    expect(readBookedState({ booked: { bookingId: 'b-1' } }, 'b-1')).toBeNull();
    expect(readBookedState({ booked: 'b-1' }, 'b-1')).toBeNull();
    expect(readBookedState(null, 'b-1')).toBeNull();
    expect(readBookedState({ inApp: true }, 'b-1')).toBeNull();
  });
});

describe('stan i teksty wizyty', () => {
  it('faza wizyty', () => {
    expect(visitPhase({ status: 'confirmed', timing: 'upcoming' })).toBe('scheduled');
    expect(visitPhase({ status: 'confirmed', timing: 'in_progress' })).toBe('in_progress');
    expect(visitPhase({ status: 'confirmed', timing: 'past' })).toBe('past');
    expect(visitPhase({ status: 'completed', timing: 'past' })).toBe('past');
    expect(visitPhase({ status: 'no_show', timing: 'past' })).toBe('missed');
    expect(visitPhase({ status: 'cancelled', timing: 'upcoming' })).toBe('cancelled');
    expect(visitPhase({ status: 'cancelled', timing: 'past' })).toBe('cancelled');
  });

  it('nagłówki i statusy', () => {
    expect(visitTexts('scheduled', true)).toEqual({
      heading: 'Wizyta umówiona',
      status: 'Umówiona',
    });
    expect(visitTexts('scheduled', false)).toEqual({ heading: 'Twoja wizyta', status: 'Umówiona' });
    expect(visitTexts('in_progress', false)).toEqual({ heading: 'Twoja wizyta', status: 'Trwa' });
    expect(visitTexts('cancelled', true)).toEqual({
      heading: 'Wizyta odwołana',
      status: 'Odwołana',
    });
    expect(visitTexts('past', false)).toEqual({
      heading: 'Ta wizyta już się odbyła',
      status: 'Odbyła się',
    });
  });

  it('pytanie o odwołanie z dniem tygodnia i godziną', () => {
    expect(cancelQuestion({ date: '2026-12-15', startMin: 630 })).toBe(
      'Odwołać wizytę we wtorek 15 grudnia o 10:30?'
    );
    expect(cancelQuestion({ date: '2026-12-16', startMin: 540 })).toBe(
      'Odwołać wizytę w środę 16 grudnia o 9:00?'
    );
  });

  it('notatka, gdy samodzielna zmiana nie jest już możliwa', () => {
    expect(blockedNote('free_cancel_deadline_passed', 'wt. 15 grudnia, 17:00', 'phone')).toBe(
      'Online można było zmienić albo odwołać wizytę do: wt. 15 grudnia, 17:00. Jeśli coś Ci wypadło, daj nam znać — zadzwoń albo napisz.'
    );
    // Salon bez telefonu nigdy nie słyszy „zadzwoń".
    expect(blockedNote('free_cancel_deadline_passed', 'wt. 15 grudnia, 17:00', 'message')).toBe(
      'Online można było zmienić albo odwołać wizytę do: wt. 15 grudnia, 17:00. Jeśli coś Ci wypadło, daj nam znać — napisz do nas.'
    );
    expect(blockedNote('free_cancel_deadline_passed', 'wt. 15 grudnia, 17:00', 'none')).toBe(
      'Online można było zmienić albo odwołać wizytę do: wt. 15 grudnia, 17:00. Jeśli coś Ci wypadło, daj nam znać.'
    );
    expect(blockedNote('free_cancel_deadline_passed', 'x', 'phone')).not.toMatch(/bezpłatn/i);
    expect(blockedNote('visit_started', '', 'phone')).toContain('już się zaczęła');
    expect(blockedNote('already_cancelled', '', 'phone')).toBeNull();
    expect(blockedNote('visit_closed', '', 'phone')).toBeNull();
    expect(blockedNote(null, '', 'phone')).toBeNull();
  });
});

describe('błędy funkcji zarządzania', () => {
  it('rodzaj wyłącznie z details.code', () => {
    expect(readManageDetails(error({ code: 'booking_not_found' }))).toEqual({
      code: 'booking_not_found',
    });
    expect(readManageDetails(error({ code: 'nieznany' }))).toBeNull();
    expect(readManageDetails(new Error('booking_not_found'))).toBeNull();
    expect(readManageDetails(undefined)).toBeNull();
  });

  it('zły token, brak wizyty i uszkodzony link wyglądają tak samo', () => {
    expect(
      interpret(error({ code: 'booking_not_found' }, 'functions/not-found'))
    ).toEqual({ kind: 'not_found' });
    for (const field of ['manageToken', 'bookingId', 'tenantId', 'request']) {
      expect(
        interpret(
          error({ code: 'validation', field, issue: 'invalid' }, 'functions/invalid-argument')
        )
      ).toEqual({ kind: 'not_found' });
    }
  });

  it('nowy termin niedostępny: komunikat jak przy rezerwacji', () => {
    expect(
      interpret(error({ code: 'slot_unavailable', reason: 'collision' }))
    ).toEqual({ kind: 'slot', notice: 'collision' });
    expect(interpret(error({ code: 'slot_unavailable', reason: 'too_soon' }))).toEqual(
      { kind: 'slot', notice: 'gone' }
    );
    expect(
      interpret(error({ code: 'validation', field: 'startMin', issue: 'invalid' }))
    ).toEqual({ kind: 'slot', notice: 'gone' });
  });

  it('zmiana już niedozwolona, usługa nie do rezerwacji, limit zapytań', () => {
    expect(
      interpret(
        error({
          code: 'change_not_allowed',
          reason: 'free_cancel_deadline_passed',
          freeCancelUntilMs: 1,
        })
      )
    ).toEqual({ kind: 'not_allowed', reason: 'free_cancel_deadline_passed' });
    expect(
      interpret(error({ code: 'service_not_bookable', reason: 'invalid_service' }))
    ).toEqual({ kind: 'message', message: MANAGE_MESSAGES.serviceNotBookable, contact: true });
    expect(interpret(error({ code: 'too_many_attempts' }))).toEqual({
      kind: 'message',
      message: MANAGE_MESSAGES.tooManyAttempts,
    });
  });

  it('brak sieci i try_again: ponowienie; brak funkcji: komunikat z kontaktem', () => {
    expect(interpret(new Error('Failed to fetch'))).toEqual({
      kind: 'message',
      message: MANAGE_MESSAGES.network,
      retry: true,
    });
    expect(interpret(error({ code: 'try_again' }, 'functions/aborted'))).toEqual({
      kind: 'message',
      message: MANAGE_MESSAGES.network,
      retry: true,
    });
    expect(interpret(error(undefined, 'functions/not-found'))).toEqual({
      kind: 'message',
      message: MANAGE_MESSAGES.unavailable,
      contact: true,
    });
    expect(isManageRetryable(new Error('Failed to fetch'))).toBe(true);
    expect(isManageRetryable(error({ code: 'try_again' }))).toBe(true);
    expect(isManageRetryable(error({ code: 'booking_not_found' }, 'functions/not-found'))).toBe(
      false
    );
    expect(isManageRetryable(error(undefined, 'functions/not-found'))).toBe(false);
    expect(isManageRetryable(error(undefined, 'functions/unimplemented'))).toBe(false);
  });
});

describe('poprawki po przeglądzie części 3', () => {
  it('brak funkcji: salon bez telefonu nie słyszy „zadzwoń"', () => {
    expect(interpret(error(undefined, 'functions/not-found'), false)).toEqual({
      kind: 'message',
      message: 'Zarządzanie wizytą online jest chwilowo niedostępne — napisz do salonu.',
      contact: true,
    });
    expect(MANAGE_MESSAGES.unavailable).toContain('zadzwoń lub napisz');
  });

  it('błąd bez kodu (internal, brak sieci) przy odwołaniu albo zmianie odsyła też do salonu', () => {
    const failure = interpret(error(undefined, 'functions/internal'));
    if (failure.kind !== 'message') throw new Error('oczekiwany komunikat');
    expect(actionFailureNotice(failure)).toEqual({
      message: MANAGE_MESSAGES.actionFailed,
      contact: true,
    });
    expect(MANAGE_MESSAGES.actionFailed).toContain('skontaktuj się z salonem');
  });

  it('pozostałe komunikaty działań zostają bez zmian', () => {
    expect(
      actionFailureNotice({ kind: 'message', message: MANAGE_MESSAGES.tooManyAttempts })
    ).toEqual({ message: MANAGE_MESSAGES.tooManyAttempts, contact: false });
    expect(
      actionFailureNotice({
        kind: 'message',
        message: MANAGE_MESSAGES.serviceNotBookable,
        contact: true,
      })
    ).toEqual({ message: MANAGE_MESSAGES.serviceNotBookable, contact: true });
  });

  it('komunikat wczytywania jest krótki', () => {
    expect(MANAGE_MESSAGES.network).toBe('Sprawdź połączenie i spróbuj ponownie.');
  });

  it('ostrzeżenie przy zmianie na termin po terminie bezpłatnego odwołania', () => {
    const now = Date.UTC(2026, 11, 12, 19, 0);
    expect(losesFreeCancel(now - 1, now)).toBe(true);
    expect(losesFreeCancel(now, now)).toBe(true);
    expect(losesFreeCancel(now + 1, now)).toBe(false);
    // Salon bez terminu odwołania: nie ma czego ostrzegać.
    expect(losesFreeCancel(null, now)).toBe(false);
    expect(RESCHEDULE_LOSES_CANCEL).toBe(
      'Po przeniesieniu na ten termin nie odwołasz już wizyty online.'
    );
  });
});

describe('uwagi do tekstów (Stylistka QA)', () => {
  it('nieprzyjście nie jest „wizytą, która się odbyła"', () => {
    expect(visitTexts('missed', false).heading).toBe('Ten termin już minął');
    expect(visitTexts('past', false).heading).toBe('Ta wizyta już się odbyła');
  });

  it('stany końcowe: odwołana, odbyła się, nieprzyjście', () => {
    expect(['cancelled', 'past', 'missed'].every((p) => isClosedPhase(p as never))).toBe(true);
    expect(isClosedPhase('scheduled')).toBe(false);
    expect(isClosedPhase('in_progress')).toBe(false);
  });

  it('notatka o linku: potwierdzenie; bez obietnicy zmiany, gdy zmiana niemożliwa', () => {
    expect(linkNote(true)).toBe(
      'Zapisz ten link — to Twoje potwierdzenie. Z niego zmienisz albo odwołasz wizytę. SMS\u2011a z potwierdzeniem na razie nie wysyłamy.'
    );
    expect(linkNote(false)).toBe(
      'Zapisz ten link — to Twoje potwierdzenie i jedyny sposób, żeby wrócić do szczegółów wizyty. SMS\u2011a z potwierdzeniem na razie nie wysyłamy.'
    );
    expect(linkNote(false)).not.toContain('zmienisz');
  });
});

describe('odwołanie do początku wizyty (freeCancelMin: 0)', () => {
  // Środa 23 grudnia 2026, 10:00 w Warszawie = 09:00 UTC.
  const start = Date.UTC(2026, 11, 23, 9, 0);
  const visit = { date: '2026-12-23', startMin: 600 };
  const untilStart = { ...visit, freeCancelUntilMs: start };
  const dayBefore = { ...visit, freeCancelUntilMs: start - 24 * 60 * 60_000 };

  it('rozpoznaje termin zmiany równy początkowi wizyty w strefie salonu', () => {
    expect(changeOpenUntilStart(untilStart, 'Europe/Warsaw')).toBe(true);
    expect(changeOpenUntilStart(dayBefore, 'Europe/Warsaw')).toBe(false);
    expect(changeOpenUntilStart({ ...visit, freeCancelUntilMs: start - 60_000 }, 'Europe/Warsaw')).toBe(
      false
    );
    // Zepsuta strefa: zachowanie jak dotąd (termin jako data).
    expect(changeOpenUntilStart(untilStart, 'Nie/Istnieje')).toBe(false);
  });

  it('zdanie pod szczegółami: bez godziny wizyty podanej jako termin odwołania', () => {
    const line = visitChangeLine(untilStart, 'Europe/Warsaw', 'none');
    expect(line).toBe('Wizytę możesz odwołać albo przełożyć do chwili jej rozpoczęcia.');
    expect(line).not.toContain('10:00');
    expect(line).not.toContain('23 grudnia');
  });

  it('wartość większa od zera: dotychczasowe zdanie z terminem', () => {
    expect(visitChangeLine(dayBefore, 'Europe/Warsaw', 'phone')).toBe(
      'Termin zmienisz albo odwołasz online do: wt. 22 grudnia, 10:00. Później zadzwoń.'
    );
  });

  it('stan tuż po rezerwacji: zmiana otwarta do samego początku', () => {
    const booked = { ...response, date: visit.date, startMin: 600, endMin: 990, freeCancelUntilMs: start };
    expect(bookedToManaged(booked, start - 60_000).canCancel).toBe(true);
    expect(bookedToManaged(booked, start - 60_000).canReschedule).toBe(true);
    expect(bookedToManaged(booked, start).canCancel).toBe(false);
  });

  it('notatka o blokadzie: przy zerze „minął termin" znaczy „wizyta się zaczęła"', () => {
    expect(
      visitBlockedNote(untilStart, 'free_cancel_deadline_passed', 'Europe/Warsaw', 'none')
    ).toBe('Wizyta już się zaczęła — online nie da się jej zmienić.');
    expect(visitBlockedNote(untilStart, 'visit_started', 'Europe/Warsaw', 'none')).toBe(
      'Wizyta już się zaczęła — online nie da się jej zmienić.'
    );
    expect(visitBlockedNote(untilStart, null, 'Europe/Warsaw', 'none')).toBeNull();
    expect(
      visitBlockedNote(dayBefore, 'free_cancel_deadline_passed', 'Europe/Warsaw', 'message')
    ).toBe(
      'Online można było zmienić albo odwołać wizytę do: wt. 22 grudnia, 10:00. Jeśli coś Ci wypadło, daj nam znać — napisz do nas.'
    );
  });
});
