// Testy `createBooking` wobec emulatora Firestore, bez warstwy HTTP.
// Uruchamianie: `npm run test:functions` (zwykłe `npm test` ich nie obejmuje).
import { Timestamp } from 'firebase-admin/firestore';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { zonedToInstant } from '@bookingapp/booking-core';
import { Model } from '@bookingapp/shared-types';
import { BookingConfigError } from '../src/booking/errors';
import type { BookingErrorDetails } from '../src/booking/errors';
import { clientIdFor, hashManageToken } from '../src/booking/identifiers';
import {
  KINGA,
  book,
  bookingsOf,
  call,
  clearFirestore,
  clientsOf,
  closeDb,
  countDocs,
  DATE,
  dumpDatabase,
  dayOf,
  db,
  expectConsistent,
  hm,
  INACTIVE_STAFF,
  KEY,
  AGA,
  LIMITS,
  NOW,
  OTHER_SALON,
  phone,
  refusal,
  request,
  SALON,
  SERVICES,
  seedSalons,
  TZ,
  WEEKLY,
} from './emulator';

const { paths } = Model;

/** Chwila, względem której sprawdzamy zgodność po teście (testy z innym zegarem ją zmieniają). */
let consistencyNow = NOW;

beforeEach(async () => {
  consistencyNow = NOW;
  await clearFirestore();
  await seedSalons();
});

// Kryterium zadania: po KAŻDYM teście rezerwacje, dokumenty dni i karty klientek są zgodne.
afterEach(async () => {
  await expectConsistent(SALON, consistencyNow);
  await expectConsistent(OTHER_SALON, consistencyNow);
});

afterAll(async () => {
  await closeDb();
});

const EMPTY = { bookings: 0, clients: 0, days: 0 };

// ============================================================
describe('udana rezerwacja', () => {
  it('zapisuje rezerwację, dokument dnia i kartę klientki w jednej transakcji', async () => {
    const response = await book(
      request({
        clientName: '  Testowa   Alicja ',
        clientPhone: '500 000-001',
        clientEmail: ' alicja@example.test ',
        clientNote: ' Proszę o cieplejszy odcień. ',
      }),
    );

    expect(response).toEqual({
      bookingId: expect.stringMatching(/^[0-9a-f]{32}$/),
      manageToken: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      staffId: KINGA,
      staffName: 'Kinga Testowa',
      serviceId: 'strzyzenie',
      serviceName: 'Strzyżenie testowe',
      variantId: 'short',
      variantLabel: 'Krótkie',
      date: DATE,
      startMin: hm(10),
      endMin: hm(10, 45),
      priceGr: 12000,
      priceType: 'fixed',
      // 24 h przed 10:00 w piątek czasu warszawskiego (zima, UTC+1)
      freeCancelUntilMs: Date.parse('2027-01-14T09:00:00Z'),
      preVisitNote: null,
    });

    const clientId = clientIdFor(SALON, '+48500000001', KEY);

    // --- rezerwacja ---
    const [booking] = await bookingsOf();
    expect(booking).toEqual({
      id: response.bookingId,
      tenantId: SALON,
      staffId: KINGA,
      staffName: 'Kinga Testowa',
      clientId,
      clientName: 'Testowa Alicja',
      clientPhone: '+48500000001',
      clientEmail: 'alicja@example.test',
      serviceId: 'strzyzenie',
      serviceName: 'Strzyżenie testowe',
      variantId: 'short',
      variantLabel: 'Krótkie',
      segments: [{ kind: 'work', startMin: hm(10), endMin: hm(10, 45) }],
      bufferAfterMin: 0,
      priceGr: 12000,
      priceType: 'fixed',
      date: DATE,
      startMin: hm(10),
      endMin: hm(10, 45),
      startAt: Timestamp.fromMillis(zonedToInstant(DATE, hm(10), TZ)),
      endAt: Timestamp.fromMillis(zonedToInstant(DATE, hm(10, 45), TZ)),
      status: 'confirmed',
      source: 'online',
      clientNote: 'Proszę o cieplejszy odcień.',
      manageTokenHash: hashManageToken(response.manageToken),
      createdAt: expect.any(Timestamp),
      updatedAt: expect.any(Timestamp),
    });
    // 10:00 w Warszawie zimą = 09:00 UTC
    expect(booking.startAt.toDate().toISOString()).toBe('2027-01-15T09:00:00.000Z');
    // W bazie jest tylko skrót tokenu.
    expect(JSON.stringify(booking)).not.toContain(response.manageToken);
    expect((await db().doc(paths.booking(SALON, response.bookingId)).get()).exists).toBe(true);

    // --- dokument dnia: bez danych osobowych ---
    const day = await dayOf(KINGA);
    expect(day).toEqual({
      date: DATE,
      staffId: KINGA,
      busy: [{ startMin: hm(10), endMin: hm(10, 45), kind: 'work', ref: response.bookingId }],
      updatedAt: expect.any(Timestamp),
    });
    const publicJson = JSON.stringify(day);
    for (const secret of ['Alicja', '500000001', 'alicja@', 'odcień', clientId]) {
      expect(publicJson).not.toContain(secret);
    }

    // --- karta klientki ---
    const [client] = await clientsOf();
    expect(client).toEqual({
      id: clientId,
      name: 'Testowa Alicja',
      phone: '+48500000001',
      email: 'alicja@example.test',
      noShowCount: 0,
      onlineBookingBlocked: false,
      source: 'online',
      upcomingBookings: [{ bookingId: response.bookingId, date: DATE, endMin: hm(10, 45) }],
      createdAt: expect.any(Timestamp),
      updatedAt: expect.any(Timestamp),
    });
    expect((await db().doc(paths.client(SALON, clientId)).get()).exists).toBe(true);

    expect(await countDocs()).toEqual({ bookings: 1, clients: 1, days: 1 });
  });

  it('ignoruje cenę, czas, nazwy i id podane z przeglądarki', async () => {
    const response = await book({
      ...request(),
      priceGr: 1,
      priceType: 'fixed',
      durationMin: 5,
      endMin: hm(10, 5),
      segments: [{ kind: 'work', startMin: hm(10), endMin: hm(10, 5) }],
      bufferAfterMin: 0,
      serviceName: 'Za darmo',
      staffName: 'Ktoś inny',
      status: 'completed',
      source: 'panel',
      clientId: 'podstawiony',
      bookingId: 'podstawiony',
      startAt: 0,
    } as unknown as Model.CreateBookingRequest);

    expect(response).toMatchObject({ priceGr: 12000, endMin: hm(10, 45), staffName: 'Kinga Testowa' });
    const [booking] = await bookingsOf();
    expect(booking).toMatchObject({
      id: response.bookingId,
      priceGr: 12000,
      priceType: 'fixed',
      endMin: hm(10, 45),
      serviceName: 'Strzyżenie testowe',
      staffName: 'Kinga Testowa',
      status: 'confirmed',
      source: 'online',
      clientId: clientIdFor(SALON, '+48500000001', KEY),
    });
    expect(booking.id).not.toBe('podstawiony');
    expect(Object.keys(booking)).not.toContain('durationMin');
  });

  it('wariant z ceną „od" i bez kwoty: cena null, typ from; pola opcjonalne nie powstają', async () => {
    const response = await book(request({ variantId: 'long' }));
    expect(response).toMatchObject({ priceGr: null, priceType: 'from', endMin: hm(11, 15) });
    const [booking] = await bookingsOf();
    expect(booking.priceGr).toBeNull();
    expect(Object.keys(booking)).not.toContain('clientEmail');
    expect(Object.keys(booking)).not.toContain('clientNote');
    const [client] = await clientsOf();
    expect(Object.keys(client)).not.toContain('email');
  });

  it('usługa bezpłatna: cena 0 to liczba, nie „brak ceny" — w odpowiedzi, w rezerwacji i przy ponowieniu', async () => {
    await db()
      .doc(paths.service(SALON, 'bezplatna'))
      .set({
        ...SERVICES.strzyzenie,
        id: 'bezplatna',
        name: 'Konsultacja bezpłatna testowa',
        variants: [
          { id: 'default', label: 'Standard', segments: [{ kind: 'work', durationMin: 15 }], priceGr: 0, priceType: 'fixed' },
        ],
      });
    const raw = request({ serviceId: 'bezplatna', variantId: 'default' });
    const response = await book(raw);
    expect(response.priceGr).toBe(0);
    expect(response.priceType).toBe('fixed');
    expect(response.endMin).toBe(hm(10, 15));
    const [booking] = await bookingsOf();
    expect(booking.priceGr).toBe(0);
    expect(booking.priceGr).not.toBeNull();
    // Ponowienie tego samego żądania odtwarza odpowiedź z zapisanej rezerwacji.
    const replay = (await call(raw)).response;
    expect(replay.bookingId).toBe(response.bookingId);
    expect(replay.priceGr).toBe(0);
    expect(await countDocs()).toMatchObject({ bookings: 1 });
  });

  it('`freeCancelMin: 0`: termin samodzielnej zmiany to początek wizyty', async () => {
    await db().doc(paths.tenant(SALON)).update({ 'bookingLimits.freeCancelMin': 0 });
    const response = await book(request({ startMin: hm(14) }));
    expect(response.freeCancelUntilMs).toBe(zonedToInstant(DATE, hm(14), TZ));
  });

  it('zwraca preVisitNote usługi i termin bezpłatnego odwołania z limitów salonu', async () => {
    const response = await book(
      request({ serviceId: 'analiza', variantId: 'default', staffId: AGA, startMin: hm(14) }),
    );
    expect(response.preVisitNote).toBe('Przyjdź bez makijażu.');
    expect(response.freeCancelUntilMs).toBe(
      zonedToInstant(DATE, hm(14), TZ) - LIMITS.freeCancelMin * 60_000,
    );
  });

  it('wizyta kończąca się równo z zamknięciem jest przyjmowana', async () => {
    const response = await book(request({ startMin: hm(17, 15) }));
    expect(response.endMin).toBe(hm(18));
  });

  it('wynik i dane do logu nie zawierają danych osobowych', async () => {
    const raw = request({
      clientName: 'Testowa Żaneta',
      clientPhone: phone(77),
      clientEmail: 'zaneta@example.test',
      clientNote: 'Uwaga bardzo prywatna',
    });
    const outcome = await call(raw);
    const logged = JSON.stringify(outcome.log);
    for (const secret of ['Żaneta', '500000077', 'zaneta@', 'prywatna', raw.idempotencyKey]) {
      expect(logged).not.toContain(secret);
    }
    expect(Object.keys(outcome.log).sort()).toEqual(
      [
        'anyStaff',
        'attempts',
        'bookingId',
        'date',
        'serviceId',
        'staffId',
        'startMin',
        'tenantId',
        'variantId',
      ].sort(),
    );
    const details = await refusal({ ...raw, idempotencyKey: 'inny-klucz-proby-0000000001' });
    expect(details).toEqual({ code: 'slot_unavailable', reason: 'collision' });
  });
});

