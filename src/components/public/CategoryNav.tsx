import { useEffect, useRef, type MouseEvent } from 'react';
import { useActiveSection } from '@/hooks/useActiveSection';

export interface CategoryNavItem {
  /** Id sekcji na stronie (cel przewijania). */
  sectionId: string;
  label: string;
}

/**
 * Przyklejony pasek kategorii: pigułki przewijane poziomo, przenoszą do sekcji
 * i podświetlają bieżącą. Bieżąca pigułka różni się wypełnieniem, grubszym
 * obrysem i grubością tekstu — nie samym kolorem.
 *
 * Stuknięcie nie zmienia adresu, żeby „wstecz" przeglądarki nie przechodził
 * po kolei przez odwiedzone kategorie.
 */
export function CategoryNav({ items }: { items: CategoryNavItem[] }) {
  const barRef = useRef<HTMLElement>(null);
  const scrollerRef = useRef<HTMLUListElement>(null);
  const { activeId, stuck } = useActiveSection(
    items.map((item) => item.sectionId),
    barRef
  );

  // Bieżąca pigułka ma być widoczna w pasku. Przewijamy sam pasek, nie stronę.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !activeId) return;
    const pill = scroller.querySelector<HTMLElement>(`[data-section="${CSS.escape(activeId)}"]`);
    if (!pill) return;
    const target = pill.offsetLeft - (scroller.clientWidth - pill.offsetWidth) / 2;
    scroller.scrollLeft = Math.max(0, target);
  }, [activeId]);

  const goTo = (event: MouseEvent<HTMLAnchorElement>, sectionId: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const section = document.getElementById(sectionId);
    if (!section) return;
    event.preventDefault();
    // Płynność przewijania kontroluje CSS (z wyjątkiem dla `prefers-reduced-motion`).
    section.scrollIntoView({ block: 'start' });
    section.querySelector<HTMLElement>('[data-section-heading]')?.focus({ preventScroll: true });
  };

  if (items.length < 2) return null;

  return (
    <nav
      ref={barRef}
      aria-label="Kategorie usług"
      data-stuck={stuck}
      className={`sticky top-0 z-10 -mx-page-x mt-3 border-b border-line bg-page transition-shadow duration-base ease-standard ${
        stuck ? 'shadow-bar' : ''
      }`}
    >
      <ul
        ref={scrollerRef}
        className="relative flex gap-2 overflow-x-auto scroll-smooth px-page-x py-2 [scrollbar-width:none] motion-reduce:scroll-auto [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item) => {
          const current = item.sectionId === activeId;
          return (
            <li key={item.sectionId} className="shrink-0">
              <a
                href={`#${item.sectionId}`}
                data-section={item.sectionId}
                aria-current={current ? 'true' : undefined}
                onClick={(event) => goTo(event, item.sectionId)}
                className={`inline-flex min-h-touch items-center whitespace-nowrap rounded-pill border px-4 type-support -outline-offset-2 transition-colors duration-fast ease-standard ${
                  current
                    ? 'border-ink bg-soft font-semibold text-ink ring-1 ring-ink ring-inset'
                    : 'border-line-strong bg-surface font-medium text-ink hover:bg-soft'
                }`}
              >
                {item.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
