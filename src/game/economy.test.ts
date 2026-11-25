import { describe, expect, test } from 'vitest';
import { SLEEP_BASE, RAD_SCRUB_BASE, TRAIN_BASE, REPAIR_CREDIT_UNIT, buyMultiplier, sleepCost, radScrubCost, trainCost, repairCreditCost } from './economy';

describe('buyMultiplier', () => {
  const baseOpts = { barter: 30, cha: 5, hasNegotiator: false, repObshchina: 0, repEidos: 0, power: 'dark', complexCut: false };
  test('дефолт >1 из-за дефицита энергии', () => {
    expect(buyMultiplier(baseOpts)).toBeGreaterThan(1.45 - 30 / 260 - 5 * 0.01);
  });
  test('высокая Торговля и Харизма снижают цену', () => {
    const cheap = buyMultiplier({ ...baseOpts, barter: 90, cha: 9, hasNegotiator: true });
    const exp = buyMultiplier(baseOpts);
    expect(cheap).toBeLessThan(exp);
  });
  test('хорошая репа снижает, плохая повышает', () => {
    const good = buyMultiplier({ ...baseOpts, repObshchina: 30 });
    const bad = buyMultiplier({ ...baseOpts, repObshchina: -30 });
    expect(good).toBeLessThan(bad);
  });
  test('не ниже 0.6', () => {
    expect(buyMultiplier({ barter: 130, cha: 10, hasNegotiator: true, repObshchina: 100, repEidos: 0, power: 'restored', complexCut: false })).toBeGreaterThanOrEqual(0.6);
  });
});

describe('sleepCost', () => {
  test('база 35', () => expect(sleepCost(1)).toBe(SLEEP_BASE));
  test('с наценкой дороже', () => expect(sleepCost(1.2)).toBe(Math.round(35 * 1.2)));
});

describe('radScrubCost', () => {
  test('база 75', () => expect(radScrubCost(1)).toBe(RAD_SCRUB_BASE));
});

describe('trainCost', () => {
  test('база 160', () => expect(trainCost(0, 1)).toBe(TRAIN_BASE));
  test('дорожает с рангом', () => {
    expect(trainCost(8, 1)).toBe(TRAIN_BASE + 20);
    expect(trainCost(16, 1)).toBe(TRAIN_BASE + 40);
    expect(trainCost(48, 1)).toBe(TRAIN_BASE + 120);
  });
  test('множитель применяется после базы+ступени', () => {
    expect(trainCost(0, 1.5)).toBe(Math.round(TRAIN_BASE * 1.5));
  });
});

describe('repairCreditCost', () => {
  test('целое — 0', () => expect(repairCreditCost(100, 1)).toBe(0));
  test('чуть изношено — 1× база', () => expect(repairCreditCost(80, 1)).toBe(REPAIR_CREDIT_UNIT));
  test('средне — 2×', () => expect(repairCreditCost(50, 1)).toBe(REPAIR_CREDIT_UNIT * 2));
  test('убитое — 3×', () => expect(repairCreditCost(10, 1)).toBe(REPAIR_CREDIT_UNIT * 3));
  test('множитель', () => expect(repairCreditCost(10, 1.2)).toBe(Math.round(120 * 1.2)));
});
