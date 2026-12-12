import { lazy, Suspense } from 'react';
import { LoadingSpinner } from '@/components/guards/LoadingSpinner';
import type { ThemedPageId } from './registry';

// Każdy motyw ładuje się leniwie z własnego katalogu `src/themes/<motyw>/`,
// razem ze swoimi stylami, fontami i animacjami — salon z innym motywem
// tego kodu nie pobiera.
const CageTenantPage = lazy(() => import('./cage/CageTenantPage'));

export function ThemedTenantPage({ themeId }: { themeId: ThemedPageId }) {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      {themeId === 'cage' && <CageTenantPage />}
    </Suspense>
  );
}
