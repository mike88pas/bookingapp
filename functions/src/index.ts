import { initializeApp } from 'firebase-admin/app';

initializeApp();

// Deploy probe (no secrets) - deploy alone with:
//   firebase deploy --only functions:ping --project bookingapp-dev
export { ping } from './ping';

// The functions from April 2026 (Stripe checkout and webhook, Google Calendar
// OAuth, the booking e-mail trigger) live in functions/legacy/. They are
// outside of tsc, the esbuild bundle and package.json - see
// functions/legacy/README.md before touching them.
