// ============================================================
// @bookingapp/shared-types — bez zależności od Firebase.
//
// Nowy model (tenants/{tid}/...) jest w `./model` i w okresie przejściowym
// wychodzi pod przestrzenią nazw `Model`, bo cztery nazwy (`Tenant`,
// `Service`, `Booking`, `Client`) zderzają się z typami zastanymi,
// których wciąż używa kod w `src/`:
//
//   import type { Model } from '@bookingapp/shared-types';
//   const s: Model.Service = ...;
//
// Po przepięciu frontendu (zadanie 8) ten plik ma się sprowadzić do
// `export * from './model'`, a `./legacy` zostaje tylko dla kodu Stripe.
// ============================================================

export * as Model from './model/index';

// Nazwy wspólne dla obu modeli — nie są przestarzałe.
export type { DayOfWeek } from './model/common';
export { DAYS_OF_WEEK, DEFAULT_TIMEZONE } from './model/common';

// Typy zastane — wszystkie @deprecated.
export * from './legacy';
