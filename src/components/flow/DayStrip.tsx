import { ChevronLeft, ChevronRight } from 'lucide-react';
import { dayOfWeek } from '@bookingapp/booking-core';
import type { DayState } from '@/lib/slotCalendar';
import { WEEKDAY_STRIP_LABELS, dayLabel, dayOfMonth } from '@/lib/slotLabels';

interface DayStripProps {
  /** Nazwa miesiąca nad paskiem, np. „Grudzień 2026". */
  title: string;
  /** Siedem dni, poniedziałek–niedziela. */
  days: DayState[];
  selectedDate: string | null;
  onSelect: (date: string) => void;
  /** `null` = strzałka nieaktywna (początek albo koniec zakresu rezerwacji). */
  onPrevWeek: (() => void) | null;
  onNextWeek: (() => void) | null;
}

const arrowButton =
  'flex size-touch shrink-0 items-center justify-center rounded-control text-ink transition-colors duration-fast ease-standard hover:bg-soft disabled:text-line-strong disabled:hover:bg-transparent';

/**
 * Pasek jednego tygodnia: grupa pól jednokrotnego wyboru z legendą „Dzień".
 * Dzień niedostępny (zamknięty, pełny, miniony, poza horyzontem) jest
 * przygaszony — bez obrysu i tła, nie samą przezroczystością — i ma powód
 * w etykiecie dla czytnika ekranu. Zaznaczenie to wypełnienie, pogrubienie
 * i kreska pod numerem, nie sam kolor.
 */
export function DayStrip({
  title,
  days,
  selectedDate,
  onSelect,
  onPrevWeek,
  onNextWeek,
}: DayStripProps) {
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">Dzień</legend>

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label="Poprzedni tydzień"
          disabled={!onPrevWeek}
          onClick={onPrevWeek ?? undefined}
          className={`${arrowButton} -ml-2.5`}
        >
          <ChevronLeft className="size-6" aria-hidden="true" />
        </button>
        <p aria-live="polite" className="type-item-title type-numeric text-ink">
          {title}
        </p>
        <button
          type="button"
          aria-label="Następny tydzień"
          disabled={!onNextWeek}
          onClick={onNextWeek ?? undefined}
          className={`${arrowButton} -mr-2.5`}
        >
          <ChevronRight className="size-6" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-1 grid grid-cols-7 gap-1">
        {days.map((day) => {
          const selectable = day.status === 'available';
          const selected = selectable && day.date === selectedDate;
          const id = `dzien-${day.date}`;
          return (
            <div key={day.date} className="relative min-w-0">
              <input
                type="radio"
                name="dzien"
                id={id}
                value={day.date}
                checked={selected}
                disabled={!selectable}
                onChange={() => onSelect(day.date)}
                aria-label={dayLabel(day)}
                className="peer sr-only"
              />
              <label
                htmlFor={id}
                data-status={day.status}
                className={`flex min-h-16 flex-col items-center rounded-control border px-0.5 pt-1.5 pb-1 transition-colors duration-fast ease-standard peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus ${
                  selected
                    ? 'border-action bg-action text-on-action'
                    : selectable
                      ? 'cursor-pointer border-line-strong bg-surface text-ink hover:bg-soft'
                      : day.status === 'pending'
                        ? 'border-line text-muted'
                        : 'border-transparent text-muted'
                }`}
              >
                <span aria-hidden="true" className="type-support">
                  {WEEKDAY_STRIP_LABELS[dayOfWeek(day.date)]}
                </span>
                <span
                  aria-hidden="true"
                  className={`type-body type-numeric ${
                    selected ? 'font-bold' : selectable ? 'font-semibold' : ''
                  }`}
                >
                  {dayOfMonth(day.date)}
                </span>
                <span aria-hidden="true" className="flex h-4 items-center type-eyebrow">
                  {day.isToday ? (
                    'Dziś'
                  ) : selected ? (
                    <span className="block h-0.5 w-4 rounded-pill bg-on-action" />
                  ) : null}
                </span>
              </label>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
