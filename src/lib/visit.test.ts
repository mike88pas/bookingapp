import { describe, expect, it } from 'vitest';
import type { Model } from '@bookingapp/shared-types';
import {
  MANAGE_MESSAGES,
  blockedNote,
  bookedToManaged,
  cancelQuestion,
  interpretManageFailure,
  isManageRetryable,
  readBookedState,
  readManageDetails,
  visitPhase,
  visitTexts,
} from './visit';
import { parseVisitToken, visitHash, visitPath, visitUrl } from './visitLink';

const response: Model.CreateBookingResponse = {
  bookingId: 'b-1',
  manageToken: 'tok_en-123',
  staffId: 'aga',
  staffName: 'Aga',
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
      staffName: 'Aga',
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
    expect(visitPhase({ status: 'no_show', timing: 'past' })).toBe('past');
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
    expect(blockedNote('free_cancel_deadline_passed', 'pon. 14 grudnia, 10:30')).toContain(
      'do: pon. 14 grudnia, 10:30'
    );
    expect(blockedNote('visit_started', '')).toContain('już się zaczęła');
    expect(blockedNote('already_cancelled', '')).toBeNull();
    expect(blockedNote('visit_closed', '')).toBeNull();
    expect(blockedNote(null, '')).toBeNull();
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
      interpretManageFailure(error({ code: 'booking_not_found' }, 'functions/not-found'))
    ).toEqual({ kind: 'not_found' });
    for (const field of ['manageToken', 'bookingId', 'tenantId', 'request']) {
      expect(
        interpretManageFailure(
          error({ code: 'validation', field, issue: 'invalid' }, 'functions/invalid-argument')
        )
      ).toEqual({ kind: 'not_found' });
    }
  });

  it('nowy termin niedostępny: komunikat jak przy rezerwacji', () => {
    expect(
      interpretManageFailure(error({ code: 'slot_unavailable', reason: 'collision' }))
    ).toEqual({ kind: 'slot', notice: 'collision' });
    expect(interpretManageFailure(error({ code: 'slot_unavailable', reason: 'too_soon' }))).toEqual(
      { kind: 'slot', notice: 'gone' }
    );
    expect(
      interpretManageFailure(error({ code: 'validation', field: 'startMin', issue: 'invalid' }))
    ).toEqual({ kind: 'slot', notice: 'gone' });
  });

  it('zmiana już niedozwolona, usługa nie do rezerwacji, limit zapytań', () => {
    expect(
      interpretManageFailure(
        error({
          code: 'change_not_allowed',
          reason: 'free_cancel_deadline_passed',
          freeCancelUntilMs: 1,
        })
      )
    ).toEqual({ kind: 'not_allowed', reason: 'free_cancel_deadline_passed' });
    expect(
      interpretManageFailure(error({ code: 'service_not_bookable', reason: 'invalid_service' }))
    ).toEqual({ kind: 'message', message: MANAGE_MESSAGES.serviceNotBookable, contact: true });
    expect(interpretManageFailure(error({ code: 'too_many_attempts' }))).toEqual({
      kind: 'message',
      message: MANAGE_MESSAGES.tooManyAttempts,
    });
  });

  it('brak sieci i try_again: ponowienie; brak funkcji: komunikat z kontaktem', () => {
    expect(interpretManageFailure(new Error('Failed to fetch'))).toEqual({
      kind: 'message',
      message: MANAGE_MESSAGES.network,
      retry: true,
    });
    expect(interpretManageFailure(error({ code: 'try_again' }, 'functions/aborted'))).toEqual({
      kind: 'message',
      message: MANAGE_MESSAGES.network,
      retry: true,
    });
    expect(interpretManageFailure(error(undefined, 'functions/not-found'))).toEqual({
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