// ============================================================
describe('walidacja wejścia (przed transakcją)', () => {
  const cases: [string, Record<string, unknown>, BookingErrorDetails][] = [
    ['brak salonu', { tenantId: undefined }, v('tenantId', 'required')],
    ['salon ze ukośnikiem', { tenantId: 'a/b' }, v('tenantId', 'invalid')],
    ['salon nie jest napisem', { tenantId: 5 }, v('tenantId', 'invalid')],
    ['brak usługi', { serviceId: '' }, v('serviceId', 'required')],
    ['usługa ze ścieżką', { serviceId: '../x' }, v('serviceId', 'invalid')],
    ['brak wariantu', { variantId: null }, v('variantId', 'required')],
    ['brak pola osoby', { staffId: undefined }, v('staffId', 'required')],
    ['osoba pustym napisem', { staffId: '' }, v('staffId', 'required')],
    ['osoba nie jest napisem', { staffId: 7 }, v('staffId', 'invalid')],
    ['brak daty', { date: undefined }, v('date', 'required')],
    ['zły format daty', { date: '15.01.2027' }, v('date', 'invalid')],
    ['data nieistniejąca', { date: '2027-02-30' }, v('date', 'invalid')],
    ['data nie jest napisem', { date: 20270115 }, v('date', 'invalid')],
    ['brak minuty startu', { startMin: undefined }, v('startMin', 'required')],
    ['minuta jako napis', { startMin: '600' }, v('startMin', 'invalid')],
    ['minuta ułamkowa', { startMin: 600.5 }, v('startMin', 'invalid')],
    ['minuta ujemna', { startMin: -15 }, v('startMin', 'invalid')],
    ['minuta 1440', { startMin: 1440 }, v('startMin', 'invalid')],
    ['brak imienia', { clientName: undefined }, v('clientName', 'required')],
    ['imię z samych spacji', { clientName: '   ' }, v('clientName', 'required')],
    ['imię jednoliterowe', { clientName: ' A ' }, v('clientName', 'too_short')],
    ['imię za długie', { clientName: 'A'.repeat(101) }, v('clientName', 'too_long')],
    ['imię nie jest napisem', { clientName: { a: 1 } }, v('clientName', 'invalid')],
    ['imię ze znakiem sterującym', { clientName: 'Ala\u0000Test' }, v('clientName', 'invalid')],
    ['brak telefonu', { clientPhone: undefined }, v('clientPhone', 'required')],
    ['telefon pusty', { clientPhone: ' ' }, v('clientPhone', 'required')],
    ['telefon 8 cyfr', { clientPhone: '50000000' }, v('clientPhone', 'invalid')],
    ['telefon z literami', { clientPhone: '500 000 0O1' }, v('clientPhone', 'invalid')],
    ['telefon jako liczba', { clientPhone: 500000001 }, v('clientPhone', 'invalid')],
    ['telefon za długi', { clientPhone: '5'.repeat(31) }, v('clientPhone', 'too_long')],
    ['e-mail bez małpy', { clientEmail: 'alicja.example.test' }, v('clientEmail', 'invalid')],
    ['e-mail ze spacją', { clientEmail: 'ali cja@example.test' }, v('clientEmail', 'invalid')],
    ['e-mail za długi', { clientEmail: `${'a'.repeat(250)}@x.pl` }, v('clientEmail', 'too_long')],
    ['e-mail nie jest napisem', { clientEmail: 5 }, v('clientEmail', 'invalid')],
    ['uwaga za długa', { clientNote: 'x'.repeat(301) }, v('clientNote', 'too_long')],
    ['uwaga nie jest napisem', { clientNote: ['x'] }, v('clientNote', 'invalid')],
    ['brak zgody', { consent: undefined }, v('consent', 'required')],
    ['zgoda niezaznaczona', { consent: false }, v('consent', 'required')],
    ['zgoda jako napis', { consent: 'true' }, v('consent', 'invalid')],
    ['zgoda jako 1', { consent: 1 }, v('consent', 'invalid')],
    ['brak klucza idempotencji', { idempotencyKey: undefined }, v('idempotencyKey', 'required')],
    ['klucz za krótki', { idempotencyKey: 'abc' }, v('idempotencyKey', 'too_short')],
    ['klucz 21 znaków', { idempotencyKey: 'abcdefghij-0123456789' }, v('idempotencyKey', 'too_short')],
    ['klucz z jednej litery', { idempotencyKey: 'a'.repeat(36) }, v('idempotencyKey', 'invalid')],
    ['klucz-licznik', { idempotencyKey: '0000000000000000000000000017' }, v('idempotencyKey', 'invalid')],
    ['klucz za długi', { idempotencyKey: 'a'.repeat(65) }, v('idempotencyKey', 'too_long')],
    ['klucz ze spacją', { idempotencyKey: 'klucz ze spacja 0001' }, v('idempotencyKey', 'invalid')],
  ];

  function v(
    field: Model.CreateBookingField,
    issue: Model.CreateBookingFieldIssue,
  ): BookingErrorDetails {
    return { code: 'validation', field, issue };
  }

  it.each(cases)('%s', async (_name, overrides, expected) => {
    expect(await refusal(request(overrides))).toEqual(expected);
    expect(await countDocs()).toEqual(EMPTY);
  });

  it('przy kilku błędach zgłaszany jest pierwszy w kolejności formularza', async () => {
    const raw = request({ clientName: '', clientPhone: 'x', consent: false });
    expect(await refusal(raw)).toEqual(v('clientName', 'required'));
    expect(await refusal({ ...raw, clientName: 'Testowa Alicja' })).toEqual(
      v('clientPhone', 'invalid'),
    );
  });

  it('napis „dowolna" z adresu nie jest znacznikiem dowolnej osoby — to nieznane id osoby', async () => {
    expect(await refusal(request({ staffId: 'dowolna' }))).toEqual({
      code: 'slot_unavailable',
      reason: 'staff_not_allowed',
    });
  });

  it.each([null, undefined, 'napis', 5, [], [request()]])(
    'żądanie, które nie jest obiektem: %j',
    async (raw) => {
      expect(await refusal(raw)).toEqual(v('request', 'invalid'));
    },
  );

  it('przyjmuje telefon w każdym dozwolonym zapisie i zapisuje E.164', async () => {
    const forms = ['500000011', '+48 500 000 012', '0048-500-000-013', '+420 601 000 014'];
    const starts = [hm(9), hm(10), hm(11), hm(12)];
    for (const [i, clientPhone] of forms.entries()) {
      await book(request({ clientPhone, startMin: starts[i] }));
    }
    const phones = (await clientsOf()).map((c) => c.phone).sort();
    expect(phones).toEqual(['+420601000014', '+48500000011', '+48500000012', '+48500000013']);
  });

  it('pusty e-mail i pusta uwaga znaczą „brak"; uwaga może mieć 300 znaków i nowe linie', async () => {
    await book(request({ clientEmail: '', clientNote: '   ' }));
    await book(
      request({
        clientPhone: phone(2),
        startMin: hm(12),
        clientNote: `${'x'.repeat(149)}\n${'y'.repeat(150)}`,
      }),
    );
    const bookings = await bookingsOf();
    const first = bookings.find((b) => b.startMin === hm(10))!;
    const second = bookings.find((b) => b.startMin === hm(12))!;
    expect(Object.keys(first)).not.toContain('clientEmail');
    expect(Object.keys(first)).not.toContain('clientNote');
    expect(second.clientNote).toHaveLength(300);
  });
});

