// Hook rozwiązywania modułów dla skryptów uruchamianych natywnie przez Node 24
// (usuwanie typów, bez tsx i bez kompilacji).
//
// Po co: `packages/shared-types` importuje sąsiednie pliki bez rozszerzenia
// (`./common`), bo jest pisany pod bundler. Node w trybie ESM wymaga
// rozszerzenia, więc dla importów względnych bez rozszerzenia próbujemy
// kolejno `<spec>.ts` i `<spec>/index.ts`. Niczego innego nie zmieniamy.
//
// Użycie: node --import ./scripts/seed/register-ts-resolver.mjs <skrypt.ts>
import { registerHooks } from 'node:module';

const RELATIVE = /^\.{1,2}\//;
const HAS_EXTENSION = /\.[cm]?[jt]sx?$|\.json$/;

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (!RELATIVE.test(specifier) || HAS_EXTENSION.test(specifier)) throw error;
      for (const candidate of [`${specifier}.ts`, `${specifier}/index.ts`]) {
        try {
          return nextResolve(candidate, context);
        } catch {
          // próbujemy następnego kandydata
        }
      }
      throw error;
    }
  },
});
