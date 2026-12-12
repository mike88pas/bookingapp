import { Users } from 'lucide-react';
import { ANY_STAFF, FLOW_STEP_HEADINGS, withStaff } from '@/lib/bookingFlow';
import { StepLayout } from '@/components/flow/StepLayout';
import { ChoiceList, type ChoiceItem } from '@/components/flow/ChoiceList';
import { StaffAvatar } from '@/components/public/StaffList';
import type { StepScreenProps } from './flowContext';
import { useStepNavigation } from './useStepNavigation';

/**
 * Krok „Do kogo?" — tylko przy kilku aktywnych osobach wykonujących usługę.
 * Pierwsza pozycja to „Dowolna osoba", pod nią osoby z opisem roli.
 */
export function StaffStep({
  service,
  performers,
  steps,
  selection,
  choice,
}: StepScreenProps) {
  const nav = useStepNavigation(service.id, steps, 'osoba');
  const heading = FLOW_STEP_HEADINGS.osoba;

  const items: ChoiceItem[] = [
    {
      key: ANY_STAFF,
      href: nav.nextHref(withStaff(choice, ANY_STAFF)),
      title: 'Dowolna osoba',
      selected: selection.staff?.kind === 'any',
      leading: (
        <span
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded-pill bg-soft text-ink"
        >
          <Users className="size-5" />
        </span>
      ),
      lines: (
        <span className="block type-support text-muted">najwięcej wolnych terminów</span>
      ),
    },
    ...performers.map(
      (person): ChoiceItem => ({
        key: person.id,
        href: nav.nextHref(withStaff(choice, person.id)),
        title: person.displayName,
        selected:
          selection.staff?.kind === 'person' && selection.staff.person.id === person.id,
        leading: <StaffAvatar person={person} />,
        lines: person.roleLabel ? (
          <span className="block type-support text-muted">{person.roleLabel}</span>
        ) : undefined,
      })
    ),
  ];

  return (
    <StepLayout
      heading={heading}
      title={`${heading} — ${service.name}`}
      backTo={nav.backTo(choice)}
      indicator={{ steps, current: 'osoba' }}
      context={service.name}
    >
      <ChoiceList
        label="Osoby wykonujące usługę"
        items={items}
        onChoose={(item) => nav.choose(withStaff(choice, item.key))}
      />
    </StepLayout>
  );
}
