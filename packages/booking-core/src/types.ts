// Typy danych pochodzą wyłącznie z `@bookingapp/shared-types` (nowy model).
// Tu tylko krótsze nazwy — żadnych własnych kopii struktur z bazy.
import type { Model } from '@bookingapp/shared-types';

export type DateString = Model.DateString;
export type MinuteOfDay = Model.MinuteOfDay;
export type MinuteRange = Model.MinuteRange;
export type DayOfWeek = Model.DayOfWeek;
export type WeeklyAvailability = Model.WeeklyAvailability;
export type AvailabilityException = Model.AvailabilityException;
export type BookingLimits = Model.BookingLimits;

/**
 * Chwila na osi czasu: milisekundy od 1970-01-01T00:00:00Z (jak `Date.now()`).
 *
 * Celowo zwykła liczba, a nie `Date` ani znacznik Firestore: nie ma metod
 * zależnych od strefy procesu, przechodzi bez zmian przez funkcje callable
 * i JSON, a na granicy wystarczy `timestamp.toMillis()` /
 * `Timestamp.fromMillis(instant)`.
 */
export type Instant = number;

export const MINUTES_PER_DAY = 1440;
export const MS_PER_MINUTE = 60_000;

export type BusyKind = Model.BusyKind;
export type BusyInterval = Model.BusyInterval;
export type SegmentKind = Model.SegmentKind;
export type ServiceSegment = Model.ServiceSegment;
export type ServiceVariant = Model.ServiceVariant;
export type Service = Model.Service;
export type BookingSegment = Model.BookingSegment;

/**
 * Zajęty przedział na wejściu silnika. `DayIndex.busy` pasuje wprost; goły
 * `MinuteRange` (bez `kind`) jest traktowany najostrożniej — jak `work`.
 */
export type BusyLike = MinuteRange & { kind?: BusyKind; ref?: string };
