// Прокачка: растущая цена ранга и софт-кап 80 без перка «Мастер своего дела».
import { beforeEach, describe, expect, it } from 'vitest';
import { useGame, type Character } from '@/game/store';
import { skillCostFor, skillCap, totalPointsToMax, SOFT_CAP, SKILL_CAP_PERK } from './skills';

const g = () => useGame.getState();

const mkChar = (): Character => ({
  name: 'Тест', gender: 'м', archetype: 'custom', background: 'drifter',
  special: { STR: 5, PER: 5, END: 5, CHA: 5, INT: 5, AGI: 5, LCK: 5 },
  tags: [], invested: {}, level: 1, xp: 0, skillPoints: 0, perkPoints: 0, perks: [],
});

beforeEach(() => g().newGame(mkChar()));

describe('цена ранга', () => {
  it('лестница 1,1,…,2,2,…,3… и потолок 7', () => {
    expect(skillCostFor(0)).toBe(1);
    expect(skillCostFor(7)).toBe(1);
    expect(skillCostFor(8)).toBe(2);
    expect(skillCostFor(15)).toBe(2);
    expect(skillCostFor(16)).toBe(3);
    expect(skillCostFor(24)).toBe(4);
    expect(skillCostFor(32)).toBe(5);
    expect(skillCostFor(40)).toBe(6);
    expect(skillCostFor(48)).toBe(7);
    expect(skillCostFor(49)).toBe(7);
    expect(skillCostFor(500)).toBe(7); // не растёт бесконечно
  });

  it('вытащить навык в чистую — 182 очка', () => {
    expect(totalPointsToMax()).toBe(182);
  });

  it('софт-кап без перка, жёсткий потолок с ним', () => {
    expect(skillCap([])).toBe(SOFT_CAP);
    expect(skillCap([SKILL_CAP_PERK])).toBe(100);
  });
});

describe('spendSkill с лестницей цен', () => {
  it('первые восемь рангов стоят по 1 очку, девятый — 2', () => {
    useGame.setState({ character: { ...g().character, skillPoints: 20 } });
    const start = g().skill('survival'); // база 20
    for (let i = 0; i < 8; i++) g().spendSkill('survival');
    expect(g().character.skillPoints).toBe(12);
    expect(g().skill('survival')).toBe(start + 16);
    g().spendSkill('survival'); // 9-й ранг, цена 2
    expect(g().character.skillPoints).toBe(10);
  });

  it('не хватает очков — навык не растёт', () => {
    useGame.setState({ character: { ...g().character, skillPoints: 1 } });
    const before = g().skill('survival');
    g().spendSkill('survival'); // n=0, цена 1 — тратит последнее очко
    expect(g().character.skillPoints).toBe(0);
    g().spendSkill('survival'); // n=1, нужно 1… стоп: всё ещё 1 до 8 ранга
    expect(g().skill('survival')).toBe(before + 2);
  });

  it('софт-кап 80: навык не прокачать выше без перка', () => {
    // survival база 20 (END 5 + INT 5); 30 рангов × 2 = +60 → ровно 80
    useGame.setState({ character: { ...g().character, skillPoints: 400, invested: { survival: 30 } } });
    expect(g().skill('survival')).toBe(80);
    g().spendSkill('survival'); // должен отказать (80 = предел без перка)
    expect(g().skill('survival')).toBe(80);
    expect(g().character.invested.survival).toBe(30);
  });

  it('перк «Мастер своего дела» снимает потолок', () => {
    useGame.setState({ character: { ...g().character, level: 8, special: { ...g().character.special, INT: 6 }, skillPoints: 400, invested: { survival: 30 }, perkPoints: 1 } });
    g().takePerk('master');
    expect(g().hasPerk('master')).toBe(true);
    g().spendSkill('survival'); // теперь можно выше 80
    expect(g().skill('survival')).toBeGreaterThan(80);
  });

  it('skillCost отражает следующую ступень', () => {
    useGame.setState({ character: { ...g().character, invested: { survival: 8 } } });
    expect(g().skillCost('survival')).toBe(2);
    useGame.setState({ character: { ...g().character, invested: { survival: 47 } } });
    expect(g().skillCost('survival')).toBe(6);
    useGame.setState({ character: { ...g().character, invested: { survival: 48 } } });
    expect(g().skillCost('survival')).toBe(7);
  });
});
