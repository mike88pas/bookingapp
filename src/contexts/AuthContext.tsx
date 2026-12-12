import { createContext, useEffect, useState, type ReactNode } from 'react';
import { onIdTokenChanged, signOut, type User } from 'firebase/auth';
import type { Model } from '@bookingapp/shared-types';
import { auth } from '@/lib/firebase';
import { parseStaffClaims } from '@/lib/claims';

export interface AuthState {
  user: User | null;
  /** Rola z custom claims tokenu; `null` = konto bez dostępu do panelu. */
  role: Model.StaffRole | null;
  /** Salon z custom claims tokenu. */
  tenantId: string | null;
  /** Id dokumentu `staff/{sid}` tej osoby; `null` = konto bez własnego grafiku. */
  staffId: string | null;
  loading: boolean;
  logout: () => Promise<void>;
}

interface Session {
  user: User | null;
  claims: Model.StaffClaims | null;
}

// eslint-disable-next-line react-refresh/only-export-components
export const AuthContext = createContext<AuthState | null>(null);

/**
 * Rola i salon pochodzą WYŁĄCZNIE z custom claims tokenu (`Model.StaffClaims`).
 * Niczego nie czytamy z Firestore — kolekcja `roles/{uid}` jest zamknięta
 * regułami, a reguły i tak sprawdzają te same claims.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  // `null` = jeszcze nie wiemy, czy ktoś jest zalogowany.
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    // onIdTokenChanged (a nie onAuthStateChanged): odpala się też po odświeżeniu
    // tokenu, więc zmiana claims dociera do panelu bez ponownego logowania.
    return onIdTokenChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setSession({ user: null, claims: null });
        return;
      }
      try {
        const token = await firebaseUser.getIdTokenResult();
        setSession({ user: firebaseUser, claims: parseStaffClaims(token.claims) });
      } catch (error) {
        console.error('Nie udało się odczytać uprawnień konta', error);
        setSession({ user: firebaseUser, claims: null });
      }
    });
  }, []);

  const logout = async () => {
    await signOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        role: session?.claims?.role ?? null,
        tenantId: session?.claims?.tenantId ?? null,
        staffId: session?.claims?.staffId ?? null,
        loading: session === null,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
