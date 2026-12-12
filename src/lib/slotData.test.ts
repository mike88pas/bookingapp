import { describe, expect, it } from 'vitest';
import { mapLimited } from './slotData';

describe('mapLimited', () => {
  it('zwraca wyniki w kolejności wejścia', async () => {
    const result = await mapLimited([30, 10, 20], 2, async (ms, index) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      return `${index}:${ms}`;
    });
    expect(result).toEqual(['0:30', '1:10', '2:20']);
  });

  it('nie uruchamia więcej zadań naraz, niż wynosi limit', async () => {
    let running = 0;
    let peak = 0;
    await mapLimited(Array.from({ length: 10 }, (_, i) => i), 3, async () => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
    });
    expect(peak).toBe(3);
  });

  it('pusta lista i limit większy niż lista', async () => {
    expect(await mapLimited([], 4, async () => 1)).toEqual([]);
    expect(await mapLimited([1, 2], 10, async (n) => n * 2)).toEqual([2, 4]);
  });

  it('błąd odrzuca całość i wstrzymuje start kolejnych zadań', async () => {
    const started: number[] = [];
    await expect(
      mapLimited([0, 1, 2, 3], 1, async (n) => {
        started.push(n);
        if (n === 1) throw new Error('odczyt się nie udał');
        return n;
      })
    ).rejects.toThrow('odczyt się nie udał');
    expect(started).toEqual([0, 1]);
  });
});
