// Smoke-тест: модули game-слоя импортируются без циклических зависимостей и не падают
// при инициализации. Это ловит класс ошибок, которые tsc не видит (порядок инициализации,
// обращения к window/localStorage на верхнем уровне, undefined в цепочке импортов).
import { describe, expect, it, vi } from 'vitest';

// three и rapier — тяжёлые и частично требуют WebGL/wasm; для smoke достаточно заглушек.
vi.mock('three', async () => {
  const actual = await vi.importActual<typeof import('three')>('three');
  return actual;
});

describe('smoke: импорт игровых модулей', () => {
  it('store инициализируется и отдаёт начальное состояние', async () => {
    const { useGame, isUiOpen } = await import('@/game/store');
    const s = useGame.getState();
    expect(s.phase).toBe('menu');
    expect(s.hp).toBeGreaterThan(0);
    expect(s.inventory).toEqual([]);
    expect(isUiOpen()).toBe(false);
  });

  it('движок создаётся без WebGL и не падает на инициализации', async () => {
    const { engine } = await import('@/game/engine');
    expect(engine).toBeTruthy();
    expect(engine.alive).toBe(true);
    expect(engine.running).toBe(false);
  });

  it('цепочка bus доставляет события и отписывается', async () => {
    const { bus } = await import('@/game/bus');
    let hits = 0;
    const off = bus.on('test:evt', () => { hits++; });
    bus.emit('test:evt');
    bus.emit('test:evt');
    expect(hits).toBe(2);
    off();
    bus.emit('test:evt');
    expect(hits).toBe(2);
  });

  it('контент на месте: квесты, кодекс, диалоги', async () => {
    const { QUESTS, CODEX, DIALOGUES } = await import('@/game/content');
    expect(Object.keys(QUESTS)).toHaveLength(3);
    expect(Object.keys(CODEX).length).toBeGreaterThan(5);
    for (const id of ['ignat', 'zinovy', 'tikhon', 'mira', 'lenz']) {
      expect(DIALOGUES[id]).toBeTruthy();
    }
  });
});

describe('движок: чистая логика без рендера', () => {
  it('разброс растёт от движения и падает при прицеливании', async () => {
    const { engine } = await import('@/game/engine');
    const { ITEMS } = await import('@/game/data');
    const w = ITEMS['carbine_bee'].weapon!;

    engine.speedNow = 0; engine.aim = false; engine.crouched = false; engine.grounded = true; engine.bloom = 0;
    const still = engine.effectiveSpread(w);

    engine.speedNow = 6; engine.bloom = 2;
    const moving = engine.effectiveSpread(w);
    expect(moving).toBeGreaterThan(still);

    engine.speedNow = 0; engine.bloom = 0; engine.aim = true;
    const aiming = engine.effectiveSpread(w);
    expect(aiming).toBeLessThan(still);
  });

  it('в воздухе разброс выше, в приседе — ниже', async () => {
    const { engine } = await import('@/game/engine');
    const { ITEMS } = await import('@/game/data');
    const w = ITEMS['carbine_bee'].weapon!;
    engine.speedNow = 0; engine.aim = false; engine.grounded = true; engine.crouched = false; engine.bloom = 0;
    const ground = engine.effectiveSpread(w);
    engine.grounded = false;
    expect(engine.effectiveSpread(w)).toBeGreaterThan(ground);
    engine.grounded = true; engine.crouched = true;
    expect(engine.effectiveSpread(w)).toBeLessThan(ground);
  });

  it('хитстоп замедляет время и выключается в тактике', async () => {
    const { engine } = await import('@/game/engine');
    engine.tact.on = false;
    engine.hitStop = 0;
    expect(engine.timeScale()).toBe(1);
    engine.hitStopFor('head');
    expect(engine.hitStop).toBeGreaterThan(0);
    expect(engine.timeScale()).toBeLessThan(1);
    engine.tact.on = true;
    engine.hitStop = 0;
    engine.hitStopFor('kill');
    expect(engine.hitStop).toBe(0); // в тактике хитстоп запрещён
    engine.tact.on = false;
  });

  it('тактический режим тратит и восстанавливает ОД', async () => {
    const { engine } = await import('@/game/engine');
    const { useGame } = await import('@/game/store');
    useGame.getState().newGame({
      name: 'Т', gender: 'м', archetype: 'custom', background: 'drifter',
      special: { STR: 5, PER: 5, END: 5, CHA: 5, INT: 5, AGI: 6, LCK: 5 },
      tags: [], invested: {}, level: 1, xp: 0, skillPoints: 0, perkPoints: 0, perks: [],
    } as any);
    engine.tact.on = false;
    engine.toggleTactical();
    expect(engine.tact.on).toBe(true);
    expect(engine.tact.maxAp).toBe(8 + Math.floor(6 / 2));
    const ap0 = engine.tact.ap;
    expect(engine.tactCost(3)).toBe(true);
    expect(engine.tact.ap).toBe(ap0 - 3);
    engine.tact.ap = 1;
    expect(engine.tactCost(5)).toBe(false);
    engine.tact.on = false;
  });
});
