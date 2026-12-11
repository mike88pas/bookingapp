import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Aliasy takie same jak w vite.config.ts. Celowo bez wtyczek React i Tailwind:
// testy jednostkowe ich nie potrzebują, a start jest szybszy.
const alias = {
  '@': path.resolve(__dirname, './src'),
  '@bookingapp/shared-types': path.resolve(__dirname, './packages/shared-types/src/index.ts'),
};

const exclude = ['**/node_modules/**', '**/dist/**', '**/lib/**'];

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
        // packages/* — tu w F1 trafi booking-core (czysty TS, dużo testów)
        resolve: { alias },
        test: {
          name: 'packages',
          environment: 'node',
          include: ['packages/*/src/**/*.test.ts'],
          exclude,
        },
      },
    ],
  },
});
