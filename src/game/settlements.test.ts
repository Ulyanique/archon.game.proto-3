import { describe, it, expect } from 'vitest';
import { mulberry32, hashInt } from './noise';
import { ARCHETYPE_META, ARCHETYPE_WEIGHTS, pickArchetype, settlementName, fillArchetype, type ArchetypeId, type LootFn } from './settlements';
import { areasNear, chunkSpec, type Area } from './terrain';

const ALL: ArchetypeId[] = ['mining', 'checkpoint', 'farm', 'radio', 'deadnode'];

/** Стаб области: fillArchetype мутирует её, поэтому создаём заново на каждый тест. */
function stubArea(x = 123, z = -456): Area {
  return {
    id: 'test_area', name: '', kind: 'settlement', x, z, y: 0,
    radius: 52, flat: 40, fade: 78, powered: true,
    buildings: [], npcs: [], lamps: [], containers: [], terminals: [], props: [], enemies: [], extras: [],
  };
}

const stubLoot: LootFn = (_rng, tier) => [{ id: 'test_loot', qty: tier }];

const build = (kind: ArchetypeId, seed = 99): Area => {
  const a = stubArea();
  fillArchetype(a, kind, mulberry32(seed), stubLoot);
  return a;
};

describe('pickArchetype', () => {
  it('веса покрывают все пять архетипов и суммируются в 1', () => {
    expect(ARCHETYPE_WEIGHTS.map(([id]) => id).sort()).toEqual([...ALL].sort());
    expect(ARCHETYPE_WEIGHTS.reduce((s, [, w]) => s + w, 0)).toBeCloseTo(1, 10);
    for (const [, w] of ARCHETYPE_WEIGHTS) expect(w).toBeGreaterThan(0);
  });

  it('метаданные есть на каждый архетип из весов', () => {
    for (const [id] of ARCHETYPE_WEIGHTS) {
      expect(ARCHETYPE_META[id].label.length).toBeGreaterThan(0);
      expect(ARCHETYPE_META[id].blurb.length).toBeGreaterThan(0);
    }
  });

  it('детерминирован: крайние значения дают крайние архетипы', () => {
    expect(pickArchetype(0)).toBe('mining');
    expect(pickArchetype(0.999999)).toBe('deadnode');
    expect(pickArchetype(0.5)).toBe(pickArchetype(0.5));
  });
});

describe('settlementName', () => {
  it('у каждого архетипа своё префиксное имя', () => {
    const rng = () => 0.42;
    expect(settlementName('mining', rng)).toMatch(/^Шахта /);
    expect(settlementName('checkpoint', rng)).toMatch(/^Блокпост /);
    expect(settlementName('farm', rng)).toMatch(/^Ферма /);
    expect(settlementName('radio', rng)).toMatch(/^Радиомаяк /);
    expect(settlementName('deadnode', rng)).toMatch(/^Мёртвый узел /);
  });
});

