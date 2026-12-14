// Testy `getBooking`, `cancelBooking`, `rescheduleBooking` wobec emulatora Firestore,
// bez warstwy HTTP. Uruchamianie: `npm run test:functions`.
import { Timestamp } from 'firebase-admin/firestore';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listDaySlots, zonedToInstant } from '@bookingapp/booking-core';
import { Model } from '@bookingapp/shared-types';
import { BookingConfigError, BookingError } from '../src/booking/errors';
import type { BookingErrorDetails } from '../src/booking/errors';
import {
  cancelBookingInFirestore,
  getBookingFromFirestore,
  rescheduleBookingInFirestore,
} from '../src/booking/manageTx';
import type { ManageDeps, ManageOutcome } from '../src/booking/manageTx';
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
  dayOf,
  db,
  expectConsistent,
  hm,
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

let consistencyNow = NOW;

beforeEach(async () => {
  consistencyNow = NOW;
  await clearFirestore();
  await seedSalons();
});

afterEach(async () => {
  await expectConsistent(SALON, consistencyNow);
  await expectConsistent(OTHER_SALON, consistencyNow);
});

afterAll(async () => {
  await closeDb();
});

// ---------- pomocnicze ----------

type Op = (deps: ManageDeps, raw: unknown) => Promise<ManageOutcome>;
interface Options {
  now?: number;
  maxAttempts?: number;
}

function run(op: Op, raw: unknown, options: Options = {}): Promise<ManageOutcome> {
  return op(
    {
      db: db(),
      now: () => options.now ?? NOW,
      ...(options.maxAttempts !== undefined ? { maxAttempts: options.maxAttempts } : {}),
    },
    raw,
  );
}

const get = (raw: unknown, o?: Options) => run(getBookingFromFirestore, raw, o).then((r) => r.response);
const cancel = (raw: unknown, o?: Options) => run(cancelBookingInFirestore, raw, o).then((r) => r.response);
const reschedule = (raw: unknown, o?: Options) =>
  run(rescheduleBookingInFirestore, raw, o).then((r) => r.response);

async function refused(promise: Promise<unknown>): Promise<BookingErrorDetails> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof BookingError) return error.details;
    throw error;
  }
  throw new Error('Oczekiwano odmowy, a operacja się udała.');
}

const NOT_FOUND = { code: 'booking_not_found' };

/** Rezerwacja + dostęp do niej (to, co aplikacja ma z adresu `/wizyta/:bookingId#t=...`). */
async function booked(overrides: Record<string, unknown> = {}) {
  const response = await book(request(overrides));
  const access = { tenantId: SALON, bookingId: response.bookingId, manageToken: response.manageToken };
  return { response, access };
}

/** Wolne terminy strzyżenia krótkiego (45 min) u danej osoby wg zapisanego dokumentu dnia. */
async function freeSlots(staffId: string, date: string = DATE): Promise<number[]> {
  return listDaySlots({
    date,
    timezone: TZ,
    now: NOW,
    limits: LIMITS,
    weekly: WEEKLY,
    busy: (await dayOf(staffId, date))?.busy ?? [],
    segments: [{ kind: 'work', durationMin: 45 }],
  });
}

/** Czwartek 10:00 w Warszawie = termin bezpłatnego odwołania wizyty piątek 10:00. */
const DEADLINE = zonedToInstant(DATE, hm(10), TZ) - LIMITS.freeCancelMin * 60_000;

