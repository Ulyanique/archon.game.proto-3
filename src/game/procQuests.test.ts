import { describe, it, expect } from 'vitest';
import { generateProcQuest } from './procQuests';
import { mulberry32 } from './noise';

describe('procQuests', () => {
  it('детерминированы: один seed — один id/цель', () => {
    const rng1 = mulberry32(123), rng2 = mulberry32(123);
    const a = generateProcQuest(rng1, 'clear', { x: 10, z: 20 }, 30);
    const b = generateProcQuest(rng2, 'clear', { x: 10, z: 20 }, 30);
    expect(a.id).toBe(b.id);
    expect(a.target).toEqual(b.target);
  });
  it('сложность растёт с расстоянием', () => {
    const rng = mulberry32(1);
    const near = generateProcQuest(rng, 'hack', { x: 0, z: 0 }, 0);
    const far = generateProcQuest(mulberry32(1), 'hack', { x: 0, z: 0 }, 100);
    expect(far.diff).toBeGreaterThan(near.diff);
  });
  it('три шаблона дают разные награды', () => {
    const rng = mulberry32(7);
    const c = generateProcQuest(rng, 'clear', { x: 0, z: 0 }, 10);
    const f = generateProcQuest(mulberry32(8), 'fetch', { x: 0, z: 0 }, 10);
    const h = generateProcQuest(mulberry32(9), 'hack', { x: 0, z: 0 }, 10);
    expect(c.reward[0].id).not.toBe(f.reward[0].id);
    expect(h.diff).toBeGreaterThan(c.diff);
  });
});
