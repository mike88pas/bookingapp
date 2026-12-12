import { describe, expect, it } from 'vitest';
import { EMULATOR_HMAC_KEY } from './identifiers';
import { addressBucket, RATE_LIMITS, RateLimitError, rateLimitDocId } from './rateLimit';

const KEY = EMULATOR_HMAC_KEY;
const OTHER_KEY = 'inny-klucz-testowy-o-dlugosci-ponad-32-znaki';
const NOW = Date.parse('2027-01-11T11:00:00Z');
const rule = RATE_LIMITS.createPerIp;

describe('rateLimitDocId', () => {
  it('ma postać <32 znaki hex>_<numer okna> i nie zawiera podmiotu', () => {
    for (const subject of ['203.0.113.7', '+48500000001', 'salon-testowy|abc123', 'unknown']) {
      const id = rateLimitDocId(rule, subject, KEY, NOW);
      expect(id).toMatch(/^[0-9a-f]{32}_\d+$/);
      expect(id).not.toContain(subject);
    }
    expect(rateLimitDocId(rule, '203.0.113.7', KEY, NOW).endsWith(`_${Math.floor(NOW / 600_000)}`)).toBe(true);
  });

  it('jest deterministyczny w obrębie okna i zmienia się wraz z oknem', () => {
    const start = Math.floor(NOW / 600_000) * 600_000;
    const a = rateLimitDocId(rule, 'x', KEY, start);
    expect(rateLimitDocId(rule, 'x', KEY, start + 599_999)).toBe(a);
    const next = rateLimitDocId(rule, 'x', KEY, start + 600_000);
    expect(next).not.toBe(a);
    // ten sam podmiot: ta sama część skrótu, inny numer okna
    expect(next.split('_')[0]).toBe(a.split('_')[0]);
  });

  it('zależy od podmiotu, reguły i klucza serwera', () => {
    const base = rateLimitDocId(rule, 'x', KEY, NOW);
    expect(rateLimitDocId(rule, 'y', KEY, NOW)).not.toBe(base);
    expect(rateLimitDocId(RATE_LIMITS.managePerIp, 'x', KEY, NOW)).not.toBe(base);
    expect(rateLimitDocId(rule, 'x', OTHER_KEY, NOW)).not.toBe(base);
  });

  it('nazwa reguły i podmiot nie sklejają się w ten sam klucz', () => {
    const a = rateLimitDocId({ name: 'ab', max: 1, windowSec: 600 }, 'c|d', KEY, NOW);
    const b = rateLimitDocId({ name: 'ab|c', max: 1, windowSec: 600 }, 'd', KEY, NOW);
    expect(a).not.toBe(b);
  });

  it('odrzuca brak klucza i klucz za krótki', () => {
    expect(() => rateLimitDocId(rule, 'x', '', NOW)).toThrow(RangeError);
    expect(() => rateLimitDocId(rule, 'x', 'krotki', NOW)).toThrow(RangeError);
  });

  it('progi są dodatnie, a okna to 10 minut lub godzina', () => {
    for (const r of Object.values(RATE_LIMITS)) {
      expect(r.max).toBeGreaterThan(0);
      expect([600, 3600]).toContain(r.windowSec);
    }
    expect(new Set(Object.values(RATE_LIMITS).map((r) => r.name)).size).toBe(5);
  });
});

describe('addressBucket', () => {
  it('IPv4 zostaje sobą', () => {
    expect(addressBucket('203.0.113.7')).toBe('203.0.113.7');
    expect(addressBucket(' 203.0.113.7 ')).toBe('203.0.113.7');
  });

  it.each([
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001:db8:1:2::', '2001:db8:1:2::/64'],
    ['2001:db8:1:2:ffff:ffff:ffff:ffff', '2001:db8:1:2::/64'],
    ['2001:0DB8:0001:0002:0000:0000:0000:0001', '2001:db8:1:2::/64'],
    ['[2001:db8:1:2::9]', '2001:db8:1:2::/64'],
    ['fe80::1%eth0', 'fe80:0:0:0::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['2001:db8:1::2:3', '2001:db8:1:0::/64'],
    ['::1', '0:0:0:0::/64'],
    ['::', '0:0:0:0::/64'],
    ['2001:db8:1:3::1', '2001:db8:1:3::/64'],
    ['64:ff9b::203.0.113.7', '64:ff9b:0:0::/64'],
  ])('IPv6 %s → %s', (address, bucket) => {
    expect(addressBucket(address)).toBe(bucket);
  });

  it.each(['::ffff:203.0.113.7', '::FFFF:203.0.113.7', '::ffff:cb00:7107', '0:0:0:0:0:ffff:cb00:7107'])(
    'IPv4 zapisany jako IPv6 (%s) liczy się jak IPv4',
    (address) => {
      expect(addressBucket(address)).toBe('203.0.113.7');
    },
  );

  it('brak adresu to wspólny kubełek, a tekst niebędący adresem zostaje tekstem — bez wyjątku', () => {
    expect(addressBucket(undefined)).toBe('unknown');
    expect(addressBucket('')).toBe('unknown');
    expect(addressBucket('   ')).toBe('unknown');
    expect(addressBucket('nie-adres')).toBe('nie-adres');
    expect(addressBucket('1:2:3')).toBe('1:2:3');
    expect(addressBucket('gggg::1')).toBe('gggg::1');
  });

  it('dwa adresy z jednego /64 dają ten sam licznik, z sąsiedniego /64 — inny', () => {
    const id = (address: string) => rateLimitDocId(rule, addressBucket(address), KEY, NOW);
    expect(id('2001:db8:1:2::1')).toBe(id('2001:db8:1:2:abcd:ef01:2345:6789'));
    expect(id('2001:db8:1:2::1')).not.toBe(id('2001:db8:1:3::1'));
  });
});

describe('RateLimitError', () => {
  it('niesie nazwę reguły poza `details`; `scope` tylko dla limitu salonu', () => {
    const caller = new RateLimitError(RATE_LIMITS.createPerIp);
    expect(caller.details).toEqual({ code: 'too_many_attempts' });
    expect(caller.rule).toBe('create-ip');
    const salon = new RateLimitError(RATE_LIMITS.createPerTenantHour);
    expect(salon.details).toEqual({ code: 'too_many_attempts', scope: 'salon' });
    expect(salon.rule).toBe('create-tenant');
    // Tylko sufit salonu ma `scope`.
    expect(Object.values(RATE_LIMITS).filter((r) => 'scope' in r).map((r) => r.name)).toEqual(['create-tenant']);
  });
});
