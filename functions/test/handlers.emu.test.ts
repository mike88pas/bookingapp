// Testy warstwy operacji (handlers.ts): limity zapytań, mapowanie błędów na to,
// co widzi przeglądarka, i treść logów. Wobec emulatora Firestore, bez HTTP.
// Uruchamianie: `npm run test:functions`.
import type { Firestore } from 'firebase-admin/firestore';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { zonedToInstant } from '@bookingapp/booking-core';
import { Model } from '@bookingapp/shared-types';
import {
  handleCancelBooking,
  handleCreateBooking,
  handleGetBooking,
  handleRescheduleBooking,
  PublicError,
} from '../src/booking/handlers';
import type { HandlerContext } from '../src/booking/handlers';
import {
  RATE_LIMIT_COLLECTION,
  RATE_LIMITS,
  rateLimitDocId,
  recordRateLimit,
} from '../src/booking/rateLimit';
import {
  KINGA,
  bookingsOf,
  clearFirestore,
  closeDb,
  countDocs,
  DATE,
  db,
  dumpDatabase,
  expectConsistent,
  hm,
  KEY,
  NOW,
  OTHER_SALON,
  phone,
  request,
  SALON,
  seedSalons,
  TZ,
} from './emulator';

const { paths } = Model;

beforeEach(async () => {
  await clearFirestore();
  await seedSalons();
});

afterEach(async () => {
  await expectConsistent(SALON);
  await expectConsistent(OTHER_SALON);
});

afterAll(async () => {
  await closeDb();
});

// ---------- pomocnicze ----------

interface LogLine {
  level: string;
  event: string;
  fields: Record<string, unknown>;
}

/** Adresy z puli dokumentacyjnej TEST-NET-3 (RFC 5737). */
const ip = (n: number): string => `203.0.113.${n}`;

function ctx(
  address: string | undefined,
  lines: LogLine[] = [],
  now: number = NOW,
  database: Firestore = db(),
): HandlerContext {
  return {
    db: database,
    hmacKey: KEY,
    ip: address,
    log: (level, event, fields) => lines.push({ level, event, fields }),
    now: () => now,
  };
}

async function publicError(promise: Promise<unknown>): Promise<PublicError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof PublicError) return error;
    throw error;
  }
  throw new Error('Oczekiwano odmowy, a operacja się udała.');
}

const TOO_MANY = { status: 'resource-exhausted', details: { code: 'too_many_attempts' } };

async function counter(rule: { name: string; max: number; windowSec: number }, subject: string, now = NOW) {
  const snap = await db()
    .collection(RATE_LIMIT_COLLECTION)
    .doc(rateLimitDocId(rule, subject, KEY, now))
    .get();
  return snap.get('count') as number | undefined;
}

/** Żądanie w obcym salonie (ma jedną usługę i jedną osobę). */
const otherSalonRequest = (overrides: Record<string, unknown> = {}) =>
  request({
    tenantId: OTHER_SALON,
    serviceId: 'obca',
    variantId: 'default',
    staffId: 'obca-osoba',
    ...overrides,
  });

