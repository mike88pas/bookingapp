import { describe, expect, it } from 'vitest';
import { Model } from '@bookingapp/shared-types';
import {
  EMPTY_FORM,
  FORM_MESSAGES,
  RETRY_DELAYS_MS,
  SUBMIT_MESSAGES,
  bookingSignature,
  changeDeadlineLine,
  buildBookingRequest,
  clearBookingSession,
  dropIdempotencyKey,
  firstErrorField,
  formatInstantInZone,
  formatPhoneField,
  freeCancelUntilMs,
  hoursPhrase,
  idempotencyKeyFor,
  interpretFailure,
  isFunctionMissing,
  isRetryable,
  lastMinuteLine,
  loadDraft,
  newIdempotencyKey,
  noteHint,
  selfChangeLine,
  polishPhoneE164,
  readErrorDetails,
  saveDraft,
  slotNoticeMessage,
  validateField,
  validateForm,
  withRetries,
  type BookingTarget,
  type FormValues,
  type SessionStore,
} from './bookingForm';

// Numery FIKCYJNE (pula 500 000 00x, jak w seedzie).
const valid: FormValues = {
  name: 'Testowa Alicja',
  phone: '500 000 001',
  email: '',
  note: '',
  consent: true,
};

const target: BookingTarget = {
  tenantId: 'atelier-nouve',
  serviceId: 'strzyzenie-damskie',
  variantId: 'medium',
  staffId: 'kinga',
  date: '2026-12-15',
  startMin: 630,
};

const KEY = '0123456789abcdef0123456789abcdef';

function memoryStore(): NonNullable<SessionStore> & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

const brokenStore: NonNullable<SessionStore> = {
  getItem: () => {
    throw new Error('zablokowane');
  },
  setItem: () => {
    throw new Error('zablokowane');
  },
  removeItem: () => {
    throw new Error('zablokowane');
  },
};

/** Kolejne, różne klucze o poprawnym kształcie. */
function counterKeys() {
  let n = 0;
  const generate = () => `${KEY.slice(0, 24)}${String(++n).padStart(8, '0')}`;
  return { generate, count: () => n };
}

const serverError = (details: unknown, code = 'functions/failed-precondition') => ({
  code,
  message: 'treść dla logów',
  details,
});

describe('telefon', () => {
  it('przyjmuje 9 cyfr oraz wklejone +48, 0048, spacje i myślniki', () => {
    for (const input of [
      '500000001',
      '500 000 001',
      '500-000-001',
      '+48 500 000 001',
      '0048500000001',
      '  500000001 ',
    ]) {
      expect(polishPhoneE164(input)).toBe('+48500000001');
    }
  });

  it('odrzuca za krótkie, z literami i numery innych krajów', () => {
    expect(polishPhoneE164('50000000')).toBeNull();
    expect(polishPhoneE164('5000000012')).toBeNull();
    expect(polishPhoneE164('500 000 0a1')).toBeNull();
    expect(polishPhoneE164('+44 20 7946 0958')).toBeNull();
    expect(polishPhoneE164('')).toBeNull();
  });

  it('po opuszczeniu pola poprawny numer stoi bez przedrostka, błędny zostaje', () => {
    expect(formatPhoneField('+48500000001')).toBe('500 000 001');
    expect(formatPhoneField('0048 500-000-001')).toBe('500 000 001');
    expect(formatPhoneField('5000')).toBe('5000');
  });
});

