// Usługa na osi czasu: wariant → segmenty z minutami bezwzględnymi → wpisy
// `busy` dokumentu dnia.
import type {
  BookingSegment,
  BusyInterval,
  MinuteOfDay,
  ServiceSegment,
  ServiceVariant,
} from './types';
import { MINUTES_PER_DAY } from './types';

/** Wariant w zakresie potrzebnym silnikowi: same segmenty. */
export type VariantSegments = Pick<ServiceVariant, 'segments'>;

function requireDuration(segment: ServiceSegment, index: number): number {
  const { durationMin } = segment;
  if (!Number.isInteger(durationMin) || durationMin <= 0) {
    throw new RangeError(
      `Segment ${index} ma niepoprawną długość: ${durationMin} (oczekiwana dodatnia liczba całkowita minut).`,
    );
  }
  if (segment.kind !== 'work' && segment.kind !== 'processing') {
    throw new RangeError(`Segment ${index} ma nieznany rodzaj: ${String(segment.kind)}.`);
  }
  return durationMin;
}

/**
 * Czas wizyty = suma segmentów (`work` i `processing`), bez buforu.
 * Rzuca `RangeError` dla wariantu bez segmentów albo z zepsutym segmentem —
 * dokument z bazy trzeba wcześniej przepuścić przez `validateService`.
 */
export function variantDurationMin(variant: VariantSegments): number {
  const segments = variant?.segments;
  if (!Array.isArray(segments) || segments.length === 0) {
    throw new RangeError('Wariant musi mieć co najmniej jeden segment.');
  }
  let total = 0;
  segments.forEach((segment, index) => {
    total += requireDuration(segment, index);
  });
  return total;
}

/** Wizyta rozłożona na osi dnia (minuty od północy w strefie salonu). */
export interface VisitPlan {
  /** Początek pierwszego segmentu. */
  startMin: MinuteOfDay;
  /** Koniec ostatniego segmentu, BEZ buforu (`Booking.endMin`). */
  endMin: MinuteOfDay;
  /** Kopia buforu usługi; zajmuje osobę w `[endMin, endMin + bufferAfterMin)`. */
  bufferAfterMin: number;
  /** Segmenty przylegające, w kolejności z wariantu (`Booking.segments`). */
  segments: BookingSegment[];
}

/**
 * Rozkłada wariant na segmenty z minutami bezwzględnymi od `startMin`.
 *
 * Czysta arytmetyka: nie sprawdza siatki, godzin pracy ani zajętości (to robi
 * `checkPlacement`) i nie odrzuca wizyty wychodzącej poza północ — taki plan
 * odrzuci `checkPlacement` (`outside_hours`). Rzuca `RangeError` tylko dla
 * danych, z których nie da się zbudować planu.
 */
export function planVisit(
  variant: VariantSegments,
  bufferAfterMin: number,
  startMin: MinuteOfDay,
): VisitPlan {
  variantDurationMin(variant); // waliduje segmenty
  if (!Number.isInteger(bufferAfterMin) || bufferAfterMin < 0) {
    throw new RangeError(`Bufor musi być nieujemną liczbą całkowitą minut: ${bufferAfterMin}.`);
  }
  if (!Number.isInteger(startMin) || startMin < 0 || startMin >= MINUTES_PER_DAY) {
    throw new RangeError(`Początek wizyty poza zakresem 0–${MINUTES_PER_DAY - 1}: ${startMin}.`);
  }
  const segments: BookingSegment[] = [];
  let cursor = startMin;
  for (const segment of variant.segments) {
    segments.push({ kind: segment.kind, startMin: cursor, endMin: cursor + segment.durationMin });
    cursor += segment.durationMin;
  }
  return { startMin, endMin: cursor, bufferAfterMin, segments };
}

/**
 * Wpisy `busy` wizyty do dokumentu dnia: każdy segment osobno (bez scalania),
 * a bufor jako dodatkowy przedział `work` z tym samym `ref` — dokładnie tak
 * zapisuje seed. Bufor jest przycinany do końca doby (dokument dnia nie sięga
 * poza 24:00); bufor zerowy nie tworzy wpisu.
 *
 * `ref` to id rezerwacji — nigdy dane klientki.
 */
export function busyForVisit(plan: VisitPlan, ref: string): BusyInterval[] {
  if (typeof ref !== 'string' || ref === '') {
    throw new RangeError('Wpis zajętości wymaga niepustego `ref` (id rezerwacji).');
  }
  const busy: BusyInterval[] = plan.segments.map((segment) => ({
    startMin: segment.startMin,
    endMin: segment.endMin,
    kind: segment.kind,
    ref,
  }));
  const bufferEnd = Math.min(MINUTES_PER_DAY, plan.endMin + plan.bufferAfterMin);
  if (bufferEnd > plan.endMin) {
    busy.push({ startMin: plan.endMin, endMin: bufferEnd, kind: 'work', ref });
  }
  return busy;
}
