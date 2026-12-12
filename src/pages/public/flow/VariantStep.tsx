import {
  FLOW_STEP_HEADINGS,
  bookableVariants,
  withVariant,
} from '@/lib/bookingFlow';
import {
  PRICE_FROM_NOTE,
  formatDuration,
  isFromPrice,
  variantDurationMin,
  variantPriceLabel,
} from '@/lib/services';
import { StepLayout } from '@/components/flow/StepLayout';
import { ChoiceList } from '@/components/flow/ChoiceList';
import type { StepScreenProps } from './flowContext';
import { useStepNavigation } from './useStepNavigation';

/** Twarda spacja przed „·": separator nie zostaje sam na końcu linii. */
const SEPARATOR = ' · ';

/**
 * Krok „Wybierz wariant" — jedyne miejsce z tabelą wariantów. Czas i cena
 * w 16 px, cena zawsze podana (kwota albo „cena ustalana w salonie").
 */
export function VariantStep({ service, steps, selection, choice }: StepScreenProps) {
  const nav = useStepNavigation(service.id, steps, 'wariant');
  const variants = bookableVariants(service);
  const heading = FLOW_STEP_HEADINGS.wariant;

  return (
    <StepLayout
      heading={heading}
      title={`${heading} — ${service.name}`}
      backTo={nav.backTo(choice)}
      indicator={{ steps, current: 'wariant' }}
      context={service.name}
    >
      <ChoiceList
        label="Warianty usługi"
        items={variants.map((variant) => ({
          key: variant.id,
          href: nav.nextHref(withVariant(choice, variant.id)),
          title: variant.label,
          selected: selection.variant?.id === variant.id,
          lines: (
            <>
              {variant.hint && (
                <span className="block type-support text-muted">{variant.hint}</span>
              )}
              <span className="mt-0.5 block type-body type-numeric text-ink">
                {formatDuration(variantDurationMin(variant))}
                {SEPARATOR}
                {variantPriceLabel(variant)}
              </span>
            </>
          ),
        }))}
        onChoose={(item) => nav.choose(withVariant(choice, item.key))}
      />

      {variants.some(isFromPrice) && (
        <p className="mt-4 type-support text-muted">{PRICE_FROM_NOTE}</p>
      )}
    </StepLayout>
  );
}
