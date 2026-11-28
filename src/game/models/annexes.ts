import * as THREE from 'three';
import type { BuildingSpec } from '../terrain';
import { hash2 } from '../noise';

export interface Annex { x: number; z: number; w: number; d: number; h: number; mat?: THREE.Material }
export function annexesFor(b: BuildingSpec): Annex[] {
  const h = hash2(b.x * 7, b.z * 11, 31);
  if (h < 0.35) return []; // 35% зданий без пристроек
  if (h < 0.65) return [{ x: b.x + b.w / 2 + 1.2, z: b.z, w: 2.2, d: 2.0, h: Math.min(2.4, b.h * 0.6) }];
  if (h < 0.85) return [{ x: b.x, z: b.z + b.d / 2 + 1.0, w: 3.0, d: 1.8, h: 2.2 }];
  // Г-образная из двух
  return [
    { x: b.x + b.w / 2 + 1.0, z: b.z - b.d * 0.2, w: 2.0, d: 2.4, h: 2.2 },
    { x: b.x - b.w * 0.2, z: b.z - b.d / 2 - 0.9, w: 2.6, d: 1.8, h: 2.0 },
  ];
}
