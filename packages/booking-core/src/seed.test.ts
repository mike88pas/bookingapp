// Dane seeda (scripts/seed/seed-data.ts) przechodzą przez walidatory i silnik.
//
// Seed leży poza pakietem i używa importów z rozszerzeniem `.ts`, których
// kompilacja tego pakietu (`tsc -b`, projekt composite) nie dopuszcza — dlatego
// moduł jest ładowany dynamicznie, a tutaj opisany jest tylko potrzebny kształt.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Model } from '@bookingapp/shared-types';
import { planBooking } from './booking';
import { listDaySlots } from './day';
import { LIMITS, utc, WARSAW } from './testing';
import { validateService, validateWeeklyAvailability } from './validate';

interface SeedSalonShape {
  tenant: { id: string; timezone: string; bookingLimits: Model.BookingLimits };
  staff: { id: string }[];
  categories: Model.ServiceCategory[];
  services: Omit<Model.Service, 'updatedAt'>[];
  weekly: Record<string, Model.WeeklyAvailability['days']>;
  bookings: { serviceId: string; variantId: string }[];
}

const SEED_MODULE: string = '../../../scripts/seed/seed-data.ts';

let salons: SeedSalonShape[] = [];
let nouve: SeedSalonShape;

beforeAll(async () => {
  const seed = (await import(/* @vite-ignore */ SEED_MODULE)) as { SALONS: SeedSalonShape[] };
  salons = seed.SALONS;
  nouve = salons.find((s) => s.tenant.id === 'atelier-nouve')!;
});

describe('dane seeda a walidatory', () => {
  it('seed ma 32 usługi Atelier Nouvé i 4 usługi milosz-mma', () => {
    expect(nouve.services).toHaveLength(32);
    expect(new Set(nouve.services.map((s) => s.id)).size).toBe(32);
    expect(salons.find((s) => s.tenant.id === 'milosz-mma')?.services).toHaveLength(4);
  });

  it('każda usługa przechodzi validateService bez błędów i bez ostrzeżeń', () => {
    const problems = salons.flatMap((salon) =>
      salon.services.flatMap((service) =>
        validateService(service, { slotStepMin: salon.tenant.bookingLimits.slotStepMin }).map(
          (issue) => `${salon.tenant.id}/${service.id}: ${issue.path} ${issue.code}`,
        ),
      ),
    );
    expect(problems).toEqual([]);
  });

  it('każdy grafik tygodniowy przechodzi validateWeeklyAvailability', () => {
    const problems = salons.flatMap((salon) =>
      Object.entries(salon.weekly).flatMap(([staffId, days]) =>
        validateWeeklyAvailability({ days }).map(
          (issue) => `${salon.tenant.id}/${staffId}: ${issue.path} ${issue.code}`,
        ),
      ),
    );
    expect(problems).toEqual([]);
  });

  it('każdy wariant każdej usługi instant ma terminy, a serwer przyjmuje pierwszy i ostatni', () => {
    // piątek 2027-01-15; „teraz" = poniedziałek 2027-01-11 12:00 w Warszawie
    const now = utc('2027-01-11T11:00:00Z');
    const date = '2027-01-15';
    let checked = 0;
    for (const salon of salons) {
      for (const service of salon.services) {
        if (service.bookingMode !== 'instant') continue;
        for (const variant of service.variants) {
          for (const staffId of service.staffIds) {
            const weekly = { days: salon.weekly[staffId] };
            const slots = listDaySlots({
              date,
              timezone: salon.tenant.timezone,
              now,
              limits: salon.tenant.bookingLimits,
              weekly,
              segments: variant.segments,
              bufferAfterMin: service.bufferAfterMin,
            });
            const label = `${salon.tenant.id}/${service.id}/${variant.id}/${staffId}`;
            expect(slots.length, label).toBeGreaterThan(0);
            for (const startMin of [slots[0], slots.at(-1)!]) {
              const result = planBooking({
                mode: 'online',
                now,
                timezone: salon.tenant.timezone,
                limits: salon.tenant.bookingLimits,
                service,
                variantId: variant.id,
                staffId,
                date,
                startMin,
                weekly,
                ref: 'test',
              });
              expect(result.ok, `${label} @ ${startMin}`).toBe(true);
            }
            checked += 1;
          }
        }
      }
    }
    // 32 usługi Nouvé (każda: jeden wariant, jedna osoba) + 4 usługi MMA
    expect(checked).toBe(32 + 4);
  });

  it('usługa „na zapytanie" nie jest rezerwowalna online (mechanizm zostaje, choć Nouvé go nie używa)', () => {
    // Od 2026-12-14 wszystkie usługi Nouvé są `instant` — sprawdzamy mechanizm
    // na każdej usłudze seeda przełączonej na `request`.
    for (const original of nouve.services) {
      const service = { ...original, bookingMode: 'request' as const };
      const result = planBooking({
        mode: 'online',
        now: utc('2027-01-11T11:00:00Z'),
        timezone: WARSAW,
        limits: LIMITS,
        service,
        variantId: 'default',
        staffId: service.staffIds[0],
        date: '2027-01-15',
        startMin: 600,
        weekly: { days: nouve.weekly[service.staffIds[0]] },
        ref: 'test',
      });
      expect(result.ok ? 'ok' : result.code, service.id).toBe('service_not_bookable');
    }
  });
});

