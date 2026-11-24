// Карма: полосы, имена, гейты реплик в диалогах, финальные кодэ.
import { beforeEach, describe, expect, it } from 'vitest';
import { useGame, type Character } from '@/game/store';
import { karmaBand, karmaName, karmaColor, karmaHint, karmaCoda, KARMA_SAINT, KARMA_GOOD, KARMA_BAD, KARMA_MONSTER } from './karma';
import { DIALOGUES, TERMINALS } from './content';

const g = () => useGame.getState();

const mkChar = (): Character => ({
  name: 'Тест', gender: 'м', archetype: 'custom', background: 'drifter',
  special: { STR: 5, PER: 5, END: 5, CHA: 5, INT: 5, AGI: 5, LCK: 5 },
  tags: [], invested: {}, level: 1, xp: 0, skillPoints: 0, perkPoints: 0, perks: [],
});

beforeEach(() => g().newGame(mkChar()));

const opt = (npc: keyof typeof DIALOGUES, node: string, prefix: string) =>
  DIALOGUES[npc].nodes[node].opts.find((o) => o.text.startsWith(prefix));
const gate = (npc: keyof typeof DIALOGUES, node: string, prefix: string, karma: number) => {
  useGame.setState({ karma });
  const o = opt(npc, node, prefix);
  return o ? !!o.req?.() : null;
};

describe('полосы кармы', () => {
  it('границы: 15/−15/50/−50, нейтрал несимметричен', () => {
    expect(karmaBand(0)).toBe('neutral');
    expect(karmaBand(KARMA_GOOD)).toBe('good');
    expect(karmaBand(KARMA_GOOD - 1)).toBe('neutral');
    expect(karmaBand(KARMA_BAD)).toBe('bad'); // ровно −15 уже «жестокость»
    expect(karmaBand(KARMA_BAD + 1)).toBe('neutral');
    expect(karmaBand(KARMA_SAINT)).toBe('saint');
    expect(karmaBand(KARMA_MONSTER)).toBe('monster');
    expect(karmaBand(KARMA_MONSTER + 1)).toBe('bad');
    expect(karmaBand(1000)).toBe('saint');
    expect(karmaBand(-1000)).toBe('monster');
  });

  it('имя, цвет и подсказка определены для каждой полосы', () => {
    for (const k of [80, 20, 0, -20, -80]) {
      expect(karmaName(k).length).toBeGreaterThan(0);
      expect(karmaColor(k)).toMatch(/^#[0-9a-f]{6}$/i);
      expect(karmaHint(k).length).toBeGreaterThan(10);
    }
  });

  it('кодэ: непустой крайностям, пустой нейтралу', () => {
    expect(karmaCoda(80).length).toBeGreaterThan(10);
    expect(karmaCoda(20).length).toBeGreaterThan(10);
    expect(karmaCoda(0)).toBe('');
    expect(karmaCoda(-20).length).toBeGreaterThan(10);
    expect(karmaCoda(-80).length).toBeGreaterThan(10);
  });
});

describe('гейты реплик по карме', () => {
  it('Лея: тёплый приём при карме ≥ 15, один раз', () => {
    expect(gate('leya', 'start', '[Карма 15]', 0)).toBe(false);
    expect(gate('leya', 'start', '[Карма 15]', 15)).toBe(true);
  });

  it('Ом: благословение при ≥ 25, угроза при ≤ −25', () => {
    expect(gate('om', 'start', '[Карма 25]', 24)).toBe(false);
    expect(gate('om', 'start', '[Карма 25]', 25)).toBe(true);
    expect(gate('om', 'start', '[Карма −25]', -24)).toBe(false);
    expect(gate('om', 'start', '[Карма −25]', -25)).toBe(true);
  });

  it('Гром: доброта ≥ 15, запугивание ≤ −20', () => {
    expect(gate('grom', 'start', '[Карма 15]', 14)).toBe(false);
    expect(gate('grom', 'start', '[Карма 15]', 15)).toBe(true);
    expect(gate('grom', 'start', '[Карма −20]', -19)).toBe(false);
    expect(gate('grom', 'start', '[Карма −20]', -20)).toBe(true);
  });

  it('Зиновий: скидка доверием при карме ≥ 25', () => {
    expect(gate('zinovy', 'start', '[Карма 25]', 24)).toBe(false);
    expect(gate('zinovy', 'start', '[Карма 25]', 25)).toBe(true);
  });

  it('Мира: клятва при ≥ 25 и тёмный путь при ≤ −25', () => {
    expect(gate('mira', 'recruited', '[Карма 25]', 24)).toBe(false);
    expect(gate('mira', 'recruited', '[Карма 25]', 25)).toBe(true);
    expect(gate('mira', 'recruited', '[Карма −25]', -24)).toBe(false);
    expect(gate('mira', 'recruited', '[Карма −25]', -25)).toBe(true);
  });

  it('гейты уважают одноразовые флаги', () => {
    useGame.setState({ karma: 30, flags: { ...g().flags, leyaKind: true } });
    expect(opt('leya', 'start', '[Карма 15]')?.req?.()).toBe(false);
  });
});

describe('Мира реагирует на карму', () => {
  const recruitedText = () => {
    act();
    const t = DIALOGUES.mira.nodes.recruited.text;
    return typeof t === 'function' ? t() : t;
  };
  const act = () => useGame.setState({ companion: { ...g().companion, recruited: true, met: true, rel: 20 } });

  it('текст acknowledges карму: тепло, лёд или ровность', () => {
    useGame.setState({ karma: 40 });
    expect(recruitedText()).toContain('Голос уже не колючий.');
    useGame.setState({ karma: -40 });
    expect(recruitedText()).toContain('Она заметно напряжена.');
    useGame.setState({ karma: 0 });
    const t = recruitedText();
    expect(t).not.toContain('Голос уже не колючий.');
    expect(t).not.toContain('напряжена');
  });

  it('«клятва» даёт +10 отношений один раз', () => {
    useGame.setState({ karma: 30, companion: { ...g().companion, recruited: true, met: true, rel: 40 } });
    const vow = DIALOGUES.mira.nodes.vow;
    vow.enter?.();
    expect(g().companion.rel).toBe(50);
    expect(g().flag('miraVow')).toBe(true);
  });

  it('тёмный путь забирает −10 отношений', () => {
    useGame.setState({ karma: -30, companion: { ...g().companion, recruited: true, met: true, rel: 40 } });
    DIALOGUES.mira.nodes.dark.enter?.();
    expect(g().companion.rel).toBe(30);
    expect(g().flag('miraDark')).toBe(true);
  });
});

describe('финальные исходы «Тёмной сети» помнят карму', () => {
  const negotiate = () => TERMINALS.bunker_core.actions!.find((a) => a.id === 'negotiate')!;

  it('положительная карма — тихая милость в кодэ', () => {
    useGame.setState({ karma: 60 });
    const out = negotiate().run();
    expect(out).toContain('ЯДРО');
    expect(out).toContain('тишина');
  });

  it('нейтральная карма — без кодэ', () => {
    useGame.setState({ karma: 0 });
    const out = negotiate().run();
    expect(out).toContain('ЯДРО');
    expect(out).not.toContain('тишина');
    expect(out).not.toContain('вычла');
  });

  it('отрицательная карма — ледяная строка', () => {
    useGame.setState({ karma: -60 });
    const out = negotiate().run();
    expect(out).toContain('турели');
  });
});
