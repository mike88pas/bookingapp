import {
  FLOW_STEP_LABELS,
  stepIndicatorText,
  stepPosition,
  type FlowStepId,
} from '@/lib/bookingFlow';

interface StepIndicatorProps {
  /** Kroki istniejące dla usługi, w kolejności. */
  steps: FlowStepId[];
  current: FlowStepId;
}

/**
 * „Krok 2 z 4" i cienki pasek z segmentami. Informację niesie tekst; pasek jest
 * dekoracją (`accent`) ukrytą przed czytnikiem ekranu.
 */
export function StepIndicator({ steps, current }: StepIndicatorProps) {
  const position = stepPosition(steps, current);
  if (!position) return null;

  return (
    <div>
      <p className="type-support type-numeric text-muted">
        <span className="font-semibold text-ink">{stepIndicatorText(position)}</span>
        {' · '}
        {FLOW_STEP_LABELS[current]}
      </p>
      <div aria-hidden="true" className="mt-2 flex gap-1">
        {steps.map((step, index) => (
          <span
            key={step}
            className={`h-1 flex-1 rounded-pill ${
              index < position.number ? 'bg-accent' : 'bg-line'
            }`}
          />
        ))}
      </div>
    </div>
  );
}
