import { useContext } from 'react';
import { TenantContext, type TenantContextState } from '@/contexts/TenantContext';

export function useTenant(): TenantContextState {
  const ctx = useContext(TenantContext);
  if (!ctx) {
    throw new Error('useTenant musi być użyty wewnątrz <TenantProvider>');
  }
  return ctx;
}