// ============================================================
describe('mapowanie wyniku i błędów', () => {
  it('sukces wszystkich czterech operacji i kody statusu odmów', async () => {
    const created = await handleCreateBooking(ctx(ip(1)), request());
    expect(created).toMatchObject({ date: DATE, startMin: hm(10), staffId: KINGA });
    const access = { tenantId: SALON, bookingId: created.bookingId, manageToken: created.manageToken };

    expect(await handleGetBooking(ctx(ip(1)), access)).toMatchObject({ status: 'confirmed', canCancel: true });
    expect(
      await handleRescheduleBooking(ctx(ip(1)), { ...access, date: DATE, startMin: hm(14) }),
    ).toMatchObject({ startMin: hm(14) });

    const cases: [() => Promise<unknown>, string, object][] = [
      [() => handleCreateBooking(ctx(ip(2)), { ...request(), clientPhone: '12' }), 'invalid-argument', { code: 'validation', field: 'clientPhone' }],
      [() => handleCreateBooking(ctx(ip(2)), request({ clientPhone: phone(2), startMin: hm(14) })), 'failed-precondition', { code: 'slot_unavailable', reason: 'collision' }],
      [() => handleCreateBooking(ctx(ip(2)), request({ serviceId: 'wylaczona', variantId: 'default' })), 'failed-precondition', { code: 'service_not_bookable' }],
      [() => handleCreateBooking(ctx(ip(2)), request({ tenantId: 'nie-ma' })), 'not-found', { code: 'salon_unavailable' }],
      [() => handleGetBooking(ctx(ip(2)), { ...access, manageToken: 'zly-token' }), 'not-found', { code: 'booking_not_found' }],
      [() => handleCancelBooking(ctx(ip(2)), { ...access, tenantId: OTHER_SALON }), 'not-found', { code: 'booking_not_found' }],
      [() => handleGetBooking(ctx(ip(2)), { tenantId: SALON }), 'invalid-argument', { code: 'validation', field: 'bookingId', issue: 'required' }],
      [() => handleRescheduleBooking(ctx(ip(2)), { ...access, date: DATE, startMin: hm(8) }), 'failed-precondition', { code: 'slot_unavailable', reason: 'outside_hours' }],
      [
        () => handleCancelBooking(ctx(ip(2), [], zonedToInstant(DATE, hm(13), TZ)), access),
        'failed-precondition',
        { code: 'change_not_allowed', reason: 'free_cancel_deadline_passed' },
      ],
    ];
    for (const [promise, status, details] of cases) {
      const error = await publicError(promise());
      expect(error.status).toBe(status);
      expect(error.details).toMatchObject(details);
    }

    expect(await handleCancelBooking(ctx(ip(1)), access)).toMatchObject({ status: 'cancelled' });
  });

  it('błąd konfiguracji i nieznany błąd → internal bez szczegółów', async () => {
    await db().doc(paths.day(SALON, KINGA, DATE)).set({ date: DATE, staffId: KINGA, busy: 'zepsute' });
    const lines: LogLine[] = [];
    const config = await publicError(handleCreateBooking(ctx(ip(1), lines), request()));
    expect(config.status).toBe('internal');
    expect(config.details).toBeUndefined();
    expect(config.message).toBe('The operation could not be completed.');
    expect(lines.at(-1)).toEqual({
      level: 'error',
      event: 'createBooking.config',
      fields: { reason: 'day_index_invalid' },
    });
    await db().doc(paths.day(SALON, KINGA, DATE)).delete();

    const broken = new Proxy(db(), {
      get() {
        throw new TypeError('wybuch');
      },
    });
    const failed = await publicError(handleGetBooking(ctx(ip(1), lines, NOW, broken), {}));
    expect(failed.status).toBe('internal');
    expect(failed.details).toBeUndefined();
    expect(lines.at(-1)).toMatchObject({ level: 'error', event: 'getBooking.failed', fields: { name: 'TypeError' } });
  });
});

