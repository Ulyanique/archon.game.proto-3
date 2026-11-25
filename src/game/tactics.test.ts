import { describe, expect, test } from 'vitest';
import { tacticalAp, apCostFor, movementSpreadFactor, FOCUS_COST, OVERWATCH_COST, FOCUS_SPREAD, FOCUS_DMG, OVERWATCH_SPREAD, OVERWATCH_DMG } from './tactics';

describe('tacticalAp', () => {
  test('база 8 ОД', () => expect(tacticalAp(5, false)).toBe(10)); // 8+2
  test('AGI 0 → 8', () => expect(tacticalAp(0, false)).toBe(8));
  test('AGI 10 → 13', () => expect(tacticalAp(10, false)).toBe(13)); // 8+5
  test('быстрая реакция +2', () => expect(tacticalAp(6, true)).toBe(13)); // 8+3+2
});

describe('apCostFor', () => {
  test('без перка = исходная цена', () => expect(apCostFor(2, false)).toBe(2));
  test('с перком −0.5', () => expect(apCostFor(2, true)).toBe(1.5));
  test('не ниже 0.5', () => expect(apCostFor(0.5, true)).toBe(0.5));
});

describe('movementSpreadFactor', () => {
  test('стоя — без штрафа', () => expect(movementSpreadFactor(0, false, false)).toBeCloseTo(1));
  test('бег — штраф', () => expect(movementSpreadFactor(6, false, false)).toBeGreaterThan(1.5));
  test('прицел режет штраф вдвое', () => {
    const a = movementSpreadFactor(6, false, false);
    const b = movementSpreadFactor(6, true, false);
    expect(b).toBeLessThan(a);
  });
  test('в тактике бег ещё жёстче', () => {
    const normal = movementSpreadFactor(3, false, false);
    const tact = movementSpreadFactor(3, false, true);
    expect(tact).toBeGreaterThan(normal);
  });
  test('в тактике стоя — как обычно', () => {
    expect(movementSpreadFactor(0, false, true)).toBeCloseTo(1);
  });
});

describe('константы тактики', () => {
  test('цены ОД', () => { expect(FOCUS_COST).toBe(1); expect(OVERWATCH_COST).toBe(3); });
  test('фокус: точнее и сильнее', () => { expect(FOCUS_SPREAD).toBeLessThan(1); expect(FOCUS_DMG).toBeGreaterThan(1); });
  test('овервотч: хуже точность, меньше урон', () => { expect(OVERWATCH_SPREAD).toBeGreaterThan(1); expect(OVERWATCH_DMG).toBeLessThan(1); });
});
