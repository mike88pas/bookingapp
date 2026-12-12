// ============================================================
// @bookingapp/booking-core — jeden silnik terminów dla przeglądarki
// i Cloud Functions. Czysty TypeScript: bez Firebase, bez UI, bez zegara
// i bez strefy środowiska (chwila „teraz" i strefa salonu to parametry).
// ============================================================

export type { Instant } from './types';
export { MINUTES_PER_DAY } from './types';

export {
  addDays,
  dateInZone,
  dayLengthMin,
  dayOfWeek,
  instantToZoned,
  isValidDate,
  resolveZonedTime,
  zonedToInstant,
} from './time';
export type { ResolvedZonedTime, ZonedDateTime, ZonedTimeKind } from './time';

export { isWithinRanges, normalizeRanges, rangesOverlap, subtractRanges } from './ranges';
export { freeRanges, workWindowsForDate } from './availability';
export { slotStarts } from './slots';
export { bookingWindow, checkStart } from './limits';
export type { BookingWindow, StartCheck } from './limits';
export { listDaySlots } from './day';
export type { DaySlotsInput } from './day';
