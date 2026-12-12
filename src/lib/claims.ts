import type { Model } from '@bookingapp/shared-types';

/**
 * Odczytuje custom claims personelu z tokenu Firebase Auth.
 * Zwraca `null`, jeśli konto nie ma kompletu poprawnych claims — takie konto
 * nie ma dostępu do panelu (reguły Firestore i tak by je odrzuciły).
 */
export function parseStaffClaims(
  claims: Record<string, unknown> | null | undefined
): Model.StaffClaims | null {
  if (!claims) return null;
  const { tenantId, role, staffId } = claims;
  if (typeof tenantId !== 'string' || tenantId.length === 0) return null;
  if (role !== 'owner' && role !== 'staff') return null;
  return typeof staffId === 'string' && staffId.length > 0
    ? { tenantId, role, staffId }
    : { tenantId, role };
}