// ============================================================
describe('getBooking', () => {
  it('zwraca stan wizyty bez danych osobowych', async () => {
    const { response, access } = await booked({
      serviceId: 'analiza',
      variantId: 'default',
      staffId: AGA,
      clientName: 'Testowa Żaneta',
      clientEmail: 'zaneta@example.test',
      clientNote: 'Uwaga prywatna',
    });
    const state = await get(access);
    expect(state).toEqual({
      bookingId: response.bookingId,
      status: 'confirmed',
      timing: 'upcoming',
      cancelledBy: null,
      serviceId: 'analiza',
      serviceName: 'Analiza testowa',
      variantId: 'default',
      variantLabel: 'Standard',
      staffId: AGA,
      staffName: 'Aga Testowa',
      date: DATE,
      startMin: hm(10),
      endMin: hm(11, 30),
      priceGr: null,
      priceType: 'fixed',
      freeCancelUntilMs: DEADLINE,
      preVisitNote: 'Przyjdź bez makijażu.',
      canCancel: true,
      cancelBlockedReason: null,
      canReschedule: true,
      rescheduleBlockedReason: null,
    });
    const json = JSON.stringify(state);
    for (const secret of ['Żaneta', '500000001', 'zaneta@', 'prywatna', access.manageToken]) {
      expect(json).not.toContain(secret);
    }
  });

  it('zły token, cudzy salon, brak wizyty, brak salonu, wizyta bez tokenu — ten sam błąd', async () => {
    const { access } = await booked();
    // Druga wizyta w tym samym salonie: jej token nie otwiera pierwszej.
    const other = await booked({ clientPhone: phone(2), startMin: hm(12) });
    // Wpis z panelu: rezerwacja bez `manageTokenHash`.
    await db().doc(paths.booking(SALON, 'z-panelu')).set({ status: 'confirmed', staffId: KINGA });

    const attempts: unknown[] = [
      { ...access, manageToken: `${access.manageToken.slice(0, -1)}x` },
      { ...access, manageToken: other.access.manageToken },
      { ...access, manageToken: 'x' },
      { ...access, manageToken: 'a'.repeat(64) },
      { ...access, tenantId: OTHER_SALON },
      { ...access, tenantId: 'nie-ma-salonu' },
      { ...access, bookingId: 'nie-ma-wizyty' },
      { ...access, bookingId: 'z-panelu' },
    ];
    for (const op of [getBookingFromFirestore, cancelBookingInFirestore]) {
      for (const raw of attempts) {
        expect(await refused(run(op, raw))).toEqual(NOT_FOUND);
      }
    }
    for (const raw of attempts) {
      expect(
        await refused(reschedule({ ...(raw as object), date: DATE, startMin: hm(14) })),
      ).toEqual(NOT_FOUND);
    }
    // Nic się nie zmieniło.
    expect((await get(access)).status).toBe('confirmed');
    expect((await get(other.access)).startMin).toBe(hm(12));
    await db().doc(paths.booking(SALON, 'z-panelu')).delete();
  });

  it('salon wyłączony → ten sam błąd co brak wizyty', async () => {
    const { access } = await booked();
    await db().doc(paths.tenant(SALON)).update({ active: false });
    expect(await refused(get(access))).toEqual(NOT_FOUND);
    expect(await refused(cancel(access))).toEqual(NOT_FOUND);
  });

  it.each([
    ['żądanie nie jest obiektem', 'napis', 'request', 'invalid'],
    ['brak salonu', { bookingId: 'b', manageToken: 't' }, 'tenantId', 'required'],
    ['salon ze ukośnikiem', { tenantId: 'a/b', bookingId: 'b', manageToken: 't' }, 'tenantId', 'invalid'],
    ['brak id wizyty', { tenantId: SALON, manageToken: 't' }, 'bookingId', 'required'],
    ['id wizyty ze ścieżką', { tenantId: SALON, bookingId: '../x', manageToken: 't' }, 'bookingId', 'invalid'],
    ['brak tokenu', { tenantId: SALON, bookingId: 'b' }, 'manageToken', 'required'],
    ['token pusty', { tenantId: SALON, bookingId: 'b', manageToken: '' }, 'manageToken', 'required'],
    ['token nie jest napisem', { tenantId: SALON, bookingId: 'b', manageToken: 5 }, 'manageToken', 'invalid'],
    ['token za długi', { tenantId: SALON, bookingId: 'b', manageToken: 'x'.repeat(201) }, 'manageToken', 'invalid'],
  ])('walidacja: %s', async (_name, raw, field, issue) => {
    for (const op of [getBookingFromFirestore, cancelBookingInFirestore, rescheduleBookingInFirestore]) {
      expect(await refused(run(op, raw))).toEqual({ code: 'validation', field, issue });
    }
  });

  it('położenie w czasie i powody blokady zmieniają się z zegarem serwera', async () => {
    const { access } = await booked();
    const at = async (now: number) => {
      const s = await get(access, { now });
      return [s.timing, s.canCancel, s.cancelBlockedReason, s.canReschedule, s.rescheduleBlockedReason];
    };
    const start = zonedToInstant(DATE, hm(10), TZ);
    // równo w terminie bezpłatnego odwołania jeszcze wolno
    expect(await at(DEADLINE)).toEqual(['upcoming', true, null, true, null]);
    const late = 'free_cancel_deadline_passed';
    expect(await at(DEADLINE + 1)).toEqual(['upcoming', false, late, false, late]);
    expect(await at(start - 1)).toEqual(['upcoming', false, late, false, late]);
    const started = 'visit_started';
    expect(await at(start)).toEqual(['in_progress', false, started, false, started]);
    expect(await at(start + 44 * 60_000)).toEqual(['in_progress', false, started, false, started]);
    expect(await at(start + 45 * 60_000)).toEqual(['past', false, started, false, started]);
  });

  it('wizyta rozliczona przez salon i odwołana przez salon', async () => {
    const { access } = await booked();
    const ref = db().doc(paths.booking(SALON, access.bookingId));
    await ref.update({ status: 'completed' });
    expect(await get(access, { now: NOW + 7 * 86_400_000 })).toMatchObject({
      status: 'completed',
      timing: 'past',
      canCancel: false,
      cancelBlockedReason: 'visit_closed',
      rescheduleBlockedReason: 'visit_closed',
    });
    await ref.update({ status: 'no_show' });
    expect((await get(access)).cancelBlockedReason).toBe('visit_closed');
    expect(await refused(cancel(access))).toMatchObject({ code: 'change_not_allowed', reason: 'visit_closed' });

    // Stan po odwołaniu przez personel (panel, F2): status + zwolniony termin i karta.
    await ref.update({ status: 'cancelled', cancelledBy: 'staff', cancelledAt: Timestamp.now() });
    await db().doc(paths.day(SALON, KINGA, DATE)).update({ busy: [] });
    const [client] = await clientsOf();
    await db().doc(paths.client(SALON, client.id)).update({ upcomingBookings: [] });
    const state = await get(access);
    expect(state).toMatchObject({
      status: 'cancelled',
      cancelledBy: 'staff',
      canCancel: false,
      cancelBlockedReason: 'already_cancelled',
    });
    // Odwołanie odwołanej to sukces z tym samym stanem — także gdy odwołał salon.
    expect(await cancel(access)).toEqual(state);
  });

  it('termin bezpłatnego odwołania liczony z aktualnych ustawień salonu', async () => {
    const { access } = await booked();
    await db().doc(paths.tenant(SALON)).update({ 'bookingLimits.freeCancelMin': 120 });
    expect((await get(access)).freeCancelUntilMs).toBe(zonedToInstant(DATE, hm(8), TZ));
  });

  it('usługa bezpłatna: odczyt, zmiana terminu i odwołanie zwracają cenę 0, nie null', async () => {
    await db()
      .doc(paths.service(SALON, 'bezplatna'))
      .set({
        ...SERVICES.strzyzenie,
        id: 'bezplatna',
        variants: [
          { id: 'default', label: 'Standard', segments: [{ kind: 'work', durationMin: 15 }], priceGr: 0, priceType: 'fixed' },
        ],
      });
    const { access } = await booked({ serviceId: 'bezplatna', variantId: 'default' });
    expect((await get(access)).priceGr).toBe(0);
    const moved = await reschedule({ ...access, date: DATE, startMin: hm(14) });
    expect(moved).toMatchObject({ startMin: hm(14), endMin: hm(14, 15), priceGr: 0, priceType: 'fixed' });
    expect((await bookingsOf())[0].priceGr).toBe(0);
    expect((await cancel(access)).priceGr).toBe(0);
  });

  it('usunięta usługa nie psuje odczytu (preVisitNote: null)', async () => {
    const { access } = await booked({ serviceId: 'analiza', variantId: 'default', staffId: AGA });
    await db().doc(paths.service(SALON, 'analiza')).delete();
    expect(await get(access)).toMatchObject({ serviceName: 'Analiza testowa', preVisitNote: null });
  });
});

