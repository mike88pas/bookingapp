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
  services: Omit<Model.Service, 'updatedAt'>[];
  weekly: Record<string, Model.WeeklyAvailability['days']>;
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
  it('seed ma 22 usługi Atelier Nouvé i 4 usługi milosz-mma', () => {
    expect(nouve.services).toHaveLength(22);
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
    // 17 usług instant Nouvé (9 × 3 warianty + 8 × 1) + 4 usługi MMA
    expect(checked).toBe(9 * 3 + 8 + 4);
  });

  it('usługi „na zapytanie" z seeda nie są rezerwowalne online', () => {
    const requests = nouve.services.filter((s) => s.bookingMode === 'request');
    expect(requests).toHaveLength(5);
    for (const service of requests) {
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
      expect(result.ok ? 'ok' : result.code).toBe('service_not_bookable');
    }
  });
});
