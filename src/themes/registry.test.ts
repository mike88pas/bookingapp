import { describe, expect, it } from 'vitest';
import { resolveThemeId } from './registry';

describe('resolveThemeId', () => {
  it('motyw z własną stroną zostaje', () => {
    expect(resolveThemeId('cage')).toBe('cage');
  });

  it('motyw bez własnej strony w aplikacji dostaje wygląd domyślny', () => {
    expect(resolveThemeId('nouve')).toBe('default');
    expect(resolveThemeId('')).toBe('default');
    expect(resolveThemeId(undefined)).toBe('default');
    expect(resolveThemeId('constructor')).toBe('default');
  });
});