describe('walidacja pól', () => {
  it('poprawny formularz nie ma błędów', () => {
    expect(validateForm(valid)).toEqual({});
    expect(firstErrorField({})).toBeNull();
  });

  it('pusty formularz: imię, telefon i zgoda; fokus na pierwsze błędne pole', () => {
    const errors = validateForm(EMPTY_FORM);
    expect(errors).toEqual({
      name: 'Wpisz imię.',
      phone: 'Wpisz numer telefonu — 9 cyfr.',
      consent: 'Zaznacz pole powyżej, żeby umówić wizytę.',
    });
    expect(firstErrorField(errors)).toBe('name');
    expect(firstErrorField({ consent: 'x', email: 'y' })).toBe('email');
  });

  it('imię: wystarczą 2 znaki, spacje się nie liczą, limit 100', () => {
    expect(validateField('name', { ...valid, name: 'Al' })).toBeNull();
    expect(validateField('name', { ...valid, name: ' A ' })).toBe('Wpisz co najmniej 2 litery.');
    expect(validateField('name', { ...valid, name: '   ' })).toBe('Wpisz imię.');
    expect(validateField('name', { ...valid, name: 'a'.repeat(100) })).toBeNull();
    expect(validateField('name', { ...valid, name: 'a'.repeat(101) })).toBe(
      FORM_MESSAGES.nameTooLong
    );
  });

  it('e-mail jest opcjonalny, ale wpisany musi wyglądać jak adres', () => {
    expect(validateField('email', { ...valid, email: '  ' })).toBeNull();
    expect(validateField('email', { ...valid, email: 'alicja@example.com' })).toBeNull();
    expect(validateField('email', { ...valid, email: 'alicja@example' })).toBe(FORM_MESSAGES.email);
    expect(validateField('email', { ...valid, email: 'alicja example.com' })).toBe(
      FORM_MESSAGES.email
    );
  });

  it('uwaga: limit 300 znaków po przycięciu', () => {
    expect(validateField('note', { ...valid, note: 'a'.repeat(300) })).toBeNull();
    expect(validateField('note', { ...valid, note: ` ${'a'.repeat(300)} ` })).toBeNull();
    expect(validateField('note', { ...valid, note: 'a'.repeat(301) })).toBe(
      FORM_MESSAGES.noteTooLong
    );
  });
});

describe('żądanie createBooking', () => {
  it('wysyła tylko pola kontraktu; telefon w E.164, puste pola pominięte', () => {
    const request = buildBookingRequest(
      target,
      { ...valid, name: '  Testowa   Alicja ', email: ' ', note: '  ' },
      KEY
    );
    expect(request).toEqual({
      tenantId: 'atelier-nouve',
      serviceId: 'strzyzenie-damskie',
      variantId: 'medium',
      staffId: 'kinga',
      date: '2026-12-15',
      startMin: 630,
      clientName: 'Testowa Alicja',
      clientPhone: '+48500000001',
      consent: true,
      idempotencyKey: KEY,
    });
  });

  it('dowolna osoba to `staffId: null` — pole jest w żądaniu', () => {
    const request = buildBookingRequest({ ...target, staffId: null }, valid, KEY);
    expect(request.staffId).toBeNull();
    expect('staffId' in request).toBe(true);
  });

  it('e-mail i uwaga trafiają do żądania przycięte', () => {
    const request = buildBookingRequest(
      target,
      { ...valid, email: ' alicja@example.com ', note: ' proszę o ciszę ' },
      KEY
    );
    expect(request.clientEmail).toBe('alicja@example.com');
    expect(request.clientNote).toBe('proszę o ciszę');
  });
});