// ============================================================
describe('limity zapytań', () => {
  it('createBooking: limit na adres liczy każdą próbę, także odrzuconą', async () => {
    const { max } = RATE_LIMITS.createPerIp;
    // Próby odrzucane walidacją (bez zapisu rezerwacji) też zużywają limit adresu.
    for (let i = 0; i < max; i += 1) {
      const error = await publicError(handleCreateBooking(ctx(ip(1)), { tenantId: SALON }));
      expect(error.status).toBe('invalid-argument');
    }
    expect(await counter(RATE_LIMITS.createPerIp, ip(1))).toBe(max);

    // Następna — nawet w pełni poprawna — jest odrzucona i nic nie zapisuje.
    expect(await publicError(handleCreateBooking(ctx(ip(1)), request()))).toMatchObject(TOO_MANY);
    expect(await countDocs()).toMatchObject({ bookings: 0, clients: 0 });

    // Inny adres rezerwuje normalnie; ten sam adres w następnym oknie też.
    await handleCreateBooking(ctx(ip(2)), request());
    const later = NOW + RATE_LIMITS.createPerIp.windowSec * 1000;
    await handleCreateBooking(ctx(ip(1), [], later), request({ clientPhone: phone(2), startMin: hm(12) }));
    expect(await countDocs()).toMatchObject({ bookings: 2 });
  });

  it('createBooking: limit na numer działa mimo zmiany adresu i zapisu numeru; ponowienia też się liczą', async () => {
    const { max } = RATE_LIMITS.createPerPhone;
    const first = request({ clientPhone: '500 000 001' });
    const created = await handleCreateBooking(ctx(ip(1)), first);
    // Ponowienia tym samym kluczem z coraz to innego adresu i w innym zapisie numeru.
    const notations = ['+48500000001', '500-000-001', '0048 500 000 001', '500000001'];
    for (let i = 1; i < max; i += 1) {
      const replay = await handleCreateBooking(ctx(ip(10 + i)), {
        ...first,
        clientPhone: notations[i % notations.length],
      });
      expect(replay.bookingId).toBe(created.bookingId);
    }
    expect(await counter(RATE_LIMITS.createPerPhone, `${SALON}|+48500000001`)).toBe(max);

    expect(await publicError(handleCreateBooking(ctx(ip(99)), first))).toMatchObject(TOO_MANY);
    expect(
      await publicError(handleCreateBooking(ctx(ip(98)), request({ startMin: hm(15) }))),
    ).toMatchObject(TOO_MANY);
    expect(await countDocs()).toMatchObject({ bookings: 1 });

    // Inny numer — bez przeszkód. Ten sam numer w innym salonie ma osobny licznik.
    await handleCreateBooking(ctx(ip(99)), request({ clientPhone: phone(2), startMin: hm(12) }));
    await handleCreateBooking(ctx(ip(99)), otherSalonRequest());
  });

  it('createBooking: godzinowy sufit salonu liczy tylko utworzone rezerwacje i ma własny sygnał `scope: salon`', async () => {
    const rule = RATE_LIMITS.createPerTenantHour;
    const first = request();
    await handleCreateBooking(ctx(ip(1)), first);
    expect(await counter(rule, SALON)).toBe(1);

    // Ponowienie, kolizja i błąd walidacji nie podnoszą licznika salonu.
    await handleCreateBooking(ctx(ip(1)), first);
    await publicError(handleCreateBooking(ctx(ip(2)), request({ clientPhone: phone(2) })));
    await publicError(handleCreateBooking(ctx(ip(3)), { tenantId: SALON }));
    expect(await counter(rule, SALON)).toBe(1);

    // Dopełnienie licznika do max − 1 (bez tworzenia 28 rezerwacji).
    for (let i = 1; i < rule.max - 1; i += 1) await recordRateLimit(db(), KEY, rule, SALON, NOW);
    await handleCreateBooking(ctx(ip(4)), request({ clientPhone: phone(3), startMin: hm(12) }));
    expect(await counter(rule, SALON)).toBe(rule.max);

    // Sufit osiągnięty: nowa rezerwacja z nowego adresu i numeru jest odrzucona, nic nie powstaje.
    // Odmowa jest rozróżnialna (`scope: 'salon'`), a log nazywa regułę.
    const before = await countDocs();
    const lines: LogLine[] = [];
    const refused = await publicError(
      handleCreateBooking(ctx(ip(5), lines), request({ clientPhone: phone(4), startMin: hm(14) })),
    );
    expect(refused.status).toBe('resource-exhausted');
    expect(refused.details).toEqual({ code: 'too_many_attempts', scope: 'salon' });
    expect(lines).toEqual([
      {
        level: 'info',
        event: 'createBooking.refused',
        fields: { details: { code: 'too_many_attempts', scope: 'salon' }, rule: 'create-tenant' },
      },
    ]);
    expect(await countDocs()).toEqual(before);
    expect(await counter(rule, SALON)).toBe(rule.max);

    // Drugi salon ma własny licznik; w następnej godzinie salon znów przyjmuje.
    await handleCreateBooking(ctx(ip(5)), otherSalonRequest({ clientPhone: phone(4) }));
    await handleCreateBooking(
      ctx(ip(5), [], NOW + rule.windowSec * 1000),
      request({ clientPhone: phone(4), startMin: hm(14) }),
    );
  });

  it('createBooking: przy pełnym suficie salonu ponowienie nadal zwraca link do istniejącej wizyty', async () => {
    const rule = RATE_LIMITS.createPerTenantHour;
    const first = request();
    const created = await handleCreateBooking(ctx(ip(1)), first);
    for (let i = 1; i < rule.max; i += 1) await recordRateLimit(db(), KEY, rule, SALON, NOW);
    expect(await counter(rule, SALON)).toBe(rule.max);

    // Odpowiedź zginęła po drodze — formularz ponawia tym samym kluczem.
    const lines: LogLine[] = [];
    const replay = await handleCreateBooking(ctx(ip(1), lines), first);
    expect(replay).toEqual(created);
    expect(lines.map((l) => l.event)).toEqual(['createBooking.replayed']);
    expect(await counter(rule, SALON)).toBe(rule.max);

    // Nowa rezerwacja (inny klucz) jest w tym czasie odrzucana sufitem; ta sama
    // klientka z nowym kluczem na ten sam termin — też (to nie jest ponowienie).
    for (const body of [request({ clientPhone: phone(2), startMin: hm(12) }), request()]) {
      expect((await publicError(handleCreateBooking(ctx(ip(2)), body))).details).toEqual({
        code: 'too_many_attempts',
        scope: 'salon',
      });
    }
    expect(await countDocs()).toMatchObject({ bookings: 1, clients: 1 });
  });

  it('limity adresu i numeru nie mają `scope`, a log odmowy nazywa regułę', async () => {
    const lines: LogLine[] = [];
    for (let i = 0; i < RATE_LIMITS.createPerPhone.max; i += 1) {
      await publicError(handleCreateBooking(ctx(ip(10 + i)), request({ serviceId: 'wylaczona', variantId: 'default' })));
    }
    const byPhone = await publicError(handleCreateBooking(ctx(ip(50), lines), request()));
    expect(byPhone.details).toEqual({ code: 'too_many_attempts' });

    for (let i = 0; i < RATE_LIMITS.createPerIp.max; i += 1) {
      await publicError(handleCreateBooking(ctx(ip(60)), {}));
    }
    const byIp = await publicError(handleCreateBooking(ctx(ip(60), lines), request({ clientPhone: phone(2) })));
    expect(byIp.details).toEqual({ code: 'too_many_attempts' });

    const access = { tenantId: SALON, bookingId: 'b1', manageToken: 'x' };
    for (let i = 0; i < RATE_LIMITS.managePerBooking.max; i += 1) {
      await publicError(handleGetBooking(ctx(ip(70)), access));
    }
    const byBooking = await publicError(handleGetBooking(ctx(ip(70), lines), access));
    expect(byBooking.details).toEqual({ code: 'too_many_attempts' });

    expect(lines.map((l) => [l.event, l.fields])).toEqual([
      ['createBooking.refused', { details: { code: 'too_many_attempts' }, rule: 'create-phone' }],
      ['createBooking.refused', { details: { code: 'too_many_attempts' }, rule: 'create-ip' }],
      ['getBooking.refused', { details: { code: 'too_many_attempts' }, rule: 'manage-booking' }],
    ]);
    expect(await countDocs()).toMatchObject({ bookings: 0 });
  }, 60_000);

  it('funkcje z tokenem: cudzy adres nie blokuje właścicielki wizyty', async () => {
    const { max, windowSec } = RATE_LIMITS.managePerBooking;
    const created = await handleCreateBooking(ctx(ip(1)), request());
    const access = { tenantId: SALON, bookingId: created.bookingId, manageToken: created.manageToken };

    // Obcy zna identyfikator wizyty (jest w dokumencie dnia) i z jednego adresu
    // zgaduje token aż do wyczerpania swojej puli — i jeszcze trochę.
    const stranger = ip(66);
    const guesses: PublicError[] = [];
    for (let i = 0; i < max + 5; i += 1) {
      guesses.push(
        await publicError(
          [handleGetBooking, handleCancelBooking, handleRescheduleBooking][i % 3](ctx(stranger), {
            ...access,
            manageToken: `zgadywany-${i}`,
            date: DATE,
            startMin: hm(15),
          }),
        ),
      );
    }
    expect(guesses.filter((e) => e.status === 'not-found')).toHaveLength(max);
    expect(guesses.filter((e) => e.status === 'resource-exhausted')).toHaveLength(5);
    // Obcy jest zablokowany na tej wizycie nawet z poprawnym tokenem…
    expect(await publicError(handleGetBooking(ctx(stranger), access))).toMatchObject(TOO_MANY);
    expect(await counter(RATE_LIMITS.managePerBooking, `${SALON}|${created.bookingId}|${stranger}`)).toBe(max + 6);

    // …a właścicielka z własnego adresu czyta, zmienia i odwołuje wizytę bez przeszkód.
    expect(await handleGetBooking(ctx(ip(1)), access)).toMatchObject({ status: 'confirmed', canCancel: true });
    expect(
      await handleRescheduleBooking(ctx(ip(1)), { ...access, date: DATE, startMin: hm(15) }),
    ).toMatchObject({ startMin: hm(15) });
    expect(await handleCancelBooking(ctx(ip(1)), access)).toMatchObject({ status: 'cancelled' });
    expect(await counter(RATE_LIMITS.managePerBooking, `${SALON}|${created.bookingId}|${ip(1)}`)).toBe(3);

    // Obcy po upływie okna dostaje z powrotem zwykłą odpowiedź (zły token = brak wizyty).
    expect(
      (await publicError(handleGetBooking(ctx(stranger, [], NOW + windowSec * 1000), { ...access, manageToken: 'x' }))).status,
    ).toBe('not-found');
  }, 60_000);

  it('adresy IPv6 z jednego prefiksu /64 dzielą licznik; inny prefiks i IPv4 zapisany jako IPv6 — nie', async () => {
    const { max } = RATE_LIMITS.createPerIp;
    const host = (n: number) => `2001:db8:1:2:${n.toString(16)}:aaaa:bbbb:${(n * 7).toString(16)}`;
    // Każda próba z innego adresu tego samego /64 (pula dokumentacyjna 2001:db8::/32).
    for (let i = 0; i < max; i += 1) {
      expect((await publicError(handleCreateBooking(ctx(host(i + 1)), {}))).status).toBe('invalid-argument');
    }
    expect(await counter(RATE_LIMITS.createPerIp, '2001:db8:1:2::/64')).toBe(max);
    expect(await publicError(handleCreateBooking(ctx('2001:0DB8:0001:0002::1'), request()))).toMatchObject(TOO_MANY);
    expect(await publicError(handleCreateBooking(ctx('[2001:db8:1:2:ffff::9]'), request()))).toMatchObject(TOO_MANY);

    // Sąsiedni prefiks ma własny licznik.
    await handleCreateBooking(ctx('2001:db8:1:3::1'), request());

    // IPv4 zapisany jako IPv6 liczy się razem z tym samym adresem IPv4.
    for (let i = 0; i < max; i += 1) {
      await publicError(handleCreateBooking(ctx(i % 2 === 0 ? `::ffff:${ip(8)}` : ip(8)), {}));
    }
    expect(await counter(RATE_LIMITS.createPerIp, ip(8))).toBe(max);
    expect(await publicError(handleCreateBooking(ctx(`::ffff:${ip(8)}`), request({ clientPhone: phone(2) })))).toMatchObject(TOO_MANY);
    expect(await countDocs()).toMatchObject({ bookings: 1 });
  }, 60_000);

  it('granica okna: ostatnia milisekunda należy do starego okna, pierwsza następnego — do nowego', async () => {
    const rule = RATE_LIMITS.createPerIp;
    const windowMs = rule.windowSec * 1000;
    // NOW leży równo na początku okna.
    expect(NOW % windowMs).toBe(0);
    const end = NOW + windowMs;
    const attempt = (now: number) => publicError(handleCreateBooking(ctx(ip(1), [], now), {}));

    for (let i = 0; i < rule.max; i += 1) {
      expect((await attempt(i % 2 === 0 ? NOW : end - 1)).status).toBe('invalid-argument');
    }
    expect((await attempt(end - 1)).status).toBe('resource-exhausted');
    // Równo na końcu okna zaczyna się nowe: licznik od zera.
    expect((await attempt(end)).status).toBe('invalid-argument');
    expect(await counter(rule, ip(1), end - 1)).toBe(rule.max + 1);
    expect(await counter(rule, ip(1), end)).toBe(1);
    // Licznik starego okna ma `expiresAt` po jego końcu (dla polityki TTL).
    const old = await db()
      .collection(RATE_LIMIT_COLLECTION)
      .doc(rateLimitDocId(rule, ip(1), KEY, NOW))
      .get();
    expect(old.get('expiresAt').toMillis()).toBeGreaterThanOrEqual(end);

    // To samo dla sufitu salonu (sprawdzenie bez zliczania): pełny do ostatniej ms godziny.
    const hourly = RATE_LIMITS.createPerTenantHour;
    const hourEnd = NOW + hourly.windowSec * 1000;
    expect(NOW % (hourly.windowSec * 1000)).toBe(0);
    for (let i = 0; i < hourly.max; i += 1) await recordRateLimit(db(), KEY, hourly, SALON, hourEnd - 1);
    expect(
      (await publicError(handleCreateBooking(ctx(ip(2), [], hourEnd - 1), request()))).details,
    ).toEqual({ code: 'too_many_attempts', scope: 'salon' });
    await handleCreateBooking(ctx(ip(2), [], hourEnd), request());
  }, 60_000);

  it('funkcje z tokenem: limit na adres; brak adresu to jeden wspólny kubełek', async () => {
    const { max } = RATE_LIMITS.managePerIp;
    for (const address of [ip(1), undefined]) {
      for (let done = 0; done < max; done += 20) {
        const errors = await Promise.all(
          Array.from({ length: 20 }, () => publicError(handleGetBooking(ctx(address), {}))),
        );
        expect(errors.every((e) => e.status === 'invalid-argument')).toBe(true);
      }
      expect(await publicError(handleGetBooking(ctx(address), {}))).toMatchObject(TOO_MANY);
    }
    expect(await counter(RATE_LIMITS.managePerIp, 'unknown')).toBe(max + 1);
    // Inny adres nie jest objęty.
    expect((await publicError(handleGetBooking(ctx(ip(2)), {}))).status).toBe('invalid-argument');
    // Limit funkcji z tokenem nie zużywa limitu rezerwacji z tego samego adresu.
    await handleCreateBooking(ctx(ip(1)), request());
  }, 60_000);

  it('liczniki nie zawierają adresu, numeru, identyfikatora wizyty ani salonu', async () => {
    const created = await handleCreateBooking(ctx(ip(77)), request());
    const access = { tenantId: SALON, bookingId: created.bookingId, manageToken: created.manageToken };
    await handleGetBooking(ctx(ip(77)), access);
    await handleCancelBooking(ctx(ip(77)), access);

    const snap = await db().collection(RATE_LIMIT_COLLECTION).get();
    expect(snap.size).toBe(5);
    expect(snap.docs.map((d) => d.get('rule')).sort()).toEqual(
      ['create-ip', 'create-phone', 'create-tenant', 'manage-booking', 'manage-ip'].sort(),
    );
    for (const doc of snap.docs) {
      expect(doc.id).toMatch(/^[0-9a-f]{32}_\d+$/);
      expect(Object.keys(doc.data()).sort()).toEqual(['count', 'expiresAt', 'rule']);
      expect(doc.get('expiresAt').toMillis()).toBeGreaterThan(NOW);
    }
    const text = JSON.stringify(snap.docs.map((d) => [d.id, d.data()]));
    for (const raw of [ip(77), '203.0.113', '500000001', created.bookingId, SALON, created.manageToken]) {
      expect(text).not.toContain(raw);
    }
  });
});

