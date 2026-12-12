import type { MouseEvent, ReactNode } from 'react';
import { Check, ChevronRight } from 'lucide-react';

export interface ChoiceItem {
  key: string;
  /** Adres następnego kroku z tym wyborem (działa też bez JavaScriptu obsługi). */
  href: string;
  title: string;
  /** Linie pod tytułem. */
  lines?: ReactNode;
  /** Element przed tekstem, np. zdjęcie osoby. */
  leading?: ReactNode;
  selected: boolean;
}

interface ChoiceListProps {
  /** Nazwa listy dla czytnika ekranu. */
  label: string;
  items: ChoiceItem[];
  onChoose: (item: ChoiceItem) => void;
}

/**
 * Lista dużych pozycji kroku wariantu i kroku osoby. Stuknięcie od razu
 * przenosi dalej (bez osobnego „Dalej"), dlatego pozycje są odnośnikami.
 * Pozycja wybrana wcześniej ma grubszy obrys i znak wyboru — nie sam kolor.
 */
export function ChoiceList({ label, items, onChoose }: ChoiceListProps) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>, item: ChoiceItem) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onChoose(item);
  };

  return (
    <ul aria-label={label} className="space-y-3">
      {items.map((item) => (
        <li key={item.key}>
          <a
            href={item.href}
            onClick={(event) => handleClick(event, item)}
            aria-current={item.selected ? 'true' : undefined}
            className={`flex min-h-action items-center gap-3 rounded-card border bg-surface p-card shadow-card transition-colors duration-fast ease-standard hover:bg-soft ${
              item.selected
                ? 'border-ink ring-1 ring-ink ring-inset'
                : 'border-line-strong'
            }`}
          >
            {item.leading}
            <span className="min-w-0 flex-1">
              <span className="block type-item-title text-ink">{item.title}</span>
              {item.lines}
            </span>
            {item.selected ? (
              <>
                <Check className="size-5 shrink-0 text-ink" aria-hidden="true" />
                <span className="sr-only">Wybrano</span>
              </>
            ) : (
              <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
            )}
          </a>
        </li>
      ))}
    </ul>
  );
}
