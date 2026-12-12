import { Check } from 'lucide-react';
import type { SlotGroup } from '@/lib/slotCalendar';
import { formatSlotTime } from '@/lib/slotLabels';

interface TimeGridProps {
  groups: SlotGroup[];
  selectedStartMin: number | null;
  onSelect: (startMin: number) => void;
}

/**
 * Siatka godzin: najwyżej 4 kolumny, ale pole nie węższe niż 4,5 rem — przy
 * 320 px albo powiększonym tekście kolumn robi się mniej (3, potem 2) bez
 * żadnego progu szerokości ekranu. Odstęp 8 px (0,5 rem × 3 w rachunku).
 */
export const timeGridColumns =
  'grid gap-2 grid-cols-[repeat(auto-fill,minmax(max(4.5rem,calc((100%-1.6rem)/4)),1fr))]';

/**
 * Godziny dnia jako grupa pól jednokrotnego wyboru z legendą „Godzina",
 * w grupach „Rano" / „Po południu" / „Wieczorem". Godziny przychodzą jako
 * minuty startu w strefie salonu — nigdy nie przechodzą przez `Date`.
 * Zaznaczona godzina ma wypełnienie i znak wyboru; fokus klawiatury jest
 * widoczny także na niej (obrys poza wypełnieniem).
 */
export function TimeGrid({ groups, selectedStartMin, onSelect }: TimeGridProps) {
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">Godzina</legend>
      <div className="space-y-4">
        {groups.map((group) => {
          const groupId = `godziny-${group.part}`;
          return (
            <div key={group.part} role="group" aria-labelledby={groupId}>
              <p id={groupId} className="type-eyebrow text-muted">
                {group.label}
              </p>
              <div className={`mt-2 ${timeGridColumns}`}>
                {group.slots.map((startMin) => {
                  const id = `godzina-${startMin}`;
                  const selected = startMin === selectedStartMin;
                  return (
                    <div key={startMin} className="relative min-w-0">
                      <input
                        type="radio"
                        name="godzina"
                        id={id}
                        value={startMin}
                        checked={selected}
                        onChange={() => onSelect(startMin)}
                        className="peer sr-only"
                      />
                      <label
                        htmlFor={id}
                        className={`flex min-h-action cursor-pointer items-center justify-center gap-1 rounded-control border type-body type-numeric transition-colors duration-fast ease-standard peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus ${
                          selected
                            ? 'border-action bg-action font-semibold text-on-action'
                            : 'border-line-strong bg-surface text-ink hover:bg-soft'
                        }`}
                      >
                        {selected && <Check className="size-4 shrink-0" aria-hidden="true" />}
                        {formatSlotTime(startMin)}
                      </label>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Szare prostokąty w miejscu siatki godzin (stan ładowania). */
export function TimeGridSkeleton() {
  return (
    <div role="status" className="appear-delayed">
      <p className="type-support text-muted">Wczytuję wolne godziny…</p>
      <div aria-hidden="true" className={`mt-3 ${timeGridColumns}`}>
        {Array.from({ length: 12 }, (_, index) => (
          <span key={index} className="block h-action rounded-control bg-soft" />
        ))}
      </div>
    </div>
  );
}
