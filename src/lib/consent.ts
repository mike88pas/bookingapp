// Treść zgody w formularzu rezerwacji — konfiguracja per salon.
import type { Model } from '@bookingapp/shared-types';

/** Trasa (względem adresu salonu) strony z informacją o przetwarzaniu danych. */
export const DATA_INFO_SEGMENT = 'informacja-o-danych';

export interface ConsentConfig {
  /** Nazwa administratora danych wstawiana do treści zgody. */
  administratorName: string;
  /** Adres względny strony „Informacja o danych". */
  infoPath: string;
}

/**
 * TODO(Michał): model salonu nie ma jeszcze nazwy prawnej administratora ani
 * adresu informacji o danych (brief Art Directora, „Sprawy poza frontendem",
 * punkt 3). Do czasu decyzji używamy nazwy salonu i strony-zaślepki
 * `informacja-o-danych`. Gdy pola pojawią się w `Model.Tenant`, wystarczy
 * zmienić tę jedną funkcję. Brzmienie zgody zatwierdza Michał.
 */
export function consentConfig(tenant: Pick<Model.Tenant, 'displayName'>): ConsentConfig {
  return { administratorName: tenant.displayName, infoPath: DATA_INFO_SEGMENT };
}
