// Wywołania funkcji callable rezerwacji (region europe-central2 — ustawiony
// w `lib/firebase`). Jedyna droga zapisu rezerwacji z przeglądarki.
import { httpsCallable } from 'firebase/functions';
import { Model } from '@bookingapp/shared-types';
import { functions } from './firebase';

/** Tworzy rezerwację. Błąd: `FunctionsError` z `details.code` (patrz `lib/bookingForm`). */
export async function createBooking(
  request: Model.CreateBookingRequest
): Promise<Model.CreateBookingResponse> {
  const call = httpsCallable<Model.CreateBookingRequest, Model.CreateBookingResponse>(
    functions,
    Model.CREATE_BOOKING_FUNCTION
  );
  return (await call(request)).data;
}
