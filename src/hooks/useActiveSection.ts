import { useEffect, useState, type RefObject } from 'react';

export interface ActiveSection {
  /** Id sekcji, która jest teraz pod przyklejonym paskiem. */
  activeId: string | null;
  /** Czy pasek jest przyklejony do górnej krawędzi (wtedy dostaje cień). */
  stuck: boolean;
}

/**
 * Śledzi, która z sekcji `ids` jest bieżąca przy przewijaniu strony: ostatnia,
 * której górna krawędź minęła dolną krawędź paska `barRef`. Odczyt układu raz
 * na klatkę, bez nasłuchu na każdym pikselu.
 */
export function useActiveSection(
  ids: string[],
  barRef: RefObject<HTMLElement | null>
): ActiveSection {
  const [state, setState] = useState<ActiveSection>({ activeId: null, stuck: false });
  const idsKey = ids.join('\n');

  useEffect(() => {
    const sectionIds = idsKey ? idsKey.split('\n') : [];
    let frame = 0;

    const measure = () => {
      frame = 0;
      const bar = barRef.current;
      const barRect = bar?.getBoundingClientRect();
      const line = (barRect?.bottom ?? 0) + 8;
      let activeId: string | null = sectionIds[0] ?? null;
      for (const id of sectionIds) {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        if (top !== undefined && top <= line) activeId = id;
      }
      const stuck = barRect !== undefined && barRect.top <= 0;
      setState((prev) =>
        prev.activeId === activeId && prev.stuck === stuck ? prev : { activeId, stuck }
      );
    };

    const schedule = () => {
      if (frame === 0) frame = window.requestAnimationFrame(measure);
    };

    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      if (frame !== 0) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [idsKey, barRef]);

  return state;
}
