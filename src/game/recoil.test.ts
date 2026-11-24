import { describe, it, expect } from 'vitest';
import { newRecoil, addRecoil, stepRecoil, clearRecoil, breathSway } from '@/game/recoil';

const fixed = (v: number) => () => v;

describe('отдача', () => {
  it('выстрел подбрасывает камеру вверх, прицеливание — слабее', () => {
    const hip = newRecoil(), ads = newRecoil();
    addRecoil(hip, 0.1, false, fixed(0.5));
    addRecoil(ads, 0.1, true, fixed(0.5));
    expect(hip.pitch).toBeGreaterThan(0);
    expect(ads.pitch).toBeLessThan(hip.pitch);
    expect(ads.pitch).toBeGreaterThan(0);
  });

  it('очередь уводит ствол сильнее одиночных выстрелов', () => {
    const single = newRecoil(); addRecoil(single, 0.1, false, fixed(0.5));
    const burst = newRecoil();
    for (let i = 0; i < 5; i++) addRecoil(burst, 0.1, false, fixed(0.5));
    // пятый выстрел даёт больше, чем первый: подброс нарастает нелинейно
    expect(burst.pitch).toBeGreaterThan(single.pitch * 5);
  });

  it('нулевая отдача не сдвигает камеру', () => {
    const st = newRecoil();
    addRecoil(st, 0, false);
    expect(st.pitch).toBe(0);
    expect(st.yaw).toBe(0);
  });

  it('во время очереди камера не возвращается', () => {
    const st = newRecoil();
    addRecoil(st, 0.1, false, fixed(0.5));
    const before = st.pitch;
    stepRecoil(st, 0.05, 0.02);
    expect(st.pitch).toBe(before);
  });

  it('после остановки отдача возвращается, но не до нуля', () => {
    const st = newRecoil();
    addRecoil(st, 0.1, false, fixed(0.5));
    const before = st.pitch;
    for (let i = 0; i < 120; i++) stepRecoil(st, 1 / 60, 0.5);
    expect(st.pitch).toBeGreaterThan(0);      // часть остаётся — «забывание»
    expect(st.pitch).toBeLessThan(before);    // но большая часть возвращается
    expect(st.pitch).toBeLessThan(before * 0.35);
  });

  it('возврат не зависит от частоты кадров', () => {
    const run = (fps: number) => {
      const st = newRecoil();
      addRecoil(st, 0.1, false, fixed(0.5));
      const start = st.pitch;
      for (let i = 0; i < Math.round(0.5 * fps); i++) stepRecoil(st, 1 / fps, 0.5);
      return start === 0 ? 0 : st.pitch / start;
    };
    const a = run(30), b = run(60), c = run(144);
    expect(Math.abs(a - b)).toBeLessThan(0.12);
    expect(Math.abs(b - c)).toBeLessThan(0.12);
  });

  it('сброс обнуляет отдачу (перезарядка, смена оружия)', () => {
    const st = newRecoil();
    addRecoil(st, 0.1, false, fixed(0.2));
    clearRecoil(st);
    expect(st).toEqual({ pitch: 0, yaw: 0, recover: 0 });
  });
});

describe('дыхание прицела', () => {
  it('без прицеливания покачивания нет', () => {
    expect(breathSway(3.2, 1, 0)).toEqual({ pitch: 0, yaw: 0 });
  });

  it('уставший стрелок качается сильнее', () => {
    let fresh = 0, tired = 0;
    for (let t = 0; t < 6; t += 0.1) {
      fresh += Math.abs(breathSway(t, 0, 1).pitch);
      tired += Math.abs(breathSway(t, 1, 1).pitch);
    }
    expect(tired).toBeGreaterThan(fresh);
  });

  it('покачивание остаётся в пределах, не мешающих стрелять', () => {
    for (let t = 0; t < 12; t += 0.05) {
      expect(Math.abs(breathSway(t, 1, 1).pitch)).toBeLessThan(0.006);
      expect(Math.abs(breathSway(t, 1, 1).yaw)).toBeLessThan(0.006);
    }
  });
});
