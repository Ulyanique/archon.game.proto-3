// Регресс-тесты на игровую логику. Каждый из них появился из конкретной найденной ошибки.
import { beforeEach, describe, expect, it } from 'vitest';
import { useGame, type Character } from '@/game/store';
import { ITEMS, MAX_LEVEL, PERKS, xpForLevel } from '@/game/data';

const g = () => useGame.getState();

const mkChar = (over: Partial<Character> = {}): Character => ({
  name: 'Тест', gender: 'м', archetype: 'custom', background: 'drifter',
  special: { STR: 5, PER: 5, END: 5, CHA: 5, INT: 5, AGI: 5, LCK: 5 },
  tags: [], invested: {}, level: 1, xp: 0, skillPoints: 0, perkPoints: 0, perks: [],
  ...over,
});

beforeEach(() => g().newGame(mkChar()));

describe('здоровье: регресс на расхождение hp и maxHp', () => {
  it('на первом уровне здоровье полное', () => {
    expect(g().hp).toBe(g().maxHp());
  });

  it('без полученного урона здоровье остаётся полным на максимальном уровне', () => {
    // опыт накопительный: для уровня N нужно просуммировать xpForLevel всех предыдущих
    let total = 0;
    for (let l = 1; l < MAX_LEVEL; l++) total += xpForLevel(l);
    g().giveXp(total, 'тест');
    expect(g().character.level).toBe(MAX_LEVEL);
    expect(g().hp).toBe(g().maxHp());
  });

  it('ровно накопленного опыта хватает, а на единицу меньше — нет', () => {
    let total = 0;
    for (let l = 1; l < MAX_LEVEL; l++) total += xpForLevel(l);
    g().giveXp(total - 1, 'почти');
    expect(g().character.level).toBe(MAX_LEVEL - 1);
  });

  it('левелап увеличивает и максимум, и текущее здоровье на 5 за уровень', () => {
    const hp0 = g().hp;
    const max0 = g().maxHp();
    g().giveXp(xpForLevel(1), 'уровень 2');
    expect(g().character.level).toBe(2);
    expect(g().maxHp()).toBe(max0 + 5);
    expect(g().hp).toBe(hp0 + 5);
  });

  it('полученный урон сохраняется при левелапе', () => {
    g().setHp(g().maxHp() - 50);
    const wounded = g().hp;
    g().giveXp(xpForLevel(1), 'уровень 2');
    expect(g().hp).toBe(wounded + 5);
    expect(g().hp).toBeLessThan(g().maxHp());
  });

  it('setHp не выходит за границы', () => {
    g().setHp(99999);
    expect(g().hp).toBe(g().maxHp());
    g().setHp(-50);
    expect(g().hp).toBe(0);
  });
});

describe('опыт и прокачка', () => {
  it('опыт не уходит в минус и уровни не перескакивают потолок', () => {
    g().giveXp(xpForLevel(1) * 1000, 'много опыта');
    expect(g().character.level).toBeLessThanOrEqual(MAX_LEVEL);
    expect(g().character.xp).toBeGreaterThanOrEqual(0);
  });

  it('за уровень даётся 5 + INT очков навыков', () => {
    const before = g().character.skillPoints;
    g().giveXp(xpForLevel(1), 'уровень 2');
    expect(g().character.skillPoints).toBe(before + 5 + g().character.special.INT);
  });

  it('очко навыка даёт +2 и не даёт превысить 100', () => {
    g().character.skillPoints = 100;
    const before = g().skill('smallArms');
    g().spendSkill('smallArms');
    expect(g().skill('smallArms')).toBe(before + 2);
    for (let i = 0; i < 200; i++) g().spendSkill('smallArms');
    expect(g().skill('smallArms')).toBeLessThanOrEqual(130);
  });

  it('нельзя взять перк без очков, уровня и требований', () => {
    const p = PERKS.find((x) => x.id === 'sniper')!;
    expect(g().character.level).toBeLessThan(p.level);
    g().takePerk('sniper');
    expect(g().hasPerk('sniper')).toBe(false);
  });
});

