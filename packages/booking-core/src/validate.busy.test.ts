import { describe, expect, it } from 'vitest';
import { checkPlacement } from './placement';
import { hasErrors, validateBusy } from './validate';
import { planVisit } from './visit';

const ok = { startMin: 600, endMin: 660, kind: 'work', ref: 'rez-1' };

describe('validateBusy', () => {
  it('przyjmuje pustą listę i poprawne wpisy każdego rodzaju', () => {
    expect(validateBusy([])).toEqual([]);
    expect(
      validateBusy([
        ok,
        { startMin: 660, endMin: 705, kind: 'processing', ref: 'rez-1' },
        { startMin: 720, endMin: 750, kind: 'block', ref: 'blok-1' },
        { startMin: 0, endMin: 1440, kind: 'block', ref: 'blok-2' },
      ]),
    ).toEqual([]);
  });

  it('nakładanie się wpisów nie jest błędem (wpis z panelu na cudzym processing)', () => {
    expect(
      validateBusy([
        { startMin: 600, endMin: 660, kind: 'processing', ref: 'rez-1' },
        { startMin: 615, endMin: 630, kind: 'work', ref: 'rez-2' },
      ]),
    ).toEqual([]);
  });

  it.each([undefined, null, 'zajęte', 5, {}, { 0: ok }])('odrzuca wartość, która nie jest listą: %j', (value) => {
    expect(validateBusy(value)).toEqual([{ path: 'busy', code: 'busy_not_array', severity: 'error' }]);
  });

  it.each([null, 'napis', 7, [ok]])('odrzuca wpis, który nie jest obiektem: %j', (entry) => {
    expect(validateBusy([ok, entry])).toEqual([
      { path: 'busy[1]', code: 'busy_entry_invalid', severity: 'error' },
    ]);
  });

  it.each([
    ['koniec przed początkiem', { startMin: 660, endMin: 600 }],
    ['przedział pusty', { startMin: 600, endMin: 600 }],
    ['początek ujemny', { startMin: -15 }],
    ['koniec za dobą', { endMin: 1441 }],
    ['minuta ułamkowa', { startMin: 600.5 }],
    ['minuta jako napis', { endMin: '660' }],
    ['brak początku', { startMin: undefined }],
    ['NaN', { endMin: Number.NaN }],
  ])('zły zakres: %s', (_name, patch) => {
    expect(validateBusy([{ ...ok, ...patch }])).toEqual([
      { path: 'busy[0]', code: 'busy_range_invalid', severity: 'error' },
    ]);
  });

  it('nieznany rodzaj i zły ref', () => {
    expect(validateBusy([{ ...ok, kind: 'urlop' }])).toEqual([
      { path: 'busy[0].kind', code: 'busy_kind_unknown', severity: 'error' },
    ]);
    expect(validateBusy([{ startMin: 600, endMin: 660, ref: 'rez-1' }])).toEqual([
      { path: 'busy[0].kind', code: 'busy_kind_unknown', severity: 'error' },
    ]);
    for (const ref of ['', '  ', undefined, 5, null]) {
      expect(validateBusy([{ ...ok, ref }])).toEqual([
        { path: 'busy[0].ref', code: 'busy_ref_invalid', severity: 'error' },
      ]);
    }
  });

  it('zgłasza wszystkie błędy z indeksem wpisu', () => {
    const issues = validateBusy([ok, { startMin: 700, endMin: 650, kind: 'x', ref: '' }, null]);
    expect(issues.map((i) => `${i.path}:${i.code}`)).toEqual([
      'busy[1]:busy_range_invalid',
      'busy[1].kind:busy_kind_unknown',
      'busy[1].ref:busy_ref_invalid',
      'busy[2]:busy_entry_invalid',
    ]);
    expect(hasErrors(issues)).toBe(true);
  });

  it('powód istnienia: silnik pomija odwrócony wpis, więc bez walidacji dzień wyglądałby na wolny', () => {
    const broken = [{ startMin: 660, endMin: 600, kind: 'work' as const, ref: 'rez-1' }];
    const placement = checkPlacement({
      plan: planVisit({ segments: [{ kind: 'work', durationMin: 60 }] }, 0, 600),
      windows: [{ startMin: 540, endMin: 1080 }],
      busy: broken,
      mode: 'online',
      stepMin: 15,
    });
    expect(placement.code).toBe('ok');
    expect(hasErrors(validateBusy(broken))).toBe(true);
  });
});
