import type { MouseEvent, ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTenant } from '@/hooks/useTenant';
import { useRouteScreen } from '@/hooks/useRouteScreen';
import { isInAppState } from '@/hooks/useSiteLinks';
import type { FlowStepId } from '@/lib/bookingFlow';
import { StepIndicator } from './StepIndicator';

interface StepLayoutProps {
  /** Nagłówek ekranu (h1) — dostaje fokus po zmianie trasy. */
  heading: string;
  /** Tytuł karty przeglądarki, bez nazwy salonu (dopisywana tutaj). */
  title: string;
  /** Adres poprzedniego ekranu: cel strzałki przy wejściu z linku bezpośredniego. */
  backTo: string;
  /** Wskaźnik kroku; brak = ekran poza numeracją (np. usługa „na zapytanie"). */
  indicator?: { steps: FlowStepId[]; current: FlowStepId };
  /** Mały tekst nad nagłówkiem, np. nazwa usługi. */
  context?: ReactNode;
  children: ReactNode;
}

/**
 * Rama każdego ekranu flow: strzałka „Wstecz" (44×44 px), nazwa salonu małym
 * tekstem, wskaźnik kroku i nagłówek. Bez animacji przesuwania ekranów.
 */
export function StepLayout({
  heading,
  title,
  backTo,
  indicator,
  context,
  children,
}: StepLayoutProps) {
  const { tenant } = useTenant();
  const location = useLocation();
  const navigate = useNavigate();
  const salonName = tenant?.displayName ?? '';
  const headingRef = useRouteScreen(salonName ? `${title} — ${salonName}` : title);

  // Wejście z wnętrza aplikacji: strzałka robi to samo co „wstecz" przeglądarki
  // (historia się nie rozrasta). Wejście z linku bezpośredniego: w historii nie
  // ma poprzedniego ekranu, więc zastępujemy bieżący wpis poprzednim krokiem.
  const goBack = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (isInAppState(location.state)) navigate(-1);
    else navigate(backTo, { replace: true });
  };

  return (
    <div className="min-h-dvh bg-page text-ink">
      <div className="mx-auto max-w-content px-page-x pb-section">
        <header className="pt-2">
          <div className="-ml-2.5 flex items-center gap-1">
            <a
              href={backTo}
              onClick={goBack}
              aria-label="Wstecz"
              className="flex size-touch shrink-0 items-center justify-center rounded-control text-ink transition-colors duration-fast ease-standard hover:bg-soft"
            >
              <ArrowLeft className="size-6" aria-hidden="true" />
            </a>
            <p className="min-w-0 truncate type-support text-muted">{salonName}</p>
          </div>

          {indicator && (
            <div className="mt-2">
              <StepIndicator steps={indicator.steps} current={indicator.current} />
            </div>
          )}

          <div className="mt-5">
            {context && <p className="type-support text-muted">{context}</p>}
            <h1
              ref={headingRef}
              tabIndex={-1}
              data-route-focus
              className="type-screen-title text-ink"
            >
              {heading}
            </h1>
          </div>
        </header>

        <main className="mt-5">{children}</main>
      </div>
    </div>
  );
}
