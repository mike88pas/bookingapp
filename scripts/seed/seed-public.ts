/**
 * Publiczne dokumenty salonu z danych seeda — wspólne dla seeda emulatora
 * (`seed-emulator.ts`) i seeda projektu dev (`seed-dev.ts`).
 *
 * „Publiczne" = to, co reguły Firestore pozwalają czytać każdemu: dokument
 * salonu, kategorie, usługi, profile personelu i grafik tygodniowy. Nic stąd
 * nie zależy od kont Auth ani od danych klientek.
 *
 * Bez Firebase: znacznik czasu jest parametrem (emulator podaje `Timestamp`
 * z Admin SDK, seed dev — `Date`).
 */
import {
  hasErrors,
  validateService,
  validateWeeklyAvailability,
} from '../../packages/booking-core/src/index.ts';
import { paths, SLOT_STEP_MIN } from '../../packages/shared-types/src/model/index.ts';
import type { SeedSalon } from './seed-data.ts';

export interface PublicDocs {
  /** ścieżka dokumentu → dane */
  docs: Map<string, object>;
  /** kolekcja (etykieta do raportu) → oczekiwana liczba dokumentów */
  expected: {
    'tenant (dokument salonu)': number;
    categories: number;
    services: number;
    staff: number;
    'staff/*/availability': number;
  };
}

export function fail(message: string): never {
  throw new Error(`Błąd danych seeda: ${message}`);
}

/**
 * Buduje i SPRAWDZA publiczne dokumenty jednego salonu. Błąd danych (usługa
 * poza siatką, nieznana osoba, zepsute godziny) przerywa przed jakimkolwiek
 * zapisem — te same walidatory `booking-core`, przez które dokument przejdzie
 * w transakcji rezerwacji.
 */
export function buildPublicDocs(salon: SeedSalon, now: unknown): PublicDocs {
  const tid = salon.tenant.id;
  const docs = new Map<string, object>();

  docs.set(paths.tenant(tid), { ...salon.tenant, createdAt: now, updatedAt: now });

  for (const category of salon.categories) {
    docs.set(paths.category(tid, category.id), category);
  }

  const categoryIds = new Set(salon.categories.map((c) => c.id));
  const staffById = new Map(salon.staff.map((s) => [s.id, s]));
  for (const service of salon.services) {
    if (!categoryIds.has(service.categoryId)) fail(`${service.id}: nieznana kategoria`);
    if (service.staffIds.length === 0) fail(`${service.id}: brak osób`);
    for (const sid of service.staffIds) {
      if (!staffById.has(sid)) fail(`${service.id}: nieznana osoba ${sid}`);
    }
    if (service.bookingMode === 'instant' && service.variants.length === 0) {
      fail(`${service.id}: usługa instant bez wariantu`);
    }
    if (service.bufferAfterMin % SLOT_STEP_MIN !== 0) fail(`${service.id}: bufor poza siatką`);
    for (const variant of service.variants) {
      if (variant.segments.length === 0) fail(`${service.id}/${variant.id}: brak segmentów`);
      for (const segment of variant.segments) {
        if (segment.durationMin <= 0 || segment.durationMin % SLOT_STEP_MIN !== 0) {
          fail(`${service.id}/${variant.id}: czas poza siatką ${SLOT_STEP_MIN} min`);
        }
      }
    }
    const issues = validateService(service, { slotStepMin: salon.tenant.bookingLimits.slotStepMin });
    if (hasErrors(issues)) {
      fail(`${service.id}: ${issues.map((i) => `${i.path} ${i.code}`).join(', ')}`);
    }
    docs.set(paths.service(tid, service.id), { ...service, updatedAt: now });
  }
  const serviceById = new Map(salon.services.map((s) => [s.id, s]));

  // `consultationServiceId`: tylko przy usłudze „na zapytanie" i tylko na
  // aktywną usługę `instant` tego samego salonu.
  for (const service of salon.services) {
    const targetId = service.consultationServiceId;
    if (targetId === undefined) continue;
    if (service.bookingMode !== 'request') {
      fail(`${service.id}: consultationServiceId przy usłudze, która nie jest „na zapytanie"`);
    }
    const target = serviceById.get(targetId) ?? fail(`${service.id}: nieznana konsultacja ${targetId}`);
    if (target.bookingMode !== 'instant' || !target.active) {
      fail(`${service.id}: konsultacja ${targetId} nie jest rezerwowalna online`);
    }
  }

  for (const person of salon.staff) {
    docs.set(paths.staff(tid, person.id), person);
    const days = salon.weekly[person.id] ?? fail(`${person.id}: brak godzin pracy`);
    if (hasErrors(validateWeeklyAvailability({ days }))) fail(`${person.id}: zepsute godziny pracy`);
    docs.set(paths.weeklyAvailability(tid, person.id), { days, updatedAt: now });
  }

  return {
    docs,
    expected: {
      'tenant (dokument salonu)': 1,
      categories: salon.categories.length,
      services: salon.services.length,
      staff: salon.staff.length,
      'staff/*/availability': salon.staff.length,
    },
  };
}
