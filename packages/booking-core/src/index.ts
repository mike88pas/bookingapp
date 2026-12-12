// ============================================================
// @bookingapp/booking-core — jeden silnik terminów dla przeglądarki
// i Cloud Functions. Czysty TypeScript: bez Firebase, bez UI, bez zegara
// i bez strefy środowiska (chwila „teraz" i strefa salonu to parametry).
// ============================================================

export type { BusyLike, Instant } from './types';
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

// Część B — usługa na osi czasu, kolizje, „dowolna osoba", walidacja.
export { busyForVisit, planVisit, variantDurationMin } from './visit';
export type { VariantSegments, VisitPlan } from './visit';
export { checkPlacement } from './placement';
export type {
  CollisionMode,
  PlacementCode,
  PlacementInput,
  PlacementResult,
  PlacementWarning,
} from './placement';
export { listDaySlots, listDaySlotsAnyStaff, pickStaffForSlot } from './day';
export type {
  AnyStaffSlot,
  AnyStaffSlotsInput,
  DayContext,
  DaySlotsInput,
  StaffCandidate,
  StaffDay,
  StaffLoad,
  VisitSpec,
} from './day';
export {
  hasErrors,
  validateAvailabilityException,
  validateBusy,
  validateService,
  validateWeeklyAvailability,
} from './validate';
export type {
  BusyIssueCode,
  IssueCode,
  ScheduleIssueCode,
  ServiceIssueCode,
  ValidateExceptionOptions,
  ValidateServiceOptions,
  ValidationIssue,
} from './validate';
export { planBooking, planBookingAnyStaff } from './booking';
export type {
  BookingAttempt,
  BookingAttemptAnyStaff,
  BookingAttemptResult,
  BookingPlanned,
  BookingRefusalCode,
  BookingRefused,
  StaffDocs,
} from './booking';
