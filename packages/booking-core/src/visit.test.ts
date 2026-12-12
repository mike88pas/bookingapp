import { describe, expect, it } from 'vitest';
import { clone, hm, processing, solo, work, wpw } from './testing';
import { busyForVisit, planVisit, variantDurationMin } from './visit';

describe('variantDurationMin', () => {
  it('sumuje segmenty pracy i działania', () => {
    expect(variantDurationMin(wpw(30, 45, 30))).toBe(105);
    expect(variantDurationMin(solo(45))).toBe(45);
  });

  it('odrzuca wariant bez segmentów i zepsute segmenty', () => {
    expect(() => variantDurationMin({ segments: [] })).toThrow(RangeError);
    expect(() => variantDurationMin({ segments: [work(0)] })).toThrow(RangeError);
    expect(() => variantDurationMin({ segments: [work(-15)] })).toThrow(RangeError);
    expect(() => variantDurationMin({ segments: [work(22.5)] })).toThrow(RangeError);
    expect(() =>
      variantDurationMin({ segments: [{ kind: 'break' as 'work', durationMin: 30 }] }),
    ).toThrow(RangeError);
    expect(() => variantDurationMin({} as { segments: [] })).toThrow(RangeError);
  });
});

describe('planVisit', () => {
  it('koloryzacja 30/45/30 od 9:00: segmenty przylegają, koniec bez buforu', () => {
    expect(planVisit(wpw(30, 45, 30), 0, hm(9))).toEqual({
      startMin: hm(9),
      endMin: hm(10, 45),
      bufferAfterMin: 0,
      segments: [
        { kind: 'work', startMin: hm(9), endMin: hm(9, 30) },
        { kind: 'processing', startMin: hm(9, 30), endMin: hm(10, 15) },
        { kind: 'work', startMin: hm(10, 15), endMin: hm(10, 45) },
      ],
    });
  });

  it('bufor nie wydłuża wizyty — jest osobnym polem', () => {
    const plan = planVisit(solo(90), 15, hm(10));
    expect(plan.endMin).toBe(hm(11, 30));
    expect(plan.bufferAfterMin).toBe(15);
    expect(plan.segments).toHaveLength(1);
  });

  it('nie ocenia położenia: plan wychodzący poza północ powstaje (odrzuci go checkPlacement)', () => {
    expect(planVisit(solo(90), 0, hm(23)).endMin).toBe(1470);
  });

  it('odrzuca zły bufor i zły początek', () => {
    expect(() => planVisit(solo(30), -15, hm(9))).toThrow(RangeError);
    expect(() => planVisit(solo(30), 7.5, hm(9))).toThrow(RangeError);
    expect(() => planVisit(solo(30), 0, 1440)).toThrow(RangeError);
    expect(() => planVisit(solo(30), 0, -15)).toThrow(RangeError);
    expect(() => planVisit(solo(30), 0, 540.5)).toThrow(RangeError);
  });

  it('nie zmienia wariantu', () => {
    const variant = wpw(30, 45, 30);
    const copy = clone(variant);
    planVisit(variant, 15, hm(9));
    expect(variant).toEqual(copy);
  });
});

describe('busyForVisit', () => {
  it('każdy segment osobno, z rodzajem i tym samym ref', () => {
    expect(busyForVisit(planVisit(wpw(30, 45, 30), 0, hm(9)), 'b1')).toEqual([
      { startMin: hm(9), endMin: hm(9, 30), kind: 'work', ref: 'b1' },
      { startMin: hm(9, 30), endMin: hm(10, 15), kind: 'processing', ref: 'b1' },
      { startMin: hm(10, 15), endMin: hm(10, 45), kind: 'work', ref: 'b1' },
    ]);
  });

  it('bufor to osobny przedział work, bez scalania z ostatnim segmentem (jak w seedzie)', () => {
    // seed-nouve-03: analiza 10:00–11:30, bufor 11:30–11:45
    expect(busyForVisit(planVisit(solo(90), 15, hm(10)), 'seed-nouve-03')).toEqual([
      { startMin: hm(10), endMin: hm(11, 30), kind: 'work', ref: 'seed-nouve-03' },
      { startMin: hm(11, 30), endMin: hm(11, 45), kind: 'work', ref: 'seed-nouve-03' },
    ]);
  });

  it('bufor zerowy nie tworzy wpisu', () => {
    expect(busyForVisit(planVisit(solo(60), 0, hm(10)), 'b')).toHaveLength(1);
  });

  it('bufor jest przycinany do końca doby', () => {
    expect(busyForVisit(planVisit(solo(45), 30, hm(23)), 'b')).toEqual([
      { startMin: hm(23), endMin: hm(23, 45), kind: 'work', ref: 'b' },
      { startMin: hm(23, 45), endMin: 1440, kind: 'work', ref: 'b' },
    ]);
    // wizyta do północy: na bufor nie ma już miejsca w tym dniu
    expect(busyForVisit(planVisit(solo(60), 30, hm(23)), 'b')).toHaveLength(1);
  });

  it('segment processing na końcu wizyty zostaje processing', () => {
    const busy = busyForVisit(planVisit({ segments: [work(30), processing(45)] }, 0, hm(9)), 'b');
    expect(busy.map((b) => b.kind)).toEqual(['work', 'processing']);
  });

  it('wymaga niepustego ref', () => {
    expect(() => busyForVisit(planVisit(solo(60), 0, hm(10)), '')).toThrow(RangeError);
  });
});
