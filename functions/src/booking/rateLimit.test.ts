import { describe, expect, it } from 'vitest';
import { EMULATOR_HMAC_KEY } from './identifiers';
import { RATE_LIMITS, rateLimitDocId } from './rateLimit';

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