describe('klucz idempotencji', () => {
  it('generator: 32 znaki, limity kontraktu, co najmniej 10 różnych znaków, bez powtórzeń', () => {
    const keys = new Set(Array.from({ length: 500 }, () => newIdempotencyKey()));
    expect(keys.size).toBe(500);
    expect(Model.CREATE_BOOKING_INPUT_LIMITS.idempotencyKeyMin).toBeGreaterThanOrEqual(22);
    for (const key of keys) {
      expect(key).toMatch(/^[a-f0-9]{32}$/);
      expect(key.length).toBeGreaterThanOrEqual(Model.CREATE_BOOKING_INPUT_LIMITS.idempotencyKeyMin);
      expect(key.length).toBeLessThanOrEqual(Model.CREATE_BOOKING_INPUT_LIMITS.idempotencyKeyMax);
      expect(new Set(key).size).toBeGreaterThanOrEqual(10);
    }
  });

  it('generator nie korzysta z Date.now ani Math.random', () => {
    const realNow = Date.now;
    const realRandom = Math.random;
    Date.now = () => {
      throw new Error('Date.now użyte w generatorze klucza');
    };
    Math.random = () => {
      throw new Error('Math.random użyte w generatorze klucza');
    };
    try {
      expect(newIdempotencyKey()).toMatch(/^[a-f0-9]{32}$/);
    } finally {
      Date.now = realNow;
      Math.random = realRandom;
    }
  });

  it('bez randomUUID generator sięga po getRandomValues', () => {
    const descriptor = Object.getOwnPropertyDescriptor(crypto, 'randomUUID');
    const prototype = Object.getPrototypeOf(crypto) as object;
    const inherited = Object.getOwnPropertyDescriptor(prototype, 'randomUUID');
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      const key = newIdempotencyKey();
      expect(key).toMatch(/^[a-f0-9]{32}$/);
      expect(newIdempotencyKey()).not.toBe(key);
    } finally {
      if (descriptor) Object.defineProperty(crypto, 'randomUUID', descriptor);
      else delete (crypto as { randomUUID?: unknown }).randomUUID;
      expect(inherited ?? descriptor).toBeDefined();
      expect(typeof crypto.randomUUID).toBe('function');
    }
  });

  it('ten sam podpis = ten sam klucz (ponowienie, także po odświeżeniu strony)', () => {
    const store = memoryStore();
    const keys = counterKeys();
    const signature = bookingSignature(target, valid);
    const first = idempotencyKeyFor(store, 'atelier-nouve', signature, keys.generate);
    expect(idempotencyKeyFor(store, 'atelier-nouve', signature, keys.generate)).toBe(first);
    expect(keys.count()).toBe(1);
  });

  it('nowy klucz przy zmianie terminu, usługi, wariantu, osoby albo numeru telefonu', () => {
    const base = bookingSignature(target, valid);
    const changed = [
      bookingSignature({ ...target, date: '2026-12-16' }, valid),
      bookingSignature({ ...target, startMin: 645 }, valid),
      bookingSignature({ ...target, serviceId: 'tonowanie' }, valid),
      bookingSignature({ ...target, variantId: 'long' }, valid),
      bookingSignature({ ...target, staffId: 'aga' }, valid),
      bookingSignature({ ...target, staffId: null }, valid),
      bookingSignature(target, { ...valid, phone: '500 000 002' }),
    ];
    expect(new Set([base, ...changed]).size).toBe(changed.length + 1);

    const store = memoryStore();
    const keys = counterKeys();
    const first = idempotencyKeyFor(store, 'atelier-nouve', base, keys.generate);
    for (const signature of changed) {
      expect(idempotencyKeyFor(store, 'atelier-nouve', signature, keys.generate)).not.toBe(first);
    }
    expect(keys.count()).toBe(changed.length + 1);
    // Powrót do pierwotnego wyboru też dostaje nowy klucz, nie stary.
    expect(idempotencyKeyFor(store, 'atelier-nouve', base, keys.generate)).not.toBe(first);
  });

  it('podpis nie zależy od zapisu numeru ani od imienia, e-maila i uwagi', () => {
    const base = bookingSignature(target, valid);
    expect(bookingSignature(target, { ...valid, phone: '+48 500-000-001' })).toBe(base);
    expect(bookingSignature(target, { ...valid, name: 'Inna', email: 'a@example.com' })).toBe(base);
  });

  it('klucz odrzucony przez serwer albo zużyty po sukcesie jest wymieniany', () => {
    const store = memoryStore();
    const keys = counterKeys();
    const signature = bookingSignature(target, valid);
    const first = idempotencyKeyFor(store, 'atelier-nouve', signature, keys.generate);
    dropIdempotencyKey(store, 'atelier-nouve');
    const second = idempotencyKeyFor(store, 'atelier-nouve', signature, keys.generate);
    expect(second).not.toBe(first);
    clearBookingSession(store, 'atelier-nouve');
    expect(idempotencyKeyFor(store, 'atelier-nouve', signature, keys.generate)).not.toBe(second);
  });

  it('zepsuty albo za krótki zapamiętany klucz nie jest używany; salony się nie mieszają', () => {
    const store = memoryStore();
    const signature = bookingSignature(target, valid);
    const other = KEY.split('').reverse().join('');
    store.setItem('bookingapp:idem:atelier-nouve', JSON.stringify({ signature, key: 'krotki' }));
    expect(idempotencyKeyFor(store, 'atelier-nouve', signature, () => KEY)).toBe(KEY);
    store.setItem('bookingapp:idem:atelier-nouve', '{zepsute');
    expect(idempotencyKeyFor(store, 'atelier-nouve', signature, () => other)).toBe(other);
    expect(idempotencyKeyFor(store, 'milosz-mma', signature, () => KEY)).toBe(KEY);
    expect(idempotencyKeyFor(store, 'atelier-nouve', signature, () => KEY)).toBe(other);
  });

  it('bez pamięci sesji (albo z zablokowaną) funkcje nie rzucają', () => {
    expect(idempotencyKeyFor(null, 't', 's', () => KEY)).toBe(KEY);
    expect(idempotencyKeyFor(brokenStore, 't', 's', () => KEY)).toBe(KEY);
    expect(() => dropIdempotencyKey(brokenStore, 't')).not.toThrow();
    expect(() => clearBookingSession(brokenStore, 't')).not.toThrow();
  });
});

