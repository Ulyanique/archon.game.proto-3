import { describe, it, expect } from 'vitest';
import { bobOffset, smoothTo, leanRoll, landDip } from '@/game/camera-fx';

describe('камера: покачивание', () => {
  it('в покое камера не шевелится', () => {
    expect(bobOffset(12, 1.7, 0)).toEqual({ x: 0, y: 0, roll: 0 });
  });

  it('вертикаль делает два цикла на длину шага, бок — один', () => {
    // на дистанции, равной длине шага, вертикаль возвращается в ту же фазу
    const a = bobOffset(0.3, 1.7, 1).y;
    const b = bobOffset(0.3 + 1.7, 1.7, 1).y;
    expect(b).toBeCloseTo(a, 6);
    // а бок — инвертируется (полуцикл)
    const xa = bobOffset(0.3, 1.7, 1).x;
    const xb = bobOffset(0.3 + 1.7, 1.7, 1).x;
    expect(xb).toBeCloseTo(-xa, 6);
  });

  it('амплитуда в разумных пределах и растёт с множителем', () => {
    const half = bobOffset(0.4, 1.7, 0.5);
    const full = bobOffset(0.4, 1.7, 1);
    expect(Math.abs(full.y)).toBeCloseTo(Math.abs(half.y) * 2, 6);
    expect(Math.abs(full.x)).toBeLessThan(0.03);
    expect(Math.abs(full.roll)).toBeLessThan(0.02);
  });

  it('нулевая или отрицательная длина шага не ломает математику', () => {
    expect(bobOffset(1, 0, 1).y).toBe(0);
    expect(Number.isFinite(bobOffset(NaN, 1.7, 1).y)).toBe(true);
  });
});

describe('камера: сглаживание', () => {
  it('одинаково при 30, 60 и 144 FPS', () => {
    const step = (fps: number) => {
      let v = 0;
      const dt = 1 / fps;
      // 0.25 секунды независимо от частоты кадров
      for (let i = 0; i < Math.round(0.25 * fps); i++) v = smoothTo(v, 1, 12, dt);
      return v;
    };
    const a = step(30), b = step(60), c = step(144);
    // расхождение только от округления числа кадров — доли процента
    expect(Math.abs(a - b)).toBeLessThan(0.06);
    expect(Math.abs(b - c)).toBeLessThan(0.06);
    expect(a).toBeGreaterThan(0.9);
    expect(a).toBeLessThan(1);
  });

  it('никогда не проскакивает цель и не раскачивается', () => {
    let v = 0;
    for (let i = 0; i < 200; i++) {
      v = smoothTo(v, 1, 3, 0.05);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(v).toBeCloseTo(1, 3);
  });

  it('dt = 0 не двигает значение, нулевой rate — телепорт к цели', () => {
    expect(smoothTo(5, 9, 12, 0)).toBe(5);
    expect(smoothTo(5, 9, 0, 0.016)).toBe(9);
  });
});

describe('камера: крен и приземление', () => {
  it('крен ограничен и симметричен', () => {
    expect(leanRoll(100, 1, true)).toBeLessThanOrEqual(0.06);
    expect(leanRoll(-100, -1, true)).toBeGreaterThanOrEqual(-0.06);
    expect(leanRoll(0, 0, true)).toBe(0);
  });

  it('в воздухе крен слабее, чем на земле', () => {
    expect(Math.abs(leanRoll(6, 0.5, false))).toBeLessThan(Math.abs(leanRoll(6, 0.5, true)));
  });

  it('приземление проваливает камеру и возвращает обратно', () => {
    expect(landDip(8, 0)).toBe(0);
    const peak = landDip(8, 0.09);
    expect(peak).toBeLessThan(-0.03);
    // через полсекунды камера уже вернулась
    expect(Math.abs(landDip(8, 0.5))).toBeLessThan(0.01);
  });

  it('мягкое приземление почти не заметно, жёсткое — заметно', () => {
    expect(Math.abs(landDip(2, 0.09))).toBeLessThan(Math.abs(landDip(9, 0.09)));
    expect(landDip(1, 0.09)).toBe(0);
  });
});
