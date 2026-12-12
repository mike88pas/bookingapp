import { initializeApp } from 'firebase-admin/app';

initializeApp();

// Deploy probe (no secrets) - deploy alone with:
//   firebase deploy --only functions:ping --project bookingapp-dev
export { ping } from './ping';

// Booking functions (createBooking, ...) are NOT exported from this file on
// purpose. They declare a secret, so they are a separate bundle
// (src/booking/index.ts -> lib/booking.js) that lib/main.js loads only in the
// emulator until BOOKING_FUNCTIONS_IN_CLOUD is switched on in build.mjs.
// Nothing in this bundle may import from ./booking/secret.

// The functions from April 2026 (Stripe checkout and webhook, Google Calendar
// OAuth, the booking e-mail trigger) live in functions/legacy/. They are
// outside of tsc, the esbuild bundle and package.json - see
// functions/legacy/README.md before touching them.
