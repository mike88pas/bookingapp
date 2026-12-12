import type { Model } from '@bookingapp/shared-types';
import type { FlowSelection, FlowStepId, RawFlowChoice } from '@/lib/bookingFlow';

/** Wspólne wejście ekranów kroków: usługa, jej kroki i sprawdzony wybór z adresu. */
export interface StepScreenProps {
  tenant: Model.Tenant;
  service: Model.Service;
  /** Aktywne osoby wykonujące usługę. */
  performers: Model.Staff[];
  /** Kroki istniejące dla usługi. */
  steps: FlowStepId[];
  selection: FlowSelection;
  /** Wybór do zapisania w adresie (tylko wartości ważne). */
  choice: RawFlowChoice;
}