// ============================================================
describe('odmowy: termin', () => {
  it('termin zajęty: druga klientka na tę samą godzinę', async () => {
    await book(request());
    const before = await countDocs();
    expect(await refusal(request({ clientPhone: phone(2) }))).toEqual({
      code: 'slot_unavailable',
      reason: 'collision',
    });
    // Odmowa niczego nie zapisuje — także karty nowej klientki.
    expect(await countDocs()).toEqual(before);
  });

  it('termin nakładający się częściowo (10:30 przy wizycie 10:00–10:45)', async () => {
    await book(request());
    const details = await refusal(request({ clientPhone: phone(2), startMin: hm(10, 30) }));
    expect(details).toEqual({ code: 'slot_unavailable', reason: 'collision' });
    // Styk nie jest kolizją.
    await book(request({ clientPhone: phone(2), startMin: hm(10, 45) }));
    await book(request({ clientPhone: phone(3), startMin: hm(9, 15) }));
  });

  it.each([
    ['przed otwarciem', { startMin: hm(8) }, 'outside_hours'],
    ['wizyta wychodzi poza zamknięcie', { startMin: hm(17, 30) }, 'outside_hours'],
    ['dzień wolny (sobota)', { date: '2027-01-16' }, 'outside_hours'],
    ['poza siatką 15 min', { startMin: hm(10, 5) }, 'off_grid'],
    ['za godzinę — przed minimalnym wyprzedzeniem', { date: '2027-01-11', startMin: hm(13) }, 'too_soon'],
    ['dziś rano — w przeszłości', { date: '2027-01-11', startMin: hm(9) }, 'too_soon'],
    ['wczoraj', { date: '2027-01-08', startMin: hm(10) }, 'too_soon'],
    ['dzień za horyzontem (61. dzień)', { date: '2027-03-13' }, 'beyond_horizon'],
    ['osoba nie wykonuje tej usługi', { staffId: AGA }, 'staff_not_allowed'],
    ['osoba nie istnieje', { staffId: 'nikt' }, 'staff_not_allowed'],
    ['osoba z innego salonu', { staffId: 'obca-osoba' }, 'staff_not_allowed'],
  ] as const)('%s → slot_unavailable / %s', async (_name, overrides, reason) => {
    expect(await refusal(request(overrides))).toEqual({ code: 'slot_unavailable', reason });
    expect(await countDocs()).toEqual(EMPTY);
  });

  it('granice: równo z minimalnym wyprzedzeniem i ostatni dzień horyzontu są przyjmowane', async () => {
    // 12:00 + 120 min = 14:00 tego samego dnia
    await book(request({ date: '2027-01-11', startMin: hm(14) }));
    expect(await refusal(request({ date: '2027-01-11', startMin: hm(13, 45) }))).toEqual({
      code: 'slot_unavailable',
      reason: 'too_soon',
    });
    // 2027-01-11 + 60 dni = 2027-03-12 (piątek)
    await book(request({ clientPhone: phone(2), date: '2027-03-12' }));
  });

  it('godzina wycięta zmianą czasu (2027-03-28 02:30) → nonexistent_time', async () => {
    const now = Date.parse('2027-03-20T11:00:00Z');
    consistencyNow = now;
    const details = await refusal(request({ date: '2027-03-28', startMin: hm(2, 30) }), { now });
    expect(details).toEqual({ code: 'slot_unavailable', reason: 'nonexistent_time' });
  });

  it('osoba nieaktywna, choć wykonuje usługę → staff_not_allowed', async () => {
    const details = await refusal(
      request({ serviceId: 'tylko-nieaktywna', variantId: 'default', staffId: INACTIVE_STAFF }),
    );
    expect(details).toEqual({ code: 'slot_unavailable', reason: 'staff_not_allowed' });
    expect(await countDocs()).toEqual(EMPTY);
  });

  it('wyjątek zamykający dzień i wyjątek ze zmienionymi godzinami', async () => {
    const d = db();
    await d.doc(paths.exception(SALON, KINGA, DATE)).set({ date: DATE, type: 'closed' });
    expect(await refusal(request())).toEqual({ code: 'slot_unavailable', reason: 'outside_hours' });

    await d
      .doc(paths.exception(SALON, KINGA, DATE))
      .set({ date: DATE, type: 'custom', ranges: [{ startMin: hm(12), endMin: hm(15) }] });
    expect(await refusal(request())).toEqual({ code: 'slot_unavailable', reason: 'outside_hours' });
    await book(request({ startMin: hm(12) }), {});
  });

  it('zepsuty grafik albo wyjątek → invalid_schedule; brak grafiku → outside_hours', async () => {
    const d = db();
    await d.doc(paths.weeklyAvailability(SALON, KINGA)).set({ days: { fri: 'cały dzień' } });
    expect(await refusal(request())).toEqual({ code: 'slot_unavailable', reason: 'invalid_schedule' });

    await d.doc(paths.weeklyAvailability(SALON, KINGA)).set(WEEKLY);
    // Wyjątek z inną datą w środku niż w ścieżce.
    await d.doc(paths.exception(SALON, KINGA, DATE)).set({ date: '2027-01-14', type: 'closed' });
    expect(await refusal(request())).toEqual({ code: 'slot_unavailable', reason: 'invalid_schedule' });

    await d.doc(paths.exception(SALON, KINGA, DATE)).delete();
    await d.doc(paths.weeklyAvailability(SALON, KINGA)).delete();
    expect(await refusal(request())).toEqual({ code: 'slot_unavailable', reason: 'outside_hours' });
    expect(await countDocs()).toEqual(EMPTY);
  });

  it('blokada z panelu w dokumencie dnia koliduje z rezerwacją online', async () => {
    await db()
      .doc(paths.day(SALON, KINGA, DATE))
      .set({
        date: DATE,
        staffId: KINGA,
        busy: [{ startMin: hm(10, 30), endMin: hm(11), kind: 'block', ref: 'blokada-1' }],
      });
    expect(await refusal(request())).toEqual({ code: 'slot_unavailable', reason: 'collision' });
    // Wpisy, których nie zrobiła ta funkcja, zostają w dokumencie dnia nietknięte.
    const response = await book(request({ startMin: hm(11) }));
    expect((await dayOf(KINGA))!.busy).toEqual([
      { startMin: hm(10, 30), endMin: hm(11), kind: 'block', ref: 'blokada-1' },
      { startMin: hm(11), endMin: hm(11, 45), kind: 'work', ref: response.bookingId },
    ]);
  });
});

