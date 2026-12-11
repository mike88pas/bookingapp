import { onCall } from 'firebase-functions/v2/https';

// Kept free of imports from ./config on purpose: no secrets, no Firestore.
const REGION = 'europe-central2';

/**
 * F0 go/no-go probe: proves that a callable Cloud Function v2 can be deployed
 * to europe-central2 and answers. Returns no data from the database.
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
    ts: new Date().toISOString(),
  })
);
