import { useEffect, useRef, useState, type ReactNode } from 'react';

interface BottomBarProps {
  /** Nazwa obszaru dla czytnika ekranu. */
  label: string;
  children: ReactNode;
}

/**
 * Przyklejony dolny pasek z główną akcją ekranu. Przypięty do dołu okna
 * (`bottom: 0` podąża za paskiem adresu Safari), z bezpiecznym marginesem
 * dolnym. W układzie strony zostawia odstęp równy swojej zmierzonej wysokości,
 * więc nie zasłania końca treści — także przy powiększonym tekście.
 */
export function BottomBar({ label, children }: BottomBarProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const observer = new ResizeObserver(() => setHeight(bar.offsetHeight));
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      {/* Zanim pasek zostanie zmierzony, rezerwujemy przybliżoną wysokość. */}
      <div
        aria-hidden="true"
        data-testid="bottom-bar-spacer"
        className={height === null ? 'h-28' : undefined}
        style={height === null ? undefined : { height }}
      />
      <div
        ref={barRef}
        role="region"
        aria-label={label}
        data-testid="bottom-bar"
        className="appear fixed inset-x-0 bottom-0 z-20 border-t border-line-strong bg-surface pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto max-w-content px-page-x py-3">{children}</div>
      </div>
    </>
  );
}
