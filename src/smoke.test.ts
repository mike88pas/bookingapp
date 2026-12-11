import { describe, expect, it } from 'vitest';

// Test dymny: potwierdza, że vitest działa w workspace aplikacji.
describe('smoke', () => {
  it('uruchamia testy', () => {
    expect(1 + 1).toBe(2);
  });

  it('obsługuje polskie znaki w UTF-8', () => {
    expect('Zażółć gęślą jaźń'.normalize('NFC')).toHaveLength(17);
  });
});
