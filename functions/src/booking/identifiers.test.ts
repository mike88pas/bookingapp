import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  bookingIdFor,
  clientIdFor,
  EMULATOR_HMAC_KEY,
  hashManageToken,
  manageTokenFor,
} from './identifiers';

const KEY = EMULATOR_HMAC_KEY;
const OTHER_KEY = 'inny-klucz-do-testow-jednostkowych-0000000001';
// Numery fikcyjne.
const PHONE = '+48500000001';

describe('clientIdFor', () => {
  it('to HMAC-SHA256 z `tenantId|telefon` podkluczem `client-id`, zapisany szesnastkowo', () => {
    const subKey = createHmac('sha256', KEY).update('bookingapp/client-id/v1').digest();
    const expected = createHmac('sha256', subKey).update('salon-a|+48500000001').digest('hex');
    // Nie jest to HMAC samym kluczem głównym.
    expect(expected).not.toBe(
      createHmac('sha256', KEY).update('salon-a|+48500000001').digest('hex'),
    );
    expect(clientIdFor('salon-a', PHONE, KEY)).toBe(expected);
    expect(expected).toMatch(/^[0-9a-f]{64}$/);
  });

  it('jest powtarzalny, a różni się dla innego salonu, numeru i klucza', () => {
    const id = clientIdFor('salon-a', PHONE, KEY);
    expect(clientIdFor('salon-a', PHONE, KEY)).toBe(id);
    expect(clientIdFor('salon-b', PHONE, KEY)).not.toBe(id);
    expect(clientIdFor('salon-a', '+48500000002', KEY)).not.toBe(id);
    expect(clientIdFor('salon-a', PHONE, OTHER_KEY)).not.toBe(id);
  });

  it('nie jest gołym skrótem numeru (dawne clientIdFromPhone)', () => {
    const bare = createHash('sha256').update(PHONE).digest('hex');
    expect(clientIdFor('salon-a', PHONE, KEY)).not.toBe(bare);
  });

  it('odrzuca numer spoza E.164, pusty salon i za krótki klucz', () => {
    expect(() => clientIdFor('salon-a', '500000001', KEY)).toThrow(RangeError);
    expect(() => clientIdFor('salon-a', '+48 500 000 001', KEY)).toThrow(RangeError);
    expect(() => clientIdFor('', PHONE, KEY)).toThrow(RangeError);
    expect(() => clientIdFor('salon-a', PHONE, 'krotki')).toThrow(RangeError);
    expect(() => clientIdFor('salon-a', PHONE, undefined as unknown as string)).toThrow(RangeError);
  });

  it('komunikat błędu nie zawiera numeru telefonu', () => {
    try {
      clientIdFor('salon-a', '500000001', KEY);
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain('500000001');
    }
  });
});

describe('bookingIdFor i manageTokenFor', () => {
  const clientId = clientIdFor('salon-a', PHONE, KEY);
  const idem = 'klucz-idempotencji-0001';

  it('id rezerwacji: 32 znaki szesnastkowe, powtarzalne dla tej samej próby', () => {
    const id = bookingIdFor('salon-a', clientId, idem, KEY);
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(bookingIdFor('salon-a', clientId, idem, KEY)).toBe(id);
  });

  it('id rezerwacji różni się dla innego klucza idempotencji, klientki, salonu i klucza serwera', () => {
    const id = bookingIdFor('salon-a', clientId, idem, KEY);
    expect(bookingIdFor('salon-a', clientId, 'klucz-idempotencji-0002', KEY)).not.toBe(id);
    expect(bookingIdFor('salon-a', clientIdFor('salon-a', '+48500000002', KEY), idem, KEY)).not.toBe(id);
    expect(bookingIdFor('salon-b', clientId, idem, KEY)).not.toBe(id);
    expect(bookingIdFor('salon-a', clientId, idem, OTHER_KEY)).not.toBe(id);
  });

  it('granice pól nie dają się przesunąć (a|b + c ≠ a + b|c)', () => {
    expect(bookingIdFor('a|b', 'c', idem, KEY)).not.toBe(bookingIdFor('a', 'b|c', idem, KEY));
    expect(bookingIdFor('a', 'bc', idem, KEY)).not.toBe(bookingIdFor('ab', 'c', idem, KEY));
  });

  it('token: 43 znaki base64url (256 bitów), powtarzalny, zależny od każdego składnika', () => {
    const bookingId = bookingIdFor('salon-a', clientId, idem, KEY);
    const token = manageTokenFor('salon-a', bookingId, idem, KEY);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(manageTokenFor('salon-a', bookingId, idem, KEY)).toBe(token);
    expect(manageTokenFor('salon-a', bookingId, 'klucz-idempotencji-0002', KEY)).not.toBe(token);
    expect(manageTokenFor('salon-a', 'inna-rezerwacja', idem, KEY)).not.toBe(token);
    expect(manageTokenFor('salon-a', bookingId, idem, OTHER_KEY)).not.toBe(token);
    // Token nie jest żadnym z identyfikatorów ani ich prostą pochodną.
    expect(token).not.toContain(bookingId);
  });

  it('skrót tokenu to SHA-256 szesnastkowo i nie zdradza tokenu', () => {
    const token = manageTokenFor('salon-a', 'rezerwacja-1', idem, KEY);
    const hash = hashManageToken(token);
    expect(hash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(hash).not.toContain(token);
    expect(() => hashManageToken('')).toThrow(RangeError);
  });

  it('puste składniki są błędem wywołania', () => {
    expect(() => bookingIdFor('salon-a', clientId, '', KEY)).toThrow(RangeError);
    expect(() => bookingIdFor('salon-a', '', idem, KEY)).toThrow(RangeError);
    expect(() => manageTokenFor('salon-a', '', idem, KEY)).toThrow(RangeError);
    expect(() => manageTokenFor('salon-a', 'rezerwacja-1', idem, 'krotki')).toThrow(RangeError);
  });
});
