import { describe, it, expect } from 'vitest';
import { windowPlacements } from './facade';
import type { BuildingSpec } from './terrain';

const mk = (over: Partial<BuildingSpec> = {}): BuildingSpec => ({
  id: 'b1', kind: 'house', name: 'Дом', x: 100, z: 200, w: 9, d: 8, h: 3.4,
  gaps: [{ side: 'pz', off: 0, w: 2.4, h: 2.7, kind: 'open' }],
  ...over,
});

describe('windowPlacements', () => {
  it('детерминированы при фиксированных параметрах', () => {
    expect(JSON.stringify(windowPlacements(mk(), 5))).toBe(JSON.stringify(windowPlacements(mk(), 5)));
  });

  it('руинам окна не ставим — стены толком нет', () => {
    expect(windowPlacements(mk({ kind: 'ruin' }))).toEqual([]);
  });

  it('окна лежат ровно на плоскостях стен (с отступом 3 см)', () => {
    const b = mk({ h: 5.2 }); const baseY = 3;
    for (const w of windowPlacements(b, baseY)) {
      const onPx = Math.abs(w.x - (b.x + b.w / 2 + 0.03)) < 1e-6;
      const onNx = Math.abs(w.x - (b.x - b.w / 2 - 0.03)) < 1e-6;
      const onPz = Math.abs(w.z - (b.z + b.d / 2 + 0.03)) < 1e-6;
      const onNz = Math.abs(w.z - (b.z - b.d / 2 - 0.03)) < 1e-6;
      expect(onPx || onNx || onPz || onNz).toBe(true);
      expect(w.y).toBeGreaterThanOrEqual(baseY);
      expect(w.y).toBeLessThan(baseY + b.h);
    }
  });

  it('окна не заезжают на дверной проём', () => {
    const b = mk({ gaps: [{ side: 'pz', off: 0, w: 2.4, h: 2.7, kind: 'open' }] });
    for (const w of windowPlacements(b)) {
      const onPz = Math.abs(w.z - (b.z + b.d / 2 + 0.03)) < 1e-6;
      if (!onPz) continue;
      if (w.y < 3.3) expect(Math.abs(w.x - b.x)).toBeGreaterThanOrEqual(1.85);
    }
  });

  it('без питания горящих окон нет; с питанием — хотя бы часть тёмных', () => {
    const dead = windowPlacements(mk({ h: 5.2 }), 0, false);
    expect(dead.length).toBeGreaterThan(0);
    expect(dead.every((w) => !w.lit)).toBe(true);
    // на широкой сетке зданий доля горящих окон мала, но не нулевая
    let lit = 0, total = 0;
    for (let i = 0; i < 12; i++) for (const w of windowPlacements(mk({ x: i * 37, z: -i * 11, h: 5.2 }), 0, true)) {
      total++; if (w.lit) lit++;
    }
    expect(lit).toBeGreaterThan(0);
    expect(lit / total).toBeLessThan(0.35);
  });

  it('двухэтажные стены получают два ряда окон, одноэтажные — один', () => {
    const rows = (b: BuildingSpec) => new Set(windowPlacements(b).map((w) => w.y)).size;
    expect(rows(mk({ h: 5.2 }))).toBe(2);
    expect(rows(mk({ h: 3.4 }))).toBe(1);
  });
});
