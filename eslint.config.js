// ESLint flat config dla całego repo: aplikacja (src), functions, packages/*, skrypty.
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      'functions/lib/**',
      'coverage/**',
      '.firebase/**',
      'public/**',
    ],
  },

  js.configs.recommended,
  tseslint.configs.recommended,

  {
    rules: {
      // Destrukturyzacja, w której zmienia się tylko część zmiennych, zostaje jako `let`
      // (zastane: src/components/availability/AvailabilityManager.tsx:53).
      'prefer-const': ['error', { destructuring: 'all' }],
    },
  },

  // Aplikacja (przeglądarka, React)
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat['recommended-latest'], reactRefresh.configs.vite],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    rules: {
      // WYCISZONE DO OSTRZEŻEŃ (F0, 2026-12-11): zastany kod MVP narusza reguły React Compiler.
      // Poprawki zmieniałyby zachowanie, a te pliki i tak są przepisywane w F1-F2.
      // Przywrócić 'error' po przepisaniu:
      //  - purity, immutability: src/components/packages/PackagePicker.tsx (kod Stripe, uśpiony)
      //  - set-state-in-effect: src/hooks/useBookings.ts
      'react-hooks/purity': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
    },
  },

  // Cloud Functions (Node 24, jeden plik CommonJS z esbuilda: functions/build.mjs)
  {
    files: ['functions/src/**/*.ts'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.node,
    },
  },

  // Pakiety współdzielone: czysty TS, bez globali przeglądarki i Node
  {
    files: ['packages/*/src/**/*.ts'],
    languageOptions: {
      ecmaVersion: 2022,
    },
  },

  // Testy reguł Firestore (Node + emulator)
  {
    files: ['tests/**/*.ts'],
    languageOptions: {
      ecmaVersion: 2023,
      globals: globals.node,
    },
  },

  // Skrypty i pliki konfiguracyjne uruchamiane w Node
  {
    files: ['scripts/**/*.{js,mjs,ts}', 'functions/*.mjs', '*.config.{js,ts}'],
    languageOptions: {
      ecmaVersion: 2023,
      globals: globals.node,
    },
  },
);
