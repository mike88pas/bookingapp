import { onCall } from 'firebase-functions/v2/https';
import { DEFAULT_TIMEZONE, Model } from '@bookingapp/shared-types';

// Kept free of imports from ./config on purpose: no secrets, no Firestore.
const REGION = 'europe-central2';

/**
 * F0 deploy probe: proves that a callable Cloud Function v2 can be deployed
 * to europe-central2 and answers, and that runtime values from a workspace
 * package (`sharedTypes`) reach the cloud inside the esbuild bundle.
 * Returns no data from the database.
 */
export const ping = onCall(
  {
    region: REGION,
    memory: '256MiB',
    maxInstances: 2,
  },
  () => ({
    ok: true,
    region: REGION,
    runtime: process.version,
    sharedTypes: {
      slotStepMin: Model.SLOT_STEP_MIN,
      defaultTimezone: DEFAULT_TIMEZONE,
    },
    ts: new Date().toISOString(),
  })
);
