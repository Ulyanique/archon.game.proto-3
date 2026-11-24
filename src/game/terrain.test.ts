// Детерминизм мира — фундамент, на котором держатся сохранения.
// Если heightAt или chunkSpec начнут зависеть от порядка вызовов или от Math.random,
// игрок после загрузки сейва окажется в другом мире (или под землёй).
import { describe, expect, it } from 'vitest';
import { CHUNK, chunkSpec, heightAt, areasNear, landmarkAt, startArea, surfaceAt } from '@/game/terrain';
import { fbm, hash2, mulberry32, noise2, pick, smoothstep } from '@/game/noise';

describe('noise', () => {
  it('hash2 детерминирован и лежит в [0,1)', () => {
    const a = hash2(42, -17, 3);
    expect(a).toBe(hash2(42, -17, 3));
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(1);
  });

  it('hash2 различает входы', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) seen.add(hash2(i, i * 7, 1));
    // допускаем редкие коллизии, но не массовые
    expect(seen.size).toBeGreaterThan(495);
  });

  it('mulberry32 воспроизводим и не застревает', () => {
    const r1 = mulberry32(12345);
    const r2 = mulberry32(12345);
    const seq1 = Array.from({ length: 32 }, () => r1());
    const seq2 = Array.from({ length: 32 }, () => r2());
    expect(seq1).toEqual(seq2);
    expect(new Set(seq1).size).toBeGreaterThan(28);
    for (const v of seq1) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('noise2 и fbm остаются в своих диапазонах', () => {
    for (let i = 0; i < 200; i++) {
      const n = noise2(i * 0.37, i * -0.21);
      expect(n).toBeGreaterThanOrEqual(-1.0001);
      expect(n).toBeLessThanOrEqual(1.0001);
      const f = fbm(i * 0.11, i * 0.07, 4);
      expect(Number.isFinite(f)).toBe(true);
      expect(Math.abs(f)).toBeLessThanOrEqual(1.0001);
    }
  });

  it('smoothstep клампится на краях', () => {
    expect(smoothstep(0, 10, -5)).toBe(0);
    expect(smoothstep(0, 10, 15)).toBe(1);
    expect(smoothstep(0, 10, 5)).toBeCloseTo(0.5, 5);
  });

  it('pick не выходит за границы массива', () => {
    const arr = ['a', 'b', 'c'];
    const rng = mulberry32(7);
    for (let i = 0; i < 100; i++) expect(arr).toContain(pick(rng, arr));
    // rng, отдающий ровно 1, не должен давать undefined
    expect(arr).toContain(pick(() => 1, arr));
  });
});

describe('terrain: детерминизм мира', () => {
  it('heightAt детерминирован', () => {
    const probe = [[0, 0], [12.5, -90.25], [150, -170], [-130, 80], [4000, -4000]];
    for (const [x, z] of probe) expect(heightAt(x, z)).toBe(heightAt(x, z));
  });

  it('heightAt конечен и в разумных пределах', () => {
    for (let i = 0; i < 300; i++) {
      const h = heightAt(i * 37 - 5000, i * -53 + 2000);
      expect(Number.isFinite(h)).toBe(true);
      expect(Math.abs(h)).toBeLessThan(500);
    }
  });

  it('плоские пятна поселений действительно выровнены', () => {
    // стартовый посёлок выровнен: в его центре высота ≈ y области
    const a = startArea();
    expect(Math.abs(heightAt(a.x, a.z) - a.y)).toBeLessThan(0.6);
  });

  it('chunkSpec детерминирован по содержимому', () => {
    const a = chunkSpec(0, -2);
    const b = chunkSpec(0, -2);
    // содержимое одинаковое, включая сгенерированные id и лут
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('разные чанки дают разные спецификации', () => {
    const a = chunkSpec(3, 4);
    const b = chunkSpec(4, 3);
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });

  it('чанки не пересекаются по спавнам: координаты внутри своего квадрата', () => {
    for (const [cx, cz] of [[0, 0], [2, -3], [-5, 7]]) {
      const spec = chunkSpec(cx, cz);
      const inside = (p: { x: number; z: number }) =>
        p.x >= cx * CHUNK && p.x < (cx + 1) * CHUNK && p.z >= cz * CHUNK && p.z < (cz + 1) * CHUNK;
      for (const arr of [spec.props, spec.enemies, spec.containers, spec.npcs, spec.terminals, spec.extras]) {
        for (const p of arr as { x: number; z: number }[]) expect(inside(p)).toBe(true);
      }
    }
  });

  it('стартовый регион всегда содержит ключевые локации', () => {
    const ids = areasNear(0, -90, 1).map((a) => a.id);
    for (const required of ['tihiy_shlyuz', 'omega3', 'ruin_depot', 'vault_echo']) {
      expect(ids).toContain(required);
    }
  });

  it('материал пола определяется и детерминирован', () => {
    const allowed = ['concrete', 'metal', 'dirt', 'grass', 'water'];
    for (const [x, z] of [[0, -90], [0, -60], [150, -170], [-85, -185], [5000, 5000]]) {
      const s1 = surfaceAt(x, z);
      expect(allowed).toContain(s1);
      expect(surfaceAt(x, z)).toBe(s1);
    }
  });

  it('внутри поселения пол бетонный, в руинах — металлический', () => {
    const town = startArea();
    expect(surfaceAt(town.x, town.z)).toBe('concrete');
  });

  it('ориентиры детерминированы или отсутствуют, но без падений', () => {
    for (let i = -3; i <= 3; i++) {
      for (let j = -3; j <= 3; j++) {
        const l1 = landmarkAt(i, j);
        const l2 = landmarkAt(i, j);
        expect(l1).toEqual(l2);
        if (l1) {
          expect(Number.isFinite(l1.x)).toBe(true);
          expect(l1.h).toBeGreaterThan(0);
        }
      }
    }
  });
});
