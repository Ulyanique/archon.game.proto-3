import * as THREE from 'three';
import { makePBRTexture } from './make-data-texture';

let cached: THREE.DataTexture | undefined;
export function metalAlbedo(): THREE.DataTexture {
  if (cached) return cached;
  const tex = makePBRTexture(512, (_x, y, rnd) => {
      const streak = Math.sin(y * 0.35 + rnd() * 0.2) * 16;
      const v = 92 + streak + (rnd() - 0.5) * 12;
      return [v, v + 1, v + 3];
    });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(1.5, 1.5);
  tex.anisotropy = 16;
  return cached = tex;
}