describe('fillArchetype', () => {
  it('выставляет поле archetype', () => {
    for (const kind of ALL) expect(build(kind).archetype).toBe(kind);
  });

  it.each(ALL.map((k) => [k] as const))('«%s»: здания стоят внутри радиуса поселения', (kind) => {
    const a = build(kind);
    expect(a.buildings.length).toBeGreaterThanOrEqual(2);
    for (const b of a.buildings) {
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThanOrEqual(a.radius);
    }
  });

  it.each(ALL.map((k) => [k] as const))('«%s»: id зданий уникальны', (kind) => {
    const a = build(kind);
    expect(new Set(a.buildings.map((b) => b.id)).size).toBe(a.buildings.length);
  });

  it('детерминирована при фиксированном сиде (два прогона совпадают побайтово)', () => {
    for (const kind of ALL) {
      const a = build(kind, 1234), b = build(kind, 1234);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });

  it('шахта: штрек, верстак, генератор, хотя бы один НПС-шахтёр', () => {
    const a = build('mining');
    expect(a.buildings.some((b) => b.name === 'Штрек')).toBe(true);
    expect(a.extras.some((e) => e.kind === 'workbench')).toBe(true);
    expect(a.extras.some((e) => e.kind === 'generator')).toBe(true);
    expect(a.npcs.some((n) => n.role === 'Шахтёр')).toBe(true);
    expect(a.containers.length).toBeGreaterThanOrEqual(2);
  });

  it('блокпост: всегда с электричеством, два каземата, две охраны', () => {
    for (const seed of [1, 7, 42, 100]) {
      const a = build('checkpoint', seed);
      expect(a.powered).toBe(true);
      expect(a.buildings.filter((b) => b.name === 'Каземат')).toHaveLength(2);
      expect(a.npcs.filter((n) => n.role === 'Охрана').length).toBeGreaterThanOrEqual(2);
      expect(a.extras.some((e) => e.kind === 'sign')).toBe(true);
      expect(a.lamps.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('ферма: торговец есть, врагов нет, в запасах консервы', () => {
    const a = build('farm');
    expect(a.npcs.some((n) => n.trader === 'general')).toBe(true);
    expect(a.enemies).toHaveLength(0);
    const food = a.containers.find((c) => c.name === 'Полки с консервами');
    expect(food).toBeDefined();
    expect(food!.loot.some((l) => l.id === 'canned')).toBe(true);
  });

  it('радиостанция: терминал, радиоприёмник, электричество включено', () => {
    const a = build('radio');
    expect(a.powered).toBe(true);
    expect(a.terminals.length).toBeGreaterThanOrEqual(1);
    expect(a.extras.some((e) => e.kind === 'radio')).toBe(true);
    expect(a.npcs.some((n) => n.role === 'Радиотехник')).toBe(true);
  });

  it('мёртвый узел: ни одного НПС, минимум 3 врага, лут второго тира', () => {
    const a = build('deadnode');
    expect(a.npcs).toHaveLength(0);
    expect(a.enemies.length).toBeGreaterThanOrEqual(3);
    expect(a.powered).toBe(false);
    // lootFor вызывается с тир 2 — стаб вернёт { id: 'test_loot', qty: 2 }
    const best = a.containers.filter((c) => c.loot.some((l) => l.id === 'test_loot'));
    expect(best.length).toBeGreaterThanOrEqual(1);
    for (const c of best) for (const l of c.loot) if (l.id === 'test_loot') expect(l.qty).toBe(2);
  });

  it('все здания используют открытый проём: запертых дверей в генерации нет', () => {
    for (const kind of ALL) for (const b of build(kind).buildings)
      for (const g of b.gaps) expect(g.kind).toBe('open');
  });
});

describe('архетипы в генерации чанков', () => {
  it('на сетке ±6 ячеек встречается минимум 3 разных архетипа', () => {
    const seen = new Set<ArchetypeId>();
    for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) {
      for (const a of areasNear(i * 360 + 180, j * 360 + 180, 0)) {
        if (a.id.startsWith('gen_') && a.archetype) seen.add(a.archetype);
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  it('chunkSpec на сетке 9×9 не падает, все id спавнов уникальны глобально', () => {
    const ids = new Set<string>();
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
      const s = chunkSpec(i, j);
      const all = [...s.buildings, ...s.npcs, ...s.enemies, ...s.containers, ...s.terminals, ...s.props, ...s.extras];
      for (const o of all) {
        expect(ids.has(o.id), `дубликат id ${o.id} в чанке ${i},${j}`).toBe(false);
        ids.add(o.id);
      }
    }
    // сетека достаточно велика, чтобы убедиться, что спавны вообще есть
    expect(ids.size).toBeGreaterThan(50);
  });
});

describe('интеграция с сидом мира', () => {
  it('один и тот же чанк-ключ даёт один и тот же архетип (детерминизм genArea)', () => {
    const archetypeOf = (i: number, j: number) => pickArchetype(mulberry32(hashInt(i, j, 77))());
    expect(archetypeOf(5, -3)).toBe(archetypeOf(5, -3));
    // и распределение не вырождено на сетке 20×20
    const seen = new Set<ArchetypeId>();
    for (let i = -10; i < 10; i++) for (let j = -10; j < 10; j++) seen.add(archetypeOf(i, j));
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });
});
