import { useLocation, useNavigate } from 'react-router-dom';
import {
  buildFlowSearch,
  nextStep,
  previousStep,
  stepPath,
  type FlowStepId,
  type RawFlowChoice,
} from '@/lib/bookingFlow';
import { IN_APP_STATE, useSiteLinks } from '@/hooks/useSiteLinks';

/**
 * Adresy sąsiednich kroków i przejście dalej po wyborze.
 *
 * `choose` najpierw zapisuje wybór w adresie BIEŻĄCEGO kroku (zastępując wpis
 * historii), a dopiero potem dokłada wpis następnego kroku. Dzięki temu po
 * „wstecz" wybrana pozycja jest oznaczona, a historia ma po jednym wpisie
 * na krok.
 */
export function useStepNavigation(
  serviceId: string,
  steps: FlowStepId[],
  current: FlowStepId
) {
  const links = useSiteLinks();
  const location = useLocation();
  const navigate = useNavigate();

  const hrefFor = (step: FlowStepId, choice: RawFlowChoice) =>
    links.to(stepPath(serviceId, step, choice));

  return {
    /** Cel strzałki „Wstecz": poprzedni istniejący krok albo katalog. */
    backTo: (choice: RawFlowChoice) => hrefFor(previousStep(steps, current), choice),
    /** Adres następnego kroku z podanym wyborem. */
    nextHref: (choice: RawFlowChoice) => hrefFor(nextStep(steps, current), choice),
    choose: (choice: RawFlowChoice) => {
      navigate(
        { pathname: location.pathname, search: buildFlowSearch(choice) },
        { replace: true, state: location.state }
      );
      navigate(hrefFor(nextStep(steps, current), choice), { state: IN_APP_STATE });
    },
  };
}
