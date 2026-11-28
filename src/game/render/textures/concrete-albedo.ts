import * as THREE from 'three';
import { makePBRTexture } from './make-data-texture';

let cached: THREE.DataTexture | undefined;
export function concreteAlbedo(): THREE.DataTexture {
  if (cached) return cached;
  const tex = makePBRTexture(1024, (x, y, rnd) => {
      const isJoint = (x % 96 < 2) || (y % 96 < 2); // шов панели
      const jointDark = isJoint ? -34 : 0;
      const v = 162 + (rnd() - 0.5) * 42 + Math.sin(x * 0.11) * 8 + Math.cos(y * 0.09) * 8 + jointDark;
      const spot = rnd() < 0.018 ? -48 : rnd() < 0.028 ? 28 : 0; // щебень чёткий
      const c = Math.max(0, Math.min(255, v + spot));
      return [c, c - 1, c - 4];
    });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(1.2, 1.2);
  tex.anisotropy = 16;
  return cached = tex;
}
