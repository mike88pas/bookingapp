// Reguły kolizji: czy plan wizyty wolno położyć w danym dniu osoby.
import { isWithinRanges, rangesOverlap } from './ranges';
import type { BusyInterval, BusyLike, MinuteRange } from './types';
import { MINUTES_PER_DAY } from './types';
import type { VisitPlan } from './visit';

/**
 * Kto wpisuje wizytę:
 *
 * - `online` — klientka. Cała wizyta razem z segmentem `processing` i buforem
 *   zajmuje osobę i koliduje z KAŻDYM zajętym odcinkiem (`work`, `processing`,
 *   `block`). W v1 przerwy na kolor nie wypełnia klientka.
 * - `panel` — personel. Blokują wyłącznie odcinki `work` (praca i bufor innej
 *   wizyty) nachodzące na czas pracy nowego wpisu (jego segmenty `work`
 *   i bufor). Cudze `processing`, blokady i wyjście poza godziny pracy są
 *   ostrzeżeniami — decyduje personel.
 *
 * TYMCZASOWE do odpowiedzi salonu (pytania 5 i 17 w docs/model-uslug.md):
 * to, że blokada i godziny pracy w trybie `panel` tylko ostrzegają, oraz to,
 * że wpis z panelu wchodzący na cudzy segment `work` jest odmową, a nie
 * ostrzeżeniem.
 */
export type CollisionMode = 'online' | 'panel';

export type PlacementCode = 'ok' | 'off_grid' | 'outside_hours' | 'collision';

/**
 * Ostrzeżenie dla wpisu z panelu (w trybie `online` lista jest zawsze pusta).
 *
 * - `outside_hours` — wizyta (bez buforu) nie mieści się w godzinach pracy;
 * - `in_processing` — wpis mieści się w całości w czasie działania wizyty
 *   `ref` (zwykłe „na zakładkę");
 * - `exceeds_processing` — wpis zajmuje część czasu działania wizyty `ref`,
 *   ale wystaje poza nią;
 * - `overlaps_block` — wpis nachodzi na blokadę `ref`.
 *
 * `kind`, `ref`, `startMin`, `endMin` opisują ISTNIEJĄCY zajęty odcinek.
 */
export type PlacementWarning =
  | { code: 'outside_hours' }
  | {
      code: 'in_processing' | 'exceeds_processing';
      kind: 'processing';
      ref: string;
      startMin: number;
      endMin: number;
    }
  | { code: 'overlaps_block'; kind: 'block'; ref: string; startMin: number; endMin: number };

export interface PlacementResult {
  code: PlacementCode;
  /** Niepuste tylko przy `code: 'ok'` w trybie `panel`. */
  warnings: PlacementWarning[];
  /** Zajęte odcinki, które spowodowały `collision` (do komunikatu w panelu). */
  conflicts: BusyInterval[];
}

export interface PlacementInput {
  plan: VisitPlan;
  /** Okna pracy osoby w tym dniu (`workWindowsForDate`). */
  windows: readonly MinuteRange[];
  /** `DayIndex.busy`; brak dokumentu dnia = pusta lista. */
  busy?: readonly BusyLike[];
  mode: CollisionMode;
  /** `Tenant.bookingLimits.slotStepMin`. */
  stepMin: number;
}

function toInterval(entry: BusyLike): BusyInterval {
  return {
    startMin: entry.startMin,
    endMin: entry.endMin,
    kind: entry.kind ?? 'work',
    ref: entry.ref ?? '',
  };
}

/** Wpisy zepsute (odwrócone, puste, nieliczbowe) niczego nie zajmują. */
function usable(busy: readonly BusyLike[]): BusyInterval[] {
  return busy.filter((b) => b.startMin < b.endMin).map(toInterval);
}

/**
 * Sprawdza położenie wizyty. Kolejność: siatka → godziny pracy → zajętość.
 *
 * Reguły wspólne:
 * - początek na siatce `stepMin` liczonej od północy (oba tryby);
 * - wizyta nie może wyjść poza północ (dokument dnia obejmuje jedną dobę) —
 *   `outside_hours` także w trybie `panel`;
 * - bufor po wizycie zajmuje osobę jak `work`: może wyjść poza godzinę
 *   zamknięcia, ale nie może nachodzić na zajętość (TYMCZASOWE — pytanie 17);
 * - przedziały są półotwarte: styk to nie kolizja.
 *
 * Tryb `online`: wizyta (wszystkie segmenty, także `processing` i wykończenie)
 * musi w całości mieścić się w jednym oknie pracy, a odcinek
 * `[startMin, endMin + bufor)` nie może nachodzić na żaden zajęty odcinek.
 *
 * Tryb `panel`: patrz `CollisionMode`.
 */
export function checkPlacement(input: PlacementInput): PlacementResult {
  const { plan, mode, stepMin } = input;
  if (!Number.isInteger(stepMin) || stepMin <= 0) {
    throw new RangeError(`Krok siatki musi być dodatnią liczbą całkowitą minut: ${stepMin}.`);
  }
  if (mode !== 'online' && mode !== 'panel') {
    throw new RangeError(`Nieznany tryb kolizji: ${String(mode)}.`);
  }
  const refuse = (code: PlacementCode, conflicts: BusyInterval[] = []): PlacementResult => ({
    code,
    warnings: [],
    conflicts,
  });

  if (!Number.isInteger(plan.startMin) || plan.startMin % stepMin !== 0) return refuse('off_grid');
  if (plan.endMin > MINUTES_PER_DAY) return refuse('outside_hours');

  const visit: MinuteRange = { startMin: plan.startMin, endMin: plan.endMin };
  const occupied: MinuteRange = {
    startMin: plan.startMin,
    endMin: Math.min(MINUTES_PER_DAY, plan.endMin + plan.bufferAfterMin),
  };
  const inHours = isWithinRanges(visit, input.windows);
  const busy = usable(input.busy ?? []);

  if (mode === 'online') {
    if (!inHours) return refuse('outside_hours');
    const conflicts = busy.filter((b) => rangesOverlap(b, occupied));
    return conflicts.length > 0 ? refuse('collision', conflicts) : refuse('ok');
  }

  // Tryb `panel`: liczy się czas, w którym osoba naprawdę pracuje przy wpisie.
  const workRanges: MinuteRange[] = plan.segments.filter((s) => s.kind === 'work');
  if (occupied.endMin > plan.endMin) {
    workRanges.push({ startMin: plan.endMin, endMin: occupied.endMin });
  }
  const touchesWork = (b: MinuteRange) => workRanges.some((w) => rangesOverlap(w, b));

  const conflicts = busy.filter((b) => b.kind === 'work' && touchesWork(b));
  if (conflicts.length > 0) return refuse('collision', conflicts);

  const warnings: PlacementWarning[] = [];
  if (!inHours) warnings.push({ code: 'outside_hours' });
  for (const b of busy) {
    const { ref, startMin, endMin } = b;
    if (b.kind === 'processing' && touchesWork(b)) {
      const contained = occupied.startMin >= startMin && occupied.endMin <= endMin;
      warnings.push({
        code: contained ? 'in_processing' : 'exceeds_processing',
        kind: 'processing',
        ref,
        startMin,
        endMin,
      });
    } else if (b.kind === 'block' && rangesOverlap(b, occupied)) {
      warnings.push({ code: 'overlaps_block', kind: 'block', ref, startMin, endMin });
    }
  }
  return { code: 'ok', warnings, conflicts: [] };
}
