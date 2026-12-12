import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';

/** Projekt, pod którym działają lokalne emulatory i seed (`npm run seed:emulator`). */
const EMULATOR_PROJECT_ID = 'bookingapp-dev';

/**
 * Emulatory wyłącznie w serwerze deweloperskim. `import.meta.env.DEV` jest w buildzie
 * produkcyjnym stałą `false`, więc cała gałąź z `connect*Emulator` wypada z paczki —
 * build nie połączy się z emulatorem nawet przy `VITE_USE_EMULATORS=true`.
 */
export const emulatorsEnabled =
  import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === 'true';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: emulatorsEnabled
    ? EMULATOR_PROJECT_ID
    : import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const functions = getFunctions(
  app,
  import.meta.env.VITE_FIREBASE_REGION || 'europe-central2'
);

if (emulatorsEnabled) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}
