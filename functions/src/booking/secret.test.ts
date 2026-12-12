import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EMULATOR_HMAC_KEY, MIN_HMAC_KEY_LENGTH } from './identifiers';
import { BOOKING_HMAC_KEY, bookingHmacKey } from './secret';

const REAL_LOOKING = 'k'.repeat(16) + 'Zx9-Qw7_'.repeat(4); // 48 znaków, nie jest sekretem

describe('bookingHmacKey', () => {
  const saved = { emulator: process.env.FUNCTIONS_EMULATOR, key: process.env.BOOKING_HMAC_KEY };

  beforeEach(() => {
    delete process.env.FUNCTIONS_EMULATOR;
    delete process.env.BOOKING_HMAC_KEY;
  });

  afterEach(() => {
    for (const [name, value] of [
      ['FUNCTIONS_EMULATOR', saved.emulator],
      ['BOOKING_HMAC_KEY', saved.key],
    ] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  it('sekret nazywa się BOOKING_HMAC_KEY', () => {
    expect(BOOKING_HMAC_KEY.name).toBe('BOOKING_HMAC_KEY');
  });

  describe('chmura (bez FUNCTIONS_EMULATOR)', () => {
    it('zwraca wartość sekretu', () => {
      process.env.BOOKING_HMAC_KEY = REAL_LOOKING;
      expect(bookingHmacKey()).toBe(REAL_LOOKING);
    });

    it('brak sekretu to błąd — bez wartości zastępczej', () => {
      expect(() => bookingHmacKey()).toThrow('BOOKING_HMAC_KEY is not configured');
    });

    it.each([
      ['pusty', ''],
      ['za krótki', 'x'.repeat(MIN_HMAC_KEY_LENGTH - 1)],
      ['klucz testowy z repozytorium', EMULATOR_HMAC_KEY],
    ])('sekret %s to błąd', (_name, value) => {
      process.env.BOOKING_HMAC_KEY = value;
      expect(() => bookingHmacKey()).toThrow('BOOKING_HMAC_KEY is not configured');
    });

    it('komunikat błędu nie cytuje wartości sekretu', () => {
      process.env.BOOKING_HMAC_KEY = 'krotki-ale-tajny';
      expect(() => bookingHmacKey()).not.toThrow(/krotki/);
      expect(() => bookingHmacKey()).toThrow();
    });

    it.each(['false', '1', 'TRUE', ''])('FUNCTIONS_EMULATOR="%s" nie włącza trybu emulatora', (flag) => {
      process.env.FUNCTIONS_EMULATOR = flag;
      expect(() => bookingHmacKey()).toThrow();
    });
  });

  describe('emulator (FUNCTIONS_EMULATOR=true)', () => {
    beforeEach(() => {
      process.env.FUNCTIONS_EMULATOR = 'true';
    });

    it('bez sekretu używa klucza testowego', () => {
      expect(bookingHmacKey()).toBe(EMULATOR_HMAC_KEY);
    });

    it('wartość z .secret.local ma pierwszeństwo, jeśli jest dość długa', () => {
      process.env.BOOKING_HMAC_KEY = REAL_LOOKING;
      expect(bookingHmacKey()).toBe(REAL_LOOKING);
      process.env.BOOKING_HMAC_KEY = 'za-krotki';
      expect(bookingHmacKey()).toBe(EMULATOR_HMAC_KEY);
    });
  });
});
