import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Aliasy takie same jak w vite.config.ts. Celowo bez wtyczek React i Tailwind:
// testy jednostkowe ich nie potrzebują, a start jest szybszy.
const alias = {
  '@': path.resolve(__dirname, './src'),
  '@bookingapp/shared-types': path.resolve(__dirname, './packages/shared-types/src/index.ts'),
  '@bookingapp/booking-core': path.resolve(__dirname, './packages/booking-core/src/index.ts'),
};

// Uwaga: tylko zbudowany kod funkcji (functions/lib). Wzorzec '**/lib/**' wykluczał
// po cichu także testy z src/lib.
const exclude = ['**/node_modules/**', '**/dist/**', 'functions/lib/**'];

// Testy reguł Firestore (tests/rules) potrzebują emulatora. `firebase emulators:exec`
// ustawia FIRESTORE_EMULATOR_HOST — tylko wtedy projekt `rules` istnieje, więc zwykłe
// `npm test` go nie uruchamia. Uruchamianie: `npm run test:rules`.
const rulesProject = process.env.FIRESTORE_EMULATOR_HOST
  ? [
      {
        resolve: { alias },
        test: {
          name: 'rules',
          environment: 'node',
          include: ['tests/rules/**/*.test.ts'],
          exclude,
          // Jeden emulator i jedna baza: pliki po kolei.
          fileParallelism: false,
          testTimeout: 20_000,
          hookTimeout: 30_000,
        },
      },
    ]
  : [];

// Testy funkcji wobec emulatora Firestore (functions/test) — ta sama zasada:
// projekt istnieje tylko pod emulatorem. Uruchamianie: `npm run test:functions`.
const functionsEmulatorProject = process.env.FIRESTORE_EMULATOR_HOST
  ? [
      {
        resolve: { alias },
        test: {
          name: 'functions-emulator',
          environment: 'node',
          include: ['functions/test/**/*.test.ts'],
          exclude,
          // Jeden emulator i jedna baza: pliki po kolei.
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
      {
        // Seed projektu dev: klient REST Firestore wobec emulatora (to samo API co w chmurze).
        resolve: { alias },
        test: {
          name: 'seed-emulator',
          environment: 'node',
          include: ['scripts/**/*.emu.test.ts'],
          exclude,
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ]
  : [];

export default defineConfig({
  test: {
    // Jeden przebieg `vitest` obejmuje wszystkie workspaces jako osobne projekty.
    // Pojedynczy projekt: `npm test -- --project packages`.
    projects: [
      {
        resolve: { alias },
        test: {
          name: 'app',
          environment: 'node',
          include: ['src/**/*.test.{ts,tsx}'],
          exclude,
        },
      },
      {
        resolve: { alias },
        test: {
          name: 'functions',
          environment: 'node',
          include: ['functions/src/**/*.test.ts'],
          exclude,
        },
      },
      {
        // packages/* — m.in. booking-core (czysty TS, dużo testów)
        resolve: { alias },
        test: {
          name: 'packages',
          environment: 'node',
          include: ['packages/*/src/**/*.test.ts'],
          exclude,
        },
      },
      {
        // skrypty (seed): testy bez emulatora
        resolve: { alias },
        test: {
          name: 'scripts',
          environment: 'node',
          include: ['scripts/**/*.test.ts'],
          exclude: [...exclude, 'scripts/**/*.emu.test.ts'],
        },
      },
      ...rulesProject,
      ...functionsEmulatorProject,
    ],
  },
});