describe('инвентарь и экономика', () => {
  it('кредиты не дублируются в инвентаре', () => {
    const before = g().credits;
    g().addItem('credits', 50);
    expect(g().credits).toBe(before + 50);
    expect(g().inventory.some((s) => s.id === 'credits')).toBe(false);
  });

  it('нельзя удалить больше, чем есть', () => {
    const have = g().count('ammo_9mm');
    expect(g().removeItem('ammo_9mm', have + 1)).toBe(false);
    expect(g().count('ammo_9mm')).toBe(have);
  });

  it('удаление последнего предмета не ломает экипировку', () => {
    const w = g().equipped.weapon!;
    expect(w).toBeTruthy();
    g().removeItem(w, g().count(w));
    expect(g().equipped.weapon).toBe(null);
  });

  it('вес инвентаря считается по количеству', () => {
    g().addItem('ammo_9mm', 100);
    const expected = g().inventory.reduce((a, s) => a + (ITEMS[s.id]?.weight ?? 0) * s.qty, 0);
    expect(g().weight()).toBeCloseTo(expected, 5);
  });

  it('при покупке цена выше базовой, при продаже — ниже', () => {
    const base = ITEMS['ammo_545'].value;
    expect(g().price('ammo_545', true)).toBeGreaterThan(base);
    expect(g().price('ammo_545', false)).toBeLessThan(base);
  });

  it('плохая репутация общины поднимает цену покупки', () => {
    const mid = g().price('ammo_545', true);
    g().addRep('obshchina', -60);
    expect(g().price('ammo_545', true)).toBeGreaterThan(mid);
  });

  it('цена никогда не падает ниже единицы', () => {
    g().addItem('ammo_9mm', 1);
    for (let i = 0; i < 200; i++) g().spendSkill('barter');
    expect(g().price('ammo_9mm', false)).toBeGreaterThanOrEqual(1);
    expect(g().price('ammo_9mm', true)).toBeGreaterThanOrEqual(1);
  });

  it('использование аптечки лечит и расходует предмет', () => {
    g().setHp(10);
    const before = g().count('bandage');
    g().useItem('bandage');
    expect(g().hp).toBeGreaterThan(10);
    expect(g().count('bandage')).toBe(before - 1);
  });

  it('нельзя лечиться при полном здоровье', () => {
    g().setHp(g().maxHp());
    const before = g().count('bandage');
    g().useItem('bandage');
    expect(g().count('bandage')).toBe(before);
  });

  it('голод и жажда утоляются без ухода в минус', () => {
    useGame.setState({ hunger: 5, thirst: 5 });
    g().useItem('ration');
    expect(g().hunger).toBe(0);
    g().useItem('water');
    expect(g().thirst).toBe(0);
  });

  it('перк «Полевой медик» усиливает лечение на 50%', () => {
    g().setHp(10);
    g().useItem('bandage');
    const normal = g().hp - 10;
    g().character.perks = ['field_medic'];
    g().setHp(10);
    g().useItem('bandage');
    expect(g().hp - 10).toBeCloseTo(normal * 1.5, 5);
  });
});

describe('проверки навыков', () => {
  it('шанс успеха лежит в [0,1] и растёт с навыком', () => {
    const low = g().chance('lockpicking', 60);
    g().character.invested = { lockpicking: 20 };
    const high = g().chance('lockpicking', 60);
    expect(low).toBeGreaterThanOrEqual(0);
    expect(high).toBeLessThanOrEqual(1);
    expect(high).toBeGreaterThan(low);
  });

  it('check возвращает только допустимые исходы', () => {
    const ok = new Set(['full', 'partial', 'fail']);
    for (let i = 0; i < 300; i++) expect(ok.has(g().check('lockpicking', 25))).toBe(true);
  });

  it('при равенстве навыка и сложности полный успех — примерно половина попыток', () => {
    // score = 0 + (rand*30 - 15), то есть равномерно на [-15, 15); full при score >= 0 → p = 0.5
    // 400 испытаний при p=0.5 дают sigma ≈ 10, поэтому берём широкий коридор ±5 sigma
    let fulls = 0;
    for (let i = 0; i < 400; i++) if (g().check('lockpicking', g().skill('lockpicking')) === 'full') fulls++;
    expect(fulls).toBeGreaterThan(150);
    expect(fulls).toBeLessThan(250);
  });

  it('провал возможен только когда навык заметно ниже сложности', () => {
    // при равенстве навыка и сложности score >= -15, а провал требует score < -18 → недостижим
    let fails = 0;
    for (let i = 0; i < 300; i++) if (g().check('lockpicking', g().skill('lockpicking')) === 'fail') fails++;
    expect(fails).toBe(0);

    // а при разнице в 30 очков провал становится вероятным исходом
    let hardFails = 0;
    for (let i = 0; i < 300; i++) if (g().check('lockpicking', g().skill('lockpicking') + 30) === 'fail') hardFails++;
    expect(hardFails).toBeGreaterThan(150);
  });
});

describe('задания и флаги', () => {
  it('стартовое задание не перезаписывается', () => {
    g().startQuest('darkgrid', 'первая запись');
    g().startQuest('darkgrid', 'вторая запись');
    expect(g().quests.darkgrid.notes).toEqual(['первая запись']);
  });

  it('этап задания только растёт', () => {
    g().startQuest('darkgrid', 'старт');
    g().advanceQuest('darkgrid', 3, 'третий');
    g().advanceQuest('darkgrid', 2, 'назад');
    expect(g().quests.darkgrid.stage).toBe(3);
    expect(g().quests.darkgrid.notes).not.toContain('назад');
  });

  it('снимок состояния восстановим без потерь', () => {
    g().addItem('medkit', 3);
    g().addKarma(7);
    g().startQuest('relay', 'запись');
    const snap = g().snapshot();
    g().newGame(mkChar());
    g().restore(snap as any);
    expect(g().count('medkit')).toBe(3);
    expect(g().karma).toBe(7);
    expect(g().quests.relay.stage).toBe(1);
  });

  it('снимок — глубокая копия, а не ссылка на живое состояние', () => {
    const snap = g().snapshot();
    snap.inventory.push({ id: 'medkit', qty: 99 });
    expect(g().count('medkit')).toBe(0);
  });
});
