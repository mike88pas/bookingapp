import { describe, expect, it } from 'vitest';
import { parseStaffClaims } from './claims';

describe('parseStaffClaims', () => {
  it('odczytuje komplet claims personelu', () => {
    expect(
      parseStaffClaims({ tenantId: 'atelier-nouve', role: 'owner', staffId: 'kinga', aud: 'x' })
    ).toEqual({ tenantId: 'atelier-nouve', role: 'owner', staffId: 'kinga' });
  });

  it('konto bez staffId nie ma własnego grafiku', () => {
    expect(parseStaffClaims({ tenantId: 'atelier-nouve', role: 'staff' })).toEqual({
      tenantId: 'atelier-nouve',
      role: 'staff',
    });
  });

  it('odrzuca konto bez salonu albo z nieznaną rolą', () => {
    expect(parseStaffClaims({ role: 'owner' })).toBeNull();
    expect(parseStaffClaims({ tenantId: '', role: 'owner' })).toBeNull();
    expect(parseStaffClaims({ tenantId: 't', role: 'super_admin' })).toBeNull();
    expect(parseStaffClaims({ tenantId: 't', role: 'trainer' })).toBeNull();
    expect(parseStaffClaims({ tenantId: 42, role: 'staff' })).toBeNull();
    expect(parseStaffClaims({})).toBeNull();
    expect(parseStaffClaims(null)).toBeNull();
  });
});
