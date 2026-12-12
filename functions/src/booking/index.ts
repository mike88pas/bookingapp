// Entry point of the booking bundle (lib/booking.js). Everything exported
// here declares the BOOKING_HMAC_KEY secret - functions/build.mjs decides
// whether lib/main.js loads this bundle outside the emulator.
//
// firebase-admin is initialized in src/index.ts (lib/index.js), which
// lib/main.js always loads first; both bundles share one firebase-admin.
export { cancelBooking, createBooking, getBooking, rescheduleBooking } from './callables';