// ============================================================
describe('odmowy: usługa i salon', () => {
  it.each([
    ['usługa „na zapytanie"', { serviceId: 'na-zapytanie', variantId: 'default' }, 'service_not_bookable'],
    ['usługa wyłączona', { serviceId: 'wylaczona', variantId: 'default' }, 'service_not_bookable'],
    ['usługa nie istnieje', { serviceId: 'nie-ma-takiej' }, 'service_not_bookable'],
    ['usługa z cudzego salonu', { serviceId: 'obca', variantId: 'default' }, 'service_not_bookable'],
    ['nieznany wariant', { variantId: 'xl' }, 'unknown_variant'],
    ['zepsuty dokument usługi (czas poza siatką)', { serviceId: 'zepsuta', variantId: 'default' }, 'invalid_service'],
    ['usługa bez nazwy', { serviceId: 'bez-nazwy', variantId: 'default' }, 'invalid_service'],
  ] as const)('%s → service_not_bookable / %s', async (_name, overrides, reason) => {
    expect(await refusal(request(overrides))).toEqual({ code: 'service_not_bookable', reason });
    expect(await countDocs()).toEqual(EMPTY);
  });

  it('usługa z cudzego salonu nie działa także z osobą z cudzego salonu', async () => {
    const details = await refusal(
      request({ serviceId: 'obca', variantId: 'default', staffId: 'obca-osoba' }),
    );
    expect(details).toEqual({ code: 'service_not_bookable', reason: 'service_not_bookable' });
    expect(await countDocs(OTHER_SALON)).toMatchObject({ bookings: 0, clients: 0 });
  });

  it.each([
    'staffIds puste',
    'wariant bez segmentów',
    'cena ujemna',
    'bufor poza siatką',
    'dokument bez wariantów',
  ])('zepsuty dokument usługi: %s → invalid_service', async (name) => {
    const broken: Record<string, object> = {
      'staffIds puste': { staffIds: [] },
      'wariant bez segmentów': {
        variants: [{ id: 'default', label: 'S', segments: [], priceGr: null, priceType: 'fixed' }],
      },
      'cena ujemna': {
        variants: [
          {
            id: 'default',
            label: 'S',
            segments: [{ kind: 'work', durationMin: 60 }],
            priceGr: -1,
            priceType: 'fixed',
          },
        ],
      },
      'bufor poza siatką': { bufferAfterMin: 10 },
      'dokument bez wariantów': { variants: 'brak' },
    };
    await db().doc(paths.service(SALON, 'wspolna')).update(broken[name]);
    for (const staffId of [KINGA, null]) {
      const details = await refusal(
        request({ serviceId: 'wspolna', variantId: 'default', staffId }),
      );
      expect(details).toEqual({ code: 'service_not_bookable', reason: 'invalid_service' });
    }
    expect(await countDocs()).toEqual(EMPTY);
  });

  it('salon nie istnieje albo jest nieaktywny → salon_unavailable', async () => {
    expect(await refusal(request({ tenantId: 'nie-ma-salonu' }))).toEqual({
      code: 'salon_unavailable',
    });
    await db().doc(paths.tenant(SALON)).update({ active: false });
    expect(await refusal(request())).toEqual({ code: 'salon_unavailable' });
    expect(await countDocs()).toEqual(EMPTY);
  });

  it('zepsute ustawienia salonu albo indeks dnia to błąd serwera, nie odmowa dla klientki', async () => {
    const d = db();
    await d.doc(paths.tenant(SALON)).update({ 'bookingLimits.maxActiveBookingsPerPhone': 'trzy' });
    await expect(call(request())).rejects.toBeInstanceOf(BookingConfigError);
    await d.doc(paths.tenant(SALON)).update({ bookingLimits: LIMITS, timezone: 'Europa/Krosno' });
    await expect(call(request())).rejects.toBeInstanceOf(BookingConfigError);
    await d.doc(paths.tenant(SALON)).update({ timezone: TZ });

    // Indeks dnia, którego nie da się odczytać: odmowa zamiast zgadywania, co jest wolne.
    for (const busy of ['zajęte', [{ startMin: hm(11), endMin: hm(10), kind: 'work', ref: 'x' }], [null]]) {
      await d.doc(paths.day(SALON, KINGA, DATE)).set({ date: DATE, staffId: KINGA, busy });
      await expect(call(request())).rejects.toBeInstanceOf(BookingConfigError);
    }
    await d.doc(paths.day(SALON, KINGA, DATE)).delete();
    expect(await countDocs()).toEqual(EMPTY);
  });
});

// ============================================================
describe('dowolna osoba (staffId: null)', () => {
  const any = (overrides: Record<string, unknown> = {}) =>
    request({ serviceId: 'wspolna', variantId: 'default', staffId: null, ...overrides });

  it('przy dwóch wolnych osobach wybiera tę z mniejszym `order`, potem drugą, potem odmawia', async () => {
    const first = await book(any());
    expect(first).toMatchObject({ staffId: AGA, staffName: 'Aga Testowa' });

    const second = await book(any({ clientPhone: phone(2) }));
    expect(second).toMatchObject({ staffId: KINGA, staffName: 'Kinga Testowa' });

    expect(await refusal(any({ clientPhone: phone(3) }))).toEqual({
      code: 'slot_unavailable',
      reason: 'collision',
    });
    expect((await dayOf(AGA))!.busy.map((b) => b.ref)).toEqual([first.bookingId]);
    expect((await dayOf(KINGA))!.busy.map((b) => b.ref)).toEqual([second.bookingId]);
    expect(await countDocs()).toEqual({ bookings: 2, clients: 2, days: 2 });
  });

  it('wybiera osobę z mniejszą liczbą minut pracy w tym dniu', async () => {
    // Aga ma już 90 min analizy rano — termin 14:00 dostaje Kinga, choć ma większe `order`.
    await book(request({ serviceId: 'analiza', variantId: 'default', staffId: AGA, startMin: hm(9) }));
    const response = await book(any({ clientPhone: phone(2), startMin: hm(14) }));
    expect(response.staffId).toBe(KINGA);
  });

  it('pomija osobę zajętą w tym terminie', async () => {
    await book(request({ serviceId: 'wspolna', variantId: 'default', staffId: AGA }));
    const response = await book(any({ clientPhone: phone(2) }));
    expect(response.staffId).toBe(KINGA);
  });

  it('pomija osobę nieaktywną i osobę z zamkniętym dniem', async () => {
    await db().doc(paths.exception(SALON, AGA, DATE)).set({ date: DATE, type: 'closed' });
    const response = await book(any({ serviceId: 'z-nieaktywna' }));
    expect(response.staffId).toBe(KINGA);
    // Nieaktywna jest wolna, ale nie jest kandydatką: drugi termin już nie przechodzi.
    expect(await refusal(any({ serviceId: 'z-nieaktywna', clientPhone: phone(2) }))).toEqual({
      code: 'slot_unavailable',
      reason: 'collision',
    });
    expect(await dayOf(INACTIVE_STAFF)).toBeUndefined();
  });

  it('usługa, której wszystkie osoby są nieaktywne → staff_not_allowed', async () => {
    expect(await refusal(any({ serviceId: 'tylko-nieaktywna' }))).toEqual({
      code: 'slot_unavailable',
      reason: 'staff_not_allowed',
    });
  });

  it('nikt nie pracuje w tym terminie → outside_hours', async () => {
    expect(await refusal(any({ startMin: hm(8) }))).toEqual({
      code: 'slot_unavailable',
      reason: 'outside_hours',
    });
  });
});