// ============================================================
// Atelier Nouvé (odpowiedź salonu z 2026-12-14): bez kar i przedpłat, klientka
// odwołuje i przenosi wizytę sama do samego jej początku.
describe('`freeCancelMin: 0` — zmiana możliwa do początku wizyty', () => {
  /** Piątek 10:00 w Warszawie — początek wizyty z `booked()`. */
  const START = zonedToInstant(DATE, hm(10), TZ);
  const MINUTE = 60_000;

  beforeEach(async () => {
    await db().doc(paths.tenant(SALON)).update({ 'bookingLimits.freeCancelMin': 0 });
  });

  it('stan wizyty: wolno do ostatniej milisekundy przed startem, od startu `visit_started`', async () => {
    const { access } = await booked();
    const at = async (now: number) => {
      const s = await get(access, { now });
      return [s.timing, s.canCancel, s.cancelBlockedReason, s.canReschedule, s.rescheduleBlockedReason];
    };
    expect((await get(access)).freeCancelUntilMs).toBe(START);
    const open = ['upcoming', true, null, true, null];
    expect(await at(NOW)).toEqual(open);
    expect(await at(START - 24 * 60 * MINUTE)).toEqual(open);
    expect(await at(START - 30 * MINUTE)).toEqual(open);
    expect(await at(START - 1)).toEqual(open);
    const started = 'visit_started';
    expect(await at(START)).toEqual(['in_progress', false, started, false, started]);
    expect(await at(START + 1)).toEqual(['in_progress', false, started, false, started]);
    expect(await at(START + 45 * MINUTE)).toEqual(['past', false, started, false, started]);
    // Powód „minął termin odwołania" przy zerze nie występuje nigdy.
    for (const now of [NOW, START - 1, START, START + 60 * MINUTE]) {
      expect((await get(access, { now })).cancelBlockedReason).not.toBe('free_cancel_deadline_passed');
    }
  });

  it('odwołanie 30 minut przed startem: wizyta odwołana, termin zwolniony', async () => {
    const { response, access } = await booked();
    const now = START - 30 * MINUTE;
    consistencyNow = now;
    const state = await cancel(access, { now });
    expect(state).toMatchObject({ status: 'cancelled', cancelledBy: 'client', freeCancelUntilMs: START });
    const [booking] = await bookingsOf();
    expect(booking).toMatchObject({ id: response.bookingId, status: 'cancelled', cancelledBy: 'client' });
    expect((await dayOf(KINGA))?.busy ?? []).toEqual([]);
    expect((await clientsOf())[0].upcomingBookings).toEqual([]);
  });

  it('odwołanie milisekundę przed startem przechodzi; w chwili startu i po nim — odmowa bez zmian', async () => {
    const late = await booked();
    for (const now of [START, START + 1, START + 20 * MINUTE, START + 24 * 60 * MINUTE]) {
      expect(await refused(cancel(late.access, { now }))).toEqual({
        code: 'change_not_allowed',
        reason: 'visit_started',
        freeCancelUntilMs: START,
      });
    }
    expect((await bookingsOf())[0].status).toBe('confirmed');
    expect((await dayOf(KINGA))!.busy).toHaveLength(1);

    consistencyNow = START - 1;
    expect((await cancel(late.access, { now: START - 1 })).status).toBe('cancelled');
  });

  it('zmiana terminu 30 minut przed startem: wizyta przeniesiona, potem znów zmienialna do nowego startu', async () => {
    const { response, access } = await booked();
    const now = START - 30 * MINUTE; // piątek 9:30
    consistencyNow = now;
    // Nowy termin musi spełniać wyprzedzenie 2 h liczone od „teraz": 11:30 jest pierwszym dozwolonym.
    expect(await refused(reschedule({ ...access, date: DATE, startMin: hm(11, 15) }, { now }))).toMatchObject({
      code: 'slot_unavailable',
    });
    const moved = await reschedule({ ...access, date: DATE, startMin: hm(14) }, { now });
    const newStart = zonedToInstant(DATE, hm(14), TZ);
    expect(moved).toMatchObject({
      bookingId: response.bookingId,
      status: 'confirmed',
      date: DATE,
      startMin: hm(14),
      endMin: hm(14, 45),
      freeCancelUntilMs: newStart,
      canCancel: true,
      canReschedule: true,
    });
    expect((await dayOf(KINGA))!.busy).toEqual([
      { startMin: hm(14), endMin: hm(14, 45), kind: 'work', ref: response.bookingId },
    ]);

    // Po starcie NOWEGO terminu: ani zmiana, ani odwołanie.
    for (const later of [newStart, newStart + 10 * MINUTE]) {
      expect(await refused(reschedule({ ...access, date: '2027-01-18', startMin: hm(10) }, { now: later }))).toEqual({
        code: 'change_not_allowed',
        reason: 'visit_started',
        freeCancelUntilMs: newStart,
      });
      expect(await refused(cancel(access, { now: later }))).toMatchObject({ reason: 'visit_started' });
    }
    expect((await bookingsOf())[0]).toMatchObject({ status: 'confirmed', startMin: hm(14) });
    // Milisekundę przed nowym startem nadal wolno ją przenieść (na inny dzień).
    consistencyNow = newStart - 1;
    const again = await reschedule({ ...access, date: '2027-01-18', startMin: hm(10) }, { now: newStart - 1 });
    expect(again).toMatchObject({ date: '2027-01-18', startMin: hm(10), canCancel: true, canReschedule: true });
  });

  it('zmiana terminu po starcie wizyty: odmowa, nic się nie zmienia', async () => {
    const { access } = await booked();
    for (const now of [START, START + 5 * MINUTE]) {
      expect(await refused(reschedule({ ...access, date: '2027-01-18', startMin: hm(10) }, { now }))).toEqual({
        code: 'change_not_allowed',
        reason: 'visit_started',
        freeCancelUntilMs: START,
      });
    }
    expect((await bookingsOf())[0]).toMatchObject({ date: DATE, startMin: hm(10), status: 'confirmed' });
  });

  it('przeniesienie na termin za 22 h zostawia wizytę zmienialną (przy 24 h byłaby zablokowana)', async () => {
    const { access } = await booked();
    const moved = await reschedule({ ...access, date: '2027-01-12', startMin: hm(10) });
    expect(moved).toMatchObject({
      date: '2027-01-12',
      canCancel: true,
      cancelBlockedReason: null,
      canReschedule: true,
      rescheduleBlockedReason: null,
    });
    expect((await cancel(access)).status).toBe('cancelled');
  });
});