describe('zapamiętane dane formularza', () => {
  it('pamięta imię, telefon, e-mail i uwagę — zgody nigdy', () => {
    const store = memoryStore();
    saveDraft(store, 'atelier-nouve', { ...valid, email: 'a@example.com', note: 'uwaga' });
    expect(loadDraft(store, 'atelier-nouve')).toEqual({
      name: 'Testowa Alicja',
      phone: '500 000 001',
      email: 'a@example.com',
      note: 'uwaga',
      consent: false,
    });
    expect([...store.data.values()].join('')).not.toContain('consent');
  });

  it('po udanej rezerwacji dane znikają; brak albo zepsuty wpis = pusty formularz', () => {
    const store = memoryStore();
    saveDraft(store, 'atelier-nouve', valid);
    clearBookingSession(store, 'atelier-nouve');
    expect(store.data.size).toBe(0);
    expect(loadDraft(store, 'atelier-nouve')).toEqual(EMPTY_FORM);
    store.setItem('bookingapp:form:atelier-nouve', 'nie-json');
    expect(loadDraft(store, 'atelier-nouve')).toEqual(EMPTY_FORM);
    expect(loadDraft(null, 'atelier-nouve')).toEqual(EMPTY_FORM);
    expect(loadDraft(brokenStore, 'atelier-nouve')).toEqual(EMPTY_FORM);
    expect(() => saveDraft(brokenStore, 'atelier-nouve', valid)).not.toThrow();
  });
});