// ============================================================
describe('klientka: limit, blokada, powrót', () => {
  it('czwarta aktywna rezerwacja na ten sam numer jest odrzucana (limit 3)', async () => {
    for (const startMin of [hm(9), hm(10), hm(11)]) await book(request({ startMin }));
    const before = await countDocs();

    expect(await refusal(request({ startMin: hm(12) }))).toEqual({
      code: 'phone_limit_reached',
      limit: 3,
    });
    // Ten sam numer w innym zapisie to ta sama klientka.
    expect(await refusal(request({ startMin: hm(12), clientPhone: '+48 500-000-001' }))).toMatchObject({
      code: 'phone_limit_reached',
    });
    expect(await countDocs()).toEqual(before);
    // Inny numer rezerwuje bez przeszkód.
    await book(request({ startMin: hm(12), clientPhone: phone(2) }));
  });

  it('limit salonu jest czytany z bazy', async () => {
    await db().doc(paths.tenant(SALON)).update({ 'bookingLimits.maxActiveBookingsPerPhone': 1 });
    await book(request());
    expect(await refusal(request({ startMin: hm(12) }))).toEqual({
      code: 'phone_limit_reached',
      limit: 1,
    });
  });

  it('wizyty, które już minęły, nie liczą się do limitu i znikają z karty', async () => {
    const first = [hm(9), hm(10), hm(11)];
    for (const startMin of first) await book(request({ startMin }));

    // Piątek 12:30 w Warszawie: wszystkie trzy wizyty z piątku rano już się skończyły.
    const later = Date.parse('2027-01-15T11:30:00Z');
    consistencyNow = later;
    const response = await book(request({ date: '2027-01-18', startMin: hm(10) }), { now: later });

    const [client] = await clientsOf();
    expect(client.upcomingBookings).toEqual([
      { bookingId: response.bookingId, date: '2027-01-18', endMin: hm(10, 45) },
    ]);
    expect(await bookingsOf()).toHaveLength(4);
  });

  it('wizyta w toku nadal liczy się do limitu (do swojego końca)', async () => {
    for (const startMin of [hm(9), hm(10), hm(11)]) await book(request({ startMin }));
    // Piątek 11:30: wizyta 11:00–11:45 trwa, dwie wcześniejsze minęły → aktywna 1.
    const during = Date.parse('2027-01-15T10:30:00Z');
    consistencyNow = during;
    await book(request({ date: '2027-01-18', startMin: hm(9) }), { now: during });
    await book(request({ date: '2027-01-18', startMin: hm(10) }), { now: during });
    expect(await refusal(request({ date: '2027-01-18', startMin: hm(11) }), { now: during })).toEqual({
      code: 'phone_limit_reached',
      limit: 3,
    });
  });

  it('zepsute wpisy w upcomingBookings są pomijane i czyszczone', async () => {
    const clientId = clientIdFor(SALON, '+48500000001', KEY);
    await db()
      .doc(paths.client(SALON, clientId))
      .set({
        id: clientId,
        name: 'Testowa Alicja',
        phone: '+48500000001',
        noShowCount: 0,
        onlineBookingBlocked: false,
        source: 'panel',
        upcomingBookings: [
          null,
          'napis',
          { bookingId: 'stara', date: '2026-12-01', endMin: 600 },
          { bookingId: 'zla-data', date: 'jutro', endMin: 600 },
          { bookingId: 'zly-koniec', date: DATE, endMin: 'dziesiąta' },
        ],
      });
    const response = await book(request());
    const [client] = await clientsOf();
    expect(client.upcomingBookings).toEqual([
      { bookingId: response.bookingId, date: DATE, endMin: hm(10, 45) },
    ]);
  });

  it('klientka z blokadą rezerwacji online dostaje odmowę bez podania powodu', async () => {
    const clientId = clientIdFor(SALON, '+48500000001', KEY);
    const card = {
      id: clientId,
      name: 'Testowa Alicja',
      phone: '+48500000001',
      notes: 'Dwa nieprzyjścia.',
      noShowCount: 2,
      onlineBookingBlocked: true,
      source: 'online',
      upcomingBookings: [],
    };
    await db().doc(paths.client(SALON, clientId)).set(card);

    const details = await refusal(request());
    expect(details).toEqual({ code: 'online_booking_blocked' });
    expect(Object.keys(details)).toEqual(['code']);
    expect(await countDocs()).toEqual({ bookings: 0, clients: 1, days: 0 });
    expect((await clientsOf())[0]).toEqual(card);
    // Blokada dotyczy numeru w tym salonie, nie terminu ani innych numerów.
    await book(request({ clientPhone: phone(2) }));
  });

  it('klientka powracająca: ta sama karta, dopisana wizyta, dane wpisane przez personel zostają', async () => {
    const clientId = clientIdFor(SALON, '+48500000001', KEY);
    const createdAt = Timestamp.fromMillis(1_700_000_000_000);
    await db()
      .doc(paths.client(SALON, clientId))
      .set({
        id: clientId,
        name: 'Alicja (stała klientka)',
        phone: '+48500000001',
        notes: 'Notatka personelu.',
        allergyNotes: 'Notatka testowa o alergii.',
        noShowCount: 1,
        onlineBookingBlocked: false,
        source: 'panel',
        upcomingBookings: [],
        createdAt,
        updatedAt: createdAt,
      });

    const first = await book(request({ clientName: 'Ala', clientEmail: 'ala@example.test' }));
    const second = await book(
      request({ clientName: 'Alicja T.', clientEmail: 'inny@example.test', startMin: hm(13) }),
    );

    const clients = await clientsOf();
    expect(clients).toHaveLength(1);
    expect(clients[0]).toEqual({
      id: clientId,
      name: 'Alicja (stała klientka)',
      phone: '+48500000001',
      notes: 'Notatka personelu.',
      allergyNotes: 'Notatka testowa o alergii.',
      noShowCount: 1,
      onlineBookingBlocked: false,
      source: 'panel',
      upcomingBookings: [
        { bookingId: first.bookingId, date: DATE, endMin: hm(10, 45) },
        { bookingId: second.bookingId, date: DATE, endMin: hm(13, 45) },
      ],
      createdAt,
      updatedAt: expect.any(Timestamp),
    });
    expect(clients[0].updatedAt.toMillis()).toBeGreaterThan(createdAt.toMillis());

    // Niezweryfikowany e-mail z formularza nie trafia na istniejącą kartę — żyje w rezerwacji.
    expect(Object.keys(clients[0])).not.toContain('email');
    expect((await bookingsOf()).map((b) => b.clientEmail).sort()).toEqual([
      'ala@example.test',
      'inny@example.test',
    ]);
    // Rezerwacja pamięta imię wpisane w formularzu; alergie nigdy do niej nie trafiają.
    const bookings = await bookingsOf();
    expect(bookings.map((b) => b.clientName).sort()).toEqual(['Ala', 'Alicja T.']);
    expect(bookings.every((b) => b.clientId === clientId)).toBe(true);
    expect(JSON.stringify(bookings)).not.toContain('alergii');
  });

  it('ten sam numer w dwóch salonach to dwie niezależne karty o różnych id', async () => {
    await book(request());
    await call(
      request({ tenantId: OTHER_SALON, serviceId: 'obca', variantId: 'default', staffId: 'obca-osoba' }),
    );
    const [here] = await clientsOf(SALON);
    const [there] = await clientsOf(OTHER_SALON);
    expect(here.phone).toBe(there.phone);
    expect(here.id).not.toBe(there.id);
    expect(here.id).toBe(clientIdFor(SALON, here.phone, KEY));
    expect(there.id).toBe(clientIdFor(OTHER_SALON, there.phone, KEY));
    // Id nie jest gołym skrótem numeru.
    expect(here.id).toMatch(/^[0-9a-f]{64}$/);
  });
});

