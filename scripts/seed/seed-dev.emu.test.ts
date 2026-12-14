// Klient REST i przebieg seeda dev (próba na sucho → zapis → odczyt kontrolny)
// wobec emulatora Firestore — to samo REST API co w chmurze. Sam skrypt
// `seed-dev.ts` emulatora odmawia; tu wywoływane są jego części z biblioteki.
// Uruchamianie: `npm run test:functions`.
import { beforeEach, describe, expect, it } from 'vitest';
import { atelierNouve, miloszMma } from './seed-data.ts';
import { buildDevPlan, createRestClient, inspect, planPrune, runSeedDev, verify } from './seed-dev-lib.ts';

const HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '';
// Własny projekt demo: emulator trzyma dane osobno dla każdego projektu, więc
// czyszczenie bazy tutaj nie rusza danych testów funkcji biegnących obok.
const PROJECT = 'demo-bookingapp-seed-rest';
if (!/^(localhost|127\.0\.0\.1):\d+$/.test(HOST)) {
  throw new Error('Ten test działa wyłącznie na lokalnym emulatorze Firestore.');
}

const client = createRestClient({ baseUrl: `http://${HOST}/v1`, projectId: PROJECT, accessToken: 'owner' });
const NOW = new Date('2026-12-13T10:00:00.000Z');
const plans = buildDevPlan(NOW);
const TOTAL = plans.reduce((sum, plan) => sum + plan.docs.size, 0);

/** Stan z kwietnia: stare kolekcje główne i salon MMA w starym modelu. */
const LEGACY = new Map<string, object>([
  ['availability/a1', { trainerId: 'milosz', dayOfWeek: 1 }],
  ['services/s1', { tenantId: 'milosz-mma', name: 'Stara usługa', priceGr: 18000 }],
  ['trainers/milosz', { tenantId: 'milosz-mma', name: 'Stary profil' }],
  ['tenants/milosz-mma', { name: 'Stary model', stripeAccountId: 'acct_stary', stripeOnboardingComplete: false }],
  ['tenants/milosz-mma/services/stara-usluga', { name: 'Stara usługa w podkolekcji' }],
  ['tenants/milosz-mma/vouchers/v1', { code: 'STARY' }],
  ['tenants/milosz-mma/bookings/b1', { status: 'pending_payment' }],
]);

async function readDoc(path: string): Promise<Record<string, unknown> | null> {
  const response = await fetch(
    `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`,
    { headers: { authorization: 'Bearer owner' } },
  );
  if (response.status === 404) return null;
  return ((await response.json()) as { fields?: Record<string, unknown> }).fields ?? {};
}