describe('błędy serwera', () => {
  it('rodzaj błędu wyłącznie z details.code', () => {
    expect(readErrorDetails(serverError({ code: 'too_many_attempts' }))).toEqual({
      code: 'too_many_attempts',
    });
    expect(readErrorDetails(serverError({ code: 'cos_nowego' }))).toBeNull();
    expect(readErrorDetails(serverError(undefined))).toBeNull();
    expect(readErrorDetails(new Error('slot_unavailable'))).toBeNull();
    expect(readErrorDetails(null)).toBeNull();
  });

  it('ponawiamy tylko try_again i błędy bez kodu — ale nie brak funkcji', () => {
    expect(isRetryable(serverError({ code: 'try_again' }, 'functions/aborted'))).toBe(true);
    expect(isRetryable(serverError(undefined, 'functions/internal'))).toBe(true);
    expect(isRetryable(new Error('Failed to fetch'))).toBe(true);
    expect(isRetryable(serverError({ code: 'slot_unavailable', reason: 'collision' }))).toBe(false);
    expect(
      isRetryable(serverError({ code: 'validation', field: 'clientPhone', issue: 'invalid' }))
    ).toBe(false);
    expect(isRetryable(serverError(undefined, 'functions/not-found'))).toBe(false);
    expect(isRetryable(serverError(undefined, 'functions/unimplemented'))).toBe(false);
  });

  it('brak funkcji rozpoznajemy tylko bez details.code', () => {
    expect(isFunctionMissing(serverError(undefined, 'functions/not-found'))).toBe(true);
    expect(isFunctionMissing(serverError(undefined, 'functions/unimplemented'))).toBe(true);
    // `salon_unavailable` też ma status not-found, ale ma kod.
    expect(
      isFunctionMissing(serverError({ code: 'salon_unavailable' }, 'functions/not-found'))
    ).toBe(false);
    expect(isFunctionMissing(serverError(undefined, 'functions/internal'))).toBe(false);
    expect(isFunctionMissing(null)).toBe(false);
  });

  it('brak funkcji w chmurze: osobny komunikat z kontaktem, bez ponawiania', () => {
    const failure = interpretFailure(serverError(undefined, 'functions/not-found'), {
      hasPhone: true,
    });
    expect(failure).toEqual({
      kind: 'message',
      message: 'Rezerwacja online jest chwilowo niedostępna — zadzwoń lub napisz do salonu.',
      contact: true,
    });
    // Salon bez telefonu: bez „zadzwoń".
    expect(
      interpretFailure(serverError(undefined, 'functions/unimplemented'), { hasPhone: false })
    ).toEqual({
      kind: 'message',
      message: 'Rezerwacja online jest chwilowo niedostępna — napisz do salonu.',
      contact: true,
    });
  });

  it('termin niedostępny: powrót na krok terminu; „ktoś był szybszy" tylko dla collision', () => {
    const at = (reason: string) =>
      interpretFailure(serverError({ code: 'slot_unavailable', reason }), { hasPhone: true });
    expect(at('collision')).toEqual({ kind: 'slot', notice: 'collision' });
    for (const reason of [
      'too_soon',
      'outside_hours',
      'beyond_horizon',
      'off_grid',
      'invalid_schedule',
      'staff_not_allowed',
      'nonexistent_time',
      'powod_z_przyszlosci',
    ]) {
      expect(at(reason)).toEqual({ kind: 'slot', notice: 'gone' });
    }
    expect(slotNoticeMessage('collision')).toContain('ktoś zarezerwował');
    expect(slotNoticeMessage('gone')).toContain('nie jest już dostępny');
    expect(slotNoticeMessage('gone')).toContain('Twoje dane są zapamiętane');
  });

  it('błąd walidacji trafia pod właściwe pole', () => {
    const at = (field: string, issue = 'invalid') =>
      interpretFailure(
        serverError({ code: 'validation', field, issue }, 'functions/invalid-argument'),
        { hasPhone: true }
      );
    expect(at('clientName', 'too_short')).toEqual({
      kind: 'field',
      field: 'name',
      message: FORM_MESSAGES.nameTooShort,
    });
    expect(at('clientName', 'required')).toEqual({
      kind: 'field',
      field: 'name',
      message: FORM_MESSAGES.name,
    });
    expect(at('clientName', 'too_long')).toEqual({
      kind: 'field',
      field: 'name',
      message: FORM_MESSAGES.nameTooLong,
    });
    // Numer odrzucony przez serwer przeszedł już walidację 9 cyfr w przeglądarce.
    expect(at('clientPhone')).toEqual({
      kind: 'field',
      field: 'phone',
      message: 'Sprawdź numer telefonu — nie udało się go przyjąć.',
    });
    expect(FORM_MESSAGES.phone).toBe('Wpisz numer telefonu — 9 cyfr.');
    expect(at('clientEmail')).toEqual({
      kind: 'field',
      field: 'email',
      message: FORM_MESSAGES.email,
    });
    expect(at('clientNote', 'too_long')).toEqual({
      kind: 'field',
      field: 'note',
      message: FORM_MESSAGES.noteTooLong,
    });
    expect(at('consent', 'required')).toEqual({
      kind: 'field',
      field: 'consent',
      message: FORM_MESSAGES.consent,
    });
  });

  it('odrzucony klucz idempotencji: nowy klucz przy następnej próbie', () => {
    expect(
      interpretFailure(
        serverError({ code: 'validation', field: 'idempotencyKey', issue: 'invalid' }),
        { hasPhone: true }
      )
    ).toEqual({ kind: 'message', message: SUBMIT_MESSAGES.network, retry: true, newKey: true });
  });

  it('zła data albo godzina w żądaniu = termin niedostępny; zła usługa = link do salonu', () => {
    const at = (field: string) =>
      interpretFailure(serverError({ code: 'validation', field, issue: 'invalid' }), {
        hasPhone: true,
      });
    expect(at('startMin')).toEqual({ kind: 'slot', notice: 'gone' });
    expect(at('date')).toEqual({ kind: 'slot', notice: 'gone' });
    expect(at('variantId')).toEqual({
      kind: 'message',
      message: SUBMIT_MESSAGES.serviceNotBookable,
      home: true,
    });
  });

  it('limit wizyt na numer: liczba z `limit`, odmiana, bez telefonu salonu inne zakończenie', () => {
    const at = (limit: number, hasPhone = true) =>
      interpretFailure(serverError({ code: 'phone_limit_reached', limit, activeCount: 9 }), {
        hasPhone,
      });
    expect(at(3)).toEqual({
      kind: 'message',
      message: 'Na ten numer są już umówione 3 wizyty. Kolejną umówisz telefonicznie.',
      contact: true,
    });
    expect((at(1) as { message: string }).message).toBe(
      'Na ten numer jest już umówiona 1 wizyta. Kolejną umówisz telefonicznie.'
    );
    expect((at(5, false) as { message: string }).message).toBe(
      'Na ten numer jest już umówionych 5 wizyt. Kolejną umówisz bezpośrednio w salonie.'
    );
    expect((at(3) as { message: string }).message).not.toContain('9');
  });

  it('pozostałe kody', () => {
    const at = (code: string) =>
      interpretFailure(serverError({ code, reason: 'x' }), { hasPhone: true });
    expect(at('online_booking_blocked')).toEqual({
      kind: 'message',
      message: SUBMIT_MESSAGES.blocked,
      contact: true,
    });
    expect(at('too_many_attempts')).toEqual({
      kind: 'message',
      message: SUBMIT_MESSAGES.tooManyAttempts,
    });
    expect(at('service_not_bookable')).toEqual({
      kind: 'message',
      message: SUBMIT_MESSAGES.serviceNotBookable,
      home: true,
    });
    expect(at('salon_unavailable')).toEqual({
      kind: 'message',
      message: SUBMIT_MESSAGES.salonUnavailable,
      home: true,
    });
    expect(at('try_again')).toEqual({
      kind: 'message',
      message: SUBMIT_MESSAGES.network,
      retry: true,
    });
    expect(interpretFailure(new Error('Failed to fetch'), { hasPhone: true })).toEqual({
      kind: 'message',
      message: SUBMIT_MESSAGES.network,
      retry: true,
    });
  });
});

