// Износ оружия: пороги, урон, осечки, ремонт.
import { beforeEach, describe, expect, it } from 'vitest';
import { useGame, type Character } from '@/game/store';
import {
  WEAR_GUN, WEAR_ENERGY, WEAR_MELEE, WORN_AT, DAMAGED_AT,
  wearPerShot, wearBand, dmgFactor, jamChance, repairCost,
} from './durability';

const g = () => useGame.getState();

const mkChar = (): Character => ({
  name: 'Тест', gender: 'м', archetype: 'custom', background: 'drifter',
  special: { STR: 5, PER: 5, END: 5, CHA: 5, INT: 5, AGI: 5, LCK: 5 },
  tags: [], invested: {}, level: 1, xp: 0, skillPoints: 0, perkPoints: 0, perks: [],
});

beforeEach(() => g().newGame(mkChar()));

describe('расход прочности за выстрел', () => {
  it('оружие, энергетика и ближка расходуются по-разному, гранаты — нет', () => {
    expect(wearPerShot({ kind: 'gun' })).toBe(WEAR_GUN);
    expect(wearPerShot({ kind: 'gun', energy: true })).toBe(WEAR_ENERGY);
    expect(wearPerShot({ kind: 'melee' })).toBe(WEAR_MELEE);
    expect(wearPerShot({ kind: 'thrown' })).toBe(0);
    expect(WEAR_ENERGY).toBeLessThan(WEAR_GUN);
    expect(WEAR_MELEE).toBeLessThan(WEAR_GUN);
  });
});

describe('полосы износа и урон', () => {
  it('пороги: >40 новое, (20..40] изношено, (0..20] плачевно, 0 сломано', () => {
    expect(wearBand(100)).toBe('pristine');
    expect(wearBand(WORN_AT + 0.1)).toBe('pristine');
    expect(wearBand(WORN_AT)).toBe('worn');
    expect(wearBand(DAMAGED_AT + 0.1)).toBe('worn');
    expect(wearBand(DAMAGED_AT)).toBe('damaged');
    expect(wearBand(0.1)).toBe('damaged');
    expect(wearBand(0)).toBe('broken');
  });

  it('урон падает по полосам и обнуляется у сломанного', () => {
    expect(dmgFactor(100)).toBe(1);
    expect(dmgFactor(30)).toBeCloseTo(0.85, 6);
    expect(dmgFactor(10)).toBeCloseTo(0.7, 6);
    expect(dmgFactor(0)).toBe(0);
    expect(dmgFactor).toBeDefined();
  });

  it('осечки только в полосе «плачевно»', () => {
    expect(jamChance(50)).toBe(0);
    expect(jamChance(25)).toBe(0);
    expect(jamChance(10)).toBeCloseTo(0.15, 6);
    expect(jamChance(0)).toBe(0);
  });
});

describe('ремонт', () => {
  it('цена растёт от износа: 0 → 1 → 2 → 3 металлолома', () => {
    expect(repairCost(100)).toBe(0);
    expect(repairCost(99)).toBe(1);
    expect(repairCost(60)).toBe(1);
    expect(repairCost(59)).toBe(2);
    expect(repairCost(20)).toBe(2);
    expect(repairCost(19)).toBe(3);
    expect(repairCost(0)).toBe(3);
  });

  it('wearWeapon клампится в 0..100', () => {
    g().wearWeapon('pistol_r9', 30);
    expect(g().durability.pistol_r9).toBe(70);
    g().wearWeapon('pistol_r9', 1000);
    expect(g().durability.pistol_r9).toBe(0);
  });

  it('repairWeapon без металлолома отказывает и не чинит', () => {
    g().wearWeapon('pistol_r9', 50); // цена 2 металлолома
    expect(g().count('scrap_metal')).toBe(0);
    expect(g().repairWeapon('pistol_r9')).toBe(false);
    expect(g().durability.pistol_r9).toBe(50);
  });

  it('repairWeapon списывает металлолом и восстанавливает прочность', () => {
    g().addItem('scrap_metal', 2);
    g().wearWeapon('pistol_r9', 50); // 50 %, цена 2
    expect(g().repairWeapon('pistol_r9')).toBe(true);
    expect(g().durability.pistol_r9).toBe(100);
    expect(g().count('scrap_metal')).toBe(0);
  });

  it('полностью исправное оружие чинить нечего', () => {
    g().addItem('scrap_metal', 3);
    expect(g().repairWeapon('pistol_r9')).toBe(false);
    expect(g().count('scrap_metal')).toBe(3);
  });

  it('прочность переживает snapshot/restore (сохранение)', () => {
    g().addItem('scrap_metal', 2);
    g().wearWeapon('carbine_bee', 65); // 35 %, ремонт стоит 2
    const snap = g().snapshot();
    expect(g().repairWeapon('carbine_bee')).toBe(true);
    expect(g().durability.carbine_bee).toBe(100);
    g().restore(snap);
    expect(g().durability.carbine_bee).toBe(35);
  });

  it('старые сохранения без durability не ломают restore', () => {
    const snap = JSON.parse(JSON.stringify(g().snapshot())) as Record<string, unknown>;
    delete snap.durability;
    g().wearWeapon('pistol_r9', 40);
    g().restore(snap as never);
    expect(g().durability).toEqual({});
  });
});