// ============================================================
describe('cancelBooking', () => {
  it('odwołuje: status, zwolniony dokument dnia i karta klientki — w jednej transakcji', async () => {
    const { response, access } = await booked();
    // Druga wizyta tej samej klientki tego samego dnia — ma zostać nietknięta.
    const kept = await booked({ startMin: hm(13) });
    expect(await freeSlots(KINGA)).not.toContain(hm(10));

    const state = await cancel(access);
    expect(state).toMatchObject({
      bookingId: response.bookingId,
      status: 'cancelled',
      cancelledBy: 'client',
      canCancel: false,
      cancelBlockedReason: 'already_cancelled',
      canReschedule: false,
      rescheduleBlockedReason: 'already_cancelled',
      date: DATE,
      startMin: hm(10),
    });

    const booking = (await bookingsOf()).find((b) => b.id === response.bookingId)!;
    expect(booking).toMatchObject({ status: 'cancelled', cancelledBy: 'client' });
    expect(booking.cancelledAt).toBeInstanceOf(Timestamp);
    expect(booking.updatedAt.toMillis()).toBeGreaterThanOrEqual(booking.createdAt.toMillis());
    // Reszta rezerwacji zostaje (historia): termin, usługa, klientka.
    expect(booking).toMatchObject({ date: DATE, startMin: hm(10), clientPhone: '+48500000001' });

    expect((await dayOf(KINGA))!.busy).toEqual([
      { startMin: hm(13), endMin: hm(13, 45), kind: 'work', ref: kept.response.bookingId },
    ]);
    const [client] = await clientsOf();
    expect(client.upcomingBookings).toEqual([
      { bookingId: kept.response.bookingId, date: DATE, endMin: hm(13, 45) },
    ]);

    // Odwołany termin wraca do wolnych i może go wziąć ktoś inny.
    expect(await freeSlots(KINGA)).toContain(hm(10));
    await book(request({ clientPhone: phone(2) }));
  });

  it('usuwa wszystkie przedziały wizyty: segmenty koloryzacji i bufor', async () => {
    const color = await booked({ serviceId: 'koloryzacja', variantId: 'default', startMin: hm(9) });
    const withBuffer = await booked({
      serviceId: 'analiza',
      variantId: 'default',
      staffId: AGA,
      clientPhone: phone(2),
    });
    expect((await dayOf(KINGA))!.busy).toHaveLength(3);
    expect((await dayOf(AGA))!.busy).toHaveLength(2);
    await cancel(color.access);
    await cancel(withBuffer.access);
    expect((await dayOf(KINGA))!.busy).toEqual([]);
    expect((await dayOf(AGA))!.busy).toEqual([]);
  });

  it('ponowne odwołanie to sukces z tym samym stanem i bez zapisu', async () => {
    const { access } = await booked();
    const first = await run(cancelBookingInFirestore, access);
    expect(first.log.changed).toBe(true);
    const [before] = await bookingsOf();

    const second = await run(cancelBookingInFirestore, access);
    expect(second.log.changed).toBe(false);
    expect(second.response).toEqual(first.response);
    // Także długo po terminie wizyty.
    expect((await cancel(access, { now: NOW + 30 * 86_400_000 })).status).toBe('cancelled');
    expect((await bookingsOf())[0]).toEqual(before);
  });

  it('pięć równoczesnych odwołań tej samej wizyty: wszystkie kończą się sukcesem, zapis jest jeden', async () => {
    const { access } = await booked();
    const other = await booked({ clientPhone: phone(2), startMin: hm(12) });
    const outcomes = await Promise.all(
      Array.from({ length: 5 }, () => run(cancelBookingInFirestore, access)),
    );
    expect(outcomes.every((o) => o.response.status === 'cancelled')).toBe(true);
    expect(outcomes.filter((o) => o.log.changed)).toHaveLength(1);
    expect((await dayOf(KINGA))!.busy.map((b) => b.ref)).toEqual([other.response.bookingId]);
    const cards = await clientsOf();
    expect(cards.map((c) => c.upcomingBookings.length).sort()).toEqual([0, 1]);
  }, 60_000);

  it('po terminie bezpłatnego odwołania klientka nie odwoła online', async () => {
    const { access } = await booked();
    const now = DEADLINE + 60_000;
    const before = await countDocs();
    expect(await refused(cancel(access, { now }))).toEqual({
      code: 'change_not_allowed',
      reason: 'free_cancel_deadline_passed',
      freeCancelUntilMs: DEADLINE,
    });
    expect(await refused(cancel(access, { now: zonedToInstant(DATE, hm(10, 15), TZ) }))).toMatchObject({
      code: 'change_not_allowed',
      reason: 'visit_started',
    });
    expect(await countDocs()).toEqual(before);
    expect((await bookingsOf())[0].status).toBe('confirmed');
    expect((await dayOf(KINGA))!.busy).toHaveLength(1);
    // Równo w terminie jeszcze wolno.
    expect((await cancel(access, { now: DEADLINE })).status).toBe('cancelled');
  });

  it('odwołanie zwalnia limit wizyt na numer', async () => {
    const visits: Awaited<ReturnType<typeof booked>>[] = [];
    for (const startMin of [hm(9), hm(10), hm(11)]) visits.push(await booked({ startMin }));
    expect(await refusal(request({ startMin: hm(12) }))).toEqual({ code: 'phone_limit_reached', limit: 3 });

    await cancel(visits[1].access);
    const [client] = await clientsOf();
    expect(client.upcomingBookings.map((u) => u.bookingId).sort()).toEqual(
      [visits[0].response.bookingId, visits[2].response.bookingId].sort(),
    );
    await book(request({ startMin: hm(12) }));
    expect(await refusal(request({ startMin: hm(14) }))).toEqual({ code: 'phone_limit_reached', limit: 3 });
  });

  it('zepsuty indeks dnia: odwołanie kończy się błędem serwera i niczego nie zmienia', async () => {
    const { access } = await booked();
    const dayRef = db().doc(paths.day(SALON, KINGA, DATE));
    const good = (await dayRef.get()).data()!;
    await dayRef.update({ busy: 'zepsute' });
    await expect(cancel(access)).rejects.toBeInstanceOf(BookingConfigError);
    expect((await bookingsOf())[0].status).toBe('confirmed');
    await dayRef.set(good);
  });
});

