import { onCall } from 'firebase-functions/v2/https';
import { zonedToInstant } from '@bookingapp/booking-core';
import { DEFAULT_TIMEZONE, Model } from '@bookingapp/shared-types';

// No secrets and no Firestore here on purpose: the probe must deploy alone.
const REGION = 'europe-central2';

// Fixed probe for the booking engine: 10:00 on 2027-01-15 in Europe/Warsaw
// (winter time, UTC+1) is 09:00 UTC.
const PROBE_DATE = '2027-01-15';
const PROBE_MINUTE = 600;
const PROBE_TIMEZONE = 'Europe/Warsaw';

/**
 * Deploy probe: proves that a callable Cloud Function v2 can be deployed to
 * europe-central2 and answers, and that runtime values from the workspace
 * packages (`sharedTypes`, `bookingCore`) reach the cloud inside the esbuild
 * bundle. Returns no data from the database.
 *
 * Task 6 of Sprint 2: give it App Check or remove it from the exports.
 */
export const ping = onCall(
  {
    region: REGION,
    memory: '256MiB',
    maxInstances: 2,
  },
  () => {
    const instant = zonedToInstant(PROBE_DATE, PROBE_MINUTE, PROBE_TIMEZONE);
    return {
      ok: true,
      region: REGION,
      runtime: process.version,
      sharedTypes: {
        slotStepMin: Model.SLOT_STEP_MIN,
        defaultTimezone: DEFAULT_TIMEZONE,
      },
      bookingCore: {
        date: PROBE_DATE,
        minuteOfDay: PROBE_MINUTE,
        timezone: PROBE_TIMEZONE,
        instantMs: instant,
        instantIso: new Date(instant).toISOString(),
      },
      sourceMaps: process.sourceMapsEnabled === true,
      ts: new Date().toISOString(),
    };
  }
);
