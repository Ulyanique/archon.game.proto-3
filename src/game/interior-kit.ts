// Автоген интерьеров: по типу здания расставляем мебель внутри footprint.
import { hash2 } from './noise';
import type { BuildingSpec } from './terrain';

export interface Furn { kind: string; x: number; z: number; ry: number; sx?: number; sy?: number; sz?: number }

export function furnishFor(b: BuildingSpec): Furn[] {
  const out: Furn[] = [];
  const h = hash2(b.x * 7, b.z * 13, 42);
  const cx = b.x, cz = b.z;
  if (b.kind === 'hall') {
    // Зал Совета: стол президиума + лавки
    out.push({ kind: 'table', x: cx, z: cz - 1.5, ry: 0, sx: 4, sy: 0.9, sz: 1.2 });
    for (let k = -1; k <= 1; k++) out.push({ kind: 'bench', x: cx + k * 3, z: cz + 2.5, ry: 0 });
    if (h > 0.4) out.push({ kind: 'shelf', x: cx - b.w / 2 + 0.7, z: cz, ry: Math.PI / 2 });
    out.push({ kind: 'trash', x: cx + b.w / 2 - 1, z: cz + b.d / 2 - 1, ry: 0 });
  } else if (b.kind === 'shop') {
    out.push({ kind: 'counter', x: cx, z: cz, ry: 0, sx: 4, sy: 1.0, sz: 0.7 });
    out.push({ kind: 'shelf', x: cx - b.w / 2 + 0.6, z: cz - 1, ry: Math.PI / 2 });
    out.push({ kind: 'shelf', x: cx + b.w / 2 - 0.6, z: cz + 1, ry: Math.PI / 2 });
    out.push({ kind: 'trash', x: cx + 1.5, z: cz + b.d / 2 - 0.8, ry: 0.8 });
  } else if (b.kind === 'workshop') {
    out.push({ kind: 'workbench', x: cx - 2, z: cz, ry: 0 });
    out.push({ kind: 'table', x: cx + 2.5, z: cz + 1, ry: 0.5, sx: 1.8, sy: 0.9, sz: 1 });
    for (let k = 0; k < 2; k++) out.push({ kind: 'crate', x: cx + (Math.random() - 0.5) * 3, z: cz - 2, ry: Math.random() });
    out.push({ kind: 'shelf', x: cx, z: cz - b.d / 2 + 0.6, ry: 0 });
  } else if (b.kind === 'house') {
    out.push({ kind: 'bed', x: cx - b.w / 2 + 1.2, z: cz - 1, ry: 0 });
    if (h > 0.5) out.push({ kind: 'bed', x: cx - b.w / 2 + 1.2, z: cz + 1.8, ry: 0 });
    out.push({ kind: 'table', x: cx + 1.5, z: cz, ry: 0, sx: 1.2, sy: 0.7, sz: 0.8 });
    out.push({ kind: 'shelf', x: cx + b.w / 2 - 0.6, z: cz, ry: Math.PI / 2 });
    if (h > 0.7) out.push({ kind: 'bench', x: cx, z: cz + b.d / 2 - 0.7, ry: 0 });
  } else if (b.kind === 'clinic') {
    out.push({ kind: 'medstation', x: cx + b.w / 2 - 0.7, z: cz, ry: -Math.PI / 2 });
    out.push({ kind: 'table', x: cx, z: cz, ry: 0, sx: 1.8, sy: 0.9, sz: 0.8 }); // операционный
    out.push({ kind: 'bed', x: cx - 1.5, z: cz + 1.5, ry: 0 });
    out.push({ kind: 'shelf', x: cx - b.w / 2 + 0.6, z: cz, ry: Math.PI / 2 });
  } else if (b.kind === 'storage') {
    for (let k = 0; k < 3 + Math.floor(h * 3); k++) out.push({ kind: 'crate', x: cx + (hash2(b.x + k * 13, b.z + k * 7, k) - 0.5) * (b.w - 1), z: cz + (hash2(b.x + k * 17, b.z - k * 11, k + 9) - 0.5) * (b.d - 1), ry: hash2(b.x + k, b.z - k, k) * 6.28 });
  }
  return out;
}