// ============================================================
describe('logi bez danych osobowych', () => {
  it('żaden wpis logu z sukcesów, odmów i awarii nie zawiera danych klientki, tokenu, klucza ani adresu', async () => {
    const lines: LogLine[] = [];
    const address = ip(42);
    const c = (now: number = NOW) => ctx(address, lines, now);
    const pii = {
      clientName: 'Żaneta Tajemnicza-Kowalska',
      clientPhone: '500 000 001',
      clientEmail: 'zaneta.tajemnicza@example.test',
      clientNote: 'Uczulenie na amoniak, prosze o delikatna farbe',
    };
    const first = request(pii);

    // --- sukcesy ---
    const created = await handleCreateBooking(c(), first);
    await handleCreateBooking(c(), first); // ponowienie
    const access = { tenantId: SALON, bookingId: created.bookingId, manageToken: created.manageToken };
    await handleGetBooking(c(), access);
    await handleRescheduleBooking(c(), { ...access, date: DATE, startMin: hm(14) });
    await handleRescheduleBooking(c(), { ...access, date: DATE, startMin: hm(14) }); // bez zmiany

    // --- odmowy, w których dane osobowe są w samym błędnym polu ---
    const refusals: (() => Promise<unknown>)[] = [
      () => handleCreateBooking(c(), { ...first, idempotencyKey: `${first.idempotencyKey}x`, startMin: hm(14) }),
      () => handleCreateBooking(c(), { ...request(pii), clientPhone: '500 000 00' }),
      () => handleCreateBooking(c(), { ...request(pii), clientEmail: 'zaneta.tajemnicza(at)example.test' }),
      () => handleCreateBooking(c(), { ...request(pii), clientName: `${pii.clientName} <b>` + 'x'.repeat(200) }),
      () => handleCreateBooking(c(), { ...request(pii), clientNote: pii.clientNote.repeat(40) }),
      () => handleCreateBooking(c(), { ...request(pii), idempotencyKey: 'krotki-klucz-Żanety' }),
      () => handleCreateBooking(c(), { ...first, serviceId: 'koloryzacja', variantId: 'default' }), // ten sam klucz, inne dane
      () => handleCreateBooking(c(), { ...request(pii), tenantId: 'nie-ma-salonu' }),
      () => handleGetBooking(c(), { ...access, manageToken: `${created.manageToken}x` }),
      () => handleGetBooking(c(), { ...access, manageToken: 12345 }),
      () => handleCancelBooking(c(), { ...access, tenantId: OTHER_SALON }),
      () => handleRescheduleBooking(c(), { ...access, date: 'jutro', startMin: hm(14) }),
      () => handleRescheduleBooking(c(), { ...access, date: DATE, startMin: hm(8) }),
      () => handleCancelBooking(c(zonedToInstant(DATE, hm(13), TZ)), access),
    ];
    for (const refusalPromise of refusals) await publicError(refusalPromise());

    // --- ostrzeżenia: zepsuta lista wizyt na karcie klientki ---
    const [card] = (await db().collection(paths.clients(SALON)).get()).docs;
    await card.ref.update({
      upcomingBookings: [...card.get('upcomingBookings'), { bookingId: 5, date: pii.clientName }],
    });
    await handleCreateBooking(c(), request({ ...pii, startMin: hm(16) }));

    // --- błąd konfiguracji: zepsuty indeks dnia ---
    const dayRef = db().doc(paths.day(SALON, KINGA, DATE));
    const good = (await dayRef.get()).data()!;
    await dayRef.update({ busy: [{ startMin: 'x', note: pii.clientPhone }] });
    await publicError(handleCreateBooking(c(), request({ ...pii, startMin: hm(11) })));
    await publicError(handleCancelBooking(c(), access));
    await publicError(handleRescheduleBooking(c(), { ...access, date: DATE, startMin: hm(15) }));
    await dayRef.set(good);

    // --- nieznana awaria, której komunikat cytuje dane z żądania ---
    const leaky = new Proxy(db(), {
      get() {
        throw new Error(`Nie udało się zapisać ${pii.clientName} +48500000001 ${created.manageToken}`);
      },
    });
    await publicError(handleCreateBooking(ctx(address, lines, NOW, leaky), first));
    await publicError(handleGetBooking(ctx(address, lines, NOW, leaky), access));

    // --- limit zapytań ---
    for (let i = 0; i < RATE_LIMITS.createPerPhone.max; i += 1) {
      await publicError(handleCreateBooking(c(), { ...first, startMin: hm(9) }));
    }
    await handleCancelBooking(c(), access);

    // Zdarzenia, które miały się pojawić (inaczej test niczego by nie dowodził).
    const events = new Set(lines.map((l) => l.event));
    for (const event of [
      'createBooking.created',
      'createBooking.replayed',
      'createBooking.refused',
      'createBooking.upcoming_bookings_malformed',
      'createBooking.config',
      'createBooking.failed',
      'getBooking.ok',
      'getBooking.refused',
      'getBooking.failed',
      'cancelBooking.ok',
      'cancelBooking.refused',
      'cancelBooking.config',
      'rescheduleBooking.ok',
      'rescheduleBooking.refused',
      'rescheduleBooking.config',
    ]) {
      expect(events, `brak zdarzenia ${event}`).toContain(event);
    }
    expect(lines.some((l) => (l.fields.details as { code?: string })?.code === 'too_many_attempts')).toBe(true);
    expect(lines.length).toBeGreaterThan(30);

    const text = JSON.stringify(lines);
    const forbidden = [
      'Żaneta', 'Zaneta', 'Tajemnicza', 'Kowalska',
      '500000001', '500 000 001', '500 000 00', '+48', '48500',
      'zaneta', 'example.test', '(at)',
      'amoniak', 'Uczulenie',
      created.manageToken, created.manageToken.slice(0, 12),
      first.idempotencyKey, first.idempotencyKey.slice(0, 13), 'krotki-klucz',
      address, '203.0.113',
      'Nie udało się', 'jutro',
    ];
    for (const secret of forbidden) {
      expect(text.includes(secret), `log zawiera „${secret}"`).toBe(false);
    }
    // Skrót tokenu też nie trafia do logów.
    const stored = (await bookingsOf()).find((b) => b.id === created.bookingId)!;
    expect(text).not.toContain(stored.manageTokenHash);
    // Dozwolone w logach: identyfikatory, kody, liczby.
    expect(lines.find((l) => l.event === 'createBooking.created')!.fields).toMatchObject({
      tenantId: SALON,
      bookingId: created.bookingId,
    });

    // Przy okazji: baza nadal bez tokenu i klucza idempotencji.
    const dump = await dumpDatabase();
    expect(dump).not.toContain(created.manageToken);
    expect(dump).not.toContain(first.idempotencyKey);
    expect(dump).not.toContain(address);
  }, 120_000);
});