// ============================================================
describe('usługa na osi czasu', () => {
  it('koloryzacja z czasem działania: trzy przedziały busy, cała wizyta zajęta online', async () => {
    const response = await book(
      request({ serviceId: 'koloryzacja', variantId: 'default', startMin: hm(9) }),
    );
    expect(response).toMatchObject({ startMin: hm(9), endMin: hm(10, 45), priceGr: 25000, priceType: 'from' });

    const ref = response.bookingId;
    expect((await dayOf(KINGA))!.busy).toEqual([
      { startMin: hm(9), endMin: hm(9, 30), kind: 'work', ref },
      { startMin: hm(9, 30), endMin: hm(10, 15), kind: 'processing', ref },
      { startMin: hm(10, 15), endMin: hm(10, 45), kind: 'work', ref },
    ]);
    const [booking] = await bookingsOf();
    expect(booking.segments).toEqual([
      { kind: 'work', startMin: hm(9), endMin: hm(9, 30) },
      { kind: 'processing', startMin: hm(9, 30), endMin: hm(10, 15) },
      { kind: 'work', startMin: hm(10, 15), endMin: hm(10, 45) },
    ]);

    // W v1 klientka nie wypełnia przerwy na kolor: 9:30 (w czasie działania farby) to kolizja.
    expect(await refusal(request({ clientPhone: phone(2), startMin: hm(9, 30) }))).toEqual({
      code: 'slot_unavailable',
      reason: 'collision',
    });
    await book(request({ clientPhone: phone(2), startMin: hm(10, 45) }));
  });

  it('bufor po wizycie zajmuje osobę: wpis work po końcu, następna wizyta dopiero po buforze', async () => {
    const analiza = (overrides: Record<string, unknown>) =>
      request({ serviceId: 'analiza', variantId: 'default', staffId: AGA, ...overrides });

    const response = await book(analiza({ startMin: hm(10) }));
    // Klientka widzi koniec bez buforu.
    expect(response.endMin).toBe(hm(11, 30));
    const ref = response.bookingId;
    expect((await dayOf(AGA))!.busy).toEqual([
      { startMin: hm(10), endMin: hm(11, 30), kind: 'work', ref },
      { startMin: hm(11, 30), endMin: hm(11, 45), kind: 'work', ref },
    ]);
    const [booking] = await bookingsOf();
    expect(booking).toMatchObject({ endMin: hm(11, 30), bufferAfterMin: 15 });
    expect(booking.endAt.toMillis()).toBe(zonedToInstant(DATE, hm(11, 30), TZ));

    // 11:30 wchodzi w bufor poprzedniej wizyty; 11:45 (zaraz po buforze) jest wolne.
    expect(await refusal(analiza({ clientPhone: phone(2), startMin: hm(11, 30) }))).toEqual({
      code: 'slot_unavailable',
      reason: 'collision',
    });
    const wspolna = { serviceId: 'wspolna', variantId: 'default', staffId: AGA };
    await book(request({ ...wspolna, clientPhone: phone(2), startMin: hm(11, 45) }));

    // Bufor NOWEJ wizyty też musi się zmieścić: przy wizycie 15:00–16:00 analiza 13:30–15:00
    // z buforem do 15:15 nie wchodzi, a 13:15–14:45 z buforem do 15:00 wchodzi.
    await book(request({ ...wspolna, clientPhone: phone(3), startMin: hm(15) }));
    expect(await refusal(analiza({ clientPhone: phone(4), startMin: hm(13, 30) }))).toEqual({
      code: 'slot_unavailable',
      reason: 'collision',
    });
    await book(analiza({ clientPhone: phone(4), startMin: hm(13, 15) }));
  });

  it('bufor może wyjść poza godzinę zamknięcia, wizyta nie', async () => {
    const response = await book(
      request({ serviceId: 'analiza', variantId: 'default', staffId: AGA, startMin: hm(16, 30) }),
    );
    expect(response.endMin).toBe(hm(18));
    expect((await dayOf(AGA))!.busy.at(-1)).toEqual({
      startMin: hm(18),
      endMin: hm(18, 15),
      kind: 'work',
      ref: response.bookingId,
    });
    expect(
      await refusal(
        request({
          serviceId: 'analiza',
          variantId: 'default',
          staffId: AGA,
          startMin: hm(16, 45),
          clientPhone: phone(2),
        }),
      ),
    ).toEqual({ code: 'slot_unavailable', reason: 'outside_hours' });
  });

  it('dokument dnia jest posortowany po startMin niezależnie od kolejności rezerwacji', async () => {
    const order = [hm(15), hm(9), hm(12), hm(10, 30)];
    for (const [i, startMin] of order.entries()) {
      await book(request({ startMin, clientPhone: phone(i + 1) }));
    }
    expect((await dayOf(KINGA))!.busy.map((b) => b.startMin)).toEqual([hm(9), hm(10, 30), hm(12), hm(15)]);
  });
});

