import * as THREE from 'three';
import { makePBRTexture } from './make-data-texture';

let cached: THREE.DataTexture | undefined;
export function sandAlbedo(): THREE.DataTexture {
  if (cached) return cached;
  const tex = makePBRTexture(1024, (x, y, rnd) => {
      // Низкоконтрастные бесшовные пятна вместо регулярной сетки ряби.
      const u = x * Math.PI * 2 / 1024, v = y * Math.PI * 2 / 1024;
      const variation = Math.sin(3 * u + 2 * v) * 3 + Math.cos(2 * u - 5 * v) * 2 + (rnd() - 0.5) * 7;
      return [204 + variation, 196 + variation, 182 + variation];
    });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(0.85, 0.85);
  tex.anisotropy = 16;
  return cached = tex;
}