// ============================================================
describe('rescheduleBooking', () => {
  const to = (access: object, startMin: number, extra: Record<string, unknown> = {}) => ({
    ...access,
    date: DATE,
    startMin,
    ...extra,
  });

  it('zmiana godziny tego samego dnia: rezerwacja, dokument dnia i karta klientki razem', async () => {
    const { response, access } = await booked({ clientNote: 'Uwaga testowa.' });
    const other = await booked({ clientPhone: phone(2), startMin: hm(12) });
    const [before] = (await bookingsOf()).filter((b) => b.id === response.bookingId);

    const state = await reschedule(to(access, hm(14)));
    expect(state).toMatchObject({
      bookingId: response.bookingId,
      status: 'confirmed',
      staffId: KINGA,
      staffName: 'Kinga Testowa',
      date: DATE,
      startMin: hm(14),
      endMin: hm(14, 45),
      priceGr: 12000,
      priceType: 'fixed',
      freeCancelUntilMs: zonedToInstant(DATE, hm(14), TZ) - LIMITS.freeCancelMin * 60_000,
      canCancel: true,
      canReschedule: true,
    });

    const [after] = (await bookingsOf()).filter((b) => b.id === response.bookingId);
    expect(after).toEqual({
      ...before,
      startMin: hm(14),
      endMin: hm(14, 45),
      segments: [{ kind: 'work', startMin: hm(14), endMin: hm(14, 45) }],
      startAt: Timestamp.fromMillis(zonedToInstant(DATE, hm(14), TZ)),
      endAt: Timestamp.fromMillis(zonedToInstant(DATE, hm(14, 45), TZ)),
      updatedAt: expect.any(Timestamp),
    });
    expect(after.updatedAt.toMillis()).toBeGreaterThan(before.updatedAt.toMillis());

    expect((await dayOf(KINGA))!.busy).toEqual([
      { startMin: hm(12), endMin: hm(12, 45), kind: 'work', ref: other.response.bookingId },
      { startMin: hm(14), endMin: hm(14, 45), kind: 'work', ref: response.bookingId },
    ]);
    const mine = (await clientsOf()).find((c) => c.id === after.clientId)!;
    expect(mine.upcomingBookings).toEqual([
      { bookingId: response.bookingId, date: DATE, endMin: hm(14, 45) },
    ]);
    // Stary termin wolny, nowy zajęty; token działa dalej.
    const slots = await freeSlots(KINGA);
    expect(slots).toContain(hm(10));
    expect(slots).not.toContain(hm(14));
    expect((await get(access)).startMin).toBe(hm(14));
  });

  it('zmiana dnia: stary dzień zwolniony, nowy zajęty, dwa dokumenty dni w jednej transakcji', async () => {
    const { response, access } = await booked();
    const state = await reschedule({ ...access, date: '2027-01-19', startMin: hm(16) });
    expect(state).toMatchObject({ date: '2027-01-19', startMin: hm(16), endMin: hm(16, 45) });

    expect((await dayOf(KINGA, DATE))!.busy).toEqual([]);
    expect((await dayOf(KINGA, '2027-01-19'))!.busy).toEqual([
      { startMin: hm(16), endMin: hm(16, 45), kind: 'work', ref: response.bookingId },
    ]);
    const [booking] = await bookingsOf();
    expect(booking.startAt.toDate().toISOString()).toBe('2027-01-19T15:00:00.000Z');
    const [client] = await clientsOf();
    expect(client.upcomingBookings).toEqual([
      { bookingId: response.bookingId, date: '2027-01-19', endMin: hm(16, 45) },
    ]);
    expect(await freeSlots(KINGA, DATE)).toContain(hm(10));
    expect(await freeSlots(KINGA, '2027-01-19')).not.toContain(hm(16));
  });

  it('przesunięcie o 15 minut na własny dotychczasowy czas działa (własne wpisy nie kolidują)', async () => {
    const { response, access } = await booked();
    expect((await reschedule(to(access, hm(10, 15)))).startMin).toBe(hm(10, 15));
    expect((await reschedule(to(access, hm(9, 45)))).startMin).toBe(hm(9, 45));
    expect((await dayOf(KINGA))!.busy).toEqual([
      { startMin: hm(9, 45), endMin: hm(10, 30), kind: 'work', ref: response.bookingId },
    ]);
  });

  it('zmiana na ten sam termin i ponowienie tej samej zmiany: sukces bez zapisu', async () => {
    const { access } = await booked();
    const [before] = await bookingsOf();
    const same = await run(rescheduleBookingInFirestore, to(access, hm(10)));
    expect(same.log.changed).toBe(false);
    expect(same.response).toMatchObject({ startMin: hm(10), status: 'confirmed' });
    // „Dowolna osoba" albo jawnie ta sama osoba na ten sam termin — też bez zmiany.
    expect((await run(rescheduleBookingInFirestore, to(access, hm(10), { staffId: null }))).log.changed).toBe(false);
    expect((await run(rescheduleBookingInFirestore, to(access, hm(10), { staffId: KINGA }))).log.changed).toBe(false);
    expect((await bookingsOf())[0]).toEqual(before);

    // Ponowienie po zgubionej odpowiedzi.
    const first = await run(rescheduleBookingInFirestore, to(access, hm(15)));
    const moved = (await bookingsOf())[0];
    const second = await run(rescheduleBookingInFirestore, to(access, hm(15)));
    expect(first.log.changed).toBe(true);
    expect(second.log.changed).toBe(false);
    expect(second.response).toEqual(first.response);
    expect((await bookingsOf())[0]).toEqual(moved);
    expect((await dayOf(KINGA))!.busy).toHaveLength(1);
  });

  it('zmiana na zajęty termin jest odrzucana, a stara wizyta zostaje nienaruszona', async () => {
    const { response, access } = await booked();
    await booked({ clientPhone: phone(2), startMin: hm(12) });
    const before = {
      booking: (await bookingsOf()).find((b) => b.id === response.bookingId),
      day: await dayOf(KINGA),
      clients: await clientsOf(),
    };
    for (const startMin of [hm(12), hm(11, 30), hm(12, 30)]) {
      expect(await refused(reschedule(to(access, startMin)))).toEqual({
        code: 'slot_unavailable',
        reason: 'collision',
      });
    }
    expect((await bookingsOf()).find((b) => b.id === response.bookingId)).toEqual(before.booking);
    expect(await dayOf(KINGA)).toEqual(before.day);
    expect(await clientsOf()).toEqual(before.clients);
    // Styk z cudzą wizytą jest dozwolony.
    expect((await reschedule(to(access, hm(11, 15)))).endMin).toBe(hm(12));
  });

  it.each([
    ['przed otwarciem', { startMin: hm(8) }, 'outside_hours'],
    ['wychodzi poza zamknięcie', { startMin: hm(17, 30) }, 'outside_hours'],
    ['dzień wolny', { date: '2027-01-16' }, 'outside_hours'],
    ['poza siatką', { startMin: hm(10, 5) }, 'off_grid'],
    ['przed minimalnym wyprzedzeniem', { date: '2027-01-11', startMin: hm(13) }, 'too_soon'],
    ['za horyzontem', { date: '2027-03-15' }, 'beyond_horizon'],
    ['osoba, która nie wykonuje usługi', { staffId: AGA }, 'staff_not_allowed'],
    ['osoba nieistniejąca', { staffId: 'nikt' }, 'staff_not_allowed'],
  ] as const)('nowy termin: %s → slot_unavailable / %s', async (_name, target, reason) => {
    const { access } = await booked();
    expect(await refused(reschedule({ ...access, date: DATE, startMin: hm(14), ...target }))).toEqual({
      code: 'slot_unavailable',
      reason,
    });
    expect((await bookingsOf())[0]).toMatchObject({ date: DATE, startMin: hm(10) });
  });

  it.each([
    ['zły format daty', { date: '19.01.2027' }, 'date', 'invalid'],
    ['brak daty', { date: undefined }, 'date', 'required'],
    ['minuta jako napis', { startMin: '840' }, 'startMin', 'invalid'],
    ['brak minuty', { startMin: undefined }, 'startMin', 'required'],
    ['osoba nie jest napisem', { staffId: 7 }, 'staffId', 'invalid'],
    ['osoba pustym napisem', { staffId: '' }, 'staffId', 'required'],
  ])('walidacja: %s', async (_name, target, field, issue) => {
    const { access } = await booked();
    expect(await refused(reschedule({ ...access, date: DATE, startMin: hm(14), ...target }))).toEqual({
      code: 'validation',
      field,
      issue,
    });
  });

  it('po terminie bezpłatnego odwołania, po starcie i dla odwołanej wizyty zmiana jest odrzucana', async () => {
    const { access } = await booked();
    expect(await refused(reschedule(to(access, hm(14)), { now: DEADLINE + 60_000 }))).toEqual({
      code: 'change_not_allowed',
      reason: 'free_cancel_deadline_passed',
      freeCancelUntilMs: DEADLINE,
    });
    // Także „zmiana" na ten sam termin po terminie nie udaje sukcesu.
    expect(await refused(reschedule(to(access, hm(10)), { now: DEADLINE + 60_000 }))).toMatchObject({
      code: 'change_not_allowed',
    });
    expect(
      await refused(reschedule(to(access, hm(14)), { now: zonedToInstant(DATE, hm(10), TZ) })),
    ).toMatchObject({ code: 'change_not_allowed', reason: 'visit_started' });
    expect((await bookingsOf())[0]).toMatchObject({ startMin: hm(10), status: 'confirmed' });

    await cancel(access);
    expect(await refused(reschedule(to(access, hm(14))))).toMatchObject({
      code: 'change_not_allowed',
      reason: 'already_cancelled',
    });
    expect((await dayOf(KINGA))!.busy).toEqual([]);
  });

  it('cena i czas pozostają kopią z chwili rezerwacji, choć salon zmienił usługę', async () => {
    const { response, access } = await booked();
    // Salon podnosi cenę i wydłuża wariant po rezerwacji.
    await db()
      .doc(paths.service(SALON, 'strzyzenie'))
      .update({
        bufferAfterMin: 30,
        variants: [
          {
            id: 'short',
            label: 'Krótkie (nowa nazwa)',
            segments: [{ kind: 'work', durationMin: 90 }],
            priceGr: 99900,
            priceType: 'from',
          },
        ],
      });
    const state = await reschedule(to(access, hm(15)));
    expect(state).toMatchObject({
      startMin: hm(15),
      endMin: hm(15, 45),
      priceGr: 12000,
      priceType: 'fixed',
      variantLabel: 'Krótkie',
    });
    const [booking] = await bookingsOf();
    expect(booking).toMatchObject({ priceGr: 12000, bufferAfterMin: 0, endMin: hm(15, 45) });
    expect((await dayOf(KINGA))!.busy).toEqual([
      { startMin: hm(15), endMin: hm(15, 45), kind: 'work', ref: response.bookingId },
    ]);
    // Wariantu może już nie być w usłudze — kopia wystarcza.
    await db().doc(paths.service(SALON, 'strzyzenie')).update({ variants: [] });
    expect(await reschedule(to(access, hm(16)))).toMatchObject({ startMin: hm(16), endMin: hm(16, 45), priceGr: 12000 });
  });

  it('usługa wyłączona, przeniesiona „na zapytanie" albo usunięta → service_not_bookable, wizyta zostaje', async () => {
    const { access } = await booked();
    const serviceRef = db().doc(paths.service(SALON, 'strzyzenie'));
    const expected = { code: 'service_not_bookable', reason: 'service_not_bookable' };

    await serviceRef.update({ active: false });
    expect(await refused(reschedule(to(access, hm(14))))).toEqual(expected);
    await serviceRef.update({ active: true, bookingMode: 'request' });
    expect(await refused(reschedule(to(access, hm(14))))).toEqual(expected);
    await serviceRef.delete();
    expect(await refused(reschedule(to(access, hm(14))))).toEqual(expected);

    expect((await bookingsOf())[0]).toMatchObject({ startMin: hm(10), status: 'confirmed' });
    // Odczyt i odwołanie działają dalej.
    expect((await cancel(access)).status).toBe('cancelled');
  });

  it('koloryzacja i wizyta z buforem przenoszą wszystkie swoje przedziały', async () => {
    const color = await booked({ serviceId: 'koloryzacja', variantId: 'default', startMin: hm(9) });
    await reschedule(to(color.access, hm(13)));
    const ref = color.response.bookingId;
    expect((await dayOf(KINGA))!.busy).toEqual([
      { startMin: hm(13), endMin: hm(13, 30), kind: 'work', ref },
      { startMin: hm(13, 30), endMin: hm(14, 15), kind: 'processing', ref },
      { startMin: hm(14, 15), endMin: hm(14, 45), kind: 'work', ref },
    ]);
    expect((await bookingsOf())[0].segments.map((s) => s.kind)).toEqual(['work', 'processing', 'work']);

    const analiza = await booked({
      serviceId: 'analiza',
      variantId: 'default',
      staffId: AGA,
      clientPhone: phone(2),
    });
    await booked({
      serviceId: 'wspolna',
      variantId: 'default',
      staffId: AGA,
      clientPhone: phone(3),
      startMin: hm(15),
    });
    // Bufor przenoszonej wizyty też musi się zmieścić: 13:30–15:00 + bufor do 15:15 koliduje.
    expect(await refused(reschedule(to(analiza.access, hm(13, 30))))).toEqual({
      code: 'slot_unavailable',
      reason: 'collision',
    });
    await reschedule(to(analiza.access, hm(13, 15)));
    expect((await dayOf(AGA))!.busy.filter((b) => b.ref === analiza.response.bookingId)).toEqual([
      { startMin: hm(13, 15), endMin: hm(14, 45), kind: 'work', ref: analiza.response.bookingId },
      { startMin: hm(14, 45), endMin: hm(15), kind: 'work', ref: analiza.response.bookingId },
    ]);
  });

  it('zmiana osoby: wskazana i „dowolna"; dwa dokumenty dni', async () => {
    const shared = { serviceId: 'wspolna', variantId: 'default' };
    const { response, access } = await booked({ ...shared, staffId: AGA });
    const ref = response.bookingId;

    // Jawnie do Kingi, ten sam termin.
    const moved = await reschedule(to(access, hm(10), { staffId: KINGA }));
    expect(moved).toMatchObject({ staffId: KINGA, staffName: 'Kinga Testowa', startMin: hm(10) });
    expect((await dayOf(AGA))!.busy).toEqual([]);
    expect((await dayOf(KINGA))!.busy.map((b) => b.ref)).toEqual([ref]);
    expect((await bookingsOf())[0]).toMatchObject({ staffId: KINGA, staffName: 'Kinga Testowa' });

    // Pole pominięte = ta sama osoba (teraz Kinga).
    expect((await reschedule(to(access, hm(11)))).staffId).toBe(KINGA);

    // „Dowolna": Kinga zajęta o 14:00 przez kogoś innego → serwer wybiera Agę.
    await booked({ ...shared, staffId: KINGA, clientPhone: phone(2), startMin: hm(14) });
    const any = await reschedule(to(access, hm(14), { staffId: null }));
    expect(any).toMatchObject({ staffId: AGA, staffName: 'Aga Testowa', startMin: hm(14) });
    expect((await dayOf(AGA))!.busy.map((b) => b.ref)).toEqual([ref]);
    expect((await dayOf(KINGA))!.busy.map((b) => b.ref)).not.toContain(ref);

    // Obie zajęte → kolizja.
    await booked({ ...shared, staffId: KINGA, clientPhone: phone(3), startMin: hm(16) });
    await booked({ ...shared, staffId: AGA, clientPhone: phone(4), startMin: hm(16) });
    expect(await refused(reschedule(to(access, hm(16), { staffId: null })))).toEqual({
      code: 'slot_unavailable',
      reason: 'collision',
    });
  });

  it('nie sprawdza ponownie limitu na numer (liczba wizyt się nie zmienia)', async () => {
    const visits: Awaited<ReturnType<typeof booked>>[] = [];
    for (const startMin of [hm(9), hm(10), hm(11)]) visits.push(await booked({ startMin }));
    await reschedule(to(visits[0].access, hm(15)));
    const [client] = await clientsOf();
    expect(client.upcomingBookings).toHaveLength(3);
    expect(client.upcomingBookings.find((u) => u.bookingId === visits[0].response.bookingId)).toEqual({
      bookingId: visits[0].response.bookingId,
      date: DATE,
      endMin: hm(15, 45),
    });
  });
});