describe('withRetries', () => {
  const noSleep = async () => {};

  it('najwyżej 2 ponowienia automatyczne, z odstępami ok. 1 s i 3 s', async () => {
    expect(RETRY_DELAYS_MS).toEqual([1000, 3000]);
    const slept: number[] = [];
    let calls = 0;
    await expect(
      withRetries(
        async () => {
          calls++;
          throw new Error('brak sieci');
        },
        { sleep: async (ms) => void slept.push(ms) }
      )
    ).rejects.toThrow('brak sieci');
    expect(calls).toBe(3);
    expect(slept).toEqual([1000, 3000]);
  });

  it('udane ponowienie zwraca wynik', async () => {
    let calls = 0;
    const result = await withRetries(
      async () => {
        if (++calls < 3) throw serverError({ code: 'try_again' }, 'functions/aborted');
        return 'ok';
      },
      { sleep: noSleep }
    );
    expect(result).toBe('ok');
    expect(calls).toBe(3);
  });

  it('błąd z kodem odmowy i brak funkcji nie są ponawiane', async () => {
    for (const error of [
      serverError({ code: 'slot_unavailable', reason: 'collision' }),
      serverError(undefined, 'functions/not-found'),
      serverError(undefined, 'functions/unimplemented'),
    ]) {
      let calls = 0;
      await expect(
        withRetries(
          async () => {
            calls++;
            throw error;
          },
          { sleep: noSleep }
        )
      ).rejects.toBe(error);
      expect(calls).toBe(1);
    }
  });
});

