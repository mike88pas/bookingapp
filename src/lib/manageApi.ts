// Wywołania funkcji callable zarządzania wizytą (europe-central2). Klientka
// nie ma konta: dowodem jest token z fragmentu adresu. Tokenu nie logujemy.
import { httpsCallable } from 'firebase/functions';
import { Model } from '@bookingapp/shared-types';
import { functions } from './firebase';

export async function getBooking(request: Model.GetBookingRequest): Promise<Model.ManagedBooking> {
  const call = httpsCallable<Model.GetBookingRequest, Model.GetBookingResponse>(
    functions,
    Model.GET_BOOKING_FUNCTION
  );
  return (await call(request)).data;
}

export async function cancelBooking(
  request: Model.CancelBookingRequest
): Promise<Model.ManagedBooking> {
  const call = httpsCallable<Model.CancelBookingRequest, Model.CancelBookingResponse>(
    functions,
    Model.CANCEL_BOOKING_FUNCTION
  );
  return (await call(request)).data;
}

export async function rescheduleBooking(
  request: Model.RescheduleBookingRequest
): Promise<Model.ManagedBooking> {
  const call = httpsCallable<Model.RescheduleBookingRequest, Model.RescheduleBookingResponse>(
    functions,
    Model.RESCHEDULE_BOOKING_FUNCTION
  );
  return (await call(request)).data;
}
