// Регрессия на «звёзды днём»: до исправления uNight брался сырым из таблицы KEYS
// и в 16:00 давал ~0.05 — достаточного, чтобы точки неба были видны днём.
import { describe, it, expect } from 'vitest';
import { skyAt } from './gfx';

describe('skyAt: ночной фактор', () => {
  it('днём звёзд нет вообще', () => {
    for (const h of [9, 12, 15, 16.6, 18]) expect(skyAt(h).night, `час ${h}`).toBe(0);
  });

  it('глубокой ночью звёзды полные', () => {
    for (const h of [0, 2, 23.5, 24]) expect(skyAt(h).night, `час ${h}`).toBe(1);
  });

  it('на рассвете и сразу после заката — переход, а не скачок', () => {
    const sunrise = skyAt(6.9).night, noon = skyAt(12).night, dusk = skyAt(18.6).night;
    expect(noon).toBe(0);
    expect(sunrise).toBeLessThan(0.6);
    expect(dusk).toBeGreaterThan(0.6);
    expect(dusk).toBeLessThanOrEqual(1);
  });

  it('днём солнце над горизонтом, ночью направление на «луну» ниже', () => {
    expect(skyAt(12).sunDir.y).toBeGreaterThan(0);
    expect(skyAt(0).sunDir.y).toBeLessThan(0);
  });

  it('дневная освещённость выше ночной', () => {
    expect(skyAt(12).sunI).toBeGreaterThan(skyAt(0).sunI);
    expect(skyAt(12).hi).toBeGreaterThan(skyAt(0).hi - 0.01);
  });
});
