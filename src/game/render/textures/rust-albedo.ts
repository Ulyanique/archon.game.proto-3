import * as THREE from 'three';
import { makePBRTexture } from './make-data-texture';

let cached: THREE.DataTexture | undefined;
export function rustAlbedo(): THREE.DataTexture {
  if (cached) return cached;
  const tex = makePBRTexture(512, (x, _y, rnd) => {
      const v = 132 + (rnd() - 0.5) * 36 + Math.sin(x * 0.08) * 14;
      return [v + 18, v - 22, v - 58];
    });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(1.5, 1.5);
  tex.anisotropy = 16;
  return cached = tex;
}
