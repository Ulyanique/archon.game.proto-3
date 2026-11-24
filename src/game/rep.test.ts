// Репутация «Эйдос»: дисконт на электронику, сделка Ленца, ключ-карта.
import { beforeEach, describe, expect, it } from 'vitest';
import { useGame, type Character } from '@/game/store';
import { ITEMS } from '@/game/data';
import { DIALOGUES } from './content';

const g = () => useGame.getState();

const mkChar = (): Character => ({
  name: 'Тест', gender: 'м', archetype: 'custom', background: 'drifter',
  special: { STR: 5, PER: 5, END: 5, CHA: 5, INT: 5, AGI: 5, LCK: 5 },
  tags: [], invested: {}, level: 1, xp: 0, skillPoints: 0, perkPoints: 0, perks: [],
});

beforeEach(() => g().newGame(mkChar()));

const setEidos = (n: number) => useGame.setState({ rep: { ...g().rep, eidos: n } });
const lenzOpt = (node: string, prefix: string) =>
  DIALOGUES.lenz.nodes[node].opts.find((o) => o.text.startsWith(prefix));

describe('цены на электронику зависят от репутации Эйдос', () => {
  it('≥ 25 — скидка 10 %, ≤ −25 — наценка 15 %', () => {
    const neutral = g().price('circuit', true);
    setEidos(30);
    const friendly = g().price('circuit', true);
    setEidos(-30);
    const hostile = g().price('circuit', true);
    expect(friendly).toBeLessThan(neutral);
    expect(hostile).toBeGreaterThan(neutral);
    expect(friendly).toBe(Math.round(neutral * 0.9));
    // наценка относительно нейтральной цены с учётом округления
    expect(hostile).toBe(Math.round(ITEMS.circuit.value * (1.45 - g().skill('barter') / 260 - g().character.special.CHA * 0.01) * 1.2 * 1.15));
  });

  it('обычные товары (не электроника/компоненты) цену от Эйдос не меняют', () => {
    const neutral = g().price('ration', true);
    setEidos(-100);
    expect(g().price('ration', true)).toBe(neutral);
  });
});

describe('сделка Ленца масштабируется репутацией', () => {
  const openDeal = () => {
    g().startQuest('darkgrid', 'тест');
    useGame.setState({ rep: { ...g().rep, eidos: g().rep.eidos } });
  };

  it('при нейтральной репутации — базовые 400', () => {
    openDeal();
    setEidos(0);
    const credits = g().credits;
    const opt = lenzOpt('deal', 'Принять деньги')!;
    opt.effect?.();
    expect(g().credits - credits).toBe(400);
  });

  it('при ≥ 25 — +150, при ≥ 50 — ещё +150', () => {
    openDeal();
    setEidos(25);
    let credits = g().credits;
    lenzOpt('deal', 'Принять деньги')!.effect?.();
    expect(g().credits - credits).toBe(550);

    g().startQuest('darkgrid', 'тест2'); // флаг lenzDeal уже выставлен — сбросим точечно
    useGame.setState({ flags: { ...g().flags, lenzDeal: false } });
    setEidos(60);
    credits = g().credits;
    lenzOpt('deal', 'Принять деньги')!.effect?.();
    expect(g().credits - credits).toBe(700);
  });

  it('при ≤ −25 предложение скрыто (предателям не платят)', () => {
    openDeal();
    setEidos(-30);
    expect(lenzOpt('start', 'Предложение?')?.req?.()).toBe(false);
    setEidos(0);
    expect(lenzOpt('start', 'Предложение?')?.req?.()).toBe(true);
  });

  it('выплата засчитывается один раз и даёт +15 репутации Эйдос', () => {
    openDeal();
    setEidos(60);
    const rep0 = g().rep.eidos;
    lenzOpt('deal', 'Принять деньги')!.effect?.();
    expect(g().flag('lenzDeal')).toBe(true);
    expect(g().rep.eidos).toBe(rep0 + 15);
  });
});

describe('ключ-карта Ω-3 у Ленца', () => {
  it('появляется только при ≥ 30 и одна на игру', () => {
    setEidos(20);
    expect(lenzOpt('start', '[Эйдос ≥ 30]')?.req?.()).toBe(false);
    setEidos(30);
    expect(lenzOpt('start', '[Эйдос ≥ 30]')?.req?.()).toBe(true);
  });

  it('покупка списывает 500 кредитов и выдаёт карту', () => {
    setEidos(50);
    useGame.setState({ credits: 600 });
    lenzOpt('keycard', 'Купить.')!.effect?.();
    expect(g().count('keycard')).toBe(1);
    expect(g().credits).toBe(100);
    expect(g().flag('lenzKeycard')).toBe(true);
    expect(lenzOpt('start', '[Эйдос ≥ 30]')?.req?.()).toBe(false);
  });

  it('без денег купить нельзя', () => {
    setEidos(50);
    useGame.setState({ credits: 100 });
    expect(lenzOpt('keycard', 'Купить.')?.req?.()).toBe(false);
    expect(g().count('keycard')).toBe(0);
  });
});
