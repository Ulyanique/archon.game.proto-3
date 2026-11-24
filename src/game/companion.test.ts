// Уход компаньона при rel < −40: точка невозврата.
import { beforeEach, describe, expect, it } from 'vitest';
import { useGame, type Character } from '@/game/store';
import { DIALOGUES } from './content';

const g = () => useGame.getState();

const mkChar = (): Character => ({
  name: 'Тест', gender: 'м', archetype: 'custom', background: 'drifter',
  special: { STR: 5, PER: 5, END: 5, CHA: 5, INT: 5, AGI: 5, LCK: 5 },
  tags: [], invested: {}, level: 1, xp: 0, skillPoints: 0, perkPoints: 0, perks: [],
});

const recruit = (rel: number) =>
  useGame.setState({ companion: { met: true, recruited: true, rel }, companionPresent: true });

beforeEach(() => g().newGame(mkChar()));

describe('adjustCompanionRel', () => {
  it('клампит и не уводит при rel выше порога', () => {
    recruit(0);
    expect(g().adjustCompanionRel(-20)).toBe(-20);
    expect(g().companion.recruited).toBe(true);
    expect(g().flag('miraLeft')).toBeUndefined();
  });

  it('rel < −40 → Мира уходит: реквизит сброшен, флаг miraLeft, present=false', () => {
    recruit(-35);
    g().adjustCompanionRel(-10); // −45
    expect(g().companion.recruited).toBe(false);
    expect(g().companion.rel).toBe(-45);
    expect(g().companionPresent).toBe(false);
    expect(g().flag('miraLeft')).toBe(true);
  });

  it('порог срабатывает ровно ниже −40, на −40 ещё терпит', () => {
    recruit(-20);
    g().adjustCompanionRel(-20); // ровно −40
    expect(g().companion.recruited).toBe(true);
    g().adjustCompanionRel(-1); // −41
    expect(g().companion.recruited).toBe(false);
  });

  it('уход необратим: повторный штраф не ломает стейт и ничего не эмитит заново', () => {
    recruit(-45);
    g().adjustCompanionRel(-5);
    expect(g().flag('miraLeft')).toBe(true);
    g().adjustCompanionRel(-55); // кламп до −100, флаг уже стоит
    expect(g().companion.rel).toBe(-100);
    expect(g().companion.recruited).toBe(false);
  });

  it('не уходит дважды: уже ушедшая не порождает повторного события', () => {
    recruit(-41);
    g().adjustCompanionRel(0);
    expect(g().flag('miraLeft')).toBe(true);
    // второй раз порог не пересекается (recruited уже false)
    g().adjustCompanionRel(-1);
    expect(g().companion.recruited).toBe(false);
  });

  it('положительные сдвиги после ухода не возвращают спутницу', () => {
    recruit(0);
    g().adjustCompanionRel(-41); // она ушла
    expect(g().companion.recruited).toBe(false);
    g().adjustCompanionRel(100);
    expect(g().companion.recruited).toBe(false);
    expect(g().companion.rel).toBe(59);
  });
});

describe('диалог Миры после ухода', () => {
  it('entry ведёт в узел left, rejoin больше недоступен', () => {
    recruit(-41);
    g().adjustCompanionRel(0);
    expect(DIALOGUES.mira.entry!()).toBe('left');
    expect(DIALOGUES.mira.nodes.left).toBeDefined();
  });

  it('без miraLeft entry ведёт в recruited/rejoin как прежде', () => {
    recruit(10);
    expect(DIALOGUES.mira.entry!()).toBe('recruited');
    useGame.setState({ companion: { met: true, recruited: false, rel: 0 } });
    expect(DIALOGUES.mira.entry!()).toBe('rejoin');
  });
});