// ============================================================
describe('idempotencja', () => {
  it('ponowienie z tym samym kluczem zwraca tę samą wizytę i ten sam token, niczego nie dopisuje', async () => {
    const raw = request({ clientEmail: 'alicja@example.test' });
    const first = await call(raw);
    expect(first.replayed).toBe(false);
    const before = await countDocs();
    const dayBefore = await dayOf(KINGA);
    const [bookingBefore] = await bookingsOf();

    const second = await call(raw);
    expect(second.replayed).toBe(true);
    expect(second.response).toEqual(first.response);
    // Także wtedy, gdy ponowienie przychodzi w innym zapisie numeru albo później.
    const third = await call({ ...raw, clientPhone: '+48 500 000 001' }, { now: NOW + 3_600_000 });
    expect(third.response).toEqual(first.response);

    expect(await countDocs()).toEqual(before);
    expect(await dayOf(KINGA)).toEqual(dayBefore);
    expect((await bookingsOf())[0]).toEqual(bookingBefore);
    expect((await clientsOf())[0].upcomingBookings).toHaveLength(1);
  });

  it('pięć równoczesnych wywołań z tym samym kluczem daje jedną wizytę i pięć jednakowych odpowiedzi', async () => {
    const raw = request();
    const outcomes = await Promise.all(Array.from({ length: 5 }, () => call(raw)));
    expect(new Set(outcomes.map((o) => JSON.stringify(o.response))).size).toBe(1);
    expect(outcomes.filter((o) => !o.replayed)).toHaveLength(1);
    expect(await countDocs()).toEqual({ bookings: 1, clients: 1, days: 1 });
    expect((await dayOf(KINGA))!.busy).toHaveLength(1);
    expect((await clientsOf())[0].upcomingBookings).toHaveLength(1);
  });

  it('ponowienie działa także po tym, jak limit na numer został wyczerpany', async () => {
    const requests = [hm(9), hm(10), hm(11)].map((startMin) => request({ startMin }));
    const responses = [];
    for (const raw of requests) responses.push((await call(raw)).response);
    // Klientka ma 3 wizyty; ponowienie pierwszego żądania nie jest „czwartą rezerwacją".
    expect((await call(requests[0])).response).toEqual(responses[0]);
  });

  it('ten sam klucz u innej klientki to inna wizyta (klucz nie jest globalny)', async () => {
    const raw = request();
    const first = await book(raw);
    const other = await book({ ...raw, clientPhone: phone(2), startMin: hm(12) });
    expect(other.bookingId).not.toBe(first.bookingId);
    expect(other.manageToken).not.toBe(first.manageToken);
    // …a cudzy klucz nie wydaje cudzej wizyty: ten sam termin dla innego numeru to kolizja.
    expect(await refusal({ ...raw, clientPhone: phone(3) })).toEqual({
      code: 'slot_unavailable',
      reason: 'collision',
    });
  });

  it('nowy klucz na ten sam termin tej samej klientki to nowa próba → kolizja', async () => {
    await book(request());
    expect(await refusal(request())).toEqual({ code: 'slot_unavailable', reason: 'collision' });
    expect(await countDocs()).toEqual({ bookings: 1, clients: 1, days: 1 });
  });

  it('klucz wizyty, która nie jest już aktywna, jest odrzucany — formularz ma wziąć nowy', async () => {
    const raw = request();
    const { bookingId } = await book(raw);
    // Stan po przyszłym `cancelBooking` (zadanie 5): rezerwacja odwołana, termin i karta zwolnione.
    const d = db();
    await d.doc(paths.booking(SALON, bookingId)).update({ status: 'cancelled' });
    await d.doc(paths.day(SALON, KINGA, DATE)).delete();
    const [client] = await clientsOf();
    await d.doc(paths.client(SALON, client.id)).update({ upcomingBookings: [] });

    expect(await refusal(raw)).toEqual({ code: 'validation', field: 'idempotencyKey', issue: 'invalid' });
    await book({ ...raw, idempotencyKey: 'calkiem-nowy-klucz-proby-01' });
    expect(await countDocs()).toEqual({ bookings: 2, clients: 1, days: 1 });
  });

  it('ten sam klucz z innym terminem, usługą, wariantem albo osobą jest odrzucany, a wizyta zostaje', async () => {
    const raw = request({ serviceId: 'wspolna', variantId: 'default', staffId: AGA });
    const first = await book(raw);
    const before = await countDocs();
    const invalidKey = { code: 'validation', field: 'idempotencyKey', issue: 'invalid' };

    expect(await refusal({ ...raw, startMin: hm(12) })).toEqual(invalidKey);
    expect(await refusal({ ...raw, date: '2027-01-18' })).toEqual(invalidKey);
    expect(await refusal({ ...raw, serviceId: 'analiza' })).toEqual(invalidKey);
    expect(await refusal({ ...raw, variantId: 'inny' })).toEqual(invalidKey);
    expect(await refusal({ ...raw, staffId: KINGA })).toEqual(invalidKey);

    // „Dowolna osoba" pasuje do osoby, która została przypisana.
    expect((await call({ ...raw, staffId: null })).response).toEqual(first);
    expect(await countDocs()).toEqual(before);
    expect((await bookingsOf())[0]).toMatchObject({ startMin: hm(10), date: DATE, staffId: AGA });
  });

  it('po rozpoczęciu wizyty ponowienie nie wydaje już tokenu', async () => {
    const raw = request();
    const first = await call(raw);
    // Minutę przed startem jeszcze tak…
    const justBefore = zonedToInstant(DATE, hm(10), TZ) - 60_000;
    expect((await call(raw, { now: justBefore })).response).toEqual(first.response);
    // …równo ze startem i później już nie.
    for (const now of [zonedToInstant(DATE, hm(10), TZ), zonedToInstant(DATE, hm(10), TZ) + 86_400_000]) {
      expect(await refusal(raw, { now })).toEqual({
        code: 'validation',
        field: 'idempotencyKey',
        issue: 'invalid',
      });
    }
  });

  it('w całej bazie nie ma tokenu ani klucza idempotencji — także po ponowieniu', async () => {
    const raw = request({ clientEmail: 'alicja@example.test', clientNote: 'Uwaga testowa.' });
    const first = await call(raw);
    await call(raw);
    const dump = await dumpDatabase();
    expect(dump).toContain(first.response.bookingId);
    expect(dump).toContain(hashManageToken(first.response.manageToken));
    expect(dump).not.toContain(first.response.manageToken);
    expect(dump).not.toContain(raw.idempotencyKey);
  });
});

// ============================================================
describe('zepsuty indeks dnia', () => {
  const any = (overrides: Record<string, unknown> = {}) =>
    request({ serviceId: 'wspolna', variantId: 'default', staffId: null, ...overrides });
  const breakDay = (staffId: string) =>
    db()
      .doc(paths.day(SALON, staffId, DATE))
      .set({ date: DATE, staffId, busy: [{ startMin: hm(11), endMin: hm(10), kind: 'work', ref: 'x' }] });

  it('„dowolna osoba": kandydatka z zepsutym dniem jest pomijana z ostrzeżeniem bez danych osobowych', async () => {
    await breakDay(AGA);
    const warnings: [string, Record<string, unknown>][] = [];
    const outcome = await call(any(), { warn: (event, fields) => warnings.push([event, fields]) });
    // Bez zepsutego indeksu wygrałaby Aga (mniejsze `order`).
    expect(outcome.response.staffId).toBe(KINGA);
    expect(warnings).toEqual([
      ['day_index_invalid', { tenantId: SALON, staffId: AGA, date: DATE }],
    ]);
    // Zepsutego dokumentu nikt nie „naprawia" po cichu.
    expect((await dayOf(AGA))!.busy).toEqual([
      { startMin: hm(11), endMin: hm(10), kind: 'work', ref: 'x' },
    ]);
    await db().doc(paths.day(SALON, AGA, DATE)).delete();
  });

  it('osoba wskazana albo jedyna kandydatka z zepsutym dniem → błąd serwera', async () => {
    await breakDay(AGA);
    await expect(
      call(request({ serviceId: 'wspolna', variantId: 'default', staffId: AGA })),
    ).rejects.toBeInstanceOf(BookingConfigError);
    // `analiza` wykonuje tylko Aga.
    await expect(
      call(request({ serviceId: 'analiza', variantId: 'default', staffId: null })),
    ).rejects.toBeInstanceOf(BookingConfigError);
    // Obie kandydatki zepsute.
    await breakDay(KINGA);
    await expect(call(any())).rejects.toBeInstanceOf(BookingConfigError);
    expect(await countDocs()).toMatchObject({ bookings: 0, clients: 0 });
    await db().doc(paths.day(SALON, AGA, DATE)).delete();
    await db().doc(paths.day(SALON, KINGA, DATE)).delete();
  });

  it('zepsute wpisy upcomingBookings są zgłaszane liczbą, bez danych klientki', async () => {
    const clientId = clientIdFor(SALON, '+48500000001', KEY);
    await db()
      .doc(paths.client(SALON, clientId))
      .set({
        id: clientId,
        name: 'Testowa Alicja',
        phone: '+48500000001',
        noShowCount: 0,
        onlineBookingBlocked: false,
        source: 'panel',
        upcomingBookings: [null, { bookingId: 'zla', date: 'jutro', endMin: 600 }],
      });
    const warnings: [string, Record<string, unknown>][] = [];
    const outcome = await call(request(), { warn: (event, fields) => warnings.push([event, fields]) });
    expect(warnings).toEqual([
      ['upcoming_bookings_malformed', { tenantId: SALON, bookingId: outcome.response.bookingId, count: 2 }],
    ]);
    expect(JSON.stringify(warnings)).not.toContain(clientId);
  });
});

