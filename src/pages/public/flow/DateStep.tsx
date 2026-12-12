import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  FLOW_STEP_HEADINGS,
  buildFlowSearch,
  formatTimeParam,
  type RawFlowChoice,
} from '@/lib/bookingFlow';
import { slotNoticeMessage, type SlotNotice } from '@/lib/bookingForm';
import { formatSlotRange } from '@/lib/slotLabels';
import { IN_APP_STATE, isInAppState } from '@/hooks/useSiteLinks';
import { StepLayout } from '@/components/flow/StepLayout';
import { SlotPicker } from '@/components/flow/SlotPicker';
import { primaryButton } from '@/components/ui/styles';
import type { StepScreenProps } from './flowContext';
import { useStepNavigation } from './useStepNavigation';

/** Twarda spacja przed „·": separator nie zostaje sam na końcu linii. */
const SEPARATOR = ' · ';

/** Powód powrotu z formularza (termin zajęty przy wysyłce) zapisany w `location.state`. */
function readSlotNotice(state: unknown): SlotNotice | null {
  const notice = (state as { slotNotice?: unknown } | null)?.slotNotice;
  return notice === 'collision' || notice === 'gone' ? notice : null;
}

/**
 * Krok „Wybierz termin": pasek tygodnia i siatka godzin (`SlotPicker`).
 * Stuknięcie dnia albo godziny tylko zaznacza i zapisuje `data` i `godzina`
 * w adresie (wpis historii jest zastępowany); dalej prowadzi „Dalej" w dolnym
 * pasku, który pojawia się po wyborze godziny.
 */
export function DateStep({
  tenant,
  service,
  performers,
  steps,
  selection,
  choice,
}: StepScreenProps) {
  const nav = useStepNavigation(service.id, steps, 'termin');
  const navigate = useNavigate();
  const location = useLocation();
  const heading = FLOW_STEP_HEADINGS.termin;
  const { variant, staff } = selection;
  const notice = readSlotNotice(location.state);

  // Zapis wyboru w adresie. Komunikat po konflikcie terminu znika z historii
  // razem z pierwszym nowym wyborem.
  const replaceChoice = (next: RawFlowChoice) =>
    navigate(
      { pathname: location.pathname, search: buildFlowSearch(next) },
      { replace: true, state: isInAppState(location.state) ? IN_APP_STATE : null }
    );

  const summary = [
    steps.includes('wariant') && variant ? variant.label : null,
    staff ? (staff.kind === 'any' ? 'dowolna osoba' : staff.person.displayName) : null,
  ].filter((part): part is string => part !== null);

  return (
    <StepLayout
      heading={heading}
      title={`${heading} — ${service.name}`}
      backTo={nav.backTo(choice)}
      indicator={{ steps, current: 'termin' }}
      context={service.name}
    >
      {summary.length > 0 && (
        <p className="-mt-3 type-support text-muted" data-testid="date-step-summary">
          {summary.join(SEPARATOR)}
        </p>
      )}

      {variant && staff && (
        <SlotPicker
          tenant={tenant}
          service={service}
          variant={variant}
          people={staff.kind === 'person' ? [staff.person] : performers}
          date={selection.date}
          startMin={selection.startMin}
          onChoose={(date, startMin) =>
            replaceChoice({
              ...choice,
              date,
              time: date !== null && startMin !== null ? formatTimeParam(startMin) : null,
            })
          }
          notice={notice ? slotNoticeMessage(notice) : null}
          barLabel="Wybrany termin"
          bar={(slot) => (
            <>
              <p aria-live="polite" className="type-body type-numeric font-medium text-ink">
                {formatSlotRange(slot.date, slot.startMin, slot.durationMin)}
              </p>
              <Link
                to={nav.nextHref(choice)}
                state={IN_APP_STATE}
                className={`${primaryButton} mt-2`}
              >
                Dalej
              </Link>
            </>
          )}
        />
      )}
    </StepLayout>
  );
}
