import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import {
  FLOW_STEP_ORDER,
  canStartFlow,
  firstMissingStep,
  flowSteps,
  parseFlowSearch,
  resolveSelection,
  resolveStep,
  selectionToChoice,
  servicePath,
  servicePerformers,
  stepPath,
  type FlowStepId,
} from '@/lib/bookingFlow';
import { useTenant } from '@/hooks/useTenant';
import { useSiteLinks } from '@/hooks/useSiteLinks';
import { StepLayout } from '@/components/flow/StepLayout';
import { secondaryButton } from '@/components/ui/styles';
import { ServiceInfoPage } from './ServiceInfoPage';
import { VariantStep } from './VariantStep';
import { StaffStep } from './StaffStep';
import { DateStep } from './DateStep';

/** Adres wskazuje usługę, której salon nie ma (albo ją wyłączył). */
function ServiceNotFound() {
  const links = useSiteLinks();
  return (
    <StepLayout
      heading="Nie znaleźliśmy tej usługi"
      title="Nie znaleźliśmy tej usługi"
      backTo={links.home}
    >
      <p className="type-body text-muted">
        Możliwe, że link jest nieaktualny. Wybierz usługę z aktualnej listy.
      </p>
      <Link to={links.home} className={`${secondaryButton} mt-5`}>
        Zobacz usługi
      </Link>
    </StepLayout>
  );
}

function useRouteService() {
  const { serviceId = '' } = useParams<{ serviceId: string }>();
  const { services } = useTenant();
  return services.find((s) => s.id === serviceId && s.active) ?? null;
}

/**
 * Adres usługi bez segmentu kroku (`usluga/:serviceId`) — link bezpośredni do
 * usługi. Usługa rezerwowana online: przeniesienie na pierwszy brakujący krok,
 * bez wpisu w historii. Pozostałe: ekran usługi z kontaktem.
 */
export function ServiceEntry() {
  const { tenant, staff } = useTenant();
  const links = useSiteLinks();
  const location = useLocation();
  const service = useRouteService();

  if (!tenant) return null;
  if (!service) return <ServiceNotFound />;
  if (!canStartFlow(service, staff)) return <ServiceInfoPage service={service} />;

  const steps = flowSteps(service, staff);
  const selection = resolveSelection(service, staff, parseFlowSearch(location.search));
  const target = bookableStep(firstMissingStep(steps, selection));
  return (
    <Navigate
      to={links.to(stepPath(service.id, target, selectionToChoice(service, staff, selection)))}
      replace
      state={location.state}
    />
  );
}

/**
 * Krok „Twoje dane" jeszcze nie istnieje (kolejna część zadania 7) — do tego
 * czasu jego miejsce zajmuje krok terminu.
 */
function bookableStep(step: FlowStepId): FlowStepId {
  return step === 'dane' ? 'termin' : step;
}

const isFlowStep = (value: string): value is FlowStepId =>
  (FLOW_STEP_ORDER as readonly string[]).includes(value);

/**
 * Krok flow (`usluga/:serviceId/:step`). Wybór czytany z parametrów adresu
 * i sprawdzany z danymi usługi; wejście na dalszy krok z brakującym albo
 * nieważnym wyborem przenosi (bez wpisu w historii) na pierwszy brakujący krok.
 */
export function ServiceStep() {
  const { step = '' } = useParams<{ step: string }>();
  const { tenant, staff } = useTenant();
  const links = useSiteLinks();
  const location = useLocation();
  const service = useRouteService();

  if (!tenant) return null;
  if (!service) return <ServiceNotFound />;
  if (!canStartFlow(service, staff)) {
    return <Navigate to={links.to(servicePath(service.id))} replace state={location.state} />;
  }

  const steps = flowSteps(service, staff);
  const selection = resolveSelection(service, staff, parseFlowSearch(location.search));
  const choice = selectionToChoice(service, staff, selection);
  // Nieznany segment kroku i krok `usluga` traktujemy jak prośbę o ostatni krok:
  // wynik to pierwszy brakujący.
  const requested: FlowStepId = isFlowStep(step) && step !== 'usluga' ? step : 'dane';
  const shown = bookableStep(resolveStep(steps, selection, requested));

  if (shown !== step) {
    return (
      <Navigate
        to={links.to(stepPath(service.id, shown, choice))}
        replace
        state={location.state}
      />
    );
  }

  const screen = {
    tenant,
    service,
    performers: servicePerformers(service, staff),
    steps,
    selection,
    choice,
  };

  switch (shown) {
    case 'wariant':
      return <VariantStep {...screen} />;
    case 'osoba':
      return <StaffStep {...screen} />;
    default:
      return <DateStep {...screen} />;
  }
}
