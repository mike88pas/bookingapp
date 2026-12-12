import { describe, expect, it } from 'vitest';
import { normalizePhoneE164 } from './phone';

// Numery fikcyjne (pula 500 000 0xx).
describe('normalizePhoneE164', () => {
  it.each([
    ['500000001', '+48500000001'],
    ['500 000 001', '+48500000001'],
    ['500-000-001', '+48500000001'],
    [' 500 000-001 ', '+48500000001'],
    ['+48500000001', '+48500000001'],
    ['+48 500 000 001', '+48500000001'],
    ['0048500000001', '+48500000001'],
    ['0048 500-000-001', '+48500000001'],
    ['48 500 000 001', '+48500000001'],
    ['(+48) 500.000.001', '+48500000001'],
    ['13 000 00 01', '+48130000001'],
  ])('polski numer %j → %s', (input, expected) => {
    expect(normalizePhoneE164(input)).toBe(expected);
  });

  it.each([
    ['+420 601 000 001', '+420601000001'],
    ['+44 7700 900001', '+447700900001'],
    ['00420601000001', '+420601000001'],
    ['+1 202-555-0101', '+12025550101'],
  ])('numer innego kraju %j → %s', (input, expected) => {
    expect(normalizePhoneE164(input)).toBe(expected);
  });

  it.each([
    '',
    '   ',
    '50000000', // 8 cyfr
    '5000000011', // 10 cyfr
    '050000001', // zero na początku
    '+4850000001', // +48 i 8 cyfr
    '+485000000011', // +48 i 10 cyfr
    '+48050000001',
    '004850000001',
    '+0500000001',
    '+1234567', // za krótki E.164
    '+1234567890123456', // za długi E.164
    '500 000 0O1', // litera
    'abc',
    '++48500000001',
    '+48+500000001',
    '500000001 wewn. 2',
  ])('odrzuca %j', (input) => {
    expect(normalizePhoneE164(input)).toBeNull();
  });

  it('nie rzuca dla wartości niebędącej napisem', () => {
    expect(normalizePhoneE164(500000001 as unknown as string)).toBeNull();
    expect(normalizePhoneE164(null as unknown as string)).toBeNull();
  });

  it('ten sam numer w różnych zapisach daje ten sam wynik', () => {
    const forms = ['500000001', '+48 500 000 001', '0048-500-000-001', '48500000001'];
    expect(new Set(forms.map(normalizePhoneE164))).toEqual(new Set(['+48500000001']));
  });
});