describe('termin bezpłatnego odwołania', () => {
  it('początek wizyty minus freeCancelMin, w strefie salonu', () => {
    // Wtorek 15 grudnia 10:30 w Warszawie = 09:30 UTC; doba wcześniej.
    const until = freeCancelUntilMs('2026-12-15', 630, 'Europe/Warsaw', 24 * 60);
    expect(until).toBe(Date.UTC(2026, 11, 14, 9, 30));
    expect(formatInstantInZone(until as number, 'Europe/Warsaw')).toBe('pon. 14 grudnia, 10:30');
  });

  it('przez zmianę czasu liczone w rzeczywistych minutach', () => {
    // Poniedziałek 29 marca 2027, 10:00 czasu letniego (08:00 UTC). Doba
    // wcześniej to niedziela zmiany czasu, 08:00 UTC = 10:00 czasu letniego.
    const until = freeCancelUntilMs('2027-03-29', 600, 'Europe/Warsaw', 24 * 60);
    expect(until).toBe(Date.UTC(2027, 2, 28, 8, 0));
    // Wtorek po zmianie czasu jesienią: 27 października 2026 jest już po niej,
    // więc sprawdzamy poniedziałek 26 października 10:00 (09:00 UTC) — doba
    // wcześniej to niedziela zmiany czasu, 09:00 UTC = 10:00 czasu zimowego.
    expect(freeCancelUntilMs('2026-10-26', 600, 'Europe/Warsaw', 24 * 60)).toBe(
      Date.UTC(2026, 9, 25, 9, 0)
    );
  });

  it('salon bez terminu odwołania albo z zepsutymi danymi: brak linii', () => {
    expect(freeCancelUntilMs('2026-12-15', 630, 'Europe/Warsaw', 0)).toBeNull();
    expect(freeCancelUntilMs('2026-12-15', 630, 'Europe/Warsaw', undefined)).toBeNull();
    expect(freeCancelUntilMs('2026-12-15', 630, 'Europe/Warsaw', -60)).toBeNull();
    expect(freeCancelUntilMs('2026-12-15', 630, 'Europe/Warsaw', Number.NaN)).toBeNull();
    expect(freeCancelUntilMs('2026-12-15', 630, 'Nie/Istnieje', 60)).toBeNull();
  });
});

describe('teksty o terminie zmiany i odwołania (bez słowa „bezpłatnie")', () => {
  it('linia z terminem: z telefonem „zadzwoń", bez telefonu „napisz do nas"', () => {
    expect(changeDeadlineLine('niedz. 13 grudnia, 14:00', 'phone')).toBe(
      'Termin zmienisz albo odwołasz online do: niedz. 13 grudnia, 14:00. Później zadzwoń.'
    );
    expect(changeDeadlineLine('niedz. 13 grudnia, 14:00', 'message')).toBe(
      'Termin zmienisz albo odwołasz online do: niedz. 13 grudnia, 14:00. Później napisz do nas.'
    );
    expect(changeDeadlineLine('x', 'none')).toBe(
      'Termin zmienisz albo odwołasz online do: x. Później daj nam znać w salonie.'
    );
  });

  it('wizyta w oknie krótszym niż termin: liczba godzin z ustawień salonu', () => {
    expect(lastMinuteLine(24 * 60, 'phone')).toBe(
      'To wizyta na najbliższe 24 godziny — online nie da się jej już zmienić ani odwołać. W razie czego zadzwoń.'
    );
    expect(lastMinuteLine(12 * 60, 'message')).toBe(
      'To wizyta na najbliższe 12 godzin — online nie da się jej już zmienić ani odwołać. W razie czego napisz do nas.'
    );
    expect(lastMinuteLine(48 * 60, 'none')).toContain('najbliższe 48 godzin —');
  });

  it('odmiana godzin', () => {
    expect(hoursPhrase(60)).toBe('1 godzinę');
    expect(hoursPhrase(2 * 60)).toBe('2 godziny');
    expect(hoursPhrase(5 * 60)).toBe('5 godzin');
    expect(hoursPhrase(12 * 60)).toBe('12 godzin');
    expect(hoursPhrase(22 * 60)).toBe('22 godziny');
    expect(hoursPhrase(24 * 60)).toBe('24 godziny');
    expect(hoursPhrase(90)).toBe('1 godz. 30 min');
    expect(hoursPhrase(45)).toBe('45 min');
  });

  it('żaden tekst nie mówi „zadzwoń", gdy salon nie ma telefonu, ani „bezpłatnie"', () => {
    const texts = (['message', 'none'] as const).flatMap((way) => [
      changeDeadlineLine('x', way),
      lastMinuteLine(1440, way),
      noteHint(way, 'Np. przykład.'),
    ]);
    for (const text of texts) expect(text).not.toMatch(/zadzwoń|telefon/i);
    for (const text of [...texts, changeDeadlineLine('x', 'phone'), lastMinuteLine(1440, 'phone')]) {
      expect(text).not.toMatch(/bezpłatn/i);
    }
  });

  it('podpowiedź pod wiadomością dla salonu: przykład z konfiguracji salonu + zdanie o zdrowiu', () => {
    expect(noteHint('phone', 'Np. przyniosę zdjęcie fryzury.')).toBe(
      'Np. przyniosę zdjęcie fryzury. O alergiach i zdrowiu nie pisz tutaj — zadzwoń przed wizytą albo powiedz nam w salonie.'
    );
    expect(noteHint('message', 'Np. przyniosę zdjęcie fryzury.')).toBe(
      'Np. przyniosę zdjęcie fryzury. O alergiach i zdrowiu nie pisz tutaj — napisz do nas przed wizytą albo powiedz nam w salonie.'
    );
    expect(noteHint('none', null)).toBe(
      'O alergiach i zdrowiu nie pisz tutaj — powiedz nam o nich w salonie.'
    );
  });
});

