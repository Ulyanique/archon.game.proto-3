// Разметка окон на фасадах зданий — чистый детерминированный расчёт без three.js.
// Вызывается из world.ts для построения InstancedMesh (тёмные + горящие окна).
//
// Зачем это вообще: стены без проёмов читаются как картон. Окна возвращают фасаду
// масштаб (человек ~0.9 м ширины проёма) и рассказывают историю — в живых
// поселениях часть окон пылает тёплым светом, в мёртвых все тёмные.
import { hash2 } from './noise';
import type { BuildingSpec, Side } from './terrain';

export interface WindowSpec {
  x: number; y: number; z: number;
  /** Поворот вокруг Y для плоскости (PlaneGeometry смотрит в +Z). */
  ry: number;
  /** Горит ли окно тёплым светом (только если поселение с электричеством). */
  lit: boolean;
  /** Вариация затемнения тёмного окна 0.55..1.45 — чтобы фасад не был одинаковым. */
  shade: number;
}

const SIDES: Side[] = ['px', 'nx', 'pz', 'nz'];
/** Запас вокруг проёма (двери/бойницы), куда окно не должно попадать. */
const GAP_CLEAR = 0.65;
/** Окно: ширина шага колонны и «мёртвые пролёты» (замуровано). */
const COL_STEP = 1.72;
const COL_INSET = 1.15;
const DEAD_BAY = 0.18;
/** Доля окон, которые горят, в поселениях с электричеством. */
const LIT_RATIO = 0.28;

export function windowPlacements(b: BuildingSpec, baseY = 0, litAllowed = true): WindowSpec[] {
  // Руины — это стена без крыши и часто проломы; рисовать «регулярные окна» глупо.
  if (b.kind === 'ruin') return [];
  const rows: number[] = b.h > 4.3 ? [1.45, 3.15] : [1.45];
  const out: WindowSpec[] = [];
  for (const side of SIDES) {
    const alongX = side === 'pz' || side === 'nz';
    const L = alongX ? b.w : b.d;
    const nx = side === 'px' ? 1 : side === 'nx' ? -1 : 0;
    const nz = side === 'pz' ? 1 : side === 'nz' ? -1 : 0;
    const ry = side === 'pz' ? 0 : side === 'nz' ? Math.PI : side === 'px' ? Math.PI / 2 : -Math.PI / 2;
    const offWall = alongX ? b.d / 2 : b.w / 2;
    for (const oyv of rows) {
      for (let o = -L / 2 + COL_INSET; o <= L / 2 - COL_INSET; o += COL_STEP) {
        const blocked = b.gaps.some((g) => g.side === side && Math.abs(g.off - o) < g.w / 2 + GAP_CLEAR && oyv < g.h + 0.6);
        if (blocked) continue;
        const hsh = hash2(Math.round(b.x * 3 + o * 7), Math.round(b.z * 3 + oyv * 13), 91);
        if (hsh < DEAD_BAY) continue; // замурованный пролёт
        const wx = b.x + nx * (offWall + 0.03) + (alongX ? o : 0);
        const wz = b.z + nz * (offWall + 0.03) + (alongX ? 0 : o);
        const lit = litAllowed && hash2(Math.round(b.x + o * 11), Math.round(b.z - oyv * 5), 77) < LIT_RATIO;
        out.push({
          x: wx, y: baseY + oyv, z: wz, ry, lit,
          shade: 0.55 + hash2(Math.round(o * 31), Math.round(oyv * 17), 55) * 0.9,
        });
      }
    }
  }
  return out;
}