// Ustalenia z cennika Booksy (docs/booksy-profil.md) i z odpowiedzi salonu
// z 2026-12-14. Zmiana którejkolwiek liczby w seedzie ma być świadoma.
describe('Atelier Nouvé — oferta i reguły salonu', () => {
  const variantOf = (id: string) => {
    const service = nouve.services.find((s) => s.id === id);
    expect(service, id).toBeDefined();
    return service!.variants[0];
  };
  const minutes = (v: Model.ServiceVariant) => v.segments.reduce((sum, s) => sum + s.durationMin, 0);

  it('kategorie: siedem fryzjerskich i jedna „Styl i wizerunek"', () => {
    const count = (categoryId: string) => nouve.services.filter((s) => s.categoryId === categoryId).length;
    expect(
      [...nouve.categories].sort((a, b) => a.order - b.order).map((c) => [c.id, c.name, count(c.id)]),
    ).toEqual([
      ['konsultacja', 'Konsultacja', 1],
      ['strzyzenia', 'Strzyżenia', 4],
      ['koloryzacja', 'Koloryzacja, blond, refleksy', 5],
      ['stylizacja', 'Stylizacja', 1],
      ['hair-spa', 'Head & Hair Spa', 3],
      ['pielegnacja', 'Pielęgnacja i odbudowa', 6],
      ['przedluzanie', 'Przedłużanie i zagęszczanie', 3],
      ['styl-i-wizerunek', 'Styl i wizerunek', 9],
    ]);
    for (const category of nouve.categories) {
      expect(category.active).toBe(true);
      expect(category.description, category.id).toBeUndefined();
    }
    // Kolejność w kategorii: 1..n bez dziur.
    for (const category of nouve.categories) {
      const orders = nouve.services.filter((s) => s.categoryId === category.id).map((s) => s.order);
      expect(orders).toEqual(orders.map((_, i) => i + 1));
    }
  });

  it('Kinga wykonuje 23 usługi fryzjerskie, Aga 9 usług stylu; żadnej wspólnej', () => {
    const by = (sid: string) => nouve.services.filter((s) => s.staffIds.includes(sid));
    expect(by('kinga')).toHaveLength(23);
    expect(by('aga')).toHaveLength(9);
    expect(by('aga').every((s) => s.categoryId === 'styl-i-wizerunek')).toBe(true);
    expect(by('kinga').some((s) => s.categoryId === 'styl-i-wizerunek')).toBe(false);
    expect(nouve.services.every((s) => s.staffIds.length === 1)).toBe(true);
  });

  it('każda usługa: instant, jeden wariant, jeden segment pracy, bez buforu, bez opisu i bez konsultacji', () => {
    for (const service of nouve.services) {
      expect(service.bookingMode, service.id).toBe('instant');
      expect(service.active, service.id).toBe(true);
      expect(service.variants, service.id).toHaveLength(1);
      expect(service.variants[0].segments, service.id).toHaveLength(1);
      expect(service.variants[0].segments[0].kind, service.id).toBe('work');
      expect(service.bufferAfterMin, service.id).toBe(0);
      expect(service.description, service.id).toBe('');
      expect(service.consultationServiceId, service.id).toBeUndefined();
      expect(service.name.trim(), service.id).not.toBe('');
    }
    expect(JSON.stringify(nouve.services)).not.toContain('processing');
  });

  it('każda usługa ma cenę: liczbę całkowitą groszy w pełnych złotych; bezpłatne to 0 i `fixed`, nie null', () => {
    for (const service of nouve.services) {
      const { priceGr, priceType } = service.variants[0];
      expect(priceGr, service.id).not.toBeNull();
      expect(Number.isInteger(priceGr), service.id).toBe(true);
      expect((priceGr as number) % 100, service.id).toBe(0);
      if (priceGr === 0) expect(priceType, service.id).toBe('fixed');
    }
    expect(nouve.services.filter((s) => s.variants[0].priceGr === 0).map((s) => s.id).sort()).toEqual([
      'konsultacja-fryzjerska',
      'zakupy-w-atelier',
    ]);
    expect(nouve.services.filter((s) => s.variants[0].priceType === 'from')).toHaveLength(18);
    expect(nouve.services.filter((s) => s.variants[0].priceType === 'fixed')).toHaveLength(14);
  });

  it.each([
    // [id, minuty, grosze, typ ceny] — wiersze cennika
    ['konsultacja-fryzjerska', 15, 0, 'fixed'], // Booksy: 10 min, zaokrąglone do siatki
    ['strzyzenie-damskie', 30, 6000, 'from'],
    ['strzyzenie-meskie', 30, 5000, 'from'],
    ['strzyzenie-mycie-stylizacja', 45, 10000, 'fixed'],
    ['strzyzenie-pielegnacja-stylizacja', 60, 13000, 'fixed'],
    ['koloryzacja-jednolita', 90, 18000, 'from'],
    ['refleksy-front-blond', 150, 30000, 'from'],
    ['balayage-airtouch-shatush', 210, 45000, 'from'],
    ['tonowanie', 75, 16000, 'fixed'],
    ['dekoloryzacja-kwasowa', 180, 45000, 'fixed'],
    ['mycie-stylizacja', 45, 8000, 'fixed'], // Booksy: 40 min
    ['hair-head-spa', 90, 18000, 'fixed'], // Booksy: 1 h 20 min
    ['masaz-shiatsu', 30, 8000, 'fixed'],
    ['masaz-tao-tao-gua-sha', 30, 8000, 'fixed'],
    ['odbudowa-k18', 30, 10000, 'from'],
    ['regeneracja-olaplex', 30, 10000, 'from'],
    ['sauna-ozonowa', 30, 9000, 'fixed'],
    ['botox-na-wlosy', 120, 25000, 'from'],
    ['keratynowe-prostowanie', 180, 45000, 'from'],
    ['nanoplastia', 210, 50000, 'from'],
    ['rekonstrukcja-bokow', 120, 70000, 'from'],
    ['przedluzanie-zageszczanie', 210, 100000, 'from'],
    ['sciagniecie-wlosow', 90, 15000, 'from'],
    ['analiza-kolorystyczna', 60, 15000, 'fixed'],
    ['zakupy-w-atelier', 30, 0, 'fixed'],
    ['analiza-sylwetki', 60, 15000, 'fixed'],
    ['przeglad-szafy', 180, 30000, 'from'],
    ['analiza-kolorystyczna-i-sylwetki', 120, 25000, 'fixed'],
    ['zakupy-ze-stylistka', 180, 30000, 'from'],
    ['metamorfoza-wizerunkowa', 180, 40000, 'from'],
    ['metamorfoza-atelier', 240, 55000, 'from'],
    ['metamorfoza-atelier-premium', 390, 80000, 'from'],
  ] as const)('%s: %i min, %i gr, %s', (id, durationMin, priceGr, priceType) => {
    const variant = variantOf(id);
    expect(minutes(variant)).toBe(durationMin);
    expect(variant.priceGr).toBe(priceGr);
    expect(variant.priceType).toBe(priceType);
  });

  it('pisownia „Balayage"; informacja przed wizytą tylko przy analizach u Agi', () => {
    const names = nouve.services.map((s) => s.name).join('\n');
    expect(names).toContain('Balayage / AirTouch / Shatush + Tonowanie');
    expect(names).not.toMatch(/Baleyage/i);
    const note = 'Przyjdź bez makijażu i w prostym ubraniu, np. w legginsach i koszulce.';
    expect(
      nouve.services.filter((s) => s.preVisitNote !== undefined).map((s) => [s.id, s.preVisitNote]),
    ).toEqual([
      ['analiza-kolorystyczna', note],
      ['analiza-sylwetki', note],
      ['analiza-kolorystyczna-i-sylwetki', note],
    ]);
  });

  it('godziny pracy z odpowiedzi salonu, te same dla obu osób', () => {
    const day = (startHour: number, endHour: number) => [{ startMin: startHour * 60, endMin: endHour * 60 }];
    const expected = {
      mon: day(8, 16),
      tue: day(8, 18),
      wed: day(8, 18),
      thu: day(8, 16),
      fri: day(8, 16),
      sat: day(8, 13),
      sun: [],
    };
    expect(Object.keys(nouve.weekly).sort()).toEqual(['aga', 'kinga']);
    expect(nouve.weekly.kinga).toEqual(expected);
    expect(nouve.weekly.aga).toEqual(expected);
  });

  it('limity: horyzont 180 dni, siatka 15 min, wyprzedzenie 2 h, odwołanie do początku wizyty, bezpiecznik 10 wizyt', () => {
    expect(nouve.tenant.bookingLimits).toEqual({
      slotStepMin: 15,
      minLeadMin: 120,
      horizonDays: 180,
      freeCancelMin: 0,
      maxActiveBookingsPerPhone: 10,
    });
    // Salon MMA zostaje na wartościach domyślnych.
    expect(salons.find((s) => s.tenant.id === 'milosz-mma')?.tenant.bookingLimits).toMatchObject({
      horizonDays: 60,
      freeCancelMin: 1440,
      maxActiveBookingsPerPhone: 3,
    });
  });

  it('wizyta musi się w całości zmieścić w godzinach: sobota 8:00–13:00, ostatni termin kończy się o 13:00', () => {
    const now = utc('2027-01-11T11:00:00Z');
    const saturday = '2027-01-16';
    const slotsFor = (id: string, date: string) =>
      listDaySlots({
        date,
        timezone: nouve.tenant.timezone,
        now,
        limits: nouve.tenant.bookingLimits,
        weekly: { days: nouve.weekly.kinga },
        segments: variantOf(id).segments,
        bufferAfterMin: 0,
      });
    const haircut = slotsFor('strzyzenie-damskie', saturday);
    expect(haircut[0]).toBe(8 * 60);
    expect(haircut.at(-1)).toBe(12 * 60 + 30);
    // 3 h 30 min w sobotę: 8:00–9:30 (koniec najpóźniej o 13:00).
    expect(slotsFor('balayage-airtouch-shatush', saturday)).toEqual([480, 495, 510, 525, 540, 555, 570]);
    // 6 h 30 min nie mieści się w sobocie; w środę (8:00–18:00) kończy się najpóźniej o 18:00.
    expect(slotsFor('metamorfoza-atelier-premium', saturday)).toEqual([]);
    expect(slotsFor('metamorfoza-atelier-premium', '2027-01-13').at(-1)).toBe(18 * 60 - 390);
    expect(slotsFor('strzyzenie-damskie', '2027-01-17')).toEqual([]); // niedziela
  });

  it('horyzont 180 dni: 180. dzień jest rezerwowalny, 181. już nie', () => {
    const now = utc('2027-01-11T11:00:00Z');
    const attempt = (date: string) =>
      planBooking({
        mode: 'online',
        now,
        timezone: nouve.tenant.timezone,
        limits: nouve.tenant.bookingLimits,
        service: nouve.services.find((s) => s.id === 'strzyzenie-damskie')!,
        variantId: 'default',
        staffId: 'kinga',
        date,
        startMin: 10 * 60,
        weekly: { days: nouve.weekly.kinga },
        ref: 'test',
      });
    // 2027-01-11 + 180 dni = 2027-07-10 (sobota), + 181 = niedziela — bierzemy dni robocze wokół granicy.
    expect(attempt('2027-07-09').ok).toBe(true);
    expect(attempt('2027-07-10').ok).toBe(true);
    const beyond = attempt('2027-07-12'); // poniedziałek, 182. dzień
    expect(beyond.ok).toBe(false);
  });

  it('przykładowe wizyty emulatora wskazują istniejące usługi i warianty', () => {
    expect(nouve.bookings.length).toBeGreaterThan(0);
    for (const booking of nouve.bookings) {
      const service = nouve.services.find((s) => s.id === booking.serviceId);
      expect(service, booking.serviceId).toBeDefined();
      expect(service!.variants.some((v) => v.id === booking.variantId), booking.serviceId).toBe(true);
    }
  });
});