describe('limit rezerwacji online salonu', () => {
  const at = (details: unknown, hasPhone: boolean) =>
    interpretFailure(serverError(details, 'functions/resource-exhausted'), { hasPhone });

  it('too_many_attempts ze scope „salon": kontakt z salonem zamiast czekania', () => {
    expect(at({ code: 'too_many_attempts', scope: 'salon' }, true)).toEqual({
      kind: 'message',
      message: 'Rezerwacja online jest w tej chwili niedostępna — zadzwoń do salonu.',
      contact: true,
    });
    expect(at({ code: 'too_many_attempts', scope: 'salon' }, false)).toEqual({
      kind: 'message',
      message: 'Rezerwacja online jest w tej chwili niedostępna — napisz do salonu.',
      contact: true,
    });
  });

  it('bez scope: „Spróbuj ponownie za kilka minut."', () => {
    expect(at({ code: 'too_many_attempts' }, true)).toEqual({
      kind: 'message',
      message: 'Spróbuj ponownie za kilka minut.',
    });
  });
});

describe('zdanie o samodzielnej zmianie wizyty przed wysłaniem', () => {
  // Wtorek 15 grudnia 2026, 10:30 w Warszawie = 09:30 UTC.
  const visit = { date: '2026-12-15', startMin: 630, timezone: 'Europe/Warsaw', way: 'none' as const };
  const weekBefore = Date.UTC(2026, 11, 8, 9, 30);

  it('freeCancelMin 0: do chwili rozpoczęcia, bez daty i godziny wizyty', () => {
    const line = selfChangeLine({ ...visit, freeCancelMin: 0, now: weekBefore });
    expect(line).toBe('Wizytę możesz odwołać albo przełożyć do chwili jej rozpoczęcia.');
    expect(line).not.toMatch(/\d/);
    // Także kwadrans przed wizytą — nadal można.
    expect(
      selfChangeLine({ ...visit, freeCancelMin: 0, now: Date.UTC(2026, 11, 15, 9, 15) })
    ).toBe(line);
    // Kanał kontaktu niczego nie zmienia: nie odsyłamy do telefonu.
    expect(selfChangeLine({ ...visit, way: 'phone', freeCancelMin: 0, now: weekBefore })).toBe(line);
  });

  it('wartość dodatnia: termin jako data i godzina w strefie salonu (inne salony)', () => {
    expect(selfChangeLine({ ...visit, way: 'phone', freeCancelMin: 24 * 60, now: weekBefore })).toBe(
      'Termin zmienisz albo odwołasz online do: pon. 14 grudnia, 10:30. Później zadzwoń.'
    );
  });

  it('wartość dodatnia i termin już minął: wizyta „na ostatnią chwilę"', () => {
    expect(
      selfChangeLine({
        ...visit,
        way: 'message',
        freeCancelMin: 24 * 60,
        now: Date.UTC(2026, 11, 14, 12, 0),
      })
    ).toBe(
      'To wizyta na najbliższe 24 godziny — online nie da się jej już zmienić ani odwołać. W razie czego napisz do nas.'
    );
  });

  it('brak albo zepsute ustawienie: żadnej obietnicy', () => {
    for (const freeCancelMin of [undefined, null, -60, Number.NaN, '0']) {
      expect(selfChangeLine({ ...visit, freeCancelMin, now: weekBefore })).toBeNull();
    }
  });
});