// ============================================================
describe('współbieżność', () => {
  it('20 równoczesnych rezerwacji tego samego terminu: dokładnie 1 sukces i 19 odmów „termin zajęty"', async () => {
    const N = 20;
    const requests = Array.from({ length: N }, (_, i) =>
      request({ clientPhone: phone(100 + i), clientName: `Testowa Klientka ${i + 1}` }),
    );

    const started = performance.now();
    const results = await Promise.allSettled(requests.map((raw) => call(raw)));
    const elapsedMs = Math.round(performance.now() - started);

    const successes = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    const refusals = results.flatMap((r) =>
      r.status === 'rejected' ? [(r.reason as { details?: BookingErrorDetails }).details] : [],
    );
    const collisions = refusals.filter(
      (d) => d?.code === 'slot_unavailable' && d.reason === 'collision',
    );
    const attempts = successes.map((s) => s.log.attempts);
    console.log(
      `[współbieżność 20×1 termin] sukcesy: ${successes.length}, odmowy „termin zajęty": ` +
        `${collisions.length}, inne wyniki: ${refusals.length - collisions.length}, ` +
        `czas: ${elapsedMs} ms, próby transakcji zwycięzcy: ${attempts.join(',')}`,
    );

    expect(successes).toHaveLength(1);
    expect(refusals).toHaveLength(N - 1);
    expect(collisions).toHaveLength(N - 1);

    // Dokument dnia zawiera przedziały dokładnie jednej wizyty — zwycięskiej.
    const winner = successes[0].response;
    expect((await dayOf(KINGA))!.busy).toEqual([
      { startMin: hm(10), endMin: hm(10, 45), kind: 'work', ref: winner.bookingId },
    ]);
    // Jedna rezerwacja i jedna karta (przegrane próby nie zostawiają kart klientek).
    expect(await countDocs()).toEqual({ bookings: 1, clients: 1, days: 1 });
    const [booking] = await bookingsOf();
    const [client] = await clientsOf();
    expect(booking.id).toBe(winner.bookingId);
    expect(client.id).toBe(booking.clientId);
    expect(client.upcomingBookings).toEqual([
      { bookingId: winner.bookingId, date: DATE, endMin: hm(10, 45) },
    ]);
  }, 60_000);

  it('dwie klientki równocześnie na nakładające się terminy: wygrywa dokładnie jedna', async () => {
    for (let round = 0; round < 5; round += 1) {
      const date = ['2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22'][round];
      const results = await Promise.allSettled([
        // 10:00–11:15 i 10:30–11:15
        call(request({ date, variantId: 'long', startMin: hm(10), clientPhone: phone(10 + round) })),
        call(request({ date, variantId: 'short', startMin: hm(10, 30), clientPhone: phone(20 + round) })),
      ]);
      const ok = results.filter((r) => r.status === 'fulfilled');
      const refused = results.flatMap((r) =>
        r.status === 'rejected' ? [(r.reason as { details?: BookingErrorDetails }).details] : [],
      );
      expect(ok, `runda ${round}`).toHaveLength(1);
      expect(refused).toEqual([{ code: 'slot_unavailable', reason: 'collision' }]);
      const day = await dayOf(KINGA, date);
      expect(new Set(day!.busy.map((b) => b.ref)).size).toBe(1);
    }
    expect(await countDocs()).toMatchObject({ bookings: 5, days: 5 });
  }, 60_000);

  it('równoczesne rezerwacje w różnych, niekolidujących terminach tego samego dnia wszystkie się udają', async () => {
    const starts = [hm(9), hm(10), hm(11), hm(12), hm(13), hm(14), hm(15), hm(16)];
    const started = performance.now();
    const results = await Promise.allSettled(
      starts.map((startMin, i) => call(request({ startMin, clientPhone: phone(30 + i) }))),
    );
    const elapsedMs = Math.round(performance.now() - started);
    const ok = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    console.log(
      `[współbieżność 8 różnych terminów, 1 dokument dnia] sukcesy: ${ok.length}/8, ` +
        `czas: ${elapsedMs} ms, próby: ${ok.map((o) => o.log.attempts).join(',')}`,
    );
    expect(ok).toHaveLength(starts.length);
    expect((await dayOf(KINGA))!.busy.map((b) => b.startMin)).toEqual(starts);
    expect(await countDocs()).toEqual({ bookings: 8, clients: 8, days: 1 });
  }, 60_000);

  it('„dowolna osoba" równocześnie: 6 prób na termin z dwiema osobami → 2 sukcesy u różnych osób', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) =>
        call(
          request({
            serviceId: 'wspolna',
            variantId: 'default',
            staffId: null,
            clientPhone: phone(40 + i),
          }),
        ),
      ),
    );
    const ok = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value.response] : []));
    const refused = results.flatMap((r) =>
      r.status === 'rejected' ? [(r.reason as { details?: BookingErrorDetails }).details] : [],
    );
    expect(ok).toHaveLength(2);
    expect(ok.map((r) => r.staffId).sort()).toEqual([AGA, KINGA]);
    expect(refused).toHaveLength(4);
    expect(refused.every((d) => d?.code === 'slot_unavailable' && d.reason === 'collision')).toBe(true);
    expect(await countDocs()).toEqual({ bookings: 2, clients: 2, days: 2 });
  }, 60_000);

  it('przegrana z tłokiem przy jednej próbie transakcji → try_again, nic nie zapisane, ponowienie przechodzi', async () => {
    const starts = [hm(9), hm(10), hm(11), hm(12), hm(13), hm(14), hm(15), hm(16)];
    const requests = starts.map((startMin, i) => request({ startMin, clientPhone: phone(60 + i) }));
    const results = await Promise.allSettled(requests.map((raw) => call(raw, { maxAttempts: 1 })));
    const ok = results.filter((r) => r.status === 'fulfilled').length;
    const refused = results.flatMap((r) =>
      r.status === 'rejected' ? [(r.reason as { details?: BookingErrorDetails }).details] : [],
    );
    console.log(`[try_again, maxAttempts 1, 8 terminów] sukcesy: ${ok}, try_again: ${refused.length}`);
    // Bez ponawiania transakcji część prób musi przegrać z tłokiem — i tylko w ten sposób.
    expect(refused.length).toBeGreaterThan(0);
    expect(refused.every((d) => d?.code === 'try_again')).toBe(true);
    // Przegrana niczego nie zostawia: tyle rezerwacji i kart, ile sukcesów.
    expect(await countDocs()).toMatchObject({ bookings: ok, clients: ok });
    await expectConsistent();
    // Formularz ponawia z tym samym kluczem — po kolei wszystko przechodzi, bez duplikatów.
    for (const raw of requests) await call(raw);
    expect(await countDocs()).toEqual({ bookings: 8, clients: 8, days: 1 });
  }, 60_000);

  it('ta sama klientka równocześnie na 6 różnych terminów nie przekracza limitu 3', async () => {
    const starts = [hm(9), hm(10), hm(11), hm(12), hm(13), hm(14)];
    const results = await Promise.allSettled(starts.map((startMin) => call(request({ startMin }))));
    const ok = results.filter((r) => r.status === 'fulfilled');
    const refused = results.flatMap((r) =>
      r.status === 'rejected' ? [(r.reason as { details?: BookingErrorDetails }).details] : [],
    );
    expect(ok).toHaveLength(3);
    expect(refused).toHaveLength(3);
    expect(refused.every((d) => d?.code === 'phone_limit_reached')).toBe(true);
    const [client] = await clientsOf();
    expect(client.upcomingBookings).toHaveLength(3);
    expect(await countDocs()).toEqual({ bookings: 3, clients: 1, days: 1 });
  }, 60_000);
});