// ============================================================
describe('współbieżność zarządzania', () => {
  it('zmiana terminu równocześnie z cudzą rezerwacją na ten sam termin: wygrywa dokładnie jedna', async () => {
    const dates = ['2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22'];
    let moves = 0;
    for (const [round, date] of dates.entries()) {
      const mine = await booked({ date, startMin: hm(9), clientPhone: phone(10 + round) });
      const results = await Promise.allSettled([
        reschedule({ ...mine.access, date, startMin: hm(14) }),
        call(request({ date, startMin: hm(14), clientPhone: phone(20 + round) })),
      ]);
      const [move, create] = results;
      expect(results.filter((r) => r.status === 'fulfilled'), `runda ${round}`).toHaveLength(1);
      const loser = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
      expect((loser.reason as BookingError).details).toEqual({
        code: 'slot_unavailable',
        reason: 'collision',
      });

      const day = (await dayOf(KINGA, date))!.busy;
      if (move.status === 'fulfilled') {
        moves += 1;
        // Moja wizyta jest o 14:00, 9:00 wolne, cudzej rezerwacji nie ma.
        expect(day).toEqual([
          { startMin: hm(14), endMin: hm(14, 45), kind: 'work', ref: mine.response.bookingId },
        ]);
      } else {
        // Cudza rezerwacja ma 14:00, moja wizyta została na 9:00 — nienaruszona.
        expect(create.status).toBe('fulfilled');
        expect(day.map((b) => [b.startMin, b.ref === mine.response.bookingId])).toEqual([
          [hm(9), true],
          [hm(14), false],
        ]);
        expect((await get(mine.access)).startMin).toBe(hm(9));
      }
      await expectConsistent();
    }
    console.log(`[zmiana terminu vs cudza rezerwacja, 5 rund] zmiana wygrała ${moves}×, rezerwacja ${5 - moves}×`);
  }, 120_000);

  it('dwie klientki równocześnie zmieniają termin na ten sam: wygrywa jedna, druga zostaje na starym', async () => {
    const a = await booked({ startMin: hm(9), clientPhone: phone(1) });
    const b = await booked({ startMin: hm(11), clientPhone: phone(2) });
    const results = await Promise.allSettled([
      reschedule({ ...a.access, date: DATE, startMin: hm(15) }),
      reschedule({ ...b.access, date: DATE, startMin: hm(15) }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const starts = (await dayOf(KINGA))!.busy.map((x) => x.startMin);
    expect(starts).toHaveLength(2);
    expect(starts).toContain(hm(15));
    expect(starts.includes(hm(9)) !== starts.includes(hm(11))).toBe(true);
  }, 60_000);

  it('równoczesne odwołanie i zmiana tej samej wizyty kończą się spójnym stanem', async () => {
    for (const [round, date] of ['2027-01-18', '2027-01-19', '2027-01-20'].entries()) {
      const mine = await booked({ date, clientPhone: phone(30 + round) });
      const [cancelled, moved] = await Promise.allSettled([
        cancel(mine.access),
        reschedule({ ...mine.access, date, startMin: hm(15) }),
      ]);
      // Odwołanie zawsze się udaje (przed zmianą albo po niej); zmiana — tylko jeśli była pierwsza.
      expect(cancelled.status).toBe('fulfilled');
      if (moved.status === 'rejected') {
        expect((moved.reason as BookingError).details).toMatchObject({
          code: 'change_not_allowed',
          reason: 'already_cancelled',
        });
      }
      expect((await get(mine.access)).status).toBe('cancelled');
      expect((await dayOf(KINGA, date))!.busy).toEqual([]);
      await expectConsistent();
    }
    const cards = await clientsOf();
    expect(cards.every((c) => c.upcomingBookings.length === 0)).toBe(true);
  }, 120_000);

  it('sekwencja utwórz → zmień → zmień dzień → odwołaj → utwórz ponownie zostawia zgodny stan', async () => {
    const { response, access } = await booked();
    await reschedule({ ...access, date: DATE, startMin: hm(13) });
    await expectConsistent();
    await reschedule({ ...access, date: '2027-01-20', startMin: hm(9) });
    await expectConsistent();
    await cancel(access);
    await expectConsistent();
    const again = await book(request({ date: '2027-01-20', startMin: hm(9) }));
    expect(again.bookingId).not.toBe(response.bookingId);
    expect(await countDocs()).toMatchObject({ bookings: 2, clients: 1 });
    const [client] = await clientsOf();
    expect(client.upcomingBookings).toEqual([
      { bookingId: again.bookingId, date: '2027-01-20', endMin: hm(9, 45) },
    ]);
  });
});

// ============================================================
describe('zmiana terminu: przypadki brzegowe danych salonu', () => {
  const SHARED = { serviceId: 'wspolna', variantId: 'default' };
  const NOT_ALLOWED = { code: 'slot_unavailable', reason: 'staff_not_allowed' };

  it('bieżąca osoba nie wykonuje już usługi: ta sama osoba — odmowa; „dowolna" — przeniesienie do innej', async () => {
    const { response, access } = await booked({ ...SHARED, staffId: AGA });
    await db().doc(paths.service(SALON, 'wspolna')).update({ staffIds: [KINGA] });

    // Pole pominięte i jawnie ta sama osoba: odmowa, wizyta nienaruszona.
    for (const extra of [{}, { staffId: AGA }]) {
      expect(await refused(reschedule({ ...access, date: DATE, startMin: hm(14), ...extra }))).toEqual(NOT_ALLOWED);
    }
    expect((await bookingsOf())[0]).toMatchObject({ staffId: AGA, startMin: hm(10) });
    expect((await dayOf(AGA))!.busy.map((b) => b.ref)).toEqual([response.bookingId]);
    // Odczyt działa i nadal pokazuje, że zmiana jest co do zasady możliwa.
    expect(await get(access)).toMatchObject({ staffId: AGA, canReschedule: true });
    // Ten sam termin „bez zmiany" to nadal sukces bez zapisu.
    expect((await run(rescheduleBookingInFirestore, { ...access, date: DATE, startMin: hm(10) })).log.changed).toBe(false);

    // „Dowolna osoba" albo jawnie Kinga: wizyta przechodzi do Kingi.
    const moved = await reschedule({ ...access, date: DATE, startMin: hm(14), staffId: null });
    expect(moved).toMatchObject({ staffId: KINGA, staffName: 'Kinga Testowa', startMin: hm(14) });
    expect((await dayOf(AGA))!.busy).toEqual([]);
    expect((await dayOf(KINGA))!.busy.map((b) => b.ref)).toEqual([response.bookingId]);
  });

  it('bieżąca osoba jest nieaktywna albo usunięta: ta sama osoba — odmowa; „dowolna" — inna; odwołanie działa', async () => {
    const first = await booked({ ...SHARED, staffId: AGA });
    const second = await booked({ ...SHARED, staffId: AGA, clientPhone: phone(2), startMin: hm(12) });
    await db().doc(paths.staff(SALON, AGA)).update({ active: false });

    expect(await refused(reschedule({ ...first.access, date: DATE, startMin: hm(14) }))).toEqual(NOT_ALLOWED);
    expect((await bookingsOf()).map((b) => b.staffId)).toEqual([AGA, AGA]);

    const moved = await reschedule({ ...first.access, date: DATE, startMin: hm(14), staffId: null });
    expect(moved).toMatchObject({ staffId: KINGA, startMin: hm(14) });
    expect((await dayOf(AGA))!.busy.map((b) => b.ref)).toEqual([second.response.bookingId]);

    // Dokument osoby usunięty: to samo.
    await db().doc(paths.staff(SALON, AGA)).delete();
    expect(await refused(reschedule({ ...second.access, date: DATE, startMin: hm(15) }))).toEqual(NOT_ALLOWED);
    expect(await get(second.access)).toMatchObject({ staffId: AGA, staffName: 'Aga Testowa' });
    expect((await cancel(second.access)).status).toBe('cancelled');
    expect((await dayOf(AGA))!.busy).toEqual([]);
  });

  it('brak dokumentu starego dnia: zmiana się udaje (w tym samym dniu i na inny dzień)', async () => {
    const { response, access } = await booked();
    const ref = response.bookingId;
    await db().doc(paths.day(SALON, KINGA, DATE)).delete();

    // Ten sam dzień: dokument dnia powstaje od nowa z wpisem wizyty.
    expect((await reschedule({ ...access, date: DATE, startMin: hm(14) })).startMin).toBe(hm(14));
    expect((await dayOf(KINGA))!.busy).toEqual([{ startMin: hm(14), endMin: hm(14, 45), kind: 'work', ref }]);

    // Inny dzień: starego dokumentu nie ma — nie jest tworzony, nowy dzień zajęty.
    await db().doc(paths.day(SALON, KINGA, DATE)).delete();
    expect(await reschedule({ ...access, date: '2027-01-19', startMin: hm(9) })).toMatchObject({
      date: '2027-01-19',
      startMin: hm(9),
    });
    expect(await dayOf(KINGA, DATE)).toBeUndefined();
    expect((await dayOf(KINGA, '2027-01-19'))!.busy.map((b) => b.ref)).toEqual([ref]);

    // Odwołanie przy braku dokumentu dnia też działa.
    await db().doc(paths.day(SALON, KINGA, '2027-01-19')).delete();
    expect((await cancel(access)).status).toBe('cancelled');
    expect(await dayOf(KINGA, '2027-01-19')).toBeUndefined();
  });

  it('zepsuty dokument starego dnia: zmiana kończy się błędem serwera i nie zapisuje niczego', async () => {
    const { access } = await booked();
    const dayRef = db().doc(paths.day(SALON, KINGA, DATE));
    const good = (await dayRef.get()).data()!;
    const [bookingBefore] = await bookingsOf();
    const clientsBefore = await clientsOf();

    for (const broken of ['zepsute', [{ startMin: hm(10), endMin: hm(9), kind: 'work', ref: 'x' }], [{ startMin: hm(10) }]]) {
      await dayRef.update({ busy: broken });
      // Na inny dzień (nowy dzień jest czysty, stary zepsuty), na ten sam dzień i do innej osoby.
      for (const target of [
        { date: '2027-01-19', startMin: hm(9) },
        { date: DATE, startMin: hm(14) },
        { date: '2027-01-19', startMin: hm(9), staffId: null },
      ]) {
        await expect(reschedule({ ...access, ...target })).rejects.toBeInstanceOf(BookingConfigError);
      }
    }
    await expect(reschedule({ ...access, date: '2027-01-19', startMin: hm(9) })).rejects.toMatchObject({
      reason: 'day_index_invalid',
    });
    expect((await bookingsOf())[0]).toEqual(bookingBefore);
    expect(await clientsOf()).toEqual(clientsBefore);
    expect(await dayOf(KINGA, '2027-01-19')).toBeUndefined();

    // Po naprawie indeksu (rebuildDayIndex) zmiana przechodzi.
    await dayRef.set(good);
    expect((await reschedule({ ...access, date: '2027-01-19', startMin: hm(9) })).date).toBe('2027-01-19');
  });

  it('salon zmienił siatkę (`slotStepMin`) po rezerwacji', async () => {
    const { access } = await booked(); // 45 min, start 10:00
    const limits = (step: number) => db().doc(paths.tenant(SALON)).update({ 'bookingLimits.slotStepMin': step });

    // Drobniejsza siatka, w której 45 min nadal się mieści: zmiana działa, także na 10:05.
    await limits(5);
    expect((await reschedule({ ...access, date: DATE, startMin: hm(10, 5) })).endMin).toBe(hm(10, 50));

    // Siatka, w której zapisany czas wizyty (45 min) już się nie mieści.
    await limits(30);
    const details = await refused(reschedule({ ...access, date: DATE, startMin: hm(14) }));
    expect(details).toEqual({ code: 'service_not_bookable', reason: 'invalid_service' });
    // Wizyta zostaje nienaruszona; odczyt i odwołanie działają dalej.
    expect((await bookingsOf())[0]).toMatchObject({ startMin: hm(10, 5), endMin: hm(10, 50), status: 'confirmed' });
    expect(await get(access)).toMatchObject({ startMin: hm(10, 5), canReschedule: true });
    expect((await cancel(access)).status).toBe('cancelled');
  });

  it('przeniesienie na termin bliższy niż `freeCancelMin` jest dozwolone, ale potem nie da się już nic zmienić online', async () => {
    const { access } = await booked();
    // NOW = poniedziałek 12:00; wtorek 10:00 jest za 22 h (≥ minLeadMin, < freeCancelMin).
    const moved = await reschedule({ ...access, date: '2027-01-12', startMin: hm(10) });
    expect(moved).toMatchObject({
      date: '2027-01-12',
      canCancel: false,
      cancelBlockedReason: 'free_cancel_deadline_passed',
      canReschedule: false,
      rescheduleBlockedReason: 'free_cancel_deadline_passed',
    });
    expect(moved.freeCancelUntilMs).toBe(zonedToInstant('2027-01-12', hm(10), TZ) - LIMITS.freeCancelMin * 60_000);
    expect(moved.freeCancelUntilMs).toBeLessThan(NOW);
    expect(await refused(cancel(access))).toMatchObject({
      code: 'change_not_allowed',
      reason: 'free_cancel_deadline_passed',
    });
    expect(await refused(reschedule({ ...access, date: DATE, startMin: hm(10) }))).toMatchObject({
      code: 'change_not_allowed',
    });
  });
});
