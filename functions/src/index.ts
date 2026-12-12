import { initializeApp } from 'firebase-admin/app';

initializeApp();

// F0 go/no-go probe (no secrets) - deploy alone with: firebase deploy --only functions:ping
export { ping } from './ping';

// ---------------------------------------------------------------------------
// Legacy functions from April 2026 (flat data model, Stripe, Resend, Google
// Calendar). Never deployed. Disabled on 2026-12-11 for the F0 go/no-go test:
// importing './config' declares five secrets (defineSecret), and the Firebase
// CLI then requires Secret Manager and every one of those secrets even when
// deploying a single unrelated function. The source files are untouched and
// still type-checked by tsc (they are not part of the esbuild bundle, because
// nothing imports them). Re-enable or replace them in F0-F1; Stripe stays
// dormant (hard rule 8).
//
// import './config';
// export { createCheckoutSession } from './http/createCheckoutSession';
// export { stripeWebhook } from './http/stripeWebhook';
// export { googleCalendarAuthStart, googleCalendarCallback } from './calendar/auth';
// export { onBookingChange } from './triggers/onBookingChange';
// ---------------------------------------------------------------------------