beforeEach(async () => {
  const response = await fetch(
    `http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
    { method: 'DELETE' },
  );
  expect(response.ok).toBe(true);
});

describe('seed dev wobec emulatora', () => {
  it('pusta baza: próba na sucho nic nie znajduje i nic nie zapisuje', async () => {
    const lines: string[] = [];
    const found = await inspect(client, plans, (line) => lines.push(line));
    expect(found).toEqual({ overwritten: [], strangers: [], otherSubcollections: [] });
    expect(lines.join('\n')).toContain(`nowe dokumenty: ${plans[0].docs.size}, nadpisania: 0`);
    expect(await client.existing(plans.flatMap((p) => [...p.docs.keys()]))).toEqual(new Set());
    expect(await verify(client, plans, () => undefined)).toBe(false);
  });

  it('stare dane: próba na sucho wypisuje nadpisanie salonu MMA, stare dokumenty i obce podkolekcje', async () => {
    await client.setAll(LEGACY);
    const lines: string[] = [];
    const found = await inspect(client, plans, (line) => lines.push(line));
    expect(found).toEqual({
      overwritten: ['tenants/milosz-mma'],
      strangers: ['tenants/milosz-mma/services/stara-usluga'],
      otherSubcollections: ['tenants/milosz-mma/bookings', 'tenants/milosz-mma/vouchers'],
    });
    const text = lines.join('\n');
    expect(text).toContain('NADPISANIE istniejącego dokumentu: tenants/milosz-mma');
    expect(text).toContain('STARY dokument w kolekcji seeda (nie nadpisuję i nie usuwam): tenants/milosz-mma/services/stara-usluga');
    expect(text).toContain('podkolekcja spoza zakresu seeda (nietknięta): tenants/milosz-mma/vouchers');
    // Próba na sucho niczego nie zmieniła.
    expect(await readDoc('tenants/milosz-mma')).toEqual({
      name: { stringValue: 'Stary model' },
      stripeAccountId: { stringValue: 'acct_stary' },
      stripeOnboardingComplete: { booleanValue: false },
    });
    expect(await readDoc('tenants/atelier-nouve')).toBeNull();
  });

  it('zapis: dokumenty w nowym modelu, stary dokument salonu zastąpiony w całości, reszta nietknięta; ponowny zapis bez zmian', async () => {
    await client.setAll(LEGACY);
    for (let round = 0; round < 2; round += 1) {
      let written = 0;
      for (const plan of plans) written += await client.setAll(plan.docs);
      expect(written).toBe(TOTAL);

      const lines: string[] = [];
      expect(await verify(client, plans, (line) => lines.push(line))).toBe(true);
      const text = lines.join('\n');
      expect(text).toContain(`OK  dokumenty seeda: ${plans[0].docs.size}/${plans[0].docs.size}`);
      expect(text).toContain('OK  tenants/milosz-mma/services  ');
      expect(text).toContain('(+1 spoza seeda)');
      expect(text).not.toContain('ZLE');
    }

    // Salon MMA: pola starego modelu zniknęły (`set` całego dokumentu), są nowe.
    const mma = (await readDoc('tenants/milosz-mma'))!;
    expect(Object.keys(mma)).not.toContain('stripeAccountId');
    expect(Object.keys(mma)).not.toContain('name');
    expect(mma).toMatchObject({
      id: { stringValue: 'milosz-mma' },
      slug: { stringValue: 'milosz-mma' },
      theme: { stringValue: miloszMma.tenant.theme },
      paymentMode: { stringValue: 'none' },
      active: { booleanValue: true },
      createdAt: { timestampValue: '2026-12-13T10:00:00Z' },
    });
    const nouve = (await readDoc('tenants/atelier-nouve'))!;
    expect(nouve.displayName).toEqual({ stringValue: atelierNouve.tenant.displayName });
    expect(nouve.bookingLimits).toMatchObject({
      mapValue: { fields: { slotStepMin: { integerValue: '15' }, freeCancelMin: { integerValue: '0' } } },
    });

    // Liczby i typy przeżyły drogę przez REST: segment, cena i typ ceny usługi.
    const service = (await readDoc('tenants/atelier-nouve/services/koloryzacja-jednolita'))!;
    expect(service.variants).toEqual({
      arrayValue: {
        values: [
          {
            mapValue: {
              fields: {
                id: { stringValue: 'default' },
                label: { stringValue: 'Standard' },
                segments: {
                  arrayValue: {
                    values: [
                      { mapValue: { fields: { kind: { stringValue: 'work' }, durationMin: { integerValue: '90' } } } },
                    ],
                  },
                },
                priceGr: { integerValue: '18000' },
                priceType: { stringValue: 'from' },
              },
            },
          },
        ],
      },
    });
    expect(service.staffIds).toEqual({ arrayValue: { values: [{ stringValue: 'kinga' }] } });
    // Usługa bezpłatna: cena to liczba 0, nie `null` („cena nieznana").
    const free = (await readDoc('tenants/atelier-nouve/services/konsultacja-fryzjerska'))!;
    expect(JSON.stringify(free.variants)).toContain('"priceGr":{"integerValue":"0"}');
    expect(JSON.stringify(free.variants)).not.toContain('nullValue');
    const weekly = (await readDoc('tenants/atelier-nouve/staff/kinga/availability/weekly'))!;
    expect(JSON.stringify(weekly.days)).toContain('"startMin":{"integerValue":"480"}');
    expect((weekly.days as { mapValue: { fields: Record<string, unknown> } }).mapValue.fields.sat).toEqual({
      arrayValue: {
        values: [{ mapValue: { fields: { startMin: { integerValue: '480' }, endMin: { integerValue: '780' } } } }],
      },
    });

    // Nietknięte: stare kolekcje główne, obce podkolekcje, stary dokument w kolekcji seeda.
    for (const path of ['availability/a1', 'services/s1', 'trainers/milosz', 'tenants/milosz-mma/vouchers/v1', 'tenants/milosz-mma/bookings/b1', 'tenants/milosz-mma/services/stara-usluga']) {
      expect(await readDoc(path), path).not.toBeNull();
    }
    expect(await readDoc('services/s1')).toEqual({
      tenantId: { stringValue: 'milosz-mma' },
      name: { stringValue: 'Stara usługa' },
      priceGr: { integerValue: '18000' },
    });

    // Nic prywatnego nie powstało.
    for (const tid of ['atelier-nouve', 'milosz-mma']) {
      const subs = await client.subcollections(`tenants/${tid}`);
      for (const forbidden of ['clients', 'blocks', 'staffPrivate', 'staffSecrets']) {
        expect(subs).not.toContain(forbidden);
      }
    }
    expect(await client.subcollections('tenants/atelier-nouve')).toEqual(['categories', 'services', 'staff']);
    expect(await client.subcollections('tenants/atelier-nouve/staff/aga')).toEqual(['availability']);
    expect(await readDoc('tenants/salon-testowy')).toBeNull();
  });

  it('odczyt kontrolny wykrywa brakujący dokument', async () => {
    for (const plan of plans) await client.setAll(plan.docs);
    const victim = 'tenants/atelier-nouve/services/tonowanie';
    const response = await fetch(
      `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${victim}`,
      { method: 'DELETE', headers: { authorization: 'Bearer owner' } },
    );
    expect(response.ok).toBe(true);
    const lines: string[] = [];
    expect(await verify(client, plans, (line) => lines.push(line))).toBe(false);
    expect(lines.join('\n')).toContain(`ZLE brak dokumentu: ${victim}`);
  });

  describe('sprzątanie (--prune)', () => {
    /** Stara oferta Nouvé (sprzed 2026-12-14) i dane, których sprzątanie nie może ruszyć. */
    const STALE = [
      'tenants/atelier-nouve/categories/metamorfozy',
      'tenants/atelier-nouve/services/podciecie-grzywki',
      'tenants/atelier-nouve/services/korekta-koloru',
      'tenants/milosz-mma/services/stara-usluga',
    ];
    const KEPT = new Map<string, object>([
      ['tenants/atelier-nouve/staff/dawna-osoba', { displayName: 'Dawna osoba' }],
      ['tenants/atelier-nouve/staff/kinga/availability/dodatkowy', { days: {} }],
      ['tenants/atelier-nouve/staff/kinga/days/2026-12-15', { busy: [] }],
      ['tenants/atelier-nouve/clients/c1', { name: 'Testowa Alicja' }],
      ['tenants/atelier-nouve/blocks/x1', { staffId: 'kinga' }],
      // Rezerwacja usługi, która zostaje w seedzie — niczego nie wstrzymuje.
      ['tenants/atelier-nouve/bookings/b-zostaje', { serviceId: 'strzyzenie-damskie', status: 'confirmed', date: '2026-12-20' }],
      ['tenants/inny-salon/services/cudza-usluga', { name: 'Usługa innego salonu' }],
    ]);
    const seedOldOffer = async (): Promise<void> => {
      await client.setAll(LEGACY);
      await client.setAll(KEPT);
      await client.setAll(new Map(STALE.map((path) => [path, { name: 'Stary dokument' }] as const)));
    };
    const untouched = [...LEGACY.keys(), ...KEPT.keys()].filter((path) => !STALE.includes(path));

    it('samo --prune wypisuje, co by usunęło, i niczego nie zmienia', async () => {
      await seedOldOffer();
      const lines: string[] = [];
      const result = await runSeedDev(client, plans, { apply: false, prune: true }, (line) => lines.push(line));
      expect(result).toEqual({ written: 0, deleted: [] });
      const text = lines.join('\n');
      for (const path of STALE) expect(text).toContain(`DO USUNIĘCIA: ${path}`);
      expect(lines.filter((line) => line.includes('DO USUNIĘCIA'))).toHaveLength(STALE.length);
      expect(text).toContain('nic nie zapisano i nic nie usunięto');
      for (const path of [...STALE, ...untouched]) expect(await readDoc(path), path).not.toBeNull();
      expect(await readDoc('tenants/atelier-nouve')).toBeNull();
      expect((await readDoc('tenants/milosz-mma'))!.name).toEqual({ stringValue: 'Stary model' });
    });

    it('--apply --prune: po zapisie znikają wyłącznie stare kategorie i usługi; ponowny przebieg bez zmian', async () => {
      await seedOldOffer();
      for (let round = 0; round < 2; round += 1) {
        const lines: string[] = [];
        const result = await runSeedDev(client, plans, { apply: true, prune: true }, (line) => lines.push(line));
        expect(result.written).toBe(TOTAL);
        expect([...result.deleted].sort()).toEqual(round === 0 ? [...STALE].sort() : []);
        expect(lines.join('\n')).not.toContain('ZLE');
        expect(lines.join('\n')).toContain('Seed dev OK.');
      }
      for (const path of STALE) expect(await readDoc(path), path).toBeNull();
      for (const path of untouched.filter((p) => p !== 'tenants/milosz-mma')) {
        expect(await readDoc(path), path).not.toBeNull();
      }
      // Kolekcje oferty zawierają dokładnie dokumenty seeda.
      for (const [salon, tid] of [[atelierNouve, 'atelier-nouve'], [miloszMma, 'milosz-mma']] as const) {
        expect(await client.documentIds(`tenants/${tid}/services`)).toEqual(salon.services.map((s) => s.id).sort());
        expect(await client.documentIds(`tenants/${tid}/categories`)).toEqual(salon.categories.map((c) => c.id).sort());
      }
      // Personel spoza seeda i jego grafik zostają — sprzątanie ich nie dotyczy.
      expect(await client.documentIds('tenants/atelier-nouve/staff')).toEqual(['aga', 'dawna-osoba', 'kinga']);
      expect((await planPrune(client, plans, () => undefined)).targets).toEqual([]);
    });

    it('rezerwacja wskazująca usuwaną usługę przerywa przed zapisem; po jej usunięciu sprzątanie przechodzi', async () => {
      await seedOldOffer();
      const blocker = 'tenants/atelier-nouve/bookings/b-stara-usluga';
      await client.setAll(
        new Map([
          [
            blocker,
            {
              serviceId: 'korekta-koloru',
              status: 'cancelled',
              date: '2026-12-21',
              clientName: 'Testowa Żaneta',
              clientPhone: '+48500000009',
            },
          ],
        ]),
      );
      // Zapytanie działa także powyżej limitu 30 wartości filtra `IN`.
      const many = [...Array.from({ length: 34 }, (_, i) => `nie-ma-${i}`), 'korekta-koloru'];
      expect(await client.bookingsForServices('atelier-nouve', many)).toEqual([
        { path: blocker, serviceId: 'korekta-koloru', status: 'cancelled', date: '2026-12-21' },
      ]);
      expect(await client.bookingsForServices('milosz-mma', many)).toEqual([]);

      for (const apply of [false, true]) {
        const lines: string[] = [];
        const error = await runSeedDev(client, plans, { apply, prune: true }, (line) => lines.push(line)).then(
          () => null,
          (e: Error) => e,
        );
        expect(error?.message).toMatch(/wstrzymane — nic nie zapisano i nic nie usunięto/);
        expect(error?.message).toContain(`rezerwacja ${blocker} → usługa korekta-koloru`);
        // Żadnych danych osobowych w wydruku ani w błędzie.
        expect(`${lines.join('\n')}\n${error?.message}`).not.toMatch(/Żaneta|500000009/);
        expect(await readDoc('tenants/atelier-nouve')).toBeNull();
        for (const path of STALE) expect(await readDoc(path), path).not.toBeNull();
      }

      const response = await fetch(
        `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${blocker}`,
        { method: 'DELETE', headers: { authorization: 'Bearer owner' } },
      );
      expect(response.ok).toBe(true);
      const result = await runSeedDev(client, plans, { apply: true, prune: true }, () => undefined);
      expect([...result.deleted].sort()).toEqual([...STALE].sort());
    });

    it('klient odmawia usunięcia czegokolwiek poza kategoriami i usługami salonu', async () => {
      await seedOldOffer();
      for (const path of ['tenants/atelier-nouve/bookings/b-zostaje', 'tenants/atelier-nouve/staff/dawna-osoba', 'services/s1', 'tenants/milosz-mma']) {
        await expect(client.deletePrunable([STALE[0], path])).rejects.toThrow(/Odmowa usunięcia/);
        expect(await readDoc(path), path).not.toBeNull();
      }
      expect(await readDoc(STALE[0])).not.toBeNull();
    });
  });

  it('lista dokumentów stronicuje (ponad 300 dokumentów w kolekcji)', async () => {
    const many = new Map(
      Array.from({ length: 620 }, (_, i) => [`tenants/t/services/s${String(i).padStart(4, '0')}`, { order: i }] as const),
    );
    await client.setAll(many);
    const ids = await client.documentIds('tenants/t/services');
    expect(ids).toHaveLength(620);
    expect(await client.existing([...many.keys()])).toEqual(new Set(many.keys()));
  });
});
