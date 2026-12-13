import { describe, expect, it } from 'vitest';
import { BookingError, refusalToError, STATUS_BY_CODE } from './errors';
import { parseBookingInput } from './input';
import { Model } from '@bookingapp/shared-types';

// Dane zmyślone; numer z puli fikcyjnej.
const valid = {
  tenantId: 'salon-a',
  serviceId: 'strzyzenie',
  variantId: 'short',
  staffId: 'kinga',
  date: '2027-01-15',
  startMin: 600,
  clientName: 'Testowa Alicja',
  clientPhone: '500 000 001',
  consent: true,
  idempotencyKey: '0b9f6c1e-6f0e-4c56-9a43-2f1f1c1d2e3f',
};

function details(raw: unknown) {
  try {
    parseBookingInput(raw);
  } catch (error) {
    if (error instanceof BookingError) return error.details;
    throw error;
  }
  return null;
}

describe('parseBookingInput', () => {
  it('zwraca tylko pola kontraktu: przycięte, z telefonem w E.164', () => {
    expect(
      parseBookingInput({
        ...valid,
        clientName: '  Testowa \t Alicja ',
        clientEmail: ' alicja@example.test ',
        clientNote: '  Uwaga.  ',
        priceGr: 1,
        durationMin: 5,
        staffName: 'Ktoś',
        __proto__: { admin: true },
      }),
    ).toEqual({
      tenantId: 'salon-a',
      serviceId: 'strzyzenie',
      variantId: 'short',
      staffId: 'kinga',
      date: '2027-01-15',
      startMin: 600,
      clientName: 'Testowa Alicja',
      clientPhone: '+48500000001',
      clientEmail: 'alicja@example.test',
      clientNote: 'Uwaga.',
      idempotencyKey: '0b9f6c1e-6f0e-4c56-9a43-2f1f1c1d2e3f',
    });
  });

  it('staffId: null znaczy „dowolna osoba"; brak pola jest błędem', () => {
    expect(parseBookingInput({ ...valid, staffId: null }).staffId).toBeNull();
    const { staffId: _omitted, ...withoutStaff } = valid;
    void _omitted;
    expect(details(withoutStaff)).toEqual({ code: 'validation', field: 'staffId', issue: 'required' });
  });

  it('puste pola opcjonalne nie trafiają do wyniku', () => {
    const parsed = parseBookingInput({ ...valid, clientEmail: '  ', clientNote: null });
    expect(Object.keys(parsed)).not.toContain('clientEmail');
    expect(Object.keys(parsed)).not.toContain('clientNote');
  });

  it('granice długości: imię 2 i 100 znaków, uwaga 300, klucz 16 i 64', () => {
    const L = Model.CREATE_BOOKING_INPUT_LIMITS;
    expect(parseBookingInput({ ...valid, clientName: 'Al' }).clientName).toBe('Al');
    expect(parseBookingInput({ ...valid, clientName: 'A'.repeat(L.clientNameMax) })).toBeTruthy();
    expect(parseBookingInput({ ...valid, clientNote: 'x'.repeat(L.clientNoteMax) })).toBeTruthy();
    const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_-';
    expect(alphabet).toHaveLength(64);
    expect(parseBookingInput({ ...valid, idempotencyKey: alphabet.slice(0, 22) })).toBeTruthy();
    expect(parseBookingInput({ ...valid, idempotencyKey: alphabet })).toBeTruthy();
    expect(details({ ...valid, idempotencyKey: alphabet.slice(0, 21) })).toMatchObject({ issue: 'too_short' });
    expect(details({ ...valid, idempotencyKey: `${alphabet}x` })).toMatchObject({ issue: 'too_long' });
    expect(details({ ...valid, clientNote: 'x'.repeat(L.clientNoteMax + 1) })).toMatchObject({
      field: 'clientNote',
      issue: 'too_long',
    });
  });

  it.each([
    [{ tenantId: 'a/b' }, 'tenantId', 'invalid'],
    [{ serviceId: '..' }, 'serviceId', 'invalid'],
    [{ variantId: 'x'.repeat(101) }, 'variantId', 'invalid'],
    [{ staffId: '__name__' }, 'staffId', 'invalid'],
    [{ date: '2027-13-01' }, 'date', 'invalid'],
    [{ startMin: Number.NaN }, 'startMin', 'invalid'],
    [{ startMin: 1440 }, 'startMin', 'invalid'],
    [{ clientName: 'A' }, 'clientName', 'too_short'],
    [{ clientPhone: '12345' }, 'clientPhone', 'invalid'],
    [{ clientEmail: 'bez-malpy' }, 'clientEmail', 'invalid'],
    [{ clientNote: 'a\u0007b' }, 'clientNote', 'invalid'],
    [{ consent: 'true' }, 'consent', 'invalid'],
    [{ consent: false }, 'consent', 'required'],
    [{ idempotencyKey: 'klucz/ze/ukosnikiem-01' }, 'idempotencyKey', 'invalid'],
  ] as const)('odrzuca %j → %s / %s', (overrides, field, issue) => {
    expect(details({ ...valid, ...overrides })).toEqual({ code: 'validation', field, issue });
  });

  it('klucz idempotencji musi wyglądać na losowy: co najmniej 10 różnych znaków', () => {
    const invalid = { code: 'validation', field: 'idempotencyKey', issue: 'invalid' };
    expect(details({ ...valid, idempotencyKey: 'a'.repeat(36) })).toEqual(invalid);
    expect(details({ ...valid, idempotencyKey: 'abcabcabcabcabcabcabcabcabc' })).toEqual(invalid);
    expect(details({ ...valid, idempotencyKey: '000000000000000000000000001234567' })).toEqual(invalid);
    // dokładnie 10 różnych znaków przechodzi
    expect(parseBookingInput({ ...valid, idempotencyKey: '0123456789012345678901' })).toBeTruthy();
    // crypto.randomUUID() z przeglądarki przechodzi zawsze
    for (let i = 0; i < 200; i += 1) {
      expect(parseBookingInput({ ...valid, idempotencyKey: crypto.randomUUID() })).toBeTruthy();
    }
  });

  it('minuta poza siatką przechodzi walidację — o siatce salonu decyduje silnik', () => {
    expect(parseBookingInput({ ...valid, startMin: 605 }).startMin).toBe(605);
  });

  it('błąd walidacji nie niesie wartości z żądania', () => {
    try {
      parseBookingInput({ ...valid, clientPhone: '12345', clientName: 'Testowa Żaneta' });
      expect.unreachable();
    } catch (error) {
      const text = `${String(error)} ${JSON.stringify((error as BookingError).details)}`;
      expect(text).not.toContain('12345');
      expect(text).not.toContain('Żaneta');
    }
  });
});

describe('kody błędów', () => {
  it('każdy kod z kontraktu ma status callable', () => {
    expect(Object.keys(STATUS_BY_CODE).sort()).toEqual(
      [
        ...new Set([...Model.CREATE_BOOKING_ERROR_CODES, ...Model.MANAGE_BOOKING_ERROR_CODES]),
      ].sort(),
    );
  });

  it('odmowy silnika dzielą się na „usługa" i „termin"', () => {
    for (const code of ['invalid_service', 'service_not_bookable', 'unknown_variant'] as const) {
      expect(refusalToError(code).details).toEqual({ code: 'service_not_bookable', reason: code });
    }
    for (const code of [
      'collision',
      'outside_hours',
      'too_soon',
      'beyond_horizon',
      'nonexistent_time',
      'off_grid',
      'staff_not_allowed',
      'invalid_schedule',
    ] as const) {
      expect(refusalToError(code).details).toEqual({ code: 'slot_unavailable', reason: code });
    }
  });
});
